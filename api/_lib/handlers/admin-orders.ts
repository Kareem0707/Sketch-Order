// Sketch Order — M3/M5 admin orders API (2026-12-13; M5 actions
// completed by Worker C same day).
//   GET  /api/admin/orders
//        -> merged admin_orders + website_orders list (website_orders
//           is the source of truth; admin mirror overlays its fields).
//   POST /api/admin/orders { action:'approve', orderCode, stamp? }
//        -> FLOW-48 ordering: (1) stamp + activate tenant_stores
//           server-side (the admin client sends the stamped tenant
//           it built from the template defaults + ordered config;
//           without a stamp payload the order's own store_config
//           is stamped), (2) mark approved (approve_order_sync RPC
//           when migrated, sequential fallback otherwise), verify
//           by readback, and ONLY THEN (3) referral credit
//           (idempotent on referred_order_code) + customer email.
//           A failure in (1)/(2) rolls the stamp/statuses back and
//           neither credit nor email fires.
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
//        -> SOFT-ARCHIVE (CODE-23): order + store archived,
//           tenant_orders untouched, nothing hard-deleted.
//           confirmCode must equal the normalized orderCode.
//
// AUTH: the HttpOnly sketch_admin_session cookie ONLY
// (POST /api/admin/login; Stage 1 M5) — the ADMIN_OWNER_EMAIL
// owner is THE platform admin; everyone else gets the uniform
// 401 admin_session_required. Missing
// SUPABASE_SERVICE_ROLE_KEY -> 503 missing_service_role (honest,
// never fake data).
//
// The stamped store_config is still BUILT client-side
// (OwnerAdminPage.handleApproveAndDeploy: template defaults under
// the ordered config), but it is now SENT with the approve call
// and WRITTEN server-side before anything else — the old flow
// emailed/credited first and stamped after, so a stamping failure
// left a credited referral + congrats email for a store that
// never went live (FLOW-48).

