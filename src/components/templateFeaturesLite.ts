// Per-template feature-config loader (STEP 4 pre-launch veto).
//
// scripts/generate-template-features-lite.ts emits one module per
// featured template under templateFeaturesLite/; import.meta.glob
// makes each its own chunk, so a live store downloads only its own
// template's features. Shared resolvers live in
// templateFeaturesLogic.ts (loaded by generic featured stores;
// paradigm stores skip it — their component owns the surface).
// templateFeatures.ts remains the source of truth for Studio/demo.
import type { TemplateFeatures } from './templateFeatures';

const liteModules = import.meta.glob<{ default: TemplateFeatures }>(
  './templateFeaturesLite/*.ts',
);

const liteCache = new Map<string, Promise<TemplateFeatures | null>>();

/** Load one template's feature config (null when not featured). */
export function loadTemplateFeaturesLite(
  templateId: string,
): Promise<TemplateFeatures | null> {
  const cached = liteCache.get(templateId);
  if (cached) return cached;
  const loader = liteModules[`./templateFeaturesLite/${templateId}.ts`];
  const promise: Promise<TemplateFeatures | null> = loader
    ? loader()
        .then((m) => m.default ?? null)
        .catch(() => null)
    : Promise.resolve(null);
  liteCache.set(templateId, promise);
  return promise;
}
