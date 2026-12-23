// DiyaDualTrack — DIYA / ضِياء (architectural lighting)
// Side Rail + Dual-Track Split.
//
// Desktop: 3-zone viewport lock (76px Side Rail | Sticky Track A |
// scrollable Track B), 100dvh, overflow hidden. Mobile: sticky 54px
// header + 37dvh sticky showcase banner + scrollable catalog, COD /
// cart as 86dvh bottom sheets. Layout is an explicit prop — NEVER
// matchMedia / window.innerWidth.
//
// Data: DIYA_CONFIG (templateFeatures.ts) matched to products by
// productId; prices come from the products prop (EGP). Kelvin is a
// variant passed as the cart `size` param ('2700K' / '4000K'), never
// a price change. COD is cash_on_delivery via onCodSubmit only;
// InstaPay + Vodafone Cash are untouched. No navigation: showcase,
// COD takeover, cart and spec sheet all render in place.

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import type { CSSProperties } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Compass,
  Home,
  Lightbulb,
  Menu,
  Minus,
  Plus,
  Ruler,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Sun,
  Sunrise,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import {
  DIYA_CONFIG,
  codShipping,
  qtyOptionTotal,
  type BundleResult,
  type QtyOption,
} from '../templateFeatures';
import type {
  CodFields,
  CodOrder,
  CodSubmitResult,
} from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y, validateCheckoutFields } from './checkoutFieldA11y';
import { CountUp } from './CountUp';
import { useShippingSettings } from './shippingSettingsContext';

import { SmartStoreImage } from './SmartStoreImage';
export interface DiyaDualTrackProps {
  products: CustomProduct[];
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  layout: 'desktop' | 'mobile';
  cart: CartItem[];
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void;
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveFromCart: (index: number) => void;
  bundleResult: BundleResult;
  cartSubtotal: number;
  shippingFee: number;
  grandTotal: number;
  freeShipThreshold?: number;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
  storeName: string;
  onBackToHome?: () => void;
}

type TrackMode = 'showcase' | 'cod' | 'cart';
type RailTab = 'explore' | 'light' | 'search' | 'dims';

const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];

// Preferred native tab order only — rendered tabs derive from the
// actual resolved products (Task A zero empty grids).
const FILTERS = ['الكل', 'الأباجورات', 'النجف المعلق', 'أباليك الحائط', 'قطع منزلية'];

const KELVIN_LABEL: Record<number, string> = {
  2700: '2700K دافئ',
  4000: '4000K نهاري',
};

const DIYA_QTY_OPTIONS: QtyOption[] = [
  { qty: 1 },
  { qty: 2, saveAmount: DIYA_CONFIG.bundleSave, freeShip: true },
];

const fixtureById = (id: string) =>
  DIYA_CONFIG.fixtures.find((f) => f.productId === id);

const REVIEWS = [
  {
    text: 'إضاءة هادئة غيّرت شكل الصالة تماماً، والنحاس المصقول شكله أرقى بكتير من الصور.',
    name: 'أحمد م.',
    product: 'نجفة هالة المعلقة',
  },
  {
    text: 'التبديل بين الدافئ والنهاري فرق معايا في المذاكرة بالليل، والتغليف وصل سليم 100%.',
    name: 'سارة خ.',
    product: 'أباجورة قمر الرخامية',
  },
  {
    text: 'طلبت قطعتين لغرفة النوم ووصلني شحن مؤمّن مجاناً، والتركيب كان سهل وواضح.',
    name: 'محمود ع.',
    product: 'نجفة مدار الخطية',
  },
];

