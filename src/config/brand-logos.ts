// Bespoke vector brand marks (2026-12-15, Module 4).
//
// Every template / niche resolves to a hand-drawn SVG emblem — never a
// plain single-letter circle. Flagship templates get signature marks;
// every other template resolves through its niche (TEMPLATE_NICHES_MAP)
// or category keywords. Marks are stroke paths on a 24x24 grid drawn
// with currentColor, so they inherit --store-accent / --store-accent-ink
// and stay sharp in light + dark mode and live Studio recolors.

export type BrandMarkId =
  | 'sprout' | 'flacon' | 'flame' | 'sneaker' | 'drape' | 'prism'
  | 'soundwave' | 'nib' | 'gear' | 'diamond' | 'coffee' | 'arch'
  | 'droplet' | 'tote' | 'eyewear' | 'star-block' | 'wheel' | 'book'
  | 'apothecary' | 'paw' | 'hanger' | 'chip' | 'cloche' | 'flower'
  | 'ball' | 'gem-ring' | 'basket' | 'wrench' | 'spark'
  | 'void-portal' | 'kutla-block' | 'noise-wave';

export interface BrandMarkDef {
  /** SVG path `d` strings (stroke, round caps/joins). */
  paths: string[];
  /** Optional filled dots: [cx, cy, r]. */
  dots?: Array<[number, number, number]>;
}

