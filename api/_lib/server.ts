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
//
// KEY-ROLE WIRING (FIX4 follow-up, 2026-12-13): supabaseEnvStatus
// verifies the ACTUAL role inside the service-key value via
// detectSupabaseKeyRole from supabase-admin.ts (the FIX2 detector:
// sb_secret_/sb_publishable_ prefixes + legacy JWT payload.role).
// Only keyRole === 'service_role' is configured; an anon key pasted
// into SUPABASE_SERVICE_ROLE_KEY fails closed with the exact fixed
// Arabic warning SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR, so
// submit/resend answer 503 instead of RLS-denied writes that look
// like schema/permissions errors. The two modules import each other
// (supabase-admin reuses the env-name lists below); neither uses the
// other's bindings at module top level, so the cycle is inert.
import {
  SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR,
  detectSupabaseKeyRole,
} from './supabase-admin.ts';
import { PLATFORM_ADMIN_EMAIL, isPlatformAdminEmail } from '../../config/admin-auth.ts';
import {
  appendPurchasedTemplate,
  type PurchasedTemplate,
} from './purchased-templates.ts';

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

// M3 single-admin lock: exactly one platform admin
// (config/admin-auth.ts). karimo07zsc@gmail.com is NOT an admin.
export const ADMIN_EMAILS = [PLATFORM_ADMIN_EMAIL];
export { PLATFORM_ADMIN_EMAIL, isPlatformAdminEmail };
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
 * Actual role inside a Supabase key value, via the FIX2 detector in
 * supabase-admin.ts: 'service_role' | 'anon' | JWT payload role |
 * 'unknown' (present but unrecognized) | '' (no value). Only the
 * role NAME is ever surfaced — never the key itself.
 */
export function supabaseKeyRole(key: string): string {
  return detectSupabaseKeyRole(key) ?? '';
}

/**
 * True when a value sits in the service-key slot but its actual
 * role is not service_role — the classic accident (anon key pasted
 * into SUPABASE_SERVICE_ROLE_KEY) and, per FIX2, any unrecognized
 * value too: only a verified service_role key may write.
 */
export function isWrongRoleServiceKey(key: string): boolean {
  return Boolean(key.trim()) && detectSupabaseKeyRole(key) !== 'service_role';
}

/**
 * Which pieces of the server Supabase config are missing, by the
 * canonical env NAME to set in Vercel (values are never exposed).
 * Empty `missing` = fully configured.
 */
export function supabaseEnvStatus(): {
  configured: boolean;
  missing: string[];
  /** Actual role inside the service-key value (detectSupabaseKeyRole):
   *  'service_role' | 'anon' | JWT role | 'unknown' | null (unset). */
  keyRole: string | null;
  /** Role found in the service-key slot when it is NOT service_role
   *  ('' when unset or correct). */
  wrongRoleServiceKey: string;
  /** Exact Arabic wrong-role warning when a present key is not
   *  service_role (the fixed FIX2 wording for the anon case);
   *  null when unset or correct. */
  keyRoleWarningAr: string | null;
} {
  const missing: string[] = [];
  const serviceKey = supabaseServiceKeyFromEnv();
  const keyRole = detectSupabaseKeyRole(serviceKey);
  const wrongRole = Boolean(serviceKey) && keyRole !== 'service_role';
  if (!supabaseUrlFromEnv()) missing.push('SUPABASE_URL');
  // A wrong-role key (anon pasted into the service slot, or any
  // unrecognized value) counts as missing: using it would fail RLS
  // on every admin table and masquerade as a schema problem.
  if (!serviceKey || wrongRole) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  return {
    configured: missing.length === 0,
    missing,
    keyRole,
    wrongRoleServiceKey: wrongRole ? (keyRole ?? 'unknown') : '',
    keyRoleWarningAr: !wrongRole
      ? null
      : keyRole === 'anon'
        ? SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR
        : `تنبيه هام: المتغير SUPABASE_SERVICE_ROLE_KEY في Vercel يحتوي على مفتاح دوره ${keyRole ?? 'unknown'} وليس مفتاح service_role السري — انسخ مفتاح service_role من Supabase Settings -> API.`,
  };
}

/** Null when the URL is absent or the service-key value's actual
 *  role is not service_role (missing, anon, or unrecognized). */
