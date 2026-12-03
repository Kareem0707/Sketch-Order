import React from 'react';
import type { StudioTemplateMeta } from '../FullPageStoreStudio';
import { Zap, Search, ShoppingCart, Check, ArrowUpRight } from 'lucide-react';
import { useLanguage, type TFunction } from '../../i18n';
import { localizeMockupUi } from '../../i18n/templateText';

interface TemplateDualDeviceMockupProps {
  template: StudioTemplateMeta;
  className?: string;
  onPreviewClick?: () => void;
}

// Template-specific realistic website UI datasets
interface TemplateUiData {
  storeName: string;
  headline: string;
  subhead: string;
  category1: string;
  category2: string;
  category3: string;
  item1Name: string;
  item1Price: string;
  item2Name: string;
  item2Price: string;
  heroTag: string;
  navBg: string;
  navText: string;
  accentBg: string;
}

const TEMPLATE_UI_CONFIGS: Record<string, TemplateUiData> = {
  'kaira-fashion': {
    storeName: 'KAIRA',
    headline: 'أزياء نسائية أنيقة',
    subhead: 'فساتين وبلوزات بتصميم بسيط نظيف',
    category1: 'فساتين',
    category2: 'بلوزات',
    category3: 'جاكيتات',
    item1Name: 'فستان صيفي قطن',
    item1Price: '850 ج.م',
    item2Name: 'بلوزة حرير أنيقة',
    item2Price: '620 ج.م',
    heroTag: 'تشكيلة جديدة',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-zinc-900',
  },
  'stardesign-fashion': {
    storeName: 'ATELIER MODERN',
    headline: 'أزياء تحريرية راقية',
    subhead: 'بدل وقمصان بخط سيريف كبير',
    category1: 'بدل',
    category2: 'قمصان',
    category3: 'بناطيل',
    item1Name: 'بدلة كتان صيفية',
    item1Price: '2,400 ج.م',
    item2Name: 'قميص أوكسفورد أبيض',
    item2Price: '750 ج.م',
    heroTag: 'إصدار محدود',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#8C6D3F]',
  },
  'sneaker-soul': {
    storeName: 'SNEAKER SOUL',
    headline: 'كوتشيات ستريت وير',
    subhead: 'إصدارات جريئة بتايبوغرافي ضخم',
    category1: 'رانر',
    category2: 'ستريت',
    category3: 'كلاسيك',
    item1Name: 'كوتشي رانر إير',
    item1Price: '1,450 ج.م',
    item2Name: 'كوتشي ستريت هاي',
    item2Price: '1,750 ج.م',
    heroTag: 'خصم 20% اليوم',
    navBg: 'bg-black',
    navText: 'text-white',
    accentBg: 'bg-[#FF5C00]',
  },
  'watch-studio': {
    storeName: 'TIME STORE',
    headline: 'ساعات فاخرة',
    subhead: 'كلاسيك وكرونوغراف وذكية',
    category1: 'كلاسيك',
    category2: 'كرونوغراف',
    category3: 'ذكية',
    item1Name: 'ساعة كلاسيك جلد',
    item1Price: '3,200 ج.م',
    item2Name: 'ساعة كرونوغراف ستيل',
    item2Price: '4,800 ج.م',
    heroTag: 'ضمان سنتين',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#1E3A8A]',
  },
  'electronics-eshop': {
    storeName: 'TECH MARKET',
    headline: 'إلكترونيات وأجهزة',
    subhead: 'لابتوبات وموبايلات وسماعات',
    category1: 'لابتوبات',
    category2: 'موبايلات',
    category3: 'سماعات',
    item1Name: 'لابتوب ألترا بوك 14',
    item1Price: '24,500 ج.م',
    item2Name: 'سماعات بلوتوث برو',
    item2Price: '1,850 ج.م',
    heroTag: 'تخفيضات الجمعة',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#2563EB]',
  },
  'cryonix-saas': {
    storeName: 'DIGITAL HUB',
    headline: 'اشتراكات رقمية',
    subhead: 'ذكاء اصطناعي وبث وباقات سنوية',
    category1: 'ذكاء اصطناعي',
    category2: 'بث وموسيقى',
    category3: 'برامج',
    item1Name: 'اشتراك ذكاء اصطناعي برو',
    item1Price: '350 ج.م',
    item2Name: 'اشتراك بث سنة كاملة',
    item2Price: '900 ج.م',
    heroTag: 'تفعيل فوري',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#7C3AED]',
  },
  'yousuf-beauty': {
    storeName: 'NATURAL BEAUTY',
    headline: 'تجميل وعناية طبيعية',
    subhead: 'عناية بالبشرة ومكياج وعطور',
    category1: 'عناية بالبشرة',
    category2: 'مكياج',
    category3: 'عطور',
    item1Name: 'سيروم فيتامين سي',
    item1Price: '480 ج.م',
    item2Name: 'عطر شرقي 100 مل',
    item2Price: '950 ج.م',
    heroTag: 'مكونات طبيعية',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#DB2777]',
  },
  'restaurant-dscode': {
    storeName: 'DIWAN RESTAURANT',
    headline: 'أشهى الأطباق الطازجة',
    subhead: 'ستيك ومشاوي وسوشي وبرجر',
    category1: 'ستيك ومشاوي',
    category2: 'سوشي',
    category3: 'برجر',
    item1Name: 'ستيك أنجوس مشوي',
    item1Price: '480 ج.م',
    item2Name: 'برجر دبل جبنة',
    item2Price: '220 ج.م',
    heroTag: 'توصيل خلال 45 دقيقة',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#EA580C]',
  },
  '3legant-furniture': {
    storeName: 'ELEGANT HOME',
    headline: 'أثاث وديكور عصري',
    subhead: 'كنب وكراسي وطاولات وإضاءة',
    category1: 'كنب',
    category2: 'كراسي',
    category3: 'طاولات',
    item1Name: 'كنبة 3 مقاعد قماش',
    item1Price: '12,500 ج.م',
    item2Name: 'كرسي خشبي عصري',
    item2Price: '3,400 ج.م',
    heroTag: 'شحن مجاني للقاهرة',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#1D4ED8]',
  },
  'kids-toys-figma': {
    storeName: 'TOY WORLD',
    headline: 'عالم الألعاب',
    subhead: 'ألعاب مرحة وتعليمية بكل الألوان',
    category1: 'تعليمي',
    category2: 'دمى',
    category3: 'بناء',
    item1Name: 'مجموعة مكعبات بناء 120 قطعة',
    item1Price: '550 ج.م',
    item2Name: 'دمية تفاعلية ناطقة',
    item2Price: '720 ج.م',
    heroTag: 'خصم 15% للأطفال',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#F59E0B]',
  },
  'baby-toys': {
    storeName: 'BABY STORE',
    headline: 'ألعاب رضّع ناعمة',
    subhead: 'آمنة وبألوان باستيل هادئة',
    category1: 'رضّع',
    category2: 'موسيقية',
    category3: 'تعليمية',
    item1Name: 'لعبة موسيقية ناعمة',
    item1Price: '380 ج.م',
    item2Name: 'عضاضة سيليكون آمنة',
    item2Price: '150 ج.م',
    heroTag: 'خامات آمنة 100%',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#EC4899]',
  },
  'protein-mart': {
    storeName: 'FIT STORE',
    headline: 'مكملات غذائية أصلية',
    subhead: 'بروتين وكرياتين وفيتامينات',
    category1: 'بروتين',
    category2: 'كرياتين',
    category3: 'فيتامينات',
    item1Name: 'واي بروتين 1 كجم',
    item1Price: '1,850 ج.م',
    item2Name: 'كرياتين مونوهيدرات 300 جم',
    item2Price: '950 ج.م',
    heroTag: 'منتجات أصلية',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#059669]',
  },
  'chilso-jewelers': {
    storeName: 'GOLD STORE',
    headline: 'مجوهرات ذهبية فاخرة',
    subhead: 'خواتم وساعات وعطور بتصاميم راقية',
    category1: 'خواتم',
    category2: 'ساعات',
    category3: 'عطور',
    item1Name: 'خاتم ذهب عيار 21',
    item1Price: '8,500 ج.م',
    item2Name: 'عطر شرقي فاخر 100 مل',
    item2Price: '2,200 ج.م',
    heroTag: 'تشكيلة رمضان',
    navBg: 'bg-black',
    navText: 'text-amber-200',
    accentBg: 'bg-[#B45309]',
  },
  'shopery-grocery': {
    storeName: 'FRESH MARKET',
    headline: 'خضار وفاكهة عضوية',
    subhead: 'طازجة كل يوم — توصيل سريع',
    category1: 'خضار',
    category2: 'فواكه',
    category3: 'عسل وزيوت',
    item1Name: 'صندوق خضار عضوي 5 كجم',
    item1Price: '320 ج.م',
    item2Name: 'عسل نحل طبيعي 1 كجم',
    item2Price: '450 ج.م',
    heroTag: 'طازج اليوم',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#16A34A]',
  },
  'beanie-coffee': {
    storeName: 'BEANIE COFFEE',
    headline: 'قهوة مختصة دافئة',
    subhead: 'بن عربي وإثيوبي وأدوات تحضير',
    category1: 'بن',
    category2: 'أدوات',
    category3: 'أكواب',
    item1Name: 'بن مختص إثيوبي 250جم',
    item1Price: '320 ج.م',
    item2Name: 'كوب سيراميك يدوي',
    item2Price: '280 ج.م',
    heroTag: 'تحميص طازج',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#8B5E3C]',
  },
  'monito-pets': {
    storeName: 'PET HOUSE',
    headline: 'كل ما يحتاجه حيوانك',
    subhead: 'طعام وألعاب وعناية',
    category1: 'طعام',
    category2: 'ألعاب',
    category3: 'عناية',
    item1Name: 'طعام كلاب جاف 3كجم',
    item1Price: '650 ج.م',
    item2Name: 'شامبو حيوانات لطيف',
    item2Price: '220 ج.م',
    heroTag: 'صديق جديد بانتظارك',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#1E3A5F]',
  },
  'coldrose-perfume': {
    storeName: 'COLDROSE',
    headline: 'عطور رومانسية فاخرة',
    subhead: 'ورد بلغاري ومسك وعنبر',
    category1: 'عطور',
    category2: 'هدايا',
    category3: 'عروض',
    item1Name: 'عطر ورد بلغاري 100مل',
    item1Price: '1,450 ج.م',
    item2Name: 'عطر مسك أبيض 50مل',
    item2Price: '950 ج.م',
    heroTag: 'هدية مثالية',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#9D4E6B]',
  },
  'plantly-plants': {
    storeName: 'PLANTLY',
    headline: 'نباتات تملأ بيتك حياة',
    subhead: 'داخلية وأصص وأدوات زراعة',
    category1: 'نباتات داخلية',
    category2: 'أصص',
    category3: 'أدوات',
    item1Name: 'مونستيرا في أصيص',
    item1Price: '420 ج.م',
    item2Name: 'طقم أدوات زراعة',
    item2Price: '320 ج.م',
    heroTag: 'شحن آمن للنباتات',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#2D6A4F]',
  },
  'delicious-bakery': {
    storeName: 'DELICIOUS BAKERY',
    headline: 'مخبوزات طازجة كل يوم',
    subhead: 'كيك ومعجنات وخبز',
    category1: 'كيك',
    category2: 'معجنات',
    category3: 'خبز',
    item1Name: 'كيك شوكولاتة بلجيكية',
    item1Price: '380 ج.م',
    item2Name: 'كرواسون زبدة',
    item2Price: '45 ج.م',
    heroTag: 'يُخبز طازجاً يومياً',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#B45309]',
  },
  'booksaw-books': {
    storeName: 'BOOKSAW',
    headline: 'كتب تفتح عوالم جديدة',
    subhead: 'روايات وتطوير ذات وأطفال',
    category1: 'روايات',
    category2: 'تطوير ذات',
    category3: 'أطفال',
    item1Name: 'رواية ظل الريح',
    item1Price: '280 ج.م',
    item2Name: 'العادات الذرية',
    item2Price: '240 ج.م',
    heroTag: 'توصيل لكل المحافظات',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#1B4332]',
  },
  'glowy-skincare': {
    storeName: 'GLOWY',
    headline: 'عناية ببشرة مشرقة',
    subhead: 'سيروم وكريمات وماسكات',
    category1: 'عناية بالبشرة',
    category2: 'ماسك',
    category3: 'عروض',
    item1Name: 'سيروم هيالورونيك',
    item1Price: '340 ج.م',
    item2Name: 'كريم نهاري SPF30',
    item2Price: '290 ج.م',
    heroTag: 'مكونات لطيفة وآمنة',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#BE5A7A]',
  },
  'skate-store': {
    storeName: 'SKATE STORE',
    headline: 'سكيت بورد برو',
    subhead: 'بورد وعجلات وأحذية وحماية',
    category1: 'سكيت بورد',
    category2: 'قطع غيار',
    category3: 'أحذية',
    item1Name: 'سكيت بورد كامل برو',
    item1Price: '2,400 ج.م',
    item2Name: 'عجلات سكيت 52مم',
    item2Price: '450 ج.م',
    heroTag: 'إصدارات محدودة',
    navBg: 'bg-black',
    navText: 'text-white',
    accentBg: 'bg-[#FF5C00]',
  },
  'pedalhub-bikes': {
    storeName: 'PEDALHUB',
    headline: 'اعثر على دراجتك المثالية',
    subhead: 'جبلية وهجين وخوذ وإكسسوارات',
    category1: 'دراجات',
    category2: 'إكسسوارات',
    category3: 'صيانة',
    item1Name: 'دراجة جبلية 26 بوصة',
    item1Price: '9,500 ج.م',
    item2Name: 'خوذة دراجة خفيفة',
    item2Price: '850 ج.م',
    heroTag: 'صيانة وتركيب مجاني',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#0F766E]',
  },
  'wingtea-tea': {
    storeName: 'WINGTEA',
    headline: 'شاي فاخر بطابع داكن',
    subhead: 'أخضر وأولونج وأعشاب',
    category1: 'شاي أخضر',
    category2: 'شاي صيني',
    category3: 'أدوات',
    item1Name: 'شاي أخضر ياباني',
    item1Price: '380 ج.م',
    item2Name: 'طقم إبريق شاي',
    item2Price: '650 ج.م',
    heroTag: 'شاي مختار بعناية',
    navBg: 'bg-black',
    navText: 'text-white',
    accentBg: 'bg-[#B08D57]',
  },
  'ceramic-pottery': {
    storeName: 'CERAMIC STUDIO',
    headline: 'فخار يدوي بروح حرفية',
    subhead: 'أواني وأكواب وأطباق وديكور',
    category1: 'أواني',
    category2: 'أكواب',
    category3: 'أطباق',
    item1Name: 'وعاء سيراميك يدوي',
    item1Price: '520 ج.م',
    item2Name: 'كوب سيراميك حجري',
    item2Price: '240 ج.م',
    heroTag: 'قطع فريدة يدوية',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#44403C]',
  },
  'vaso-decor': {
    storeName: 'VASO DECOR',
    headline: 'ديكور يليق ببيتك',
    subhead: 'كراسي وإضاءة وطاولات وكنب',
    category1: 'كراسي',
    category2: 'إضاءة',
    category3: 'طاولات',
    item1Name: 'كرسي لاونج قماش',
    item1Price: '3,200 ج.م',
    item2Name: 'مصباح طاولة قماش',
    item2Price: '890 ج.م',
    heroTag: 'تصميم بسيط ونظيف',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#78716C]',
  },
  'faucet-fixtures': {
    storeName: 'FAUCET STORE',
    headline: 'خلاطات وحمامات ومطابخ',
    subhead: 'خلاطات وأحواض ودش',
    category1: 'خلاطات',
    category2: 'أحواض',
    category3: 'دش',
    item1Name: 'خلاط مطبخ ستيل',
    item1Price: '1,850 ج.م',
    item2Name: 'دش مطر',
    item2Price: '2,400 ج.م',
    heroTag: 'ضمان 5 سنوات',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#0284C7]',
  },
  'flower-delivery': {
    storeName: 'FLOWER DELIVERY',
    headline: 'باقات ورد فاخرة للتوصيل',
    subhead: 'ورد وزنبق وتوليب وهدايا',
    category1: 'باقات',
    category2: 'هدايا',
    category3: 'عروض',
    item1Name: 'باقة ورد أحمر',
    item1Price: '850 ج.م',
    item2Name: 'باقة زنبق أبيض',
    item2Price: '1,200 ج.م',
    heroTag: 'توصيل في نفس اليوم',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#8E3B5C]',
  },
  'shoplite-store': {
    storeName: 'SHOPLITE',
    headline: 'كل ما تحتاجه في مكان واحد',
    subhead: 'سماعات وموبايلات وشواحن',
    category1: 'سماعات',
    category2: 'موبايلات',
    category3: 'شواحن',
    item1Name: 'سماعة بلوتوث محمولة',
    item1Price: '950 ج.م',
    item2Name: 'باور بانك 20000mAh',
    item2Price: '650 ج.م',
    heroTag: 'أسعار واضحة',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#4F46E5]',
  },
  'gloria-fashion': {
    storeName: 'GLORIA',
    headline: 'أزياء كلاسيكية عصرية',
    subhead: 'فساتين وبلوزات وإطلالات راقية',
    category1: 'فساتين',
    category2: 'بلوزات',
    category3: 'إطلالات',
    item1Name: 'فستان ميدي كلاسيك',
    item1Price: '950 ج.م',
    item2Name: 'جاكيت بليزر كلاسيك',
    item2Price: '1,350 ج.م',
    heroTag: 'أناقة تدوم',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#1F2937]',
  },
  'swanky-fashion': {
    storeName: 'SWANKY',
    headline: 'أزياء عصرية نظيفة',
    subhead: 'كل يوم إطلالة جديدة',
    category1: 'فساتين',
    category2: 'تيشيرتات',
    category3: 'جينز',
    item1Name: 'فستان صيفي عصري',
    item1Price: '780 ج.م',
    item2Name: 'طقم خروج كاجوال',
    item2Price: '1,100 ج.م',
    heroTag: 'ستايل نظيف',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#0F766E]',
  },
  'denim-store': {
    storeName: 'DENIM STORE',
    headline: 'دنيم أصلي بأسلوب مينيمال',
    subhead: 'جينز وجاكيتات وفساتين',
    category1: 'جينز',
    category2: 'جاكيتات',
    category3: 'فساتين',
    item1Name: 'جينز سكيني أزرق',
    item1Price: '750 ج.م',
    item2Name: 'جاكيت جينز كلاسيك',
    item2Price: '980 ج.م',
    heroTag: 'دنيم يدوم',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#1E40AF]',
  },
  'stylish-shoes': {
    storeName: 'STYLISH',
    headline: 'أحذية وكوتشيات أصلية',
    subhead: 'رياضية وكلاسيك وكاجوال',
    category1: 'رانر',
    category2: 'كلاسيك',
    category3: 'كاجوال',
    item1Name: 'سنيكرز رانر أبيض وأحمر',
    item1Price: '1,350 ج.م',
    item2Name: 'سنيكرز أبيض كلاسيك',
    item2Price: '1,400 ج.م',
    heroTag: 'خطوة بثقة',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#DC2626]',
  },
  'modimal-fashion': {
    storeName: 'MODIMAL',
    headline: 'أزياء نسائية هادئة وراقية',
    subhead: 'فساتين وبلوزات ومعاطف',
    category1: 'فساتين',
    category2: 'بلوزات',
    category3: 'معاطف',
    item1Name: 'فستان لينن بيج',
    item1Price: '1,100 ج.م',
    item2Name: 'معطف صوف طويل',
    item2Price: '1,800 ج.م',
    heroTag: 'هدوء فاخر',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#57534E]',
  },
  'ourfit-streetwear': {
    storeName: 'OURFIT',
    headline: 'ستريت وير جريء',
    subhead: 'هوديز وتيشيرتات وسنيكرز',
    category1: 'هوديز',
    category2: 'تيشيرتات',
    category3: 'سنيكرز',
    item1Name: 'هودي أوفر سايز أسود',
    item1Price: '850 ج.م',
    item2Name: 'سنيكرز رانر ستريت',
    item2Price: '1,350 ج.م',
    heroTag: 'خصم حتى 50%',
    navBg: 'bg-black',
    navText: 'text-white',
    accentBg: 'bg-black',
  },
  'kiddo-fashion': {
    storeName: 'KIDDO',
    headline: 'أزياء أطفال مرحة ومريحة',
    subhead: 'تيشيرتات وفساتين وأطقم',
    category1: 'تيشيرتات',
    category2: 'فساتين',
    category3: 'أطقم',
    item1Name: 'تيشيرت أطفال قطن',
    item1Price: '220 ج.م',
    item2Name: 'طقم أطفال شتوي',
    item2Price: '480 ج.م',
    heroTag: 'مرح كل يوم',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#F59E0B]',
  },
  'ultras-fashion': {
    storeName: 'ULTRAS',
    headline: 'ملابس كاجوال يومية',
    subhead: 'تيشيرتات وقمصان وبناطيل',
    category1: 'تيشيرتات',
    category2: 'قمصان',
    category3: 'بناطيل',
    item1Name: 'جاكيت كاجوال رجالي',
    item1Price: '1,150 ج.م',
    item2Name: 'قميص كاجوال أبيض',
    item2Price: '580 ج.م',
    heroTag: 'كاجوال نظيف',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#334155]',
  },
  'clean-boutique': {
    storeName: 'CLEAN BOUTIQUE',
    headline: 'أزياء شتوية أنيقة',
    subhead: 'هوديز وبناطيل بتصميم بسيط نظيف',
    category1: 'بناطيل',
    category2: 'هوديز',
    category3: 'تيشيرتات',
    item1Name: 'بنطلون واسع برجل عريضة',
    item1Price: '350 ج.م',
    item2Name: 'هودي بسحاب أمامي',
    item2Price: '450 ج.م',
    heroTag: 'كوليكشن شتوي',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-zinc-900',
  },
  'warm-basics': {
    storeName: 'WARM BASICS',
    headline: 'أساسيات رجالي بألوان دافئة',
    subhead: 'سويت بانتس وتيشيرتات وبولو',
    category1: 'بناطيل',
    category2: 'تيشيرتات',
    category3: 'قمصان',
    item1Name: 'سويت بانتس رجالي قطن',
    item1Price: '649 ج.م',
    item2Name: 'قميص بولو قطن كلاسيك',
    item2Price: '480 ج.م',
    heroTag: 'تخفيضات',
    navBg: 'bg-[#FAF6F1]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#7B4B2A]',
  },
  'active-wear': {
    storeName: 'ACTIVE WEAR',
    headline: 'ملابس رياضية بأداء عالٍ',
    subhead: 'تيشيرتات وشورتات وأحذية جري',
    category1: 'تيشيرتات',
    category2: 'شورتات',
    category3: 'أحذية',
    item1Name: 'تيشيرت أداء رياضي',
    item1Price: '479 ج.م',
    item2Name: 'حذاء جري احترافي',
    item2Price: '1,299 ج.م',
    heroTag: 'تشكيلة الصيف',
    navBg: 'bg-[#F5F0E8]',
    navText: 'text-zinc-900',
    accentBg: 'bg-zinc-900',
  },
  'handmade-craft': {
    storeName: 'HANDMADE CRAFT',
    headline: 'قطع يدوية بروح مختلفة',
    subhead: 'أكواب ومزهريات وشموع',
    category1: 'أكواب',
    category2: 'ديكور',
    category3: 'شموع',
    item1Name: 'كوب شاي سيراميك يدوي',
    item1Price: '175 ج.م',
    item2Name: 'مزهرية سيراميك يدوية',
    item2Price: '329 ج.م',
    heroTag: 'صناعة يدوية',
    navBg: 'bg-[#FDF8F0]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#A16207]',
  },
  'pet-world': {
    storeName: 'PET WORLD',
    headline: 'كل ما يحتاجه صديقك الأليف',
    subhead: 'طعام وأسِرّة وألعاب',
    category1: 'طعام قطط',
    category2: 'طعام كلاب',
    category3: 'ألعاب',
    item1Name: 'طعام قطط جاف 2 كجم',
    item1Price: '2,400 ج.م',
    item2Name: 'سرير حيوانات مريح',
    item2Price: '950 ج.م',
    heroTag: 'عرض لفترة محدودة',
    navBg: 'bg-[#FFFDF5]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#F59E0B]',
  },
  'rose-beauty': {
    storeName: 'ROSE BEAUTY',
    headline: 'تجميل وعناية بلمسة وردية',
    subhead: 'منتجات مختارة بعناية',
    category1: 'عناية بالبشرة',
    category2: 'مكياج',
    category3: 'شفاه',
    item1Name: 'منظف خيار للبشرة',
    item1Price: '1,199 ج.م',
    item2Name: 'كريم وجه مرطب',
    item2Price: '899 ج.م',
    heroTag: 'إصدار محدود',
    navBg: 'bg-[#FDF7F7]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#C0567A]',
  },
  'burger-house': {
    storeName: 'BURGER HOUSE',
    headline: 'برجر وبيتزا وفرايد تشيكن',
    subhead: 'طعم يستاهل التجربة',
    category1: 'برجر',
    category2: 'بيتزا',
    category3: 'فرايد تشيكن',
    item1Name: 'برجر لحم بقري',
    item1Price: '150 ج.م',
    item2Name: 'بيتزا مارجريتا',
    item2Price: '180 ج.م',
    heroTag: 'عروض ساخنة',
    navBg: 'bg-[#FFF7F0]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#DC2626]',
  },
  'optic-store': {
    storeName: 'OPTIC STORE',
    headline: 'نظارات طبية وشمسية',
    subhead: 'رؤية واضحة وستايل خالد',
    category1: 'نظارات طبية',
    category2: 'نظارات شمسية',
    category3: 'نظارات طبية',
    item1Name: 'نظارة طبية مربعة',
    item1Price: '5,500 ج.م',
    item2Name: 'نظارة شمسية أفياتور',
    item2Price: '3,200 ج.م',
    heroTag: 'تشكيلة جديدة',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-zinc-900',
  },
  'tech-hub': {
    storeName: 'TECH HUB',
    headline: 'إلكترونيات بمواصفات واضحة',
    subhead: 'هواتف وساعات وسماعات',
    category1: 'هواتف',
    category2: 'ساعات ذكية',
    category3: 'صوتيات',
    item1Name: 'هاتف ذكي رائد',
    item1Price: '16,999 ج.م',
    item2Name: 'ساعة ذكية',
    item2Price: '829 ج.م',
    heroTag: 'إصدار محدود',
    navBg: 'bg-[#F8FAFC]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#2563EB]',
  },
  'home-atelier': {
    storeName: 'HOME ATELIER',
    headline: 'ديكور منزلي بروح فنية',
    subhead: 'منحوتات ولوحات ومزهريات',
    category1: 'منحوتات',
    category2: 'مزهرية',
    category3: 'لوحات',
    item1Name: 'منحوتة تجريدية',
    item1Price: '4,650 ج.م',
    item2Name: 'مزهرية سيراميك',
    item2Price: '1,850 ج.م',
    heroTag: 'تشكيلة جديدة',
    navBg: 'bg-[#2B2118]',
    navText: 'text-white',
    accentBg: 'bg-[#DD6B20]',
  },
  'oversized-tees': {
    storeName: 'OVERSIZED TEES',
    headline: 'تيشيرتات أوفرسايز بقصات واسعة',
    subhead: 'أسود وأبيض وجرافيك',
    category1: 'أوفرسايز',
    category2: 'جرافيك',
    category3: 'بيزك',
    item1Name: 'تيشيرت أوفرسايز أسود',
    item1Price: '320 ج.م',
    item2Name: 'تيشيرت أوفرسايز أبيض',
    item2Price: '320 ج.م',
    heroTag: 'تشكيلة جديدة',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-zinc-900',
  },
  'hoodie-store': {
    storeName: 'HOODIE STORE',
    headline: 'هوديز بسحاب وبول أوفر',
    subhead: 'دفء وراحة لكل يوم',
    category1: 'بسحاب',
    category2: 'بول أوفر',
    category3: 'أطقم',
    item1Name: 'هودي بسحاب أمامي',
    item1Price: '450 ج.م',
    item2Name: 'هودي بول أوفر',
    item2Price: '420 ج.م',
    heroTag: 'تشكيلة الشتاء',
    navBg: 'bg-[#F9FAFB]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#374151]',
  },
  'joggers-pants': {
    storeName: 'JOGGERS STORE',
    headline: 'شروال وسويت بانتس واسع',
    subhead: 'قطن 100% وراحة طول اليوم',
    category1: 'سويت بانتس',
    category2: 'جوجر',
    category3: 'فليس',
    item1Name: 'سويت بانتس واسع',
    item1Price: '649 ج.م',
    item2Name: 'جوجر بانتس',
    item2Price: '549 ج.م',
    heroTag: 'تخفيضات',
    navBg: 'bg-[#FAF6F1]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#7B4B2A]',
  },
  'cargo-pants': {
    storeName: 'CARGO STORE',
    headline: 'بناطيل كارجو بجيوب عملية',
    subhead: 'زيتي وأسود بقماش متين',
    category1: 'كارجو طويل',
    category2: 'كارجو شورت',
    category3: 'واسع',
    item1Name: 'كارجو زيتي',
    item1Price: '550 ج.م',
    item2Name: 'كارجو أسود',
    item2Price: '550 ج.م',
    heroTag: 'تشكيلة جديدة',
    navBg: 'bg-[#F7F8F3]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#556B2F]',
  },
  'basic-tees': {
    storeName: 'BASIC STORE',
    headline: 'تيشيرتات بيزك قطن ناعم',
    subhead: 'أبيض وأسود وكم طويل',
    category1: 'بيزك',
    category2: 'كم طويل',
    category3: 'عروض',
    item1Name: 'تيشيرت بيزك أبيض',
    item1Price: '290 ج.م',
    item2Name: 'تيشيرت بيزك أسود',
    item2Price: '290 ج.م',
    heroTag: 'تشكيلة جديدة',
    navBg: 'bg-white',
    navText: 'text-zinc-900',
    accentBg: 'bg-zinc-900',
  },
  'youth-shirts': {
    storeName: 'SHIRT STORE',
    headline: 'قمصان شبابي كاجوال',
    subhead: 'كتان وفلانيل وأوفر شيرت',
    category1: 'كتان',
    category2: 'فلانيل',
    category3: 'أوفر شيرت',
    item1Name: 'قميص كتان',
    item1Price: '550 ج.م',
    item2Name: 'أوفر شيرت',
    item2Price: '650 ج.م',
    heroTag: 'تشكيلة جديدة',
    navBg: 'bg-[#F8FAFC]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#1E3A5F]',
  },
  'summer-shorts': {
    storeName: 'SHORTS STORE',
    headline: 'شورتات صيفية خفيفة',
    subhead: 'قطن وجينز وكتان',
    category1: 'قطن',
    category2: 'جينز',
    category3: 'كتان',
    item1Name: 'شورت قطن',
    item1Price: '350 ج.م',
    item2Name: 'شورت جينز',
    item2Price: '420 ج.م',
    heroTag: 'عروض الصيف',
    navBg: 'bg-[#FFF8F0]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#F97316]',
  },
  'bomber-jackets': {
    storeName: 'BOMBER STORE',
    headline: 'جاكيتات بومبر وفيست',
    subhead: 'ستايل شوارع جريء',
    category1: 'بومبر',
    category2: 'فيست',
    category3: 'جاكيتات',
    item1Name: 'بومبر أسود',
    item1Price: '899 ج.م',
    item2Name: 'بومبر زيتي',
    item2Price: '899 ج.م',
    heroTag: 'تشكيلة الشتاء',
    navBg: 'bg-[#F5F5F4]',
    navText: 'text-zinc-900',
    accentBg: 'bg-zinc-900',
  },
  'tracksuits': {
    storeName: 'TRACKSUIT STORE',
    headline: 'ترنجات رياضية كاملة',
    subhead: 'توب وبنطلون بألوان متناسقة',
    category1: 'أطقم كاملة',
    category2: 'توب',
    category3: 'بناطيل',
    item1Name: 'ترنج كامل',
    item1Price: '899 ج.م',
    item2Name: 'توب ترنج',
    item2Price: '499 ج.م',
    heroTag: 'تشكيلة رياضية',
    navBg: 'bg-[#F0FDFD]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#0F766E]',
  },
  'graphic-tees': {
    storeName: 'PRINT STORE',
    headline: 'تيشيرتات مطبوعة',
    subhead: 'أنمي وريترو ولوجو',
    category1: 'أنمي',
    category2: 'ريترو',
    category3: 'لوجو',
    item1Name: 'تيشيرت مطبوع',
    item1Price: '340 ج.م',
    item2Name: 'تيشيرت أنمي',
    item2Price: '360 ج.م',
    heroTag: 'طبعات جديدة',
    navBg: 'bg-[#FFF7F5]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#DC2626]',
  },
  'pizza-house': {
    storeName: 'PIZZA HOUSE',
    headline: 'بيتزا طازجة من الفرن',
    subhead: 'مارجريتا وببروني ودجاج',
    category1: 'مارجريتا',
    category2: 'ببروني',
    category3: 'دجاج',
    item1Name: 'بيتزا مارجريتا',
    item1Price: '180 ج.م',
    item2Name: 'بيتزا ببروني',
    item2Price: '220 ج.م',
    heroTag: 'عروض البيتزا',
    navBg: 'bg-[#FFF7F0]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#DC2626]',
  },
  'shawarma-spot': {
    storeName: 'SHAWARMA SPOT',
    headline: 'شاورما دجاج ولحم على الفحم',
    subhead: 'ساندوتشات وأطباق بصوصات مميزة',
    category1: 'دجاج',
    category2: 'لحم',
    category3: 'أطباق',
    item1Name: 'شاورما دجاج',
    item1Price: '85 ج.م',
    item2Name: 'شاورما لحم',
    item2Price: '110 ج.م',
    heroTag: 'عروض الشاورما',
    navBg: 'bg-[#FFF8F0]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#EA580C]',
  },
  'koshari-egyptian': {
    storeName: 'KOSHARI STYLE',
    headline: 'كشري وأكل مصري أصيل',
    subhead: 'ملوخية ومحشي بطعم البيت',
    category1: 'كشري',
    category2: 'ملوخية',
    category3: 'محشي',
    item1Name: 'كشري كبير',
    item1Price: '60 ج.م',
    item2Name: 'كشري وسط',
    item2Price: '45 ج.م',
    heroTag: 'أكل مصري أصيل',
    navBg: 'bg-[#FDF6EC]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#92400E]',
  },
  'sushi-asian': {
    storeName: 'SUSHI STYLE',
    headline: 'سوشي وساشيمي ونودلز',
    subhead: 'سمك طازج يومياً',
    category1: 'رولز',
    category2: 'نودلز',
    category3: 'جيوزا',
    item1Name: 'سلمون رول 8 قطع',
    item1Price: '280 ج.م',
    item2Name: 'كاليفورنيا رول',
    item2Price: '240 ج.م',
    heroTag: 'طازج يومياً',
    navBg: 'bg-[#111111]',
    navText: 'text-white',
    accentBg: 'bg-[#DC2626]',
  },
  'grill-kebab': {
    storeName: 'GRILL STYLE',
    headline: 'مشويات وكباب على الفحم',
    subhead: 'كفتة وكباب وفراخ مشوية',
    category1: 'كفتة',
    category2: 'كباب',
    category3: 'فراخ',
    item1Name: 'طبق كفتة',
    item1Price: '220 ج.م',
    item2Name: 'طبق كباب',
    item2Price: '280 ج.م',
    heroTag: 'مشويات على الفحم',
    navBg: 'bg-[#FAF7F2]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#EA580C]',
  },
  'oriental-sweets': {
    storeName: 'SWEETS STYLE',
    headline: 'حلويات شرقية أصيلة',
    subhead: 'بسبوسة وكنافة وبقلاوة',
    category1: 'بسبوسة',
    category2: 'كنافة',
    category3: 'بقلاوة',
    item1Name: 'بسبوسة 1 كجم',
    item1Price: '180 ج.م',
    item2Name: 'كنافة 1 كجم',
    item2Price: '220 ج.م',
    heroTag: 'طازجة كل يوم',
    navBg: 'bg-[#FDF8F0]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#A16207]',
  },
  'juice-smoothie': {
    storeName: 'JUICE STYLE',
    headline: 'سموزي وعصائر طازجة',
    subhead: 'مانجو وأفوكادو وديتوكس',
    category1: 'سموزي',
    category2: 'ديتوكس',
    category3: 'عصائر',
    item1Name: 'سموزي مانجو',
    item1Price: '70 ج.م',
    item2Name: 'سموزي أفوكادو',
    item2Price: '90 ج.م',
    heroTag: 'طازج يومياً',
    navBg: 'bg-[#F7FEE7]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#65A30D]',
  },
  'healthy-food': {
    storeName: 'HEALTHY STYLE',
    headline: 'سلطات وبولز صحية',
    subhead: 'دجاج مشوي وكينوا وسلمون',
    category1: 'سلطات',
    category2: 'بولز',
    category3: 'بروتين',
    item1Name: 'سلطة دجاج مشوي',
    item1Price: '140 ج.م',
    item2Name: 'كينوا بول',
    item2Price: '160 ج.م',
    heroTag: 'صحي وطازج',
    navBg: 'bg-[#F7FEF9]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#16A34A]',
  },
  'seafood-house': {
    storeName: 'SEAFOOD STYLE',
    headline: 'مأكولات بحرية طازجة',
    subhead: 'قاروص وجمبري وكاليماري',
    category1: 'سمك',
    category2: 'جمبري',
    category3: 'باستا',
    item1Name: 'قاروص مشوي',
    item1Price: '320 ج.م',
    item2Name: 'طبق جمبري',
    item2Price: '380 ج.م',
    heroTag: 'صيد اليوم',
    navBg: 'bg-[#F0F9FF]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#0369A1]',
  },
  'fried-chicken': {
    storeName: 'CRUNCHY STYLE',
    headline: 'فرايد تشيكن مقرمش',
    subhead: 'باكت وستربس وزنجر',
    category1: 'باكت',
    category2: 'ستربس',
    category3: 'ساندوتشات',
    item1Name: 'باكت فرايد تشيكن 8 قطع',
    item1Price: '260 ج.م',
    item2Name: 'ستربس دجاج',
    item2Price: '140 ج.م',
    heroTag: 'مقرمش وساخن',
    navBg: 'bg-[#FFF7F0]',
    navText: 'text-zinc-900',
    accentBg: 'bg-[#DC2626]',
  },

};

