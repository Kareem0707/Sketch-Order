// Sketch Order — admin request verification (Stage 1 M5,
// 2026-12-21). COOKIE ONLY.
//
// The single proof of platform-admin identity on /api/admin/* is
// the HttpOnly `sketch_admin_session` cookie minted by
// POST /api/admin/login (api/_lib/admin-session.ts): HMAC-SHA256
// signature, 4h absolute expiry, and LIVE session_version
// equality against admin_settings on every call.
//
// Removed proofs (do not re-add):
//   - `x-admin-session` header / Bearer v1 token (localStorage era)
//   - Supabase JWT for the owner email (a merchant-portal session
//     must never double as platform-admin access)
//   - Google credential presented directly to admin endpoints
//     (Google is a LOGIN method only; it mints the cookie)
//   - the ADMIN_SESSION_SECRET itself as a shared secret
// A request carrying only those is simply unauthenticated here.
//
// The owner email comes from the server env ADMIN_OWNER_EMAIL
// (api/_lib/admin-owner.ts) — never hardcoded, never returned to
// the client by this module. `email` in the ok result is for
// server-side actor/audit use only; handlers must not serialize
// it into a response body (Stage 1 S3: no admin email in any API).
import type { ApiRequest } from './server.ts';
import {
  adminSessionCookieValue,
  bumpAdminSessionVersion,
  isAdminSessionTokenShape,
  verifyAdminSessionTokenCurrent,
  type AdminSessionClaims,
} from './admin-session.ts';
import { bindingFor, isHardAnomaly } from './session-binding.ts';
import { logSecurityEvent } from './security-state.ts';
import { adminOwnerEmail, isAdminOwnerEmail } from './admin-owner.ts';

export { isAdminOwnerEmail };
/** Compat alias for older imports; same env-based owner check. */
export const isAdminEmail = isAdminOwnerEmail;

export type AdminAuthVia = 'admin-session-cookie';

export type VerifyAdminResult =
  | {
      ok: true;
      /** Owner email (server-side actor/audit only — never serialize). */
      email: string;
      via: AdminAuthVia;
      claims: AdminSessionClaims;
    }
  | {
      ok: false;
      email: null;
      via: null;
      claims: null;
      /** Machine-readable reason; safe to log, generic to clients. */
      reason:
        | 'no_credentials'
        | 'invalid_admin_session'
        | 'admin_not_configured';
    };

/**
 * Verify an admin API request from its session cookie.
 * Never throws; every failure is `{ ok: false, reason }`.
 * Fail closed when ADMIN_OWNER_EMAIL is unset: even a perfectly
 * signed cookie grants nothing until the owner env exists.
 */
export async function verifyAdminRequest(req: ApiRequest): Promise<VerifyAdminResult> {
  const owner = adminOwnerEmail();
  if (!owner) {
    return { ok: false, email: null, via: null, claims: null, reason: 'admin_not_configured' };
  }
  const cookieToken = adminSessionCookieValue(req);
  if (!cookieToken) {
    return { ok: false, email: null, via: null, claims: null, reason: 'no_credentials' };
  }
  if (!isAdminSessionTokenShape(cookieToken)) {
    return { ok: false, email: null, via: null, claims: null, reason: 'invalid_admin_session' };
  }
  const claims = await verifyAdminSessionTokenCurrent(cookieToken);
  if (claims && isHardAnomaly(claims, bindingFor(req))) {
    // Stolen-cookie replay from another country AND device family:
    // kill every admin session, audit, alert out-of-band.
    await bumpAdminSessionVersion().catch(() => ({ ok: false as const }));
    await logSecurityEvent('CRITICAL_SESSION_ANOMALY_REVOKED', 'admin', owner, {});
    void import('./security-alert.ts').then((m) =>
      m.sendSecurityAlert(req, owner, 'CRITICAL_SESSION_ANOMALY_REVOKED',
        'اتلغت جلسة الأدمن فورًا: الكوكي اتستخدم من دولة وجهاز مختلفين في نفس الوقت.', {}),
    ).catch(() => undefined);
    return { ok: false, email: null, via: null, claims: null, reason: 'invalid_admin_session' };
  }
  if (!claims) {
    return { ok: false, email: null, via: null, claims: null, reason: 'invalid_admin_session' };
  }
  return { ok: true, email: owner, via: 'admin-session-cookie', claims };
}
