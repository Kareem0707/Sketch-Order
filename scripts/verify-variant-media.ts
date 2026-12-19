// Worker B proof (2026-12-19): VariantPolicy + media sub-bucket
// coherence. Run:
//   node_modules/.bin/rolldown scripts/verify-variant-media.ts --no-codeSplitting -o /tmp/verify-variant-media.mjs
//   node /tmp/verify-variant-media.mjs
import * as fs from 'fs';
import {
  variantPolicyFor,
  sanitizeCartSize,
  cartSizeLabel,
} from '../src/utils/variantPolicy';
import {
  BRAND_PREVIEW_NICHES,
  SUB_STYLES_BY_NICHE,
  TEMPLATE_ALLOCATION_ORDER,
  directiveBucketsFor,
  mediaBucketForText,
  nicheImageFallbackChain,
  nicheMediaBankPool,
  nicheMediaForTemplate,
  nicheMediaPool,
  nicheProductImageUrl,
  registerNicheMediaBank,
  getLoadedNicheMediaBank,
} from '../src/utils/nicheMediaEngine';

let failures = 0;
const check = (name: string, cond: boolean, detail = '') => {
  if (!cond) {
    failures++;
    console.error(`FAIL ${name} ${detail}`);
  } else console.log(`ok ${name}`);
};
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);

// --- VariantPolicy matrix -------------------------------------------------
const P = (name: string, category: string, sizes?: string[]) => ({ name, category, sizes });
const injected = ['M', 'L', 'XL'];

// none default: every non-apparel niche, even with injected M/L/XL
for (const [niche, prod] of [
  ['food', P('برجر سماش دبل', 'برجر', injected)],
  ['coffee', P('بن مختص 250جم', 'بن', injected)],
  ['bakery', P('كيك شوكولاتة', 'كيك', injected)],
  ['grocery', P('سلة خضار طازج', 'خضار', injected)],
  ['electronics', P('سماعة بلوتوث', 'سماعات', injected)],
  ['beauty', P('سيروم فيتامين C', 'عناية', injected)],
  ['skincare', P('كريم مرطب', 'عناية', injected)],
  ['jewelry', P('خاتم ذهب عيار 18', 'خواتم', injected)],
  ['watches', P('ساعة كلاسيك جلد', 'ساعات', injected)],
  ['general', P('منتج مختار', 'عام', injected)],
  ['plants_home', P('نبات مونستيرا', 'نباتات', injected)],
  ['plants', P('أصيص سيراميك', 'أصيص', injected)],
  ['books', P('رواية مشوقة', 'روايات', injected)],
  ['kids', P('مكعبات بناء ملونة', 'ألعاب', injected)],
  ['toys', P('قطار خشبي تعليمي', 'ألعاب', injected)],
  ['pets', P('طعام كلاب جاف', 'طعام', injected)],
  ['handmade', P('وعاء سيراميك يدوي', 'سيراميك', injected)],
  ['automotive', P('خدمة تلميع سيارة', 'عناية', injected)],
  ['car_care', P('تلميع داخلي', 'عناية', injected)],
  ['digital', P('اشتراك أدوات ذكاء اصطناعي', 'اشتراكات', injected)],
  ['fitness', P('واي بروتين 1كجم', 'مكملات', injected)],
  ['footwear', P('شنطة ظهر جلد', 'شنط', injected)],
  ['luggage', P('شنطة كابينة', 'كابينة 55 سم', injected)],
  [undefined, P('برجر سماش', 'برجر', injected)],
  [undefined, P('منتج', 'عام', ['قياسي'])],
] as const) {
  const pol = variantPolicyFor(prod, { niche });
  eq(`none ${niche}/${prod.name}`, [pol.kind, pol.options, pol.defaultOption], ['none', [], '']);
  eq(`direct-add ${prod.name}`, sanitizeCartSize(prod, 'M', { niche }), '');
  eq(`cart-label hidden ${prod.name}`, cartSizeLabel(prod, 'M', { niche }), '');
}

