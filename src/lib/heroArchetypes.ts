// Hero archetypes (6+2 real first-fold architectures).
//
// Eight structurally distinct hero architectures (A cinema, B editorial
// 50/50 split, C bento grid, D lookbook trio, E organic archway split,
// F street-vault spotlight, G swiss arch grid, H hyper-mart) — real
// first-fold layouts, not overlay variants on one photo, shared by the
// template covers (desktop stage + mobile right phone) and the live
// storefront hero, so a card always previews the exact hero structure
// the bought store receives. Assignment is deterministic:
//
//   1. Flagship pins win by id prefix (inferno -> A cinema, naseem ->
//      B editorial split, codebase -> C bento, sitra -> D lookbook,
//      nabta -> E archway, kicks -> F street vault, sketch-order/sketch
//      -> G swiss). Prefix means the whole id or id + '-…', so
//      'naseem-perfume' matches 'naseem' but a hypothetical
//      'sketchbook' never matches the 'sketch' pin.
//   2. Everyone else gets a niche/category-preferred archetype.
//   3. Adjacency guarantee: the catalog map is computed ONCE in
//      STUDIO_TEMPLATES order (flagship-pinned order); whenever the
//      preferred archetype equals the previous template's, the next
//      archetype in the rotation is used instead. Two neighbouring
//      catalog entries therefore never share a hero structure.
//      (Verified by scripts/hero-adjacency-check.mjs.)
//
// Covers and the live store must read heroArchetypeForTemplate(id) —
// the catalog map — never a per-call hash, or the adjacency guarantee
// is lost. The hash fallback below exists only for ids outside the
// catalog (merchant stores whose template id is unknown/custom).
//
// Import direction: this module imports STUDIO_TEMPLATES /
// TEMPLATE_NICHES_MAP from components/studioData. studioData must
// NEVER import this module (it imports only lib/templateOverrides,
// which type-imports studioData) — that keeps the graph acyclic.
// FullBleedHeroSystem imports the HeroArchetypeId type only.
import { STUDIO_TEMPLATES, TEMPLATE_NICHES_MAP } from '../components/studioData';

export type HeroArchetypeId =
  | 'fullbleed-cinema-studio'
  | 'editorial-50-50-split'
  | 'apple-bento-grid'
  | 'minimal-lookbook-trio'
  | 'organic-archway-split'
  | 'street-vault-spotlight'
  | 'swiss-arch-grid'
  | 'hyper-mart-pro';

export const HERO_ARCHETYPES: { id: HeroArchetypeId; labelAr: string }[] = [
  { id: 'fullbleed-cinema-studio', labelAr: 'سينمائي كامل الشاشة' },
  { id: 'editorial-50-50-split', labelAr: 'انقسام تحريري 50/50' },
  { id: 'apple-bento-grid', labelAr: 'بينتو تقني' },
  { id: 'minimal-lookbook-trio', labelAr: 'لوك بوك ثلاثي' },
  { id: 'organic-archway-split', labelAr: 'قوس طبيعي' },
  { id: 'street-vault-spotlight', labelAr: 'ستريت وير' },
  { id: 'swiss-arch-grid', labelAr: 'شبكة سويسرية' },
  { id: 'hyper-mart-pro', labelAr: 'هايبر ماركت' },
];

/**
 * Legacy stored values (pre-architecture overlay variants) -> new
 * architecture. Stored configs/orders may still carry an old id inside
 * store_config.heroArchetype; every reader normalizes through
 * normalizeHeroArchetype so an old pick keeps its nearest structure
 * with no data migration.
 */
export const LEGACY_HERO_ARCHETYPE_MAP: Readonly<Record<string, HeroArchetypeId>> = {
  'cinema-center-studio': 'fullbleed-cinema-studio',
  'runway-bottom-editorial': 'editorial-50-50-split',
  'spatial-glass-corner': 'apple-bento-grid',
  'poster-masthead-top': 'minimal-lookbook-trio',
  'organic-framed-canvas': 'organic-archway-split',
  'kinetic-drop-spotlight': 'street-vault-spotlight',
  'duality-50-50-fullheight': 'editorial-50-50-split',
  'swiss-frame-overlay': 'swiss-arch-grid',
};

const ROTATION: readonly HeroArchetypeId[] = HERO_ARCHETYPES.map((a) => a.id);

export function isHeroArchetypeId(value: unknown): value is HeroArchetypeId {
  return typeof value === 'string' && (ROTATION as readonly string[]).includes(value);
}

/** New id as-is, legacy id mapped, anything else undefined. */
export function normalizeHeroArchetype(value: unknown): HeroArchetypeId | undefined {
  if (isHeroArchetypeId(value)) return value;
  return typeof value === 'string' ? LEGACY_HERO_ARCHETYPE_MAP[value] : undefined;
}

