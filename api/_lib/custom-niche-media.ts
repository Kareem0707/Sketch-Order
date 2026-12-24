// Sketch Order — Worker F: custom-niche image search backend.
// POST /api/brand-preview/custom-niche-media
//   { storeName?, description?|nicheBrief?|brief?, niche?, subStyle?,
//     queries? (Gemini planner output), categories?, products?,
//     targetCount?, orientation?, minWidth?, turnstileToken?, lang? }
//   -> { ok, source, cached, semanticCache, queries, querySource,
//        niche, subStyle, targetCount, backfilled, providers, images }
//
// Contract:
//   - Merchant brief is primary: it drives niche classification
//     (when niche is absent/invalid), deterministic query expansion
//     and relevance scoring. Gemini planner queries are accepted via
//     `queries` and take precedence; deterministic expansion fills
//     any remaining slots (and is the whole plan when no planner
//     queries arrive). This module never calls Gemini itself.
//   - Providers run in parallel: Pexels / Unsplash / Pixabay ONLY
//     when their server env key is present (PEXELS_API_KEY,
//     UNSPLASH_ACCESS_KEY|UNSPLASH_API_KEY, PIXABAY_API_KEY — never
//     VITE_*, never logged, never returned; Pixabay's key rides its
//     query string per its API, so provider URLs are never logged),
//     plus zero-key Openverse + Wikimedia Commons always.
//   - Guards: same-origin POST, durable rate limit 12/10min/IP
//     (last-hop identity, like analyze-niche), Turnstile action
//     'brand_preview_ai' for guests (verified identities skip),
//     input caps, per-provider 4.5s timeout, per-provider circuit
//     breaker on 429/503, in-flight coalescing of identical
//     searches, semantic cache (below). Cache is consulted only
//     after rate-limit + Turnstile pass, so a spent Turnstile token
//     cannot be replayed into a cached answer.
//   - Filters: CSP img-src host allowlist (SEC3 — every variant URL
//     https on CUSTOM_NICHE_ALLOWED_IMAGE_HOSTS, bank included),
//     relevance token overlap (required for the noisy
//     zero-key providers; curated providers keep a rank floor),
//     no-women / non-photo term rejects, commercial-use license
//     allowlist (Openverse/Wikimedia: CC0/PDM/CC-BY/CC-BY-SA only —
//     NC/ND/GFDL rejected), minimum dimensions, aspect bounds,
//     requested orientation, dedupe by provider id + canonical URL.
//   - Output images carry WebP URLs + srcset where the CDN supports
//     transforms (Pexels/Unsplash fm=webp; Pixabay/Openverse/
//     Wikimedia keep original format with width candidates where
//     the CDN offers them), dimensions, orientation, alt, license
//     and attribution metadata, and the provider page URL.
//   - Backfill: when providers return fewer than targetCount, the
//     verified niche pool (nicheMediaPool — the 553-image bank
//     registry; bank JSON chunks are client-lazy by design and
//     never load server-side) tops the list up to targetCount.
//   - Semantic cache: in-memory, per warm instance. Signature =
//     hashed normalized tokens of brief+queries+categories (raw
//     merchant text is never a key or stored). Exact signature hit,
//     else same niche/orientation with token Jaccard >= 0.75 and
//     enough images. Provider results cache 30min; bank-only
//     results 2min (provider outage must not pin generic images).
//   - Caveats: alt/tag text is the only relevance signal (no vision
//     check — a mislabeled photo can pass; brand logos inside a
//     photo cannot be detected here). Unsplash API guidelines ask
//     for a download-trigger call when a photo is actually used;
//     that needs the server key, so it belongs in a future
//     "merchant picked this image" endpoint, not here. Openverse
//     anonymous quota is small — the cache + rate limit protect it,
//     and keyed providers should be configured for real traffic.
import { createHash } from 'node:crypto';
import {
  env,
  fetchWithTimeout,
  header,
  isSameOrigin,
  parseBody,
  str,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
} from './server.ts';
import { checkDurableRateLimit, safeApiError } from './rate-limit.ts';
import { enforceTurnstile } from './turnstile.ts';
import { siteUrl } from './siteUrl.ts';
import {
  analyzeNicheLocally,
  isBrandPreviewNiche,
  nicheMediaPool,
  normalizeNicheText,
  normalizeSubStyle,
  type BrandPreviewNiche,
  type BrandPreviewSubStyle,
} from '../../src/utils/nicheMediaEngine.ts';

export type CustomNicheProvider =
  | 'pexels'
  | 'unsplash'
  | 'pixabay'
  | 'openverse'
  | 'wikimedia'
  | 'niche-bank';

export type MediaOrientation = 'landscape' | 'portrait' | 'square' | 'any';

export interface CustomNicheMediaInput {
  storeName?: string;
  /** Merchant brief (description / nicheBrief / brief aliases). */
  brief?: string;
  niche?: string;
  subStyle?: string;
  /** Gemini planner queries (English stock-search phrases). */
  queries?: readonly string[];
  categories?: readonly string[];
  /** Product titles (strings, or objects with a title). */
  products?: readonly (string | { title?: string })[];
  targetCount?: number;
  orientation?: MediaOrientation;
  minWidth?: number;
}

export interface CustomNicheImage {
  id: string;
  provider: CustomNicheProvider;
  /** Main URL (~1200w candidate; WebP where the CDN supports it). */
  url: string;
  srcset: string;
  format: 'webp' | 'jpeg' | 'png' | 'original';
  width: number;
  height: number;
  orientation: Exclude<MediaOrientation, 'any'>;
  alt: string;
  /** Query that surfaced it ('' for bank backfill). */
  query: string;
  score: number;
  license: { name: string; url: string; attributionRequired: boolean };
  attribution: { name: string; url: string } | null;
  sourceUrl: string;
}

export interface ProviderStatus {
  configured: boolean;
  ok: boolean;
  count: number;
  state: 'ok' | 'not_configured' | 'cooldown' | 'error' | 'timeout';
}

export interface CustomNicheMediaResult {
  source: 'providers' | 'mixed' | 'niche-bank';
  cached: boolean;
  semanticCache: 'exact' | 'semantic' | 'miss';
  niche: BrandPreviewNiche;
  subStyle: BrandPreviewSubStyle;
  queries: string[];
  querySource: 'planner' | 'deterministic' | 'mixed';
  targetCount: number;
  backfilled: number;
  providers: Record<Exclude<CustomNicheProvider, 'niche-bank'>, ProviderStatus>;
  images: CustomNicheImage[];
}

export interface CustomNicheMediaDeps {
  fetchFn?: (url: string, init: RequestInit, ms: number) => Promise<Response>;
  envVars?: Record<string, string | undefined>;
  now?: () => number;
  /** Backfill pool override (tests); default nicheMediaPool. */
  bankUrls?: readonly string[];
  disableCache?: boolean;
}

