// Brand Preview plan normalization (split from brandPreviewPlan.ts,
// bundle trim 2026-12-23).
//
// The live store's sanitize path (lib/storeSanitize) needs ONLY
// normalizeBrandPreviewPlanFields — the whitelist every plan field
// passes through before it is persisted, merged into a store
// config, or rendered. The preview-only helpers (archetype family /
// plan copy / custom-media allocation) stay in brandPreviewPlan.ts,
// which re-exports everything here so existing importers are
// unchanged; storeSanitize imports this module directly so those
// helpers leave the store static closure. Types are type-only
// imports (erased) — no runtime cycle.
import type {
  ArchetypeCopyVariant,
  BrandPreviewPlan,
  BrandPreviewPlanFields,
  CustomMediaImage,
  CustomMediaMeta,
  CustomNiche,
  ImageSearchQuery,
  MediaDirective,
  PlannerProduct,
  SpecialTemplatePlan,
  VariantAxis,
  VariantDecision,
} from './brandPreviewPlan.js';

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
