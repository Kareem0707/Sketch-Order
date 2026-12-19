// Sketch Order — Template blueprints for the Gemini brand-preview
// planner (Worker C, 2026-12-19).
//
// LAZY BY CONSTRUCTION: this module is imported only by
//   (a) the analyze-niche API handler (server bundle), and
//   (b) GlobalBrandPreviewModal, which is itself React.lazy() in
//       BrandPreviewTriggerBar — so blueprint data never rides the
//       entry / storefront / template-card bundles.
// Do NOT import it from context, merge, media engine or cards;
// those consume the *plan* the planner returns (optional fields),
// never the blueprints themselves.
//
// Contents:
//   - 10 Special templates, individually (locked layout/geometry:
//     the planner may only adapt copy inside these budgets).
//   - 16 standard families (archetypes) covering the flexible
//     catalogue; archetypeCopyVariants are generated per family.
//   - Shared planner plan types (variantDecision / mediaDirective /
//     customNiche / specialTemplatePlans / archetypeCopyVariants)
//     so modal + API + future context/merge fields agree on shape
//     without any of them owning the others' files.
//   - Pure variant auto-policy (apparel/footwear on, rest off).

export type BlueprintTone =
  | 'bold' | 'minimal' | 'luxury' | 'playful' | 'warm' | 'technical'
  | 'editorial' | 'street' | 'classic' | 'modest' | 'sporty' | 'cozy'
  | 'fresh' | 'dark' | 'premium' | 'friendly' | 'urgent' | 'artisanal'
  | 'scientific' | 'romantic' | 'youthful' | 'professional' | 'eco'
  | 'nostalgic';

export type BlueprintWidget =
  | 'announcement-bar' | 'hero-cta' | 'category-chips' | 'product-grid'
  | 'menu-list' | 'lookbook-panels' | 'bento-tiles' | 'ticker-marquee'
  | 'size-finder' | 'fit-check-cards' | 'spec-table' | 'notes-pyramid'
  | 'countdown-drop' | 'testimonial-strip' | 'faq-accordion'
  | 'whatsapp-cta' | 'price-anchor' | 'bundle-builder' | 'story-split'
  | 'search-bar' | 'quick-add' | 'sticky-cart-bar';

export type OverlayStyle =
  | 'dark-gradient' | 'light-scrim' | 'color-wash' | 'none-solid';

export interface HeroLineBudget {
  /** Words per hero line (locked display type — overflow breaks it). */
  minWords: number;
  maxWords: number;
  maxChars: number;
  lines: 1 | 2 | 3;
}

export interface TemplateBlueprint {
  id: string;
  kind: 'special' | 'family';
  /** English one-word name for specials; family slug label otherwise. */
  name: string;
  /** Native niche the design was art-directed for (adaptation hint). */
  nativeNiche: string;
  tone: BlueprintTone;
  hero: HeroLineBudget;
  subtitle: { maxWords: number; maxChars: number; required: boolean };
  announcement: { maxWords: number; maxChars: number } | null;
  card: {
    titleMaxWords: number;
    titleMaxChars: number;
    priceStyle: 'plain' | 'anchor-compare' | 'menu-dotted' | 'spec-mono';
    badgeMaxChars: number;
  };
  widgets: readonly BlueprintWidget[];
  overlay: {
    style: OverlayStyle;
    /** 0..1 scrim strength over hero media. */
    opacity: number;
    textOnImage: boolean;
  };
  media: {
    orientation: 'landscape' | 'portrait' | 'square' | 'mixed';
    subject: string;
    avoid: readonly string[];
  };
  /** Copy angles the planner rotates for this blueprint. */
  copyAngles: readonly string[];
}

// ---------------------------------------------------------------------------
// The 10 Special templates (ids match studioData tier:'special').
// Locked geometry/typography/motion: budgets below are hard caps the
// planner prompt + sanitizer enforce, so adapted copy can never blow
// the first fold on desktop or the thumb-zone mobile layout.
// ---------------------------------------------------------------------------

const NO_WOMEN = ['women', 'female models', 'revealing clothing'] as const;
const NO_BRANDS = ['visible brand logos', 'trademarked products'] as const;

