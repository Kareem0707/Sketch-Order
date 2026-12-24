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
import {
  mergeCustomizeBuyContractFields,
  normalizeStoreConfigContract,
} from '../../../config/store-config-contract.ts';
import { appendPurchasedTemplate } from '../purchased-templates.ts';
import { sendCustomerDecisionEmail } from '../send-customer-decision-email.ts';
import { normalizeOrderCode } from '../normalize.ts';
import { creditReferralForOrder } from '../referral.ts';
import {
  sanitizePaymentSettingsUrls,
  sanitizeStoreConfigPaymentUrls,
} from '../payment-url-guard.ts';

type Row = Record<string, unknown>;

const WEBSITE_LIST_COLS =
  'id,display_id,client_name,customer_email,whatsapp_number,brand_name,subdomain,selected_plan,plan_name,amount,payment_method,transaction_ref,receipt_path,receipt_name,notes,status,rejection_reason,created_at,approved_at,email_notified,admin_email_notified,customer_email_notified';
const ADMIN_LIST_COLS =
  'id,order_code,customer_name,customer_email,customer_phone,store_name,store_slug,plan_id,template_slug,amount_egp,payment_method,receipt_url,status,email_notified,admin_email_notified,customer_email_notified,email_channel,email_error,rejection_reason,admin_notes,created_at';
const stripNewEmailCols = (cols: string): string =>
  cols.replace(',admin_email_notified,customer_email_notified', '');

/** STEP1 admin pagination: bounded page (limit/offset) with explicit
 *  columns — never select=* over both tables. Mirror-only rows are
 *  merged from the same bounded window; hasMore is honest. */
async function listMerged(
  cfg: SupabaseConfig,
  limit: number,
  offset: number,
): Promise<{ orders: Row[]; hasMore: boolean } | null> {
  const fetchWindow = async (table: string, cols: string) => {
    const path = (c: string) =>
      `${table}?select=${c}&order=created_at.desc,id.desc&limit=${limit + offset + 1}&offset=0`;
    let res = await supabaseRest(cfg, path(cols));
    if (!res.ok) res = await supabaseRest(cfg, path(stripNewEmailCols(cols)));
    return res;
  };
  const [adminRead, websiteRead] = await Promise.all([
    fetchWindow('admin_orders', ADMIN_LIST_COLS),
    fetchWindow('website_orders', WEBSITE_LIST_COLS),
  ]);
  if (!websiteRead.ok || !Array.isArray(websiteRead.data)) return null;
  const websiteRows = websiteRead.data as Row[];
  const adminRows =
    adminRead.ok && Array.isArray(adminRead.data) ? (adminRead.data as Row[]) : [];
  const adminByCode = new Map<string, Row>();
  for (const row of adminRows) {
    const code = str(row.order_code, 40).toUpperCase();
    if (code) adminByCode.set(code, row);
  }
  const merged: Row[] = [];
  const seen = new Set<string>();
  for (const w of websiteRows) {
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
      emailNotified: a ? (a.customer_email_notified ?? a.email_notified) === true : null,
      adminEmailNotified: a ? a.admin_email_notified === true : null,
      customerEmailNotified: a ? (a.customer_email_notified ?? a.email_notified) === true : null,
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
      emailNotified: (a.customer_email_notified ?? a.email_notified) === true,
      adminEmailNotified: a.admin_email_notified === true,
      customerEmailNotified: (a.customer_email_notified ?? a.email_notified) === true,
      emailChannel: str(a.email_channel, 40) || null,
      emailError: str(a.email_error, 500) || null,
      rejectionReason: str(a.rejection_reason, 500) || null,
      adminNotes: str(a.admin_notes, 1000) || null,
      createdAt: str(a.created_at, 60),
      approvedAt: null,
    });
  }
  merged.sort((x, y) => str(y.createdAt, 60).localeCompare(str(x.createdAt, 60)));
  const page = merged.slice(offset, offset + limit);
  return { orders: page, hasMore: merged.length > offset + limit };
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
  blockedReason?: string;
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
  return normalizeStoreConfigContract({
    ...existing,
    ...stamped,
    // STEP1-2 contract: authoritative fields (canvasCleared,
    // background, announcement, social, brand copy, logo toggles)
    // take the stamp's value INCLUDING absence — a re-approved
    // order that cleared them must not resurrect the live values;
    // plan/variant carry-overs are present-wins. Explicit
    // copy/image override rules below still win.
    ...mergeCustomizeBuyContractFields(existing, stamped),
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
  });
}

