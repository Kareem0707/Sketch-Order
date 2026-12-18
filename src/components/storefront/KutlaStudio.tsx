// KutlaStudio — KUTLA (youth men's streetwear), Special tier.
// Locked art direction: quiet-luxury sand studio, arch frames,
// calm editorial type. Signature features: silhouette selector
// (wide / straight / relaxed re-orders the rail emphasis) and a
// height + weight fit finder that recommends a size and stamps it
// on every card. Desktop is a gallery wall; mobile is a calm
// single-column studio with a sticky fit summary. Shared commerce.
import React, { useMemo, useRef, useState } from 'react';
import { Ruler, Scale } from 'lucide-react';
import { useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { deriveSpecialAccentTokens } from '../../utils/special-color-tokens';
import { usePrefersReducedMotion } from '../special/primitives/hooks';
import { useSpecialCommerce, type SpecialCommerceProps } from '../special/SpecialCommerce';
import {
  TrioDock, TrioFooter, TrioGrid, TrioHeader, TrioTagline,
  trioRootStyle, trioScrollTo, type TrioCopy,
} from '../special/StreetwearTrioShared';

export type KutlaStudioProps = SpecialCommerceProps;

// Hero: verified 2026-12-18 (HEAD 200 + viewed, man, no brands).
const HERO_IMG = 'https://images.pexels.com/photos/6311083/pexels-photo-6311083.jpeg?auto=compress&cs=tinysrgb&w=1600';
const BG = '#EFE6D8';
const CARD = '#FBF7EE';
const INK = '#2B2118';

const COPY: Record<StoreLanguage, TrioCopy & Record<string, string>> = {
  ar: {
    kicker: 'استوديو القصّة الهادية', headlineA: 'كتلة', headlineB: 'من الهدوء',
    sub: 'هوديز وسويت شيرت بألوان رملية وقصّات واسعة مدروسة، وخامات ميلتون ناعمة تليق على كل يوم. اختار السيلويت، وخلّي مقاسك يوصلك من غير تخمين.',
    shop: 'تسوق بهدوء', silhouette: 'اختار السيلويت',
    silWide: 'واسع أوفرسايز', silStraight: 'مستقيم نظيف', silRelaxed: 'مريح يومي',
    silWideD: 'كتف ساقط وحجم واضح — القطع الأوسع في المجموعة بتتقدم الصف.',
    silStraightD: 'خط مستقيم هادي من الكتف للذيل — أنضف قصّة للبس اليومي.',
    silRelaxedD: 'راحة من غير حجم زايد — قصّة بتتحرك معاك طول اليوم.',
    fit: 'مكتشف المقاس', fitSub: 'طولك ووزنك بس، واحنا نقولك المقاس الأقرب لقصّاتنا الواسعة.',
    height: 'الطول (سم)', weight: 'الوزن (كجم)', yourSize: 'مقاسك المقترح',
    fitNote: 'القصّات أوفرسايز أصلاً؛ لو بين مقاسين اختار الأصغر للوك أنضف.',
    pieces: 'المجموعة', all: 'الكل',
    footer: 'رمل هادي. قماش صادق. قصّة تعيش.',
    quickAdd: 'إضافة سريعة', chooseVariant: 'اختار المقاس', addToCart: 'ضيف للسلة',
    added: 'اتضافت للسلة ✓', cart: 'السلة', empty: 'السلة فاضية — اختار قطعتك بهدوء.',
    subtotal: 'المجموع', shipping: 'الشحن', total: 'الإجمالي عند الاستلام',
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', name: 'الاسم بالكامل',
    phone: 'رقم الموبايل', gov: 'المحافظة', address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…', done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    freeShip: 'مجاني', variant: 'المقاس',
  },
  en: {
    kicker: 'THE QUIET CUT STUDIO', headlineA: 'A BLOCK', headlineB: 'OF CALM',
    sub: 'Sand-toned hoodies and sweatshirts in considered wide cuts and soft milton that works every day. Choose a silhouette and let your size find you.',
    shop: 'SHOP QUIETLY', silhouette: 'CHOOSE YOUR SILHOUETTE',
    silWide: 'Wide oversized', silStraight: 'Clean straight', silRelaxed: 'Relaxed daily',
    silWideD: 'Dropped shoulder and clear volume — the widest pieces lead the rail.',
    silStraightD: 'A calm straight line from shoulder to hem — the cleanest daily cut.',
    silRelaxedD: 'Comfort without extra volume — a cut that moves with your day.',
    fit: 'FIT FINDER', fitSub: 'Just your height and weight; we suggest the closest size in our wide cuts.',
    height: 'Height (cm)', weight: 'Weight (kg)', yourSize: 'Your suggested size',
    fitNote: 'Cuts run oversized; between sizes, take the smaller for a cleaner look.',
    pieces: 'THE COLLECTION', all: 'ALL',
    footer: 'Quiet sand. Honest fabric. A cut that lasts.',
    quickAdd: 'QUICK ADD', chooseVariant: 'Choose size', addToCart: 'ADD TO CART',
    added: 'Added to cart ✓', cart: 'CART', empty: 'Your cart is empty — choose calmly.',
    subtotal: 'Subtotal', shipping: 'Shipping', total: 'Total on delivery',
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', name: 'Full name',
    phone: 'Mobile number', gov: 'Governorate', address: 'Full address',
    sending: 'Sending…', done: 'Order received ✓ We will call to confirm.',
    freeShip: 'Free', variant: 'Size',
  },
};

const CSS = `
@keyframes kt-rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
.kt-rise{animation:kt-rise .9s cubic-bezier(.22,1,.36,1) both}
.trio-card img{transition:transform .7s cubic-bezier(.22,1,.36,1)}
@media(hover:hover){.trio-card:hover img{transform:scale(1.04)}}
@media(prefers-reduced-motion:reduce){.kt-rise{animation:none}.trio-card img{transition:none}}
`;

const SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
function recommend(heightCm: number, weightKg: number): string {
  // Weight bands for oversized milton; tall shoppers nudge one up.
  let idx = weightKg < 62 ? 0 : weightKg < 72 ? 1 : weightKg < 82 ? 2 : weightKg < 93 ? 3 : 4;
  if (heightCm >= 188 && idx < 4) idx += 1;
  if (heightCm > 0 && heightCm <= 162 && idx > 0) idx -= 1;
  return SIZES[idx];
}

export const KutlaStudio: React.FC<KutlaStudioProps> = (props) => {
  const { products, accent, layout, storeName, tagline, textHighlights,
    initialLang, onLangChange, firstFoldOnly = false, isCover = false } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#9A6B3F', { bg: BG, card: CARD });
  const ctx = useStoreLanguage();
  const [lang, setLang] = useState<StoreLanguage>(initialLang ?? ctx.lang ?? 'ar');
  const raw = COPY[lang];
  const t: TrioCopy = raw;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const rootRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState('ALL');
  const [sil, setSil] = useState<'wide' | 'straight' | 'relaxed'>('wide');
  const [height, setHeight] = useState(175);
  const [weight, setWeight] = useState(75);
  const commerce = useSpecialCommerce(props, lang, t, tokens, INK);
  const size = recommend(height, weight);

  const visible = useMemo(() => products.filter((p) => p.visible !== false), [products]);
  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(visible.map((p) => p.category).filter(Boolean)))],
    [visible]);
  const shown = useMemo(() => {
    const base = filter === 'ALL' ? visible : visible.filter((p) => p.category === filter);
    // Silhouette emphasis: wide leads with hoodies, straight with
    // tees/basics, relaxed with pants — stable within each group.
    const lead = sil === 'wide' ? /هودي|سويت/ : sil === 'straight' ? /تيشيرت|أساسيات/ : /بناطيل|واسعة/;
    return [...base].sort((a, b) =>
      Number(lead.test(b.category)) - Number(lead.test(a.category)));
  }, [visible, filter, sil]);
  const featured = visible[0];
  const flipLang = (next: StoreLanguage) => { setLang(next); onLangChange?.(next); };
  const go = (id: string) => trioScrollTo(rootRef, id, reduced, isCover);
  const silDesc = sil === 'wide' ? raw.silWideD : sil === 'straight' ? raw.silStraightD : raw.silRelaxedD;

  const hero = (
    <section className="relative overflow-hidden" style={{ minHeight: '100dvh' }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0"
        style={{ background: `radial-gradient(ellipse 55% 45% at 75% 25%, ${tokens.glow} 0%, transparent 62%)`, opacity: 0.55 }} />
      <TrioHeader slug="kutla-studio" storeName={storeName} highlights={textHighlights}
        lang={lang} onLang={flipLang} dark={false} ink={INK} tokens={tokens}
        cartCount={commerce.cartCount} cartLabel={t.cart} onCart={commerce.openCart}
        desktop={desktop} radius={999} />
      <div className="relative grid items-center"
        style={{
          minHeight: '100dvh',
          gridTemplateColumns: desktop ? '1fr 0.9fr' : '1fr',
          gap: desktop ? 56 : 24,
          paddingInline: desktop ? 64 : 20,
          paddingTop: desktop ? 120 : 104,
          paddingBottom: desktop ? 64 : 120,
        }}>
        <div className="kt-rise">
          <p className="text-[11px] font-black tracking-[0.34em]" style={{ color: tokens.accentText }}>
            {raw.kicker}
          </p>
          <h1 className="mt-5 font-black leading-[1.05]"
            style={{ fontSize: desktop ? 88 : 52 }}>
            {raw.headlineA}<br />
            <span style={{ color: tokens.accentText }}>{raw.headlineB}</span>
          </h1>
          {tagline ? (
            <TrioTagline text={tagline} highlights={textHighlights}
              className="mt-4 text-base font-black" style={{ color: tokens.accentText }} />
          ) : null}
          <p className="mt-5 leading-loose"
            style={{ color: tokens.mutedText, fontSize: desktop ? 18 : 15, maxWidth: 520 }}>
            {raw.sub}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={() => go('pieces')}
              className="sp-tap sp-focus rounded-full px-8 py-3.5 text-sm font-black tracking-widest"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {raw.shop}
            </button>
            <button type="button" onClick={() => go('fit')}
              className="sp-tap sp-focus flex items-center gap-2 rounded-full px-6 py-3.5 text-sm font-black"
              style={{ border: `1px solid ${tokens.hairlineStrong}`, color: INK }}>
              <Ruler size={16} /> {raw.fit}
            </button>
          </div>
        </div>
        <div className="kt-rise relative">
          <div className="relative overflow-hidden"
            style={{
              aspectRatio: desktop ? '4 / 4.6' : '4 / 3.6',
              borderRadius: '999px 999px 24px 24px',
              border: `1px solid ${tokens.hairlineStrong}`,
              boxShadow: '0 34px 70px rgba(90,64,32,0.22)',
            }}>
            <img src={HERO_IMG} alt={storeName} className="h-full w-full object-cover" />
          </div>
          {featured ? (
            <div className="mt-6 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-lg font-black">{featured.name}</p>
                {commerce.price(featured)}
              </div>
              <button type="button" onClick={() => commerce.openQuickAdd(featured)}
                className="sp-tap sp-focus shrink-0 rounded-full px-6 py-3 text-sm font-black"
                style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                {t.quickAdd}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );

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

      <section data-trio-section="silhouette"
        style={{ paddingInline: desktop ? 64 : 20, paddingBlock: desktop ? 64 : 44 }}>
        <h2 className="font-black" style={{ fontSize: desktop ? 42 : 30 }}>{raw.silhouette}</h2>
        <div className="mt-6 grid" style={{
          gridTemplateColumns: desktop ? 'repeat(3, minmax(0,1fr))' : '1fr', gap: 12,
        }} role="radiogroup" aria-label={raw.silhouette}>
          {([['wide', raw.silWide], ['straight', raw.silStraight], ['relaxed', raw.silRelaxed]] as const)
            .map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={sil === v}
                onClick={() => setSil(v)}
                className="sp-tap sp-focus rounded-full px-6 py-4 text-sm font-black"
                style={{
                  background: sil === v ? tokens.accentStrong : CARD,
                  color: sil === v ? tokens.accentInk : INK,
                  border: `1px solid ${sil === v ? tokens.accentStrong : tokens.hairlineStrong}`,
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

      <section data-trio-section="fit"
        style={{ paddingInline: desktop ? 64 : 20, paddingBlock: desktop ? 64 : 44 }}>
        <div className="grid items-center" style={{
          gridTemplateColumns: desktop ? '1.2fr 0.8fr' : '1fr', gap: desktop ? 48 : 24,
          background: CARD, border: `1px solid ${tokens.hairline}`,
          borderRadius: 28, padding: desktop ? 40 : 24,
        }}>
          <div>
            <h2 className="flex items-center gap-3 font-black" style={{ fontSize: desktop ? 38 : 28 }}>
              <Scale size={28} style={{ color: tokens.accentText }} /> {raw.fit}
            </h2>
            <p className="mt-2 text-sm font-bold leading-loose" style={{ color: tokens.mutedText }}>
              {raw.fitSub}
            </p>
            <div className="mt-6 space-y-5">
              {slider(raw.height, height, 150, 200, setHeight, 'cm')}
              {slider(raw.weight, weight, 45, 120, setWeight, 'kg')}
            </div>
            <p className="mt-4 text-xs font-bold leading-loose" style={{ color: tokens.mutedText }}>
              {raw.fitNote}
            </p>
          </div>
          <div className="text-center">
            <p className="text-xs font-black tracking-[0.3em]" style={{ color: tokens.mutedText }}>
              {raw.yourSize}
            </p>
            <p data-kutla-size className="mt-2 font-black leading-none"
              style={{ fontSize: desktop ? 120 : 88, color: tokens.accentText }}>
              {size}
            </p>
            <p className="mt-2 text-sm font-black tabular-nums">
              {height} cm — {weight} kg
            </p>
          </div>
        </div>
      </section>

      <TrioGrid variant="kutla" desktop={desktop} ink={INK} cardBg={CARD} tokens={tokens}
        t={t} categories={categories} filter={filter} onFilter={setFilter}
        shown={shown} commerce={commerce} sectionId="pieces"
        badgeFor={() => `${t.variant}: ${size}`} />
      <TrioFooter storeName={storeName} footer={t.footer} tokens={tokens} desktop={desktop} />
      <TrioDock desktop={desktop} label={t.checkout} cartCount={commerce.cartCount}
        tokens={tokens} radius={999} onCart={commerce.openCart} />
      {commerce.sheets}
    </div>
  );
};