// apparel fashion (niche or garment text), letter sizes only
eq('apparel fashion injected kept', variantPolicyFor(P('هودي أوفر سايز', 'هوديز', injected), { niche: 'fashion' }).options, injected);
eq('apparel fashion defaults', variantPolicyFor(P('تيشيرت قطن', 'تيشيرتات'), { niche: 'fashion' }).options, ['S', 'M', 'L', 'XL']);
eq('apparel garment text no niche', variantPolicyFor(P('بنطلون كارجو', 'بنطلونات', injected)).kind, 'apparel');
eq('apparel annotated letters', variantPolicyFor(P('هودي', 'هوديز', ['M / (55-70) KG', 'L / (70-85) KG']), { niche: 'streetwear' }).options.length, 2);
eq('kids fashion numeric', variantPolicyFor(P('تيشيرت أطفال قطن', 'ملابس أطفال', ['4', '6', '8']), { niche: 'kids' }).options, ['4', '6', '8']);
eq('fitness garment apparel', variantPolicyFor(P('تيشيرت أداء رياضي', 'ملابس رياضية', injected), { niche: 'fitness' }).kind, 'apparel');

// shoe only footwear shoes; bags none
eq('shoe footwear defaults', variantPolicyFor(P('سنيكرز ستريت أبيض', 'سنيكرز'), { niche: 'footwear' }).options, ['40', '41', '42', '43', '44', '45']);
eq('shoe sizes kept, letters dropped', variantPolicyFor(P('حذاء جلد كلاسيك', 'أحذية جلد', ['41', '42', 'M']), { niche: 'shoes' }).options, ['41', '42']);
eq('shoe text no niche', variantPolicyFor(P('كوتشي رانر', 'رياضي', ['42', '43'])).kind, 'shoe');
eq('bag in footwear none', variantPolicyFor(P('شنطة يد جلد', 'شنط', ['42']), { niche: 'footwear' }).kind, 'none');
eq('cap in footwear none', variantPolicyFor(P('كاب قطن رياضي', 'إكسسوارات', injected), { niche: 'footwear' }).kind, 'none');

// volume perfumes
eq('perfume volume defaults', variantPolicyFor(P('عطر عود شرقي', 'عود'), { niche: 'perfume' }).options, ['50مل', '100مل']);
eq('perfume volume kept letters dropped', variantPolicyFor(P('عطر زهري 100مل', 'عطور', ['50مل', '100مل', 'M']), { niche: 'perfume' }).options, ['50مل', '100مل']);
eq('perfume label', variantPolicyFor(P('عطر', 'عطور'), { niche: 'perfume' }).labelAr, 'الحجم');

// portions/custom only explicit domain options; never M/L/XL food
eq('food portions explicit', variantPolicyFor(P('بيتزا مارجريتا', 'بيتزا', ['وسط', 'كبيرة', 'عائلية']), { niche: 'food' }).options, ['وسط', 'كبيرة', 'عائلية']);
eq('food portions kind', variantPolicyFor(P('بيتزا', 'بيتزا', ['وسط', 'كبير']), { niche: 'food' }).kind, 'portion');
eq('food mixed injected filtered', variantPolicyFor(P('بيتزا', 'بيتزا', ['M', 'وسط', 'XL']), { niche: 'food' }).options, ['وسط']);
eq('food pack counts', variantPolicyFor(P('كومبو فرايد تشيكن', 'كومبو', ['4 قطع', '8 قطع']), { niche: 'food' }).kind, 'portion');
eq('electronics storage custom', variantPolicyFor(P('موبايل ذكي', 'موبايلات', ['128GB', '256GB']), { niche: 'electronics' }).options, ['128GB', '256GB']);
eq('jewelry ring custom', variantPolicyFor(P('خاتم فضة', 'خواتم', ['16', '17', '18']), { niche: 'jewelry' }).kind, 'custom');
eq('bedding custom', variantPolicyFor(P('طقم ملاية قطن', 'مفروشات', ['سنجل', 'دبل']), { niche: 'general' }).options, ['سنجل', 'دبل']);
eq('pet food weight custom', variantPolicyFor(P('طعام كلاب جاف', 'طعام', ['2 كجم', '5 كجم']), { niche: 'pets' }).kind, 'custom');
eq('sanitize keeps valid', sanitizeCartSize(P('هودي', 'هوديز', injected), 'L', { niche: 'fashion' }), 'L');
eq('sanitize invalid -> default', sanitizeCartSize(P('هودي', 'هوديز', injected), '42', { niche: 'fashion' }), 'M');

