// Structural architectures (Module 5, 2026-12-19): the 153-template
// catalog classified into 16 structural architectures, each capped
// at 10 templates, each with a DISTINCT desktop structure and a
// DISTINCT mobile structure (never a stacked/stretched desktop).
//
// This is a classification layer over the real traits a template
// already carries — hero architecture (10, industry-architectures),
// layout family (6), heroStyle, cardStyle, design world, niche —
// not a second renderer. 10 architectures are hero-led, 6 are
// family-led; every template has a primary affinity to exactly one
// hero-led and one family-led architecture, plus secondary
// affinities from its other traits. Assignment is a deterministic
// greedy over the flagship-pinned catalog order:
//   - hard cap 10 per architecture (16 x 10 = 160 >= 153, so the
//     balanced result is nine 10s / seven 9s at best);
//   - hard no-repeat inside the previous 8 assignments, so the
//     pinned head (Specials + flagships, whose order is settled
//     and cannot be interleaved) already satisfies the gallery's
//     3x3-window rule before the ordering solver even runs;
//   - Special Templates and signature-paradigm templates are
//     pinned to the architecture their locked component actually
//     implements (see STRUCTURAL_PINS);
//   - otherwise highest trait affinity wins, penalised by how full
//     the architecture already is, which is what keeps every
//     architecture at 8-10 instead of letting the big families
//     (lookbook 35, editorial 28) overflow their bucket.
//
// The gallery ordering solver (utils/interleave-templates) consumes
// this classification to guarantee 0 same-architecture cards in any
// 3x3 grid window. Proof: scripts/structural-diversity.ts.

export type StructuralArchitectureId =
  | 'cinema-fullbleed'
  | 'focal-layered'
  | 'colorblock-split'
  | 'bento-grid'
  | 'monolith-pedestal'
  | 'swiss-magazine'
  | 'runway-triptych'
  | 'street-poster'
  | 'checklist-look'
  | 'dual-portal'
  | 'menu-board'
  | 'market-shelf'
  | 'gallery-masonry'
  | 'editorial-column'
  | 'lookbook-rail'
  | 'classic-storefront';

export interface StructuralArchitecture {
  id: StructuralArchitectureId;
  labelEn: string;
  /** Hard cap in the gallery classification. */
  cap: 10;
  /** Desktop structure signature (>=1024, layout branch). */
  desktop: string;
  /** Mobile structure signature (<768, isMobile/layout branch). */
  mobile: string;
  /** Primary affinity: hero architecture id (hero-led buckets). */
  heroArch?: string;
  /** Primary affinity: layout family (family-led buckets). */
  family?: string;
  heroStyles: readonly string[];
  cardStyles: readonly string[];
  designWorlds: readonly string[];
  niches: readonly string[];
}

