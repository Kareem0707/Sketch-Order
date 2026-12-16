// Sketch Order — catalog-backed card data provider (Phase 1.6).
//
// templateCardComposition no longer imports the catalog, so hosts
// that already carry it (preview modal, demo route, admin editor,
// home strip, studio) import THIS module once: it registers the
// exact catalog resolution templateCardTheme used inline before
// (DEFAULT_PRODUCTS_MAP ?? buildFallbackProducts, categories,
// niche, tagline, paradigm flag from templateFeatures). The
// templates gallery must NOT import this — it passes generated
// per-card galleryLite data instead, keeping the catalog chunk
// out of its first paint.
import {
  DEFAULT_CATEGORIES_MAP,
  DEFAULT_PRODUCTS_MAP,
  TEMPLATE_NICHES_MAP,
  TEMPLATE_TAGLINES_MAP,
  buildFallbackProducts,
} from './studioData';
import { getTemplateFeatures } from './templateFeatures';
import { paradigmFlagFor } from './storefront/paradigmFlag';
import { registerCatalogCardDataProvider } from './templateCardComposition';

registerCatalogCardDataProvider((template) => ({
  products: DEFAULT_PRODUCTS_MAP[template.id] ?? buildFallbackProducts(template),
  categories: DEFAULT_CATEGORIES_MAP[template.id] ?? null,
  niche: TEMPLATE_NICHES_MAP[template.id] ?? null,
  tagline: TEMPLATE_TAGLINES_MAP[template.id] ?? null,
  paradigmFlag: paradigmFlagFor(
    getTemplateFeatures(template.id) as Record<string, unknown> | undefined,
  ),
}));
