// Stage 3 M3 — single source of truth for the public site origin
// (server). SITE_URL defaults to the live Vercel host; the domain
// cutover (DOMAIN_CUTOVER_CHECKLIST.md) flips SITE_URL (server) +
// VITE_SITE_URL (client, src/config/siteUrl.ts) together. No redirect
// is active until Kareem runs that checklist — this module only
// builds clean-path URLs from whichever origin is configured.
//
// This file holds the ONLY hardcoded production host literal in api/
// (the fallback default below). Email/share/invoice links and the
// sitemap/robots handlers must go through these helpers.

const DEFAULT_SITE_URL = 'https://sketchorder.vercel.app';
// The future apex, already on the Turnstile widget allowlist. Named
// here (not a live origin) so host allowlists can cover both sides of
// the cutover without scattering literals.
const FUTURE_SITE_HOST = 'sketchorder.net';

const env = (): Record<string, string | undefined> =>
  (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env ?? {};

/** Normalize a configured origin: https/http only, no path/query. */
export function normalizeSiteUrl(raw: string | undefined | null): string {
  const value = (raw ?? '').trim().replace(/\/+$/, '');
  if (!value) return DEFAULT_SITE_URL;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return DEFAULT_SITE_URL;
    }
    return url.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

/**
 * Configured public origin. Read per call (not cached at module
 * load) so a Vercel env flip + redeploy — or a test harness setting
 * process.env — is always honoured.
 */
export function siteUrl(): string {
  const e = env();
  return normalizeSiteUrl(e.SITE_URL ?? e.VITE_SITE_URL);
}

export function siteHost(): string {
  return new URL(siteUrl()).host;
}

const withWww = (host: string): string[] =>
  host.startsWith('www.') ? [host, host.slice(4)] : [host, `www.${host}`];

/**
 * Every host that is "us" across the cutover: configured host + its
 * www/apex twin, the pre-cutover default pair, and the future apex
 * pair. Host allowlists (same-origin guard, Turnstile hostname,
 * AI guardrails, CORS) use this so flipping SITE_URL never locks
 * out the other side mid-transition. The checklist says when to
 * trim the legacy pair.
 */
export function knownSiteHosts(): string[] {
  return Array.from(
    new Set([
      ...withWww(siteHost()),
      ...withWww(new URL(DEFAULT_SITE_URL).host),
      ...withWww(FUTURE_SITE_HOST),
    ]),
  );
}

export function knownSiteOrigins(): string[] {
  return knownSiteHosts().map((host) => `https://${host}`);
}

/**
 * Configured host pair + pre-cutover default pair (NOT the future
 * apex until SITE_URL actually flips to it). Same-origin / CORS / AI
 * link allowlists use this narrower set.
 */
export function transitionSiteHosts(): string[] {
  return Array.from(
    new Set([
      ...withWww(siteHost()),
      ...withWww(new URL(DEFAULT_SITE_URL).host),
    ]),
  );
}

export function transitionSiteOrigins(): string[] {
  return transitionSiteHosts().map((host) => `https://${host}`);
}

/** Lower-case, trim, strip surrounding slashes; decode %XX safely. */
export function normalizeSlug(raw: string | undefined | null): string {
  let slug = (raw ?? '').trim().replace(/^\/+|\/+$/g, '');
  try {
    slug = decodeURIComponent(slug);
  } catch {
    // Keep raw; downstream charset checks reject junk.
  }
  return slug.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
}

const seg = (slug: string): string => encodeURIComponent(normalizeSlug(slug));

// --- Absolute builders (email / share / invoice / sitemap links) ---
export const getSiteUrl = (path = '/'): string =>
  `${siteUrl()}${path.startsWith('/') ? path : `/${path}`}`;
export const getStoreUrl = (slug: string): string =>
  `${siteUrl()}/store/${seg(slug)}`;
export const getPortalUrl = (slug?: string): string =>
  slug && normalizeSlug(slug)
    ? `${siteUrl()}/portal/${seg(slug)}`
    : `${siteUrl()}/portal`;
export const getTrackUrl = (code?: string): string =>
  code && code.trim()
    ? `${siteUrl()}/track?q=${encodeURIComponent(code.trim().toUpperCase())}`
    : `${siteUrl()}/track`;
export const getAdminGateUrl = (
  params?: Record<string, string | undefined>,
): string => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value) query.set(key, value);
  }
  const qs = query.toString();
  return `${siteUrl()}/secret-admin${qs ? `?${qs}` : ''}`;
};

/** Deep link into the admin orders tab, focused on one order. */
export const adminOrderUrl = (orderCode: string): string =>
  getAdminGateUrl({ tab: 'orders', order: orderCode });
