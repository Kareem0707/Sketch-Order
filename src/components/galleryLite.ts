// Per-template gallery card data loader (Phase 1.6 catalog-lite).
//
// scripts/generate-template-lite.ts emits one module per template
// under galleryLite/ (full meta + exact products/categories/niche/
// tagline/paradigm flag templateCardTheme resolved from the
// catalog). import.meta.glob makes each its own chunk: the
// templates gallery downloads a card's ~1-3KB data module when its
// slot mounts (windowed grid, 250px margin) instead of the whole
// 144-template catalog chunk on first paint. Covers stay verbatim
// — the data is byte-identical to the catalog resolution (probe:
// scripts/verify-gallery-lite.ts). Catalog stays source of truth;
// regenerate after catalog changes (see the generator header).
import type { StudioTemplateMeta } from './studioData';
import type { TemplateCardData } from './templateCardComposition';

export interface GalleryCardData extends TemplateCardData {
  meta: StudioTemplateMeta;
}

const galleryModules = import.meta.glob<{ default: GalleryCardData }>(
  './galleryLite/*.ts',
);

const galleryCache = new Map<string, Promise<GalleryCardData | null>>();

/** Load one template's gallery card data (null for an unknown id). */
export function loadGalleryCardData(
  templateId: string,
): Promise<GalleryCardData | null> {
  const cached = galleryCache.get(templateId);
  if (cached) return cached;
  const loader = galleryModules[`./galleryLite/${templateId}.ts`];
  const promise: Promise<GalleryCardData | null> = loader
    ? loader()
        .then((m) => m.default ?? null)
        .catch(() => null)
    : Promise.resolve(null);
  galleryCache.set(templateId, promise);
  return promise;
}
