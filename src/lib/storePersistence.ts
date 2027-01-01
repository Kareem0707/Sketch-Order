// Sketch Order — dual persistence layer (Phase 2: Supabase migration).
//
// Every function here has two paths:
//   - Supabase configured  -> read/write Postgres + Storage via the anon key.
//   - Not configured      -> the EXACT previous localStorage behavior
//     (same keys, same JSON shapes), so the app works unchanged offline.
// Supabase errors never lose data silently: writes fall back to
// localStorage and report the failure so the caller can surface it.
//
// Row shapes mirror supabase/schema.sql. Client-facing ids (SK-XXXX for
// website orders, ORD-XXXX for tenant orders) are NOT uuids, so they are
// stored in the `display_id` column while `id` stays the uuid primary key.
import { supabase, isSupabaseConfigured } from './supabase';
// Stage 1 K bundle: the admin gateway client is admin-only code.
// Dynamic-import it inside the async admin paths below so shared
// public closures (store/home/templates via this module) never
// carry adminDataApi statically.
const loadAdminDb = async () =>
  (await import('./admin/adminDataApi')).adminDb;
// Pass B bundle (BUN-01): bleed sanitize + hydration live in
// storeSanitize.ts over a compact hashed index — this module no
// longer statically imports the 144-template catalog, so the
// storefront load path stays light. Re-exported for existing
// callers (TenantLiveStore, portal, fixtures).
import {
  ensureSanitizeIndex,
  hydrateStore,
  sanitizeStoreCatalog,
  sanitizeStoreConfig,
} from './storeSanitize';
export {
  ECONOMY_MAX_CATEGORIES,
  ECONOMY_MAX_PRODUCTS,
  capEconomyCategories,
  foreignTemplateHeroFallback,
  sanitizeStoreCatalog,
  sanitizeStoreConfig,
} from './storeSanitize';
import { sendNewOrderEmailToOwner } from './emailNotifications';
import type {
  ClientOrderRequest,
  TenantStoreAccount,
  TenantCustomerOrder,
  TemplateId,
  CustomStoreConfig,
  CustomProduct,
} from '../types';
import { effectiveSectionOrder, normalizeStoreSections } from '../types';
import { isEmptyOverwrite } from './dataLossGuards';
import { normalizeHeroArchetype } from './heroArchetypes';
import {
  fetchPortalOwnerStores,
  fetchPublicStoreBySlug,
  queryOwnerTenantStores,
  type TenantStoreQueryBuilder,
} from './tenantStoreReads';
import { safeLocalSet, safeJsonParse } from './safe';
import { fetchAllPaginated } from './paginated';
import { canonicalizeEmail } from '../../config/referral';
import {
  mergeCustomizeBuyContractFields,
  normalizeStoreConfigContract,
} from '../../config/store-config-contract';
import { uploadReceiptViaServer } from './receiptUpload';
export { uploadTenantOrderReceipt } from './receiptUpload';
import {
  formatStoredTimestamp,
  readLocalStores,
  readLocalTenantOrders,
  tenantOrderRowToCustomerOrder,
  tenantStoreRowToAccount,
  writeLocalStores,
  writeLocalTenantOrders,
  type TenantOrderRow,
  type TenantStoreRow,
} from './storeRowMappers';
export {
  shippingSettingsFromColumn,
  tenantOrderRowToCustomerOrder,
  tenantStoreRowToAccount,
  type TenantOrderRow,
  type TenantStoreRow,
} from './storeRowMappers';

const ORDERS_KEY = 'sketch_order_client_requests';

// ---------------------------------------------------------------------------
// Database row shapes (snake_case, as returned by PostgREST)
// ---------------------------------------------------------------------------
export interface WebsiteOrderRow {
  id: string;
  display_id: string | null;
  created_at: string;
  client_name: string;
  customer_email: string | null;
  is_google_verified: boolean;
  whatsapp_number: string;
  brand_name: string;
  subdomain: string;
  selected_plan: 'standard' | 'pro' | 'custom';
  plan_name: string;
  amount: number | null;
  template_id: string;
  template_name: string;
  payment_method: string;
  transaction_ref: string | null;
  receipt_path: string | null;
  receipt_name: string | null;
  receipt_uploaded_at: string | null;
  notes: string | null;
  status: string;
  approved_at: string | null;
  // The Studio draft config the client ordered with (template, products,
  // accent, colorSchemeId). Added 2026-12-01 — see the ALTER TABLE in
  // supabase/schema.sql; the live DB needs that one line run before the
  // column exists (the insert below retries without it until then).
  store_config?: CustomStoreConfig | null;
  // Admin OS M8 promo (amount = discounted total). Columns added by
  // supabase/admin-schema.sql; insert retries without them pre-SQL.
  promo_code?: string | null;
  original_amount?: number | null;
  discount_pct?: number | null;
  // Referral coupon columns (supabase/referral-system.sql). The server
  // submit path writes them; this mapper must read them back or the
  // admin/approval flow loses which referrer to credit.
  referral_code?: string | null;
  referrer_slug?: string | null;
}

// ---------------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------------
// TZ-2 (Pass B): stored timestamp is ISO-8601 UTC, display formats
// at render (formatDateArLatin, Cairo). The old Arabic display
// string reparsed viewer-local and broke analytics/toast ages.
export function websiteOrderRowToClientOrder(
  row: WebsiteOrderRow,
  receiptSignedUrl?: string,
): ClientOrderRequest {
  return {
    id: row.display_id || row.id,
    // Keep the row uuid: update/delete match on it, never on the
    // display id alone (2026-12-10 — 4-digit display ids collided).
    uuid: row.id,
    createdAt: formatStoredTimestamp(row.created_at),
    clientName: row.client_name,
    customerEmail: row.customer_email ?? undefined,
    isGoogleVerified: row.is_google_verified,
    whatsappNumber: row.whatsapp_number,
    brandName: row.brand_name,
    subdomain: row.subdomain,
    selectedPlan: row.selected_plan,
    planName: row.plan_name,
    // Custom plans have no numeric amount; the DB stores NULL for them.
    amount: row.amount === null ? '' : row.amount,
    templateId: row.template_id as TemplateId,
    templateName: row.template_name,
    // Live rows before the fix only ever stored 'instapay', so anything
    // else that is not 'vodafone_cash' falls back to 'instapay'.
    paymentMethod: row.payment_method === 'vodafone_cash' ? 'vodafone_cash' : 'instapay',
    transactionRef: row.transaction_ref ?? undefined,
    receiptImageUrl: receiptSignedUrl,
    receiptImageName: row.receipt_name ?? undefined,
    receiptUploadedAt: row.receipt_uploaded_at ?? undefined,
    // Storage path (receipts/<uuid>/<file>) — the signed URL above
    // expires after 1h, so the admin viewer mints a fresh one from this.
    receiptPath: row.receipt_path ?? undefined,
    // The client's picked governorate travels inside store_config
    // (website_orders has no governorate column).
    governorate: row.store_config?.governorate ?? undefined,
    notes: row.notes ?? undefined,
    promoCode: row.promo_code ?? undefined,
    originalAmount: row.original_amount ?? undefined,
    discountPct: row.discount_pct ?? undefined,
    referralCode: row.referral_code ?? undefined,
    referrerSlug: row.referrer_slug ?? undefined,
    status: row.status as ClientOrderRequest['status'],
    approvedAt: row.approved_at ? formatStoredTimestamp(row.approved_at) : undefined,
    customStoreConfig: row.store_config ?? undefined,
  };
}

