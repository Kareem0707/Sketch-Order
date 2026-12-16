// ---------------------------------------------------------------------------
// templateFeatures — SHARED storefront features for the 24 new templates
// (frame, kaset, set, cero, mada, kode, volt, kicks, teko, athar, diya,
// madar, nawah, port, meter, safo, rashfa, nada, hal, naseej, chroma,
// ard, numo, voltlab). Built once, wired per
// template — never duplicated per template.
//
// This file owns:
//   - the per-template feature map (which of (a)–(k) each template
//     enables + its config),
//   - the pure logic: size recommendation, bundle pricing, COD shipping,
//     outfit/combo/upsell resolution, second-photo resolution.
//
// It is deliberately tolerant: getTemplateFeatures() returns undefined
// for any template id with no entry, and every resolver falls back
// gracefully (single photo, no bundle, no upsell) so the 186 existing
// templates and the data agent's probe keep working unchanged.
//
// Photo rule (HARD): every alternate photo id below comes from
// productPools.ts (already B4-audited: men or products only, no women)
// and was viewed 2026-12-09 before use. MODEL ids show a man wearing
// the garment; FLAT ids show the garment only. The back-view id shows
// a man from behind in a hoodie. Kicks sneaker ids were viewed
// 2026-12-09 too: only 2 of the 19 pool sneaker photos are free of a
// visible brand logo — the rest show a Nike swoosh / Jordan logo /
// Puma / K-Swiss mark, or are not sneakers at all — so the black
// colorway falls back to the product's own photo (see resolveKicksPhoto).
// ---------------------------------------------------------------------------

import type { CartItem, CustomProduct, MerchantStoreSettings } from '../types';
import { safeFiniteNonNeg, safePct } from '../lib/safe';
import { shippingFeeFor } from '../lib/merchantOs';

export type FeaturedTemplateId =
  | 'frame'
  | 'kaset'
  | 'set'
  | 'cero'
  | 'mada'
  | 'kode'
  | 'volt'
  | 'kicks'
  | 'teko'
  | 'athar'
  | 'diya'
  | 'madar'
  | 'nawah'
  | 'port'
  | 'meter'
  | 'safo'
  | 'rashfa'
  | 'nada'
  | 'hal'
  | 'naseej'
  | 'chroma'
  | 'ard'
  | 'numo'
  | 'voltlab'
  | 'mihwar'
  | 'nasaq'
  | 'kadr'
  | 'sabk'
  | 'fariq'
  | 'riwaq'
  | 'sarh'
  | 'inferno';

// ---------------------------------------------------------------------------
// (a) Size calculator
// ---------------------------------------------------------------------------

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

const U = (id: string) =>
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
  features: TemplateFeatures | undefined,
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
// (d) Bundle discounts — pure functions
// ---------------------------------------------------------------------------

export type BundleRule =
  /** Volt: discount % by total eligible quantity in the cart. */
  | { kind: 'qtyPercent'; tiers: { minQty: number; percent: number }[]; keywords?: string[] }
  /** Kaset: any 2 eligible tees for a fixed pair price. */
  | { kind: 'pairFixed'; keywords: string[]; pairPrice: number; pairWas: number }
  /** Cero / Kode / Frame: one item from each group saves a fixed amount. */
  | { kind: 'fixedCombo'; groupA: string[]; groupB: string[]; saveAmount: number }
  /** Set: 15% when the cart holds one piece from every group. */
  | { kind: 'allPiecesPercent'; percent: number; groups: string[][] }
  /** Kicks: every 2nd eligible unit is half price (buy 1 get 2nd 50%
   *  off). At 1,490 EGP a pair that is 2,235 for two, saving 745. */
  | { kind: 'secondHalf'; keywords?: string[]; freeShip?: boolean; gift?: string }
  /** Teko: buy 2, get the 3rd eligible unit (cheapest first) at 50%
   *  off. At 890 / 650 / 540 EGP, three items save half the cheapest. */
  | { kind: 'thirdHalf'; keywords?: string[] }
  /** Athar / Diya: a flat saving once the cart holds at least minQty
   *  eligible units (Athar: 2+ bottles −300 EGP + free shipping;
   *  Diya: 2 pieces −400 EGP + free insured shipping). The saving is
   *  spread across the eligible lines so the order total stays exact. */
  | { kind: 'qtySave'; minQty: number; saveAmount: number; keywords?: string[]; freeShip?: boolean };

export interface BundleResult {
  /** Cart lines with discounted unit prices (the order total source). */
  lines: CartItem[];
  /** Total discount in EGP (0 when nothing applied). */
  discount: number;
  /** Human line for the cart / order notes (undefined when not applied). */
  label?: string;
  applied: boolean;
  /** The deal itself grants free shipping (Kicks 2-pair deal). */
  freeShipping?: boolean;
}

const matchesKeywords = (p: CustomProduct, keywords: string[]): boolean => {
  const hay = `${p.name} ${p.category}`.toLowerCase();
  return keywords.some((k) => hay.includes(k.toLowerCase()));
};

/** Spread a total discount across lines, proportional to line
 *  totals, integer EGP shares with remainder on the last line.
 *  CODE-20: unit price stays EXACT (fractional when needed, like
 *  secondHalf) — rounding the unit price broke the exact sum
 *  (measured 201 vs 200). Line totals now sum to subtotal−discount
 *  to the piastre. Exported for probes. */
export function spreadDiscount(
  lines: CartItem[],
  indices: number[],
  totalDiscount: number,
): CartItem[] {
  const discount = safeFiniteNonNeg(totalDiscount);
  if (indices.length === 0 || discount <= 0) return lines;
  const out = lines.map((l) => ({ ...l }));
  const lineTotalOf = (i: number) =>
    safeFiniteNonNeg(out[i].price) * Math.floor(safeFiniteNonNeg(out[i].quantity));
  const totals = indices.map(lineTotalOf);
  const sum = totals.reduce((a, b) => a + b, 0);
  if (sum <= 0) return lines;
  const capped = Math.min(Math.round(discount), Math.round(sum));
  let remaining = capped;
  indices.forEach((idx, k) => {
    const line = out[idx];
    const qty = Math.max(1, Math.floor(safeFiniteNonNeg(line.quantity)));
    const lineTotal = lineTotalOf(idx);
    let share =
      k === indices.length - 1
        ? remaining
        : Math.round((capped * lineTotal) / sum);
    share = Math.max(0, Math.min(share, lineTotal, remaining));
    remaining -= share;
    line.price = safeFiniteNonNeg((lineTotal - share) / qty);
  });
  return out;
}

/**
 * Apply a bundle rule to cart lines. Returns NEW lines with discounted
 * unit prices — the caller uses `lines` for the subtotal, the checkout
 * items and the order total, so the discount flows into the order, not
 * just the display. `label` is appended to the order notes.
 */
export function applyBundlePricing(
  items: CartItem[],
  rule: BundleRule | undefined,
): BundleResult {
  const base: BundleResult = { lines: items, discount: 0, applied: false };
  if (!rule || items.length === 0) return base;
  const lineTotal = (l: CartItem) => l.price * l.quantity;

  if (rule.kind === 'qtyPercent') {
    const eligible = rule.keywords
      ? items.filter((l) => matchesKeywords(l, rule.keywords ?? []))
      : items;
    const qty = eligible.reduce((s, l) => s + l.quantity, 0);
    const tier = [...rule.tiers]
      .sort((a, b) => b.minQty - a.minQty)
      .find((t) => qty >= t.minQty);
    if (!tier) return base;
    const lines = items.map((l) => {
      const hit = rule.keywords ? matchesKeywords(l, rule.keywords ?? []) : true;
      return hit ? { ...l, price: Math.round(safeFiniteNonNeg(l.price) * (1 - safePct(tier.percent) / 100)) } : l;
    });
    const discount = items.reduce((s, l) => s + lineTotal(l), 0) - lines.reduce((s, l) => s + lineTotal(l), 0);
    return {
      lines,
      discount,
      label: `خصم باقة ${tier.percent}%`,
      applied: discount > 0,
    };
  }

  if (rule.kind === 'pairFixed') {
    const idx = items
      .map((l, i) => ({ l, i }))
      .filter(({ l }) => matchesKeywords(l, rule.keywords))
      .map(({ i }) => i);
    const count = idx.reduce((s, i) => s + items[i].quantity, 0);
    const pairs = Math.floor(count / 2);
    if (pairs <= 0) return base;
    const discount = pairs * (rule.pairWas - rule.pairPrice);
    const lines = spreadDiscount(items, idx, discount);
    return {
      lines,
      discount,
      label: `عرض أي تيشيرتين بـ ${rule.pairPrice} بدل ${rule.pairWas}`,
      applied: discount > 0,
    };
  }

  if (rule.kind === 'fixedCombo') {
    const idxA = items.map((l, i) => ({ l, i })).filter(({ l }) => matchesKeywords(l, rule.groupA)).map(({ i }) => i);
    const idxB = items.map((l, i) => ({ l, i })).filter(({ l }) => matchesKeywords(l, rule.groupB)).map(({ i }) => i);
    const qtyA = idxA.reduce((s, i) => s + items[i].quantity, 0);
    const qtyB = idxB.reduce((s, i) => s + items[i].quantity, 0);
    const pairs = Math.min(qtyA, qtyB);
    if (pairs <= 0) return base;
    const discount = pairs * rule.saveAmount;
    const lines = spreadDiscount(items, [...idxA, ...idxB], discount);
    return {
      lines,
      discount,
      label: `خصم باقة ${rule.saveAmount} ج.م`,
      applied: discount > 0,
    };
  }

  if (rule.kind === 'secondHalf') {
    let discount = 0;
    const lines = items.map((l) => {
      const eligible = !rule.keywords || matchesKeywords(l, rule.keywords);
      if (!eligible) return l;
      const pairs = Math.floor(l.quantity / 2);
      if (pairs <= 0) return l;
      const lineDiscount = (pairs * l.price) / 2;
      discount += lineDiscount;
      // Exact unit price (may be fractional, e.g. 1117.5 for 2 × 1490)
      // so the line total — and the order total — is exact, not ±1 EGP
      // from rounding a split unit price.
      return { ...l, price: (l.price * l.quantity - lineDiscount) / l.quantity };
    });
    if (discount <= 0) return base;
    return {
      lines,
      discount,
      label: `الثاني بنصف الثمن — وفرت ${Math.round(discount)} ج.م${rule.freeShip ? ' + شحن مجاني' : ''}${rule.gift ? ` + ${rule.gift}` : ''}`,
      applied: true,
      freeShipping: rule.freeShip === true,
    };
  }

  if (rule.kind === 'thirdHalf') {
    const idx = items
      .map((l, i) => ({ l, i }))
      .filter(({ l }) => !rule.keywords || matchesKeywords(l, rule.keywords))
      .map(({ i }) => i);
    // Every 3rd eligible unit is half price: expand the eligible lines
    // to unit prices, sort ascending, and discount the cheapest unit of
    // each group of 3 (indices 0, 3, 6, ...) — the retail convention for
    // "buy 2, get the 3rd half price" (the cheapest item is the free-ish
    // one, never the most expensive).
    const units: number[] = [];
    idx.forEach((i) => {
      for (let q = 0; q < items[i].quantity; q++) units.push(items[i].price);
    });
    units.sort((a, b) => a - b);
    let discount = 0;
    // k + 2 < units.length: the discounted unit only exists when its
    // group of 3 is complete (2 items = no 3rd item = no discount).
    for (let k = 0; k + 2 < units.length; k += 3) discount += units[k] / 2;
    if (discount <= 0) return base;
    const rounded = Math.round(discount);
    const lines = spreadDiscount(items, idx, rounded);
    return {
      lines,
      discount: rounded,
      label: `الثالثة بنصف الثمن — وفرت ${rounded} ج.م`,
      applied: true,
    };
  }

  if (rule.kind === 'qtySave') {
    const idx = items
      .map((l, i) => ({ l, i }))
      .filter(({ l }) => !rule.keywords || matchesKeywords(l, rule.keywords))
      .map(({ i }) => i);
    const qty = idx.reduce((s, i) => s + items[i].quantity, 0);
    if (qty < rule.minQty) return base;
    // Flat saving once (not per pair): spread across the eligible
    // lines so the lines sum exactly to subtotal − saveAmount.
    const lines = spreadDiscount(items, idx, rule.saveAmount);
    const discount = items.reduce((s, l) => s + lineTotal(l), 0) - lines.reduce((s, l) => s + lineTotal(l), 0);
    return {
      lines,
      discount,
      label: `خصم باقة ${rule.saveAmount} ج.م${rule.freeShip ? ' + شحن مجاني' : ''}`,
      applied: discount > 0,
      freeShipping: rule.freeShip === true,
    };
  }

  // allPiecesPercent (Set): 15% on the first line of each group, only
  // when every group is represented in the cart.
  const firstIdxPerGroup: number[] = [];
  for (const group of rule.groups) {
    const idx = items.findIndex((l) => matchesKeywords(l, group));
    if (idx === -1) return base;
    firstIdxPerGroup.push(idx);
  }
  const lines = items.map((l, i) =>
    firstIdxPerGroup.includes(i)
      ? { ...l, price: Math.round(safeFiniteNonNeg(l.price) * (1 - safePct(rule.percent) / 100)) }
      : l,
  );
  const discount = items.reduce((s, l) => s + lineTotal(l), 0) - lines.reduce((s, l) => s + lineTotal(l), 0);
  return {
    lines,
    discount,
    label: `خصم الطقم الكامل ${rule.percent}%`,
    applied: discount > 0,
  };
}

// ---------------------------------------------------------------------------
// (k) COD shipping + (c) hotspots + outfit / combo / upsell resolution
// ---------------------------------------------------------------------------

/**
 * COD shipping (FLOW-41): merchant/governorate fee from
 * shipping_rates_json (via merchantSettings) — NOT flat 50.
 * Falls back to the per-governorate default table inside
 * shippingFeeFor when the merchant set no override.
 */
export function codShipping(
  subtotal: number,
  freeShippingThreshold: number | undefined,
  freeShipIncluded = false,
  opts?: { governorate?: string; settings?: MerchantStoreSettings },
): number {
  const safeSubtotal = safeFiniteNonNeg(subtotal);
  if (safeSubtotal <= 0) return 0;
  if (freeShipIncluded) return 0;
  const threshold = freeShippingThreshold == null ? 0 : safeFiniteNonNeg(freeShippingThreshold);
  if (threshold > 0 && safeSubtotal >= threshold) return 0;
  return shippingFeeFor(opts?.settings, opts?.governorate ?? 'القاهرة', safeSubtotal, threshold || undefined);
}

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
// ---------------------------------------------------------------------------

export interface QtyOption {
  qty: number;
  /** Flat EGP saving on the whole qty (Frame 2-piece: save 250). */
  saveAmount?: number;
  /** Percent off the whole qty (Volt 2pc −20% / 3pc −30%). */
  percent?: number;
  /** Buy-2-get-3rd-half-price (Teko): total = unit × (qty − 0.5). */
  thirdHalf?: boolean;
  freeShip?: boolean;
}

/** Total for a qty option: qty × unit price, minus its saving. */
export function qtyOptionTotal(unitPrice: number, option: QtyOption): number {
  let total = unitPrice * option.qty;
  if (option.thirdHalf) total = Math.round(unitPrice * (option.qty - 0.5));
  else if (option.percent) total = Math.round(total * (1 - option.percent / 100));
  if (option.saveAmount) total -= option.saveAmount;
  return Math.max(0, total);
}

/**
 * Prepaid (InstaPay / Vodafone Cash) price: pct% off, rounded HALF DOWN
 * to whole EGP. The spec sheets' worked examples all round an exact
 * .5 down (1,350→1,282, 6,850→6,507, 1,790→1,700, 1,390→1,320,
 * 2,250→2,137) while .75 still rounds up (945→898) — plain round()
 * breaks the five .5 cases and plain floor() breaks Nada. Integer
 * math below is round-half-down for integer totals and integer pct,
 * with no float error.
 * Batch 15 (2026-12-10): every paradigm template offers −5% for
 * prepaid; the receipt is sent via WhatsApp after confirmation and the
 * choice is recorded in the order's discountNote (see Rashfa). The
 * tenant order itself always records paymentMethod 'cash_on_delivery'.
 */
export function prepaidPrice(total: number, pct = 5): number {
  return Math.floor((total * (100 - pct) + 49) / 100);
}

// ---------------------------------------------------------------------------
// Athar — Vertical Accordion Blinds (luxury perfume)
//
// One blind per featured perfume (products athar-1..5, in order). The
// component matches a blind to its product by productId. Prices: the
// 100ml price is the product's own price; the 50ml price is here.
// Only Oud Noir (16h / 95% / 88%) and White Musk (14h) are spec'd;
// the other longevity/sillage values are sensible derived values.
// Bottle photos are existing POOL_PERFUME ids (see studioData.ts);
// they were NOT re-viewed this round (VM network outage 2026-12-10).
// ---------------------------------------------------------------------------

export interface AtharBlind {
  productId: string;
  /** '01' .. '05', RTL order (01 rightmost). */
  index: string;
  nameAr: string;
  nameEn: string;
  /** Micro-tag: concentration. */
  tag: string;
  longevityHours: number;
  longevityPct: number;
  sillagePct: number;
  sillageLabel: string;
  notesTop: string;
  notesHeart: string;
  notesBase: string;
  price50: number;
  price100: number;
  /** Atmospheric tint behind the collapsed spine + glow. */
  tint: string;
  rating: number;
  reviewsCount: number;
}

export interface AtharConfig {
  blinds: AtharBlind[];
  /** 1-click upsell in the cart drawer (added as its own cart line). */
  discoveryBox: CustomProduct;
  /** 2-bottle COD bundle saving (2,850 for 2 × Oud Noir 100ml). */
  bundleSave: number;
  /** Automatic 2+ bottle cart discount. */
  cartBundleSave: number;
  /** Free-shipping cart threshold (also the reward-bar target). */
  freeShipThreshold: number;
  /** Reward-bar tiers (gold fill + shimmer on unlock). */
  rewardTiers: { label: string }[];
}

