// Sketch Order — M3/M5 admin orders API (2026-12-13; M5 actions
// completed by Worker C same day).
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
//   POST { action:'reject', orderCode, reason? }
//        -> reject_order_sync RPC (cloud-sync-m4-m5-migration.sql):
//           website 'rejected' + reason, admin 'rejected' + reason,
//           pending tenant store suspended / is_live=false.
//           Pre-migration fallback: website 'cancelled' (old check
//           constraint), admin 'rejected', store suspended.
//   POST { action:'archive', orderCode }
//        -> archive_order_sync RPC: status 'archived' everywhere,
//           tenant store archived + is_live=false, excluded from
//           customer lists (مواقعي / tracking / user sync). This is
//           the safe E2E test-cleanup path; rows remain for audit.
//   POST { action:'delete', orderCode, confirmCode }
//        -> delete_order_sync RPC: hard-removes tenant_orders,
//           tenant_stores, admin_orders, website_orders for the
//           code, freeing slug + code. confirmCode must equal the
//           normalized orderCode or the call is refused.
//
// AUTH: HMAC login token (POST /api/admin/login) or Supabase
// session Bearer whose email is THE platform admin
// (kelshafie8743@gmail.com ONLY — M3 lock; karimo07zsc@gmail.com
// and every other email get 403). Missing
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
  isSameOrigin,
  markEmailNotified,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  withTimeout,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import { appendPurchasedTemplate } from '../purchased-templates.ts';
import { sendCustomerDecisionEmail } from '../send-customer-decision-email.ts';
import { normalizeOrderCode } from '../normalize.ts';
import { creditReferralForOrder } from '../referral.ts';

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
      emailError: a ? str(a.email_error, 500) || null : null,
      rejectionReason: str(w.rejection_reason, 500) || (a ? str(a.rejection_reason, 500) || null : null),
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
      emailError: str(a.email_error, 500) || null,
      rejectionReason: str(a.rejection_reason, 500) || null,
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

type AdminAction = 'reject' | 'archive' | 'delete';

interface ActionOutcome {
  ok: boolean;
  atomic: boolean;
  storeSlug: string;
  warnings: string[];
  notFound?: boolean;
}

const ACTION_RPC: Record<AdminAction, string> = {
  reject: 'rpc/reject_order_sync',
  archive: 'rpc/archive_order_sync',
  delete: 'rpc/delete_order_sync',
};

/**
 * Reject / archive / delete, atomic RPC first
 * (cloud-sync-m4-m5-migration.sql), sequential service-role fallback
 * pre-migration with atomic:false stated honestly. Fallback status
 * spellings respect the OLD check constraints (website 'cancelled'
 * instead of rejected/archived, tenant 'suspended' instead of
 * archived) — customer lists exclude all of them either way.
 */
