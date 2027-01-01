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
import { createPublicKey, verify as cryptoVerify, type KeyObject } from 'node:crypto';
import { isAdminOwnerEmail } from './admin-owner.ts';
import {
  adminOrderUrl as buildAdminOrderUrl,
  getAdminGateUrl,
  siteUrl,
  transitionSiteHosts,
} from './siteUrl.ts';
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
  /** Array form is for Set-Cookie (one string per cookie). */
  setHeader: (name: string, value: string | string[]) => void;
  end?: (body?: string) => void;
}

export const env = (): Record<string, string | undefined> =>
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

// Stage 1 single-admin lock: exactly one platform admin, named
// ONLY by the server env ADMIN_OWNER_EMAIL (api/_lib/admin-owner.ts;
// fail closed when unset). No admin email is hardcoded anywhere.
export { isAdminOwnerEmail };
/** @deprecated alias kept for merchant imports; env-based. */
export const isPlatformAdminEmail = isAdminOwnerEmail;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ORDER_CODE_RE = /^SK-[A-Z0-9]{4,12}$/i;
// Stage 3 M3: origin + clean-path links come from siteUrl.ts (the
// only host literal in api/); these re-exports keep old import sites
// working while they migrate to the builders directly.
export const SITE_URL: string = siteUrl();
export const ADMIN_PANEL_URL: string = getAdminGateUrl();

/** Deep link into the admin orders tab, focused on one order. */
export const adminOrderUrl = buildAdminOrderUrl;

export const str = (v: unknown, max = 300): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : v == null ? '' : String(v).trim().slice(0, max);

export const esc = (v: string): string =>
  v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function header(req: ApiRequest, name: string): string {
  const v = req.headers[name] ?? req.headers[name.toLowerCase()];
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

/** F4: the production apex/www pair. A page served from either host
 * may call the API on the other (the router's CORS allowlist already
 * named both, but isSameOrigin 403'd the www->apex call live). */
export const SITE_HOSTS = new Set(transitionSiteHosts());

/**
 * Same-origin guard: reject when Origin/Referer host != Host,
 * EXCEPT the apex/www pair above (both the page host and the API
 * Host must be in the pair — an evil origin against either host,
 * or a pair origin against a foreign Host, still rejects).
 */
const isLocalHost = (host: string): boolean =>
  /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);

function isProductionRequestEnv(): boolean {
  const e = env();
  return e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production';
}

/**
 * CSRF origin allowlist (ATOM04/08): every present Origin/Referer
 * must be https on a known site host (apex/www pair), on this
 * deployment's own Vercel host (preview domains — Vercel only
 * routes hosts bound to the project, so pageHost===host there is
 * not a spoofable pair), or localhost outside production. A
 * matching-but-foreign Host+Origin pair no longer passes.
 * State-changing methods additionally REQUIRE an Origin or
 * Referer: browsers always send Origin on POST fetch/form, so an
 * absent header on a mutation is a non-browser caller and fails
 * closed (cookie endpoints included). Safe GET/HEAD without
 * either header still pass (crawlers, health probes).
 */
export function isSameOrigin(req: ApiRequest): boolean {
  const host = header(req, 'host').trim().toLowerCase();
  const method = (req.method ?? 'GET').toUpperCase();
  const stateChanging = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  let sawAny = false;
  for (const name of ['origin', 'referer']) {
    const raw = header(req, name).trim();
    if (!raw) continue;
    sawAny = true;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return false;
    }
    const pageHost = url.host.toLowerCase();
    const local = isLocalHost(pageHost);
    if (local) {
      if (isProductionRequestEnv()) return false;
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
      continue;
    }
    if (url.protocol !== 'https:') return false;
    if (SITE_HOSTS.has(pageHost)) continue;
    if (host && pageHost === host && pageHost.endsWith('.vercel.app')) continue;
    return false;
  }
  if (!sawAny && stateChanging) return false;
  return true;
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  ms = 8000,
): Promise<Response> {
  // Every external fetch carries AbortSignal.timeout(ms); an
  // external deadline signal (init.signal, VER-02) is combined via
  // AbortSignal.any so it actually cancels the request instead of
  // losing a Promise.race while the provider call keeps running.
  const timeoutSignal = AbortSignal.timeout(Math.max(1, ms));
  const external = init.signal ?? undefined;
  const signal =
    external && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([external, timeoutSignal])
      : external ?? timeoutSignal;
  return await fetch(url, { ...init, signal });
}