export function supabaseServiceConfig(): SupabaseConfig | null {
  const url = supabaseUrlFromEnv();
  const serviceKey = supabaseServiceKeyFromEnv();
  return url && detectSupabaseKeyRole(serviceKey) === 'service_role'
    ? { url, serviceKey }
    : null;
}

/**
 * The service-role Supabase config for server writes (FIX4 name used
 * by /api/orders/submit + /api/orders/resend). This is the ONLY
 * credential those endpoints write with — never the anon key — so
 * RLS is bypassed by design and a 42501 from PostgREST means a real
 * grant/policy problem, while missing-table/column/constraint codes
 * keep their exact meaning. Null = env not configured (answer the
 * exact 503 envNotConfiguredBody, never a fake success).
 */
export function getAdminSupabase(): SupabaseConfig | null {
  return supabaseServiceConfig();
}

/** Exact 503 body for unconfigured server env: { stage:'env', ... }. */
export function envNotConfiguredBody(extra: Record<string, unknown> = {}): Record<string, unknown> {
  const { missing, keyRole, wrongRoleServiceKey, keyRoleWarningAr } = supabaseEnvStatus();
  const wrongRoleNote = wrongRoleServiceKey
    ? ` The value in the service-key slot is a '${wrongRoleServiceKey}' key, not service_role — replace it with the service_role secret.`
    : '';
  return {
    ok: false,
    savedToCloud: false,
    stage: 'env',
    errorCode: missing.includes('SUPABASE_SERVICE_ROLE_KEY')
      ? 'missing_service_role'
      : 'missing_supabase_url',
    code: 'env_not_configured',
    message: `Missing server env: ${missing.join(', ')}${wrongRoleNote}`,
    details: `Missing server env: ${missing.join(', ')} (accepted URL names: ${SUPABASE_URL_ENV_NAMES.join(' / ')}; accepted service-key names: ${SUPABASE_SERVICE_KEY_ENV_NAMES.join(' / ')})${wrongRoleNote}`,
    hint: 'Set the missing names in Vercel project env (server-side, never VITE_-prefixed) and redeploy.',
    missing,
    keyRole,
    keyRoleWarningAr,
    // Wrong role: the exact fixed Arabic warning verbatim (FIX2
    // wording for the anon-in-service-slot case), then the honest
    // not-saved outcome. Submit/resend fail closed on this 503 —
    // no DB write is attempted with a non-service-role key.
    messageAr: keyRoleWarningAr
      ? `${keyRoleWarningAr} الطلب ما اتحفظش أونلاين.`
      : 'حفظ الطلب على السيرفر مش مهيأ لسه — متغيرات Supabase ناقصة في إعدادات Vercel، والطلب ما اتحفظش أونلاين.',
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
// Exact DB errors (M1 + FIX4 2026-12-13): every failure surfaces
// { stage, code, message, details, hint, messageAr } — the REAL
// PostgREST/Postgres code, message, details and hint verbatim, and
// an Arabic message that names the exact cause (the missing table /
// column / constraint / key). The blanket «صلاحيات قاعدة البيانات
// رفضت العملية» wording is used ONLY for a genuine permission
// failure (Postgres 42501 / an RLS-policy denial in the message) —
// never for a missing table (PGRST205/42P01), missing column
// (PGRST204/42703), constraint violation (23505/23514/23503/23502)
// or any other code, however the HTTP status looks.
// ---------------------------------------------------------------------------

export interface DbError {
  stage: string;
  /** PostgREST/Postgres code (e.g. PGRST204, 42703, 23505), or
   *  'network_timeout' / 'http_<status>' when no code came back. */
  code: string;
  /** Exact PostgREST/Postgres message, verbatim. */
  message: string;
  /** Exact PostgREST details field, verbatim ('' when absent). */
  details: string;
  /** Exact PostgREST hint field, verbatim ('' when absent). */
  hint: string;
  /** Arabic explanation INCLUDING the exact cause (code + message
   *  + details + hint). Permission wording only for 42501/RLS. */
  messageAr: string;
  httpStatus: number;
  /** True only for 42501 / RLS-policy denial — the one case where
   *  the صلاحيات wording is honest. */
  isPermission: boolean;
}

/** Genuine permission failure: 42501, or an RLS/permission denial
 *  spelled out in the message. Nothing else counts — in particular
 *  NOT a bare HTTP 401/403 (bad/expired key is an auth error with
 *  its own exact message) and NOT PGRST301 (JWT invalid/expired). */
export function isPermissionDbError(code: string, message: string): boolean {
  return (
    code === '42501' ||
    /row-level security|permission denied/i.test(message)
  );
}

const quoted = (re: RegExp, text: string): string => re.exec(text)?.[1] ?? '';

/** Arabic head-line naming the exact object the DB complained about. */
function dbCauseAr(code: string, message: string, details: string): string {
  const table =
    quoted(/Could not find the table '([^']+)'/i, message) ||
    quoted(/relation "([^"]+)" does not exist/i, message);
  const columnOf = /Could not find the '([^']+)' column of '([^']+)'/i.exec(message);
  const column =
    columnOf?.[1] ||
    quoted(/column "([^"]+)" of relation "[^"]+" does not exist/i, message) ||
    quoted(/column ([\w.]+) does not exist/i, message);
  const columnTable =
    columnOf?.[2] || quoted(/column "[^"]+" of relation "([^"]+)"/i, message);
  const constraint =
    quoted(/constraint "([^"]+)"/i, message) ||
    quoted(/constraint "([^"]+)"/i, details);
  const fn =
    quoted(/Could not find the function ([\w.() ,]+?) in the schema cache/i, message) ||
    quoted(/function ([\w.]+)\([^)]*\) does not exist/i, message);

  switch (code) {
    case 'PGRST205':
    case '42P01':
      return `جدول ${table ? `«${table}» ` : ''}مش موجود في قاعدة البيانات — المايجريشن اللي بينشئه لسه ما اتطبقش على Supabase.`;
    case 'PGRST204':
    case '42703':
      return `عمود ${column ? `«${column}» ` : ''}${columnTable ? `في جدول «${columnTable}» ` : ''}مش موجود في قاعدة البيانات — المايجريشن اللي بيضيفه لسه ما اتطبقش على Supabase.`;
    case 'PGRST202':
    case '42883':
      return `دالة ${fn ? `«${fn.trim()}» ` : ''}مش موجودة في قاعدة البيانات — مايجريشن المزامنة لسه ما اتطبقش على Supabase.`;
    case 'PGRST200':
      return 'العلاقة (foreign key) اللي الطلب معتمد عليها مش موجودة في مخطط قاعدة البيانات — المايجريشن محتاج يشتغل على Supabase.';
    case '23505':
      return `في سجل بنفس البيانات محفوظ قبل كده — تكرار على القيد${constraint ? ` «${constraint}»` : ''}.`;
    case '23514':
      return `قاعدة البيانات رفضت قيمة من قيم الطلب عشان بتخالف قيد التحقق${constraint ? ` «${constraint}»` : ''}.`;
    case '23503':
      return `قاعدة البيانات رفضت الطلب عشان سجل مرتبط بيه مش موجود — قيد الربط${constraint ? ` «${constraint}»` : ''}.`;
    case '23502': {
      const col = quoted(/null value in column "([^"]+)"/i, message);
      return `قاعدة البيانات رفضت الطلب عشان عمود إجباري${col ? ` «${col}»` : ''} وصل فاضي (NOT NULL).`;
    }
    case '22P02':
      return 'قاعدة البيانات رفضت قيمة بصيغة مش صالحة لنوع العمود (invalid input syntax).';
    case '22001':
      return 'قاعدة البيانات رفضت قيمة أطول من الحد المسموح للعمود.';
    case '42P10':
      return 'مفيش قيد unique مطابق لهدف الـ on_conflict في الجدول — المايجريشن محتاج يشتغل على Supabase.';
    case '42501':
      return 'صلاحيات قاعدة البيانات رفضت العملية — راجع مفاتيح وسياسات Supabase.';
    case 'PGRST301':
      return 'رمز الدخول لقاعدة البيانات منتهي أو غير صالح (JWT) — راجع مفتاح service_role في إعدادات Vercel.';
    case 'network_timeout':
      return 'الاتصال بقاعدة البيانات قطع أو أخد وقت طويل — حاول تاني.';
    default:
      if (isPermissionDbError(code, message)) {
        return 'صلاحيات قاعدة البيانات رفضت العملية — راجع مفاتيح وسياسات Supabase.';
      }
      return 'حفظ الطلب على السيرفر فشل — الطلب ما اتحفظش، حاول تاني.';
  }
}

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
  const message =
    str(d.message, 500) ||
    (typeof result.data === 'string' ? str(result.data, 500) : '');
  const details = str(d.details, 500);
  const hint = str(d.hint, 500);
  const isPermission = isPermissionDbError(code, message);
  // Exact cause, always appended — the Arabic head-line explains,
  // this suffix proves. A caller-supplied fallbackAr replaces the
  // head-line only; it can never swallow the real code/message.
  const exactCause = [message, details, hint ? `hint: ${hint}` : '']
    .filter(Boolean)
    .join(' — ');
  const headAr = fallbackAr ?? dbCauseAr(code, message, details);
  return {
    stage,
    code,
    message,
    details,
    hint,
    messageAr: exactCause
      ? `${headAr} السبب الدقيق [${code}]: ${exactCause}`
      : `${headAr} السبب الدقيق [${code}]: HTTP ${result.status} من غير رسالة من قاعدة البيانات.`,
    httpStatus: result.status,
    isPermission,
  };
}

