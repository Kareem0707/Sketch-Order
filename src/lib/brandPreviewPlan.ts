// Sketch Order — Brand Preview planner-plan contract (integration
// worker G, 2026-12-19).
//
// LIGHT BY CONSTRUCTION: context / registry / merge / cards import
// this module, so it must never import data/template-blueprints
// (the blueprint catalogue is lazy-modal + server only). The plan
// TYPES here are structurally identical to the blueprint plan
// schema; normalize* below is the single whitelist every plan
// field passes through before it is persisted (localStorage meta),
// merged into a store config, or rendered. Anything not named
// here is dropped — a plan payload from the wire, another tab, or
// an older build can never smuggle extra keys into the profile.
//
// Fields (modal apply patch -> context normalize/persist ->
// registry/merge/card rendering):
//   variantsOverride / variantsEnabled / variantDecision /
//   customNiche / customNicheLabel / mediaDirective /
//   imageSearchQueries / specialTemplatePlans /
//   archetypeCopyVariants / brandPreviewPlan /
//   customMediaImages + customMediaMeta (custom-niche-media
//   results, cached in the profile so a reload keeps them).

export interface VariantAxis {
  nameAr: string;
  values: string[];
}

export interface VariantDecision {
  enabled: boolean;
  /** auto = policy decided; manual-* = merchant toggle wins. */
  mode: 'auto' | 'manual-on' | 'manual-off';
  appliesTo: 'apparel' | 'footwear' | 'generic' | 'none';
  reasonAr: string;
  axes: VariantAxis[];
}

export interface ImageSearchQuery {
  purpose: 'hero' | 'product' | 'lifestyle' | 'texture' | 'category';
  query: string;
  orientation: 'landscape' | 'portrait' | 'square' | 'any';
}

export interface MediaDirective {
  heroQuery: string;
  productQueries: string[];
  lifestyleQuery: string;
  orientation: 'landscape' | 'portrait' | 'mixed';
  avoid: string[];
  peoplePolicy: 'no-women' | 'men-only' | 'no-people' | 'hands-only';
  queries: ImageSearchQuery[];
}

export interface CustomNiche {
  labelAr: string;
  labelEn: string;
  pillAr: string;
  isCustom: boolean;
  baseNiche: string;
  baseSubStyle: string;
  briefOverrodeSelection: boolean;
}

export interface SpecialTemplatePlan {
  templateId: string;
  heroTitle: string;
  subtitle: string;
  announcement: string;
  ctaAr: string;
  widgetCopy: Record<string, string>;
  overlay: string;
  mediaQuery: string;
}

export interface ArchetypeCopyVariant {
  familyId: string;
  angle: string;
  heroTitle: string;
  subtitle: string;
  ctaAr: string;
  announcement: string;
}

export interface PlannerProduct {
  title: string;
  price: number;
  compareAtPrice?: number;
  category: string;
  description: string;
}

export interface BrandPreviewPlan {
  variantDecision: VariantDecision;
  mediaDirective: MediaDirective;
  customNiche: CustomNiche;
  imageSearchQueries: string[];
  specialTemplatePlans: SpecialTemplatePlan[]; // <= 10, one per Special
  archetypeCopyVariants: ArchetypeCopyVariant[]; // <= 32
  categories?: string[];
  products?: PlannerProduct[];
}

/** One custom-niche-media result image (whitelisted subset). */
export interface CustomMediaImage {
  id: string;
  provider: string;
  url: string;
  srcset?: string;
  width?: number;
  height?: number;
  orientation?: string;
  alt?: string;
  query?: string;
  sourceUrl?: string;
  licenseName?: string;
  attributionName?: string;
}

export interface CustomMediaMeta {
  /** Cache key: hash of niche/subStyle/queries/brief (see below). */
  cacheKey: string;
  source: string;
  cached: boolean;
  backfilled: number;
  count: number;
  fetchedAt: number;
}

