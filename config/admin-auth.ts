// Sketch Order — CLIENT-SAFE admin constants (Stage 1, 2026-12-21).
//
// This module is imported by the frontend bundle, so it must NEVER
// carry the platform-admin email (or any secret): the owner email
// lives only in the server env ADMIN_OWNER_EMAIL and is read by
// api/_lib/admin-owner.ts. The client learns "am I the admin?"
// exclusively from GET /api/admin/session (HttpOnly cookie state),
// never by comparing emails in the browser.
//
// What remains here is naming only: the session cookie name and
// the legacy localStorage/sessionStorage key spellings the client
// must WIPE on boot / account switch (Stage 1 M5c: the old
// localStorage HMAC token is dead — the cookie is the only
// credential, and it is HttpOnly so JS can neither read nor
// store it).

/** HttpOnly admin session cookie (set/cleared by the API only). */
export const ADMIN_SESSION_COOKIE_NAME = 'sketch_admin_session';

/** Pre-Stage-1 cookie spelling; the API expires it on login/logout. */
export const LEGACY_ADMIN_COOKIE_NAMES = ['sk_admin_session'] as const;

/**
 * Legacy web-storage keys from the localStorage-token era. The
 * client deletes every one of these from BOTH localStorage and
 * sessionStorage on boot and on account switch; nothing reads
 * them any more.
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
