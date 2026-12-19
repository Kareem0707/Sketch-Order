// Sketch Order — Brand Preview same/off-niche determination
// (forensic modules 1+4, 2026-12-19).
//
// One lite, dependency-free classifier shared by every Brand
// Preview surface (covers, home strip, live preview/demo,
// Special/paradigm, Studio/Buy config merge):
//
//   relation = 'same'  template's NATIVE niche == merchant niche
//                      -> native photos/copy are preserved; only
//                         explicit merchant fields/logo/uploads
//                         apply (no niche media, no suggestion
//                         copy/products, no adapted badge).
//   relation = 'off'   merchant niche is a specific niche the
//                      template was not built for -> full
//                      transform (niche images/copy/categories +
//                      logo) and the card badge «مُكيّف لمجالك»
//                      (suppressed when nicheMatchImages is off:
//                      the merchant explicitly kept template
//                      images, so nothing was adapted).
//   relation = 'none'  no merchant niche, an unknown niche id, or
//                      merchant niche 'general' (a general store
//                      has no niche to adapt templates TO, so
//                      every template keeps its native look and
//                      only explicit fields apply).
//
// Native niche resolution, in order:
//   1. curated per-template overrides below (legacy niche value
//      is wrong/ambiguous for that template — mirrors the curated
//      cases in components/storeCategories.tsx, translated to
//      the Brand Preview taxonomy);
//   2. the template's legacy niche (TEMPLATE_NICHES_MAP value on
//      catalog surfaces, galleryLite `niche`, or the store-config
//      niche taxonomy on Studio/Buy) via LEGACY_TO_PREVIEW;
//   3. the meta category (StudioTemplateMeta.category);
//   4. 'general' (adaptable to any specific merchant niche).
//
// This module must stay import-light (it rides in the card/store
// chunk closure): the niche id list duplicates
// utils/nicheMediaEngine.BRAND_PREVIEW_NICHES — keep in sync.

export const BRAND_PREVIEW_NICHE_IDS = [
  'fashion', 'food', 'perfume', 'electronics', 'footwear', 'jewelry',
  'watches', 'plants_home', 'beauty', 'books', 'kids', 'pets',
  'fitness', 'handmade', 'digital', 'car_care', 'general',
] as const;

export type BrandPreviewNicheId = (typeof BRAND_PREVIEW_NICHE_IDS)[number];

export type BrandPreviewNicheRelation = 'same' | 'off' | 'none';

export function isBrandPreviewNicheId(
  value: unknown,
): value is BrandPreviewNicheId {
  return (
    typeof value === 'string' &&
    (BRAND_PREVIEW_NICHE_IDS as readonly string[]).includes(value)
  );
}

/** Curated native niche where the legacy value misleads. */
const NATIVE_NICHE_OVERRIDES: Record<string, BrandPreviewNicheId> = {
  // Specials (native niche is their whole identity).
  inferno: 'food',
  monolith: 'fashion',
  atelier: 'fashion',
  stride: 'footwear',
  nexus: 'electronics',
  aether: 'perfume',
  chrono: 'watches',
  'void-raw': 'fashion',
  'kutla-studio': 'fashion',
  'noise-street': 'fashion',
  // Legacy 'tech'/'general' values that are really a niche.
  'detailed-car-care': 'car_care',
  kardone: 'car_care',
  'electra-ev': 'car_care',
  'protein-mart': 'fitness',
  'volt-sport': 'fitness',
  voltlab: 'fitness',
  'active-wear': 'fitness',
  'kiddo-fashion': 'kids',
  'chilso-jewelers': 'jewelry',
  'wamjewelry-ui8': 'jewelry',
  'faucet-fixtures': 'plants_home',
  'bayti-living': 'plants_home',
  hal: 'plants_home',
  sarh: 'plants_home',
  sabk: 'general', // luggage: no merchant niche matches it
  'playzone-gaming': 'kids',
  // Generic/demo/agency templates: adaptable to any niche.
  'store-starter': 'general',
  'sveltekit-commerce-vercel': 'general',
  'nuxt-commerce-vercel': 'general',
  'blazity-ecommerce-vercel': 'general',
  'catalyst-bigcommerce-vercel': 'general',
  'wix-events-vercel': 'general',
  goemart: 'general',
  'shoplite-store': 'general',
  'focal-point': 'general',
  'movers-framer': 'general',
  'mosaic-lite': 'general',
  'flexi-ui8': 'general',
  'all-store': 'general',
  'palette-studio': 'general',
  'sketch-order': 'general',
};