// ============================================================================
// LAYOUT VARIETY — 5 different storefront layouts, picked deterministically
// per template so neighbouring cards differ in shape, not just in color.
// Every variant uses only the template's own data: storeName, headline,
// subhead, categories, the two products, heroTag, previewImage and its
// nav/accent colors.
// ============================================================================

/** Stable 0..4 variant for a template id (same id → same layout). */
function layoutVariantFor(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 37 + id.charCodeAt(i)) >>> 0;
  return h % 5;
}

interface MockProps {
  template: StudioTemplateMeta;
  ui: TemplateUiData;
  t: TFunction;
  isDarkNav: boolean;
}

function MockNav({ ui, t, isDarkNav }: MockProps) {
  return (
    <div className={`h-6 sm:h-7 ${ui.navBg} px-2.5 flex items-center justify-between border-b ${isDarkNav ? 'border-white/10' : 'border-black/10'} shrink-0`}>
      <div className="flex items-center gap-2 min-w-0">
        <span className={`w-2.5 h-2.5 rounded ${ui.accentBg} flex items-center justify-center shrink-0`}><Zap className="w-2 h-2 text-white" /></span>
        <span className={`font-heading font-black text-[9px] sm:text-[10px] tracking-wide ${ui.navText} truncate`}>
          {ui.storeName}
        </span>
      </div>
      <div className={`hidden sm:flex items-center gap-2.5 text-[7px] font-bold ${ui.navText} shrink-0`}>
        <span>{t('hero.003')}</span>
        <span className="opacity-60">{t('studio.031')}</span>
        <span className="opacity-60">{t('studio.030')}</span>
        <span className="opacity-60">{t('mockup.001')}</span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className={`text-[7px] ${isDarkNav ? 'bg-white/10' : 'bg-black/10'} px-1.5 py-0.5 rounded ${ui.navText} hidden sm:inline-flex items-center gap-1`}><Search className="w-2 h-2" />{t('mockup.002')}</span>
        <span className={`w-4 h-4 rounded ${ui.accentBg} text-white flex items-center justify-center text-[7px] font-bold gap-0.5`}><ShoppingCart className="w-2.5 h-2.5" /> 2</span>
      </div>
    </div>
  );
}

