// GlobalBrandPreviewModal — «جرّب بيانات متجرك على كل القوالب».
//
// Lets a visitor type their own store data once (name, logo, hero,
// products, contact…) and see it applied across the whole template
// catalogue instead of imagining their brand inside each demo.
//
// Contract (src/context/GlobalBrandPreviewContext, owned by the
// context worker): useGlobalBrandPreview() exposes { data, paused,
// revision, urls, filledCount, active, update, setPaused, clearAll,
// setImage, setProductImage }.
//
// Behaviour notes:
// - Text/product fields live in a LOCAL draft; nothing commits until
//   «تطبيق» (update(patch)) so closing the sheet discards edits.
// - Image uploads commit immediately via setImage/setProductImage
//   (per spec) so previews come straight from context `urls` and the
//   catalogue behind the sheet updates live.
// - Every field is optional: an empty field means "keep each
//   template's own value".
import React, { Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
const BrandAiSurface = React.lazy(() => import('../ai/AiSurfaces').then((m) => ({ default: m.BrandAiSurface })));
import {
  AtSign,
  Check,
  Clock,
  Eraser,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Mail,
  MapPin,
  Megaphone,
  Package,
  Phone,
  Plus,
  Store,
  Trash,
  X,
} from 'lucide-react';
import { AccessibleModal } from '../ui/AccessibleModal';
import { DragDropImageZone } from '../ui/DragDropImageZone';
import {
  TurnstileWidget,
  type TurnstileWidgetProps,
} from '../security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../../utils/turnstile-loader';
import {
  brandPreviewClearCounts,
  useGlobalBrandPreview,
  validateBrandPreviewSocial,
  type BrandPreviewSuggestedFields,
  type GlobalBrandPreviewData,
  type PreviewProductItem,
} from '../../context/GlobalBrandPreviewContext';
// Blueprints/planner types: this modal is React.lazy(), so the
// blueprint data loads only when the sheet opens — never in the
// entry/storefront bundles (see data/template-blueprints.ts).
import {
  defaultVariantDecision,
  type BrandPreviewPlan,
} from '../../data/template-blueprints';
import {
  customMediaCacheKey,
  normalizeCustomMediaImages,
  normalizeCustomMediaMeta,
  type CustomMediaImage,
  type CustomMediaMeta,
} from '../../lib/brandPreviewPlan';

export interface GlobalBrandPreviewModalProps {
  /** Live catalogue size (dynamic — never hardcode). */
  templateCount: number;
  onClose: () => void;
  /** Fired after a successful apply (TriggerBar shows the toast;
   *  message carries media feedback when there is any). */
  onApplied?: (message?: string) => void;
}

const MAX_CATEGORIES = 4;
const MAX_PRODUCTS = 12;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
// Aligned analyze caps — same set the endpoint prompt/handler use.
const ANALYZE_CAPS = {
  heroTitle: 60,
  description: 200,
  category: 40,
  products: 12,
  productTitle: 80,
  productDescription: 200,
} as const;
const ANALYZE_TIMEOUT_MS = 15000;
const BRAND_PREVIEW_AI_ACTION: TurnstileWidgetProps['action'] =
  'brand_preview_ai';
const BRAND_PREVIEW_AI_LOCAL_ACTION = BRAND_PREVIEW_AI_ACTION;

const ACCENT_SWATCHES = [
  '#F97316',
  '#141517',
  '#0F766E',
  '#1D4ED8',
  '#BE123C',
  '#7C3AED',
  '#B45309',
  '#15803D',
];

/** The 8 Arabic display fonts, as CSS font-family strings. */
const ARABIC_FONTS: Array<{ name: string; family: string }> = [
  { name: 'Cairo', family: "'Cairo', sans-serif" },
  { name: 'Almarai', family: "'Almarai', sans-serif" },
  { name: 'Tajawal', family: "'Tajawal', sans-serif" },
  { name: 'Alexandria', family: "'Alexandria', sans-serif" },
  { name: 'Readex Pro', family: "'Readex Pro', sans-serif" },
  { name: 'IBM Plex Sans Arabic', family: "'IBM Plex Sans Arabic', sans-serif" },
  { name: 'El Messiri', family: "'El Messiri', serif" },
  { name: 'Changa', family: "'Changa', sans-serif" },
];


/** Module 3 niche UI — all 17 engine niches. */
interface NicheDef {
  id: string;
  label: string;
  accent: string;
  categories: string[];
  heroTitle: string;
  keywords: string[];
}
// Ids/subStyles match src/utils/nicheMediaEngine.ts so merge/engine
// selection actually fires. All 17 are selectable in the grid
// (car_care/general included); tapping the selected niche deselects.
const NICHES: NicheDef[] = [
  { id: 'fashion', label: 'ملابس وأزياء', accent: '#141517', categories: ['رجالي', 'حريمي', 'جديدنا'], heroTitle: 'ستايلك يبدأ من هنا', keywords: ['ملابس','أزياء','ازياء','هودي','تيشيرت','fashion','clothing','streetwear','ستريت'] },
  { id: 'food', label: 'طعام ومشروبات', accent: '#C2410C', categories: ['الأكثر مبيعًا', 'وجبات', 'مشروبات'], heroTitle: 'طعم يستاهل التجربة', keywords: ['مطعم','أكل','اكل','طعام','برجر','بيتزا','food','restaurant','قهوة','كافيه','coffee','حلويات','كيك'] },
  { id: 'beauty', label: 'تجميل وعناية', accent: '#BE123C', categories: ['العناية بالبشرة', 'المكياج', 'العناية بالشعر'], heroTitle: 'جمالك يبدأ من هنا', keywords: ['تجميل','مكياج','بشرة','سكين','beauty','makeup','skincare','عناية'] },
  { id: 'perfume', label: 'عطور', accent: '#7C3AED', categories: ['عطور رجالية', 'عطور نسائية', 'عود وبخور'], heroTitle: 'عطر يليق بحضورك', keywords: ['عطر','عطور','برفان','perfume','عود','بخور'] },
  { id: 'electronics', label: 'إلكترونيات', accent: '#1D4ED8', categories: ['موبايلات', 'إكسسوارات', 'أجهزة منزلية'], heroTitle: 'أحدث التقنية بين يديك', keywords: ['إلكترونيات','الكترونيات','موبايل','سماعات','electronics','tech','لابتوب','جيمينج'] },
  { id: 'footwear', label: 'أحذية وشنط', accent: '#EA580C', categories: ['سنيكرز', 'شنط', 'أحذية كلاسيك'], heroTitle: 'خطوتك بثقة', keywords: ['أحذية','احذية','كوتشي','سنيكرز','شنط','shoes','sneakers'] },
  { id: 'jewelry', label: 'مجوهرات وإكسسوارات', accent: '#B45309', categories: ['خواتم', 'سلاسل', 'إكسسوارات'], heroTitle: 'لمعة تليق بيك', keywords: ['مجوهرات','دهب','ذهب','فضة','إكسسوارات','jewelry','خواتم'] },
  { id: 'watches', label: 'ساعات ونظارات', accent: '#141517', categories: ['ساعات رجالية', 'ساعات نسائية', 'نظارات'], heroTitle: 'وقتك بأناقة', keywords: ['ساعات','ساعة','نظارات','watch','watches'] },
  { id: 'plants_home', label: 'نباتات ومنزل', accent: '#15803D', categories: ['نباتات داخلية', 'ديكور', 'أصص'], heroTitle: 'خضرة تملأ مكانك', keywords: ['نباتات','زرع','حدائق','plants','ورد','ديكور','أثاث','اثاث','منزل','مطبخ'] },
  { id: 'fitness', label: 'صحة ولياقة', accent: '#15803D', categories: ['مكملات', 'ملابس رياضية', 'معدات'], heroTitle: 'قوتك تبدأ اليوم', keywords: ['جيم','لياقة','مكملات','بروتين','fitness','gym','رياضة'] },
  { id: 'handmade', label: 'هدايا وهاند ميد', accent: '#BE123C', categories: ['هدايا', 'شموع', 'قطع يدوية'], heroTitle: 'هدية من القلب', keywords: ['هاند ميد','هدايا','شموع','handmade','كروشيه'] },
  { id: 'kids', label: 'أطفال وألعاب', accent: '#7C3AED', categories: ['ملابس أطفال', 'ألعاب', 'مستلزمات'], heroTitle: 'متعة لكل العيلة', keywords: ['ألعاب','العاب','toys','أطفال','اطفال','kids'] },
  { id: 'pets', label: 'حيوانات أليفة', accent: '#0F766E', categories: ['أكل حيوانات', 'ألعاب', 'عناية'], heroTitle: 'كل ما يحتاجه أليفك', keywords: ['حيوانات','قطط','كلاب','pets','أليفة'] },
  { id: 'books', label: 'كتب ومكتبة', accent: '#B45309', categories: ['روايات', 'كتب تعليمية', 'أدوات مكتبية'], heroTitle: 'اقرأ أكثر، عيش أكثر', keywords: ['كتب','كتاب','روايات','مكتبة','books'] },
  { id: 'digital', label: 'منتجات رقمية', accent: '#1D4ED8', categories: ['كورسات', 'اشتراكات', 'خدمات رقمية'], heroTitle: 'خدمات رقمية بضغطة زر', keywords: ['رقمية','كورسات','اشتراكات','digital','saas','برامج'] },
  { id: 'car_care', label: 'عناية بالسيارات', accent: '#0369A1', categories: ['غسيل وتلميع', 'حماية سيراميك', 'عناية داخلية'], heroTitle: 'عربيتك تستاهل العناية', keywords: ['سيارات','سيارة','عربيات','عربية','تلميع','غسيل سيارات','نانو سيراميك','car','detailing'] },
  { id: 'general', label: 'متجر عام', accent: '#0F766E', categories: ['الأكثر مبيعًا', 'جديدنا', 'عروض'], heroTitle: 'كل احتياجاتك في مكان واحد', keywords: ['متجر عام','منتجات متنوعة','general'] },
];
const EXTRA_NICHE_LABELS: Record<string, string> = {
  car_care: 'عناية بالسيارات',
  general: 'متجر عام',
};
const NICHE_SUBSTYLES: Record<string, Array<{ id: string; label: string }>> = {
  fashion: [
    { id: 'streetwear_oversized', label: 'ستريت وير' },
    { id: 'classic_atelier', label: 'كلاسيك' },
    { id: 'modest_editorial', label: 'عبايات وفساتين' },
    { id: 'sportswear', label: 'رياضي' },
  ],
  food: [
    { id: 'culinary_dark', label: 'مطعم' },
    { id: 'specialty_coffee', label: 'قهوة وكافيه' },
  ],
  perfume: [
    { id: 'oriental_oud', label: 'عود شرقي' },
    { id: 'fresh_luxury', label: 'فريش فاخر' },
  ],
  electronics: [
    { id: 'gaming_setup', label: 'جيمينج' },
    { id: 'minimal_tech', label: 'تقنية بسيطة' },
  ],
  footwear: [
    { id: 'sneaker_street', label: 'سنيكرز' },
    { id: 'classic_leather', label: 'جلد كلاسيك' },
  ],
  jewelry: [
    { id: 'gold_luxury', label: 'دهب فاخر' },
    { id: 'minimal_silver', label: 'فضة بسيطة' },
  ],
  watches: [
    { id: 'classic_watch', label: 'كلاسيك' },
    { id: 'smart_watch', label: 'سمارت' },
  ],
  plants_home: [
    { id: 'botanical_calm', label: 'نباتات هادية' },
    { id: 'home_decor', label: 'ديكور منزل' },
  ],
  beauty: [
    { id: 'skincare_clean', label: 'عناية بالبشرة' },
    { id: 'glam_beauty', label: 'مكياج وجلام' },
  ],
  books: [
    { id: 'literary_classic', label: 'أدب وروايات' },
    { id: 'educational', label: 'تعليمي' },
  ],
  kids: [
    { id: 'playful_kids', label: 'ألعاب أطفال' },
    { id: 'kids_fashion', label: 'ملابس أطفال' },
  ],
  pets: [{ id: 'pet_care', label: 'عناية بالأليفة' }],
  fitness: [
    { id: 'gym_performance', label: 'جيم وأداء' },
    { id: 'sportswear', label: 'ملابس رياضية' },
  ],
  handmade: [{ id: 'artisan_craft', label: 'حرف يدوية' }],
  digital: [
    { id: 'saas_digital', label: 'خدمات رقمية' },
    { id: 'courses', label: 'كورسات' },
  ],
  car_care: [{ id: 'car_detailing', label: 'عناية وتلميع' }],
  general: [{ id: 'general_store', label: 'متجر عام' }],
};
const nicheLabel = (id: string) =>
  NICHES.find((n) => n.id === id)?.label ?? EXTRA_NICHE_LABELS[id] ?? id;
const subStyleLabel = (niche: string, sub: string) =>
  NICHE_SUBSTYLES[niche]?.find((x) => x.id === sub)?.label ?? sub;

interface NicheAnalysis {
  niche: string;
  subStyle: string;
  accentColor?: string;
  categories?: string[];
  heroTitle?: string;
  description?: string;
  products?: PreviewProductItem[];
  source: 'ai' | 'local';
  /** Gemini planner plan (10 specials, 24+ variants, 16-20
   *  products, variant/media/custom-niche decisions). Null only on
   *  the endpoint-down inline fallback. */
  plan?: BrandPreviewPlan | null;
}

/** Defensive plan extraction: shape-check the counts the summary
 *  pill and apply patch rely on; anything else is dropped, never
 *  trusted blindly from the wire. */
function extractPlan(raw: unknown): BrandPreviewPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const obj =
    root.data && typeof root.data === 'object'
      ? (root.data as Record<string, unknown>)
      : root;
  const candidate =
    obj.plan && typeof obj.plan === 'object'
      ? (obj.plan as Record<string, unknown>)
      : obj;
  const specials = candidate.specialTemplatePlans;
  const variants = candidate.archetypeCopyVariants;
  const products = candidate.products;
  if (
    !Array.isArray(specials) || specials.length !== 10 ||
    !Array.isArray(variants) || variants.length < 24 ||
    !Array.isArray(products) || products.length < 16 ||
    !candidate.variantDecision || typeof candidate.variantDecision !== 'object' ||
    !candidate.customNiche || typeof candidate.customNiche !== 'object' ||
    !candidate.mediaDirective || typeof candidate.mediaDirective !== 'object'
  ) {
    return null;
  }
  return candidate as unknown as BrandPreviewPlan;
}