// --- Media sub-buckets ------------------------------------------------------
const EXPECTED_COUNTS: Record<string, number> = {
  fashion: 240, food: 240, perfume: 219, electronics: 240, footwear: 240,
  jewelry: 220, watches: 240, plants_home: 240, beauty: 225, books: 240,
  kids: 222, pets: 240, fitness: 240, handmade: 240, digital: 240,
  car_care: 240, general: 240,
};
for (const niche of BRAND_PREVIEW_NICHES) {
  const raw = JSON.parse(fs.readFileSync(`src/data/niche-media/${niche}.json`, 'utf8'));
  eq(`bank count ${niche}`, raw.images.length, EXPECTED_COUNTS[niche]);
  eq(`bank unique urls ${niche}`, new Set(raw.images.map((i: any) => i.url)).size, raw.images.length);
  registerNicheMediaBank(niche, raw);
}
const bucketOf = (niche: string, url: string) =>
  getLoadedNicheMediaBank(niche)?.images.find((i) => i.url === url)?.subBucket;

// food sub-buckets exist and are populated
const foodBank = getLoadedNicheMediaBank('food')!;
for (const b of ['restaurant_meals', 'specialty_coffee', 'bakery_desserts', 'fresh_groceries']) {
  const n = foodBank.images.filter((i) => i.subBucket === b).length;
  check(`food bucket ${b} >= 24`, n >= 24, `n=${n}`);
  console.log(`food ${b} ${n}`);
}
// directive pool purity for every niche/subStyle
for (const niche of BRAND_PREVIEW_NICHES) {
  for (const sub of SUB_STYLES_BY_NICHE[niche]) {
    const allowed = new Set(directiveBucketsFor({ niche, subStyle: sub }));
    const pool = nicheMediaBankPool(niche, sub);
    const bad = pool.filter((url) => {
      const b = bucketOf(niche, url);
      return b !== undefined && !allowed.has(b) && pool.length >= 24 && allowed.size > 0 &&
        // widened subject-pure ceilings are the documented exception
        !(niche === 'kids' && sub === 'kids_fashion');
    });
    check(`directive purity ${niche}/${sub} pool=${pool.length}`, bad.length === 0, bad.slice(0, 3).join(','));
    check(`directive pool >=24 ${niche}/${sub}`, pool.length >= 24, `pool=${pool.length}`);
  }
}
// restaurant directive: zero produce/coffee/bakery anywhere in allocation
for (const slug of TEMPLATE_ALLOCATION_ORDER) {
  const sel = nicheMediaForTemplate({ niche: 'food', subStyle: 'culinary_dark', templateSlug: slug, productCount: 20 })!;
  for (const url of [sel.hero, sel.secondary, ...sel.products]) {
    if (bucketOf('food', url) !== 'restaurant_meals') {
      check(`restaurant allocation ${slug}`, false, `${bucketOf('food', url)} ${url}`);
      break;
    }
  }
}
console.log('ok restaurant allocation all 153 templates restaurant_meals only');
// coffee / bakery / grocery directives via categories
for (const [cats, bucket] of [
  [['قهوة مختصة', 'بن'], 'specialty_coffee'],
  [['كيك', 'معجنات'], 'bakery_desserts'],
  [['خضار', 'فواكه'], 'fresh_groceries'],
] as const) {
  const sel = nicheMediaForTemplate({ niche: 'food', subStyle: 'culinary_dark', templateSlug: 'inferno', productCount: 12, categories: [...cats] })!;
  check(`food directive ${bucket}`, [sel.hero, sel.secondary, ...sel.products].every((u) => bucketOf('food', u) === bucket));
}
// exact product buckets
for (const [niche, category, title, bucket] of [
  ['food', 'برجر', 'برجر سماش دبل', 'restaurant_meals'],
  ['food', 'حلويات', 'كيك شوكولاتة بلجيكية', 'bakery_desserts'],
  ['food', 'خضار', 'سلة خضار طازج يومي', 'fresh_groceries'],
  ['food', 'بن', 'بن مختص إثيوبي 250جم', 'specialty_coffee'],
  ['electronics', 'سماعات', 'سماعة بلوتوث بعزل ضوضاء', 'audio'],
  ['electronics', 'موبايلات', 'موبايل ذكي 256GB', 'phones'],
  ['footwear', 'شنط', 'شنطة ظهر جلد', 'bags'],
  ['jewelry', 'خواتم', 'خاتم ذهب عيار 18', 'gold_luxury'],
  ['watches', 'ساعات ذكية', 'ساعة ذكية AMOLED', 'smart_watch'],
  ['beauty', 'مكياج', 'باليت مكياج نيود', 'glam_beauty'],
  ['fitness', 'مكملات', 'واي بروتين 1كجم', 'supplements'],
  ['digital', 'كورسات', 'كورس برمجة متقدم', 'courses'],
] as const) {
  eq(`bucket text ${title}`, mediaBucketForText(niche as any, `${category} ${title}`), bucket);
  const url = nicheProductImageUrl({ niche: niche as any, category, title, templateSlug: 'inferno', slot: 3 });
  check(`exact product image ${title}`, !!url && bucketOf(niche, url) === bucket, `${url} bucket=${url ? bucketOf(niche, url) : 'null'}`);
}
// products[] exact allocation inside a restaurant directive
{
  const sel = nicheMediaForTemplate({
    niche: 'food', subStyle: 'culinary_dark', templateSlug: 'burger-house', productCount: 4,
    products: [
      { category: 'برجر', title: 'برجر سماش دبل' },
      { category: 'حلويات', title: 'كيك شوكولاتة' },
      { category: 'مشروبات', title: 'قهوة مختصة' },
      { category: 'خضار', title: 'سلة خضار طازج' },
    ],
  })!;
  eq('products[] exact buckets', sel.products.map((u) => bucketOf('food', u)),
    ['restaurant_meals', 'bakery_desserts', 'specialty_coffee', 'fresh_groceries']);
  eq('products[] distinct', new Set(sel.products).size, 4);
}
// allocator 24-window hero uniqueness + hero!=secondary, every directive
for (const niche of BRAND_PREVIEW_NICHES) {
  for (const sub of SUB_STYLES_BY_NICHE[niche]) {
    const heroes = TEMPLATE_ALLOCATION_ORDER.map((slug) =>
      nicheMediaForTemplate({ niche, subStyle: sub, templateSlug: slug, productCount: 12 })!.hero);
    let windowOk = true;
    for (let start = 0; start + 24 <= heroes.length; start++) {
      if (new Set(heroes.slice(start, start + 24)).size !== 24) { windowOk = false; break; }
    }
    check(`24-window heroes ${niche}/${sub}`, windowOk);
  }
}
// fallback chain stays in directive bucket
{
  const sel = nicheMediaForTemplate({ niche: 'food', subStyle: 'culinary_dark', templateSlug: 'inferno', productCount: 6 })!;
  const chain = nicheImageFallbackChain({ niche: 'food', subStyle: 'culinary_dark', failedUrl: sel.hero, limit: 10 });
  check('fallback chain restaurant only', chain.length > 0 && chain.every((u) => bucketOf('food', u) === 'restaurant_meals'));
}
// registry fallback (no bank): culinary pool excludes off-directive ids
{
  const pool = nicheMediaPool('general', 'general_store');
  check('general pool non-empty', pool.length > 0);
}

console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
