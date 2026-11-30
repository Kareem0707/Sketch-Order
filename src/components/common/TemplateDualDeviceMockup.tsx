import React from 'react';
import type { StudioTemplateMeta } from '../FullPageStoreStudio';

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
  'sportech-sneakers': {
    storeName: 'SPORTECH',
    headline: 'كوليكشن السنيكرز 2026',
    subhead: 'أحدث أحذية الركض والجيم الأصلية',
    category1: 'سنيكرز رياضية',
    category2: 'أحذية ركض',
    category3: 'مستلزمات جيم',
    item1Name: 'Nike Air Pegasus',
    item1Price: '1,199 ج.م',
    item2Name: 'Adidas Predator',
    item2Price: '1,499 ج.م',
    heroTag: 'خصم 25% اليوم',
    navBg: 'bg-zinc-900',
    navText: 'text-white',
    accentBg: 'bg-[#D9722B]',
  },
  'cloudrunner-product': {
    storeName: 'CLOUD RUNNER',
    headline: 'Nike Cloud Runner 2',
    subhead: 'صفحة شراء متخصصة للطلب المباشر',
    category1: 'مقاس 42-45',
    category2: 'وسادة هوائية',
    category3: 'شحن فوري',
    item1Name: 'Cloud Runner Crimson',
    item1Price: '1,299 ج.م',
    item2Name: 'Cloud Runner Volt',
    item2Price: '1,299 ج.م',
    heroTag: 'الأكثر طلباً',
    navBg: 'bg-red-700',
    navText: 'text-white',
    accentBg: 'bg-red-600',
  },
  'dinereserve-food': {
    storeName: 'DINERESERVE',
    headline: 'مطاعم وأكلات فاخرة',
    subhead: 'قائمة طعام تفاعلية مع حجز طاولات',
    category1: 'ستيك ومشاوي',
    category2: 'سوشي ياباني',
    category3: 'باستا إيطالية',
    item1Name: 'Black Angus Steak',
    item1Price: '480 ج.م',
    item2Name: 'Sushi Platter 24',
    item2Price: '520 ج.م',
    heroTag: 'فاخر VIP',
    navBg: 'bg-slate-950',
    navText: 'text-amber-400',
    accentBg: 'bg-amber-600',
  },
  'fasco-fashion': {
    storeName: 'FASCO FASHION',
    headline: 'كوليكشن ملابس الستريت وير',
    subhead: 'أوفر سايز براندات وهوديز تريند',
    category1: 'هوديز وسويت شيرت',
    category2: 'بناطيل كارجو',
    category3: 'تيشرتات أوفر سايز',
    item1Name: 'Heavyweight Hoodie',
    item1Price: '750 ج.م',
    item2Name: 'Cargo Street Pants',
    item2Price: '620 ج.م',
    heroTag: 'تريند إنستجرام',
    navBg: 'bg-zinc-900',
    navText: 'text-white',
    accentBg: 'bg-zinc-800',
  },
  'burger-club': {
    storeName: 'BURGER CLUB',
    headline: 'برجر سماش بلدي 100%',
    subhead: 'ساندوتشات وبطاطس كرسبي مع صوصات',
    category1: 'سماش برجر',
    category2: 'تشيكن كرسبي',
    category3: 'كومبو وبطاطس',
    item1Name: 'Double Smash Beef',
    item1Price: '185 ج.م',
    item2Name: 'Loaded Cheese Fries',
    item2Price: '95 ج.م',
    heroTag: 'توصيل في 30 دقيقة',
    navBg: 'bg-emerald-900',
    navText: 'text-amber-300',
    accentBg: 'bg-amber-500',
  },
  'panto-minimal': {
    storeName: 'PANTO DECOR',
    headline: 'أثاث وديكور اسكندنافي',
    subhead: 'تصاميم هادئة وعصرية للمنازل الحديثة',
    category1: 'كنب ومقاعد',
    category2: 'طاولات خشبية',
    category3: 'وحدات إضاءة',
    item1Name: 'Nordic Lounge Chair',
    item1Price: '3,200 ج.م',
    item2Name: 'Oak Coffee Table',
    item2Price: '1,850 ج.م',
    heroTag: 'خشب زان طبيعي',
    navBg: 'bg-stone-900',
    navText: 'text-emerald-300',
    accentBg: 'bg-emerald-700',
  },
  'velvety-jewelry': {
    storeName: 'VELVETY',
    headline: 'عطور ومجوهرات راقية',
    subhead: 'مستحضرات عناية وزيوت عطرية فرنسية',
    category1: 'عطور فرنسية',
    category2: 'مجوهرات ذهب',
    category3: 'بكجات عناية',
    item1Name: 'Velvet Rose Eau De Parfum',
    item1Price: '890 ج.م',
    item2Name: 'Gold Plated Bracelet',
    item2Price: '650 ج.م',
    heroTag: 'شحن هدايا مجاناً',
    navBg: 'bg-purple-950',
    navText: 'text-amber-300',
    accentBg: 'bg-purple-700',
  },
  'ctrl-yz': {
    storeName: 'CTRL YZ 3D',
    headline: '3D CYBERPUNK WEAR',
    subhead: 'أوفر سايز بطباعة ثري دي مجسمة',
    category1: 'هوديز 3D مجسم',
    category2: 'تيشرتات سايبر',
    category3: 'كابات وإكسسوارات',
    item1Name: 'CTRL Cyber Hoodie',
    item1Price: '850 ج.م',
    item2Name: 'Overprint Black Tee',
    item2Price: '480 ج.م',
    heroTag: 'كوليكشن 2026',
    navBg: 'bg-black',
    navText: 'text-[#D9722B]',
    accentBg: 'bg-[#D9722B]',
  },
  'glow-beauty': {
    storeName: 'GLOW BEAUTY',
    headline: 'عناية بالبشرة تليق بك',
    subhead: 'سيروم وكريمات أصلية لبشرة مشرقة',
    category1: 'عناية بالبشرة',
    category2: 'مكياج ناعم',
    category3: 'روتين يومي',
    item1Name: 'Vitamin C Serum',
    item1Price: '420 ج.م',
    item2Name: 'Hyaluronic Cream',
    item2Price: '350 ج.م',
    heroTag: 'بشرة مشرقة',
    navBg: 'bg-rose-950',
    navText: 'text-rose-200',
    accentBg: 'bg-rose-400',
  },
  'brew-coffee': {
    storeName: 'BREW COFFEE',
    headline: 'بن مختص يصحصح يومك',
    subhead: 'تحميص طازج وتوصيل سريع لباب البيت',
    category1: 'بن مختص',
    category2: 'أدوات تحضير',
    category3: 'اشتراك شهري',
    item1Name: 'Ethiopian Beans 250g',
    item1Price: '380 ج.م',
    item2Name: 'V60 Brewing Kit',
    item2Price: '650 ج.م',
    heroTag: 'تحميص طازج',
    navBg: 'bg-amber-950',
    navText: 'text-amber-200',
    accentBg: 'bg-amber-600',
  },
  'tech-gadgets': {
    storeName: 'TECH GADGETS',
    headline: 'إلكترونيات بأسعار منافسة',
    subhead: 'سماعات وباور بانك وجيمنج أصلي',
    category1: 'سماعات',
    category2: 'شواحن وباور',
    category3: 'جيمنج',
    item1Name: 'Noise-Cancel Headphones',
    item1Price: '890 ج.م',
    item2Name: 'Power Bank 20000mAh',
    item2Price: '450 ج.م',
    heroTag: 'ضمان سنة',
    navBg: 'bg-slate-950',
    navText: 'text-cyan-300',
    accentBg: 'bg-cyan-600',
  },
  'handmade-craft': {
    storeName: 'HANDMADE CRAFT',
    headline: 'قطع يدوية بروح مصرية',
    subhead: 'كروشيه وصابون طبيعي وشموع معطرة',
    category1: 'كروشيه',
    category2: 'صابون طبيعي',
    category3: 'شموع',
    item1Name: 'Crochet Handbag',
    item1Price: '480 ج.م',
    item2Name: 'Natural Olive Soap',
    item2Price: '120 ج.م',
    heroTag: 'صناعة يدوية',
    navBg: 'bg-amber-900',
    navText: 'text-amber-100',
    accentBg: 'bg-amber-700',
  },
  'kids-toys': {
    storeName: 'KIDS TOYS',
    headline: 'لعب آمنة تفرّح ولادك',
    subhead: 'ألعاب تعليمية ودمى قطيفة لكل الأعمار',
    category1: 'تعليمي',
    category2: 'دمى قطيفة',
    category3: 'خارجي',
    item1Name: 'Wooden Learning Toy',
    item1Price: '320 ج.م',
    item2Name: 'Big Teddy 60cm',
    item2Price: '260 ج.م',
    heroTag: 'آمن 100%',
    navBg: 'bg-amber-500',
    navText: 'text-white',
    accentBg: 'bg-amber-500',
  },
  'fit-supplements': {
    storeName: 'FIT SUPPLEMENTS',
    headline: 'مكملات أصلية لهدفك',
    subhead: 'بروتين وكرياتين وفيتامينات معتمدة',
    category1: 'بروتين',
    category2: 'كرياتين',
    category3: 'فيتامينات',
    item1Name: 'Whey Protein 1kg',
    item1Price: '1,450 ج.م',
    item2Name: 'Creatine 300g',
    item2Price: '680 ج.م',
    heroTag: 'أصلي 100%',
    navBg: 'bg-green-950',
    navText: 'text-green-300',
    accentBg: 'bg-green-600',
  },
  'abaya-modest': {
    storeName: 'ABAYA MODEST',
    headline: 'أناقة محتشمة وراقية',
    subhead: 'عبايات وحجاب بأقمشة فاخرة',
    category1: 'عبايات',
    category2: 'حجاب حرير',
    category3: 'أطقم',
    item1Name: 'Nada Abaya Black',
    item1Price: '1,250 ج.م',
    item2Name: 'Silk Hijab',
    item2Price: '320 ج.م',
    heroTag: 'قماش ندى فاخر',
    navBg: 'bg-stone-900',
    navText: 'text-stone-200',
    accentBg: 'bg-stone-600',
  },
  'pet-store': {
    storeName: 'PET STORE',
    headline: 'كل حاجة لحيوانك الأليف',
    subhead: 'طعام وألعاب وعناية بأفضل الأسعار',
    category1: 'طعام',
    category2: 'ألعاب',
    category3: 'عناية',
    item1Name: 'Cat Food 2kg',
    item1Price: '320 ج.م',
    item2Name: 'Dog Rope Toy',
    item2Price: '180 ج.م',
    heroTag: 'توصيل سريع',
    navBg: 'bg-orange-900',
    navText: 'text-orange-200',
    accentBg: 'bg-orange-600',
  },
  'bloom-flowers': {
    storeName: 'BLOOM FLOWERS',
    headline: 'ورد طبيعي يوصل لباب البيت',
    subhead: 'باقات ومناسبات ونباتات داخلية',
    category1: 'باقات ورد',
    category2: 'مناسبات',
    category3: 'نباتات',
    item1Name: 'Red Roses Bouquet',
    item1Price: '450 ج.م',
    item2Name: 'Monstera Plant',
    item2Price: '320 ج.م',
    heroTag: 'طازج اليوم',
    navBg: 'bg-pink-950',
    navText: 'text-pink-200',
    accentBg: 'bg-pink-600',
  },
  'book-stationery': {
    storeName: 'BOOK STORE',
    headline: 'كتب ودفاتر لكل قارئ',
    subhead: 'روايات وتطوير ذات وقرطاسية فاخرة',
    category1: 'روايات',
    category2: 'تطوير ذات',
    category3: 'دفاتر',
    item1Name: 'Novel — Hardcover',
    item1Price: '180 ج.م',
    item2Name: 'Leather Notebook A5',
    item2Price: '90 ج.م',
    heroTag: 'شحن مجاني +300',
    navBg: 'bg-stone-900',
    navText: 'text-amber-200',
    accentBg: 'bg-amber-700',
  },
  'mobile-accessories': {
    storeName: 'MOBILE ACCESSORIES',
    headline: 'إكسسوارات موبايل أصلية',
    subhead: 'جرابات وشواحن وحماية شاشة',
    category1: 'جرابات جلد',
    category2: 'شواحن سريعة',
    category3: 'حماية شاشة',
    item1Name: 'Leather Case',
    item1Price: '220 ج.م',
    item2Name: 'Fast Charger 25W',
    item2Price: '350 ج.م',
    heroTag: 'متوافق مع كل الموديلات',
    navBg: 'bg-sky-950',
    navText: 'text-sky-200',
    accentBg: 'bg-sky-600',
  },
  'boho-decor': {
    storeName: 'BOHO DECOR',
    headline: 'ديكور ترابي دافئ لبيتك',
    subhead: 'وسائد وسجاد وإضاءة راتان',
    category1: 'وسائد',
    category2: 'سجاد',
    category3: 'إضاءة',
    item1Name: 'Boho Cushion 45cm',
    item1Price: '280 ج.م',
    item2Name: 'Rattan Lamp',
    item2Price: '650 ج.م',
    heroTag: 'صناعة يدوية',
    navBg: 'bg-yellow-900',
    navText: 'text-yellow-100',
    accentBg: 'bg-yellow-700',
  },
  'fresh-grocery': {
    storeName: 'FRESH GROCERY',
    headline: 'خضار وفاكهة طازجة يومياً',
    subhead: 'من المزرعة لباب بيتك في نفس اليوم',
    category1: 'خضار طازج',
    category2: 'فواكه موسمية',
    category3: 'عسل وزيوت',
    item1Name: 'Fresh Veggies Box 5kg',
    item1Price: '180 ج.م',
    item2Name: 'Natural Honey 500g',
    item2Price: '380 ج.م',
    heroTag: 'طازج اليوم',
    navBg: 'bg-green-900',
    navText: 'text-green-200',
    accentBg: 'bg-green-700',
  },
  'men-fashion': {
    storeName: 'MEN FASHION',
    headline: 'أناقة رجالي كلاسيك وعصري',
    subhead: 'بدل وقمصان وبناطيل بقصات مظبوطة',
    category1: 'بدل',
    category2: 'قمصان',
    category3: 'بناطيل',
    item1Name: 'Classic Wool Suit',
    item1Price: '2,450 ج.م',
    item2Name: 'Egyptian Cotton Shirt',
    item2Price: '480 ج.م',
    heroTag: 'قطن مصري 100%',
    navBg: 'bg-blue-950',
    navText: 'text-blue-200',
    accentBg: 'bg-blue-800',
  },
  'women-fashion': {
    storeName: 'WOMEN FASHION',
    headline: 'أزياء نسائية شيك وراقية',
    subhead: 'فساتين وبلوزات وجاكيتات لكل مناسبة',
    category1: 'فساتين',
    category2: 'بلوزات',
    category3: 'جاكيتات',
    item1Name: 'Summer Floral Dress',
    item1Price: '890 ج.م',
    item2Name: 'Silk Blouse',
    item2Price: '620 ج.م',
    heroTag: 'كولكشن جديد',
    navBg: 'bg-pink-900',
    navText: 'text-pink-200',
    accentBg: 'bg-pink-700',
  },
  'formal-shoes': {
    storeName: 'FORMAL SHOES',
    headline: 'أحذية جلد رسمية فاخرة',
    subhead: 'أوكسفورد ولوفر بجلد طبيعي 100%',
    category1: 'أوكسفورد',
    category2: 'لوفر',
    category3: 'عناية بالجلد',
    item1Name: 'Oxford Leather Shoes',
    item1Price: '1,450 ج.م',
    item2Name: 'Leather Loafers',
    item2Price: '1,150 ج.م',
    heroTag: 'جلد طبيعي',
    navBg: 'bg-stone-950',
    navText: 'text-stone-200',
    accentBg: 'bg-stone-700',
  },
  'luxury-watches': {
    storeName: 'LUXURY WATCHES',
    headline: 'ساعات فاخرة بضمان سنتين',
    subhead: 'أوتوماتيك وكرونوغراف بحركات سويسرية',
    category1: 'أوتوماتيك',
    category2: 'كرونوغراف',
    category3: 'إكسسوارات',
    item1Name: 'Automatic Classic Watch',
    item1Price: '12,500 ج.م',
    item2Name: 'Chronograph Steel',
    item2Price: '15,200 ج.م',
    heroTag: 'ضمان سنتين',
    navBg: 'bg-amber-950',
    navText: 'text-amber-200',
    accentBg: 'bg-amber-600',
  },
  'smart-watches': {
    storeName: 'SMART WATCHES',
    headline: 'ساعات ذكية بأسعار منافسة',
    subhead: 'تتبع صحي وبطارية تدوم أيام',
    category1: 'ساعات ذكية',
    category2: 'أساور',
    category3: 'شواحن',
    item1Name: 'Smart Watch Pro',
    item1Price: '2,450 ج.م',
    item2Name: 'Sport Smart Band',
    item2Price: '650 ج.م',
    heroTag: 'بطارية 14 يوم',
    navBg: 'bg-sky-900',
    navText: 'text-sky-200',
    accentBg: 'bg-sky-600',
  },
  'phones-store': {
    storeName: 'PHONE STORE',
    headline: 'موبايلات أصلية بضمان',
    subhead: 'فلاجشيب ومتوسط واقتصادي',
    category1: 'فلاجشيب',
    category2: 'متوسط',
    category3: 'اقتصادي',
    item1Name: 'Flagship 256GB',
    item1Price: '18,900 ج.م',
    item2Name: 'Mid-Range 128GB',
    item2Price: '9,500 ج.م',
    heroTag: 'ضمان سنة',
    navBg: 'bg-slate-900',
    navText: 'text-white',
    accentBg: 'bg-slate-700',
  },
  'laptops-store': {
    storeName: 'LAPTOP STORE',
    headline: 'لابتوبات جيمنج وأعمال',
    subhead: 'أحدث المعالجات وكروت الشاشة',
    category1: 'جيمنج',
    category2: 'أعمال',
    category3: 'طلاب',
    item1Name: 'Gaming Laptop RTX',
    item1Price: '32,500 ج.م',
    item2Name: 'Business Laptop i5',
    item2Price: '18,900 ج.م',
    heroTag: 'تقسيط متاح',
    navBg: 'bg-slate-800',
    navText: 'text-slate-200',
    accentBg: 'bg-slate-600',
  },
  'gemini-subs': {
    storeName: 'TECH SUBSCRIPTIONS',
    headline: 'اشتراكات ذكاء اصطناعي وبث',
    subhead: 'تفعيل فوري بعد الدفع مباشرة',
    category1: 'ذكاء اصطناعي',
    category2: 'بث',
    category3: 'برامج',
    item1Name: 'Gemini Pro — 1 Month',
    item1Price: '350 ج.م',
    item2Name: 'ChatGPT Plus — 1 Month',
    item2Price: '420 ج.م',
    heroTag: 'تفعيل فوري',
    navBg: 'bg-violet-950',
    navText: 'text-violet-200',
    accentBg: 'bg-violet-600',
  },
  'sketch-comic': {
    storeName: 'SKETCH COMIC',
    headline: 'متجر سكتش بالرسم اليدوي',
    subhead: 'هوية مرسومة بالحبر الأسود وتميمة سكتش مان',
    category1: 'أزياء مرسومة',
    category2: 'كوتشيات سكتش',
    category3: 'لوحات واستيكرز',
    item1Name: 'Stickman Doodle Tee',
    item1Price: '390 ج.م',
    item2Name: 'Hand-drawn Shoes',
    item2Price: '990 ج.م',
    heroTag: 'هوية حصرية 100%',
    navBg: 'bg-black',
    navText: 'text-white',
    accentBg: 'bg-[#D9722B]',
  },
};

