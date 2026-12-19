// Modules 2+3 proof (2026-12-19): garment pools, 24-window unique
// allocator, 24-tone copy bank, off-niche purge.
//
// Run:
//   node_modules/.bin/rolldown scripts/verify-niche-media-copy.ts -o /tmp/verify-niche-media-copy.mjs
//   node /tmp/verify-niche-media-copy.mjs
//
// Exit 0 only when every check passes; failures print exact windows.

import {
  BRAND_PREVIEW_NICHES,
  COPY_TONES,
  NICHE_MEDIA_REGISTRY,
  SUB_STYLES_BY_NICHE,
  TEMPLATE_ALLOCATION_ORDER,
  FASHION_GARMENT_BUCKETS,
  FASHION_STANDALONE_IDS,
  adaptationOverrides,
  analyzeNicheLocally,
  fashionGarmentBucketForText,
  isOffNicheText,
  nicheMediaForTemplate,
  nicheMediaPool,
  sanitizeNicheAnalysis,
  smartCompleteSuggestions,
} from '../src/utils/nicheMediaEngine';

let failures = 0;
const fail = (msg: string): void => {
  failures += 1;
  console.error(`FAIL ${msg}`);
};

// --- Pool counts -----------------------------------------------------------
const METER_NATIVE = [5531551, 31510093, 10346849, 8217509, 3748221, 10326922, 14188881];
for (const niche of BRAND_PREVIEW_NICHES) {
  for (const sub of SUB_STYLES_BY_NICHE[niche]) {
    const pool = NICHE_MEDIA_REGISTRY[niche][sub] ?? [];
    console.log(`pool ${niche}/${sub} ${pool.length}`);
    if (new Set(pool).size !== pool.length) fail(`${niche}/${sub} duplicate ids in pool`);
    for (const id of METER_NATIVE) {
      if (pool.includes(id)) fail(`${niche}/${sub} contains Meter native ${id}`);
    }
  }
}
const fashionDistinct = new Set(
  Object.values(NICHE_MEDIA_REGISTRY.fashion).flat(),
).size;
console.log(`fashion garment distinct ${fashionDistinct}`);
if (fashionDistinct < 60) fail(`fashion garment pool ${fashionDistinct} < 60`);

// --- Allocator: 0 duplicate hero in any 24 consecutive templates ----------
const order = TEMPLATE_ALLOCATION_ORDER;
console.log(`allocation order ${order.length} templates`);
for (const niche of BRAND_PREVIEW_NICHES) {
  for (const sub of SUB_STYLES_BY_NICHE[niche]) {
    const heroes = order.map(
      (slug) =>
        nicheMediaForTemplate({ niche, subStyle: sub, templateSlug: slug, productCount: 12 })
          ?.hero ?? '',
    );
    const secondaries = order.map(
      (slug) =>
        nicheMediaForTemplate({ niche, subStyle: sub, templateSlug: slug, productCount: 12 })
          ?.secondary ?? '',
    );
    for (let start = 0; start + 24 <= order.length; start += 1) {
      const windowHeroes = heroes.slice(start, start + 24);
      if (new Set(windowHeroes).size !== 24) {
        fail(`${niche}/${sub} duplicate hero in window ${start}..${start + 23}`);
        break;
      }
      const poolSize = nicheMediaPool(niche, sub).length;
      if (poolSize >= 48) {
        const slots = [
          ...windowHeroes,
          ...secondaries.slice(start, start + 24),
        ];
        if (new Set(slots).size !== 48) {
          fail(`${niche}/${sub} hero/secondary slot duplicate in window ${start}`);
          break;
        }
      }
    }
    // Within-template: hero != secondary, products distinct + spare.
    for (const slug of order.slice(0, 24)) {
      const sel = nicheMediaForTemplate({
        niche,
        subStyle: sub,
        templateSlug: slug,
        productCount: 12,
      });
      if (!sel) {
        fail(`${niche}/${sub}/${slug} null selection`);
        continue;
      }
      if (sel.hero === sel.secondary) fail(`${niche}/${sub}/${slug} hero==secondary`);
      if (new Set(sel.products).size !== sel.products.length) {
        fail(`${niche}/${sub}/${slug} duplicate product photos`);
      }
      if (sel.products.includes(sel.hero) || sel.products.includes(sel.secondary)) {
        fail(`${niche}/${sub}/${slug} product repeats hero/secondary`);
      }
    }
  }
}
console.log('allocator windows checked: 130 windows x every niche/subStyle');

// --- Copy bank -------------------------------------------------------------
console.log(`tones ${COPY_TONES.length}`);
if (COPY_TONES.length !== 24) fail('tone count != 24');
for (const niche of BRAND_PREVIEW_NICHES) {
  const base = smartCompleteSuggestions(niche);
  console.log(
    `copy ${niche} tone=${base.tone} categories=${base.categories.length} products=${base.products.length}`,
  );
  if (base.products.length < 12) fail(`${niche} bank products ${base.products.length} < 12`);
  if (new Set(base.products.map((p) => p.title)).size !== base.products.length) {
    fail(`${niche} duplicate bank product titles`);
  }
  for (const product of base.products) {
    if (isOffNicheText(product.title, niche)) {
      fail(`${niche} bank product off-niche: ${product.title}`);
    }
    if (!product.description) fail(`${niche} bank product no description: ${product.title}`);
  }
  // Seeded uniqueness: headline + full copy set distinct in 24 windows.
  const headlines = order.map(
    (slug) => smartCompleteSuggestions(niche, undefined, slug).heroTitle,
  );
  const copySets = order.map((slug) => {
    const s = smartCompleteSuggestions(niche, undefined, slug);
    return `${s.tone}|${s.heroTitle}|${s.description}|${s.categories.join(',')}|${s.products
      .slice(0, 12)
      .map((p) => p.title)
      .join(',')}`;
  });
  for (let start = 0; start + 24 <= order.length; start += 1) {
    if (new Set(headlines.slice(start, start + 24)).size !== 24) {
      fail(`${niche} duplicate seeded headline in window ${start}`);
      break;
    }
    if (new Set(copySets.slice(start, start + 24)).size !== 24) {
      fail(`${niche} duplicate seeded copy set in window ${start}`);
      break;
    }
  }
}

