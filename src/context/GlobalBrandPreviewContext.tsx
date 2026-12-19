// Sketch Order — Universal Brand Preview state (2026-12-19).
//
// One device-local "try your own brand" profile that every template
// card / demo / Studio preview can apply on top of its defaults.
// Every field is optional; an empty profile changes nothing.
//
// Storage split (never base64):
//  - meta (text fields + image ids + paused) -> localStorage
//    `sketch_brand_preview_meta_v1`, via safeJsonParse/safeLocalSet;
//  - image blobs -> IndexedDB via utils/previewMediaIdb, reached
//    ONLY through dynamic import() so this module stays statically
//    light for the store/template-card chunk (the uploader pipeline
//    must not ride along). Boot-resolve, upload and clear are the
//    only paths that load it.
//
// External store (useSyncExternalStore): getBrandPreviewSnapshot /
// subscribeBrandPreview work outside React (templateCardComposition),
// useGlobalBrandPreview is the React binding. `revision` increments
// on every apply-relevant change (data, paused, resolved URLs) so
// memoized previews can key on it.
//
// Account switch / sign-out (`sketch:account-switched`, lib/userScope)
// wipes meta + IDB + object URLs: the next account on a shared
// device never inherits the previous merchant's brand preview.
//
// Generation guard: every wipe (account switch, sign-out, manual
// clear, cross-tab meta removal/replacement) bumps `generation`.
// Uploads and modal applies capture it at start; if it changed by
// commit time the work belonged to the previous profile and is
// dropped (uploaded blob deleted), never resurrected over the new
// account. IDB wipes are serialized on the registry wipe chain and
// uploads await that chain, so a late clearAll cannot delete the
// new account's fresh blobs either.
//
// Paused rule (single source of truth): paused = the profile is
// kept but carries NOWHERE — not to cards/demo, not into Studio,
// not into a picker-only order (name/phone prefill included).
// Pressing «تطبيق» in the modal UNPAUSES: applying is the merchant
// saying "show this", so there is no applied-but-invisible state.
// A Studio config the merchant already imported/edited while active
// is their own work product and still travels with their order;
// pause only stops NEW carry-over.

import { useSyncExternalStore } from 'react';
import {
  isRecord,
  safeFiniteNonNeg,
  safeJsonParse,
  safeLocalGet,
  safeLocalSet,
} from '../lib/safe';
import { safeUrl } from '../utils/safe-url';
import {
  ensureNicheEngineLoaded,
  getLoadedNicheCopyBank,
  getLoadedNicheEngine,
  publishBrandPreview,
  queueBrandPreviewMediaWipe,
  whenBrandPreviewWipesSettled,
} from '../lib/brandPreviewRegistry';
import type {
  BrandPreviewNiche,
  BrandPreviewSubStyle,
} from '../utils/nicheMediaEngine';
import {
  customMediaForTemplate,
  normalizeBrandPreviewPlanFields,
  planFingerprint,
  type BrandPreviewPlanFields,
} from '../lib/brandPreviewPlan';

export type {
  ArchetypeCopyVariant,
  BrandPreviewPlan,
  BrandPreviewPlanFields,
  CustomMediaImage,
  CustomMediaMeta,
  CustomNiche,
  MediaDirective,
  SpecialTemplatePlan,
  VariantDecision,
} from '../lib/brandPreviewPlan';

export type { BrandPreviewNiche, BrandPreviewSubStyle };

// ---------------------------------------------------------------------------
// Types (spec-exact; every field optional except the merge mode and
// the update stamp, which always have a value)
// ---------------------------------------------------------------------------

/**
 * Field provenance (2026-12-19, Worker A): every copy/catalog field
 * the analysis can fill carries who wrote it. `user` = merchant
 * typed/edited it (never auto-purged; products/categories stash
 * per niche). `ai_auto` = analysis/smartComplete filled it and the
 * merchant has not edited it since (purged atomically on a niche /
 * subStyle switch, replaced by the new niche's copy at merge time).
 * Editing an ai_auto value flips it to `user` (see normalizeData's
 * prev-aware resolution + the suggestedFields tag).
 */
export type BrandPreviewFieldSource = 'user' | 'ai_auto';

export interface BrandPreviewFieldSources {
  heroTitle?: BrandPreviewFieldSource;
  description?: BrandPreviewFieldSource;
  announcementBar?: BrandPreviewFieldSource;
  heroLine1?: BrandPreviewFieldSource;
  heroLine2?: BrandPreviewFieldSource;
  categories?: BrandPreviewFieldSource;
  products?: BrandPreviewFieldSource;
  variantPreference?: BrandPreviewFieldSource;
  accentColor?: BrandPreviewFieldSource;
  /** Planner-plan provenance (integration G): plan fields are
   *  ai_auto (purged on a niche/subStyle switch unless a fresh
   *  plan lands in the same commit); variantsOverride is the
   *  merchant's own toggle (user, survives switches). */
  variantsOverride?: BrandPreviewFieldSource;
  variantsEnabled?: BrandPreviewFieldSource;
  variantDecision?: BrandPreviewFieldSource;
  customNiche?: BrandPreviewFieldSource;
  customNicheLabel?: BrandPreviewFieldSource;
  mediaDirective?: BrandPreviewFieldSource;
  imageSearchQueries?: BrandPreviewFieldSource;
  specialTemplatePlans?: BrandPreviewFieldSource;
  archetypeCopyVariants?: BrandPreviewFieldSource;
  brandPreviewPlan?: BrandPreviewFieldSource;
  customMediaImages?: BrandPreviewFieldSource;
}

export interface PreviewProductItem {
  id: string;
  title: string;
  price: number;
  /** Per-row provenance; absent on legacy rows (inferred from the
   *  suggestedFields tag at normalize time). */
  source?: BrandPreviewFieldSource;
  compareAtPrice?: number;
  /** Alias of compareAtPrice (modal draft spelling); normalization
   *  keeps both in sync, compareAtPrice is canonical. */
  compareAt?: number;
  category?: string;
  description?: string;
  /** IndexedDB blob id (utils/previewMediaIdb); never a data URL. */
  imageId?: string;
  /** Transient object URL for display; stripped before persisting. */
  imageObjectUrl?: string;
}

/** User products/categories parked under one niche key ('' = no
 *  niche). Restored only when that exact niche is active again —
 *  zero data loss across switches, no cross-niche leakage. */
export interface BrandPreviewNicheStashEntry {
  categories?: string[];
  products?: PreviewProductItem[];
}

export interface GlobalBrandPreviewData extends BrandPreviewPlanFields {
  storeName?: string;
  heroTitle?: string;
  description?: string;
  announcementBar?: string;
  /** Dedicated Special hero lines (copy variant / template plan /
   *  analysis). Hero display lines read these — never categories. */
  heroLine1?: string;
  heroLine2?: string;
  /** Preferred copy-bank variant id for the active niche (merchant
   *  pick = user, analysis pick = ai_auto). Unknown ids fall back
   *  to the seeded per-template variant at merge time. */
  variantPreference?: string;
  /** Provenance per field (see BrandPreviewFieldSource). */
  fieldSources?: BrandPreviewFieldSources;
  /** Per-category provenance (a merchant-added category beside
   *  ai_auto ones must not make the ai ones permanent). */
  categorySources?: Record<string, BrandPreviewFieldSource>;
  /** Per-niche stash of USER products/categories (key = niche id,
   *  '' = no niche). The active niche's entry mirrors the active
   *  user rows; other entries wait for their niche to return. */
  nicheStash?: Record<string, BrandPreviewNicheStashEntry>;
  logoImageId?: string;
  /** False = logo-only branding (hide store name beside the logo
   *  in every header/footer/cover). Absent/true = logo + name. */
  showStoreNameWithLogo?: boolean;
  accentColor?: string;
  fontFamily?: string;
  heroImageId?: string;
  secondaryImageId?: string;
  categories?: string[];
  products?: PreviewProductItem[];
  productMergeMode: 'prepend' | 'only_mine';
  /** true/absent = merchant categories merge with each template's;
   *  false = merchant categories replace them. */
  mergeCategories?: boolean;
  whatsappPhone?: string;
  contactEmail?: string;
  locationText?: string;
  workingHours?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  tiktokUrl?: string;
  /** Module 4 niche analysis (utils/nicheMediaEngine taxonomy).
   *  A niche alone activates the preview: unfilled image slots get
   *  niche media and smartComplete can suggest copy/products. */
  niche?: BrandPreviewNiche;
  subStyle?: BrandPreviewSubStyle;
  /** Merchant's own activity brief / analysis summary (<=300). */
  nicheBrief?: string;
  /** Default true when niche is set: unfilled slots show niche
   *  media. Explicit false restores each template's own images. */
  nicheMatchImages?: boolean;
  /** Fill empty heroTitle/description/categories/products (<2)
   *  with editable niche suggestions at merge time. */
  smartComplete?: boolean;
  /** Exact analysis-suggestion values the modal filled into empty
   *  fields (tagged, not merchant-entered). Turning smartComplete
   *  off purges fields still equal to their tag; merchant-edited
   *  values differ from the tag and are preserved. The tag itself
   *  never activates the preview or merges anywhere. */
  suggestedFields?: BrandPreviewSuggestedFields;
  updatedAt: number;
}

export interface BrandPreviewSuggestedFields {
  heroTitle?: string;
  description?: string;
  announcementBar?: string;
  heroLine1?: string;
  heroLine2?: string;
  variantPreference?: string;
  accentColor?: string;
  categories?: string[];
  products?: Array<{ id: string; title: string; price: number }>;
  /** Niche/subStyle the analysis ran for. A tag stamped for another
   *  niche is stale: merge paths ignore its fields and a switch
   *  purges them (legacy tags without a stamp are judged by value
   *  equality against the previously committed profile). */
  niche?: string;
  subStyle?: string;
}

