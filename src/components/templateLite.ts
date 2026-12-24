// Per-template lite meta loader (Pass B bundle, BUN-01).
//
// The live storefront needs only ITS template's meta (palette, font,
// description, preview image, easyOrders options, design world,
// tagline) — not the 144-template catalog (studioData, 117KB gz).
// scripts/generate-template-lite.ts emits one tiny module per
// template under templateLite/; import.meta.glob turns each into its
// own chunk, so a store downloads ~1KB for its template and nothing
// for the other 143. Catalog stays the source of truth; regenerate
// after catalog changes (see the generator header).

import type { DesignWorldId } from '../config/design-world-ids';
import type { DisplayFont } from '../config/industry-architectures';
import type { CardStyle, EasyOrdersOptions } from './studioData';

export interface TemplateLiteMeta {
  id: string;
  category: string;
  categoryBadge: string;
  accentColor: string;
  bgPage: string;
  cardBg: string;
  textColor: string;
  dark: boolean;
  cardStyle: CardStyle;
  fontFamily: string;
  description: string;
  previewImage: string;
  layout?: 'easyOrders';
  eo?: EasyOrdersOptions;
  designWorld?: DesignWorldId;
  tagline: string;
  featured?: boolean;
  nameEn: string;
  displayFont: DisplayFont;
  /** STEP 4: baked brand-mark id (brandMarkFor at generation). */
  brandMark?: string;
  hasPricing?: boolean;
  heroVariant?: string;
  heroPolarity?: string;
}

const liteModules = import.meta.glob<{ default: TemplateLiteMeta }>(
  './templateLite/*.ts',
);

const liteCache = new Map<string, Promise<TemplateLiteMeta | null>>();

/** Load one template's lite meta (null for an unknown id). */
export function loadTemplateLite(
  templateId: string,
): Promise<TemplateLiteMeta | null> {
  const cached = liteCache.get(templateId);
  if (cached) return cached;
  const loader = liteModules[`./templateLite/${templateId}.ts`];
  const promise: Promise<TemplateLiteMeta | null> = loader
    ? loader()
        .then((m) => m.default ?? null)
        .catch(() => null)
    : Promise.resolve(null);
  liteCache.set(templateId, promise);
  return promise;
}