/** One-line exact form for warnings/logs: [code] message — details (hint). */
export function formatDbError(err: DbError): string {
  return `[${err.code}] ${[err.message, err.details, err.hint ? `hint: ${err.hint}` : '']
    .filter(Boolean)
    .join(' — ') || `HTTP ${err.httpStatus}`}`;
}

/**
 * The error JSON body for a DbError: exact code + message + details
 * + hint at top level AND mirrored under detail{} (the shape the
 * checkout frontend already renders in «التفاصيل التقنية»).
 * `extra` may add/override non-error fields (errorCode, orderCode…);
 * overriding messageAr is the caller's responsibility to keep the
 * exact cause in it.
 */
export function dbErrorBody(
  err: DbError,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ok: false,
    stage: err.stage,
    code: err.code,
    message: err.message,
    details: err.details,
    hint: err.hint,
    messageAr: err.messageAr,
    detail: {
      stage: err.stage,
      httpStatus: err.httpStatus,
      dbCode: err.code,
      dbMessage: err.message,
      dbDetails: err.details,
      dbHint: err.hint,
    },
    ...extra,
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

export interface StorageUploadResult {
  ok: boolean;
  status: number;
  /** Exact storage error code/message ('' on success). Storage API
   *  errors look like { statusCode, error, message } — e.g. a missing
   *  bucket is 404 'Bucket not found', NOT a permissions problem. */
  code: string;
  message: string;
}

/**
 * Storage object upload with the service-role key into a PRIVATE
 * bucket, with the exact failure reason (FIX4). Never throws.
 */
export async function supabaseStorageUploadDetailed(
  cfg: SupabaseConfig,
  bucket: string,
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<StorageUploadResult> {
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
        body: bytes as Parameters<typeof fetch>[1] extends { body?: infer B } ? B : never,
      },
      12000,
    );
    if (res.ok) return { ok: true, status: res.status, code: '', message: '' };
    const text = await res.text().catch(() => '');
    let code = `http_${res.status}`;
    let message = str(text, 300);
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      code = str(parsed.error ?? parsed.code ?? parsed.statusCode, 60) || code;
      message = str(parsed.message, 300) || message;
    } catch {
      // Non-JSON storage error body — keep the raw text as message.
    }
    return { ok: false, status: res.status, code, message };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: 'network_timeout',
      message: err instanceof Error ? err.message.slice(0, 300) : 'network error',
    };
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
  return (await supabaseStorageUploadDetailed(cfg, bucket, path, bytes, contentType)).ok;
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
 * Verify the caller's Supabase session token belongs to THE
 * platform admin (kelshafie8743@gmail.com only — M3 lock; every
 * other email, karimo07zsc@gmail.com included, is not admin).
 * Returns the admin email, or null (no/invalid token, non-admin, or
 * the auth endpoint unreachable — fail closed). The HMAC login
 * token is verified by auth-verify.ts verifyAdminRequest().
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
    return isPlatformAdminEmail(email) ? PLATFORM_ADMIN_EMAIL : null;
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
  table: 'admin_orders' | 'admin_custom_quotes' | 'website_orders',
  keyColumn: 'order_code' | 'quote_code' | 'display_id',
  code: string,
  notified: boolean,
  channel: string,
  error?: string | null,
): Promise<void> {
  const cfg = supabaseServiceConfig();
  if (!cfg) return;
  const path = `${table}?${keyColumn}=eq.${encodeURIComponent(code)}`;
  await supabaseRest(cfg, path, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ email_notified: notified }),
  }, 5000);
  // Separate best-effort patches: fail harmlessly pre-migration
  // (email_channel / email_error columns land in the M4/M5 migration).
  await supabaseRest(cfg, path, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ email_channel: channel }),
  }, 5000);
  await supabaseRest(cfg, path, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ email_error: error ? str(error, 500) : null }),
  }, 5000);
}

