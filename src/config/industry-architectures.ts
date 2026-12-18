// 10 hero architectures (root-bug batch): capped distribution,
// polarity balance, distinct Arabic display fonts per niche.
export type IndustryArchitectureId =
  | 'fullbleed-cinema-center'
  | 'focal-centered-layered'
  | 'bold-colorblock-editorial'
  | 'dark-bento-tech-grid'
  | 'monolith-minimal-pedestal'
  | 'swiss-editorial-magazine'
  | 'runway-3-panel-lookbook'
  | 'street-poster-brutalist'
  | 'interactive-look-checklist'
  | 'dual-category-visual-split';

export type HeroPolarity = 'dark' | 'rich' | 'warm' | 'light';

export interface IndustryArchitecture {
  id: IndustryArchitectureId;
  labelAr: string;
  labelEn: string;
  cap: number;
  polarities: readonly HeroPolarity[];
}

export const INDUSTRY_ARCHITECTURES: readonly IndustryArchitecture[] = [
  { id: 'fullbleed-cinema-center', labelAr: 'سينمائي بملء الشاشة', labelEn: 'Fullbleed Cinema Center', cap: 16, polarities: ['dark'] },
  { id: 'focal-centered-layered', labelAr: 'مركزي طبقي بؤري', labelEn: 'Focal Centered Layered', cap: 17, polarities: ['warm', 'rich', 'light'] },
  { id: 'bold-colorblock-editorial', labelAr: 'كتلة لونية جريئة', labelEn: 'Bold Colorblock Editorial', cap: 16, polarities: ['rich', 'dark'] },
  { id: 'dark-bento-tech-grid', labelAr: 'بينتو تقني داكن', labelEn: 'Dark Bento Tech Grid', cap: 16, polarities: ['dark'] },
  { id: 'monolith-minimal-pedestal', labelAr: 'قاعدة مونوليث بسيطة', labelEn: 'Monolith Minimal Pedestal', cap: 16, polarities: ['dark', 'warm'] },
  { id: 'swiss-editorial-magazine', labelAr: 'مجلة سويسرية تحريرية', labelEn: 'Swiss Editorial Magazine', cap: 16, polarities: ['light', 'warm'] },
  { id: 'runway-3-panel-lookbook', labelAr: 'لوك بوك ثلاثي', labelEn: 'Runway 3-Panel Lookbook', cap: 12, polarities: ['warm', 'light'] },
  { id: 'street-poster-brutalist', labelAr: 'بوستر ستريت جريء', labelEn: 'Street Poster Brutalist', cap: 16, polarities: ['rich', 'dark', 'light'] },
  { id: 'interactive-look-checklist', labelAr: 'قائمة إطلالة تفاعلية', labelEn: 'Interactive Look Checklist', cap: 13, polarities: ['light', 'warm', 'rich'] },
  { id: 'dual-category-visual-split', labelAr: 'بوابة فئتين بصريتين', labelEn: 'Dual Category Visual Split', cap: 16, polarities: ['light', 'warm', 'rich'] },
];

export const INDUSTRY_ARCHITECTURE_IDS: readonly IndustryArchitectureId[] =
  INDUSTRY_ARCHITECTURES.map((a) => a.id);

export const ARCHITECTURE_BY_ID: Readonly<Record<IndustryArchitectureId, IndustryArchitecture>> =
  Object.fromEntries(INDUSTRY_ARCHITECTURES.map((a) => [a.id, a])) as Record<
    IndustryArchitectureId,
    IndustryArchitecture
  >;

/** Polarity targets for 144: 30% dark / 25% rich / 25% warm / 20% light. */
export const POLARITY_TARGETS: Readonly<Record<HeroPolarity, number>> = {
  dark: 46,
  rich: 37,
  warm: 37,
  light: 30,
};