/** A deadline budget shared across sequential provider calls. */
export interface Deadline {
  signal: AbortSignal;
  /** Epoch ms at which the budget expires. */
  deadlineAt: number;
  remainingMs: () => number;
  expired: () => boolean;
  dispose: () => void;
}

export function createDeadline(ms: number): Deadline {
  const ctrl = new AbortController();
  const deadlineAt = Date.now() + ms;
  const timer = setTimeout(() => ctrl.abort(), ms);
  return {
    signal: ctrl.signal,
    deadlineAt,
    remainingMs: () => Math.max(0, deadlineAt - Date.now()),
    expired: () => ctrl.signal.aborted || Date.now() >= deadlineAt,
    dispose: () => clearTimeout(timer),
  };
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

export interface PaginatedRestResult {
  rows: Record<string, unknown>[];
  /** True only when a short final page proved the read complete. */
  complete: boolean;
  /** Last page result (for schema/error classification). */
  result: RestResult;
  pages: number;
}

/**
 * DB-23/BAK-3 (server): page through ALL rows of a PostgREST query
 * in a deterministic order. `basePath` must NOT carry order/limit/
 * offset — they are appended here (`order` must end in a unique
 * tiebreak, e.g. 'created_at.desc,id.desc'). A page failure or the
 * deadline returns the rows so far with complete:false; callers
 * that need exact counts must check `complete` instead of silently
 * trusting a truncated cap (the old limit=100/200/1000 reads).
 */
export async function supabaseRestAllPages(
  cfg: SupabaseConfig,
  basePath: string,
  opts: {
    order?: string;
    pageSize?: number;
    deadlineMs?: number;
    signal?: AbortSignal;
  } = {},
): Promise<PaginatedRestResult> {
  const pageSize = Math.max(1, Math.min(1000, Math.floor(opts.pageSize ?? 1000)));
  const order = opts.order ?? 'created_at.desc,id.desc';
  const deadline = createDeadline(opts.deadlineMs ?? 20_000);
  const rows: Record<string, unknown>[] = [];
  let pages = 0;
  let result: RestResult = { ok: true, status: 200, data: [] };
  try {
    for (let offset = 0; pages < 100; offset += pageSize) {
      if (deadline.expired() || opts.signal?.aborted) {
        return { rows, complete: false, result, pages };
      }
      const sep = basePath.includes('?') ? '&' : '?';
      const path =
        `${basePath}${sep}order=${order}&limit=${pageSize}&offset=${offset}`;
      result = await supabaseRest(
        cfg,
        path,
        opts.signal ? { signal: opts.signal } : {},
        Math.max(1, Math.min(8000, deadline.remainingMs())),
      );
      pages += 1;
      if (!result.ok || !Array.isArray(result.data)) {
        return { rows, complete: false, result, pages };
      }
      const page = result.data as Record<string, unknown>[];
      rows.push(...page);
      if (page.length < pageSize) {
        return { rows, complete: true, result, pages };
      }
    }
    return { rows, complete: false, result, pages };
  } finally {
    deadline.dispose();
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
  /** Generic Arabic category (TEL-2) — safe for response bodies. */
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

/** TEL-2: generic Arabic category ONLY — no table/column/constraint
 *  names, no provider hints. The exact PostgREST cause stays in
 *  DbError.message/details/hint for SERVER logs (formatDbError)
 *  and never reaches a response body. */
function dbCauseAr(code: string, message: string): string {
  switch (code) {
    case 'PGRST205':
    case '42P01':
    case 'PGRST204':
    case '42703':
    case 'PGRST202':
    case '42883':
    case 'PGRST200':
    case '42P10':
      return 'حصلت مشكلة في إعدادات السيرفر — حاول تاني بعد شوية، ولو استمرت كلّمنا واتساب.';
    case '23505':
      return 'في سجل بنفس البيانات محفوظ قبل كده.';
    case '23514':
    case '23502':
    case '22P02':
    case '22001':
      return 'في قيمة في الطلب مش مقبولة — راجع البيانات وحاول تاني.';
    case '23503':
      return 'الطلب مرتبط بسجل مش موجود — حدّث الصفحة وحاول تاني.';
    case '42501':
    case 'PGRST301':
      return 'صلاحيات السيرفر رفضت العملية — حاول تاني بعد شوية.';
    case 'network_timeout':
      return 'الاتصال قطع أو أخد وقت طويل — حاول تاني.';
    default:
      if (isPermissionDbError(code, message)) {
        return 'صلاحيات السيرفر رفضت العملية — حاول تاني بعد شوية.';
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

/** Map a failed PostgREST result to a DbError (exact cause = server log only). */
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
  // TEL-2: messageAr is the generic Arabic category only. The exact
  // code/message/details/hint ride DbError for server-side logging
  // (formatDbError) — dbErrorBody never serializes them.
  const headAr = fallbackAr ?? dbCauseAr(code, message);
  return {
    stage,
    code,
    message,
    details,
    hint,
    messageAr: headAr,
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
 * TEL-2: the ONLY DbError response shape — { ok:false, errorCode,
 * messageAr } plus caller extras (orderCode, savedToCloud…).
 * PostgREST message/details/hint, stage and code are logged
 * server-side and NEVER serialized, even if a caller passes them
 * (or an exact-cause messageAr) in `extra`.
 */
export function dbErrorBody(
  err: DbError,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  console.error(`[db] stage=${err.stage} ${formatDbError(err)}`);
  const {
    stage: _stage,
    code: _code,
    message: _message,
    details: _details,
    hint: _hint,
    detail: _detail,
    messageAr: extraMessageAr,
    ...safeExtra
  } = extra;
  void _stage; void _code; void _message; void _details; void _hint; void _detail;
  const callerAr =
    typeof extraMessageAr === 'string' &&
    extraMessageAr.trim() &&
    !extraMessageAr.includes('السبب الدقيق') &&
    (!err.message || !extraMessageAr.includes(err.message)) &&
    (!err.details || !extraMessageAr.includes(err.details))
      ? extraMessageAr
      : err.messageAr;
  return {
    ok: false,
    errorCode:
      typeof safeExtra.errorCode === 'string' ? safeExtra.errorCode : 'db_error',
    messageAr: callerAr,
    ...safeExtra,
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
 * @deprecated Stage 1 (2026-12-21): admin auth is cookie-only via
 * auth-verify.ts verifyAdminRequest(). The old Supabase-JWT admin
 * proof is REMOVED — a merchant-portal session must never double
 * as platform-admin access — so this always answers null (fail
 * closed) for any legacy caller that still imports it.
 */
export async function verifyAdmin(_req: ApiRequest): Promise<string | null> {
  return null;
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
  audience?: 'admin' | 'customer',
): Promise<void> {
  const cfg = supabaseServiceConfig();
  if (!cfg) return;
  const path = `${table}?${keyColumn}=eq.${encodeURIComponent(code)}`;
  const patch = (body: Record<string, unknown>) =>
    supabaseRest(cfg, path, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(body),
    }, 5000);
  // STEP1: admin-notification and customer-decision delivery are
  // SEPARATE flags. Legacy email_notified mirrors the CUSTOMER flag
  // only (approval congrats gating); an admin notification must
  // never set it (it used to suppress the customer email/referral
  // congrats) and a customer email must never claim admin notified.
  // Unspecified audience keeps legacy behaviour (custom quotes).
  if (audience) {
    const prefix = audience === 'admin' ? 'admin' : 'customer';
    await patch({
      [`${prefix}_email_notified`]: notified,
      [`${prefix}_notified_at`]: notified ? new Date().toISOString() : null,
    });
    await patch({ [`${prefix}_email_channel`]: channel });
    await patch({
      [`${prefix}_email_error`]: error ? str(error, 500) : null,
    });
    if (audience === 'admin') return;
  }
  await patch({ email_notified: notified });
  await patch({ email_channel: channel });
  await patch({ email_error: error ? str(error, 500) : null });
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
      console.error(`[customer-sync] rpc ${formatDbError(err)}`);
      warnings.push('تحديث عدّادات العميل فشل — هنحفظ سجل العميل من غير عدّادات.');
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
      console.error(`[customer-sync] admin_customers ${formatDbError(err)}`);
      warnings.push('سجل العميل في لوحة الأدمن ما اتحفظش — الطلب الأساسي محفوظ.');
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
    console.error(`[customer-sync] user_profiles ${formatDbError(err)}`);
    warnings.push('ملف العميل ما اتحفظش — الطلب الأساسي محفوظ.');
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
//      -> verified LOCALLY as RS256 against Google's JWKS
//      (Stage 1 I1): signature by kid from the cached certs,
//      iss, aud == GOOGLE_CLIENT_ID (fail closed when unset),
//      exp/iat, email_verified. Never decode-and-trust, and no
//      tokeninfo round-trip per request.
// A bare email in the body is NEVER trusted. Anything unverifiable
// returns null and the caller answers 401 — fail closed.
// ---------------------------------------------------------------------------

export interface VerifiedUser {
  email: string;
  source: 'supabase' | 'google';
  /** Token issued-at (epoch sec) for sessions_valid_after checks. */
  iat?: number;
  sub?: string;
  name?: string;
  picture?: string;
}

export function googleClientIdFromEnv(): string {
  const e = env();
  return (e.GOOGLE_CLIENT_ID || e.VITE_GOOGLE_CLIENT_ID || '').trim();
}

async function verifySupabaseBearer(
  auth: string,
  requireGoogleProvider = false,
): Promise<VerifiedUser | null> {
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
      app_metadata?: Record<string, unknown>;
      identities?: { provider?: string }[];
      user_metadata?: Record<string, unknown>;
    };
    const email = (user.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return null;
    const meta = user.user_metadata ?? {};
    // SEC-6: an unconfirmed Supabase email is not a verified
    // identity (password signup with someone else's address must
    // never resolve to that person's stores/orders).
    if (!user.email_confirmed_at && meta.email_verified !== true) return null;
    if (requireGoogleProvider) {
      // SSO bridge Path B: the Supabase account must actually be a
      // Google identity (app_metadata.provider / providers, or a
      // linked google identity) with a CONFIRMED email — an
      // email/password account that merely uses the owner's
      // address (even confirmed via a recovery flow) never mints
      // an admin session.
      if (!user.email_confirmed_at) return null;
      const appMeta = user.app_metadata ?? {};
      const providers = Array.isArray(appMeta.providers)
        ? appMeta.providers.filter((p): p is string => typeof p === 'string')
        : [];
      const isGoogle =
        appMeta.provider === 'google' ||
        providers.includes('google') ||
        (Array.isArray(user.identities) &&
          user.identities.some((i) => i?.provider === 'google'));
      if (!isGoogle) return null;
    }
    let bearerIat: number | undefined;
    try {
      const payload = JSON.parse(Buffer.from(
        (auth.replace(/^bearer\s+/i, '').split('.')[1] ?? '')
          .replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) as Record<string, unknown>;
      const n = Number(payload.iat);
      if (Number.isFinite(n)) bearerIat = n;
    } catch { /* iat optional */ }
    return {
      email,
      source: 'supabase',
      ...(bearerIat !== undefined ? { iat: bearerIat } : {}),
      sub: user.id,
      name: str(meta.full_name ?? meta.name, 120) || undefined,
      picture: str(meta.avatar_url ?? meta.picture, 500) || undefined,
    };
  } catch {
    return null;
  }
}

// --- Google ID-token verification: RS256 + JWKS (Stage 1 I1) ---
// Certs: https://www.googleapis.com/oauth2/v3/certs, cached in
// process by kid until the response Cache-Control max-age runs
// out (clamped 60s..24h). An unknown kid triggers ONE refetch
// (key rotation), throttled to once a minute so forged kids
// cannot turn this into a fetch amplifier.
const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
let googleJwksCache: { keys: Map<string, KeyObject>; expiresAt: number } | null = null;
let googleJwksLastFetchAt = 0;

async function fetchGoogleJwks(): Promise<Map<string, KeyObject> | null> {
  googleJwksLastFetchAt = Date.now();
  try {
    const res = await fetchWithTimeout(GOOGLE_JWKS_URL, {}, 5000);
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      keys?: Record<string, unknown>[];
    } | null;
    if (!data || !Array.isArray(data.keys)) return null;
    const keys = new Map<string, KeyObject>();
    for (const jwk of data.keys) {
      const kid = typeof jwk.kid === 'string' ? jwk.kid : '';
      if (!kid || jwk.kty !== 'RSA') continue;
      if (jwk.use !== undefined && jwk.use !== 'sig') continue;
      if (jwk.alg !== undefined && jwk.alg !== 'RS256') continue;
      try {
        keys.set(
          kid,
          createPublicKey({ key: jwk as never, format: 'jwk' }),
        );
      } catch {
        // Skip an unusable key; others may still verify.
      }
    }
    if (!keys.size) return null;
    const cacheControl = res.headers.get('cache-control') ?? '';
    const maxAgeMatch = /max-age=(\d+)/.exec(cacheControl);
    const maxAgeSec = maxAgeMatch
      ? Math.min(24 * 60 * 60, Math.max(60, Number(maxAgeMatch[1])))
      : 3600;
    googleJwksCache = { keys, expiresAt: Date.now() + maxAgeSec * 1000 };
    return keys;
  } catch {
    return null;
  }
}

async function googleSigningKey(kid: string): Promise<KeyObject | null> {
  const cached =
    googleJwksCache && googleJwksCache.expiresAt > Date.now()
      ? googleJwksCache.keys
      : null;
  if (cached?.has(kid)) return cached.get(kid) ?? null;
  // Cache miss / expired / unknown kid: refetch, but at most once
  // a minute; a still-warm cache with an unknown kid inside that
  // minute simply fails verification (fail closed).
  if (cached && Date.now() - googleJwksLastFetchAt < 60_000) return null;
  const fresh = await fetchGoogleJwks();
  return fresh?.get(kid) ?? null;
}

const b64urlToBuffer = (segment: string): Buffer =>
  Buffer.from(segment.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/**
 * Verify a Google ID token on its own (RS256/JWKS above). Admin
 * login uses this directly so a Supabase Bearer riding along can
 * never shadow the Google proof (verifyUser tries Bearer first).
 */
export async function verifyGoogleIdToken(
  credential: string,
): Promise<VerifiedUser | null> {
  return verifyGoogleCredential(credential);
}

/**
 * SSO bridge Path B: verify a Supabase access token server-side
 * (GET /auth/v1/user — the token is never decode-and-trusted) and
 * require a Google-provider identity with a confirmed email.
 * Accepts the raw token or a full "Bearer …" value.
 */
export async function verifySupabaseGoogleAccessToken(
  accessToken: string,
): Promise<VerifiedUser | null> {
  const raw = accessToken.trim();
  if (!raw || raw.length > 4000) return null;
  const auth = /^bearer\s+/i.test(raw) ? raw : `Bearer ${raw}`;
  return verifySupabaseBearer(auth, true);
}

async function verifyGoogleCredential(credential: string): Promise<VerifiedUser | null> {
  const token = credential.trim();
  const parts = token.split('.');
  if (parts.length !== 3 || token.length < 40 || token.length > 8192) return null;
  const [headerPart = '', payloadPart = '', signaturePart = ''] = parts;
  let headerJson: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    headerJson = JSON.parse(b64urlToBuffer(headerPart).toString('utf8')) as Record<string, unknown>;
    claims = JSON.parse(b64urlToBuffer(payloadPart).toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
  // RS256 only — alg confusion (none/HS256 with the public key)
  // dies here, before any key lookup.
  if (headerJson.alg !== 'RS256') return null;
  const kid = typeof headerJson.kid === 'string' ? headerJson.kid : '';
  if (!kid) return null;
  const key = await googleSigningKey(kid);
  if (!key) return null;
  let signatureOk = false;
  try {
    signatureOk = cryptoVerify(
      'sha256',
      Buffer.from(`${headerPart}.${payloadPart}`, 'utf8'),
      key,
      b64urlToBuffer(signaturePart),
    );
  } catch {
    return null;
  }
  if (!signatureOk) return null;
  // Claims, checked only after the signature proves them Google's.
  const iss = str(claims.iss, 100);
  if (iss !== 'accounts.google.com' && iss !== 'https://accounts.google.com') return null;
  // FAIL CLOSED: without a configured client id the audience
  // cannot be checked, so NO Google credential verifies.
  const clientId = googleClientIdFromEnv();
  if (!clientId || str(claims.aud, 200) !== clientId) return null;
  if (claims.email_verified !== true && String(claims.email_verified) !== 'true') return null;
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = Number(claims.exp);
  if (!Number.isFinite(exp) || exp <= nowSec) return null;
  const iat = Number(claims.iat);
  if (!Number.isFinite(iat) || iat > nowSec + 5 * 60) return null;
  const email = str(claims.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) return null;
  const sub = str(claims.sub, 80);
  if (!sub) return null;
  return {
    email,
    source: 'google',
    iat,
    sub,
    name: str(claims.name, 120) || undefined,
    picture: str(claims.picture, 500) || undefined,
  };
}

/**
 * Resolve the verified user for a request, or null. Supabase Bearer
 * first (strongest), then the Google credential from the parsed body
 * or header. `body` is the already-parsed JSON object, if any.
 */
const securityStateCache = new Map<string, { at: number; locked: boolean; validAfterMs: number }>();
export async function verifyUser(
  req: ApiRequest,
  body?: Record<string, unknown> | null,
): Promise<VerifiedUser | null> {
  const viaSupabase = await verifySupabaseBearer(header(req, 'authorization'));
  const credential =
    str(body?.credential ?? body?.googleCredential ?? body?.idToken, 4000) ||
    header(req, 'x-google-credential');
  const user = viaSupabase ?? (credential ? await verifyGoogleCredential(credential) : null);
  if (!user) return null;
  // Merchant instant revocation / freeze (degradable pre-SQL: table
  // absent -> read returns null -> allow; 10s cache bounds DB cost,
  // revoke-all also calls Supabase global logout for immediacy).
  try {
    const cached = securityStateCache.get(user.email);
    let locked = cached?.locked ?? false;
    let validAfterMs = cached?.validAfterMs ?? 0;
    if (!cached || Date.now() - cached.at > 10_000) {
      const mod = await import('./security-state.ts');
      const state = await mod.readUserSecurityState(user.email);
      locked = state?.locked ?? false;
      validAfterMs = state?.sessionsValidAfterMs ?? 0;
      securityStateCache.set(user.email, { at: Date.now(), locked, validAfterMs });
    }
    if (locked) return null;
    if (validAfterMs > 0 && user.iat !== undefined && user.iat * 1000 < validAfterMs) return null;
  } catch { /* degrade: never lock merchants out on state read */ }
  return user;
}

/**
 * Rows whose email column matches the normalized email, including
 * legacy mixed-case rows: exact eq on the lower-case form plus an
 * ilike (case-insensitive equality, LIKE wildcards in the address
 * escaped so a crafted email can never widen the match), deduped by
 * `idKey`. DB-23: paginated to completion in (created_at,id) order
 * — the old limit=100 (50 for referral stores) silently dropped
 * owners with more rows. `opts.limit` is now only the page size.
 * Never throws; a failed query yields the other query's rows.
 */
export async function fetchRowsByEmail(
  cfg: SupabaseConfig,
  table: string,
  emailColumn: string,
  email: string,
  opts: { select?: string; fallbackSelect?: string; order?: string; limit?: number; idKey?: string } = {},
): Promise<Record<string, unknown>[]> {
  const select = opts.select ?? '*';
  // tenant_stores' PK is tenant_id (no id column to tiebreak on).
  const order =
    opts.order ??
    (table === 'tenant_stores'
      ? 'created_at.desc,tenant_id.desc'
      : 'created_at.desc,id.desc');
  const pageSize = opts.limit ?? 1000;
  const escaped = email.replace(/[%_\\]/g, (c) => `\\${c}`);
  const basePaths = (sel: string) => [
    `${table}?select=${sel}&${emailColumn}=eq.${encodeURIComponent(email)}`,
    `${table}?select=${sel}&${emailColumn}=ilike.${encodeURIComponent(escaped)}`,
  ];
  let results = await Promise.all(
    basePaths(select).map((p) =>
      supabaseRestAllPages(cfg, p, { order, pageSize }),
    ),
  );
  // Schema-resilient: a select naming a not-yet-migrated column
  // (is_live, rejection_reason…) fails whole-query pre-migration —
  // retry once with the caller's NARROW core-column fallback
  // (never select=*: a whole-row retry would pull receipt/payment/
  // admin columns into memory for a public-facing lookup). Without
  // a fallbackSelect the read simply reports what it has.
  if (
    opts.fallbackSelect &&
    opts.fallbackSelect !== select &&
    results.every((r) => !r.complete && isSchemaError(r.result))
  ) {
    results = await Promise.all(
      basePaths(opts.fallbackSelect).map((p) =>
        supabaseRestAllPages(cfg, p, { order, pageSize }),
      ),
    );
  }
  const seen = new Set<string>();
  const rows: Record<string, unknown>[] = [];
  for (const result of results) {
    for (const row of result.rows) {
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

/**
 * VER-02: timeout that ABORTS the work. `factory` receives the
 * deadline signal and must forward it to fetch/provider calls
 * (email.ts does); on expiry the signal fires so in-flight
 * requests cancel instead of delivering after the caller recorded
 * a timeout. Resolves to `fallback` on expiry.
 */
export async function withTimeoutAbortable<T>(
  factory: (deadline: Deadline) => Promise<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  const deadline = createDeadline(ms);
  try {
    return await Promise.race([
      factory(deadline),
      new Promise<T>((resolve) => {
        if (deadline.signal.aborted) { resolve(fallback); return; }
        deadline.signal.addEventListener('abort', () => resolve(fallback), {
          once: true,
        });
      }),
    ]);
  } finally {
    deadline.dispose();
  }
}

export function waLink(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0020')) digits = digits.slice(2);
  if (digits.startsWith('01') && digits.length === 11) digits = `20${digits.slice(1)}`;
  return digits.length >= 10 ? `https://wa.me/${digits}` : '';
}