// ---------------------------------------------------------------------------
// Customer records sync (FIX4): admin_customers + user_profiles for
// an order, shared by submit (countOrder=true — a NEW order bumps
// the counters via the atomic RPC) and resend (countOrder=false —
// re-syncing an existing order must NEVER double-count it, so the
// plain merge upsert is used and counter columns are left untouched).
// Both tables are keyed by the lower-cased email; without an email
// there is nothing honest to key on, so both report false. Failures
// are warnings carrying the exact DB error — the order itself is
// already saved by the caller. Service-role config only.
// ---------------------------------------------------------------------------

export interface CustomerSyncInput {
  name: string;
  email: string;
  phone: string;
  governorate?: string;
  amount?: number | null;
  storeSlug: string;
  /** M5: append/update this purchase on
   *  user_profiles.purchased_templates (deduped by orderCode). */
  purchasedTemplate?: PurchasedTemplate;
}

export interface CustomerSyncResult {
  customer: boolean;
  userProfile: boolean;
  purchasedTemplate: boolean;
  warnings: string[];
}

export async function syncCustomerRecords(
  cfg: SupabaseConfig,
  input: CustomerSyncInput,
  opts: { countOrder: boolean },
): Promise<CustomerSyncResult> {
  const warnings: string[] = [];
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    warnings.push('مفيش إيميل صالح للعميل — سجل العميل (admin_customers) وملفه (user_profiles) ما اتعملوش.');
    return { customer: false, userProfile: false, purchasedTemplate: false, warnings };
  }

  // --- admin_customers ---------------------------------------------
  let customer = false;
  if (opts.countOrder) {
    const rpc = await supabaseRest(cfg, 'rpc/upsert_admin_customer', {
      method: 'POST',
      body: JSON.stringify({
        p_full_name: input.name,
        p_email: email,
        p_phone_whatsapp: input.phone,
        p_city: input.governorate || null,
        p_amount_egp: input.amount ?? null,
        p_store_slug: input.storeSlug,
      }),
    });
    if (rpc.ok) {
      customer = true;
    } else {
      const err = dbError('admin_customers_rpc', rpc);
      warnings.push(
        `تحديث عدّادات العميل بالدالة الذرّية فشل ${formatDbError(err)} — هنحفظ سجل العميل من غير عدّادات.`,
      );
    }
  }
  if (!customer) {
    // Merge, never clobber: read the existing slug list first so a
    // repeat order/resend keeps every store the customer owns, and
    // omit counter columns so merge-duplicates preserves them.
    const existing = await supabaseRest(
      cfg,
      `admin_customers?email=eq.${encodeURIComponent(email)}&select=stores_slugs&limit=1`,
    );
    const existingSlugs =
      existing.ok && Array.isArray(existing.data) && existing.data.length
        ? ((existing.data[0] as Record<string, unknown>).stores_slugs as unknown)
        : null;
    const slugs = Array.isArray(existingSlugs)
      ? existingSlugs.filter((s): s is string => typeof s === 'string')
      : [];
    if (input.storeSlug && !slugs.includes(input.storeSlug)) slugs.push(input.storeSlug);
    const upsert = await supabaseRest(cfg, 'admin_customers?on_conflict=email', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        full_name: input.name,
        email,
        phone_whatsapp: input.phone,
        city: input.governorate || null,
        stores_slugs: slugs,
        last_order_at: new Date().toISOString(),
      }),
    });
    customer = upsert.ok;
    if (!customer) {
      const err = dbError('admin_customers_upsert', upsert);
      warnings.push(
        `سجل العميل في لوحة الأدمن (admin_customers) ما اتحفظش ${formatDbError(err)} — الطلب الأساسي محفوظ.`,
      );
    }
  }

  // --- user_profiles -------------------------------------------------
  // Seed/refresh the profile the merchant portal reads. Only fields
  // we actually know are sent, so a checkout never wipes a richer
  // profile (avatar, favorites, drafts are untouched columns).
  const profileFull: Record<string, unknown> = {
    email,
    name: input.name,
    phone: input.phone,
    ...(input.governorate ? { governorate: input.governorate } : {}),
  };
  const profileMinimal: Record<string, unknown> = {
    email,
    name: input.name,
    phone: input.phone,
  };
  const profile = await supabaseInsertResilient(
    cfg, 'user_profiles?on_conflict=email', profileFull, profileMinimal,
    { prefer: 'resolution=merge-duplicates,return=minimal' },
  );
  const userProfile = profile.result.ok;
  if (!userProfile) {
    const err = dbError('user_profiles_upsert', profile.result);
    warnings.push(
      `ملف العميل (user_profiles) ما اتحفظش ${formatDbError(err)} — الطلب الأساسي محفوظ.`,
    );
  } else if (profile.usedMinimal) {
    warnings.push('ملف العميل (user_profiles) اتحفظ بالبيانات الأساسية بس — أعمدة الملف الكاملة لسه مش في قاعدة البيانات.');
  }

  // --- purchased_templates (M5) --------------------------------------
  // Append/update the bought template on the profile, deduped by
  // orderCode. Runs after the profile upsert so the row exists;
  // failure is an exact warning, never a lost order.
  let purchasedTemplate = false;
  if (input.purchasedTemplate) {
    const appended = await appendPurchasedTemplate(cfg, email, input.purchasedTemplate);
    purchasedTemplate = appended.ok;
    if (!appended.ok && appended.warningAr) warnings.push(appended.warningAr);
  }

  return { customer, userProfile, purchasedTemplate, warnings };
}

