// SarhConfigurator — صَرْح // SARH (luxury espresso machine monolith configurator).
//
// "المونو ليث": the client configures ONE machine — finish (royal green /
// marble white / matte black), trim (matte gold / stainless), edition
// (M1 Barista / M1 Pro) — across a 4-angle studio stage, then optionally
// adds the Barista kit (machine + grinder + tamper set) and checks out
// in one step. Three feature blocks: 9 Bar PID, dual boiler, 5-year
// warranty.
//
// BUNDLE MATH (verified anchors, via prepaidPrice() — round-half-down):
//   M1 Barista 18,900 → prepaid −5% → 17,955 exact (18,900 × 0.95).
//   Barista kit list = 18,900 + grinder 3,400 + tamper set 1,400
//   = 23,700 → kit 22,500, save 1,200; prepaid kit → 21,375, save 1,125
//   (22,500 × 0.95 = 21,375 exact).
//   M1 Pro = Barista + 4,500 = 23,400 → prepaid 22,230; Pro kit list
//   28,200 → kit 27,000, prepaid 25,650. The Pro +4,500 is per the
//   spec sheet §5A (M1 Pro = 23,400).
//
// ORDER LINES (Nasaq exact-split pattern — splitTotal below): the kit's
// COD lines used to carry list prices (23,700 / 28,200) while the
// charged total was the kit price (22,500 / 27,000). Now the charged
// total is split proportionally across machine + grinder + tamper so
// the lines sum EXACTLY to it (Barista COD 17,943 + 3,228 + 1,329 =
// 22,500; Barista prepaid 17,046 + 3,066 + 1,263 = 21,375; Pro COD
// 22,404 + 3,255 + 1,341 = 27,000; Pro prepaid 21,284 + 3,093 + 1,273
// = 25,650). A single machine (no kit) is one line at the charged
// price. Savings still travel in discountNote. Shipping is 0 on every
// configured order (cheapest machine 18,900 ≥ free-ship 2,000), so the
// lines sum to the charged total exactly.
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
// Per-finish photo sets do NOT exist on Unsplash: no verified photo of
// a royal-green, marble-white or matte-black espresso machine was
// found, so each finish maps to the closest verified machine photo
// (chrome lever / cream lever / dark chrome side) and the swatch changes
// the stage tint + labels. Flagged in the data file — the finish photos
// are honest substitutes, not true finish matches.

