// Hero architectures (M4: 12 industry architectures).
//
// Twelve structurally distinct first folds (see
// src/config/industry-architectures.ts for the table, pins and niche
// candidate lists), each with a dedicated mobile tree and a dedicated
// desktop tree in FullBleedHeroSystem, shared by the template covers
// and the live storefront hero so a card always previews the exact
// hero structure the bought store receives. Assignment is
// deterministic and computed ONCE in STUDIO_TEMPLATES catalog order:
//
//   1. Pins win (exact catalog ids + flagship prefixes for unknown ids).
//   2. Everyone else takes a niche-plausible architecture: a weighted
//      candidate list per niche/category, hash-spread per template id
//      (id-keyword overrides fix templates whose niche signal is wrong).
//   3. Adjacency guarantee: no two templates at catalog distance 1 OR
//      distance 3 share an architecture. Repair rotates to the next
//      niche-plausible alternative; pin lookahead (forbidding the pin
//      values at i+1 / i+3 while choosing i) keeps pins absolute
//      without backtracking. luxury-50-50-fragrance is only ever
//      assigned to perfume/furniture templates.
//   (Verified by scripts/hero-adjacency-check.mjs.)
//
// Covers and the live store must read heroArchetypeForTemplate(id) —
// the catalog map — never a per-call hash, or the adjacency guarantee
// is lost. The hash fallback below exists only for ids outside the
// catalog (merchant stores whose template id is unknown/custom).
//
// Import direction: this module imports STUDIO_TEMPLATES /
// TEMPLATE_NICHES_MAP from components/studioData and the pure table
// from config/industry-architectures. studioData must NEVER import
// this module — that keeps the graph acyclic. FullBleedHeroSystem
// imports the HeroArchetypeId type only.
import { STUDIO_TEMPLATES, TEMPLATE_NICHES_MAP } from '../components/studioData';
import {
  ARCHITECTURE_PINS,
  ARCHITECTURE_PREFIX_PINS,
  ID_KEYWORD_CANDIDATES,
  INDUSTRY_ARCHITECTURES,
  INDUSTRY_ARCHITECTURE_IDS,
  LEGACY_ARCHITECTURE_MAP,
  NICHE_ARCHITECTURE_CANDIDATES,
  fragranceArchitectureEligible,
  type IndustryArchitectureId,
} from '../config/industry-architectures';

export type HeroArchetypeId = IndustryArchitectureId;
export type { IndustryArchitectureId };

export const HERO_ARCHETYPES: { id: HeroArchetypeId; labelAr: string }[] =
  INDUSTRY_ARCHITECTURES.map((a) => ({ id: a.id, labelAr: a.labelAr }));

/** Legacy stored values (8 archetypes + older overlays) -> new id. */
export const LEGACY_HERO_ARCHETYPE_MAP: Readonly<Record<string, HeroArchetypeId>> =
  LEGACY_ARCHITECTURE_MAP;

export function isHeroArchetypeId(value: unknown): value is HeroArchetypeId {
  return (
    typeof value === 'string' &&
    (INDUSTRY_ARCHITECTURE_IDS as readonly string[]).includes(value)
  );
}

/** New id as-is, legacy id mapped, anything else undefined. */
export function normalizeHeroArchetype(value: unknown): HeroArchetypeId | undefined {
  if (isHeroArchetypeId(value)) return value;
  return typeof value === 'string' ? LEGACY_HERO_ARCHETYPE_MAP[value] : undefined;
}

export function heroArchetypeLabelAr(id: HeroArchetypeId): string {
  return HERO_ARCHETYPES.find((a) => a.id === id)?.labelAr ?? id;
}

/** The pinned architecture for an id (exact pin, else flagship prefix). */
export function flagshipHeroArchetype(templateId: string): HeroArchetypeId | undefined {
  const id = templateId.trim().toLowerCase();
  const exact = ARCHITECTURE_PINS[id];
  if (exact) return exact;
  for (const pin of ARCHITECTURE_PREFIX_PINS) {
    if (id === pin.prefix || id.startsWith(`${pin.prefix}-`)) return pin.architecture;
  }
  return undefined;
}

