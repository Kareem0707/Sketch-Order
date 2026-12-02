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
// Template data lives in ./studioData.ts — 37 templates sourced from real
// free Figma Community designs (CC BY 4.0, credited per template).
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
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
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Sun,
  Tablet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct, CustomStoreConfig, TemplateId } from '../types';
import {
  STUDIO_DRAFT_KEY,
  STUDIO_TEMPLATES,
  buildInitialStoreConfig,
  loadStudioDraft,
} from './studioData';
import type { StudioTemplateMeta } from './studioData';
import {
  COLOR_SCHEMES,
  getColorScheme,
  readSchemeIdFromDraft,
} from './studioColorSchemes';
import { playCashSound, playCheckmark, playClick, playPaperFlip } from '../utils/soundEffects';
import { isSupabaseConfigured } from '../lib/supabase';
import { loadTenantStore, saveTenantStore } from '../lib/storePersistence';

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

const FONT_OPTIONS: { id: FontId; name: string }[] = [
  { id: 'marhey', name: 'Marhey (سكتش)' },
  { id: 'cairo', name: 'Cairo (عصري)' },
  { id: 'alex', name: 'Alexandria (هندسي)' },
  { id: 'tajawal', name: 'Tajawal (فخم)' },
];

const ACCENT_OPTIONS: { name: string; hex: string }[] = [
  { name: 'وشاح الكاراكتر', hex: '#D9722B' },
  { name: 'أزرق كهربائي', hex: '#38BDF8' },
  { name: 'كحلي ملكي', hex: '#0F172A' },
  { name: 'سايبر نيون', hex: '#10B981' },
  { name: 'بنفسجي رويال', hex: '#9333EA' },
  { name: 'أحمر ناري', hex: '#DC2626' },
];

type SectionKey = 'heroBanner' | 'categoriesBar' | 'bestSellers' | 'flashSale' | 'reviewsSection';
const SECTION_DEFS: { key: SectionKey; label: string; hint: string }[] = [
  { key: 'heroBanner', label: 'بانر الهيرو', hint: 'صورة واسم المتجر في الأعلى' },
  { key: 'categoriesBar', label: 'شريط الفئات', hint: 'أزرار تصفية المنتجات' },
  { key: 'bestSellers', label: 'شبكة المنتجات', hint: 'بطاقات المنتجات والأسعار' },
  { key: 'flashSale', label: 'قسم العروض', hint: 'المنتجات المخفّضة فقط' },
  { key: 'reviewsSection', label: 'قسم التقييمات', hint: 'تقييم المتجر الإجمالي' },
];

