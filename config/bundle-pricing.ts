// Bundle pricing + template free-shipping thresholds (DB-12,
// 2026-12-16). CANONICAL shared rules: the storefront display
// (src/components/templateFeatures.ts re-exports applyBundlePricing
// from here) and the server checkout (api/_lib/store-order-core.ts
// priceOrder) MUST price a cart identically, so the rule table and
// the math live in config/ where both bundles can import them —
// exactly like config/newsletter-promo.ts. Before this, the client
// displayed bundle-discounted / free-shipping totals while the
// server charged full price + shipping (total mismatch at payment).
//
// TEMPLATE_BUNDLE_RULES mirrors TEMPLATE_FEATURES[*].bundle and
// TEMPLATE_FREE_SHIPPING_THRESHOLDS mirrors the effective client
// threshold (studioData eo.freeShippingThreshold ?? features
// freeShippingThreshold) as of 2026-12-16. When a template's bundle
// or threshold changes in templateFeatures/studioData, change it
// HERE too (templateFeatures reads its bundle from this table).

export type BundleRule =
  /** Volt: discount % by total eligible quantity in the cart. */
  | { kind: 'qtyPercent'; tiers: { minQty: number; percent: number }[]; keywords?: string[] }
  /** Kaset: any 2 eligible tees for a fixed pair price. */
  | { kind: 'pairFixed'; keywords: string[]; pairPrice: number; pairWas: number }
  /** Cero / Kode / Frame: one item from each group saves a fixed amount. */
  | { kind: 'fixedCombo'; groupA: string[]; groupB: string[]; saveAmount: number }
  /** Set: 15% when the cart holds one piece from every group. */
  | { kind: 'allPiecesPercent'; percent: number; groups: string[][] }
  /** Kicks: every 2nd eligible unit is half price. */
  | { kind: 'secondHalf'; keywords?: string[]; freeShip?: boolean; gift?: string }
  /** Teko: buy 2, get the 3rd eligible unit (cheapest first) at 50% off. */
  | { kind: 'thirdHalf'; keywords?: string[] }
  /** Athar / Diya / Madar / Meter: flat saving at minQty eligible units. */
  | { kind: 'qtySave'; minQty: number; saveAmount: number; keywords?: string[]; freeShip?: boolean };

export interface BundleLine {
  name: string;
  category: string;
  price: number;
  quantity: number;
  /** Cart line product id (client) — COD qty-offer grouping. */
  id?: string;
  /** Priced line product id (server) — COD qty-offer grouping. */
  productId?: string;
}

/** COD quick-order quantity offer (product-page 1-step form).
 *  CANONICAL table below: templateFeatures codQuickOrder.qtyOptions
 *  reads it, CodQuickOrder displays codQtyOptionTotal() of it, and
 *  applyBundlePricing() honours the same offer as a candidate in
 *  cart + server checkout — one offer, three surfaces, zero drift.
 *  Before this the COD form promised savings/free shipping the
 *  server never charged (frame −250, athar −450 vs cart −300,
 *  volt/teko free shipping below the template threshold). */
export interface CodQtyOption {
  qty: number;
  saveAmount?: number;
  percent?: number;
  thirdHalf?: boolean;
  freeShip?: boolean;
}

export const TEMPLATE_COD_QTY_OPTIONS: Record<string, CodQtyOption[]> = {
  frame: [{ qty: 1 }, { qty: 2, saveAmount: 250, freeShip: true }],
  volt: [
    { qty: 1 },
    { qty: 2, percent: 20, freeShip: true },
    { qty: 3, percent: 30, freeShip: true },
  ],
  kicks: [{ qty: 1 }, { qty: 2, percent: 25, freeShip: true }],
  teko: [{ qty: 1 }, { qty: 2 }, { qty: 3, thirdHalf: true, freeShip: true }],
  athar: [{ qty: 1 }, { qty: 2, saveAmount: 450, freeShip: true }],
  diya: [{ qty: 1 }, { qty: 2, saveAmount: 400, freeShip: true }],
  madar: [{ qty: 1 }, { qty: 2, saveAmount: 595, freeShip: true }],
};

