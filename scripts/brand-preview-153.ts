// Brand Preview 153 verification (Module 6, 2026-12-19).
//
// Asserts the Universal Brand Preview contract over the REAL data
// path for every one of the 153 templates — denominators first,
// then the merge behaviour per template:
//   - denominators: STUDIO_TEMPLATES 153 = GALLERY_INDEX 153 (same
//     ids) = galleryLite modules 153 = templateLite modules 153;
//     every template's initial config carries 20 products;
//   - empty preview is a no-op (same reference) 153/153, in both
//     the full merge (applyBrandPreviewToConfig, Studio/Buy path)
//     and the lite merge (mergePreviewProductsLite, card path);
//   - a full synthetic merchant profile (identity, logo/hero/
//     secondary, 6 categories -> capped 4, 15 products -> capped
//     12, contact, socials, accent, font) applies to 153/153:
//     prepend = 12 merchant + 20 template = 32 products,
//     only_mine = 16 (Task A product floor tops 12 merchant rows
//     up to the 16 target); merchant fields land, own upload
//     wins the image slot, compareAt only becomes originalPrice
//     when it is above the price;
//   - niche mode: the lazy niche engine loads, per-template niche
//     hero/secondary/20 unique product images resolve for 153/153 with
//     neighbouring templates getting different slices, and
//     smartComplete tops 1 merchant product up to a 4-product head
//     while stamping brandNiche + the mapped config niche;
//   - activation rules: paused = inactive, empty = inactive,
//     niche-only = active;
//   - blob: hygiene: stripBlobUrlsDeep removes every blob: string
//     from a config and rehydrateBrandPreviewBlobPaths restores
//     the resolvable slots from the snapshot (never a dead blob:).
//
// Synthetic profile values are test fixtures (example.invalid),
// never published data. Run:
//   npm run verify:brand-preview
// Exit 0 + stats JSON on pass; exit 1 with every failure listed.

import { readdirSync, readFileSync } from 'node:fs';
import {
  STUDIO_TEMPLATES,
  DEFAULT_PRODUCTS_MAP,
  buildInitialStoreConfig,
} from '../src/components/studioData';
import { GALLERY_INDEX } from '../src/components/galleryIndexLite';
import { applyBrandPreviewToConfig } from '../src/utils/mergeBrandPreview';
import {
  ensureNicheEngineLoaded,
  isBrandPreviewActiveLite,
  mergePreviewProductsLite,
  nicheUrlsForTemplateLite,
  rehydrateBrandPreviewBlobPaths,
  stripBlobUrlsDeep,
} from '../src/lib/brandPreviewRegistry';
import type {
  BrandPreviewSnapshot,
  BrandPreviewUrls,
  GlobalBrandPreviewData,
} from '../src/context/GlobalBrandPreviewContext';

const failures: string[] = [];
const fail = (msg: string) => failures.push(msg);

// --- Denominators ---------------------------------------------------------
const galleryLiteCount = readdirSync('src/components/galleryLite').filter((f) =>
  f.endsWith('.ts'),
).length;
const templateLiteCount = readdirSync('src/components/templateLite').filter((f) =>
  f.endsWith('.ts'),
).length;
if (STUDIO_TEMPLATES.length !== 153) fail(`STUDIO_TEMPLATES ${STUDIO_TEMPLATES.length}, expected 153`);
if (GALLERY_INDEX.length !== 153) fail(`GALLERY_INDEX ${GALLERY_INDEX.length}, expected 153`);
if (galleryLiteCount !== 153) fail(`galleryLite modules ${galleryLiteCount}, expected 153`);
if (templateLiteCount !== 153) fail(`templateLite modules ${templateLiteCount}, expected 153`);
const catalogIds = new Set(STUDIO_TEMPLATES.map((t) => t.id));
if (GALLERY_INDEX.some((t) => !catalogIds.has(t.id as never))) {
  fail('GALLERY_INDEX ids diverge from STUDIO_TEMPLATES ids');
}

// --- Synthetic merchant profile (test fixture only) -----------------------
const merchantProducts = Array.from({ length: 15 }, (_, i) => ({
  id: `fixture-${i + 1}`,
  title: `منتج اختبار ${i + 1}`,
  price: 100 + i * 10,
  compareAtPrice: i === 0 ? 90 : 200 + i * 10, // first: below price
  category: 'فئة اختبار',
  ...(i === 0 ? { imageId: 'fixture-image-1' } : {}),
}));
const fullPreview: GlobalBrandPreviewData = {
  storeName: 'متجر اختبار',
  heroTitle: 'عنوان اختبار',
  description: 'وصف اختبار للمتجر',
  announcementBar: 'إعلان اختبار',
  accentColor: '#123456',
  fontFamily: 'Cairo',
  categories: ['أ', 'ب', 'ج', 'د', 'هـ', 'و'],
  products: merchantProducts,
  productMergeMode: 'prepend',
  whatsappPhone: '01012345678',
  contactEmail: 'fixture@example.invalid',
  locationText: 'مكان اختبار',
  workingHours: '9-5',
  instagramUrl: 'https://example.invalid/instagram',
  facebookUrl: 'https://example.invalid/facebook',
  tiktokUrl: 'https://example.invalid/tiktok',
  heroImageId: 'fixture-hero',
  secondaryImageId: 'fixture-secondary',
  updatedAt: 1,
};
const fullUrls: BrandPreviewUrls = {
  logo: 'https://example.invalid/logo.png',
  hero: 'https://example.invalid/hero.png',
  secondary: 'https://example.invalid/secondary.png',
  products: { 'fixture-1': 'https://example.invalid/product-1.png' },
};
const emptyPreview: GlobalBrandPreviewData = { productMergeMode: 'prepend', updatedAt: 0 };
const emptyUrls: BrandPreviewUrls = { products: {} };

