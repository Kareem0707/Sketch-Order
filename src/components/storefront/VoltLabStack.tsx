// VoltLabStack — فُولت // VOLT LAB (sports supplements, Performance HUD
// & Daily Dosing Stack Timeline).
//
// Goal pills switch the whole lab: telemetry bars, the 3-stage dosing
// timeline and the stack math all recalculate live. Toggling a stage
// dims its card and recomputes the totals (3 stages = fixed 25% stack
// price from VOLTLAB_CONFIG, 2 stages = 10% off their sum, 1 stage =
// its own price, 0 = CTA disabled).
//
// PAYMENT RECORDING NOTE: the tenant order flow always records
// paymentMethod 'cash_on_delivery' (handleCodSubmit in
// TenantLiveStore.tsx). A prepaid choice (InstaPay / Vodafone Cash,
// −5% via prepaidPrice()) is recorded in `notes` via discountNote,
// and the receipt comes via WhatsApp after confirmation. Numbers
// via useStoreContactNumbers() — merchant own live, synthetic demo (M2). Images come only from props.products (no external
// URLs, no women's photos — supplement tubs / gear only).

import React, { useMemo, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  Check,
  Copy,
  FlaskConical,
  Gift,
  MessageCircle,
  ShieldCheck,
  ShoppingBag,
  Timer,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import {
  VOLTLAB_CONFIG,
  prepaidPrice,
  type BundleResult,
} from '../templateFeatures';
import { CountUp } from './CountUp';
import type {
  CodFields,
  CodLineInput,
  CodOrder,
  CodSubmitResult,
} from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y } from './checkoutFieldA11y';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface VoltLabStackProps {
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

// Governorates copied verbatim from CodQuickOrder (not exported there).
const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];


// VOLT (the world accent) is bound per-render from the accent prop
// inside the component, so a merchant accent change recolours the
// whole stack; the template default is #B4FF00.
const AMBER = '#F59E0B';
const CARBON = '#111317';
const SURFACE = '#171A21';
const SILVER = '#9CA3AF';

/** Mono spec tag per product id (from the spec sheet). */
const SPEC_TAGS: Record<string, string> = {
  'voltlab-1': '30 سكوب • 200mg كافيين',
  'voltlab-2': '28g بروتين صافي • 0g سكر',
  'voltlab-3': '5g مونوهيدرات • 60 حصة',
  'voltlab-4': '3000mg L-Carnitine • حرق دهون',
  'voltlab-5': '30g بروتين • 0g كارب • 0g سكر',
  'voltlab-6': 'أوميجا 3 • CLA • صحة وحرق',
  'voltlab-7': 'حبل قفز + أستك مقاومة',
  'voltlab-8': 'دامبل 24kg قابل للتعديل',
  'voltlab-9': 'فوم رولر + مساج جان',
};

/** Fallback Arabic titles (props.products carry the real names). */
const FALLBACK_NAMES: Record<string, string> = {
  'voltlab-1': 'بري-وورك أوت إيجنايت',
  'voltlab-2': 'واي بروتين أيزوليت — شوكولاتة',
  'voltlab-3': 'كرياتين مونوهيدرات نقي',
  'voltlab-4': 'إل-كارنيتين سائل 3000mg',
  'voltlab-5': 'أيزو-زيرو 30g بروتين 0 كارب',
  'voltlab-6': 'أوميجا-3 + CLA',
  'voltlab-7': 'حبل قفز سريع + أستك مقاومة',
  'voltlab-8': 'دامبل قابل للتعديل 24kg',
  'voltlab-9': 'فوم رولر ومساج جان',
};

const pad2 = (n: number) => String(n).padStart(2, '0');

