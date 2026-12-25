// Wave 4 (CODE-12/13/14): one hash-route parser.
//  - Query params (?store= ?portal= ?view= ?admin=) NEVER hijack an
//    explicit hash route — they only route when the hash is empty or
//    the home hash (approval-email links carry no hash).
//  - Hash paths normalize: case-insensitive, trailing slash ignored,
//    in-hash query (?tab=orders) split off before matching, slugs
//    decoded + lower-cased (CODE-14).
//  - Unknown hash paths are an explicit not_found route (404
//    fallback), never a silent home render. Known in-page anchors
//    stay anchors so home section links keep scrolling.

export type ParsedRoute =
  | { kind: 'home' }
  | { kind: 'anchor'; name: string }
  | { kind: 'templates'; favoritesOnly: boolean }
  | { kind: 'studio'; templateId: string }
  | { kind: 'privacy' }
  | { kind: 'terms' }
  | { kind: 'shipping' }
  | { kind: 'returns' }
  | { kind: 'track' }
  | { kind: 'partner' }
  | { kind: 'admin' }
  | { kind: 'portal'; slug: string }
  | { kind: 'store'; slug: string }
  | { kind: 'demo'; slug: string }
  | { kind: 'recovery' }
  | { kind: 'not_found'; path: string };

const HOME_ANCHORS = new Set([
  'about',
  'collection',
  'contact',
  'pricing-plans',
  'services',
  'split-simulator',
  'store-playground',
  'story-chaos',
  'drafting-steps',
  'features',
  'templates-section',
  'faq',
]);

/**
 * STEP1 customize-buy deep link: /studio/<templateId> (canonical),
 * #/studio/<templateId> (hash twin) and ?template=<templateId> on a
 * studio route all name the template to open. Charset-gated here;
 * catalog validity is Studio's isValidTemplate fallback (unknown /
 * removed ids land on the default template, never a 404 — a shared
 * link must not dead-end). '' = no template named.
 */
export function normalizeStudioTemplateId(raw: string | null | undefined): string {
  const id = decodeSlug(raw ?? '');
  // Merchant-facing one-word alias: Kaira's canonical catalog id is
  // kaira-fashion. Canonicalize here so /studio/kaira and
  // ?template=kaira hydrate the exact same per-template draft.
  if (id === 'kaira') return 'kaira-fashion';
  return /^[a-z0-9][a-z0-9-]{0,79}$/.test(id) ? id : '';
}

function decodeSlug(raw: string): string {
  let slug = raw.trim();
  try {
    slug = decodeURIComponent(slug);
  } catch {
    // Keep raw; charset checks downstream reject junk.
  }
  return slug.trim().toLowerCase().replace(/\/+$/, '');
}

/** Normalize a raw hash to its path part: '#/Templates/?x=1' -> '/templates'. */
export function normalizeHashPath(rawHash: string): string {
  let hash = (rawHash ?? '').trim().toLowerCase();
  if (hash.startsWith('#')) hash = hash.slice(1);
  hash = hash.split('?')[0] ?? '';
  if (hash.length > 1) hash = hash.replace(/\/+$/, '');
  return hash;
}

