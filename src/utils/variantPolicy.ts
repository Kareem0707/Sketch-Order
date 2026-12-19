// ---------------------------------------------------------------------------
// VariantPolicy — which variant selector (if any) a product may show.
//
// Single source of truth for every storefront surface (Special /
// paradigm / standard cards, quick-add sheets, quick-view/details,
// product page, cart lines). The defect this kills: brand-preview /
// merge paths stamp a generic sizes: ['M','L','XL'] onto EVERY
// product, so a burger, a phone and a perfume all rendered apparel
// size pills. Rendering therefore never trusts `sizes` blindly —
// options are resolved through this policy:
//
//   none     — default for every non-apparel niche (food,
//              electronics, beauty, jewelry, watches, general,
//              plants/home, books, kids toys, pets, handmade,
//              car, digital, bags/accessories, supplements…).
//              No pills, direct add-to-cart with size ''.
//   apparel  — fashion niche / garment product: letter sizes.
//   shoe     — footwear niche / shoe product only: EU numbers.
//              Bags and accessories inside a footwear store: none.
//   volume   — perfumes (and fragrance): مل volumes.
//   portion  — food ONLY when the merchant explicitly supplied
//              domain options (وسط/كبير/عائلي/قطع/كجم…), never
//              M/L/XL letters on food.
//   custom   — explicit merchant/user variants in a domain shape
//              (storage GB, ring numbers, سنجل/دبل, weights…).
//
// Explicit-toggle contract: a caller that KNOWS the merchant entered
// the variants (editor toggle / user variants) passes
// `explicitVariants: true`; domain-shaped options then survive even
// in a none niche. Letter sizes are still apparel-only and shoe
// numbers footwear-only — those two shapes are exactly the injected
// defaults, so they are never treated as merchant intent outside
// their domain.
// ---------------------------------------------------------------------------

export type VariantPolicyKind =
  | 'none'
  | 'apparel'
  | 'shoe'
  | 'volume'
  | 'portion'
  | 'custom';

export interface VariantPolicyProduct {
  name?: string | null;
  title?: string | null;
  category?: string | null;
  sizes?: readonly string[] | null;
}

export interface VariantPolicyContext {
  /** Store/template niche in ANY taxonomy in use: preview niches
   *  (fashion/food/footwear/plants_home/car_care…), config niches
   *  (shoes/sneakers/streetwear/modest/denim/coffee/bakery/grocery/
   *  skincare/toys/luggage/automotive…), template categories. */
  niche?: string | null;
  /** Merchant explicitly entered these variants (editor toggle). */
  explicitVariants?: boolean;
  /** Planner/merchant variant decision (integration G). When the
   *  caller does not pass one, the active brand-preview snapshot's
   *  decision applies (demo/card/Special surfaces); pass `null`
   *  explicitly to ignore the snapshot (bought live store, whose
   *  decision travels in its config instead). Semantics:
   *   - manual-off: NONE always, even fashion/garments.
   *   - enabled: the decision's size-axis values are the options
   *     (explicit food portions وسط/كبير, apparel letters, EU
   *     numbers, generic sizes), still behind the bag/accessory
   *     guards so a bag in a fashion store gets no letter sizes.
   *   - auto-off: falls through to the domain policy below
   *     (perfume volumes, explicit domain variants survive). */
  decision?: VariantDecisionLike | null;
  /** Merchant toggle shortcut when no full decision is at hand. */
  variantsOverride?: boolean | null;
}

/** Structural subset of lib/brandPreviewPlan VariantDecision
 *  (kept local so this module stays dependency-free). */
export interface VariantDecisionLike {
  enabled: boolean;
  mode: 'auto' | 'manual-on' | 'manual-off';
  appliesTo?: string;
  axes?: readonly { nameAr: string; values: readonly string[] }[];
}

export interface VariantPolicy {
  kind: VariantPolicyKind;
  /** Options safe to render as pills (empty = render nothing). */
  options: string[];
  /** Selector label (Arabic); '' when kind is none. */
  labelAr: string;
  showSelector: boolean;
  /** Size stamped on a direct add (first option, or '' for none). */
  defaultOption: string;
}

/** Active brand-preview decision, registered by the registry when
 *  a snapshot publishes (avoids a variantPolicy -> registry import
 *  cycle; the registry is the one module every surface loads). */
let snapshotDecision: VariantDecisionLike | null = null;
let snapshotOverride: boolean | null = null;

export function registerBrandPreviewVariantDecision(
  decision: VariantDecisionLike | null | undefined,
  override?: boolean | null,
): void {
  snapshotDecision = decision ?? null;
  snapshotOverride = override ?? null;
}

const NONE: VariantPolicy = {
  kind: 'none',
  options: [],
  labelAr: '',
  showSelector: false,
  defaultOption: '',
};