const fmt = (n: number) => `${n.toLocaleString('en-US')} ج.م`;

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
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onError('اختار ملف صورة (JPG أو PNG)');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onError('حجم الصورة أكبر من 2MB — اختار صورة أصغر');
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
            >
              استبدال الصورة
            </button>
            <button
              type="button"
              onClick={onClear}
              className="px-3 py-1.5 rounded-lg border-2 border-red-300 text-red-500 text-xs font-black hover:bg-red-50 flex items-center justify-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              حذف
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full py-2.5 rounded-xl border-2 border-dashed border-black/40 text-xs font-black flex items-center justify-center gap-1.5 hover:border-[#D9722B] hover:text-[#D9722B]"
        >
          <Upload className="w-4 h-4" />
          رفع {label} (حد أقصى 2MB)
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
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const cartTotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const categories = ['الكل', ...config.categories.filter((c) => c !== 'الكل')];
  const filtered =
    selectedCategory === 'الكل'
      ? config.products
      : config.products.filter((p) => p.category === selectedCategory);
  const discounted = config.products.filter((p) => p.originalPrice && p.originalPrice > p.price);
  // Bought-store pages: the preview mirrors the live store's 4 pages
  // (home / offers / products / about) so the client sees the complete
  // website while customizing. The cart screen keeps its own state.
  const page: 'home' | 'offers' | 'products' | 'about' =
    screen === 'offers' || screen === 'products' || screen === 'about' ? screen : 'home';
  const gridList = page === 'offers' ? discounted : filtered;
  const showGrid = page !== 'about' && (page !== 'home' || config.sections.bestSellers);
  const rated = config.products.filter((p) => p.rating);
  const avgRating = rated.length
    ? rated.reduce((s, p) => s + (p.rating || 0), 0) / rated.length
    : 0;
  const totalReviews = rated.reduce((s, p) => s + (p.reviewsCount || 0), 0);
  const waDigits = config.whatsappNumber.replace(/\D/g, '').replace(/^0/, '20');
  const waText = encodeURIComponent(
    `أهلاً ${config.storeName}! عايز أطلب:\n${cart
      .map((i) => `- ${i.name} × ${i.quantity} = ${fmt(i.price * i.quantity)}`)
      .join('\n')}\nالإجمالي: ${fmt(cartTotal)}`,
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
      {/* Store header */}
      <div
        className="sticky top-0 z-10 flex items-center gap-2 px-3 py-2 border-b-2 border-black/10"
        style={{ backgroundColor: meta.cardBg }}
      >
        {config.images?.logo ? (
          <img src={config.images.logo} alt="شعار المتجر" className="w-9 h-9 rounded-full border-2 border-black/20 object-cover shrink-0" />
        ) : (
          <span
            className="w-9 h-9 rounded-full text-white text-sm font-black flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--acc)' }}
          >
            {config.storeName.trim().charAt(0) || 'م'}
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
          title="سلة التسوق"
          aria-label="سلة التسوق"
        >
          <ShoppingBag className="w-4 h-4" />
          {cartCount > 0 && (
            <span className="absolute -top-1.5 -left-1.5 min-w-5 h-5 px-1 rounded-full bg-[#D9722B] text-white text-[11px] font-black flex items-center justify-center">
              {cartCount}
            </span>
          )}
        </button>
      </div>

      {/* Store pages tabs — same 4 pages as the bought live store */}
      {screen !== 'cart' && (
        <div className="flex gap-1.5 px-3 py-2 overflow-x-auto border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg }}>
          {([
            ['home', 'الرئيسية'],
            ['offers', 'العروض'],
            ['products', 'المنتجات'],
            ['about', 'عن المتجر'],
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
            <ArrowRight className="w-4 h-4" />
            متابعة التصفح
          </button>
          <h3 className="font-black text-base">سلة التسوق</h3>
          {cart.length === 0 ? (
            <p className="text-sm font-bold opacity-60 py-6 text-center">السلة فارغة — أضف منتجات من المتجر.</p>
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
                        aria-label="تقليل الكمية"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center text-sm font-black">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, 1)}
                        className="w-6 h-6 rounded-lg border-2 border-black/40 font-black flex items-center justify-center"
                        aria-label="زيادة الكمية"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveFromCart(item.id)}
                        className="w-6 h-6 rounded-lg border-2 border-red-300 text-red-500 flex items-center justify-center"
                        aria-label="حذف من السلة"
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
                <span className="text-sm font-black">الإجمالي</span>
                <span className="text-base font-black">{fmt(cartTotal)}</span>
              </div>
              {waDigits ? (
                <a
                  href={`https://wa.me/${waDigits}?text=${waText}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-center py-2.5 rounded-xl text-white text-sm font-black"
                  style={{ backgroundColor: 'var(--acc)' }}
                >
                  إتمام الطلب عبر واتساب
                </a>
              ) : null}
              <p className="text-[11px] font-bold opacity-60 text-center">
                هذه معاينة — الطلب يصل واتساب المتجر مباشرة بعد النشر.
              </p>
            </>
          )}
        </div>
      ) : (
        /* ------------------------------ Home screen ------------------------------ */
        <div style={{ backgroundColor: meta.bgPage }} className="pb-4">
          {page === 'home' && config.sections.heroBanner && (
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
                    >
                      تسوّق الآن
                    </button>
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
                    >
                      تسوّق الآن
                    </button>
                  </div>
                </div>
              ) : meta.heroStyle === 'banner' ? (
                <div>
                  <div className="px-4 py-3 text-center text-white" style={{ backgroundColor: 'var(--acc)' }}>
                    <p className="text-sm font-black">🔥 {config.tagline}</p>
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
                  >
                    تسوّق الآن
                  </button>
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
                    >
                      تسوّق الآن
                    </button>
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
                    >
                      تسوّق الآن
                    </button>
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
                    >
                      تسوّق الآن
                    </button>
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

          {showGrid && (
            <div id={`${idPrefix}-products`} className="px-3 pt-1">
              <h3 className="font-black text-sm mb-2">{page === 'offers' ? 'العروض والخصومات' : page === 'products' ? 'كل المنتجات' : 'منتجات المتجر'}</h3>
              {gridList.length === 0 ? (
                <p className="text-sm font-bold opacity-60 py-6 text-center">
                  {page === 'offers' ? 'لا توجد عروض حالياً — أضف سعراً قديماً لأي منتج لتظهر عروضه هنا.' : 'لا توجد منتجات في هذا القسم بعد.'}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {gridList.map((p) => {
                    const expanded = expandedId === p.id;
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
                        className={cardCls}
                        style={{ backgroundColor: meta.cardBg }}
                      >
                        <button
                          type="button"
                          onClick={() => onExpand(expanded ? null : p.id)}
                          className="block w-full text-right"
                        >
                          <img src={p.imageUrl} alt={p.name} className={imgCls} />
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
                            <p className="text-sm font-black mt-1">
                              {fmt(p.price)}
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
                        {expanded && p.description && (
                          <p className="px-2 pb-1 text-[11px] font-bold opacity-70 leading-relaxed">{p.description}</p>
                        )}
                        <div className="px-2 pb-2">
                          <button
                            type="button"
                            onClick={() => onAddToCart(p)}
                            className="w-full py-2 rounded-xl text-white text-xs font-black flex items-center justify-center gap-1"
                            style={{ backgroundColor: 'var(--acc)' }}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            أضف للسلة
                          </button>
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
                <img src={config.images.banner} alt="عروض المتجر" className="w-full h-20 object-cover" />
              )}
              <div className="p-3">
                <p className="font-black text-sm">🔥 عروض اليوم</p>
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
                          خصم {Math.round((1 - p.price / (p.originalPrice || p.price)) * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs font-bold opacity-60 mt-1 leading-relaxed">
                    لا توجد عروض حالياً — أضف سعراً قديماً لأي منتج لتظهر عروضه هنا.
                  </p>
                )}
              </div>
            </div>
          )}

          {page === 'home' && config.sections.reviewsSection && (
            <div
              className="mx-3 mt-3 rounded-2xl border-2 border-black/15 p-3 text-center"
              style={{ backgroundColor: meta.cardBg }}
            >
              {rated.length > 0 ? (
                <>
                  <p className="font-black text-sm flex items-center justify-center gap-1">
                    <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                    {avgRating.toFixed(1)} — تقييم المتجر
                  </p>
                  <p className="text-xs font-bold opacity-60 mt-0.5">
                    بناءً على {totalReviews.toLocaleString('en-US')} تقييم من عملاء المتجر
                  </p>
                </>
              ) : (
                <p className="text-xs font-bold opacity-60">لا توجد تقييمات بعد — ستظهر هنا تقييمات عملائك.</p>
              )}
            </div>
          )}

          {page === 'about' && (
            <div
              className="mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4 space-y-2"
              style={{ backgroundColor: meta.cardBg }}
            >
              <h3 className="font-black text-sm">عن {config.storeName}</h3>
              <p className="text-xs font-bold opacity-80 leading-relaxed">{config.tagline}</p>
              <p className="text-xs font-bold opacity-70 leading-relaxed">
                متجر {config.storeName} — تسوّق أونلاين بسهولة: ادفع عند الاستلام أو عبر إنستاباي، والشحن سريع لجميع المحافظات خلال 24-48 ساعة.
              </p>
              {waDigits ? (
                <a
                  href={`https://wa.me/${waDigits}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block px-4 py-2 rounded-xl text-white text-xs font-black"
                  style={{ backgroundColor: 'var(--acc)' }}
                >
                  تواصل واتساب — {config.whatsappNumber}
                </a>
              ) : null}
            </div>
          )}

          {/* Store footer preview — contact, copyright, powered by */}
          <div
            className="mx-3 mt-3 rounded-2xl border-2 border-black/15 p-3 text-center space-y-1"
            style={{ backgroundColor: meta.cardBg }}
          >
            <p className="text-[11px] font-bold opacity-70">تواصل: {config.whatsappNumber}</p>
            <p className="text-[11px] font-bold opacity-70">جميع الحقوق محفوظة © 2026 {config.storeName}</p>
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
            {cartCount} منتج — {fmt(cartTotal)}
          </span>
          <button
            type="button"
            onClick={() => {
              playClick();
              onScreenChange('cart');
            }}
            className="px-4 py-2 rounded-xl text-white text-xs font-black"
            style={{ backgroundColor: 'var(--acc)' }}
          >
            عرض السلة
          </button>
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

  // Preview interaction state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [screen, setScreen] = useState<PreviewScreen>('home');
  const [selectedCategory, setSelectedCategory] = useState<string>('الكل');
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
    STUDIO_TEMPLATES.find((t) => t.id === selectedTemplateId) || STUDIO_TEMPLATES[0];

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
    // so it survives the whole path: draft → order → approval → live store.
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
    setSelectedCategory('الكل');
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

  const activeSectionsCount = SECTION_DEFS.filter((s) => storeConfig.sections[s.key]).length;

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
      setFormError('اكتب اسم المنتج');
      return;
    }
    if (!price || price <= 0) {
      setFormError('اكتب سعر صحيح أكبر من صفر');
      return;
    }
    const original = Number(formOriginalPrice);
    // Old price is stored ONLY when the merchant enters one that is higher
    // than the price — never invented.
    const originalPrice = formOriginalPrice.trim() && original > price ? original : undefined;
    const category = formCategory || storeConfig.categories[0] || 'الكل';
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
    // Tombstone the id so a Studio ⇄ portal merge never resurrects a
    // product deleted here (see mergeStoreConfigs in storePersistence.ts).
    setStoreConfig((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== id),
      deletedProductIds: [...(prev.deletedProductIds ?? []), id],
    }));
    setCart((prev) => prev.filter((i) => i.id !== id));
    if (editingId === id) resetProductForm();
  };

  const frameWidth =
    viewportMode === 'mobile' ? '390px' : viewportMode === 'tablet' ? '768px' : '100%';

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
    ? 'bg-[#0F172A] text-white border-zinc-700'
    : 'bg-[#FAF8F5] text-[#0F0F0F]';

  const topBtn =
    'shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-black/60 bg-white text-[#0F0F0F] text-xs font-black hover:border-[#D9722B] hover:text-[#D9722B] whitespace-nowrap';

  return (
    <div
      dir="rtl"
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
          dark ? 'bg-[#0F172A]/95 border-zinc-700' : 'bg-[#FAF8F5]/95 border-black'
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
            title="الرجوع للرئيسية"
          >
            <ArrowRight className="w-4 h-4" />
            <span>الرئيسية</span>
          </button>

          <select
            value={selectedTemplateId}
            onChange={(e) => handleSelectTemplate(e.target.value as TemplateId)}
            className={`${topBtn} max-w-44 cursor-pointer`}
            title="اختيار القالب"
            aria-label="اختيار القالب"
          >
            {STUDIO_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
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
              title="تصفح كل القوالب"
            >
              <Layers className="w-4 h-4" />
              <span>كل القوالب</span>
            </button>
          )}

          <div
            className="flex items-center rounded-xl border-2 border-black/60 overflow-hidden shrink-0 bg-white"
            role="group"
            aria-label="حجم المعاينة"
          >
            {(
              [
                { id: 'mobile', label: 'موبايل', icon: <Smartphone className="w-4 h-4" /> },
                { id: 'tablet', label: 'تابلت', icon: <Tablet className="w-4 h-4" /> },
                { id: 'desktop', label: 'كمبيوتر', icon: <Monitor className="w-4 h-4" /> },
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
            title={dark ? 'التبديل للثيم الفاتح' : 'التبديل للثيم الداكن'}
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
            title="حفظ التعديلات"
          >
            {saveFlash ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{saveFlash ? 'تم الحفظ ✓' : 'حفظ'}</span>
            {lastSavedAt && !saveFlash && (
              <span className="hidden md:inline opacity-60 text-[11px]">آخر حفظ: {lastSavedAt}</span>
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
            title="معاينة المتجر كعميل حقيقي"
          >
            <Eye className="w-4 h-4" />
            <span>معاينة المتجر لايف</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onBuyAndDeploy(storeConfig);
            }}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black text-white bg-[#D9722B] hover:bg-[#C25E1D] border-2 border-[#D9722B] whitespace-nowrap"
            title="نشر وحجز المتجر"
          >
            <Rocket className="w-4 h-4" />
            <span>امتلك موقعك</span>
          </button>
        </div>
      </header>

      {/* ------------------------------ Main ------------------------------ */}
      <main className="mx-auto max-w-7xl px-3 sm:px-4 py-4 flex flex-col lg:flex-row gap-4 items-start">
        {/* Preview — first on mobile */}
        <div className="order-1 lg:order-2 flex-1 min-w-0 w-full">
          <div className="flex items-center justify-between mb-1 px-1">
            <p className="text-xs font-black">معاينة حية — {meta.name}</p>
            <p className="text-[11px] font-bold opacity-60">
              {viewportMode === 'mobile' ? 'موبايل 390px' : viewportMode === 'tablet' ? 'تابلت 768px' : 'كمبيوتر 100%'}
            </p>
          </div>
          <div
            className="mx-auto border-2 border-black rounded-2xl bg-white overflow-hidden shadow-[4px_4px_0_#000]"
            style={{ width: frameWidth, maxWidth: '100%' }}
          >
            <div className="h-[620px] overflow-y-auto">
              <StorefrontPreview {...previewProps} idPrefix="studio" />
            </div>
          </div>
          <p className="text-[11px] font-bold opacity-60 text-center mt-2">
            دي معاينة حية — أي تعديل من اللوحة بيظهر هنا فوراً.
          </p>
        </div>

        {/* Controls */}
        <div className="order-2 lg:order-1 w-full lg:w-[380px] shrink-0 space-y-3">
          <Panel
            title="الهوية — اسم المتجر والشعار"
            icon={<Store className="w-4 h-4" />}
            open={openSection === 'identity'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'identity' ? '' : 'identity')}
          >
            <Field label="اسم المتجر">
              <input
                value={storeConfig.storeName}
                onChange={(e) => setStoreConfig((p) => ({ ...p, storeName: e.target.value }))}
                className={textInputCls}
              />
            </Field>
            <Field label="السطر التعريفي (Tagline)">
              <input
                value={storeConfig.tagline}
                onChange={(e) => setStoreConfig((p) => ({ ...p, tagline: e.target.value }))}
                className={textInputCls}
              />
            </Field>
            <Field label="رقم الواتساب لاستقبال الطلبات">
              <input
                value={storeConfig.whatsappNumber}
                onChange={(e) => setStoreConfig((p) => ({ ...p, whatsappNumber: e.target.value }))}
                className={textInputCls}
                dir="ltr"
                placeholder="01xxxxxxxxx"
              />
            </Field>
            <div>
              <span className="block text-xs font-black mb-1">شعار المتجر (اللوجو)</span>
              <ImageUpload
                label="اللوجو"
                value={storeConfig.images?.logo}
                onChange={(v) => setImages({ logo: v })}
                onClear={() => setImages({ logo: undefined })}
                onError={setUploadError}
              />
            </div>
            {uploadError && <p className="text-xs font-bold text-red-500">{uploadError}</p>}
          </Panel>

          <Panel
            title="نظام ألوان — أنظمة جاهزة"
            icon={<Sparkles className="w-4 h-4" />}
            open={openSection === 'schemes'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'schemes' ? '' : 'schemes')}
          >
            <p className="text-xs font-bold opacity-70">
              نظام واحد بيغيّر ألوان المتجر كله واللون المميز — جرّب وشوف المعاينة بتتغير فوراً.
            </p>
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
                        {s.name}
                      </span>
                      {active && (
                        <Check className="w-3.5 h-3.5 shrink-0" style={{ color: s.textColor }} />
                      )}
                    </span>
                    <span className="block px-2 pb-1.5 text-[10px] font-bold opacity-60">
                      {s.hint}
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
                ↩ ألوان القالب الأصلية ({meta.name})
              </button>
            )}
            <p className="text-[11px] font-bold opacity-60 leading-relaxed">
              بعد ما تختار نظام، تقدر تغيّر اللون المميز لوحده من قسم «الألوان والخط» — النظام (فاتح/داكن) بيفضل زي ما هو.
            </p>
          </Panel>

          <Panel
            title="الألوان والخط"
            icon={<Palette className="w-4 h-4" />}
            open={openSection === 'colors'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'colors' ? '' : 'colors')}
          >
            <div>
              <span className="block text-xs font-black mb-1">اللون المميز (Accent)</span>
              <div className="flex flex-wrap gap-2">
                {ACCENT_OPTIONS.map((col) => (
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
              <p className="text-xs font-bold opacity-70 mt-1.5">
                كود اللون: <span dir="ltr">{storeConfig.accentColor}</span>
              </p>
            </div>
            <div>
              <span className="block text-xs font-black mb-1">خط المتجر</span>
              <div className="grid grid-cols-2 gap-2">
                {FONT_OPTIONS.map((f) => (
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
            title="الأقسام"
            icon={<Layers className="w-4 h-4" />}
            open={openSection === 'sections'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'sections' ? '' : 'sections')}
          >
            <p className="text-xs font-bold opacity-70">
              الأقسام النشطة: {activeSectionsCount} من 5 أقسام
            </p>
            {SECTION_DEFS.map((s) => (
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
                  {storeConfig.sections[s.key] ? 'مفعّل ✓' : 'معطّل ✕'}
                </span>
              </button>
            ))}
          </Panel>

          <Panel
            title={`المنتجات (${storeConfig.products.length})`}
            icon={<Package className="w-4 h-4" />}
            open={openSection === 'products'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'products' ? '' : 'products')}
          >
            <form
              onSubmit={submitProduct}
              className="space-y-2 rounded-xl border-2 border-dashed border-black/30 p-3"
            >
              <p className="text-xs font-black">{editingId ? 'تعديل منتج' : 'إضافة منتج جديد'}</p>
              <Field label="اسم المنتج">
                <input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className={textInputCls}
                  placeholder="مثال: تيشيرت أوفر سايز"
                />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="السعر (ج.م)">
                  <input
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className={textInputCls}
                    inputMode="decimal"
                    dir="ltr"
                    placeholder="500"
                  />
                </Field>
                <Field label="سعر قديم (اختياري)">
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
              <Field label="الفئة">
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  className={textInputCls}
                >
                  <option value="">— اختار الفئة —</option>
                  {['الكل', ...storeConfig.categories.filter((c) => c !== 'الكل')].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <div>
                <span className="block text-xs font-black mb-1">صورة المنتج</span>
                <ImageUpload
                  label="صورة المنتج"
                  value={formImageUrl || undefined}
                  onChange={setFormImageUrl}
                  onClear={() => setFormImageUrl('')}
                  onError={setFormError}
                />
                <input
                  value={formImageUrl}
                  onChange={(e) => setFormImageUrl(e.target.value)}
                  className={`${textInputCls} mt-2`}
                  placeholder="أو الصق رابط صورة هنا"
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
                  {editingId ? 'حفظ التعديلات' : 'إضافة المنتج'}
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetProductForm}
                    className="px-3 py-2 rounded-xl border-2 border-black/40 text-xs font-black"
                  >
                    إلغاء
                  </button>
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
                    title="تعديل"
                    aria-label={`تعديل ${p.name}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteProduct(p.id)}
                    className="p-2 rounded-lg border-2 border-red-300 text-red-500 hover:bg-red-50 shrink-0"
                    title="حذف"
                    aria-label={`حذف ${p.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            title="صور المتجر"
            icon={<ImageIcon className="w-4 h-4" />}
            open={openSection === 'images'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'images' ? '' : 'images')}
          >
            <div>
              <span className="block text-xs font-black mb-1">صورة الهيرو (بانر المتجر)</span>
              <ImageUpload
                label="صورة الهيرو"
                value={storeConfig.images?.hero}
                onChange={(v) => setImages({ hero: v })}
                onClear={() => setImages({ hero: undefined })}
                onError={setUploadError}
              />
            </div>
            <div>
              <span className="block text-xs font-black mb-1">صورة العروض (بانر)</span>
              <ImageUpload
                label="صورة العروض"
                value={storeConfig.images?.banner}
                onChange={(v) => setImages({ banner: v })}
                onClear={() => setImages({ banner: undefined })}
                onError={setUploadError}
              />
            </div>
            {uploadError && <p className="text-xs font-bold text-red-500">{uploadError}</p>}
            <p className="text-[11px] font-bold opacity-60 leading-relaxed">
              الصور بتتحفظ مع المسودة — لو الصورة أكبر من 2MB اختار صورة أصغر.
            </p>
          </Panel>

          {/* Buy card */}
          <div className="rounded-2xl border-2 border-black bg-[#D9722B] text-white p-4 shadow-[3px_3px_0_#000]">
            <p className="font-black text-sm">جاهز تنشر متجرك؟</p>
            <p className="text-xs font-bold opacity-90 mt-1 leading-relaxed">
              احجز متجرك وفعّله — الدفع InstaPay فقط.
            </p>
            <button
              type="button"
              onClick={() => {
                playClick();
                onBuyAndDeploy(storeConfig);
              }}
              className="mt-3 w-full py-2.5 rounded-xl bg-white text-[#D9722B] font-black text-sm flex items-center justify-center gap-1.5 hover:bg-zinc-100"
            >
              <Rocket className="w-4 h-4" />
              امتلك موقعك — نشر وحجز المتجر
            </button>
          </div>
        </div>
      </main>

      {/* ------------------------------ Fullscreen live preview ------------------------------ */}
      {livePreview && (
        <div dir="rtl" className="fixed inset-0 z-50 bg-[#FAF8F5] text-[#0F0F0F] flex flex-col">
          <div className="border-b-2 border-black bg-white px-3 py-2 flex items-center gap-2 overflow-x-auto shrink-0">
            <p className="flex-1 min-w-0 text-xs sm:text-sm font-black truncate">
              أنت تتصفح متجر &ldquo;{storeConfig.storeName}&rdquo; كعميل حقيقي
            </p>
            <button
              type="button"
              onClick={() => {
                playClick();
                setLivePreview(false);
              }}
              className="shrink-0 px-3 py-1.5 rounded-xl border-2 border-black/60 text-xs font-black hover:border-[#D9722B] hover:text-[#D9722B] whitespace-nowrap"
            >
              الرجوع للاستوديو
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                onBuyAndDeploy(storeConfig);
              }}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-[#D9722B] text-white text-xs font-black hover:bg-[#C25E1D] whitespace-nowrap"
            >
              امتلك هذا المتجر
            </button>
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