export const STRUCTURAL_ARCHITECTURES: readonly StructuralArchitecture[] = [
  {
    id: 'cinema-fullbleed', labelEn: 'Cinema Fullbleed', cap: 10,
    desktop: 'full-viewport media, centred display type, bottom info bar',
    mobile: '100dvh media fold, thumb-zone CTA sheet, story rail',
    heroArch: 'fullbleed-cinema-center',
    heroStyles: ['full-bleed', 'overlay'], cardStyles: ['standard'],
    designWorlds: ['dark-cinema'], niches: ['food', 'coffee', 'sports'],
  },
  {
    id: 'focal-layered', labelEn: 'Focal Layered', cap: 10,
    desktop: 'layered focal product with orbiting chips and arch frame',
    mobile: 'stacked focal card, swipeable chip row, sticky buy bar',
    heroArch: 'focal-centered-layered',
    heroStyles: ['centered'], cardStyles: ['rounded'],
    designWorlds: ['soft-organic', 'spatial-glass'],
    niches: ['beauty', 'skincare', 'plants', 'flowers', 'modest'],
  },
  {
    id: 'colorblock-split', labelEn: 'Colorblock Split', cap: 10,
    desktop: '50/50 colour-block and media split, editorial type column',
    mobile: 'colour header band over media card, bottom-sheet cart',
    heroArch: 'bold-colorblock-editorial',
    heroStyles: ['split'], cardStyles: ['standard'],
    designWorlds: ['neo-brutalist-pop', 'artisan-market'],
    niches: ['perfume', 'furniture', 'handmade', 'decor'],
  },
  {
    id: 'bento-grid', labelEn: 'Bento Grid', cap: 10,
    desktop: 'multi-cell bento hero grid with spec cells',
    mobile: 'two-column bento stack, bottom navigation dock',
    heroArch: 'dark-bento-tech-grid',
    heroStyles: ['banner', 'centered'], cardStyles: ['minimal'],
    designWorlds: ['spatial-glass', 'swiss-grid'],
    niches: ['tech', 'electronics', 'subscriptions', 'home-kitchen'],
  },
  {
    id: 'monolith-pedestal', labelEn: 'Monolith Pedestal', cap: 10,
    desktop: 'single pedestal product, side index rail, vast negative space',
    mobile: 'single pedestal fold, sticky buy bar, index drawer',
    heroArch: 'monolith-minimal-pedestal',
    heroStyles: ['centered', 'giant'], cardStyles: ['minimal'],
    designWorlds: ['zen-minimal', 'dark-cinema'],
    niches: ['watches', 'perfume', 'fixtures', 'luggage'],
  },
  {
    id: 'swiss-magazine', labelEn: 'Swiss Magazine', cap: 10,
    desktop: 'magazine columns, hairline rules, numbered index',
    mobile: 'single-column broadsheet, index drawer, thumb pager',
    heroArch: 'swiss-editorial-magazine',
    heroStyles: ['banner', 'split'], cardStyles: ['editorial', 'minimal'],
    designWorlds: ['swiss-grid', 'editorial-serif'],
    niches: ['books', 'subscriptions', 'coffee'],
  },
  {
    id: 'runway-triptych', labelEn: 'Runway Triptych', cap: 10,
    desktop: 'three-panel lookbook runway with centre spotlight',
    mobile: 'horizontal snap panels, one look per screen',
    heroArch: 'runway-3-panel-lookbook',
    heroStyles: ['split', 'full-bleed'], cardStyles: ['editorial'],
    designWorlds: ['editorial-serif'], niches: ['fashion', 'modest'],
  },
  {
    id: 'street-poster', labelEn: 'Street Poster', cap: 10,
    desktop: 'poster masthead, sticker CTAs, brutalist drop grid',
    mobile: 'poster stack, drop countdown bar, thumb dock',
    heroArch: 'street-poster-brutalist',
    heroStyles: ['giant', 'playful', 'overlay'], cardStyles: ['standard'],
    designWorlds: ['neo-brutalist-pop'],
    niches: ['streetwear', 'sneakers', 'skate', 'denim', 'shoes'],
  },
  {
    id: 'checklist-look', labelEn: 'Checklist Look', cap: 10,
    desktop: 'shop-the-look image with checklist side panel',
    mobile: 'look image with checklist bottom sheet, add-all bar',
    heroArch: 'interactive-look-checklist',
    heroStyles: ['split', 'banner'], cardStyles: ['rounded', 'standard'],
    designWorlds: ['soft-organic'], niches: ['fashion', 'streetwear'],
  },
  {
    id: 'dual-portal', labelEn: 'Dual Portal', cap: 10,
    desktop: 'two category portals split by a centre spine',
    mobile: 'stacked portal cards with category tab bar',
    heroArch: 'dual-category-visual-split',
    heroStyles: ['split', 'playful'], cardStyles: ['rounded'],
    designWorlds: ['artisan-market', 'soft-organic'],
    niches: ['kids', 'pets', 'grocery', 'bikes'],
  },
  {
    id: 'menu-board', labelEn: 'Menu Board', cap: 10,
    desktop: 'menu columns with a persistent order rail',
    mobile: 'menu list with category chips and cart bar',
    family: 'menu',
    heroStyles: ['banner', 'centered'], cardStyles: ['standard', 'rounded'],
    designWorlds: ['artisan-market', 'dark-cinema'],
    niches: ['food', 'bakery', 'coffee', 'tea'],
  },
  {
    id: 'market-shelf', labelEn: 'Market Shelf', cap: 10,
    desktop: 'dense shelf grid with filter rail and price badges',
    mobile: 'two-column shelf, filter chips, floating cart',
    family: 'market',
    heroStyles: ['banner'], cardStyles: ['standard'],
    designWorlds: ['artisan-market', 'swiss-grid'],
    niches: ['grocery', 'electronics', 'shoes', 'fitness'],
  },
  {
    id: 'gallery-masonry', labelEn: 'Gallery Masonry', cap: 10,
    desktop: 'masonry gallery with dock navigation',
    mobile: 'staggered two-column gallery, gallery dock',
    family: 'gallery',
    heroStyles: ['full-bleed', 'overlay'], cardStyles: ['minimal', 'editorial'],
    designWorlds: ['spatial-glass', 'zen-minimal'],
    niches: ['decor', 'furniture', 'beauty', 'perfume'],
  },
  {
    id: 'editorial-column', labelEn: 'Editorial Column', cap: 10,
    desktop: 'editorial article flow with pull quotes and chapters',
    mobile: 'editorial scroll, chapter chips, reading progress',
    family: 'editorial',
    heroStyles: ['split', 'banner'], cardStyles: ['editorial'],
    designWorlds: ['editorial-serif', 'swiss-grid'],
    niches: ['books', 'handmade', 'fashion'],
  },
  {
    id: 'lookbook-rail', labelEn: 'Lookbook Rail', cap: 10,
    desktop: 'horizontal lookbook rail with filmstrip index',
    mobile: 'vertical snap lookbook, one look per fold',
    family: 'lookbook',
    heroStyles: ['full-bleed', 'centered'], cardStyles: ['editorial', 'minimal'],
    designWorlds: ['editorial-serif', 'dark-cinema'],
    niches: ['fashion', 'streetwear', 'sneakers'],
  },
  {
    id: 'classic-storefront', labelEn: 'Classic Storefront', cap: 10,
    desktop: 'classic header, hero band and product grid',
    mobile: 'classic stacked storefront with bottom navigation',
    family: 'classic',
    heroStyles: ['banner', 'split'], cardStyles: ['standard', 'rounded'],
    designWorlds: ['soft-organic', 'artisan-market'],
    niches: ['general', 'kids', 'pets', 'home-kitchen'],
  },
];

