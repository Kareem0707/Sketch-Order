// Industry architectures (M4) — the 12 dedicated first-fold structures.
//
// Pure data, no imports: lib/heroArchetypes.ts combines this table with
// the catalog (STUDIO_TEMPLATES order) to assign every template one
// architecture; FullBleedHeroSystem renders a dedicated mobile tree and
// a dedicated desktop tree per architecture. Keeping the table import-
// free keeps the module graph acyclic (studioData never imports it).
//
// Assignment contract (enforced in heroArchetypes + verified by
// scripts/hero-adjacency-check.mjs):
//   - pins below are absolute;
//   - everyone else takes a niche-plausible architecture (weighted
//     candidate list per niche/category, hash-spread per template id);
//   - no two templates at catalog distance 1 OR distance 3 share an
//     architecture — repair rotates to the next niche-plausible
//     alternative, never to an implausible one;
//   - luxury-50-50-fragrance is assigned ONLY to fragrance (perfume
//     niche) and furniture templates.

export type IndustryArchitectureId =
  | 'cinema-dark-culinary'
  | 'vault-luxury-jewelry'
  | 'editorial-lookbook-trio'
  | 'streetwear-poster-brutalist'
  | 'modular-bento-tech'
  | 'editorial-magazine-books'
  | 'playful-pop-bento-kids'
  | 'warm-pet-care-hub'
  | 'kinetic-sport-performance'
  | 'shop-the-look-outfit-set'
  | 'organic-archway-botanical'
  | 'luxury-50-50-fragrance';

export interface IndustryArchitecture {
  id: IndustryArchitectureId;
  /** Arabic selector label (Studio «الهيكل» panel). */
  labelAr: string;
  /** Short English name for admin/debug surfaces. */
  labelEn: string;
}

export const INDUSTRY_ARCHITECTURES: readonly IndustryArchitecture[] = [
  { id: 'cinema-dark-culinary', labelAr: 'سينمائي داكن للمطاعم', labelEn: 'Cinema Dark Culinary' },
  { id: 'vault-luxury-jewelry', labelAr: 'خزنة فاخرة للمجوهرات', labelEn: 'Vault Luxury Jewelry' },
  { id: 'editorial-lookbook-trio', labelAr: 'لوك بوك تحريري ثلاثي', labelEn: 'Editorial Lookbook Trio' },
  { id: 'streetwear-poster-brutalist', labelAr: 'بوستر ستريت وير', labelEn: 'Streetwear Poster Brutalist' },
  { id: 'modular-bento-tech', labelAr: 'بينتو تقني معياري', labelEn: 'Modular Bento Tech' },
  { id: 'editorial-magazine-books', labelAr: 'مجلة تحريرية للكتب', labelEn: 'Editorial Magazine Books' },
  { id: 'playful-pop-bento-kids', labelAr: 'بينتو مرح للأطفال', labelEn: 'Playful Pop Bento Kids' },
  { id: 'warm-pet-care-hub', labelAr: 'مركز دافئ للحيوانات', labelEn: 'Warm Pet Care Hub' },
  { id: 'kinetic-sport-performance', labelAr: 'أداء رياضي حركي', labelEn: 'Kinetic Sport Performance' },
  { id: 'shop-the-look-outfit-set', labelAr: 'تسوّق الإطلالة كاملة', labelEn: 'Shop The Look Outfit Set' },
  { id: 'organic-archway-botanical', labelAr: 'قوس نباتي طبيعي', labelEn: 'Organic Archway Botanical' },
  { id: 'luxury-50-50-fragrance', labelAr: 'فاخر 50/50 للعطور', labelEn: 'Luxury 50/50 Fragrance' },
];

export const INDUSTRY_ARCHITECTURE_IDS: readonly IndustryArchitectureId[] =
  INDUSTRY_ARCHITECTURES.map((a) => a.id);

