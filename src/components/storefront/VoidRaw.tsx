// VoidRaw — VOID (youth men's streetwear), Special tier. Locked
// art direction: brutalist acid-volt fabric lab on near-black,
// sharp slabs, mono specimen labels. Signature feature: fabric
// lab (milton weight selector) + outfit builder (top / bottom /
// layer picked from the real catalog, added together). Desktop is
// a wide lab bench; mobile is a thumb-zone stack with snap rows.
// Cart/COD = shared special sheets. Prop-driven layout only.
import { getProductCardCtaLabel } from '../../lib/storefront/productCta';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlaskConical, Layers, Plus } from 'lucide-react';
import type { CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import { useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { deriveSpecialAccentTokens } from '../../utils/special-color-tokens';
import { usePrefersReducedMotion } from '../special/primitives/hooks';
import { useSpecialCommerce, type SpecialCommerceProps } from '../special/SpecialCommerce';
import { AutoFitText } from './AutoFitText';
import {
  TrioDock, TrioFooter, TrioGrid, TrioHeader, TrioTagline,
  trioRootStyle, trioScrollTo, type TrioCopy,
} from '../special/StreetwearTrioShared';

import { SmartStoreImage } from './SmartStoreImage';
export type VoidRawProps = SpecialCommerceProps;

// Hero: verified 2026-12-18 (HEAD 200 + viewed, man, no brands).
const HERO_IMG = 'https://images.pexels.com/photos/1928078/pexels-photo-1928078.jpeg?auto=compress&cs=tinysrgb&w=1600';
const BG = '#0A0A0A';
const CARD = '#141414';
const INK = '#F2F2ED';

const COPY: Record<StoreLanguage, TrioCopy & Record<string, string>> = {
  ar: {
    kicker: 'مختبر قماش الشارع', headlineA: 'الفراغ', headlineB: 'يتلبس',
    sub: 'هوديز ميلتون ثقيلة وتيشيرتات أوفرسايز وكارجو باجي بقصّات خام من غير زخرفة. اختار وزن القماش، ابنِ الأوتفيت، وادفع عند الاستلام.',
    shop: 'ادخل المختبر', lab: 'مختبر القماش', labSub: 'وزن الميلتون بيغيّر إحساس القطعة وثبات القصّة.',
    gsm320: '320 جرام — خفيف يومي', gsm400: '400 جرام — التوازن الصح', gsm480: '480 جرام — ثقيل فاخر',
    gsm320d: 'ميلتون 320: تنفس أعلى وحركة أخف، مناسب للبس اليومي الطويل.',
    gsm400d: 'ميلتون 400: جسم واضح وكابيشون ثابت، الاختيار الأساسي لتشكيلة الدروب المحدودة.',
    gsm480d: 'ميلتون 480: أثقل إحساس وأوضح سقوط أوفرسايز، قطعة الشتاء الأولى.',
    builder: 'ابنِ الأوتفيت', builderSub: 'قطعة فوق، قطعة تحت، وطبقة أخيرة. الإجمالي بيتحسب قدامك.',
    top: 'القطعة العلوية', bottom: 'البنطلون', layer: 'الطبقة', addOutfit: 'ضيف الأوتفيت كله',
    total: 'إجمالي الأوتفيت', specimen: 'عيّنة رقم 01', pieces: 'كل القطع', all: 'الكل',
    footer: 'أسود خام. فولت حاد. قصّة ما بتعتذرش.',
    quickAdd: 'إضافة سريعة', chooseVariant: 'اختار المقاس', addToCart: 'ضيف للسلة',
    added: 'اتضافت للسلة ✓', cart: 'السلة', empty: 'السلة فاضية — ابنِ أوتفيتك الأول.',
    subtotal: 'المجموع', shipping: 'الشحن', total2: 'الإجمالي عند الاستلام',
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', browse: 'تصفح المنتجات', name: 'الاسم بالكامل',
    phone: 'رقم الموبايل', gov: 'المحافظة', address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…', done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    freeShip: 'مجاني', variant: 'المقاس',
  },
  en: {
    kicker: 'STREET FABRIC LAB', headlineA: 'WEAR', headlineB: 'THE VOID',
    sub: 'Heavy milton hoodies, oversized tees and baggy cargo in raw cuts with zero decoration. Pick a fabric weight, build the outfit, pay on delivery.',
    shop: 'ENTER THE LAB', lab: 'FABRIC LAB', labSub: 'Milton weight changes the hand-feel and how the cut holds.',
    gsm320: '320 GSM — light daily', gsm400: '400 GSM — the balance', gsm480: '480 GSM — heavy luxury',
    gsm320d: 'Milton 320: more breathable, lighter movement for long days.',
    gsm400d: 'Milton 400: clear body and a hood that holds, the drop standard.',
    gsm480d: 'Milton 480: the heaviest feel and the sharpest oversized fall.',
    builder: 'OUTFIT BUILDER', builderSub: 'One top, one bottom, one layer. The total updates live.',
    top: 'TOP', bottom: 'BOTTOM', layer: 'LAYER', addOutfit: 'ADD FULL OUTFIT',
    total: 'OUTFIT TOTAL', specimen: 'SPECIMEN 01', pieces: 'ALL PIECES', all: 'ALL',
    footer: 'Raw black. Acid volt. A cut that never apologizes.',
    quickAdd: 'QUICK ADD', chooseVariant: 'Choose size', addToCart: 'ADD TO CART',
    added: 'Added to cart ✓', cart: 'CART', empty: 'Your cart is empty — build your outfit first.',
    subtotal: 'Subtotal', shipping: 'Shipping', total2: 'Total on delivery',
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', browse: 'Browse products', name: 'Full name',
    phone: 'Mobile number', gov: 'Governorate', address: 'Full address',
    sending: 'Sending…', done: 'Order received ✓ We will call to confirm.',
    freeShip: 'Free', variant: 'Size',
  },
};

const CSS = `
@keyframes vd-rise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
.vd-rise{animation:vd-rise .7s cubic-bezier(.22,1,.36,1) both}
.vd-card img{transition:transform .5s cubic-bezier(.22,1,.36,1)}
@media(hover:hover){.vd-card:hover img{transform:scale(1.05)}}
@media(prefers-reduced-motion:reduce){.vd-rise{animation:none}.vd-card img{transition:none}}
`;

export const VoidRaw: React.FC<VoidRawProps> = (props) => {
  const { products, accent, layout, storeName, tagline, textHighlights,
    initialLang, onLangChange, firstFoldOnly = false, isCover = false } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#BFFF00', { bg: BG, card: CARD });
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
  const t: TrioCopy = { ...raw, total: raw.total2 };
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const rootRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState('ALL');
  const [gsm, setGsm] = useState<'320' | '400' | '480'>('400');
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
  // Outfit slots: native category groups when present; adapted
  // catalogs fall back to the first actual categories so no slot
  // renders empty (Task A).
  const byCategory = (category: string | undefined) =>
    category ? visible.filter((p) => p.category === category) : [];
  const actualCats = categories.filter((c) => c !== 'ALL');
  const topsRaw = visible.filter((p) => /هودي|تيشيرت/.test(p.category));
  const bottomsRaw = visible.filter((p) => /كارجو|بناطيل/.test(p.category));
  const layersRaw = visible.filter((p) => /جاكيت|طبقات/.test(p.category));
  const tops = topsRaw.length ? topsRaw : byCategory(actualCats[0]);
  const bottoms = bottomsRaw.length ? bottomsRaw : byCategory(actualCats[1] ?? actualCats[0]);
  const layers = layersRaw.length ? layersRaw : byCategory(actualCats[2] ?? actualCats[0]);
  const [topId, setTopId] = useState('');
  const [bottomId, setBottomId] = useState('');
  const [layerId, setLayerId] = useState('');
  const pick = (list: CustomProduct[], id: string) =>
    list.find((p) => p.id === id) ?? list[0];
  const outfit = [pick(tops, topId), pick(bottoms, bottomId), pick(layers, layerId)]
    .filter(Boolean) as CustomProduct[];
  const outfitTotal = outfit.reduce((s, p) => s + p.price, 0);
  const flipLang = (next: StoreLanguage) => { setLang(next); onLangChange?.(next); };
  const go = (id: string) => trioScrollTo(rootRef, id, reduced, isCover);
  const gsmDesc = gsm === '320' ? raw.gsm320d : gsm === '480' ? raw.gsm480d : raw.gsm400d;

  const hero = (
    <section className="relative overflow-hidden" style={{ minHeight: desktop ? '100dvh' : '100svh' }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0"
        style={{ background: `radial-gradient(ellipse 60% 45% at 80% 20%, ${tokens.glow} 0%, transparent 60%)`, opacity: 0.5 }} />
      <TrioHeader slug="void-raw" storeName={storeName} highlights={textHighlights}
        lang={lang} onLang={flipLang} dark ink={INK} tokens={tokens}
        cartCount={commerce.cartCount} cartLabel={t.cart} onCart={commerce.openCart}
        desktop={desktop} radius={0} />
      <div className="relative grid items-center"
        style={{
          minHeight: desktop ? '100dvh' : '100svh',
          gridTemplateColumns: desktop ? '1.05fr 0.95fr' : '1fr',
          gap: desktop ? 48 : 24,
          paddingInline: desktop ? 'max(56px, calc((100% - 1380px) / 2 + 56px))' : 20,
          paddingTop: desktop ? 120 : 84,
          paddingBottom: desktop ? 64 : 120,
        }}>
        <div className="vd-rise max-w-[560px]">
          <p className="inline-block px-3 py-1 text-xs font-black tracking-[0.3em]"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
            {raw.kicker}
          </p>
          <AutoFitText as="h1" maxLines={2} maxPx={desktop ? 88 : 48}
            minPx={desktop ? 44 : 30} hardFloor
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
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {raw.shop}
            </button>
            <button type="button" onClick={() => go('builder')}
              className={`sp-tap sp-focus flex items-center gap-2 px-6 text-sm font-black ${desktop ? 'h-[52px]' : 'h-[46px]'}`}
              style={{ border: `2px solid ${tokens.hairlineStrong}`, color: INK }}>
              <Layers size={16} /> {raw.builder}
            </button>
          </div>
          <p className="mt-8 text-[13px] font-black tracking-[0.3em]" style={{ color: tokens.mutedText }}>
            {raw.specimen} — 320 / 400 / 480 GSM
          </p>
        </div>
        <div className="vd-rise relative">
          <div className="relative overflow-hidden"
            style={{ aspectRatio: desktop ? '4 / 4.4' : '4 / 3.4', border: `2px solid ${tokens.hairlineStrong}`, boxShadow: `14px 14px 0 ${tokens.hairline}` }}>
            <SmartStoreImage src={HERO_IMG} alt={storeName} className="h-full w-full object-cover" />
            <span data-decorative-over-image aria-hidden="true" className="absolute start-3 top-3 px-3 py-1 text-[11px] font-black tracking-widest"
              style={{ background: BG, color: tokens.accentText, border: `1px solid ${tokens.hairlineStrong}` }}>
              VOID-01
            </span>
          </div>
          {featured ? (
            <div className="mt-6 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-lg font-black">{featured.name}</p>
                {commerce.price(featured)}
              </div>
              <button type="button" onClick={() => commerce.openQuickAdd(featured)}
                className="sp-tap sp-focus shrink-0 px-6 py-3 text-sm font-black"
                style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                {getProductCardCtaLabel(featured, lang)}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );

  if (firstFoldOnly) {
    return (
      <div dir={dir} lang={lang} data-special-template="void-raw"
        className="sp-root relative overflow-hidden" style={trioRootStyle(BG, INK, tokens)}>
        <style>{CSS}</style>{hero}
      </div>
    );
  }

  const slot = (
    label: string, list: CustomProduct[], value: string,
    set: (id: string) => void,
  ) => {
    const current = pick(list, value);
    return (
      <div style={{ border: `2px solid ${tokens.hairlineStrong}`, background: CARD, padding: 14 }}>
        <p className="text-[11px] font-black tracking-[0.28em]" style={{ color: tokens.accentText }}>{label}</p>
        {current ? (
          <>
            <div className="mt-3 overflow-hidden" style={{ aspectRatio: '4 / 3' }}>
              <SmartStoreImage src={current.imageUrl} alt={current.name} loading="lazy" className="h-full w-full object-cover" />
            </div>
            <p className="mt-3 line-clamp-1 text-sm font-black">{current.name}</p>
            {commerce.price(current)}
          </>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {list.slice(0, 5).map((p, i) => (
            <button key={p.id} type="button" aria-pressed={current?.id === p.id}
              aria-label={`${label} ${i + 1}: ${p.name}`}
              onClick={() => set(p.id)}
              className="sp-tap sp-focus px-3 text-xs font-black"
              style={{
                background: current?.id === p.id ? tokens.accentStrong : 'transparent',
                color: current?.id === p.id ? tokens.accentInk : INK,
                border: `1px solid ${tokens.hairlineStrong}`,
              }}>
              {String(i + 1).padStart(2, '0')}
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div ref={rootRef} dir={dir} lang={lang} data-special-template="void-raw"
      className="sp-root relative overflow-x-clip" style={trioRootStyle(BG, INK, tokens)}>
      <style>{CSS}</style>
      {hero}

      <section data-trio-section="lab"
        style={{ paddingInline: desktop ? 'max(56px, calc((100% - 1380px) / 2 + 56px))' : 20, paddingBlock: desktop ? 64 : 44 }}>
        <h2 className="flex items-center gap-3 font-black" style={{ fontSize: desktop ? 44 : 30 }}>
          <FlaskConical size={desktop ? 34 : 26} style={{ color: tokens.accentText }} />
          {raw.lab}
        </h2>
        <p className="mt-2 text-sm font-bold" style={{ color: tokens.mutedText }}>{raw.labSub}</p>
        <div className="mt-6 grid" style={{
          gridTemplateColumns: desktop ? 'repeat(3, minmax(0,1fr))' : '1fr', gap: 12,
        }} role="radiogroup" aria-label={raw.lab}>
          {([['320', raw.gsm320], ['400', raw.gsm400], ['480', raw.gsm480]] as const).map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={gsm === v}
              onClick={() => setGsm(v)}
              className="sp-tap sp-focus px-5 py-4 text-start text-sm font-black"
              style={{
                background: gsm === v ? tokens.accentStrong : CARD,
                color: gsm === v ? tokens.accentInk : INK,
                border: `2px solid ${gsm === v ? tokens.accentStrong : tokens.hairlineStrong}`,
              }}>
              {label}
            </button>
          ))}
        </div>
        <p data-void-gsm-desc className="mt-4 px-5 py-4 text-[15px] font-bold leading-relaxed"
          style={{ borderInlineStart: `6px solid ${tokens.accentStrong}`, background: tokens.surfaceTint }}>
          {gsmDesc}
        </p>
      </section>

      <section data-trio-section="builder"
        style={{ paddingInline: desktop ? 'max(56px, calc((100% - 1380px) / 2 + 56px))' : 20, paddingBlock: desktop ? 64 : 44 }}>
        <h2 className="font-black" style={{ fontSize: desktop ? 44 : 30 }}>{raw.builder}</h2>
        <p className="mt-2 text-sm font-bold" style={{ color: tokens.mutedText }}>{raw.builderSub}</p>
        <div className="mt-6 grid" style={{
          gridTemplateColumns: desktop ? 'repeat(3, minmax(0,1fr))' : '1fr', gap: 14,
        }}>
          {slot(raw.top, tops, topId, setTopId)}
          {slot(raw.bottom, bottoms, bottomId, setBottomId)}
          {slot(raw.layer, layers, layerId, setLayerId)}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 px-5 py-4"
          style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
          <p className="text-sm font-black tracking-widest">
            {raw.total}: <span className="tabular-nums">{props.formatPrice(outfitTotal)}</span>
          </p>
          <button type="button"
            onClick={() => outfit.forEach((p) => commerce.addDirect(p))}
            className="sp-tap sp-focus flex items-center gap-2 px-6 py-3 text-sm font-black"
            style={{ background: BG, color: INK }}>
            <Plus size={16} /> {raw.addOutfit}
          </button>
        </div>
      </section>

      <TrioGrid lang={lang} variant="void" desktop={desktop} ink={INK} cardBg={CARD} tokens={tokens}
        t={t} categories={categories} filter={filter} onFilter={setFilter}
        shown={shown} commerce={commerce} sectionId="pieces" />
      <TrioFooter storeName={storeName} footer={t.footer} tokens={tokens} desktop={desktop} />
      <TrioDock desktop={desktop} label={t.checkout} browseLabel={t.browse} cartCount={commerce.cartCount}
        tokens={tokens} radius={0} onCart={commerce.openCart} onBrowse={() => go('pieces')} />
      {commerce.sheets}
    </div>
  );
};
