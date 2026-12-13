// Sketch Order — shared server helpers for /api functions (M3/M5,
// 2026-12-13). Plain req/res typing on purpose: @vercel/node is not a
// dependency. The service-role key is read ONLY here, server-side,
// from SUPABASE_SERVICE_ROLE_KEY — it is never returned to clients.

export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export const env = (): Record<string, string | undefined> =>
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

export const ADMIN_EMAILS = ['karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'];
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ORDER_CODE_RE = /^SK-[A-Z0-9]{4,12}$/i;
export const SITE_URL = 'https://sketchorder.vercel.app';
export const ADMIN_PANEL_URL = 'https://sketchorder.vercel.app/#secret-admin';

export const str = (v: unknown, max = 300): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : v == null ? '' : String(v).trim().slice(0, max);

export const esc = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function header(req: ApiRequest, name: string): string {
  const v = req.headers[name] ?? req.headers[name.toLowerCase()];
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

/** Same-origin guard: reject when Origin/Referer host != Host. */
export function isSameOrigin(req: ApiRequest): boolean {
  const host = header(req, 'host').toLowerCase();
  if (!host) return true;
  for (const name of ['origin', 'referer']) {
    const raw = header(req, name);
    if (!raw) continue;
    try {
      if (new URL(raw).host.toLowerCase() !== host) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  ms = 8000,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Parse a JSON object body; returns null when malformed/absent. */
export function parseBody(req: ApiRequest): Record<string, unknown> | null {
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return req.body && typeof req.body === 'object'
    ? (req.body as Record<string, unknown>)
    : null;
}

// ---------------------------------------------------------------------------
// Supabase (service role, server-only)
// ---------------------------------------------------------------------------

export interface SupabaseConfig {
  url: string;
  serviceKey: string;
}

/** Null when SUPABASE_SERVICE_ROLE_KEY (or the project URL) is absent. */
export function supabaseServiceConfig(): SupabaseConfig | null {
  const e = env();
  const url = (e.SUPABASE_URL || e.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const serviceKey = e.SUPABASE_SERVICE_ROLE_KEY || '';
  return url && serviceKey ? { url, serviceKey } : null;
}

export interface RestResult {
  ok: boolean;
  status: number;
  data: unknown;
}

/** PostgREST call with the service-role key. Never throws. */
export async function supabaseRest(
  cfg: SupabaseConfig,
  path: string,
  init: RequestInit = {},
  ms = 8000,
): Promise<RestResult> {
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/rest/v1/${path}`,
      {
        ...init,
        headers: {
          apikey: cfg.serviceKey,
          Authorization: `Bearer ${cfg.serviceKey}`,
          'Content-Type': 'application/json',
          ...(init.headers as Record<string, string> | undefined),
        },
      },
      ms,
    );
    let data: unknown = null;
    const text = await res.text().catch(() => '');
    if (text) {
      try {
        data = JSON.parse(text) as unknown;
      } catch {
        data = text;
      }
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

/** Storage object upload with the service-role key. Never throws. */
export async function supabaseStorageUpload(
  cfg: SupabaseConfig,
  bucket: string,
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`,
      {
        method: 'POST',
        headers: {
          apikey: cfg.serviceKey,
          Authorization: `Bearer ${cfg.serviceKey}`,
          'Content-Type': contentType,
          'x-upsert': 'false',
        },
        body: bytes as BodyInit,
      },
      12000,
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Verify the caller's Supabase session token belongs to a platform
 * admin (same two emails as every RLS policy in supabase/*.sql).
 * Returns the admin email, or null (no/invalid token, non-admin, or
 * the auth endpoint unreachable — fail closed).
 */
export async function verifyAdmin(req: ApiRequest): Promise<string | null> {
  const auth = header(req, 'authorization');
  if (!auth.toLowerCase().startsWith('bearer ') || auth.length < 20) return null;
  const e = env();
  const url = (e.SUPABASE_URL || e.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const apikey =
    e.SUPABASE_ANON_KEY || e.VITE_SUPABASE_ANON_KEY || e.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !apikey) return null;
  try {
    const res = await fetchWithTimeout(
      `${url}/auth/v1/user`,
      { headers: { apikey, Authorization: auth } },
      5000,
    );
    if (!res.ok) return null;
    const user = (await res.json()) as { email?: string };
    const email = (user.email ?? '').toLowerCase();
    return ADMIN_EMAILS.includes(email) ? email : null;
  } catch {
    return null;
  }
}

/**
 * Best-effort email_notified (+ email_channel when the migration has
 * added that column) on admin_orders / admin_custom_quotes. The
 * boolean patch goes first and alone, so a pre-migration DB without
 * email_channel still records the flag. Never throws.
 */
export async function markEmailNotified(
  table: 'admin_orders' | 'admin_custom_quotes',
  keyColumn: 'order_code' | 'quote_code',
  code: string,
  notified: boolean,
  channel: string,
): Promise<void> {
  const cfg = supabaseServiceConfig();
  if (!cfg) return;
  const path = `${table}?${keyColumn}=eq.${encodeURIComponent(code)}`;
  await supabaseRest(cfg, path, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ email_notified: notified }),
  }, 5000);
  // Separate best-effort patch: fails harmlessly pre-migration.
  await supabaseRest(cfg, path, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ email_channel: channel }),
  }, 5000);
}

export function waLink(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0020')) digits = digits.slice(2);
  if (digits.startsWith('01') && digits.length === 11) digits = `20${digits.slice(1)}`;
  return digits.length >= 10 ? `https://wa.me/${digits}` : '';
}
