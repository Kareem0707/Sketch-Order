// MonolithDrop — MONOLITH (streetwear / drop culture), Special tier.
// Phase 3 first bespoke template (2026-12-16). Locked art direction:
// raw architectural brutalism, 45deg chamfered clip-path frames,
// kinetic split-headlines, drop badges, editorial lookbook slabs.
// Dual-native: desktop = diagonal split hero + vertical index rail +
// velocity ticker + dual-shutter hover reveals; mobile = full-bleed
// 9:16 lookbook hero + snap drop deck + thumb sticky bar opening a
// bottom-sheet size/quick-add. Never stacked/stretched, no hover-only
// critical actions. Cart/checkout = real shared cart + 1-step COD via
// onCodSubmit (same contract as Inferno). Accent via smart colour
// tokens (WCAG AA+). Arabic-first, header pill flips en/LTR.
import { getProductCardCtaLabel } from '../../lib/storefront/productCta';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MerchantLogoMark } from './BrandLogoMark';
import { ArrowDown, Check, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import type { BundleResult } from '../templateFeatures';
import type { CodFields, CodOrder, CodSubmitResult } from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y } from './checkoutFieldA11y';
import { StoreLanguagePill, useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { SketchBadge } from '../footer/SketchBadge';
import { SketchSelect } from '../ui/SketchSelect';
import { EGYPT_GOVERNORATES } from '../../lib/governorates';
import { deriveSpecialAccentTokens, specialAccentVars } from '../../utils/special-color-tokens';
import { ClipFrame } from '../special/primitives/frames';
import { VerticalIndexRail } from '../special/primitives/navigation';
import { AutoFitText } from './AutoFitText';
import { variantPolicyFor, sanitizeCartSize, cartSizeLabel } from '../../utils/variantPolicy';
import { SpecialBottomSheet } from '../special/primitives/SpecialBottomSheetLazy';
import { SnapDeck } from '../special/primitives/snap-deck';
import { VelocityMarquee } from '../special/primitives/scroll-art';
import { usePrefersReducedMotion } from '../special/primitives/hooks';

import { SmartStoreImage } from './SmartStoreImage';
export interface MonolithDropProps {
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
  initialLang?: StoreLanguage;
  onLangChange?: (lang: StoreLanguage) => void;
  firstFoldOnly?: boolean;
  isCover?: boolean;
}

// Hero photo: verified 2026-12-16 (HEAD 200 + viewed, no women, no
// brands) — see evidence file. Replaced below once sourcing lands.
const HERO_IMG =
  'https://images.pexels.com/photos/8206226/pexels-photo-8206226.jpeg?auto=compress&cs=tinysrgb&w=1600';

const BG = '#0A0A0B';
const CARD = '#141416';
const INK = '#F4F2ED';

const COPY = {
  ar: {
    drop: 'دروب 001 — تشكيلة محدودة متاحة دلوقتي',
    pieces: 'قطعة في الدروب',
    headlineA: 'الخرسانة',
    headlineB: 'بتلبس',
    sub: 'ستريت وير مصري بقصّات أوفرسايز وخامات تقيلة. كل دروب كمية محدودة، ولما يخلص مش بيرجع.',
    shop: 'تسوق تشكيلة الدروب',
    from: 'يبدأ من',
    lookbook: 'اللوك بوك',
    manifesto: 'مانيفستو',
    products: 'كل القطع',
    all: 'الكل',
    quickAdd: 'إضافة سريعة',
    chooseSize: 'اختار المقاس',
    addToCart: 'ضيف للسلة',
    added: 'اتضافت للسلة ✓',
    cart: 'السلة',
    empty: 'السلة فاضية — اختار قطعة من الدروب.',
    subtotal: 'المجموع',
    shipping: 'الشحن',
    total: 'الإجمالي عند الاستلام',
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', browse: 'تصفح المنتجات',
    name: 'الاسم بالكامل',
    phone: 'رقم الموبايل',
    gov: 'المحافظة',
    address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…',
    done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    size: 'المقاس',
    footer: 'دروبات محدودة. خامات تقيلة. قصّات ما بتعتذرش.',
    chapters: ['الدروب', 'اللوك بوك', 'القطع', 'المانيفستو'],
  },
  en: {
    drop: 'DROP 001 — LIVE NOW',
    pieces: 'pieces in the drop',
    headlineA: 'CONCRETE',
    headlineB: 'YOU WEAR',
    sub: 'Egyptian streetwear, oversized cuts, heavyweight fabric. Every drop is limited — when it is gone, it is gone.',
    shop: 'SHOP THE DROP',
    from: 'FROM',
    lookbook: 'LOOKBOOK',
    manifesto: 'MANIFESTO',
    products: 'ALL PIECES',
    all: 'ALL',
    quickAdd: 'QUICK ADD',
    chooseSize: 'Choose size',
    addToCart: 'ADD TO CART',
    added: 'Added to cart ✓',
    cart: 'CART',
    empty: 'Your cart is empty — pick a piece from the drop.',
    subtotal: 'Subtotal',
    shipping: 'Shipping',
    total: 'Total on delivery',
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', browse: 'Browse products',
    name: 'Full name',
    phone: 'Mobile number',
    gov: 'Governorate',
    address: 'Full address',
    sending: 'Sending…',
    done: 'Order received ✓ We will call to confirm.',
    size: 'Size',
    footer: 'Limited drops. Heavyweight fabric. Cuts that never apologise.',
    chapters: ['DROP', 'LOOKBOOK', 'PIECES', 'MANIFESTO'],
  },
} as const;

const MONO_CSS = `
@keyframes mono-rise{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}
@keyframes mono-slab{from{clip-path:polygon(0 0,0 0,0 100%,0 100%)}to{clip-path:polygon(0 0,100% 0,100% 100%,0 100%)}}
.mono-rise{animation:mono-rise .7s cubic-bezier(.22,1,.36,1) both}
.mono-shutter{position:relative;overflow:hidden}
.mono-shutter::before,.mono-shutter::after{content:"";position:absolute;inset-block:0;width:51%;background:var(--special-accent-strong);z-index:2;transition:transform .55s cubic-bezier(.7,0,.2,1);pointer-events:none}
.mono-shutter::before{inset-inline-start:0;transform:translateX(-102%)}
.mono-shutter::after{inset-inline-end:0;transform:translateX(102%)}
[dir="rtl"] .mono-shutter::before{transform:translateX(102%)}
[dir="rtl"] .mono-shutter::after{transform:translateX(-102%)}
@media(hover:hover){.mono-card:hover .mono-shutter::before,.mono-card:hover .mono-shutter::after{transform:translateX(0);opacity:.16}}
.mono-card img{transition:transform .6s cubic-bezier(.22,1,.36,1)}
@media(hover:hover){.mono-card:hover img{transform:scale(1.05)}}
.mono-tap{min-width:44px;min-height:44px}
.mono-tap:active{transform:scale(.96)}
.mono-focus:focus-visible{outline:2px solid var(--special-accent-text);outline-offset:3px}
@media(prefers-reduced-motion:reduce){.mono-rise{animation:none}.mono-card img,.mono-shutter::before,.mono-shutter::after{transition:none}.mono-tap:active{transform:none}}
`;

export const MonolithDrop: React.FC<MonolithDropProps> = (props) => {
  const {
    products, accent, formatPrice, layout, cart, onAddToCart,
    onUpdateQty, onRemoveFromCart, cartSubtotal, shippingFee, grandTotal,
    onCodSubmit, storeName, initialLang, onLangChange,
    firstFoldOnly = false, isCover = false,
  } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#D8FF3D', { bg: BG, card: CARD });
  const ctx = useStoreLanguage();
  const [lang, setLang] = useState<StoreLanguage>(initialLang ?? ctx.lang ?? 'ar');
  // Controlled sync (2026-12-23): Studio/demo/live external language
  // changes must flip this template instantly. Ref guard: only a
  // CHANGE of the incoming prop/context syncs, so en covers with no
  // provider and internal pill flips are never fought.
  const langSyncRef = useRef(initialLang ?? ctx.lang);
  useEffect(() => {
    const incoming = initialLang ?? ctx.lang;
    if (incoming && incoming !== langSyncRef.current) {
      langSyncRef.current = incoming;
      setLang(incoming);
    }
  }, [initialLang, ctx.lang]);
  const t = COPY[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const rootRef = useRef<HTMLDivElement>(null);
  const [chapter, setChapter] = useState('drop');
  const [filter, setFilter] = useState('ALL');
  const [active, setActive] = useState<CustomProduct | null>(null);
  const [size, setSize] = useState('L');
  const [color, setColor] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [fields, setFields] = useState<CodFields>({ name: '', phone: '', governorate: EGYPT_GOVERNORATES[0], address: '' });
  const [sending, setSending] = useState(false);
  const [doneId, setDoneId] = useState('');
  const [error, setError] = useState('');

  const visible = useMemo(() => products.filter((p) => p.visible !== false), [products]);
  // Tabs from actual resolved products; stale selection fails
  // safe to ALL (zero empty grids, Task A).
  const { tabs: categories, active: activeFilter } = useMemo(
    () => deriveActiveCategories(visible, { allLabel: 'ALL', selected: filter }),
    [visible, filter],
  );
  const shown = filterByActiveCategory(visible, activeFilter, 'ALL');
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const heroImg = HERO_IMG.startsWith('http') ? HERO_IMG : visible[0]?.imageUrl;

  const scrollTo = (id: string) => {
    setChapter(id);
    if (isCover) return;
    rootRef.current?.querySelector(`[data-mono-section="${id}"]`)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  };
  const flipLang = () => {
    const next: StoreLanguage = lang === 'ar' ? 'en' : 'ar';
    setLang(next);
    onLangChange?.(next);
  };
  const openQuickAdd = (p: CustomProduct) => {
    if (isCover) return;
    setActive(p);
    const opts = variantPolicyFor(p).options;
    setSize(opts.includes('L') ? 'L' : opts[0] ?? '');
    setColor(p.colors?.[0]?.name ?? '');
  };
  const confirmAdd = (chosenSize?: string) => {
    if (!active) return;
    onAddToCart(active, sanitizeCartSize(active, chosenSize ?? size), color);
    setActive(null);
    setToast(t.added);
    window.setTimeout(() => setToast(''), 2600);
  };
  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submit = async () => {
    if (!checkoutA11y.validate(
      { name: fields.name, phone: fields.phone, address: fields.address },
      { lang },
    )) {
      setError(lang === 'ar' ? 'كمّل الاسم ورقم الموبايل والعنوان.' : 'Complete name, phone and address.');
      return;
    }
    if (!fields.name.trim() || !fields.phone.trim() || !fields.address.trim()) {
      setError(lang === 'ar' ? 'كمّل الاسم ورقم الموبايل والعنوان.' : 'Complete name, phone and address.');
      return;
    }
    setSending(true);
    setError('');
    const res = await onCodSubmit(fields, {
      lines: cart.map((i) => ({ product: i, size: i.selectedSize ?? '', color: i.selectedColor ?? '', qty: i.quantity, unitPrice: i.price })),
      total: grandTotal,
    });
    setSending(false);
    if (res.ok) setDoneId(res.orderId ?? 'OK');
    else setError(res.error ?? (lang === 'ar' ? 'حصلت مشكلة، جرّب تاني.' : 'Something failed, try again.'));
  };

  const price = (p: CustomProduct) => (
    <span className="flex items-baseline gap-2">
      <span className="text-base font-black tabular-nums" style={{ color: tokens.accentText }}>{formatPrice(p.price)}</span>
      {p.originalPrice && p.originalPrice > p.price ? (
        <span className="text-xs font-bold line-through tabular-nums" style={{ color: tokens.mutedText }}>{formatPrice(p.originalPrice)}</span>
      ) : null}
    </span>
  );

  const productCard = (p: CustomProduct, tall = false) => (
    <article key={p.id} className="mono-card" data-mono-product={p.id}>
      <ClipFrame variant="chamfer-sm" surface={CARD}>
        <div className="mono-shutter" data-decorative-pseudo style={{ aspectRatio: tall ? '3/4' : '4/5', background: CARD }}>
          <SmartStoreImage src={p.imageUrl} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
          {p.badge ? (
            <span className="absolute top-3 start-3 z-[3] px-2.5 py-1 text-[11px] font-black tracking-wider"
              style={{ background: tokens.accentStrong, color: tokens.accentInk, clipPath: 'polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)' }}>
              {p.badge}
            </span>
          ) : null}
        </div>
        <div className="p-4">
          <p className="text-[11px] font-black tracking-[0.18em]" style={{ color: tokens.mutedText }}>{p.category}</p>
          <h3 className={`mt-1 line-clamp-2 min-h-[2.6em] font-black leading-snug ${desktop ? 'text-[15px]' : 'text-[13.5px]'}`} style={{ color: INK }}>{p.name}</h3>
          <div className={desktop
            ? 'mt-2 flex items-center justify-between gap-2'
            : 'mt-2 flex flex-col items-stretch gap-2 whitespace-nowrap tabular-nums'}>
            {price(p)}
            <button type="button" onClick={() => openQuickAdd(p)} aria-label={`${getProductCardCtaLabel(p, lang)}: ${p.name}`}
              className="mono-tap mono-focus px-4 text-[13px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk, clipPath: 'polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px)' }}>
              {getProductCardCtaLabel(p, lang)}
            </button>
          </div>
        </div>
      </ClipFrame>
    </article>
  );

  const header = (
    <header className={`absolute inset-x-0 top-0 z-40 flex items-center justify-between gap-3 py-4 ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))]' : 'px-5'}`}
      style={{ paddingTop: 'max(16px, env(safe-area-inset-top))' }}>
      <span className="flex min-w-0 items-center gap-2.5"><MerchantLogoMark size={desktop ? 36 : 32} background={tokens.accentStrong} /><span className={`flex min-w-0 items-baseline font-black tracking-[0.18em] ${desktop ? 'text-[20px]' : 'text-[17px]'}`} style={{ color: INK }} data-paradigm-wordmark>
        <span className="min-w-0 truncate">{(storeName || 'MONOLITH').toUpperCase()}</span>
        <span className="shrink-0" style={{ color: tokens.accentText }}>▮</span>
      </span></span>
      <span className="flex shrink-0 items-center gap-2">
        <StoreLanguagePill value={lang} dark onChange={isCover ? undefined : () => flipLang()} />
        <button type="button" onClick={() => !isCover && setCartOpen(true)} aria-label={t.cart}
          className="mono-tap mono-focus relative grid place-items-center px-3 font-black"
          style={{ background: 'rgba(10,10,11,.72)', color: INK, border: `1px solid ${tokens.hairlineStrong}`, backdropFilter: 'blur(10px)' }}>
          <ShoppingBag className="h-5 w-5" aria-hidden="true" />
          {cartCount > 0 ? (
            <span className="absolute -top-2 -end-2 grid h-5 min-w-5 place-items-center px-1 text-[11px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{cartCount}</span>
          ) : null}
        </button>
      </span>
    </header>
  );

  const heroCopy = (
    <div className="mono-rise">
      <p className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-black tracking-[0.2em]"
        style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
        {t.drop} · {visible.length} {t.pieces}
      </p>
      <AutoFitText as="h1" maxLines={2} minPx={desktop ? 48 : 32} hardFloor
        className={`mt-4 font-black uppercase ${desktop ? 'leading-[1.02]' : 'leading-[1.1]'}`}
        style={{ color: INK, fontSize: desktop ? 'clamp(56px,6vw,104px)' : 'clamp(38px,10.5vw,48px)', letterSpacing: '-0.01em' }}>
        {t.headlineA}
        <span className="block" style={{ color: 'transparent', WebkitTextStroke: `2px ${tokens.accentText}` }}>{t.headlineB}</span>
      </AutoFitText>
      <p className={`mt-4 max-w-[520px] font-semibold leading-relaxed ${desktop ? 'text-[17px]' : 'line-clamp-2 text-[15px]'}`} style={{ color: tokens.mutedText }}>{t.sub}</p>
      <button type="button" onClick={() => scrollTo('pieces')}
        className={`mono-tap mono-focus mt-6 inline-flex items-center gap-2 px-7 text-sm font-black tracking-wider ${desktop ? 'h-[52px]' : 'h-[46px]'}`}
        style={{ background: tokens.accentStrong, color: tokens.accentInk, clipPath: 'polygon(14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%,0 14px)' }}>
        {t.shop} <ArrowDown className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );

  const hero = desktop ? (
    <section data-mono-section="drop" data-image-decor-scope className="relative overflow-hidden" style={{ minHeight: firstFoldOnly ? 800 : '100dvh', background: BG }}>
      <div className="absolute inset-y-0 end-0" style={{ width: 'min(58%, 980px)', clipPath: 'polygon(18% 0,100% 0,100% 100%,0 100%)' }}>
        {heroImg ? <SmartStoreImage slot="hero-desktop" src={heroImg} alt="" className="h-full w-full object-cover" fetchPriority="high" /> : null}
        <div data-decorative-over-image aria-hidden="true" className="absolute inset-0" style={{ background: `linear-gradient(to ${dir === 'rtl' ? 'left' : 'right'}, ${BG} 4%, transparent 46%)` }} />
      </div>
      <div aria-hidden="true" className="absolute inset-y-0 end-[52%] w-px rotate-[9deg]" style={{ background: tokens.hairlineStrong }} />
      {header}
      <div className="relative z-10 flex min-h-[inherit] items-center px-[max(56px,calc((100%_-_1380px)/2_+_56px))]" style={{ minHeight: firstFoldOnly ? 800 : '100dvh' }}>
        <div className="w-[46%] max-w-[620px]">{heroCopy}</div>
      </div>
      <p aria-hidden="true" data-decorative-in-scope className="absolute bottom-6 z-10 text-[13px] font-black tracking-[0.24em]"
        style={{ color: tokens.mutedText, insetInlineStart: 'max(56px, calc((100% - 1380px) / 2 + 56px))' }}>
        01 / DROP — {visible.length} {t.pieces}{visible.length ? ` — ${t.from} ${formatPrice(Math.min(...visible.map((p) => p.price)))}` : ''}
      </p>
    </section>
  ) : (
    <section data-mono-section="drop" className="relative overflow-hidden" style={{ minHeight: firstFoldOnly ? 844 : '100svh', background: BG }}>
      {heroImg ? <SmartStoreImage slot="hero-desktop" src={heroImg} alt="" className="absolute inset-0 h-full w-full object-cover" fetchPriority="high" style={{ aspectRatio: '9/16' }} /> : null}
      <div data-decorative-over-image aria-hidden="true" className="absolute inset-0" style={{ background: `linear-gradient(to top, ${BG} 26%, transparent 62%)` }} />
      <div aria-hidden="true" className="absolute inset-x-0 top-[54%] h-px -rotate-6" style={{ background: tokens.hairlineStrong }} />
      {header}
      <div className="relative z-10 flex flex-col justify-end px-5" style={{ minHeight: firstFoldOnly ? 844 : '100svh', paddingBottom: 'max(96px, calc(env(safe-area-inset-bottom) + 88px))' }}>
        {heroCopy}
      </div>
    </section>
  );

  if (firstFoldOnly) {
    return (
      <div ref={rootRef} dir={dir} data-monolith-cover data-special-template="monolith" className="relative overflow-hidden"
        style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
        <style>{MONO_CSS}</style>
        {hero}
      </div>
    );
  }

  const cartBody = doneId ? (
    <p className="flex items-center gap-2 py-8 text-base font-black" style={{ color: tokens.accentText }}>
      <Check className="h-6 w-6" aria-hidden="true" /> {t.done} <span className="tabular-nums">({doneId})</span>
    </p>
  ) : cart.length === 0 ? (
    <p className="py-8 font-bold" style={{ color: tokens.mutedText }}>{t.empty}</p>
  ) : (
    <div>
      <ul className="divide-y" style={{ borderColor: tokens.hairline }}>
        {cart.map((item, i) => (
          <li key={`${item.id}-${item.selectedSize}-${item.selectedColor}-${i}`} className="flex gap-3 py-3">
            <SmartStoreImage slot="thumbnail" src={item.imageUrl} alt="" className="h-16 w-14 shrink-0 object-cover" style={{ clipPath: 'polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)' }} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-black" style={{ color: INK }}>{item.name}</p>
              <p className="text-xs font-bold" style={{ color: tokens.mutedText }}>{cartSizeLabel(item, item.selectedSize) ? `${t.size}: ${cartSizeLabel(item, item.selectedSize)}` : ''}{item.selectedColor ? `${cartSizeLabel(item, item.selectedSize) ? ' · ' : ''}${item.selectedColor}` : ''}</p>
              <div className="mt-1 flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <button type="button" aria-label="-" className="mono-tap mono-focus grid place-items-center" style={{ border: `1px solid ${tokens.hairlineStrong}`, color: INK }} onClick={() => onUpdateQty(i, -1)}><Minus className="h-4 w-4" /></button>
                  <span className="w-8 text-center font-black tabular-nums" style={{ color: INK }}>{item.quantity}</span>
                  <button type="button" aria-label="+" className="mono-tap mono-focus grid place-items-center" style={{ border: `1px solid ${tokens.hairlineStrong}`, color: INK }} onClick={() => onUpdateQty(i, 1)}><Plus className="h-4 w-4" /></button>
                </span>
                <span className="font-black tabular-nums" style={{ color: tokens.accentText }}>{formatPrice(item.price * item.quantity)}</span>
              </div>
            </div>
            <button type="button" aria-label="×" className="mono-tap mono-focus self-start" style={{ color: tokens.mutedText }} onClick={() => onRemoveFromCart(i)}><X className="h-5 w-5" /></button>
          </li>
        ))}
      </ul>
      <dl className="mt-4 space-y-1.5 text-sm font-bold" style={{ color: tokens.mutedText }}>
        <div className="flex justify-between"><dt>{t.subtotal}</dt><dd className="tabular-nums">{formatPrice(cartSubtotal)}</dd></div>
        <div className="flex justify-between"><dt>{t.shipping}</dt><dd className="tabular-nums">{formatPrice(shippingFee)}</dd></div>
        <div className="flex justify-between text-base font-black" style={{ color: INK }}><dt>{t.total}</dt><dd className="tabular-nums">{formatPrice(grandTotal)}</dd></div>
      </dl>
      <form
        noValidate
        className="mt-5 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {([['name', t.name], ['phone', t.phone], ['address', t.address]] as const).map(([key, label]) => (
          <label key={key} className="grid gap-1 text-xs font-black" style={{ color: tokens.mutedText }}
            {...checkoutA11y.labelProps(key)}>
            {label}
            <input value={fields[key]} onChange={(e) => setFields({ ...fields, [key]: e.target.value })}
              {...checkoutA11y.fieldProps(key, undefined, { lang })}
              className="mono-focus min-h-11 px-3 text-sm font-bold"
              style={{ background: BG, color: INK, border: `1px solid ${tokens.hairlineStrong}` }} />
            {checkoutA11y.errorEl(key)}
          </label>
        ))}
        <label className="grid gap-1 text-xs font-black" style={{ color: tokens.mutedText }}
          {...checkoutA11y.labelProps('governorate')}>
          {t.gov}
          <SketchSelect id={checkoutA11y.fieldId('governorate')}
            dataAttributes={{ 'data-checkout-field': 'governorate' }}
            value={fields.governorate} onChange={(v) => setFields({ ...fields, governorate: v })}
            options={EGYPT_GOVERNORATES.map((g) => ({ value: g, label: g }))} aria-label={t.gov} theme="dark" />
        </label>
        {error ? <p role="alert" className="text-sm font-black" style={{ color: tokens.accentText }}>{error}</p> : null}
        <button type="submit" disabled={sending || !codTurnstileReady}
          className="mono-tap mono-focus w-full px-5 text-sm font-black tracking-wide disabled:opacity-60"
          style={{ background: tokens.accentStrong, color: tokens.accentInk, clipPath: 'polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px)' }}>
          {sending ? t.sending : t.checkout}
        </button>
      </form>
    </div>
  );

  return (
    <div ref={rootRef} dir={dir} data-monolith data-special-template="monolith" className="relative overflow-x-clip"
      style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
      <style>{MONO_CSS}</style>
      {hero}

      <VelocityMarquee baseDuration={26}>
        <span className="flex items-center gap-8 pe-8 text-sm font-black tracking-[0.24em] uppercase" style={{ color: tokens.accentText }}>
          {Array.from({ length: 6 }).map((_, i) => <span key={i}>{storeName || 'MONOLITH'} ▮ {t.drop} ▮</span>)}
        </span>
      </VelocityMarquee>

      {desktop ? (
        <VerticalIndexRail
          items={[
            { id: 'drop', label: t.chapters[0] },
            { id: 'lookbook', label: t.chapters[1] },
            { id: 'pieces', label: t.chapters[2] },
            { id: 'manifesto', label: t.chapters[3] },
          ]}
          activeId={chapter}
          onSelect={scrollTo}
        />
      ) : null}

      <section data-mono-section="lookbook" className={desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))] py-12' : 'px-5 py-12'}>
        <h2 className={`font-black uppercase tracking-tight ${desktop ? 'text-[42px]' : 'text-[28px]'}`} style={{ color: INK }}>
          02 — {t.lookbook}
        </h2>
        {desktop ? (
          <div className="mt-8 grid grid-cols-12 gap-4">
            {visible.slice(0, 4).map((p, i) => (
              <div key={p.id} className={i === 0 ? 'col-span-7' : i === 1 ? 'col-span-5 mt-16' : i === 2 ? 'col-span-5 -mt-8' : 'col-span-7 mt-8'}>
                {productCard(p, i % 2 === 0)}
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-6 -mx-5">
            <SnapDeck itemWidth="78%" ariaLabel={t.lookbook}>
              {visible.slice(0, 6).map((p) => productCard(p, true))}
            </SnapDeck>
          </div>
        )}
      </section>

      <section data-mono-section="pieces"
        className={desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))] py-12' : 'px-3.5 py-12'}
        style={{ background: tokens.surfaceTint }}>
        <h2 className={`font-black uppercase tracking-tight ${desktop ? 'text-[42px]' : 'text-[28px]'}`} style={{ color: INK }}>
          03 — {t.products}
        </h2>
        <div className="mt-6 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={t.products}>
          {categories.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={activeFilter === c} onClick={() => setFilter(c)}
              className="mono-tap mono-focus shrink-0 px-4 text-[13px] font-black tracking-wider"
              style={activeFilter === c
                ? { background: tokens.accentStrong, color: tokens.accentInk }
                : { background: 'transparent', color: tokens.mutedText, border: `1px solid ${tokens.hairlineStrong}` }}>
              {c === 'ALL' ? t.all : c}
            </button>
          ))}
        </div>
        <div className={desktop ? 'mt-8 grid grid-cols-4 gap-5' : 'mt-6 grid grid-cols-2 gap-3'}>
          {shown.map((p) => productCard(p))}
        </div>
      </section>

      <section data-mono-section="manifesto" className={desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))] py-16' : 'px-5 py-16'}>
        <p className="text-[11px] font-black tracking-[0.3em]" style={{ color: tokens.accentText }}>04 — {t.manifesto}</p>
        <p className={`mt-4 max-w-3xl font-black leading-tight ${desktop ? 'text-[42px]' : 'text-[28px]'}`} style={{ color: INK }}>{t.footer}</p>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t pt-6" style={{ borderColor: tokens.hairline }}>
          <span className="min-w-0 max-w-full truncate text-sm font-black tracking-[0.22em]">{(storeName || 'MONOLITH').toUpperCase()}▮</span>
          <SketchBadge />
        </div>
      </section>

      {!desktop && !isCover ? (
        <div className="fixed inset-x-0 bottom-0 z-50 flex gap-2 px-4 pt-3"
          style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))', background: 'color-mix(in srgb, #0A0A0B 86%, transparent)', backdropFilter: 'blur(14px)', borderTop: `1px solid ${tokens.hairline}` }}>
          <button type="button" onClick={() => scrollTo('pieces')} className="mono-tap mono-focus flex-1 px-4 text-sm font-black"
            style={{ background: tokens.accentStrong, color: tokens.accentInk, clipPath: 'polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px)' }}>
            {cartCount > 0 ? t.shop : t.browse}
          </button>
          <button type="button" onClick={() => (cartCount > 0 ? setCartOpen(true) : scrollTo('pieces'))} aria-label={cartCount > 0 ? t.cart : t.browse}
            className="mono-tap mono-focus relative grid w-14 place-items-center"
            style={{ border: `1px solid ${tokens.hairlineStrong}`, color: INK }}>
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            {cartCount > 0 ? <span className="absolute -top-2 -end-1 grid h-5 min-w-5 place-items-center px-1 text-[11px] font-black" style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{cartCount}</span> : null}
          </button>
        </div>
      ) : null}

      {toast ? (
        <p role="status" className="fixed start-1/2 top-20 z-[80] -translate-x-1/2 px-5 py-3 text-sm font-black"
          style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{toast}</p>
      ) : null}

      <SpecialBottomSheet open={!!active} onOpenChange={(o) => !o && setActive(null)}
        title={active?.name ?? ''} description={active ? formatPrice(active.price) : undefined} rtl={dir === 'rtl'}>
        {active ? (
          <div>
            <div style={{ aspectRatio: '4/3', clipPath: 'polygon(18px 0,100% 0,100% calc(100% - 18px),calc(100% - 18px) 100%,0 100%,0 18px)' }} className="overflow-hidden">
              <SmartStoreImage src={active.imageUrl} alt={active.name} className="h-full w-full object-cover" />
            </div>
            {active.description ? <p className="mt-3 text-sm font-semibold" style={{ color: tokens.mutedText }}>{active.description}</p> : null}
            {variantPolicyFor(active).showSelector ? (<>
            <p className="mt-4 text-xs font-black tracking-wider" style={{ color: tokens.mutedText }}>{t.chooseSize}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {variantPolicyFor(active).options.map((s) => (
                <button key={s} type="button" aria-pressed={size === s} onClick={() => { setSize(s); confirmAdd(s); }}
                  className="mono-tap mono-focus min-w-14 px-4 font-black"
                  style={size === s
                    ? { background: tokens.accentStrong, color: tokens.accentInk }
                    : { background: 'transparent', color: INK, border: `1px solid ${tokens.hairlineStrong}` }}>
                  {s}
                </button>
              ))}
            </div>
            </>) : null}
            {active.colors?.length ? (
              <div className="mt-4 flex gap-2">
                {active.colors.map((c) => (
                  <button key={c.name} type="button" aria-label={c.name} aria-pressed={color === c.name} onClick={() => setColor(c.name)}
                    className="mono-tap mono-focus grid place-items-center rounded-full"
                    style={{ border: color === c.name ? `2px solid ${tokens.accentText}` : `1px solid ${tokens.hairlineStrong}` }}>
                    <span className="h-6 w-6 rounded-full" style={{ background: c.hex }} />
                  </button>
                ))}
              </div>
            ) : null}
            <button type="button" onClick={() => confirmAdd()} className="mono-tap mono-focus mt-6 w-full px-5 text-sm font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk, clipPath: 'polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px)' }}>
              {t.addToCart} — {formatPrice(active.price)}
            </button>
          </div>
        ) : null}
      </SpecialBottomSheet>

      <SpecialBottomSheet open={cartOpen} onOpenChange={setCartOpen} title={t.cart} rtl={dir === 'rtl'}>
        {cartBody}
      </SpecialBottomSheet>
    </div>
  );
};