const APPAREL_DEFAULTS = ['S', 'M', 'L', 'XL'];
const SHOE_DEFAULTS = ['40', '41', '42', '43', '44', '45'];
const VOLUME_DEFAULTS = ['50مل', '100مل'];
const KIDS_APPAREL_DEFAULTS = ['4', '6', '8', '10'];

const norm = (v: string | null | undefined): string =>
  (v ?? '').toLowerCase().replace(/[ً-ٰٟ]/g, '').trim();

/** Letter apparel size, incl. annotated forms ('M / (55-70) KG',
 *  'L من 50 لـ 65 كجم'). */
const isLetterSize = (s: string): boolean =>
  /^(xs|s|m|l|xl|xxl|xxxl|2xl|3xl|4xl|5xl)(\s|\/|$|من)/i.test(s.trim());

/** Bare EU shoe number 35–48. */
const isShoeSize = (s: string): boolean => {
  const m = /^(\d{2})$/.exec(s.trim());
  return !!m && Number(m[1]) >= 35 && Number(m[1]) <= 48;
};

/** Kids garment age/size number 2–16. */
const isKidsSize = (s: string): boolean => {
  const m = /^(\d{1,2})\s*(سنوات|سنة|سنين|years?|y)?$/i.exec(s.trim());
  return !!m && Number(m[1]) >= 2 && Number(m[1]) <= 16;
};

/** Volume option: 50مل / 100 ml / 1 لتر / 250جم عطر… (مل/لتر only;
 *  grams are portion/custom territory). */
const isVolumeSize = (s: string): boolean =>
  /\d+\s*(مل|ml|لتر|liter|litre)\b/i.test(s) || /^\d+\s*(مل|ml)$/i.test(s.trim());

/** Food portion / pack option in domain language. */
const isPortionSize = (s: string): boolean =>
  /صغير|وسط|متوسط|كبير|كبيرة|عائل|جامبو|سنجل|دبل|قطع|قطعة|رغيف|كجم|كيلو|جم\b|جرام|لتر|مل\b|small|medium|large|family|single|double|pcs|pieces/i.test(
    s,
  );

/** Placeholder one-size values that must never render as a pill. */
const isPlaceholderSize = (s: string): boolean =>
  /^(قياسي|standard|one size|free size|مقاس واحد|عام)$/i.test(s.trim());

// --- Product-text classification -------------------------------------------
// Order matters: bag/accessory and shoe checks run before garment so
// «شنطة ظهر» / «حذاء رياضي» never read as apparel; perfume before
// beauty-generic; food before generic.

const BAG_RE =
  /شنطة|شنط|حقيبة|حقائب|محفظة|كابينة|bag|backpack|handbag|luggage|suitcase|wallet/i;
const SHOE_RE =
  /حذاء|أحذية|احذية|سنيكرز|كوتشي|بوت|صندل|شبشب|جزمة|sneakers?|shoes?|boots?|sandals?|runners?/i;
const GARMENT_RE =
  /تيشيرت|تي شيرت|هودي|هوديز|سويت|ميلتون|بنطلون|جينز|كارجو|قميص|جاكيت|معطف|بدلة|بدله|بليزر|شورت|تريكو|عباية|فستان|تنورة|طقم خروج|ملابس|أزياء|ازياء|ستريت|أوفر سايز|اوفر سايز|t-?shirt|hoodie|sweatshirt|pants|jeans|jacket|coat|blazer|shirt|dress|abaya|garment|apparel|streetwear|oversized/i;
const PERFUME_RE =
  /عطر|عطور|برفان|عود|بخور|مسك|عنبر|perfume|fragrance|oud|musk/i;
const FOOD_RE =
  /برجر|بيتزا|شاورما|سوشي|ستيك|مشويات|مشاوي|فرايد|تشيكن|دجاج|لحم|سمك|مأكولات|ماكولات|مطعم|أطباق|اطباق|وجبة|وجبات|كومبو|ساندويتش|كريب|باستا|رز|أرز|سلطة|شوربة|قهوة|بن مختص|ماتشا|شاي|كيك|كرواسون|حلويات|مخبز|معجنات|خبز|خضار|فواكه|بقالة|عصير|سموزي|burger|pizza|shawarma|sushi|steak|grill|restaurant|coffee|bakery|cake|dessert|grocery|meal/i;
const ACCESSORY_RE =
  /كاب|شراب|جوارب|قفاز|نظارة شمسية|حزام جلد|cap|socks|gloves|sunglasses/i;
const KIDS_GARMENT_RE = /ملابس أطفال|ملابس اطفال|تيشيرت أطفال|تيشيرت اطفال|kids fashion|children'?s clothing/i;