const RATE_LIMIT = 12;
const RATE_WINDOW_SEC = 600;
const PROVIDER_TIMEOUT_MS = 4500;
const MAX_QUERIES = 6;
const MAX_QUERY_CHARS = 80;
const DEFAULT_TARGET = 24;
const MAX_TARGET = 48;
const DEFAULT_MIN_WIDTH = 800;
const MIN_HEIGHT = 500;
const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_TTL_BANK_ONLY_MS = 2 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;
const SEMANTIC_JACCARD_MIN = 0.75;
const BREAKER_MIN_MS = 30 * 1000;
const BREAKER_MAX_MS = 5 * 60 * 1000;
const BREAKER_DEFAULT_MS = 60 * 1000;
const SRCSET_WIDTHS = [400, 640, 800, 1200, 1600] as const;
const USER_AGENT = `SketchOrder/1.0 (${siteUrl()})`;

const INVISIBLE_RE =
  /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const URL_LIKE_RE = /(?:https?:\/\/|www\.)/i;

function cleanText(value: unknown, max: number): string {
  return (typeof value === 'string' ? value : '')
    .replace(INVISIBLE_RE, '')
    .replace(/[<>]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'store', 'shop',
  'online', 'egypt', 'egyptian', 'best', 'quality', 'products', 'product',
  'photo', 'image', 'picture', 'background', 'close', 'up',
]);

