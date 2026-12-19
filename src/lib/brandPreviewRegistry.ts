// Tiny brand-preview snapshot registry (2026-12-19). The full state
// engine lives in context/GlobalBrandPreviewContext (templates/home/
// studio chunks); templateCardComposition — which rides in the store
// chunk closure — imports ONLY this registry, so a bought store pays
// ~0 for the preview feature. The context publishes every snapshot
// here; composition reads/subscribes synchronously.
import type {
  BrandPreviewSnapshot,
  BrandPreviewUrls,
  GlobalBrandPreviewData,
} from '../context/GlobalBrandPreviewContext';
import type { CustomProduct } from '../types';
import type * as NicheMediaEngine from '../utils/nicheMediaEngine';
import {
  isBrandPreviewAdapted,
  type BrandPreviewNicheRelation,
} from './brandPreviewNicheMatch';

export type { BrandPreviewNicheRelation } from './brandPreviewNicheMatch';
export { isBrandPreviewAdapted } from './brandPreviewNicheMatch';

export type NicheMediaEngineModule = typeof NicheMediaEngine;

// ---------------------------------------------------------------------------
// Niche engine lazy holder (Module 4). The engine (photo registry +
// classifier + suggestion bank) must never ride in the entry/store
// bundle: it is dynamic-imported ONLY when a niche brand preview is
// active, landing in its own lazy chunk. The context triggers the
// load and re-publishes (derived niche URLs + revision bump) when it
// arrives; merge paths read the loaded module synchronously and
// simply skip niche media until then.
// ---------------------------------------------------------------------------

let nicheEngine: NicheMediaEngineModule | null = null;
let nicheEngineLoading: Promise<NicheMediaEngineModule | null> | null = null;

export function getLoadedNicheEngine(): NicheMediaEngineModule | null {
  return nicheEngine;
}

export function ensureNicheEngineLoaded(): Promise<NicheMediaEngineModule | null> {
  if (nicheEngine) return Promise.resolve(nicheEngine);
  nicheEngineLoading ??= import('../utils/nicheMediaEngine')
    .then((mod) => {
      nicheEngine = mod;
      return mod;
    })
    .catch(() => {
      // Chunk failed (offline deploy skew): niche media stays off,
      // merchant uploads/template images carry the preview. Allow a
      // later retry instead of caching the failure forever.
      nicheEngineLoading = null;
      return null;
    });
  return nicheEngineLoading;
}

const EMPTY: BrandPreviewSnapshot = {
  data: { productMergeMode: 'prepend', updatedAt: 0 },
  paused: false,
  revision: 0,
  generation: 0,
  imageUrlsPending: false,
  urls: { products: {} },
};

let snapshot: BrandPreviewSnapshot = EMPTY;
const listeners = new Set<() => void>();

export function publishBrandPreview(next: BrandPreviewSnapshot): void {
  snapshot = next;
  listeners.forEach((cb) => cb());
}

export function getBrandPreviewSnapshotLite(): BrandPreviewSnapshot {
  return snapshot;
}

