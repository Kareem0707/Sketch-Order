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
// Template catalog for the live-store product top-up (Task 3):
// DEFAULT_PRODUCTS_MAP holds each template's REAL 20 products
// (explicit + niche-pool top-up, deduped by image — built with the
// 3-argument productsForTemplate). studioData does not import this
// module, so there is no import cycle.
import {
  DEFAULT_CATEGORIES_MAP,
  DEFAULT_PRODUCTS_MAP,
  STUDIO_TEMPLATES,
  TEMPLATE_TAGLINES_MAP,
} from '../components/studioData';
import { sendNewOrderEmailToOwner } from './emailNotifications';
import type {
  ClientOrderRequest,
  TenantStoreAccount,
  TenantCustomerOrder,
  TemplateId,
  CustomStoreConfig,
  CustomProduct,
  CartItem,
} from '../types';
import { effectiveSectionOrder, normalizeStoreSections } from '../types';
import { formatDateArLatin } from '../utils/format-numbers';
import { isEmptyOverwrite } from './dataLossGuards';
import { normalizePaymentSettings, type MerchantPaymentSettings } from './merchantPayments';
import { normalizeHeroArchetype } from './heroArchetypes';
import {
  fetchPublicStoreBySlug,
  queryOwnerTenantStores,
  queryPublicTenantStores,
} from './tenantStoreReads';
import { safeFiniteNonNeg, safeLocalSet, safeJsonParse } from './safe';
import { fetchAllPaginated } from './paginated';

const ORDERS_KEY = 'sketch_order_client_requests';
const STORES_KEY = 'sketch_tenant_stores';
const tenantOrdersKey = (subdomain: string) => `sketch_tenant_orders_${subdomain}`;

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

export interface TenantStoreRow {
  tenant_id: string;
  subdomain: string;
  brand_name: string;
  owner_name: string;
  // Absent on public-column reads (SEC-18: owner_phone/owner_email
  // are owner-view-only after Wave 0); present on owner reads.
  owner_phone?: string | null;
  owner_email?: string | null;
  plan_tier: 'standard' | 'pro' | 'custom';
  status: 'active' | 'pending' | 'suspended' | 'archived';
  template_id: string;
  store_config: CustomStoreConfig;
  created_at: string;
  sales_total: number;
  orders_count: number;
  custom_domain: string | null;
  vercel_status: 'verified' | 'pending_dns' | 'not_registered' | null;
  // Module 2 (supabase/merchant-payments-migration.sql). Optional:
  // absent on rows read before that SQL runs.
  payment_settings_json?: MerchantPaymentSettings | null;
  // FLOW-41: merchant per-governorate shipping fees column. The
  // server checkout reads it (store-order-core.resolveShippingSettings);
  // the client must map it too or displayed != charged.
  shipping_rates_json?: Record<string, unknown> | null;
  /** MT-2 CAS token (master-cloud-sync / final-closure-pass-a). */
  updated_at?: string | null;
}

export interface TenantOrderRow {
  id: string;
  display_id: string | null;
  tenant_subdomain: string;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  customer_governorate: string;
  customer_address: string;
  items: CartItem[];
  total_amount: number;
  payment_method: 'cash_on_delivery' | 'instapay' | 'vodafone_cash' | 'card';
  status: 'new' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
  notes: string | null;
  // Module 2 columns (merchant-payments-migration.sql), optional pre-SQL.
  payment_receipt_url?: string | null;
  payment_reference?: string | null;
  // WAVE 1 inventory columns (optional pre-SQL): checkout deducts at
  // placement and stamps stock_state='deducted'; cancel restores once.
  stock_applied?: boolean | null;
  stock_state?: string | null;
  shipping_fee?: number | null;
  promo_code?: string | null;
  discount_amount?: number | null;
  cogs_total?: number | null;
  net_profit?: number | null;
}

// ---------------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------------
// Stored/displayed timestamp: Arabic date+time, Western digits (M1).
// Shape is unchanged from the old Arabic-locale string, so
// parseOrderDate keeps reading both old and new values.
const formatStoredTimestamp = (iso: string | null): string => {
  if (!iso) return '';
  return formatDateArLatin(iso);
};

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

/** Normalize shipping_rates_json (flat fee map or nested
 *  shippingFees/fees/rates + default/threshold) into merchantSettings
 *  fields, mirroring the server resolver exactly. Column wins. */
