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

export const SPECIAL_PLAN_TEMPLATE_IDS: readonly string[] = [
  'inferno', 'monolith', 'atelier', 'stride', 'nexus',
  'aether', 'chrono', 'void-raw', 'kutla-studio', 'noise-street',
];

export const ARCHETYPE_FAMILY_IDS: readonly string[] = [
  'fullbleed-cinema', 'split-hero', 'bento-grid', 'magazine-editorial',
  'menu-list', 'catalog-grid', 'lookbook-panels', 'poster-brutalist',
  'minimal-pedestal', 'colorblock-pop', 'tech-dark-grid', 'warm-boutique',
  'luxury-vault', 'playful-pop', 'swiss-type', 'dual-category-split',
];

const WIDGET_IDS: ReadonlySet<string> = new Set([
  'announcement-bar', 'hero-cta', 'category-chips', 'product-grid',
  'menu-list', 'lookbook-panels', 'bento-tiles', 'ticker-marquee',
  'size-finder', 'fit-check-cards', 'spec-table', 'notes-pyramid',
  'countdown-drop', 'testimonial-strip', 'faq-accordion',
  'whatsapp-cta', 'price-anchor', 'bundle-builder', 'story-split',
  'search-bar', 'quick-add', 'sticky-cart-bar',
]);

const INVISIBLE_RE =
  /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const URL_LIKE_RE =
  /(?:https?:\/\/|www\.)|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|eg|me|info|shop|store|link|xyz|online|site)\b/i;
/** Banned label: never survives in ai_auto plan copy. */
const BANNED_LABEL_RE = /\u0645\u062d\u062a\u0634\u0645/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Merchant-facing plan copy: bidi controls, markup, URL-like text
 *  and the banned label are stripped/rejected, never rendered. */
export function cleanPlanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const clean = value
    .replace(INVISIBLE_RE, '')
    .replace(/[<>]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  if (!clean || URL_LIKE_RE.test(clean) || BANNED_LABEL_RE.test(clean)) {
    return '';
  }
  return clean;
}