export const LEGACY_ARCHITECTURE_MAP: Readonly<Record<string, IndustryArchitectureId>> = {
  'cinema-dark-culinary': 'fullbleed-cinema-center',
  'vault-luxury-jewelry': 'monolith-minimal-pedestal',
  'editorial-lookbook-trio': 'runway-3-panel-lookbook',
  'streetwear-poster-brutalist': 'street-poster-brutalist',
  'modular-bento-tech': 'dark-bento-tech-grid',
  'editorial-magazine-books': 'swiss-editorial-magazine',
  'playful-pop-bento-kids': 'dual-category-visual-split',
  'warm-pet-care-hub': 'dual-category-visual-split',
  'kinetic-sport-performance': 'street-poster-brutalist',
  'shop-the-look-outfit-set': 'interactive-look-checklist',
  'organic-archway-botanical': 'focal-centered-layered',
  'luxury-50-50-fragrance': 'bold-colorblock-editorial',
  'fullbleed-cinema-studio': 'fullbleed-cinema-center',
  'editorial-50-50-split': 'bold-colorblock-editorial',
  'apple-bento-grid': 'dark-bento-tech-grid',
  'minimal-lookbook-trio': 'runway-3-panel-lookbook',
  'organic-archway-split': 'focal-centered-layered',
  'street-vault-spotlight': 'street-poster-brutalist',
  'swiss-arch-grid': 'swiss-editorial-magazine',
  'hyper-mart-pro': 'dual-category-visual-split',
  'cinema-center-studio': 'fullbleed-cinema-center',
  'runway-bottom-editorial': 'runway-3-panel-lookbook',
  'spatial-glass-corner': 'dark-bento-tech-grid',
  'poster-masthead-top': 'street-poster-brutalist',
  'organic-framed-canvas': 'focal-centered-layered',
  'kinetic-drop-spotlight': 'street-poster-brutalist',
  'duality-50-50-fullheight': 'bold-colorblock-editorial',
  'swiss-frame-overlay': 'swiss-editorial-magazine',
};

export const ARCHITECTURE_PINS: Readonly<Record<string, IndustryArchitectureId>> = {
  inferno: 'fullbleed-cinema-center',
  monolith: 'street-poster-brutalist',
  atelier: 'runway-3-panel-lookbook',
  stride: 'focal-centered-layered',
  nexus: 'fullbleed-cinema-center',
  aether: 'interactive-look-checklist',
  chrono: 'fullbleed-cinema-center',
  'void-raw': 'focal-centered-layered',
  'kutla-studio': 'runway-3-panel-lookbook',
  'noise-street': 'interactive-look-checklist',
  // Naseem: no 50/50 in the 10 — espresso/gold bold colorblock, Amiri serif.
  'naseem-perfume': 'bold-colorblock-editorial',
  'nabta-plants': 'focal-centered-layered',
  'sanaa-handmade': 'bold-colorblock-editorial',
  mada: 'bold-colorblock-editorial',
  'codebase-dev': 'dark-bento-tech-grid',
  'argon-cruip': 'dark-bento-tech-grid',
  'synctra-ui8': 'dark-bento-tech-grid',
  volt: 'dark-bento-tech-grid',
  'aura-store': 'monolith-minimal-pedestal',
  'chilso-jewelers': 'monolith-minimal-pedestal',
  'booksaw-books': 'swiss-editorial-magazine',
  'stardesign-fashion': 'swiss-editorial-magazine',
  'sitra-modest': 'runway-3-panel-lookbook',
  kicks: 'street-poster-brutalist',
  'bomber-jackets': 'street-poster-brutalist',
  'youth-shirts': 'interactive-look-checklist',
  set: 'interactive-look-checklist',
  'kaira-fashion': 'interactive-look-checklist',
  'pet-world': 'dual-category-visual-split',
  toystore: 'dual-category-visual-split',
  'pedalhub-bikes': 'dual-category-visual-split',
};

export const ARCHITECTURE_PREFIX_PINS: readonly {
  prefix: string;
  architecture: IndustryArchitectureId;
}[] = [
  { prefix: 'inferno', architecture: 'fullbleed-cinema-center' },
  { prefix: 'naseem', architecture: 'bold-colorblock-editorial' },
  { prefix: 'nabta', architecture: 'focal-centered-layered' },
  { prefix: 'codebase', architecture: 'dark-bento-tech-grid' },
  { prefix: 'sitra', architecture: 'runway-3-panel-lookbook' },
  { prefix: 'kicks', architecture: 'street-poster-brutalist' },
];

const A = {
  cinema: 'fullbleed-cinema-center',
  focal: 'focal-centered-layered',
  color: 'bold-colorblock-editorial',
  bento: 'dark-bento-tech-grid',
  mono: 'monolith-minimal-pedestal',
  swiss: 'swiss-editorial-magazine',
  runway: 'runway-3-panel-lookbook',
  street: 'street-poster-brutalist',
  check: 'interactive-look-checklist',
  dual: 'dual-category-visual-split',
} as const;

export const NICHE_ARCHITECTURE_CANDIDATES: Readonly<
  Record<string, readonly IndustryArchitectureId[]>