export const ATHAR_CONFIG: AtharConfig = {
  blinds: [
    {
      productId: 'athar-1',
      index: '01',
      nameAr: 'عود ليلي',
      nameEn: 'OUD NOIR',
      tag: 'EXTRAIT DE PARFUM',
      longevityHours: 16,
      longevityPct: 95,
      sillagePct: 88,
      sillageLabel: 'قوي',
      notesTop: 'زعفران إيراني + فلفل وردي',
      notesHeart: 'عود كمبودي معتّق + ورد دمشقي',
      notesBase: 'عنبر مدخّن + خشب الصندل + جلد',
      price50: 1150,
      price100: 1650,
      tint: '#3A2A18',
      rating: 4.9,
      reviewsCount: 148,
    },
    {
      productId: 'athar-2',
      index: '02',
      nameAr: 'عنبر دافئ',
      nameEn: 'AMBER',
      tag: 'EXTRAIT DE PARFUM',
      longevityHours: 12,
      longevityPct: 82,
      sillagePct: 72,
      sillageLabel: 'متوسط',
      notesTop: 'برغموت + فلفل وردي',
      notesHeart: 'عنبر ذهبي + ورد',
      notesBase: 'فانيليا + خشب الصندل',
      price50: 990,
      price100: 1450,
      tint: '#4A2E14',
      rating: 4.8,
      reviewsCount: 96,
    },
    {
      productId: 'athar-3',
      index: '03',
      nameAr: 'مسك أبيض',
      nameEn: 'WHITE MUSK',
      tag: 'EXTRAIT DE PARFUM',
      longevityHours: 14,
      longevityPct: 86,
      sillagePct: 70,
      sillageLabel: 'متوسط',
      notesTop: 'مسك أبيض نقي',
      notesHeart: 'خشب الأرز',
      notesBase: 'زهرة القطن + مسك',
      price50: 920,
      price100: 1350,
      tint: '#3A3A38',
      rating: 4.9,
      reviewsCount: 122,
    },
    {
      productId: 'athar-4',
      index: '04',
      nameAr: 'زعفران وخشب',
      nameEn: 'SAFFRON',
      tag: 'EXTRAIT DE PARFUM',
      longevityHours: 13,
      longevityPct: 85,
      sillagePct: 78,
      sillageLabel: 'قوي',
      notesTop: 'زعفران إيراني',
      notesHeart: 'خشب العود',
      notesBase: 'باتشولي + عنبر',
      price50: 1080,
      price100: 1590,
      tint: '#4A1F16',
      rating: 4.8,
      reviewsCount: 87,
    },
    {
      productId: 'athar-5',
      index: '05',
      nameAr: 'بحر وحمضيات',
      nameEn: 'CITRUS',
      tag: 'EXTRAIT DE PARFUM',
      longevityHours: 10,
      longevityPct: 72,
      sillagePct: 65,
      sillageLabel: 'خفيف',
      notesTop: 'برغموت + ليمون صقلي',
      notesHeart: 'نسيم بحري',
      notesBase: 'مسك أبيض + خشب الأرز',
      price50: 890,
      price100: 1290,
      tint: '#123B3A',
      rating: 4.7,
      reviewsCount: 74,
    },
  ],
  discoveryBox: {
    id: 'athar-discovery-box',
    name: 'بوكس الاكتشاف 5×3مل',
    price: 290,
    category: 'عينات',
    description: 'بوكس اكتشاف — 5 عينات 3مل من عطور أثر الخمسة، جرّب قبل ما تشتري الزجاجة الكاملة.',
    imageUrl: U('photo-1608571423902-eed4a5ad8108'),
    rating: 4.9,
    reviewsCount: 320,
  },
  bundleSave: 450,
  cartBundleSave: 300,
  freeShipThreshold: 1500,
  rewardTiers: [{ label: 'شحن مجاني' }, { label: 'عينة فاخرة مجاناً' }],
};

// ---------------------------------------------------------------------------
// Diya — Side Rail + Dual-Track Split (architectural lighting)
//
// One fixture per featured product (products diya-1..8, in the spec's
// order: 01 مدار، 02 هالة، 03 شكون، 04 نور، 05 قمر، 06 صناعي،
// 07 مقوس، 08 كريستال). Hala is the default active fixture (02 / 08).
// Kelvin is a variant, not a price change: 2700K warm ↔ 4000K daylight.
// Only Hala + Qamar specs are fully spec'd; the other rows are
// analogous derivations from their product features.
// ---------------------------------------------------------------------------

export interface DiyaFixture {
  productId: string;
  /** '01 / 08' .. '08 / 08'. */
  index: string;
  nameAr: string;
  nameEn: string;
  category: string;
  diameter: string;
  drop: string;
  watts: string;
  cri: string;
  kelvin: [number, number];
  /** 5-row hairline specs table (label / value). */
  specs: { label: string; value: string }[];
  /** 3 guarantee pills. */
  guarantees: string[];
}

export interface DiyaConfig {
  fixtures: DiyaFixture[];
  /** 2-piece COD bundle saving (4,580 for 2 × Qamar). */
  bundleSave: number;
  /** Automatic 2+ piece cart discount. */
  cartBundleSave: number;
  freeShipThreshold: number;
}

const DIYA_GUARANTEES = ['لمبة LED مرفقة', 'تغليف ضد الكسر', 'ضمان 3 سنوات'];

export const DIYA_CONFIG: DiyaConfig = {
  fixtures: [
    {
      productId: 'diya-2',
      index: '01 / 08',
      nameAr: 'نجفة مدار الخطية',
      nameEn: 'MADAR',
      category: 'النجف المعلق',
      diameter: 'طول 120 سم',
      drop: 'سلك قابل للتعديل',
      watts: 'LED خطي',
      cri: 'CRI 95+',
      kelvin: [2700, 4000],
      specs: [
        { label: 'الطول الكلي', value: '120 سم' },
        { label: 'العرض', value: '8 سم' },
        { label: 'الخامات', value: 'نحاس مصقول + ألومنيوم' },
        { label: 'درجة الإضاءة', value: '2700K دافئ / 4000K نهاري (CRI 95+)' },
        { label: 'الضمان والتغليف', value: '3 سنوات استبدال + فوم مؤمّن ضد الكسر' },
      ],
      guarantees: DIYA_GUARANTEES,
    },
    {
      productId: 'diya-1',
      index: '02 / 08',
      nameAr: 'نجفة هالة المعلقة',
      nameEn: 'HALA',
      category: 'النجف المعلق',
      diameter: 'Ø 60 سم',
      drop: '120 سم قابل للتعديل',
      watts: '36W LED',
      cri: 'CRI 95+',
      kelvin: [2700, 4000],
      specs: [
        { label: 'قطر الحلقة', value: 'Ø 60 سم' },
        { label: 'الارتفاع', value: '120 سم قابل للتعديل' },
        { label: 'الخامات', value: 'نحاس مصقول يدوياً' },
        { label: 'درجة الإضاءة', value: '2700K دافئ / 4000K نهاري (CRI 95+)' },
        { label: 'الضمان والتغليف', value: '3 سنوات استبدال + فوم مؤمّن ضد الكسر' },
      ],
      guarantees: DIYA_GUARANTEES,
    },
    {
      productId: 'diya-3',
      index: '03 / 08',
      nameAr: 'مصباح شكون الجداري',
      nameEn: 'SHUKUN',
      category: 'أباليك الحائط',
      diameter: 'عرض 12 سم',
      drop: 'ارتفاع 90 سم',
      watts: '18W LED',
      cri: 'CRI 95+',
      kelvin: [2700, 4000],
      specs: [
        { label: 'الارتفاع الكلي', value: '90 سم' },
        { label: 'العرض', value: '12 سم' },
        { label: 'الخامات', value: 'نحاس مصقول + زجاج أوبال' },
        { label: 'درجة الإضاءة', value: '2700K دافئ / 4000K نهاري (CRI 95+)' },
        { label: 'الضمان والتغليف', value: '3 سنوات استبدال + فوم مؤمّن ضد الكسر' },
      ],
      guarantees: DIYA_GUARANTEES,
    },
    {
      productId: 'diya-4',
      index: '04 / 08',
      nameAr: 'أبليك نور',
      nameEn: 'NOUR',
      category: 'الأباجورات',
      diameter: 'قطر القاعدة 18 سم',
      drop: 'ارتفاع 45 سم',
      watts: '12W LED',
      cri: 'CRI 95+',
      kelvin: [2700, 4000],
      specs: [
        { label: 'الارتفاع الكلي', value: '45 سم' },
        { label: 'قطر القاعدة', value: '18 سم' },
        { label: 'الخامات', value: 'رخام طبيعي + غطاء قماش' },
        { label: 'درجة الإضاءة', value: '2700K دافئ / 4000K نهاري (CRI 95+)' },
        { label: 'الضمان والتغليف', value: '3 سنوات استبدال + فوم مؤمّن ضد الكسر' },
      ],
      guarantees: DIYA_GUARANTEES,
    },
    {
      productId: 'diya-5',
      index: '05 / 08',
      nameAr: 'أباجورة قمر الرخامية',
      nameEn: 'QAMAR',
      category: 'الأباجورات',
      diameter: 'Ø 22 سم',
      drop: 'ارتفاع 32 سم',
      watts: '12W LED',
      cri: 'CRI 95+',
      kelvin: [2700, 4000],
      specs: [
        { label: 'الارتفاع الكلي', value: '32 سم' },
        { label: 'قطر الكرة الزجاجية', value: '22 سم' },
        { label: 'الخامات', value: 'رخام ترافرتين طبيعي + زجاج أوبال مطفي' },
        { label: 'درجة الإضاءة', value: '2700K دافئ / 4000K نهاري (CRI 95+)' },
        { label: 'الضمان والتغليف', value: '3 سنوات استبدال + فوم مؤمّن ضد الكسر' },
      ],
      guarantees: DIYA_GUARANTEES,
    },
    {
      productId: 'diya-6',
      index: '06 / 08',
      nameAr: 'مصباح معلق صناعي رمادي',
      nameEn: 'INDUSTRIAL',
      category: 'النجف المعلق',
      diameter: 'Ø 34 سم',
      drop: 'سلك قابل للتعديل',
      watts: '15W LED',
      cri: 'CRI 95+',
      kelvin: [2700, 4000],
      specs: [
        { label: 'قطر الغطاء', value: 'Ø 34 سم' },
        { label: 'الارتفاع', value: 'سلك قابل للتعديل' },
        { label: 'الخامات', value: 'معدن مطلي + لمبة ظاهرة' },
        { label: 'درجة الإضاءة', value: '2700K دافئ / 4000K نهاري (CRI 95+)' },
        { label: 'الضمان والتغليف', value: '3 سنوات استبدال + فوم مؤمّن ضد الكسر' },
      ],
      guarantees: DIYA_GUARANTEES,
    },
    {
      productId: 'diya-7',
      index: '07 / 08',
      nameAr: 'مصباح أرضي مقوس',
      nameEn: 'ARC',
      category: 'الأباجورات',
      diameter: 'قوس 180 سم',
      drop: 'ارتفاع 195 سم',
      watts: '18W LED',
      cri: 'CRI 95+',
      kelvin: [2700, 4000],
      specs: [
        { label: 'الارتفاع الكلي', value: '195 سم' },
        { label: 'امتداد القوس', value: '180 سم' },
        { label: 'الخامات', value: 'معدن + قاعدة رخام' },
        { label: 'درجة الإضاءة', value: '2700K دافئ / 4000K نهاري (CRI 95+)' },
        { label: 'الضمان والتغليف', value: '3 سنوات استبدال + فوم مؤمّن ضد الكسر' },
      ],
      guarantees: DIYA_GUARANTEES,
    },
    {
      productId: 'diya-8',
      index: '08 / 08',
      nameAr: 'ثريا كريستال للمطبخ',
      nameEn: 'CRYSTAL',
      category: 'النجف المعلق',
      diameter: 'Ø 45 سم',
      drop: 'سلك قابل للتعديل',
      watts: '24W LED',
      cri: 'CRI 95+',
      kelvin: [2700, 4000],
      specs: [
        { label: 'القطر الكلي', value: 'Ø 45 سم' },
        { label: 'الارتفاع', value: 'سلك قابل للتعديل' },
        { label: 'الخامات', value: 'كريستال + نحاس' },
        { label: 'درجة الإضاءة', value: '2700K دافئ / 4000K نهاري (CRI 95+)' },
        { label: 'الضمان والتغليف', value: '3 سنوات استبدال + فوم مؤمّن ضد الكسر' },
      ],
      guarantees: DIYA_GUARANTEES,
    },
  ],
  bundleSave: 400,
  cartBundleSave: 400,
  freeShipThreshold: 2000,
};

// ---------------------------------------------------------------------------
// Madar — Horizontal Gallery Track + Floating Bottom Dock (eyewear)
//
// One frame per gallery card (products madar-1..8, in order). Face
// shapes + width fit drive the Face-Fit matcher; the per-frame shape
// assignments are derived (the spec sheet does not assign shapes per
// frame). Bundle: 2 frames, second 35% off the hero frame = save 595
// (1,690 + 1,690×0.65 = 2,785 exactly) — the cart rule and the COD
// qty option use the same flat 595 so cart and COD agree exactly.
// The 12 pool top-up watches (niche 'watches') render as extra
// gallery cards after the manifesto card.
// ---------------------------------------------------------------------------

export type MadarFaceShape = 'round' | 'square' | 'oval';
export type MadarWidthFit = 'narrow' | 'medium' | 'wide';

export interface MadarFrame {
  productId: string;
  /** '01' .. '08' (track order). */
  index: string;
  nameAr: string;
  nameEn: string;
  category: 'فوتوكروميك' | 'طبية' | 'شمسية';
  /** e.g. '13g تيتانيوم'. */
  weight: string;
  /** e.g. '52□18-145'. */
  size: string;
  material: string;
  lensTypes: string[];
  faceShapes: MadarFaceShape[];
  widthFit: MadarWidthFit;
}

export interface MadarConfig {
  frames: MadarFrame[];
  /** 1-click upsell in the cart drawer (added as its own cart line). */
  careKit: CustomProduct;
  /** 2-frame bundle saving (flat 595 = 35% off the second frame). */
  bundleSave: number;
  /** Free-shipping cart threshold. */
  freeShipThreshold: number;
  /** Gallery rating strip. */
  rating: number;
  reviewsCount: number;
}

export const MADAR_CONFIG: MadarConfig = {
  frames: [
    {
      productId: 'madar-1',
      index: '01',
      nameAr: 'مدار أرك',
      nameEn: 'ARC',
      category: 'فوتوكروميك',
      weight: '13g تيتانيوم',
      size: '52□18-145',
      material: 'تيتانيوم',
      lensTypes: ['فوتوكروميك شمس', 'بلو لايت للشاشات', 'عدسات طبية بمقاسك'],
      faceShapes: ['oval', 'square'],
      widthFit: 'medium',
    },
    {
      productId: 'madar-2',
      index: '02',
      nameAr: 'مدار كلاود',
      nameEn: 'CLD',
      category: 'طبية',
      weight: 'TR90 خفيف',
      size: '50□19-140',
      material: 'TR90',
      lensTypes: ['عدسات طبية بمقاسك', 'بلو لايت للشاشات'],
      faceShapes: ['round', 'oval'],
      widthFit: 'narrow',
    },
    {
      productId: 'madar-3',
      index: '03',
      nameAr: 'مدار نيو',
      nameEn: 'NEO',
      category: 'شمسية',
      weight: 'معدن خفيف',
      size: '58□14-145',
      material: 'معدن',
      lensTypes: ['شمسية UV400', 'فوتوكروميك شمس'],
      faceShapes: ['square', 'oval'],
      widthFit: 'wide',
    },
    {
      productId: 'madar-4',
      index: '04',
      nameAr: 'مدار سولو',
      nameEn: 'SOLO',
      category: 'شمسية',
      weight: 'أسيتات خفيف',
      size: '54□17-142',
      material: 'أسيتات',
      lensTypes: ['شمسية UV400'],
      faceShapes: ['oval'],
      widthFit: 'medium',
    },
    {
      productId: 'madar-5',
      index: '05',
      nameAr: 'مدار لونا',
      nameEn: 'LUNA',
      category: 'شمسية',
      weight: 'معدن ذهبي',
      size: '56□16-143',
      material: 'معدن',
      lensTypes: ['شمسية UV400'],
      faceShapes: ['round'],
      widthFit: 'narrow',
    },
    {
      productId: 'madar-6',
      index: '06',
      nameAr: 'مدار فيوجن',
      nameEn: 'FUSION',
      category: 'فوتوكروميك',
      weight: 'TR90 خفيف',
      size: '53□18-141',
      material: 'TR90',
      lensTypes: ['فوتوكروميك شمس', 'بلو لايت للشاشات'],
      faceShapes: ['square'],
      widthFit: 'medium',
    },
    {
      productId: 'madar-7',
      index: '07',
      nameAr: 'مدار أوربت',
      nameEn: 'ORBIT',
      category: 'طبية',
      weight: 'أسيتات خفيف',
      size: '49□20-140',
      material: 'أسيتات',
      lensTypes: ['عدسات طبية بمقاسك'],
      faceShapes: ['round', 'oval'],
      widthFit: 'narrow',
    },
    {
      productId: 'madar-8',
      index: '08',
      nameAr: 'مدار زيرو',
      nameEn: 'ZERO',
      category: 'فوتوكروميك',
      weight: 'تيتانيوم 11g',
      size: '51□19-144',
      material: 'تيتانيوم',
      lensTypes: ['فوتوكروميك شمس', 'عدسات طبية بمقاسك'],
      faceShapes: ['oval', 'square'],
      widthFit: 'wide',
    },
  ],
  careKit: {
    id: 'madar-care-kit',
    name: 'طقم العناية + جراب صلب',
    price: 180,
    category: 'إكسسوارات',
    description: 'طقم عناية كامل — منظف عدسات + قماش مايكروفايبر + جراب صلب يحمي نظارتك.',
    imageUrl: U('photo-1498049794561-7780e7231661'),
    rating: 4.8,
  },
  bundleSave: 595,
  freeShipThreshold: 2000,
  rating: 4.9,
  reviewsCount: 840,
};

// ---------------------------------------------------------------------------
// Nawah — Interactive Archive Index / Live Engineering Table
// (desk hardware)
//
// One SKU per archive row (products nawah-1..12, NW-01..NW-12).
// Stock lives here (CustomProduct has no stock field); NW-10 stock 02
// demonstrates the amber "باقي 2" state. The bundle is a FIXED COMBO
// (keyboard + coiled cable), NOT a qty-2 deal: keyboard 3,450 + cable
// 490 = 3,940 − 150 = 3,790. The COD bundle must be built as a 2-line
// order (keyboard + cable) with totalOverride 3,790 — never model it
// as a qty-2 option. The cart-level rule is the existing 'fixedCombo'
// kind (groupA 'كيبورد', groupB 'كابل', save 150).
// ---------------------------------------------------------------------------

export interface NawahSku {
  productId: string;
  /** 'NW-01' .. 'NW-12'. */
  sku: string;
  stock: number;
  material: string;
  /** One-line spec shown in the table's material column. */
  specLine: string;
  /** Mono telemetry badges in the expanded row. */
  badges: string[];
  /** Switch-type pills (keyboard rows only). */
  switchTypes?: string[];
  /** Colour pills (keyboard rows only). */
  colors?: string[];
}

export interface NawahConfig {
  skus: NawahSku[];
  /** Keyboard + coiled-cable bundle saving. */
  bundleSave: number;
  /** Keyboard + coiled-cable bundle price. */
  bundlePrice: number;
  freeShipThreshold: number;
  warrantyMonths: number;
}

