// Sketch Order — shared server helpers for /api functions (M3/M5,
// 2026-12-13; M1 hardening same day). Plain req/res typing on
// purpose: @vercel/node is not a dependency. The service-role key is
// read ONLY here, server-side — it is never returned to clients.
//
// Flexible env (M1): the Supabase URL is accepted as SUPABASE_URL,
// NEXT_PUBLIC_SUPABASE_URL or VITE_SUPABASE_URL, and the service key
// as SUPABASE_SERVICE_ROLE_KEY, SUPABASE_SERVICE_KEY,
// SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY, so a Vercel project
// configured under any of the usual naming conventions still works.
// Missing config is reported by NAME only (never a value) so the
// caller can answer an exact 503 { stage:'env', missing:[...] }.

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

/** Deep link into the admin orders tab, focused on one order. */
export const adminOrderUrl = (orderCode: string): string =>
  `https://sketchorder.vercel.app/#/secret-admin?tab=orders&order=${encodeURIComponent(orderCode)}`;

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

/**
 * Safe body parse (M1) — NEVER throws, whatever the runtime hands us:
 * an already-parsed object, a JSON string, a double-encoded JSON
 * string, a Buffer/Uint8Array of JSON, or garbage. Returns the plain
 * object, or null when there is no usable JSON object (arrays and
 * scalars are not order payloads).
 */
export function parseBody(req: ApiRequest): Record<string, unknown> | null {
  try {
    let raw: unknown = req?.body;
    if (raw instanceof Uint8Array) raw = new TextDecoder().decode(raw);
    // Unwrap up to two layers of JSON-string encoding.
    for (let depth = 0; depth < 2 && typeof raw === 'string'; depth += 1) {
      const text = raw.trim();
      if (!text) return null;
      raw = JSON.parse(text) as unknown;
    }
    return raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Supabase (service role, server-only)
// ---------------------------------------------------------------------------

export interface SupabaseConfig {
  url: string;
  serviceKey: string;
}

/** Accepted env names, in precedence order (M1 flexible env). */
export const SUPABASE_URL_ENV_NAMES = [
  'SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'VITE_SUPABASE_URL',
] as const;
export const SUPABASE_SERVICE_KEY_ENV_NAMES = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SERVICE_KEY',
  'SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
] as const;
export const SUPABASE_ANON_KEY_ENV_NAMES = [
  'SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'VITE_SUPABASE_ANON_KEY',
] as const;

function firstEnv(names: readonly string[]): string {
  const e = env();
  for (const name of names) {
    const value = (e[name] ?? '').trim();
    if (value) return value;
  }
  return '';
}

export const supabaseUrlFromEnv = (): string =>
  firstEnv(SUPABASE_URL_ENV_NAMES).replace(/\/+$/, '');
export const supabaseServiceKeyFromEnv = (): string =>
  firstEnv(SUPABASE_SERVICE_KEY_ENV_NAMES);
export const supabaseAnonKeyFromEnv = (): string =>
  firstEnv(SUPABASE_ANON_KEY_ENV_NAMES);

/**
 * Which pieces of the server Supabase config are missing, by the
 * canonical env NAME to set in Vercel (values are never exposed).
 * Empty `missing` = fully configured.
 */
export function supabaseEnvStatus(): { configured: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!supabaseUrlFromEnv()) missing.push('SUPABASE_URL');
  if (!supabaseServiceKeyFromEnv()) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  return { configured: missing.length === 0, missing };
}

/** Null when the service key (or the project URL) is absent. */
export function supabaseServiceConfig(): SupabaseConfig | null {
  const url = supabaseUrlFromEnv();
  const serviceKey = supabaseServiceKeyFromEnv();
  return url && serviceKey ? { url, serviceKey } : null;
}

