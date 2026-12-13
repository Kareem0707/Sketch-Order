// Sketch Order — GET /api/health (M1 cloud-sync overhaul, 2026-12-13).
//
// One diagnostics report for the admin integrations bar: is the
// server Supabase env configured (service role, not anon-only), do
// the canonical tables exist, are the receipt buckets present AND
// private, and is an email provider configured. Every failure is
// reported with its EXACT PostgREST/Storage error code + message in
// `exactErrors` — never a bare "unhealthy".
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
import { configuredProviders, type EmailProvider } from './_lib/email.ts';
import { str, type ApiRequest, type ApiResponse } from './_lib/server.ts';
import {
  createSupabaseDiagnosticsClient,
  resolveSupabaseAdminEnv,
} from './_lib/supabase-admin.ts';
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
}

export interface HealthReport {
  /** True only when every check below is green. */
  ok: boolean;
  checkedAt: string;
  /** URL + service-role key present server-side. */
  supabaseConfigured: boolean;
  /** URL + anon key but no service-role key (RLS will deny admin work). */
  supabaseAnonOnly: boolean;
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
}

const notProbed = (message: string): HealthCheckResult => ({
  ready: false,
  code: 'not_probed',
  error: message,
});

async function probeTable(
  client: SupabaseClient,
  table: HealthTable,
): Promise<HealthCheckResult> {
  try {
    // HEAD count: existence + RLS readability, no rows transferred.
    const { error } = await client
      .from(table)
      .select('*', { count: 'exact', head: true });
    if (!error) return { ready: true, code: null, error: null };
    const message = str(error.message, 300) || 'Unknown PostgREST error';
    return {
      ready: false,
      code:
        str(error.code, 40) ||
        (/fetch failed|network/i.test(message) ? 'network_error' : 'unknown'),
      error: message,
    };
  } catch (err) {
    return {
      ready: false,
      code: 'network_error',
      error: err instanceof Error ? str(err.message, 300) : 'Network error probing table',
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
    };
  } catch (err) {
    return {
      ready: false,
      exists: false,
      private: null,
      code: 'network_error',
      error: err instanceof Error ? str(err.message, 300) : 'Network error probing bucket',
    };
  }
}

export async function buildHealthReport(): Promise<HealthReport> {
  const envStatus = resolveSupabaseAdminEnv();
  const { client, usingServiceRole } = createSupabaseDiagnosticsClient();
  const exactErrors: HealthExactError[] = [];

  if (!envStatus.configured) {
    exactErrors.push({
      scope: 'env',
      code: envStatus.anonOnly ? 'anon_only_env' : 'env_not_configured',
      message:
        `Missing server env: ${envStatus.missing.join(', ') || 'SUPABASE_SERVICE_ROLE_KEY'}` +
        (envStatus.anonOnly
          ? ' (anon key present — RLS will deny admin tables and private receipts)'
          : ''),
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
      tables[table] = tableResults[i];
    });
    HEALTH_BUCKETS.forEach((bucket, i) => {
      buckets[bucket] = bucketResults[i];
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
    });
  }

  const tablesReady = HEALTH_TABLES.every((table) => tables[table].ready);
  const bucketReady = HEALTH_BUCKETS.every((bucket) => buckets[bucket].ready);

  return {
    ok: envStatus.configured && tablesReady && bucketReady && emailConfigured,
    checkedAt: new Date().toISOString(),
    supabaseConfigured: envStatus.configured,
    supabaseAnonOnly: envStatus.anonOnly,
    missingEnv: envStatus.missing,
    warnings: envStatus.warnings,
    tablesReady,
    tables,
    bucketReady,
    buckets,
    emailConfigured,
    emailProviders,
    exactErrors,
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed — use GET /api/health' });
    return;
  }
  try {
    res.status(200).json(await buildHealthReport());
  } catch (err) {
    // A diagnostics endpoint must still answer with exact errors.
    res.status(200).json({
      ok: false,
      checkedAt: new Date().toISOString(),
      supabaseConfigured: false,
      supabaseAnonOnly: false,
      missingEnv: [],
      warnings: [],
      tablesReady: false,
      tables: {},
      bucketReady: false,
      buckets: {},
      emailConfigured: false,
      emailProviders: [],
      exactErrors: [
        {
          scope: 'health',
          code: 'health_check_failed',
          message: err instanceof Error ? str(err.message, 300) : 'Health check failed',
        },
      ],
    });
  }
}