/** Normalized latin+arabic tokens (diacritics/letter variants folded). */
function tokensOf(text: string): string[] {
  return normalizeNicheText(text)
    .split(' ')
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

const latinTokensOf = (text: string): string[] =>
  tokensOf(text).filter((t) => /^[a-z0-9]+$/.test(t));

// ---------------------------------------------------------------------------
// Deterministic query expansion. Seed queries per niche/subStyle are
// English stock-search phrases matching the verified bank subjects;
// AR_EN maps the merchant's Arabic brief keywords to English search
// terms so a purely Arabic brief still produces specific queries.
// ---------------------------------------------------------------------------

const SUBSTYLE_SEED_QUERIES: Partial<Record<BrandPreviewSubStyle, readonly string[]>> = {
  streetwear_oversized: ['oversized hoodie streetwear', 'hoodie clothing rack', 'graphic t-shirt flat lay'],
  classic_atelier: ['classic suit tailor atelier', 'men blazer clothing rack'],
  modest_editorial: ['abaya modest fashion garment', 'elegant long dress flat lay'],
  sportswear: ['sportswear activewear clothing', 'training t-shirt gym apparel'],
  culinary_dark: ['gourmet burger dark food photography', 'restaurant dish dark background'],
  specialty_coffee: ['specialty coffee latte art cafe', 'coffee beans espresso cup'],
  oriental_oud: ['oud perfume bottle luxury', 'arabic perfume incense'],
  fresh_luxury: ['luxury perfume bottle minimal', 'fresh fragrance flowers'],
  gaming_setup: ['gaming setup rgb keyboard', 'gaming headset desk'],
  minimal_tech: ['minimal laptop workspace tech', 'wireless earbuds product'],
  sneaker_street: ['sneakers street style shoes', 'running shoes product photography'],
  classic_leather: ['leather shoes classic craftsmanship', 'leather boots product'],
  gold_luxury: ['gold jewelry ring luxury', 'gold necklace dark background'],
  minimal_silver: ['silver jewelry minimal ring', 'silver bracelet product'],
  classic_watch: ['classic wrist watch leather strap', 'luxury watch product photography'],
  smart_watch: ['smart watch product photography', 'fitness smartwatch wrist'],
  botanical_calm: ['houseplant monstera pot interior', 'green plants home'],
  home_decor: ['home decor interior sofa', 'modern living room decor'],
  skincare_clean: ['skincare serum bottle minimal', 'natural cosmetics cream jar'],
  glam_beauty: ['makeup cosmetics palette beauty', 'lipstick beauty products'],
  literary_classic: ['old books library reading', 'novel book stack vintage'],
  educational: ['education books study desk', 'learning notebooks stationery'],
  playful_kids: ['kids toys colorful play', 'children wooden toys'],
  kids_fashion: ['kids clothing folded garments', 'children t-shirt apparel'],
  pet_care: ['cat dog pet care', 'pet food bowl home'],
  gym_performance: ['gym dumbbells workout fitness', 'protein supplement fitness'],
  artisan_craft: ['handmade ceramic pottery craft', 'handmade candles artisan'],
  saas_digital: ['software dashboard laptop screen', 'digital workspace computer'],
  courses: ['online course learning laptop', 'student studying online education'],
  car_detailing: ['car detailing polishing studio', 'car wash foam detailing'],
  general_store: ['online store products shopping', 'retail products shelf'],
};

const NICHE_SEED_QUERIES: Record<BrandPreviewNiche, readonly string[]> = {
  fashion: ['fashion clothing rack store', 'folded clothes garments'],
  food: ['food photography restaurant dish', 'cafe coffee pastry'],
  perfume: ['perfume bottle luxury fragrance'],
  electronics: ['consumer electronics gadgets product'],
  footwear: ['shoes sneakers product photography'],
  jewelry: ['jewelry gold ring product'],
  watches: ['wrist watch product photography'],
  plants_home: ['houseplants home interior decor'],
  beauty: ['beauty cosmetics skincare products'],
  books: ['books bookstore reading'],
  kids: ['kids toys children products'],
  pets: ['pet cat dog care'],
  fitness: ['fitness gym workout equipment'],
  handmade: ['handmade crafts artisan products'],
  digital: ['digital products laptop workspace'],
  car_care: ['car detailing car care studio'],
  general: ['online store shopping products'],
};

/** Arabic brief keyword (normalized alphabet) -> English search term. */
const AR_EN_TERMS: Record<string, string> = {
  هودي: 'hoodie', اوفرسايز: 'oversized', ملابس: 'clothing', عبايه: 'abaya',
  عبايات: 'abaya', بدله: 'suit', قميص: 'shirt', بنطلون: 'pants',
  جاكيت: 'jacket', تيشيرت: 't-shirt', فستان: 'dress', حجاب: 'hijab',
  كارجو: 'cargo pants', ميلتون: 'fleece hoodie', قهوه: 'coffee',
  كافيه: 'cafe', ماتشا: 'matcha', بيتزا: 'pizza', برجر: 'burger',
  مطعم: 'restaurant', شاورما: 'shawarma', حلويات: 'desserts',
  كيك: 'cake', عطر: 'perfume', عطور: 'perfume', عود: 'oud',
  بخور: 'incense', مسك: 'musk', دهب: 'gold', ذهب: 'gold',
  خاتم: 'ring', مجوهرات: 'jewelry', فضه: 'silver', الماس: 'diamond',
  ساعه: 'watch', ساعات: 'watches', سنيكرز: 'sneakers', حذاء: 'shoes',
  احذيه: 'shoes', كوتشي: 'sneakers', بوت: 'boots', كيبورد: 'keyboard',
  لابتوب: 'laptop', موبايل: 'smartphone', سماعات: 'headphones',
  جيمنج: 'gaming', ماوس: 'mouse', شاحن: 'charger', بشره: 'skincare',
  سيروم: 'serum', مكياج: 'makeup', كريم: 'cream', شعر: 'hair care',
  نبات: 'plants', نباتات: 'houseplants', ديكور: 'home decor',
  اثاث: 'furniture', كتاب: 'book', كتب: 'books', روايه: 'novel',
  اطفال: 'kids', العاب: 'toys', قطط: 'cats', كلاب: 'dogs',
  جيم: 'gym', بروتين: 'protein', مكملات: 'supplements',
  شموع: 'candles', سيراميك: 'ceramic', كورس: 'online course',
  كورسات: 'online courses', قوالب: 'templates', سياره: 'car',
  سيارات: 'cars', تلميع: 'car polishing', جلد: 'leather',
  طبيعي: 'natural', فاخر: 'luxury', رياضي: 'sport', رياضيه: 'sportswear',
  ميداليات: 'keychain', ميداليه: 'keychain', انمي: 'anime',
  مجسمات: 'figurine collectible', اكريليك: 'acrylic charm',
  اكسسوارات: 'accessories', هدايا: 'gift', عسل: 'honey',
};

export interface PlannedQueries {
  queries: string[];
  querySource: 'planner' | 'deterministic' | 'mixed';
  /** English relevance terms (query + brief-derived) for scoring. */
  relevanceTerms: string[];
}

function sanitizePlannerQuery(raw: string): string {
  const cleaned = cleanText(raw, MAX_QUERY_CHARS);
  if (!cleaned || URL_LIKE_RE.test(cleaned)) return '';
  // Stock providers search English; an Arabic planner query is kept
  // only if it also carries latin terms (mixed), else expansion
  // covers it deterministically.
  return latinTokensOf(cleaned).length >= 1 ? cleaned : '';
}

/**
 * Query plan: planner queries first (sanitized, capped), then
 * deterministic expansion from the merchant brief (Arabic keyword
 * mapping + latin tokens + categories/products) and niche/subStyle
 * seeds, deduped, capped at MAX_QUERIES.
 */
export function planCustomNicheQueries(input: {
  brief: string;
  storeName: string;
  niche: BrandPreviewNiche;
  subStyle: BrandPreviewSubStyle;
  queries?: readonly string[];
  categories?: readonly string[];
  productTitles?: readonly string[];
}): PlannedQueries {
  const planner = [
    ...new Set(
      (input.queries ?? [])
        .slice(0, MAX_QUERIES)
        .map((q) => sanitizePlannerQuery(q))
        .filter(Boolean),
    ),
  ];

  const briefText = `${input.storeName} ${input.brief}`;
  const mappedTerms: string[] = [];
  for (const token of tokensOf(briefText)) {
    const mapped = AR_EN_TERMS[token];
    if (mapped && !mappedTerms.includes(mapped)) mappedTerms.push(mapped);
  }
  const latinBrief = latinTokensOf(briefText).slice(0, 6);
  const categoryTerms: string[] = [];
  for (const label of [...(input.categories ?? []), ...(input.productTitles ?? [])]) {
    for (const token of tokensOf(label)) {
      const term = AR_EN_TERMS[token] ?? (/^[a-z0-9]+$/.test(token) ? token : '');
      if (term && !categoryTerms.includes(term)) categoryTerms.push(term);
    }
  }

  const deterministic: string[] = [];
  const specific = [...mappedTerms.slice(0, 3), ...latinBrief.slice(0, 2)]
    .join(' ')
    .trim();
  if (specific.split(' ').filter(Boolean).length >= 2) {
    deterministic.push(cleanText(specific, MAX_QUERY_CHARS));
  }
  deterministic.push(...(SUBSTYLE_SEED_QUERIES[input.subStyle] ?? []));
  if (categoryTerms.length >= 1) {
    deterministic.push(
      cleanText(
        `${categoryTerms.slice(0, 3).join(' ')} ${NICHE_SEED_QUERIES[input.niche][0]?.split(' ').slice(-1)[0] ?? 'product'}`,
        MAX_QUERY_CHARS,
      ),
    );
  }
  deterministic.push(...NICHE_SEED_QUERIES[input.niche]);

  const queries: string[] = [];
  const seen = new Set<string>();
  for (const q of [...planner, ...deterministic]) {
    const key = q.toLowerCase();
    if (!q || seen.has(key)) continue;
    seen.add(key);
    queries.push(q);
    if (queries.length >= MAX_QUERIES) break;
  }
  if (queries.length === 0) queries.push('online store products');

  const relevanceTerms = [
    ...new Set([
      ...queries.flatMap((q) => latinTokensOf(q)),
      ...mappedTerms.flatMap((t) => t.split(' ')),
      ...latinBrief,
      ...categoryTerms.flatMap((t) => t.split(' ')),
    ]),
  ].filter((t) => !STOPWORDS.has(t));

  return {
    queries,
    querySource:
      planner.length === 0
        ? 'deterministic'
        : planner.length >= queries.length
          ? 'planner'
          : 'mixed',
    relevanceTerms,
  };
}

// ---------------------------------------------------------------------------
// Provider adapters. Each returns raw candidates; filtering/scoring
// is shared. Keys come from deps.envVars (handler: process env) and
// are only ever placed in auth headers (Pixabay: its query string).
// ---------------------------------------------------------------------------

interface RawCandidate {
  provider: Exclude<CustomNicheProvider, 'niche-bank'>;
  providerId: string;
  width: number;
  height: number;
  alt: string;
  tags: string;
  query: string;
  rank: number;
  license: CustomNicheImage['license'];
  attribution: CustomNicheImage['attribution'];
  sourceUrl: string;
  /** Width -> URL candidates for srcset building. */
  variants: { width: number; url: string }[];
  format: CustomNicheImage['format'];
}

type FetchFn = NonNullable<CustomNicheMediaDeps['fetchFn']>;

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const asNum = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : 0;
const asStr = (v: unknown): string => (typeof v === 'string' ? v : '');

function httpsUrl(raw: string): string {
  const url = raw.trim();
  return url.startsWith('https://') ? url : '';
}

// Stage 4 SEC3: image-host allowlist — the SAME explicit host set
// enumerated in vercel.json CSP img-src. Provider payloads are
// untrusted (Openverse in particular returns arbitrary foreign
// hosts), so a candidate is dropped unless EVERY variant URL is
// https on an allowlisted host (no credentials, no non-default
// port). This keeps returned images renderable under a future
// exact-only img-src even though today's policy still carries the
// documented merchant-arbitrary-URL `https:` tradeoff. Keep this
// list and the CSP img-src host list in sync.
export const CUSTOM_NICHE_ALLOWED_IMAGE_HOSTS: readonly string[] = [
  'images.pexels.com',
  'images.unsplash.com',
  'cdn.pixabay.com',
  'thumb.wikimedia.org',
  'upload.wikimedia.org',
  'live.staticflickr.com',
  'res.cloudinary.com',
  'api.dicebear.com',
  'lh3.googleusercontent.com',
  'lztlwvpkenouovafsvzq.supabase.co',
];
const ALLOWED_IMAGE_HOST_SET = new Set(CUSTOM_NICHE_ALLOWED_IMAGE_HOSTS);

export function isAllowedCustomNicheImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port &&
      ALLOWED_IMAGE_HOST_SET.has(parsed.hostname.toLowerCase()) &&
      !/\.svgz?$/i.test(parsed.pathname) &&
      !/(?:^|[?&])(?:fm|format)=svg(?:&|$)/i.test(parsed.search)
    );
  } catch {
    return false;
  }
}