export const SPECIAL_TEMPLATE_IDS = [
  'inferno', 'monolith', 'atelier', 'stride', 'nexus',
  'aether', 'chrono', 'void-raw', 'kutla-studio', 'noise-street',
] as const;
export type SpecialTemplateId = (typeof SPECIAL_TEMPLATE_IDS)[number];

export const SPECIAL_BLUEPRINTS: readonly TemplateBlueprint[] = [
  {
    id: 'inferno', kind: 'special', name: 'Inferno', nativeNiche: 'food',
    tone: 'dark',
    hero: { minWords: 1, maxWords: 3, maxChars: 28, lines: 2 },
    subtitle: { maxWords: 10, maxChars: 80, required: true },
    announcement: { maxWords: 6, maxChars: 48 },
    card: { titleMaxWords: 5, titleMaxChars: 42, priceStyle: 'menu-dotted', badgeMaxChars: 14 },
    widgets: ['ticker-marquee', 'menu-list', 'hero-cta', 'whatsapp-cta', 'price-anchor'],
    overlay: { style: 'dark-gradient', opacity: 0.72, textOnImage: true },
    media: { orientation: 'landscape', subject: 'dark moody close-up of the hero product, steam/smoke, dramatic side light', avoid: [...NO_WOMEN, ...NO_BRANDS, 'bright daylight', 'people eating'] },
    copyAngles: ['craft-obsession', 'fire-and-heat', 'signature-item', 'night-ritual'],
  },
  {
    id: 'monolith', kind: 'special', name: 'Monolith', nativeNiche: 'fashion',
    tone: 'street',
    hero: { minWords: 1, maxWords: 2, maxChars: 20, lines: 2 },
    subtitle: { maxWords: 8, maxChars: 64, required: true },
    announcement: { maxWords: 5, maxChars: 40 },
    card: { titleMaxWords: 4, titleMaxChars: 36, priceStyle: 'anchor-compare', badgeMaxChars: 12 },
    widgets: ['countdown-drop', 'product-grid', 'category-chips', 'sticky-cart-bar', 'quick-add'],
    overlay: { style: 'dark-gradient', opacity: 0.55, textOnImage: true },
    media: { orientation: 'portrait', subject: 'brutalist concrete backdrop, heavy garment flat-lay or male model in oversized fit', avoid: [...NO_WOMEN, ...NO_BRANDS, 'pastel colors', 'smiling lifestyle'] },
    copyAngles: ['limited-drop', 'heavy-fabric', 'no-restocks', 'concrete-attitude'],
  },
  {
    id: 'atelier', kind: 'special', name: 'Atelier', nativeNiche: 'fashion',
    tone: 'luxury',
    hero: { minWords: 2, maxWords: 4, maxChars: 36, lines: 2 },
    subtitle: { maxWords: 12, maxChars: 96, required: true },
    announcement: null,
    card: { titleMaxWords: 5, titleMaxChars: 44, priceStyle: 'plain', badgeMaxChars: 16 },
    widgets: ['story-split', 'lookbook-panels', 'product-grid', 'faq-accordion'],
    overlay: { style: 'light-scrim', opacity: 0.35, textOnImage: true },
    media: { orientation: 'portrait', subject: 'quiet museum-vault arches, modest long coats and knitwear on dress forms, soft window light', avoid: [...NO_WOMEN, ...NO_BRANDS, 'revealing dresses', 'busy backgrounds'] },
    copyAngles: ['quiet-luxury', 'architectural-cut', 'natural-fibres', 'timeless-piece'],
  },
  {
    id: 'stride', kind: 'special', name: 'Stride', nativeNiche: 'footwear',
    tone: 'sporty',
    hero: { minWords: 2, maxWords: 4, maxChars: 34, lines: 2 },
    subtitle: { maxWords: 10, maxChars: 80, required: true },
    announcement: { maxWords: 6, maxChars: 48 },
    card: { titleMaxWords: 5, titleMaxChars: 42, priceStyle: 'anchor-compare', badgeMaxChars: 14 },
    widgets: ['size-finder', 'product-grid', 'category-chips', 'quick-add', 'sticky-cart-bar'],
    overlay: { style: 'color-wash', opacity: 0.45, textOnImage: true },
    media: { orientation: 'landscape', subject: 'floating sneaker/product hero shot, motion energy, clean studio gradient', avoid: [...NO_WOMEN, ...NO_BRANDS, 'worn dirty shoes'] },
    copyAngles: ['comfort-tech', 'limited-colorway', 'daily-miles', 'size-confidence'],
  },
  {
    id: 'nexus', kind: 'special', name: 'Nexus', nativeNiche: 'electronics',
    tone: 'technical',
    hero: { minWords: 2, maxWords: 4, maxChars: 36, lines: 2 },
    subtitle: { maxWords: 12, maxChars: 96, required: true },
    announcement: { maxWords: 7, maxChars: 56 },
    card: { titleMaxWords: 6, titleMaxChars: 48, priceStyle: 'spec-mono', badgeMaxChars: 16 },
    widgets: ['bento-tiles', 'spec-table', 'search-bar', 'quick-add', 'product-grid'],
    overlay: { style: 'dark-gradient', opacity: 0.6, textOnImage: true },
    media: { orientation: 'landscape', subject: 'dark tech desk setup, glowing product detail, engineering precision', avoid: [...NO_WOMEN, ...NO_BRANDS, 'cluttered cables'] },
    copyAngles: ['spec-precision', 'warranty-trust', 'setup-upgrade', 'measured-performance'],
  },
  {
    id: 'aether', kind: 'special', name: 'Aether', nativeNiche: 'perfume',
    tone: 'premium',
    hero: { minWords: 2, maxWords: 4, maxChars: 34, lines: 2 },
    subtitle: { maxWords: 11, maxChars: 88, required: true },
    announcement: null,
    card: { titleMaxWords: 5, titleMaxChars: 42, priceStyle: 'plain', badgeMaxChars: 16 },
    widgets: ['notes-pyramid', 'story-split', 'product-grid', 'bundle-builder'],
    overlay: { style: 'light-scrim', opacity: 0.3, textOnImage: true },
    media: { orientation: 'portrait', subject: 'perfume bottle on stone with soft shadow, oud wood and amber props, airy negative space', avoid: [...NO_WOMEN, ...NO_BRANDS, 'spraying on skin'] },
    copyAngles: ['longevity', 'notes-pyramid', 'signature-presence', 'gift-ritual'],
  },
  {
    id: 'chrono', kind: 'special', name: 'Chrono', nativeNiche: 'watches',
    tone: 'classic',
    hero: { minWords: 2, maxWords: 4, maxChars: 36, lines: 2 },
    subtitle: { maxWords: 11, maxChars: 88, required: true },
    announcement: null,
    card: { titleMaxWords: 5, titleMaxChars: 44, priceStyle: 'plain', badgeMaxChars: 16 },
    widgets: ['story-split', 'spec-table', 'product-grid', 'faq-accordion', 'whatsapp-cta'],
    overlay: { style: 'dark-gradient', opacity: 0.5, textOnImage: true },
    media: { orientation: 'portrait', subject: 'watch/jewellery in a velvet vault tray, macro dial detail, warm spotlight', avoid: [...NO_WOMEN, ...NO_BRANDS, 'wrist selfies'] },
    copyAngles: ['heritage-craft', 'vault-luxury', 'measured-time', 'heirloom'],
  },
  {
    id: 'void-raw', kind: 'special', name: 'Void', nativeNiche: 'fashion',
    tone: 'bold',
    hero: { minWords: 1, maxWords: 3, maxChars: 24, lines: 2 },
    subtitle: { maxWords: 8, maxChars: 64, required: true },
    announcement: { maxWords: 5, maxChars: 40 },
    card: { titleMaxWords: 4, titleMaxChars: 36, priceStyle: 'anchor-compare', badgeMaxChars: 12 },
    widgets: ['ticker-marquee', 'product-grid', 'fit-check-cards', 'quick-add', 'sticky-cart-bar'],
    overlay: { style: 'dark-gradient', opacity: 0.65, textOnImage: true },
    media: { orientation: 'portrait', subject: 'black fabric lab, raw heavyweight garments on hangers, volt accent light', avoid: [...NO_WOMEN, ...NO_BRANDS, 'bright backgrounds'] },
    copyAngles: ['raw-fabric', 'void-attitude', 'heavyweight', 'anti-basic'],
  },
  {
    id: 'kutla-studio', kind: 'special', name: 'Kutla', nativeNiche: 'fashion',
    tone: 'bold',
    hero: { minWords: 1, maxWords: 3, maxChars: 26, lines: 2 },
    subtitle: { maxWords: 9, maxChars: 72, required: true },
    announcement: { maxWords: 6, maxChars: 48 },
    card: { titleMaxWords: 4, titleMaxChars: 38, priceStyle: 'anchor-compare', badgeMaxChars: 14 },
    widgets: ['size-finder', 'product-grid', 'category-chips', 'quick-add', 'sticky-cart-bar'],
    overlay: { style: 'none-solid', opacity: 0, textOnImage: false },
    media: { orientation: 'portrait', subject: 'massive boxy garments as sculptural blocks, studio grey, fabric-weight close-ups', avoid: [...NO_WOMEN, ...NO_BRANDS, 'thin flimsy fabric'] },
    copyAngles: ['fabric-weight', 'boxy-mass', 'size-confidence', 'raw-block'],
  },
  {
    id: 'noise-street', kind: 'special', name: 'Noise', nativeNiche: 'fashion',
    tone: 'youthful',
    hero: { minWords: 2, maxWords: 4, maxChars: 32, lines: 2 },
    subtitle: { maxWords: 9, maxChars: 72, required: true },
    announcement: { maxWords: 6, maxChars: 48 },
    card: { titleMaxWords: 4, titleMaxChars: 38, priceStyle: 'anchor-compare', badgeMaxChars: 14 },
    widgets: ['ticker-marquee', 'fit-check-cards', 'product-grid', 'quick-add', 'sticky-cart-bar'],
    overlay: { style: 'color-wash', opacity: 0.4, textOnImage: true },
    media: { orientation: 'portrait', subject: 'graphic streetwear zine collage energy, crimson accents, male model fit-check', avoid: [...NO_WOMEN, ...NO_BRANDS, 'corporate clean'] },
    copyAngles: ['graphic-noise', 'fit-check', 'street-zine', 'loud-drop'],
  },
];

