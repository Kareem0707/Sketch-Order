// Sketch Order — Universal Brand Preview merge (2026-12-19).
//
// Pure functions that lay the merchant's brand-preview profile over a
// template's store config. No storage, no uploader, no React: type-
// only imports from the preview context keep this module statically
// light wherever template cards/demos import it.
//
// Rules: every preview field is optional and only overrides when
// actually filled; an empty/absent preview returns the config (or
// product list) untouched, same reference, so memoization holds.
// The caller decides whether the preview is active (filled &&
// !paused — see isBrandPreviewActive); these functions just merge.

import type { CustomProduct, CustomStoreConfig } from '../types';
import type {
  BrandPreviewUrls,
  GlobalBrandPreviewData,
  PreviewProductItem,
} from '../context/GlobalBrandPreviewContext';
import { generateStoreSlug } from './auto-slugify';
import { safeUrl } from './safe-url';
import {
  dedupeNicheProductImages,
  despliceCategoryHeroOverrides,
  floorSuggestionsFor,
  getLoadedNicheEngine,
  heroLinesForCopy,
  isStaleAiTag,
  nicheSuggestionCopyFor,
  nicheSuggestionProductsFor,
  type NicheSuggestionRow,
} from '../lib/brandPreviewRegistry';
import {
  ensureProductFloor,
  floorSuggestionsFromProducts,
} from '../lib/productFloor';
import { deriveActiveCategories } from '../lib/activeCategories';
import {
  brandPreviewNicheRelation,
  HARDCODED_COPY_TEMPLATE_IDS,
  isBrandPreviewAdapted,
  type BrandPreviewNicheRelation,
} from '../lib/brandPreviewNicheMatch';
import type { NicheMediaSelection } from './nicheMediaEngine';
import {
  archetypeFamilyForTemplate,
  customMediaForTemplate,
  planCopyForTemplate,
  planVariantSizes,
  widgetCopyOverrides,
} from '../lib/brandPreviewPlan';
import {
  layoutFamilyForPreset,
  layoutPresetById,
  storeLayoutForLite,
} from '../components/storeLayoutLite';

const MAX_CATEGORIES = 4;
const MAX_PRODUCTS = 12;

const clean = (value: string | undefined): string => (value ?? '').trim();

