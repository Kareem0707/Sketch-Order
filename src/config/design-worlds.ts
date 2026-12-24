// Design DNA Worlds (2026-12-14) — 8 named design worlds over the
// catalog (143 templates then; 144 since Inferno, 2026-12-15). This is a MAPPING + TOKENS layer, not a
// rewrite: every template keeps its own palette, products, layout preset
// (42 presets + 12 paradigms in studioData.ts) and signature component;
// its world names the design language those choices already speak and
// supplies the shared geometry/font tokens (radius / border / shadow /
// gap / display font) that index.css applies on the storefront root via
// the `dw-<world>` class (designWorldClassFor in studioData.ts), under
// the paradigm tokens — an explicitly chosen paradigm still wins.
//
// Assignment is deterministic and trait-based (designWorldForTraits):
//   1. explicit pins — the signature-paradigm templates and the top-8
//      showcase flagships, whose character is known first-hand;
//   2. trait rules over the meta the catalog already carries
//      (fontFamily / heroStyle / cardStyle / dark / category), in the
//      order written below. No hashing: the same traits always land in
//      the same world, and a future template classifies itself.
// Counts over the 143 catalog (verified 2026-12-14): spatial-glass 23,
// editorial-serif 21, soft-organic 21, artisan-market 18, dark-cinema 17,
// neo-brutalist-pop 16, swiss-grid 15, zen-minimal 12. Inferno
// (2026-12-15) joins dark-cinema: 18 of 144.
//
// Exposure: StudioTemplateMeta.designWorld (stamped on the exported
// STUDIO_TEMPLATES), CustomStoreConfig.designWorld (stamped by
// buildInitialStoreConfig, travels Studio -> order -> approval -> live
// store inside store_config like layoutPreset), the `dw-<world>` root
// class + data-design-world attribute in the Studio preview and the
// live store. Old configs without designWorld resolve from the template
// id, so existing stores gain their world with no migration.
//
// Contrast / bilingual safety: world tokens change GEOMETRY ONLY — no
// colours (hairlines derive from currentColor, so they stay visible on
// light and dark stores alike, and the colorMode palette is untouched).
// Display-font stacks pair each Latin display face with an Arabic face
// already loaded in index.html, and letter-spacing / uppercase apply
// only under dir="ltr" (index.css), never to joined Arabic script.

export type DesignWorldId =
  | 'editorial-serif'
  | 'neo-brutalist-pop'
  | 'soft-organic'
  | 'spatial-glass'
  | 'dark-cinema'
  | 'artisan-market'
  | 'swiss-grid'
  | 'zen-minimal';

export interface DesignWorld {
  id: DesignWorldId;
  /** English world name (display names stay English one-word rule-safe:
   *  this is a design-system label, never a template name). */
  nameEn: string;
  nameAr: string;
  /** One-line character of the world. */
  character: string;
  /** Display font stack (Latin face + loaded Arabic face). Applied to
   *  hero headings only, and only while the merchant has not picked
   *  their own font (config.fontFamily wins — see designWorldClassFor). */
  displayFont: string;
  /** Geometry tokens, mirrored to CSS vars by designWorldStyleVars. */
  tokens: {
    /** Hero + product-card corner radius. */
    radius: string;
    /** Category chip radius. */
    chipRadius: string;
    /** Product-card border (currentColor-derived = contrast-safe). */
    cardBorder: string;
    /** Product-card shadow. */
    cardShadow: string;
    /** Product-grid gap. */
    gap: string;
    /** Hero heading letter-spacing (LTR only, see header). */
    heroTracking: string;
    /** Hero heading text-transform (LTR only). */
    heroTransform: 'none' | 'uppercase';
  };
  /** Hero character, in the catalog's existing HeroStyle vocabulary. */
  heroStyles: readonly string[];
  /** Card character, in the catalog's existing CardStyle vocabulary. */
  cardStyles: readonly string[];
  /** Mid-section character (what sits between hero and products). */
  midSection: string;
  /** Existing Module 6 paradigm presets that speak this world. */
  paradigmPresets: readonly string[];
  /** Existing layout families (42 presets) that speak this world. */
  layoutFamilies: readonly string[];
}