export const codQtyOptionsForTemplate = (
  templateId: string,
): CodQtyOption[] | undefined =>
  TEMPLATE_COD_QTY_OPTIONS[templateId.trim().toLowerCase()];

/** Total for a COD qty option. Mirrors lib/codShipping
 *  qtyOptionTotal EXACTLY (same rounding order) — the COD form
 *  displays that helper, cart/server price through this one. */
export function codQtyOptionTotal(unitPrice: number, option: CodQtyOption): number {
  let total = unitPrice * option.qty;
  if (option.thirdHalf) total = Math.round(unitPrice * (option.qty - 0.5));
  else if (option.percent) total = Math.round(total * (1 - option.percent / 100));
  if (option.saveAmount) total -= option.saveAmount;
  return Math.max(0, total);
}

export interface BundleResult<T extends BundleLine = BundleLine> {
  /** Cart lines with discounted unit prices (the order total source). */
  lines: T[];
  /** Total discount in EGP (0 when nothing applied). */
  discount: number;
  /** Human line for the cart / order notes (undefined when not applied). */
  label?: string;
  applied: boolean;
  /** The deal itself grants free shipping (Kicks 2-pair deal). */
  freeShipping?: boolean;
}

export const TEMPLATE_BUNDLE_RULES: Record<string, BundleRule> = {
  frame: { kind: 'fixedCombo', groupA: ['هودي'], groupB: ['كارجو'], saveAmount: 260 },
  kaset: { kind: 'pairFixed', keywords: ['تيشيرت'], pairPrice: 990, pairWas: 1160 },
  set: {
    kind: 'allPiecesPercent',
    percent: 15,
    groups: [['هودي'], ['كارجو', 'بنطلون'], ['كاب', 'قبعة']],
  },
  cero: { kind: 'fixedCombo', groupA: ['هودي'], groupB: ['دينم', 'جينز'], saveAmount: 350 },
  kode: { kind: 'fixedCombo', groupA: ['هودي'], groupB: ['كارجو'], saveAmount: 250 },
  volt: {
    kind: 'qtyPercent',
    tiers: [
      { minQty: 2, percent: 20 },
      { minQty: 3, percent: 30 },
    ],
  },
  kicks: { kind: 'secondHalf', keywords: ['سنيكرز', 'حذاء'], freeShip: true, gift: 'شراب هدية' },
  teko: { kind: 'thirdHalf' },
  athar: {
    kind: 'qtySave',
    minQty: 2,
    saveAmount: 300,
    keywords: ['عود', 'عنبر', 'مسك', 'زعفران', 'حمضيات', 'عطور'],
    freeShip: true,
  },
  diya: { kind: 'qtySave', minQty: 2, saveAmount: 400, freeShip: true },
  madar: { kind: 'qtySave', minQty: 2, saveAmount: 595, keywords: ['مدار'], freeShip: true },
  nawah: { kind: 'fixedCombo', groupA: ['كيبورد'], groupB: ['كابل'], saveAmount: 150 },
  port: { kind: 'fixedCombo', groupA: ['Z1'], groupB: ['ماوس باد'], saveAmount: 450 },
  meter: { kind: 'qtySave', minQty: 2, saveAmount: 0, keywords: ['هودي', 'كارجو'], freeShip: true },
};

/** Effective template free-shipping threshold (EGP, bundle-discounted
 *  subtotal). Merchant merchantSettings.freeShippingThreshold is a
 *  separate, additional gate resolved by the shipping settings. */