const stripHtml = (html: string): string =>
  cleanText(html.replace(/<[^>]*>/g, ' '), 160);

const LICENSES = {
  pexels: {
    name: 'Pexels License',
    url: 'https://www.pexels.com/license/',
    attributionRequired: false,
  },
  unsplash: {
    name: 'Unsplash License',
    url: 'https://unsplash.com/license',
    attributionRequired: false,
  },
  pixabay: {
    name: 'Pixabay Content License',
    url: 'https://pixabay.com/service/license-summary/',
    attributionRequired: false,
  },
} as const;

/** Commercial-use allowlist for CC-licensed providers. */
function ccLicenseAllowed(shortName: string): boolean {
  const name = shortName.trim().toLowerCase();
  if (!name) return false;
  if (/\b(nc|nd)\b|noncommercial|no derivatives|gfdl/.test(name)) return false;
  return (
    name === 'cc0' ||
    name.startsWith('cc0 ') ||
    name === 'pdm' ||
    name.includes('public domain') ||
    /^cc by( \d|$)/.test(name) ||
    /^cc by-sa( \d|$)/.test(name) ||
    name === 'by' ||
    name === 'by-sa'
  );
}

function webpVariants(
  baseUrl: string,
  originalWidth: number,
  style: 'pexels' | 'unsplash',
): { width: number; url: string }[] {
  const widths = SRCSET_WIDTHS.filter((w) => w <= Math.max(originalWidth, 400));
  const sep = baseUrl.includes('?') ? '&' : '?';
  return widths.map((width) => ({
    width,
    url:
      style === 'pexels'
        ? `${baseUrl}${sep}auto=compress&cs=tinysrgb&fm=webp&w=${width}`
        : `${baseUrl}${sep}fm=webp&w=${width}&q=80&fit=max`,
  }));
}

interface ProviderCallOpts {
  perPage: number;
  orientation: MediaOrientation;
  minWidth: number;
}

async function fetchJson(
  fetchFn: FetchFn,
  url: string,
  headers: Record<string, string>,
): Promise<{ status: number; retryAfterSec: number; json: unknown }> {
  const res = await fetchFn(
    url,
    { method: 'GET', headers: { Accept: 'application/json', ...headers } },
    PROVIDER_TIMEOUT_MS,
  );
  const retryAfterSec = Number(res.headers.get('retry-after'));
  const json = res.ok ? await res.json().catch(() => null) : null;
  return {
    status: res.status,
    retryAfterSec: Number.isFinite(retryAfterSec) ? retryAfterSec : 0,
    json,
  };
}

type ProviderName = Exclude<CustomNicheProvider, 'niche-bank'>;

interface ProviderAdapter {
  name: ProviderName;
  /** Env key value when configured (zero-key providers: ''). */
  keyOf: (vars: Record<string, string | undefined>) => string | null;
  search: (
    fetchFn: FetchFn,
    key: string,
    query: string,
    opts: ProviderCallOpts,
  ) => Promise<{ status: number; retryAfterSec: number; items: RawCandidate[] }>;
}

const pexelsAdapter: ProviderAdapter = {
  name: 'pexels',
  keyOf: (vars) => (vars.PEXELS_API_KEY || '').trim() || null,
  async search(fetchFn, key, query, opts) {
    const params = new URLSearchParams({
      query,
      per_page: String(opts.perPage),
      size: 'large',
    });
    if (opts.orientation !== 'any') params.set('orientation', opts.orientation);
    const { status, retryAfterSec, json } = await fetchJson(
      fetchFn,
      `https://api.pexels.com/v1/search?${params}`,
      { Authorization: key, 'User-Agent': USER_AGENT },
    );
    const items = asArray(asRecord(json).photos).map((raw, rank) => {
      const p = asRecord(raw);
      const src = asRecord(p.src);
      const original = httpsUrl(asStr(src.original)).split('?')[0] ?? '';
      const width = asNum(p.width);
      return {
        provider: 'pexels' as const,
        providerId: String(asNum(p.id) || rank),
        width,
        height: asNum(p.height),
        alt: cleanText(asStr(p.alt), 200),
        tags: '',
        query,
        rank,
        license: LICENSES.pexels,
        attribution: asStr(p.photographer)
          ? {
              name: cleanText(asStr(p.photographer), 80),
              url: httpsUrl(asStr(p.photographer_url)),
            }
          : null,
        sourceUrl: httpsUrl(asStr(p.url)),
        variants: original ? webpVariants(original, width, 'pexels') : [],
        format: 'webp' as const,
      };
    });
    return { status, retryAfterSec, items };
  },
};

const unsplashAdapter: ProviderAdapter = {
  name: 'unsplash',
  keyOf: (vars) =>
    (vars.UNSPLASH_ACCESS_KEY || vars.UNSPLASH_API_KEY || '').trim() || null,
  async search(fetchFn, key, query, opts) {
    const params = new URLSearchParams({
      query,
      per_page: String(opts.perPage),
      content_filter: 'high',
    });
    if (opts.orientation === 'landscape' || opts.orientation === 'portrait') {
      params.set('orientation', opts.orientation);
    } else if (opts.orientation === 'square') {
      params.set('orientation', 'squarish');
    }
    const { status, retryAfterSec, json } = await fetchJson(
      fetchFn,
      `https://api.unsplash.com/search/photos?${params}`,
      {
        Authorization: `Client-ID ${key}`,
        'Accept-Version': 'v1',
        'User-Agent': USER_AGENT,
      },
    );
    const items = asArray(asRecord(json).results).map((raw, rank) => {
      const p = asRecord(raw);
      const urls = asRecord(p.urls);
      const links = asRecord(p.links);
      const user = asRecord(p.user);
      const userLinks = asRecord(user.links);
      const rawUrl = httpsUrl(asStr(urls.raw));
      const width = asNum(p.width);
      return {
        provider: 'unsplash' as const,
        providerId: asStr(p.id) || String(rank),
        width,
        height: asNum(p.height),
        alt: cleanText(asStr(p.alt_description) || asStr(p.description), 200),
        tags: asArray(p.tags)
          .map((t) => asStr(asRecord(t).title))
          .join(' '),
        query,
        rank,
        license: LICENSES.unsplash,
        attribution: asStr(user.name)
          ? {
              name: cleanText(asStr(user.name), 80),
              url: httpsUrl(asStr(userLinks.html)),
            }
          : null,
        sourceUrl: httpsUrl(asStr(links.html)),
        variants: rawUrl ? webpVariants(rawUrl, width, 'unsplash') : [],
        format: 'webp' as const,
      };
    });
    return { status, retryAfterSec, items };
  },
};

