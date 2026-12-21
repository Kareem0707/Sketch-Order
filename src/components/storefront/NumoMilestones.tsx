// NumoMilestones — نُمو // NUMO (kids Montessori wooden toys).
//
// Interactive Age Milestone Track + curated developmental box. The
// stage grid shows the stage's curated items (NUMO_CONFIG itemIds)
// + the milestone box; remaining grid slots fill from the store's
// other products (real names/prices, no invented attribution).
// Gift upgrade: +100 (box + luxury gift wrap + child-name card).
//
// PAYMENT RECORDING NOTE: the tenant order flow always records
// paymentMethod 'cash_on_delivery' (handleCodSubmit in
// TenantLiveStore.tsx). A prepaid choice (InstaPay / Vodafone Cash,
// −5% via prepaidPrice) is recorded in `discountNote`, and the
// receipt comes via WhatsApp after confirmation. No new payment path
// is invented here. Numbers via useStoreContactNumbers() —
// merchant own live, synthetic demo display (M2).
//
// Photos: only product.imageUrl from props.products. Toys only —
// no photos of girls, no women's photos.

import React, { useMemo, useRef, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  ArrowLeft,
  Baby,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  MessageCircle,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { NUMO_CONFIG, prepaidPrice, type BundleResult } from '../templateFeatures';
import type { CodFields, CodOrder, CodSubmitResult } from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y } from './checkoutFieldA11y';
import { CountUp } from './CountUp';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface NumoMilestonesProps {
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

// Real payment numbers only — never a per-brand handle, never a placeholder number.

const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];

// Compare-at prices for the milestone boxes (fallback when the
// product carries no originalPrice).
const BOX_WAS: Record<string, number> = {
  'numo-box-1': 1150,
  'numo-box-2': 1550,
  'numo-box-3': 1680,
  'numo-box-4': 1890,
};

const NAVY = '#1C222D';
const CORAL = '#FF6B6B';
const BUTTER = '#FFD166';
const SKY = '#4EA8DE';
const MINT = '#2EC4B6';
const SLATE = '#626875';
const CREAM = '#FFFDF7';

const NAV_ITEMS = ['بوكس المرحلة 🎁', 'ألعاب خشبية', 'مستلزمات الأم', 'أمان EN71'] as const;

interface Receipt {
  orderId: string;
  childName: string;
  total: number;
  gift: boolean;
  prepaid: boolean;
  prepaidSave: number;
  boxName: string;
  ageLabel: string;
}