function clientOrderToWebsiteOrderRow(
  order: ClientOrderRequest,
  receiptPath: string | null,
): Record<string, unknown> {
  const numericAmount =
    typeof order.amount === 'number' ? order.amount : Number(order.amount);
  return {
    display_id: order.id,
    client_name: order.clientName,
    customer_email: order.customerEmail ?? null,
    is_google_verified: order.isGoogleVerified ?? false,
    whatsapp_number: order.whatsappNumber,
    brand_name: order.brandName,
    subdomain: order.subdomain,
    selected_plan: order.selectedPlan,
    plan_name: order.planName,
    // Non-numeric amounts (custom plans) are stored as NULL.
    amount: Number.isFinite(numericAmount) ? numericAmount : null,
    template_id: order.templateId,
    template_name: order.templateName,
    // Was hardcoded 'instapay' — a Vodafone Cash order was recorded as
    // InstaPay. Pass through the method the client actually picked.
    payment_method: order.paymentMethod,
    transaction_ref: order.transactionRef ?? null,
    receipt_path: receiptPath,
    receipt_name: order.receiptImageName ?? null,
    receipt_uploaded_at: order.receiptUploadedAt ?? null,
    notes: order.notes ?? null,
    // M8 promo: amount above is already the discounted total.
    promo_code: order.promoCode ?? null,
    original_amount: order.originalAmount ?? null,
    discount_pct: order.discountPct ?? null,
    referral_code: order.referralCode ?? null,
    referrer_slug: order.referrerSlug ?? null,
    status: order.status,
    // The ordered Studio config — approval reads colorSchemeId out of it
    // and stamps it into the deployed store's store_config.
    // The client's picked governorate is merged into store_config too:
    // website_orders has no governorate column, so this is how the value
    // survives the Supabase round-trip (local orders keep it directly).
    store_config: order.customStoreConfig
      ? { ...order.customStoreConfig, governorate: order.governorate ?? order.customStoreConfig.governorate }
      : null,
  };
}

function tenantStoreAccountToRow(
  store: TenantStoreAccount,
  includePaymentColumn = true,
): Record<string, unknown> {
  const paymentSettings = store.paymentSettingsJson ?? store.storeConfig.paymentSettings;
  return {
    // Module 2 column; omitted on the pre-SQL retry (the
    // store_config.paymentSettings mirror still carries the data).
    ...(includePaymentColumn && paymentSettings
      ? { payment_settings_json: paymentSettings }
      : {}),
    subdomain: store.subdomain,
    brand_name: store.brandName,
    owner_name: store.ownerName,
    owner_phone: store.ownerPhone,
    owner_email: store.ownerEmail ?? null,
    plan_tier: store.planTier,
    status: store.status,
    template_id: store.templateId,
    store_config: store.storeConfig,
    sales_total: store.salesTotal,
    orders_count: store.ordersCount,
    custom_domain: store.customDomain ?? null,
    vercel_status: store.vercelStatus ?? null,
  };
}

// ---------------------------------------------------------------------------
// localStorage helpers (exact previous behavior)
// ---------------------------------------------------------------------------
function readLocalOrders(): ClientOrderRequest[] {
  try {
    const raw = localStorage.getItem(ORDERS_KEY);
    return safeJsonParse<ClientOrderRequest[]>(raw, [], Array.isArray);
  } catch {
    return [];
  }
}

function writeLocalOrders(orders: ClientOrderRequest[]): void {
  try {
    safeLocalSet(ORDERS_KEY, JSON.stringify(orders));
  } catch (e) {
    console.error(e);
  }
}

// ---------------------------------------------------------------------------
// Website orders (client buying a website)
// ---------------------------------------------------------------------------
export type SaveResult = { savedTo: 'supabase' | 'local'; error?: string };

function saveWebsiteOrderLocal(order: ClientOrderRequest): void {
  const existing = readLocalOrders();
  // Idempotent local fallback: a retry of the same order (same display
  // id / row uuid) replaces its previous local copy instead of stacking
  // duplicates the admin would approve twice.
  const rest = existing.filter(
    (o) => o.id !== order.id && !(order.uuid && o.uuid === order.uuid),
  );
  writeLocalOrders([order, ...rest]);
}

/**
 * Submit a website order (legacy path; checkout normally goes
 * through POST /api/orders/submit). When Supabase is configured the
 * order is inserted into `website_orders` and the receipt is
 * uploaded through POST /api/orders/upload-receipt (WAVE 3
 * SEC11/21/34: server magic-byte validation, private order-receipts
 * bucket, `SK-XXXXXX/<uuid>.<ext>` path — no direct anon storage
 * insert from the browser).
 * On ANY Supabase failure the order is saved to localStorage instead
 * (same as before) and the error is returned — the order is never lost.
 */
export async function submitWebsiteOrder(
  order: ClientOrderRequest,
  receiptFile: File | null,
  turnstileToken?: string,
): Promise<SaveResult> {
  if (!isSupabaseConfigured || !supabase) {
    saveWebsiteOrderLocal(order);
    return { savedTo: 'local' };
  }

  // The row id is generated here, not read back from the database:
  // anon has no SELECT policy on website_orders (customer PII stays
  // admin-only), so `.insert().select('id')` would return zero rows and
  // fail even though the insert itself succeeded.
  const newRowId = crypto.randomUUID();
  // The receipt is uploaded BEFORE the row is inserted, so the row is
  // created with receipt_path already set. The old flow inserted the row
  // and then updated it, but that UPDATE kept failing (anon cannot read
  // the `id` column the update's WHERE clause needs), leaving
  // receipt_path NULL even though the file had uploaded fine.
  let receiptPath: string | null = null;
  let insertedRowId: string | null = null;
  try {
    if (receiptFile) {
      receiptPath = await uploadWebsiteOrderReceipt(order.id, receiptFile, turnstileToken);
      if (!receiptPath) {
        throw new Error('receipt upload failed (server upload-receipt endpoint)');
      }
    }

    // The ordered Studio config travels in store_config (added 2026-12-01).
    // If the live DB predates that column the insert fails with Postgres
    // 42703 (undefined column) — retry WITHOUT it so the order still saves
    // online (the scheme id is simply not recorded for that order) instead
    // of dropping the whole order to the local fallback.
    const orderRow: Record<string, unknown> = { id: newRowId, ...clientOrderToWebsiteOrderRow(order, receiptPath) };
    let { error } = await supabase.from('website_orders').insert(orderRow);
    if (error && (error as { code?: string }).code === '42703') {
      // Pre-migration DB: drop the optional columns (store_config
      // 2026-12-01, promo columns M8) and retry so the order — with
      // its discounted amount — still saves online.
      const {
        store_config: _droppedStoreConfig,
        promo_code: _droppedPromoCode,
        original_amount: _droppedOriginalAmount,
        discount_pct: _droppedDiscountPct,
        referral_code: _droppedReferralCode,
        referrer_slug: _droppedReferrerSlug,
        ...rowWithoutOptional
      } = orderRow;
      ({ error } = await supabase.from('website_orders').insert(rowWithoutOptional));
    }
    if (error) throw error;
    insertedRowId = newRowId;

    return { savedTo: 'supabase' };
  } catch (err) {
    console.error('Supabase order submit failed, falling back to localStorage:', err);
    // Remove the partial Supabase row so the order exists in exactly one place.
    if (insertedRowId) {
      try {
        await supabase.from('website_orders').delete().eq('id', insertedRowId);
      } catch {
        // Best effort only; the local copy below is the safety net.
      }
    }
    // The receipt is uploaded BEFORE the row is inserted, so an insert
    // failure leaves the just-uploaded object orphaned in the private
    // order-receipts bucket with no order pointing at it. The browser
    // has no delete rights there by design (Wave 3); the orphan is a
    // private, unreferenced object and the local copy below is the
    // safety net.
    saveWebsiteOrderLocal(order);
    return {
      savedTo: 'local',
      error: err instanceof Error ? err.message : 'Supabase save failed',
    };
  }
}

/** Which private bucket a stored receipt path lives in: legacy
 *  `receipts/<uuid>/<file>` paths are in `receipts`; server-uploaded
 *  `SK-XXXXXX/<uuid>.<ext>` paths are in `order-receipts`. */
export function receiptBucketForPath(receiptPath: string): 'receipts' | 'order-receipts' {
  return receiptPath.startsWith('receipts/') ? 'receipts' : 'order-receipts';
}