import {
  isSameOrigin,
  markEmailNotified,
  parseBody,
  str,
  supabaseRest,
  supabaseRestAllPages,
  supabaseServiceConfig,
  withTimeoutAbortable,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import { adminAuthFailure } from '../admin-guard.ts';
import { canonicalizeEmail } from '../../../config/referral.ts';
import { stripSpecialLockedOverrides } from '../../../config/template-tiers.ts';
import { sanitizeConfigCopyOverrides } from '../../../config/copy-overrides.ts';
import { appendPurchasedTemplate } from '../purchased-templates.ts';
import { sendCustomerDecisionEmail } from '../send-customer-decision-email.ts';
import { normalizeOrderCode } from '../normalize.ts';
import { creditReferralForOrder } from '../referral.ts';
import {
  sanitizePaymentSettingsUrls,
  sanitizeStoreConfigPaymentUrls,
} from '../payment-url-guard.ts';

type Row = Record<string, unknown>;

async function listMerged(cfg: SupabaseConfig): Promise<Row[] | null> {
  // DB-23: paginated to completion in (created_at,id) order — the
  // old limit=200 silently hid every older order from the admin.
  const [adminRead, websiteRead] = await Promise.all([
    supabaseRestAllPages(cfg, 'admin_orders?select=*'),
    supabaseRestAllPages(cfg, 'website_orders?select=*'),
  ]);
  if (!websiteRead.complete) return null;
  const adminRows = adminRead.rows;
  const adminByCode = new Map<string, Row>();
  for (const row of adminRows) {
    const code = str(row.order_code, 40).toUpperCase();
    if (code) adminByCode.set(code, row);
  }

  const merged: Row[] = [];
  const seen = new Set<string>();
  for (const w of websiteRead.rows) {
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
  /** FLOW-49: order is not in a pending state — no transition ran. */
  notPending?: boolean;
  currentStatus?: string;
  alreadyApproved?: boolean;
  emailAlreadyNotified?: boolean;
}

const asObj = (v: unknown): Row =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {};

/** Merge the stamped config over the existing tenant row's config:
 *  products by id (stamp wins, existing-only kept unless the stamp
 *  tombstoned it, existing tombstones always win), portal-managed
 *  merchantSettings/paymentSettings preserved when the stamp lacks
 *  them. Mirrors the core of storePersistence.mergeStoreConfigs. */
function mergeStampedConfig(existing: Row, stamped: Row): Row {
  const existingProducts = Array.isArray(existing.products) ? (existing.products as Row[]) : [];
  const stampedProducts = Array.isArray(stamped.products) ? (stamped.products as Row[]) : [];
  const existingTombstones = new Set(
    Array.isArray(existing.deletedProductIds) ? (existing.deletedProductIds as string[]) : [],
  );
  const stampedTombstones = new Set(
    Array.isArray(stamped.deletedProductIds) ? (stamped.deletedProductIds as string[]) : [],
  );
  const merged: Row[] = [];
  const seen = new Set<string>();
  for (const product of stampedProducts) {
    const id = str(product.id, 160);
    if (!id || seen.has(id) || existingTombstones.has(id)) continue;
    seen.add(id);
    merged.push(product);
  }
  for (const product of existingProducts) {
    const id = str(product.id, 160);
    if (!id || seen.has(id) || stampedTombstones.has(id) || existingTombstones.has(id)) continue;
    seen.add(id);
    merged.push(product);
  }
  const tombstones = new Set([...existingTombstones, ...stampedTombstones]);
  for (const product of merged) tombstones.delete(str(product.id, 160));
  return {
    ...existing,
    ...stamped,
    products: merged,
    categories: Array.isArray(stamped.categories) ? stamped.categories : existing.categories,
    deletedProductIds: tombstones.size > 0 ? [...tombstones] : undefined,
    // Copy overrides: stamped present (even {}) is authoritative
    // so Studio resets stick; absent preserves the live store's.
    copyOverrides:
      stamped.copyOverrides !== undefined
        ? stamped.copyOverrides
        : existing.copyOverrides,
    imageOverrides:
      stamped.imageOverrides !== undefined
        ? stamped.imageOverrides
        : existing.imageOverrides,
    merchantSettings: stamped.merchantSettings ?? existing.merchantSettings,
    paymentSettings: stamped.paymentSettings ?? existing.paymentSettings,
    configUpdatedAt: new Date().toISOString(),
  };
}

interface StampResult {
  ok: boolean;
  /** Pre-stamp tenant row (null when the stamp created it). */
  snapshot: Row | null;
  warnings: string[];
}

/**
 * Step 1 of approve: write the stamped tenant_stores row and
 * activate it. Nothing else (order status, referral, email) has
 * happened yet, so a failure here is a clean no-op for the rest.
 */
async function stampTenantStore(
  cfg: SupabaseConfig,
  order: Row,
  stamp: Row | null,
): Promise<StampResult> {
  const warnings: string[] = [];
  const storeSlug = str(order.subdomain, 80);
  const existingRes = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}&select=*&limit=1`,
  );
  const snapshot =
    existingRes.ok && Array.isArray(existingRes.data) && existingRes.data.length
      ? (existingRes.data[0] as Row)
      : null;

  const stampedConfig = stamp ? asObj(stamp.storeConfig) : asObj(order.store_config);
  // DB-09 owner epoch: slug reuse by a DIFFERENT canonical owner
  // starts FRESH — the previous owner's products, merchant/payment
  // settings and counters are never inherited. Same owner (re-
  // approval) keeps the merge behaviour.
  const newOwnerEmail =
    str(stamp?.ownerEmail, 200) || str(order.customer_email, 200);
  const prevOwnerEmail = snapshot ? str(snapshot.owner_email, 200) : '';
  const ownerEpochChanged = Boolean(
    snapshot &&
      canonicalizeEmail(prevOwnerEmail) &&
      canonicalizeEmail(newOwnerEmail) &&
      canonicalizeEmail(prevOwnerEmail) !== canonicalizeEmail(newOwnerEmail),
  );
  if (ownerEpochChanged) {
    warnings.push(
      'الرابط كان لمالك مختلف — المتجر اتفعّل كنسخة جديدة من غير منتجات/إعدادات دفع المالك السابق.',
    );
  }
  // Module 2: payment links are allowlist-sanitized at stamp time
  // too (config mirror + payment_settings_json column below), so a
  // non-allowlisted link can never go live with the store.
  // Dual-tier (Phase 1): locked design overrides are stripped at
  // stamp too — the merge with a previous same-owner snapshot must
  // not resurrect them on a special template. Row template
  // authority (same expression as template_id below): the order's
  // template wins over the stamp payload. Flexible = unchanged.
  const mergedConfig = stripSpecialLockedOverrides(
    sanitizeConfigCopyOverrides(
    sanitizeStoreConfigPaymentUrls(
      snapshot && !ownerEpochChanged
        ? mergeStampedConfig(asObj(snapshot.store_config), stampedConfig)
        : stampedConfig,
    ),
    ),
    str(order.template_id, 80) || str(stamp?.templateId, 80),
  );
  const now = new Date().toISOString();
  const row: Row = {
    subdomain: storeSlug,
    brand_name: str(stamp?.brandName, 160) || str(order.brand_name, 160),
    owner_name: str(stamp?.ownerName, 160) || str(order.client_name, 160),
    owner_phone: str(stamp?.ownerPhone, 60) || str(order.whatsapp_number, 60),
    owner_email: str(stamp?.ownerEmail, 200) || str(order.customer_email, 200) || null,
    plan_tier: str(stamp?.planTier, 40) || str(order.selected_plan, 40) || 'standard',
    status: 'active',
    is_live: true,
    approved_at: ownerEpochChanged ? now : str(snapshot?.approved_at, 60) || now,
    // Row template authority: the order's template wins over the payload.
    template_id: str(order.template_id, 80) || str(stamp?.templateId, 80),
    store_config: mergedConfig,
    // Counters: preserve same-owner live store's; new/epoch at 0.
    ...(snapshot && !ownerEpochChanged
      ? {}
      : { sales_total: 0, orders_count: 0 }),
    // Payment settings: stamped wins; epoch change clears the
    // previous owner's numbers instead of inheriting them.
    ...(mergedConfig.paymentSettings
      ? { payment_settings_json: sanitizePaymentSettingsUrls(mergedConfig.paymentSettings).settings }
      : ownerEpochChanged
        ? { payment_settings_json: null }
        : {}),
  };
  let upsert = await supabaseRest(cfg, 'tenant_stores?on_conflict=subdomain', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(row),
  });
  // Pre-migration columns: strip and retry (status='active' alone
  // still activates; is_live mirrors it via trigger once migrated).
  for (const column of ['payment_settings_json', 'is_live', 'approved_at']) {
    if (upsert.ok || !JSON.stringify(upsert.data ?? '').includes(column)) continue;
    delete row[column];
    warnings.push(`عمود ${column} لسه مش موجود في قاعدة البيانات — الاعتماد كمل من غيره.`);
    upsert = await supabaseRest(cfg, 'tenant_stores?on_conflict=subdomain', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(row),
    });
  }
  if (!upsert.ok) {
    return { ok: false, snapshot, warnings: [...warnings, 'حفظ/تفعيل متجر العميل (tenant_stores) فشل — الاعتماد وقف قبل أي إيميل أو إحالة.'] };
  }
  // Readback verify: the store really is active with the stamp.
  const verify = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}&select=subdomain,status,store_config&limit=1`,
  );
  const verified =
    verify.ok && Array.isArray(verify.data) && verify.data.length
      ? (verify.data[0] as Row)
      : null;
  if (!verified || str(verified.status, 40) !== 'active') {
    return { ok: false, snapshot, warnings: [...warnings, 'التحقق بعد تفعيل المتجر فشل — الاعتماد وقف قبل أي إيميل أو إحالة.'] };
  }
  return { ok: true, snapshot, warnings };
}