export const DiyaDualTrack: React.FC<DiyaDualTrackProps> = ({
  products,
  accent,
  onAccText,
  formatPrice,
  layout,
  cart,
  onAddToCart,
  onUpdateQty,
  onRemoveFromCart,
  bundleResult,
  cartSubtotal,
  shippingFee,
  grandTotal,
  freeShipThreshold,
  onCodSubmit,
  storeName,
  onBackToHome,
}) => {
  const { st } = useStoreLanguage();
  const fmt = (n: number) => formatPrice(n);
  const freeShipAt = freeShipThreshold ?? DIYA_CONFIG.freeShipThreshold;

  const fixtures = useMemo(
    () =>
      DIYA_CONFIG.fixtures
        .map((f) => products.find((p) => p.id === f.productId))
        .filter((p): p is CustomProduct => Boolean(p)),
    [products],
  );
  const defaultActive = products.find((p) => p.id === 'diya-1') ?? fixtures[0] ?? products[0];
  const [activeId, setActiveId] = useState<string>(defaultActive?.id ?? '');
  const active = products.find((p) => p.id === activeId) ?? defaultActive;
  const activeFixture = active ? fixtureById(active.id) : undefined;

  const [kelvin, setKelvin] = useState<2700 | 4000>(2700);
  const [dimmer, setDimmer] = useState(85);
  const [blueprint, setBlueprint] = useState(false);
  const [mode, setMode] = useState<TrackMode>('showcase');
  const [railTab, setRailTab] = useState<RailTab>('explore');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('الكل');
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const pinRef = useRef<{ id: string; scrollTop: number } | null>(null);
  const [sheet, setSheet] = useState<'none' | 'cod' | 'cart'>('none');
  const [leaving, setLeaving] = useState(false);
  const [curtainDir, setCurtainDir] = useState<1 | -1>(1);
  const [bounce, setBounce] = useState(false);
  const [codDoneId, setCodDoneId] = useState<string | null>(null);

  const trackBRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const savedScrollRef = useRef(0);
  const switchTimer = useRef<number | null>(null);
  const spyTimer = useRef<number | null>(null);
  const bounceTimer = useRef<number | null>(null);
  const prevQtyRef = useRef(0);

  const cartQty = useMemo(() => cart.reduce((s, l) => s + l.quantity, 0), [cart]);
  const cartCountLabel = String(cartQty).padStart(2, '0');

  // Micro-bounce on the rail / header cart pill whenever the count grows.
  useEffect(() => {
    if (cartQty > prevQtyRef.current) {
      setBounce(true);
      if (bounceTimer.current) window.clearTimeout(bounceTimer.current);
      bounceTimer.current = window.setTimeout(() => setBounce(false), 450);
    }
    prevQtyRef.current = cartQty;
  }, [cartQty]);

  useEffect(
    () => () => {
      if (switchTimer.current) window.clearTimeout(switchTimer.current);
      if (spyTimer.current) window.clearTimeout(spyTimer.current);
      if (bounceTimer.current) window.clearTimeout(bounceTimer.current);
    },
    [],
  );

  // ---- product switching (140ms outgoing fade-up, then direction-aware
  // curtain reveal + counter-scale on the incoming panel) ----
  const selectProduct = useCallback(
    (id: string, pin = false) => {
      if (id === activeId) {
        if (pin) {
          pinRef.current = {
            id,
            scrollTop: trackBRef.current?.scrollTop ?? 0,
          };
          setPinnedId(id);
        }
        return;
      }
      const orderOf = (pid: string) => {
        const fi = DIYA_CONFIG.fixtures.findIndex((f) => f.productId === pid);
        return fi >= 0 ? fi : 100 + products.findIndex((p) => p.id === pid);
      };
      setCurtainDir(orderOf(id) >= orderOf(activeId) ? 1 : -1);
      setLeaving(true);
      if (switchTimer.current) window.clearTimeout(switchTimer.current);
      switchTimer.current = window.setTimeout(() => {
        setActiveId(id);
        setLeaving(false);
        if (pin) {
          pinRef.current = {
            id,
            scrollTop: trackBRef.current?.scrollTop ?? 0,
          };
          setPinnedId(id);
        }
      }, 140);
    },
    [activeId, products],
  );

  // ---- scroll-spy: Track B (root) observes fixture cards; debounced 90ms.
  // A pinned card wins until Track B scrolls >220px away from the pin. ----
  useEffect(() => {
    if (layout !== 'desktop' || mode !== 'showcase') return;
    const root = trackBRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const spy = (entries: IntersectionObserverEntry[]) => {
      if (pinRef.current) return;
      const visible = entries.filter((e) => e.isIntersecting);
      if (visible.length === 0) return;
      const best = visible.sort(
        (a, b) => b.intersectionRatio - a.intersectionRatio,
      )[0];
      const id = (best.target as HTMLElement).dataset.pid;
      if (!id || id === activeId) return;
      if (spyTimer.current) window.clearTimeout(spyTimer.current);
      spyTimer.current = window.setTimeout(() => selectProduct(id), 90);
    };
    const io = new IntersectionObserver(spy, {
      root,
      rootMargin: '-32% 0px -48% 0px',
      threshold: 0.25,
    });
    cardRefs.current.forEach((el, id) => {
      if (fixtureById(id)) io.observe(el);
    });
    return () => io.disconnect();
  }, [layout, mode, filter, activeId, selectProduct]);

  const onTrackBScroll = () => {
    const el = trackBRef.current;
    if (!el) return;
    if (pinRef.current && Math.abs(el.scrollTop - pinRef.current.scrollTop) > 220) {
      pinRef.current = null;
      setPinnedId(null);
    }
  };

  const scrollTrackBTo = (y: number) => {
    trackBRef.current?.scrollTo({ top: y, behavior: 'smooth' });
  };

  const openCod = () => {
    setCodDoneId(null);
    if (layout === 'desktop') {
      savedScrollRef.current = trackBRef.current?.scrollTop ?? 0;
      setMode('cod');
    } else {
      setSheet('cod');
    }
  };

  const openCart = () => {
    if (layout === 'desktop') setMode('cart');
    else setSheet('cart');
  };

  const backToShowcase = () => {
    setCodDoneId(null);
    if (layout === 'desktop') {
      setMode('showcase');
      requestAnimationFrame(() => {
        if (trackBRef.current) {
          trackBRef.current.scrollTop = savedScrollRef.current;
        }
      });
    } else {
      setSheet('none');
    }
  };

  const addActiveToCart = (qty = 1) => {
    if (!active) return;
    for (let i = 0; i < qty; i++) {
      onAddToCart(active, `${kelvin}K`);
    }
  };

  const { tabs: filterTabs, active: activeFilter } = useMemo(
    () =>
      deriveActiveCategories(products, {
        selected: filter,
        preferredOrder: FILTERS,
      }),
    [products, filter],
  );
  const filtered = useMemo(
    () => filterByActiveCategory(products, activeFilter),
    [products, activeFilter],
  );

  const searchResults = useMemo(() => {
    const q = query.trim();
    if (!q) return fixtures;
    return fixtures.filter(
      (p) =>
        p.name.includes(q) ||
        p.category.includes(q) ||
        (fixtureById(p.id)?.nameEn ?? '').toLowerCase().includes(q.toLowerCase()),
    );
  }, [query, fixtures]);

  // Cmd+K / Ctrl+K opens search; Escape closes overlays.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        setRailTab('search');
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        if (sheet !== 'none') setSheet('none');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);

  const dimmerAlpha = dimmer / 100;
  const glowVars = {
    '--dimmer-alpha': String(dimmerAlpha),
    '--lamp-brightness': String(dimmerAlpha),
  } as CSSProperties;

  // ============================ shared panels ============================

  const kelvinPill = (
    <div
      className="diya-kelvin-pill"
      role="group"
      aria-label="درجة حرارة الإضاءة"
    >
      <span
        className="diya-glow-dot"
        style={{
          backgroundColor: kelvin === 2700 ? '#FFB46B' : '#DCEBFF',
          boxShadow:
            kelvin === 2700
              ? '0 0 10px 2px rgba(255,180,107,0.9)'
              : '0 0 10px 2px rgba(220,235,255,0.9)',
        }}
      />
      <button
        type="button"
        className={kelvin === 2700 ? 'diya-kelvin-on' : ''}
        onClick={() => setKelvin(2700)}
      >
        <Sunrise className="diya-ic-sm" />
        2700K دافئ
      </button>
      <button
        type="button"
        className={kelvin === 4000 ? 'diya-kelvin-on' : ''}
        onClick={() => setKelvin(4000)}
      >
        <Sun className="diya-ic-sm" />
        4000K نهاري
      </button>
      <label className="diya-dimmer">
        <Sun className="diya-ic-sm" />
        <input
          type="range"
          min={15}
          max={100}
          value={dimmer}
          onChange={(e) => setDimmer(Number(e.target.value))}
          aria-label="شدة الإضاءة"
        />
        <span>{dimmer}%</span>
      </label>
    </div>
  );

  const codPanel = active ? (
    <CodPanel
      product={active}
      fixture={activeFixture}
      kelvin={kelvin}
      accent={accent}
      onAccText={onAccText}
      formatPrice={fmt}
      freeShipThreshold={freeShipAt}
      onCodSubmit={onCodSubmit}
      doneId={codDoneId}
      onDone={setCodDoneId}
      onBack={backToShowcase}
    />
  ) : null;

  const cartPanel = (
    <CartPanel
      cart={cart}
      bundleResult={bundleResult}
      cartSubtotal={cartSubtotal}
      shippingFee={shippingFee}
      grandTotal={grandTotal}
      freeShipThreshold={freeShipAt}
      accent={accent}
      onAccText={onAccText}
      formatPrice={fmt}
      onUpdateQty={onUpdateQty}
      onRemoveFromCart={onRemoveFromCart}
      onCheckout={openCod}
      onBack={backToShowcase}
    />
  );

  const searchOverlay = searchOpen ? (
    <div
      className="diya-search-overlay"
      role="dialog"
      aria-label={st('بحث في القطع')}
      onClick={() => setSearchOpen(false)}
    >
      <div
        className="diya-search-box"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="diya-search-input-row">
          <Search className="diya-ic" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن نجفة، أباجورة، أبليك…"
            aria-label={st('ابحث في القطع')}
          />
          <kbd>⌘K</kbd>
          <button type="button" onClick={() => setSearchOpen(false)} aria-label={st('إغلاق البحث')}>
            <X className="diya-ic" />
          </button>
        </div>
        <div className="diya-search-results">
          {searchResults.length === 0 && (
            <p className="diya-search-empty">لا توجد قطعة مطابقة — جرّب «هالة» أو «قمر».</p>
          )}
          {searchResults.map((p) => {
            const f = fixtureById(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className="diya-search-row"
                onClick={() => {
                  selectProduct(p.id, true);
                  setSearchOpen(false);
                  setQuery('');
                }}
              >
                <SmartStoreImage src={p.imageUrl} alt="" />
                <span className="diya-search-row-text">
                  <strong>{p.name}</strong>
                  <small>
                    {f?.nameEn} • {p.category} • {fmt(p.price)}
                  </small>
                </span>
                <span className="diya-search-row-idx">{f?.index ?? ''}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  ) : null;

  // ============================ MOBILE ============================
  if (layout === 'mobile') {
    return (
      <div className="@container diya-root diya-mobile" style={glowVars}>
        <style>{DIYASTYLE}</style>
        <header className="diya-m-header">
          <button
            type="button"
            onClick={onBackToHome}
            aria-label="القائمة الرئيسية"
            className="diya-m-icon-btn"
          >
            <Menu className="diya-ic" />
          </button>
          <MerchantLogoMark size={34} />
          <button type="button" className="diya-m-wordmark" data-paradigm-wordmark onClick={onBackToHome}>
            ضِياء <span>// DIYA</span>
          </button>
          <span className="diya-m-header-spacer" />
          <button
            type="button"
            onClick={() => {
              setSearchOpen(true);
              setRailTab('search');
            }}
            aria-label={st('بحث')}
            className="diya-m-icon-btn"
          >
            <Search className="diya-ic" />
          </button>
          <button
            type="button"
            onClick={openCart}
            aria-label={st('السلة')}
            className={`diya-m-cart-pill ${bounce ? 'diya-bounce' : ''}`}
            style={{ backgroundColor: accent, color: onAccText }}
          >
            <ShoppingBag className="diya-ic-sm" />
            [{cartCountLabel}]
          </button>
        </header>

        {/* Sticky showcase banner — 37dvh */}
        {active && (
          <section className="diya-m-banner" style={glowVars}>
            <div className="diya-stage-photo-wrap">
              <SmartStoreImage
                key={active.id}
                src={active.imageUrl}
                alt={active.name}
                className="diya-stage-photo"
                style={{
                  filter: `brightness(${0.55 + dimmerAlpha * 0.45})`,
                }}
              />
              <div
                className={`diya-glow diya-glow-warm ${kelvin === 2700 ? 'diya-glow-on' : ''}`}
                style={{ opacity: kelvin === 2700 ? dimmerAlpha : 0 }}
              />
              <div
                className={`diya-glow diya-glow-cool ${kelvin === 4000 ? 'diya-glow-on' : ''}`}
                style={{ opacity: kelvin === 4000 ? dimmerAlpha : 0 }}
              />
              <div
                className="diya-kelvin-filter"
                style={{
                  backgroundColor:
                    kelvin === 2700
                      ? `rgba(255,176,102,${0.16 * dimmerAlpha})`
                      : `rgba(190,220,255,${0.12 * dimmerAlpha})`,
                }}
              />
            </div>
            <div className="diya-m-banner-top">
              <div className="diya-m-kelvin">{kelvinPill}</div>
            </div>
            <div className="diya-m-banner-bottom">
              <p className="diya-m-banner-dim">
                {activeFixture
                  ? `${activeFixture.diameter} • ${activeFixture.drop}`
                  : (active.features?.slice(0, 2).join(' • ') ?? '')}
              </p>
              <div className="diya-m-banner-row">
                <div>
                  <p className="diya-m-banner-idx">
                    {activeFixture ? activeFixture.index : 'قطعة منزلية'}
                  </p>
                  <h2>{active.name}</h2>
                </div>
                <p className="diya-m-banner-price">
                  <CountUp value={active.price} format={fmt} />
                </p>
              </div>
              <button
                type="button"
                className="diya-cta"
                style={{ backgroundColor: accent, color: onAccText }}
                onClick={openCod}
              >
                اطلب الآن — الدفع عند الاستلام
              </button>
            </div>
          </section>
        )}

        {/* Scrollable catalog */}
        <main className="diya-m-catalog">
          <div className="diya-intro">
            <p className="diya-intro-eyebrow">كوليكشن 2026 • 08 قطع معمارية</p>
            <h2>إضاءة تصنع هدوء المكان</h2>
            <p className="diya-intro-sub">
              نحاس مصقول يدوياً، زجاج أوبال، ودرجة حرارة إضاءة تتبدل بين
              الدافئ والنهاري — اختر القطعة، واضغط عليها لتظهر في المعاينة
              بالأعلى.
            </p>
          </div>
          <div className="diya-filter-bar">
            {filterTabs.map((f) => (
              <button
                key={f}
                type="button"
                className={`diya-filter-pill ${activeFilter === f ? 'diya-filter-on' : ''}`}
                style={
                  activeFilter === f
                    ? { backgroundColor: accent, color: onAccText }
                    : undefined
                }
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>
          <div className="diya-grid">
            {filtered.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                fixture={fixtureById(p.id)}
                isActive={p.id === activeId}
                isPinned={p.id === pinnedId}
                accent={accent}
                onAccText={onAccText}
                formatPrice={fmt}
                onSelect={(id) => selectProduct(id, true)}
                onQuickAdd={(prod) => onAddToCart(prod, `${kelvin}K`)}
                registerRef={(el) => {
                  if (el) cardRefs.current.set(p.id, el);
                  else cardRefs.current.delete(p.id);
                }}
              />
            ))}
          </div>
          <ReviewsBlock accent={accent} />
          <footer className="diya-footer">
            <p className="diya-footer-word">ضِياء // DIYA</p>
            <p>{storeName} — الدفع عند الاستلام • شحن مؤمّن • ضمان 3 سنوات</p>
            <p>جميع الحقوق محفوظة © 2026 {storeName}</p>
          </footer>
        </main>

        {/* Bottom sheets — COD + cart, 86dvh, pinned sticky footer */}
        {sheet !== 'none' && (
          <div className="diya-sheet-overlay" onClick={backToShowcase}>
            <div
              className="diya-sheet"
              role="dialog"
              aria-label={sheet === 'cod' ? 'طلب سريع' : 'سلة التسوق'}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="diya-sheet-handle" />
              <div className="diya-sheet-body">
                {sheet === 'cod' ? codPanel : cartPanel}
              </div>
            </div>
          </div>
        )}
        {searchOverlay}
      </div>
    );
  }

  // ============================ DESKTOP ============================
  const railItems: { id: RailTab; label: string; icon: React.ReactNode }[] = [
    { id: 'explore', label: 'استكشف', icon: <Compass className="diya-ic" /> },
    { id: 'light', label: 'إضاءة', icon: <Lightbulb className="diya-ic" /> },
    { id: 'search', label: 'بحث', icon: <Search className="diya-ic" /> },
    { id: 'dims', label: 'أبعاد', icon: <Ruler className="diya-ic" /> },
  ];
  const railActiveIdx = Math.max(
    0,
    railItems.findIndex((r) => r.id === railTab),
  );

  const handleRail = (id: RailTab) => {
    if (id === 'search') {
      setRailTab('search');
      setSearchOpen(true);
      return;
    }
    if (id === 'dims') {
      setBlueprint((b) => !b);
      setRailTab('dims');
      return;
    }
    setRailTab(id);
    if (id === 'explore') scrollTrackBTo(0);
    if (id === 'light') {
      const grid = trackBRef.current?.querySelector<HTMLElement>('.diya-grid');
      if (grid && trackBRef.current) {
        scrollTrackBTo(grid.offsetTop - 80);
      }
    }
  };

  return (
    <div className="@container diya-root diya-desktop" style={glowVars}>
      <style>{DIYASTYLE}</style>

      {/* ZONE 1 — fixed vertical Side Rail, 76px */}
      <aside className="diya-rail" aria-label="الشريط الجانبي">
        <MerchantLogoMark size={36} />
        <button
          type="button"
          className="diya-rail-wordmark" data-paradigm-wordmark
          onClick={onBackToHome}
          aria-label={storeName}
        >
          ضِياء // DIYA
        </button>
        <nav className="diya-rail-nav">
          <span
            className="diya-rail-indicator"
            style={{ transform: `translateY(${railActiveIdx * 64}px)` }}
          />
          {railItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`diya-rail-item ${railTab === item.id ? 'diya-rail-on' : ''}`}
              onClick={() => handleRail(item.id)}
              aria-pressed={railTab === item.id}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="diya-rail-bottom">
          {onBackToHome && (
            <button
              type="button"
              className="diya-rail-home"
              onClick={onBackToHome}
              aria-label="العودة للرئيسية"
            >
              <Home className="diya-ic" />
            </button>
          )}
          <button
            type="button"
            className={`diya-rail-cart ${bounce ? 'diya-bounce' : ''}`}
            style={{ backgroundColor: accent, color: onAccText }}
            onClick={openCart}
            aria-label={`${st('السلة')} — ${cartQty} ${st('قطعة')}`}
          >
            <ShoppingBag className="diya-ic" />
            <span>[{cartCountLabel}]</span>
          </button>
        </div>
      </aside>

      {/* ZONE 2 — Sticky Track A, tri-state, never navigates */}
      <section
        className="diya-track-a"
        aria-label="معاينة القطعة"
        style={glowVars}
      >
        {mode === 'showcase' && active && (
          <div className={`diya-stage ${leaving ? 'diya-stage-leaving' : ''}`}>
            <div className="diya-stage-topbar">
              <div
                className="diya-segmented"
                role="group"
                aria-label="وضع المعاينة"
              >
                <button
                  type="button"
                  className={!blueprint ? 'diya-seg-on' : ''}
                  onClick={() => setBlueprint(false)}
                >
                  في المكان
                </button>
                <button
                  type="button"
                  className={blueprint ? 'diya-seg-on' : ''}
                  onClick={() => setBlueprint(true)}
                >
                  مخطط الأبعاد
                </button>
              </div>
              {kelvinPill}
            </div>

            <div
              key={active.id}
              className={`diya-stage-photo-zone diya-curtain-${curtainDir === 1 ? 'f' : 'b'}`}
            >
              <div className="diya-stage-photo-wrap">
                <SmartStoreImage
                  src={active.imageUrl}
                  alt={active.name}
                  className="diya-stage-photo diya-counter-scale"
                  style={{
                    filter: `brightness(${0.55 + dimmerAlpha * 0.45})`,
                  }}
                />
                <div
                  className="diya-glow diya-glow-warm"
                  style={{ opacity: kelvin === 2700 ? dimmerAlpha : 0 }}
                />
                <div
                  className="diya-glow diya-glow-cool"
                  style={{ opacity: kelvin === 4000 ? dimmerAlpha : 0 }}
                />
                <div
                  className="diya-kelvin-filter"
                  style={{
                    backgroundColor:
                      kelvin === 2700
                        ? `rgba(255,176,102,${0.16 * dimmerAlpha})`
                        : `rgba(190,220,255,${0.12 * dimmerAlpha})`,
                  }}
                />
                {blueprint && activeFixture && (
                  <CadOverlay fixture={activeFixture} />
                )}
              </div>
            </div>

            <div className="diya-stage-info" key={`info-${active.id}`}>
              <p className="diya-stagger diya-stagger-1 diya-info-index">
                {activeFixture ? activeFixture.index : 'قطعة منزلية'}
                {' — '}
                {activeFixture?.nameEn ?? active.category}
              </p>
              <h2 className="diya-stagger diya-stagger-2">{active.name}</h2>
              <p className="diya-stagger diya-stagger-3 diya-info-specs">
                {activeFixture
                  ? `${activeFixture.diameter} • ${activeFixture.drop} • ${activeFixture.watts} • ${activeFixture.cri}`
                  : (active.features?.join(' • ') ?? active.description ?? '')}
              </p>
              <p className="diya-stagger diya-stagger-3 diya-info-kelvin">
                {KELVIN_LABEL[kelvin]} • سطوع {dimmer}%
              </p>
              <div className="diya-stagger diya-stagger-4 diya-info-price-row">
                <span className="diya-info-price">
                  <CountUp value={active.price} format={fmt} />
                </span>
                {active.originalPrice && active.originalPrice > active.price && (
                  <span className="diya-info-was">{fmt(active.originalPrice)}</span>
                )}
                <span className="diya-info-rating">
                  <Star className="diya-ic-sm diya-star" />
                  {active.rating ?? 4.8} ({active.reviewsCount ?? 0})
                </span>
              </div>
              <div className="diya-stagger diya-stagger-4 diya-info-actions">
                <button
                  type="button"
                  className="diya-cta"
                  style={{ backgroundColor: accent, color: onAccText }}
                  onClick={openCod}
                >
                  اطلب الآن — الدفع عند الاستلام
                </button>
                <button
                  type="button"
                  className="diya-ghost-btn"
                  onClick={() => addActiveToCart(1)}
                >
                  <ShoppingBag className="diya-ic-sm" />
                  أضف للسلة
                </button>
              </div>
            </div>
          </div>
        )}

        {mode === 'cod' && (
          <div className="diya-track-a-cod">{codPanel}</div>
        )}
        {mode === 'cart' && (
          <div className="diya-track-a-cart">{cartPanel}</div>
        )}
      </section>

      {/* ZONE 3 — independent scrollable Track B */}
      <section className="diya-track-b-wrap">
        <div
          ref={trackBRef}
          className="diya-track-b"
          onScroll={onTrackBScroll}
        >
          {mode === 'showcase' ? (
            <>
              <div className="diya-intro">
                <p className="diya-intro-eyebrow">كوليكشن 2026 • 08 قطع معمارية</p>
                <h2>إضاءة تصنع هدوء المكان</h2>
                <p className="diya-intro-sub">
                  نحاس مصقول يدوياً، زجاج أوبال، ودرجة حرارة إضاءة تتبدل
                  بين الدافئ والنهاري. مرّر لاستكشاف القطع — المعاينة
                  على اليسار تتبع تمريرك.
                </p>
              </div>
              <div className="diya-filter-bar">
                {filterTabs.map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`diya-filter-pill ${activeFilter === f ? 'diya-filter-on' : ''}`}
                    style={
                      activeFilter === f
                        ? { backgroundColor: accent, color: onAccText }
                        : undefined
                    }
                    onClick={() => setFilter(f)}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <div className="diya-grid">
                {filtered.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    fixture={fixtureById(p.id)}
                    isActive={p.id === activeId}
                    isPinned={p.id === pinnedId}
                    accent={accent}
                    onAccText={onAccText}
                    formatPrice={fmt}
                    onSelect={(id) => selectProduct(id, true)}
                    onQuickAdd={(prod) => onAddToCart(prod, `${kelvin}K`)}
                    registerRef={(el) => {
                      if (el) cardRefs.current.set(p.id, el);
                      else cardRefs.current.delete(p.id);
                    }}
                  />
                ))}
              </div>
              <ReviewsBlock accent={accent} />
              <footer className="diya-footer">
                <p className="diya-footer-word">ضِياء // DIYA</p>
                <p>{storeName} — الدفع عند الاستلام • شحن مؤمّن • ضمان 3 سنوات</p>
                <p>جميع الحقوق محفوظة © 2026 {storeName}</p>
              </footer>
            </>
          ) : (
            active && (
              <SpecSheet
                product={active}
                fixture={activeFixture}
                accent={accent}
                onAccText={onAccText}
                formatPrice={fmt}
                onBack={backToShowcase}
              />
            )
          )}
        </div>
      </section>
      {searchOverlay}
    </div>
  );
};

// ============================ subcomponents ============================

const ProductCard: React.FC<{
  product: CustomProduct;
  fixture?: { index: string; nameEn: string };
  isActive: boolean;
  isPinned: boolean;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  onSelect: (id: string) => void;
  onQuickAdd: (p: CustomProduct) => void;
  registerRef: (el: HTMLDivElement | null) => void;
}> = ({
  product,
  fixture,
  isActive,
  isPinned,
  accent,
  onAccText,
  formatPrice,
  onSelect,
  onQuickAdd,
  registerRef,
}) => (
  <article
    ref={registerRef}
    data-pid={product.id}
    className={`diya-card ${isActive ? 'diya-card-active' : ''}`}
    onClick={() => onSelect(product.id)}
    role="button"
    tabIndex={0}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(product.id);
      }
    }}
    aria-label={product.name}
  >
    <div className="diya-card-photo">
      <SmartStoreImage src={product.imageUrl} alt={product.name} loading="lazy" />
      {isActive && (
        <span className="diya-card-badge" style={{ backgroundColor: accent, color: onAccText }}>
          ● معروض الآن
        </span>
      )}
      {isPinned && !isActive && <span className="diya-card-pin">مثبّتة</span>}
      {product.badge && !isActive && !isPinned && (
        <span className="diya-card-tag">{product.badge}</span>
      )}
    </div>
    <div className="diya-card-body">
      <p className="diya-card-idx">{fixture ? fixture.index : product.category}</p>
      <h3>{product.name}</h3>
      <p className="diya-card-cat">
        {product.category}
        {product.rating ? ` • ★ ${product.rating}` : ''}
      </p>
      <div className="diya-card-row">
        <span className="diya-card-price">
          {formatPrice(product.price)}
          {product.originalPrice && product.originalPrice > product.price && (
            <s>{formatPrice(product.originalPrice)}</s>
          )}
        </span>
        <button
          type="button"
          className="diya-quick-add"
          style={{ backgroundColor: accent, color: onAccText }}
          onClick={(e) => {
            e.stopPropagation();
            onQuickAdd(product);
          }}
          aria-label={`أضف ${product.name} للسلة`}
        >
          <Plus className="diya-ic-sm" />
          أضف
        </button>
      </div>
    </div>
  </article>
);