/** Load website orders, newest first. Falls back to localStorage on error. */
export async function loadWebsiteOrders(): Promise<ClientOrderRequest[]> {
  // Stage 1 G: admin-only read via POST /api/admin/data (cookie
  // gateway) + gateway signed URLs. Gateway failure falls back
  // to the local mirror only — never a direct PII table read.
  try {
    const adminDb = await loadAdminDb();
    const client = adminDb;
    const read = await fetchAllPaginated<WebsiteOrderRow>((from, to, signal) =>
      client
        .from('website_orders')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
        .abortSignal(signal),
    );
    if (!read.complete && read.rows.length === 0) {
      throw new Error(read.error?.message ?? 'website_orders read failed');
    }
    const rows = read.rows;
    const orders: ClientOrderRequest[] = [];
    for (const row of rows) {
      let receiptUrl: string | undefined;
      if (row.receipt_path) {
        const { data: signed, error: signError } = await adminDb.signedUrl(
          receiptBucketForPath(row.receipt_path),
          row.receipt_path,
          3600,
        );
        if (!signError && signed?.signedUrl) receiptUrl = signed.signedUrl;
      }
      orders.push(websiteOrderRowToClientOrder(row, receiptUrl));
    }
    return orders;
  } catch (err) {
    console.error('Supabase orders load failed, falling back to localStorage:', err);
    return readLocalOrders();
  }
}

/** Mint a fresh signed URL for a receipt storage path. Receipt signed
 * URLs expire after 1h, so the admin viewer calls this on view instead
 * of trusting the URL stored at load time. Returns null when Supabase
 * is unconfigured or the signing fails. */
export async function getFreshReceiptSignedUrl(receiptPath: string): Promise<string | null> {
  // Stage 1 G: admin receipt signing via the cookie gateway.
  try {
    const adminDb = await loadAdminDb();
    const { data: signed, error } = await adminDb.signedUrl(
      receiptBucketForPath(receiptPath),
      receiptPath,
      3600,
    );
    if (error || !signed?.signedUrl) return null;
    return signed.signedUrl;
  } catch (err) {
    console.error('Receipt signed URL refresh failed:', err);
    return null;
  }
}

/**
 * Update an order's status in Supabase. Returns false when unconfigured or on error.
 *
 * Identity: match on the row uuid when the order carries one (every order
 * loaded from Supabase does — see websiteOrderRowToClientOrder); the
 * display id (SK-XXXXXX) is only a fallback for local-only orders that
 * were never given a uuid. The old code matched on display_id alone and
 * the 4-digit ids collided, so one order's approval could land on
 * another order. The display_id unique index (migration
 * 20261210_order_display_id_unique.sql) is the database backstop.
 *
 * Admin path: the admin signs in as `authenticated`, and since 2026-12-10
 * that role holds only a receipt-columns UPDATE grant on website_orders
 * (see supabase/schema.sql) — a direct status UPDATE is denied. Status
 * updates go through the SECURITY DEFINER function
 * `admin_update_website_order_status`, which checks the caller's JWT
 * email against the platform admin email (owner only). Until that migration is applied to
 * the live DB the RPC fails with PGRST202 (function not found) and we
 * fall back to the direct update, which still works under the old broad
 * grant — so either apply order (migration first, code second, or the
 * reverse) keeps approvals working.
 */
export async function updateWebsiteOrderStatus(
  order: Pick<ClientOrderRequest, 'id' | 'uuid'>,
  status: ClientOrderRequest['status'],
  approvedAtIso?: string,
): Promise<boolean> {
  try {
    const adminDb = await loadAdminDb();
    if (order.uuid) {
      const { data: rpcOk, error: rpcError } = await adminDb.rpc(
        'admin_update_website_order_status',
        {
          p_order_id: order.uuid,
          p_status: status,
          p_approved_at: approvedAtIso ?? null,
        },
      );
      if (!rpcError) return rpcOk === true;
      // Function not yet created on the live DB (migration not applied):
      // fall back to the direct update below. Any other RPC error (e.g.
      // "not admin" from the function) is real — do not fall back.
      const code = (rpcError as { code?: string }).code;
      const message = (rpcError as { message?: string }).message ?? '';
      if (code !== 'PGRST202' && !/does not exist/i.test(message)) throw rpcError;
    }
    const patch: Record<string, unknown> = { status };
    if (approvedAtIso) patch.approved_at = approvedAtIso;
    const query = adminDb.from('website_orders').update(patch);
    const { error } = order.uuid
      ? await query.eq('id', order.uuid)
      : await query.eq('display_id', order.id);
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('Supabase order status update failed:', err);
    return false;
  }
}

/**
 * Delete a website order from Supabase. Returns false when unconfigured or on error.
 * Matches on the row uuid when known, display id only as a fallback
 * (same collision note as updateWebsiteOrderStatus above).
 */
export async function deleteWebsiteOrder(
  order: Pick<ClientOrderRequest, 'id' | 'uuid'>,
): Promise<boolean> {
  // Zero-data-loss: never issue a delete without a concrete identity.
  if (!order.uuid && !order.id?.trim()) return false;
  try {
    const adminDb = await loadAdminDb();
    const query = adminDb.from('website_orders').delete();
    const { error } = order.uuid
      ? await query.eq('id', order.uuid)
      : await query.eq('display_id', order.id);
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('Supabase order delete failed:', err);
    return false;
  }
}

/**
 * Local-only order save (kept for the admin panel's local path).
 * Zero-data-loss: an empty list never overwrites a non-empty local
 * list — that shape is how a failed load / stale state would erase
 * every local order. The one deliberate exact-replace caller (backup
 * restore, pre-restore snapshot already taken) passes allowEmpty.
 */
export function saveWebsiteOrdersLocal(
  orders: ClientOrderRequest[],
  opts?: { allowEmpty?: boolean },
): void {
  if (!opts?.allowEmpty && isEmptyOverwrite(readLocalOrders().length, orders.length)) {
    console.warn(
      'saveWebsiteOrdersLocal: refused to overwrite non-empty local orders with an empty list',
    );
    return;
  }
  writeLocalOrders(orders);
}

// ---------------------------------------------------------------------------
// Tenant stores (approved, live client stores)
// ---------------------------------------------------------------------------
/** Load all tenant stores, keyed by subdomain. Falls back to
 *  localStorage on error — unless `cloudOnly` (FIX1: the signed-in
 *  merchant dashboard must never display local store records; a
 *  cloud failure yields {} and the gate stays closed). */
export async function loadTenantStores(
  opts?: { cloudOnly?: boolean; viaAdminGateway?: boolean },
): Promise<Record<string, TenantStoreAccount>> {
  await ensureSanitizeIndex();
  if (opts?.viaAdminGateway) {
    // Stage 1 G: admin list via POST /api/admin/data
    // owner_tenant_stores (select-only allowlist). No public-view
    // or direct-table fallback; failure = {} (cloudOnly) / local.
    try {
      const adminDb = await loadAdminDb();
      const read = await fetchAllPaginated<TenantStoreRow>((from, to, signal) =>
        adminDb
          .from('owner_tenant_stores')
          .select('*')
          .order('created_at', { ascending: false })
          .order('tenant_id', { ascending: false })
          .range(from, to)
          .abortSignal(signal),
      );
      if (!read.complete && read.rows.length === 0) {
        throw new Error(read.error?.message ?? 'owner_tenant_stores read failed');
      }
      const stores: Record<string, TenantStoreAccount> = {};
      for (const row of read.rows) {
        stores[row.subdomain] = await hydrateStore(tenantStoreRowToAccount(row));
      }
      return stores;
    } catch (err) {
      console.error('Admin gateway stores load failed:', err);
      return opts.cloudOnly ? {} : readLocalStores();
    }
  }
  if (!isSupabaseConfigured || !supabase) return readLocalStores();
  try {
    // L7: this list is the merchant portal's own stores — never a
    // public/anon enumeration. Primary: POST /api/portal/stores
    // (verified JWT, owner match server-side). No session = no
    // network read at all ({} cloud-only; the portal gate then
    // shows sign-in). API unavailable (local dev / deploy order)
    // falls back to the authenticated owner view (RLS own rows)
    // only — no public-view list, no base table.
    const portal = await fetchPortalOwnerStores();
    if (portal.ok) {
      const stores: Record<string, TenantStoreAccount> = {};
      for (const row of portal.rows as TenantStoreRow[]) {
        stores[row.subdomain] = await hydrateStore(tenantStoreRowToAccount(row));
      }
      return stores;
    }
    if (portal.reason === 'no_session') {
      return opts?.cloudOnly ? {} : readLocalStores();
    }
    const read = await fetchAllPaginated<TenantStoreRow>(async (from, to) => {
      const build = (q: TenantStoreQueryBuilder) =>
        q
          .order('created_at', { ascending: false })
          .order('tenant_id', { ascending: false })
          .range(from, to);
      const result = await queryOwnerTenantStores(build);
      return {
        data: (result.data ?? null) as TenantStoreRow[] | null,
        error: result.error,
      };
    });
    if (!read.complete && read.rows.length === 0) {
      throw new Error(read.error?.message ?? 'tenant_stores read failed');
    }
    const rows = read.rows;
    const stores: Record<string, TenantStoreAccount> = {};
    // Same runtime product top-up as loadTenantStore, so list/portal
    // counts never disagree with the live storefront.
    for (const row of rows) stores[row.subdomain] = await hydrateStore(tenantStoreRowToAccount(row));
    return stores;
  } catch (err) {
    if (opts?.cloudOnly) {
      console.error('Supabase stores load failed (cloud-only, no local fallback):', err);
      return {};
    }
    console.error('Supabase stores load failed, falling back to localStorage:', err);
    return readLocalStores();
  }
}

