// RiwaqRibbons — رِواق // RIWAQ (kinetic architectural ribbons homeware).
//
// "متجر الأدوات المنزلية المعمارية": four horizontal ribbon sections
// (01 lighting / 02 ceramics / 03 textiles / 04 art) scroll kinetically
// in alternating directions — a living architectural frieze above a
// static grid of the remaining furniture pieces. Hero: the LUNA 01
// marble-bronze table lamp with a pair bundle (2 × 2,450 = 4,900 → 4,450,
// save 450) and prepaid −5% via prepaidPrice() (single 2,450 → 2,327;
// pair 4,450 → 4,227). Order lines follow the Nasaq exact-split
// pattern (splitTotal below): the pair's lines used to carry list
// prices (2 × 2,450 = 4,900) while the charged total was 4,450 /
// 4,227 — now they split the charged total exactly (COD 2,225 +
// 2,225; prepaid 2,114 + 2,113); a single is one line at the charged
// price. Savings travel in the discountNote. Checkout is the shared 1-step COD quick-order;
// the tenant order always records paymentMethod 'cash_on_delivery'
// (the parent handles it); the prepaid choice + savings travel in the
// order's discountNote, and the receipt is sent via WhatsApp after
// confirmation. The cart drawer checks out the whole cart the same way.
//
// PAYMENT (hard rule — read before touching): NEVER use a per-brand
// handle. Numbers come from useStoreContactNumbers(): the
// merchant's own in a live store, synthetic 01000000000 display +
// WhatsApp intercept in demo (Stage 2 M2).
//
// PHOTOS: only product.imageUrl from props.products — no external URLs.
// Ribbon grouping: explicit products by their ribbon category; pool
// top-up products (all category 'الأثاث والديكور') are routed into a
// ribbon by name keyword (مصباح → lighting, مزهرية/أصيص → ceramics,
// منحوتة/لوحة → art); whatever is left (chairs / sofas / tables) is
// shown in the static "قطع أثاث مختارة" grid below the ribbons, so all
// 20 products are reachable. No BundleRule covers the pair deal —
// like Hal's duo, the pair math is owned by this component.

