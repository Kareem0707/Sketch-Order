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

export type { BrandPreviewNiche, BrandPreviewSubStyle };

// ---------------------------------------------------------------------------
// Types (spec-exact; every field optional except the merge mode and
// the update stamp, which always have a value)
// ---------------------------------------------------------------------------

export interface PreviewProductItem {
  id: string;
  title: string;
  price: number;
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

export interface GlobalBrandPreviewData {
  storeName?: string;
  heroTitle?: string;
  description?: string;
  announcementBar?: string;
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
  categories?: string[];
  products?: Array<{ id: string; title: string; price: number }>;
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
function applySuggestedFieldsTag(
  data: GlobalBrandPreviewData,
  suggested: BrandPreviewSuggestedFields | undefined,
): void {
  if (!suggested) return;
  if (data.smartComplete !== true) {
    if (suggested.heroTitle && data.heroTitle === suggested.heroTitle) {
      delete data.heroTitle;
    }
    if (suggested.description && data.description === suggested.description) {
      delete data.description;
    }
    if (
      suggested.announcementBar &&
      data.announcementBar === suggested.announcementBar
    ) {
      delete data.announcementBar;
    }
    if (sameStringArray(data.categories, suggested.categories)) {
      delete data.categories;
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
  if (suggested.heroTitle && data.heroTitle === suggested.heroTitle) {
    pruned.heroTitle = suggested.heroTitle;
  }
  if (suggested.description && data.description === suggested.description) {
    pruned.description = suggested.description;
  }
  if (
    suggested.announcementBar &&
    data.announcementBar === suggested.announcementBar
  ) {
    pruned.announcementBar = suggested.announcementBar;
  }
  if (sameStringArray(data.categories, suggested.categories)) {
    pruned.categories = suggested.categories;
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
  if (Object.keys(pruned).length > 0) data.suggestedFields = pruned;
}

function normalizeData(raw: unknown): GlobalBrandPreviewData {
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
  applySuggestedFieldsTag(data, normalizeSuggestedFields(src.suggestedFields));
  // Stored only when false (absent = merge, the default). Alias
  // spellings from the modal draft are honored like the others.
  const mergeCategoriesRaw = pick('mergeCategories', 'categoryMergeMode');
  if (mergeCategoriesRaw === false) data.mergeCategories = false;
  return data;
}

/** Meta form: imageObjectUrl stripped, so base64/blob never persists. */
function persistableData(data: GlobalBrandPreviewData): GlobalBrandPreviewData {
  if (!data.products) return data;
  return {
    ...data,
    products: data.products.map((product) => {
      const { imageObjectUrl: _transient, ...rest } = product;
      return rest;
    }),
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
  const products = (state.data.products ?? []).filter(
    (p) => p.title.trim() !== '' || p.imageId,
  ).length;
  const images =
    (state.data.logoImageId ? 1 : 0) +
    (state.data.heroImageId ? 1 : 0) +
    (state.data.secondaryImageId ? 1 : 0) +
    (state.data.products ?? []).filter((p) => p.imageId).length;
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
    state.data.smartComplete === undefined;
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
  const engine = getLoadedNicheEngine();
  if (!engine || !data.niche || data.nicheMatchImages === false) return next;
  if (!engine.isBrandPreviewNiche(data.niche)) return next;
  const selection = engine.nicheMediaForTemplate({
    niche: data.niche,
    subStyle: data.subStyle,
    templateSlug: data.storeName?.trim() || data.niche,
    productCount: Math.max(6, data.products?.length ?? 0),
  });
  if (!selection) return next;
  if (!data.heroImageId) next.hero = selection.hero;
  if (!data.secondaryImageId) next.secondary = selection.secondary;
  (data.products ?? []).forEach((product, index) => {
    if (!product.imageId && selection.products[index]) {
      next.products[product.id] = selection.products[index] as string;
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
  void ensureNicheEngineLoaded(data.niche).then((engine) => {
    if (!engine) return;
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
 * Single commit path for data changes: normalize already done by the
 * caller; here we diff (no-op patches neither persist nor bump
 * revision), prune/seed URLs, delete orphaned blobs, persist, emit.
 * `knownUrls` seeds URLs the caller already minted (uploads) so no
 * IDB re-read is needed for them.
 */
function commitData(
  next: GlobalBrandPreviewData,
  knownUrls?: Partial<BrandPreviewUrls>,
): boolean {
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
  commitData(normalizeData({ ...state.data, ...effectivePatch }));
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
