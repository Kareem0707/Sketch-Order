// Sketch Order — admin plan-upgrade review (2026-12-15).
//   GET  /api/admin/plan-upgrades
//        -> upgrade requests, newest first (inline data-URL
//           receipts stay out of the list payload).
//   POST { action:'approve', requestCode }
//        -> tenant_stores.plan_tier='pro' + request approved
//           (atomic RPC when plan-upgrade-requests.sql has run).
//   POST { action:'reject', requestCode, reason? }
//        -> request rejected only; the store is never touched.
//   POST { action:'receipt', requestCode }
//        -> { receiptUrl } signed URL (1h) for the PRIVATE
//           order-receipts object, or the inline data URL fallback.
// AUTH: same single-admin lock as /api/admin/orders
// (kelshafie8743@gmail.com via HMAC token or Supabase JWT).
import {
  fetchWithTimeout,
  isSameOrigin,
  isSchemaError,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import {
  UPGRADE_SQL_HINT,
  UPGRADE_TABLE,
  approveUpgrade,
  normalizeUpgradeCode,
  syncPurchasedPlanPro,
  upgradeRequestView,
} from '../plan-upgrade.ts';

type Row = Record<string, unknown>;

async function loadRequest(
  cfg: SupabaseConfig,
  requestCode: string,
): Promise<{ row: Row | null; tableMissing: boolean }> {
  const res = await supabaseRest(
    cfg,
    `${UPGRADE_TABLE}?request_code=eq.${encodeURIComponent(requestCode)}&select=*&limit=1`,
  );
  if (!res.ok) return { row: null, tableMissing: isSchemaError(res) };
  const row = Array.isArray(res.data) && res.data.length ? (res.data[0] as Row) : null;
  return { row, tableMissing: false };
}

/** Signed URL for a private-bucket receipt (service role, 1h). */
async function signedReceiptUrl(
  cfg: SupabaseConfig,
  path: string,
): Promise<string | null> {
  try {
    const clean = path.replace(/^\/+/, '');
    const res = await fetchWithTimeout(
      `${cfg.url}/storage/v1/object/sign/order-receipts/${clean.split('/').map(encodeURIComponent).join('/')}`,
      {
        method: 'POST',
        headers: {
          apikey: cfg.serviceKey,
          Authorization: `Bearer ${cfg.serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ expiresIn: 3600 }),
      },
      10000,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Row;
    const signed = str(data.signedURL ?? data.signedUrl, 2000);
    if (!signed) return null;
    return signed.startsWith('http') ? signed : `${cfg.url}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`;
  } catch {
    return null;
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
    return;
  }
  const adminAuth = await verifyAdminRequest(req);
  if (!adminAuth.ok) {
    res.status(403).json({
      ok: false, errorCode: 'admin_required',
      messageAr: 'الواجهة دي للأدمن بس — سجّل دخول بحساب الأدمن وحاول تاني.',
    });
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json({
      ok: false, errorCode: 'missing_service_role',
      messageAr: 'واجهة طلبات الترقية مش مهيأة لسه (SUPABASE_SERVICE_ROLE_KEY ناقص في Vercel).',
    });
    return;
  }

  try {
    if (req.method === 'GET') {
      const list = await supabaseRest(
        cfg,
        `${UPGRADE_TABLE}?select=*&order=created_at.desc&limit=200`,
      );
      if (!list.ok) {
        if (isSchemaError(list)) {
          res.status(200).json({
            ok: true, requests: [], count: 0, tableMissing: true,
            warningAr: UPGRADE_SQL_HINT,
          });
          return;
        }
        res.status(502).json({ ok: false, errorCode: 'list_failed', messageAr: 'جلب طلبات الترقية فشل — حاول تاني.' });
        return;
      }
      const requests = (Array.isArray(list.data) ? (list.data as Row[]) : []).map(upgradeRequestView);
      res.status(200).json({ ok: true, requests, count: requests.length, tableMissing: false });
      return;
    }

    const body = parseBody(req);
    if (!body) {
      res.status(400).json({ ok: false, errorCode: 'malformed', messageAr: 'بيانات الطلب مش سليمة.' });
      return;
    }
    const action = str(body.action, 40).toLowerCase();
    const requestCode = normalizeUpgradeCode(body.requestCode ?? body.request_code ?? body.id);
    if (!['approve', 'reject', 'receipt'].includes(action)) {
      res.status(400).json({
        ok: false, errorCode: 'unknown_action',
        messageAr: 'الإجراء ده مش مدعوم — المتاح: approve / reject / receipt.',
      });
      return;
    }
    if (!requestCode) {
      res.status(400).json({
        ok: false, errorCode: 'validation',
        messageAr: 'رقم طلب الترقية لازم يكون بصيغة UP-XXXXXX.',
      });
      return;
    }

    if (action === 'receipt') {
      const { row, tableMissing } = await loadRequest(cfg, requestCode);
      if (tableMissing) {
        res.status(503).json({ ok: false, errorCode: 'upgrade_table_missing', messageAr: UPGRADE_SQL_HINT });
        return;
      }
      if (!row) {
        res.status(404).json({ ok: false, errorCode: 'not_found', messageAr: 'طلب الترقية ده مش موجود.', requestCode });
        return;
      }
      const receiptUrl = str(row.receipt_url, 3_000_000);
      if (!receiptUrl) {
        res.status(404).json({ ok: false, errorCode: 'no_receipt', messageAr: 'مفيش إيصال مرفوع مع الطلب ده.', requestCode });
        return;
      }
      if (receiptUrl.startsWith('data:')) {
        res.status(200).json({ ok: true, requestCode, receiptUrl, inline: true });
        return;
      }
      const signed = await signedReceiptUrl(cfg, receiptUrl);
      if (!signed) {
        res.status(502).json({
          ok: false, errorCode: 'receipt_sign_failed',
          messageAr: 'توليد رابط الإيصال الخاص فشل — حاول تاني.',
          requestCode,
        });
        return;
      }
      res.status(200).json({ ok: true, requestCode, receiptUrl: signed, inline: false });
      return;
    }

    if (action === 'reject') {
      const { row, tableMissing } = await loadRequest(cfg, requestCode);
      if (tableMissing) {
        res.status(503).json({ ok: false, errorCode: 'upgrade_table_missing', messageAr: UPGRADE_SQL_HINT });
        return;
      }
      if (!row) {
        res.status(404).json({ ok: false, errorCode: 'not_found', messageAr: 'طلب الترقية ده مش موجود.', requestCode });
        return;
      }
      if (str(row.status, 40) !== 'pending') {
        res.status(409).json({
          ok: false, errorCode: 'not_pending',
          messageAr: 'الطلب ده اتحسم قبل كده — الرفض للطلبات المعلّقة بس.',
          requestCode, status: str(row.status, 40),
        });
        return;
      }
      const reason = str(body.reason ?? body.rejectionReason, 500);
      const patch = await supabaseRest(
        cfg,
        `${UPGRADE_TABLE}?request_code=eq.${encodeURIComponent(requestCode)}&status=eq.pending`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            status: 'rejected',
            rejection_reason: reason || null,
            decided_at: new Date().toISOString(),
            decided_by: 'platform_admin',
            updated_at: new Date().toISOString(),
          }),
        },
      );
      const patched = patch.ok && Array.isArray(patch.data) ? patch.data : [];
      if (!patched.length) {
        res.status(502).json({ ok: false, errorCode: 'reject_failed', messageAr: 'رفض طلب الترقية فشل — حاول تاني.', requestCode });
        return;
      }
      res.status(200).json({
        ok: true, action, requestCode, status: 'rejected',
        storeSlug: str(row.store_subdomain, 80),
        messageAr: `طلب الترقية ${requestCode} اترفض — باقة المتجر ما اتغيرتش.`,
        warnings: [],
      });
      return;
    }

    // approve
    const outcome = await approveUpgrade(cfg, requestCode);
    if (outcome.tableMissing) {
      res.status(503).json({ ok: false, errorCode: 'upgrade_table_missing', messageAr: UPGRADE_SQL_HINT, requestCode });
      return;
    }
    if (outcome.notFound) {
      res.status(404).json({ ok: false, errorCode: 'not_found', messageAr: 'طلب الترقية ده مش موجود.', requestCode });
      return;
    }
    if (outcome.notPending) {
      res.status(409).json({
        ok: false, errorCode: 'not_pending',
        messageAr: 'الطلب ده اتحسم قبل كده (مرفوض) — الاعتماد للطلبات المعلّقة بس.',
        requestCode,
      });
      return;
    }
    if (!outcome.ok) {
      res.status(502).json({
        ok: false, errorCode: 'approve_failed',
        messageAr: 'اعتماد الترقية فشل — راجع التحذيرات وحاول تاني.',
        requestCode, storeSlug: outcome.storeSlug, warnings: outcome.warnings,
      });
      return;
    }
    const warnings = [...outcome.warnings];
    if (!outcome.already) {
      const { row } = await loadRequest(cfg, requestCode);
      const ownerEmail = str(row?.owner_email, 200).trim().toLowerCase();
      const syncWarning = await syncPurchasedPlanPro(cfg, outcome.storeSlug, ownerEmail);
      if (syncWarning) warnings.push(syncWarning);
    }
    res.status(200).json({
      ok: true, action, requestCode, status: 'approved',
      storeSlug: outcome.storeSlug, atomic: outcome.atomic, already: outcome.already,
      messageAr: outcome.already
        ? `طلب الترقية ${requestCode} كان معتمد أصلاً — المتجر على الاحترافية Pro.`
        : `الترقية اتعتمدت — متجر ${outcome.storeSlug} بقى على الباقة الاحترافية Pro.`,
      warnings,
    });
  } catch {
    res.status(502).json({ ok: false, errorCode: 'server_error', messageAr: 'حصلت مشكلة على السيرفر — حاول تاني.' });
  }
}
