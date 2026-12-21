// Sketch Order — GET /api/health (M1 cloud-sync overhaul, 2026-12-13).
//
// One diagnostics report for the admin integrations bar: is the
// server Supabase env configured (service role, not anon-only), do
// the canonical tables exist, are the receipt buckets present AND
// private, and is an email provider configured. Every failure is
// reported with its EXACT PostgREST/Storage error code + message +
// hint + details in `exactErrors` — never a bare "unhealthy".
//
// KEY ROLE (FIX2, 2026-12-13): `keyRole` is the ACTUAL role inside
// SUPABASE_SERVICE_ROLE_KEY (sb_secret_ -> service_role,
// sb_publishable_ -> anon, legacy JWT -> payload.role), verified in
// _lib/supabase-admin.ts. A present-but-wrong-role key (the anon key
// pasted into the service variable) is RED: supabaseConfigured
// false, ok false, and `keyRoleWarningAr` carries the exact Arabic
// warning for the admin UI. Table probes use select('*').limit(1),
// NOT head:true — a HEAD response has no body, so PostgREST error
// code/message/hint/details were hidden behind a generic failure.
// The single probed row is discarded server-side and never appears
// in this report.
//
// Canonical tables (NO merchant_stores exists in this system):
//   website_orders, admin_orders, tenant_stores, admin_customers,
//   admin_settings, user_profiles (master-cloud-sync.sql).
// Receipt buckets: `receipts` + `order-receipts`, both PRIVATE — a
// public bucket is reported not-ready even though it exists.
//
// Response is always HTTP 200 for GET (the body carries the verdict,
// so the admin UI can render red/green without treating a degraded
// report as a transport failure); non-GET is 405. No secret values,
// no row counts, no customer data — env NAMES and error codes only.
// Cache-Control: no-store (a cached green light is a lie).
import { configuredProviders, type EmailProvider } from '../email.ts';
import { str, type ApiRequest, type ApiResponse } from '../server.ts';
import { adminSessionCookieValue } from '../admin-session.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { turnstileStatus, type TurnstileStatus } from '../turnstile.ts';
import {
  GATEWAY_PAYMENT_HOSTS,
  INSTAPAY_PAYMENT_HOSTS,
} from '../payment-url-guard.ts';
import {
  createSupabaseDiagnosticsClient,
  resolveSupabaseAdminEnv,
} from '../supabase-admin.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

export const HEALTH_TABLES = [
  'website_orders',
  'admin_orders',
  'tenant_stores',
  'admin_customers',
  'admin_settings',
  'user_profiles',
] as const;
export type HealthTable = (typeof HEALTH_TABLES)[number];

export const HEALTH_BUCKETS = ['receipts', 'order-receipts'] as const;
export type HealthBucket = (typeof HEALTH_BUCKETS)[number];

export interface HealthCheckResult {
  ready: boolean;
  /** Exact error code (PGRST205 / 42P01 / 42501 / http_…), or null. */
  code: string | null;
  /** Exact error message, or null when ready. */
  error: string | null;
  /** Exact PostgREST hint, or null when none / ready. */
  hint: string | null;
  /** Exact PostgREST details, or null when none / ready. */
  details: string | null;
}

export interface HealthBucketResult extends HealthCheckResult {
  exists: boolean;
  /** true = private (required), false = PUBLIC (not ready), null = unknown. */
  private: boolean | null;
}

export interface HealthExactError {
  /** 'env' | 'table:<name>' | 'bucket:<name>' | 'email' */
  scope: string;
  code: string;
  message: string;
  /** Exact PostgREST hint when the probe produced one. */
  hint: string | null;
  /** Exact PostgREST details when the probe produced them. */
  details: string | null;
}

