// AtelierCouture — ATELIER (luxury fashion / couture), Special tier.
// Locked art direction: Swiss museum editorial + Parisian runway —
// 1px golden-ratio hairline framing, cathedral-arch / capsule masks,
// serene typography, sculptural whitespace. Desktop: asymmetrical
// pinned-chapter storytelling (sticky garment, scrolling styling
// notes), silk multi-depth parallax, hover fabric/alternate-angle
// crossfade. Mobile native: magazine vertical editorial, swipe deck
// of outfit angles, frosted-glass bottom pill nav (thumb zone),
// slide-up size-guide/drape sheet, 100dvh + safe-area + 44px.
// Cart/COD = shared special commerce sheets. Accent = WCAG engine.
import React, { useMemo, useRef, useState } from 'react';
import { ArrowDown, Ruler, ShoppingBag } from 'lucide-react';
import type { CustomProduct } from '../../types';
import { StoreLanguagePill, useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { SketchBadge } from '../footer/SketchBadge';
import { deriveSpecialAccentTokens, specialAccentVars } from '../../utils/special-color-tokens';
import { MaskedMedia } from '../special/primitives/masks';
import { OrbitalDock } from '../special/primitives/navigation';
import { SpecialBottomSheet, SnapDeck } from '../special/primitives/sheets-decks';
import { usePrefersReducedMotion, useScrollProgress } from '../special/primitives/hooks';
import { useSpecialCommerce, type SpecialCommerceProps } from '../special/SpecialCommerce';

export type AtelierCoutureProps = SpecialCommerceProps;

// Hero: verified 2026-12-17 (HEAD 200 + viewed, no women, no brands).
const HERO_IMG = 'https://images.pexels.com/photos/12299940/pexels-photo-12299940.jpeg?auto=compress&cs=tinysrgb&w=1600';
const SILK_IMG = 'https://images.pexels.com/photos/17325401/pexels-photo-17325401.jpeg?auto=compress&cs=tinysrgb&w=900';
const BG = '#F6F1E7';
const CARD = '#FFFDF8';
const INK = '#1C1917';

const COPY = {
  ar: {
    kicker: 'دار أزياء — مجموعة الموسم', headlineA: 'الهدوء', headlineB: 'هو الفخامة',
    sub: 'قطع كوتور وريدي-تو-وير بقصّات معمارية وخامات طبيعية. كل قطعة بتتخيّط بعناية وبتعيش معاك سنين.',
    shop: 'اكتشف المجموعة', chapters: ['المجموعة', 'الحكاية', 'القطع', 'المقاسات'],
    story: 'حكاية الدار', notes: [
      ['القماش أولاً', 'حرير وكشمير وصوف طبيعي، بنختار الخامة قبل ما نرسم القصّة.'],
      ['قصّة معمارية', 'خطوط نظيفة ونسب مدروسة زي واجهات المتاحف السويسرية.'],
      ['تفصيل يعيش', 'خياطة داخلية مخفية وتشطيب يدوي في كل غرزة باينة.'],
    ],
    pieces: 'قطع المجموعة', all: 'الكل', sizeGuide: 'دليل المقاسات والانسدال',
    drape: 'الانسدال: القماش بينزل بخط مستقيم من الكتف. لو بين مقاسين، اختار الأكبر للمعاطف والأصغر للفساتين.',
    sizes: [['S', 'صدر 86 — وسط 68'], ['M', 'صدر 92 — وسط 74'], ['L', 'صدر 98 — وسط 80'], ['XL', 'صدر 104 — وسط 86']],
    footer: 'أتيليه هادئ. خامة صادقة. قطعة واحدة تكفي.',
    quickAdd: 'إضافة سريعة', chooseVariant: 'اختار المقاس', addToCart: 'ضيف للسلة',
    added: 'اتضافت للسلة ✓', cart: 'السلة', empty: 'السلة فاضية — اختار قطعة من المجموعة.',
    subtotal: 'المجموع', shipping: 'الشحن', total: 'الإجمالي عند الاستلام',
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', name: 'الاسم بالكامل',
    phone: 'رقم الموبايل', gov: 'المحافظة', address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…', done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    freeShip: 'مجاني', variant: 'المقاس',
  },
  en: {
    kicker: 'MAISON — SEASON COLLECTION', headlineA: 'QUIET', headlineB: 'IS LUXURY',
    sub: 'Couture and minimal ready-to-wear with architectural cuts and natural cloth. Every piece is made to live with you for years.',
    shop: 'EXPLORE THE COLLECTION', chapters: ['COLLECTION', 'STORY', 'PIECES', 'SIZES'],
    story: 'THE MAISON STORY', notes: [
      ['Cloth first', 'Silk, cashmere and natural wool — the fabric is chosen before the cut is drawn.'],
      ['Architectural cut', 'Clean lines and studied proportions, like a Swiss museum facade.'],
      ['Made to last', 'Hidden inner seams and hand finishing on every visible stitch.'],
    ],
    pieces: 'THE PIECES', all: 'ALL', sizeGuide: 'Size & drape guide',
    drape: 'Drape: cloth falls in a straight line from the shoulder. Between sizes, size up for coats, down for dresses.',
    sizes: [['S', 'Bust 86 — Waist 68'], ['M', 'Bust 92 — Waist 74'], ['L', 'Bust 98 — Waist 80'], ['XL', 'Bust 104 — Waist 86']],
    footer: 'A quiet atelier. Honest cloth. One piece is enough.',
    quickAdd: 'QUICK ADD', chooseVariant: 'Choose size', addToCart: 'ADD TO CART',
    added: 'Added to cart ✓', cart: 'CART', empty: 'Your cart is empty — pick a piece.',
    subtotal: 'Subtotal', shipping: 'Shipping', total: 'Total on delivery',
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', name: 'Full name',
    phone: 'Mobile number', gov: 'Governorate', address: 'Full address',
    sending: 'Sending…', done: 'Order received ✓ We will call to confirm.',
    freeShip: 'Free', variant: 'Size',
  },
} as const;

const CSS = `
@keyframes at-rise{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
.at-rise{animation:at-rise .8s cubic-bezier(.22,1,.36,1) both}
.at-card .at-alt{opacity:0;transition:opacity .55s ease}
@media(hover:hover){.at-card:hover .at-alt{opacity:1}.at-card:hover .at-main{transform:scale(1.04)}}
.at-main{transition:transform .7s cubic-bezier(.22,1,.36,1)}
@media(prefers-reduced-motion:reduce){.at-rise{animation:none}.at-main,.at-card .at-alt{transition:none}}
`;

export const AtelierCouture: React.FC<AtelierCoutureProps> = (props) => {
  const { products, accent, formatPrice, layout, storeName, initialLang,
    onLangChange, firstFoldOnly = false, isCover = false } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#B08D2E', { bg: BG, card: CARD });
  const ctx = useStoreLanguage();
  const [lang, setLang] = useState<StoreLanguage>(initialLang ?? ctx.lang ?? 'ar');
  const t = COPY[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const rootRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLElement>(null);
  const progress = useScrollProgress(storyRef);
  const [chapter, setChapter] = useState('collection');
  const [filter, setFilter] = useState('ALL');
  const [guideOpen, setGuideOpen] = useState(false);
  const commerce = useSpecialCommerce(props, lang, t, tokens, INK);

  const visible = useMemo(() => products.filter((p) => p.visible !== false), [products]);
  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(visible.map((p) => p.category).filter(Boolean)))],
    [visible]);
  const shown = filter === 'ALL' ? visible : visible.filter((p) => p.category === filter);
  const ids = ['collection', 'story', 'pieces', 'sizes'];
  const scrollTo = (id: string) => {
    setChapter(id);
    if (id === 'sizes') { if (!isCover) setGuideOpen(true); return; }
    if (isCover) return;
    rootRef.current?.querySelector(`[data-at-section="${id}"]`)
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  };
  const flipLang = (next: StoreLanguage) => { setLang(next); onLangChange?.(next); };

  const card = (p: CustomProduct, i: number) => (
    <article key={p.id} className="at-card" data-at-product={p.id}>
      <div className="relative" style={{ aspectRatio: '3/4' }}>
        <MaskedMedia variant={i % 2 ? 'capsule' : 'arch'} src={p.imageUrl} alt={p.name}
          aspectRatio="3 / 4" className="at-main" />
        <img src={SILK_IMG} alt="" aria-hidden="true" loading="lazy"
          className="at-alt pointer-events-none absolute inset-0 h-full w-full object-cover mix-blend-overlay" />
        {p.badge ? (
          <span className="absolute start-3 top-10 z-[3] rounded-full px-3 py-1 text-[11px] font-black"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{p.badge}</span>
        ) : null}
      </div>
      <div className="px-1 pt-4 text-center">
        <p className="text-[11px] font-black tracking-[0.22em]" style={{ color: tokens.mutedText }}>{p.category}</p>
        <h3 className="mt-1 line-clamp-2 min-h-[2.6em] text-[15px] font-black leading-snug">{p.name}</h3>
        <div className="mt-2 flex items-center justify-center gap-3">
          {commerce.price(p)}
          <button type="button" onClick={() => commerce.openQuickAdd(p)}
            aria-label={`${t.quickAdd}: ${p.name}`}
            className="sp-tap sp-focus rounded-full px-4 text-[13px] font-black"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
            {t.quickAdd}
          </button>
        </div>
      </div>
    </article>
  );

  const hero = (
    <section data-at-section="collection" className="relative overflow-hidden"
      style={{ minHeight: desktop ? '100dvh' : '100dvh' }}>
      {/* golden-ratio hairline frame */}
      <div aria-hidden="true" className="pointer-events-none absolute"
        style={{ inset: desktop ? 28 : 14, border: `1px solid ${tokens.hairline}` }} />
      <div aria-hidden="true" className="pointer-events-none absolute"
        style={{
          top: desktop ? 28 : 14, bottom: desktop ? 28 : 14,
          insetInlineStart: '61.8%', width: 1, background: tokens.hairline,
        }} />
      <header className="absolute inset-x-0 top-0 z-40 flex items-center justify-between gap-3 px-6 py-5 md:px-12"
        style={{ paddingTop: 'max(20px, env(safe-area-inset-top))' }}>
        <p className="text-lg font-black tracking-[0.28em]">{storeName}</p>
        <div className="flex items-center gap-2">
          <StoreLanguagePill value={lang} onChange={flipLang} />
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

      {desktop ? (
        <div className="grid min-h-[100dvh] grid-cols-12 items-center gap-8 px-16 pb-16 pt-28">
          <div className="at-rise col-span-6">
            <p className="text-xs font-black tracking-[0.34em]" style={{ color: tokens.accentText }}>{t.kicker}</p>
            <h1 className="mt-6 text-[92px] font-black leading-[0.98] tracking-tight">
              {t.headlineA}<br />
              <span style={{ color: tokens.accentText }}>{t.headlineB}</span>
            </h1>
            <p className="mt-7 max-w-md text-lg leading-relaxed" style={{ color: tokens.mutedText }}>{t.sub}</p>
            <button type="button" onClick={() => scrollTo('pieces')}
              className="sp-tap sp-focus mt-9 rounded-full px-8 py-3.5 text-sm font-black tracking-widest"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {t.shop}
            </button>
          </div>
          <div className="relative col-span-6">
            <div style={{ transform: reduced ? undefined : `translateY(${(progress - 0.5) * -34}px)` }}>
              <MaskedMedia variant="arch" src={HERO_IMG} alt={storeName}
                aspectRatio="4 / 5" eager className="mx-auto max-w-[520px]" />
            </div>
            <div className="absolute -bottom-8 start-2 w-44"
              style={{ transform: reduced ? undefined : `translateY(${(progress - 0.5) * 52}px)` }}>
              <MaskedMedia variant="capsule" src={visible[5]?.imageUrl ?? SILK_IMG}
                alt="" aspectRatio="3 / 4" />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-h-[100dvh] flex-col px-6 pb-32 pt-24">
          <p className="at-rise text-[11px] font-black tracking-[0.3em]" style={{ color: tokens.accentText }}>{t.kicker}</p>
          <h1 className="at-rise mt-4 text-[54px] font-black leading-[1.02]">
            {t.headlineA}<br /><span style={{ color: tokens.accentText }}>{t.headlineB}</span>
          </h1>
          <div className="at-rise mt-7">
            <MaskedMedia variant="arch" src={HERO_IMG} alt={storeName} aspectRatio="4 / 5" eager />
          </div>
          <p className="mt-6 text-[15px] leading-relaxed" style={{ color: tokens.mutedText }}>{t.sub}</p>
          <button type="button" onClick={() => scrollTo('pieces')}
            className="sp-tap sp-focus mt-6 flex items-center justify-center gap-2 rounded-full py-3.5 text-sm font-black tracking-widest"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
            {t.shop} <ArrowDown size={16} />
          </button>
        </div>
      )}
    </section>
  );

  if (firstFoldOnly) {
    return (
      <div dir={dir} lang={lang} data-special-template="atelier"
        className="sp-root relative overflow-hidden"
        style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
        <style>{CSS}</style>{hero}
      </div>
    );
  }

  return (
    <div ref={rootRef} dir={dir} lang={lang} data-special-template="atelier"
      className="sp-root relative overflow-x-clip"
      style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
      <style>{CSS}</style>
      {hero}

      {/* Pinned-chapter storytelling (desktop) / magazine notes (mobile) */}
      <section ref={storyRef} data-at-section="story" className="relative px-6 py-20 md:px-16">
        <p className="text-xs font-black tracking-[0.34em]" style={{ color: tokens.accentText }}>{t.story}</p>
        {desktop ? (
          <div className="mt-10 grid grid-cols-12 gap-10">
            <div className="col-span-5">
              <div className="sticky top-24">
                <MaskedMedia variant="arch" src={visible[6]?.imageUrl ?? HERO_IMG}
                  alt="" aspectRatio="3 / 4" />
              </div>
            </div>
            <div className="col-span-7 space-y-40 py-24">
              {t.notes.map(([h, b], i) => (
                <div key={h} style={{ marginInlineStart: i % 2 ? '18%' : 0, maxWidth: 460 }}>
                  <p className="text-6xl font-black" style={{ color: tokens.hairlineStrong }}>0{i + 1}</p>
                  <h2 className="mt-3 text-4xl font-black">{h}</h2>
                  <p className="mt-3 text-lg leading-relaxed" style={{ color: tokens.mutedText }}>{b}</p>
                  <div className="mt-6 h-px w-24" style={{ background: tokens.accentStrong }} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            {t.notes.map(([h, b], i) => (
              <div key={h} className="border-t pt-6" style={{ borderColor: tokens.hairline }}>
                <p className="text-4xl font-black" style={{ color: tokens.hairlineStrong }}>0{i + 1}</p>
                <h2 className="mt-2 text-2xl font-black">{h}</h2>
                <p className="mt-2 leading-relaxed" style={{ color: tokens.mutedText }}>{b}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Swipe deck of outfit angles (mobile) */}
      {!desktop ? (
        <SnapDeck ariaLabel={t.pieces} itemWidth="78%">
          {visible.slice(0, 6).map((p, i) => card(p, i))}
        </SnapDeck>
      ) : null}

      <section data-at-section="pieces" className="px-6 py-20 md:px-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-4xl font-black md:text-6xl">{t.pieces}</h2>
          <button type="button" onClick={() => !isCover && setGuideOpen(true)}
            className="sp-tap sp-focus flex items-center gap-2 rounded-full px-5 text-sm font-black"
            style={{ border: `1px solid ${tokens.hairlineStrong}` }}>
            <Ruler size={16} /> {t.sizeGuide}
          </button>
        </div>
        <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label={t.pieces}>
          {categories.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={filter === c}
              onClick={() => setFilter(c)}
              className="sp-tap sp-focus rounded-full px-5 text-sm font-black"
              style={{
                background: filter === c ? tokens.accentStrong : 'transparent',
                color: filter === c ? tokens.accentInk : INK,
                border: `1px solid ${filter === c ? tokens.accentStrong : tokens.hairlineStrong}`,
              }}>
              {c === 'ALL' ? t.all : c}
            </button>
          ))}
        </div>
        <div className={`mt-12 grid gap-x-8 gap-y-14 ${desktop ? 'grid-cols-4' : 'grid-cols-2'}`}>
          {shown.map((p, i) => card(p, i))}
        </div>
      </section>

      <footer className="px-6 pb-36 pt-10 text-center md:px-16 md:pb-16">
        <div className="mx-auto mb-8 h-px w-40" style={{ background: tokens.hairlineStrong }} />
        <p className="text-xl font-black">{storeName}</p>
        <p className="mt-2 text-sm" style={{ color: tokens.mutedText }}>{t.footer}</p>
        <div className="mt-8 flex justify-center"><SketchBadge /></div>
      </footer>

      {!desktop ? (
        <OrbitalDock activeId={chapter} onSelect={scrollTo} ariaLabel={t.chapters[0]}
          items={ids.map((id, i) => ({
            id, label: t.chapters[i],
            badge: id === 'pieces' ? commerce.cartCount || undefined : undefined,
          }))} />
      ) : null}

      <SpecialBottomSheet open={guideOpen} onOpenChange={setGuideOpen}
        title={t.sizeGuide} description={t.drape} rtl={lang === 'ar'}>
        <ul className="space-y-2" style={{ color: INK }}>
          {t.sizes.map(([s, m]) => (
            <li key={s} className="flex items-center justify-between rounded-2xl px-4 py-3"
              style={{ border: `1px solid ${tokens.hairline}` }}>
              <span className="text-base font-black">{s}</span>
              <span className="text-sm font-bold tabular-nums" style={{ color: tokens.mutedText }}>{m}</span>
            </li>
          ))}
        </ul>
      </SpecialBottomSheet>
      {commerce.sheets}
      <span className="sr-only">{formatPrice(0)}</span>
    </div>
  );
};
