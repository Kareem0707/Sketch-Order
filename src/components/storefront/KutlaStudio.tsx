// KutlaStudio — KUTLA MONOLITH (كتلة خام), Special tier.
// Radical redesign 2026-12-18 (Kareem approved):
// architectural brutalism x sculptural couture. Basalt slab +
// warm sand, zero radius, 1px stone hairlines, micro-grain.
// Desktop: dark slab giant wordmark + artifact index beside a
// full-length model and macro fabric rail. Mobile: model
// full-bleed upper fold + sandstone thumb sheet. Signature:
// Drape Scrubber (fabric caliper) + silhouette + fit finder.
// Locked layout; brand/copy/images/accent/font/text editable.
import { getProductCardCtaLabel } from '../../lib/storefront/productCta';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Ruler, Scale } from 'lucide-react';
import { useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { deriveSpecialAccentTokens } from '../../utils/special-color-tokens';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import { usePrefersReducedMotion } from '../special/primitives/hooks';
import { useSpecialCommerce, type SpecialCommerceProps } from '../special/SpecialCommerce';
import { AutoFitText } from './AutoFitText';
import { variantPolicyFor } from '../../utils/variantPolicy';
import {
  TrioDock, TrioFooter, TrioGrid, TrioHeader, TrioTagline,
  trioRootStyle, trioScrollTo, type TrioCopy,
} from '../special/StreetwearTrioShared';

import { SmartStoreImage } from './SmartStoreImage';
export type KutlaStudioProps = SpecialCommerceProps;

// Photography verified 2026-12-18 (HEAD 200 + viewed): white
// handsome male models, slicked hair, no women, no brand logos,
// IDs unique across the catalog.
const HERO_IMG = 'https://images.pexels.com/photos/16168408/pexels-photo-16168408.jpeg?auto=compress&cs=tinysrgb&w=1600';
const MOBILE_IMG = 'https://images.pexels.com/photos/16168407/pexels-photo-16168407.jpeg?auto=compress&cs=tinysrgb&w=1600';
const MACRO_IMG = 'https://images.pexels.com/photos/7641150/pexels-photo-7641150.jpeg?auto=compress&cs=tinysrgb&w=800';
const DRAPE_IMGS = [
  'https://images.pexels.com/photos/11135786/pexels-photo-11135786.jpeg?auto=compress&cs=tinysrgb&w=1200',
  'https://images.pexels.com/photos/11135788/pexels-photo-11135788.jpeg?auto=compress&cs=tinysrgb&w=1200',
  'https://images.pexels.com/photos/11135793/pexels-photo-11135793.jpeg?auto=compress&cs=tinysrgb&w=1200',
];
const BG = '#EAE5DC';
const CARD = '#F7F4EF';
const INK = '#121110';
const BASALT = '#1C1B19';
const SAND = '#EAE5DC';
const HAIR = '#D1CAC0';
const DISPLAY = "var(--store-font-family, 'Changa', 'Cairo', sans-serif)";

const COPY: Record<StoreLanguage, TrioCopy & Record<string, string>> = {
  ar: {
    kicker: 'كتلة خام — استوديو الثقل', headlineA: 'كُتْلَة', headlineB: 'خَام',
    sub: 'هوديز بوكسي وبناطيل وايد ليج بخامات تقيلة وقصّات معمارية. القطعة هنا كتلة منحوتة، مش لبس عابر.',
    shop: 'اقتني القطعة', silhouette: 'اختار القصّة',
    silWide: 'واسع أوفرسايز', silStraight: 'مستقيم حاد', silRelaxed: 'مريح يومي',
    silWideD: 'كتف ساقط وحجم واضح — القطع الأوسع في المجموعة بتتقدم الصف.',
    silStraightD: 'خط مستقيم حاد من الكتف للذيل — أنضف قصّة للبس اليومي.',
    silRelaxedD: 'راحة من غير حجم زايد — قصّة بتتحرك معاك طول اليوم.',
    fit: 'مكتشف المقاس', fitSub: 'طولك ووزنك بس، واحنا نقولك المقاس الأقرب لقصّاتنا الواسعة.',
    height: 'الطول (سم)', weight: 'الوزن (كجم)', yourSize: 'مقاسك المقترح',
    fitNote: 'القصّات أوفرسايز أصلاً؛ لو بين مقاسين اختار الأصغر للوك أنضف.',
    pieces: 'الأرشيف', all: 'الكل',
    footer: 'حجر. قماش تقيل. قصّة تعيش.',
    quickAdd: 'إضافة سريعة', chooseVariant: 'اختار المقاس', addToCart: 'ضيف للسلة',
    added: 'اتضافت للسلة ✓', cart: 'السلة', empty: 'السلة فاضية — اختار قطعتك.',
    subtotal: 'المجموع', shipping: 'الشحن', total: 'الإجمالي عند الاستلام',
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', browse: 'تصفح المنتجات', name: 'الاسم بالكامل',
    phone: 'رقم الموبايل', gov: 'المحافظة', address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…', done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    freeShip: 'مجاني', variant: 'المقاس',
    artifact: 'قطعة 001 — ميلتون تقيل', artifactSub: 'خياطة كثيفة · كتف ساقط · ذيل مستقيم',
    drape: 'مقياس الثقل', drapeSub: 'اسحب بين أوزان القماش وشوف وقفة القطعة وانهيارها على الجسم.',
    drapeLight: 'خفيف يتنفس', drapeMid: 'تقيل متوازن', drapeHeavy: 'كتلة كاملة',
    specs: 'المواصفات', macro: 'نسيج خام عن قرب',
  },
  en: {
    kicker: 'RAW MONOLITH — HEAVYWEIGHT STUDIO', headlineA: 'KUTLA', headlineB: 'RAW',
    sub: 'Boxy hoodies and wide-leg trousers in heavyweight fabric and architectural cuts. Each piece is a carved block, not passing clothing.',
    shop: 'ACQUIRE THE PIECE', silhouette: 'CHOOSE THE CUT',
    silWide: 'Wide oversized', silStraight: 'Sharp straight', silRelaxed: 'Relaxed daily',
    silWideD: 'Dropped shoulder and clear volume — the widest pieces lead the rail.',
    silStraightD: 'A sharp straight line from shoulder to hem — the cleanest daily cut.',
    silRelaxedD: 'Comfort without extra volume — a cut that moves with your day.',
    fit: 'FIT FINDER', fitSub: 'Just your height and weight; we suggest the closest size in our wide cuts.',
    height: 'Height (cm)', weight: 'Weight (kg)', yourSize: 'Your suggested size',
    fitNote: 'Cuts run oversized; between sizes, take the smaller for a cleaner look.',
    pieces: 'THE ARCHIVE', all: 'ALL',
    footer: 'Stone. Heavy fabric. A cut that lasts.',
    quickAdd: 'QUICK ADD', chooseVariant: 'Choose size', addToCart: 'ADD TO CART',
    added: 'Added to cart ✓', cart: 'CART', empty: 'Your cart is empty — choose your piece.',
    subtotal: 'Subtotal', shipping: 'Shipping', total: 'Total on delivery',
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', browse: 'Browse products', name: 'Full name',
    phone: 'Mobile number', gov: 'Governorate', address: 'Full address',
    sending: 'Sending…', done: 'Order received ✓ We will call to confirm.',
    freeShip: 'Free', variant: 'Size',
    artifact: 'ART. 001 — HEAVY MILTON', artifactSub: 'Dense stitch · dropped shoulder · straight hem',
    drape: 'THE DRAPE SCRUBBER', drapeSub: 'Scrub between fabric weights and watch the stance and hem collapse change.',
    drapeLight: 'Light, breathes', drapeMid: 'Heavy, balanced', drapeHeavy: 'Full monolith',
    specs: 'SPECIFICATIONS', macro: 'RAW WEAVE, UP CLOSE',
  },
};

const CSS = `
@keyframes kt-slab{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}
.kt-slab{animation:kt-slab .9s cubic-bezier(.22,1,.36,1) both}
.kt-grain{background-image:radial-gradient(rgba(18,17,16,.14) 1px,transparent 1px);background-size:5px 5px}
.kt-grain-light{background-image:radial-gradient(rgba(234,229,220,.12) 1px,transparent 1px);background-size:5px 5px}
.trio-card img{transition:transform .7s cubic-bezier(.22,1,.36,1)}
@media(hover:hover){.trio-card:hover img{transform:scale(1.04)}}
.kt-drape-img{transition:opacity .55s ease,transform .8s cubic-bezier(.22,1,.36,1)}
@media(prefers-reduced-motion:reduce){.kt-slab{animation:none}.trio-card img,.kt-drape-img{transition:none}}
`;

const SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
function recommend(heightCm: number, weightKg: number): string {
  let idx = weightKg < 62 ? 0 : weightKg < 72 ? 1 : weightKg < 82 ? 2 : weightKg < 93 ? 3 : 4;
  if (heightCm >= 188 && idx < 4) idx += 1;
  if (heightCm > 0 && heightCm <= 162 && idx > 0) idx -= 1;
  return SIZES[idx];
}
const GSM = [320, 480, 620] as const;

export const KutlaStudio: React.FC<KutlaStudioProps> = (props) => {
  const { products, accent, layout, storeName, tagline, textHighlights,
    initialLang, onLangChange, firstFoldOnly = false, isCover = false } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#444734', { bg: BG, card: CARD });
  // FIX4+5 dark contrast: hero sits on BASALT — accentText derived
  // for the light BG measured 1.8:1 there. Dark-surface twin for
  // the headline span on both hero trees.
  const darkTokens = deriveSpecialAccentTokens(accent || '#444734', { bg: BASALT, card: BASALT });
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
  const [sil, setSil] = useState<'wide' | 'straight' | 'relaxed'>('wide');
  const [height, setHeight] = useState(175);
  const [weight, setWeight] = useState(75);
  const [gsmIdx, setGsmIdx] = useState(1);
  const [specsOpen, setSpecsOpen] = useState(false);
  const commerce = useSpecialCommerce(props, lang, t, tokens, INK);
  const size = recommend(height, weight);

  const visible = useMemo(() => products.filter((p) => p.visible !== false), [products]);
  // Tabs from actual resolved products; stale selection fails
  // safe to ALL (zero empty grids, Task A).
  const { tabs: categories, active: activeFilter } = useMemo(
    () => deriveActiveCategories(visible, { allLabel: 'ALL', selected: filter }),
    [visible, filter],
  );
  const shown = useMemo(() => {
    const base = filterByActiveCategory(visible, activeFilter, 'ALL');
    const lead = sil === 'wide' ? /هودي|سويت/ : sil === 'straight' ? /تيشيرت|أساسيات/ : /بناطيل|واسعة/;
    return [...base].sort((a, b) =>
      Number(lead.test(b.category)) - Number(lead.test(a.category)));
  }, [visible, activeFilter, sil]);
  const featured = visible[0];
  // Variant policy: the size row + fit finder are apparel-only
  // widgets — an adapted off-niche preview (food/perfume/…) must
  // never show S/M/L/XL or a height/weight size recommender.
  const apparelFeatured =
    featured !== undefined && variantPolicyFor(featured).kind === 'apparel';
  const flipLang = (next: StoreLanguage) => { setLang(next); onLangChange?.(next); };
  const go = (id: string) => trioScrollTo(rootRef, id, reduced, isCover);
  const silDesc = sil === 'wide' ? raw.silWideD : sil === 'straight' ? raw.silStraightD : raw.silRelaxedD;
  const drapeLabel = [raw.drapeLight, raw.drapeMid, raw.drapeHeavy][gsmIdx];

  const header = (
    <TrioHeader slug="kutla-studio" storeName={storeName} highlights={textHighlights}
      lang={lang} onLang={flipLang} dark ink={SAND} tokens={tokens}
      cartCount={commerce.cartCount} cartLabel={t.cart} onCart={commerce.openCart}
      desktop={desktop} radius={0} />
  );

  const heroDesktop = (
    <section className="relative overflow-hidden" style={{ minHeight: '100dvh', background: BASALT }}>
      {header}
      <div className="grid" style={{ minHeight: '100dvh', gridTemplateColumns: '40% 60%' }}>
        <div className="kt-slab kt-grain-light relative flex flex-col justify-end"
          style={{ paddingInline: 56, paddingTop: 120, paddingBottom: 0, color: SAND }}>
          <p className="text-xs font-black tracking-[0.34em]" style={{ color: HAIR }}>
            {raw.kicker}
          </p>
          <AutoFitText as="h1" maxLines={2} maxPx={96} minPx={44} hardFloor
            className="mt-4 font-black leading-[1.02]"
            style={{ fontFamily: DISPLAY, letterSpacing: '-0.02em' }}>
            {raw.headlineA}<br />
            <span style={{ color: darkTokens.accentText }}>{raw.headlineB}</span>
          </AutoFitText>
          {tagline ? (
            <TrioTagline text={tagline} highlights={textHighlights}
              className="mt-4 text-base font-black" style={{ color: HAIR }} />
          ) : null}
          <p className="mt-5 leading-loose" style={{ color: HAIR, fontSize: 17, maxWidth: 480 }}>
            {raw.sub}
          </p>
          <div className="mt-8" style={{ borderTop: `1px solid ${HAIR}` }}>
            <p className="pt-4 text-sm font-black tracking-[0.18em]">{raw.artifact}</p>
            <p className="mt-1 text-[13px] font-bold" style={{ color: HAIR }}>{raw.artifactSub}</p>
            {featured ? (
              <div className="mt-3 flex items-center justify-between gap-3 pb-4">
                <p className="min-w-0 truncate text-base font-black">{featured.name}</p>
                {/* Dark BASALT hero: price colours must come from
                    darkTokens (>= 4.5:1 there), not the light-BG
                    tokens that measured 1.80:1 / 3.05:1. */}
                {commerce.price(featured, darkTokens)}
              </div>
            ) : null}
          </div>
          <button type="button" onClick={() => go('pieces')}
            className="sp-tap sp-focus -mx-14 mt-2 flex h-[54px] items-center justify-center text-sm font-black tracking-[0.22em]"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
            {raw.shop}
          </button>
        </div>
        <div className="relative grid" style={{ gridTemplateColumns: '70% 30%' }}>
          <div className="relative overflow-hidden">
            <SmartStoreImage src={HERO_IMG} alt={storeName}
              className="absolute inset-0 h-full w-full object-cover" />
          </div>
          <div className="relative overflow-hidden" style={{ borderInlineStart: `1px solid ${HAIR}` }}>
            <SmartStoreImage src={MACRO_IMG} alt={raw.macro}
              className="absolute inset-0 h-full w-full object-cover" />
            <p data-decorative-over-image aria-hidden="true" className="absolute inset-x-0 bottom-0 p-4 text-[11px] font-black tracking-[0.24em]"
              style={{ background: 'rgba(28,27,25,0.72)', color: SAND }}>
              {raw.macro}
            </p>
          </div>
        </div>
      </div>
    </section>
  );

  const heroMobile = (
    <section className="relative overflow-hidden" style={{ background: BASALT }}>
      <div className="relative" style={{ height: '62svh', minHeight: 440 }}>
        <SmartStoreImage src={MOBILE_IMG} alt={storeName}
          className="absolute inset-0 h-full w-full object-cover" />
        <div data-decorative-over-image aria-hidden="true" className="absolute inset-0"
          style={{ background: 'linear-gradient(180deg, rgba(28,27,25,0.42), transparent 34%, transparent 62%, rgba(28,27,25,0.55))' }} />
        {header}
        <div className="kt-slab absolute inset-x-0 bottom-0" style={{ paddingInline: 20, paddingBottom: 18, color: SAND }}>
          <p className="text-xs font-black tracking-[0.3em]" style={{ color: HAIR }}>{raw.kicker}</p>
          <AutoFitText as="h1" maxLines={2} maxPx={48} minPx={30} hardFloor
            className="mt-2 font-black leading-[1.08]"
            style={{ fontFamily: DISPLAY }}>
            {raw.headlineA} <span style={{ color: darkTokens.accentText }}>{raw.headlineB}</span>
          </AutoFitText>
        </div>
      </div>
      <div className="kt-grain relative" style={{ background: BG, color: INK, paddingInline: 20, paddingTop: 18, paddingBottom: 22 }}>
        {tagline ? (
          <TrioTagline text={tagline} highlights={textHighlights}
            className="text-sm font-black" style={{ color: tokens.accentText }} />
        ) : null}
        <p className="mt-2 line-clamp-2 text-[15px] font-bold leading-loose" style={{ color: tokens.mutedText }}>
          {raw.sub}
        </p>
        {featured ? (
          <div className="mt-4" style={{ borderTop: `1px solid ${HAIR}` }}>
            <div className="flex items-center justify-between gap-3 pt-4">
              <p className="min-w-0 truncate text-base font-black">{featured.name}</p>
              {commerce.price(featured)}
            </div>
            {apparelFeatured ? (
            <div className="mt-3 grid grid-cols-5 gap-2" role="group" aria-label={t.variant}>
              {SIZES.map((s) => (
                <button key={s} type="button" onClick={() => commerce.openQuickAdd(featured)}
                  className="sp-tap sp-focus text-sm font-black"
                  style={{
                    minHeight: 48,
                    background: s === size ? BASALT : CARD,
                    color: s === size ? SAND : INK,
                    border: `1px solid ${s === size ? BASALT : HAIR}`,
                  }}>
                  {s}
                </button>
              ))}
            </div>
            ) : null}
            <button type="button" onClick={() => commerce.openQuickAdd(featured)}
              className="sp-tap sp-focus mt-3 w-full py-4 text-sm font-black tracking-[0.18em]"
              style={{ background: tokens.accentStrong, color: tokens.accentInk, minHeight: 52 }}>
              {getProductCardCtaLabel(featured, lang)}
            </button>
            <button type="button" aria-expanded={specsOpen}
              onClick={() => setSpecsOpen((v) => !v)}
              className="sp-tap sp-focus mt-2 flex w-full items-center justify-center gap-2 py-3 text-sm font-black"
              style={{ border: `1px solid ${HAIR}`, color: INK, minHeight: 48 }}>
              {raw.specs}
              <ChevronDown size={16} style={{ transform: specsOpen ? 'rotate(180deg)' : undefined }} />
            </button>
            {specsOpen ? (
              <div className="py-4 text-sm font-bold leading-loose" style={{ color: tokens.mutedText }}>
                <p className="font-black tracking-[0.14em]" style={{ color: INK }}>{raw.artifact}</p>
                <p>{raw.artifactSub}</p>
                <p>{raw.fitNote}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );

  const hero = desktop ? heroDesktop : heroMobile;

  if (firstFoldOnly) {
    return (
      <div dir={dir} lang={lang} data-special-template="kutla-studio"
        className="sp-root relative overflow-hidden" style={trioRootStyle(BG, INK, tokens)}>
        <style>{CSS}</style>{hero}
      </div>
    );
  }

  const slider = (
    label: string, value: number, min: number, max: number,
    set: (n: number) => void, unit: string,
  ) => (
    <label className="block">
      <span className="flex items-center justify-between text-sm font-black">
        {label}
        <span className="tabular-nums" style={{ color: tokens.accentText }}>
          {value} {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} value={value} aria-label={label}
        onChange={(e) => set(Number(e.target.value))}
        className="mt-3 w-full" style={{ accentColor: tokens.accentStrong, minHeight: 44 }} />
    </label>
  );

  return (
    <div ref={rootRef} dir={dir} lang={lang} data-special-template="kutla-studio"
      className="sp-root relative overflow-x-clip" style={trioRootStyle(BG, INK, tokens)}>
      <style>{CSS}</style>
      {hero}

      <section data-trio-section="drape" className="kt-grain"
        style={{ paddingInline: desktop ? 'max(56px, calc((100% - 1380px) / 2 + 56px))' : 20, paddingBlock: desktop ? 72 : 48 }}>
        <div className="grid items-center" style={{
          gridTemplateColumns: desktop ? '0.9fr 1.1fr' : '1fr', gap: desktop ? 56 : 28,
        }}>
          <div>
            <h2 className="font-black leading-tight"
              style={{ fontFamily: DISPLAY, fontSize: desktop ? 54 : 34 }}>
              {raw.drape}
            </h2>
            <p className="mt-3 text-[15px] font-bold leading-loose" style={{ color: tokens.mutedText }}>
              {raw.drapeSub}
            </p>
            <p className="mt-8 font-black leading-none tabular-nums"
              style={{ fontFamily: DISPLAY, fontSize: desktop ? 96 : 64, color: tokens.accentText }}>
              {GSM[gsmIdx]}
              <span className="ms-2 align-middle text-lg tracking-[0.2em]">GSM</span>
            </p>
            <p data-kutla-drape-label className="mt-2 text-sm font-black tracking-[0.14em]">
              {drapeLabel}
            </p>
            <input type="range" min={0} max={2} step={1} value={gsmIdx}
              aria-label={raw.drape}
              onChange={(e) => setGsmIdx(Number(e.target.value))}
              className="mt-6 w-full" style={{ accentColor: tokens.accentStrong, minHeight: 48 }} />
            <div className="flex justify-between text-[12px] font-black tabular-nums"
              style={{ color: tokens.mutedText }}>
              {GSM.map((g) => <span key={g}>{g}</span>)}
            </div>
          </div>
          <div className="relative overflow-hidden"
            style={{ aspectRatio: desktop ? '4 / 4.4' : '4 / 4.6', border: `1px solid ${HAIR}`, background: BASALT }}>
            {DRAPE_IMGS.map((src, i) => (
              <SmartStoreImage key={src} src={src} alt={drapeLabel} loading="lazy" data-image-stack="" 
                className="kt-drape-img absolute inset-0 h-full w-full object-cover"
                style={{
                  opacity: 1, zIndex: i === gsmIdx ? 2 : 1,
                  transform: reduced ? undefined : `scale(${i === gsmIdx ? 1 : 1.06})`,
                }} />
            ))}
            <p className="absolute bottom-0 start-0 px-4 py-3 text-[11px] font-black tracking-[0.24em] tabular-nums"
              style={{ background: BASALT, color: SAND }}>
              {GSM[gsmIdx]} GSM — {drapeLabel}
            </p>
          </div>
        </div>
      </section>

      <section data-trio-section="silhouette"
        style={{ paddingInline: desktop ? 'max(56px, calc((100% - 1380px) / 2 + 56px))' : 20, paddingBlock: desktop ? 64 : 44, borderTop: `1px solid ${HAIR}` }}>
        <h2 className="font-black" style={{ fontFamily: DISPLAY, fontSize: desktop ? 42 : 28 }}>
          {raw.silhouette}
        </h2>
        <div className="mt-6 grid" style={{
          gridTemplateColumns: desktop ? 'repeat(3, minmax(0,1fr))' : '1fr', gap: 0,
          border: `1px solid ${HAIR}`,
        }} role="radiogroup" aria-label={raw.silhouette}>
          {([['wide', raw.silWide], ['straight', raw.silStraight], ['relaxed', raw.silRelaxed]] as const)
            .map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={sil === v}
                onClick={() => setSil(v)}
                className="sp-tap sp-focus px-6 py-5 text-sm font-black"
                style={{
                  minHeight: 52,
                  background: sil === v ? BASALT : CARD,
                  color: sil === v ? SAND : INK,
                  borderInlineEnd: desktop ? `1px solid ${HAIR}` : undefined,
                  borderBottom: desktop ? undefined : `1px solid ${HAIR}`,
                }}>
                {label}
              </button>
            ))}
        </div>
        <p data-kutla-sil-desc className="mt-4 text-[15px] font-bold leading-loose"
          style={{ color: tokens.mutedText }}>
          {silDesc}
        </p>
      </section>

      {apparelFeatured ? (
      <section data-trio-section="fit"
        style={{ paddingInline: desktop ? 'max(56px, calc((100% - 1380px) / 2 + 56px))' : 20, paddingBlock: desktop ? 64 : 44 }}>
        <div className="grid items-center" style={{
          gridTemplateColumns: desktop ? '1.2fr 0.8fr' : '1fr', gap: desktop ? 48 : 24,
          background: CARD, border: `1px solid ${HAIR}`, padding: desktop ? 40 : 24,
        }}>
          <div>
            <h2 className="flex items-center gap-3 font-black"
              style={{ fontFamily: DISPLAY, fontSize: desktop ? 38 : 28 }}>
              <Scale size={28} style={{ color: tokens.accentText }} /> {raw.fit}
            </h2>
            <p className="mt-2 text-sm font-bold leading-loose" style={{ color: tokens.mutedText }}>
              {raw.fitSub}
            </p>
            <div className="mt-6 space-y-5">
              {slider(raw.height, height, 150, 200, setHeight, 'cm')}
              {slider(raw.weight, weight, 45, 120, setWeight, 'kg')}
            </div>
            <p className="mt-4 flex items-center gap-2 text-xs font-bold leading-loose"
              style={{ color: tokens.mutedText }}>
              <Ruler size={14} /> {raw.fitNote}
            </p>
          </div>
          <div className="text-center" style={{ background: BASALT, color: SAND, paddingBlock: 32 }}>
            <p className="text-xs font-black tracking-[0.3em]" style={{ color: HAIR }}>
              {raw.yourSize}
            </p>
            <p data-kutla-size className="mt-2 font-black leading-none"
              style={{ fontFamily: DISPLAY, fontSize: desktop ? 120 : 88, color: SAND }}>
              {size}
            </p>
            <p className="mt-2 text-sm font-black tabular-nums">
              {height} cm — {weight} kg
            </p>
          </div>
        </div>
      </section>
      ) : null}

      <TrioGrid lang={lang} variant="kutla" desktop={desktop} ink={INK} cardBg={CARD} tokens={tokens}
        t={t} categories={categories} filter={filter} onFilter={setFilter}
        shown={shown} commerce={commerce} sectionId="pieces"
        badgeFor={(p) => (variantPolicyFor(p).kind === 'apparel' ? `${t.variant}: ${size}` : null)} />
      <TrioFooter storeName={storeName} footer={t.footer} tokens={tokens} desktop={desktop} />
      <TrioDock desktop={desktop} label={t.checkout} browseLabel={t.browse} cartCount={commerce.cartCount}
        tokens={tokens} radius={0} onCart={commerce.openCart} onBrowse={() => go('pieces')} />
      {commerce.sheets}
    </div>
  );
};