> = {
  food: [A.cinema, A.color, A.focal, A.dual, A.swiss, A.street],
  bakery: [A.focal, A.color, A.cinema, A.dual, A.swiss, A.mono],
  coffee: [A.cinema, A.color, A.focal, A.mono, A.swiss, A.dual],
  tea: [A.focal, A.color, A.mono, A.swiss, A.cinema, A.dual],
  grocery: [A.dual, A.focal, A.color, A.swiss, A.bento, A.check],
  perfume: [A.color, A.mono, A.cinema, A.focal, A.runway, A.swiss],
  furniture: [A.color, A.mono, A.swiss, A.focal, A.runway, A.check],
  beauty: [A.focal, A.mono, A.color, A.runway, A.swiss, A.check],
  skincare: [A.focal, A.mono, A.color, A.swiss, A.dual, A.runway],
  jewelry: [A.mono, A.color, A.cinema, A.swiss, A.focal, A.runway],
  watches: [A.mono, A.bento, A.cinema, A.color, A.swiss, A.street],
  fashion: [A.runway, A.street, A.check, A.swiss, A.color, A.focal, A.mono],
  modest: [A.runway, A.focal, A.color, A.swiss, A.check, A.mono],
  denim: [A.street, A.check, A.runway, A.swiss, A.color, A.dual],
  streetwear: [A.street, A.check, A.color, A.runway, A.swiss, A.dual],
  sneakers: [A.street, A.dual, A.color, A.check, A.cinema, A.swiss],
  shoes: [A.street, A.mono, A.check, A.runway, A.color, A.swiss],
  skate: [A.street, A.color, A.swiss, A.check, A.dual, A.cinema],
  luggage: [A.mono, A.street, A.check, A.color, A.swiss, A.runway],
  sports: [A.street, A.dual, A.bento, A.color, A.cinema, A.swiss],
  bikes: [A.dual, A.street, A.bento, A.color, A.swiss, A.cinema],
  fitness: [A.street, A.bento, A.dual, A.color, A.focal, A.swiss],
  tech: [A.bento, A.swiss, A.mono, A.color, A.cinema, A.dual],
  electronics: [A.bento, A.mono, A.swiss, A.cinema, A.color, A.dual],
  subscriptions: [A.bento, A.swiss, A.color, A.dual, A.mono, A.focal],
  digital: [A.bento, A.swiss, A.color, A.mono, A.dual, A.street],
  tools: [A.bento, A.color, A.street, A.swiss, A.dual, A.mono],
  automotive: [A.bento, A.cinema, A.street, A.color, A.mono, A.swiss],
  plants: [A.focal, A.color, A.swiss, A.dual, A.runway, A.mono],
  flowers: [A.focal, A.color, A.runway, A.swiss, A.mono, A.dual],
  pets: [A.dual, A.focal, A.color, A.swiss, A.check, A.runway],
  decor: [A.color, A.swiss, A.focal, A.mono, A.runway, A.check],
  home: [A.color, A.focal, A.swiss, A.dual, A.mono, A.check],
  'home-kitchen': [A.bento, A.color, A.focal, A.swiss, A.dual, A.mono],
  fixtures: [A.mono, A.bento, A.swiss, A.color, A.focal, A.runway],
  kids: [A.dual, A.focal, A.color, A.swiss, A.check, A.runway],
  toys: [A.dual, A.focal, A.color, A.swiss, A.check, A.street],
  books: [A.swiss, A.color, A.focal, A.mono, A.dual, A.runway],
  handmade: [A.color, A.focal, A.swiss, A.mono, A.dual, A.runway],
  general: [A.color, A.swiss, A.focal, A.bento, A.mono, A.dual],
};

export const ID_KEYWORD_CANDIDATES: readonly {
  match: RegExp;
  candidates: readonly IndustryArchitectureId[];
}[] = [
  { match: /jewel|watch/, candidates: NICHE_ARCHITECTURE_CANDIDATES.jewelry },
  { match: /protein|voltlab|volt-sport|active-wear|tracksuit/, candidates: NICHE_ARCHITECTURE_CANDIDATES.sports },
  { match: /podcast|transmit|compass|daftar|book|paper|stationery/, candidates: NICHE_ARCHITECTURE_CANDIDATES.books },
  { match: /kardone|car-care|auto/, candidates: NICHE_ARCHITECTURE_CANDIDATES.automotive },
  { match: /oversized|hoodie|joggers|cargo|basic-tees|summer-shorts|graphic-tees|ultras|kaset|cero|kode|meter|ourfit|frame/, candidates: [A.street, A.check, A.color, A.swiss, A.runway, A.dual] },
  { match: /clean-boutique|gloria|swanky|modimal|lens|ecomus|naseej/, candidates: [A.runway, A.check, A.swiss, A.focal, A.color, A.mono] },
  { match: /sanaa|handmade|craft|ceramic|clay/, candidates: NICHE_ARCHITECTURE_CANDIDATES.handmade },
  { match: /aura|audio|headphone|speaker/, candidates: [A.mono, A.bento, A.cinema, A.swiss, A.color, A.dual] },
];

