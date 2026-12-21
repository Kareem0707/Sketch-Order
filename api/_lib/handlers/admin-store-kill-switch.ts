// Sketch Order — store kill switch (Module 3, 2026-12-16).
//   POST /api/admin/stores/kill-switch
//     { subdomain, action: 'suspend' | 'reactivate', reason? }
// AUTH: platform admin ONLY (the ADMIN_OWNER_EMAIL owner via the
// HttpOnly session cookie — verifyAdminDefensive, same lock as
// every /api/admin/* endpoint). Every change is audit-logged
// (STORE_SUSPENDED / STORE_REACTIVATED in admin_audit_logs).
//
// Enforcement is status='suspended' + is_live=false: the public
// view / get_public_store_by_slug already filter status='active',
// so the storefront disappears immediately. The fortress
// suspension columns (suspended_at/by/reason +
// status_before_suspension) record who/why and what to restore;
// pre-SQL the handler falls back to status/is_live only and says
// so in warnings[] (suspensionColumnsRecorded:false).
//
// Reactivate safety: post-SQL, a store whose suspended_at is null
// was suspended by the legacy rejected-order flow, NOT the kill
// switch — reactivating it here would bypass payment review, so
// it is refused (409 legacy_suspended) and must go through order
// approval. Pre-SQL there is no way to tell, so the legacy
// toggle behaviour is preserved with an explicit warning.
import {
  envNotConfiguredBody,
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
import {
  adminAuthFailure,
  logAdminAudit,
  verifyAdminDefensive,
} from '../admin-guard.ts';
import { normalizeSlug } from '../normalize.ts';

type Row = Record<string, unknown>;

const FULL_SELECT =
  'subdomain,brand_name,status,is_live,suspended_at,suspended_by,' +
  'suspension_reason,status_before_suspension,reactivated_at,reactivated_by';
const BASIC_SELECT = 'subdomain,brand_name,status,is_live';

async function loadStore(
  cfg: SupabaseConfig,
  subdomain: string,
): Promise<{ row: Row | null; columnsAvailable: boolean; failed: boolean }> {
  const full = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(subdomain)}` +
      `&select=${FULL_SELECT}&limit=1`,
  );
  if (full.ok) {
    const row =
      Array.isArray(full.data) && full.data.length ? (full.data[0] as Row) : null;
    return { row, columnsAvailable: true, failed: false };
  }
  if (!isSchemaError(full)) return { row: null, columnsAvailable: true, failed: true };
  // Fortress SQL not run yet: basic columns only.
  const basic = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(subdomain)}` +
      `&select=${BASIC_SELECT}&limit=1`,
  );
  if (!basic.ok) return { row: null, columnsAvailable: false, failed: true };
  const row =
    Array.isArray(basic.data) && basic.data.length ? (basic.data[0] as Row) : null;
  return { row, columnsAvailable: false, failed: false };
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    res.status(403).json({
      ok: false, errorCode: 'cross_origin',
      messageAr: 'طلب من مصدر غير مسموح.',
    });
    return;
  }
  if ((req.method ?? '').toUpperCase() !== 'POST') {
    res.status(405).json({
      ok: false, errorCode: 'method_not_allowed',
      messageAr: 'طريقة الطلب مش مدعومة.',
    });
    return;
  }
  const actor = await verifyAdminDefensive(req);
  if (!actor) {
    const failure = adminAuthFailure(req);
    res.status(failure.status).json(failure.body);
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }

  const body = parseBody(req) ?? {};
  const subdomain = normalizeSlug(str(body.subdomain ?? body.slug, 200));
  const action = str(body.action, 20).toLowerCase();
  const reason = str(body.reason, 500);
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(subdomain)) {
    res.status(400).json({
      ok: false, errorCode: 'invalid_subdomain',
      messageAr: 'رابط المتجر مش صالح.',
    });
    return;
  }
  if (action !== 'suspend' && action !== 'reactivate') {
    res.status(400).json({
      ok: false, errorCode: 'invalid_action',
      messageAr: 'الإجراء لازم يكون إيقاف أو إعادة تفعيل.',
    });
    return;
  }

  const { row: store, columnsAvailable, failed } = await loadStore(cfg, subdomain);
  if (failed) {
    res.status(502).json({
      ok: false, errorCode: 'store_lookup_failed',
      messageAr: 'تعذّر قراءة بيانات المتجر — حاول تاني بعد شوية.',
    });
    return;
  }
  if (!store) {
    res.status(404).json({
      ok: false, errorCode: 'store_not_found',
      messageAr: 'المتجر ده مش موجود.',
    });
    return;
  }

  const previousStatus = str(store.status, 30) || 'pending';
  const brandName = str(store.brand_name, 160) || subdomain;
  const warnings: string[] = [];
  if (!columnsAvailable) {
    warnings.push(
      'أعمدة الإيقاف (suspended_at/reason) لسه مش في قاعدة البيانات — ' +
        'شغّل supabase/final-fortress-hardening.sql عشان تتسجل. ' +
        'الحالة نفسها اتغيّرت عادي.',
    );
  }

  // Idempotent no-ops (double-click / retry): report current
  // state honestly instead of erroring or double-auditing.
  if (action === 'suspend' && previousStatus === 'suspended') {
    res.status(200).json({
      ok: true, subdomain, brandName, status: 'suspended',
      previousStatus, alreadySuspended: true, auditLogged: false,
      suspensionColumnsRecorded: columnsAvailable && Boolean(store.suspended_at),
      warnings,
      messageAr: `متجر ${brandName} موقوف أصلاً.`,
    });
    return;
  }
  if (action === 'reactivate' && previousStatus === 'active') {
    res.status(200).json({
      ok: true, subdomain, brandName, status: 'active',
      previousStatus, alreadyActive: true, auditLogged: false,
      suspensionColumnsRecorded: columnsAvailable,
      warnings,
      messageAr: `متجر ${brandName} مفعّل أصلاً.`,
    });
    return;
  }
  if (previousStatus === 'archived') {
    res.status(409).json({
      ok: false, errorCode: 'store_archived',
      messageAr: 'المتجر ده مؤرشف — الإيقاف/التفعيل مش متاح عليه.',
    });
    return;
  }
  if (action === 'reactivate' && previousStatus !== 'suspended') {
    res.status(409).json({
      ok: false, errorCode: 'store_not_suspended',
      messageAr: 'المتجر مش موقوف — إعادة التفعيل بتتم من اعتماد طلبه.',
    });
    return;
  }
  if (
    action === 'reactivate' &&
    columnsAvailable &&
    !store.suspended_at
  ) {
    res.status(409).json({
      ok: false, errorCode: 'legacy_suspended',
      messageAr:
        'المتجر ده موقوف من مسار رفض الطلب مش من زر الإيقاف — ' +
        'إعادة تفعيله لازم تتم باعتماد طلب مدفوع، مش من هنا.',
    });
    return;
  }

  const now = new Date().toISOString();
  const targetStatus =
    action === 'suspend'
      ? 'suspended'
      : store.status_before_suspension === 'pending'
        ? 'pending'
        : 'active';

  const fullPatch: Row =
    action === 'suspend'
      ? {
          status: 'suspended',
          is_live: false,
          suspended_at: now,
          suspended_by: actor,
          suspension_reason: reason || null,
          status_before_suspension: previousStatus,
          reactivated_at: null,
          reactivated_by: null,
        }
      : {
          status: targetStatus,
          is_live: targetStatus === 'active',
          suspended_at: null,
          suspended_by: null,
          suspension_reason: null,
          status_before_suspension: null,
          reactivated_at: now,
          reactivated_by: actor,
        };
  const basicPatch: Row = {
    status: targetStatus,
    is_live: targetStatus === 'active',
  };

  let columnsRecorded = columnsAvailable;
  let patch = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(subdomain)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(columnsAvailable ? fullPatch : basicPatch),
    },
    10000,
  );
  if (!patch.ok && columnsAvailable && isSchemaError(patch)) {
    // Columns vanished between read and write (or a partial SQL
    // run): status flip still lands, bookkeeping is reported lost.
    columnsRecorded = false;
    warnings.push(
      'تسجيل بيانات الإيقاف فشل (الأعمدة مش موجودة) — الحالة اتغيّرت بس.',
    );
    patch = await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(subdomain)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(basicPatch),
      },
      10000,
    );
  }
  const patchedRow =
    patch.ok && Array.isArray(patch.data) && patch.data.length
      ? (patch.data[0] as Row)
      : null;
  if (!patch.ok || !patchedRow || str(patchedRow.status, 30) !== targetStatus) {
    res.status(502).json({
      ok: false, errorCode: 'kill_switch_failed',
      messageAr: 'تغيير حالة المتجر فشل — الحالة ما اتغيرتش، حاول تاني.',
    });
    return;
  }

  const auditLogged = await logAdminAudit(
    req,
    actor,
    action === 'suspend' ? 'STORE_SUSPENDED' : 'STORE_REACTIVATED',
    'tenant_store',
    subdomain,
    action === 'suspend'
      ? `إيقاف متجر ${brandName} (${subdomain})${reason ? ` — السبب: ${reason}` : ''}`
      : `إعادة تفعيل متجر ${brandName} (${subdomain}) إلى حالة ${targetStatus}`,
    {
      subdomain,
      brandName,
      fromStatus: previousStatus,
      toStatus: targetStatus,
      reason: reason || null,
      suspensionColumnsRecorded: columnsRecorded,
    },
  );
  if (!auditLogged) {
    warnings.push('الحالة اتغيّرت، بس تسجيل العملية في سجل التدقيق فشل.');
  }

  res.status(200).json({
    ok: true,
    subdomain,
    brandName,
    status: targetStatus,
    previousStatus,
    auditLogged,
    suspensionColumnsRecorded: columnsRecorded,
    warnings,
    messageAr:
      action === 'suspend'
        ? `تم إيقاف متجر ${brandName} — رابطه مش هيفتح للعملاء لحد ما تعيد تفعيله.`
        : targetStatus === 'active'
          ? `تمت إعادة تفعيل متجر ${brandName}.`
          : `رجع متجر ${brandName} لحالة «بانتظار الموافقة» زي ما كان قبل الإيقاف.`,
  });
}