const pixabayAdapter: ProviderAdapter = {
  name: 'pixabay',
  keyOf: (vars) => (vars.PIXABAY_API_KEY || '').trim() || null,
  async search(fetchFn, key, query, opts) {
    // Pixabay authenticates via ?key= only — this URL must never be
    // logged or returned (it isn't; errors report provider+status).
    const params = new URLSearchParams({
      key,
      q: query.slice(0, 100),
      image_type: 'photo',
      per_page: String(Math.max(3, opts.perPage)),
      safesearch: 'true',
      min_width: String(opts.minWidth),
      order: 'popular',
    });
    if (opts.orientation === 'landscape' || opts.orientation === 'portrait') {
      params.set('orientation', opts.orientation);
    }
    const { status, retryAfterSec, json } = await fetchJson(
      fetchFn,
      `https://pixabay.com/api/?${params}`,
      { 'User-Agent': USER_AGENT },
    );
    const items = asArray(asRecord(json).hits).map((raw, rank) => {
      const p = asRecord(raw);
      const webformat = httpsUrl(asStr(p.webformatURL));
      const large = httpsUrl(asStr(p.largeImageURL));
      const variants = [
        ...(webformat ? [{ width: 640, url: webformat }] : []),
        ...(large ? [{ width: 1280, url: large }] : []),
      ];
      return {
        provider: 'pixabay' as const,
        providerId: String(asNum(p.id) || rank),
        width: asNum(p.imageWidth),
        height: asNum(p.imageHeight),
        alt: cleanText(asStr(p.tags), 200),
        tags: asStr(p.tags),
        query,
        rank,
        license: LICENSES.pixabay,
        attribution: asStr(p.user)
          ? {
              name: cleanText(asStr(p.user), 80),
              url: `https://pixabay.com/users/${encodeURIComponent(asStr(p.user))}-${asNum(p.user_id)}/`,
            }
          : null,
        sourceUrl: httpsUrl(asStr(p.pageURL)),
        variants,
        format: 'jpeg' as const,
      };
    });
    return { status, retryAfterSec, items };
  },
};

const openverseAdapter: ProviderAdapter = {
  name: 'openverse',
  keyOf: () => '',
  async search(fetchFn, _key, query, opts) {
    const params = new URLSearchParams({
      q: query,
      license_type: 'commercial,modification',
      size: 'large',
      page_size: String(opts.perPage),
      filter_dead: 'false',
    });
    if (opts.orientation !== 'any') {
      params.set('aspect_ratio', opts.orientation === 'square' ? 'square' : opts.orientation);
    }
    const { status, retryAfterSec, json } = await fetchJson(
      fetchFn,
      `https://api.openverse.org/v1/images/?${params}`,
      { 'User-Agent': USER_AGENT },
    );
    const items = asArray(asRecord(json).results).flatMap((raw, rank) => {
      const p = asRecord(raw);
      const licenseName = asStr(p.license).toLowerCase();
      if (!ccLicenseAllowed(licenseName)) return [];
      const url = httpsUrl(asStr(p.url));
      if (!url) return [];
      const width = asNum(p.width);
      return [
        {
          provider: 'openverse' as const,
          providerId: asStr(p.id) || String(rank),
          width,
          height: asNum(p.height),
          alt: cleanText(asStr(p.title), 200),
          tags: asArray(p.tags)
            .map((t) => asStr(asRecord(t).name))
            .join(' '),
          query,
          rank,
          license: {
            name: licenseName === 'cc0' || licenseName === 'pdm'
              ? licenseName.toUpperCase()
              : `CC ${licenseName.toUpperCase()}`,
            url: httpsUrl(asStr(p.license_url)),
            attributionRequired: licenseName.startsWith('by'),
          },
          attribution: asStr(p.creator)
            ? {
                name: cleanText(asStr(p.creator), 80),
                url: httpsUrl(asStr(p.creator_url)),
              }
            : null,
          sourceUrl: httpsUrl(asStr(p.foreign_landing_url)),
          variants: width > 0 ? [{ width, url }] : [{ width: 1200, url }],
          format: 'original' as const,
        },
      ];
    });
    return { status, retryAfterSec, items };
  },
};

const wikimediaAdapter: ProviderAdapter = {
  name: 'wikimedia',
  keyOf: () => '',
  async search(fetchFn, _key, query, opts) {
    const params = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrsearch: `filetype:bitmap ${query}`,
      gsrnamespace: '6',
      gsrlimit: String(opts.perPage),
      prop: 'imageinfo',
      iiprop: 'url|size|mime|extmetadata',
      iiurlwidth: '1200',
      format: 'json',
      formatversion: '2',
    });
    const { status, retryAfterSec, json } = await fetchJson(
      fetchFn,
      `https://commons.wikimedia.org/w/api.php?${params}`,
      { 'User-Agent': USER_AGENT },
    );
    const pages = asArray(asRecord(asRecord(json).query).pages);
    const items = pages.flatMap((raw, rank) => {
      const page = asRecord(raw);
      const info = asRecord(asArray(page.imageinfo)[0]);
      const mime = asStr(info.mime);
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return [];
      const meta = asRecord(info.extmetadata);
      const licenseShort = asStr(asRecord(meta.LicenseShortName).value);
      if (!ccLicenseAllowed(licenseShort)) return [];
      const thumb = httpsUrl(asStr(info.thumburl));
      const original = httpsUrl(asStr(info.url));
      const width = asNum(info.width);
      const variants: { width: number; url: string }[] = [];
      if (thumb && /\/\d+px-/.test(thumb)) {
        for (const w of SRCSET_WIDTHS) {
          if (w <= Math.max(width, 400)) {
            variants.push({ width: w, url: thumb.replace(/\/\d+px-/, `/${w}px-`) });
          }
        }
      } else if (thumb || original) {
        variants.push({ width: Math.min(width || 1200, 1200), url: thumb || original });
      }
      if (variants.length === 0) return [];
      const title = asStr(page.title).replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '');
      return [
        {
          provider: 'wikimedia' as const,
          providerId: String(asNum(page.pageid) || rank),
          width,
          height: asNum(info.height),
          alt: cleanText(
            stripHtml(asStr(asRecord(meta.ImageDescription).value)) || title.replace(/_/g, ' '),
            200,
          ),
          tags: title.replace(/_/g, ' '),
          query,
          rank,
          license: {
            name: licenseShort,
            url: httpsUrl(asStr(asRecord(meta.LicenseUrl).value)),
            attributionRequired: /by/i.test(licenseShort) && !/cc0/i.test(licenseShort),
          },
          attribution: asStr(asRecord(meta.Artist).value)
            ? {
                name: stripHtml(asStr(asRecord(meta.Artist).value)).slice(0, 80),
                url: httpsUrl(asStr(info.descriptionurl)),
              }
            : null,
          sourceUrl: httpsUrl(asStr(info.descriptionurl)),
          variants,
          format: 'original' as const,
        },
      ];
    });
    return { status, retryAfterSec, items };
  },
};

const ADAPTERS: readonly ProviderAdapter[] = [
  pexelsAdapter,
  unsplashAdapter,
  pixabayAdapter,
  openverseAdapter,
  wikimediaAdapter,
];

// ---------------------------------------------------------------------------
// Filtering / scoring / dedupe.
// ---------------------------------------------------------------------------

