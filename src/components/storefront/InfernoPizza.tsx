// InfernoPizza — INFERNO (artisan pizza, dark studio aesthetic).
// Flagship paradigm template (2026-12-15): the template owns its whole
// viewport like the Batch 14–16 paradigms (Athar … Sarh) and is wired
// through the same paradigmProps contract in TenantLiveStore (live
// store), FullPageStoreStudio (Studio preview) and
// templateCardComposition's interactive TemplateLiveStorefront (demo
// route + preview modal, demo cart adapter).
//
// Language: English-first. Default storeLanguage 'en' (LTR) is stamped
// by buildInitialStoreConfig; the header single 28px pill (EN or ع) flips this
// component between en/LTR and ar/RTL locally, and the Studio
// store-language setting (config.storeLanguage) still wins on mount /
// when it changes (context sync below). Product names/descriptions for
// the 20 seeded items carry Arabic translations keyed by product id;
// merchant-edited products fall back to their own copy untouched.
//
// Cart: the REAL shared cart. The customizer adds a price-adjusted
// copy of the product (same id, size = Regular/Large, colour slot =
// crust choice) via onAddToCart, so size/crust combos are separate
// cart lines in TenantLiveStore / Studio / demo alike. Checkout is a
// bilingual 1-step COD form submitting through onCodSubmit (tenant
// order flow live, preview stub in Studio, simulation in demo) —
// CodQuickOrder is not reused because its copy is Arabic-only.
//
// Photos (HEAD 200 + viewed 2026-12-15, no women, no brands): hero
// Pexels 37417636 (pepperoni slice lifted over the pie with a
// cheese-drip strand, pitch-black studio, black-gloved hand — kept
// 2026-12-15 after a hands-free search found no Unsplash/Pexels match:
// viewed+HEAD-checked 31587838/35390418/365459/3762069 all show hands,
// 37417637 is top-down with no drip; see Area B report),
// heritage Pexels 1082343
// (brick oven fire) + 3915857 (slice pull), footer map card Unsplash
// photo-1555396273-367ea4eb4db5 (restaurant interior, static image +
// Google Maps link only — no map library / CDN tiles).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MerchantLogoMark } from './BrandLogoMark';
import {
  Check,
  ChevronDown,
  Clock,
  Flame,
  MapPin,
  Menu,
  Minus,
  Plus,
  ShoppingBag,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import type { BundleResult } from '../templateFeatures';
import { INFERNO_CONFIG } from '../templateFeatures';
import type { CodFields, CodOrder, CodSubmitResult } from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y } from './checkoutFieldA11y';
import { StoreLanguagePill, useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { SketchBadge } from '../footer/SketchBadge';
import { SketchSelect } from '../ui/SketchSelect';
import { EGYPT_GOVERNORATES } from '../../lib/governorates';
import {
  deriveActiveCategories,
  filterByActiveCategory,
} from '../../lib/activeCategories';
import { useShippingSettings } from './shippingSettingsContext';
import { AutoFitText } from './AutoFitText';
import { codShipping } from '../templateFeatures';
import { safeFiniteNonNeg } from '../../lib/safe';
import { ensureGoogleFontLoaded } from '../../utils/dynamic-fonts';
import {
  deriveSpecialAccentTokens,
  specialAccentVars,
} from '../../utils/special-color-tokens';

import { SmartStoreImage } from './SmartStoreImage';
export interface InfernoPizzaProps {
  products: CustomProduct[];
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  layout: 'desktop' | 'mobile';
  cart: CartItem[];
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void;
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveFromCart: (index: number) => void;
  bundleResult: BundleResult;
  cartSubtotal: number;
  shippingFee: number;
  grandTotal: number;
  freeShipThreshold?: number;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
  storeName: string;
  onBackToHome?: () => void;
  /** Language the surface mounts in (config.storeLanguage resolved by
   *  the parent; demo/modal pass 'en' — Inferno is English-first). */
  initialLang?: StoreLanguage;
  /** Demo route: keep the preview top-bar toggle in sync with the pill. */
  onLangChange?: (lang: StoreLanguage) => void;
  /** Cover extraction: render ONLY header + hero (the real first fold)
   *  at native size for the scaled template cover — no menu, heritage,
   *  footer, cart drawer or seal. */
  firstFoldOnly?: boolean;
  tagline?: string;
  brandAdapted?: boolean;
  brandHeadline?: string;
  brandHeroLine1?: string;
  brandHeroLine2?: string;
  brandSubtitle?: string;
  brandHeroImage?: string;
  heroHeadline?: string;
  heroSubheadline?: string;
  heroCtaText?: string;
  heroImage?: string;
  /** Cover render: handlers disabled, no cart/lang side effects. */
  isCover?: boolean;
}

// Area B audit fix (2026-12-15): basil green is PRESERVED by default.
// The old BASIL fell back to var(--store-accent), but every Studio/live
// root binds --store-accent (to the default crimson when untouched), so
// basil slots rendered crimson and #22A047 never showed. Now the pair is
// derived from the accent prop: untouched/default accent (#E63926, or
// absent/invalid) -> crimson primary + basil secondary #22A047 exactly;
// a merchant-changed accent recolours BOTH sensibly — primary is the
// picked accent, secondary is its hue rotated +132deg (the crimson->basil
// relationship) with saturation/lightness clamped for the dark ground.
// An explicitly bound --store-accent-secondary still wins for basil.
const INFERNO_DEFAULT_ACCENT = '#E63926';
const INFERNO_DEFAULT_SECONDARY = '#22A047';
const MUTED = '#9CA3AF';

const normalizeHex = (raw: string | null | undefined): string | null => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((raw ?? '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return `#${h.toUpperCase()}`;
};

const hexToHsl = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const hue = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hue * 60, sat, l];
};

