// Sketch Order — tenant_stores client reads (SEC-18, Wave 0/1).
//
// Wave 0 (supabase/wave0-security-lockdown.sql section 4) revokes
// table-level SELECT on tenant_stores for anon/authenticated and
// grants only the public columns below; owner_email/owner_phone and
// the other privileged columns are readable solely through
// public.owner_tenant_stores (full row, filtered to the caller's own
// stores; platform admin sees all). Before that SQL runs the view
// does not exist, so every owner read here is view-first with a
// fallback to the base table with explicit columns — the same code
// works pre- and post-SQL, in either apply order.
//
//   queryOwnerTenantStores  — reads that need owner_email/owner_phone
//                             (portal gate, admin list, referral
//                             status, cloud sync, backups).
//   queryPublicTenantStores — storefront/public reads; explicit
//                             public columns on the base table work
//                             both pre- and post-SQL (anon keeps the
//                             public-column grant + active-only RLS).
//
// A missing-column error (a column the live DB does not have yet,
// e.g. plan_id before Wave 0) retries once with the core column set
// that has existed since schema.sql, so a not-yet-migrated DB never
// turns a store list into an empty one.

import { supabase } from './supabase';

/** Columns anon/authenticated may SELECT on tenant_stores post-Wave-0. */
export const TENANT_STORE_PUBLIC_COLUMNS =
  'tenant_id,subdomain,brand_name,owner_name,plan_tier,status,template_id,' +
  'store_config,created_at,sales_total,orders_count,custom_domain,' +
  'vercel_status,payment_settings_json,shipping_rates_json,is_live,approved_at,updated_at';

/** Public columns + the owner/admin-only fields the mappers read. */
export const TENANT_STORE_OWNER_COLUMNS =
  `${TENANT_STORE_PUBLIC_COLUMNS},owner_email,owner_phone,rejection_reason,plan_id`;

// schema.sql-era subsets for the missing-column retry (no
// payment_settings_json / is_live / approved_at / updated_at /
// rejection_reason / plan_id — those arrived in later SQL files).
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

type QueryBuild = (query: any) => any;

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
  if (!supabase) {
    return { data: null, error: { code: 'unconfigured', message: 'Supabase not configured' } };
  }
  try {
    const { data, error } = await build(supabase.from(source).select(columns));
    return { data: data ?? null, error: error ?? null };
  } catch (err) {
    return {
      data: null,
      error: { message: err instanceof Error ? err.message : 'tenant_stores read failed' },
    };
  }
}

/**
 * Owner/admin read: owner_tenant_stores view first (post-Wave-0 the
 * only place owner_email is readable), base table with explicit
 * columns as the pre-SQL fallback. `build` adds filters/order/limit
 * and may end in .single()/.maybeSingle() — it must be safe to run
 * more than once (a fresh query is built per attempt).
 */
export async function queryOwnerTenantStores(
  build: QueryBuild,
  opts?: { columns?: string; coreColumns?: string },
): Promise<TenantStoreQueryResult> {
  const columns = opts?.columns ?? TENANT_STORE_OWNER_COLUMNS;
  const coreColumns = opts?.coreColumns ?? TENANT_STORE_OWNER_CORE_COLUMNS;
  // The view is authenticated-only; anon has no grant on it, so a
  // session-less caller goes straight to the base table instead of
  // eating a guaranteed 403 on every storefront load.
  let hasSession = false;
  try {
    const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
    hasSession = !!data.session;
  } catch {
    hasSession = false;
  }
  if (hasSession) {
    const fromView = await runSelect('owner_tenant_stores', columns, build);
    if (!fromView.error) return fromView;
  }
  const fromBase = await runSelect('tenant_stores', columns, build);
  if (!fromBase.error) return fromBase;
  if (isMissingColumnError(fromBase.error) && coreColumns !== columns) {
    const fromCore = await runSelect('tenant_stores', coreColumns, build);
    if (!fromCore.error) return fromCore;
    return fromCore;
  }
  return fromBase;
}

/** Public/storefront read: explicit public columns on the base table. */
export async function queryPublicTenantStores(
  build: QueryBuild,
): Promise<TenantStoreQueryResult> {
  const result = await runSelect('tenant_stores', TENANT_STORE_PUBLIC_COLUMNS, build);
  if (!result.error) return result;
  if (isMissingColumnError(result.error)) {
    return runSelect('tenant_stores', TENANT_STORE_PUBLIC_CORE_COLUMNS, build);
  }
  return result;
}
