// Per-scheme / per-design-world lite loaders (STEP 4 veto).
// Generated modules: scripts/generate-store-lite.ts. A live store
// loads only its merchant's color scheme (none = no download) and
// its one design world's CSS vars during the async store load, so
// first paint already carries the exact palette/geometry.
//
// FIX3: the 57-entry scheme glob map moved to schemeLiteLoader.ts,
// dynamic-imported only when a scheme pick exists; this module
// (in the TenantLiveStore static closure) carries only the
// 8-entry design-world map + the scheme wrapper.
import type { StudioColorScheme } from './studioColorSchemes';
import type { DesignWorldId } from '../config/design-world-ids';

const worldModules = import.meta.glob<{
  default: Record<string, string>;
}>('./designWorldLite/*.ts');

const worldCache = new Map<
  string,
  Promise<Record<string, string> | null>
>();

export function loadSchemeLite(
  id: string | null | undefined,
): Promise<StudioColorScheme | null> {
  if (!id) return Promise.resolve(null);
  return import('./schemeLiteLoader')
    .then((m) => m.loadSchemeLiteModule(id))
    .catch(() => null);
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
