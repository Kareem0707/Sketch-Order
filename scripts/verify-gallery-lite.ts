// Verify Phase 1.6 gallery-lite data is byte-identical to the
// catalog resolution it replaced (covers must stay verbatim).
//
//   node_modules/.bin/rolldown scripts/verify-gallery-lite.ts -o /tmp/verify-gallery.mjs
//   node /tmp/verify-gallery.mjs
//
// Checks, for all 144 templates:
//   - galleryLite/<id>.ts meta/products/categories/niche/tagline/
//     paradigmFlag deep-equal the catalog maps resolution
//     (DEFAULT_PRODUCTS_MAP ?? buildFallbackProducts etc.)
//   - galleryIndexLite order/fields/family/dark/arch/displayFont
//     equal the page's old catalog computations
//   - lite resolvers the card composition now uses
//     (storeLayoutForLite/resolveStoreLayoutLite/designWorldForTraits/
//     heroArchetypeLite/displayFontForTemplate) equal the catalog
//     wrappers (storeLayoutFor/resolveStoreLayout/designWorldOf/
//     heroArchetypes/displayFontForCatalogTemplate)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  STUDIO_TEMPLATES,
  DEFAULT_PRODUCTS_MAP,
  DEFAULT_CATEGORIES_MAP,
  TEMPLATE_TAGLINES_MAP,
  TEMPLATE_NICHES_MAP,
  TEMPLATE_CATALOG_INDEX,
  buildFallbackProducts,
  storeLayoutFor,
  resolveStoreLayout,
  layoutFamilyForPreset,
  designWorldOf,
} from '../src/components/studioData';
import { getTemplateFeatures } from '../src/components/templateFeatures';
import { paradigmFlagFor } from '../src/components/storefront/paradigmFlag';
import {
  displayFontForCatalogTemplate,
  heroArchetypeForTemplate as catalogArch,
  heroPolarityForTemplate as catalogPolarity,
} from '../src/lib/heroArchetypes';
import {
  heroArchetypeForTemplate as liteArch,
  heroPolarityForTemplate as litePolarity,
} from '../src/lib/heroArchetypeLite';
import { displayFontForTemplate } from '../src/config/industry-architectures';
import {
  storeLayoutForLite,
  resolveStoreLayoutLite,
} from '../src/components/storeLayoutLite';
import { designWorldForTraits } from '../src/config/design-worlds';
import { hexLuminance } from '../src/utils/theme-contrast';
import { GALLERY_INDEX } from '../src/components/galleryIndexLite';

const root = process.cwd();
let checks = 0;
let failures = 0;
const fail = (msg: string) => {
  failures += 1;
  console.error(`FAIL ${msg}`);
};
const eq = (label: string, a: unknown, b: unknown) => {
  checks += 1;
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    fail(`${label}: ${JSON.stringify(a)?.slice(0, 160)} !== ${JSON.stringify(b)?.slice(0, 160)}`);
  }
};

eq('gallery index length', GALLERY_INDEX.length, STUDIO_TEMPLATES.length);
eq(
  'gallery index order',
  GALLERY_INDEX.map((e) => e.id),
  STUDIO_TEMPLATES.map((m) => m.id),
);

for (const meta of STUDIO_TEMPLATES) {
  const raw = readFileSync(
    join(root, 'src/components/galleryLite', `${meta.id}.ts`),
    'utf8',
  );
  const data = JSON.parse(
    raw.replace(/^\/\/[^\n]*\n/, '').replace(/^export default /, '').replace(/;\n$/, ''),
  ) as Record<string, unknown>;

  eq(`${meta.id} meta`, data.meta, meta);
  eq(
    `${meta.id} products`,
    data.products,
    DEFAULT_PRODUCTS_MAP[meta.id] ?? buildFallbackProducts(meta),
  );
  eq(`${meta.id} categories`, data.categories, DEFAULT_CATEGORIES_MAP[meta.id] ?? null);
  eq(`${meta.id} niche`, data.niche, TEMPLATE_NICHES_MAP[meta.id] ?? null);
  eq(`${meta.id} tagline`, data.tagline, TEMPLATE_TAGLINES_MAP[meta.id] ?? null);
  eq(
    `${meta.id} paradigmFlag`,
    data.paradigmFlag,
    paradigmFlagFor(
      getTemplateFeatures(meta.id) as Record<string, unknown> | undefined,
    ),
  );

  const entry = GALLERY_INDEX.find((e) => e.id === meta.id);
  if (!entry) {
    fail(`${meta.id} missing from gallery index`);
    continue;
  }
  eq(`${meta.id} index name`, entry.name, meta.name);
  eq(`${meta.id} index nameEn`, entry.nameEn, meta.nameEn);
  eq(`${meta.id} index category`, entry.category, meta.category);
  eq(`${meta.id} index categoryBadge`, entry.categoryBadge, meta.categoryBadge);
  eq(`${meta.id} index tag`, entry.tag, meta.tag);
  eq(`${meta.id} index description`, entry.description, meta.description);
  eq(`${meta.id} index bgPage`, entry.bgPage, meta.bgPage);
  eq(`${meta.id} index niche`, entry.niche, TEMPLATE_NICHES_MAP[meta.id] ?? null);
  eq(`${meta.id} index catalogIndex`, entry.catalogIndex, TEMPLATE_CATALOG_INDEX.get(meta.id) ?? 0);
  eq(
    `${meta.id} index family`,
    entry.family,
    layoutFamilyForPreset(storeLayoutFor(meta.id)),
  );
  eq(`${meta.id} index dark`, entry.dark, hexLuminance(meta.bgPage) < 0.4);
  eq(`${meta.id} index arch`, entry.arch, catalogArch(meta.id));
  eq(`${meta.id} index displayFont`, entry.displayFont, displayFontForCatalogTemplate(meta.id));

  // Lite resolvers vs catalog wrappers (card composition path).
  eq(`${meta.id} storeLayoutForLite`, storeLayoutForLite(meta.id, meta.category), storeLayoutFor(meta.id));
  eq(
    `${meta.id} resolveStoreLayoutLite`,
    resolveStoreLayoutLite(null, meta.id, meta.category),
    resolveStoreLayout(null, meta.id),
  );
  eq(
    `${meta.id} designWorld`,
    meta.designWorld ?? designWorldForTraits(meta),
    designWorldOf(meta),
  );
  const niche = TEMPLATE_NICHES_MAP[meta.id] ?? undefined;
  eq(`${meta.id} lite arch`, liteArch(meta.id, niche), catalogArch(meta.id));
  eq(`${meta.id} lite polarity`, litePolarity(meta.id, niche), catalogPolarity(meta.id));
  eq(
    `${meta.id} lite displayFont`,
    displayFontForTemplate(meta.id, niche, meta.category),
    displayFontForCatalogTemplate(meta.id),
  );
}

console.log(
  failures === 0
    ? `verify-gallery-lite: ALL PASS (${checks} checks, ${STUDIO_TEMPLATES.length} templates)`
    : `verify-gallery-lite: ${failures} FAILURES / ${checks} checks`,
);
if (failures > 0) process.exit(1);