// ---------------------------------------------------------------------------
// 16 standard families (flexible catalogue archetypes). The planner
// emits archetypeCopyVariants keyed by these ids so every standard
// template can pick copy that fits its structure, not just its niche.
// ---------------------------------------------------------------------------

export const STANDARD_FAMILY_IDS = [
  'fullbleed-cinema', 'split-hero', 'bento-grid', 'magazine-editorial',
  'menu-list', 'catalog-grid', 'lookbook-panels', 'poster-brutalist',
  'minimal-pedestal', 'colorblock-pop', 'tech-dark-grid', 'warm-boutique',
  'luxury-vault', 'playful-pop', 'swiss-type', 'dual-category-split',
] as const;
export type StandardFamilyId = (typeof STANDARD_FAMILY_IDS)[number];

const family = (
  id: StandardFamilyId,
  name: string,
  nativeNiche: string,
  tone: BlueprintTone,
  hero: HeroLineBudget,
  subtitleWords: number,
  widgets: readonly BlueprintWidget[],
  overlay: TemplateBlueprint['overlay'],
  subject: string,
  copyAngles: readonly string[],
  priceStyle: TemplateBlueprint['card']['priceStyle'] = 'anchor-compare',
): TemplateBlueprint => ({
  id, kind: 'family', name, nativeNiche, tone, hero,
  subtitle: { maxWords: subtitleWords, maxChars: subtitleWords * 8, required: true },
  announcement: { maxWords: 7, maxChars: 56 },
  card: { titleMaxWords: 6, titleMaxChars: 48, priceStyle, badgeMaxChars: 16 },
  widgets, overlay,
  media: { orientation: 'mixed', subject, avoid: [...NO_WOMEN, ...NO_BRANDS] },
  copyAngles,
});

