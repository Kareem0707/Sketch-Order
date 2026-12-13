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
// KEY-ROLE VERIFICATION (FIX2, 2026-12-13): presence of a value in
// SUPABASE_SERVICE_ROLE_KEY proves nothing — the classic Vercel
// mistake is pasting the ANON key into it, which used to report
// "configured" while every admin read/write was RLS-denied. The
// ACTUAL role inside the value is therefore verified:
//   sb_secret_…      -> service_role (new Supabase secret key)
//   sb_publishable_… -> anon         (new Supabase publishable key)
//   eyJ… (JWT)       -> payload.role (legacy anon/service_role JWTs)
// Anything else present-but-unrecognized is 'unknown'. Only
// keyRole === 'service_role' counts as configured, and
// createSupabaseAdminClient fails closed (null) for any other role
// instead of silently building an anon client named "admin". The
// role NAME is safe to expose (/api/health `keyRole`); the key
// value itself never leaves this module.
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

/**
 * Exact Arabic warning shown (admin diagnostics UI + /api/health)
 * when SUPABASE_SERVICE_ROLE_KEY holds a key whose actual role is
 * not service_role — in practice the anon/publishable key pasted
 * into the wrong Vercel variable. Wording is fixed; do not rephrase.
 */
export const SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR =
  'تنبيه هام: المتغير SUPABASE_SERVICE_ROLE_KEY في Vercel يحتوي على مفتاح anon العادي وليس مفتاح service_role السري — انسخ مفتاح service_role من Supabase Settings -> API.';

function decodeBase64Url(segment: string): string {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * Actual role carried by a Supabase API key value, without ever
 * exposing the value: 'service_role' | 'anon' | the JWT payload
 * role verbatim (e.g. 'authenticated') | 'unknown' when a value is
 * present but unrecognized/malformed | null when no value at all.
 * Pure + exported for the keyRole fixture (fake keys only).
 */
export function detectSupabaseKeyRole(
  key: string | null | undefined,
): string | null {
  const value = (key ?? '').trim();
  if (!value) return null;
  if (value.startsWith('sb_secret_')) return 'service_role';
  if (value.startsWith('sb_publishable_')) return 'anon';
  if (value.startsWith('eyJ')) {
    const payloadSegment = value.split('.')[1];
    if (payloadSegment) {
      try {
        const payload = JSON.parse(decodeBase64Url(payloadSegment)) as {
          role?: unknown;
        };
        if (typeof payload.role === 'string' && payload.role.trim()) {
          return payload.role.trim();
        }
      } catch {
        // Malformed JWT payload — fall through to 'unknown'.
      }
    }
  }
  return 'unknown';
}

export interface SupabaseAdminEnv {
  /** Project URL ('' when unset). Safe to expose; keys are not. */
  url: string;
  /**
   * True only when URL is present AND the service-key variable
   * holds a key whose ACTUAL role is service_role (see keyRole).
   */
  configured: boolean;
  /**
   * Effective server access is anon-only: no valid service_role
   * key, and either an anon key is present or the service-key
   * variable itself holds an anon-role key.
   */
  anonOnly: boolean;
  /** A value is present in a service-key variable (any role). */
  hasServiceRoleKey: boolean;
  hasAnonKey: boolean;
  /**
   * Actual role inside the service-key variable: 'service_role' |
   * 'anon' | JWT payload role | 'unknown' | null (no value set).
   * Role name only — safe for /api/health.
   */
  keyRole: string | null;
  /**
   * SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR when a key is present
   * but its role is not service_role; null otherwise (a missing
   * key is reported via `missing`, not this warning).
   */
  keyRoleWarningAr: string | null;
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
  // FIX2: verify the role INSIDE the service-key value, not just
  // its presence — an anon key pasted into SUPABASE_SERVICE_ROLE_KEY
  // is not a configured server.
  const keyRole = detectSupabaseKeyRole(servicePiece.value);
  const hasValidServiceRoleKey = keyRole === 'service_role';
  const wrongRoleKey = hasServiceRoleKey && !hasValidServiceRoleKey;
  const keyRoleWarningAr = wrongRoleKey
    ? SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR
    : null;
  const anonOnly =
    Boolean(url) &&
    !hasValidServiceRoleKey &&
    (hasAnonKey || keyRole === 'anon');

  const missing: string[] = [];
  if (!url) missing.push('SUPABASE_URL');
  // A wrong-role value still needs the canonical variable set
  // correctly in Vercel, so it stays listed until keyRole is
  // service_role.
  if (!hasValidServiceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');

  const warnings: string[] = [];
  if (wrongRoleKey) {
    warnings.push(
      `${SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR} ` +
        `(keyRole=${keyRole ?? 'unknown'} in ${servicePiece.source ?? 'SUPABASE_SERVICE_ROLE_KEY'}; ` +
        'RLS will deny admin tables, private receipt downloads and service writes.)',
    );
    if (!anonOnlyWarned) {
      anonOnlyWarned = true;
      console.warn(`[supabase-admin] ${warnings[0]}`);
    }
  } else if (anonOnly) {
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
    configured: Boolean(url) && hasValidServiceRoleKey,
    anonOnly,
    hasServiceRoleKey,
    hasAnonKey,
    keyRole,
    keyRoleWarningAr,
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
 * when the URL is absent or the service-key variable does not hold
 * an actual service_role key (missing, anon-role, or unrecognized —
 * FIX2). Never falls back to the anon key: an anon client wearing
 * an "admin" name would silently fail RLS checks and look like
 * missing tables.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const url = firstEnv(SUPABASE_URL_ENV_NAMES).value.replace(/\/+$/, '');
  const serviceKey = firstEnv(SUPABASE_SERVICE_KEY_ENV_NAMES).value;
  if (!url || detectSupabaseKeyRole(serviceKey) !== 'service_role') {
    // Surface the anon-only / wrong-role / missing-env warning once.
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
 * null. When the service-key variable itself holds an anon-role key
 * (the FIX2 paste mistake) and no anon variable is set, that key is
 * used AS ANON for probing only — still flagged
 * usingServiceRole: false, never treated as admin access. Callers
 * must not treat an anon result as proof of readiness for
 * RLS-protected tables.
 */
export function createSupabaseDiagnosticsClient(): {
  client: SupabaseClient | null;
  usingServiceRole: boolean;
} {
  const admin = createSupabaseAdminClient();
  if (admin) return { client: admin, usingServiceRole: true };
  const anon = createSupabaseAnonClient();
  if (anon) return { client: anon, usingServiceRole: false };
  const url = firstEnv(SUPABASE_URL_ENV_NAMES).value.replace(/\/+$/, '');
  const serviceKey = firstEnv(SUPABASE_SERVICE_KEY_ENV_NAMES).value;
  if (url && detectSupabaseKeyRole(serviceKey) === 'anon') {
    return { client: createClient(url, serviceKey, CLIENT_OPTIONS), usingServiceRole: false };
  }
  return { client: null, usingServiceRole: false };
}
