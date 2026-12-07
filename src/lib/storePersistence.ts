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
}

export interface TenantStoreRow {
  tenant_id: string;
  subdomain: string;
  brand_name: string;
  owner_name: string;
  owner_phone: string;
  owner_email: string | null;
  plan_tier: 'standard' | 'pro' | 'custom';
  status: 'active' | 'pending' | 'suspended';
  template_id: string;
  store_config: CustomStoreConfig;
  created_at: string;
  sales_total: number;
  orders_count: number;
  custom_domain: string | null;
  vercel_status: 'verified' | 'pending_dns' | 'not_registered' | null;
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
  payment_method: 'cash_on_delivery' | 'instapay' | 'vodafone_cash';
  status: 'new' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
  notes: string | null;
}

// ---------------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------------
const toLocaleString = (iso: string | null): string => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('ar-EG');
  } catch {
    return iso;
  }
};

export function websiteOrderRowToClientOrder(
  row: WebsiteOrderRow,
  receiptSignedUrl?: string,
): ClientOrderRequest {
  return {
    id: row.display_id || row.id,
    createdAt: toLocaleString(row.created_at),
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
    notes: row.notes ?? undefined,
    status: row.status as ClientOrderRequest['status'],
    approvedAt: row.approved_at ? toLocaleString(row.approved_at) : undefined,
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
    status: order.status,
    // The ordered Studio config — approval reads colorSchemeId out of it
    // and stamps it into the deployed store's store_config.
    store_config: order.customStoreConfig ?? null,
  };
}

export function tenantStoreRowToAccount(row: TenantStoreRow): TenantStoreAccount {
  return {
    tenantId: row.tenant_id,
    subdomain: row.subdomain,
    brandName: row.brand_name,
    ownerName: row.owner_name,
    ownerPhone: row.owner_phone,
    ownerEmail: row.owner_email ?? undefined,
    planTier: row.plan_tier,
    status: row.status,
    templateId: row.template_id as TemplateId,
    storeConfig: row.store_config,
    createdAt: row.created_at,
    salesTotal: row.sales_total,
    ordersCount: row.orders_count,
    customDomain: row.custom_domain ?? undefined,
    vercelStatus: row.vercel_status ?? undefined,
  };
}