export const STANDARD_FAMILY_BLUEPRINTS: readonly TemplateBlueprint[] = [
  family('fullbleed-cinema', 'Fullbleed Cinema', 'general', 'editorial',
    { minWords: 2, maxWords: 5, maxChars: 42, lines: 2 }, 12,
    ['hero-cta', 'product-grid', 'testimonial-strip'],
    { style: 'dark-gradient', opacity: 0.6, textOnImage: true },
    'cinematic wide hero shot of the product in its world',
    ['cinematic-world', 'hero-product', 'story-first']),
  family('split-hero', 'Split Hero', 'general', 'friendly',
    { minWords: 3, maxWords: 6, maxChars: 48, lines: 3 }, 14,
    ['hero-cta', 'category-chips', 'product-grid', 'whatsapp-cta'],
    { style: 'none-solid', opacity: 0, textOnImage: false },
    'clean product shot on solid brand-color background',
    ['clear-benefit', 'shop-fast', 'trust-first']),
  family('bento-grid', 'Bento Grid', 'electronics', 'technical',
    { minWords: 2, maxWords: 5, maxChars: 40, lines: 2 }, 11,
    ['bento-tiles', 'spec-table', 'product-grid', 'quick-add'],
    { style: 'dark-gradient', opacity: 0.45, textOnImage: true },
    'modular product tiles, detail macro shots',
    ['feature-tiles', 'spec-proof', 'modular-choice']),
  family('magazine-editorial', 'Magazine Editorial', 'fashion', 'editorial',
    { minWords: 3, maxWords: 6, maxChars: 50, lines: 3 }, 15,
    ['story-split', 'lookbook-panels', 'product-grid'],
    { style: 'light-scrim', opacity: 0.3, textOnImage: true },
    'editorial still-life, generous negative space',
    ['curated-edit', 'season-story', 'editor-picks']),
  family('menu-list', 'Menu List', 'food', 'warm',
    { minWords: 2, maxWords: 5, maxChars: 40, lines: 2 }, 12,
    ['menu-list', 'category-chips', 'whatsapp-cta', 'sticky-cart-bar'],
    { style: 'dark-gradient', opacity: 0.55, textOnImage: true },
    'overhead food/product spread, warm light',
    ['fresh-daily', 'signature-items', 'order-in-minutes'], 'menu-dotted'),
  family('catalog-grid', 'Catalog Grid', 'general', 'professional',
    { minWords: 3, maxWords: 6, maxChars: 48, lines: 2 }, 13,
    ['search-bar', 'category-chips', 'product-grid', 'quick-add'],
    { style: 'none-solid', opacity: 0, textOnImage: false },
    'consistent catalog product shots on neutral background',
    ['everything-in-one-place', 'easy-compare', 'clear-prices']),
  family('lookbook-panels', 'Lookbook Panels', 'fashion', 'minimal',
    { minWords: 2, maxWords: 4, maxChars: 36, lines: 2 }, 10,
    ['lookbook-panels', 'product-grid', 'story-split'],
    { style: 'light-scrim', opacity: 0.35, textOnImage: true },
    'three-panel garment/product lookbook, modest styling',
    ['look-of-the-season', 'styled-sets', 'quiet-confidence']),
  family('poster-brutalist', 'Poster Brutalist', 'fashion', 'street',
    { minWords: 1, maxWords: 3, maxChars: 26, lines: 2 }, 8,
    ['ticker-marquee', 'product-grid', 'countdown-drop', 'quick-add'],
    { style: 'color-wash', opacity: 0.5, textOnImage: true },
    'raw poster energy, harsh flash, concrete',
    ['loud-drop', 'no-basic', 'limited-run']),
  family('minimal-pedestal', 'Minimal Pedestal', 'perfume', 'minimal',
    { minWords: 2, maxWords: 4, maxChars: 36, lines: 2 }, 11,
    ['story-split', 'product-grid', 'faq-accordion'],
    { style: 'light-scrim', opacity: 0.25, textOnImage: true },
    'single product on pedestal, soft shadow, airy',
    ['one-perfect-thing', 'less-but-better', 'calm-luxury'], 'plain'),
  family('colorblock-pop', 'Colorblock Pop', 'kids', 'playful',
    { minWords: 2, maxWords: 5, maxChars: 42, lines: 2 }, 12,
    ['hero-cta', 'category-chips', 'product-grid', 'bundle-builder'],
    { style: 'color-wash', opacity: 0.35, textOnImage: true },
    'bold color blocks behind cheerful product shots',
    ['color-energy', 'fun-first', 'bundle-and-save']),
  family('tech-dark-grid', 'Tech Dark Grid', 'electronics', 'dark',
    { minWords: 2, maxWords: 5, maxChars: 42, lines: 2 }, 12,
    ['bento-tiles', 'spec-table', 'search-bar', 'product-grid'],
    { style: 'dark-gradient', opacity: 0.65, textOnImage: true },
    'dark grid backdrop, glowing product edges',
    ['next-gen', 'measured-specs', 'setup-goals'], 'spec-mono'),
  family('warm-boutique', 'Warm Boutique', 'handmade', 'cozy',
    { minWords: 3, maxWords: 6, maxChars: 48, lines: 3 }, 14,
    ['story-split', 'product-grid', 'testimonial-strip', 'whatsapp-cta'],
    { style: 'light-scrim', opacity: 0.3, textOnImage: true },
    'warm handmade workshop light, natural materials',
    ['made-by-hand', 'small-batches', 'gift-warmth'], 'plain'),
  family('luxury-vault', 'Luxury Vault', 'jewelry', 'luxury',
    { minWords: 2, maxWords: 4, maxChars: 36, lines: 2 }, 11,
    ['story-split', 'product-grid', 'faq-accordion', 'whatsapp-cta'],
    { style: 'dark-gradient', opacity: 0.55, textOnImage: true },
    'velvet and gold spotlight, macro detail',
    ['rare-and-kept', 'craft-heritage', 'private-viewing'], 'plain'),
  family('playful-pop', 'Playful Pop', 'kids', 'youthful',
    { minWords: 2, maxWords: 5, maxChars: 42, lines: 2 }, 12,
    ['hero-cta', 'bundle-builder', 'product-grid', 'testimonial-strip'],
    { style: 'color-wash', opacity: 0.3, textOnImage: true },
    'bright playful props around the product',
    ['joy-first', 'family-favourite', 'play-more']),
  family('swiss-type', 'Swiss Type', 'general', 'minimal',
    { minWords: 2, maxWords: 5, maxChars: 44, lines: 3 }, 12,
    ['search-bar', 'product-grid', 'spec-table'],
    { style: 'none-solid', opacity: 0, textOnImage: false },
    'grid-aligned product shots, lots of white space',
    ['type-and-truth', 'no-decoration', 'precise-choice'], 'spec-mono'),
  family('dual-category-split', 'Dual Category Split', 'general', 'bold',
    { minWords: 2, maxWords: 5, maxChars: 42, lines: 2 }, 12,
    ['category-chips', 'lookbook-panels', 'product-grid', 'quick-add'],
    { style: 'dark-gradient', opacity: 0.5, textOnImage: true },
    'two contrasting category worlds side by side',
    ['pick-your-side', 'two-worlds', 'both-and-more']),
];