const BANNED_TERMS = new Set([
  'woman', 'women', 'girl', 'girls', 'female', 'lady', 'ladies', 'bride',
  'bikini', 'lingerie', 'nude', 'naked', 'sexy', 'cleavage', 'watermark',
  'logo', 'icon', 'illustration', 'vector', 'clipart', 'cartoon',
  'drawing', 'sketch', 'screenshot', 'poster', 'banner', 'infographic',
]);

const orientationOf = (width: number, height: number): Exclude<MediaOrientation, 'any'> => {
  const ratio = width / Math.max(height, 1);
  return ratio > 1.08 ? 'landscape' : ratio < 0.92 ? 'portrait' : 'square';
};

interface FilterOpts {
  orientation: MediaOrientation;
  minWidth: number;
  relevanceTerms: readonly string[];
}

function scoreCandidate(
  candidate: RawCandidate,
  opts: FilterOpts,
): number | null {
  const { width, height } = candidate;
  if (width < opts.minWidth || height < MIN_HEIGHT) return null;
  const aspect = width / height;
  if (aspect < 0.35 || aspect > 2.8) return null;
  if (
    opts.orientation !== 'any' &&
    orientationOf(width, height) !== opts.orientation
  ) {
    return null;
  }
  if (candidate.variants.length === 0) return null;
  // SEC3 host allowlist: every srcset variant must be renderable
  // under the CSP img-src explicit host list.
  if (!candidate.variants.every((v) => isAllowedCustomNicheImageUrl(v.url))) {
    return null;
  }

  const textTokens = new Set(latinTokensOf(`${candidate.alt} ${candidate.tags}`));
  for (const token of textTokens) {
    if (BANNED_TERMS.has(token)) return null;
  }
  const queryTerms = new Set(latinTokensOf(candidate.query));
  let score = 0;
  let matched = 0;
  for (const term of opts.relevanceTerms) {
    if (!textTokens.has(term)) continue;
    matched += 1;
    score += queryTerms.has(term) ? 3 : 1.5;
  }
  // Curated providers already relevance-rank; a generic alt must not
  // empty the result (bank backfill would be less specific). The
  // zero-key providers are noisy enough to require a real match.
  const curated =
    candidate.provider === 'pexels' ||
    candidate.provider === 'unsplash' ||
    candidate.provider === 'pixabay';
  if (!curated && matched === 0) return null;
  score += Math.max(0, 2 - candidate.rank * 0.15);
  if (width >= 1600) score += 0.5;
  return Math.round(score * 100) / 100;
}

function canonicalUrlKey(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname}`.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

function toImage(candidate: RawCandidate, score: number): CustomNicheImage {
  const variants = [...candidate.variants].sort((a, b) => a.width - b.width);
  const main =
    variants.find((v) => v.width >= 1200) ?? variants[variants.length - 1];
  return {
    id: `${candidate.provider}:${candidate.providerId}`,
    provider: candidate.provider,
    url: main?.url ?? '',
    srcset: variants.map((v) => `${v.url} ${v.width}w`).join(', '),
    format: candidate.format,
    width: candidate.width,
    height: candidate.height,
    orientation: orientationOf(candidate.width, candidate.height),
    alt: candidate.alt,
    query: candidate.query,
    score,
    license: candidate.license,
    attribution: candidate.attribution,
    sourceUrl: candidate.sourceUrl,
  };
}

function bankBackfillImage(url: string, index: number): CustomNicheImage | null {
  const clean = httpsUrl(url);
  // SEC3: bank backfill obeys the same host allowlist as providers.
  if (!clean || !isAllowedCustomNicheImageUrl(clean)) return null;
  const base = clean.split('?')[0] ?? clean;
  const isPexels = base.includes('images.pexels.com');
  const variants = isPexels
    ? webpVariants(base, 1600, 'pexels')
    : [{ width: 1200, url: clean }];
  const main = variants.find((v) => v.width >= 1200) ?? variants[variants.length - 1];
  const pexelsId = /\/photos\/(\d+)\//.exec(base)?.[1];
  return {
    id: `niche-bank:${pexelsId ?? index}`,
    provider: 'niche-bank',
    url: main?.url ?? clean,
    srcset: variants.map((v) => `${v.url} ${v.width}w`).join(', '),
    format: isPexels ? 'webp' : 'original',
    // Registry entries are verified photos; exact pixel size is not
    // stored server-side, so report the served candidate honestly
    // as 1200x900 nominal rather than inventing dimensions.
    width: 1200,
    height: 900,
    orientation: 'landscape',
    alt: '',
    query: '',
    score: 0,
    license: LICENSES.pexels,
    attribution: null,
    sourceUrl: pexelsId ? `https://www.pexels.com/photo/${pexelsId}/` : '',
  };
}

// ---------------------------------------------------------------------------
// Semantic cache + circuit breakers + in-flight coalescing.
// Module scope: per warm serverless instance, best-effort only.
// ---------------------------------------------------------------------------

interface CacheEntry {
  signature: string;
  tokenHashes: Set<string>;
  niche: BrandPreviewNiche;
  orientation: MediaOrientation;
  expiresAt: number;
  result: CustomNicheMediaResult;
}

const resultCache = new Map<string, CacheEntry>();
const providerCooldownUntil = new Map<ProviderName, number>();
const inFlight = new Map<string, Promise<CustomNicheMediaResult>>();

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex').slice(0, 16);

function signatureOf(tokenHashes: Set<string>, niche: string, orientation: string): string {
  return createHash('sha256')
    .update(`${niche}|${orientation}|${[...tokenHashes].sort().join(',')}`)
    .digest('hex');
}

function cacheLookup(
  tokenHashes: Set<string>,
  niche: BrandPreviewNiche,
  orientation: MediaOrientation,
  targetCount: number,
  now: number,
): { result: CustomNicheMediaResult; kind: 'exact' | 'semantic' } | null {
  const signature = signatureOf(tokenHashes, niche, orientation);
  const exact = resultCache.get(signature);
  if (exact && exact.expiresAt > now && exact.result.images.length >= targetCount) {
    return { result: exact.result, kind: 'exact' };
  }
  let best: CacheEntry | null = null;
  let bestJaccard = 0;
  for (const entry of resultCache.values()) {
    if (entry.expiresAt <= now) continue;
    if (entry.niche !== niche || entry.orientation !== orientation) continue;
    if (entry.result.images.length < targetCount) continue;
    let intersection = 0;
    for (const token of tokenHashes) {
      if (entry.tokenHashes.has(token)) intersection += 1;
    }
    const union = tokenHashes.size + entry.tokenHashes.size - intersection;
    const jaccard = union === 0 ? 0 : intersection / union;
    if (jaccard > bestJaccard) {
      bestJaccard = jaccard;
      best = entry;
    }
  }
  return best && bestJaccard >= SEMANTIC_JACCARD_MIN
    ? { result: best.result, kind: 'semantic' }
    : null;
}