/** English stock-search query: latin/digits/basic punctuation only. */
export function cleanPlanQuery(value: unknown, max = 80): string {
  if (typeof value !== 'string') return '';
  const clean = value
    .replace(INVISIBLE_RE, '')
    .replace(/[^A-Za-z0-9 ,.'&/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  // Policy floor repeated client-side: a query asking for women /
  // female models / revealing clothing never reaches a provider.
  if (/\b(women|woman|female|girl|girls|lady|ladies|bikini|lingerie|sexy)\b/i.test(clean)) {
    return '';
  }
  return clean;
}

const cleanId = (value: unknown, max = 40): string => {
  if (typeof value !== 'string') return '';
  const clean = value.trim().toLowerCase().slice(0, max);
  return /^[a-z][a-z0-9_-]*$/.test(clean) ? clean : '';
};

const cleanStringList = (
  value: unknown,
  maxItems: number,
  maxChars: number,
  clean: (item: unknown, max: number) => string,
): string[] => {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const text = clean(item, maxChars);
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
};

export function normalizeVariantDecision(
  value: unknown,
): VariantDecision | undefined {
  if (!isRecord(value)) return undefined;
  const mode =
    value.mode === 'manual-on' || value.mode === 'manual-off'
      ? value.mode
      : 'auto';
  const enabled =
    mode === 'manual-on' ? true : mode === 'manual-off' ? false : value.enabled === true;
  const appliesTo =
    value.appliesTo === 'apparel' ||
    value.appliesTo === 'footwear' ||
    value.appliesTo === 'generic'
      ? value.appliesTo
      : 'none';
  const axes: VariantAxis[] = [];
  if (enabled && Array.isArray(value.axes)) {
    for (const axis of value.axes.slice(0, 3)) {
      if (!isRecord(axis)) continue;
      const nameAr = cleanPlanText(axis.nameAr, 24);
      const values = cleanStringList(axis.values, 8, 24, cleanPlanText);
      if (nameAr && values.length > 0) axes.push({ nameAr, values });
    }
  }
  return {
    enabled,
    mode,
    appliesTo: enabled && appliesTo === 'none' ? 'generic' : appliesTo,
    reasonAr: cleanPlanText(value.reasonAr, 160),
    axes,
  };
}

export function normalizeCustomNiche(value: unknown): CustomNiche | undefined {
  if (!isRecord(value)) return undefined;
  const labelAr = cleanPlanText(value.labelAr, 40);
  if (!labelAr) return undefined;
  return {
    labelAr,
    labelEn: cleanPlanText(value.labelEn, 40),
    pillAr: cleanPlanText(value.pillAr, 32) || labelAr.slice(0, 32),
    isCustom: value.isCustom === true,
    baseNiche: cleanId(value.baseNiche),
    baseSubStyle: cleanId(value.baseSubStyle),
    briefOverrodeSelection: value.briefOverrodeSelection === true,
  };
}

export function normalizeMediaDirective(
  value: unknown,
): MediaDirective | undefined {
  if (!isRecord(value)) return undefined;
  const queries: ImageSearchQuery[] = [];
  if (Array.isArray(value.queries)) {
    for (const item of value.queries.slice(0, 8)) {
      if (!isRecord(item)) continue;
      const query = cleanPlanQuery(item.query);
      if (!query) continue;
      queries.push({
        purpose:
          item.purpose === 'hero' ||
          item.purpose === 'lifestyle' ||
          item.purpose === 'texture' ||
          item.purpose === 'category'
            ? item.purpose
            : 'product',
        query,
        orientation:
          item.orientation === 'landscape' ||
          item.orientation === 'portrait' ||
          item.orientation === 'square'
            ? item.orientation
            : 'any',
      });
    }
  }
  const heroQuery = cleanPlanQuery(value.heroQuery);
  const productQueries = cleanStringList(
    value.productQueries, 4, 80, cleanPlanQuery,
  );
  const lifestyleQuery = cleanPlanQuery(value.lifestyleQuery);
  if (!heroQuery && productQueries.length === 0 && queries.length === 0) {
    return undefined;
  }
  return {
    heroQuery,
    productQueries,
    lifestyleQuery,
    orientation:
      value.orientation === 'landscape' || value.orientation === 'portrait'
        ? value.orientation
        : 'mixed',
    avoid: cleanStringList(value.avoid, 8, 48, cleanPlanQuery),
    peoplePolicy:
      value.peoplePolicy === 'men-only' ||
      value.peoplePolicy === 'no-people' ||
      value.peoplePolicy === 'hands-only'
        ? value.peoplePolicy
        : 'no-women',
    queries,
  };
}

export function normalizeSpecialTemplatePlans(
  value: unknown,
): SpecialTemplatePlan[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const byId = new Map<string, SpecialTemplatePlan>();
  for (const item of value) {
    if (!isRecord(item)) continue;
    const templateId = cleanId(item.templateId, 32);
    if (!SPECIAL_PLAN_TEMPLATE_IDS.includes(templateId)) continue;
    const widgetCopy: Record<string, string> = {};
    if (isRecord(item.widgetCopy)) {
      for (const [widget, copy] of Object.entries(item.widgetCopy)) {
        if (!WIDGET_IDS.has(widget)) continue;
        const text = cleanPlanText(copy, 64);
        if (text) widgetCopy[widget] = text;
        if (Object.keys(widgetCopy).length >= 8) break;
      }
    }
    byId.set(templateId, {
      templateId,
      heroTitle: cleanPlanText(item.heroTitle, 80),
      subtitle: cleanPlanText(item.subtitle, 140),
      announcement: cleanPlanText(item.announcement, 80),
      ctaAr: cleanPlanText(item.ctaAr, 32),
      widgetCopy,
      overlay: cleanId(item.overlay, 24) || 'dark-gradient',
      mediaQuery: cleanPlanQuery(item.mediaQuery),
    });
  }
  // Canonical Special order, only plans that actually arrived.
  const out = SPECIAL_PLAN_TEMPLATE_IDS
    .map((id) => byId.get(id))
    .filter((plan): plan is SpecialTemplatePlan => Boolean(plan));
  return out.length > 0 ? out : undefined;
}

export function normalizeArchetypeCopyVariants(
  value: unknown,
): ArchetypeCopyVariant[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: ArchetypeCopyVariant[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const familyId = cleanId(item.familyId, 32);
    if (!ARCHETYPE_FAMILY_IDS.includes(familyId)) continue;
    const heroTitle = cleanPlanText(item.heroTitle, 90);
    if (!heroTitle) continue;
    out.push({
      familyId,
      angle: cleanId(item.angle, 40) || 'hero',
      heroTitle,
      subtitle: cleanPlanText(item.subtitle, 160),
      ctaAr: cleanPlanText(item.ctaAr, 32),
      announcement: cleanPlanText(item.announcement, 80),
    });
    if (out.length >= 32) break;
  }
  return out.length > 0 ? out : undefined;
}

function normalizePlannerProducts(
  value: unknown,
): PlannerProduct[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: PlannerProduct[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const title = cleanPlanText(item.title, 80);
    const price =
      typeof item.price === 'number' && Number.isFinite(item.price)
        ? Math.min(50000, Math.max(0, item.price))
        : 0;
    if (!title || price <= 0) continue;
    const compareAt =
      typeof item.compareAtPrice === 'number' &&
      Number.isFinite(item.compareAtPrice) &&
      item.compareAtPrice > price
        ? Math.min(100000, item.compareAtPrice)
        : undefined;
    out.push({
      title,
      price,
      ...(compareAt ? { compareAtPrice: compareAt } : {}),
      category: cleanPlanText(item.category, 40),
      description: cleanPlanText(item.description, 200),
    });
    if (out.length >= 20) break;
  }
  return out.length > 0 ? out : undefined;
}

/** Full plan whitelist. A plan without its three decision objects
 *  (variant/media/custom-niche) is not a plan — dropped whole. */
export function normalizeBrandPreviewPlan(
  value: unknown,
): BrandPreviewPlan | undefined {
  if (!isRecord(value)) return undefined;
  const variantDecision = normalizeVariantDecision(value.variantDecision);
  const mediaDirective = normalizeMediaDirective(value.mediaDirective);
  const customNiche = normalizeCustomNiche(value.customNiche);
  if (!variantDecision || !mediaDirective || !customNiche) return undefined;
  const imageSearchQueries = cleanStringList(
    value.imageSearchQueries, 6, 80, cleanPlanQuery,
  );
  const categories = cleanStringList(value.categories, 4, 40, cleanPlanText);
  const products = normalizePlannerProducts(value.products);
  return {
    variantDecision,
    mediaDirective,
    customNiche,
    imageSearchQueries:
      imageSearchQueries.length > 0
        ? imageSearchQueries
        : [...new Set(mediaDirective.queries.map((q) => q.query))].slice(0, 6),
    specialTemplatePlans: normalizeSpecialTemplatePlans(
      value.specialTemplatePlans,
    ) ?? [],
    archetypeCopyVariants: normalizeArchetypeCopyVariants(
      value.archetypeCopyVariants,
    ) ?? [],
    ...(categories.length > 0 ? { categories } : {}),
    ...(products ? { products } : {}),
  };
}

const safeHttpsUrl = (value: unknown, max = 600): string => {
  if (typeof value !== 'string') return '';
  const clean = value.trim().slice(0, max);
  if (!clean.startsWith('https://') || /[\s<>"]/.test(clean)) return '';
  try {
    const url = new URL(clean);
    return url.protocol === 'https:' && url.hostname.includes('.')
      ? clean
      : '';
  } catch {
    return '';
  }
};

export function normalizeCustomMediaImages(
  value: unknown,
): CustomMediaImage[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const out: CustomMediaImage[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const url = safeHttpsUrl(item.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const srcset =
      typeof item.srcset === 'string' &&
      item.srcset.length <= 1200 &&
      !/[<>"]/.test(item.srcset) &&
      item.srcset.includes('https://')
        ? item.srcset
        : undefined;
    const license = isRecord(item.license) ? item.license : undefined;
    const attribution = isRecord(item.attribution)
      ? item.attribution
      : undefined;
    out.push({
      id: cleanPlanText(item.id, 80) || `custom-media-${out.length + 1}`,
      provider: cleanId(item.provider, 24) || 'provider',
      url,
      ...(srcset ? { srcset } : {}),
      ...(typeof item.width === 'number' && item.width > 0
        ? { width: Math.round(item.width) }
        : {}),
      ...(typeof item.height === 'number' && item.height > 0
        ? { height: Math.round(item.height) }
        : {}),
      ...(typeof item.orientation === 'string'
        ? { orientation: cleanId(item.orientation, 16) }
        : {}),
      ...(cleanPlanText(item.alt, 160)
        ? { alt: cleanPlanText(item.alt, 160) }
        : {}),
      ...(cleanPlanQuery(item.query)
        ? { query: cleanPlanQuery(item.query) }
        : {}),
      ...(safeHttpsUrl(item.sourceUrl)
        ? { sourceUrl: safeHttpsUrl(item.sourceUrl) }
        : {}),
      ...(cleanPlanText(item.licenseName ?? license?.name, 64)
        ? { licenseName: cleanPlanText(item.licenseName ?? license?.name, 64) }
        : {}),
      ...(cleanPlanText(item.attributionName ?? attribution?.name, 64)
        ? {
            attributionName: cleanPlanText(
              item.attributionName ?? attribution?.name, 64,
            ),
          }
        : {}),
    });
    if (out.length >= 48) break;
  }
  return out.length > 0 ? out : undefined;
}

export function normalizeCustomMediaMeta(
  value: unknown,
): CustomMediaMeta | undefined {
  if (!isRecord(value)) return undefined;
  const cacheKey =
    typeof value.cacheKey === 'string'
      ? value.cacheKey.trim().slice(0, 64)
      : '';
  if (!/^[a-z0-9-]+$/i.test(cacheKey)) return undefined;
  const num = (raw: unknown): number =>
    typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
      ? Math.round(raw)
      : 0;
  return {
    cacheKey,
    source: cleanId(value.source, 24) || 'providers',
    cached: value.cached === true,
    backfilled: num(value.backfilled),
    count: num(value.count),
    fetchedAt: num(value.fetchedAt),
  };
}

/**
 * Whitelist + reconcile every plan field from a raw profile/patch.
 * The nested brandPreviewPlan and the flat fields mirror each
 * other: a valid nested plan wins for its own fields, flat-only
 * input synthesizes the nested plan when the three decision
 * objects are present, and variantsEnabled is always derived
 * (override > decision) so the three can never disagree.
 */
export function normalizeBrandPreviewPlanFields(
  raw: Record<string, unknown>,
): BrandPreviewPlanFields {
  const nested = normalizeBrandPreviewPlan(raw.brandPreviewPlan ?? raw.plan);
  const variantDecision =
    nested?.variantDecision ?? normalizeVariantDecision(raw.variantDecision);
  const customNiche =
    nested?.customNiche ?? normalizeCustomNiche(raw.customNiche);
  const mediaDirective =
    nested?.mediaDirective ?? normalizeMediaDirective(raw.mediaDirective);
  const specialTemplatePlans =
    nested && nested.specialTemplatePlans.length > 0
      ? nested.specialTemplatePlans
      : normalizeSpecialTemplatePlans(raw.specialTemplatePlans);
  const archetypeCopyVariants =
    nested && nested.archetypeCopyVariants.length > 0
      ? nested.archetypeCopyVariants
      : normalizeArchetypeCopyVariants(raw.archetypeCopyVariants);
  const imageSearchQueries = (() => {
    const flat = cleanStringList(raw.imageSearchQueries, 6, 80, cleanPlanQuery);
    if (flat.length > 0) return flat;
    if (nested && nested.imageSearchQueries.length > 0) {
      return nested.imageSearchQueries;
    }
    return mediaDirective
      ? [...new Set(mediaDirective.queries.map((q) => q.query))].slice(0, 6)
      : undefined;
  })();
  const brandPreviewPlan =
    nested ??
    (variantDecision && customNiche && mediaDirective
      ? {
          variantDecision,
          mediaDirective,
          customNiche,
          imageSearchQueries: imageSearchQueries ?? [],
          specialTemplatePlans: specialTemplatePlans ?? [],
          archetypeCopyVariants: archetypeCopyVariants ?? [],
        }
      : undefined);
  const variantsOverride =
    typeof raw.variantsOverride === 'boolean'
      ? raw.variantsOverride
      : undefined;
  const variantsEnabled =
    variantsOverride ??
    variantDecision?.enabled ??
    (typeof raw.variantsEnabled === 'boolean'
      ? raw.variantsEnabled
      : undefined);
  const customNicheLabel =
    customNiche?.labelAr || cleanPlanText(raw.customNicheLabel, 40) || undefined;
  const customMediaImages = normalizeCustomMediaImages(raw.customMediaImages);
  const customMediaMeta = customMediaImages
    ? normalizeCustomMediaMeta(raw.customMediaMeta)
    : undefined;
  return {
    ...(variantsOverride !== undefined ? { variantsOverride } : {}),
    ...(variantsEnabled !== undefined ? { variantsEnabled } : {}),
    ...(variantDecision ? { variantDecision } : {}),
    ...(customNiche ? { customNiche } : {}),
    ...(customNicheLabel ? { customNicheLabel } : {}),
    ...(mediaDirective ? { mediaDirective } : {}),
    ...(imageSearchQueries && imageSearchQueries.length > 0
      ? { imageSearchQueries }
      : {}),
    ...(specialTemplatePlans ? { specialTemplatePlans } : {}),
    ...(archetypeCopyVariants ? { archetypeCopyVariants } : {}),
    ...(brandPreviewPlan ? { brandPreviewPlan } : {}),
    ...(customMediaImages ? { customMediaImages } : {}),
    ...(customMediaMeta ? { customMediaMeta } : {}),
  };
}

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
