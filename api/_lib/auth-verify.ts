// Sketch Order — admin request verification (M1 cloud-sync overhaul,
// 2026-12-13).
//
// verifyAdminRequest(req) accepts exactly two proofs, fail-closed:
//
//   1. Supabase JWT — `Authorization: Bearer <access_token>` whose
//      verified user email is a platform admin (ADMIN_EMAILS, the
//      same two emails every RLS policy checks). The token is
//      verified against Supabase Auth (auth.getUser), never decoded
//      and trusted locally.
//
//   2. x-admin-session — a shared-secret header for server-to-server
//      / tooling calls that have no browser session. It is honoured
//      ONLY when ADMIN_SESSION_SECRET (or ADMIN_API_SECRET) is set in
//      the server env and the header matches it (constant-time
//      compare). With no secret configured the header grants
//      NOTHING — sending `x-admin-session: anything` is not a login.
//      An optional `x-admin-email` header names which admin is
//      acting; it is accepted only if it is in ADMIN_EMAILS,
//      otherwise the result email is null (via still reports
//      'x-admin-session').
//
// This complements server.ts verifyAdmin() (JWT-only, returns the
// email or null) — existing endpoints keep using that; new endpoints
// that also accept the session secret use this and branch on `via`.
import { ADMIN_EMAILS, env, header, type ApiRequest } from './server.ts';
import {
  createSupabaseAdminClient,
  createSupabaseAnonClient,
} from './supabase-admin.ts';

export { ADMIN_EMAILS };

export type AdminAuthVia = 'supabase-jwt' | 'x-admin-session';

export type VerifyAdminResult =
  | { ok: true; email: string | null; via: AdminAuthVia }
  | {
      ok: false;
      email: null;
      via: null;
      /** Machine-readable reason; safe to return in a 401/403 body. */
      reason:
        | 'no_credentials'
        | 'invalid_jwt'
        | 'not_admin'
        | 'admin_session_not_configured'
        | 'invalid_admin_session'
        | 'supabase_not_configured';
    };

export const isAdminEmail = (email: string | null | undefined): boolean =>
  Boolean(email) && ADMIN_EMAILS.includes((email as string).trim().toLowerCase());

/** Constant-time string compare (lengths leak, contents do not). */
function timingSafeEqual(a: string, b: string): boolean {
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
    if (!isAdminEmail(email)) {
      return { ok: false, email: null, via: null, reason: 'not_admin' };
    }
    return { ok: true, email, via: 'supabase-jwt' };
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
  // 1) Supabase JWT (browser admin session).
  const auth = header(req, 'authorization').trim();
  if (auth.toLowerCase().startsWith('bearer ') && auth.length > 20) {
    return verifySupabaseJwt(auth.slice(7).trim());
  }

  // 2) x-admin-session shared secret (tooling / server-to-server).
  const session = header(req, 'x-admin-session').trim();
  if (session) {
    const secret = adminSessionSecret();
    if (!secret) {
      return { ok: false, email: null, via: null, reason: 'admin_session_not_configured' };
    }
    if (!timingSafeEqual(session, secret)) {
      return { ok: false, email: null, via: null, reason: 'invalid_admin_session' };
    }
    const claimed = header(req, 'x-admin-email').trim().toLowerCase();
    return {
      ok: true,
      email: isAdminEmail(claimed) ? claimed : null,
      via: 'x-admin-session',
    };
  }

  return { ok: false, email: null, via: null, reason: 'no_credentials' };
}