async function runAdminAction(
  cfg: SupabaseConfig,
  action: AdminAction,
  orderCode: string,
  reason: string,
): Promise<ActionOutcome> {
  const rpcBody =
    action === 'reject'
      ? { p_order_code: orderCode, p_reason: reason || null }
      : { p_order_code: orderCode };
  const rpc = await supabaseRest(cfg, ACTION_RPC[action], {
    method: 'POST',
    body: JSON.stringify(rpcBody),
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

  const warnings = ['مايجريشن المزامنة لسه ما اتطبقش — الإجراء اتعمل بخطوات متتابعة مش ذرّية.'];
  const found = await supabaseRest(
    cfg,
    `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=id,display_id,subdomain,status&limit=1`,
  );
  const order =
    found.ok && Array.isArray(found.data) && found.data.length ? (found.data[0] as Row) : null;
  const adminFound = order
    ? null
    : await supabaseRest(
        cfg,
        `admin_orders?order_code=eq.${encodeURIComponent(orderCode)}&select=order_code,store_slug&limit=1`,
      );
  const mirror =
    adminFound && adminFound.ok && Array.isArray(adminFound.data) && adminFound.data.length
      ? (adminFound.data[0] as Row)
      : null;
  if (!order && !mirror) {
    return { ok: false, atomic: false, storeSlug: '', warnings, notFound: true };
  }
  const storeSlug = str(order?.subdomain, 80) || str(mirror?.store_slug, 80);
  const patch = (path: string, body: Row) =>
    supabaseRest(cfg, path, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(body),
    });
  const del = (path: string) =>
    supabaseRest(cfg, path, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });

  if (action === 'delete') {
    if (storeSlug) {
      await del(`tenant_orders?tenant_subdomain=eq.${encodeURIComponent(storeSlug)}`);
      const storeDel = await del(`tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}`);
      if (!storeDel.ok) warnings.push('حذف سجل المتجر (tenant_stores) فشل.');
    }
    const adminDel = await del(`admin_orders?order_code=eq.${encodeURIComponent(orderCode)}`);
    if (!adminDel.ok) warnings.push('حذف نسخة الأدمن (admin_orders) فشل.');
    const websiteDel = await del(`website_orders?display_id=eq.${encodeURIComponent(orderCode)}`);
    if (!websiteDel.ok) {
      return { ok: false, atomic: false, storeSlug, warnings: [...warnings, 'حذف الطلب الأساسي فشل.'] };
    }
    // Readback verify: the code must be gone from the source of truth.
    const verify = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=id&limit=1`,
    );
    if (verify.ok && Array.isArray(verify.data) && verify.data.length) {
      return { ok: false, atomic: false, storeSlug, warnings: [...warnings, 'التحقق بعد الحذف لقى الطلب لسه موجود.'] };
    }
    return { ok: true, atomic: false, storeSlug, warnings };
  }

  // reject | archive
  const websiteStatus = action === 'reject' ? 'rejected' : 'archived';
  const adminStatus = action === 'reject' ? 'rejected' : 'archived';
  if (order) {
    let websiteUpdate = await patch(
      `website_orders?display_id=eq.${encodeURIComponent(orderCode)}`,
      action === 'reject'
        ? { status: websiteStatus, rejection_reason: reason || null }
        : { status: websiteStatus },
    );
    if (!websiteUpdate.ok) {
      // Pre-migration check constraint / missing column: old spelling.
      websiteUpdate = await patch(`website_orders?display_id=eq.${encodeURIComponent(orderCode)}`, {
        status: 'cancelled',
      });
      if (websiteUpdate.ok) {
        warnings.push('حالة الطلب اتسجلت cancelled (قيد الحالة القديم) — هتبقى rejected/archived بعد المايجريشن.');
      }
    }
    if (!websiteUpdate.ok) {
      return { ok: false, atomic: false, storeSlug, warnings: [...warnings, 'تحديث حالة الطلب الأساسي فشل.'] };
    }
  }
  let adminUpdate = await patch(`admin_orders?order_code=eq.${encodeURIComponent(orderCode)}`, {
    status: adminStatus,
    ...(action === 'reject' ? { rejection_reason: reason || null } : {}),
  });
  if (!adminUpdate.ok && action === 'reject') {
    adminUpdate = await patch(`admin_orders?order_code=eq.${encodeURIComponent(orderCode)}`, {
      status: adminStatus,
      admin_notes: reason ? `سبب الرفض: ${reason}` : null,
    });
  }
  if (!adminUpdate.ok) warnings.push('تحديث نسخة الأدمن (admin_orders) فشل.');

  if (storeSlug) {
    const storeStatus = action === 'archive' ? 'archived' : 'suspended';
    let storeUpdate = await patch(`tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}`, {
      status: storeStatus,
      is_live: false,
      ...(action === 'reject' ? { rejection_reason: reason || null } : {}),
    });
    if (!storeUpdate.ok) {
      storeUpdate = await patch(`tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}`, {
        status: 'suspended',
      });
      if (storeUpdate.ok) warnings.push('المتجر اتوقف (suspended) بدل الأرشفة — قيد الحالة القديم.');
    }
    if (!storeUpdate.ok) warnings.push('تحديث سجل المتجر (tenant_stores) فشل.');
  }
  return { ok: true, atomic: false, storeSlug, warnings };
}

/**
 * M5: on approve, append/update the purchase on
 * user_profiles.purchased_templates (status 'approved', deduped by
 * orderCode against the submit-time 'pending' entry). Best-effort:
 * the approval already landed; failure is an exact warning.
 */
async function syncPurchasedOnApprove(
  cfg: SupabaseConfig,
  orderCode: string,
): Promise<{ synced: boolean; warningAr: string }> {
  const found = await supabaseRest(
    cfg,
    `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=customer_email,brand_name,subdomain,selected_plan,template_id,created_at,approved_at&limit=1`,
  );
  const order =
    found.ok && Array.isArray(found.data) && found.data.length
      ? (found.data[0] as Row)
      : null;
  let email = str(order?.customer_email, 200).toLowerCase();
  let entry = order
    ? {
        orderCode,
        storeSlug: str(order.subdomain, 80),
        storeName: str(order.brand_name, 120),
        templateSlug: str(order.template_id, 80),
        planId: str(order.selected_plan, 40),
        status: 'approved',
        purchasedAt: str(order.created_at, 60) || new Date().toISOString(),
      }
    : null;
  if (!entry || !email) {
    const mirrorRes = await supabaseRest(
      cfg,
      `admin_orders?order_code=eq.${encodeURIComponent(orderCode)}&select=customer_email,store_name,store_slug,plan_id,template_slug,created_at&limit=1`,
    );
    const mirror =
      mirrorRes.ok && Array.isArray(mirrorRes.data) && mirrorRes.data.length
        ? (mirrorRes.data[0] as Row)
        : null;
    if (mirror) {
      email = email || str(mirror.customer_email, 200).toLowerCase();
      entry = entry ?? {
        orderCode,
        storeSlug: str(mirror.store_slug, 80),
        storeName: str(mirror.store_name, 120),
        templateSlug: str(mirror.template_slug, 80),
        planId: str(mirror.plan_id, 40),
        status: 'approved',
        purchasedAt: str(mirror.created_at, 60) || new Date().toISOString(),
      };
    }
  }
  if (!entry || !email) {
    return {
      synced: false,
      warningAr: 'ما قدرناش نحدد إيميل العميل عشان نسجل القالب المشترى على ملفه — الاعتماد نفسه تم.',
    };
  }
  const appended = await appendPurchasedTemplate(cfg, email, entry);
  return { synced: appended.ok, warningAr: appended.warningAr };
}

/**
 * Customer decision email (Kareem 23:06): approve -> congrats +
 * live store + dashboard links; reject -> reason + re-upload/track
 * link. EmailJS primary from sketchorder.eg@gmail.com, Resend
 * secondary. NON-BLOCKING: 6s cap, failure recorded on
 * email_notified/email_channel/email_error (both order tables)
 * and returned as a warning — the admin action never fails on it.
 */
async function fireCustomerDecisionEmail(
  cfg: SupabaseConfig,
  orderCode: string,
  decision: 'approved' | 'rejected',
  rejectionReason = '',
): Promise<{ notified: boolean; provider: string; errorAr: string }> {
  const found = await supabaseRest(
    cfg,
    `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=customer_email,client_name,brand_name,subdomain,plan_name,rejection_reason&limit=1`,
  );
  const order =
    found.ok && Array.isArray(found.data) && found.data.length
      ? (found.data[0] as Row)
      : null;
  let customerEmail = str(order?.customer_email, 200);
  let clientName = str(order?.client_name, 120);
  let brandName = str(order?.brand_name, 120);
  let storeSlug = str(order?.subdomain, 80);
  let planName = str(order?.plan_name, 120);
  const storedReason = str(order?.rejection_reason, 500);
  if (!customerEmail) {
    const mirrorRes = await supabaseRest(
      cfg,
      `admin_orders?order_code=eq.${encodeURIComponent(orderCode)}&select=customer_email,customer_name,store_name,store_slug,rejection_reason&limit=1`,
    );
    const mirror =
      mirrorRes.ok && Array.isArray(mirrorRes.data) && mirrorRes.data.length
        ? (mirrorRes.data[0] as Row)
        : null;
    if (mirror) {
      customerEmail = str(mirror.customer_email, 200);
      clientName = clientName || str(mirror.customer_name, 120);
      brandName = brandName || str(mirror.store_name, 120);
      storeSlug = storeSlug || str(mirror.store_slug, 80);
    }
  }

  const timeoutResult = {
    ok: false,
    provider: 'none' as const,
    errorAr: 'إيميل القرار للعميل أخد وقت أطول من ٦ ثواني — القرار نفسه اتسجل.',
  };
  const result = await withTimeout(
    sendCustomerDecisionEmail({
      decision,
      orderCode,
      clientName,
      customerEmail,
      brandName,
      storeSlug,
      planName,
      rejectionReason: rejectionReason || storedReason,
    }).then((r) => ({
      ok: r.ok && r.deliveredTo.includes(customerEmail.trim().toLowerCase()),
      provider: r.provider,
      errorAr: r.ok ? '' : r.errorAr || 'إرسال إيميل القرار للعميل فشل.',
    })),
    6000,
    timeoutResult,
  );
  const error = result.ok ? null : result.errorAr;
  await markEmailNotified('admin_orders', 'order_code', orderCode, result.ok, result.provider, error);
  await markEmailNotified('website_orders', 'display_id', orderCode, result.ok, result.provider, error);
  return { notified: result.ok, provider: result.provider, errorAr: result.ok ? '' : result.errorAr };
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
      ok: false,
      errorCode: 'admin_required',
      messageAr: 'الواجهة دي للأدمن بس — سجّل دخول بحساب الأدمن وحاول تاني.',
    });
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
    // Normalized: '#sk-abc123' / 'SKABC123' -> 'SK-ABC123'.
    const orderCode = normalizeOrderCode(
      str(body.orderCode ?? body.order_code ?? body.id, 80),
    );
    if (!['approve', 'reject', 'archive', 'delete'].includes(action)) {
      res.status(400).json({
        ok: false,
        errorCode: 'unknown_action',
        messageAr: 'الإجراء ده مش مدعوم — المتاح: approve / reject / archive / delete.',
      });
      return;
    }
    if (!orderCode) {
      res.status(400).json({
        ok: false,
        errorCode: 'validation',
        messageAr: 'رقم الطلب لازم يكون بصيغة SK-XXXXXX.',
      });
      return;
    }

    if (action !== 'approve') {
      const reason = str(body.reason ?? body.rejectionReason, 500);
      if (action === 'delete') {
        const confirmCode = normalizeOrderCode(str(body.confirmCode ?? body.confirm_code, 80));
        if (confirmCode !== orderCode) {
          res.status(400).json({
            ok: false,
            errorCode: 'confirm_required',
            messageAr: 'الحذف النهائي محتاج تأكيد برقم الطلب نفسه (confirmCode).',
            orderCode,
          });
          return;
        }
      }
      const result = await runAdminAction(cfg, action as AdminAction, orderCode, reason);
      if (result.notFound) {
        res.status(404).json({
          ok: false,
          errorCode: 'not_found',
          messageAr: 'الطلب ده مش موجود على السيرفر.',
          orderCode,
        });
        return;
      }
      if (!result.ok) {
        res.status(502).json({
          ok: false,
          errorCode: `${action}_failed`,
          messageAr: 'الإجراء فشل على السيرفر — حاول تاني من لوحة الأدمن.',
          orderCode,
          warnings: result.warnings,
        });
        return;
      }
      const statusAr =
        action === 'reject' ? 'اترفض' : action === 'archive' ? 'اتأرشف ومش هيظهر للعميل' : 'اتحذف نهائياً واتحرر رابطه';
      // Reject -> customer decision email (reason + re-upload/track
      // link), non-blocking, recorded on email_notified/error.
      const customerEmail =
        action === 'reject'
          ? await fireCustomerDecisionEmail(cfg, orderCode, 'rejected', reason)
          : null;
      const warnings = [...result.warnings];
      if (customerEmail && !customerEmail.notified && customerEmail.errorAr) {
        warnings.push(customerEmail.errorAr);
      }
      res.status(200).json({
        ok: true,
        action,
        orderCode,
        storeSlug: result.storeSlug,
        status: action === 'reject' ? 'rejected' : action === 'archive' ? 'archived' : 'deleted',
        atomic: result.atomic,
        ...(customerEmail ? { customerEmail } : {}),
        messageAr: `طلب ${orderCode} ${statusAr}.`,
        warnings,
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
    // M5: purchased_templates append (approved) on the customer
    // profile, deduped against the submit-time pending entry.
    const purchased = await syncPurchasedOnApprove(cfg, orderCode);
    const warnings = [...outcome.warnings];
    if (!purchased.synced && purchased.warningAr) warnings.push(purchased.warningAr);
    // Referral credit: approval = paid+approved, so the referrer's
    // pending referral flips to credited (idempotent; the SQL
    // trigger on website_orders does the same for non-API approvals,
    // and status reads reconcile anything missed).
    const referralCredit = await creditReferralForOrder(cfg, orderCode);
    if (referralCredit.warningAr) warnings.push(referralCredit.warningAr);
    // Approve -> customer congrats email (live store + dashboard
    // links + order code), non-blocking, recorded email_notified.
    const customerEmail = await fireCustomerDecisionEmail(cfg, orderCode, 'approved');
    if (!customerEmail.notified && customerEmail.errorAr) warnings.push(customerEmail.errorAr);
    res.status(200).json({
      ok: true,
      orderCode,
      storeSlug: outcome.storeSlug,
      status: 'approved',
      atomic: outcome.atomic,
      // Full store_config stamping lives in the admin client
      // (OwnerAdminPage.handleApproveAndDeploy) — it must still run.
      stampingRequired: true,
      purchasedTemplateSynced: purchased.synced,
      referralCredited: referralCredit.credited,
      referrerSlug: referralCredit.referrerSlug || null,
      customerEmail,
      messageAr: 'الطلب اتعتمد والمتجر بقى لايف — كمّل خطوة تجهيز المتجر من لوحة الأدمن.',
      warnings,
    });
  } catch {
    res.status(502).json({
      ok: false,
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة على السيرفر — حاول تاني.',
    });
  }
}