function MockFooter({ ui, t }: MockProps) {
  return (
    <div className="h-5 bg-black/95 border-t border-white/10 px-2.5 flex items-center justify-between gap-2 text-[6px] font-bold text-zinc-400 shrink-0">
      <span className="truncate min-w-0">© 2026 {ui.storeName}</span>
      <span className="inline-flex items-center gap-2 shrink-0">
        <span>{t('hero.003')}</span>
        <span>{t('studio.030')}</span>
        <span className="hidden sm:inline">{t('studio.031')}</span>
      </span>
    </div>
  );
}

function MockProductTile({ img, name, price, priceClass, imgClassName = 'h-9 sm:h-11' }: { img: string; name: string; price: string; priceClass: string; imgClassName?: string }) {
  return (
    <div className="flex-1 min-w-0 rounded-xl overflow-hidden border border-white/15 bg-zinc-900 flex flex-col">
      <img src={img} alt={name} className={`w-full ${imgClassName} object-cover`} loading="lazy" />
      <div className="px-1.5 py-1 space-y-0.5 min-w-0">
        <div className="text-[7px] font-bold text-white truncate">{name}</div>
        <div className={`text-[7px] font-mono font-black ${priceClass}`}>{price}</div>
      </div>
    </div>
  );
}

function MockCategoryTile({ img, label }: { img: string; label: string }) {
  return (
    <div className="relative flex-1 min-w-0 rounded-xl overflow-hidden border border-white/15 bg-zinc-900">
      <img src={img} alt={label} className="absolute inset-0 w-full h-full object-cover" loading="lazy" />
      <div className="absolute inset-x-0 bottom-0 bg-black/70 px-1.5 py-1 text-[7px] font-bold text-white truncate text-center">{label}</div>
    </div>
  );
}