export interface HealthReport {
  /** True only when every check below is green. */
  ok: boolean;
  checkedAt: string;
  /** URL present AND service-key variable holds a service_role key. */
  supabaseConfigured: boolean;
  /** Effective access is anon-only (RLS will deny admin work). */
  supabaseAnonOnly: boolean;
  /**
   * Actual role inside SUPABASE_SERVICE_ROLE_KEY: 'service_role' |
   * 'anon' | JWT payload role | 'unknown' | null (not set). Any
   * value other than 'service_role' means RED.
   */
  keyRole: string | null;
  /**
   * Exact Arabic warning when a key is present but its role is not
   * service_role; null when service_role or no key is set.
   */
  keyRoleWarningAr: string | null;
  /** Canonical env names still to set (names only, never values). */
  missingEnv: string[];
  warnings: string[];
  tablesReady: boolean;
  tables: Record<HealthTable, HealthCheckResult>;
  /** Both receipt buckets exist and are private. */
  bucketReady: boolean;
  buckets: Record<HealthBucket, HealthBucketResult>;
  emailConfigured: boolean;
  emailProviders: EmailProvider[];
  exactErrors: HealthExactError[];
  /** Module 1+2 admin security card (admin-only report): Turnstile
   *  configuration/mode + payment-link allowlist. Names/booleans
   *  only — never secret values. */
  security: {
    turnstile: TurnstileStatus;
    paymentAllowlist: {
      instapayHosts: string[];
      gatewayHosts: string[];
    };
  };
}

const notProbed = (message: string): HealthCheckResult => ({
  ready: false,
  code: 'not_probed',
  error: message,
  hint: null,
  details: null,
});

async function probeTable(
  client: SupabaseClient,
  table: HealthTable,
): Promise<HealthCheckResult> {
  try {
    // FIX2: select('*').limit(1), never head:true — a HEAD response
    // carries no body, so the exact PostgREST code/message/hint/
    // details were hidden. The one returned row is discarded here;
    // it is never logged or included in the health report.
    const { error } = await client.from(table).select('*').limit(1);
    if (!error) {
      return { ready: true, code: null, error: null, hint: null, details: null };
    }
    const message = str(error.message, 500) || 'Unknown PostgREST error';
    return {
      ready: false,
      code:
        str(error.code, 40) ||
        (/fetch failed|network/i.test(message) ? 'network_error' : 'unknown'),
      error: message,
      hint: str(error.hint, 500) || null,
      details: str(error.details, 500) || null,
    };
  } catch (err) {
    return {
      ready: false,
      code: 'network_error',
      error: err instanceof Error ? str(err.message, 300) : 'Network error probing table',
      hint: null,
      details: null,
    };
  }
}

async function probeBucket(
  client: SupabaseClient,
  bucket: HealthBucket,
): Promise<HealthBucketResult> {
  try {
    const { data, error } = await client.storage.getBucket(bucket);
    if (error || !data) {
      const statusCode = str(
        (error as { statusCode?: string | number } | null)?.statusCode,
        40,
      );
      const message = str(error?.message, 300) || `Bucket "${bucket}" not found`;
      const missing =
        statusCode === '404' || /bucket not found|not found/i.test(message);
      return {
        ready: false,
        exists: false,
        private: null,
        code: missing
          ? 'bucket_missing'
          : statusCode
            ? `http_${statusCode}`
            : /fetch failed|network/i.test(message)
              ? 'network_error'
              : 'bucket_error',
        error: message,
        hint: null,
        details: null,
      };
    }
    const isPrivate = data.public === false;
    return {
      ready: isPrivate,
      exists: true,
      private: isPrivate,
      code: isPrivate ? null : 'bucket_public',
      error: isPrivate
        ? null
        : `Bucket "${bucket}" is PUBLIC — receipts must stay private; run supabase/master-cloud-sync.sql to enforce public=false.`,
      hint: null,
      details: null,
    };
  } catch (err) {
    return {
      ready: false,
      exists: false,
      private: null,
      code: 'network_error',
      error: err instanceof Error ? str(err.message, 300) : 'Network error probing bucket',
      hint: null,
      details: null,
    };
  }
}