export const TEMPLATE_FREE_SHIPPING_THRESHOLDS: Record<string, number> = {
  'all-store': 500,
  'bayti-living': 1000,
  frame: 1500,
  set: 999,
  mada: 1500,
  volt: 999,
  kicks: 1500,
  teko: 1500,
  athar: 1500,
  diya: 2000,
  madar: 2000,
  nawah: 2000,
  port: 2000,
  meter: 2000,
  safo: 2000,
  rashfa: 2000,
  nada: 2000,
  hal: 2000,
  naseej: 2000,
  chroma: 1500,
  ard: 2000,
  numo: 2000,
  voltlab: 2000,
  mihwar: 2000,
  nasaq: 2000,
  kadr: 2000,
  sabk: 2000,
  fariq: 2000,
  riwaq: 2000,
  sarh: 2000,
  'summer-shorts': 500,
  'active-wear': 1500,
  'pet-world': 5000,
  'rose-beauty': 2000,
  'burger-house': 500,
  'home-atelier': 3000,
  'shawarma-spot': 300,
  inferno: 1000,
  monolith: 1000,
  atelier: 2500,
  stride: 1500,
  nexus: 3000,
  aether: 1500,
  chrono: 5000,
  'void-raw': 1500,
  'kutla-studio': 1800,
  'noise-street': 1400,
  mariela: 1500,
  'blazity-ecommerce-vercel': 2000,
  goemart: 500,
  magicmart: 1000,
};

export const bundleRuleForTemplate = (
  templateId: string,
): BundleRule | undefined => TEMPLATE_BUNDLE_RULES[templateId.trim().toLowerCase()];

export const freeShippingThresholdForTemplate = (
  templateId: string,
): number | undefined =>
  TEMPLATE_FREE_SHIPPING_THRESHOLDS[templateId.trim().toLowerCase()];

const safeNonNeg = (v: number): number =>
  Number.isFinite(v) ? Math.max(0, v) : 0;
const safePct = (v: number): number => Math.min(100, safeNonNeg(v));

export const matchesBundleKeywords = (
  p: { name: string; category: string },
  keywords: string[],
): boolean => {
  const hay = `${p.name} ${p.category}`.toLowerCase();
  return keywords.some((k) => hay.includes(k.toLowerCase()));
};

/** Spread a total discount across lines, proportional to line
 *  totals, integer EGP shares with remainder on the last line.
 *  Unit price stays EXACT (fractional when needed) so line totals
 *  sum to subtotal−discount to the piastre. */
export function spreadDiscount<T extends BundleLine>(
  lines: T[],
  indices: number[],
  totalDiscount: number,
): T[] {
  const discount = safeNonNeg(totalDiscount);
  if (indices.length === 0 || discount <= 0) return lines;
  const out = lines.map((l) => ({ ...l }));
  const lineTotalOf = (i: number) =>
    safeNonNeg(out[i]?.price ?? 0) * Math.floor(safeNonNeg(out[i]?.quantity ?? 0));
  const totals = indices.map(lineTotalOf);
  const sum = totals.reduce((a, b) => a + b, 0);
  if (sum <= 0) return lines;
  const capped = Math.min(Math.round(discount), Math.round(sum));
  let remaining = capped;
  indices.forEach((idx, k) => {
    const line = out[idx];
    if (!line) return;
    const qty = Math.max(1, Math.floor(safeNonNeg(line.quantity)));
    const lineTotal = lineTotalOf(idx);
    let share =
      k === indices.length - 1
        ? remaining
        : Math.round((capped * lineTotal) / sum);
    share = Math.max(0, Math.min(share, lineTotal, remaining));
    remaining -= share;
    line.price = safeNonNeg((lineTotal - share) / qty);
  });
  return out;
}

/**
 * Apply a bundle rule to cart lines. Returns NEW lines with discounted
 * unit prices — display, checkout items and the charged order total
 * all read these lines, on client and server alike.
 */