/**
 * Legacy stored values -> new architecture. Two generations:
 *  - the 8 first-fold archetypes (fullbleed-cinema-studio … hyper-mart-pro)
 *    that merchant configs/orders may still carry in
 *    store_config.heroArchetype;
 *  - the pre-architecture overlay variants before them.
 * Every reader normalizes through normalizeHeroArchetype, so an old pick
 * keeps its nearest structure with no data migration. Note
 * editorial-50-50-split -> luxury-50-50-fragrance preserves the exact
 * 50/50 serif structure a merchant explicitly picked; the
 * fragrance/furniture-only rule governs catalog assignment, not the
 * migration of an explicit stored pick.
 */
export const LEGACY_ARCHITECTURE_MAP: Readonly<Record<string, IndustryArchitectureId>> = {
  // 8 first-fold archetypes (previous generation).
  'fullbleed-cinema-studio': 'cinema-dark-culinary',
  'editorial-50-50-split': 'luxury-50-50-fragrance',
  'apple-bento-grid': 'modular-bento-tech',
  'minimal-lookbook-trio': 'editorial-lookbook-trio',
  'organic-archway-split': 'organic-archway-botanical',
  'street-vault-spotlight': 'streetwear-poster-brutalist',
  'swiss-arch-grid': 'editorial-magazine-books',
  'hyper-mart-pro': 'playful-pop-bento-kids',
  // Pre-architecture overlay variants.
  'cinema-center-studio': 'cinema-dark-culinary',
  'runway-bottom-editorial': 'editorial-lookbook-trio',
  'spatial-glass-corner': 'modular-bento-tech',
  'poster-masthead-top': 'streetwear-poster-brutalist',
  'organic-framed-canvas': 'organic-archway-botanical',
  'kinetic-drop-spotlight': 'kinetic-sport-performance',
  'duality-50-50-fullheight': 'luxury-50-50-fragrance',
  'swiss-frame-overlay': 'editorial-magazine-books',
};

/**
 * Absolute pins by exact catalog id. Exact (not prefix) for the newer
 * pins so lookalikes keep their own industry: volt-sport / voltlab are
 * sport, not bento like volt; 'set' as a prefix would swallow anything.
 */
export const ARCHITECTURE_PINS: Readonly<Record<string, IndustryArchitectureId>> = {
  inferno: 'cinema-dark-culinary',
  'naseem-perfume': 'luxury-50-50-fragrance',
  'codebase-dev': 'modular-bento-tech',
  'synctra-ui8': 'modular-bento-tech',
  volt: 'modular-bento-tech',
  'sitra-modest': 'editorial-lookbook-trio',
  mada: 'editorial-lookbook-trio',
  'nabta-plants': 'organic-archway-botanical',
  kicks: 'streetwear-poster-brutalist',
  'bomber-jackets': 'streetwear-poster-brutalist', // Aviator
  'chilso-jewelers': 'vault-luxury-jewelry',
  'booksaw-books': 'editorial-magazine-books',
  toystore: 'playful-pop-bento-kids',
  'pet-world': 'warm-pet-care-hub',
  'pedalhub-bikes': 'kinetic-sport-performance',
  'darb-bikes': 'kinetic-sport-performance',
  set: 'shop-the-look-outfit-set',
};

/**
 * Flagship prefix pins for ids outside the catalog (merchant stores /
 * custom template ids): whole id or prefix + '-…', so 'naseem-perfume'
 * matches 'naseem' but a hypothetical 'sketchbook' never matches a pin.
 * Catalog ids resolve through ARCHITECTURE_PINS + the ordered map.
 */
export const ARCHITECTURE_PREFIX_PINS: readonly {
  prefix: string;
  architecture: IndustryArchitectureId;
}[] = [
  { prefix: 'inferno', architecture: 'cinema-dark-culinary' },
  { prefix: 'naseem', architecture: 'luxury-50-50-fragrance' },
  { prefix: 'codebase', architecture: 'modular-bento-tech' },
  { prefix: 'sitra', architecture: 'editorial-lookbook-trio' },
  { prefix: 'nabta', architecture: 'organic-archway-botanical' },
  { prefix: 'kicks', architecture: 'streetwear-poster-brutalist' },
];