/**
 * Load the tenant stores owned by one client email, keyed by subdomain.
 * Supabase path: /api/portal/stores (verified JWT) with the
 * authenticated owner view as fallback; the localStorage
 * fallback filters the local stores record by the mapped ownerEmail.
 * Never throws — returns an empty record on any failure.
 */
export async function loadTenantStoresByOwnerEmail(
  email: string,
): Promise<Record<string, TenantStoreAccount>> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return {};
  await ensureSanitizeIndex();
  // DB-15: Gmail alias sign-in must find the owner's stores —
  // match raw, canonical spelling, and the canonical column.
  const canonicalEmail = canonicalizeEmail(cleanEmail) || cleanEmail;
  if (isSupabaseConfigured && supabase) {
    try {
      // L7 primary: POST /api/portal/stores — the server derives
      // the owner from the verified JWT, never from `email`. The
      // response identity must canonical-match the requested
      // email or the rows are discarded (account-switch race must
      // never surface another account's stores). API unavailable
      // falls through to the authenticated owner-view query
      // below; no session = that query issues no request.
      const portal = await fetchPortalOwnerStores();
      if (portal.ok) {
        if (canonicalizeEmail(portal.email) !== canonicalEmail) return {};
        const stores: Record<string, TenantStoreAccount> = {};
        for (const row of portal.rows as TenantStoreRow[]) {
          const before = sanitizeStoreCatalog(tenantStoreRowToAccount(row));
          const after = await hydrateStore(before);
          persistTopUpOnce(before, after);
          stores[row.subdomain] = after;
        }
        return stores;
      }
      const read = await fetchAllPaginated<TenantStoreRow>(async (from, to) => {
        const result = await queryOwnerTenantStores((q) =>
          q
            .or(
              `owner_email.ilike.${cleanEmail},owner_email.ilike.${canonicalEmail},owner_canonical_email.eq.${canonicalEmail}`,
            )
            .order('created_at', { ascending: false })
            .order('tenant_id', { ascending: false })
            .range(from, to),
        );
        return {
          data: (result.data ?? null) as TenantStoreRow[] | null,
          error: result.error,
        };
      });
      let rows = read.rows;
      if (!read.complete && rows.length === 0) {
        // Pre-canonical-column view: retry raw/canonical spellings.
        const retry = await fetchAllPaginated<TenantStoreRow>(async (from, to) => {
          const result = await queryOwnerTenantStores((q) =>
            q
              .or(
                `owner_email.ilike.${cleanEmail},owner_email.ilike.${canonicalEmail}`,
              )
              .order('created_at', { ascending: false })
              .order('tenant_id', { ascending: false })
              .range(from, to),
          );
          return {
            data: (result.data ?? null) as TenantStoreRow[] | null,
            error: result.error,
          };
        });
        if (!retry.complete && retry.rows.length === 0) {
          throw new Error(retry.error?.message ?? 'tenant_stores read failed');
        }
        rows = retry.rows;
      }
      const stores: Record<string, TenantStoreAccount> = {};
      for (const row of rows) {
        const before = sanitizeStoreCatalog(tenantStoreRowToAccount(row));
        const after = await hydrateStore(before);
        persistTopUpOnce(before, after);
        stores[row.subdomain] = after;
      }
      return stores;
    } catch (err) {
      console.error('Supabase stores-by-owner load failed:', err);
      return {};
    }
  }
  const local = readLocalStores();
  const stores: Record<string, TenantStoreAccount> = {};
  for (const [subdomain, store] of Object.entries(local)) {
    if (
      canonicalizeEmail(store.ownerEmail || '') ===
      canonicalizeEmail(cleanEmail)
    ) {
      stores[subdomain] = await hydrateStore(store);
    }
  }
  return stores;
}

/** Load one store by subdomain. Returns null when it does not exist (or is not active for anon). */
export async function loadTenantStore(
  subdomain: string,
  opts?: { cloudOnly?: boolean },
): Promise<TenantStoreAccount | null> {
  await ensureSanitizeIndex();
  if (!isSupabaseConfigured || !supabase) {
    const local = readLocalStores()[subdomain] ?? null;
    return local ? await hydrateStore(local) : null;
  }
  try {
    // L7 owner read primary: POST /api/portal/stores bySlug
    // (verified JWT, owner match server-side; a non-owner slug
    // answers empty, same as missing). Then the authenticated
    // owner view (admin support entry / API unavailable; no
    // session = no request). Everyone else falls through to the
    // sanitized public RPC (active stores, DB-01).
    const portal = await fetchPortalOwnerStores(subdomain);
    if (portal.ok && portal.rows.length > 0) {
      const before = sanitizeStoreCatalog(
        tenantStoreRowToAccount(portal.rows[0] as TenantStoreRow),
      );
      const after = await hydrateStore(before);
      persistTopUpOnce(before, after);
      return after;
    }
    const owner = await queryOwnerTenantStores((q) =>
      q.eq('subdomain', subdomain).maybeSingle(),
    );
    if (!owner.error && owner.data) {
      const before = sanitizeStoreCatalog(
        tenantStoreRowToAccount(owner.data as TenantStoreRow),
      );
      const after = await hydrateStore(before);
      persistTopUpOnce(before, after);
      return after;
    }
    // DB-01: sanitized get_public_store_by_slug RPC (view/base
    // fallbacks inside the helper for pre-Pass-A deploys).
    const { data, error } = await fetchPublicStoreBySlug(subdomain);
    if (error || !data) return null;
    return hydrateStore(tenantStoreRowToAccount(data as TenantStoreRow), {
      topUp: false,
    });
  } catch (err) {
    if (opts?.cloudOnly) {
      console.error('Supabase store load failed (cloud-only, no local fallback):', err);
      return null;
    }
    console.error('Supabase store load failed, falling back to localStorage:', err);
    const local = readLocalStores()[subdomain] ?? null;
    return local ? await hydrateStore(local) : null;
  }
}

// ---------------------------------------------------------------------------
// Cross-template bleed sanitize + hydration: storeSanitize.ts
// (hashed index, Pass B). persistTopUpOnce stays here because it
// writes through saveTenantStoreDetailed below.
// ---------------------------------------------------------------------------
const topUpPersistAttempted = new Set<string>();
/** Persist a top-up the owner hydration added, once per session. */
export function persistTopUpOnce(
  before: TenantStoreAccount,
  after: TenantStoreAccount,
): void {
  const added =
    (after.storeConfig?.products?.length ?? 0) >
    (before.storeConfig?.products?.length ?? 0);
  if (!added || topUpPersistAttempted.has(after.subdomain)) return;
  topUpPersistAttempted.add(after.subdomain);
  void saveTenantStoreDetailed(after, { baseStore: before }).then((r) => {
    if (!r.ok) {
      console.error(
        '[DB-13] top-up persist failed for',
        after.subdomain,
        r.messageAr ?? '',
      );
    }
  });
}