/** V2 — Centered: hero text centered, 3-tile row (2 products + 1 category). */
function MockLayoutCentered({ template, ui, t, isDarkNav }: MockProps) {
  return (
    <>
      <MockNav template={template} ui={ui} t={t} isDarkNav={isDarkNav} />
      <div className="relative flex-1 min-h-0 p-2.5 sm:p-3 flex flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-black/90 via-black/60 to-transparent">
        <img
          src={template.previewImage}
          alt={`${template.name} Desktop Homepage`}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-45 group-hover:scale-105 transition-transform duration-700"
          loading="lazy"
        />
        <div className="relative z-10 space-y-1 min-w-0 max-w-full flex flex-col items-center text-center">
          <span className={`text-[7px] sm:text-[8px] font-mono font-bold px-1.5 py-0.5 rounded ${ui.accentBg} text-white inline-block whitespace-nowrap`}>
            {ui.heroTag}
          </span>
          <div className="font-heading font-black text-[10px] sm:text-[13px] leading-tight text-white drop-shadow-sm">
            {ui.headline}
          </div>
          <p className="text-[7px] sm:text-[8px] text-zinc-300 font-bold truncate max-w-full">
            {ui.subhead}
          </p>
          <div className="pt-0.5">
            <span className="px-2.5 py-1 rounded bg-white text-zinc-950 font-black text-[7px] inline-flex items-center gap-1 shadow-xs whitespace-nowrap">{t('mockup.003')}</span>
          </div>
        </div>
      </div>
      <div className="px-2.5 py-2 bg-zinc-950 border-t border-white/10 shrink-0 flex items-stretch gap-2">
        <MockProductTile img={template.previewImage} name={ui.item1Name} price={ui.item1Price} priceClass="text-amber-300" />
        <MockProductTile img={template.previewImage} name={ui.item2Name} price={ui.item2Price} priceClass="text-emerald-400" imgClassName="h-9 sm:h-11 filter hue-rotate-15" />
        <MockCategoryTile img={template.previewImage} label={ui.category1} />
      </div>
      <MockFooter template={template} ui={ui} t={t} isDarkNav={isDarkNav} />
    </>
  );
}

