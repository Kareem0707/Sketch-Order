// Sketch Order — tenant_stores client reads (SEC-18 Wave 0/1,
// DB-01 Pass A 2026-12-16).
//
// DB-01: anon/authenticated have NO base-table SELECT on
// tenant_stores once Pass A SQL runs — the raw store_config held
// costPrice, hidden products, merchant promoCodes and private
// payment details, enumerable by anyone. Public reads go through:
//   get_public_store_by_slug(p_slug)  — sanitized RPC, minimal DTO
//     (allowlist store_config: visible products only, no costPrice/
//     sku/variantStock, no promoCodes, enabled payment methods only;
//     NO tenant_id/owner_name/plan_tier/sales/orders counters —
//     prelaunch-veto-lockdown.sql). The old public list view is
//     REVOKED for anon/authenticated: no store enumeration.
// Owner/admin reads keep public.owner_tenant_stores (full row,
// own stores / admin all) and ONLY with a Supabase session —
// Stage 4 L7 removed every anon base-table fallback: an
// anonymous caller never issues a tenant_stores request at all,
// let alone one asking for owner_email/owner_phone (the old
// fallthrough 401'd on every public storefront visit post-revoke
// and, pre-revoke, enumerated owner PII). Portal owner list/by-
// slug reads go through POST /api/portal/stores (verified JWT,
// owner match server-side); the owner view remains the
// authenticated RLS fallback for admin support / local dev.

// Pass B bundle: PostgREST via fetch (restClient) instead of
// supabase-js — this module is on the storefront load path and must
// not drag the ~54KB-gz client library into every store visit.
import { getRestAccessToken, hasRestSession, restRpc, restSelect } from './restClient';
import { isSupabaseConfigured } from './supabaseConfig';

/** Keys the minimal public DTO (get_public_store_by_slug) exposes.
 *  Deliberately NO tenant_id/owner_name/plan_tier/sales_total/
 *  orders_count/created_at/vercel_status (veto lockdown); neutral
 *  `limits`/`features` carry the derived capability caps instead
 *  of the plan name. Documentation/contract constant — the DTO
 *  arrives as one JSONB object, never a column select. */
export const TENANT_STORE_PUBLIC_COLUMNS =
  'subdomain,brand_name,status,template_id,store_config,custom_domain,' +
  'payment_settings_json,shipping_rates_json,is_live,approved_at,' +
  'updated_at,store_epoch,limits,features';

/** Owner/admin view columns (full row the mappers read). */
export const TENANT_STORE_OWNER_COLUMNS =
  'tenant_id,subdomain,brand_name,owner_name,plan_tier,status,template_id,' +
  'store_config,created_at,sales_total,orders_count,custom_domain,' +
  'vercel_status,payment_settings_json,shipping_rates_json,is_live,' +
  'approved_at,updated_at,store_epoch,owner_email,owner_phone,' +
  'rejection_reason,plan_id';

// schema.sql-era subset for the missing-column retry (pre-migration DB).
const TENANT_STORE_OWNER_CORE_COLUMNS =
  'tenant_id,subdomain,brand_name,owner_name,plan_tier,status,template_id,' +
  'store_config,created_at,sales_total,orders_count,custom_domain,' +
  'vercel_status,owner_email,owner_phone';

export interface TenantStoreQueryResult {
  // PostgREST rows (array, or a single row for .single()/.maybeSingle()).
  data: unknown;
  error: { code?: string; message?: string; status?: number } | null;
}

/** tenant_stores.status vocabulary, incl. the admin archive flow. */
export type TenantStoreStatus = 'active' | 'pending' | 'suspended' | 'archived';

/**
 * Structural type for the PostgREST builder handed to `build`
 * callbacks (TS-2: was `(query: any) => any`, which erased every
 * filter/order/range mistake at compile time). Only the operations
 * callers actually use are exposed; runSelect hands them the
 * restClient builder, which implements exactly this surface.
 */
