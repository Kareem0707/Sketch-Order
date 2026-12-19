// Task A verification (2026-12-19): zero empty product grids +
// copy/product banks + banned label.
//   - deriveActiveCategories: ALL default, populated tabs only,
//     stale selection fails safe to ALL, filter never empty while
//     the catalog is non-empty;
//   - copy banks: 17 niches x 30 variants (ar+en) + 40 complete
//     products, no banned label;
//   - product floor: every template (153) x every niche (17),
//     only_mine with 1 incomplete merchant product, lite + full
//     merge resolve to >=16 complete rows with >=4 discounts and
//     populated category tabs; Inferno adapted shows 12-20;
//   - Arabic adaptation: English native hero/subtitle maps to
//     Arabic copy with lang:'ar', English with lang:'en';
//   - Gemini sanitize keeps compareAtPrice only above price.
// Run: npm run verify:task-a
import { readdirSync, readFileSync } from 'node:fs';
import {
  STUDIO_TEMPLATES,
  DEFAULT_PRODUCTS_MAP,
  buildInitialStoreConfig,
} from '../src/components/studioData';
import {
  deriveActiveCategories,
  filterByActiveCategory,
} from '../src/lib/activeCategories';
import { ensureProductFloor } from '../src/lib/productFloor';
import {
  ensureNicheEngineLoaded,
  mergePreviewProductsLite,
} from '../src/lib/brandPreviewRegistry';
import { applyBrandPreviewToConfig } from '../src/utils/mergeBrandPreview';
import { brandPreviewNicheRelation } from '../src/lib/brandPreviewNicheMatch';
import type { GlobalBrandPreviewData } from '../src/context/GlobalBrandPreviewContext';
import type { CustomProduct } from '../src/types';

const failures: string[] = [];
const fail = (msg: string) => failures.push(msg);
const BANNED = /\u0645\u062d\u062a\u0634\u0645/;
const ARABIC = /[\u0600-\u06FF]/;

// --- deriveActiveCategories -------------------------------------------
{
  const products = [
    { category: 'أ' },
    { category: 'ب' },
    { category: 'أ' },
    { category: 'مخفي', visible: false },
    { category: '' },
  ];
  const derived = deriveActiveCategories(products, {
    selected: 'غير موجود',
    preferredOrder: ['ب', 'غير موجود', 'أ'],
  });
  if (derived.tabs.join(',') !== 'الكل,ب,أ') {
    fail(`tabs ${derived.tabs.join(',')} expected الكل,ب,أ`);
  }
  if (derived.active !== 'الكل') fail(`stale active ${derived.active}`);
  if (filterByActiveCategory(products, 'غير موجود').length !== 4) {
    fail('filter failsafe must return all visible');
  }
  if (filterByActiveCategory(products, 'أ').length !== 2) {
    fail('filter by populated category');
  }
  const all = deriveActiveCategories(products, { allLabel: 'ALL' });
  if (all.active !== 'ALL' || all.tabs[0] !== 'ALL') fail('ALL default');
}