export const DISPLAY_FONTS = [
  'Amiri',
  'El Messiri',
  'Reem Kufi',
  'Lalezar',
  'Changa',
  'Marhey',
  'IBM Plex Sans Arabic',
  'Cairo',
] as const;
export type DisplayFont = (typeof DISPLAY_FONTS)[number];

/** Narrow an untrusted string (lite meta / stored config) to a
 *  DisplayFont; undefined lets callers fall back to Cairo/niche. */
export function normalizeDisplayFont(value: unknown): DisplayFont | undefined {
  return typeof value === 'string' &&
    (DISPLAY_FONTS as readonly string[]).includes(value)
    ? (value as DisplayFont)
    : undefined;
}

const NICHE_DISPLAY_FONT: Readonly<Record<string, DisplayFont>> = {
  perfume: 'Amiri', jewelry: 'Amiri', watches: 'Amiri', modest: 'Amiri',
  fashion: 'El Messiri', beauty: 'El Messiri', skincare: 'El Messiri',
  plants: 'El Messiri', flowers: 'El Messiri', handmade: 'El Messiri',
  furniture: 'Reem Kufi', decor: 'Reem Kufi', home: 'Reem Kufi',
  fixtures: 'Reem Kufi', 'home-kitchen': 'Reem Kufi',
  sneakers: 'Lalezar', streetwear: 'Lalezar', skate: 'Lalezar',
  food: 'Lalezar', bakery: 'Lalezar', denim: 'Lalezar',
  tech: 'Changa', electronics: 'Changa', automotive: 'Changa',
  bikes: 'Changa', sports: 'Changa', fitness: 'Changa', tools: 'Changa',
  kids: 'Marhey', toys: 'Marhey', pets: 'Marhey', grocery: 'Marhey', tea: 'Marhey',
  books: 'IBM Plex Sans Arabic', subscriptions: 'IBM Plex Sans Arabic',
  digital: 'IBM Plex Sans Arabic', coffee: 'IBM Plex Sans Arabic',
  shoes: 'Changa', luggage: 'Reem Kufi', general: 'Cairo',
};

const FONT_PINS: Readonly<Record<string, DisplayFont>> = {
  'naseem-perfume': 'Amiri',
  inferno: 'Lalezar',
  monolith: 'Changa',
  atelier: 'Amiri',
  stride: 'Lalezar',
  nexus: 'IBM Plex Sans Arabic',
  aether: 'El Messiri',
  chrono: 'Reem Kufi',
  'void-raw': 'Changa',
  'kutla-studio': 'El Messiri',
  'noise-street': 'Lalezar',
  'codebase-dev': 'Changa',
  kicks: 'Lalezar',
  'nabta-plants': 'El Messiri',
  'sitra-modest': 'Amiri',
  'sketch-order': 'IBM Plex Sans Arabic',
  volt: 'Changa',
  'sanaa-handmade': 'El Messiri',
  'argon-cruip': 'Changa',
  'aura-store': 'IBM Plex Sans Arabic',
  'chilso-jewelers': 'Amiri',
  'booksaw-books': 'IBM Plex Sans Arabic',
  'stardesign-fashion': 'El Messiri',
  'bomber-jackets': 'Lalezar',
  'youth-shirts': 'Changa',
  set: 'El Messiri',
  'kaira-fashion': 'El Messiri',
  toystore: 'Marhey',
  'pet-world': 'Marhey',
  'pedalhub-bikes': 'Changa',
  mada: 'El Messiri',
};

/**
 * Solved catalog display-font assignment (Wave 5, TPL-10): all 8
 * Arabic display fonts balanced at exactly 18 templates each
 * (144/8), zero adjacent repeats in pinned catalog order, flagship
 * pins preserved (Sitra moved El Messiri -> Amiri to break the
 * Nabta/Sitra repeat; Darb Lalezar to break Synctra/Darb Changa).
 * Preference-solved per niche (86/144 first-choice, 0 off-list).
 * Before: Changa 47 + El Messiri 43 = 62.5%, Cairo unused, 50/143
 * adjacent repeats.
 */