const APPAREL_NICHES = new Set([
  'fashion', 'streetwear', 'modest', 'denim', 'clothing', 'apparel',
]);
const SHOE_NICHES = new Set(['footwear', 'shoes', 'sneakers']);
const PERFUME_NICHES = new Set(['perfume', 'fragrance']);
const FOOD_NICHES = new Set(['food', 'coffee', 'bakery', 'grocery', 'tea', 'restaurant']);
const KIDS_NICHES = new Set(['kids', 'toys']);
const FITNESS_NICHES = new Set(['fitness', 'sports', 'sportswear', 'skate', 'bikes']);

function policy(
  kind: VariantPolicyKind,
  options: string[],
  labelAr: string,
): VariantPolicy {
  const clean = [...new Set(options.map((o) => o.trim()).filter(Boolean))];
  if (clean.length === 0) return NONE;
  return {
    kind,
    options: clean,
    labelAr,
    showSelector: true,
    defaultOption: clean[0] as string,
  };
}

/**
 * Resolve the variant policy for one product in one store context.
 * Pure + total: unknown niches/products resolve to none unless the
 * product text itself proves apparel/shoe/perfume.
 */
export function variantPolicyFor(
  product: VariantPolicyProduct | null | undefined,
  ctx: VariantPolicyContext = {},
): VariantPolicy {
  const niche = norm(ctx.niche);
  const text = `${product?.name ?? product?.title ?? ''} ${product?.category ?? ''}`;
  const rawSizes = (product?.sizes ?? []).filter(
    (s) => typeof s === 'string' && s.trim() !== '' && !isPlaceholderSize(s),
  );
  const explicit = ctx.explicitVariants === true;
  const decision =
    ctx.decision !== undefined ? ctx.decision : snapshotDecision;
  const override =
    ctx.variantsOverride !== undefined
      ? ctx.variantsOverride
      : ctx.decision !== undefined
        ? null
        : snapshotOverride;
  // Manual-off hides the selector everywhere — even fashion.
  if (override === false || decision?.mode === 'manual-off') return NONE;
  const decisionValues =
    decision?.enabled || override === true
      ? (() => {
          const axes = decision?.axes ?? [];
          const axis =
            axes.find((entry) => /مقاس|حجم|size/i.test(entry.nameAr)) ??
            axes[0];
          const values = [...new Set(
            (axis?.values ?? []).map((v) => v.trim()).filter(Boolean),
          )].filter((v) => !isPlaceholderSize(v));
          return values.length > 0
            ? values
            : override === true
              ? ['صغير', 'وسط', 'كبير']
              : [];
        })()
      : [];
  const decisionLabel =
    decision?.axes?.find((entry) => /مقاس|حجم|size/i.test(entry.nameAr))
      ?.nameAr ?? 'الحجم';

  const isBag = BAG_RE.test(text) || niche === 'luggage';
  const isShoeProduct = SHOE_RE.test(text);
  const isGarment = GARMENT_RE.test(text);
  const isPerfume = PERFUME_RE.test(text);
  const isFood = FOOD_RE.test(text) || FOOD_NICHES.has(niche);

  // Bags/accessories: none by default (never shoe numbers, never
  // apparel letters). Domain options the merchant actually entered
  // (cabin 55سم/65سم) are user variants and surface as custom.
  if (isBag && !isShoeProduct) {
    const domain = rawSizes.filter((s) => !isLetterSize(s) && !isShoeSize(s));
    return domain.length > 0 ? policy('custom', domain, 'الحجم') : NONE;
  }

  // Accessories inside footwear/fashion stores (cap, socks):
  // none — they are neither shoes nor apparel-sized garments.
  if (ACCESSORY_RE.test(text) && !isShoeProduct && !isGarment) {
    const domain = rawSizes.filter((s) => !isLetterSize(s) && !isShoeSize(s));
    return domain.length > 0 ? policy('custom', domain, 'الخيار') : NONE;
  }

  // Shoe: footwear niche or a shoe product — never a bag, never a
  // garment that merely mentions رياضي.
  if (SHOE_NICHES.has(niche) || (isShoeProduct && !isGarment)) {
    if (isGarment && !isShoeProduct) {
      // garment inside a shoe store (tee/cap add-on): apparel rules
      const letters = rawSizes.filter(isLetterSize);
      return letters.length > 0 ? policy('apparel', letters, 'المقاس') : NONE;
    }
    const decisionNumbers = decisionValues.filter(isShoeSize);
    const numbers = rawSizes.filter(isShoeSize);
    return policy(
      'shoe',
      decisionNumbers.length > 0
        ? decisionNumbers
        : numbers.length > 0
          ? numbers
          : SHOE_DEFAULTS,
      'المقاس',
    );
  }

  // Perfume/fragrance: volume options.
  if (PERFUME_NICHES.has(niche) || (isPerfume && !isGarment && !isFood)) {
    const volumes = rawSizes.filter(isVolumeSize);
    return policy(
      'volume',
      volumes.length > 0 ? volumes : VOLUME_DEFAULTS,
      'الحجم',
    );
  }

  // Apparel: fashion niche, garment product, kids-fashion, or a
  // garment inside fitness (sportswear). Kids toys / gym gear /
  // supplements are NOT apparel.
  const kidsGarment =
    KIDS_NICHES.has(niche) && (isGarment || KIDS_GARMENT_RE.test(text));
  const fitnessGarment = FITNESS_NICHES.has(niche) && isGarment;
  if (APPAREL_NICHES.has(niche) || isGarment || kidsGarment || fitnessGarment) {
    if (kidsGarment && !APPAREL_NICHES.has(niche)) {
      const kids = rawSizes.filter((s) => isKidsSize(s) || isLetterSize(s));
      return policy(
        'apparel',
        kids.length > 0 ? kids : KIDS_APPAREL_DEFAULTS,
        'المقاس',
      );
    }
    const decisionLetters = decisionValues.filter(isLetterSize);
    if (decisionLetters.length > 0) {
      return policy('apparel', decisionLetters, 'المقاس');
    }
    const letters = rawSizes.filter(isLetterSize);
    // A garment with only domain sizes (e.g. waist 32/34 denim)
    // keeps them as custom — merchant data, not injected letters.
    if (letters.length === 0 && rawSizes.length > 0 && explicit) {
      return policy('custom', rawSizes, 'المقاس');
    }
    return policy(
      'apparel',
      letters.length > 0 ? letters : APPAREL_DEFAULTS,
      'المقاس',
    );
  }

  // Food: portions only from explicit domain options. Injected
  // M/L/XL (and any letter/shoe shape) is dropped, always.
  if (isFood) {
    // Explicit decision portions (وسط/كبير from the planner or the
    // merchant's manual-on toggle) win; letter/shoe shapes never
    // render on food even if a decision somehow carries them.
    const decisionPortions = decisionValues.filter(
      (value) => !isLetterSize(value) && !isShoeSize(value),
    );
    if (decisionPortions.length > 0) {
      return policy('portion', decisionPortions, decisionLabel);
    }
    const portions = rawSizes.filter(
      (s) => isPortionSize(s) && !isLetterSize(s) && !isShoeSize(s),
    );
    return portions.length > 0 ? policy('portion', portions, 'الحجم') : NONE;
  }

  // Everything else (electronics, beauty, jewelry, watches,
  // general, plants/home, books, kids, pets, handmade, car,
  // digital, fitness gear, unknown): none by default. Domain-shaped
  // sizes already on the product (64GB/128GB, ring 16/17, سنجل/دبل,
  // 250جم/500جم) are merchant/user variants — the injected defaults
  // are only ever letter or placeholder shapes — so they surface as
  // custom; letter/shoe shapes never do outside their domain.
  void explicit;
  if (decisionValues.length > 0) {
    const domainValues = decisionValues.filter(
      (value) => !isLetterSize(value) && !isShoeSize(value),
    );
    if (domainValues.length > 0) {
      return policy('custom', domainValues, decisionLabel);
    }
  }
  const domain = rawSizes.filter((s) => !isLetterSize(s) && !isShoeSize(s));
  return domain.length > 0 ? policy('custom', domain, 'الخيار') : NONE;
}