export function heroArchetypeLabelAr(id: HeroArchetypeId): string {
  return HERO_ARCHETYPES.find((a) => a.id === id)?.labelAr ?? id;
}

/** Flagship pins: id prefix (whole id or prefix + '-…') -> archetype. */
const FLAGSHIP_PREFIX_PINS: readonly { prefix: string; archetype: HeroArchetypeId }[] = [
  { prefix: 'inferno', archetype: 'fullbleed-cinema-studio' },
  { prefix: 'naseem', archetype: 'editorial-50-50-split' },
  { prefix: 'codebase', archetype: 'apple-bento-grid' },
  { prefix: 'sitra', archetype: 'minimal-lookbook-trio' },
  { prefix: 'nabta', archetype: 'organic-archway-split' },
  { prefix: 'kicks', archetype: 'street-vault-spotlight' },
  { prefix: 'sketch-order', archetype: 'swiss-arch-grid' },
  { prefix: 'sketch', archetype: 'swiss-arch-grid' },
];

/** The pinned archetype for a flagship id, or undefined. */
export function flagshipHeroArchetype(templateId: string): HeroArchetypeId | undefined {
  const id = templateId.trim().toLowerCase();
  for (const pin of FLAGSHIP_PREFIX_PINS) {
    if (id === pin.prefix || id.startsWith(`${pin.prefix}-`)) return pin.archetype;
  }
  return undefined;
}

/**
 * Niche/category-preferred archetype. Keys cover the CustomStoreConfig
 * niche union plus the catalog category values ('fashion' / 'general' /
 * 'electronics' / 'home' / 'food' / 'beauty' / 'sports' / 'kids').
 * 'general' is deliberately absent: it carries no structural signal,
 * so those templates fall through to the deterministic hash spread.
 */
const NICHE_PREFERRED: Readonly<
  Record<string, HeroArchetypeId | readonly HeroArchetypeId[]>
> = {
  // Food & drink: centred cinematic studio shot.
  food: 'fullbleed-cinema-studio',
  bakery: 'fullbleed-cinema-studio',
  coffee: 'fullbleed-cinema-studio',
  tea: 'fullbleed-cinema-studio',
  // Fragrance / beauty / jewellery: editorial 50/50 split led.
  perfume: 'editorial-50-50-split',
  beauty: ['editorial-50-50-split', 'minimal-lookbook-trio'],
  skincare: ['editorial-50-50-split', 'organic-archway-split'],
  jewelry: ['editorial-50-50-split', 'minimal-lookbook-trio'],
  watches: ['editorial-50-50-split', 'swiss-arch-grid'],
  // Apparel & print: minimal lookbook trio led, street/editorial spread
  // (fashion is the largest category — one structure for all of it
  // would swamp the catalog, so it hash-spreads over three apparel-
  // appropriate architectures; modest stays lookbook-only).
  fashion: [
    'minimal-lookbook-trio',
    'minimal-lookbook-trio',
    'street-vault-spotlight',
    'editorial-50-50-split',
  ],
  modest: 'minimal-lookbook-trio',
  denim: ['minimal-lookbook-trio', 'street-vault-spotlight'],
  books: ['minimal-lookbook-trio', 'swiss-arch-grid'],
  handmade: ['minimal-lookbook-trio', 'organic-archway-split'],
  luggage: ['minimal-lookbook-trio', 'street-vault-spotlight'],
  // Street / sport: street-vault spotlight.
  streetwear: 'street-vault-spotlight',
  sneakers: 'street-vault-spotlight',
  shoes: 'street-vault-spotlight',
  skate: 'street-vault-spotlight',
  sports: 'street-vault-spotlight',
  bikes: 'street-vault-spotlight',
  fitness: 'street-vault-spotlight',
  // Tech & digital: apple bento grid led, swiss grid spread.
  tech: ['apple-bento-grid', 'swiss-arch-grid'],
  electronics: ['apple-bento-grid', 'apple-bento-grid', 'swiss-arch-grid'],
  subscriptions: 'apple-bento-grid',
  digital: ['apple-bento-grid', 'swiss-arch-grid'],
  tools: ['apple-bento-grid', 'hyper-mart-pro'],
  automotive: ['apple-bento-grid', 'street-vault-spotlight'],
  // Living / natural: organic archway split (grocery -> hyper-mart).
  plants: 'organic-archway-split',
  flowers: ['organic-archway-split', 'editorial-50-50-split'],
  grocery: 'hyper-mart-pro',
  pets: ['organic-archway-split', 'hyper-mart-pro'],
  // Home & furniture: editorial 50/50 split led.
  furniture: 'editorial-50-50-split',
  decor: ['editorial-50-50-split', 'organic-archway-split'],
  home: ['editorial-50-50-split', 'hyper-mart-pro'],
  'home-kitchen': ['editorial-50-50-split', 'hyper-mart-pro'],
  fixtures: ['editorial-50-50-split', 'hyper-mart-pro'],
  // Kids & toys: swiss arch grid led.
  kids: 'swiss-arch-grid',
  toys: ['swiss-arch-grid', 'hyper-mart-pro'],
};