/** The whitelisted plan fields as they live on the preview profile. */
export interface BrandPreviewPlanFields {
  /** Merchant explicit variants toggle; absent = auto policy. */
  variantsOverride?: boolean;
  /** Effective on/off after override + decision (derived, stored). */
  variantsEnabled?: boolean;
  variantDecision?: VariantDecision;
  customNiche?: CustomNiche;
  customNicheLabel?: string;
  mediaDirective?: MediaDirective;
  imageSearchQueries?: string[];
  specialTemplatePlans?: SpecialTemplatePlan[];
  archetypeCopyVariants?: ArchetypeCopyVariant[];
  brandPreviewPlan?: BrandPreviewPlan;
  customMediaImages?: CustomMediaImage[];
  customMediaMeta?: CustomMediaMeta;
}

// Normalization (constants + normalize*) lives in
// brandPreviewPlanNormalize.ts; re-exported here so preview
// importers keep one import site. ARCHETYPE_FAMILY_IDS is also
// used by the helpers below.
import { ARCHETYPE_FAMILY_IDS } from './brandPreviewPlanNormalize.js';
export {
  ARCHETYPE_FAMILY_IDS,
  SPECIAL_PLAN_TEMPLATE_IDS,
  cleanPlanQuery,
  cleanPlanText,
  normalizeArchetypeCopyVariants,
  normalizeBrandPreviewPlan,
  normalizeBrandPreviewPlanFields,
  normalizeCustomMediaImages,
  normalizeCustomMediaMeta,
  normalizeCustomNiche,
  normalizeMediaDirective,
  normalizeSpecialTemplatePlans,
  normalizeVariantDecision,
} from './brandPreviewPlanNormalize.js';

/** Stable fingerprint for freshness/cache comparisons. */
export function planFingerprint(fields: BrandPreviewPlanFields): string {
  return JSON.stringify({
    p: fields.brandPreviewPlan ?? null,
    m: fields.customMediaMeta?.cacheKey ?? '',
    n: fields.customMediaImages?.length ?? 0,
  });
}

/** Cache key for one custom-niche-media search (no raw brief stored
 *  in the key itself — FNV hash of the normalized inputs). */
export function customMediaCacheKey(input: {
  niche?: string | null;
  subStyle?: string | null;
  brief?: string | null;
  queries?: readonly string[] | null;
}): string {
  const seed = [
    input.niche ?? '',
    input.subStyle ?? '',
    (input.brief ?? '').trim().toLowerCase().slice(0, 300),
    ...(input.queries ?? []).map((q) => q.trim().toLowerCase()),
  ].join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `cm-${hash.toString(36)}-${seed.length}`;
}

// ---------------------------------------------------------------------------
// Plan copy resolution for one template surface.
// ---------------------------------------------------------------------------

export interface PlanCopyForTemplate {
  source: 'special' | 'archetype';
  heroTitle: string;
  heroLine1?: string;
  heroLine2?: string;
  subtitle: string;
  announcement: string;
  ctaAr: string;
  widgetCopy: Record<string, string>;
  mediaQuery: string;
}

const splitHeroLines = (
  heroTitle: string,
): { heroLine1?: string; heroLine2?: string } => {
  const words = heroTitle.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return {};
  if (words.length <= 2) return { heroLine1: heroTitle.trim() };
  const mid = Math.ceil(words.length / 2);
  return {
    heroLine1: words.slice(0, mid).join(' '),
    heroLine2: words.slice(mid).join(' '),
  };
};

const hashSeed = (seed: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
};

/**
 * Map a template's real structure onto one of the 16 planner
 * archetype families. Structure first (menu products -> menu-list,
 * full-bleed hero -> fullbleed-cinema, split hero -> split-hero),
 * then a seeded pick inside the layout family's compatible subset
 * so neighbouring templates draw different copy variants and all
 * 16 families are reachable across the 153 catalogue.
 */