/** V3 — Split: light text panel left, image right, category pills row. */
function MockLayoutSplit({ template, ui, t, isDarkNav }: MockProps) {
  return (
    <>
      <MockNav template={template} ui={ui} t={t} isDarkNav={isDarkNav} />
      <div className="flex-1 min-h-0 flex items-stretch overflow-hidden">
        <div className="w-[55%] bg-white text-zinc-900 p-2.5 sm:p-3 flex flex-col justify-center gap-1 min-w-0 shrink-0">
          <span className={`self-start text-[7px] sm:text-[8px] font-mono font-bold px-1.5 py-0.5 rounded ${ui.accentBg} text-white inline-block whitespace-nowrap`}>
            {ui.heroTag}
          </span>
          <div className="font-heading font-black text-[10px] sm:text-[13px] leading-tight">
            {ui.headline}
          </div>
          <p className="text-[7px] sm:text-[8px] text-zinc-500 font-bold truncate">
            {ui.subhead}
          </p>
          <div className="pt-0.5">
            <span className={`px-2.5 py-1 rounded ${ui.accentBg} text-white font-black text-[7px] inline-flex items-center gap-1 shadow-xs whitespace-nowrap`}>{t('mockup.003')}</span>
          </div>
        </div>
        <div className="flex-1 relative overflow-hidden min-w-0">
          <img
            src={template.previewImage}
            alt={`${template.name} Desktop Homepage`}
            className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700"
            loading="lazy"
          />
        </div>
      </div>
      <div className="px-2.5 py-2 bg-zinc-950 border-t border-white/10 shrink-0 flex items-stretch gap-2">
        <MockProductTile img={template.previewImage} name={ui.item1Name} price={ui.item1Price} priceClass="text-amber-300" />
        <MockProductTile img={template.previewImage} name={ui.item2Name} price={ui.item2Price} priceClass="text-emerald-400" imgClassName="h-9 sm:h-11 filter hue-rotate-15" />
      </div>
      <div className="bg-zinc-950 border-t border-white/10 px-2.5 py-1.5 flex items-center justify-center gap-1.5 shrink-0">
        <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-white text-[7px] font-bold truncate">{ui.category1}</span>
        <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-white text-[7px] font-bold truncate">{ui.category2}</span>
        <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-white text-[7px] font-bold hidden sm:inline truncate">{ui.category3}</span>
      </div>
      <MockFooter template={template} ui={ui} t={t} isDarkNav={isDarkNav} />
    </>
  );
}