/**
 * Merge two versions of a store config. The Studio draft push and the
 * merchant portal both save the WHOLE store_config, so a blind upsert
 * would silently clobber the other editor's product work. The writer's
 * non-product fields win (store name, tagline, accent, colour scheme,
 * sections, images, custom domain...), but products merge by id:
 *  - merged order is the INCOMING writer's order first (a product the
 *    merchant just added/duplicated in Studio keeps the slot the
 *    preview showed), then base-only products appended;
 *  - a product present in both -> the incoming version wins (latest edit);
 *  - a product only in the base -> kept, unless the incoming writer
 *    deleted it (its id is in incoming.deletedProductIds);
 *  - a product only in the incoming -> kept, unless the base writer
 *    deleted it (its id is in base.deletedProductIds — a stale draft
 *    still holding a portal-deleted product must not resurrect it);
 *  - categories are the incoming writer's list verbatim: the portal
 *    has a real category-delete button, and the old union merge
 *    resurrected every deleted category on the very save that deleted
 *    it. (A category created inline with a product is already in the
 *    writer's list — see saveProduct in the Studio / portal.)
 *  - tombstones are the union of both sides', minus ids that are back
 *    in the merged product list.
 * Studio-managed optional fields (scheme/mode/font/size-guide/sounds/
 * language/highlights/layout/motion/button/offer) are authoritative
 * from the incoming config, INCLUDING absence: clearing a scheme,
 * resetting the size guide or removing every word rule in Studio must
 * stick after the draft JSON round-trip (which drops explicit
 * `undefined` keys) instead of resurrecting the live store's old value
 * on the next autosave. The two fields Studio does not manage —
 * merchantSettings (portal shipping/payments/promos) and planTier —
 * are preserved from the base when the incoming config lacks them.
 * configUpdatedAt is informational (max of both); merge decisions never
 * depend on it — they depend on product ids + tombstones.
 */
export function mergeStoreConfigs(
  base: CustomStoreConfig,
  incoming: CustomStoreConfig,
  authoritativeTemplateId?: string,
): CustomStoreConfig {
  // Cross-template bleed guard (nbt): the store ROW's template_id is
  // authoritative. A config from another template (foreign Studio draft
  // pushed into a live store, or a pending row created from a different
  // template's config) must never union its default catalog/hero into
  // this store — the merged result is sanitized against the row template
  // below, and a foreign incoming writer does not replace the live
  // categories/tagline at all.
  const authTemplateId =
    authoritativeTemplateId ?? incoming.templateId ?? base.templateId;
  const incomingIsForeign =
    !!incoming.templateId && !!authTemplateId && incoming.templateId !== authTemplateId;
  const mergedProducts: CustomProduct[] = [];
  const seen = new Set<string>();
  for (const p of incoming.products ?? []) {
    if (seen.has(p.id)) continue;
    // Base tombstone always wins over an incoming copy: there is no
    // un-delete UI, so a product carrying a tombstone in the live
    // config was deleted by the other editor and this writer is stale.
    if (base.deletedProductIds?.includes(p.id)) continue;
    seen.add(p.id);
    mergedProducts.push(p);
  }
  for (const p of base.products ?? []) {
    if (seen.has(p.id)) continue;
    if (incoming.deletedProductIds?.includes(p.id)) continue;
    if (base.deletedProductIds?.includes(p.id)) continue;
    seen.add(p.id);
    mergedProducts.push(p);
  }
  const tombstones = new Set([
    ...(base.deletedProductIds ?? []),
    ...(incoming.deletedProductIds ?? []),
  ]);
  for (const p of mergedProducts) tombstones.delete(p.id);
  // Images: an incoming images object is authoritative (a cleared
  // slot is '' or absent after JSON); strip empty slots so live
  // `?? fallback` reads never render a broken empty-src image. No
  // images object at all (pre-module config) preserves the base's.
  const rawImages = incomingIsForeign ? base.images : incoming.images ?? base.images;
  const images = rawImages
    ? Object.fromEntries(
        Object.entries(rawImages).filter(([, v]) => typeof v === 'string' && v.trim()),
      )
    : undefined;
  const merged = normalizeStoreSections({
    ...base,
    ...incoming,
    // Foreign-template writer: keep the live store's categories/tagline;
    // its default catalog is filtered by the sanitize below, merchant
    // custom products still merge by id as before.
    ...(incomingIsForeign
      ? {
          categories: [...(base.categories ?? [])],
          tagline: base.tagline,
          // FLOW-39: foreign writer never replaces hero title/image
          // or design world of the live store.
          storeName: base.storeName,
          images: base.images,
          designWorld: base.designWorld,
        }
      : {}),
    products: mergedProducts,
    categories: incomingIsForeign
      ? [...(base.categories ?? [])]
      : Array.isArray(incoming.categories)
        ? [...incoming.categories]
        : [...(base.categories ?? [])],
    deletedProductIds: tombstones.size > 0 ? [...tombstones] : undefined,
    // Sections merge key-by-key (a partial/old incoming object must
    // not flip newer toggles off by omission), then normalize fills
    // any key neither side knew about.
    sections: { ...(base.sections ?? {}), ...(incoming.sections ?? {}) } as CustomStoreConfig['sections'],
    sectionOrder: effectiveSectionOrder(incoming.sectionOrder ?? base.sectionOrder),
    images: images && Object.keys(images).length > 0 ? images : undefined,
    // STEP1-2 customize-buy contract (22 fields + logoUrl bridge):
    // authoritative fields (canvasCleared, background, announcement,
    // social, brand copy, logo toggles...) take the incoming value
    // INCLUDING absence, so clearing them sticks after a JSON
    // round-trip instead of resurrecting the live value; plan/
    // variant carry-overs are present-wins. Explicit copy/image
    // override rules below still win over this spread.
    ...mergeCustomizeBuyContractFields(
      base as unknown as Record<string, unknown>,
      incoming as unknown as Record<string, unknown>,
      incomingIsForeign,
    ),
    // Authoritative Studio-managed optionals (absence = cleared).
    themeId: incoming.themeId,
    colorSchemeId: incoming.colorSchemeId,
    colorMode: incoming.colorMode,
    fontFamily: incoming.fontFamily,
    sizeGuide: incoming.sizeGuide,
    soundsEnabled: incoming.soundsEnabled,
    storeLanguage: incoming.storeLanguage,
    textHighlights: incoming.textHighlights,
    offerEndsAt: incoming.offerEndsAt,
    layoutPreset: incoming.layoutPreset,
    // Hero archetype: Studio-managed, but an old draft/portal save that
    // predates the field must not clear a chosen archetype. Legacy
    // overlay-variant ids normalize to the new architectures here so
    // stored configs self-heal on merge (no data migration).
    heroArchetype:
      normalizeHeroArchetype(incoming.heroArchetype) ??
      normalizeHeroArchetype(base.heroArchetype),
    layoutOverrides: incoming.layoutOverrides,
    designWorld: incomingIsForeign ? base.designWorld : incoming.designWorld,
    motionEffects: incoming.motionEffects,
    buttonStyle: incoming.buttonStyle,
    backgroundStyle: incoming.backgroundStyle,
    backgroundIntensity: incoming.backgroundIntensity,
    // Not Studio-managed: never let a Studio draft wipe portal
    // shipping/payment/promo settings or the bought plan.
    // Copy overrides (Studio «النصوص»): a PRESENT object (even {})
    // is authoritative — per-field and reset-all edits must stick
    // and never resurrect from the live base; absence (old draft/
    // portal save predating the field) preserves the live value.
    // A foreign-template writer never replaces them (its keys are
    // another template's defaults — bleed).
    copyOverrides: incomingIsForeign
      ? base.copyOverrides
      : incoming.copyOverrides !== undefined
        ? incoming.copyOverrides
        : base.copyOverrides,
    imageOverrides: incomingIsForeign
      ? base.imageOverrides
      : incoming.imageOverrides !== undefined
        ? incoming.imageOverrides
        : base.imageOverrides,
    merchantSettings: incoming.merchantSettings ?? base.merchantSettings,
    // Module 2 payment gateways: portal-managed like merchantSettings,
    // a Studio draft must never wipe the merchant's payment numbers.
    paymentSettings: incoming.paymentSettings ?? base.paymentSettings,
    // FLOW-36: planTier is server-owned (approval / referral Pro
    // upgrade / paid upgrade write it in the DB). The live/base
    // value ALWAYS wins over a stale client writer — a portal save
    // from before an upgrade must never downgrade the store.
    planTier: base.planTier ?? incoming.planTier,
    configUpdatedAt: [base.configUpdatedAt, incoming.configUpdatedAt]
      .filter(Boolean)
      .sort()
      .pop(),
  });
  const contracted = normalizeStoreConfigContract(
    merged as unknown as Record<string, unknown>,
  ) as unknown as CustomStoreConfig;
  return authTemplateId
    ? sanitizeStoreConfig(contracted, authTemplateId, contracted.planTier)
    : contracted;
}

