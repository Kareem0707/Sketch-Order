// Stage 3 M3 — single source of truth for the public site origin
// (client). SITE_URL defaults to the live Vercel host; the domain
// cutover (DOMAIN_CUTOVER_CHECKLIST.md) flips VITE_SITE_URL (client)
// + SITE_URL (server, api/_lib/siteUrl.ts) together. No redirect is
// active until Kareem runs that checklist — this module only builds
// clean-path URLs from whichever origin is configured.
//
// This file holds the ONLY hardcoded production host literal in src/
// (the fallback default below). Every share/copy/email/display link
// must go through these helpers so a domain flip is one env change.

const DEFAULT_SITE_URL = 'https://sketchorder.vercel.app';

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

export const SITE_URL: string = normalizeSiteUrl(
  import.meta.env?.VITE_SITE_URL as string | undefined,
);

/** Host only (no scheme), for URL pills / slug prefixes in the UI. */
export const SITE_HOST: string = new URL(SITE_URL).host;

/**
 * Hosts that are "us" for display/dedupe checks: the configured host
 * plus the pre-cutover default, so values stored before a domain flip
 * (customDomain links in old store configs) are still recognised as
 * platform links, never as a merchant's own custom domain.
 */
export const KNOWN_SITE_HOSTS: readonly string[] = Array.from(
  new Set([SITE_HOST, new URL(DEFAULT_SITE_URL).host]),
);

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

// --- Clean-path builders (path only, for in-app navigation) --------
export const homePath = (): string => '/';
export const templatesPath = (favoritesOnly = false): string =>
  favoritesOnly ? '/templates/favorites' : '/templates';
export const favoritesPath = (): string => '/favorites';
export const studioPath = (templateId?: string): string =>
  templateId && normalizeSlug(templateId)
    ? `/studio/${seg(templateId)}`
    : '/studio';
export const storePath = (slug: string): string => `/store/${seg(slug)}`;
export const demoPath = (slug: string): string => `/demo/${seg(slug)}`;
export const portalPath = (slug?: string): string =>
  slug && normalizeSlug(slug) ? `/portal/${seg(slug)}` : '/portal';
export const trackPath = (): string => '/track';
export const termsPath = (): string => '/terms';
export const privacyPath = (): string => '/privacy';
export const shippingPath = (): string => '/shipping';
export const returnsPath = (): string => '/returns';
export const adminGatePath = (): string => '/secret-admin';

