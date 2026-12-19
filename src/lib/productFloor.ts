// Sketch Order — brand-preview product floor (2026-12-19, Task A).
//
// Every merged brand-preview catalog (all 153 templates, any niche,
// prepend or only_mine, Studio/Buy config merge and card lite merge)
// resolves to at least 12 products, topped up toward 16-20, and
// every row is complete: title, description, positive price,
// category, variants (sizes, plus colours when the source carries
// them), image — with at least 4 discounted rows
// (originalPrice > price) whenever the catalog has 4+ rows.
// Merchant rows keep their own copy; only missing fields fill from
// the niche copy bank / engine suggestions / template slot.

import type { CustomProduct } from '../types';

export interface FloorSuggestion {
  title: string;
  price: number;
  category?: string;
  description?: string;
  compareAtPrice?: number;
  sizes?: string[];
  colors?: { name: string; hex: string }[];
  imageUrl?: string;
}

export interface ProductFloorOptions {
  /** Hard minimum rows (default 12). */
  min?: number;
  /** Top-up target when below it (default 16; capped by sources). */
  target?: number;
  /** Complete suggestion rows (copy bank 40 / engine bank / template). */
  suggestions: readonly FloorSuggestion[];
  /** Image for rows that have none (hero / template fallback). */
  fallbackImage?: string;
  /** Per-slot niche image (media allocator slice), cycling. */
  imageForSlot?: (slot: number) => string | undefined;
  /** Category when neither row nor suggestion carries one. */
  defaultCategory?: string;
  /** Variant sizes when a row carries none. */
  defaultSizes?: string[];
  /** Source-of-truth sizes per row (integration G): when given,
   *  its result is stamped verbatim — an explicit [] (manual-off /
   *  non-apparel) is never refilled with suggestion/default sizes,
   *  so M/L/XL cannot re-enter through the floor. */
  sizesForRow?: (
    product: CustomProduct,
    suggestion: FloorSuggestion | undefined,
  ) => string[];
}

const clean = (value: string | undefined): string => (value ?? '').trim();