/** Legacy template niche / store-config niche -> preview niche. */
const LEGACY_TO_PREVIEW: Record<string, BrandPreviewNicheId> = {
  fashion: 'fashion',
  streetwear: 'fashion',
  modest: 'fashion',
  denim: 'fashion',
  sneakers: 'footwear',
  shoes: 'footwear',
  coffee: 'food',
  food: 'food',
  bakery: 'food',
  grocery: 'food',
  tea: 'food',
  perfume: 'perfume',
  electronics: 'electronics',
  // Legacy 'tech' is the SaaS/app/course bucket in the catalog
  // (generic demos are overridden to 'general' above).
  tech: 'digital',
  subscriptions: 'digital',
  digital: 'digital',
  decor: 'plants_home',
  furniture: 'plants_home',
  'home-kitchen': 'plants_home',
  fixtures: 'plants_home',
  tools: 'plants_home',
  plants: 'plants_home',
  flowers: 'plants_home',
  skincare: 'beauty',
  beauty: 'beauty',
  kids: 'kids',
  toys: 'kids',
  watches: 'watches',
  jewelry: 'jewelry',
  handmade: 'handmade',
  books: 'books',
  pets: 'pets',
  fitness: 'fitness',
  bikes: 'fitness',
  skate: 'fitness',
  automotive: 'car_care',
  luggage: 'general',
  general: 'general',
};

/** Meta category fallback (StudioTemplateMeta.category). */
const CATEGORY_TO_PREVIEW: Record<string, BrandPreviewNicheId> = {
  fashion: 'fashion',
  food: 'food',
  electronics: 'electronics',
  beauty: 'beauty',
  home: 'plants_home',
  kids: 'kids',
  sports: 'fitness',
  general: 'general',
};

/** The niche a template was natively built for. */
export function nativePreviewNiche(
  templateId: string | null | undefined,
  legacyNiche?: string | null,
  category?: string | null,
): BrandPreviewNicheId {
  if (templateId && NATIVE_NICHE_OVERRIDES[templateId]) {
    return NATIVE_NICHE_OVERRIDES[templateId];
  }
  if (legacyNiche && LEGACY_TO_PREVIEW[legacyNiche]) {
    return LEGACY_TO_PREVIEW[legacyNiche];
  }
  if (category && CATEGORY_TO_PREVIEW[category]) {
    return CATEGORY_TO_PREVIEW[category];
  }
  return 'general';
}

/**
 * Same/off/none for one template against the merchant niche.
 * 'general' merchant niche and unknown/absent niches are 'none'
 * (preserve native, explicit fields only, never a badge).
 */
export function brandPreviewNicheRelation(
  merchantNiche: string | null | undefined,
  templateId: string | null | undefined,
  legacyNiche?: string | null,
  category?: string | null,
): BrandPreviewNicheRelation {
  if (!isBrandPreviewNicheId(merchantNiche) || merchantNiche === 'general') {
    return 'none';
  }
  return nativePreviewNiche(templateId, legacyNiche, category) === merchantNiche
    ? 'same'
    : 'off';
}

/** True when the card must show «مُكيّف لمجالك»: off-niche AND the
 *  niche-image transform is actually running. */
export function isBrandPreviewAdapted(
  relation: BrandPreviewNicheRelation,
  nicheMatchImages: boolean | undefined,
): boolean {
  return relation === 'off' && nicheMatchImages !== false;
}

/** Templates whose storefront hardcodes native copy/photos
 *  (22 paradigm + 10 Special): off-niche adaptation must replace
 *  all non-generic native copy, not only lexicon hits. */
export const HARDCODED_COPY_TEMPLATE_IDS: ReadonlySet<string> = new Set([
  'inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether',
  'chrono', 'void-raw', 'kutla-studio', 'noise-street',
  'athar', 'diya', 'madar', 'nawah', 'port', 'meter', 'safo',
  'rashfa', 'nada', 'hal', 'naseej', 'chroma', 'ard', 'numo',
  'voltlab', 'mihwar', 'nasaq', 'kadr', 'sabk', 'fariq', 'riwaq',
  'sarh',
]);