const hslToHex = (h: number, s: number, l: number): string => {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const part = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${part(r)}${part(g)}${part(b)}`;
};

/** Primary/secondary pair for an accent prop (see note above). */
export function infernoPalette(accent: string | null | undefined): { primary: string; secondary: string; merchantChanged: boolean } {
  const picked = normalizeHex(accent);
  if (!picked || picked === INFERNO_DEFAULT_ACCENT) {
    return { primary: INFERNO_DEFAULT_ACCENT, secondary: INFERNO_DEFAULT_SECONDARY, merchantChanged: false };
  }
  const [h, s, l] = hexToHsl(picked);
  const secondary = hslToHex(
    (h + 132) % 360,
    Math.min(0.75, Math.max(0.45, s)),
    Math.min(0.48, Math.max(0.34, l)),
  );
  return { primary: picked, secondary, merchantChanged: true };
}

const withAlphaHex = (hex: string, alpha: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

// Verified 2026-12-15 (HEAD 200 image/jpeg at w=1200 + w=2048,
// viewed): floating/lifted pepperoni slice with cheese drip over a
// whole pepperoni pizza on a pitch-black studio background; no
// women, no brands/text. The local asset is only a fallback
// reference — public/templates/inferno/hero-pizza.jpg was NOT
// present on 2026-12-15, so the verified Pexels URL is primary and
// the local path is tried once if the remote ever fails (drop the
// file in later and it takes over on remote failure; swap the two
// constants to make it primary).
const HERO_IMG =
  'https://images.pexels.com/photos/37417636/pexels-photo-37417636.jpeg?auto=compress&cs=tinysrgb&fm=webp&w=1200';
const HERO_IMG_LOCAL_FALLBACK = '/templates/inferno/hero-pizza.jpg';
const OVEN_IMG =
  'https://images.pexels.com/photos/1082343/pexels-photo-1082343.jpeg?auto=compress&cs=tinysrgb&w=1000';
const SLICE_IMG =
  'https://images.pexels.com/photos/3915857/pexels-photo-3915857.jpeg?auto=compress&cs=tinysrgb&w=1000';
const MAP_IMG =
  'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=800&auto=format&fit=crop&q=80';
const MAPS_URL =
  'https://www.google.com/maps/search/?api=1&query=Sheikh+Zayed+City%2C+Giza%2C+Egypt';

// Brand icons as inline SVG (lucide-react has no brand icons —
// same pattern as footer/SketchSignatureFooter.tsx).
const InstagramIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
  </svg>
);
const FacebookIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M13.5 21.5v-7.2h2.4l.4-2.9h-2.8V9.5c0-.8.3-1.4 1.5-1.4h1.4V5.5c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.2H8v2.9h2.5v7.2h3z" />
  </svg>
);
const TikTokIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
  </svg>
);

// No FONT_SANS root override (Module 4): the root inherits
// var(--store-font-family) bound by the Studio preview / live store
// (Inferno's meta font is Plus Jakarta Sans, so the default look is
// unchanged; a merchant font pick now applies here too). FONT_SERIF
// stays as the heritage display accent, like TextHighlightRule
// per-phrase fonts elsewhere.
const FONT_SERIF = "'Playfair Display', 'Amiri', serif";

// Arabic copy for the 20 seeded products (keyed by id). Merchant
// products / edited copy fall through to the product's own fields.
// copy-registry:exclude-start — default product names/descriptions
// (editable via the product editor; NOT copy-registry fields).
const DEFAULT_PRODUCT_COPY: Record<string, { name: string; description: string }> = {
  'inferno-1': { name: "Smoked Sausage Inferno", description: "Signature hot honey, fresh basil, double mozzarella, smoked sausage." },
  'inferno-2': { name: "Truffle Wild Mushroom", description: "White garlic base, fontina, crimini mushrooms, truffle oil." },
  'inferno-3': { name: "Classic Margherita", description: "San Marzano tomatoes, buffalo mozzarella, olive oil." },
  'inferno-4': { name: "Four Cheese Rustica", description: "Gorgonzola, parmigiano reggiano, mozzarella, ricotta." },
  'inferno-5': { name: "BBQ Chicken", description: "Grilled chicken, red onions, cilantro, BBQ sauce base." },
  'inferno-6': { name: "Spicy Ranch", description: "Chicken, jalapenos, mozzarella, creamy ranch drizzle." },
  'inferno-7': { name: "Seafood Supreme", description: "Shrimp, calamari, garlic butter, fresh parsley." },
  'inferno-8': { name: "Super Supreme", description: "Pepperoni, sausage, bell peppers, onions, olives." },
  'inferno-9': { name: "Buffalo Chicken", description: "Spicy buffalo sauce, crispy chicken, blue cheese." },
  'inferno-10': { name: "Spinach & Feta", description: "Fresh spinach, feta cheese, garlic, olive oil." },
  'inferno-11': { name: "Classic Pepperoni", description: "Double pepperoni, tomato sauce, mozzarella." },
  'inferno-12': { name: "Diavola Hot Honey", description: "Spicy calabrese salami, chili flakes, wildflower hot honey, aged provolone." },
  'inferno-13': { name: "Garlic Butter Knots", description: "Fermented dough knots brushed with garlic-herb butter, served warm." },
  'inferno-14': { name: "Crispy Fries", description: "Golden crispy fries with sea salt and smoked paprika." },
  'inferno-15': { name: "Charred Chicken Wings", description: "Marinated wings flame-grilled with a mild chilli glaze." },
  'inferno-16': { name: "Burrata Garden Salad", description: "Burrata, mixed greens, cherry tomatoes and aged balsamic." },
  'inferno-17': { name: "Tiramisu Classico", description: "Mascarpone, espresso-soaked layers and cocoa, the Italian way." },
  'inferno-18': { name: "Basque Cheesecake", description: "Burnt-top cheesecake with a creamy centre and mixed berries." },
  'inferno-19': { name: "Berry Basil Cooler", description: "Mixed berries, fresh basil and sparkling soda over ice." },
  'inferno-20': { name: "Mint Lemonade", description: "Fresh lemon and green mint over crushed ice." },
};
// copy-registry:exclude-end

const AR_PRODUCT_COPY: Record<string, { name: string; description: string }> = {
  'inferno-1': { name: 'سجق مدخن إنفيرنو', description: 'عسل حار سيجنتشر، ريحان طازج، موزاريلا مضاعفة، سجق مدخن.' },
  'inferno-2': { name: 'ترافل مشروم بري', description: 'قاعدة ثوم بيضاء، فونتينا، مشروم كريميني، زيت ترافل.' },
  'inferno-3': { name: 'مارجريتا كلاسيك', description: 'طماطم سان مارزانو، موزاريلا جاموسي، زيت زيتون.' },
  'inferno-4': { name: 'فور تشيز روستيكا', description: 'جورجونزولا، بارميجيانو ريجيانو، موزاريلا، ريكوتا.' },
  'inferno-5': { name: 'تشيكن باربكيو', description: 'دجاج مشوي، بصل أحمر، كزبرة، قاعدة صوص باربكيو.' },
  'inferno-6': { name: 'سبايسي رانش', description: 'دجاج، هالبينو، موزاريلا، صوص رانش كريمي.' },
  'inferno-7': { name: 'سي فود سوبريم', description: 'جمبري، كالاماري، زبدة ثوم، بقدونس طازج.' },
  'inferno-8': { name: 'سوبر سوبريم', description: 'بيبروني، سجق، فلفل ملون، بصل، زيتون.' },
  'inferno-9': { name: 'بافلو تشيكن', description: 'صوص بافلو حار، دجاج مقرمش، جبن أزرق.' },
  'inferno-10': { name: 'سبانخ وفيتا', description: 'سبانخ طازجة، جبن فيتا، ثوم، زيت زيتون.' },
  'inferno-11': { name: 'بيبروني كلاسيك', description: 'بيبروني مضاعف، صوص طماطم، موزاريلا.' },
  'inferno-12': { name: 'ديافولا عسل حار', description: 'سلامي كالابريزي حار، رقائق شطة، عسل زهور برية حار، بروفولوني معتق.' },
  'inferno-13': { name: 'عقد ثوم بالزبدة', description: 'عقد عجينة مخمرة مدهونة بزبدة الثوم والأعشاب، تقدم دافئة.' },
  'inferno-14': { name: 'بطاطس مقرمشة', description: 'بطاطس ذهبية مقرمشة بملح البحر والبابريكا المدخنة.' },
  'inferno-15': { name: 'أجنحة دجاج متفحمة', description: 'أجنحة متبلة مشوية على اللهب مع صوص حار خفيف.' },
  'inferno-16': { name: 'سلطة بوراتا الحديقة', description: 'بوراتا، خضرة مشكلة، طماطم كرزية وخل بلسميك معتق.' },
  'inferno-17': { name: 'تيراميسو كلاسيكو', description: 'طبقات ماسكاربوني وإسبريسو وكاكاو على الطريقة الإيطالية.' },
  'inferno-18': { name: 'تشيز كيك باسك', description: 'تشيز كيك محمصة الوجه بقوام كريمي وتوت مشكل.' },
  'inferno-19': { name: 'كولر توت وريحان', description: 'توت مشكل، ريحان طازج وصودا مثلجة منعشة.' },
  'inferno-20': { name: 'ليموناضة نعناع', description: 'ليمون طازج ونعناع أخضر على ثلج مجروش.' },
};

const COPY = {
  en: {
    home: 'HOME',
    story: 'STORY',
    menu: 'MENU',
    explore: 'Order Your Pizza',
    heroSub: 'Brick-oven pies, 72-hour dough and artisan mozzarella — order now, pay on delivery.',
    heritageEyebrow: 'OUR HERITAGE',
    heritageTitleA: 'Born from',
    heritageTitleFire: 'Fire',
    heritageTitleB: 'Crafted by',
    heritageTitleHand: 'Hand.',
    heritage: [
      'Our journey began in a small brick oven, fueled by a passion for authentic Italian traditions and the finest local ingredients.',
      'Every pie is a testament to our obsession. We use premium Italian 00 flour, slow-fermenting our dough for a full 72 hours to achieve that impossibly light, airy, and crisp crust.',
      "Paired with locally smoked sausages, hand-crushed San Marzano tomatoes, and artisan mozzarella, we don't just bake pizza—we craft an experience.",
    ],
    menuTitle: 'The Menu',
    menuSub: '72-hour dough, brick-oven fired, made to order.',
    all: 'ALL',
    signature: 'SIGNATURE',
    classic: 'CLASSIC',
    from: 'From',
    egp: 'EGP',
    regular: 'Regular',
    large: 'Large',
    stuffed: 'Stuffed Crust',
    classicCrust: 'Classic Crust',
    addToCart: 'Add to Cart',
    added: 'Added ✓',
    yourCart: 'Your Cart',
    cartEmpty: 'Your cart is empty — the oven is waiting.',
    subtotal: 'Subtotal',
    shipping: 'Delivery',
    total: 'Total',
    free: 'Free',
    checkout: 'Checkout — Cash on Delivery',
    fullName: 'Full name',
    phone: 'Mobile number',
    governorate: 'Governorate',
    address: 'Detailed address',
    confirmOrder: 'Confirm Order', browse: 'Browse products',
    placing: 'Placing order…',
    orderDone: 'Order received successfully',
    orderNo: 'Order number:',
    orderNote: 'We will call you to confirm. Payment is cash on delivery.',
    continueShopping: 'Continue shopping',
    orderError: 'Could not place the order — please try again.',
    location: 'Location',
    locationLine: 'Sheikh Zayed City, Giza, Egypt',
    maps: 'Maps',
    hours: 'Hours',
    hoursRows: [
      ['Mon – Thu', '11 AM – 10 PM'],
      ['Fri – Sat', '11 AM – 12 AM'],
      ['Sunday', '12 PM – 9 PM'],
    ] as [string, string][],
    brandLine:
      'Artisan pizza from a brick oven in Sheikh Zayed City. 72-hour dough, melting mozzarella, zero shortcuts.',
    rights: '© 2026 Inferno Pizza. All rights reserved.',
    qty: 'Qty',
    close: 'Close',
    remove: 'Remove',
  },
  ar: {
    home: 'الرئيسية',
    story: 'حكايتنا',
    menu: 'المنيو',
    explore: 'اطلب البيتزا',
    heroSub: 'بيتزا من فرن الطوب، عجينة مخمرة 72 ساعة وموزاريلا حرفية — اطلب دلوقتي وادفع عند الاستلام.',
    heritageEyebrow: 'تراثنا',
    heritageTitleA: 'وُلدت من',
    heritageTitleFire: 'النار',
    heritageTitleB: 'وصُنعت بـ',
    heritageTitleHand: 'اليد.',
    heritage: [
      'بدأت رحلتنا في فرن طوب صغير، يقودها شغف بالتقاليد الإيطالية الأصيلة وأجود المكونات المحلية.',
      'كل بيتزا شاهد على هوسنا. نستخدم دقيقاً إيطالياً فاخراً من نوع 00، ونخمّر عجينتنا ببطء لمدة 72 ساعة كاملة لنصل إلى تلك القشرة الخفيفة والهشة والمقرمشة بشكل لا يُصدق.',
      'ومع سجق مدخن محلياً، وطماطم سان مارزانو مهروسة باليد، وموزاريلا حرفية، نحن لا نخبز البيتزا فقط — بل نصنع تجربة.',
    ],
    menuTitle: 'المنيو',
    menuSub: 'عجينة 72 ساعة، تُخبز في فرن الطوب، وتُحضّر عند الطلب.',
    all: 'الكل',
    signature: 'سيجنتشر',
    classic: 'كلاسيك',
    from: 'ابتداءً من',
    egp: 'ج.م',
    regular: 'عادي',
    large: 'كبير',
    stuffed: 'أطراف محشية',
    classicCrust: 'أطراف كلاسيك',
    addToCart: 'أضف للسلة',
    added: 'تمت الإضافة ✓',
    yourCart: 'سلة مشترياتك',
    cartEmpty: 'سلتك فارغة — الفرن في انتظارك.',
    subtotal: 'المجموع الفرعي',
    shipping: 'التوصيل',
    total: 'الإجمالي',
    free: 'مجاني',
    checkout: 'إتمام الطلب — الدفع عند الاستلام',
    fullName: 'الاسم بالكامل',
    phone: 'رقم الموبايل',
    governorate: 'المحافظة',
    address: 'العنوان بالتفصيل',
    confirmOrder: 'تأكيد الطلب', browse: 'تصفح المنتجات',
    placing: 'جاري إرسال الطلب…',
    orderDone: 'تم استلام طلبك بنجاح',
    orderNo: 'رقم الطلب:',
    orderNote: 'هنتواصل معاك للتأكيد، والدفع عند الاستلام.',
    continueShopping: 'متابعة التسوق',
    orderError: 'تعذر إرسال الطلب — حاول مرة أخرى.',
    location: 'الموقع',
    locationLine: 'مدينة الشيخ زايد، الجيزة، مصر',
    maps: 'الخرائط',
    hours: 'مواعيد العمل',
    hoursRows: [
      ['الاثنين – الخميس', '11 ص – 10 م'],
      ['الجمعة – السبت', '11 ص – 12 منتصف الليل'],
      ['الأحد', '12 ظ – 9 م'],
    ] as [string, string][],
    brandLine:
      'بيتزا حرفية من فرن طوب في مدينة الشيخ زايد. عجينة 72 ساعة وموزاريلا ذائبة وبدون أي اختصارات.',
    rights: '© 2026 Inferno Pizza. جميع الحقوق محفوظة.',
    qty: 'الكمية',
    close: 'إغلاق',
    remove: 'إزالة',
  },
} as const;

const GOVERNORATE_EN: Record<string, string> = {
  'القاهرة': 'Cairo', 'الجيزة': 'Giza', 'القليوبية': 'Qalyubia',
  'الإسكندرية': 'Alexandria', 'البحيرة': 'Beheira', 'مطروح': 'Matrouh',
  'الغربية': 'Gharbia', 'المنوفية': 'Monufia', 'الدقهلية': 'Dakahlia',
  'كفر الشيخ': 'Kafr El Sheikh', 'دمياط': 'Damietta', 'بورسعيد': 'Port Said',
  'الإسماعيلية': 'Ismailia', 'السويس': 'Suez', 'الشرقية': 'Sharqia',
  'شمال سيناء': 'North Sinai', 'جنوب سيناء': 'South Sinai', 'الفيوم': 'Faiyum',
  'بني سويف': 'Beni Suef', 'المنيا': 'Minya', 'أسيوط': 'Asyut',
  'سوهاج': 'Sohag', 'قنا': 'Qena', 'الأقصر': 'Luxor', 'أسوان': 'Aswan',
  'البحر الأحمر': 'Red Sea', 'الوادي الجديد': 'New Valley',
};
// All 27 governorates (single source: lib/governorates) — the old
// 7-entry native select is gone (Wave 5 FLOW-15/40).
const GOVERNORATES: { value: string; en: string }[] = EGYPT_GOVERNORATES.map(
  (value) => ({ value, en: GOVERNORATE_EN[value] ?? value }),
);

const INFERNO_CSS = `
@keyframes inferno-float{0%,100%{transform:translateY(0) rotate(0deg)}50%{transform:translateY(-14px) rotate(1.2deg)}}
@keyframes inferno-glow{0%,100%{opacity:.55}50%{opacity:.9}}
@keyframes inferno-cue{0%,100%{transform:translateY(0);opacity:.9}50%{transform:translateY(6px);opacity:.45}}
.inferno-hero-pizza{animation:inferno-float 6s ease-in-out infinite}
.inferno-glow{animation:inferno-glow 5s ease-in-out infinite}
.inferno-cue{animation:inferno-cue 1.8s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.inferno-hero-pizza,.inferno-glow,.inferno-cue{animation:none}}
`;

// Native menu categories; anything else means an adapted catalog
// whose tabs derive from the actual products (Task A).
const NATIVE_MENU_CATEGORIES = new Set([
  'SIGNATURE',
  'CLASSIC',
  'SIDES',
  'DESSERTS',
  'DRINKS',
]);

export const InfernoPizza: React.FC<InfernoPizzaProps> = (props) => {
  const {
    products,
    layout,
    cart,
    onAddToCart,
    onUpdateQty,
    onRemoveFromCart,
    cartSubtotal,
    shippingFee,
    grandTotal,
    bundleResult,
    freeShipThreshold,
    onCodSubmit,
    storeName,
    initialLang,
    onLangChange,
    firstFoldOnly = false,
    isCover = false,
  } = props;
  const desktop = layout === 'desktop';
  const palette = infernoPalette(props.accent);
  // Primary is the derived value directly (not var(--store-accent)) so
  // the pair can never split if a root binds a stale accent var.
  const CRIMSON = palette.primary;
  // Special-tier colour tokens (Phase 1 Dual-Tier): every
  // accent-as-text spot uses accentText (>= 4.5:1 on the #080808
  // page and #121214 card) and every text-on-accent surface uses
  // accentStrong + accentInk, so ANY merchant accent (white,
  // pure blue, neon) stays readable. Raw CRIMSON remains only
  // for decorative dots/bars/glows. Cover, preview and live all
  // render this component, so the derivation covers all three.
  // Default #E63926: accentText #E7412F (one blend step — raw
  // crimson is 4.44:1 on the card), accentStrong #E84937 with
  // #111111 ink (white on raw crimson is only 4.22:1).
  const specialTokens = deriveSpecialAccentTokens(palette.primary, {
    bg: '#080808',
    card: '#121214',
  });
  // STEP 6 contrast: white on raw basil #22A047 is 3.39:1 and white
  // on raw crimson 4.22:1 — text/surfaces use derived tokens
  // (accentText/accentStrong+accentInk >= 4.5:1); raw BASIL/CRIMSON
  // stay decorative only.
  const basilTokens = deriveSpecialAccentTokens(palette.secondary, {
    bg: '#080808',
    card: '#121214',
  });
  const BASIL_TEXT = basilTokens.accentText;
  const BASIL_SOFT = `var(--store-accent-secondary-soft, ${withAlphaHex(palette.secondary, 0.16)})`;
  const ctx = useStoreLanguage();
  const adaptedCatalog =
    products.length > 0 &&
    !products.some((prod) => prod.id.startsWith('inferno-')) &&
    products.some(
      (prod) => !NATIVE_MENU_CATEGORIES.has(prod.category.trim().toUpperCase()),
    );
  const brandAdapted = Boolean(props.brandAdapted || adaptedCatalog);
  const [lang, setLang] = useState<StoreLanguage>(
    brandAdapted ? 'ar' : (initialLang ?? 'en'),
  );
  const ctxLangRef = useRef(ctx.lang);
  // Studio/live: when the merchant flips config.storeLanguage the
  // provider lang changes — follow it. The first value is the mount
  // default already resolved by the parent, so only later changes sync.
  useEffect(() => {
    if (ctxLangRef.current !== ctx.lang) {
      ctxLangRef.current = ctx.lang;
      setLang(ctx.lang);
    }
  }, [ctx.lang]);
  const t = COPY[brandAdapted ? 'ar' : lang];
  const dir = brandAdapted || lang === 'ar' ? 'rtl' : 'ltr';

  // Heritage serif accent loads on demand (Task B core-only index).
  useEffect(() => {
    ensureGoogleFontLoaded(FONT_SERIF);
  }, []);

  const rootRef = useRef<HTMLDivElement>(null);
  const scrollTo = (key: 'home' | 'story' | 'menu') => {
    if (isCover) return;
    const el = rootRef.current?.querySelector(`[data-inferno-section="${key}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Hero dual-slide headlines, auto-cycle 4.5s.
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    if (isCover || brandAdapted) return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setSlide((s) => (s + 1) % 2);
    }, 4500);
    return () => window.clearInterval(id);
  }, [isCover, brandAdapted]);

  const [filter, setFilter] = useState<string>('ALL');
  // Native catalog: menu grid = pizzas only (6 SIGNATURE + 6
  // CLASSIC), ALL shows exactly those 12, tabs SIGNATURE/CLASSIC —
  // untouched. Adapted catalog (brand-preview niche products):
  // tabs derive from the actual resolved products, ALL is the
  // default and shows 12-20 niche products, a stale tab fails safe
  // to ALL, and the cart customizer treats rows as non-pizza
  // (Regular, no crust upcharge). Zero empty grids either way.
  const menu = useMemo(() => {
    const resolved = products.filter((p) => p.visible !== false);
    const nativeOnly =
      resolved.length > 0 &&
      resolved.every((p) =>
        NATIVE_MENU_CATEGORIES.has(p.category.trim().toUpperCase()),
      );
    if (nativeOnly) {
      const pizzas = resolved.filter((p) =>
        ['SIGNATURE', 'CLASSIC'].includes(p.category.toUpperCase()),
      );
      // Merchant-added products (new id or SIDES/DESSERTS/DRINKS)
      // must appear in ALL immediately — the native menu used to
      // hide every non-pizza row, so Studio CRUD looked broken.
      const extras = resolved.filter((p) => !pizzas.includes(p));
      const extraTabs = [...new Set(extras.map((p) => p.category))];
      const tabs = ['ALL', 'SIGNATURE', 'CLASSIC', ...extraTabs].filter(
        (tab) =>
          tab === 'ALL' ||
          resolved.some((p) => p.category.toUpperCase() === tab.toUpperCase()),
      );
      const active = tabs.includes(filter) ? filter : 'ALL';
      return {
        tabs,
        active,
        visible:
          active === 'ALL'
            ? [...extras, ...pizzas]
            : resolved.filter((p) => p.category.toUpperCase() === active.toUpperCase()),
      };
    }
    const derived = deriveActiveCategories(resolved, {
      allLabel: 'ALL',
      selected: filter,
    });
    return {
      tabs: derived.tabs,
      active: derived.active,
      visible: filterByActiveCategory(resolved, derived.active, 'ALL').slice(
        0,
        20,
      ),
    };
  }, [products, filter]);
  const visible = menu.visible;

  const [active, setActive] = useState<CustomProduct | null>(null);
  const [size, setSize] = useState<'Regular' | 'Large'>('Regular');
  const [stuffed, setStuffed] = useState(false);
  const [qty, setQty] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const isPizza = (p: CustomProduct) =>
    ['SIGNATURE', 'CLASSIC'].includes(p.category.toUpperCase());
  // Merchant edits win (2026-12-18): the Arabic default copy only
  // translates a product still carrying its exact default EN
  // name/description. Once the merchant renames/redescribes it in
  // Studio/portal, their text renders in both languages (and the
  // Arabic defaults themselves stay editable via «النصوص»).
  const productName = (p: CustomProduct) =>
    lang === 'ar' && p.name.trim() === DEFAULT_PRODUCT_COPY[p.id]?.name
      ? (AR_PRODUCT_COPY[p.id]?.name ?? p.name)
      : p.name;
  const productDesc = (p: CustomProduct) =>
    lang === 'ar' &&
    (p.description ?? '').trim() === DEFAULT_PRODUCT_COPY[p.id]?.description
      ? (AR_PRODUCT_COPY[p.id]?.description ?? p.description ?? '')
      : (p.description ?? '');

  const openCustomizer = (p: CustomProduct) => {
    setActive(p);
    setSize('Regular');
    setStuffed(false);
    setQty(1);
    setJustAdded(false);
  };

  const unitPrice = active
    ? active.price +
      (isPizza(active) && size === 'Large' ? INFERNO_CONFIG.largeUpcharge : 0) +
      (isPizza(active) && stuffed ? INFERNO_CONFIG.stuffedCrustUpcharge : 0)
    : 0;

  const addActiveToCart = () => {
    if (!active) return;
    const customized: CustomProduct = {
      ...active,
      price: unitPrice,
      originalPrice: undefined,
    };
    const sizeLabel = isPizza(active) ? size : 'Regular';
    const crustLabel = isPizza(active)
      ? stuffed
        ? 'Stuffed Crust'
        : 'Classic Crust'
      : '';
    for (let i = 0; i < qty; i++) onAddToCart(customized, sizeLabel, crustLabel);
    setJustAdded(true);
    window.setTimeout(() => {
      setActive(null);
      setCartOpen(true);
    }, 650);
  };

  // Checkout form state.
  const [fields, setFields] = useState<CodFields>({
    name: '',
    phone: '',
    governorate: 'الجيزة',
    address: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [doneId, setDoneId] = useState<string | null>(null);
  // FLOW-40/41: fee/total follow the SELECTED governorate + merchant
  // shipping_rates_json, not the parent's default-governorate fee.
  const { settings: merchantSettings, codExtraFeeEgp } = useShippingSettings();
  const discountedSubtotal = safeFiniteNonNeg(grandTotal - shippingFee);
  const localShippingFee = codShipping(
    discountedSubtotal,
    freeShipThreshold,
    bundleResult?.freeShipping ?? false,
    { governorate: fields.governorate, settings: merchantSettings },
  );
  const localGrandTotal =
    discountedSubtotal + localShippingFee + safeFiniteNonNeg(codExtraFeeEgp);
  const [error, setError] = useState<string | null>(null);

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || cart.length === 0) return;
    if (!checkoutA11y.validate(
      { name: fields.name, phone: fields.phone, address: fields.address },
      { lang },
    )) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await onCodSubmit(
        {
          name: fields.name.trim(),
          phone: fields.phone.trim(),
          governorate: fields.governorate,
          address: fields.address.trim(),
        },
        {
          lines: cart.map((item) => ({
            product: item,
            size: item.selectedSize ?? '',
            color: item.selectedColor ?? '',
            qty: item.quantity,
            unitPrice: item.price,
          })),
          total: localGrandTotal,
          codFeeIncluded: true,
        },
      );
      if (res.ok && res.orderId) setDoneId(res.orderId);
      else setError(res.error ?? t.orderError);
    } catch {
      setError(t.orderError);
    } finally {
      setSubmitting(false);
    }
  };

  const switchLang = (next: StoreLanguage) => {
    if (isCover) return;
    setLang(next);
    onLangChange?.(next);
  };

  const money = (n: number) => `${n.toLocaleString('en-US')} ${t.egp}`;

  const headline = (index: number) => {
    if (props.heroHeadline?.trim()) return <span className="block text-white">{props.heroHeadline}</span>;
    if (brandAdapted) {
      const line1 = props.brandHeroLine1?.trim();
      const line2 = props.brandHeroLine2?.trim();
      const full = props.brandHeadline?.trim() || props.tagline?.trim() || 'تشكيلة مختارة بعناية';
      if (line1 || line2) {
        return (
          <>
            {line1 ? <span className="block text-white">{line1}</span> : null}
            {line2 ? <span className="block" style={{ color: BASIL_TEXT }}>{line2}</span> : null}
          </>
        );
      }
      return <span className="block text-white">{full}</span>;
    }
    if (lang === 'ar') {
      return index === 0 ? (
        <>
          <span className="block text-white">عجينة مخمرة ببطء</span>
          <span className="block" style={{ color: BASIL_TEXT }}>72 ساعة</span>
          <span className="block text-white">وموزاريلا حرفية ذائبة.</span>
        </>
      ) : (
        <>
          <span className="block text-white">
            القضمة <span style={{ color: specialTokens.accentText }}>المثالية.</span>
          </span>
          <span className="block text-white">طازجة من فرن الطوب.</span>
        </>
      );
    }
    return index === 0 ? (
      <>
        <span className="block text-white">Slow-fermented</span>
        <span className="block" style={{ color: BASIL_TEXT }}>72-hour Dough</span>
        <span className="block text-white">&amp; Melting Artisan Mozzarella.</span>
      </>
    ) : (
      <>
        <span className="block text-white">
          The First <span style={{ color: specialTokens.accentText }}>Bite.</span>
        </span>
        <span className="block text-white">Fresh Out of the Brick Oven.</span>
      </>
    );
  };

  return (
    <div
      ref={rootRef}
      dir={dir}
      lang={lang}
      data-inferno-root
      data-special-tier="special"
      data-special-template="inferno"
      data-inferno-accent={palette.primary}
      data-inferno-secondary={palette.secondary}
      data-inferno-accent-changed={palette.merchantChanged || undefined}
      data-store-language={lang}
      className={`relative w-full overflow-x-clip bg-[#080808] text-white ${firstFoldOnly ? 'flex h-full flex-col' : ''}`}
      style={{
        ...specialAccentVars(specialTokens),
        fontFamily:
          "var(--store-font-family, 'Plus Jakarta Sans', 'Inter', 'IBM Plex Sans Arabic', 'Cairo', sans-serif)",
      } as React.CSSProperties}
    >
      <style>{INFERNO_CSS}</style>

      {/* ---------- Sticky nav ----------
          Desktop: brand | horizontal nav | lang pill + cart.
          Mobile (Module 3): w-full overflow-hidden px-3 h-[52px]
          grid-cols-[auto_1fr_auto]; brand max-w-[140px] truncate;
          end = single 28px lang pill + 32px cart + 32px menu (≡
          drawer holds HOME/STORY/MENU — no inline nav at 390px). */}
      <header
        data-inferno-header={desktop ? 'desktop' : 'mobile'}
        className="sticky top-0 z-40 w-full overflow-hidden border-b border-white/[0.07] bg-black/85 backdrop-blur-md"
        style={{ borderBottomColor: 'var(--special-hairline)' }}
      >
        {desktop ? (
          <div className="mx-auto flex h-[68px] w-full max-w-[1380px] items-center justify-between gap-3 px-14">
            <span className="flex shrink-0 items-center gap-2.5">
              <MerchantLogoMark size={36} background="#E63926" surfaceColor="#101014" />
            <button
              type="button"
              onClick={() => scrollTo('home')}
              className="flex shrink-0 items-baseline gap-1 text-[21px] font-extrabold tracking-[0.14em] text-white" data-paradigm-wordmark
              aria-label={storeName || 'Inferno'}
            >
              <span className="min-w-0 max-w-[220px] truncate">{storeName && storeName !== 'Inferno' ? storeName : 'INFERNO'}</span>
              <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: CRIMSON }} />
            </button>
            </span>
            <nav className="flex items-center gap-10 text-sm font-bold tracking-[0.12em] text-white/85">
              {(
                [
                  ['home', t.home],
                  ['story', t.story],
                  ['menu', t.menu],
                ] as const
              ).map(([key, label]) => (
                <button key={key} type="button" onClick={() => scrollTo(key)} className="transition-colors hover:text-white">
                  {label}
                </button>
              ))}
            </nav>
            <div className="flex shrink-0 items-center gap-2">
              <span data-inferno-lang-pill>
                <StoreLanguagePill dark value={lang} onChange={switchLang} />
              </span>
              <button
                type="button"
                onClick={() => { if (!isCover) setCartOpen(true); }}
                aria-label={t.yourCart}
                data-inferno-cart-button
                className="relative flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition-colors hover:border-white/40"
              >
                <ShoppingBag className="h-5 w-5" />
                {cartCount > 0 && (
                  <span
                    className="absolute -top-1 -end-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-extrabold text-white"
                    style={{ backgroundColor: specialTokens.accentStrong, color: specialTokens.accentInk }}
                  >
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div
            data-header-mobile=""
            className="grid h-[60px] w-full grid-cols-[auto_1fr_auto] items-center gap-2 overflow-hidden px-4"
          >
            <span className="flex min-w-0 items-center gap-2">
              <MerchantLogoMark size={28} background="#E63926" surfaceColor="#101014" />
            <button
              type="button"
              onClick={() => scrollTo('home')}
              data-header-brand="mobile" data-paradigm-wordmark
              className="flex max-w-[150px] min-w-0 items-baseline gap-1 overflow-hidden text-[17px] font-extrabold tracking-[0.1em] text-white"
              aria-label={storeName || 'Inferno'}
            >
              <span className="min-w-0 truncate">{storeName && storeName !== 'Inferno' ? storeName : 'INFERNO'}</span>
              <span aria-hidden="true" className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: CRIMSON }} />
            </button>
            </span>
            <span aria-hidden="true" className="min-w-0" />
            <div className="flex shrink-0 items-center gap-1.5">
              <span data-inferno-lang-pill>
                <StoreLanguagePill dark value={lang} onChange={switchLang} />
              </span>
              <button
                type="button"
                onClick={() => { if (!isCover) setCartOpen(true); }}
                aria-label={t.yourCart}
                data-inferno-cart-button
                data-header-cart="mobile"
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition-colors hover:border-white/40"
              >
                <ShoppingBag className="h-4 w-4" />
                {cartCount > 0 && (
                  <span
                    className="absolute -top-1 -end-1 flex h-4 min-w-4 items-center justify-center rounded-full px-0.5 text-[10px] font-extrabold text-white"
                    style={{ backgroundColor: specialTokens.accentStrong, color: specialTokens.accentInk }}
                  >
                    {cartCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => { if (!isCover) setMenuOpen(true); }}
                aria-label={lang === 'ar' ? 'القائمة' : 'Menu'}
                aria-haspopup="dialog"
                aria-expanded={menuOpen}
                data-header-menu="mobile"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition-colors hover:border-white/40"
              >
                <Menu className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Mobile nav drawer (≡): HOME / STORY / MENU live here, never
          inline in the 390px header row. */}
      {!desktop && menuOpen && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={lang === 'ar' ? 'قائمة المتجر' : 'Store menu'} data-inferno-menu-drawer>
          <button
            type="button"
            aria-label={lang === 'ar' ? 'إغلاق القائمة' : 'Close menu'}
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-black/60 backdrop-blur-[2px]"
          />
          <aside className="absolute inset-y-0 start-0 flex w-[300px] max-w-[85vw] flex-col gap-1 overflow-y-auto border-e border-white/10 bg-[#0A0A0A] p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="max-w-[140px] truncate text-[15px] font-extrabold tracking-[0.12em] text-white">INFERNO</span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {(
              [
                ['home', t.home],
                ['story', t.story],
                ['menu', t.menu],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  scrollTo(key);
                }}
                className="flex w-full items-center rounded-xl px-3 py-2.5 text-start text-sm font-extrabold tracking-[0.14em] text-white/85 transition-colors hover:bg-white/5 hover:text-white"
              >
                {label}
              </button>
            ))}
          </aside>
        </div>
      )}

      {/* ---------- Hero (blend) ----------
          The pizza photo runs full-width and dissolves into the
          #080808 ground through a radial vignette mask — no border,
          no rounded card, no hard rectangular edge anywhere. The
          cycling headline sits over the vignette's dark falloff. */}
      <section
        data-inferno-section="home"
        data-inferno-hero-blend
        className={`relative flex flex-col items-center justify-end overflow-hidden bg-[#080808] bg-cover bg-center px-4 text-center ${
          firstFoldOnly ? 'min-h-0 flex-1 pb-10' : desktop ? 'min-h-[92svh] pb-14' : 'min-h-[88svh] pb-12'
        }`}
      >
        <SmartStoreImage slot="hero-desktop"
          src={props.heroImage || props.brandHeroImage || (brandAdapted ? (products[0]?.imageUrl || HERO_IMG) : HERO_IMG)}
          alt={brandAdapted ? (props.brandHeadline || props.tagline || storeName || 'تشكيلة المتجر') : 'Inferno pepperoni pizza slice lifted with dripping melted cheese on a dark background'}
          data-inferno-hero-img
          data-inferno-hero-local-fallback={HERO_IMG_LOCAL_FALLBACK}
          onError={(e) => {
            const el = e.currentTarget;
            // Only the native remote hero falls back locally; a
            // merchant/adaptation replacement must never be
            // clobbered back to the pizza photo on error.
            if (
              el.src.includes('37417636') &&
              !el.src.endsWith(HERO_IMG_LOCAL_FALLBACK)
            ) {
              el.src = HERO_IMG_LOCAL_FALLBACK;
            }
          }}
          className={`absolute inset-0 h-full w-full object-cover ${brandAdapted ? 'object-[50%_28%]' : 'object-[50%_38%]'}`}
          style={{
            WebkitMaskImage:
              'radial-gradient(ellipse 82% 72% at 50% 40%, black 48%, transparent 78%)',
            maskImage:
              'radial-gradient(ellipse 82% 72% at 50% 40%, black 48%, transparent 78%)',
          }}
          // Hero eager only (Task B): store/preview LCP gets high
          // priority; cover cards stay lazy so the gallery never
          // competes with the page hero.
          loading={isCover && !brandAdapted ? 'lazy' : 'eager'}
          fetchPriority={isCover && !brandAdapted ? 'auto' : 'high'}
        />
        <div
          aria-hidden="true"
          className="inferno-glow pointer-events-none absolute left-1/2 top-1/3 h-[480px] w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[120px]"
          style={{ backgroundColor: withAlphaHex(palette.primary, 0.14) }}
        />
        {/* Bottom falloff so the headline always sits on near-black. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-[#080808] via-[#080808]/72 to-transparent"
        />
        <div
          className={`relative z-10 w-full max-w-[920px] px-2 ${desktop ? 'min-h-[232px]' : 'min-h-[168px]'}`}
        >
          {(brandAdapted ? [0] : [0, 1]).map((i) => (
            <AutoFitText
              // Only the active slide is the page h1; the inactive
              // crossfade layer is a plain div (no duplicate h1).
              as={slide === i ? 'h1' : 'div'}
              key={i}
              aria-hidden={slide !== i}
              maxLines={3}
              minPx={desktop ? 40 : 30}
              hardFloor
              className={`absolute inset-x-0 bottom-0 font-extrabold leading-[1.12] tracking-tight [text-shadow:0_2px_24px_rgba(0,0,0,0.9)] transition-all duration-700 ${
                desktop ? 'text-[64px]' : 'text-[40px]'
              } ${
                slide === i
                  ? 'translate-y-0 opacity-100'
                  : 'pointer-events-none translate-y-4 opacity-0'
              }`}
            >
              {headline(i)}
            </AutoFitText>
          ))}
        </div>
        <p data-hero-subtitle className={`relative z-10 mt-4 max-w-[640px] font-semibold leading-relaxed text-white/85 [text-shadow:0_2px_18px_rgba(0,0,0,0.9)] ${desktop ? 'text-[17px]' : 'line-clamp-2 text-[15px]'}`}>
          {props.heroSubheadline || props.brandSubtitle || props.tagline || t.heroSub}
        </p>
        {!brandAdapted ? (
        <div className="relative z-10 mt-4 flex items-center gap-2" role="tablist" aria-label="Hero slides">
          {(brandAdapted ? [0] : [0, 1]).map((i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={slide === i}
              aria-label={`Slide ${i + 1}`}
              onClick={() => { if (!isCover) setSlide(i); }}
              className="h-2 rounded-full transition-all duration-300"
              style={{
                width: slide === i ? 26 : 8,
                backgroundColor: slide === i ? CRIMSON : 'rgba(255,255,255,0.3)',
              }}
            />
          ))}
        </div>
        ) : null}
        <button
          type="button"
          data-hero-cta
          onClick={() => scrollTo('menu')}
          className={`group relative z-10 mt-6 inline-flex items-center gap-2 rounded-full px-8 text-sm font-extrabold tracking-[0.14em] transition-transform hover:scale-[1.03] ${desktop ? 'h-[52px]' : 'h-[46px]'}`}
          style={{ backgroundColor: specialTokens.accentStrong, color: specialTokens.accentInk }}
        >
          {props.heroCtaText || (brandAdapted ? 'تسوّق التشكيلة' : t.explore)}
          <ChevronDown className="inferno-cue h-5 w-5" />
        </button>
      </section>

      {!firstFoldOnly && (<>
      {/* ---------- Heritage ---------- */}
      <section
        data-inferno-section="story"
        className="relative overflow-hidden bg-[#0A0A0A] px-4 py-20"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -start-24 top-16 h-72 w-72 rounded-full blur-[110px]"
          style={{ backgroundColor: withAlphaHex(palette.secondary, 0.13) }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-24 bottom-10 h-72 w-72 rounded-full blur-[110px]"
          style={{ backgroundColor: withAlphaHex(palette.primary, 0.13) }}
        />
        <div
          className={`relative mx-auto grid w-full max-w-[1380px] items-center gap-12 ${
            desktop ? 'grid-cols-2 px-4' : 'grid-cols-1'
          }`}
        >
          <div>
            <p
              className="text-[12px] font-extrabold uppercase tracking-[0.3em]"
              style={{ color: BASIL_TEXT }}
            >
              {brandAdapted ? 'حكاية المتجر' : t.heritageEyebrow}
            </p>
            <h2
              className={`mt-4 font-extrabold leading-[1.12] tracking-tight ${
                desktop ? 'text-[42px]' : 'text-[28px]'
              }`}
            >
              {brandAdapted ? (props.brandHeadline || props.tagline || 'تشكيلة مختارة') : t.heritageTitleA}{' '}
              <span
                className="font-medium italic text-[#9CA3AF]"
                style={{ fontFamily: FONT_SERIF }}
              >
                {brandAdapted ? 'بعناية' : t.heritageTitleFire}
              </span>
              <br />
              {brandAdapted ? 'وتفاصيل' : t.heritageTitleB}{' '}
              <span
                className="font-medium italic"
                style={{ fontFamily: FONT_SERIF, color: specialTokens.accentText }}
              >
                {brandAdapted ? 'تتشاف.' : t.heritageTitleHand}
              </span>
            </h2>
            {(brandAdapted
              ? [
                  props.brandSubtitle || props.tagline || 'تشكيلة مختارة بعناية لتناسب ذوقك، بجودة واضحة وأسعار معلنة من غير مفاجآت.',
                  'كل قطعة في التشكيلة معمولة عشان توصلك بسهولة: اختار، اطلب، وادفع عند الاستلام.',
                ]
              : t.heritage
            ).map((para, i) => (
              <p
                key={i}
                className="mt-5 max-w-[540px] text-[15px] leading-relaxed"
                style={{ color: MUTED }}
              >
                {para}
              </p>
            ))}
          </div>
          <div className={`relative ${desktop ? 'h-[520px]' : 'h-[400px]'}`}>
            <SmartStoreImage decoding="async"
              src={brandAdapted ? (products[1]?.imageUrl || props.brandHeroImage || OVEN_IMG) : OVEN_IMG}
              alt={brandAdapted ? 'تشكيلة المتجر' : 'Brick oven fire'}
              className="absolute start-0 top-0 h-[72%] w-[74%] rounded-3xl border border-white/[0.07] object-cover"
              loading="lazy"
            />
            <SmartStoreImage decoding="async"
              src={brandAdapted ? (products[2]?.imageUrl || products[0]?.imageUrl || SLICE_IMG) : SLICE_IMG}
              alt={brandAdapted ? 'منتجات مختارة' : 'Sliced Inferno pizza'}
              className="absolute bottom-0 end-0 h-[64%] w-[66%] rounded-3xl border border-white/10 object-cover shadow-[0_30px_60px_-20px_rgba(0,0,0,0.9)]"
              loading="lazy"
            />
            <span data-decorative-over-image aria-hidden="true"
              className="absolute bottom-6 start-2 flex items-center gap-1.5 rounded-full border border-white/10 bg-black/70 px-3 py-1.5 text-[11px] font-extrabold tracking-wide text-white backdrop-blur"
            >
              <Flame className="h-3.5 w-3.5" style={{ color: specialTokens.accentText }} />
              {brandAdapted ? 'تشكيلة مختارة' : '450°C · 72H'}
            </span>
          </div>
        </div>
      </section>

      {/* ---------- Menu ---------- */}
      <section data-inferno-section="menu" className="bg-[#080808] px-4 py-20">
        <div className="mx-auto w-full max-w-[1380px]">
          <div className="text-center">
            <h2 className={`font-extrabold tracking-tight ${desktop ? 'text-[44px]' : 'text-[32px]'}`}>
              {brandAdapted ? 'التشكيلة' : t.menuTitle}
            </h2>
            <p className="mt-2 text-sm" style={{ color: MUTED }}>
              {brandAdapted ? (props.brandSubtitle || 'اختيارات جاهزة للطلب والدفع عند الاستلام.') : t.menuSub}
            </p>
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2 px-2">
            {menu.tabs.map((key) => {
              const label =
                key === 'ALL'
                  ? t.all
                  : key === 'SIGNATURE'
                    ? t.signature
                    : key === 'CLASSIC'
                      ? t.classic
                      : key;
              return (
              <button
                key={key}
                type="button"
                aria-pressed={menu.active === key}
                data-inferno-filter={key}
                onClick={() => setFilter(key)}
                className={`rounded-full px-5 py-2 text-[12px] font-extrabold tracking-[0.14em] transition-colors ${
                  menu.active === key
                    ? ''
                    : 'border border-white/15 text-white/65 hover:border-white/40 hover:text-white'
                }`}
                style={menu.active === key ? { backgroundColor: basilTokens.accentStrong, color: basilTokens.accentInk } : undefined}
              >
                {label}
              </button>
              );
            })}
          </div>
          <div
            className={`mt-10 grid ${desktop ? 'grid-cols-4 gap-5 px-4' : 'grid-cols-2 gap-3'}`}
            data-inferno-menu-grid
          >
            {visible.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => openCustomizer(p)}
                aria-label={`${t.addToCart}: ${productName(p)}`}
                data-inferno-card={p.id}
                className="group overflow-hidden rounded-2xl border border-white/[0.07] bg-[#121214] text-start transition-colors hover:border-white/20"
              >
                <span className="relative block aspect-[4/3] overflow-hidden">
                  <SmartStoreImage decoding="async"
                    src={p.imageUrl}
                    alt={productName(p)}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    loading="lazy"
                  />
                  <span className="absolute bottom-2.5 end-2.5 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-[11px] font-extrabold text-white backdrop-blur-md">
                    {t.from} {p.price} {t.egp}
                  </span>
                </span>
                <span className="block p-3.5">
                  <span className={`block font-extrabold leading-snug text-white ${desktop ? 'text-[15px]' : 'text-[13px]'}`}>
                    {productName(p)}
                  </span>
                  <span
                    className="mt-1 line-clamp-2 block text-[12px] leading-relaxed"
                    style={{ color: MUTED }}
                  >
                    {productDesc(p)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Footer ---------- */}
      <footer className="border-t border-white/[0.07] bg-[#070708] px-4 pb-8 pt-16">
        <div
          className={`mx-auto grid w-full max-w-[1380px] gap-10 ${
            desktop ? 'grid-cols-3 px-4' : 'grid-cols-1'
          }`}
        >
          <div>
            <p className="flex items-baseline gap-1 text-lg font-extrabold tracking-[0.18em]">
              {brandAdapted && storeName && storeName !== 'Inferno' ? storeName : 'INFERNO'}
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: CRIMSON }}
              />
            </p>
            <p className="mt-3 max-w-[280px] text-[13px] leading-relaxed" style={{ color: MUTED }}>
              {brandAdapted ? (props.brandSubtitle || props.tagline || 'تشكيلة مختارة بعناية، توصيل سريع ودفع عند الاستلام.') : t.brandLine}
            </p>
            <div className="mt-5 flex items-center gap-2">
              {[
                [InstagramIcon, 'Instagram'],
                [FacebookIcon, 'Facebook'],
                [TikTokIcon, 'TikTok'],
              ].map(([Icon, label]) => {
                const I = Icon as typeof InstagramIcon;
                return (
                  <span
                    key={label as string}
                    role="img"
                    aria-label={label as string}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white/80"
                  >
                    <I className="h-4 w-4" />
                  </span>
                );
              })}
            </div>
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-[0.22em] text-white">
              <MapPin className="h-4 w-4" style={{ color: specialTokens.accentText }} />
              {t.location}
            </p>
            <p className="mt-3 text-[13px]" style={{ color: MUTED }}>
              {t.locationLine}
            </p>
            <a
              href={MAPS_URL}
              target="_blank"
              rel="noreferrer"
              className="group relative mt-4 block overflow-hidden rounded-2xl border border-white/[0.07]"
            >
              <SmartStoreImage decoding="async"
                src={MAP_IMG}
                alt={t.locationLine}
                className="aspect-[16/10] w-full object-cover opacity-100"
                loading="lazy"
              />
              <span className="absolute bottom-2.5 start-2.5 flex items-center gap-1 rounded-full bg-black/65 px-3 py-1.5 text-[11px] font-extrabold text-white backdrop-blur">
                <MapPin className="h-3.5 w-3.5" style={{ color: BASIL_TEXT }} />
                {t.maps}
              </span>
            </a>
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-[0.22em] text-white">
              <Clock className="h-4 w-4" style={{ color: BASIL_TEXT }} />
              {t.hours}
            </p>
            <ul className="mt-4 space-y-2.5 text-[13px]">
              {t.hoursRows.map(([day, hours]) => (
                <li key={day} className="flex items-center justify-between gap-3">
                  <span style={{ color: MUTED }}>{day}</span>
                  <span className="font-bold text-white">{hours}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mx-auto mt-12 flex w-full max-w-[1380px] flex-wrap items-center justify-between gap-3 overflow-visible border-t border-white/[0.07] pt-7">
          <p className="text-[12px]" style={{ color: MUTED }}>
            {brandAdapted ? `© 2026 ${storeName || 'المتجر'}. جميع الحقوق محفوظة.` : t.rights}
          </p>
          <span className="ms-auto inline-flex shrink-0"><SketchBadge themeMode="dark" storeSlug="inferno" /></span>
        </div>
      </footer>

      {/* ---------- Customizer modal ---------- */}
      {active && (
        <div
          className={`fixed inset-0 z-50 flex justify-center bg-black/70 backdrop-blur-sm ${desktop ? 'items-center p-4' : 'items-end p-0'}`}
          role="dialog"
          aria-modal="true"
          aria-label={productName(active)}
          onClick={() => setActive(null)}
        >
          <div
            data-inferno-customizer
            className={`max-h-[92dvh] w-full max-w-[520px] overflow-y-auto border border-white/10 bg-[#121214] ${desktop ? 'rounded-3xl' : 'rounded-t-3xl'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/10] overflow-hidden">
              <SmartStoreImage
                src={active.imageUrl}
                alt={productName(active)}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setActive(null)}
                aria-label={t.close}
                className="absolute end-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur"
              >
                <X className="h-5 w-5" />
              </button>
              <span className="absolute bottom-3 end-3 rounded-full border border-white/15 bg-black/55 px-3 py-1 text-[12px] font-extrabold text-white backdrop-blur-md">
                {t.from} {active.price} {t.egp}
              </span>
            </div>
            <div className="p-5">
              <h3 className="text-xl font-extrabold text-white">{productName(active)}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: MUTED }}>
                {productDesc(active)}
              </p>

              {isPizza(active) && (
                <>
                  <div className="mt-5 grid grid-cols-2 gap-2">
                    {(
                      [
                        ['Regular', t.regular, active.price],
                        [
                          'Large',
                          t.large,
                          active.price + INFERNO_CONFIG.largeUpcharge,
                        ],
                      ] as const
                    ).map(([key, label, price]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={size === key}
                        data-inferno-size={key}
                        onClick={() => setSize(key)}
                        className={`rounded-2xl border px-4 py-3 text-start transition-colors ${
                          size === key
                            ? 'border-transparent'
                            : 'border-white/15 text-white/75 hover:border-white/40'
                        }`}
                        style={size === key ? { backgroundColor: basilTokens.accentStrong, color: basilTokens.accentInk } : undefined}
                      >
                        <span className="block text-sm font-extrabold">
                          {label}
                          {key === 'Large' && (
                            <span className="opacity-80">
                              {' '}
                              +{INFERNO_CONFIG.largeUpcharge}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-[12px] font-bold opacity-80">
                          {price} {t.egp}
                        </span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    aria-pressed={stuffed}
                    data-inferno-stuffed
                    onClick={() => setStuffed((s) => !s)}
                    className={`mt-2 flex w-full items-center justify-between rounded-2xl border px-4 py-3 transition-colors ${
                      stuffed
                        ? 'border-transparent text-white'
                        : 'border-white/15 text-white/75 hover:border-white/40'
                    }`}
                    style={
                      stuffed
                        ? {
                            backgroundColor: specialTokens.accentStrong,
                            color: specialTokens.accentInk,
                          }
                        : undefined
                    }
                  >
                    <span className="flex items-center gap-2 text-sm font-extrabold">
                      {stuffed && <Check className="h-4 w-4" />}
                      {t.stuffed}
                    </span>
                    <span className="text-[12px] font-bold opacity-85">
                      +{INFERNO_CONFIG.stuffedCrustUpcharge} {t.egp}
                    </span>
                  </button>
                </>
              )}

              <div className="mt-5 flex items-center justify-between">
                <span className="text-[12px] font-extrabold uppercase tracking-[0.18em] text-white/60">
                  {t.qty}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="-"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-6 text-center font-extrabold text-white">{qty}</span>
                  <button
                    type="button"
                    aria-label="+"
                    onClick={() => setQty((q) => Math.min(20, q + 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={addActiveToCart}
                data-inferno-add
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-sm font-extrabold text-white transition-transform active:scale-[0.98]"
                style={{
                  backgroundColor: justAdded ? basilTokens.accentStrong : specialTokens.accentStrong,
                  color: justAdded ? basilTokens.accentInk : specialTokens.accentInk,
                }}
              >
                {justAdded ? (
                  t.added
                ) : (
                  <>
                    {t.addToCart} · {money(unitPrice * qty)}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- Cart drawer + checkout ---------- */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={t.yourCart}
          onClick={() => setCartOpen(false)}
        >
          <aside
            data-inferno-cart-drawer
            className="absolute end-0 top-0 flex h-full w-full max-w-[430px] flex-col border-s border-white/10 bg-[#0A0A0A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
              <h3 className="flex items-center gap-2 text-base font-extrabold text-white">
                <ShoppingBag className="h-5 w-5" style={{ color: specialTokens.accentText }} />
                {t.yourCart}
                {cartCount > 0 && <span style={{ color: MUTED }}>({cartCount})</span>}
              </h3>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label={t.close}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {doneId ? (
                <div className="py-10 text-center">
                  <span
                    className="mx-auto flex h-14 w-14 items-center justify-center rounded-full"
                    style={{ backgroundColor: BASIL_SOFT }}
                  >
                    <Check className="h-7 w-7" style={{ color: BASIL_TEXT }} />
                  </span>
                  <p className="mt-4 font-extrabold text-white">{t.orderDone}</p>
                  <p className="mt-1 text-sm" style={{ color: MUTED }}>
                    {t.orderNo} {doneId}
                  </p>
                  <p className="mt-1 text-sm" style={{ color: MUTED }}>
                    {t.orderNote}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDoneId(null);
                      setCartOpen(false);
                    }}
                    className="mt-6 rounded-full px-6 py-3 text-sm font-extrabold text-white"
                    style={{ backgroundColor: specialTokens.accentStrong, color: specialTokens.accentInk }}
                  >
                    {t.continueShopping}
                  </button>
                </div>
              ) : cart.length === 0 ? (
                <div className="py-14 text-center">
                  <Flame className="mx-auto h-9 w-9" style={{ color: specialTokens.accentText }} />
                  <p className="mt-3 text-sm font-bold" style={{ color: MUTED }}>
                    {t.cartEmpty}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(false);
                      scrollTo('menu');
                    }}
                    className="mt-5 min-h-11 rounded-full px-6 py-3 text-sm font-extrabold"
                    style={{ backgroundColor: basilTokens.accentStrong, color: basilTokens.accentInk }}
                  >
                    {t.browse}
                  </button>
                </div>
              ) : (
                <>
                  <ul className="space-y-3">
                    {cart.map((item, index) => (
                      <li
                        key={`${item.id}-${item.selectedSize ?? ''}-${item.selectedColor ?? ''}-${index}`}
                        className="flex gap-3 rounded-2xl border border-white/[0.07] bg-[#121214] p-3"
                      >
                        <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async"
                          src={item.imageUrl}
                          alt={productName(item)}
                          className="h-16 w-16 shrink-0 rounded-xl object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-extrabold text-white">
                            {productName(item)}
                          </p>
                          <p className="mt-0.5 text-[12px]" style={{ color: MUTED }}>
                            {[item.selectedSize, item.selectedColor]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <div className="mt-2 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                aria-label="-"
                                onClick={() => onUpdateQty(index, -1)}
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 text-white"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-5 text-center text-sm font-extrabold text-white">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label="+"
                                onClick={() => onUpdateQty(index, 1)}
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 text-white"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <span className="text-sm font-extrabold text-white">
                              {money(item.price * item.quantity)}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={t.remove}
                          onClick={() => onRemoveFromCart(index)}
                          className="self-start text-white/65 transition-colors hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>

                  <dl className="mt-5 space-y-1.5 border-t border-white/[0.07] pt-4 text-sm">
                    <div className="flex justify-between">
                      <dt style={{ color: MUTED }}>{t.subtotal}</dt>
                      <dd className="font-bold text-white">{money(cartSubtotal)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt style={{ color: MUTED }}>{t.shipping}</dt>
                      <dd className="font-bold text-white">
                        {localShippingFee === 0 ? t.free : money(localShippingFee)}
                      </dd>
                    </div>
                    <div className="flex justify-between text-base">
                      <dt className="font-extrabold text-white">{t.total}</dt>
                      <dd className="font-extrabold" style={{ color: BASIL_TEXT }}>
                        {money(localGrandTotal)}
                      </dd>
                    </div>
                  </dl>

                  <form onSubmit={submitOrder} noValidate className="mt-6 space-y-3">
                    <p className="text-[12px] font-extrabold uppercase tracking-[0.18em] text-white/70">
                      {t.checkout}
                    </p>
                    <label className="sr-only" {...checkoutA11y.labelProps('name')}>{t.fullName}</label>
                    <input
                      required
                      value={fields.name} {...checkoutA11y.fieldProps('name', undefined, { lang })}
                      onChange={(e) => setFields({ ...fields, name: e.target.value })}
                      placeholder={t.fullName}
                      aria-label={t.fullName}
                      className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-base text-white outline-none placeholder:text-white/65 focus:border-white/40"
                    />
                    {checkoutA11y.errorEl('name')}
                    <label className="sr-only" {...checkoutA11y.labelProps('phone')}>{t.phone}</label>
                    <input
                      required
                      type="tel"
                      dir="ltr"
                      value={fields.phone} {...checkoutA11y.fieldProps('phone', undefined, { lang })}
                      onChange={(e) => setFields({ ...fields, phone: e.target.value })}
                      placeholder="01xxxxxxxxx"
                      aria-label={t.phone}
                      className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-base text-white outline-none placeholder:text-white/65 focus:border-white/40"
                    />
                    {checkoutA11y.errorEl('phone')}
                    <label className="sr-only" {...checkoutA11y.labelProps('governorate')}>{t.governorate}</label>
                    <SketchSelect
                      id={checkoutA11y.fieldId('governorate')}
                      dataAttributes={{ 'data-checkout-field': 'governorate' }}
                      value={fields.governorate}
                      onChange={(governorate) => setFields({ ...fields, governorate })}
                      options={GOVERNORATES.map((g) => ({
                        value: g.value,
                        label: lang === 'ar' ? g.value : g.en,
                      }))}
                      aria-label={t.governorate}
                      theme="dark"
                      dir={dir}
                      accentColor={specialTokens.accentText}
                      searchPlaceholder={lang === 'ar' ? 'ابحث عن محافظتك…' : 'Search governorate…'}
                      emptyLabel={lang === 'ar' ? 'لا توجد نتائج مطابقة' : 'No matching governorate'}
                      className="rounded-xl border border-white/15 px-4 py-3 text-sm focus:border-white/40"
                      triggerStyle={{ backgroundColor: '#121214', color: '#FFFFFF' }}
                    />
                    <label className="sr-only" {...checkoutA11y.labelProps('address')}>{t.address}</label>
                    <input
                      required
                      value={fields.address} {...checkoutA11y.fieldProps('address', undefined, { lang })}
                      onChange={(e) => setFields({ ...fields, address: e.target.value })}
                      placeholder={t.address}
                      aria-label={t.address}
                      className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-base text-white outline-none placeholder:text-white/65 focus:border-white/40"
                    />
                    {checkoutA11y.errorEl('address')}
                    {error && (
                      <p className="text-[13px] font-bold" style={{ color: specialTokens.accentText }}>
                        {error}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={submitting || !codTurnstileReady}
                      data-inferno-confirm
                      className="w-full rounded-full py-3.5 text-sm font-extrabold text-white transition-transform active:scale-[0.98] disabled:opacity-50"
                      style={{ backgroundColor: specialTokens.accentStrong, color: specialTokens.accentInk }}
                    >
                      {submitting
                        ? t.placing
                        : `${t.confirmOrder} · ${money(localGrandTotal)}`}
                    </button>
                  </form>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
          </>)}
    </div>
  );
};