/** Template rows as floor suggestions (no-niche fallback source). */
export function floorSuggestionsFromProducts(
  products: readonly CustomProduct[],
): FloorSuggestion[] {
  return products.map((product) => ({
    title: product.name,
    price: product.price,
    category: product.category,
    description: product.description,
    compareAtPrice: product.originalPrice,
    sizes: product.sizes,
    colors: product.colors,
    imageUrl: product.imageUrl,
  }));
}
const positive = (value: number | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;

export const PRODUCT_FLOOR_MIN = 12;
export const PRODUCT_FLOOR_TARGET = 16;
export const PRODUCT_FLOOR_DISCOUNTS = 4;

function completeRow(
  product: CustomProduct,
  suggestion: FloorSuggestion | undefined,
  slot: number,
  options: ProductFloorOptions,
  fromSuggestion = false,
): CustomProduct {
  const name = clean(product.name) || clean(suggestion?.title) || 'منتج مختار';
  const price =
    positive(product.price) || positive(suggestion?.price) || 100;
  const imageUrl =
    clean(product.imageUrl) ||
    options.imageForSlot?.(slot) ||
    clean(suggestion?.imageUrl) ||
    clean(options.fallbackImage) ||
    '';
  const sizes = options.sizesForRow
    ? options.sizesForRow(product, suggestion)
    : product.sizes && product.sizes.length > 0
      ? product.sizes
      : suggestion?.sizes && suggestion.sizes.length > 0
        ? [...suggestion.sizes]
        : [...(options.defaultSizes ?? [])];
  const colors =
    product.colors && product.colors.length > 0
      ? product.colors
      : suggestion?.colors && suggestion.colors.length > 0
        ? suggestion.colors.map((color) => ({ ...color }))
        : undefined;
  // Existing rows keep only their own compare-at (a merchant
  // compareAt at/below price stays dropped); suggestion compare-at
  // applies to floor-added rows only.
  const compareAt =
    positive(product.originalPrice) ||
    (fromSuggestion ? positive(suggestion?.compareAtPrice) : 0);
  return {
    ...product,
    name,
    price,
    ...(compareAt > price ? { originalPrice: compareAt } : {}),
    category:
      clean(product.category) ||
      clean(suggestion?.category) ||
      clean(options.defaultCategory) ||
      'عام',
    description:
      clean(product.description) ||
      clean(suggestion?.description) ||
      `${name} — اختيار مختار بعناية، مع توصيل سريع ودفع عند الاستلام.`,
    imageUrl,
    ...(imageUrl ? { gallery: product.gallery?.length ? product.gallery : [imageUrl] } : {}),
    sizes,
    ...(colors ? { colors } : {}),
    visible: product.visible !== false,
  };
}

/**
 * Complete + top up a merged catalog. Existing rows keep order and
 * identity; floor rows are appended with brand-preview-floor-* ids
 * (never colliding with template/merchant ids) until the target is
 * reached or suggestions run out (then suggestion rows cycle with
 * distinct ids so the hard minimum still holds). At least 4 rows
 * carry a real discount afterwards.
 */
export function ensureProductFloor(
  products: readonly CustomProduct[],
  options: ProductFloorOptions,
): CustomProduct[] {
  const min = options.min ?? PRODUCT_FLOOR_MIN;
  const target = Math.max(min, options.target ?? PRODUCT_FLOOR_TARGET);
  const suggestions = options.suggestions.filter(
    (suggestion) => clean(suggestion.title) !== '',
  );
  const rows = products.map((product, index) =>
    completeRow(
      product,
      suggestions.length
        ? suggestions[index % suggestions.length]
        : undefined,
      index,
      options,
    ),
  );
  const usedTitles = new Set(rows.map((row) => row.name.trim().toLowerCase()));
  let cursor = 0;
  let floorIndex = 0;
  while (rows.length < target && suggestions.length > 0) {
    // Prefer an unused suggestion title; cycle only when exhausted
    // (hard minimum beats title uniqueness in a starved catalog).
    let suggestion: FloorSuggestion | undefined;
    for (let probe = 0; probe < suggestions.length; probe += 1) {
      const candidate = suggestions[(cursor + probe) % suggestions.length];
      if (
        candidate &&
        !usedTitles.has(candidate.title.trim().toLowerCase())
      ) {
        suggestion = candidate;
        cursor = cursor + probe + 1;
        break;
      }
    }
    if (!suggestion) {
      if (rows.length >= min) break;
      suggestion = suggestions[cursor % suggestions.length];
      cursor += 1;
    }
    if (!suggestion) break;
    floorIndex += 1;
    const slot = rows.length;
    rows.push(
      completeRow(
        {
          id: `brand-preview-floor-${floorIndex}`,
          name: suggestion.title,
          price: suggestion.price,
          category: suggestion.category ?? '',
          description: suggestion.description,
          imageUrl: suggestion.imageUrl ?? '',
          ...(suggestion.compareAtPrice
            ? { originalPrice: suggestion.compareAtPrice }
            : {}),
          ...(suggestion.sizes ? { sizes: [...suggestion.sizes] } : {}),
          ...(suggestion.colors
            ? { colors: suggestion.colors.map((color) => ({ ...color })) }
            : {}),
        },
        suggestion,
        slot,
        options,
        true,
      ),
    );
    usedTitles.add(suggestion.title.trim().toLowerCase());
  }
  // Discount floor: >= 4 real offers (compare-at above price).
  let discounts = rows.filter(
    (row) => row.originalPrice !== undefined && row.originalPrice > row.price,
  ).length;
  for (const row of rows) {
    if (discounts >= PRODUCT_FLOOR_DISCOUNTS) break;
    if (row.originalPrice !== undefined && row.originalPrice > row.price) {
      continue;
    }
    row.originalPrice = Math.max(
      row.price + 10,
      Math.round((row.price * 1.3) / 10) * 10,
    );
    discounts += 1;
  }
  return rows;
}
