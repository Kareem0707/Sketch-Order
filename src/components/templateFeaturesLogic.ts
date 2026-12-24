// Template-features LOGIC (STEP 4 pre-launch veto): size tables,
// product-view/outfit/combo/upsell/story resolvers and bundle/COD
// re-exports — split from templateFeatures.ts so the live store can
// load this small logic chunk plus ONLY its own template's feature
// config (templateFeaturesLite/<id>.ts) instead of all 41 templates'
// configs. templateFeatures.ts re-exports every name here, so
// Studio/paradigm/demo imports are unchanged.
import type { CartItem, CustomProduct } from '../types';

export type SizeFit = 'slim' | 'regular' | 'oversized';

/** One size row: the weight band that recommends it + garment measures. */
export interface SizeRow {
  size: string;
  weightMin: number;
  weightMax: number;
  chest: number;
  length: number;
  sleeve: number;
}

export interface SizeTable {
  rows: SizeRow[];
}

export interface ModelRef {
  heightCm: number;
  weightKg: number;
  size: string;
  main?: boolean;
}

/** Hoodie weight bands from the specs (Mada fit guide + Frame size
 *  guide): S 55–64 / M 65–73 / L 74–82 / XL 83–92 / XXL 93–102 kg. */
const row = (
  size: string,
  weightMin: number,
  weightMax: number,
  chest: number,
  length: number,
  sleeve: number,
): SizeRow => ({ size, weightMin, weightMax, chest, length, sleeve });

/** Mada measurements (fit-guide table): chest / length / sleeve in cm. */
export const MADA_SIZE_TABLE: SizeTable = {
  rows: [
    row('S', 55, 64, 58, 68, 56),
    row('M', 65, 73, 61, 71, 58),
    row('L', 74, 82, 64, 74, 61),
    row('XL', 83, 92, 67, 77, 63),
    row('XXL', 93, 102, 70, 80, 65),
  ],
};

/** Kode measurements (size-guide table, weight bands differ from Mada). */
export const KODE_SIZE_TABLE: SizeTable = {
  rows: [
    row('S', 55, 65, 58, 68, 54),
    row('M', 65, 75, 61, 71, 57),
    row('L', 75, 88, 64, 74, 60),
    row('XL', 88, 100, 67, 77, 63),
    row('XXL', 100, 115, 70, 80, 66),
  ],
};

/** Frame hoodie measurements (size-guide table, 4 rows, no XXL). */
export const FRAME_SIZE_TABLE: SizeTable = {
  rows: [
    row('S', 55, 64, 58, 70, 59),
    row('M', 65, 73, 61, 72, 61),
    row('L', 74, 82, 64, 74, 63),
    row('XL', 83, 92, 67, 76, 65),
  ],
};

/**
 * Recommend a size from height (cm) + weight (kg). The spec tables are
 * weight-banded, so weight picks the row; height only nudges a borderline
 * weight up one size when the shopper is very tall for that band.
 * Fit: 'slim' takes one size down (a fitted cut), 'regular' /
 * 'oversized' take the computed size as-is.
 */