// ---------------------------------------------------------------------------
// M4 user identity (Worker C): defensive token/session validation.
// Two credential shapes reach the user endpoints:
//   1. Supabase session Bearer token (merchant portal Google OAuth)
//      -> verified against /auth/v1/user.
//   2. Google Identity Services ID token (navbar sign-in), sent as
//      body.credential or the x-google-credential header
//      -> verified against Google's tokeninfo endpoint; audience is
//      checked against the configured client id when one is set,
//      issuer + email_verified + expiry are always checked.
// A bare email in the body is NEVER trusted. Anything unverifiable
// returns null and the caller answers 401 — fail closed.
// ---------------------------------------------------------------------------

export interface VerifiedUser {
  email: string;
  source: 'supabase' | 'google';
  sub?: string;
  name?: string;
  picture?: string;
}

export function googleClientIdFromEnv(): string {
  const e = env();
  return (e.GOOGLE_CLIENT_ID || e.VITE_GOOGLE_CLIENT_ID || '').trim();
}

async function verifySupabaseBearer(auth: string): Promise<VerifiedUser | null> {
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
    const user = (await res.json()) as {
      id?: string;
      email?: string;
      email_confirmed_at?: string | null;
      user_metadata?: Record<string, unknown>;
    };
    const email = (user.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return null;
    const meta = user.user_metadata ?? {};
    // SEC-6: an unconfirmed Supabase email is not a verified
    // identity (password signup with someone else's address must
    // never resolve to that person's stores/orders).
    if (!user.email_confirmed_at && meta.email_verified !== true) return null;
    return {
      email,
      source: 'supabase',
      sub: user.id,
      name: str(meta.full_name ?? meta.name, 120) || undefined,
      picture: str(meta.avatar_url ?? meta.picture, 500) || undefined,
    };
  } catch {
    return null;
  }
}

