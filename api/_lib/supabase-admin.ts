// Sketch Order — server-side Supabase admin client (M1 cloud-sync
// overhaul, 2026-12-13).
//
// Canonical tables (there is NO merchant_stores table and NO public
// bucket anywhere in this system):
//   website_orders / admin_orders / tenant_stores / admin_customers /
//   admin_settings (+ user_profiles, added by
//   supabase/master-cloud-sync.sql) and the PRIVATE `receipts` /
//   `order-receipts` storage buckets.
//
// Env resolution reuses the accepted-name lists from server.ts so the
// naming conventions can never drift between the REST helpers and
// this client:
//   URL:         SUPABASE_URL | NEXT_PUBLIC_SUPABASE_URL |
//                VITE_SUPABASE_URL
//   service key: SUPABASE_SERVICE_ROLE_KEY | SUPABASE_SERVICE_KEY |
//                SERVICE_ROLE_KEY | SUPABASE_SECRET_KEY
//   anon key:    SUPABASE_ANON_KEY | NEXT_PUBLIC_SUPABASE_ANON_KEY |
//                VITE_SUPABASE_ANON_KEY
//
// ANON-ONLY WARNING: a URL + anon key without a service-role key is
// NOT a configured server. RLS will deny the admin tables, receipt
// downloads and every service-only write, so resolveSupabaseAdminEnv
// flags `anonOnly: true`, lists SUPABASE_SERVICE_ROLE_KEY in
// `missing`, and logs a one-line warning (env NAMES only — a key
// value is never logged or returned to a client).
//
// FRESH CLIENT: every call builds a brand-new client with session
// persistence / auto-refresh / URL detection off. Serverless
// instances are reused across requests; a cached client could carry
// one caller's auth state into the next caller's request.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  SUPABASE_ANON_KEY_ENV_NAMES,
  SUPABASE_SERVICE_KEY_ENV_NAMES,
  SUPABASE_URL_ENV_NAMES,
  env,
} from './server.ts';

export interface SupabaseAdminEnv {
  /** Project URL ('' when unset). Safe to expose; keys are not. */
  url: string;
  /** True only when URL + service-role key are both present. */
  configured: boolean;
  /** URL + anon key present but NO service-role key. */
  anonOnly: boolean;
  hasServiceRoleKey: boolean;
  hasAnonKey: boolean;
  /** Canonical env names still to set in Vercel (names, never values). */
  missing: string[];
  /** Human-readable warnings (names only, safe for /api/health). */
  warnings: string[];
  /** Which accepted env name supplied each piece (names only). */
  sources: { url: string | null; serviceRoleKey: string | null; anonKey: string | null };
}

interface ResolvedPiece {
  value: string;
  source: string | null;
}

function firstEnv(names: readonly string[]): ResolvedPiece {
  const e = env();
  for (const name of names) {
    const value = (e[name] ?? '').trim();
    if (value) return { value, source: name };
  }
  return { value: '', source: null };
}

let anonOnlyWarned = false;

/**
 * Resolve the server Supabase env. Returns metadata only — the key
 * values themselves stay inside this module (use
 * createSupabaseAdminClient / createSupabaseAnonClient to get a
 * client; never hand a key to a response body).
 */
export function resolveSupabaseAdminEnv(): SupabaseAdminEnv {
  const urlPiece = firstEnv(SUPABASE_URL_ENV_NAMES);
  const servicePiece = firstEnv(SUPABASE_SERVICE_KEY_ENV_NAMES);
  const anonPiece = firstEnv(SUPABASE_ANON_KEY_ENV_NAMES);
  const url = urlPiece.value.replace(/\/+$/, '');
  const hasServiceRoleKey = Boolean(servicePiece.value);
  const hasAnonKey = Boolean(anonPiece.value);
  const anonOnly = Boolean(url) && hasAnonKey && !hasServiceRoleKey;

  const missing: string[] = [];
  if (!url) missing.push('SUPABASE_URL');
  if (!hasServiceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');

  const warnings: string[] = [];
  if (anonOnly) {
    warnings.push(
      'Supabase server env is ANON-ONLY: SUPABASE_SERVICE_ROLE_KEY is missing, ' +
        'so RLS will deny admin tables, private receipt downloads and service writes. ' +
        'Set SUPABASE_SERVICE_ROLE_KEY in Vercel (server env, never VITE_-prefixed).',
    );
    if (!anonOnlyWarned) {
      anonOnlyWarned = true;
      console.warn(`[supabase-admin] ${warnings[0]}`);
    }
  } else if (!url) {
    warnings.push(
      `Supabase URL is missing (accepted names: ${SUPABASE_URL_ENV_NAMES.join(' / ')}).`,
    );
  } else if (!hasServiceRoleKey) {
    warnings.push(
      'SUPABASE_SERVICE_ROLE_KEY is missing (accepted names: ' +
        `${SUPABASE_SERVICE_KEY_ENV_NAMES.join(' / ')}); server writes will fail closed.`,
    );
  }

  return {
    url,
    configured: Boolean(url) && hasServiceRoleKey,
    anonOnly,
    hasServiceRoleKey,
    hasAnonKey,
    missing,
    warnings,
    sources: {
      url: urlPiece.source,
      serviceRoleKey: servicePiece.source,
      anonKey: anonPiece.source,
    },
  };
}

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

/**
 * Fresh service-role client (bypasses RLS — server only), or null
 * when the URL / service key is absent. Never falls back to the anon
 * key: an anon client wearing an "admin" name would silently fail
 * RLS checks and look like missing tables.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const url = firstEnv(SUPABASE_URL_ENV_NAMES).value.replace(/\/+$/, '');
  const serviceKey = firstEnv(SUPABASE_SERVICE_KEY_ENV_NAMES).value;
  if (!url || !serviceKey) {
    // Surface the anon-only / missing-env warning exactly once.
    resolveSupabaseAdminEnv();
    return null;
  }
  return createClient(url, serviceKey, CLIENT_OPTIONS);
}

/**
 * Fresh anon client, or null. Only for best-effort diagnostics
 * (e.g. /api/health probing whether a table exists at all) and JWT
 * verification — never for admin reads/writes.
 */
export function createSupabaseAnonClient(): SupabaseClient | null {
  const url = firstEnv(SUPABASE_URL_ENV_NAMES).value.replace(/\/+$/, '');
  const anonKey = firstEnv(SUPABASE_ANON_KEY_ENV_NAMES).value;
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, CLIENT_OPTIONS);
}

/**
 * Best available client for read-only diagnostics: service-role when
 * configured, else anon (flagged via resolveSupabaseAdminEnv), else
 * null. Callers must not treat an anon result as proof of readiness
 * for RLS-protected tables.
 */
export function createSupabaseDiagnosticsClient(): {
  client: SupabaseClient | null;
  usingServiceRole: boolean;
} {
  const admin = createSupabaseAdminClient();
  if (admin) return { client: admin, usingServiceRole: true };
  return { client: createSupabaseAnonClient(), usingServiceRole: false };
}