export const NAWAH_CONFIG: NawahConfig = {
  skus: [
    {
      productId: 'nawah-1',
      sku: 'NW-01',
      stock: 9,
      material: 'ألمنيوم CNC',
      specLine: '32-bit Hi-Res • ألمنيوم CNC',
      badges: ['ألمنيوم CNC', 'DAC مدمج', 'ضمان سنتين'],
    },
    {
      productId: 'nawah-2',
      sku: 'NW-02',
      stock: 4,
      material: 'ألمنيوم 6063',
      specLine: 'ألمنيوم 6063 • سويتش خطّي هادئ • لاسلكي',
      badges: ['1,450g CNC', 'بطارية 4000mAh', 'ضمان سنتين'],
      switchTypes: ['خطّي هادئ Linear', 'تكتايل Tactile'],
      colors: ['فضي أنودايز', 'جرافيت مطفي'],
    },
    {
      productId: 'nawah-3',
      sku: 'NW-03',
      stock: 12,
      material: 'GaN',
      specLine: 'GaN 140W • 4 منافذ USB-C',
      badges: ['GaN 140W', '4 منافذ USB-C', 'ضمان سنتين'],
    },
    {
      productId: 'nawah-4',
      sku: 'NW-04',
      stock: 6,
      material: 'ألمنيوم 4mm',
      specLine: 'ألمنيوم 4mm • زاوية قابلة للتعديل',
      badges: ['ألمنيوم 4mm', 'تهوية مفتوحة', 'ضمان سنتين'],
    },
    {
      productId: 'nawah-5',
      sku: 'NW-05',
      stock: 8,
      material: 'معدن + زجاج',
      specLine: 'CRI 97 • ديمر لاسلكي',
      badges: ['CRI 97', 'ديمر لاسلكي', 'ضمان سنتين'],
    },
    {
      productId: 'nawah-6',
      sku: 'NW-06',
      stock: 15,
      material: 'صوف + جلد طبيعي',
      specLine: '90×40 سم • مانع للانزلاق',
      badges: ['90×40 سم', 'مانع للانزلاق', 'ضمان سنتين'],
    },
    {
      productId: 'nawah-7',
      sku: 'NW-07',
      stock: 22,
      material: 'نايلون مجدول',
      specLine: '100W • موصل Aviator معدني',
      badges: ['100W', 'موصل Aviator', 'ضمان سنتين'],
    },
    {
      productId: 'nawah-8',
      sku: 'NW-08',
      stock: 11,
      material: 'بلاستيك + قماش',
      specLine: 'صوت محيطي • عزل ضوضاء',
      badges: ['صوت محيطي', 'عزل ضوضاء', 'ضمان سنتين'],
    },
    {
      productId: 'nawah-9',
      sku: 'NW-09',
      stock: 7,
      material: 'معدن',
      specLine: 'صوت نقي • توصيل USB-C',
      badges: ['صوت نقي', 'USB-C', 'ضمان سنتين'],
    },
    {
      productId: 'nawah-10',
      sku: 'NW-10',
      stock: 2,
      material: 'بلاستيك ABS',
      specLine: 'لاسلكي • حساس عالي الدقة',
      badges: ['لاسلكي', 'بطارية طويلة', 'ضمان سنتين'],
    },
    {
      productId: 'nawah-11',
      sku: 'NW-11',
      stock: 5,
      material: 'خشب طبيعي',
      specLine: 'خشب طبيعي • رفوف مفتوحة',
      badges: ['خشب طبيعي', 'تركيب سهل', 'ضمان سنتين'],
    },
    {
      productId: 'nawah-12',
      sku: 'NW-12',
      stock: 18,
      material: 'بلاستيك + سيليكون',
      specLine: 'بلوتوث • بطارية يوم كامل',
      badges: ['بلوتوث', 'علبة شحن', 'ضمان سنتين'],
    },
  ],
  bundleSave: 150,
  bundlePrice: 3790,
  freeShipThreshold: 2000,
  warrantyMonths: 24,
};

// ---------------------------------------------------------------------------
// Port — Studio OS Windowed Store (gaming / PC hardware)
//
// One SKU per explorer tree leaf (products port-1..8). The Pro bundle
// is a FIXED COMBO (mouse Z1 + glass mousepad), NOT a qty-2 deal:
// Z1 2,890 + pad 1,050 = 3,940 − 450 = 3,490. The COD bundle must be
// built as a 2-line order (Z1 + pad) with totalOverride 3,490. The
// cart-level rule is the existing 'fixedCombo' kind (groupA 'Z1',
// groupB 'ماوس باد', save 450). The pad's standalone price is 1,050
// — see the products block in studioData.ts for why it is not 600.
// ---------------------------------------------------------------------------

export interface PortColorway {
  name: string;
  hex: string;
}

export interface PortSku {
  productId: string;
  /** 'PORT-Z1' .. 'PORT-PRO'. */
  sku: string;
  nameAr: string;
  nameEn: string;
  category: string;
  weight: string;
  polling: string;
  sensor: string;
  battery: string;
  oldPrice?: number;
  colorways?: PortColorway[];
  rating: number;
  reviewsCount: number;
}

export interface PortConfig {
  skus: PortSku[];
  /** 1-click upsell in cart.app (added as its own cart line). */
  gripTape: CustomProduct;
  /** Pro bundle saving (Z1 + glass pad). */
  bundleSave: number;
  /** Pro bundle price. */
  bundlePrice: number;
  freeShipThreshold: number;
  warrantyYears: number;
}

/**
 * Rashfa — Boutique Dispenser & Live Box Tray config.
 *
 * BOX FREE-ITEM RULE (read before touching): the free item is the one in
 * the BONUS slot — the last item added (slot 4 in box4, slots 5–6 in
 * box6). The task text also says "the lowest-priced packed item(s) 0",
 * but that CONTRADICTS its own worked example: matcha 320 + ethiopia
 * 280 + choco 240 = 840 with the pistachio snack (270) FREE — while
 * the cheapest packed item is the 240 chocolate. The worked example
 * (840, repeated 3×: total, COD total, CTA total) wins: bonus-slot
 * free, NOT cheapest-free. A cheapest-free rule would charge 870,
 * not 840. Do NOT "fix" this.
 *
 * PREPAID DISCOUNT: COD is the default; InstaPay / Vodafone Cash pay
 * 5% less (840 → 798, save 42). The discount applies to the box
 * total INCLUDING the whisk upsell when prepaid is active. The
 * platform's real Vodafone Cash number (01090678070) is used for the
 * copy-handle strip — never a placeholder.
 */