const ANALYZE_STEPS_AR = [
  'قراءة وصف نشاطك (هو الأساس، قبل اختيار المجال)',
  'تحديد مجالك المخصص وتسميته',
  'تجهيز نصوص القوالب الخاصة العشرة',
  'تجهيز نسخ عائلات القوالب والمنتجات',
  'تجهيز كلمات بحث الصور المناسبة لمجالك',
] as const;

const APPLY_STEPS_AR = [
  'حفظ بيانات متجرك',
  'تطبيقها على كل القوالب',
  'تجهيز القوالب الخاصة وعائلات القوالب',
  'تجهيز صور مجالك المخصص',
] as const;

const CUSTOM_MEDIA_TIMEOUT_MS = 20000;

/** Session cache for custom-niche-media results, keyed by the
 *  plan cache key — re-analyze/apply with the same queries never
 *  re-burns a Turnstile token or provider quota. The persisted
 *  profile (customMediaImages) is the cross-session cache. */
const customMediaSessionCache = new Map<
  string,
  { images: CustomMediaImage[]; meta: CustomMediaMeta }
>();

/** Deterministic local fallback when the analyze endpoint is down. */
function analyzeNicheLocallyInline(storeName: string, description: string): NicheAnalysis {
  const hay = `${storeName} ${description}`.toLowerCase();
  let best: NicheDef = NICHES[0];
  let bestScore = 0;
  for (const niche of NICHES) {
    const score = niche.keywords.reduce((acc, k) => acc + (hay.includes(k.toLowerCase()) ? 1 : 0), 0);
    if (score > bestScore) { bestScore = score; best = niche; }
  }
  if (bestScore === 0) {
    // Empty / unrecognised input is a general store, never a guess.
    return { niche: 'general', subStyle: 'general_store', source: 'local' };
  }
  let subStyle = '';
  if (best.id === 'fashion') {
    if (/ستريت|street|هودي|oversize|اوفر/.test(hay)) subStyle = 'streetwear_oversized';
    else if (/حجاب|عباي|فساتين|modest|abaya/.test(hay)) subStyle = 'modest_editorial';
    else if (/كلاسيك|بدل|classic|رياض|sport/.test(hay)) subStyle = 'classic_atelier';
  } else if (best.id === 'food') {
    if (/قهوة|كافيه|coffee|بن/.test(hay)) subStyle = 'specialty_coffee';
    else subStyle = 'culinary_dark';
  }
  return {
    niche: best.id,
    subStyle,
    accentColor: best.accent,
    categories: best.categories,
    heroTitle: best.heroTitle,
    source: 'local',
  };
}

type NicheEngineModule = typeof import('../../utils/nicheMediaEngine');
type EngineAnalysis = ReturnType<NicheEngineModule['sanitizeNicheAnalysis']>;

// Bidi/zero-width controls can spoof rendered copy; URL-like
// categories/titles are never storefront copy. Same rules the
// endpoint applies — repeated here because the client must not
// trust the payload either.
const INVISIBLE_RE =
  /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const URL_LIKE_RE =
  /(?:https?:\/\/|www\.)|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|eg|me|info|shop|store|link|xyz|online|site)\b/i;

