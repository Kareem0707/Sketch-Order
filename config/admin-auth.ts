// Sketch Order — platform-admin identity, SINGLE SOURCE (M3,
// 2026-12-13). Imported by the frontend (Navbar / gate / portal /
// OwnerAdminPage) AND the /api functions (api/_lib/auth-verify.ts,
// server.ts) so the lock can never drift between layers.
//
// Per Kareem's M3 spec the platform admin is kelshafie8743@gmail.com
// ONLY. karimo07zsc@gmail.com deliberately loses platform-admin
// access (it remains a normal merchant/customer account, and the
// Resend owner-copy recipient in api/_lib/email.ts — that copy is an
// email-delivery workaround, not admin access). Merchant/customer
// flows are untouched: a store owner still enters their own portal
// by owner_email match, whoever they are.

export const PLATFORM_ADMIN_EMAIL = 'kelshafie8743@gmail.com';

/** True only for the one platform-admin email (case/space-proof). */
export const isPlatformAdminEmail = (
  email: string | null | undefined,
): boolean =>
  typeof email === 'string' &&
  email.trim().toLowerCase() === PLATFORM_ADMIN_EMAIL;

/**
 * CODE-1 (Wave 2): the ONE admin-session storage key, shared by the
 * gate (mint/store), googleAuthService (wipe on account switch) and
 * every reader. Before this, clearAdminSessionStorage removed the
 * legacy 'sketch_admin_token' while the gate stored the HMAC token
 * under 'sketch_admin_session_token', so the token survived an
 * account switch and revived the admin panel for the next account.
 */
export const ADMIN_SESSION_STORAGE_KEY = 'sketch_admin_session_token';
export const ADMIN_AUTH_FLAG_STORAGE_KEY = 'sketch_admin_authenticated';
export const ADMIN_EMAIL_STORAGE_KEY = 'sketch_admin_email';
export const ADMIN_AUTH_EXPIRES_STORAGE_KEY = 'sketch_admin_auth_expires';
/** Pre-CODE-1 key spellings that must also be wiped (never read). */
export const LEGACY_ADMIN_SESSION_STORAGE_KEYS = ['sketch_admin_token'] as const;
/** Every key a full admin-session wipe removes from BOTH storages. */
export const ADMIN_SESSION_STORAGE_KEYS = [
  ADMIN_SESSION_STORAGE_KEY,
  ADMIN_AUTH_FLAG_STORAGE_KEY,
  ADMIN_EMAIL_STORAGE_KEY,
  ADMIN_AUTH_EXPIRES_STORAGE_KEY,
  ...LEGACY_ADMIN_SESSION_STORAGE_KEYS,
] as const;