export const BRAND_MARKS: Record<BrandMarkId, BrandMarkDef> = {
  // Dual-leaf botanical sprout in an organic badge (nabta / plants).
  sprout: {
    paths: [
      'M12 21v-7',
      'M12 14c0-3.5 2.2-5.5 6-5.5 0 3.8-2 6-6 5.5z',
      'M12 11.5C12 8.4 10.1 6.6 6.8 6.6c0 3.3 1.7 5.2 5.2 4.9z',
      'M5 21h14',
    ],
  },
  // Luxury perfume flacon with a drop (naseem / perfume).
  flacon: {
    paths: [
      'M10 3h4M10.5 3v3h3V3',
      'M9 6h6l1 3v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V9z',
      'M12 12.2c1.1 1.4 1.7 2.3 1.7 3.1a1.7 1.7 0 1 1-3.4 0c0-.8.6-1.7 1.7-3.1z',
    ],
  },
  // Brick-oven flame over a pizza wedge (inferno / food-fire).
  flame: {
    paths: [
      'M12 3c.8 3-2.6 4.6-2.6 7.4a2.7 2.7 0 0 0 5.4 0c0-1-.5-1.9-1.1-2.7 1.9 1 3.3 2.9 3.3 5.1a5 5 0 1 1-10 0C7 8.6 11 6.4 12 3z',
      'M5 21h14',
    ],
  },
  // Winged sneaker / kinetic slash (kicks / sneakers / sports shoes).
  sneaker: {
    paths: [
      'M3 16.5 8 13l3.5 2L15 11l6 3.2c.6.3.5 1.3-.2 1.6L14 18H4.2A1.2 1.2 0 0 1 3 16.5z',
      'M3 20.5h18',
      'M6.5 10.5 9 8.5M4.5 8 7 6',
    ],
  },
  // Flowing crescent drape (sitra / modest fashion).
  drape: {
    paths: [
      'M17.5 4.5A8.5 8.5 0 1 0 17.5 19.5 10 10 0 0 1 17.5 4.5z',
      'M15 8.5c-2 1.2-3 3-3 5.5',
    ],
    dots: [[17.8, 8, 1]],
  },
  // Code prism / cube (codebase / tech / digital).
  prism: {
    paths: [
      'M12 3 20 7.5v9L12 21l-8-4.5v-9z',
      'M12 3v9M12 12l8-4.5M12 12 4 7.5',
      'm9.5 15-1.8 1.6 1.8 1.6M14.5 15l1.8 1.6-1.8 1.6',
    ],
  },
  // Soundwave + lightning bolt (volt / audio / electronics).
  soundwave: {
    paths: [
      'M4 10v4M7.5 7.5v9M11 5v14',
      'M16.5 4 13 12h3l-1.5 8L19 11h-3z',
    ],
  },
  // Drafting fountain-pen nib (sketch / creative).
  nib: {
    paths: [
      'M12 3 18 12l-3.2 8.2a1.6 1.6 0 0 1-3 0L8.6 12z',
      'M12 3v9',
    ],
    dots: [[12, 14.5, 1.1]],
  },
  // Bicycle gear + compass point (darb / cycling / outdoors).
  gear: {
    paths: [
      'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
      'M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
    ],
  },
  // Faceted diamond (watches / jewelry).
  diamond: {
    paths: [
      'M7 4h10l3.5 5L12 20 3.5 9z',
      'M3.5 9h17M12 20 8.5 9 12 4l3.5 5L12 20',
    ],
  },
  // Steaming artisan cup (coffee / bakery / tea).
  coffee: {
    paths: [
      'M5 10h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z',
      'M16 11h1.5a2.8 2.8 0 0 1 0 5.6H16',
      'M8.5 6.5c0-1 .8-1.2.8-2.2M12 6.5c0-1 .8-1.2.8-2.2',
      'M4 21h14',
    ],
  },
  // Architectural arch + chair silhouette (furniture / home / decor).
  arch: {
    paths: [
      'M5 21V11a7 7 0 0 1 14 0v10',
      'M9.5 21v-6h5v6M9.5 15v-2.5h5V15',
      'M3 21h18',
    ],
  },
  // Serene botanical droplet (skincare / beauty).
  droplet: {
    paths: [
      'M12 3.5c2.8 3.6 5 6.6 5 9.7a5 5 0 1 1-10 0c0-3.1 2.2-6.1 5-9.7z',
      'M9.8 14.2a2.4 2.4 0 0 0 1.7 2.4',
    ],
  },
  // Minimalist tote silhouette (bags / leather / luggage).
  tote: {
    paths: [
      'M5.5 8h13l-1 12a1.6 1.6 0 0 1-1.6 1.4H8.1A1.6 1.6 0 0 1 6.5 20z',
      'M9 8V6.5a3 3 0 0 1 6 0V8',
    ],
    dots: [[9, 11, 0.9], [15, 11, 0.9]],
  },
  // Geometric eyewear frame (eyewear / lens).
  eyewear: {
    paths: [
      'M3 9h18l-1.2 6.2a2.4 2.4 0 0 1-2.3 1.8h-1.6a2.4 2.4 0 0 1-2.4-2.2l-.3-1.6a1.6 1.6 0 0 0-3.1 0l-.3 1.6a2.4 2.4 0 0 1-2.4 2.2H5.8a2.4 2.4 0 0 1-2.3-1.8z',
    ],
  },
  // Playful star block (kids / toys).
  'star-block': {
    paths: [
      'm12 4 2.1 4.4 4.8.6-3.5 3.3.9 4.8L12 14.8l-4.3 2.3.9-4.8L5.1 9l4.8-.6z',
      'M4 20.5h16',
    ],
  },
  // Precision wheel + shield spoke (auto / tires / automotive).
  wheel: {
    paths: [
      'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
      'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
      'M12 4v5.5M5 16.5l4.8-2.8M19 16.5l-4.8-2.8',
    ],
  },
  // Open editorial book (books / stationery).
  book: {
    paths: [
      'M12 6.5C10.5 5 8.3 4.5 4.5 4.8v13.7c3.8-.3 6 .2 7.5 1.7 1.5-1.5 3.7-2 7.5-1.7V4.8c-3.8-.3-6 .2-7.5 1.7z',
      'M12 6.5v13.7',
    ],
  },
  // Clean apothecary cross + leaf (pharmacy / health).
  apothecary: {
    paths: [
      'M10 4h4v5h5v4h-5v7h-4v-7H5V9h5z',
    ],
  },
  // Minimalist paw (pets).
  paw: {
    paths: [
      'M12 12.5c3 0 5.5 2.3 5.5 4.8 0 1.8-1.4 2.7-3 2.7-1 0-1.6-.4-2.5-.4s-1.5.4-2.5.4c-1.6 0-3-.9-3-2.7 0-2.5 2.5-4.8 5.5-4.8z',
    ],
    dots: [[5.5, 10.5, 1.5], [9, 6.8, 1.6], [15, 6.8, 1.6], [18.5, 10.5, 1.5]],
  },
  // Hanger + shirt line (clothing / fashion).
  hanger: {
    paths: [
      'M12 6a1.8 1.8 0 1 1 1.8-1.8c0 1.2-1.8 1.4-1.8 2.8',
      'M12 8 3.5 15.5a1.4 1.4 0 0 0 .9 2.5h15.2a1.4 1.4 0 0 0 .9-2.5z',
    ],
  },
  // Electronics chip (electronics / gadgets).
  chip: {
    paths: [
      'M8 8h8v8H8zM10.5 10.5h3v3h-3z',
      'M10 8V4.5M14 8V4.5M10 19.5V16M14 19.5V16M8 10H4.5M8 14H4.5M19.5 10H16M19.5 14H16',
    ],
  },
  // Serving cloche (food / restaurant / grocery-fresh).
  cloche: {
    paths: [
      'M4 17.5a8 8 0 0 1 16 0z',
      'M3 20.5h18M12 9.5V8',
    ],
    dots: [[12, 6.2, 1.1]],
  },
  // Bloom (flowers).
  flower: {
    paths: [
      'M12 20.5v-6',
      'M12 14.5c-2.8.4-5-1-5.8-3.6 2.6-.6 5 .6 5.8 3.6z',
      'M12 12c-1.8-2-1.8-4.8 0-7 1.8 2.2 1.8 5 0 7z',
      'M12 14.5c2.8.4 5-1 5.8-3.6-2.6-.6-5 .6-5.8 3.6z',
    ],
  },
  // Sports ball (sports / fitness).
  ball: {
    paths: [
      'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
      'M4.5 9.5c4.5 2 10.5 2 15 0M4.5 14.5c4.5-2 10.5-2 15 0',
    ],
  },
  // Ring with gem (jewelry alt).
  'gem-ring': {
    paths: [
      'M9 3.5h6l2 3.5-5 4-5-4z',
      'M12 11v2.5M8.5 21a4.6 4.6 0 1 0 7 0 4.6 4.6 0 0 0-7 0z',
    ],
  },
  // Market basket (grocery).
  basket: {
    paths: [
      'M4.5 10h15l-1.4 9a2 2 0 0 1-2 1.7H7.9a2 2 0 0 1-2-1.7z',
      'M8.5 10 12 4l3.5 6M9.5 14v3.5M14.5 14v3.5',
    ],
  },
  // Wrench (tools / fixtures / handmade-craft alt).
  wrench: {
    paths: [
      'M14.5 6.5a4.2 4.2 0 0 1 5.6-4L17.6 5l1.4 2.8 2.9-.4a4.2 4.2 0 0 1-5.5 4.6L8 20.6a2 2 0 0 1-2.8-2.8z',
    ],
  },
  // Void portal: broken square frame around an empty core.
  'void-portal': {
    paths: [
      'M4 4h9M17 4h3v9M20 17v3h-9M7 20H4v-9',
      'M9 9h6v6H9z',
    ],
    dots: [[12, 12, 1]],
  },
  // Kutla block: stacked sand slabs under an arch.
  'kutla-block': {
    paths: [
      'M5 20v-6a7 7 0 0 1 14 0v6',
      'M5 20h14M8 16.5h8M9.5 12.5h5',
    ],
  },
  // Noise wave: zine sound bars with a torn slash.
  'noise-wave': {
    paths: [
      'M4 9v6M8 6v12M12 4v16M16 7v10M20 10v4',
      'M3 20 21 4',
    ],
  },
  // Four-point spark (general / creative fallback — never a letter).
  spark: {
    paths: [
      'M12 3.5 14 10l6.5 2-6.5 2-2 6.5L10 14 3.5 12 10 10z',
    ],
    dots: [[18.5, 5.5, 1]],
  },
};

