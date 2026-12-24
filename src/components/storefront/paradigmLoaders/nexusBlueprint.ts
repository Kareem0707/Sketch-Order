// STEP 4: per-flag paradigm loader — live store downloads only its
// own paradigm module, not the 32-entry registry chunk.
export const load = () =>
  import('../NexusBlueprint').then((m) => ({ default: m.NexusBlueprint }));