export const STRUCTURAL_ARCHITECTURE_IDS: readonly StructuralArchitectureId[] =
  STRUCTURAL_ARCHITECTURES.map((a) => a.id);

export const STRUCTURAL_ARCHITECTURE_BY_ID: Readonly<
  Record<StructuralArchitectureId, StructuralArchitecture>
> = Object.fromEntries(
  STRUCTURAL_ARCHITECTURES.map((a) => [a.id, a]),
) as Record<StructuralArchitectureId, StructuralArchitecture>;

/**
 * Signature pins: templates whose whole storefront is a locked
 * Special / paradigm component classify as the architecture that
 * component actually implements, whatever their meta traits say.
 * The 10 Specials are pairwise distinct, which is what lets the
 * settled Special-first gallery head satisfy the 3x3 rule.
 */
export const STRUCTURAL_PINS: Readonly<Record<string, StructuralArchitectureId>> = {
  // Special Templates (locked components).
  inferno: 'cinema-fullbleed', // InfernoPizza dark cinema studio
  monolith: 'street-poster', // MonolithDrop brutalist drop
  atelier: 'runway-triptych', // AtelierCouture arch-portal couture
  stride: 'focal-layered', // StrideKinetic focal kinetic hero
  nexus: 'bento-grid', // NexusBlueprint spec bento
  aether: 'gallery-masonry', // AetherGlass levitating glass gallery
  chrono: 'monolith-pedestal', // ChronoVault vault pedestal
  'void-raw': 'checklist-look', // VoidRaw outfit builder (shop-the-look)
  'kutla-studio': 'editorial-column', // KutlaStudio artifact index
  'noise-street': 'swiss-magazine', // NoiseStreet zine collage issue
  // Signature paradigms (templateFeatures paradigm flags).
  mihwar: 'bento-grid',
  nasaq: 'swiss-magazine',
  kadr: 'gallery-masonry',
  sabk: 'editorial-column',
  fariq: 'dual-portal',
  riwaq: 'lookbook-rail',
  sarh: 'monolith-pedestal',
  athar: 'checklist-look',
  diya: 'dual-portal',
  madar: 'gallery-masonry',
  nawah: 'editorial-column',
  port: 'bento-grid',
  meter: 'swiss-magazine',
  safo: 'gallery-masonry',
  rashfa: 'dual-portal',
  nada: 'focal-layered',
};