export function recommendSize(
  heightCm: number,
  weightKg: number,
  table: SizeTable,
  fit: SizeFit = 'regular',
): string {
  const rows = table.rows;
  if (rows.length === 0) return '';
  let idx = rows.findIndex((r) => weightKg >= r.weightMin && weightKg <= r.weightMax);
  if (idx === -1) {
    // Outside every band: nearest band by weight distance.
    let best = 0;
    let bestDist = Infinity;
    rows.forEach((r, i) => {
      const dist =
        weightKg < r.weightMin ? r.weightMin - weightKg : weightKg - r.weightMax;
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    idx = best;
  }
  // Very tall for the band (180cm+ on the S/M edge) -> one size up, so a
  // tall light shopper does not get a too-short garment.
  if (heightCm >= 185 && idx < rows.length - 1) idx += 1;
  if (fit === 'slim') idx = Math.max(0, idx - 1);
  return rows[idx].size;
}

// ---------------------------------------------------------------------------
// (b) Second photos — front/back + on-model/garment
// ---------------------------------------------------------------------------

export const U = (id: string) =>
  `https://images.unsplash.com/${id}?w=600&auto=format&fit=crop&q=80`;

/** Verified 2026-12-09 (viewed): men wearing the garment, no women. */
export const MODEL_PHOTO_IDS = [
  'photo-1556821840-3a63f95609a7', // man from behind, grey hoodie (also the back view)
  'photo-1521572163474-6864f9cf17ab', // man in white tee, face cropped
  'photo-1617137968427-85924c800a22', // man in suit
  'photo-1473966968600-fa801b869a1a', // man lower body, denim jacket + chinos
] as const;

/** Verified 2026-12-09 (viewed): garment only, no people. */
export const FLAT_PHOTO_IDS = [
  'photo-1618354691373-d851c5c3a990', // black tee on hanger
  'photo-1591047139829-d91aecb6caea', // bomber on hanger
  'photo-1551028719-00167b16eac5', // leather jacket flat lay
  'photo-1576566588028-4147f3842f27', // graphic tee flat
  'photo-1542272604-787c3835535d', // folded jeans
  'photo-1556905055-8f358a7a47b2', // flat lay: beanie + sweater + jeans
  'photo-1596755094514-f87e34085b2c', // denim shirt on hanger
  'photo-1611312449408-fcece27cdbb7', // denim jacket on hanger
] as const;

/** Back view: the man-from-behind hoodie shot. */
export const BACK_PHOTO_ID = 'photo-1556821840-3a63f95609a7';

export interface ProductViews {
  /** The product's own photo (front). */
  front: string;
  /** Alternate photo for the back view (undefined -> no back to show). */
  back?: string;
  /** Lifestyle photo for the on-model view. */
  model?: string;
  /** Flat garment photo for the garment-only view. */
  garment?: string;
}

const hashStr = (s: string): number => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

const pickOther = (ids: readonly string[], ownUrl: string, seed: number): string | undefined => {
  for (let k = 0; k < ids.length; k++) {
    const url = U(ids[(seed + k) % ids.length]);
    if (url !== ownUrl) return url;
  }
  return undefined;
};

/**
 * Resolve the alternate photos for one product. Deterministic per
 * product id, so the same product always shows the same alternates.
 * Never returns a broken image: every id is a verified pool id, and a
 * view is omitted (undefined) when it would duplicate the product's
 * own photo — the caller hides the toggle then.
 */
export function resolveProductViews(
  product: CustomProduct,
  // Structural (TemplateFeatures satisfies it) so the logic chunk
  // never imports the 41-template config table for a type.
  features:
    | { frontBack?: boolean; hoverScrub?: boolean; modelGarment?: boolean; globalViewToggle?: boolean }
    | undefined,
): ProductViews {
  const seed = hashStr(product.id);
  const views: ProductViews = { front: product.imageUrl };
  if (features?.frontBack || features?.hoverScrub) {
    const backUrl = U(BACK_PHOTO_ID);
    views.back =
      backUrl !== product.imageUrl
        ? backUrl
        : pickOther(FLAT_PHOTO_IDS, product.imageUrl, seed);
  }
  if (features?.modelGarment || features?.globalViewToggle) {
    views.model = pickOther(MODEL_PHOTO_IDS, product.imageUrl, seed);
    views.garment = pickOther(FLAT_PHOTO_IDS, product.imageUrl, seed + 1);
  }
  return views;
}

// ---------------------------------------------------------------------------
// Kicks — colorway & angle switcher photos (Sneakers Arcade Pop)
//
// Verified 2026-12-09 (viewed): the ONLY two pool sneaker photos with
// no visible brand logo. Every other POOL_SHOES id shows a Nike swoosh,
// a Jordan logo, a Puma / K-Swiss mark, or is not a sneaker at all, so
// they are never used here. The black colorway has no verified clean
// photo in the pools and falls back to the product's own photo.
// ---------------------------------------------------------------------------

export type KicksColorway = 'red' | 'white' | 'black';
export type KicksAngle = 'side' | 'sole' | 'top';

export const KICKS_COLORWAYS: { id: KicksColorway; label: string; hex: string }[] = [
  { id: 'red', label: 'أحمر', hex: '#FF2E3B' },
  { id: 'white', label: 'أبيض', hex: '#FFFFFF' },
  { id: 'black', label: 'أسود', hex: '#111111' },
];

export const KICKS_ANGLES: { id: KicksAngle; label: string }[] = [
  { id: 'side', label: 'الجانب' },
  { id: 'sole', label: 'النعل' },
  { id: 'top', label: 'من الأعلى' },
];

/** Colorful chunky sneakers, side / pair view, no logo. */
export const KICKS_RED_PHOTO_ID = 'photo-1560769629-975ec94e6a86';
/** Tan/white pair, one shoe showing the sole, no logo. */
export const KICKS_WHITE_PHOTO_ID = 'photo-1603808033192-082d6919d3e1';

/**
 * Resolve the hero photo for a colorway + angle. The sole angle always
 * shows the one verified sole shot; the top angle shows the pair shot
 * (the closest thing to a top view in the pools); the side angle shows
 * the colorway's own photo. Never a broken image: every branch returns
 * a verified pool photo or the product's own photo.
 */
export function resolveKicksPhoto(
  colorway: KicksColorway,
  angle: KicksAngle,
  ownPhoto: string,
): string {
  if (angle === 'sole') return U(KICKS_WHITE_PHOTO_ID);
  if (angle === 'top') return U(KICKS_RED_PHOTO_ID);
  if (colorway === 'red') return U(KICKS_RED_PHOTO_ID);
  if (colorway === 'white') return U(KICKS_WHITE_PHOTO_ID);
  return ownPhoto;
}

// ---------------------------------------------------------------------------
// (d) Bundle discounts — canonical rules + math in
// config/bundle-pricing.ts (DB-12: server checkout prices the same
// bundle/free-shipping the storefront displays). Re-exported here so
// every existing import keeps working unchanged.
// ---------------------------------------------------------------------------

export {
  applyBundlePricing,
  spreadDiscount,
  TEMPLATE_BUNDLE_RULES,
  type BundleRule,
} from '../../config/bundle-pricing';
import {
  matchesBundleKeywords as matchesKeywords,
  type BundleResult as SharedBundleResult,
  type BundleRule,
} from '../../config/bundle-pricing';

/** Storefront bundle result: discounted CartItem lines. */
export type BundleResult = SharedBundleResult<CartItem>;

// ---------------------------------------------------------------------------
// (k) COD shipping + (c) hotspots + outfit / combo / upsell resolution
// ---------------------------------------------------------------------------

// Phase 1.6: codShipping lives in lib/codShipping.ts (gallery
// card must not import this features table for one fee helper);
// re-exported here so existing importers keep working.
export { codShipping } from '../lib/codShipping';

export interface HotspotDef {
  /** Percent across the outfit photo (0–100). */
  x: number;
  y: number;
  label: string;
}

/** First product matching each keyword group (the outfit pieces). */
export function resolveOutfitPieces(
  products: CustomProduct[],
  groups: string[][],
  excludeId?: string,
): CustomProduct[] {
  const out: CustomProduct[] = [];
  for (const group of groups) {
    const hit = products.find(
      (p) => p.id !== excludeId && !out.includes(p) && matchesKeywords(p, group),
    );
    if (hit) out.push(hit);
  }
  return out;
}

/** First product matching each combo group (the bundle to add). */
export function resolveComboProducts(
  products: CustomProduct[],
  rule: Extract<BundleRule, { kind: 'fixedCombo' }>,
): { a?: CustomProduct; b?: CustomProduct } {
  return {
    a: products.find((p) => matchesKeywords(p, rule.groupA)),
    b: products.find((p) => matchesKeywords(p, rule.groupB)),
  };
}

/** Upsell rows: keyword matches first, then cheap products, never
 *  anything already in the cart. */
export function resolveUpsellProducts(
  products: CustomProduct[],
  cart: CartItem[],
  keywords: string[],
  maxPrice: number | undefined,
  limit = 2,
): CustomProduct[] {
  const inCart = new Set(cart.map((c) => c.id));
  const candidates = products.filter((p) => !inCart.has(p.id));
  const keyworded = candidates.filter((p) => matchesKeywords(p, keywords));
  const cheap = candidates
    .filter((p) => !keyworded.includes(p) && (maxPrice === undefined || p.price <= maxPrice))
    .sort((a, b) => a.price - b.price);
  return [...keyworded, ...cheap].slice(0, limit);
}

/** Story rings: one ring per category, using its first product photo. */
export function resolveStoryRings(
  products: CustomProduct[],
  categories: string[],
): { label: string; imageUrl: string }[] {
  return categories
    .filter((c) => c !== 'الكل')
    .map((c) => {
      const first = products.find((p) => p.category === c);
      return first ? { label: c, imageUrl: first.imageUrl } : null;
    })
    .filter((r): r is { label: string; imageUrl: string } => r !== null);
}

// ---------------------------------------------------------------------------
// (k) COD quantity options (product-page quick-order)
// Stage 1 K: QtyOption/qtyOptionTotal live in lib/codShipping.ts
// (CodQuickOrder is in the store static closure; importing them
// from here dragged this whole config table into it).
// Re-exported so existing importers keep working.
// ---------------------------------------------------------------------------

import type { QtyOption } from '../lib/codShipping';
export type { QtyOption };
export { qtyOptionTotal } from '../lib/codShipping';

import { prepaidPrice } from '../lib/merchantPayments';
export { prepaidPrice };