/** Undo a stamp (and any partial status flip) after a later step
 *  failed: restore the snapshot row, or remove a row the stamp
 *  created; restore website/admin statuses to their prior values. */
async function rollbackApproval(
  cfg: SupabaseConfig,
  orderCode: string,
  storeSlug: string,
  snapshot: Row | null,
  prevWebsiteStatus: string,
  prevAdminStatus: string,
): Promise<string[]> {
  const warnings: string[] = [];
  if (snapshot) {
    // DB-09: FULL rollback — every snapshot column the stamp could
    // have touched, not a subset (counters/payment/shipping too).
    const restore: Row = {
      brand_name: snapshot.brand_name,
      owner_name: snapshot.owner_name,
      owner_phone: snapshot.owner_phone,
      owner_email: snapshot.owner_email ?? null,
      plan_tier: snapshot.plan_tier,
      status: snapshot.status,
      template_id: snapshot.template_id,
      store_config: snapshot.store_config,
    };
    for (const col of [
      'is_live',
      'approved_at',
      'sales_total',
      'orders_count',
      'payment_settings_json',
      'shipping_rates_json',
      'custom_domain',
      'vercel_status',
      'rejection_reason',
    ]) {
      if (col in snapshot) restore[col] = snapshot[col] ?? null;
    }
    const res = await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}`,
      { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(restore) },
    );
    if (!res.ok) warnings.push('الرجوع بسجل المتجر لحالته قبل الاعتماد فشل — راجعه يدوياً.');
  } else if (storeSlug) {
    const res = await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
    );
    if (!res.ok) warnings.push('حذف سجل المتجر اللي الاعتماد أنشأه فشل — راجعه يدوياً.');
  }
  if (prevWebsiteStatus && prevWebsiteStatus !== 'deployed_live') {
    const res = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&status=eq.deployed_live`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: prevWebsiteStatus }),
      },
    );
    if (!res.ok) warnings.push('الرجوع بحالة الطلب الأساسي فشل — راجعها يدوياً.');
  }
  if (prevAdminStatus && prevAdminStatus !== 'approved') {
    const res = await supabaseRest(
      cfg,
      `admin_orders?order_code=eq.${encodeURIComponent(orderCode)}&status=eq.approved`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: prevAdminStatus }),
      },
    );
    if (!res.ok) warnings.push('الرجوع بحالة نسخة الأدمن فشل — راجعها يدوياً.');
  }
  return warnings;
}

