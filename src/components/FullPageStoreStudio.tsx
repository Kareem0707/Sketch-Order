// Simplified Studio — rebuilt from scratch (2026-11-30).
//
// The old Studio (4922 lines, dark, 3 columns, 11-button top bar, embedded
// merchant admin, demo analytics, simulated checkout) was deleted by the
// owner's request and replaced with this single clean component:
//
// - Light website theme by default (cream paper, dotted background,
//   black hand-drawn borders, orange accents); a dark toggle exists.
// - Top bar with only the essential actions: back, template picker,
//   device toggle, theme toggle, Save, live preview, buy/deploy.
// - One customization panel (collapsible sections) + one live preview.
// - Every control actually works: template switching, section toggles,
//   accent colour, font, image uploads, product add/edit/delete, save +
//   debounced autosave with reload restore, live customer preview, cart.
// - No merchant admin inside (it lives in its own portal), no demo
//   analytics, no fake figures, no invented prices. All prices in EGP.
//
// Template data lives in ./studioData.ts — 182 templates: 37 sourced from real
// free Figma Community designs (CC BY 4.0) + 10 original Easy-Orders-style
// templates (neutral branding, no Figma credit shown) + 20 youth/restaurant
// originals + 115 from 10 marketplaces (69 free + 46 paid as style refs only).
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Heart,
  Eye,
  Feather,
  Image as ImageIcon,
  Layers,
  Minus,
  Monitor,
  Moon,
  Package,
  Palette,
  Pencil,
  Plus,
  Rocket,
  Save,
  Share2,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Sun,
  Tablet,
  Trash2,
  Upload,
  Flame,
  Undo2,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct, CustomStoreConfig, TemplateId } from '../types';
import {
  STUDIO_DRAFT_KEY,
  STUDIO_TEMPLATES,
  buildInitialStoreConfig,
  loadStudioDraft,
} from './studioData';
import type { EasyOrdersOptions, StudioTemplateMeta } from './studioData';

// Gallery crops (4 crops of the SAME photo) + payment text badges,
// shared by the live storefront and the Studio preview.
const EO_GALLERY_POSITIONS = ['center', 'top', 'bottom', 'left'] as const;
const getEoPaymentBadges = (t: TFunction): string[] => ['VISA', 'Mastercard', t('studio.001'), t('studio.002')];
// Benefit-strip icons, paired with eo.benefits labels by index.
const EO_BENEFIT_ICONS = [Eye, Feather, Sun, Sparkles] as const;

// Brand icons as inline SVG (lucide-react v1.x removed brand icons).
const FacebookIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M13.5 21.5v-7.2h2.4l.4-2.9h-2.8V9.5c0-.8.3-1.4 1.5-1.4h1.4V5.5c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.2H8v2.9h2.5v7.2h3z" />
  </svg>
);
const InstagramIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
  </svg>
);

import {
  COLOR_SCHEMES,
  getColorScheme,
  readSchemeIdFromDraft,
} from './studioColorSchemes';
import { playCashSound, playCheckmark, playClick, playPaperFlip } from '../utils/soundEffects';
import { isSupabaseConfigured } from '../lib/supabase';
import { loadTenantStore, saveTenantStore } from '../lib/storePersistence';
import { useLanguage, type TFunction } from '../i18n';
import { tplName, colorSchemeName, colorSchemeHint } from '../i18n/templateText';

// Compatibility re-exports: other components import these names from this
// file (TemplatesShowcasePage, HeroSection, OwnerAdminPage,
// ClientMerchantPortal, TemplateDualDeviceMockup, App). They now live in
// ./studioData.ts; re-exporting keeps every existing import working.
export {
  DEFAULT_CATEGORIES_MAP,
  DEFAULT_PRODUCTS_MAP,
  DEFAULT_TAGLINES_MAP,
  STUDIO_DRAFT_KEY,
  STUDIO_TEMPLATES,
  TEMPLATE_DOMAINS_MAP,
  TEMPLATE_NAMES_MAP,
  TEMPLATE_NICHES_MAP,
  TEMPLATE_TAGLINES_MAP,
  buildFallbackProducts,
  buildInitialStoreConfig,
  loadStudioDraft,
} from './studioData';
export type { StudioTemplateMeta } from './studioData';

interface FullPageStoreStudioProps {
  onBackToHome: () => void;
  onBuyAndDeploy: (config: CustomStoreConfig) => void;
  initialConfig?: CustomStoreConfig | null;
  initialTemplateId?: TemplateId;
  onOpenTemplatesPage?: () => void;
  // Declared for API compatibility with App.tsx, which still passes them.
  // They are intentionally NOT destructured: the Studio has its own
  // light/dark toggle, and destructuring unused props fails Vercel's
  // `tsc -b` build with TS6133.
  isDarkMode?: boolean;
  onToggleDarkMode?: () => void;
}

type FontId = 'marhey' | 'cairo' | 'alex' | 'tajawal';
type ViewportMode = 'mobile' | 'tablet' | 'desktop';
type PreviewScreen = 'home' | 'cart' | 'offers' | 'products' | 'about';

const FONT_FAMILIES: Record<FontId, string> = {
  marhey: "'Marhey', 'Cairo', sans-serif",
  cairo: "'Cairo', sans-serif",
  alex: "'Alexandria', 'Cairo', sans-serif",
  tajawal: "'Tajawal', 'Cairo', sans-serif",
};

const getFontOptions = (t: TFunction): { id: FontId; name: string }[] => [
  { id: 'marhey', name: t('studio.003') },
  { id: 'cairo', name: t('studio.004') },
  { id: 'alex', name: t('studio.005') },
  { id: 'tajawal', name: t('studio.006') },
];

const getAccentOptions = (t: TFunction): { name: string; hex: string }[] => [
  { name: t('studio.007'), hex: '#D9722B' },
  { name: t('studio.008'), hex: '#38BDF8' },
  { name: t('studio.009'), hex: '#0F172A' },
  { name: t('studio.010'), hex: '#10B981' },
  { name: t('studio.011'), hex: '#9333EA' },
  { name: t('studio.012'), hex: '#DC2626' },
];

type SectionKey = 'heroBanner' | 'categoriesBar' | 'bestSellers' | 'flashSale' | 'reviewsSection';
const getSectionDefs = (t: TFunction): { key: SectionKey; label: string; hint: string }[] => [
  { key: 'heroBanner', label: t('studio.013'), hint: t('studio.014') },
  { key: 'categoriesBar', label: t('studio.015'), hint: t('studio.016') },
  { key: 'bestSellers', label: t('studio.017'), hint: t('studio.018') },
  { key: 'flashSale', label: t('studio.019'), hint: t('studio.020') },
  { key: 'reviewsSection', label: t('studio.021'), hint: t('studio.022') },
];

const fmtWith = (t: TFunction) => (n: number) => t('common.currency', { amount: n.toLocaleString('en-US') });

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block">
    <span className="block text-xs font-black mb-1">{label}</span>
    {children}
  </label>
);

const textInputCls =
  'w-full rounded-xl border-2 border-black/60 bg-white px-3 py-2 text-sm font-bold text-[#0F0F0F] placeholder:text-zinc-400 focus:outline-none focus:border-[#D9722B]';

