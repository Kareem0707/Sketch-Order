// STEP 4: tiny hero vocabulary for the live store — ids, legacy
// map, display fonts, normalizers. The solved assignment tables
// stay in config/industry-architectures.ts (platform/generator);
// a store's variant+polarity+font are baked into templateLite.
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
export type HeroArchetypeId = IndustryArchitectureId;

export const INDUSTRY_ARCHITECTURE_IDS: readonly IndustryArchitectureId[] = [
  'fullbleed-cinema-center',
  'focal-centered-layered',
  'bold-colorblock-editorial',
  'dark-bento-tech-grid',
  'monolith-minimal-pedestal',
  'swiss-editorial-magazine',
  'runway-3-panel-lookbook',
  'street-poster-brutalist',
  'interactive-look-checklist',
  'dual-category-visual-split',
];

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

export function isHeroArchetypeId(value: unknown): value is HeroArchetypeId {
  return (
    typeof value === 'string' &&
    (INDUSTRY_ARCHITECTURE_IDS as readonly string[]).includes(value)
  );
}

export function normalizeHeroArchetype(
  value: unknown,
): HeroArchetypeId | undefined {
  if (isHeroArchetypeId(value)) return value;
  return typeof value === 'string' ? LEGACY_ARCHITECTURE_MAP[value] : undefined;
}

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

export function normalizeDisplayFont(value: unknown): DisplayFont | undefined {
  return typeof value === 'string' &&
    (DISPLAY_FONTS as readonly string[]).includes(value)
    ? (value as DisplayFont)
    : undefined;
}

export function displayFontStack(font: DisplayFont): string {
  return `'${font}', 'Tajawal', 'Cairo', sans-serif`;
}

export const DEFAULT_HERO_POLARITY: Record<HeroArchetypeId, HeroPolarity> = {
  'fullbleed-cinema-center': 'dark',
  'focal-centered-layered': 'warm',
  'bold-colorblock-editorial': 'rich',
  'dark-bento-tech-grid': 'dark',
  'monolith-minimal-pedestal': 'dark',
  'swiss-editorial-magazine': 'warm',
  'runway-3-panel-lookbook': 'warm',
  'street-poster-brutalist': 'dark',
  'interactive-look-checklist': 'light',
  'dual-category-visual-split': 'warm',
};
