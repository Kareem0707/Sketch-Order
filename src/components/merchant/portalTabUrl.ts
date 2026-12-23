// Merchant-portal tab <-> URL sync — pure helpers (Module 1,
// 2026-12-23 tab snap-back fix).
//
// The portal URL is /portal/<slug>?tab=<tab>. The tab names in the
// URL are the public/deep-link spelling; two internal tab ids differ
// ('referrals' -> ?tab=referral, 'settings' -> ?tab=shipping, the
// «الشحن وطرق الدفع» section). The internal spellings are still
// accepted on read so older/hand-typed links keep working.
//
// These helpers are pure so the mapping can be verified headlessly
// with fixtures; ClientMerchantPortal owns the actual replaceState
// calls (never pushState — tab clicks must not spam history, and a
// replaceState fires no hashchange/popstate, so App's router never
// remounts the portal for a tab click or a slug correction).

export type PortalTab =
  | 'overview'
  | 'orders'
  | 'products'
  | 'categories'
  | 'customers'
  | 'analytics'
  | 'referrals'
  | 'settings';

/** Internal tab id -> ?tab= value written to the URL. */
export const PORTAL_TAB_PARAM: Record<PortalTab, string> = {
  overview: 'overview',
  orders: 'orders',
  products: 'products',
  categories: 'categories',
  customers: 'customers',
  analytics: 'analytics',
  referrals: 'referral',
  settings: 'shipping',
};

/** ?tab= value -> internal tab id (public spelling + internal alias). */
const TAB_BY_PARAM: Record<string, PortalTab> = {
  overview: 'overview',
  orders: 'orders',
  products: 'products',
  categories: 'categories',
  customers: 'customers',
  analytics: 'analytics',
  referral: 'referrals',
  referrals: 'referrals',
  shipping: 'settings',
  settings: 'settings',
};

export const portalTabFromParam = (
  raw: string | null | undefined,
): PortalTab | null => {
  const key = (raw ?? '').trim().toLowerCase();
  return TAB_BY_PARAM[key] ?? null;
};

/**
 * Read the requested tab from a URL's search string, falling back to
 * an in-hash query (legacy #/portal/<slug>?tab=orders links — App's
 * canonicalizer normally merges those into the search string before
 * the portal mounts, but the portal must not depend on that order).
 * Null when absent/unknown: the caller keeps its current tab.
 */
export function portalTabFromUrl(search: string, hash: string): PortalTab | null {
  try {
    const fromSearch = portalTabFromParam(
      new URLSearchParams(search ?? '').get('tab'),
    );
    if (fromSearch) return fromSearch;
  } catch {
    // Malformed search: fall through to the hash query.
  }
  const qIdx = (hash ?? '').indexOf('?');
  if (qIdx >= 0) {
    try {
      return portalTabFromParam(
        new URLSearchParams((hash ?? '').slice(qIdx + 1)).get('tab'),
      );
    } catch {
      return null;
    }
  }
  return null;
}

/** The <slug> of a /portal/<slug> pathname, '' for /portal or other routes. */
export function portalSlugFromPath(pathname: string): string {
  const segments = (pathname ?? '').split('/').filter(Boolean);
  if (segments.length !== 2 || segments[0].toLowerCase() !== 'portal') {
    return '';
  }
  try {
    return decodeURIComponent(segments[1]).trim().toLowerCase();
  } catch {
    return segments[1].trim().toLowerCase();
  }
}

/**
 * Build the canonical portal URL for (slug, tab), preserving every
 * other search param already present (lang, plan preview, …) and
 * dropping any legacy ?portal= target param, which the clean path
 * supersedes. Returns path + query only (same-origin replaceState).
 */
export function buildPortalUrl(
  slug: string,
  tab: PortalTab,
  currentSearch: string,
): string {
  const params = new URLSearchParams(currentSearch ?? '');
  params.delete('portal');
  params.set('tab', PORTAL_TAB_PARAM[tab]);
  const cleanSlug = (slug ?? '').trim().toLowerCase();
  const path = cleanSlug
    ? `/portal/${encodeURIComponent(cleanSlug)}`
    : '/portal';
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}