import React, { useMemo, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  Award,
  BadgeCheck,
  Check,
  Coffee,
  Copy,
  Flame,
  Gauge,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import {
  SARH_CONFIG,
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
import { useStoreContactNumbers } from '../../lib/storeContact';
import { CountUp } from './CountUp';

import { SmartStoreImage } from './SmartStoreImage';
export interface SarhConfiguratorProps {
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


/**
 * Split a charged total across list-price weights so the lines sum
 * EXACTLY to the total: floor each share, then hand the leftover
 * 1-EGP coins to the largest fractional remainders (ties: first item).
 * Same helper as NasaqBroadsheet.splitTotal() — the Nasaq exact-split
 * pattern (see the NASAQ_CONFIG comment in templateFeatures.ts).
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

/** Feature blocks: 9 Bar PID, dual boiler, 5-year warranty. */
const FEATURE_BLOCKS = [
  {
    icon: 'gauge' as const,
    title: '9 بار PID',
    body: 'ضغط ثابت 9 بار مع تحكم PID في حرارة الماء — استخلاص متسق بنفس الجودة في كل مرة.',
  },
  {
    icon: 'flame' as const,
    title: 'غلايتان مزدوجتان',
    body: 'غلاية استخلاص مستقلة + غلاية بخار — حضّر الإسبريسو واخفق الحليب في نفس اللحظة.',
  },
  {
    icon: 'award' as const,
    title: 'ضمان 5 سنوات',
    body: 'ضمان شامل 5 سنوات على الماكينة مع صيانة وقطع غيار أصلية.',
  },
];

export const SarhConfigurator: React.FC<SarhConfiguratorProps> = (props) => {
  const { st } = useStoreLanguage();
  const { instapayNumber: INSTAPAY_NUMBER, vodafoneCashNumber: VODAFONE_CASH_NUMBER, whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const {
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
  const products = props.products;
  const isMobile = layout === 'mobile';

  // --- configurator state (all hooks at the top) ---
  const [finishId, setFinishId] = useState(SARH_CONFIG.finishes[0].id);
  const [trimId, setTrimId] = useState(SARH_CONFIG.trims[0].id);
  const [editionId, setEditionId] = useState(SARH_CONFIG.editions[0].id);
  const [angleId, setAngleId] = useState(SARH_CONFIG.angles[0].id);
  const [kitOn, setKitOn] = useState(false);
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
    () => SARH_CONFIG.finishes.find((f) => f.id === finishId) ?? SARH_CONFIG.finishes[0],
    [finishId],
  );
  const trim = useMemo(
    () => SARH_CONFIG.trims.find((t) => t.id === trimId) ?? SARH_CONFIG.trims[0],
    [trimId],
  );
  const edition = useMemo(
    () => SARH_CONFIG.editions.find((e) => e.id === editionId) ?? SARH_CONFIG.editions[0],
    [editionId],
  );
  const angle = useMemo(
    () => SARH_CONFIG.angles.find((a) => a.id === angleId) ?? SARH_CONFIG.angles[0],
    [angleId],
  );

  const machineProduct = useMemo(() => findProduct(finish.productId), [findProduct, finish]);
  const grinder = useMemo(() => findProduct(SARH_CONFIG.grinderId), [findProduct]);
  const tamperSet = useMemo(() => findProduct(SARH_CONFIG.tamperSetId), [findProduct]);
  const extraProducts = useMemo(
    () => SARH_CONFIG.extraIds.map(findProduct).filter(Boolean),
    [findProduct],
  );

  // --- studio stage photo: the 'front' angle is the selected finish's
  // product photo; the other angles are fixed product photos. ---
  const stagePhoto = useMemo(() => {
    if (angle.id === 'front') return machineProduct.imageUrl;
    return findProduct(angle.productId).imageUrl;
  }, [angle, machineProduct, findProduct]);

  // --- totals: kit discount first, then prepaid −5% on the whole order ---
  const machinePrice = SARH_CONFIG.machineBasePrice + edition.priceDelta;
  const kitList = machinePrice + grinder.price + tamperSet.price;
  const kitPrice = kitList - SARH_CONFIG.kitSave;
  const configuredTotal = kitOn ? kitPrice : machinePrice;
  const listTotal = kitOn ? kitList : machinePrice;
  const prepaid = payment === 'prepaid';
  const finalTotal = prepaid
    ? prepaidPrice(configuredTotal, SARH_CONFIG.prepaidDiscountPct)
    : configuredTotal;
  const prepaidSave = prepaid ? configuredTotal - finalTotal : 0;
  const totalSave = listTotal - finalTotal;
  const shipThreshold = freeShipThreshold ?? SARH_CONFIG.freeShipThreshold;
  const shipping = configuredTotal >= shipThreshold ? 0 : shippingFee;
  const payableTotal = finalTotal + shipping;

  const configLabel = `${finish.labelAr} · ${trim.labelAr} · ${edition.labelAr}`;

  const discountNote = useMemo(() => {
    const parts: string[] = [`SARH M1 — ${configLabel}`];
    if (kitOn) {
      parts.push(`طقم الباريستا: وفّر ${SARH_CONFIG.kitSave} ج.م (ماكينة + مطحنة + تامبر)`);
    }
    if (prepaid) {
      const methodLabel = prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
      parts.push(
        `دفع مسبق ${methodLabel} (-5%): وفّر ${prepaidSave} ج.م — الإيصال واتساب`,
      );
    }
    return parts.join(' + ');
  }, [configLabel, kitOn, prepaid, prepaidMethod, prepaidSave]);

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
      // Nasaq exact-split pattern: lines must sum EXACTLY to the
      // charged total (finalTotal == payableTotal — shipping is 0 on
      // every configured order). Kit: split the kit/prepaid total
      // across machine + grinder + tamper by list-price weight.
      // Single machine: one line at the charged (possibly prepaid)
      // price, not the list price.
      const lines: CodLineInput[] = [];
      if (kitOn) {
        const split = splitTotal(finalTotal, [
          machinePrice,
          grinder.price,
          tamperSet.price,
        ]);
        lines.push(
          { product: machineProduct, size: '', color: configLabel, qty: 1, unitPrice: split[0] },
          { product: grinder, size: '', color: '', qty: 1, unitPrice: split[1] },
          { product: tamperSet, size: '', color: '', qty: 1, unitPrice: split[2] },
        );
      } else {
        lines.push({ product: machineProduct, size: '', color: configLabel, qty: 1, unitPrice: finalTotal });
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

  const finishHex = finish.hex;
  const trimHex = trim.hex;

  return (
    <div
      dir="rtl"
      className="@container sarh-root w-full overflow-x-clip"
      style={{ backgroundColor: '#F5F1E8', color: '#1C1A16' }}
    >
      <style>{`
        .sarh-glass { background: rgba(255,255,255,0.78); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
        .sarh-card { background: rgba(255,255,255,0.82); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border: 1px solid rgba(255,255,255,0.95); box-shadow: 0 10px 30px rgba(14,59,46,0.10); }
        .sarh-stage { box-shadow: 0 18px 44px rgba(14,59,46,0.20); }
        .sarh-drawer { animation: sarh-slide-in 0.28s ease-out; }
        .sarh-sheet { animation: sarh-sheet-up 0.3s ease-out; }
        .sarh-fade { animation: sarh-fade-in 0.35s ease-out; }
        @keyframes sarh-slide-in { from { transform: translateX(-24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes sarh-sheet-up { from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes sarh-fade-in { from { opacity: 0; } to { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .sarh-drawer, .sarh-sheet, .sarh-fade { animation: none; }
          * { transition-duration: 0.01ms !important; }
        }
      `}</style>

      {/* ---------- floating monolith header ---------- */}
      <header
        className="sarh-glass sticky top-0 z-30 w-full border-b"
        style={{ borderColor: 'rgba(14,59,46,0.10)' }}
      >
        <div className="mx-auto w-full max-w-[1380px] px-4 py-3 @[40rem]:px-8">
          <div className="flex flex-wrap items-center gap-2">
            <MerchantLogoMark size={34} />
            <div className="flex items-center gap-2" data-paradigm-wordmark>
              <span
                className="flex h-10 w-10 items-center justify-center rounded-xl text-xl font-black text-white"
                style={{ backgroundColor: '#0E3B2E' }}
              >
                ص
              </span>
              <div className="leading-tight">
                <p className="text-lg font-black">
                  صَرْح <span className="text-xs font-bold tracking-widest" style={{ color: '#6A655C' }}>// SARH</span>
                  <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: '#B08D2E' }} />
                </p>
                <p className="text-[11px] font-bold" style={{ color: '#6A655C' }}>ماكينة الإسبريسو المونو ليث — كوّنها على ذوقك</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="mr-auto flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-black text-white shadow-md transition-transform active:scale-95"
              style={{ backgroundColor: '#0E3B2E', color: onAccText }}
            >
              <ShoppingBag className="h-4 w-4" />
              ماكينتك · {formatPrice(configuredTotal)}
            </button>
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="rounded-full border px-3 py-2 text-xs font-black transition-colors"
                style={{ borderColor: 'rgba(14,59,46,0.25)', color: '#0E3B2E' }}
              >
                المتجر
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pb-28 pt-5 @[40rem]:px-8">
        {/* ---------- headline ---------- */}
        <h1 className="text-center text-[29px] font-black leading-[1.2] @[40rem]:text-[clamp(2.75rem,4.5cqw,4.25rem)]">
          SARH M1 — {edition.labelAr}
        </h1>
        <p className="mt-1.5 text-center text-sm font-bold" style={{ color: '#6A655C' }}>
          {storeName} · {configLabel} · 9 بار PID · غلايتان مزدوجتان · ضمان 5 سنوات
        </p>

        {/* ---------- studio stage + configurator ---------- */}
        <div className={isMobile ? 'mt-5 flex flex-col gap-4' : 'mt-6 grid grid-cols-5 gap-5'}>
          {/* stage */}
          <section className="col-span-1 @[40rem]:col-span-3">
            <div
              className="sarh-stage relative overflow-hidden rounded-3xl"
              style={{ border: `2px solid ${trimHex}`, boxShadow: `0 0 0 4px ${finishHex}33, 0 18px 44px rgba(14,59,46,0.20)` }}
            >
              <SmartStoreImage
                key={stagePhoto + angle.id}
                src={stagePhoto}
                alt={`SARH M1 — ${angle.labelAr}`}
                className="sarh-fade h-72 w-full object-cover @[40rem]:h-96"
              />
              <div
                className="absolute inset-x-0 bottom-0 px-3 pb-2.5 pt-8 text-right"
                style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.78), rgba(0,0,0,0.35) 55%, transparent)' }}
              >
                <p className="text-sm font-black text-white">
                  {angle.labelAr} · {finish.labelAr}
                </p>
                <p className="text-[11px] font-bold text-white/85">
                  {trim.labelAr} · {edition.labelAr} · صورة توضيحية للتشطيب
                </p>
              </div>
              <span
                className="absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-black text-white"
                style={{ backgroundColor: '#0E3B2E' }}
              >
                SARH M1
              </span>
            </div>

            {/* angle switcher */}
            <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="زوايا الاستوديو">
              {SARH_CONFIG.angles.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="tab"
                  aria-selected={angleId === a.id}
                  onClick={() => setAngleId(a.id)}
                  className="rounded-full px-3.5 py-1.5 text-xs font-black transition-all"
                  style={
                    angleId === a.id
                      ? { backgroundColor: '#0E3B2E', color: onAccText }
                      : { backgroundColor: 'rgba(255,255,255,0.85)', color: '#1C1A16', border: '1px solid rgba(14,59,46,0.18)' }
                  }
                >
                  {a.labelAr}
                </button>
              ))}
            </div>

            {/* feature blocks */}
            <div className="mt-4 grid grid-cols-1 gap-3 @[40rem]:grid-cols-3">
              {FEATURE_BLOCKS.map((f) => (
                <article key={f.title} className="sarh-card rounded-3xl p-3.5">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: '#0E3B2E' }}
                  >
                    {f.icon === 'gauge' ? (
                      <Gauge className="h-4 w-4" />
                    ) : f.icon === 'flame' ? (
                      <Flame className="h-4 w-4" />
                    ) : (
                      <Award className="h-4 w-4" />
                    )}
                  </span>
                  <h3 className="mt-2 text-sm font-black">{f.title}</h3>
                  <p className="mt-1 text-xs font-bold leading-relaxed" style={{ color: '#6A655C' }}>
                    {f.body}
                  </p>
                </article>
              ))}
            </div>
          </section>

          {/* configurator panel */}
          <section className="col-span-1 @[40rem]:col-span-2">
            <div className="sarh-card rounded-3xl p-4">
              {/* finish swatches */}
              <p className="text-xs font-black" style={{ color: '#6A655C' }}>التشطيب — {finish.labelAr}</p>
              <div className="mt-2 flex gap-2.5">
                {SARH_CONFIG.finishes.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFinishId(f.id)}
                    className="flex flex-1 flex-col items-center gap-1.5 rounded-2xl border-2 p-2.5 transition-all active:scale-95"
                    style={
                      finishId === f.id
                        ? { borderColor: '#0E3B2E', backgroundColor: 'rgba(255,255,255,0.95)' }
                        : { borderColor: 'rgba(14,59,46,0.15)', backgroundColor: 'rgba(255,255,255,0.55)' }
                    }
                    aria-pressed={finishId === f.id}
                  >
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-full border shadow-inner"
                      style={{ backgroundColor: f.hex, borderColor: 'rgba(0,0,0,0.15)', color: '#fff' }}
                    >
                      {finishId === f.id && <Check className="h-4 w-4" />}
                    </span>
                    <span className="text-xs font-black leading-tight">{f.labelAr}</span>
                  </button>
                ))}
              </div>

              {/* trim toggle */}
              <p className="mt-4 text-xs font-black" style={{ color: '#6A655C' }}>اللمسات المعدنية</p>
              <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-full bg-black/5 p-1">
                {SARH_CONFIG.trims.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTrimId(t.id)}
                    className="flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-black transition-all"
                    style={
                      trimId === t.id
                        ? { backgroundColor: '#0E3B2E', color: onAccText }
                        : { color: '#1C1A16' }
                    }
                    aria-pressed={trimId === t.id}
                  >
                    <span
                      className="inline-block h-3.5 w-3.5 rounded-full border"
                      style={{ backgroundColor: t.hex, borderColor: 'rgba(0,0,0,0.2)' }}
                    />
                    {t.labelAr}
                  </button>
                ))}
              </div>

              {/* edition switch */}
              <p className="mt-4 text-xs font-black" style={{ color: '#6A655C' }}>الإصدار</p>
              <div className="mt-2 space-y-2">
                {SARH_CONFIG.editions.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => setEditionId(e.id)}
                    className="w-full rounded-2xl border-2 p-3 text-right transition-all"
                    style={
                      editionId === e.id
                        ? { borderColor: '#0E3B2E', backgroundColor: 'rgba(255,255,255,0.95)' }
                        : { borderColor: 'rgba(14,59,46,0.15)', backgroundColor: 'rgba(255,255,255,0.55)' }
                    }
                    aria-pressed={editionId === e.id}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">{e.labelAr}</span>
                      <span className="text-sm font-black" style={{ color: '#0E3B2E' }}>
                        {formatPrice(SARH_CONFIG.machineBasePrice + e.priceDelta)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-bold" style={{ color: '#6A655C' }}>
                      {e.blurb}
                    </span>
                  </button>
                ))}
              </div>

              {/* price */}
              <div className="mt-4 border-t pt-3" style={{ borderColor: 'rgba(14,59,46,0.12)' }}>
                <div className="flex items-center justify-between text-sm font-bold">
                  <span style={{ color: '#6A655C' }}>سعر الماكينة ({configLabel})</span>
                  <span>{formatPrice(machinePrice)}</span>
                </div>
                {kitOn && (
                  <div className="mt-1.5 flex items-center justify-between text-sm font-bold">
                    <span style={{ color: '#6A655C' }}>طقم الباريستا (مطحنة + تامبر)</span>
                    <span style={{ color: '#0E3B2E' }}>− {formatPrice(SARH_CONFIG.kitSave)}</span>
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-sm font-black">الإجمالي</span>
                  <span className="text-xl font-black" style={{ color: '#0E3B2E' }}>
                    <CountUp value={prepaid ? prepaidPrice(configuredTotal, SARH_CONFIG.prepaidDiscountPct) : configuredTotal} format={formatPrice} />
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="flex items-center gap-1 rounded-full px-2.5 py-1" style={{ backgroundColor: 'rgba(176,141,46,0.22)', color: '#0E3B2E' }}>
                    <BadgeCheck className="h-3.5 w-3.5" /> وفّرت {formatPrice(totalSave)}
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1" style={{ color: '#6A655C' }}>
                    <Truck className="h-3.5 w-3.5" />
                    {shipping === 0 ? 'شحن مجاني' : `الشحن: ${formatPrice(shippingFee)}`}
                  </span>
                </div>
              </div>

              {/* payment toggle */}
              <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-black/5 p-1">
                <button
                  type="button"
                  onClick={() => setPayment('cod')}
                  className="rounded-xl py-2.5 text-xs font-black transition-all"
                  style={payment === 'cod' ? { backgroundColor: '#0E3B2E', color: onAccText } : { color: '#1C1A16' }}
                  aria-pressed={payment === 'cod'}
                >
                  الدفع عند الاستلام
                </button>
                <button
                  type="button"
                  onClick={() => setPayment('prepaid')}
                  className="rounded-xl py-2.5 text-xs font-black transition-all"
                  style={payment === 'prepaid' ? { backgroundColor: '#B08D2E', color: '#fff' } : { color: '#1C1A16' }}
                  aria-pressed={payment === 'prepaid'}
                >
                  مسبق −5% · {formatPrice(prepaidPrice(configuredTotal, SARH_CONFIG.prepaidDiscountPct))}
                </button>
              </div>

              {!isMobile && (
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="mt-4 w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black text-white shadow-lg transition-transform active:scale-95"
                  style={{ backgroundColor: accent, color: onAccText }}
                >
                  اطلب ماكينتك الآن — <CountUp value={payableTotal} format={formatPrice} />
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddToCart({ ...machineProduct, price: machinePrice }, '', configLabel)}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full border-2 py-3 text-sm font-black transition-all active:scale-95"
                style={{ borderColor: 'rgba(14,59,46,0.35)', color: '#0E3B2E' }}
              >
                <ShoppingBag className="h-4 w-4" /> أضف الماكينة للسلة — {formatPrice(machinePrice)}
              </button>
            </div>

            {/* ---------- Barista kit bundle card ---------- */}
            <section className="sarh-card mt-4 rounded-3xl p-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
                  <Coffee className="h-5 w-5" style={{ color: '#0E3B2E' }} />
                  طقم الباريستا الكامل
                </h2>
                <span className="rounded-full px-2.5 py-1 text-[11px] font-black text-white" style={{ backgroundColor: '#B08D2E' }}>
                  وفّر {formatPrice(SARH_CONFIG.kitSave)}
                </span>
              </div>
              <p className="mt-1 text-xs font-bold leading-relaxed" style={{ color: '#6A655C' }}>
                الماكينة + مطحنة احترافية + طقم تامبر — كل ما تحتاجه لشوت مثالي من أول يوم
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[grinder, tamperSet].map((p) => (
                  <div key={p.id} className="overflow-hidden rounded-2xl bg-white/85">
                    <SmartStoreImage decoding="async" src={p.imageUrl} alt={p.name} className="h-24 w-full object-cover" loading="lazy" />
                    <p className="truncate px-2 pt-1.5 text-[11px] font-black">{p.name}</p>
                    <p className="px-2 pb-2 text-[11px] font-black" style={{ color: '#0E3B2E' }}>{formatPrice(p.price)}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between text-sm font-bold">
                <span style={{ color: '#6A655C' }}>
                  السعر العادي <span className="line-through opacity-60">{formatPrice(kitList)}</span>
                </span>
                <span className="text-base font-black" style={{ color: '#0E3B2E' }}>{formatPrice(kitPrice)}</span>
              </div>
              <p className="mt-1 text-[11px] font-bold" style={{ color: '#6A655C' }}>
                بالدفع المسبق −5%: {formatPrice(prepaidPrice(kitPrice, SARH_CONFIG.prepaidDiscountPct))} — وفّر {formatPrice(kitList - prepaidPrice(kitPrice, SARH_CONFIG.prepaidDiscountPct))} عن السعر العادي
              </p>
              <button
                type="button"
                onClick={() => setKitOn((v) => !v)}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full py-3 text-sm font-black transition-all active:scale-95"
                style={
                  kitOn
                    ? { backgroundColor: '#0E3B2E', color: onAccText }
                    : { backgroundColor: 'rgba(255,255,255,0.9)', color: '#0E3B2E', border: '1.5px dashed rgba(14,59,46,0.45)' }
                }
                aria-pressed={kitOn}
              >
                {kitOn ? (
                  <>
                    <Check className="h-4 w-4" /> ✓ الطقم ضمن طلبك
                  </>
                ) : (
                  'أضف طقم الباريستا للطلب'
                )}
              </button>
            </section>
          </section>
        </div>

        {/* ---------- extra store products (shared cart) ---------- */}
        <section className="mx-auto mt-8 w-full max-w-[1380px]">
          <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
            <Coffee className="h-5 w-5" style={{ color: '#0E3B2E' }} />
            أكمل ركن القهوة
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 @[40rem]:grid-cols-3">
            {extraProducts.map((p) => {
              const ci = cartIndexOf(p.id);
              const inCart = ci >= 0;
              return (
                <article key={p.id} className="sarh-card rounded-3xl p-3">
                  <SmartStoreImage decoding="async" src={p.imageUrl} alt={p.name} className="h-36 w-full rounded-2xl object-cover" loading="lazy" />
                  <h3 className="mt-2 text-sm font-black leading-snug">{p.name}</h3>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-sm font-black" style={{ color: '#0E3B2E' }}>{formatPrice(p.price)}</span>
                    {inCart ? (
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full border"
                          style={{ borderColor: 'rgba(14,59,46,0.3)', color: '#0E3B2E' }}
                          aria-label="تقليل الكمية"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-6 text-center text-sm font-black">{cart[ci].quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: '#0E3B2E', color: onAccText }}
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
        <div className="sarh-glass fixed inset-x-0 bottom-0 z-40 border-t px-3 py-2.5" style={{ borderColor: 'rgba(14,59,46,0.12)' }}>
          <div className="mx-auto flex w-full max-w-xl items-center gap-2">
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[11px] font-black" style={{ color: '#0E3B2E' }}>
                {configLabel} · وفّرت {formatPrice(totalSave)}{shipping === 0 ? ' · شحن مجاني' : ''}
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
              اطلب ماكينتك ←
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
            className={`sarh-glass absolute overflow-y-auto ${
              isMobile
                ? 'sarh-sheet inset-x-0 bottom-0 max-h-[92vh] rounded-t-3xl p-4'
                : 'sarh-drawer top-0 bottom-0 left-0 w-[min(430px,94vw)] p-5 shadow-2xl'
            }`}
            style={{ backgroundColor: 'rgba(245,241,232,0.96)' }}
          >
            {doneId ? (
              /* ---------- receipt ---------- */
              <div className="space-y-3 text-center">
                <BadgeCheck className="mx-auto h-12 w-12" style={{ color: '#0E3B2E' }} />
                <p className="text-lg font-black">تم استلام طلبك بنجاح</p>
                <p className="text-sm font-bold" style={{ color: '#6A655C' }}>
                  شكراً لطلبك من {storeName}
                </p>
                <p className="rounded-2xl bg-white/85 px-3 py-2 text-sm font-black">
                  رقم الطلب: <span dir="ltr">{doneId}</span>
                </p>
                {prepaid && (
                  <p className="rounded-2xl px-3 py-2 text-xs font-black leading-relaxed" style={{ backgroundColor: 'rgba(176,141,46,0.22)', color: '#0E3B2E' }}>
                    تم الدفع مسبقاً ({prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش'}) — أرسل صورة الإيصال على واتساب لتأكيد الشحن بأولوية
                  </p>
                )}
                <div className="rounded-2xl bg-white/85 p-3 text-right">
                  <p className="flex items-center gap-1 text-sm font-black" style={{ color: '#0E3B2E' }}>
                    <Coffee className="h-4 w-4" /> أول شوت مع SARH M1
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pr-5 text-xs font-bold leading-relaxed" style={{ color: '#6A655C' }}>
                    <li>اشطف الماكينة بالماء الساخن قبل أول استخدام</li>
                    <li>اطحن طازجاً: 18غ بن لكل شوت مزدوج، واضغط بالتامبر بثبات</li>
                    <li>استخلاص مثالي: 25–30 ثانية لشوت مزدوج 36مل</li>
                    <li>نظّف البورتافلتر بعد كل استخدام وأزل الترسبات شهرياً</li>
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
                  style={{ borderColor: 'rgba(14,59,46,0.3)', color: '#0E3B2E' }}
                >
                  العودة للمتجر
                </button>
              </div>
            ) : (
              /* ---------- checkout form ---------- */
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-[22px] font-black @[40rem]:text-[28px]">إتمام طلب الماكينة</h2>
                  <button
                    type="button"
                    onClick={closeDrawer}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/85"
                    style={{ color: '#0E3B2E' }}
                    aria-label={st('إغلاق')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* configuration summary */}
                <div className="mt-3 rounded-2xl bg-white/85 p-3">
                  <div className="flex items-center gap-2">
                    <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={machineProduct.imageUrl} alt={machineProduct.name} className="h-12 w-12 rounded-xl object-cover" />
                    {kitOn && (
                      <>
                        <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={grinder.imageUrl} alt={grinder.name} className="h-12 w-12 rounded-xl object-cover" />
                        <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={tamperSet.imageUrl} alt={tamperSet.name} className="h-12 w-12 rounded-xl object-cover" />
                      </>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-black">
                        SARH M1 — {edition.labelAr}
                      </p>
                      <p className="text-[11px] font-bold" style={{ color: '#6A655C' }}>
                        {configLabel}
                        {kitOn ? ' + طقم الباريستا' : ''}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {kitOn && (
                      <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(176,141,46,0.22)', color: '#0E3B2E' }}>
                        طقم الباريستا — وفّر {formatPrice(SARH_CONFIG.kitSave)}
                      </span>
                    )}
                    {shipping === 0 && (
                      <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-black" style={{ color: '#0E3B2E' }}>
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
                        ? { borderColor: '#0E3B2E', backgroundColor: 'rgba(255,255,255,0.9)' }
                        : { borderColor: 'rgba(14,59,46,0.15)', backgroundColor: 'rgba(255,255,255,0.55)' }
                    }
                    aria-pressed={payment === 'cod'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">الدفع عند الاستلام</span>
                      <span className="text-sm font-black" style={{ color: '#0E3B2E' }}>
                        {formatPrice(payableTotal)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-bold" style={{ color: '#6A655C' }}>
                      ادفع عند وصول طلبك — بدون أي تحويل مسبق
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayment('prepaid')}
                    className="w-full rounded-2xl border-2 p-3 text-right transition-all"
                    style={
                      payment === 'prepaid'
                        ? { borderColor: '#0E3B2E', backgroundColor: 'rgba(255,255,255,0.9)' }
                        : { borderColor: 'rgba(14,59,46,0.15)', backgroundColor: 'rgba(255,255,255,0.55)' }
                    }
                    aria-pressed={payment === 'prepaid'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">إنستا باي / فودافون كاش — خصم 5%</span>
                      <span className="text-sm font-black" style={{ color: '#0E3B2E' }}>
                        <CountUp value={prepaidPrice(configuredTotal, SARH_CONFIG.prepaidDiscountPct) + shipping} format={formatPrice} />
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-black" style={{ color: '#0E3B2E' }}>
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
                                ? { backgroundColor: '#0E3B2E', color: onAccText }
                                : { backgroundColor: 'rgba(14,59,46,0.08)', color: '#1C1A16' }
                            }
                            aria-pressed={prepaidMethod === m.id}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5" style={{ borderColor: 'rgba(14,59,46,0.2)' }}>
                        <span className="text-sm font-black tracking-wide" dir="ltr">{prepaidNumber}</span>
                        <button
                          type="button"
                          onClick={() => copyNumber(prepaidNumber)}
                          className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black text-white transition-transform active:scale-95"
                          style={{ backgroundColor: '#0E3B2E', color: onAccText }}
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
                      <p className="mt-1.5 text-[11px] font-bold" style={{ color: '#6A655C' }}>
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
                  <div className="flex items-center justify-between px-1 text-xs font-bold">
                    <span style={{ color: '#6A655C' }}>
                      الإجمالي {shipping === 0 ? '— شحن مجاني' : `+ شحن ${formatPrice(shipping)}`}:
                    </span>
                    <span className="text-base font-black" style={{ color: '#0E3B2E' }}>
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
                  <p className="flex items-center justify-center gap-1 text-center text-[11px] font-bold" style={{ color: '#6A655C' }}>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    ✓ معاينة قبل الدفع • ✓ ضمان 5 سنوات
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