/** Exact 503 body for unconfigured server env: { stage:'env', ... }. */
export function envNotConfiguredBody(extra: Record<string, unknown> = {}): Record<string, unknown> {
  const { missing } = supabaseEnvStatus();
  return {
    ok: false,
    savedToCloud: false,
    stage: 'env',
    errorCode: missing.includes('SUPABASE_SERVICE_ROLE_KEY')
      ? 'missing_service_role'
      : 'missing_supabase_url',
    code: 'env_not_configured',
    details: `Missing server env: ${missing.join(', ')} (accepted URL names: ${SUPABASE_URL_ENV_NAMES.join(' / ')}; accepted service-key names: ${SUPABASE_SERVICE_KEY_ENV_NAMES.join(' / ')})`,
    missing,
    messageAr:
      'حفظ الطلب على السيرفر مش مهيأ لسه — متغيرات Supabase ناقصة في إعدادات Vercel، والطلب ما اتحفظش أونلاين.',
    ...extra,
  };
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

// ---------------------------------------------------------------------------
// Exact DB errors (M1): every failure surfaces { stage, code, details,
// messageAr } — the real PostgREST/Postgres code, never a bare 500.
// ---------------------------------------------------------------------------

export interface DbError {
  stage: string;
  /** PostgREST/Postgres code (e.g. PGRST204, 42703, 23505), or
   *  'network_timeout' / 'http_<status>' when no code came back. */
  code: string;
  /** PostgREST details/hint/message, redacted to a safe length. */
  details: string;
  message: string;
  messageAr: string;
  httpStatus: number;
}

const DB_MESSAGE_AR: Record<string, string> = {
  PGRST204: 'عمود في قاعدة البيانات مش موجود لسه — المايجريشن محتاج يشتغل على Supabase.',
  '42703': 'عمود في قاعدة البيانات مش موجود لسه — المايجريشن محتاج يشتغل على Supabase.',
  PGRST205: 'جدول في قاعدة البيانات مش موجود لسه — المايجريشن محتاج يشتغل على Supabase.',
  '42P01': 'جدول في قاعدة البيانات مش موجود لسه — المايجريشن محتاج يشتغل على Supabase.',
  '23505': 'في سجل بنفس البيانات دي محفوظ قبل كده (تكرار).',
  '23514': 'قاعدة البيانات رفضت قيمة من قيم الطلب (قيد تحقق).',
  '23503': 'قاعدة البيانات رفضت الطلب عشان سجل مرتبط بيه مش موجود.',
  '42501': 'صلاحيات قاعدة البيانات رفضت العملية — راجع مفاتيح وسياسات Supabase.',
  PGRST301: 'صلاحيات قاعدة البيانات رفضت العملية — راجع مفاتيح وسياسات Supabase.',
  network_timeout: 'الاتصال بقاعدة البيانات قطع أو أخد وقت طويل — حاول تاني.',
};

/** True when the DB schema is behind the code (missing column). */
export function isSchemaError(result: RestResult): boolean {
  const d =
    result.data && typeof result.data === 'object'
      ? (result.data as Record<string, unknown>)
      : {};
  const code = str(d.code, 40);
  return code === 'PGRST204' || code === '42703';
}

/** Map a failed PostgREST result to the exact client-facing error. */
export function dbError(stage: string, result: RestResult, fallbackAr?: string): DbError {
  const d =
    result.data && typeof result.data === 'object'
      ? (result.data as Record<string, unknown>)
      : {};
  const code =
    str(d.code, 40) || (result.status === 0 ? 'network_timeout' : `http_${result.status}`);
  const message = str(d.message, 300);
  const details =
    [str(d.details, 300), str(d.hint, 200)].filter(Boolean).join(' — ') || message;
  return {
    stage,
    code,
    details,
    message,
    messageAr:
      DB_MESSAGE_AR[code] ??
      fallbackAr ??
      'حفظ الطلب على السيرفر فشل — الطلب ما اتحفظش، حاول تاني.',
    httpStatus: result.status,
  };
}

/**
 * Schema-resilient insert/upsert (M1): POST the full row; when the
 * live schema is behind (PGRST204 / 42703 — a column the migration
 * has not added yet), retry ONCE with the minimal core payload so
 * the order still lands. Any other failure is returned as-is for
 * exact dbError() reporting. Never throws.
 */
export async function supabaseInsertResilient(
  cfg: SupabaseConfig,
  path: string,
  fullRow: Record<string, unknown>,
  minimalRow: Record<string, unknown>,
  opts: { prefer?: string; timeoutMs?: number } = {},
): Promise<{ result: RestResult; usedMinimal: boolean }> {
  const post = (row: Record<string, unknown>) =>
    supabaseRest(
      cfg,
      path,
      {
        method: 'POST',
        headers: { Prefer: opts.prefer ?? 'return=minimal' },
        body: JSON.stringify(row),
      },
      opts.timeoutMs ?? 15000,
    );
  const first = await post(fullRow);
  if (first.ok || !isSchemaError(first)) return { result: first, usedMinimal: false };
  const retry = await post(minimalRow);
  return { result: retry, usedMinimal: retry.ok };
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
 * Download an object from a PRIVATE bucket with the service-role key
 * (receipt buckets are never public — no public/signed URL is minted
 * for email; the bytes ride as a CID attachment instead). Returns
 * base64 + content type, or null. Never throws.
 */
export async function supabaseStorageDownloadBase64(
  cfg: SupabaseConfig,
  bucket: string,
  path: string,
  maxBytes = 4_000_000,
): Promise<{ base64: string; contentType: string } | null> {
  try {
    const clean = path.replace(/^\/+/, '');
    const res = await fetchWithTimeout(
      `${cfg.url}/storage/v1/object/${bucket}/${clean.split('/').map(encodeURIComponent).join('/')}`,
      {
        headers: {
          apikey: cfg.serviceKey,
          Authorization: `Bearer ${cfg.serviceKey}`,
        },
      },
      12000,
    );
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > maxBytes) return null;
    return {
      base64: buf.toString('base64'),
      contentType: res.headers.get('content-type') || 'application/octet-stream',
    };
  } catch {
    return null;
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
  const url = supabaseUrlFromEnv();
  const apikey = supabaseAnonKeyFromEnv() || supabaseServiceKeyFromEnv();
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
