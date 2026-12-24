// Sketch Order — deterministic brand-preview PLANNER.
//
// Turns the merchant brief + local niche classification into a full
// BrandPreviewPlan (src/data/template-blueprints.ts): variantDecision,
// mediaDirective + image search queries, custom niche label/pill,
// 10 specialTemplatePlans, 24+ archetypeCopyVariants, 4 categories,
// 16-20 products. Fully deterministic and local: no external model,
// no API key, no network call.
//
// Policy (non-negotiable, enforced here):
//   - merchant brief is PRIMARY; a manually selected niche is only a
//     hint and loses whenever the brief says something else;
//   - variants auto-ON for apparel/footwear, auto-OFF otherwise;
//     the merchant's explicit toggle overrides both;
//   - no women/female-model imagery, modest clothing only, no real
//     brands/trademarks, no URLs in copy, banned label never used;
//   - prices 50..50000 EGP, compareAt only above price;
//   - hero/subtitle copy respects each blueprint's word/char budget.
import {
  SPECIAL_BLUEPRINTS,
  STANDARD_FAMILY_BLUEPRINTS,
  defaultVariantDecision,
  type ArchetypeCopyVariant,
  type BrandPreviewPlan,
  type CustomNiche,
  type ImageSearchQuery,
  type MediaDirective,
  type PlannerProduct,
  type SpecialTemplatePlan,
  type TemplateBlueprint,
  type VariantDecision,
} from '../../src/data/template-blueprints.ts';
import {
  normalizeNicheText,
  smartCompleteSuggestions,
  type BrandPreviewNiche,
  type NicheAnalysis,
} from '../../src/utils/nicheMediaEngine.ts';

export interface MerchantPlannerInput {
  storeName: string;
  /** Merchant brief (primary signal). */
  brief: string;
  /** Manually selected niche — hint only, brief wins. */
  selectedNiche?: string;
  selectedSubStyle?: string;
  /** Merchant's own categories (sanitized, <=4) — kept, not replaced. */
  merchantCategories: string[];
  /** Merchant's own product titles (sanitized, <=12) — context only. */
  merchantProductTitles: string[];
  lang: 'ar' | 'en';
  /** Explicit variants toggle; null = auto policy. */
  variantsOverride: boolean | null;
  /** Brief classification disagreed with the selected niche. */
  briefOverrodeSelection: boolean;
}

// ---------------------------------------------------------------------------
// Text hygiene (mirrors the handler's aligned caps; repeated here so
// the planner is safe standalone).
// ---------------------------------------------------------------------------

const INVISIBLE_RE = /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

const URL_LIKE_RE =
  /(?:https?:\/\/|www\.)|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|eg|me|info|shop|store|link|xyz|online|site)\b/i;
const BANNED_COPY_RE = /محتشمة?/g;

