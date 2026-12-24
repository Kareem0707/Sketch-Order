// Sketch Order — crawler OG card for /store/:slug (pre-launch).
//
// vercel.json rewrites /store/:slug to /api/router?__route=store-og
// ONLY when the User-Agent matches a link-preview crawler
// (WhatsApp / facebookexternalhit / Twitterbot / TelegramBot /
// LinkedInBot / Slackbot); human browsers keep getting the SPA
// shell from the explicit /store/:slug rewrite below it, untouched.
// This handler answers a lightweight HTML document carrying the
// store's Open Graph / Twitter card so a shared store link previews
// with the store's own name, tagline and hero/logo image instead of
// the platform card.
//
// Data source: the get_public_store_by_slug RPC ONLY (anon key,
// minimal DTO — veto lockdown revoked the public list view for
// anon/authenticated). The RPC filters status='active' and its
// store_config is allowlist-sanitized, so owner_email /
// owner_phone / cost prices / promo codes / plan / counters can
// never reach this response — they are not in the DTO at all.
// Consequences, deliberately:
//   - nonexistent slug, pending, suspended and archived stores are
//     indistinguishable here (the RPC returns null for all) and all
//     answer the same generic 404 + noindex card with no store data
//     and no existence leak;
//   - an active store that is not approved/live yet (approved_at
//     null or is_live false, the same gate the sitemap applies)
//     gets that same generic card;
//   - an upstream failure answers 503 + no-store + noindex instead
//     of a cacheable fake 404 for a store that may well exist.
// Every interpolated value is attribute-escaped; the og:image must
// be an absolute https URL (or a site-relative path absolutized
// against SITE_URL) or it falls back to the platform og-image —
// data:/blob:/javascript: values from a merchant config never ship.
import {
  supabaseRest,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { rejectNonGet, sendText } from '../seo-response.ts';
import { CACHE_POLICIES } from '../cache-headers.ts';
import { getSiteUrl, getStoreUrl, normalizeSlug } from '../siteUrl.ts';
import { publicReadConfig } from './sitemap.ts';

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const HTML = 'text/html; charset=utf-8';
const GENERIC_TITLE = 'Sketch Order — سكتش أوردر';
const GENERIC_DESCRIPTION =
  'متجرك المستقل باللينك الخاص — ودّع زحمة رسائل الواتس واستلم طلباتك منظمة.';

/** Escape for HTML text AND double-quoted attribute contexts. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const cleanText = (value: unknown, max: number): string =>
  typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, max)
    : '';

/**
 * Absolute https image URL from a merchant config value, or null.
 * Site-relative paths are absolutized; anything else (data:, blob:,
 * http:, protocol-relative, whitespace/quote-bearing junk) is null
 * so the caller falls back to the platform og-image.
 */
/** FIX3: explicit WebP delivery for og:image (same CDN rules as
 *  src/utils/smart-image.ts). Pexels/Unsplash fm=webp, Supabase
 *  render format=webp, Cloudinary f_webp, Wikimedia .webp thumb,
 *  known local .webp twins. Unknown hosts pass through unchanged —
 *  a merchant image that cannot be rewritten safely still previews. */
export function ogWebpUrl(url: URL): string {
  const host = url.hostname.toLowerCase();
  if (host === 'images.pexels.com') {
    for (const key of ['h', 'dpr', 'fit', 'crop', 'fp-x', 'fp-y']) {
      url.searchParams.delete(key);
    }
    url.searchParams.set('auto', 'compress');
    url.searchParams.set('fm', 'webp');
    url.searchParams.set('cs', 'tinysrgb');
    url.searchParams.set('w', '1200');
    return url.toString();
  }
  if (host === 'images.unsplash.com') {
    for (const key of ['dpr', 'auto', 'fm']) url.searchParams.delete(key);
    url.searchParams.set('fm', 'webp');
    url.searchParams.set('fit', 'crop');
    url.searchParams.set('w', '1200');
    url.searchParams.set('h', '630');
    url.searchParams.set('q', '85');
    return url.toString();
  }
  if (
    host.endsWith('.supabase.co') &&
    url.pathname.includes('/storage/v1/object/public/')
  ) {
    url.pathname = url.pathname.replace(
      '/storage/v1/object/public/',
      '/storage/v1/render/image/public/',
    );
    url.searchParams.set('width', '1200');
    url.searchParams.set('quality', '85');
    url.searchParams.set('format', 'webp');
    return url.toString();
  }
  if (host === 'res.cloudinary.com' && url.pathname.includes('/upload/')) {
    const marker = '/upload/';
    const at = url.pathname.indexOf(marker) + marker.length;
    const rest = url.pathname.slice(at);
    const segments = rest.split('/');
    const insertAt = /^s--.+--$/.test(segments[0] ?? '') ? 1 : 0;
    const first = segments[insertAt] ?? '';
    const transform = 'w_1200,q_85,f_webp,c_fill';
    if (first.includes('w_') || first.includes('q_')) {
      segments[insertAt] = transform;
    } else {
      segments.splice(insertAt, 0, transform);
    }
    url.pathname = url.pathname.slice(0, at) + segments.join('/');
    return url.toString();
  }
  if (
    host === 'upload.wikimedia.org' &&
    url.pathname.includes('/thumb/') &&
    !/\.webp$/i.test(url.pathname)
  ) {
    url.pathname = `${url.pathname}.webp`;
    return url.toString();
  }
  return url.toString();
}

const LOCAL_OG_WEBP_TWINS: Record<string, string> = {
  '/og-image.png': '/og-image.webp',
  '/brand/sketch-order-mascot-seal.png':
    '/brand/sketch-order-mascot-seal.webp',
  '/brand/support-mascot.png': '/brand/support-mascot.webp',
};

export function ogImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > 2048 || /[\s"'<>\\]/.test(raw)) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return getSiteUrl(LOCAL_OG_WEBP_TWINS[raw] ?? raw);
  }
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return ogWebpUrl(url);
  } catch {
    return null;
  }
}