/** V4 — Grid: short banner + 2×2 product/category grid. */
function MockLayoutGrid({ template, ui, t, isDarkNav }: MockProps) {
  return (
    <>
      <MockNav template={template} ui={ui} t={t} isDarkNav={isDarkNav} />
      <div className="relative h-16 sm:h-20 shrink-0 overflow-hidden">
        <img
          src={template.previewImage}
          alt={`${template.name} Desktop Homepage`}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-50"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/50 to-transparent" />
        <div className="relative z-10 h-full px-2.5 flex flex-col justify-center gap-0.5 min-w-0">
          <span className={`self-start text-[7px] sm:text-[8px] font-mono font-bold px-1.5 py-0.5 rounded ${ui.accentBg} text-white inline-block whitespace-nowrap`}>
            {ui.heroTag}
          </span>
          <div className="font-heading font-black text-[11px] sm:text-[13px] leading-tight text-white truncate">
            {ui.headline}
          </div>
        </div>
      </div>
      <div className="flex-1 min-h-0 grid grid-cols-2 grid-rows-2 gap-2 p-2 bg-zinc-950">
        <MockProductTile img={template.previewImage} name={ui.item1Name} price={ui.item1Price} priceClass="text-amber-300" imgClassName="flex-1 min-h-0" />
        <MockProductTile img={template.previewImage} name={ui.item2Name} price={ui.item2Price} priceClass="text-emerald-400" imgClassName="flex-1 min-h-0 filter hue-rotate-15" />
        <MockCategoryTile img={template.previewImage} label={ui.category1} />
        <MockCategoryTile img={template.previewImage} label={ui.category2} />
      </div>
      <MockFooter template={template} ui={ui} t={t} isDarkNav={isDarkNav} />
    </>
  );
}