export const ALL_BLUEPRINTS: readonly TemplateBlueprint[] = [
  ...SPECIAL_BLUEPRINTS,
  ...STANDARD_FAMILY_BLUEPRINTS,
];

export const BLUEPRINT_BY_ID: Readonly<Record<string, TemplateBlueprint>> =
  Object.fromEntries(ALL_BLUEPRINTS.map((b) => [b.id, b]));

export function blueprintForTemplate(
  templateId: string,
  familyId?: string | null,
): TemplateBlueprint | undefined {
  return (
    BLUEPRINT_BY_ID[templateId] ??
    (familyId ? BLUEPRINT_BY_ID[familyId] : undefined)
  );
}

/**
 * Token-compact blueprint digest for the Gemini prompt: one line per
 * blueprint with only what copy generation needs (budgets, tone,
 * widgets, overlay, angles). Full objects would burn the 9s budget.
 */
export function compactBlueprintsForPrompt(): string {
  return ALL_BLUEPRINTS.map((b) =>
    [
      b.id,
      b.kind === 'special' ? 'SPECIAL' : 'family',
      `tone=${b.tone}`,
      `hero<=${b.hero.maxWords}w/${b.hero.maxChars}c/${b.hero.lines}lines`,
      `sub<=${b.subtitle.maxWords}w/${b.subtitle.maxChars}c`,
      b.announcement ? `ann<=${b.announcement.maxWords}w` : 'ann=none',
      `cardTitle<=${b.card.titleMaxWords}w`,
      `widgets=${b.widgets.join('+')}`,
      `overlay=${b.overlay.style}@${b.overlay.opacity}`,
      `angles=${b.copyAngles.join('/')}`,
    ].join(' '),
  ).join('\n');
}

