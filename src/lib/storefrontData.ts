// Storefront lite data path (Pass B bundle, BUN-01): everything a
// shopper's store visit needs, without supabase-js, the catalog, or
// the platform persistence layer in the store chunk.
//
//   loadTenantStoreLite   — owner view (REST, session token only;
//     anon issues no owner request, L7) ->
//     sanitized public RPC, bleed-sanitized via storeSanitize;
//     public shoppers get DB products only (DB-13, no top-up) and
//     Phase 1.5 bleed verdicts from POST /api/sanitize-lookup
//     instead of downloading the hashed index chunk; an owner
//     preview keeps the full client index, tops up and persists
//     via a dynamic import of storePersistence (rare path, chunk
//     on demand). The store row is fetched FIRST — the index is no
//     longer awaited in front of it (the old serial waterfall).
//   loadTenantOrdersLite  — recent-orders social proof / counts,
//     REST paginated like the portal read.
//   submitTenantOrderLite — offline/localStorage mode only; in
//     Supabase mode shopper orders go through POST /api/store/checkout
//     (SEC-4), exactly like storePersistence.submitTenantOrder.
//   fetchPendingStoreBySlugLite — holding-page lookup, same
//     FIX1/FLOW-24 rules as useMyStores.fetchPendingStoreBySlug.
//
// storePersistence.ts remains the platform/portal/admin path.

import type { TenantCustomerOrder, TenantStoreAccount } from '../types';
import { fetchAllPaginated } from './paginated';
import { hasRestSession, restSelect } from './restClient';
import { safeJsonParse } from './safe';
import {
  ensureSanitizeIndex,
  hydratePublicStoreCatalog,
  hydrateStore,
  sanitizeStoreCatalog,
} from './storeSanitize';
import {
  readLocalStores,
  readLocalTenantOrders,
  tenantOrderRowToCustomerOrder,
  tenantStoreRowToAccount,
  writeLocalStores,
  writeLocalTenantOrders,
  type TenantOrderRow,
  type TenantStoreRow,
} from './storeRowMappers';
import { isSupabaseConfigured } from './supabaseConfig';
import {
  fetchPublicStoreBySlug,
  queryOwnerTenantStores,
  type TenantStoreQueryBuilder,
} from './tenantStoreReads';

// Stage 1 K bundle: uploadTenantOrderReceipt is NOT re-exported
// here — the re-export statically pulled receiptUpload into the
// store closure. TenantLiveStore dynamic-imports it on the
// checkout-submit receipt path only.
export { foreignTemplateHeroFallback } from './storeSanitize';