/** V5 — Minimal: tall full-bleed hero with text pinned to the bottom + one featured product. */
function MockLayoutMinimal({ template, ui, t, isDarkNav }: MockProps) {
  return (
    <>
      <MockNav template={template} ui={ui} t={t} isDarkNav={isDarkNav} />
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <img
          src={template.previewImage}
          alt={`${template.name} Desktop Homepage`}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-70 group-hover:scale-105 transition-transform duration-700"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 z-10 p-2.5 sm:p-3 space-y-1 min-w-0">
          <span className={`text-[7px] sm:text-[8px] font-mono font-bold px-1.5 py-0.5 rounded ${ui.accentBg} text-white inline-block whitespace-nowrap`}>
            {ui.heroTag}
          </span>
          <div className="font-heading font-black text-[11px] sm:text-[14px] leading-tight text-white drop-shadow-sm">
            {ui.headline}
          </div>
          <div className="pt-0.5">
            <span className="px-2.5 py-1 rounded bg-white text-zinc-950 font-black text-[7px] inline-flex items-center gap-1 shadow-xs whitespace-nowrap">{t('mockup.003')}</span>
          </div>
        </div>
      </div>
      <div className="px-2.5 py-2 bg-zinc-950 border-t border-white/10 shrink-0 flex items-center gap-2">
        <img src={template.previewImage} alt={ui.item1Name} className="w-14 h-10 object-cover rounded-lg shrink-0" loading="lazy" />
        <div className="min-w-0 flex-1">
          <div className="text-[7px] font-bold text-white truncate">{ui.item1Name}</div>
          <div className="text-[7px] font-mono font-black text-amber-300">{ui.item1Price}</div>
        </div>
        <span className="inline-flex items-center gap-1 text-emerald-400 font-mono text-[6px] sm:text-[7px] shrink-0 whitespace-nowrap min-w-0 max-w-[45%]"><Check className="w-2.5 h-2.5 shrink-0" /><span className="truncate">{t('mockup.005')}</span></span>
      </div>
      <div className="h-5 bg-black/95 border-t border-white/10 px-2.5 flex items-center justify-center gap-2 text-[6px] font-bold text-zinc-400 shrink-0">
        <span className="truncate">© 2026 {ui.storeName}</span>
      </div>
    </>
  );
}