export interface TenantStoreQueryBuilder
  extends PromiseLike<TenantStoreQueryResult> {
  eq: (column: string, value: string) => TenantStoreQueryBuilder;
  ilike: (column: string, pattern: string) => TenantStoreQueryBuilder;
  or: (filters: string) => TenantStoreQueryBuilder;
  order: (
    column: string,
    opts: { ascending: boolean },
  ) => TenantStoreQueryBuilder;
  range: (from: number, to: number) => TenantStoreQueryBuilder;
  limit: (count: number) => TenantStoreQueryBuilder;
  abortSignal: (signal: AbortSignal) => TenantStoreQueryBuilder;
  maybeSingle: () => PromiseLike<TenantStoreQueryResult>;
  single: () => PromiseLike<TenantStoreQueryResult>;
}

type QueryBuild = (
  query: TenantStoreQueryBuilder,
) => PromiseLike<TenantStoreQueryResult>;

const isMissingColumnError = (
  error: { code?: string; message?: string } | null,
): boolean =>
  !!error &&
  (error.code === '42703' ||
    error.code === 'PGRST204' ||
    /column .* does not exist|could not find the .* column/i.test(error.message ?? ''));

async function runSelect(
  source: string,
  columns: string,
  build: QueryBuild,
): Promise<TenantStoreQueryResult> {
  if (!isSupabaseConfigured) {
    return { data: null, error: { code: 'unconfigured', message: 'Supabase not configured' } };
  }
  try {
    const { data, error } = await build(restSelect(source, columns));
    return { data: data ?? null, error: error ?? null };
  } catch (err) {
    return {
      data: null,
      error: { message: err instanceof Error ? err.message : 'tenant_stores read failed' },
    };
  }
}

/**
 * Owner/admin read: owner_tenant_stores view ONLY, and only with
 * a Supabase session (RLS: own stores / admin all). L7: no
 * session = NO request (auth_required error, callers fall to the
 * sanitized public RPC/view explicitly); a view failure is
 * returned as-is — never a base-table retry asking for
 * owner_email/owner_phone, and never a public row masquerading
 * as an owner row (loadTenantStore's owner branch persists
 * top-ups, so that distinction is load-bearing). `build` adds
 * filters/order/limit and may end in .single()/.maybeSingle() —
 * it must be safe to run more than once (core-column retry).
 */
export async function queryOwnerTenantStores(
  build: QueryBuild,
  opts?: { columns?: string; coreColumns?: string },
): Promise<TenantStoreQueryResult> {
  const columns = opts?.columns ?? TENANT_STORE_OWNER_COLUMNS;
  const coreColumns = opts?.coreColumns ?? TENANT_STORE_OWNER_CORE_COLUMNS;
  let hasSession = false;
  try {
    hasSession = await hasRestSession();
  } catch {
    hasSession = false;
  }
  if (!hasSession) {
    return {
      data: null,
      error: { code: 'auth_required', message: 'owner read requires a session' },
    };
  }
  const fromView = await runSelect('owner_tenant_stores', columns, build);
  if (!fromView.error) return fromView;
  // Stale-view guard (2026-12-16 My Stores bug): owner_tenant_stores
  // was created with `select *` in Wave 0, so columns added later
  // (shipping_rates_json, owner_canonical_email) are NOT in the view
  // until it is recreated — every owner read then 42703s. Retry the
  // view with core columns (owner_email included); still
  // session-only, still never the base table.
  if (isMissingColumnError(fromView.error) && coreColumns !== columns) {
    const fromViewCore = await runSelect(
      'owner_tenant_stores',
      coreColumns,
      build,
    );
    if (!fromViewCore.error) return fromViewCore;
    return fromViewCore;
  }
  return fromView;
}

export type PortalOwnerStoresResult =
  | { ok: true; email: string; rows: unknown[] }
  | { ok: false; reason: 'no_session' | 'unavailable' };