export const VoltLabStack: React.FC<VoltLabStackProps> = ({
  accent,
  products,
  formatPrice,
  layout,
  onCodSubmit,
  storeName,
  onBackToHome,
}) => {
  const { st } = useStoreLanguage();
  const { instapayNumber: INSTAPAY_NUMBER, vodafoneCashNumber: VODAFONE_CASH_NUMBER, whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const isMobile = layout === 'mobile';
  const VOLT = accent;
  const goals = VOLTLAB_CONFIG.goals;

  // --- State (all hooks at the top) ---
  const [goalId, setGoalId] = useState(goals[0]?.id ?? 'bulking');
  const [includedIds, setIncludedIds] = useState<string[]>(
    () => goals[0]?.stages.map((s) => s.productId) ?? [],
  );
  const [duration, setDuration] = useState<'1m' | '2m'>('1m');
  const [payment, setPayment] = useState<'cod' | 'prepaid'>('cod');
  const [prepaidMethod, setPrepaidMethod] = useState<'instapay' | 'vodafone'>(
    'instapay',
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(GOVERNORATES[0]);
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [doneId, setDoneId] = useState<string | null>(null);

  // --- Derived: goal + products ---
  const goal = useMemo(
    () => goals.find((g) => g.id === goalId) ?? goals[0],
    [goals, goalId],
  );

  const byId = useMemo(() => {
    const map = new Map<string, CustomProduct>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const findProduct = (id: string): CustomProduct =>
    byId.get(id) ?? products[0];

  // --- Live stack math ---
  const includedStages = useMemo(
    () => goal.stages.filter((s) => includedIds.includes(s.productId)),
    [goal, includedIds],
  );
  const includedCount = includedStages.length;

  const includedProducts = useMemo(
    () => includedStages.map((s) => findProduct(s.productId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [includedStages, byId, products],
  );

  const sumList = useMemo(
    () => includedProducts.reduce((s, p) => s + (p?.price ?? 0), 0),
    [includedProducts],
  );

  /** Fixed 25% stack price from config when all 3 are in; 10% off the
   *  sum for 2; single price for 1; 0 for none. */
  const liveTotal = useMemo(() => {
    if (includedCount === 3) return goal.stackPrice;
    if (includedCount === 2) return Math.round(sumList * 0.9);
    if (includedCount === 1) return sumList;
    return 0;
  }, [includedCount, goal.stackPrice, sumList]);

  const liveSave = useMemo(() => {
    if (includedCount === 3) return goal.stackSave;
    if (includedCount === 2) return sumList - liveTotal;
    return 0;
  }, [includedCount, goal.stackSave, sumList, liveTotal]);

  const livePct = includedCount === 3 ? 25 : includedCount === 2 ? 10 : 0;
  const shakerUnlocked = includedCount === 3;

  /** 1-month price = config stack price when all 3 are in, else the
   *  live total (== stackPrice at 3, so this is just the live total). */
  const oneMonthPrice = includedCount === 3 ? goal.stackPrice : liveTotal;
  const durationPrice =
    duration === '2m' ? goal.twoMonthPrice : oneMonthPrice;
  const finalTotal =
    payment === 'prepaid'
      ? prepaidPrice(durationPrice, VOLTLAB_CONFIG.prepaidDiscountPct)
      : durationPrice;
  const prepaidSave = durationPrice - finalTotal;
  const listSumShown = includedCount === 3 ? goal.stackListTotal : sumList;

  // --- Handlers ---
  const switchGoal = (id: string) => {
    if (id === goalId) return;
    const next = goals.find((g) => g.id === id);
    if (!next) return;
    setGoalId(id);
    setIncludedIds(next.stages.map((s) => s.productId));
    setDuration('1m');
  };

  const toggleStage = (productId: string) => {
    setIncludedIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId],
    );
  };

  const openCheckout = () => {
    if (includedCount === 0) return;
    setFormError(null);
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setDoneId(null);
  };

  const copyNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
    } catch {
      /* clipboard unavailable — number is still shown in full */
    }
    setCopied(num);
    window.setTimeout(() => {
      setCopied((cur) => (cur === num ? null : cur));
    }, 1600);
  };

  const discountNote = useMemo(() => {
    const parts: string[] = [];
    if (includedCount === 3) {
      parts.push(
        `خصم الستاك 25% (−${goal.stackSave} ج.م) + شيكر هدية`,
      );
    } else if (includedCount === 2) {
      parts.push(`خصم الستاك 10% (−${liveSave} ج.م)`);
    } else if (includedCount === 1) {
      parts.push('ستاك بقطعة واحدة — بدون خصم');
    }
    if (duration === '2m') {
      parts.push('ستاك شهرين: الكمية ×2 + حقيبة جيم');
    }
    if (payment === 'prepaid') {
      parts.push(
        `دفع مسبق ${
          prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش'
        } −5% (وفّر ${prepaidSave} ج.م) — الإيصال يُرسل واتساب بعد الطلب`,
      );
    }
    return parts.join(' • ');
  }, [includedCount, goal.stackSave, liveSave, duration, payment, prepaidMethod, prepaidSave]);

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || includedCount === 0) return;
    const digits = phone.replace(/\D/g, '');
    if (!checkoutA11y.validate({ name, phone, address })) return;
    if (!name.trim() || !address.trim() || digits.length < 10) {
      setFormError('أكمل الاسم ورقم موبايل صحيح (10 أرقام على الأقل) والعنوان');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const lines: CodLineInput[] = includedStages.map((s) => {
        const p = findProduct(s.productId);
        return { product: p, size: '', color: '', qty: 1, unitPrice: p.price };
      });
      const res = await onCodSubmit(
        { name: name.trim(), phone: phone.trim(), governorate, address: address.trim() },
        { lines, total: finalTotal, discountNote },
      );
      if (res.ok && res.orderId) {
        setDoneId(res.orderId);
      } else {
        setFormError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
      }
    } catch {
      setFormError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '11px 12px',
    borderRadius: 12,
    border: '1px solid rgba(255,255,255,0.18)',
    background: 'rgba(255,255,255,0.06)',
    color: '#fff',
    fontWeight: 700,
    fontSize: 13,
    outline: 'none',
    boxSizing: 'border-box',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 12,
    fontWeight: 800,
    color: SILVER,
    marginBottom: 6,
  };

  return (
    <div
      dir="rtl"
      className="voltlab-root"
      style={{
        width: '100%',
        minHeight: '100dvh',
        padding: isMobile ? '12px' : '18px 28px',
        paddingBottom: isMobile ? 110 : 120,
        background: CARBON,
        color: '#FFFFFF',
        overflowX: 'clip',
        boxSizing: 'border-box',
        fontFamily: "var(--store-font-family, 'Cairo', system-ui, sans-serif)",
      }}
    >
      <style>{`
        .voltlab-root { background-image: linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px); background-size: 44px 44px; }
        .voltlab-glass { background: rgba(23,26,33,0.72); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 18px 40px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.08); }
        .voltlab-card { transition: opacity .3s ease, transform .3s ease, border-color .3s ease, box-shadow .3s ease; }
        .voltlab-card:hover { transform: translateY(-2px); }
        .voltlab-bar { transition: transform .42s cubic-bezier(.22,1,.36,1); transform-origin: right; }
        .voltlab-fade { opacity: 0; transform: translateY(4px); transition: opacity .3s ease, transform .3s ease; }
        .voltlab-fade.on { opacity: 1; transform: translateY(0); }
        @keyframes voltlab-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        .voltlab-stage { animation: voltlab-rise .45s cubic-bezier(.22,1,.36,1) both; }
        .voltlab-pill { transition: background .25s ease, color .25s ease, border-color .25s ease, transform .15s ease; }
        .voltlab-pill:active { transform: scale(.97); }
        .voltlab-btn { transition: transform .15s ease, box-shadow .25s ease, opacity .2s ease; }
        .voltlab-btn:active { transform: scale(.97); }
        .voltlab-btn:disabled { opacity: .45; cursor: not-allowed; }
        .voltlab-drawer { animation: voltlab-drawer-in .35s cubic-bezier(.22,1,.36,1) both; }
        @keyframes voltlab-drawer-in { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes voltlab-pulse-dot { 0%,100% { box-shadow: 0 0 0 0 rgba(180,255,0,.5); } 50% { box-shadow: 0 0 0 6px rgba(180,255,0,0); } }
        .voltlab-dot { animation: voltlab-pulse-dot 2s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .voltlab-stage, .voltlab-drawer { animation: none; }
          .voltlab-bar, .voltlab-card, .voltlab-pill, .voltlab-btn, .voltlab-fade { transition: none; }
          .voltlab-dot { animation: none; }
        }
      `}</style>

      {/* ============ HUD HEADER ============ */}
      <header
        className="voltlab-glass"
        style={{
          position: 'sticky',
          top: 10,
          zIndex: 30,
          borderRadius: 20,
          padding: isMobile ? '10px 12px' : '12px 18px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <MerchantLogoMark size={34} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }} data-paradigm-wordmark>
          <span
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: VOLT,
              color: CARBON,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <FlaskConical size={22} strokeWidth={2.4} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontWeight: 900,
                fontSize: isMobile ? 16 : 19,
                lineHeight: 1.2,
                whiteSpace: 'nowrap',
              }}
            >
              فُولت // VOLT LAB
              <span
                className="voltlab-dot"
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 3,
                  background: VOLT,
                  display: 'inline-block',
                  flexShrink: 0,
                }}
              />
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: SILVER }}>
              مختبر الأداء والمكملات • {storeName}
            </div>
          </div>
        </div>

        <nav
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            marginInline: 'auto',
            justifyContent: 'center',
          }}
          aria-label="أهداف الستاك"
        >
          {goals.map((g) => {
            const active = g.id === goalId;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => switchGoal(g.id)}
                className="voltlab-pill"
                style={{
                  border: `1px solid ${active ? VOLT : 'rgba(255,255,255,0.16)'}`,
                  background: active ? VOLT : 'rgba(255,255,255,0.05)',
                  color: active ? CARBON : '#fff',
                  fontWeight: 900,
                  fontSize: isMobile ? 12 : 13,
                  padding: '8px 14px',
                  borderRadius: 999,
                  cursor: 'pointer',
                }}
              >
                {g.labelAr}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={openCheckout}
          disabled={includedCount === 0}
          className="voltlab-btn"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            border: '1px solid rgba(180,255,0,0.45)',
            background: 'rgba(180,255,0,0.12)',
            color: '#fff',
            fontWeight: 900,
            fontSize: 13,
            padding: '9px 14px',
            borderRadius: 999,
            cursor: includedCount === 0 ? 'not-allowed' : 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          <ShoppingBag size={15} />
          ستاك اليوم [{pad2(includedCount)}]
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: VOLT,
              display: 'inline-block',
            }}
          />
        </button>
      </header>

      {/* ============ LIVE MACRO TELEMETRY ============ */}
      <section
        className="voltlab-glass"
        style={{ borderRadius: 20, padding: isMobile ? 14 : 18, marginTop: 16 }}
        aria-label="قياسات الأداء المباشرة"
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12,
            fontWeight: 900,
            color: SILVER,
            marginBottom: 12,
          }}
        >
          <Zap size={14} style={{ color: VOLT }} />
          قياسات مباشرة — {goal.labelAr}
          <span
            style={{
              marginInlineStart: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              color: VOLT,
              fontSize: 11,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: VOLT,
                display: 'inline-block',
              }}
            />
            LIVE
          </span>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: isMobile ? 10 : 16,
          }}
        >
          {goal.telemetryBars.map((bar) => {
            const effPct =
              includedCount === 0
                ? 0
                : Math.round((bar.pct * includedCount) / 3);
            return (
              <div key={bar.label} style={{ minWidth: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      fontWeight: 900,
                      fontSize: isMobile ? 13 : 16,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {bar.valueText}
                  </span>
                  <span style={{ fontWeight: 900, fontSize: 12, color: VOLT }}>
                    {effPct}%
                  </span>
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, color: SILVER, marginTop: 2 }}>
                  {bar.label}
                </div>
                <div
                  style={{
                    height: 8,
                    borderRadius: 99,
                    background: 'rgba(255,255,255,0.09)',
                    marginTop: 8,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    className="voltlab-bar"
                    style={{
                      height: '100%',
                      width: '100%',
                      background: `linear-gradient(90deg, ${VOLT}, color-mix(in srgb, ${VOLT} 70%, black))`,
                      transform: `scaleX(${effPct / 100})`,
                      borderRadius: 99,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ============ DAILY DOSING TIMELINE ============ */}
      <section style={{ marginTop: 22 }}>
        <h2
          style={{
            fontSize: isMobile ? 17 : 21,
            fontWeight: 900,
            margin: '0 0 4px',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Timer size={19} style={{ color: VOLT, flexShrink: 0 }} />
          {goal.timelineTitleAr}
        </h2>
        <p style={{ margin: '0 0 16px', fontSize: 12, fontWeight: 700, color: SILVER }}>
          3 مراحل في يومك — فعّل أو ألغِ أي مرحلة والستاك والسعر يتحدثان فوراً
        </p>

        <div
          key={goalId}
          style={
            isMobile
              ? { position: 'relative', paddingInlineStart: 22 }
              : {
                  position: 'relative',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 14,
                }
          }
        >
          {/* glowing volt track */}
          {isMobile ? (
            <span
              aria-hidden
              style={{
                position: 'absolute',
                insetInlineStart: 7,
                top: 12,
                bottom: 12,
                width: 2,
                background: `linear-gradient(${VOLT}, rgba(180,255,0,0.15))`,
                borderRadius: 2,
                boxShadow: `0 0 12px rgba(180,255,0,0.55)`,
              }}
            />
          ) : (
            <span
              aria-hidden
              style={{
                position: 'absolute',
                top: 13,
                right: '16%',
                left: '16%',
                height: 2,
                background: `linear-gradient(90deg, rgba(180,255,0,0.15), ${VOLT}, rgba(180,255,0,0.15))`,
                borderRadius: 2,
                boxShadow: '0 0 12px rgba(180,255,0,0.55)',
                zIndex: 0,
              }}
            />
          )}

          {goal.stages.map((stage, i) => {
            const p = findProduct(stage.productId);
            const on = includedIds.includes(stage.productId);
            const node = (
              <span
                aria-hidden
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: '50%',
                  background: on ? VOLT : SURFACE,
                  color: on ? CARBON : SILVER,
                  border: `2px solid ${on ? VOLT : 'rgba(255,255,255,0.25)'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                  fontWeight: 900,
                  flexShrink: 0,
                  boxShadow: on ? `0 0 14px rgba(180,255,0,0.6)` : 'none',
                  zIndex: 1,
                }}
              >
                {pad2(i + 1)}
              </span>
            );
            return (
              <article
                key={stage.productId}
                className="voltlab-glass voltlab-card voltlab-stage"
                style={{
                  position: 'relative',
                  zIndex: 1,
                  borderRadius: 20,
                  padding: 14,
                  marginBottom: isMobile ? 12 : 0,
                  opacity: on ? 1 : 0.55,
                  border: stage.isHeroFocal
                    ? `2px solid ${VOLT}`
                    : '1px solid rgba(255,255,255,0.12)',
                  boxShadow: stage.isHeroFocal
                    ? `0 0 0 3px rgba(180,255,0,0.12), 0 0 34px rgba(180,255,0,0.28), 0 18px 40px rgba(0,0,0,0.45)`
                    : undefined,
                  animationDelay: `${i * 65}ms`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 10,
                  }}
                >
                  {node}
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 900,
                      color: VOLT,
                      letterSpacing: 0.2,
                    }}
                  >
                    {stage.timingCode}
                  </span>
                  {stage.isHeroFocal && (
                    <span
                      style={{
                        marginInlineStart: 'auto',
                        fontSize: 10,
                        fontWeight: 900,
                        background: VOLT,
                        color: CARBON,
                        borderRadius: 999,
                        padding: '3px 8px',
                      }}
                    >
                      قلب الستاك
                    </span>
                  )}
                </div>

                {p?.imageUrl && (
                  <SmartStoreImage decoding="async"
                    src={p.imageUrl}
                    alt={p.name}
                    loading="lazy"
                    style={{
                      width: '100%',
                      height: isMobile ? 150 : 170,
                      objectFit: 'cover',
                      borderRadius: 14,
                      display: 'block',
                      background: SURFACE,
                    }}
                  />
                )}

                <div
                  style={{
                    display: 'inline-block',
                    marginTop: 10,
                    fontFamily: 'ui-monospace, monospace',
                    fontSize: 11,
                    fontWeight: 700,
                    color: SILVER,
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 8,
                    padding: '4px 8px',
                    direction: 'ltr',
                  }}
                >
                  {SPEC_TAGS[stage.productId] ?? ''}
                </div>

                <h3 style={{ margin: '8px 0 4px', fontSize: 15, fontWeight: 900, lineHeight: 1.35 }}>
                  {p?.name ?? FALLBACK_NAMES[stage.productId] ?? stage.productId}
                </h3>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginTop: 10,
                  }}
                >
                  <span style={{ fontWeight: 900, fontSize: 16 }}>
                    <CountUp value={p?.price ?? 0} format={formatPrice} />
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleStage(stage.productId)}
                    className="voltlab-pill"
                    aria-pressed={on}
                    style={{
                      border: `1px solid ${on ? VOLT : 'rgba(255,255,255,0.2)'}`,
                      background: on ? VOLT : 'transparent',
                      color: on ? CARBON : '#fff',
                      fontWeight: 900,
                      fontSize: 12,
                      padding: '7px 12px',
                      borderRadius: 999,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {on ? '✓ في الستاك' : '+ أضف للستاك'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* ============ STACK DOCK ============ */}
      <div
        className="voltlab-glass"
        style={{
          position: 'sticky',
          bottom: 12,
          zIndex: 25,
          marginTop: 22,
          borderRadius: isMobile ? 18 : 999,
          padding: isMobile ? '12px 14px' : '10px 12px 10px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ minWidth: 0, flex: '1 1 160px' }}>
          <div style={{ fontWeight: 900, fontSize: isMobile ? 14 : 15 }}>
            ستاك {goal.labelAr.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim()} الكامل
            ({includedCount} مكملات)
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              marginTop: 4,
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            <span
              style={{
                background: livePct > 0 ? VOLT : 'rgba(255,255,255,0.1)',
                color: livePct > 0 ? CARBON : SILVER,
                borderRadius: 999,
                padding: '3px 10px',
                fontSize: 11,
                fontWeight: 900,
              }}
            >
              خصم الستاك {livePct}% • وفّرت {formatPrice(liveSave)}
              {shakerUnlocked ? ` + ${VOLTLAB_CONFIG.freeGiftLabel}` : ''}
            </span>
            <span style={{ color: VOLT, display: 'flex', alignItems: 'center', gap: 4 }}>
              <Check size={13} strokeWidth={3} /> شحن مجاني
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          {liveSave > 0 && (
            <s style={{ color: SILVER, fontWeight: 700, fontSize: 13 }}>
              {formatPrice(listSumShown)}
            </s>
          )}
          <span style={{ fontWeight: 900, fontSize: isMobile ? 19 : 22 }}>
            <CountUp value={liveTotal} format={formatPrice} />
          </span>
        </div>

        <button
          type="button"
          onClick={openCheckout}
          disabled={includedCount === 0}
          className="voltlab-btn"
          style={{
            background: VOLT,
            color: CARBON,
            border: 'none',
            borderRadius: 999,
            padding: isMobile ? '12px 16px' : '12px 20px',
            fontWeight: 900,
            fontSize: isMobile ? 13 : 14,
            cursor: includedCount === 0 ? 'not-allowed' : 'pointer',
            boxShadow: '0 8px 24px rgba(180,255,0,0.35)',
            whiteSpace: 'nowrap',
          }}
        >
          اطلب الستاك كامل — {formatPrice(liveTotal)} (أو{' '}
          {formatPrice(prepaidPrice(liveTotal, VOLTLAB_CONFIG.prepaidDiscountPct))} إنستا باي) ←
        </button>
      </div>

      {/* ============ CHECKOUT DRAWER ============ */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="إتمام الستاك"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(0,0,0,0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            justifyContent: isMobile ? 'stretch' : 'flex-start',
            alignItems: isMobile ? 'flex-end' : 'stretch',
          }}
          onClick={closeDrawer}
        >
          <div
            className="voltlab-drawer"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: SURFACE,
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.14)',
              boxShadow: '0 24px 60px rgba(0,0,0,0.6)',
              width: isMobile ? '100%' : 'min(46%, 640px)',
              height: isMobile ? '84dvh' : '100%',
              maxHeight: isMobile ? '84dvh' : 'none',
              borderRadius: isMobile ? '22px 22px 0 0' : 0,
              padding: isMobile ? 16 : 22,
              overflowY: 'auto',
              boxSizing: 'border-box',
            }}
          >
            {doneId ? (
              /* ---- Lab-Verified Athlete Stack Ticket ---- */
              <div style={{ textAlign: 'center', paddingTop: 12 }}>
                <span
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: '50%',
                    background: VOLT,
                    color: CARBON,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 0 34px rgba(180,255,0,0.5)',
                  }}
                >
                  <Check size={32} strokeWidth={3} />
                </span>
                <h3 style={{ margin: '14px 0 4px', fontSize: 20, fontWeight: 900 }}>
                  Lab-Verified Athlete Stack Ticket
                </h3>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: SILVER }}>
                  تم استلام ستاكك بنجاح — رقم الطلب: <b style={{ color: VOLT }}>{doneId}</b>
                </p>

                <div
                  className="voltlab-glass"
                  style={{
                    borderRadius: 16,
                    padding: 14,
                    marginTop: 18,
                    textAlign: 'right',
                  }}
                >
                  <div style={{ fontWeight: 900, fontSize: 14, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Timer size={15} style={{ color: VOLT }} />
                    تذكير بجدول الجرعات اليومي
                  </div>
                  {goal.stages
                    .filter((s) => includedIds.includes(s.productId))
                    .map((s) => {
                      const p = findProduct(s.productId);
                      return (
                        <div
                          key={s.productId}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 8,
                            fontSize: 12,
                            fontWeight: 700,
                            padding: '6px 0',
                            borderTop: '1px solid rgba(255,255,255,0.08)',
                          }}
                        >
                          <span>{s.timingCode}</span>
                          <span style={{ color: VOLT }}>{p?.name}</span>
                        </div>
                      );
                    })}
                  <p style={{ margin: '8px 0 0', fontSize: 11, fontWeight: 700, color: SILVER }}>
                    التزم بالتوقيتات أعلاه — الجرعة في وقتها = النتيجة الكاملة.
                  </p>
                </div>

                <a
                  href={whatsappHref(`مرحباً، أنا صاحب الطلب ${doneId} — ستاك ${goal.labelAr} من ${storeName}. أريد متابعة مع الكوتش.`)}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    marginTop: 16,
                    background: '#25D366',
                    color: '#fff',
                    borderRadius: 999,
                    padding: '13px 18px',
                    fontWeight: 900,
                    fontSize: 14,
                    textDecoration: 'none',
                  }}
                >
                  <MessageCircle size={17} />
                  متابعة مع الكوتش على واتساب
                </a>
                <button
                  type="button"
                  onClick={onBackToHome ?? closeDrawer}
                  className="voltlab-btn"
                  style={{
                    marginTop: 10,
                    background: 'transparent',
                    border: '1px solid rgba(255,255,255,0.25)',
                    color: '#fff',
                    borderRadius: 999,
                    padding: '11px 22px',
                    fontWeight: 900,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  عودة للمتجر
                </button>
              </div>
            ) : (
              /* ---- Checkout form ---- */
              <form noValidate onSubmit={submitOrder}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: isMobile ? 17 : 19, fontWeight: 900 }}>
                      إتمام ستاك {goal.labelAr.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim()} الكامل
                      ({includedCount} مكملات)
                    </h3>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        marginTop: 8,
                        background: 'rgba(180,255,0,0.14)',
                        border: '1px solid rgba(180,255,0,0.4)',
                        color: VOLT,
                        borderRadius: 999,
                        padding: '4px 10px',
                        fontSize: 11,
                        fontWeight: 900,
                      }}
                    >
                      <Gift size={12} />
                      وفّرت {formatPrice(liveSave)}
                      {shakerUnlocked ? ` + ${VOLTLAB_CONFIG.freeGiftLabel}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={closeDrawer}
                    aria-label={st('إغلاق')}
                    style={{
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      borderRadius: '50%',
                      width: 34,
                      height: 34,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>

                {/* Duration selector */}
                <div style={{ display: 'grid', gap: 8, marginTop: 16 }}>
                  <button
                    type="button"
                    onClick={() => setDuration('1m')}
                    className="voltlab-pill"
                    style={{
                      textAlign: 'right',
                      border: `2px solid ${duration === '1m' ? VOLT : 'rgba(255,255,255,0.15)'}`,
                      background: duration === '1m' ? 'rgba(180,255,0,0.08)' : 'rgba(255,255,255,0.04)',
                      borderRadius: 14,
                      padding: '12px 14px',
                      color: '#fff',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontWeight: 900, fontSize: 13 }}>
                      <span>شهر واحد — ستاك {goal.labelAr.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim()} ({includedCount} عبوات{shakerUnlocked ? ' + شيكر هدية' : ''})</span>
                      <span style={{ color: VOLT, whiteSpace: 'nowrap' }}>
                        <CountUp value={oneMonthPrice} format={formatPrice} />
                      </span>
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: SILVER }}>✓ شحن مجاني</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuration('2m')}
                    className="voltlab-pill"
                    style={{
                      textAlign: 'right',
                      border: `2px solid ${duration === '2m' ? VOLT : 'rgba(255,255,255,0.15)'}`,
                      background: duration === '2m' ? 'rgba(180,255,0,0.08)' : 'rgba(255,255,255,0.04)',
                      borderRadius: 14,
                      padding: '12px 14px',
                      color: '#fff',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontWeight: 900, fontSize: 13 }}>
                      <span>شهرين — (6 عبوات + شيكر + حقيبة جيم)</span>
                      <span style={{ color: VOLT, whiteSpace: 'nowrap' }}>
                        <CountUp value={goal.twoMonthPrice} format={formatPrice} />
                      </span>
                    </span>
                    <span
                      style={{
                        display: 'inline-block',
                        marginTop: 4,
                        background: AMBER,
                        color: CARBON,
                        borderRadius: 999,
                        padding: '2px 9px',
                        fontSize: 11,
                        fontWeight: 900,
                      }}
                    >
                      الأكثر توفيراً • وفّر {formatPrice(goal.twoMonthSave)}
                    </span>
                  </button>
                </div>

                {/* Payment switcher */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 14 }}>
                  <button
                    type="button"
                    onClick={() => setPayment('cod')}
                    className="voltlab-pill"
                    style={{
                      border: `2px solid ${payment === 'cod' ? VOLT : 'rgba(255,255,255,0.15)'}`,
                      background: payment === 'cod' ? 'rgba(180,255,0,0.08)' : 'rgba(255,255,255,0.04)',
                      borderRadius: 14,
                      padding: '11px 10px',
                      color: '#fff',
                      cursor: 'pointer',
                      fontWeight: 900,
                      fontSize: 13,
                    }}
                  >
                    الدفع عند الاستلام
                    <span style={{ display: 'block', marginTop: 3, fontSize: 12, color: VOLT }}>
                      {formatPrice(durationPrice)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayment('prepaid')}
                    className="voltlab-pill"
                    style={{
                      border: `2px solid ${payment === 'prepaid' ? VOLT : 'rgba(255,255,255,0.15)'}`,
                      background: payment === 'prepaid' ? 'rgba(180,255,0,0.08)' : 'rgba(255,255,255,0.04)',
                      borderRadius: 14,
                      padding: '11px 10px',
                      color: '#fff',
                      cursor: 'pointer',
                      fontWeight: 900,
                      fontSize: 13,
                    }}
                  >
                    إنستا باي / فودافون كاش
                    <span style={{ display: 'block', marginTop: 3, fontSize: 12, color: VOLT }}>
                      {formatPrice(prepaidPrice(durationPrice, VOLTLAB_CONFIG.prepaidDiscountPct))}
                    </span>
                    <span style={{ display: 'block', marginTop: 2, fontSize: 11, color: AMBER }}>
                      خصم فوري 5% 🔥
                    </span>
                  </button>
                </div>

                {payment === 'prepaid' && (
                  <div
                    style={{
                      marginTop: 10,
                      border: '1px solid rgba(180,255,0,0.35)',
                      background: 'rgba(180,255,0,0.06)',
                      borderRadius: 14,
                      padding: 12,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 900, color: VOLT, marginBottom: 8 }}>
                      وفر {formatPrice(prepaidSave)} إضافية + أولوية شحن
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      {(
                        [
                          { key: 'instapay', label: 'إنستا باي', num: INSTAPAY_NUMBER },
                          { key: 'vodafone', label: 'فودافون كاش', num: VODAFONE_CASH_NUMBER },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => setPrepaidMethod(m.key)}
                          className="voltlab-pill"
                          style={{
                            border: `1px solid ${prepaidMethod === m.key ? VOLT : 'rgba(255,255,255,0.18)'}`,
                            background: prepaidMethod === m.key ? 'rgba(180,255,0,0.12)' : 'rgba(255,255,255,0.04)',
                            borderRadius: 12,
                            padding: '9px 10px',
                            color: '#fff',
                            cursor: 'pointer',
                            fontWeight: 800,
                            fontSize: 12,
                            textAlign: 'right',
                          }}
                        >
                          {m.label}
                          <span style={{ display: 'block', direction: 'ltr', textAlign: 'left', fontWeight: 900, marginTop: 2 }}>
                            {m.num}
                          </span>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyNumber(
                          prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER,
                        )
                      }
                      className="voltlab-btn"
                      style={{
                        marginTop: 9,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        background: 'rgba(255,255,255,0.08)',
                        border: '1px solid rgba(255,255,255,0.18)',
                        color: '#fff',
                        borderRadius: 999,
                        padding: '7px 13px',
                        fontWeight: 900,
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      <Copy size={13} />
                      {copied ===
                      (prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER)
                        ? '✓ تم النسخ'
                        : 'نسخ الرقم'}
                    </button>
                    <p style={{ margin: '8px 0 0', fontSize: 11, fontWeight: 700, color: SILVER }}>
                      أو أرسل الإيصال واتساب بعد الطلب
                    </p>
                  </div>
                )}

                {/* Form 2×2 */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 10,
                    marginTop: 14,
                  }}
                >
                  <label {...checkoutA11y.labelProps('name')}>
                    <span style={labelStyle}>الاسم بالكامل</span>
                    <input
                      type="text"
                      value={name} {...checkoutA11y.fieldProps('name')}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="ادخل اسمك بالكامل"
                      style={inputStyle}
                    />
                    {checkoutA11y.errorEl('name')}
                  </label>
                  <label {...checkoutA11y.labelProps('phone')}>
                    <span style={labelStyle}>رقم الموبايل (واتساب)</span>
                    <input
                      type="tel"
                      dir="ltr"
                      value={phone} {...checkoutA11y.fieldProps('phone')}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01xxxxxxxxx"
                      style={{ ...inputStyle, textAlign: 'left' }}
                    />
                    {checkoutA11y.errorEl('phone')}
                  </label>
                  <label {...checkoutA11y.labelProps('governorate')}>
                    <span style={labelStyle}>المحافظة</span>
                    <SketchSelect id={checkoutA11y.fieldId('governorate')} dataAttributes={{ 'data-checkout-field': 'governorate' }}
                      value={governorate}
                      onChange={(v) => setGovernorate(v)}
                      options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
                      theme="dark"
                      aria-label="المحافظة"
                      menuFontFamily="var(--store-font-family, inherit)"
                      accentColor={accent}
                      triggerStyle={{ ...inputStyle, background: SURFACE }}
                    />
                  </label>
                  <label {...checkoutA11y.labelProps('address')}>
                    <span style={labelStyle}>العنوان بالتفصيل</span>
                    <input
                      type="text"
                      value={address} {...checkoutA11y.fieldProps('address')}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="اسم الشارع، رقم المبنى، الشقة"
                      style={inputStyle}
                    />
                    {checkoutA11y.errorEl('address')}
                  </label>
                </div>

                {formError && (
                  <p style={{ margin: '10px 0 0', fontSize: 12, fontWeight: 900, color: '#ff6b6b' }}>
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || includedCount === 0 || !codTurnstileReady}
                  className="voltlab-btn"
                  style={{
                    width: '100%',
                    marginTop: 14,
                    background: VOLT,
                    color: CARBON,
                    border: 'none',
                    borderRadius: 999,
                    padding: '14px 18px',
                    fontWeight: 900,
                    fontSize: 15,
                    cursor: submitting || includedCount === 0 ? 'not-allowed' : 'pointer',
                    boxShadow: '0 10px 28px rgba(180,255,0,0.35)',
                  }}
                >
                  {submitting
                    ? 'جاري إرسال الطلب...'
                    : `تأكيد وإرسال الستاك — ${formatPrice(finalTotal)} ←`}
                </button>

                <p
                  style={{
                    margin: '12px 0 0',
                    fontSize: 11,
                    fontWeight: 700,
                    color: SILVER,
                    textAlign: 'center',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <ShieldCheck size={13} style={{ color: VOLT }} />
                    منتجات أصلية 100% بباركود التحقق
                  </span>
                  <span>✓ معاينة قبل الاستلام</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Truck size={13} style={{ color: VOLT }} />
                    شحن 24 ساعة
                  </span>
                </p>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
