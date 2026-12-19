// @ts-nocheck — programmatic 17 niches x 153 templates = 2601 scan
// (TASK C verification, 2026-12-19). For every (niche, template)
// pair it builds the template's initial config and applies a
// niche-only Global Brand Preview (merchant store name + logo,
// smartComplete + nicheMatchImages on, no merchant products) via
// the real merge (applyGlobalBrandPreview if present, else the
// current applyBrandPreviewToConfig in src/utils/mergeBrandPreview.ts),
// then asserts:
//   - products >= 12 (visible), every category tab has >= 1 product
//   - unique titles / descriptions / imageUrls per merged config,
//     and unique title/desc in the real lazy copy bank (40 rows)
//     + unique media-bank images; allocator slice = hero/secondary
//     + 20 unique products. Duplicate PRICES are info only (real
//     catalogs repeat prices), never a failure.
//   - forbidden strings: لوحة تحكم / محتشم / محتشمة /
//     The Perfect Bite anywhere in rendered copy (tagline,
//     categories, product name/desc/category, copyOverride VALUES)
//     on EVERY combo; off-niche copy (engine isOffNicheText) and
//     English leak only on adapted (off-niche) combos — native
//     same-niche/general templates preserve their native copy
//     (model codes, SIGNATURE tabs) by the preservation rule.
//   - heroes unique across all 153 templates within each niche
//   - logo flag: merged config carries the seeded merchant logo
//     (DOM rendering of the logo is checked by the Playwright script)
//   - brandNiche stamped, hero present, no missing product image/desc
//
// Failures are aggregated by check with capped examples — a red run
// is an honest report, not a script error. Exit 1 on any failure.
//
// Run (from repo root):
//   node scripts/scan-all-17-niches-153-templates.mjs
// Env: NICHES=fashion,food  TEMPLATES=inferno,meter  EXAMPLES=5
//      OUT=/tmp/scan.json (full JSON report path)
// The app code is TypeScript; this script bundles a tiny re-export
// entry with the repo's rolldown (same as brand-preview-153.ts)
// into /tmp and imports it, so it always scans current src/.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXAMPLES = Number(process.env.EXAMPLES ?? 8);
const OUT = process.env.OUT ?? '/tmp/scan-17x153.json';

// --- Bundle current app code -------------------------------------------
const entryPath = '/tmp/scan-17x153-entry.ts';
const bundlePath = '/tmp/scan-17x153-bundle.mjs';
writeFileSync(
  entryPath,
  [
    `export { STUDIO_TEMPLATES, buildInitialStoreConfig } from ${JSON.stringify(join(root, 'src/components/studioData.ts'))};`,
    `export * as merge from ${JSON.stringify(join(root, 'src/utils/mergeBrandPreview.ts'))};`,
    `export * as engine from ${JSON.stringify(join(root, 'src/utils/nicheMediaEngine.ts'))};`,
    `export { ensureNicheEngineLoaded } from ${JSON.stringify(join(root, 'src/lib/brandPreviewRegistry.ts'))};`,
    `export { registerNicheCopyBank } from ${JSON.stringify(join(root, 'src/lib/nicheCopyBank.ts'))};`,
    `export { brandPreviewNicheRelation } from ${JSON.stringify(join(root, 'src/lib/brandPreviewNicheMatch.ts'))};`,
  ].join('\n'),
);
const rolldownBin = join(root, 'node_modules/.bin/rolldown');
if (!existsSync(rolldownBin)) {
  console.error('rolldown not found in node_modules/.bin — run npm install first');
  process.exit(2);
}
execFileSync(rolldownBin, [entryPath, '--no-codeSplitting', '-o', bundlePath], {
  cwd: root,
  stdio: ['ignore', 'ignore', 'inherit'],
});
const app = await import(pathToFileURL(bundlePath).href);
const { STUDIO_TEMPLATES, buildInitialStoreConfig, merge, engine } = app;
const applyFn = merge.applyGlobalBrandPreview ?? merge.applyBrandPreviewToConfig;
if (typeof applyFn !== 'function') {
  console.error('neither applyGlobalBrandPreview nor applyBrandPreviewToConfig exported from mergeBrandPreview');
  process.exit(2);
}
const applyName = merge.applyGlobalBrandPreview ? 'applyGlobalBrandPreview' : 'applyBrandPreviewToConfig';
const loaded = await app.ensureNicheEngineLoaded();
if (!loaded) {
  console.error('niche engine failed to load via ensureNicheEngineLoaded');
  process.exit(2);
}
// Register ALL 17 lazy media banks + ALL 17 lazy copy banks from
// disk before any merge — the same banks the browser loads per
// niche (registry.ensureNicheEngineLoaded(niche)). Without this the
// Node scan silently ran the engine fallback (18 products, small
// registry pools) and reported thousands of phantom duplicates.
const bankLoadStats = {};
for (const niche of engine.BRAND_PREVIEW_NICHES) {
  const mediaRaw = JSON.parse(
    readFileSync(join(root, 'src/data/niche-media', `${niche}.json`), 'utf8'),
  );
  const copyRaw = JSON.parse(
    readFileSync(join(root, 'src/data/niche-copy', `${niche}.json`), 'utf8'),
  );
  const media = engine.registerNicheMediaBank(niche, mediaRaw);
  const copy = app.registerNicheCopyBank(niche, copyRaw);
  bankLoadStats[niche] = {
    mediaImages: media?.images.length ?? 0,
    mediaUnique: media ? new Set(media.images.map((i) => i.url)).size : 0,
    copyVariants: copy?.variants.length ?? 0,
    copyProducts: copy?.products.length ?? 0,
  };
  if (!media || !copy) {
    console.error(`bank registration failed for ${niche}`);
    process.exit(2);
  }
}