export async function loadTenantStoreLite(
  subdomain: string,
  opts?: { cloudOnly?: boolean },
): Promise<TenantStoreAccount | null> {
  if (!isSupabaseConfigured) {
    // Local/offline mode keeps the full client index (no server to
    // ask for verdicts) — but only when a local store actually
    // exists for this slug (FIX3): a miss must not download the
    // ~38KB-gz sanitize index just to answer not-found/demo.
    const local = readLocalStores()[subdomain] ?? null;
    if (!local) return null;
    await ensureSanitizeIndex();
    return hydrateStore(local);
  }
  try {
    // Row first (Phase 1.5): the sanitize index is no longer
    // awaited in front of this fetch. Owner view first: a signed-in
    // owner/admin gets the full row (pending stores included).
    // Everyone else falls through to the sanitized public RPC
    // (active stores, DB-01).
    const owner = await queryOwnerTenantStores((q) =>
      q.eq('subdomain', subdomain).maybeSingle(),
    );
    if (!owner.error && owner.data) {
      // Owner branch unchanged: full client index, top-up, persist.
      await ensureSanitizeIndex();
      const before = sanitizeStoreCatalog(
        tenantStoreRowToAccount(owner.data as TenantStoreRow),
      );
      const after = await hydrateStore(before);
      // DB-13: persist a top-up the owner hydration added, once —
      // dynamic import so shoppers never download the write path.
      if (
        (after.storeConfig?.products?.length ?? 0) >
        (before.storeConfig?.products?.length ?? 0)
      ) {
        void import('./storePersistence')
          .then((m) => m.persistTopUpOnce(before, after))
          .catch(() => undefined);
      }
      return after;
    }
    const { data, error } = await fetchPublicStoreBySlug(subdomain);
    // Honest failure: a 5xx/network error is NOT a missing store.
    // Throw so callers show error+retry, never demo/not-found.
    // A clean miss (data null, no error) still returns null.
    if (error && error.code !== 'unconfigured') {
      throw new Error(error.message ?? 'public store load failed');
    }
    if (!data) return null;
    // Public branch: server verdicts, no index chunk (falls back
    // to the full index inside if the lookup fails).
    return hydratePublicStoreCatalog(
      tenantStoreRowToAccount(data as TenantStoreRow),
    );
  } catch (err) {
    if (opts?.cloudOnly) {
      console.error('Supabase store load failed (cloud-only, no local fallback):', err);
      throw err;
    }
    // A local copy of THIS slug may serve offline; without one the
    // failure stays a failure (error+retry upstream), never a
    // silent not-found/demo mask.
    const local = readLocalStores()[subdomain] ?? null;
    if (!local) throw err;
    console.error('Supabase store load failed, falling back to localStorage:', err);
    await ensureSanitizeIndex();
    return hydrateStore(local);
  }
}

export async function loadTenantOrdersLite(
  subdomain: string,
): Promise<TenantCustomerOrder[]> {
  if (!isSupabaseConfigured) return readLocalTenantOrders(subdomain);
  try {
    const read = await fetchAllPaginated<TenantOrderRow>((from, to, signal) =>
      restSelect('tenant_orders', '*')
        .eq('tenant_subdomain', subdomain)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
        .abortSignal(signal)
        .then((r) => ({
          data: (r.data ?? null) as TenantOrderRow[] | null,
          error: r.error,
        })),
    );
    if (!read.complete && read.rows.length === 0) {
      throw new Error(read.error?.message ?? 'tenant_orders read failed');
    }
    const cloud = read.rows.map((row) => tenantOrderRowToCustomerOrder(row));
    if (read.complete) return cloud;
    const cloudIds = new Set(cloud.map((o) => o.id));
    return [
      ...cloud,
      ...readLocalTenantOrders(subdomain).filter((o) => !cloudIds.has(o.id)),
    ];
  } catch (err) {
    console.error('Supabase tenant orders load failed:', err);
    // STRICT MERCHANT AUTH (same as storePersistence): an
    // authenticated read that fails must not silently fall back to
    // an empty local list.
    if (await hasRestSession().catch(() => false)) throw err;
    return readLocalTenantOrders(subdomain);
  }
}

export type LiteSaveResult = { savedTo: 'supabase' | 'local'; error?: string };

/** Offline/localStorage mode only (SEC-4: Supabase-mode shopper
 *  orders are created ONLY by POST /api/store/checkout). */
export async function submitTenantOrderLite(
  order: TenantCustomerOrder,
  store: TenantStoreAccount | null,
): Promise<LiteSaveResult> {
  if (isSupabaseConfigured) {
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
    if (store.ownerEmail) {
      void import('./emailNotifications')
        .then((m) => m.sendNewOrderEmailToOwner(order, store))
        .catch(() => undefined);
    }
  }
  return { savedTo: 'local' };
}

// ---------------------------------------------------------------------------
// Pending-store holding-page lookup (lite twin of
// useMyStores.fetchPendingStoreBySlug — same FIX1/FLOW-24 rules).
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

const PENDING_STATUSES = [
  'pending',
  'pending_review',
  'pending_approval',
  'under_review',
  'review',
  'new',
];