// --- Absolute builders (share / copy / email / invoice links) ------
export const getSiteUrl = (path = '/'): string =>
  `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
export const getStoreUrl = (slug: string): string =>
  `${SITE_URL}${storePath(slug)}`;
export const getDemoUrl = (slug: string): string =>
  `${SITE_URL}${demoPath(slug)}`;
export const getStudioUrl = (templateId?: string): string =>
  `${SITE_URL}${studioPath(templateId)}`;
export const getPortalUrl = (slug?: string): string =>
  `${SITE_URL}${portalPath(slug)}`;
export const getTrackUrl = (code?: string): string =>
  code && code.trim()
    ? `${SITE_URL}${trackPath()}?q=${encodeURIComponent(code.trim().toUpperCase())}`
    : `${SITE_URL}${trackPath()}`;
export const getAdminGateUrl = (
  params?: Record<string, string | undefined>,
): string => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value) query.set(key, value);
  }
  const qs = query.toString();
  return `${SITE_URL}${adminGatePath()}${qs ? `?${qs}` : ''}`;
};

/**
 * Extract the store slug from anything that may carry one: a clean
 * store URL, a legacy hash store URL, a legacy subdomain value, or a
 * bare slug. Returns '' when nothing slug-like survives. (The clean
 * form must be handled explicitly — splitting only on '#/store/'
 * turned 'https://host/store/nbt' into the slug 'https'.)
 */
export function extractStoreSlug(raw: string | undefined | null): string {
  let s = (raw ?? '').trim().toLowerCase();
  if (!s) return '';
  const inPath = s.match(/(?:#)?\/store\/([^/?#]+)/);
  if (inPath) return normalizeSlug(inPath[1] ?? '');
  s = s.replace(/^https?:\/\//, '');
  const sub = s.match(
    /^([a-z0-9-]+)\.(?:sketchorder\.(?:com|store|net)|store)(?:[/?#]|$)/,
  );
  if (sub) return normalizeSlug(sub[1] ?? '');
  // Bare slug or host-like value: first segment, TLD-ish tail dropped
  // only for the legacy '<slug>.store' spelling.
  const first = s.split(/[/?#]/)[0] ?? '';
  if (KNOWN_SITE_HOSTS.includes(first)) return '';
  return normalizeSlug(first.replace(/\.store$/, ''));
}

// ---------------------------------------------------------------------------
// Legacy hash -> clean path canonicalization (Stage 3 M3).
//
// Known hash routes map to their clean twin, preserving the search
// query AND the in-hash query (preview/lang/tab/order/conv/verify…;
// in-hash values win on duplicates). Auth hashes (access_token,
// type=recovery, error=…), in-page anchors (#pricing-plans, #blog-…)
// and unknown hash paths return null — the caller leaves the URL
// untouched and the existing parser decides (anchor scroll / 404).
// ---------------------------------------------------------------------------

const SIMPLE_HASH_ROUTES: Record<string, string> = {
  templates: '/templates',
  'templates/favorites': '/templates/favorites',
  favorites: '/favorites',
  studio: '/studio',
  track: '/track',
  partner: '/partner',
  terms: '/terms',
  privacy: '/privacy',
  shipping: '/shipping',
  returns: '/returns',
  demo: '/templates',
  'secret-admin': '/secret-admin',
  'admin-vault': '/secret-admin',
  admin: '/secret-admin',
};

const SLUG_HASH_ROUTES: Record<string, (slug: string) => string> = {
  store: storePath,
  demo: demoPath,
  portal: portalPath,
  // STEP1: #/studio/<templateId> canonicalizes to the clean deep link.
  studio: studioPath,
};

function mergeQueries(search: string, hashQuery: string): string {
  const params = new URLSearchParams(search ?? '');
  if (hashQuery) {
    for (const [key, value] of new URLSearchParams(hashQuery)) {
      params.set(key, value);
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/**
 * Map a legacy hash route to its clean URL (path + merged query), or
 * null when the hash is not a known route. `pathname` matters for the
 * home hash: '#/' on a clean route (e.g. restored after OAuth) only
 * strips the hash, it must not kick the visitor back to '/'.
 */
export function legacyHashToCleanUrl(
  rawHash: string,
  search: string,
  pathname: string,
): string | null {
  const hash = rawHash ?? '';
  if (
    hash.includes('access_token') ||
    hash.includes('type=recovery') ||
    hash.includes('error=') ||
    hash.includes('error_description')
  ) {
    return null;
  }
  const hashBody = hash.replace(/^#/, '');
  const qIdx = hashBody.indexOf('?');
  const hashPathRaw = qIdx >= 0 ? hashBody.slice(0, qIdx) : hashBody;
  const hashQuery = qIdx >= 0 ? hashBody.slice(qIdx + 1) : '';
  const hashPath = hashPathRaw.replace(/^\/+|\/+$/g, '');
  if (!hashPath || hashPath.toLowerCase() === 'home') {
    // '#', '#/', '#home': home only when we are not already on a
    // clean route; on a clean route just drop the hash.
    if (!hash) return null;
    const base = pathname && pathname !== '/' ? pathname : '/';
    return `${base}${mergeQueries(search, hashQuery)}`;
  }
  // '#store=<slug>' spelling the parser also accepts.
  if (hashPath.toLowerCase().startsWith('store=')) {
    const slug = normalizeSlug(hashPath.slice(6));
    if (!slug) return null;
    return `${storePath(slug)}${mergeQueries(search, hashQuery)}`;
  }
  const segments = hashPath.split('/').filter(Boolean);
  const head = (segments[0] ?? '').toLowerCase();
  const slugBuilder = SLUG_HASH_ROUTES[head];
  if (slugBuilder) {
    if (segments.length === 1 && head === 'portal') {
      return `${portalPath()}${mergeQueries(search, hashQuery)}`;
    }
    if (segments.length === 1 && head === 'demo') {
      return `${templatesPath()}${mergeQueries(search, hashQuery)}`;
    }
    if (segments.length === 1 && head === 'studio') {
      // Bare #/studio (+ optional ?template= in either query): the
      // template param folds into the canonical deep-link path.
      const merged = new URLSearchParams(search ?? '');
      for (const [key, value] of new URLSearchParams(hashQuery)) {
        merged.set(key, value);
      }
      const templateId = merged.get('template');
      merged.delete('template');
      const qs = merged.toString();
      return `${studioPath(templateId ?? undefined)}${qs ? `?${qs}` : ''}`;
    }
    if (segments.length !== 2) return null; // extra segments: parser 404s
    const slug = normalizeSlug(segments[1] ?? '');
    if (!slug) return null;
    return `${slugBuilder(slug)}${mergeQueries(search, hashQuery)}`;
  }
  const simple = SIMPLE_HASH_ROUTES[segments.join('/').toLowerCase()];
  if (simple) return `${simple}${mergeQueries(search, hashQuery)}`;
  return null; // anchor or unknown — leave for the parser
}

/**
 * Normalize an already-clean pathname (case / trailing slash / admin
 * aliases) to its canonical spelling, or null when it is already
 * canonical or not a known route. Query string is the caller's to
 * re-attach. '/favorites' stays '/favorites' (first-class alias);
 * '/admin' and '/admin-vault' canonicalize to '/secret-admin'.
 */
export function normalizeCleanPath(pathname: string): string | null {
  const raw = pathname || '/';
  if (raw === '/') return null;
  const segments = raw.split('/').filter(Boolean);
  const head = (segments[0] ?? '').toLowerCase();
  let canonical: string | null = null;
  if (segments.length === 1) {
    canonical =
      SIMPLE_HASH_ROUTES[head] ??
      (head === 'portal' ? '/portal' : null);
  } else if (segments.length === 2) {
    const slugBuilder = SLUG_HASH_ROUTES[head];
    if (slugBuilder) {
      const slug = normalizeSlug(segments[1] ?? '');
      if (slug) canonical = slugBuilder(slug);
    } else if (
      head === 'templates' &&
      (segments[1] ?? '').toLowerCase() === 'favorites'
    ) {
      canonical = '/templates/favorites';
    }
  }
  if (!canonical || canonical === raw) return null;
  return canonical;
}