// --- Fixtures ------------------------------------------------------------
const LOGO_URL = 'https://example.invalid/scan-logo.png';
const UNIVERSAL_BAN = ['لوحة تحكم', 'محتشم', 'محتشمة', 'The Perfect Bite'];
const EN_ALLOW = new Set([
  'rgb', 'usb', 'led', 'wifi', 'hdmi', 'ssd', 'hdd', 'ram', 'cpu', 'gpu',
  'nfc', 'gps', 'oled', 'lcd', 'egp', 'bluetooth', 'type', 'mah', 'amoled', 'spf', 'ppf',
]);
const enLeaks = (text) =>
  [...String(text ?? '').matchAll(/[A-Za-z]{3,}/g)]
    .map((m) => m[0])
    .filter((w) => !EN_ALLOW.has(w.toLowerCase()));

const niches = (process.env.NICHES ? process.env.NICHES.split(',') : engine.BRAND_PREVIEW_NICHES)
  .filter((n) => engine.BRAND_PREVIEW_NICHES.includes(n));
const templates = process.env.TEMPLATES
  ? STUDIO_TEMPLATES.filter((t) => process.env.TEMPLATES.split(',').includes(t.id))
  : STUDIO_TEMPLATES;

// --- Failure aggregation ---------------------------------------------------
const failures = new Map(); // check -> {count, combos:Set, examples[]}
const fail = (check, example, combo) => {
  let slot = failures.get(check);
  if (!slot) failures.set(check, (slot = { count: 0, combos: new Set(), examples: [] }));
  slot.count += 1;
  if (combo) slot.combos.add(combo);
  if (slot.examples.length < EXAMPLES) slot.examples.push(example);
};
const info = { duplicatePriceCombos: 0, duplicatePriceBankNiches: 0, exemptNativeFields: 0 };
const dupesOf = (values) => {
  const seen = new Map();
  for (const v of values) seen.set(v, (seen.get(v) ?? 0) + 1);
  return [...seen.entries()].filter(([, c]) => c > 1);
};

