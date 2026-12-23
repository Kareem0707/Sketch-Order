// FariqDuel — فَارق // FARIQ (live 50/50 split-screen VS comparison store).
//
// Two smartwatches face off side by side: Ultra Pro vs Lite 2. The spec
// table highlights the winner of every row automatically (computed from
// FARIQ_CONFIG.specs), the 4-point advantage score is computed from the
// scored specs only (battery / brightness / water / weight), and the
// bundle (watch + strap + fast charger) is owned by this component —
// there is intentionally NO BundleRule for it, same as Nada/Hal.
//
// PRICING (verified anchors, via prepaidPrice() round-half-down):
//   Ultra Pro 3,490 → prepaid −5% = 3,315 (save 175)
//   Lite 2    2,190 → prepaid −5% = 2,080 (save 110)
//   Bundle list 4,070 (3,490 + 300 + 280) → 3,790 (save 280)
//   Bundle prepaid −5% = 3,600 (save 470 vs list)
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
// Smartwatch photos are generic and logo-free (Apple-Watch-shaped only
// with no readable logo); no women's photos; no branded products.

import React, { useMemo, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  ArrowLeftRight,
  BadgeCheck,
  BatteryCharging,
  Bluetooth,
  Check,
  Copy,
  Droplets,
  Feather,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Swords,
  Timer,
  Trash2,
  Trophy,
  Truck,
  Watch,
  X,
  Zap,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import {
  FARIQ_CONFIG,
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
export interface FariqDuelProps {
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


/** VS arena palette. Ultra = electric blue, Lite = amber. */
const OBSIDIAN = '#0B0E12';
const PANEL = '#12161D';
const CARD = '#171C25';
const IVORY = '#F2F5F9';
const MUTED = 'rgba(242,245,249,0.6)';
const ULTRA_HEX = '#2E6BFF';
const LITE_HEX = '#F5A623';
const VOLT = '#FACC15';

type SideId = 'ultra' | 'lite';
type OrderKind = 'ultra' | 'lite' | 'bundle' | 'cart';

/** Advantage score: wins among the scored specs only. */
function duelScore(): { ultra: number; lite: number } {
  let ultra = 0;
  let lite = 0;
  for (const row of FARIQ_CONFIG.specs) {
    if (!row.scored) continue;
    if (row.winner === 'ultra') ultra += 1;
    else if (row.winner === 'lite') lite += 1;
  }
  return { ultra, lite };
}

export const FariqDuel: React.FC<FariqDuelProps> = (props) => {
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

  // --- duel state (all hooks at the top) ---
  const [swapped, setSwapped] = useState(false);
  const [diffOnly, setDiffOnly] = useState(false);
  const [ultraColorId, setUltraColorId] = useState(FARIQ_CONFIG.ultra.colorways[0].id);
  const [liteColorId, setLiteColorId] = useState(FARIQ_CONFIG.lite.colorways[0].id);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [orderKind, setOrderKind] = useState<OrderKind>('ultra');
  const [cartOpen, setCartOpen] = useState(false);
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

  const ultra = useMemo(() => findProduct(FARIQ_CONFIG.ultra.productId), [findProduct]);
  const lite = useMemo(() => findProduct(FARIQ_CONFIG.lite.productId), [findProduct]);
  const strap = useMemo(() => findProduct(FARIQ_CONFIG.bundle.productIds[1]), [findProduct]);
  const charger = useMemo(() => findProduct(FARIQ_CONFIG.bundle.productIds[2]), [findProduct]);

  const score = useMemo(() => duelScore(), []);
  const leader: SideId | 'tie' =
    score.ultra > score.lite ? 'ultra' : score.lite > score.ultra ? 'lite' : 'tie';

  const ultraColor = useMemo(
    () =>
      FARIQ_CONFIG.ultra.colorways.find((c) => c.id === ultraColorId) ??
      FARIQ_CONFIG.ultra.colorways[0],
    [ultraColorId],
  );
  const liteColor = useMemo(
    () =>
      FARIQ_CONFIG.lite.colorways.find((c) => c.id === liteColorId) ??
      FARIQ_CONFIG.lite.colorways[0],
    [liteColorId],
  );

  /** Sides in display order (swap button flips them). */
  const sides = useMemo(() => {
    const list = [
      { id: 'ultra' as SideId, product: ultra, hex: ULTRA_HEX, color: ultraColor },
      { id: 'lite' as SideId, product: lite, hex: LITE_HEX, color: liteColor },
    ];
    return swapped ? [list[1], list[0]] : list;
  }, [swapped, ultra, lite, ultraColor, liteColor]);

  const visibleSpecs = useMemo(
    () => (diffOnly ? FARIQ_CONFIG.specs.filter((r) => r.winner !== 'tie') : FARIQ_CONFIG.specs),
    [diffOnly],
  );

  // --- pricing: prepaid −5% via prepaidPrice() (round-half-down) ---
  const prepaid = payment === 'prepaid';
  const ultraPrepaid = prepaidPrice(ultra.price, FARIQ_CONFIG.prepaidDiscountPct);
  const litePrepaid = prepaidPrice(lite.price, FARIQ_CONFIG.prepaidDiscountPct);
  const bundle = FARIQ_CONFIG.bundle;
  const bundlePrepaid = prepaidPrice(bundle.bundlePrice, FARIQ_CONFIG.prepaidDiscountPct);
  const shipThreshold = freeShipThreshold ?? FARIQ_CONFIG.freeShipThreshold;

  // --- checkout order lines for the current order kind ---
  const orderLines: CodLineInput[] = useMemo(() => {
    if (orderKind === 'bundle') {
      // Bundle unit prices are split so the lines sum EXACTLY to the
      // bundle price: watch 3,490 → 3,290, strap 300 → 280, charger
      // 280 → 220 (3,290 + 280 + 220 = 3,790). Prepaid applies to the
      // whole order total below, not per line.
      return [
        { product: ultra, size: '', color: ultraColor.labelAr, qty: 1, unitPrice: 3290 },
        { product: strap, size: '', color: '', qty: 1, unitPrice: 280 },
        { product: charger, size: '', color: '', qty: 1, unitPrice: 220 },
      ];
    }
    if (orderKind === 'cart') {
      return cart.map((c) => ({
        product: c,
        size: c.selectedSize ?? '',
        color: c.selectedColor ?? '',
        qty: c.quantity,
        unitPrice: c.price,
      }));
    }
    const p = orderKind === 'ultra' ? ultra : lite;
    const color = orderKind === 'ultra' ? ultraColor.labelAr : liteColor.labelAr;
    return [{ product: p, size: '', color, qty: 1, unitPrice: p.price }];
  }, [orderKind, ultra, lite, strap, charger, ultraColor, liteColor, cart]);

  const orderListTotal = useMemo(
    () => orderLines.reduce((s, l) => s + l.unitPrice * l.qty, 0),
    [orderLines],
  );
  const orderTotal = prepaid ? prepaidPrice(orderListTotal, FARIQ_CONFIG.prepaidDiscountPct) : orderListTotal;
  const orderSave = orderListTotal - orderTotal;
  const orderShipping = orderTotal >= shipThreshold ? 0 : shippingFee;
  const payableTotal = orderTotal + orderShipping;

  const discountNote = useMemo(() => {
    const parts: string[] = [];
    if (orderKind === 'bundle') {
      parts.push(`باقة المواجهة: ${formatPrice(bundle.listTotal)} بدل ${formatPrice(bundle.bundlePrice)} — وفّر ${formatPrice(bundle.save)}`);
    }
    if (prepaid) {
      const methodLabel = prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
      parts.push(
        `دفع مسبق ${methodLabel} (-5%): وفّر ${formatPrice(orderSave)} — الإيصال واتساب`,
      );
    }
    return parts.length > 0 ? parts.join(' + ') : undefined;
  }, [orderKind, prepaid, prepaidMethod, orderSave, bundle, formatPrice]);

  const prepaidNumber = prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;

  // --- extra products: everything except the two duelists + bundle items ---
  const bundleIds = useMemo(() => new Set(FARIQ_CONFIG.bundle.productIds), []);
  const duelIds = useMemo(
    () => new Set([FARIQ_CONFIG.ultra.productId, FARIQ_CONFIG.lite.productId]),
    [],
  );
  const extraProducts = useMemo(
    () => products.filter((p) => !duelIds.has(p.id) && !bundleIds.has(p.id)),
    [products, duelIds, bundleIds],
  );

  const cartCount = useMemo(() => cart.reduce((s, c) => s + c.quantity, 0), [cart]);
  const cartIndexOf = (id: string) => cart.findIndex((c) => c.id === id);

  // --- handlers ---
  const openOrder = (kind: OrderKind) => {
    setOrderKind(kind);
    setDoneId(null);
    setError(null);
    setCartOpen(false);
    setDrawerOpen(true);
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
    if (submitting || orderLines.length === 0) return;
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
        { lines: orderLines, total: payableTotal, discountNote },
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

  const scoreNote =
    leader === 'tie'
      ? 'تعادل حتى الآن — بدّل الفلاتر وشوف الفروقات'
      : leader === 'ultra'
        ? 'ألترا برو متقدم 3 — 1: بطارية أطول، سطوع أعلى، ومقاومة ماء أقوى — لكن لايت 2 أخف وزناً وأرخص'
        : 'لايت 2 متقدم — أخف وزناً وأرخص سعراً';

  if (products.length === 0) return null;

  const orderTitle =
    orderKind === 'bundle'
      ? 'باقة المواجهة الكاملة'
      : orderKind === 'cart'
        ? 'طلبك من السلة'
        : orderKind === 'ultra'
          ? 'ساعة فارق ألترا برو'
          : 'ساعة فارق لايت 2';

  const renderSideCard = (side: (typeof sides)[number]) => {
    const isUltra = side.id === 'ultra';
    const cfg = isUltra ? FARIQ_CONFIG.ultra : FARIQ_CONFIG.lite;
    const p = side.product;
    const price = p.price;
    const prepaidPriceValue = isUltra ? ultraPrepaid : litePrepaid;
    const save = price - prepaidPriceValue;
    const colorways = cfg.colorways;
    const colorId = isUltra ? ultraColorId : liteColorId;
    const setColorId = isUltra ? setUltraColorId : setLiteColorId;
    const wins = isUltra ? score.ultra : score.lite;
    const isLeader = leader === side.id;
    const miniStats = [
      { icon: <BatteryCharging className="h-3.5 w-3.5" />, value: isUltra ? '14 يوم' : '7 أيام', label: 'بطارية' },
      { icon: <Sun className="h-3.5 w-3.5" />, value: isUltra ? '2000 شمعة' : '1000 شمعة', label: 'سطوع' },
      { icon: <Droplets className="h-3.5 w-3.5" />, value: isUltra ? '10 ATM' : '5 ATM', label: 'مقاومة ماء' },
      { icon: <Feather className="h-3.5 w-3.5" />, value: isUltra ? '48 جم' : '32 جم', label: 'وزن' },
    ];
    return (
      <article
        key={side.id}
        className="relative overflow-hidden rounded-3xl border"
        style={{ backgroundColor: CARD, borderColor: `${side.hex}55` }}
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-1.5"
          style={{ backgroundColor: side.hex }}
          aria-hidden
        />
        {isLeader && (
          <span
            className="absolute top-3 left-3 z-10 flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black"
            style={{ backgroundColor: VOLT, color: '#111111' }}
          >
            <Trophy className="h-3.5 w-3.5" /> متقدم {wins} — {isUltra ? 1 : 3}
          </span>
        )}
        <div className="p-3 @[40rem]:p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-black tracking-widest" style={{ color: side.hex }}>
            <Watch className="h-4 w-4" />
            {isUltra ? 'الطرف الأزرق' : 'الطرف الذهبي'} · {cfg.taglineAr}
          </p>
          <h2 className="mt-1 text-2xl font-black leading-snug" style={{ color: IVORY }}>
            {p.name}
          </h2>
          <div className="relative mt-3 overflow-hidden rounded-2xl">
            <SmartStoreImage decoding="async"
              src={p.imageUrl}
              alt={p.name}
              className="h-56 w-full object-cover @[40rem]:h-64"
              loading="lazy"
            />
            <span
              className="absolute bottom-2 right-2 rounded-full px-2.5 py-1 text-[11px] font-black"
              style={{ backgroundColor: 'rgba(11,14,18,0.8)', color: IVORY }}
            >
              {side.color.labelAr}
            </span>
          </div>

          {/* mini spec chips */}
          <div className="mt-3 grid grid-cols-2 gap-1.5 @[40rem]:grid-cols-4">
            {miniStats.map((s) => (
              <div
                key={s.label}
                className="rounded-xl px-1.5 py-2 text-center"
                style={{ backgroundColor: PANEL }}
              >
                <span className="flex items-center justify-center gap-1 text-[11px] font-black" style={{ color: side.hex }}>
                  {s.icon}
                  {s.value}
                </span>
                <span className="mt-0.5 block text-[10px] font-bold" style={{ color: MUTED }}>{s.label}</span>
              </div>
            ))}
          </div>

          {/* price + prepaid */}
          <div className="mt-3 flex items-end justify-between gap-2">
            <div>
              <p className="text-2xl font-black" style={{ color: IVORY }}>
                <CountUp value={prepaid ? prepaidPriceValue : price} format={formatPrice} />
              </p>
              <p className="text-[11px] font-bold" style={{ color: MUTED }}>
                {prepaid ? (
                  <>بدل <span className="line-through">{formatPrice(price)}</span> — وفّرت {formatPrice(save)} بالدفع المسبق</>
                ) : (
                  <>أو {formatPrice(prepaidPriceValue)} بالدفع المسبق — وفّر {formatPrice(save)}</>
                )}
              </p>
            </div>
            <span
              className="rounded-full px-2.5 py-1 text-[11px] font-black"
              style={{ backgroundColor: `${side.hex}22`, color: side.hex }}
            >
              {wins} نقاط تفوق
            </span>
          </div>

          {/* colorway switcher */}
          <div className="mt-3">
            <p className="mb-1.5 text-[11px] font-black" style={{ color: MUTED }}>اللون</p>
            <div className="flex flex-wrap gap-1.5">
              {colorways.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColorId(c.id)}
                  className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-black transition-all"
                  style={
                    colorId === c.id
                      ? { backgroundColor: side.hex, color: '#FFFFFF' }
                      : { backgroundColor: PANEL, color: IVORY, border: `1px solid ${side.hex}44` }
                  }
                  aria-pressed={colorId === c.id}
                >
                  <span
                    className="inline-block h-3 w-3 rounded-full border border-white/40"
                    style={{ backgroundColor: c.hex }}
                  />
                  {c.labelAr}
                </button>
              ))}
            </div>
          </div>

          {/* actions */}
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => openOrder(side.id)}
              className="flex-1 rounded-full py-3 text-sm font-black text-white shadow-lg transition-transform active:scale-95"
              style={{ backgroundColor: side.hex }}
            >
              اختر {isUltra ? 'ألترا برو' : 'لايت 2'} واطلب ←
            </button>
            <button
              type="button"
              onClick={() => onAddToCart(p, '', side.color.labelAr)}
              aria-label={`أضف للسلة: ${p.name}`}
              className="flex items-center gap-1 rounded-full px-4 py-3 text-xs font-black transition-transform active:scale-95"
              style={{ backgroundColor: PANEL, color: IVORY, border: `1px solid ${side.hex}55` }}
            >
              <ShoppingBag className="h-4 w-4" /> للسلة
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div dir="rtl" className="@container fariq-root w-full overflow-x-clip" style={{ backgroundColor: OBSIDIAN, color: IVORY }}>
      <style>{`
        .fariq-glass { background: rgba(18,22,29,0.82); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
        .fariq-card { background: ${CARD}; border: 1px solid rgba(242,245,249,0.09); }
        .fariq-winner { background: rgba(250,204,21,0.16); box-shadow: inset 0 0 0 1.5px ${VOLT}; }
        .fariq-drawer { animation: fariq-slide-in 0.28s ease-out; }
        .fariq-sheet { animation: fariq-sheet-up 0.3s ease-out; }
        .fariq-vs-pulse { animation: fariq-vs-pulse 1.6s ease-in-out infinite; }
        @keyframes fariq-slide-in { from { transform: translateX(-24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes fariq-sheet-up { from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes fariq-vs-pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
        @media (prefers-reduced-motion: reduce) {
          .fariq-drawer, .fariq-sheet, .fariq-vs-pulse { animation: none; }
          * { transition-duration: 0.01ms !important; }
        }
      `}</style>

      {/* ---------- sticky VS header ---------- */}
      <header className="fariq-glass sticky top-0 z-30 w-full border-b" style={{ borderColor: 'rgba(242,245,249,0.10)' }}>
        <div className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center gap-2 px-4 py-3 @[40rem]:px-8">
          <MerchantLogoMark size={34} />
          <div className="flex items-center gap-2" data-paradigm-wordmark>
            <span
              className="flex h-10 w-10 items-center justify-center rounded-2xl font-black"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              <Swords className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <p className="text-lg font-black">
                {storeName && storeName !== 'Fariq' ? storeName : <>فَارق <span className="text-xs font-bold tracking-widest" style={{ color: MUTED }}>// FARIQ</span></>}
              </p>
              <p className="text-[11px] font-bold" style={{ color: MUTED }}>مواجهة حيّة 50/50 — ساعتان، فائز واحد</p>
            </div>
          </div>
          <div className="mr-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSwapped((v) => !v)}
              className="flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-black transition-transform active:scale-95"
              style={{ backgroundColor: PANEL, color: IVORY, border: '1px solid rgba(242,245,249,0.15)' }}
            >
              <ArrowLeftRight className="h-4 w-4" /> بدّل الطرفين
            </button>
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="rounded-full border px-3 py-2 text-xs font-black transition-colors"
                style={{ borderColor: 'rgba(242,245,249,0.25)', color: IVORY }}
              >
                المتجر
              </button>
            )}
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-black text-white shadow-md transition-transform active:scale-95"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              <ShoppingBag className="h-4 w-4" />
              السلة
              {cartCount > 0 && (
                <span
                  className="absolute -top-1.5 -left-1.5 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black"
                  style={{ backgroundColor: VOLT, color: '#111111' }}
                >
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pb-28 pt-5 @[40rem]:px-8">
        <h1 className="text-center text-[29px] font-black leading-[1.2] @[40rem]:text-[clamp(2.75rem,4.5cqw,4.25rem)]">
          ألترا برو <span style={{ color: VOLT }}>ضد</span> لايت 2 — مين يكسب؟ 
        </h1>
        <p className="mt-1.5 text-center text-sm font-bold" style={{ color: MUTED }}>
          {storeName} · قارن المواصفات بنفسك، النقاط محسوبة تلقائياً، واطلب الطرف اللي يعجبك
        </p>

        {/* ---------- 50/50 duel ---------- */}
        <div className="relative mt-6">
          <div className={isMobile ? 'flex flex-col gap-4' : 'grid grid-cols-2 gap-4'}>
            {sides.map((s) => renderSideCard(s))}
          </div>
          {/* VS badge: centred on the split (desktop) / between the cards (mobile) */}
          <div
            className={`pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 ${
              isMobile ? 'hidden' : 'block'
            }`}
            aria-hidden
          >
            <span
              className="fariq-vs-pulse flex h-16 w-16 items-center justify-center rounded-full text-xl font-black shadow-2xl"
              style={{ backgroundColor: VOLT, color: '#111111', boxShadow: '0 0 0 6px rgba(11,14,18,0.9), 0 10px 30px rgba(0,0,0,0.5)' }}
            >
              VS
            </span>
          </div>
          {isMobile && (
            <div className="mt-4 flex justify-center" aria-hidden>
              <span
                className="fariq-vs-pulse flex h-12 w-12 items-center justify-center rounded-full text-base font-black"
                style={{ backgroundColor: VOLT, color: '#111111' }}
              >
                VS
              </span>
            </div>
          )}
        </div>

        {/* ---------- live scoreboard ---------- */}
        <section className="fariq-card mx-auto mt-6 w-full max-w-3xl rounded-3xl p-4">
          <p className="flex items-center justify-center gap-1.5 text-center text-sm font-black">
            <Trophy className="h-4 w-4" style={{ color: VOLT }} />
            نتيجة المواجهة — محسوبة تلقائياً من المواصفات
          </p>
          <div className="mt-3 flex items-center justify-center gap-3 @[40rem]:gap-5">
            <div className="text-center">
              <p className="text-3xl font-black" style={{ color: ULTRA_HEX }}>{score.ultra}</p>
              <p className="text-[11px] font-bold" style={{ color: MUTED }}>ألترا برو</p>
            </div>
            <div className="h-2 w-40 overflow-hidden rounded-full @[40rem]:w-56" style={{ backgroundColor: PANEL }}>
              <div className="flex h-full">
                <div style={{ width: `${(score.ultra / 4) * 100}%`, backgroundColor: ULTRA_HEX }} />
                <div style={{ width: `${(score.lite / 4) * 100}%`, backgroundColor: LITE_HEX }} />
              </div>
            </div>
            <div className="text-center">
              <p className="text-3xl font-black" style={{ color: LITE_HEX }}>{score.lite}</p>
              <p className="text-[11px] font-bold" style={{ color: MUTED }}>لايت 2</p>
            </div>
          </div>
          <p className="mt-2 text-center text-xs font-bold" style={{ color: MUTED }}>
            {scoreNote}
          </p>
        </section>

        {/* ---------- spec comparison table ---------- */}
        <section className="mx-auto mt-8 w-full max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
              <Zap className="h-5 w-5" style={{ color: VOLT }} />
              جدول المواصفات — الفائز مضيء تلقائياً
            </h2>
            <button
              type="button"
              onClick={() => setDiffOnly((v) => !v)}
              className="flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-black transition-all active:scale-95"
              style={
                diffOnly
                  ? { backgroundColor: VOLT, color: '#111111' }
                  : { backgroundColor: PANEL, color: IVORY, border: '1px solid rgba(242,245,249,0.2)' }
              }
              aria-pressed={diffOnly}
            >
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: diffOnly ? '#111111' : VOLT }}
              />
              الفروقات فقط
            </button>
          </div>
          <div className="fariq-card mt-3 overflow-hidden rounded-3xl">
            {/* header row */}
            <div className="grid grid-cols-[1fr_1fr_1fr] gap-2 border-b px-3 py-2.5 text-center text-xs font-black @[40rem]:grid-cols-[1.1fr_1fr_1fr]" style={{ borderColor: 'rgba(242,245,249,0.1)' }}>
              <span className="text-right" style={{ color: MUTED }}>المواصفة</span>
              <span style={{ color: ULTRA_HEX }}>ألترا برو</span>
              <span style={{ color: LITE_HEX }}>لايت 2</span>
            </div>
            {visibleSpecs.map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-[1fr_1fr_1fr] gap-2 border-b px-3 py-2.5 text-center text-sm font-bold last:border-b-0 @[40rem]:grid-cols-[1.1fr_1fr_1fr]"
                style={{ borderColor: 'rgba(242,245,249,0.06)' }}
              >
                <span className="flex items-center gap-1.5 text-right text-xs @[40rem]:text-sm" style={{ color: MUTED }}>
                  {row.id === 'battery' && <BatteryCharging className="h-4 w-4 shrink-0" style={{ color: ULTRA_HEX }} />}
                  {row.id === 'brightness' && <Sun className="h-4 w-4 shrink-0" style={{ color: ULTRA_HEX }} />}
                  {row.id === 'water' && <Droplets className="h-4 w-4 shrink-0" style={{ color: ULTRA_HEX }} />}
                  {row.id === 'weight' && <Feather className="h-4 w-4 shrink-0" style={{ color: LITE_HEX }} />}
                  {row.id === 'charging' && <Timer className="h-4 w-4 shrink-0" style={{ color: ULTRA_HEX }} />}
                  {row.id === 'bluetooth' && <Bluetooth className="h-4 w-4 shrink-0" />}
                  {row.id === 'calls' && <Phone className="h-4 w-4 shrink-0" style={{ color: ULTRA_HEX }} />}
                  {row.labelAr}
                  {row.scored && (
                    <span className="rounded-full px-1.5 py-0.5 text-[9px] font-black" style={{ backgroundColor: 'rgba(250,204,21,0.18)', color: VOLT }}>
                      نقطة
                    </span>
                  )}
                </span>
                <span
                  className={`rounded-xl px-2 py-1.5 ${row.winner === 'ultra' ? 'fariq-winner' : ''}`}
                  style={{ color: row.winner === 'ultra' ? VOLT : IVORY }}
                >
                  {row.winner === 'ultra' && <Trophy className="mb-0.5 ml-1 inline h-3.5 w-3.5" />}
                  {row.ultra}
                </span>
                <span
                  className={`rounded-xl px-2 py-1.5 ${row.winner === 'lite' ? 'fariq-winner' : ''}`}
                  style={{ color: row.winner === 'lite' ? VOLT : IVORY }}
                >
                  {row.winner === 'lite' && <Trophy className="mb-0.5 ml-1 inline h-3.5 w-3.5" />}
                  {row.lite}
                </span>
              </div>
            ))}
            {visibleSpecs.length === 0 && (
              <p className="p-4 text-center text-sm font-bold" style={{ color: MUTED }}>
                كل المواصفات متطابقة — جرّب إلغاء فلتر «الفروقات فقط»
              </p>
            )}
          </div>
          <p className="mt-2 text-center text-[11px] font-bold" style={{ color: MUTED }}>
            النقاط الأربع المحسوبة: البطارية والسطوع والماء والوزن — الوزن الوحيد اللي الأقل فيه يكسب
          </p>
        </section>

        {/* ---------- bundle: watch + strap + fast charger ---------- */}
        <section className="mx-auto mt-8 w-full max-w-4xl">
          <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
            <Zap className="h-5 w-5" style={{ color: VOLT }} />
            باقة المواجهة الكاملة — وفّر {formatPrice(bundle.save)}
          </h2>
          <div className="fariq-card mt-3 rounded-3xl p-4">
            <div className="flex flex-wrap items-center gap-3">
              {[ultra, strap, charger].map((p, i) => (
                <React.Fragment key={p.id}>
                  {i > 0 && <Plus className="h-5 w-5 shrink-0" style={{ color: MUTED }} />}
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <SmartStoreImage slot="thumbnail" decoding="async" src={p.imageUrl} alt={p.name} className="h-16 w-16 shrink-0 rounded-2xl object-cover" loading="lazy" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black">{p.name}</p>
                      <p className="text-xs font-bold" style={{ color: MUTED }}>{formatPrice(p.price)}</p>
                    </div>
                  </div>
                </React.Fragment>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor: 'rgba(242,245,249,0.1)' }}>
              <div>
                <p className="text-sm font-bold" style={{ color: MUTED }}>
                  بدل <span className="line-through">{formatPrice(bundle.listTotal)}</span>
                </p>
                <p className="text-2xl font-black" style={{ color: VOLT }}>
                  <CountUp value={prepaid ? bundlePrepaid : bundle.bundlePrice} format={formatPrice} />
                  <span className="mr-2 text-xs font-bold" style={{ color: MUTED }}>
                    {prepaid ? `وفّرت ${formatPrice(bundle.listTotal - bundlePrepaid)} إجمالي` : `وفّر ${formatPrice(bundle.save)} — أو ${formatPrice(bundlePrepaid)} بالدفع المسبق`}
                  </span>
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openOrder('bundle')}
                  className="rounded-full px-5 py-3 text-sm font-black text-black shadow-lg transition-transform active:scale-95"
                  style={{ backgroundColor: VOLT }}
                >
                  اطلب الباقة ←
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAddToCart(ultra, '', ultraColor.labelAr);
                    onAddToCart(strap);
                    onAddToCart(charger);
                  }}
                  className="flex items-center gap-1 rounded-full px-4 py-3 text-xs font-black transition-transform active:scale-95"
                  style={{ backgroundColor: PANEL, color: IVORY, border: '1px solid rgba(242,245,249,0.2)' }}
                >
                  <ShoppingBag className="h-4 w-4" /> أضف القطع للسلة
                </button>
              </div>
            </div>
            <p className="mt-2 text-[11px] font-bold" style={{ color: MUTED }}>
              سعر الباقة يطبق في نموذج الطلب السريع — إضافة القطع للسلة تحسب بسعر كل قطعة على حدة
            </p>
          </div>
        </section>

        {/* ---------- extra products (shared cart) ---------- */}
        {extraProducts.length > 0 && (
          <section className="mx-auto mt-8 w-full max-w-[1380px]">
            <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
              <Watch className="h-5 w-5" style={{ color: VOLT }} />
              أكمل تشكيلتك — إكسسوارات وأجهزة
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-3 @[40rem]:grid-cols-3 @[64rem]:grid-cols-4">
              {extraProducts.map((p) => {
                const ci = cartIndexOf(p.id);
                const inCart = ci >= 0;
                return (
                  <article key={p.id} className="fariq-card rounded-3xl p-3">
                    <SmartStoreImage decoding="async" src={p.imageUrl} alt={p.name} className="h-36 w-full rounded-2xl object-cover" loading="lazy" />
                    <h3 className="mt-2 min-h-10 text-sm font-black leading-snug">{p.name}</h3>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="text-sm font-black" style={{ color: VOLT }}>{formatPrice(p.price)}</span>
                      {inCart ? (
                        <span className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(ci, -1)}
                            className="flex h-8 w-8 items-center justify-center rounded-full border"
                            style={{ borderColor: 'rgba(242,245,249,0.3)', color: IVORY }}
                            aria-label="تقليل الكمية"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="w-5 text-center text-sm font-black">{cart[ci].quantity}</span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(ci, 1)}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-white"
                            style={{ backgroundColor: accent, color: onAccText }}
                            aria-label="زيادة الكمية"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveFromCart(ci)}
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-red-400/40 text-red-400"
                            aria-label={st('حذف من السلة')}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAddToCart(p)}
                          className="flex items-center gap-1 rounded-full px-3 py-2 text-xs font-black text-white transition-transform active:scale-95"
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
        )}
      </main>

      {/* ---------- mobile pinned dock ---------- */}
      {isMobile && !drawerOpen && !cartOpen && (
        <div className="fariq-glass fixed inset-x-0 bottom-0 z-40 border-t px-3 py-2.5" style={{ borderColor: 'rgba(242,245,249,0.12)' }}>
          <div className="mx-auto flex w-full max-w-xl items-center gap-2">
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[11px] font-black" style={{ color: VOLT }}>
                ألترا برو {formatPrice(ultraPrepaid)} مسبقاً · لايت 2 {formatPrice(litePrepaid)} مسبقاً
              </p>
              <p className="text-base font-black">النتيجة {score.ultra} — {score.lite} لألترا برو</p>
            </div>
            <button
              type="button"
              onClick={() => openOrder('ultra')}
              className="shrink-0 rounded-full px-5 py-3 text-sm font-black text-black shadow-lg transition-transform active:scale-95"
              style={{ backgroundColor: VOLT }}
            >
              اطلب الفائز ←
            </button>
          </div>
        </div>
      )}

      {/* ---------- cart drawer ---------- */}
      {cartOpen && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="سلة التسوق">
          <button type="button" aria-label={st('إغلاق')} onClick={() => setCartOpen(false)} className="absolute inset-0 bg-black/60" />
          <div
            className={`absolute overflow-y-auto ${
              isMobile
                ? 'fariq-sheet inset-x-0 bottom-0 max-h-[92vh] rounded-t-3xl p-4'
                : 'fariq-drawer top-0 bottom-0 left-0 w-[min(430px,94vw)] p-5 shadow-2xl'
            }`}
            style={{ backgroundColor: PANEL, color: IVORY }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[22px] font-black @[40rem]:text-[28px]">سلة التسوق ({cartCount})</h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full"
                style={{ backgroundColor: CARD, color: IVORY }}
                aria-label={st('إغلاق')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {cart.length === 0 ? (
              <p className="mt-6 text-center text-sm font-bold" style={{ color: MUTED }}>
                السلة فاضية — اختر طرفك من المواجهة أو أكمل تشكيلتك
              </p>
            ) : (
              <>
                <ul className="mt-4 space-y-2.5">
                  {cart.map((c, i) => (
                    <li key={`${c.id}-${i}`} className="flex items-center gap-2.5 rounded-2xl p-2.5" style={{ backgroundColor: CARD }}>
                      <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={c.imageUrl} alt={c.name} className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-black">{c.name}</p>
                        <p className="text-xs font-bold" style={{ color: MUTED }}>{formatPrice(c.price)}</p>
                      </div>
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(i, -1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full border"
                          style={{ borderColor: 'rgba(242,245,249,0.3)' }}
                          aria-label="تقليل الكمية"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-5 text-center text-sm font-black">{c.quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(i, 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: accent, color: onAccText }}
                          aria-label="زيادة الكمية"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFromCart(i)}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-red-400"
                          aria-label={st('حذف من السلة')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 rounded-2xl p-3 text-sm font-bold" style={{ backgroundColor: CARD }}>
                  <p className="flex justify-between">
                    <span style={{ color: MUTED }}>المجموع الفرعي</span>
                    <span>{formatPrice(props.cartSubtotal)}</span>
                  </p>
                  <p className="mt-1 flex justify-between">
                    <span style={{ color: MUTED }}>الشحن</span>
                    <span>{props.shippingFee === 0 ? 'مجاني' : formatPrice(props.shippingFee)}</span>
                  </p>
                  <p className="mt-2 flex justify-between border-t pt-2 text-base font-black" style={{ borderColor: 'rgba(242,245,249,0.12)' }}>
                    <span>الإجمالي</span>
                    <span style={{ color: VOLT }}>{formatPrice(props.grandTotal)}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openOrder('cart')}
                  className="mt-4 w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black text-black shadow-lg transition-transform active:scale-95"
                  style={{ backgroundColor: VOLT }}
                >
                  إتمام طلب السلة — {formatPrice(props.grandTotal)} ←
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ---------- checkout drawer ---------- */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="إتمام الطلب">
          <button type="button" aria-label={st('إغلاق')} onClick={closeDrawer} className="absolute inset-0 bg-black/60" />
          <div
            className={`absolute overflow-y-auto ${
              isMobile
                ? 'fariq-sheet inset-x-0 bottom-0 max-h-[92vh] rounded-t-3xl p-4'
                : 'fariq-drawer top-0 bottom-0 left-0 w-[min(430px,94vw)] p-5 shadow-2xl'
            }`}
            style={{ backgroundColor: PANEL, color: IVORY }}
          >
            {doneId ? (
              <div className="space-y-3 text-center">
                <BadgeCheck className="mx-auto h-12 w-12" style={{ color: VOLT }} />
                <p className="text-lg font-black">تم استلام طلبك بنجاح</p>
                <p className="text-sm font-bold" style={{ color: MUTED }}>شكراً لطلبك من {storeName}</p>
                <p className="rounded-2xl px-3 py-2 text-sm font-black" style={{ backgroundColor: CARD }}>
                  رقم الطلب: <span dir="ltr">{doneId}</span>
                </p>
                {prepaid && (
                  <p className="rounded-2xl px-3 py-2 text-xs font-black leading-relaxed" style={{ backgroundColor: 'rgba(250,204,21,0.16)', color: VOLT }}>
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
                  style={{ borderColor: 'rgba(242,245,249,0.3)', color: IVORY }}
                >
                  العودة للمتجر
                </button>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-[22px] font-black @[40rem]:text-[28px]">إتمام الطلب — {orderTitle}</h2>
                  <button
                    type="button"
                    onClick={closeDrawer}
                    className="flex h-8 w-8 items-center justify-center rounded-full"
                    style={{ backgroundColor: CARD, color: IVORY }}
                    aria-label={st('إغلاق')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* order summary */}
                <div className="mt-3 rounded-2xl p-3" style={{ backgroundColor: CARD }}>
                  <div className="flex items-center gap-2">
                    {orderLines.map((l) => (
                      <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async"
                        key={l.product.id}
                        src={l.product.imageUrl}
                        alt={l.product.name}
                        className="h-12 w-12 rounded-xl object-cover"
                      />
                    ))}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-black">{orderTitle}</p>
                      <p className="text-[11px] font-bold" style={{ color: MUTED }}>
                        {orderLines.map((l) => l.product.name).join(' + ')}
                      </p>
                    </div>
                  </div>
                  {orderKind === 'bundle' && (
                    <p className="mt-2 rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(250,204,21,0.16)', color: VOLT }}>
                      باقة المواجهة — وفّرت {formatPrice(bundle.save)} من {formatPrice(bundle.listTotal)}
                    </p>
                  )}
                </div>

                {/* payment choice */}
                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => setPayment('cod')}
                    className="w-full rounded-2xl border-2 p-3 text-right transition-all"
                    style={
                      payment === 'cod'
                        ? { borderColor: VOLT, backgroundColor: CARD }
                        : { borderColor: 'rgba(242,245,249,0.15)', backgroundColor: 'rgba(242,245,249,0.04)' }
                    }
                    aria-pressed={payment === 'cod'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">الدفع عند الاستلام</span>
                      <span className="text-sm font-black" style={{ color: VOLT }}>
                        {formatPrice(payableTotal)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-bold" style={{ color: MUTED }}>
                      ادفع عند وصول طلبك — بدون أي تحويل مسبق
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayment('prepaid')}
                    className="w-full rounded-2xl border-2 p-3 text-right transition-all"
                    style={
                      payment === 'prepaid'
                        ? { borderColor: VOLT, backgroundColor: CARD }
                        : { borderColor: 'rgba(242,245,249,0.15)', backgroundColor: 'rgba(242,245,249,0.04)' }
                    }
                    aria-pressed={payment === 'prepaid'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">إنستا باي / فودافون كاش — خصم 5%</span>
                      <span className="text-sm font-black" style={{ color: VOLT }}>
                        <CountUp value={prepaidPrice(orderListTotal, FARIQ_CONFIG.prepaidDiscountPct) + orderShipping} format={formatPrice} />
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-black" style={{ color: VOLT }}>
                      وفّر {formatPrice(orderSave)} إضافية + أولوية شحن
                    </span>
                  </button>

                  {payment === 'prepaid' && (
                    <div className="rounded-2xl p-3" style={{ backgroundColor: CARD }}>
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
                                ? { backgroundColor: VOLT, color: '#111111' }
                                : { backgroundColor: PANEL, color: IVORY }
                            }
                            aria-pressed={prepaidMethod === m.id}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5" style={{ borderColor: 'rgba(242,245,249,0.2)' }}>
                        <span className="text-sm font-black tracking-wide" dir="ltr">{prepaidNumber}</span>
                        <button
                          type="button"
                          onClick={() => copyNumber(prepaidNumber)}
                          className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black text-black transition-transform active:scale-95"
                          style={{ backgroundColor: VOLT }}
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
                      <p className="mt-1.5 text-[11px] font-bold" style={{ color: MUTED }}>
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
                      className="mt-1 w-full rounded-xl border border-white/20 bg-white/5 p-2.5 font-bold"
                      style={{ color: IVORY }}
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
                      className="mt-1 w-full rounded-xl border border-white/20 bg-white/5 p-2.5 text-left font-bold"
                      style={{ color: IVORY }}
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
                        className="mt-1 w-full rounded-xl border border-white/20 bg-white/5 p-2.5 font-bold"
                        triggerStyle={{ color: IVORY }}
                      />
                    </label>
                    <label className="block text-xs font-bold" {...checkoutA11y.labelProps('address')}>
                      العنوان بالتفصيل
                      <input
                        type="text"
                        value={address} {...checkoutA11y.fieldProps('address')}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="الشارع، المبنى، الشقة"
                        className="mt-1 w-full rounded-xl border border-white/20 bg-white/5 p-2.5 font-bold"
                        style={{ color: IVORY }}
                      />
                      {checkoutA11y.errorEl('address')}
                    </label>
                  </div>
                  <div className="flex items-center justify-between px-1 text-xs font-bold">
                    <span style={{ color: MUTED }}>
                      الإجمالي {orderShipping === 0 ? '— شحن مجاني' : `+ شحن ${formatPrice(orderShipping)}`}:
                    </span>
                    <span className="text-base font-black" style={{ color: VOLT }}>
                      <CountUp value={payableTotal} format={formatPrice} />
                    </span>
                  </div>
                  {error && <p className="text-xs font-black text-red-400">{error}</p>}
                  <button
                    type="submit"
                    disabled={submitting || orderLines.length === 0 || !codTurnstileReady}
                    className="w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black text-black shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                    style={{ backgroundColor: VOLT }}
                  >
                    {submitting
                      ? 'جاري إرسال الطلب...'
                      : `تأكيد الطلب الآن — ${formatPrice(payableTotal)} ج.م ←`}
                  </button>
                  <p className="flex items-center justify-center gap-1 text-center text-[11px] font-bold" style={{ color: MUTED }}>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    ✓ معاينة قبل الدفع • ✓ ضمان سنتين على ألترا برو
                  </p>
                  <p className="flex items-center justify-center gap-1 text-center text-[11px] font-bold" style={{ color: MUTED }}>
                    <Truck className="h-3.5 w-3.5" />
                    شحن مجاني للطلبات من {formatPrice(shipThreshold)} — توصيل خلال 24-48 ساعة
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
