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

import { useSyncExternalStore } from 'react';
import {
  isRecord,
  safeFiniteNonNeg,
  safeJsonParse,
  safeLocalGet,
  safeLocalSet,
} from '../lib/safe';
import { safeUrl } from '../utils/safe-url';
import { publishBrandPreview } from '../lib/brandPreviewRegistry';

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
  accentColor?: string;
  fontFamily?: string;
  heroImageId?: string;
  secondaryImageId?: string;
  categories?: string[];
  products?: PreviewProductItem[];
  productMergeMode: 'prepend' | 'only_mine';
  whatsappPhone?: string;
  contactEmail?: string;
  locationText?: string;
  workingHours?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  tiktokUrl?: string;
  updatedAt: number;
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

/**
 * Social links: bare domains (instagram.com/shop) get https:// so a
 * paste works; anything safeUrl rejects (javascript:, http:, junk)
 * is dropped rather than stored. UI note: bind social inputs to
 * local field state and commit on blur, or partial typing is eaten.
 */
const socialUrl = (value: unknown): string | undefined => {
  const raw = trimmed(value, 500);
  if (!raw) return undefined;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  const clean = safeUrl(candidate);
  return clean === '' ? undefined : clean;
};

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
  assign('instagramUrl', socialUrl(pick('instagramUrl', 'instagram')));
  assign('facebookUrl', socialUrl(pick('facebookUrl', 'facebook')));
  assign('tiktokUrl', socialUrl(pick('tiktokUrl', 'tiktok')));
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
  return count;
}

/** Active = something filled and not paused. Defaults to live state. */
export function isBrandPreviewActive(snapshot?: BrandPreviewSnapshot | null): boolean {
  const state = snapshot ?? getBrandPreviewSnapshot();
  return !state.paused && filledFieldsCount(state.data) > 0;
}

// ---------------------------------------------------------------------------
// External store
// ---------------------------------------------------------------------------

let state: GlobalBrandPreviewState = EMPTY_STATE;
let booted = false;
let metaPresent = false;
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
    state.data.productMergeMode === 'prepend';
  if (pristine) {
    metaPresent = false;
    try {
      localStorage.removeItem(BRAND_PREVIEW_META_KEY);
    } catch {
      // Private mode: nothing persisted, nothing to remove.
    }
    return;
  }
  metaPresent = safeLocalSet(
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
 * Resolve object URLs for every imageId that lacks one (boot, or an
 * update that referenced a stored blob directly). Dynamic import
 * keeps previewMediaIdb + the uploader out of the static graph.
 * Stale generations and ids that changed mid-flight are dropped.
 */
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
  void import('../utils/previewMediaIdb')
    .then(async (media) => {
      let changed = false;
      for (const item of wanted) {
        if (gen !== generation) return;
        const url = await media.resolvePreviewMediaUrl(item.id);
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
    urls,
    revision: state.revision + 1,
  };
  persist();
  emit();
  deleteOrphanBlobs(orphans);
  resolveMissingUrls();
  return true;
}

async function wipeAll(): Promise<void> {
  generation += 1;
  const hadAnything =
    metaPresent || filledFieldsCount(state.data) > 0 || state.paused;
  state = {
    data: emptyData(),
    paused: false,
    revision: state.revision + 1,
    urls: emptyUrls(),
  };
  metaPresent = false;
  try {
    localStorage.removeItem(BRAND_PREVIEW_META_KEY);
  } catch {
    // Private mode.
  }
  emit();
  if (!hadAnything) return; // never load the media chunk for nothing
  const media = await import('../utils/previewMediaIdb');
  await media.clearAllPreviewMedia(); // also revokes every URL
}

function ensureBoot(): void {
  if (booted || typeof window === 'undefined') return;
  booted = true;
  const raw = safeLocalGet(BRAND_PREVIEW_META_KEY);
  metaPresent = raw !== null;
  const parsed = safeJsonParse<unknown>(raw, null, isRecord);
  if (isRecord(parsed)) {
    // Current shape {data, paused}; a bare data object is tolerated.
    const dataRaw = isRecord(parsed.data) ? parsed.data : parsed;
    state = {
      data: normalizeData(dataRaw),
      paused: parsed.paused === true,
      revision: 0,
      urls: emptyUrls(),
    };
  }
  window.addEventListener(ACCOUNT_SWITCHED_EVENT, () => {
    void wipeAll().catch(() => {
      // State/meta already wiped synchronously inside wipeAll.
    });
  });
  publishBrandPreview(state);
  resolveMissingUrls();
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
export function updateBrandPreview(patch: Partial<GlobalBrandPreviewData>): void {
  ensureBoot();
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
  commitData(normalizeData({ ...state.data, ...effectivePatch }));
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
  const seq = nextSeq(kind);
  if (!file) {
    commitData(normalizeData({ ...state.data, [SLOT_ID_KEY[kind]]: undefined }));
    return;
  }
  const media = await import('../utils/previewMediaIdb');
  const put = await media.putPreviewMedia(kind, file);
  if (slotSeq[kind] !== seq) {
    await media.deletePreviewMedia(put.id); // superseded pick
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
  const media = await import('../utils/previewMediaIdb');
  const put = await media.putPreviewMedia('product', file);
  if (slotSeq[`product:${productId}`] !== seq) {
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
  update: (patch: Partial<GlobalBrandPreviewData>) => void;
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