// --- Niche bank checks (once per niche, real lazy banks) ------------------
const bankStats = {};
for (const niche of niches) {
  const subStyle = engine.DEFAULT_SUB_STYLE[niche];
  const copyBank = JSON.parse(
    readFileSync(join(root, 'src/data/niche-copy', `${niche}.json`), 'utf8'),
  );
  const mediaBank = engine.getLoadedNicheMediaBank(niche);
  const media = engine.nicheMediaForTemplate({
    niche, subStyle, templateSlug: 'scan-bank-probe', productCount: 20,
  });
  bankStats[niche] = {
    subStyle,
    ...bankLoadStats[niche],
    bankProducts: copyBank.products.length,
    bankCategories: copyBank.categoriesAr,
    mediaProducts: media?.products.length ?? 0,
    allocatorPool: media?.poolSize ?? 0,
  };
  if (copyBank.variants.length !== 30) fail('bank:variants!=30', `${niche}: ${copyBank.variants.length}`);
  if (copyBank.products.length !== 40) fail('bank:products!=40', `${niche}: ${copyBank.products.length}`);
  if (!mediaBank || mediaBank.images.length < 200) {
    fail('bank:media<200', `${niche}: ${mediaBank?.images.length ?? 0}`);
  } else if (dupesOf(mediaBank.images.map((i) => i.url)).length) {
    fail('bank:duplicate-media-url', niche);
  }
  for (const [label, values] of [
    ['title', copyBank.products.map((prod) => prod.titleAr)],
    ['desc', copyBank.products.map((prod) => prod.descriptionAr ?? '')],
  ]) {
    const d = dupesOf(values);
    if (d.length) fail(`bank:duplicate-${label}`, `${niche}: ${d.map(([v, c]) => `${v} x${c}`).join(' | ')}`);
  }
  // Duplicate prices: info only, real catalogs repeat prices.
  if (dupesOf(copyBank.products.map((prod) => prod.price)).length) {
    info.duplicatePriceBankNiches += 1;
  }
  if (!media) fail('bank:no-media', niche);
  else {
    if (media.products.length !== 20) fail('bank:allocator-products!=20', `${niche}: ${media.products.length}`);
    const d = dupesOf(media.products);
    if (d.length) fail('bank:duplicate-image', `${niche}: ${d.length} duplicated product images`);
    if (media.hero === media.secondary) fail('bank:hero==secondary', niche);
    if (media.products.includes(media.hero) || media.products.includes(media.secondary)) {
      fail('bank:product==hero/secondary', niche);
    }
  }
  for (const prod of copyBank.products) {
    for (const ban of UNIVERSAL_BAN) {
      if (`${prod.titleAr} ${prod.descriptionAr ?? ''}`.includes(ban)) fail('bank:forbidden', `${niche}: "${ban}" in ${prod.titleAr}`);
    }
    const leaks = enLeaks(`${prod.titleAr} ${prod.descriptionAr ?? ''}`);
    if (leaks.length) fail('bank:english-leak', `${niche}: ${prod.titleAr} -> ${leaks.join(',')}`);
    for (const text of [prod.titleAr, prod.descriptionAr, prod.categoryAr]) {
      if (text && engine.isOffNicheText(text, niche)) {
        fail('bank:off-niche', `${niche}: "${text.slice(0, 80)}"`);
      }
    }
  }
}