function tenantStoreAccountToRow(
  store: TenantStoreAccount,
): Record<string, unknown> {
  return {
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
  return {
    id: row.display_id || row.id,
    tenantSubdomain: row.tenant_subdomain,
    createdAt: toLocaleString(row.created_at),
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerGovernorate: row.customer_governorate,
    customerAddress: row.customer_address,
    items: row.items ?? [],
    totalAmount: row.total_amount,
    paymentMethod: row.payment_method,
    status: row.status,
    notes: row.notes ?? undefined,
  };
}

function tenantCustomerOrderToRow(order: TenantCustomerOrder): Record<string, unknown> {
  return {
    display_id: order.id,
    tenant_subdomain: order.tenantSubdomain,
    customer_name: order.customerName,
    customer_phone: order.customerPhone,
    customer_governorate: order.customerGovernorate,
    customer_address: order.customerAddress,
    items: order.items,
    total_amount: order.totalAmount,
    payment_method: order.paymentMethod,
    status: order.status,
    notes: order.notes ?? null,
  };
}

// ---------------------------------------------------------------------------
// localStorage helpers (exact previous behavior)
// ---------------------------------------------------------------------------
function readLocalOrders(): ClientOrderRequest[] {
  try {
    const raw = localStorage.getItem(ORDERS_KEY);
    return raw ? (JSON.parse(raw) as ClientOrderRequest[]) : [];
  } catch {
    return [];
  }
}

function writeLocalOrders(orders: ClientOrderRequest[]): void {
  try {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
  } catch (e) {
    console.error(e);
  }
}

function readLocalStores(): Record<string, TenantStoreAccount> {
  try {
    const raw = localStorage.getItem(STORES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, TenantStoreAccount>) : {};
  } catch {
    return {};
  }
}

function writeLocalStores(stores: Record<string, TenantStoreAccount>): void {
  try {
    localStorage.setItem(STORES_KEY, JSON.stringify(stores));
  } catch (e) {
    console.error(e);
  }
}

function readLocalTenantOrders(subdomain: string): TenantCustomerOrder[] {
  try {
    const raw = localStorage.getItem(tenantOrdersKey(subdomain));
    return raw ? (JSON.parse(raw) as TenantCustomerOrder[]) : [];
  } catch {
    return [];
  }
}

function writeLocalTenantOrders(
  subdomain: string,
  orders: TenantCustomerOrder[],
): void {
  try {
    localStorage.setItem(tenantOrdersKey(subdomain), JSON.stringify(orders));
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
  writeLocalOrders([order, ...existing]);
}

/**
 * Submit a website order. When Supabase is configured the order is
 * inserted into `website_orders` and the receipt is uploaded to the
 * private `receipts` bucket at `receipts/<row-uuid>/<filename>`.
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
      const safeName = receiptFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      receiptPath = `receipts/${newRowId}/${safeName}`;
      // upsert is intentionally false: the path contains a fresh UUID, so
      // no conflict can occur — and upsert:true makes Storage run an
      // ON CONFLICT DO UPDATE, which needs an UPDATE policy on
      // storage.objects that anon does not (and should not) have.
      const { error: uploadError } = await supabase.storage
        .from('receipts')
        .upload(receiptPath, receiptFile, { upsert: false });
      if (uploadError) throw uploadError;
    }

    // The ordered Studio config travels in store_config (added 2026-12-01).
    // If the live DB predates that column the insert fails with Postgres
    // 42703 (undefined column) — retry WITHOUT it so the order still saves
    // online (the scheme id is simply not recorded for that order) instead
    // of dropping the whole order to the local fallback.
    const orderRow = { id: newRowId, ...clientOrderToWebsiteOrderRow(order, receiptPath) };
    let { error } = await supabase.from('website_orders').insert(orderRow);
    if (error && (error as { code?: string }).code === '42703' && 'store_config' in orderRow) {
      const { store_config: _droppedStoreConfig, ...rowWithoutConfig } = orderRow;
      ({ error } = await supabase.from('website_orders').insert(rowWithoutConfig));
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
    saveWebsiteOrderLocal(order);
    return {
      savedTo: 'local',
      error: err instanceof Error ? err.message : 'Supabase save failed',
    };
  }
}

/** Load website orders, newest first. Falls back to localStorage on error. */
export async function loadWebsiteOrders(): Promise<ClientOrderRequest[]> {
  if (!isSupabaseConfigured || !supabase) return readLocalOrders();
  try {
    const { data, error } = await supabase
      .from('website_orders')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    const rows = (data ?? []) as unknown as WebsiteOrderRow[];
    const orders: ClientOrderRequest[] = [];
    for (const row of rows) {
      let receiptUrl: string | undefined;
      if (row.receipt_path) {
        const { data: signed, error: signError } = await supabase.storage
          .from('receipts')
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

/** Update an order's status in Supabase. Returns false when unconfigured or on error. */
export async function updateWebsiteOrderStatus(
  displayId: string,
  status: ClientOrderRequest['status'],
  approvedAtIso?: string,
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) return false;
  try {
    const patch: Record<string, unknown> = { status };
    if (approvedAtIso) patch.approved_at = approvedAtIso;
    const { error } = await supabase
      .from('website_orders')
      .update(patch)
      .eq('display_id', displayId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('Supabase order status update failed:', err);
    return false;
  }
}

/** Delete a website order from Supabase. Returns false when unconfigured or on error. */
export async function deleteWebsiteOrder(displayId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) return false;
  try {
    const { error } = await supabase
      .from('website_orders')
      .delete()
      .eq('display_id', displayId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('Supabase order delete failed:', err);
    return false;
  }
}

/** Local-only order save (kept for the admin panel's local path). */
export function saveWebsiteOrdersLocal(orders: ClientOrderRequest[]): void {
  writeLocalOrders(orders);
}

// ---------------------------------------------------------------------------
// Tenant stores (approved, live client stores)
// ---------------------------------------------------------------------------
/** Load all tenant stores, keyed by subdomain. Falls back to localStorage on error. */
export async function loadTenantStores(): Promise<Record<string, TenantStoreAccount>> {
  if (!isSupabaseConfigured || !supabase) return readLocalStores();
  try {
    const { data, error } = await supabase
      .from('tenant_stores')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    const rows = (data ?? []) as unknown as TenantStoreRow[];
    const stores: Record<string, TenantStoreAccount> = {};
    for (const row of rows) stores[row.subdomain] = tenantStoreRowToAccount(row);
    return stores;
  } catch (err) {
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
      const { data, error } = await supabase
        .from('tenant_stores')
        .select('*')
        .ilike('owner_email', cleanEmail)
        .order('created_at', { ascending: false });
      if (error) throw error;
      const rows = (data ?? []) as unknown as TenantStoreRow[];
      const stores: Record<string, TenantStoreAccount> = {};
      for (const row of rows) stores[row.subdomain] = tenantStoreRowToAccount(row);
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
      stores[subdomain] = store;
    }
  }
  return stores;
}

/** Load one store by subdomain. Returns null when it does not exist (or is not active for anon). */
export async function loadTenantStore(
  subdomain: string,
): Promise<TenantStoreAccount | null> {
  if (!isSupabaseConfigured || !supabase) {
    return readLocalStores()[subdomain] ?? null;
  }
  try {
    const { data, error } = await supabase
      .from('tenant_stores')
      .select('*')
      .eq('subdomain', subdomain)
      .single();
    if (error) return null;
    return tenantStoreRowToAccount(data as unknown as TenantStoreRow);
  } catch (err) {
    console.error('Supabase store load failed, falling back to localStorage:', err);
    return readLocalStores()[subdomain] ?? null;
  }
}

/**
 * Merge two versions of a store config. The Studio draft push and the
 * merchant portal both save the WHOLE store_config, so a blind upsert
 * would silently clobber the other editor's product work. The writer's
 * non-product fields win (store name, tagline, accent, colour scheme,
 * sections, images, custom domain...), but products merge by id:
 *  - a product present in both -> the incoming version wins (latest edit);
 *  - a product only in the base -> kept, unless the incoming writer
 *    deleted it (its id is in incoming.deletedProductIds);
 *  - a product only in the incoming -> kept, unless the base writer
 *    deleted it (its id is in base.deletedProductIds — a stale draft
 *    still holding a portal-deleted product must not resurrect it);
 *  - categories union (neither editor may drop the other's category);
 *  - tombstones are the union of both sides', minus ids that are back
 *    in the merged product list.
 * configUpdatedAt is informational (max of both); merge decisions never
 * depend on it — they depend on product ids + tombstones.
 */
export function mergeStoreConfigs(
  base: CustomStoreConfig,
  incoming: CustomStoreConfig,
): CustomStoreConfig {
  const incomingById = new Map(incoming.products.map((p) => [p.id, p]));
  const mergedProducts: CustomProduct[] = [];
  for (const p of base.products) {
    if (incoming.deletedProductIds?.includes(p.id)) continue;
    const updated = incomingById.get(p.id);
    if (updated) {
      mergedProducts.push(updated);
      incomingById.delete(p.id);
    } else if (base.deletedProductIds?.includes(p.id)) {
      continue;
    } else {
      mergedProducts.push(p);
    }
  }
  for (const p of incomingById.values()) {
    if (base.deletedProductIds?.includes(p.id)) continue;
    mergedProducts.push(p);
  }
  const tombstones = new Set([
    ...(base.deletedProductIds ?? []),
    ...(incoming.deletedProductIds ?? []),
  ]);
  for (const p of mergedProducts) tombstones.delete(p.id);
  const categories = [
    ...base.categories,
    ...incoming.categories.filter((c) => !base.categories.includes(c)),
  ];
  return {
    ...base,
    ...incoming,
    products: mergedProducts,
    categories,
    deletedProductIds: tombstones.size > 0 ? [...tombstones] : undefined,
    configUpdatedAt: [base.configUpdatedAt, incoming.configUpdatedAt]
      .filter(Boolean)
      .sort()
      .pop(),
  };
}

/**
 * Upsert a tenant store by subdomain. Returns true when saved to Supabase;
 * on error it saves to localStorage instead and returns false.
 */
export async function saveTenantStore(store: TenantStoreAccount): Promise<boolean> {
  const stamped: TenantStoreAccount = {
    ...store,
    storeConfig: {
      ...store.storeConfig,
      configUpdatedAt: new Date().toISOString(),
    },
  };
  if (!isSupabaseConfigured || !supabase) {
    const stores = readLocalStores();
    stores[store.subdomain] = stamped;
    writeLocalStores(stores);
    return true;
  }
  try {
    // Merge with the live row first: the Studio draft push and the portal
    // both save the whole store_config, so a blind upsert would silently
    // clobber the other editor's product work — and a stale writer could
    // roll back the sales counters a customer order just bumped (hence
    // the max() on the counters). No live row (new store / not readable
    // for anon) -> plain upsert, as before.
    const live = await loadTenantStore(store.subdomain);
    const toSave = live
      ? {
          ...stamped,
          salesTotal: Math.max(live.salesTotal || 0, stamped.salesTotal || 0),
          ordersCount: Math.max(live.ordersCount || 0, stamped.ordersCount || 0),
          storeConfig: mergeStoreConfigs(live.storeConfig, stamped.storeConfig),
        }
      : stamped;
    const { error } = await supabase
      .from('tenant_stores')
      .upsert(tenantStoreAccountToRow(toSave), { onConflict: 'subdomain' });
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('Supabase store save failed, falling back to localStorage:', err);
    const stores = readLocalStores();
    stores[store.subdomain] = stamped;
    writeLocalStores(stores);
    return false;
  }
}

/** Delete a tenant store. Returns false when unconfigured or on error. */
export async function deleteTenantStore(subdomain: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) return false;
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
    const { data, error } = await supabase
      .from('tenant_orders')
      .select('*')
      .eq('tenant_subdomain', subdomain)
      .order('created_at', { ascending: false });
    if (error) throw error;
    const rows = (data ?? []) as unknown as TenantOrderRow[];
    return rows.map((row) => tenantOrderRowToCustomerOrder(row));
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
 * Submit a customer order inside a live store. When Supabase is configured
 * the order is inserted into `tenant_orders` and the store's sales counters
 * are bumped; on ANY failure it falls back to the previous localStorage
 * behavior (same keys, same shapes) and reports the error.
 */
export async function submitTenantOrder(
  order: TenantCustomerOrder,
  store: TenantStoreAccount | null,
): Promise<SaveResult> {
  // B7 — notify the store owner by email AFTER the order is saved.
  // Fire-and-forget: sendNewOrderEmailToOwner never throws, and a failed
  // email must never break the order. Only fires when the store (and its
  // owner_email) is known — with store null there is nobody to email.
  const notifyOwner = () => {
    if (!store?.ownerEmail) return;
    void sendNewOrderEmailToOwner(order, store);
  };

  const saveLocal = () => {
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
    }
  };

  if (!isSupabaseConfigured || !supabase) {
    saveLocal();
    notifyOwner();
    return { savedTo: 'local' };
  }

  // If the order row itself landed in Supabase but the counter bump
  // failed (e.g. the store is suspended, so the anon UPDATE policy on
  // tenant_stores does not apply), the order must NOT also be written to
  // localStorage — it would exist twice. Only fall back locally when the
  // INSERT itself failed.
  let orderInserted = false;
  try {
    const { error } = await supabase
      .from('tenant_orders')
      .insert(tenantCustomerOrderToRow(order));
    if (error) throw error;
    orderInserted = true;
    // The order row is saved — notify the owner now, even if the
    // counter bump below fails (the order itself is safe).
    notifyOwner();
    if (store) {
      // The sales counters bump through the SECURITY DEFINER function
      // `increment_store_counters` (see supabase/schema.sql): anon may
      // no longer UPDATE tenant_stores under strict merchant auth, and
      // the function bumps atomically — the old read-modify-write
      // could lose a bump when two customers checked out at once.
      // A failed bump never loses the order itself: it is reported
      // like the old counter failure (savedTo 'supabase' + error).
      const { data: bumped, error: counterError } = await supabase.rpc(
        'increment_store_counters',
        { p_subdomain: order.tenantSubdomain, p_amount: order.totalAmount },
      );
      if (counterError || bumped === false) {
        throw counterError ?? new Error('sales counters could not be updated');
      }
    }
    return { savedTo: 'supabase' };
  } catch (err) {
    console.error('Supabase tenant order failed, falling back to localStorage:', err);
    if (!orderInserted) {
      saveLocal();
      // The order was saved locally — the owner still gets notified.
      notifyOwner();
    }
    return {
      // The order row is safe in Supabase even when only the counter
      // bump failed — report that, so no caller duplicates it locally.
      savedTo: orderInserted ? 'supabase' : 'local',
      error: err instanceof Error ? err.message : 'Supabase save failed',
    };
  }
}

/** Update a tenant order's status. Falls back to localStorage on error. */
export async function updateTenantOrderStatus(
  subdomain: string,
  displayId: string,
  status: TenantCustomerOrder['status'],
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) {
    const orders = readLocalTenantOrders(subdomain);
    writeLocalTenantOrders(
      subdomain,
      orders.map((o) => (o.id === displayId ? { ...o, status } : o)),
    );
    return true;
  }
  try {
    const { error } = await supabase
      .from('tenant_orders')
      .update({ status })
      .eq('display_id', displayId)
      .eq('tenant_subdomain', subdomain);
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('Supabase tenant order status update failed, falling back to localStorage:', err);
    const orders = readLocalTenantOrders(subdomain);
    writeLocalTenantOrders(
      subdomain,
      orders.map((o) => (o.id === displayId ? { ...o, status } : o)),
    );
    return false;
  }
}

/** Save a tenant order list locally (kept for the portal's local path). */
export function saveTenantOrdersLocal(
  subdomain: string,
  orders: TenantCustomerOrder[],
): void {
  writeLocalTenantOrders(subdomain, orders);
}
