// AetherGlass — AETHER (perfume / beauty), Special tier. Locked art
// direction: zero-gravity liquid glass, organic SVG masks, light
// halos, scent-note pyramid (Top / Heart / Base). Desktop: levitation
// drift, refractive glass cards, portal expansion, note hover
// highlights. Mobile native: full-height story cards with
// gradient-warmth scroll, note chips bottom sheet, floating cart
// orb. Cart/COD = shared special sheets. Accent = WCAG engine.
import { getProductCardCtaLabel } from '../../lib/storefront/productCta';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MerchantLogoMark } from './BrandLogoMark';
import { ShoppingBag, Sparkles } from 'lucide-react';
import type { CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import { StoreLanguagePill, useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { SketchBadge } from '../footer/SketchBadge';
import { deriveSpecialAccentTokens, specialAccentVars } from '../../utils/special-color-tokens';
import { MaskedMedia } from '../special/primitives/masks';
import { SpecialBottomSheet } from '../special/primitives/SpecialBottomSheetLazy';
import { usePrefersReducedMotion, useScrollProgress } from '../special/primitives/hooks';
import { useSpecialCommerce, type SpecialCommerceProps } from '../special/SpecialCommerce';
import { AutoFitText } from './AutoFitText';

export type AetherGlassProps = SpecialCommerceProps;

// Hero: verified 2026-12-17 (HEAD 200 + viewed, no women, no brands).
const HERO_IMG = 'https://images.pexels.com/photos/35152908/pexels-photo-35152908.jpeg?auto=compress&cs=tinysrgb&w=1600';
const BG = '#F3EDE3';
const CARD = '#FFFDF8';
const INK = '#2A2118';

const COPY = {
  ar: {
    kicker: 'عطور وعناية — تركيبات أصلية', headlineA: 'عطر', headlineB: 'يطفو حولك',
    sub: 'عطور مركّزة وزيوت عناية بمكونات طبيعية، ثبات يدوم طول اليوم. جرّب هرم النوتات واختار بصمتك.',
    shop: 'اكتشف العطور', pyramid: 'هرم النوتات',
    notes: [
      ['المقدمة', 'برغموت — فلفل وردي — زعفران', 'أول انطباع: انتعاش مضيء يفتح النفس.'],
      ['القلب', 'ورد طائفي — ياسمين — قرفة', 'روح العطر: دفء زهري يفضل حاضر.'],
      ['القاعدة', 'عود — عنبر — مسك أبيض', 'البصمة الأخيرة: عمق يثبت على الجلد والهدوم.'],
    ],
    pieces: 'كل المنتجات', all: 'الكل', notesBtn: 'النوتات',
    footer: 'زجاج سائل. ضوء هادئ. بصمة ما تتنسيش.',
    quickAdd: 'إضافة سريعة', chooseVariant: 'اختار الحجم', addToCart: 'ضيف للسلة',
    added: 'اتضافت للسلة ✓', cart: 'السلة', empty: 'السلة فاضية — اختار عطرك.',
    subtotal: 'المجموع', shipping: 'الشحن', total: 'الإجمالي عند الاستلام',
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', browse: 'تصفح المنتجات', name: 'الاسم بالكامل',
    phone: 'رقم الموبايل', gov: 'المحافظة', address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…', done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    freeShip: 'مجاني', variant: 'الحجم',
  },
  en: {
    kicker: 'PERFUME & CARE — ORIGINAL BLENDS', headlineA: 'SCENT', headlineB: 'IN ZERO GRAVITY',
    sub: 'Concentrated perfumes and care oils with natural ingredients and all-day longevity. Explore the note pyramid and pick your signature.',
    shop: 'DISCOVER SCENTS', pyramid: 'THE NOTE PYRAMID',
    notes: [
      ['Top', 'Bergamot — Pink pepper — Saffron', 'First impression: a luminous, opening freshness.'],
      ['Heart', 'Taif rose — Jasmine — Cinnamon', 'The soul: floral warmth that stays present.'],
      ['Base', 'Oud — Amber — White musk', 'The final signature: depth that holds on skin and cloth.'],
    ],
    pieces: 'ALL PRODUCTS', all: 'ALL', notesBtn: 'Notes',
    footer: 'Liquid glass. Quiet light. An unforgettable signature.',
    quickAdd: 'QUICK ADD', chooseVariant: 'Choose size', addToCart: 'ADD TO CART',
    added: 'Added to cart ✓', cart: 'CART', empty: 'Your cart is empty — pick your scent.',
    subtotal: 'Subtotal', shipping: 'Shipping', total: 'Total on delivery',
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', browse: 'Browse products', name: 'Full name',
    phone: 'Mobile number', gov: 'Governorate', address: 'Full address',
    sending: 'Sending…', done: 'Order received ✓ We will call to confirm.',
    freeShip: 'Free', variant: 'Size',
  },
} as const;

const CSS = `
@keyframes ae-rise{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
@keyframes ae-halo{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:.9;transform:scale(1.08)}}
.ae-rise{animation:ae-rise .8s cubic-bezier(.22,1,.36,1) both}
.ae-halo{animation:ae-halo 7s ease-in-out infinite}
.ae-glass{background:color-mix(in srgb, #ffffff 55%, transparent);backdrop-filter:blur(14px) saturate(1.3);border:1px solid color-mix(in srgb, #ffffff 70%, transparent)}
.ae-portal{transition:transform .6s cubic-bezier(.22,1,.36,1)}
@media(hover:hover){.ae-card:hover .ae-portal{transform:scale(1.07)}.ae-note:hover{transform:translateY(-4px)}}
.ae-note{transition:transform .35s ease,background .35s ease}
@media(prefers-reduced-motion:reduce){.ae-rise,.ae-halo{animation:none}.ae-portal,.ae-note{transition:none}}
`;

export const AetherGlass: React.FC<AetherGlassProps> = (props) => {
  const { products, accent, layout, storeName, initialLang, onLangChange,
    firstFoldOnly = false, isCover = false } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#7C5CBF', { bg: BG, card: CARD });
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
  const storyRef = useRef<HTMLDivElement>(null);
  const warmth = useScrollProgress(storyRef);
  const [filter, setFilter] = useState('ALL');
  const [note, setNote] = useState(1);
  const [notesOpen, setNotesOpen] = useState(false);
  const commerce = useSpecialCommerce(props, lang, t, tokens, INK);

  const visible = useMemo(() => products.filter((p) => p.visible !== false), [products]);
  // Tabs from actual resolved products; stale selection fails
  // safe to ALL (zero empty grids, Task A).
  const { tabs: categories, active: activeFilter } = useMemo(
    () => deriveActiveCategories(visible, { allLabel: 'ALL', selected: filter }),
    [visible, filter],
  );
  const shown = filterByActiveCategory(visible, activeFilter, 'ALL');
  const scrollToPieces = () => {
    if (isCover) return;
    rootRef.current?.querySelector('[data-ae-section="pieces"]')
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  };
  const flipLang = (next: StoreLanguage) => { setLang(next); onLangChange?.(next); };

  const card = (p: CustomProduct, i: number) => (
    <article key={p.id} className="ae-card" data-ae-product={p.id}>
      <div className="ae-portal relative">
        <MaskedMedia variant={i % 3 === 0 ? 'blob' : i % 3 === 1 ? 'capsule' : 'stone'}
          src={p.imageUrl} alt={p.name} aspectRatio="4 / 5" levitate={desktop && i % 2 === 0} />
        {p.badge ? (
          <span className="absolute start-3 top-6 z-[3] rounded-full px-3 py-1 text-[11px] font-black"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{p.badge}</span>
        ) : null}
      </div>
      <div className={`ae-glass -mt-8 relative z-[2] rounded-3xl text-center shadow-xl ${desktop ? 'mx-2 p-4' : 'mx-1 p-3'}`}>
        <p className="text-[11px] font-black tracking-[0.2em]" style={{ color: tokens.mutedText }}>{p.category}</p>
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
      <span className="flex min-w-0 items-center gap-2.5"><MerchantLogoMark size={36} background={tokens.accentStrong} /><p className={`flex min-w-0 items-center gap-2 font-black tracking-[0.18em] ${desktop ? 'text-[20px]' : 'text-[17px]'}`} data-paradigm-wordmark>
        <Sparkles size={19} className="shrink-0" style={{ color: tokens.accentText }} />
        <span className="min-w-0 truncate">{storeName}</span>
      </p></span>
      <div className="flex shrink-0 items-center gap-2">
        <StoreLanguagePill value={lang} onChange={flipLang} />
        <button type="button" onClick={commerce.openCart} aria-label={t.cart}
          className="sp-tap sp-focus ae-glass relative grid place-items-center rounded-full" style={{ color: INK }}>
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

  const halo = (size: number, top: string, start: string) => (
    <div aria-hidden="true" className="ae-halo pointer-events-none absolute rounded-full"
      style={{
        width: size, height: size, top, insetInlineStart: start,
        background: `radial-gradient(circle, ${tokens.glow} 0%, transparent 68%)`,
        filter: 'blur(6px)',
      }} />
  );

  const hero = (
    <section className="relative overflow-hidden" style={{ minHeight: '100svh' }}>
      {halo(520, '-12%', '52%')}
      {halo(340, '55%', '-8%')}
      {header}
      {desktop ? (
        <div className="relative grid min-h-[100svh] grid-cols-12 items-center gap-8 px-[max(56px,calc((100%_-_1380px)/2_+_56px))] pb-14 pt-28">
          <div className="ae-rise col-span-6 max-w-[560px]">
            <p className="text-xs font-black tracking-[0.32em]" style={{ color: tokens.accentText }}>{t.kicker}</p>
            <AutoFitText as="h1" maxLines={2} minPx={40} hardFloor
              className="mt-5 text-[80px] font-black leading-[1.08] tracking-tight">
              {t.headlineA}<br />
              <span style={{ color: tokens.accentText }}>{t.headlineB}</span>
            </AutoFitText>
            <p className="mt-6 max-w-[520px] text-[17px] leading-relaxed" style={{ color: tokens.mutedText }}>{t.sub}</p>
            <button type="button" onClick={scrollToPieces}
              className="sp-tap sp-focus mt-8 inline-flex h-[52px] items-center rounded-full px-8 text-sm font-black tracking-widest"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {t.shop}
            </button>
            {/* Scent-note pyramid, hover highlights */}
            <p className="mt-12 text-xs font-black tracking-[0.28em]" style={{ color: tokens.mutedText }}>
              {t.pyramid}
            </p>
            <div className="mt-3 space-y-2">
              {t.notes.map(([h, list, desc], i) => (
                <button key={h} type="button"
                  onMouseEnter={() => setNote(i)} onFocus={() => setNote(i)}
                  onClick={() => setNote(i)} aria-pressed={note === i}
                  className="ae-note sp-focus block w-full rounded-3xl px-5 py-3 text-start"
                  style={{
                    marginInlineStart: `${i * 9}%`, width: `${100 - i * 9}%`,
                    background: note === i ? tokens.surfaceTint : 'transparent',
                    border: `1px solid ${note === i ? tokens.hairlineStrong : tokens.hairline}`,
                  }}>
                  <span className="flex flex-wrap items-baseline gap-x-3">
                    <span className="font-black" style={{ color: tokens.accentText }}>{h}</span>
                    <span className="text-sm font-bold">{list}</span>
                  </span>
                  {note === i ? (
                    <span className="mt-1 block text-sm" style={{ color: tokens.mutedText }}>{desc}</span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>
          <div className="relative col-span-6">
            <MaskedMedia variant="blob" src={HERO_IMG} alt={storeName}
              aspectRatio="4 / 5" eager levitate className="mx-auto max-w-[540px]" />
            <div className="absolute -bottom-4 start-4 w-40">
              <MaskedMedia variant="capsule" src={visible[3]?.imageUrl ?? HERO_IMG}
                alt="" aspectRatio="3 / 4" levitate />
            </div>
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-[100svh] flex-col px-5 pb-36 pt-[76px]">
          <p className="ae-rise text-xs font-black tracking-[0.28em]" style={{ color: tokens.accentText }}>{t.kicker}</p>
          <AutoFitText as="h1" maxLines={2} minPx={28} hardFloor
            className="ae-rise mt-3 text-[44px] font-black leading-[1.12]">
            {t.headlineA} <span style={{ color: tokens.accentText }}>{t.headlineB}</span>
          </AutoFitText>
          <div className="ae-rise mt-6">
            <MaskedMedia variant="blob" src={HERO_IMG} alt={storeName} aspectRatio="4 / 3.4" eager levitate />
          </div>
          <p className="mt-5 line-clamp-2 text-[15px] leading-relaxed" style={{ color: tokens.mutedText }}>{t.sub}</p>
          <div className="mt-6 flex gap-3">
            <button type="button" onClick={scrollToPieces}
              className="sp-tap sp-focus inline-flex h-[46px] flex-1 items-center justify-center rounded-full text-sm font-black tracking-widest"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {t.shop}
            </button>
            <button type="button" onClick={() => !isCover && setNotesOpen(true)}
              className="sp-tap sp-focus ae-glass inline-flex h-[46px] items-center rounded-full px-6 text-sm font-black" style={{ color: INK }}>
              {t.notesBtn}
            </button>
          </div>
        </div>
      )}
    </section>
  );

  if (firstFoldOnly) {
    return (
      <div dir={dir} lang={lang} data-special-template="aether"
        className="sp-root relative overflow-hidden"
        style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
        <style>{CSS}</style>{hero}
      </div>
    );
  }

  return (
    <div ref={rootRef} dir={dir} lang={lang} data-special-template="aether"
      className="sp-root relative overflow-x-clip"
      style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
      <style>{CSS}</style>
      {hero}

      {/* Mobile full-height story cards, gradient warmth by scroll */}
      {!desktop ? (
        <div ref={storyRef} className="relative">
          {visible.slice(0, 3).map((p, i) => (
            <section key={p.id} className="flex min-h-[92dvh] flex-col justify-center px-5 py-10"
              style={{
                background: `linear-gradient(180deg, ${BG} 0%, color-mix(in srgb, ${tokens.accent} ${Math.round(8 + warmth * 22)}%, ${BG}) 100%)`,
              }}>
              <p className="text-[11px] font-black tracking-[0.3em]" style={{ color: tokens.accentText }}>
                {t.notes[i][0]} — {t.notes[i][1]}
              </p>
              <div className="mt-5">
                <MaskedMedia variant="blob" src={p.imageUrl} alt={p.name} aspectRatio="4 / 5" levitate />
              </div>
              <h2 className="mt-6 text-3xl font-black">{p.name}</h2>
              <p className="mt-2 leading-relaxed" style={{ color: tokens.mutedText }}>{t.notes[i][2]}</p>
              <div className="mt-5 flex items-center gap-4">
                {commerce.price(p)}
                <button type="button" onClick={() => commerce.openQuickAdd(p)}
                  className="sp-tap sp-focus rounded-full px-6 py-3 text-sm font-black"
                  style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                  {t.addToCart}
                </button>
              </div>
            </section>
          ))}
        </div>
      ) : null}

      <section data-ae-section="pieces"
        className={desktop ? 'relative px-[max(56px,calc((100%_-_1380px)/2_+_56px))] py-16' : 'relative px-3.5 py-14'}>
        {halo(420, '-6%', '70%')}
        <h2 className={`relative font-black ${desktop ? 'text-[42px]' : 'text-[28px]'}`}>{t.pieces}</h2>
        <div className="relative mt-7 flex flex-wrap gap-2" role="tablist" aria-label={t.pieces}>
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
          ? 'relative mt-12 grid grid-cols-4 gap-x-7 gap-y-12'
          : 'relative mt-8 grid grid-cols-2 gap-3'}>
          {shown.map(card)}
        </div>
      </section>

      <footer className={`pt-8 text-center ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))] pb-16' : 'px-5 pb-36'}`}>
        <p className="mx-auto min-w-0 max-w-full truncate text-xl font-black tracking-[0.2em]">{storeName}</p>
        <p className="mt-2 text-sm" style={{ color: tokens.mutedText }}>{t.footer}</p>
        <div className="mt-8 flex justify-center"><SketchBadge /></div>
      </footer>

      {/* Floating cart orb (mobile) */}
      {!desktop ? (
        <button type="button" onClick={commerce.cartCount > 0 ? commerce.openCart : scrollToPieces} aria-label={commerce.cartCount > 0 ? t.cart : t.browse}
          className="sp-tap sp-focus fixed z-[60] grid place-items-center rounded-full shadow-2xl"
          style={{
            bottom: 'max(20px, env(safe-area-inset-bottom))', insetInlineEnd: 20,
            width: 64, height: 64,
            background: tokens.accentStrong, color: tokens.accentInk,
            boxShadow: `0 18px 44px ${tokens.glow}`,
          }}>
          <ShoppingBag size={24} />
          {commerce.cartCount ? (
            <span className="absolute -top-1 -end-1 grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-black"
              style={{ background: INK, color: BG }}>
              {commerce.cartCount}
            </span>) : null}
        </button>
      ) : null}

      <SpecialBottomSheet open={notesOpen} onOpenChange={setNotesOpen}
        title={t.pyramid} rtl={lang === 'ar'}>
        <div className="space-y-3" style={{ color: INK }}>
          {t.notes.map(([h, list, desc], i) => (
            <div key={h} className="rounded-3xl p-4"
              style={{
                marginInlineStart: `${i * 8}%`,
                border: `1px solid ${tokens.hairlineStrong}`,
                background: tokens.surfaceTint,
              }}>
              <p className="font-black" style={{ color: tokens.accentText }}>{h}</p>
              <p className="mt-1 text-sm font-bold">{list}</p>
              <p className="mt-1 text-sm" style={{ color: tokens.mutedText }}>{desc}</p>
            </div>
          ))}
        </div>
      </SpecialBottomSheet>
      {commerce.sheets}
    </div>
  );
};