export interface BrandPreviewUrls {
  logo?: string;
  hero?: string;
  secondary?: string;
  products: Record<string, string>;
}

export interface GlobalBrandPreviewState {
  data: GlobalBrandPreviewData;
  paused: boolean;
  revision: number;
  /** Bumped on every wipe / cross-tab replacement; uploads and
   *  modal applies captured under an older generation are dropped. */
  generation: number;
  /** True while imageIds exist whose object URLs are still being
   *  resolved from IDB. Studio/Buy import waits for this to clear
   *  instead of silently dropping the merchant's images. */
  imageUrlsPending: boolean;
  urls: BrandPreviewUrls;
}

export type BrandPreviewSnapshot = GlobalBrandPreviewState;
export type BrandPreviewImageKind = 'logo' | 'hero' | 'secondary';

export const BRAND_PREVIEW_META_KEY = 'sketch_brand_preview_meta_v1';
export const BRAND_PREVIEW_MAX_CATEGORIES = 4;
export const BRAND_PREVIEW_MAX_PRODUCTS = 12;

const ACCOUNT_SWITCHED_EVENT = 'sketch:account-switched';

const emptyData = (): GlobalBrandPreviewData => ({
  productMergeMode: 'prepend',
  updatedAt: 0,
});
const emptyUrls = (): BrandPreviewUrls => ({ products: {} });
const EMPTY_STATE: GlobalBrandPreviewState = {
  data: emptyData(),
  paused: false,
  revision: 0,
  generation: 0,
  imageUrlsPending: false,
  urls: emptyUrls(),
};

// ---------------------------------------------------------------------------
// Normalization: stored meta and update patches are untrusted input.
// Caps, type checks, safeUrl socials, no data: URLs anywhere.
// Text fields keep the merchant's spacing (controlled inputs must be
// able to type a trailing space); trimming happens at apply time in
// mergeBrandPreview and in filledFieldsCount.
// ---------------------------------------------------------------------------

const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.slice(0, max) : undefined;

const trimmed = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const clean = value.trim().slice(0, max);
  return clean === '' ? undefined : clean;
};

/** Image ids are IDB keys — a data:/blob: string here is corruption. */
const imageId = (value: unknown): string | undefined => {
  const clean = trimmed(value, 200);
  if (!clean || clean.startsWith('data:') || clean.startsWith('blob:')) return undefined;
  return clean;
};

export type BrandPreviewSocialKind = 'instagram' | 'facebook' | 'tiktok';

const SOCIAL_DOMAINS: Record<BrandPreviewSocialKind, string> = {
  instagram: 'instagram.com',
  facebook: 'facebook.com',
  tiktok: 'tiktok.com',
};
const SOCIAL_LABELS_AR: Record<BrandPreviewSocialKind, string> = {
  instagram: 'إنستجرام',
  facebook: 'فيسبوك',
  tiktok: 'تيك توك',
};
const SOCIAL_HANDLE_RE = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Validate/normalize one social field against ITS network:
 *  - '@handle' (or a bare handle) -> the network's own domain
 *    (tiktok keeps the @ in the path, instagram/facebook do not);
 *  - a pasted URL/host must belong to that network
 *    (www./m. subdomains allowed) — facebook.com in the instagram
 *    field, or any other domain, is an error, never stored;
 *  - anything else (javascript:, http:, junk) is an error.
 * Empty input is valid and means "keep the template's link".
 * The modal shows `errorAr` under the field and blocks apply;
 * normalizeData drops invalid values as defense in depth.
 */
export function validateBrandPreviewSocial(
  kind: BrandPreviewSocialKind,
  value: unknown,
): { url?: string; errorAr?: string } {
  const raw = trimmed(value, 500);
  if (!raw) return {};
  const domain = SOCIAL_DOMAINS[kind];
  const label = SOCIAL_LABELS_AR[kind];
  const wrongDomain = {
    errorAr: `الرابط ده مش رابط ${label} — حط رابط ${domain} أو اسم الحساب بس (مثال: @yourstore).`,
  };
  const handleUrl = (handle: string): string =>
    kind === 'tiktok'
      ? `https://${domain}/@${handle}`
      : `https://${domain}/${handle}`;
  if (raw.startsWith('@')) {
    const handle = raw.slice(1);
    return SOCIAL_HANDLE_RE.test(handle) ? { url: handleUrl(handle) } : wrongDomain;
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  const looksLikeHost = raw.includes('.') || raw.includes('/');
  if (!hasScheme && !looksLikeHost) {
    // Bare handle typed without @.
    return SOCIAL_HANDLE_RE.test(raw) ? { url: handleUrl(raw) } : wrongDomain;
  }
  const candidate = hasScheme ? raw : `https://${raw}`;
  const clean = safeUrl(candidate);
  if (!clean) return wrongDomain;
  let host = '';
  try {
    host = new URL(clean).hostname.toLowerCase();
  } catch {
    return wrongDomain;
  }
  if (host !== domain && host !== `www.${domain}` && host !== `m.${domain}`) {
    return wrongDomain;
  }
  return { url: clean };
}

const socialUrl = (
  kind: BrandPreviewSocialKind,
  value: unknown,
): string | undefined => validateBrandPreviewSocial(kind, value).url;

const accentColor = (value: unknown): string | undefined => {
  const raw = trimmed(value, 32);
  return raw && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(raw)
    ? raw
    : undefined;
};

const fontFamily = (value: unknown): string | undefined => {
  const raw = trimmed(value, 160);
  if (!raw) return undefined;
  const clean = raw.replace(/[<>{};]/g, '').trim();
  return clean === '' ? undefined : clean;
};

function normalizeCategories(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const clean = trimmed(item, 40);
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(clean);
    if (out.length >= BRAND_PREVIEW_MAX_CATEGORIES) break;
  }
  return out.length > 0 ? out : undefined;
}

function normalizeProducts(value: unknown): PreviewProductItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seenIds = new Set<string>();
  const out: PreviewProductItem[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    let id = trimmed(item.id, 120) ?? `preview-product-${out.length + 1}`;
    while (seenIds.has(id)) id = `${id}-x`;
    seenIds.add(id);
    const price = safeFiniteNonNeg(item.price, 0);
    const compareAt = safeFiniteNonNeg(item.compareAtPrice ?? item.compareAt, 0);
    const product: PreviewProductItem = {
      id,
      title: typeof item.title === 'string' ? item.title.slice(0, 120) : '',
      price,
    };
    if (item.source === 'user' || item.source === 'ai_auto') {
      product.source = item.source;
    }
    if (compareAt > price) {
      product.compareAtPrice = compareAt;
      product.compareAt = compareAt;
    }
    const category = trimmed(item.category, 40);
    if (category) product.category = category;
    const description = text(item.description, 500);
    if (description) product.description = description;
    const imgId = imageId(item.imageId);
    if (imgId) product.imageId = imgId;
    // Transient display URL: blob: only, never persisted (see below).
    if (typeof item.imageObjectUrl === 'string' && item.imageObjectUrl.startsWith('blob:')) {
      product.imageObjectUrl = item.imageObjectUrl;
    }
    out.push(product);
    if (out.length >= BRAND_PREVIEW_MAX_PRODUCTS) break;
  }
  return out.length > 0 ? out : undefined;
}

