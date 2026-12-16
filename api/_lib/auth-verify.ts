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
//   3. x-admin-session shared secret — server-to-server tooling.
//      Honoured ONLY when ADMIN_SESSION_SECRET (or ADMIN_API_SECRET)
//      is set and the header matches it (constant-time). With no
//      secret configured the header grants NOTHING. The actor is
//      always the platform admin; an x-admin-email naming anyone
//      else is ignored (never widens access).
import { PLATFORM_ADMIN_EMAIL, isPlatformAdminEmail } from '../../config/admin-auth.ts';
import { env, header, type ApiRequest } from './server.ts';
import {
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

/** Constant-time string compare (lengths leak, contents do not). */
function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function adminSessionSecret(): string {
  const e = env();
  return (e.ADMIN_SESSION_SECRET || e.ADMIN_API_SECRET || '').trim();
}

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

  // 1) HMAC session token (login-minted), either header.
  for (const candidate of [sessionHeader, bearer]) {
    if (candidate && isAdminSessionTokenShape(candidate)) {
      // SEC-7/29: sv must equal admin_settings session_version
      // (password change / logout revoke every outstanding token).
      const claims = await verifyAdminSessionTokenCurrent(candidate);
      if (!claims) {
        return { ok: false, email: null, via: null, reason: 'invalid_admin_session_token' };
      }
      return { ok: true, email: PLATFORM_ADMIN_EMAIL, via: 'admin-session-token' };
    }
  }

  // 2) Supabase JWT (browser admin session).
  if (bearer.length > 20) {
    return verifySupabaseJwt(bearer);
  }

  // 3) x-admin-session shared secret (tooling / server-to-server).
  if (sessionHeader) {
    const secret = adminSessionSecret();
    if (!secret) {
      return { ok: false, email: null, via: null, reason: 'admin_session_not_configured' };
    }
    if (!timingSafeEqualStr(sessionHeader, secret)) {
      return { ok: false, email: null, via: null, reason: 'invalid_admin_session' };
    }
    return { ok: true, email: PLATFORM_ADMIN_EMAIL, via: 'x-admin-session' };
  }

  return { ok: false, email: null, via: null, reason: 'no_credentials' };
}
