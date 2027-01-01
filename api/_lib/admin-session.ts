// Sketch Order — HMAC-SHA256 admin session cookie (Stage 1 M5,
// 2026-12-21; supersedes the M4 localStorage token).
//
// POST /api/admin/login mints this token after the credential
// check and returns it ONLY as an HttpOnly cookie — never in the
// JSON body, never readable by JS:
//   sketch_admin_session=<token>; HttpOnly; Secure;
//   SameSite=Strict; Path=/api; Max-Age=14400   (4h absolute)
// Secure is omitted ONLY for a localhost/127.0.0.1 Host outside
// production over plain http (local dev); every other request —
// production included, whatever Host claims — gets Secure.
//
// Format: v2.<base64url(JSON claims)>.<base64url(HMAC-SHA256)>
// Claims are exactly { sub, session_version, iat, exp } with
// iat/exp in epoch SECONDS and sub the fixed string
// 'platform-admin' (no email in the token). Legacy v1 tokens
// ({email,iat,exp,sv}, localStorage/header era) are REJECTED by
// shape: old copies die with this deploy, by design.
// session_version mirrors admin_settings 'admin_session_version';
// logout (sign-out-all) and password change bump it, instantly
// revoking every outstanding cookie. The signature covers
// "v2.<payload>" so no field can be edited.
//
// Signing secret (server env only, never returned):
// ADMIN_SESSION_SECRET (or legacy ADMIN_API_SECRET) ONLY, >= 32
// chars. No service-role-derived fallback, and the secret itself
// is never accepted as a credential. Unset/short => minting and
// verifying fail closed.
// ⚠️ ENV FLAG: ADMIN_SESSION_SECRET (>=32 chars) must be set in
// Vercel before/with this deploy or admin login mints nothing.
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  env,
  header,
  supabaseRest,
  supabaseServiceConfig,
  type ApiRequest,
  type SupabaseConfig,
} from './server.ts';
import { isProductionEnv } from './admin-owner.ts';

export const ADMIN_SESSION_TTL_SEC = 4 * 60 * 60; // 14400, absolute
export const ADMIN_SESSION_TTL_MS = ADMIN_SESSION_TTL_SEC * 1000;
export const ADMIN_SESSION_VERSION_KEY = 'admin_session_version';
export const ADMIN_SESSION_SUBJECT = 'platform-admin';

export type AdminAuthMethod = 'google_sso' | 'google_gate' | 'password';

export interface AdminSessionClaims {
  sub: typeof ADMIN_SESSION_SUBJECT;
  /** Session version at mint time; must equal the stored version. */
  session_version: number;
  /** Issued-at, epoch seconds. */
  iat: number;
  /** Expiry, epoch seconds (iat + 14400 at mint). */
  exp: number;
  /**
   * How this session was minted. 'google_sso' = seamless bridge
   * (POST /api/auth/exchange-session / roles self-heal from a
   * verified Google identity, no gate/Turnstile). Absent on
   * pre-bridge tokens — still valid until expiry/version bump.
   */
  auth_method?: AdminAuthMethod;
  /** Anti-infostealer binding (cc country, ua family hash). */
  cc?: string;
  ua?: string;
}

function signingSecret(): string {
  const e = env();
  const explicit = (e.ADMIN_SESSION_SECRET || e.ADMIN_API_SECRET || '').trim();
  // Fail closed: no fallback derivation from any other credential.
  return explicit.length >= 32 ? explicit : '';
}

/** True when the dedicated signing secret is configured (health). */
export const adminSessionSecretConfigured = (): boolean =>
  signingSecret().length >= 32;

// ---------------------------------------------------------------------------
// Cookie headers
// ---------------------------------------------------------------------------

export const ADMIN_SESSION_COOKIE = 'sketch_admin_session';
/** Pre-Stage-1 cookie spelling, expired alongside every set/clear. */
export const LEGACY_ADMIN_SESSION_COOKIE = 'sk_admin_session';

/**
 * Secure is dropped only when ALL of: non-production env, Host is
 * localhost/127.0.0.1/[::1] (any port), and the request did not
 * arrive over https (x-forwarded-proto). A spoofed localhost Host
 * in production therefore still gets Secure.
 */
function cookieSecureAttr(req: ApiRequest): string {
  if (isProductionEnv()) return '; Secure';
  const proto = header(req, 'x-forwarded-proto').split(',')[0]?.trim().toLowerCase();
  if (proto === 'https') return '; Secure';
  const host = header(req, 'host').trim().toLowerCase();
  const hostname = host.startsWith('[')
    ? host.slice(0, host.indexOf(']') + 1)
    : host.split(':')[0] ?? '';
  const isLocal =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  return isLocal ? '' : '; Secure';
}

const cookieAttrs = (req: ApiRequest, maxAgeSec: number): string =>
  `; HttpOnly${cookieSecureAttr(req)}; SameSite=Strict; Path=/api; Max-Age=${maxAgeSec}`;