function cacheStore(
  tokenHashes: Set<string>,
  result: CustomNicheMediaResult,
  orientation: MediaOrientation,
  now: number,
): void {
  for (const [key, entry] of resultCache) {
    if (entry.expiresAt <= now) resultCache.delete(key);
  }
  while (resultCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = resultCache.keys().next().value;
    if (oldest === undefined) break;
    resultCache.delete(oldest);
  }
  const signature = signatureOf(tokenHashes, result.niche, orientation);
  resultCache.set(signature, {
    signature,
    tokenHashes,
    niche: result.niche,
    orientation,
    expiresAt:
      now + (result.source === 'niche-bank' ? CACHE_TTL_BANK_ONLY_MS : CACHE_TTL_MS),
    result: JSON.parse(JSON.stringify(result)) as CustomNicheMediaResult,
  });
}

/** Test hook: clear cache/breakers/in-flight between fixture cases. */
export function __resetCustomNicheMediaStateForTests(): void {
  resultCache.clear();
  providerCooldownUntil.clear();
  inFlight.clear();
}

// ---------------------------------------------------------------------------
// Core search.
// ---------------------------------------------------------------------------

function normalizeInput(input: CustomNicheMediaInput): {
  storeName: string;
  brief: string;
  niche: BrandPreviewNiche;
  subStyle: BrandPreviewSubStyle;
  targetCount: number;
  orientation: MediaOrientation;
  minWidth: number;
  categories: string[];
  productTitles: string[];
} {
  const storeName = cleanText(input.storeName, 80);
  const brief = cleanText(input.brief, 300);
  const niche = isBrandPreviewNiche(input.niche)
    ? input.niche
    : analyzeNicheLocally({ storeName, description: brief }).niche;
  const subStyle = normalizeSubStyle(niche, input.subStyle);
  const targetCount = Math.min(
    MAX_TARGET,
    Math.max(1, Math.round(input.targetCount ?? DEFAULT_TARGET) || DEFAULT_TARGET),
  );
  const orientation: MediaOrientation =
    input.orientation === 'landscape' ||
    input.orientation === 'portrait' ||
    input.orientation === 'square'
      ? input.orientation
      : 'any';
  const minWidth = Math.min(
    2400,
    Math.max(400, Math.round(input.minWidth ?? DEFAULT_MIN_WIDTH) || DEFAULT_MIN_WIDTH),
  );
  const categories = (input.categories ?? [])
    .slice(0, 4)
    .map((c) => cleanText(c, 40))
    .filter(Boolean);
  const productTitles = (input.products ?? [])
    .slice(0, 12)
    .map((p) => cleanText(typeof p === 'string' ? p : p?.title, 80))
    .filter(Boolean);
  return {
    storeName, brief, niche, subStyle, targetCount, orientation,
    minWidth, categories, productTitles,
  };
}