export function shippingSettingsFromColumn(
  column: Record<string, unknown> | null | undefined,
): { shippingFees?: Record<string, number>; shippingFeeDefault?: number; freeShippingThreshold?: number } {
  if (!column || typeof column !== 'object') return {};
  const nested = column.shippingFees ?? column.fees ?? column.rates;
  const source =
    nested && typeof nested === 'object' && !Array.isArray(nested)
      ? (nested as Record<string, unknown>)
      : column;
  const fees: Record<string, number> = {};
  for (const [gov, fee] of Object.entries(source)) {
    if (['shippingFeeDefault', 'defaultFee', 'default', 'freeShippingThreshold', 'freeThreshold'].includes(gov)) continue;
    const n = typeof fee === 'number' || typeof fee === 'string' ? Number(fee) : NaN;
    if (Number.isFinite(n) && n >= 0) fees[gov] = safeFiniteNonNeg(n);
  }
  const out: ReturnType<typeof shippingSettingsFromColumn> = {};
  if (Object.keys(fees).length) out.shippingFees = fees;
  const defRaw = column.shippingFeeDefault ?? column.defaultFee ?? column.default;
  if (typeof defRaw === 'number' || typeof defRaw === 'string') {
    const def = Number(defRaw);
    if (Number.isFinite(def) && def >= 0) out.shippingFeeDefault = safeFiniteNonNeg(def);
  }
  const thrRaw = column.freeShippingThreshold ?? column.freeThreshold;
  if (typeof thrRaw === 'number' || typeof thrRaw === 'string') {
    const thr = Number(thrRaw);
    if (Number.isFinite(thr) && thr > 0) out.freeShippingThreshold = safeFiniteNonNeg(thr);
  }
  return out;
}

