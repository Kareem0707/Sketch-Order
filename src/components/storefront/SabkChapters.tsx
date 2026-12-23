// SabkChapters — سَبْك // SABK (aluminum luggage flagship).
//
// "الشنطة الألمنيوم": the client picks a finish (liquid silver /
// smoked black / titanium) + a size (55cm cabin / 70cm), walks the
// 4 feature chapters (material / locks / wheels / interior) on a
// camera macro-zoom stage, and checks out in one step — single cabin
// or the full travel set (55 + 70cm). Prices (verified anchors):
// cabin 55cm 6,450 → prepaid −5% → 6,127, save 323; 70cm 7,050 →
// prepaid 6,697, save 353; full set 11,900 (list 13,500, save 1,600)
// → prepaid −5% → 11,305. The 70cm has no separate product entry:
// its price lives in SABK_CONFIG.sizes and the set's second line
// reuses the selected cabin product with size '70سم' (see submit()).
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
// PHOTO GAP (2026-12-10, verified first-hand): no clean silver
// aluminum-suitcase photo exists on reachable Unsplash — the only true
// suitcase found (photo-1565026057447) is an Off-White branded design
// and was rejected. The 3 cabin finishes therefore stand on verified
// travel-mood shots (wing / landing / flat-lay) until Kareem supplies
// real client photos; see /tmp/b16/sabk-data.txt photo report.

