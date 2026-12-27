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
import { canonicalizeEmail } from '../../config/referral.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Kareem's sole admin mailbox (server-only; never import client-side).
// Env may mirror it, but a wrong env value can never widen admin.
const SOLE_ADMIN_OWNER_EMAIL = 'kelshafie8743@gmail.com';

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
  // Fail closed against misconfiguration: only the sole owner
  // mailbox is ever admin, even if Vercel env names another email.
  return EMAIL_RE.test(raw) && canonicalizeEmail(raw) === SOLE_ADMIN_OWNER_EMAIL
    ? SOLE_ADMIN_OWNER_EMAIL
    : SOLE_ADMIN_OWNER_EMAIL;
}

/** True when ADMIN_OWNER_EMAIL is set to a usable address. */
export const adminOwnerConfigured = (): boolean => adminOwnerEmail() !== '';

/**
 * Canonical form of the env owner email (Gmail dots/plus-aliases
 * and googlemail folded), or '' when unset/invalid.
 */
export function adminOwnerCanonicalEmail(): string {
  return canonicalizeEmail(adminOwnerEmail());
}

/**
 * True only for the env-configured owner email. Comparison is
 * CANONICAL on both sides (config/referral canonicalizeEmail):
 * a verified Google identity spelled with dots/a +tag, or an env
 * value spelled that way, still matches — the Google SSO bridge
 * must not lock the owner out over mailbox spelling. Non-Gmail
 * domains keep dots/tags significant (canonicalizeEmail only
 * folds Gmail), so this never widens beyond the same mailbox.
 * False for everything when the env var is unset — fail closed.
 */
export function isAdminOwnerEmail(email: string | null | undefined): boolean {
  const owner = adminOwnerCanonicalEmail();
  return (
    owner !== '' &&
    typeof email === 'string' &&
    canonicalizeEmail(email) === owner
  );
}
