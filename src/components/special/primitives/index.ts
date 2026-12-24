// Special Templates primitives barrel (Phase 2). Prefer direct
// module imports in template code (./masks, ./frames, ...) so each
// template chunk carries only what it uses; this barrel exists for
// discoverability and is side-effect free / tree-shakeable.
export * from './hooks';
export * from './masks';
export * from './frames';
export * from './lens';
export * from './magnetic';
export * from './navigation';
export * from './sheets-decks';
export * from './snap-deck';
export * from './scroll-art';