/**
 * Merge an incoming store record over the existing one (shared by the
 * Supabase path and the localStorage paths, which used to blindly
 * overwrite — a local-mode category/product delete or a stale Studio
 * draft could clobber the other editor's work with no merge at all).
 */
function mergeTenantStoreRecord(
  live: TenantStoreAccount,
  stamped: TenantStoreAccount,
): TenantStoreAccount {
  return {
    ...stamped,
    // Zero-data-loss: a writer carrying blank identity fields
    // (partial/stale record) must not erase the live store's
    // brand/owner/contact/domain. Non-blank incoming values win
    // as before; products already merge by id + tombstones in
    // mergeStoreConfigs, so an empty incoming product list
    // keeps the live products unless explicitly tombstoned.
    brandName: stamped.brandName?.trim() ? stamped.brandName : live.brandName,
    ownerName: stamped.ownerName?.trim() ? stamped.ownerName : live.ownerName,
    ownerPhone: stamped.ownerPhone?.trim() ? stamped.ownerPhone : live.ownerPhone,
    ownerEmail: stamped.ownerEmail?.trim() ? stamped.ownerEmail : live.ownerEmail,
    customDomain: stamped.customDomain?.trim()
      ? stamped.customDomain
      : live.customDomain,
    createdAt: stamped.createdAt || live.createdAt,
    salesTotal: Math.max(live.salesTotal || 0, stamped.salesTotal || 0),
    ordersCount: Math.max(live.ordersCount || 0, stamped.ordersCount || 0),
    // FLOW-36: live row plan/template win over any stamped writer.
    planTier: live.planTier ?? stamped.planTier,
    templateId: live.templateId || stamped.templateId,
    storeConfig: mergeStoreConfigs(
      live.storeConfig,
      stamped.storeConfig,
      live.templateId || stamped.templateId,
    ),
  };
}

export interface SaveTenantStoreResult {
  ok: boolean;
  /** MT-2: stale writer refused (HTTP-409 semantics, client-side). */
  conflict?: boolean;
  status?: 409;
  messageAr?: string;
  /** The store as saved (fresh updatedAt/config stamp), when known. */
  store?: TenantStoreAccount;
}

export const STORE_SAVE_CONFLICT_AR =
  'المتجر اتعدل من مكان تاني (تاب أو جهاز تاني) أثناء ما كنت بتعدل — تعديلاتك ما اتكتبتش فوق النسخة الأحدث. حدّث الصفحة وراجع التعديلات وحاول تاني.';

const sameJson = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Top-level config keys whose value differs between two configs
 *  (configUpdatedAt is bookkeeping, never a merchant edit). */
function changedConfigKeys(
  base: CustomStoreConfig,
  next: CustomStoreConfig,
): string[] {
  const keys = new Set([...Object.keys(base ?? {}), ...Object.keys(next ?? {})]);
  keys.delete('configUpdatedAt');
  return [...keys].filter(
    (k) =>
      !sameJson(
        (base as unknown as Record<string, unknown>)[k],
        (next as unknown as Record<string, unknown>)[k],
      ),
  );
}

/**
 * MT-2 scoped patch: apply ONLY the keys this writer changed
 * (base -> next) onto the live config. Keys another writer changed
 * meanwhile survive untouched — a stale portal tab editing products
 * can no longer revert the InstaPay number / shipping / promo
 * scalars another tab just saved, because those keys are not in
 * this writer's patch. Overlapping changes (both writers changed
 * the same key to different values) are a 409 conflict, reported
 * in Arabic, with nothing written.
 */
function scopedConfigPatch(
  base: CustomStoreConfig,
  next: CustomStoreConfig,
  live: CustomStoreConfig,
): { config: CustomStoreConfig; changedKeys: string[] } | { conflictKeys: string[] } {
  const myKeys = changedConfigKeys(base, next);
  const liveKeys = new Set(changedConfigKeys(base, live));
  const conflictKeys = myKeys.filter(
    (k) =>
      liveKeys.has(k) &&
      !sameJson(
        (next as unknown as Record<string, unknown>)[k],
        (live as unknown as Record<string, unknown>)[k],
      ),
  );
  if (conflictKeys.length) return { conflictKeys };
  const config: Record<string, unknown> = {
    ...(live as unknown as Record<string, unknown>),
  };
  for (const k of myKeys) {
    const value = (next as unknown as Record<string, unknown>)[k];
    if (value === undefined) delete config[k];
    else config[k] = value;
  }
  return {
    config: config as unknown as CustomStoreConfig,
    changedKeys: myKeys,
  };
}

const PATCH_ROW_FIELDS = [
  ['brandName', 'brand_name'],
  ['ownerName', 'owner_name'],
  ['ownerPhone', 'owner_phone'],
  ['ownerEmail', 'owner_email'],
  ['customDomain', 'custom_domain'],
  ['vercelStatus', 'vercel_status'],
] as const;

/**
 * Save a tenant store. With `baseStore` (the record the writer
 * loaded before editing — portal + Studio live push) this is an
 * MT-2 scoped patch with CAS on tenant_stores.updated_at:
 * only changed config keys / row fields are written, onto the
 * freshest live row, WHERE updated_at still equals the live value
 * just read; a concurrent write in between yields 0 rows and a
 * 409 Arabic conflict instead of a silent overwrite. Without a
 * base (admin approval/restore paths) the previous whole-record
 * merge + upsert behaviour is kept.
 */
