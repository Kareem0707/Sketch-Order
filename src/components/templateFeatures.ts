// ---------------------------------------------------------------------------
// templateFeatures — SHARED storefront features for the 9 new templates
// (frame, kaset, set, cero, mada, kode, volt, kicks, teko). Built once,
// wired per template — never duplicated per template.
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

import type { CartItem, CustomProduct } from '../types';

export type FeaturedTemplateId =
  | 'frame'
  | 'kaset'
  | 'set'
  | 'cero'
  | 'mada'
  | 'kode'
  | 'volt'
  | 'kicks'
  | 'teko';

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
  | { kind: 'thirdHalf'; keywords?: string[] };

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

/** Spread a total discount across lines, proportional to line totals,
 *  integer EGP, remainder on the last line — so the sum is exact. */
function spreadDiscount(
  lines: CartItem[],
  indices: number[],
  totalDiscount: number,
): CartItem[] {
  if (indices.length === 0 || totalDiscount <= 0) return lines;
  const out = lines.map((l) => ({ ...l }));
  const totals = indices.map((i) => out[i].price * out[i].quantity);
  const sum = totals.reduce((a, b) => a + b, 0);
  if (sum <= 0) return lines;
  let remaining = totalDiscount;
  indices.forEach((idx, k) => {
    const line = out[idx];
    const lineTotal = line.price * line.quantity;
    let share =
      k === indices.length - 1
        ? remaining
        : Math.round((totalDiscount * lineTotal) / sum);
    share = Math.min(share, lineTotal);
    remaining -= share;
    const unitDiscount = share / line.quantity;
    line.price = Math.max(0, Math.round(line.price - unitDiscount));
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
      return hit ? { ...l, price: Math.round(l.price * (1 - tier.percent / 100)) } : l;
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
      ? { ...l, price: Math.round(l.price * (1 - rule.percent / 100)) }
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

/** COD shipping: 50 EGP unless free shipping is reached / included. */
export function codShipping(
  subtotal: number,
  freeShippingThreshold: number | undefined,
  freeShipIncluded = false,
): number {
  if (subtotal <= 0) return 0;
  if (freeShipIncluded) return 0;
  if (freeShippingThreshold && freeShippingThreshold > 0 && subtotal >= freeShippingThreshold) return 0;
  return 50;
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
}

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
    freeShippingThreshold: 999,
    upsell: { title: 'كمل باقتك', keywords: ['كابل', 'جراب', 'حافظة', 'شاحن'], maxPrice: 200 },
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