/**
 * FLOW-48 approve: stamp/activate FIRST, mark approved second,
 * verify, and only then let the caller credit the referral and
 * email the customer. `stamp` is the admin client's stamped
 * tenant (validated against the order); absent = stamp from the
 * order's own store_config.
 */
async function approveOrder(
  cfg: SupabaseConfig,
  orderCode: string,
  stamp: Row | null,
): Promise<ApproveOutcome> {
  const found = await supabaseRest(
    cfg,
    `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=*&limit=1`,
  );
  const order =
    found.ok && Array.isArray(found.data) && found.data.length ? (found.data[0] as Row) : null;
  if (!order) {
    return { ok: false, atomic: false, storeSlug: '', warnings: [], notFound: true };
  }
  const storeSlug = str(order.subdomain, 80);
  const prevWebsiteStatus = str(order.status, 40);
  const adminFound = await supabaseRest(
    cfg,
    `admin_orders?order_code=eq.${encodeURIComponent(orderCode)}&select=status,email_notified&limit=1`,
  );
  const adminRow =
    adminFound.ok && Array.isArray(adminFound.data) && adminFound.data.length
      ? (adminFound.data[0] as Row)
      : null;
  const prevAdminStatus = str(adminRow?.status, 40);

  // FLOW-49: approve only from pending states. A rejected/
  // cancelled/archived order must never be resurrected by a stale
  // admin tab — no stamp, no credit, no email.
  if (['rejected', 'cancelled', 'archived'].includes(prevWebsiteStatus)) {
    return {
      ok: false,
      atomic: true,
      storeSlug,
      warnings: [],
      notPending: true,
      currentStatus: prevWebsiteStatus,
    };
  }

  // Already live: the stamp already happened on the first approve.
  // Report it so the caller does not re-email/re-credit (unless the
  // congrats email never landed — then it may still fire).
  if (prevWebsiteStatus === 'deployed_live') {
    const tenant = await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}&select=status&limit=1`,
    );
    const tenantRow =
      tenant.ok && Array.isArray(tenant.data) && tenant.data.length
        ? (tenant.data[0] as Row)
        : null;
    if (tenantRow && str(tenantRow.status, 40) === 'active') {
      return {
        ok: true,
        atomic: true,
        storeSlug,
        warnings: [],
        alreadyApproved: true,
        emailAlreadyNotified:
          adminRow?.email_notified === true || order.email_notified === true,
      };
    }
    // Order says live but the store is not active: fall through and
    // re-stamp (self-heal) before any credit/email.
  }

  // 1) Stamp + activate the tenant store.
  const stamped = await stampTenantStore(cfg, order, stamp);
  if (!stamped.ok) {
    return { ok: false, atomic: false, storeSlug, warnings: stamped.warnings };
  }
  const warnings = [...stamped.warnings];

  // 2) Mark approved: atomic RPC when migrated (its tenant flip is
  // a no-op over our stamp; the referral trigger it fires is safe
  // now that the store is live), sequential fallback otherwise.
  let atomic = false;
  let marked = false;
  const rpc = await supabaseRest(cfg, 'rpc/approve_order_sync', {
    method: 'POST',
    body: JSON.stringify({ p_order_code: orderCode }),
  });
  if (rpc.ok && rpc.data && typeof rpc.data === 'object') {
    const verdict = rpc.data as Row;
    if (verdict.ok === true) {
      atomic = true;
      marked = true;
    } else if (verdict.error === 'not_found') {
      warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus)));
      return { ok: false, atomic: true, storeSlug, warnings, notFound: true };
    } else if (verdict.error === 'not_pending') {
      // FLOW-49: atomic verdict — never fall through to sequential.
      warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus)));
      return {
        ok: false,
        atomic: true,
        storeSlug,
        warnings,
        notPending: true,
        currentStatus: str(verdict.status, 40),
      };
    }
  }
  if (!marked) {
    warnings.push('مايجريشن المزامنة لسه ما اتطبقش — الاعتماد اتعمل بخطوات متتابعة مش ذرّية.');
    const now = new Date().toISOString();
    const websiteUpdate = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&status=in.(pending_review,approved_building)`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ status: 'deployed_live', approved_at: now }),
      },
    );
    if (
      websiteUpdate.ok &&
      Array.isArray(websiteUpdate.data) &&
      websiteUpdate.data.length === 0
    ) {
      warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus)));
      return { ok: false, atomic: false, storeSlug, warnings, notPending: true };
    }
    if (!websiteUpdate.ok) {
      warnings.push('تحديث حالة الطلب الأساسي فشل — الاعتماد اترجع بالكامل.');
      warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus)));
      return { ok: false, atomic: false, storeSlug, warnings };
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
    marked = true;
  }

  // 3) Verify by readback before credit/email.
  const verify = await supabaseRest(
    cfg,
    `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=status,subdomain&limit=1`,
  );
  const verifiedOrder =
    verify.ok && Array.isArray(verify.data) && verify.data.length
      ? (verify.data[0] as Row)
      : null;
  if (!verifiedOrder || str(verifiedOrder.status, 40) !== 'deployed_live') {
    warnings.push('التحقق بعد الاعتماد فشل — الاعتماد اترجع قبل أي إيميل.');
    warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus)));
    return { ok: false, atomic, storeSlug, warnings };
  }

  return { ok: true, atomic, storeSlug, warnings };
}