async function verifyGoogleCredential(credential: string): Promise<VerifiedUser | null> {
  const token = credential.trim();
  // ID tokens are JWTs; anything else is not worth a network call.
  if (token.split('.').length !== 3 || token.length < 40) return null;
  try {
    const res = await fetchWithTimeout(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`,
      {},
      5000,
    );
    if (!res.ok) return null;
    const info = (await res.json()) as Record<string, unknown>;
    const iss = str(info.iss, 100);
    if (iss !== 'accounts.google.com' && iss !== 'https://accounts.google.com') return null;
    // SEC-6 (Wave 2) FAIL CLOSED: without a configured client id the
    // audience cannot be checked, so NO Google credential verifies
    // (previously any Google-issued token for any app passed).
    const clientId = googleClientIdFromEnv();
    if (!clientId || str(info.aud, 200) !== clientId) return null;
    if (String(info.email_verified) !== 'true') return null;
    const exp = Number(info.exp);
    if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) return null;
    const iat = Number(info.iat);
    if (Number.isFinite(iat) && iat * 1000 > Date.now() + 5 * 60 * 1000) return null;
    const email = str(info.email, 200).toLowerCase();
    if (!EMAIL_RE.test(email)) return null;
    return {
      email,
      source: 'google',
      sub: str(info.sub, 80) || undefined,
      name: str(info.name, 120) || undefined,
      picture: str(info.picture, 500) || undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Resolve the verified user for a request, or null. Supabase Bearer
 * first (strongest), then the Google credential from the parsed body
 * or header. `body` is the already-parsed JSON object, if any.
 */
export async function verifyUser(
  req: ApiRequest,
  body?: Record<string, unknown> | null,
): Promise<VerifiedUser | null> {
  const viaSupabase = await verifySupabaseBearer(header(req, 'authorization'));
  if (viaSupabase) return viaSupabase;
  const credential =
    str(body?.credential ?? body?.googleCredential ?? body?.idToken, 4000) ||
    header(req, 'x-google-credential');
  if (credential) return verifyGoogleCredential(credential);
  return null;
}

/**
 * Rows whose email column matches the normalized email, including
 * legacy mixed-case rows: exact eq on the lower-case form plus an
 * ilike (case-insensitive equality, LIKE wildcards in the address
 * escaped so a crafted email can never widen the match), deduped by
 * `idKey`. Never throws; a failed query yields the other query's rows.
 */
export async function fetchRowsByEmail(
  cfg: SupabaseConfig,
  table: string,
  emailColumn: string,
  email: string,
  opts: { select?: string; order?: string; limit?: number; idKey?: string } = {},
): Promise<Record<string, unknown>[]> {
  const select = opts.select ?? '*';
  const order = opts.order ?? 'created_at.desc';
  const limit = opts.limit ?? 100;
  const escaped = email.replace(/[%_\\]/g, (c) => `\\${c}`);
  const paths = [
    `${table}?select=${select}&${emailColumn}=eq.${encodeURIComponent(email)}&order=${order}&limit=${limit}`,
    `${table}?select=${select}&${emailColumn}=ilike.${encodeURIComponent(escaped)}&order=${order}&limit=${limit}`,
  ];
  let results = await Promise.all(paths.map((p) => supabaseRest(cfg, p)));
  // Schema-resilient: a select naming a not-yet-migrated column
  // (is_live, rejection_reason…) fails whole-query pre-migration —
  // retry once with select=* so owner data still loads.
  if (select !== '*' && results.every((r) => !r.ok && isSchemaError(r))) {
    const starPaths = paths.map((p) => p.replace(`select=${select}`, 'select=*'));
    results = await Promise.all(starPaths.map((p) => supabaseRest(cfg, p)));
  }
  const seen = new Set<string>();
  const rows: Record<string, unknown>[] = [];
  for (const result of results) {
    if (!result.ok || !Array.isArray(result.data)) continue;
    for (const row of result.data as Record<string, unknown>[]) {
      const key = str(row[opts.idKey ?? 'id'], 80) || JSON.stringify(row).slice(0, 200);
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(row);
    }
  }
  return rows;
}

/** Promise.race timeout that resolves to `fallback` instead of rejecting. */
export async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function waLink(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0020')) digits = digits.slice(2);
  if (digits.startsWith('01') && digits.length === 11) digits = `20${digits.slice(1)}`;
  return digits.length >= 10 ? `https://wa.me/${digits}` : '';
}