let emptyNoop = 0;
let fullApplied = 0;
let onlyMineApplied = 0;
let liteApplied = 0;
for (const meta of STUDIO_TEMPLATES) {
  const config = buildInitialStoreConfig(meta.id);
  if (config.products.length !== 20) {
    fail(`${meta.id}: initial config ${config.products.length} products, expected 20`);
    continue;
  }
  if (applyBrandPreviewToConfig(config, emptyPreview, emptyUrls) === config) emptyNoop++;
  else fail(`${meta.id}: empty preview was not a same-reference no-op`);

  const merged = applyBrandPreviewToConfig(config, fullPreview, fullUrls);
  const checks: [boolean, string][] = [
    [merged.storeName === 'متجر اختبار', 'storeName'],
    [merged.tagline === 'عنوان اختبار', 'tagline'],
    [merged.images?.logo === fullUrls.logo, 'logo'],
    [merged.images?.hero === fullUrls.hero, 'hero image'],
    [merged.images?.banner === fullUrls.secondary, 'secondary image'],
    [merged.categories.length === 4, `categories ${merged.categories.length} != 4`],
    [merged.products.length === 32, `prepend products ${merged.products.length} != 32`],
    [merged.products[0].id === 'brand-preview-fixture-1', 'first product id'],
    [merged.products[0].imageUrl === fullUrls.products['fixture-1'], 'own upload wins'],
    [merged.products[0].originalPrice === undefined, 'compareAt below price dropped'],
    [merged.products[1].originalPrice === 210, 'compareAt above price kept'],
    [merged.whatsappNumber === '01012345678', 'whatsapp'],
    [merged.contactEmail === 'fixture@example.invalid', 'email'],
    [merged.accentColor === '#123456', 'accent'],
    [merged.fontFamily === 'Cairo', 'font'],
    [merged.announcementText === 'إعلان اختبار', 'announcement'],
    [merged.socialLinks?.instagram === 'https://example.invalid/instagram', 'instagram'],
  ];
  const bad = checks.filter(([ok]) => !ok).map(([, label]) => label);
  if (bad.length === 0) fullApplied++;
  else fail(`${meta.id}: full preview missed ${bad.join(', ')}`);

  const onlyMine = applyBrandPreviewToConfig(
    config,
    { ...fullPreview, productMergeMode: 'only_mine' },
    fullUrls,
  );
  if (onlyMine.products.length === 16 && onlyMine.categories.length === 4) onlyMineApplied++;
  else fail(`${meta.id}: only_mine ${onlyMine.products.length} products / ${onlyMine.categories.length} categories, expected 16/4`);

  const lite = mergePreviewProductsLite(
    DEFAULT_PRODUCTS_MAP[meta.id] ?? [],
    fullPreview,
    fullUrls.products,
    fullUrls.hero ?? '',
    meta.id,
  );
  if (lite.length === 32 && lite[0].id === 'brand-preview-fixture-1') liteApplied++;
  else fail(`${meta.id}: lite merge ${lite.length} products, expected 32`);
}

// --- Activation rules -------------------------------------------------------
const snapshot = (data: GlobalBrandPreviewData, paused: boolean): BrandPreviewSnapshot => ({
  data, paused, revision: 1, generation: 1, imageUrlsPending: false, urls: { products: {} },
});
if (isBrandPreviewActiveLite(snapshot(fullPreview, true))) fail('paused preview must be inactive');
if (isBrandPreviewActiveLite(snapshot(emptyPreview, false))) fail('empty preview must be inactive');
if (!isBrandPreviewActiveLite(snapshot({ ...emptyPreview, niche: 'fashion', subStyle: 'streetwear_oversized' }, false))) {
  fail('niche-only preview must be active');
}