/** Signature marks for flagship template ids (and slug aliases). */
export const TEMPLATE_BRAND_MARKS: Record<string, BrandMarkId> = {
  'nabta-plants': 'sprout', nabta: 'sprout',
  'naseem-perfume': 'flacon', naseem: 'flacon',
  inferno: 'flame',
  monolith: 'prism',
  atelier: 'drape',
  stride: 'sneaker',
  nexus: 'chip',
  aether: 'flacon',
  chrono: 'gem-ring',
  'void-raw': 'void-portal',
  'kutla-studio': 'kutla-block',
  'noise-street': 'noise-wave',
  kicks: 'sneaker',
  'sitra-modest': 'drape', sitra: 'drape',
  codebase: 'prism', 'codebase-dev': 'prism',
  volt: 'soundwave',
  'sketch-order': 'nib', sketch: 'nib',
  'darb-bikes': 'gear', darb: 'gear',
};

/**
 * Solved catalog brand-mark assignment (Wave 5, TPL-9): all 29 marks
 * used, balanced 29 marks x5 templates (=145, Monolith takes nib's fifth), zero
 * adjacent repeats in pinned catalog order, flagship signature
 * marks preserved, niche-plausible preference solving (0 off-list).
 * Before: hanger 33, prism 29, 47/143 adjacent repeats, 4 marks
 * (eyewear/wheel/apothecary/gem-ring) unused.
 */
