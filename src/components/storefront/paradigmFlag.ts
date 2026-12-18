// Paradigm flag resolution (Pass B bundle): split from
// paradigmRegistry so the generic storefront can decide "is this a
// paradigm store?" without statically importing the registry (whose
// chunk carries shared storefront deps). The registry re-exports
// these; flag precedence order is unchanged.

/**
 * Flag precedence, in the exact order the old sequential if-chains
 * ran (later matches overwrote earlier ones; Inferno last). Only
 * one flag is set per template in practice, but the order keeps
 * resolution byte-identical if data ever sets two.
 */
export const PARADIGM_FLAG_ORDER = [
  'accordionBlinds',
  'dualTrack',
  'galleryDock',
  'archiveTable',
  'studioOS',
  'studioOSLight',
  'spatialCanvas',
  'dispenserBox',
  'ritualConcierge',
  'proofStage',
  'runwayRail',
  'cardDeck',
  'lookbookSpread',
  'milestoneTrack',
  'stackTimeline',
  'bentoGrid',
  'broadsheet',
  'filmstrip',
  'luggageChapters',
  'vsDuel',
  'kineticRibbons',
  'monolithConfigurator',
  'infernoPizza',
  'monolithDrop',
  'atelierCouture',
  'strideKinetic',
  'nexusBlueprint',
  'aetherGlass',
  'chronoVault',
  'voidRaw',
  'kutlaStudio',
  'noiseStreet',
] as const;

export type ParadigmFlag = (typeof PARADIGM_FLAG_ORDER)[number];

/** The paradigm flag a features object selects, or null (generic). */
export function paradigmFlagFor(
  features: Record<string, unknown> | null | undefined,
): ParadigmFlag | null {
  if (!features) return null;
  let flag: ParadigmFlag | null = null;
  for (const candidate of PARADIGM_FLAG_ORDER) {
    if (features[candidate]) flag = candidate;
  }
  return flag;
}

/** True when the features object selects any paradigm storefront. */
export function isParadigmFeatures(
  features: Record<string, unknown> | null | undefined,
): boolean {
  return paradigmFlagFor(features) !== null;
}