export async function buildHealthReport(): Promise<HealthReport> {
  const envStatus = resolveSupabaseAdminEnv();
  const { client, usingServiceRole } = createSupabaseDiagnosticsClient();
  const exactErrors: HealthExactError[] = [];

  if (envStatus.keyRoleWarningAr) {
    // FIX2: a key IS set but its actual role is not service_role
    // (classically the anon key). RED with the exact Arabic
    // warning verbatim as the message; keyRole rides on the
    // report itself.
    exactErrors.push({
      scope: 'env',
      code: 'service_role_key_wrong_role',
      message: envStatus.keyRoleWarningAr,
      hint: `keyRole=${envStatus.keyRole ?? 'unknown'} (expected service_role)`,
      details: null,
    });
  } else if (!envStatus.configured) {
    exactErrors.push({
      scope: 'env',
      code: envStatus.anonOnly ? 'anon_only_env' : 'env_not_configured',
      message:
        `Missing server env: ${envStatus.missing.join(', ') || 'SUPABASE_SERVICE_ROLE_KEY'}` +
        (envStatus.anonOnly
          ? ' (anon key present — RLS will deny admin tables and private receipts)'
          : ''),
      hint: null,
      details: null,
    });
  }

  const tables = {} as Record<HealthTable, HealthCheckResult>;
  const buckets = {} as Record<HealthBucket, HealthBucketResult>;

  if (!client) {
    const message =
      'No Supabase client could be built (URL and/or keys missing) — tables and buckets were not probed.';
    for (const table of HEALTH_TABLES) tables[table] = notProbed(message);
    for (const bucket of HEALTH_BUCKETS) {
      buckets[bucket] = { ...notProbed(message), exists: false, private: null };
    }
  } else {
    const [tableResults, bucketResults] = await Promise.all([
      Promise.all(HEALTH_TABLES.map((table) => probeTable(client, table))),
      Promise.all(HEALTH_BUCKETS.map((bucket) => probeBucket(client, bucket))),
    ]);
    HEALTH_TABLES.forEach((table, i) => {
      tables[table] = tableResults[i] ?? notProbed('probe missing');
    });
    HEALTH_BUCKETS.forEach((bucket, i) => {
      buckets[bucket] = bucketResults[i] ?? { ...notProbed('probe missing'), exists: false, private: null };
    });
    if (!usingServiceRole) {
      // Anon probes can prove a table is missing, but a permission
      // error under anon does not prove absence — say so exactly.
      exactErrors.push({
        scope: 'env',
        code: 'probed_with_anon_key',
        message:
          'Tables/buckets were probed with the ANON key (no service-role key): ' +
          'permission errors below may mean "exists but RLS-denied", not "missing".',
        hint: null,
        details: null,
      });
    }
  }

  for (const table of HEALTH_TABLES) {
    const result = tables[table];
    if (!result.ready) {
      exactErrors.push({
        scope: `table:${table}`,
        code: result.code ?? 'unknown',
        message: result.error ?? `Table ${table} is not ready`,
        hint: result.hint,
        details: result.details,
      });
    }
  }
  for (const bucket of HEALTH_BUCKETS) {
    const result = buckets[bucket];
    if (!result.ready) {
      exactErrors.push({
        scope: `bucket:${bucket}`,
        code: result.code ?? 'unknown',
        message: result.error ?? `Bucket ${bucket} is not ready`,
        hint: result.hint,
        details: result.details,
      });
    }
  }

  const emailProviders = configuredProviders();
  const emailConfigured = emailProviders.length > 0;
  if (!emailConfigured) {
    exactErrors.push({
      scope: 'email',
      code: 'email_not_configured',
      message:
        'No email provider configured: set RESEND_API_KEY (preferred) or EmailJS keys in Vercel server env.',
      hint: null,
      details: null,
    });
  }

  const tablesReady = HEALTH_TABLES.every((table) => tables[table].ready);
  const bucketReady = HEALTH_BUCKETS.every((bucket) => buckets[bucket].ready);

  return {
    ok: envStatus.configured && tablesReady && bucketReady && emailConfigured,
    checkedAt: new Date().toISOString(),
    supabaseConfigured: envStatus.configured,
    supabaseAnonOnly: envStatus.anonOnly,
    keyRole: envStatus.keyRole,
    keyRoleWarningAr: envStatus.keyRoleWarningAr,
    missingEnv: envStatus.missing,
    warnings: envStatus.warnings,
    tablesReady,
    tables,
    bucketReady,
    buckets,
    emailConfigured,
    emailProviders,
    exactErrors,
    security: {
      turnstile: turnstileStatus(),
      paymentAllowlist: {
        instapayHosts: [...INSTAPAY_PAYMENT_HOSTS],
        gatewayHosts: [...GATEWAY_PAYMENT_HOSTS],
      },
    },
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
    res.status(405).json({ ok: false, status: 'method_not_allowed' });
    return;
  }
  // WAVE 3 (SEC12): unauthenticated callers get ONLY { ok, status }.
  // The full diagnostics report (tables/buckets/env names/errors)
  // is platform-admin only.
  // Task C (fast unauth): unauthenticated callers also no longer pay
  // for — or trigger — the full probe suite (6 table probes + 2
  // bucket probes against Supabase on every anonymous hit). Their
  // `ok` is a cheap, network-free config-liveness check (service-role
  // env present with the right key role + an email provider
  // configured); the honest deep verdict is the admin report below.
  // Requests carrying no credentials at all skip even the auth check.
  const fastUnauth = () => {
    const ok =
      resolveSupabaseAdminEnv().configured && configuredProviders().length > 0;
    res.status(200).json({ ok, status: ok ? 'ok' : 'degraded' });
  };
  // Stage 1 M5: admin detail rides the HttpOnly session cookie
  // ONLY. Authorization / x-admin-session headers are not admin
  // proofs and do not even trigger the credentialed path.
  const hasCredentials = Boolean(adminSessionCookieValue(req));
  if (!hasCredentials) {
    // No credentials: answer immediately. No auth check, no probes,
    // and no durable rate-limit write either (that is itself a DB
    // round-trip per hit, and this response touches nothing).
    fastUnauth();
    return;
  }
  // Cookie-carrying requests keep the rate limit: verifying the
  // session costs a session_version read, so guessing stays
  // throttled.
  if (!(await enforceRateLimit(req, res, { bucket: 'health', limit: 60, windowSec: 60 }))) {
    return;
  }
  const isAdmin = (await verifyAdminRequest(req).catch(() => null))?.ok === true;
  if (!isAdmin) {
    fastUnauth();
    return;
  }
  try {
    const report = await buildHealthReport();
    res.status(200).json(report);
  } catch (err) {
    // A diagnostics endpoint must still answer with exact errors.
    res.status(200).json({
      ok: false,
      checkedAt: new Date().toISOString(),
      supabaseConfigured: false,
      supabaseAnonOnly: false,
      keyRole: null,
      keyRoleWarningAr: null,
      missingEnv: [],
      warnings: [],
      tablesReady: false,
      tables: {},
      bucketReady: false,
      buckets: {},
      emailConfigured: false,
      emailProviders: [],
      security: {
        turnstile: turnstileStatus(),
        paymentAllowlist: {
          instapayHosts: [...INSTAPAY_PAYMENT_HOSTS],
          gatewayHosts: [...GATEWAY_PAYMENT_HOSTS],
        },
      },
      exactErrors: [
        {
          scope: 'health',
          code: 'health_check_failed',
          message: err instanceof Error ? str(err.message, 300) : 'Health check failed',
          hint: null,
          details: null,
        },
      ],
    });
  }
}