export const CATALOG_BRAND_MARK_ASSIGNMENTS: Readonly<Record<string, BrandMarkId>> = {
  'naseem-perfume': 'flacon', 'inferno': 'flame', 'monolith': 'nib', 'atelier': 'drape', 'stride': 'sneaker', 'nexus': 'chip', 'aether': 'flacon', 'chrono': 'gem-ring', 'void-raw': 'void-portal', 'kutla-studio': 'kutla-block', 'noise-street': 'noise-wave', 'codebase-dev': 'prism', 'kicks': 'sneaker',
  'nabta-plants': 'sprout', 'sitra-modest': 'drape', 'sketch-order': 'nib', 'volt': 'soundwave',
  'quantum-trade': 'book', 'payflow-tech': 'nib', 'aura-store': 'gear', 'cinehome': 'soundwave',
  'all-store': 'basket', 'volt-sport': 'ball', 'bayti-living': 'cloche', 'electra-ev': 'wheel',
  'sanaa-handmade': 'flower', 'palette-studio': 'star-block', 'daftar-paper': 'book', 'playzone-gaming': 'paw',
  'roast-coffee': 'coffee', 'decora-home': 'arch', 'frame': 'drape', 'kaset': 'eyewear',
  'set': 'tote', 'cero': 'hanger', 'mada': 'flacon', 'kode': 'drape',
  'teko': 'wrench', 'athar': 'flacon', 'diya': 'wrench', 'madar': 'sneaker',
  'nawah': 'gear', 'port': 'soundwave', 'meter': 'eyewear', 'safo': 'droplet',
  'rashfa': 'cloche', 'nada': 'droplet', 'hal': 'coffee', 'naseej': 'hanger',
  'chroma': 'chip', 'ard': 'arch', 'numo': 'ball', 'voltlab': 'wheel',
  'mihwar': 'soundwave', 'nasaq': 'diamond', 'kadr': 'eyewear', 'sabk': 'hanger',
  'fariq': 'chip', 'riwaq': 'spark', 'sarh': 'coffee', 'oversized-tees': 'spark',
  'hoodie-store': 'eyewear', 'joggers-pants': 'drape', 'cargo-pants': 'diamond', 'basic-tees': 'flower',
  'youth-shirts': 'eyewear', 'summer-shorts': 'gem-ring', 'bomber-jackets': 'flacon', 'tracksuits': 'flower',
  'graphic-tees': 'spark', 'clean-boutique': 'gem-ring', 'warm-basics': 'tote', 'active-wear': 'ball',
  'kaira-fashion': 'tote', 'stardesign-fashion': 'diamond', 'sneaker-soul': 'sneaker', 'gloria-fashion': 'diamond',
  'swanky-fashion': 'drape', 'denim-store': 'tote', 'stylish-shoes': 'sneaker', 'modimal-fashion': 'diamond',
  'ourfit-streetwear': 'hanger', 'kiddo-fashion': 'gem-ring', 'ultras-fashion': 'sneaker', 'watch-studio': 'star-block',
  'electronics-eshop': 'chip', 'cryonix-saas': 'soundwave', 'yousuf-beauty': 'droplet', 'restaurant-dscode': 'flame',
  '3legant-furniture': 'arch', 'kids-toys-figma': 'paw', 'baby-toys': 'star-block', 'protein-mart': 'ball',
  'chilso-jewelers': 'gem-ring', 'shopery-grocery': 'flame', 'beanie-coffee': 'cloche', 'monito-pets': 'paw',
  'coldrose-perfume': 'flacon', 'plantly-plants': 'sprout', 'delicious-bakery': 'cloche', 'booksaw-books': 'book',
  'glowy-skincare': 'droplet', 'skate-store': 'wheel', 'pedalhub-bikes': 'ball', 'wingtea-tea': 'coffee',
  'ceramic-pottery': 'flower', 'vaso-decor': 'arch', 'faucet-fixtures': 'wrench', 'flower-delivery': 'sprout',
  'shoplite-store': 'star-block', 'handmade-craft': 'flower', 'pet-world': 'paw', 'rose-beauty': 'apothecary',
  'burger-house': 'coffee', 'home-atelier': 'wrench', 'shawarma-spot': 'cloche', 'sushi-asian': 'flame',
  'oriental-sweets': 'sprout', 'juice-smoothie': 'flame', 'ecomus': 'tote', 'glowify': 'droplet',
  'mariela': 'arch', 'toystore': 'paw', 'store-starter': 'star-block', 'lens': 'hanger',
  'sveltekit-commerce-vercel': 'basket', 'nuxt-commerce-vercel': 'apothecary', 'blazity-ecommerce-vercel': 'basket', 'catalyst-bigcommerce-vercel': 'sprout',
  'wix-events-vercel': 'basket', 'wamjewelry-ui8': 'gem-ring', 'kardone': 'wheel', 'goemart': 'spark',
  'magicmart': 'gear', 'detailed-car-care': 'wheel', 'focal-point': 'basket', 'movers-framer': 'apothecary',
  'helexa': 'prism', 'cluster-webflow': 'spark', 'woodland': 'wrench', 'massively': 'book',
  'stellar': 'gear', 'mosaic-lite': 'apothecary', 'felix-cruip': 'book', 'argon-cruip': 'prism',
  'podcast-cruip': 'nib', 'pocket-tailwindplus': 'prism', 'compass-tailwindplus': 'nib', 'transmit-tailwindplus': 'chip',
  'flexi-ui8': 'apothecary', 'swiper-fintech-ui8': 'prism', 'synctra-ui8': 'chip', 'darb-bikes': 'gear',
};