export function parseRoute(
  rawHash: string,
  search: string,
  pathname: string = '/',
): ParsedRoute {
  const hash = rawHash ?? '';
  if (hash.includes('type=recovery')) return { kind: 'recovery' };
  const path = normalizeHashPath(hash);
  const params = new URLSearchParams(search ?? '');
  const hasExplicitHash = path !== '' && path !== '/' && path !== 'home';

  if (hasExplicitHash) {
    // Slug routes keep the ORIGINAL segment (decoded + lower-cased).
    const rawPath = hash.replace(/^#/, '').split('?')[0] ?? '';
    const segments = rawPath.split('/').filter(Boolean);
    const head = (segments[0] ?? '').toLowerCase();
    if (head === 'store' && segments[1]) return { kind: 'store', slug: decodeSlug(segments.slice(1).join('/')) };
    if (head === 'demo' && segments[1]) return { kind: 'demo', slug: decodeSlug(segments.slice(1).join('/')) };
    if (head === 'portal') return { kind: 'portal', slug: segments[1] ? decodeSlug(segments[1]) : '' };
    if (head === 'studio') {
      const hashQuery = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
      const fromQuery =
        new URLSearchParams(hashQuery).get('template') ?? params.get('template');
      return {
        kind: 'studio',
        templateId: normalizeStudioTemplateId(segments[1] ?? fromQuery),
      };
    }
    if (path.startsWith('store=')) return { kind: 'store', slug: decodeSlug(path.slice(6)) };
    switch (path) {
      case '/templates':
      case 'templates':
        return { kind: 'templates', favoritesOnly: false };
      case '/templates/favorites':
      case 'templates/favorites':
      case '/favorites':
      case 'favorites':
        return { kind: 'templates', favoritesOnly: true };
      case '/track':
      case 'track':
        return { kind: 'track' };
      case '/partner':
      case 'partner':
        return { kind: 'partner' };
      case '/privacy':
      case 'privacy':
        return { kind: 'privacy' };
      case '/terms':
      case 'terms':
        return { kind: 'terms' };
      case '/shipping':
      case 'shipping':
        return { kind: 'shipping' };
      case '/returns':
      case 'returns':
        return { kind: 'returns' };
      case '/demo':
      case 'demo':
        return { kind: 'templates', favoritesOnly: false };
      case 'secret-admin':
      case '/secret-admin':
      case 'admin-vault':
      case '/admin-vault':
      case 'admin':
      case '/admin':
      case '/secret-admin':
      case '/admin-vault':
        return { kind: 'admin' };
      default:
        break;
    }
    const anchor = path.replace(/^\//, '');
    if (HOME_ANCHORS.has(anchor)) return { kind: 'anchor', name: anchor };
    // Blog deep links (#blog-<slug>) scroll/open on home.
    if (anchor.startsWith('blog-')) return { kind: 'anchor', name: anchor };
    return { kind: 'not_found', path };
  }

  // SEO-1: real crawlable paths (/templates, /studio, /privacy,
  // /store/<slug>, /demo/<slug>) route the same as their hash twins.
  // An explicit hash above already won; unknown real paths are a
  // real not_found (vercel.json only rewrites known paths, so truly
  // unknown URLs get public/404.html before this code ever runs).
  const realPath = (pathname || '/').replace(/\/+$/, '') || '/';
  if (realPath !== '/') {
    const segments = realPath.split('/').filter(Boolean);
    const head = (segments[0] ?? '').toLowerCase();
    if (head === 'store' && segments[1]) return { kind: 'store', slug: decodeSlug(segments.slice(1).join('/')) };
    if (head === 'demo' && segments[1]) return { kind: 'demo', slug: decodeSlug(segments.slice(1).join('/')) };
    if (head === 'portal') return { kind: 'portal', slug: segments[1] ? decodeSlug(segments[1]) : '' };
    if (head === 'studio') {
      return {
        kind: 'studio',
        templateId: normalizeStudioTemplateId(
          segments[1] ?? params.get('template'),
        ),
      };
    }
    switch (realPath.toLowerCase()) {
      case '/templates':
        return { kind: 'templates', favoritesOnly: false };
      // Stage 3 M3/D1-02: favorites + secret-admin are first-class
      // clean routes (hash twins already normalized); bare /demo
      // lands on templates exactly like '#/demo'.
      case '/templates/favorites':
      case '/favorites':
        return { kind: 'templates', favoritesOnly: true };
      case '/demo':
        return { kind: 'templates', favoritesOnly: false };
      case '/track':
        return { kind: 'track' };
      case '/partner':
        return { kind: 'partner' };
      case '/privacy':
        return { kind: 'privacy' };
      case '/terms':
        return { kind: 'terms' };
      case '/shipping':
        return { kind: 'shipping' };
      case '/returns':
        return { kind: 'returns' };
      case '/admin':
      case '/secret-admin':
      case '/admin-vault':
        return { kind: 'admin' };
      default:
        return { kind: 'not_found', path: realPath };
    }
  }

  // No explicit hash: legacy query-param links may route.
  const storeParam = params.get('store')?.trim();
  if (storeParam) return { kind: 'store', slug: decodeSlug(storeParam) };
  if (params.has('portal')) {
    return { kind: 'portal', slug: decodeSlug(params.get('portal') ?? '') };
  }
  if (params.get('admin') === 'secret' || params.has('admin_key')) {
    return { kind: 'admin' };
  }
  switch (params.get('view')) {
    case 'templates':
      return { kind: 'templates', favoritesOnly: false };
    case 'studio':
      return {
        kind: 'studio',
        templateId: normalizeStudioTemplateId(params.get('template')),
      };
    case 'track':
      return { kind: 'track' };
    case 'privacy':
      return { kind: 'privacy' };
    case 'terms':
      return { kind: 'terms' };
    case 'shipping':
      return { kind: 'shipping' };
    case 'returns':
      return { kind: 'returns' };
    default:
      return { kind: 'home' };
  }
}