/** Stable hash (same style as storeLayoutHash in studioData). */
function heroHash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 37 + id.charCodeAt(i)) >>> 0;
  return h;
}

function nextInRotation(id: HeroArchetypeId): HeroArchetypeId {
  const idx = ROTATION.indexOf(id);
  return ROTATION[(idx + 1) % ROTATION.length];
}

/** Preferred archetype ignoring neighbours: pin > niche/category > hash. */
export function preferredHeroArchetype(
  templateId: string,
  niche?: string,
  category?: string,
): HeroArchetypeId {
  const pin = flagshipHeroArchetype(templateId);
  if (pin) return pin;
  const preferred =
    (niche ? NICHE_PREFERRED[niche] : undefined) ??
    (category ? NICHE_PREFERRED[category] : undefined);
  if (preferred) {
    // Array entries hash-spread within the niche (deterministic per id).
    return typeof preferred === 'string'
      ? preferred
      : preferred[heroHash(templateId) % preferred.length];
  }
  return ROTATION[heroHash(templateId) % ROTATION.length];
}

export interface HeroArchetypeAssignmentInput {
  id: string;
  niche?: string;
  category?: string;
}

/**
 * Ordered assignment with the adjacency guarantee: walk the given
 * order, take each template's preferred archetype, and when it equals
 * the previous pick take the next archetype in the rotation instead.
 * Flagship pins are absolute — if a pin would collide with the
 * previous (unpinned) pick, the previous pick is rotated forward
 * instead, so pins and adjacency both hold. (In the real catalog the
 * eight flagships sit first, all distinct, so that repair never fires;
 * it exists so the guarantee holds for any input order.)
 */
export function assignHeroArchetypes(
  templates: readonly HeroArchetypeAssignmentInput[],
): Map<string, HeroArchetypeId> {
  const assigned: HeroArchetypeId[] = [];
  const pinned: boolean[] = [];
  templates.forEach((template, index) => {
    const pin = flagshipHeroArchetype(template.id);
    let pick =
      pin ?? preferredHeroArchetype(template.id, template.niche, template.category);
    const previous = assigned[index - 1];
    if (previous !== undefined && pick === previous) {
      if (pin && !pinned[index - 1]) {
        // Keep the pin; rotate the previous unpinned pick away from
        // both its own predecessor and this pin.
        let repaired = nextInRotation(previous);
        while (repaired === pick || repaired === assigned[index - 2]) {
          repaired = nextInRotation(repaired);
        }
        assigned[index - 1] = repaired;
      } else if (!pin) {
        pick = nextInRotation(pick);
      }
      // pin === previous pin: two flagships pinned to the same
      // archetype back-to-back cannot both keep the pin and differ;
      // no such pair exists in the pin table, so this is unreachable
      // with the current pins.
    }
    assigned.push(pick);
    pinned.push(pin !== undefined);
  });
  return new Map(templates.map((template, index) => [template.id, assigned[index]] as const));
}

/** Catalog-order assignment (templates as { id, category } rows). */
export function heroArchetypeMapForCatalog(
  templates: readonly HeroArchetypeAssignmentInput[],
): Map<string, HeroArchetypeId> {
  return assignHeroArchetypes(templates);
}

/**
 * The one catalog map: computed once, in STUDIO_TEMPLATES order
 * (flagship-pinned), niche from TEMPLATE_NICHES_MAP with the catalog
 * category as fallback signal. Covers and live stores read this.
 */
const CATALOG_HERO_ARCHETYPES: ReadonlyMap<string, HeroArchetypeId> = assignHeroArchetypes(
  STUDIO_TEMPLATES.map((template) => ({
    id: template.id,
    niche: TEMPLATE_NICHES_MAP[template.id],
    category: template.category,
  })),
);

/**
 * The hero archetype for a template id. Catalog ids resolve through
 * the ordered catalog map (adjacency-safe); unknown ids fall back to
 * pin > niche-preferred > deterministic hash.
 */
export function heroArchetypeForTemplate(
  templateId: string,
  niche?: string,
): HeroArchetypeId {
  return (
    CATALOG_HERO_ARCHETYPES.get(templateId) ??
    preferredHeroArchetype(templateId, niche)
  );
}
