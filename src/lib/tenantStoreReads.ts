// Sketch Order — tenant_stores client reads (SEC-18 Wave 0/1,
// DB-01 Pass A 2026-12-16).
//
// DB-01: anon/authenticated have NO base-table SELECT on
// tenant_stores once Pass A SQL runs — the raw store_config held
// costPrice, hidden products, merchant promoCodes and private
// payment details, enumerable by anyone. Public reads go through:
//   get_public_store_by_slug(p_slug)  — sanitized RPC (allowlist
//     store_config: visible products only, no costPrice/sku/
//     variantStock, no promoCodes, enabled payment methods only)
//   public.public_tenant_stores       — same sanitizer, list reads
// Owner/admin reads keep public.owner_tenant_stores (full row,
// own stores / admin all). Every path keeps a pre-SQL fallback
// (view -> base public columns) so deploy order never breaks the
// storefront; the fallbacks simply stop being reachable once the
// Pass A revoke lands.

// Pass B bundle: PostgREST via fetch (restClient) instead of
// supabase-js — this module is on the storefront load path and must
// not drag the ~54KB-gz client library into every store visit.
import { hasRestSession, restRpc, restSelect } from './restClient';
import { isSupabaseConfigured } from './supabaseConfig';

/** Columns the sanitized public view/RPC expose. */
export const TENANT_STORE_PUBLIC_COLUMNS =
  'tenant_id,subdomain,brand_name,owner_name,plan_tier,status,template_id,' +
  'store_config,created_at,sales_total,orders_count,custom_domain,' +
  'vercel_status,payment_settings_json,shipping_rates_json,is_live,approved_at,updated_at';

/** Public columns + the owner/admin-only fields the mappers read. */
export const TENANT_STORE_OWNER_COLUMNS =
  `${TENANT_STORE_PUBLIC_COLUMNS},owner_email,owner_phone,rejection_reason,plan_id`;

// schema.sql-era subsets for the missing-column retry (pre-migration DB).
const TENANT_STORE_PUBLIC_CORE_COLUMNS =
  'tenant_id,subdomain,brand_name,owner_name,plan_tier,status,template_id,' +
  'store_config,created_at,sales_total,orders_count,custom_domain,vercel_status';
const TENANT_STORE_OWNER_CORE_COLUMNS =
  `${TENANT_STORE_PUBLIC_CORE_COLUMNS},owner_email,owner_phone`;

export interface TenantStoreQueryResult {
  // PostgREST rows (array, or a single row for .single()/.maybeSingle()).
  data: unknown;
  error: { code?: string; message?: string } | null;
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
 * Owner/admin read: owner_tenant_stores view first (the only place
 * owner_email is readable post-Wave-0), base table as the pre-SQL
 * fallback, sanitized public view last (anon storefront loads and
 * post-Pass-A base-revoke both land there with public columns).
 * `build` adds filters/order/limit and may end in
 * .single()/.maybeSingle() — it must be safe to run more than once.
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
  if (hasSession) {
    const fromView = await runSelect('owner_tenant_stores', columns, build);
    if (!fromView.error) return fromView;
    // Stale-view guard (2026-12-16 My Stores bug): owner_tenant_stores
    // was created with `select *` in Wave 0, so columns added later
    // (shipping_rates_json, owner_canonical_email) are NOT in the view
    // until it is recreated — every owner read then 42703s and falls
    // through to public rows without owner_email, so "متاجرك" renders
    // empty for the real owner. Retry the view with core columns
    // (owner_email included) before any base/public fallback.
    if (isMissingColumnError(fromView.error) && coreColumns !== columns) {
      const fromViewCore = await runSelect(
        'owner_tenant_stores',
        coreColumns,
        build,
      );
      if (!fromViewCore.error) return fromViewCore;
    }
  }
  const fromBase = await runSelect('tenant_stores', columns, build);
  if (!fromBase.error) return fromBase;
  if (isMissingColumnError(fromBase.error) && coreColumns !== columns) {
    const fromCore = await runSelect('tenant_stores', coreColumns, build);
    if (!fromCore.error) return fromCore;
  }
  // DB-01: base SELECT revoked (or anon) — sanitized public view.
  return queryPublicTenantStores(build);
}

/**
 * Public/storefront list read: sanitized public_tenant_stores view
 * first (DB-01), base public columns only as the pre-SQL fallback.
 */
export async function queryPublicTenantStores(
  build: QueryBuild,
): Promise<TenantStoreQueryResult> {
  const fromView = await runSelect(
    'public_tenant_stores',
    TENANT_STORE_PUBLIC_COLUMNS,
    build,
  );
  if (!fromView.error) return fromView;
  if (isMissingColumnError(fromView.error)) {
    const core = await runSelect(
      'public_tenant_stores',
      TENANT_STORE_PUBLIC_CORE_COLUMNS,
      build,
    );
    if (!core.error) return core;
  }
  const fromBase = await runSelect('tenant_stores', TENANT_STORE_PUBLIC_COLUMNS, build);
  if (!fromBase.error) return fromBase;
  if (isMissingColumnError(fromBase.error)) {
    return runSelect('tenant_stores', TENANT_STORE_PUBLIC_CORE_COLUMNS, build);
  }
  return fromBase;
}

/**
 * DB-01: one active store by slug through the sanitized
 * get_public_store_by_slug RPC. Pre-Pass-A (RPC absent) falls back
 * to the public view, then base public columns. data = row | null.
 */
export async function fetchPublicStoreBySlug(
  slug: string,
): Promise<TenantStoreQueryResult> {
  const clean = slug.trim().toLowerCase();
  if (!isSupabaseConfigured || !clean) {
    return { data: null, error: { code: 'unconfigured', message: 'Supabase not configured' } };
  }
  try {
    const { data, error } = await restRpc('get_public_store_by_slug', {
      p_slug: clean,
    });
    if (!error) return { data: data ?? null, error: null };
  } catch {
    // RPC absent pre-Pass-A — view/base fallbacks below.
  }
  return queryPublicTenantStores((q) => q.eq('subdomain', clean).maybeSingle());
}

/**
 * Slug availability without base-table SELECT (DB-01): true =
 * held by an active/pending store, false = free, null = unknown
 * (offline / pre-SQL fallback also failed; the server submit
 * re-checks occupancy authoritatively either way).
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
    // RPC absent pre-Pass-A — base fallback below.
  }
  try {
    const { data, error } = await restSelect('tenant_stores', 'subdomain,status')
      .eq('subdomain', clean)
      .maybeSingle();
    if (error) return null;
    const row = data as { status?: string } | null;
    return Boolean(
      row && ['active', 'pending'].includes(String(row.status ?? 'active')),
    );
  } catch {
    return null;
  }
}
