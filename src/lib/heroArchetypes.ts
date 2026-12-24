// Hero architectures: 10 capped structures, polarity-balanced,
// adjacency-safe (distance 1 + 3, architecture AND polarity).
import { STUDIO_TEMPLATES, TEMPLATE_NICHES_MAP } from '../components/studioData';
import {
  ARCHITECTURE_BY_ID,
  CATALOG_HERO_ASSIGNMENTS,
  ARCHITECTURE_PINS,
  ARCHITECTURE_PREFIX_PINS,
  ID_KEYWORD_CANDIDATES,
  INDUSTRY_ARCHITECTURES,
  INDUSTRY_ARCHITECTURE_IDS,
  LEGACY_ARCHITECTURE_MAP,
  NICHE_ARCHITECTURE_CANDIDATES,
  POLARITY_TARGETS,
  displayFontForTemplate,
  type DisplayFont,
  type HeroPolarity,
  type IndustryArchitectureId,
} from '../config/industry-architectures';

export type HeroArchetypeId = IndustryArchitectureId;
export type { DisplayFont, HeroPolarity, IndustryArchitectureId };
export { displayFontForTemplate };

export const HERO_ARCHETYPES: { id: HeroArchetypeId; labelAr: string; labelEn: string }[] =
  INDUSTRY_ARCHITECTURES.map((a) => ({ id: a.id, labelAr: a.labelAr, labelEn: a.labelEn }));

export const LEGACY_HERO_ARCHETYPE_MAP: Readonly<Record<string, HeroArchetypeId>> =
  LEGACY_ARCHITECTURE_MAP;

export function isHeroArchetypeId(value: unknown): value is HeroArchetypeId {
  return (
    typeof value === 'string' &&
    (INDUSTRY_ARCHITECTURE_IDS as readonly string[]).includes(value)
  );
}

export function normalizeHeroArchetype(value: unknown): HeroArchetypeId | undefined {
  if (isHeroArchetypeId(value)) return value;
  return typeof value === 'string' ? LEGACY_HERO_ARCHETYPE_MAP[value] : undefined;
}

export function heroArchetypeLabelAr(id: HeroArchetypeId): string {
  return HERO_ARCHETYPES.find((a) => a.id === id)?.labelAr ?? id;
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

export interface HeroArchetypeAssignmentInput {
  id: string;
  niche?: string;
  category?: string;
}

export interface HeroAssignment {
  archetype: HeroArchetypeId;
  polarity: HeroPolarity;
}

/**
 * Deterministic greedy assignment with restart seeds. Hard constraints:
 * pins, per-architecture cap, no same architecture or polarity at
 * distance 1 or 3. Soft: niche rank, polarity deficit vs targets,
 * hash spread. Restarts with a new seed if a position has no legal
 * candidate; the catalog is proven assignable by the check script.
 */
export function assignHeroArchitectures(
  templates: readonly HeroArchetypeAssignmentInput[],
): Map<string, HeroAssignment> {
  const pins = templates.map((t) => flagshipHeroArchetype(t.id));
  for (let seed = 0; seed < 500; seed++) {
    const counts = new Map<HeroArchetypeId, number>();
    const polCounts: Record<HeroPolarity, number> = { dark: 0, rich: 0, warm: 0, light: 0 };
    const assigned: HeroAssignment[] = [];
    let ok = true;
    for (let i = 0; i < templates.length; i++) {
      const t = templates[i];
      const pin = pins[i];
      const candidates = pin ? [pin] : heroArchetypeCandidates(t.id, t.niche, t.category);
      const forbiddenArch = new Set<HeroArchetypeId>();
      const forbiddenPol = new Set<HeroPolarity>();
      for (const d of [1, 3]) {
        if (assigned[i - d]) {
          forbiddenArch.add(assigned[i - d].archetype);
          forbiddenPol.add(assigned[i - d].polarity);
        }
        if (pins[i + d]) forbiddenArch.add(pins[i + d] as HeroArchetypeId);
      }
      let best: (HeroAssignment & { score: number }) | undefined;
      candidates.forEach((arch, rank) => {
        if (!pin && forbiddenArch.has(arch)) return;
        const meta = ARCHITECTURE_BY_ID[arch];
        const used = counts.get(arch) ?? 0;
        if (!pin && used >= meta.cap) return;
        // Reserve cap room for future pins of this architecture.
        if (!pin) {
          let futurePins = 0;
          for (let j = i + 1; j < templates.length; j++) if (pins[j] === arch) futurePins++;
          if (used + 1 + futurePins > meta.cap) return;
        }
        for (const polarity of meta.polarities) {
          if (forbiddenPol.has(polarity)) continue;
          const deficit = POLARITY_TARGETS[polarity] - polCounts[polarity];
          const score =
            -rank * 14 +
            deficit * 1.6 -
            used * 2.2 +
            (heroHash(t.id + arch + polarity, seed) % 100) / 9;
          if (!best || score > best.score) best = { archetype: arch, polarity, score };
        }
      });
      if (!best) {
        ok = false;
        break;
      }
      const pick: HeroAssignment = { archetype: best.archetype, polarity: best.polarity };
      assigned.push(pick);
      counts.set(pick.archetype, (counts.get(pick.archetype) ?? 0) + 1);
      polCounts[pick.polarity]++;
    }
    if (ok) {
      return new Map(templates.map((t, i) => [t.id, assigned[i]] as const));
    }
  }
  // Never reached for the real catalog (script-verified); safe fallback.
  return new Map(
    templates.map((t, i) => [
      t.id,
      {
        archetype: INDUSTRY_ARCHITECTURE_IDS[i % INDUSTRY_ARCHITECTURE_IDS.length],
        polarity: ARCHITECTURE_BY_ID[INDUSTRY_ARCHITECTURE_IDS[i % INDUSTRY_ARCHITECTURE_IDS.length]]
          .polarities[0],
      },
    ] as const),
  );
}

export function assignHeroArchetypes(
  templates: readonly HeroArchetypeAssignmentInput[],
): Map<string, HeroArchetypeId> {
  return new Map(
    [...assignHeroArchitectures(templates)].map(([id, a]) => [id, a.archetype] as const),
  );
}

export function heroArchetypeMapForCatalog(
  templates: readonly HeroArchetypeAssignmentInput[],
): Map<string, HeroArchetypeId> {
  return assignHeroArchetypes(templates);
}

const CATALOG_ASSIGNMENTS: ReadonlyMap<string, HeroAssignment> = new Map(
  STUDIO_TEMPLATES.map((template) => {
    const solved = CATALOG_HERO_ASSIGNMENTS[template.id];
    if (solved) return [template.id, { archetype: solved[0], polarity: solved[1] }] as const;
    const archetype = preferredHeroArchetype(
      template.id,
      TEMPLATE_NICHES_MAP[template.id],
      template.category,
    );
    return [
      template.id,
      { archetype, polarity: ARCHITECTURE_BY_ID[archetype].polarities[0] },
    ] as const;
  }),
);

export function heroAssignmentForTemplate(
  templateId: string,
  niche?: string,
): HeroAssignment {
  const hit = CATALOG_ASSIGNMENTS.get(templateId);
  if (hit) return hit;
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

export function displayFontForCatalogTemplate(templateId: string): DisplayFont {
  const template = STUDIO_TEMPLATES.find((t) => t.id === templateId);
  return displayFontForTemplate(
    templateId,
    (TEMPLATE_NICHES_MAP as Record<string, string | undefined>)[templateId],
    template?.category,
  );
}
