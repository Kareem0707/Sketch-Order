// Sketch Order — seamless Google SSO -> admin session bridge
// (Worker D Module 2, 2026-12-23).
//
// The owner signs in with Google once (navbar GIS or merchant
// portal Supabase OAuth) and the platform recognises him as admin
// WITHOUT the secret gate / Turnstile / password: a verified
// Google identity whose canonical email equals ADMIN_OWNER_EMAIL
// (server env only) is exchanged for the same HttpOnly
// sketch_admin_session cookie the gate login mints
// (auth_method='google_sso', bound to the live session_version).
//
// Two proof paths, both verified server-side, never
// decode-and-trust:
//   A. GIS id_token — RS256/JWKS iss/aud/exp/email_verified
//      (verifyGoogleIdToken, api/_lib/server.ts).
//   B. Supabase access_token — GET /auth/v1/user + provider
//      google + email confirmed (verifySupabaseGoogleAccessToken).
// A bare email, a forged JWT, or an email/password Supabase
// account never mints anything.
//
// Non-owners get { isAdmin:false, isPartner } and any stale admin
// cookie on the browser is cleared, so switching from the owner
// account to another Google account cannot leave admin alive.
// The owner email is never returned to the client.
import {
  env,
  header,
  str,
  supabaseRest,
  supabaseServiceConfig,
  verifyGoogleIdToken,
  verifySupabaseGoogleAccessToken,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
  type VerifiedUser,
} from './server.ts';
import { isAdminOwnerEmail, isProductionEnv } from './admin-owner.ts';
import {
  adminSessionClearCookieHeaders,
  adminSessionCookieHeaders,
  mintAdminSessionToken,
  readAdminSessionVersion,
} from './admin-session.ts';
import { bindingFor } from './session-binding.ts';
import { verifyAdminRequest } from './auth-verify.ts';
import { hashAuditIp, logAdminAudit } from './admin-guard.ts';
import { trustedClientIp } from './rate-limit.ts';
import { transitionSiteHosts } from './siteUrl.ts';
import { canonicalizeEmail } from '../../config/referral.ts';

export interface SsoIdentity {
  email: string;
  via: 'gis_id_token' | 'supabase_google';
}

/**
 * Origin/Referer allowlist for the exchange POST (stricter than
 * isSameOrigin, which tolerates absent headers): at least one of
 * Origin/Referer must be present and every present one must name
 * a site host (apex/www pair, configured + pre-cutover), the API
 * Host itself, or — outside production only — localhost. A
 * cross-site form/fetch therefore cannot mint or clear cookies.
 */
export function isAllowlistedOrigin(req: ApiRequest): boolean {
  const siteHosts = new Set(transitionSiteHosts());
  const host = header(req, 'host').trim().toLowerCase();
  let sawAny = false;
  for (const name of ['origin', 'referer']) {
    const raw = header(req, name).trim();
    if (!raw) continue;
    sawAny = true;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return false;
    }
    const pageHost = url.host.toLowerCase();
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(pageHost);
    if (!local && url.protocol !== 'https:') return false;
    if (siteHosts.has(pageHost)) continue;
    // Own Vercel deployment host only (preview) — a foreign
    // Host+Origin pair that merely matches itself never passes.
    if (host && pageHost === host && pageHost.endsWith('.vercel.app')) continue;
    if (
      !isProductionEnv() &&
      /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(pageHost)
    ) {
      continue;
    }
    return false;
  }
  return sawAny;
}

const bearerOf = (req: ApiRequest): string =>
  /^Bearer\s+(\S+)$/i.exec(header(req, 'authorization').trim())?.[1] ?? '';

/**
 * Resolve a verified Google identity from explicit token fields.
 * Body fields win (idToken/credential = GIS, accessToken =
 * Supabase); headers are the fallback (x-google-credential,
 * x-supabase-access-token, Authorization Bearer tried as GIS
 * first, then Supabase — both verifiers fail closed, so trying
 * both cannot widen trust). Null = no verifiable proof.
 */
export async function resolveSsoIdentity(
  req: ApiRequest,
  body?: Record<string, unknown> | null,
): Promise<SsoIdentity | null> {
  const gisToken =
    str(body?.idToken ?? body?.credential ?? body?.googleCredential, 4000) ||
    header(req, 'x-google-credential').trim();
  const supabaseToken =
    str(body?.accessToken ?? body?.supabaseAccessToken, 4000) ||
    header(req, 'x-supabase-access-token').trim();
  const bearer = bearerOf(req);

  const tryGis = async (token: string): Promise<SsoIdentity | null> => {
    if (!token || token.length > 4000) return null;
    const user: VerifiedUser | null = await verifyGoogleIdToken(token).catch(
      () => null,
    );
    return user?.email ? { email: user.email, via: 'gis_id_token' } : null;
  };
  const trySupabase = async (token: string): Promise<SsoIdentity | null> => {
    if (!token || token.length > 4000) return null;
    const user = await verifySupabaseGoogleAccessToken(token).catch(() => null);
    return user?.email ? { email: user.email, via: 'supabase_google' } : null;
  };

  if (gisToken) {
    const identity = await tryGis(gisToken);
    if (identity) return identity;
  }
  if (supabaseToken) {
    const identity = await trySupabase(supabaseToken);
    if (identity) return identity;
  }
  if (bearer && bearer !== gisToken && bearer !== supabaseToken) {
    return (await tryGis(bearer)) ?? (await trySupabase(bearer));
  }
  return null;
}

