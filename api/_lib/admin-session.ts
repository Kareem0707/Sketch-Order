// Sketch Order — HMAC-SHA256 admin session token (M4, 2026-12-13).
//
// POST /api/admin/login mints this token after the cloud credential
// check; api/_lib/auth-verify.ts verifyAdminRequest() (and
// server.ts verifyAdmin()) verify it on every /api/admin/* call.
// Format: v1.<base64url(JSON {email,iat,exp,sv})>.<base64url(HMAC)>
// SEC-7/29 (Wave 2): TTL is 12h (was 30 days) and `sv` is the admin
// session_version (admin_settings key 'admin_session_version').
// Password change and logout bump the version, instantly revoking
// every outstanding token. Legacy tokens without sv are rejected.
// The signature covers "v1.<payload>" so no field can be edited.
//
// Signing secret (F3, server env only, never returned):
// ADMIN_SESSION_SECRET (or legacy ADMIN_API_SECRET) ONLY, >= 32
// chars. There is deliberately NO service-role-derived fallback:
// a leaked/rotated DB key must never double as the session signer,
// and the secret itself is never accepted as a bearer credential
// (auth-verify.ts). Unset/short => minting/verifying fail closed.
// ⚠️ ENV FLAG: set ADMIN_SESSION_SECRET in Vercel (Production)
// before/with this deploy or admin login mints nothing.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isPlatformAdminEmail } from '../../config/admin-auth.ts';
import {
  env,
  supabaseRest,
  supabaseServiceConfig,
  type SupabaseConfig,
} from './server.ts';

export const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const ADMIN_SESSION_VERSION_KEY = 'admin_session_version';

export interface AdminSessionClaims {
  email: string;
  iat: number;
  exp: number;
  /** Session version at mint time; must equal the stored version. */
  sv: number;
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

/** HttpOnly session cookie (F3): login sets it, logout clears it,
 *  verifyAdminRequest accepts it. The localStorage token remains
 *  only as the UI gate copy until the gate reads cookie state. */
export const ADMIN_SESSION_COOKIE = 'sk_admin_session';
export const adminSessionCookieHeader = (token: string): string =>
  `${ADMIN_SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/api; Max-Age=${ADMIN_SESSION_TTL_MS / 1000}`;
export const adminSessionClearCookieHeader = (): string =>
  `${ADMIN_SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/api; Max-Age=0`;

const b64url = (buf: Buffer): string =>
  buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function sign(payloadSegment: string, secret: string): string {
  return b64url(createHmac('sha256', secret).update(`v1.${payloadSegment}`).digest());
}

/** Mint a token for the platform admin, or null when unconfigured. */
export function mintAdminSessionToken(
  email: string,
  sessionVersion: number,
  now: number = Date.now(),
  secretOverride?: string,
): { token: string; expiresAt: string } | null {
  if (!isPlatformAdminEmail(email)) return null;
  if (!Number.isInteger(sessionVersion) || sessionVersion < 0) return null;
  const secret = secretOverride ?? signingSecret();
  if (!secret) return null;
  const claims: AdminSessionClaims = {
    email: email.trim().toLowerCase(),
    iat: now,
    exp: now + ADMIN_SESSION_TTL_MS,
    sv: sessionVersion,
  };
  const payload = b64url(Buffer.from(JSON.stringify(claims), 'utf8'));
  return {
    token: `v1.${payload}.${sign(payload, secret)}`,
    expiresAt: new Date(claims.exp).toISOString(),
  };
}

export const isAdminSessionTokenShape = (value: string): boolean =>
  /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value.trim());

/**
 * Verify signature (constant-time), expiry and the single-admin
 * email lock. Returns the claims or null — never throws, never
 * trusts the payload before the HMAC checks out.
 */
export function verifyAdminSessionToken(
  token: string,
  now: number = Date.now(),
  secretOverride?: string,
): AdminSessionClaims | null {
  try {
    const parts = token.trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'v1') return null;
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
    if (!isPlatformAdminEmail(claims.email)) return null;
    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || claims.exp <= now) return null;
    if (typeof claims.iat !== 'number' || !Number.isFinite(claims.iat) || claims.iat > now + 5 * 60 * 1000) return null;
    // Legacy (pre-Wave-2) tokens carry no sv: revoked by design.
    if (typeof claims.sv !== 'number' || !Number.isInteger(claims.sv) || claims.sv < 0) return null;
    return {
      email: (claims.email as string).trim().toLowerCase(),
      iat: claims.iat,
      exp: claims.exp,
      sv: claims.sv,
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
 * session_version equality against admin_settings. Fail closed:
 * unreadable version, mismatch, or legacy token all answer null.
 * (Supabase-JWT admin auth remains available in auth-verify when
 * the service config needed for this read is missing.)
 */
export async function verifyAdminSessionTokenCurrent(
  token: string,
): Promise<AdminSessionClaims | null> {
  const claims = verifyAdminSessionToken(token);
  if (!claims) return null;
  const current = await readAdminSessionVersion();
  if (!current.ok || current.version !== claims.sv) return null;
  return claims;
}