import React, { useMemo, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import {
  Armchair,
  BadgeCheck,
  Check,
  Coffee,
  Copy,
  Frame,
  Lamp,
  Layers,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { deriveActiveCategories } from '../../lib/activeCategories';
import {
  RIWAQ_CONFIG,
  prepaidPrice,
  type BundleResult,
} from '../templateFeatures';
import {
  CodQuickOrder,
  type CodFields,
  type CodLineInput,
  type CodOrder,
  type CodSubmitResult,
} from './CodQuickOrder';
import { CountUp } from './CountUp';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface RiwaqRibbonsProps {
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


/** Brand palette — matches the 'riwaq' color scheme (bronze on paper). */
const INK = '#221C15';
const MUTED = '#7A6F60';
const PAPER = '#F4EEE3';
const CARD = '#FFFDF8';
const BRONZE = '#A67C37';

const RIBBON_ICONS: Record<
  string,
  React.ComponentType<{ className?: string; style?: React.CSSProperties }>
> = {
  lighting: Lamp,
  ceramics: Coffee,
  textiles: Layers,
  art: Frame,
};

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

export const RiwaqRibbons: React.FC<RiwaqRibbonsProps> = (props) => {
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
    bundleResult,
    cartSubtotal,
    shippingFee,
    grandTotal,
    freeShipThreshold,
    onCodSubmit,
    storeName,
    onBackToHome,
  } = props;
  const isMobile = layout === 'mobile';

  // --- state (all hooks at the top) ---
  const [pairOn, setPairOn] = useState(true);
  const [payment, setPayment] = useState<'cod' | 'prepaid'>('cod');
  const [prepaidMethod, setPrepaidMethod] = useState<'instapay' | 'vodafone'>('instapay');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  // --- product lookups ---
  const byId = useMemo(() => {
    const map = new Map<string, CustomProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);
  const hero = useMemo(
    () => byId.get(RIWAQ_CONFIG.heroProductId) ?? products[0],
    [byId, products],
  );

  /** Ribbon groups: explicit category first, pool items by name
   *  keyword; empty native ribbons never render. Adapted catalogs
   *  (no native ribbon matches) derive groups from the actual
   *  product categories instead (Task A zero empty grids). */
  const ribbonGroups = useMemo(() => {
    const native = RIWAQ_CONFIG.ribbons
      .map((def) => ({
        def,
        items: products.filter(
          (p) =>
            p.category === def.category ||
            def.matchNames.some((k) => p.name.includes(k)),
        ),
      }))
      .filter((group) => group.items.length > 0);
    if (native.length > 0) return native;
    const base = RIWAQ_CONFIG.ribbons[0];
    return deriveActiveCategories(products).categories.map(
      (category, index) => ({
        def: {
          ...base,
          id: `adapted-${index + 1}`,
          index: String(index + 1).padStart(2, '0'),
          titleAr: category,
          taglineAr: category,
          category,
          matchNames: [],
          count: 0,
        },
        items: products.filter((p) => p.category === category),
      }),
    );
  }, [products]);
  /** Pool furniture with no ribbon home (chairs / sofas / tables). */
  const leftover = useMemo(
    () =>
      ribbonGroups.some((group) => group.def.id.startsWith('adapted-'))
        ? []
        : products.filter(
        (p) =>
          !RIWAQ_CONFIG.ribbons.some(
            (def) =>
              p.category === def.category ||
              def.matchNames.some((k) => p.name.includes(k)),
          ),
        ),
    [products, ribbonGroups],
  );

  // --- hero bundle math (verified anchors) ---
  // Single: 2,450. Pair list 2 × 2,450 = 4,900 → pair 4,450, save 450.
  // Prepaid −5% (round-half-down via prepaidPrice): single 2,450 → 2,327
  // (2,327.5 → 2,327); pair 4,450 → 4,227 (4,227.5 → 4,227).
  const prepaid = payment === 'prepaid';
  const bundleTotal = pairOn ? RIWAQ_CONFIG.pairPrice : RIWAQ_CONFIG.heroPrice;
  const bundleList = pairOn ? RIWAQ_CONFIG.pairListPrice : RIWAQ_CONFIG.heroPrice;
  const payableTotal = prepaid
    ? prepaidPrice(bundleTotal, RIWAQ_CONFIG.prepaidDiscountPct)
    : bundleTotal;
  const prepaidSave = prepaid ? bundleTotal - payableTotal : 0;
  const totalSave = bundleList - payableTotal;
  const prepaidNumber = prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;

  const heroDiscountNote = useMemo(() => {
    const parts: string[] = [];
    if (pairOn) {
      parts.push(`عرض زوج LUNA 01: قطعتان بـ ${RIWAQ_CONFIG.pairPrice} بدل ${RIWAQ_CONFIG.pairListPrice} (وفّر ${RIWAQ_CONFIG.pairSave} ج.م)`);
    }
    if (prepaid) {
      const methodLabel = prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
      parts.push(
        `دفع مسبق ${methodLabel} (-5%): وفّر ${prepaidSave} ج.م — الإيصال واتساب`,
      );
    }
    return parts.length > 0 ? parts.join(' + ') : undefined;
  }, [pairOn, prepaid, prepaidMethod, prepaidSave]);

  // Nasaq exact-split pattern: the pair's lines must sum EXACTLY to
  // the charged total (payableTotal), not to the 4,900 list price.
  // Pair COD 2,225 + 2,225 = 4,450; pair prepaid 2,114 + 2,113 =
  // 4,227. Single: one line at the charged (possibly prepaid) price.
  // Savings still travel in heroDiscountNote.
  const heroLines: CodLineInput[] = useMemo(() => {
    if (!hero) return [];
    if (!pairOn) {
      return [{ product: hero, size: '', color: '', qty: 1, unitPrice: payableTotal }];
    }
    const split = splitTotal(payableTotal, [
      RIWAQ_CONFIG.heroPrice,
      RIWAQ_CONFIG.heroPrice,
    ]);
    return split.map((unitPrice) => ({
      product: hero,
      size: '',
      color: '',
      qty: 1,
      unitPrice,
    }));
  }, [hero, pairOn, payableTotal]);

  const cartLines: CodLineInput[] = useMemo(
    () =>
      cart.map((c) => ({
        product: c,
        size: c.selectedSize ?? '',
        color: c.selectedColor ?? '',
        qty: c.quantity,
        unitPrice: c.price,
      })),
    [cart],
  );

  // --- handlers ---
  const cartIndexOf = (id: string) => cart.findIndex((c) => c.id === id);

  const copyNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopied(num);
      window.setTimeout(() => setCopied((c) => (c === num ? null : c)), 2000);
    } catch {
      setCopied(null);
    }
  };

  const scrollToRibbon = (ribbonId: string) => {
    const el = document.getElementById(`riwaq-ribbon-${ribbonId}`);
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  if (products.length === 0 || !hero) return null;

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  /** One ribbon product card (add-to-cart / qty stepper). */
  const renderRibbonCard = (p: CustomProduct, key: string, hidden: boolean) => {
    const ci = cartIndexOf(p.id);
    const inCart = ci >= 0;
    return (
      <article
        key={key}
        aria-hidden={hidden || undefined}
        className="w-[208px] shrink-0 rounded-3xl p-2.5 @[40rem]:w-[236px]"
        style={{ backgroundColor: CARD, border: `1px solid rgba(34,28,21,0.10)`, boxShadow: '0 8px 24px rgba(34,28,21,0.08)' }}
      >
        <SmartStoreImage decoding="async"
          src={p.imageUrl}
          alt={hidden ? '' : p.name}
          className="h-40 w-full rounded-2xl object-cover"
          loading="lazy"
        />
        <h3 className="mt-2 min-h-[2.5rem] text-[13px] font-black leading-snug">{p.name}</h3>
        <p className="mt-0.5 text-[11px] font-bold" style={{ color: MUTED }}>
          {p.category}
          {p.rating ? ` · ★ ${p.rating.toFixed(1)}` : ''}
        </p>
        <div className="mt-2 flex items-center justify-between gap-1">
          <span className="min-w-0 truncate text-sm font-black whitespace-nowrap" style={{ color: BRONZE }}>{formatPrice(p.price)}</span>
          {inCart ? (
            <span className="flex items-center gap-1">
              <button
                type="button"
                tabIndex={hidden ? -1 : undefined}
                onClick={() => onUpdateQty(ci, -1)}
                className="flex h-8 w-8 items-center justify-center rounded-full border"
                style={{ borderColor: 'rgba(166,124,55,0.4)', color: BRONZE }}
                aria-label="تقليل الكمية"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-5 text-center text-sm font-black">{cart[ci].quantity}</span>
              <button
                type="button"
                tabIndex={hidden ? -1 : undefined}
                onClick={() => onUpdateQty(ci, 1)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-white"
                style={{ backgroundColor: BRONZE, color: onAccText }}
                aria-label="زيادة الكمية"
              >
                <Plus className="h-4 w-4" />
              </button>
            </span>
          ) : (
            <button
              type="button"
              tabIndex={hidden ? -1 : undefined}
              onClick={() => onAddToCart(p)}
              className="flex items-center gap-1 rounded-full px-3 py-2 text-[11px] font-black text-white transition-transform active:scale-95"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              <ShoppingBag className="h-3.5 w-3.5" /> أضف للسلة
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div dir="rtl" className="@container riwaq-root w-full overflow-x-clip" style={{ backgroundColor: PAPER, color: INK }}>
      <style>{`
        .riwaq-glass { background: rgba(255,253,248,0.82); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
        .riwaq-track { display: flex; gap: 0; width: max-content; animation: riwaq-scroll var(--riwaq-duration, 44s) linear infinite; will-change: transform; }
        .riwaq-track > * { margin-inline-end: 0.75rem; }
        .riwaq-ribbon:hover .riwaq-track { animation-play-state: paused; }
        @keyframes riwaq-scroll { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        .riwaq-drawer { animation: riwaq-slide-in 0.28s ease-out; }
        .riwaq-sheet { animation: riwaq-sheet-up 0.3s ease-out; }
        @keyframes riwaq-slide-in { from { transform: translateX(-24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes riwaq-sheet-up { from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .riwaq-track { animation: none; }
          .riwaq-ribbon-scroll { overflow-x: auto; }
          .riwaq-drawer, .riwaq-sheet { animation: none; }
          * { transition-duration: 0.01ms !important; }
        }
      `}</style>

      {/* ---------- header ---------- */}
      <header className="riwaq-glass sticky top-0 z-30 w-full border-b" style={{ borderColor: 'rgba(34,28,21,0.10)' }}>
        <div className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center gap-2 px-4 py-3 @[40rem]:px-8">
          <MerchantLogoMark size={34} />
          <div className="flex items-center gap-2" data-paradigm-wordmark>
            <span
              className="flex h-10 w-10 items-center justify-center rounded-full text-xl font-black text-white"
              style={{ backgroundColor: BRONZE }}
            >
              ر
            </span>
            <div className="leading-tight">
              <p className="text-lg font-black">
                رِواق <span className="text-xs font-bold tracking-widest" style={{ color: MUTED }}>// RIWAQ</span>
                <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: BRONZE }} />
              </p>
              <p className="text-[11px] font-bold" style={{ color: MUTED }}>متجر الأدوات المنزلية المعمارية · {storeName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="mr-auto flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-black text-white shadow-md transition-transform active:scale-95"
            style={{ backgroundColor: BRONZE, color: onAccText }}
          >
            <ShoppingBag className="h-4 w-4" />
            السلة · {cartCount} {cartCount === 1 ? 'قطعة' : 'قطع'}
          </button>
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="rounded-full border px-3 py-2 text-xs font-black transition-colors"
              style={{ borderColor: 'rgba(166,124,55,0.35)', color: BRONZE }}
            >
              المتجر
            </button>
          )}
        </div>

        {/* ribbon nav */}
        <div className="mx-auto w-full max-w-[1380px] px-4 pb-2.5 @[40rem]:px-8">
          <div className="flex gap-1.5 overflow-x-auto">
            {ribbonGroups.map(({ def }) => {
              const Icon = RIBBON_ICONS[def.id] ?? Sparkles;
              const count = ribbonGroups.find((g) => g.def.id === def.id)?.items.length ?? 0;
              return (
                <button
                  key={def.id}
                  type="button"
                  onClick={() => scrollToRibbon(def.id)}
                  className="flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-black transition-all"
                  style={{ borderColor: 'rgba(166,124,55,0.35)', backgroundColor: 'rgba(255,253,248,0.85)', color: INK }}
                >
                  <Icon className="h-3.5 w-3.5" style={{ color: BRONZE }} />
                  {def.index} · {def.titleAr}
                  <span className="rounded-full px-1.5 py-0.5 text-[10px]" style={{ backgroundColor: 'rgba(166,124,55,0.15)', color: BRONZE }}>
                    {count} قطعة
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pb-28 pt-5 @[40rem]:px-8">
        {/* ---------- hero: LUNA 01 ---------- */}
        {/* Module 6 (Worker C): detailed spotlight stacks on mobile —
            gate on the layout prop, not @[48rem]: viewport (Studio phone
            frame on a desktop browser must not split). */}
        <section className={isMobile ? 'grid grid-cols-1 gap-4' : 'grid gap-4 @[48rem]:grid-cols-2 @[48rem]:items-start'}>
          <div className="overflow-hidden rounded-3xl" style={{ border: `1.5px solid rgba(166,124,55,0.5)`, boxShadow: '0 0 0 3px rgba(166,124,55,0.18), 0 16px 40px rgba(34,28,21,0.14)' }}>
            <SmartStoreImage src={hero.imageUrl} alt={hero.name} className={`aspect-[4/3] w-full object-cover ${isMobile ? '' : '@[40rem]:aspect-auto @[40rem]:h-96'}`} />
            <div className="flex items-center justify-between px-4 py-3" style={{ backgroundColor: CARD }}>
              <p className="text-xs font-black" style={{ color: MUTED }}>قطعة الافتتاح · شريط 01 — الإضاءة</p>
              <span className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black text-white" style={{ backgroundColor: BRONZE }}>
                <Sparkles className="h-3 w-3" /> LUNA 01
              </span>
            </div>
          </div>

          <div className="rounded-3xl p-4 @[40rem]:p-5" style={{ backgroundColor: CARD, border: '1px solid rgba(34,28,21,0.10)', boxShadow: '0 10px 30px rgba(34,28,21,0.08)' }}>
            <p className="text-[11px] font-black tracking-widest" style={{ color: BRONZE }}>RIWAQ // HERO — LUNA 01</p>
            <h1 className="mt-1 text-[29px] font-black leading-[1.2] @[40rem]:text-[clamp(2.75rem,4.5cqw,4.25rem)]">{hero.name}</h1>
            <p className="mt-1.5 text-sm font-bold leading-relaxed" style={{ color: MUTED }}>
              {hero.description ?? 'مصباح طاولة رخام وبرونز — ضوء دافئ معماري يرسم ظلالاً هادئة على رفك أو طاولة السفرة.'}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="flex items-center gap-1 rounded-full px-2.5 py-1" style={{ backgroundColor: 'rgba(166,124,55,0.15)', color: BRONZE }}>
                <BadgeCheck className="h-3.5 w-3.5" /> رخام طبيعي + برونز
              </span>
              <span className="flex items-center gap-1 rounded-full px-2.5 py-1" style={{ backgroundColor: 'rgba(34,28,21,0.06)', color: MUTED }}>
                <Truck className="h-3.5 w-3.5" /> شحن مجاني — فوق 2,000 ج.م
              </span>
            </div>

            {/* single / pair toggle */}
            <div className="relative mt-4 grid grid-cols-2 rounded-full p-1" style={{ backgroundColor: 'rgba(34,28,21,0.06)' }} role="tablist" aria-label="قطعة أو زوج">
              <span
                className="absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full transition-all duration-300"
                style={{ backgroundColor: BRONZE, insetInlineStart: pairOn ? 'calc(50% + 0px)' : '4px' }}
              />
              <button
                type="button"
                role="tab"
                aria-selected={!pairOn}
                onClick={() => setPairOn(false)}
                className="relative z-10 rounded-full py-2.5 text-sm font-black transition-colors"
                style={{ color: pairOn ? INK : onAccText }}
              >
                قطعة واحدة · {formatPrice(RIWAQ_CONFIG.heroPrice)}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={pairOn}
                onClick={() => setPairOn(true)}
                className="relative z-10 rounded-full py-2.5 text-sm font-black transition-colors"
                style={{ color: pairOn ? onAccText : INK }}
              >
                زوج · {formatPrice(RIWAQ_CONFIG.pairPrice)} — وفّر {formatPrice(RIWAQ_CONFIG.pairSave)}
              </button>
            </div>

            {/* totals */}
            <div className="mt-4 space-y-1.5 text-sm font-bold">
              <div className="flex items-center justify-between">
                <span style={{ color: MUTED }}>قيمة {pairOn ? 'الزوج' : 'القطعة'}</span>
                <span className="line-through opacity-60">{formatPrice(bundleList)}</span>
              </div>
              {pairOn && (
                <div className="flex items-center justify-between">
                  <span style={{ color: MUTED }}>خصم الزوج</span>
                  <span style={{ color: BRONZE }}>− {formatPrice(RIWAQ_CONFIG.pairSave)}</span>
                </div>
              )}
              {prepaid && (
                <div className="flex items-center justify-between">
                  <span style={{ color: MUTED }}>خصم الدفع المسبق 5%</span>
                  <span style={{ color: BRONZE }}>− {formatPrice(prepaidSave)}</span>
                </div>
              )}
              <div className="flex items-center justify-between border-t pt-2.5" style={{ borderColor: 'rgba(34,28,21,0.12)' }}>
                <span className="font-black">الإجمالي</span>
                <span className="text-xl font-black" style={{ color: BRONZE }}>
                  <CountUp value={payableTotal} format={formatPrice} />
                </span>
              </div>
              <p className="flex items-center gap-1 text-xs font-black" style={{ color: BRONZE }}>
                <BadgeCheck className="h-3.5 w-3.5" /> وفّرت {formatPrice(totalSave)} · شحن مجاني
              </p>
            </div>

            {/* payment choice */}
            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={() => setPayment('cod')}
                className="w-full rounded-2xl border-2 p-3 text-right transition-all"
                style={
                  payment === 'cod'
                    ? { borderColor: BRONZE, backgroundColor: 'rgba(255,253,248,0.95)' }
                    : { borderColor: 'rgba(34,28,21,0.12)', backgroundColor: 'rgba(255,253,248,0.55)' }
                }
                aria-pressed={payment === 'cod'}
              >
                <span className="flex items-center justify-between">
                  <span className="text-sm font-black">الدفع عند الاستلام</span>
                  <span className="text-sm font-black" style={{ color: BRONZE }}>{formatPrice(bundleTotal)}</span>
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
                    ? { borderColor: BRONZE, backgroundColor: 'rgba(255,253,248,0.95)' }
                    : { borderColor: 'rgba(34,28,21,0.12)', backgroundColor: 'rgba(255,253,248,0.55)' }
                }
                aria-pressed={payment === 'prepaid'}
              >
                <span className="flex items-center justify-between">
                  <span className="text-sm font-black">إنستا باي / فودافون كاش — خصم 5%</span>
                  <span className="text-sm font-black" style={{ color: BRONZE }}>
                    <CountUp value={prepaidPrice(bundleTotal, RIWAQ_CONFIG.prepaidDiscountPct)} format={formatPrice} />
                  </span>
                </span>
                <span className="mt-0.5 block text-[11px] font-black" style={{ color: BRONZE }}>
                  وفّر {formatPrice(bundleTotal - prepaidPrice(bundleTotal, RIWAQ_CONFIG.prepaidDiscountPct))} إضافية + أولوية شحن
                </span>
              </button>
              {payment === 'prepaid' && (
                <div className="rounded-2xl p-3" style={{ backgroundColor: 'rgba(166,124,55,0.10)' }}>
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
                            ? { backgroundColor: BRONZE, color: onAccText }
                            : { backgroundColor: 'rgba(34,28,21,0.07)', color: INK }
                        }
                        aria-pressed={prepaidMethod === m.id}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border bg-white/80 px-3 py-2.5" style={{ borderColor: 'rgba(166,124,55,0.25)' }}>
                    <span className="text-sm font-black tracking-wide" dir="ltr">{prepaidNumber}</span>
                    <button
                      type="button"
                      onClick={() => copyNumber(prepaidNumber)}
                      className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black text-white transition-transform active:scale-95"
                      style={{ backgroundColor: BRONZE, color: onAccText }}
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
                    أرسل صورة الإيصال واتساب بعد الطلب لتأكيد الشحن بأولوية
                  </p>
                </div>
              )}
            </div>

            {/* 1-step COD quick-order for the hero bundle */}
            <div className="mt-4">
              <CodQuickOrder
                lines={heroLines}
                currency={props.currency}
                accent={accent}
                onAccText={onAccText}
                freeShippingThreshold={freeShipThreshold ?? RIWAQ_CONFIG.freeShipThreshold}
                totalOverride={payableTotal}
                discountNote={heroDiscountNote}
                formatPrice={formatPrice}
                onSubmit={onCodSubmit}
              />
            </div>
          </div>
        </section>

        {/* ---------- kinetic ribbons ---------- */}
        {ribbonGroups.map(({ def, items }) => {
          if (items.length === 0) return null;
          const Icon = RIBBON_ICONS[def.id] ?? Sparkles;
          // One half = the ribbon's items twice (fills desktop widths);
          // the track holds two identical halves for a seamless -50% loop.
          const half = [...items, ...items];
          const track = [...half, ...half];
          return (
            <section
              key={def.id}
              id={`riwaq-ribbon-${def.id}`}
              className="riwaq-ribbon mt-10 scroll-mt-32"
              aria-label={def.titleAr}
            >
              <div className="flex flex-wrap items-end justify-between gap-2 px-1">
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-11 w-11 items-center justify-center rounded-2xl text-white"
                    style={{ backgroundColor: BRONZE }}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-xl font-black leading-tight">
                      <span className="font-black" style={{ color: BRONZE }}>{def.index}</span> · {def.titleAr}
                    </h2>
                    <p className="text-xs font-bold" style={{ color: MUTED }}>{def.taglineAr}</p>
                  </div>
                </div>
                <span
                  className="rounded-full px-3 py-1.5 text-[11px] font-black"
                  style={{ backgroundColor: def.tint, color: INK }}
                >
                  {items.length} قطعة في التشكيلة
                </span>
              </div>
              <div className="riwaq-ribbon-scroll mt-3 overflow-hidden rounded-3xl py-1" style={{ backgroundColor: def.tint }}>
                <div
                  className="riwaq-track px-1"
                  style={
                    {
                      '--riwaq-duration': `${def.durationSec}s`,
                      animationDirection: def.direction,
                    } as React.CSSProperties
                  }
                >
                  {track.map((p, i) => renderRibbonCard(p, `${p.id}-t${i}`, i >= half.length))}
                </div>
              </div>
              <p className="mt-1.5 px-1 text-[11px] font-bold" style={{ color: MUTED }}>
                الشريط يتحرك تلقائياً — مرّر عليه بالماوس للإيقاف المؤقت · الاتجاه {def.direction === 'reverse' ? 'معكوس' : 'عادي'}
              </p>
            </section>
          );
        })}

        {/* ---------- leftover furniture (static grid) ---------- */}
        {leftover.length > 0 && (
          <section className="mt-10">
            <h2 className="flex items-center gap-2 px-1 text-xl font-black">
              <Armchair className="h-5 w-5" style={{ color: BRONZE }} />
              قطع أثاث مختارة من المتجر
            </h2>
            <p className="mt-1 px-1 text-xs font-bold" style={{ color: MUTED }}>
              قطع الأثاث المكملة لتشكيلة رِواق — كنب وكراسي وطاولات بنفس الروح المعمارية
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 @[40rem]:grid-cols-2 @[64rem]:grid-cols-3">
              {leftover.map((p) => {
                const ci = cartIndexOf(p.id);
                const inCart = ci >= 0;
                return (
                  <article
                    key={p.id}
                    className="rounded-3xl p-3"
                    style={{ backgroundColor: CARD, border: '1px solid rgba(34,28,21,0.10)', boxShadow: '0 8px 24px rgba(34,28,21,0.08)' }}
                  >
                    <SmartStoreImage decoding="async" src={p.imageUrl} alt={p.name} className="h-44 w-full rounded-2xl object-cover" loading="lazy" />
                    <h3 className="mt-2 text-sm font-black leading-snug">{p.name}</h3>
                    <p className="mt-0.5 text-[11px] font-bold" style={{ color: MUTED }}>
                      {p.category}
                      {p.rating ? ` · ★ ${p.rating.toFixed(1)}` : ''}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="min-w-0 truncate text-sm font-black whitespace-nowrap" style={{ color: BRONZE }}>{formatPrice(p.price)}</span>
                      {inCart ? (
                        <span className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(ci, -1)}
                            className="flex h-8 w-8 items-center justify-center rounded-full border"
                            style={{ borderColor: 'rgba(166,124,55,0.4)', color: BRONZE }}
                            aria-label="تقليل الكمية"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="w-5 text-center text-sm font-black">{cart[ci].quantity}</span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(ci, 1)}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-white"
                            style={{ backgroundColor: BRONZE, color: onAccText }}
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
        )}

        {/* ---------- trust strip ---------- */}
        <section className="mt-10 flex flex-wrap items-center justify-center gap-2 text-center">
          {[
            { icon: Truck, label: 'شحن سريع خلال 24-48 ساعة' },
            { icon: ShieldCheck, label: 'معاينة قبل الدفع • ضمان استبدال' },
            { icon: MessageCircle, label: 'دعم واتساب — رد سريع' },
          ].map(({ icon: Icon, label }) => (
            <span
              key={label}
              className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-black"
              style={{ backgroundColor: CARD, border: '1px solid rgba(34,28,21,0.10)', color: INK }}
            >
              <Icon className="h-4 w-4" style={{ color: BRONZE }} /> {label}
            </span>
          ))}
        </section>
      </main>

      {/* ---------- mobile pinned dock ---------- */}
      {isMobile && !drawerOpen && (
        <div className="riwaq-glass fixed inset-x-0 bottom-0 z-40 border-t px-3 py-2.5" style={{ borderColor: 'rgba(34,28,21,0.12)' }}>
          <div className="mx-auto flex w-full max-w-xl items-center gap-2">
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[11px] font-black" style={{ color: BRONZE }}>
                {cartCount > 0 ? `${cartCount} ${cartCount === 1 ? 'قطعة' : 'قطع'} في السلة` : 'رِواق — شرائط معمارية حية'}
              </p>
              <p className="text-base font-black">
                <CountUp value={cartSubtotal} format={formatPrice} />
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="shrink-0 rounded-full px-5 py-3 text-sm font-black text-white shadow-lg transition-transform active:scale-95"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              {cartCount > 0 ? 'عرض السلة ←' : 'تصفح الشرائط ←'}
            </button>
          </div>
        </div>
      )}

      {/* ---------- cart drawer ---------- */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="سلة التسوق">
          <button
            type="button"
            aria-label={st('إغلاق')}
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-black/45"
          />
          <div
            className={`riwaq-glass absolute overflow-y-auto ${
              isMobile
                ? 'riwaq-sheet inset-x-0 bottom-0 max-h-[92vh] rounded-t-3xl p-4'
                : 'riwaq-drawer top-0 bottom-0 left-0 w-[min(430px,94vw)] p-5 shadow-2xl'
            }`}
            style={{ backgroundColor: 'rgba(244,238,227,0.97)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[22px] font-black @[40rem]:text-[28px]">سلة رِواق</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/85"
                style={{ color: BRONZE }}
                aria-label={st('إغلاق')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="mt-6 space-y-3 text-center">
                <ShoppingBag className="mx-auto h-12 w-12" style={{ color: BRONZE }} />
                <p className="text-sm font-black">سلتك فارغة — الشرائط بانتظارك</p>
                <p className="text-xs font-bold" style={{ color: MUTED }}>
                  أضف قطعاً من شرائط الإضاءة والسيراميك والمنسوجات والفن
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    scrollToRibbon(RIWAQ_CONFIG.ribbons[0].id);
                  }}
                  className="rounded-full px-5 py-3 text-sm font-black text-white transition-transform active:scale-95"
                  style={{ backgroundColor: accent, color: onAccText }}
                >
                  تصفح الشرائط ←
                </button>
              </div>
            ) : (
              <>
                <div className="mt-3 space-y-2">
                  {cart.map((c, i) => (
                    <div key={`${c.id}-${i}`} className="flex items-center gap-3 rounded-2xl bg-white/85 p-2.5">
                      <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={c.imageUrl} alt={c.name} className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black">{c.name}</p>
                        <p className="text-[11px] font-bold" style={{ color: MUTED }}>
                          {formatPrice(c.price)} × {c.quantity}
                        </p>
                      </div>
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(i, -1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full border"
                          style={{ borderColor: 'rgba(166,124,55,0.4)', color: BRONZE }}
                          aria-label="تقليل الكمية"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-5 text-center text-xs font-black">{c.quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(i, 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: BRONZE, color: onAccText }}
                          aria-label="زيادة الكمية"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFromCart(i)}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-red-200 text-red-600"
                          aria-label={st('حذف من السلة')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-3 space-y-1.5 rounded-2xl bg-white/85 p-3 text-sm font-bold">
                  <div className="flex items-center justify-between">
                    <span style={{ color: MUTED }}>المجموع الفرعي</span>
                    <span>{formatPrice(cartSubtotal)}</span>
                  </div>
                  {bundleResult.applied && bundleResult.discount > 0 && (
                    <div className="flex items-center justify-between">
                      <span style={{ color: MUTED }}>{bundleResult.label ?? 'خصم الباقة'}</span>
                      <span style={{ color: BRONZE }}>− {formatPrice(bundleResult.discount)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span style={{ color: MUTED }}>الشحن</span>
                    <span>{shippingFee === 0 ? 'مجاني' : formatPrice(shippingFee)}</span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-2" style={{ borderColor: 'rgba(34,28,21,0.12)' }}>
                    <span className="font-black">الإجمالي</span>
                    <span className="text-base font-black" style={{ color: BRONZE }}>
                      <CountUp value={grandTotal} format={formatPrice} />
                    </span>
                  </div>
                </div>

                {/* 1-step COD quick-order for the whole cart. Riwaq has no
                    cart-level BundleRule, so the CodQuickOrder total
                    (lines + codShipping) agrees with grandTotal. */}
                <div className="mt-3">
                  <CodQuickOrder
                    lines={cartLines}
                    currency={props.currency}
                    accent={accent}
                    onAccText={onAccText}
                    freeShippingThreshold={freeShipThreshold ?? RIWAQ_CONFIG.freeShipThreshold}
                    discountNote={bundleResult.label}
                    formatPrice={formatPrice}
                    onSubmit={onCodSubmit}
                    onDone={() => setDrawerOpen(false)}
                  />
                </div>
                <a
                  href={whatsappHref(`مرحباً ${storeName}، أريد المتابعة بخصوص طلبي`)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 flex items-center justify-center gap-2 rounded-full py-3 text-sm font-black text-white transition-transform active:scale-95"
                  style={{ backgroundColor: '#25D366' }}
                >
                  <MessageCircle className="h-4 w-4" /> متابعة على واتساب — إرسال الإيصال
                </a>
                <p className="mt-2 flex items-center justify-center gap-1 text-center text-[11px] font-bold" style={{ color: MUTED }}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  ✓ معاينة قبل الدفع • ✓ ضمان استبدال
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