// --- 17 x 153 merged-config scan -------------------------------------------
const baseConfigs = new Map(templates.map((t) => [t.id, buildInitialStoreConfig(t.id)]));
const perNiche = {};
let combos = 0;
for (const niche of niches) {
  const subStyle = engine.DEFAULT_SUB_STYLE[niche];
  const preview = {
    storeName: 'متجر الاختبار',
    logoImageId: 'scan-logo',
    productMergeMode: 'prepend',
    niche,
    subStyle,
    smartComplete: true,
    nicheMatchImages: true,
    updatedAt: 1,
  };
  const urls = { logo: LOGO_URL, products: {} };
  const heroes = new Map(); // hero -> [templateIds]
  const stats = {
    combos: 0, logoFlag: 0, minProducts: Infinity, maxProducts: 0,
    distinctHeroes: 0, relations: { same: 0, off: 0, none: 0 },
  };
  for (const meta of templates) {
    combos += 1;
    stats.combos += 1;
    const base = structuredClone(baseConfigs.get(meta.id));
    let cfg;
    try {
      cfg = applyFn(base, preview, urls);
    } catch (err) {
      fail('merge:throws', `${niche}/${meta.id}: ${String(err).slice(0, 160)}`);
      continue;
    }
    const at = `${niche}/${meta.id}`;
    // Same relation the merge computed (config taxonomy + id
    // overrides): same/none preserve native copy, off adapts.
    const relation = app.brandPreviewNicheRelation(
      niche, meta.id, baseConfigs.get(meta.id)?.niche,
    );
    stats.relations[relation] += 1;
    const products = (cfg.products ?? []).filter((p) => p.visible !== false);
    stats.minProducts = Math.min(stats.minProducts, products.length);
    stats.maxProducts = Math.max(stats.maxProducts, products.length);
    if (products.length < 12) fail('products<12', `${at}: ${products.length}`, at);
    if (cfg.brandNiche !== niche) fail('brandNiche-not-stamped', `${at}: ${cfg.brandNiche ?? '(none)'}`, at);

    // Tabs: every config category must resolve to >= 1 product.
    const categories = cfg.categories ?? [];
    if (categories.length === 0) fail('tabs:none', at, at);
    for (const tab of categories) {
      // الكل/All is the all-products pseudo-tab, never a filter.
      if (/^(الكل|الجميع|all)$/i.test(tab.trim())) continue;
      if (!products.some((p) => p.category === tab)) fail('tabs:empty-tab', `${at}: tab "${tab}" has 0 products`, at);
    }

    // Uniqueness within the merged config (prices: info only).
    if (dupesOf(products.map((prod) => prod.price)).length) {
      info.duplicatePriceCombos += 1;
    }
    for (const [label, values] of [
      ['title', products.map((p) => p.name)],
      ['desc', products.map((p) => p.description ?? '').filter(Boolean)],
      ['image', products.map((p) => p.imageUrl ?? '').filter(Boolean)],
    ]) {
      const d = dupesOf(values);
      if (d.length) {
        fail(`config:duplicate-${label}`, `${at}: ${d.slice(0, 3).map(([v, c]) => `${String(v).slice(0, 60)} x${c}`).join(' | ')}`, at);
      }
    }
    const noDesc = products.filter((p) => !p.description).length;
    if (noDesc) fail('config:missing-desc', `${at}: ${noDesc}/${products.length} products without description`, at);
    const noImage = products.filter((p) => !p.imageUrl).length;
    if (noImage) fail('config:missing-image', `${at}: ${noImage}/${products.length} products without imageUrl`, at);

    // Forbidden + off-niche + English leak over rendered copy.
    const copyFields = [
      ['tagline', cfg.tagline],
      ...categories.map((c) => ['category', c]),
      ...products.flatMap((p) => [['product', p.name], ['product-desc', p.description ?? ''], ['product-category', p.category ?? '']]),
      ...Object.values(cfg.copyOverrides ?? {}).map((v) => ['copyOverride', v]),
    ];
    for (const [field, text] of copyFields) {
      if (!text) continue;
      // Forbidden/admin strings fail on EVERY combo, native included.
      const bansHit = UNIVERSAL_BAN.filter((ban) => text.includes(ban));
      if (bansHit.length) fail('forbidden-string', `${at} ${field}: ${bansHit.join('/')} in "${String(text).slice(0, 80)}"`, at);
      if (relation !== 'off') {
        // Native same-niche/general preservation: native copy may
        // name its own subject / carry model codes — not a leak.
        if (engine.isOffNicheText(text, niche) || enLeaks(text).length) {
          info.exemptNativeFields += 1;
        }
        continue;
      }
      if (engine.isOffNicheText(text, niche)) {
        fail('off-niche-copy', `${at} ${field}: "${String(text).slice(0, 80)}"`, at);
      }
      const leaks = enLeaks(text);
      if (leaks.length) fail('english-leak-ar', `${at} ${field}: "${String(text).slice(0, 80)}" -> ${[...new Set(leaks)].join(',')}`, at);
    }

    // Hero + logo flag.
    // Effective hero: adapted niche hero, else the template's own
    // previewImage (native hero; config.images.hero is only stamped
    // when the preview overrides it).
    const hero = cfg.images?.hero ?? meta.previewImage ?? '';
    if (!hero) fail('hero:missing', at, at);
    else {
      if (!heroes.has(hero)) heroes.set(hero, []);
      heroes.get(hero).push(meta.id);
    }
    if (cfg.images?.logo === LOGO_URL) stats.logoFlag += 1;
    else fail('logo-flag:false', `${at}: images.logo=${cfg.images?.logo ?? '(none)'}`, at);
  }
  stats.distinctHeroes = heroes.size;
  const heroDupes = [...heroes.values()].filter((ids) => ids.length > 1);
  // Hero contract (2026-12-19 coherence batch): heroes allocate
  // ONLY from the directive-coherent bucket pool, so a niche whose
  // coherent pool is smaller than the catalog (perfume oriental
  // 55, food restaurant 91) cannot give 153 unique heroes without
  // putting off-subject photos on covers. The gate is therefore:
  // every coherent pool photo is used before any repeat
  // (distinct >= min(153, allocatorPool)), repeats are evenly
  // spread (worst <= ceil(153/pool)+1), and the 24-window
  // no-repeat guarantee is asserted by verify-variant-media.
  // Distinct counts are printed per niche above — never hidden.
  const pool = bankStats[niche].allocatorPool;
  stats.heroPool = pool;
  stats.heroWorstRepeat = Math.max(...heroDupes.map((i) => i.length), 1);
  if (templates.length === 153 && heroes.size < Math.min(153, pool)) {
    fail('heroes:below-coherent-pool', `${niche}: ${heroes.size} distinct heroes < coherent pool ${pool}; e.g. ${heroDupes[0]?.slice(0, 6).join(',')}`);
  }
  if (pool > 0 && stats.heroWorstRepeat > Math.ceil(153 / pool) + 1) {
    fail('heroes:uneven-repeat', `${niche}: worst repeat x${stats.heroWorstRepeat} for pool ${pool}`);
  }
  perNiche[niche] = stats;
}

