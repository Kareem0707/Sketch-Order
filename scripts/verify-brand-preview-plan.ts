// Integration G proof (2026-12-19): planner-plan cross-worker gaps.
//   - context normalize/persist whitelist + provenance + purge on
//     niche switch (fresh plan in same commit survives, merchant
//     variantsOverride survives);
//   - plan copy resolution: Special plans + archetype families;
//   - variant decision into VariantPolicy (manual-off hides even
//     fashion, explicit food portions وسط/كبير, auto-off domain
//     variants survive) + source sizes (no M/L/XL off apparel);
//   - registry/merge exact per-product image buckets;
//   - custom-media allocation across templates with bank backfill.
// Run: npm run verify:plan-integration
import { readFileSync } from 'node:fs';
import {
  archetypeFamilyForTemplate,
  customMediaForTemplate,
  normalizeBrandPreviewPlanFields,
  planCopyForTemplate,
  planVariantSizes,
  ARCHETYPE_FAMILY_IDS,
  SPECIAL_PLAN_TEMPLATE_IDS,
} from '../src/lib/brandPreviewPlan';
import { variantPolicyFor } from '../src/utils/variantPolicy';
import {
  getBrandPreviewSnapshot,
  updateBrandPreview,
  clearBrandPreview,
} from '../src/context/GlobalBrandPreviewContext';
import {
  ensureNicheEngineLoaded,
  mergePreviewProductsLite,
  nicheUrlsForTemplateLite,
} from '../src/lib/brandPreviewRegistry';
import { applyBrandPreviewToConfig } from '../src/utils/mergeBrandPreview';
import type { CustomProduct, CustomStoreConfig } from '../src/types';
import { buildFallbackPlan, customBriefProfile } from '../api/_lib/brand-preview-planner';
import { analyzeNicheLocally } from '../src/utils/nicheMediaEngine';