// ---------------------------------------------------------------------------
// Planner plan schema (shared contract — modal, API, and the future
// context/merge/media optional fields all speak this shape).
// ---------------------------------------------------------------------------

export interface VariantAxis {
  nameAr: string;
  values: string[];
}

export interface VariantDecision {
  enabled: boolean;
  /** auto = policy decided; manual-* = merchant toggle wins. */
  mode: 'auto' | 'manual-on' | 'manual-off';
  appliesTo: 'apparel' | 'footwear' | 'generic' | 'none';
  reasonAr: string;
  axes: VariantAxis[];
}

export interface ImageSearchQuery {
  purpose: 'hero' | 'product' | 'lifestyle' | 'texture' | 'category';
  /** English stock-search query (provider-friendly), policy-safe. */
  query: string;
  orientation: 'landscape' | 'portrait' | 'square' | 'any';
}

export interface MediaDirective {
  heroQuery: string;
  productQueries: string[];
  lifestyleQuery: string;
  orientation: 'landscape' | 'portrait' | 'mixed';
  /** Hard avoids for the media worker (policy + niche fit). */
  avoid: string[];
  peoplePolicy: 'no-women' | 'men-only' | 'no-people' | 'hands-only';
  queries: ImageSearchQuery[];
}

export interface CustomNiche {
  /** Merchant-specific Arabic label, e.g. «ملابس شبابي ستريت وير». */
  labelAr: string;
  labelEn: string;
  /** Short pill text for summary/UI chips (<= 32 chars). */
  pillAr: string;
  /** true when the brief is more specific than the base taxonomy. */
  isCustom: boolean;
  /** Closest taxonomy niche (media/copy bank anchor). */
  baseNiche: string;
  baseSubStyle: string;
  /** Brief won over the manually selected niche. */
  briefOverrodeSelection: boolean;
}