const Panel: React.FC<{
  title: string;
  icon: React.ReactNode;
  open: boolean;
  dark: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, icon, open, dark, onToggle, children }) => (
  <section
    className={`rounded-2xl border-2 overflow-hidden shadow-[3px_3px_0_#000] ${
      dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'
    }`}
  >
    <button
      type="button"
      onClick={() => {
        playClick();
        onToggle();
      }}
      className="w-full flex items-center gap-2 px-4 py-3 font-black text-sm"
      aria-expanded={open}
    >
      <span className="text-[#D9722B]">{icon}</span>
      <span className="flex-1 text-right">{title}</span>
      {open ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
    </button>
    {open && (
      <div className="px-4 pb-4 pt-1 border-t-2 border-dashed border-black/15 space-y-3">{children}</div>
    )}
  </section>
);

/** Image slot: upload (max 2MB) with preview, or clear. Used for logo / hero / banner / product image. */
const ImageUpload: React.FC<{
  label: string;
  value?: string;
  onChange: (dataUrl: string) => void;
  onClear: () => void;
  onError: (msg: string) => void;
}> = ({ label, value, onChange, onClear, onError }) => {
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onError(t('studio.023'));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onError(t('studio.024'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onError('');
        onChange(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      {value ? (
        <div className="flex items-center gap-2">
          <img src={value} alt={label} className="w-16 h-16 rounded-xl border-2 border-black/60 object-cover shrink-0" />
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg border-2 border-black/60 text-xs font-black hover:bg-zinc-100"
            >{t('studio.122')}</button>
            <button
              type="button"
              onClick={onClear}
              className="px-3 py-1.5 rounded-lg border-2 border-red-300 text-red-500 text-xs font-black hover:bg-red-50 flex items-center justify-center gap-1"
            >
              <X className="w-3.5 h-3.5" />{t('studio.118')}</button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full py-2.5 rounded-xl border-2 border-dashed border-black/40 text-xs font-black flex items-center justify-center gap-1.5 hover:border-[#D9722B] hover:text-[#D9722B]"
        >
          <Upload className="w-4 h-4" />
          {t('studio.169', { label })}
        </button>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Storefront preview — how a customer sees the store.
// Rendered both inside the Studio frame and fullscreen in live preview.
// ---------------------------------------------------------------------------

interface StorefrontPreviewProps {
  config: CustomStoreConfig;
  meta: StudioTemplateMeta;
  fontFamily: string;
  cart: CartItem[];
  onAddToCart: (p: CustomProduct) => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemoveFromCart: (id: string) => void;
  screen: PreviewScreen;
  onScreenChange: (s: PreviewScreen) => void;
  selectedCategory: string;
  onSelectCategory: (c: string) => void;
  expandedId: string | null;
  onExpand: (id: string | null) => void;
  idPrefix: string;
}

const StorefrontPreview: React.FC<StorefrontPreviewProps> = ({
  config,
  meta,
  fontFamily,
  cart,
  onAddToCart,
  onUpdateQty,
  onRemoveFromCart,
  screen,
  onScreenChange,
  selectedCategory,
  onSelectCategory,
  expandedId,
  onExpand,
  idPrefix,
}) => {
  const { t } = useLanguage();
  const fmt = fmtWith(t);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const cartTotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  // Easy-orders layout: everything below reads `eo` from the template
  // meta, so a future template needs only a meta entry + products.
  const isEasyOrders = meta.layout === 'easyOrders';
  const eo: EasyOrdersOptions = meta.eo ?? {};
  const eoHeroKind = eo.hero ?? 'collectionCard';
  const eoFooterKind = eo.footer ?? 'newsletter';
  const eoHeaderKind = eo.header ?? 'centered';
  const eoBuyLabel = eo.buyCtaLabel ?? t('studio.025');
  const [eoQty, setEoQty] = useState(1);
  const [eoHeroIdx, setEoHeroIdx] = useState(0);
  const [eoDescOpen, setEoDescOpen] = useState(false);
  const [eoThumbIdx, setEoThumbIdx] = useState(0);
  const [eoSize, setEoSize] = useState('');
  const [eoColor, setEoColor] = useState('');
  const [eoDetailTab, setEoDetailTab] = useState<'desc' | 'shipping' | 'returns' | 'cod'>('desc');
  const [eoCopied, setEoCopied] = useState(false);
  const [eoSort, setEoSort] = useState<'featured' | 'low' | 'high'>('featured');
  const [eoFaqOpen, setEoFaqOpen] = useState<string | null>(null);
  const [eoBeforeAfter, setEoBeforeAfter] = useState(50);
  const [eoNow, setEoNow] = useState(() => Date.now());
  const [eoWish, setEoWish] = useState<string[]>([]);
  // Reset the detail selectors whenever a different product is expanded.
  useEffect(() => {
    setEoQty(1);
    setEoSize('');
    setEoColor('');
    setEoThumbIdx(0);
    setEoDetailTab('desc');
  }, [expandedId]);
 // Countdown ticker (only while a countdown template is previewed).
  useEffect(() => {
    if (!isEasyOrders || !(eo.countdown ?? false)) return;
  const t = setInterval(() => setEoNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isEasyOrders, eo.countdown]);
  const eoHeroSlides = config.products.slice(0, 3);
  const eoHeroSlide = eoHeroSlides[Math.min(eoHeroIdx, Math.max(0, eoHeroSlides.length - 1))];
  const eoAddQty = (p: CustomProduct, qty: number) => {
    for (let i = 0; i < qty; i++) onAddToCart(p);
  };
  const categories = [t('studio.026'), ...config.categories.filter((c) => c !== t('studio.026'))];
  const filtered =
    selectedCategory === t('studio.026')
      ? config.products
      : config.products.filter((p) => p.category === selectedCategory);
  const discounted = config.products.filter((p) => p.originalPrice && p.originalPrice > p.price);
  // Bought-store pages: the preview mirrors the live store's 4 pages
  // (home / offers / products / about) so the client sees the complete
  // website while customizing. The cart screen keeps its own state.
  const page: 'home' | 'offers' | 'products' | 'about' =
    screen === 'offers' || screen === 'products' || screen === 'about' ? screen : 'home';
  const gridList = page === 'offers' ? discounted : filtered;
  const eoSortedGrid = isEasyOrders && (eo.sortable ?? false) && eoSort !== 'featured'
    ? [...gridList].sort((a, b) => (eoSort === 'low' ? a.price - b.price : b.price - a.price))
    : gridList;
  // Countdown (real target from config.offerEndsAt; hidden when unset).
  const eoOfferEnd = config.offerEndsAt ? new Date(config.offerEndsAt).getTime() : 0;
  const eoCountdownMs = eoOfferEnd > 0 ? eoOfferEnd - eoNow : 0;
  const eoCountdownParts = (() => {
  const ms = Math.max(0, eoCountdownMs);
    return {
      days: Math.floor(ms / 86400000),
      hours: Math.floor((ms / 3600000) % 24),
      mins: Math.floor((ms / 60000) % 60),
      secs: Math.floor((ms / 1000) % 60),
    };
  })();
  const showGrid = page !== 'about' && (page !== 'home' || config.sections.bestSellers);
  const rated = config.products.filter((p) => p.rating);
  const avgRating = rated.length
    ? rated.reduce((s, p) => s + (p.rating || 0), 0) / rated.length
    : 0;
  const totalReviews = rated.reduce((s, p) => s + (p.reviewsCount || 0), 0);
  const waDigits = config.whatsappNumber.replace(/\D/g, '').replace(/^0/, '20');
  const waText = encodeURIComponent(
    t('studio.170', {
      store: config.storeName,
      items: cart.map((i) => `- ${i.name} × ${i.quantity} = ${fmt(i.price * i.quantity)}`).join('\n'),
      total: fmt(cartTotal),
    }),
  );

  const scrollToProducts = () => {
    document.getElementById(`${idPrefix}-products`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      dir="rtl"
      style={{ fontFamily, '--acc': config.accentColor, color: meta.textColor } as React.CSSProperties}
 className="min-h-full"
 >
 {isEasyOrders && (eo.announcement ?? 'none') === 'marquee' && eo.marqueeText && (
 <div className="overflow-hidden py-1.5 text-[11px] font-black" style={{ backgroundColor: eo.marqueeBg ?? 'var(--acc)', color: eo.marqueeFg ?? '#FFFFFF' }}>
 <div className="eo-marquee-track">
 <span className="whitespace-nowrap px-2">{eo.marqueeText}</span>
 <span className="whitespace-nowrap px-2" aria-hidden="true">{eo.marqueeText}</span>
 </div>
 </div>
 )}
 {/* Store header */}
 {isEasyOrders && eoHeaderKind === 'pill' ? (
 <div className="sticky top-0 z-10 px-3 py-2 border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg }}>
 <div className="flex items-center gap-2 rounded-full border-2 border-black/15 bg-white text-slate-900 shadow-sm px-3 py-1.5">
 <p className="font-black text-sm truncate" style={{ fontFamily: "'Playfair Display', serif" }}>
 {config.storeName}
 </p>
 <span className="flex-1" />
 <button
 type="button"
 onClick={() => { playClick(); onScreenChange('cart'); }}
 className="relative p-1.5 rounded-full hover:bg-slate-100 shrink-0"
 aria-label={t('studio.027')}
 >
 <ShoppingBag className="w-4 h-4" />
 {cartCount > 0 && (
 <span className="absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full bg-[#D9722B] text-white text-[11px] font-black flex items-center justify-center">
 {cartCount}
 </span>
 )}
 </button>
 </div>
 </div>
 ) : isEasyOrders && eoHeaderKind === 'centered' ? (
        <div
          className="sticky top-0 z-10 px-3 py-2 border-b-2 border-black/10"
          style={{ backgroundColor: meta.cardBg }}
        >
          <div className="flex items-center gap-2">
            <span className="flex-1" />
            <div className="text-center min-w-0">
              <p className="font-black text-base leading-tight truncate" style={{ fontFamily: "'Playfair Display', serif" }}>
                {config.storeName}
              </p>
 {eo.headerTagline ? (
 <p className="text-[9px] font-bold tracking-[0.3em] opacity-50">{eo.headerTagline}</p>
 ) : null}
 {(eo.headerPhone ?? false) && config.whatsappNumber ? (
 <p className="text-[11px] font-bold opacity-70" dir="ltr">{config.whatsappNumber}</p>
 ) : null}
 </div>
            <button
              type="button"
              onClick={() => {
                playClick();
                onScreenChange('cart');
              }}
              className="relative p-2 rounded-full border-2 border-black/60 hover:border-[#D9722B] shrink-0"
              title={t('studio.027')}
              aria-label={t('studio.027')}
            >
              <ShoppingBag className="w-4 h-4" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -left-1.5 min-w-5 h-5 px-1 rounded-full bg-[#D9722B] text-white text-[11px] font-black flex items-center justify-center">
                  {cartCount}
                </span>
              )}
            </button>
            <span className="flex-1" />
          </div>
        </div>
      ) : (
        <div
          className="sticky top-0 z-10 flex items-center gap-2 px-3 py-2 border-b-2 border-black/10"
          style={{ backgroundColor: meta.cardBg }}
        >

        {config.images?.logo ? (
          <img src={config.images.logo} alt={t('studio.028')} className="w-9 h-9 rounded-full border-2 border-black/20 object-cover shrink-0" />
        ) : (
          <span
            className="w-9 h-9 rounded-full text-white text-sm font-black flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--acc)' }}
          >
            {config.storeName.trim().charAt(0) || t('studio.029')}
          </span>
        )}
        <div className="flex-1 min-w-0">
          <p className="font-black text-sm truncate leading-tight">{config.storeName}</p>
          <p className="text-[11px] font-bold opacity-60 truncate leading-tight">{config.tagline}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            playClick();
            onScreenChange('cart');
          }}
          className="relative p-2 rounded-full border-2 border-black/60 hover:border-[#D9722B] shrink-0"
          title={t('studio.027')}
          aria-label={t('studio.027')}
        >
          <ShoppingBag className="w-4 h-4" />
          {cartCount > 0 && (
            <span className="absolute -top-1.5 -left-1.5 min-w-5 h-5 px-1 rounded-full bg-[#D9722B] text-white text-[11px] font-black flex items-center justify-center">
              {cartCount}
            </span>
          )}
        </button>
        </div>
      )}

      {/* Store pages tabs — same 4 pages as the bought live store */}
      {screen !== 'cart' && (
        <div className="flex gap-1.5 px-3 py-2 overflow-x-auto border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg }}>
          {([
            ['home', t('hero.003')],
            ['offers', t('studio.030')],
            ['products', t('studio.031')],
            ['about', t('studio.032')],
          ] as const).map(([p, label]) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                playClick();
                onScreenChange(p);
              }}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-black transition-colors ${
                screen === p ? 'text-white' : 'border-2 border-black/30 hover:border-black'
              }`}
              style={screen === p ? { backgroundColor: 'var(--acc)' } : { backgroundColor: meta.cardBg }}
            >
              {label}
            </button>
          ))}
 </div>
 )}

 {screen !== 'cart' && isEasyOrders && (eo.navRow ?? false) && (
 <div className="flex gap-1.5 px-3 py-2 overflow-x-auto border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg }}>
 <button
 type="button"
 onClick={() => { playClick(); onScreenChange('home'); }}
 className="shrink-0 px-3 py-1.5 rounded-full text-xs font-black border-2 border-black/30 hover:border-black"
 >{t('hero.003')}</button>
 {config.categories.filter((c) => c !== t('studio.026')).map((c) => (
 <button
 key={c}
 type="button"
 onClick={() => { playClick(); onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
 className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-black ${selectedCategory === c ? 'text-white' : 'border-2 border-black/30 hover:border-black'}`}
 style={selectedCategory === c ? { backgroundColor: 'var(--acc)' } : { backgroundColor: meta.cardBg }}
 >
 {c}
 </button>
 ))}
        </div>
      )}

      {screen === 'cart' ? (
        /* ------------------------------ Cart screen ------------------------------ */
        <div className="p-3 space-y-3">
          <button
            type="button"
            onClick={() => {
              playClick();
              onScreenChange('home');
            }}
            className="text-xs font-black flex items-center gap-1 hover:text-[#D9722B]"
          >
            <ArrowRight className="w-4 h-4" />{t('studio.123')}</button>
          <h3 className="font-black text-base">{t('studio.027')}</h3>
          {cart.length === 0 ? (
            <p className="text-sm font-bold opacity-60 py-6 text-center">{t('studio.124')}</p>
          ) : (
            <>
              <div className="space-y-2">
                {cart.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 rounded-xl border-2 border-black/15 p-2"
                    style={{ backgroundColor: meta.cardBg }}
                  >
                    <img src={item.imageUrl} alt={item.name} className="w-12 h-12 rounded-lg object-cover shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-black truncate" dir="auto">{item.name}</p>
                      <p className="text-xs font-bold opacity-70">{fmt(item.price)}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, -1)}
                        className="w-6 h-6 rounded-lg border-2 border-black/40 font-black flex items-center justify-center"
                        aria-label={t('studio.033')}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center text-sm font-black">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, 1)}
                        className="w-6 h-6 rounded-lg border-2 border-black/40 font-black flex items-center justify-center"
                        aria-label={t('studio.034')}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveFromCart(item.id)}
                        className="w-6 h-6 rounded-lg border-2 border-red-300 text-red-500 flex items-center justify-center"
                        aria-label={t('studio.035')}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div
                className="flex items-center justify-between rounded-xl border-2 border-black px-3 py-2"
                style={{ backgroundColor: meta.cardBg }}
              >
                <span className="text-sm font-black">{t('studio.125')}</span>
                <span className="text-base font-black">{fmt(cartTotal)}</span>
              </div>
 {isEasyOrders && (eo.freeShippingThreshold ?? 0) > 0 && (
 <div className="rounded-xl border-2 border-black/15 p-3 space-y-1.5" style={{ backgroundColor: meta.cardBg }}>
 <p className="text-[11px] font-black">
 {cartTotal >= (eo.freeShippingThreshold ?? 0)
 ? t('studio.036')
 : t('studio.171', { amount: fmt((eo.freeShippingThreshold ?? 0) - cartTotal) })}
 </p>
 <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
 <div
 className="h-full rounded-full transition-all"
 style={{ width: `${Math.min(100, (cartTotal / (eo.freeShippingThreshold ?? 1)) * 100)}%`, backgroundColor: 'var(--acc)' }}
 />
 </div>
 </div>
 )}
              {waDigits ? (
                <a
                  href={`https://wa.me/${waDigits}?text=${waText}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-center py-2.5 rounded-xl text-white text-sm font-black"
                  style={{ backgroundColor: 'var(--acc)' }}
                >{t('studio.126')}</a>
              ) : null}
              <p className="text-[11px] font-bold opacity-60 text-center">{t('studio.127')}</p>
            </>
          )}
        </div>
      ) : (
        /* ------------------------------ Home screen ------------------------------ */
        <div style={{ backgroundColor: meta.bgPage }} className="pb-4">
          {page === 'home' && isEasyOrders && eoHeroKind === 'collectionCard' && config.sections.heroBanner && (
            <div className="px-4 pt-4 space-y-3">
              <p className="text-center text-[11px] font-bold opacity-60 leading-relaxed">
                {eo.heroLine ?? 'Thoughtfully chosen essentials for your everyday wardrobe.'}
              </p>
              <div className="rounded-3xl bg-[#F5F0EB] px-4 py-6 text-center space-y-2">
                <p className="font-black text-xl leading-tight" style={{ fontFamily: "'Playfair Display', serif" }}>
                  {config.storeName}
                </p>
                {eo.headerTagline ? (
                  <p className="text-[9px] font-bold tracking-[0.3em] opacity-60">{eo.headerTagline}</p>
                ) : null}
                <button
                  type="button"
                  onClick={scrollToProducts}
                  className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-950 text-white font-black text-xs"
                >
                  <span>{eo.heroCollectionLabel ?? t('studio.037')}</span>
                  <ArrowRight className="w-3.5 h-3.5 -scale-x-100" />
                </button>
              </div>
            </div>
          )}

          {page === 'home' && isEasyOrders && eoHeroKind === 'slider' && eoHeroSlide && config.sections.heroBanner && (
            <div className="px-3 pt-3">
              <div className="relative rounded-3xl overflow-hidden bg-[#EFE6DA]">
                <img src={eoHeroSlide.imageUrl} alt={eoHeroSlide.name} className="w-full aspect-[4/3] object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
                <button
                  type="button"
                  disabled={eoHeroIdx <= 0}
                  onClick={() => setEoHeroIdx((i) => Math.max(0, i - 1))}
                  className="absolute top-1/2 -translate-y-1/2 right-2 w-8 h-8 rounded-full bg-white/90 shadow flex items-center justify-center disabled:opacity-40"
                  aria-label={t('studio.038')}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={eoHeroIdx >= eoHeroSlides.length - 1}
                  onClick={() => setEoHeroIdx((i) => Math.min(eoHeroSlides.length - 1, i + 1))}
                  className="absolute top-1/2 -translate-y-1/2 left-2 w-8 h-8 rounded-full bg-white/90 shadow flex items-center justify-center disabled:opacity-40"
                  aria-label={t('studio.039')}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
                  {eoHeroSlides.map((sl, i) => (
                    <button
                      key={sl.id}
                      type="button"
                      onClick={() => setEoHeroIdx(i)}
                      aria-label={t('studio.172', { n: i + 1 })}
                      className={`w-2 h-2 rounded-full ${i === Math.min(eoHeroIdx, eoHeroSlides.length - 1) ? 'bg-white' : 'bg-white/50'}`}
                    />
                  ))}
                </div>
                <div className="absolute bottom-0 right-0 left-0 p-3 text-white space-y-1.5">
                  <h2 className="text-lg font-black leading-tight">{config.tagline}</h2>
                  <p className="text-[11px] font-bold opacity-80">{eoHeroSlide.name} — {fmt(eoHeroSlide.price)}</p>
                  <button
                    type="button"
                    onClick={() => onExpand(eoHeroSlide.id)}
                    className="inline-flex px-4 py-2 rounded-full text-white text-xs font-black"
                    style={{ backgroundColor: 'var(--acc)' }}
                  >
                    {eoBuyLabel}
                  </button>
                </div>
              </div>
            </div>
          )}

          {page === 'home' && !isEasyOrders && config.sections.heroBanner && (
            <>
              {meta.heroStyle === 'split' ? (
                <div className="flex items-stretch" style={{ backgroundColor: meta.cardBg }}>
                  <div className="flex-1 p-4 flex flex-col justify-center">
                    <h2 className="text-xl font-black leading-tight">{config.storeName}</h2>
                    <p className="text-xs font-bold opacity-80 leading-relaxed mt-1">{config.tagline}</p>
                    <button
                      type="button"
                      onClick={scrollToProducts}
                      className="mt-2 px-4 py-1.5 rounded-full text-white text-xs font-black self-start"
                      style={{ backgroundColor: 'var(--acc)' }}
                    >{t('studio.128')}</button>
                  </div>
                  <img
                    src={config.images?.hero || meta.previewImage}
                    alt={config.storeName}
                    className="w-2/5 object-cover"
                  />
                </div>
              ) : meta.heroStyle === 'centered' ? (
                <div className="px-4 py-6 text-center" style={{ backgroundColor: meta.bgPage }}>
                  <h2 className="text-2xl font-black leading-tight">{config.storeName}</h2>
                  <p className="text-xs font-bold opacity-80 leading-relaxed mt-1 max-w-xs mx-auto">{config.tagline}</p>
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={scrollToProducts}
                      className="mt-3 px-5 py-2 rounded-full text-white text-xs font-black"
                      style={{ backgroundColor: 'var(--acc)' }}
                    >{t('studio.128')}</button>
                  </div>
                </div>
              ) : meta.heroStyle === 'banner' ? (
                <div>
                  <div className="px-4 py-3 text-center text-white" style={{ backgroundColor: 'var(--acc)' }}>
                    <p className="text-sm font-black"><Flame className="w-4 h-4 inline text-[#D9722B]" /> {config.tagline}</p>
                    <p className="text-xs font-bold opacity-90">{config.storeName}</p>
                  </div>
                  <img
                    src={config.images?.hero || meta.previewImage}
                    alt={config.storeName}
                    className="w-full h-28 object-cover"
                  />
                </div>
              ) : meta.heroStyle === 'giant' ? (
                <div className="px-4 pt-5 pb-3" style={{ backgroundColor: meta.bgPage }}>
                  <h2 className="font-black leading-none tracking-tight" style={{ fontSize: '2.4rem' }}>
                    {config.storeName}
                  </h2>
                  <p className="text-xs font-black mt-2 uppercase tracking-widest opacity-70">{config.tagline}</p>
                  <img
                    src={config.images?.hero || meta.previewImage}
                    alt={config.storeName}
                    className="w-full h-40 object-cover rounded-xl mt-3"
                  />
                  <button
                    type="button"
                    onClick={scrollToProducts}
                    className="mt-3 px-4 py-1.5 rounded-full text-white text-xs font-black"
                    style={{ backgroundColor: 'var(--acc)' }}
                  >{t('studio.128')}</button>
                </div>
              ) : meta.heroStyle === 'playful' ? (
                <div className="px-4 pt-4 pb-3" style={{ backgroundColor: meta.bgPage }}>
                  <div className="rounded-3xl p-4 text-center" style={{ backgroundColor: 'var(--acc)' }}>
                    <h2 className="text-white text-2xl font-black leading-tight">{config.storeName}</h2>
                    <p className="text-white/90 text-xs font-bold mt-1">{config.tagline}</p>
                  </div>
                  <img
                    src={config.images?.hero || meta.previewImage}
                    alt={config.storeName}
                    className="w-full h-36 object-cover rounded-3xl mt-3 border-2 border-black/10"
                  />
                  <div className="flex justify-center mt-3">
                    <button
                      type="button"
                      onClick={scrollToProducts}
                      className="px-4 py-1.5 rounded-full text-white text-xs font-black"
                      style={{ backgroundColor: 'var(--acc)' }}
                    >{t('studio.128')}</button>
                  </div>
                </div>
              ) : meta.heroStyle === 'full-bleed' ? (
                <div className="relative">
                  <img
                    src={config.images?.hero || meta.previewImage}
                    alt={config.storeName}
                    className="w-full h-56 object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <div className="absolute bottom-0 right-0 left-0 p-4 text-white">
                    <p className="text-[10px] font-black uppercase tracking-widest opacity-80">{config.tagline}</p>
                    <h2 className="text-2xl font-black leading-tight mt-1">{config.storeName}</h2>
                    <button
                      type="button"
                      onClick={scrollToProducts}
                      className="mt-2 px-4 py-1.5 rounded-full text-white text-xs font-black"
                      style={{ backgroundColor: 'var(--acc)' }}
                    >{t('studio.128')}</button>
                  </div>
                </div>
              ) : (
                <div className="relative">
                  <img
                    src={config.images?.hero || meta.previewImage}
                    alt={config.storeName}
                    className="w-full h-44 object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                  <div className="absolute bottom-0 right-0 left-0 p-4 text-white">
                    <h2 className="text-xl font-black leading-tight">{config.storeName}</h2>
                    <p className="text-xs font-bold opacity-90 leading-relaxed">{config.tagline}</p>
                    <button
                      type="button"
                      onClick={scrollToProducts}
                      className="mt-2 px-4 py-1.5 rounded-full text-white text-xs font-black"
                      style={{ backgroundColor: 'var(--acc)' }}
                    >{t('studio.128')}</button>
                  </div>
                </div>
              )}
            </>
          )}

          {(page === 'home' || page === 'products') && config.sections.categoriesBar && (
            <div className="flex gap-2 overflow-x-auto px-3 py-2.5">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    playClick();
                    onSelectCategory(c);
                  }}
                  className={`shrink-0 px-3 py-1.5 rounded-full border-2 text-xs font-black transition-colors ${
                    selectedCategory === c
                      ? 'text-white border-transparent'
                      : 'border-black/30 hover:border-black'
                  }`}
                  style={
                    selectedCategory === c
                      ? { backgroundColor: 'var(--acc)' }
                      : { backgroundColor: meta.cardBg }
                  }
                >
                  {c}
                </button>
              ))}
              {/* Trailing spacer: in RTL the scroll-end padding collapses, so the last chip would be cut mid-way at 390px */}
              <span className="shrink-0 w-2" aria-hidden="true" />
            </div>
          )}

 {page === 'home' && isEasyOrders && (eo.categoryTiles === 'tiles' || eo.categoryTiles === 'circles') && (
 <div className="px-3 pt-3">
 <div className={eo.categoryTiles === 'circles' ? 'flex gap-3 overflow-x-auto pb-1' : 'grid grid-cols-3 gap-2'}>
 {config.categories.filter((c) => c !== t('studio.026')).map((c) => {
 const img = config.products.find((p) => p.category === c)?.imageUrl;
 return eo.categoryTiles === 'circles' ? (
 <button
 key={c}
 type="button"
 onClick={() => { playClick(); onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
 className="shrink-0 flex flex-col items-center gap-1"
 >
 <span className="w-16 h-16 rounded-full overflow-hidden border-2 border-black/10 bg-slate-100 block">
 {img ? <img src={img} alt={c} className="w-full h-full object-cover" /> : null}
 </span>
 <span className="text-[11px] font-black">{c}</span>
 </button>
 ) : (
 <button
 key={c}
 type="button"
 onClick={() => { playClick(); onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
 className="relative rounded-2xl overflow-hidden aspect-[4/3]"
 >
 {img ? <img src={img} alt={c} className="w-full h-full object-cover" /> : null}
 <span className="absolute inset-0 bg-black/40 flex items-end p-2">
 <span className="text-white font-black text-xs">{c}</span>
 </span>
 </button>
 );
 })}
 </div>
 </div>
 )}

 {page === 'home' && isEasyOrders && (eo.countdown ?? false) && config.offerEndsAt && (
 <div className="px-3 pt-3">
 <div className="rounded-2xl p-4 text-center space-y-2 text-white" style={{ backgroundColor: 'var(--acc)' }}>
 <p className="font-black text-sm">{eo.countdownTitle ?? t('studio.040')}</p>
 {eoCountdownMs > 0 ? (
 <div className="flex items-center justify-center gap-1.5" dir="ltr">
 {[
 [eoCountdownParts.days, t('studio.041')],
 [eoCountdownParts.hours, t('studio.042')],
 [eoCountdownParts.mins, t('studio.043')],
 [eoCountdownParts.secs, t('studio.044')],
 ].map(([v, label]) => (
 <span key={label as string} className="min-w-12 rounded-xl bg-white/15 px-1.5 py-1.5">
 <span className="block font-mono font-black text-base">{String(v).padStart(2, '0')}</span>
 <span className="block text-[9px] font-bold opacity-80">{label as string}</span>
 </span>
 ))}
 </div>
 ) : (
 <p className="font-black text-xs">{t('studio.129')}</p>
 )}
 <button type="button" onClick={scrollToProducts} className="px-4 py-1.5 rounded-full bg-white font-black text-xs" style={{ color: 'var(--acc)' }}>{t('studio.130')}</button>
 </div>
 </div>
 )}

          {showGrid && (
            <div id={`${idPrefix}-products`} className="px-3 pt-1">
 <div className="flex items-center justify-between gap-2 mb-2">
 <h3 className="font-black text-sm">{page === 'offers' ? t('studio.045') : page === 'products' ? t('studio.046') : t('studio.047')}</h3>
 {isEasyOrders && (eo.sortable ?? false) && (
 <select
 value={eoSort}
 onChange={(e) => setEoSort(e.target.value as 'featured' | 'low' | 'high')}
 className="px-2 py-1 rounded-full border border-black/20 bg-white text-slate-900 text-[11px] font-black outline-none"
 aria-label={t('studio.048')}
 >
 <option value="featured">{t('studio.131')}</option>
 <option value="low">{t('studio.132')}</option>
 <option value="high">{t('studio.133')}</option>
 </select>
 )}
 </div>
              {gridList.length === 0 ? (
                <p className="text-sm font-bold opacity-60 py-6 text-center">
                  {page === 'offers' ? t('studio.049') : t('studio.050')}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
 {eoSortedGrid.map((p) => {
 const expanded = expandedId === p.id;
 const discount = p.originalPrice && p.originalPrice > p.price
 ? Math.round((1 - p.price / p.originalPrice) * 100)
 : 0;
 const eoExpandedIdx = gridList.findIndex((x) => x.id === p.id);
 const eoExpandedPrev = eoExpandedIdx > 0 ? gridList[eoExpandedIdx - 1] : null;
 const eoExpandedNext = eoExpandedIdx >= 0 && eoExpandedIdx < gridList.length - 1 ? gridList[eoExpandedIdx + 1] : null;
 const eoSameCategory = config.products.filter((x) => x.id !== p.id && x.category === p.category);
 const eoSimilarList = (eoSameCategory.length ? eoSameCategory : config.products.filter((x) => x.id !== p.id)).slice(0, 4);
                    const cardCls =
                      meta.cardStyle === 'minimal'
                        ? 'overflow-hidden'
                        : meta.cardStyle === 'editorial'
                          ? 'overflow-hidden border-2 border-black/10'
                          : meta.cardStyle === 'rounded'
                            ? 'rounded-3xl border-2 border-black/10 overflow-hidden shadow-sm'
                            : 'rounded-2xl border-2 border-black/15 overflow-hidden';
                    const imgCls =
                      meta.cardStyle === 'editorial'
                        ? 'w-full aspect-[4/5] object-cover'
                        : meta.cardStyle === 'minimal'
                          ? 'w-full aspect-square object-cover rounded-xl'
                          : 'w-full aspect-square object-cover';
                    return (
                      <article
                        key={p.id}
                        className={`${cardCls} relative`}
                        style={{ backgroundColor: meta.cardBg }}
                      >
                        <button
                          type="button"
                          onClick={() => onExpand(expanded ? null : p.id)}
                          className="block w-full text-right"
                        >
                          <img src={p.imageUrl} alt={p.name} className={imgCls} style={expanded && isEasyOrders ? { objectPosition: EO_GALLERY_POSITIONS[eoThumbIdx] } : undefined} />
                          <div className="p-2">
                            {p.badge && (
                              <span
                                className="inline-block px-2 py-0.5 rounded-full text-white text-[10px] font-black mb-1"
                                style={{ backgroundColor: 'var(--acc)' }}
                              >
                                {p.badge}
                              </span>
                            )}
                            <p className="text-xs font-black leading-snug line-clamp-2 min-h-8" dir="auto">
                              {p.name}
                            </p>
                            {isEasyOrders && (eo.cardColorDots ?? false) && p.colors && p.colors.length > 0 && (
                              <span className="flex gap-1 mt-1">
                                {p.colors.slice(0, 4).map((c) => (
                                  <span key={c.name} title={c.name} className="w-3 h-3 rounded-full border border-black/20 inline-block" style={{ backgroundColor: c.hex }} />
                                ))}
                              </span>
                            )}
                            <p className="text-sm font-black mt-1">
                              <span style={isEasyOrders && discount > 0 ? { color: '#DC2626' } : undefined}>{fmt(p.price)}</span>
                              {p.originalPrice && p.originalPrice > p.price && (
                                <span className="text-[11px] font-bold opacity-50 line-through mr-1.5">
                                  {fmt(p.originalPrice)}
                                </span>
                              )}
                            </p>
                            {p.rating ? (
                              <p className="text-[11px] font-bold opacity-70 mt-0.5 flex items-center gap-1">
                                <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                                {p.rating.toFixed(1)}
                                {p.reviewsCount ? ` (${p.reviewsCount})` : ''}
                              </p>
                            ) : null}
                          </div>
                        </button>
                        {isEasyOrders && discount > 0 && (
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-black">
                            {t('studio.173', { pct: discount })}
                          </span>
                        )}
                        {isEasyOrders && (eo.wishlist ?? false) && (
                          <button
                            type="button"
                            onClick={() => setEoWish((prev) => (prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]))}
                            className="absolute top-2 left-2 p-1.5 rounded-full bg-white/90 text-slate-900 shadow"
                            aria-label={t('studio.051')}
                          >
                            <Heart className={`w-3.5 h-3.5 ${eoWish.includes(p.id) ? 'fill-red-500 text-red-500' : ''}`} />
                          </button>
                        )}
                        {expanded && isEasyOrders ? (
                          <div className="px-2 pb-2 space-y-2">
                            {eo.galleryThumbs && (
                              <div className="flex gap-1.5 pt-1">
                                {EO_GALLERY_POSITIONS.map((pos, i) => (
                                  <button
                                    key={pos}
                                    type="button"
                                    onClick={() => setEoThumbIdx(i)}
                                    className={`w-10 h-10 rounded-lg overflow-hidden border-2 ${eoThumbIdx === i ? 'border-black' : 'border-black/20'}`}
                                    aria-label={t('studio.174', { n: i + 1 })}
                                  >
                                    <img src={p.imageUrl} alt="" className="w-full h-full object-cover" style={{ objectPosition: pos }} />
                                  </button>
                                ))}
                              </div>
                            )}
                            {p.colors && p.colors.length > 0 && (
                              <div className="flex gap-1.5 flex-wrap">
                                {p.colors.map((c) => (
                                  <button
                                    key={c.name}
                                    type="button"
                                    onClick={() => setEoColor(c.name)}
                                    title={c.name}
                                    className={`w-7 h-7 border-2 ${eoColor === c.name ? 'border-black' : 'border-black/20'}`}
                                    style={{ backgroundColor: c.hex }}
                                    aria-label={c.name}
                                  />
                                ))}
                              </div>
                            )}
                            {p.sizes && p.sizes.length > 0 && (
                              <div className="flex gap-1.5 flex-wrap">
                                {p.sizes.map((sz) => (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => setEoSize(sz)}
                                    className={`px-2 py-1 rounded-full border text-[11px] font-black ${eoSize === sz ? 'bg-slate-950 text-white border-slate-950' : 'border-black/30'}`}
                                  >
                                    {sz}
                                  </button>
                                ))}
                              </div>
                            )}
                            <div className="flex items-center gap-2">
                              <span className="flex items-center border-2 border-black/30 rounded-full shrink-0">
                                <button type="button" onClick={() => setEoQty((q) => Math.max(1, q - 1))} className="w-7 h-7 font-black" aria-label={t('studio.033')}>−</button>
                                <span className="w-6 text-center text-sm font-black">{eoQty}</span>
                                <button type="button" onClick={() => setEoQty((q) => q + 1)} className="w-7 h-7 font-black" aria-label={t('studio.034')}>+</button>
                              </span>
                              <button
                                type="button"
                                onClick={() => eoAddQty(p, eoQty)}
                                className="flex-1 py-2 rounded-xl text-white text-xs font-black"
                                style={{ backgroundColor: 'var(--acc)' }}
                              >{t('studio.072')}</button>
                            </div>
                            <button
                              type="button"
                              onClick={() => { eoAddQty(p, eoQty); onScreenChange('cart'); }}
                              className="w-full py-2.5 rounded-xl bg-slate-950 text-white text-xs font-black"
                            >
                              {eoBuyLabel}
                            </button>
                            {eo.detailSections === 'tabs' ? (
                              <>
                                <div className="flex gap-1 overflow-x-auto">
                                  {([
                                    ['desc', t('studio.052')],
                                    ['shipping', t('studio.053')],
                                    ['returns', t('studio.054')],
                                    ['cod', t('studio.055')],
                                  ] as const).map(([key, label]) => (
                                    <button
                                      key={key}
                                      type="button"
                                      onClick={() => setEoDetailTab(key)}
                                      className={`shrink-0 px-2.5 py-1.5 rounded-full text-[11px] font-black ${eoDetailTab === key ? 'text-white' : 'border border-black/20'}`}
                                      style={eoDetailTab === key ? { backgroundColor: 'var(--acc)' } : undefined}
                                    >
                                      {label}
                                    </button>
                                  ))}
                                </div>
                                <p className="text-[11px] font-bold opacity-70 leading-relaxed">
                                  {eoDetailTab === 'desc'
                                    ? (p.description || t('studio.056'))
                                    : eoDetailTab === 'shipping'
                                      ? t('studio.057')
                                      : eoDetailTab === 'returns'
                                        ? t('studio.058')
                                        : t('studio.059')}
                                </p>
                              </>
                            ) : eo.detailSections === 'accordions' ? (
                              <div className="space-y-1.5">
                                {([
                                  [t('studio.052'), p.description || t('studio.056')],
                                  [t('studio.053'), t('studio.057')],
                                  [t('studio.054'), t('studio.058')],
                                  [t('studio.055'), t('studio.059')],
                                ] as const).map(([label, body]) => (
                                  <div key={label} className="rounded-xl border border-black/15 overflow-hidden">
                                    <button
                                      type="button"
                                      onClick={() => setEoFaqOpen(eoFaqOpen === `detail-${label}` ? null : `detail-${label}`)}
                                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-black"
                                    >
                                      <span>{label}</span>
                                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${eoFaqOpen === `detail-${label}` ? 'rotate-180' : ''}`} />
                                    </button>
                                    {eoFaqOpen === `detail-${label}` && (
                                      <p className="px-3 pb-2 text-[11px] font-bold opacity-70 leading-relaxed">{body}</p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="rounded-xl border border-black/15 overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => setEoDescOpen((v) => !v)}
                                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-black"
                                >
                                  <span>{t('studio.052')}</span>
                                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${eoDescOpen ? 'rotate-180' : ''}`} />
                                </button>
                                {eoDescOpen && (
                                  <div className="px-3 pb-2 text-[11px] font-bold opacity-70 leading-relaxed space-y-1.5">
                                    <p>{p.description || t('studio.056')}</p>
                                    {p.colors && p.colors.length > 0 && (
                                      <p>{t('studio.175')} {p.colors.map((c) => c.name).join(t('studio.060'))}</p>
                                    )}
                                    <p className="font-black" style={{ color: 'var(--acc)' }}>{t('studio.134')}</p>
                                  </div>
                                )}
                              </div>
                            )}
                            {eo.specRows && p.features && p.features.length > 0 && (
                              <div className="rounded-xl border border-black/15 divide-y divide-black/5 overflow-hidden">
                                {([
                                  [t('studio.061'), t('studio.062')],
                                  [t('studio.063'), t('studio.064')],
                                  [t('studio.065'), 'UV400'],
                                  [t('studio.066'), t('studio.067')],
                                ] as const).map(([label, value]) => (
                                  <div key={label} className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
                                    <span className="font-black">{label}</span>
                                    <span className="opacity-70 text-right">{value}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                            {eo.sizeGuide && (
                              <div className="rounded-xl border border-black/15 overflow-hidden">
                                <p className="px-3 py-2 text-xs font-black border-b border-black/10">{t('studio.135')}</p>
                                <table className="w-full text-[10px] font-bold text-center">
                                  <thead>
                                    <tr className="bg-black/5">
                                      <th className="py-1.5 px-1">{t('studio.136')}</th>
                                      {eo.sizeGuide.columns.map((c) => (
                                        <th key={c} className="py-1.5 px-1">{c}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {eo.sizeGuide.rows.map((r) => (
                                      <tr key={r.size} className="border-t border-black/5">
                                        <td className="py-1.5 px-1">{r.size}</td>
                                        {r.values.map((v, i) => (
                                          <td key={i} className="py-1.5 px-1">{v}</td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                                <p className="px-3 py-2 text-[11px] font-bold opacity-70 leading-relaxed">{t('studio.176')} {eo.sizeGuide.fabric}</p>
                                <p className="px-3 pb-2 text-[11px] font-bold opacity-70 leading-relaxed">{t('studio.177')} {eo.sizeGuide.fit}</p>
                                <p className="px-3 pb-2 text-[11px] font-bold opacity-70 leading-relaxed">{t('studio.178')} {eo.sizeGuide.choose}</p>
                              </div>
                            )}
                            {p.features && p.features.length > 0 && (
                              <ul className="space-y-1">
                                {p.features.map((f) => (
                                  <li key={f} className="flex items-start gap-1.5 text-[11px] font-bold leading-relaxed">
                                    <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: 'var(--acc)' }} />
                                    <span>{f}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {eo.share && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (navigator.clipboard) navigator.clipboard.writeText(`https://sketchorder.vercel.app/#/store/${meta.id}`).catch(() => {});
                                  setEoCopied(true);
                                  setTimeout(() => setEoCopied(false), 2000);
                                }}
                                className="text-[11px] font-black flex items-center gap-1 opacity-70"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                {eoCopied ? t('studio.068') : t('studio.069')}
                              </button>
                            )}
                            <div className="flex items-center justify-between pt-1">
                              <button
                                type="button"
                                disabled={!eoExpandedPrev}
                                onClick={() => { if (eoExpandedPrev) onExpand(eoExpandedPrev.id); }}
                                className="p-1.5 rounded-full border border-black/20 disabled:opacity-30"
                                aria-label={t('studio.070')}
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                              <span className="text-[11px] font-black opacity-60">{t('studio.137')}</span>
                              <button
                                type="button"
                                disabled={!eoExpandedNext}
                                onClick={() => { if (eoExpandedNext) onExpand(eoExpandedNext.id); }}
                                className="p-1.5 rounded-full border border-black/20 disabled:opacity-30"
                                aria-label={t('studio.071')}
                              >
                                <ChevronLeft className="w-4 h-4" />
                              </button>
                            </div>
                            {eoSimilarList.length > 0 && (
                              <div className={eo.similarStyle === 'grid' ? 'grid grid-cols-2 gap-2' : 'flex gap-2 overflow-x-auto pb-1'}>
                                {eoSimilarList.map((x) => (
                                  <button key={x.id} type="button" onClick={() => onExpand(x.id)} className="shrink-0 w-20 text-right">
                                    <img src={x.imageUrl} alt={x.name} className="w-20 h-20 rounded-xl object-cover" />
                                    <span className="block text-[10px] font-black truncate mt-1">{x.name}</span>
                                    <span className="block text-[10px] font-black" style={{ color: 'var(--acc)' }}>{fmt(x.price)}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : expanded && p.description ? (
                          <p className="px-2 pb-1 text-[11px] font-bold opacity-70 leading-relaxed">{p.description}</p>
                        ) : null}
                        <div className="px-2 pb-2">
                          {isEasyOrders && (eo.cardQuickAdd ?? 'bag') === 'bag' ? (
                            <button
                              type="button"
                              onClick={() => onAddToCart(p)}
                              className="ml-auto w-9 h-9 rounded-full text-white flex items-center justify-center"
                              style={{ backgroundColor: 'var(--acc)' }}
                              aria-label={t('studio.072')}
                            >
                              <ShoppingBag className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onAddToCart(p)}
                              className="w-full py-2 rounded-xl text-white text-xs font-black flex items-center justify-center gap-1"
                              style={{ backgroundColor: 'var(--acc)' }}
                            >
                              <Plus className="w-3.5 h-3.5" />{t('studio.072')}</button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {page === 'home' && config.sections.flashSale && (
            <div
              className="mx-3 mt-3 rounded-2xl border-2 border-black overflow-hidden"
              style={{ backgroundColor: meta.cardBg }}
            >
              {config.images?.banner && (
                <img src={config.images.banner} alt={t('studio.073')} className="w-full h-20 object-cover" />
              )}
              <div className="p-3">
                <p className="font-black text-sm"><Flame className="w-4 h-4 inline text-[#D9722B]" />{t('studio.138')}</p>
                {discounted.length > 0 ? (
                  <div className="space-y-1.5 mt-2">
                    {discounted.map((p) => (
                      <div key={p.id} className="flex items-center gap-2 text-xs font-bold">
                        <img src={p.imageUrl} alt={p.name} className="w-8 h-8 rounded-lg object-cover shrink-0" />
                        <span className="flex-1 min-w-0 truncate" dir="auto">{p.name}</span>
                        <span className="line-through opacity-50">{fmt(p.originalPrice || p.price)}</span>
                        <span className="font-black">{fmt(p.price)}</span>
                        <span
                          className="px-1.5 py-0.5 rounded-full text-white text-[10px] font-black shrink-0"
                          style={{ backgroundColor: 'var(--acc)' }}
                        >
                          {t('studio.173', { pct: Math.round((1 - p.price / (p.originalPrice || p.price)) * 100) })}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs font-bold opacity-60 mt-1 leading-relaxed">{t('studio.049')}</p>
                )}
              </div>
            </div>
          )}


          {page === 'home' && isEasyOrders && (eo.shopTheLook ?? false) && (
            <div className="px-3 pt-3">
              <h3 className="font-black text-sm mb-2">{t('studio.139')}</h3>
              <div className="grid grid-cols-2 gap-2">
                {config.products.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onExpand(p.id)}
                    className="rounded-2xl overflow-hidden text-right border-2 border-black/10"
                    style={{ backgroundColor: meta.cardBg }}
                  >
                    <img src={p.imageUrl} alt={p.name} className="w-full aspect-square object-cover" />
                    <span className="block px-2 py-1.5 text-[11px] font-black truncate">{p.name}</span>
                    <span className="block px-2 pb-2 text-xs font-black" style={{ color: 'var(--acc)' }}>{fmt(p.price)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {page === 'home' && isEasyOrders && eo.benefits && eo.benefits.length > 0 && (
            <div className="px-3 pt-3">
              <div className="grid grid-cols-2 gap-2">
                {eo.benefits.map((label, i) => {
                  const Icon = EO_BENEFIT_ICONS[i % EO_BENEFIT_ICONS.length];
                  return (
                    <div key={label} className="rounded-2xl border-2 border-black/10 px-2 py-3 flex flex-col items-center gap-1.5 text-center" style={{ backgroundColor: meta.cardBg }}>
                      <Icon className="w-5 h-5" style={{ color: 'var(--acc)' }} />
                      <span className="text-[11px] font-black">{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {page === 'home' && isEasyOrders && (eo.beforeAfter ?? false) && config.products[0] && (
            <div className="px-3 pt-3">
              <h3 className="font-black text-sm mb-2">{t('studio.140')}</h3>
              <div className="relative rounded-2xl overflow-hidden aspect-[4/3] select-none">
                <img src={config.products[0].imageUrl} alt={config.products[0].name} className="absolute inset-0 w-full h-full object-cover" />
                <div className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${eoBeforeAfter}%` }}>
                  <img src={config.products[0].imageUrl} alt="" className="absolute inset-y-0 left-0 h-full object-cover grayscale" style={{ width: '100vw', maxWidth: 'none' }} />
                </div>
                <div className="absolute inset-y-0 bg-white w-1 shadow" style={{ left: `${eoBeforeAfter}%` }} />
                <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-black">{t('studio.141')}</span>
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-white/90 text-slate-900 text-[10px] font-black">{t('studio.142')}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={eoBeforeAfter}
                  onChange={(e) => setEoBeforeAfter(Number(e.target.value))}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                  aria-label={t('studio.074')}
                />
              </div>
            </div>
          )}
          {page === 'home' && isEasyOrders && (eo.reviewsSection ?? false) && rated.length > 0 && (
            <div
              className="mx-3 mt-3 rounded-2xl border-2 border-black/15 p-3 space-y-2"
              style={{ backgroundColor: meta.cardBg }}
            >
              <p className="font-black text-sm flex items-center gap-1">
                <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                {t('studio.179', { rating: avgRating.toFixed(1) })}
              </p>
              <p className="text-[11px] font-bold opacity-60">
                {t('studio.180', { count: totalReviews.toLocaleString('en-US') })}
              </p>
              {[...rated].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 3).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onExpand(p.id)}
                  className="w-full rounded-xl border border-black/10 px-2 py-2 flex items-center gap-2 text-right"
                >
                  <img src={p.imageUrl} alt={p.name} className="w-10 h-10 rounded-lg object-cover shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs font-black truncate">{p.name}</span>
                    <span className="block text-[10px] font-bold opacity-60">{t('studio.182', { count: p.reviewsCount })}</span>
                  </span>
                  <span className="flex gap-0.5 shrink-0">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <Star key={i} className={`w-3 h-3 ${i <= Math.round(p.rating || 0) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
                    ))}
                  </span>
                </button>
              ))}
            </div>
          )}
          {page === 'home' && isEasyOrders && eo.faq && eo.faq.length > 0 && (
            <div className="px-3 pt-3">
              <h3 className="font-black text-sm mb-2">{t('studio.143')}</h3>
              <div className="space-y-1.5">
                {eo.faq.map((item) => (
                  <div key={item.q} className="rounded-xl border-2 border-black/10 overflow-hidden" style={{ backgroundColor: meta.cardBg }}>
                    <button
                      type="button"
                      onClick={() => setEoFaqOpen(eoFaqOpen === item.q ? null : item.q)}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-black"
                    >
                      <span className="text-right">{item.q}</span>
                      <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${eoFaqOpen === item.q ? 'rotate-180' : ''}`} />
                    </button>
                    {eoFaqOpen === item.q && (
                      <p className="px-3 pb-2 text-[11px] font-bold opacity-70 leading-relaxed">{item.a}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {page === 'home' && config.sections.reviewsSection && !(isEasyOrders && (eo.reviewsSection ?? false)) && (
            <div
              className="mx-3 mt-3 rounded-2xl border-2 border-black/15 p-3 text-center"
              style={{ backgroundColor: meta.cardBg }}
            >
              {rated.length > 0 ? (
                <>
                  <p className="font-black text-sm flex items-center justify-center gap-1">
                    <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                    {t('studio.179', { rating: avgRating.toFixed(1) })}
                  </p>
                  <p className="text-xs font-bold opacity-60 mt-0.5">
                    {t('studio.181', { count: totalReviews.toLocaleString('en-US') })}
                  </p>
                </>
              ) : (
                <p className="text-xs font-bold opacity-60">{t('studio.144')}</p>
              )}
            </div>
          )}

          {page === 'about' && (
            <div
              className="mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4 space-y-2"
              style={{ backgroundColor: meta.cardBg }}
            >
              <h3 className="font-black text-sm">{t('studio.183', { store: config.storeName })}</h3>
              <p className="text-xs font-bold opacity-80 leading-relaxed">{config.tagline}</p>
              <p className="text-xs font-bold opacity-70 leading-relaxed">
                {t('studio.184', { store: config.storeName })}
              </p>
              {waDigits ? (
                <a
                  href={`https://wa.me/${waDigits}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block px-4 py-2 rounded-xl text-white text-xs font-black"
                  style={{ backgroundColor: 'var(--acc)' }}
                >
                  {t('studio.185', { number: config.whatsappNumber })}
                </a>
              ) : null}
            </div>
          )}

          {isEasyOrders && eoFooterKind === 'newsletter' && (
            <div
              className="mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4 text-center space-y-2"
              style={{ backgroundColor: meta.cardBg }}
            >
              <p className="font-black text-sm">{eo.newsletterTitle ?? t('studio.075')}</p>
              <p className="text-[11px] font-bold opacity-70">{eo.newsletterSubtitle ?? t('studio.076')}</p>
              <div className="flex gap-2">
                <input
                  type="email"
                  placeholder={t('studio.077')}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border-2 border-black/20 bg-white text-slate-900 text-xs font-bold outline-none"
                />
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl text-white text-xs font-black shrink-0"
                  style={{ backgroundColor: 'var(--acc)' }}
                >{t('studio.145')}</button>
              </div>
              <p className="text-[11px] font-black opacity-60">{getEoPaymentBadges(t).join(' • ')}</p>
            </div>
          )}
          {isEasyOrders && eoFooterKind === 'trust' && (
            <div
              className="mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4 space-y-2 text-center"
              style={{ backgroundColor: eo.trustFooterBg ?? '#C9B8A3', color: '#1F2937' }}
            >
              <p className="font-black text-sm">{config.storeName}</p>
              <p className="text-[11px] font-bold opacity-70">{t('studio.146')}</p>
              <div className="flex items-center justify-center gap-2">
                <span className="w-8 h-8 rounded-full bg-white/80 flex items-center justify-center">
                  <FacebookIcon className="w-4 h-4" />
                </span>
                <span className="w-8 h-8 rounded-full bg-white/80 flex items-center justify-center">
                  <InstagramIcon className="w-4 h-4" />
                </span>
              </div>
              <p className="text-[11px] font-black opacity-60">{getEoPaymentBadges(t).join(' • ')}</p>
            </div>
          )}

          {/* Store footer preview — contact, copyright, powered by */}
          <div
            className="mx-3 mt-3 rounded-2xl border-2 border-black/15 p-3 text-center space-y-1"
            style={{ backgroundColor: meta.cardBg }}
          >
            <p className="text-[11px] font-bold opacity-70">{t('studio.186', { number: config.whatsappNumber })}</p>
            <p className="text-[11px] font-bold opacity-70">{t('studio.187', { store: config.storeName })}</p>
            <p className="text-[11px] font-black opacity-80">powered by Sketch Order</p>
          </div>
        </div>
      )}

      {/* Sticky cart bar */}
      {screen === 'home' && cartCount > 0 && (
        <div
          className="sticky bottom-0 z-10 flex items-center gap-2 px-3 py-2.5 border-t-2 border-black/15"
          style={{ backgroundColor: meta.cardBg }}
        >
          <span className="flex-1 text-xs font-black">
            {t('studio.188', { count: cartCount, total: fmt(cartTotal) })}
          </span>
          <button
            type="button"
            onClick={() => {
              playClick();
              onScreenChange('cart');
            }}
            className="px-4 py-2 rounded-xl text-white text-xs font-black"
            style={{ backgroundColor: 'var(--acc)' }}
          >{t('studio.147')}</button>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Main Studio component
// ---------------------------------------------------------------------------

export const FullPageStoreStudio: React.FC<FullPageStoreStudioProps> = ({
  onBackToHome,
  onBuyAndDeploy,
  initialConfig = null,
  initialTemplateId,
  onOpenTemplatesPage,
}) => {
  const { t, lang } = useLanguage();
  const fmt = fmtWith(t);

  // Draft restore: same rules as before — restore the saved draft when no
  // explicit template was requested, or when the requested template IS the
  // draft's template. A different requested template starts fresh.
  const initialDraft = !initialConfig ? loadStudioDraft() : null;
  const draftMatchesRequest =
    !!initialDraft && (!initialTemplateId || initialTemplateId === initialDraft.templateId);
  // Old drafts / deep links may reference a removed template id — fall
  // back to Kaira (the first Figma template) instead of breaking.
  const isValidTemplate = (id: unknown): id is TemplateId =>
    typeof id === 'string' && STUDIO_TEMPLATES.some((t) => t.id === id);
  const initialId: TemplateId =
    (initialTemplateId && isValidTemplate(initialTemplateId) ? initialTemplateId : undefined) ||
    (initialConfig && isValidTemplate(initialConfig.templateId) ? initialConfig.templateId : undefined) ||
    (initialDraft && isValidTemplate(initialDraft.templateId) ? initialDraft.templateId : undefined) ||
    'kaira-fashion';
  const [selectedTemplateId, setSelectedTemplateId] = useState<TemplateId>(
    draftMatchesRequest ? initialDraft!.templateId : initialId,
  );
  const [storeConfig, setStoreConfig] = useState<CustomStoreConfig>(() => {
    const base = draftMatchesRequest
      ? initialDraft!.storeConfig
      : buildInitialStoreConfig(initialId, initialConfig);
    // Old drafts saved the scheme id only at the draft top level — stamp
    // it into the config itself so it travels with the order.
    const draftSchemeId = draftMatchesRequest ? readSchemeIdFromDraft(initialDraft) : null;
    return draftSchemeId && !base.colorSchemeId ? { ...base, colorSchemeId: draftSchemeId } : base;
  });
  const [selectedFont, setSelectedFont] = useState<FontId>(
    draftMatchesRequest && initialDraft?.selectedFont
      ? (initialDraft.selectedFont as FontId)
      : 'marhey',
  );
  // The template's own display font applies until the merchant picks a font
  // manually; switching templates resets to the new template's font.
  const [fontTouched, setFontTouched] = useState<boolean>(
    !!(draftMatchesRequest && initialDraft?.selectedFont),
  );

  // Modern color-scheme preset: one-click restyle for any template
  // (accent + light/dark tone). Restored from the draft; old drafts
  // without the field fall back to the template's own colours.
  const [selectedSchemeId, setSelectedSchemeId] = useState<string | null>(() =>
    draftMatchesRequest ? readSchemeIdFromDraft(initialDraft) : null,
  );

  // The initializers above already apply the draft / requested template on
  // mount; this effect only reacts to a LATER template change while the
  // Studio stays mounted. Skipping the first run keeps the restored draft intact.
  const initialTemplateAppliedRef = useRef(false);
  useEffect(() => {
    if (!initialTemplateId) return;
    if (!initialTemplateAppliedRef.current) {
      initialTemplateAppliedRef.current = true;
      return;
    }
    handleSelectTemplate(initialTemplateId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTemplateId]);

  // Studio chrome theme: LIGHT by default to match the website.
  const [studioDark, setStudioDark] = useState<boolean>(false);
  const [viewportMode, setViewportMode] = useState<ViewportMode>('mobile');
  const [livePreview, setLivePreview] = useState<boolean>(false);

  // Preview column width (measured): the frame is rendered at the true
  // device width and scaled down to fit. On a phone the column is only
  // ~390px wide, so a plain max-width:100% cap used to collapse tablet
  // (768px) and desktop (100%) to the same width as mobile — the toggle
  // looked dead even though the state changed.
  const previewColRef = useRef<HTMLDivElement | null>(null);
  const [previewColWidth, setPreviewColWidth] = useState(0);
  useEffect(() => {
    const el = previewColRef.current;
    if (!el) return;
    const update = () => setPreviewColWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Preview interaction state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [screen, setScreen] = useState<PreviewScreen>('home');
  const [selectedCategory, setSelectedCategory] = useState<string>(t('studio.026'));
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Collapsible panel
  const [openSection, setOpenSection] = useState<string>('identity');

  // Save
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [saveFlash, setSaveFlash] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const saveStudioDraft = (showFlash = false) => {
    try {
      localStorage.setItem(
        STUDIO_DRAFT_KEY,
        JSON.stringify({
          templateId: selectedTemplateId,
          storeConfig,
          selectedFont: fontTouched ? selectedFont : undefined,
          colorSchemeId: selectedSchemeId ?? undefined,
          savedAt: new Date().toISOString(),
        }),
      );
      setLastSavedAt(new Date().toLocaleTimeString('ar-EG'));
      if (showFlash) {
        playCheckmark();
        setSaveFlash(true);
        setTimeout(() => setSaveFlash(false), 2000);
      }
    } catch {}
    // Supabase: push the draft into the merchant's live store record when
    // one already exists (never creates a store by itself).
    try {
      if (isSupabaseConfigured) {
        const loggedSub = localStorage.getItem('sketch_logged_merchant');
        if (loggedSub) {
          void loadTenantStore(loggedSub).then((store) => {
            if (store) void saveTenantStore({ ...store, storeConfig });
          });
        }
      }
    } catch {}
  };

  useEffect(() => {
    const t = setTimeout(() => saveStudioDraft(false), 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeConfig, selectedTemplateId, selectedFont, fontTouched, selectedSchemeId]);

  const meta: StudioTemplateMeta =
    STUDIO_TEMPLATES.find((t) => t.id === selectedTemplateId) || STUDIO_TEMPLATES.find((t) => t.id === 'kaira-fashion') || STUDIO_TEMPLATES[0];

  // The scheme overrides the template's own colours in the preview:
  // accent (also written into storeConfig) + light/dark tone
  // (bgPage / cardBg / textColor). The template's hero/card layout and
  // font stay untouched.
  const activeScheme = getColorScheme(selectedSchemeId);
  const previewMeta: StudioTemplateMeta = activeScheme
    ? {
        ...meta,
        accentColor: activeScheme.accent,
        bgPage: activeScheme.bgPage,
        cardBg: activeScheme.cardBg,
        textColor: activeScheme.textColor,
        dark: activeScheme.dark,
      }
    : meta;

  const applyColorScheme = (id: string | null) => {
    playClick();
    const scheme = getColorScheme(id);
    setSelectedSchemeId(scheme ? scheme.id : null);
    // The scheme id is stamped into the config itself (next to the accent)
    // so it survives the whole path: draft -> order -> approval -> live store.
    setStoreConfig((p) => ({
      ...p,
      accentColor: scheme ? scheme.accent : meta.accentColor,
      colorSchemeId: scheme ? scheme.id : undefined,
    }));
  };

  const handleSelectTemplate = (tmplId: TemplateId) => {
    playPaperFlip();
    setSelectedTemplateId(tmplId);
    const next = buildInitialStoreConfig(tmplId);
    // A picked scheme survives a template switch: it restyles the new
    // template too (its accent overrides the new template's own accent).
    const scheme = getColorScheme(selectedSchemeId);
    if (scheme) {
      next.accentColor = scheme.accent;
      next.colorSchemeId = scheme.id;
    }
    setStoreConfig(next);
    setFontTouched(false);
    setCart([]);
    setSelectedCategory(t('studio.026'));
    setScreen('home');
    setExpandedId(null);
    setLivePreview(false);
  };

  const handleToggleSection = (key: SectionKey) => {
    playClick();
    setStoreConfig((prev) => ({
      ...prev,
      sections: { ...prev.sections, [key]: !prev.sections[key] },
    }));
  };

  const activeSectionsCount = getSectionDefs(t).filter((s) => storeConfig.sections[s.key]).length;

  const setImages = (patch: Partial<NonNullable<CustomStoreConfig['images']>>) => {
    setStoreConfig((prev) => ({ ...prev, images: { ...(prev.images || {}), ...patch } }));
  };

  // ---- Cart (badge starts at 0 / hidden when empty; each add is exactly +1) ----
  const addToCart = (p: CustomProduct) => {
    playCashSound();
    setCart((prev) => {
      const found = prev.find((i) => i.id === p.id);
      if (found) return prev.map((i) => (i.id === p.id ? { ...i, quantity: i.quantity + 1 } : i));
      return [...prev, { ...p, quantity: 1 }];
    });
  };
  const updateQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.id === id ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i))
        .filter((i) => i.quantity > 0),
    );
  };
  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((i) => i.id !== id));
  };

  // ---- Product add / edit / delete (same panel; no invented prices) ----
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formOriginalPrice, setFormOriginalPrice] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formError, setFormError] = useState('');

  const resetProductForm = () => {
    setEditingId(null);
    setFormName('');
    setFormPrice('');
    setFormOriginalPrice('');
    setFormCategory('');
    setFormImageUrl('');
    setFormError('');
  };

  const startEditProduct = (p: CustomProduct) => {
    playClick();
    setEditingId(p.id);
    setFormName(p.name);
    setFormPrice(String(p.price));
    setFormOriginalPrice(p.originalPrice ? String(p.originalPrice) : '');
    setFormCategory(p.category);
    setFormImageUrl(p.imageUrl);
    setFormError('');
    setOpenSection('products');
  };

  const submitProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(formPrice);
    if (!formName.trim()) {
      setFormError(t('studio.078'));
      return;
    }
    if (!price || price <= 0) {
      setFormError(t('studio.079'));
      return;
    }
    const original = Number(formOriginalPrice);
    // Old price is stored ONLY when the merchant enters one that is higher
    // than the price — never invented.
    const originalPrice = formOriginalPrice.trim() && original > price ? original : undefined;
    const category = formCategory || storeConfig.categories[0] || t('studio.026');
    const imageUrl = formImageUrl.trim() || meta.previewImage;

    if (editingId) {
      setStoreConfig((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === editingId
            ? { ...p, name: formName.trim(), price, originalPrice, category, imageUrl }
            : p,
        ),
      }));
    } else {
      const newP: CustomProduct = {
        id: `prod-${Date.now()}`,
        name: formName.trim(),
        price,
        originalPrice,
        category,
        imageUrl,
        description: '',
      };
      setStoreConfig((prev) => ({ ...prev, products: [newP, ...prev.products] }));
      playCashSound();
    }
    resetProductForm();
  };

  const deleteProduct = (id: string) => {
    playClick();
    // Tombstone the id so a Studio <-> portal merge never resurrects a
    // product deleted here (see mergeStoreConfigs in storePersistence.ts).
    setStoreConfig((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== id),
      deletedProductIds: [...(prev.deletedProductIds ?? []), id],
    }));
    setCart((prev) => prev.filter((i) => i.id !== id));
    if (editingId === id) resetProductForm();
  };

  // True device widths for the preview frame (px). The frame keeps its
  // real width and is scaled to fit the column, so switching modes always
  // changes what you see — even on a phone.
  const deviceWidth = viewportMode === 'mobile' ? 390 : viewportMode === 'tablet' ? 768 : 1280;
  const previewScale = previewColWidth > 0 ? Math.min(1, previewColWidth / deviceWidth) : 1;

  const previewProps = {
    config: storeConfig,
    meta: previewMeta,
    fontFamily: fontTouched ? FONT_FAMILIES[selectedFont] : meta.fontFamily,
    cart,
    onAddToCart: addToCart,
    onUpdateQty: updateQty,
    onRemoveFromCart: removeFromCart,
    screen,
    onScreenChange: setScreen,
    selectedCategory,
    onSelectCategory: setSelectedCategory,
    expandedId,
    onExpand: setExpandedId,
  };

  const dark = studioDark;
  const chromeCls = dark
    ? 'bg-[#111111] text-white border-zinc-700'
    : 'bg-[#FAF8F5] text-[#0F0F0F]';

  const topBtn =
    'shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-black/60 bg-white text-[#0F0F0F] text-xs font-black hover:border-[#D9722B] hover:text-[#D9722B] whitespace-nowrap sketch-shadow-sm';

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className={`min-h-screen ${chromeCls}`}
      style={
        dark
          ? undefined
          : {
              backgroundImage: 'radial-gradient(#0F0F0F14 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }
      }
    >
      {/* ------------------------------ Top bar ------------------------------ */}
      <header
        className={`sticky top-0 z-30 border-b-2 ${
          dark ? 'bg-[#111111]/95 border-zinc-700' : 'bg-[#FAF8F5]/95 border-black'
        } backdrop-blur-sm`}
      >
        <div className="flex items-center gap-2 px-3 py-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              playClick();
              onBackToHome();
            }}
            className={topBtn}
            title={t('studio.080')}
          >
            <ArrowRight className="w-4 h-4" />
            <span>{t('hero.003')}</span>
          </button>

          <select
            value={selectedTemplateId}
            onChange={(e) => handleSelectTemplate(e.target.value as TemplateId)}
            className={`${topBtn} max-w-44 cursor-pointer`}
            title={t('studio.081')}
            aria-label={t('studio.081')}
          >
            {STUDIO_TEMPLATES.map((tmpl) => (
              <option key={tmpl.id} value={tmpl.id}>
                {tplName(tmpl, t)}
              </option>
            ))}
          </select>

          {onOpenTemplatesPage && (
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenTemplatesPage();
              }}
              className={topBtn}
              title={t('studio.082')}
            >
              <Layers className="w-4 h-4" />
              <span>{t('studio.149')}</span>
            </button>
          )}

          <div
            className="flex items-center rounded-xl border-2 border-black/60 overflow-hidden shrink-0 bg-white"
            role="group"
            aria-label={t('studio.083')}
          >
            {(
              [
                { id: 'mobile', label: t('studio.084'), icon: <Smartphone className="w-4 h-4" /> },
                { id: 'tablet', label: t('studio.085'), icon: <Tablet className="w-4 h-4" /> },
                { id: 'desktop', label: t('studio.086'), icon: <Monitor className="w-4 h-4" /> },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  playClick();
                  setViewportMode(d.id);
                }}
                className={`px-2.5 py-1.5 text-xs font-black flex items-center gap-1 ${
                  viewportMode === d.id ? 'bg-[#D9722B] text-white' : 'text-[#0F0F0F] hover:bg-zinc-100'
                }`}
                title={d.label}
              >
                {d.icon}
                <span className="hidden sm:inline">{d.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              playClick();
              setStudioDark(!studioDark);
            }}
            className={topBtn}
            title={dark ? t('studio.087') : t('studio.088')}
          >
            {dark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-800" />}
          </button>

          <button
            type="button"
            onClick={() => saveStudioDraft(true)}
            className={
              saveFlash
                ? 'shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-emerald-500 bg-emerald-500 text-white text-xs font-black whitespace-nowrap'
                : topBtn
            }
            title={t('studio.089')}
          >
            {saveFlash ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{saveFlash ? t('studio.090') : t('studio.091')}</span>
            {lastSavedAt && !saveFlash && (
              <span className="hidden md:inline opacity-60 text-[11px]">{t('studio.189', { time: lastSavedAt })}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              setScreen('home');
              setLivePreview(true);
            }}
            className={topBtn}
            title={t('studio.092')}
          >
            <Eye className="w-4 h-4" />
            <span>{t('studio.150')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onBuyAndDeploy(storeConfig);
            }}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black text-white bg-[#D9722B] hover:bg-[#C25E1D] border-2 border-[#D9722B] whitespace-nowrap"
            title={t('studio.093')}
          >
            <Rocket className="w-4 h-4" />
            <span>{t('studio.151')}</span>
          </button>
        </div>
      </header>

      {/* ------------------------------ Main ------------------------------ */}
      <main className="mx-auto max-w-7xl px-3 sm:px-4 py-4 flex flex-col lg:flex-row gap-4 items-start">
        {/* Preview — first on mobile */}
        <div ref={previewColRef} className="order-1 lg:order-2 flex-1 min-w-0 w-full">
          <div className="flex items-center justify-between mb-1 px-1">
            <p className="text-xs font-black">{t('studio.190', { name: tplName(meta, t) })}</p>
            <p className="text-[11px] font-bold opacity-60">
              {viewportMode === 'mobile' ? t('studio.094') : viewportMode === 'tablet' ? t('studio.095') : t('studio.096')}
            </p>
          </div>
          <div className="w-full overflow-hidden" style={{ height: 620 * previewScale }}>
            <div
              className="mx-auto border-2 border-black rounded-2xl bg-white overflow-hidden shadow-[4px_4px_0_#000]"
              style={{ width: deviceWidth, transform: `scale(${previewScale})`, transformOrigin: 'top center' }}
            >
              <div className="h-[620px] overflow-y-auto">
                <StorefrontPreview {...previewProps} idPrefix="studio" />
              </div>
            </div>
          </div>
          <p className="text-[11px] font-bold opacity-60 text-center mt-2">{t('studio.152')}</p>
        </div>

        {/* Controls */}
        <div className="order-2 lg:order-1 w-full lg:w-[380px] shrink-0 space-y-3">
          <Panel
            title={t('studio.097')}
            icon={<Store className="w-4 h-4" />}
            open={openSection === 'identity'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'identity' ? '' : 'identity')}
          >
            <Field label={t('studio.098')}>
              <input
                value={storeConfig.storeName}
                onChange={(e) => setStoreConfig((p) => ({ ...p, storeName: e.target.value }))}
                className={textInputCls}
              />
            </Field>
            <Field label={t('studio.099')}>
              <input
                value={storeConfig.tagline}
                onChange={(e) => setStoreConfig((p) => ({ ...p, tagline: e.target.value }))}
                className={textInputCls}
              />
            </Field>
            <Field label={t('studio.100')}>
              <input
                value={storeConfig.whatsappNumber}
                onChange={(e) => setStoreConfig((p) => ({ ...p, whatsappNumber: e.target.value }))}
                className={textInputCls}
                dir="ltr"
                placeholder="01xxxxxxxxx"
              />
            </Field>
            <div>
              <span className="block text-xs font-black mb-1">{t('studio.153')}</span>
              <ImageUpload
                label={t('studio.101')}
                value={storeConfig.images?.logo}
                onChange={(v) => setImages({ logo: v })}
                onClear={() => setImages({ logo: undefined })}
                onError={setUploadError}
              />
            </div>
            {uploadError && <p className="text-xs font-bold text-red-500">{uploadError}</p>}
          </Panel>

          <Panel
            title={t('studio.102')}
            icon={<Sparkles className="w-4 h-4" />}
            open={openSection === 'schemes'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'schemes' ? '' : 'schemes')}
          >
            <p className="text-xs font-bold opacity-70">{t('studio.154')}</p>
            <div className="grid grid-cols-2 gap-2">
              {COLOR_SCHEMES.map((s) => {
                const active = selectedSchemeId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => applyColorScheme(s.id)}
                    className={`rounded-xl border-2 overflow-hidden text-right transition-all ${
                      active
                        ? 'border-[#D9722B] ring-2 ring-[#D9722B]'
                        : 'border-black/40 hover:border-black'
                    }`}
                  >
                    <span
                      className="flex items-center gap-1.5 px-2 py-2"
                      style={{ backgroundColor: s.bgPage }}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/20"
                        style={{ backgroundColor: s.accent }}
                      />
                      <span
                        className="text-[11px] font-black truncate"
                        style={{ color: s.textColor }}
                      >
                        {colorSchemeName(s, t)}
                      </span>
                      {active && (
                        <Check className="w-3.5 h-3.5 shrink-0" style={{ color: s.textColor }} />
                      )}
                    </span>
                    <span className="block px-2 pb-1.5 text-[10px] font-bold opacity-60">
                      {colorSchemeHint(s, t)}
                    </span>
                  </button>
                );
              })}
            </div>
            {selectedSchemeId && (
              <button
                type="button"
                onClick={() => applyColorScheme(null)}
                className="w-full px-3 py-2 rounded-xl border-2 border-black/40 text-xs font-black hover:border-black"
              >
                <Undo2 className="w-3.5 h-3.5 inline" /> {t('studio.191', { name: tplName(meta, t) })}
              </button>
            )}
            <p className="text-[11px] font-bold opacity-60 leading-relaxed">{t('studio.155')}</p>
          </Panel>

          <Panel
            title={t('studio.103')}
            icon={<Palette className="w-4 h-4" />}
            open={openSection === 'colors'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'colors' ? '' : 'colors')}
          >
            <div>
              <span className="block text-xs font-black mb-1">{t('studio.156')}</span>
              <div className="flex flex-wrap gap-2">
                {getAccentOptions(t).map((col) => (
                  <button
                    key={col.hex}
                    type="button"
                    title={col.name}
                    onClick={() => {
                      playClick();
                      setStoreConfig((p) => ({ ...p, accentColor: col.hex }));
                    }}
                    className={`w-9 h-9 rounded-xl border-2 transition-all ${
                      storeConfig.accentColor === col.hex
                        ? 'border-black scale-110 ring-2 ring-[#D9722B]'
                        : 'border-black/40 hover:border-black'
                    }`}
                    style={{ backgroundColor: col.hex }}
                  />
                ))}
              </div>
              <p className="text-xs font-bold opacity-70 mt-1.5">{t('studio.157')}{' '}<span dir="ltr">{storeConfig.accentColor}</span>
              </p>
            </div>
            <div>
              <span className="block text-xs font-black mb-1">{t('studio.158')}</span>
              <div className="grid grid-cols-2 gap-2">
                {getFontOptions(t).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      playClick();
                      setSelectedFont(f.id);
                      setFontTouched(true);
                    }}
                    className={`px-3 py-2 rounded-xl border-2 text-xs font-black ${
                      selectedFont === f.id
                        ? 'border-[#D9722B] bg-[#D9722B]/10 text-[#D9722B]'
                        : 'border-black/40 hover:border-black'
                    }`}
                    style={{ fontFamily: FONT_FAMILIES[f.id] }}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            </div>
          </Panel>

          <Panel
            title={t('studio.104')}
            icon={<Layers className="w-4 h-4" />}
            open={openSection === 'sections'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'sections' ? '' : 'sections')}
          >
            <p className="text-xs font-bold opacity-70">
              {t('studio.192', { count: activeSectionsCount })}
            </p>
            {getSectionDefs(t).map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => handleToggleSection(s.key)}
                className="w-full flex items-center gap-2 rounded-xl border-2 border-black/20 px-3 py-2 hover:border-black text-right"
              >
                <span
                  className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${
                    storeConfig.sections[s.key]
                      ? 'bg-[#D9722B] border-[#D9722B] text-white'
                      : 'border-black/40'
                  }`}
                >
                  {storeConfig.sections[s.key] && <Check className="w-3.5 h-3.5" />}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-xs font-black">{s.label}</span>
                  <span className="block text-[11px] font-bold opacity-60">{s.hint}</span>
                </span>
                <span className="text-[11px] font-black opacity-70 shrink-0">
                  {storeConfig.sections[s.key] ? t('studio.105') : t('studio.106')}
                </span>
              </button>
            ))}
          </Panel>

          <Panel
            title={t('studio.193', { count: storeConfig.products.length })}
            icon={<Package className="w-4 h-4" />}
            open={openSection === 'products'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'products' ? '' : 'products')}
          >
            <form
              onSubmit={submitProduct}
              className="space-y-2 rounded-xl border-2 border-dashed border-black/30 p-3"
            >
              <p className="text-xs font-black">{editingId ? t('studio.107') : t('studio.108')}</p>
              <Field label={t('studio.109')}>
                <input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className={textInputCls}
                  placeholder={t('studio.110')}
                />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label={t('studio.111')}>
                  <input
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className={textInputCls}
                    inputMode="decimal"
                    dir="ltr"
                    placeholder="500"
                  />
                </Field>
                <Field label={t('studio.112')}>
                  <input
                    value={formOriginalPrice}
                    onChange={(e) => setFormOriginalPrice(e.target.value)}
                    className={textInputCls}
                    inputMode="decimal"
                    dir="ltr"
                    placeholder="650"
                  />
                </Field>
              </div>
              <Field label={t('studio.113')}>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  className={textInputCls}
                >
                  <option value="">{t('studio.159')}</option>
                  {[t('studio.026'), ...storeConfig.categories.filter((c) => c !== t('studio.026'))].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <div>
                <span className="block text-xs font-black mb-1">{t('studio.114')}</span>
                <ImageUpload
                  label={t('studio.114')}
                  value={formImageUrl || undefined}
                  onChange={setFormImageUrl}
                  onClear={() => setFormImageUrl('')}
                  onError={setFormError}
                />
                <input
                  value={formImageUrl}
                  onChange={(e) => setFormImageUrl(e.target.value)}
                  className={`${textInputCls} mt-2`}
                  placeholder={t('studio.115')}
                  dir="ltr"
                />
              </div>
              {formError && <p className="text-xs font-bold text-red-500">{formError}</p>}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-[#D9722B] text-white text-xs font-black flex items-center justify-center gap-1 hover:bg-[#C25E1D]"
                >
                  {editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  {editingId ? t('studio.089') : t('studio.116')}
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetProductForm}
                    className="px-3 py-2 rounded-xl border-2 border-black/40 text-xs font-black"
                  >{t('studio.160')}</button>
                )}
              </div>
            </form>

            <div className="space-y-2">
              {storeConfig.products.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 rounded-xl border-2 border-black/15 bg-white p-2"
                >
                  <img
                    src={p.imageUrl}
                    alt={p.name}
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black truncate" dir="auto">
                      {p.name}
                    </p>
                    <p className="text-[11px] font-bold opacity-60">
                      {fmt(p.price)}
                      {p.originalPrice && p.originalPrice > p.price ? (
                        <span className="line-through mr-1">{fmt(p.originalPrice)}</span>
                      ) : null}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startEditProduct(p)}
                    className="p-2 rounded-lg border-2 border-black/30 hover:border-[#D9722B] hover:text-[#D9722B] shrink-0"
                    title={t('studio.117')}
                    aria-label={t('studio.194', { name: p.name })}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteProduct(p.id)}
                    className="p-2 rounded-lg border-2 border-red-300 text-red-500 hover:bg-red-50 shrink-0"
                    title={t('studio.118')}
                    aria-label={t('studio.195', { name: p.name })}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            title={t('studio.119')}
            icon={<ImageIcon className="w-4 h-4" />}
            open={openSection === 'images'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'images' ? '' : 'images')}
          >
            <div>
              <span className="block text-xs font-black mb-1">{t('studio.161')}</span>
              <ImageUpload
                label={t('studio.120')}
                value={storeConfig.images?.hero}
                onChange={(v) => setImages({ hero: v })}
                onClear={() => setImages({ hero: undefined })}
                onError={setUploadError}
              />
            </div>
            <div>
              <span className="block text-xs font-black mb-1">{t('studio.162')}</span>
              <ImageUpload
                label={t('studio.121')}
                value={storeConfig.images?.banner}
                onChange={(v) => setImages({ banner: v })}
                onClear={() => setImages({ banner: undefined })}
                onError={setUploadError}
              />
            </div>
            {uploadError && <p className="text-xs font-bold text-red-500">{uploadError}</p>}
            <p className="text-[11px] font-bold opacity-60 leading-relaxed">{t('studio.163')}</p>
          </Panel>

          {/* Buy card */}
          <div className="rounded-2xl border-2 border-black bg-[#D9722B] text-white p-4 shadow-[3px_3px_0_#000]">
            <p className="font-black text-sm">{t('studio.164')}</p>
            <p className="text-xs font-bold opacity-90 mt-1 leading-relaxed">{t('studio.165')}</p>
            <button
              type="button"
              onClick={() => {
                playClick();
                onBuyAndDeploy(storeConfig);
              }}
              className="mt-3 w-full py-2.5 rounded-xl bg-white text-[#D9722B] font-black text-sm flex items-center justify-center gap-1.5 hover:bg-zinc-100"
            >
              <Rocket className="w-4 h-4" />{t('studio.166')}</button>
          </div>
        </div>
      </main>

      {/* ------------------------------ Fullscreen live preview ------------------------------ */}
      {livePreview && (
        <div dir="rtl" className="fixed inset-0 z-50 bg-[#FAF8F5] text-[#0F0F0F] flex flex-col">
          <div className="border-b-2 border-black bg-white px-3 py-2 flex items-center gap-2 overflow-x-auto shrink-0">
            <p className="flex-1 min-w-0 text-xs sm:text-sm font-black truncate">
              {t('studio.196', { store: storeConfig.storeName })}
            </p>
            <button
              type="button"
              onClick={() => {
                playClick();
                setLivePreview(false);
              }}
              className="shrink-0 px-3 py-1.5 rounded-xl border-2 border-black/60 text-xs font-black hover:border-[#D9722B] hover:text-[#D9722B] whitespace-nowrap"
            >{t('studio.167')}</button>
            <button
              type="button"
              onClick={() => {
                playClick();
                onBuyAndDeploy(storeConfig);
              }}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-[#D9722B] text-white text-xs font-black hover:bg-[#C25E1D] whitespace-nowrap"
            >{t('studio.168')}</button>
          </div>
          <div className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-3xl bg-white border-x-2 border-black min-h-full">
              <StorefrontPreview {...previewProps} idPrefix="live" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