/**
 * Set-Cookie values for a fresh login: the new session cookie plus
 * an expiry for the legacy cookie name. Pass the ARRAY to
 * res.setHeader('Set-Cookie', [...]) — never comma-join.
 */
export function adminSessionCookieHeaders(req: ApiRequest, token: string): string[] {
  return [
    `${ADMIN_SESSION_COOKIE}=${token}${cookieAttrs(req, ADMIN_SESSION_TTL_SEC)}`,
    `${LEGACY_ADMIN_SESSION_COOKIE}=${cookieAttrs(req, 0)}`,
  ];
}

/** Set-Cookie values expiring both cookie spellings (logout). */
export function adminSessionClearCookieHeaders(req: ApiRequest): string[] {
  return [
    `${ADMIN_SESSION_COOKIE}=${cookieAttrs(req, 0)}`,
    `${LEGACY_ADMIN_SESSION_COOKIE}=${cookieAttrs(req, 0)}`,
  ];
}

/** The session cookie value riding on a request, or ''. */
export function adminSessionCookieValue(req: ApiRequest): string {
  const raw = header(req, 'cookie');
  if (!raw) return '';
  for (const part of raw.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${ADMIN_SESSION_COOKIE}=`)) {
      return trimmed.slice(ADMIN_SESSION_COOKIE.length + 1).trim();
    }
  }
  return '';
}

// ---------------------------------------------------------------------------
// Mint / verify
// ---------------------------------------------------------------------------

const b64url = (buf: Buffer): string =>
  buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function sign(payloadSegment: string, secret: string): string {
  return b64url(createHmac('sha256', secret).update(`v2.${payloadSegment}`).digest());
}

/**
 * Mint a session token for the platform admin, or null when the
 * signing secret is unconfigured. The caller has already proven
 * the credential (password/Google) against ADMIN_OWNER_EMAIL.
 */
export function mintAdminSessionToken(
  sessionVersion: number,
  now: number = Date.now(),
  secretOverride?: string,
  authMethod?: AdminAuthMethod,
  binding?: { cc: string; ua: string },
): { token: string; expiresAt: string } | null {
  if (!Number.isInteger(sessionVersion) || sessionVersion < 0) return null;
  const secret = secretOverride ?? signingSecret();
  if (!secret) return null;
  const iat = Math.floor(now / 1000);
  const claims: AdminSessionClaims = {
    sub: ADMIN_SESSION_SUBJECT,
    session_version: sessionVersion,
    iat,
    exp: iat + ADMIN_SESSION_TTL_SEC,
    ...(authMethod ? { auth_method: authMethod } : {}),
    ...(binding ? { cc: binding.cc, ua: binding.ua } : {}),
  };
  const payload = b64url(Buffer.from(JSON.stringify(claims), 'utf8'));
  return {
    token: `v2.${payload}.${sign(payload, secret)}`,
    expiresAt: new Date(claims.exp * 1000).toISOString(),
  };
}

export const isAdminSessionTokenShape = (value: string): boolean =>
  /^v2\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value.trim());

/**
 * Verify signature (constant-time), claim shape and expiry.
 * Returns the claims or null — never throws, never trusts the
 * payload before the HMAC checks out. Legacy v1/{email,sv}
 * tokens fail the shape/sub checks and are dead.
 */
export function verifyAdminSessionToken(
  token: string,
  now: number = Date.now(),
  secretOverride?: string,
): AdminSessionClaims | null {
  try {
    const parts = token.trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'v2') return null;
    const secret = secretOverride ?? signingSecret();
    if (!secret) return null;
    const payloadPart = parts[1] ?? '';
    const expected = Buffer.from(sign(payloadPart, secret), 'utf8');
    const presented = Buffer.from(parts[2] ?? '', 'utf8');
    if (expected.length !== presented.length) return null;
    if (!timingSafeEqual(expected, presented)) return null;
    const payloadJson = Buffer.from(
      payloadPart.replace(/-/g, '+').replace(/_/g, '/'),
      'base64',
    ).toString('utf8');
    const claims = JSON.parse(payloadJson) as Partial<AdminSessionClaims>;
    if (claims.sub !== ADMIN_SESSION_SUBJECT) return null;
    const nowSec = Math.floor(now / 1000);
    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || claims.exp <= nowSec) return null;
    if (typeof claims.iat !== 'number' || !Number.isFinite(claims.iat) || claims.iat > nowSec + 5 * 60) return null;
    // Absolute 4h cap: a token claiming a longer life than the TTL
    // (even correctly signed by a future bug) is not honoured.
    if (claims.exp - claims.iat > ADMIN_SESSION_TTL_SEC) return null;
    if (
      typeof claims.session_version !== 'number' ||
      !Number.isInteger(claims.session_version) ||
      claims.session_version < 0
    ) {
      return null;
    }
    const authMethod =
      claims.auth_method === 'google_sso' ||
      claims.auth_method === 'google_gate' ||
      claims.auth_method === 'password'
        ? claims.auth_method
        : undefined;
    return {
      sub: ADMIN_SESSION_SUBJECT,
      session_version: claims.session_version,
      iat: claims.iat,
      exp: claims.exp,
      ...(authMethod ? { auth_method: authMethod } : {}),
      ...(typeof claims.cc === 'string' ? { cc: claims.cc } : {}),
      ...(typeof claims.ua === 'string' ? { ua: claims.ua } : {}),
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Session version (admin_settings.admin_session_version = {version})
// ---------------------------------------------------------------------------

const versionOf = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  if (value && typeof value === 'object') {
    const v = (value as Record<string, unknown>).version;
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0) return v;
  }
  return null;
};

/**
 * Current stored session version. Absent row = 0 (pre-migration
 * state; login mints sv=0 and the first bump creates the row).
 * { ok:false } = unreadable/corrupt/unconfigured — callers that
 * verify tokens must fail closed on it.
 */
export async function readAdminSessionVersion(
  cfg?: SupabaseConfig | null,
): Promise<{ ok: true; version: number } | { ok: false }> {
  const config = cfg ?? supabaseServiceConfig();
  if (!config) return { ok: false };
  const res = await supabaseRest(
    config,
    `admin_settings?key=eq.${ADMIN_SESSION_VERSION_KEY}&select=key,value&limit=1`,
    {},
    5000,
  );
  if (!res.ok) return { ok: false };
  const rows = Array.isArray(res.data) ? (res.data as Record<string, unknown>[]) : [];
  if (!rows.length) return { ok: true, version: 0 };
  const version = versionOf(rows[0]?.value);
  return version === null ? { ok: false } : { ok: true, version };
}

/**
 * Atomically increment the session version (revokes all tokens).
 * Primary: bump_admin_session_version RPC (Wave 2 SQL). Fallback
 * pre-SQL: compare-and-swap PATCH on the exact current jsonb value
 * (insert when absent), retried — a lost race re-reads and retries,
 * so concurrent bumps never collapse into one.
 */
export async function bumpAdminSessionVersion(
  cfg?: SupabaseConfig | null,
): Promise<{ ok: true; version: number } | { ok: false }> {
  const config = cfg ?? supabaseServiceConfig();
  if (!config) return { ok: false };
  const rpc = await supabaseRest(
    config,
    'rpc/bump_admin_session_version',
    { method: 'POST', body: '{}' },
    5000,
  );
  if (rpc.ok) {
    const raw: unknown = Array.isArray(rpc.data) ? rpc.data[0] : rpc.data;
    const version =
      typeof raw === 'number' ? raw : versionOf(raw);
    if (version !== null && Number.isInteger(version) && version > 0) {
      return { ok: true, version };
    }
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const current = await readAdminSessionVersion(config);
    if (!current.ok) return { ok: false };
    const next = current.version + 1;
    if (current.version === 0) {
      // Row may be absent OR hold {version:0}: try insert-ignore,
      // then CAS either way on the next loop if it already existed.
      const insert = await supabaseRest(
        config,
        'admin_settings?on_conflict=key',
        {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
          body: JSON.stringify({
            key: ADMIN_SESSION_VERSION_KEY,
            value: { version: next },
          }),
        },
        5000,
      );
      if (insert.ok && Array.isArray(insert.data) && insert.data.length) {
        return { ok: true, version: next };
      }
      if (!insert.ok) return { ok: false };
      // Row existed with version 0 — fall through to CAS below.
    }
    const cas = await supabaseRest(
      config,
      `admin_settings?key=eq.${ADMIN_SESSION_VERSION_KEY}&value=eq.${encodeURIComponent(
        JSON.stringify({ version: current.version }),
      )}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ value: { version: next } }),
      },
      5000,
    );
    if (cas.ok && Array.isArray(cas.data) && cas.data.length) {
      return { ok: true, version: next };
    }
    if (!cas.ok) return { ok: false };
    // Lost the race: loop re-reads the winner's version.
  }
  return { ok: false };
}

/**
 * Full token verification for admin API calls: HMAC + expiry +
 * LIVE session_version equality against admin_settings (read on
 * every call — no caching, so a bump revokes instantly). Fail
 * closed: unreadable version, mismatch, or legacy token all
 * answer null. There is no second admin proof to fall back to.
 */
export async function verifyAdminSessionTokenCurrent(
  token: string,
): Promise<AdminSessionClaims | null> {
  const claims = verifyAdminSessionToken(token);
  if (!claims) return null;
  const current = await readAdminSessionVersion();
  if (!current.ok || current.version !== claims.session_version) return null;
  return claims;
}