export function subscribeBrandPreviewLite(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// ---------------------------------------------------------------------------
// Media-wipe sequencing (account switch / sign-out / manual clear).
//
// The IDB wipe is async (dynamic import + clear), while a NEW account
// on the same device can start uploading immediately after switching.
// Every wipe is queued on this one chain — userScope queues one even
// when the preview context never booted in this session, and the
// context queues its own — and uploads await the chain until it is
// stable (no newer wipe queued behind the one they waited for), so a
// late clearAll can never delete the new account's fresh blobs.
// ---------------------------------------------------------------------------

let wipeChain: Promise<void> = Promise.resolve();

export function queueBrandPreviewMediaWipe(
  task: () => Promise<void>,
): Promise<void> {
  wipeChain = wipeChain.then(task, task).catch(() => {
    // A failed wipe must not wedge later wipes/uploads; the meta is
    // already gone and the next wipe retries the IDB clear.
  });
  return wipeChain;
}

/** Resolves once every wipe queued so far (incl. ones queued while
 *  waiting) has finished. */
export async function whenBrandPreviewWipesSettled(): Promise<void> {
  let tail: Promise<void>;
  do {
    tail = wipeChain;
    await tail;
  } while (tail !== wipeChain);
}

export function isBrandPreviewActiveLite(
  snap: BrandPreviewSnapshot | null | undefined = snapshot,
): boolean {
  if (!snap || snap.paused) return false;
  const d = snap.data;
  return Boolean(
    d.storeName?.trim() || d.heroTitle?.trim() || d.description?.trim() ||
    d.announcementBar?.trim() || d.accentColor?.trim() || d.fontFamily?.trim() ||
    d.whatsappPhone?.trim() || d.contactEmail?.trim() ||
    d.locationText?.trim() || d.workingHours?.trim() ||
    d.instagramUrl?.trim() || d.facebookUrl?.trim() || d.tiktokUrl?.trim() ||
    snap.urls.logo || snap.urls.hero || snap.urls.secondary ||
    (d.categories && d.categories.length > 0) ||
    (d.products && d.products.some((p) => p.title.trim())) ||
    // Module 4: a niche alone activates (niche media / smartComplete
    // suggestions are the preview), toggles alone never do.
    Boolean(d.niche),
  );
}

/**
 * Per-template niche hero/secondary for covers/home/demo. The
 * context's derived urls.hero/secondary are seeded on the BRAND
 * (one slice for every template — right for the modal, wrong for a
 * catalogue), so card paths re-pick here seeded on template.id:
 * neighbouring templates show different niche photos, stable per
 * template. Merchant uploads (imageId-backed) always win; with the
 * engine not loaded yet the brand-seeded derived URL is the
 * temporary fallback, and nicheMatchImages off / unknown niche
 * leaves only the merchant's own uploads.
 */
export function nicheUrlsForTemplateLite(
  templateId: string,
  preview: GlobalBrandPreviewData,
  urls: BrandPreviewUrls,
  relation: BrandPreviewNicheRelation = 'off',
): { hero?: string; secondary?: string; products: string[] } {
  const engine = nicheEngine;
  // Same-niche preservation (module 1): a template already built
  // for the merchant's niche keeps its native hero/secondary —
  // only the merchant's own uploads replace them. 'none' (no /
  // general merchant niche) behaves the same.
  const adapted = isBrandPreviewAdapted(relation, preview.nicheMatchImages);
  const selection =
    adapted &&
    engine &&
    preview.niche &&
    preview.nicheMatchImages !== false &&
    engine.isBrandPreviewNiche(preview.niche)
      ? engine.nicheMediaForTemplate({
          niche: preview.niche,
          subStyle: preview.subStyle,
          templateSlug: templateId,
          productCount: 12,
        })
      : null;
  return {
    hero:
      (preview.heroImageId ? urls.hero : undefined) ||
      selection?.hero ||
      (adapted && !preview.heroImageId ? urls.hero : undefined),
    secondary:
      (preview.secondaryImageId ? urls.secondary : undefined) ||
      selection?.secondary ||
      (adapted && !preview.secondaryImageId ? urls.secondary : undefined),
    products: selection?.products ?? [],
  };
}

/** Merchant products first (prepend) or only (only_mine); missing
 *  image/category inherit from the template product at that slot.
 *  Module 4 priority for an unfilled image slot: merchant upload
 *  (imageId-backed URL) > niche media (nicheMatchImages !== false)
 *  > template inherit > fallback. smartComplete with <2 titled
 *  merchant products tops the list up to 4 with editable niche
 *  suggestions (ids brand-preview-smart-*). Niche picks seed on
 *  `templateSlug` (template.id from covers/home/demo) so every
 *  template shows a different slice; Studio/Buy merge re-picks the
 *  same way (mergeBrandPreview). Unknown niche ids yield no niche
 *  media and no suggestions — never a throw. */
export function mergePreviewProductsLite(
  templateProducts: CustomProduct[],
  preview: GlobalBrandPreviewData,
  productUrls: Record<string, string>,
  fallbackImage: string,
  templateSlug?: string,
  relation: BrandPreviewNicheRelation = 'off',
): CustomProduct[] {
  const mine = (preview.products ?? []).filter((p) => p.title.trim()).slice(0, 12);
  const engine = nicheEngine;
  const niche =
    engine && preview.niche && engine.isBrandPreviewNiche(preview.niche)
      ? preview.niche
      : undefined;
  // Same/none: native product photos + copy survive; merchant
  // products still apply (explicit), inheriting native images.
  // Off (adapted): niche images everywhere, smartComplete
  // suggestions, and the template tail is fully transformed
  // (niche image + suggestion title/category cycling) so an
  // off-niche cover never shows native-niche products below the
  // merchant's own.
  const adapted = isBrandPreviewAdapted(relation, preview.nicheMatchImages);
  const nicheImages =
    adapted && engine && niche
      ? engine.nicheMediaForTemplate({
          niche,
          subStyle: preview.subStyle,
          templateSlug: templateSlug || preview.storeName?.trim() || niche,
          productCount: 12,
        })?.products ?? []
      : [];
  const smart =
    adapted &&
    engine && niche && preview.smartComplete === true && mine.length < 2
      ? engine
          .smartCompleteSuggestions(niche, preview.subStyle, templateSlug)
          .products.slice(0, 4 - mine.length)
      : [];
  if (mine.length === 0 && smart.length === 0 && !adapted) {
    return templateProducts;
  }
  const mapped: CustomProduct[] = mine.map((p, i) => {
    const inherit = templateProducts[i % Math.max(1, templateProducts.length)];
    const ownUpload = p.imageId ? productUrls[p.id] : undefined;
    return {
      id: `brand-preview-${p.id}`,
      name: p.title.trim(),
      price: p.price,
      originalPrice:
        p.compareAtPrice && p.compareAtPrice > p.price ? p.compareAtPrice : undefined,
      category:
        p.category?.trim() ||
        (adapted
          ? preview.categories?.[0] ||
            engine?.smartCompleteSuggestions(niche!, preview.subStyle, templateSlug).categories[0]
          : inherit?.category) ||
        preview.categories?.[0] ||
        'عام',
      description: p.description,
      imageUrl:
        ownUpload ||
        (adapted && niche === 'fashion'
          ? engine?.fashionGarmentImageUrl(
              p.category || p.title,
              templateSlug || niche,
              i,
            ) ?? undefined
          : undefined) ||
        nicheImages[i] ||
        // Derived (non-imageId) URL only while adapting off-niche.
        (adapted ? productUrls[p.id] : undefined) ||
        inherit?.imageUrl ||
        fallbackImage,
      sizes: ['M', 'L', 'XL'],
    };
  });
  const suggested: CustomProduct[] = smart.map((p, i) => ({
    id: `brand-preview-smart-${i + 1}`,
    name: p.title,
    price: p.price,
    category: p.category || preview.categories?.[0] || 'عام',
    description: p.description,
    imageUrl:
      (adapted && niche === 'fashion'
        ? engine?.fashionGarmentImageUrl(p.category || p.title, templateSlug || niche, mine.length + i) ?? undefined
        : undefined) ||
      nicheImages[mine.length + i] ||
      templateProducts[(mine.length + i) % Math.max(1, templateProducts.length)]
        ?.imageUrl ||
      fallbackImage,
    sizes: ['M', 'L', 'XL'],
  }));
  const head = [...mapped, ...suggested];
  if (preview.productMergeMode === 'only_mine') return head;
  if (!adapted || !engine || !niche) return [...head, ...templateProducts];
  const bank = engine.smartCompleteSuggestions(niche, preview.subStyle, templateSlug);
  const tail = templateProducts.map((product, i) => {
    const slot = head.length + i;
    const suggestion = bank.products[slot % Math.max(1, bank.products.length)];
    const imageUrl =
      (niche === 'fashion'
        ? engine.fashionGarmentImageUrl(
            suggestion?.category || suggestion?.title,
            templateSlug || niche,
            slot,
          ) ?? undefined
        : undefined) ||
      nicheImages[slot % Math.max(1, nicheImages.length)] ||
      product.imageUrl;
    return {
      ...product,
      name: suggestion?.title || product.name,
      category:
        suggestion?.category || preview.categories?.[0] || bank.categories[0] || product.category,
      description: suggestion?.description || '',
      imageUrl,
      gallery: imageUrl ? [imageUrl] : product.gallery,
    };
  });
  return [...head, ...tail];
}

/** Off-niche suggestion copy/categories for card surfaces (module
 *  1 full transform): fills ONLY fields the merchant left empty.
 *  Null when same/none, niche matching is off, or the lazy engine
 *  has not loaded yet (context derived URLs carry meanwhile). */
export function nicheSuggestionCopyLite(
  preview: GlobalBrandPreviewData,
  relation: BrandPreviewNicheRelation,
  templateSlug?: string,
): { heroTitle: string; description: string; categories: string[]; tone: string } | null {
  const engine = nicheEngine;
  if (
    !engine ||
    !preview.niche ||
    !engine.isBrandPreviewNiche(preview.niche) ||
    !isBrandPreviewAdapted(relation, preview.nicheMatchImages)
  ) {
    return null;
  }
  const bank = engine.smartCompleteSuggestions(preview.niche, preview.subStyle, templateSlug);
  return {
    tone: bank.tone,
    heroTitle: bank.heroTitle,
    description: bank.description,
    categories: bank.categories.slice(0, 4),
  };
}

/** Real adaptation overrides for one template surface (covers /
 *  live preview): native hardcoded copy + photos mapped onto the
 *  merchant niche. Null when not adapted or engine not loaded —
 *  callers must not show the «مُكيّف لمجالك» badge then. */
export function adaptationOverridesLite(
  templateId: string,
  preview: GlobalBrandPreviewData,
  relation: BrandPreviewNicheRelation,
  opts?: {
    forceAll?: boolean;
    categories?: string[];
    imageTargets?: (string | undefined)[];
  },
): { copy: Record<string, string>; images: Record<string, string>; adapted: boolean } | null {
  const engine = nicheEngine;
  if (
    !engine ||
    !preview.niche ||
    !engine.isBrandPreviewNiche(preview.niche) ||
    !isBrandPreviewAdapted(relation, preview.nicheMatchImages)
  ) {
    return null;
  }
  const result = engine.adaptationOverrides({
    templateSlug: templateId,
    niche: preview.niche,
    subStyle: preview.subStyle,
    forceAll: opts?.forceAll,
    storeName: preview.storeName?.trim() || undefined,
    heroTitle: preview.heroTitle?.trim() || undefined,
    description: preview.description?.trim() || undefined,
    categories: opts?.categories,
    imageTargets: opts?.imageTargets,
  });
  return result.adapted ? result : null;
}

// ---------------------------------------------------------------------------
// blob: URL hygiene for persisted configs (Studio draft).
//
// Brand-preview images are session object URLs; persisting one in the
// Studio draft (localStorage / cloud draft) stores a dead link that
// renders broken after reload and can leak into an order. Drafts
// therefore strip every blob: string to '' and remember the exact
// paths stripped; on load those paths are re-resolved from the
// preview snapshot's IDB-backed URLs (or left empty when the preview
// was cleared — never a dead blob:).
// ---------------------------------------------------------------------------

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
};