/** Stable hash (same style as storeLayoutHash in studioData). */
function heroHash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 37 + id.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * Ordered niche-plausible candidates for a template: hash-preferred
 * first, then the remaining distinct alternatives in list order, then
 * (only as a never-reached safety net) the rest of the rotation.
 * Fragrance is filtered out unless the template is perfume/furniture.
 */
export function heroArchetypeCandidates(
  templateId: string,
  niche?: string,
  category?: string,
): HeroArchetypeId[] {
  const id = templateId.trim().toLowerCase();
  const list =
    ID_KEYWORD_CANDIDATES.find((k) => k.match.test(id))?.candidates ??
    (niche ? NICHE_ARCHITECTURE_CANDIDATES[niche] : undefined) ??
    (category ? NICHE_ARCHITECTURE_CANDIDATES[category] : undefined) ??
    INDUSTRY_ARCHITECTURE_IDS;
  const eligible = (a: HeroArchetypeId) =>
    a !== 'luxury-50-50-fragrance' || fragranceArchitectureEligible(niche, category);
  // Hash-spread only over the first three (weighted) entries — the
  // industry's real identities. The tail is repair alternatives only,
  // so a repair tail entry (vault for tech, pet for kids) can never
  // become a template's preferred architecture by hash luck.
  const preferred = list[heroHash(id) % Math.min(3, list.length)];
  const ordered: HeroArchetypeId[] = [];
  for (const candidate of [preferred, ...list, ...INDUSTRY_ARCHITECTURE_IDS]) {
    if (eligible(candidate) && !ordered.includes(candidate)) ordered.push(candidate);
  }
  return ordered;
}

/** Preferred architecture ignoring neighbours: pin > niche hash pick. */
export function preferredHeroArchetype(
  templateId: string,
  niche?: string,
  category?: string,
): HeroArchetypeId {
  return (
    flagshipHeroArchetype(templateId) ??
    heroArchetypeCandidates(templateId, niche, category)[0]
  );
}

export interface HeroArchetypeAssignmentInput {
  id: string;
  niche?: string;
  category?: string;
}

/**
 * Ordered assignment with the distance-1 + distance-3 adjacency
 * guarantee. Pins are absolute: while choosing index i we also forbid
 * the pin values at i+1 and i+3, so a pin can never collide with an
 * earlier unpinned pick (no backtracking, no pin repair). Every
 * candidate list holds >= 4 distinct plausible architectures and at
 * most 4 values are ever forbidden (i-1, i-3, pin i+1, pin i+3 — in
 * practice pins are sparse), so the niche-plausible list always
 * yields a pick; the full-rotation tail of the candidate list is a
 * safety net that the adjacency script proves unused in the catalog.
 */
export function assignHeroArchetypes(
  templates: readonly HeroArchetypeAssignmentInput[],
): Map<string, HeroArchetypeId> {
  const pins = templates.map((t) => flagshipHeroArchetype(t.id));
  const assigned: HeroArchetypeId[] = [];
  templates.forEach((template, index) => {
    const pin = pins[index];
    if (pin) {
      assigned.push(pin);
      return;
    }
    const forbidden = new Set<HeroArchetypeId>();
    if (assigned[index - 1]) forbidden.add(assigned[index - 1]);
    if (assigned[index - 3]) forbidden.add(assigned[index - 3]);
    if (pins[index + 1]) forbidden.add(pins[index + 1] as HeroArchetypeId);
    if (pins[index + 3]) forbidden.add(pins[index + 3] as HeroArchetypeId);
    const candidates = heroArchetypeCandidates(template.id, template.niche, template.category);
    assigned.push(candidates.find((c) => !forbidden.has(c)) ?? candidates[0]);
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
 * The hero architecture for a template id. Catalog ids resolve through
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