/**
 * Niche/category candidate lists, weighted by repetition: the hash pick
 * over the list is the preferred architecture, the remaining distinct
 * entries (in list order) are the adjacency-repair alternatives. Every
 * list carries >= 5 distinct plausible architectures so repair at
 * distance 1 + 3 (two forbidden values, plus pin lookahead) always has
 * a niche-plausible answer. Keys cover the CustomStoreConfig niche
 * union plus catalog categories. 'general' is absent on purpose: it
 * carries no structural signal, so category decides.
 *
 * luxury-50-50-fragrance appears ONLY under perfume + furniture.
 */
export const NICHE_ARCHITECTURE_CANDIDATES: Readonly<
  Record<string, readonly IndustryArchitectureId[]>
> = {
  // Food & drink: dark culinary cinema led.
  food: ['cinema-dark-culinary', 'cinema-dark-culinary', 'organic-archway-botanical', 'editorial-magazine-books', 'editorial-lookbook-trio'],
  bakery: ['cinema-dark-culinary', 'cinema-dark-culinary', 'organic-archway-botanical', 'playful-pop-bento-kids', 'editorial-magazine-books', 'editorial-lookbook-trio'],
  coffee: ['cinema-dark-culinary', 'cinema-dark-culinary', 'editorial-magazine-books', 'organic-archway-botanical', 'editorial-lookbook-trio', 'vault-luxury-jewelry'],
  tea: ['cinema-dark-culinary', 'organic-archway-botanical', 'organic-archway-botanical', 'editorial-magazine-books', 'editorial-lookbook-trio', 'vault-luxury-jewelry'],
  grocery: ['organic-archway-botanical', 'organic-archway-botanical', 'playful-pop-bento-kids', 'editorial-magazine-books', 'modular-bento-tech', 'editorial-lookbook-trio'],
  // Fragrance: the 50/50 luxury split (perfume + furniture only).
  perfume: ['luxury-50-50-fragrance', 'luxury-50-50-fragrance', 'vault-luxury-jewelry', 'editorial-lookbook-trio', 'editorial-magazine-books', 'organic-archway-botanical'],
  furniture: ['luxury-50-50-fragrance', 'editorial-lookbook-trio', 'organic-archway-botanical', 'editorial-magazine-books', 'vault-luxury-jewelry'],
  // Beauty / jewellery / watches: vault + lookbook, never fragrance.
  beauty: ['editorial-lookbook-trio', 'vault-luxury-jewelry', 'organic-archway-botanical', 'shop-the-look-outfit-set', 'editorial-magazine-books'],
  skincare: ['organic-archway-botanical', 'organic-archway-botanical', 'editorial-lookbook-trio', 'vault-luxury-jewelry', 'shop-the-look-outfit-set', 'editorial-magazine-books'],
  jewelry: ['vault-luxury-jewelry', 'vault-luxury-jewelry', 'editorial-lookbook-trio', 'editorial-magazine-books', 'shop-the-look-outfit-set', 'organic-archway-botanical'],
  watches: ['vault-luxury-jewelry', 'vault-luxury-jewelry', 'modular-bento-tech', 'editorial-magazine-books', 'streetwear-poster-brutalist', 'editorial-lookbook-trio'],
  // Apparel: lookbook / streetwear / shop-the-look spread (largest
  // category — one structure for all of it would swamp the catalog).
  fashion: ['editorial-lookbook-trio', 'streetwear-poster-brutalist', 'shop-the-look-outfit-set', 'editorial-lookbook-trio', 'streetwear-poster-brutalist', 'editorial-magazine-books', 'organic-archway-botanical'],
  modest: ['editorial-lookbook-trio', 'editorial-lookbook-trio', 'shop-the-look-outfit-set', 'organic-archway-botanical', 'editorial-magazine-books', 'vault-luxury-jewelry'],
  denim: ['streetwear-poster-brutalist', 'editorial-lookbook-trio', 'shop-the-look-outfit-set', 'kinetic-sport-performance', 'editorial-magazine-books'],
  streetwear: ['streetwear-poster-brutalist', 'streetwear-poster-brutalist', 'kinetic-sport-performance', 'editorial-lookbook-trio', 'shop-the-look-outfit-set', 'editorial-magazine-books'],
  sneakers: ['streetwear-poster-brutalist', 'kinetic-sport-performance', 'streetwear-poster-brutalist', 'editorial-lookbook-trio', 'shop-the-look-outfit-set', 'editorial-magazine-books'],
  shoes: ['streetwear-poster-brutalist', 'kinetic-sport-performance', 'editorial-lookbook-trio', 'shop-the-look-outfit-set', 'editorial-magazine-books'],
  skate: ['streetwear-poster-brutalist', 'kinetic-sport-performance', 'streetwear-poster-brutalist', 'editorial-magazine-books', 'editorial-lookbook-trio', 'shop-the-look-outfit-set'],
  luggage: ['streetwear-poster-brutalist', 'editorial-lookbook-trio', 'kinetic-sport-performance', 'vault-luxury-jewelry', 'editorial-magazine-books'],
  // Sport & performance.
  sports: ['kinetic-sport-performance', 'kinetic-sport-performance', 'streetwear-poster-brutalist', 'modular-bento-tech', 'editorial-magazine-books', 'editorial-lookbook-trio'],
  bikes: ['kinetic-sport-performance', 'kinetic-sport-performance', 'streetwear-poster-brutalist', 'modular-bento-tech', 'editorial-magazine-books', 'editorial-lookbook-trio'],
  fitness: ['kinetic-sport-performance', 'modular-bento-tech', 'streetwear-poster-brutalist', 'editorial-magazine-books', 'organic-archway-botanical'],
  // Tech & digital: modular bento led.
  tech: ['modular-bento-tech', 'modular-bento-tech', 'modular-bento-tech', 'modular-bento-tech', 'editorial-magazine-books', 'editorial-lookbook-trio', 'vault-luxury-jewelry', 'streetwear-poster-brutalist'],
  electronics: ['modular-bento-tech', 'modular-bento-tech', 'modular-bento-tech', 'modular-bento-tech', 'editorial-magazine-books', 'vault-luxury-jewelry', 'editorial-lookbook-trio', 'streetwear-poster-brutalist'],
  subscriptions: ['modular-bento-tech', 'modular-bento-tech', 'editorial-magazine-books', 'editorial-lookbook-trio', 'vault-luxury-jewelry'],
  digital: ['modular-bento-tech', 'modular-bento-tech', 'editorial-magazine-books', 'editorial-lookbook-trio', 'vault-luxury-jewelry'],
  tools: ['modular-bento-tech', 'modular-bento-tech', 'kinetic-sport-performance', 'editorial-magazine-books', 'streetwear-poster-brutalist'],
  automotive: ['modular-bento-tech', 'modular-bento-tech', 'kinetic-sport-performance', 'streetwear-poster-brutalist', 'editorial-magazine-books', 'vault-luxury-jewelry'],
  // Living / natural.
  plants: ['organic-archway-botanical', 'organic-archway-botanical', 'editorial-lookbook-trio', 'editorial-magazine-books', 'warm-pet-care-hub'],
  flowers: ['organic-archway-botanical', 'organic-archway-botanical', 'editorial-lookbook-trio', 'editorial-magazine-books', 'vault-luxury-jewelry'],
  pets: ['warm-pet-care-hub', 'warm-pet-care-hub', 'organic-archway-botanical', 'playful-pop-bento-kids', 'editorial-magazine-books', 'editorial-lookbook-trio'],
  // Home (furniture handled above — fragrance-eligible).
  decor: ['editorial-lookbook-trio', 'editorial-lookbook-trio', 'organic-archway-botanical', 'editorial-magazine-books', 'vault-luxury-jewelry', 'shop-the-look-outfit-set'],
  home: ['editorial-lookbook-trio', 'organic-archway-botanical', 'modular-bento-tech', 'editorial-magazine-books', 'playful-pop-bento-kids'],
  'home-kitchen': ['modular-bento-tech', 'editorial-lookbook-trio', 'organic-archway-botanical', 'editorial-magazine-books', 'vault-luxury-jewelry'],
  fixtures: ['vault-luxury-jewelry', 'modular-bento-tech', 'editorial-lookbook-trio', 'editorial-magazine-books', 'organic-archway-botanical'],
  // Kids, books, handmade.
  kids: ['playful-pop-bento-kids', 'playful-pop-bento-kids', 'playful-pop-bento-kids', 'organic-archway-botanical', 'editorial-magazine-books', 'editorial-lookbook-trio', 'warm-pet-care-hub'],
  toys: ['playful-pop-bento-kids', 'playful-pop-bento-kids', 'playful-pop-bento-kids', 'organic-archway-botanical', 'editorial-magazine-books', 'editorial-lookbook-trio', 'warm-pet-care-hub'],
  books: ['editorial-magazine-books', 'editorial-magazine-books', 'editorial-lookbook-trio', 'organic-archway-botanical', 'playful-pop-bento-kids', 'vault-luxury-jewelry'],
  handmade: ['organic-archway-botanical', 'editorial-magazine-books', 'editorial-lookbook-trio', 'playful-pop-bento-kids', 'vault-luxury-jewelry'],
};

