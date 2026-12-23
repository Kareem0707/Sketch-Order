// NadaRitual — نَدى // NADA (botanical skincare diagnostic concierge).
//
// "صيدلية العناية الطبيعية": the client picks a skin type + a goal,
// gets a personalised 3-step ritual (morning ☀️ / evening ☾), and
// checks out in one step. Tiered ritual pricing via nadaRitualTotal()
// — morning glow anchor: 380 + 540 + 430 = 1,350 → 30% → 945, save
// 405; prepaid −5% → 898. Free shipping when all 3 steps are included.
// The gua sha (nada-6, 220) is an upsell extra line, never a ritual
// step. Extra store products (nada-7/8/9) go through the shared cart.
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
  Clock,
  Copy,
  Droplets,
  FlaskConical,
  Leaf,
  MessageCircle,
  Minus,
  Moon,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import {
  NADA_CONFIG,
  nadaRitualTotal,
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
export interface NadaRitualProps {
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


const MORNING_LABELS = ['تنظيف لطيف', 'نضارة مركزة', 'حماية يومية'];
const EVENING_LABELS = ['تنظيف لطيف', 'تغذية مركزة', 'عناية ليلية'];

/** Per-product ritual copy: volume + ingredients + usage line. */
const RITUAL_META: Record<string, { volume: string; ingredients: string; usage: string }> = {
  'nada-1': {
    volume: '150مل',
    ingredients: 'أحماض أمينية لطيفة • pH متوازن 5.5 • بانثينول',
    usage: 'دلّك كمية صغيرة على بشرة مبللة صباحاً ومساءً، ثم اشطف بماء فاتر.',
  },
  'nada-2': {
    volume: '30مل',
    ingredients: 'فيتامين C 15% • نياسيناميد 5% • حمض الفيروليك',
    usage: '3–4 قطرات على بشرة نظيفة صباحاً، قبل واقي الشمس.',
  },
  'nada-3': {
    volume: '50مل',
    ingredients: 'SPF 50+ • PA++++ • ملمس غير دهني • مقاوم للماء',
    usage: 'طبقة سخية قبل الخروج بـ 15 دقيقة، وأعد التطبيق كل ساعتين.',
  },
  'nada-4': {
    volume: '30مل',
    ingredients: 'نياسيناميد 10% • هيالورونيك أسيد • زنك PCA',
    usage: '3–4 قطرات مساءً على بشرة نظيفة، قبل الكريم الليلي.',
  },
  'nada-5': {
    volume: '50مل',
    ingredients: 'ريتينول 0.3% • سيراميد NP • سكوالان',
    usage: 'كمية بحجم حبة البازلاء مساءً فقط، مع واقي شمس في الصباح.',
  },
};

interface RitualStep {
  index: number;
  label: string;
  product: CustomProduct;
  timing: string;
}

export const NadaRitual: React.FC<NadaRitualProps> = (props) => {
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

  // --- concierge state (all hooks at the top) ---
  const [skinTypeId, setSkinTypeId] = useState(NADA_CONFIG.skinTypes[0].id);
  const [goalId, setGoalId] = useState(NADA_CONFIG.goals[0].id);
  const [timeOfDay, setTimeOfDay] = useState<'morning' | 'evening'>('morning');
  /** Steps excluded by id — everything is included unless toggled out. */
  const [excluded, setExcluded] = useState<Record<string, boolean>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [guaShaOn, setGuaShaOn] = useState(false);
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

  const skinType = useMemo(
    () => NADA_CONFIG.skinTypes.find((s) => s.id === skinTypeId) ?? NADA_CONFIG.skinTypes[0],
    [skinTypeId],
  );
  const goal = useMemo(
    () => NADA_CONFIG.goals.find((g) => g.id === goalId) ?? NADA_CONFIG.goals[0],
    [goalId],
  );

  const steps: RitualStep[] = useMemo(() => {
    const serum = findProduct(goal.serumId);
    const cream = findProduct(
      timeOfDay === 'morning' ? NADA_CONFIG.morningCreamId : NADA_CONFIG.eveningCreamId,
    );
    const labels = timeOfDay === 'morning' ? MORNING_LABELS : EVENING_LABELS;
    const timing = timeOfDay === 'morning' ? 'صباحاً' : 'مساءً';
    return [
      { index: 0, label: labels[0], product: findProduct(NADA_CONFIG.cleanserId), timing: 'صباحاً ومساءً' },
      { index: 1, label: labels[1], product: serum, timing },
      { index: 2, label: labels[2], product: cream, timing },
    ];
  }, [findProduct, goal, timeOfDay]);

  const guaSha = useMemo(() => findProduct(NADA_CONFIG.guaShaId), [findProduct]);
  const extraProducts = useMemo(
    () => ['nada-7', 'nada-8', 'nada-9'].map(findProduct).filter(Boolean),
    [findProduct],
  );

  const includedSteps = useMemo(
    () => steps.filter((s) => !excluded[s.product.id]),
    [steps, excluded],
  );
  const includedCount = includedSteps.length;

  // --- totals: tier discount first, then prepaid −5% on the whole order ---
  const listTotal = useMemo(
    () => includedSteps.reduce((sum, s) => sum + s.product.price, 0),
    [includedSteps],
  );
  const ritual = useMemo(
    () => nadaRitualTotal(listTotal, includedCount, false),
    [listTotal, includedCount],
  );
  const guaShaPrice = guaShaOn && guaSha ? guaSha.price : 0;
  const prepaid = payment === 'prepaid';
  const finalTotal = useMemo(
    () =>
      prepaid
        ? prepaidPrice(ritual.total + guaShaPrice, NADA_CONFIG.prepaidDiscountPct)
        : ritual.total + guaShaPrice,
    [prepaid, ritual, guaShaPrice],
  );
  const prepaidSave = prepaid ? ritual.total + guaShaPrice - finalTotal : 0;
  const freeShipping = includedCount === 3;
  const shipping = freeShipping ? 0 : shippingFee;
  const payableTotal = finalTotal + shipping;
  const totalSave = listTotal + guaShaPrice - finalTotal;

  const discountNote = useMemo(() => {
    const parts: string[] = [];
    if (ritual.percent > 0) {
      parts.push(`خصم الروتين ${ritual.percent}% (−${ritual.save} ج.م)`);
    }
    if (prepaid) {
      const methodLabel = prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
      parts.push(
        `دفع مسبق ${methodLabel} (-5%): وفّر ${prepaidSave} ج.م — الإيصال واتساب`,
      );
    }
    if (guaShaOn) parts.push('أداة غوا شا كوارتز وردي (إضافة)');
    return parts.length > 0 ? parts.join(' + ') : undefined;
  }, [ritual, prepaid, prepaidMethod, prepaidSave, guaShaOn]);

  const prepaidNumber = prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;

  // --- handlers ---
  const toggleStep = (id: string) =>
    setExcluded((prev) => ({ ...prev, [id]: !prev[id] }));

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
    if (submitting || includedCount === 0) return;
    const digits = phone.replace(/\D/g, '');
    if (!checkoutA11y.validate({ name, phone, address })) return;
    if (!name.trim() || digits.length < 10 || !address.trim()) {
      setError('أكمل الاسم ورقم موبايل صحيح (10 أرقام على الأقل) والعنوان بالتفصيل');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const lines: CodLineInput[] = includedSteps.map((s) => ({
        product: s.product,
        size: '',
        color: '',
        qty: 1,
        unitPrice: s.product.price,
      }));
      if (guaShaOn && guaSha) {
        lines.push({ product: guaSha, size: '', color: '', qty: 1, unitPrice: guaSha.price });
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

  const evening = timeOfDay === 'evening';

  return (
    <div
      dir="rtl"
      className="@container nada-root w-full overflow-x-clip"
      style={{
        backgroundColor: evening ? '#F3E8EA' : '#FAF4F2',
        color: '#241219',
      }}
    >
      <style>{`
        .nada-glass { background: rgba(255,255,255,0.72); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
        .nada-card { background: rgba(255,255,255,0.78); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border: 1px solid rgba(255,255,255,0.9); box-shadow: 0 10px 30px rgba(107,29,58,0.10); }
        .nada-step-excluded { opacity: 0.55; filter: saturate(0.6); }
        .nada-hero-rim { border: 1.5px solid rgba(107,29,58,0.55); box-shadow: 0 0 0 3px rgba(242,166,141,0.45), 0 14px 34px rgba(107,29,58,0.16); }
        .nada-drawer { animation: nada-slide-in 0.28s ease-out; }
        .nada-sheet { animation: nada-sheet-up 0.3s ease-out; }
        @keyframes nada-slide-in { from { transform: translateX(-24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes nada-sheet-up { from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .nada-drawer, .nada-sheet { animation: none; }
          * { transition-duration: 0.01ms !important; }
        }
      `}</style>

      {/* ---------- floating liquid-glass concierge header ---------- */}
      <header
        className="nada-glass sticky top-0 z-30 w-full border-b"
        style={{ borderColor: 'rgba(107,29,58,0.10)' }}
      >
        <div className="mx-auto w-full max-w-[1380px] px-4 py-3 @[40rem]:px-8">
          <div className="flex flex-wrap items-center gap-2">
            <MerchantLogoMark size={34} />
            <div className="flex items-center gap-2" data-paradigm-wordmark>
              <span
                className="flex h-10 w-10 items-center justify-center rounded-full text-xl font-black text-white"
                style={{ backgroundColor: '#6B1D3A' }}
              >
                ن
              </span>
              <div className="leading-tight">
                <p className="text-lg font-black">
                  نَدى <span className="text-xs font-bold tracking-widest" style={{ color: '#6A535C' }}>// NADA</span>
                  <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: '#F2A68D' }} />
                </p>
                <p className="text-[11px] font-bold" style={{ color: '#6A535C' }}>صيدلية العناية الطبيعية</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="mr-auto flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-black text-white shadow-md transition-transform active:scale-95"
              style={{ backgroundColor: '#6B1D3A', color: onAccText }}
            >
              <ShoppingBag className="h-4 w-4" />
              روتينك · {includedCount} خطوات
            </button>
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="rounded-full border px-3 py-2 text-xs font-black transition-colors"
                style={{ borderColor: 'rgba(107,29,58,0.25)', color: '#6B1D3A' }}
              >
                المتجر
              </button>
            )}
          </div>

          {/* skin-type pills */}
          <div className="mt-3">
            <p className="mb-1.5 flex items-center gap-1 text-[11px] font-black" style={{ color: '#6A535C' }}>
              <Droplets className="h-3.5 w-3.5" /> نوع بشرتك
            </p>
            <div className="flex flex-wrap gap-1.5">
              {NADA_CONFIG.skinTypes.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSkinTypeId(s.id)}
                  className="rounded-full px-3.5 py-1.5 text-xs font-black transition-all"
                  style={
                    skinTypeId === s.id
                      ? { backgroundColor: '#6B1D3A', color: onAccText }
                      : { backgroundColor: 'rgba(255,255,255,0.85)', color: '#241219', border: '1px solid rgba(107,29,58,0.18)' }
                  }
                >
                  {s.labelAr}
                </button>
              ))}
            </div>
          </div>

          {/* goal pills */}
          <div className="mt-2.5">
            <p className="mb-1.5 flex items-center gap-1 text-[11px] font-black" style={{ color: '#6A535C' }}>
              <Sparkles className="h-3.5 w-3.5" /> هدفك من الروتين
            </p>
            <div className="flex flex-wrap gap-1.5">
              {NADA_CONFIG.goals.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGoalId(g.id)}
                  className="rounded-full px-3.5 py-1.5 text-xs font-black transition-all"
                  style={
                    goalId === g.id
                      ? { backgroundColor: '#F2A68D', color: '#241219' }
                      : { backgroundColor: 'rgba(255,255,255,0.85)', color: '#241219', border: '1px solid rgba(107,29,58,0.18)' }
                  }
                >
                  {g.labelAr}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pb-28 pt-5 @[40rem]:px-8">
        {/* ---------- personalised headline ---------- */}
        <h1 className="text-center text-[29px] font-black leading-[1.2] @[40rem]:text-[clamp(2.75rem,4.5cqw,4.25rem)]">
          روتينك المخصص للبشرة {skinType.labelAr} — {goal.labelAr}
        </h1>
        <p className="mt-1.5 text-center text-sm font-bold" style={{ color: '#6A535C' }}>
          {storeName} · ثلاث خطوات فقط، صباحاً ومساءً، بمكونات نباتية لطيفة
        </p>

        {/* ---------- morning / evening switcher (gliding pill) ---------- */}
        <div
          className="nada-glass relative mx-auto mt-5 grid w-full max-w-sm grid-cols-2 rounded-full p-1"
          role="tablist"
          aria-label="وقت الروتين"
        >
          <span
            className="absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full transition-all duration-300"
            style={{
              backgroundColor: '#6B1D3A',
              insetInlineStart: evening ? 'calc(50% + 0px)' : '4px',
            }}
          />
          <button
            type="button"
            role="tab"
            aria-selected={!evening}
            onClick={() => setTimeOfDay('morning')}
            className="relative z-10 flex items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-black transition-colors"
            style={{ color: evening ? '#241219' : onAccText }}
          >
            <Sun className="h-4 w-4" /> صباحاً
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={evening}
            onClick={() => setTimeOfDay('evening')}
            className="relative z-10 flex items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-black transition-colors"
            style={{ color: evening ? onAccText : '#241219' }}
          >
            <Moon className="h-4 w-4" /> مساءً
          </button>
        </div>

        {/* ---------- connected 3-step ritual timeline ---------- */}
        <div className="relative mt-8">
          {!isMobile && (
            <div
              className="absolute top-24 right-[16%] left-[16%] h-px"
              style={{ background: 'linear-gradient(to left, rgba(107,29,58,0.35), rgba(242,166,141,0.7), rgba(107,29,58,0.35))' }}
              aria-hidden
            />
          )}
          <div className={isMobile ? 'flex flex-col gap-4' : 'grid grid-cols-3 gap-4'}>
            {steps.map((step) => {
              const p = step.product;
              const meta = RITUAL_META[p.id];
              const isIncluded = !excluded[p.id];
              const isHero = step.index === 1;
              const expanded = expandedId === p.id;
              return (
                <article
                  key={p.id}
                  className={`nada-card relative rounded-3xl p-3 transition-all ${isHero ? 'nada-hero-rim' : ''} ${isIncluded ? '' : 'nada-step-excluded'}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-black text-white"
                      style={{ backgroundColor: '#6B1D3A' }}
                    >
                      0{step.index + 1}
                    </span>
                    <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(242,166,141,0.35)', color: '#6B1D3A' }}>
                      {step.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : p.id)}
                    className="mt-2 block w-full overflow-hidden rounded-2xl"
                    aria-label={`تفاصيل ${p.name}`}
                  >
                    <SmartStoreImage decoding="async"
                      src={p.imageUrl}
                      alt={p.name}
                      className="h-44 w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                      loading="lazy"
                    />
                  </button>
                  <h3 className="mt-2.5 text-base font-black leading-snug">{p.name}</h3>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {meta && (
                      <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold" style={{ color: '#6A535C' }}>{meta.volume}</span>
                    )}
                    <span className="flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold" style={{ color: '#6A535C' }}>
                      <Clock className="h-3 w-3" /> {step.timing}
                    </span>
                    {isHero && (
                      <span className="rounded-full px-2 py-0.5 text-[11px] font-black" style={{ backgroundColor: '#6B1D3A', color: onAccText }}>
                        سيروم الروتين
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-base font-black" style={{ color: '#6B1D3A' }}>{formatPrice(p.price)}</span>
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : p.id)}
                      className="flex items-center gap-1 text-xs font-black"
                      style={{ color: '#6A535C' }}
                      aria-expanded={expanded}
                    >
                      <FlaskConical className="h-3.5 w-3.5" />
                      المكونات والاستخدام
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                  {expanded && meta && (
                    <div className="mt-2 rounded-2xl bg-white/85 p-3 text-xs font-bold leading-relaxed">
                      <p><span style={{ color: '#6B1D3A' }}>المكونات: </span>{meta.ingredients}</p>
                      <p className="mt-1"><span style={{ color: '#6B1D3A' }}>الاستخدام: </span>{meta.usage}</p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleStep(p.id)}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-black transition-all active:scale-95"
                    style={
                      isIncluded
                        ? { backgroundColor: '#6B1D3A', color: onAccText }
                        : { backgroundColor: 'rgba(255,255,255,0.9)', color: '#6B1D3A', border: '1.5px dashed rgba(107,29,58,0.45)' }
                    }
                    aria-pressed={isIncluded}
                  >
                    {isIncluded ? (
                      <>
                        <Check className="h-4 w-4" /> ✓ ضمن الروتين
                      </>
                    ) : (
                      'أعد إضافتها للروتين'
                    )}
                  </button>
                  {!isIncluded && (
                    <p className="mt-2 text-center text-[11px] font-black" style={{ color: '#6B1D3A' }}>
                      أعد إضافتها لفتح خصم الروتين الكامل 30%
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </div>

        {/* ---------- totals ---------- */}
        <section className="nada-card mx-auto mt-6 w-full max-w-2xl rounded-3xl p-4">
          <div className="flex items-center justify-between text-sm font-bold">
            <span style={{ color: '#6A535C' }}>قيمة الروتين ({includedCount} {includedCount === 1 ? 'خطوة' : 'خطوات'})</span>
            <span className="line-through opacity-60">{formatPrice(listTotal)}</span>
          </div>
          {ritual.percent > 0 && (
            <div className="mt-1.5 flex items-center justify-between text-sm font-bold">
              <span style={{ color: '#6A535C' }}>خصم الروتين {ritual.percent}%</span>
              <span style={{ color: '#6B1D3A' }}>− {formatPrice(ritual.save)}</span>
            </div>
          )}
          <div className="mt-2 flex items-center justify-between border-t pt-2.5" style={{ borderColor: 'rgba(107,29,58,0.12)' }}>
            <span className="text-sm font-black">إجمالي الروتين</span>
            <span className="text-xl font-black" style={{ color: '#6B1D3A' }}>
              <CountUp value={prepaid ? prepaidPrice(ritual.total, NADA_CONFIG.prepaidDiscountPct) : ritual.total} format={formatPrice} />
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="flex items-center gap-1 rounded-full px-2.5 py-1" style={{ backgroundColor: 'rgba(242,166,141,0.35)', color: '#6B1D3A' }}>
              <BadgeCheck className="h-3.5 w-3.5" /> وفّرت {formatPrice(totalSave)}
            </span>
            <span className="flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1" style={{ color: '#6A535C' }}>
              <Truck className="h-3.5 w-3.5" />
              {freeShipping ? 'شحن مجاني — الروتين كامل (3 خطوات)' : `الشحن: ${formatPrice(shippingFee)} — أكمل 3 خطوات للشحن المجاني`}
            </span>
          </div>
          {!isMobile && (
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              disabled={includedCount === 0}
              className="mt-4 w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black text-white shadow-lg transition-transform active:scale-95 disabled:opacity-50"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              اطلب روتينك الآن — <CountUp value={payableTotal} format={formatPrice} />
            </button>
          )}
        </section>

        {/* ---------- gua sha upsell ---------- */}
        {guaSha && (
          <section className="nada-card mx-auto mt-4 flex w-full max-w-2xl items-center gap-3 rounded-3xl p-3">
            <SmartStoreImage slot="thumbnail" decoding="async" src={guaSha.imageUrl} alt={guaSha.name} className="h-16 w-16 shrink-0 rounded-2xl object-cover" loading="lazy" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black">{guaSha.name}</p>
              <p className="text-[11px] font-bold leading-relaxed" style={{ color: '#6A535C' }}>
                أداة العناية — دلّك بها السيروم لامتصاص أعمق وإشراقة فورية
              </p>
              <p className="mt-0.5 text-sm font-black" style={{ color: '#6B1D3A' }}>{formatPrice(guaSha.price)}</p>
            </div>
            <button
              type="button"
              onClick={() => setGuaShaOn((v) => !v)}
              className="flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-black transition-all active:scale-95"
              style={
                guaShaOn
                  ? { backgroundColor: '#6B1D3A', color: onAccText }
                  : { backgroundColor: 'rgba(255,255,255,0.9)', color: '#6B1D3A', border: '1.5px solid rgba(107,29,58,0.35)' }
              }
              aria-pressed={guaShaOn}
            >
              {guaShaOn ? (
                <>
                  <Check className="h-4 w-4" /> مضافة
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" /> أضفها للطلب
                </>
              )}
            </button>
          </section>
        )}

        {/* ---------- extra store products (shared cart) ---------- */}
        <section className="mx-auto mt-8 w-full max-w-[1380px]">
          <h2 className="flex items-center gap-1.5 text-[22px] font-black @[40rem]:text-[28px]">
            <Leaf className="h-5 w-5" style={{ color: '#6B1D3A' }} />
            أكمل روتينك من المتجر
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 @[40rem]:grid-cols-3">
            {extraProducts.map((p) => {
              const ci = cartIndexOf(p.id);
              const inCart = ci >= 0;
              return (
                <article key={p.id} className="nada-card rounded-3xl p-3">
                  <SmartStoreImage decoding="async" src={p.imageUrl} alt={p.name} className="h-36 w-full rounded-2xl object-cover" loading="lazy" />
                  <h3 className="mt-2 text-sm font-black leading-snug">{p.name}</h3>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-sm font-black" style={{ color: '#6B1D3A' }}>{formatPrice(p.price)}</span>
                    {inCart ? (
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full border"
                          style={{ borderColor: 'rgba(107,29,58,0.3)', color: '#6B1D3A' }}
                          aria-label="تقليل الكمية"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-6 text-center text-sm font-black">{cart[ci].quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(ci, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: '#6B1D3A', color: onAccText }}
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
        <div className="nada-glass fixed inset-x-0 bottom-0 z-40 border-t px-3 py-2.5" style={{ borderColor: 'rgba(107,29,58,0.12)' }}>
          <div className="mx-auto flex w-full max-w-xl items-center gap-2">
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[11px] font-black" style={{ color: '#6B1D3A' }}>
                وفّرت {formatPrice(totalSave)}{freeShipping ? ' · شحن مجاني' : ''}
              </p>
              <p className="text-base font-black">
                <CountUp value={payableTotal} format={formatPrice} />
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              disabled={includedCount === 0}
              className="shrink-0 rounded-full px-5 py-3 text-sm font-black text-white shadow-lg transition-transform active:scale-95 disabled:opacity-50"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              اطلب روتينك ←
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
            className={`nada-glass absolute overflow-y-auto ${
              isMobile
                ? 'nada-sheet inset-x-0 bottom-0 max-h-[92vh] rounded-t-3xl p-4'
                : 'nada-drawer top-0 bottom-0 left-0 w-[min(430px,94vw)] p-5 shadow-2xl'
            }`}
            style={{ backgroundColor: 'rgba(250,244,242,0.96)' }}
          >
            {doneId ? (
              /* ---------- receipt ---------- */
              <div className="space-y-3 text-center">
                <BadgeCheck className="mx-auto h-12 w-12" style={{ color: '#6B1D3A' }} />
                <p className="text-lg font-black">تم استلام طلبك بنجاح</p>
                <p className="text-sm font-bold" style={{ color: '#6A535C' }}>
                  شكراً لطلبك من {storeName}
                </p>
                <p className="rounded-2xl bg-white/85 px-3 py-2 text-sm font-black">
                  رقم الطلب: <span dir="ltr">{doneId}</span>
                </p>
                {prepaid && (
                  <p className="rounded-2xl px-3 py-2 text-xs font-black leading-relaxed" style={{ backgroundColor: 'rgba(242,166,141,0.35)', color: '#6B1D3A' }}>
                    تم الدفع مسبقاً ({prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش'}) — أرسل صورة الإيصال على واتساب لتأكيد الشحن بأولوية
                  </p>
                )}
                <div className="rounded-2xl bg-white/85 p-3 text-right">
                  <p className="flex items-center gap-1 text-sm font-black" style={{ color: '#6B1D3A' }}>
                    <Sun className="h-4 w-4" /> روتين الصباح
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pr-5 text-xs font-bold leading-relaxed" style={{ color: '#6A535C' }}>
                    <li>غسول لطيف على بشرة مبللة، ثم اشطف</li>
                    <li>سيروم النضارة — 3–4 قطرات قبل واقي الشمس</li>
                    <li>واقي شمس SPF 50+ قبل الخروج بـ 15 دقيقة</li>
                  </ul>
                  <p className="mt-3 flex items-center gap-1 text-sm font-black" style={{ color: '#6B1D3A' }}>
                    <Moon className="h-4 w-4" /> روتين المساء
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pr-5 text-xs font-bold leading-relaxed" style={{ color: '#6A535C' }}>
                    <li>غسول لطيف لإزالة آثار اليوم</li>
                    <li>سيروم التغذية — 3–4 قطرات على بشرة نظيفة</li>
                    <li>الكريم الليلي — كمية صغيرة، وتجنب الشمس بدون واقي</li>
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
                  style={{ borderColor: 'rgba(107,29,58,0.3)', color: '#6B1D3A' }}
                >
                  العودة للمتجر
                </button>
              </div>
            ) : (
              /* ---------- checkout form ---------- */
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-[22px] font-black @[40rem]:text-[28px]">إتمام طلب الروتين</h2>
                  <button
                    type="button"
                    onClick={closeDrawer}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/85"
                    style={{ color: '#6B1D3A' }}
                    aria-label={st('إغلاق')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* routine summary */}
                <div className="mt-3 rounded-2xl bg-white/85 p-3">
                  <div className="flex items-center gap-2">
                    {includedSteps.map((s) => (
                      <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async"
                        key={s.product.id}
                        src={s.product.imageUrl}
                        alt={s.product.name}
                        className="h-12 w-12 rounded-xl object-cover"
                      />
                    ))}
                    {guaShaOn && guaSha && (
                      <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={guaSha.imageUrl} alt={guaSha.name} className="h-12 w-12 rounded-xl object-cover" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-black">
                        روتين {skinType.labelAr} — {goal.labelAr} ({includedCount} خطوات)
                      </p>
                      <p className="text-[11px] font-bold" style={{ color: '#6A535C' }}>
                        {timeOfDay === 'morning' ? 'روتين الصباح' : 'روتين المساء'}
                        {guaShaOn ? ' + أداة غوا شا' : ''}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ritual.percent > 0 && (
                      <span className="rounded-full px-2.5 py-1 text-[11px] font-black" style={{ backgroundColor: 'rgba(242,166,141,0.4)', color: '#6B1D3A' }}>
                        خصم الروتين {ritual.percent}% — وفّرت {formatPrice(ritual.save)}
                      </span>
                    )}
                    {freeShipping && (
                      <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-black" style={{ color: '#6B1D3A' }}>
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
                        ? { borderColor: '#6B1D3A', backgroundColor: 'rgba(255,255,255,0.9)' }
                        : { borderColor: 'rgba(107,29,58,0.15)', backgroundColor: 'rgba(255,255,255,0.55)' }
                    }
                    aria-pressed={payment === 'cod'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">الدفع عند الاستلام</span>
                      <span className="text-sm font-black" style={{ color: '#6B1D3A' }}>
                        {formatPrice(payableTotal)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-bold" style={{ color: '#6A535C' }}>
                      ادفع عند وصول طلبك — بدون أي تحويل مسبق
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayment('prepaid')}
                    className="w-full rounded-2xl border-2 p-3 text-right transition-all"
                    style={
                      payment === 'prepaid'
                        ? { borderColor: '#6B1D3A', backgroundColor: 'rgba(255,255,255,0.9)' }
                        : { borderColor: 'rgba(107,29,58,0.15)', backgroundColor: 'rgba(255,255,255,0.55)' }
                    }
                    aria-pressed={payment === 'prepaid'}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-sm font-black">إنستا باي / فودافون كاش — خصم 5%</span>
                      <span className="text-sm font-black" style={{ color: '#6B1D3A' }}>
                        <CountUp value={prepaidPrice(ritual.total + guaShaPrice, NADA_CONFIG.prepaidDiscountPct) + shipping} format={formatPrice} />
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-black" style={{ color: '#6B1D3A' }}>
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
                                ? { backgroundColor: '#6B1D3A', color: onAccText }
                                : { backgroundColor: 'rgba(107,29,58,0.08)', color: '#241219' }
                            }
                            aria-pressed={prepaidMethod === m.id}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5" style={{ borderColor: 'rgba(107,29,58,0.2)' }}>
                        <span className="text-sm font-black tracking-wide" dir="ltr">{prepaidNumber}</span>
                        <button
                          type="button"
                          onClick={() => copyNumber(prepaidNumber)}
                          className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black text-white transition-transform active:scale-95"
                          style={{ backgroundColor: '#6B1D3A', color: onAccText }}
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
                      <p className="mt-1.5 text-[11px] font-bold" style={{ color: '#6A535C' }}>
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
                    <span style={{ color: '#6A535C' }}>
                      الإجمالي {shipping === 0 ? '— شحن مجاني' : `+ شحن ${formatPrice(shipping)}`}:
                    </span>
                    <span className="text-base font-black" style={{ color: '#6B1D3A' }}>
                      <CountUp value={payableTotal} format={formatPrice} />
                    </span>
                  </div>
                  {error && <p className="text-xs font-black text-red-600">{error}</p>}
                  <button
                    type="submit"
                    disabled={submitting || includedCount === 0 || !codTurnstileReady}
                    className="w-full rounded-full min-h-[46px] @[40rem]:min-h-[52px] py-3 text-[15px] font-black text-white shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                    style={{ backgroundColor: accent, color: onAccText }}
                  >
                    {submitting
                      ? 'جاري إرسال الطلب...'
                      : `تأكيد الطلب الآن — ${formatPrice(payableTotal)} ج.م ←`}
                  </button>
                  <p className="flex items-center justify-center gap-1 text-center text-[11px] font-bold" style={{ color: '#6A535C' }}>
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