// --- copy banks ---------------------------------------------------------
const NICHES = [
  'fashion', 'food', 'perfume', 'electronics', 'footwear', 'jewelry',
  'watches', 'plants_home', 'beauty', 'books', 'kids', 'pets',
  'fitness', 'handmade', 'digital', 'car_care', 'general',
];
let bankVariants = 0;
let bankProducts = 0;
{
  const files = readdirSync('src/data/niche-copy').filter((f) =>
    f.endsWith('.json'),
  );
  if (files.length !== 17) fail(`copy bank files ${files.length}, expected 17`);
  for (const niche of NICHES) {
    const raw = readFileSync(`src/data/niche-copy/${niche}.json`, 'utf8');
    if (BANNED.test(raw)) fail(`${niche}: banned label in copy bank`);
    const bank = JSON.parse(raw) as {
      variants: { ar: Record<string, string>; en: Record<string, string> }[];
      products: Record<string, unknown>[];
      categoriesAr: string[];
      categoriesEn: string[];
    };
    if (bank.variants.length !== 30) {
      fail(`${niche}: variants ${bank.variants.length}, expected 30`);
    }
    if (bank.products.length !== 40) {
      fail(`${niche}: products ${bank.products.length}, expected 40`);
    }
    bankVariants += bank.variants.length;
    bankProducts += bank.products.length;
    const heroesAr = new Set(bank.variants.map((v) => v.ar.heroTitle));
    const heroesEn = new Set(bank.variants.map((v) => v.en.heroTitle));
    if (heroesAr.size !== 30 || heroesEn.size !== 30) {
      fail(`${niche}: hero variants not distinct ar=${heroesAr.size} en=${heroesEn.size}`);
    }
    for (const variant of bank.variants) {
      for (const lang of ['ar', 'en'] as const) {
        for (const field of ['heroTitle', 'subtitle', 'eyebrow', 'cta']) {
          if (!variant[lang][field]?.trim()) {
            fail(`${niche}: variant missing ${lang}.${field}`);
          }
        }
      }
      if (!ARABIC.test(variant.ar.heroTitle)) {
        fail(`${niche}: ar hero not Arabic`);
      }
    }
    let discounts = 0;
    for (const product of bank.products) {
      const price = product.price as number;
      if (
        !product.titleAr || !product.titleEn ||
        !product.descriptionAr || !product.descriptionEn ||
        !(price > 0) || !product.categoryAr || !product.categoryEn ||
        !Array.isArray(product.sizes) || product.sizes.length === 0
      ) {
        fail(`${niche}: incomplete bank product ${String(product.id)}`);
      }
      if (
        typeof product.compareAtPrice === 'number' &&
        product.compareAtPrice > price
      ) {
        discounts++;
      }
    }
    if (discounts < 4) fail(`${niche}: bank discounts ${discounts} < 4`);
  }
}

// --- product floor unit -------------------------------------------------
{
  const rows = ensureProductFloor(
    [{ id: 'x', name: '', price: 0, category: '', imageUrl: '' }],
    {
      suggestions: Array.from({ length: 40 }, (_, i) => ({
        title: `منتج ${i + 1}`,
        price: 100 + i,
        category: 'عام',
        description: 'وصف',
        sizes: ['M'],
      })),
      fallbackImage: 'https://example.invalid/x.png',
    },
  );
  if (rows.length !== 16) fail(`floor rows ${rows.length}, expected 16`);
  if (rows.some((r) => !r.name || !(r.price > 0) || !r.description || !r.category || !r.imageUrl || !r.sizes?.length)) {
    fail('floor rows incomplete');
  }
  const discounts = rows.filter(
    (r) => r.originalPrice !== undefined && r.originalPrice > r.price,
  ).length;
  if (discounts < 4) fail(`floor discounts ${discounts} < 4`);
}

// --- 153 x 17 merge floor ------------------------------------------------
const complete = (rows: CustomProduct[], niche: string): string | null => {
  if (rows.length < 12) return `rows ${rows.length} < 12`;
  for (const row of rows) {
    if (!row.name?.trim()) return 'missing title';
    if (!row.description?.trim()) return `missing description ${row.id}`;
    if (!(row.price > 0)) return `bad price ${row.id}`;
    if (!row.category?.trim()) return `missing category ${row.id}`;
    // Integration G: non-apparel rows carry NO injected sizes at
    // the source (sizes: [] is complete); apparel/footwear/domain
    // rows keep theirs. Sizes must exist as an array either way.
    if (!Array.isArray(row.sizes)) return `missing sizes array ${row.id}`;
    if (row.sizes.some((size) => ['M', 'L', 'XL'].includes(size)) && niche !== 'fashion' && niche !== 'fitness') {
      return `injected apparel sizes on ${niche} row ${row.id}`;
    }
    if (!row.imageUrl?.trim()) return `missing image ${row.id}`;
  }
  const discounts = rows.filter(
    (r) => r.originalPrice !== undefined && r.originalPrice > r.price,
  ).length;
  if (discounts < 4) return `discounts ${discounts} < 4`;
  const derived = deriveActiveCategories(rows, { selected: 'stale-tab' });
  if (derived.active !== 'الكل') return 'stale tab not reset to ALL';
  for (const tab of derived.categories) {
    if (filterByActiveCategory(rows, tab).length === 0) {
      return `empty tab ${tab}`;
    }
  }
  return null;
};