/** Dot paths of every blob: string in a plain-object/array tree. */
export function collectBlobUrlPaths(value: unknown): string[] {
  const paths: string[] = [];
  const seen = new WeakSet<object>();
  const walk = (node: unknown, path: string): void => {
    if (typeof node === 'string') {
      if (node.startsWith('blob:')) paths.push(path);
      return;
    }
    if (Array.isArray(node)) {
      if (seen.has(node)) return;
      seen.add(node);
      node.forEach((entry, i) => walk(entry, path ? `${path}.${i}` : `${i}`));
      return;
    }
    if (isPlainObject(node)) {
      if (seen.has(node)) return;
      seen.add(node);
      for (const [key, entry] of Object.entries(node)) {
        walk(entry, path ? `${path}.${key}` : key);
      }
    }
  };
  walk(value, '');
  return paths;
}

/**
 * Deep copy with every blob: string replaced by ''. Returns the
 * stripped paths so the caller can persist them next to the draft
 * and rehydrate exactly those slots on load (a slot the merchant
 * cleared by hand is '' with no path recorded, so it stays cleared).
 */
export function stripBlobUrlsDeep<T>(value: T): { value: T; paths: string[] } {
  const paths: string[] = [];
  const clones = new WeakMap<object, unknown>();
  const walk = (node: unknown, path: string): unknown => {
    if (typeof node === 'string') {
      if (node.startsWith('blob:')) {
        paths.push(path);
        return '';
      }
      return node;
    }
    if (Array.isArray(node)) {
      const existing = clones.get(node);
      if (existing) return existing;
      const copy: unknown[] = [];
      clones.set(node, copy);
      node.forEach((entry, i) => {
        copy.push(walk(entry, path ? `${path}.${i}` : `${i}`));
      });
      return copy;
    }
    if (isPlainObject(node)) {
      const existing = clones.get(node);
      if (existing) return existing;
      const copy: Record<string, unknown> = {};
      clones.set(node, copy);
      for (const [key, entry] of Object.entries(node)) {
        copy[key] = walk(entry, path ? `${path}.${key}` : key);
      }
      return copy;
    }
    return node;
  };
  return { value: walk(value, '') as T, paths };
}