// --- Off-niche purge + Gemini sanitize ------------------------------------
const dirty = sanitizeNicheAnalysis({
  niche: 'fashion',
  subStyle: 'streetwear_oversized',
  tone: 'street',
  heroTitle: 'أحلى بيتزا في المدينة',
  description: 'نباتات وكيبورد لكل بيت',
  categories: ['بيتزا', 'هوديز'],
  products: [
    { title: 'بيتزا مارجريتا', price: 200, category: 'أكل' },
    { title: 'نبات مونستيرا', price: 300, category: 'ديكور' },
    { title: 'كيبورد ميكانيكي', price: 900, category: 'إلكترونيات' },
    { title: 'هودي أوفر سايز', price: 850, category: 'هوديز' },
  ],
  confidence: 0.9,
});
if (!dirty) fail('sanitize returned null for fashion payload');
else {
  console.log(
    `sanitize fashion tone=${dirty.tone} hero="${dirty.heroTitle}" categories=${dirty.categories.join('/')} products=${dirty.products.length}`,
  );
  if (dirty.products.length !== 12) fail(`sanitize products ${dirty.products.length} != 12`);
  for (const product of dirty.products) {
    if (isOffNicheText(product.title, 'fashion')) {
      fail(`sanitize kept off-niche product ${product.title}`);
    }
  }
  if (isOffNicheText(dirty.heroTitle, 'fashion')) fail('sanitize kept off-niche hero');
  if (isOffNicheText(dirty.description, 'fashion')) {
    fail('sanitize kept off-niche description');
  }
  if (!dirty.products.some((p) => p.title === 'هودي أوفر سايز')) {
    fail('sanitize dropped on-niche Gemini product');
  }
}

const local = analyzeNicheLocally({
  storeName: 'SOUQ360',
  description: 'ملابس ستريت وير هودي أوفر سايز فاخر',
});
console.log(
  `local fashion niche=${local.niche} sub=${local.subStyle} tone=${local.tone} products=${local.products.length}`,
);
if (local.niche !== 'fashion') fail(`local classifier niche ${local.niche} != fashion`);
if (local.products.length < 12) fail('local analysis products < 12');

// --- Fashion bank 60/40 + garment buckets + adaptation (2026-12-19) ---
for (const sub of SUB_STYLES_BY_NICHE.fashion) {
  const pool = NICHE_MEDIA_REGISTRY.fashion[sub] ?? [];
  const standalone = pool.filter((id) => FASHION_STANDALONE_IDS.has(id)).length;
  const ratio = pool.length ? standalone / pool.length : 0;
  console.log(`fashion ${sub} standalone ${standalone}/${pool.length} = ${ratio.toFixed(2)}`);
  if (Math.abs(ratio - 0.6) > 0.02) fail(`fashion/${sub} standalone ratio ${ratio}`);
}
for (const [bucket, ids] of Object.entries(FASHION_GARMENT_BUCKETS)) {
  console.log(`bucket ${bucket} ${ids.length}`);
  if (ids.length < 20) fail(`bucket ${bucket} too small ${ids.length}`);
  if (new Set(ids).size !== ids.length) fail(`bucket ${bucket} duplicates`);
}
if (fashionGarmentBucketForText('هوديز وسويت شيرت') !== 'hoodies') fail('bucket label hoodies');
if (fashionGarmentBucketForText('تيشيرتات') !== 'tshirts') fail('bucket label tshirts');
if (fashionGarmentBucketForText('بنطلونات') !== 'pants') fail('bucket label pants');
const BAN = /(لوحة تحكم|إحصائيات ورسوم|The Perfect Bite|Brick Oven|72-hour Dough|عطر يطفو|تقنية بدقة هندسية|امشِ بسرعتك|الوقت يُقتنى|بودكاست|سكين كير|ألعاب أطفال|سموزي|عصائر|حتت البيت|بيتزا|برجر|دراجات جبلية|ساعات ذكية|سماعات)/i;
for (const id of TEMPLATE_ALLOCATION_ORDER) {
  const r = adaptationOverrides({
    templateSlug: id, niche: 'fashion', subStyle: 'streetwear_oversized',
    forceAll: true, storeName: 'SOUQ360',
    categories: ['تيشيرتات', 'هوديز', 'بنطلونات', 'الأكثر مبيعاً'],
  });
  if (!r.adapted) fail(`adaptation ${id} not adapted`);
  for (const [from, to] of Object.entries(r.copy)) {
    if (BAN.test(to)) fail(`adaptation ${id} replacement still banned: ${from} -> ${to}`);
  }
}
console.log('adaptation 153 templates mapped, replacements ban-free');

console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
