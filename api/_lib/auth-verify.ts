// Sketch Order — admin request verification (M3+M4, 2026-12-13).
//
// SINGLE-ADMIN LOCK: the only platform admin is
// kelshafie8743@gmail.com (config/admin-auth.ts). Every other
// authenticated email — karimo07zsc@gmail.com included — is
// 'not_admin' here and gets 403 from /api/admin/*.
//
// verifyAdminRequest(req) accepts exactly three proofs, fail-closed:
//
//   1. HMAC session token — minted by POST /api/admin/login after
//      the cloud-credential check (api/_lib/admin-session.ts).
//      Sent as `x-admin-session: v1.…` or `Authorization: Bearer v1.…`.
//      Signature + expiry + admin email are all verified.
//
//   2. Supabase JWT — `Authorization: Bearer <access_token>` whose
//      verified user email IS the platform admin. Verified against
//      Supabase Auth (auth.getUser), never decoded and trusted.
//
//   The ADMIN_SESSION_SECRET itself is NEVER a credential (F3):
//   it only signs tokens. A raw secret in any header grants
//   nothing. The HttpOnly sk_admin_session cookie set at login is
//   accepted as the same v1 token proof as the headers.
import { PLATFORM_ADMIN_EMAIL, isPlatformAdminEmail } from '../../config/admin-auth.ts';
import { header, type ApiRequest } from './server.ts';
import {
  ADMIN_SESSION_COOKIE,
  isAdminSessionTokenShape,
  verifyAdminSessionTokenCurrent,
} from './admin-session.ts';
import {
  createSupabaseAdminClient,
  createSupabaseAnonClient,
} from './supabase-admin.ts';

export { PLATFORM_ADMIN_EMAIL, isPlatformAdminEmail };
/** Compat: the admin list now has exactly one member. */
export const ADMIN_EMAILS = [PLATFORM_ADMIN_EMAIL];

export type AdminAuthVia = 'admin-session-token' | 'supabase-jwt' | 'x-admin-session';

export type VerifyAdminResult =
  | { ok: true; email: string; via: AdminAuthVia }
  | {
      ok: false;
      email: null;
      via: null;
      /** Machine-readable reason; safe to return in a 401/403 body. */
      reason:
        | 'no_credentials'
        | 'invalid_jwt'
        | 'not_admin'
        | 'invalid_admin_session_token'
        | 'admin_session_not_configured'
        | 'invalid_admin_session'
        | 'supabase_not_configured';
    };

export const isAdminEmail = isPlatformAdminEmail;

async function verifySupabaseJwt(token: string): Promise<VerifyAdminResult> {
  // Prefer the anon client for token verification (least privilege);
  // the service client is the fallback when only it is configured.
  const client = createSupabaseAnonClient() ?? createSupabaseAdminClient();
  if (!client) {
    return { ok: false, email: null, via: null, reason: 'supabase_not_configured' };
  }
  try {
    const { data, error } = await client.auth.getUser(token);
    const email = (data?.user?.email ?? '').trim().toLowerCase();
    if (error || !email) {
      return { ok: false, email: null, via: null, reason: 'invalid_jwt' };
    }
    if (!isPlatformAdminEmail(email)) {
      return { ok: false, email: null, via: null, reason: 'not_admin' };
    }
    return { ok: true, email: PLATFORM_ADMIN_EMAIL, via: 'supabase-jwt' };
  } catch {
    return { ok: false, email: null, via: null, reason: 'invalid_jwt' };
  }
}

/**
 * Verify an admin API request. Signature:
 *   verifyAdminRequest(req: ApiRequest): Promise<VerifyAdminResult>
 * Never throws; every failure is `{ ok: false, reason }`.
 */
export async function verifyAdminRequest(req: ApiRequest): Promise<VerifyAdminResult> {
  const auth = header(req, 'authorization').trim();
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const sessionHeader = header(req, 'x-admin-session').trim();
  const cookieToken =
    header(req, 'cookie')
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${ADMIN_SESSION_COOKIE}=`))
      ?.slice(ADMIN_SESSION_COOKIE.length + 1)
      .trim() ?? '';

  // 1) HMAC session token (login-minted), header or HttpOnly cookie.
  // Phase 1.5: an INVALID/stale session token (e.g. minted before a
  // password change bumped session_version) must not short-circuit
  // a request that ALSO carries a valid Supabase JWT for the admin
  // — fall through to JWT verification, fail only if that fails too.
  let sawInvalidSessionToken = false;
  for (const candidate of [sessionHeader, bearer, cookieToken]) {
    if (candidate && isAdminSessionTokenShape(candidate)) {
      // SEC-7/29: sv must equal admin_settings session_version
      // (password change / logout revoke every outstanding token).
      const claims = await verifyAdminSessionTokenCurrent(candidate);
      if (!claims) {
        sawInvalidSessionToken = true;
        continue;
      }
      return { ok: true, email: PLATFORM_ADMIN_EMAIL, via: 'admin-session-token' };
    }
  }

  // 2) Supabase JWT (browser admin session).
  if (bearer.length > 20 && !isAdminSessionTokenShape(bearer)) {
    return verifySupabaseJwt(bearer);
  }
  if (sawInvalidSessionToken) {
    return { ok: false, email: null, via: null, reason: 'invalid_admin_session_token' };
  }

  // F3: a non-token x-admin-session value (e.g. the raw signing
  // secret) is not a credential — fail closed, grant nothing.
  if (sessionHeader || cookieToken) {
    return { ok: false, email: null, via: null, reason: 'invalid_admin_session' };
  }

  return { ok: false, email: null, via: null, reason: 'no_credentials' };
}