function brandUrlForPath(
  root: unknown,
  segments: string[],
  snap: BrandPreviewSnapshot,
): string | undefined {
  const last = segments[segments.length - 1] ?? '';
  const parent = segments[segments.length - 2] ?? '';
  if (parent === 'images' || segments.includes('images')) {
    if (last === 'logo') return snap.urls.logo;
    if (last === 'hero') return snap.urls.hero;
    if (last === 'banner' || last === 'secondary') return snap.urls.secondary;
  }
  // products.<i>.imageUrl / products.<i>.gallery.<j>: the merchant
  // product id is namespaced `brand-preview-<previewProductId>`.
  const productsAt = segments.indexOf('products');
  if (productsAt >= 0) {
    let node: unknown = root;
    for (const segment of segments.slice(0, productsAt + 2)) {
      if (Array.isArray(node)) node = node[Number(segment)];
      else if (isPlainObject(node)) node = node[segment];
      else return undefined;
    }
    const id = isPlainObject(node) && typeof node.id === 'string' ? node.id : '';
    if (id.startsWith('brand-preview-')) {
      return snap.urls.products[id.slice('brand-preview-'.length)];
    }
    return undefined;
  }
  if (last === 'logo' || last === 'logoUrl') return snap.urls.logo;
  if (last === 'hero' || last === 'heroImage' || last === 'previewImage') {
    return snap.urls.hero;
  }
  if (last === 'banner' || last === 'secondary') return snap.urls.secondary;
  return undefined;
}

