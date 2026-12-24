// NexusBlueprint — NEXUS (electronics), Special tier. Locked art
// direction: obsidian blueprint, octagonal beveled frames, telemetry
// corner crosshairs, bento spec grids, holographic sheen. Desktop:
// clickable feature hotspots, scroll spec-bar animations, hover
// light-sweep. Mobile native: numbered spec chips -> detail cards,
// accordion spec sheets, sticky bottom price+buy bar. Cart/COD =
// shared special sheets. Accent = WCAG engine.
import { getProductCardCtaLabel } from '../../lib/storefront/productCta';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MerchantLogoMark } from './BrandLogoMark';
import { ChevronDown, Cpu, ShoppingBag } from 'lucide-react';
import type { CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import { StoreLanguagePill, useStoreLanguage, type StoreLanguage } from './storeLanguage';
import { SketchBadge } from '../footer/SketchBadge';
import { deriveSpecialAccentTokens, specialAccentVars } from '../../utils/special-color-tokens';
import { ClipFrame, CornerCrosshairs } from '../special/primitives/frames';
import { VerticalIndexRail } from '../special/primitives/navigation';
import { usePrefersReducedMotion, useScrollProgress } from '../special/primitives/hooks';
import { useSpecialCommerce, type SpecialCommerceProps } from '../special/SpecialCommerce';
import { AutoFitText } from './AutoFitText';

import { SmartStoreImage } from './SmartStoreImage';
export type NexusBlueprintProps = SpecialCommerceProps;

// Hero: verified 2026-12-17 (HEAD 200 + viewed, no women, no brands).
const HERO_IMG = 'https://images.pexels.com/photos/3585797/pexels-photo-3585797.jpeg?auto=compress&cs=tinysrgb&w=1600';
const BG = '#07090D';
const CARD = '#0D1117';
const INK = '#E6EDF3';

const COPY = {
  ar: {
    kicker: 'NX-01 // منظومة أجهزة ذكية', headlineA: 'تقنية', headlineB: 'بدقة هندسية',
    sub: 'سماعات وأجهزة ذكية وإكسسوارات جيمنج بمواصفات حقيقية وضمان استبدال. اطلب دلوقتي والدفع عند الاستلام.',
    shop: 'تصفح الأجهزة', chapters: ['المنظومة', 'المواصفات', 'الأجهزة'],
    hotspots: [
      ['إلغاء ضوضاء نشط', 'ANC حتى -42dB مع وضع شفافية بلمسة واحدة.'],
      ['بطارية 40 ساعة', 'شحن سريع: 10 دقايق = 5 ساعات تشغيل.'],
      ['بلوتوث 5.3', 'اتصال ثابت بجهازين في نفس الوقت بدون تقطيع.'],
    ],
    bento: 'شبكة المواصفات', bars: [['الأداء', 92], ['البطارية', 88], ['جودة الصوت', 95], ['المتانة', 84]],
    pieces: 'كل الأجهزة', all: 'الكل', specSheet: 'ورقة المواصفات',
    accordions: [
      ['الضمان والاستبدال', 'ضمان سنة ضد عيوب الصناعة واستبدال فوري خلال 14 يوم.'],
      ['الشحن والتوصيل', 'توصيل لكل المحافظات خلال 2-4 أيام عمل، والدفع عند الاستلام.'],
      ['الدعم الفني', 'فريق دعم عربي بيرد على مدار اليوم لأي استفسار تقني.'],
    ],
    footer: 'هندسة دقيقة. أداء يقاس بالأرقام.',
    quickAdd: 'إضافة سريعة', chooseVariant: 'اختار الإصدار', addToCart: 'ضيف للسلة',
    added: 'اتضافت للسلة ✓', cart: 'السلة', empty: 'السلة فاضية — اختار جهازك.',
    subtotal: 'المجموع', shipping: 'الشحن', total: 'الإجمالي عند الاستلام',
    checkout: 'تأكيد الطلب — الدفع عند الاستلام', browse: 'تصفح المنتجات', name: 'الاسم بالكامل',
    phone: 'رقم الموبايل', gov: 'المحافظة', address: 'العنوان بالتفصيل',
    sending: 'جاري الإرسال…', done: 'تم استلام طلبك ✓ هنكلمك للتأكيد.',
    freeShip: 'مجاني', variant: 'الإصدار',
  },
  en: {
    kicker: 'NX-01 // SMART DEVICE SYSTEM', headlineA: 'TECH', headlineB: 'ENGINEERED',
    sub: 'Headphones, smart devices and gaming gear with real specs and replacement warranty. Order now, cash on delivery.',
    shop: 'BROWSE DEVICES', chapters: ['SYSTEM', 'SPECS', 'DEVICES'],
    hotspots: [
      ['Active noise cancelling', 'ANC up to -42dB with one-tap transparency mode.'],
      ['40-hour battery', 'Fast charge: 10 minutes = 5 hours of playback.'],
      ['Bluetooth 5.3', 'Stable dual-device connection with zero dropouts.'],
    ],
    bento: 'SPEC GRID', bars: [['Performance', 92], ['Battery', 88], ['Sound quality', 95], ['Durability', 84]],
    pieces: 'ALL DEVICES', all: 'ALL', specSheet: 'Spec sheet',
    accordions: [
      ['Warranty & replacement', 'One-year defect warranty and instant replacement within 14 days.'],
      ['Shipping', 'Delivery to all governorates in 2-4 business days, cash on delivery.'],
      ['Tech support', 'Arabic support team answering all day for any technical question.'],
    ],
    footer: 'Precise engineering. Performance measured in numbers.',
    quickAdd: 'QUICK ADD', chooseVariant: 'Choose edition', addToCart: 'ADD TO CART',
    added: 'Added to cart ✓', cart: 'CART', empty: 'Your cart is empty — pick a device.',
    subtotal: 'Subtotal', shipping: 'Shipping', total: 'Total on delivery',
    checkout: 'CONFIRM ORDER — CASH ON DELIVERY', browse: 'Browse products', name: 'Full name',
    phone: 'Mobile number', gov: 'Governorate', address: 'Full address',
    sending: 'Sending…', done: 'Order received ✓ We will call to confirm.',
    freeShip: 'Free', variant: 'Edition',
  },
} as const;

const CSS = `
@keyframes nx-rise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
@keyframes nx-pulse{0%,100%{box-shadow:0 0 0 0 var(--special-glow)}50%{box-shadow:0 0 0 12px transparent}}
.nx-rise{animation:nx-rise .65s cubic-bezier(.22,1,.36,1) both}
.nx-hot{animation:nx-pulse 2.2s ease-in-out infinite}
.nx-sweep{position:relative;overflow:hidden}
.nx-sweep::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,var(--special-glow) 50%,transparent 70%);transform:translateX(-120%);transition:transform .8s ease;pointer-events:none}
[dir="rtl"] .nx-sweep::after{transform:translateX(120%)}
@media(hover:hover){.nx-card:hover .nx-sweep::after{transform:translateX(120%)}
[dir="rtl"] .nx-card:hover .nx-sweep::after{transform:translateX(-120%)}
.nx-card:hover .nx-img{transform:scale(1.05)}}
.nx-img{transition:transform .55s cubic-bezier(.22,1,.36,1)}
@media(prefers-reduced-motion:reduce){.nx-rise,.nx-hot{animation:none}.nx-img,.nx-sweep::after{transition:none}}
`;

export const NexusBlueprint: React.FC<NexusBlueprintProps> = (props) => {
  const { products, accent, formatPrice, layout, storeName, initialLang,
    onLangChange, firstFoldOnly = false, isCover = false } = props;
  const desktop = layout === 'desktop';
  const reduced = usePrefersReducedMotion();
  const tokens = deriveSpecialAccentTokens(accent || '#22D3EE', { bg: BG, card: CARD });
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
  const specRef = useRef<HTMLElement>(null);
  const progress = useScrollProgress(specRef);
  const [chapter, setChapter] = useState('system');
  const [filter, setFilter] = useState('ALL');
  const [hot, setHot] = useState(0);
  const [openAcc, setOpenAcc] = useState(0);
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
  const ids = ['system', 'specs', 'devices'];
  const scrollTo = (id: string) => {
    setChapter(id);
    if (isCover) return;
    rootRef.current?.querySelector(`[data-nx-section="${id}"]`)
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  };
  const flipLang = (next: StoreLanguage) => { setLang(next); onLangChange?.(next); };
  const barWidth = (v: number) => (reduced ? v : Math.round(v * Math.min(1, progress * 1.6)));

  const card = (p: CustomProduct) => (
    <article key={p.id} className="nx-card" data-nx-product={p.id}>
      <ClipFrame variant="octagon" surface={CARD} glow>
        <div className="nx-sweep relative" data-decorative-pseudo style={{ aspectRatio: '4/3.4' }}>
          <SmartStoreImage src={p.imageUrl} alt={p.name} loading="lazy"
            className="nx-img h-full w-full object-cover" />
          <CornerCrosshairs inset={10} />
          {p.badge ? (
            <span className="absolute start-4 top-4 z-[3] px-2.5 py-1 font-mono text-[11px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>{p.badge}</span>
          ) : null}
        </div>
        <div className="p-4">
          <p className="font-mono text-[11px] font-black tracking-[0.18em]" style={{ color: tokens.mutedText }}>
            {p.category}
          </p>
          <h3 className="mt-1 line-clamp-2 min-h-[2.6em] text-[15px] font-black leading-snug">{p.name}</h3>
          <div className="mt-2 flex items-center justify-between gap-2">
            {commerce.price(p)}
            <button type="button" onClick={() => commerce.openQuickAdd(p)}
              aria-label={`${getProductCardCtaLabel(p, lang)}: ${p.name}`}
              className="sp-tap sp-focus px-4 font-mono text-[13px] font-black"
              style={{
                background: tokens.accentStrong, color: tokens.accentInk,
                clipPath: 'polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px)',
              }}>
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
      <span className="flex min-w-0 items-center gap-2.5"><MerchantLogoMark size={36} background={tokens.accentStrong} /><p className={`flex min-w-0 items-center gap-2 font-mono font-black tracking-widest ${desktop ? 'text-[20px]' : 'text-[17px]'}`} data-paradigm-wordmark>
        <Cpu size={20} className="shrink-0" style={{ color: tokens.accentText }} />
        <span className="min-w-0 truncate">{storeName}</span>
      </p></span>
      <div className="flex shrink-0 items-center gap-2">
        <StoreLanguagePill value={lang} onChange={flipLang} dark />
        <button type="button" onClick={commerce.openCart} aria-label={t.cart}
          className="sp-tap sp-focus relative grid place-items-center"
          style={{
            border: `1px solid ${tokens.hairlineStrong}`, color: INK,
            clipPath: 'polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px)',
          }}>
          <ShoppingBag size={19} />
          {commerce.cartCount ? (
            <span className="absolute -top-1 -end-1 grid h-5 min-w-5 place-items-center px-1 text-[11px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {commerce.cartCount}
            </span>) : null}
        </button>
      </div>
    </header>
  );

  const hero = (
    <section data-nx-section="system" className="relative overflow-hidden" style={{ minHeight: '100svh' }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(${tokens.hairline} 1px, transparent 1px), linear-gradient(90deg, ${tokens.hairline} 1px, transparent 1px)`,
          backgroundSize: '56px 56px', opacity: 0.35,
          maskImage: 'radial-gradient(ellipse at 50% 40%, black 30%, transparent 78%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 50% 40%, black 30%, transparent 78%)',
        }} />
      <CornerCrosshairs inset={18} />
      {header}
      {desktop ? (
        <div className="relative grid min-h-[100svh] grid-cols-12 items-center gap-8 px-[max(56px,calc((100%_-_1380px)/2_+_56px))] pb-14 pt-28">
          <div className="nx-rise col-span-6 max-w-[560px]">
            <p className="font-mono text-xs font-black tracking-[0.3em]" style={{ color: tokens.accentText }}>{t.kicker}</p>
            <AutoFitText as="h1" maxLines={2} minPx={40} hardFloor
              className="mt-5 text-[80px] font-black leading-[1.08] tracking-tight">
              {t.headlineA}<br />
              <span style={{ color: tokens.accentText }}>{t.headlineB}</span>
            </AutoFitText>
            <p className="mt-6 max-w-[520px] text-[17px] leading-relaxed" style={{ color: tokens.mutedText }}>{t.sub}</p>
            <button type="button" onClick={() => scrollTo('devices')}
              className="sp-tap sp-focus mt-8 inline-flex h-[52px] items-center px-8 font-mono text-sm font-black tracking-widest"
              style={{
                background: tokens.accentStrong, color: tokens.accentInk,
                clipPath: 'polygon(14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%,0 14px)',
              }}>
              {t.shop}
            </button>
            {/* Hotspot detail card */}
            <div className="mt-10 max-w-md p-5" style={{ border: `1px solid ${tokens.hairlineStrong}`, background: CARD }}>
              <p className="font-mono text-[11px] font-black tracking-widest" style={{ color: tokens.accentText }}>
                0{hot + 1} / 03
              </p>
              <h2 className="mt-1 text-xl font-black">{t.hotspots[hot][0]}</h2>
              <p className="mt-1 text-sm leading-relaxed" style={{ color: tokens.mutedText }}>{t.hotspots[hot][1]}</p>
            </div>
          </div>
          <div className="relative col-span-6">
            <ClipFrame variant="octagon" surface={CARD} glow>
              <div className="nx-sweep relative" data-decorative-pseudo style={{ aspectRatio: '4/3.6' }}>
                <SmartStoreImage src={HERO_IMG} alt={storeName} className="h-full w-full object-cover" />
                {[[24, 30], [62, 52], [40, 74]].map(([x, y], i) => (
                  <button key={i} type="button" onClick={() => setHot(i)}
                    aria-pressed={hot === i} aria-label={t.hotspots[i][0]}
                    className="sp-tap sp-focus nx-hot absolute z-[3] grid place-items-center rounded-full font-mono text-sm font-black"
                    style={{
                      left: `${x}%`, top: `${y}%`, transform: 'translate(-50%,-50%)',
                      background: hot === i ? tokens.accentStrong : CARD,
                      color: hot === i ? tokens.accentInk : tokens.accentText,
                      border: `1px solid ${tokens.accentStrong}`,
                    }}>
                    {i + 1}
                  </button>
                ))}
              </div>
            </ClipFrame>
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-[100svh] flex-col px-5 pb-40 pt-[76px]">
          <p className="nx-rise font-mono text-xs font-black tracking-[0.28em]" style={{ color: tokens.accentText }}>{t.kicker}</p>
          <AutoFitText as="h1" maxLines={2} minPx={28} hardFloor
            className="nx-rise mt-3 text-[44px] font-black leading-[1.12]">
            {t.headlineA} <span style={{ color: tokens.accentText }}>{t.headlineB}</span>
          </AutoFitText>
          <p className="mt-3 line-clamp-2 text-[15px] leading-relaxed" style={{ color: tokens.mutedText }}>{t.sub}</p>
          <button type="button" onClick={() => scrollTo('devices')}
            className="sp-tap sp-focus mt-4 inline-flex h-[46px] items-center self-start px-7 font-mono text-sm font-black tracking-widest"
            style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
            {t.shop}
          </button>
          <div className="nx-rise mt-6">
            <ClipFrame variant="octagon" surface={CARD} glow>
              <div className="relative" style={{ aspectRatio: '4/3.4' }}>
                <SmartStoreImage src={HERO_IMG} alt={storeName} className="h-full w-full object-cover" />
                <CornerCrosshairs inset={10} />
              </div>
            </ClipFrame>
          </div>
          {/* Numbered spec chips -> detail card */}
          <div className="mt-5 flex gap-2" role="tablist" aria-label={t.bento}>
            {t.hotspots.map(([h], i) => (
              <button key={h} type="button" role="tab" aria-selected={hot === i}
                onClick={() => setHot(i)}
                className="sp-tap sp-focus flex-1 px-2 font-mono text-sm font-black"
                style={{
                  background: hot === i ? tokens.accentStrong : CARD,
                  color: hot === i ? tokens.accentInk : tokens.accentText,
                  border: `1px solid ${tokens.hairlineStrong}`,
                  clipPath: 'polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px)',
                }}>
                0{i + 1}
              </button>
            ))}
          </div>
          <div className="mt-3 p-4" style={{ border: `1px solid ${tokens.hairlineStrong}`, background: CARD }}>
            <h2 className="font-black">{t.hotspots[hot][0]}</h2>
            <p className="mt-1 text-sm leading-relaxed" style={{ color: tokens.mutedText }}>{t.hotspots[hot][1]}</p>
          </div>
        </div>
      )}
    </section>
  );

  if (firstFoldOnly) {
    return (
      <div dir={dir} lang={lang} data-special-template="nexus"
        className="sp-root relative overflow-hidden"
        style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
        <style>{CSS}</style>{hero}
      </div>
    );
  }

  return (
    <div ref={rootRef} dir={dir} lang={lang} data-special-template="nexus"
      className="sp-root relative overflow-x-clip"
      style={{ background: BG, color: INK, ...specialAccentVars(tokens) } as React.CSSProperties}>
      <style>{CSS}</style>
      {hero}
      {desktop ? (
        <VerticalIndexRail activeId={chapter} onSelect={scrollTo}
          items={ids.map((id, i) => ({ id, label: t.chapters[i] }))} />
      ) : null}

      {/* Bento spec grid + scroll spec bars */}
      <section ref={specRef} data-nx-section="specs" className={`py-16 ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))]' : 'px-5'}`}>
        <h2 className={`font-mono font-black tracking-wide ${desktop ? 'text-[40px]' : 'text-[28px]'}`}>{t.bento}</h2>
        <div className={`mt-8 grid gap-4 ${desktop ? 'grid-cols-4' : 'grid-cols-2'}`}>
          {t.bars.map(([label, v]) => (
            <div key={label as string} className="p-5" style={{ border: `1px solid ${tokens.hairline}`, background: CARD }}>
              <p className="font-mono text-[11px] font-black tracking-widest" style={{ color: tokens.mutedText }}>{label}</p>
              <p className="mt-2 font-mono text-4xl font-black tabular-nums" style={{ color: tokens.accentText }}>
                {v}<span className="text-base">/100</span>
              </p>
              <div className="mt-3 h-1.5 w-full" style={{ background: tokens.hairline }} role="img"
                aria-label={`${label}: ${v}/100`}>
                <div className="h-full" style={{
                  width: `${barWidth(v as number)}%`, background: tokens.accentStrong,
                  transition: reduced ? 'none' : 'width .3s ease',
                }} />
              </div>
            </div>
          ))}
        </div>
        {/* Accordion spec sheets */}
        <div className="mt-8 space-y-3">
          {t.accordions.map(([h, b], i) => (
            <div key={h} style={{ border: `1px solid ${tokens.hairline}`, background: CARD }}>
              <button type="button" onClick={() => setOpenAcc(openAcc === i ? -1 : i)}
                aria-expanded={openAcc === i}
                className="sp-tap sp-focus flex w-full items-center justify-between px-5 py-3 text-start font-black">
                <span><span className="font-mono" style={{ color: tokens.accentText }}>0{i + 1}</span> — {h}</span>
                <ChevronDown size={18} style={{
                  transform: openAcc === i ? 'rotate(180deg)' : undefined,
                  transition: reduced ? 'none' : 'transform .25s ease',
                }} />
              </button>
              {openAcc === i ? (
                <p className="px-5 pb-5 text-sm leading-relaxed" style={{ color: tokens.mutedText }}>{b}</p>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      <section data-nx-section="devices" className={`py-16 ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))]' : 'px-5'}`}>
        <h2 className={`font-black ${desktop ? 'text-[42px]' : 'text-[28px]'}`}>{t.pieces}</h2>
        <div className="mt-7 flex flex-wrap gap-2" role="tablist" aria-label={t.pieces}>
          {categories.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={activeFilter === c}
              onClick={() => setFilter(c)}
              className="sp-tap sp-focus px-5 font-mono text-sm font-black"
              style={{
                background: activeFilter === c ? tokens.accentStrong : CARD,
                color: activeFilter === c ? tokens.accentInk : INK,
                border: `1px solid ${tokens.hairlineStrong}`,
                clipPath: 'polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px)',
              }}>
              {c === 'ALL' ? t.all : c}
            </button>
          ))}
        </div>
        <div className={`mt-10 grid gap-6 ${desktop ? 'grid-cols-4' : 'grid-cols-1'}`}>
          {shown.map(card)}
        </div>
      </section>

      <footer className={`pt-8 text-center ${desktop ? 'px-[max(56px,calc((100%_-_1380px)/2_+_56px))] pb-16' : 'px-5 pb-40'}`}>
        <p className="mx-auto min-w-0 max-w-full truncate font-mono text-xl font-black tracking-widest">{storeName}</p>
        <p className="mt-2 text-sm" style={{ color: tokens.mutedText }}>{t.footer}</p>
        <div className="mt-8 flex justify-center"><SketchBadge /></div>
      </footer>

      {/* Sticky bottom price + buy bar (mobile) */}
      {!desktop && featured ? (
        <div className="fixed inset-x-0 z-[60] flex items-center gap-3 px-5 py-3"
          style={{
            bottom: 0, background: `color-mix(in srgb, ${CARD} 88%, transparent)`,
            backdropFilter: 'blur(14px)', borderTop: `1px solid ${tokens.hairlineStrong}`,
            paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
          }}>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-black">{featured.name}</p>
            <p className="font-mono text-sm font-black tabular-nums" style={{ color: tokens.accentText }}>
              {formatPrice(featured.price)}
            </p>
          </div>
          <button type="button" onClick={() => commerce.openQuickAdd(featured)}
            className="sp-tap sp-focus shrink-0 px-6 py-3 font-mono text-sm font-black"
            style={{
              background: tokens.accentStrong, color: tokens.accentInk,
              clipPath: 'polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px)',
            }}>
            {t.addToCart}
          </button>
          <button type="button" onClick={commerce.cartCount > 0 ? commerce.openCart : () => scrollTo('devices')} aria-label={commerce.cartCount > 0 ? t.cart : t.browse}
            className="sp-tap sp-focus relative grid shrink-0 place-items-center rounded-full"
            style={{ border: `1px solid ${tokens.hairlineStrong}` }}>
            <ShoppingBag size={19} />
            {commerce.cartCount ? (
              <span className="absolute -top-1 -end-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-black"
                style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                {commerce.cartCount}
              </span>) : null}
          </button>
        </div>
      ) : null}
      {commerce.sheets}
    </div>
  );
};