/** Convenience: options to render (empty = hide the selector). */
export function variantOptionsFor(
  product: VariantPolicyProduct | null | undefined,
  ctx: VariantPolicyContext = {},
): string[] {
  return variantPolicyFor(product, ctx).options;
}

/**
 * Sanitize a size about to enter a cart line: keep it only when the
 * policy offers it; otherwise fall back to the policy default
 * ('' for none — direct add always works, never blocked, never
 * stamped with an apparel letter on a burger).
 */
export function sanitizeCartSize(
  product: VariantPolicyProduct | null | undefined,
  size: string | null | undefined,
  ctx: VariantPolicyContext = {},
): string {
  const p = variantPolicyFor(product, ctx);
  const s = (size ?? '').trim();
  if (s && p.options.includes(s)) return s;
  return p.defaultOption;
}

/** Cart-line display: the size label to show, or '' to hide it
 *  (legacy lines stamped قياسي / M on food stay hidden). */
export function cartSizeLabel(
  product: VariantPolicyProduct | null | undefined,
  size: string | null | undefined,
  ctx: VariantPolicyContext = {},
): string {
  const s = (size ?? '').trim();
  if (!s || isPlaceholderSize(s)) return '';
  const p = variantPolicyFor(product, ctx);
  return p.options.includes(s) ? s : '';
}
