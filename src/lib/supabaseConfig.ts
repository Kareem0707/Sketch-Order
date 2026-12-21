// Supabase project config WITHOUT the supabase-js client (Pass B
// bundle): importing isSupabaseConfigured / the REST coordinates
// must not pull @supabase/supabase-js (~54KB gz)
// into a route. src/lib/supabase.ts builds the real client from
// these values and re-exports them, so existing imports keep working;
// light surfaces (storefront, tenantStoreReads REST path) import
// THIS module directly.

// Optional-chained: non-Vite bundles (the uniqueness auditor) have no
// import.meta.env — treat as unconfigured instead of crashing.
export const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL as
  | string
  | undefined;
export const SUPABASE_ANON_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY as
  | string
  | undefined;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

// M2: platform WhatsApp/payment numbers are server-env only
// (GET /api/platform/payment-settings) — never in the bundle.
