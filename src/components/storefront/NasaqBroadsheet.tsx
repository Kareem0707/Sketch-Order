// NasaqBroadsheet — نَسَق // NASAQ (editorial broadsheet newspaper store,
// men's winter fashion).
//
// A newspaper you can shop: masthead + issue line, a cover-story hero
// (the camel wool coat), the Complete-Look bundle, and the issue's
// columns (every product) with section filters. Checkout is a drawer
// with COD or prepaid (InstaPay / Vodafone Cash −5% via prepaidPrice()).
//
// BUNDLE MATH (verified anchors — read before touching):
//   Complete look = coat 2,890 + merino sweater 1,290 + cashmere scarf
//   680 = 4,860 list → −15% = 4,131, save 729. The spec sheet said
//   4,130 for the bundle — that is off by 1 EGP (4,860 × 0.85 = 4,131
//   exactly); exact math is used here, NOT the spec's 4,130. The full
//   5-item set (7,560) at −15% would be 6,426, so the bundle is the
//   3-piece look above, not the whole set.
//   Prepaid coat: prepaidPrice(2,890, 5) = 2,745, save 145.
//   Prepaid bundle: prepaidPrice(4,131, 5) = 3,924, save 207 (936 vs
//   list). Bundle order lines are split proportionally with splitTotal()
//   so the lines sum EXACTLY to the charged total (COD: 2,457 + 1,096 +
//   578 = 4,131; prepaid: 2,333 + 1,042 + 549 = 3,924).
//
// PAYMENT (hard rule — read before touching): NEVER use a per-brand
// handle. Numbers come from useStoreContactNumbers(): the
// merchant's own in a live store, synthetic 01000000000 display +
// WhatsApp intercept in demo (Stage 2 M2). The tenant order always records
// paymentMethod 'cash_on_delivery' (the parent handles it); the prepaid
// choice + savings are recorded in the order's discountNote, and the
// receipt is sent via WhatsApp after confirmation.
//
// PHOTOS: only product.imageUrl from props.products — no external URLs.

import React, { useMemo, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  BadgeCheck,
  Check,
  ChevronDown,
  Copy,
  MessageCircle,
  Minus,
  Newspaper,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import { formatDateArLatin } from '../../utils/format-numbers';
import {
  NASAQ_CONFIG,
  nasaqBundleTotal,
  prepaidPrice,
  type BundleResult,
} from '../templateFeatures';
import type {
  CodFields,
  CodLineInput,
  CodOrder,
  CodSubmitResult,
} from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y } from './checkoutFieldA11y';
import { CountUp } from './CountUp';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface NasaqBroadsheetProps {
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
}

const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];


/** Per-product editorial copy: fabric + fit note (explicit products only). */
const PRODUCT_META: Record<string, { fabric: string; note: string }> = {
  'nasa-1': {
    fabric: 'صوف 80% • كشمير 20% • بطانة قطن',
    note: 'قصة الغلاف: معطف طويل حتى الركبة، ياقة عريضة وأزرار مخفية — يتلبس فوق بدلة أو سويتر بنفس الأناقة.',
  },
  'nasa-2': {
    fabric: 'جلد طبيعي كامل الحبة • بطانة قماش',
    note: 'ماسنجر عتيق بإبزيمين نحاسيين وحزام كتف مبطن — جيب لابتوب 15 بوصة وجيبان أماميان.',
  },
  'nasa-3': {
    fabric: 'ميرينو 100% • غرزة ناعمة',
    note: 'سويتر بياقة شال بأزرار خشبية — دافئ بدون ثقل، ولا يسبب حكة على البشرة.',
  },
  'nasa-4': {
    fabric: 'كشمير 100% • حياكة مضلعة',
    note: 'سكارف دائري محبوك يدفئ الرقبة والصدر — يتلبس مزدوجاً أو مفروداً على الكتفين.',
  },
  'nasa-5': {
    fabric: 'جلد بقري طبيعي • إبزيم معدني',
    note: 'حزام كلاسيكي بعرض 3.5 سم — يليق على البنطلون القماش والجينز على حد سواء.',
  },
  'nasa-6': {
    fabric: 'جلد طبيعي • نعل مطاطي مضاد للانزلاق',
    note: 'بوت برباط بارتفاع الكاحل — نعل مريح للمشي الطويل، ويزداد جمالاً مع الاستخدام.',
  },
  'nasa-7': {
    fabric: 'جلد طبيعي • بطانة قطن مبطنة',
    note: 'جاكيت بايكر بسحاب مائل وجيوب بسحاب — قصّة ضيقة على الجسم، خذ مقاساً أكبر لو تحب طبقات تحته.',
  },
  'nasa-8': {
    fabric: 'نايلون مقاوم للماء • حشو بوليستر',
    note: 'جاكيت مبطن كابوتينيه خفيف ودافئ — يتلبس فوق هودي في أبرد أيام الشتاء.',
  },
  'nasa-9': {
    fabric: 'صوف أكريليك • حياكة مضلعة',
    note: 'بينيه مضلع يغطي الأذن كاملة — لون برتقالي محروق يكسر رتابة ألوان الشتاء.',
  },
};

/**
 * Split a charged total across list-price weights so the lines sum
 * EXACTLY to the total: floor each share, then hand the leftover
 * 1-EGP coins to the largest fractional remainders (ties: first item).
 */
function splitTotal(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map((r) => Math.floor(r));
  let remainder = total - out.reduce((s, v) => s + v, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; k < remainder && k < order.length; k++) out[order[k].i] += 1;
  return out;
}

type DrawerKind = 'coat' | 'bundle' | 'cart';