let failures = 0;
const check = (name: string, cond: boolean, detail = '') => {
  if (!cond) {
    failures += 1;
    console.error(`FAIL ${name} ${detail}`);
  } else console.log(`ok ${name}`);
};
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, JSON.stringify(got) === JSON.stringify(want),
    `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);

const planFixture = (baseNiche = 'food') => ({
  variantDecision: {
    enabled: true,
    mode: 'manual-on',
    appliesTo: 'generic',
    reasonAr: 'فعّلتَ الأحجام يدويًا.',
    axes: [{ nameAr: 'الحجم', values: ['وسط', 'كبير'] }],
    junkKey: 'drop-me',
  },
  mediaDirective: {
    heroQuery: 'gourmet burger dark background',
    productQueries: ['burger close up', 'women eating burger'],
    lifestyleQuery: 'restaurant interior warm light',
    orientation: 'landscape',
    avoid: ['women'],
    peoplePolicy: 'no-women',
    queries: [
      { purpose: 'hero', query: 'gourmet burger dark background', orientation: 'landscape' },
      { purpose: 'product', query: 'smash burger fries', orientation: 'any' },
    ],
  },
  customNiche: {
    labelAr: 'برجر سماش حرفي',
    labelEn: 'Craft smash burgers',
    pillAr: 'برجر سماش',
    isCustom: true,
    baseNiche,
    baseSubStyle: 'culinary_dark',
    briefOverrodeSelection: false,
  },
  imageSearchQueries: ['gourmet burger dark background', 'smash burger fries'],
  specialTemplatePlans: SPECIAL_PLAN_TEMPLATE_IDS.map((id) => ({
    templateId: id,
    heroTitle: `عنوان ${id}`,
    subtitle: `وصف ${id} لبرجر سماش`,
    announcement: 'الدفع عند الاستلام',
    ctaAr: 'اطلب دلوقتي',
    widgetCopy: { 'hero-cta': 'اطلب دلوقتي', 'ticker-marquee': 'برجر سماش — جديدنا وصل', bogus: 'x' },
    overlay: 'dark-gradient',
    mediaQuery: 'burger dark',
  })),
  archetypeCopyVariants: ARCHETYPE_FAMILY_IDS.map((familyId) => ({
    familyId,
    angle: 'hero',
    heroTitle: `هيرو ${familyId}`,
    subtitle: `سبتايتل ${familyId}`,
    ctaAr: 'اطلب دلوقتي',
    announcement: 'توصيل سريع',
  })),
  categories: ['برجر', 'كومبو'],
  products: [{ title: 'برجر سماش', price: 220, category: 'برجر', description: 'لحم بقري' }],
  evil: '<script>alert(1)</script>',
});

// --- Whitelist normalize ---------------------------------------------------
{
  const fields = normalizeBrandPreviewPlanFields({
    brandPreviewPlan: planFixture(),
    variantsOverride: true,
    hacker: 'x',
  });
  check('plan normalized', Boolean(fields.brandPreviewPlan));
  eq('specials 10', fields.specialTemplatePlans?.length, 10);
  eq('archetypes 16', fields.archetypeCopyVariants?.length, 16);
  check('junk keys dropped',
    !JSON.stringify(fields).includes('drop-me') &&
    !JSON.stringify(fields).includes('evil') &&
    !JSON.stringify(fields).includes('bogus'));
  check('women query dropped',
    !JSON.stringify(fields.mediaDirective).includes('women eating'));
  eq('variantsEnabled derived', fields.variantsEnabled, true);
  eq('customNicheLabel mirrored', fields.customNicheLabel, 'برجر سماش حرفي');
  const flatOnly = normalizeBrandPreviewPlanFields({
    variantDecision: planFixture().variantDecision,
    customNiche: planFixture().customNiche,
    mediaDirective: planFixture().mediaDirective,
  });
  check('flat fields synthesize plan', Boolean(flatOnly.brandPreviewPlan));
  const manualOff = normalizeBrandPreviewPlanFields({
    brandPreviewPlan: planFixture('fashion'),
    variantsOverride: false,
  });
  eq('override wins enabled', manualOff.variantsEnabled, false);
}

// --- Plan copy resolution --------------------------------------------------
{
  const fields = normalizeBrandPreviewPlanFields({
    brandPreviewPlan: planFixture(),
  });
  const special = planCopyForTemplate(fields, 'inferno');
  eq('special plan copy', [special?.source, special?.heroTitle], ['special', 'عنوان inferno']);
  eq('special widget copy', special?.widgetCopy['ticker-marquee'], 'برجر سماش — جديدنا وصل');
  const arch = planCopyForTemplate(fields, 'some-template', 'menu-list');
  eq('archetype copy', [arch?.source, arch?.heroTitle], ['archetype', 'هيرو menu-list']);
  const families = new Set<string>();
  for (const layoutFamily of ['classic', 'editorial', 'gallery', 'market', 'menu', 'lookbook']) {
    for (const heroAxis of ['full-bleed', 'split', 'banner', 'dark', 'slider', 'none']) {
      for (let i = 0; i < 40; i += 1) {
        families.add(archetypeFamilyForTemplate({
          templateId: `tpl-${layoutFamily}-${heroAxis}-${i}`,
          layoutFamily,
          heroAxis,
          productsAxis: layoutFamily === 'menu' ? 'menu-list' : 'grid-2',
          dark: i % 3 === 0,
        }));
      }
    }
  }
  check('all 16 families reachable', families.size === 16,
    `${families.size}: ${[...families].join(',')}`);
}

// --- Variant decision -> policy + source sizes -----------------------------
{
  const foodDecision = {
    enabled: true, mode: 'manual-on' as const, appliesTo: 'generic',
    axes: [{ nameAr: 'الحجم', values: ['وسط', 'كبير'] }],
  };
  const burger = { name: 'برجر سماش', category: 'برجر', sizes: [] as string[] };
  eq('explicit food portions',
    variantPolicyFor(burger, { niche: 'food', decision: foodDecision }).options,
    ['وسط', 'كبير']);
  eq('food portion kind',
    variantPolicyFor(burger, { niche: 'food', decision: foodDecision }).kind,
    'portion');
  const hoodie = { name: 'هودي أوفر سايز', category: 'هوديز', sizes: ['M', 'L', 'XL'] };
  eq('manual-off hides fashion',
    variantPolicyFor(hoodie, {
      niche: 'fashion',
      decision: { enabled: false, mode: 'manual-off', axes: [] },
    }).showSelector,
    false);
  eq('override false hides fashion',
    variantPolicyFor(hoodie, { niche: 'fashion', variantsOverride: false }).options,
    []);
  eq('auto-off perfume volume survives',
    variantPolicyFor(
      { name: 'عطر عود', category: 'عود', sizes: ['50مل', '100مل'] },
      { niche: 'perfume', decision: { enabled: false, mode: 'auto', axes: [] } },
    ).options,
    ['50مل', '100مل']);
  eq('source sizes food decision',
    planVariantSizes({
      fields: { variantDecision: { ...foodDecision, appliesTo: 'generic' as const, reasonAr: '' } },
      niche: 'food',
    }),
    ['وسط', 'كبير']);
  eq('source sizes non-apparel no injection',
    planVariantSizes({ fields: {}, niche: 'electronics', existingSizes: ['M', 'L', 'XL'] }),
    []);
  eq('source sizes manual-off fashion',
    planVariantSizes({ fields: { variantsOverride: false }, niche: 'fashion' }),
    []);
  eq('source sizes apparel defaults',
    planVariantSizes({ fields: {}, niche: 'fashion' }),
    ['S', 'M', 'L', 'XL']);
}

// --- Context persist / provenance / purge ----------------------------------
{
  await clearBrandPreview();
  updateBrandPreview({
    niche: 'food',
    subStyle: 'culinary_dark',
    smartComplete: true,
    variantsOverride: true,
    brandPreviewPlan: planFixture() as never,
    customMediaImages: [
      { id: 'a', provider: 'pexels', url: 'https://images.pexels.com/photos/1/x.jpeg' },
    ],
    customMediaMeta: {
      cacheKey: 'cm-test-1', source: 'providers', cached: false,
      backfilled: 0, count: 1, fetchedAt: 1,
    },
  } as never);
  let snap = getBrandPreviewSnapshot();
  check('context persists plan', snap.data.specialTemplatePlans?.length === 10);
  eq('context pill', snap.data.customNiche?.pillAr, 'برجر سماش');
  eq('provenance plan ai_auto', snap.data.fieldSources?.brandPreviewPlan, 'ai_auto');
  eq('provenance override user', snap.data.fieldSources?.variantsOverride, 'user');
  eq('context variantsEnabled', snap.data.variantsEnabled, true);

  // Niche switch without fresh plan: plan + media purged, override stays.
  updateBrandPreview({ niche: 'fashion', subStyle: 'streetwear_oversized' });
  snap = getBrandPreviewSnapshot();
  check('switch purges plan', snap.data.brandPreviewPlan === undefined);
  check('switch purges custom media', snap.data.customMediaImages === undefined);
  check('switch purges decision', snap.data.variantDecision === undefined);
  eq('switch keeps override', snap.data.variantsOverride, true);
  eq('switch re-derives enabled', snap.data.variantsEnabled, true);

  // Fresh plan in the same commit as the switch survives.
  updateBrandPreview({
    niche: 'food',
    subStyle: 'culinary_dark',
    brandPreviewPlan: planFixture() as never,
  } as never);
  snap = getBrandPreviewSnapshot();
  check('fresh plan survives switch', snap.data.brandPreviewPlan !== undefined);
  eq('fresh plan pill', snap.data.customNiche?.pillAr, 'برجر سماش');
  await clearBrandPreview();
}

// --- Custom media allocation + bank backfill -------------------------------
{
  const images = Array.from({ length: 12 }, (_, i) => ({
    id: `img-${i}`,
    provider: 'pexels',
    url: `https://images.pexels.com/photos/${1000 + i}/x.jpeg`,
  }));
  const a = customMediaForTemplate({
    images, templateSlug: 'inferno', productCount: 20,
    backfill: {
      hero: 'https://bank.example/hero.jpg',
      secondary: 'https://bank.example/sec.jpg',
      products: Array.from({ length: 20 }, (_, i) => `https://bank.example/${i}.jpg`),
    },
  });
  check('custom hero leads', a.hero?.includes('pexels.com') === true);
  eq('allocation products 20', a.products.length, 20);
  check('allocation distinct',
    new Set([a.hero, a.secondary, ...a.products]).size === 22);
  check('bank backfills tail',
    a.products.some((url) => url.includes('bank.example')));
  const b = customMediaForTemplate({ images, templateSlug: 'monolith', productCount: 6 });
  check('neighbour templates differ', a.hero !== b.hero);
}

