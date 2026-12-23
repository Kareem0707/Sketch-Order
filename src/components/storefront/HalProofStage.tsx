// HalProofStage — حَل // HAL (smart home/kitchen gadgets).
// "Live Before/After Proof Stage" + swipeable proof card deck.
//
// The scrubber shows ONE scene photo per scenario; the BEFORE layer is
// the same photo with a CSS grime treatment (sepia + low saturation +
// dark vignette) so the drag genuinely wipes dirty → clean of the same
// scene. Scrub physics: pointer drag updates --split-pct / clip-path /
// divider position DIRECTLY via refs — zero React state per pixel.
// Keyboard (ArrowLeft/Right ±5%) uses state; click animates via rAF.
//
// PAYMENT (hard rule): no per-brand payment handle anywhere.
// Numbers: merchant's own live, synthetic demo display (M2). Prepaid (InstaPay / Vodafone
// Cash) = −5% via prepaidPrice(). The tenant order always records
// paymentMethod 'cash_on_delivery' (parent handles it); the prepaid
// choice + savings are recorded in the order's discountNote, and the
// receipt goes via WhatsApp after confirmation.

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  MessageCircle,
  Minus,
  Package,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import {
  HAL_CONFIG,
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
export interface HalProofStageProps {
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


const COBALT = '#1647FF';
const INK = '#16181D';
const MINT = '#00B87C';
const ALERT = '#E63946';
const CHALK = '#FAF9F6';

const GENERIC_SPECS = ['شحن USB-C', 'ضمان سنة', 'خامة متينة'];
const BRUSH_SPECS = ['400 لفة/دقيقة', 'مقاومة للماء IPX7', '7 رؤوس غيار'];

const clampSplit = (v: number) => Math.min(96, Math.max(4, Math.round(v)));

export const HalProofStage: React.FC<HalProofStageProps> = ({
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
  const isDesktop = layout === 'desktop';
  const accentColor = accent || COBALT;
  const fallbackProduct = products[0];
  const findProduct = useCallback(
    (id: string) => products.find((p) => p.id === id) ?? fallbackProduct,
    [products, fallbackProduct],
  );

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  // ---- gadget + scenario state -------------------------------------------
  const [gadgetIdx, setGadgetIdx] = useState(0);
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [scenarioVisible, setScenarioVisible] = useState(true);
  const gadget = HAL_CONFIG.gadgets[gadgetIdx] ?? HAL_CONFIG.gadgets[0];
  const scenario = gadget.scenarios[scenarioIdx] ?? gadget.scenarios[0];
  const gadgetProduct = findProduct(gadget.productId);
  const singlePrice = gadgetProduct?.price ?? HAL_CONFIG.singlePrice;
  const duoPrice = HAL_CONFIG.duoPrice;
  const duoSave = HAL_CONFIG.duoSave;

  // ---- split scrubber (refs only per pixel) -------------------------------
  const stageRef = useRef<HTMLDivElement | null>(null);
  const afterRef = useRef<HTMLDivElement | null>(null);
  const dividerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<HTMLButtonElement | null>(null);
  const splitRef = useRef(50);
  const draggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragMovedRef = useRef(false);
  const touchedRef = useRef(false);
  const demoRafRef = useRef<number | null>(null);
  const splitAnimRafRef = useRef<number | null>(null);
  const [splitPct, setSplitPct] = useState(50);
  const [hasScrubbed, setHasScrubbed] = useState(false);

  // Timers owned by this component (scenario fade / deck fling / copy).
  const timersRef = useRef<number[]>([]);
  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }, []);
  useEffect(
    () => () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      if (demoRafRef.current !== null) cancelAnimationFrame(demoRafRef.current);
      if (splitAnimRafRef.current !== null)
        cancelAnimationFrame(splitAnimRafRef.current);
    },
    [],
  );

  /** Apply a split value straight to the DOM (no React state). */
  const applySplit = useCallback((pct: number) => {
    const v = clampSplit(pct);
    splitRef.current = v;
    stageRef.current?.style.setProperty('--split-pct', `${v}%`);
    if (afterRef.current) {
      // RTL: the AFTER (clean) side is the LEFT — clip `v`% from the
      // right so the left (100 − v)% stays visible.
      afterRef.current.style.clipPath = `inset(0 ${v}% 0 0)`;
    }
    if (dividerRef.current) dividerRef.current.style.right = `${v}%`;
    if (handleRef.current) handleRef.current.style.right = `${v}%`;
  }, []);

  const splitFromClientX = useCallback(
    (clientX: number) => {
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0) return;
      // pct is measured from the RIGHT edge (RTL start).
      const pct = 100 - ((clientX - rect.left) / rect.width) * 100;
      applySplit(pct);
    },
    [applySplit],
  );

  const animateSplitTo = useCallback(
    (target: number) => {
      if (splitAnimRafRef.current !== null)
        cancelAnimationFrame(splitAnimRafRef.current);
      const from = splitRef.current;
      const to = clampSplit(target);
      if (reducedMotion || from === to) {
        applySplit(to);
        setSplitPct(to);
        return;
      }
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 260);
        const eased = 1 - Math.pow(1 - t, 3);
        applySplit(from + (to - from) * eased);
        if (t < 1) {
          splitAnimRafRef.current = requestAnimationFrame(tick);
        } else {
          setSplitPct(to);
        }
      };
      splitAnimRafRef.current = requestAnimationFrame(tick);
    },
    [applySplit, reducedMotion],
  );

  const cancelDemo = useCallback(() => {
    if (demoRafRef.current !== null) {
      cancelAnimationFrame(demoRafRef.current);
      demoRafRef.current = null;
    }
  }, []);

  // First-visit auto-demo: glide 50 → 68 → 34 → 50 over ~1,350ms, only
  // if the user hasn't touched the stage and motion is allowed.
  useEffect(() => {
    if (reducedMotion) return;
    const startTimer = window.setTimeout(() => {
      if (touchedRef.current) return;
      const keys: [number, number][] = [
        [0, 50],
        [450, 68],
        [900, 34],
        [1350, 50],
      ];
      const start = performance.now();
      const tick = (now: number) => {
        if (touchedRef.current) return;
        const elapsed = now - start;
        let i = 0;
        while (i < keys.length - 2 && elapsed > keys[i + 1][0]) i += 1;
        const [t0, v0] = keys[i];
        const [t1, v1] = keys[i + 1];
        const t = Math.min(1, Math.max(0, (elapsed - t0) / (t1 - t0)));
        applySplit(v0 + (v1 - v0) * t);
        if (elapsed < 1350) {
          demoRafRef.current = requestAnimationFrame(tick);
        } else {
          applySplit(50);
          setSplitPct(50);
        }
      };
      demoRafRef.current = requestAnimationFrame(tick);
    }, 500);
    return () => {
      window.clearTimeout(startTimer);
      cancelDemo();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    touchedRef.current = true;
    cancelDemo();
    setHasScrubbed(true);
    draggingRef.current = true;
    dragStartXRef.current = e.clientX;
    dragMovedRef.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    splitFromClientX(e.clientX);
  };
  const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    if (Math.abs(e.clientX - dragStartXRef.current) > 6)
      dragMovedRef.current = true;
    splitFromClientX(e.clientX);
  };
  const endStageDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setSplitPct(splitRef.current);
  };
  const onStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // A real drag already moved the split (click fires after pointerup);
    // only a clean click glides the split to the tapped x.
    if (dragMovedRef.current) {
      dragMovedRef.current = false;
      return;
    }
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0) return;
    const target = clampSplit(
      100 - ((e.clientX - rect.left) / rect.width) * 100,
    );
    setHasScrubbed(true);
    animateSplitTo(target);
  };

  const onHandleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setHasScrubbed(true);
    const delta = e.key === 'ArrowLeft' ? -5 : 5;
    const next = clampSplit(splitRef.current + delta);
    applySplit(next);
    setSplitPct(next);
  };

  const selectScenario = (idx: number) => {
    if (idx === scenarioIdx) return;
    setScenarioVisible(false);
    // Micro-wipe: handle sweeps 35% → 50% as the new pair fades in.
    applySplit(35);
    later(() => {
      setScenarioIdx(idx);
      setScenarioVisible(true);
      applySplit(50);
      setSplitPct(50);
    }, 180);
  };

  const selectGadget = (idx: number) => {
    if (idx === gadgetIdx) return;
    setGadgetIdx(idx);
    setScenarioIdx(0);
    setScenarioVisible(true);
    applySplit(50);
    setSplitPct(50);
    setCheckoutOpen(false);
  };

  // ---- proof deck ----------------------------------------------------------
  const [deckIdx, setDeckIdx] = useState(0);
  const frontCardRef = useRef<HTMLDivElement | null>(null);
  const deckDragRef = useRef<{
    startX: number;
    startT: number;
    offset: number;
    active: boolean;
  }>({ startX: 0, startT: 0, offset: 0, active: false });

  const deckOrder = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < 4; i += 1) out.push((deckIdx + i) % 4);
    return out;
  }, [deckIdx]);

  const cycleDeck = useCallback((dir: 1 | -1) => {
    setDeckIdx((v) => (v + dir + 4) % 4);
  }, []);

  // Reset the front card's inline transform after every cycle.
  useEffect(() => {
    const el = frontCardRef.current;
    if (!el) return;
    el.style.transition = 'none';
    el.style.transform = '';
    el.style.opacity = '';
  }, [deckIdx]);

  const onFrontPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, select, textarea')) return;
    deckDragRef.current = {
      startX: e.clientX,
      startT: performance.now(),
      offset: 0,
      active: true,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onFrontPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = deckDragRef.current;
    if (!d.active || !frontCardRef.current) return;
    d.offset = e.clientX - d.startX;
    frontCardRef.current.style.transition = 'none';
    frontCardRef.current.style.transform = `translateX(${d.offset}px) rotate(${
      d.offset * 0.04
    }deg)`;
  };
  const onFrontPointerUp = () => {
    const d = deckDragRef.current;
    if (!d.active || !frontCardRef.current) return;
    d.active = false;
    const dt = Math.max(1, performance.now() - d.startT);
    const velocity = Math.abs(d.offset) / (dt / 1000);
    const el = frontCardRef.current;
    if (Math.abs(d.offset) > 85 || velocity > 450) {
      const dir = d.offset > 0 ? 1 : -1;
      el.style.transition = 'transform 220ms ease, opacity 220ms ease';
      el.style.transform = `translateX(${dir * 340}px) rotate(${dir * 14}deg)`;
      el.style.opacity = '0';
      later(() => cycleDeck(1), 220);
    } else {
      el.style.transition = 'transform 200ms ease';
      el.style.transform = '';
    }
  };

  // ---- demo player (card 01) — fake 15s player, no real video -------------
  const [demoPlaying, setDemoPlaying] = useState(false);
  useEffect(() => {
    if (!demoPlaying) return;
    const id = window.setTimeout(() => setDemoPlaying(false), 15000);
    return () => window.clearTimeout(id);
  }, [demoPlaying]);

  // ---- checkout ------------------------------------------------------------
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [tier, setTier] = useState<'single' | 'duo'>('duo');
  const [payment, setPayment] = useState<'cod' | 'prepaid'>('cod');
  const [copyMethod, setCopyMethod] = useState<'insta' | 'vodafone'>(
    'insta',
  );
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(GOVERNORATES[0]);
  const [address, setAddress] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [doneId, setDoneId] = useState<string | null>(null);

  const baseTotal = tier === 'duo' ? duoPrice : singlePrice;
  const prepaidTotal = prepaidPrice(baseTotal, HAL_CONFIG.prepaidDiscountPct);
  const prepaidSave = baseTotal - prepaidTotal;
  const finalTotal = payment === 'prepaid' ? prepaidTotal : baseTotal;

  const copyNumber = async () => {
    const value =
      copyMethod === 'insta' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    later(() => setCopied(false), 1800);
  };

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const digits = phone.replace(/\D/g, '');
    if (!checkoutA11y.validate({ name, phone, address })) return;
    if (!name.trim() || digits.length < 10 || !address.trim()) {
      setFormError(
        'أكمل البيانات: الاسم بالكامل، رقم موبايل صحيح (10 أرقام على الأقل)، والعنوان بالتفصيل.',
      );
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const lines: CodLineInput[] =
        tier === 'duo'
          ? [
              {
                product: gadgetProduct,
                size: '',
                color: '',
                qty: 2,
                unitPrice: Math.round(duoPrice / 2),
              },
            ]
          : [
              {
                product: gadgetProduct,
                size: '',
                color: '',
                qty: 1,
                unitPrice: singlePrice,
              },
            ];
      const noteParts: string[] = [];
      if (tier === 'duo')
        noteParts.push(`عرض البيتين: خصم ${duoSave} ج.م`);
      if (payment === 'prepaid') {
        const methodLabel =
          copyMethod === 'insta' ? 'إنستا باي' : 'فودافون كاش';
        noteParts.push(
          `دفع مسبق ${methodLabel} (-5%): وفّر ${prepaidSave} ج.م — الإيصال واتساب`,
        );
      }
      const res = await onCodSubmit(
        {
          name: name.trim(),
          phone: phone.trim(),
          governorate,
          address: address.trim(),
        },
        {
          lines,
          total: finalTotal,
          discountNote:
            noteParts.length > 0 ? noteParts.join(' • ') : undefined,
        },
      );
      if (res.ok && res.orderId) setDoneId(res.orderId);
      else setFormError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
    } catch {
      setFormError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  const closeCheckout = () => {
    setCheckoutOpen(false);
    setDoneId(null);
  };

  const specPills =
    gadget.productId === 'hal-1'
      ? BRUSH_SPECS
      : gadgetProduct?.features?.slice(0, 3) ?? GENERIC_SPECS;

  const cartCount = cart.length;
  const freeShipAt = freeShipThreshold ?? HAL_CONFIG.freeShipThreshold;

  // ---- deck card bodies ----------------------------------------------------
  const deckTitles = [
    { num: '01', title: 'العرض والمواصفات', icon: <Zap className="w-4 h-4" /> },
    { num: '02', title: 'مقارنة سريعة', icon: <BadgeCheck className="w-4 h-4" /> },
    { num: '03', title: 'تقييمات موثّقة', icon: <Star className="w-4 h-4" /> },
    { num: '04', title: 'محتويات العلبة', icon: <Package className="w-4 h-4" /> },
  ];

  const renderDeckCard = (cardIdx: number) => {
    const meta = deckTitles[cardIdx];
    return (
      <div className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          <span
            className="w-7 h-7 rounded-full grid place-items-center text-[11px] font-black text-white shrink-0"
            style={{ backgroundColor: accentColor }}
          >
            {meta.num}
          </span>
          <span className="font-black text-sm flex items-center gap-1.5">
            {meta.icon}
            {meta.title}
          </span>
        </div>
        {cardIdx === 0 && (
          <>
            <SmartStoreImage decoding="async"
              src={gadgetProduct.imageUrl}
              alt={gadgetProduct.name}
              className="w-full h-36 object-cover rounded-2xl"
              loading="lazy"
            />
            <p className="font-black text-sm leading-snug">
              {gadgetProduct.name}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {specPills.map((s) => (
                <span
                  key={s}
                  className="px-2.5 py-1 rounded-full text-[11px] font-black"
                  style={{ backgroundColor: '#1647FF14', color: COBALT }}
                >
                  {s}
                </span>
              ))}
            </div>
            {/* Fake 15s demo player — animated progress only, no video. */}
            <div
              className="rounded-2xl p-3 space-y-2"
              style={{ backgroundColor: '#16181D', color: '#FAF9F6' }}
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDemoPlaying((v) => !v)}
                  aria-label={demoPlaying ? 'إيقاف العرض' : 'تشغيل العرض'}
                  className="w-9 h-9 rounded-full grid place-items-center shrink-0 text-white transition-transform active:scale-90"
                  style={{ backgroundColor: COBALT }}
                >
                  {demoPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 mr-[-2px]" />
                  )}
                </button>
                <div className="min-w-0">
                  <p className="text-xs font-black">شوفها بتشتغل في 15 ثانية</p>
                  <p className="text-[11px] font-bold opacity-60 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    عرض توضيحي سريع — بدون فيديو
                  </p>
                </div>
              </div>
              <div className="h-1.5 rounded-full bg-white/20 overflow-hidden">
                <div
                  key={demoPlaying ? 'playing' : 'idle'}
                  className="hal-anim h-full rounded-full"
                  style={{
                    backgroundColor: MINT,
                    width: demoPlaying ? '100%' : '0%',
                    transition: demoPlaying
                      ? 'width 15000ms linear'
                      : 'width 200ms ease',
                  }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => onAddToCart(gadgetProduct)}
              className="w-full py-2.5 rounded-full border-2 font-black text-xs transition-transform active:scale-95"
              style={{ borderColor: accentColor, color: accentColor }}
            >
              أضف {gadget.tabLabel} للسلة — {formatPrice(singlePrice)}
            </button>
          </>
        )}
        {cardIdx === 1 && (
          <div className="space-y-3">
            <div
              className="rounded-2xl p-3 space-y-2 border"
              style={{ borderColor: `${MINT}55`, backgroundColor: `${MINT}0D` }}
            >
              <p className="font-black text-sm" style={{ color: MINT }}>
                حَل برو 7×1
              </p>
              {[
                '15 ثانية بدون فرك',
                '7 رؤوس لكل الأسطح',
                'شحن يدوم 90 دقيقة',
              ].map((t) => (
                <p key={t} className="text-xs font-bold flex items-start gap-1.5">
                  <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: MINT }} />
                  {t}
                </p>
              ))}
            </div>
            <div
              className="rounded-2xl p-3 space-y-2 border"
              style={{ borderColor: `${ALERT}44`, backgroundColor: `${ALERT}0D` }}
            >
              <p className="font-black text-sm" style={{ color: ALERT }}>
                التنظيف التقليدي
              </p>
              {[
                '20 دقيقة ومجهود للظهر',
                'مواد كيماوية مضرة',
                'نتائج غير متساوية',
              ].map((t) => (
                <p key={t} className="text-xs font-bold flex items-start gap-1.5">
                  <X className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: ALERT }} />
                  {t}
                </p>
              ))}
            </div>
          </div>
        )}
        {cardIdx === 2 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 font-black text-lg">
                <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
                {HAL_CONFIG.rating}
              </span>
              <span className="text-xs font-bold opacity-70">
                من {HAL_CONFIG.verifiedCount} تقييم موثّق
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-black text-white flex items-center gap-1"
                style={{ backgroundColor: MINT }}
              >
                <BadgeCheck className="w-3 h-3" />
                موثّقة
              </span>
            </div>
            {HAL_CONFIG.reviews.map((r) => (
              <figure
                key={r.name}
                className="rounded-2xl border border-black/10 p-3 space-y-1"
              >
                <blockquote className="text-xs font-bold leading-relaxed">
                  “{r.quote}”
                </blockquote>
                <figcaption className="text-[11px] font-black opacity-70 flex items-center gap-2">
                  {r.name} • {r.city}
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px]"
                    style={{ backgroundColor: '#1647FF14', color: COBALT }}
                  >
                    {r.tag}
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
        {cardIdx === 3 && (
          <div className="space-y-2">
            {HAL_CONFIG.boxItems.map((item, i) => (
              <p
                key={item}
                className="flex items-start gap-2 text-xs font-bold rounded-xl border border-black/10 px-3 py-2.5"
              >
                <span
                  className="w-5 h-5 rounded-full grid place-items-center text-[10px] font-black text-white shrink-0"
                  style={{ backgroundColor: accentColor }}
                >
                  {i + 1}
                </span>
                {item}
              </p>
            ))}
            <p
              className="flex items-center gap-2 text-xs font-black rounded-xl px-3 py-2.5"
              style={{ backgroundColor: `${MINT}14`, color: MINT }}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              {HAL_CONFIG.warrantyBadge}
            </p>
          </div>
        )}
      </div>
    );
  };

  // ---- proof stage ---------------------------------------------------------
  const proofStage = (
    <section className="space-y-3 min-w-0">
      <div
        className="flex items-center justify-between gap-2 px-3 py-2 rounded-full text-[11px] font-black"
        style={{ backgroundColor: '#16181D', color: '#FAF9F6' }}
      >
        <span className="flex items-center gap-1.5">
          <Zap className="w-3.5 h-3.5" style={{ color: '#7DA2FF' }} />
          مسرح الاختبار الحي — قبل / بعد
        </span>
        <span className="font-mono opacity-80" dir="ltr">
          {scenario.testCode}
        </span>
      </div>

      <div
        ref={stageRef}
        role="group"
        aria-label="مقارنة قبل وبعد — اسحب للمقارنة"
        className="hal-anim relative w-full select-none rounded-2xl overflow-hidden shadow-xl cursor-ew-resize"
        style={
          {
            '--split-pct': '50%',
            aspectRatio: isDesktop ? '16 / 10' : '4 / 3',
            touchAction: 'pan-y',
          } as React.CSSProperties
        }
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={endStageDrag}
        onPointerCancel={endStageDrag}
        onClick={onStageClick}
      >
        {/* BEFORE (bottom layer, grime-treated same photo) + AFTER (top, clipped) */}
        <div
          className="hal-anim absolute inset-0 transition-opacity duration-[180ms]"
          style={{ opacity: scenarioVisible ? 1 : 0 }}
        >
          <SmartStoreImage
            src={scenario.img}
            alt={`قبل — ${scenario.labelAr}`}
            className="absolute inset-0 w-full h-full object-cover"
            style={{
              filter: 'sepia(0.6) saturate(0.35) brightness(0.82)',
            }}
            draggable={false}
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,0.55) 100%)',
            }}
          />
          <div
            ref={afterRef}
            className="absolute inset-0"
            style={{ clipPath: 'inset(0 50% 0 0)' }}
          >
            <SmartStoreImage
              src={scenario.img}
              alt={`بعد — ${scenario.labelAr}`}
              className="absolute inset-0 w-full h-full object-cover"
              draggable={false}
            />
          </div>
          <span
            className="absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-black text-white shadow"
            style={{ backgroundColor: ALERT }}
          >
            قبل ✕
          </span>
          <span
            className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-black text-white shadow"
            style={{ backgroundColor: MINT }}
          >
            بعد ✓
          </span>
        </div>

        {/* Divider + handle (positioned by refs, not by React state). */}
        <div
          ref={dividerRef}
          className="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_12px_rgba(0,0,0,0.5)] pointer-events-none"
          style={{ right: '50%' }}
        />
        <button
          ref={handleRef}
          type="button"
          role="slider"
          aria-label="مقارنة قبل وبعد"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(splitPct)}
          aria-valuetext={`${Math.round(splitPct)}٪`}
          onKeyDown={onHandleKeyDown}
          className="absolute top-1/2 -translate-y-1/2 translate-x-1/2 w-12 h-12 rounded-full grid place-items-center text-sm font-black shadow-xl cursor-ew-resize focus:outline-none focus:ring-2 focus:ring-white"
          style={{
            right: '50%',
            backgroundColor: 'rgba(250,249,246,0.85)',
            backdropFilter: 'blur(8px)',
            color: INK,
            border: '1px solid rgba(255,255,255,0.7)',
          }}
        >
          ◄ ►
        </button>

        <span
          className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[11px] font-black text-white transition-opacity duration-300 pointer-events-none"
          style={{
            backgroundColor: 'rgba(22,24,29,0.65)',
            backdropFilter: 'blur(6px)',
            opacity: hasScrubbed ? 0 : 1,
          }}
        >
          اسحب للمقارنة
        </span>
      </div>

      {/* Scenario pills */}
      <div className="flex flex-wrap gap-2">
        {gadget.scenarios.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => selectScenario(i)}
            className="px-3.5 py-2 rounded-full text-xs font-black transition-all active:scale-95"
            style={
              i === scenarioIdx
                ? { backgroundColor: accentColor, color: onAccText }
                : {
                    backgroundColor: 'rgba(250,249,246,0.7)',
                    color: INK,
                    border: '1px solid rgba(22,24,29,0.15)',
                  }
            }
          >
            {s.labelAr}
          </button>
        ))}
      </div>
    </section>
  );

  // ---- proof deck + quick-buy dock -----------------------------------------
  const proofDeck = (
    <section className="space-y-3 min-w-0">
      <div className="relative pt-7" style={{ height: isDesktop ? 500 : 520 }}>
        {deckOrder.slice(0, 3).map((cardIdx, offset) => {
          const isFront = offset === 0;
          const z = 30 - offset * 10;
          const translateY = isFront ? 0 : -14 * offset;
          const scale = isFront ? 1 : 1 - 0.05 * offset;
          const card = (
            <div
              className="p-4 space-y-3"
              onClick={
                isFront
                  ? undefined
                  : () => setDeckIdx(cardIdx)
              }
              role={isFront ? undefined : 'button'}
              aria-label={
                isFront
                  ? undefined
                  : `عرض بطاقة ${deckTitles[cardIdx].title}`
              }
            >
              <div className="flex items-center gap-2 cursor-pointer">
                <span
                  className="w-7 h-7 rounded-full grid place-items-center text-[11px] font-black text-white shrink-0"
                  style={{ backgroundColor: accentColor }}
                >
                  {deckTitles[cardIdx].num}
                </span>
                <span className="font-black text-sm flex items-center gap-1.5">
                  {deckTitles[cardIdx].icon}
                  {deckTitles[cardIdx].title}
                </span>
                {!isFront && (
                  <span className="mr-auto text-[11px] font-black opacity-50">
                    اضغط للعرض
                  </span>
                )}
              </div>
              {isFront && renderDeckCard(cardIdx)}
            </div>
          );
          if (isFront) {
            return (
              <div
                key={cardIdx}
                ref={frontCardRef}
                className="hal-anim absolute left-0 right-0 top-7 bottom-0 rounded-3xl overflow-y-auto shadow-xl cursor-grab active:cursor-grabbing"
                style={{
                  zIndex: z,
                  backgroundColor: CHALK,
                  backdropFilter: 'blur(12px)',
                  border: '1px solid rgba(22,24,29,0.08)',
                  transform: 'translateY(0px) scale(1)',
                }}
                onPointerDown={onFrontPointerDown}
                onPointerMove={onFrontPointerMove}
                onPointerUp={onFrontPointerUp}
                onPointerCancel={onFrontPointerUp}
              >
                {card}
              </div>
            );
          }
          return (
            <div
              key={cardIdx}
              className="absolute left-0 right-0 top-7 bottom-0 rounded-3xl overflow-hidden shadow-lg"
              style={{
                zIndex: z,
                backgroundColor: CHALK,
                border: '1px solid rgba(22,24,29,0.08)',
                transform: `translateY(${translateY}px) scale(${scale})`,
                transformOrigin: 'top center',
                opacity: 0.95,
              }}
            >
              {card}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => cycleDeck(-1)}
            aria-label="البطاقة السابقة"
            className="w-8 h-8 rounded-full grid place-items-center border border-black/15 bg-white/60 transition-transform active:scale-90"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => cycleDeck(1)}
            aria-label="البطاقة التالية"
            className="w-8 h-8 rounded-full grid place-items-center border border-black/15 bg-white/60 transition-transform active:scale-90"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
        <span className="text-xs font-black opacity-60 font-mono" dir="ltr">
          0{deckIdx + 1} / 04
        </span>
      </div>
    </section>
  );

  const quickBuyDock = (
    <section
      className="rounded-3xl p-4 space-y-3 shadow-xl"
      style={{
        backgroundColor: 'rgba(250,249,246,0.85)',
        backdropFilter: 'blur(12px)',
        border: '1px solid rgba(22,24,29,0.08)',
      }}
    >
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-bold opacity-50 line-through">
          {formatPrice(1050)}
        </span>
        <span className="text-2xl font-black">
          <CountUp value={singlePrice} format={formatPrice} />
        </span>
        <span
          className="px-2.5 py-1 rounded-full text-[11px] font-black text-white"
          style={{ backgroundColor: MINT }}
        >
          وفر {duoSave} ج.م على القطعتين
        </span>
      </div>
      <button
        type="button"
        onClick={() => {
          setTier('duo');
          setCheckoutOpen(true);
        }}
        className="w-full py-3.5 rounded-full text-white font-black text-sm shadow-lg transition-transform active:scale-[0.98] flex items-center justify-center gap-2"
        style={{ backgroundColor: accentColor, color: onAccText }}
      >
        اطلب الآن — COD أو إنستا باي (-5%)
        <ArrowLeft className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => onAddToCart(gadgetProduct)}
        className="w-full py-2.5 rounded-full border-2 font-black text-xs transition-transform active:scale-95"
        style={{ borderColor: accentColor, color: accentColor }}
      >
        أضف للسلة — {formatPrice(singlePrice)}
      </button>
      <p className="text-[11px] font-bold opacity-70 text-center leading-relaxed">
        ✓ معاينة قبل الدفع • ✓ ضمان استبدال سنة • ✓ شحن 48 ساعة
      </p>
    </section>
  );

  // ---- checkout drawer (shared body) ---------------------------------------
  const checkoutBody = doneId ? (
    <div className="p-5 text-center space-y-3">
      <span
        className="w-14 h-14 rounded-full grid place-items-center mx-auto text-white"
        style={{ backgroundColor: MINT }}
      >
        <Check className="w-7 h-7" />
      </span>
      <p className="font-black text-lg">تم استلام طلبك بنجاح</p>
      <p className="text-sm font-bold opacity-70">رقم الطلب: {doneId}</p>
      <p className="text-xs font-bold opacity-70 leading-relaxed">
        متجر {storeName} — هنتواصل معاك للتأكيد.
        {payment === 'prepaid'
          ? ' أرسل إيصال التحويل على واتساب لإتمام طلبك.'
          : ' الدفع عند الاستلام.'}
      </p>
      <a
        href={whatsappHref(`طلب ${doneId} من متجر ${storeName} — إيصال الدفع`)}
        target="_blank"
        rel="noreferrer"
        className="w-full py-3 rounded-full text-white font-black text-sm flex items-center justify-center gap-2"
        style={{ backgroundColor: MINT }}
      >
        <MessageCircle className="w-4 h-4" />
        إرسال الإيصال واتساب
      </a>
      <button
        type="button"
        onClick={closeCheckout}
        className="w-full py-3 rounded-full border-2 font-black text-sm"
        style={{ borderColor: accentColor, color: accentColor }}
      >
        متابعة التسوق
      </button>
    </div>
  ) : (
    <form noValidate onSubmit={submitOrder} className="p-4 space-y-4">
      <div className="flex items-start gap-3">
        <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async"
          src={gadgetProduct.imageUrl}
          alt={gadgetProduct.name}
          className="w-14 h-14 rounded-2xl object-cover shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="font-black text-sm leading-snug">
            إتمام الطلب السريع — {gadgetProduct.name}
          </p>
          <p className="text-[11px] font-bold opacity-60">
            متجر {storeName} • {gadget.tabLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={closeCheckout}
          aria-label={st('إغلاق')}
          className="w-8 h-8 rounded-full grid place-items-center bg-black/5 shrink-0 transition-transform active:scale-90"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 2-tier bundle cards */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setTier('single')}
          className="rounded-2xl border-2 p-3 text-right transition-all active:scale-[0.98]"
          style={
            tier === 'single'
              ? { borderColor: accentColor, backgroundColor: `${accentColor}0D` }
              : { borderColor: 'rgba(22,24,29,0.15)' }
          }
        >
          <p className="text-xs font-black">قطعة واحدة</p>
          <p className="text-lg font-black">{formatPrice(singlePrice)}</p>
          <p className="text-[11px] font-bold opacity-60">الدفع عند الاستلام</p>
        </button>
        <button
          type="button"
          onClick={() => setTier('duo')}
          className="rounded-2xl border-2 p-3 text-right transition-all active:scale-[0.98] relative"
          style={
            tier === 'duo'
              ? { borderColor: accentColor, backgroundColor: `${accentColor}0D` }
              : { borderColor: 'rgba(22,24,29,0.15)' }
          }
        >
          <span
            className="absolute -top-2.5 right-2 px-2 py-0.5 rounded-full text-[10px] font-black text-white"
            style={{ backgroundColor: MINT }}
          >
            الأكثر طلباً • وفر {duoSave} ج.م
          </span>
          <p className="text-xs font-black">قطعتين</p>
          <p className="text-lg font-black">
            {formatPrice(duoPrice)}{' '}
            <span className="text-xs font-bold opacity-50 line-through">
              {formatPrice(singlePrice * 2)}
            </span>
          </p>
          <p className="text-[11px] font-bold" style={{ color: MINT }}>
            شحن مجاني
          </p>
        </button>
      </div>

      {/* Payment switcher */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setPayment('cod')}
            className="rounded-2xl border-2 p-3 text-right transition-all active:scale-[0.98]"
            style={
              payment === 'cod'
                ? { borderColor: accentColor, backgroundColor: `${accentColor}0D` }
                : { borderColor: 'rgba(22,24,29,0.15)' }
            }
          >
            <p className="text-xs font-black">الدفع عند الاستلام</p>
            <p className="text-base font-black">
              <CountUp value={baseTotal} format={formatPrice} />
            </p>
          </button>
          <button
            type="button"
            onClick={() => setPayment('prepaid')}
            className="rounded-2xl border-2 p-3 text-right transition-all active:scale-[0.98]"
            style={
              payment === 'prepaid'
                ? { borderColor: accentColor, backgroundColor: `${accentColor}0D` }
                : { borderColor: 'rgba(22,24,29,0.15)' }
            }
          >
            <p className="text-xs font-black">إنستا باي / فودافون كاش</p>
            <p className="text-base font-black">
              <CountUp value={prepaidTotal} format={formatPrice} />
            </p>
            <p className="text-[11px] font-bold" style={{ color: MINT }}>
              وفر {prepaidSave} ج.م إضافية + أولوية شحن
            </p>
          </button>
        </div>

        {payment === 'prepaid' && (
          <div
            className="rounded-2xl border p-3 space-y-2"
            style={{ borderColor: `${COBALT}44`, backgroundColor: `${COBALT}08` }}
          >
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'insta', label: 'إنستا باي' },
                  { id: 'vodafone', label: 'فودافون كاش' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCopyMethod(m.id)}
                  className="py-2 rounded-full text-xs font-black transition-all active:scale-95"
                  style={
                    copyMethod === m.id
                      ? { backgroundColor: accentColor, color: onAccText }
                      : { backgroundColor: 'rgba(22,24,29,0.08)' }
                  }
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span
                className="flex-1 text-center font-black text-base tracking-widest"
                dir="ltr"
              >
                {copyMethod === 'insta'
                  ? INSTAPAY_NUMBER
                  : VODAFONE_CASH_NUMBER}
              </span>
              <button
                type="button"
                onClick={copyNumber}
                className="px-3 py-2 rounded-full text-xs font-black text-white flex items-center gap-1 transition-transform active:scale-95"
                style={{ backgroundColor: copied ? MINT : COBALT }}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'تم النسخ ✓' : 'نسخ'}
              </button>
            </div>
            <p className="text-[11px] font-bold opacity-70 text-center">
              حوّل {formatPrice(prepaidTotal)} على{' '}
              {copyMethod === 'insta' ? 'إنستا باي' : 'فودافون كاش'} — أو أرسل
              الإيصال واتساب بعد الطلب
            </p>
          </div>
        )}
      </div>

      {/* Mini cart (shared platform cart), when it holds anything. */}
      {cart.length > 0 && (
        <div className="rounded-2xl border border-black/10 p-3 space-y-2">
          <p className="text-xs font-black flex items-center gap-1.5">
            <ShoppingBag className="w-3.5 h-3.5" />
            سلة التسوق ({cart.length})
          </p>
          {cart.map((item, i) => (
            <div key={`${item.id}-${i}`} className="flex items-center gap-2 text-xs font-bold">
              <span className="flex-1 min-w-0 truncate">{item.name}</span>
              <span className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label="تقليل الكمية"
                  onClick={() => onUpdateQty(i, -1)}
                  className="w-6 h-6 rounded-full grid place-items-center bg-black/5 active:scale-90"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-5 text-center">{item.quantity}</span>
                <button
                  type="button"
                  aria-label="زيادة الكمية"
                  onClick={() => onUpdateQty(i, 1)}
                  className="w-6 h-6 rounded-full grid place-items-center bg-black/5 active:scale-90"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </span>
              <span className="shrink-0">{formatPrice(item.price * item.quantity)}</span>
              <button
                type="button"
                aria-label={st('حذف من السلة')}
                onClick={() => onRemoveFromCart(i)}
                className="w-6 h-6 rounded-full grid place-items-center bg-black/5 active:scale-90 shrink-0"
              >
                <Trash2 className="w-3 h-3" style={{ color: ALERT }} />
              </button>
            </div>
          ))}
          {bundleResult.applied && bundleResult.label && (
            <p className="text-[11px] font-black" style={{ color: MINT }}>
              {bundleResult.label} — وفّرت {formatPrice(bundleResult.discount)}
            </p>
          )}
          <div className="flex items-center justify-between text-xs font-bold border-t border-black/10 pt-2">
            <span className="opacity-70">
              المجموع الفرعي {formatPrice(cartSubtotal)} + الشحن{' '}
              {shippingFee === 0 ? 'مجاني' : formatPrice(shippingFee)}
            </span>
            <span className="font-black">الإجمالي ({currency}): {formatPrice(grandTotal)}</span>
          </div>
          <p className="text-[11px] font-bold opacity-60 flex items-center gap-1">
            <Truck className="w-3.5 h-3.5" />
            الشحن مجاني للطلبات فوق {formatPrice(freeShipAt)}
          </p>
        </div>
      )}

      {/* 1-step form */}
      <div className="space-y-2">
        <label className="block text-xs font-bold" {...checkoutA11y.labelProps('name')}>
          الاسم بالكامل
          <input
            type="text"
            required
            value={name} {...checkoutA11y.fieldProps('name')}
            onChange={(e) => setName(e.target.value)}
            placeholder="ادخل اسمك بالكامل"
            className="mt-1 w-full p-2.5 rounded-xl border border-black/20 bg-inherit font-bold"
          />
          {checkoutA11y.errorEl('name')}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs font-bold" {...checkoutA11y.labelProps('phone')}>
            رقم الموبايل (واتساب)
            <input
              type="tel"
              required
              value={phone} {...checkoutA11y.fieldProps('phone')}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01xxxxxxxxx"
              dir="ltr"
              className="mt-1 w-full p-2.5 rounded-xl border border-black/20 bg-inherit font-bold text-left"
            />
            {checkoutA11y.errorEl('phone')}
          </label>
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
              className="mt-1 w-full p-2.5 rounded-xl border border-black/20 bg-inherit font-bold"
            />
          </label>
        </div>
        <label className="block text-xs font-bold" {...checkoutA11y.labelProps('address')}>
          العنوان بالتفصيل
          <input
            type="text"
            required
            value={address} {...checkoutA11y.fieldProps('address')}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="اسم الشارع، رقم المبنى، الشقة"
            className="mt-1 w-full p-2.5 rounded-xl border border-black/20 bg-inherit font-bold"
          />
          {checkoutA11y.errorEl('address')}
        </label>
      </div>

      {formError && (
        <p className="text-xs font-black" style={{ color: ALERT }}>
          {formError}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting || !codTurnstileReady}
        className="w-full py-3.5 rounded-full text-white font-black text-sm shadow-lg transition-transform active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
        style={{ backgroundColor: accentColor, color: onAccText }}
      >
        {submitting ? (
          'جاري إرسال الطلب...'
        ) : (
          <>
            تأكيد الطلب الآن — <CountUp value={finalTotal} format={formatPrice} />
            <ArrowLeft className="w-4 h-4" />
          </>
        )}
      </button>
      <p className="text-[11px] font-bold opacity-60 text-center flex items-center justify-center gap-1">
        <ShieldCheck className="w-3.5 h-3.5" />
        معاينة قبل الدفع • ضمان استبدال سنة • شحن 48 ساعة
      </p>
    </form>
  );

  const checkoutPanel = (
    <section
      className="rounded-3xl shadow-xl overflow-y-auto"
      style={{
        backgroundColor: 'rgba(250,249,246,0.92)',
        backdropFilter: 'blur(14px)',
        border: '1px solid rgba(22,24,29,0.08)',
        maxHeight: isDesktop ? 760 : undefined,
      }}
    >
      {checkoutBody}
    </section>
  );

  // ---- root ------------------------------------------------------------------
  return (
    <div
      dir="rtl"
      className="hal-root w-full max-w-full overflow-x-clip"
      style={{ backgroundColor: '#EFECE6', color: INK }}
    >
      <style>{`@media (prefers-reduced-motion: reduce){.hal-root .hal-anim{transition:none!important}}`}</style>

      {/* Floating liquid-glass header */}
      <header
        className="sticky top-2 z-40 mx-2 mt-2 rounded-3xl px-3 py-2.5 shadow-lg"
        style={{
          backgroundColor: 'rgba(250,249,246,0.82)',
          backdropFilter: 'blur(14px)',
          border: '1px solid rgba(22,24,29,0.08)',
        }}
      >
        <div className="flex items-center gap-2">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              aria-label="رجوع"
              className="w-8 h-8 rounded-full grid place-items-center bg-black/5 shrink-0 transition-transform active:scale-90"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
          <MerchantLogoMark size={34} />
          <div className="min-w-0 flex-1" data-paradigm-wordmark>
            <p className="font-black text-lg leading-none flex items-center gap-1.5">
              حَل
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: COBALT }}
              />
              <span className="font-mono text-sm tracking-widest" dir="ltr">
                HAL
              </span>
            </p>
            <p className="text-[11px] font-bold opacity-60 mt-1">
              أدوات ذكية تحل مشاكل بيتك • {storeName}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCheckoutOpen(true)}
            aria-label={st('السلة وإتمام الطلب')}
            className="relative px-3.5 py-2 rounded-full text-xs font-black text-white flex items-center gap-1.5 transition-transform active:scale-95 shrink-0"
            style={{ backgroundColor: INK }}
          >
            <ShoppingBag className="w-4 h-4" />
            السلة
            {cartCount > 0 && (
              <span
                className="min-w-5 h-5 px-1 rounded-full grid place-items-center text-[11px] font-black text-white"
                style={{ backgroundColor: COBALT }}
              >
                {cartCount}
              </span>
            )}
          </button>
        </div>

        {/* Gadget tabs */}
        <div
          className="flex gap-1.5 mt-2.5 overflow-x-auto"
          style={{ scrollbarWidth: 'none' }}
        >
          {HAL_CONFIG.gadgets.map((g, i) => (
            <button
              key={g.productId}
              type="button"
              onClick={() => selectGadget(i)}
              className="px-3.5 py-2 rounded-full text-xs font-black whitespace-nowrap transition-all active:scale-95 shrink-0"
              style={
                i === gadgetIdx
                  ? { backgroundColor: '#181A1F', color: '#FAF9F6' }
                  : {
                      backgroundColor: 'rgba(22,24,29,0.06)',
                      color: INK,
                    }
              }
            >
              {g.tabLabel}
            </button>
          ))}
        </div>
      </header>

      {/* Main: desktop 2-col (proof right ~58% / deck left ~38%), mobile stacked */}
      <main
        className="grid gap-4 p-3 w-full max-w-[1380px] mx-auto items-start"
        style={
          isDesktop
            ? { gridTemplateColumns: '58% 38%', justifyContent: 'space-between' }
            : { gridTemplateColumns: '1fr' }
        }
      >
        {proofStage}
        {checkoutOpen && isDesktop ? (
          checkoutPanel
        ) : (
          <div className="space-y-4 min-w-0">
            {proofDeck}
            {quickBuyDock}
          </div>
        )}
      </main>

      {/* Mobile checkout: bottom sheet */}
      {checkoutOpen && !isDesktop && (
        <div className="fixed inset-0 z-50 flex items-end" role="dialog" aria-modal="true" aria-label="إتمام الطلب">
          <button
            type="button"
            aria-label={st('إغلاق')}
            onClick={closeCheckout}
            className="absolute inset-0 bg-black/50"
          />
          <div
            className="relative w-full max-h-[92vh] overflow-y-auto rounded-t-3xl shadow-2xl"
            style={{
              backgroundColor: 'rgba(250,249,246,0.97)',
              backdropFilter: 'blur(14px)',
            }}
          >
            <div className="w-10 h-1.5 rounded-full bg-black/20 mx-auto mt-2.5" />
            {checkoutBody}
          </div>
        </div>
      )}

      <footer className="px-4 pb-6 pt-1 text-center text-[11px] font-bold opacity-50">
        حَل // HAL — أدوات ذكية تحل مشاكل بيتك • {storeName}
      </footer>
    </div>
  );
};