export const NasaqBroadsheet: React.FC<NasaqBroadsheetProps> = (props) => {
  const { st } = useStoreLanguage();
  const { instapayNumber: INSTAPAY_NUMBER, vodafoneCashNumber: VODAFONE_CASH_NUMBER, whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const {
    products,
    accent,
    onAccText,
    formatPrice,
    layout,
    cart,
    onAddToCart,
    onUpdateQty,
    onRemoveFromCart,
    shippingFee,
    freeShipThreshold,
    onCodSubmit,
    storeName,
    onBackToHome,
  } = props;
  const isMobile = layout === 'mobile';

  // --- state (all hooks at the top) ---
  const [activeSection, setActiveSection] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [drawerKind, setDrawerKind] = useState<DrawerKind | null>(null);
  const [payment, setPayment] = useState<'cod' | 'prepaid'>('cod');
  const [prepaidMethod, setPrepaidMethod] = useState<'instapay' | 'vodafone'>('instapay');
  const [copied, setCopied] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(GOVERNORATES[0]);
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // --- product lookups (fall back to products[0] when an id is missing) ---
  const byId = useMemo(() => {
    const map = new Map<string, CustomProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);
  const findProduct = useMemo(
    () => (id: string) => byId.get(id) ?? products[0],
    [byId, products],
  );

  const cover = useMemo(
    () => findProduct(NASAQ_CONFIG.coverProductId),
    [findProduct],
  );
  const bundleProducts = useMemo(
    () => NASAQ_CONFIG.bundleProductIds.map(findProduct),
    [findProduct],
  );
  const bundleListTotal = useMemo(
    () => bundleProducts.reduce((s, p) => s + p.price, 0),
    [bundleProducts],
  );
  const bundle = useMemo(
    () => nasaqBundleTotal(bundleListTotal),
    [bundleListTotal],
  );
  const bundlePrepaidTotal = useMemo(
    () => prepaidPrice(bundle.total, NASAQ_CONFIG.prepaidDiscountPct),
    [bundle],
  );
  const coverPrepaid = useMemo(
    () => prepaidPrice(cover.price, NASAQ_CONFIG.prepaidDiscountPct),
    [cover],
  );

  // Section tabs from actual resolved products (preferred native
  // section order); stale section fails safe to all (Task A).
  const { tabs: sectionTabs, active: activeSectionTab } = useMemo(
    () =>
      deriveActiveCategories(products, {
        allLabel: 'all',
        selected: activeSection,
        preferredOrder: NASAQ_CONFIG.sections.map((section) => section.id),
      }),
    [products, activeSection],
  );
  const filteredProducts = useMemo(
    () => filterByActiveCategory(products, activeSectionTab, 'all'),
    [products, activeSectionTab],
  );

  const todayAr = useMemo(
    () =>
      formatDateArLatin(new Date(), {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    [],
  );

  // --- drawer order: lines + totals for the open kind + payment choice ---
  const prepaid = payment === 'prepaid';
  const drawerOrder = useMemo((): {
    title: string;
    lines: CodLineInput[];
    baseTotal: number;
    codTotal: number;
    prepaidTotal: number;
    listTotal: number;
    discountLabel: string | null;
    prepaidSave: number;
  } | null => {
    if (!drawerKind) return null;
    if (drawerKind === 'coat') {
      const total = prepaid ? coverPrepaid : cover.price;
      return {
        title: `معطف الغلاف — ${cover.name}`,
        lines: [{ product: cover, size: '', color: '', qty: 1, unitPrice: total }],
        baseTotal: total,
        codTotal: cover.price,
        prepaidTotal: coverPrepaid,
        listTotal: cover.price,
        discountLabel: null,
        prepaidSave: prepaid ? cover.price - total : 0,
      };
    }
    if (drawerKind === 'bundle') {
      const total = prepaid ? bundlePrepaidTotal : bundle.total;
      const split = splitTotal(
        total,
        bundleProducts.map((p) => p.price),
      );
      return {
        title: 'الإطلالة الكاملة — المعطف + السويتر + السكارف',
        lines: bundleProducts.map((p, i) => ({
          product: p,
          size: '',
          color: '',
          qty: 1,
          unitPrice: split[i],
        })),
        baseTotal: total,
        codTotal: bundle.total,
        prepaidTotal: bundlePrepaidTotal,
        listTotal: bundleListTotal,
        discountLabel: `خصم الإطلالة 15% (−${bundle.save} ج.م)`,
        prepaidSave: prepaid ? bundle.total - total : 0,
      };
    }
    // cart
    const lines: CodLineInput[] = cart.map((c) => ({
      product: c,
      size: c.selectedSize ?? '',
      color: c.selectedColor ?? '',
      qty: c.quantity,
      unitPrice: c.price,
    }));
    const listTotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
    if (prepaid) {
      const total = prepaidPrice(listTotal, NASAQ_CONFIG.prepaidDiscountPct);
      const split = splitTotal(
        total,
        lines.map((l) => l.unitPrice * l.qty),
      );
      // Split each cart line into at most two lines (ceil units first,
      // floor units after) so the recorded lines sum EXACTLY to the
      // prepaid total — same trick as CodQuickOrder for Kicks.
      const splitLines: CodLineInput[] = [];
      lines.forEach((l, i) => {
        const lineTotal = split[i];
        const unitFloor = Math.floor(lineTotal / l.qty);
        const remainder = lineTotal - unitFloor * l.qty;
        if (remainder === 0) {
          splitLines.push({ ...l, unitPrice: unitFloor });
        } else {
          splitLines.push({ ...l, qty: remainder, unitPrice: unitFloor + 1 });
          if (l.qty - remainder > 0) {
            splitLines.push({ ...l, qty: l.qty - remainder, unitPrice: unitFloor });
          }
        }
      });
      return {
        title: `سلة التسوق — ${cart.length} ${cart.length === 1 ? 'قطعة' : 'قطع'}`,
        lines: splitLines,
        baseTotal: total,
        codTotal: listTotal,
        prepaidTotal: total,
        listTotal,
        discountLabel: null,
        prepaidSave: listTotal - total,
      };
    }
    return {
      title: `سلة التسوق — ${cart.length} ${cart.length === 1 ? 'قطعة' : 'قطع'}`,
      lines,
      baseTotal: listTotal,
      codTotal: listTotal,
      prepaidTotal: prepaidPrice(listTotal, NASAQ_CONFIG.prepaidDiscountPct),
      listTotal,
      discountLabel: null,
      prepaidSave: 0,
    };
  }, [drawerKind, prepaid, cover, coverPrepaid, bundle, bundlePrepaidTotal, bundleProducts, bundleListTotal, cart]);

  const threshold = freeShipThreshold ?? NASAQ_CONFIG.freeShipThreshold;
  const codShipping = useMemo(() => {
    if (!drawerOrder) return 0;
    return drawerOrder.codTotal >= threshold ? 0 : shippingFee;
  }, [drawerOrder, threshold, shippingFee]);
  const prepaidShipping = useMemo(() => {
    if (!drawerOrder) return 0;
    return drawerOrder.prepaidTotal >= threshold ? 0 : shippingFee;
  }, [drawerOrder, threshold, shippingFee]);
  const drawerShipping = prepaid ? prepaidShipping : codShipping;
  const drawerPayable = (drawerOrder?.baseTotal ?? 0) + drawerShipping;
  const drawerSave = drawerOrder ? drawerOrder.listTotal - drawerOrder.baseTotal : 0;

  const discountNote = useMemo(() => {
    if (!drawerOrder) return undefined;
    const parts: string[] = [];
    if (drawerOrder.discountLabel) parts.push(drawerOrder.discountLabel);
    if (prepaid) {
      const methodLabel = prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
      parts.push(
        `دفع مسبق ${methodLabel} (-5%): وفّر ${drawerOrder.prepaidSave} ج.م — الإيصال واتساب`,
      );
    }
    return parts.length > 0 ? parts.join(' + ') : undefined;
  }, [drawerOrder, prepaid, prepaidMethod]);

  const prepaidNumber = prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;

  // --- handlers ---
  const copyNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopied(num);
      window.setTimeout(() => setCopied((c) => (c === num ? null : c)), 2000);
    } catch {
      setCopied(null);
    }
  };

  const openDrawer = (kind: DrawerKind) => {
    setDrawerKind(kind);
    setDoneId(null);
    setError(null);
  };
  const closeDrawer = () => {
    setDrawerKind(null);
    setDoneId(null);
    setError(null);
  };

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !drawerOrder || drawerOrder.lines.length === 0) return;
    const digits = phone.replace(/\D/g, '');
    if (!checkoutA11y.validate({ name, phone, address })) return;
    if (!name.trim() || digits.length < 10 || !address.trim()) {
      setError('أكمل الاسم ورقم موبايل صحيح (10 أرقام على الأقل) والعنوان بالتفصيل');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await onCodSubmit(
        { name: name.trim(), phone: phone.trim(), governorate, address: address.trim() },
        { lines: drawerOrder.lines, total: drawerPayable, discountNote },
      );
      if (res.ok && res.orderId) {
        setDoneId(res.orderId);
      } else {
        setError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
      }
    } catch {
      setError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  const cartIndexOf = (id: string) => cart.findIndex((c) => c.id === id);
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  if (products.length === 0) return null;

  const coverMeta = PRODUCT_META[cover.id];

  return (
    <div
      dir="rtl"
      className="@container nasaq-root w-full overflow-x-clip"
      style={{ backgroundColor: '#F7F3EB', color: '#1C1A17' }}
    >
      <style>{`
        .nasaq-rule-thick { border-top: 3px solid #1C1A17; }
        .nasaq-rule-thin { border-top: 1px solid rgba(28,26,23,0.55); }
        .nasaq-rule-double { border-top: 1px solid rgba(28,26,23,0.55); box-shadow: 0 3px 0 -1px #F7F3EB, 0 4px 0 -1px rgba(28,26,23,0.55); }
        .nasaq-card { background: #FFFFFF; border: 1px solid rgba(28,26,23,0.18); box-shadow: 0 2px 0 rgba(28,26,23,0.08); }
        .nasaq-drawer { animation: nasaq-slide-in 0.28s ease-out; }
        .nasaq-sheet { animation: nasaq-sheet-up 0.3s ease-out; }
        @keyframes nasaq-slide-in { from { transform: translateX(-24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes nasaq-sheet-up { from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .nasaq-drawer, .nasaq-sheet { animation: none; }
          * { transition-duration: 0.01ms !important; }
        }
      `}</style>

      {/* ---------- masthead ---------- */}
      <header className="sticky top-0 z-30 w-full border-b" style={{ backgroundColor: 'rgba(247,243,235,0.96)', borderColor: 'rgba(28,26,23,0.25)' }}>
        <div className="mx-auto w-full max-w-[1380px] px-4 pt-3 @[40rem]:px-8">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold" style={{ color: '#6B645A' }}>
            <span className="tabular-nums">{todayAr}</span>
            <span className="hidden @[40rem]:inline">{NASAQ_CONFIG.issueLabel}</span>
            <span>القاهرة · شتاء 2026</span>
          </div>
          <div className="nasaq-rule-thick mt-2" />
          <div className="flex items-end justify-between gap-3 py-2">
            <button
              type="button"
              onClick={onBackToHome}
              className="flex items-center gap-1.5 pb-1 text-xs font-black"
              style={{ color: '#9B1B1B' }}
              aria-label="العودة للمتجر"
            >
              <Newspaper className="h-4 w-4" />
              <span className="hidden @[40rem]:inline">الصفحة الأولى</span>
            </button>
            <MerchantLogoMark size={34} />
            <div className="text-center leading-none" data-paradigm-wordmark>
              <p className="text-5xl font-black tracking-tight @[40rem]:text-6xl">نَسَق</p>
              <p className="mt-1 text-[11px] font-black tracking-[0.55em]" dir="ltr">NASAQ</p>
              <p className="mt-1 text-[11px] font-bold" style={{ color: '#6B645A' }}>
                جريدة الموضة الشتوية للرجال — العدد الأول
              </p>
            </div>
            <button
              type="button"
              onClick={() => openDrawer('cart')}
              className="relative flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-black text-white shadow-md transition-transform active:scale-95"
              style={{ backgroundColor: '#1C1A17', color: '#F7F3EB' }}
              aria-label={`سلة التسوق — ${cartCount} قطع`}
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden @[40rem]:inline">السلة</span>
              {cartCount > 0 && (
                <span
                  className="absolute -top-1.5 -left-1.5 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black text-white"
                  style={{ backgroundColor: '#9B1B1B' }}
                >
                  {cartCount}
                </span>
              )}
            </button>
          </div>
          <div className="nasaq-rule-double pb-2" />
          {/* headlines ticker */}
          <div className="flex gap-4 overflow-x-auto pb-2 text-[11px] font-bold whitespace-nowrap" style={{ color: '#6B645A' }}>
            <span>• المعطف الكاميل يتصدر غلاف العدد</span>
            <span>• الإطلالة الكاملة بخصم 15%</span>
            <span>• الدفع المسبق يوفّر 5% إضافية</span>
            <span>• الدفع عند الاستلام متاح لكل القطع</span>
            <span>• شحن مجاني للطلبات من 2,000 ج.م</span>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pb-28 pt-5 @[40rem]:px-8">
        {/* ---------- cover story ---------- */}
        <section aria-label="قصة الغلاف">
          <p className="flex items-center gap-2 text-xs font-black tracking-widest" style={{ color: '#9B1B1B' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: '#9B1B1B' }} />
            قصة الغلاف · COVER STORY
          </p>
          <div className={isMobile ? 'mt-3 flex flex-col gap-4' : 'mt-3 grid grid-cols-2 gap-6'}>
            <button
              type="button"
              onClick={() => setExpandedId(expandedId === cover.id ? null : cover.id)}
              className="block w-full overflow-hidden rounded-sm border"
              style={{ borderColor: 'rgba(28,26,23,0.25)' }}
              aria-label={`تفاصيل ${cover.name}`}
            >
              <SmartStoreImage
                src={cover.imageUrl}
                alt={cover.name}
                className="h-80 w-full object-cover object-top transition-transform duration-300 hover:scale-[1.02] @[40rem]:h-[420px]"
              />
            </button>
            <div className="flex flex-col">
              <h1 className="text-[32px] font-black leading-[1.18] @[40rem]:text-[clamp(3rem,5cqw,4.75rem)]">
                معطف الشتاء الذي يليق بغلافٍ كامل
              </h1>
              <p className="mt-2 text-sm font-bold leading-relaxed" style={{ color: '#6B645A' }}>
                كاميل دافئ، قصّة طويلة حتى الركبة، وخامة صوف بكشمير — المعطف الذي
                يحوّل أي إطلالة شتوية إلى صورة غلاف. بقلم هيئة تحرير نَسَق.
              </p>
              <h2 className="mt-4 text-xl font-black leading-snug">{cover.name}</h2>
              {coverMeta && (
                <p className="mt-1 text-xs font-bold leading-relaxed" style={{ color: '#6B645A' }}>
                  {coverMeta.fabric} — {coverMeta.note}
                </p>
              )}
              <div className="mt-4 flex items-end gap-3">
                <span className="text-3xl font-black" style={{ color: '#9B1B1B' }}>
                  {formatPrice(cover.price)}
                </span>
                <span className="pb-1 text-sm font-bold" style={{ color: '#6B645A' }}>
                  أو {formatPrice(coverPrepaid)} بالدفع المسبق (−5%)
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openDrawer('coat')}
                  className="rounded-full px-5 py-3 text-sm font-black text-white shadow-lg transition-transform active:scale-95"
                  style={{ backgroundColor: accent, color: onAccText }}
                >
                  اطلب معطف الغلاف — {formatPrice(cover.price)}
                </button>
                <button
                  type="button"
                  onClick={() => onAddToCart(cover)}
                  className="flex items-center gap-1.5 rounded-full border-2 px-5 py-3 text-sm font-black transition-colors"
                  style={{ borderColor: '#1C1A17', color: '#1C1A17' }}
                >
                  <ShoppingBag className="h-4 w-4" /> أضف للسلة
                </button>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-[11px] font-bold" style={{ color: '#6B645A' }}>
                <Truck className="h-3.5 w-3.5" />
                شحن مجاني — المعطف فوق حد الشحن المجاني (2,000 ج.م) · معاينة قبل الدفع
              </p>
              {expandedId === cover.id && coverMeta && (
                <div className="nasaq-card mt-3 rounded-sm p-3 text-xs font-bold leading-relaxed">
                  <p><span style={{ color: '#9B1B1B' }}>الخامة: </span>{coverMeta.fabric}</p>
                  <p className="mt-1"><span style={{ color: '#9B1B1B' }}>ملاحظة المحرر: </span>{coverMeta.note}</p>
                  {cover.features && cover.features.length > 0 && (
                    <p className="mt-1"><span style={{ color: '#9B1B1B' }}>المواصفات: </span>{cover.features.join(' • ')}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="nasaq-rule-thin mt-8" />

        {/* ---------- complete-look bundle ---------- */}
        <section className="mt-8" aria-label="الإطلالة الكاملة">
          <p className="flex items-center gap-2 text-xs font-black tracking-widest" style={{ color: '#9B1B1B' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: '#9B1B1B' }} />
            الإطلالة الكاملة · COMPLETE LOOK
          </p>
          <h2 className="mt-2 text-2xl font-black leading-snug">
            ثلاث قطع، إطلالة واحدة — بخصم 15%
          </h2>
          <p className="mt-1 text-sm font-bold" style={{ color: '#6B645A' }}>
            المعطف + سويتر الميرينو + سكارف الكشمير — الإطلالة التي على الغلاف، كاملة.
          </p>
          <div className="nasaq-card mt-4 rounded-sm p-4">
            <div className="grid grid-cols-3 gap-3">
              {bundleProducts.map((p) => (
                <div key={p.id} className="text-center">
                  <SmartStoreImage decoding="async"
                    src={p.imageUrl}
                    alt={p.name}
                    className="h-28 w-full rounded-sm object-cover @[40rem]:h-40"
                    loading="lazy"
                  />
                  <p className="mt-2 line-clamp-2 text-xs font-black leading-snug">{p.name}</p>
                  <p className="mt-0.5 text-xs font-bold" style={{ color: '#6B645A' }}>
                    {formatPrice(p.price)}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-4 border-t pt-3" style={{ borderColor: 'rgba(28,26,23,0.12)' }}>
              <div className="flex items-center justify-between text-sm font-bold">
                <span style={{ color: '#6B645A' }}>قيمة الإطلالة</span>
                <span className="line-through opacity-60">{formatPrice(bundleListTotal)}</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-sm font-bold">
                <span style={{ color: '#6B645A' }}>خصم الإطلالة {bundle.percent}%</span>
                <span style={{ color: '#9B1B1B' }}>− {formatPrice(bundle.save)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t pt-2.5" style={{ borderColor: 'rgba(28,26,23,0.12)' }}>
                <span className="text-sm font-black">إجمالي الإطلالة</span>
                <span className="text-2xl font-black" style={{ color: '#9B1B1B' }}>
                  <CountUp value={bundle.total} format={formatPrice} />
                </span>
              </div>
              <p className="mt-1.5 text-xs font-bold" style={{ color: '#6B645A' }}>
                أو {formatPrice(bundlePrepaidTotal)} بالدفع المسبق (−5%) — وفّر {formatPrice(bundleListTotal - bundlePrepaidTotal)} من قيمة الإطلالة
              </p>
              {!isMobile && (
                <button
                  type="button"
                  onClick={() => openDrawer('bundle')}
                  className="mt-4 w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black text-white shadow-lg transition-transform active:scale-95"
                  style={{ backgroundColor: accent, color: onAccText }}
                >
                  اطلب الإطلالة الكاملة — <CountUp value={bundle.total} format={formatPrice} />
                </button>
              )}
            </div>
          </div>
        </section>

        <div className="nasaq-rule-thin mt-8" />

        {/* ---------- columns: all products ---------- */}
        <section className="mt-8" aria-label="أعمدة العدد">
          <p className="flex items-center gap-2 text-xs font-black tracking-widest" style={{ color: '#9B1B1B' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: '#9B1B1B' }} />
            أعمدة العدد · COLUMNS
          </p>
          <h2 className="mt-2 text-2xl font-black leading-snug">كل قطع العدد</h2>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {sectionTabs.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveSection(tab)}
                className="rounded-full px-3.5 py-1.5 text-xs font-black transition-all"
                style={
                  activeSectionTab === tab
                    ? { backgroundColor: '#1C1A17', color: '#F7F3EB' }
                    : { backgroundColor: '#FFFFFF', color: '#1C1A17', border: '1px solid rgba(28,26,23,0.25)' }
                }
                aria-pressed={activeSectionTab === tab}
              >
                {NASAQ_CONFIG.sections.find((section) => section.id === tab)
                  ?.labelAr ?? tab}
              </button>
            ))}
          </div>
          <div className={isMobile ? 'mt-4 flex flex-col gap-3' : 'mt-4 grid grid-cols-3 gap-4'}>
            {filteredProducts.map((p) => {
              const ci = cartIndexOf(p.id);
              const inCart = ci >= 0;
              const meta = PRODUCT_META[p.id];
              const expanded = expandedId === p.id;
              return (
                <article key={p.id} className="nasaq-card rounded-sm p-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : p.id)}
                    className="block w-full overflow-hidden rounded-sm"
                    aria-label={`تفاصيل ${p.name}`}
                  >
                    <SmartStoreImage decoding="async"
                      src={p.imageUrl}
                      alt={p.name}
                      className="h-44 w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                      loading="lazy"
                    />
                  </button>
                  <p className="mt-2 text-[11px] font-black tracking-wide" style={{ color: '#9B1B1B' }}>
                    {p.category}
                  </p>
                  <h3 className="mt-0.5 text-base font-black leading-snug">{p.name}</h3>
                  {meta && (
                    <p className="mt-1 text-[11px] font-bold" style={{ color: '#6B645A' }}>{meta.fabric}</p>
                  )}
                  {expanded && meta && (
                    <div className="mt-2 rounded-sm bg-[#F7F3EB] p-2.5 text-xs font-bold leading-relaxed">
                      <p>{meta.note}</p>
                      {p.features && p.features.length > 0 && (
                        <p className="mt-1" style={{ color: '#6B645A' }}>{p.features.join(' • ')}</p>
                      )}
                    </div>
                  )}
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-base font-black" style={{ color: '#9B1B1B' }}>{formatPrice(p.price)}</span>
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : p.id)}
                      className="flex items-center gap-1 text-xs font-black"
                      style={{ color: '#6B645A' }}
                      aria-expanded={expanded}
                    >
                      التفاصيل
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                  <div className="mt-2.5">
                    {inCart ? (
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full border"
                          style={{ borderColor: 'rgba(28,26,23,0.3)', color: '#1C1A17' }}
                          aria-label="تقليل الكمية"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-6 text-center text-sm font-black">{cart[ci].quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: '#1C1A17', color: '#F7F3EB' }}
                          aria-label="زيادة الكمية"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFromCart(ci)}
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-red-200 text-red-600"
                          aria-label={st('حذف من السلة')}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openDrawer('cart')}
                          className="mr-auto rounded-full px-3 py-2 text-xs font-black text-white"
                          style={{ backgroundColor: accent, color: onAccText }}
                        >
                          إتمام الشراء
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddToCart(p)}
                        className="flex w-full items-center justify-center gap-1 rounded-full py-2.5 text-xs font-black text-white transition-transform active:scale-95"
                        style={{ backgroundColor: accent, color: onAccText }}
                      >
                        <ShoppingBag className="h-3.5 w-3.5" /> أضف للسلة
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {filteredProducts.length === 0 && (
            <p className="mt-6 text-center text-sm font-bold" style={{ color: '#6B645A' }}>
              لا توجد قطع في هذا القسم بعد.
            </p>
          )}
        </section>

        <div className="nasaq-rule-thin mt-8" />

        {/* ---------- editor's note ---------- */}
        <section className="mt-8" aria-label="من المحرر">
          <p className="flex items-center gap-2 text-xs font-black tracking-widest" style={{ color: '#9B1B1B' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: '#9B1B1B' }} />
            من المحرر · EDITOR'S NOTE
          </p>
          <blockquote className="mt-3 border-r-4 pr-4 text-lg font-black leading-relaxed" style={{ borderColor: '#9B1B1B' }}>
            «الشتاء ليس موسماً للاختباء تحت الطبقات، بل موسمٌ لاختيار القطعة
            الصحيحة. معطف واحد جيد يغنيك عن خمسة جواكت — وهذا العدد كله مبني
            على هذه القاعدة.»
          </blockquote>
          <p className="mt-2 pr-4 text-xs font-bold" style={{ color: '#6B645A' }}>
            — هيئة تحرير نَسَق، {storeName}
          </p>
          <div className="mt-5 grid grid-cols-1 gap-3 @[40rem]:grid-cols-3">
            {[
              { icon: <Truck className="h-5 w-5" />, title: 'الدفع عند الاستلام', text: 'ادفع عند وصول طلبك — بدون أي تحويل مسبق' },
              { icon: <ShieldCheck className="h-5 w-5" />, title: 'معاينة واستبدال', text: 'عاين طلبك قبل الدفع، واستبدل المقاس مجاناً' },
              { icon: <BadgeCheck className="h-5 w-5" />, title: 'خصم الدفع المسبق', text: 'إنستا باي أو فودافون كاش يوفّر لك 5% + أولوية شحن' },
            ].map((b) => (
              <div key={b.title} className="nasaq-card flex items-start gap-2.5 rounded-sm p-3">
                <span style={{ color: '#9B1B1B' }}>{b.icon}</span>
                <div>
                  <p className="text-sm font-black">{b.title}</p>
                  <p className="mt-0.5 text-xs font-bold leading-relaxed" style={{ color: '#6B645A' }}>{b.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ---------- colophon ---------- */}
        <footer className="mt-10 text-center">
          <div className="nasaq-rule-double" />
          <p className="mt-3 text-[11px] font-bold" style={{ color: '#6B645A' }}>
            نَسَق — جريدة الموضة الشتوية للرجال · {NASAQ_CONFIG.issueLabel} · {storeName}
          </p>
          <p className="mt-1 text-[11px] font-bold" style={{ color: '#6B645A' }}>
            جميع الأسعار بالجنيه المصري وتشمل ضريبة القيمة المضافة · الدفع عند الاستلام أو مسبقاً بخصم 5%
          </p>
        </footer>
      </main>

      {/* ---------- mobile pinned dock ---------- */}
      {isMobile && !drawerKind && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t px-3 py-2.5" style={{ backgroundColor: 'rgba(247,243,235,0.97)', borderColor: 'rgba(28,26,23,0.2)' }}>
          <div className="mx-auto flex w-full max-w-xl items-center gap-2">
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[11px] font-black" style={{ color: '#9B1B1B' }}>
                الإطلالة الكاملة — وفّرت {formatPrice(bundle.save)}
              </p>
              <p className="text-base font-black">
                <CountUp value={bundle.total} format={formatPrice} />
              </p>
            </div>
            <button
              type="button"
              onClick={() => openDrawer('bundle')}
              className="shrink-0 rounded-full px-5 py-3 text-sm font-black text-white shadow-lg transition-transform active:scale-95"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              اطلب الإطلالة ←
            </button>
          </div>
        </div>
      )}

      {/* ---------- checkout drawer ---------- */}
      {drawerKind && drawerOrder && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="إتمام الطلب">
          <button
            type="button"
            aria-label={st('إغلاق')}
            onClick={closeDrawer}
            className="absolute inset-0 bg-black/45"
          />
          <div
            className={`absolute overflow-y-auto ${
              isMobile
                ? 'nasaq-sheet inset-x-0 bottom-0 max-h-[92vh] rounded-t-3xl p-4'
                : 'nasaq-drawer top-0 bottom-0 left-0 w-[min(430px,94vw)] p-5 shadow-2xl'
            }`}
            style={{ backgroundColor: 'rgba(247,243,235,0.97)' }}
          >
            {doneId ? (
              /* ---------- receipt ---------- */
              <div className="space-y-3 text-center">
                <BadgeCheck className="mx-auto h-12 w-12" style={{ color: '#9B1B1B' }} />
                <p className="text-lg font-black">تم استلام طلبك بنجاح</p>
                <p className="text-sm font-bold" style={{ color: '#6B645A' }}>
                  شكراً لطلبك من {storeName}
                </p>
                <p className="rounded-sm border bg-white px-3 py-2 text-sm font-black" style={{ borderColor: 'rgba(28,26,23,0.2)' }}>
                  رقم الطلب: <span dir="ltr">{doneId}</span>
                </p>
                {prepaid && (
                  <p className="rounded-sm px-3 py-2 text-xs font-black leading-relaxed" style={{ backgroundColor: 'rgba(155,27,27,0.1)', color: '#9B1B1B' }}>
                    تم الدفع مسبقاً ({prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش'}) — أرسل صورة الإيصال على واتساب لتأكيد الشحن بأولوية
                  </p>
                )}
                <a
                  href={whatsappHref(`مرحباً ${storeName}، رقم طلبي ${doneId} — أريد المتابعة وإرسال الإيصال`)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 rounded-full py-3 text-sm font-black text-white transition-transform active:scale-95"
                  style={{ backgroundColor: '#25D366' }}
                >
                  <MessageCircle className="h-4 w-4" /> متابعة على واتساب — إرسال الإيصال
                </a>
                <button
                  type="button"
                  onClick={() => (onBackToHome ? onBackToHome() : closeDrawer())}
                  className="w-full rounded-full border py-3 text-sm font-black"
                  style={{ borderColor: 'rgba(28,26,23,0.3)', color: '#1C1A17' }}
                >
                  العودة للمتجر
                </button>
              </div>
            ) : (
              /* ---------- checkout form ---------- */
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-[22px] font-black @[40rem]:text-[28px]">إتمام الطلب</h2>
                  <button
                    type="button"
                    onClick={closeDrawer}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white"
                    style={{ color: '#1C1A17' }}
                    aria-label={st('إغلاق')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* order summary */}
                <div className="mt-3 rounded-sm border bg-white p-3" style={{ borderColor: 'rgba(28,26,23,0.15)' }}>
                  <p className="text-xs font-black">{drawerOrder.title}</p>
                  <div className="mt-2 flex items-center gap-2">
                    {drawerOrder.lines.slice(0, 4).map((l) => (
                      <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async"
                        key={`${l.product.id}-${l.unitPrice}`}
                        src={l.product.imageUrl}
                        alt={l.product.name}
                        className="h-12 w-12 rounded-sm object-cover"
                      />
                    ))}
                    {drawerOrder.lines.length > 4 && (
                      <span className="text-xs font-black" style={{ color: '#6B645A' }}>
                        +{drawerOrder.lines.length - 4}
                      </span>
                    )}
                  </div>
                  <ul className="mt-2 space-y-1 text-xs font-bold" style={{ color: '#6B645A' }}>
                    {drawerOrder.lines.map((l) => (
                      <li key={`${l.product.id}-${l.unitPrice}`} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          {l.product.name}
                          {l.qty > 1 ? ` × ${l.qty}` : ''}
                        </span>
                        <span className="shrink-0" style={{ color: '#1C1A17' }}>{formatPrice(l.unitPrice * l.qty)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {drawerOrder.discountLabel && (
                      <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(155,27,27,0.12)', color: '#9B1B1B' }}>
                        {drawerOrder.discountLabel}
                      </span>
                    )}
                    {drawerShipping === 0 && (
                      <span className="rounded-full bg-[#F7F3EB] px-2.5 py-1 text-[11px] font-black" style={{ color: '#1C1A17' }}>
                        شحن مجاني
                      </span>
                    )}
                  </div>
                </div>

                {/* payment choice */}
                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => setPayment('cod')}
                    className="w-full rounded-sm border-2 p-3 text-right transition-all"
                    style={
                      payment === 'cod'
                        ? { borderColor: '#1C1A17', backgroundColor: '#FFFFFF' }
                        : { borderColor: 'rgba(28,26,23,0.15)', backgroundColor: 'rgba(255,255,255,0.55)' }
                    }
                    aria-pressed={payment === 'cod'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">الدفع عند الاستلام</span>
                      <span className="text-sm font-black" style={{ color: '#9B1B1B' }}>
                        {formatPrice(drawerOrder.codTotal + codShipping)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-bold" style={{ color: '#6B645A' }}>
                      ادفع عند وصول طلبك — بدون أي تحويل مسبق
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayment('prepaid')}
                    className="w-full rounded-sm border-2 p-3 text-right transition-all"
                    style={
                      payment === 'prepaid'
                        ? { borderColor: '#1C1A17', backgroundColor: '#FFFFFF' }
                        : { borderColor: 'rgba(28,26,23,0.15)', backgroundColor: 'rgba(255,255,255,0.55)' }
                    }
                    aria-pressed={payment === 'prepaid'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">إنستا باي / فودافون كاش — خصم 5%</span>
                      <span className="text-sm font-black" style={{ color: '#9B1B1B' }}>
                        <CountUp
                          value={drawerOrder.prepaidTotal + prepaidShipping}
                          format={formatPrice}
                        />
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-black" style={{ color: '#9B1B1B' }}>
                      وفّر {formatPrice(drawerOrder.codTotal - drawerOrder.prepaidTotal)} إضافية + أولوية شحن
                    </span>
                  </button>

                  {payment === 'prepaid' && (
                    <div className="rounded-sm border bg-white p-3" style={{ borderColor: 'rgba(28,26,23,0.15)' }}>
                      <div className="flex gap-1.5">
                        {(
                          [
                            { id: 'instapay', label: 'إنستا باي' },
                            { id: 'vodafone', label: 'فودافون كاش' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setPrepaidMethod(m.id)}
                            className="flex-1 rounded-full py-2 text-xs font-black transition-all"
                            style={
                              prepaidMethod === m.id
                                ? { backgroundColor: '#1C1A17', color: '#F7F3EB' }
                                : { backgroundColor: 'rgba(28,26,23,0.08)', color: '#1C1A17' }
                            }
                            aria-pressed={prepaidMethod === m.id}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-sm border px-3 py-2.5" style={{ borderColor: 'rgba(28,26,23,0.2)' }}>
                        <span className="text-sm font-black tracking-wide" dir="ltr">{prepaidNumber}</span>
                        <button
                          type="button"
                          onClick={() => copyNumber(prepaidNumber)}
                          className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black text-white transition-transform active:scale-95"
                          style={{ backgroundColor: '#1C1A17', color: '#F7F3EB' }}
                        >
                          {copied === prepaidNumber ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> تم النسخ ✓
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> نسخ
                            </>
                          )}
                        </button>
                      </div>
                      <p className="mt-1.5 text-[11px] font-bold" style={{ color: '#6B645A' }}>
                        أو أرسل الإيصال واتساب بعد الطلب — {prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش'} على الرقم أعلاه
                      </p>
                    </div>
                  )}
                </div>

                {/* 1-step form */}
                <form noValidate onSubmit={submit} className="mt-3 space-y-2.5">
                  <label className="block text-xs font-bold" {...checkoutA11y.labelProps('name')}>
                    الاسم بالكامل
                    <input
                      type="text"
                      value={name} {...checkoutA11y.fieldProps('name')}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="ادخل اسمك بالكامل"
                      className="mt-1 w-full rounded-sm border border-black/20 bg-white p-2.5 font-bold"
                    />
                    {checkoutA11y.errorEl('name')}
                  </label>
                  <label className="block text-xs font-bold" {...checkoutA11y.labelProps('phone')}>
                    رقم الموبايل (واتساب)
                    <input
                      type="tel"
                      dir="ltr"
                      value={phone} {...checkoutA11y.fieldProps('phone')}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01xxxxxxxxx"
                      className="mt-1 w-full rounded-sm border border-black/20 bg-white p-2.5 text-left font-bold"
                    />
                    {checkoutA11y.errorEl('phone')}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs font-bold" {...checkoutA11y.labelProps('governorate')}>
                      المحافظة
                      <SketchSelect id={checkoutA11y.fieldId('governorate')} dataAttributes={{ 'data-checkout-field': 'governorate' }}
                        value={governorate}
                        onChange={(v) => setGovernorate(v)}
                        options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
                        theme="light"
                        aria-label="المحافظة"
                        menuFontFamily="var(--store-font-family, inherit)"
                        accentColor={accent}
                        className="mt-1 w-full rounded-sm border border-black/20 bg-white p-2.5 font-bold"
                      />
                    </label>
                    <label className="block text-xs font-bold" {...checkoutA11y.labelProps('address')}>
                      العنوان بالتفصيل
                      <input
                        type="text"
                        value={address} {...checkoutA11y.fieldProps('address')}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="الشارع، المبنى، الشقة"
                        className="mt-1 w-full rounded-sm border border-black/20 bg-white p-2.5 font-bold"
                      />
                      {checkoutA11y.errorEl('address')}
                    </label>
                  </div>
                  <div className="flex items-center justify-between px-1 text-xs font-bold">
                    <span style={{ color: '#6B645A' }}>
                      الإجمالي {drawerShipping === 0 ? '— شحن مجاني' : `+ شحن ${formatPrice(drawerShipping)}`}:
                    </span>
                    <span className="text-base font-black" style={{ color: '#9B1B1B' }}>
                      <CountUp value={drawerPayable} format={formatPrice} />
                    </span>
                  </div>
                  {drawerSave > 0 && (
                    <p className="px-1 text-[11px] font-black" style={{ color: '#9B1B1B' }}>
                      وفّرت في هذا الطلب {formatPrice(drawerSave)} من قيمة القطع
                    </p>
                  )}
                  {error && <p className="text-xs font-black text-red-600">{error}</p>}
                  <button
                    type="submit"
                    disabled={submitting || drawerOrder.lines.length === 0 || !codTurnstileReady}
                    className="w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black text-white shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                    style={{ backgroundColor: accent, color: onAccText }}
                  >
                    {submitting
                      ? 'جاري إرسال الطلب...'
                      : `تأكيد الطلب الآن — ${formatPrice(drawerPayable)} ج.م ←`}
                  </button>
                  <p className="flex items-center justify-center gap-1 text-center text-[11px] font-bold" style={{ color: '#6B645A' }}>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    ✓ معاينة قبل الدفع • ✓ استبدال مجاني للمقاس
                  </p>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