// --- Registry/merge exact product image + sizes ----------------------------
{
  const engine = await ensureNicheEngineLoaded('food');
  check('engine loaded', Boolean(engine));
  if (engine) {
    const bank = JSON.parse(readFileSync('src/data/niche-media/food.json', 'utf8'));
    engine.registerNicheMediaBank('food', bank);
    const bucketOf = (url: string) =>
      bank.images.find((img: { url: string }) => img.url === url)?.subBucket;
    const preview = {
      productMergeMode: 'prepend' as const,
      updatedAt: 1,
      niche: 'food' as const,
      subStyle: 'culinary_dark' as const,
      smartComplete: true,
      variantDecision: {
        enabled: true, mode: 'manual-on' as const, appliesTo: 'generic' as const,
        reasonAr: '', axes: [{ nameAr: 'الحجم', values: ['وسط', 'كبير'] }],
      },
      products: [
        { id: 'p1', title: 'برجر سماش دبل', price: 250, category: 'برجر' },
        { id: 'p2', title: 'كيك شوكولاتة', price: 180, category: 'حلويات' },
        { id: 'p3', title: 'قهوة مختصة بن', price: 320, category: 'قهوة' },
      ],
    };
    const templateProducts: CustomProduct[] = Array.from({ length: 20 }, (_, i) => ({
      id: `tpl-${i}`, name: `منتج قالب ${i}`, price: 100 + i,
      category: 'عام', imageUrl: `https://native.example/${i}.jpg`,
      sizes: ['M', 'L', 'XL'],
    }));
    const merged = mergePreviewProductsLite(
      templateProducts, preview as never, {}, 'https://native.example/hero.jpg',
      'inferno', 'off',
    );
    const burgerRow = merged.find((row) => row.id === 'brand-preview-p1');
    const cakeRow = merged.find((row) => row.id === 'brand-preview-p2');
    check('exact burger bucket', bucketOf(burgerRow?.imageUrl ?? '') === 'restaurant_meals',
      `${burgerRow?.imageUrl} bucket=${bucketOf(burgerRow?.imageUrl ?? '')}`);
    check('exact cake bucket', bucketOf(cakeRow?.imageUrl ?? '') === 'bakery_desserts',
      `${cakeRow?.imageUrl} bucket=${bucketOf(cakeRow?.imageUrl ?? '')}`);
    eq('merged food sizes from decision', burgerRow?.sizes, ['وسط', 'كبير']);
    check('no M/L/XL anywhere in food merge',
      merged.every((row) => !(row.sizes ?? []).some((s) => ['M', 'L', 'XL'].includes(s))));

    // Custom media leads hero across templates, bank backfills products.
    const withCustom = {
      ...preview,
      customMediaImages: Array.from({ length: 8 }, (_, i) => ({
        id: `c-${i}`, provider: 'pexels',
        url: `https://images.pexels.com/photos/${2000 + i}/x.jpeg`,
      })),
    };
    const urlsA = nicheUrlsForTemplateLite('inferno', withCustom as never, { products: {} }, 'off');
    const urlsB = nicheUrlsForTemplateLite('monolith', withCustom as never, { products: {} }, 'off');
    check('custom hero per template',
      Boolean(urlsA.hero?.includes('pexels.com')) && urlsA.hero !== urlsB.hero);
    eq('custom+bank products 40', urlsA.products.length, 40);

    // Full merge carries plan fields into config.
    const config = {
      storeName: 'متجر', tagline: 'وصف', niche: 'food', templateId: 'inferno',
      accentColor: '#111111', customDomain: '', currency: 'EGP',
      whatsappNumber: '', governorate: 'القاهرة',
      sections: {}, categories: ['برجر'], products: templateProducts,
      images: { hero: 'https://native.example/hero.jpg' },
    } as unknown as CustomStoreConfig;
    const fields = normalizeBrandPreviewPlanFields({
      brandPreviewPlan: planFixture(), variantsOverride: true,
    });
    const mergedConfig = applyBrandPreviewToConfig(
      config,
      { ...preview, ...fields } as never,
      { products: {} },
    );
    eq('config carries decision', mergedConfig.variantDecision?.axes[0]?.values, ['وسط', 'كبير']);
    eq('config carries pill', mergedConfig.customNiche?.pillAr, 'برجر سماش');
    check('config carries plan', Boolean(mergedConfig.brandPreviewPlan));
  }
}