export interface SpecialTemplatePlan {
  templateId: SpecialTemplateId;
  heroTitle: string;
  subtitle: string;
  announcement: string;
  ctaAr: string;
  /** Widget copy keyed by blueprint widget id (short strings). */
  widgetCopy: Record<string, string>;
  overlay: OverlayStyle;
  mediaQuery: string;
}

export interface ArchetypeCopyVariant {
  familyId: StandardFamilyId;
  angle: string;
  heroTitle: string;
  subtitle: string;
  ctaAr: string;
  announcement: string;
}

export interface PlannerProduct {
  title: string;
  price: number;
  compareAtPrice?: number;
  category: string;
  description: string;
}

export interface BrandPreviewPlan {
  variantDecision: VariantDecision;
  mediaDirective: MediaDirective;
  customNiche: CustomNiche;
  /** Flat English queries (compat for media provider workers). */
  imageSearchQueries: string[];
  specialTemplatePlans: SpecialTemplatePlan[]; // exactly 10
  archetypeCopyVariants: ArchetypeCopyVariant[]; // 24..32
  categories: string[]; // exactly 4
  products: PlannerProduct[]; // 16..20
}

// ---------------------------------------------------------------------------
// Variant auto-policy: apparel (fashion / kids-fashion / sportswear /
// apparel keywords in the brief) and footwear get size (+colour)
// variants automatically; every other niche defaults OFF. The
// merchant's explicit toggle always wins over this policy.
// ---------------------------------------------------------------------------

