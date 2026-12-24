// Design-world ids ONLY (FIX3 bundle): light importers on the
// /store/:slug chain (storeLayoutLite, templateLite,
// storeLiteLoaders) need the id type + guard, not the full
// DESIGN_WORLDS token table in design-worlds.ts — importing the
// guard from there kept the whole table (~8KB minified) in the
// store closure because the module is not side-effect-free.
// design-worlds.ts re-exports these names, so existing imports
// keep working byte-identically.

export type DesignWorldId =
  | 'editorial-serif'
  | 'neo-brutalist-pop'
  | 'soft-organic'
  | 'spatial-glass'
  | 'dark-cinema'
  | 'artisan-market'
  | 'swiss-grid'
  | 'zen-minimal';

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
  return (
    typeof value === 'string' &&
    (DESIGN_WORLD_IDS as readonly string[]).includes(value)
  );
}