interface StampResult {
  ok: boolean;
  /** Pre-stamp tenant row (null when the stamp created it). */
  snapshot: Row | null;
  warnings: string[];
  /** configUpdatedAt token this stamp wrote (rollback guard). */
  stampToken: string;
  stampOwnerEmail: string;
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
  // STEP1 DB-authoritative stamp: owner/plan/brand/phone/template
  // come from the ORDER row, never the admin-client stamp payload
  // (payload only supplies storeConfig). A crafted/stale stamp can
  // no longer hand the store to another owner or plan.
  const newOwnerEmail = str(order.customer_email, 200);
  const prevOwnerEmail = snapshot ? str(snapshot.owner_email, 200) : '';
  const orderEpoch = Math.floor(Number(order.store_epoch)) || 0;
  const snapshotEpoch = Math.floor(Number(snapshot?.store_epoch)) || 0;
  const ownerEpochChanged = Boolean(
    snapshot &&
      ((canonicalizeEmail(prevOwnerEmail) &&
        canonicalizeEmail(newOwnerEmail) &&
        canonicalizeEmail(prevOwnerEmail) !== canonicalizeEmail(newOwnerEmail)) ||
        // Submit already overwrote owner_email on revive; the epoch
        // stamped on the order is the surviving evidence.
        (orderEpoch > 0 && snapshotEpoch > 0 && orderEpoch > snapshotEpoch) ||
        (orderEpoch > 1 && snapshotEpoch === 0)),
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
  const mergedConfig = normalizeStoreConfigContract(
    stripSpecialLockedOverrides(
      sanitizeConfigCopyOverrides(
        sanitizeStoreConfigPaymentUrls(
          snapshot && !ownerEpochChanged
            ? mergeStampedConfig(asObj(snapshot.store_config), stampedConfig)
            : stampedConfig,
        ),
      ),
      str(order.template_id, 80),
    ),
  );
  const now = new Date().toISOString();
  // Rollback guard token: only the row carrying THIS stamp may be
  // rolled back by this approval attempt.
  (mergedConfig as Row).configUpdatedAt = now;
  const row: Row = {
    subdomain: storeSlug,
    brand_name: str(order.brand_name, 160),
    owner_name: str(order.client_name, 160),
    owner_phone: str(order.whatsapp_number, 60),
    owner_email: newOwnerEmail || null,
    plan_tier: str(order.selected_plan, 40) || 'standard',
    status: 'active',
    is_live: true,
    approved_at: ownerEpochChanged ? now : str(snapshot?.approved_at, 60) || now,
    // Row template authority: the order's template wins over the payload.
    template_id: str(order.template_id, 80),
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
    // STEP1 epoch reset: shipping/domain/vercel/rejection never
    // carry across owners; epoch advances to the order's epoch.
    ...(ownerEpochChanged
      ? {
          shipping_rates_json: null,
          custom_domain: null,
          vercel_status: null,
          rejection_reason: null,
        }
      : {}),
    ...(orderEpoch > 0 ? { store_epoch: orderEpoch } : {}),
  };
  let upsert = await supabaseRest(cfg, 'tenant_stores?on_conflict=subdomain', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(row),
  });
  // Pre-migration columns: strip and retry (status='active' alone
  // still activates; is_live mirrors it via trigger once migrated).
  for (const column of ['payment_settings_json', 'is_live', 'approved_at', 'shipping_rates_json', 'custom_domain', 'vercel_status', 'rejection_reason', 'store_epoch']) {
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
    return { ok: false, snapshot, stampToken: now, stampOwnerEmail: newOwnerEmail, warnings: [...warnings, 'حفظ/تفعيل متجر العميل (tenant_stores) فشل — الاعتماد وقف قبل أي إيميل أو إحالة.'] };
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
    return { ok: false, snapshot, stampToken: now, stampOwnerEmail: newOwnerEmail, warnings: [...warnings, 'التحقق بعد تفعيل المتجر فشل — الاعتماد وقف قبل أي إيميل أو إحالة.'] };
  }
  return { ok: true, snapshot, stampToken: now, stampOwnerEmail: newOwnerEmail, warnings };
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
  guard: { claimToken?: string; stampToken?: string; stampOwnerEmail?: string } = {},
): Promise<string[]> {
  const warnings: string[] = [];
  // STEP1 guarded rollback: tenant row is touched ONLY while it
  // still carries THIS attempt's stamp (owner + configUpdatedAt
  // token). A concurrent winner's live store is never reverted.
  const tenantGuard =
    (guard.stampOwnerEmail
      ? `&owner_email=ilike.${encodeURIComponent(guard.stampOwnerEmail.replace(/([%_\\])/g, '\\$1'))}`
      : '') +
    (guard.stampToken
      ? `&store_config->>configUpdatedAt=eq.${encodeURIComponent(guard.stampToken)}`
      : '');
  if (snapshot) {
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
      'is_live', 'approved_at', 'sales_total', 'orders_count',
      'payment_settings_json', 'shipping_rates_json', 'custom_domain',
      'vercel_status', 'rejection_reason', 'store_epoch',
    ]) {
      if (col in snapshot) restore[col] = snapshot[col] ?? null;
    }
    const res = await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}${tenantGuard}`,
      { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(restore) },
    );
    if (!res.ok || !Array.isArray(res.data) || res.data.length !== 1) {
      warnings.push('الرجوع بسجل المتجر ما اتعملش (الحارس منع لمس نسخة أحدث/فائزة) — راجعه يدوياً لو لزم.');
    }
  } else if (storeSlug) {
    const res = await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}${tenantGuard}`,
      { method: 'DELETE', headers: { Prefer: 'return=representation' } },
    );
    if (!res.ok || !Array.isArray(res.data) || res.data.length !== 1) {
      warnings.push('حذف سجل المتجر اللي الاعتماد أنشأه ما اتعملش (حارس الملكية) — راجعه يدوياً لو لزم.');
    }
  }
  if (prevWebsiteStatus && prevWebsiteStatus !== 'deployed_live') {
    // Guarded by claim token: only OUR claimed transition reverts.
    const tokenGuard = guard.claimToken
      ? `&approved_at=eq.${encodeURIComponent(guard.claimToken)}`
      : '';
    const res = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&status=in.(approved_building,deployed_live)${tokenGuard}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          status: prevWebsiteStatus === 'approved_building' ? 'pending_review' : prevWebsiteStatus,
          approved_at: null,
        }),
      },
    );
    if (!res.ok || !Array.isArray(res.data) || res.data.length !== 1) {
      warnings.push('الرجوع بحالة الطلب الأساسي ما اتعملش (حارس التوكن) — راجعها يدوياً لو لزم.');
    }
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
  let adminFound = await supabaseRest(
    cfg,
    `admin_orders?order_code=eq.${encodeURIComponent(orderCode)}&select=status,email_notified,customer_email_notified,receipt_url&limit=1`,
  );
  if (!adminFound.ok) {
    adminFound = await supabaseRest(
      cfg,
      `admin_orders?order_code=eq.${encodeURIComponent(orderCode)}&select=status,email_notified,receipt_url&limit=1`,
    );
  }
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
          (adminRow?.customer_email_notified ?? adminRow?.email_notified) === true ||
          (order.customer_email_notified ?? order.email_notified) === true,
      };
    }
    // Order says live but the store is not active: fall through and
    // re-stamp (self-heal) before any credit/email.
  }

  // STEP1 custom-plan guard: a direct custom order is a QUOTE until
  // a price is recorded AND a receipt exists — it can never be
  // approved into a free live store.
  const isCustom = str(order.selected_plan, 40) === 'custom';
  const hasReceipt = Boolean(
    str(order.receipt_path, 500) || str(adminRow?.receipt_url, 500),
  );
  const hasAmount = typeof order.amount === 'number' && order.amount > 0;
  if (isCustom && prevWebsiteStatus !== 'deployed_live' && (!hasAmount || !hasReceipt)) {
    return {
      ok: false, atomic: true, storeSlug,
      warnings: ['طلب مخصص من غير سعر مسجل وإيصال دفع — الاعتماد ممنوع لحد ما يتسجل السعر ويترفع الإيصال.'],
      blockedReason: 'custom_unpaid',
      currentStatus: prevWebsiteStatus,
    };
  }

  // STEP1 CAS FIRST: claim the transition pending -> approved_building
  // with an approved_at token BEFORE stamping. Exactly one concurrent
  // approve wins; losers stamp nothing and roll nothing back. A stale
  // approved_building claim (>2min, crashed attempt) is reclaimable
  // by CAS on its old token. deployed_live self-heal skips the claim.
  let claimToken = '';
  if (prevWebsiteStatus !== 'deployed_live') {
    claimToken = new Date().toISOString();
    let claimGuard = '';
    if (prevWebsiteStatus === 'approved_building') {
      const prevApprovedAt = str(order.approved_at, 60);
      const ageMs = prevApprovedAt ? Date.now() - Date.parse(prevApprovedAt) : Infinity;
      if (ageMs < 120_000) {
        return { ok: false, atomic: true, storeSlug, warnings: [], notPending: true, currentStatus: 'approved_building' };
      }
      claimGuard = prevApprovedAt
        ? `&approved_at=eq.${encodeURIComponent(prevApprovedAt)}`
        : '&approved_at=is.null';
    } else if (['pending_review', 'pending'].includes(prevWebsiteStatus)) {
      claimGuard = `&status=in.(pending_review,pending)`;
    } else {
      return { ok: false, atomic: true, storeSlug, warnings: [], notPending: true, currentStatus: prevWebsiteStatus };
    }
    const claim = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(orderCode)}${prevWebsiteStatus === 'approved_building' ? '&status=eq.approved_building' : ''}${claimGuard}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ status: 'approved_building', approved_at: claimToken }),
      },
    );
    if (!claim.ok || !Array.isArray(claim.data) || claim.data.length !== 1) {
      return { ok: false, atomic: true, storeSlug, warnings: [], notPending: true, currentStatus: prevWebsiteStatus };
    }
  }
  // 1) Stamp + activate the tenant store (claim winner only).
  const stamped = await stampTenantStore(cfg, order, stamp);
  const rollbackGuard = () => ({
    claimToken,
    stampToken: stamped.stampToken,
    stampOwnerEmail: stamped.stampOwnerEmail,
  });
  if (!stamped.ok) {
    const warnings = [...stamped.warnings];
    warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus, rollbackGuard())));
    return { ok: false, atomic: false, storeSlug, warnings };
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
      warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus, rollbackGuard())));
      return { ok: false, atomic: true, storeSlug, warnings, notFound: true };
    } else if (verdict.error === 'not_pending') {
      // FLOW-49: atomic verdict — never fall through to sequential.
      warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus, rollbackGuard())));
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
    const websiteUpdate = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&status=eq.approved_building${claimToken ? `&approved_at=eq.${encodeURIComponent(claimToken)}` : ''}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ status: 'deployed_live' }),
      },
    );
    if (
      websiteUpdate.ok &&
      Array.isArray(websiteUpdate.data) &&
      websiteUpdate.data.length === 0
    ) {
      warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus, rollbackGuard())));
      return { ok: false, atomic: false, storeSlug, warnings, notPending: true };
    }
    if (!websiteUpdate.ok) {
      warnings.push('تحديث حالة الطلب الأساسي فشل — الاعتماد اترجع بالكامل.');
      warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus, rollbackGuard())));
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
    warnings.push(...(await rollbackApproval(cfg, orderCode, storeSlug, stamped.snapshot, prevWebsiteStatus, prevAdminStatus, rollbackGuard())));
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
    ? `&owner_email=ilike.${encodeURIComponent(orderOwnerEmail.replace(/([%_\\])/g, '\\$1'))}`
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
  await markEmailNotified('admin_orders', 'order_code', orderCode, result.ok, result.provider, error, 'customer');
  await markEmailNotified('website_orders', 'display_id', orderCode, result.ok, result.provider, error, 'customer');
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
      const q = req.query ?? {};
      const rawLimit = Number(Array.isArray(q.limit) ? q.limit[0] : q.limit);
      const rawOffset = Number(Array.isArray(q.offset) ? q.offset[0] : q.offset);
      const limit = Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(500, Math.floor(rawLimit))
        : 200;
      const offset = Number.isFinite(rawOffset) && rawOffset > 0
        ? Math.floor(rawOffset)
        : 0;
      const listed = await listMerged(cfg, limit, offset);
      if (!listed) {
        res.status(502).json({
          ok: false,
          errorCode: 'list_failed',
          messageAr: 'جلب الطلبات من السيرفر فشل — حاول تاني.',
        });
        return;
      }
      res.status(200).json({
        ok: true,
        orders: listed.orders,
        count: listed.orders.length,
        pagination: {
          limit,
          offset,
          returned: listed.orders.length,
          hasMore: listed.hasMore,
          nextOffset: listed.hasMore ? offset + limit : null,
        },
      });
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
    if (outcome.blockedReason) {
      res.status(409).json({
        ok: false,
        errorCode: outcome.blockedReason,
        messageAr: outcome.warnings[0] ?? 'الاعتماد ممنوع حالياً.',
        orderCode,
        status: outcome.currentStatus ?? '',
        warnings: outcome.warnings,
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