export const DESIGN_WORLDS: Record<DesignWorldId, DesignWorld> = {
  'editorial-serif': {
    id: 'editorial-serif',
    nameEn: 'Editorial Serif',
    nameAr: 'تحريري كلاسيكي',
    character: 'Magazine luxury: serif display type, hairlines, generous air, story before catalogue.',
    displayFont: "'Playfair Display', 'Amiri', serif",
    tokens: {
      radius: '4px',
      chipRadius: '9999px',
      cardBorder: '1px solid color-mix(in srgb, currentColor 18%, transparent)',
      cardShadow: 'none',
      gap: '1.75rem',
      heroTracking: '0.04em',
      heroTransform: 'none',
    },
    heroStyles: ['full-bleed', 'overlay', 'centered'],
    cardStyles: ['editorial'],
    midSection: 'Lookbook / story strip with text-link categories; the collection narrative leads, products follow.',
    paradigmPresets: ['luxury-runway-lookbook', 'magazine-story-shop'],
    layoutFamilies: ['editorial', 'lookbook'],
  },
  'neo-brutalist-pop': {
    id: 'neo-brutalist-pop',
    nameEn: 'Neo Brutalist Pop',
    nameAr: 'بوب جريء',
    character: 'Drop culture: condensed shout type, thick ink borders, hard offset shadows, sticker energy. The Sketch flagship lives here.',
    displayFont: "'Anton', 'Changa', sans-serif",
    tokens: {
      radius: '12px',
      chipRadius: '9999px',
      cardBorder: '2.5px solid currentColor',
      cardShadow: '5px 5px 0 currentColor',
      gap: '1rem',
      heroTracking: '0.01em',
      heroTransform: 'uppercase',
    },
    heroStyles: ['giant', 'banner', 'split'],
    cardStyles: ['standard', 'minimal'],
    midSection: 'Ticker / countdown / bundle bar under the hero; urgency and offers are the mid-section.',
    paradigmPresets: ['neo-brutalist-pop', 'vault-drop-brutalist', 'hyper-conversion-pop'],
    layoutFamilies: ['market', 'gallery'],
  },
  'soft-organic': {
    id: 'soft-organic',
    nameEn: 'Soft Organic',
    nameAr: 'عضوي ناعم',
    character: 'Botanical calm: rounded asymmetric corners, pill chips, soft shadows, ritual and care language.',
    displayFont: "'Quicksand', 'Baloo Bhaijaan 2', 'Cairo', sans-serif",
    tokens: {
      radius: '32px 12px 32px 12px',
      chipRadius: '9999px',
      cardBorder: '1px solid color-mix(in srgb, currentColor 10%, transparent)',
      cardShadow: '0 18px 36px -20px rgba(46, 90, 50, 0.45)',
      gap: '1.25rem',
      heroTracking: '0',
      heroTransform: 'none',
    },
    heroStyles: ['centered', 'playful', 'split'],
    cardStyles: ['rounded'],
    midSection: 'Circle categories and benefit/ritual strip; guidance and routine before the grid.',
    paradigmPresets: ['botanical-organic-soft'],
    layoutFamilies: ['classic', 'menu'],
  },
  'spatial-glass': {
    id: 'spatial-glass',
    nameEn: 'Spatial Glass',
    nameAr: 'زجاجي فضائي',
    character: 'Product-tech glass: large radii, frosted surfaces, inset highlights, bento composition.',
    displayFont: "'Inter', 'Alexandria', sans-serif",
    tokens: {
      radius: '26px',
      chipRadius: '9999px',
      cardBorder: '1px solid color-mix(in srgb, currentColor 14%, transparent)',
      cardShadow: '0 26px 48px -24px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.6)',
      gap: '1.25rem',
      heroTracking: '-0.01em',
      heroTransform: 'none',
    },
    heroStyles: ['split', 'giant', 'banner'],
    cardStyles: ['minimal', 'rounded'],
    midSection: 'Bento feature tiles / gallery dock; specs and highlights as floating glass cards.',
    paradigmPresets: ['apple-bento-showcase', 'spatial-liquid-glass'],
    layoutFamilies: ['gallery', 'classic'],
  },
  'dark-cinema': {
    id: 'dark-cinema',
    nameEn: 'Dark Cinema',
    nameAr: 'سينمائي داكن',
    character: 'Night screening: dark stage, thin light borders, deep shadows, film/reels rhythm.',
    displayFont: "'Archivo', 'Cairo', sans-serif",
    tokens: {
      radius: '18px',
      chipRadius: '9999px',
      cardBorder: '1px solid color-mix(in srgb, currentColor 16%, transparent)',
      cardShadow: '0 30px 56px -24px rgba(0, 0, 0, 0.75)',
      gap: '1.5rem',
      heroTracking: '0.02em',
      heroTransform: 'none',
    },
    heroStyles: ['full-bleed', 'overlay'],
    cardStyles: ['minimal', 'standard'],
    midSection: 'Filmstrip / reels rail and chapter markers; motion imagery carries the middle.',
    paradigmPresets: ['dark-cinema-theatre'],
    layoutFamilies: ['lookbook', 'gallery'],
  },
  'artisan-market': {
    id: 'artisan-market',
    nameEn: 'Artisan Market',
    nameAr: 'سوق حرفي',
    character: 'Craft and home: warm asymmetric corners, dashed stitch borders, tiles and rows, maker story.',
    displayFont: "'Jost', 'El Messiri', 'Cairo', sans-serif",
    tokens: {
      radius: '14px 4px 14px 4px',
      chipRadius: '10px 3px 10px 3px',
      cardBorder: '1.5px dashed color-mix(in srgb, currentColor 32%, transparent)',
      cardShadow: '0 12px 26px -18px rgba(90, 60, 30, 0.45)',
      gap: '1rem',
      heroTracking: '0.01em',
      heroTransform: 'none',
    },
    heroStyles: ['split', 'banner'],
    cardStyles: ['standard', 'editorial'],
    midSection: 'Category tiles and craft/process rows; material, origin and care before price.',
    paradigmPresets: ['artisan-craft-market'],
    layoutFamilies: ['market', 'menu'],
  },
  'swiss-grid': {
    id: 'swiss-grid',
    nameEn: 'Swiss Grid',
    nameAr: 'شبكة سويسرية',
    character: 'Engineering order: square corners, ruled grid borders, no shadow, dense spec discipline.',
    displayFont: "'Archivo', 'IBM Plex Sans Arabic', sans-serif",
    tokens: {
      radius: '0px',
      chipRadius: '0px',
      cardBorder: '1px solid color-mix(in srgb, currentColor 32%, transparent)',
      cardShadow: 'none',
      gap: '0.5rem',
      heroTracking: '0.03em',
      heroTransform: 'uppercase',
    },
    heroStyles: ['banner', 'centered'],
    cardStyles: ['minimal'],
    midSection: 'Spec table / archive index rows; comparison and data are the mid-section.',
    paradigmPresets: ['swiss-editorial-grid'],
    layoutFamilies: ['classic', 'editorial'],
  },
  'zen-minimal': {
    id: 'zen-minimal',
    nameEn: 'Zen Minimal',
    nameAr: 'بساطة هادئة',
    character: 'Quiet basics: borderless cards, no shadow, the widest gaps, one calm centred message.',
    displayFont: "'Jost', 'Tajawal', sans-serif",
    tokens: {
      radius: '20px',
      chipRadius: '9999px',
      cardBorder: '1px solid transparent',
      cardShadow: 'none',
      gap: '2.25rem',
      heroTracking: '0.02em',
      heroTransform: 'none',
    },
    heroStyles: ['centered', 'banner'],
    cardStyles: ['minimal'],
    midSection: 'Almost nothing: text-link categories and whitespace; the product breathes alone.',
    paradigmPresets: ['minimal-zen-commerce'],
    layoutFamilies: ['classic', 'gallery'],
  },
};