import React, { useMemo, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  BadgeCheck,
  Briefcase,
  Check,
  ChevronDown,
  Copy,
  Layers,
  Lock,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  Weight,
  X,
  ZoomIn,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { SABK_CONFIG, prepaidPrice, type BundleResult } from '../templateFeatures';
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
export interface SabkChaptersProps {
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


const CHAPTER_ICONS = {
  material: Package,
  locks: Lock,
  wheels: Truck,
  interior: Layers,
} as const;

export const SabkChapters: React.FC<SabkChaptersProps> = (props) => {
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

  // --- configurator state (all hooks at the top) ---
  const [finishId, setFinishId] = useState(SABK_CONFIG.finishes[0].id);
  const [sizeId, setSizeId] = useState(SABK_CONFIG.sizes[0].id);
  const [chapterId, setChapterId] = useState(SABK_CONFIG.chapters[0].id);
  /** Macro-zoom level on the stage (1 = full case, 3 = macro). */
  const [zoom, setZoom] = useState(1);
  const [focus, setFocus] = useState({ x: 50, y: 50 });
  const [setOn, setSetOn] = useState(false);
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

  const finish = useMemo(
    () => SABK_CONFIG.finishes.find((f) => f.id === finishId) ?? SABK_CONFIG.finishes[0],
    [finishId],
  );
  const size = useMemo(
    () => SABK_CONFIG.sizes.find((s) => s.id === sizeId) ?? SABK_CONFIG.sizes[0],
    [sizeId],
  );
  const chapter = useMemo(
    () => SABK_CONFIG.chapters.find((c) => c.id === chapterId) ?? SABK_CONFIG.chapters[0],
    [chapterId],
  );
  const cabin = useMemo(() => findProduct(finish.productId), [findProduct, finish]);
  const extraProducts = useMemo(
    () => SABK_CONFIG.extraIds.map(findProduct).filter(Boolean),
    [findProduct],
  );

  // --- totals: set bundle first, then prepaid −5% on the whole order ---
  const baseTotal = setOn ? SABK_CONFIG.setPrice : size.price;
  const listTotal = setOn ? SABK_CONFIG.setListPrice : size.price;
  const bundleSave = listTotal - baseTotal;
  const prepaid = payment === 'prepaid';
  const finalTotal = prepaid
    ? prepaidPrice(baseTotal, SABK_CONFIG.prepaidDiscountPct)
    : baseTotal;
  const prepaidSave = prepaid ? baseTotal - finalTotal : 0;
  const totalSave = listTotal - finalTotal;
  const threshold = freeShipThreshold ?? SABK_CONFIG.freeShipThreshold;
  const shipping = baseTotal >= threshold ? 0 : shippingFee;
  const payableTotal = finalTotal + shipping;

  const discountNote = useMemo(() => {
    const parts: string[] = [];
    if (setOn) {
      parts.push(`طقم السفر الكامل (55 + 70 سم) (−${bundleSave} ج.م)`);
    }
    if (prepaid) {
      const methodLabel = prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
      parts.push(
        `دفع مسبق ${methodLabel} (-5%): وفّر ${prepaidSave} ج.م — الإيصال واتساب`,
      );
    }
    return parts.length > 0 ? parts.join(' + ') : undefined;
  }, [setOn, bundleSave, prepaid, prepaidMethod, prepaidSave]);

  const prepaidNumber = prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;

  // --- handlers ---
  const selectChapter = (id: string) => {
    const c = SABK_CONFIG.chapters.find((ch) => ch.id === id);
    if (!c) return;
    setChapterId(id);
    setZoom(c.zoom);
    setFocus({ x: c.focusX, y: c.focusY });
  };

  const setManualZoom = (z: number) => {
    setZoom(z);
    setFocus({ x: 50, y: 50 });
  };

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
    if (submitting || !cabin) return;
    const digits = phone.replace(/\D/g, '');
    if (!checkoutA11y.validate({ name, phone, address })) return;
    if (!name.trim() || digits.length < 10 || !address.trim()) {
      setError('أكمل الاسم ورقم موبايل صحيح (10 أرقام على الأقل) والعنوان بالتفصيل');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const size55 = SABK_CONFIG.sizes.find((s) => s.id === '55') ?? SABK_CONFIG.sizes[0];
      const size70 = SABK_CONFIG.sizes.find((s) => s.id === '70') ?? SABK_CONFIG.sizes[1];
      const lines: CodLineInput[] = setOn
        ? [
            {
              product: cabin,
              size: '55سم',
              color: finish.labelAr,
              qty: 1,
              unitPrice: size55.price,
            },
            {
              product: cabin,
              size: '70سم',
              color: finish.labelAr,
              qty: 1,
              unitPrice: size70.price,
            },
          ]
        : [
            {
              product: cabin,
              size: `${size.id}سم`,
              color: finish.labelAr,
              qty: 1,
              unitPrice: size.price,
            },
          ];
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

  if (products.length === 0 || !cabin) return null;

  const orderLabel = setOn
    ? `طقم السفر الكامل — ${finish.labelAr}`
    : `كابينة ${size.id} سم — ${finish.labelAr}`;

  return (
    <div
      dir="rtl"
      className="@container sabk-root w-full overflow-x-clip"
      style={{ backgroundColor: '#ECEEF0', color: '#14161A' }}
    >
      <style>{`
        .sabk-glass { background: rgba(255,255,255,0.72); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
        .sabk-card { background: rgba(255,255,255,0.82); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border: 1px solid rgba(20,22,26,0.08); box-shadow: 0 10px 30px rgba(20,22,26,0.10); }
        .sabk-stage-img { transition: transform 0.45s ease; will-change: transform; }
        .sabk-drawer { animation: sabk-slide-in 0.28s ease-out; }
        .sabk-sheet { animation: sabk-sheet-up 0.3s ease-out; }
        .sabk-chapter-active { box-shadow: 0 0 0 2px #232A31 inset; }
        @keyframes sabk-slide-in { from { transform: translateX(-24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes sabk-sheet-up { from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .sabk-drawer, .sabk-sheet, .sabk-stage-img { animation: none; transition: none; }
          * { transition-duration: 0.01ms !important; }
        }
      `}</style>

      {/* ---------- floating brushed-aluminum header ---------- */}
      <header
        className="sabk-glass sticky top-0 z-30 w-full border-b"
        style={{ borderColor: 'rgba(20,22,26,0.10)' }}
      >
        <div className="mx-auto w-full max-w-[1380px] px-4 py-3 @[40rem]:px-8">
          <div className="flex flex-wrap items-center gap-2">
            <MerchantLogoMark size={34} />
            <div className="flex items-center gap-2" data-paradigm-wordmark>
              <span
                className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: '#232A31' }}
              >
                <Briefcase className="h-5 w-5" />
              </span>
              <div className="leading-tight">
                <p className="text-lg font-black">
                  سَبْك <span className="text-xs font-bold tracking-widest" style={{ color: '#5B6B7A' }}>// SABK</span>
                  <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: '#5B7C99' }} />
                </p>
                <p className="text-[11px] font-bold" style={{ color: '#5B6B7A' }}>شنطة ألمنيوم — صُنعت لتسافر معك عمراً</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="mr-auto flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-black text-white shadow-md transition-transform active:scale-95"
              style={{ backgroundColor: '#232A31', color: onAccText }}
            >
              <ShoppingBag className="h-4 w-4" />
              {orderLabel}
            </button>
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="rounded-full border px-3 py-2 text-xs font-black transition-colors"
                style={{ borderColor: 'rgba(20,22,26,0.25)', color: '#232A31' }}
              >
                المتجر
              </button>
            )}
          </div>

          {/* finish selector */}
          <div className="mt-3">
            <p className="mb-1.5 flex items-center gap-1 text-[11px] font-black" style={{ color: '#5B6B7A' }}>
              <Package className="h-3.5 w-3.5" /> التشطيب — ألمنيوم أنودايزد
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SABK_CONFIG.finishes.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFinishId(f.id)}
                  className="flex items-center gap-2 rounded-full py-1.5 pl-3.5 pr-2 text-xs font-black transition-all"
                  style={
                    finishId === f.id
                      ? { backgroundColor: '#232A31', color: onAccText }
                      : { backgroundColor: 'rgba(255,255,255,0.85)', color: '#14161A', border: '1px solid rgba(20,22,26,0.18)' }
                  }
                  aria-pressed={finishId === f.id}
                >
                  <span
                    className="h-5 w-5 rounded-full border border-black/20"
                    style={{ backgroundColor: f.swatch }}
                  />
                  {f.labelAr}
                </button>
              ))}
            </div>
          </div>

          {/* size selector */}
          <div className="mt-2.5">
            <p className="mb-1.5 flex items-center gap-1 text-[11px] font-black" style={{ color: '#5B6B7A' }}>
              <Ruler className="h-3.5 w-3.5" /> المقاس
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SABK_CONFIG.sizes.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSizeId(s.id);
                    setSetOn(false);
                  }}
                  className="rounded-full px-3.5 py-1.5 text-xs font-black transition-all"
                  style={
                    sizeId === s.id && !setOn
                      ? { backgroundColor: '#5B7C99', color: '#FFFFFF' }
                      : { backgroundColor: 'rgba(255,255,255,0.85)', color: '#14161A', border: '1px solid rgba(20,22,26,0.18)' }
                  }
                  aria-pressed={sizeId === s.id && !setOn}
                >
                  {s.labelAr} — {formatPrice(s.price)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pb-28 pt-5 @[40rem]:px-8">
        <h1 className="text-center text-[29px] font-black leading-[1.2] @[40rem]:text-[clamp(2.75rem,4.5cqw,4.25rem)]">
          سَبْك كابينة {size.id} سم — {finish.labelAr}
        </h1>
        <p className="mt-1.5 text-center text-sm font-bold" style={{ color: '#5B6B7A' }}>
          {storeName} · هيكل ألمنيوم أحادي، قفلان TSA، عجلات 360° صامتة — ضمان 5 سنوات
        </p>

        {/* ---------- camera macro-zoom stage ---------- */}
        <section className="sabk-card mt-5 overflow-hidden rounded-3xl">
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#D8DDE2] @[40rem]:aspect-[16/9]">
            <SmartStoreImage
              src={cabin.imageUrl}
              alt={cabin.name}
              className="sabk-stage-img h-full w-full object-cover"
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: `${focus.x}% ${focus.y}%`,
              }}
            />
            <span
              className="absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-black text-white"
              style={{ backgroundColor: 'rgba(20,22,26,0.75)' }}
            >
              {chapter.titleAr} · تكبير {zoom}×
            </span>
            <span
              className="absolute bottom-3 right-3 rounded-full px-2.5 py-1 text-[11px] font-black"
              style={{ backgroundColor: 'rgba(255,255,255,0.85)', color: '#232A31' }}
            >
              {size.dims} · {size.weight} · {size.capacity}
            </span>
            <div className="absolute bottom-3 left-3 flex gap-1.5">
              {[1, 2, 3].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setManualZoom(z)}
                  className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black transition-all"
                  style={
                    zoom === z
                      ? { backgroundColor: '#232A31', color: onAccText }
                      : { backgroundColor: 'rgba(255,255,255,0.85)', color: '#14161A' }
                  }
                  aria-pressed={zoom === z}
                >
                  <ZoomIn className="h-3.5 w-3.5" /> {z}×
                </button>
              ))}
            </div>
          </div>

          {/* chapters */}
          <div className={isMobile ? 'flex flex-col gap-2 p-3' : 'grid grid-cols-4 gap-2 p-3'}>
            {SABK_CONFIG.chapters.map((c) => {
              const Icon = CHAPTER_ICONS[c.id as keyof typeof CHAPTER_ICONS] ?? Package;
              const active = chapterId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => selectChapter(c.id)}
                  className={`rounded-2xl p-3 text-right transition-all ${active ? 'sabk-chapter-active' : ''}`}
                  style={
                    active
                      ? { backgroundColor: '#232A31', color: '#FFFFFF' }
                      : { backgroundColor: 'rgba(20,22,26,0.05)', color: '#14161A' }
                  }
                  aria-pressed={active}
                >
                  <span className="flex items-center gap-1.5 text-sm font-black">
                    <Icon className="h-4 w-4" /> {c.titleAr}
                  </span>
                  <span className="mt-1 block text-[11px] font-bold leading-relaxed opacity-80">
                    {c.descAr}
                  </span>
                </button>
              );
            })}
          </div>

          {/* active chapter specs */}
          <div className="border-t px-4 py-3" style={{ borderColor: 'rgba(20,22,26,0.08)' }}>
            <p className="flex items-center gap-1.5 text-sm font-black">
              <Weight className="h-4 w-4" style={{ color: '#5B7C99' }} />
              {chapter.titleAr} — التفاصيل
            </p>
            <ul className="mt-2 grid grid-cols-1 gap-1.5 @[40rem]:grid-cols-2">
              {chapter.specs.map((s) => (
                <li key={s} className="flex items-start gap-1.5 text-xs font-bold leading-relaxed">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: '#5B7C99' }} />
                  {s}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------- totals ---------- */}
        <section className="sabk-card mx-auto mt-6 w-full max-w-2xl rounded-3xl p-4">
          <div className="flex items-center justify-between text-sm font-bold">
            <span style={{ color: '#5B6B7A' }}>
              {setOn ? 'طقم السفر الكامل (55 + 70 سم)' : `كابينة ${size.id} سم — ${finish.labelAr}`}
            </span>
            <span className="line-through opacity-60">{formatPrice(listTotal)}</span>
          </div>
          {bundleSave > 0 && (
            <div className="mt-1.5 flex items-center justify-between text-sm font-bold">
              <span style={{ color: '#5B6B7A' }}>خصم الطقم</span>
              <span style={{ color: '#232A31' }}>− {formatPrice(bundleSave)}</span>
            </div>
          )}
          {prepaid && (
            <div className="mt-1.5 flex items-center justify-between text-sm font-bold">
              <span style={{ color: '#5B6B7A' }}>خصم الدفع المسبق 5%</span>
              <span style={{ color: '#232A31' }}>− {formatPrice(prepaidSave)}</span>
            </div>
          )}
          <div className="mt-2 flex items-center justify-between border-t pt-2.5" style={{ borderColor: 'rgba(20,22,26,0.12)' }}>
            <span className="text-sm font-black">الإجمالي</span>
            <span className="text-xl font-black" style={{ color: '#232A31' }}>
              <CountUp value={finalTotal} format={formatPrice} />
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="flex items-center gap-1 rounded-full px-2.5 py-1" style={{ backgroundColor: 'rgba(91,124,153,0.25)', color: '#232A31' }}>
              <BadgeCheck className="h-3.5 w-3.5" /> وفّرت {formatPrice(totalSave)}
            </span>
            <span className="flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1" style={{ color: '#5B6B7A' }}>
              <Truck className="h-3.5 w-3.5" />
              {shipping === 0 ? 'شحن مجاني' : `الشحن: ${formatPrice(shippingFee)}`}
            </span>
            <span className="flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1" style={{ color: '#5B6B7A' }}>
              <ShieldCheck className="h-3.5 w-3.5" /> ضمان 5 سنوات
            </span>
          </div>
          {!isMobile && (
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="mt-4 w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black text-white shadow-lg transition-transform active:scale-95"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              اطلب الآن — <CountUp value={payableTotal} format={formatPrice} />
            </button>
          )}
        </section>

        {/* ---------- travel-set bundle card ---------- */}
        <section className="sabk-card mx-auto mt-4 flex w-full max-w-2xl items-center gap-3 rounded-3xl p-3">
          <span
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-white"
            style={{ backgroundColor: '#5B7C99' }}
          >
            <Briefcase className="h-8 w-8" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black">طقم السفر الكامل — 55 + 70 سم</p>
            <p className="text-[11px] font-bold leading-relaxed" style={{ color: '#5B6B7A' }}>
              الكابينة + الكبيرة بنفس التشطيب ({finish.labelAr}) — وفّر 1,600 ج.م عن شرائهما منفردين
            </p>
            <p className="mt-0.5 text-sm font-black" style={{ color: '#232A31' }}>
              {formatPrice(SABK_CONFIG.setPrice)}
              <span className="mr-2 text-xs font-bold line-through opacity-60">
                {formatPrice(SABK_CONFIG.setListPrice)}
              </span>
              <span className="mr-2 text-xs font-black" style={{ color: '#5B7C99' }}>
                مسبقاً: {formatPrice(prepaidPrice(SABK_CONFIG.setPrice, SABK_CONFIG.prepaidDiscountPct))}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSetOn((v) => !v)}
            className="flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-black transition-all active:scale-95"
            style={
              setOn
                ? { backgroundColor: '#232A31', color: onAccText }
                : { backgroundColor: 'rgba(255,255,255,0.9)', color: '#232A31', border: '1.5px solid rgba(20,22,26,0.35)' }
            }
            aria-pressed={setOn}
          >
            {setOn ? (
              <>
                <Check className="h-4 w-4" /> الطقم مختار
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" /> اختر الطقم
              </>
            )}
          </button>
        </section>

        {/* ---------- extra store products (shared cart) ---------- */}
        <section className="mx-auto mt-8 w-full max-w-[1380px]">
          <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
            <Package className="h-5 w-5" style={{ color: '#232A31' }} />
            أكمل عدة سفرك
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 @[40rem]:grid-cols-3">
            {extraProducts.map((p) => {
              const ci = cartIndexOf(p.id);
              const inCart = ci >= 0;
              return (
                <article key={p.id} className="sabk-card rounded-3xl p-3">
                  <SmartStoreImage decoding="async" src={p.imageUrl} alt={p.name} className="h-36 w-full rounded-2xl object-cover" loading="lazy" />
                  <h3 className="mt-2 text-sm font-black leading-snug">{p.name}</h3>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-sm font-black" style={{ color: '#232A31' }}>{formatPrice(p.price)}</span>
                    {inCart ? (
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full border"
                          style={{ borderColor: 'rgba(20,22,26,0.3)', color: '#232A31' }}
                          aria-label="تقليل الكمية"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-6 text-center text-sm font-black">{cart[ci].quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: '#232A31', color: onAccText }}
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
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddToCart(p)}
                        className="flex items-center gap-1 rounded-full px-3.5 py-2 text-xs font-black text-white transition-transform active:scale-95"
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
        </section>
      </main>

      {/* ---------- mobile pinned dock ---------- */}
      {isMobile && !drawerOpen && (
        <div className="sabk-glass fixed inset-x-0 bottom-0 z-40 border-t px-3 py-2.5" style={{ borderColor: 'rgba(20,22,26,0.12)' }}>
          <div className="mx-auto flex w-full max-w-xl items-center gap-2">
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[11px] font-black" style={{ color: '#232A31' }}>
                وفّرت {formatPrice(totalSave)}{shipping === 0 ? ' · شحن مجاني' : ''}
              </p>
              <p className="text-base font-black">
                <CountUp value={payableTotal} format={formatPrice} />
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="shrink-0 rounded-full px-5 py-3 text-sm font-black text-white shadow-lg transition-transform active:scale-95"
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
            className="absolute inset-0 bg-black/45"
          />
          <div
            className={`sabk-glass absolute overflow-y-auto ${
              isMobile
                ? 'sabk-sheet inset-x-0 bottom-0 max-h-[92vh] rounded-t-3xl p-4'
                : 'sabk-drawer top-0 bottom-0 left-0 w-[min(430px,94vw)] p-5 shadow-2xl'
            }`}
            style={{ backgroundColor: 'rgba(236,238,240,0.96)' }}
          >
            {doneId ? (
              /* ---------- receipt ---------- */
              <div className="space-y-3 text-center">
                <BadgeCheck className="mx-auto h-12 w-12" style={{ color: '#232A31' }} />
                <p className="text-lg font-black">تم استلام طلبك بنجاح</p>
                <p className="text-sm font-bold" style={{ color: '#5B6B7A' }}>
                  شكراً لطلبك من {storeName}
                </p>
                <p className="rounded-2xl bg-white/85 px-3 py-2 text-sm font-black">
                  رقم الطلب: <span dir="ltr">{doneId}</span>
                </p>
                {prepaid && (
                  <p className="rounded-2xl px-3 py-2 text-xs font-black leading-relaxed" style={{ backgroundColor: 'rgba(91,124,153,0.25)', color: '#232A31' }}>
                    تم الدفع مسبقاً ({prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش'}) — أرسل صورة الإيصال على واتساب لتأكيد الشحن بأولوية
                  </p>
                )}
                <div className="rounded-2xl bg-white/85 p-3 text-right">
                  <p className="text-sm font-black" style={{ color: '#232A31' }}>{orderLabel}</p>
                  <ul className="mt-1.5 list-disc space-y-1 pr-5 text-xs font-bold leading-relaxed" style={{ color: '#5B6B7A' }}>
                    <li>هيكل ألمنيوم 6061 — لا تسافر إلا بعد فحص العجلات والأقفال</li>
                    <li>سجّل أرقام قفلي TSA في مكان آمن قبل أول رحلة</li>
                    <li>الضمان 5 سنوات يغطي الهيكل والعجلات والمقابض</li>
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
                  style={{ borderColor: 'rgba(20,22,26,0.3)', color: '#232A31' }}
                >
                  العودة للمتجر
                </button>
              </div>
            ) : (
              /* ---------- checkout form ---------- */
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-[22px] font-black @[40rem]:text-[28px]">إتمام طلب سَبْك</h2>
                  <button
                    type="button"
                    onClick={closeDrawer}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/85"
                    style={{ color: '#232A31' }}
                    aria-label={st('إغلاق')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* order summary */}
                <div className="mt-3 rounded-2xl bg-white/85 p-3">
                  <div className="flex items-center gap-2">
                    <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={cabin.imageUrl} alt={cabin.name} className="h-12 w-12 rounded-xl object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-black">{orderLabel}</p>
                      <p className="text-[11px] font-bold" style={{ color: '#5B6B7A' }}>
                        {size.dims} · {size.weight}
                        {setOn ? ' + مقاس 70 سم بنفس التشطيب' : ''}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {bundleSave > 0 && (
                      <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(91,124,153,0.25)', color: '#232A31' }}>
                        خصم الطقم — وفّرت {formatPrice(bundleSave)}
                      </span>
                    )}
                    {shipping === 0 && (
                      <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-black" style={{ color: '#232A31' }}>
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
                        ? { borderColor: '#232A31', backgroundColor: 'rgba(255,255,255,0.9)' }
                        : { borderColor: 'rgba(20,22,26,0.15)', backgroundColor: 'rgba(255,255,255,0.55)' }
                    }
                    aria-pressed={payment === 'cod'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">الدفع عند الاستلام</span>
                      <span className="text-sm font-black" style={{ color: '#232A31' }}>
                        {formatPrice(payableTotal)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-bold" style={{ color: '#5B6B7A' }}>
                      ادفع عند وصول طلبك — بدون أي تحويل مسبق
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayment('prepaid')}
                    className="w-full rounded-2xl border-2 p-3 text-right transition-all"
                    style={
                      payment === 'prepaid'
                        ? { borderColor: '#232A31', backgroundColor: 'rgba(255,255,255,0.9)' }
                        : { borderColor: 'rgba(20,22,26,0.15)', backgroundColor: 'rgba(255,255,255,0.55)' }
                    }
                    aria-pressed={payment === 'prepaid'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">إنستا باي / فودافون كاش — خصم 5%</span>
                      <span className="text-sm font-black" style={{ color: '#232A31' }}>
                        <CountUp value={prepaidPrice(baseTotal, SABK_CONFIG.prepaidDiscountPct) + shipping} format={formatPrice} />
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-black" style={{ color: '#232A31' }}>
                      وفّر {formatPrice(prepaidSave)} إضافية + أولوية شحن
                    </span>
                  </button>

                  {payment === 'prepaid' && (
                    <div className="rounded-2xl bg-white/85 p-3">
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
                                ? { backgroundColor: '#232A31', color: onAccText }
                                : { backgroundColor: 'rgba(20,22,26,0.08)', color: '#14161A' }
                            }
                            aria-pressed={prepaidMethod === m.id}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5" style={{ borderColor: 'rgba(20,22,26,0.2)' }}>
                        <span className="text-sm font-black tracking-wide" dir="ltr">{prepaidNumber}</span>
                        <button
                          type="button"
                          onClick={() => copyNumber(prepaidNumber)}
                          className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black text-white transition-transform active:scale-95"
                          style={{ backgroundColor: '#232A31', color: onAccText }}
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
                      <p className="mt-1.5 text-[11px] font-bold" style={{ color: '#5B6B7A' }}>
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
                      className="mt-1 w-full rounded-xl border border-black/20 bg-white/85 p-2.5 font-bold"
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
                      className="mt-1 w-full rounded-xl border border-black/20 bg-white/85 p-2.5 text-left font-bold"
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
                        className="mt-1 w-full rounded-xl border border-black/20 bg-white/85 p-2.5 font-bold"
                      />
                    </label>
                    <label className="block text-xs font-bold" {...checkoutA11y.labelProps('address')}>
                      العنوان بالتفصيل
                      <input
                        type="text"
                        value={address} {...checkoutA11y.fieldProps('address')}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="الشارع، المبنى، الشقة"
                        className="mt-1 w-full rounded-xl border border-black/20 bg-white/85 p-2.5 font-bold"
                      />
                      {checkoutA11y.errorEl('address')}
                    </label>
                  </div>
                  <div className="mt-1 rounded-2xl bg-white/85 p-2.5 text-xs font-bold leading-relaxed">
                    <details>
                      <summary className="flex cursor-pointer items-center justify-between font-black">
                        <span className="flex items-center gap-1">
                          <ChevronDown className="h-3.5 w-3.5" /> {chapter.titleAr} — مواصفات سريعة
                        </span>
                        <span style={{ color: '#5B7C99' }}>عرض</span>
                      </summary>
                      <ul className="mt-2 list-disc space-y-1 pr-5" style={{ color: '#5B6B7A' }}>
                        {chapter.specs.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </details>
                  </div>
                  <div className="flex items-center justify-between px-1 text-xs font-bold">
                    <span style={{ color: '#5B6B7A' }}>
                      الإجمالي {shipping === 0 ? '— شحن مجاني' : `+ شحن ${formatPrice(shipping)}`}:
                    </span>
                    <span className="text-base font-black" style={{ color: '#232A31' }}>
                      <CountUp value={payableTotal} format={formatPrice} />
                    </span>
                  </div>
                  {error && <p className="text-xs font-black text-red-600">{error}</p>}
                  <button
                    type="submit"
                    disabled={submitting || !codTurnstileReady}
                    className="w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black text-white shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                    style={{ backgroundColor: accent, color: onAccText }}
                  >
                    {submitting
                      ? 'جاري إرسال الطلب...'
                      : `تأكيد الطلب الآن — ${formatPrice(payableTotal)} ج.م ←`}
                  </button>
                  <p className="flex items-center justify-center gap-1 text-center text-[11px] font-bold" style={{ color: '#5B6B7A' }}>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    ✓ معاينة قبل الدفع • ✓ ضمان 5 سنوات على الهيكل والعجلات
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
