// Catalog-free hero archetype resolution for the live storefront
// (Pass B bundle): solved assignments live in
// config/industry-architectures, so a store never imports the
// 144-template catalog just to pick its hero architecture/polarity.
// heroArchetypes.ts re-exports these for platform surfaces and adds
// the catalog-backed display-font lookup (the store gets its font
// baked into its per-template lite meta instead).
import {
  ARCHITECTURE_BY_ID,
  ARCHITECTURE_PINS,
  ARCHITECTURE_PREFIX_PINS,
  CATALOG_HERO_ASSIGNMENTS,
  ID_KEYWORD_CANDIDATES,
  INDUSTRY_ARCHITECTURE_IDS,
  LEGACY_ARCHITECTURE_MAP,
  NICHE_ARCHITECTURE_CANDIDATES,
  normalizeDisplayFont,
  type DisplayFont,
  type HeroPolarity,
  type IndustryArchitectureId,
} from '../config/industry-architectures';

export type HeroArchetypeId = IndustryArchitectureId;
export type { DisplayFont, HeroPolarity, IndustryArchitectureId };
export { normalizeDisplayFont };

export function isHeroArchetypeId(value: unknown): value is HeroArchetypeId {
  return (
    typeof value === 'string' &&
    (INDUSTRY_ARCHITECTURE_IDS as readonly string[]).includes(value)
  );
}

export function normalizeHeroArchetype(value: unknown): HeroArchetypeId | undefined {
  if (isHeroArchetypeId(value)) return value;
  return typeof value === 'string' ? LEGACY_ARCHITECTURE_MAP[value] : undefined;
}

export function flagshipHeroArchetype(templateId: string): HeroArchetypeId | undefined {
  const id = templateId.trim().toLowerCase();
  const exact = ARCHITECTURE_PINS[id];
  if (exact) return exact;
  for (const pin of ARCHITECTURE_PREFIX_PINS) {
    if (id === pin.prefix || id.startsWith(`${pin.prefix}-`)) return pin.architecture;
  }
  return undefined;
}

function heroHash(id: string, seed = 0): number {
  let h = (seed * 2654435761) >>> 0;
  for (let i = 0; i < id.length; i++) h = (h * 37 + id.charCodeAt(i)) >>> 0;
  return h;
}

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
  const ordered: HeroArchetypeId[] = [];
  for (const c of [...list, ...INDUSTRY_ARCHITECTURE_IDS]) {
    if (!ordered.includes(c)) ordered.push(c);
  }
  return ordered;
}

export function preferredHeroArchetype(
  templateId: string,
  niche?: string,
  category?: string,
): HeroArchetypeId {
  return flagshipHeroArchetype(templateId) ?? heroArchetypeCandidates(templateId, niche, category)[0];
}

export interface HeroAssignment {
  archetype: HeroArchetypeId;
  polarity: HeroPolarity;
}

export function heroAssignmentForTemplate(
  templateId: string,
  niche?: string,
): HeroAssignment {
  const solved = CATALOG_HERO_ASSIGNMENTS[templateId];
  if (solved) return { archetype: solved[0], polarity: solved[1] };
  const archetype = preferredHeroArchetype(templateId, niche);
  const pols = ARCHITECTURE_BY_ID[archetype].polarities;
  return { archetype, polarity: pols[heroHash(templateId) % pols.length] };
}

export function heroArchetypeForTemplate(
  templateId: string,
  niche?: string,
): HeroArchetypeId {
  return heroAssignmentForTemplate(templateId, niche).archetype;
}

export function heroPolarityForTemplate(templateId: string, niche?: string): HeroPolarity {
  return heroAssignmentForTemplate(templateId, niche).polarity;
}
