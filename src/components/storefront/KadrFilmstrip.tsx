// KadrFilmstrip — كادر // KADR (men's fashion film archive).
//
// "أرشيف أفلام 35مم": the store is a contact sheet. The first 18
// products run as a horizontal 35mm filmstrip (sprocket-hole frames,
// numbered 01–18); clicking a frame opens the inspection loupe — a
// 2.5x optical magnifier that follows the pointer on desktop, and a
// tap-to-zoom 2.5x crop on mobile. Two fixed kits anchor the sale:
// NOIR 04 leather jacket + heavy tee, and INDIGO 02 selvedge denim
// jacket + heavy tee, each with a prepaid −5% price via prepaidPrice().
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
// All explicit Kadr photos are men's fashion, verified HEAD-200 +
// viewed first-hand 2026-12-10 (see /tmp/b16/kadr-data.txt).

import React, { useMemo, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  Aperture,
  BadgeCheck,
  Check,
  Copy,
  Film,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import {
  KADR_CONFIG,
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
import { webpImageUrl } from '../../utils/smart-image';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface KadrFilmstripProps {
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


/** Film notes per explicit frame (fallback: the product category). */
const FRAME_NOTES: Record<string, string> = {
  'kadr-1': 'جلد طبيعي • بطانة مبطنة • سحّاب معدني',
  'kadr-2': 'دينم سيلفدج ياباني • غسيل فاتح • خياطة مزدوجة',
  'kadr-3': 'قطن ثقيل 240جم • طبعة جرافيك • قصة مريحة',
  'kadr-4': 'قطن ثقيل 240جم • 6 ألوان • بدون طبعة',
  'kadr-5': 'صوف مخلوط • طول متوسط • جيوب مخفية',
  'kadr-6': 'تريكو قطن • ياقة عالية • ملمس ناعم',
  'kadr-7': 'قطن مبطن • جيب كنغر • قصة أوفر سايز',
  'kadr-8': 'بومبر نايلون • أساور مطاطية • خفيف',
  'kadr-9': 'دينم بياقة شيربا • دافئ • قصة كلاسيك',
  'kadr-10': 'جلد طبيعي • 8 خانات بطاقات • خياطة يدوية',
};

type OrderTarget =
  | { kind: 'kit'; kitId: string }
  | { kind: 'product'; productId: string }
  | { kind: 'cart' }
  | null;

export const KadrFilmstrip: React.FC<KadrFilmstripProps> = (props) => {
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
    onCodSubmit,
    storeName,
    onBackToHome,
  } = props;
  const isMobile = layout === 'mobile';
  const freeShipAt = props.freeShipThreshold ?? KADR_CONFIG.freeShipThreshold;

  // --- inspection + loupe state (all hooks at the top) ---
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loupe, setLoupe] = useState({ x: 50, y: 50, show: false });
  const [zoomed, setZoomed] = useState(false);
  const [filter, setFilter] = useState('الكل');
  const [activeKitId, setActiveKitId] = useState<string | null>(null);
  const [payment, setPayment] = useState<'cod' | 'prepaid'>('cod');
  const [prepaidMethod, setPrepaidMethod] = useState<'instapay' | 'vodafone'>('instapay');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [orderTarget, setOrderTarget] = useState<OrderTarget>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(GOVERNORATES[0]);
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // --- product lookups ---
  const byId = useMemo(() => {
    const map = new Map<string, CustomProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);
  const findProduct = useMemo(
    () => (id: string) => byId.get(id) ?? products[0],
    [byId, products],
  );

  const hero = useMemo(() => findProduct(KADR_CONFIG.heroProductId), [findProduct]);
  const denim = useMemo(() => findProduct(KADR_CONFIG.denimProductId), [findProduct]);
  /** The contact sheet: the first 18 products are frames 01–18. */
  const frames = useMemo(
    () => products.slice(0, KADR_CONFIG.frameCount),
    [products],
  );
  const selected = useMemo(
    () => (selectedId ? byId.get(selectedId) ?? frames[0] : frames[0]),
    [selectedId, byId, frames],
  );
  const selectedIndex = useMemo(
    () => Math.max(0, frames.findIndex((p) => p.id === selected?.id)),
    [frames, selected],
  );
  const { tabs: categories, active: activeFilter } = useMemo(
    () => deriveActiveCategories(products, { selected: filter }),
    [products, filter],
  );
  const visibleProducts = useMemo(
    () => filterByActiveCategory(products, activeFilter),
    [products, activeFilter],
  );

  // --- kit lookups ---
  const kitOf = useMemo(() => {
    const map = new Map(KADR_CONFIG.kits.map((k) => [k.id, k]));
    return (id: string | null) => (id ? map.get(id) : undefined);
  }, []);
  const activeKit = kitOf(activeKitId);

  // --- drawer order math ---
  const order = useMemo(() => {
    if (!orderTarget) return null;
    let lines: CodLineInput[] = [];
    let listTotal = 0;
    let baseTotal = 0;
    let title = '';
    if (orderTarget.kind === 'kit') {
      const kit = kitOf(orderTarget.kitId);
      if (!kit) return null;
      const jacket = findProduct(kit.jacketId);
      const tee = findProduct(kit.teeId);
      lines = [
        { product: jacket, size: '', color: '', qty: 1, unitPrice: jacket.price },
        { product: tee, size: '', color: '', qty: 1, unitPrice: tee.price },
      ];
      listTotal = jacket.price + tee.price;
      baseTotal = kit.kitPrice;
      title = kit.labelAr;
    } else if (orderTarget.kind === 'product') {
      const p = findProduct(orderTarget.productId);
      lines = [{ product: p, size: '', color: '', qty: 1, unitPrice: p.price }];
      listTotal = p.price;
      baseTotal = p.price;
      title = p.name;
    } else {
      // cart: lines at list prices, total = cart subtotal (prepaid −5% below).
      lines = cart
        .map((c) => {
          const p = byId.get(c.id);
          if (!p) return null;
          return { product: p, size: '', color: '', qty: c.quantity, unitPrice: p.price };
        })
        .filter((l): l is CodLineInput => l !== null);
      listTotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
      baseTotal = props.cartSubtotal;
      title = `سلة ${storeName} (${cart.length} ${cart.length === 1 ? 'قطعة' : 'قطع'})`;
    }
    const prepaid = payment === 'prepaid';
    const discounted = prepaid
      ? prepaidPrice(baseTotal, KADR_CONFIG.prepaidDiscountPct)
      : baseTotal;
    const prepaidSave = prepaid ? baseTotal - discounted : 0;
    const shipping = discounted >= freeShipAt ? 0 : shippingFee;
    return {
      lines,
      listTotal,
      baseTotal,
      discounted,
      prepaidSave,
      shipping,
      payableTotal: discounted + shipping,
      title,
    };
  }, [orderTarget, kitOf, findProduct, payment, cart, byId, props.cartSubtotal, freeShipAt, shippingFee, storeName]);

  const discountNote = useMemo(() => {
    if (!order || !orderTarget) return undefined;
    const parts: string[] = [];
    if (orderTarget.kind === 'kit') {
      const kit = kitOf(orderTarget.kitId);
      if (kit) parts.push(`طقم ${kit.labelAr}: وفّر ${kit.saveAmount} ج.م`);
    }
    if (payment === 'prepaid') {
      const methodLabel = prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
      parts.push(`دفع مسبق ${methodLabel} (-5%): وفّر ${order.prepaidSave} ج.م — الإيصال واتساب`);
    }
    return parts.length > 0 ? parts.join(' + ') : undefined;
  }, [order, orderTarget, kitOf, payment, prepaidMethod]);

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

  const openDrawer = (target: OrderTarget) => {
    setOrderTarget(target);
    setDoneId(null);
    setError(null);
    setDrawerOpen(true);
  };
  const closeDrawer = () => {
    setDrawerOpen(false);
    setDoneId(null);
    setError(null);
  };

  const onInspectMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setLoupe({
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
      show: true,
    });
  };

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !order) return;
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
        { lines: order.lines, total: order.payableTotal, discountNote },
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

  const frameNo = (i: number) => String(i + 1).padStart(2, '0');

  return (
    <div
      dir="rtl"
      className="@container kadr-root w-full overflow-x-clip"
      style={{ backgroundColor: '#16130F', color: '#F2EDE3' }}
    >
      <style>{`
        .kadr-sprocket { height: 10px; background-image: repeating-linear-gradient(90deg, rgba(242,237,227,0.85) 0 10px, transparent 10px 24px); background-size: 24px 10px; }
        .kadr-frame { background: #0B0908; border: 1px solid rgba(242,237,227,0.16); }
        .kadr-frame-active { border-color: #D9A441; box-shadow: 0 0 0 2px rgba(217,164,65,0.55), 0 10px 28px rgba(0,0,0,0.5); }
        .kadr-card { background: #221D16; border: 1px solid rgba(242,237,227,0.12); }
        .kadr-strip { scrollbar-width: thin; scrollbar-color: #D9A441 transparent; }
        .kadr-strip::-webkit-scrollbar { height: 6px; }
        .kadr-strip::-webkit-scrollbar-thumb { background: #D9A441; border-radius: 999px; }
        .kadr-drawer { animation: kadr-slide-in 0.28s ease-out; }
        .kadr-sheet { animation: kadr-sheet-up 0.3s ease-out; }
        @keyframes kadr-slide-in { from { transform: translateX(-24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes kadr-sheet-up { from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .kadr-drawer, .kadr-sheet { animation: none; }
          * { transition-duration: 0.01ms !important; }
        }
      `}</style>

      {/* ---------- darkroom header ---------- */}
      <header
        className="sticky top-0 z-30 w-full border-b"
        style={{ backgroundColor: 'rgba(22,19,15,0.94)', borderColor: 'rgba(242,237,227,0.12)' }}
      >
        <div className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center gap-2 px-4 py-3 @[40rem]:px-8">
          <MerchantLogoMark size={34} />
          <div className="flex items-center gap-2" data-paradigm-wordmark>
            <span
              className="flex h-10 w-10 items-center justify-center rounded-full"
              style={{ backgroundColor: '#D9A441', color: '#16130F' }}
            >
              <Aperture className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <p className="text-lg font-black">
                كادر <span className="text-xs font-bold tracking-widest" style={{ color: '#B9AE9C' }}>// KADR</span>
              </p>
              <p className="text-[11px] font-bold" style={{ color: '#B9AE9C' }}>أرشيف أزياء رجالي — فيلم 35مم</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openDrawer({ kind: 'cart' })}
            disabled={cart.length === 0}
            className="mr-auto flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-black transition-transform active:scale-95 disabled:opacity-50"
            style={{ backgroundColor: '#D9A441', color: '#16130F' }}
          >
            <ShoppingBag className="h-4 w-4" />
            السلة · {cartCount} {cartCount === 1 ? 'قطعة' : 'قطع'}
          </button>
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="rounded-full border px-3 py-2 text-xs font-black transition-colors"
              style={{ borderColor: 'rgba(242,237,227,0.25)', color: '#F2EDE3' }}
            >
              المتجر
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pb-28 pt-5 @[40rem]:px-8">
        {/* ---------- hero frame: NOIR 04 ---------- */}
        <section className="kadr-frame overflow-hidden rounded-3xl">
          <div className="kadr-sprocket" aria-hidden />
          <div className={isMobile ? 'flex flex-col' : 'grid grid-cols-2'}>
            <div className="relative">
              <SmartStoreImage slot="hero-desktop"
                src={hero.imageUrl}
                alt={hero.name}
                className="h-72 w-full object-cover object-top @[40rem]:h-96"
                loading="eager"
              />
              <span
                className="absolute top-3 right-3 rounded-full px-3 py-1 text-[11px] font-black"
                style={{ backgroundColor: '#D9A441', color: '#16130F' }}
              >
                كادر 01 — الغلاف
              </span>
              <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-3 py-1 text-[11px] font-black text-white">
                35MM · ISO 400 · f/2.8
              </span>
            </div>
            <div className="flex flex-col justify-center gap-3 p-5">
              <p className="flex items-center gap-1.5 text-xs font-black" style={{ color: '#D9A441' }}>
                <Film className="h-4 w-4" /> أرشيف كادر — شتاء 2026
              </p>
              <h1 className="text-[29px] font-black leading-[1.2] @[40rem]:text-[clamp(2.75rem,4.5cqw,4.25rem)]">{hero.name}</h1>
              <p className="text-sm font-bold leading-relaxed" style={{ color: '#B9AE9C' }}>
                جاكيت جلد طبيعي بتصميم راكب الدراجة — القصة الأيقونية في أرشيف كادر،
                بعدسة 2.5x تقدر تفحص كل غرزة قبل ما تطلب.
              </p>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black" style={{ color: '#D9A441' }}>
                  {formatPrice(hero.price)}
                </span>
                {hero.originalPrice && (
                  <span className="text-base font-bold line-through opacity-60">
                    {formatPrice(hero.originalPrice)}
                  </span>
                )}
                <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(217,164,65,0.2)', color: '#D9A441' }}>
                  وفّر {formatPrice((hero.originalPrice ?? hero.price) - hero.price)}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(hero.id);
                    document.getElementById('kadr-inspector')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  }}
                  className="flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-black transition-transform active:scale-95"
                  style={{ backgroundColor: '#F2EDE3', color: '#16130F' }}
                >
                  <ZoomIn className="h-4 w-4" /> افحص بعدسة 2.5x
                </button>
                <button
                  type="button"
                  onClick={() => openDrawer({ kind: 'product', productId: hero.id })}
                  className="flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-black text-white transition-transform active:scale-95"
                  style={{ backgroundColor: accent, color: onAccText }}
                >
                  <ShoppingBag className="h-4 w-4" /> اطلبها الآن — {formatPrice(hero.price)}
                </button>
              </div>
              <p className="text-[11px] font-bold" style={{ color: '#B9AE9C' }}>
                الدفع عند الاستلام، أو ادفع مسبقاً إنستا باي / فودافون كاش بخصم 5% —{' '}
                {formatPrice(prepaidPrice(hero.price, KADR_CONFIG.prepaidDiscountPct))}
              </p>
            </div>
          </div>
          <div className="kadr-sprocket" aria-hidden />
        </section>

        {/* ---------- contact-sheet filmstrip: frames 01–18 ---------- */}
        <section className="mt-8">
          <div className="flex items-end justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
              <Film className="h-5 w-5" style={{ color: '#D9A441' }} />
              شريط الفيلم — {KADR_CONFIG.frameCount} كادر
            </h2>
            <p className="text-[11px] font-bold" style={{ color: '#B9AE9C' }}>
              دوس على أي كادر لفحصه بالعدسة
            </p>
          </div>
          <div className="kadr-frame mt-3 overflow-hidden rounded-3xl">
            <div className="kadr-sprocket" aria-hidden />
            <div className="kadr-strip flex gap-2 overflow-x-auto px-2 py-3" style={{ scrollSnapType: 'x mandatory' }}>
              {frames.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(p.id);
                    setZoomed(false);
                    document.getElementById('kadr-inspector')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  }}
                  className={`kadr-frame w-28 shrink-0 overflow-hidden rounded-xl text-right transition-all @[40rem]:w-32 ${selected?.id === p.id ? 'kadr-frame-active' : ''}`}
                  style={{ scrollSnapAlign: 'start' }}
                  aria-pressed={selected?.id === p.id}
                  aria-label={`كادر ${frameNo(i)} — ${p.name}`}
                >
                  <SmartStoreImage decoding="async" src={p.imageUrl} alt={p.name} className="h-32 w-full object-cover @[40rem]:h-36" loading="lazy" />
                  <div className="p-1.5">
                    <p className="text-[10px] font-black" style={{ color: '#D9A441' }}>كادر {frameNo(i)}</p>
                    <p className="mt-0.5 line-clamp-1 text-[11px] font-bold leading-snug">{p.name}</p>
                    <p className="mt-0.5 text-[11px] font-black">{formatPrice(p.price)}</p>
                  </div>
                </button>
              ))}
            </div>
            <div className="kadr-sprocket" aria-hidden />
          </div>
        </section>

        {/* ---------- inspector: 2.5x loupe ---------- */}
        {selected && (
          <section id="kadr-inspector" className="kadr-card mt-6 scroll-mt-24 rounded-3xl p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
                <ZoomIn className="h-5 w-5" style={{ color: '#D9A441' }} />
                غرفة الفحص — كادر {frameNo(selectedIndex)}
              </h2>
              <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(217,164,65,0.2)', color: '#D9A441' }}>
                عدسة 2.5x
              </span>
            </div>
            <div className={isMobile ? 'mt-3 flex flex-col gap-3' : 'mt-3 grid grid-cols-2 gap-4'}>
              {/* loupe stage */}
              <div
                className="relative overflow-hidden rounded-2xl"
                onMouseMove={isMobile ? undefined : onInspectMove}
                onMouseLeave={isMobile ? undefined : () => setLoupe((l) => ({ ...l, show: false }))}
                role="img"
                aria-label={`فحص مكبّر — ${selected.name}`}
              >
                {isMobile && zoomed ? (
                  <div
                    className="h-72 w-full rounded-2xl border"
                    style={{
                      backgroundImage: `url(${webpImageUrl(selected.imageUrl, 'gallery-zoom')})`,
                      backgroundSize: `${KADR_CONFIG.loupeZoom * 100}%`,
                      backgroundPosition: '50% 30%',
                      borderColor: 'rgba(217,164,65,0.5)',
                    }}
                  />
                ) : (
                  <SmartStoreImage src={selected.imageUrl} alt={selected.name} className="h-72 w-full object-cover @[40rem]:h-80" />
                )}
                {/* desktop loupe lens */}
                {!isMobile && loupe.show && (
                  <div
                    className="pointer-events-none absolute z-10 rounded-full border-4 shadow-2xl"
                    style={{
                      width: 150,
                      height: 150,
                      left: `${loupe.x}%`,
                      top: `${loupe.y}%`,
                      transform: 'translate(-50%, -50%)',
                      borderColor: '#D9A441',
                      backgroundImage: `url(${webpImageUrl(selected.imageUrl, 'gallery-zoom')})`,
                      backgroundSize: `${KADR_CONFIG.loupeZoom * 100}%`,
                      backgroundPosition: `${loupe.x}% ${loupe.y}%`,
                      backgroundRepeat: 'no-repeat',
                    }}
                  >
                    <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-black text-white">
                      2.5x
                    </span>
                  </div>
                )}
                {!isMobile && !loupe.show && (
                  <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-3 py-1 text-[11px] font-black text-white">
                    مرّر المؤشر على الصورة للتكبير 2.5x
                  </span>
                )}
              </div>
              {/* inspector meta */}
              <div className="flex flex-col gap-2.5">
                <p className="text-[11px] font-black" style={{ color: '#D9A441' }}>
                  كادر {frameNo(selectedIndex)} / {KADR_CONFIG.frameCount} · {selected.category}
                </p>
                <h3 className="text-xl font-black leading-snug">{selected.name}</h3>
                <p className="text-sm font-bold leading-relaxed" style={{ color: '#B9AE9C' }}>
                  {FRAME_NOTES[selected.id] ?? selected.description ?? selected.category}
                </p>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-black" style={{ color: '#D9A441' }}>{formatPrice(selected.price)}</span>
                  {selected.originalPrice && (
                    <span className="font-bold line-through opacity-60">{formatPrice(selected.originalPrice)}</span>
                  )}
                </div>
                {isMobile && (
                  <button
                    type="button"
                    onClick={() => setZoomed((v) => !v)}
                    className="flex w-fit items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-black transition-transform active:scale-95"
                    style={{ backgroundColor: '#F2EDE3', color: '#16130F' }}
                    aria-pressed={zoomed}
                  >
                    <ZoomIn className="h-4 w-4" /> {zoomed ? 'عرض الصورة كاملة' : 'تكبير 2.5x'}
                  </button>
                )}
                <div className="mt-1 flex flex-wrap gap-2">
                  {(() => {
                    const ci = cartIndexOf(selected.id);
                    const inCart = ci >= 0;
                    return inCart ? (
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, -1)}
                          className="flex h-9 w-9 items-center justify-center rounded-full border"
                          style={{ borderColor: 'rgba(242,237,227,0.3)', color: '#F2EDE3' }}
                          aria-label="تقليل الكمية"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-6 text-center text-sm font-black">{cart[ci].quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, 1)}
                          className="flex h-9 w-9 items-center justify-center rounded-full"
                          style={{ backgroundColor: '#D9A441', color: '#16130F' }}
                          aria-label="زيادة الكمية"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFromCart(ci)}
                          className="flex h-9 w-9 items-center justify-center rounded-full border border-red-400/50 text-red-400"
                          aria-label={st('حذف من السلة')}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddToCart(selected)}
                        className="flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-black text-white transition-transform active:scale-95"
                        style={{ backgroundColor: accent, color: onAccText }}
                      >
                        <ShoppingBag className="h-4 w-4" /> أضف للسلة
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => openDrawer({ kind: 'product', productId: selected.id })}
                    className="flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-black transition-transform active:scale-95"
                    style={{ backgroundColor: '#D9A441', color: '#16130F' }}
                  >
                    اطلبها الآن — {formatPrice(selected.price)}
                  </button>
                </div>
                <p className="mt-1 flex items-center gap-1 text-[11px] font-bold" style={{ color: '#B9AE9C' }}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  معاينة قبل الدفع • استبدال مجاني للمقاس • شحن مجاني فوق {formatPrice(freeShipAt)}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* ---------- kits: NOIR 04 + INDIGO 02 ---------- */}
        <section className="mt-8">
          <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
            <Aperture className="h-5 w-5" style={{ color: '#D9A441' }} />
            طقم الكادر — جاكيت + تيشيرت ثقيل
          </h2>
          <p className="mt-1 text-sm font-bold" style={{ color: '#B9AE9C' }}>
            اختار الطقم، وادفع مسبقاً بخصم 5% إضافي — الإيصال يتبعت واتساب بعد الطلب
          </p>
          <div className={isMobile ? 'mt-3 flex flex-col gap-3' : 'mt-3 grid grid-cols-2 gap-4'}>
            {KADR_CONFIG.kits.map((kit) => {
              const jacket = findProduct(kit.jacketId);
              const tee = findProduct(kit.teeId);
              const isActive = activeKitId === kit.id;
              const prepaidTotal = prepaidPrice(kit.kitPrice, KADR_CONFIG.prepaidDiscountPct);
              return (
                <article
                  key={kit.id}
                  className={`kadr-card rounded-3xl p-4 transition-all ${isActive ? 'kadr-frame-active' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-black">{kit.labelAr}</h3>
                    <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(217,164,65,0.2)', color: '#D9A441' }}>
                      وفّر {formatPrice(kit.saveAmount)}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {[jacket, tee].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(p.id);
                          document.getElementById('kadr-inspector')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }}
                        className="overflow-hidden rounded-2xl text-right"
                        aria-label={`فحص ${p.name}`}
                      >
                        <SmartStoreImage decoding="async" src={p.imageUrl} alt={p.name} className="h-32 w-full object-cover" loading="lazy" />
                        <p className="mt-1.5 line-clamp-1 px-0.5 text-[11px] font-bold">{p.name}</p>
                        <p className="px-0.5 text-[11px] font-black" style={{ color: '#D9A441' }}>{formatPrice(p.price)}</p>
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-xl font-black" style={{ color: '#D9A441' }}>{formatPrice(kit.kitPrice)}</span>
                    <span className="text-sm font-bold line-through opacity-60">
                      {formatPrice(jacket.price + tee.price)}
                    </span>
                    <span className="text-[11px] font-bold" style={{ color: '#B9AE9C' }}>
                      أو مسبقاً: {formatPrice(prepaidTotal)}
                    </span>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveKitId(isActive ? null : kit.id)}
                      className="flex-1 rounded-full py-2.5 text-xs font-black transition-all active:scale-95"
                      style={
                        isActive
                          ? { backgroundColor: '#D9A441', color: '#16130F' }
                          : { backgroundColor: 'rgba(242,237,227,0.1)', color: '#F2EDE3', border: '1px solid rgba(242,237,227,0.25)' }
                      }
                      aria-pressed={isActive}
                    >
                      {isActive ? '✓ الطقم مختار' : 'اختار الطقم'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openDrawer({ kind: 'kit', kitId: kit.id })}
                      disabled={!isActive}
                      className="flex-1 rounded-full py-2.5 text-xs font-black text-white transition-transform active:scale-95 disabled:opacity-40"
                      style={{ backgroundColor: accent, color: onAccText }}
                    >
                      اطلب الطقم — {formatPrice(kit.kitPrice)}
                    </button>
                  </div>
                  {isActive && (
                    <p className="mt-2 text-center text-[11px] font-black" style={{ color: '#D9A441' }}>
                      مسبقاً (إنستا باي / فودافون كاش): {formatPrice(prepaidTotal)} — وفّر {formatPrice(kit.saveAmount + (kit.kitPrice - prepaidTotal))} إجمالاً
                    </p>
                  )}
                </article>
              );
            })}
          </div>
          {/* denim feature strip */}
          <article className="kadr-card mt-3 flex items-center gap-3 rounded-3xl p-3">
            <SmartStoreImage slot="thumbnail" decoding="async" src={denim.imageUrl} alt={denim.name} className="h-16 w-16 shrink-0 rounded-2xl object-cover" loading="lazy" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black">{denim.name}</p>
              <p className="text-[11px] font-bold leading-relaxed" style={{ color: '#B9AE9C' }}>
                {FRAME_NOTES[denim.id] ?? 'دينم سيلفدج ياباني — القطعة الثانية في الأرشيف'}
              </p>
              <p className="mt-0.5 text-sm font-black" style={{ color: '#D9A441' }}>{formatPrice(denim.price)}</p>
            </div>
            <button
              type="button"
              onClick={() => openDrawer({ kind: 'product', productId: denim.id })}
              className="shrink-0 rounded-full px-3.5 py-2 text-xs font-black transition-transform active:scale-95"
              style={{ backgroundColor: '#D9A441', color: '#16130F' }}
            >
              اطلبها
            </button>
          </article>
        </section>

        {/* ---------- archive grid ---------- */}
        <section className="mt-8">
          <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
            <Film className="h-5 w-5" style={{ color: '#D9A441' }} />
            الأرشيف الكامل — {products.length} قطعة
          </h2>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFilter(c)}
                className="rounded-full px-3.5 py-1.5 text-xs font-black transition-all"
                style={
                  activeFilter === c
                    ? { backgroundColor: '#D9A441', color: '#16130F' }
                    : { backgroundColor: 'rgba(242,237,227,0.08)', color: '#F2EDE3', border: '1px solid rgba(242,237,227,0.18)' }
                }
                aria-pressed={activeFilter === c}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 @[40rem]:grid-cols-3 @[64rem]:grid-cols-4">
            {visibleProducts.map((p) => {
              const ci = cartIndexOf(p.id);
              const inCart = ci >= 0;
              return (
                <article key={p.id} className="kadr-card rounded-3xl p-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(p.id);
                      setZoomed(false);
                      document.getElementById('kadr-inspector')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }}
                    className="block w-full overflow-hidden rounded-2xl"
                    aria-label={`فحص ${p.name} بالعدسة`}
                  >
                    <SmartStoreImage decoding="async" src={p.imageUrl} alt={p.name} className="h-36 w-full object-cover transition-transform duration-300 hover:scale-[1.03]" loading="lazy" />
                  </button>
                  <p className="mt-2 text-[10px] font-black" style={{ color: '#D9A441' }}>{p.category}</p>
                  <h3 className="mt-0.5 line-clamp-2 min-h-[2.2em] text-sm font-black leading-snug">{p.name}</h3>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-sm font-black" style={{ color: '#D9A441' }}>
                      {formatPrice(p.price)}
                      {p.originalPrice && (
                        <span className="mr-1.5 text-[11px] font-bold line-through opacity-60">{formatPrice(p.originalPrice)}</span>
                      )}
                    </span>
                    {inCart ? (
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full border"
                          style={{ borderColor: 'rgba(242,237,227,0.3)', color: '#F2EDE3' }}
                          aria-label="تقليل الكمية"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-5 text-center text-sm font-black">{cart[ci].quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full"
                          style={{ backgroundColor: '#D9A441', color: '#16130F' }}
                          aria-label="زيادة الكمية"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddToCart(p)}
                        className="flex items-center gap-1 rounded-full px-3 py-2 text-[11px] font-black text-white transition-transform active:scale-95"
                        style={{ backgroundColor: accent, color: onAccText }}
                      >
                        <ShoppingBag className="h-3.5 w-3.5" /> أضف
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
        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t px-3 py-2.5"
          style={{ backgroundColor: 'rgba(22,19,15,0.96)', borderColor: 'rgba(242,237,227,0.12)' }}
        >
          <div className="mx-auto flex w-full max-w-xl items-center gap-2">
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[11px] font-black" style={{ color: '#D9A441' }}>
                {activeKit ? `${activeKit.labelAr} — ${formatPrice(activeKit.kitPrice)}` : `أرشيف كادر · ${products.length} قطعة`}
              </p>
              <p className="text-base font-black">
                {activeKit ? (
                  <CountUp value={prepaidPrice(activeKit.kitPrice, KADR_CONFIG.prepaidDiscountPct)} format={formatPrice} />
                ) : (
                  <CountUp value={props.grandTotal} format={formatPrice} />
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                openDrawer(
                  activeKit
                    ? { kind: 'kit', kitId: activeKit.id }
                    : cart.length > 0
                      ? { kind: 'cart' }
                      : { kind: 'product', productId: hero.id },
                )
              }
              className="shrink-0 rounded-full px-5 py-3 text-sm font-black transition-transform active:scale-95"
              style={{ backgroundColor: '#D9A441', color: '#16130F' }}
            >
              {activeKit ? 'اطلب الطقم ←' : 'اطلب الآن ←'}
            </button>
          </div>
        </div>
      )}

      {/* ---------- checkout drawer ---------- */}
      {drawerOpen && order && (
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
                ? 'kadr-sheet inset-x-0 bottom-0 max-h-[92vh] rounded-t-3xl p-4'
                : 'kadr-drawer top-0 bottom-0 left-0 w-[min(430px,94vw)] p-5 shadow-2xl'
            }`}
            style={{ backgroundColor: '#221D16', color: '#F2EDE3' }}
          >
            {doneId ? (
              /* ---------- receipt ---------- */
              <div className="space-y-3 text-center">
                <BadgeCheck className="mx-auto h-12 w-12" style={{ color: '#D9A441' }} />
                <p className="text-lg font-black">تم استلام طلبك بنجاح</p>
                <p className="text-sm font-bold" style={{ color: '#B9AE9C' }}>
                  شكراً لطلبك من {storeName}
                </p>
                <p className="rounded-2xl px-3 py-2 text-sm font-black" style={{ backgroundColor: 'rgba(242,237,227,0.08)' }}>
                  رقم الطلب: <span dir="ltr">{doneId}</span>
                </p>
                {payment === 'prepaid' && (
                  <p className="rounded-2xl px-3 py-2 text-xs font-black leading-relaxed" style={{ backgroundColor: 'rgba(217,164,65,0.2)', color: '#D9A441' }}>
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
                  style={{ borderColor: 'rgba(242,237,227,0.3)', color: '#F2EDE3' }}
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
                    className="flex h-8 w-8 items-center justify-center rounded-full"
                    style={{ backgroundColor: 'rgba(242,237,227,0.1)', color: '#F2EDE3' }}
                    aria-label={st('إغلاق')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* order summary */}
                <div className="mt-3 rounded-2xl p-3" style={{ backgroundColor: 'rgba(242,237,227,0.08)' }}>
                  <div className="flex items-center gap-2">
                    {order.lines.slice(0, 3).map((l) => (
                      <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async"
                        key={l.product.id}
                        src={l.product.imageUrl}
                        alt={l.product.name}
                        className="h-12 w-12 rounded-xl object-cover"
                      />
                    ))}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-black">{order.title}</p>
                      <p className="text-[11px] font-bold" style={{ color: '#B9AE9C' }}>
                        {order.lines.length} {order.lines.length === 1 ? 'قطعة' : 'قطع'} · كادر {storeName}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {order.listTotal > order.baseTotal && (
                      <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(217,164,65,0.25)', color: '#D9A441' }}>
                        خصم الطقم — وفّرت {formatPrice(order.listTotal - order.baseTotal)}
                      </span>
                    )}
                    {order.shipping === 0 && (
                      <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(242,237,227,0.12)', color: '#F2EDE3' }}>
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
                        ? { borderColor: '#D9A441', backgroundColor: 'rgba(242,237,227,0.08)' }
                        : { borderColor: 'rgba(242,237,227,0.15)', backgroundColor: 'rgba(242,237,227,0.04)' }
                    }
                    aria-pressed={payment === 'cod'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">الدفع عند الاستلام</span>
                      <span className="text-sm font-black" style={{ color: '#D9A441' }}>
                        {formatPrice(order.payableTotal)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-bold" style={{ color: '#B9AE9C' }}>
                      ادفع عند وصول طلبك — بدون أي تحويل مسبق
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayment('prepaid')}
                    className="w-full rounded-2xl border-2 p-3 text-right transition-all"
                    style={
                      payment === 'prepaid'
                        ? { borderColor: '#D9A441', backgroundColor: 'rgba(242,237,227,0.08)' }
                        : { borderColor: 'rgba(242,237,227,0.15)', backgroundColor: 'rgba(242,237,227,0.04)' }
                    }
                    aria-pressed={payment === 'prepaid'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">إنستا باي / فودافون كاش — خصم 5%</span>
                      <span className="text-sm font-black" style={{ color: '#D9A441' }}>
                        <CountUp
                          value={prepaidPrice(order.baseTotal, KADR_CONFIG.prepaidDiscountPct) + order.shipping}
                          format={formatPrice}
                        />
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-black" style={{ color: '#D9A441' }}>
                      وفّر {formatPrice(order.prepaidSave)} إضافية + أولوية شحن
                    </span>
                  </button>

                  {payment === 'prepaid' && (
                    <div className="rounded-2xl p-3" style={{ backgroundColor: 'rgba(242,237,227,0.08)' }}>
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
                                ? { backgroundColor: '#D9A441', color: '#16130F' }
                                : { backgroundColor: 'rgba(242,237,227,0.1)', color: '#F2EDE3' }
                            }
                            aria-pressed={prepaidMethod === m.id}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <div
                        className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5"
                        style={{ borderColor: 'rgba(242,237,227,0.2)' }}
                      >
                        <span className="text-sm font-black tracking-wide" dir="ltr">{prepaidNumber}</span>
                        <button
                          type="button"
                          onClick={() => copyNumber(prepaidNumber)}
                          className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black transition-transform active:scale-95"
                          style={{ backgroundColor: '#D9A441', color: '#16130F' }}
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
                      <p className="mt-1.5 text-[11px] font-bold" style={{ color: '#B9AE9C' }}>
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
                    <span style={{ color: '#B9AE9C' }}>
                      الإجمالي {order.shipping === 0 ? '— شحن مجاني' : `+ شحن ${formatPrice(order.shipping)}`}:
                    </span>
                    <span className="text-base font-black" style={{ color: '#D9A441' }}>
                      <CountUp value={order.payableTotal} format={formatPrice} />
                    </span>
                  </div>
                  {error && <p className="text-xs font-black text-red-400">{error}</p>}
                  <button
                    type="submit"
                    disabled={submitting || order.lines.length === 0 || !codTurnstileReady}
                    className="w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                    style={{ backgroundColor: accent, color: onAccText }}
                  >
                    {submitting
                      ? 'جاري إرسال الطلب...'
                      : `تأكيد الطلب الآن — ${formatPrice(order.payableTotal)} ج.م ←`}
                  </button>
                  <p className="flex items-center justify-center gap-1 text-center text-[11px] font-bold" style={{ color: '#B9AE9C' }}>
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