export const TemplateDualDeviceMockup: React.FC<TemplateDualDeviceMockupProps> = ({
  template,
  className = '',
  onPreviewClick,
}) => {
  const { t } = useLanguage();

  const ui = localizeMockupUi(template.id, TEMPLATE_UI_CONFIGS[template.id] || TEMPLATE_UI_CONFIGS['kaira-fashion'], t);

  // Each template defines its own nav + accent colors — use them, so the
  // cards stop looking identical (the shell was hardcoded dark + orange).
  // navText only ever holds 'text-zinc-900' (light nav) or a light color
  // ('text-white' / 'text-amber-200') on a dark nav.
  const isDarkNav = ui.navText !== 'text-zinc-900';

  // Layout variety: 5 different storefront layouts, picked per template.
  const variant = layoutVariantFor(template.id);

  return (
    <div
      onClick={onPreviewClick}
      className={`relative w-full aspect-[4/3] rounded-3xl overflow-hidden bg-gradient-to-br from-neutral-100 via-zinc-100 to-slate-200 dark:from-[#18181B] dark:via-[#1F1F24] dark:to-[#121214] p-2.5 sm:p-3 flex items-center justify-center select-none group cursor-pointer border-b-2 border-inherit ${className}`}
    >
      {/* Background Dots Grid */}
      <div className="absolute inset-0 opacity-25 dark:opacity-15 pointer-events-none bg-[radial-gradient(#52525B_1px,transparent_1px)] [background-size:12px_12px]"></div>

      {/* ======================================================== */}
      {/* DESKTOP WEBSITE PREVIEW (fills the whole card)           */}
      {/* Full design: Browser + Nav + Hero + Products + Footer    */}
      {/* ======================================================== */}
      <div className="w-full h-full rounded-2xl overflow-hidden border-2 border-zinc-700/80 bg-white dark:bg-zinc-950 shadow-xl transition-all duration-300 group-hover:scale-[1.01] relative z-10 flex flex-col">

        {/* Desktop Browser Chrome Bar — dots only, no words on the preview */}
        <div className="h-5 sm:h-6 bg-neutral-200 dark:bg-zinc-900 pl-9 pr-2.5 flex items-center border-b border-zinc-300 dark:border-zinc-800 shrink-0" dir="ltr">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-400"></span>
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
          </div>
        </div>

        {/* Real Desktop Website Content — 5 layout variants, picked per template */}
        <div className="flex-1 flex flex-col overflow-hidden bg-zinc-950 text-white relative min-h-0">
          {variant === 0 && (
          <>

          {/* Desktop Web Navbar — the template's own nav + accent colors */}
          <div className={`h-6 sm:h-7 ${ui.navBg} px-2.5 flex items-center justify-between border-b ${isDarkNav ? 'border-white/10' : 'border-black/10'} shrink-0`}>
            <div className="flex items-center gap-2 min-w-0">
              <span className={`w-2.5 h-2.5 rounded ${ui.accentBg} flex items-center justify-center shrink-0`}><Zap className="w-2 h-2 text-white" /></span>
              <span className={`font-heading font-black text-[9px] sm:text-[10px] tracking-wide ${ui.navText} truncate`}>
                {ui.storeName}
              </span>
            </div>
            <div className={`hidden sm:flex items-center gap-2.5 text-[7px] font-bold ${ui.navText} shrink-0`}>
              <span>{t('hero.003')}</span>
              <span className="opacity-60">{t('studio.031')}</span>
              <span className="opacity-60">{t('studio.030')}</span>
              <span className="opacity-60">{t('mockup.001')}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className={`text-[7px] ${isDarkNav ? 'bg-white/10' : 'bg-black/10'} px-1.5 py-0.5 rounded ${ui.navText} hidden sm:inline-flex items-center gap-1`}><Search className="w-2 h-2" />{t('mockup.002')}</span>
              <span className={`w-4 h-4 rounded ${ui.accentBg} text-white flex items-center justify-center text-[7px] font-bold gap-0.5`}><ShoppingCart className="w-2.5 h-2.5" /> 2</span>
            </div>
          </div>

          {/* Desktop Hero Banner */}
          <div className="relative flex-1 min-h-0 p-2.5 sm:p-3 flex items-center justify-between overflow-hidden bg-gradient-to-r from-black/95 via-black/70 to-transparent">
            {/* Background Store Image */}
            <img
              src={template.previewImage}
              alt={`${template.name} Desktop Homepage`}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-45 group-hover:scale-105 transition-transform duration-700"
              loading="lazy"
            />

            {/* Headline and CTA text on left */}
            <div className="relative z-10 space-y-1 max-w-[55%] min-w-0">
              <span className={`text-[7px] sm:text-[8px] font-mono font-bold px-1.5 py-0.5 rounded ${ui.accentBg} text-white inline-block whitespace-nowrap`}>
                {ui.heroTag}
              </span>
              <div className="font-heading font-black text-[10px] sm:text-[13px] leading-tight text-white drop-shadow-sm">
                {ui.headline}
              </div>
              <p className="text-[7px] sm:text-[8px] text-zinc-300 font-bold truncate">
                {ui.subhead}
              </p>
              <div className="pt-0.5">
                <span className="px-2.5 py-1 rounded bg-white text-zinc-950 font-black text-[7px] inline-flex items-center gap-1 shadow-xs whitespace-nowrap">{t('mockup.003')}</span>
              </div>
            </div>

            {/* Floating Hero Product Badges on right (2 Products) */}
            <div className="relative z-10 hidden sm:flex items-center gap-1.5 shrink-0">
              <div className="w-16 h-16 rounded-xl overflow-hidden border border-white/20 shadow-lg bg-black/70 p-1 flex flex-col justify-between">
                <img
                  src={template.previewImage}
                  alt={ui.item1Name}
                  className="w-full h-8 object-cover rounded"
                />
                <div className="text-[6px] font-bold text-white truncate text-center">
                  {ui.item1Name}
                </div>
                <div className="text-[6px] font-mono font-black text-amber-300 text-center">
                  {ui.item1Price}
                </div>
              </div>

              <div className="w-16 h-16 rounded-xl overflow-hidden border border-white/20 shadow-lg bg-black/70 p-1 flex flex-col justify-between">
                <img
                  src={template.previewImage}
                  alt={ui.item2Name}
                  className="w-full h-8 object-cover rounded filter hue-rotate-15"
                />
                <div className="text-[6px] font-bold text-white truncate text-center">
                  {ui.item2Name}
                </div>
                <div className="text-[6px] font-mono font-black text-emerald-400 text-center">
                  {ui.item2Price}
                </div>
              </div>
            </div>
          </div>

          {/* Desktop Products Row — real products, so each design reads differently */}
          <div className="px-2.5 py-2 bg-zinc-950 border-t border-white/10 shrink-0 flex items-stretch gap-2">
            <div className="flex-1 min-w-0 rounded-xl overflow-hidden border border-white/15 bg-zinc-900 flex flex-col">
              <img
                src={template.previewImage}
                alt={ui.item1Name}
                className="w-full h-9 sm:h-11 object-cover"
                loading="lazy"
              />
              <div className="px-1.5 py-1 space-y-0.5 min-w-0">
                <div className="text-[7px] font-bold text-white truncate">{ui.item1Name}</div>
                <div className="text-[7px] font-mono font-black text-amber-300">{ui.item1Price}</div>
              </div>
            </div>
            <div className="flex-1 min-w-0 rounded-xl overflow-hidden border border-white/15 bg-zinc-900 flex flex-col">
              <img
                src={template.previewImage}
                alt={ui.item2Name}
                className="w-full h-9 sm:h-11 object-cover filter hue-rotate-15"
                loading="lazy"
              />
              <div className="px-1.5 py-1 space-y-0.5 min-w-0">
                <div className="text-[7px] font-bold text-white truncate">{ui.item2Name}</div>
                <div className="text-[7px] font-mono font-black text-emerald-400">{ui.item2Price}</div>
              </div>
            </div>
          </div>

          {/* Desktop Categories & Trust Bar */}
          <div className="h-6 sm:h-7 bg-zinc-950/95 border-t border-white/10 px-2.5 flex items-center justify-between gap-2 text-[7px] font-bold shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-zinc-400 shrink-0">{t('mockup.004')}</span>
              <span className="px-1.5 py-0.5 rounded bg-white/10 text-white truncate">{ui.category1}</span>
              <span className="px-1.5 py-0.5 rounded bg-white/10 text-white truncate">{ui.category2}</span>
              <span className="px-1.5 py-0.5 rounded bg-white/10 text-white hidden sm:inline truncate">{ui.category3}</span>
            </div>
            <div className="flex items-center gap-1 text-emerald-400 font-mono text-[6px] sm:text-[7px] shrink-0 whitespace-nowrap">
              <span className="inline-flex items-center gap-1"><Check className="w-2.5 h-2.5" />{t('mockup.005')}</span>
            </div>
          </div>

          {/* Desktop Footer Strip */}
          <div className="h-5 bg-black/95 border-t border-white/10 px-2.5 flex items-center justify-between gap-2 text-[6px] font-bold text-zinc-400 shrink-0">
            <span className="truncate min-w-0">© 2026 {ui.storeName}</span>
            <span className="inline-flex items-center gap-2 shrink-0">
              <span>{t('hero.003')}</span>
              <span>{t('studio.030')}</span>
              <span className="hidden sm:inline">{t('studio.031')}</span>
            </span>
          </div>

          </>
          )}
          {variant === 1 && <MockLayoutCentered template={template} ui={ui} t={t} isDarkNav={isDarkNav} />}
          {variant === 2 && <MockLayoutSplit template={template} ui={ui} t={t} isDarkNav={isDarkNav} />}
          {variant === 3 && <MockLayoutGrid template={template} ui={ui} t={t} isDarkNav={isDarkNav} />}
          {variant === 4 && <MockLayoutMinimal template={template} ui={ui} t={t} isDarkNav={isDarkNav} />}
        </div>
      </div>

      {/* ======================================================== */}
      {/* CORNER BADGES                                            */}
      {/* ======================================================== */}
      {/* No words on the preview: the Free badge, "Desktop Web" label and URL were removed from the chrome bar. */}

      {/* Top Left: Circular Arrow Action Button */}
      <div className="absolute top-2 left-2 z-30 w-6 h-6 rounded-full bg-white/95 dark:bg-[#1C1C1C]/95 text-slate-800 dark:text-white flex items-center justify-center shadow-md border border-slate-300 dark:border-[#333333] group-hover:bg-[#D9722B] group-hover:text-white group-hover:border-[#D9722B] transition-all duration-300 group-hover:scale-110">
        <ArrowUpRight className="w-3 h-3" />
      </div>
    </div>
  );
};
