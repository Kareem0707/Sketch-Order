// NoiseStreet — NOISE (youth men's streetwear), Special tier.
// Locked art direction: crimson zine collage on warm paper, torn
// edges, taped cards, sticker labels. Signature features: a
// 3-card fit-check deck, shop-the-look hotspots on the hero look,
// and a community strip with generic look labels (no handles).
// Desktop is a wide collage wall; mobile is a thumb deck + dock.
import { getProductCardCtaLabel } from '../../lib/storefront/productCta';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, MapPin } from 'lucide-react';
import { useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { deriveSpecialAccentTokens } from '../../utils/special-color-tokens';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import { usePrefersReducedMotion } from '../special/primitives/hooks';
import { useSpecialCommerce, type SpecialCommerceProps } from '../special/SpecialCommerce';
import { AutoFitText } from './AutoFitText';
import {
  TrioDock, TrioFooter, TrioGrid, TrioHeader, TrioTagline,
  trioRootStyle, trioScrollTo, type TrioCopy,
} from '../special/StreetwearTrioShared';

import { SmartStoreImage } from './SmartStoreImage';
export type NoiseStreetProps = SpecialCommerceProps;

// Hero: verified 2026-12-18 (HEAD 200 + viewed, man, no brands).
const HERO_IMG = 'https://images.pexels.com/photos/4665745/pexels-photo-4665745.jpeg?auto=compress&cs=tinysrgb&w=1600';
const BG = '#F4EFE6';
const CARD = '#FFFDF8';
const INK = '#1A1214';

const COPY: Record<StoreLanguage, TrioCopy & Record<string, string>> = {
  ar: {
    kicker: 'مجلة الشارع — العدد الأول', headlineA: 'اعمل', headlineB: 'دوشة',
    sub: 'هوديز جرافيك وتيشيرتات زين وكارجو شارع بألوان تصرخ من غير ما تعتذر. قلب في كروت الفيت تشيك، دوس على نقط اللوك، وادفع عند الاستلام.',
    shop: 'شوف العدد كله', deck: 'فيت تشيك اليوم', deckSub: '3 لوكات مختارة — قلب، قارن، وضيف اللي شبهك.',
    next: 'اللوك اللي بعده', prev: 'اللوك اللي قبله', look: 'لوك',
    hotspots: 'تسوق اللوك', hotspotsSub: 'دوس على أي نقطة في الصورة وتفتحلك القطعة على طول.',
    community: 'من الشارع', communitySub: 'لوكات حقيقية من زباين الشارع — من غير فلاتر ومن غير أسماء.',
    streetLook: 'لوك الشارع', pieces: 'كل القطع', all: 'الكل',
    footer: 'ورق دافي. أحمر قرمزي. دوشة محسوبة.',
    quickAdd: 'إضافة سريعة', chooseVariant: 'اختار المقاس', addToCart: 'ضيف للسلة',
    added: 'اتضافت للسلة ✓', cart: 'السلة', empty: 'السلة فاضية — اعمل دوشة الأول.',
    subtotal: 'المجموع', shipping: 'الشحن', total: 'الإجمالي عند الاستلام',
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', browse: 'تصفح المنتجات', name: 'الاسم بالكامل',
    phone: 'رقم الموبايل', gov: 'المحافظة', address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…', done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    freeShip: 'مجاني', variant: 'المقاس',
  },
  en: {
    kicker: 'STREET ZINE — ISSUE 01', headlineA: 'MAKE', headlineB: 'NOISE',
    sub: 'Graphic hoodies, zine tees and street cargo in colours that shout without apologizing. Flip the fit-check deck, tap the look hotspots, pay on delivery.',
    shop: 'SEE THE ISSUE', deck: 'TODAY FIT CHECK', deckSub: '3 picked looks — flip, compare, add the one that is you.',
    next: 'Next look', prev: 'Previous look', look: 'LOOK',
    hotspots: 'SHOP THE LOOK', hotspotsSub: 'Tap any dot on the photo and the piece opens instantly.',
    community: 'FROM THE STREET', communitySub: 'Real looks from street customers — no filters, no names.',
    streetLook: 'Street look', pieces: 'ALL PIECES', all: 'ALL',
    footer: 'Warm paper. Crimson red. Calculated noise.',
    quickAdd: 'QUICK ADD', chooseVariant: 'Choose size', addToCart: 'ADD TO CART',
    added: 'Added to cart ✓', cart: 'CART', empty: 'Your cart is empty — make some noise first.',
    subtotal: 'Subtotal', shipping: 'Shipping', total: 'Total on delivery',
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', browse: 'Browse products', name: 'Full name',
    phone: 'Mobile number', gov: 'Governorate', address: 'Full address',
    sending: 'Sending…', done: 'Order received ✓ We will call to confirm.',
    freeShip: 'Free', variant: 'Size',
  },
};

const CSS = `
@keyframes ns-pop{from{opacity:0;transform:translateY(20px) rotate(-1deg)}to{opacity:1;transform:none}}
.ns-pop{animation:ns-pop .65s cubic-bezier(.22,1,.36,1) both}
.ns-deck{transition:transform .45s cubic-bezier(.22,1,.36,1),opacity .45s ease}
.trio-card img{transition:transform .5s cubic-bezier(.22,1,.36,1)}
@media(hover:hover){.trio-card:hover img{transform:scale(1.05)}}
@media(prefers-reduced-motion:reduce){.ns-pop{animation:none}.ns-deck,.trio-card img{transition:none}}
`;

export const NoiseStreet: React.FC<NoiseStreetProps> = (props) => {
  const { products, accent, layout, storeName, tagline, textHighlights,
    initialLang, onLangChange, firstFoldOnly = false, isCover = false } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#D90429', { bg: BG, card: CARD });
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
  const raw = COPY[lang];
  const t: TrioCopy = raw;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const rootRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState('ALL');
  const [deckIdx, setDeckIdx] = useState(0);
  const commerce = useSpecialCommerce(props, lang, t, tokens, INK);

  const visible = useMemo(() => products.filter((p) => p.visible !== false), [products]);
  // Tabs from actual resolved products; stale selection fails
  // safe to ALL (zero empty grids, Task A).
  const { tabs: categories, active: activeFilter } = useMemo(
    () => deriveActiveCategories(visible, { allLabel: 'ALL', selected: filter }),
    [visible, filter],
  );
  const shown = filterByActiveCategory(visible, activeFilter, 'ALL');
  const deck = visible.slice(0, 3);
  const deckCurrent = deck[deckIdx % Math.max(deck.length, 1)];
  const hotspots = [
    { x: 50, y: 34, product: visible[5] },
    { x: 38, y: 62, product: visible[10] },
    { x: 64, y: 78, product: visible[15] },
  ].filter((h) => h.product);
  const community = visible.slice(3, 9);
  const flipLang = (next: StoreLanguage) => { setLang(next); onLangChange?.(next); };
  const go = (id: string) => trioScrollTo(rootRef, id, reduced, isCover);

  const hero = (
    <section className="relative overflow-hidden" style={{ minHeight: desktop ? '100dvh' : '100svh' }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0"
        style={{ background: `radial-gradient(ellipse 50% 40% at 82% 18%, ${tokens.glow} 0%, transparent 60%)`, opacity: 0.5 }} />
      <TrioHeader slug="noise-street" storeName={storeName} highlights={textHighlights}
        lang={lang} onLang={flipLang} dark={false} ink={INK} tokens={tokens}
        cartCount={commerce.cartCount} cartLabel={t.cart} onCart={commerce.openCart}
        desktop={desktop} radius={4} />
      <div className="relative grid items-center"
        style={{
          minHeight: desktop ? '100dvh' : '100svh',
          gridTemplateColumns: desktop ? '1fr 0.95fr' : '1fr',
          gap: desktop ? 52 : 24,
          paddingInline: desktop ? 'max(56px, calc((100% - 1380px) / 2 + 56px))' : 20,
          paddingTop: desktop ? 120 : 84,
          paddingBottom: desktop ? 64 : 120,
        }}>
        <div className="ns-pop max-w-[560px]">
          <p className="inline-block -rotate-2 px-3 py-1 text-xs font-black tracking-[0.28em]"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
            {raw.kicker}
          </p>
          <AutoFitText as="h1" maxLines={2} maxPx={desktop ? 88 : 48}
            minPx={desktop ? 46 : 32} hardFloor
            className="mt-5 font-black leading-[1.05]">
            {raw.headlineA}<br />
            <span style={{ color: tokens.accentText }}>{raw.headlineB}</span>
          </AutoFitText>
          {tagline ? (
            <TrioTagline text={tagline} highlights={textHighlights}
              className="mt-4 text-base font-black" style={{ color: tokens.accentText }} />
          ) : null}
          <p className="mt-5 leading-relaxed"
            style={{ color: tokens.mutedText, fontSize: desktop ? 17 : 15, maxWidth: 520 }}>
            {raw.sub}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={() => go('pieces')}
              className={`sp-tap sp-focus inline-flex items-center px-8 text-sm font-black tracking-widest ${desktop ? 'h-[52px]' : 'h-[46px]'}`}
              style={{ background: tokens.accentStrong, color: tokens.accentInk, borderRadius: 4, transform: 'rotate(-1deg)' }}>
              {raw.shop}
            </button>
            <button type="button" onClick={() => go('deck')}
              className={`sp-tap sp-focus inline-flex items-center px-6 text-sm font-black ${desktop ? 'h-[52px]' : 'h-[46px]'}`}
              style={{ border: `2px dashed ${tokens.hairlineStrong}`, color: INK, borderRadius: 4 }}>
              {raw.deck}
            </button>
          </div>
        </div>
        <div className="ns-pop relative">
          <div className="relative overflow-hidden"
            style={{
              aspectRatio: desktop ? '4 / 4.4' : '4 / 3.5',
              border: `3px solid ${INK}`, borderRadius: 6,
              transform: 'rotate(1.5deg)',
              boxShadow: `12px 12px 0 ${tokens.hairline}`,
            }}>
            <SmartStoreImage src={HERO_IMG} alt={storeName} className="h-full w-full object-cover" />
            <span data-decorative-over-image aria-hidden="true" className="absolute start-1/2 top-2 h-6 w-28 -translate-x-1/2 -rotate-3"
              style={{ background: 'rgba(255,235,170,0.85)' }} />
            {hotspots.map((h, i) => (
              <button key={h.product.id} type="button"
                data-noise-hotspot={i + 1}
                aria-label={`${raw.hotspots}: ${h.product.name}`}
                onClick={() => commerce.openQuickAdd(h.product)}
                className="sp-tap sp-focus absolute z-[4] grid place-items-center rounded-full"
                style={{
                  left: `${h.x}%`, top: `${h.y}%`, transform: 'translate(-50%,-50%)',
                  background: tokens.accentStrong, color: tokens.accentInk,
                  border: `2px solid ${CARD}`,
                }}>
                <MapPin size={18} />
              </button>
            ))}
          </div>
          <p className="mt-5 text-center text-sm font-black" style={{ color: tokens.mutedText }}>
            {raw.hotspots} — {raw.hotspotsSub}
          </p>
        </div>
      </div>
    </section>
  );

  if (firstFoldOnly) {
    return (
      <div dir={dir} lang={lang} data-special-template="noise-street"
        className="sp-root relative overflow-hidden" style={trioRootStyle(BG, INK, tokens)}>
        <style>{CSS}</style>{hero}
      </div>
    );
  }

  return (
    <div ref={rootRef} dir={dir} lang={lang} data-special-template="noise-street"
      className="sp-root relative overflow-x-clip" style={trioRootStyle(BG, INK, tokens)}>
      <style>{CSS}</style>
      {hero}

      <section data-trio-section="deck"
        style={{ paddingInline: desktop ? 'max(56px, calc((100% - 1380px) / 2 + 56px))' : 20, paddingBlock: desktop ? 64 : 44 }}>
        <h2 className="font-black" style={{ fontSize: desktop ? 42 : 28 }}>{raw.deck}</h2>
        <p className="mt-2 text-sm font-bold" style={{ color: tokens.mutedText }}>{raw.deckSub}</p>
        <div className="relative mx-auto mt-8" style={{ maxWidth: desktop ? 520 : '100%' }}>
          {deck.map((p, i) => {
            const offset = (i - deckIdx + deck.length) % Math.max(deck.length, 1);
            return (
              <article key={p.id} data-noise-deck-card={i + 1}
                aria-hidden={offset !== 0}
                className="ns-deck"
                style={{
                  position: offset === 0 ? 'relative' : 'absolute',
                  inset: offset === 0 ? undefined : 0,
                  zIndex: deck.length - offset,
                  transform: `rotate(${(offset - 1) * 3}deg) translateY(${offset * 10}px) scale(${1 - offset * 0.04})`,
                  opacity: offset === 0 ? 1 : 0.55,
                  pointerEvents: offset === 0 ? 'auto' : 'none',
                  background: CARD, border: `3px solid ${INK}`, borderRadius: 8,
                  padding: 14, boxShadow: `10px 10px 0 ${tokens.hairline}`,
                }}>
                <div className="relative overflow-hidden" style={{ aspectRatio: '4 / 4.2', borderRadius: 4 }}>
                  <SmartStoreImage src={p.imageUrl} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
                  <span data-decorative-over-image aria-hidden="true" className="absolute start-3 top-3 -rotate-3 px-3 py-1 text-[11px] font-black tracking-widest"
                    style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                    {raw.look} {String(i + 1).padStart(2, '0')} / 03
                  </span>
                </div>
                <p className="mt-4 line-clamp-1 text-lg font-black">{p.name}</p>
                <div className="mt-2 flex items-center justify-between gap-3">
                  {commerce.price(p)}
                  <button type="button" onClick={() => commerce.openQuickAdd(p)}
                    className="sp-tap sp-focus px-5 py-2.5 text-sm font-black"
                    style={{ background: tokens.accentStrong, color: tokens.accentInk, borderRadius: 4 }}>
                    {getProductCardCtaLabel(p, lang)}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <div className="mt-8 flex items-center justify-center gap-3">
          <button type="button" aria-label={raw.prev}
            onClick={() => setDeckIdx((v) => (v - 1 + deck.length) % Math.max(deck.length, 1))}
            className="sp-tap sp-focus grid place-items-center rounded-full"
            style={{ border: `2px solid ${INK}`, color: INK }}>
            <ArrowRight size={18} />
          </button>
          <p data-noise-deck-pos className="min-w-16 text-center text-sm font-black tabular-nums">
            {deckCurrent ? `${(deckIdx % deck.length) + 1} / ${deck.length}` : '0 / 0'}
          </p>
          <button type="button" aria-label={raw.next}
            onClick={() => setDeckIdx((v) => (v + 1) % Math.max(deck.length, 1))}
            className="sp-tap sp-focus grid place-items-center rounded-full"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
            <ArrowLeft size={18} />
          </button>
        </div>
      </section>

      <TrioGrid lang={lang} variant="noise" desktop={desktop} ink={INK} cardBg={CARD} tokens={tokens}
        t={t} categories={categories} filter={filter} onFilter={setFilter}
        shown={shown} commerce={commerce} sectionId="pieces" />

      <section data-trio-section="community"
        style={{ paddingInline: desktop ? 'max(56px, calc((100% - 1380px) / 2 + 56px))' : 20, paddingBlock: desktop ? 64 : 44 }}>
        <h2 className="font-black" style={{ fontSize: desktop ? 42 : 28 }}>{raw.community}</h2>
        <p className="mt-2 text-sm font-bold" style={{ color: tokens.mutedText }}>{raw.communitySub}</p>
        <div className="mt-7 grid" style={{
          gridTemplateColumns: desktop ? 'repeat(6, minmax(0,1fr))' : 'repeat(3, minmax(0,1fr))',
          gap: 12,
        }}>
          {community.map((p, i) => (
            <button key={p.id} type="button" onClick={() => commerce.openQuickAdd(p)}
              aria-label={`${raw.streetLook} ${i + 1}: ${p.name}`}
              className="sp-focus relative overflow-hidden text-start"
              style={{
                aspectRatio: '3 / 4', border: `2px solid ${INK}`, borderRadius: 6,
                transform: `rotate(${i % 2 === 0 ? -1.5 : 1.5}deg)`, padding: 0,
              }}>
              <SmartStoreImage src={p.imageUrl} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
              <span data-decorative-over-image aria-hidden="true" className="absolute inset-x-0 bottom-0 px-2 py-1.5 text-[11px] font-black"
                style={{ background: 'rgba(26,18,20,0.82)', color: '#FFFDF8' }}>
                {raw.streetLook} {String(i + 1).padStart(2, '0')}
              </span>
            </button>
          ))}
        </div>
      </section>

      <TrioFooter storeName={storeName} footer={t.footer} tokens={tokens} desktop={desktop} />
      <TrioDock desktop={desktop} label={t.checkout} browseLabel={t.browse} cartCount={commerce.cartCount}
        tokens={tokens} radius={4} onCart={commerce.openCart} onBrowse={() => go('pieces')} />
      {commerce.sheets}
    </div>
  );
};