export async function saveTenantStoreDetailed(
  store: TenantStoreAccount,
  opts?: { cloudOnly?: boolean; baseStore?: TenantStoreAccount | null },
): Promise<SaveTenantStoreResult> {
  const stamped: TenantStoreAccount = {
    ...store,
    storeConfig: {
      ...store.storeConfig,
      configUpdatedAt: new Date().toISOString(),
    },
  };
  const stampedClean = sanitizeStoreCatalog(stamped);
  const base = opts?.baseStore ?? null;

  if (!isSupabaseConfigured || !supabase) {
    const stores = readLocalStores();
    const existing = stores[store.subdomain];
    if (base && existing) {
      const patch = scopedConfigPatch(
        base.storeConfig,
        stampedClean.storeConfig,
        existing.storeConfig,
      );
      if ('conflictKeys' in patch) {
        return {
          ok: false,
          conflict: true,
          status: 409,
          messageAr: STORE_SAVE_CONFLICT_AR,
        };
      }
      const saved: TenantStoreAccount = {
        ...existing,
        brandName: store.brandName?.trim() ? store.brandName : existing.brandName,
        ownerName: store.ownerName?.trim() ? store.ownerName : existing.ownerName,
        ownerPhone: store.ownerPhone?.trim() ? store.ownerPhone : existing.ownerPhone,
        ownerEmail: store.ownerEmail?.trim() ? store.ownerEmail : existing.ownerEmail,
        customDomain: store.customDomain?.trim()
          ? store.customDomain
          : existing.customDomain,
        paymentSettingsJson:
          store.paymentSettingsJson ?? existing.paymentSettingsJson,
        updatedAt: new Date().toISOString(),
        storeConfig: {
          ...patch.config,
          configUpdatedAt: stamped.storeConfig.configUpdatedAt,
        },
      };
      stores[store.subdomain] = saved;
      writeLocalStores(stores);
      return { ok: true, store: saved };
    }
    stores[store.subdomain] = existing
      ? mergeTenantStoreRecord(existing, stamped)
      : stampedClean;
    writeLocalStores(stores);
    return { ok: true, store: stores[store.subdomain] };
  }

  try {
    const live = await loadTenantStore(store.subdomain, {
      cloudOnly: opts?.cloudOnly,
    });

    if (base && live) {
      const patch = scopedConfigPatch(
        base.storeConfig,
        stampedClean.storeConfig,
        live.storeConfig,
      );
      if ('conflictKeys' in patch) {
        return {
          ok: false,
          conflict: true,
          status: 409,
          messageAr: STORE_SAVE_CONFLICT_AR,
        };
      }
      // Row fields: same scoped rule — only fields this writer
      // changed vs its base; a live change to the same field with a
      // different value is a conflict, not an overwrite.
      const rowPatch: Record<string, unknown> = {};
      for (const [field, column] of PATCH_ROW_FIELDS) {
        const mine = store[field] ?? null;
        const baseValue = base[field] ?? null;
        const liveValue = live[field] ?? null;
        if (sameJson(mine, baseValue)) continue;
        if (!sameJson(liveValue, baseValue) && !sameJson(mine, liveValue)) {
          return {
            ok: false,
            conflict: true,
            status: 409,
            messageAr: STORE_SAVE_CONFLICT_AR,
          };
        }
        rowPatch[column] = mine;
      }
      const myPayment =
        store.paymentSettingsJson ?? stampedClean.storeConfig.paymentSettings;
      const basePayment =
        base.paymentSettingsJson ?? base.storeConfig.paymentSettings;
      const livePayment =
        live.paymentSettingsJson ?? live.storeConfig.paymentSettings;
      const paymentChanged = !sameJson(myPayment ?? null, basePayment ?? null);
      if (
        paymentChanged &&
        !sameJson(livePayment ?? null, basePayment ?? null) &&
        !sameJson(myPayment ?? null, livePayment ?? null)
      ) {
        return {
          ok: false,
          conflict: true,
          status: 409,
          messageAr: STORE_SAVE_CONFLICT_AR,
        };
      }
      const nextConfig: CustomStoreConfig = {
        ...patch.config,
        configUpdatedAt: stamped.storeConfig.configUpdatedAt,
      };
      const updateRow: Record<string, unknown> = {
        ...rowPatch,
        store_config: sanitizeStoreConfig(
          nextConfig,
          live.templateId || store.templateId,
          live.planTier ?? store.planTier,
        ),
        ...(paymentChanged && myPayment
          ? { payment_settings_json: myPayment }
          : {}),
      };
      // CAS: write only if updated_at is still the live value just
      // read (server trigger bumps it on every update). No token
      // (pre-SQL row) falls back to the config stamp, then to a
      // plain scoped update — still never a whole-config overwrite.
      const casUpdate = (row: Record<string, unknown>) => {
        let q = supabase!
          .from('tenant_stores')
          .update(row)
          .eq('subdomain', store.subdomain);
        if (live.updatedAt) q = q.eq('updated_at', live.updatedAt);
        else if (live.storeConfig.configUpdatedAt) {
          q = q.filter(
            'store_config->>configUpdatedAt',
            'eq',
            live.storeConfig.configUpdatedAt,
          );
        }
        return q.select('subdomain,updated_at');
      };
      let { data, error } = await casUpdate(updateRow);
      if (error && /payment_settings_json|PGRST204|42703/.test(
        `${error.message ?? ''} ${error.code ?? ''}`,
      )) {
        const { payment_settings_json: _dropped, ...withoutPayment } =
          updateRow;
        ({ data, error } = await casUpdate(withoutPayment));
      }
      if (error) throw error;
      if (!data || data.length === 0) {
        // 0 rows = updated_at moved between read and write (or the
        // row vanished): a concurrent writer won. 409, no overwrite.
        return {
          ok: false,
          conflict: true,
          status: 409,
          messageAr: STORE_SAVE_CONFLICT_AR,
        };
      }
      const savedUpdatedAt =
        (data[0] as { updated_at?: string }).updated_at ?? live.updatedAt;
      return {
        ok: true,
        store: {
          ...live,
          ...store,
          planTier: live.planTier ?? store.planTier,
          templateId: live.templateId || store.templateId,
          salesTotal: Math.max(live.salesTotal || 0, store.salesTotal || 0),
          ordersCount: Math.max(live.ordersCount || 0, store.ordersCount || 0),
          updatedAt: savedUpdatedAt,
          storeConfig: updateRow.store_config as CustomStoreConfig,
        },
      };
    }

    // Legacy whole-record path (no base): merge with the live row
    // first so a blind upsert never clobbers the other editor's
    // product work or rolls back order counters.
    const toSave = live ? mergeTenantStoreRecord(live, stamped) : stampedClean;
    const { error } = await supabase
      .from('tenant_stores')
      .upsert(tenantStoreAccountToRow(toSave), { onConflict: 'subdomain' });
    if (error) {
      const msg = `${error.message ?? ''} ${error.code ?? ''}`;
      if (/payment_settings_json|PGRST204|42703/.test(msg)) {
        const retry = await supabase
          .from('tenant_stores')
          .upsert(tenantStoreAccountToRow(toSave, false), {
            onConflict: 'subdomain',
          });
        if (!retry.error) return { ok: true, store: toSave };
        throw retry.error;
      }
      throw error;
    }
    return { ok: true, store: toSave };
  } catch (err) {
    if (opts?.cloudOnly) {
      console.error('Supabase store save failed (cloud-only, no local fallback):', err);
      return { ok: false };
    }
    console.error('Supabase store save failed, falling back to localStorage:', err);
    const stores = readLocalStores();
    const existing = stores[store.subdomain];
    stores[store.subdomain] = existing
      ? mergeTenantStoreRecord(existing, stamped)
      : stampedClean;
    writeLocalStores(stores);
    return { ok: false };
  }
}

/**
 * Upsert a tenant store by subdomain. Returns true when saved to
 * Supabase; on error it saves to localStorage instead and returns
 * false. MT-2 callers that can surface a conflict should use
 * saveTenantStoreDetailed with baseStore instead.
 */
export async function saveTenantStore(
  store: TenantStoreAccount,
  opts?: { cloudOnly?: boolean; baseStore?: TenantStoreAccount | null },
): Promise<boolean> {
  return (await saveTenantStoreDetailed(store, opts)).ok;
}

/**
 * Admin restore save: tenant_stores upsert via POST
 * /api/admin/data (cookie gateway). Merchant saves keep
 * saveTenantStoreDetailed (owner JWT/RLS + CAS). Returns false
 * on gateway failure — no direct-table fallback.
 */
export async function saveTenantStoreViaAdminGateway(
  store: TenantStoreAccount,
): Promise<boolean> {
  const stamped = sanitizeStoreCatalog({
    ...store,
    storeConfig: { ...store.storeConfig, configUpdatedAt: new Date().toISOString() },
  });
  const adminDb = await loadAdminDb().catch(() => null);
  if (!adminDb) return false;
  const { error } = await adminDb
    .from('tenant_stores')
    .upsert(tenantStoreAccountToRow(stamped), { onConflict: 'subdomain' });
  if (!error) return true;
  if (/payment_settings_json|PGRST204|42703/.test(`${error.message ?? ''} ${error.code ?? ''}`)) {
    const retry = await adminDb
      .from('tenant_stores')
      .upsert(tenantStoreAccountToRow(stamped, false), { onConflict: 'subdomain' });
    return !retry.error;
  }
  return false;
}