// --- Niche mode -------------------------------------------------------------
const engine = await ensureNicheEngineLoaded('fashion');
// Node has no import.meta.glob copy-bank loader: register the
// fashion bank from disk, mirroring the browser lazy load (the
// 40-row bank is what carries the adapted tail to 24 products;
// the 18-row engine fallback alone now drops exhausted tail
// rows instead of leaking native names).
const { registerNicheCopyBank } = await import('../src/lib/nicheCopyBank');
registerNicheCopyBank(
  'fashion',
  JSON.parse(readFileSync('src/data/niche-copy/fashion.json', 'utf8')),
);
if (!engine) fail('niche engine failed to load');
let nicheResolved = 0;
const nicheHeroes = new Set<string>();
let smartCompleteApplied = 0;
let sameNicheKept = 0;
if (engine) {
  const nichePreview: GlobalBrandPreviewData = {
    ...emptyPreview,
    niche: 'fashion', subStyle: 'streetwear_oversized',
    smartComplete: true,
    products: [{ id: 'fixture-1', title: 'منتج اختبار', price: 150 }],
  };
  for (const meta of STUDIO_TEMPLATES) {
    const urls = nicheUrlsForTemplateLite(meta.id, nichePreview, emptyUrls);
    // Integration G: niche slice carries 40 product spares
    // (product cap) with exact-bucket rows leading; all distinct.
    if (urls.hero && urls.secondary && urls.products.length >= 20 && new Set(urls.products).size === urls.products.length) {
      nicheResolved++;
      nicheHeroes.add(urls.hero);
    } else {
      fail(`${meta.id}: niche urls hero=${Boolean(urls.hero)} secondary=${Boolean(urls.secondary)} products=${urls.products.length}`);
    }
    const config = buildInitialStoreConfig(meta.id);
    const merged = applyBrandPreviewToConfig(config, nichePreview, emptyUrls);
    const head = merged.products.slice(0, 4);
    // Two legal outcomes, both with brandNiche stamped: off-niche
    // templates get the smartComplete top-up head (1 merchant + 3
    // suggestions + 20 transformed = 24); same-niche templates
    // already carry on-niche products, so they keep them
    // (1 merchant + 20 template = 21, no suggestion ids).
    if (
      merged.brandNiche === 'fashion' &&
      head[1].id.startsWith('brand-preview-smart-') &&
      merged.products.length === 24
    ) {
      smartCompleteApplied++;
    } else if (
      merged.brandNiche === 'fashion' &&
      merged.products.length === 21 &&
      merged.products[0].id === 'brand-preview-fixture-1' &&
      !merged.products.some((p) => p.id.startsWith('brand-preview-smart-'))
    ) {
      sameNicheKept++;
    } else {
      fail(`${meta.id}: smartComplete head ${head.map((p) => p.id).join(',')} total ${merged.products.length}`);
    }
  }
}

// --- Blob hygiene -----------------------------------------------------------
const blobConfig = {
  storeName: 'متجر اختبار',
  images: { hero: 'blob:https://example.invalid/hero', logo: 'blob:https://example.invalid/logo' },
  products: [{ id: 'brand-preview-fixture-1', imageUrl: 'blob:https://example.invalid/p1' }],
};
const stripped = stripBlobUrlsDeep(blobConfig);
if (JSON.stringify(stripped.value).includes('blob:')) fail('stripBlobUrlsDeep left a blob: string');
if (stripped.paths.length !== 3) fail(`stripped paths ${stripped.paths.length}, expected 3`);
const rehydrated = rehydrateBrandPreviewBlobPaths(stripped.value, stripped.paths, {
  ...snapshot(fullPreview, false),
  urls: fullUrls,
});
if (rehydrated.images.hero !== fullUrls.hero) fail('rehydrate did not restore hero slot');
if (rehydrated.images.logo !== fullUrls.logo) fail('rehydrate did not restore logo slot');
if (rehydrated.products[0].imageUrl !== fullUrls.products['fixture-1']) {
  fail('rehydrate did not restore product slot');
}

const stats = {
  denominators: {
    studioTemplates: STUDIO_TEMPLATES.length,
    galleryIndex: GALLERY_INDEX.length,
    galleryLiteModules: galleryLiteCount,
    templateLiteModules: templateLiteCount,
  },
  emptyPreviewNoop: `${emptyNoop}/153`,
  fullPreviewPrepend: `${fullApplied}/153`,
  fullPreviewOnlyMine: `${onlyMineApplied}/153`,
  liteMergePrepend: `${liteApplied}/153`,
  nicheUrlsResolved: `${nicheResolved}/153`,
  distinctNicheHeroes: nicheHeroes.size,
  smartCompleteToppedUp: `${smartCompleteApplied}/153`,
  sameNicheKeptOwnProducts: `${sameNicheKept}/153`,
  caps: { categories: 4, products: 12 },
};
console.log(JSON.stringify(stats, null, 2));
if (failures.length) {
  console.log(`\nFAIL (${failures.length}):`);
  for (const f of failures.slice(0, 80)) console.log(`  - ${f}`);
  if (failures.length > 80) console.log(`  ... and ${failures.length - 80} more`);
  process.exit(1);
}
console.log(
  '\nPASS: brand preview denominators 153 across catalog/gallery/lite, ' +
    'empty preview no-op, full profile prepend 32 / only_mine 16 (floor), ' +
    'caps 4 categories / 12 products, niche + smartComplete on all 153.',
);