export const TemplateDualDeviceMockup: React.FC<TemplateDualDeviceMockupProps> = ({
  template,
  className = '',
  onPreviewClick,
}) => {
  const ui = TEMPLATE_UI_CONFIGS[template.id] || TEMPLATE_UI_CONFIGS['sportech-sneakers'];

  return (
    <div
      onClick={onPreviewClick}
      className={`relative w-full aspect-[16/10] sm:aspect-[16/9.5] rounded-3xl overflow-hidden bg-gradient-to-br from-neutral-100 via-zinc-100 to-slate-200 dark:from-[#18181B] dark:via-[#1F1F24] dark:to-[#121214] p-3 sm:p-4 flex items-center justify-center select-none group cursor-pointer border-b-2 border-inherit ${className}`}
    >
      {/* Background Dots Grid */}
      <div className="absolute inset-0 opacity-25 dark:opacity-15 pointer-events-none bg-[radial-gradient(#52525B_1px,transparent_1px)] [background-size:12px_12px]"></div>

      {/* ======================================================== */}
      {/* 1. PC / DESKTOP WEBSITE HOMEPAGE MOCKUP (Background)     */}
      {/* Complete web layout: Browser + Nav + Hero + Products + Bar */}
      {/* ======================================================== */}
      <div className="w-[90%] h-[88%] rounded-2xl overflow-hidden border-2 border-zinc-700/80 bg-white dark:bg-zinc-950 shadow-xl transform -translate-x-2 -translate-y-1 transition-all duration-300 group-hover:scale-[1.01] relative z-10 flex flex-col justify-between">
        
        {/* Desktop Browser Chrome Bar */}
        <div className="h-5 sm:h-6 bg-neutral-200 dark:bg-zinc-900 px-2.5 flex items-center justify-between border-b border-zinc-300 dark:border-zinc-800 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-400"></span>
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
          </div>
          <div className="text-[8px] sm:text-[9px] font-mono font-bold text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5" dir="ltr">
            <span className="text-emerald-500">🔒</span>
            <span>https://{template.id}.store</span>
          </div>
          <span className="text-[7px] sm:text-[8px] font-mono text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-500/10 px-1.5 py-0.5 rounded">
            💻 Desktop Web
          </span>
        </div>

        {/* Real Desktop Website Content */}
        <div className="flex-1 flex flex-col justify-between overflow-hidden bg-zinc-950 text-white relative">
          
          {/* Desktop Web Navbar */}
          <div className="h-6 sm:h-7 bg-black/95 px-2.5 flex items-center justify-between border-b border-white/10 shrink-0">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded bg-[#D9722B] flex items-center justify-center text-[6px]">⚡</span>
              <span className="font-heading font-black text-[9px] sm:text-[10px] tracking-wide text-white">
                {ui.storeName}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-2.5 text-[7px] font-bold text-zinc-300">
              <span className="text-white">الرئيسية</span>
              <span>المنتجات</span>
              <span>العروض</span>
              <span>تواصل</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[7px] bg-white/10 px-1.5 py-0.5 rounded text-zinc-300 hidden sm:inline">🔍 بحث بالمتجر...</span>
              <span className="w-4 h-4 rounded bg-[#D9722B] text-white flex items-center justify-center text-[7px] font-bold">🛒 2</span>
            </div>
          </div>

          {/* Desktop Hero Banner */}
          <div className="relative flex-1 p-2.5 sm:p-3 flex items-center justify-between overflow-hidden bg-gradient-to-r from-black/95 via-black/70 to-transparent">
            {/* Background Store Image */}
            <img
              src={template.previewImage}
              alt={`${template.name} Desktop Homepage`}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-45 group-hover:scale-105 transition-transform duration-700"
              loading="lazy"
            />

            {/* Headline and CTA text on left */}
            <div className="relative z-10 space-y-1 max-w-[55%]">
              <span className="text-[7px] sm:text-[8px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#D9722B] text-white inline-block">
                {ui.heroTag}
              </span>
              <div className="font-heading font-black text-[10px] sm:text-[13px] leading-tight text-white drop-shadow-sm">
                {ui.headline}
              </div>
              <p className="text-[7px] sm:text-[8px] text-zinc-300 font-bold truncate">
                {ui.subhead}
              </p>
              <div className="pt-0.5">
                <span className="px-2.5 py-1 rounded bg-white text-zinc-950 font-black text-[7px] inline-flex items-center gap-1 shadow-xs">
                  تسوق الكولكشن 🛍️
                </span>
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

          {/* Desktop Categories & Trust Bar */}
          <div className="h-6 sm:h-7 bg-zinc-950/95 border-t border-white/10 px-2.5 flex items-center justify-between text-[7px] font-bold shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="text-zinc-400">الأقسام:</span>
              <span className="px-1.5 py-0.5 rounded bg-white/10 text-white">{ui.category1}</span>
              <span className="px-1.5 py-0.5 rounded bg-white/10 text-white">{ui.category2}</span>
              <span className="px-1.5 py-0.5 rounded bg-white/10 text-white hidden sm:inline">{ui.category3}</span>
            </div>
            <div className="flex items-center gap-1 text-emerald-400 font-mono text-[6px] sm:text-[7px]">
              <span>✓ شحن لجميع المحافظات • دفع عند الاستلام</span>
            </div>
          </div>

        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. MOBILE / PHONE WEBSITE HOMEPAGE MOCKUP (Foreground)   */}
      {/* Complete mobile layout: Topbar + Stories + Banner + WhatsApp */}
      {/* ======================================================== */}
      <div className="absolute left-3 sm:left-5 bottom-2 sm:bottom-3 w-[36%] sm:w-[36%] h-[90%] rounded-[20px] sm:rounded-[22px] border-[2.5px] border-zinc-950 dark:border-zinc-700 bg-zinc-950 shadow-2xl overflow-hidden z-20 transform group-hover:scale-105 transition-all duration-300 flex flex-col justify-between">
        
        {/* Dynamic Island / Notch */}
        <div className="h-3.5 bg-black px-2 flex items-center justify-between text-white text-[5px] font-mono shrink-0">
          <span>10:30</span>
          <div className="w-7 h-1.5 rounded-full bg-zinc-900 border border-zinc-800"></div>
          <span>5G 🔋</span>
        </div>

        {/* Real Mobile Store Homepage Screen */}
        <div className="flex-1 flex flex-col justify-between overflow-hidden bg-zinc-900 text-white relative">
          
          {/* Mobile Store Header */}
          <div className="h-5 sm:h-6 bg-black/95 px-2 flex items-center justify-between border-b border-white/15 shrink-0">
            <span className="text-[8px]">☰</span>
            <span className="font-heading font-black text-[8px] text-white truncate max-w-[65px]">
              {ui.storeName}
            </span>
            <span className="w-3.5 h-3.5 rounded-full bg-[#D9722B] text-white flex items-center justify-center text-[6px] font-bold">
              🛒
            </span>
          </div>

          {/* Mobile Stories / Quick Categories Row */}
          <div className="px-1.5 py-0.5 flex items-center justify-between bg-zinc-950/80 border-b border-white/10 shrink-0">
            <div className="flex items-center gap-1 overflow-hidden">
              <span className="w-3.5 h-3.5 rounded-full border border-[#D9722B] bg-[#D9722B]/20 flex items-center justify-center text-[5px]">🔥</span>
              <span className="w-3.5 h-3.5 rounded-full border border-white/30 bg-white/10 flex items-center justify-center text-[5px]">👟</span>
              <span className="w-3.5 h-3.5 rounded-full border border-white/30 bg-white/10 flex items-center justify-center text-[5px]">⭐</span>
            </div>
            <span className="text-[6px] font-mono text-[#D9722B] font-bold">📱 موبايل</span>
          </div>

          {/* Mobile Hero Banner */}
          <div className="relative flex-1 overflow-hidden p-1.5 flex flex-col justify-between">
            <img
              src={template.previewImage}
              alt={`${template.name} Mobile Homepage`}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-black/60 pointer-events-none"></div>

            {/* Mobile Tag */}
            <div className="relative z-10 flex items-center justify-between">
              <span className="px-1.5 py-0.5 rounded bg-[#D9722B] text-[6px] font-bold">
                {ui.heroTag}
              </span>
              <span className="text-[6px] font-mono text-amber-300">★ 4.9</span>
            </div>

            {/* Mobile Product Card & Quick WhatsApp Action */}
            <div className="relative z-10 space-y-0.5">
              <div className="text-[7px] font-black font-heading truncate text-white">
                {ui.item1Name}
              </div>
              <div className="text-[7px] font-mono font-black text-amber-300">
                {ui.item1Price}
              </div>
              <div className="w-full py-0.5 rounded bg-emerald-600 text-white font-black text-[6px] text-center shadow-xs flex items-center justify-center gap-0.5">
                <span>اطلب بالواتساب 💬</span>
              </div>
            </div>
          </div>

          {/* Mobile Bottom Tabbar */}
          <div className="h-4 bg-black px-2.5 flex items-center justify-between text-[6px] text-zinc-400 border-t border-white/10 shrink-0">
            <span className="text-white">🏠 رئيسية</span>
            <span>🔍 بحث</span>
            <span>📦 طلباتي</span>
          </div>

        </div>

      </div>

      {/* ======================================================== */}
      {/* 3. CORNER BADGES (Matches User's Reference Screenshot)    */}
      {/* ======================================================== */}
      {/* Top Right: Green Badge "مجاني بالباقة" */}
      <div className="absolute top-2 right-2 z-30">
        <span className="px-2 py-0.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-[9px] font-black font-mono shadow-md flex items-center gap-1 transition-colors">
          <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
          <span>مجاني بالباقة</span>
        </span>
      </div>

      {/* Top Left: Circular Arrow Action Button ↗ */}
      <div className="absolute top-2 left-2 z-30 w-6 h-6 rounded-full bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-white flex items-center justify-center shadow-md border border-slate-300 dark:border-slate-700 group-hover:bg-[#D9722B] group-hover:text-white group-hover:border-[#D9722B] transition-all duration-300 group-hover:scale-110">
        <span className="text-[11px] font-black">↗</span>
      </div>

      {/* Bottom Corner Tag: Dual View Label */}
      <div className="absolute bottom-1.5 right-2 z-10 text-[8px] font-mono font-bold text-zinc-600 dark:text-zinc-300 bg-white/90 dark:bg-slate-900/90 px-1.5 py-0.5 rounded-md backdrop-blur-xs border border-zinc-200 dark:border-slate-700 shadow-2xs">
        📱 Phone + 💻 PC Web
      </div>
    </div>
  );
};