export async function searchCustomNicheMedia(
  input: CustomNicheMediaInput,
  deps: CustomNicheMediaDeps = {},
): Promise<CustomNicheMediaResult> {
  const fetchFn = deps.fetchFn ?? fetchWithTimeout;
  const vars = deps.envVars ?? env();
  const now = deps.now ?? Date.now;
  const norm = normalizeInput(input);
  const plan = planCustomNicheQueries({
    brief: norm.brief,
    storeName: norm.storeName,
    niche: norm.niche,
    subStyle: norm.subStyle,
    queries: input.queries,
    categories: norm.categories,
    productTitles: norm.productTitles,
  });

  const signatureTokens = new Set(
    [
      ...tokensOf(`${norm.storeName} ${norm.brief}`),
      ...plan.queries.flatMap((q) => latinTokensOf(q)),
      ...norm.categories.flatMap((c) => tokensOf(c)),
    ].map(hashToken),
  );

  const useCache = !deps.disableCache;
  if (useCache) {
    const hit = cacheLookup(
      signatureTokens, norm.niche, norm.orientation, norm.targetCount, now(),
    );
    if (hit) {
      const clone = JSON.parse(JSON.stringify(hit.result)) as CustomNicheMediaResult;
      clone.cached = true;
      clone.semanticCache = hit.kind;
      clone.images = clone.images.slice(0, norm.targetCount);
      clone.targetCount = norm.targetCount;
      clone.backfilled = clone.images.filter((i) => i.provider === 'niche-bank').length;
      return clone;
    }
    const signature = signatureOf(signatureTokens, norm.niche, norm.orientation);
    const pending = inFlight.get(signature);
    if (pending) return pending;
    const promise = runSearch().finally(() => inFlight.delete(signature));
    inFlight.set(signature, promise);
    return promise;
  }
  return runSearch();

  async function runSearch(): Promise<CustomNicheMediaResult> {
    const active = ADAPTERS.map((adapter) => ({
      adapter,
      key: adapter.keyOf(vars),
    }));
    const configuredCount = active.filter((a) => a.key !== null).length;
    const perPage = Math.min(
      30,
      Math.max(10, Math.ceil((norm.targetCount * 1.6) / Math.max(configuredCount, 1))),
    );
    // Every provider gets the primary query; a rotating secondary
    // query adds subject diversity without multiplying quota burn.
    const withSecondary = norm.targetCount > 12 || configuredCount < 3;

    const statuses = {} as CustomNicheMediaResult['providers'];
    const candidates: RawCandidate[] = [];

    await Promise.all(
      active.map(async ({ adapter, key }, providerIndex) => {
        if (key === null) {
          statuses[adapter.name] = {
            configured: false, ok: false, count: 0, state: 'not_configured',
          };
          return;
        }
        if (now() < (providerCooldownUntil.get(adapter.name) ?? 0)) {
          statuses[adapter.name] = {
            configured: true, ok: false, count: 0, state: 'cooldown',
          };
          return;
        }
        const queriesForProvider = [plan.queries[0] ?? 'online store products'];
        if (withSecondary && plan.queries.length > 1) {
          const secondary =
            plan.queries[1 + (providerIndex % (plan.queries.length - 1))];
          if (secondary && secondary !== queriesForProvider[0]) {
            queriesForProvider.push(secondary);
          }
        }
        let ok = false;
        let sawTimeout = false;
        let count = 0;
        for (const query of queriesForProvider) {
          try {
            const { status, retryAfterSec, items } = await adapter.search(
              fetchFn,
              key,
              query,
              { perPage, orientation: norm.orientation, minWidth: norm.minWidth },
            );
            if (status === 429 || status === 503) {
              const cooldownMs =
                retryAfterSec > 0
                  ? Math.min(BREAKER_MAX_MS, Math.max(BREAKER_MIN_MS, retryAfterSec * 1000))
                  : BREAKER_DEFAULT_MS;
              providerCooldownUntil.set(adapter.name, now() + cooldownMs);
              console.warn(
                `[custom-niche-media] ${adapter.name} http_${status}, cooldown ${Math.round(cooldownMs / 1000)}s`,
              );
              break;
            }
            if (status < 200 || status >= 300) {
              console.warn(`[custom-niche-media] ${adapter.name} http_${status}`);
              continue;
            }
            ok = true;
            count += items.length;
            candidates.push(...items);
          } catch (err) {
            sawTimeout =
              err instanceof Error &&
              (err.name === 'AbortError' || /abort|timeout/i.test(err.message));
            console.warn(
              `[custom-niche-media] ${adapter.name} ${sawTimeout ? 'timeout' : 'unreachable'}`,
            );
            // A timeout already burned the full budget; a secondary
            // query would double the latency for the same provider.
            if (sawTimeout) break;
          }
        }
        statuses[adapter.name] = {
          configured: true,
          ok,
          count,
          state: ok ? 'ok' : sawTimeout ? 'timeout' : 'error',
        };
      }),
    );

    const filterOpts: FilterOpts = {
      orientation: norm.orientation,
      minWidth: norm.minWidth,
      relevanceTerms: plan.relevanceTerms,
    };
    const seenIds = new Set<string>();
    const seenUrls = new Set<string>();
    const scored: { image: CustomNicheImage; score: number }[] = [];
    for (const candidate of candidates) {
      const score = scoreCandidate(candidate, filterOpts);
      if (score === null) continue;
      const image = toImage(candidate, score);
      const urlKey = canonicalUrlKey(image.url);
      if (seenIds.has(image.id) || seenUrls.has(urlKey)) continue;
      seenIds.add(image.id);
      seenUrls.add(urlKey);
      scored.push({ image, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const images = scored.slice(0, norm.targetCount).map((s) => s.image);

    // Backfill from the verified niche pool up to targetCount.
    let backfilled = 0;
    if (images.length < norm.targetCount) {
      const pool = deps.bankUrls ?? nicheMediaPool(norm.niche, norm.subStyle);
      for (let i = 0; i < pool.length && images.length < norm.targetCount; i += 1) {
        const bankImage = bankBackfillImage(pool[i] ?? '', i);
        if (!bankImage) continue;
        const urlKey = canonicalUrlKey(bankImage.url);
        if (seenIds.has(bankImage.id) || seenUrls.has(urlKey)) continue;
        seenIds.add(bankImage.id);
        seenUrls.add(urlKey);
        images.push(bankImage);
        backfilled += 1;
      }
    }

    const result: CustomNicheMediaResult = {
      source:
        backfilled === 0 ? 'providers' : images.length === backfilled ? 'niche-bank' : 'mixed',
      cached: false,
      semanticCache: 'miss',
      niche: norm.niche,
      subStyle: norm.subStyle,
      queries: plan.queries,
      querySource: plan.querySource,
      targetCount: norm.targetCount,
      backfilled,
      providers: statuses,
      images,
    };
    if (useCache) cacheStore(signatureTokens, result, norm.orientation, now());
    return result;
  }
}

// ---------------------------------------------------------------------------
// HTTP handler (router hook: 'brand-preview/custom-niche-media').
// ---------------------------------------------------------------------------

function rateIdentityIp(req: ApiRequest): string {
  const valid = (value: string): string => {
    const ip = value.trim().slice(0, 64);
    return /^[0-9a-fA-F.:]+$/.test(ip) ? ip : '';
  };
  const vercel = valid(header(req, 'x-vercel-forwarded-for').split(',')[0] ?? '');
  if (vercel) return vercel.toLowerCase();
  const e = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  if (e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production') return 'unknown';
  const real = valid(header(req, 'x-real-ip'));
  if (real) return real;
  const hops = header(req, 'x-forwarded-for').split(',');
  return valid(hops[hops.length - 1] ?? '') || 'unknown';
}

export async function customNicheMediaHandler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    if (req.method !== 'POST') {
      res.status(405).json({
        ok: false,
        errorCode: 'method_not_allowed',
        messageAr: 'الطريقة دي مش مدعومة.',
      });
      return;
    }
    if (!isSameOrigin(req)) {
      res.status(403).json({
        ok: false,
        errorCode: 'cross_origin',
        messageAr: 'الطلب ده من مصدر غير مسموح.',
      });
      return;
    }
    const body = parseBody(req);
    if (!body) {
      res.status(400).json({
        ok: false,
        errorCode: 'bad_body',
        messageAr: 'بيانات البحث مش صالحة — حاول تاني.',
      });
      return;
    }

    const input: CustomNicheMediaInput = {
      storeName: str(body.storeName, 80),
      brief: str(body.description ?? body.nicheBrief ?? body.brief, 300),
      niche: str(body.niche, 40),
      subStyle: str(body.subStyle, 40),
      queries: Array.isArray(body.queries)
        ? body.queries.slice(0, MAX_QUERIES).map((q) => str(q, MAX_QUERY_CHARS))
        : undefined,
      categories: Array.isArray(body.categories)
        ? body.categories.slice(0, 4).map((c) => str(c, 40))
        : undefined,
      products: Array.isArray(body.products)
        ? body.products.slice(0, 12).map((p) =>
            typeof p === 'string' ? str(p, 80) : { title: str(asRecord(p).title, 80) },
          )
        : undefined,
      targetCount: typeof body.targetCount === 'number' ? body.targetCount : undefined,
      orientation:
        body.orientation === 'landscape' ||
        body.orientation === 'portrait' ||
        body.orientation === 'square'
          ? body.orientation
          : 'any',
      minWidth: typeof body.minWidth === 'number' ? body.minWidth : undefined,
    };

    // Content-free request: deterministic bank answer, no provider
    // quota, no rate/Turnstile burn (mirrors analyze-niche).
    const hasContent =
      Boolean(input.storeName || input.brief) ||
      (input.queries?.some((q) => q.trim()) ?? false) ||
      isBrandPreviewNiche(input.niche);
    if (!hasContent) {
      const norm = normalizeInput(input);
      const pool = nicheMediaPool(norm.niche, norm.subStyle);
      const images = pool
        .map((url, i) => bankBackfillImage(url, i))
        .filter((img): img is CustomNicheImage => img !== null)
        .slice(0, norm.targetCount);
      res.status(200).json({
        ok: true,
        source: 'niche-bank',
        cached: false,
        semanticCache: 'miss',
        niche: norm.niche,
        subStyle: norm.subStyle,
        queries: [],
        querySource: 'deterministic',
        targetCount: norm.targetCount,
        backfilled: images.length,
        providers: {},
        images,
      });
      return;
    }

    const rate = await checkDurableRateLimit(
      `brand-preview-custom-media:ip:${rateIdentityIp(req)}`,
      RATE_LIMIT,
      RATE_WINDOW_SEC,
    );
    res.setHeader('X-RateLimit-Limit', String(RATE_LIMIT));
    if (rate.remaining >= 0) {
      res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    }
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        ok: false,
        errorCode: 'rate_limited',
        messageAr: 'طلبات صور كتير في وقت قصير — استنى شوية وحاول تاني.',
        retryAfterSec: rate.retryAfterSec,
      });
      return;
    }

    const verified = await verifyUser(req, body).catch(() => null);
    if (!verified && !(await enforceTurnstile(req, res, body, 'brand_preview_ai'))) {
      return;
    }

    const result = await searchCustomNicheMedia(input);
    res.status(200).json({ ok: true, ...result });
  } catch (err) {
    safeApiError(err, res, { scope: 'brand-preview/custom-niche-media', status: 502 });
  }
}

export default customNicheMediaHandler;
