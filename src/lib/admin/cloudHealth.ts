// Sketch Order — cloud diagnostics client (M1, 2026-12-13).
//
// Mirrors the GET /api/health contract (api/health.ts) for the admin
// integrations diagnostics bar.
// Stage 1 G: the SQL file is NOT bundled into the client (a ?raw
// import leaked owner-email literals into dist). The copy button
// copies placeholder instructions only; the SQL itself is taken
// from the repo file by the operator, never shipped to browsers.
import { adminApiFetch } from '../adminSession';

export const MASTER_CLOUD_SYNC_SQL: string =
  '-- تعليمات فقط (الكود نفسه مش مضمّن في الموقع):\n' +
  '-- 1) افتح ملف supabase/master-cloud-sync.sql من نسخة المشروع عندك.\n' +
  '-- 2) انسخ محتواه كامل والصقه في Supabase Dashboard ← SQL Editor ← New query.\n' +
  '-- 3) اضغط Run (الكود آمن للتكرار)، وبعدين ارجع هنا واضغط إعادة الفحص.';

export const MASTER_CLOUD_SYNC_INSTRUCTIONS_AR =
  'افتح ملف supabase/master-cloud-sync.sql من نسخة المشروع عندك، انسخ محتواه كامل ' +
  'والصقه في Supabase Dashboard ← SQL Editor ← New query واضغط Run. ' +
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
  'تنبيه هام: متغير مفتاح الخدمة (Service Role) في Vercel يحتوي على مفتاح anon العادي وليس مفتاح service_role السري — انسخ مفتاح service_role من Supabase Settings -> API.';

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
    // Stage 1 M5: /api/health returns the full diagnostics report
    // only to the platform admin — the HttpOnly admin cookie
    // (credentials:'include' via adminApiFetch) is the sole proof.
    // No localStorage token and no Supabase JWT header any more.
    // Without the cookie the server answers only { ok, status }
    // and this returns null (red unavailable state); a 401 drops
    // the cached session back to the gate.
    const res = await adminApiFetch('/api/health', { method: 'GET' });
    const data = (await res.json().catch(() => null)) as CloudHealthReport | null;
    if (!data || typeof data !== 'object' || !('tables' in data)) return null;
    return data;
  } catch {
    return null;
  }
}