export const CATALOG_FONT_ASSIGNMENTS: Readonly<Record<string, DisplayFont>> = {
  'naseem-perfume': 'Amiri', 'inferno': 'Lalezar', 'monolith': 'Changa', 'atelier': 'Amiri', 'stride': 'Lalezar', 'nexus': 'IBM Plex Sans Arabic', 'aether': 'El Messiri', 'chrono': 'Reem Kufi', 'void-raw': 'Changa', 'kutla-studio': 'El Messiri', 'noise-street': 'Lalezar', 'codebase-dev': 'Changa', 'kicks': 'Lalezar',
  'nabta-plants': 'El Messiri', 'sitra-modest': 'Amiri', 'sketch-order': 'IBM Plex Sans Arabic', 'volt': 'Changa',
  'quantum-trade': 'Cairo', 'payflow-tech': 'IBM Plex Sans Arabic', 'aura-store': 'Changa', 'cinehome': 'Cairo',
  'all-store': 'IBM Plex Sans Arabic', 'volt-sport': 'Lalezar', 'bayti-living': 'Reem Kufi', 'electra-ev': 'Changa',
  'sanaa-handmade': 'Reem Kufi', 'palette-studio': 'Cairo', 'daftar-paper': 'IBM Plex Sans Arabic', 'playzone-gaming': 'Marhey',
  'roast-coffee': 'Lalezar', 'decora-home': 'Reem Kufi', 'frame': 'Amiri', 'kaset': 'El Messiri',
  'set': 'Amiri', 'cero': 'El Messiri', 'mada': 'Amiri', 'kode': 'El Messiri',
  'teko': 'Changa', 'athar': 'Reem Kufi', 'diya': 'Changa', 'madar': 'Amiri',
  'nawah': 'Changa', 'port': 'IBM Plex Sans Arabic', 'meter': 'Reem Kufi', 'safo': 'Marhey',
  'rashfa': 'Lalezar', 'nada': 'Marhey', 'hal': 'Reem Kufi', 'naseej': 'El Messiri',
  'chroma': 'Changa', 'ard': 'Reem Kufi', 'numo': 'Marhey', 'voltlab': 'Lalezar',
  'mihwar': 'Changa', 'nasaq': 'El Messiri', 'kadr': 'Amiri', 'sabk': 'El Messiri',
  'fariq': 'Changa', 'riwaq': 'Reem Kufi', 'sarh': 'Cairo', 'oversized-tees': 'Reem Kufi',
  'hoodie-store': 'El Messiri', 'joggers-pants': 'Amiri', 'cargo-pants': 'El Messiri', 'basic-tees': 'Amiri',
  'youth-shirts': 'El Messiri', 'summer-shorts': 'Reem Kufi', 'bomber-jackets': 'El Messiri', 'tracksuits': 'Amiri',
  'graphic-tees': 'El Messiri', 'clean-boutique': 'Amiri', 'warm-basics': 'El Messiri', 'active-wear': 'Lalezar',
  'kaira-fashion': 'Amiri', 'stardesign-fashion': 'Reem Kufi', 'sneaker-soul': 'Lalezar', 'gloria-fashion': 'El Messiri',
  'swanky-fashion': 'Reem Kufi', 'denim-store': 'Amiri', 'stylish-shoes': 'Lalezar', 'modimal-fashion': 'El Messiri',
  'ourfit-streetwear': 'Amiri', 'kiddo-fashion': 'El Messiri', 'ultras-fashion': 'Cairo', 'watch-studio': 'IBM Plex Sans Arabic',
  'electronics-eshop': 'Changa', 'cryonix-saas': 'IBM Plex Sans Arabic', 'yousuf-beauty': 'Marhey', 'restaurant-dscode': 'Lalezar',
  '3legant-furniture': 'Reem Kufi', 'kids-toys-figma': 'Lalezar', 'baby-toys': 'Marhey', 'protein-mart': 'Changa',
  'chilso-jewelers': 'Amiri', 'shopery-grocery': 'Marhey', 'beanie-coffee': 'Lalezar', 'monito-pets': 'Marhey',
  'coldrose-perfume': 'Amiri', 'plantly-plants': 'Marhey', 'delicious-bakery': 'Lalezar', 'booksaw-books': 'IBM Plex Sans Arabic',
  'glowy-skincare': 'Marhey', 'skate-store': 'Lalezar', 'pedalhub-bikes': 'Changa', 'wingtea-tea': 'Lalezar',
  'ceramic-pottery': 'Marhey', 'vaso-decor': 'Reem Kufi', 'faucet-fixtures': 'Changa', 'flower-delivery': 'Marhey',
  'shoplite-store': 'Cairo', 'handmade-craft': 'Reem Kufi', 'pet-world': 'Marhey', 'rose-beauty': 'El Messiri',
  'burger-house': 'Marhey', 'home-atelier': 'Reem Kufi', 'shawarma-spot': 'Marhey', 'sushi-asian': 'Lalezar',
  'oriental-sweets': 'Marhey', 'juice-smoothie': 'Lalezar', 'ecomus': 'El Messiri', 'glowify': 'Marhey',
  'mariela': 'Reem Kufi', 'toystore': 'Marhey', 'store-starter': 'Cairo', 'lens': 'Amiri',
  'sveltekit-commerce-vercel': 'Cairo', 'nuxt-commerce-vercel': 'IBM Plex Sans Arabic', 'blazity-ecommerce-vercel': 'Cairo', 'catalyst-bigcommerce-vercel': 'IBM Plex Sans Arabic',
  'wix-events-vercel': 'Cairo', 'wamjewelry-ui8': 'Amiri', 'kardone': 'Changa', 'goemart': 'Cairo',
  'magicmart': 'Changa', 'detailed-car-care': 'Cairo', 'focal-point': 'IBM Plex Sans Arabic', 'movers-framer': 'Cairo',
  'helexa': 'IBM Plex Sans Arabic', 'cluster-webflow': 'Cairo', 'woodland': 'Reem Kufi', 'massively': 'IBM Plex Sans Arabic',
  'stellar': 'Changa', 'mosaic-lite': 'Cairo', 'felix-cruip': 'IBM Plex Sans Arabic', 'argon-cruip': 'Cairo',
  'podcast-cruip': 'IBM Plex Sans Arabic', 'pocket-tailwindplus': 'Cairo', 'compass-tailwindplus': 'IBM Plex Sans Arabic', 'transmit-tailwindplus': 'Changa',
  'flexi-ui8': 'IBM Plex Sans Arabic', 'swiper-fintech-ui8': 'Cairo', 'synctra-ui8': 'IBM Plex Sans Arabic', 'darb-bikes': 'Lalezar',
};