// ---------------------------------------------------------------------------
// Partner lookup (shared by exchange + roles)
// ---------------------------------------------------------------------------

const PARTNER_TABLES = ['admin_promo_codes', 'promo_codes'] as const;

const escapeIlike = (value: string): string =>
  value.replace(/[%_\\]/g, (c) => `\\${c}`);

async function tableHasActivePartner(
  cfg: SupabaseConfig,
  table: string,
  rawEmail: string,
  canonicalEmail: string,
): Promise<boolean> {
  try {
    const variants = [...new Set([rawEmail, canonicalEmail])];
    const or = variants
      .map((v) => `partner_email.ilike.${encodeURIComponent(escapeIlike(v))}`)
      .join(',');
    const res = await supabaseRest(
      cfg,
      `${table}?select=partner_email&is_active=eq.true&or=(${or})&limit=5`,
      {},
      5000,
    );
    if (!res.ok || !Array.isArray(res.data)) return false;
    return (res.data as Record<string, unknown>[]).some(
      (row) =>
        typeof row?.partner_email === 'string' &&
        canonicalizeEmail(row.partner_email) === canonicalEmail,
    );
  } catch {
    return false;
  }
}

/** True when an ACTIVE promo row names this verified email as partner. */
export async function isActivePartnerEmail(
  verifiedEmail: string,
): Promise<boolean> {
  const canonicalEmail = canonicalizeEmail(verifiedEmail);
  if (!canonicalEmail) return false;
  const cfg = supabaseServiceConfig();
  if (!cfg) return false;
  const rawEmail = verifiedEmail.trim().toLowerCase();
  const results = await Promise.all(
    PARTNER_TABLES.map((table) =>
      tableHasActivePartner(cfg, table, rawEmail, canonicalEmail),
    ),
  );
  return results.some(Boolean);
}

// ---------------------------------------------------------------------------
// Mint / clear
// ---------------------------------------------------------------------------

// Audit throttle: ADMIN_GOOGLE_SSO_CONNECTED is written on the
// transition (no valid cookie -> minted), not on every exchange/
// roles call. This in-memory floor additionally caps repeats per
// hashed IP inside one instance (cookie cleared + re-minted in a
// loop still audits at most once per hour per IP per instance).
const AUDIT_THROTTLE_MS = 60 * 60 * 1000;
const lastSsoAuditAt = new Map<string, number>();

export interface BridgeResult {
  isAdmin: boolean;
  isPartner: boolean;
  /** Cookie was minted by this call (transition), vs already live. */
  minted: boolean;
  expiresAt: string | null;
}

/**
 * Apply the bridge decision for a verified identity and write the
 * Set-Cookie headers onto `res`:
 *  - owner + live cookie  -> keep it, no re-mint, no audit spam.
 *  - owner + no cookie    -> mint google_sso cookie + audit.
 *  - non-owner            -> clear any stale admin cookie.
 * Returns null only when the owner mint itself failed
 * (session secret / version unreadable) — caller answers 500.
 */
export async function applySsoBridge(
  req: ApiRequest,
  res: ApiResponse,
  identity: SsoIdentity,
): Promise<BridgeResult | null> {
  const isPartner = await isActivePartnerEmail(identity.email).catch(
    () => false,
  );
  if (!isAdminOwnerEmail(identity.email)) {
    // Stale-cookie kill: another Google account on this browser
    // must not inherit the owner's admin session.
    res.setHeader('Set-Cookie', adminSessionClearCookieHeaders(req));
    return { isAdmin: false, isPartner, minted: false, expiresAt: null };
  }

  const existing = await verifyAdminRequest(req).catch(() => null);
  if (existing?.ok) {
    return {
      isAdmin: true,
      isPartner,
      minted: false,
      expiresAt: new Date(existing.claims.exp * 1000).toISOString(),
    };
  }

  const version = await readAdminSessionVersion();
  const minted = version.ok
    ? mintAdminSessionToken(version.version, Date.now(), undefined, 'google_sso', bindingFor(req))
    : null;
  if (!minted) return null;
  res.setHeader('Set-Cookie', adminSessionCookieHeaders(req, minted.token));

  const auditKey = hashAuditIp(trustedClientIp(req));
  const now = Date.now();
  if (now - (lastSsoAuditAt.get(auditKey) ?? 0) >= AUDIT_THROTTLE_MS) {
    lastSsoAuditAt.set(auditKey, now);
    // Fire-and-forget is NOT used: awaited but failure-tolerant,
    // so the audit row is not lost to a frozen function instance.
    await logAdminAudit(
      req,
      identity.email,
      'ADMIN_GOOGLE_SSO_CONNECTED',
      'settings',
      'admin_session',
      'ربط جلسة الأدمن بتسجيل دخول جوجل (SSO)',
      { via: identity.via, auth_method: 'google_sso' },
    ).catch(() => false);
  }
  return { isAdmin: true, isPartner, minted: true, expiresAt: minted.expiresAt };
}

/** Dev/test seam: current env (never expose values to clients). */
export const bridgeEnvConfigured = (): boolean =>
  Boolean((env().ADMIN_OWNER_EMAIL || '').trim());