function cleanAnalyzeText(value: string, max: number): string {
  return value
    .replace(INVISIBLE_RE, '')
    .replace(/[<>]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** WCAG contrast of a #rrggbb against white (accent usability). */
function accentContrastOnWhite(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) return 0;
  const digits = match[1];
  const channel = (i: number) => {
    const c = parseInt(digits.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return 1.05 / (luminance + 0.05);
}

/**
 * Map a sanitizeNicheAnalysis-validated engine analysis into the
 * modal draft shape, applying the aligned caps and the
 * bidi/URL/contrast rules. A low-contrast accent is dropped (no
 * suggestion) rather than offered as an invisible brand colour.
 */
function mapEngineAnalysis(
  analysis: NonNullable<EngineAnalysis>,
  source: 'ai' | 'local',
): NicheAnalysis {
  const categories = analysis.categories
    .map((c) => cleanAnalyzeText(c, ANALYZE_CAPS.category))
    .filter((c) => c && !URL_LIKE_RE.test(c))
    .slice(0, MAX_CATEGORIES);
  const products = analysis.products
    .map((prod) => ({
      id: newProductId(),
      title: cleanAnalyzeText(prod.title, ANALYZE_CAPS.productTitle),
      price: prod.price,
      category:
        prod.category &&
        !URL_LIKE_RE.test(cleanAnalyzeText(prod.category, ANALYZE_CAPS.category))
          ? cleanAnalyzeText(prod.category, ANALYZE_CAPS.category)
          : '',
      description: prod.description
        ? cleanAnalyzeText(prod.description, ANALYZE_CAPS.productDescription)
        : '',
      ...(prod.compareAtPrice && prod.compareAtPrice > prod.price
        ? { compareAt: prod.compareAtPrice }
        : {}),
    }))
    .filter((prod) => prod.title && !URL_LIKE_RE.test(prod.title))
    .slice(0, ANALYZE_CAPS.products);
  return {
    niche: analysis.niche,
    subStyle: analysis.subStyle,
    accentColor:
      accentContrastOnWhite(analysis.accentColor) >= 3
        ? analysis.accentColor
        : undefined,
    categories: categories.length ? categories : undefined,
    heroTitle:
      cleanAnalyzeText(analysis.heroTitle, ANALYZE_CAPS.heroTitle) || undefined,
    description:
      cleanAnalyzeText(analysis.description, ANALYZE_CAPS.description) ||
      undefined,
    products: products.length ? products : undefined,
    source,
  };
}

/**
 * Parse an endpoint payload through the shared engine sanitizer
 * (strict niche/subStyle enums, hex, price band, list caps) —
 * never a hand-rolled flexible parse. The engine is dynamic-
 * imported so it stays out of the entry bundle.
 */
function parseNicheAnalysis(
  engine: NicheEngineModule,
  raw: unknown,
  source: 'ai' | 'local',
): NicheAnalysis | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const obj =
    root.data && typeof root.data === 'object' ? root.data : root;
  const sanitized = engine.sanitizeNicheAnalysis(obj);
  if (!sanitized) return null;
  return { ...mapEngineAnalysis(sanitized, source), plan: extractPlan(raw) };
}

type TabId = 'identity' | 'images' | 'products' | 'contact';
type ImageKind = 'logo' | 'hero' | 'secondary';

const TABS: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
  { id: 'identity', label: 'الهوية والبراند', icon: <Store size={18} aria-hidden /> },
  { id: 'images', label: 'الصور الأساسية', icon: <ImageIcon size={18} aria-hidden /> },
  { id: 'products', label: 'المنتجات والتصنيفات', icon: <Package size={18} aria-hidden /> },
  { id: 'contact', label: 'التواصل والموقع', icon: <Phone size={18} aria-hidden /> },
];

/** Local draft — mirrors GlobalBrandPreviewData, strings never undefined. */
interface Draft {
  storeName: string;
  heroTitle: string;
  description: string;
  /** null = keep each template's original accent. */
  accentColor: string | null;
  /** null = keep each template's original font. */
  fontFamily: string | null;
  categories: string[];
  mergeCategories: boolean;
  productMergeMode: 'prepend' | 'only_mine';
  products: PreviewProductItem[];
  whatsapp: string;
  contactEmail: string;
  announcement: string;
  location: string;
  hours: string;
  instagram: string;
  facebook: string;
  tiktok: string;
  niche: string;
  subStyle: string;
  nicheBrief: string;
  nicheMatchImages: boolean;
  smartComplete: boolean;
  showStoreNameWithLogo: boolean;
  /** Explicit variants toggle; null = auto policy (apparel/footwear
   *  on, everything else off). */
  variantsOverride: boolean | null;
  /** Last planner plan; carried into apply as optional fields for
   *  context/merge/media workers. */
  plan: BrandPreviewPlan | null;
  /** Custom-niche-media results for the plan queries (cached in
   *  the profile at apply; bank backfills whatever they miss). */
  customMediaImages?: CustomMediaImage[];
  customMediaMeta?: CustomMediaMeta;
  /** Exact analysis-suggestion values filled into empty fields;
   *  purged on smartComplete off, merchant edits preserved. */
  suggestedFields?: BrandPreviewSuggestedFields;
}

const EMPTY_DRAFT: Draft = {
  storeName: '',
  heroTitle: '',
  description: '',
  accentColor: null,
  fontFamily: null,
  categories: [],
  mergeCategories: true,
  productMergeMode: 'prepend',
  products: [],
  whatsapp: '',
  contactEmail: '',
  announcement: '',
  location: '',
  hours: '',
  instagram: '',
  facebook: '',
  tiktok: '',
  niche: '',
  subStyle: '',
  nicheBrief: '',
  nicheMatchImages: true,
  smartComplete: true,
  showStoreNameWithLogo: true,
  variantsOverride: null,
  plan: null,
};

/**
 * Read the initial draft from context data. A few field names have
 * plausible aliases (accent/accentColor, hours/workingHours,
 * compareAt/compareAtPrice, mergeCategories/categoryMergeMode); read
 * any of them so the sheet stays correct whichever spelling the
 * context settled on. Writes send the primary name plus its alias.
 */
function draftFromData(data: GlobalBrandPreviewData | null | undefined): Draft {
  const raw = (data ?? {}) as unknown as Record<string, unknown>;
  const str = (...keys: string[]): string => {
    for (const key of keys) {
      const value = raw[key];
      if (typeof value === 'string') return value;
    }
    return '';
  };
  const nullableStr = (...keys: string[]): string | null => {
    const value = str(...keys);
    return value.trim() ? value : null;
  };
  const categories = Array.isArray(raw.categories)
    ? raw.categories.filter((c): c is string => typeof c === 'string').slice(0, MAX_CATEGORIES)
    : [];
  const products = Array.isArray(raw.products)
    ? (raw.products as Array<Record<string, unknown>>)
        .slice(0, MAX_PRODUCTS)
        .map((p, index) => ({
          id: typeof p.id === 'string' && p.id ? p.id : `preview-product-${index + 1}`,
          title: typeof p.title === 'string' ? p.title : '',
          price: typeof p.price === 'number' ? p.price : Number(p.price) || 0,
          compareAt:
            typeof p.compareAt === 'number'
              ? p.compareAt
              : typeof p.compareAtPrice === 'number'
                ? p.compareAtPrice
                : undefined,
          category: typeof p.category === 'string' ? p.category : '',
          description: typeof p.description === 'string' ? p.description : '',
        }))
    : [];
  return {
    storeName: str('storeName'),
    heroTitle: str('heroTitle'),
    description: str('description'),
    accentColor: nullableStr('accentColor', 'accent'),
    fontFamily: nullableStr('fontFamily', 'font'),
    categories,
    mergeCategories:
      typeof raw.mergeCategories === 'boolean'
        ? raw.mergeCategories
        : typeof raw.categoryMergeMode === 'boolean'
          ? raw.categoryMergeMode
          : true,
    productMergeMode: raw.productMergeMode === 'only_mine' ? 'only_mine' : 'prepend',
    products,
    whatsapp: str('whatsappPhone', 'whatsapp'),
    contactEmail: str('contactEmail', 'email'),
    announcement: str('announcementBar', 'announcement'),
    location: str('locationText', 'location'),
    hours: str('hours', 'workingHours'),
    instagram: str('instagramUrl', 'instagram'),
    facebook: str('facebookUrl', 'facebook'),
    tiktok: str('tiktokUrl', 'tiktok'),
    niche: str('niche'),
    subStyle: str('subStyle'),
    nicheBrief: str('nicheBrief'),
    nicheMatchImages: typeof raw.nicheMatchImages === 'boolean' ? raw.nicheMatchImages : true,
    smartComplete: typeof raw.smartComplete === 'boolean' ? raw.smartComplete : true,
    showStoreNameWithLogo: raw.showStoreNameWithLogo !== false,
    variantsOverride:
      typeof raw.variantsOverride === 'boolean' ? raw.variantsOverride : null,
    plan: extractPlan(raw.brandPreviewPlan ?? raw.plan ?? raw),
    customMediaImages: normalizeCustomMediaImages(raw.customMediaImages),
    customMediaMeta: normalizeCustomMediaMeta(raw.customMediaMeta),
    suggestedFields:
      raw.suggestedFields && typeof raw.suggestedFields === 'object'
        ? (raw.suggestedFields as BrandPreviewSuggestedFields)
        : undefined,
  };
}

/** smartComplete off: drop analysis suggestions still unedited
 *  (equal to their tag); merchant-entered/edited values survive. */
function purgeSuggestedFromDraft(draft: Draft): Draft {
  const tag = draft.suggestedFields;
  const next: Draft = { ...draft, smartComplete: false, suggestedFields: undefined };
  if (!tag) return next;
  if (tag.heroTitle && next.heroTitle === tag.heroTitle) next.heroTitle = '';
  if (tag.description && next.description === tag.description) next.description = '';
  if (tag.announcementBar && next.announcement === tag.announcementBar) {
    next.announcement = '';
  }
  if (tag.categories) {
    const tagged = new Set(tag.categories);
    next.categories = next.categories.filter((c) => !tagged.has(c));
  }
  if (tag.products) {
    next.products = next.products.filter(
      (product) =>
        !tag.products?.some(
          (t) => t.id === product.id && t.title === product.title && t.price === product.price,
        ),
    );
  }
  return next;
}

/** Chip switch pre-apply (integration G): switching niche/subStyle
 *  in the draft purges the previous analysis's ai draft — tagged
 *  fields still equal to their suggestion, the planner plan and
 *  its custom-media results — while merchant-typed/edited values
 *  survive. The context switch purge is the committed-state twin;
 *  this keeps the unapplied draft honest too. */
function purgeAiDraftForSwitch(
  draft: Draft,
  niche: string,
  subStyle: string,
): Draft {
  const tag = draft.suggestedFields;
  const tagStale =
    tag !== undefined &&
    ((tag.niche !== undefined && tag.niche !== niche) ||
      (tag.niche === niche &&
        tag.subStyle !== undefined &&
        tag.subStyle !== subStyle));
  const planStale =
    draft.plan !== null &&
    draft.plan.customNiche.baseNiche !== '' &&
    draft.plan.customNiche.baseNiche !== niche &&
    !draft.plan.customNiche.briefOverrodeSelection;
  // No stamp (legacy draft): a plan/tag from another niche is
  // still stale when the chip actually changes niche.
  const nicheChanged = draft.niche !== niche;
  const subStyleChanged = draft.subStyle !== subStyle;
  if (
    !tagStale &&
    !planStale &&
    !((nicheChanged || subStyleChanged) && (tag || draft.plan))
  ) {
    return { ...draft, niche, subStyle };
  }
  const purged = purgeSuggestedFromDraft({
    ...draft,
    smartComplete: draft.smartComplete,
  });
  return {
    ...purged,
    smartComplete: draft.smartComplete,
    niche,
    subStyle,
    plan: null,
    customMediaImages: undefined,
    customMediaMeta: undefined,
    suggestedFields: undefined,
  };
}

function newProductId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `preview-product-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

const inputClass =
  'min-h-11 w-full rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-base text-[#141517] placeholder:text-[#5A5E68]/70 outline-none transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/30 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-white/40';
const labelClass = 'mb-1.5 block text-sm font-bold text-[#141517] dark:text-white';
const hintClass = 'mt-1 text-xs leading-5 text-[#5A5E68] dark:text-white/55';
const errorClass = 'mt-1.5 text-sm font-semibold text-red-600 dark:text-red-400';

export const GlobalBrandPreviewModal: React.FC<GlobalBrandPreviewModalProps> = ({
  templateCount,
  onClose,
  onApplied,
}) => {
  const { data, urls, paused, generation, update, setPaused, clearAll, setImage, setProductImage } =
    useGlobalBrandPreview();
  const [tab, setTab] = useState<TabId>('identity');
  const [draft, setDraft] = useState<Draft>(() => draftFromData(data));
  const [categoryInput, setCategoryInput] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pasteSlot, setPasteSlot] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeStep, setAnalyzeStep] = useState(0);
  const [applyStep, setApplyStep] = useState<number | null>(null);
  const [nicheStatus, setNicheStatus] = useState<string | null>(null);
  const [mediaStatus, setMediaStatus] = useState<string | null>(null);
  const mediaSeqRef = useRef(0);
  const mediaResultRef = useRef<{
    images: CustomMediaImage[];
    meta: CustomMediaMeta;
  } | null>(null);
  const [suggestedAccent, setSuggestedAccent] = useState<string | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const categoryInputRef = useRef<HTMLInputElement>(null);
  const turnstileTokenRef = useRef<string | null>(null);
  const turnstileResetRef = useRef<(() => void) | null>(null);
  // Pending-analysis race guard: a clear / pause / account switch /
  // unmount while Gemini is in flight must win over the late
  // response. cancelPendingAnalysis bumps the sequence and aborts
  // the fetch; analyzeNiche re-checks sequence + generation +
  // paused before applying anything (including the local fallback
  // an abort would otherwise trigger).
  const analyzeSeqRef = useRef(0);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const latestGenerationRef = useRef(generation);
  latestGenerationRef.current = generation;
  const latestPausedRef = useRef(paused);
  latestPausedRef.current = paused;
  const cancelPendingAnalysis = () => {
    analyzeSeqRef.current += 1;
    mediaSeqRef.current += 1;
    analyzeAbortRef.current?.abort();
    analyzeAbortRef.current = null;
    setAnalyzing(false);
  };
  // Unmount (close) mid-flight: abort, never set state after.
  useEffect(
    () => () => {
      analyzeSeqRef.current += 1;
      analyzeAbortRef.current?.abort();
      analyzeAbortRef.current = null;
    },
    [],
  );
  // Pause toggled (TriggerBar) mid-flight: the pending result
  // belongs to the pre-pause draft — discard it.
  const prevPausedRef = useRef(paused);
  useEffect(() => {
    if (prevPausedRef.current === paused) return;
    prevPausedRef.current = paused;
    cancelPendingAnalysis();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);
  // Generation guard: if the profile was wiped/replaced under this
  // open sheet (account switch, clear, another tab), the local draft
  // belongs to the previous profile — reset it instead of letting
  // «تطبيق» resurrect the old merchant's data.
  const generationRef = useRef(generation);
  useEffect(() => {
    if (generationRef.current === generation) return;
    generationRef.current = generation;
    cancelPendingAnalysis();
    setDraft(draftFromData(data));
    setCategoryInput('');
    setConfirmClear(false);
    setNicheStatus(null);
    setMediaStatus(null);
    mediaResultRef.current = null;
    setSuggestedAccent(null);
    setErrors({
      form: 'البيانات اتغيّرت أو اتبدّل الحساب — راجع البيانات قبل التطبيق.',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation]);

  useEffect(() => {
    if (!analyzing) return;
    setAnalyzeStep(0);
    const timer = window.setInterval(
      () => setAnalyzeStep((step) => Math.min(step + 1, ANALYZE_STEPS_AR.length - 2)),
      1600,
    );
    return () => window.clearInterval(timer);
  }, [analyzing]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const filledLocal = useMemo(() => {
    let count = 0;
    const texts = [
      draft.storeName,
      draft.heroTitle,
      draft.description,
      draft.whatsapp,
      draft.contactEmail,
      draft.announcement,
      draft.location,
      draft.hours,
      draft.instagram,
      draft.facebook,
      draft.tiktok,
    ];
    count += texts.filter((t) => t.trim()).length;
    if (draft.niche) count += 1;
    if (draft.accentColor) count += 1;
    if (draft.fontFamily) count += 1;
    if (draft.categories.length) count += 1;
    count += draft.products.filter((p) => p.title.trim() || p.price > 0).length;
    // Only imageId-backed uploads count as merchant-entered; derived
    // niche URLs in `urls` (no backing imageId) are suggestions.
    if (data.logoImageId && urls?.logo) count += 1;
    if (data.heroImageId && urls?.hero) count += 1;
    if (data.secondaryImageId && urls?.secondary) count += 1;
    count += (data.products ?? []).filter(
      (p) => p.imageId && urls?.products?.[p.id],
    ).length;
    return count;
  }, [draft, urls, data]);

  const setSlotError = (slot: string, message: string | null) =>
    setErrors((prev) => {
      const next = { ...prev };
      if (message) next[slot] = message;
      else delete next[slot];
      return next;
    });

  const validateFile = (slot: string, file: File): boolean => {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type.toLowerCase())) {
      setSlotError(slot, 'الصيغة دي مش مدعومة — ارفع صورة JPG أو PNG أو WebP أو AVIF. ملفات SVG وHTML ممنوعة.');
      return false;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setSlotError(slot, 'الصورة كبيرة أوي (أكتر من 10 ميجا). جرّب صورة أصغر.');
      return false;
    }
    setSlotError(slot, null);
    return true;
  };

  const handleImage = async (kind: ImageKind, file: File | null) => {
    if (file && !validateFile(kind, file)) return;
    setBusySlot(kind);
    try {
      await setImage(kind, file);
      setSlotError(kind, null);
    } catch (err) {
      setSlotError(
        kind,
        err instanceof Error && err.message
          ? err.message
          : 'معرفناش نرفع الصورة. جرّب تاني، ولو المشكلة فضلت جرّب صورة تانية.',
      );
    } finally {
      setBusySlot(null);
    }
  };

  /** Removing a derived (suggested) niche image: there is no upload
   *  to delete, so turn niche-image matching off — in the draft and
   *  immediately in the committed profile, like image uploads. */
  const removeDerivedImage = () => {
    set('nicheMatchImages', false);
    update({ nicheMatchImages: false }, generationRef.current);
  };

  const handleProductImage = async (productId: string, file: File | null) => {
    const slot = `product-${productId}`;
    if (file && !validateFile(slot, file)) return;
    setBusySlot(slot);
    try {
      await setProductImage(productId, file);
      setSlotError(slot, null);
    } catch (err) {
      setSlotError(
        slot,
        err instanceof Error && err.message ? err.message : 'معرفناش نرفع صورة المنتج. جرّب تاني.',
      );
    } finally {
      setBusySlot(null);
    }
  };



  /** Wait for a FRESH Turnstile token (tokens are single-use: the
   *  analyze call consumed the previous one). Resets the widget
   *  and polls; in monitor mode (no local block) a tokenless
   *  request may proceed after a short grace period. Returns
   *  undefined when proceeding tokenless, null when blocked. */
  const waitFreshTurnstileToken = async (
    usedToken: string | null,
    timeoutMs = 10000,
  ): Promise<string | undefined | null> => {
    turnstileResetRef.current?.();
    const deadline = Date.now() + timeoutMs;
    const graceDeadline = Date.now() + 2500;
    while (Date.now() < deadline) {
      const token = turnstileTokenRef.current;
      if (token && token !== usedToken) return token;
      if (
        Date.now() > graceDeadline &&
        !turnstileLocalBlock(BRAND_PREVIEW_AI_LOCAL_ACTION, token)
      ) {
        return token && token !== usedToken ? token : undefined;
      }
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => window.setTimeout(resolve, 200));
    }
    return turnstileLocalBlock(
      BRAND_PREVIEW_AI_LOCAL_ACTION,
      turnstileTokenRef.current,
    )
      ? null
      : undefined;
  };

  /**
   * Custom-niche-media call (integration G): planner
   * mediaDirective/imageSearchQueries -> POST
   * /api/brand-preview/custom-niche-media with a fresh Turnstile
   * token. Results cache in-session + in the draft/profile;
   * the verified niche bank backfills at render whatever the
   * providers could not cover. Failure never blocks analyze or
   * apply — feedback says the bank is carrying the images.
   * Returns the feedback line (also set as mediaStatus).
   */
  const fetchCustomMedia = async (input: {
    plan: BrandPreviewPlan;
    niche: string;
    subStyle: string;
    usedToken: string | null;
    isCurrent: () => boolean;
  }): Promise<string | null> => {
    const queries =
      input.plan.imageSearchQueries.length > 0
        ? input.plan.imageSearchQueries
        : input.plan.mediaDirective.queries.map((q) => q.query);
    if (queries.length === 0) return null;
    const brief = (draft.nicheBrief.trim() || draft.description.trim()).slice(0, 300);
    const cacheKey = customMediaCacheKey({
      niche: input.niche,
      subStyle: input.subStyle,
      brief,
      queries,
    });
    const applyResult = (
      images: CustomMediaImage[],
      meta: CustomMediaMeta,
      feedback: string,
    ): string => {
      mediaResultRef.current = { images, meta };
      if (input.isCurrent()) {
        setDraft((prev) => ({
          ...prev,
          customMediaImages: images,
          customMediaMeta: meta,
        }));
        setMediaStatus(feedback);
      }
      return feedback;
    };
    const cached = customMediaSessionCache.get(cacheKey);
    if (cached) {
      return applyResult(
        cached.images,
        cached.meta,
        `صور مجالك جاهزة من الكاش: ${cached.images.length} صورة هتتوزع على كل القوالب.`,
      );
    }
    if (
      draft.customMediaMeta?.cacheKey === cacheKey &&
      draft.customMediaImages?.length
    ) {
      return applyResult(
        draft.customMediaImages,
        draft.customMediaMeta,
        `صور مجالك محفوظة: ${draft.customMediaImages.length} صورة هتتوزع على كل القوالب.`,
      );
    }
    const seq = ++mediaSeqRef.current;
    setMediaStatus('جارٍ تجهيز صور مجالك المخصص…');
    try {
      const token = await waitFreshTurnstileToken(input.usedToken);
      if (!input.isCurrent() || seq !== mediaSeqRef.current) return null;
      if (token === null) {
        const feedback =
          'التحقق الأمني لسه بيجهّز، فصور المجال هتيجي من بنك الصور الموثّق دلوقتي — تقدر تعيد التحليل بعد لحظة.';
        setMediaStatus(feedback);
        return feedback;
      }
      const controller = new AbortController();
      const timer = window.setTimeout(
        () => controller.abort(),
        CUSTOM_MEDIA_TIMEOUT_MS,
      );
      try {
        const res = await fetch('/api/brand-preview/custom-niche-media', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'x-turnstile-token': token } : {}),
          },
          body: JSON.stringify({
            storeName: draft.storeName.trim().slice(0, 80),
            brief,
            description: brief,
            niche: input.niche,
            subStyle: input.subStyle || undefined,
            queries: queries.slice(0, 6),
            categories: draft.categories,
            products: draft.products
              .map((prod) => prod.title.trim())
              .filter(Boolean)
              .slice(0, 12),
            targetCount: 48,
            orientation:
              input.plan.mediaDirective.orientation === 'mixed'
                ? 'any'
                : input.plan.mediaDirective.orientation,
            turnstileToken: token,
            lang: 'ar',
          }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`custom-niche-media ${res.status}`);
        const payload = (await res.json().catch(() => null)) as
          | Record<string, unknown>
          | null;
        const images = normalizeCustomMediaImages(payload?.images) ?? [];
        if (!input.isCurrent() || seq !== mediaSeqRef.current) return null;
        if (images.length === 0) throw new Error('custom-niche-media: no images');
        const meta: CustomMediaMeta = {
          cacheKey,
          source:
            typeof payload?.source === 'string' ? payload.source : 'providers',
          cached: payload?.cached === true,
          backfilled:
            typeof payload?.backfilled === 'number' ? payload.backfilled : 0,
          count: images.length,
          fetchedAt: Date.now(),
        };
        customMediaSessionCache.set(cacheKey, { images, meta });
        const feedback =
          meta.source === 'niche-bank'
            ? `جهّزنا ${images.length} صورة من بنك صور مجالك الموثّق، هتتوزع على كل القوالب.`
            : `جهّزنا ${images.length} صورة لمجالك المخصص${meta.backfilled > 0 ? ` (منها ${meta.backfilled} من بنك الصور الموثّق)` : ''}، هتتوزع على كل القوالب.`;
        return applyResult(images, meta, feedback);
      } finally {
        window.clearTimeout(timer);
        // Single-use token spent: mint the next one.
        turnstileResetRef.current?.();
      }
    } catch {
      if (!input.isCurrent() || seq !== mediaSeqRef.current) return null;
      const feedback =
        'معرفناش نجيب صور مخصصة دلوقتي، فصور مجالك هتيجي من بنك الصور الموثّق — القوالب هتتكيّف عادي.';
      setMediaStatus(feedback);
      return feedback;
    }
  };

  const applyNicheAnalysis = (result: NicheAnalysis) => {
    setDraft((prev) => {
      // Analysis landed on a different niche than the draft's ai
      // tag: purge the old niche's unedited suggestions first so
      // they never leak into (or get baked under) the new niche.
      const base =
        prev.suggestedFields &&
        prev.suggestedFields.niche !== undefined &&
        prev.suggestedFields.niche !== result.niche
          ? {
              ...purgeSuggestedFromDraft(prev),
              smartComplete: prev.smartComplete,
            }
          : prev;
      const next: Draft = {
        ...base,
        niche: result.niche,
        subStyle:
          result.subStyle &&
          (NICHE_SUBSTYLES[result.niche] ?? []).some((x) => x.id === result.subStyle)
            ? result.subStyle
            : '',
      };
      if (prev.smartComplete) {
        // Fill only what is still empty — never overwrite the merchant.
        // Tag exactly what analysis filled: suggestions are not baked
        // permanently; smartComplete off purges unedited tagged values.
        // The tag is stamped with the niche/subStyle it ran for, so
        // a later chip switch (draft or committed) purges it as
        // stale instead of leaking into the new niche.
        const tag: BrandPreviewSuggestedFields = {
          // Same-niche re-analysis keeps still-matching tags so a
          // later smartComplete-off still purges them.
          ...(base.suggestedFields?.niche === result.niche
            ? base.suggestedFields
            : {}),
          niche: result.niche,
          ...(next.subStyle ? { subStyle: next.subStyle } : {}),
        };
        if (!next.heroTitle.trim() && result.heroTitle) {
          next.heroTitle = result.heroTitle;
          tag.heroTitle = result.heroTitle;
        }
        if (!next.description.trim() && result.description) {
          next.description = result.description;
          tag.description = result.description;
        }
        if (next.categories.length === 0 && result.categories?.length) {
          next.categories = result.categories;
          tag.categories = [...result.categories];
        }
        if (next.products.length === 0 && result.products?.length) {
          next.products = result.products;
          tag.products = result.products.map((prod) => ({
            id: prod.id,
            title: prod.title,
            price: prod.price,
          }));
        }
        next.suggestedFields = tag;
      }
      return {
        ...next,
        // A fresh plan replaces the old one; a local (plan-less)
        // analysis for a different niche drops the stale plan.
        plan:
          result.plan ??
          (prev.niche === result.niche ? prev.plan : null),
        ...(result.plan && result.plan !== prev.plan
          ? { customMediaImages: undefined, customMediaMeta: undefined }
          : {}),
      };
    });
    setAnalyzeStep(ANALYZE_STEPS_AR.length - 1);
    setSuggestedAccent(
      result.accentColor && result.accentColor !== draft.accentColor ? result.accentColor : null,
    );
    const sub = result.subStyle ? ` — ${subStyleLabel(result.niche, result.subStyle)}` : '';
    const custom = result.plan?.customNiche;
    const customNote = custom
      ? ` مجالك المخصص: «${custom.labelAr}»${custom.briefOverrodeSelection ? ' — وصفك تقدّم على اختيار المجال اليدوي.' : '.'}`
      : '';
    const displayLabel = custom?.isCustom ? custom.labelAr : `${nicheLabel(result.niche)}${sub}`;
    setNicheStatus(
      result.source === 'ai'
        ? `تم تحليل نشاطك: ${displayLabel}.${customNote} راجع البيانات واضغط تطبيق.`
        : `التحليل الذكي مش متاح دلوقتي، فطبّقنا وصفك محليًا: ${displayLabel}.${customNote} تقدر تغيّر المجال يدويًا.`,
    );
  };

  const analyzeNiche = async () => {
    if (analyzing) return;
    const seq = ++analyzeSeqRef.current;
    const startGeneration = generation;
    const startPaused = paused;
    const isCurrent = () =>
      seq === analyzeSeqRef.current &&
      latestGenerationRef.current === startGeneration &&
      latestPausedRef.current === startPaused;
    const storeName = draft.storeName.trim().slice(0, 80);
    const brief = (draft.nicheBrief.trim() || draft.description.trim()).slice(0, 300);

    // Local analysis through the shared engine (dynamic import —
    // lazy chunk), with the inline classifier as last resort.
    const localAnalysis = async (): Promise<NicheAnalysis> => {
      try {
        const engine = await import('../../utils/nicheMediaEngine');
        // Empty input with a niche already picked: suggest that
        // niche's bank copy instead of classifying nothing.
        const sanitized =
          !storeName && !brief && draft.niche
            ? engine.sanitizeNicheAnalysis({
                niche: draft.niche,
                subStyle: draft.subStyle || undefined,
              })
            : engine.analyzeNicheLocally({ storeName, description: brief });
        if (sanitized) return mapEngineAnalysis(sanitized, 'local');
      } catch {
        /* inline fallback below */
      }
      return analyzeNicheLocallyInline(storeName, brief);
    };

    setAnalyzing(true);
    setNicheStatus(null);
    try {
      // Empty input short-circuits locally: no request, no Gemini
      // quota, no Turnstile token burned on a content-free call.
      if (!storeName && !brief) {
        const local = await localAnalysis();
        if (isCurrent()) applyNicheAnalysis(local);
        return;
      }
      // Existing protected-form pattern: in enforce mode a missing
      // token blocks locally with the wait copy; in monitor mode
      // the request proceeds and the server verifies + logs.
      if (
        turnstileLocalBlock(
          BRAND_PREVIEW_AI_LOCAL_ACTION,
          turnstileTokenRef.current,
        )
      ) {
        if (isCurrent()) setNicheStatus(TURNSTILE_WAIT_AR);
        return;
      }
      const controller = new AbortController();
      analyzeAbortRef.current = controller;
      const timer = window.setTimeout(
        () => controller.abort(),
        ANALYZE_TIMEOUT_MS,
      );
      try {
        const token = turnstileTokenRef.current ?? undefined;
        const res = await fetch('/api/brand-preview/analyze-niche', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // Server reads body turnstileToken first, then this
            // header (api/_lib/turnstile.ts extractToken).
            ...(token ? { 'x-turnstile-token': token } : {}),
          },
          body: JSON.stringify({
            storeName,
            // Brief is PRIMARY; selected niche is only a hint.
            brief,
            description: brief,
            selectedNiche: draft.niche || undefined,
            selectedSubStyle: draft.subStyle || undefined,
            categories: draft.categories,
            productTitles: draft.products
              .map((prod) => prod.title.trim())
              .filter(Boolean)
              .slice(0, 12),
            variantsOverride: draft.variantsOverride,
            turnstileToken: token,
            lang: 'ar',
            customize: true,
          }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`analyze-niche ${res.status}`);
        const payload = await res.json().catch(() => null);
        const engine = await import('../../utils/nicheMediaEngine');
        const parsed = parseNicheAnalysis(
          engine,
          payload,
          // 'gemini' (current), 'ai_gemini'/'ai'/'cache' spellings
          // all mean the AI planner answered; anything else local.
          ['gemini', 'ai_gemini', 'ai', 'cache'].includes(payload?.source) ||
            payload?.sourceKind === 'ai_gemini'
            ? 'ai'
            : 'local',
        );
        if (!parsed) throw new Error('analyze-niche: unusable payload');
        // Late response after clear/pause/switch: discard, the
        // cleared draft must stay cleared.
        if (isCurrent()) {
          applyNicheAnalysis(parsed);
          // Planner queries -> custom-niche-media with a FRESH
          // Turnstile token (the analyze token is spent). Bank
          // backfills at render; failure only changes feedback.
          if (parsed.plan && draft.nicheMatchImages) {
            await fetchCustomMedia({
              plan: parsed.plan,
              niche: parsed.niche,
              subStyle: parsed.subStyle,
              usedToken: token ?? null,
              isCurrent,
            });
          }
        }
      } catch {
        // Cancelled by clear/pause/unmount: stay silent — falling
        // back to local here would resurrect the cleared draft.
        if (!isCurrent()) return;
        // Endpoint down / captcha rejected / 15s abort: the local
        // classifier always answers, so analysis never dead-ends.
        const local = await localAnalysis();
        if (isCurrent()) applyNicheAnalysis(local);
      } finally {
        window.clearTimeout(timer);
        if (analyzeAbortRef.current === controller) {
          analyzeAbortRef.current = null;
        }
        // Tokens are single-use: mint a fresh one for the next try.
        turnstileResetRef.current?.();
      }
    } finally {
      if (seq === analyzeSeqRef.current) setAnalyzing(false);
    }
  };

  /** Multi-file product drop: 3-6 images become product rows + IDB images. */
  const handleProductFiles = async (files: File[]) => {
    const capacity = MAX_PRODUCTS - draft.products.length;
    if (capacity <= 0) {
      setSlotError('product-strip', `وصلت للحد الأقصى ${MAX_PRODUCTS} منتج.`);
      return;
    }
    const taken = files.slice(0, capacity);
    const rows: PreviewProductItem[] = taken.map((file, i) => {
      const cleaned = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
      const generic = /^(img|dsc|photo|image|screenshot|whatsapp|pxl|mvimg)\b/i.test(cleaned) || /^\d+$/.test(cleaned);
      return {
        id: newProductId(),
        title: !generic && cleaned ? cleaned.slice(0, 60) : `منتج ${draft.products.length + i + 1}`,
        price: 0,
        category: draft.categories[0] ?? '',
        description: '',
      };
    });
    set('products', [...draft.products, ...rows]);
    setBusySlot('product-strip');
    setSlotError(
      'product-strip',
      files.length > capacity ? `أخدنا أول ${capacity} صور بس — ده الحد الأقصى المتاح.` : null,
    );
    let failed = 0;
    for (let i = 0; i < rows.length; i += 1) {
      try {
        await setProductImage(rows[i].id, taken[i]);
      } catch {
        failed += 1;
      }
    }
    if (failed > 0) {
      setSlotError('product-strip', `${failed} صورة معرفناش نرفعها — جرّب ترفعها لوحدها من صف المنتج.`);
    }
    setBusySlot(null);
  };

  const addCategory = () => {
    const value = categoryInput.trim();
    if (!value) return;
    if (draft.categories.length >= MAX_CATEGORIES) {
      setSlotError('categories', `الحد الأقصى ${MAX_CATEGORIES} تصنيفات.`);
      return;
    }
    if (draft.categories.includes(value)) {
      setSlotError('categories', 'التصنيف ده مضاف بالفعل.');
      return;
    }
    setSlotError('categories', null);
    set('categories', [...draft.categories, value]);
    setCategoryInput('');
    categoryInputRef.current?.focus();
  };

  const updateProduct = (id: string, patch: Partial<PreviewProductItem>) =>
    set(
      'products',
      draft.products.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );

  const removeProduct = (id: string) => {
    set(
      'products',
      draft.products.filter((p) => p.id !== id),
    );
    // Best-effort: drop its uploaded image from the preview too.
    void Promise.resolve(setProductImage(id, null)).catch(() => undefined);
  };

  const apply = async () => {
    if (applyStep !== null) return;
    // Social links must belong to their own network (@handle is
    // expanded to that network's domain); a wrong-domain link is a
    // visible error here, never silently dropped at apply time.
    const socialChecks = [
      ['instagram', validateBrandPreviewSocial('instagram', draft.instagram)],
      ['facebook', validateBrandPreviewSocial('facebook', draft.facebook)],
      ['tiktok', validateBrandPreviewSocial('tiktok', draft.tiktok)],
    ] as const;
    const nextErrors: Record<string, string> = {};
    for (const [field, result] of socialChecks) {
      if (result.errorAr) nextErrors[field] = result.errorAr;
    }
    const email = draft.contactEmail.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors.contactEmail = 'الإيميل ده شكله مش مظبوط — راجعه وحاول تاني.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...nextErrors }));
      setTab('contact');
      return;
    }
    // smartComplete off: analysis suggestions still unedited are
    // purged, never baked into the saved profile; edited/merchant
    // values survive. On: the tag persists so a later off purges.
    const effective = draft.smartComplete ? draft : purgeSuggestedFromDraft(draft);
    // Applying commits the current draft; a late analysis result
    // must not mutate it afterwards.
    cancelPendingAnalysis();
    // Custom-niche-media at apply (integration G): a plan whose
    // images were not fetched at analyze time (stored draft,
    // token wait, earlier failure) fetches now with a fresh
    // Turnstile token; cache hits skip the call entirely. The
    // bank backfills at render on any failure.
    let mediaFeedback: string | null = mediaStatus;
    let customMediaImages = draft.customMediaImages;
    let customMediaMeta = draft.customMediaMeta;
    if (draft.plan && draft.nicheMatchImages && draft.niche) {
      const queries =
        draft.plan.imageSearchQueries.length > 0
          ? draft.plan.imageSearchQueries
          : draft.plan.mediaDirective.queries.map((q) => q.query);
      const cacheKey = customMediaCacheKey({
        niche: draft.niche,
        subStyle: draft.subStyle,
        brief: (draft.nicheBrief.trim() || draft.description.trim()).slice(0, 300),
        queries,
      });
      if (customMediaMeta?.cacheKey !== cacheKey || !customMediaImages?.length) {
        setApplyStep(APPLY_STEPS_AR.length - 1);
        const applyGeneration = generationRef.current;
        mediaFeedback = await fetchCustomMedia({
          plan: draft.plan,
          niche: draft.niche,
          subStyle: draft.subStyle,
          usedToken: null,
          isCurrent: () => generationRef.current === applyGeneration,
        });
        if (mediaResultRef.current?.meta.cacheKey === cacheKey) {
          customMediaImages = mediaResultRef.current.images;
          customMediaMeta = mediaResultRef.current.meta;
        }
      }
    }
    const patch = {
      storeName: draft.storeName.trim(),
      heroTitle: effective.heroTitle.trim(),
      description: effective.description.trim(),
      accentColor: draft.accentColor,
      accent: draft.accentColor,
      fontFamily: draft.fontFamily,
      font: draft.fontFamily,
      categories: effective.categories,
      mergeCategories: draft.mergeCategories,
      categoryMergeMode: draft.mergeCategories,
      productMergeMode: draft.productMergeMode,
      products: effective.products
        .filter((p) => p.title.trim() || p.price > 0)
        .map((p) => ({
          ...p,
          title: p.title.trim(),
          compareAtPrice: p.compareAt,
          category: p.category?.trim() ?? '',
          description: p.description?.trim() ?? '',
        })),
      whatsapp: draft.whatsapp.trim(),
      contactEmail: email,
      email,
      announcement: effective.announcement.trim(),
      location: draft.location.trim(),
      hours: draft.hours.trim(),
      workingHours: draft.hours.trim(),
      instagram: draft.instagram.trim(),
      facebook: draft.facebook.trim(),
      tiktok: draft.tiktok.trim(),
      niche: draft.niche || undefined,
      subStyle: draft.subStyle || undefined,
      nicheBrief: draft.nicheBrief.trim() || undefined,
      nicheMatchImages: draft.nicheMatchImages,
      smartComplete: draft.smartComplete,
      showStoreNameWithLogo: draft.showStoreNameWithLogo,
      suggestedFields: draft.smartComplete ? draft.suggestedFields : undefined,
      // Planner plan (optional fields — context/merge/media workers
      // consume what they support; unknown fields are inert).
      variantsOverride: draft.variantsOverride,
      variantsEnabled: effectiveVariants.enabled,
      variantDecision: draft.plan?.variantDecision ?? effectiveVariants,
      customNiche: draft.plan?.customNiche,
      customNicheLabel: draft.plan?.customNiche.labelAr,
      mediaDirective: draft.plan?.mediaDirective,
      imageSearchQueries: draft.plan?.imageSearchQueries,
      specialTemplatePlans: draft.plan?.specialTemplatePlans,
      archetypeCopyVariants: draft.plan?.archetypeCopyVariants,
      brandPreviewPlan: draft.plan ?? undefined,
      customMediaImages: draft.plan ? customMediaImages : undefined,
      customMediaMeta: draft.plan ? customMediaMeta : undefined,
    };
    // Apply-to-all feedback: staged Arabic steps while the profile
    // commits and the catalogue behind the sheet re-renders.
    for (let step = 0; step < APPLY_STEPS_AR.length; step += 1) {
      setApplyStep(step);
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => window.setTimeout(resolve, 240));
    }
    const applied = update(
      patch as Partial<GlobalBrandPreviewData>,
      generationRef.current,
    );
    if (!applied) {
      setApplyStep(null);
      setErrors((prev) => ({
        ...prev,
        form: 'البيانات اتغيّرت أو اتبدّل الحساب — راجع البيانات قبل التطبيق.',
      }));
      return;
    }
    // Paused rule: «تطبيق» unpauses — applying means "show this on
    // the templates", never an applied-but-invisible profile.
    if (paused) setPaused(false);
    onApplied?.(
      mediaFeedback
        ? `تم تطبيق بيانات متجرك على الـ${templateCount} قالب. ${mediaFeedback}`
        : undefined,
    );
    onClose();
  };

  const effectiveVariants =
    draft.variantsOverride === null && draft.plan
      ? draft.plan.variantDecision
      : defaultVariantDecision({
          niche: draft.niche || null,
          subStyle: draft.subStyle || null,
          brief: draft.nicheBrief || draft.description,
          override: draft.variantsOverride,
        });
  const committedClearCounts = brandPreviewClearCounts({ data });
  const clearCounts = {
    products: Math.max(
      committedClearCounts.products,
      draft.products.filter((prod) => prod.title.trim()).length,
    ),
    // imageId-backed uploads only — derived niche suggestions are
    // not merchant images and must not inflate the delete warning.
    images: committedClearCounts.images,
  };
  const clearEverything = () => {
    // A pending analysis must not repopulate the draft we are
    // about to clear (abort + sequence bump before wiping).
    cancelPendingAnalysis();
    // Our own clear bumps the generation; pre-accept that exact
    // bump so the guard above does not warn about our own action.
    generationRef.current = generation + 1;
    clearAll();
    setDraft(EMPTY_DRAFT);
    setApplyStep(null);
    setAnalyzeStep(0);
    setNicheStatus(null);
    setMediaStatus(null);
    setSuggestedAccent(null);
    setCategoryInput('');
    setErrors({});
    setConfirmClear(false);
  };

  /** Upload card used for logo / hero / secondary (drag/drop/paste).
   *  `derived` = niche-suggested URL with no backing imageId: it is
   *  labeled as suggested (never as the merchant's upload) and its
   *  remove turns niche-image matching off instead of no-op'ing. */
  const renderImageCard = (
    kind: ImageKind,
    title: string,
    hint: string,
    previewUrl: string | undefined,
    aspectClass: string,
    derived = false,
  ) => (
    <div>
      <span className={labelClass}>
        {title}
        {derived && previewUrl && (
          <span className="ms-2 rounded-full bg-[#F97316]/15 px-2 py-0.5 text-xs font-bold text-[#9A3412] dark:text-[#FDBA74]">
            صورة مقترحة حسب المجال
          </span>
        )}
      </span>
      <DragDropImageZone
        maxBytes={MAX_IMAGE_BYTES}
        label={title}
        previewUrl={previewUrl}
        aspectClass={aspectClass}
        busy={busySlot === kind}
        hint={
          derived && previewUrl
            ? 'دي صورة مقترحة حسب مجال نشاطك، مش من رفعك — ارفع صورتك أو أوقف الصور المقترحة.'
            : hint
        }
        error={errors[kind] ?? null}
        onError={(msg) => setSlotError(kind, msg)}
        pasteActive={pasteSlot === kind}
        onActivate={() => setPasteSlot(kind)}
        onFile={(file) => void handleImage(kind, file)}
        onRemove={
          previewUrl
            ? derived
              ? removeDerivedImage
              : () => void handleImage(kind, null)
            : undefined
        }
        changeLabel="تغيير"
        removeLabel={derived ? 'إيقاف المقترحة' : 'حذف'}
      />
    </div>
  );


  const renderToggle = (
    label: string,
    desc: string,
    checked: boolean,
    onToggle: () => void,
  ) => (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-black/[0.03] px-4 py-2 dark:bg-white/5">
      <div className="min-w-0">
        <p className="text-sm font-bold">{label}</p>
        <p className="mt-0.5 text-xs leading-5 text-[#5A5E68] dark:text-white/55">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className="flex min-h-11 shrink-0 items-center"
      >
        <span className={`relative block h-8 w-14 rounded-full transition ${checked ? 'bg-[#C2410C]' : 'bg-black/20 dark:bg-white/25'}`}>
          <span
            className="absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all"
            style={{ insetInlineStart: checked ? '1.75rem' : '0.25rem' }}
          />
        </span>
      </button>
    </div>
  );

  return (
    <AccessibleModal
      label="جرّب بيانات متجرك على كل القوالب"
      onClose={onClose}
      dir="rtl"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center sm:p-4"
      panelClassName="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white text-[#141517] shadow-2xl dark:bg-[#141517] dark:text-white sm:max-w-[680px] sm:rounded-3xl"
    >
      {/* Header */}
      <div className="flex shrink-0 items-start gap-3 px-5 pb-3 pt-5 sm:px-6">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-black leading-7">جرّب بيانات متجرك على كل القوالب</h2>
          <p className="mt-1 text-sm leading-6 text-[#5A5E68] dark:text-white/60">
            كل الحقول اختيارية — املأ اللي تحب تشوفه بس، والباقي يفضل زي ما هو في كل قالب من الـ
            {templateCount} قالب.
          </p>
          {paused && (
            <p className="mt-2 rounded-xl bg-amber-500/15 px-3 py-2 text-sm font-bold leading-6 text-amber-700 dark:text-amber-300">
              المعاينة متوقفة مؤقتًا دلوقتي — أول ما تضغط «تطبيق» هتشتغل وتظهر على القوالب.
            </p>
          )}
          {errors.form && (
            <p role="alert" className={errorClass}>
              {errors.form}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-black/10 text-[#141517] transition hover:border-[#F97316] hover:text-[#F97316] dark:border-white/15 dark:text-white"
        >
          <X size={20} aria-hidden />
        </button>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="أقسام بيانات المتجر"
        className="flex shrink-0 gap-1.5 overflow-x-auto px-5 pb-3 sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {TABS.map((item) => {
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold transition ${
                selected
                  ? 'bg-[#F97316] text-[#141517]'
                  : 'bg-black/[0.04] text-[#141517] hover:bg-black/[0.08] dark:bg-white/10 dark:text-white dark:hover:bg-white/15'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-1 sm:px-6">
        <div className="pb-5"><Suspense fallback={null}><BrandAiSurface storeName={draft.storeName} niche={draft.niche} brief={draft.nicheBrief} categories={draft.categories}
          onApplyLogoDna={(dna) => setDraft((prev) => ({ ...prev, accentColor: dna.accentColor ?? prev.accentColor, fontFamily: dna.fontFamily ?? prev.fontFamily, heroTitle: dna.taglineAr ?? prev.heroTitle }))}
          onFillProduct={(draftProduct) => setDraft((prev) => ({ ...prev, categories: prev.categories.includes(draftProduct.category) ? prev.categories : [...prev.categories, draftProduct.category].slice(0, 4), products: [{ id: `ai-${Date.now()}`, title: draftProduct.name, price: draftProduct.price ?? 0, category: draftProduct.category, description: draftProduct.description }, ...prev.products].slice(0, 12) }))}
          onPickTemplate={() => onClose()} /></Suspense></div>
        {tab === 'identity' && (
          <div role="tabpanel" className="space-y-5">
            {/* Module 3 — niche */}
            <fieldset>
              <legend className={labelClass}>مجال نشاطك</legend>
              <div className="grid grid-cols-3 gap-2">
                {NICHES.map((niche) => {
                  const selected = draft.niche === niche.id;
                  return (
                    <button
                      key={niche.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        // Chip switch pre-apply purges the old
                        // niche's ai draft (tagged suggestions,
                        // plan, custom media); merchant values stay.
                        setDraft((prev) =>
                          purgeAiDraftForSwitch(
                            prev,
                            selected ? '' : niche.id,
                            selected
                              ? ''
                              : prev.niche === niche.id
                                ? prev.subStyle
                                : '',
                          ),
                        );
                        setMediaStatus(null);
                        setSuggestedAccent(null);
                        setNicheStatus(
                          selected
                            ? null
                            : draft.nicheMatchImages
                              ? `اخترت مجال ${niche.label} — الصور هتتوحد حسب مجالك على كل القوالب.`
                              : `اخترت مجال ${niche.label} — وتوحيد الصور متوقف زي ما اخترت.`,
                        );
                      }}
                      className={`flex min-h-11 items-center justify-center rounded-full border px-2 py-2 text-center text-[13px] font-bold leading-5 transition ${
                        selected
                          ? 'border-[#F97316] bg-[#F97316] text-[#141517]'
                          : 'border-black/12 hover:border-[#F97316]/70 dark:border-white/15'
                      }`}
                    >
                      {niche.label}
                    </button>
                  );
                })}
              </div>
              {draft.niche && (NICHE_SUBSTYLES[draft.niche] ?? []).length > 0 && (
                <div className="mt-3">
                  <span className="mb-1.5 block text-sm font-bold">الستايل الأقرب لنشاطك</span>
                  <div className="flex flex-wrap gap-2">
                    {NICHE_SUBSTYLES[draft.niche].map((sub) => {
                      const selected = draft.subStyle === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            setDraft((prev) =>
                              purgeAiDraftForSwitch(
                                prev,
                                prev.niche,
                                selected ? '' : sub.id,
                              ),
                            );
                            setMediaStatus(null);
                          }}
                          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold transition ${
                            selected
                              ? 'border-[#EA580C] bg-[#EA580C]/10 text-[#C2410C] dark:text-[#FDBA74]'
                              : 'border-black/12 hover:border-[#F97316]/70 dark:border-white/15'
                          }`}
                        >
                          {sub.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="mt-4">
                <label htmlFor={`${uid}-nicheBrief`} className={labelClass}>
                  احكيلنا عن نشاطك في سطر
                </label>
                <input
                  id={`${uid}-nicheBrief`}
                  className={inputClass}
                  value={draft.nicheBrief}
                  maxLength={300}
                  onChange={(e) => set('nicheBrief', e.target.value)}
                  placeholder="مثال: ببيع ملابس شبابي ستريت وير أونلاين"
                />
                <p className={hintClass}>
                  وصفك هو الأساس في التحليل — لو كتبت وصف مختلف عن المجال اللي اخترته، هنمشي ورا وصفك ونسمّي مجالك المخصص منه.
                </p>
              </div>
              <TurnstileWidget
                action={BRAND_PREVIEW_AI_ACTION}
                onToken={(token) => {
                  turnstileTokenRef.current = token;
                }}
                resetRef={turnstileResetRef}
                theme="auto"
                language="ar"
                className="mt-3 flex justify-center empty:mt-0"
              />
              <button
                type="button"
                disabled={analyzing || (!draft.nicheBrief.trim() && !draft.storeName.trim() && !draft.niche)}
                onClick={() => void analyzeNiche()}
                className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#C2410C] px-5 text-base font-bold text-white transition enabled:hover:bg-[#9A3412] disabled:opacity-40"
              >
                {analyzing ? (
                  <Loader2 size={19} className="animate-spin" aria-hidden />
                ) : (
                  <Sparkles size={19} aria-hidden />
                )}
                {analyzing ? 'جارٍ تحليل نشاطك…' : 'تحليل نشاطي بالذكاء الاصطناعي وتكملة القوالب'}
              </button>
              {analyzing && (
                <div
                  role="status"
                  aria-live="polite"
                  aria-label="خطوات تحليل النشاط"
                  className="mt-3 rounded-2xl bg-black/[0.03] px-4 py-3 dark:bg-white/5"
                >
                  <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={ANALYZE_STEPS_AR.length}
                    aria-valuenow={analyzeStep + 1}
                    className="mb-2.5 h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/15"
                  >
                    <div
                      className="h-full rounded-full bg-[#F97316] transition-all duration-500"
                      style={{ width: `${((analyzeStep + 1) / ANALYZE_STEPS_AR.length) * 100}%` }}
                    />
                  </div>
                  <ol className="space-y-1.5">
                    {ANALYZE_STEPS_AR.map((step, i) => (
                      <li
                        key={step}
                        className={`flex items-center gap-2 text-sm font-semibold leading-6 ${
                          i < analyzeStep
                            ? 'text-[#15803D] dark:text-[#4ADE80]'
                            : i === analyzeStep
                              ? 'text-[#141517] dark:text-white'
                              : 'text-[#5A5E68]/70 dark:text-white/40'
                        }`}
                      >
                        {i < analyzeStep ? (
                          <Check size={16} aria-hidden />
                        ) : i === analyzeStep ? (
                          <Loader2 size={16} className="animate-spin" aria-hidden />
                        ) : (
                          <span className="inline-block h-4 w-4 rounded-full border border-current opacity-50" aria-hidden />
                        )}
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {!analyzing && draft.plan && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-3 flex flex-wrap items-center gap-1.5 text-sm font-bold leading-6"
                >
                  <span className="rounded-full bg-[#C2410C] px-3 py-1 text-white">
                    {draft.plan.customNiche.pillAr}
                  </span>
                  <span className="rounded-full bg-[#F97316]/15 px-3 py-1 text-[#9A3412] dark:text-[#FDBA74]">
                    هيتطبق على {templateCount} قالب
                  </span>
                  <span className="rounded-full bg-black/[0.05] px-3 py-1 dark:bg-white/10">
                    {draft.plan.specialTemplatePlans.length} قوالب خاصة
                  </span>
                  <span className="rounded-full bg-black/[0.05] px-3 py-1 dark:bg-white/10">
                    {draft.plan.archetypeCopyVariants.length} نسخة عائلات
                  </span>
                  <span className="rounded-full bg-black/[0.05] px-3 py-1 dark:bg-white/10">
                    {draft.plan.products.length} منتج
                  </span>
                  <span className="rounded-full bg-black/[0.05] px-3 py-1 dark:bg-white/10">
                    {draft.plan.imageSearchQueries.length} بحث صور لمجالك
                  </span>
                  <span className="rounded-full bg-black/[0.05] px-3 py-1 dark:bg-white/10">
                    المقاسات والألوان {effectiveVariants.enabled ? 'شغالة' : 'متوقفة'}
                    {draft.variantsOverride === null ? ' (تلقائي)' : ' (يدوي)'}
                  </span>
                </p>
              )}
              {mediaStatus && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-3 rounded-2xl bg-black/[0.03] px-4 py-3 text-sm font-semibold leading-6 dark:bg-white/5"
                >
                  {mediaStatus}
                  {draft.customMediaImages?.length
                    ? ` (${draft.customMediaImages.length} صورة جاهزة للتوزيع على القوالب)`
                    : ''}
                </p>
              )}
              {nicheStatus && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-3 rounded-2xl bg-[#F97316]/10 px-4 py-3 text-sm font-semibold leading-6 text-[#9A3412] dark:text-[#FDBA74]"
                >
                  {nicheStatus}
                  {draft.niche && (
                    <>
                      {' '}المجال الحالي: {nicheLabel(draft.niche)}
                      {draft.subStyle ? ` — ${subStyleLabel(draft.niche, draft.subStyle)}` : ''}
                      {draft.nicheMatchImages ? '، وتوحيد الصور شغال.' : '، وتوحيد الصور متوقف.'}
                    </>
                  )}
                </p>
              )}
              {suggestedAccent && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[#F97316]/40 px-4 py-2">
                  <span
                    className="h-8 w-8 shrink-0 rounded-full border border-black/10"
                    style={{ backgroundColor: suggestedAccent }}
                    aria-hidden
                  />
                  <span className="text-sm font-bold">
                    هل تريد تطبيق اللون المقترح؟{' '}
                    <bdi dir="ltr" className="font-semibold text-[#5A5E68] dark:text-white/60">
                      {suggestedAccent.toUpperCase()}
                    </bdi>
                  </span>
                  <span className="ms-auto inline-flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        set('accentColor', suggestedAccent);
                        setSuggestedAccent(null);
                      }}
                      className="inline-flex min-h-11 items-center rounded-full bg-[#C2410C] px-4 text-sm font-bold text-white transition hover:bg-[#9A3412]"
                    >
                      تطبيق اللون
                    </button>
                    <button
                      type="button"
                      onClick={() => setSuggestedAccent(null)}
                      className="inline-flex min-h-11 items-center rounded-full border border-black/15 px-4 text-sm font-bold transition hover:border-black/30 dark:border-white/20"
                    >
                      تجاهل
                    </button>
                  </span>
                </div>
              )}
              <div className="mt-3 space-y-2">
                {renderToggle(
                  'توحيد صور كل القوالب حسب مجالي',
                  'صور القوالب التجريبية هتتبدل بصور من نفس مجال نشاطك.',
                  draft.nicheMatchImages,
                  () => set('nicheMatchImages', !draft.nicheMatchImages),
                )}
                {renderToggle(
                  'استكمال العناوين والمنتجات الفاضية ذكياً',
                  'هنكمّل الحقول الفاضية بس، من غير ما نغيّر اللي كتبته. إيقافه بيمسح الاقتراحات اللي لسه ما عدّلتهاش.',
                  draft.smartComplete,
                  () =>
                    draft.smartComplete
                      ? setDraft((prev) => purgeSuggestedFromDraft(prev))
                      : set('smartComplete', true),
                )}
                {renderToggle(
                  'المقاسات والألوان (المتغيرات)',
                  `${effectiveVariants.reasonAr}${draft.variantsOverride === null ? ' الوضع الحالي: تلقائي.' : ' الوضع الحالي: يدوي.'}`,
                  effectiveVariants.enabled,
                  () => set('variantsOverride', !effectiveVariants.enabled),
                )}
                {draft.variantsOverride !== null && (
                  <button
                    type="button"
                    onClick={() => set('variantsOverride', null)}
                    className="inline-flex min-h-11 items-center rounded-full border border-black/15 px-4 text-sm font-bold transition hover:border-[#F97316] dark:border-white/20"
                  >
                    رجوع للوضع التلقائي للمقاسات والألوان
                  </button>
                )}
              </div>
            </fieldset>
            <div>
              <label htmlFor={`${uid}-storeName`} className={labelClass}>
                اسم المتجر
              </label>
              <input
                id={`${uid}-storeName`}
                className={inputClass}
                value={draft.storeName}
                onChange={(e) => set('storeName', e.target.value)}
                placeholder="مثال: نبتة"
                autoComplete="organization"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-heroTitle`} className={labelClass}>
                العنوان الرئيسي
              </label>
              <input
                id={`${uid}-heroTitle`}
                className={inputClass}
                value={draft.heroTitle}
                onChange={(e) => set('heroTitle', e.target.value)}
                placeholder="مثال: ستايلك يبدأ من هنا"
              />
              <p className={hintClass}>بيظهر في أول قسم في كل قالب بدل العنوان التجريبي.</p>
            </div>
            <div>
              <label htmlFor={`${uid}-description`} className={labelClass}>
                وصف المتجر
              </label>
              <textarea
                id={`${uid}-description`}
                className={`${inputClass} min-h-24 resize-y`}
                value={draft.description}
                onChange={(e) => set('description', e.target.value)}
                placeholder="سطرين عن متجرك ومنتجاتك…"
                rows={3}
              />
            </div>

            {renderImageCard(
              'logo',
              'شعار المتجر (اللوجو)',
              'يفضّل صورة مربعة بخلفية شفافة أو بيضاء.',
              urls?.logo,
              'aspect-[16/7] sm:aspect-[16/5]',
            )}
            <div className="mt-3">
              {renderToggle(
                'إظهار اسم المتجر جنب اللوجو',
                'اقفلها لو اللوجو فيه اسم المتجر أصلاً — هيظهر اللوجو لوحده في الهيدر والفوتر وكل القوالب.',
                draft.showStoreNameWithLogo,
                () => set('showStoreNameWithLogo', !draft.showStoreNameWithLogo),
              )}
            </div>

            {/* Accent */}
            <fieldset>
              <legend className={labelClass}>لون البراند الأساسي</legend>
              <div className="space-y-3">
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-base font-semibold">
                  <input
                    type="radio"
                    name={`${uid}-accent-mode`}
                    checked={draft.accentColor === null}
                    onChange={() => set('accentColor', null)}
                    className="h-5 w-5 accent-[#F97316]"
                  />
                  الإبقاء على لون كل قالب الأصلي
                </label>
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-base font-semibold">
                  <input
                    type="radio"
                    name={`${uid}-accent-mode`}
                    checked={draft.accentColor !== null}
                    onChange={() => set('accentColor', draft.accentColor ?? '#F97316')}
                    className="h-5 w-5 accent-[#F97316]"
                  />
                  لون مخصص لبراندي
                </label>
                {draft.accentColor !== null && (
                  <div className="flex flex-wrap items-center gap-2 ps-8">
                    {ACCENT_SWATCHES.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`اختيار اللون ${color}`}
                        aria-pressed={draft.accentColor === color}
                        onClick={() => set('accentColor', color)}
                        className={`flex h-11 w-11 items-center justify-center rounded-full border-2 transition ${
                          draft.accentColor === color
                            ? 'border-[#F97316] ring-2 ring-[#F97316]/40'
                            : 'border-black/10 dark:border-white/20'
                        }`}
                        style={{ backgroundColor: color }}
                      >
                        {draft.accentColor === color && (
                          <Check size={18} className="text-white drop-shadow" aria-hidden />
                        )}
                      </button>
                    ))}
                    <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-black/15 px-3 text-sm font-bold dark:border-white/20">
                      لون آخر
                      <input
                        type="color"
                        aria-label="اختيار لون مخصص"
                        value={draft.accentColor}
                        onChange={(e) => set('accentColor', e.target.value)}
                        className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                    </label>
                    <span dir="ltr" className="text-sm font-semibold text-[#5A5E68] dark:text-white/60">
                      <bdi>{draft.accentColor.toUpperCase()}</bdi>
                    </span>
                  </div>
                )}
              </div>
            </fieldset>

            {/* Font */}
            <fieldset>
              <legend className={labelClass}>خط المتجر</legend>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-base font-semibold">
                <input
                  type="radio"
                  name={`${uid}-font-mode`}
                  checked={draft.fontFamily === null}
                  onChange={() => set('fontFamily', null)}
                  className="h-5 w-5 accent-[#F97316]"
                />
                الإبقاء على خط كل قالب الأصلي
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ARABIC_FONTS.map((font) => {
                  const selected = draft.fontFamily === font.family;
                  return (
                    <button
                      key={font.family}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => set('fontFamily', font.family)}
                      className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-2.5 transition ${
                        selected
                          ? 'border-[#F97316] bg-[#F97316]/10 ring-1 ring-[#F97316]/50'
                          : 'border-black/10 hover:border-black/25 dark:border-white/15 dark:hover:border-white/35'
                      }`}
                    >
                      <span className="text-lg leading-6" style={{ fontFamily: font.family }}>
                        متجرك
                      </span>
                      <span dir="ltr" className="text-xs font-semibold text-[#5A5E68] dark:text-white/55">
                        {font.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
        )}

        {tab === 'images' && (
          <div role="tabpanel" className="space-y-6">
            {renderImageCard(
              'hero',
              'الصورة الرئيسية (الهيرو)',
              'أول صورة كبيرة في القالب. يفضّل صورة عريضة بجودة عالية.',
              urls?.hero,
              'aspect-video',
              !data.heroImageId,
            )}
            {renderImageCard(
              'secondary',
              'صورة ثانوية',
              'بتظهر في أقسام تانية من القالب زي «عن المتجر» أو العروض.',
              urls?.secondary,
              'aspect-video',
              !data.secondaryImageId,
            )}
            <p className="rounded-2xl bg-black/[0.03] px-4 py-3 text-sm leading-6 text-[#5A5E68] dark:bg-white/5 dark:text-white/60">
              الصور بتتطبق فورًا على القوالب وانت بترفعها، و«استرجاع الأصلية» بيرجّع صورة كل قالب
              زي ما كانت.
            </p>
          </div>
        )}

        {tab === 'products' && (
          <div role="tabpanel" className="space-y-6">
            {/* Categories */}
            <div>
              <span className={labelClass}>
                تصنيفات متجرك{' '}
                <span className="font-semibold text-[#5A5E68] dark:text-white/55">
                  ({draft.categories.length}/{MAX_CATEGORIES})
                </span>
              </span>
              {draft.categories.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-2">
                  {draft.categories.map((category) => (
                    <span
                      key={category}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#141517] py-1 pe-2 ps-4 text-sm font-bold text-white dark:bg-white dark:text-[#141517]"
                    >
                      {category}
                      <button
                        type="button"
                        aria-label={`حذف تصنيف ${category}`}
                        onClick={() =>
                          set(
                            'categories',
                            draft.categories.filter((c) => c !== category),
                          )
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white/20 dark:hover:bg-black/10"
                      >
                        <X size={15} aria-hidden />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  ref={categoryInputRef}
                  className={inputClass}
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCategory();
                    }
                  }}
                  placeholder="اكتب تصنيف واضغط Enter"
                  aria-label="إضافة تصنيف"
                  disabled={draft.categories.length >= MAX_CATEGORIES}
                />
                <button
                  type="button"
                  onClick={addCategory}
                  disabled={draft.categories.length >= MAX_CATEGORIES || !categoryInput.trim()}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#C2410C] px-4 text-sm font-bold text-white transition enabled:hover:bg-[#9A3412] disabled:opacity-40"
                >
                  <Plus size={16} aria-hidden />
                  إضافة
                </button>
              </div>
              {errors.categories && (
                <p role="alert" className={errorClass}>
                  {errors.categories}
                </p>
              )}
              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-black/[0.03] px-4 py-3 dark:bg-white/5">
                <div>
                  <p className="text-sm font-bold">دمج مع تصنيفات القالب</p>
                  <p className="mt-0.5 text-xs leading-5 text-[#5A5E68] dark:text-white/55">
                    {draft.mergeCategories
                      ? 'تصنيفاتك هتتضاف جنب تصنيفات كل قالب.'
                      : 'تصنيفاتك هتحل محل تصنيفات كل قالب بالكامل.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.mergeCategories}
                  aria-label="دمج مع تصنيفات القالب"
                  onClick={() => set('mergeCategories', !draft.mergeCategories)}
                  className={`relative h-8 w-14 shrink-0 rounded-full transition ${
                    draft.mergeCategories ? 'bg-[#C2410C]' : 'bg-black/20 dark:bg-white/25'
                  }`}
                >
                  <span
                    className="absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all"
                    style={{ insetInlineStart: draft.mergeCategories ? '1.75rem' : '0.25rem' }}
                  />
                </button>
              </div>
            </div>

            {/* Product merge mode */}
            <fieldset>
              <legend className={labelClass}>منتجاتك تظهر إزاي في القوالب؟</legend>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-base font-semibold">
                <input
                  type="radio"
                  name={`${uid}-product-merge-mode`}
                  checked={draft.productMergeMode === 'prepend'}
                  onChange={() => set('productMergeMode', 'prepend')}
                  className="h-5 w-5 accent-[#F97316]"
                />
                منتجاتي الأول، ومنتجات القالب التجريبية تكمّل الشكل
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-base font-semibold">
                <input
                  type="radio"
                  name={`${uid}-product-merge-mode`}
                  checked={draft.productMergeMode === 'only_mine'}
                  onChange={() => set('productMergeMode', 'only_mine')}
                  className="h-5 w-5 accent-[#F97316]"
                />
                منتجاتي بس، من غير منتجات القالب التجريبية
              </label>
            </fieldset>

            {/* Multi-file product drop strip */}
            <div>
              <span className={labelClass}>صور منتجات دفعة واحدة</span>
              <DragDropImageZone
        maxBytes={MAX_IMAGE_BYTES}
                label="اسحب عدة صور منتجات دفعة واحدة"
                multiple
                maxFiles={Math.max(0, MAX_PRODUCTS - draft.products.length)}
                aspectClass="aspect-[16/6] sm:aspect-[16/4]"
                busy={busySlot === 'product-strip'}
                disabled={draft.products.length >= MAX_PRODUCTS}
                emptyLabel="اسحب عدة صور منتجات دفعة واحدة"
                hint="اسحب من 3 لـ 6 صور مرة واحدة وهنعمل لكل صورة صف منتج — عدّل الاسم والسعر بعدها."
                error={errors['product-strip'] ?? null}
                onError={(msg) => setSlotError('product-strip', msg)}
                pasteActive={pasteSlot === 'product-strip'}
                onActivate={() => setPasteSlot('product-strip')}
                onFiles={(files) => void handleProductFiles(files)}
              />
            </div>

            {/* Products */}
            <div>
              <span className={labelClass}>
                منتجاتك{' '}
                <span className="font-semibold text-[#5A5E68] dark:text-white/55">
                  ({draft.products.length}/{MAX_PRODUCTS})
                </span>
              </span>
              <div className="space-y-3">
                {draft.products.map((product, index) => {
                  const thumb = urls?.products?.[product.id];
                  // Own upload is keyed by the committed product's
                  // imageId; a thumb without one is niche-suggested.
                  const ownImage = (data.products ?? []).some(
                    (p) => p.id === product.id && p.imageId,
                  );
                  const derivedThumb = Boolean(thumb) && !ownImage;
                  const slot = `product-${product.id}`;
                  return (
                    <div
                      key={product.id}
                      className="rounded-2xl border border-black/10 p-3 dark:border-white/12"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-20 shrink-0">
                          <DragDropImageZone
        maxBytes={MAX_IMAGE_BYTES}
                            compact
                            label={`صورة منتج ${index + 1}`}
                            previewUrl={thumb}
                            aspectClass="aspect-square"
                            busy={busySlot === slot}
                            emptyLabel="اسحب أو اضغط"
                            pasteActive={pasteSlot === slot}
                            onActivate={() => setPasteSlot(slot)}
                            onFile={(file) => void handleProductImage(product.id, file)}
                            onRemove={
                              thumb
                                ? derivedThumb
                                  ? removeDerivedImage
                                  : () => void handleProductImage(product.id, null)
                                : undefined
                            }
                            changeLabel="تغيير"
                            removeLabel={derivedThumb ? 'إيقاف المقترحة' : 'حذف'}
                          />
                          {derivedThumb && (
                            <p className="mt-1 text-center text-[11px] font-bold leading-4 text-[#9A3412] dark:text-[#FDBA74]">
                              صورة مقترحة حسب المجال
                            </p>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-2">
                          <input
                            className={inputClass}
                            value={product.title}
                            onChange={(e) => updateProduct(product.id, { title: e.target.value })}
                            placeholder={`اسم المنتج ${index + 1}`}
                            aria-label={`اسم المنتج ${index + 1}`}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              className={inputClass}
                              value={product.price || ''}
                              onChange={(e) =>
                                updateProduct(product.id, {
                                  price: Number(e.target.value.replace(/[^\d.]/g, '')) || 0,
                                })
                              }
                              placeholder="السعر"
                              aria-label={`سعر المنتج ${index + 1}`}
                              inputMode="decimal"
                              dir="ltr"
                            />
                            <input
                              className={inputClass}
                              value={product.compareAt || ''}
                              onChange={(e) =>
                                updateProduct(product.id, {
                                  compareAt:
                                    Number(e.target.value.replace(/[^\d.]/g, '')) || undefined,
                                })
                              }
                              placeholder="السعر قبل الخصم"
                              aria-label={`السعر قبل الخصم للمنتج ${index + 1}`}
                              inputMode="decimal"
                              dir="ltr"
                            />
                          </div>
                          <input
                            className={inputClass}
                            value={product.category ?? ''}
                            onChange={(e) => updateProduct(product.id, { category: e.target.value })}
                            placeholder="التصنيف"
                            aria-label={`تصنيف المنتج ${index + 1}`}
                            list={`${uid}-category-list`}
                          />
                          <input
                            className={inputClass}
                            value={product.description ?? ''}
                            onChange={(e) =>
                              updateProduct(product.id, { description: e.target.value })
                            }
                            placeholder="وصف قصير (اختياري)"
                            aria-label={`وصف المنتج ${index + 1}`}
                          />
                        </div>
                        <button
                          type="button"
                          aria-label={`حذف المنتج ${index + 1}`}
                          onClick={() => removeProduct(product.id)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-black/10 text-[#5A5E68] transition hover:border-red-500 hover:text-red-600 dark:border-white/15 dark:text-white/60"
                        >
                          <Trash size={18} aria-hidden />
                        </button>
                      </div>
                      {errors[slot] && (
                        <p role="alert" className={errorClass}>
                          {errors[slot]}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              <datalist id={`${uid}-category-list`}>
                {draft.categories.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
              <button
                type="button"
                disabled={draft.products.length >= MAX_PRODUCTS}
                onClick={() =>
                  set('products', [
                    ...draft.products,
                    { id: newProductId(), title: '', price: 0, category: '', description: '' },
                  ])
                }
                className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-black/25 text-sm font-bold text-[#141517] transition enabled:hover:border-[#F97316] enabled:hover:text-[#F97316] disabled:opacity-40 dark:border-white/25 dark:text-white"
              >
                <Plus size={16} aria-hidden />
                إضافة منتج
                {draft.products.length >= MAX_PRODUCTS && ` (وصلت للحد الأقصى ${MAX_PRODUCTS})`}
              </button>
              <p className={hintClass}>
                {draft.productMergeMode === 'only_mine'
                  ? 'القوالب هتعرض منتجاتك بس.'
                  : 'منتجاتك هتظهر في أول القوالب، وباقي منتجات القالب التجريبية تكمل الشكل.'}
              </p>
            </div>
          </div>
        )}

        {tab === 'contact' && (
          <div role="tabpanel" className="space-y-5">
            <div>
              <label htmlFor={`${uid}-whatsapp`} className={labelClass}>
                رقم واتساب
              </label>
              <input
                id={`${uid}-whatsapp`}
                className={inputClass}
                value={draft.whatsapp}
                onChange={(e) => set('whatsapp', e.target.value)}
                placeholder="01xxxxxxxxx"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
              />
              {draft.whatsapp.trim() && (
                <p className={hintClass}>
                  الرقم زي ما هيظهر: <bdi>{draft.whatsapp.trim()}</bdi>
                </p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-contactEmail`} className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <Mail size={16} aria-hidden />
                  الإيميل
                </span>
              </label>
              <input
                id={`${uid}-contactEmail`}
                className={inputClass}
                value={draft.contactEmail}
                onChange={(e) => set('contactEmail', e.target.value)}
                placeholder="store@example.com"
                type="email"
                inputMode="email"
                autoComplete="email"
                dir="ltr"
              />
              {errors.contactEmail && (
                <p role="alert" className={errorClass}>
                  {errors.contactEmail}
                </p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-announcement`} className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <Megaphone size={16} aria-hidden />
                  شريط الإعلان
                </span>
              </label>
              <input
                id={`${uid}-announcement`}
                className={inputClass}
                value={draft.announcement}
                onChange={(e) => set('announcement', e.target.value)}
                placeholder="مثال: شحن مجاني داخل القاهرة هذا الأسبوع"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-location`} className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={16} aria-hidden />
                  العنوان / الموقع
                </span>
              </label>
              <input
                id={`${uid}-location`}
                className={inputClass}
                value={draft.location}
                onChange={(e) => set('location', e.target.value)}
                placeholder="مثال: مدينة نصر، القاهرة"
                autoComplete="street-address"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-hours`} className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <Clock size={16} aria-hidden />
                  مواعيد العمل
                </span>
              </label>
              <input
                id={`${uid}-hours`}
                className={inputClass}
                value={draft.hours}
                onChange={(e) => set('hours', e.target.value)}
                placeholder="مثال: يوميًا من 10 صباحًا لـ 11 مساءً"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-instagram`} className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <AtSign size={16} aria-hidden />
                  إنستجرام
                </span>
              </label>
              <input
                id={`${uid}-instagram`}
                className={inputClass}
                value={draft.instagram}
                onChange={(e) => set('instagram', e.target.value)}
                placeholder="@yourstore"
                dir="ltr"
                autoComplete="off"
              />
              {errors.instagram ? (
                <p role="alert" className={errorClass}>
                  {errors.instagram}
                </p>
              ) : (
                <p className={hintClass}>اكتب اسم الحساب (@yourstore) أو رابط إنستجرام كامل.</p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-facebook`} className={labelClass}>
                فيسبوك
              </label>
              <input
                id={`${uid}-facebook`}
                className={inputClass}
                value={draft.facebook}
                onChange={(e) => set('facebook', e.target.value)}
                placeholder="facebook.com/yourstore"
                dir="ltr"
                autoComplete="off"
              />
              {errors.facebook ? (
                <p role="alert" className={errorClass}>
                  {errors.facebook}
                </p>
              ) : (
                <p className={hintClass}>اكتب اسم الصفحة أو رابط فيسبوك كامل.</p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-tiktok`} className={labelClass}>
                تيك توك
              </label>
              <input
                id={`${uid}-tiktok`}
                className={inputClass}
                value={draft.tiktok}
                onChange={(e) => set('tiktok', e.target.value)}
                placeholder="@yourstore"
                dir="ltr"
                autoComplete="off"
              />
              {errors.tiktok ? (
                <p role="alert" className={errorClass}>
                  {errors.tiktok}
                </p>
              ) : (
                <p className={hintClass}>اكتب اسم الحساب (@yourstore) أو رابط تيك توك كامل.</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sticky footer */}
      <div className="shrink-0 border-t border-black/10 bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 dark:border-white/12 dark:bg-[#141517] sm:px-6">
        <div className="mb-2.5 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-[#5A5E68] dark:text-white/60" aria-live="polite">
            {filledLocal > 0 ? `${filledLocal} عنصر مُدخل` : 'لسه مدخلتش أي بيانات'}
          </p>
          {confirmClear ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-red-600 dark:text-red-400">
                هيتمسح {clearCounts.products} منتج و{clearCounts.images} صورة وكل البيانات؟
              </span>
              <button
                type="button"
                onClick={clearEverything}
                className="inline-flex min-h-11 items-center rounded-full bg-red-600 px-3.5 text-sm font-bold text-white transition hover:bg-red-700"
              >
                أيوه، مسح الكل
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="inline-flex min-h-11 items-center rounded-full border border-black/15 px-3.5 text-sm font-bold dark:border-white/20"
              >
                إلغاء
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() =>
                filledLocal > 2 || clearCounts.products > 0 || clearCounts.images > 0
                  ? setConfirmClear(true)
                  : clearEverything()
              }
              disabled={filledLocal === 0}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-[#5A5E68] transition enabled:hover:text-red-600 disabled:opacity-40 dark:text-white/60"
            >
              <Eraser size={16} aria-hidden />
              مسح الكل
            </button>
          )}
        </div>
        {applyStep !== null && (
          <div role="status" aria-live="polite" className="mb-2.5">
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={APPLY_STEPS_AR.length}
              aria-valuenow={applyStep + 1}
              aria-label="خطوات التطبيق على القوالب"
              className="mb-1.5 h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/15"
            >
              <div
                className="h-full rounded-full bg-[#F97316] transition-all duration-300"
                style={{ width: `${((applyStep + 1) / APPLY_STEPS_AR.length) * 100}%` }}
              />
            </div>
            <p className="text-sm font-bold leading-6">
              {APPLY_STEPS_AR[applyStep]}
              {applyStep === 1 ? ` (${templateCount} قالب)` : ''}…
              {draft.plan
                ? ` ${draft.plan.customNiche.pillAr} • ${draft.plan.specialTemplatePlans.length} قوالب خاصة • ${draft.plan.archetypeCopyVariants.length} نسخة عائلات`
                : ''}
            </p>
          </div>
        )}
        <button
          type="button"
          disabled={applyStep !== null}
          onClick={() => void apply()}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#C2410C] px-5 text-base font-bold text-white shadow-lg shadow-[#C2410C]/25 transition hover:bg-[#9A3412] active:scale-[0.99] disabled:opacity-60"
        >
          {applyStep !== null ? (
            <Loader2 size={20} className="animate-spin" aria-hidden />
          ) : (
            <Check size={20} aria-hidden />
          )}
          {applyStep !== null
            ? `${APPLY_STEPS_AR[applyStep]}…`
            : `تطبيق على الـ${templateCount} قالب الآن`}
        </button>
      </div>
    </AccessibleModal>
  );
};

export default GlobalBrandPreviewModal;