export interface StoreOgCard {
  slug: string;
  name: string;
  description: string;
  image: string;
  lang: 'ar' | 'en';
}

/** Pure card builder (fixture/harness-testable). */
export function buildStoreOgHtml(card: StoreOgCard): string {
  const url = getStoreUrl(card.slug);
  const title = escapeHtml(card.name);
  const description = escapeHtml(card.description);
  const image = escapeHtml(card.image);
  const dir = card.lang === 'en' ? 'ltr' : 'rtl';
  return [
    '<!doctype html>',
    `<html lang="${card.lang}" dir="${dir}">`,
    '<head>',
    '<meta charset="utf-8" />',
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Sketch Order" />',
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:alt" content="${title}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    '</head>',
    '<body>',
    `<h1>${title}</h1>`,
    `<p>${description}</p>`,
    `<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** Generic noindex card: no store data, no existence signal. */
export function buildGenericOgHtml(): string {
  const image = escapeHtml(getSiteUrl('/og-image.webp'));
  return [
    '<!doctype html>',
    '<html lang="ar" dir="rtl">',
    '<head>',
    '<meta charset="utf-8" />',
    `<title>${escapeHtml(GENERIC_TITLE)}</title>`,
    '<meta name="robots" content="noindex, nofollow" />',
    `<meta name="description" content="${escapeHtml(GENERIC_DESCRIPTION)}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Sketch Order" />',
    `<meta property="og:title" content="${escapeHtml(GENERIC_TITLE)}" />`,
    `<meta property="og:description" content="${escapeHtml(GENERIC_DESCRIPTION)}" />`,
    `<meta property="og:image" content="${image}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    '</head>',
    '<body>',
    `<h1>${escapeHtml(GENERIC_TITLE)}</h1>`,
    `<p>${escapeHtml(GENERIC_DESCRIPTION)}</p>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** STEP 4 og:image order: store hero -> banner -> first visible
 *  product image -> logo -> platform fallback. Every candidate
 *  passes ogImageUrl validation (https/site-relative only). */
export function pickStoreOgImage(
  config: Record<string, unknown>,
): string {
  const images =
    config.images && typeof config.images === 'object'
      ? (config.images as Record<string, unknown>)
      : {};
  const hero = ogImageUrl(images.hero) ?? ogImageUrl(images.banner);
  if (hero) return hero;
  const products = Array.isArray(config.products) ? config.products : [];
  for (const product of products) {
    if (!product || typeof product !== 'object') continue;
    const p = product as Record<string, unknown>;
    if (p.visible === false) continue;
    const img = ogImageUrl(p.imageUrl);
    if (img) return img;
  }
  return ogImageUrl(images.logo) ?? getSiteUrl('/og-image.webp');
}

type StoreLookup =
  | { kind: 'found'; card: StoreOgCard }
  | { kind: 'not_public' }
  | { kind: 'unavailable' };

function cardFromRow(
  slug: string,
  row: Record<string, unknown>,
): StoreOgCard | null {
  // Same publication gate as the sitemap: approved + live. Columns
  // absent on a pre-migration schema arrive as undefined and do not
  // block the card (the RPC already restricted to active stores).
  if (row.is_live === false) return null;
  if ('approved_at' in row && !row.approved_at) return null;
  let config: Record<string, unknown> = {};
  if (row.store_config && typeof row.store_config === 'object') {
    config = row.store_config as Record<string, unknown>;
  } else if (typeof row.store_config === 'string') {
    try {
      const parsed: unknown = JSON.parse(row.store_config);
      if (parsed && typeof parsed === 'object') {
        config = parsed as Record<string, unknown>;
      }
    } catch {
      config = {};
    }
  }
  // storeName first: it is the display name the merchant set in the
  // Studio, while brand_name can be a slug-like placeholder (live
  // nbt: brand_name 'nbt', storeName 'Naseem', verified 2026-12-23
  // against the public DTO). brand_name remains the fallback.
  const name =
    cleanText(config.storeName, 120) || cleanText(row.brand_name, 120) || slug;
  const description =
    cleanText(config.tagline, 300) || GENERIC_DESCRIPTION;
  const image = pickStoreOgImage(config);
  return {
    slug,
    name,
    description,
    image,
    lang: config.storeLanguage === 'en' ? 'en' : 'ar',
  };
}

async function lookupStore(slug: string): Promise<StoreLookup> {
  const cfg = publicReadConfig();
  if (!cfg) return { kind: 'unavailable' };
  // Slug-scoped minimal DTO via RPC (anon EXECUTE). No list view,
  // no base table, no fallback that widens the surface.
  const result = await supabaseRest(
    cfg,
    'rpc/get_public_store_by_slug',
    { method: 'POST', body: JSON.stringify({ p_slug: slug }) },
    5000,
  );
  if (!result.ok) return { kind: 'unavailable' };
  const row =
    result.data && typeof result.data === 'object' && !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : null;
  if (!row) return { kind: 'not_public' };
  const card = cardFromRow(slug, row);
  return card ? { kind: 'found', card } : { kind: 'not_public' };
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  // The rewrite is UA-conditional: this URL has two representations
  // (crawler OG card here, SPA shell for humans), so shared caches
  // must key on User-Agent. Without this a cached OG card could be
  // served to a human (or the shell to a crawler) for the same
  // /store/:slug — the conditional rewrite alone is not a documented
  // cache-key input, so Vary stays even though it fragments per exact
  // crawler UA string. Origin is deliberately absent: the router
  // issues no CORS grant for this route, so the body never varies by
  // Origin (see router.ts isPublicSeoRoute).
  res.setHeader('Vary', 'User-Agent');
  if (rejectNonGet(req, res)) return;
  const rawSlug = req.query?.slug;
  const slug = normalizeSlug(
    Array.isArray(rawSlug) ? rawSlug[0] : rawSlug,
  );
  if (!SLUG_RE.test(slug)) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    sendText(
      res,
      404,
      HTML,
      buildGenericOgHtml(),
      CACHE_POLICIES.storeOgNotFound,
    );
    return;
  }
  let lookup: StoreLookup;
  try {
    lookup = await lookupStore(slug);
  } catch {
    lookup = { kind: 'unavailable' };
  }
  if (lookup.kind === 'found') {
    sendText(
      res,
      200,
      HTML,
      buildStoreOgHtml(lookup.card),
      CACHE_POLICIES.storeOg,
    );
    return;
  }
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (lookup.kind === 'not_public') {
    // Nonexistent / pending / suspended / archived / not-yet-live:
    // one generic 404 + noindex, short-cached so a store approved
    // minutes later previews correctly on the next share.
    sendText(
      res,
      404,
      HTML,
      buildGenericOgHtml(),
      CACHE_POLICIES.storeOgNotFound,
    );
    return;
  }
  // Upstream unavailable: honest 503, never cached as a fake 404.
  sendText(res, 503, HTML, buildGenericOgHtml(), null);
}
