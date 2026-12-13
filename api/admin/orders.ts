// Sketch Order — M3/M5 admin orders API (2026-12-13).
//   GET  /api/admin/orders
//        -> merged admin_orders + website_orders list (website_orders
//           is the source of truth; admin mirror overlays its fields).
//   POST /api/admin/orders { action:'approve', orderCode }
//        -> atomic status flip via approve_order_sync RPC
//           (supabase/orders-sync-migration.sql): admin_orders
//           'approved', website_orders 'deployed_live' + approved_at,
//           tenant_stores status='active' / is_live=true. Before the
//           migration runs, falls back to sequential service-role
//           updates and says so (atomic:false).
//
// AUTH: Supabase session Bearer token whose email is a platform
// admin (karimo07zsc@gmail.com / kelshafie8743@gmail.com — same rule
// as every RLS policy). No token -> 401, non-admin -> 403, missing
// SUPABASE_SERVICE_ROLE_KEY -> 503 missing_service_role (honest,
// never fake data).
//
// APPROVAL STAMPING STAYS CLIENT-SIDE: building the live store's
// store_config (products/categories/tagline/layout/images top-up)
// lives in OwnerAdminPage.handleApproveAndDeploy + saveTenantStore.
// This endpoint flips statuses only and returns stampingRequired:
// true — the admin client must still run its stamping flow, or the
// store goes live with the pending row's raw Studio config.

