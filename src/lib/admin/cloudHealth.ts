// Sketch Order — cloud diagnostics client (M1, 2026-12-13).
//
// Mirrors the GET /api/health contract (api/health.ts) for the admin
// integrations diagnostics bar, and carries the verbatim
// supabase/master-cloud-sync.sql via a Vite ?raw import so the
// copy-SQL button can never drift from the file that is the source
// of truth (same pattern as schemaHealth.ts / ADMIN_SCHEMA_SQL).
// Admin-only module: do not import from public pages — it bundles
// the SQL text.
import masterCloudSyncSql from '../../../supabase/master-cloud-sync.sql?raw';

export const MASTER_CLOUD_SYNC_SQL: string = masterCloudSyncSql;

export const MASTER_CLOUD_SYNC_INSTRUCTIONS_AR =
  'افتح Supabase Dashboard ← SQL Editor ← New query، الصق كود SQL كامل واضغط Run. ' +
  'الكود آمن للتكرار (idempotent) ومش هيأثر على أي طلبات أو متاجر موجودة، ' +
  'وبيخلي باكتات الإيصالات private دايماً. بعدها ارجع هنا واضغط إعادة الفحص.';

export interface CloudHealthCheck {
  ready: boolean;
  code: string | null;
  error: string | null;
}

export interface CloudHealthBucket extends CloudHealthCheck {
  exists: boolean;
  private: boolean | null;
}

export interface CloudHealthExactError {
  scope: string;
  code: string;
  message: string;
}

/** Exact shape of GET /api/health (api/health.ts HealthReport). */
export interface CloudHealthReport {
  ok: boolean;
  checkedAt: string;
  supabaseConfigured: boolean;
  supabaseAnonOnly: boolean;
  missingEnv: string[];
  warnings: string[];
  tablesReady: boolean;
  tables: Record<string, CloudHealthCheck>;
  bucketReady: boolean;
  buckets: Record<string, CloudHealthBucket>;
  emailConfigured: boolean;
  emailProviders: string[];
  exactErrors: CloudHealthExactError[];
}

/** Canonical table order for the diagnostics chips (no merchant_stores). */
export const CLOUD_HEALTH_TABLES = [
  'website_orders',
  'admin_orders',
  'tenant_stores',
  'admin_customers',
  'admin_settings',
  'user_profiles',
] as const;

export const CLOUD_HEALTH_BUCKETS = ['receipts', 'order-receipts'] as const;

/**
 * Fetch the diagnostics report. Never throws: a missing /api route
 * (local Vite dev) or a non-JSON answer comes back as `null` so the
 * bar can render its red "unavailable" state with the copy-SQL
 * button still usable.
 */
export async function fetchCloudHealth(): Promise<CloudHealthReport | null> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    const data = (await res.json().catch(() => null)) as CloudHealthReport | null;
    if (!data || typeof data !== 'object' || !('tables' in data)) return null;
    return data;
  } catch {
    return null;
  }
}
