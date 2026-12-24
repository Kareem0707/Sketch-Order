// Per-scheme / per-design-world lite loaders (STEP 4 veto).
// Generated modules: scripts/generate-store-lite.ts. A live store
// loads only its merchant's color scheme (none = no download) and
// its one design world's CSS vars during the async store load, so
// first paint already carries the exact palette/geometry.
import type { StudioColorScheme } from './studioColorSchemes';
import type { DesignWorldId } from '../config/design-worlds';

const schemeModules = import.meta.glob<{ default: StudioColorScheme }>(
  './schemeLite/*.ts',
);
const worldModules = import.meta.glob<{
  default: Record<string, string>;
}>('./designWorldLite/*.ts');

const schemeCache = new Map<string, Promise<StudioColorScheme | null>>();
const worldCache = new Map<
  string,
  Promise<Record<string, string> | null>
>();

export function loadSchemeLite(
  id: string | null | undefined,
): Promise<StudioColorScheme | null> {
  if (!id) return Promise.resolve(null);
  const cached = schemeCache.get(id);
  if (cached) return cached;
  const loader = schemeModules[`./schemeLite/${id}.ts`];
  const promise = loader
    ? loader().then((m) => m.default ?? null).catch(() => null)
    : Promise.resolve(null);
  schemeCache.set(id, promise);
  return promise;
}

export function loadDesignWorldVarsLite(
  id: DesignWorldId,
): Promise<Record<string, string> | null> {
  const cached = worldCache.get(id);
  if (cached) return cached;
  const loader = worldModules[`./designWorldLite/${id}.ts`];
  const promise = loader
    ? loader().then((m) => m.default ?? null).catch(() => null)
    : Promise.resolve(null);
  worldCache.set(id, promise);
  return promise;
}
