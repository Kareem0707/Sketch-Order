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
import { ADMIN_SESSION_STORAGE_KEY } from '../../../config/admin-auth';
import { supabase } from '../supabase';

export const MASTER_CLOUD_SYNC_SQL: string = masterCloudSyncSql;

export const MASTER_CLOUD_SYNC_INSTRUCTIONS_AR =
  'افتح Supabase Dashboard ← SQL Editor ← New query، الصق كود SQL كامل واضغط Run. ' +
  'الكود آمن للتكرار (idempotent) ومش هيأثر على أي طلبات أو متاجر موجودة، ' +
  'وبيخلي باكتات الإيصالات private دايماً. بعدها ارجع هنا واضغط إعادة الفحص.';

/**
 * Exact Arabic warning for a wrong-role SUPABASE_SERVICE_ROLE_KEY
 * (FIX2). The server sends it as `keyRoleWarningAr`; this copy is
 * only a fallback for an older deployed /api/health that reports
 * keyRole without the warning. Keep verbatim in sync with
 * SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR in
 * api/_lib/supabase-admin.ts.
 */
export const SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR =
  'تنبيه هام: المتغير SUPABASE_SERVICE_ROLE_KEY في Vercel يحتوي على مفتاح anon العادي وليس مفتاح service_role السري — انسخ مفتاح service_role من Supabase Settings -> API.';

export interface CloudHealthCheck {
  ready: boolean;
  code: string | null;
  error: string | null;
  /** Exact PostgREST hint (FIX2 select-limit probe), when present. */
  hint?: string | null;
  /** Exact PostgREST details (FIX2 select-limit probe), when present. */
  details?: string | null;
}

export interface CloudHealthBucket extends CloudHealthCheck {
  exists: boolean;
  private: boolean | null;
}

export interface CloudHealthExactError {
  scope: string;
  code: string;
  message: string;
  hint?: string | null;
  details?: string | null;
}

/** Exact shape of GET /api/health (api/health.ts HealthReport). */
export interface CloudHealthReport {
  ok: boolean;
  checkedAt: string;
  supabaseConfigured: boolean;
  supabaseAnonOnly: boolean;
  /**
   * Actual role inside SUPABASE_SERVICE_ROLE_KEY (FIX2):
   * 'service_role' | 'anon' | JWT payload role | 'unknown' | null
   * (not set / older server). Anything but 'service_role' is red.
   */
  keyRole?: string | null;
  /** Exact Arabic wrong-role warning from the server, when set. */
  keyRoleWarningAr?: string | null;
  missingEnv: string[];
  warnings: string[];
  tablesReady: boolean;
  tables: Record<string, CloudHealthCheck>;
  bucketReady: boolean;
  buckets: Record<string, CloudHealthBucket>;
  emailConfigured: boolean;
  emailProviders: string[];
  exactErrors: CloudHealthExactError[];
  /** Module 1+2 security status (absent on older deployments). */
  security?: {
    turnstile: {
      secretConfigured: boolean;
      siteKeyConfigured: boolean;
      mode: 'off' | 'monitor' | 'enforce';
      enforcedActions: string[];
      allowedHostnames: string[];
    };
    paymentAllowlist: {
      instapayHosts: string[];
      gatewayHosts: string[];
    };
  };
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
    // WAVE 3 (SEC12): /api/health returns the full diagnostics
    // report only to the platform admin — send every admin proof
    // available on this device (HMAC session token and/or Supabase
    // JWT — the proofs verifyAdminRequest accepts). Without them
    // the server answers only
    // { ok, status } and this returns null (red unavailable state).
    const headers: Record<string, string> = {};
    try {
      const token =
        localStorage.getItem(ADMIN_SESSION_STORAGE_KEY) ||
        sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY) ||
        '';
      if (token) headers['x-admin-session'] = token;
    } catch {
      // storage unavailable — other proofs may still work
    }
    if (supabase) {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token) {
          headers.Authorization = `Bearer ${data.session.access_token}`;
        }
      } catch {
        // session probe is best-effort
      }
    }
    const res = await fetch('/api/health', { cache: 'no-store', headers });
    const data = (await res.json().catch(() => null)) as CloudHealthReport | null;
    if (!data || typeof data !== 'object' || !('tables' in data)) return null;
    return data;
  } catch {
    return null;
  }
}