/** Delete a tenant store (admin gateway). Returns false on error. */
export async function deleteTenantStore(subdomain: string): Promise<boolean> {
  // Stage 1 G: admin delete via POST /api/admin/data.
  // Zero-data-loss: never issue a delete without a concrete slug.
  if (!subdomain?.trim()) return false;
  try {
    const adminDb = await loadAdminDb();
    const { error } = await adminDb
      .from('tenant_stores')
      .delete()
      .eq('subdomain', subdomain);
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('Supabase store delete failed:', err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Tenant orders (orders placed inside a live store)
// ---------------------------------------------------------------------------
/** Load a store's customer orders, newest first. Falls back to localStorage on error. */
export async function loadTenantOrders(
  subdomain: string,
): Promise<TenantCustomerOrder[]> {
  if (!isSupabaseConfigured || !supabase) return readLocalTenantOrders(subdomain);
  try {
    const client = supabase;
    // Primary (2027-01-02): owner-verified server read. Direct
    // tenant_orders RLS reads failed for the signed-in owner while
    // the portal store loaded ("session expired" banner); the
    // server proves ownership from the verified JWT instead.
    let serverRows: TenantOrderRow[] | null = null;
    try {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData.session?.access_token;
      let credential = '';
      try { credential = sessionStorage.getItem('sketch_google_credential') ?? ''; } catch {}
      if (token || credential) {
        const res = await fetch('/api/portal/stores', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            action: 'orders',
            subdomain,
            ...(credential ? { credential } : {}),
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: unknown; orders?: unknown;
        } | null;
        if (res.ok && data?.ok === true && Array.isArray(data.orders)) {
          serverRows = data.orders as TenantOrderRow[];
        }
      }
    } catch { serverRows = null; }
    const read = serverRows
      ? { rows: serverRows, complete: true, error: null }
      : await fetchAllPaginated<TenantOrderRow>((from, to, signal) =>
          client
            .from('tenant_orders')
            .select('*')
            .eq('tenant_subdomain', subdomain)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(from, to)
            .abortSignal(signal),
        );
    if (!read.complete && read.rows.length === 0) {
      throw new Error(read.error?.message ?? 'tenant_orders read failed');
    }
    // Epoch scoping (dual-commerce): when rows carry store_epoch,
    // the current epoch is the max seen for this slug's newest
    // store row — resolved from tenant_stores when readable, else
    // the highest epoch among orders is NOT trusted (a previous
    // owner could hold it), so only the store row decides. Rows
    // from an older epoch (previous owner of a reused slug) are
    // excluded; NULL-epoch legacy rows stay until backfilled.
    let currentEpoch: number | null = null;
    try {
      const { data: storeRow } = await client
        .from('owner_tenant_stores')
        .select('store_epoch')
        .eq('subdomain', subdomain)
        .maybeSingle();
      const epoch = Number(
        (storeRow as { store_epoch?: unknown } | null)?.store_epoch,
      );
      if (Number.isFinite(epoch) && epoch >= 1) currentEpoch = epoch;
    } catch {
      currentEpoch = null;
    }
    const scopedRows =
      currentEpoch === null
        ? read.rows
        : read.rows.filter(
            (row) =>
              row.store_epoch == null || Number(row.store_epoch) === currentEpoch,
          );
    const cloud = scopedRows.map((row) => tenantOrderRowToCustomerOrder(row));
    if (read.complete) return cloud;
    // Partial read: merge local mirror so nothing vanishes — but
    // never across an epoch bump (the slug-only local key could
    // hold the previous owner's orders on this device).
    if (currentEpoch !== null && currentEpoch > 1) return cloud;
    const cloudIds = new Set(cloud.map((o) => o.id));
    return [
      ...cloud,
      ...readLocalTenantOrders(subdomain).filter((o) => !cloudIds.has(o.id)),
    ];
  } catch (err) {
    console.error('Supabase tenant orders load failed:', err);
    // STRICT MERCHANT AUTH: an authenticated read that fails (expired
    // session / RLS deny) must NOT silently fall back to an empty
    // local list — the caller would show "no orders" for a store that
    // has orders. Throw so the portal can ask the merchant to sign in
    // again. With no session at all (anonymous read), keep the local
    // fallback — the gate never opens for anon, so this is legacy only.
    let hasSession = false;
    try {
      const { data } = await supabase.auth.getSession();
      hasSession = !!data.session;
    } catch {}
    if (hasSession) throw err;
    return readLocalTenantOrders(subdomain);
  }
}

/**
 * WAVE 1 (SEC-4): shopper orders are created ONLY by
 * POST /api/store/checkout (service role, server-priced, stock
 * deducted atomically). The old anon direct insert into
 * tenant_orders is REMOVED — this helper now only serves the
 * offline/localStorage mode and refuses in Supabase mode so no
 * caller can resurrect the client-priced insert path.
 */
export async function submitTenantOrder(
  order: TenantCustomerOrder,
  store: TenantStoreAccount | null,
): Promise<SaveResult> {
  if (isSupabaseConfigured && supabase) {
    return {
      savedTo: 'local',
      error: 'server_checkout_required: use POST /api/store/checkout',
    };
  }
  const current = readLocalTenantOrders(order.tenantSubdomain);
  writeLocalTenantOrders(order.tenantSubdomain, [order, ...current]);
  if (store) {
    const stores = readLocalStores();
    const cached = stores[order.tenantSubdomain];
    if (cached) {
      cached.salesTotal = (cached.salesTotal || 0) + order.totalAmount;
      cached.ordersCount = (cached.ordersCount || 0) + 1;
      writeLocalStores(stores);
    }
    if (store.ownerEmail) void sendNewOrderEmailToOwner(order, store);
  }
  return { savedTo: 'local' };
}

/** Website-order receipt (legacy submit + rejected-order resubmit).
 *  Stored at `SK-XXXXXX/<uuid>.<ext>` in order-receipts. */
export async function uploadWebsiteOrderReceipt(
  orderCode: string,
  blob: Blob,
  turnstileToken?: string,
): Promise<string | null> {
  return uploadReceiptViaServer(
    { kind: 'website', orderCode: orderCode.trim().toUpperCase() },
    blob,
    turnstileToken,
  );
}

/** Fresh signed URL for a stored tenant receipt path (portal lightbox). */
export async function tenantReceiptSignedUrl(
  storedPath: string,
): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase || !storedPath) return null;
  if (/^https?:\/\//.test(storedPath) || storedPath.startsWith('data:')) return storedPath;
  const bucket = storedPath.startsWith('receipts:') ? 'receipts' : 'order-receipts';
  const path = storedPath.replace(/^receipts:/, '');
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (error) {
    console.error('Tenant receipt signed URL failed:', error);
    return null;
  }
  return data?.signedUrl ?? null;
}

/**
 * WAVE 1 (FLOW-43/44/46): cloud order-status transitions go ONLY
 * through POST /api/merchant/order-status (owner-verified, stock
 * moved exactly once server-side). The old direct tenant_orders
 * update is REMOVED; this helper only serves offline/localStorage
 * mode and refuses in Supabase mode.
 */
export async function updateTenantOrderStatus(
  subdomain: string,
  order: Pick<TenantCustomerOrder, 'id' | 'uuid'>,
  status: TenantCustomerOrder['status'],
): Promise<boolean> {
  if (isSupabaseConfigured && supabase) return false;
  const orders = readLocalTenantOrders(subdomain);
  writeLocalTenantOrders(
    subdomain,
    orders.map((o) => (o.id === order.id ? { ...o, status } : o)),
  );
  return true;
}

/**
 * Save a tenant order list locally (kept for the portal's local path).
 * Zero-data-loss: same empty-over-non-empty refusal as
 * saveWebsiteOrdersLocal.
 */
export function saveTenantOrdersLocal(
  subdomain: string,
  orders: TenantCustomerOrder[],
  opts?: { allowEmpty?: boolean },
): void {
  if (
    !opts?.allowEmpty &&
    isEmptyOverwrite(readLocalTenantOrders(subdomain).length, orders.length)
  ) {
    console.warn(
      'saveTenantOrdersLocal: refused to overwrite non-empty local tenant orders with an empty list',
    );
    return;
  }
  writeLocalTenantOrders(subdomain, orders);
}