export const NumoMilestones: React.FC<NumoMilestonesProps> = ({
  products,
  currency,
  accent,
  onAccText,
  formatPrice,
  layout,
  cart,
  onAddToCart,
  onUpdateQty,
  onRemoveFromCart,
  bundleResult,
  cartSubtotal,
  shippingFee,
  grandTotal,
  freeShipThreshold,
  onCodSubmit,
  storeName,
  onBackToHome,
}) => {
  const { st } = useStoreLanguage();
  const { instapayNumber: INSTAPAY_NUMBER, vodafoneCashNumber: VODAFONE_CASH_NUMBER, whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const isMobile = layout === 'mobile';

  const [activeIdx, setActiveIdx] = useState(1);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [gift, setGift] = useState(false);
  const [payment, setPayment] = useState<'cod' | 'prepaid'>('cod');
  const [prepaidMethod, setPrepaidMethod] = useState<'instapay' | 'vodafone'>('instapay');
  const [copied, setCopied] = useState<string | null>(null);
  const [en71Open, setEn71Open] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [navActive, setNavActive] = useState(0);
  const [parentName, setParentName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(GOVERNORATES[0]);
  const [address, setAddress] = useState('');
  const [childName, setChildName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<HTMLDivElement | null>(null);
  const trustRef = useRef<HTMLDivElement | null>(null);

  const fmt = (n: number) => formatPrice(n);
  const fmtFallback = (n: number) => `${n} ${currency}`;

  const findProduct = (id: string): CustomProduct =>
    products.find((p) => p.id === id) ?? products[0];

  const milestone = NUMO_CONFIG.milestones[activeIdx] ?? NUMO_CONFIG.milestones[0];
  const box = findProduct(milestone.boxProductId);
  const boxWas = box?.originalPrice ?? BOX_WAS[box?.id ?? ''] ?? box?.price ?? 0;
  const boxSave = Math.max(0, boxWas - (box?.price ?? 0));
  const giftTotal = (box?.price ?? 0) + NUMO_CONFIG.giftUpgradePrice;
  const baseTotal = gift ? giftTotal : (box?.price ?? 0);
  const prepaidTotal = prepaidPrice(baseTotal, NUMO_CONFIG.prepaidDiscountPct);
  const total = payment === 'prepaid' ? prepaidTotal : baseTotal;
  const prepaidSave = baseTotal - prepaidTotal;
  const cartCount = cart.reduce((s, l) => s + l.quantity, 0);

  // Stage items: config itemIds first, then fill up to 4 with other
  // products not already shown and not a milestone box.
  const stageItems = useMemo(() => {
    if (!products.length) return [] as CustomProduct[];
    const boxIds = new Set(NUMO_CONFIG.milestones.map((m) => m.boxProductId));
    const seen = new Set<string>();
    const out: CustomProduct[] = [];
    milestone.itemIds.forEach((id) => {
      const p = products.find((x) => x.id === id);
      if (p && !seen.has(p.id)) {
        seen.add(p.id);
        out.push(p);
      }
    });
    products.forEach((p) => {
      if (out.length >= 4) return;
      if (seen.has(p.id) || boxIds.has(p.id)) return;
      seen.add(p.id);
      out.push(p);
    });
    return out;
  }, [products, milestone]);

  const visibleItems = query.trim()
    ? stageItems.filter((p) => p.name.includes(query.trim()))
    : stageItems;

  const goStage = (idx: number) => {
    const n = NUMO_CONFIG.milestones.length;
    setActiveIdx(((idx % n) + n) % n);
  };

  const onTrackKeyDown = (e: React.KeyboardEvent) => {
    // RTL: ArrowLeft moves to the older stage (left), ArrowRight back.
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goStage(activeIdx + 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goStage(activeIdx - 1);
    }
  };

  const scrollTo = (ref: React.RefObject<HTMLDivElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const onNavClick = (i: number) => {
    if (i === 3) {
      setEn71Open((v) => !v);
      return;
    }
    setNavActive(i);
    setEn71Open(false);
    if (i === 0) scrollTo(trackRef);
    else if (i === 1) scrollTo(itemsRef);
    else scrollTo(trustRef);
  };

  const copyNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
    } catch {
      // Clipboard unavailable — the number itself stays visible.
    }
    setCopied(num);
    window.setTimeout(() => setCopied((c) => (c === num ? null : c)), 1600);
  };

  const openCheckout = () => {
    setReceipt(null);
    setFormError(null);
    setCheckoutOpen(true);
  };

  const closeCheckout = () => {
    setCheckoutOpen(false);
    setReceipt(null);
  };

  const handleAdd = (p: CustomProduct) => {
    onAddToCart(p);
    setAddedIds((prev) => ({ ...prev, [p.id]: true }));
  };

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !box) return;
    const digits = phone.replace(/\D/g, '');
    if (!checkoutA11y.validate({ name: parentName, phone, address, childName })) return;
    if (!parentName.trim() || digits.length < 10 || !address.trim()) {
      setFormError('من فضلك أكمل الاسم ورقم موبايل صحيح (10 أرقام على الأقل) والعنوان');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const notes: string[] = [];
      if (gift) {
        notes.push(
          childName.trim()
            ? `تغليف هدايا فاخر + كارت باسم الطفل (${childName.trim()}): +${NUMO_CONFIG.giftUpgradePrice} ج.م`
            : `تغليف هدايا فاخر: +${NUMO_CONFIG.giftUpgradePrice} ج.م`,
        );
      }
      if (payment === 'prepaid') {
        notes.push(
          `دفع مسبق ${prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش'} −${NUMO_CONFIG.prepaidDiscountPct}%: وفّر ${prepaidSave} ج.م — الإيصال يُرسل واتساب بعد التأكيد`,
        );
      }
      const res = await onCodSubmit(
        {
          name: parentName.trim(),
          phone: phone.trim(),
          governorate,
          address: address.trim(),
        },
        {
          lines: [{ product: box, size: '', color: '', qty: 1, unitPrice: total }],
          total,
          discountNote: notes.length ? notes.join(' • ') : undefined,
        },
      );
      if (res.ok && res.orderId) {
        setReceipt({
          orderId: res.orderId,
          childName: childName.trim(),
          total,
          gift,
          prepaid: payment === 'prepaid',
          prepaidSave,
          boxName: box.name,
          ageLabel: milestone.ageLabelAr,
        });
      } else {
        setFormError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
      }
    } catch {
      setFormError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  if (!products.length || !box) {
    return (
      <div dir="rtl" style={{ width: '100%', minHeight: '100dvh', background: CREAM, color: NAVY, padding: 24, textAlign: 'center' }}>
        <p style={{ fontWeight: 900 }}>لا توجد منتجات متاحة حالياً</p>
      </div>
    );
  }

  const stageAccent = milestone.accentColor;
  const progress = NUMO_CONFIG.milestones.length > 1 ? activeIdx / (NUMO_CONFIG.milestones.length - 1) : 1;
  const waText = receipt
    ? `تأكيد طلب بوكس نُمو — رقم الطلب ${receipt.orderId} — ${receipt.boxName} (${receipt.ageLabel}) — الإجمالي ${fmtFallback(receipt.total)}`
    : '';
  const prepaidNumber = prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;

  return (
    <div
      dir="rtl"
      style={{
        width: '100%',
        minHeight: '100dvh',
        background: CREAM,
        color: NAVY,
        padding: isMobile ? 12 : '18px 28px',
        paddingBottom: isMobile ? 96 : 32,
        overflowX: 'hidden',
        fontFamily: 'inherit',
        position: 'relative',
      }}
    >
      <style>{`
        .numo-mount{animation:numo-rise .45s ease-out both}
        .numo-pop{animation:numo-pop .35s cubic-bezier(.32,.72,.24,1) both}
        .numo-fade{animation:numo-fade .3s ease-out both}
        @keyframes numo-rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
        @keyframes numo-pop{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:scale(1)}}
        @keyframes numo-fade{from{opacity:0}to{opacity:1}}
        @keyframes numo-drift{0%,100%{transform:translate(0,0) rotate(12deg)}50%{transform:translate(10px,-12px) rotate(20deg)}}
        @keyframes numo-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
        @media (prefers-reduced-motion: reduce){
          .numo-mount,.numo-pop,.numo-fade{animation:none}
          *{transition-duration:.01ms !important;animation-duration:.01ms !important}
        }
      `}</style>

      {/* ---------- Floating liquid-glass header ---------- */}
      <header
        style={{
          position: 'sticky',
          top: isMobile ? 8 : 12,
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          height: isMobile ? 52 : 60,
          paddingInline: isMobile ? 12 : 18,
          borderRadius: 999,
          background: 'rgba(255,253,247,.82)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          border: '1px solid rgba(255,255,255,.9)',
          boxShadow: '0 10px 30px -12px rgba(28,34,45,.25)',
        }}
      >
        <MerchantLogoMark size={34} />
        <button
          type="button"
          onClick={() => onBackToHome?.()}
          aria-label="نُمو — العودة للرئيسية" data-paradigm-wordmark
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            border: 0,
            background: 'transparent',
            cursor: 'pointer',
            fontFamily: 'inherit',
            color: NAVY,
            padding: 0,
            flexShrink: 0,
          }}
        >
          <span style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: BUTTER }} />
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: SKY }} />
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: CORAL }} />
          </span>
          <span style={{ fontWeight: 900, fontSize: isMobile ? 17 : 20, lineHeight: 1 }}>
            نُمو <span style={{ fontSize: 11, letterSpacing: '.14em', color: SLATE }}>// NUMO</span>
          </span>
        </button>
        <span style={{ fontSize: 11, fontWeight: 700, color: SLATE, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {isMobile ? 'عالم المونتيسوري' : 'عالم المونتيسوري ومستلزمات الطفل'}
        </span>

        {!isMobile && (
          <nav style={{ flex: 1, display: 'flex', justifyContent: 'center', gap: 4, minWidth: 0 }}>
            {NAV_ITEMS.map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => onNavClick(i)}
                style={{
                  border: 0,
                  borderRadius: 999,
                  padding: '8px 14px',
                  fontFamily: 'inherit',
                  fontWeight: 800,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  background: navActive === i && i !== 3 ? NAVY : 'transparent',
                  color: navActive === i && i !== 3 ? '#FFFDF7' : NAVY,
                  transition: 'background .25s, color .25s',
                }}
              >
                {label}
              </button>
            ))}
          </nav>
        )}

        <span style={{ flex: 1 }} />
        {isMobile && (
          <button
            type="button"
            aria-label={st('بحث')}
            onClick={() => setSearchOpen((v) => !v)}
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              border: '1px solid rgba(28,34,45,.12)',
              background: 'rgba(255,253,247,.7)',
              color: NAVY,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Search size={16} />
          </button>
        )}
        <button
          type="button"
          onClick={openCheckout}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            border: '1px solid rgba(28,34,45,.12)',
            borderRadius: 999,
            padding: isMobile ? '7px 11px' : '9px 14px',
            background: 'rgba(255,253,247,.7)',
            color: NAVY,
            fontFamily: 'inherit',
            fontWeight: 900,
            fontSize: 12.5,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <ShoppingBag size={16} />
          <span>السلة</span>
          <span
            style={{
              minWidth: 20,
              height: 20,
              borderRadius: 999,
              background: CORAL,
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
              paddingInline: 5,
            }}
          >
            {cartCount}
          </span>
        </button>
      </header>

      {/* EN71 popover */}
      {en71Open && (
        <div
          className="numo-fade"
          style={{
            position: 'fixed',
            top: isMobile ? 70 : 84,
            insetInlineStart: '50%',
            transform: 'translateX(50%)',
            zIndex: 40,
            width: 'min(320px, 92vw)',
            borderRadius: 18,
            padding: 16,
            background: 'rgba(255,253,247,.96)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255,255,255,.9)',
            boxShadow: '0 24px 48px -16px rgba(28,34,45,.35)',
            textAlign: 'center',
          }}
        >
          <button
            type="button"
            aria-label={st('إغلاق')}
            onClick={() => setEn71Open(false)}
            style={{ position: 'absolute', top: 8, insetInlineEnd: 8, width: 26, height: 26, borderRadius: '50%', border: 0, background: 'rgba(28,34,45,.08)', color: NAVY, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <X size={14} />
          </button>
          <ShieldCheck size={28} style={{ color: MINT }} />
          <p style={{ fontWeight: 900, fontSize: 14, margin: '8px 0 4px' }}>أمان EN71</p>
          <p style={{ fontWeight: 700, fontSize: 12.5, color: SLATE, margin: 0, lineHeight: 1.8 }}>
            ألوان غير سامة EN71 • خشب زان طبيعي آمن 100%
          </p>
        </div>
      )}

      {/* Mobile age pills + search */}
      {isMobile && (
        <div style={{ display: 'flex', gap: 8, padding: '10px 2px 2px', overflowX: 'auto' }}>
          {NUMO_CONFIG.milestones.map((m, i) => (
            <button
              key={m.id}
              type="button"
              onClick={() => goStage(i)}
              style={{
                border: `1.5px solid ${i === activeIdx ? m.accentColor : 'rgba(28,34,45,.15)'}`,
                borderRadius: 999,
                padding: '7px 13px',
                fontFamily: 'inherit',
                fontWeight: 800,
                fontSize: 12,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                background: i === activeIdx ? m.accentColor : 'rgba(255,253,247,.8)',
                color: i === activeIdx ? '#fff' : NAVY,
                transition: 'background .25s, color .25s, border-color .25s',
              }}
            >
              {m.ageLabelAr}
            </button>
          ))}
        </div>
      )}
      {isMobile && searchOpen && (
        <div className="numo-fade" style={{ padding: '8px 2px 0' }}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن لعبة…"
            style={{ width: '100%', padding: '10px 14px', borderRadius: 999, border: '1px solid rgba(28,34,45,.16)', background: '#fff', fontWeight: 700, fontSize: 16, color: NAVY, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' }}
          />
        </div>
      )}

      {/* ---------- Interactive Age Milestone Track ---------- */}
      <section ref={trackRef} style={{ position: 'relative', marginTop: isMobile ? 14 : 22, overflow: 'hidden', borderRadius: 28 }}>
        {/* Drifting Bauhaus shapes, cross-tinting to the stage accent */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            width: 220,
            height: 220,
            borderRadius: '50%',
            top: -70,
            insetInlineEnd: -40,
            background: stageAccent,
            opacity: 0.16,
            filter: 'blur(48px)',
            transition: 'background-color .6s',
            animation: 'numo-drift 9s ease-in-out infinite',
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden
          style={{
            position: 'absolute',
            width: 150,
            height: 150,
            borderRadius: '50% 50% 0 0',
            bottom: -60,
            insetInlineStart: '8%',
            background: BUTTER,
            opacity: 0.18,
            filter: 'blur(36px)',
            transition: 'background-color .6s',
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden
          style={{
            position: 'absolute',
            width: 110,
            height: 110,
            top: 30,
            insetInlineStart: '42%',
            background: SKY,
            opacity: 0.14,
            transform: 'rotate(12deg)',
            filter: 'blur(28px)',
            transition: 'background-color .6s',
            animation: 'numo-drift 11s ease-in-out infinite',
            pointerEvents: 'none',
          }}
        />

        <h2 style={{ fontWeight: 900, fontSize: isMobile ? 19 : 26, margin: '6px 4px 2px', position: 'relative' }}>
          شريط مراحل نمو طفلك التفاعلي
        </h2>
        <p style={{ fontWeight: 700, fontSize: 13, color: SLATE, margin: '0 4px 18px', position: 'relative' }}>
          اختر مرحلة عمر طفلك — {milestone.themeSubAr}
        </p>

        <div
          role="tablist"
          aria-label="مراحل النمو"
          tabIndex={0}
          onKeyDown={onTrackKeyDown}
          style={{ position: 'relative', padding: '26px 8px 10px', outline: 'none' }}
        >
          {/* Thick rounded pastel progress track */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              top: 48,
              insetInline: 34,
              height: 12,
              borderRadius: 999,
              background: 'rgba(28,34,45,.08)',
            }}
          />
          <div
            aria-hidden
            style={{
              position: 'absolute',
              top: 48,
              insetInline: 34,
              height: 12,
              borderRadius: 999,
              background: stageAccent,
              opacity: 0.55,
              transform: `scaleX(${progress})`,
              transformOrigin: 'right',
              transition: 'transform .5s cubic-bezier(.32,.72,.24,1), background-color .6s',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative' }}>
            {NUMO_CONFIG.milestones.map((m, i) => {
              const active = i === activeIdx;
              return (
                <div key={m.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, width: 72 }}>
                  <div style={{ height: 22, display: 'flex', alignItems: 'center' }}>
                    {active && (
                      <span
                        className="numo-pop"
                        style={{
                          fontSize: 11,
                          fontWeight: 900,
                          color: NAVY,
                          background: '#fff',
                          border: `1.5px solid ${m.accentColor}`,
                          borderRadius: 999,
                          padding: '3px 9px',
                          whiteSpace: 'nowrap',
                          boxShadow: '0 6px 16px -6px rgba(28,34,45,.3)',
                          animation: 'numo-float 2.4s ease-in-out infinite',
                        }}
                      >
                        المرحلة المختارة ✨
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => goStage(i)}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      border: active ? `3px solid #fff` : '3px solid rgba(255,255,255,.85)',
                      outline: active ? `3px solid ${m.accentColor}` : 'none',
                      outlineOffset: 2,
                      background: active ? m.accentColor : '#fff',
                      color: active ? '#fff' : SLATE,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      fontWeight: 900,
                      fontSize: 15,
                      boxShadow: active ? `0 0 0 6px ${m.accentColor}33, 0 10px 22px -8px ${m.accentColor}` : '0 4px 12px -4px rgba(28,34,45,.25)',
                      transition: 'background-color .35s, transform .25s, box-shadow .35s',
                      transform: active ? 'scale(1.12)' : 'scale(1)',
                    }}
                  >
                    {i + 1}
                  </button>
                  <span style={{ fontSize: 12, fontWeight: 900, color: active ? NAVY : SLATE, whiteSpace: 'nowrap' }}>
                    {m.ageLabelAr}
                  </span>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: SLATE, whiteSpace: 'nowrap' }}>
                    {m.themeSubAr}
                  </span>
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, paddingInline: 4 }}>
            <button
              type="button"
              onClick={() => goStage(activeIdx - 1)}
              disabled={activeIdx === 0}
              aria-label="المرحلة السابقة"
              style={{ border: '1px solid rgba(28,34,45,.14)', background: 'rgba(255,255,255,.7)', borderRadius: '50%', width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: NAVY, opacity: activeIdx === 0 ? 0.4 : 1 }}
            >
              <ChevronRight size={17} />
            </button>
            <button
              type="button"
              onClick={() => goStage(activeIdx + 1)}
              disabled={activeIdx === NUMO_CONFIG.milestones.length - 1}
              aria-label="المرحلة التالية"
              style={{ border: '1px solid rgba(28,34,45,.14)', background: 'rgba(255,255,255,.7)', borderRadius: '50%', width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: NAVY, opacity: activeIdx === NUMO_CONFIG.milestones.length - 1 ? 0.4 : 1 }}
            >
              <ChevronLeft size={17} />
            </button>
          </div>
        </div>
      </section>

      {/* ---------- Stage content ---------- */}
      <section
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : 'minmax(0,45%) minmax(0,51%)',
          gap: isMobile ? 16 : '4%',
          marginTop: 8,
          alignItems: 'start',
        }}
      >
        {/* Milestone Box Hero */}
        <article
          key={`box-${milestone.id}`}
          className="numo-mount"
          style={{
            borderRadius: 24,
            padding: 16,
            background: 'linear-gradient(135deg, rgba(255,253,247,.92), rgba(255,255,255,.72))',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid rgba(255,255,255,.95)',
            boxShadow: '0 18px 40px -18px rgba(28,34,45,.3)',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11.5,
              fontWeight: 900,
              color: NAVY,
              background: `${stageAccent}22`,
              border: `1px solid ${stageAccent}55`,
              borderRadius: 999,
              padding: '6px 11px',
            }}
          >
            <ShieldCheck size={14} style={{ color: stageAccent }} />
            مُصمّم لسن {milestone.ageLabelAr} • خشب زان طبيعي آمن 100%
          </span>
          <div style={{ marginTop: 12, borderRadius: 18, overflow: 'hidden', aspectRatio: '16 / 10', background: '#fff' }}>
            <SmartStoreImage
              key={box.imageUrl}
              src={box.imageUrl}
              alt={box.name}
              className="numo-fade"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', transition: 'transform .5s' }}
            />
          </div>
          <h3 style={{ fontWeight: 900, fontSize: isMobile ? 17 : 20, margin: '12px 0 2px' }}>{box.name}</h3>
          <p style={{ fontWeight: 700, fontSize: 12.5, color: SLATE, margin: '0 0 12px' }}>
            {milestone.themeSubAr} — بوكس المرحلة الكامل (4 قطع)
          </p>
          <p style={{ fontWeight: 800, fontSize: 12, margin: '0 0 8px' }}>المهارات التي ينمّيها:</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {milestone.skills.map((s, i) => (
              <span
                key={`${milestone.id}-${s.label}`}
                className="numo-pop"
                style={{
                  animationDelay: `${i * 70}ms`,
                  fontSize: 12,
                  fontWeight: 800,
                  borderRadius: 999,
                  padding: '6px 12px',
                  background: i === 0 ? `${BUTTER}55` : i === 1 ? `${SKY}30` : `${MINT}30`,
                  border: '1px solid rgba(255,255,255,.9)',
                }}
              >
                {s.icon} {s.label}
              </span>
            ))}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              borderTop: '1px dashed rgba(28,34,45,.15)',
              paddingTop: 12,
            }}
          >
            <div>
              <p style={{ fontWeight: 800, fontSize: 12, color: SLATE, margin: 0 }}>بوكس المرحلة الكامل (4 قطع)</p>
              <p style={{ margin: '4px 0 0', display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <CountUp value={box.price} format={fmt} className="" />
                <span style={{ fontWeight: 900, fontSize: 12, color: SLATE }}>ج.م</span>
                {boxSave > 0 && (
                  <s style={{ fontWeight: 700, fontSize: 13, color: SLATE }}>{fmt(boxWas)}</s>
                )}
              </p>
            </div>
            {boxSave > 0 && (
              <span style={{ fontSize: 12, fontWeight: 900, color: '#fff', background: CORAL, borderRadius: 999, padding: '6px 11px', whiteSpace: 'nowrap' }}>
                وفّر {fmt(boxSave)} + شحن مجاني
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={openCheckout}
            style={{
              width: '100%',
              marginTop: 14,
              border: 0,
              borderRadius: 999,
              padding: '14px 16px',
              background: accent || CORAL,
              color: onAccText || '#fff',
              fontFamily: 'inherit',
              fontWeight: 900,
              fontSize: 14.5,
              cursor: 'pointer',
              boxShadow: `0 12px 26px -10px ${CORAL}`,
              transition: 'transform .2s',
            }}
          >
            اطلب بوكس المرحلة — {fmt(box.price)} ج.م (أو {fmt(prepaidPrice(box.price, NUMO_CONFIG.prepaidDiscountPct))} إنستا باي) <ArrowLeft size={16} style={{ verticalAlign: -3 }} />
          </button>
        </article>

        {/* Stage items grid */}
        <div ref={itemsRef}>
          <h3 style={{ fontWeight: 900, fontSize: isMobile ? 16 : 19, margin: '4px 0 12px' }}>
            قطع المرحلة المختارة — {milestone.ageLabelAr}
          </h3>
          {visibleItems.length === 0 ? (
            <p style={{ fontWeight: 700, fontSize: 13, color: SLATE }}>لا توجد قطع مطابقة للبحث في هذه المرحلة</p>
          ) : (
            <div
              key={`items-${milestone.id}`}
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}
            >
              {visibleItems.map((p, i) => {
                const added = !!addedIds[p.id];
                const skill = milestone.skills[i % milestone.skills.length];
                return (
                  <article
                    key={p.id}
                    className="numo-mount"
                    style={{
                      animationDelay: `${i * 50}ms`,
                      borderRadius: 20,
                      padding: 10,
                      background: 'linear-gradient(135deg, rgba(255,253,247,.95), rgba(255,255,255,.75))',
                      backdropFilter: 'blur(10px)',
                      border: '1px solid rgba(255,255,255,.95)',
                      boxShadow: '0 12px 28px -16px rgba(28,34,45,.28)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ borderRadius: 14, overflow: 'hidden', aspectRatio: '4 / 3', background: '#fff' }}>
                      <SmartStoreImage src={p.imageUrl} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    </div>
                    <p style={{ fontWeight: 900, fontSize: 13, margin: 0, lineHeight: 1.5, minHeight: 38 }}>{p.name}</p>
                    <span style={{ alignSelf: 'flex-start', fontSize: 11, fontWeight: 800, background: `${SKY}22`, color: NAVY, borderRadius: 999, padding: '4px 9px' }}>
                      {skill.icon} {skill.label}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 'auto' }}>
                      <span style={{ fontWeight: 900, fontSize: 14 }}>
                        <CountUp value={p.price} format={fmt} /> <span style={{ fontSize: 11, color: SLATE }}>ج.م</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAdd(p)}
                        style={{
                          border: 0,
                          borderRadius: 999,
                          padding: '8px 13px',
                          fontFamily: 'inherit',
                          fontWeight: 900,
                          fontSize: 12,
                          cursor: 'pointer',
                          background: added ? MINT : NAVY,
                          color: '#fff',
                          transition: 'background .25s, transform .15s',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {added ? '✓ أُضيف' : '+ أضف'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <p style={{ fontWeight: 700, fontSize: 12, color: SLATE, margin: '12px 2px 0', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Baby size={14} /> كل القطع خشب طبيعي بألوان غير سامة — آمنة تماماً لطفلك
          </p>
        </div>
      </section>

      {/* ---------- Trust strip ---------- */}
      <section
        ref={trustRef}
        style={{
          marginTop: 22,
          borderRadius: 20,
          padding: '14px 18px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '10px 22px',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'rgba(255,255,255,.7)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(255,255,255,.9)',
          fontWeight: 800,
          fontSize: 12.5,
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><ShieldCheck size={15} style={{ color: MINT }} /> ألوان غير سامة EN71</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Star size={15} style={{ color: BUTTER }} /> خشب زان طبيعي</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Truck size={15} style={{ color: SKY }} /> معاينة قبل الاستلام</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Sparkles size={15} style={{ color: CORAL }} /> شحن سريع خلال 24–48 ساعة</span>
      </section>

      {/* ---------- Mobile pinned CTA dock ---------- */}
      {isMobile && (
        <div
          style={{
            position: 'fixed',
            bottom: 0,
            insetInline: 0,
            zIndex: 25,
            padding: '10px 12px calc(10px + env(safe-area-inset-bottom, 0px))',
            background: 'rgba(255,253,247,.9)',
            backdropFilter: 'blur(14px)',
            borderTop: '1px solid rgba(28,34,45,.1)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 900, color: SKY, background: `${SKY}1f`, borderRadius: 999, padding: '6px 9px', whiteSpace: 'nowrap' }}>
            خصم 5% لإنستا باي
          </span>
          <button
            type="button"
            onClick={openCheckout}
            style={{
              flex: 1,
              border: 0,
              borderRadius: 999,
              padding: '13px 14px',
              background: accent || CORAL,
              color: onAccText || '#fff',
              fontFamily: 'inherit',
              fontWeight: 900,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            اطلب بوكس المرحلة — {fmt(box.price)} ج.م <ArrowLeft size={15} style={{ verticalAlign: -2 }} />
          </button>
        </div>
      )}

      {/* ---------- Checkout drawer ---------- */}
      {checkoutOpen && (
        <>
          <div
            aria-hidden
            onClick={closeCheckout}
            style={{ position: 'fixed', inset: 0, zIndex: 40, background: 'rgba(28,34,45,.45)', backdropFilter: 'blur(3px)' }}
          />
          <aside
            role="dialog"
            aria-label="إتمام طلب بوكس المرحلة"
            className="numo-fade"
            style={{
              position: 'fixed',
              zIndex: 41,
              background: CREAM,
              color: NAVY,
              overflowY: 'auto',
              boxShadow: '0 24px 60px -16px rgba(28,34,45,.5)',
              ...(isMobile
                ? { left: 0, right: 0, bottom: 0, height: '82dvh', borderRadius: '24px 24px 0 0', padding: '14px 16px calc(20px + env(safe-area-inset-bottom, 0px))' }
                : { top: 0, bottom: 0, left: 0, width: 'min(480px, 45vw)', padding: 22 }),
            }}
          >
            {receipt ? (
              /* ----- Playful Bauhaus Order Certificate ----- */
              <div style={{ textAlign: 'center' }}>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    aria-label={st('إغلاق')}
                    onClick={closeCheckout}
                    style={{ width: 32, height: 32, borderRadius: '50%', border: '1px solid rgba(28,34,45,.14)', background: '#fff', color: NAVY, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                  >
                    <X size={16} />
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 4, marginTop: 4 }}>
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: BUTTER }} />
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: SKY }} />
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: CORAL }} />
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: MINT }} />
                </div>
                <p style={{ fontWeight: 900, fontSize: 20, margin: '10px 0 2px' }}>شهادة طلب نُمو 🎉</p>
                <p style={{ fontWeight: 700, fontSize: 12.5, color: SLATE, margin: '0 0 4px' }}>
                  تم استلام طلبك بنجاح من متجر {storeName} — هنتواصل معاك للتأكيد
                </p>
                <p style={{ fontWeight: 900, fontSize: 13, margin: '0 0 16px' }}>
                  رقم الطلب: <span dir="ltr" style={{ color: CORAL }}>{receipt.orderId}</span>
                </p>
                <div style={{ textAlign: 'start', border: `2px dashed ${stageAccent}`, borderRadius: 18, padding: 14, background: '#fff' }}>
                  <p style={{ fontWeight: 900, fontSize: 13, margin: '0 0 10px' }}>تفاصيل بوكس المرحلة — {receipt.ageLabel}</p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 13, paddingBlock: 5 }}>
                    <span>{receipt.boxName}</span>
                    <span>{fmt(box.price)}</span>
                  </div>
                  {receipt.gift && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 13, paddingBlock: 5 }}>
                      <span>تغليف هدايا فاخر + كارت باسم الطفل</span>
                      <span>+{fmt(NUMO_CONFIG.giftUpgradePrice)}</span>
                    </div>
                  )}
                  {receipt.prepaid && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 13, paddingBlock: 5, color: MINT }}>
                      <span>خصم الدفع المسبق 5%</span>
                      <span>−{fmt(receipt.prepaidSave)}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: 15, borderTop: '1px dashed rgba(28,34,45,.2)', paddingTop: 10, marginTop: 6 }}>
                    <span>الإجمالي</span>
                    <span><CountUp value={receipt.total} format={fmt} /> ج.م</span>
                  </div>
                </div>
                {receipt.childName && (
                  <div style={{ marginTop: 14, borderRadius: 18, padding: 16, background: `linear-gradient(135deg, ${BUTTER}55, ${SKY}33)`, border: '1px solid rgba(255,255,255,.9)' }}>
                    <p style={{ fontWeight: 800, fontSize: 11, color: SLATE, margin: '0 0 6px' }}>كارت الهدية المطبوع 🎁</p>
                    <p style={{ fontWeight: 900, fontSize: 22, margin: 0 }}>إلى {receipt.childName} 💛</p>
                    <p style={{ fontWeight: 700, fontSize: 12, color: SLATE, margin: '6px 0 0' }}>مع حب نُمو — بوكس مرحلتك وصلك!</p>
                  </div>
                )}
                {receipt.prepaid && (
                  <p style={{ fontWeight: 800, fontSize: 12.5, color: SLATE, margin: '14px 0 0', lineHeight: 1.8 }}>
                    أرسل سكرين التحويل على واتساب بعد التأكيد — الدفع المسبق بأولوية شحن
                  </p>
                )}
                <a
                  href={whatsappHref(waText)}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 16,
                    borderRadius: 999,
                    padding: '12px 20px',
                    background: '#25D366',
                    color: '#fff',
                    fontWeight: 900,
                    fontSize: 13.5,
                    textDecoration: 'none',
                  }}
                >
                  <MessageCircle size={17} /> تأكيد الطلب واتساب
                </a>
                <div>
                  <button
                    type="button"
                    onClick={closeCheckout}
                    style={{ marginTop: 12, border: 0, background: 'transparent', color: SLATE, fontFamily: 'inherit', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}
                  >
                    متابعة التسوق
                  </button>
                </div>
              </div>
            ) : (
              /* ----- Checkout form ----- */
              <form noValidate onSubmit={submitOrder}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <h3 style={{ fontWeight: 900, fontSize: 17, margin: 0 }}>
                    إتمام طلب بوكس المرحلة ({milestone.ageLabelAr})
                  </h3>
                  <button
                    type="button"
                    aria-label={st('إغلاق')}
                    onClick={closeCheckout}
                    style={{ width: 32, height: 32, borderRadius: '50%', border: '1px solid rgba(28,34,45,.14)', background: '#fff', color: NAVY, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
                  >
                    <X size={16} />
                  </button>
                </div>
                <p style={{ fontWeight: 700, fontSize: 12.5, color: SLATE, margin: '6px 0 16px' }}>{box.name}</p>

                {/* Gift tier selector */}
                <p style={{ fontWeight: 900, fontSize: 13, margin: '0 0 8px' }}>اختر نوع البوكس</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setGift(false)}
                    style={{
                      border: !gift ? `2px solid ${SKY}` : '1.5px solid rgba(28,34,45,.15)',
                      borderRadius: 16,
                      padding: 12,
                      background: '#fff',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                      textAlign: 'start',
                    }}
                  >
                    <span style={{ display: 'block', fontWeight: 900, fontSize: 13 }}>بوكس فقط</span>
                    <span style={{ display: 'block', fontWeight: 900, fontSize: 15, marginTop: 4 }}>{fmt(box.price)} ج.م</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGift(true)}
                    style={{
                      border: gift ? `2px solid ${SKY}` : '1.5px solid rgba(28,34,45,.15)',
                      borderRadius: 16,
                      padding: 12,
                      background: '#fff',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                      textAlign: 'start',
                      position: 'relative',
                    }}
                  >
                    <span style={{ display: 'block', fontWeight: 900, fontSize: 13 }}>بوكس هدية 🎁</span>
                    <span style={{ display: 'block', fontWeight: 900, fontSize: 15, marginTop: 4 }}>{fmt(giftTotal)} ج.م</span>
                    {gift && boxSave > 0 && (
                      <span style={{ position: 'absolute', top: -9, insetInlineStart: 8, fontSize: 10.5, fontWeight: 900, background: BUTTER, color: NAVY, borderRadius: 999, padding: '3px 8px', whiteSpace: 'nowrap' }}>
                        هدية مثالية 🎁 • وفّر {fmt(boxSave)}
                      </span>
                    )}
                  </button>
                </div>

                {/* Payment switcher */}
                <p style={{ fontWeight: 900, fontSize: 13, margin: '18px 0 8px' }}>طريقة الدفع</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setPayment('cod')}
                    style={{
                      border: payment === 'cod' ? `2px solid ${NAVY}` : '1.5px solid rgba(28,34,45,.15)',
                      borderRadius: 16,
                      padding: 12,
                      background: payment === 'cod' ? `${NAVY}0d` : '#fff',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                      textAlign: 'start',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 900, fontSize: 13 }}>
                      <Truck size={15} /> الدفع عند الاستلام
                    </span>
                    <span style={{ display: 'block', fontWeight: 900, fontSize: 15, marginTop: 6 }}>{fmt(baseTotal)} ج.م</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayment('prepaid')}
                    style={{
                      border: payment === 'prepaid' ? `2px solid ${MINT}` : '1.5px solid rgba(28,34,45,.15)',
                      borderRadius: 16,
                      padding: 12,
                      background: payment === 'prepaid' ? `${MINT}14` : '#fff',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                      textAlign: 'start',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 900, fontSize: 13 }}>
                      <Sparkles size={15} /> إنستا باي / فودافون كاش
                    </span>
                    <span style={{ display: 'block', fontWeight: 900, fontSize: 15, marginTop: 6 }}>{fmt(prepaidTotal)} ج.م</span>
                    <span style={{ display: 'block', fontWeight: 800, fontSize: 11, color: CORAL, marginTop: 3 }}>
                      خصم فوري 5% 🔥 • وفر {fmt(prepaidSave)} إضافية + أولوية شحن
                    </span>
                  </button>
                </div>

                {payment === 'prepaid' && (
                  <div className="numo-fade" style={{ marginTop: 10, borderRadius: 14, padding: 12, background: '#fff', border: '1px solid rgba(28,34,45,.12)' }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => setPrepaidMethod('instapay')}
                        style={{ flex: 1, border: prepaidMethod === 'instapay' ? `2px solid ${NAVY}` : '1.5px solid rgba(28,34,45,.15)', borderRadius: 999, padding: '8px 6px', background: '#fff', fontFamily: 'inherit', fontWeight: 900, fontSize: 12, cursor: 'pointer' }}
                      >
                        إنستا باي
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrepaidMethod('vodafone')}
                        style={{ flex: 1, border: prepaidMethod === 'vodafone' ? `2px solid ${NAVY}` : '1.5px solid rgba(28,34,45,.15)', borderRadius: 999, padding: '8px 6px', background: '#fff', fontFamily: 'inherit', fontWeight: 900, fontSize: 12, cursor: 'pointer' }}
                      >
                        فودافون كاش
                      </button>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 10 }}>
                      <span dir="ltr" style={{ fontWeight: 900, fontSize: 15, letterSpacing: '.04em' }}>{prepaidNumber}</span>
                      <button
                        type="button"
                        onClick={() => copyNumber(prepaidNumber)}
                        style={{ display: 'flex', alignItems: 'center', gap: 5, border: 0, borderRadius: 999, padding: '7px 12px', background: NAVY, color: '#fff', fontFamily: 'inherit', fontWeight: 900, fontSize: 12, cursor: 'pointer' }}
                      >
                        {copied === prepaidNumber ? <Check size={14} /> : <Copy size={14} />}
                        {copied === prepaidNumber ? 'تم النسخ ✓' : 'نسخ'}
                      </button>
                    </div>
                    <p style={{ fontWeight: 700, fontSize: 11.5, color: SLATE, margin: '8px 0 0' }}>
                      أو أرسل الإيصال واتساب بعد الطلب
                    </p>
                  </div>
                )}

                {/* Form fields */}
                <div style={{ display: 'grid', gap: 10, marginTop: 18 }}>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 800 }} {...checkoutA11y.labelProps('name')}>
                    اسم ولي الأمر
                    <input
                      type="text"
                      value={parentName} {...checkoutA11y.fieldProps('name')}
                      onChange={(e) => setParentName(e.target.value)}
                      placeholder="اسم ولي الأمر بالكامل"
                      style={{ marginTop: 5, width: '100%', padding: '11px 13px', borderRadius: 12, border: '1px solid rgba(28,34,45,.2)', background: '#fff', fontWeight: 700, fontSize: 16, color: NAVY, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' }}
                    />
                    {checkoutA11y.errorEl('name')}
                  </label>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 800 }} {...checkoutA11y.labelProps('phone')}>
                    رقم الموبايل (واتساب)
                    <input
                      type="tel"
                      dir="ltr"
                      value={phone} {...checkoutA11y.fieldProps('phone')}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01xxxxxxxxx"
                      style={{ marginTop: 5, width: '100%', padding: '11px 13px', borderRadius: 12, border: '1px solid rgba(28,34,45,.2)', background: '#fff', fontWeight: 700, fontSize: 16, color: NAVY, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box', textAlign: 'right' }}
                    />
                    {checkoutA11y.errorEl('phone')}
                  </label>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 800 }} {...checkoutA11y.labelProps('governorate')}>
                    المحافظة
                    <SketchSelect id={checkoutA11y.fieldId('governorate')} dataAttributes={{ 'data-checkout-field': 'governorate' }}
                      value={governorate}
                      onChange={(v) => setGovernorate(v)}
                      options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
                      theme="light"
                      aria-label="المحافظة"
                      menuFontFamily="var(--store-font-family, inherit)"
                      accentColor={accent}
                      triggerStyle={{ marginTop: 5, width: '100%', padding: '11px 13px', borderRadius: 12, border: '1px solid rgba(28,34,45,.2)', background: '#fff', fontWeight: 700, fontSize: 16, color: NAVY, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' }}
                    />
                  </label>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 800 }} {...checkoutA11y.labelProps('address')}>
                    العنوان بالتفصيل
                    <input
                      type="text"
                      value={address} {...checkoutA11y.fieldProps('address')}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="اسم الشارع، رقم المبنى، الشقة"
                      style={{ marginTop: 5, width: '100%', padding: '11px 13px', borderRadius: 12, border: '1px solid rgba(28,34,45,.2)', background: '#fff', fontWeight: 700, fontSize: 16, color: NAVY, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' }}
                    />
                    {checkoutA11y.errorEl('address')}
                  </label>
                  <label
                    style={{
                      display: 'block',
                      fontSize: 12.5,
                      fontWeight: 800,
                      borderRadius: 14,
                      padding: 10,
                      background: gift ? `${BUTTER}44` : 'transparent',
                      border: gift ? `1.5px dashed ${BUTTER}` : '1.5px dashed rgba(28,34,45,.18)',
                      transition: 'background .25s, border-color .25s',
                    }}
                   {...checkoutA11y.labelProps('childName')}>
                    اكتب اسم الطفل على الكارت (اختياري) 🎁
                    <input
                      type="text"
                      value={childName} {...checkoutA11y.fieldProps('childName')}
                      onChange={(e) => setChildName(e.target.value)}
                      placeholder="اسم الطفل كما يظهر على كارت الهدية"
                      style={{ marginTop: 5, width: '100%', padding: '11px 13px', borderRadius: 12, border: '1px solid rgba(28,34,45,.2)', background: '#fff', fontWeight: 700, fontSize: 16, color: NAVY, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' }}
                    />
                    {checkoutA11y.errorEl('childName')}
                  </label>
                </div>

                {/* Order summary */}
                <div style={{ marginTop: 16, borderRadius: 14, padding: 12, background: '#fff', border: '1px solid rgba(28,34,45,.12)', fontSize: 13, fontWeight: 700 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingBlock: 3 }}>
                    <span>{box.name}</span>
                    <span>{fmt(box.price)}</span>
                  </div>
                  {gift && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBlock: 3 }}>
                      <span>تغليف هدايا فاخر + كارت</span>
                      <span>+{fmt(NUMO_CONFIG.giftUpgradePrice)}</span>
                    </div>
                  )}
                  {payment === 'prepaid' && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBlock: 3, color: MINT, fontWeight: 800 }}>
                      <span>خصم الدفع المسبق 5%</span>
                      <span>−{fmt(prepaidSave)}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingBlock: 3 }}>
                    <span>الشحن</span>
                    <span style={{ color: MINT, fontWeight: 900 }}>مجاني</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed rgba(28,34,45,.2)', paddingTop: 8, marginTop: 6, fontWeight: 900, fontSize: 15 }}>
                    <span>الإجمالي</span>
                    <span><CountUp value={total} format={fmt} /> ج.م</span>
                  </div>
                </div>

                {/* Platform cart (if any) */}
                {cart.length > 0 && (
                  <div style={{ marginTop: 12, borderRadius: 14, padding: 12, background: 'rgba(255,255,255,.7)', border: '1px solid rgba(28,34,45,.12)' }}>
                    <p style={{ fontWeight: 900, fontSize: 12.5, margin: '0 0 8px' }}>
                      سلة التسوق ({cartCount} منتجات) — {fmt(cartSubtotal)}
                      {bundleResult.applied && bundleResult.label ? ` • ${bundleResult.label}` : ''}
                    </p>
                    {cart.map((item, i) => (
                      <div key={`${item.id}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBlock: 5 }}>
                        <span style={{ flex: 1, fontWeight: 700, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.name}
                        </span>
                        <button type="button" aria-label="تقليل الكمية" onClick={() => onUpdateQty(i, -1)} style={{ width: 26, height: 26, borderRadius: '50%', border: '1px solid rgba(28,34,45,.2)', background: '#fff', cursor: 'pointer', fontWeight: 900 }}>−</button>
                        <span style={{ fontWeight: 900, fontSize: 12, minWidth: 18, textAlign: 'center' }}>{item.quantity}</span>
                        <button type="button" aria-label="زيادة الكمية" onClick={() => onUpdateQty(i, 1)} style={{ width: 26, height: 26, borderRadius: '50%', border: '1px solid rgba(28,34,45,.2)', background: '#fff', cursor: 'pointer', fontWeight: 900 }}>+</button>
                        <button type="button" aria-label={st('حذف من السلة')} onClick={() => onRemoveFromCart(i)} style={{ width: 26, height: 26, borderRadius: '50%', border: '1px solid rgba(28,34,45,.2)', background: '#fff', cursor: 'pointer', color: CORAL }}>
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                    <p style={{ fontWeight: 700, fontSize: 12, color: SLATE, margin: '8px 0 0' }}>
                      الشحن: {shippingFee === 0 ? 'مجاني' : fmt(shippingFee)} • إجمالي السلة: {fmt(grandTotal)}
                      {freeShipThreshold !== undefined && grandTotal < freeShipThreshold
                        ? ` • أضف ${fmt(freeShipThreshold - grandTotal)} للشحن المجاني`
                        : ''}
                    </p>
                  </div>
                )}

                {formError && (
                  <p style={{ fontWeight: 900, fontSize: 12.5, color: '#D92D20', margin: '12px 0 0' }}>{formError}</p>
                )}
                <button
                  type="submit"
                  disabled={submitting || !codTurnstileReady}
                  style={{
                    width: '100%',
                    marginTop: 16,
                    border: 0,
                    borderRadius: 999,
                    padding: '15px 16px',
                    background: accent || CORAL,
                    color: onAccText || '#fff',
                    fontFamily: 'inherit',
                    fontWeight: 900,
                    fontSize: 14.5,
                    cursor: 'pointer',
                    boxShadow: `0 12px 26px -10px ${CORAL}`,
                    opacity: submitting ? 0.6 : 1,
                  }}
                >
                  {submitting ? 'جاري إرسال الطلب...' : `تأكيد الطلب الآن — ${fmt(total)} ج.م `}
                  <ArrowLeft size={16} style={{ verticalAlign: -3 }} />
                </button>
                <p style={{ fontWeight: 800, fontSize: 11.5, color: SLATE, textAlign: 'center', margin: '12px 0 0', lineHeight: 1.8 }}>
                  ✓ ألوان غير سامة EN71 • ✓ خشب زان طبيعي • ✓ معاينة قبل الاستلام
                </p>
              </form>
            )}
          </aside>
        </>
      )}
    </div>
  );
};