/**
 * Id-keyword overrides for catalog templates whose niche signal is
 * wrong or too coarse (e.g. protein-mart is niche 'tech', wamjewelry
 * is niche 'beauty'). First match wins; checked before niche lists.
 * Pins still win over these.
 */
export const ID_KEYWORD_CANDIDATES: readonly {
  match: RegExp;
  candidates: readonly IndustryArchitectureId[];
}[] = [
  { match: /jewel|watch-studio/, candidates: NICHE_ARCHITECTURE_CANDIDATES.jewelry },
  { match: /protein|voltlab|volt-sport|active-wear|tracksuit/, candidates: NICHE_ARCHITECTURE_CANDIDATES.sports },
  { match: /podcast|transmit|compass|massively|felix|daftar/, candidates: NICHE_ARCHITECTURE_CANDIDATES.books },
  { match: /kardone|car-care/, candidates: NICHE_ARCHITECTURE_CANDIDATES.automotive },
  { match: /kadr/, candidates: ['cinema-dark-culinary', 'editorial-magazine-books', 'editorial-lookbook-trio', 'streetwear-poster-brutalist', 'vault-luxury-jewelry'] },
  { match: /focal-point/, candidates: ['editorial-lookbook-trio', 'editorial-magazine-books', 'vault-luxury-jewelry', 'modular-bento-tech', 'organic-archway-botanical'] },
  { match: /oversized|hoodie|joggers|cargo|basic-tees|youth-shirts|summer-shorts|graphic-tees|ultras|frame|kaset|cero|kode|meter|ourfit/, candidates: ['streetwear-poster-brutalist', 'streetwear-poster-brutalist', 'shop-the-look-outfit-set', 'editorial-lookbook-trio', 'kinetic-sport-performance', 'editorial-magazine-books'] },
  { match: /clean-boutique|kaira|gloria|swanky|modimal|lens|ecomus|naseej|stardesign/, candidates: ['editorial-lookbook-trio', 'shop-the-look-outfit-set', 'editorial-lookbook-trio', 'editorial-magazine-books', 'organic-archway-botanical', 'vault-luxury-jewelry'] },
  { match: /nasaq/, candidates: ['editorial-magazine-books', 'editorial-lookbook-trio', 'streetwear-poster-brutalist', 'shop-the-look-outfit-set', 'organic-archway-botanical'] },
];

/** Fragrance architecture eligibility: fragrance or furniture only. */
export function fragranceArchitectureEligible(niche?: string, category?: string): boolean {
  return niche === 'perfume' || niche === 'furniture' || category === 'furniture';
}
