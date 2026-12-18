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
 * Merge the merchant's preview products into a template's list.
 *
 * - 'prepend': merchant products first, template products after.
 * - 'only_mine': merchant products only — but with zero titled
 *   merchant products the template list survives (an empty profile
 *   must never blank a store).
 * - A merchant product without its own image inherits the template
 *   product's image at the same position (cycling), then
 *   `fallbackImage`; category inherits the same way, then the first
 *   preview category, then 'عام'.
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
): CustomProduct[] {
  const mine = titledProducts(preview);
  if (mine.length === 0) return templateProducts;

  const categories = previewCategories(preview);
  const converted: CustomProduct[] = mine.map((product, index) => {
    const inherited =
      templateProducts.length > 0
        ? templateProducts[index % templateProducts.length]
        : undefined;
    const ownUrl =
      productUrls[product.id] ||
      (product.imageObjectUrl?.startsWith('blob:') ? product.imageObjectUrl : '');
    const imageUrl = ownUrl || inherited?.imageUrl || fallbackImage;
    const price = finiteNonNeg(product.price);
    const compareAt = finiteNonNeg(product.compareAtPrice ?? product.compareAt);
    const convertedProduct: CustomProduct = {
      id: `brand-preview-${product.id}`,
      name: clean(product.title),
      price,
      category: clean(product.category) || inherited?.category || categories[0] || 'عام',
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

  return preview?.productMergeMode === 'only_mine'
    ? converted
    : [...converted, ...templateProducts];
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

  const description = clean(preview.description);
  const heroTitle = clean(preview.heroTitle);
  const tagline = description || heroTitle;
  if (tagline) next.tagline = tagline;

  if (urls.logo || urls.hero || urls.secondary) {
    next.images = {
      ...config.images,
      ...(urls.logo ? { logo: urls.logo } : {}),
      ...(urls.hero ? { hero: urls.hero } : {}),
      ...(urls.secondary ? { banner: urls.secondary } : {}),
    };
  }

  const fallbackImage =
    urls.hero || config.images?.hero || config.products[0]?.imageUrl || '';
  next.products = mergePreviewProducts(
    config.products,
    preview,
    urls.products,
    fallbackImage,
  );

  const categories = previewCategories(preview);
  if (categories.length > 0) {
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