let mergeChecks = 0;
let infernoAdapted = 0;
for (const niche of NICHES) {
  const engine = await ensureNicheEngineLoaded(niche);
  if (!engine) {
    fail(`engine/bank failed to load for ${niche}`);
    continue;
  }
  const preview: GlobalBrandPreviewData = {
    productMergeMode: 'only_mine',
    updatedAt: 1,
    niche: niche as GlobalBrandPreviewData['niche'],
    smartComplete: true,
    // One deliberately incomplete merchant product.
    products: [{ id: 'fixture-1', title: 'منتج التاجر', price: 0 }],
  };
  for (const meta of STUDIO_TEMPLATES) {
    const relation = brandPreviewNicheRelation(
      niche,
      meta.id,
      undefined,
      meta.category,
    );
    const lite = mergePreviewProductsLite(
      DEFAULT_PRODUCTS_MAP[meta.id] ?? [],
      preview,
      {},
      meta.previewImage,
      meta.id,
      relation,
    );
    const liteProblem = complete(lite, niche);
    if (liteProblem) fail(`${meta.id} x ${niche} lite: ${liteProblem}`);
    if (lite.length < 16) fail(`${meta.id} x ${niche} lite rows ${lite.length} < 16`);
    mergeChecks++;

    const config = buildInitialStoreConfig(meta.id);
    const merged = applyBrandPreviewToConfig(
      config,
      preview,
      { products: {} },
    );
    const fullProblem = complete(merged.products, niche);
    if (fullProblem) fail(`${meta.id} x ${niche} full: ${fullProblem}`);
    if (merged.products.length < 16) {
      fail(`${meta.id} x ${niche} full rows ${merged.products.length} < 16`);
    }
    mergeChecks++;

    if (meta.id === 'inferno' && niche !== 'food') {
      const shown = filterByActiveCategory(lite, 'ALL', 'ALL').slice(0, 20);
      if (shown.length >= 12 && shown.length <= 20) infernoAdapted++;
      else fail(`inferno x ${niche}: adapted shown ${shown.length}`);
    }
  }
}

// --- Arabic adaptation + Gemini sanitize --------------------------------
{
  const engine = await ensureNicheEngineLoaded('fashion');
  if (engine) {
    const ar = engine.adaptationOverrides({
      templateSlug: 'inferno',
      niche: 'fashion',
      forceAll: true,
      lang: 'ar',
    });
    for (const key of [
      'Slow-fermented',
      '72-hour Dough',
      '& Melting Artisan Mozzarella.',
      'The Perfect',
      'Fresh Out of the Brick Oven.',
    ]) {
      const value = ar.copy[key];
      if (value !== undefined && !ARABIC.test(value)) {
        fail(`ar adaptation leak ${key} -> ${value}`);
      }
    }
    const en = engine.adaptationOverrides({
      templateSlug: 'inferno',
      niche: 'fashion',
      forceAll: true,
      lang: 'en',
    });
    const enValue = en.copy['Slow-fermented'];
    if (enValue !== undefined && ARABIC.test(enValue)) {
      fail(`en adaptation should stay English: ${enValue}`);
    }
    const sanitized = engine.sanitizeNicheAnalysis({
      niche: 'fashion',
      products: [
        { title: 'هودي اختبار', price: 500, compareAtPrice: 650, category: 'هوديز', description: 'وصف' },
        { title: 'تيشيرت اختبار', price: 300, compareAtPrice: 250, category: 'تيشيرتات', description: 'وصف' },
      ],
    });
    if (sanitized?.products[0]?.compareAtPrice !== 650) {
      fail('sanitize must keep compareAtPrice above price');
    }
    if (sanitized?.products[1]?.compareAtPrice !== undefined) {
      fail('sanitize must drop compareAtPrice below price');
    }
  }
}

const stats = {
  templates: STUDIO_TEMPLATES.length,
  niches: NICHES.length,
  copyBankVariants: bankVariants,
  copyBankProducts: bankProducts,
  mergeChecks,
  infernoAdaptedNiches: infernoAdapted,
};
console.log(JSON.stringify(stats, null, 2));
if (failures.length) {
  console.log(`\nFAIL (${failures.length}):`);
  for (const f of failures.slice(0, 80)) console.log(`  - ${f}`);
  if (failures.length > 80) console.log(`  ... and ${failures.length - 80} more`);
  process.exit(1);
}
console.log(
  '\nPASS: Task A — derived tabs/failsafe, 17x30 variants + 17x40 products, ' +
    '153x17 lite+full floor >=16 complete rows >=4 discounts, Inferno adapted 12-20, Arabic adaptation, Gemini compareAt sanitize.',
);