const CadOverlay: React.FC<{
  fixture: NonNullable<ReturnType<typeof fixtureById>>;
}> = ({ fixture }) => (
  <svg
    className="diya-cad"
    viewBox="0 0 400 300"
    preserveAspectRatio="xMidYMid meet"
    aria-hidden="true"
  >
    <g
      fill="none"
      stroke="#F4F2EE"
      strokeWidth="1.2"
      strokeDasharray="100"
      className="diya-cad-lines"
    >
      <path pathLength={100} d="M200 30 V150" />
      <path pathLength={100} d="M120 150 H280" />
      <circle pathLength={100} cx="200" cy="170" r="62" />
      <path pathLength={100} d="M60 260 H340" />
      <path pathLength={100} d="M60 252 V268 M340 252 V268" />
    </g>
    <g fill="#D96B27" fontSize="11" fontWeight="700" fontFamily="Cairo, sans-serif">
      <text x="208" y="96" textAnchor="start">{fixture.drop}</text>
      <text x="200" y="176" textAnchor="middle">{fixture.diameter}</text>
      <text x="200" y="282" textAnchor="middle">
        {fixture.cri} • {fixture.watts}
      </text>
    </g>
  </svg>
);

const ReviewsBlock: React.FC<{ accent: string }> = ({ accent }) => (
  <section className="diya-reviews">
    <h3>قالوا عن ضِياء</h3>
    <div className="diya-reviews-grid">
      {REVIEWS.map((r) => (
        <blockquote key={r.name} className="diya-review">
          <span className="diya-review-stars" style={{ color: accent }}>
            <Star className="diya-ic-sm diya-star" />
            <Star className="diya-ic-sm diya-star" />
            <Star className="diya-ic-sm diya-star" />
            <Star className="diya-ic-sm diya-star" />
            <Star className="diya-ic-sm diya-star" />
          </span>
          <p>“{r.text}”</p>
          <footer>
            <strong>{r.name}</strong>
            <span>{r.product}</span>
          </footer>
        </blockquote>
      ))}
    </div>
  </section>
);

