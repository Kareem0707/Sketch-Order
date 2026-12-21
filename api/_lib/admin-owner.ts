// Sketch Order — platform-admin owner identity (Stage 1 S3b,
// 2026-12-21). SERVER ONLY: this module reads process env and must
// never be imported by src/** or config/** (client bundle).
//
// The ONE platform admin is whoever ADMIN_OWNER_EMAIL names in the
// server env (Vercel Production + Preview + local .env). There is
// deliberately NO hardcoded fallback address anywhere in api/ or
// config/: when the env var is unset/invalid, adminOwnerEmail()
// returns '' and every owner check fails closed — in production
// AND locally — so a missing env can never silently re-open the
// panel to a baked-in address.
// ⚠️ ENV FLAG: set ADMIN_OWNER_EMAIL in Vercel before/with this
// deploy or admin login/session answer env-not-configured.
import { env } from './server.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** True in the deployed production environment. */
export function isProductionEnv(): boolean {
  const e = env();
  return e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production';
}

/**
 * The configured owner email (trimmed, lower-cased), or '' when
 * ADMIN_OWNER_EMAIL is unset or not email-shaped. Never returns a
 * default: unset means "no admin exists" (fail closed).
 */
export function adminOwnerEmail(): string {
  const raw = (env().ADMIN_OWNER_EMAIL || '').trim().toLowerCase();
  return EMAIL_RE.test(raw) ? raw : '';
}

/** True when ADMIN_OWNER_EMAIL is set to a usable address. */
export const adminOwnerConfigured = (): boolean => adminOwnerEmail() !== '';

/**
 * True only for the env-configured owner email (case/space-proof).
 * False for everything when the env var is unset — fail closed.
 */
export function isAdminOwnerEmail(email: string | null | undefined): boolean {
  const owner = adminOwnerEmail();
  return (
    owner !== '' &&
    typeof email === 'string' &&
    email.trim().toLowerCase() === owner
  );
}