export function tenantStoreRowToAccount(row: TenantStoreRow): TenantStoreAccount {
  // Module 2: payment_settings_json column wins over the
  // store_config.paymentSettings mirror; either may be absent pre-SQL.
  const columnSettings =
    row.payment_settings_json && Object.keys(row.payment_settings_json).length > 0
      ? normalizePaymentSettings(row.payment_settings_json)
      : undefined;
  const shippingFromColumn = shippingSettingsFromColumn(row.shipping_rates_json);
  return {
    tenantId: row.tenant_id,
    subdomain: row.subdomain,
    brandName: row.brand_name,
    ownerName: row.owner_name,
    ownerPhone: row.owner_phone ?? '',
    ownerEmail: row.owner_email ?? undefined,
    planTier: row.plan_tier,
    status: row.status,
    templateId: row.template_id as TemplateId,
    storeConfig: {
      ...row.store_config,
      ...(columnSettings ? { paymentSettings: columnSettings } : {}),
      ...(Object.keys(shippingFromColumn).length
        ? {
            merchantSettings: {
              ...row.store_config?.merchantSettings,
              ...shippingFromColumn,
            },
          }
        : {}),
    },
    paymentSettingsJson: columnSettings ?? row.store_config?.paymentSettings,
    createdAt: row.created_at,
    salesTotal: row.sales_total,
    ordersCount: row.orders_count,
    customDomain: row.custom_domain ?? undefined,
    vercelStatus: row.vercel_status ?? undefined,
    updatedAt: row.updated_at ?? undefined,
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

export function tenantOrderRowToCustomerOrder(row: TenantOrderRow): TenantCustomerOrder {
  const envelope = parsePaymentReference(row.payment_reference);
  return {
    id: row.display_id || row.id,
    // Keep the row uuid: status updates match on it, never on the
    // display id alone (2026-12-10 — 4-digit display ids collided).
    uuid: row.id,
    tenantSubdomain: row.tenant_subdomain,
    createdAt: formatStoredTimestamp(row.created_at),
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerGovernorate: row.customer_governorate,
    customerAddress: row.customer_address,
    items: row.items ?? [],
    totalAmount: row.total_amount,
    paymentMethod: row.payment_method,
    status: row.status,
    notes: row.notes ?? undefined,
    paymentReceiptUrl: row.payment_receipt_url ?? undefined,
    ...envelope,
    // Dedicated WAVE 1 columns win over the envelope when present.
    shippingFee: row.shipping_fee ?? envelope.shippingFee,
    promoCode: row.promo_code ?? envelope.promoCode,
    discountAmount: row.discount_amount ?? envelope.discountAmount,
    cogsTotal: row.cogs_total ?? envelope.cogsTotal,
    netProfit: row.net_profit ?? envelope.netProfit,
    stockApplied: row.stock_applied === true,
    stockState:
      row.stock_state === 'deducted' || row.stock_state === 'restored' || row.stock_state === 'none'
        ? row.stock_state
        : undefined,
  };
}

/** payment_reference carries a small JSON envelope ({ref, discount,
 *  codFee}) so discount/COD-fee survive the DB round-trip without
 *  extra columns; a plain string stays a plain reference. */
function parsePaymentReference(raw: string | null | undefined): {
  paymentReference?: string;
  paymentDiscountAmount?: number;
  codFee?: number;
  shippingFee?: number;
  promoCode?: string;
  discountAmount?: number;
  cogsTotal?: number;
  netProfit?: number;
} {
  if (!raw) return {};
  try {
    const parsed = safeJsonParse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      const numOrUndef = (v: unknown): number | undefined =>
        typeof v === 'number' && Number.isFinite(v) ? v : undefined;
      return {
        paymentReference: typeof parsed.ref === 'string' && parsed.ref ? parsed.ref : undefined,
        paymentDiscountAmount:
          typeof parsed.discount === 'number' && parsed.discount > 0 ? parsed.discount : undefined,
        codFee: typeof parsed.codFee === 'number' && parsed.codFee > 0 ? parsed.codFee : undefined,
        // WAVE 1 server-checkout breakdown envelope.
        shippingFee: numOrUndef(parsed.shippingFee),
        promoCode: typeof parsed.promoCode === 'string' && parsed.promoCode ? parsed.promoCode : undefined,
        discountAmount: numOrUndef(parsed.discountAmount) || undefined,
        cogsTotal: numOrUndef(parsed.cogsTotal),
        netProfit: numOrUndef(parsed.netProfit),
      };
    }
  } catch { /* plain reference string */ }
  return { paymentReference: raw };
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

function readLocalStores(): Record<string, TenantStoreAccount> {
  try {
    const raw = localStorage.getItem(STORES_KEY);
    return safeJsonParse<Record<string, TenantStoreAccount>>(raw, {}, (v): v is Record<string, TenantStoreAccount> => Boolean(v) && typeof v === 'object' && !Array.isArray(v));
  } catch {
    return {};
  }
}

function writeLocalStores(stores: Record<string, TenantStoreAccount>): void {
  try {
    safeLocalSet(STORES_KEY, JSON.stringify(stores));
  } catch (e) {
    console.error(e);
  }
}

function readLocalTenantOrders(subdomain: string): TenantCustomerOrder[] {
  try {
    const raw = localStorage.getItem(tenantOrdersKey(subdomain));
    return safeJsonParse<TenantCustomerOrder[]>(raw, [], Array.isArray);
  } catch {
    return [];
  }
}

function writeLocalTenantOrders(
  subdomain: string,
  orders: TenantCustomerOrder[],
): void {
  try {
    safeLocalSet(tenantOrdersKey(subdomain), JSON.stringify(orders));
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
      receiptPath = await uploadWebsiteOrderReceipt(order.id, receiptFile);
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
  if (!isSupabaseConfigured || !supabase) return readLocalOrders();
  try {
    const client = supabase;
    const read = await fetchAllPaginated<WebsiteOrderRow>((from, to) =>
      client
        .from('website_orders')
        .select('*')
        .order('created_at', { ascending: false })
        .range(from, to),
    );
    if (!read.complete && read.rows.length === 0) {
      throw new Error(read.error?.message ?? 'website_orders read failed');
    }
    const rows = read.rows;
    const orders: ClientOrderRequest[] = [];
    for (const row of rows) {
      let receiptUrl: string | undefined;
      if (row.receipt_path) {
        const { data: signed, error: signError } = await supabase.storage
          .from(receiptBucketForPath(row.receipt_path))
          .createSignedUrl(row.receipt_path, 3600);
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
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data: signed, error } = await supabase.storage
      .from(receiptBucketForPath(receiptPath))
      .createSignedUrl(receiptPath, 3600);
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
 * email against the platform admin email (kelshafie8743 only). Until that migration is applied to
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
  if (!isSupabaseConfigured || !supabase) return false;
  try {
    if (order.uuid) {
      const { data: rpcOk, error: rpcError } = await supabase.rpc(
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
    const query = supabase.from('website_orders').update(patch);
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
  if (!isSupabaseConfigured || !supabase) return false;
  // Zero-data-loss: never issue a delete without a concrete identity.
  if (!order.uuid && !order.id?.trim()) return false;
  try {
    const query = supabase.from('website_orders').delete();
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
  opts?: { cloudOnly?: boolean },
): Promise<Record<string, TenantStoreAccount>> {
  if (!isSupabaseConfigured || !supabase) return readLocalStores();
  try {
    // Owner/admin list (SEC-18): owner view first (admin sees all,
    // a merchant their own), base-table fallback pre-Wave-0 SQL;
    // an anon caller ends on the public columns (active stores,
    // no owner fields) instead of an error.
    let { data, error } = await queryOwnerTenantStores((q) =>
      q.order('created_at', { ascending: false }),
    );
    if (error) {
      ({ data, error } = await queryPublicTenantStores((q) =>
        q.order('created_at', { ascending: false }),
      ));
    }
    if (error) throw error;
    const rows = (data ?? []) as unknown as TenantStoreRow[];
    const stores: Record<string, TenantStoreAccount> = {};
    // Same runtime product top-up as loadTenantStore, so list/portal
    // counts never disagree with the live storefront.
    for (const row of rows) stores[row.subdomain] = hydrateStore(tenantStoreRowToAccount(row));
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
 * Supabase path queries tenant_stores by owner_email; the localStorage
 * fallback filters the local stores record by the mapped ownerEmail.
 * Never throws — returns an empty record on any failure.
 */
export async function loadTenantStoresByOwnerEmail(
  email: string,
): Promise<Record<string, TenantStoreAccount>> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return {};
  if (isSupabaseConfigured && supabase) {
    try {
      // Owner read (SEC-18): owner_email is only selectable through
      // owner_tenant_stores after Wave 0; base fallback pre-SQL.
      const { data, error } = await queryOwnerTenantStores((q) =>
        q.ilike('owner_email', cleanEmail).order('created_at', { ascending: false }),
      );
      if (error) throw error;
      const rows = (data ?? []) as unknown as TenantStoreRow[];
      const stores: Record<string, TenantStoreAccount> = {};
      for (const row of rows) stores[row.subdomain] = hydrateStore(tenantStoreRowToAccount(row));
      return stores;
    } catch (err) {
      console.error('Supabase stores-by-owner load failed:', err);
      return {};
    }
  }
  const local = readLocalStores();
  const stores: Record<string, TenantStoreAccount> = {};
  for (const [subdomain, store] of Object.entries(local)) {
    if ((store.ownerEmail || '').trim().toLowerCase() === cleanEmail) {
      stores[subdomain] = hydrateStore(store);
    }
  }
  return stores;
}

/** Load one store by subdomain. Returns null when it does not exist (or is not active for anon). */
export async function loadTenantStore(
  subdomain: string,
  opts?: { cloudOnly?: boolean },
): Promise<TenantStoreAccount | null> {
  if (!isSupabaseConfigured || !supabase) {
    const local = readLocalStores()[subdomain] ?? null;
    return local ? hydrateStore(local) : null;
  }
  try {
    // Owner view first: a signed-in owner/admin gets the full row
    // (owner_email/owner_phone for the portal gate + save merge,
    // pending stores included). Everyone else falls through to
    // the sanitized public RPC (active stores, DB-01).
    const owner = await queryOwnerTenantStores((q) =>
      q.eq('subdomain', subdomain).maybeSingle(),
    );
    if (!owner.error && owner.data) {
      return hydrateStore(tenantStoreRowToAccount(owner.data as TenantStoreRow));
    }
    // DB-01: sanitized get_public_store_by_slug RPC (view/base
    // fallbacks inside the helper for pre-Pass-A deploys).
    const { data, error } = await fetchPublicStoreBySlug(subdomain);
    if (error || !data) return null;
    return hydrateStore(tenantStoreRowToAccount(data as TenantStoreRow));
  } catch (err) {
    if (opts?.cloudOnly) {
      console.error('Supabase store load failed (cloud-only, no local fallback):', err);
      return null;
    }
    console.error('Supabase store load failed, falling back to localStorage:', err);
    const local = readLocalStores()[subdomain] ?? null;
    return local ? hydrateStore(local) : null;
  }
}

// ---------------------------------------------------------------------------
// Cross-template bleed sanitize (2026-12-15, Worker C)
// ---------------------------------------------------------------------------
// Root cause of the nbt incident (Nabta economy store showing the Naseem
// hero, 9 categories = Nabta 4 + Naseem 4 + «الكل», 40 products = 20+20):
// nothing on the hydration/merge path ever checked that a store_config
// belongs to the store row's template_id. mergeStoreConfigs unioned
// products by id across configs (a foreign-template Studio draft pushed
// into a live store, or an approval stamp merged over the pending row
// orders-submit created from a different-template config, unions both
// catalogs), topUpStoreProducts unioned fill categories into whatever
// categories were already stored, and the incoming tagline won verbatim.
// A referral ?ref= is never read on any path in this module — the row's
// template_id is the only template authority and is never overridden by
// store_config.templateId, a draft, or a query param.
//
// sanitizeStoreCatalog is NON-DESTRUCTIVE: it returns a cleaned copy for
// rendering/counts and never writes. The stored row only changes when a
// later explicit save (portal edit / Studio autosave / approval stamp via
// saveTenantStore) persists the sanitized config — that save is the
// desired end state, same contract as the product top-up below.
//   - foreign DEFAULT products (id/image from another template's
//     DEFAULT_PRODUCTS_MAP, or a `<other-template>-pool-*` id) are
//     dropped; merchant-added products (unknown id/image) are kept.
//   - foreign DEFAULT categories (in another template's
//     DEFAULT_CATEGORIES_MAP, not in the own template's) are dropped;
//     merchant custom categories (in no template's defaults) are kept.
//   - a tagline that is exactly another template's default hero/tagline/
//     description/heroLine falls back to the own template's hero line,
//     then the store name. A merchant-written tagline is untouched.
//   - FLOW-37 (WAVE 1): NO economy cap here. The old sanitize
//     destructively sliced products to 40 / categories to 4 on every
//     load+save, so a stale/absent planTier permanently deleted a
//     Pro merchant's catalog. Caps are enforced ONLY on ADD actions
//     (portal product/category add via config/merchant-plans quotas;
//     the load-time top-up fill below), never by truncating what is
//     already stored.
export const ECONOMY_MAX_CATEGORIES = 4;
export const ECONOMY_MAX_PRODUCTS = 40;
const ALL_CATEGORY = 'الكل';

const isEconomyPlan = (plan: string | null | undefined): boolean =>
  plan !== 'pro' && plan !== 'custom' && plan !== 'custom_3d';

const canonicalImage = (url: string | undefined): string =>
  (url ?? '').split('?')[0].trim();

interface TemplateCatalogIndex {
  ownCategories: Set<string>;
  foreignCategories: Set<string>;
  ownProductIds: Set<string>;
  ownProductImages: Set<string>;
  foreignProductIds: Set<string>;
  foreignProductImages: Set<string>;
  ownHeroLines: Set<string>;
  foreignHeroLines: Set<string>;
  ownHeroFallback: string | undefined;
  // FLOW-39: foreign hero title/image/designWorld bleed.
  ownPreviewImages: Set<string>;
  foreignPreviewImages: Set<string>;
  ownDesignWorld: string | undefined;
  foreignDefaultNames: Set<string>;
  ownDisplayName: string | undefined;
}

const catalogIndexCache = new Map<string, TemplateCatalogIndex>();

// Defensive accessors: fixture harnesses stub this module's imports with
// only DEFAULT_PRODUCTS_MAP present; absent maps degrade to "no foreign
// defaults known" instead of crashing the merge/load paths.
const categoriesMap = (): Partial<Record<TemplateId, string[]>> =>
  typeof DEFAULT_CATEGORIES_MAP !== 'undefined' ? DEFAULT_CATEGORIES_MAP : {};
const taglinesMap = (): Partial<Record<TemplateId, string>> =>
  typeof TEMPLATE_TAGLINES_MAP !== 'undefined' ? TEMPLATE_TAGLINES_MAP : {};
const templatesCatalog = (): typeof STUDIO_TEMPLATES =>
  typeof STUDIO_TEMPLATES !== 'undefined' ? STUDIO_TEMPLATES : [];

function templateCatalogIndex(templateId: string): TemplateCatalogIndex {
  const cached = catalogIndexCache.get(templateId);
  if (cached) return cached;
  const ownCategories = new Set(
    (categoriesMap()[templateId as TemplateId] ?? []).filter(
      (c) => c !== ALL_CATEGORY,
    ),
  );
  const foreignCategories = new Set<string>();
  for (const [id, cats] of Object.entries(categoriesMap())) {
    if (id === templateId) continue;
    for (const c of cats ?? []) {
      if (c !== ALL_CATEGORY && !ownCategories.has(c)) foreignCategories.add(c);
    }
  }
  const ownProducts = DEFAULT_PRODUCTS_MAP[templateId as TemplateId] ?? [];
  const ownProductIds = new Set(ownProducts.map((p) => p.id));
  const ownProductImages = new Set(
    ownProducts.map((p) => canonicalImage(p.imageUrl)).filter(Boolean),
  );
  const foreignProductIds = new Set<string>();
  const foreignProductImages = new Set<string>();
  for (const [id, products] of Object.entries(DEFAULT_PRODUCTS_MAP)) {
    if (id === templateId) continue;
    for (const p of products ?? []) {
      if (!ownProductIds.has(p.id)) foreignProductIds.add(p.id);
      const img = canonicalImage(p.imageUrl);
      if (img && !ownProductImages.has(img)) foreignProductImages.add(img);
    }
  }
  const heroLinesOf = (id: string): string[] => {
    const meta = templatesCatalog().find((t) => t.id === id);
    return [
      taglinesMap()[id as TemplateId],
      meta?.eo?.heroLine,
      meta?.description,
    ].filter((v): v is string => !!v?.trim());
  };
  const ownHeroLines = new Set(heroLinesOf(templateId).map((v) => v.trim()));
  const foreignHeroLines = new Set<string>();
  for (const meta of templatesCatalog()) {
    if (meta.id === templateId) continue;
    for (const line of heroLinesOf(meta.id)) {
      if (!ownHeroLines.has(line.trim())) foreignHeroLines.add(line.trim());
    }
  }
  const ownMeta = templatesCatalog().find((t) => t.id === templateId);
  const displayNameOf = (nameEn: string | undefined): string =>
    (nameEn ?? '').split(' — ')[0]?.trim() ?? '';
  const ownPreviewImages = new Set(
    [canonicalImage(ownMeta?.previewImage)].filter(Boolean),
  );
  const foreignPreviewImages = new Set<string>();
  const foreignDefaultNames = new Set<string>();
  for (const meta of templatesCatalog()) {
    if (meta.id === templateId) continue;
    const img = canonicalImage(meta.previewImage);
    if (img && !ownPreviewImages.has(img)) foreignPreviewImages.add(img);
    const head = displayNameOf(meta.nameEn);
    if (head && head !== displayNameOf(ownMeta?.nameEn)) {
      foreignDefaultNames.add(head);
    }
    if (meta.nameEn?.trim()) foreignDefaultNames.add(meta.nameEn.trim());
  }
  const index: TemplateCatalogIndex = {
    ownCategories,
    foreignCategories,
    ownProductIds,
    ownProductImages,
    foreignProductIds,
    foreignProductImages,
    ownHeroLines,
    foreignHeroLines,
    ownHeroFallback:
      taglinesMap()[templateId as TemplateId] ?? ownMeta?.eo?.heroLine,
    ownPreviewImages,
    foreignPreviewImages,
    ownDesignWorld: ownMeta?.designWorld,
    foreignDefaultNames,
    ownDisplayName: displayNameOf(ownMeta?.nameEn) || undefined,
  };
  catalogIndexCache.set(templateId, index);
  return index;
}

const isForeignDefaultProduct = (
  product: CustomProduct,
  templateId: string,
  index: TemplateCatalogIndex,
): boolean => {
  if (index.ownProductIds.has(product.id)) return false;
  if (index.foreignProductIds.has(product.id)) return true;
  // Pool ids are stamped `<templateId>-pool-<niche>-<n>` (productPools);
  // a pool id naming another template is foreign even if the catalog
  // has since changed and the id is no longer in the map.
  const poolMatch = /^(.+)-pool-/.exec(product.id);
  if (poolMatch && poolMatch[1] !== templateId) return true;
  const img = canonicalImage(product.imageUrl);
  return !!img && index.foreignProductImages.has(img);
};

/** Hero/tagline guard shared with TenantLiveStore: returns the own
 *  template's fallback when `tagline` is another template's default
 *  hero line, else null (merchant copy / own default — keep as-is). */
export function foreignTemplateHeroFallback(
  tagline: string | null | undefined,
  templateId: string,
  storeName: string,
): string | null {
  const clean = (tagline ?? '').trim();
  if (!clean) return null;
  const index = templateCatalogIndex(templateId);
  if (!index.foreignHeroLines.has(clean)) return null;
  return index.ownHeroFallback ?? storeName;
}

/** Economy category cap for ADD paths only (FLOW-37): «الكل» is
 *  virtual and never counted. Never applied to stored data. */
export function capEconomyCategories(categories: string[]): string[] {
  const real = categories.filter((c) => c !== ALL_CATEGORY).slice(0, ECONOMY_MAX_CATEGORIES);
  return categories.includes(ALL_CATEGORY) ? [ALL_CATEGORY, ...real] : real;
}

export function sanitizeStoreConfig(
  config: CustomStoreConfig,
  templateId: string,
  planTier: string | null | undefined,
  brandName?: string,
): CustomStoreConfig {
  if (!config) return config;
  const index = templateCatalogIndex(templateId);
  // FLOW-37: planTier is accepted for signature compatibility but
  // NEVER truncates stored products/categories (see header). An
  // over-cap catalog stays whole; only ADD actions refuse beyond
  // the economy 40/4 limits.
  void planTier;

  const seenIds = new Set<string>();
  const products = (config.products ?? []).filter((p) => {
    if (!p?.id || seenIds.has(p.id)) return false;
    seenIds.add(p.id);
    return !isForeignDefaultProduct(p, templateId, index);
  });

  const seenCats = new Set<string>();
  let categories = (config.categories ?? []).filter((c) => {
    const clean = (c ?? '').trim();
    if (!clean || seenCats.has(clean)) return false;
    seenCats.add(clean);
    return clean === ALL_CATEGORY || !index.foreignCategories.has(clean);
  });
  // Every stored category was foreign (or none stored): fall back to the
  // own template's defaults so the storefront filter bar still works.
  if (categories.filter((c) => c !== ALL_CATEGORY).length === 0 && index.ownCategories.size > 0) {
    categories = [ALL_CATEGORY, ...index.ownCategories];
  }
  const heroFallback = foreignTemplateHeroFallback(
    config.tagline,
    templateId,
    config.storeName,
  );
  // FLOW-39: foreign hero image / title / designWorld.
  // - images.hero/banner exactly another template's previewImage
  //   (and not the own template's) is dropped; merchant uploads
  //   (unknown URLs) are kept.
  // - designWorld + storeName are only reset on FOREIGN provenance
  //   (config claims another template): a merchant who deliberately
  //   picked another world / name on their own template keeps it.
  const foreignProvenance =
    !!config.templateId && config.templateId !== templateId;
  let images = config.images;
  if (images) {
    const cleaned = { ...images };
    for (const slot of ['hero', 'banner'] as const) {
      const img = canonicalImage(cleaned[slot]);
      if (img && index.foreignPreviewImages.has(img)) {
        delete cleaned[slot];
      }
    }
    images = Object.keys(cleaned).length > 0 ? cleaned : undefined;
  }
  const storeName =
    foreignProvenance &&
    config.storeName?.trim() &&
    index.foreignDefaultNames.has(config.storeName.trim())
      ? brandName?.trim() || index.ownDisplayName || config.storeName
      : config.storeName;
  const designWorld =
    foreignProvenance &&
    config.designWorld &&
    index.ownDesignWorld &&
    config.designWorld !== index.ownDesignWorld
      ? index.ownDesignWorld
      : config.designWorld;

  return {
    ...config,
    // The row's template_id is authoritative; a config claiming another
    // template is bleed evidence, never an override.
    templateId: templateId as TemplateId,
    storeName,
    products,
    categories,
    images,
    designWorld: designWorld as CustomStoreConfig['designWorld'],
    ...(heroFallback ? { tagline: heroFallback } : {}),
  };
}

export function sanitizeStoreCatalog(store: TenantStoreAccount): TenantStoreAccount {
  if (!store?.storeConfig) return store;
  return {
    ...store,
    storeConfig: sanitizeStoreConfig(store.storeConfig, store.templateId, store.planTier, store.brandName),
  };
}

/** Load-path hydration: sanitize foreign bleed away first, top up from
 *  the OWN template only (the fill itself respects the economy
 *  category cap as an ADD path), then sanitize again. */
function hydrateStore(store: TenantStoreAccount): TenantStoreAccount {
  return sanitizeStoreCatalog(topUpStoreProducts(sanitizeStoreCatalog(store)));
}

// ---------------------------------------------------------------------------
// Live-store product top-up (2026-12-10, Task 3)
// ---------------------------------------------------------------------------
// Stores approved before the template top-up existed went live with only
// 4 products and stay at 4 until re-approved. The fix is a RUNTIME
// top-up on the load path, in memory only: when a loaded store has fewer
// than 20 products and its template exists, the missing slots are filled
// from that template's REAL products (DEFAULT_PRODUCTS_MAP — explicit +
// niche-pool top-up, deduped by image, built with the 3-argument
// productsForTemplate; calling productsForTemplate with one argument
// would return only the general-pool fill, so it is never called here).
// Merchant-edited products are never overwritten or reordered — the fill
// is appended after them. NOTHING is written back on load: the store row
// in Supabase/localStorage is untouched. (A later explicit save — a
// portal product edit, or the Studio autosave — merges the in-memory
// top-up into the saved config via mergeStoreConfigs; that is a save,
// not a silent load write, and it is the desired end state: 20
// products.)
const LIVE_STORE_PRODUCT_TARGET = 20;

function topUpStoreProducts(store: TenantStoreAccount): TenantStoreAccount {
  const existing = store.storeConfig?.products ?? [];
  if (existing.length >= LIVE_STORE_PRODUCT_TARGET) return store;
  const templateProducts = DEFAULT_PRODUCTS_MAP[store.templateId];
  if (!templateProducts || templateProducts.length === 0) return store;
  const seenImages = new Set(existing.map((p) => p.imageUrl));
  const seenIds = new Set(existing.map((p) => p.id));
  // Never resurrect a product the merchant deleted from the store.
  const deleted = new Set(store.storeConfig?.deletedProductIds ?? []);
  const fill: CustomProduct[] = [];
  for (const candidate of templateProducts) {
    if (existing.length + fill.length >= LIVE_STORE_PRODUCT_TARGET) break;
    if (!candidate?.imageUrl) continue;
    if (seenImages.has(candidate.imageUrl) || seenIds.has(candidate.id)) continue;
    if (deleted.has(candidate.id)) continue;
    seenImages.add(candidate.imageUrl);
    seenIds.add(candidate.id);
    fill.push(candidate);
  }
  if (fill.length === 0) return store;
  // Union in the added products' categories so their filter pill exists
  // (the live storefront filters products by p.category). Bleed guard:
  // never union a foreign-template category, and an economy store never
  // exceeds 4 real categories («الكل» virtual) via the top-up — a fill
  // product whose pill does not fit still shows under «الكل».
  const index = templateCatalogIndex(store.templateId);
  const economy = isEconomyPlan(store.planTier ?? store.storeConfig?.planTier);
  const categories = [...(store.storeConfig?.categories ?? [])];
  for (const p of fill) {
    if (!p.category || categories.includes(p.category)) continue;
    if (index.foreignCategories.has(p.category)) continue;
    if (
      economy &&
      categories.filter((c) => c !== ALL_CATEGORY).length >= ECONOMY_MAX_CATEGORIES
    ) {
      continue;
    }
    categories.push(p.category);
  }
  return {
    ...store,
    storeConfig: {
      ...store.storeConfig,
      products: [...existing, ...fill],
      categories,
    },
  };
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
    // Not Studio-managed: never let a Studio draft wipe portal
    // shipping/payment/promo settings or the bought plan.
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
  return authTemplateId
    ? sanitizeStoreConfig(merged, authTemplateId, merged.planTier)
    : merged;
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

/** Delete a tenant store. Returns false when unconfigured or on error. */
export async function deleteTenantStore(subdomain: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) return false;
  // Zero-data-loss: never issue a delete without a concrete slug.
  if (!subdomain?.trim()) return false;
  try {
    const { error } = await supabase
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
    const read = await fetchAllPaginated<TenantOrderRow>((from, to) =>
      client
        .from('tenant_orders')
        .select('*')
        .eq('tenant_subdomain', subdomain)
        .order('created_at', { ascending: false })
        .range(from, to),
    );
    if (!read.complete && read.rows.length === 0) {
      throw new Error(read.error?.message ?? 'tenant_orders read failed');
    }
    const cloud = read.rows.map((row) => tenantOrderRowToCustomerOrder(row));
    if (read.complete) return cloud;
    // Partial read: merge local mirror so nothing vanishes.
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

/**
 * Upload a receipt through POST /api/orders/upload-receipt
 * (WAVE 3 SEC11/21/34): the server magic-byte validates
 * (JPEG/PNG/WebP/PDF), size-caps, and stores under a UUID path in
 * the private order-receipts bucket with the service role. No
 * direct anon storage insert from the browser anywhere.
 * Returns the stored path reference, or null on failure.
 */
async function uploadReceiptViaServer(
  payload: Record<string, unknown>,
  blob: Blob,
): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const res = await fetch('/api/orders/upload-receipt', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, dataUrl }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      receiptPath?: string;
    } | null;
    if (!res.ok || !data?.ok || !data.receiptPath) {
      console.error('Receipt upload failed:', data);
      return null;
    }
    return data.receiptPath;
  } catch (err) {
    console.error('Receipt upload failed:', err);
    return null;
  }
}

/** Shopper transfer receipt for a tenant store order. */
export async function uploadTenantOrderReceipt(
  subdomain: string,
  blob: Blob,
): Promise<string | null> {
  return uploadReceiptViaServer({ kind: 'tenant', subdomain }, blob);
}

/** Website-order receipt (legacy submit + rejected-order resubmit).
 *  Stored at `SK-XXXXXX/<uuid>.<ext>` in order-receipts. */
export async function uploadWebsiteOrderReceipt(
  orderCode: string,
  blob: Blob,
): Promise<string | null> {
  return uploadReceiptViaServer(
    { kind: 'website', orderCode: orderCode.trim().toUpperCase() },
    blob,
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