type AdminAction = 'reject' | 'archive' | 'delete';

interface ActionOutcome {
  ok: boolean;
  atomic: boolean;
  storeSlug: string;
  warnings: string[];
  notFound?: boolean;
  notPending?: boolean;
  currentStatus?: string;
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
  // CODE-23: delete is SOFT-ARCHIVE only. The pre-Wave-4
  // delete_order_sync RPC hard-deleted tenant_orders + the store,
  // so it is never called from here; wave4-data-safety.sql replaces
  // it with a soft-archive version for any other caller.
  const rpc =
    action === 'delete'
      ? { ok: false, status: 0, data: null }
      : await supabaseRest(cfg, ACTION_RPC[action], {
          method: 'POST',
          body: JSON.stringify(
            action === 'reject'
              ? { p_order_code: orderCode, p_reason: reason || null }
              : { p_order_code: orderCode },
          ),
        });
  let rpcNotFound = false;
  if (rpc.ok && rpc.data && typeof rpc.data === 'object') {
    const verdict = rpc.data as Row;
    if (verdict.ok === true) {
      return { ok: true, atomic: true, storeSlug: str(verdict.store_slug, 80), warnings: [] };
    }
    if (verdict.error === 'not_found') {
      // Phase 1.5: the RPC only knows website_orders (exact-case
      // display_id). A mirror-only order (admin_orders row, no
      // website_orders row) or a case-variant code verdicts
      // not_found here but IS actionable — fall through to the
      // sequential path below, which handles mirror-only and
      // matches case-insensitively. Only a genuinely absent order
      // (neither table) returns notFound, from that path.
      rpcNotFound = true;
    }
    if (verdict.error === 'not_pending') {
      // FLOW-49/50: explicit atomic verdict — no sequential retry,
      // no rejection email (caller only emails on ok).
      return {
        ok: false,
        atomic: true,
        storeSlug: str(verdict.store_slug, 80),
        warnings: [],
        notPending: true,
        currentStatus: str(verdict.status, 40),
      };
    }
  }

