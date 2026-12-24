// StrideKinetic — STRIDE (sneakers), Special tier. Locked art
// direction: kinetic diagonal sliced stages, floating shadow
// pedestals, technical spec callouts. Desktop: 3D-tilt hero pedestal
// following the cursor, hover size-matrix pills with 1-click add,
// colorway compare switcher. Mobile native: swipe carousel one pair
// per swipe with tint morph to the colorway, thumb size ribbon
// EU/US, 1-tap cart dock. Cart/COD = shared special sheets.
import { getProductCardCtaLabel } from '../../lib/storefront/productCta';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MerchantLogoMark } from './BrandLogoMark';
import { ShoppingBag, Zap } from 'lucide-react';
import type { CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import { StoreLanguagePill, useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { SketchBadge } from '../footer/SketchBadge';
import { deriveSpecialAccentTokens, specialAccentVars } from '../../utils/special-color-tokens';
import { ClipFrame } from '../special/primitives/frames';
import { TiltPedestal } from '../special/primitives/magnetic';
import { SpecialBottomSheet } from '../special/primitives/SpecialBottomSheetLazy';
import { SnapDeck } from '../special/primitives/snap-deck';
import { VelocityMarquee } from '../special/primitives/scroll-art';
import { usePrefersReducedMotion } from '../special/primitives/hooks';
import { useSpecialCommerce, type SpecialCommerceProps } from '../special/SpecialCommerce';
import { AutoFitText } from './AutoFitText';
import { variantPolicyFor } from '../../utils/variantPolicy';

import { SmartStoreImage } from './SmartStoreImage';
export type StrideKineticProps = SpecialCommerceProps;

// Hero: verified 2026-12-17 (HEAD 200 + viewed, no women).
const HERO_IMG = 'https://images.pexels.com/photos/1020372/pexels-photo-1020372.jpeg?auto=compress&cs=tinysrgb&w=1600';
const BG = '#F2F2EC';
const CARD = '#FFFFFF';
const INK = '#12120F';
const EU_TO_US: Record<string, string> = {
  '40': '7', '41': '8', '42': '8.5', '43': '9.5', '44': '10', '45': '11', '46': '12',
};

const COPY = {
  ar: {
    kicker: 'سنيكرز أصلية — دروب الأسبوع', headlineA: 'امشِ', headlineB: 'بسرعتك',
    sub: 'كوتشيات جري ولايف ستايل بنعل مريح وخامات خفيفة. اختار لونك ومقاسك، والطلب يوصل لباب البيت والدفع عند الاستلام.',
    shop: 'تسوق دلوقتي', colorways: 'قارن الألوان', specs: 'مواصفات تقنية',
    specRows: [['الوزن', '285 جرام'], ['النعل', 'فوم مضغوط مرن'], ['الجزء العلوي', 'مش شبكي يتنفس'], ['الارتفاع', 'Drop 8 مم']],
    pieces: 'كل الموديلات', all: 'الكل', sizeRibbon: 'المقاسات EU / US',
    footer: 'خطوة أسرع. نعل أخف. ستايل ما بيقفش.',
    quickAdd: 'إضافة سريعة', chooseVariant: 'اختار المقاس', addToCart: 'ضيف للسلة',
    added: 'اتضافت للسلة ✓', cart: 'السلة', empty: 'السلة فاضية — اختار جوزك.',
    subtotal: 'المجموع', shipping: 'الشحن', total: 'الإجمالي عند الاستلام',
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', browse: 'تصفح المنتجات', name: 'الاسم بالكامل',
    phone: 'رقم الموبايل', gov: 'المحافظة', address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…', done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    freeShip: 'مجاني', variant: 'المقاس',
  },
  en: {
    kicker: 'AUTHENTIC SNEAKERS — THIS WEEK DROP', headlineA: 'MOVE', headlineB: 'AT YOUR SPEED',
    sub: 'Running and lifestyle sneakers with cushioned soles and light uppers. Pick your colorway and size — cash on delivery to your door.',
    shop: 'SHOP NOW', colorways: 'COMPARE COLORWAYS', specs: 'TECH SPECS',
    specRows: [['Weight', '285 g'], ['Midsole', 'Responsive foam'], ['Upper', 'Breathable mesh'], ['Drop', '8 mm']],
    pieces: 'ALL MODELS', all: 'ALL', sizeRibbon: 'Sizes EU / US',
    footer: 'Faster stride. Lighter sole. Style that never stops.',
    quickAdd: 'QUICK ADD', chooseVariant: 'Choose size', addToCart: 'ADD TO CART',
    added: 'Added to cart ✓', cart: 'CART', empty: 'Your cart is empty — pick your pair.',
    subtotal: 'Subtotal', shipping: 'Shipping', total: 'Total on delivery',
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', browse: 'Browse products', name: 'Full name',
    phone: 'Mobile number', gov: 'Governorate', address: 'Full address',
    sending: 'Sending…', done: 'Order received ✓ We will call to confirm.',
    freeShip: 'Free', variant: 'Size',
  },
} as const;

const CSS = `
@keyframes st-rise{from{opacity:0;transform:translateY(26px) skewY(1deg)}to{opacity:1;transform:none}}
.st-rise{animation:st-rise .65s cubic-bezier(.22,1,.36,1) both}
.st-matrix{opacity:0;transform:translateY(8px);transition:opacity .25s ease,transform .25s ease}
@media(hover:hover){.st-card:hover .st-matrix,.st-card:focus-within .st-matrix{opacity:1;transform:none}
.st-card:hover .st-img{transform:scale(1.06) rotate(-1.5deg)}}
.st-img{transition:transform .55s cubic-bezier(.22,1,.36,1)}
.st-tint{transition:background .6s ease}
@media(prefers-reduced-motion:reduce){.st-rise{animation:none}.st-img,.st-matrix,.st-tint{transition:none}}
`;

export const StrideKinetic: React.FC<StrideKineticProps> = (props) => {
  const { products, accent, layout, storeName, initialLang, onLangChange,
    firstFoldOnly = false, isCover = false } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#FF4D00', { bg: BG, card: CARD });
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
  const [filter, setFilter] = useState('ALL');
  const [colorway, setColorway] = useState(0);
  const [unit, setUnit] = useState<'EU' | 'US'>('EU');
  const [ribbonSize, setRibbonSize] = useState('42');
  const [specOpen, setSpecOpen] = useState(false);
  const commerce = useSpecialCommerce(props, lang, t, tokens, INK);

  const visible = useMemo(() => products.filter((p) => p.visible !== false), [products]);
  // Tabs from actual resolved products; stale selection fails
  // safe to ALL (zero empty grids, Task A).
  const { tabs: categories, active: activeFilter } = useMemo(
    () => deriveActiveCategories(visible, { allLabel: 'ALL', selected: filter }),
    [visible, filter],
  );
  const shown = filterByActiveCategory(visible, activeFilter, 'ALL');
  const featured = visible[colorway % Math.max(1, visible.length)] ?? visible[0];
  const scrollToPieces = () => {
    if (isCover) return;
    rootRef.current?.querySelector('[data-st-section="pieces"]')
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  };
  const flipLang = (next: StoreLanguage) => { setLang(next); onLangChange?.(next); };
  const sizeLabel = (eu: string) => (unit === 'EU' ? eu : (EU_TO_US[eu] ?? eu));

  const card = (p: CustomProduct) => (
    <article key={p.id} className="st-card" data-st-product={p.id}>
      <ClipFrame variant="slice" surface={CARD} glow>
        <div className="relative overflow-hidden" style={{ aspectRatio: '4/3.4' }}>
          <SmartStoreImage src={p.imageUrl} alt={p.name} loading="lazy"
            className="st-img h-full w-full object-cover" />
          {p.badge ? (
            <span className="absolute start-3 top-5 z-[3] -rotate-3 px-3 py-1 text-[11px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{p.badge}</span>
          ) : null}
          {/* Hover size matrix — 1-click add (desktop); tap card button on mobile */}
          <div className="st-matrix absolute inset-x-3 bottom-3 z-[3] flex flex-wrap gap-1.5">
            {variantPolicyFor(p).options.slice(0, 7).map((s) => (
              <button key={s} type="button"
                onClick={() => commerce.addDirect(p, s)}
                aria-label={`${t.addToCart} ${p.name} ${s}`}
                className="sp-tap sp-focus rounded-lg px-3 text-[13px] font-black tabular-nums"
                style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                {sizeLabel(s)}
              </button>
            ))}
          </div>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-black tracking-[0.18em]" style={{ color: tokens.mutedText }}>{p.category}</p>
          <h3 className="mt-1 line-clamp-2 min-h-[2.6em] text-[15px] font-black leading-snug">{p.name}</h3>
          <div className="mt-2 flex items-center justify-between gap-2">
            {commerce.price(p)}
            <button type="button" onClick={() => commerce.openQuickAdd(p)}
              aria-label={`${getProductCardCtaLabel(p, lang)}: ${p.name}`}
              className="sp-tap sp-focus flex items-center gap-1 rounded-full px-4 text-[13px] font-black"
              style={{ background: INK, color: BG }}>
              <Zap size={14} /> {getProductCardCtaLabel(p, lang)}
            </button>
          </div>
        </div>
      </ClipFrame>
    </article>
  );

  const header = (
    <header className={`absolute inset-x-0 top-0 z-40 flex items-center justify-between gap-3 py-4 ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))]' : 'px-5'}`}
      style={{ paddingTop: 'max(16px, env(safe-area-inset-top))' }}>
      <span className="flex min-w-0 items-center gap-2.5"><MerchantLogoMark size={36} background={tokens.accentStrong} /><p className={`min-w-0 truncate font-black italic tracking-tight ${desktop ? 'text-[20px]' : 'text-[17px]'}`} data-paradigm-wordmark>{storeName}</p></span>
      <div className="flex shrink-0 items-center gap-2">
        <StoreLanguagePill value={lang} onChange={flipLang} />
        <button type="button" onClick={commerce.openCart} aria-label={t.cart}
          className="sp-tap sp-focus relative grid place-items-center rounded-full"
          style={{ background: INK, color: BG }}>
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
    <section className="st-tint relative overflow-hidden"
      style={{ minHeight: '100svh', background: `linear-gradient(160deg, ${tokens.surfaceTint} 0%, ${BG} 62%)` }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0"
        style={{
          background: `repeating-linear-gradient(-24deg, transparent 0 90px, ${tokens.hairline} 90px 91px)`,
          opacity: 0.5,
        }} />
      {header}
      {desktop ? (
        <div className="relative grid min-h-[100svh] grid-cols-12 items-center gap-6 px-[max(56px,calc((100%_-_1380px)/2_+_56px))] pb-14 pt-28">
          <div className="st-rise col-span-6 max-w-[560px]">
            <p className="inline-block -rotate-2 px-3 py-1 text-xs font-black tracking-[0.22em]"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{t.kicker}</p>
            <AutoFitText as="h1" maxLines={2} minPx={42} hardFloor
              className="mt-6 text-[84px] font-black italic leading-[1.05] tracking-tight">
              {t.headlineA}<br />
              <span style={{ color: tokens.accentText }}>{t.headlineB}</span>
            </AutoFitText>
            <p className="mt-6 max-w-[520px] text-[17px] leading-relaxed" style={{ color: tokens.mutedText }}>{t.sub}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button type="button" onClick={scrollToPieces}
                className="sp-tap sp-focus inline-flex h-[52px] -skew-x-6 items-center px-8 text-sm font-black tracking-widest"
                style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                {t.shop}
              </button>
              <button type="button" onClick={() => !isCover && setSpecOpen(true)}
                className="sp-tap sp-focus inline-flex h-[52px] items-center rounded-full px-6 text-sm font-black"
                style={{ border: `2px solid ${INK}` }}>
                {t.specs}
              </button>
            </div>
            {/* Colorway compare switcher */}
            <p className="mt-10 text-xs font-black tracking-[0.24em]" style={{ color: tokens.mutedText }}>
              {t.colorways}
            </p>
            <div className="mt-3 flex gap-3">
              {visible.slice(0, 4).map((p, i) => (
                <button key={p.id} type="button" onClick={() => setColorway(i)}
                  aria-pressed={colorway === i} aria-label={p.name}
                  className="sp-tap sp-focus overflow-hidden"
                  style={{
                    width: 64, height: 64, clipPath: 'polygon(0 8%,100% 0,100% 92%,0 100%)',
                    outline: colorway === i ? `3px solid ${tokens.accentStrong}` : 'none',
                    outlineOffset: 2,
                  }}>
                  <SmartStoreImage src={p.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                </button>
              ))}
            </div>
          </div>
          <div className="relative col-span-6 w-full max-w-[600px] justify-self-center">
            <TiltPedestal maxDeg={8}>
              <ClipFrame variant="slice" surface={CARD} glow>
                <SmartStoreImage src={featured?.imageUrl ?? HERO_IMG} alt={featured?.name ?? storeName}
                  className="h-full w-full object-cover" style={{ aspectRatio: '4/3.2' }} />
              </ClipFrame>
            </TiltPedestal>
            {featured ? (
              <div className="mt-6 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xl font-black">{featured.name}</p>
                  {commerce.price(featured)}
                </div>
                <button type="button" onClick={() => commerce.openQuickAdd(featured)}
                  className="sp-tap sp-focus -skew-x-6 px-6 py-3 text-sm font-black"
                  style={{ background: INK, color: BG }}>
                  {getProductCardCtaLabel(featured, lang)}
                </button>
              </div>
            ) : null}
            {/* Technical spec callouts */}
            <ul className="mt-6 grid grid-cols-4 gap-2">
              {t.specRows.map(([k, v]) => (
                <li key={k} className="px-3 py-2"
                  style={{ borderInlineStart: `2px solid ${tokens.accentStrong}`, background: CARD }}>
                  <p className="text-[10px] font-black tracking-widest" style={{ color: tokens.mutedText }}>{k}</p>
                  <p className="text-sm font-black tabular-nums">{v}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-[100svh] flex-col pb-36 pt-[76px]">
          <div className="px-5">
            <p className="st-rise inline-block -rotate-2 px-3 py-1 text-xs font-black tracking-[0.2em]"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{t.kicker}</p>
            <AutoFitText as="h1" maxLines={2} minPx={30} hardFloor
              className="st-rise mt-4 text-[44px] font-black italic leading-[1.08]">
              {t.headlineA} <span style={{ color: tokens.accentText }}>{t.headlineB}</span>
            </AutoFitText>
            <p className="mt-3 line-clamp-2 text-[15px] leading-relaxed" style={{ color: tokens.mutedText }}>{t.sub}</p>
            <button type="button" onClick={scrollToPieces}
              className="sp-tap sp-focus mt-4 inline-flex h-[46px] -skew-x-6 items-center px-7 text-sm font-black tracking-widest"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {t.shop}
            </button>
          </div>
          {/* Swipe carousel: one pair per swipe, tint morphs via featured */}
          <div className="mt-6">
            <SnapDeck ariaLabel={t.pieces} itemWidth="86%">
              {visible.slice(0, 6).map((p, i) => (
                <div key={p.id}>
                  <ClipFrame variant="slice" surface={CARD} glow>
                    <SmartStoreImage src={p.imageUrl} alt={p.name} loading={i ? 'lazy' : 'eager'}
                      className="w-full object-cover" style={{ aspectRatio: '4/3.4' }} />
                  </ClipFrame>
                  <div className="mt-3 flex items-center justify-between px-1">
                    <div className="min-w-0">
                      <p className="truncate font-black">{p.name}</p>
                      {commerce.price(p)}
                    </div>
                    <button type="button" onClick={() => commerce.addDirect(p, ribbonSize)}
                      className="sp-tap sp-focus shrink-0 -skew-x-6 px-5 py-2.5 text-sm font-black"
                      style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                      {t.addToCart} {sizeLabel(ribbonSize)}
                    </button>
                  </div>
                </div>
              ))}
            </SnapDeck>
          </div>
          {/* Thumb size ribbon EU/US */}
          <div className="mt-6 px-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-black tracking-[0.22em]" style={{ color: tokens.mutedText }}>
                {t.sizeRibbon}
              </p>
              <div className="flex overflow-hidden rounded-full" style={{ border: `1px solid ${tokens.hairlineStrong}` }}>
                {(['EU', 'US'] as const).map((u) => (
                  <button key={u} type="button" onClick={() => setUnit(u)} aria-pressed={unit === u}
                    className="sp-tap sp-focus px-4 text-sm font-black"
                    style={{
                      background: unit === u ? tokens.accentStrong : 'transparent',
                      color: unit === u ? tokens.accentInk : INK,
                    }}>{u}</button>
                ))}
              </div>
            </div>
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label={t.variant}>
              {Object.keys(EU_TO_US).map((eu) => (
                <button key={eu} type="button" role="radio" aria-checked={ribbonSize === eu}
                  onClick={() => setRibbonSize(eu)}
                  className="sp-tap sp-focus shrink-0 rounded-xl px-4 text-base font-black tabular-nums"
                  style={{
                    background: ribbonSize === eu ? INK : CARD,
                    color: ribbonSize === eu ? BG : INK,
                    border: `1px solid ${tokens.hairlineStrong}`,
                  }}>
                  {sizeLabel(eu)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );

  if (firstFoldOnly) {
    return (
      <div dir={dir} lang={lang} data-special-template="stride"
        className="sp-root relative overflow-hidden"
        style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
        <style>{CSS}</style>{hero}
      </div>
    );
  }

  return (
    <div ref={rootRef} dir={dir} lang={lang} data-special-template="stride"
      className="sp-root relative overflow-x-clip"
      style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
      <style>{CSS}</style>
      {hero}
      <VelocityMarquee>
        <span className="px-6 text-2xl font-black italic" style={{ color: tokens.accentText }}>
          {storeName} ✦ {t.headlineA} {t.headlineB} ✦
        </span>
      </VelocityMarquee>
      <section data-st-section="pieces" className={`py-16 ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))]' : 'px-5'}`}>
        <h2 className={`font-black italic ${desktop ? 'text-[42px]' : 'text-[28px]'}`}>{t.pieces}</h2>
        <div className="mt-7 flex flex-wrap gap-2" role="tablist" aria-label={t.pieces}>
          {categories.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={activeFilter === c}
              onClick={() => setFilter(c)}
              className="sp-tap sp-focus -skew-x-6 px-5 text-sm font-black"
              style={{
                background: activeFilter === c ? tokens.accentStrong : CARD,
                color: activeFilter === c ? tokens.accentInk : INK,
                border: `1px solid ${tokens.hairlineStrong}`,
              }}>
              {c === 'ALL' ? t.all : c}
            </button>
          ))}
        </div>
        <div className={`mt-10 grid gap-6 ${desktop ? 'grid-cols-4' : 'grid-cols-1'}`}>
          {shown.map(card)}
        </div>
      </section>
      <footer className={`pt-8 text-center ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))] pb-16' : 'px-5 pb-36'}`}>
        <p className="mx-auto min-w-0 max-w-full truncate text-xl font-black italic">{storeName}</p>
        <p className="mt-2 text-sm" style={{ color: tokens.mutedText }}>{t.footer}</p>
        <div className="mt-8 flex justify-center"><SketchBadge /></div>
      </footer>

      {/* 1-tap cart dock (mobile thumb zone) */}
      {!desktop ? (
        <button type="button" onClick={commerce.cartCount > 0 ? commerce.openCart : scrollToPieces}
          className="sp-tap sp-focus fixed inset-x-5 z-[60] flex items-center justify-center gap-2 rounded-full py-4 text-[15px] font-black shadow-2xl"
          style={{
            bottom: 'max(16px, env(safe-area-inset-bottom))',
            background: INK, color: BG,
          }}>
          <ShoppingBag size={18} /> {commerce.cartCount > 0 ? t.cart : t.browse}
          {commerce.cartCount ? ` (${commerce.cartCount})` : ''}
        </button>
      ) : null}

      <SpecialBottomSheet open={specOpen} onOpenChange={setSpecOpen}
        title={t.specs} rtl={lang === 'ar'}>
        <ul className="space-y-2" style={{ color: INK }}>
          {t.specRows.map(([k, v]) => (
            <li key={k} className="flex items-center justify-between rounded-2xl px-4 py-3"
              style={{ border: `1px solid ${tokens.hairline}` }}>
              <span className="text-sm font-black" style={{ color: tokens.mutedText }}>{k}</span>
              <span className="text-base font-black tabular-nums">{v}</span>
            </li>
          ))}
        </ul>
      </SpecialBottomSheet>
      {commerce.sheets}
    </div>
  );
};