export const DESIGN_WORLD_LIST: readonly DesignWorld[] = Object.values(DESIGN_WORLDS);

export const DESIGN_WORLD_IDS: readonly DesignWorldId[] = [
  'editorial-serif',
  'neo-brutalist-pop',
  'soft-organic',
  'spatial-glass',
  'dark-cinema',
  'artisan-market',
  'swiss-grid',
  'zen-minimal',
];

export function isDesignWorldId(value: unknown): value is DesignWorldId {
  // ID list (not `value in DESIGN_WORLDS`) so light importers
  // (storeLayoutLite on /store/:slug) tree-shake the world table.
  return (
    typeof value === 'string' &&
    (DESIGN_WORLD_IDS as readonly string[]).includes(value)
  );
}

/** The meta traits the classifier reads (StudioTemplateMeta satisfies it). */
export interface DesignWorldTraits {
  id: string;
  category: string;
  heroStyle: string;
  cardStyle: string;
  dark: boolean;
  fontFamily: string;
}

/**
 * Explicit world pins: signature-paradigm templates (their whole
 * storefront is a named component, so traits alone would misread them —
 * they all carry Cairo/standard/banner meta) and the top-8 showcase
 * flagships. 'maskan-furniture' is pinned ahead of its return: Maskan
 * was removed by the 2026-12-10 >70% dedup (keeper 3legant-furniture,
 * itself artisan-market by traits), so the pin is inert today and slots
 * in automatically if the template is ever restored.
 */