// --- Anime keychains brief beats stale fashion selection (2026-12-19) ---
{
  const brief = 'بيع ميداليات باشكال انمي';
  const analysis = analyzeNicheLocally({ storeName: 'Souq360', description: brief });
  eq('anime brief classifies handmade', analysis.niche, 'handmade');
  check('anime profile detected', Boolean(customBriefProfile(brief)));
  const plan = buildFallbackPlan(
    { ...analysis, niche: 'handmade', subStyle: 'artisan_craft' },
    {
      storeName: 'Souq360', brief, selectedNiche: 'fashion',
      selectedSubStyle: 'streetwear_oversized', merchantCategories: [],
      merchantProductTitles: [], lang: 'ar', variantsOverride: null,
      briefOverrodeSelection: true,
    },
  );
  eq('anime label', plan.customNiche.labelAr, 'ميداليات وإكسسوارات أنمي');
  eq('anime variants off', plan.variantDecision.enabled, false);
  check('anime products 18', plan.products.length === 18);
  check('anime products no fashion',
    !JSON.stringify(plan.products).match(/هودي|تيشيرت|بنطلون/));
  check('anime queries keychain',
    plan.imageSearchQueries.every((q) => /anime|keychain|enamel|figurine/.test(q)));
  check('anime categories', plan.categories.includes('ميداليات أكريليك'));
}

if (failures > 0) {
  console.error(`verify-brand-preview-plan: ${failures} FAILURES`);
  process.exit(1);
}
console.log('verify-brand-preview-plan: ALL PASS');
