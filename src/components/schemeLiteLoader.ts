// Per-scheme lite loader (FIX3 bundle): the 57-entry scheme glob
// map lives here, dynamic-imported by storeLiteLoaders ONLY when
// the merchant actually picked a color scheme — a store without
// one never downloads the map (or any scheme module).
import type { StudioColorScheme } from './studioColorSchemes';

const schemeModules = import.meta.glob<{ default: StudioColorScheme }>(
  './schemeLite/*.ts',
);

const schemeCache = new Map<string, Promise<StudioColorScheme | null>>();

export function loadSchemeLiteModule(
  id: string,
): Promise<StudioColorScheme | null> {
  const cached = schemeCache.get(id);
  if (cached) return cached;
  const loader = schemeModules[`./schemeLite/${id}.ts`];
  const promise = loader
    ? loader().then((m) => m.default ?? null).catch(() => null)
    : Promise.resolve(null);
  schemeCache.set(id, promise);
  return promise;
}