import {
  ORDER_CODE_RE,
  isSameOrigin,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  verifyAdmin,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../_lib/server.ts';

const LIST_LIMIT = 200;

type Row = Record<string, unknown>;

async function listMerged(cfg: SupabaseConfig): Promise<Row[] | null> {
  const [adminRes, websiteRes] = await Promise.all([
    supabaseRest(cfg, `admin_orders?select=*&order=created_at.desc&limit=${LIST_LIMIT}`),
    supabaseRest(cfg, `website_orders?select=*&order=created_at.desc&limit=${LIST_LIMIT}`),
  ]);
  if (!websiteRes.ok || !Array.isArray(websiteRes.data)) return null;
  const adminRows = adminRes.ok && Array.isArray(adminRes.data) ? (adminRes.data as Row[]) : [];
  const adminByCode = new Map<string, Row>();
  for (const row of adminRows) {
    const code = str(row.order_code, 40).toUpperCase();
    if (code) adminByCode.set(code, row);
  }

  const merged: Row[] = [];
  const seen = new Set<string>();
  for (const w of websiteRes.data as Row[]) {
    const code = str(w.display_id, 40).toUpperCase();
    const a = code ? adminByCode.get(code) : undefined;
    if (code) seen.add(code);
    const receiptUrl = str(a?.receipt_url, 100_000);
    const inlineReceipt = receiptUrl.startsWith('data:');
    merged.push({
      orderCode: code || str(w.id, 60),
      source: a ? 'both' : 'website_orders',
      customerName: str(w.client_name, 120),
      customerEmail: str(w.customer_email, 200) || null,
      customerPhone: str(w.whatsapp_number, 40),
      storeName: str(w.brand_name, 120),
      storeSlug: str(w.subdomain, 80),
      plan: str(w.selected_plan, 40),
      planName: str(w.plan_name, 120),
      templateId: str(w.template_id, 80),
      templateName: str(w.template_name, 80),
      amountEgp: typeof w.amount === 'number' ? w.amount : null,
      paymentMethod: str(w.payment_method, 40),
      transactionRef: str(w.transaction_ref, 120) || null,
      receiptPath: str(w.receipt_path, 500) || null,
      receiptName: str(w.receipt_name, 160) || null,
      // Inline data-URL receipts stay out of the list payload (they
      // can be ~MBs); the flag tells the UI one exists on the mirror.
      receiptUrl: inlineReceipt ? null : receiptUrl || null,
      receiptInline: inlineReceipt,
      notes: str(w.notes, 1000) || null,
      status: str(w.status, 40),
      adminStatus: a ? str(a.status, 40) : null,
      emailNotified: a ? a.email_notified === true : null,
      emailChannel: a ? str(a.email_channel, 40) || null : null,
      adminNotes: a ? str(a.admin_notes, 1000) || null : null,
      createdAt: str(w.created_at, 60),
      approvedAt: str(w.approved_at, 60) || null,
    });
  }
  // Admin-mirror rows with no website_orders twin (legacy/manual).
  for (const a of adminRows) {
    const code = str(a.order_code, 40).toUpperCase();
    if (!code || seen.has(code)) continue;
    const receiptUrl = str(a.receipt_url, 100_000);
    const inlineReceipt = receiptUrl.startsWith('data:');
    merged.push({
      orderCode: code,
      source: 'admin_orders',
      customerName: str(a.customer_name, 120),
      customerEmail: str(a.customer_email, 200) || null,
      customerPhone: str(a.customer_phone, 40),
      storeName: str(a.store_name, 120),
      storeSlug: str(a.store_slug, 80),
      plan: str(a.plan_id, 40),
      planName: null,
      templateId: str(a.template_slug, 80),
      templateName: null,
      amountEgp: typeof a.amount_egp === 'number' ? a.amount_egp : null,
      paymentMethod: str(a.payment_method, 40),
      transactionRef: null,
      receiptPath: null,
      receiptName: null,
      receiptUrl: inlineReceipt ? null : receiptUrl || null,
      receiptInline: inlineReceipt,
      notes: null,
      status: str(a.status, 40),
      adminStatus: str(a.status, 40),
      emailNotified: a.email_notified === true,
      emailChannel: str(a.email_channel, 40) || null,
      adminNotes: str(a.admin_notes, 1000) || null,
      createdAt: str(a.created_at, 60),
      approvedAt: null,
    });
  }
  merged.sort((x, y) => str(y.createdAt, 60).localeCompare(str(x.createdAt, 60)));
  return merged;
}

interface ApproveOutcome {
  ok: boolean;
  atomic: boolean;
  storeSlug: string;
  warnings: string[];
  notFound?: boolean;
}

async function approveOrder(cfg: SupabaseConfig, orderCode: string): Promise<ApproveOutcome> {
  // Atomic path: one SECURITY DEFINER RPC, service-role only
  // (orders-sync-migration.sql). Returns jsonb verdict.
  const rpc = await supabaseRest(cfg, 'rpc/approve_order_sync', {
    method: 'POST',
    body: JSON.stringify({ p_order_code: orderCode }),
  });
  if (rpc.ok && rpc.data && typeof rpc.data === 'object') {
    const verdict = rpc.data as Row;
    if (verdict.ok === true) {
      return { ok: true, atomic: true, storeSlug: str(verdict.store_slug, 80), warnings: [] };
    }
    if (verdict.error === 'not_found') {
      return { ok: false, atomic: true, storeSlug: '', warnings: [], notFound: true };
    }
  }

  // Pre-migration fallback: sequential updates, honestly non-atomic.
  const warnings = ['مايجريشن المزامنة لسه ما اتطبقش — الاعتماد اتعمل بخطوات متتابعة مش ذرّية.'];
  const found = await supabaseRest(
    cfg,
    `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=*&limit=1`,
  );
  const order =
    found.ok && Array.isArray(found.data) && found.data.length ? (found.data[0] as Row) : null;
  if (!order) return { ok: false, atomic: false, storeSlug: '', warnings, notFound: true };
  const storeSlug = str(order.subdomain, 80);
  const now = new Date().toISOString();

  const websiteUpdate = await supabaseRest(
    cfg,
    `website_orders?display_id=eq.${encodeURIComponent(orderCode)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'deployed_live', approved_at: now }),
    },
  );
  if (!websiteUpdate.ok) {
    return { ok: false, atomic: false, storeSlug, warnings: [...warnings, 'تحديث حالة الطلب الأساسي فشل.'] };
  }

  const adminUpdate = await supabaseRest(
    cfg,
    `admin_orders?order_code=eq.${encodeURIComponent(orderCode)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'approved' }),
    },
  );
  if (!adminUpdate.ok) warnings.push('تحديث نسخة الأدمن (admin_orders) فشل.');

  // tenant_stores: flip pending -> active; create from the order if
  // the pending row never landed. is_live patched separately so a
  // pre-migration DB (no column) still approves on status alone.
  const storeUpdate = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ status: 'active' }),
    },
  );
  const storeRows = storeUpdate.ok && Array.isArray(storeUpdate.data) ? storeUpdate.data : [];
  if (!storeRows.length) {
    const storeInsert = await supabaseRest(cfg, 'tenant_stores', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        subdomain: storeSlug,
        brand_name: str(order.brand_name, 120),
        owner_name: str(order.client_name, 120),
        owner_phone: str(order.whatsapp_number, 40),
        owner_email: str(order.customer_email, 200) || null,
        plan_tier: str(order.selected_plan, 40) || 'standard',
        status: 'active',
        template_id: str(order.template_id, 80),
        store_config:
          order.store_config && typeof order.store_config === 'object' ? order.store_config : {},
      }),
    });
    if (!storeInsert.ok) warnings.push('إنشاء سجل المتجر (tenant_stores) فشل — شغّل اعتماد الواجهة.');
  }
  await supabaseRest(cfg, `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ is_live: true, approved_at: now }),
  });

  return { ok: true, atomic: false, storeSlug, warnings };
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

  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json({
      ok: false,
      errorCode: 'missing_service_role',
      messageAr: 'واجهة طلبات الأدمن مش مهيأة لسه (SUPABASE_SERVICE_ROLE_KEY ناقص في Vercel).',
    });
    return;
  }

  const adminEmail = await verifyAdmin(req);
  if (!adminEmail) {
    res.status(403).json({
      ok: false,
      errorCode: 'admin_required',
      messageAr: 'الواجهة دي للأدمن بس — سجّل دخول بحساب الأدمن وحاول تاني.',
    });
    return;
  }

  try {
    if (req.method === 'GET') {
      const orders = await listMerged(cfg);
      if (!orders) {
        res.status(502).json({
          ok: false,
          errorCode: 'list_failed',
          messageAr: 'جلب الطلبات من السيرفر فشل — حاول تاني.',
        });
        return;
      }
      res.status(200).json({ ok: true, orders, count: orders.length });
      return;
    }

    const body = parseBody(req);
    if (!body) {
      res.status(400).json({ ok: false, errorCode: 'malformed', messageAr: 'بيانات الطلب مش سليمة.' });
      return;
    }
    const action = str(body.action, 40).toLowerCase() || 'approve';
    const orderCode = str(body.orderCode ?? body.order_code ?? body.id, 40).toUpperCase();
    if (action !== 'approve') {
      res.status(400).json({
        ok: false,
        errorCode: 'unknown_action',
        messageAr: 'الإجراء ده مش مدعوم — المتاح: approve.',
      });
      return;
    }
    if (!ORDER_CODE_RE.test(orderCode)) {
      res.status(400).json({
        ok: false,
        errorCode: 'validation',
        messageAr: 'رقم الطلب لازم يكون بصيغة SK-XXXXXX.',
      });
      return;
    }

    const outcome = await approveOrder(cfg, orderCode);
    if (outcome.notFound) {
      res.status(404).json({
        ok: false,
        errorCode: 'not_found',
        messageAr: 'الطلب ده مش موجود على السيرفر.',
        orderCode,
      });
      return;
    }
    if (!outcome.ok) {
      res.status(502).json({
        ok: false,
        errorCode: 'approve_failed',
        messageAr: 'اعتماد الطلب فشل على السيرفر — حاول تاني من لوحة الأدمن.',
        orderCode,
        warnings: outcome.warnings,
      });
      return;
    }
    res.status(200).json({
      ok: true,
      orderCode,
      storeSlug: outcome.storeSlug,
      status: 'approved',
      atomic: outcome.atomic,
      // Full store_config stamping lives in the admin client
      // (OwnerAdminPage.handleApproveAndDeploy) — it must still run.
      stampingRequired: true,
      messageAr: 'الطلب اتعتمد والمتجر بقى لايف — كمّل خطوة تجهيز المتجر من لوحة الأدمن.',
      warnings: outcome.warnings,
    });
  } catch {
    res.status(502).json({
      ok: false,
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة على السيرفر — حاول تاني.',
    });
  }
}