export function cleanPlannerText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(INVISIBLE_RE, '')
    .replace(BANNED_COPY_RE, 'عبايات وفساتين')
    .replace(/[<>]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Truncate to a blueprint word+char budget without mid-word cuts. */
export function fitBudget(text: string, maxWords: number, maxChars: number): string {
  const words = text.split(/\s+/).filter(Boolean).slice(0, maxWords);
  let out = words.join(' ');
  while (out.length > maxChars && out.includes(' ')) {
    out = out.slice(0, out.lastIndexOf(' ')).trim();
  }
  return out.slice(0, maxChars).trim();
}

// ---------------------------------------------------------------------------
// Arabic labels + English stock-query seeds per niche/subStyle.
// ---------------------------------------------------------------------------

const NICHE_LABEL_AR: Record<string, string> = {
  fashion: 'ملابس وأزياء', food: 'طعام ومشروبات', perfume: 'عطور',
  electronics: 'إلكترونيات', footwear: 'أحذية وشنط', jewelry: 'مجوهرات وإكسسوارات',
  watches: 'ساعات', plants_home: 'نباتات ومنزل', beauty: 'تجميل وعناية',
  books: 'كتب ومكتبة', kids: 'أطفال وألعاب', pets: 'حيوانات أليفة',
  fitness: 'صحة ولياقة', handmade: 'هاند ميد وهدايا', digital: 'منتجات رقمية',
  car_care: 'عناية بالسيارات', general: 'متجر عام',
};
const SUBSTYLE_LABEL_AR: Record<string, string> = {
  streetwear_oversized: 'ملابس شبابي ستريت وير', classic_atelier: 'ملابس كلاسيك راقية',
  modest_editorial: 'عبايات وفساتين', sportswear: 'ملابس رياضية',
  culinary_dark: 'مطعم وأكلات مميزة', specialty_coffee: 'قهوة مختصة وكافيه',
  oriental_oud: 'عود وعطور شرقية', fresh_luxury: 'عطور فريش فاخرة',
  gaming_setup: 'جيمنج وسيت أب', minimal_tech: 'تقنية بسيطة وعملية',
  sneaker_street: 'سنيكرز ستريت', classic_leather: 'أحذية جلد كلاسيك',
  gold_luxury: 'دهب ومجوهرات فاخرة', minimal_silver: 'فضة بسيطة',
  classic_watch: 'ساعات كلاسيك', smart_watch: 'ساعات ذكية',
  botanical_calm: 'نباتات داخلية هادية', home_decor: 'ديكور ومنزل',
  skincare_clean: 'عناية بالبشرة', glam_beauty: 'مكياج وجلام',
  literary_classic: 'روايات وأدب', educational: 'كتب تعليمية',
  playful_kids: 'ألعاب أطفال', kids_fashion: 'ملابس أطفال',
  pet_care: 'عناية بالحيوانات الأليفة', gym_performance: 'جيم ومكملات',
  artisan_craft: 'حرف يدوية', saas_digital: 'خدمات رقمية', courses: 'كورسات أونلاين',
  car_detailing: 'عناية وتلميع سيارات', general_store: 'منتجات متنوعة',
};

const NICHE_LABEL_EN: Record<string, string> = {
  fashion: 'Fashion & Streetwear', food: 'Food & Coffee', perfume: 'Perfume & Oud',
  electronics: 'Electronics & Gaming', footwear: 'Sneakers & Shoes',
  jewelry: 'Jewellery & Gold', watches: 'Watches', plants_home: 'Plants & Home',
  beauty: 'Beauty & Skincare', books: 'Books', kids: 'Kids & Toys',
  pets: 'Pet Care', fitness: 'Fitness', handmade: 'Handmade Gifts',
  digital: 'Digital Products', car_care: 'Car Care', general: 'Online Store',
};

const QUERY_SEED: Record<string, { hero: string; product: string; lifestyle: string; texture: string }> = {
  fashion: { hero: 'oversized hoodie flat lay concrete background', product: 'heavyweight hoodie product photography studio', lifestyle: 'men streetwear clothing rack store', texture: 'heavy cotton fabric texture close up' },
  food: { hero: 'dark moody food photography overhead spread', product: 'gourmet dish plating close up restaurant', lifestyle: 'cozy cafe interior warm light', texture: 'fresh ingredients texture dark background' },
  perfume: { hero: 'perfume bottle stone shadow minimal', product: 'oud perfume bottle product photography', lifestyle: 'luxury fragrance still life amber', texture: 'oud wood amber texture close up' },
  electronics: { hero: 'dark gaming desk setup rgb lights', product: 'wireless headphones product photography dark', lifestyle: 'modern tech workspace setup', texture: 'circuit board macro dark' },
  footwear: { hero: 'floating sneaker studio gradient background', product: 'sneaker side profile product photography', lifestyle: 'sneakers collection shelf store', texture: 'sneaker sole texture macro' },
  jewelry: { hero: 'gold jewelry velvet tray spotlight', product: 'gold ring macro product photography', lifestyle: 'jewelry display case luxury store', texture: 'gold chain texture macro' },
  watches: { hero: 'luxury watch velvet vault spotlight', product: 'watch dial macro product photography', lifestyle: 'watch collection display case', texture: 'leather watch strap texture' },
  plants_home: { hero: 'indoor plants bright living room', product: 'monstera plant ceramic pot studio', lifestyle: 'cozy home decor interior plants', texture: 'green leaf texture close up' },
  beauty: { hero: 'skincare products minimal bathroom shelf', product: 'serum bottle product photography soft light', lifestyle: 'natural beauty products flat lay', texture: 'cream texture swirl close up' },
  books: { hero: 'stack of books warm library light', product: 'open book reading close up', lifestyle: 'cozy bookstore shelves interior', texture: 'old paper pages texture' },
  kids: { hero: 'colorful kids toys flat lay bright', product: 'wooden toy blocks product photography', lifestyle: 'kids playroom colorful toys', texture: 'colorful toy texture close up' },
  pets: { hero: 'happy dog cat pet portrait studio', product: 'pet food bowl accessories flat lay', lifestyle: 'dog playing park sunny', texture: 'pet fur texture close up' },
  fitness: { hero: 'dark gym dumbbells dramatic light', product: 'protein supplement jar product photography', lifestyle: 'man training gym weights', texture: 'gym equipment metal texture' },
  handmade: { hero: 'handmade candles ceramics warm workshop', product: 'handmade ceramic mug product photography', lifestyle: 'artisan hands crafting pottery', texture: 'handmade ceramic glaze texture' },
  digital: { hero: 'laptop online course workspace minimal', product: 'tablet digital product mockup desk', lifestyle: 'person learning laptop home office', texture: 'code screen dark texture' },
  car_care: { hero: 'luxury car detailing foam wash', product: 'car ceramic coating application close up', lifestyle: 'car detailing studio interior', texture: 'car paint water beads macro' },
  general: { hero: 'online store products flat lay colorful', product: 'product photography studio background', lifestyle: 'small business packing orders', texture: 'packaging boxes texture' },
};

const POLICY_AVOID = [
  'women', 'female models', 'revealing clothing', 'visible brand logos',
  'trademarked products', 'watermarks', 'text overlays',
] as const;

// ---------------------------------------------------------------------------
// Custom niche derivation (deterministic fallback).
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// Deterministic custom-brief profiles. A specific brief that the
// 17-niche taxonomy cannot name must NEVER fall back to the manually
// selected niche (the 2026-12-19 anime-keychains -> fashion bug):
// the brief wins with its own label/categories/products/queries and
// variant policy.
// ---------------------------------------------------------------------------

export interface CustomBriefProfile {
  labelAr: string;
  labelEn: string;
  baseNiche: BrandPreviewNiche;
  baseSubStyle: string;
  heroTitle: string;
  description: string;
  accentColor: string;
  categories: string[];
  products: PlannerProduct[];
  queries: ImageSearchQuery[];
}

const ANIME_PRODUCTS: PlannerProduct[] = [
  ['ميدالية أكريليك أنمي وجهين', 149, 199, 'ميداليات أكريليك'],
  ['ميدالية معدن أنمي مطلية', 199, 259, 'ميداليات معدن'],
  ['ميدالية شخصية أنمي تشيبي', 129, 169, 'ميداليات أكريليك'],
  ['مجسم أنمي مصغر للرف', 349, 449, 'مجسمات مصغرة'],
  ['باقة هدايا أنمي ميدالية وبروش', 299, 399, 'باقات هدايا أنمي'],
  ['ميدالية أكريليك لامعة بسلاسل', 159, 209, 'ميداليات أكريليك'],
  ['ميدالية معدن بتصميم سيف أنمي', 229, 299, 'ميداليات معدن'],
  ['مجسم أنمي بوضعية قتال', 449, 579, 'مجسمات مصغرة'],
  ['ميدالية أنمي مزدوجة للشنطة', 179, 229, 'ميداليات أكريليك'],
  ['بروش أنمي إينامل ملون', 119, 159, 'باقات هدايا أنمي'],
  ['ميدالية معدن محفورة أنمي', 249, 319, 'ميداليات معدن'],
  ['مجسم أنمي للمكتب بقاعدة', 399, 499, 'مجسمات مصغرة'],
  ['ميدالية أكريليك إصدار محدود', 189, 249, 'ميداليات أكريليك'],
  ['طقم ميداليات أنمي ثلاث قطع', 329, 429, 'باقات هدايا أنمي'],
  ['ميدالية معدن بتعليقة نجمة', 209, 269, 'ميداليات معدن'],
  ['مجسم أنمي صغير للهدايا', 279, 349, 'مجسمات مصغرة'],
  ['ميدالية أنمي بسلاسل معدنية', 169, 219, 'ميداليات أكريليك'],
  ['باقة أنمي للمبتدئين', 359, 459, 'باقات هدايا أنمي'],
].map(([title, price, compareAtPrice, category]) => ({
  title: title as string,
  price: price as number,
  compareAtPrice: compareAtPrice as number,
  category: category as string,
  description: `${title} — خامة متينة وتفاصيل واضحة، اختيار حلو للشنطة أو المفاتيح أو هدية لعشاق الأنمي.`,
}));

export function customBriefProfile(brief: string): CustomBriefProfile | null {
  const text = normalizeNicheText(brief);
  const anime = /(^| )(انمي|anime)( |$)/.test(text);
  const keychain = /(ميداليه|ميداليات|keychain|keychains|charm|charms)/.test(text);
  if (anime && keychain) {
    return {
      labelAr: 'ميداليات وإكسسوارات أنمي',
      labelEn: 'Anime Keychains & Merch',
      baseNiche: 'handmade',
      baseSubStyle: 'artisan_craft',
      heroTitle: 'ميداليات أنمي تليق بشنطتك',
      description: 'ميداليات أكريليك ومعدن ومجسمات مصغرة بتصاميم أنمي مبهجة، جاهزة للشنطة والمفاتيح والهدايا.',
      accentColor: '#7c3aed',
      categories: ['ميداليات أكريليك', 'ميداليات معدن', 'مجسمات مصغرة', 'باقات هدايا أنمي'],
      products: ANIME_PRODUCTS,
      queries: [
        { purpose: 'hero', query: 'anime keychain charm cute acrylic', orientation: 'landscape' },
        { purpose: 'product', query: 'anime acrylic keychain product photography', orientation: 'square' },
        { purpose: 'lifestyle', query: 'anime merch keychains bag accessories', orientation: 'landscape' },
        { purpose: 'texture', query: 'enamel pin keychain aesthetic close up', orientation: 'any' },
        { purpose: 'category', query: 'japanese anime figurine collectible shelf', orientation: 'portrait' },
      ],
    };
  }
  return null;
}

/** A concrete brief the taxonomy missed (classified general) is a
 *  custom niche, not a reason to resurrect the manual selection. */
export function isSpecificCustomBrief(brief: string): boolean {
  if (customBriefProfile(brief)) return true;
  const stripped = brief
    .replace(/^(أنا\s+)?(ببيع|بيع|بنبيع|بأبيع|عندي|عندنا|متجر|محل|براند|صفحة|شغلنا|نشاطي)\s+/u, '')
    .replace(/\s+(أونلاين|اونلاين|على النت|في مصر)$/u, '')
    .trim();
  const generic = new Set(['منتجات', 'حاجات', 'حلوه', 'حلوة', 'جديده', 'جديدة', 'متنوعه', 'متنوعة', 'للشباب', 'للبنات', 'اونلاين', 'أونلاين']);
  const words = normalizeNicheText(stripped).split(' ').filter((w) => w.length >= 3 && !generic.has(w));
  return words.length >= 2;
}


function genericCustomSubject(input: MerchantPlannerInput): string {
  if (!input.briefOverrodeSelection || customBriefProfile(input.brief)) return '';
  if (!isSpecificCustomBrief(input.brief)) return '';
  const stripped = input.brief
    .replace(/^(أنا\s+)?(ببيع|بيع|بنبيع|بأبيع|عندي|عندنا|متجر|محل|براند|صفحة|شغلنا|نشاطي)\s+/u, '')
    .replace(/\s+(أونلاين|اونلاين|على النت|في مصر)$/u, '')
    .trim();
  return fitBudget(stripped, 5, 40);
}

function customNicheFallback(
  analysis: NicheAnalysis,
  input: MerchantPlannerInput,
): CustomNiche {
  const brief = cleanPlannerText(input.brief, 300);
  // Strip merchant-voice lead-ins so the label reads as a niche, not
  // a sentence: «ببيع ملابس شبابي ستريت وير أونلاين» -> «ملابس شبابي ستريت وير».
  const stripped = brief
    .replace(/^(أنا\s+)?(ببيع|بيع|بنبيع|بأبيع|عندي|عندنا|متجر|محل|براند|صفحة|شغلنا|نشاطي)\s+/u, '')
    .replace(/\s+(أونلاين|اونلاين|على النت|في مصر)$/u, '')
    .trim();
  const briefLabel =
    stripped.length >= 8 && stripped.split(/\s+/).length <= 6
      ? fitBudget(stripped, 6, 40)
      : '';
  const profile = customBriefProfile(input.brief);
  const labelAr =
    profile?.labelAr ||
    briefLabel ||
    SUBSTYLE_LABEL_AR[analysis.subStyle] ||
    NICHE_LABEL_AR[analysis.niche] ||
    'متجر عام';
  return {
    labelAr,
    labelEn: profile?.labelEn ?? NICHE_LABEL_EN[analysis.niche] ?? 'Online Store',
    pillAr: fitBudget(labelAr, 5, 32),
    isCustom: Boolean(profile || briefLabel) || input.briefOverrodeSelection,
    baseNiche: analysis.niche,
    baseSubStyle: analysis.subStyle,
    briefOverrodeSelection: input.briefOverrodeSelection,
  };
}

function mediaDirectiveFallback(
  analysis: NicheAnalysis,
  custom: CustomNiche,
  input?: MerchantPlannerInput,
): MediaDirective {
  const profile = input ? customBriefProfile(input.brief) : null;
  if (profile) {
    return {
      heroQuery: profile.queries[0]!.query,
      productQueries: [profile.queries[1]!.query, profile.queries[4]!.query],
      lifestyleQuery: profile.queries[2]!.query,
      orientation: 'mixed',
      avoid: [...POLICY_AVOID],
      peoplePolicy: 'no-women',
      queries: profile.queries,
    };
  }
  const seed = QUERY_SEED[analysis.niche] ?? QUERY_SEED.general!;
  const queries: ImageSearchQuery[] = [
    { purpose: 'hero', query: seed.hero, orientation: 'landscape' },
    { purpose: 'product', query: seed.product, orientation: 'square' },
    { purpose: 'lifestyle', query: seed.lifestyle, orientation: 'landscape' },
    { purpose: 'texture', query: seed.texture, orientation: 'any' },
    { purpose: 'category', query: `${seed.product} collection`, orientation: 'portrait' },
  ];
  void custom;
  return {
    heroQuery: seed.hero,
    productQueries: [seed.product, `${seed.product} collection`],
    lifestyleQuery: seed.lifestyle,
    orientation: 'mixed',
    avoid: [...POLICY_AVOID],
    peoplePolicy: analysis.niche === 'fashion' || analysis.niche === 'fitness'
      ? 'men-only'
      : 'no-women',
    queries,
  };
}

// ---------------------------------------------------------------------------
// Deterministic copy generation inside blueprint budgets.
// ---------------------------------------------------------------------------

function subjectPhrase(analysis: NicheAnalysis, custom: CustomNiche): string {
  const fromLabel = fitBudget(custom.labelAr, 3, 30);
  if (fromLabel) return fromLabel;
  return fitBudget(analysis.categories[0] ?? 'منتجات مختارة', 3, 30);
}

const ANGLE_HERO_AR: Record<string, string> = {
  'craft-obsession': '{s} بحرفنة تتشاف',
  'fire-and-heat': '{s} على نار هادية',
  'signature-item': 'السيجنتشر بتاعنا: {s}',
  'night-ritual': '{s} لطقوس الليل',
  'limited-drop': 'دروب محدود: {s}',
  'heavy-fabric': '{s} بخامة تقيلة',
  'no-restocks': '{s} من غير إعادة',
  'concrete-attitude': '{s} بروح الخرسانة',
  'quiet-luxury': '{s} بفخامة هادية',
  'architectural-cut': '{s} بقصّات معمارية',
  'natural-fibres': '{s} بخامات طبيعية',
  'timeless-piece': '{s} ما بيقدمش',
  'comfort-tech': '{s} براحة محسوبة',
  'limited-colorway': '{s} بإصدار محدود',
  'daily-miles': '{s} لكل يوم',
  'size-confidence': '{s} بمقاسك المظبوط',
  'spec-precision': '{s} بدقة هندسية',
  'warranty-trust': '{s} بضمان حقيقي',
  'setup-upgrade': 'رقّي سيت أبك: {s}',
  'measured-performance': '{s} بأداء متقاس',
  'longevity': '{s} بثبات يدوم',
  'notes-pyramid': '{s} بهرم نوتات واضح',
  'signature-presence': '{s} يعلن حضورك',
  'gift-ritual': '{s} هدية تليق',
  'heritage-craft': '{s} بحرفنة عريقة',
  'vault-luxury': '{s} من الخزنة',
  'measured-time': '{s} بوقت متقاس',
  'heirloom': '{s} يورّث',
  'raw-fabric': '{s} بخامة خام',
  'void-attitude': '{s} من الفراغ',
  'heavyweight': '{s} بوزن تقيل',
  'anti-basic': '{s} ضد العادي',
  'fabric-weight': '{s} بثقل يتحس',
  'boxy-mass': '{s} بكتلة بوكسي',
  'raw-block': '{s} كتلة خام',
  'graphic-noise': '{s} بضجيج جرافيك',
  'fit-check': '{s} فيت تشيك',
  'street-zine': '{s} بروح الزين',
  'loud-drop': 'دروب صاخب: {s}',
  // Standard-family angles
  'cinematic-world': '{s} كأنه مشهد سينما',
  'hero-product': '{s} نجم المشهد',
  'story-first': 'حكاية {s} تبدأ هنا',
  'clear-benefit': '{s} بفايدة واضحة',
  'shop-fast': '{s} بطلب سريع',
  'trust-first': '{s} بثقة مضمونة',
  'feature-tiles': '{s} بمزايا تتعد',
  'spec-proof': '{s} بمواصفات تثبت',
  'modular-choice': '{s} على اختيارك',
  'curated-edit': '{s} منتقى بعناية',
  'season-story': '{s} نجم الموسم',
  'editor-picks': 'اختيارات المحرر: {s}',
  'fresh-daily': '{s} طازج كل يوم',
  'signature-items': 'سيجنتشر {s}',
  'order-in-minutes': '{s} يوصلك بسرعة',
  'everything-in-one-place': '{s} كله في مكان واحد',
  'easy-compare': '{s} قارن واختار',
  'clear-prices': '{s} بأسعار واضحة',
  'look-of-the-season': 'لوك الموسم: {s}',
  'styled-sets': '{s} بأطقم متناسقة',
  'quiet-confidence': '{s} بثقة هادية',
  'no-basic': '{s} مش عادي',
  'limited-run': '{s} إصدار محدود',
  'one-perfect-thing': '{s} واحد يكفي',
  'less-but-better': '{s} أقل وأجود',
  'calm-luxury': '{s} بفخامة هادية',
  'color-energy': '{s} بطاقة الألوان',
  'fun-first': '{s} بمتعة أولًا',
  'bundle-and-save': '{s} بباقات توفّر',
  'next-gen': '{s} جيل جديد',
  'measured-specs': '{s} بمواصفات متقاسة',
  'setup-goals': '{s} لسيت أب أحلامك',
  'made-by-hand': '{s} مصنوع بالإيد',
  'small-batches': '{s} بدفعات صغيرة',
  'gift-warmth': '{s} هدية بدفا',
  'rare-and-kept': '{s} نادر ومحفوظ',
  'craft-heritage': '{s} بحرفنة عريقة',
  'private-viewing': '{s} لمعاينة خاصة',
  'joy-first': '{s} بفرحة أولًا',
  'family-favourite': '{s} مفضل العيلة',
  'play-more': '{s} لعب أكتر',
  'type-and-truth': '{s} من غير زخرفة',
  'no-decoration': '{s} ببساطة صادقة',
  'precise-choice': '{s} باختيار دقيق',
  'pick-your-side': 'اختار جانبك: {s}',
  'two-worlds': '{s} بعالمين',
  'both-and-more': '{s} وأكتر',
};

const SUBTITLE_LEAD_AR = [
  'تشكيلة مختارة بعناية', 'جودة تتشاف من أول نظرة', 'أسعار واضحة من غير مفاجآت',
  'توصيل سريع ودفع عند الاستلام', 'اختيارات تناسب ذوقك', 'تفاصيل مدروسة في كل قطعة',
  'جديدنا وصل دلوقتي', 'الأكثر طلبًا عند عملائنا',
] as const;

function subtitleVariant(
  description: string,
  blueprint: TemplateBlueprint,
  seed: number,
): string {
  const lead = SUBTITLE_LEAD_AR[seed % SUBTITLE_LEAD_AR.length] ?? '';
  const combined = description ? `${lead} — ${description}` : lead;
  return fitBudget(combined, blueprint.subtitle.maxWords, blueprint.subtitle.maxChars);
}

function heroForAngle(
  blueprint: TemplateBlueprint,
  angle: string,
  subject: string,
  fallbackHero: string,
): string {
  const template = ANGLE_HERO_AR[angle];
  if (!template) {
    return fitBudget(fallbackHero, blueprint.hero.maxWords, blueprint.hero.maxChars);
  }
  // Shrink the subject first so the angle words (what makes each
  // template's hero distinct) survive the locked word budget.
  const angleWords = template.replace('{s}', '').split(/\s+/).filter(Boolean).length;
  const subjectBudget = Math.max(1, blueprint.hero.maxWords - angleWords);
  const shortSubject = fitBudget(subject, subjectBudget, blueprint.hero.maxChars);
  const raw = template.replace('{s}', shortSubject);
  return fitBudget(raw, blueprint.hero.maxWords, blueprint.hero.maxChars) ||
    fitBudget(fallbackHero, blueprint.hero.maxWords, blueprint.hero.maxChars);
}

const WIDGET_COPY_AR: Record<string, (ctx: { category: string; product: string }) => string> = {
  'announcement-bar': () => 'الدفع عند الاستلام متاح',
  'hero-cta': () => 'تسوّق دلوقتي',
  'category-chips': ({ category }) => category,
  'product-grid': () => 'الأكثر مبيعًا',
  'menu-list': () => 'المنيو الكامل',
  'lookbook-panels': () => 'لوك الموسم',
  'bento-tiles': () => 'ليه تختارنا؟',
  'ticker-marquee': ({ category }) => `${category} — جديدنا وصل`,
  'size-finder': () => 'اعرف مقاسك',
  'fit-check-cards': () => 'فيت تشيك',
  'spec-table': () => 'المواصفات الكاملة',
  'notes-pyramid': () => 'هرم النوتات',
  'countdown-drop': () => 'الدروب بيخلص قريب',
  'testimonial-strip': () => 'عملاؤنا بيقولوا إيه؟',
  'faq-accordion': () => 'أسئلة شائعة',
  'whatsapp-cta': () => 'اطلب واتساب',
  'price-anchor': ({ product }) => product,
  'bundle-builder': () => 'اعمل باقتك ووفّر',
  'story-split': () => 'حكايتنا',
  'search-bar': ({ category }) => `ابحث في ${category}`,
  'quick-add': () => 'أضف للسلة',
  'sticky-cart-bar': () => 'إتمام الطلب',
};

function specialPlanFallback(
  blueprint: TemplateBlueprint,
  analysis: NicheAnalysis,
  custom: CustomNiche,
  media: MediaDirective,
  index: number,
): SpecialTemplatePlan {
  const subject = subjectPhrase(analysis, custom);
  const angle = blueprint.copyAngles[index % blueprint.copyAngles.length] ?? '';
  const category = analysis.categories[index % Math.max(1, analysis.categories.length)] ?? 'جديدنا';
  const product = analysis.products[index % Math.max(1, analysis.products.length)]?.title ?? subject;
  const widgetCopy: Record<string, string> = {};
  for (const widget of blueprint.widgets) {
    const make = WIDGET_COPY_AR[widget];
    if (make) widgetCopy[widget] = fitBudget(make({ category, product }), 6, 48);
  }
  return {
    templateId: blueprint.id as SpecialTemplatePlan['templateId'],
    heroTitle: heroForAngle(blueprint, angle, subject, analysis.heroTitle),
    subtitle: subtitleVariant(analysis.description, blueprint, index),
    announcement: blueprint.announcement
      ? fitBudget('الدفع عند الاستلام — توصيل لكل مصر', blueprint.announcement.maxWords, blueprint.announcement.maxChars)
      : '',
    ctaAr: blueprint.nativeNiche === 'food' ? 'اطلب دلوقتي' : 'تسوّق دلوقتي',
    widgetCopy,
    overlay: blueprint.overlay.style,
    mediaQuery: media.heroQuery,
  };
}

function archetypeVariantsFallback(
  analysis: NicheAnalysis,
  custom: CustomNiche,
): ArchetypeCopyVariant[] {
  const subject = subjectPhrase(analysis, custom);
  const variants: ArchetypeCopyVariant[] = [];
  // One variant per family (16) + a second angle for the first 8
  // families = 24, the contractual floor.
  STANDARD_FAMILY_BLUEPRINTS.forEach((blueprint, i) => {
    const angles = [blueprint.copyAngles[0] ?? 'hero', ...(i < 8 ? [blueprint.copyAngles[1] ?? 'alt'] : [])];
    for (const angle of angles) {
      variants.push({
        familyId: blueprint.id as ArchetypeCopyVariant['familyId'],
        angle,
        heroTitle: heroForAngle(blueprint, angle, subject, analysis.heroTitle),
        subtitle: subtitleVariant(analysis.description, blueprint, variants.length),
        ctaAr: 'تسوّق دلوقتي',
        announcement: 'الدفع عند الاستلام متاح',
      });
    }
  });
  return variants;
}

function productsFallback(
  analysis: NicheAnalysis,
  input: MerchantPlannerInput,
): PlannerProduct[] {
  const profile = customBriefProfile(input.brief);
  const genericSubject = genericCustomSubject(input);
  if (genericSubject) {
    const suffixes = ['الأصلي', 'إصدار مميز', 'تشكيلة جديدة', 'الأكثر طلبًا', 'قطعة مختارة', 'إصدار محدود', 'للهدايا', 'كلاسيك', 'عصري', 'فاخر', 'عملي', 'مميز', 'جديد', 'مختار بعناية', 'باقة خاصة', 'تشكيلة الموسم'];
    return suffixes.map((suffix, i) => ({
      title: `${genericSubject} — ${suffix}`,
      price: 149 + i * 50,
      ...(i % 2 === 0 ? { compareAtPrice: 199 + i * 50 } : {}),
      category: i % 4 === 0 ? genericSubject : ['الأكثر مبيعًا', 'جديدنا', 'عروض'][i % 3]!,
      description: `${genericSubject} بجودة مضمونة وتفاصيل مدروسة، مع توصيل سريع ودفع عند الاستلام.`,
    }));
  }
  if (profile) {
    const merchant = input.merchantProductTitles.map((title, i) => ({
      title,
      price: profile.products[i % profile.products.length]!.price,
      category: profile.categories[0]!,
      description: `${title} — من تشكيلة ${profile.labelAr}.`,
    }));
    const seenTitles = new Set(merchant.map((p) => p.title.toLowerCase()));
    return [...merchant, ...profile.products.filter((p) => !seenTitles.has(p.title.toLowerCase()))].slice(0, 20);
  }
  const bank = smartCompleteSuggestions(analysis.niche, analysis.subStyle);
  const seen = new Set<string>();
  const out: PlannerProduct[] = [];
  const push = (p: { title: string; price: number; compareAtPrice?: number; category?: string; description?: string }) => {
    const title = cleanPlannerText(p.title, 80);
    if (!title || URL_LIKE_RE.test(title) || seen.has(title.toLowerCase())) return;
    if (!Number.isFinite(p.price) || p.price < 50 || p.price > 50000) return;
    seen.add(title.toLowerCase());
    out.push({
      title,
      price: Math.round(p.price),
      ...(p.compareAtPrice && p.compareAtPrice > p.price && p.compareAtPrice <= 50000
        ? { compareAtPrice: Math.round(p.compareAtPrice) }
        : {}),
      category: cleanPlannerText(p.category ?? '', 40) || analysis.categories[0] || 'جديدنا',
      description: cleanPlannerText(p.description ?? '', 200) ||
        `${title} — جودة مضمونة وتوصيل سريع ودفع عند الاستلام.`,
    });
  };
  // Merchant's own titles first (their real catalogue leads), priced
  // from the bank ladder so previews never show a zero price.
  input.merchantProductTitles.forEach((title, i) => {
    const ladder = bank.products[i % bank.products.length];
    push({ title, price: ladder?.price ?? 350, category: analysis.categories[0], description: '' });
  });
  for (const p of analysis.products) push(p);
  for (const p of bank.products) push(p);
  return out.slice(0, 20);
}

function categoriesFallback(
  analysis: NicheAnalysis,
  input: MerchantPlannerInput,
): string[] {
  const profile = customBriefProfile(input.brief);
  if (profile) {
    return [...new Set([...input.merchantCategories, ...profile.categories])].slice(0, 4);
  }
  const genericSubject = genericCustomSubject(input);
  if (genericSubject) {
    return [...new Set([...input.merchantCategories, genericSubject, 'الأكثر مبيعًا', 'جديدنا', 'عروض'])].slice(0, 4);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...input.merchantCategories, ...analysis.categories]) {
    const name = cleanPlannerText(raw, 40);
    if (!name || URL_LIKE_RE.test(name) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
    if (out.length >= 4) break;
  }
  for (const name of ['الأكثر مبيعًا', 'جديدنا', 'عروض', 'الكل']) {
    if (out.length >= 4) break;
    if (!seen.has(name.toLowerCase())) out.push(name);
  }
  return out.slice(0, 4);
}

/** Variant policy is server-decided. appliesTo:'none' niches
 *  (anime medals, food, perfume, ...) carry no size/colour axes. */
export function variantPolicyFor(
  analysis: NicheAnalysis,
  input: MerchantPlannerInput,
): VariantDecision {
  return defaultVariantDecision({
    niche: customBriefProfile(input.brief)?.baseNiche ?? (genericCustomSubject(input) ? 'handmade' : analysis.niche),
    subStyle: customBriefProfile(input.brief)?.baseSubStyle ?? analysis.subStyle,
    brief: input.brief,
    override: input.variantsOverride,
  });
}

/** Deterministic plan for the analyze-niche endpoint. */
export function buildFallbackPlan(
  analysis: NicheAnalysis,
  input: MerchantPlannerInput,
): BrandPreviewPlan {
  const customNiche = customNicheFallback(analysis, input);
  const mediaDirective = mediaDirectiveFallback(analysis, customNiche, input);
  return {
    variantDecision: variantPolicyFor(analysis, input),
    mediaDirective,
    customNiche,
    imageSearchQueries: mediaDirective.queries.map((q) => q.query).slice(0, 6),
    specialTemplatePlans: SPECIAL_BLUEPRINTS.map((b, i) =>
      specialPlanFallback(b, analysis, customNiche, mediaDirective, i),
    ),
    archetypeCopyVariants: archetypeVariantsFallback(analysis, customNiche),
    categories: categoriesFallback(analysis, input),
    products: productsFallback(analysis, input),
  };
}