const finiteNonNeg = (value: number | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

/** Products that can actually render: titled rows only, capped. */
function titledProducts(
  preview: GlobalBrandPreviewData | null | undefined,
): PreviewProductItem[] {
  const staleAi = preview ? isStaleAiTag(preview) : false;
  return (preview?.products ?? [])
    .filter(
      (product) =>
        clean(product.title) !== '' &&
        !(staleAi && product.source === 'ai_auto'),
    )
    .slice(0, MAX_PRODUCTS);
}

/** Scalar preview field unless it is stale ai_auto copy stamped
 *  for another niche (provenance defense-in-depth). */
function freshPreviewField(
  preview: GlobalBrandPreviewData,
  field: 'heroTitle' | 'description' | 'announcementBar' | 'heroLine1' | 'heroLine2',
): string {
  const value = clean(preview[field]);
  if (!value) return '';
  if (isStaleAiTag(preview) && preview.fieldSources?.[field] === 'ai_auto') {
    return '';
  }
  return value;
}

function previewCategories(
  preview: GlobalBrandPreviewData | null | undefined,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const staleAi = preview ? isStaleAiTag(preview) : false;
  for (const category of preview?.categories ?? []) {
    if (staleAi && preview?.categorySources?.[category] === 'ai_auto') {
      continue;
    }
    const name = clean(category);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
    if (out.length >= MAX_CATEGORIES) break;
  }
  return out;
}

/**
 * Module 4 niche selection for one template, or null when there is
 * no niche, nicheMatchImages is off, or the lazy engine has not
 * loaded yet (awaitBrandPreviewUrls waits for it on Studio/Buy
 * import; cards use the context's derived URLs meanwhile).
 */
function nicheSelectionFor(
  preview: GlobalBrandPreviewData | null | undefined,
  templateSlug: string | undefined,
  productCount: number,
  relation: BrandPreviewNicheRelation = 'off',
  products?: readonly { category?: string | null; title?: string | null }[],
): NicheMediaSelection | null {
  const engine = getLoadedNicheEngine();
  // Same-niche preservation (module 1): native photos stay; only
  // merchant uploads replace them. 'none' behaves the same.
  if (
    !engine ||
    !preview?.niche ||
    !isBrandPreviewAdapted(relation, preview.nicheMatchImages)
  ) {
    return null;
  }
  if (!engine.isBrandPreviewNiche(preview.niche)) return null;
  return engine.nicheMediaForTemplate({
    niche: preview.niche,
    subStyle: preview.subStyle,
    templateSlug: templateSlug || preview.storeName?.trim() || preview.niche,
    productCount,
    // Exact per-product bucket allocation (integration G).
    products,
  });
}

/**
 * Merge the merchant's preview products into a template's list.
 *
 * - 'prepend': merchant products first, template products after.
 * - 'only_mine': merchant products only — but with zero titled
 *   merchant products the template list survives (an empty profile
 *   must never blank a store).
 * - Image priority per merchant product: own upload (imageId-
 *   backed) > niche media (Module 4, per-template slug) > derived
 *   niche URL from the context > template product at the same
 *   position (cycling) > `fallbackImage`. Category inherits the
 *   same way, then the first preview category, then 'عام'.
 * - smartComplete with <2 titled products tops up to 4 with
 *   editable niche suggestions (brand-preview-smart-* ids).
 * - Ids are namespaced `brand-preview-<id>` so they can never
 *   collide with template product ids in cart/merge logic.
 * - Sizes come from the variant decision (never M/L/XL injected
 *   onto non-apparel); compareAtPrice becomes originalPrice
 *   only when it is actually above the price.
 */
export function mergePreviewProducts(
  templateProducts: CustomProduct[],
  preview: GlobalBrandPreviewData | null | undefined,
  productUrls: Record<string, string>,
  fallbackImage: string,
  templateSlug?: string,
  relation: BrandPreviewNicheRelation = 'off',
): CustomProduct[] {
  const mine = titledProducts(preview);
  const engine = getLoadedNicheEngine();
  const adapted = isBrandPreviewAdapted(relation, preview?.nicheMatchImages);
  const smart =
    adapted &&
    engine &&
    preview?.niche &&
    engine.isBrandPreviewNiche(preview.niche) &&
    preview.smartComplete === true &&
    mine.length < 2
      ? nicheSuggestionProductsFor(
          preview.niche,
          preview.subStyle,
          templateSlug,
        ).slice(0, 4 - mine.length)
      : [];
  const adaptedNiche =
    adapted && engine && preview?.niche && engine.isBrandPreviewNiche(preview.niche)
      ? preview.niche
      : undefined;
  if (mine.length === 0 && smart.length === 0 && !adaptedNiche) {
    if (templateProducts.length >= 12) return templateProducts;
    return ensureProductFloor(templateProducts, {
      suggestions: floorSuggestionsFor(preview?.niche, templateSlug).length
        ? floorSuggestionsFor(preview?.niche, templateSlug)
        : floorSuggestionsFromProducts(templateProducts),
      fallbackImage,
      defaultCategory: previewCategories(preview)[0],
      sizesForRow: (row, suggestion) =>
        planVariantSizes({
          fields: preview ?? undefined,
          niche: preview?.niche,
          existingSizes: row.sizes?.length ? row.sizes : suggestion?.sizes,
        }),
    });
  }

  // One allocator slice for head + tail + floor spares (<=32 rows):
  // unique images per row, no cycling a 12-image slice.
  const selection = nicheSelectionFor(preview, templateSlug, 40, relation, [
    ...mine.map((prod) => ({ category: prod.category, title: prod.title })),
    ...smart.map((prod) => ({ category: prod.category, title: prod.title })),
  ]);
  const customProducts = adapted
    ? customMediaForTemplate({
        images: preview?.customMediaImages,
        templateSlug: templateSlug || preview?.storeName?.trim() || preview?.niche || '',
        productCount: 40,
        backfill: selection
          ? {
              hero: selection.hero,
              secondary: selection.secondary,
              products: selection.products,
            }
          : undefined,
      }).products
    : [];
  const usedImages = new Set<string>();
  const exactImage = (
    category: string | undefined,
    title: string | undefined,
    slot: number,
  ): string | undefined => {
    if (!adaptedNiche || !engine) return undefined;
    const url = engine.nicheProductImageUrl({
      niche: adaptedNiche,
      subStyle: preview?.subStyle,
      category,
      title,
      templateSlug: templateSlug || adaptedNiche,
      slot,
      exclude: [...usedImages],
    });
    return url && !usedImages.has(url) ? url : undefined;
  };
  const claimImage = (url: string): string => {
    if (url) usedImages.add(url);
    return url;
  };
  const sizesFor = (existing?: readonly string[] | null): string[] =>
    planVariantSizes({
      fields: preview ?? undefined,
      niche: preview?.niche,
      existingSizes: existing,
    });
  const categories = previewCategories(preview);
  const preserveImageIds = new Set<string>();
  const converted: CustomProduct[] = mine.map((product, index) => {
    const inherited =
      templateProducts.length > 0
        ? templateProducts[index % templateProducts.length]
        : undefined;
    const ownUpload = product.imageId
      ? productUrls[product.id] ||
        (product.imageObjectUrl?.startsWith('blob:')
          ? product.imageObjectUrl
          : '')
      : '';
    const imageUrl = claimImage(
      ownUpload ||
        exactImage(product.category, product.title, index) ||
        customProducts[index] ||
        selection?.products[index] ||
        (adapted ? productUrls[product.id] : undefined) ||
        inherited?.imageUrl ||
        fallbackImage,
    );
    if (ownUpload) preserveImageIds.add(`brand-preview-${product.id}`);
    const price = finiteNonNeg(product.price);
    const compareAt = finiteNonNeg(product.compareAtPrice ?? product.compareAt);
    const convertedProduct: CustomProduct = {
      id: `brand-preview-${product.id}`,
      name: clean(product.title),
      price,
      category:
        clean(product.category) ||
        (adaptedNiche ? categories[0] : inherited?.category) ||
        'عام',
      imageUrl,
      sizes: sizesFor(),
      visible: true,
    };
    if (compareAt > price) convertedProduct.originalPrice = compareAt;
    const description = clean(product.description);
    if (description) convertedProduct.description = description;
    if (imageUrl) convertedProduct.gallery = [imageUrl];
    return convertedProduct;
  });

  const suggested: CustomProduct[] = smart.map((product, index) => {
    const slot = mine.length + index;
    const inherited =
      templateProducts.length > 0
        ? templateProducts[slot % templateProducts.length]
        : undefined;
    const imageUrl = claimImage(
      exactImage(product.category, product.title, slot) ||
        customProducts[slot] ||
        selection?.products[slot] ||
        inherited?.imageUrl ||
        fallbackImage,
    );
    const convertedProduct: CustomProduct = {
      id: `brand-preview-smart-${index + 1}`,
      name: product.title,
      price: product.price,
      category: product.category || categories[0] || 'عام',
      imageUrl,
      sizes: sizesFor(product.sizes),
      visible: true,
    };
    if (product.compareAtPrice && product.compareAtPrice > product.price) {
      convertedProduct.originalPrice = product.compareAtPrice;
    }
    if (product.colors?.length) {
      convertedProduct.colors = product.colors.map((c) => ({ ...c }));
    }
    if (product.description) convertedProduct.description = product.description;
    if (imageUrl) convertedProduct.gallery = [imageUrl];
    return convertedProduct;
  });

  const head = [...converted, ...suggested];
  const floor = (rows: CustomProduct[]): CustomProduct[] => {
    const floored = ensureProductFloor(rows, {
      suggestions: floorSuggestionsFor(preview?.niche, templateSlug).length
        ? floorSuggestionsFor(preview?.niche, templateSlug)
        : floorSuggestionsFromProducts(templateProducts),
      fallbackImage,
      imageForSlot: (slot) => customProducts[slot] || selection?.products[slot],
      defaultCategory: categories[0],
      sizesForRow: (row, suggestion) =>
        sizesFor(row.sizes?.length ? row.sizes : suggestion?.sizes),
    });
    return adaptedNiche
      ? dedupeNicheProductImages(floored, {
          niche: adaptedNiche,
          subStyle: preview?.subStyle,
          spareImages: [...customProducts, ...(selection?.products ?? [])],
          excludeImages: [fallbackImage],
          preserveIds: preserveImageIds,
        })
      : floored;
  };
  if (preview?.productMergeMode === 'only_mine') return floor(head);
  if (!adaptedNiche || !engine) return floor([...head, ...templateProducts]);
  // Module 3 zero-leftover tail: off-niche template products are
  // fully transformed to seeded niche copy — the lazy copy bank's
  // 40 complete rows (rotation continuing after the head, titles
  // already shown skipped) once loaded, so title/description stay
  // unique across the adapted catalog; no pizza/plant/keyboard
  // strings survive in a fashion store.
  const bankRows = nicheSuggestionProductsFor(
    adaptedNiche,
    preview?.subStyle,
    templateSlug,
  );
  const bankCategories =
    nicheSuggestionCopyFor(adaptedNiche, templateSlug)?.categories ??
    engine.smartCompleteSuggestions(adaptedNiche, preview?.subStyle, templateSlug)
      .categories;
  const usedTitles = new Set(head.map((row) => row.name.trim().toLowerCase()));
  let bankCursor = head.length;
  const nextSuggestion = (): NicheSuggestionRow | undefined => {
    for (let probe = 0; probe < bankRows.length; probe += 1) {
      const candidate = bankRows[(bankCursor + probe) % bankRows.length];
      if (candidate && !usedTitles.has(candidate.title.trim().toLowerCase())) {
        bankCursor = bankCursor + probe + 1;
        usedTitles.add(candidate.title.trim().toLowerCase());
        return candidate;
      }
    }
    return undefined;
  };
  // Adapted tail: when the suggestion bank is exhausted (engine
  // fallback bank has 18 rows before the lazy 40-row copy bank
  // lands), DROP the row — never leak the native product name /
  // category into an off-niche preview.
  const tail = templateProducts.flatMap((product, i) => {
    const slot = head.length + i;
    const suggestion = nextSuggestion();
    if (!suggestion) return [];
    const imageUrl = claimImage(
      exactImage(suggestion?.category, suggestion?.title, slot) ||
        customProducts[slot] ||
        selection?.products[slot] ||
        product.imageUrl,
    );
    return [{
      ...product,
      name: suggestion?.title || product.name,
      price: suggestion?.price ?? product.price,
      ...(suggestion?.compareAtPrice &&
      suggestion.compareAtPrice > suggestion.price
        ? { originalPrice: suggestion.compareAtPrice }
        : {}),
      sizes: sizesFor(suggestion?.sizes ?? product.sizes),
      ...(suggestion?.colors?.length
        ? { colors: suggestion.colors.map((c) => ({ ...c })) }
        : {}),
      category:
        suggestion?.category || categories[0] || bankCategories[0] || 'عام',
      description: suggestion?.description || '',
      imageUrl,
      gallery: imageUrl ? [imageUrl] : product.gallery,
    }];
  });
  return floor([...head, ...tail]);
}

function hasAnyPreviewField(
  preview: GlobalBrandPreviewData,
  urls: BrandPreviewUrls,
): boolean {
  return Boolean(
    clean(preview.storeName) ||
      clean(preview.heroTitle) ||
      clean(preview.heroLine1) ||
      clean(preview.description) ||
      clean(preview.announcementBar) ||
      clean(preview.accentColor) ||
      clean(preview.fontFamily) ||
      clean(preview.whatsappPhone) ||
      clean(preview.contactEmail) ||
      clean(preview.locationText) ||
      clean(preview.workingHours) ||
      clean(preview.instagramUrl) ||
      clean(preview.facebookUrl) ||
      clean(preview.tiktokUrl) ||
      previewCategories(preview).length > 0 ||
      titledProducts(preview).length > 0 ||
      // Module 4: niche alone merges (niche media + smartComplete).
      clean(preview.niche) ||
      urls.logo ||
      urls.hero ||
      urls.secondary ||
      Object.keys(urls.products).length > 0,
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HEX_RE = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * Apply the brand preview over a store config. Only filled fields
 * override; accentColor/fontFamily apply only when set (Special
 * templates strip design keys downstream as usual — this merge does
 * not bypass template-tiers).
 *
 * copyOverrides: paradigm templates hardcode their brand copy, so
 * the old storeName/tagline exact strings are mapped to the new
 * name/tagline (exact text-node match only, existing merchant
 * overrides never overwritten). When both description and heroTitle
 * are set, tagline carries the description and the old-tagline key
 * carries the heroTitle, so the headline slot shows the hero title
 * while generic renderers show the description as the tagline.
 */
export function applyBrandPreviewToConfig(
  config: CustomStoreConfig,
  preview: GlobalBrandPreviewData | null | undefined,
  urls: BrandPreviewUrls,
): CustomStoreConfig {
  if (!preview || !hasAnyPreviewField(preview, urls)) return config;

  const next: CustomStoreConfig = { ...config };

  const storeName = clean(preview.storeName);
  if (storeName) next.storeName = storeName;
  // Module 4: logo-only branding travels into Studio/Buy config.
  if (preview.showStoreNameWithLogo === false) {
    next.showStoreNameWithLogo = false;
  }
  // Module 1 relation: template native niche (config taxonomy +
  // id overrides) vs merchant niche. Same/none preserve native
  // photos/copy; off adapts fully.
  const relation = brandPreviewNicheRelation(
    preview.niche,
    config.templateId,
    config.niche,
  );
  const adapted = isBrandPreviewAdapted(relation, preview.nicheMatchImages);

  // Module 4 smartComplete: editable niche suggestions fill only
  // the fields the merchant left empty (never overwrite).
  const engine = getLoadedNicheEngine();
  const nicheValid =
    preview.niche && engine?.isBrandPreviewNiche(preview.niche)
      ? preview.niche
      : undefined;
  // Suggestion copy fills empty fields when the merchant opted
  // into smartComplete OR the template is off-niche (module 1
  // full transform: copy adapts even without the toggle).
  // Same-niche never receives suggestion copy — native copy wins.
  const engineSuggestions =
    engine &&
    nicheValid &&
    relation !== 'same' &&
    (preview.smartComplete === true || adapted)
      ? engine.smartCompleteSuggestions(nicheValid, preview.subStyle, config.templateId)
      : null;
  // Lazy copy bank (30 Arabic variants + bank categories) wins when
  // loaded; the engine bank is the pre-load fallback.
  const copyBankCopy = engineSuggestions
    ? nicheSuggestionCopyFor(
        nicheValid,
        config.templateId,
        preview.variantPreference,
      )
    : null;
  // Planner plan copy (integration G): Special plan / archetype
  // family variant for THIS template's structure. Family derives
  // from the config's layout preset (same preset the card used).
  const presetId =
    config.layoutPreset ??
    storeLayoutForLite(config.templateId, config.niche === 'food' ? 'food' : undefined);
  const preset = layoutPresetById(presetId);
  const planCopy =
    adapted || preview.smartComplete === true
      ? planCopyForTemplate(
          preview,
          config.templateId,
          archetypeFamilyForTemplate({
            templateId: config.templateId,
            layoutFamily: layoutFamilyForPreset(presetId),
            heroAxis: preset?.axes.hero,
            productsAxis: preset?.axes.products,
            niche: preview.niche,
          }),
        )
      : null;
  const suggestions = engineSuggestions
    ? {
        ...engineSuggestions,
        ...(copyBankCopy
          ? {
              heroTitle: copyBankCopy.heroTitle,
              description: copyBankCopy.description,
              categories: copyBankCopy.categories,
            }
          : {}),
        ...(planCopy?.heroTitle ? { heroTitle: planCopy.heroTitle } : {}),
        ...(planCopy?.subtitle ? { description: planCopy.subtitle } : {}),
      }
    : planCopy
      ? {
          heroTitle: planCopy.heroTitle,
          description: planCopy.subtitle,
          categories: previewCategories(preview),
          accentColor: '',
          products: [],
          tone: '',
        }
      : null;

  // AI-auto copy is a single global suggestion; per-template
  // variants must win or every cover repeats the same headline
  // (e.g. one fashion phrase across all 153). Merchant-typed
  // (source=user, or legacy non-suggestion) copy still wins.
  const isAiField = (field: 'heroTitle' | 'description') =>
    preview.fieldSources?.[field] === 'ai_auto' ||
    clean(preview[field]) === clean(preview.suggestedFields?.[field]);
  const description = isAiField('description')
    ? suggestions?.description || freshPreviewField(preview, 'description')
    : freshPreviewField(preview, 'description') ||
      (suggestions?.description ?? '');
  const heroTitle = isAiField('heroTitle')
    ? suggestions?.heroTitle || freshPreviewField(preview, 'heroTitle')
    : freshPreviewField(preview, 'heroTitle') ||
      (suggestions?.heroTitle ?? '');
  // Merchant-typed hero title (provenance user; legacy fallback:
  // not equal to its suggestion tag) is honored over every
  // suggestion: it becomes the tagline/headline even when a
  // suggested description exists.
  const merchantHero =
    freshPreviewField(preview, 'heroTitle') &&
    (preview.fieldSources?.heroTitle === 'user' ||
      (preview.fieldSources?.heroTitle === undefined &&
        clean(preview.heroTitle) !==
          clean(preview.suggestedFields?.heroTitle)))
      ? clean(preview.heroTitle)
      : '';
  const tagline = merchantHero || description || heroTitle;
  if (tagline) next.tagline = tagline;

  // Image priority: merchant upload (imageId-backed URL) > niche
  // media picked per template slug > derived niche URL from the
  // context > the template's own image (config.images untouched).
  const selection = nicheSelectionFor(
    preview,
    config.templateId,
    Math.max(6, preview.products?.length ?? 0),
    relation,
    (preview.products ?? []).map((prod) => ({
      category: prod.category,
      title: prod.title,
    })),
  );
  const customAlloc = adapted
    ? customMediaForTemplate({
        images: preview.customMediaImages,
        templateSlug: config.templateId,
        productCount: Math.max(6, preview.products?.length ?? 0),
        backfill: selection
          ? {
              hero: selection.hero,
              secondary: selection.secondary,
              products: selection.products,
            }
          : undefined,
      })
    : null;
  const derivedAllowed = adapted;
  const heroImage =
    (preview.heroImageId ? urls.hero : undefined) ||
    customAlloc?.hero ||
    selection?.hero ||
    (derivedAllowed ? urls.hero : undefined);
  const bannerImage =
    (preview.secondaryImageId ? urls.secondary : undefined) ||
    customAlloc?.secondary ||
    selection?.secondary ||
    (derivedAllowed ? urls.secondary : undefined);
  if (urls.logo || heroImage || bannerImage) {
    next.images = {
      ...config.images,
      ...(urls.logo ? { logo: urls.logo } : {}),
      ...(heroImage ? { hero: heroImage } : {}),
      ...(bannerImage ? { banner: bannerImage } : {}),
    };
  }

  // Niche carry-over: fields + mapped config niche travel into
  // Studio/Buy alongside the image URLs above.
  if (nicheValid && engine) {
    next.brandNiche = nicheValid;
    next.brandSubStyle = engine.normalizeSubStyle(
      nicheValid,
      preview.subStyle,
    );
    const brief = clean(preview.nicheBrief);
    if (brief) next.nicheBrief = brief;
    next.niche = engine.CONFIG_NICHE_BY_PREVIEW_NICHE[
      nicheValid
    ] as CustomStoreConfig['niche'];
  }
  // Planner-plan carry-over (integration G): decision/custom
  // niche/media travel into Studio/Buy/live config so variant
  // policy + pill + images survive the purchase. Whitelisted
  // already by context normalize; copied verbatim.
  if (preview.variantsOverride !== undefined) {
    next.variantsOverride = preview.variantsOverride;
  }
  if (preview.variantsEnabled !== undefined) {
    next.variantsEnabled = preview.variantsEnabled;
  }
  if (preview.variantDecision) next.variantDecision = preview.variantDecision;
  if (preview.customNiche) next.customNiche = preview.customNiche;
  if (preview.customNicheLabel) {
    next.customNicheLabel = preview.customNicheLabel;
  }
  if (preview.brandPreviewPlan) {
    next.brandPreviewPlan = preview.brandPreviewPlan;
  }
  if (preview.customMediaImages?.length) {
    next.customMediaImages = preview.customMediaImages;
  }

  const fallbackImage =
    heroImage || config.images?.hero || config.products[0]?.imageUrl || '';
  next.products = mergePreviewProducts(
    config.products,
    preview,
    urls.products,
    fallbackImage,
    config.templateId,
    relation,
  );

  const categories = previewCategories(preview);
  if (nicheValid) {
    // Niche active (adapted, same, or general): tabs derive from
    // the actual floored products — preferred order merchant
    // categories, then suggestion categories, then the native list
    // — so no tab is ever empty (general smartComplete categories
    // like الأكثر مبيعاً orphaned native catalogs before). Same-
    // niche keeps every populated native tab (no 4-cap truncation).
    const preferred = [
      ...categories,
      ...(suggestions?.categories ?? []),
      ...(config.categories ?? []),
    ];
    next.categories = deriveActiveCategories(next.products, {
      preferredOrder: preferred,
      maxTabs:
        relation === 'same'
          ? Math.max(MAX_CATEGORIES, (config.categories ?? []).length)
          : MAX_CATEGORIES,
    }).categories;
    if (next.categories.length === 0 && categories.length > 0) {
      next.categories = categories;
    }
  } else if (categories.length > 0) {
    // Explicit merchant categories replace on every relation;
    // same-niche card surfaces merge for display, the bought
    // config keeps exactly what the merchant entered.
    next.categories = categories;
  } else if (preview.productMergeMode === 'only_mine') {
    // Only-mine products with their own categories: the category bar
    // must match the products actually shown, not the template's.
    const productCategories = [
      ...new Set(
        titledProducts(preview)
          .map((product) => clean(product.category))
          .filter(Boolean),
      ),
    ].slice(0, MAX_CATEGORIES);
    if (productCategories.length > 0) next.categories = productCategories;
  }

  const whatsappPhone = clean(preview.whatsappPhone);
  if (whatsappPhone.replace(/\D/g, '').length >= 7) {
    // Kept in the merchant's own format (010... or +20...): the
    // storefront whatsappLinkFor normalizer handles both.
    next.whatsappNumber = whatsappPhone;
  }

  const accentColor = clean(preview.accentColor);
  if (accentColor && HEX_RE.test(accentColor)) next.accentColor = accentColor;

  const fontFamily = clean(preview.fontFamily).replace(/[<>{};]/g, '').trim();
  if (fontFamily) next.fontFamily = fontFamily;

  const announcementText =
    freshPreviewField(preview, 'announcementBar') ||
    planCopy?.announcement ||
    planCopy?.widgetCopy['announcement-bar'] ||
    planCopy?.widgetCopy['ticker-marquee'] ||
    '';
  if (announcementText) next.announcementText = announcementText;
  const locationText = clean(preview.locationText);
  if (locationText) next.locationText = locationText;
  const workingHours = clean(preview.workingHours);
  if (workingHours) next.workingHours = workingHours;
  const contactEmail = clean(preview.contactEmail);
  if (contactEmail && EMAIL_RE.test(contactEmail)) next.contactEmail = contactEmail;

  const socialLinks = {
    ...config.socialLinks,
    ...(safeUrl(clean(preview.instagramUrl))
      ? { instagram: safeUrl(clean(preview.instagramUrl)) }
      : {}),
    ...(safeUrl(clean(preview.facebookUrl))
      ? { facebook: safeUrl(clean(preview.facebookUrl)) }
      : {}),
    ...(safeUrl(clean(preview.tiktokUrl))
      ? { tiktok: safeUrl(clean(preview.tiktokUrl)) }
      : {}),
  };
  if (Object.keys(socialLinks).length > 0) next.socialLinks = socialLinks;

  // Exact-string copy overrides for hardcoded paradigm copy.
  const overrides: Record<string, string> = { ...(config.copyOverrides ?? {}) };
  let overridesChanged = false;
  const mapExact = (from: string, to: string): void => {
    const key = from.trim();
    if (!key || !to || key === to || overrides[key] !== undefined) return;
    overrides[key] = to;
    overridesChanged = true;
  };
  if (storeName) mapExact(config.storeName, storeName);
  if (description && heroTitle) mapExact(config.tagline, heroTitle);
  else if (tagline) mapExact(config.tagline, tagline);
  // Real off-niche adaptation (2026-12-19): every hardcoded native
  // string/photo maps onto the merchant niche so Studio/Buy/bought
  // store match the adapted cover. Merchant's own existing
  // overrides always win (mapExact / existing image keys).
  if (adapted && engine && nicheValid && config.templateId) {
    const adaptation = engine.adaptationOverrides({
      templateSlug: config.templateId,
      niche: nicheValid,
      subStyle: preview.subStyle,
      forceAll: HARDCODED_COPY_TEMPLATE_IDS.has(config.templateId),
      storeName: storeName || undefined,
      heroTitle: heroTitle || undefined,
      description: description || undefined,
      categories: next.categories,
      imageTargets: [
        heroImage,
        ...next.products.map((prod) => prod.imageUrl),
      ],
      // Merchant niche copy is Arabic, so adaptation replacements
      // are Arabic pools even on English-native templates (Inferno
      // storeLanguage 'en' leaked Streetwear/Essentials copy).
      lang: 'ar',
    });
    // Hero lines come from the dedicated heroLine1/2 (preview /
    // copy variant), never from categories spliced into short
    // native hero fragments. Native category chips keep theirs.
    const heroLines = heroLinesForCopy(heroTitle, {
      heroLine1:
        freshPreviewField(preview, 'heroLine1') ||
        planCopy?.heroLine1 ||
        copyBankCopy?.heroLine1,
      heroLine2:
        freshPreviewField(preview, 'heroLine2') ||
        planCopy?.heroLine2 ||
        copyBankCopy?.heroLine2,
    });
    const desplicedCopy = despliceCategoryHeroOverrides(adaptation.copy, {
      categories: [
        ...(next.categories ?? []),
        ...previewCategories(preview),
        ...(suggestions?.categories ?? []),
      ],
      ...heroLines,
      eyebrow: copyBankCopy?.eyebrow,
      heroTitle,
      nativeCategories: config.categories,
    });
    for (const [from, to] of Object.entries(desplicedCopy)) {
      const existing = overrides[from.trim()];
      if (
        existing !== undefined &&
        existing !== to &&
        (/[A-Za-z]{3,}/.test(existing) ||
          engine.isOffNicheText(existing, nicheValid) ||
          /لوحة تحكم|محتشم|The Perfect Bite/.test(existing))
      ) {
        // A stale English/off-niche override must not survive an
        // Arabic niche adaptation; merchant Arabic copy still wins.
        overrides[from.trim()] = to;
        overridesChanged = true;
      } else {
        mapExact(from, to);
      }
    }
    const imageOverrides: Record<string, string> = {
      ...(config.imageOverrides ?? {}),
    };
    let imagesChanged = false;
    for (const [from, to] of Object.entries(adaptation.images)) {
      if (imageOverrides[from] === undefined) {
        imageOverrides[from] = to;
        imagesChanged = true;
      }
    }
    if (imagesChanged) next.imageOverrides = imageOverrides;
  }
  // Planner widget copy replaces known native widget strings
  // (existing merchant overrides still win via mapExact).
  for (const [from, to] of Object.entries(
    widgetCopyOverrides(planCopy?.widgetCopy),
  )) {
    mapExact(from, to);
  }
  if (overridesChanged) next.copyOverrides = overrides;

  return next;
}

/**
 * Preview slug for a brand name, via the shared auto-slugify
 * (Arabic transliteration, filler stripping). Falls back to
 * 'my-store' when the name yields nothing slug-able, so preview
 * links always have a segment.
 */
export function previewSlug(name: string | null | undefined): string {
  return generateStoreSlug(clean(name ?? undefined)) || 'my-store';
}