const SpecSheet: React.FC<{
  product: CustomProduct;
  fixture?: NonNullable<ReturnType<typeof fixtureById>>;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  onBack: () => void;
}> = ({ product, fixture, accent, onAccText, formatPrice, onBack }) => (
  <div className="diya-spec">
    <button type="button" className="diya-back" onClick={onBack}>
      <ArrowLeft className="diya-ic-sm" />
      العودة للمعاينة
    </button>
    <p className="diya-intro-eyebrow">المواصفات الكاملة</p>
    <h2>{product.name}</h2>
    <p className="diya-spec-price">{formatPrice(product.price)}</p>
    <div className="diya-spec-gallery">
      <div className="diya-spec-shot">
        <SmartStoreImage
          src={product.imageUrl}
          alt={`${product.name} — لقطة مقربة`}
          style={{ objectPosition: 'center 28%' }}
        />
      </div>
      <div className="diya-spec-shot">
        <SmartStoreImage
          src={product.imageUrl}
          alt={`${product.name} — في المكان`}
          style={{ objectPosition: 'center 72%' }}
        />
      </div>
    </div>
    <table className="diya-spec-table">
      <tbody>
        {(fixture?.specs ??
          (product.features ?? []).map((f) => ({ label: 'مواصفة', value: f }))).map(
          (row, i) => (
            <tr key={`${row.label}-${i}`}>
              <th scope="row">{row.label}</th>
              <td>{row.value}</td>
            </tr>
          ),
        )}
      </tbody>
    </table>
    <div className="diya-guarantees">
      {(fixture?.guarantees ?? ['لمبة LED مرفقة', 'تغليف ضد الكسر', 'ضمان 3 سنوات']).map(
        (g) => (
          <span key={g} className="diya-guarantee">
            <ShieldCheck className="diya-ic-sm" />
            {g}
          </span>
        ),
      )}
    </div>
    <button
      type="button"
      className="diya-cta"
      style={{ backgroundColor: accent, color: onAccText }}
      onClick={onBack}
    >
      العودة للمعاينة
    </button>
  </div>
);