export interface RashfaTastingNote {
  productId: string;
  nameAr: string;
  nameEn: string;
  category: string;
  origin: string;
  grade: string;
  weight: string;
  tip: string;
}
export interface RashfaBoxRule {
  size: number;
  freeShipAt: number;
  freeCount: number;
  headline: string;
}
export interface RashfaConfig {
  items: RashfaTastingNote[];
  box4: RashfaBoxRule;
  box6: RashfaBoxRule;
  preseed: string[];
  whiskUpsell: CustomProduct;
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const RASHFA_CONFIG: RashfaConfig = {
  // Tasting notes are derived from the product names (origin / grade /
  // weight / tip are sensible values for the category, not spec'd).
  items: [
    {
      productId: 'rashfa-1',
      nameAr: 'ماتشا ياباني أصلي',
      nameEn: 'Matcha',
      category: 'ماتشا ياباني',
      origin: 'أوجي، اليابان',
      grade: 'احتفالي Ceremonial',
      weight: '100جم',
      tip: 'اخفق بالمضرب الخيزران بحركة W سريعة',
    },
    {
      productId: 'rashfa-2',
      nameAr: 'ماتشا مانجو استوائي',
      nameEn: 'Mango Matcha',
      category: 'ماتشا ياباني',
      origin: 'اليابان',
      grade: 'ماتشا + مانجو مجفف',
      weight: '100جم',
      tip: 'يُحضّر بارداً مع حليب جوز الهند',
    },
    {
      productId: 'rashfa-3',
      nameAr: 'قهوة إثيوبي مختصة',
      nameEn: 'Ethiopia',
      category: 'قهوة مختصة',
      origin: 'إثيوبيا — يرجاشيف',
      grade: 'تحميص متوسط',
      weight: '500جم',
      tip: 'اطحن قبل التحضير مباشرة لنكهة أزهار',
    },
    {
      productId: 'rashfa-4',
      nameAr: 'شوكولاتة داكنة بالملح',
      nameEn: 'Dark Chocolate',
      category: 'سناكس',
      origin: 'بلجيكا',
      grade: '70% كاكاو',
      weight: '200جم',
      tip: 'قدّمها مع الإسبريسو',
    },
    {
      productId: 'rashfa-5',
      nameAr: 'سناك فستق وإسبريسو',
      nameEn: 'Pistachio Espresso',
      category: 'سناكس',
      origin: 'فستق + إسبريسو',
      grade: 'سناك مقرمش',
      weight: '150جم',
      tip: 'رفيق القهوة المثالي',
    },
  ],
  box4: {
    size: 4,
    freeShipAt: 2,
    freeCount: 1,
    headline: 'القطعة الـ 4 مجاناً!',
  },
  box6: {
    size: 6,
    freeShipAt: 2,
    freeCount: 2,
    headline: 'القطعة الـ 5 و الـ 6 مجاناً!',
  },
  // Demo pre-seed: matcha + ethiopia + choco (320 + 280 + 240 = 840)
  // so first-time buyers immediately see the bonus slot waiting.
  preseed: ['rashfa-1', 'rashfa-3', 'rashfa-4'],
  whiskUpsell: {
    id: 'rashfa-whisk',
    name: 'مضرب ماتشا خيزران أصلي',
    price: 180,
    category: 'سناكس',
    description: 'مضرب ماتشا خيزران أصلي — يخفق الماتشا بقوام كريمي ناعم.',
    // VERIFIED 2026-12-10: HEAD 200 + viewed — bamboo chasen upright, white bg, no people, no brand.
    imageUrl: U('photo-1592387143221-f69ae3450ee6'),
    rating: 4.8,
    reviewsCount: 96,
  },
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

export const PORT_CONFIG: PortConfig = {
  skus: [
    {
      productId: 'port-1',
      sku: 'PORT-Z1',
      nameAr: 'ماوس بورت زيرو Z1 — برو',
      nameEn: 'ZERO Z1',
      category: 'ماوسات جيمينج',
      weight: '49g',
      polling: '8000Hz',
      sensor: 'PAW3950',
      battery: '90 ساعة',
      oldPrice: 3400,
      colorways: [
        { name: 'أسود فحمي', hex: '#1A1A1A' },
        { name: 'أبيض ثلجي', hex: '#F5F5F5' },
        { name: 'رمادي شفاف', hex: '#8A8F98' },
      ],
      rating: 4.9,
      reviewsCount: 312,
    },
    {
      productId: 'port-2',
      sku: 'PORT-X2',
      nameAr: 'ماوس بورت X2 لاسلكي',
      nameEn: 'X2',
      category: 'ماوسات جيمينج',
      weight: '58g',
      polling: '4000Hz',
      sensor: 'PAW3395',
      battery: '70 ساعة',
      colorways: [
        { name: 'أسود فحمي', hex: '#1A1A1A' },
        { name: 'أبيض ثلجي', hex: '#F5F5F5' },
      ],
      rating: 4.8,
      reviewsCount: 187,
    },
    {
      productId: 'port-3',
      sku: 'PORT-PRO',
      nameAr: 'كيبورد بورت PRO ميكانيكي',
      nameEn: 'PRO',
      category: 'كيبوردات وسماعات',
      weight: '980g',
      polling: '8000Hz',
      sensor: 'Rapid Trigger',
      battery: 'سلكي',
      rating: 4.9,
      reviewsCount: 156,
    },
    {
      productId: 'port-4',
      sku: 'PORT-HD1',
      nameAr: 'سماعة بورت استوديو',
      nameEn: 'HD1',
      category: 'كيبوردات وسماعات',
      weight: '320g',
      polling: '—',
      sensor: 'صوت محيطي',
      battery: 'سلكي',
      rating: 4.8,
      reviewsCount: 134,
    },
    {
      productId: 'port-5',
      sku: 'PORT-GLIDE',
      nameAr: 'ماوس باد بورت جلاس X-Glide',
      nameEn: 'X-GLIDE',
      category: 'ماوس باد جلاس',
      weight: '1,100g',
      polling: '—',
      sensor: 'زجاج مقوى',
      battery: '—',
      rating: 4.7,
      reviewsCount: 89,
    },
    {
      productId: 'port-6',
      sku: 'PORT-TKL',
      nameAr: 'كيبورد بورت TKL',
      nameEn: 'TKL',
      category: 'كيبوردات وسماعات',
      weight: '850g',
      polling: '8000Hz',
      sensor: 'تكتايل',
      battery: 'سلكي',
      rating: 4.8,
      reviewsCount: 98,
    },
    {
      productId: 'port-7',
      sku: 'PORT-HD2',
      nameAr: 'سماعة بورت لاسلكية',
      nameEn: 'HD2',
      category: 'كيبوردات وسماعات',
      weight: '280g',
      polling: '—',
      sensor: 'بلوتوث',
      battery: '40 ساعة',
      rating: 4.7,
      reviewsCount: 145,
    },
    {
      productId: 'port-8',
      sku: 'PORT-SETUP',
      nameAr: 'باقة سيت-أب بورت الكاملة',
      nameEn: 'SETUP',
      category: 'باقات السيت-أب',
      weight: '—',
      polling: '—',
      sensor: 'ماوس Z1 + كيبورد PRO + ماوس باد',
      battery: '—',
      rating: 4.9,
      reviewsCount: 67,
    },
  ],
  gripTape: {
    id: 'port-grip-tape',
    name: 'جريب تيب مضاد للتعرق',
    price: 190,
    category: 'إكسسوارات',
    description: 'جريب تيب مضاد للتعرق — ثبات كامل للماوس في أطول الجلسات.',
    imageUrl: U('photo-1498049794561-7780e7231661'),
    rating: 4.8,
  },
  bundleSave: 450,
  bundlePrice: 3490,
  freeShipThreshold: 2000,
  warrantyYears: 2,
};

// ---------------------------------------------------------------------------
// Meter — Light Studio OS Windowed Store (streetwear)
//
// The LIGHT variant of the Port OS paradigm: same window-manager
// architecture (see storefront/StudioOSShell.tsx, shared by Port and
// Meter), light aluminum/cobalt/volt palette. One SKU per folders.dir
// leaf (products meter-1..6).
//
// BUNDLE MATH (read before touching): hoodie 1,190 + cargo 700 =
// 1,890 — exactly the bundle pay-total the spec states (3×). The
// "save 250" is real vs. the separate LIST prices: the cargo's list
// price is 950 (originalPrice), so list total = 1,190 + 950 = 2,140
// − 250 = 1,890. The COD bundle is a 2-line order (hoodie + cargo)
// with totalOverride 1,890. There is deliberately NO 'bundle' rule
// in the Meter map entry: a fixedCombo −250 on catalog prices would
// charge 1,640 and undercharge by 250. The component shows the
// "خصم الطقم -250" tag computed vs. the 2,140 list total.
//
// SIZE TABLE: the spec sheet gives M and L the SAME measurements
// (chest 64 / length 73 / shoulder 64) — kept as spec'd, not "fixed".
// The calculator uses weight bands (S 55–64 / M 65–73 / L 74–82 /
// XL 83–92, the Mada bands); the spec example 182cm • 74kg → L fits.
//
// SOCKS UPSELL PHOTO (fixed 2026-12-10, Batch 14 photo fix): the
// recalled id showed women's heeled boots — swapped for a HEAD-200 +
// viewed flat-lay of dark green ribbed crew socks, no person, no
// brand. (The Batch 13 candidate photo-1586350977771-b3b0abd50c82 was
// rejected because it showed a woman's legs — hard-rule violation.)
// ---------------------------------------------------------------------------

export interface MeterSizeRow {
  size: string;
  /** A — chest width (cm). */
  chest: number;
  /** B — length (cm). */
  length: number;
  /** C — shoulder (cm). */
  shoulder: number;
}

export interface MeterSku {
  productId: string;
  /** 'MTR-H01' .. 'MTR-P06'. */
  sku: string;
  nameAr: string;
  nameEn: string;
  category: string;
  /** e.g. '420 GSM'. */
  gsm?: string;
  sizes?: string[];
  rating: number;
  reviewsCount: number;
  /** On-model reference for the preview pill. */
  modelRef?: { heightCm: number; wearsSize: string };
}

export interface MeterConfig {
  skus: MeterSku[];
  sizeTable: MeterSizeRow[];
  /** 1-click upsell in cart.app (added as its own cart line). */
  socksUpsell: CustomProduct;
  /** Bundle saving vs. separate list prices (2,140 − 250 = 1,890). */
  bundleSave: number;
  /** Hoodie + cargo bundle pay-total. */
  bundlePrice: number;
  freeShipThreshold: number;
  dropLabel: string;
  shippingHours: number;
}

/**
 * Meter size recommendation from height (cm) + weight (kg). Weight
 * picks the band (the Mada bands); the spec example 182cm • 74kg
 * lands on L. Height only nudges a borderline weight up one size
 * when the shopper is very tall for that band.
 */
export function recommendMeterSize(heightCm: number, weightKg: number): string {
  let size = 'S';
  if (weightKg <= 64) size = 'S';
  else if (weightKg <= 73) size = 'M';
  else if (weightKg <= 82) size = 'L';
  else size = 'XL';
  if (heightCm >= 188 && weightKg >= 70 && size === 'M') size = 'L';
  if (heightCm >= 192 && weightKg >= 78 && size === 'L') size = 'XL';
  return size;
}

export const METER_CONFIG: MeterConfig = {
  skus: [
    {
      productId: 'meter-1',
      sku: 'MTR-H01',
      nameAr: 'هودي مِتر أوفرسايز — فحمي',
      nameEn: 'H01',
      category: 'هوديز',
      gsm: '420 GSM',
      sizes: ['S', 'M', 'L', 'XL'],
      rating: 4.9,
      reviewsCount: 240,
      modelRef: { heightCm: 182, wearsSize: 'L' },
    },
    {
      productId: 'meter-2',
      sku: 'MTR-C02',
      nameAr: 'كارجو باجي — أسود',
      nameEn: 'C02',
      category: 'بناطيل',
      sizes: ['32'],
      rating: 4.8,
      reviewsCount: 156,
    },
    {
      productId: 'meter-3',
      sku: 'MTR-T03',
      nameAr: 'تيشيرت بوكسي',
      nameEn: 'T03',
      category: 'تيشيرتات',
      sizes: ['S', 'M', 'L', 'XL'],
      rating: 4.8,
      reviewsCount: 189,
    },
    {
      productId: 'meter-4',
      sku: 'MTR-J04',
      nameAr: 'جاكيت ستريت كاجوال',
      nameEn: 'J04',
      category: 'جواكت ستريت',
      sizes: ['S', 'M', 'L', 'XL'],
      rating: 4.7,
      reviewsCount: 92,
    },
    {
      productId: 'meter-5',
      sku: 'MTR-H05',
      nameAr: 'هودي مِتر أوفرسايز — رمادي',
      nameEn: 'H05',
      category: 'هوديز',
      gsm: '420 GSM',
      sizes: ['S', 'M', 'L', 'XL'],
      rating: 4.8,
      reviewsCount: 117,
      modelRef: { heightCm: 182, wearsSize: 'L' },
    },
    {
      productId: 'meter-6',
      sku: 'MTR-P06',
      nameAr: 'بنطلون جوجر واسع',
      nameEn: 'P06',
      category: 'بناطيل',
      sizes: ['S', 'M', 'L', 'XL'],
      rating: 4.7,
      reviewsCount: 83,
    },
  ],
  sizeTable: [
    { size: 'S', chest: 58, length: 67, shoulder: 60 },
    { size: 'M', chest: 64, length: 73, shoulder: 64 },
    { size: 'L', chest: 64, length: 73, shoulder: 64 },
    { size: 'XL', chest: 67, length: 76, shoulder: 66 },
  ],
  socksUpsell: {
    id: 'meter-socks',
    name: 'شراب ستريت وير مضلع',
    price: 140,
    category: 'إكسسوارات',
    description: 'شراب ستريت وير مضلع — قطن سميك مريح يكمل أي طقم DROP 05.',
    // VERIFIED 2026-12-10: HEAD 200 + viewed — dark green ribbed crew socks flat-lay, no person, no brand.
    imageUrl: U('photo-1640026199235-c24aa417b552'),
    rating: 4.7,
  },
  bundleSave: 250,
  bundlePrice: 1890,
  freeShipThreshold: 2000,
  dropLabel: 'DROP 05',
  shippingHours: 48,
};

// ---------------------------------------------------------------------------
// Safo — Open Spatial Canvas + Interactive Radar Minimap (skincare)
//
// The viewport IS a free-panning, pinch/wheel-zoomable 2D dot-grid
// gallery: a bounded 2400×1500px spatial world with 3 routine
// clusters. The 7 spec products have fixed world positions below
// (x, y in world px); the 13 pool top-up products get DERIVED
// positions from the component (distributed across the clusters —
// they are not in the clusters' productIds). The routine bundle is a
// FIXED 3-PRODUCT COMBO (serum C + cream + gua sha = 1,290 − 210 =
// 1,080): the COD bundle is a 3-line order with totalOverride 1,080,
// never a qty option. There is deliberately NO 'bundle' rule in the
// Safo map entry (no BundleRule kind covers a fixed 3-product
// combo); the component owns the bundle math and shows the −210 tag
// vs. the 1,290 list total.
//
// TOWEL UPSELL PHOTO (fixed 2026-12-10, Batch 14 photo fix): the
// recalled id showed a bathroom interior — swapped for a HEAD-200 +
// viewed stack of folded white cotton towels, no people, no brand.
// ---------------------------------------------------------------------------

export interface SafoNode {
  productId: string;
  /** World x (0..2400). */
  x: number;
  /** World y (0..1500). */
  y: number;
}

export interface SafoCluster {
  /** '01' .. '03'. */
  id: string;
  nameAr: string;
  nameEn: string;
  centerX: number;
  centerY: number;
  productIds: string[];
}

export interface SafoConfig {
  clusters: SafoCluster[];
  nodes: SafoNode[];
  /** 1-click upsell in the cart tab (added as its own cart line). */
  towelUpsell: CustomProduct;
  /** Routine bundle saving (1,290 − 210 = 1,080). */
  bundleSave: number;
  /** Routine bundle pay-total. */
  bundlePrice: number;
  freeShipThreshold: number;
  worldWidth: number;
  worldHeight: number;
}

export const SAFO_CONFIG: SafoConfig = {
  clusters: [
    {
      id: '01',
      nameAr: 'نضارة وإشراقة',
      nameEn: 'RADIANCE',
      centerX: 1150,
      centerY: 450,
      productIds: ['safo-1', 'safo-2', 'safo-3'],
    },
    {
      id: '02',
      nameAr: 'ترطيب وحماية',
      nameEn: 'HYDRATION',
      centerX: 700,
      centerY: 950,
      productIds: ['safo-4', 'safo-5'],
    },
    {
      id: '03',
      nameAr: 'عناية ليلية',
      nameEn: 'NIGHT',
      centerX: 1900,
      centerY: 1050,
      productIds: ['safo-6', 'safo-7'],
    },
  ],
  nodes: [
    { productId: 'safo-1', x: 980, y: 330 },
    { productId: 'safo-2', x: 1300, y: 470 },
    { productId: 'safo-3', x: 1080, y: 620 },
    { productId: 'safo-4', x: 580, y: 880 },
    { productId: 'safo-5', x: 830, y: 1020 },
    { productId: 'safo-6', x: 1800, y: 980 },
    { productId: 'safo-7', x: 2010, y: 1130 },
  ],
  towelUpsell: {
    id: 'safo-towel',
    name: 'فوطة قطن عضوي للوجه',
    price: 150,
    category: 'إكسسوارات',
    description: 'فوطة قطن عضوي للوجه — ناعمة على البشرة الحساسة، رفيق روتينك اليومي.',
    // VERIFIED 2026-12-10: HEAD 200 + viewed — folded white cotton towels stack, no people, no brand.
    imageUrl: U('photo-1724847885015-be191f1a47ef'),
    rating: 4.7,
  },
  bundleSave: 210,
  bundlePrice: 1080,
  freeShipThreshold: 2000,
  worldWidth: 2400,
  worldHeight: 1500,
};

// ---------------------------------------------------------------------------
// Batch 15 (2026-12-10): Nada, Hal, Naseej, Chroma, Ard, Numo, VoltLab.
//
// PAYMENT (read before touching): every spec sheet in this batch carried
// FAKE placeholder payment handles (per-brand handles and a fake
// 0100-number). NONE of them appear anywhere in this
// codebase. Prepaid checkout in all 7 components shows Kareem's REAL
// numbers only — InstaPay 01116610361, Vodafone Cash 01090678070,
// WhatsApp 201090678070 — via the shared prepaidPrice() helper above
// (5% off) + discountNote on the tenant order. Do NOT "restore" a
// per-brand payment handle: Rashfa shipped one
// and it was replaced with the real InstaPay number in the same batch.
//
// PHOTOS: explicit product images live in studioData.ts. The
// photo-research pass (2026-12-10, HEAD 200 + viewed) swapped in
// verified photos where they exist (whey tub, creatine, dumbbells,
// kilim rug, wooden bed, rainbow stacker, chopper, braided cables,
// capsules, silk drapes, travertine fallback table, fabric macros,
// clean after-shots). Photos still marked TEMPORARY in studioData.ts
// have NO verified Unsplash match (gua sha, spin brush, steamer,
// pre-workout tub, L-carnitine, jump rope, foam roller, RGB stand,
// iso-zero, abaya/kaftan garment shots, cleanser) — they need Pexels,
// product renders or the client's own photos before push.
// ---------------------------------------------------------------------------

export interface NadaGoal {
  id: string;
  labelAr: string;
  /** Step-02 hero serum for this goal. */
  serumId: string;
}

export interface NadaConfig {
  skinTypes: { id: string; labelAr: string }[];
  goals: NadaGoal[];
  cleanserId: string;
  morningCreamId: string;
  eveningCreamId: string;
  guaShaId: string;
  /** Ritual tiers: 3 steps 30% / 2 steps 15% / 1 step 0%. */
  tiers: { steps: number; percent: number }[];
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const NADA_CONFIG: NadaConfig = {
  skinTypes: [
    { id: 'combination', labelAr: 'مختلطة' },
    { id: 'oily', labelAr: 'دهنية' },
    { id: 'dry', labelAr: 'جافة' },
    { id: 'sensitive', labelAr: 'حساسة' },
  ],
  goals: [
    { id: 'glow', labelAr: 'نضارة وتفتيح', serumId: 'nada-2' },
    { id: 'hydration', labelAr: 'ترطيب عميق', serumId: 'nada-4' },
    { id: 'acne', labelAr: 'مقاومة الحبوب', serumId: 'nada-8' },
    { id: 'tone', labelAr: 'توحيد اللون', serumId: 'nada-9' },
  ],
  cleanserId: 'nada-1',
  morningCreamId: 'nada-3',
  eveningCreamId: 'nada-5',
  guaShaId: 'nada-6',
  tiers: [
    { steps: 3, percent: 30 },
    { steps: 2, percent: 15 },
    { steps: 1, percent: 0 },
  ],
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

/**
 * Nada ritual math (verified anchors): morning glow 380 + 540 + 430 =
 * 1,350 → 30% → 945, save 405; prepaid −5% → 898. Tier percent comes
 * from the included-step count; prepaid applies AFTER the tier.
 */
export function nadaRitualTotal(
  listTotal: number,
  stepsIncluded: number,
  prepaid: boolean,
): { total: number; save: number; prepaidTotal: number; percent: number } {
  const percent = stepsIncluded >= 3 ? 30 : stepsIncluded === 2 ? 15 : 0;
  const total = Math.round(listTotal * (1 - percent / 100));
  const prepaidTotal = prepaid ? prepaidPrice(total, 5) : total;
  return { total, save: listTotal - total, prepaidTotal, percent };
}

// ---------------------------------------------------------------------------
// Hal — Live Proof Stage (Before/After Scrub) + Swipeable Proof Card Deck
//
// The scrubber shows ONE scene photo per scenario; the BEFORE layer is
// the same photo with a CSS grime treatment (sepia + low saturation +
// dark vignette) so the drag genuinely wipes dirty → clean of the same
// scene. Scene photos are research-verified clean after-shots (HEAD 200
// + viewed 2026-12-10: hob, bathroom tiles, stainless sink); no dirty
// before-shots exist on Unsplash, so the grime treatment stands in.
// Gadget scenarios are use-case scenes per gadget, not literal lab photos.
// ---------------------------------------------------------------------------

export interface HalScenario {
  id: string;
  labelAr: string;
  testCode: string;
  /** Scene photo (verified pool photo); BEFORE = grime-treated same photo. */
  img: string;
}

export interface HalGadget {
  productId: string;
  tabLabel: string;
  scenarios: HalScenario[];
}

export interface HalConfig {
  gadgets: HalGadget[];
  singlePrice: number;
  duoPrice: number;
  duoSave: number;
  reviews: { name: string; city: string; quote: string; tag: string }[];
  verifiedCount: number;
  rating: number;
  boxItems: string[];
  warrantyBadge: string;
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const HAL_CONFIG: HalConfig = {
  gadgets: [
    {
      productId: 'hal-1',
      tabLabel: 'فرشاة التنظيف 7×1',
      scenarios: [
        { id: 'stove', labelAr: 'دهون البوتاجاز', testCode: 'اختبار 01 • 15 ثانية', img: U('photo-1587197446568-23587beb4fa7') },
        { id: 'bathroom', labelAr: 'سيراميك الحمام', testCode: 'اختبار 02 • 15 ثانية', img: U('photo-1471880504582-cf7e63045303') },
        { id: 'sink', labelAr: 'الحوض والستانلس', testCode: 'اختبار 03 • 15 ثانية', img: U('photo-1609210884848-2d530cfb2a07') },
      ],
    },
    {
      productId: 'hal-2',
      tabLabel: 'بخار الدهون',
      scenarios: [
        { id: 'stove', labelAr: 'دهون البوتاجاز', testCode: 'اختبار 01 • 20 ثانية', img: U('photo-1587197446568-23587beb4fa7') },
        { id: 'bathroom', labelAr: 'سيراميك الحمام', testCode: 'اختبار 02 • 20 ثانية', img: U('photo-1471880504582-cf7e63045303') },
        { id: 'sink', labelAr: 'الحوض والستانلس', testCode: 'اختبار 03 • 20 ثانية', img: U('photo-1609210884848-2d530cfb2a07') },
      ],
    },
    {
      productId: 'hal-3',
      tabLabel: 'قطاعة سريعة',
      scenarios: [
        { id: 'onion', labelAr: 'تقطيع البصل بدون دموع', testCode: 'اختبار 01 • 10 ثوانٍ', img: U('photo-1649011525614-6a97c8f8889e') },
        { id: 'herbs', labelAr: 'فرم الأعشاب', testCode: 'اختبار 02 • 10 ثوانٍ', img: U('photo-1587206668176-9612113e0a96') },
        { id: 'veg', labelAr: 'تقطيع الخضار', testCode: 'اختبار 03 • 10 ثوانٍ', img: U('photo-1565538810643-b5bdb714032a') },
      ],
    },
    {
      productId: 'hal-4',
      tabLabel: 'منظم المطبخ',
      scenarios: [
        { id: 'drawers', labelAr: 'ترتيب الأدراج', testCode: 'اختبار 01 • ترتيب فوري', img: U('photo-1711037693754-e029acf7af13') },
        { id: 'spices', labelAr: 'تنظيم التوابل', testCode: 'اختبار 02 • ترتيب فوري', img: U('photo-1686820740642-5a1fcd0300a9') },
        { id: 'shelves', labelAr: 'ترتيب الأرفف', testCode: 'اختبار 03 • ترتيب فوري', img: U('photo-1565538810643-b5bdb714032a') },
      ],
    },
  ],
  // Duo anchor: 2 × 790 = 1,580 → 1,350, save 230, free shipping.
  singlePrice: 790,
  duoPrice: 1350,
  duoSave: 230,
  reviews: [
    { name: 'أحمد', city: 'القاهرة', quote: 'البوتاجاز بقى بيلمع في أقل من دقيقة — من غير ما أفرك ولا أتعب ظهري.', tag: 'دهون البوتاجاز' },
    { name: 'سارة', city: 'الجيزة', quote: 'الـ 7 رؤوس غيّروا اللعبة: كل سطح ليه رأسه، والشحن بيقعد معايا أسابيع.', tag: '7 رؤوس' },
    { name: 'محمود', city: 'الإسكندرية', quote: 'جرّبتها على سيراميك الحمام والحوض — النتيجة واحدة: نضافة من أول مرة.', tag: 'سيراميك الحمام' },
  ],
  verifiedCount: 540,
  rating: 4.9,
  boxItems: [
    'الجهاز اللاسلكي بشاشة رقمية',
    '7 رؤوس تنظيف متنوعة',
    'كابل شحن USB-C سريع',
    'ذراع إطالة للأسطح العالية',
  ],
  warrantyBadge: 'ضمان استبدال سنة كاملة',
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

// ---------------------------------------------------------------------------
// Naseej — Full-Bleed Digital Runway + Vertical Macro Fabric Swatch Rail
//
// NO on-model women photos anywhere in this template (hard client rule).
// Runway stills reuse the garment product photos (flat-lay / mannequin
// only). swatchMacroImg values are research-verified fabric macros
// (HEAD 200 + viewed 2026-12-10: emerald crepe, sand linen, bronze
// silk, plum velvet) — swapped in by the photo-research pass.
// ---------------------------------------------------------------------------

export interface NaseejFabric {
  productId: string;
  code: string;
  fabricShortAr: string;
  fabricFullAr: string;
  garmentTitleAr: string;
  price: number;
  gsmWeight: string;
  drapeNote: string;
  modelRef: string;
  /** Macro weave close-up (research-verified fabric macro, 2026-12-10). */
  swatchMacroImg: string;
  /** Flat colour for the swatch chip fallback. */
  swatchColor: string;
  sizes: string[];
  lengthRangeCm: { min: number; max: number; default: number };
}

export interface NaseejConfig {
  fabrics: NaseejFabric[];
  completeSetPrice: number;
  completeSetSave: number;
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const NASEEJ_CONFIG: NaseejConfig = {
  fabrics: [
    {
      productId: 'naseej-1',
      code: '01',
      fabricShortAr: 'كريب ياباني • زمردي',
      fabricFullAr: 'كريب ياباني 100%',
      garmentTitleAr: 'عباية سُديم — كريب ياباني فاخر',
      price: 2250,
      gsmWeight: '210 GSM انسيابي',
      drapeNote: 'لا يشفّ • مقاوم للتجعد',
      modelRef: 'طول الموديل 174 سم • مقاس 142 سم',
      swatchMacroImg: U('photo-1624585131222-dd65366b41bd'),
      swatchColor: '#0E3B2F',
      sizes: ['S', 'M', 'L', 'XL'],
      lengthRangeCm: { min: 135, max: 155, default: 142 },
    },
    {
      productId: 'naseej-2',
      code: '02',
      fabricShortAr: 'كتان مغسول • رملي',
      fabricFullAr: 'كتان مغسول 100%',
      garmentTitleAr: 'كافتان رملي — كتان مغسول',
      price: 1950,
      gsmWeight: '180 GSM خفيف',
      drapeNote: 'ناعم على البشرة • تهوية عالية',
      modelRef: 'طول الموديل 174 سم • مقاس 142 سم',
      swatchMacroImg: U('photo-1591625591034-75d303d2e1a4'),
      swatchColor: '#D9C7A7',
      sizes: ['S', 'M', 'L', 'XL'],
      lengthRangeCm: { min: 135, max: 155, default: 142 },
    },
    {
      productId: 'naseej-3',
      code: '03',
      fabricShortAr: 'حرير مطفي • برونز',
      fabricFullAr: 'حرير مطفي 100%',
      garmentTitleAr: 'كافتان برونز — حرير مطفي',
      price: 2150,
      gsmWeight: '160 GSM حريري',
      drapeNote: 'لمعة هادئة • انسياب حر',
      modelRef: 'طول الموديل 174 سم • مقاس 142 سم',
      swatchMacroImg: U('photo-1620763050100-37e7074ff710'),
      swatchColor: '#B07845',
      sizes: ['S', 'M', 'L', 'XL'],
      lengthRangeCm: { min: 135, max: 155, default: 142 },
    },
    {
      productId: 'naseej-4',
      code: '04',
      fabricShortAr: 'مخمل ليلي • برقوقي',
      fabricFullAr: 'مخمل ليلي فاخر',
      garmentTitleAr: 'عباية ليلية — مخمل برقوقي',
      price: 2450,
      gsmWeight: '260 GSM مخملي',
      drapeNote: 'دافئ • فخامة ليلية',
      modelRef: 'طول الموديل 174 سم • مقاس 142 سم',
      swatchMacroImg: U('photo-1626123675132-f8a75dad8454'),
      swatchColor: '#3D1F3D',
      sizes: ['S', 'M', 'L', 'XL'],
      lengthRangeCm: { min: 135, max: 155, default: 142 },
    },
  ],
  // Complete set: abaya 2,250 + inner dress 440 + scarf 310 = 3,000
  // → 2,690, save 310, free shipping.
  completeSetPrice: 2690,
  completeSetSave: 310,
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

// ---------------------------------------------------------------------------
// Chroma — 3D Tactile Card-Stack / Swipe-to-Buy & 180° Flip Checkout
// ---------------------------------------------------------------------------

export interface ChromaDeckItem {
  productId: string;
  indexLabel: string;
  categoryId: string;
  badge?: string;
  shortHookAr: string;
  specPills: string[];
}

export interface ChromaConfig {
  deckItems: ChromaDeckItem[];
  heroBundle: { singlePrice: number; bundlePrice: number; bundleSave: number; bundleLabelAr: string };
  upsellProductId: string;
  freeShippingThreshold: number;
  freeGiftLabel: string;
  prepaidDiscountPct: number;
}

export const CHROMA_CONFIG: ChromaConfig = {
  deckItems: [
    {
      productId: 'chroma-1',
      indexLabel: '01',
      categoryId: 'سماعات',
      badge: 'الأكثر طلباً',
      shortHookAr: 'عزل ضوضاء 45dB • بطارية 60 ساعة',
      specPills: ['درايفر 40mm Hi-Res', 'شحن 10د = 5 ساعات', 'مايك ENC للمكالمات', 'ضمان سنة'],
    },
    {
      productId: 'chroma-2',
      indexLabel: '02',
      categoryId: 'ساعات ذكية',
      badge: 'الأكثر طلباً',
      shortHookAr: 'شاشة AMOLED • تتبع صحي كامل',
      specPills: ['شاشة AMOLED', 'بطارية 14 يوم', 'مقاومة للماء 5ATM', 'ضمان سنة'],
    },
    {
      productId: 'chroma-3',
      indexLabel: '03',
      categoryId: 'سماعات',
      shortHookAr: 'خفيفة • صوت نقي • شحن سريع',
      specPills: ['بلوتوث 5.3', 'بطارية 30 ساعة', 'مايك مزدوج', 'ضمان سنة'],
    },
    {
      productId: 'chroma-4',
      indexLabel: '04',
      categoryId: 'سماعات',
      shortHookAr: 'إيربودز برو • عزل نشط',
      specPills: ['عزل نشط ANC', 'بطارية 36 ساعة', 'شحن لاسلكي', 'ضمان سنة'],
    },
    {
      productId: 'chroma-5',
      indexLabel: '05',
      categoryId: 'شواحن وكفرات',
      shortHookAr: 'ستاند شحن RGB • إضاءة متزامنة',
      specPills: ['شحن سريع 15W', 'إضاءة RGB', 'قاعدة معدنية', 'ضمان سنة'],
    },
    {
      productId: 'chroma-6',
      indexLabel: '06',
      categoryId: 'شواحن وكفرات',
      shortHookAr: 'كابل مغناطيسي LED • 100W',
      specPills: ['100W شحن سريع', 'LED مغناطيسي', 'نايلون مضفر', 'ضمان سنة'],
    },
  ],
  // Hero bundle anchor: 1,490 + 550 = 2,040 → 1,790, save 250.
  heroBundle: { singlePrice: 1490, bundlePrice: 1790, bundleSave: 250, bundleLabelAr: 'سماعة + ستاند شحن RGB' },
  upsellProductId: 'chroma-6',
  freeShippingThreshold: 1500,
  freeGiftLabel: 'حقيبة حماية صلبة هدية',
  prepaidDiscountPct: 5,
};

// ---------------------------------------------------------------------------
// Ard — Two-Page Architectural Lookbook Spread + Page-Turn
//
// Room photos are verified pool furniture room scenes. Living is exact;
// bedroom / dining / rugs reuse living-room scenes (flagged weak in
// studioData.ts) until the photo-research pass lands room-specific
// shots. Hotspot coordinates are % of the room photo.
// ---------------------------------------------------------------------------

export interface ArdHotspot {
  pinNum: string;
  x: number;
  y: number;
  productId: string;
  shortLabelAr: string;
}

export interface ArdSpread {
  id: string;
  pageNum: string;
  tabLabelAr: string;
  roomPhotoImg: string;
  fullRoomBundle: { labelAr: string; discountPct: number; bundlePrice: number; savings: number };
  hotspots: ArdHotspot[];
}

export interface ArdConfig {
  spreads: ArdSpread[];
  roomPresets: { id: string; label: string; widthCm: number; depthCm: number }[];
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const ARD_CONFIG: ArdConfig = {
  spreads: [
    {
      id: 'spread-01',
      pageNum: '01',
      tabLabelAr: '01 الليفنج',
      roomPhotoImg: U('photo-1616486338812-3dadae4b4ace'),
      fullRoomBundle: {
        labelAr: 'اشترِ غرفة الليفنج كاملة (كنبة بوكلية + طاولة + سجادة)',
        discountPct: 15,
        bundlePrice: 17468,
        savings: 3082,
      },
      hotspots: [
        { pinNum: '01', x: 24, y: 52, productId: 'ard-2', shortLabelAr: 'كنبة بوكلية' },
        { pinNum: '02', x: 58, y: 62, productId: 'ard-1', shortLabelAr: 'طاولة ترافرتين' },
        { pinNum: '03', x: 74, y: 78, productId: 'ard-3', shortLabelAr: 'سجادة يدوية' },
      ],
    },
    {
      id: 'spread-02',
      pageNum: '02',
      tabLabelAr: '02 غرفة النوم',
      roomPhotoImg: U('photo-1618220179428-22790b461013'),
      fullRoomBundle: {
        labelAr: 'اشترِ غرفة النوم كاملة (سرير + كومودينو + مصباح)',
        discountPct: 15,
        bundlePrice: 17468,
        savings: 3082,
      },
      hotspots: [
        { pinNum: '01', x: 30, y: 48, productId: 'ard-6', shortLabelAr: 'سرير خشبي' },
        { pinNum: '02', x: 62, y: 58, productId: 'ard-4', shortLabelAr: 'مصباح رخام' },
        { pinNum: '03', x: 76, y: 80, productId: 'ard-3', shortLabelAr: 'سجادة يدوية' },
      ],
    },
    {
      id: 'spread-03',
      pageNum: '03',
      tabLabelAr: '03 السفرة',
      roomPhotoImg: U('photo-1617806118233-18e1de247200'),
      fullRoomBundle: {
        labelAr: 'اشترِ السفرة كاملة (طاولة + 6 كراسي + مصباح)',
        discountPct: 15,
        bundlePrice: 18020,
        savings: 3180,
      },
      hotspots: [
        { pinNum: '01', x: 32, y: 50, productId: 'ard-5', shortLabelAr: 'طاولة سفرة' },
        { pinNum: '02', x: 60, y: 56, productId: 'ard-4', shortLabelAr: 'مصباح رخام' },
        { pinNum: '03', x: 74, y: 76, productId: 'ard-1', shortLabelAr: 'طاولة ترافرتين' },
      ],
    },
    {
      id: 'spread-04',
      pageNum: '04',
      tabLabelAr: '04 السجاد والإضاءة',
      roomPhotoImg: U('photo-1615873968403-89e068629265'),
      fullRoomBundle: {
        labelAr: 'اشترِ ركن السجاد والإضاءة كاملاً (سجادة + مصباحان)',
        discountPct: 15,
        bundlePrice: 6715,
        savings: 1185,
      },
      hotspots: [
        { pinNum: '01', x: 28, y: 54, productId: 'ard-3', shortLabelAr: 'سجادة يدوية' },
        { pinNum: '02', x: 58, y: 60, productId: 'ard-4', shortLabelAr: 'مصباح رخام' },
        { pinNum: '03', x: 76, y: 78, productId: 'ard-4', shortLabelAr: 'مصباح رخام' },
      ],
    },
  ],
  roomPresets: [
    { id: '3x3', label: '3×3م', widthCm: 300, depthCm: 300 },
    { id: '4x3.5', label: '4×3.5م', widthCm: 400, depthCm: 350 },
    { id: '5x4', label: '5×4م', widthCm: 500, depthCm: 400 },
  ],
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

// ---------------------------------------------------------------------------
// Numo — Interactive Age Milestone Track & Curated Developmental Box
//
// The stage grid shows the stage's curated items (itemIds) + the
// milestone box; remaining grid slots fill from the store's other
// products (real names, no invented attribution). Gift upgrade: +100
// (box + luxury gift wrap + child-name card).
// ---------------------------------------------------------------------------

export interface NumoMilestone {
  id: string;
  ageLabelAr: string;
  themeSubAr: string;
  accentColor: string;
  boxProductId: string;
  skills: { icon: string; label: string }[];
  itemIds: string[];
}

export interface NumoConfig {
  milestones: NumoMilestone[];
  giftUpgradePrice: number;
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const NUMO_CONFIG: NumoConfig = {
  milestones: [
    {
      id: '0-6m',
      ageLabelAr: '0–6 شهور',
      themeSubAr: 'الرضّع والحواس',
      accentColor: '#FF6B6B',
      boxProductId: 'numo-box-1',
      skills: [
        { icon: '👁️', label: 'حواس وبصر' },
        { icon: '✋', label: 'لمس وإمساك' },
        { icon: '🎵', label: 'سمع وإيقاع' },
      ],
      itemIds: ['numo-5', 'numo-8'],
    },
    {
      id: '1-3y',
      ageLabelAr: '1–3 سنوات',
      themeSubAr: 'الاستكشاف والحركة',
      accentColor: '#FFD166',
      boxProductId: 'numo-box-2',
      skills: [
        { icon: '🧠', label: 'ذكاء ومنطق' },
        { icon: '✋', label: 'تآزر حركي' },
        { icon: '🗣️', label: 'نطق وتفاعل' },
      ],
      itemIds: ['numo-1', 'numo-2'],
    },
    {
      id: '3-5y',
      ageLabelAr: '3–5 سنوات',
      themeSubAr: 'النطق والخيال',
      accentColor: '#4EA8DE',
      boxProductId: 'numo-box-3',
      skills: [
        { icon: '🗣️', label: 'نطق ولغة' },
        { icon: '🎨', label: 'خيال وإبداع' },
        { icon: '🧩', label: 'حل مشكلات' },
      ],
      itemIds: ['numo-3', 'numo-6'],
    },
    {
      id: '5-7y',
      ageLabelAr: '5–7 سنوات',
      themeSubAr: 'الذكاء والمنطق',
      accentColor: '#2EC4B6',
      boxProductId: 'numo-box-4',
      skills: [
        { icon: '🧠', label: 'ذكاء ومنطق' },
        { icon: '🔤', label: 'قراءة وحروف' },
        { icon: '🧩', label: 'تركيز وحل مشكلات' },
      ],
      itemIds: ['numo-4', 'numo-7'],
    },
  ],
  giftUpgradePrice: 100,
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

// ---------------------------------------------------------------------------
// VoltLab — Performance HUD & Daily Dosing Stack Timeline
//
// Stack prices are FIXED per spec (not computed from the 3 stage
// prices): bulking 690 + 1,490 + 620 = 2,800 → 25% → 2,100, save 700
// (exact). Cutting 540 + 1,590 + 490 = 2,620 → stack 1,980, save 640
// (exact). Two-month cutting 3,690 / save 1,520 is the spec's own
// figure (implied list 5,210, 30 EGP under 2 × 2,620 — spec wins).
// Home-workout stack 380 + 1,850 + 420 = 2,650 → 1,990, save 660.
// ---------------------------------------------------------------------------

export interface VoltLabStage {
  timingCode: string;
  productId: string;
  isHeroFocal?: boolean;
}

export interface VoltLabGoal {
  id: string;
  labelAr: string;
  timelineTitleAr: string;
  telemetryBars: { label: string; valueText: string; pct: number }[];
  stackPrice: number;
  stackListTotal: number;
  stackSave: number;
  twoMonthPrice: number;
  twoMonthSave: number;
  stages: VoltLabStage[];
}

export interface VoltLabConfig {
  goals: VoltLabGoal[];
  freeGiftLabel: string;
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const VOLTLAB_CONFIG: VoltLabConfig = {
  goals: [
    {
      id: 'bulking',
      labelAr: 'تضخيم عضلي 💪',
      timelineTitleAr: 'جدول توقيت الجرعات اليومي — تضخيم عضلي',
      telemetryBars: [
        { label: 'البروتين اليومي', valueText: '155g / 160g', pct: 96 },
        { label: 'طاقة التمرين', valueText: '200mg كافيين', pct: 85 },
        { label: 'الاستشفاء والهدايا', valueText: '100% + شيكر مجاني 🥤', pct: 100 },
      ],
      stackPrice: 2100,
      stackListTotal: 2800,
      stackSave: 700,
      twoMonthPrice: 3990,
      twoMonthSave: 1610,
      stages: [
        { timingCode: '01 // قبل التمرين بـ 30 دقيقة', productId: 'voltlab-1' },
        { timingCode: '02 // بعد التمرين مباشرة', productId: 'voltlab-2', isHeroFocal: true },
        { timingCode: '03 // يومياً / استشفاء عضلي', productId: 'voltlab-3' },
      ],
    },
    {
      id: 'cutting',
      labelAr: 'تنشيف وحرق 🔥',
      timelineTitleAr: 'جدول توقيت الجرعات اليومي — تنشيف وحرق',
      telemetryBars: [
        { label: 'البروتين الصافي', valueText: '150g', pct: 94 },
        { label: 'حرق الدهون', valueText: 'نشط 🔥', pct: 88 },
        { label: 'الاستشفاء والهدايا', valueText: 'شيكر مجاني 🥤', pct: 100 },
      ],
      stackPrice: 1980,
      stackListTotal: 2620,
      stackSave: 640,
      twoMonthPrice: 3690,
      twoMonthSave: 1520,
      stages: [
        { timingCode: '01 // قبل التمرين', productId: 'voltlab-4' },
        { timingCode: '02 // بعد التمرين', productId: 'voltlab-5', isHeroFocal: true },
        { timingCode: '03 // يومياً', productId: 'voltlab-6' },
      ],
    },
    {
      id: 'home-workout',
      labelAr: 'تمرين منزلي 🏠',
      timelineTitleAr: 'جدول التمرين المنزلي — إحماء / تمرين / استشفاء',
      telemetryBars: [
        { label: 'معدات التمرين', valueText: '3 قطع', pct: 100 },
        { label: 'الاستشفاء والمرونة', valueText: 'فوم رولر', pct: 85 },
        { label: 'الهدايا', valueText: 'شيكر مجاني 🥤', pct: 100 },
      ],
      stackPrice: 1990,
      stackListTotal: 2650,
      stackSave: 660,
      twoMonthPrice: 3690,
      twoMonthSave: 1610,
      stages: [
        { timingCode: '01 // الإحماء والمفاصل', productId: 'voltlab-7' },
        { timingCode: '02 // التمرين الأساسي', productId: 'voltlab-8', isHeroFocal: true },
        { timingCode: '03 // الاستشفاء والمرونة', productId: 'voltlab-9' },
      ],
    },
  ],
  freeGiftLabel: 'شيكر مجاني 🥤',
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

// ---------------------------------------------------------------------------
// Mihwar — Morphing Bento Grid Spotlight Tiles (daily essentials)
//
// The hero titanium chrono watch is the big spotlight tile; every other
// daily essential is a Bento tile that expands in place on tap/click.
// BUNDLE MATH (verified anchors): watch 3,250 + strap 600 = list 3,850
// → bundle 3,590, save 260; prepaid −5% → 3,410, save 180
// (3,590×0.95 = 3,410.5 → 3,410 via prepaidPrice round-half-down);
// prepaid watch alone 3,250 → 3,087. Free shipping on the hero order
// (watch 3,250 / bundle 3,590 both clear the 2,000 threshold).
// Photo notes (fix pass 2026-12-10, HEAD 200 + viewed first-hand):
// mihwar-1 dark watch, leather strap, dial micro-text illegible
// (WEAK: no visible chrono subdials — every famous unbranded-looking
// chrono shot on Unsplash turned out branded: Omega / Rolex / Tissot /
// Fossil ×2, all rejected); mihwar-2 minimal watch with leather strap
// in a hand; mihwar-5 MagSafe-style charging puck (WEAK: iPhone corner
// + AirPod in frame — Apple-adjacent; no clean unbranded desk charger
// found); mihwar-4 navy backpack has a tiny illegible logo patch.
// All 9 explicit images sit OUTSIDE POOL_ELECTRONICS, so the template
// resolves to 9 explicit + 11 pool top-ups = 20 products / 20 distinct
// images. (mihwar-1 + mihwar-7 also appear in POOL_WATCHES and
// mihwar-8 is explicit in two other templates — irrelevant here,
// the top-up pool is electronics only.)
// ---------------------------------------------------------------------------

export interface MihwarConfig {
  /** Spotlight tile order: [0] is the hero watch tile. */
  tileIds: string[];
  heroWatchId: string;
  strapId: string;
  watchPrice: number;
  strapPrice: number;
  /** Watch + strap bundle price (list = watch + strap = 3,850). */
  bundlePrice: number;
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const MIHWAR_CONFIG: MihwarConfig = {
  tileIds: [
    'mihwar-1',
    'mihwar-2',
    'mihwar-3',
    'mihwar-4',
    'mihwar-5',
    'mihwar-6',
    'mihwar-7',
    'mihwar-8',
    'mihwar-9',
  ],
  heroWatchId: 'mihwar-1',
  strapId: 'mihwar-2',
  watchPrice: 3250,
  strapPrice: 600,
  bundlePrice: 3590,
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

// ---------------------------------------------------------------------------
// Batch 16 (2026-12-10): Nasaq — Editorial Broadsheet Men's Winter Fashion.
//
// A newspaper you can shop: masthead + issue line, cover-story hero
// (the camel wool coat), the Complete-Look bundle, and the issue's
// columns (every product) with section filters. Checkout is a drawer
// with COD or prepaid (InstaPay / Vodafone Cash −5% via prepaidPrice()).
//
// BUNDLE MATH (verified anchors): complete look = coat 2,890 + merino
// sweater 1,290 + cashmere scarf 680 = 4,860 list → −15% = 4,131, save
// 729. *** The spec sheet said 4,130 — off by 1 EGP (4,860 × 0.85 =
// 4,131 exactly); exact math is used, NOT the spec's 4,130. *** The
// full 5-item set (7,560) at −15% would be 6,426, so the bundle is the
// 3-piece look, not the whole set. Prepaid coat: prepaidPrice(2,890, 5)
// = 2,745, save 145. Prepaid bundle: prepaidPrice(4,131, 5) = 3,924.
// Bundle order lines are split proportionally in the component
// (splitTotal(): COD 2,457 + 1,096 + 578 = 4,131; prepaid 2,333 +
// 1,042 + 549 = 3,924) so the lines sum EXACTLY to the charged total.
//
// PAYMENT (hard rule): NEVER a per-brand handle or placeholder number.
// Only Kareem's real numbers — InstaPay 01116610361, Vodafone Cash
// 01090678070, WhatsApp 201090678070. Tenant order records
// paymentMethod 'cash_on_delivery'; prepaid choice + savings travel in
// discountNote. No '[placeholder-handle]' handle exists anywhere.
// ---------------------------------------------------------------------------

export interface NasaqSection {
  id: string;
  labelAr: string;
}

export interface NasaqConfig {
  coverProductId: string;
  bundleProductIds: string[];
  bundlePercent: number;
  prepaidDiscountPct: number;
  freeShipThreshold: number;
  sections: NasaqSection[];
  issueLabel: string;
}

export const NASAQ_CONFIG: NasaqConfig = {
  coverProductId: 'nasa-1',
  bundleProductIds: ['nasa-1', 'nasa-3', 'nasa-4'],
  bundlePercent: 15,
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
  // Wave 5 (TPL-3): consolidated from 6 sections to the template's
  // 4 categories (DEFAULT_CATEGORIES_MAP.nasaq + CATEGORY_ALIASES).
  sections: [
    { id: 'all', labelAr: 'الكل' },
    { id: 'معاطف وجواكت', labelAr: 'معاطف وجواكت' },
    { id: 'سويترات', labelAr: 'سويترات' },
    { id: 'شنط وأحذية', labelAr: 'شنط وأحذية' },
    { id: 'إكسسوارات شتوية', labelAr: 'إكسسوارات شتوية' },
  ],
  issueLabel: 'العدد الأول — شتاء 2026',
};

/**
 * Nasaq bundle math (verified anchors): 2,890 + 1,290 + 680 = 4,860
 * → 15% → 4,131, save 729. Prepaid applies AFTER the bundle discount
 * (prepaidPrice(4,131, 5) = 3,924).
 */
export function nasaqBundleTotal(
  listTotal: number,
): { total: number; save: number; percent: number } {
  const percent = NASAQ_CONFIG.bundlePercent;
  const total = Math.round(listTotal * (1 - percent / 100));
  return { total, save: listTotal - total, percent };
}

// ---------------------------------------------------------------------------
// Kadr — 35mm Contact-Sheet Filmstrip + 2.5x Inspection Loupe
//
// The store is a film archive: the first 18 products run as a horizontal
// 35mm filmstrip (frames 01–18); clicking a frame opens the inspector with
// a 2.5x optical loupe (pointer-following lens on desktop, tap-to-zoom
// crop on mobile). Two fixed kits anchor the sale. BUNDLE MATH (verified
// with prepaidPrice(), round-half-down — see helper ~line 652):
//   NOIR 04 kit: jacket 2,850 + heavy tee 650 = 3,500 list → kit 3,150,
//     save 350; prepaid −5% → prepaidPrice(3,150, 5) = 2,992
//     (3,150 × 0.95 = 2,992.5 → 2,992).
//   INDIGO 02 kit: jacket 2,190 + heavy tee 610 = 2,800 list → kit 2,490,
//     save 310; prepaid −5% → prepaidPrice(2,490, 5) = 2,365
//     (2,490 × 0.95 = 2,365.5 → 2,365).
//   Singles prepaid: NOIR 2,850 → 2,707; INDIGO 2,190 → 2,080.
// Hero jacket carries originalPrice 3,400 (was-price, real discount).
// ---------------------------------------------------------------------------

export interface KadrKit {
  id: string;
  labelAr: string;
  jacketId: string;
  teeId: string;
  /** Fixed kit price (list jacket + tee minus kit saving). */
  kitPrice: number;
  /** List total minus kitPrice. */
  saveAmount: number;
  /** prepaidPrice(kitPrice, 5) — round-half-down, verified above. */
  prepaidTotal: number;
}

export interface KadrConfig {
  heroProductId: string;
  denimProductId: string;
  kits: KadrKit[];
  prepaidDiscountPct: number;
  freeShipThreshold: number;
  /** Frames on the contact sheet (first N products, numbered 01–N). */
  frameCount: number;
  /** Loupe magnification (2.5x optical inspection). */
  loupeZoom: number;
}

export const KADR_CONFIG: KadrConfig = {
  heroProductId: 'kadr-1',
  denimProductId: 'kadr-2',
  kits: [
    {
      id: 'noir-kit',
      labelAr: 'طقم NOIR 04 — جاكيت جلد + تيشيرت ثقيل',
      jacketId: 'kadr-1',
      teeId: 'kadr-3',
      kitPrice: 3150,
      saveAmount: 350,
      prepaidTotal: 2992,
    },
    {
      id: 'indigo-kit',
      labelAr: 'طقم INDIGO 02 — جاكيت دينم + تيشيرت ثقيل',
      jacketId: 'kadr-2',
      teeId: 'kadr-4',
      kitPrice: 2490,
      saveAmount: 310,
      prepaidTotal: 2365,
    },
  ],
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
  frameCount: 18,
  loupeZoom: 2.5,
};

// ---------------------------------------------------------------------------
// Sabk — Aluminum Luggage Flagship (feature chapters + camera
// macro-zoom stage)
//
// The client picks a finish (liquid silver / smoked black /
// titanium) + a size (55cm cabin / 70cm), walks the 4 feature
// chapters (material / locks / wheels / interior) on a macro-zoom
// stage (chapter select sets zoom + focus point; 1x/2x/3x buttons
// zoom manually), and checks out in one step — single cabin or the
// full travel set (55 + 70cm). Prices (verified anchors):
// cabin 55cm 6,450 -> prepaid -5% -> 6,127, save 323; 70cm 7,050 ->
// prepaid 6,697, save 353; full set 11,900 (list 13,500, save 1,600)
// -> prepaid -5% -> 11,305. The 70cm has no separate product: its
// price lives in sizes[] and the set's second COD line reuses the
// selected cabin product with size '70سم' (component submit()).
// PHOTO GAP (2026-12-10, verified first-hand): no clean silver
// aluminum-suitcase photo exists on reachable Unsplash — the only
// true suitcase found (photo-1565026057447) is an Off-White branded
// design and was rejected. The 3 cabin finishes stand on verified
// travel-mood shots until Kareem supplies real client photos; see
// /tmp/b16/sabk-data.txt photo report.
// ---------------------------------------------------------------------------

export interface SabkChapter {
  id: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  /** Macro-zoom focus point on the stage image (percent). */
  focusX: number;
  focusY: number;
  /** Zoom level the chapter drives the stage to (1 = full case). */
  zoom: number;
  specs: string[];
}

export interface SabkFinish {
  id: string;
  labelAr: string;
  /** Cabin product id for this finish (sabk-1/2/3). */
  productId: string;
  /** Swatch colour for the finish pill. */
  swatch: string;
}

export interface SabkSize {
  id: string;
  labelAr: string;
  price: number;
  dims: string;
  weight: string;
  capacity: string;
}

export interface SabkConfig {
  sizes: SabkSize[];
  finishes: SabkFinish[];
  chapters: SabkChapter[];
  /** Full travel set (55 + 70cm) price. List = 6,450 + 7,050 = 13,500. */
  setPrice: number;
  setListPrice: number;
  prepaidDiscountPct: number;
  freeShipThreshold: number;
  /** Extra store products sold through the shared cart (sabk-4/5/6). */
  extraIds: string[];
}

export const SABK_CONFIG: SabkConfig = {
  sizes: [
    { id: '55', labelAr: '55 سم — كابينة', price: 6450, dims: '55×40×20 سم', weight: '3.4 كجم', capacity: '38 لتر' },
    { id: '70', labelAr: '70 سم — كبيرة', price: 7050, dims: '70×48×26 سم', weight: '4.6 كجم', capacity: '78 لتر' },
  ],
  finishes: [
    { id: 'silver', labelAr: 'فضي سائل', productId: 'sabk-1', swatch: '#D8DDE2' },
    { id: 'black', labelAr: 'أسود مدخّن', productId: 'sabk-2', swatch: '#23272B' },
    { id: 'titanium', labelAr: 'تيتانيوم', productId: 'sabk-3', swatch: '#8A94A0' },
  ],
  chapters: [
    {
      id: 'material',
      titleAr: 'الهيكل',
      titleEn: 'Shell',
      descAr: 'سبيكة ألمنيوم-مغنيسيوم أحادية بلا سوستة ظاهرة',
      focusX: 50,
      focusY: 45,
      zoom: 2.2,
      specs: [
        'سبيكة ألمنيوم-مغنيسيوم 6061',
        'طلاء أنودايزد مقاوم للخدش',
        'هيكل أحادي بدون سوستة ظاهرة',
        'يتحمل حتى 100 كجم ضغط',
      ],
    },
    {
      id: 'locks',
      titleAr: 'الأقفال',
      titleEn: 'Locks',
      descAr: 'قفلان TSA بمزيج رقمي — يُفتحان من المطار بدون كسر',
      focusX: 78,
      focusY: 40,
      zoom: 2.4,
      specs: [
        'قفلان TSA بمزيج رقمي',
        'يُفتح من المطار بدون كسر',
        'مؤشر أحمر عند الفتح الأمني',
        'مزلاج معدني بضغطة واحدة',
      ],
    },
    {
      id: 'wheels',
      titleAr: 'العجلات',
      titleEn: 'Wheels',
      descAr: '4 عجلات مزدوجة 360° صامتة تثبت الشنطة واقفة لوحدها',
      focusX: 50,
      focusY: 88,
      zoom: 2.2,
      specs: [
        '4 عجلات مزدوجة 360°',
        'صامتة على كل الأسطح',
        'محامل sealed يابانية',
        'ثبات كامل واقفة لوحدها',
      ],
    },
    {
      id: 'interior',
      titleAr: 'الداخلية',
      titleEn: 'Interior',
      descAr: 'أحزمة ضغط مبطنة وفاصل شبكي وجيب مضاد للماء',
      focusX: 50,
      focusY: 60,
      zoom: 1.8,
      specs: [
        'أحزمة ضغط مبطنة',
        'فاصل شبكي بسوستة',
        'جيب مضاد للماء للسوائل',
        'بطانة قابلة للغسل',
      ],
    },
  ],
  setPrice: 11900,
  setListPrice: 13500,
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
  extraIds: ['sabk-4', 'sabk-5', 'sabk-6'],
};

// ---------------------------------------------------------------------------
// Fariq — Live 50/50 Split-Screen VS Duel (smartwatches / electronics)
//
// Two contenders, one arena. The spec table highlights the winner of
// every row automatically; the advantage score counts wins among the
// SCORED specs only (battery / brightness / water / weight — weight is
// the only lower-better row, so Lite takes exactly 1 point: 3–1 Ultra).
// The bundle is owned by the component (NO BundleRule on purpose, same
// as Nada/Hal): watch + strap + fast charger list 4,070 -> 3,790, save
// 280; prepaid −5% -> 3,600. The component splits the bundle total
// across its 3 order lines so they sum EXACTLY to 3,790 (watch 3,290 +
// strap 280 + charger 220); prepaid applies to the whole order total,
// never per line.
// ---------------------------------------------------------------------------

export interface FariqSpecRow {
  id: string;
  labelAr: string;
  ultra: string;
  lite: string;
  /** Winner of this row: 'ultra' | 'lite' | 'tie'. */
  winner: 'ultra' | 'lite' | 'tie';
  /** Include in the 4-point advantage score. Only battery / brightness /
   *  water / weight are scored. */
  scored: boolean;
}

export interface FariqColorway {
  id: string;
  labelAr: string;
  hex: string;
}

export interface FariqSide {
  productId: string;
  taglineAr: string;
  colorways: FariqColorway[];
}

export interface FariqBundle {
  /** [watch, strap, charger] product ids. */
  productIds: [string, string, string];
  /** Sum of the three list prices: 3,490 + 300 + 280 = 4,070. */
  listTotal: number;
  /** Bundle price: 3,790 (save 280). */
  bundlePrice: number;
  /** listTotal - bundlePrice = 280. */
  save: number;
}

export interface FariqConfig {
  ultra: FariqSide;
  lite: FariqSide;
  specs: FariqSpecRow[];
  bundle: FariqBundle;
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const FARIQ_CONFIG: FariqConfig = {
  ultra: {
    productId: 'fariq-1',
    taglineAr: 'الوحش الكامل',
    colorways: [
      { id: 'obsidian', labelAr: 'أسود أوبسيديان', hex: '#111111' },
      { id: 'titanium', labelAr: 'فضي تيتانيوم', hex: '#C0C0C0' },
      { id: 'red', labelAr: 'أحمر رياضي', hex: '#DC2626' },
    ],
  },
  lite: {
    productId: 'fariq-2',
    taglineAr: 'خفيف وسريع',
    colorways: [
      { id: 'black', labelAr: 'أسود', hex: '#111111' },
      { id: 'white', labelAr: 'أبيض', hex: '#F5F5F5' },
      { id: 'lemon', labelAr: 'أصفر ليموني', hex: '#FACC15' },
    ],
  },
  specs: [
    // Display: bigger wins (not scored).
    { id: 'display', labelAr: 'الشاشة', ultra: '2.0 بوصة AMOLED', lite: '1.7 بوصة AMOLED', winner: 'ultra', scored: false },
    // SCORED 1/4: battery, higher wins — Ultra 14d vs Lite 7d.
    { id: 'battery', labelAr: 'البطارية', ultra: '14 يوم', lite: '7 أيام', winner: 'ultra', scored: true },
    // SCORED 2/4: brightness, higher wins — 2000 vs 1000 nits.
    { id: 'brightness', labelAr: 'السطوع', ultra: '2000 شمعة', lite: '1000 شمعة', winner: 'ultra', scored: true },
    // SCORED 3/4: water, higher wins — 10 ATM vs 5 ATM.
    { id: 'water', labelAr: 'مقاومة الماء', ultra: '10 ATM', lite: '5 ATM', winner: 'ultra', scored: true },
    // SCORED 4/4: weight, LOWER wins — Lite 32g beats Ultra 48g.
    { id: 'weight', labelAr: 'الوزن', ultra: '48 جم', lite: '32 جم', winner: 'lite', scored: true },
    // Charging: faster wins (not scored).
    { id: 'charging', labelAr: 'الشحن الكامل', ultra: '45 دقيقة', lite: '90 دقيقة', winner: 'ultra', scored: false },
    // Calls: dual mic wins (not scored).
    { id: 'calls', labelAr: 'المكالمات', ultra: 'بلوتوث + مايك مزدوج', lite: 'بلوتوث فقط', winner: 'ultra', scored: false },
    // Tie row — hidden by the differences-only toggle.
    { id: 'bluetooth', labelAr: 'البلوتوث', ultra: '5.3', lite: '5.3', winner: 'tie', scored: false },
    // Warranty: longer wins (not scored).
    { id: 'warranty', labelAr: 'الضمان', ultra: 'سنتان', lite: 'سنة واحدة', winner: 'ultra', scored: false },
    // Price: cheaper wins (not scored) — Lite's second table win.
    { id: 'price', labelAr: 'السعر', ultra: '3,490 ج.م', lite: '2,190 ج.م', winner: 'lite', scored: false },
  ],
  bundle: {
    productIds: ['fariq-1', 'fariq-3', 'fariq-4'],
    listTotal: 4070,
    bundlePrice: 3790,
    save: 280,
  },
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

// ---------------------------------------------------------------------------
// Riwaq — Kinetic Architectural Ribbons (large-catalog homeware)
//
// Four horizontal ribbon sections scroll kinetically in alternating
// directions (lighting →, ceramics ←, textiles →, art ←); the marquee
// pauses on hover and is a plain horizontal scroll under
// prefers-reduced-motion. Hero: LUNA 01 marble-bronze table lamp.
// BUNDLE MATH (verified anchors): single 2,450; pair list 2 × 2,450 =
// 4,900 → pair 4,450, save 450. Prepaid −5% via prepaidPrice()
// (round-half-down): single 2,450 → 2,327 (2,327.5 → 2,327); pair
// 4,450 → 4,227 (4,227.5 → 4,227). The pair deal is component-owned
// (no BundleRule kind covers it); the tenant order records
// paymentMethod 'cash_on_delivery' with the prepaid choice + savings
// in discountNote. Ribbon `count` is the REAL number of products in
// the ribbon (explicit products + furniture-pool top-ups routed by
// `matchNames`): lighting 5, ceramics 5, textiles 3, art 4 — 17 in
// the ribbons + 3 unmatched pool pieces in the static grid = the 20
// products. (The spec sheet's 16/18/14/12 concept sizes implied a
// 60-SKU catalog the store does not stock; the copy now shows real
// counts — fix 2026-12-10.) `matchNames`
// routes pool top-up products (category 'الأثاث والديكور') into a
// ribbon by name keyword; unmatched pool furniture lands in the
// static grid. `direction` alternates the marquee per ribbon.
// ---------------------------------------------------------------------------

export interface RiwaqRibbon {
  /** 'lighting' | 'ceramics' | 'textiles' | 'art'. */
  id: string;
  /** '01' .. '04', RTL order (01 rightmost). */
  index: string;
  titleAr: string;
  taglineAr: string;
  /** Real product count in the ribbon (lighting 5 / ceramics 5 /
   *  textiles 3 / art 4 — explicit products + routed pool top-ups). */
  count: number;
  /** Explicit-product category for this ribbon. */
  category: string;
  /** Pool-product name keywords routed into this ribbon. */
  matchNames: string[];
  /** Marquee loop duration in seconds. */
  durationSec: number;
  /** Marquee scroll direction (alternates per ribbon). */
  direction: 'normal' | 'reverse';
  /** Soft tint behind the ribbon track. */
  tint: string;
}

export interface RiwaqConfig {
  heroProductId: string;
  heroPrice: number;
  /** Pair price (4,450). */
  pairPrice: number;
  /** Pair saving vs list (450). */
  pairSave: number;
  /** Pair list price (2 × heroPrice = 4,900). */
  pairListPrice: number;
  ribbons: RiwaqRibbon[];
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const RIWAQ_CONFIG: RiwaqConfig = {
  heroProductId: 'riwaq-1',
  heroPrice: 2450,
  pairPrice: 4450,
  pairSave: 450,
  pairListPrice: 4900,
  ribbons: [
    {
      id: 'lighting',
      index: '01',
      titleAr: 'إضاءة',
      taglineAr: 'مصابيح ونجف يرسم الضوء على الجدران',
      count: 5,
      category: 'إضاءة',
      matchNames: ['مصباح'],
      durationSec: 42,
      direction: 'normal',
      tint: '#E9DFC8',
    },
    {
      id: 'ceramics',
      index: '02',
      titleAr: 'سيراميك وأدوات مائدة',
      taglineAr: 'أوانٍ يدوية بطين دافئ وألوان ترابية',
      count: 5,
      category: 'سيراميك',
      matchNames: ['مزهرية', 'أصيص'],
      durationSec: 52,
      direction: 'reverse',
      tint: '#E3D9C6',
    },
    {
      id: 'textiles',
      index: '03',
      titleAr: 'منسوجات وسجاد',
      taglineAr: 'سجاد ووسائد منسوجة يدوياً بخيوط طبيعية',
      count: 3,
      category: 'منسوجات',
      matchNames: [],
      durationSec: 46,
      direction: 'normal',
      tint: '#EFE4D3',
    },
    {
      id: 'art',
      index: '04',
      titleAr: 'قطع فنية',
      taglineAr: 'لوحات ومنحوتات بروح معمارية',
      count: 4,
      category: 'فن',
      matchNames: ['منحوتة', 'لوحة'],
      durationSec: 56,
      direction: 'reverse',
      tint: '#E7DCC8',
    },
  ],
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

// ---------------------------------------------------------------------------
// Sarh — Luxury Espresso Machine Monolith Configurator (Batch 16, 2026-12-10).
//
// PAYMENT (read before touching): no per-brand handle or placeholder
// number anywhere. Prepaid checkout shows Kareem's REAL numbers only —
// InstaPay 01116610361, Vodafone Cash 01090678070, WhatsApp 201090678070
// — via prepaidPrice() (5% off) + discountNote on the tenant order.
// The tenant order itself always records paymentMethod 'cash_on_delivery'.
//
// BUNDLE MATH (verified anchors, via prepaidPrice() — round-half-down):
//   M1 Barista 18,900 → prepaid −5% → 17,955 exact.
//   Barista kit list = 18,900 + grinder 3,400 + tamper set 1,400 = 23,700
//   → kit 22,500, save 1,200; prepaid kit → 21,375, save 1,125 exact.
//   M1 Pro = Barista + 4,500 = 23,400 → prepaid 22,230; Pro kit list
//   28,200 → kit 27,000, prepaid 25,650. The Pro +4,500 is per the
//   spec sheet §5A (M1 Pro = 23,400).
// PHOTOS: per-finish photo sets do NOT exist on Unsplash (no verified
// royal-green / marble-white / matte-black machine photo); each finish
// maps to the closest verified machine photo and the stage caption says
// so. See the 'sarh' DEFAULT_PRODUCTS_MAP entry for the photo notes.
// ---------------------------------------------------------------------------

export interface SarhFinish {
  id: string;
  labelAr: string;
  /** Swatch + stage tint hex. */
  hex: string;
  /** M1 product shown for this finish. */
  productId: string;
}

export interface SarhTrim {
  id: string;
  labelAr: string;
  /** Metallic ring hex (matte gold / stainless). */
  hex: string;
}

export interface SarhEdition {
  id: string;
  labelAr: string;
  /** Added to machineBasePrice. Barista 0; Pro +4,500 (spec §5A:
   *  M1 Pro = 23,400). */
  priceDelta: number;
  blurb: string;
}

export interface SarhAngle {
  id: string;
  labelAr: string;
  /** Product photo for this angle. 'front' is resolved at runtime to the
   *  selected finish's product — its productId here is only a fallback. */
  productId: string;
}

export interface SarhConfig {
  machineBasePrice: number;
  grinderId: string;
  tamperSetId: string;
  /** Kit saving off the (machine + grinder + tamper) list price. */
  kitSave: number;
  finishes: SarhFinish[];
  trims: SarhTrim[];
  editions: SarhEdition[];
  angles: SarhAngle[];
  /** Extra store products shown in the shared-cart grid. */
  extraIds: string[];
  prepaidDiscountPct: number;
  freeShipThreshold: number;
}

export const SARH_CONFIG: SarhConfig = {
  machineBasePrice: 18900,
  grinderId: 'sarh-4',
  tamperSetId: 'sarh-5',
  kitSave: 1200,
  finishes: [
    { id: 'royal-green', labelAr: 'أخضر ملكي', hex: '#0E3B2E', productId: 'sarh-1' },
    { id: 'marble-white', labelAr: 'أبيض رخامي', hex: '#EDE8DC', productId: 'sarh-2' },
    { id: 'matte-black', labelAr: 'أسود مطفي', hex: '#1C1A16', productId: 'sarh-3' },
  ],
  trims: [
    { id: 'gold', labelAr: 'ذهبي مطفي', hex: '#B08D2E' },
    { id: 'stainless', labelAr: 'ستيل', hex: '#C0C4C8' },
  ],
  editions: [
    { id: 'barista', labelAr: 'M1 Barista', priceDelta: 0, blurb: 'الأساسية — 9 بار PID وغلايتان مزدوجتان' },
    { id: 'pro', labelAr: 'M1 Pro', priceDelta: 4500, blurb: 'مضخة دوارة + تحكم في تدفق الاستخلاص' },
  ],
  angles: [
    { id: 'front', labelAr: 'أمامية', productId: 'sarh-1' },
    { id: 'steam', labelAr: 'البخار والتفاصيل', productId: 'sarh-2' },
    { id: 'side', labelAr: 'جانبية', productId: 'sarh-3' },
    { id: 'extraction', labelAr: 'الاستخلاص', productId: 'sarh-5' },
  ],
  extraIds: ['sarh-6', 'sarh-7', 'sarh-8'],
  prepaidDiscountPct: 5,
  freeShipThreshold: 2000,
};

// ---------------------------------------------------------------------------
// Feature map
// ---------------------------------------------------------------------------

/** One row of the "TEKO vs. Standard" comparison block. */
export interface ComparisonRow {
  label: string;
  teko: string;
  standard: string;
}

export interface TemplateFeatures {
  /** (a) Size calculator in the size guide (table + model refs). */
  sizeCalculator?: { table: SizeTable; modelRefs?: ModelRef[] };
  /** (b) Front/back switcher on the product page. */
  frontBack?: boolean;
  /** (b) On-model / garment toggle on the product page. */
  modelGarment?: boolean;
  /** (b) Global on-model / garment toggle switching all card photos. */
  globalViewToggle?: boolean;
  /** (b) Hover-scrub front/back preview on cards (desktop hover). */
  hoverScrub?: boolean;
  /** Spec chips from the product's features (Cero). */
  specChips?: boolean;
  /** Colour dots on cards (Volt). */
  colorDots?: boolean;
  /** (j) Quick-size matrix on cards. */
  quickSize?: boolean;
  /** (j) Sizes the quick-size matrix + Kicks switcher use instead of
   *  the product's own sizes (Kicks EU 40–45). */
  quickSizes?: string[];
  /** (g) Story rings row for collections. */
  storyRings?: boolean;
  /** (h) Reels feed (mobile) + cinema carousel (desktop). */
  reels?: boolean;
  /** Kaset horizontal lookbook strip. */
  lookbook?: boolean;
  /** Kicks hero: live colorway + angle switcher (red / white / black
   *  × side / sole / top) with EU size pills. */
  colorwaySwitcher?: boolean;
  /** Kicks deal calculator: 1 pair vs 2 pairs (2nd half price) with
   *  animated totals. */
  dealCalculator?: boolean;
  /** (c) Hotspot dots on outfit photos (positions in %). */
  hotspots?: HotspotDef[];
  /** (c)+(d) Outfit builder on the product page (uses bundle groups). */
  outfitBuilder?: boolean;
  /** (d) Bundle rule (cart-level, flows into order totals). */
  bundle?: BundleRule;
  /** (d) Bundle banner above the grid. mode 'add' adds the combo to
   *  the cart; 'scroll' scrolls to the products. */
  bundleBanner?: { text: string; cta: string; mode: 'add' | 'scroll' };
  /** (e) Drop countdown strip (reuses eo countdown + offerEndsAt). */
  countdown?: boolean;
  countdownTitle?: string;
  /** (f) Marquee strip (reuses the eo marquee track). */
  marquee?: boolean;
  marqueeText?: string;
  /** Sticky bottom mobile buy bar. */
  stickyBuyBar?: boolean;
  /** (i) Responsive cart: bottom sheet on mobile, drawer on desktop. */
  cartResponsive?: boolean;
  /** Free-shipping threshold fallback when eo has none. */
  freeShippingThreshold?: number;
  /** Accessories / complete-the-look upsell inside the cart. */
  upsell?: { title: string; keywords: string[]; maxPrice?: number };
  /** (k) 1-step COD quick-order on the product page. */
  codQuickOrder?: { qtyOptions?: QtyOption[] };
  /** Asymmetric masonry product grid (Mada). */
  masonry?: boolean;
  /** Teko asymmetric bento hero (replaces the default hero) with a
   *  15-sec demo video modal (video URL from eo.demoVideoUrl;
   *  graceful placeholder when unset) + 3 problem-solution cards. */
  bentoHero?: boolean;
  /** Teko horizontal category filter pills with counts + animated grid
   *  filtering (counts on the pills, tf-filter-in on the grid). */
  filterPills?: boolean;
  /** Teko "TEKO vs. Standard" quick comparison block. */
  comparison?: { title: string; rows: ComparisonRow[] };
  /** Athar vertical accordion blinds stage (replaces the whole home:
   *  5-blind stage on desktop, stacked accordion on mobile, detail
   *  sheet + cart drawer inside the component). */
  accordionBlinds?: AtharConfig;
  /** Diya side rail + dual-track split (replaces the whole home:
   *  rail + showcase Track A + catalog Track B on desktop, sticky
   *  banner + catalog on mobile, COD takeover + cart inside Track A). */
  dualTrack?: DiyaConfig;
  /** Madar horizontal gallery track + floating bottom dock (replaces
   *  the whole home: telemetry bar + horizontal track + dock on
   *  desktop, snap carousel + mobile dock on mobile, photochromic
   *  preview modal + face-fit modal + cart drawer inside). */
  galleryDock?: MadarConfig;
  /** Nawah interactive archive index / live engineering table
   *  (replaces the whole home: telemetry bar + toolbar + sortable
   *  table with in-row COD accordion on desktop, compact rows on
   *  mobile, cursor-following preview card on fine pointers). */
  archiveTable?: NawahConfig;
  /** Port dark Studio OS windowed store (replaces the whole home:
   *  OS bar + tiled/float window workspace + taskbar on desktop,
   *  window switcher on mobile, explorer/inspector/checkout windows
   *  + compare.app + cart.app inside). */
  studioOS?: PortConfig;
  /** Meter light Studio OS windowed store (same window-manager
   *  architecture as Port, light aluminum/cobalt/volt palette:
   *  folders/preview/order windows + size-guide.app + cart.app). */
  studioOSLight?: MeterConfig;
  /** Safo open spatial canvas + radar minimap (replaces the whole
   *  home: free-panning, wheel/pinch-zoomable 2400×1500 world with
   *  3 routine clusters, camera-aware focus-zoom + COD drawer,
   *  radar minimap, ⌘K fly-to, list-view fallback). */
  spatialCanvas?: SafoConfig;
  /** Rashfa boutique dispenser + live box tray (replaces the whole
   *  home: ceramic shelves + parabolic drop-in + 4/6-slot box with
   *  bonus-slot free item + flexible COD/prepaid checkout drawer). */
  dispenserBox?: RashfaConfig;
  /** Nada diagnostic concierge + 3-step ritual timeline (replaces the
   *  whole home: skin-type/goal diagnosis, morning/evening ritual,
   *  tiered 30/15/0% pricing + prepaid −5% checkout drawer). */
  ritualConcierge?: NadaConfig;
  /** Hal live Before/After proof stage + swipeable proof card deck
   *  (replaces the whole home: GPU scrubber, 4-card deck, duo bundle
   *  + prepaid −5% checkout drawer). */
  proofStage?: HalConfig;
  /** Naseej full-bleed digital runway + macro fabric swatch rail
   *  (replaces the whole home: fabric curtain wipe, length tailor
   *  135–155cm, set bundle + prepaid −5% checkout drawer). */
  runwayRail?: NaseejConfig;
  /** Chroma 3D tactile card-stack / swipe-to-buy + 180° flip checkout
   *  (replaces the whole home: fanned deck, swipe right = add, swipe
   *  left = skip, flip reveals specs + in-card checkout). */
  cardDeck?: ChromaConfig;
  /** Ard two-page architectural lookbook spread + page-turn (replaces
   *  the whole home: room scene + hotspot pins + room-scale visualizer
   *  + full-room bundle + prepaid −5% checkout sheet). */
  lookbookSpread?: ArdConfig;
  /** Numo interactive age milestone track + curated developmental box
   *  (replaces the whole home: 4-stage timeline, milestone box hero,
   *  gift-wrap upgrade + prepaid −5% checkout drawer). */
  milestoneTrack?: NumoConfig;
  /** VoltLab performance HUD + daily dosing stack timeline (replaces
   *  the whole home: goal switcher, macro telemetry, 3-stage timeline
   *  + 1/2-month stacks + prepaid −5% checkout drawer). */
  stackTimeline?: VoltLabConfig;
  /** Mihwar morphing Bento grid spotlight tiles (replaces the whole
   *  home: hero watch spotlight tile + in-place expanding tiles,
   *  category filter chips, watch+strap bundle + prepaid −5% checkout
   *  drawer, shared-cart tile quick-add + cart summary). */
  bentoGrid?: MihwarConfig;
  /** Nasaq editorial broadsheet (replaces the whole home: newspaper
   *  masthead + cover-story hero, complete-look bundle card, section
   *  columns, COD/prepaid checkout drawer with −5% prepaid). */
  broadsheet?: NasaqConfig;
  /** Kadr 35mm contact-sheet filmstrip + 2.5x inspection loupe
   *  (replaces the whole home: hero frame, 18-frame filmstrip,
   *  loupe inspector, 2 fixed kits + prepaid −5% checkout drawer). */
  filmstrip?: KadrConfig;
  /** Sabk aluminum luggage chapters + macro-zoom stage (replaces the
   *  whole home: finish/size configurator + 4 feature chapters on a
   *  macro-zoom stage + travel-set bundle + prepaid −5% checkout
   *  drawer). */
  luggageChapters?: SabkConfig;
  /** Fariq live 50/50 split-screen VS duel (replaces the whole home:
   *  two-contender duel hero + automatic winner highlighting +
   *  3–1 advantage score + differences-only toggle + swap sides +
   *  bundle (watch + strap + charger 3,790) + prepaid −5% checkout
   *  drawer). */
  vsDuel?: FariqConfig;
  /** Riwaq kinetic architectural ribbons (replaces the whole home:
   *  4 auto-scrolling ribbon sections in alternating directions +
   *  LUNA 01 hero pair bundle + prepaid −5% checkout, cart drawer
   *  with 1-step COD quick-order inside the component). */
  kineticRibbons?: RiwaqConfig;
  /** Sarh luxury espresso monolith configurator (replaces the whole
   *  home: 4-angle studio stage, finish/trim/edition switches, Barista
   *  kit bundle + prepaid −5% checkout drawer). */
  monolithConfigurator?: SarhConfig;
  /** Inferno artisan-pizza dark studio (replaces the whole home:
   *  floating-pizza hero with dual-slide headlines, heritage collage,
   *  ALL/SIGNATURE/CLASSIC menu grid, size/crust customizer modal +
   *  cart drawer with 1-step COD checkout). English-first: default
   *  storeLanguage 'en', header [EN/ع] pill flips to ar/RTL. */
  infernoPizza?: InfernoConfig;
}

/** Inferno (2026-12-15): customizer upcharges in EGP, owned by the
 *  component (storefront/InfernoPizza.tsx). */
export interface InfernoConfig {
  largeUpcharge: number;
  stuffedCrustUpcharge: number;
}

export const INFERNO_CONFIG: InfernoConfig = {
  largeUpcharge: 50,
  stuffedCrustUpcharge: 45,
};

const SET_HOTSPOTS: HotspotDef[] = [
  { x: 50, y: 9, label: 'كاب' },
  { x: 62, y: 44, label: 'هودي' },
  { x: 58, y: 79, label: 'كارجو' },
];

const SET_GROUPS: string[][] = [['هودي'], ['كارجو', 'بنطلون'], ['كاب', 'قبعة']];

export const TEMPLATE_FEATURES: Record<FeaturedTemplateId, TemplateFeatures> = {
  frame: {
    sizeCalculator: {
      table: FRAME_SIZE_TABLE,
      modelRefs: [
        { heightCm: 182, weightKg: 76, size: 'L' },
        { heightCm: 174, weightKg: 68, size: 'M' },
      ],
    },
    frontBack: true,
    storyRings: true,
    reels: true,
    cartResponsive: true,
    codQuickOrder: {
      qtyOptions: [{ qty: 1 }, { qty: 2, saveAmount: 250, freeShip: true }],
    },
    bundle: { kind: 'fixedCombo', groupA: ['هودي'], groupB: ['كارجو'], saveAmount: 260 },
    bundleBanner: {
      text: 'عرض الريلز: اطلب هودي + كارجو بـ 1,850 بدل 2,110 + شحن مجاني',
      cta: 'كوّن طقمك الآن',
      mode: 'add',
    },
    freeShippingThreshold: 1500,
    upsell: { title: 'كمل الطقم بسرعة', keywords: ['كاب', 'شراب', 'قبعة', 'جوارب'], maxPrice: 250 },
  },
  kaset: {
    frontBack: true,
    quickSize: true,
    lookbook: true,
    colorDots: true,
    bundle: { kind: 'pairFixed', keywords: ['تيشيرت'], pairPrice: 990, pairWas: 1160 },
    bundleBanner: {
      text: 'عرض باقة السكيت: اختار أي تيشيرتين جرافيك بـ 990 بدل 1,160 + شحن مجاني',
      cta: 'كوّن باقتك الآن',
      mode: 'scroll',
    },
  },
  set: {
    hotspots: SET_HOTSPOTS,
    outfitBuilder: true,
    bundle: { kind: 'allPiecesPercent', percent: 15, groups: SET_GROUPS },
    bundleBanner: {
      text: 'مش لاقي الطقم اللي في بالك؟ كوّن طقمك الخاص من 3 قطع واحصل على خصم 15% فوري',
      cta: 'ابدأ تكوين طقمك',
      mode: 'scroll',
    },
    stickyBuyBar: true,
    codQuickOrder: {},
    freeShippingThreshold: 999,
  },
  cero: {
    hoverScrub: true,
    frontBack: true,
    specChips: true,
    bundle: { kind: 'fixedCombo', groupA: ['هودي'], groupB: ['دينم', 'جينز'], saveAmount: 350 },
    bundleBanner: {
      text: 'باقة الدروب الكاملة — هودي + دينم باجي ووفر 350 ج.م',
      cta: 'أضف الباقة للسلة',
      mode: 'add',
    },
    countdown: true,
    countdownTitle: 'ينتهي عرض الدروب خلال',
    marquee: true,
    marqueeText: 'DROP 03 متاح الآن — شحن سريع 48 ساعة — معاينة قبل الدفع — استبدال مجاني للمقاس',
  },
  mada: {
    globalViewToggle: true,
    modelGarment: true,
    frontBack: true,
    sizeCalculator: {
      table: MADA_SIZE_TABLE,
      modelRefs: [
        { heightCm: 175, weightKg: 65, size: 'M' },
        { heightCm: 182, weightKg: 74, size: 'L', main: true },
        { heightCm: 188, weightKg: 86, size: 'XL' },
      ],
    },
    stickyBuyBar: true,
    cartResponsive: true,
    codQuickOrder: {},
    freeShippingThreshold: 1500,
    upsell: { title: 'أكمل الإطلالة', keywords: ['كاب', 'قبعة'], maxPrice: 350 },
    masonry: true,
  },
  kode: {
    countdown: true,
    countdownTitle: 'ينتهي الدروب خلال',
    marquee: true,
    marqueeText: 'DROP 04 LIVE NOW — كمية محدودة — الدفع عند الاستلام — شحن سريع 48 ساعة',
    quickSize: true,
    globalViewToggle: true,
    modelGarment: true,
    frontBack: true,
    sizeCalculator: { table: KODE_SIZE_TABLE },
    cartResponsive: true,
    bundle: { kind: 'fixedCombo', groupA: ['هودي'], groupB: ['كارجو'], saveAmount: 250 },
    bundleBanner: {
      text: 'كوّن طقمك هودي + كارجو ووفر 250 ج.م + شحن مجاني',
      cta: 'اطلب الطقم الآن',
      mode: 'add',
    },
    upsell: { title: 'كمل اللوك', keywords: ['كاب', 'شراب'], maxPrice: 200 },
  },
  volt: {
    bundle: {
      kind: 'qtyPercent',
      tiers: [
        { minQty: 2, percent: 20 },
        { minQty: 3, percent: 30 },
      ],
    },
    bundleBanner: {
      text: 'اشتري قطعتين واحصل على خصم إضافي 20% + شحن مجاني',
      cta: 'استفد بالعرض الآن',
      mode: 'scroll',
    },
    countdown: true,
    countdownTitle: 'ينتهي العرض خلال',
    colorDots: true,
    stickyBuyBar: true,
    cartResponsive: true,
    freeShippingThreshold: 999,
    upsell: { title: 'كمل تجربتك', keywords: ['جراب', 'كابل', 'شاحن', 'حافظة'], maxPrice: 200 },
    codQuickOrder: {
      qtyOptions: [
        { qty: 1 },
        { qty: 2, percent: 20, freeShip: true },
        { qty: 3, percent: 30, freeShip: true },
      ],
    },
  },
  kicks: {
    colorwaySwitcher: true,
    dealCalculator: true,
    quickSize: true,
    quickSizes: ['40', '41', '42', '43', '44', '45'],
    colorDots: true,
    bundle: { kind: 'secondHalf', keywords: ['سنيكرز', 'حذاء'], freeShip: true, gift: 'شراب هدية' },
    bundleBanner: {
      text: 'اشتري زوج واحصل على الثاني بنصف الثمن + شحن مجاني + شراب هدية',
      cta: 'شوف العرض',
      mode: 'scroll',
    },
    stickyBuyBar: true,
    cartResponsive: true,
    freeShippingThreshold: 1500,
    codQuickOrder: {
      // 2 pairs = 25% off the pair total (the price-agnostic form of
      // "second at half price": at 1,490 EGP that is 2,235, saving 745).
      qtyOptions: [
        { qty: 1 },
        { qty: 2, percent: 25, freeShip: true },
      ],
    },
  },
  teko: {
    bentoHero: true,
    filterPills: true,
    comparison: {
      title: 'تيكو ضد الشاحن العادي',
      rows: [
        { label: 'عدد الأجهزة', teko: '3 أجهزة بشاحن واحد', standard: 'شاحن لكل جهاز' },
        { label: 'قوة الشحن', teko: '25W شحن سريع', standard: '5W شحن بطيء' },
        { label: 'الحرارة', teko: 'شحن بارد وآمن', standard: 'يسخن أثناء الشحن' },
        { label: 'الكابلات', teko: 'بدون كابلات', standard: 'كابل لكل جهاز' },
        { label: 'السعر', teko: '890 ج.م بدل 1,390', standard: '1,390 ج.م بدون خصم' },
      ],
    },
    bundle: { kind: 'thirdHalf' },
    bundleBanner: {
      text: 'اشتري قطعتين وخد الثالثة بخصم 50% + شحن مجاني',
      cta: 'كوّن باقتك الآن',
      mode: 'scroll',
    },
    countdown: true,
    countdownTitle: 'ينتهي عرض الفلاش خلال',
    stickyBuyBar: true,
    cartResponsive: true,
    codQuickOrder: {
      qtyOptions: [
        { qty: 1 },
        { qty: 2 },
        { qty: 3, thirdHalf: true, freeShip: true },
      ],
    },
    freeShippingThreshold: 1500,
    upsell: { title: 'كمل باقتك', keywords: ['كابل', 'جراب', 'حافظة', 'شاحن'], maxPrice: 200 },
  },
  athar: {
    accordionBlinds: ATHAR_CONFIG,
    // Cart: 2+ bottles −300 + free shipping (the "automatic 2+ bottle
    // bundle discount"). Keywords match the 5 featured categories +
    // the 'عطور' pool top-up, never the Discovery Box ('عينات').
    bundle: {
      kind: 'qtySave',
      minQty: 2,
      saveAmount: 300,
      keywords: ['عود', 'عنبر', 'مسك', 'زعفران', 'حمضيات', 'عطور'],
      freeShip: true,
    },
    bundleBanner: {
      text: 'اشتري زجاجتين واحصل على بوكس 5 عينات مجاناً + شحن مجاني',
      cta: 'شوف العرض',
      mode: 'scroll',
    },
    // COD detail-sheet bundle: 2 bottles −450 (2 × Oud Noir 100ml =
    // 2,850) + free shipping. The sample box rides in the bundle card
    // copy; the saving itself is the flat 450.
    codQuickOrder: {
      qtyOptions: [
        { qty: 1 },
        { qty: 2, saveAmount: 450, freeShip: true },
      ],
    },
    freeShippingThreshold: 1500,
    upsell: { title: 'جرّب قبل ما تشتري', keywords: ['عينة', 'بوكس'], maxPrice: 290 },
  },
  diya: {
    dualTrack: DIYA_CONFIG,
    // Cart: 2+ pieces −400 + free insured shipping (the bedroom-set
    // deal, generalized: any 2 pieces). All 20 products are lighting
    // or home pieces, so no keywords needed.
    bundle: { kind: 'qtySave', minQty: 2, saveAmount: 400, freeShip: true },
    bundleBanner: {
      text: 'طقم غرفة النوم: قطعتين بـ 4,580 بدل 4,980 + شحن مؤمّن مجاني',
      cta: 'شوف الطقم',
      mode: 'scroll',
    },
    // COD takeover bundle: 2 pieces −400 (2 × Qamar = 4,580) + free
    // insured shipping.
    codQuickOrder: {
      qtyOptions: [
        { qty: 1 },
        { qty: 2, saveAmount: 400, freeShip: true },
      ],
    },
    freeShippingThreshold: 2000,
  },
  madar: {
    galleryDock: MADAR_CONFIG,
    // Cart: 2 frames, second 35% off = flat −595 (1,690 + 1,690×0.65
    // = 2,785). Keywords match the 8 frames only ('مدار'), never the
    // care kit and never the pool top-up watches ('ساعات ونظارات').
    bundle: {
      kind: 'qtySave',
      minQty: 2,
      saveAmount: 595,
      keywords: ['مدار'],
      freeShip: true,
    },
    bundleBanner: {
      text: 'إطارين بسعر إطار ونص: الثاني بخصم 35% — 2,785 بدل 3,380 + شحن مجاني',
      cta: 'شوف الإطارات',
      mode: 'scroll',
    },
    // COD preview-modal bundle: 2 frames −595 + free shipping — the
    // same flat saving as the cart rule, so cart and COD agree.
    codQuickOrder: {
      qtyOptions: [
        { qty: 1 },
        { qty: 2, saveAmount: 595, freeShip: true },
      ],
    },
    freeShippingThreshold: 2000,
    upsell: { title: 'حماية كاملة لنظارتك', keywords: ['عناية', 'جراب'], maxPrice: 180 },
  },
  nawah: {
    archiveTable: NAWAH_CONFIG,
    // Cart: keyboard + coiled cable combo −150 (3,450 + 490 = 3,940
    // − 150 = 3,790). fixedCombo: one line matching 'كيبورد' + one
    // matching 'كابل'. The COD bundle is a 2-line keyboard+cable
    // order with totalOverride 3,790 — never a qty-2 option.
    bundle: { kind: 'fixedCombo', groupA: ['كيبورد'], groupB: ['كابل'], saveAmount: 150 },
    bundleBanner: {
      text: 'كيبورد K75 + كابل Coiled بـ 3,790 بدل 3,940 + شحن مجاني',
      cta: 'شوف الكيبورد',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  port: {
    studioOS: PORT_CONFIG,
    // Cart: Z1 mouse + glass mousepad combo −450 (2,890 + 1,050 =
    // 3,940 − 450 = 3,490). fixedCombo: one line matching 'Z1' (not
    // X2) + one matching 'ماوس باد'. The COD bundle is a 2-line
    // Z1+pad order with totalOverride 3,490 — never a qty-2 option.
    bundle: { kind: 'fixedCombo', groupA: ['Z1'], groupB: ['ماوس باد'], saveAmount: 450 },
    bundleBanner: {
      text: 'باقة البرو: ماوس Z1 + ماوس باد جلاس بـ 3,490 بدل 3,940 + شحن مجاني',
      cta: 'شوف الباقة',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
    upsell: { title: 'ثبات كامل للماوس', keywords: ['جريب'], maxPrice: 190 },
  },
  meter: {
    studioOSLight: METER_CONFIG,
    // NO price-changing 'bundle' rule on purpose: hoodie + cargo at
    // catalog prices already sum to the 1,890 bundle pay-total; the
    // −250 is vs. the 2,140 list total (cargo originalPrice 950). A
    // fixedCombo −250 would charge 1,640 and undercharge by 250. The
    // component owns the bundle math (lines + totalOverride 1,890 +
    // −250 tag vs. list). See the Meter config comment above.
    // The qtySave rule below changes NO price (saveAmount 0 →
    // spreadDiscount returns the lines untouched, discount 0). It
    // exists ONLY to set bundleResult.freeShipping when the outfit
    // pair is in the cart, so the parent's shippingFee (0) matches
    // the bundle's free-shipping promise — otherwise an 1,890
    // outfit-only cart (below the 2,000 threshold) would show
    // "الشحن: 50" in the component's breakdown. Edge accepted:
    // matchesKeywords is ANY-match, so 2 units across the hoodie /
    // cargo keywords (e.g. 2 cargos) also trigger it.
    bundle: { kind: 'qtySave', minQty: 2, saveAmount: 0, keywords: ['هودي', 'كارجو'], freeShip: true },
    bundleBanner: {
      text: 'باقة الطقم: هودي + كارجو باجي بـ 1,890 بدل 2,140 + شحن مجاني',
      cta: 'شوف الباقة',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  safo: {
    spatialCanvas: SAFO_CONFIG,
    // NO 'bundle' rule on purpose: the routine is a fixed 3-product
    // combo (serum C + cream + gua sha = 1,290 − 210 = 1,080) and no
    // BundleRule kind covers it. The component owns the bundle math
    // (3 lines + totalOverride 1,080 + −210 tag vs. list).
    bundleBanner: {
      text: 'روتين النضارة الكامل: سيروم C + كريم + غوا شا بـ 1,080 بدل 1,290 + شحن مجاني',
      cta: 'شوف الروتين',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  rashfa: {
    dispenserBox: RASHFA_CONFIG,
    // NO 'bundle' rule on purpose: the box free-item engine
    // (bonus-slot free — see RASHFA_CONFIG) is owned by the
    // component; it is not a standard bundle kind, and the
    // prepaid −5% discount lives in the checkout drawer.
    bundleBanner: {
      text: 'جمّع بوكس 4 قطع والقطعة الـ 4 مجاناً + شحن مجاني',
      cta: 'ابدأ التجميع',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  nada: {
    ritualConcierge: NADA_CONFIG,
    // NO 'bundle' rule on purpose: the tiered ritual math (30/15/0%
    // by included steps + prepaid −5%) is owned by the component
    // via nadaRitualTotal(); no BundleRule kind covers it.
    bundleBanner: {
      text: 'روتينك الكامل 3 خطوات بخصم 30% — شخّص بشرتك واطلب روتينك',
      cta: 'شخّص روتينك',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  hal: {
    proofStage: HAL_CONFIG,
    // NO 'bundle' rule on purpose: the duo (2 × 790 → 1,350) is
    // owned by the component; prepaid −5% lives in the drawer.
    bundleBanner: {
      text: 'جرّب قبل ما تشتري: اسحب وشوف الفرق — عرض البيتين 1,350 بدل 1,580',
      cta: 'شوف الإثبات',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  naseej: {
    runwayRail: NASEEJ_CONFIG,
    // NO 'bundle' rule on purpose: the complete-set price (2,690)
    // is owned by the component; prepaid −5% lives in the drawer.
    bundleBanner: {
      text: 'طقم كامل: العباية + فستان حرير + طرحة بـ 2,690 بدل 3,000 + شحن مجاني',
      cta: 'شوف الطقم',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  chroma: {
    cardDeck: CHROMA_CONFIG,
    // NO 'bundle' rule on purpose: the hero bundle (1,790) is owned
    // by the flipped card face; prepaid −5% lives there too.
    bundleBanner: {
      text: 'اسحب يمين تضيف للسلة — سماعة + ستاند RGB بـ 1,790 بدل 2,040',
      cta: 'جرّب الكروت',
      mode: 'scroll',
    },
    freeShippingThreshold: 1500,
  },
  ard: {
    lookbookSpread: ARD_CONFIG,
    // NO 'bundle' rule on purpose: full-room bundles are fixed
    // prices owned by the component; prepaid −5% lives in the sheet.
    bundleBanner: {
      text: 'اشترِ الغرفة كاملة بخصم 15% — طاولة LUNA بـ 6,850 بدل 8,200',
      cta: 'قلّب المجلة',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  numo: {
    milestoneTrack: NUMO_CONFIG,
    // NO 'bundle' rule on purpose: milestone boxes are fixed prices
    // owned by the component; the +100 gift upgrade + prepaid −5%
    // live in the drawer.
    bundleBanner: {
      text: 'بوكس مرحلة طفلك كامل — وفّر حتى 400 ج.م + تغليف هدية باسم الطفل',
      cta: 'اختار المرحلة',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  voltlab: {
    stackTimeline: VOLTLAB_CONFIG,
    // NO 'bundle' rule on purpose: stack prices are fixed per goal
    // (25% off) and owned by the component; prepaid −5% lives in
    // the drawer.
    bundleBanner: {
      text: 'ستاك التضخيم الكامل بخصم 25% — 2,100 بدل 2,800 + شيكر هدية',
      cta: 'كوّن ستاكك',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  mihwar: {
    bentoGrid: MIHWAR_CONFIG,
    // NO 'bundle' rule on purpose: the watch+strap bundle (3,850 →
    // 3,590) is owned by the component; prepaid −5% lives in the drawer.
    bundleBanner: {
      text: 'باقة مِحور: الساعة التيتانيوم + الحزام الجلدي بـ 3,590 بدل 3,850 — دوس على أي بلاطة عشان تكبّرها',
      cta: 'شوف الباقة',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  nasaq: {
    broadsheet: NASAQ_CONFIG,
    // NO 'bundle' rule on purpose: the complete-look bundle (4,131) is
    // a fixed 3-piece price owned by the component via
    // nasaqBundleTotal(); prepaid −5% lives in the drawer.
    bundleBanner: {
      text: 'الإطلالة الكاملة: المعطف + السويتر + السكارف بـ 4,131 بدل 4,860 + شحن مجاني',
      cta: 'شوف الإطلالة',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  kadr: {
    filmstrip: KADR_CONFIG,
    // NO 'bundle' rule on purpose: the two fixed kits (NOIR 3,150 /
    // INDIGO 2,490) are owned by the component; prepaid −5% lives in
    // the drawer.
    bundleBanner: {
      text: 'طقم الكادر: جاكيت + تيشيرت ثقيل — وفّر حتى 350 ج.م + خصم 5% للدفع المسبق',
      cta: 'شوف الطقم',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  sabk: {
    luggageChapters: SABK_CONFIG,
    // NO 'bundle' rule on purpose: the set math (11,900 vs list
    // 13,500 + prepaid −5%) is owned by the component via
    // prepaidPrice(); no BundleRule kind covers a 2-size bundle
    // whose second line has no product entry.
    bundleBanner: {
      text: 'طقم السفر الكامل: 55 + 70 سم بـ 11,900 بدل 13,500 — وفّر 1,600',
      cta: 'شوف الطقم',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  fariq: {
    vsDuel: FARIQ_CONFIG,
    // NO 'bundle' rule on purpose: the bundle (3,790, save 280) is
    // owned by the component; prepaid −5% lives in the drawer.
    bundleBanner: {
      text: 'المواجهة محسومة 3–1 لألترا برو — باقة المواجهة 3,790 بدل 4,070',
      cta: 'شوف الباقة',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  riwaq: {
    kineticRibbons: RIWAQ_CONFIG,
    // NO 'bundle' rule on purpose: the LUNA 01 pair deal (2 × 2,450
    // → 4,450) is owned by the component; prepaid −5% lives in the
    // hero card / cart drawer.
    bundleBanner: {
      text: 'عرض زوج LUNA 01: قطعتان بـ 4,450 بدل 4,900 + شحن مجاني — وشرائط رِواق تتحرك',
      cta: 'اطلب الزوج الآن',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  sarh: {
    monolithConfigurator: SARH_CONFIG,
    // NO 'bundle' rule on purpose: the Barista kit (machine + grinder
    // + tamper, list − 1,200) + prepaid −5% are owned by the component;
    // no BundleRule kind covers a configurator kit.
    bundleBanner: {
      text: 'كوّن ماكينتك: أخضر ملكي أو أبيض رخامي أو أسود مطفي — طقم الباريستا وفّر 1,200',
      cta: 'كوّن ماكينتك',
      mode: 'scroll',
    },
    freeShippingThreshold: 2000,
  },
  inferno: {
    infernoPizza: INFERNO_CONFIG,
    // NO 'bundle' rule: size/crust upcharges are owned by the
    // component's customizer; the shared cart carries the adjusted
    // unit price per line.
    bundleBanner: {
      text: 'عجينة مخمرة 72 ساعة من فرن الطوب — اطلب بيتزاك دلوقتي',
      cta: 'شوف المنيو',
      mode: 'scroll',
    },
    freeShippingThreshold: 1000,
  },
};

/**
 * Feature lookup by template id. Tolerant by design: unknown ids (the
 * 186 existing templates, or an id the data agent has not added yet)
 * return undefined and every caller treats that as "no features".
 */
export function getTemplateFeatures(
  templateId: string | undefined | null,
): TemplateFeatures | undefined {
  if (!templateId) return undefined;
  return (TEMPLATE_FEATURES as Record<string, TemplateFeatures>)[templateId];
}