/** Traits the classifier reads — the gallery-index shape. */
export interface StructuralTraits {
  id: string;
  /** Hero architecture id (industry-architectures). */
  arch: string;
  /** Layout family: classic|editorial|gallery|market|menu|lookbook. */
  family: string;
  heroStyle: string;
  cardStyle: string;
  designWorld: string | null;
  niche: string | null;
}

/**
 * Trait affinity of a template for one architecture. 50 = primary
 * (its hero architecture or its layout family); secondary traits
 * add 6-12 each. Exported so the audit script can report how many
 * assignments are primary vs secondary spill.
 */
export function structuralAffinity(
  traits: StructuralTraits,
  architecture: StructuralArchitecture,
): number {
  let score = 0;
  if (architecture.heroArch && traits.arch === architecture.heroArch) score += 50;
  if (architecture.family && traits.family === architecture.family) score += 50;
  if (architecture.heroStyles.includes(traits.heroStyle)) score += 12;
  if (architecture.cardStyles.includes(traits.cardStyle)) score += 6;
  if (traits.designWorld && architecture.designWorlds.includes(traits.designWorld)) score += 8;
  if (traits.niche && architecture.niches.includes(traits.niche)) score += 10;
  return score;
}

/**
 * Classify templates into the 16 structural architectures.
 * Input order matters: pass the flagship-pinned catalog order
 * (GALLERY_INDEX / STUDIO_TEMPLATES order) so the pinned head is
 * classified first under the no-repeat-in-8 rule. Deterministic,
 * total (any subset, including admin-hidden views), cap 10 each
 * whenever the input fits 16 x 10.
 */
export function classifyStructuralArchitectures(
  templates: readonly StructuralTraits[],
): Map<string, StructuralArchitectureId> {
  const counts = new Map<StructuralArchitectureId, number>(
    STRUCTURAL_ARCHITECTURE_IDS.map((id) => [id, 0]),
  );
  const assigned: StructuralArchitectureId[] = [];
  const out = new Map<string, StructuralArchitectureId>();
  for (const traits of templates) {
    const pin = STRUCTURAL_PINS[traits.id];
    let pick: StructuralArchitectureId | undefined;
    if (pin && (counts.get(pin) ?? 0) < STRUCTURAL_ARCHITECTURE_BY_ID[pin].cap) {
      pick = pin;
    } else {
      const recent = new Set(assigned.slice(-8));
      let bestScore = -Infinity;
      for (const architecture of STRUCTURAL_ARCHITECTURES) {
        const used = counts.get(architecture.id) ?? 0;
        if (used >= architecture.cap) continue;
        if (recent.has(architecture.id)) continue;
        // Fill penalty 9: a primary affinity (50) still beats a
        // secondary one until its bucket is ~5 fuller, which is
        // what balances 153 into 8-10 per architecture.
        const score = structuralAffinity(traits, architecture) - used * 9;
        if (score > bestScore) {
          bestScore = score;
          pick = architecture.id;
        }
      }
      // Defensive fallback (input larger than 16 x cap, or a tiny
      // subset where every bucket is in the recent window): least
      // full bucket, ignoring the window. Never reached at 153.
      if (!pick) {
        pick = STRUCTURAL_ARCHITECTURE_IDS.reduce((a, b) =>
          (counts.get(a) ?? 0) <= (counts.get(b) ?? 0) ? a : b,
        );
      }
    }
    out.set(traits.id, pick);
    assigned.push(pick);
    counts.set(pick, (counts.get(pick) ?? 0) + 1);
  }
  return out;
}

/** Photo source of a cover/hero image: its host bucket. */
export function photoSourceFor(imageUrl: string): string {
  if (imageUrl.includes('images.pexels.com')) return 'pexels';
  if (imageUrl.includes('images.unsplash.com')) return 'unsplash';
  const match = /^https?:\/\/([^/]+)/.exec(imageUrl);
  return match ? match[1] : 'local';
}