const APPAREL_BRIEF_RE =
  /ملابس|هودي|تيشيرت|بنطلون|قميص|جاكيت|عباي|فساتين|فستان|كارجو|سويت ?شيرت|وايد ?ليج|أوفر ?سايز|اوفر ?سايز|ستريت ?وير|بدل|معطف|تريكو|جينز|شورت|hoodie|t-?shirt|streetwear|clothing|abaya|oversized/i;
const FOOTWEAR_BRIEF_RE =
  /سنيكرز|كوتشي|أحذية|احذية|حذاء|بوت|sneakers?|shoes|footwear/i;

export function apparelKindFor(input: {
  niche?: string | null;
  subStyle?: string | null;
  brief?: string | null;
}): 'apparel' | 'footwear' | 'none' {
  const brief = input.brief ?? '';
  if (
    input.niche === 'fashion' ||
    input.subStyle === 'kids_fashion' ||
    input.subStyle === 'sportswear' ||
    APPAREL_BRIEF_RE.test(brief)
  ) {
    return 'apparel';
  }
  if (input.niche === 'footwear' || FOOTWEAR_BRIEF_RE.test(brief)) {
    return 'footwear';
  }
  return 'none';
}

export function defaultVariantDecision(input: {
  niche?: string | null;
  subStyle?: string | null;
  brief?: string | null;
  /** Merchant explicit toggle; null/undefined = auto policy. */
  override?: boolean | null;
}): VariantDecision {
  const kind = apparelKindFor(input);
  if (input.override === false) {
    return {
      enabled: false, mode: 'manual-off',
      appliesTo: kind === 'none' ? 'none' : kind,
      reasonAr: 'أوقفتَ المقاسات والألوان يدويًا.',
      axes: [],
    };
  }
  if (input.override === true) {
    return {
      enabled: true, mode: 'manual-on',
      appliesTo: kind === 'none' ? 'generic' : kind,
      reasonAr: 'فعّلتَ المقاسات والألوان يدويًا.',
      axes: variantAxesFor(kind === 'none' ? 'generic' : kind),
    };
  }
  if (kind === 'apparel') {
    return {
      enabled: true, mode: 'auto', appliesTo: 'apparel',
      reasonAr: 'نشاط ملابس — المقاسات والألوان مفعّلة تلقائيًا.',
      axes: variantAxesFor('apparel'),
    };
  }
  if (kind === 'footwear') {
    return {
      enabled: true, mode: 'auto', appliesTo: 'footwear',
      reasonAr: 'نشاط أحذية — مقاسات EU مفعّلة تلقائيًا.',
      axes: variantAxesFor('footwear'),
    };
  }
  return {
    enabled: false, mode: 'auto', appliesTo: 'none',
    reasonAr: 'نشاطك مش ملابس — المقاسات والألوان متوقفة تلقائيًا، وتقدر تفعّلها يدويًا.',
    axes: [],
  };
}

export function variantAxesFor(
  kind: 'apparel' | 'footwear' | 'generic',
): VariantAxis[] {
  if (kind === 'apparel') {
    return [
      { nameAr: 'المقاس', values: ['S', 'M', 'L', 'XL', 'XXL'] },
      { nameAr: 'اللون', values: ['أسود', 'أبيض', 'بيج', 'زيتي'] },
    ];
  }
  if (kind === 'footwear') {
    return [
      { nameAr: 'المقاس', values: ['41', '42', '43', '44', '45'] },
      { nameAr: 'اللون', values: ['أسود', 'أبيض', 'رمادي'] },
    ];
  }
  return [
    { nameAr: 'الحجم', values: ['صغير', 'وسط', 'كبير'] },
    { nameAr: 'اللون', values: ['أسود', 'أبيض', 'بيج'] },
  ];
}