/**
 * Stage 4 L7 portal owner read: POST /api/portal/stores with the
 * Supabase session Bearer. The server verifies the JWT
 * (verifyUser) and matches owner_email/owner_canonical_email
 * server-side — the client never sends an email to trust, and
 * owner PII only ever returns for the verified owner's own
 * stores. `subdomain` narrows to one store (rows = 0 or 1; a
 * non-owner slug answers the same empty rows as a missing one).
 * Any failure (no session, local dev without the API, 5xx) is
 * { ok:false } and the caller falls back to the authenticated
 * owner-view read above — never to an anon/base read.
 */
export async function fetchPortalOwnerStores(
  subdomain?: string,
): Promise<PortalOwnerStoresResult> {
  let token: string | null = null;
  try {
    token = await getRestAccessToken();
  } catch {
    token = null;
  }
  if (!token) return { ok: false, reason: 'no_session' };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch('/api/portal/stores', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          subdomain ? { action: 'bySlug', subdomain } : { action: 'list' },
        ),
        signal: controller.signal,
      });
      if (!res.ok) return { ok: false, reason: 'unavailable' };
      const data = (await res.json().catch(() => null)) as {
        ok?: unknown;
        email?: unknown;
        stores?: unknown;
        store?: unknown;
      } | null;
      if (!data || data.ok !== true || typeof data.email !== 'string') {
        return { ok: false, reason: 'unavailable' };
      }
      const rows = subdomain
        ? data.store
          ? [data.store]
          : []
        : Array.isArray(data.stores)
          ? data.stores
          : null;
      if (!rows) return { ok: false, reason: 'unavailable' };
      return { ok: true, email: data.email, rows };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * DB-01 + veto lockdown: one active store by slug through the
 * sanitized minimal-DTO get_public_store_by_slug RPC ONLY (no
 * public-view/base-table fallback — the view is revoked for
 * anon/authenticated). data = DTO | null.
 */
export async function fetchPublicStoreBySlug(
  slug: string,
): Promise<TenantStoreQueryResult> {
  const clean = slug.trim().toLowerCase();
  if (!isSupabaseConfigured || !clean) {
    return { data: null, error: { code: 'unconfigured', message: 'Supabase not configured' } };
  }
  // STEP 3 budget: the whole lookup settles inside 6s. A fast 5xx
  // gets ONE retry after a short backoff (still inside the budget);
  // a timeout or a second failure returns the error so callers show
  // error+retry — never demo/not-found, and never the revoked
  // public list view as a fallback.
  const deadline = Date.now() + 6_000;
  let lastError: TenantStoreQueryResult['error'] = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    try {
      const { data, error } = await restRpc(
        'get_public_store_by_slug',
        { p_slug: clean },
        { timeoutMs: remaining },
      );
      if (!error) return { data: data ?? null, error: null };
      lastError = error;
      const status = error.status ?? 0;
      if (error.code === 'timeout' || status < 500) break;
      if (attempt === 0 && deadline - Date.now() > 1_200) {
        await new Promise((resolve) => setTimeout(resolve, 600));
      } else {
        break;
      }
    } catch (err) {
      lastError = {
        message: err instanceof Error ? err.message : 'public store RPC failed',
      };
      break;
    }
  }
  return {
    data: null,
    error: lastError ?? { code: 'timeout', message: 'public store RPC timed out' },
  };
}

/**
 * Slug availability without base-table SELECT (DB-01/L7):
 * get_store_slug_status RPC only — true = held by an
 * active/pending store, false = free, null = unknown (offline /
 * RPC absent; the server submit re-checks occupancy
 * authoritatively either way). No tenant_stores fallback read.
 */
export async function fetchStoreSlugTaken(
  slug: string,
): Promise<boolean | null> {
  const clean = slug.trim().toLowerCase();
  if (!isSupabaseConfigured || !clean) return null;
  try {
    const { data, error } = await restRpc('get_store_slug_status', {
      p_slug: clean,
    });
    if (!error && typeof data === 'string') return data === 'taken';
  } catch {
    // RPC absent / offline — unknown, server re-checks at submit.
  }
  return null;
}