export function displayFontForTemplate(
  templateId: string,
  niche?: string,
  category?: string,
): DisplayFont {
  const id = templateId.trim().toLowerCase();
  if (CATALOG_FONT_ASSIGNMENTS[id]) return CATALOG_FONT_ASSIGNMENTS[id];
  if (FONT_PINS[id]) return FONT_PINS[id];
  for (const [prefix, font] of Object.entries(FONT_PINS)) {
    if (id.startsWith(`${prefix}-`)) return font;
  }
  return (
    (niche ? NICHE_DISPLAY_FONT[niche] : undefined) ??
    (category ? NICHE_DISPLAY_FONT[category] : undefined) ??
    'Cairo'
  );
}

export function displayFontStack(font: DisplayFont): string {
  return `'${font}', 'Tajawal', 'Cairo', sans-serif`;
}

/** Solved catalog assignment (caps + adjacency + exact polarity targets;
 * polarity adjacency minimized to 5 forced pairs around dark-only pins). */
export const CATALOG_HERO_ASSIGNMENTS: Readonly<Record<string, readonly [IndustryArchitectureId, HeroPolarity]>> = {
  'naseem-perfume': ['bold-colorblock-editorial', 'rich'],
  'inferno': ['fullbleed-cinema-center', 'dark'],
  'monolith': ['street-poster-brutalist', 'dark'],
  'atelier': ['runway-3-panel-lookbook', 'light'],
  'stride': ['focal-centered-layered', 'rich'],
  'nexus': ['fullbleed-cinema-center', 'dark'],
  'aether': ['interactive-look-checklist', 'warm'],
  'chrono': ['fullbleed-cinema-center', 'dark'],
  'void-raw': ['focal-centered-layered', 'warm'],
  'kutla-studio': ['runway-3-panel-lookbook', 'light'],
  'noise-street': ['interactive-look-checklist', 'warm'],
  'codebase-dev': ['dark-bento-tech-grid', 'dark'],
  'kicks': ['street-poster-brutalist', 'light'],
  'nabta-plants': ['focal-centered-layered', 'warm'],
  'sitra-modest': ['runway-3-panel-lookbook', 'light'],
  'sketch-order': ['bold-colorblock-editorial', 'dark'],
  'volt': ['dark-bento-tech-grid', 'dark'],
  'quantum-trade': ['monolith-minimal-pedestal', 'warm'],
  'payflow-tech': ['dark-bento-tech-grid', 'dark'],
  'aura-store': ['monolith-minimal-pedestal', 'warm'],
  'cinehome': ['dark-bento-tech-grid', 'dark'],
  'all-store': ['bold-colorblock-editorial', 'rich'],
  'volt-sport': ['street-poster-brutalist', 'dark'],
  'bayti-living': ['bold-colorblock-editorial', 'rich'],
  'electra-ev': ['dark-bento-tech-grid', 'dark'],
  'sanaa-handmade': ['bold-colorblock-editorial', 'rich'],
  'palette-studio': ['focal-centered-layered', 'warm'],
  'daftar-paper': ['swiss-editorial-magazine', 'light'],
  'playzone-gaming': ['fullbleed-cinema-center', 'dark'],
  'roast-coffee': ['bold-colorblock-editorial', 'rich'],
  'decora-home': ['monolith-minimal-pedestal', 'dark'],
  'frame': ['interactive-look-checklist', 'rich'],
  'kaset': ['street-poster-brutalist', 'dark'],
  'set': ['interactive-look-checklist', 'warm'],
  'cero': ['swiss-editorial-magazine', 'light'],
  'mada': ['bold-colorblock-editorial', 'rich'],
  'kode': ['street-poster-brutalist', 'dark'],
  'teko': ['monolith-minimal-pedestal', 'warm'],
  'athar': ['fullbleed-cinema-center', 'dark'],
  'diya': ['focal-centered-layered', 'rich'],
  'madar': ['dark-bento-tech-grid', 'dark'],
  'nawah': ['swiss-editorial-magazine', 'warm'],
  'port': ['dark-bento-tech-grid', 'dark'],
  'meter': ['street-poster-brutalist', 'rich'],
  'safo': ['focal-centered-layered', 'light'],
  'rashfa': ['bold-colorblock-editorial', 'rich'],
  'nada': ['monolith-minimal-pedestal', 'warm'],
  'hal': ['dark-bento-tech-grid', 'dark'],
  'naseej': ['runway-3-panel-lookbook', 'warm'],
  'chroma': ['dark-bento-tech-grid', 'dark'],
  'ard': ['monolith-minimal-pedestal', 'warm'],
  'numo': ['dual-category-visual-split', 'rich'],
  'voltlab': ['swiss-editorial-magazine', 'warm'],
  'mihwar': ['dark-bento-tech-grid', 'dark'],
  'nasaq': ['runway-3-panel-lookbook', 'warm'],
  'kadr': ['interactive-look-checklist', 'light'],
  'sabk': ['monolith-minimal-pedestal', 'warm'],
  'fariq': ['dark-bento-tech-grid', 'dark'],
  'riwaq': ['bold-colorblock-editorial', 'rich'],
  'sarh': ['focal-centered-layered', 'light'],
  'oversized-tees': ['street-poster-brutalist', 'rich'],
  'hoodie-store': ['interactive-look-checklist', 'warm'],
  'joggers-pants': ['street-poster-brutalist', 'rich'],
  'cargo-pants': ['interactive-look-checklist', 'light'],
  'basic-tees': ['bold-colorblock-editorial', 'dark'],
  'youth-shirts': ['interactive-look-checklist', 'light'],
  'summer-shorts': ['swiss-editorial-magazine', 'warm'],
  'bomber-jackets': ['street-poster-brutalist', 'rich'],
  'tracksuits': ['fullbleed-cinema-center', 'dark'],
  'graphic-tees': ['street-poster-brutalist', 'light'],
  'clean-boutique': ['runway-3-panel-lookbook', 'warm'],
  'warm-basics': ['street-poster-brutalist', 'rich'],
  'active-wear': ['dual-category-visual-split', 'warm'],
  'kaira-fashion': ['interactive-look-checklist', 'rich'],
  'stardesign-fashion': ['swiss-editorial-magazine', 'warm'],
  'sneaker-soul': ['monolith-minimal-pedestal', 'dark'],
  'gloria-fashion': ['runway-3-panel-lookbook', 'warm'],
  'swanky-fashion': ['interactive-look-checklist', 'rich'],
  'denim-store': ['street-poster-brutalist', 'light'],
  'stylish-shoes': ['bold-colorblock-editorial', 'dark'],
  'modimal-fashion': ['runway-3-panel-lookbook', 'warm'],
  'ourfit-streetwear': ['interactive-look-checklist', 'rich'],
  'kiddo-fashion': ['focal-centered-layered', 'warm'],
  'ultras-fashion': ['street-poster-brutalist', 'dark'],
  'watch-studio': ['swiss-editorial-magazine', 'warm'],
  'electronics-eshop': ['monolith-minimal-pedestal', 'dark'],
  'cryonix-saas': ['swiss-editorial-magazine', 'warm'],
  'yousuf-beauty': ['focal-centered-layered', 'light'],
  'restaurant-dscode': ['dual-category-visual-split', 'rich'],
  '3legant-furniture': ['monolith-minimal-pedestal', 'dark'],
  'kids-toys-figma': ['dual-category-visual-split', 'light'],
  'baby-toys': ['bold-colorblock-editorial', 'dark'],
  'protein-mart': ['dual-category-visual-split', 'rich'],
  'chilso-jewelers': ['monolith-minimal-pedestal', 'dark'],
  'shopery-grocery': ['dual-category-visual-split', 'rich'],
  'beanie-coffee': ['fullbleed-cinema-center', 'dark'],
  'monito-pets': ['dual-category-visual-split', 'light'],
  'coldrose-perfume': ['fullbleed-cinema-center', 'dark'],
  'plantly-plants': ['focal-centered-layered', 'rich'],
  'delicious-bakery': ['fullbleed-cinema-center', 'dark'],
  'booksaw-books': ['swiss-editorial-magazine', 'light'],
  'glowy-skincare': ['monolith-minimal-pedestal', 'warm'],
  'skate-store': ['street-poster-brutalist', 'light'],
  'pedalhub-bikes': ['dual-category-visual-split', 'rich'],
  'wingtea-tea': ['focal-centered-layered', 'light'],
  'ceramic-pottery': ['bold-colorblock-editorial', 'dark'],
  'vaso-decor': ['swiss-editorial-magazine', 'warm'],
  'faucet-fixtures': ['dark-bento-tech-grid', 'dark'],
  'flower-delivery': ['focal-centered-layered', 'light'],
  'shoplite-store': ['dark-bento-tech-grid', 'dark'],
  'handmade-craft': ['bold-colorblock-editorial', 'rich'],
  'pet-world': ['dual-category-visual-split', 'warm'],
  'rose-beauty': ['focal-centered-layered', 'rich'],
  'burger-house': ['dual-category-visual-split', 'light'],
  'home-atelier': ['bold-colorblock-editorial', 'rich'],
  'shawarma-spot': ['fullbleed-cinema-center', 'dark'],
  'sushi-asian': ['focal-centered-layered', 'rich'],
  'oriental-sweets': ['fullbleed-cinema-center', 'dark'],
  'juice-smoothie': ['runway-3-panel-lookbook', 'warm'], // arch swap 2026-12-16: Monolith insertion shifted dist-3 adjacency
  'ecomus': ['interactive-look-checklist', 'light'], // arch swap 2026-12-18: Special-first pins shifted juice/ecomus adjacency
  'glowify': ['focal-centered-layered', 'rich'],
  'mariela': ['interactive-look-checklist', 'light'],
  'toystore': ['dual-category-visual-split', 'warm'],
  'store-starter': ['swiss-editorial-magazine', 'light'],
  'lens': ['runway-3-panel-lookbook', 'warm'],
  'sveltekit-commerce-vercel': ['dark-bento-tech-grid', 'dark'],
  'nuxt-commerce-vercel': ['monolith-minimal-pedestal', 'warm'],
  'blazity-ecommerce-vercel': ['swiss-editorial-magazine', 'light'],
  'catalyst-bigcommerce-vercel': ['monolith-minimal-pedestal', 'warm'],
  'wix-events-vercel': ['swiss-editorial-magazine', 'light'],
  'wamjewelry-ui8': ['monolith-minimal-pedestal', 'warm'],
  'kardone': ['fullbleed-cinema-center', 'dark'],
  'goemart': ['bold-colorblock-editorial', 'rich'],
  'magicmart': ['fullbleed-cinema-center', 'dark'],
  'detailed-car-care': ['street-poster-brutalist', 'light'],
  'focal-point': ['swiss-editorial-magazine', 'warm'],
  'movers-framer': ['street-poster-brutalist', 'rich'],
  'helexa': ['monolith-minimal-pedestal', 'warm'],
  'cluster-webflow': ['fullbleed-cinema-center', 'dark'],
  'woodland': ['swiss-editorial-magazine', 'light'],
  'massively': ['focal-centered-layered', 'rich'],
  'stellar': ['swiss-editorial-magazine', 'light'],
  'mosaic-lite': ['dual-category-visual-split', 'rich'],
  'felix-cruip': ['runway-3-panel-lookbook', 'light'],
  'argon-cruip': ['dark-bento-tech-grid', 'dark'],
  'podcast-cruip': ['focal-centered-layered', 'warm'],
  'pocket-tailwindplus': ['dual-category-visual-split', 'light'],
  'compass-tailwindplus': ['runway-3-panel-lookbook', 'warm'],
  'transmit-tailwindplus': ['dual-category-visual-split', 'rich'],
  'flexi-ui8': ['fullbleed-cinema-center', 'dark'],
  'swiper-fintech-ui8': ['dual-category-visual-split', 'rich'],
  'synctra-ui8': ['dark-bento-tech-grid', 'dark'],
  'darb-bikes': ['dual-category-visual-split', 'rich'],
};
