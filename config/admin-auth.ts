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
