// AtelierCouture — ATELIER (luxury fashion / couture), Special tier.
// Locked art direction (radical redesign 2026-12-17, Kareem: the old
// cream split-hero looked like a generic template): an OBSIDIAN
// MUSEUM VAULT. The storefront is an exhibition hall, not a shop
// page — a colonnade of tall narrow arch portals (the hero garment
// fragmented across the middle three, flanked by product portals),
// the brand name set as giant architecture across the portal bases,
// numbered exhibition plaques (Nº 01…), a hairline floor-plan grid,
// a diagonal light shaft, an outlined ghost index numeral and a
// vertical exhibition rail. Desktop: hall composition with a glass
// wall-label plaque carrying headline + CTA. Mobile native: stacked
// colonnade portals full-bleed, giant type, frosted thumb dock,
// slide-up size-guide sheet, 100svh + safe-area + 44px targets.
// Cart/COD = shared special commerce sheets. Accent = WCAG engine
// derived on the dark surfaces, so accentText/mutedText stay AA for
// any merchant accent. Cover = demo = Studio: firstFoldOnly renders
// this exact hero at native 1280×800 / 390×844.
import { getProductCardCtaLabel } from '../../lib/storefront/productCta';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MerchantLogoMark } from './BrandLogoMark';
import { ArrowDown, ArrowUpRight, Ruler, ShoppingBag } from 'lucide-react';
import type { CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import { StoreLanguagePill, useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { SketchBadge } from '../footer/SketchBadge';
import { deriveSpecialAccentTokens, specialAccentVars } from '../../utils/special-color-tokens';
import { MaskedMedia } from '../special/primitives/masks';
import { OrbitalDock } from '../special/primitives/navigation';
import { SpecialBottomSheet } from '../special/primitives/SpecialBottomSheetLazy';
import { SnapDeck } from '../special/primitives/snap-deck';
import { usePrefersReducedMotion, useScrollProgress } from '../special/primitives/hooks';
import { useSpecialCommerce, type SpecialCommerceProps } from '../special/SpecialCommerce';
import { AutoFitText } from './AutoFitText';

import { SmartStoreImage } from './SmartStoreImage';
import { webpImageUrl } from '../../utils/smart-image';
export type AtelierCoutureProps = SpecialCommerceProps;

// Hero: verified 2026-12-17 (HEAD 200 + viewed, no women, no brands).
const HERO_IMG = 'https://images.pexels.com/photos/12299940/pexels-photo-12299940.jpeg?auto=compress&cs=tinysrgb&w=1600';
const SILK_IMG = 'https://images.pexels.com/photos/17325401/pexels-photo-17325401.jpeg?auto=compress&cs=tinysrgb&w=900';
// Obsidian vault surfaces (warm black) + bone ink. The accent token
// engine derives accentText / mutedText against these two surfaces,
// so every text pairing holds WCAG AA on the dark ground.
const BG = '#0B0906';
const CARD = '#171208';
const INK = '#F3EAD8';

const COPY = {
  ar: {
    kicker: 'دار أزياء — مجموعة الموسم', headlineA: 'الهدوء', headlineB: 'هو الفخامة',
    sub: 'قطع كوتور وريدي-تو-وير بقصّات معمارية وخامات طبيعية. كل قطعة بتتخيّط بعناية وبتعيش معاك سنين.',
    shop: 'اكتشف المجموعة', chapters: ['المجموعة', 'الحكاية', 'القطع', 'المقاسات'],
    exhibit: 'المعرض', hall: 'قاعة الكوتور', scroll: 'مرّر للأسفل',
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
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', browse: 'تصفح المنتجات', name: 'الاسم بالكامل',
    phone: 'رقم الموبايل', gov: 'المحافظة', address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…', done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    freeShip: 'مجاني', variant: 'المقاس',
  },
  en: {
    kicker: 'MAISON — SEASON COLLECTION', headlineA: 'QUIET', headlineB: 'IS LUXURY',
    sub: 'Couture and minimal ready-to-wear with architectural cuts and natural cloth. Every piece is made to live with you for years.',
    shop: 'EXPLORE THE COLLECTION', chapters: ['COLLECTION', 'STORY', 'PIECES', 'SIZES'],
    exhibit: 'EXHIBITION', hall: 'HALL OF COUTURE', scroll: 'SCROLL',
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
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', browse: 'Browse products', name: 'Full name',
    phone: 'Mobile number', gov: 'Governorate', address: 'Full address',
    sending: 'Sending…', done: 'Order received ✓ We will call to confirm.',
    freeShip: 'Free', variant: 'Size',
  },
} as const;

const CSS = `
@keyframes at-rise{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}
@keyframes at-portal{from{opacity:0;transform:translateY(56px)}to{opacity:1;transform:none}}
@keyframes at-rail{from{transform:translateY(0)}to{transform:translateY(-50%)}}
.at-rise{animation:at-rise .85s cubic-bezier(.22,1,.36,1) both}
.at-portal{animation:at-portal 1s cubic-bezier(.22,1,.36,1) both}
.at-rail-track{animation:at-rail 26s linear infinite}
.at-outline{color:transparent;-webkit-text-stroke:1.5px var(--at-stroke,rgba(243,234,216,.4))}
.at-grid{background-image:linear-gradient(rgba(243,234,216,.055) 1px,transparent 1px),linear-gradient(90deg,rgba(243,234,216,.055) 1px,transparent 1px);background-size:76px 76px}
.at-card .at-main{transition:transform .8s cubic-bezier(.22,1,.36,1)}
@media(hover:hover){.at-card:hover .at-main{transform:scale(1.05)}}
@media(prefers-reduced-motion:reduce){.at-rise,.at-portal,.at-rail-track{animation:none}.at-card .at-main{transition:none}}
`;

/* Giant brand-as-architecture wordmark sizing lives in AutoFitText
 * (maxPx mobile 48 / desktop 88, minPx 22, px-5): the old
 * length-bucketed fixed sizes clipped real merchant names
 * ("SOUQ360" burst the vault edges), and character count cannot
 * know glyph widths. Fixed px ceilings keep cover = demo (the
 * cover stage is native 1280 / 390, vw would break it). */

export const AtelierCouture: React.FC<AtelierCoutureProps> = (props) => {
  const { products, accent, formatPrice, layout, storeName, tagline, heroHeadline, heroSubheadline, heroCtaText, heroImage, initialLang,
    onLangChange, firstFoldOnly = false, isCover = false } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#B08D2E', { bg: BG, card: CARD });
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
  const progress = useScrollProgress();
  const [chapter, setChapter] = useState('collection');
  const [filter, setFilter] = useState('ALL');
  const [guideOpen, setGuideOpen] = useState(false);
  const commerce = useSpecialCommerce(props, lang, t, tokens, INK);

  const visible = useMemo(() => products.filter((p) => p.visible !== false), [products]);
  // Tabs from actual resolved products; stale selection fails
  // safe to ALL (zero empty grids, Task A).
  const { tabs: categories, active: activeFilter } = useMemo(
    () => deriveActiveCategories(visible, { allLabel: 'ALL', selected: filter }),
    [visible, filter],
  );
  const shown = filterByActiveCategory(visible, activeFilter, 'ALL');
  const ids = ['collection', 'story', 'pieces', 'sizes'];
  const scrollTo = (id: string) => {
    setChapter(id);
    if (id === 'sizes') { if (!isCover) setGuideOpen(true); return; }
    if (isCover) return;
    rootRef.current?.querySelector(`[data-at-section="${id}"]`)
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  };
  const flipLang = (next: StoreLanguage) => { setLang(next); onLangChange?.(next); };
  const heroH = firstFoldOnly ? (desktop ? 800 : 844) : '100svh';

  /* One arch portal of the colonnade. `slice` fragments the hero
   * garment across the middle portals (background-position steps);
   * flank portals hold a whole product. Numbered plaque chip on the
   * crown, base melting into the vault floor. */
  const portal = (
    key: string, index: number, heightPct: number,
    img: string, sliceX: number | null, label: string,
  ) => (
    <div key={key} data-hero-portal aria-hidden="true" className="relative min-w-0 flex-1"
      style={{
        height: `${heightPct}%`,
        transform: reduced || !desktop
          ? undefined
          : `translateY(${progress * (index % 2 ? -26 : 18)}px)`,
      }}>
      <div className="at-portal relative h-full"
        style={{ animationDelay: `${index * 110}ms` }}>
      {/* echo arch — the colonnade's second skin */}
      <div className="absolute -inset-x-2 -top-2 bottom-0"
        style={{
          borderRadius: '999px 999px 0 0',
          border: `1px solid ${tokens.hairline}`,
        }} />
      <div className="relative h-full w-full overflow-hidden"
        style={{
          borderRadius: '999px 999px 0 0',
          border: `1px solid ${tokens.hairlineStrong}`,
          background: CARD,
        }}>
        {sliceX !== null ? (
          <div className="absolute inset-0" style={{
            backgroundImage: `url(${webpImageUrl(img, 'hero-desktop')})`,
            backgroundSize: 'cover',
            backgroundPosition: `${sliceX}% 16%`,
            backgroundColor: CARD,
          }} />
        ) : (
          <SmartStoreImage src={img} alt="" loading={index === 0 ? 'eager' : 'lazy'} decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
            style={{ backgroundColor: CARD }} />
        )}
        {/* STEP3: no silk blend overlay over the arch photo — it
            ghosted over merchant-uploaded images. Decorative
            layers below hide when this slot is replaced
            (ImageOverrideBoundary). */}
        {/* vault shading: crown light, floor melt */}
        <div data-decorative-over-image aria-hidden="true" className="pointer-events-none absolute inset-0" style={{
          background: `linear-gradient(180deg, rgba(11,9,6,.34) 0%, transparent 26%, transparent 62%, ${BG} 100%)`,
        }} />
        <div data-decorative-over-image aria-hidden="true" className="absolute inset-x-0 top-4 flex justify-center">
          <span className="px-2.5 py-1 text-[10px] font-black tracking-[0.24em] tabular-nums"
            style={{
              background: 'rgba(11,9,6,.78)', color: INK,
              border: `1px solid ${tokens.hairlineStrong}`,
              backdropFilter: 'blur(6px)',
            }}>
            Nº {String(index + 1).padStart(2, '0')}
          </span>
        </div>
        {/* Decorative plaque label inside an aria-hidden portal:
            a span, never a <p> (it is not body copy and must not
            read as the hero subtitle). */}
        <span data-decorative-over-image aria-hidden="true" className="absolute inset-x-1 bottom-[13%] block truncate text-center text-[10px] font-black tracking-[0.2em]"
          style={{ color: INK, textShadow: '0 1px 10px rgba(0,0,0,.9)' }}>
          {label}
        </span>
      </div>
      </div>
    </div>
  );

  const giantWord = () => (
    <div aria-hidden="true"
      className={`pointer-events-none relative select-none px-5 text-center ${desktop ? '' : '-mx-5'}`}
      style={{ lineHeight: 0.82 }}>
      <AutoFitText text={storeName} maxPx={desktop ? 104 : 52} minPx={26}
        className="font-black uppercase"
        style={{ letterSpacing: '-0.01em', color: INK }}>
        <span className="relative block">
          <span data-decorative-in-scope aria-hidden="true" className="at-outline absolute inset-x-0 top-0 whitespace-nowrap"
            style={{
              transform: `translate(${desktop ? 7 : 4}px, ${desktop ? 7 : 4}px)`,
              ['--at-stroke' as string]: tokens.hairlineStrong,
            }}>
            {storeName}
          </span>
          <span className="relative whitespace-nowrap"
            style={{ textShadow: '0 18px 60px rgba(0,0,0,.85)' }}>
            {storeName}
          </span>
        </span>
      </AutoFitText>
    </div>
  );

  const header = (
    <header className={`absolute inset-x-0 top-0 z-40 flex items-center justify-between gap-3 py-4 ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))]' : 'px-5'}`}
      style={{ paddingTop: 'max(16px, env(safe-area-inset-top))' }}>
      <span className="flex min-w-0 items-center gap-2.5"><MerchantLogoMark size={36} background={tokens.accentStrong} /><p className={`min-w-0 truncate font-black tracking-[0.18em] uppercase ${desktop ? 'text-[20px]' : 'text-[17px]'}`} data-paradigm-wordmark>{storeName}</p></span>
      {desktop ? (
        <p aria-hidden="true" className="text-[11px] font-black tracking-[0.42em] tabular-nums"
          style={{ color: tokens.accentText }}>
          {t.exhibit} Nº 01 — {t.hall}
        </p>
      ) : null}
      <div className="flex shrink-0 items-center gap-2">
        <StoreLanguagePill value={lang} onChange={flipLang} dark />
        <button type="button" onClick={commerce.openCart} aria-label={t.cart}
          className="sp-tap sp-focus relative grid place-items-center"
          style={{ border: `1px solid ${tokens.hairlineStrong}`, color: INK, background: 'rgba(11,9,6,.55)' }}>
          <ShoppingBag size={19} />
          {commerce.cartCount ? (
            <span className="absolute -top-1.5 -end-1.5 grid h-5 min-w-5 place-items-center px-1 text-[11px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {commerce.cartCount}
            </span>) : null}
        </button>
      </div>
    </header>
  );

  const vaultBackdrop = (
    <>
      <div aria-hidden="true" className="at-grid pointer-events-none absolute inset-0" />
      {/* diagonal light shaft across the hall */}
      <div aria-hidden="true" className="pointer-events-none absolute"
        style={{
          top: '-22%', insetInlineEnd: '16%', width: desktop ? 340 : 190, height: '150%',
          transform: 'rotate(18deg)',
          background: `linear-gradient(90deg, transparent, ${tokens.glow} 42%, rgba(243,234,216,.14) 55%, transparent)`,
          opacity: 0.5, mixBlendMode: 'screen',
        }} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0"
        style={{ background: `radial-gradient(90% 70% at 50% 30%, transparent 40%, ${BG} 96%)` }} />
    </>
  );

  const hero = (
    <section data-at-section="collection" data-image-decor-scope className="relative overflow-hidden"
      style={{ height: heroH, background: BG }}>
      {vaultBackdrop}
      {header}

      {desktop ? (
        <>
          {/* ghost index numeral, hall-scale */}
          <span aria-hidden="true" data-decorative-in-scope
            className="at-outline pointer-events-none absolute select-none font-black tabular-nums"
            style={{
              top: 54, insetInlineStart: 18, fontSize: 240, lineHeight: 1,
              ['--at-stroke' as string]: 'rgba(243,234,216,.16)',
            }}>
            01
          </span>

          {/* THE COLONNADE — five arch portals, asymmetric skyline */}
          <div className="absolute bottom-[15%] top-[12%] flex items-end gap-4"
            style={{ insetInlineStart: 'max(27%, calc((100% - 1380px) / 2 + 400px))', insetInlineEnd: 'max(6.5%, calc((100% - 1380px) / 2 + 56px))' }}>
            {portal('p1', 0, 66, visible[0]?.imageUrl ?? SILK_IMG, null,
              visible[0]?.category ?? t.hall)}
            {portal('p2', 1, 96, heroImage || HERO_IMG, 8, t.hall)}
            {portal('p3', 2, 82, heroImage || HERO_IMG, 50, t.hall)}
            {portal('p4', 3, 100, heroImage || HERO_IMG, 92, t.hall)}
            {portal('p5', 4, 70, visible[2]?.imageUrl ?? SILK_IMG, null,
              visible[2]?.category ?? t.hall)}
          </div>
          {/* hall floor line under the portals */}
          <div aria-hidden="true" className="absolute inset-x-0"
            style={{
              bottom: '15%', height: 1,
              background: `linear-gradient(90deg, transparent, ${tokens.hairlineStrong} 30%, ${tokens.hairlineStrong} 78%, transparent)`,
            }} />

          {/* wall-label plaque: headline + CTA, museum label style */}
          <div className="at-rise absolute z-20 w-[360px] p-6"
            style={{
              insetInlineStart: 'max(56px, calc((100% - 1380px) / 2 + 56px))', top: '23%',
              background: 'color-mix(in srgb, #171208 86%, transparent)',
              border: `1px solid ${tokens.hairlineStrong}`,
              backdropFilter: 'blur(14px)',
              boxShadow: '0 34px 80px rgba(0,0,0,.6)',
            }}>
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-black tracking-[0.3em] tabular-nums"
                style={{ color: tokens.accentText }}>Nº 01</span>
              <span aria-hidden="true" className="h-px flex-1" style={{ background: tokens.hairline }} />
              <span className="text-[10px] font-black tracking-[0.3em]"
                style={{ color: tokens.mutedText }}>{t.hall}</span>
            </div>
            <p className="mt-5 text-xs font-black tracking-[0.32em]"
              style={{ color: tokens.accentText }}>{t.kicker}</p>
            <AutoFitText as="h1" maxLines={2} minPx={40} hardFloor
              className="mt-3 text-[52px] font-black leading-[1.1]">
              {heroHeadline ? heroHeadline : <>{t.headlineA}<br /><span style={{ color: tokens.accentText }}>{t.headlineB}</span></>}
            </AutoFitText>
            <p data-hero-subtitle className="mt-4 text-base leading-relaxed" style={{ color: tokens.mutedText }}>{heroSubheadline || tagline || t.sub}</p>
            <button type="button" onClick={() => scrollTo('pieces')}
              className="sp-tap sp-focus mt-6 flex h-[52px] w-full items-center justify-center gap-2 px-6 text-[13px] font-black tracking-[0.18em]"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {heroCtaText || t.shop}
              <ArrowUpRight size={16} aria-hidden="true"
                style={{ transform: dir === 'rtl' ? 'scaleX(-1)' : undefined }} />
            </button>
          </div>

          {/* vertical exhibition rail on the hall's end wall */}
          <div aria-hidden="true" className="absolute bottom-0 top-0 z-10 overflow-hidden"
            style={{ insetInlineEnd: 14, width: 22 }}>
            <div className="at-rail-track flex flex-col items-center">
              {[0, 1].map((half) => (
                <span key={half} className="whitespace-nowrap py-6 text-[11px] font-black tracking-[0.55em]"
                  style={{ writingMode: 'vertical-rl', color: tokens.accentText }}>
                  ATELIER · EXHIBITION Nº 01 · {t.hall} · ATELIER · EXHIBITION Nº 01 ·&nbsp;
                </span>
              ))}
            </div>
          </div>

          {/* brand as architecture, standing on the hall floor */}
          <div className="absolute inset-x-0 z-20" style={{ bottom: '3.5%' }}>
            {giantWord()}
          </div>
          <p aria-hidden="true"
            className="absolute z-20 flex items-center gap-2 text-[10px] font-black tracking-[0.4em]"
            style={{ bottom: 18, insetInlineStart: 40, color: tokens.mutedText }}>
            {t.scroll} <ArrowDown size={13} />
          </p>
        </>
      ) : (
        <div className="relative z-10 flex h-full flex-col px-5"
          style={{
            paddingTop: 'max(72px, calc(env(safe-area-inset-top) + 60px))',
            paddingBottom: 'max(104px, calc(env(safe-area-inset-bottom) + 92px))',
          }}>
          <span aria-hidden="true" data-decorative-in-scope
            className="at-outline pointer-events-none absolute select-none font-black tabular-nums"
            style={{
              top: 44, insetInlineEnd: 6, fontSize: 132, lineHeight: 1,
              ['--at-stroke' as string]: 'rgba(243,234,216,.15)',
            }}>
            01
          </span>
          <div className="at-rise relative">
            <p className="flex items-center gap-3 text-[10px] font-black tracking-[0.32em] tabular-nums"
              style={{ color: tokens.accentText }}>
              <span>{t.exhibit} Nº 01</span>
              <span aria-hidden="true" className="h-px w-10" style={{ background: tokens.hairlineStrong }} />
              <span style={{ color: tokens.mutedText }}>{t.hall}</span>
            </p>
            <AutoFitText as="h1" maxLines={2} minPx={30} hardFloor
              className="mt-3 text-[42px] font-black leading-[1.12]">
              {heroHeadline ? heroHeadline : <>{t.headlineA}{' '}<span style={{ color: tokens.accentText }}>{t.headlineB}</span></>}
            </AutoFitText>
            {/* Eyebrow/kicker: span, not <p> — the subtitle <p>
                below the colonnade is the hero's body copy. */}
            <span className="mt-2 block text-[11px] font-black tracking-[0.28em]"
              style={{ color: tokens.mutedText }}>{t.kicker}</span>
          </div>

          {/* stacked colonnade: hero fragmented across three portals */}
          <div className="relative mt-5 flex min-h-[230px] flex-1 items-end gap-2.5">
            {portal('m1', 0, 86, heroImage || HERO_IMG, 6, t.hall)}
            {portal('m2', 1, 100, heroImage || HERO_IMG, 50, t.hall)}
            {portal('m3', 2, 86, heroImage || HERO_IMG, 94, t.hall)}
          </div>
          <div aria-hidden="true" className="h-px w-full"
            style={{ background: `linear-gradient(90deg, transparent, ${tokens.hairlineStrong}, transparent)` }} />

          <div className="relative z-20 -mt-9">
            {giantWord()}
          </div>
          <p className="mt-3 line-clamp-2 text-center text-[15px] leading-relaxed"
            style={{ color: tokens.mutedText }}>{heroSubheadline || tagline || t.sub}</p>
          <button type="button" onClick={() => scrollTo('pieces')}
            className="sp-tap sp-focus mt-4 flex h-[46px] w-full items-center justify-center gap-2 text-sm font-black tracking-[0.16em]"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
            {heroCtaText || t.shop} <ArrowDown size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );

  /* Price plaque line: large prices must never spill the card.
     The compare-at price wraps to its OWN line when the pair does
     not fit (flex-wrap), each figure truncates inside min-w-0, and
     the size steps down as the formatted figure grows. */
  const priceLine = (p: CustomProduct) => {
    const price = formatPrice(p.price);
    const compare =
      p.originalPrice && p.originalPrice > p.price
        ? formatPrice(p.originalPrice)
        : null;
    const sizeCls =
      price.length > 13
        ? 'text-[12px]'
        : price.length > 10
          ? 'text-[13.5px]'
          : 'text-[15px]';
    return (
      <p className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1.5 tabular-nums">
        <bdi
          className={`min-w-0 max-w-full truncate font-black ${sizeCls}`}
          style={{ color: tokens.accentText }}
        >
          {price}
        </bdi>
        {compare ? (
          <bdi
            className="min-w-0 max-w-full truncate text-[11px] font-bold line-through"
            style={{ color: tokens.mutedText }}
          >
            {compare}
          </bdi>
        ) : null}
      </p>
    );
  };

  const card = (p: CustomProduct, i: number) => (
    <article key={p.id} className="at-card" data-at-product={p.id}>
      <div className="relative overflow-hidden"
        style={{
          aspectRatio: '3/4', borderRadius: '999px 999px 0 0',
          border: `1px solid ${tokens.hairlineStrong}`, background: CARD,
        }}>
        <SmartStoreImage src={p.imageUrl} alt={p.name} loading="lazy" decoding="async"
          className="at-main absolute inset-0 h-full w-full object-cover"
          style={{ backgroundColor: CARD }} />
        {/* STEP3: silk hover blend removed — it ghosted over
            merchant-uploaded product photos. */}
        <div data-decorative-over-image aria-hidden="true" className="pointer-events-none absolute inset-0"
          style={{ background: `linear-gradient(180deg, rgba(11,9,6,.3), transparent 30%, transparent 74%, rgba(11,9,6,.72))` }} />
        <span data-decorative-over-image aria-hidden="true"
          className="absolute start-3 top-8 px-2 py-0.5 text-[10px] font-black tracking-[0.22em] tabular-nums"
          style={{ background: 'rgba(11,9,6,.78)', color: INK, border: `1px solid ${tokens.hairline}` }}>
          Nº {String(i + 1).padStart(2, '0')}
        </span>
        {p.badge ? (
          <span className="absolute end-3 top-8 px-2.5 py-1 text-[11px] font-black"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{p.badge}</span>
        ) : null}
      </div>
      {/* exhibition plaque under the portal */}
      <div className={desktop ? 'px-3.5 py-4' : 'px-3 py-3'}
        style={{
          background: CARD,
          border: `1px solid ${tokens.hairline}`, borderTop: 'none',
        }}>
        <p className="truncate text-[10px] font-black tracking-[0.26em]"
          style={{ color: tokens.accentText }}>{p.category}</p>
        <h3 className={`mt-1.5 line-clamp-2 min-h-[2.6em] font-black leading-snug ${desktop ? 'text-[15px]' : 'text-[13.5px]'}`}>{p.name}</h3>
        {desktop ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">{priceLine(p)}</div>
            <button type="button" onClick={() => commerce.openQuickAdd(p)}
              aria-label={`${getProductCardCtaLabel(p, lang)}: ${p.name}`}
              className="sp-tap sp-focus shrink-0 px-4 text-[13px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {getProductCardCtaLabel(p, lang)}
            </button>
          </div>
        ) : (
          /* Mobile plaque (~172px card): priceLine wraps the
             compare-at onto its own line / shrinks / truncates for
             large figures instead of spilling; quick-add keeps its
             own full-width row. */
          <>
            <div className="mt-2.5">{priceLine(p)}</div>
            <button type="button" onClick={() => commerce.openQuickAdd(p)}
              aria-label={`${getProductCardCtaLabel(p, lang)}: ${p.name}`}
              className="sp-tap sp-focus mt-2.5 w-full text-[13px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {getProductCardCtaLabel(p, lang)}
            </button>
          </>
        )}
      </div>
    </article>
  );

  const sectionHead = (num: string, title: string) => (
    <div className={`flex items-end ${desktop ? 'gap-6' : 'gap-4'}`}>
      <span aria-hidden="true" className="at-outline select-none font-black tabular-nums"
        style={{
          fontSize: desktop ? 104 : 64, lineHeight: 0.85,
          ['--at-stroke' as string]: tokens.hairlineStrong,
        }}>
        {num}
      </span>
      <div className="min-w-0 flex-1 pb-1">
        <p className="text-[10px] font-black tracking-[0.36em] tabular-nums"
          style={{ color: tokens.accentText }}>{t.exhibit} Nº {num}</p>
        <AutoFitText as="h2" text={title} maxLines={2}
          maxPx={desktop ? 42 : 28} minPx={desktop ? 30 : 22}
          className="mt-1 font-black leading-tight" />
      </div>
      <span aria-hidden="true" className={`mb-3 h-px flex-1 ${desktop ? 'block' : 'hidden'}`}
        style={{ background: tokens.hairline }} />
    </div>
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

      {/* Hall Nº 02 — the maison story as numbered wall plaques */}
      <section data-at-section="story" className={`relative overflow-hidden py-20 ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))]' : 'px-5'}`}>
        <div aria-hidden="true" className="at-grid pointer-events-none absolute inset-0 opacity-60" />
        <div className="relative">
          {sectionHead('02', t.story)}
          {desktop ? (
            <div className="mt-14 grid grid-cols-12 gap-12">
              <div className="col-span-4">
                <div className="sticky top-16">
                  <div className="relative">
                    <div aria-hidden="true" className="absolute -inset-x-2.5 -top-2.5 bottom-0"
                      style={{ borderRadius: '999px 999px 0 0', border: `1px solid ${tokens.hairline}` }} />
                    <MaskedMedia variant="arch" src={visible[6]?.imageUrl ?? HERO_IMG}
                      alt="" aspectRatio="3 / 4.6" />
                  </div>
                  <p className="mt-4 flex items-center justify-between text-[10px] font-black tracking-[0.3em] tabular-nums"
                    style={{ color: tokens.mutedText }}>
                    <span>Nº 02</span><span>{t.hall}</span>
                  </p>
                </div>
              </div>
              <div className="col-span-8">
                {t.notes.map(([h, b], i) => (
                  <div key={h} className="flex gap-8 py-12 first:pt-2"
                    style={{
                      borderTop: `1px solid ${tokens.hairline}`,
                      marginInlineStart: i % 2 ? '14%' : 0,
                    }}>
                    <span aria-hidden="true" className="at-outline shrink-0 select-none font-black tabular-nums"
                      style={{
                        fontSize: 96, lineHeight: 0.85,
                        ['--at-stroke' as string]: tokens.hairlineStrong,
                      }}>
                      0{i + 1}
                    </span>
                    <div className="max-w-md pt-2">
                      <h3 className="text-3xl font-black">{h}</h3>
                      <p className="mt-3 text-[17px] leading-relaxed" style={{ color: tokens.mutedText }}>{b}</p>
                      <div aria-hidden="true" className="mt-6 h-px w-24"
                        style={{ background: tokens.accentStrong }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-10">
              <div className="relative mx-auto max-w-[300px]">
                <div aria-hidden="true" className="absolute -inset-x-2 -top-2 bottom-0"
                  style={{ borderRadius: '999px 999px 0 0', border: `1px solid ${tokens.hairline}` }} />
                <MaskedMedia variant="arch" src={visible[6]?.imageUrl ?? HERO_IMG}
                  alt="" aspectRatio="3 / 4" />
              </div>
              <div className="mt-10">
                {t.notes.map(([h, b], i) => (
                  <div key={h} className="flex gap-5 py-7"
                    style={{ borderTop: `1px solid ${tokens.hairline}` }}>
                    <span aria-hidden="true" className="at-outline shrink-0 select-none font-black tabular-nums"
                      style={{
                        fontSize: 56, lineHeight: 0.9,
                        ['--at-stroke' as string]: tokens.hairlineStrong,
                      }}>
                      0{i + 1}
                    </span>
                    <div>
                      <h3 className="text-[22px] font-black">{h}</h3>
                      <p className="mt-1.5 leading-relaxed" style={{ color: tokens.mutedText }}>{b}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Swipe deck of outfit angles (mobile) */}
      {!desktop ? (
        <SnapDeck ariaLabel={t.pieces} itemWidth="74%">
          {visible.slice(0, 6).map((p, i) => card(p, i))}
        </SnapDeck>
      ) : null}

      {/* Hall Nº 03 — the pieces, each in its own arch portal */}
      <section data-at-section="pieces"
        className={desktop ? 'relative px-[max(56px,calc((100%_-_1380px)/2_+_56px))] py-20' : 'relative px-3.5 py-14'}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          {sectionHead('03', t.pieces)}
          <button type="button" onClick={() => !isCover && setGuideOpen(true)}
            className="sp-tap sp-focus flex items-center gap-2 px-5 text-sm font-black"
            style={{ border: `1px solid ${tokens.hairlineStrong}`, color: INK, background: CARD }}>
            <Ruler size={16} aria-hidden="true" /> {t.sizeGuide}
          </button>
        </div>
        <div className={`mt-10 flex flex-wrap gap-2 ${desktop ? '' : 'justify-center'}`}
          role="tablist" aria-label={t.pieces}>
          {categories.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={activeFilter === c}
              onClick={() => setFilter(c)}
              className="sp-tap sp-focus px-5 text-sm font-black tracking-wide"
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
          {shown.map((p, i) => card(p, i))}
        </div>
      </section>

      <footer className={`relative overflow-hidden pt-16 text-center ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))] pb-16' : 'px-5 pb-36'}`}
        style={{ borderTop: `1px solid ${tokens.hairline}` }}>
        <div aria-hidden="true" className="at-grid pointer-events-none absolute inset-0 opacity-50" />
        <div className="relative">
          <AutoFitText aria-hidden="true" text={storeName}
            maxPx={desktop ? 120 : 56} minPx={22}
            className="at-outline select-none font-black uppercase"
            style={{
              lineHeight: 0.9,
              ['--at-stroke' as string]: 'rgba(243,234,216,.28)',
            } as React.CSSProperties} />
          <p className="mx-auto mt-5 min-w-0 max-w-full truncate text-lg font-black">{storeName}</p>
          <p className="mt-2 text-sm" style={{ color: tokens.mutedText }}>{t.footer}</p>
          <div className="mt-8 flex justify-center"><SketchBadge themeMode="dark" /></div>
        </div>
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
            <li key={s} className="flex items-center justify-between px-4 py-3"
              style={{ border: `1px solid ${tokens.hairline}`, background: CARD }}>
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