export function archetypeFamilyForTemplate(input: {
  templateId: string;
  layoutFamily?: string | null;
  heroAxis?: string | null;
  productsAxis?: string | null;
  dark?: boolean;
  niche?: string | null;
}): string {
  const { templateId, layoutFamily, heroAxis, productsAxis } = input;
  if (productsAxis === 'menu-list' || layoutFamily === 'menu') {
    return 'menu-list';
  }
  const pick = (families: readonly string[]): string =>
    families[hashSeed(templateId) % families.length] as string;
  if (input.dark && (layoutFamily === 'market' || layoutFamily === 'gallery')) {
    return pick(['tech-dark-grid', 'poster-brutalist', 'fullbleed-cinema']);
  }
  switch (layoutFamily) {
    case 'editorial':
      return heroAxis === 'split' || heroAxis === 'split-reverse'
        ? pick(['magazine-editorial', 'split-hero', 'swiss-type'])
        : pick(['magazine-editorial', 'fullbleed-cinema', 'dual-category-split']);
    case 'lookbook':
      return pick(['lookbook-panels', 'luxury-vault', 'magazine-editorial']);
    case 'gallery':
      return pick(['bento-grid', 'lookbook-panels', 'minimal-pedestal']);
    case 'market':
      return pick(['catalog-grid', 'colorblock-pop', 'playful-pop']);
    case 'classic':
      if (heroAxis === 'split' || heroAxis === 'split-reverse') {
        return pick(['split-hero', 'warm-boutique']);
      }
      if (heroAxis === 'full-bleed' || heroAxis === 'dark') {
        return pick(['fullbleed-cinema', 'minimal-pedestal']);
      }
      return pick(['catalog-grid', 'swiss-type', 'warm-boutique']);
    default:
      if (heroAxis === 'full-bleed' || heroAxis === 'dark') {
        return 'fullbleed-cinema';
      }
      if (heroAxis === 'split' || heroAxis === 'split-reverse') {
        return 'split-hero';
      }
      return pick(ARCHETYPE_FAMILY_IDS);
  }
}

/**
 * The planner copy for one template: its own Special plan when it
 * is one of the 10, else the archetype variant for its family
 * (seeded pick when the planner emitted two angles for a family).
 * Null when no plan / no matching entry — callers keep their
 * existing copy-bank/native copy.
 */
export function planCopyForTemplate(
  fields: BrandPreviewPlanFields | null | undefined,
  templateId: string,
  familyId?: string | null,
): PlanCopyForTemplate | null {
  if (!fields) return null;
  const special = (fields.specialTemplatePlans ?? []).find(
    (plan) => plan.templateId === templateId,
  );
  if (special && (special.heroTitle || special.subtitle)) {
    return {
      source: 'special',
      heroTitle: special.heroTitle,
      ...splitHeroLines(special.heroTitle),
      subtitle: special.subtitle,
      announcement: special.announcement,
      ctaAr: special.ctaAr,
      widgetCopy: special.widgetCopy,
      mediaQuery: special.mediaQuery,
    };
  }
  const variants = fields.archetypeCopyVariants ?? [];
  if (variants.length === 0) return null;
  const family =
    familyId && ARCHETYPE_FAMILY_IDS.includes(familyId)
      ? familyId
      : archetypeFamilyForTemplate({ templateId });
  const matching = variants.filter((variant) => variant.familyId === family);
  const pool = matching.length > 0 ? matching : variants;
  const variant = pool[hashSeed(`${templateId}|${family}`) % pool.length];
  if (!variant) return null;
  return {
    source: 'archetype',
    heroTitle: variant.heroTitle,
    ...splitHeroLines(variant.heroTitle),
    subtitle: variant.subtitle,
    announcement: variant.announcement,
    ctaAr: variant.ctaAr,
    widgetCopy: {},
    mediaQuery: '',
  };
}

// ---------------------------------------------------------------------------
// Variant sizes at the source (merge/registry/floor): the decision
// decides what sizes a merged product is STAMPED with, so a burger
// never even carries M/L/XL in its data. Rendering still resolves
// through VariantPolicy as defense in depth.
// ---------------------------------------------------------------------------