function applyBundleRule<T extends BundleLine>(
  items: T[],
  rule: BundleRule | undefined,
): BundleResult<T> {
  const base: BundleResult<T> = { lines: items, discount: 0, applied: false };
  if (!rule || items.length === 0) return base;
  const lineTotal = (l: T) => l.price * l.quantity;

  if (rule.kind === 'qtyPercent') {
    const eligible = rule.keywords
      ? items.filter((l) => matchesBundleKeywords(l, rule.keywords ?? []))
      : items;
    const qty = eligible.reduce((s, l) => s + l.quantity, 0);
    const tier = [...rule.tiers]
      .sort((a, b) => b.minQty - a.minQty)
      .find((t) => qty >= t.minQty);
    if (!tier) return base;
    // Exact-total rounding (not per-unit): total = round(subtotal ×
    // (1−pct)) — identical to the COD form's qtyOptionTotal, so a
    // 501×3 volt cart is 1,052 on every surface, never 1,053.
    const idx = items
      .map((l, i) => ({ l, i }))
      .filter(({ l }) => !rule.keywords || matchesBundleKeywords(l, rule.keywords ?? []))
      .map(({ i }) => i);
    const eligibleTotal = idx.reduce((sum, i) => sum + lineTotal(items[i] as T), 0);
    const discount =
      eligibleTotal - Math.round(eligibleTotal * (1 - safePct(tier.percent) / 100));
    const lines = spreadDiscount(items, idx, discount);
    return { lines, discount, label: `خصم باقة ${tier.percent}%`, applied: discount > 0 };
  }

  if (rule.kind === 'pairFixed') {
    const idx = items
      .map((l, i) => ({ l, i }))
      .filter(({ l }) => matchesBundleKeywords(l, rule.keywords))
      .map(({ i }) => i);
    const count = idx.reduce((s, i) => s + (items[i]?.quantity ?? 0), 0);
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
    const idxA = items.map((l, i) => ({ l, i })).filter(({ l }) => matchesBundleKeywords(l, rule.groupA)).map(({ i }) => i);
    const idxB = items.map((l, i) => ({ l, i })).filter(({ l }) => matchesBundleKeywords(l, rule.groupB)).map(({ i }) => i);
    const qtyA = idxA.reduce((s, i) => s + (items[i]?.quantity ?? 0), 0);
    const qtyB = idxB.reduce((s, i) => s + (items[i]?.quantity ?? 0), 0);
    const pairs = Math.min(qtyA, qtyB);
    if (pairs <= 0) return base;
    const discount = pairs * rule.saveAmount;
    const lines = spreadDiscount(items, [...new Set([...idxA, ...idxB])], discount);
    return { lines, discount, label: `خصم باقة ${rule.saveAmount} ج.م`, applied: discount > 0 };
  }

  if (rule.kind === 'secondHalf') {
    let discount = 0;
    const lines = items.map((l) => {
      const eligible = !rule.keywords || matchesBundleKeywords(l, rule.keywords);
      if (!eligible) return l;
      const pairs = Math.floor(l.quantity / 2);
      if (pairs <= 0) return l;
      // Floor: odd unit price 1,491 ×2 totals 2,237 — the COD
      // form's round(2×price×0.75) — never a fractional .5 total.
      const lineDiscount = Math.floor((pairs * l.price) / 2);
      discount += lineDiscount;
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
      .filter(({ l }) => !rule.keywords || matchesBundleKeywords(l, rule.keywords))
      .map(({ i }) => i);
    const units: number[] = [];
    idx.forEach((i) => {
      const item = items[i];
      if (item) for (let q = 0; q < item.quantity; q++) units.push(item.price);
    });
    units.sort((a, b) => a - b);
    let discount = 0;
    for (let k = 0; k + 2 < units.length; k += 3) discount += (units[k] ?? 0) / 2;
    if (discount <= 0) return base;
    // Floor matches COD round(price×2.5) on odd prices (891×3 →
    // 2,228 everywhere, never 2,227 in cart vs 2,228 in COD).
    const rounded = Math.floor(discount);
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
      .filter(({ l }) => !rule.keywords || matchesBundleKeywords(l, rule.keywords))
      .map(({ i }) => i);
    const qty = idx.reduce((s, i) => s + (items[i]?.quantity ?? 0), 0);
    if (qty < rule.minQty) return base;
    const lines = spreadDiscount(items, idx, rule.saveAmount);
    const discount = items.reduce((s, l) => s + lineTotal(l), 0) - lines.reduce((s, l) => s + lineTotal(l), 0);
    return {
      lines,
      discount,
      label: rule.saveAmount > 0 ? `خصم باقة ${rule.saveAmount} ج.م${rule.freeShip ? ' + شحن مجاني' : ''}` : 'شحن مجاني للطقم',
      applied: discount > 0 || rule.freeShip === true,
      freeShipping: rule.freeShip === true,
    };
  }

  // allPiecesPercent (Set): percent on the first line of each group,
  // only when every group is represented in the cart.
  const firstIdxPerGroup: number[] = [];
  for (const group of rule.groups) {
    const idx = items.findIndex((l) => matchesBundleKeywords(l, group));
    if (idx === -1) return base;
    firstIdxPerGroup.push(idx);
  }
  const groupIdx = [...new Set(firstIdxPerGroup)];
  const groupTotal = groupIdx.reduce((sum, i) => sum + lineTotal(items[i] as T), 0);
  const discount =
    groupTotal - Math.round(groupTotal * (1 - safePct(rule.percent) / 100));
  const lines = spreadDiscount(items, groupIdx, discount);
  return {
    lines,
    discount,
    label: `خصم الطقم الكامل ${rule.percent}%`,
    applied: discount > 0,
  };
}

/**
 * Apply the template's bundle rule AND its COD qty offer (when the
 * caller passes codQtyOptionsForTemplate(templateId)) and keep the
 * better discount — free shipping from either. The COD form offers
 * the qty deal on a single product; cart + server must charge that
 * same deal for the same goods or the displayed COD total is a lie
 * at payment. Candidate eligibility mirrors the COD form exactly:
 * one product (grouped across variant lines), exact option qty,
 * one unit price. Discounts never stack: max(bundle, COD offer).
 */
export function applyBundlePricing<T extends BundleLine>(
  items: T[],
  rule: BundleRule | undefined,
  codOffers?: CodQtyOption[],
): BundleResult<T> {
  const bundle = applyBundleRule(items, rule);
  if (!codOffers || items.length === 0) return bundle;
  const groups = new Map<string, number[]>();
  items.forEach((line, i) => {
    const key = line.id ?? line.productId ?? `${line.name}|${line.category}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  let best: BundleResult<T> | null = null;
  for (const indices of groups.values()) {
    const qty = indices.reduce((sum, i) => sum + (items[i]?.quantity ?? 0), 0);
    const prices = new Set(indices.map((i) => items[i]?.price));
    if (prices.size !== 1) continue;
    const unitPrice = items[indices[0] as number]?.price ?? 0;
    for (const option of codOffers) {
      if (option.qty <= 1 || option.qty !== qty) continue;
      const discount = qty * unitPrice - codQtyOptionTotal(unitPrice, option);
      if (discount <= 0 && !option.freeShip) continue;
      const candidate: BundleResult<T> = {
        lines: spreadDiscount(items, indices, Math.max(0, discount)),
        discount: Math.max(0, discount),
        label:
          discount > 0
            ? `خصم كمية ${Math.round(discount)} ج.م${option.freeShip ? ' + شحن مجاني' : ''}`
            : 'شحن مجاني',
        applied: true,
        freeShipping: option.freeShip === true,
      };
      if (!best || candidate.discount > best.discount) best = candidate;
    }
  }
  if (!best) return bundle;
  const winner = best.discount > bundle.discount ? best : bundle;
  const freeShipping = bundle.freeShipping === true || best.freeShipping === true;
  return {
    ...winner,
    applied: winner.applied || freeShipping,
    freeShipping,
    label:
      freeShipping && winner.label && !winner.label.includes('شحن مجاني')
        ? `${winner.label} + شحن مجاني`
        : winner.label,
  };
}