const pickStr = (row: Row, keys: string[]): string | undefined => {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === 'string' && v.trim()) return v;
  }
  return undefined;
};

const pendingEntry = (
  row: Row,
  source: 'local_order' | 'local_store' | 'tenant_stores' | 'orders',
): { slug: string; brandName: string } | null => {
  const statusRaw = pickStr(row, ['status'])?.toLowerCase();
  const isPending = statusRaw
    ? PENDING_STATUSES.includes(statusRaw)
    : false;
  if (!isPending) return null;
  const slug = (pickStr(row, ['slug', 'store_slug', 'subdomain', 'storeSlug']) ?? '')
    .toLowerCase()
    .replace(/^#\/store\//, '')
    .replace(/\/$/, '');
  if (!slug) return null;
  void source;
  return {
    slug,
    brandName:
      pickStr(row, ['brand_name', 'store_name', 'brandName', 'storeName', 'name']) ??
      slug,
  };
};

const readLocalJson = (key: string): unknown => {
  try {
    return safeJsonParse(localStorage.getItem(key));
  } catch {
    return null;
  }
};

export async function fetchPendingStoreBySlugLite(
  slugRaw: string,
): Promise<{ slug: string; brandName: string } | null> {
  const slug = slugRaw.trim().toLowerCase();
  if (!slug) return null;

  // FIX1: signed-in = cloud truth only; anonymous keeps local lookup.
  let authenticated = false;
  try {
    const profile = safeJsonParse<{ email?: string } | null>(
      localStorage.getItem('sketch_customer_google_account'),
      null,
    );
    authenticated = Boolean(profile?.email);
  } catch {
    authenticated = false;
  }
  if (!authenticated && isSupabaseConfigured) {
    authenticated = await hasRestSession().catch(() => false);
  }

  if (!authenticated) {
    const localOrders = readLocalJson('sketch_order_client_requests');
    if (Array.isArray(localOrders)) {
      for (const order of localOrders as Row[]) {
        const entry =
          order && typeof order === 'object'
            ? pendingEntry(order, 'local_order')
            : null;
        if (entry && entry.slug === slug) return entry;
      }
    }
    const localStores = readLocalJson('sketch_tenant_stores');
    if (localStores && typeof localStores === 'object') {
      for (const store of Object.values(localStores as Record<string, Row>)) {
        const entry =
          store && typeof store === 'object'
            ? pendingEntry(store, 'local_store')
            : null;
        if (entry && entry.slug === slug) return entry;
      }
    }
  }

  if (!isSupabaseConfigured) return null;
  // Veto lockdown: the public list view is revoked for
  // anon/authenticated, and it only ever held ACTIVE stores, so
  // the anonymous pending lookup through it was already dead —
  // anon holding detection rides the slug-status RPCs in
  // TenantLiveStore. Order/owner tables are authenticated reads.
  const specs: { table: string; slugCol: string }[] = authenticated
    ? [
        { table: 'admin_orders', slugCol: 'store_slug' },
        { table: 'website_orders', slugCol: 'subdomain' },
        { table: 'tenant_stores', slugCol: 'subdomain' },
      ]
    : [];
  for (const spec of specs) {
    try {
      const build = (q: TenantStoreQueryBuilder) =>
        q
          .ilike(spec.slugCol, slug.replace(/[%_\\]/g, (c) => `\\${c}`))
          .limit(5);
      // Owner view is session-only; no public-view fallback
      // (revoked — veto lockdown).
      const { data, error } =
        spec.table === 'tenant_stores'
          ? await queryOwnerTenantStores(build)
          : await build(restSelect(spec.table, '*'));
      if (error || !data) continue;
      for (const row of data as Row[]) {
        const entry = pendingEntry(
          row,
          spec.table === 'tenant_stores' ? 'tenant_stores' : 'orders',
        );
        if (entry && entry.slug === slug) return entry;
      }
    } catch {
      // Source unavailable — try the next one.
    }
  }
  return null;
}