const APPAREL_NICHE_IDS: ReadonlySet<string> = new Set([
  'fashion', 'streetwear', 'modest', 'denim', 'clothing', 'apparel',
]);
const FOOTWEAR_NICHE_IDS: ReadonlySet<string> = new Set([
  'footwear', 'shoes', 'sneakers',
]);
const LETTER_SIZE_RE = /^(xs|s|m|l|xl|xxl|xxxl|2xl|3xl|4xl|5xl)(\s|\/|$|من)/i;
const SHOE_SIZE_RE = /^(3[5-9]|4[0-8])$/;

/** First (size) axis values of an enabled decision, else []. */
export function decisionSizeValues(
  decision: VariantDecision | null | undefined,
): string[] {
  if (!decision?.enabled) return [];
  const axis =
    decision.axes.find((entry) => /مقاس|حجم|size/i.test(entry.nameAr)) ??
    decision.axes[0];
  return axis ? [...axis.values] : [];
}

/**
 * Sizes to stamp on a merged brand-preview product.
 *  - manual-off / override false: [] always (even fashion).
 *  - enabled decision: its size-axis values (food portions
 *    وسط/كبير, apparel letters, EU numbers, generic sizes).
 *  - no decision: apparel/footwear niches keep their defaults;
 *    every other niche gets [] — M/L/XL is never injected.
 *  - existing domain sizes (bank/merchant: 50مل, وسط, 128GB…)
 *    survive an auto-off decision; injected letter/shoe shapes
 *    outside their domain do not.
 */
export function planVariantSizes(input: {
  fields?: BrandPreviewPlanFields | null;
  niche?: string | null;
  existingSizes?: readonly string[] | null;
}): string[] {
  const { fields, niche } = input;
  const existing = [...new Set(
    (input.existingSizes ?? []).map((s) => s.trim()).filter(Boolean),
  )].filter((s) => !/^(قياسي|standard|one size|free size|مقاس واحد|عام)$/i.test(s));
  if (fields?.variantsOverride === false) return [];
  const decision = fields?.variantDecision;
  if (decision?.mode === 'manual-off') return [];
  if (decision?.enabled) {
    const values = decisionSizeValues(decision);
    if (values.length > 0) return values;
  }
  if (fields?.variantsOverride === true) {
    return existing.length > 0 ? existing : ['صغير', 'وسط', 'كبير'];
  }
  const nicheId = (niche ?? '').toLowerCase();
  if (APPAREL_NICHE_IDS.has(nicheId)) {
    const letters = existing.filter((s) => LETTER_SIZE_RE.test(s));
    return letters.length > 0 ? letters : ['S', 'M', 'L', 'XL'];
  }
  if (FOOTWEAR_NICHE_IDS.has(nicheId)) {
    const numbers = existing.filter((s) => SHOE_SIZE_RE.test(s));
    return numbers.length > 0 ? numbers : ['41', '42', '43', '44', '45'];
  }
  // Non-apparel: only explicit domain sizes already on the row.
  return existing.filter(
    (s) => !LETTER_SIZE_RE.test(s) && !SHOE_SIZE_RE.test(s),
  );
}

// ---------------------------------------------------------------------------
// Custom-media allocation across the catalogue: seeded stride walk
// over the returned images (neighbouring templates differ, same
// template stable), hero/secondary/products mutually distinct,
// bank slice backfills whatever the provider pool cannot cover.
// ---------------------------------------------------------------------------

export interface CustomMediaAllocation {
  hero?: string;
  secondary?: string;
  products: string[];
}