  const warnings =
    action === 'delete'
      ? ['الحذف بقى أرشفة آمنة (soft-archive): الطلب والمتجر اتأرشفوا وطلبات عملاء المتجر ما اتمسحتش.']
      : rpcNotFound
        ? ['الطلب مش موجود في website_orders بنفس كتابة الكود — الإجراء اتعمل بخطوات متتابعة على النسخة الموجودة (admin_orders / كود مختلف الحالة).']
        : ['مايجريشن المزامنة لسه ما اتطبقش — الإجراء اتعمل بخطوات متتابعة مش ذرّية.'];
  // Case-insensitive exact match (ilike without wildcards): order
  // codes are alphanumerics + dashes, so no LIKE metacharacters.
  const found = await supabaseRest(
    cfg,
    `website_orders?display_id=ilike.${encodeURIComponent(orderCode)}&select=id,display_id,subdomain,status,customer_email&limit=1`,
  );
  const order =
    found.ok && Array.isArray(found.data) && found.data.length ? (found.data[0] as Row) : null;
  const adminFound = order
    ? null
    : await supabaseRest(
        cfg,
        `admin_orders?order_code=ilike.${encodeURIComponent(orderCode)}&select=order_code,store_slug,status&limit=1`,
      );
  const mirror =
    adminFound && adminFound.ok && Array.isArray(adminFound.data) && adminFound.data.length
      ? (adminFound.data[0] as Row)
      : null;
  if (!order && !mirror) {
    return { ok: false, atomic: false, storeSlug: '', warnings, notFound: true };
  }
  const storeSlug = str(order?.subdomain, 80) || str(mirror?.store_slug, 80);
  // Exact stored spelling for every PATCH below (the lookup above
  // is case-insensitive, so orderCode may differ in case).
  const canonicalCode =
    str(order?.display_id, 80) || str(mirror?.order_code, 80) || orderCode;
  // DB-09: archiving/rejecting an OLD order must not kill a NEW
  // store that reused the slug. Tenant patch is owner-bound when
  // the order email is known (canonical owner check in SQL RPCs).
  const orderOwnerEmail = str(order?.customer_email, 200).toLowerCase();
  const tenantOwnerGuard = orderOwnerEmail
    ? `&owner_email=ilike.${encodeURIComponent(orderOwnerEmail)}`
    : '';
  // FLOW-49 fallback guards (pre-RPC schema): reject only from a
  // pending spelling ('pending_review' current, 'pending' legacy);
  // archive is idempotent when already archived. Mirror-only
  // rejects (no website_orders row) proceed on the mirror.
  const currentStatus = str(order?.status, 40);
  if (
    action === 'reject' &&
    order &&
    currentStatus !== 'pending_review' &&
    currentStatus !== 'pending'
  ) {
    return { ok: false, atomic: false, storeSlug, warnings: [], notPending: true, currentStatus };
  }
  if (action === 'archive' && order && currentStatus === 'archived') {
    return { ok: true, atomic: false, storeSlug, warnings: [] };
  }
  const patch = (path: string, body: Row) =>
    supabaseRest(cfg, path, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(body),
    });

  if (action === 'delete') {
    // Soft-archive: website + admin order -> archived, store ->
    // archived/not-live. Tenant (customer) orders are NEVER touched.
    if (order) {
      let websiteUpdate = await patch(
        `website_orders?display_id=eq.${encodeURIComponent(canonicalCode)}`,
        { status: 'archived' },
      );
      if (!websiteUpdate.ok) {
        websiteUpdate = await patch(
          `website_orders?display_id=eq.${encodeURIComponent(canonicalCode)}`,
          { status: 'cancelled' },
        );
      }
      if (!websiteUpdate.ok) {
        return { ok: false, atomic: false, storeSlug, warnings: [...warnings, 'أرشفة الطلب الأساسي فشلت.'] };
      }
    }
    const adminUpdate = await patch(
      `admin_orders?order_code=eq.${encodeURIComponent(canonicalCode)}`,
      { status: 'archived' },
    );
    if (!adminUpdate.ok && mirror) warnings.push('أرشفة نسخة الأدمن (admin_orders) فشلت.');
    if (storeSlug) {
      let storeUpdate = await patch(
        `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}${tenantOwnerGuard}`,
        { status: 'archived', is_live: false },
      );
      if (!storeUpdate.ok) {
        storeUpdate = await patch(
          `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}${tenantOwnerGuard}`,
          { status: 'suspended' },
        );
      }
      if (!storeUpdate.ok) warnings.push('أرشفة سجل المتجر (tenant_stores) فشلت.');
    }
    return { ok: true, atomic: false, storeSlug, warnings };
  }

  // reject | archive
  const websiteStatus = action === 'reject' ? 'rejected' : 'archived';
  const adminStatus = action === 'reject' ? 'rejected' : 'archived';
  if (order) {
    const guard =
      action === 'reject'
        ? '&status=in.(pending_review,pending)'
        : '&status=neq.archived';
    let websiteUpdate = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(canonicalCode)}${guard}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(
          action === 'reject'
            ? { status: websiteStatus, rejection_reason: reason || null }
            : { status: websiteStatus },
        ),
      },
    );
    if (
      websiteUpdate.ok &&
      Array.isArray(websiteUpdate.data) &&
      websiteUpdate.data.length === 0
    ) {
      return { ok: false, atomic: false, storeSlug, warnings: [], notPending: true, currentStatus };
    }
    if (!websiteUpdate.ok) {
      // Pre-migration check constraint / missing column: old spelling.
      websiteUpdate = await patch(
        `website_orders?display_id=eq.${encodeURIComponent(canonicalCode)}${guard}`,
        { status: 'cancelled' },
      );
      if (websiteUpdate.ok) {
        warnings.push('حالة الطلب اتسجلت cancelled (قيد الحالة القديم) — هتبقى rejected/archived بعد المايجريشن.');
      }
    }
    if (!websiteUpdate.ok) {
      return { ok: false, atomic: false, storeSlug, warnings: [...warnings, 'تحديث حالة الطلب الأساسي فشل.'] };
    }
  }
  let adminUpdate = await patch(`admin_orders?order_code=eq.${encodeURIComponent(canonicalCode)}`, {
    status: adminStatus,
    ...(action === 'reject' ? { rejection_reason: reason || null } : {}),
  });
  if (!adminUpdate.ok && action === 'reject') {
    adminUpdate = await patch(`admin_orders?order_code=eq.${encodeURIComponent(canonicalCode)}`, {
      status: adminStatus,
      admin_notes: reason ? `سبب الرفض: ${reason}` : null,
    });
  }
  if (!adminUpdate.ok) warnings.push('تحديث نسخة الأدمن (admin_orders) فشل.');

  if (storeSlug) {
    const storeStatus = action === 'archive' ? 'archived' : 'suspended';
    let storeUpdate = await patch(`tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}${tenantOwnerGuard}`, {
      status: storeStatus,
      is_live: false,
      ...(action === 'reject' ? { rejection_reason: reason || null } : {}),
    });
    if (!storeUpdate.ok) {
      storeUpdate = await patch(`tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}${tenantOwnerGuard}`, {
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
  const result = await withTimeoutAbortable(
    (deadline) =>
      sendCustomerDecisionEmail({
      decision,
      orderCode,
      clientName,
      customerEmail,
      brandName,
      storeSlug,
      planName,
        rejectionReason: rejectionReason || storedReason,
        signal: deadline.signal,
        deadlineAt: deadline.deadlineAt,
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

  const adminAuth = await verifyAdminRequest(req).catch(() => null);
  if (!adminAuth?.ok) {
    // Uniform Stage 1 admin-auth failure (admin-guard shape):
    // 401 admin_session_required, owner address never named.
    const failure = adminAuthFailure(req);
    res.status(failure.status).json(failure.body);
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
      if (result.notPending) {
        res.status(409).json({
          ok: false,
          errorCode: 'not_pending',
          messageAr: 'الطلب ده مش بانتظار المراجعة خلاص — حدّث الصفحة عشان تشوف حالته الحالية.',
          orderCode,
          status: result.currentStatus ?? '',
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
        action === 'reject' ? 'اترفض' : action === 'archive' ? 'اتأرشف ومش هيظهر للعميل' : 'اتأرشف بأمان (طلبات عملاء المتجر محفوظة)';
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
        status: action === 'reject' ? 'rejected' : 'archived',
        atomic: result.atomic,
        ...(customerEmail ? { customerEmail } : {}),
        messageAr: `طلب ${orderCode} ${statusAr}.`,
        warnings,
      });
      return;
    }

    // FLOW-48: the stamped tenant travels WITH the approve call
    // and is written server-side before credit/email. Validate its
    // shape here; approveOrder validates it against the order row
    // (slug/template come from the order, never the payload alone).
    let stamp: Row | null = null;
    if (body.stamp !== undefined && body.stamp !== null) {
      const rawStamp = asObj(body.stamp);
      const stampConfig = asObj(rawStamp.storeConfig);
      const stampBytes = JSON.stringify(rawStamp).length;
      if (
        Object.keys(stampConfig).length === 0 ||
        stampBytes > 4_000_000 ||
        (Array.isArray(stampConfig.products) && stampConfig.products.length > 500)
      ) {
        res.status(400).json({
          ok: false,
          errorCode: 'stamp_invalid',
          messageAr: 'بيانات تجهيز المتجر مش سليمة أو كبيرة أوي — الاعتماد ما اتنفذش.',
          orderCode,
        });
        return;
      }
      stamp = rawStamp;
    }
    const outcome = await approveOrder(cfg, orderCode, stamp);
    if (outcome.notFound) {
      res.status(404).json({
        ok: false,
        errorCode: 'not_found',
        messageAr: 'الطلب ده مش موجود على السيرفر.',
        orderCode,
      });
      return;
    }
    if (outcome.notPending) {
      res.status(409).json({
        ok: false,
        errorCode: 'not_pending',
        messageAr: 'الطلب ده مش بانتظار المراجعة خلاص — حدّث الصفحة عشان تشوف حالته الحالية.',
        orderCode,
        status: outcome.currentStatus ?? '',
        warnings: outcome.warnings,
      });
      return;
    }
    if (!outcome.ok) {
      res.status(502).json({
        ok: false,
        errorCode: 'approve_failed',
        messageAr: 'اعتماد الطلب فشل على السيرفر — ما اتبعتش إيميل ولا اتحسبت إحالة، حاول تاني من لوحة الأدمن.',
        orderCode,
        warnings: outcome.warnings,
      });
      return;
    }
    // Store is stamped, active and verified live. ONLY NOW:
    // purchased-template sync, referral credit (idempotent on
    // referred_order_code), congrats email. A repeat approve of an
    // already-live store does not re-credit/re-email unless the
    // email never landed.
    const warnings = [...outcome.warnings];
    const purchased = await syncPurchasedOnApprove(cfg, orderCode);
    if (!purchased.synced && purchased.warningAr) warnings.push(purchased.warningAr);
    const skipCreditEmail = outcome.alreadyApproved && outcome.emailAlreadyNotified;
    const referralCredit = skipCreditEmail
      ? { credited: false, referrerSlug: '', warningAr: '' }
      : await creditReferralForOrder(cfg, orderCode);
    if (referralCredit.warningAr) warnings.push(referralCredit.warningAr);
    const customerEmail = skipCreditEmail
      ? { notified: true, provider: 'already', errorAr: '' }
      : await fireCustomerDecisionEmail(cfg, orderCode, 'approved');
    if (!customerEmail.notified && customerEmail.errorAr) warnings.push(customerEmail.errorAr);
    res.status(200).json({
      ok: true,
      orderCode,
      storeSlug: outcome.storeSlug,
      status: 'approved',
      atomic: outcome.atomic,
      // Stamping happened server-side inside this call (FLOW-48);
      // the admin client must NOT stamp again after the fact.
      stamped: true,
      stampingRequired: false,
      alreadyApproved: outcome.alreadyApproved === true,
      purchasedTemplateSynced: purchased.synced,
      referralCredited: referralCredit.credited,
      referrerSlug: referralCredit.referrerSlug || null,
      customerEmail,
      messageAr: outcome.alreadyApproved
        ? 'الطلب معتمد والمتجر لايف أصلاً — ما اتكررش إيميل ولا إحالة.'
        : 'الطلب اتعتمد والمتجر بقى لايف.',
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