export const DESIGN_WORLD_PINS: Readonly<Record<string, DesignWorldId>> = {
  // Top-8 showcase flagships.
  'naseem-perfume': 'editorial-serif',
  inferno: 'dark-cinema', // flagship artisan pizza, pitch-black studio
  monolith: 'neo-brutalist-pop', // Special streetwear drop, chamfered slabs
  atelier: 'editorial-serif', // Special couture, Swiss museum editorial
  stride: 'neo-brutalist-pop', // Special sneakers, kinetic sliced stages
  nexus: 'swiss-grid', // Special electronics, obsidian blueprint
  aether: 'soft-organic', // Special perfume, liquid glass blobs
  chrono: 'dark-cinema', // Special watches/jewelry, velvet vault
  'void-raw': 'neo-brutalist-pop', // Special streetwear, acid fabric lab
  'kutla-studio': 'soft-organic', // Special streetwear, quiet sand studio
  'noise-street': 'neo-brutalist-pop', // Special streetwear, crimson zine
  'maskan-furniture': 'artisan-market',
  'codebase-dev': 'swiss-grid',
  kicks: 'neo-brutalist-pop',
  'nabta-plants': 'soft-organic',
  'sitra-modest': 'editorial-serif',
  'sketch-order': 'neo-brutalist-pop',
  volt: 'neo-brutalist-pop',
  // Signature paradigms (batch 14-16 components).
  athar: 'editorial-serif',
  diya: 'artisan-market',
  madar: 'spatial-glass',
  nawah: 'swiss-grid',
  port: 'dark-cinema',
  meter: 'spatial-glass',
  safo: 'soft-organic',
  rashfa: 'artisan-market',
  nada: 'soft-organic',
  hal: 'spatial-glass',
  naseej: 'editorial-serif',
  chroma: 'neo-brutalist-pop',
  ard: 'artisan-market',
  numo: 'soft-organic',
  voltlab: 'dark-cinema',
  mihwar: 'spatial-glass',
  nasaq: 'editorial-serif',
  kadr: 'dark-cinema',
  sabk: 'spatial-glass',
  fariq: 'neo-brutalist-pop',
  riwaq: 'editorial-serif',
  sarh: 'editorial-serif',
  // Known-character exceptions the trait rules would misread.
  'aura-store': 'spatial-glass', // giant hero, but premium tech glass
  'sanaa-handmade': 'artisan-market', // serif font, but handmade craft
  'handmade-craft': 'artisan-market',
  frame: 'dark-cinema', // OLED reels streetwear
  cero: 'dark-cinema', // dark chrome drop
  kaset: 'neo-brutalist-pop', // vintage graphic pop
  kode: 'neo-brutalist-pop', // lime brutalist drop
  teko: 'neo-brutalist-pop', // funnel pop
  'darb-bikes': 'dark-cinema', // strictly #144, dark trail stage
};

