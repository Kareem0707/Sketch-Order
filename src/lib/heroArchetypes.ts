// Hero archetypes (full-bleed hero system, Part A).
//
// Eight structurally distinct full-bleed hero layouts shared by the
// template covers (desktop stage + mobile right phone) and the live
// storefront hero, so a card always previews the exact hero structure
// the bought store receives. Assignment is deterministic:
//
//   1. Flagship pins win by id prefix (inferno -> cinema, naseem ->
//      runway, codebase -> spatial, sitra -> poster, nabta -> organic,
//      kicks -> kinetic, sketch-order/sketch -> swiss, exact 'volt' ->
//      duality). Prefix means the whole id or id + '-…', so
//      'naseem-perfume' matches 'naseem' but 'volt-sport' / 'voltlab'
//      never match the exact-only 'volt' pin.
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
  | 'cinema-center-studio'
  | 'runway-bottom-editorial'
  | 'poster-masthead-top'
  | 'kinetic-drop-spotlight'
  | 'spatial-glass-corner'
  | 'organic-framed-canvas'
  | 'duality-50-50-fullheight'
  | 'swiss-frame-overlay';

export const HERO_ARCHETYPES: { id: HeroArchetypeId; labelAr: string }[] = [
  { id: 'cinema-center-studio', labelAr: 'سينمائي بالمنتصف' },
  { id: 'runway-bottom-editorial', labelAr: 'تحريري بالأسفل' },
  { id: 'poster-masthead-top', labelAr: 'بوستر مجلة علوي' },
  { id: 'kinetic-drop-spotlight', labelAr: 'ستريت وير جريء' },
  { id: 'spatial-glass-corner', labelAr: 'بطاقة زجاجية' },
  { id: 'organic-framed-canvas', labelAr: 'طبيعي بملء الشاشة' },
  { id: 'duality-50-50-fullheight', labelAr: 'انقسام 50/50' },
  { id: 'swiss-frame-overlay', labelAr: 'إطار سويسري' },
];

const ROTATION: readonly HeroArchetypeId[] = HERO_ARCHETYPES.map((a) => a.id);

export function isHeroArchetypeId(value: unknown): value is HeroArchetypeId {
  return typeof value === 'string' && (ROTATION as readonly string[]).includes(value);
}

export function heroArchetypeLabelAr(id: HeroArchetypeId): string {
  return HERO_ARCHETYPES.find((a) => a.id === id)?.labelAr ?? id;
}

/** Flagship pins: id prefix (whole id or prefix + '-…') -> archetype. */
const FLAGSHIP_PREFIX_PINS: readonly { prefix: string; archetype: HeroArchetypeId }[] = [
  { prefix: 'inferno', archetype: 'cinema-center-studio' },
  { prefix: 'naseem', archetype: 'runway-bottom-editorial' },
  { prefix: 'codebase', archetype: 'spatial-glass-corner' },
  { prefix: 'sitra', archetype: 'poster-masthead-top' },
  { prefix: 'nabta', archetype: 'organic-framed-canvas' },
  { prefix: 'kicks', archetype: 'kinetic-drop-spotlight' },
  { prefix: 'sketch-order', archetype: 'swiss-frame-overlay' },
  { prefix: 'sketch', archetype: 'swiss-frame-overlay' },
];

/** The pinned archetype for a flagship id, or undefined. 'volt' is exact-only. */
export function flagshipHeroArchetype(templateId: string): HeroArchetypeId | undefined {
  const id = templateId.trim().toLowerCase();
  if (id === 'volt') return 'duality-50-50-fullheight';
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
const NICHE_PREFERRED: Readonly<Record<string, HeroArchetypeId>> = {
  // Food & drink: centred cinematic studio shot.
  food: 'cinema-center-studio',
  bakery: 'cinema-center-studio',
  coffee: 'cinema-center-studio',
  tea: 'cinema-center-studio',
  // Fragrance / beauty / jewellery: bottom-anchored editorial serif.
  perfume: 'runway-bottom-editorial',
  beauty: 'runway-bottom-editorial',
  skincare: 'runway-bottom-editorial',
  jewelry: 'runway-bottom-editorial',
  watches: 'runway-bottom-editorial',
  // Apparel & print: magazine masthead poster.
  fashion: 'poster-masthead-top',
  modest: 'poster-masthead-top',
  denim: 'poster-masthead-top',
  books: 'poster-masthead-top',
  handmade: 'poster-masthead-top',
  luggage: 'poster-masthead-top',
  // Street / sport: kinetic drop spotlight.
  streetwear: 'kinetic-drop-spotlight',
  sneakers: 'kinetic-drop-spotlight',
  shoes: 'kinetic-drop-spotlight',
  skate: 'kinetic-drop-spotlight',
  sports: 'kinetic-drop-spotlight',
  bikes: 'kinetic-drop-spotlight',
  fitness: 'kinetic-drop-spotlight',
  // Tech & digital: spatial glass spec card.
  tech: 'spatial-glass-corner',
  electronics: 'spatial-glass-corner',
  subscriptions: 'spatial-glass-corner',
  digital: 'spatial-glass-corner',
  tools: 'spatial-glass-corner',
  automotive: 'spatial-glass-corner',
  // Living / natural: organic full-frame canvas.
  plants: 'organic-framed-canvas',
  flowers: 'organic-framed-canvas',
  grocery: 'organic-framed-canvas',
  pets: 'organic-framed-canvas',
  // Home & furniture: 50/50 duality split.
  furniture: 'duality-50-50-fullheight',
  decor: 'duality-50-50-fullheight',
  home: 'duality-50-50-fullheight',
  'home-kitchen': 'duality-50-50-fullheight',
  fixtures: 'duality-50-50-fullheight',
  // Kids & toys: swiss hairline frame.
  kids: 'swiss-frame-overlay',
  toys: 'swiss-frame-overlay',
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
  return (
    flagshipHeroArchetype(templateId) ??
    (niche ? NICHE_PREFERRED[niche] : undefined) ??
    (category ? NICHE_PREFERRED[category] : undefined) ??
    ROTATION[heroHash(templateId) % ROTATION.length]
  );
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
