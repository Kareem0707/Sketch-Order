// ChronoVault — CHRONO (watches / jewelry), Special tier. Locked
// art direction: obsidian/velvet vault, chamfered keyhole frames,
// scroll-drawn metallic SVG seams. Desktop: optical magnifier lens
// cursor, fan-out collection cards. Mobile native: macro zoom loupe
// (tap/drag), vertical gallery stacks with progress hairline,
// bottom-sheet checkout. Cart/COD = shared special sheets.
import { getProductCardCtaLabel } from '../../lib/storefront/productCta';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MerchantLogoMark } from './BrandLogoMark';
import { Gem, ShoppingBag } from 'lucide-react';
import type { CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import { StoreLanguagePill, useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { SketchBadge } from '../footer/SketchBadge';
import { deriveSpecialAccentTokens, specialAccentVars } from '../../utils/special-color-tokens';
import { MaskedMedia } from '../special/primitives/masks';
import { ClipFrame } from '../special/primitives/frames';
import { OpticalLens } from '../special/primitives/lens';
import { ScrollDrawnSeam } from '../special/primitives/scroll-art';
import { usePrefersReducedMotion, useScrollProgress } from '../special/primitives/hooks';
import { useSpecialCommerce, type SpecialCommerceProps } from '../special/SpecialCommerce';
import { AutoFitText } from './AutoFitText';

import { SmartStoreImage } from './SmartStoreImage';
export type ChronoVaultProps = SpecialCommerceProps;

// Hero: verified 2026-12-17 (HEAD 200 + viewed, no women, no brands).
const HERO_IMG = 'https://images.pexels.com/photos/8968349/pexels-photo-8968349.jpeg?auto=compress&cs=tinysrgb&w=1600';
const BG = '#0B0A08';
const CARD = '#161310';
const INK = '#F3EBDD';

const COPY = {
  ar: {
    kicker: 'خزنة الساعات والمجوهرات', headlineA: 'الوقت', headlineB: 'يُقتنى',
    sub: 'ساعات كلاسيك وكرونو ومجوهرات ذهب بتشطيب فاخر وعلبة هدايا. كل قطعة بتتوثق قبل الشحن، والدفع عند الاستلام.',
    shop: 'ادخل الخزنة', collection: 'المجموعة المروحية', loupe: 'قرّب العدسة وشوف التفاصيل',
    pieces: 'كل القطع', all: 'الكل',
    footer: 'مخمل أسود. معدن صادق. وقت يستاهل يتلبس.',
    quickAdd: 'إضافة سريعة', chooseVariant: 'اختار المقاس', addToCart: 'ضيف للسلة',
    added: 'اتضافت للسلة ✓', cart: 'السلة', empty: 'السلة فاضية — اختار قطعتك.',
    subtotal: 'المجموع', shipping: 'الشحن', total: 'الإجمالي عند الاستلام',
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', browse: 'تصفح المنتجات', name: 'الاسم بالكامل',
    phone: 'رقم الموبايل', gov: 'المحافظة', address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…', done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    freeShip: 'مجاني', variant: 'المقاس',
  },
  en: {
    kicker: 'THE WATCH & JEWELRY VAULT', headlineA: 'TIME', headlineB: 'TO OWN',
    sub: 'Classic and chronograph watches and gold jewelry with luxury finishing and a gift box. Every piece is verified before shipping, cash on delivery.',
    shop: 'ENTER THE VAULT', collection: 'THE FAN COLLECTION', loupe: 'Move the lens to see the detail',
    pieces: 'ALL PIECES', all: 'ALL',
    footer: 'Black velvet. Honest metal. Time worth wearing.',
    quickAdd: 'QUICK ADD', chooseVariant: 'Choose size', addToCart: 'ADD TO CART',
    added: 'Added to cart ✓', cart: 'CART', empty: 'Your cart is empty — pick your piece.',
    subtotal: 'Subtotal', shipping: 'Shipping', total: 'Total on delivery',
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', browse: 'Browse products', name: 'Full name',
    phone: 'Mobile number', gov: 'Governorate', address: 'Full address',
    sending: 'Sending…', done: 'Order received ✓ We will call to confirm.',
    freeShip: 'Free', variant: 'Size',
  },
} as const;

const CSS = `
@keyframes ch-rise{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
.ch-rise{animation:ch-rise .8s cubic-bezier(.22,1,.36,1) both}
.ch-fan{transition:transform .55s cubic-bezier(.22,1,.36,1)}
@media(hover:hover){.ch-fan:hover{transform:rotate(0deg) translateY(-16px) scale(1.04)!important;z-index:5}}
.ch-card img{transition:transform .6s cubic-bezier(.22,1,.36,1)}
@media(hover:hover){.ch-card:hover img{transform:scale(1.05)}}
@media(prefers-reduced-motion:reduce){.ch-rise{animation:none}.ch-fan,.ch-card img{transition:none}}
`;

export const ChronoVault: React.FC<ChronoVaultProps> = (props) => {
  const { products, accent, layout, storeName, initialLang, onLangChange,
    firstFoldOnly = false, isCover = false } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#C9A227', { bg: BG, card: CARD });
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
  const galleryRef = useRef<HTMLDivElement>(null);
  const galleryProgress = useScrollProgress(galleryRef);
  const [filter, setFilter] = useState('ALL');
  const commerce = useSpecialCommerce(props, lang, t, tokens, INK);

  const visible = useMemo(() => products.filter((p) => p.visible !== false), [products]);
  // Tabs from actual resolved products; stale selection fails
  // safe to ALL (zero empty grids, Task A).
  const { tabs: categories, active: activeFilter } = useMemo(
    () => deriveActiveCategories(visible, { allLabel: 'ALL', selected: filter }),
    [visible, filter],
  );
  const shown = filterByActiveCategory(visible, activeFilter, 'ALL');
  const featured = visible[0];
  const scrollToPieces = () => {
    if (isCover) return;
    rootRef.current?.querySelector('[data-ch-section="pieces"]')
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  };
  const flipLang = (next: StoreLanguage) => { setLang(next); onLangChange?.(next); };

  const card = (p: CustomProduct, i: number) => (
    <article key={p.id} className="ch-card" data-ch-product={p.id}>
      {i % 2 === 0 ? (
        <div className="relative">
          <MaskedMedia variant="keyhole" src={p.imageUrl} alt={p.name} aspectRatio="4 / 5" />
          {p.badge ? (
            <span className="absolute start-3 top-8 z-[3] rounded-full px-3 py-1 text-[11px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{p.badge}</span>
          ) : null}
        </div>
      ) : (
        <ClipFrame variant="chamfer" surface={CARD} glow>
          <div className="relative overflow-hidden" style={{ aspectRatio: '4/5' }}>
            <SmartStoreImage src={p.imageUrl} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
            {p.badge ? (
              <span className="absolute start-3 top-3 z-[3] rounded-full px-3 py-1 text-[11px] font-black"
                style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{p.badge}</span>
            ) : null}
          </div>
        </ClipFrame>
      )}
      <div className="px-1 pt-4 text-center">
        <p className="text-[11px] font-black tracking-[0.24em]" style={{ color: tokens.mutedText }}>{p.category}</p>
        <h3 className={`mt-1 line-clamp-2 min-h-[2.6em] font-black leading-snug ${desktop ? 'text-[15px]' : 'text-[13.5px]'}`}>{p.name}</h3>
        <div className={desktop
          ? 'mt-2 flex items-center justify-center gap-3'
          : 'mt-2 flex flex-col items-center gap-2 whitespace-nowrap tabular-nums'}>
          {commerce.price(p)}
          <button type="button" onClick={() => commerce.openQuickAdd(p)}
            aria-label={`${getProductCardCtaLabel(p, lang)}: ${p.name}`}
            className="sp-tap sp-focus rounded-full px-4 text-[13px] font-black"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
            {getProductCardCtaLabel(p, lang)}
          </button>
        </div>
      </div>
    </article>
  );

  const header = (
    <header className={`absolute inset-x-0 top-0 z-40 flex items-center justify-between gap-3 py-4 ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))]' : 'px-5'}`}
      style={{ paddingTop: 'max(16px, env(safe-area-inset-top))' }}>
      <span className="flex min-w-0 items-center gap-2.5"><MerchantLogoMark size={36} background={tokens.accentStrong} /><p className={`flex min-w-0 items-center gap-2 font-black tracking-[0.2em] ${desktop ? 'text-[20px]' : 'text-[17px]'}`} data-paradigm-wordmark>
        <Gem size={19} className="shrink-0" style={{ color: tokens.accentText }} />
        <span className="min-w-0 truncate">{storeName}</span>
      </p></span>
      <div className="flex shrink-0 items-center gap-2">
        <StoreLanguagePill value={lang} onChange={flipLang} dark />
        <button type="button" onClick={commerce.openCart} aria-label={t.cart}
          className="sp-tap sp-focus relative grid place-items-center rounded-full"
          style={{ border: `1px solid ${tokens.hairlineStrong}`, color: INK }}>
          <ShoppingBag size={19} />
          {commerce.cartCount ? (
            <span className="absolute -top-1 -end-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {commerce.cartCount}
            </span>) : null}
        </button>
      </div>
    </header>
  );

  const hero = (
    <section className="relative overflow-hidden" style={{ minHeight: '100svh' }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 70% 52% at 50% 38%, ${tokens.glow} 0%, transparent 62%), radial-gradient(ellipse 120% 90% at 50% 110%, #241C10 0%, ${BG} 60%)`,
          opacity: 0.85,
        }} />
      {header}
      {desktop ? (
        <div className="relative grid min-h-[100svh] grid-cols-12 items-center gap-8 px-[max(56px,calc((100%_-_1380px)/2_+_56px))] pb-14 pt-28">
          <div className="ch-rise col-span-6 max-w-[560px]">
            <p className="text-xs font-black tracking-[0.34em]" style={{ color: tokens.accentText }}>{t.kicker}</p>
            <AutoFitText as="h1" maxLines={2} minPx={42} hardFloor
              className="mt-5 text-[84px] font-black leading-[1.08] tracking-tight">
              {t.headlineA}<br />
              <span style={{ color: tokens.accentText }}>{t.headlineB}</span>
            </AutoFitText>
            <p className="mt-6 max-w-[520px] text-[17px] leading-relaxed" style={{ color: tokens.mutedText }}>{t.sub}</p>
            <button type="button" onClick={scrollToPieces}
              className="sp-tap sp-focus mt-8 inline-flex h-[52px] items-center rounded-full px-8 text-sm font-black tracking-widest"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {t.shop}
            </button>
            <p className="mt-8 text-sm font-bold" style={{ color: tokens.mutedText }}>{t.loupe}</p>
          </div>
          <div className="relative col-span-6">
            <ClipFrame variant="chamfer" surface={CARD} glow>
              <OpticalLens src={HERO_IMG} alt={storeName} aspectRatio="4 / 3.6" zoom={2.4} lensSize={190} />
            </ClipFrame>
            {featured ? (
              <div className="mt-6 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xl font-black">{featured.name}</p>
                  {commerce.price(featured)}
                </div>
                <button type="button" onClick={() => commerce.openQuickAdd(featured)}
                  className="sp-tap sp-focus rounded-full px-6 py-3 text-sm font-black"
                  style={{ border: `1px solid ${tokens.hairlineStrong}`, color: INK }}>
                  {getProductCardCtaLabel(featured, lang)}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-[100svh] flex-col px-5 pb-36 pt-[76px]">
          <p className="ch-rise text-xs font-black tracking-[0.3em]" style={{ color: tokens.accentText }}>{t.kicker}</p>
          <AutoFitText as="h1" maxLines={2} minPx={29} hardFloor
            className="ch-rise mt-3 text-[44px] font-black leading-[1.12]">
            {t.headlineA} <span style={{ color: tokens.accentText }}>{t.headlineB}</span>
          </AutoFitText>
          <div className="ch-rise mt-6">
            <ClipFrame variant="chamfer" surface={CARD} glow>
              <OpticalLens src={HERO_IMG} alt={storeName} aspectRatio="4 / 3.8" zoom={2.6} lensSize={150} />
            </ClipFrame>
          </div>
          <p className="mt-4 text-sm font-bold" style={{ color: tokens.mutedText }}>{t.loupe}</p>
          <p className="mt-3 line-clamp-2 text-[15px] leading-relaxed" style={{ color: tokens.mutedText }}>{t.sub}</p>
          <button type="button" onClick={scrollToPieces}
            className="sp-tap sp-focus mt-6 inline-flex h-[46px] items-center justify-center rounded-full text-sm font-black tracking-widest"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
            {t.shop}
          </button>
        </div>
      )}
    </section>
  );

  if (firstFoldOnly) {
    return (
      <div dir={dir} lang={lang} data-special-template="chrono"
        className="sp-root relative overflow-hidden"
        style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
        <style>{CSS}</style>{hero}
      </div>
    );
  }

  return (
    <div ref={rootRef} dir={dir} lang={lang} data-special-template="chrono"
      className="sp-root relative overflow-x-clip"
      style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
      <style>{CSS}</style>
      {hero}

      {/* Fan-out collection (desktop) */}
      {desktop ? (
        <section className="relative px-[max(56px,calc((100%_-_1380px)/2_+_56px))] py-20">
          <h2 className="text-center text-[36px] font-black">{t.collection}</h2>
          <div className="relative mx-auto mt-14 flex max-w-5xl items-end justify-center">
            {visible.slice(0, 5).map((p, i) => (
              <button key={p.id} type="button" onClick={() => commerce.openQuickAdd(p)}
                aria-label={`${getProductCardCtaLabel(p, lang)}: ${p.name}`}
                className="ch-fan sp-focus relative shrink-0"
                style={{
                  width: 220, marginInlineStart: i ? -56 : 0, zIndex: i,
                  transform: `rotate(${(i - 2) * 7}deg) translateY(${Math.abs(i - 2) * 18}px)`,
                  transformOrigin: '50% 110%',
                }}>
                <MaskedMedia variant="keyhole" src={p.imageUrl} alt={p.name} aspectRatio="4 / 5" />
                <span className="mt-3 block truncate text-sm font-black">{p.name}</span>
              </button>
            ))}
          </div>
          <ScrollDrawnSeam curve="s" height={300} />
        </section>
      ) : (
        /* Vertical gallery stacks + progress hairline (mobile) */
        <div ref={galleryRef} className="relative px-5 py-10">
          <div aria-hidden="true" className="fixed inset-x-0 top-0 z-[55] h-[2px]"
            style={{ background: tokens.hairline }}>
            <div className="h-full" style={{
              width: `${Math.round(galleryProgress * 100)}%`,
              background: tokens.accentStrong,
              transition: reduced ? 'none' : 'width .2s ease',
            }} />
          </div>
          <div className="space-y-14">
            {visible.slice(0, 3).map((p, i) => (
              <section key={p.id}>
                <MaskedMedia variant="keyhole" src={p.imageUrl} alt={p.name} aspectRatio="4 / 5" />
                <div className="mt-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-lg font-black">{p.name}</p>
                    {commerce.price(p)}
                  </div>
                  <button type="button" onClick={() => commerce.openQuickAdd(p)}
                    className="sp-tap sp-focus shrink-0 rounded-full px-5 py-3 text-sm font-black"
                    style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                    {t.addToCart}
                  </button>
                </div>
                {i < 2 ? <ScrollDrawnSeam curve="straight" height={140} /> : null}
              </section>
            ))}
          </div>
        </div>
      )}

      <section data-ch-section="pieces"
        className={desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))] py-16' : 'px-3.5 py-14'}>
        <h2 className={`font-black ${desktop ? 'text-[42px]' : 'text-[28px]'}`}>{t.pieces}</h2>
        <div className="mt-7 flex flex-wrap gap-2" role="tablist" aria-label={t.pieces}>
          {categories.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={activeFilter === c}
              onClick={() => setFilter(c)}
              className="sp-tap sp-focus rounded-full px-5 text-sm font-black"
              style={{
                background: activeFilter === c ? tokens.accentStrong : 'transparent',
                color: activeFilter === c ? tokens.accentInk : INK,
                border: `1px solid ${activeFilter === c ? tokens.accentStrong : tokens.hairlineStrong}`,
              }}>
              {c === 'ALL' ? t.all : c}
            </button>
          ))}
        </div>
        <div className={desktop
          ? 'mt-12 grid grid-cols-4 gap-x-7 gap-y-12'
          : 'mt-8 grid grid-cols-2 gap-3'}>
          {shown.map(card)}
        </div>
      </section>

      <footer className={`pt-8 text-center ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))] pb-16' : 'px-5 pb-36'}`}>
        <div className="mx-auto mb-8 h-px w-40" style={{ background: tokens.hairlineStrong }} />
        <p className="mx-auto min-w-0 max-w-full truncate text-xl font-black tracking-[0.24em]">{storeName}</p>
        <p className="mt-2 text-sm" style={{ color: tokens.mutedText }}>{t.footer}</p>
        <div className="mt-8 flex justify-center"><SketchBadge /></div>
      </footer>

      {/* Bottom-sheet checkout dock (mobile) */}
      {!desktop ? (
        <button type="button" onClick={commerce.cartCount > 0 ? commerce.openCart : scrollToPieces}
          className="sp-tap sp-focus fixed inset-x-5 z-[60] flex items-center justify-center gap-2 rounded-full py-4 text-[15px] font-black shadow-2xl"
          style={{
            bottom: 'max(16px, env(safe-area-inset-bottom))',
            background: tokens.accentStrong, color: tokens.accentInk,
            boxShadow: `0 18px 44px ${tokens.glow}`,
          }}>
          <ShoppingBag size={18} /> {commerce.cartCount > 0 ? t.checkout : t.browse}
          {commerce.cartCount ? ` (${commerce.cartCount})` : ''}
        </button>
      ) : null}
      {commerce.sheets}
    </div>
  );
};
