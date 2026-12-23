// MihwarBento — مِحور // MIHWAR (daily essentials, morphing Bento grid).
//
// "كل يومك في شبكة واحدة": the hero titanium chrono watch is the big
// spotlight tile; every other daily essential is a Bento tile that
// expands IN PLACE on tap/click (morphing grid — the tapped tile grows
// to span 2 columns / reveals its specs, the rest reflow around it).
// The watch + leather strap bundle is the one-step COD hero order;
// every other tile goes through the shared cart.
//
// BUNDLE MATH (verified against prepaidPrice(), round-half-down):
// watch 3,250 + strap 600 = list 3,850 → bundle 3,590, save 260.
// prepaid −5%: bundle 3,590 → 3,410, save 180 (3,590×0.95 = 3,410.5
// → 3,410); watch alone prepaid 3,250 → 3,087. Free shipping on the
// hero order (watch 3,250 / bundle 3,590 both clear the 2,000 threshold).
//
// PAYMENT (hard rule — read before touching): NEVER use a per-brand
// handle. Numbers come from useStoreContactNumbers(): the
// merchant's own in a live store, synthetic 01000000000 display +
// WhatsApp intercept in demo (Stage 2 M2). Prepaid (InstaPay / Vodafone
// Cash) = −5% via prepaidPrice(). The tenant order always records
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
  LayoutGrid,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Timer,
  Trash2,
  Truck,
  Watch,
  X,
  Zap,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import {
  MIHWAR_CONFIG,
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
export interface MihwarBentoProps {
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


/** Per-product spotlight copy: tagline + spec chips + use line. */
const TILE_META: Record<string, { tagline: string; specs: string[]; use: string }> = {
  'mihwar-1': {
    tagline: 'ساعة التيتانيوم الكرونو — قطعة اليوم الأساسية',
    specs: ['هيكل تيتانيوم خفيف', 'كرونوغراف 3 عدّادات', 'مقاومة ماء 10 ATM', 'زجاج سافير'],
    use: 'ساعتك اليومية: من المكتب للخروجة — خفيفة على المعصم طول اليوم.',
  },
  'mihwar-2': {
    tagline: 'حزام جلد طبيعي — يغيّر شكل الساعة تماماً',
    specs: ['جلد طبيعي إيطالي', 'عرض 22مم', 'قفل سريع بدون أدوات', 'بني داكن'],
    use: 'بدّل الحزام في 10 ثواني — ستيل للشغل، جلد للخروجة.',
  },
  'mihwar-3': {
    tagline: 'سماعات لاسلكية بعزل ضوضاء',
    specs: ['بلوتوث 5.3', 'عزل ضوضاء ANC', 'بطارية 30 ساعة مع العلبة', 'مقاومة عرق IPX5'],
    use: 'للمكالمات والطريق والتركيز — اشحنها مرة وتكفيك الأسبوع.',
  },
  'mihwar-4': {
    tagline: 'شنطة ظهر 22 لتر — لابتوب 15.6 بوصة',
    specs: ['22 لتر', 'جيب لابتوب 15.6″ مبطّن', 'خامة مقاومة للماء', 'جيب USB خارجي'],
    use: 'شنطة يومك الكاملة: لابتوب + شاحن + سماعات + زجاجة.',
  },
  'mihwar-5': {
    tagline: 'شاحن مكتبي لاسلكي سريع 15W',
    specs: ['شحن لاسلكي 15W', 'قاعدة معدنية ثابتة', 'منفذ USB-C إضافي', 'حماية من الحرارة'],
    use: 'حط موبايلك على القاعدة وأنت بتشتغل — يشحن من غير كابلات.',
  },
  'mihwar-6': {
    tagline: 'محفظة جلد بحماية RFID',
    specs: ['جلد طبيعي', 'حماية RFID من السرقة', '8 خانات كروت', 'جيب عملات بسحّاب'],
    use: 'محفظة رفيعة تدخل الجيب الخلفي من غير ما تنتفخ.',
  },
  'mihwar-7': {
    tagline: 'نظارة شمس بعدسات مستقطبة',
    specs: ['عدسات مستقطبة UV400', 'إطار معدني ذهبي خفيف', 'جراب صلب + منديل', 'مقاس واحد مريح'],
    use: 'للشمس والسواقة — وضوح أعلى وإجهاد أقل للعين.',
  },
  'mihwar-8': {
    tagline: 'ماوس لاسلكي صامت — للشغل الطويل',
    specs: ['لاسلكي 2.4GHz', 'أزرار صامتة', 'بطارية تدوم 12 شهر', 'تصميم مريح لليد'],
    use: 'ماوس هادي ودقيق — مثالي للمكتب والمذاكرة والاجتماعات.',
  },
  'mihwar-9': {
    tagline: 'زجاجة ستانلس معزولة — ساخن 12 ساعة / بارد 24 ساعة',
    specs: ['ستانلس 304', 'سعة 750مل', 'تحافظ على الحرارة 12 ساعة', 'غطاء مانع للتسريب'],
    use: 'قهوتك سخنة للشغل، ومياهك ساقعة للجيم — زجاجة واحدة.',
  },
};

export const MihwarBento: React.FC<MihwarBentoProps> = (props) => {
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
    cartSubtotal,
    shippingFee,
    grandTotal,
    freeShipThreshold,
    onCodSubmit,
    storeName,
    onBackToHome,
  } = props;
  const isMobile = layout === 'mobile';

  // --- bento state (all hooks at the top) ---
  const [category, setCategory] = useState('الكل');
  const [expandedId, setExpandedId] = useState<string | null>(MIHWAR_CONFIG.heroWatchId);
  const [bundleOn, setBundleOn] = useState(true);
  const [payment, setPayment] = useState<'cod' | 'prepaid'>('cod');
  const [prepaidMethod, setPrepaidMethod] = useState<'instapay' | 'vodafone'>('instapay');
  const [drawerOpen, setDrawerOpen] = useState(false);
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

  const watch = useMemo(() => findProduct(MIHWAR_CONFIG.heroWatchId), [findProduct]);
  const strap = useMemo(() => findProduct(MIHWAR_CONFIG.strapId), [findProduct]);
  const tiles = useMemo(
    (): CustomProduct[] => MIHWAR_CONFIG.tileIds.map(findProduct).filter(Boolean),
    [findProduct],
  );
  const heroTile = useMemo(() => tiles[0] ?? watch, [tiles, watch]);
  const otherTiles = useMemo(() => tiles.slice(1), [tiles]);

  const { tabs: categories, active: activeCategory } = useMemo(
    () => deriveActiveCategories(otherTiles, { selected: category }),
    [otherTiles, category],
  );

  const visibleTiles = useMemo(
    (): CustomProduct[] => filterByActiveCategory(otherTiles, activeCategory),
    [activeCategory, otherTiles],
  );

  // --- hero order totals: bundle first, then prepaid −5% ---
  const listTotal = MIHWAR_CONFIG.watchPrice + MIHWAR_CONFIG.strapPrice; // 3,850
  const baseTotal = bundleOn ? MIHWAR_CONFIG.bundlePrice : MIHWAR_CONFIG.watchPrice; // 3,590 / 3,250
  const bundleSave = bundleOn ? listTotal - MIHWAR_CONFIG.bundlePrice : 0; // 260 / 0
  const prepaid = payment === 'prepaid';
  const finalTotal = prepaid
    ? prepaidPrice(baseTotal, MIHWAR_CONFIG.prepaidDiscountPct)
    : baseTotal;
  const prepaidSave = prepaid ? baseTotal - finalTotal : 0;
  const shipThreshold = freeShipThreshold ?? MIHWAR_CONFIG.freeShipThreshold;
  const freeShipping = baseTotal >= shipThreshold;
  const shipping = freeShipping ? 0 : shippingFee;
  const payableTotal = finalTotal + shipping;
  const watchPrepaid = prepaidPrice(MIHWAR_CONFIG.watchPrice, MIHWAR_CONFIG.prepaidDiscountPct); // 3,087

  const discountNote = useMemo(() => {
    const parts: string[] = [];
    if (bundleOn) {
      parts.push(`باقة الساعة + الحزام (−${bundleSave} ج.م)`);
    }
    if (prepaid) {
      const methodLabel = prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
      parts.push(
        `دفع مسبق ${methodLabel} (-5%): وفّر ${prepaidSave} ج.م — الإيصال واتساب`,
      );
    }
    return parts.length > 0 ? parts.join(' + ') : undefined;
  }, [bundleOn, bundleSave, prepaid, prepaidMethod, prepaidSave]);

  const prepaidNumber = prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;

  // --- handlers ---
  const toggleTile = (id: string) => setExpandedId((prev) => (prev === id ? null : id));

  const copyNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopied(num);
      window.setTimeout(() => setCopied((c) => (c === num ? null : c)), 2000);
    } catch {
      setCopied(null);
    }
  };

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const digits = phone.replace(/\D/g, '');
    if (!checkoutA11y.validate({ name, phone, address })) return;
    if (!name.trim() || digits.length < 10 || !address.trim()) {
      setError('أكمل الاسم ورقم موبايل صحيح (10 أرقام على الأقل) والعنوان بالتفصيل');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const lines: CodLineInput[] = [
        { product: watch, size: '', color: '', qty: 1, unitPrice: watch.price },
      ];
      if (bundleOn && strap) {
        lines.push({ product: strap, size: '', color: '', qty: 1, unitPrice: strap.price });
      }
      const res = await onCodSubmit(
        { name: name.trim(), phone: phone.trim(), governorate, address: address.trim() },
        { lines, total: payableTotal, discountNote },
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

  const closeDrawer = () => {
    setDrawerOpen(false);
    setDoneId(null);
    setError(null);
  };

  const cartIndexOf = (id: string) => cart.findIndex((c) => c.id === id);

  if (products.length === 0) return null;

  const cartCount = cart.reduce((sum, c) => sum + c.quantity, 0);

  // --- shared tile card (hero tile renders larger via className) ---
  const renderTile = (p: CustomProduct, isHero: boolean) => {
    const meta = TILE_META[p.id];
    const expanded = expandedId === p.id;
    const ci = cartIndexOf(p.id);
    const inCart = ci >= 0;
    return (
      <article
        key={p.id}
        className={`mihwar-tile relative overflow-hidden rounded-3xl transition-all duration-300 ${
          isHero
            ? 'mihwar-hero-tile'
            : expanded
              ? 'mihwar-tile-expanded'
              : ''
        }`}
        style={{
          backgroundColor: '#1A1D23',
          border: expanded || isHero ? '1.5px solid rgba(217,164,65,0.65)' : '1px solid rgba(255,255,255,0.09)',
          boxShadow: expanded || isHero ? '0 14px 34px rgba(0,0,0,0.45)' : '0 6px 18px rgba(0,0,0,0.28)',
        }}
      >
        <button
          type="button"
          onClick={() => toggleTile(p.id)}
          className="block w-full overflow-hidden text-right"
          aria-expanded={expanded}
          aria-label={`تفاصيل ${p.name}`}
        >
          <SmartStoreImage decoding="async"
            src={p.imageUrl}
            alt={p.name}
            className={`w-full object-cover transition-transform duration-300 hover:scale-[1.03] ${
              isHero ? 'h-64 @[40rem]:h-80' : 'h-40'
            }`}
            loading="lazy"
          />
        </button>
        <div className="p-3 @[40rem]:p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-base font-black leading-snug @[40rem]:text-lg">{p.name}</h3>
            {isHero && (
              <span
                className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black"
                style={{ backgroundColor: '#D9A441', color: '#101216' }}
              >
                <Watch className="h-3.5 w-3.5" /> قطعة اليوم
              </span>
            )}
          </div>
          {meta && (
            <p className="mt-1 text-xs font-bold leading-relaxed" style={{ color: '#9AA3B2' }}>
              {meta.tagline}
            </p>
          )}
          <div className="mt-2 flex items-center justify-between">
            <span className="text-base font-black" style={{ color: '#D9A441' }}>
              {formatPrice(p.price)}
            </span>
            <button
              type="button"
              onClick={() => toggleTile(p.id)}
              className="flex items-center gap-1 text-xs font-black"
              style={{ color: '#9AA3B2' }}
              aria-expanded={expanded}
            >
              {expanded ? 'أخفي التفاصيل' : 'التفاصيل والمواصفات'}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {expanded && meta && (
            <div className="mihwar-expand mt-3 rounded-2xl p-3" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
              <div className="flex flex-wrap gap-1.5">
                {meta.specs.map((s) => (
                  <span
                    key={s}
                    className="rounded-full px-2.5 py-1 text-[11px] font-bold"
                    style={{ backgroundColor: 'rgba(217,164,65,0.16)', color: '#E8C47C' }}
                  >
                    {s}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs font-bold leading-relaxed" style={{ color: '#C6CDD8' }}>
                {meta.use}
              </p>
              {isHero ? (
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="mt-3 w-full rounded-full py-3 text-sm font-black transition-transform active:scale-95"
                  style={{ backgroundColor: accent, color: onAccText }}
                >
                  اطلب الساعة الآن — {formatPrice(bundleOn ? MIHWAR_CONFIG.bundlePrice : MIHWAR_CONFIG.watchPrice)}
                </button>
              ) : inCart ? (
                <span className="mt-3 flex items-center justify-center gap-1">
                  <button
                    type="button"
                    onClick={() => onUpdateQty(ci, -1)}
                    className="flex h-9 w-9 items-center justify-center rounded-full border"
                    style={{ borderColor: 'rgba(255,255,255,0.25)', color: '#F2F3F5' }}
                    aria-label="تقليل الكمية"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-sm font-black">{cart[ci].quantity}</span>
                  <button
                    type="button"
                    onClick={() => onUpdateQty(ci, 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: accent, color: onAccText }}
                    aria-label="زيادة الكمية"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveFromCart(ci)}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-red-400/40 text-red-400"
                    aria-label={st('حذف من السلة')}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onAddToCart(p)}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full py-3 text-sm font-black text-white transition-transform active:scale-95"
                  style={{ backgroundColor: accent, color: onAccText }}
                >
                  <ShoppingBag className="h-4 w-4" /> أضف للسلة
                </button>
              )}
            </div>
          )}

          {!expanded && !isHero && (
            <button
              type="button"
              onClick={() => onAddToCart(p)}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-black transition-transform active:scale-95"
              style={{ backgroundColor: 'rgba(255,255,255,0.08)', color: '#F2F3F5' }}
            >
              <ShoppingBag className="h-3.5 w-3.5" /> أضف للسلة بسرعة
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div
      dir="rtl"
      className="@container mihwar-root w-full overflow-x-clip"
      style={{
        backgroundColor: '#101216',
        color: '#F2F3F5',
        fontFamily: "var(--store-font-family, 'Cairo', sans-serif)",
      }}
    >
      <style>{`
        .mihwar-glass { background: rgba(16,18,22,0.82); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
        @container (min-width: 640px) {
          .mihwar-hero-tile { grid-column: span 2; grid-row: span 2; }
          .mihwar-tile-expanded { grid-column: span 2; }
        }
        .mihwar-expand { animation: mihwar-expand-in 0.28s ease-out; }
        .mihwar-tile { animation: mihwar-tile-in 0.3s ease-out; }
        .mihwar-drawer { animation: mihwar-slide-in 0.28s ease-out; }
        .mihwar-sheet { animation: mihwar-sheet-up 0.3s ease-out; }
        @keyframes mihwar-expand-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes mihwar-tile-in { from { opacity: 0; transform: scale(0.98); } to { opacity: 1; transform: scale(1); } }
        @keyframes mihwar-slide-in { from { transform: translateX(-24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes mihwar-sheet-up { from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .mihwar-expand, .mihwar-tile, .mihwar-drawer, .mihwar-sheet { animation: none; }
          * { transition-duration: 0.01ms !important; }
        }
      `}</style>

      {/* ---------- floating glass header ---------- */}
      <header
        className="mihwar-glass sticky top-0 z-30 w-full border-b"
        style={{ borderColor: 'rgba(255,255,255,0.08)' }}
      >
        <div className="mx-auto w-full max-w-[1380px] px-4 py-3 @[40rem]:px-8">
          <div className="flex flex-wrap items-center gap-2">
            <MerchantLogoMark size={34} />
            <div className="flex items-center gap-2" data-paradigm-wordmark>
              <span
                className="flex h-10 w-10 items-center justify-center rounded-2xl text-xl font-black"
                style={{ backgroundColor: '#D9A441', color: '#101216' }}
              >
                م
              </span>
              <div className="leading-tight">
                <p className="text-lg font-black">
                  مِحور <span className="text-xs font-bold tracking-widest" style={{ color: '#9AA3B2' }}>// MIHWAR</span>
                  <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: '#D9A441' }} />
                </p>
                <p className="text-[11px] font-bold" style={{ color: '#9AA3B2' }}>أساسياتك اليومية — كل يومك في شبكة واحدة</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="mr-auto flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-black shadow-md transition-transform active:scale-95"
              style={{ backgroundColor: '#D9A441', color: '#101216' }}
            >
              <ShoppingBag className="h-4 w-4" />
              باقة الساعة · {formatPrice(MIHWAR_CONFIG.bundlePrice)}
              {cartCount > 0 && (
                <span className="rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-black">
                  السلة {cartCount}
                </span>
              )}
            </button>
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="rounded-full border px-3 py-2 text-xs font-black transition-colors"
                style={{ borderColor: 'rgba(255,255,255,0.2)', color: '#F2F3F5' }}
              >
                المتجر
              </button>
            )}
          </div>

          {/* category filter chips */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className="rounded-full px-3.5 py-1.5 text-xs font-black transition-all"
                style={
                  activeCategory === c
                    ? { backgroundColor: '#D9A441', color: '#101216' }
                    : { backgroundColor: 'rgba(255,255,255,0.07)', color: '#F2F3F5', border: '1px solid rgba(255,255,255,0.12)' }
                }
                aria-pressed={activeCategory === c}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pb-28 pt-5 @[40rem]:px-8">
        {/* ---------- headline ---------- */}
        <h1 className="text-center text-[29px] font-black leading-[1.2] @[40rem]:text-[clamp(2.75rem,4.5cqw,4.25rem)]">
          كل يومك، في شبكة واحدة
        </h1>
        <p className="mt-1.5 text-center text-sm font-bold" style={{ color: '#9AA3B2' }}>
          {storeName} · دوس على أي بلاطة عشان تكبّر وتشوف مواصفاتها — الساعة التيتانيوم هي نجمة اليوم
        </p>

        {/* ---------- bundle card: watch + strap ---------- */}
        <section
          className="mt-6 rounded-3xl p-4"
          style={{ backgroundColor: '#1A1D23', border: '1.5px solid rgba(217,164,65,0.55)', boxShadow: '0 14px 34px rgba(0,0,0,0.4)' }}
        >
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex shrink-0 items-center">
              <SmartStoreImage slot="thumbnail" decoding="async" src={watch.imageUrl} alt={watch.name} className="h-20 w-20 rounded-2xl object-cover" loading="lazy" />
              <span className="z-10 -mr-3 flex h-8 w-8 items-center justify-center rounded-full text-lg font-black" style={{ backgroundColor: '#D9A441', color: '#101216' }}>+</span>
              <SmartStoreImage slot="thumbnail" decoding="async" src={strap.imageUrl} alt={strap.name} className="h-20 w-20 rounded-2xl object-cover" loading="lazy" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-base font-black">
                <Sparkles className="h-4 w-4" style={{ color: '#D9A441' }} />
                باقة مِحور: الساعة + الحزام الجلدي
              </p>
              <p className="mt-0.5 text-xs font-bold leading-relaxed" style={{ color: '#9AA3B2' }}>
                ساعة التيتانيوم الكرونو {formatPrice(MIHWAR_CONFIG.watchPrice)} + حزام جلد طبيعي {formatPrice(MIHWAR_CONFIG.strapPrice)} ={' '}
                <span className="line-through opacity-70">{formatPrice(listTotal)}</span>
                {' '}— الباقة {formatPrice(MIHWAR_CONFIG.bundlePrice)}، وفّر {formatPrice(bundleSave)}
              </p>
              <p className="mt-1 text-xs font-black" style={{ color: '#E8C47C' }}>
                <Zap className="ml-1 inline h-3.5 w-3.5" />
                ادفع مسبقاً (إنستا باي / فودافون كاش) وخد الباقة بـ {formatPrice(prepaidPrice(MIHWAR_CONFIG.bundlePrice, MIHWAR_CONFIG.prepaidDiscountPct))} — وفّر {formatPrice(MIHWAR_CONFIG.bundlePrice - prepaidPrice(MIHWAR_CONFIG.bundlePrice, MIHWAR_CONFIG.prepaidDiscountPct))} إضافية
              </p>
            </div>
          </div>

          {/* bundle toggle */}
          <div
            className="relative mt-4 grid w-full grid-cols-2 rounded-full p-1"
            style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}
            role="tablist"
            aria-label="اختيار الباقة"
          >
            <span
              className="absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full transition-all duration-300"
              style={{
                backgroundColor: '#D9A441',
                insetInlineStart: bundleOn ? '4px' : 'calc(50% + 0px)',
              }}
            />
            <button
              type="button"
              role="tab"
              aria-selected={bundleOn}
              onClick={() => setBundleOn(true)}
              className="relative z-10 rounded-full py-2.5 text-sm font-black transition-colors"
              style={{ color: bundleOn ? '#101216' : '#F2F3F5' }}
            >
              الباقة كاملة · {formatPrice(MIHWAR_CONFIG.bundlePrice)}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!bundleOn}
              onClick={() => setBundleOn(false)}
              className="relative z-10 rounded-full py-2.5 text-sm font-black transition-colors"
              style={{ color: bundleOn ? '#F2F3F5' : '#101216' }}
            >
              الساعة فقط · {formatPrice(MIHWAR_CONFIG.watchPrice)}
            </button>
          </div>
          <p className="mt-2 text-center text-[11px] font-bold" style={{ color: '#9AA3B2' }}>
            الساعة لوحدها بالدفع المسبق: {formatPrice(watchPrepaid)} بدل {formatPrice(MIHWAR_CONFIG.watchPrice)} (وفّر {formatPrice(MIHWAR_CONFIG.watchPrice - watchPrepaid)})
          </p>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="mt-3 w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black shadow-lg transition-transform active:scale-95"
            style={{ backgroundColor: accent, color: onAccText }}
          >
            اطلب {bundleOn ? 'الباقة' : 'الساعة'} الآن — <CountUp value={payableTotal} format={formatPrice} />
          </button>
          <p className="mt-2 flex items-center justify-center gap-1 text-center text-[11px] font-bold" style={{ color: '#9AA3B2' }}>
            <Truck className="h-3.5 w-3.5" />
            {freeShipping ? 'شحن مجاني — طلبك فوق 2,000 ج.م' : `الشحن: ${formatPrice(shippingFee)} — الشحن مجاني فوق ${formatPrice(shipThreshold)}`}
          </p>
        </section>

        {/* ---------- morphing bento grid ---------- */}
        <section className="mt-6">
          <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
            <LayoutGrid className="h-5 w-5" style={{ color: '#D9A441' }} />
            شبكة مِحور — دوس على أي بلاطة عشان تكبّرها
          </h2>
          <div className={isMobile ? 'mt-3 flex flex-col gap-3' : 'mt-3 grid grid-cols-3 gap-3'}>
            {renderTile(heroTile, true)}
            {visibleTiles.map((p) => renderTile(p, false))}
          </div>
          {visibleTiles.length === 0 && (
            <p className="mt-4 rounded-2xl p-4 text-center text-sm font-bold" style={{ backgroundColor: '#1A1D23', color: '#9AA3B2' }}>
              لا توجد منتجات في هذا التصنيف بعد
            </p>
          )}
        </section>

        {/* ---------- shared cart summary ---------- */}
        {cart.length > 0 && (
          <section className="mt-8 rounded-3xl p-4" style={{ backgroundColor: '#1A1D23', border: '1px solid rgba(255,255,255,0.09)' }}>
            <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
              <ShoppingBag className="h-5 w-5" style={{ color: '#D9A441' }} />
              سلتك ({cartCount} {cartCount === 1 ? 'قطعة' : 'قطع'})
            </h2>
            <ul className="mt-3 space-y-2">
              {cart.map((item, i) => (
                <li key={`${item.id}-${i}`} className="flex items-center gap-2.5 rounded-2xl p-2" style={{ backgroundColor: 'rgba(255,255,255,0.04)' }}>
                  {item.imageUrl && (
                    <SmartStoreImage slot="thumbnail" decoding="async" src={item.imageUrl} alt={item.name} className="h-12 w-12 shrink-0 rounded-xl object-cover" loading="lazy" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black">{item.name}</p>
                    <p className="text-xs font-bold" style={{ color: '#9AA3B2' }}>{formatPrice(item.price)} للقطعة</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onUpdateQty(i, -1)}
                      className="flex h-8 w-8 items-center justify-center rounded-full border"
                      style={{ borderColor: 'rgba(255,255,255,0.25)', color: '#F2F3F5' }}
                      aria-label="تقليل الكمية"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-6 text-center text-sm font-black">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => onUpdateQty(i, 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-full"
                      style={{ backgroundColor: '#D9A441', color: '#101216' }}
                      aria-label="زيادة الكمية"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveFromCart(i)}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-red-400/40 text-red-400"
                      aria-label={st('حذف من السلة')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center justify-between border-t pt-3 text-sm font-bold" style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
              <span style={{ color: '#9AA3B2' }}>إجمالي السلة</span>
              <span className="text-base font-black" style={{ color: '#D9A441' }}>
                <CountUp value={grandTotal} format={formatPrice} />
              </span>
            </div>
            <p className="mt-1 text-[11px] font-bold" style={{ color: '#9AA3B2' }}>
              المجموع الفرعي {formatPrice(cartSubtotal)} + الشحن {formatPrice(shippingFee)} — إتمام طلب السلة يتم من صفحة المتجر الرئيسية
            </p>
          </section>
        )}
      </main>

      {/* ---------- mobile pinned dock ---------- */}
      {isMobile && !drawerOpen && (
        <div className="mihwar-glass fixed inset-x-0 bottom-0 z-40 border-t px-3 py-2.5" style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
          <div className="mx-auto flex w-full max-w-xl items-center gap-2">
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[11px] font-black" style={{ color: '#E8C47C' }}>
                {bundleOn ? `الباقة · وفّر ${formatPrice(bundleSave)}` : 'الساعة فقط'} · شحن مجاني
              </p>
              <p className="text-base font-black">
                <CountUp value={payableTotal} format={formatPrice} />
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="shrink-0 rounded-full px-5 py-3 text-sm font-black shadow-lg transition-transform active:scale-95"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              اطلب الآن ←
            </button>
          </div>
        </div>
      )}

      {/* ---------- checkout drawer ---------- */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="إتمام الطلب">
          <button
            type="button"
            aria-label={st('إغلاق')}
            onClick={closeDrawer}
            className="absolute inset-0 bg-black/60"
          />
          <div
            className={`absolute overflow-y-auto ${
              isMobile
                ? 'mihwar-sheet inset-x-0 bottom-0 max-h-[92vh] rounded-t-3xl p-4'
                : 'mihwar-drawer top-0 bottom-0 left-0 w-[min(430px,94vw)] p-5 shadow-2xl'
            }`}
            style={{ backgroundColor: '#17191E', color: '#F2F3F5' }}
          >
            {doneId ? (
              /* ---------- receipt ---------- */
              <div className="space-y-3 text-center">
                <BadgeCheck className="mx-auto h-12 w-12" style={{ color: '#D9A441' }} />
                <p className="text-lg font-black">تم استلام طلبك بنجاح</p>
                <p className="text-sm font-bold" style={{ color: '#9AA3B2' }}>
                  شكراً لطلبك من {storeName}
                </p>
                <p className="rounded-2xl px-3 py-2 text-sm font-black" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>
                  رقم الطلب: <span dir="ltr">{doneId}</span>
                </p>
                {prepaid && (
                  <p className="rounded-2xl px-3 py-2 text-xs font-black leading-relaxed" style={{ backgroundColor: 'rgba(217,164,65,0.18)', color: '#E8C47C' }}>
                    تم الدفع مسبقاً ({prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش'}) — أرسل صورة الإيصال على واتساب لتأكيد الشحن بأولوية
                  </p>
                )}
                <div className="rounded-2xl p-3 text-right" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>
                  <p className="flex items-center gap-1 text-sm font-black" style={{ color: '#E8C47C' }}>
                    <Timer className="h-4 w-4" /> قبل ما توصلك الساعة
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pr-5 text-xs font-bold leading-relaxed" style={{ color: '#C6CDD8' }}>
                    <li>ركّب الحزام الجلدي: فك القفل السريع، ثبّت الحزام الجديد، واسمع التكة</li>
                    <li>اضبط الوقت والتاريخ من التاج — الكرونو يشتغل بالزر العلوي</li>
                    <li>تجنّب الماء الساخن والبخار رغم مقاومة الماء 10 ATM</li>
                  </ul>
                </div>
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
                  style={{ borderColor: 'rgba(255,255,255,0.25)', color: '#F2F3F5' }}
                >
                  العودة للمتجر
                </button>
              </div>
            ) : (
              /* ---------- checkout form ---------- */
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-[22px] font-black @[40rem]:text-[28px]">إتمام طلب {bundleOn ? 'الباقة' : 'الساعة'}</h2>
                  <button
                    type="button"
                    onClick={closeDrawer}
                    className="flex h-8 w-8 items-center justify-center rounded-full"
                    style={{ backgroundColor: 'rgba(255,255,255,0.08)', color: '#F2F3F5' }}
                    aria-label={st('إغلاق')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* order summary */}
                <div className="mt-3 rounded-2xl p-3" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>
                  <div className="flex items-center gap-2">
                    <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={watch.imageUrl} alt={watch.name} className="h-12 w-12 rounded-xl object-cover" />
                    {bundleOn && strap && (
                      <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={strap.imageUrl} alt={strap.name} className="h-12 w-12 rounded-xl object-cover" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-black">
                        {bundleOn ? 'باقة مِحور: الساعة + الحزام الجلدي' : 'ساعة مِحور التيتانيوم الكرونو'}
                      </p>
                      <p className="text-[11px] font-bold" style={{ color: '#9AA3B2' }}>
                        {bundleOn ? 'ساعة + حزام جلد طبيعي' : 'الساعة فقط — أضف الحزام من الشبكة'}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {bundleOn && (
                      <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(217,164,65,0.2)', color: '#E8C47C' }}>
                        خصم الباقة — وفّرت {formatPrice(bundleSave)}
                      </span>
                    )}
                    {freeShipping && (
                      <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(255,255,255,0.08)', color: '#F2F3F5' }}>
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
                    className="w-full rounded-2xl border-2 p-3 text-right transition-all"
                    style={
                      payment === 'cod'
                        ? { borderColor: '#D9A441', backgroundColor: 'rgba(255,255,255,0.07)' }
                        : { borderColor: 'rgba(255,255,255,0.14)', backgroundColor: 'rgba(255,255,255,0.03)' }
                    }
                    aria-pressed={payment === 'cod'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">الدفع عند الاستلام</span>
                      <span className="text-sm font-black" style={{ color: '#E8C47C' }}>
                        {formatPrice(payableTotal)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-bold" style={{ color: '#9AA3B2' }}>
                      ادفع عند وصول طلبك — بدون أي تحويل مسبق
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayment('prepaid')}
                    className="w-full rounded-2xl border-2 p-3 text-right transition-all"
                    style={
                      payment === 'prepaid'
                        ? { borderColor: '#D9A441', backgroundColor: 'rgba(255,255,255,0.07)' }
                        : { borderColor: 'rgba(255,255,255,0.14)', backgroundColor: 'rgba(255,255,255,0.03)' }
                    }
                    aria-pressed={payment === 'prepaid'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">إنستا باي / فودافون كاش — خصم 5%</span>
                      <span className="text-sm font-black" style={{ color: '#E8C47C' }}>
                        <CountUp value={prepaidPrice(baseTotal, MIHWAR_CONFIG.prepaidDiscountPct) + shipping} format={formatPrice} />
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-black" style={{ color: '#E8C47C' }}>
                      وفّر {formatPrice(prepaidSave)} إضافية + أولوية شحن
                    </span>
                  </button>

                  {payment === 'prepaid' && (
                    <div className="rounded-2xl p-3" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>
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
                                ? { backgroundColor: '#D9A441', color: '#101216' }
                                : { backgroundColor: 'rgba(255,255,255,0.08)', color: '#F2F3F5' }
                            }
                            aria-pressed={prepaidMethod === m.id}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5" style={{ borderColor: 'rgba(255,255,255,0.2)' }}>
                        <span className="text-sm font-black tracking-wide" dir="ltr">{prepaidNumber}</span>
                        <button
                          type="button"
                          onClick={() => copyNumber(prepaidNumber)}
                          className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black transition-transform active:scale-95"
                          style={{ backgroundColor: '#D9A441', color: '#101216' }}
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
                      <p className="mt-1.5 text-[11px] font-bold" style={{ color: '#9AA3B2' }}>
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
                      className="mt-1 w-full rounded-xl border border-white/20 bg-white/10 p-2.5 font-bold text-white placeholder:text-white/40"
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
                      className="mt-1 w-full rounded-xl border border-white/20 bg-white/10 p-2.5 text-left font-bold text-white placeholder:text-white/40"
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
                        theme="dark"
                        aria-label="المحافظة"
                        menuFontFamily="var(--store-font-family, inherit)"
                        accentColor={accent}
                        className="mt-1 w-full rounded-xl border border-white/20 bg-white/10 p-2.5 font-bold text-white"
                      />
                    </label>
                    <label className="block text-xs font-bold" {...checkoutA11y.labelProps('address')}>
                      العنوان بالتفصيل
                      <input
                        type="text"
                        value={address} {...checkoutA11y.fieldProps('address')}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="الشارع، المبنى، الشقة"
                        className="mt-1 w-full rounded-xl border border-white/20 bg-white/10 p-2.5 font-bold text-white placeholder:text-white/40"
                      />
                      {checkoutA11y.errorEl('address')}
                    </label>
                  </div>
                  <div className="flex items-center justify-between px-1 text-xs font-bold">
                    <span style={{ color: '#9AA3B2' }}>
                      الإجمالي {shipping === 0 ? '— شحن مجاني' : `+ شحن ${formatPrice(shipping)}`}:
                    </span>
                    <span className="text-base font-black" style={{ color: '#E8C47C' }}>
                      <CountUp value={payableTotal} format={formatPrice} />
                    </span>
                  </div>
                  {error && <p className="text-xs font-black text-red-400">{error}</p>}
                  <button
                    type="submit"
                    disabled={submitting || !codTurnstileReady}
                    className="w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                    style={{ backgroundColor: accent, color: onAccText }}
                  >
                    {submitting
                      ? 'جاري إرسال الطلب...'
                      : `تأكيد الطلب الآن — ${formatPrice(payableTotal)} ج.م ←`}
                  </button>
                  <p className="flex items-center justify-center gap-1 text-center text-[11px] font-bold" style={{ color: '#9AA3B2' }}>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    ✓ معاينة قبل الدفع • ✓ ضمان استبدال سنة كاملة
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