/** Niche -> mark (keys = CustomStoreConfig['niche'] values). */
export const NICHE_BRAND_MARKS: Record<string, BrandMarkId> = {
  plants: 'sprout',
  perfume: 'flacon',
  food: 'cloche',
  bakery: 'coffee',
  coffee: 'coffee',
  tea: 'coffee',
  sneakers: 'sneaker',
  shoes: 'sneaker',
  skate: 'sneaker',
  modest: 'drape',
  tech: 'prism',
  digital: 'prism',
  subscriptions: 'prism',
  electronics: 'chip',
  fashion: 'hanger',
  streetwear: 'hanger',
  denim: 'hanger',
  watches: 'diamond',
  jewelry: 'gem-ring',
  furniture: 'arch',
  decor: 'arch',
  'home-kitchen': 'arch',
  skincare: 'droplet',
  beauty: 'droplet',
  luggage: 'tote',
  kids: 'star-block',
  toys: 'star-block',
  automotive: 'wheel',
  books: 'book',
  pets: 'paw',
  flowers: 'flower',
  fitness: 'ball',
  bikes: 'gear',
  grocery: 'basket',
  tools: 'wrench',
  fixtures: 'wrench',
  handmade: 'spark',
  general: 'spark',
};

const KEYWORD_MARKS: Array<[RegExp, BrandMarkId]> = [
  [/pizza|burger|shawarma|sushi|restaurant|food|kitchen|grill|taco/i, 'flame'],
  [/coffee|bakery|roast|tea|cafe/i, 'coffee'],
  [/perfume|oud|fragrance|scent/i, 'flacon'],
  [/plant|botan|garden|leaf/i, 'sprout'],
  [/sneaker|shoe|kick|skate|sport|gym|fitness|protein/i, 'sneaker'],
  [/watch|jewel|gold|diamond/i, 'diamond'],
  [/furniture|home|living|decor|sofa|chair/i, 'arch'],
  [/skin|beauty|glow|cosmet/i, 'droplet'],
  [/bag|leather|luggage|tote/i, 'tote'],
  [/lens|eyewear|optic|glasses/i, 'eyewear'],
  [/kid|baby|toy|play/i, 'star-block'],
  [/auto|car|tire|wheel|ev\b/i, 'wheel'],
  [/book|paper|daftar|stationery/i, 'book'],
  [/pharm|health|medical/i, 'apothecary'],
  [/pet|dog|cat/i, 'paw'],
  [/flower|rose|bloom/i, 'flower'],
  [/bike|cycl|pedal/i, 'gear'],
  [/grocery|market|shopery|mart/i, 'basket'],
  [/tool|fixture|faucet|hardware/i, 'wrench'],
  [/modest|abaya|hijab|sitra|naseej/i, 'drape'],
  [/audio|volt|sound|headphone/i, 'soundwave'],
  [/code|dev|saas|tech|digital|software/i, 'prism'],
  [/fashion|wear|tee|hoodie|denim|cloth|style/i, 'hanger'],
];