/**
 * Refill stripped/dead blob slots from the preview snapshot. Only
 * slots that are still '' or blob: are touched (merchant edits win);
 * a blob: slot with no resolvable preview URL becomes '' so a dead
 * object URL never renders or re-persists. Same reference when
 * nothing changed.
 */
export function rehydrateBrandPreviewBlobPaths<T>(
  value: T,
  paths: readonly string[],
  snap: BrandPreviewSnapshot,
): T {
  if (paths.length === 0) return value;
  let root: unknown = value;
  let changed = false;
  for (const path of paths) {
    if (!path) continue;
    const segments = path.split('.');
    // Read current value.
    let node: unknown = root;
    for (const segment of segments) {
      if (Array.isArray(node)) node = node[Number(segment)];
      else if (isPlainObject(node)) node = node[segment];
      else {
        node = undefined;
        break;
      }
    }
    if (typeof node !== 'string' || (node !== '' && !node.startsWith('blob:'))) {
      continue;
    }
    const url = brandUrlForPath(root, segments, snap);
    const nextValue = url ?? (node.startsWith('blob:') ? '' : node);
    if (nextValue === node) continue;
    // Clone along the path and set.
    const setAt = (current: unknown, depth: number): unknown => {
      const segment = segments[depth] as string;
      if (depth === segments.length - 1) {
        if (Array.isArray(current)) {
          const copy = [...current];
          copy[Number(segment)] = nextValue;
          return copy;
        }
        if (isPlainObject(current)) return { ...current, [segment]: nextValue };
        return current;
      }
      if (Array.isArray(current)) {
        const copy = [...current];
        copy[Number(segment)] = setAt(current[Number(segment)], depth + 1);
        return copy;
      }
      if (isPlainObject(current)) {
        return { ...current, [segment]: setAt(current[segment], depth + 1) };
      }
      return current;
    };
    root = setAt(root, 0);
    changed = true;
  }
  return changed ? (root as T) : value;
}
