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
  floorSuggestionsFor,
  getLoadedNicheEngine,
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

const MAX_CATEGORIES = 4;
const MAX_PRODUCTS = 12;
const PREVIEW_SIZES = ['M', 'L', 'XL'];

const clean = (value: string | undefined): string => (value ?? '').trim();

const finiteNonNeg = (value: number | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

/** Products that can actually render: titled rows only, capped. */
function titledProducts(
  preview: GlobalBrandPreviewData | null | undefined,
): PreviewProductItem[] {
  return (preview?.products ?? [])
    .filter((product) => clean(product.title) !== '')
    .slice(0, MAX_PRODUCTS);
}

function previewCategories(
  preview: GlobalBrandPreviewData | null | undefined,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const category of preview?.categories ?? []) {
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
 * - Sizes default to M/L/XL; compareAtPrice becomes originalPrice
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
    });
  }

  // One allocator slice for head + tail + floor spares (<=32 rows):
  // unique images per row, no cycling a 12-image slice.
  const selection = nicheSelectionFor(preview, templateSlug, 40, relation);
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
    const imageUrl =
      ownUpload ||
      (adaptedNiche === 'fashion' && engine
        ? engine.fashionGarmentImageUrl(
            product.category || product.title,
            templateSlug || adaptedNiche,
            index,
          ) ?? undefined
        : undefined) ||
      selection?.products[index] ||
      (adapted ? productUrls[product.id] : undefined) ||
      inherited?.imageUrl ||
      fallbackImage;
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
      sizes: [...PREVIEW_SIZES],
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
    const imageUrl =
      (adaptedNiche === 'fashion' && engine
        ? engine.fashionGarmentImageUrl(
            product.category || product.title,
            templateSlug || adaptedNiche,
            slot,
          ) ?? undefined
        : undefined) ||
      selection?.products[slot] ||
      inherited?.imageUrl ||
      fallbackImage;
    const convertedProduct: CustomProduct = {
      id: `brand-preview-smart-${index + 1}`,
      name: product.title,
      price: product.price,
      category: product.category || categories[0] || 'عام',
      imageUrl,
      sizes: product.sizes?.length ? [...product.sizes] : [...PREVIEW_SIZES],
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
      imageForSlot: (slot) => selection?.products[slot],
      defaultCategory: categories[0],
      defaultSizes: [...PREVIEW_SIZES],
    });
    return adaptedNiche
      ? dedupeNicheProductImages(floored, {
          niche: adaptedNiche,
          subStyle: preview?.subStyle,
          spareImages: selection?.products ?? [],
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
  const tail = templateProducts.map((product, i) => {
    const slot = head.length + i;
    const suggestion = nextSuggestion();
    const imageUrl =
      (adaptedNiche === 'fashion' && engine
        ? engine.fashionGarmentImageUrl(
            suggestion?.category || suggestion?.title,
            templateSlug || adaptedNiche,
            slot,
          ) ?? undefined
        : undefined) ||
      selection?.products[slot] ||
      product.imageUrl;
    return {
      ...product,
      name: suggestion?.title || product.name,
      price: suggestion?.price ?? product.price,
      ...(suggestion?.compareAtPrice &&
      suggestion.compareAtPrice > suggestion.price
        ? { originalPrice: suggestion.compareAtPrice }
        : {}),
      ...(suggestion?.sizes?.length ? { sizes: [...suggestion.sizes] } : {}),
      ...(suggestion?.colors?.length
        ? { colors: suggestion.colors.map((c) => ({ ...c })) }
        : {}),
      category:
        suggestion?.category || categories[0] || bankCategories[0] || 'عام',
      description: suggestion?.description || '',
      imageUrl,
      gallery: imageUrl ? [imageUrl] : product.gallery,
    };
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
    ? nicheSuggestionCopyFor(nicheValid, config.templateId)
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
      }
    : null;

  const description =
    clean(preview.description) || (suggestions?.description ?? '');
  const heroTitle = clean(preview.heroTitle) || (suggestions?.heroTitle ?? '');
  // Merchant-typed hero title (not an analysis suggestion still
  // equal to its tag) is honored over every suggestion: it becomes
  // the tagline/headline even when a suggested description exists.
  const merchantHero =
    clean(preview.heroTitle) &&
    clean(preview.heroTitle) !== clean(preview.suggestedFields?.heroTitle)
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
  );
  const derivedAllowed = adapted;
  const heroImage =
    (preview.heroImageId ? urls.hero : undefined) ||
    selection?.hero ||
    (derivedAllowed ? urls.hero : undefined);
  const bannerImage =
    (preview.secondaryImageId ? urls.secondary : undefined) ||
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

  const announcementText = clean(preview.announcementBar);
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
    for (const [from, to] of Object.entries(adaptation.copy)) {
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