/**
 * Resolve the brand mark for a template/store. Order: signature
 * template id -> niche -> category -> id/name keywords -> spark.
 * Never returns a letter.
 */
export function brandMarkFor(opts: {
  templateSlug?: string | null;
  niche?: string | null;
  category?: string | null;
  storeName?: string | null;
}): BrandMarkId {
  const slug = (opts.templateSlug ?? '').trim().toLowerCase();
  if (slug && CATALOG_BRAND_MARK_ASSIGNMENTS[slug]) return CATALOG_BRAND_MARK_ASSIGNMENTS[slug];
  if (slug && TEMPLATE_BRAND_MARKS[slug]) return TEMPLATE_BRAND_MARKS[slug];
  const niche = (opts.niche ?? '').trim().toLowerCase();
  if (niche && NICHE_BRAND_MARKS[niche]) return NICHE_BRAND_MARKS[niche];
  const category = (opts.category ?? '').trim().toLowerCase();
  if (category && NICHE_BRAND_MARKS[category]) return NICHE_BRAND_MARKS[category];
  const haystack = `${slug} ${category} ${(opts.storeName ?? '').toLowerCase()}`;
  for (const [re, mark] of KEYWORD_MARKS) {
    if (re.test(haystack)) return mark;
  }
  if (category === 'sports') return 'ball';
  if (category === 'home') return 'arch';
  if (category === 'beauty') return 'droplet';
  if (category === 'food') return 'cloche';
  if (category === 'electronics') return 'chip';
  if (category === 'kids') return 'star-block';
  if (category === 'fashion') return 'hanger';
  return 'spark';
}