export function customMediaForTemplate(input: {
  images?: readonly CustomMediaImage[] | null;
  templateSlug: string;
  productCount?: number;
  /** Bank/backfill slice (hero/secondary/products) when the custom
   *  pool runs out; custom images always lead. */
  backfill?: { hero?: string; secondary?: string; products?: readonly string[] };
}): CustomMediaAllocation {
  const urls = [...new Set(
    (input.images ?? []).map((image) => image.url).filter(Boolean),
  )];
  const wanted = Math.max(0, Math.min(40, input.productCount ?? 20));
  const used = new Set<string>();
  const take = (url: string | undefined): string | undefined => {
    if (!url || used.has(url)) return undefined;
    used.add(url);
    return url;
  };
  let hero: string | undefined;
  let secondary: string | undefined;
  const products: string[] = [];
  if (urls.length > 0) {
    const size = urls.length;
    const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
    let stride = 1;
    for (const candidate of [11, 7, 13, 5, 17, 19, 23, 29, 31, 37]) {
      if (gcd(candidate, size) === 1) {
        stride = candidate;
        break;
      }
    }
    const start =
      (hashSeed(input.templateSlug) % size + stride) % size;
    const walk = Array.from(
      { length: size },
      (_, i) => urls[(start + i * stride) % size] as string,
    );
    hero = take(walk[0]);
    secondary = take(walk[Math.floor(size / 2)] ?? walk[1]);
    for (const url of walk) {
      if (products.length >= wanted) break;
      const taken = take(url);
      if (taken) products.push(taken);
    }
  }
  hero = hero ?? take(input.backfill?.hero);
  secondary = secondary ?? take(input.backfill?.secondary);
  for (const url of input.backfill?.products ?? []) {
    if (products.length >= wanted) break;
    const taken = take(url);
    if (taken) products.push(taken);
  }
  return {
    ...(hero ? { hero } : {}),
    ...(secondary ? { secondary } : {}),
    products,
  };
}

/** Native widget strings each planner widget copy replaces, so
 *  Special/paradigm components that hardcode their widget labels
 *  render the plan's copy through the copy-override boundary. */
const WIDGET_NATIVE_STRINGS: Record<string, readonly string[]> = {
  'announcement-bar': ['الدفع عند الاستلام', 'شحن مجاني'],
  'hero-cta': ['تسوق الآن', 'تسوّق الآن', 'تسوق دلوقتي', 'Shop now', 'Shop Now'],
  'product-grid': ['الأكثر مبيعًا', 'الأكثر مبيعاً', 'منتجاتنا', 'Best sellers'],
  'menu-list': ['المنيو', 'قائمة الطعام', 'Menu'],
  'lookbook-panels': ['لوك الموسم', 'Lookbook'],
  'bento-tiles': ['ليه تختارنا؟', 'لماذا نحن'],
  'size-finder': ['اعرف مقاسك', 'دليل المقاسات', 'Size guide'],
  'spec-table': ['المواصفات', 'Specifications'],
  'notes-pyramid': ['هرم النوتات', 'النوتات'],
  'countdown-drop': ['الدروب بيخلص قريب', 'ينتهي قريبًا'],
  'testimonial-strip': ['آراء العملاء', 'عملاؤنا بيقولوا إيه؟'],
  'faq-accordion': ['أسئلة شائعة', 'الأسئلة الشائعة', 'FAQ'],
  'whatsapp-cta': ['اطلب واتساب', 'اطلب عبر واتساب', 'Order on WhatsApp'],
  'bundle-builder': ['اعمل باقتك ووفّر', 'ابنِ باقتك'],
  'story-split': ['حكايتنا', 'قصتنا', 'Our story'],
  'quick-add': ['أضف للسلة', 'إضافة للسلة', 'Add to cart'],
  'sticky-cart-bar': ['إتمام الطلب', 'Checkout'],
};

export function widgetCopyOverrides(
  widgetCopy: Record<string, string> | null | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!widgetCopy) return out;
  for (const [widget, natives] of Object.entries(WIDGET_NATIVE_STRINGS)) {
    const value = widgetCopy[widget]?.trim();
    if (!value) continue;
    for (const native of natives) {
      if (native !== value) out[native] = value;
    }
  }
  return out;
}
