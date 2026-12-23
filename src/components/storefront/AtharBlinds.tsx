// AtharBlinds — ATHAR / أَثَر — Luxury Perfume, Vertical Accordion Blinds.
//
// Full-viewport 5-blind stage on desktop (RTL: 01 rightmost), stacked
// accordion cards on mobile. Detail sheet, COD and cart all render
// IN-PLACE inside this component — it never navigates and never calls
// openProduct. Tokens: obsidian #0E0D0C, ivory #F4EFE6, gold #C8A464,
// bronze borders #2A2622. Font inherits the template's
// 'Noto Naskh Arabic', 'Amiri', serif.
//
// The `layout` prop is explicit ('desktop' | 'mobile') — the component
// never reads matchMedia / window.innerWidth for layout. Hover intent
// is the only matchMedia use, and only to gate fine-pointer hover.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronDown,
  Clock,
  Droplets,
  Gift,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Timer,
  Truck,
  Wind,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import {
  ATHAR_CONFIG,
  type AtharBlind,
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
export interface AtharBlindsProps {
  products: CustomProduct[]; // resolved 20 (explicit first)
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  layout: 'desktop' | 'mobile'; // explicit — NEVER matchMedia/window.innerWidth
  cart: CartItem[]; // CustomProduct + quantity, selectedSize?, selectedColor?
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void; // adds exactly ONE unit — loop for qty>1
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveFromCart: (index: number) => void;
  bundleResult: BundleResult; // discounted lines + discount + label + freeShipping (from applyBundlePricing)
  cartSubtotal: number;
  shippingFee: number;
  grandTotal: number;
  freeShipThreshold?: number;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>; // live = handleCodSubmit, Studio = demo stub returning PREVIEW-XXXX
  storeName: string;
  onBackToHome?: () => void;
}

const OBSIDIAN = '#0E0D0C';
const IVORY = '#F4EFE6';
const GOLD = '#C8A464';
const BRONZE = '#2A2622';
const CARD = '#1B1815';
const LUXURY_EASE = 'cubic-bezier(0.76, 0, 0.24, 1)';

type SizeChoice = '50مل' | '100مل';
type DetailTab = 'bottle' | 'box' | 'skin';

interface BlindEntry {
  blind: AtharBlind;
  product: CustomProduct;
}

const priceFor = (blind: AtharBlind, size: SizeChoice): number =>
  size === '50مل' ? blind.price50 : blind.price100;

/** 50ml lines travel as a cloned product (distinct id + overridden price). */
const variantProduct = (product: CustomProduct, blind: AtharBlind, size: SizeChoice): CustomProduct =>
  size === '50مل'
    ? { ...product, id: `${product.id}-50ml`, price: blind.price50 }
    : product;

export const AtharBlinds: React.FC<AtharBlindsProps> = ({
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
  const isMobile = layout === 'mobile';
  const fmt = (n: number) => formatPrice(n);
  const shipThreshold = freeShipThreshold ?? ATHAR_CONFIG.freeShipThreshold;

  // --- Blinds: config matched to products by productId -------------------
  const blinds: BlindEntry[] = useMemo(
    () =>
      ATHAR_CONFIG.blinds
        .map((blind) => {
          const product = products.find((p) => p.id === blind.productId);
          return product ? { blind, product } : null;
        })
        .filter((e): e is BlindEntry => e !== null),
    [products],
  );

  // Products beyond the 5 featured blinds (perfume-pool top-up).
  const restProducts = useMemo(
    () => products.filter((p) => !ATHAR_CONFIG.blinds.some((b) => b.productId === p.id)),
    [products],
  );

  const [activeIdx, setActiveIdx] = useState(0);
  const active = blinds[Math.min(activeIdx, Math.max(0, blinds.length - 1))] ?? null;
  const [sizes, setSizes] = useState<Record<string, SizeChoice>>({});
  const sizeOf = (id: string): SizeChoice => sizes[id] ?? '100مل';
  const setSize = (id: string, size: SizeChoice) =>
    setSizes((prev) => ({ ...prev, [id]: size }));

  const [detail, setDetail] = useState<BlindEntry | null>(null);
  const [detailSize, setDetailSize] = useState<SizeChoice>('100مل');
  const [detailTab, setDetailTab] = useState<DetailTab>('bottle');
  const [cartOpen, setCartOpen] = useState(false);

  const hoverTimer = useRef<number | null>(null);
  const mobileCardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const stageRef = useRef<HTMLDivElement>(null);

  const cartCount = useMemo(() => cart.reduce((s, l) => s + l.quantity, 0), [cart]);
  const discoveryInCart = cart.some((l) => l.id === ATHAR_CONFIG.discoveryBox.id);

  // Reward bar: tier 1 free shipping at `shipThreshold`, tier 2 a free
  // luxury sample at 2× the threshold.
  const sampleThreshold = shipThreshold * 2;
  const freeShipUnlocked = cartSubtotal >= shipThreshold && cartCount > 0;
  const sampleUnlocked = cartSubtotal >= sampleThreshold && cartCount > 0;
  const rewardProgress =
    cartCount === 0 ? 0 : Math.min(1, cartSubtotal / sampleThreshold);

  useEffect(
    () => () => {
      if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
    },
    [],
  );

  // --- Interactions -------------------------------------------------------
  const openDetail = (entry: BlindEntry) => {
    setDetail(entry);
    setDetailSize(sizeOf(entry.blind.productId));
    setDetailTab('bottle');
  };

  const closeDetail = () => setDetail(null);

  /** Derived blind for a pool (non-featured) product: detail sheet reuses
   *  the same layout, with notes taken from the product's features. */
  const openPoolDetail = (product: CustomProduct) => {
    const fallback: AtharBlind = {
      ...ATHAR_CONFIG.blinds[0],
      productId: product.id,
      index: '',
      nameAr: product.name,
      nameEn: '',
      tag: 'EXTRAIT DE PARFUM',
      longevityHours: 12,
      longevityPct: 80,
      sillagePct: 70,
      sillageLabel: 'متوسط',
      notesTop: product.features?.[0] ?? product.description ?? '',
      notesHeart: product.features?.[1] ?? '',
      notesBase: product.features?.[2] ?? '',
      price50: Math.round(product.price * 0.7),
      price100: product.price,
      tint: '#2A2622',
      rating: product.rating ?? 4.8,
      reviewsCount: product.reviewsCount ?? 0,
    };
    setDetail({ blind: fallback, product });
    setDetailSize('100مل');
    setDetailTab('bottle');
  };

  const addBlind = (entry: BlindEntry, size?: SizeChoice) => {
    const chosen = size ?? sizeOf(entry.blind.productId);
    onAddToCart(variantProduct(entry.product, entry.blind, chosen), chosen);
  };

  const selectBlind = (idx: number, opts?: { scroll?: boolean }) => {
    setActiveIdx(idx);
    if (opts?.scroll && isMobile && idx >= 2) {
      // Cards 03/04/05: bring the opened header to top:64px after 180ms.
      window.setTimeout(() => {
        const el = mobileCardRefs.current[idx];
        if (!el) return;
        const top = el.getBoundingClientRect().top + window.scrollY - 64;
        window.scrollTo({ top, behavior: 'smooth' });
      }, 180);
    }
  };

  /** Hover-intent: 110ms debounce, fine pointers only. Click/tap locks
   *  immediately (no debounce). */
  const onBlindHover = (idx: number) => {
    if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
    let fine = false;
    try {
      fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    } catch {
      fine = false;
    }
    if (!fine) return;
    hoverTimer.current = window.setTimeout(() => setActiveIdx(idx), 110);
  };
  const onBlindHoverLeave = () => {
    if (hoverTimer.current !== null) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  };

  const onStageKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName ?? '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'Escape') {
      if (detail) closeDetail();
      else if (cartOpen) setCartOpen(false);
      return;
    }
    if (detail || cartOpen) return;
    if (blinds.length === 0) return;
    if (e.key === 'ArrowLeft') {
      // RTL: ArrowLeft walks toward the visually-left (next) blind.
      e.preventDefault();
      setActiveIdx((i) => Math.min(blinds.length - 1, i + 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (/^[1-5]$/.test(e.key)) {
      const idx = Number(e.key) - 1;
      if (idx < blinds.length) setActiveIdx(idx);
    } else if (e.key === 'Enter' && tag !== 'BUTTON') {
      if (active) openDetail(active);
    }
  };

  // --- Shared bits ---------------------------------------------------------
  const sizePills = (
    entry: BlindEntry,
    size: SizeChoice,
    onPick: (s: SizeChoice) => void,
    compact = false,
  ) => (
    <div className="flex items-center gap-2" role="group" aria-label="اختر الحجم">
      {(['50مل', '100مل'] as SizeChoice[]).map((s) => {
        const selected = size === s;
        return (
          <button
            key={s}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPick(s);
            }}
            aria-pressed={selected}
            className={`rounded-full font-black transition-all ${compact ? 'px-3 py-1.5 text-[11px]' : 'px-4 py-2 text-xs'}`}
            style={
              selected
                ? { backgroundColor: GOLD, color: '#141210' }
                : { border: `1px solid ${BRONZE}`, color: IVORY, backgroundColor: 'transparent' }
            }
          >
            {s} — {fmt(priceFor(entry.blind, s))}
          </button>
        );
      })}
    </div>
  );

  const goldCta = (
    label: string,
    onClick: (e: React.MouseEvent) => void,
    opts?: { ghost?: boolean; small?: boolean },
  ) => (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full font-black transition-transform active:scale-95 ${opts?.small ? 'px-4 py-2.5 text-xs' : 'px-6 py-3.5 text-sm'}`}
      style={
        opts?.ghost
          ? { border: `1px solid ${GOLD}`, color: GOLD, backgroundColor: 'transparent' }
          : { backgroundColor: GOLD, color: '#141210' }
      }
    >
      {label}
    </button>
  );

  // --- Header (overlay on the desktop stage, static on mobile) ------------
  const header = (
    <header
      className={
        isMobile
          ? 'relative z-10 flex items-center justify-between gap-3 px-4 py-3'
          : 'absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 px-6 py-4'
      }
      style={isMobile ? undefined : { background: 'linear-gradient(to bottom, rgba(14,13,12,0.85), rgba(14,13,12,0))' }}
    >
      <div className="flex items-center gap-3 min-w-0">
        {onBackToHome && (
          <button
            type="button"
            onClick={onBackToHome}
            aria-label="العودة للرئيسية"
            className="w-9 h-9 shrink-0 rounded-full border flex items-center justify-center transition-transform active:scale-90"
            style={{ borderColor: BRONZE, color: IVORY }}
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
        <MerchantLogoMark size={34} />
        <div className="min-w-0" data-paradigm-wordmark>
          <p className="font-black text-lg leading-none tracking-wide" style={{ color: IVORY }}>
            أَثَر <span className="text-xs font-bold tracking-[0.3em]" style={{ color: GOLD }}>ATHAR</span>
          </p>
          <p className="text-[11px] font-bold mt-1 truncate" style={{ color: 'rgba(244,239,230,0.6)' }}>
            {storeName} — عطور فاخرة • الدفع عند الاستلام
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span
          className="hidden @[40rem]:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black"
          style={{ border: `1px solid ${BRONZE}`, color: IVORY }}
        >
          <Star className="w-3.5 h-3.5" style={{ color: GOLD, fill: GOLD }} />
          4.9 — 620+ تقييم موثّق
        </span>
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          aria-label={`${st('السلة')} — ${cartCount} ${st('منتج')}`}
          className="relative flex items-center gap-2 px-4 py-2.5 rounded-full font-black text-xs transition-transform active:scale-95"
          style={{ backgroundColor: GOLD, color: '#141210' }}
        >
          <ShoppingBag className="w-4 h-4" />
          السلة
          {cartCount > 0 && (
            <span className="min-w-5 h-5 px-1 rounded-full bg-black text-white text-[11px] font-black flex items-center justify-center">
              {cartCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );

  // --- Desktop blinds stage -------------------------------------------------
  const desktopStage = (
    <div
      ref={stageRef}
      role="tablist"
      aria-label="عطور أثر الخمسة"
      tabIndex={0}
      onKeyDown={onStageKeyDown}
      className="athar-stage relative flex w-full overflow-hidden outline-none"
      style={{ height: '100dvh', minHeight: 680, backgroundColor: OBSIDIAN }}
    >
      {blinds.map((entry, i) => {
        const isActive = i === activeIdx;
        const size = sizeOf(entry.blind.productId);
        const price = priceFor(entry.blind, size);
        return (
          <article
            key={entry.blind.productId}
            role="tab"
            aria-selected={isActive}
            aria-label={`${entry.blind.index} — ${entry.blind.nameAr}`}
            onClick={() => setActiveIdx(i)}
            onMouseEnter={() => onBlindHover(i)}
            onMouseLeave={onBlindHoverLeave}
            className="athar-blind relative shrink-0 overflow-hidden cursor-pointer"
            style={{
              width: isActive ? '68%' : '8%',
              minWidth: isActive ? undefined : 78,
              borderInlineStart: i === 0 ? undefined : `1px solid ${BRONZE}`,
              backgroundColor: OBSIDIAN,
              transition: `width 650ms ${LUXURY_EASE}`,
            }}
          >
            {/* Collapsed spine — always mounted; fades as the blind opens. */}
            <div
              className="athar-spine absolute inset-0 z-10 flex flex-col items-center justify-between py-5"
              style={{
                opacity: isActive ? 0 : 1,
                visibility: isActive ? 'hidden' : 'visible',
                transition: 'opacity 160ms ease',
                background: `linear-gradient(to bottom, ${entry.blind.tint}cc, ${entry.blind.tint}55 45%, transparent)`,
              }}
            >
              <span className="font-black text-sm tracking-widest" style={{ color: GOLD, fontFamily: 'monospace' }}>
                {entry.blind.index}
              </span>
              <span className="athar-spine-title-wrap">
                <span
                  className="athar-spine-title block font-black text-base leading-loose whitespace-nowrap"
                  style={{ color: IVORY, writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                >
                  {entry.blind.nameAr} <span style={{ color: GOLD, fontSize: 11, letterSpacing: '0.25em' }}>{entry.blind.nameEn}</span>
                </span>
              </span>
              <span
                className="athar-spine-glow w-10 h-10 rounded-full border flex items-center justify-center"
                style={{ borderColor: BRONZE, color: GOLD, opacity: 0.55 }}
              >
                <Plus className="athar-plus w-4 h-4 transition-transform duration-300" />
              </span>
            </div>

            {/* Expanded showcase — locked to the blind's logical start edge.
                Width is the blind itself (68% of the stage at full viewport,
                i.e. the spec's 68vw) so the stage never reflows mid-glide
                and the Studio preview frame never clips it. */}
            <div
              className="athar-showcase absolute inset-y-0 z-[5]"
              style={{
                insetInlineStart: 0,
                width: '100%',
                minWidth: 'min(860px, 100%)',
                opacity: isActive ? 1 : 0,
                visibility: isActive ? 'visible' : 'hidden',
                pointerEvents: isActive ? 'auto' : 'none',
                transition: isActive
                  ? 'opacity 500ms ease 240ms, visibility 0s linear 240ms'
                  : 'opacity 160ms ease, visibility 0s linear 160ms',
              }}
            >
              <div className="grid grid-cols-2 h-full" dir="rtl">
                {/* Copy stack (logical start = right in RTL). */}
                <div className="relative flex flex-col justify-center gap-3 px-8 @[64rem]:px-12 py-16 overflow-hidden">
                  <div
                    className="athar-breathe pointer-events-none absolute rounded-full"
                    style={{
                      width: 420,
                      height: 420,
                      insetInlineStart: -140,
                      top: '18%',
                      background: `radial-gradient(circle, ${entry.blind.tint} 0%, transparent 70%)`,
                    }}
                  />
                  <span
                    className="athar-anim relative font-black text-xs tracking-[0.35em]"
                    style={{ color: GOLD, fontFamily: 'monospace', animation: isActive ? `athar-rise 500ms ${LUXURY_EASE} 0.24s both` : 'none' }}
                  >
                    {entry.blind.index} / 05
                  </span>
                  <span
                    className="athar-anim relative inline-flex items-center gap-2 text-[11px] font-black w-fit px-3 py-1.5 rounded-full"
                    style={{
                      color: IVORY,
                      border: `1px solid ${BRONZE}`,
                      animation: isActive ? `athar-rise 500ms ${LUXURY_EASE} 0.285s both` : 'none',
                    }}
                  >
                    <Clock className="w-3.5 h-3.5" style={{ color: GOLD }} />
                    {entry.blind.tag} • ثبات {entry.blind.longevityHours} ساعة
                  </span>
                  <h2
                    className="athar-anim relative font-black leading-tight"
                    style={{ color: IVORY, fontSize: 'clamp(34px, 4.2cqw, 64px)', animation: isActive ? `athar-rise 550ms ${LUXURY_EASE} 0.33s both` : 'none' }}
                  >
                    {entry.blind.nameAr}
                    <span className="block text-lg @[64rem]:text-xl font-bold tracking-[0.3em] mt-1" style={{ color: GOLD }}>
                      {entry.blind.nameEn}
                    </span>
                  </h2>
                  <p
                    className="athar-anim relative text-base font-bold leading-relaxed"
                    style={{ color: 'rgba(244,239,230,0.72)', animation: isActive ? `athar-rise 550ms ${LUXURY_EASE} 0.375s both` : 'none' }}
                  >
                    {entry.product.description ?? ''}
                  </p>
                  <p
                    className="athar-anim relative text-sm font-bold leading-relaxed"
                    style={{ color: 'rgba(244,239,230,0.55)', animation: isActive ? `athar-rise 550ms ${LUXURY_EASE} 0.42s both` : 'none' }}
                  >
                    {entry.blind.notesTop} • {entry.blind.notesHeart} • {entry.blind.notesBase}
                  </p>
                  <div
                    className="athar-anim relative"
                    style={{ animation: isActive ? `athar-rise 550ms ${LUXURY_EASE} 0.465s both` : 'none' }}
                  >
                    {sizePills(entry, size, (s) => setSize(entry.blind.productId, s))}
                  </div>
                  <p
                    className="athar-anim relative font-black text-2xl"
                    style={{ color: IVORY, animation: isActive ? `athar-rise 550ms ${LUXURY_EASE} 0.51s both` : 'none' }}
                  >
                    <CountUp value={price} format={fmt} />
                    <span className="text-xs font-bold ms-2" style={{ color: 'rgba(244,239,230,0.55)' }}>
                      {size} • <Star className="inline w-3.5 h-3.5" style={{ color: GOLD, fill: GOLD }} /> {entry.blind.rating} ({entry.blind.reviewsCount} تقييم)
                    </span>
                  </p>
                  <div
                    className="athar-anim relative flex flex-wrap items-center gap-3 mt-1"
                    style={{ animation: isActive ? `athar-rise 550ms ${LUXURY_EASE} 0.555s both` : 'none' }}
                  >
                    {goldCta('اطلب الآن — الدفع عند الاستلام', (e) => {
                      e.stopPropagation();
                      openDetail(entry);
                    })}
                    {goldCta('تفاصيل العطر', (e) => {
                      e.stopPropagation();
                      openDetail(entry);
                    }, { ghost: true })}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        addBlind(entry);
                      }}
                      aria-label={`أضف ${entry.blind.nameAr} للسلة`}
                      className="w-12 h-12 rounded-full flex items-center justify-center border transition-transform active:scale-90"
                      style={{ borderColor: BRONZE, color: IVORY }}
                    >
                      <ShoppingBag className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                {/* Bottle photo — full-bleed, counter-parallax on entry. */}
                <div className="relative h-full overflow-hidden">
                  <div
                    className="athar-breathe absolute inset-0"
                    style={{ background: `radial-gradient(circle at 50% 45%, ${entry.blind.tint} 0%, transparent 65%)` }}
                  />
                  <SmartStoreImage
                    key={entry.blind.productId}
                    src={entry.product.imageUrl}
                    alt={entry.product.name}
                    className="absolute inset-0 w-full h-full object-cover"
                    style={{ animation: isActive ? `athar-bottle-in 780ms ${LUXURY_EASE} 0.1s both` : 'none' }}
                  />
                  <div className="absolute inset-0" style={{ background: 'linear-gradient(to left, rgba(14,13,12,0.55), transparent 45%)' }} />
                  <span className="absolute bottom-5 start-5 px-3 py-1.5 rounded-full text-[11px] font-black" style={{ backgroundColor: 'rgba(14,13,12,0.75)', color: IVORY, border: `1px solid ${BRONZE}` }}>
                    {entry.product.badge ?? 'حصري'}
                  </span>
                </div>
              </div>
            </div>
          </article>
        );
      })}
      {header}
      {/* Keyboard hint */}
      <div className="absolute bottom-4 start-1/2 -translate-x-1/2 z-20 hidden @[64rem]:block pointer-events-none">
        <span className="text-[11px] font-bold px-3 py-1.5 rounded-full" style={{ backgroundColor: 'rgba(14,13,12,0.7)', color: 'rgba(244,239,230,0.65)' }}>
          الأسهم للتنقل • 1–5 للقفز • Enter للتفاصيل
        </span>
      </div>
    </div>
  );

  // --- Mobile accordion ------------------------------------------------------
  const mobileAccordion = (
    <div className="px-4 pb-6 pt-1 space-y-3" onKeyDown={onStageKeyDown}>
      {blinds.map((entry, i) => {
        const isActive = i === activeIdx;
        const size = sizeOf(entry.blind.productId);
        const price = priceFor(entry.blind, size);
        return (
          <div
            key={entry.blind.productId}
            ref={(el) => {
              mobileCardRefs.current[i] = el;
            }}
            className="rounded-3xl overflow-hidden"
            style={{ backgroundColor: CARD, border: `1px solid ${isActive ? GOLD : BRONZE}` }}
          >
            <button
              type="button"
              onClick={() => selectBlind(isActive ? activeIdx : i, { scroll: !isActive })}
              aria-expanded={isActive}
              className="w-full h-[60px] flex items-center gap-3 px-4 text-start"
            >
              <span className="font-black text-sm" style={{ color: GOLD, fontFamily: 'monospace' }}>
                {entry.blind.index}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-black text-sm truncate" style={{ color: IVORY }}>
                  {entry.blind.nameAr}
                </span>
                <span className="block text-[11px] font-bold" style={{ color: 'rgba(244,239,230,0.55)' }}>
                  {entry.blind.nameEn}
                </span>
              </span>
              <span className="font-black text-sm shrink-0" style={{ color: GOLD }}>
                <CountUp value={price} format={fmt} />
              </span>
              <Plus
                className="w-5 h-5 shrink-0 transition-transform duration-300"
                style={{ color: GOLD, transform: isActive ? 'rotate(45deg)' : 'rotate(0deg)' }}
              />
            </button>
            <div
              className="grid transition-[grid-template-rows] duration-500 ease-out"
              style={{ gridTemplateRows: isActive ? '1fr' : '0fr' }}
            >
              <div className="overflow-hidden min-h-0">
                <div className="px-4 pb-5 space-y-3">
                  <div className="relative rounded-2xl overflow-hidden aspect-[16/10]">
                    <SmartStoreImage src={entry.product.imageUrl} alt={entry.product.name} className="absolute inset-0 w-full h-full object-cover" />
                    <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(14,13,12,0.65), transparent 55%)' }} />
                    <span className="absolute bottom-3 start-3 px-3 py-1 rounded-full text-[11px] font-black" style={{ backgroundColor: 'rgba(14,13,12,0.75)', color: IVORY }}>
                      {entry.blind.tag}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-black text-lg" style={{ color: IVORY }}>
                      {entry.blind.nameAr} <span className="text-xs font-bold tracking-widest" style={{ color: GOLD }}>{entry.blind.nameEn}</span>
                    </h3>
                    <span className="flex items-center gap-1 text-xs font-black" style={{ color: GOLD }}>
                      <Star className="w-3.5 h-3.5" style={{ fill: GOLD }} /> {entry.blind.rating}
                    </span>
                  </div>
                  <p className="text-xs font-bold leading-relaxed" style={{ color: 'rgba(244,239,230,0.7)' }}>
                    {entry.blind.notesTop} • {entry.blind.notesHeart} • {entry.blind.notesBase}
                  </p>
                  <p className="text-[11px] font-bold flex items-center gap-1.5" style={{ color: 'rgba(244,239,230,0.55)' }}>
                    <Clock className="w-3.5 h-3.5" style={{ color: GOLD }} />
                    ثبات {entry.blind.longevityHours} ساعة • فوحان {entry.blind.sillageLabel}
                  </p>
                  {sizePills(entry, size, (s) => setSize(entry.blind.productId, s), true)}
                  <p className="font-black text-xl" style={{ color: IVORY }}>
                    <CountUp value={price} format={fmt} />
                    <span className="text-xs font-bold ms-2" style={{ color: 'rgba(244,239,230,0.55)' }}>{size}</span>
                  </p>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      {goldCta('اطلب الآن — الدفع عند الاستلام', () => openDetail(entry), { small: true })}
                    </div>
                    <button
                      type="button"
                      onClick={() => addBlind(entry)}
                      aria-label={`أضف ${entry.blind.nameAr} للسلة`}
                      className="w-11 h-11 rounded-full flex items-center justify-center border shrink-0 active:scale-90 transition-transform"
                      style={{ borderColor: BRONZE, color: IVORY }}
                    >
                      <ShoppingBag className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  // --- Detail sheet (in-place) ----------------------------------------------
  const detailSheet = detail && (
    <div className="fixed inset-0 z-50 flex" style={{ alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center' }} role="dialog" aria-modal="true" aria-label={`تفاصيل ${detail.blind.nameAr}`}>
      <button
        type="button"
        aria-label={st('إغلاق التفاصيل')}
        onClick={closeDetail}
        className="athar-fade-in absolute inset-0 cursor-default"
        style={{ backgroundColor: 'rgba(8,7,6,0.72)', backdropFilter: 'blur(8px)' }}
      />
      <div
        className="athar-sheet-in relative w-full overflow-y-auto"
        style={{
          backgroundColor: OBSIDIAN,
          color: IVORY,
          border: `1px solid ${GOLD}55`,
          maxHeight: isMobile ? '92dvh' : '88vh',
          height: isMobile ? '92dvh' : undefined,
          maxWidth: isMobile ? undefined : 'min(86vw, 1180px)',
          borderRadius: isMobile ? '20px 20px 0 0' : 24,
        }}
      >
        {isMobile && (
          <div className="sticky top-0 z-10 flex justify-center pt-3 pb-1" style={{ backgroundColor: OBSIDIAN }}>
            <span className="w-10 h-1.5 rounded-full" style={{ backgroundColor: BRONZE }} />
          </div>
        )}
        <button
          type="button"
          onClick={closeDetail}
          aria-label={st('إغلاق')}
          className="absolute top-4 end-4 z-10 w-9 h-9 rounded-full flex items-center justify-center"
          style={{ backgroundColor: 'rgba(14,13,12,0.8)', border: `1px solid ${BRONZE}`, color: IVORY }}
        >
          <X className="w-4 h-4" />
        </button>

        <div className={`grid gap-6 p-5 @[40rem]:p-7 ${isMobile ? 'grid-cols-1' : '@[48rem]:grid-cols-2'}`}>
          {/* Bottle viewer + tabs */}
          <div>
            <div className="relative rounded-3xl overflow-hidden aspect-[4/5]" style={{ border: `1px solid ${BRONZE}` }}>
              <SmartStoreImage
                key={detailTab}
                src={detail.product.imageUrl}
                alt={detail.product.name}
                className="athar-crossfade absolute inset-0 w-full h-full object-cover"
                style={
                  detailTab === 'box'
                    ? { objectPosition: '20% 20%', filter: 'sepia(0.3) saturate(1.15) brightness(0.92)', transform: 'scale(1.08)' }
                    : detailTab === 'skin'
                      ? { objectPosition: '50% 85%', filter: 'brightness(1.06) saturate(0.85)', transform: 'scale(1.05)' }
                      : undefined
                }
              />
              <div className="absolute inset-0" style={{ background: `radial-gradient(circle at 50% 40%, ${detail.blind.tint}66, transparent 65%)` }} />
              <span className="absolute top-4 start-4 px-3 py-1.5 rounded-full text-[11px] font-black" style={{ backgroundColor: 'rgba(14,13,12,0.8)', color: GOLD, border: `1px solid ${BRONZE}` }}>
                {detailTab === 'bottle' ? 'الزجاجة' : detailTab === 'box' ? 'البوكس الفاخر' : 'على الجلد'}
              </span>
            </div>
            <div className="flex gap-2 mt-3" role="tablist" aria-label="عرض الزجاجة">
              {([
                { id: 'bottle', label: 'الزجاجة' },
                { id: 'box', label: 'البوكس الفاخر' },
                { id: 'skin', label: 'على الجلد' },
              ] as { id: DetailTab; label: string }[]).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={detailTab === t.id}
                  onClick={() => setDetailTab(t.id)}
                  className="flex-1 py-2.5 rounded-full text-xs font-black transition-all"
                  style={
                    detailTab === t.id
                      ? { backgroundColor: GOLD, color: '#141210' }
                      : { border: `1px solid ${BRONZE}`, color: IVORY }
                  }
                >
                  {t.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] font-bold mt-2 text-center" style={{ color: 'rgba(244,239,230,0.45)' }}>
              نفس صورة المنتج بمقاطع وفلاتر مختلفة — لا صور إضافية
            </p>
          </div>

          {/* Info column */}
          <div className="space-y-4">
            <div>
              <span className="text-[11px] font-black tracking-[0.3em]" style={{ color: GOLD, fontFamily: 'monospace' }}>
                {detail.blind.index ? `${detail.blind.index} / 05 • ` : ''}{detail.blind.tag}
              </span>
              <h3 className="font-black text-3xl mt-1" style={{ color: IVORY }}>
                {detail.blind.nameAr}
                {detail.blind.nameEn && (
                  <span className="block text-base font-bold tracking-[0.3em] mt-1" style={{ color: GOLD }}>
                    {detail.blind.nameEn}
                  </span>
                )}
              </h3>
              <p className="text-sm font-bold mt-2 leading-relaxed" style={{ color: 'rgba(244,239,230,0.7)' }}>
                {detail.product.description ?? ''}
              </p>
              <p className="text-xs font-black mt-2 flex items-center gap-1.5" style={{ color: GOLD }}>
                <Star className="w-4 h-4" style={{ fill: GOLD }} />
                {detail.blind.rating} — {detail.blind.reviewsCount} تقييم موثّق
              </p>
            </div>

            {/* Scent pyramid */}
            <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: CARD, border: `1px solid ${BRONZE}` }}>
              <p className="font-black text-sm flex items-center gap-2">
                <Droplets className="w-4 h-4" style={{ color: GOLD }} />
                الهرم العطري
              </p>
              {[
                { label: 'الافتتاحية', value: detail.blind.notesTop },
                { label: 'القلب', value: detail.blind.notesHeart },
                { label: 'القاعدة', value: detail.blind.notesBase },
              ].map((tier) => (
                <div key={tier.label} className="flex gap-3 text-xs">
                  <span className="w-20 shrink-0 font-black" style={{ color: GOLD }}>{tier.label}</span>
                  <span className="font-bold leading-relaxed" style={{ color: 'rgba(244,239,230,0.8)' }}>{tier.value}</span>
                </div>
              ))}
            </div>

            {/* Spec meters — gold bars scaleX from the right (RTL). */}
            <div className="space-y-3" key={`${detail.product.id}-${detailSize}`}>
              {[
                { label: 'الثبات', icon: <Clock className="w-4 h-4" style={{ color: GOLD }} />, value: `${detail.blind.longevityHours} ساعة`, pct: detail.blind.longevityPct },
                { label: 'الفوحان', icon: <Wind className="w-4 h-4" style={{ color: GOLD }} />, value: detail.blind.sillageLabel, pct: detail.blind.sillagePct },
              ].map((m) => (
                <div key={m.label}>
                  <div className="flex items-center justify-between text-xs font-black mb-1.5">
                    <span className="flex items-center gap-1.5">{m.icon}{m.label}</span>
                    <span style={{ color: GOLD }}>{m.value} • {m.pct}%</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: BRONZE }}>
                    <div
                      className="athar-meter h-full rounded-full"
                      style={{ width: `${m.pct}%`, background: `linear-gradient(to left, ${GOLD}, #E8C97E)`, transformOrigin: 'right', animation: 'athar-meter 750ms cubic-bezier(0.76,0,0.24,1) both' }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Size + price */}
            {sizePills(detail, detailSize, setDetailSize)}
            <p className="font-black text-2xl" style={{ color: IVORY }}>
              <CountUp value={priceFor(detail.blind, detailSize)} format={fmt} />
              <span className="text-xs font-bold ms-2" style={{ color: 'rgba(244,239,230,0.55)' }}>{detailSize}</span>
            </p>

            {/* Bundle note + 1-Step COD */}
            <div className="rounded-2xl p-3.5 flex items-start gap-3" style={{ backgroundColor: CARD, border: `1px solid ${GOLD}66` }}>
              <Gift className="w-5 h-5 shrink-0 mt-0.5" style={{ color: GOLD }} />
              <p className="text-xs font-bold leading-relaxed" style={{ color: 'rgba(244,239,230,0.85)' }}>
                <span style={{ color: GOLD }}>الأكثر طلباً:</span> زجاجتين + بوكس 5 عينات مجاناً — وفّر {fmt(ATHAR_CONFIG.bundleSave)} + شحن مجاني. اختر «قطعتين» تحت وسيُضاف البوكس هدية مع طلبك.
              </p>
            </div>
            <div className="athar-cod">
              <CodQuickOrder
                lines={[
                  {
                    product: variantProduct(detail.product, detail.blind, detailSize),
                    size: detailSize,
                    color: '',
                    qty: 1,
                    unitPrice: priceFor(detail.blind, detailSize),
                  } as CodLineInput,
                ]}
                qtyOptions={[{ qty: 1 }, { qty: 2, saveAmount: ATHAR_CONFIG.bundleSave, freeShip: true }]}
                currency={currency}
                accent={accent}
                onAccText={onAccText}
                freeShippingThreshold={shipThreshold}
                formatPrice={fmt}
                onSubmit={onCodSubmit}
                onDone={closeDetail}
              />
            </div>
          </div>
        </div>

        {isMobile && (
          <div
            className="sticky bottom-0 z-10 flex items-center justify-between gap-3 px-5 py-3.5"
            style={{ backgroundColor: OBSIDIAN, borderTop: `1px solid ${BRONZE}` }}
          >
            <div>
              <p className="text-[11px] font-bold" style={{ color: 'rgba(244,239,230,0.55)' }}>الإجمالي — الدفع عند الاستلام</p>
              <p className="font-black text-lg" style={{ color: GOLD }}>
                <CountUp value={priceFor(detail.blind, detailSize)} format={fmt} />
              </p>
            </div>
            <button
              type="button"
              onClick={() => addBlind(detail)}
              className="px-6 py-3 rounded-full font-black text-sm active:scale-95 transition-transform"
              style={{ backgroundColor: GOLD, color: '#141210' }}
            >
              أضف للسلة
            </button>
          </div>
        )}
      </div>
    </div>
  );

  // --- Cart drawer ------------------------------------------------------------
  const cartDrawer = cartOpen && (
    <div className="fixed inset-0 z-50 flex" style={{ alignItems: isMobile ? 'flex-end' : 'stretch', justifyContent: isMobile ? 'center' : 'flex-start' }} role="dialog" aria-modal="true" aria-label="سلة التسوق">
      <button
        type="button"
        aria-label={st('إغلاق السلة')}
        onClick={() => setCartOpen(false)}
        className="athar-fade-in absolute inset-0 cursor-default"
        style={{ backgroundColor: 'rgba(8,7,6,0.72)', backdropFilter: 'blur(8px)' }}
      />
      <div
        className="athar-sheet-in relative flex flex-col overflow-hidden"
        style={{
          backgroundColor: OBSIDIAN,
          color: IVORY,
          border: `1px solid ${BRONZE}`,
          width: isMobile ? '100%' : 420,
          height: isMobile ? undefined : '100dvh',
          maxHeight: isMobile ? '88dvh' : undefined,
          borderRadius: isMobile ? '20px 20px 0 0' : 0,
          insetInlineEnd: isMobile ? undefined : 0,
          position: isMobile ? 'relative' : 'absolute',
          top: isMobile ? undefined : 0,
          bottom: isMobile ? undefined : 0,
        }}
      >
        {isMobile && (
          <div className="flex justify-center pt-3 pb-1 shrink-0">
            <span className="w-10 h-1.5 rounded-full" style={{ backgroundColor: BRONZE }} />
          </div>
        )}
        <div className="flex items-center justify-between px-5 py-4 shrink-0" style={{ borderBottom: `1px solid ${BRONZE}` }}>
          <h3 className="font-black text-lg flex items-center gap-2">
            <ShoppingBag className="w-5 h-5" style={{ color: GOLD }} />
            سلة التسوق {cartCount > 0 && <span className="text-sm" style={{ color: GOLD }}>({cartCount})</span>}
          </h3>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label={st('إغلاق السلة')}
            className="w-9 h-9 rounded-full flex items-center justify-center"
            style={{ border: `1px solid ${BRONZE}`, color: IVORY }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 min-h-0">
          {cart.length === 0 ? (
            <div className="text-center py-10 space-y-2">
              <ShoppingBag className="w-10 h-10 mx-auto" style={{ color: GOLD }} />
              <p className="font-black">سلتك فارغة</p>
              <p className="text-xs font-bold" style={{ color: 'rgba(244,239,230,0.55)' }}>
                اختر عطرك من الستائر واطلب — الدفع عند الاستلام
              </p>
            </div>
          ) : (
            <>
              {/* Tiered gold reward bar */}
              <div className="rounded-2xl p-3.5 space-y-2.5" style={{ backgroundColor: CARD, border: `1px solid ${BRONZE}` }}>
                <div className="flex items-center justify-between text-[11px] font-black">
                  <span className="flex items-center gap-1.5">
                    <Truck className="w-4 h-4" style={{ color: GOLD }} />
                    {freeShipUnlocked ? 'شحن مجاني مفعّل' : `أضف ${fmt(Math.max(0, shipThreshold - cartSubtotal))} للشحن المجاني`}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Gift className="w-4 h-4" style={{ color: GOLD }} />
                    {sampleUnlocked ? 'العينة الفاخرة مفعّلة' : 'عينة فاخرة مجاناً'}
                  </span>
                </div>
                <div className="relative h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: BRONZE }}>
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${rewardProgress * 100}%`,
                      background: `linear-gradient(to left, ${GOLD}, #E8C97E)`,
                      transformOrigin: 'right',
                    }}
                  />
                  {(freeShipUnlocked || sampleUnlocked) && (
                    <span className="athar-shimmer absolute inset-y-0 w-1/3" style={{ background: 'linear-gradient(to left, transparent, rgba(255,255,255,0.45), transparent)' }} />
                  )}
                </div>
                <div className="flex justify-between text-[10px] font-bold" style={{ color: 'rgba(244,239,230,0.5)' }}>
                  <span>{ATHAR_CONFIG.rewardTiers[0]?.label ?? 'شحن مجاني'} — {fmt(shipThreshold)}</span>
                  <span>{ATHAR_CONFIG.rewardTiers[1]?.label ?? 'عينة فاخرة مجاناً'} — {fmt(sampleThreshold)}</span>
                </div>
              </div>

              {/* Items */}
              <ul className="space-y-3">
                {cart.map((line, idx) => {
                  const discounted = bundleResult.lines[idx]?.price ?? line.price;
                  const wasDiscounted = discounted < line.price;
                  return (
                    <li key={`${line.id}-${idx}`} className="flex gap-3 rounded-2xl p-3" style={{ backgroundColor: CARD, border: `1px solid ${BRONZE}` }}>
                      <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={line.imageUrl} alt={line.name} className="w-16 h-20 rounded-xl object-cover shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="font-black text-sm truncate">{line.name}</p>
                        <p className="text-[11px] font-bold mt-0.5" style={{ color: 'rgba(244,239,230,0.55)' }}>
                          {line.selectedSize ? `${line.selectedSize} • ` : ''}{fmt(discounted)} للقطعة
                        </p>
                        <div className="flex items-center justify-between mt-2">
                          <span className="flex items-center gap-1 rounded-full" style={{ border: `1px solid ${BRONZE}` }}>
                            <button type="button" onClick={() => onUpdateQty(idx, -1)} aria-label="تقليل الكمية" className="w-7 h-7 flex items-center justify-center">
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-6 text-center text-sm font-black">{line.quantity}</span>
                            <button type="button" onClick={() => onUpdateQty(idx, 1)} aria-label="زيادة الكمية" className="w-7 h-7 flex items-center justify-center">
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </span>
                          <span className="font-black text-sm" style={{ color: GOLD }}>
                            <CountUp value={discounted * line.quantity} format={fmt} />
                            {wasDiscounted && (
                              <span className="line-through text-[11px] font-bold ms-1.5" style={{ color: 'rgba(244,239,230,0.45)' }}>
                                {fmt(line.price * line.quantity)}
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveFromCart(idx)}
                        aria-label={`${st('حذف')} ${line.name} ${st('من السلة')}`}
                        className="self-start w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                        style={{ border: `1px solid ${BRONZE}`, color: 'rgba(244,239,230,0.6)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/* 1-click upsell: Discovery Box */}
              <div className="rounded-2xl p-3.5 flex items-center gap-3" style={{ backgroundColor: CARD, border: `1px solid ${GOLD}55` }}>
                <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={ATHAR_CONFIG.discoveryBox.imageUrl} alt={ATHAR_CONFIG.discoveryBox.name} className="w-14 h-14 rounded-xl object-cover shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="font-black text-sm">{ATHAR_CONFIG.discoveryBox.name}</p>
                  <p className="text-[11px] font-bold" style={{ color: 'rgba(244,239,230,0.55)' }}>
                    5 عينات 3مل من العطور الخمسة • {fmt(ATHAR_CONFIG.discoveryBox.price)}
                  </p>
                </div>
                {discoveryInCart ? (
                  <span className="flex items-center gap-1 text-xs font-black shrink-0" style={{ color: GOLD }}>
                    <Check className="w-4 h-4" /> تمت الإضافة
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onAddToCart(ATHAR_CONFIG.discoveryBox)}
                    className="px-4 py-2 rounded-full text-xs font-black shrink-0 active:scale-95 transition-transform"
                    style={{ backgroundColor: GOLD, color: '#141210' }}
                  >
                    أضف
                  </button>
                )}
              </div>

              {/* Summary */}
              <div className="rounded-2xl p-4 space-y-2 text-sm" style={{ backgroundColor: CARD, border: `1px solid ${BRONZE}` }}>
                <div className="flex justify-between font-bold">
                  <span style={{ color: 'rgba(244,239,230,0.65)' }}>المجموع الفرعي</span>
                  <span><CountUp value={cartSubtotal} format={fmt} /></span>
                </div>
                {bundleResult.applied && bundleResult.discount > 0 && (
                  <div className="flex justify-between font-bold">
                    <span style={{ color: GOLD }}>{bundleResult.label ?? 'خصم الباقة'}</span>
                    <span style={{ color: GOLD }}>−<CountUp value={bundleResult.discount} format={fmt} /></span>
                  </div>
                )}
                <div className="flex justify-between font-bold">
                  <span style={{ color: 'rgba(244,239,230,0.65)' }}>الشحن</span>
                  <span style={{ color: shippingFee === 0 ? GOLD : IVORY }}>
                    {shippingFee === 0 ? 'مجاني' : fmt(shippingFee)}
                  </span>
                </div>
                <div className="flex justify-between font-black text-base pt-2" style={{ borderTop: `1px solid ${BRONZE}` }}>
                  <span>الإجمالي</span>
                  <span style={{ color: GOLD }}><CountUp value={grandTotal} format={fmt} /></span>
                </div>
                <p className="text-[11px] font-bold text-center pt-1" style={{ color: 'rgba(244,239,230,0.5)' }}>
                  الدفع عند الاستلام — اطلب من صفحة العطر وسيصلك طلبك خلال 24–48 ساعة
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  // --- Below the fold: collection grid, reviews, footer ----------------------
  const belowFold = (
    <div style={{ backgroundColor: OBSIDIAN, color: IVORY }}>
      {restProducts.length > 0 && (
        <section className="max-w-[1380px] mx-auto px-4 @[40rem]:px-6 py-10">
          <div className="flex items-end justify-between gap-3 mb-5">
            <div>
              <p className="text-[11px] font-black tracking-[0.3em]" style={{ color: GOLD }}>THE FULL COLLECTION</p>
              <h3 className="font-black text-2xl mt-1">المجموعة الكاملة</h3>
            </div>
            <span className="text-xs font-bold" style={{ color: 'rgba(244,239,230,0.55)' }}>
              {products.length} عطراً في المتجر
            </span>
          </div>
          <div className="grid grid-cols-2 @[48rem]:grid-cols-3 @[64rem]:grid-cols-5 gap-3">
            {restProducts.slice(0, 15).map((p) => (
              <article key={p.id} className="rounded-3xl overflow-hidden" style={{ backgroundColor: CARD, border: `1px solid ${BRONZE}` }}>
                <button type="button" onClick={() => openPoolDetail(p)} className="block w-full text-start" aria-label={`تفاصيل ${p.name}`}>
                  <SmartStoreImage decoding="async" src={p.imageUrl} alt={p.name} className="w-full aspect-[4/5] object-cover" loading="lazy" />
                </button>
                <div className="p-3 space-y-2">
                  <p className="font-black text-sm leading-snug line-clamp-2 min-h-10">{p.name}</p>
                  <p className="text-xs font-bold flex items-center gap-1" style={{ color: GOLD }}>
                    <Star className="w-3.5 h-3.5" style={{ fill: GOLD }} /> {p.rating ?? 4.8}
                    <span style={{ color: 'rgba(244,239,230,0.5)' }}>({p.reviewsCount ?? 0})</span>
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black">{fmt(p.price)}</span>
                    <button
                      type="button"
                      onClick={() => onAddToCart(p, '100مل')}
                      aria-label={`أضف ${p.name} للسلة`}
                      className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 active:scale-90 transition-transform"
                      style={{ backgroundColor: GOLD, color: '#141210' }}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Verified reviews strip */}
      <section className="border-t" style={{ borderColor: BRONZE }}>
        <div className="max-w-[1380px] mx-auto px-4 @[40rem]:px-6 py-10">
          <div className="flex flex-col @[40rem]:flex-row @[40rem]:items-center gap-4 @[40rem]:gap-8">
            <div className="shrink-0">
              <p className="font-black text-4xl" style={{ color: GOLD }}>
                4.9 <Star className="inline w-6 h-6 mb-1" style={{ fill: GOLD }} />
              </p>
              <p className="text-xs font-bold mt-1" style={{ color: 'rgba(244,239,230,0.6)' }}>
                من 620+ تقييم موثّق • مشتريات مؤكدة
              </p>
            </div>
            <div className="flex-1 grid grid-cols-2 @[40rem]:grid-cols-5 gap-2">
              {blinds.map((entry) => (
                <button
                  key={entry.blind.productId}
                  type="button"
                  onClick={() => openDetail(entry)}
                  className="rounded-2xl px-3 py-3 text-start transition-transform active:scale-95"
                  style={{ backgroundColor: CARD, border: `1px solid ${BRONZE}` }}
                >
                  <span className="flex items-center gap-1 text-sm font-black" style={{ color: GOLD }}>
                    <Star className="w-3.5 h-3.5" style={{ fill: GOLD }} /> {entry.blind.rating}
                  </span>
                  <span className="block text-xs font-black mt-1 truncate">{entry.blind.nameAr}</span>
                  <span className="block text-[11px] font-bold" style={{ color: 'rgba(244,239,230,0.5)' }}>
                    {entry.blind.reviewsCount} تقييم
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 mt-6 text-xs font-bold" style={{ color: 'rgba(244,239,230,0.6)' }}>
            <span className="flex items-center gap-1.5"><BadgeCheck className="w-4 h-4" style={{ color: GOLD }} /> تقييمات من مشتريات مؤكدة فقط</span>
            <span className="flex items-center gap-1.5"><ShieldCheck className="w-4 h-4" style={{ color: GOLD }} /> استبدال مجاني خلال 14 يوماً</span>
            <span className="flex items-center gap-1.5"><Truck className="w-4 h-4" style={{ color: GOLD }} /> شحن مجاني للطلبات فوق {fmt(shipThreshold)}</span>
            <span className="flex items-center gap-1.5"><Timer className="w-4 h-4" style={{ color: GOLD }} /> توصيل خلال 24–48 ساعة</span>
          </div>
        </div>
      </section>

      {/* Minimal luxury footer */}
      <footer className="border-t" style={{ borderColor: BRONZE }}>
        <div className="max-w-[1380px] mx-auto px-4 @[40rem]:px-6 py-8 flex flex-col @[40rem]:flex-row items-center justify-between gap-4">
          <div className="text-center @[40rem]:text-start">
            <p className="font-black text-xl">
              أَثَر <span className="text-xs font-bold tracking-[0.3em]" style={{ color: GOLD }}>ATHAR</span>
            </p>
            <p className="text-xs font-bold mt-1" style={{ color: 'rgba(244,239,230,0.55)' }}>
              {storeName} — عطر يترك أثراً • الدفع عند الاستلام
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'rgba(244,239,230,0.6)' }}>
            <span className="flex items-center gap-1.5"><Sparkles className="w-4 h-4" style={{ color: GOLD }} /> Extrait de Parfum</span>
            <span className="flex items-center gap-1.5"><Package className="w-4 h-4" style={{ color: GOLD }} /> تغليف هدايا فاخر</span>
          </div>
          <p className="text-[11px] font-bold" style={{ color: 'rgba(244,239,230,0.4)' }}>
            جميع الحقوق محفوظة © 2026 {storeName}
          </p>
        </div>
      </footer>
    </div>
  );

  return (
    <div
      dir="rtl"
      className="@container athar-root w-full overflow-x-clip"
      style={{ backgroundColor: OBSIDIAN, color: IVORY, fontFamily: "var(--store-font-family, 'Noto Naskh Arabic', 'Amiri', serif)" }}
    >
      <style>{`
        .athar-blind:hover .athar-plus { transform: rotate(90deg); }
        .athar-blind:hover .athar-spine-glow { opacity: 0.55; }
        .athar-blind:hover .athar-spine-title-wrap { transform: translateY(-4px); }
        .athar-spine-title-wrap { transition: transform 300ms ease; }
        .athar-breathe { animation: athar-breathe 12s ease-in-out infinite; }
        .athar-meter { animation: athar-meter 750ms cubic-bezier(0.76,0,0.24,1) both; }
        .athar-crossfade { animation: athar-crossfade 220ms ease both; }
        .athar-fade-in { animation: athar-fade-in 250ms ease both; }
        .athar-sheet-in { animation: athar-sheet-in 450ms cubic-bezier(0.76,0,0.24,1) both; }
        .athar-shimmer { animation: athar-shimmer 1.8s ease-in-out infinite; }
        @keyframes athar-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes athar-bottle-in { from { opacity: 0; transform: scale(1.14) translateX(40px); } to { opacity: 1; transform: scale(1) translateX(0); } }
        @keyframes athar-breathe { 0%, 100% { opacity: 0.45; transform: scale(1); } 50% { opacity: 0.8; transform: scale(1.06); } }
        @keyframes athar-meter { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        @keyframes athar-crossfade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes athar-fade-in { from { opacity: 0; } to { opacity: 1; } }
        @keyframes athar-sheet-in { from { opacity: 0; transform: translateY(24px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes athar-shimmer { from { transform: translateX(100%); } to { transform: translateX(-100%); } }
        @media (hover: none), (pointer: coarse) {
          .athar-blind:hover .athar-plus { transform: none; }
        }
        @media (prefers-reduced-motion: reduce) {
          .athar-breathe, .athar-meter, .athar-crossfade, .athar-fade-in, .athar-sheet-in, .athar-shimmer { animation: none !important; }
          .athar-blind, .athar-showcase { transition-duration: 0.01ms !important; }
        }
      `}</style>

      {isMobile ? (
        <div style={{ backgroundColor: OBSIDIAN }}>
          {header}
          <div className="px-4 pt-2 pb-4">
            <p className="text-[11px] font-black tracking-[0.3em]" style={{ color: GOLD }}>ATHAR // LUXURY PERFUME</p>
            <h1 className="font-black text-[29px] @[40rem]:text-[clamp(2.75rem,4.5cqw,4.25rem)] mt-1 leading-[1.2]">عطور تترك أثراً</h1>
            <p className="text-xs font-bold mt-1.5 leading-relaxed" style={{ color: 'rgba(244,239,230,0.6)' }}>
              خمسة عطور شرقية فاخرة بثبات يدوم طوال اليوم — اختر عطرك واطلب، والدفع عند الاستلام.
            </p>
          </div>
          {mobileAccordion}
        </div>
      ) : (
        desktopStage
      )}

      {belowFold}
      {detailSheet}
      {cartDrawer}

      {/* Floating cart button (mobile, when the drawer is closed) */}
      {isMobile && cartCount > 0 && !cartOpen && (
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          aria-label={`${st('عرض السلة')} — ${cartCount} ${st('منتج')}`}
          className="fixed bottom-5 start-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-5 py-3 rounded-full font-black text-sm shadow-2xl active:scale-95 transition-transform"
          style={{ backgroundColor: GOLD, color: '#141210' }}
        >
          <ShoppingBag className="w-4 h-4" />
          عرض السلة • <CountUp value={grandTotal} format={fmt} />
        </button>
      )}

      {/* Desktop: scroll hint to the collection below the fold */}
      {!isMobile && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: window.innerHeight, behavior: 'smooth' })}
          aria-label="انتقل للمجموعة الكاملة"
          className="fixed bottom-5 start-1/2 -translate-x-1/2 z-30 w-10 h-10 rounded-full flex items-center justify-center"
          style={{ backgroundColor: 'rgba(14,13,12,0.7)', border: `1px solid ${BRONZE}`, color: GOLD }}
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      )}
    </div>
  );
};

export default AtharBlinds;