/**
 * The Design DNA World of a template, from its catalog traits.
 * Rule order is the definition — earlier rules win:
 * pins -> serif (home/food serif is craft, not magazine) -> drop type ->
 * rounded/playful softness -> dark stage -> editorial cards -> rounded
 * cards (tech rounded is glass bento) -> zen quiet -> home/food craft ->
 * tech glass -> street standard -> swiss grid default.
 */
export function designWorldForTraits(t: DesignWorldTraits): DesignWorldId {
  const pinned = DESIGN_WORLD_PINS[t.id];
  if (pinned) return pinned;
  const primaryFont = t.fontFamily.split(',')[0] ?? '';
  const serif = /Playfair|Cormorant|Amiri|Naskh/.test(primaryFont);
  if (serif) {
    return t.category === 'home' || t.category === 'food'
      ? 'artisan-market'
      : 'editorial-serif';
  }
  if (
    t.fontFamily.includes('Anton') ||
    (t.heroStyle === 'giant' && (t.category === 'fashion' || t.category === 'sports'))
  ) {
    return 'neo-brutalist-pop';
  }
  if (
    t.fontFamily.includes('Baloo') ||
    t.fontFamily.includes('Quicksand') ||
    t.heroStyle === 'playful'
  ) {
    return 'soft-organic';
  }
  if (t.dark) return 'dark-cinema';
  if (t.cardStyle === 'editorial') {
    return t.category === 'home' || t.category === 'food'
      ? 'artisan-market'
      : 'editorial-serif';
  }
  if (t.cardStyle === 'rounded') {
    const techGlass =
      t.category === 'electronics' ||
      (t.category === 'general' && /Inter|Poppins|Archivo/.test(t.fontFamily));
    return techGlass ? 'spatial-glass' : 'soft-organic';
  }
  if (
    t.fontFamily.includes('Jost') ||
    (t.cardStyle === 'minimal' && t.heroStyle === 'centered') ||
    (t.category === 'fashion' && t.cardStyle === 'minimal' && primaryFont.includes('Tajawal'))
  ) {
    return 'zen-minimal';
  }
  if (t.category === 'home' || t.category === 'food') return 'artisan-market';
  if (/Inter|Poppins/.test(t.fontFamily)) return 'spatial-glass';
  if ((t.category === 'fashion' || t.category === 'sports') && t.cardStyle === 'standard') {
    return 'neo-brutalist-pop';
  }
  return 'swiss-grid';
}

/** CSS custom properties for a world, set inline on the storefront root
 *  (single source: DESIGN_WORLDS tokens; index.css holds only the shared
 *  application rules). */
export function designWorldStyleVars(id: DesignWorldId): Record<string, string> {
  const w = DESIGN_WORLDS[id];
  return {
    '--dw-radius': w.tokens.radius,
    '--dw-chip-radius': w.tokens.chipRadius,
    '--dw-card-border': w.tokens.cardBorder,
    '--dw-card-shadow': w.tokens.cardShadow,
    '--dw-gap': w.tokens.gap,
    '--dw-display-font': w.displayFont,
    '--dw-hero-tracking': w.tokens.heroTracking,
    '--dw-hero-transform': w.tokens.heroTransform,
  };
}