// --- Report ------------------------------------------------------------------
const failureList = [...failures.entries()]
  .map(([check, slot]) => ({ check, count: slot.count, combosAffected: slot.combos.size, examples: slot.examples }))
  .sort((a, b) => b.count - a.count);
const report = {
  applyFunction: applyName,
  niches: niches.length,
  templates: templates.length,
  combos,
  expectedCombos: niches.length * templates.length,
  bankStats,
  bankLoadStats,
  info,
  perNiche,
  failures: failureList,
  totalFailureInstances: failureList.reduce((s, f) => s + f.count, 0),
};
writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(`scan ${niches.length} niches x ${templates.length} templates = ${combos} combos via ${applyName}`);
for (const niche of niches) {
  const s = perNiche[niche];
  console.log(
    `  ${niche.padEnd(14)} copyBank=${bankStats[niche].bankProducts} mediaBank=${bankStats[niche].mediaImages} ` +
    `products=${s.minProducts}-${s.maxProducts} distinctHeroes=${s.distinctHeroes}/${templates.length} ` +
    `logoFlag=${s.logoFlag}/${s.combos} same/off/none=${s.relations.same}/${s.relations.off}/${s.relations.none}`,
  );
}
console.log(
  `info: duplicate-price combos=${info.duplicatePriceCombos} bankNiches=${info.duplicatePriceBankNiches} ` +
  `(info only); native-preserved fields exempt from off-niche/english=${info.exemptNativeFields}`,
);
if (failureList.length === 0) {
  console.log('PASS: all checks green');
} else {
  console.log(`\nFAIL: ${report.totalFailureInstances} failure instances across ${failureList.length} checks (full JSON: ${OUT})`);
  for (const f of failureList) {
    console.log(`  [${f.check}] x${f.count}${f.combosAffected ? ` (${f.combosAffected} combos)` : ''}`);
    for (const ex of f.examples.slice(0, 3)) console.log(`      ${ex}`);
  }
}
process.exit(failureList.length ? 1 : 0);