function normalizeSuggestedFields(
  value: unknown,
): BrandPreviewSuggestedFields | undefined {
  if (!isRecord(value)) return undefined;
  const out: BrandPreviewSuggestedFields = {};
  const heroTitle = text(value.heroTitle, 120);
  if (heroTitle) out.heroTitle = heroTitle;
  const description = text(value.description, 500);
  if (description) out.description = description;
  const announcementBar = text(value.announcementBar, 160);
  if (announcementBar) out.announcementBar = announcementBar;
  const heroLine1 = text(value.heroLine1, 80);
  if (heroLine1) out.heroLine1 = heroLine1;
  const heroLine2 = text(value.heroLine2, 80);
  if (heroLine2) out.heroLine2 = heroLine2;
  const variantPreference = trimmed(value.variantPreference, 80);
  if (variantPreference && /^[A-Za-z0-9_-]+$/.test(variantPreference)) {
    out.variantPreference = variantPreference;
  }
  const suggestedAccent = accentColor(value.accentColor);
  if (suggestedAccent) out.accentColor = suggestedAccent;
  const tagNiche = trimmed(value.niche, 40)?.toLowerCase();
  if (tagNiche && /^[a-z][a-z0-9_]*$/.test(tagNiche)) out.niche = tagNiche;
  const tagSubStyle = trimmed(value.subStyle, 40)?.toLowerCase();
  if (tagSubStyle && /^[a-z][a-z0-9_]*$/.test(tagSubStyle)) {
    out.subStyle = tagSubStyle;
  }
  const categories = normalizeCategories(value.categories);
  if (categories) out.categories = categories;
  if (Array.isArray(value.products)) {
    const products = value.products
      .filter(isRecord)
      .map((item) => ({
        id: trimmed(item.id, 120) ?? '',
        title: typeof item.title === 'string' ? item.title.slice(0, 120) : '',
        price: safeFiniteNonNeg(item.price, 0),
      }))
      .filter((item) => item.id && item.title.trim() !== '')
      .slice(0, BRAND_PREVIEW_MAX_PRODUCTS);
    if (products.length > 0) out.products = products;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

const sameStringArray = (
  a: string[] | undefined,
  b: string[] | undefined,
): boolean =>
  Array.isArray(a) &&
  Array.isArray(b) &&
  a.length === b.length &&
  a.every((item, i) => item === b[i]);

/**
 * Apply the suggestedFields tag to normalized data. smartComplete
 * not explicitly true -> purge every field still equal to its tag
 * (analysis suggestions are never baked permanently) and drop the
 * tag. smartComplete on -> keep only tag entries that still match
 * the current value (a merchant edit untags that field, so a later
 * toggle-off preserves it).
 */
/** Scalar fields analysis can fill (provenance-tracked). */
const AI_SCALAR_FIELDS = [
  'heroTitle',
  'description',
  'announcementBar',
  'heroLine1',
  'heroLine2',
  'variantPreference',
  'accentColor',
] as const;
type AiScalarField = (typeof AI_SCALAR_FIELDS)[number];

/** Banned label: never survives in ai_auto copy (merchant-typed
 *  text is their own and is left alone — zero data loss). */
const BANNED_AI_LABEL = /\u0645\u062d\u062a\u0634\u0645/;

function applySuggestedFieldsTag(
  data: GlobalBrandPreviewData,
  suggested: BrandPreviewSuggestedFields | undefined,
): void {
  if (!suggested) return;
  if (data.smartComplete !== true) {
    for (const field of AI_SCALAR_FIELDS) {
      if (suggested[field] && data[field] === suggested[field]) {
        delete data[field];
      }
    }
    if (suggested.categories && data.categories) {
      const tagged = new Set(suggested.categories);
      const kept = data.categories.filter((c) => !tagged.has(c));
      if (kept.length > 0) data.categories = kept;
      else delete data.categories;
    }
    if (suggested.products && data.products) {
      const kept = data.products.filter(
        (product) =>
          !suggested.products?.some(
            (tag) =>
              tag.id === product.id &&
              tag.title === product.title &&
              tag.price === product.price,
          ),
      );
      if (kept.length > 0) data.products = kept;
      else delete data.products;
    }
    return;
  }
  const pruned: BrandPreviewSuggestedFields = {};
  for (const field of AI_SCALAR_FIELDS) {
    if (suggested[field] && data[field] === suggested[field]) {
      pruned[field] = suggested[field];
    }
  }
  if (suggested.categories && data.categories) {
    // Keep the tag for ai categories still present even after the
    // merchant added their own beside them (per-category source).
    const present = new Set(data.categories);
    const kept = suggested.categories.filter((c) => present.has(c));
    if (kept.length > 0) pruned.categories = kept;
  }
  if (suggested.products && data.products) {
    const kept = suggested.products.filter((tag) =>
      data.products?.some(
        (product) =>
          product.id === tag.id &&
          product.title === tag.title &&
          product.price === tag.price,
      ),
    );
    if (kept.length > 0) pruned.products = kept;
  }
  if (Object.keys(pruned).length > 0) {
    if (suggested.niche) pruned.niche = suggested.niche;
    if (suggested.subStyle) pruned.subStyle = suggested.subStyle;
    data.suggestedFields = pruned;
  }
}

function normalizeFieldSources(
  value: unknown,
): BrandPreviewFieldSources | undefined {
  if (!isRecord(value)) return undefined;
  const out: BrandPreviewFieldSources = {};
  for (const field of [
    ...AI_SCALAR_FIELDS,
    'categories',
    'products',
    'variantsOverride',
    'variantsEnabled',
    'variantDecision',
    'customNiche',
    'customNicheLabel',
    'mediaDirective',
    'imageSearchQueries',
    'specialTemplatePlans',
    'archetypeCopyVariants',
    'brandPreviewPlan',
    'customMediaImages',
  ] as const) {
    const source = value[field];
    if (source === 'user' || source === 'ai_auto') out[field] = source;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeCategorySources(
  value: unknown,
): Record<string, BrandPreviewFieldSource> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, BrandPreviewFieldSource> = {};
  for (const [category, source] of Object.entries(value)) {
    const clean = trimmed(category, 40);
    if (clean && (source === 'user' || source === 'ai_auto')) {
      out[clean] = source;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeNicheStash(
  value: unknown,
): Record<string, BrandPreviewNicheStashEntry> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, BrandPreviewNicheStashEntry> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (Object.keys(out).length >= 20) break;
    if (key !== '' && !/^[a-z][a-z0-9_]*$/.test(key)) continue;
    if (!isRecord(entry)) continue;
    const stashEntry: BrandPreviewNicheStashEntry = {};
    const categories = normalizeCategories(entry.categories);
    if (categories) stashEntry.categories = categories;
    const products = normalizeProducts(entry.products);
    if (products) stashEntry.products = products;
    if (stashEntry.categories || stashEntry.products) out[key] = stashEntry;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Resolve provenance for normalized data. `prev` is the previously
 * committed profile on the update path (raw = {...prev, ...patch}):
 * an unchanged value keeps its source, a changed value that matches
 * the new suggestedFields tag is fresh ai_auto, any other change is
 * a merchant edit -> user (even when the draft row still carries
 * the old ai_auto stamp). Without prev (boot / cross-tab / stored
 * meta) explicit sources are trusted, tag-equal values are ai_auto,
 * everything else present is user. Banned-label ai_auto copy is
 * dropped here so it can never render or persist.
 */
function resolveProvenance(
  data: GlobalBrandPreviewData,
  raw: Record<string, unknown>,
  prev: GlobalBrandPreviewData | undefined,
): void {
  const explicit = normalizeFieldSources(raw.fieldSources ?? raw.sources);
  const tag = data.suggestedFields;
  const sources: BrandPreviewFieldSources = {};

  for (const field of AI_SCALAR_FIELDS) {
    const value = data[field];
    if (!value) continue;
    let source: BrandPreviewFieldSource;
    if (prev && value === prev[field] && prev.fieldSources?.[field]) {
      source = prev.fieldSources[field] as BrandPreviewFieldSource;
    } else if (tag?.[field] && value === tag[field]) {
      source = 'ai_auto';
    } else if (
      explicit?.[field] &&
      (!prev ||
        explicit[field] !== prev.fieldSources?.[field] ||
        value === prev[field])
    ) {
      source = explicit[field] as BrandPreviewFieldSource;
    } else {
      source = 'user';
    }
    if (
      source === 'ai_auto' &&
      (BANNED_AI_LABEL.test(value) || data.smartComplete !== true)
    ) {
      delete data[field];
      if (tag) delete tag[field];
      continue;
    }
    sources[field] = source;
  }

  if (data.categories) {
    const explicitCats = normalizeCategorySources(raw.categorySources);
    const tagged = new Set(tag?.categories ?? []);
    const categorySources: Record<string, BrandPreviewFieldSource> = {};
    const kept: string[] = [];
    for (const category of data.categories) {
      let source: BrandPreviewFieldSource;
      if (
        prev?.categories?.includes(category) &&
        prev.categorySources?.[category]
      ) {
        source = prev.categorySources[category] as BrandPreviewFieldSource;
      } else if (tagged.has(category)) {
        source = 'ai_auto';
      } else if (explicitCats?.[category] && !prev?.categories?.includes(category)) {
        source = explicitCats[category] as BrandPreviewFieldSource;
      } else if (explicitCats?.[category] && !prev) {
        source = explicitCats[category] as BrandPreviewFieldSource;
      } else {
        source = 'user';
      }
      if (
        source === 'ai_auto' &&
        (BANNED_AI_LABEL.test(category) || data.smartComplete !== true)
      ) {
        continue;
      }
      categorySources[category] = source;
      kept.push(category);
    }
    if (kept.length > 0) {
      data.categories = kept;
      data.categorySources = categorySources;
      sources.categories = kept.every((c) => categorySources[c] === 'ai_auto')
        ? 'ai_auto'
        : 'user';
    } else {
      delete data.categories;
      delete data.categorySources;
    }
  }

  if (data.products) {
    const prevById = new Map((prev?.products ?? []).map((prod) => [prod.id, prod]));
    const kept: PreviewProductItem[] = [];
    for (const product of data.products) {
      const prevProduct = prevById.get(product.id);
      const unchanged =
        prevProduct !== undefined &&
        prevProduct.title === product.title &&
        prevProduct.price === product.price &&
        (prevProduct.category ?? '') === (product.category ?? '') &&
        (prevProduct.description ?? '') === (product.description ?? '') &&
        (prevProduct.compareAtPrice ?? 0) === (product.compareAtPrice ?? 0);
      const tagMatch = (tag?.products ?? []).some(
        (entry) =>
          entry.id === product.id &&
          entry.title === product.title &&
          entry.price === product.price,
      );
      let source: BrandPreviewFieldSource;
      if (unchanged && prevProduct?.source) {
        source = prevProduct.source;
      } else if (tagMatch && !unchanged) {
        source = 'ai_auto';
      } else if (
        product.source &&
        (!prevProduct || product.source !== prevProduct.source || unchanged)
      ) {
        source = product.source;
      } else if (tagMatch) {
        source = 'ai_auto';
      } else {
        source = 'user';
      }
      if (
        source === 'ai_auto' &&
        (BANNED_AI_LABEL.test(product.title) ||
          BANNED_AI_LABEL.test(product.description ?? '') ||
          data.smartComplete !== true)
      ) {
        continue;
      }
      kept.push({ ...product, source });
    }
    if (kept.length > 0) {
      data.products = kept;
      sources.products = kept.every((prod) => prod.source === 'ai_auto')
        ? 'ai_auto'
        : 'user';
    } else {
      delete data.products;
    }
  }

  // Planner-plan provenance: present plan fields are ai_auto
  // (analysis output), variantsOverride is the merchant's toggle.
  const planSourceFields = [
    'variantDecision', 'customNiche', 'customNicheLabel',
    'mediaDirective', 'imageSearchQueries', 'specialTemplatePlans',
    'archetypeCopyVariants', 'brandPreviewPlan', 'customMediaImages',
  ] as const;
  for (const field of planSourceFields) {
    if (data[field] !== undefined) sources[field] = 'ai_auto';
  }
  if (data.variantsOverride !== undefined) {
    sources.variantsOverride = 'user';
  }
  if (data.variantsEnabled !== undefined) {
    sources.variantsEnabled =
      data.variantsOverride !== undefined ? 'user' : 'ai_auto';
  }

  if (Object.keys(sources).length > 0) data.fieldSources = sources;
  else delete data.fieldSources;

  if (tag) {
    // Stamp an unstamped (legacy / fresh-analysis) tag with the
    // niche it was committed under — never during a switch, where
    // the switch transform decides stale vs fresh by value first.
    const nicheUnchanged =
      !prev || (prev.niche ?? '') === (data.niche ?? '');
    if (!tag.niche && data.niche && nicheUnchanged) {
      tag.niche = data.niche;
      if (data.subStyle) tag.subStyle = data.subStyle;
    }
    const hasEntries = Object.keys(tag).some(
      (key) => key !== 'niche' && key !== 'subStyle',
    );
    if (!hasEntries) delete data.suggestedFields;
  }
}

function normalizeData(
  raw: unknown,
  prev?: GlobalBrandPreviewData,
): GlobalBrandPreviewData {
  const src: Record<string, unknown> = isRecord(raw) ? raw : {};
  const data: GlobalBrandPreviewData = {
    productMergeMode: src.productMergeMode === 'only_mine' ? 'only_mine' : 'prepend',
    updatedAt: safeFiniteNonNeg(src.updatedAt, 0),
  };
  const assign = <K extends keyof GlobalBrandPreviewData>(
    key: K,
    value: GlobalBrandPreviewData[K] | undefined,
  ): void => {
    if (value !== undefined) data[key] = value;
  };
  // Alias spellings the preview modal commits (whatsapp, announcement,
  // instagram, ...): an alias key present in the patch wins over the
  // stored primary, so clearing the field in the modal really clears
  // it. Persisted meta only ever carries the primary names.
  const pick = (primary: string, alias: string): unknown =>
    alias in src ? src[alias] : src[primary];
  assign('storeName', text(src.storeName, 80));
  assign('heroTitle', text(src.heroTitle, 120));
  assign('description', text(src.description, 500));
  assign('announcementBar', text(pick('announcementBar', 'announcement'), 160));
  assign('heroLine1', text(src.heroLine1, 80));
  assign('heroLine2', text(src.heroLine2, 80));
  const variantPreference = trimmed(src.variantPreference, 80);
  if (variantPreference && /^[A-Za-z0-9_-]+$/.test(variantPreference)) {
    data.variantPreference = variantPreference;
  }
  assign('logoImageId', imageId(src.logoImageId));
  assign('accentColor', accentColor(pick('accentColor', 'accent')));
  assign('fontFamily', fontFamily(pick('fontFamily', 'font')));
  assign('heroImageId', imageId(src.heroImageId));
  assign('secondaryImageId', imageId(src.secondaryImageId));
  assign('categories', normalizeCategories(src.categories));
  assign('products', normalizeProducts(src.products));
  assign('whatsappPhone', trimmed(pick('whatsappPhone', 'whatsapp'), 32));
  assign('contactEmail', trimmed(pick('contactEmail', 'email'), 120));
  assign('locationText', text(pick('locationText', 'location'), 160));
  assign('workingHours', text(pick('workingHours', 'hours'), 120));
  assign('instagramUrl', socialUrl('instagram', pick('instagramUrl', 'instagram')));
  assign('facebookUrl', socialUrl('facebook', pick('facebookUrl', 'facebook')));
  assign('tiktokUrl', socialUrl('tiktok', pick('tiktokUrl', 'tiktok')));
  // Module 4 niche fields. Shape-checked here (the engine enum is
  // the authority at merge/analyze time, so an unknown future niche
  // id persists harmlessly and simply yields no niche media).
  // subStyle/nicheBrief without a niche are orphans — dropped.
  const nicheId = (value: unknown): string | undefined => {
    const clean = trimmed(value, 40)?.toLowerCase();
    return clean && /^[a-z][a-z0-9_]*$/.test(clean) ? clean : undefined;
  };
  const niche = nicheId(src.niche);
  if (niche) {
    data.niche = niche as BrandPreviewNiche;
    const subStyle = nicheId(src.subStyle);
    if (subStyle) data.subStyle = subStyle as BrandPreviewSubStyle;
    assign('nicheBrief', text(src.nicheBrief, 300));
  }
  if (typeof src.nicheMatchImages === 'boolean') {
    data.nicheMatchImages = src.nicheMatchImages;
  }
  if (typeof src.smartComplete === 'boolean') {
    data.smartComplete = src.smartComplete;
  }
  // Stored only when false (absent = show name beside logo).
  if (src.showStoreNameWithLogo === false) {
    data.showStoreNameWithLogo = false;
  }
  assign('nicheStash', normalizeNicheStash(src.nicheStash));
  // Planner plan whitelist (integration G): only the named fields
  // persist, nested/flat mirror each other, variantsEnabled is
  // derived. Unknown keys in the patch/meta are dropped here.
  Object.assign(data, normalizeBrandPreviewPlanFields(src));
  applySuggestedFieldsTag(data, normalizeSuggestedFields(src.suggestedFields));
  resolveProvenance(data, src, prev);
  // Stored only when false (absent = merge, the default). Alias
  // spellings from the modal draft are honored like the others.
  const mergeCategoriesRaw = pick('mergeCategories', 'categoryMergeMode');
  if (mergeCategoriesRaw === false) data.mergeCategories = false;
  return data;
}

/** Meta form: imageObjectUrl stripped, so base64/blob never persists. */
function persistableData(data: GlobalBrandPreviewData): GlobalBrandPreviewData {
  const strip = (products: PreviewProductItem[]): PreviewProductItem[] =>
    products.map((product) => {
      const { imageObjectUrl: _transient, ...rest } = product;
      return rest;
    });
  if (!data.products && !data.nicheStash) return data;
  return {
    ...data,
    ...(data.products ? { products: strip(data.products) } : {}),
    ...(data.nicheStash
      ? {
          nicheStash: Object.fromEntries(
            Object.entries(data.nicheStash).map(([key, entry]) => [
              key,
              {
                ...entry,
                ...(entry.products ? { products: strip(entry.products) } : {}),
              },
            ]),
          ),
        }
      : {}),
  };
}

const dataFingerprint = (data: GlobalBrandPreviewData): string =>
  JSON.stringify({ ...persistableData(data), updatedAt: 0 });

// ---------------------------------------------------------------------------
// Filled / active
// ---------------------------------------------------------------------------

/**
 * How many preview fields carry a value (categories and products each
 * count once, as one field; productMergeMode/updatedAt never count).
 * A product counts only once it has a title — draft rows do not
 * activate the preview on their own.
 */
export function filledFieldsCount(
  data: GlobalBrandPreviewData | null | undefined,
): number {
  if (!data) return 0;
  const has = (value: string | undefined): boolean =>
    typeof value === 'string' && value.trim() !== '';
  let count = 0;
  if (has(data.storeName)) count += 1;
  if (has(data.heroTitle)) count += 1;
  if (has(data.heroLine1)) count += 1;
  if (has(data.description)) count += 1;
  if (has(data.announcementBar)) count += 1;
  if (has(data.logoImageId)) count += 1;
  if (has(data.accentColor)) count += 1;
  if (has(data.fontFamily)) count += 1;
  if (has(data.heroImageId)) count += 1;
  if (has(data.secondaryImageId)) count += 1;
  if ((data.categories ?? []).some((c) => c.trim() !== '')) count += 1;
  if ((data.products ?? []).some((p) => p.title.trim() !== '')) count += 1;
  if (has(data.whatsappPhone)) count += 1;
  if (has(data.contactEmail)) count += 1;
  if (has(data.locationText)) count += 1;
  if (has(data.workingHours)) count += 1;
  if (has(data.instagramUrl)) count += 1;
  if (has(data.facebookUrl)) count += 1;
  if (has(data.tiktokUrl)) count += 1;
  // Niche alone activates (niche media / smartComplete are the
  // preview); the toggles and brief alone never do.
  if (has(data.niche)) count += 1;
  return count;
}

/** Active = something filled and not paused. Defaults to live state. */
export function isBrandPreviewActive(snapshot?: BrandPreviewSnapshot | null): boolean {
  const state = snapshot ?? getBrandPreviewSnapshot();
  return !state.paused && filledFieldsCount(state.data) > 0;
}

/** Provenance of one field (undefined = field empty). Falls back
 *  to the suggestedFields tag for legacy data without fieldSources. */
export function brandPreviewFieldSource(
  data: GlobalBrandPreviewData | null | undefined,
  field: keyof BrandPreviewFieldSources,
): BrandPreviewFieldSource | undefined {
  if (!data) return undefined;
  const explicit = data.fieldSources?.[field];
  if (explicit) return explicit;
  const tag = data.suggestedFields;
  if (!tag) return undefined;
  if (field === 'categories') {
    return data.categories?.length &&
      sameStringArray(data.categories, tag.categories)
      ? 'ai_auto'
      : undefined;
  }
  if (field === 'products') {
    return data.products?.length &&
      data.products.every((product) =>
        (tag.products ?? []).some(
          (entry) =>
            entry.id === product.id &&
            entry.title === product.title &&
            entry.price === product.price,
        ),
      )
      ? 'ai_auto'
      : undefined;
  }
  const value = data[field as AiScalarField];
  return value && tag[field as AiScalarField] === value
    ? 'ai_auto'
    : undefined;
}

/** Product/image counts for clear-all confirmations: filledFields
 *  counts products as ONE field, so a confirm keyed on it alone
 *  understates what is about to be deleted. */
export function brandPreviewClearCounts(
  snapshot?: Pick<BrandPreviewSnapshot, 'data'> | null,
): {
  products: number;
  images: number;
} {
  const state = snapshot ?? getBrandPreviewSnapshot();
  // Stashed user rows count too: clear-all deletes them as well,
  // and the confirm must not understate that (zero data loss rule).
  const stashed = Object.values(state.data.nicheStash ?? {}).flatMap(
    (entry) => entry.products ?? [],
  );
  const activeIds = new Set((state.data.products ?? []).map((prod) => prod.id));
  const allProducts = [
    ...(state.data.products ?? []),
    ...stashed.filter((prod) => !activeIds.has(prod.id)),
  ];
  const products = allProducts.filter(
    (prod) => prod.title.trim() !== '' || prod.imageId,
  ).length;
  const images =
    (state.data.logoImageId ? 1 : 0) +
    (state.data.heroImageId ? 1 : 0) +
    (state.data.secondaryImageId ? 1 : 0) +
    allProducts.filter((prod) => prod.imageId).length;
  return { products, images };
}

/** Image ids in the profile that have no resolved object URL yet
 *  (still resolving, or the blob is gone). Import paths check this
 *  after awaiting resolution so images are never silently dropped. */
export function missingBrandPreviewImageCount(
  snapshot?: BrandPreviewSnapshot | null,
): number {
  const state = snapshot ?? getBrandPreviewSnapshot();
  let missing = 0;
  if (state.data.logoImageId && !state.urls.logo) missing += 1;
  if (state.data.heroImageId && !state.urls.hero) missing += 1;
  if (state.data.secondaryImageId && !state.urls.secondary) missing += 1;
  for (const product of state.data.products ?? []) {
    if (product.imageId && !state.urls.products[product.id]) missing += 1;
  }
  return missing;
}

// ---------------------------------------------------------------------------
// External store
// ---------------------------------------------------------------------------

let state: GlobalBrandPreviewState = EMPTY_STATE;
let booted = false;
/** Bumped on wipe so in-flight IDB resolves cannot resurrect URLs. */
let generation = 0;
const listeners = new Set<() => void>();

function emit(): void {
  publishBrandPreview(state);
  for (const listener of [...listeners]) listener();
}

function persist(): void {
  const pristine =
    filledFieldsCount(state.data) === 0 &&
    !state.paused &&
    state.data.productMergeMode === 'prepend' &&
    state.data.mergeCategories !== false &&
    state.data.nicheMatchImages === undefined &&
    state.data.smartComplete === undefined &&
    !state.data.nicheStash &&
    !state.data.variantPreference &&
    !state.data.brandPreviewPlan &&
    state.data.variantsOverride === undefined &&
    !state.data.customMediaImages;
  if (pristine) {
    try {
      localStorage.removeItem(BRAND_PREVIEW_META_KEY);
    } catch {
      // Private mode: nothing persisted, nothing to remove.
    }
    return;
  }
  safeLocalSet(
    BRAND_PREVIEW_META_KEY,
    JSON.stringify({ data: persistableData(state.data), paused: state.paused }),
  );
}

const SLOT_ID_KEY: Record<BrandPreviewImageKind, 'logoImageId' | 'heroImageId' | 'secondaryImageId'> = {
  logo: 'logoImageId',
  hero: 'heroImageId',
  secondary: 'secondaryImageId',
};

function allImageIds(data: GlobalBrandPreviewData): Set<string> {
  const ids = new Set<string>();
  if (data.logoImageId) ids.add(data.logoImageId);
  if (data.heroImageId) ids.add(data.heroImageId);
  if (data.secondaryImageId) ids.add(data.secondaryImageId);
  for (const product of data.products ?? []) {
    if (product.imageId) ids.add(product.imageId);
  }
  // Stashed user product blobs are still referenced: a niche switch
  // must never orphan-delete the parked niche's uploads.
  for (const entry of Object.values(data.nicheStash ?? {})) {
    for (const product of entry.products ?? []) {
      if (product.imageId) ids.add(product.imageId);
    }
  }
  return ids;
}

/**
 * Module 4 derived niche URLs. A URL slot WITHOUT a backing
 * imageId is derived, never a merchant upload: when a niche is set
 * and nicheMatchImages !== false, unfilled hero/secondary/product
 * slots carry niche-media URLs (seeded on the brand, so template
 * cards — which read urls.hero directly — show the niche look).
 * Merchant uploads (imageId-backed) always win; toggling
 * nicheMatchImages off or clearing the niche drops every derived
 * URL and restores template images. Studio/Buy merge re-picks
 * niche media per template slug and treats only imageId-backed
 * URLs as merchant uploads (mergeBrandPreview), so carry-over
 * still gets diverse per-template image URLs.
 */
function deriveNicheUrls(
  data: GlobalBrandPreviewData,
  urls: BrandPreviewUrls,
): BrandPreviewUrls {
  const next: BrandPreviewUrls = {
    ...(data.logoImageId && urls.logo ? { logo: urls.logo } : {}),
    ...(data.heroImageId && urls.hero ? { hero: urls.hero } : {}),
    ...(data.secondaryImageId && urls.secondary
      ? { secondary: urls.secondary }
      : {}),
    products: {},
  };
  for (const product of data.products ?? []) {
    if (product.imageId && urls.products[product.id]) {
      next.products[product.id] = urls.products[product.id] as string;
    }
  }
  if (!data.niche || data.nicheMatchImages === false) return next;
  const engine = getLoadedNicheEngine();
  const selection =
    engine && engine.isBrandPreviewNiche(data.niche)
      ? engine.nicheMediaForTemplate({
          niche: data.niche,
          subStyle: data.subStyle,
          templateSlug: data.storeName?.trim() || data.niche,
          productCount: Math.max(6, data.products?.length ?? 0),
          // Exact per-product bucket allocation (integration G).
          products: (data.products ?? []).map((product) => ({
            category: product.category,
            title: product.title,
          })),
        })
      : null;
  // Custom-niche-media results lead (merchant-specific photos);
  // the verified niche bank backfills whatever they cannot cover.
  const custom = customMediaForTemplate({
    images: data.customMediaImages,
    templateSlug: data.storeName?.trim() || data.niche,
    productCount: Math.max(6, data.products?.length ?? 0),
    backfill: selection
      ? {
          hero: selection.hero,
          secondary: selection.secondary,
          products: selection.products,
        }
      : undefined,
  });
  if (!custom.hero && !selection) return next;
  if (!data.heroImageId && custom.hero) next.hero = custom.hero;
  if (!data.secondaryImageId && custom.secondary) {
    next.secondary = custom.secondary;
  }
  (data.products ?? []).forEach((product, index) => {
    if (!product.imageId && custom.products[index]) {
      next.products[product.id] = custom.products[index] as string;
    }
  });
  return next;
}

const urlsEqual = (a: BrandPreviewUrls, b: BrandPreviewUrls): boolean =>
  a.logo === b.logo &&
  a.hero === b.hero &&
  a.secondary === b.secondary &&
  Object.keys(a.products).length === Object.keys(b.products).length &&
  Object.entries(a.products).every(([id, url]) => b.products[id] === url);

/**
 * Lazy-load the niche engine when the profile needs it (niche media
 * or smartComplete), then re-derive URLs and bump revision so cards
 * re-render with the niche look. No niche -> engine never loads.
 */
function ensureNicheEngineForState(): void {
  const { data } = state;
  if (!data.niche) return;
  // Engine + this niche's lazy copy bank (Task A) both gate the
  // adapted look; a niche switch reloads the bank for the new niche.
  const loadedEngine = getLoadedNicheEngine();
  if (
    loadedEngine &&
    getLoadedNicheCopyBank(data.niche) &&
    loadedEngine.isNicheMediaBankLoaded(data.niche)
  ) {
    return;
  }
  if (data.nicheMatchImages === false && data.smartComplete !== true) return;
  const requestedNiche = data.niche;
  void ensureNicheEngineLoaded(requestedNiche).then((engine) => {
    if (!engine) return;
    // Cache invalidation on switch: a bank load started for the old
    // niche must not re-derive/republish over the new niche's state.
    // The switch commit already triggered the new niche's load.
    if (state.data.niche !== requestedNiche) {
      ensureNicheEngineForState();
      return;
    }
    const urls = deriveNicheUrls(state.data, state.urls);
    if (urlsEqual(urls, state.urls)) {
      // Still bump once: lite merge / smartComplete read the engine
      // synchronously and need a re-render to pick it up.
      if (!state.data.niche) return;
    }
    state = { ...state, urls, revision: state.revision + 1 };
    emit();
  });
}

/**
 * Resolve object URLs for every imageId that lacks one (boot, or an
 * update that referenced a stored blob directly). Dynamic import
 * keeps previewMediaIdb + the uploader out of the static graph.
 * Stale generations and ids that changed mid-flight are dropped.
 */
const resolvingIds = new Set<string>();

function syncImageUrlsPending(): void {
  const pending = resolvingIds.size > 0;
  if (state.imageUrlsPending === pending) return;
  state = { ...state, imageUrlsPending: pending };
  emit();
}

function resolveMissingUrls(): void {
  const gen = generation;
  const wanted: Array<{ apply: (url: string) => void; id: string }> = [];
  const { data, urls } = state;
  (Object.keys(SLOT_ID_KEY) as BrandPreviewImageKind[]).forEach((kind) => {
    const id = data[SLOT_ID_KEY[kind]];
    if (id && !urls[kind]) {
      wanted.push({
        id,
        apply: (url) => {
          if (state.data[SLOT_ID_KEY[kind]] !== id) return;
          state = { ...state, urls: { ...state.urls, [kind]: url } };
        },
      });
    }
  });
  for (const product of data.products ?? []) {
    if (product.imageId && !urls.products[product.id]) {
      const { id: productId, imageId: imgId } = product;
      wanted.push({
        id: imgId,
        apply: (url) => {
          const current = (state.data.products ?? []).find((p) => p.id === productId);
          if (!current || current.imageId !== imgId) return;
          state = {
            ...state,
            urls: {
              ...state.urls,
              products: { ...state.urls.products, [productId]: url },
            },
            data: {
              ...state.data,
              products: (state.data.products ?? []).map((p) =>
                p.id === productId ? { ...p, imageObjectUrl: url } : p,
              ),
            },
          };
        },
      });
    }
  }
  if (wanted.length === 0) return;
  for (const item of wanted) resolvingIds.add(item.id);
  syncImageUrlsPending();
  void import('../utils/previewMediaIdb')
    .then(async (media) => {
      let changed = false;
      for (const item of wanted) {
        if (gen !== generation) break;
        const url = await media.resolvePreviewMediaUrl(item.id);
        // Generation changed mid-resolve (wipe/switch): the URL
        // belongs to the previous profile — drop it. previewMediaIdb
        // also refuses to mint/register after its own wipe epoch.
        if (gen !== generation || !url) continue;
        const before = state;
        item.apply(url);
        if (state !== before) changed = true;
      }
      if (changed && gen === generation) {
        state = { ...state, revision: state.revision + 1 };
        emit();
      }
    })
    .catch(() => {
      // IDB unavailable: previews fall back to template images.
    })
    .finally(() => {
      if (gen === generation) {
        for (const item of wanted) resolvingIds.delete(item.id);
        syncImageUrlsPending();
      }
    });
}

/** Fire-and-forget blob cleanup for ids no longer referenced. */
function deleteOrphanBlobs(orphans: string[]): void {
  if (orphans.length === 0) return;
  void import('../utils/previewMediaIdb')
    .then(async (media) => {
      for (const id of orphans) await media.deletePreviewMedia(id);
    })
    .catch(() => {
      // Orphan blobs are capped and unreferenced; a later clearAll
      // or account switch wipes them.
    });
}

/**
 * Mirror the active niche's USER categories/products into its stash
 * entry (every commit: edits, deletions and product-image changes
 * stay in sync, so a later switch restores exactly what the
 * merchant last had under that niche). Other niches' entries are
 * untouched. ai_auto rows never stash — they regenerate per niche.
 */
function mirrorNicheStash(
  data: GlobalBrandPreviewData,
): GlobalBrandPreviewData {
  const key = data.niche ?? '';
  const userCategories = (data.categories ?? []).filter(
    (category) => data.categorySources?.[category] !== 'ai_auto',
  );
  const userProducts = (data.products ?? []).filter(
    (product) => product.source !== 'ai_auto',
  );
  const stash: Record<string, BrandPreviewNicheStashEntry> = {
    ...(data.nicheStash ?? {}),
  };
  const entry: BrandPreviewNicheStashEntry = {};
  if (userCategories.length > 0) entry.categories = userCategories;
  if (userProducts.length > 0) entry.products = userProducts;
  if (entry.categories || entry.products) stash[key] = entry;
  else delete stash[key];
  const next: GlobalBrandPreviewData = { ...data };
  if (Object.keys(stash).length > 0) next.nicheStash = stash;
  else delete next.nicheStash;
  return next;
}

/**
 * Atomic niche/subStyle switch (Worker A). Runs inside the single
 * updateBrandPreview commit — subscribers see exactly one state
 * where the old niche's ai_auto copy/products/categories are gone
 * and the new niche's (fresh analysis values in the same patch, or
 * merge-time bank suggestions) take their place. Rules:
 *  - ai_auto scalar fields unchanged from prev are stale -> purged;
 *    changed + tag-equal values are a fresh analysis for the NEW
 *    niche -> kept and re-stamped. Merchant (user) copy, logo,
 *    store name and identity fields always survive.
 *  - USER products/categories that came from the old niche stash
 *    under it; rows newly entered in this patch (new ids / new
 *    category strings) belong to the new niche; the new niche's
 *    stash restores. Restore happens ONLY for the same niche.
 *  - subStyle-only switch: ai_auto purges, user rows stay active.
 */
function applyNicheSwitch(
  prev: GlobalBrandPreviewData,
  nextIn: GlobalBrandPreviewData,
): GlobalBrandPreviewData {
  const nicheChanged = (prev.niche ?? '') !== (nextIn.niche ?? '');
  const subStyleChanged =
    nicheChanged || (prev.subStyle ?? '') !== (nextIn.subStyle ?? '');
  if (!subStyleChanged) return nextIn;

  const next: GlobalBrandPreviewData = { ...nextIn };
  const tag: BrandPreviewSuggestedFields = { ...(next.suggestedFields ?? {}) };

  // Planner plan (ai_auto) purge: a niche/subStyle switch drops
  // the old niche's plan + custom-media results unless a FRESH
  // plan lands in this same commit (different fingerprint, and
  // its custom niche anchors to the new niche — or the brief
  // overrode the selection, in which case the plan IS the niche).
  // The merchant's variantsOverride (user) always survives;
  // variantsEnabled re-derives from it alone after a purge.
  const planFresh =
    next.brandPreviewPlan !== undefined &&
    planFingerprint(next) !== planFingerprint(prev) &&
    (!next.customNiche?.baseNiche ||
      next.customNiche.baseNiche === (next.niche ?? '') ||
      next.customNiche.briefOverrodeSelection);
  if (!planFresh && (prev.brandPreviewPlan || prev.customMediaImages || prev.variantDecision || prev.customNiche)) {
    delete next.variantDecision;
    delete next.customNiche;
    delete next.customNicheLabel;
    delete next.mediaDirective;
    delete next.imageSearchQueries;
    delete next.specialTemplatePlans;
    delete next.archetypeCopyVariants;
    delete next.brandPreviewPlan;
    delete next.customMediaImages;
    delete next.customMediaMeta;
    if (next.variantsOverride === undefined) {
      delete next.variantsEnabled;
    } else {
      next.variantsEnabled = next.variantsOverride;
    }
    if (next.fieldSources) {
      const sources = { ...next.fieldSources };
      for (const field of [
        'variantDecision', 'customNiche', 'customNicheLabel',
        'mediaDirective', 'imageSearchQueries', 'specialTemplatePlans',
        'archetypeCopyVariants', 'brandPreviewPlan', 'customMediaImages',
      ] as const) {
        delete sources[field];
      }
      if (next.variantsEnabled === undefined) {
        delete sources.variantsEnabled;
      }
      next.fieldSources = sources;
    }
  }

  for (const field of AI_SCALAR_FIELDS) {
    if (next.fieldSources?.[field] !== 'ai_auto') continue;
    const fresh =
      next[field] !== undefined &&
      next[field] !== prev[field] &&
      tag[field] !== undefined &&
      next[field] === tag[field];
    if (!fresh) {
      delete next[field];
      delete tag[field];
    }
  }

  const prevCategories = new Set(prev.categories ?? []);
  const userCategories = (next.categories ?? []).filter(
    (category) => next.categorySources?.[category] !== 'ai_auto',
  );
  const freshAiCategories = (next.categories ?? []).filter(
    (category) =>
      next.categorySources?.[category] === 'ai_auto' &&
      !prevCategories.has(category),
  );
  const prevProductById = new Map(
    (prev.products ?? []).map((product) => [product.id, product]),
  );
  const userProducts = (next.products ?? []).filter(
    (product) => product.source !== 'ai_auto',
  );
  const freshAiProducts = (next.products ?? []).filter((product) => {
    if (product.source !== 'ai_auto') return false;
    const before = prevProductById.get(product.id);
    return (
      !before ||
      before.title !== product.title ||
      before.price !== product.price
    );
  });

  let activeCategories: string[];
  let activeProducts: PreviewProductItem[];
  if (nicheChanged) {
    const oldKey = prev.niche ?? '';
    const newKey = next.niche ?? '';
    const stash: Record<string, BrandPreviewNicheStashEntry> = {
      ...(next.nicheStash ?? {}),
    };
    const oldUserCategories = userCategories.filter((category) =>
      prevCategories.has(category),
    );
    const newUserCategories = userCategories.filter(
      (category) => !prevCategories.has(category),
    );
    const oldUserProducts = userProducts.filter((product) =>
      prevProductById.has(product.id),
    );
    const newUserProducts = userProducts.filter(
      (product) => !prevProductById.has(product.id),
    );
    // Union with the previous stash for the old niche: a switch
    // patch that replaces the active list wholesale (fresh analysis
    // for the new niche) must not delete parked user rows it never
    // mentioned (zero data loss). Explicit deletions are honored
    // on same-niche commits via mirrorNicheStash.
    const prevStash = prev.nicheStash?.[oldKey] ?? {};
    const mergedOldCategories = [
      ...new Set([...oldUserCategories, ...(prevStash.categories ?? [])]),
    ].slice(0, BRAND_PREVIEW_MAX_CATEGORIES);
    const oldProductIds = new Set(oldUserProducts.map((prod) => prod.id));
    const mergedOldProducts = [
      ...oldUserProducts,
      ...(prevStash.products ?? []).filter(
        (prod) => !oldProductIds.has(prod.id),
      ),
    ].slice(0, BRAND_PREVIEW_MAX_PRODUCTS);
    const oldEntry: BrandPreviewNicheStashEntry = {};
    if (mergedOldCategories.length > 0) {
      oldEntry.categories = mergedOldCategories;
    }
    if (mergedOldProducts.length > 0) oldEntry.products = mergedOldProducts;
    if (oldEntry.categories || oldEntry.products) stash[oldKey] = oldEntry;
    else delete stash[oldKey];

    const restored = stash[newKey] ?? {};
    activeCategories = [
      ...new Set([
        ...newUserCategories,
        ...(restored.categories ?? []),
        ...freshAiCategories,
      ]),
    ].slice(0, BRAND_PREVIEW_MAX_CATEGORIES);
    const seenIds = new Set<string>();
    activeProducts = [
      ...newUserProducts,
      ...(restored.products ?? []),
      ...freshAiProducts,
    ]
      .filter((product) => {
        if (seenIds.has(product.id)) return false;
        seenIds.add(product.id);
        return true;
      })
      .slice(0, BRAND_PREVIEW_MAX_PRODUCTS);
    next.nicheStash = stash;
  } else {
    activeCategories = [
      ...new Set([...userCategories, ...freshAiCategories]),
    ].slice(0, BRAND_PREVIEW_MAX_CATEGORIES);
    activeProducts = [...userProducts, ...freshAiProducts].slice(
      0,
      BRAND_PREVIEW_MAX_PRODUCTS,
    );
  }

  if (activeCategories.length > 0) {
    next.categories = activeCategories;
    const freshAi = new Set(freshAiCategories);
    next.categorySources = Object.fromEntries(
      activeCategories.map((category) => [
        category,
        freshAi.has(category) ? 'ai_auto' : 'user',
      ]),
    ) as Record<string, BrandPreviewFieldSource>;
  } else {
    delete next.categories;
    delete next.categorySources;
  }
  if (activeProducts.length > 0) next.products = activeProducts;
  else delete next.products;

  // Rebuild the tag from what actually survived, stamped for the
  // new niche/subStyle; stale entries never ride along.
  const rebuiltTag: BrandPreviewSuggestedFields = {};
  for (const field of AI_SCALAR_FIELDS) {
    if (tag[field] && next[field] === tag[field]) {
      rebuiltTag[field] = tag[field];
    }
  }
  const survivingAiCategories = activeCategories.filter(
    (category) => next.categorySources?.[category] === 'ai_auto',
  );
  if (survivingAiCategories.length > 0) {
    rebuiltTag.categories = survivingAiCategories;
  }
  const survivingAiProducts = activeProducts
    .filter((product) => product.source === 'ai_auto')
    .map((product) => ({
      id: product.id,
      title: product.title,
      price: product.price,
    }));
  if (survivingAiProducts.length > 0) rebuiltTag.products = survivingAiProducts;
  if (Object.keys(rebuiltTag).length > 0) {
    if (next.niche) rebuiltTag.niche = next.niche;
    if (next.subStyle) rebuiltTag.subStyle = next.subStyle;
    next.suggestedFields = rebuiltTag;
  } else {
    delete next.suggestedFields;
  }

  // Provenance for the surviving active rows.
  const sources: BrandPreviewFieldSources = { ...(next.fieldSources ?? {}) };
  for (const field of AI_SCALAR_FIELDS) {
    if (!next[field]) delete sources[field];
  }
  if (activeCategories.length > 0) {
    sources.categories = activeCategories.every(
      (category) => next.categorySources?.[category] === 'ai_auto',
    )
      ? 'ai_auto'
      : 'user';
  } else {
    delete sources.categories;
  }
  if (activeProducts.length > 0) {
    sources.products = activeProducts.every(
      (product) => product.source === 'ai_auto',
    )
      ? 'ai_auto'
      : 'user';
  } else {
    delete sources.products;
  }
  if (Object.keys(sources).length > 0) next.fieldSources = sources;
  else delete next.fieldSources;

  return next;
}

/**
 * Single commit path for data changes: normalize already done by the
 * caller; here we diff (no-op patches neither persist nor bump
 * revision), prune/seed URLs, delete orphaned blobs, persist, emit.
 * `knownUrls` seeds URLs the caller already minted (uploads) so no
 * IDB re-read is needed for them.
 */
function commitData(
  nextIn: GlobalBrandPreviewData,
  knownUrls?: Partial<BrandPreviewUrls>,
): boolean {
  const next = mirrorNicheStash(nextIn);
  const prev = state.data;
  if (dataFingerprint(prev) === dataFingerprint(next)) return false;

  const nextIds = allImageIds(next);
  const orphans = [...allImageIds(prev)].filter((id) => !nextIds.has(id));

  const urls: BrandPreviewUrls = { products: {} };
  (Object.keys(SLOT_ID_KEY) as BrandPreviewImageKind[]).forEach((kind) => {
    const id = next[SLOT_ID_KEY[kind]];
    if (!id) return;
    if (knownUrls?.[kind]) urls[kind] = knownUrls[kind];
    else if (prev[SLOT_ID_KEY[kind]] === id && state.urls[kind]) {
      urls[kind] = state.urls[kind];
    }
  });
  const prevProductImage = new Map(
    (prev.products ?? []).map((p) => [p.id, p.imageId] as const),
  );
  for (const product of next.products ?? []) {
    if (!product.imageId) continue;
    const known = knownUrls?.products?.[product.id];
    if (known) urls.products[product.id] = known;
    else if (
      prevProductImage.get(product.id) === product.imageId &&
      state.urls.products[product.id]
    ) {
      urls.products[product.id] = state.urls.products[product.id];
    }
  }

  // Keep transient product URLs in sync with the urls map.
  const products = next.products?.map((product) => {
    const url = urls.products[product.id];
    if (url && product.imageObjectUrl !== url) {
      return { ...product, imageObjectUrl: url };
    }
    if (!url && product.imageObjectUrl) {
      const { imageObjectUrl: _stale, ...rest } = product;
      return rest;
    }
    return product;
  });

  state = {
    ...state,
    data: { ...next, ...(products ? { products } : {}), updatedAt: Date.now() },
    // Derived niche URLs fill unfilled slots (uploads above win).
    urls: deriveNicheUrls(next, urls),
    revision: state.revision + 1,
  };
  persist();
  emit();
  deleteOrphanBlobs(orphans);
  resolveMissingUrls();
  ensureNicheEngineForState();
  return true;
}

/**
 * Wipe meta + state synchronously, then clear IDB UNCONDITIONALLY
 * (even when this tab's state looks empty: blobs can outlive meta
 * from an earlier session/tab, and an account switch must not leave
 * the previous merchant's images on the device). The IDB clear is
 * serialized on the registry wipe chain; uploads await that chain,
 * so the new account's writes are never cleared by a late wipe.
 */
function wipeAll(): Promise<void> {
  generation += 1;
  resolvingIds.clear();
  state = {
    data: emptyData(),
    paused: false,
    revision: state.revision + 1,
    generation,
    imageUrlsPending: false,
    urls: emptyUrls(),
  };
  try {
    localStorage.removeItem(BRAND_PREVIEW_META_KEY);
  } catch {
    // Private mode.
  }
  emit();
  return queueBrandPreviewMediaWipe(async () => {
    const media = await import('../utils/previewMediaIdb');
    await media.clearAllPreviewMedia(); // also revokes every URL
  });
}

/**
 * Cross-tab sync: another tab applied/paused/cleared the profile,
 * or switched account (userScope removes the meta key there).
 * Adopt the new meta (or the wipe) locally without persisting it
 * back. Generation bumps so this tab's in-flight uploads/applies
 * from the old profile cannot resurrect it. IDB is shared across
 * tabs, so on removal we only revoke this tab's object URLs — the
 * originating tab owns the IDB clear.
 */
function handleStorageEvent(event: StorageEvent): void {
  if (event.key !== BRAND_PREVIEW_META_KEY) return;
  const prevIds = allImageIds(state.data);
  generation += 1;
  resolvingIds.clear();
  if (event.newValue === null) {
    state = {
      data: emptyData(),
      paused: false,
      revision: state.revision + 1,
      generation,
      imageUrlsPending: false,
      urls: emptyUrls(),
    };
    emit();
    if (prevIds.size > 0) {
      void import('../utils/previewMediaIdb')
        .then((media) => media.revokeAllPreviewMediaUrls())
        .catch(() => undefined);
    }
    // The originating tab is clearing the shared IDB right now; a
    // fresh upload in this tab must wait that clear out or its blob
    // would be deleted under it. Barrier only (no clear here, so a
    // profile adopted from the other tab a moment later is safe).
    void queueBrandPreviewMediaWipe(
      () => new Promise<void>((resolve) => window.setTimeout(resolve, 1000)),
    );
    return;
  }
  const parsed = safeJsonParse<unknown>(event.newValue, null, isRecord);
  if (!isRecord(parsed)) return;
  const dataRaw = isRecord(parsed.data) ? parsed.data : parsed;
  const data = normalizeData(dataRaw);
  const nextIds = allImageIds(data);
  // Keep URLs whose blob is still referenced; revoke the rest.
  const urls: BrandPreviewUrls = { products: {} };
  (Object.keys(SLOT_ID_KEY) as BrandPreviewImageKind[]).forEach((kind) => {
    const id = data[SLOT_ID_KEY[kind]];
    if (id && state.data[SLOT_ID_KEY[kind]] === id && state.urls[kind]) {
      urls[kind] = state.urls[kind];
    }
  });
  const prevProductImage = new Map(
    (state.data.products ?? []).map((prod) => [prod.id, prod.imageId] as const),
  );
  for (const product of data.products ?? []) {
    if (
      product.imageId &&
      prevProductImage.get(product.id) === product.imageId &&
      state.urls.products[product.id]
    ) {
      urls.products[product.id] = state.urls.products[product.id];
    }
  }
  state = {
    data,
    paused: parsed.paused === true,
    revision: state.revision + 1,
    generation,
    imageUrlsPending: false,
    urls: deriveNicheUrls(data, urls),
  };
  emit();
  ensureNicheEngineForState();
  const orphanUrls = [...prevIds].filter((id) => !nextIds.has(id));
  if (orphanUrls.length > 0) {
    void import('../utils/previewMediaIdb')
      .then((media) => {
        for (const id of orphanUrls) media.revokePreviewMediaUrl(id);
      })
      .catch(() => undefined);
  }
  resolveMissingUrls();
}

function ensureBoot(): void {
  if (booted || typeof window === 'undefined') return;
  booted = true;
  const raw = safeLocalGet(BRAND_PREVIEW_META_KEY);
  const parsed = safeJsonParse<unknown>(raw, null, isRecord);
  if (isRecord(parsed)) {
    // Current shape {data, paused}; a bare data object is tolerated.
    const dataRaw = isRecord(parsed.data) ? parsed.data : parsed;
    state = {
      data: normalizeData(dataRaw),
      paused: parsed.paused === true,
      revision: 0,
      generation,
      imageUrlsPending: false,
      urls: emptyUrls(),
    };
  }
  window.addEventListener(ACCOUNT_SWITCHED_EVENT, () => {
    void wipeAll().catch(() => {
      // State/meta already wiped synchronously inside wipeAll.
    });
  });
  window.addEventListener('storage', handleStorageEvent);
  publishBrandPreview(state);
  resolveMissingUrls();
  ensureNicheEngineForState();
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function getBrandPreviewSnapshot(): BrandPreviewSnapshot {
  ensureBoot();
  return state;
}

export function subscribeBrandPreview(callback: () => void): () => void {
  ensureBoot();
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

/**
 * Patch the preview profile. `undefined` clears a field. Caps
 * (4 categories / 12 products) and social-URL validation are
 * enforced here, so every caller gets them for free.
 */
export function updateBrandPreview(
  patch: Partial<GlobalBrandPreviewData>,
  expectedGeneration?: number,
): boolean {
  ensureBoot();
  // A draft composed under a previous generation (account switch /
  // clear / cross-tab replacement while the modal was open) must
  // never resurrect that profile over the current one.
  if (expectedGeneration !== undefined && expectedGeneration !== generation) {
    return false;
  }
  let effectivePatch = patch;
  if (patch.products) {
    // Product images commit immediately via setProductImage, while
    // text drafts commit later and may not carry imageId at all.
    // A patch row with NO imageId key inherits the stored image for
    // that product id (never orphan-deleted by a text apply); an
    // explicit imageId (including undefined) is respected as-is.
    const stored = new Map((state.data.products ?? []).map((p) => [p.id, p] as const));
    effectivePatch = {
      ...patch,
      products: patch.products.map((product) => {
        if ('imageId' in product) return product;
        const existing = stored.get(product.id);
        return existing?.imageId
          ? { ...product, imageId: existing.imageId, imageObjectUrl: existing.imageObjectUrl }
          : product;
      }),
    };
  }
  // Clearing the niche also clears its dependents (unless the same
  // patch re-sets them), so no orphan subStyle/brief survives.
  if ('niche' in effectivePatch && !effectivePatch.niche) {
    effectivePatch = {
      ...effectivePatch,
      subStyle: 'subStyle' in effectivePatch ? effectivePatch.subStyle : undefined,
      nicheBrief:
        'nicheBrief' in effectivePatch ? effectivePatch.nicheBrief : undefined,
    };
  }
  const prev = state.data;
  const normalized = normalizeData({ ...prev, ...effectivePatch }, prev);
  // One commit: switch purge/stash/restore + new niche values land
  // in the same state update (derived niche URLs are rebuilt from
  // the new niche inside commitData; the lazy copy/media banks for
  // the new niche load via ensureNicheEngineForState and bump the
  // revision once when they land).
  commitData(applyNicheSwitch(prev, normalized));
  return true;
}

/**
 * Wait until pending IDB image-URL resolution settles (or timeout),
 * then return the snapshot. Studio/Buy import uses this so merchant
 * images are never silently dropped just because resolution had
 * not finished when the import ran; callers check
 * missingBrandPreviewImageCount on the result and surface any
 * genuinely-missing blob instead of proceeding silently.
 */
export async function awaitBrandPreviewUrls(
  timeoutMs = 6000,
): Promise<BrandPreviewSnapshot> {
  ensureBoot();
  // Module 4: Studio/Buy import merges niche media/smartComplete
  // synchronously, so wait for the lazy engine too (bounded by the
  // same timeout) instead of importing without the niche look.
  if (
    state.data.niche &&
    (!getLoadedNicheEngine() || !getLoadedNicheCopyBank(state.data.niche)) &&
    (state.data.nicheMatchImages !== false || state.data.smartComplete === true)
  ) {
    await Promise.race([
      ensureNicheEngineLoaded(state.data.niche),
      new Promise((resolve) => window.setTimeout(resolve, timeoutMs)),
    ]);
    const urls = deriveNicheUrls(state.data, state.urls);
    if (!urlsEqual(urls, state.urls)) {
      state = { ...state, urls, revision: state.revision + 1 };
      emit();
    }
  }
  if (!state.imageUrlsPending) return state;
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => {
      unsubscribe();
      resolve();
    }, timeoutMs);
    const unsubscribe = subscribeBrandPreview(() => {
      if (!state.imageUrlsPending) {
        window.clearTimeout(timer);
        unsubscribe();
        resolve();
      }
    });
  });
  return state;
}

export function setBrandPreviewPaused(paused: boolean): void {
  ensureBoot();
  if (state.paused === paused) return;
  state = { ...state, paused, revision: state.revision + 1 };
  persist();
  emit();
}

/** Wipe meta + IDB blobs + object URLs and reset to an empty profile. */
export function clearBrandPreview(): Promise<void> {
  ensureBoot();
  return wipeAll();
}

/** Per-slot upload sequence: a slow earlier pick never wins. */
const slotSeq: Record<string, number> = {};
const nextSeq = (key: string): number => {
  slotSeq[key] = (slotSeq[key] ?? 0) + 1;
  return slotSeq[key];
};

/**
 * Set or clear a brand image. The file is validated/compressed/
 * stored by previewMediaIdb (Arabic errors propagate to the caller
 * for display; state is untouched on failure). Replacing or
 * clearing deletes the previous blob.
 */
export async function setBrandPreviewImage(
  kind: BrandPreviewImageKind,
  file: File | null,
): Promise<void> {
  ensureBoot();
  const gen = generation;
  const seq = nextSeq(kind);
  if (!file) {
    commitData(normalizeData({ ...state.data, [SLOT_ID_KEY[kind]]: undefined }));
    return;
  }
  // Never store a blob while a wipe is still clearing IDB: the
  // clear would delete it (new account) or it would resurrect the
  // old profile (upload started before the switch).
  await whenBrandPreviewWipesSettled();
  if (gen !== generation) return; // profile wiped/switched mid-upload
  const media = await import('../utils/previewMediaIdb');
  const put = await media.putPreviewMedia(kind, file);
  if (slotSeq[kind] !== seq || gen !== generation) {
    await media.deletePreviewMedia(put.id); // superseded / wiped pick
    return;
  }
  commitData(normalizeData({ ...state.data, [SLOT_ID_KEY[kind]]: put.id }), {
    [kind]: put.url,
  });
}

/**
 * Set or clear one preview product's image. A productId that does
 * not exist yet creates a draft row (empty title, price 0) so an
 * upload-first flow works; it does not count as filled until titled.
 */
export async function setBrandPreviewProductImage(
  productId: string,
  file: File | null,
): Promise<void> {
  ensureBoot();
  const gen = generation;
  const seq = nextSeq(`product:${productId}`);
  const products = state.data.products ?? [];
  const existing = products.find((p) => p.id === productId);
  if (!file) {
    if (!existing?.imageId) return;
    commitData(
      normalizeData({
        ...state.data,
        products: products.map((p) =>
          p.id === productId ? { ...p, imageId: undefined, imageObjectUrl: undefined } : p,
        ),
      }),
    );
    return;
  }
  if (!existing && products.length >= BRAND_PREVIEW_MAX_PRODUCTS) {
    throw new Error('وصلت للحد الأقصى لمنتجات المعاينة (12 منتج).');
  }
  await whenBrandPreviewWipesSettled();
  if (gen !== generation) return; // profile wiped/switched mid-upload
  const media = await import('../utils/previewMediaIdb');
  const put = await media.putPreviewMedia('product', file);
  if (slotSeq[`product:${productId}`] !== seq || gen !== generation) {
    await media.deletePreviewMedia(put.id);
    return;
  }
  const current = state.data.products ?? [];
  const nextProducts = current.some((p) => p.id === productId)
    ? current.map((p) =>
        p.id === productId ? { ...p, imageId: put.id, imageObjectUrl: put.url } : p,
      )
    : [
        ...current,
        { id: productId, title: '', price: 0, imageId: put.id, imageObjectUrl: put.url },
      ];
  commitData(normalizeData({ ...state.data, products: nextProducts }), {
    products: { [productId]: put.url },
  });
}

export interface UseGlobalBrandPreviewResult extends GlobalBrandPreviewState {
  /** filledFieldsCount(data), precomputed for badges/chips. */
  filledCount: number;
  /** filledCount > 0 && !paused. */
  active: boolean;
  update: (
    patch: Partial<GlobalBrandPreviewData>,
    expectedGeneration?: number,
  ) => boolean;
  setPaused: (paused: boolean) => void;
  clearAll: () => Promise<void>;
  setImage: (kind: BrandPreviewImageKind, file: File | null) => Promise<void>;
  setProductImage: (productId: string, file: File | null) => Promise<void>;
}

export function useGlobalBrandPreview(): UseGlobalBrandPreviewResult {
  const snapshot = useSyncExternalStore(
    subscribeBrandPreview,
    getBrandPreviewSnapshot,
    () => EMPTY_STATE,
  );
  const filledCount = filledFieldsCount(snapshot.data);
  return {
    ...snapshot,
    filledCount,
    active: filledCount > 0 && !snapshot.paused,
    update: updateBrandPreview,
    setPaused: setBrandPreviewPaused,
    clearAll: clearBrandPreview,
    setImage: setBrandPreviewImage,
    setProductImage: setBrandPreviewProductImage,
  };
}