const CartPanel: React.FC<{
  cart: CartItem[];
  bundleResult: BundleResult;
  cartSubtotal: number;
  shippingFee: number;
  grandTotal: number;
  freeShipThreshold: number;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveFromCart: (index: number) => void;
  onCheckout: () => void;
  onBack: () => void;
}> = ({
  cart,
  bundleResult,
  cartSubtotal,
  shippingFee,
  grandTotal,
  freeShipThreshold,
  accent,
  onAccText,
  formatPrice,
  onUpdateQty,
  onRemoveFromCart,
  onCheckout,
  onBack,
}) => {
  const progress = Math.min(1, freeShipThreshold > 0 ? cartSubtotal / freeShipThreshold : 1);
  const remaining = Math.max(0, freeShipThreshold - cartSubtotal);
  return (
    <div className="diya-cart">
      <div className="diya-panel-head">
        <h3>سلة التسوق</h3>
        <button type="button" className="diya-back" onClick={onBack}>
          <ArrowLeft className="diya-ic-sm" />
          العودة للمعاينة
        </button>
      </div>
      <div className="diya-reward">
        <p>
          {remaining > 0
            ? `أضف ${formatPrice(remaining)} واحصل على شحن مؤمّن مجاني`
            : 'مبروك — شحنك المؤمّن مجاني'}
        </p>
        <div className="diya-reward-track">
          <span
            className="diya-reward-fill"
            style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: accent }}
          />
        </div>
      </div>
      {cart.length === 0 ? (
        <p className="diya-empty">سلتك فارغة — اختر قطعة من الكتالوج وابدأ الإضاءة.</p>
      ) : (
        <ul className="diya-cart-list">
          {cart.map((line, i) => (
            <li key={`${line.id}-${line.selectedSize ?? ''}-${i}`} className="diya-cart-line">
              <SmartStoreImage src={line.imageUrl} alt={line.name} />
              <div className="diya-cart-line-info">
                <strong>{line.name}</strong>
                {line.selectedSize && <small>الإضاءة: {line.selectedSize}</small>}
                <span>{formatPrice(line.price)}</span>
              </div>
              <div className="diya-stepper">
                <button
                  type="button"
                  onClick={() => onUpdateQty(i, 1)}
                  aria-label="زيادة الكمية"
                >
                  <Plus className="diya-ic-sm" />
                </button>
                <span>{line.quantity}</span>
                <button
                  type="button"
                  onClick={() => onUpdateQty(i, -1)}
                  aria-label="تقليل الكمية"
                >
                  <Minus className="diya-ic-sm" />
                </button>
              </div>
              <button
                type="button"
                className="diya-cart-remove"
                onClick={() => onRemoveFromCart(i)}
                aria-label={`حذف ${line.name}`}
              >
                <Trash2 className="diya-ic-sm" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="diya-totals">
        <div>
          <span>المجموع الفرعي</span>
          <span>{formatPrice(cartSubtotal)}</span>
        </div>
        {bundleResult.applied && bundleResult.discount > 0 && (
          <div className="diya-totals-discount">
            <span>{bundleResult.label ?? 'خصم الباقة'}</span>
            <span>− {formatPrice(bundleResult.discount)}</span>
          </div>
        )}
        <div>
          <span>الشحن المؤمّن</span>
          <span>{shippingFee === 0 ? 'مجاني' : formatPrice(shippingFee)}</span>
        </div>
        <div className="diya-totals-grand">
          <span>الإجمالي</span>
          <span>{formatPrice(grandTotal)}</span>
        </div>
      </div>
      <button
        type="button"
        className="diya-cta diya-sticky-cta"
        style={{ backgroundColor: accent, color: onAccText }}
        onClick={onCheckout}
        disabled={cart.length === 0}
      >
        إتمام الطلب — الدفع عند الاستلام
      </button>
    </div>
  );
};

// CodPanel — 1-step COD takeover for the active fixture. Reuses the
// CodQuickOrder contract exactly: CodFields { name, phone,
// governorate, address } + CodOrder { lines, total, discountNote }.
// The spec's extra "area" field is local state only and is folded
// into `address` on submit ("area — address") so the CodFields shape
// stays exact. Qty options mirror CodQuickOrder's qtyOptionTotal
// math (2 pieces = 2 × price − 400, free insured shipping); the
// split-line trick keeps lines summing exactly to the total.
const CodPanel: React.FC<{
  product: CustomProduct;
  fixture?: NonNullable<ReturnType<typeof fixtureById>>;
  kelvin: 2700 | 4000;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  freeShipThreshold: number;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
  doneId: string | null;
  onDone: (id: string | null) => void;
  onBack: () => void;
}> = ({
  product,
  fixture,
  kelvin,
  accent,
  onAccText,
  formatPrice,
  freeShipThreshold,
  onCodSubmit,
  doneId,
  onDone,
  onBack,
}) => {
  const [qtyIdx, setQtyIdx] = useState(0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(GOVERNORATES[0]);
  const { settings: merchantSettings } = useShippingSettings();
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const checkoutA11y = useCheckoutA11y();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const computed = useMemo(() => {
    const option = DIYA_QTY_OPTIONS[qtyIdx];
    const base = {
      product,
      size: `${kelvin}K`,
      color: '',
      qty: 1,
      unitPrice: product.price,
    };
    if (!option || option.qty <= 1) {
      const subtotal = product.price;
      const shipping = codShipping(subtotal, freeShipThreshold, false, { governorate, settings: merchantSettings });
      return {
        linesOut: [base],
        subtotal,
        shipping,
        total: subtotal + shipping,
        note: undefined as string | undefined,
      };
    }
    const total = qtyOptionTotal(product.price, option);
    const unitFloor = Math.floor(total / option.qty);
    const remainder = total - unitFloor * option.qty;
    const linesOut =
      remainder === 0
        ? [{ ...base, qty: option.qty, unitPrice: unitFloor }]
        : [
            { ...base, qty: remainder, unitPrice: unitFloor + 1 },
            { ...base, qty: option.qty - remainder, unitPrice: unitFloor },
          ];
    const shipping = codShipping(total, freeShipThreshold, option.freeShip ?? false, { governorate, settings: merchantSettings });
    return {
      linesOut,
      subtotal: total,
      shipping,
      total: total + shipping,
      note: `خصم باقة ${option.saveAmount ?? 0} ج.م + شحن مؤمّن مجاني`,
    };
  }, [qtyIdx, product, kelvin, freeShipThreshold, governorate, merchantSettings]);

  const validate = (): boolean => {
    // L3 shared bounds + Diya's stricter Egyptian-mobile rule.
    const next: Record<string, string> = {
      ...validateCheckoutFields({ name, phone, area, address }),
    } as Record<string, string>;
    const digits = phone.replace(/[\s-]/g, '');
    if (!/^01[0-9]{9}$/.test(digits))
      next.phone = 'رقم الموبايل لازم يبدأ بـ 01 ويكون 11 رقم';
    setErrors(next);
    checkoutA11y.setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !validate()) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await onCodSubmit(
        {
          name: name.trim(),
          phone: phone.replace(/[\s-]/g, ''),
          governorate,
          address: `${area.trim()} — ${address.trim()}`,
        },
        {
          lines: computed.linesOut,
          total: computed.total,
          discountNote: computed.note,
        },
      );
      if (res.ok && res.orderId) onDone(res.orderId);
      else setError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
    } catch {
      setError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  if (doneId) {
    return (
      <div className="diya-cod diya-receipt">
        <CheckCircle2 className="diya-receipt-icon" style={{ color: accent }} />
        <p className="diya-receipt-title">تم استلام طلبك بنجاح</p>
        <p className="diya-receipt-id">رقم الطلب: {doneId}</p>
        <div className="diya-receipt-lines">
          <div>
            <span>{product.name}</span>
            <span>{formatPrice(computed.subtotal)}</span>
          </div>
          <div>
            <span>الشحن المؤمّن</span>
            <span>{computed.shipping === 0 ? 'مجاني' : formatPrice(computed.shipping)}</span>
          </div>
          <div className="diya-receipt-total">
            <span>الإجمالي — الدفع عند الاستلام</span>
            <span>{formatPrice(computed.total)}</span>
          </div>
        </div>
        <p className="diya-receipt-note">
          هنتواصل معاك للتأكيد، وتقدر تعاين القطعة قبل ما تدفع.
        </p>
        <button
          type="button"
          className="diya-cta"
          style={{ backgroundColor: accent, color: onAccText }}
          onClick={onBack}
        >
          العودة للمعاينة
        </button>
      </div>
    );
  }

  return (
    <form className="diya-cod" onSubmit={submit} noValidate>
      <div className="diya-panel-head">
        <h3>طلب سريع — الدفع عند الاستلام</h3>
        <button type="button" className="diya-back" onClick={onBack}>
          <ArrowLeft className="diya-ic-sm" />
          العودة للمعاينة
        </button>
      </div>

      <div className="diya-cod-summary">
        <SmartStoreImage src={product.imageUrl} alt={product.name} />
        <div>
          <strong>{product.name}</strong>
          <small>
            {fixture?.index ?? product.category} • الإضاءة: {KELVIN_LABEL[kelvin]}
          </small>
          <span>{formatPrice(product.price)}</span>
        </div>
      </div>

      <div className="diya-bundle-cards">
        {DIYA_QTY_OPTIONS.map((opt, i) => {
          const total = qtyOptionTotal(product.price, opt);
          const was = product.price * opt.qty;
          const isQamar = product.id === 'diya-5';
          return (
            <button
              key={opt.qty}
              type="button"
              className={`diya-bundle-card ${qtyIdx === i ? 'diya-bundle-on' : ''}`}
              style={
                qtyIdx === i
                  ? { backgroundColor: accent, color: onAccText, borderColor: 'transparent' }
                  : undefined
              }
              onClick={() => setQtyIdx(i)}
              aria-pressed={qtyIdx === i}
            >
              <span className="diya-bundle-title">
                {opt.qty === 1
                  ? 'قطعة واحدة'
                  : isQamar
                    ? 'قطعتين — طقم غرفة النوم'
                    : 'قطعتين — وفّر أكثر'}
              </span>
              <span className="diya-bundle-sub">
                {opt.saveAmount
                  ? `وفّر ${opt.saveAmount} ج.م + شحن مؤمّن مجاني`
                  : 'شحن مؤمّن خلال 24–48 ساعة'}
              </span>
              <span className="diya-bundle-price">
                {formatPrice(total)}
                {total < was && <s>{formatPrice(was)}</s>}
              </span>
            </button>
          );
        })}
      </div>

      <div className="diya-form-grid">
        <label className="diya-field" {...checkoutA11y.labelProps('name')}>
          الاسم الكامل
          <input
            type="text"
            value={name} {...checkoutA11y.fieldProps('name', errors.name || undefined)} onBlur={(e) => setErrors((p) => ({ ...p, name: checkoutA11y.validateField('name', e.target.value) ?? '' }))}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((p) => ({ ...p, name: '' }));
            }}
            placeholder="ادخل اسمك بالكامل"
          />
          {errors.name && <small id={checkoutA11y.errorId('name')} role="alert" className="diya-field-err">{errors.name}</small>}
        </label>
        <label className="diya-field" {...checkoutA11y.labelProps('phone')}>
          رقم الموبايل / واتساب
          <input
            type="tel"
            dir="ltr"
            value={phone} {...checkoutA11y.fieldProps('phone', errors.phone || undefined)} onBlur={(e) => setErrors((p) => ({ ...p, phone: checkoutA11y.validateField('phone', e.target.value) ?? '' }))}
            onChange={(e) => {
              setPhone(e.target.value);
              if (errors.phone) setErrors((p) => ({ ...p, phone: '' }));
            }}
            placeholder="01xxxxxxxxx"
          />
          {errors.phone && <small id={checkoutA11y.errorId('phone')} role="alert" className="diya-field-err">{errors.phone}</small>}
        </label>
        <label className="diya-field" {...checkoutA11y.labelProps('governorate')}>
          المحافظة
          <SketchSelect id={checkoutA11y.fieldId('governorate')} dataAttributes={{ 'data-checkout-field': 'governorate' }}
            value={governorate}
            onChange={(v) => setGovernorate(v)}
            options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
            theme="light"
            aria-label="المحافظة"
            menuFontFamily="var(--store-font-family, inherit)"
            accentColor={accent}
          />
        </label>
        <label className="diya-field" {...checkoutA11y.labelProps('area')}>
          المنطقة / الحي
          <input
            type="text"
            value={area} {...checkoutA11y.fieldProps('area', errors.area || undefined)} onBlur={(e) => setErrors((p) => ({ ...p, area: checkoutA11y.validateField('area', e.target.value) ?? '' }))}
            onChange={(e) => {
              setArea(e.target.value);
              if (errors.area) setErrors((p) => ({ ...p, area: '' }));
            }}
            placeholder="مثال: مدينة نصر، الحي الثامن"
          />
          {errors.area && <small id={checkoutA11y.errorId('area')} role="alert" className="diya-field-err">{errors.area}</small>}
        </label>
        <label className="diya-field diya-field-wide" {...checkoutA11y.labelProps('address')}>
          العنوان بالتفصيل
          <input
            type="text"
            value={address} {...checkoutA11y.fieldProps('address', errors.address || undefined)} onBlur={(e) => setErrors((p) => ({ ...p, address: checkoutA11y.validateField('address', e.target.value) ?? '' }))}
            onChange={(e) => {
              setAddress(e.target.value);
              if (errors.address) setErrors((p) => ({ ...p, address: '' }));
            }}
            placeholder="اسم الشارع، رقم المبنى، الشقة"
          />
          {errors.address && <small id={checkoutA11y.errorId('address')} role="alert" className="diya-field-err">{errors.address}</small>}
        </label>
      </div>

      <div className="diya-trust">
        <span>
          <Truck className="diya-ic-sm" />
          شحن مؤمّن
        </span>
        <span>
          <ShieldCheck className="diya-ic-sm" />
          ضمان 3 سنوات
        </span>
        <span>
          <CheckCircle2 className="diya-ic-sm" />
          عاين قبل ما تدفع
        </span>
      </div>

      <div className="diya-cod-total">
        <span>
          الإجمالي {computed.shipping === 0 ? '— شحن مجاني' : `+ شحن ${formatPrice(computed.shipping)}`}
        </span>
        <span className="diya-cod-total-num">
          <CountUp value={computed.total} format={formatPrice} />
        </span>
      </div>
      {error && <p className="diya-form-error">{error}</p>}
      <button
        type="submit"
        className="diya-cta diya-sticky-cta"
        style={{ backgroundColor: accent, color: onAccText }}
        disabled={submitting || !codTurnstileReady}
      >
        {submitting
          ? 'جاري إرسال الطلب...'
          : `تأكيد الطلب الآن — ${formatPrice(computed.total)}`}
      </button>
      <p className="diya-cod-note">الدفع عند الاستلام فقط — لا دفع مسبق ولا تحويل.</p>
    </form>
  );
};

export default DiyaDualTrack;

// ---------------------------------------------------------------------------
// Component-scoped styles. All class names prefixed `diya-`. Logical
// properties (inset-inline-*, margin-inline-*, padding-inline-*) so
// RTL ↔ LTR never breaks. Hover only under (hover:hover) and
// (pointer:fine). Reduced motion respected. First screen renders at
// opacity 1 — no `reveal` class, no initial opacity-0.
// ---------------------------------------------------------------------------
const DIYASTYLE = `
.diya-root{font-family:'Cairo',sans-serif;--diya-bg:#F4F2EE;--diya-card:#FAF9F6;--diya-stage:#1A1917;--diya-ink:#141413;--diya-terra:#D96B27;--diya-hair:#D6D1C6;--diya-ivory:#F4F2EE;background:var(--diya-bg);color:var(--diya-ink);box-sizing:border-box}
.diya-root *{box-sizing:border-box}
.diya-root img{display:block;max-width:100%}
.diya-root button{font-family:inherit;cursor:pointer;border:none;background:none;color:inherit}
.diya-root input,.diya-root select,.diya-root .sketch-select-trigger{font-family:inherit}
.diya-ic{width:20px;height:20px}
.diya-ic-sm{width:15px;height:15px;flex-shrink:0}
.diya-star{fill:currentColor}
.diya-cta{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:13px 18px;border-radius:999px;font-weight:900;font-size:14px;line-height:1.2;transition:transform .15s ease,filter .2s ease}
.diya-cta:disabled{opacity:.5;cursor:not-allowed}
.diya-ghost-btn{display:inline-flex;align-items:center;gap:6px;padding:11px 16px;border-radius:999px;border:1px solid rgba(244,242,238,.35);color:var(--diya-ivory);font-weight:800;font-size:13px;transition:border-color .2s ease,background .2s ease}
.diya-back{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:800;opacity:.75;white-space:nowrap}
.diya-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px}
.diya-panel-head h3{font-size:17px;font-weight:900;margin:0;line-height:1.3}
.diya-kelvin-pill{display:flex;align-items:center;gap:6px;padding:5px 8px;border-radius:999px;background:rgba(244,242,238,.1);border:1px solid rgba(244,242,238,.16);backdrop-filter:blur(8px);color:var(--diya-ivory)}
.diya-kelvin-pill button{display:flex;align-items:center;gap:4px;padding:6px 9px;border-radius:999px;font-size:11px;font-weight:800;color:rgba(244,242,238,.75);white-space:nowrap;transition:background .2s ease,color .2s ease}
.diya-kelvin-pill button.diya-kelvin-on{background:var(--diya-ivory);color:var(--diya-stage)}
.diya-glow-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0;transition:background .34s ease,box-shadow .34s ease}
.diya-dimmer{display:flex;align-items:center;gap:5px;padding-inline-start:6px;border-inline-start:1px solid rgba(244,242,238,.2);font-size:11px;font-weight:800;white-space:nowrap}
.diya-dimmer input[type=range]{width:74px;accent-color:var(--diya-terra);cursor:pointer}
/* ---- desktop 3-zone lock ---- */
.diya-desktop{display:grid;grid-template-columns:76px minmax(0,1fr) minmax(0,1fr);height:100dvh;overflow:hidden}
.diya-rail{height:100dvh;background:var(--diya-bg);border-inline-end:1px solid var(--diya-hair);display:flex;flex-direction:column;align-items:center;padding:14px 0 12px;gap:10px;overflow:hidden}
.diya-rail-wordmark{writing-mode:vertical-rl;transform:rotate(180deg);font-weight:900;font-size:15px;letter-spacing:.08em;color:var(--diya-ink);white-space:nowrap;padding:6px 0}
.diya-rail-nav{position:relative;flex:1;display:flex;flex-direction:column;justify-content:center;gap:0}
.diya-rail-indicator{position:absolute;inset-inline-start:-13px;top:16px;width:2px;height:32px;background:var(--diya-terra);border-radius:2px;transition:transform .25s ease}
.diya-rail-item{width:64px;height:64px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:10px;font-weight:800;color:rgba(20,20,19,.55);border-radius:12px;transition:color .2s ease,background .2s ease}
.diya-rail-item.diya-rail-on{color:var(--diya-terra);background:rgba(217,107,39,.08)}
.diya-rail-bottom{display:flex;flex-direction:column;align-items:center;gap:8px}
.diya-rail-home{width:40px;height:40px;display:flex;align-items:center;justify-content:center;border:1px solid var(--diya-hair);border-radius:12px;color:rgba(20,20,19,.65)}
.diya-rail-cart{width:52px;min-height:52px;padding:8px 4px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:14px;font-size:11px;font-weight:900}
.diya-track-a{height:100dvh;overflow:hidden;background:var(--diya-stage);color:var(--diya-ivory);position:relative;background-image:linear-gradient(rgba(244,242,238,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(244,242,238,.045) 1px,transparent 1px);background-size:48px 48px}
.diya-stage{height:100%;display:flex;flex-direction:column;padding:16px 20px 20px;gap:12px;transition:opacity .14s ease,transform .14s ease}
.diya-stage-leaving{opacity:0;transform:translateY(-8px)}
.diya-stage-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.diya-segmented{display:flex;padding:4px;border-radius:999px;background:rgba(244,242,238,.1);border:1px solid rgba(244,242,238,.16)}
.diya-segmented button{padding:7px 13px;border-radius:999px;font-size:12px;font-weight:800;color:rgba(244,242,238,.7);transition:background .2s ease,color .2s ease}
.diya-segmented button.diya-seg-on{background:var(--diya-ivory);color:var(--diya-stage)}
.diya-stage-photo-zone{flex:1;min-height:0;border-radius:20px;overflow:hidden;position:relative}
.diya-stage-photo-zone.diya-curtain-f{animation:diya-curtain-f .48s ease both}
.diya-stage-photo-zone.diya-curtain-b{animation:diya-curtain-b .48s ease both}
.diya-stage-photo-wrap{position:absolute;inset:0;overflow:hidden;background:#242220}
.diya-stage-photo{width:100%;height:100%;object-fit:cover;transition:filter .34s ease}
.diya-counter-scale{animation:diya-counter-scale .48s ease both}
.diya-glow{position:absolute;inset:0;pointer-events:none;transition:opacity .34s ease}
.diya-glow-warm{background:radial-gradient(ellipse 70% 55% at 50% 38%,rgba(255,176,102,.55),rgba(255,140,60,.18) 55%,transparent 78%)}
.diya-glow-cool{background:radial-gradient(ellipse 70% 55% at 50% 38%,rgba(220,235,255,.5),rgba(160,200,255,.16) 55%,transparent 78%)}
.diya-kelvin-filter{position:absolute;inset:0;pointer-events:none;transition:background-color .34s ease}
.diya-cad{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.diya-cad-lines path,.diya-cad-lines circle{stroke-dashoffset:100;animation:diya-draw .9s ease forwards}
.diya-cad-lines path:nth-child(2){animation-delay:.12s}.diya-cad-lines circle{animation-delay:.36s}.diya-cad-lines path:nth-child(4){animation-delay:.48s}.diya-cad-lines path:nth-child(5){animation-delay:.6s}
.diya-stage-info{background:rgba(244,242,238,.07);border:1px solid rgba(244,242,238,.14);border-radius:18px;padding:14px 16px;backdrop-filter:blur(10px)}
.diya-info-index{font-family:ui-monospace,monospace;font-size:11px;letter-spacing:.14em;color:var(--diya-terra);font-weight:800;margin:0 0 4px}
.diya-stage-info h2{font-size:21px;font-weight:900;margin:0 0 4px;line-height:1.3}
.diya-info-specs{font-size:12px;font-weight:700;color:rgba(244,242,238,.75);margin:0}
.diya-info-kelvin{font-size:11px;font-weight:800;color:rgba(244,242,238,.6);margin:4px 0 0}
.diya-info-price-row{display:flex;align-items:baseline;gap:10px;margin:10px 0 12px;flex-wrap:wrap}
.diya-info-price{font-size:24px;font-weight:900}
.diya-info-was{font-size:13px;font-weight:700;opacity:.55;text-decoration:line-through}
.diya-info-rating{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:800;color:#FFB46B}
.diya-info-actions{display:flex;gap:10px;align-items:stretch}
.diya-info-actions .diya-cta{flex:1}
.diya-stagger{animation:diya-fade-up .5s ease both}
.diya-stagger-1{animation-delay:.16s}.diya-stagger-2{animation-delay:.26s}.diya-stagger-3{animation-delay:.36s}.diya-stagger-4{animation-delay:.46s}
.diya-track-a-cod,.diya-track-a-cart{height:100%;overflow-y:auto;background:var(--diya-bg);color:var(--diya-ink);padding:18px 20px 24px;animation:diya-curtain-down .48s ease both}
.diya-track-b-wrap{min-width:0;height:100dvh;overflow:hidden}
.diya-track-b{height:100%;overflow-y:auto;padding:22px 22px 30px;scrollbar-width:thin}
/* ---- Track B shared ---- */
.diya-intro{margin-bottom:14px}
.diya-intro-eyebrow{font-size:11px;font-weight:900;letter-spacing:.16em;color:var(--diya-terra);margin:0 0 6px}
.diya-intro h2{font-size:clamp(29px,3.4cqw,44px);font-weight:900;line-height:1.25;margin:0 0 6px}
.diya-intro-sub{font-size:13px;line-height:1.8;color:rgba(20,20,19,.65);margin:0;max-width:52ch}
.diya-filter-bar{position:sticky;top:-22px;z-index:5;display:flex;gap:8px;overflow-x:auto;padding:10px 2px;background:var(--diya-bg);scrollbar-width:none}
.diya-filter-bar::-webkit-scrollbar{display:none}
.diya-filter-pill{flex-shrink:0;padding:8px 14px;border-radius:999px;border:1px solid var(--diya-hair);background:var(--diya-card);font-size:12px;font-weight:800;transition:background .2s ease,color .2s ease,border-color .2s ease;white-space:nowrap}
.diya-filter-pill.diya-filter-on{border-color:transparent}
.diya-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.diya-card{background:var(--diya-card);border:1.5px solid var(--diya-hair);border-radius:18px;overflow:hidden;cursor:pointer;transition:border-color .2s ease,box-shadow .2s ease,transform .2s ease}
.diya-card-active{border:2px solid var(--diya-terra);box-shadow:0 8px 24px rgba(217,107,39,.14)}
.diya-card-photo{position:relative;aspect-ratio:4/3;overflow:hidden;background:#E9E6DF}
.diya-card-photo img{width:100%;height:100%;object-fit:cover;transition:transform .3s ease}
.diya-card-badge{position:absolute;top:10px;inset-inline-start:10px;max-width:calc(100% - 20px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:5px 9px;border-radius:999px;font-size:10px;font-weight:900}
.diya-card-pin{position:absolute;top:10px;inset-inline-start:10px;padding:5px 9px;border-radius:999px;background:var(--diya-stage);color:var(--diya-ivory);font-size:10px;font-weight:900}
.diya-card-tag{position:absolute;top:10px;inset-inline-end:10px;max-width:calc(100% - 20px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:5px 9px;border-radius:999px;background:rgba(26,25,23,.75);color:var(--diya-ivory);font-size:10px;font-weight:800}
.diya-card-body{padding:12px 13px 13px}
.diya-card-idx{font-family:ui-monospace,monospace;font-size:10px;letter-spacing:.12em;color:var(--diya-terra);font-weight:800;margin:0 0 3px}
.diya-card-body h3{font-size:14px;font-weight:900;line-height:1.4;margin:0 0 2px}
.diya-card-cat{font-size:11px;font-weight:700;color:rgba(20,20,19,.55);margin:0 0 9px}
.diya-card-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.diya-card-price{font-size:15px;font-weight:900}
.diya-card-price s{font-size:11px;font-weight:700;opacity:.5;margin-inline-start:5px}
.diya-quick-add{display:inline-flex;align-items:center;gap:4px;padding:7px 12px;border-radius:999px;font-size:12px;font-weight:900}
.diya-reviews{margin-top:26px}
.diya-reviews h3{font-size:18px;font-weight:900;margin:0 0 12px}
.diya-reviews-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.diya-review{background:var(--diya-card);border:1px solid var(--diya-hair);border-radius:16px;padding:14px;margin:0}
.diya-review-stars{display:flex;gap:2px;margin-bottom:8px}
.diya-review p{font-size:12.5px;line-height:1.8;font-weight:700;margin:0 0 10px}
.diya-review footer{display:flex;flex-direction:column;gap:1px}
.diya-review footer strong{font-size:12px}
.diya-review footer span{font-size:11px;color:rgba(20,20,19,.55);font-weight:700}
.diya-footer{margin-top:28px;padding-top:18px;border-top:1px solid var(--diya-hair);text-align:center}
.diya-footer-word{font-weight:900;font-size:16px;letter-spacing:.08em;margin:0 0 6px}
.diya-footer p{font-size:11px;font-weight:700;color:rgba(20,20,19,.55);margin:2px 0}
/* ---- spec sheet (Track B, COD mode) ---- */
.diya-spec{animation:diya-fade-in .3s ease both;padding-bottom:8px}
.diya-spec h2{font-size:22px;font-weight:900;margin:8px 0 2px;line-height:1.3}
.diya-spec-price{font-size:18px;font-weight:900;color:var(--diya-terra);margin:0 0 14px}
.diya-spec-gallery{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px}
.diya-spec-shot{aspect-ratio:4/5;border-radius:16px;overflow:hidden;background:#E9E6DF}
.diya-spec-shot img{width:100%;height:100%;object-fit:cover;transition:transform .35s ease}
.diya-spec-table{width:100%;border-collapse:collapse;margin-bottom:16px}
.diya-spec-table th,.diya-spec-table td{padding:11px 4px;border-bottom:1px solid var(--diya-hair);text-align:start;font-size:13px}
.diya-spec-table th{font-weight:800;color:rgba(20,20,19,.6);width:42%}
.diya-spec-table td{font-weight:800}
.diya-guarantees{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px}
.diya-guarantee{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border:1px solid var(--diya-hair);border-radius:999px;background:var(--diya-card);font-size:12px;font-weight:800}
/* ---- COD panel ---- */
.diya-cod{display:flex;flex-direction:column;gap:14px}
.diya-cod-summary{display:flex;gap:12px;align-items:center;background:var(--diya-card);border:1px solid var(--diya-hair);border-radius:16px;padding:10px}
.diya-cod-summary img{width:72px;height:72px;object-fit:cover;border-radius:12px;flex-shrink:0}
.diya-cod-summary div{display:flex;flex-direction:column;gap:2px;min-width:0}
.diya-cod-summary strong{font-size:14px;line-height:1.4}
.diya-cod-summary small{font-size:11px;font-weight:700;color:rgba(20,20,19,.6)}
.diya-cod-summary span{font-size:15px;font-weight:900;color:var(--diya-terra)}
.diya-bundle-cards{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.diya-bundle-card{display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:start;padding:12px;border-radius:16px;border:1.5px solid var(--diya-hair);background:var(--diya-card);transition:border-color .2s ease,background .2s ease}
.diya-bundle-card.diya-bundle-on{border-color:transparent}
.diya-bundle-title{font-size:13px;font-weight:900;line-height:1.4}
.diya-bundle-sub{font-size:11px;font-weight:700;opacity:.75;line-height:1.5}
.diya-bundle-price{font-size:16px;font-weight:900;margin-top:4px}
.diya-bundle-price s{font-size:12px;font-weight:700;opacity:.55;margin-inline-start:6px}
.diya-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.diya-field{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:800}
.diya-field-wide{grid-column:1/-1}
.diya-field input,.diya-field select,.diya-field .sketch-select-trigger{width:100%;padding:11px 12px;border-radius:12px;border:1px solid var(--diya-hair);background:var(--diya-card);font-size:16px;font-weight:700;color:var(--diya-ink)}
.diya-field input:focus,.diya-field select:focus,.diya-field .sketch-select-trigger:focus{outline:2px solid var(--diya-terra);outline-offset:1px;border-color:transparent}
.diya-field-err{font-size:11px;font-weight:800;color:#B3261E}
.diya-trust{display:flex;flex-wrap:wrap;gap:8px}
.diya-trust span{display:inline-flex;align-items:center;gap:6px;padding:7px 11px;border-radius:999px;background:rgba(217,107,39,.09);color:var(--diya-terra);font-size:11px;font-weight:900}
.diya-cod-total{display:flex;align-items:center;justify-content:space-between;padding:12px 4px 0;border-top:1px solid var(--diya-hair);font-size:13px;font-weight:800}
.diya-cod-total-num{font-size:21px;font-weight:900}
.diya-form-error{font-size:12px;font-weight:900;color:#B3261E;margin:0}
.diya-cod-note{text-align:center;font-size:11px;font-weight:700;color:rgba(20,20,19,.55);margin:0}
.diya-receipt{align-items:center;text-align:center;padding-top:26px}
.diya-receipt-icon{width:56px;height:56px;animation:diya-pop .45s ease both}
.diya-receipt-title{font-size:20px;font-weight:900;margin:0}
.diya-receipt-id{font-size:13px;font-weight:800;color:rgba(20,20,19,.65);margin:0}
.diya-receipt-lines{width:100%;background:var(--diya-card);border:1px solid var(--diya-hair);border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:8px}
.diya-receipt-lines>div{display:flex;justify-content:space-between;gap:10px;font-size:13px;font-weight:800}
.diya-receipt-total{border-top:1px solid var(--diya-hair);padding-top:8px;font-size:14px;font-weight:900}
.diya-receipt-note{font-size:12px;font-weight:700;color:rgba(20,20,19,.6);margin:0}
/* ---- cart panel ---- */
.diya-cart{display:flex;flex-direction:column;gap:14px}
.diya-reward{background:var(--diya-card);border:1px solid var(--diya-hair);border-radius:14px;padding:11px 13px}
.diya-reward p{font-size:12px;font-weight:800;margin:0 0 8px}
.diya-reward-track{height:7px;border-radius:99px;background:rgba(20,20,19,.1);overflow:hidden}
.diya-reward-fill{display:block;height:100%;border-radius:99px;transition:width .45s ease}
.diya-empty{font-size:13px;font-weight:700;color:rgba(20,20,19,.6);text-align:center;padding:22px 0}
.diya-cart-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.diya-cart-line{display:flex;align-items:center;gap:10px;background:var(--diya-card);border:1px solid var(--diya-hair);border-radius:14px;padding:9px}
.diya-cart-line img{width:56px;height:56px;object-fit:cover;border-radius:10px;flex-shrink:0}
.diya-cart-line-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.diya-cart-line-info strong{font-size:12.5px;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.diya-cart-line-info small{font-size:11px;font-weight:700;color:rgba(20,20,19,.55)}
.diya-cart-line-info span{font-size:13px;font-weight:900}
.diya-stepper{display:flex;align-items:center;gap:2px;border:1px solid var(--diya-hair);border-radius:999px;padding:2px}
.diya-stepper button{width:26px;height:26px;display:flex;align-items:center;justify-content:center;border-radius:50%}
.diya-stepper span{min-width:20px;text-align:center;font-size:13px;font-weight:900}
.diya-cart-remove{color:#B3261E;padding:6px}
.diya-totals{display:flex;flex-direction:column;gap:7px;padding-top:12px;border-top:1px solid var(--diya-hair)}
.diya-totals>div{display:flex;justify-content:space-between;font-size:13px;font-weight:800}
.diya-totals-discount{color:var(--diya-terra)}
.diya-totals-grand{font-size:15px;font-weight:900;padding-top:6px;border-top:1px dashed var(--diya-hair)}
.diya-sticky-cta{position:sticky;bottom:0}
/* ---- search overlay ---- */
.diya-search-overlay{position:fixed;inset:0;z-index:60;background:rgba(20,20,19,.55);backdrop-filter:blur(3px);display:flex;justify-content:center;padding:12vh 16px 16px;align-items:flex-start}
.diya-search-box{width:100%;max-width:520px;background:var(--diya-card);border-radius:18px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.35);animation:diya-fade-in .2s ease both}
.diya-search-input-row{display:flex;align-items:center;gap:10px;padding:13px 14px;border-bottom:1px solid var(--diya-hair)}
.diya-search-input-row input{flex:1;border:none;background:none;font-size:16px;font-weight:700;color:var(--diya-ink);outline:none;min-width:0}
.diya-search-input-row kbd{font-size:11px;font-weight:800;border:1px solid var(--diya-hair);border-radius:6px;padding:2px 6px;color:rgba(20,20,19,.55)}
.diya-search-results{max-height:50vh;overflow-y:auto;padding:6px}
.diya-search-row{display:flex;align-items:center;gap:11px;width:100%;text-align:start;padding:8px;border-radius:12px}
.diya-search-row img{width:48px;height:48px;object-fit:cover;border-radius:10px;flex-shrink:0}
.diya-search-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.diya-search-row-text strong{font-size:13px;line-height:1.4}
.diya-search-row-text small{font-size:11px;font-weight:700;color:rgba(20,20,19,.55)}
.diya-search-row-idx{font-family:ui-monospace,monospace;font-size:11px;font-weight:800;color:var(--diya-terra)}
.diya-search-empty{font-size:13px;font-weight:700;color:rgba(20,20,19,.6);text-align:center;padding:18px 8px;margin:0}
/* ---- mobile ---- */
.diya-mobile{display:block;height:100dvh;overflow-y:auto;overflow-x:hidden}
.diya-m-header{position:sticky;top:0;z-index:30;height:54px;display:flex;align-items:center;gap:8px;padding:0 12px;background:var(--diya-bg);border-bottom:1px solid var(--diya-hair)}
.diya-m-icon-btn{width:38px;height:38px;display:flex;align-items:center;justify-content:center;border-radius:12px;flex-shrink:0}
.diya-m-wordmark{font-weight:900;font-size:17px;letter-spacing:.04em}
.diya-m-wordmark span{font-size:11px;letter-spacing:.12em;color:var(--diya-terra)}
.diya-m-header-spacer{flex:1}
.diya-m-cart-pill{display:inline-flex;align-items:center;gap:5px;padding:8px 12px;border-radius:999px;font-size:12px;font-weight:900;flex-shrink:0}
.diya-m-banner{position:sticky;top:54px;z-index:20;height:37dvh;min-height:260px;background:var(--diya-stage);color:var(--diya-ivory);overflow:hidden;display:flex;flex-direction:column}
.diya-m-banner .diya-stage-photo-wrap{border-radius:0}
.diya-m-banner-top{position:absolute;top:0;inset-inline:0;padding:10px 12px;display:flex;justify-content:flex-end;z-index:2}
.diya-m-banner-top .diya-kelvin-pill{max-width:100%;overflow-x:auto;scrollbar-width:none}
.diya-m-banner-bottom{position:absolute;inset-inline:0;bottom:0;z-index:2;padding:12px 14px 14px;background:linear-gradient(to top,rgba(26,25,23,.88),rgba(26,25,23,.35) 70%,transparent)}
.diya-m-banner-dim{font-size:11px;font-weight:800;color:rgba(244,242,238,.75);margin:0 0 4px}
.diya-m-banner-row{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;margin-bottom:10px}
.diya-m-banner-idx{font-family:ui-monospace,monospace;font-size:10px;letter-spacing:.14em;color:#FFB46B;font-weight:800;margin:0 0 2px}
.diya-m-banner-row h2{font-size:17px;font-weight:900;line-height:1.3;margin:0}
.diya-m-banner-price{font-size:19px;font-weight:900;white-space:nowrap;margin:0}
.diya-m-catalog{padding:18px 14px 30px}
.diya-m-catalog .diya-intro h2{font-size:28px}
.diya-m-catalog .diya-filter-bar{top:54px}
.diya-m-catalog .diya-reviews-grid{grid-template-columns:1fr}
/* ---- bottom sheets ---- */
.diya-sheet-overlay{position:fixed;inset:0;z-index:50;background:rgba(20,20,19,.5);display:flex;align-items:flex-end}
.diya-sheet{width:100%;height:86dvh;background:var(--diya-bg);color:var(--diya-ink);border-radius:20px 20px 0 0;display:flex;flex-direction:column;animation:diya-sheet-up .32s ease both;overflow:hidden}
.diya-sheet-handle{width:44px;height:5px;border-radius:99px;background:var(--diya-hair);margin:10px auto 4px;flex-shrink:0}
.diya-sheet-body{flex:1;overflow-y:auto;padding:8px 16px 20px}
.diya-sheet-body .diya-sticky-cta{position:sticky;bottom:0}
/* ---- motion ---- */
.diya-bounce{animation:diya-bounce .45s ease}
@keyframes diya-bounce{0%{transform:scale(1)}35%{transform:scale(1.18)}70%{transform:scale(.94)}100%{transform:scale(1)}}
@keyframes diya-curtain-f{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes diya-curtain-b{from{clip-path:inset(0 0 0 100%)}to{clip-path:inset(0 0 0 0)}}
@keyframes diya-curtain-down{from{clip-path:inset(0 0 100% 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes diya-counter-scale{from{transform:scale(1.07)}to{transform:scale(1)}}
@keyframes diya-fade-up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
@keyframes diya-fade-in{from{opacity:0}to{opacity:1}}
@keyframes diya-draw{to{stroke-dashoffset:0}}
@keyframes diya-pop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes diya-sheet-up{from{transform:translateY(40px);opacity:.6}to{transform:translateY(0);opacity:1}}
@media (hover:hover) and (pointer:fine){
  .diya-card:hover{transform:scale(1.03);border-color:var(--diya-terra)}
  .diya-card:hover .diya-card-photo img{transform:scale(1.05)}
  .diya-spec-shot:hover img{transform:scale(1.04)}
  .diya-cta:hover{filter:brightness(1.07)}
  .diya-search-row:hover{background:rgba(20,20,19,.05)}
  .diya-rail-item:hover{color:var(--diya-ink)}
}
@media (prefers-reduced-motion:reduce){
  .diya-root *,.diya-root *::before,.diya-root *::after{animation-duration:.01ms !important;animation-delay:0ms !important;transition-duration:.01ms !important}
}
@container (max-width: 420px){
  .diya-form-grid{grid-template-columns:1fr}
  .diya-bundle-cards{grid-template-columns:1fr}
  .diya-dimmer input[type=range]{width:52px}
  .diya-m-banner-top .diya-kelvin-pill{font-size:10px}
}
`;
