// @ts-nocheck
// STEP 4 store bundle measure — /store/nbt + /store/kutla-studio.
//
//   npm run build && node scripts/measure-store-step4.mjs [distDir]
//
// Method: Vite manifest chunk graph (dist/.vite/manifest.json).
// A route total = static-import closure of its roots + the named
// dynamic chunks a first visit really downloads before/with first
// paint, each contributing its own static closure, files counted
// once. Sizes: per-file gzip level 9, KB = bytes/1024 (same scale
// as scripts/measure-bundle.mjs). JS only (CSS excluded).
//
// Initial set per store:
//   entry (index.html) + TenantLiveStore static closure
//   + templateLite/<template>          (only its template)
//   + designWorldLite/soft-organic     (both templates' world;
//                                       merchant override swaps the
//                                       same-sized chunk)
//   + bundle-pricing                   (loaded in store load effect)
//   + brandMarks/<mark>                (only its glyph; counted even
//                                       though a custom logo skips it)
//   nbt (nabta-plants, generic): StorefrontFirstFold +
//     BottomBarSystem + FloatingStoreCart (bottom chrome renders
//     immediately; motion/NumberFlow removed STEP 4)
//   kutla-studio (paradigm): templateFeaturesLite/kutla-studio +
//     paradigmRegistry + KutlaStudio (vaul sheet + SketchSelect are
//     interaction-lazy; features logic skipped for paradigm)
//
// NOT initial (deferred, listed with sizes): MotionEffectsEngine
// (idle/interaction), SketchSignatureFooter+motion (near-viewport),
// StoreProductPage, TurnstileWidget, sheets-decks/vaul +
// SketchSelect (first sheet open), AiSurfaces (opt-in concierge),
// Copy/ImageOverrideBoundary (only stores carrying overrides),
// schemeLite/<pick> (only stores with a scheme pick; worst-case
// size printed), storeLanguageEn (English stores only).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const distDir = process.argv[2] ?? 'dist';
const manifestPath = join(distDir, '.vite/manifest.json');
if (!existsSync(manifestPath)) {
  console.error(`no manifest at ${manifestPath} — build first`);
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

const gzCache = new Map();
const gzKB = (file) => {
  if (!gzCache.has(file)) {
    gzCache.set(
      file,
      gzipSync(readFileSync(join(distDir, file)), { level: 9 }).length / 1024,
    );
  }
  return gzCache.get(file);
};

/** Static closure (manifest keys) from root keys. */
function resolveKey(key) {
  if (manifest[key]) return key;
  const hit = Object.keys(manifest).find(
    (k) => k.startsWith(`_${key}-`) && k.endsWith('.js'),
  );
  if (!hit) throw new Error(`measure: manifest key not found: ${key}`);
  return hit;
}
function closure(rootKeys) {
  const seen = new Set();
  const queue = rootKeys.map(resolveKey);
  while (queue.length) {
    const key = queue.pop();
    if (seen.has(key)) continue;
    if (!manifest[key]) throw new Error(`measure: missing import ${key}`);
    seen.add(key);
    for (const dep of manifest[key].imports ?? []) queue.push(dep);
  }
  return seen;
}
const filesOf = (keys) =>
  new Set(
    [...keys]
      .map((k) => manifest[k].file)
      .filter((f) => f.endsWith('.js')),
  );
const sumKB = (files) => [...files].reduce((a, f) => a + gzKB(f), 0);
const findKey = (pred, label) => {
  const key = Object.keys(manifest).find(pred);
  if (!key) {
    console.error(`missing manifest key: ${label}`);
    process.exit(1);
  }
  return key;
};
const chunkKey = (name) =>
  findKey((k) => k.startsWith(`_${name}-`) && k.endsWith('.js'), name);

const BUDGET = 210;
const STORES = [
  {
    slug: 'nbt',
    template: 'nabta-plants',
    mark: 'sprout',
    additions: [
      'StorefrontFirstFold',
      chunkKey('BottomBarSystem'),
      'src/components/storefront/bottomBars/checkout-command-bar.tsx',
      // FloatingStoreCart NOT counted: nabta cart axis is
      // sticky-bar, the pill renders only for the floating axis.
      'src/components/storefront/heroVariants/focal-centered-layered.tsx',
    ],
  },
  {
    slug: 'kutla-studio',
    template: 'kutla-studio',
    mark: 'kutla-block',
    additions: [
      'src/components/templateFeaturesLite/kutla-studio.ts',
      'src/components/storefront/ParadigmLive.tsx',
      'src/components/storefront/paradigmLoaders/kutlaStudio.ts',
      'src/components/storefront/KutlaStudio.tsx',
    ],
  },
];

let failed = false;
const entryFiles = filesOf(closure(['index.html']));
console.log(
  `entry            ${sumKB(entryFiles).toFixed(1).padStart(7)} KB gz  (${entryFiles.size} files, budget <=90)`,
);
if (sumKB(entryFiles) > 90) failed = true;

let lastStoreFiles = new Set();
for (const store of STORES) {
  const roots = [
    'index.html',
    'src/components/TenantLiveStore.tsx',
    `src/components/templateLite/${store.template}.ts`,
    'src/components/designWorldLite/soft-organic.ts',
    `src/components/storefront/brandMarks/${store.mark}.ts`,
    ...store.additions,
  ];
  const files = filesOf(closure(roots));
  lastStoreFiles = files;
  const total = sumKB(files);
  const catalog = [...files].filter((f) => /catalog/i.test(f));
  console.log(
    `\n/store/${store.slug} (${store.template})  ${total.toFixed(1)} KB gz initial JS  (${files.size} files, budget <=${BUDGET})`,
  );
  console.log(
    `  catalog/catalogProfiles in initial set: ${catalog.length ? catalog.join(', ') : 'NONE'}`,
  );
  if (catalog.length || total > BUDGET) failed = true;
  const top = [...files]
    .map((f) => [gzKB(f), f])
    .sort((a, b) => b[0] - a[0])
    .slice(0, 5);
  console.log('  top5:');
  for (const [kb, f] of top) console.log(`    ${kb.toFixed(1).padStart(6)}  ${f}`);
}

// Deferred / conditional chunks (not in initial totals above).
const deferred = [
  ['MotionEffectsEngine (idle/interaction)', chunkKey('MotionEffectsEngine')],
  ['SketchSignatureFooter (near-viewport)', chunkKey('SketchSignatureFooter')],
  ['motion (footer seal only now)', chunkKey('motion')],
  ['StoreProductPage (product open)', 'src/components/StoreProductPage.tsx'],
  ['TurnstileWidget (checkout/cart)', chunkKey('TurnstileWidget')],
  ['sheets-decks vaul (first sheet)', 'src/components/special/primitives/sheets-decks.tsx'],
  ['SketchSelect (first sheet/checkout)', chunkKey('SketchSelect')],
  ['CopyOverrideBoundary (overrides only)', chunkKey('CopyOverrideBoundary')],
  ['ImageOverrideBoundary (overrides only)', chunkKey('ImageOverrideBoundary')],
  ['templateFeaturesLogic (generic featured)', chunkKey('templateFeaturesLogic')],
  ['bundle-pricing (hasPricing templates only)', chunkKey('bundle-pricing')],
  ['TenantCartCheckout (cart/checkout open)', 'src/components/TenantCartCheckout.tsx'],
  ['SpecialCommerceSheets (first sheet)', 'src/components/special/SpecialCommerceSheets.tsx'],
  ['catalog (must stay out)', chunkKey('catalog')],
  ['catalogProfiles (must stay out)', chunkKey('catalogProfiles')],
];
console.log('\ndeferred/conditional (incremental over kutla initial set, not initial):');
for (const [label, key] of deferred) {
  if (!manifest[key]) {
    console.log(`  ${label}: MISSING`);
    continue;
  }
  const inc = new Set(
    [...filesOf(closure([key]))].filter((f) => !lastStoreFiles.has(f)),
  );
  console.log(`  ${sumKB(inc).toFixed(1).padStart(6)}  ${label}`);
}
const schemeFiles = Object.keys(manifest)
  .filter((k) => k.startsWith('src/components/schemeLite/'))
  .map((k) => manifest[k].file);
console.log(
  `  ${Math.max(...schemeFiles.map(gzKB)).toFixed(1).padStart(6)}  schemeLite worst-case (scheme pick only)`,
);

console.log(failed ? '\nSTEP4 BUDGET: FAIL' : '\nSTEP4 BUDGET: PASS');
process.exit(failed ? 1 : 0);
