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
// Template data lives in ./studioData.ts — 185 templates: 37 sourced from real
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
  Menu,
  Minus,
  Monitor,
  Moon,
  Package,
  Palette,
  Pencil,
  Plus,
  Rocket,
  Ruler,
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
  Flame,
  GripVertical,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CartAxis, CartItem, CustomProduct, CustomStoreConfig, LayoutAxes, OrderableSectionKey, SizeGuide, StoreSectionKey, TemplateId } from '../types';
import { DEFAULT_SIZE_GUIDE, effectiveSectionOrder, effectiveSizeGuide, isClothingNiche, isSectionOn, normalizeStoreSections } from '../types';
import {
  LAYOUT_PRESETS,
  STUDIO_DRAFT_KEY,
  STUDIO_TEMPLATES,
  TEMPLATE_NICHES_MAP,
  buildInitialStoreConfig,
  isCustomLayout,
  layoutFamilyForPreset,
  layoutPresetById,
  loadStudioDraft,
  resolveStoreLayout,
  storeLayoutFor,
  templateDisplayName,
} from './studioData';
import type { EasyOrdersOptions, LayoutPreset, StoreLayout, StudioTemplateMeta } from './studioData';
import { PaymentMethodChips } from './PaymentMethodLogos';
import { StoreProductPage } from './StoreProductPage';
import { AxisWireframe, LayoutWireframe } from './LayoutWireframe';
import {
  applyBundlePricing,
  getTemplateFeatures,
  resolveComboProducts,
  resolveOutfitPieces,
  resolveProductViews,
  resolveStoryRings,
} from './templateFeatures';
import type { CodFields, CodOrder, CodSubmitResult } from './storefront/CodQuickOrder';
import { StoryRings } from './storefront/StoryRings';
import { ReelsFeed } from './storefront/ReelsFeed';
import { LookbookStrip } from './storefront/LookbookStrip';
import { BundleBar } from './storefront/BundleBar';
import { CartUpsell } from './storefront/CartUpsell';
import { QuickSizeMatrix } from './storefront/QuickSizeMatrix';
import { ScrubImage } from './storefront/ScrubImage';
import { Hotspots } from './storefront/Hotspots';
import { ColorwaySwitcher } from './storefront/ColorwaySwitcher';
import { BundleCalculator } from './storefront/BundleCalculator';
import { BentoHero } from './storefront/BentoHero';
import { ComparisonBlock } from './storefront/ComparisonBlock';
// Paradigm storefronts (Batch 14): each template owns its whole viewport.
import { AtharBlinds } from './storefront/AtharBlinds';
import { DiyaDualTrack } from './storefront/DiyaDualTrack';
import { MadarGallery } from './storefront/MadarGallery';
import { NawahArchive } from './storefront/NawahArchive';
import { PortOS } from './storefront/PortOS';
import { MeterOS } from './storefront/MeterOS';
import { SafoCanvas } from './storefront/SafoCanvas';
import { RashfaDispenser } from './storefront/RashfaDispenser';
import { NadaRitual } from './storefront/NadaRitual';
import { HalProofStage } from './storefront/HalProofStage';
import { NaseejRunway } from './storefront/NaseejRunway';
import { ChromaDeck } from './storefront/ChromaDeck';
import { ArdLookbook } from './storefront/ArdLookbook';
import { NumoMilestones } from './storefront/NumoMilestones';
import { VoltLabStack } from './storefront/VoltLabStack';
import { MihwarBento } from './storefront/MihwarBento';
import { NasaqBroadsheet } from './storefront/NasaqBroadsheet';
import { KadrFilmstrip } from './storefront/KadrFilmstrip';
import { SabkChapters } from './storefront/SabkChapters';
import { FariqDuel } from './storefront/FariqDuel';
import { RiwaqRibbons } from './storefront/RiwaqRibbons';
import { SarhConfigurator } from './storefront/SarhConfigurator';

// Payment badges are InstaPay + Vodafone Cash logo chips
// (PaymentMethodChips — inline SVG, never hotlinked); the old VISA /
// Mastercard / Meeza text pills are gone. Product-page gallery crops
// live in StoreProductPage (4 crops of the SAME photo).

/** B3 / #12: single-word English picker name from a template's nameEn.
 *  Kept as an alias so existing call sites are untouched; the derivation
 *  lives in templateDisplayName (studioData.ts) and is shared by the
 *  showcase, tplName, the card mockups and the default storeName. */
export const pickerTemplateName = (nameEn: string): string => templateDisplayName(nameEn);

/** B11: the size-guide table as the customer sees it — horizontally
 *  scrollable at 390px, accent header, compact chic rows. */
export const SizeGuideTable = ({ guide }: { guide: SizeGuide }) => (
  <div className="overflow-x-auto rounded-xl border border-black/15">
    <table className="w-full text-[11px] font-bold text-center min-w-60">
      <thead>
        <tr style={{ backgroundColor: 'var(--acc, #D9722B)', color: 'var(--on-acc, #FFFFFF)' }}>
          {guide.columns.map((c) => (
            <th key={c} className="px-2 py-2 whitespace-nowrap">{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {guide.rows.map((r) => (
          <tr key={r.size} className="border-t border-black/10">
            <td className="px-2 py-2 font-black whitespace-nowrap">{r.size}</td>
            {r.values.map((v, i) => (
              <td key={i} className="px-2 py-2 whitespace-nowrap">{v}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** B11: the owner's size-guide editor — every cell editable: columns
 *  (comma-separated), one row per size (size + comma-separated values),
 *  add/remove rows, and the footnote line. Exported for the merchant
 *  portal, which uses the same editor. */
export const SizeGuideEditor = ({ guide, onChange }: { guide: SizeGuide; onChange: (next: SizeGuide) => void }) => {
  const setColumns = (raw: string) =>
    onChange({ ...guide, columns: raw.split(/[,،]/).map((s) => s.trim()).filter(Boolean) });
  const setRow = (idx: number, size: string, valuesRaw: string) =>
    onChange({
      ...guide,
      rows: guide.rows.map((r, i) =>
        i === idx ? { size, values: valuesRaw.split(/[,،]/).map((s) => s.trim()).filter(Boolean) } : r,
      ),
    });
  return (
    <div className="space-y-2 text-xs">
      <div>
        <span className="block font-black mb-1">الأعمدة (افصل بفاصلة)</span>
        <input
          value={guide.columns.join('، ')}
          onChange={(e) => setColumns(e.target.value)}
          className="w-full p-2 rounded-xl border border-inherit/30 bg-inherit font-bold"
          dir="rtl"
        />
      </div>
      {guide.rows.map((r, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <input
            value={r.size}
            onChange={(e) => setRow(i, e.target.value, r.values.join('، '))}
            className="w-14 shrink-0 p-2 rounded-xl border border-inherit/30 bg-inherit font-black text-center"
            aria-label="المقاس"
          />
          <input
            value={r.values.join('، ')}
            onChange={(e) => setRow(i, r.size, e.target.value)}
            className="flex-1 min-w-0 p-2 rounded-xl border border-inherit/30 bg-inherit font-bold"
            dir="ltr"
            aria-label="القيم"
          />
          <button
            type="button"
            onClick={() => onChange({ ...guide, rows: guide.rows.filter((_, j) => j !== i) })}
            className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 shrink-0"
            aria-label="حذف الصف"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange({ ...guide, rows: [...guide.rows, { size: '', values: [] }] })}
        className="w-full py-2 rounded-xl border-2 border-dashed border-black/30 text-xs font-black hover:border-[#D9722B] hover:text-[#D9722B]"
      >
        + إضافة مقاس
      </button>
      <div>
        <span className="block font-black mb-1">ملاحظة تحت الجدول</span>
        <input
          value={guide.note ?? ''}
          onChange={(e) => onChange({ ...guide, note: e.target.value })}
          className="w-full p-2 rounded-xl border border-inherit/30 bg-inherit font-bold"
        />
      </div>
    </div>
  );
};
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
import { axisBase, normalizeAxes, sectionVariantClasses } from './sectionVariants';
import { STORE_CATEGORIES, storeNicheForTemplate } from './storeCategories';
import { contrastTextOn } from './templateCardComposition';
import { playCashSound, playCheckmark, playClick, playPaperFlip, playButtonPop, setSoundEnabled } from '../utils/soundEffects';
import { flyToCart } from '../utils/flyToCart';
import { useRevealOnScroll } from '../utils/reveal';
import { isSupabaseConfigured } from '../lib/supabase';
import { loadTenantStore, saveTenantStore } from '../lib/storePersistence';
import { useLanguage, type TFunction } from '../i18n';
import { colorSchemeName, colorSchemeHint } from '../i18n/templateText';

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
  TEMPLATE_NICHES_MAP,
  TEMPLATE_TAGLINES_MAP,
  buildFallbackProducts,
  buildInitialStoreConfig,
  loadStudioDraft,
  storeLayoutFor,
} from './studioData';
export type { StoreLayout, StudioTemplateMeta } from './studioData';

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

type FontId = 'marhey' | 'cairo' | 'alex' | 'tajawal' | 'almarai' | 'readex' | 'kufi' | 'naskh' | 'plex' | 'messiri' | 'changa' | 'baloo';
type ViewportMode = 'mobile' | 'tablet' | 'desktop';
type PreviewScreen = 'home' | 'cart' | 'offers' | 'products' | 'about';

// 12 Arabic-friendly Google Fonts (all free, all with Arabic support).
// Changa + Baloo Bhaijaan 2 were already loaded in index.html for template
// metas; Almarai / Readex Pro / Noto Kufi Arabic / Noto Naskh Arabic /
// IBM Plex Sans Arabic / El Messiri were added to the index.html font link.
const FONT_FAMILIES: Record<FontId, string> = {
  marhey: "'Marhey', 'Cairo', sans-serif",
  cairo: "'Cairo', sans-serif",
  alex: "'Alexandria', 'Cairo', sans-serif",
  tajawal: "'Tajawal', 'Cairo', sans-serif",
  almarai: "'Almarai', 'Cairo', sans-serif",
  readex: "'Readex Pro', 'Cairo', sans-serif",
  kufi: "'Noto Kufi Arabic', 'Cairo', sans-serif",
  naskh: "'Noto Naskh Arabic', 'Amiri', serif",
  plex: "'IBM Plex Sans Arabic', 'Cairo', sans-serif",
  messiri: "'El Messiri', 'Cairo', sans-serif",
  changa: "'Changa', 'Cairo', sans-serif",
  baloo: "'Baloo Bhaijaan 2', 'Cairo', sans-serif",
};

const getFontOptions = (t: TFunction): { id: FontId; name: string }[] => [
  { id: 'marhey', name: t('studio.003') },
  { id: 'cairo', name: t('studio.004') },
  { id: 'alex', name: t('studio.005') },
  { id: 'tajawal', name: t('studio.006') },
  { id: 'almarai', name: t('studio.197') },
  { id: 'readex', name: t('studio.198') },
  { id: 'kufi', name: t('studio.199') },
  { id: 'naskh', name: t('studio.200') },
  { id: 'plex', name: t('studio.201') },
  { id: 'messiri', name: t('studio.202') },
  { id: 'changa', name: t('studio.203') },
  { id: 'baloo', name: t('studio.204') },
];

const getAccentOptions = (t: TFunction): { name: string; hex: string }[] => [
  { name: t('studio.007'), hex: '#D9722B' },
  { name: t('studio.008'), hex: '#38BDF8' },
  { name: t('studio.009'), hex: '#0F172A' },
  { name: t('studio.010'), hex: '#10B981' },
  { name: t('studio.011'), hex: '#9333EA' },
  { name: t('studio.012'), hex: '#DC2626' },
];

/** Item 7 — "Sketch Order style" tokens, resolved at RUNTIME from the
 *  'sketch-order' template entry: that template is added to the catalog
 *  by a sibling agent in parallel, so it may not exist yet when this
 *  code runs — the lookup returns null and the Studio hides the button
 *  gracefully instead of crashing. Tokens: the template's own colour
 *  scheme id (drives accent + cream page tone via getColorScheme) /
 *  accent / font, and its layout preset via storeLayoutFor(). */
export const sketchOrderStyleTokens = (): {
  colorSchemeId: string | undefined;
  accentColor: string;
  fontFamily: string;
  layoutPreset: string;
} | null => {
  const sketch = STUDIO_TEMPLATES.find((t) => t.id === 'sketch-order');
  if (!sketch) return null;
  return {
    colorSchemeId: sketch.colorSchemeId,
    accentColor: sketch.accentColor,
    fontFamily: sketch.fontFamily,
    layoutPreset: storeLayoutFor('sketch-order'),
  };
};

// Storefront sections ("الأقسام"): every block a bought storefront can
// render gets a toggle. The six home-flow blocks are additionally
// reorderable (the Studio drags them; the live store renders them in
// sectionOrder). `reviewsSection` has no storefront block yet (only
// per-product stars on the product page) and `analyticsDashboard` is a
// portal feature — both stay out of this list by design.
type SectionGroupId = 'flow' | 'chrome' | 'cart';
interface SectionDef {
  key: StoreSectionKey;
  label: string;
  hint: string;
  group: SectionGroupId;
  orderable: boolean;
}
const getSectionDefs = (t: TFunction): SectionDef[] => [
  // Main flow — reorderable.
  { key: 'heroBanner', label: t('studio.013'), hint: t('studio.014'), group: 'flow', orderable: true },
  { key: 'categoriesBar', label: t('studio.015'), hint: t('studio.016'), group: 'flow', orderable: true },
  { key: 'countdown', label: t('studio.215'), hint: t('studio.216'), group: 'flow', orderable: true },
  { key: 'bestSellers', label: t('studio.017'), hint: t('studio.018'), group: 'flow', orderable: true },
  { key: 'flashSale', label: t('studio.019'), hint: t('studio.020'), group: 'flow', orderable: true },
  { key: 'benefits', label: t('studio.217'), hint: t('studio.218'), group: 'flow', orderable: true },
  // Header & footer chrome — toggles only (fixed positions).
  { key: 'announcementBar', label: t('studio.213'), hint: t('studio.214'), group: 'chrome', orderable: false },
  { key: 'newsletter', label: t('studio.219'), hint: t('studio.220'), group: 'chrome', orderable: false },
  { key: 'footer', label: t('studio.221'), hint: t('studio.222'), group: 'chrome', orderable: false },
  // Cart & contact — toggles only.
  { key: 'floatingCart', label: t('studio.223'), hint: t('studio.224'), group: 'cart', orderable: false },
  { key: 'instantWhatsappCart', label: t('studio.225'), hint: t('studio.226'), group: 'cart', orderable: false },
  { key: 'sizeGuide', label: t('studio.227'), hint: t('studio.228'), group: 'cart', orderable: false },
  { key: 'badges', label: t('studio.229'), hint: t('studio.230'), group: 'cart', orderable: false },
];
const SECTION_GROUPS: { id: SectionGroupId; labelKey: string }[] = [
  { id: 'flow', labelKey: 'studio.210' },
  { id: 'chrome', labelKey: 'studio.211' },
  { id: 'cart', labelKey: 'studio.212' },
];

const fmtWith = (t: TFunction) => (n: number) => t('common.currency', { amount: n.toLocaleString('en-US') });

// Layout chooser data (Studio controls panel): the 6 preset families in
// display order, and the 6 axes with every value a dropdown may offer.
// Preset names/descs come from LAYOUT_PRESETS itself, never locale keys.
const LAYOUT_FAMILIES: { id: StoreLayout; labelKey: string }[] = [
  { id: 'classic', labelKey: 'layoutChooser.family.classic' },
  { id: 'editorial', labelKey: 'layoutChooser.family.editorial' },
  { id: 'gallery', labelKey: 'layoutChooser.family.gallery' },
  { id: 'market', labelKey: 'layoutChooser.family.market' },
  { id: 'menu', labelKey: 'layoutChooser.family.menu' },
  { id: 'lookbook', labelKey: 'layoutChooser.family.lookbook' },
];

const LAYOUT_AXIS_OPTIONS: { key: keyof LayoutAxes; labelKey: string; values: string[] }[] = [
  { key: 'header', labelKey: 'layoutAxis.header', values: ['standard', 'minimal', 'transparent', 'logo-only', 'hamburger', 'centered', 'split-nav', 'dark-bar', 'compact', 'announcement'] },
  { key: 'hero', labelKey: 'layoutAxis.hero', values: ['slider', 'banner', 'full-bleed', 'split', 'dark', 'none', 'minimal-text', 'countdown', 'split-reverse', 'gradient'] },
  { key: 'categories', labelKey: 'layoutAxis.categories', values: ['pills', 'text-links', 'tiles', 'tabs', 'select', 'list', 'circles', 'chips-outline', 'scroll-cards', 'vertical'] },
  { key: 'products', labelKey: 'layoutAxis.products', values: ['grid-2', 'grid-3', 'large-cards', 'rows', 'menu-list', 'gallery', 'grid-4', 'carousel', 'compact-rows', 'masonry'] },
  { key: 'cart', labelKey: 'layoutAxis.cart', values: ['sticky-bar', 'floating', 'bottom-nav', 'header-only', 'floating-pill', 'mini-bar', 'checkout-bar', 'top-bar', 'drawer', 'center-fab'] },
  { key: 'footer', labelKey: 'layoutAxis.footer', values: ['newsletter', 'trust', 'minimal', 'wordmark', 'links-columns', 'social', 'payment', 'big-cta', 'contact', 'dark'] },
];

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
  /** Variants ride along: size/color default to the product's first
   *  colour/size when omitted (card quick-add). */
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void;
  /** Index-based: two lines of the same product in different variants
   *  are distinct lines. */
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveFromCart: (index: number) => void;
  screen: PreviewScreen;
  onScreenChange: (s: PreviewScreen) => void;
  selectedCategory: string;
  onSelectCategory: (c: string) => void;
  expandedId: string | null;
  onExpand: (id: string | null) => void;
  idPrefix: string;
  /** Desktop-width preview frame (B8): hero images use a wide desktop
   *  composition instead of the tall phone aspect. */
  widePreview?: boolean;
  /** Variant signature (scheme+font+preset+overrides): the preview root is
   *  keyed by it so a variant switch remounts + crossfades (Task 7c). */
  variantTick?: string;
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
  variantTick,
  widePreview,
}) => {
  const { t } = useLanguage();
  const fmt = fmtWith(t);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  // Easy-orders layout: everything below reads `eo` from the template
  // meta, so a future template needs only a meta entry + products.
  const isEasyOrders = meta.layout === 'easyOrders';
  const eo: EasyOrdersOptions = meta.eo ?? {};
  // Shared template features (templateFeatures map), keyed by template
  // id. Undefined for the 186 existing templates — every use below
  // tolerates that, so the preview never breaks on an unfeatured id.
  const features = getTemplateFeatures(meta.id);
  const showCountdown = (isEasyOrders && (eo.countdown ?? false)) || (features?.countdown ?? false);
  const showMarquee = (isEasyOrders && (eo.announcement ?? 'none') === 'marquee') || (features?.marquee ?? false);
  const bundleRule = features?.bundle;
  // Bundle pricing (templateFeatures): the cart total below is the
  // DISCOUNTED total, so the bundle discount flows into the preview
  // cart + the WhatsApp order text — not just the display. The lines
  // keep cart's order/length, so index-based qty buttons still align.
  const bundleResult = applyBundlePricing(cart, bundleRule);
  const cartTotal = bundleResult.lines.reduce((s, i) => s + i.price * i.quantity, 0);
  const freeShipThreshold = eo.freeShippingThreshold ?? features?.freeShippingThreshold;
  const previewAccent = config.accentColor ?? meta.accentColor ?? '#D9722B';
  const previewOnAcc = contrastTextOn(previewAccent);
  const eoHeroKind = eo.hero ?? 'collectionCard';
  // Hero image for the image-led heroes below (the collectionCard hero
  // and the 'none' fallback): the merchant's uploaded hero image wins,
  // then the template's cover, then the first product photo — so the top
  // of the preview never renders a blank block.
  const previewHeroImg = config.images?.hero || meta.previewImage || config.products[0]?.imageUrl;
  const eoHeaderKind = eo.header ?? 'centered';
  const eoBuyLabel = eo.buyCtaLabel ?? t('studio.025');
  // Size guide for the product detail (B11): the owner's stored guide,
  // else the template's own guide, else the shared default for
  // clothing niches. Other niches get no guide at all.
  const sizeGuide = effectiveSizeGuide(config.sizeGuide, eo.sizeGuide, config.niche);
  // Storefront layout AXES (studioData.resolveStoreLayout): the preset
  // named by config.layoutPreset (or the template's default preset) plus
  // any per-axis overrides in config.layoutOverrides. Every structural
  // branch below keys off `axes`, never off the family; `layoutFamily`
  // is only presentational flavour (look-card overlay, copyright line)
  // where the old code already keyed off it.
  // `rawAxes` keeps the merchant's chosen variant values (incl. the new
  // per-section values); `axes` is their structural base (sectionVariants
  // normalizeAxes) and `variantCls` carries the root classes that style
  // the chosen variants in index.css.
  const rawAxes = resolveStoreLayout(config, meta.id);
  const axes = normalizeAxes(rawAxes);
  const variantCls = sectionVariantClasses(rawAxes);
  // Scroll-reveal inside the preview frame (Task 7b): .reveal descendants
  // fade/slide in as they enter view; re-observed when the screen,
  // category, catalog or layout variant changes. The variant signature
  // (variantTick) MUST be a dep: a layout/color/font change swaps in new
  // .reveal nodes, and without it they are never observed and stay at
  // opacity 0 until a full refresh (blank preview after any edit).
  const previewRootRef = useRef<HTMLDivElement>(null);
  useRevealOnScroll(previewRootRef, [screen, selectedCategory, config.products?.length, variantTick]);
  const presetId =
    config.layoutPreset && layoutPresetById(config.layoutPreset)
      ? config.layoutPreset
      : storeLayoutFor(meta.id);
  const layoutFamily = layoutFamilyForPreset(presetId);
  // Non-easyOrders hero style: the hero axis wins when it names a
  // concrete shape; 'slider' keeps the template's own heroStyle
  // (split / centered / banner / giant / playful / full-bleed / default).
  const nonEoHeroStyle =
    axes.hero === 'split'
      ? 'split'
      : axes.hero === 'banner'
        ? 'banner'
        : axes.hero === 'full-bleed'
          ? 'full-bleed'
          : meta.heroStyle;
  const allLabel = t('studio.026');
  const [eoHeroIdx, setEoHeroIdx] = useState(0);
  const [eoSort, setEoSort] = useState<'featured' | 'low' | 'high'>('featured');
  // Shared template features: global on-model / garment toggle for the
  // product cards (mada / kode). Default is the on-model view.
  const [viewMode, setViewMode] = useState<'model' | 'garment'>('model');
  const [eoFaqOpen, setEoFaqOpen] = useState<string | null>(null);
  const [eoBeforeAfter, setEoBeforeAfter] = useState(50);
  const [eoNow, setEoNow] = useState(() => Date.now());
  const [eoWish, setEoWish] = useState<string[]>([]);
  // Hamburger-menu open state (header axis 'hamburger').
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  // Dedicated product page (#4): tapping any product opens the shared
  // product page as a full-frame overlay (see the end of this return).
  // `expandedId` is the open product's id; null = storefront.
  const expandedProduct = expandedId ? config.products.find((p) => p.id === expandedId) ?? null : null;
 // Countdown ticker (only while a countdown template is previewed).
  useEffect(() => {
    if (!showCountdown) return;
  const t = setInterval(() => setEoNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [showCountdown]);
  // Product page (#4): when it opens (or switches product), bring its
  // top into view — the frame keeps its scroll offset otherwise and
  // the page would open mid-way down.
  const overlayRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (expandedProduct) overlayRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
  }, [expandedProduct]);
  const eoHeroSlides = config.products.slice(0, 3);
  const eoHeroSlide = eoHeroSlides[Math.min(eoHeroIdx, Math.max(0, eoHeroSlides.length - 1))];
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
  // Grid fallback for tiny catalogs (mirrors TenantLiveStore): a store
  // with ≤ 6 products renders its products as a grid instead of
  // per-category rows, so a 4-product store fills the preview width
  // instead of one 384px card per row. Larger catalogs keep the rows
  // identity unchanged. Columns follow the visible (filtered / sorted)
  // count; the Studio preview uses fixed columns because its device
  // mockup width is not the viewport width, so sm:/lg: breakpoints
  // would not track it (same convention as the generic grid below).
  const isTinyCatalog = config.products.length <= 6;
  const tinyCatalogGridClass = eoSortedGrid.length <= 1
    ? 'grid grid-cols-1 gap-3 justify-items-center'
    : eoSortedGrid.length <= 4
    ? 'grid grid-cols-2 gap-3 justify-items-center'
    : 'grid grid-cols-3 gap-3 justify-items-center';
  // Market rows: one row per category when "All" is selected (or a single
  // discounted row on the offers page); a single row when one category is.
  const marketCats: (string | null)[] =
    page === 'offers'
      ? [null]
      : selectedCategory === allLabel
        ? [...new Set(eoSortedGrid.map((p) => p.category))]
        : [selectedCategory];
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
  // Home-flow order: the home wrapper below is a flex column and every
  // flow block carries its slot as `order` (default slots match the
  // historical DOM order, so an unreordered store looks identical).
  // Pinned (non-orderable) blocks keep fixed slots between the flow
  // ones: pages nav 15, template features 35, shop-the-look 55,
  // before/after + FAQ 65, about page 70, footer 80.
  const previewFlowOrder = effectiveSectionOrder(config.sectionOrder);
  const previewOrderOf = (key: OrderableSectionKey) => 10 + previewFlowOrder.indexOf(key) * 10;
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

  // Preview cart adds one unit per call — this adapter adds a chosen
  // quantity (Kicks deal calculator / reels quick-add).
  const addWithQty = (p: CustomProduct, size = '', color = '', qty = 1) => {
    for (let i = 0; i < Math.max(1, qty); i++) onAddToCart(p, size, color);
  };

  // Card image for a product (shared by the grid + rows cards below):
  // the global view toggle (mada / kode) swaps the model / garment
  // photo for ALL cards; hover-scrub (cero) crossfades to the back
  // photo; hotspots (set) render dots over the photo. Without any
  // feature flag the product's own photo is used unchanged.
  // The generic card's image sits OUTSIDE its details button (a button
  // cannot contain the Hotspots dots / ScrubImage chip), so this helper
  // returns a click-to-expand element for the plain / scrub cases and
  // the Hotspots overlay (whose dots open the product) for Set.
  const previewCardSrc = (p: CustomProduct): string => {
    const views = resolveProductViews(p, features);
    return features?.globalViewToggle
      ? (viewMode === 'garment' ? views.garment ?? views.model ?? p.imageUrl : views.model ?? p.imageUrl)
      : p.imageUrl;
  };
  const previewCardImage = (p: CustomProduct, imgCls: string) => {
    const views = resolveProductViews(p, features);
    const src = previewCardSrc(p);
    if (features?.hotspots) {
      return <Hotspots imageUrl={src} alt={p.name} hotspots={features.hotspots} accent={previewAccent} onSelect={() => onExpand(p.id)} className={imgCls} />;
    }
    if (features?.hoverScrub && views.back) {
      return (
        <div onClick={() => onExpand(p.id)} className={`${imgCls} cursor-pointer`}>
          <ScrubImage front={src} back={views.back} alt={p.name} className="w-full h-full" imgClassName="w-full h-full object-cover" showToggle={false} />
        </div>
      );
    }
    return (
      <button type="button" onClick={() => onExpand(p.id)} className="block w-full text-right">
        <img src={src} alt={p.name} className={imgCls} />
      </button>
    );
  };

  // (c)+(d) Outfit builder (Set) for the product-page overlay: the open
  // product counts as its own group's piece. Only when all 3 groups
  // resolve — otherwise the normal buy block.
  const previewOutfit = expandedProduct && features?.outfitBuilder && bundleRule?.kind === 'allPiecesPercent'
    ? (() => {
      const pieces = resolveOutfitPieces(config.products, bundleRule.groups);
      return pieces.length >= 2
        ? { pieces, hotspots: features?.hotspots, bundlePercent: bundleRule.percent }
        : undefined;
    })()
    : undefined;

  // No key={variantTick} remount here on purpose (2026-12-06): layout /
  // color / font edits must update the preview IN PLACE. The old remount
  // tore the whole preview down on every variant change (0.35s crossfade
  // + fresh .reveal nodes that were never observed = blank flash and a
  // preview that only came back after a refresh). Interactive state
  // (cart, screen, category, expanded product) lives in the parent and
  // is passed as props, so nothing is lost by keeping the root mounted.
  // In the editing preview (idPrefix="studio") .reveal content is never
  // hidden at all (studio-no-reveal in index.css) — the merchant must see
  // every edit immediately; the fade-in stays for the fullscreen live
  // preview (idPrefix="live") and the customer storefront.

  // Paradigm storefronts (Batch 14: Athar, Diya, Madar, Nawah, Port,
  // Meter, Safo, Rashfa; Batch 15: Nada, Hal, Naseej, Chroma, Ard,
  // Numo, VoltLab): the template owns its whole viewport, so the
  // standard preview chrome is suppressed and the paradigm component
  // renders instead. Placed here — after every hook in this component,
  // before the standard return. The components never call onExpand, so
  // expandedId stays null for these templates.
  if (
    features?.accordionBlinds ||
    features?.dualTrack ||
    features?.galleryDock ||
    features?.archiveTable ||
    features?.studioOS ||
    features?.studioOSLight ||
    features?.spatialCanvas ||
    features?.dispenserBox ||
    features?.ritualConcierge ||
    features?.proofStage ||
    features?.runwayRail ||
    features?.cardDeck ||
    features?.lookbookSpread ||
    features?.milestoneTrack ||
    features?.stackTimeline ||
    features?.bentoGrid ||
    features?.broadsheet ||
    features?.filmstrip ||
    features?.luggageChapters ||
    features?.vsDuel ||
    features?.kineticRibbons ||
    features?.monolithConfigurator
  ) {
    // Demo submit (preview only): same stub as the product-page COD —
    // adds the lines to the preview cart and returns a PREVIEW id.
    const previewCodSubmit = async (_fields: CodFields, order: CodOrder): Promise<CodSubmitResult> => {
      order.lines.forEach((l) => { for (let i = 0; i < l.qty; i++) onAddToCart(l.product, l.size, l.color); });
      return { ok: true, orderId: `PREVIEW-${Math.floor(1000 + Math.random() * 9000)}` };
    };
    const previewShipFree =
      ((freeShipThreshold ?? 0) > 0 && cartTotal >= (freeShipThreshold ?? 0)) ||
      (bundleResult.freeShipping ?? false);
    const previewShippingFee = cartTotal > 0 ? (previewShipFree ? 0 : 50) : 0;
    const paradigmProps = {
      products: config.products,
      currency: config.currency,
      accent: previewAccent,
      onAccText: previewOnAcc,
      formatPrice: fmt,
      layout: (widePreview ? 'desktop' : 'mobile') as 'desktop' | 'mobile',
      cart,
      onAddToCart,
      onUpdateQty,
      onRemoveFromCart,
      bundleResult,
      cartSubtotal: cartTotal,
      shippingFee: previewShippingFee,
      grandTotal: cartTotal + previewShippingFee,
      freeShipThreshold,
      onCodSubmit: previewCodSubmit,
      storeName: config.storeName,
      onBackToHome: () => onScreenChange('home'),
    };
    if (features?.accordionBlinds) return <AtharBlinds {...paradigmProps} />;
    if (features?.dualTrack) return <DiyaDualTrack {...paradigmProps} />;
    if (features?.galleryDock) return <MadarGallery {...paradigmProps} />;
    if (features?.archiveTable) return <NawahArchive {...paradigmProps} />;
    if (features?.studioOS) return <PortOS {...paradigmProps} />;
    if (features?.studioOSLight) return <MeterOS {...paradigmProps} />;
    if (features?.spatialCanvas) return <SafoCanvas {...paradigmProps} />;
    if (features?.dispenserBox) return <RashfaDispenser {...paradigmProps} />;
    if (features?.ritualConcierge) return <NadaRitual {...paradigmProps} />;
    if (features?.proofStage) return <HalProofStage {...paradigmProps} />;
    if (features?.runwayRail) return <NaseejRunway {...paradigmProps} />;
    if (features?.cardDeck) return <ChromaDeck {...paradigmProps} />;
    if (features?.lookbookSpread) return <ArdLookbook {...paradigmProps} />;
    if (features?.milestoneTrack) return <NumoMilestones {...paradigmProps} />;
    if (features?.stackTimeline) return <VoltLabStack {...paradigmProps} />;
    if (features?.bentoGrid) return <MihwarBento {...paradigmProps} />;
    if (features?.broadsheet) return <NasaqBroadsheet {...paradigmProps} />;
    if (features?.filmstrip) return <KadrFilmstrip {...paradigmProps} />;
    if (features?.luggageChapters) return <SabkChapters {...paradigmProps} />;
    if (features?.vsDuel) return <FariqDuel {...paradigmProps} />;
    if (features?.kineticRibbons) return <RiwaqRibbons {...paradigmProps} />;
    if (features?.monolithConfigurator) return <SarhConfigurator {...paradigmProps} />;
    return <RashfaDispenser {...paradigmProps} />;
  }

  return (
    <div
      ref={previewRootRef}
      dir="rtl"
      style={{ fontFamily, '--acc': config.accentColor ?? meta.accentColor ?? '#D9722B', '--on-acc': contrastTextOn(config.accentColor ?? meta.accentColor ?? '#D9722B'), color: meta.textColor } as React.CSSProperties}
 className={`store-preview store-preview-swap min-h-full relative ${variantCls} ${idPrefix === 'studio' ? 'studio-no-reveal' : ''} ${axes.cart === 'bottom-nav' ? 'pb-14' : ''}`}
 >
 {showMarquee && isSectionOn(config, 'announcementBar') && (eo.marqueeText ?? features?.marqueeText) && (
 <div className="overflow-hidden py-1.5 text-[11px] font-black" style={{ backgroundColor: eo.marqueeBg ?? 'var(--acc, #D9722B)', color: eo.marqueeFg ?? 'var(--on-acc, #FFFFFF)' }}>
 <div className="eo-marquee-track">
 <span className="whitespace-nowrap px-2">{eo.marqueeText ?? features?.marqueeText}</span>
 <span className="whitespace-nowrap px-2" aria-hidden="true">{eo.marqueeText ?? features?.marqueeText}</span>
 </div>
 </div>
 )}
 {/* Header variant 'announcement': a slim offer bar above the header
 showing the store tagline. Cart variant 'top-bar': a slim bar above
 the header with the live cart summary + a button to the cart. */}
 {rawAxes.header === 'announcement' && isSectionOn(config, 'announcementBar') && (
 <div className="py-1.5 px-3 text-center text-[11px] font-black" style={{ backgroundColor: 'var(--acc, #D9722B)', color: 'var(--on-acc, #FFFFFF)' }}>
 {config.tagline}
 </div>
 )}
 {rawAxes.cart === 'top-bar' && screen !== 'cart' && (
 <div className="flex items-center gap-2 px-3 py-1.5 text-[11px] font-black border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg }}>
 <ShoppingBag className="w-4 h-4 shrink-0" />
 <span className="flex-1 truncate">{t('studio.188', { count: cartCount, total: fmt(cartTotal) })}</span>
 <button
 type="button"
 onClick={() => { playClick(); onScreenChange('cart'); }}
 className="px-3 py-1 rounded-lg text-[var(--on-acc,#FFFFFF)] text-[11px] font-black shrink-0"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >{t('studio.147')}</button>
 </div>
 )}
 {/* Store header — the header AXIS decides its shape. Minimal and
 hamburger share a centred top bar (no nav links, no pills); logo-only
 shows just the logo + name (the bottom nav is the navigation when the
 cart axis is bottom-nav); transparent sits over the hero on the home
 page only (other pages fall back to the normal header, since there is
 no hero there for it to sit over); standard keeps the existing
 eo/standard headers. */}
 {(axes.header === 'minimal' || axes.header === 'hamburger') ? (
 <div className="store-header px-3 py-2 border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg }}>
 <div className="flex items-center gap-2">
 {axes.header === 'hamburger' ? (
 <button
 type="button"
 onClick={() => { playClick(); setLayoutMenuOpen((v) => !v); }}
 className="p-2 rounded-full border-2 border-black/60 hover:border-[#D9722B] shrink-0"
 aria-label={t('storeLayout.menu')}
 aria-expanded={layoutMenuOpen}
 >
 <Menu className="w-4 h-4" />
 </button>
 ) : (
 <span className="w-9 shrink-0" aria-hidden="true" />
 )}
 <span className="flex-1" />
 <p className="font-black text-base leading-tight truncate text-center">{config.storeName}</p>
 <span className="flex-1" />
 <button
 type="button"
 onClick={() => { playClick(); onScreenChange('cart'); }}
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
 </div>
 ) : axes.header === 'logo-only' ? (
 <div className="store-header px-3 py-2.5 border-b-2 border-black/10 flex items-center gap-2" style={{ backgroundColor: meta.cardBg }}>
 {config.images?.logo ? (
 <img src={config.images.logo} alt={t('studio.028')} className="w-9 h-9 rounded-full border-2 border-black/20 object-cover shrink-0" />
 ) : (
 <span
 className="w-9 h-9 rounded-full text-white text-sm font-black flex items-center justify-center shrink-0"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 {config.storeName.trim().charAt(0) || t('studio.029')}
 </span>
 )}
 <p className="font-black text-base truncate leading-tight">{config.storeName}</p>
 </div>
 ) : axes.header === 'transparent' && screen === 'home' ? (
 <div className="store-header absolute top-0 inset-x-0 z-20 px-3 py-2">
 <div className="flex items-center gap-2 text-white bg-gradient-to-b from-black/60 via-black/25 to-transparent pb-3">
 <span className="w-9 shrink-0" aria-hidden="true" />
 <span className="flex-1" />
 <p className="font-black text-base leading-tight truncate text-center" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.6)' }}>{config.storeName}</p>
 <span className="flex-1" />
 <button
 type="button"
 onClick={() => { playClick(); onScreenChange('cart'); }}
 className="relative p-2 rounded-full border-2 border-white/70 hover:border-white shrink-0"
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
 </div>
 ) : isEasyOrders && eoHeaderKind === 'pill' ? (
 <div className={`${axes.categories === 'tabs' ? '' : 'sticky top-0 z-10 '}store-header px-3 py-2 border-b-2 border-black/10`} style={{ backgroundColor: meta.cardBg }}>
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
          className={`${axes.categories === 'tabs' ? '' : 'sticky top-0 z-10 '}store-header px-3 py-2 border-b-2 border-black/10`}
          style={{ backgroundColor: meta.cardBg }}
        >
          <div className="flex items-center gap-2">
            <span className="flex-1" />
            <div className="text-center min-w-0">
              <p className="font-black text-base leading-tight truncate" style={{ fontFamily: "'Playfair Display', serif" }}>
                {config.storeName}
              </p>
 {eo.headerTagline ? (
 <p className="text-[9px] font-bold tracking-[0.3em] opacity-80">{eo.headerTagline}</p>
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
          className={`${axes.categories === 'tabs' ? '' : 'sticky top-0 z-10 '}store-header flex items-center gap-2 px-3 py-2 border-b-2 border-black/10`}
          style={{ backgroundColor: meta.cardBg }}
        >

        {config.images?.logo ? (
          <img src={config.images.logo} alt={t('studio.028')} className="w-9 h-9 rounded-full border-2 border-black/20 object-cover shrink-0" />
        ) : (
          <span
            className="w-9 h-9 rounded-full text-white text-sm font-black flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--acc, #D9722B)' }}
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

      {/* Hamburger menu (header axis 'hamburger'): the 4 pages + WhatsApp,
      as a dropdown under the centred top bar. Other headers reach the
      pages elsewhere (pill tabs, underlined links, or the bottom nav). */}
      {axes.header === 'hamburger' && layoutMenuOpen && screen !== 'cart' && (
        <div className="border-b-2 border-black/10 px-3 py-2 space-y-0.5" style={{ backgroundColor: meta.cardBg }}>
          {([
            ['home', t('hero.003')],
            ['offers', t('studio.030')],
            ['products', t('studio.031')],
            ['about', t('studio.032')],
          ] as const).map(([p, label]) => (
            <button
              key={p}
              type="button"
              onClick={() => { playClick(); setLayoutMenuOpen(false); onScreenChange(p); }}
              className="block w-full text-right px-2 py-1.5 rounded-lg text-sm font-black"
              style={screen === p ? { color: 'var(--acc, #D9722B)' } : { opacity: 0.9 }}
            >
              {label}
            </button>
          ))}
          {waDigits ? (
            <a
              href={`https://wa.me/${waDigits}`}
              target="_blank"
              rel="noreferrer"
              className="block px-2 py-1.5 text-sm font-black"
              style={{ color: 'var(--acc, #D9722B)' }}
            >
              {t('studio.185', { number: config.whatsappNumber })}
            </a>
          ) : null}
        </div>
      )}

      {/* Store pages tabs — same 4 pages as the bought live store.
      The standard header keeps the pill tabs (and so does a logo-only
      header when the cart is NOT the bottom nav, since then there is no
      bottom nav to reach the pages); minimal/transparent use the
      underlined links row below the hero; hamburger uses its dropdown;
      a logo-only header with a bottom-nav cart uses the bottom nav. */}
      {screen !== 'cart' && (axes.header === 'standard' || (axes.header === 'logo-only' && axes.cart !== 'bottom-nav')) && (
        <div className="store-tabs flex gap-1.5 px-3 py-2 overflow-x-auto border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg }}>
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
                screen === p ? 'text-[var(--on-acc,#FFFFFF)]' : 'border-2 border-black/30 hover:border-black'
              }`}
              style={screen === p ? { backgroundColor: 'var(--acc, #D9722B)' } : { backgroundColor: meta.cardBg }}
            >
              {label}
            </button>
          ))}
 </div>
 )}

 {screen !== 'cart' && axes.header === 'standard' && axes.categories === 'pills' && isEasyOrders && (eo.navRow ?? false) && (
 <div className="store-tabs flex gap-1.5 px-3 py-2 overflow-x-auto border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg }}>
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
 style={selectedCategory === c ? { backgroundColor: 'var(--acc, #D9722B)' } : { backgroundColor: meta.cardBg }}
 >
 {c}
 {features?.filterPills && (
 <span className="ms-1 text-[10px] font-bold opacity-70">({c === allLabel ? config.products.length : config.products.filter((p) => p.category === c).length})</span>
 )}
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
            <div className="rounded-2xl border-2 border-dashed border-black/30 px-3 py-8 text-center space-y-2" style={{ backgroundColor: meta.cardBg }}>
              <ShoppingBag className="w-8 h-8 mx-auto opacity-40" />
              <p className="text-sm font-black">{t('studio.124')}</p>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onScreenChange('home');
                }}
                className="px-4 py-1.5 rounded-full text-[var(--on-acc,#FFFFFF)] text-xs font-black"
                style={{ backgroundColor: 'var(--acc, #D9722B)' }}
              >
                {t('studio.128')}
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                {/* Discounted lines (same order/length as cart, so the
                    index-based qty/remove buttons still line up) — the
                    unit price shown matches the total, not the
                    pre-discount price. */}
                {bundleResult.lines.map((item, index) => (
                  <div
                    key={`${item.id}-${item.selectedSize ?? ''}-${item.selectedColor ?? ''}`}
                    className="flex items-center gap-2 rounded-xl border-2 border-black/15 p-2"
                    style={{ backgroundColor: meta.cardBg }}
                  >
                    <img src={item.imageUrl} alt={item.name} className="w-12 h-12 rounded-lg object-cover shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-black truncate" dir="auto">{item.name}</p>
                      <p className="text-xs font-bold opacity-70">{fmt(item.price)}{item.selectedSize ? ` • ${item.selectedSize}` : ''}{item.selectedColor ? ` • ${item.selectedColor}` : ''}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(index, -1)}
                        className="w-6 h-6 rounded-lg border-2 border-black/40 font-black flex items-center justify-center"
                        aria-label={t('studio.033')}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center text-sm font-black">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(index, 1)}
                        className="w-6 h-6 rounded-lg border-2 border-black/40 font-black flex items-center justify-center"
                        aria-label={t('studio.034')}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveFromCart(index)}
                        className="w-6 h-6 rounded-lg border-2 border-red-300 text-red-500 flex items-center justify-center"
                        aria-label={t('studio.035')}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {features?.upsell && (
                <CartUpsell
                  products={config.products}
                  cart={cart}
                  keywords={features.upsell.keywords}
                  maxPrice={features.upsell.maxPrice}
                  title={features.upsell.title}
                  currency={config.currency}
                  accent={previewAccent}
                  onAccText={previewOnAcc}
                  formatPrice={fmt}
                  onAdd={(p) => onAddToCart(p)}
                />
              )}
              {bundleResult.discount > 0 && (
                <p className="text-[11px] font-black text-green-600">{bundleResult.label ?? `وفّرت ${Math.round(bundleResult.discount)} ${config.currency} مع عرض الباقة`}</p>
              )}
              <div
                className="flex items-center justify-between rounded-xl border-2 border-black px-3 py-2"
                style={{ backgroundColor: meta.cardBg }}
              >
                <span className="text-sm font-black">{t('studio.125')}</span>
                <span className="text-base font-black">{fmt(cartTotal)}</span>
              </div>
 {freeShipThreshold && freeShipThreshold > 0 && (
 <div className="rounded-xl border-2 border-black/15 p-3 space-y-1.5" style={{ backgroundColor: meta.cardBg }}>
 <p className="text-[11px] font-black">
 {cartTotal >= freeShipThreshold
 ? t('studio.036')
 : t('studio.171', { amount: fmt(freeShipThreshold - cartTotal) })}
 </p>
 <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
 <div
 className="h-full rounded-full transition-all"
 style={{ width: `${Math.min(100, (cartTotal / (freeShipThreshold ?? 1)) * 100)}%`, backgroundColor: 'var(--acc, #D9722B)' }}
 />
 </div>
 </div>
 )}
              {waDigits && isSectionOn(config, 'instantWhatsappCart') ? (
                <a
                  href={`https://wa.me/${waDigits}?text=${waText}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-center py-2.5 rounded-xl text-white text-sm font-black"
                  style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                >{t('studio.126')}</a>
              ) : null}
              <p className="text-[11px] font-bold opacity-60 text-center">{t('studio.127')}</p>
            </>
          )}
        </div>
      ) : (
        /* ------------------------------ Home screen ------------------------------ */
        <div style={{ backgroundColor: meta.bgPage, display: 'flex', flexDirection: 'column' }} className="pb-4">
          {/* Standard heroes (hero axis 'slider' / 'split' / 'full-bleed'
          for easyOrders; any non-'none'/non-'dark' axis for the other
          templates, where the template's own heroStyle fills in the
          shape). 'full-bleed' renders them taller via the [&_img]:h-80
          wrapper; 'banner' and 'dark' render their own dedicated hero
          just below. */}
          <div className={axes.hero === 'full-bleed' ? '[&_img]:h-80' : undefined} style={{ order: previewOrderOf('heroBanner') }}>
          {/* Transparent header sits ABSOLUTE over the hero on the home page,
              so the hero's first line (eo.heroLine) needs to start below it —
              otherwise the white store name prints over the tagline (Sitra:
              "Sitra" over "Modest, beautiful, yours."). Other headers are
              in-flow bars, so only the transparent one gets the extra pad. */}
          {page === 'home' && isEasyOrders && !features?.bentoHero && config.sections.heroBanner && ((axes.hero === 'slider' && eoHeroKind === 'collectionCard') || (axes.hero === 'full-bleed' && eoHeroKind === 'collectionCard') || axes.hero === 'split') && (
            <div className={`px-4 space-y-3 ${axes.header === 'transparent' ? 'pt-16' : 'pt-4'}`}>
              <p dir="ltr" className="text-center text-[11px] font-bold opacity-85 leading-relaxed">
                {eo.heroLine ?? 'Thoughtfully chosen essentials for your everyday wardrobe.'}
              </p>
              <div className="reveal store-hero rounded-3xl bg-[#F5F0EB] px-4 py-6 text-center space-y-2" style={{ color: '#111111' }}>
                {previewHeroImg ? (
                  <img src={previewHeroImg} alt={config.storeName} className="w-full aspect-[16/7] object-cover rounded-2xl" />
                ) : null}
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

          {page === 'home' && isEasyOrders && !features?.bentoHero && eoHeroSlide && config.sections.heroBanner && ((axes.hero === 'slider' && eoHeroKind !== 'collectionCard') || (axes.hero === 'full-bleed' && eoHeroKind !== 'collectionCard')) && (
            <div className="px-3 pt-3">
              <div className="reveal store-hero relative rounded-3xl overflow-hidden bg-[#EFE6DA]">
                <img src={eoHeroSlide.imageUrl} alt={eoHeroSlide.name} className={`w-full ${widePreview ? 'aspect-[16/7]' : 'aspect-[4/3]'} object-cover`} />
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
                    className="inline-flex px-4 py-2 rounded-full text-[var(--on-acc,#FFFFFF)] text-xs font-black"
                    style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                  >
                    {eoBuyLabel}
                  </button>
                </div>
              </div>
            </div>
          )}

          {page === 'home' && !isEasyOrders && config.sections.heroBanner && axes.hero !== 'none' && axes.hero !== 'dark' && (
            <>
              {nonEoHeroStyle === 'split' ? (
                <div className="reveal store-hero flex items-stretch" style={{ backgroundColor: meta.cardBg }}>
                  <div className="flex-1 p-4 flex flex-col justify-center">
                    <h2 className="text-xl font-black leading-tight">{config.storeName}</h2>
                    <p className="text-xs font-bold opacity-80 leading-relaxed mt-1">{config.tagline}</p>
                    <button
                      type="button"
                      onClick={scrollToProducts}
                      className="mt-2 px-4 py-1.5 rounded-full text-[var(--on-acc,#FFFFFF)] text-xs font-black self-start"
                      style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                    >{t('studio.128')}</button>
                  </div>
                  <img
                    src={config.images?.hero || meta.previewImage}
                    alt={config.storeName}
                    className="w-2/5 object-cover"
                  />
                </div>
              ) : nonEoHeroStyle === 'centered' ? (
                <div className="reveal store-hero px-4 py-6 text-center" style={{ backgroundColor: meta.bgPage }}>
                  <h2 className="text-2xl font-black leading-tight">{config.storeName}</h2>
                  <p className="text-xs font-bold opacity-80 leading-relaxed mt-1 max-w-xs mx-auto">{config.tagline}</p>
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={scrollToProducts}
                      className="mt-3 px-5 py-2 rounded-full text-[var(--on-acc,#FFFFFF)] text-xs font-black"
                      style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                    >{t('studio.128')}</button>
                  </div>
                </div>
              ) : nonEoHeroStyle === 'banner' ? (
                <div>
                  <div className="reveal store-hero px-4 py-3 text-center text-[var(--on-acc,#FFFFFF)]" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
                    <p className="text-sm font-black"><Flame className="w-4 h-4 inline text-[var(--on-acc,#FFFFFF)]" /> {config.tagline}</p>
                    <p className="text-xs font-bold opacity-90">{config.storeName}</p>
                  </div>
                  <img
                    src={config.images?.hero || meta.previewImage}
                    alt={config.storeName}
                    className="w-full h-28 object-cover"
                  />
                </div>
              ) : nonEoHeroStyle === 'giant' ? (
                <div className="reveal store-hero px-4 pt-5 pb-3" style={{ backgroundColor: meta.bgPage }}>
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
                    className="mt-3 px-4 py-1.5 rounded-full text-[var(--on-acc,#FFFFFF)] text-xs font-black"
                    style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                  >{t('studio.128')}</button>
                </div>
              ) : nonEoHeroStyle === 'playful' ? (
                <div className="px-4 pt-4 pb-3" style={{ backgroundColor: meta.bgPage }}>
                  <div className="reveal store-hero rounded-3xl p-4 text-center text-[var(--on-acc,#FFFFFF)]" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
                    <h2 className="text-2xl font-black leading-tight" style={{ color: 'var(--on-acc, #FFFFFF)' }}>{config.storeName}</h2>
                    <p className="text-xs font-bold mt-1" style={{ color: 'var(--on-acc, #FFFFFF)', opacity: 0.9 }}>{config.tagline}</p>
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
                      className="px-4 py-1.5 rounded-full text-[var(--on-acc,#FFFFFF)] text-xs font-black"
                      style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                    >{t('studio.128')}</button>
                  </div>
                </div>
              ) : nonEoHeroStyle === 'full-bleed' ? (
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
                      className="mt-2 px-4 py-1.5 rounded-full text-[var(--on-acc,#FFFFFF)] text-xs font-black"
                      style={{ backgroundColor: 'var(--acc, #D9722B)' }}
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
                      className="mt-2 px-4 py-1.5 rounded-full text-[var(--on-acc,#FFFFFF)] text-xs font-black"
                      style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                    >{t('studio.128')}</button>
                  </div>
                </div>
              )}
            </>
          )}
          </div>

          {/* Compact hero banner (hero axis 'banner', easyOrders only —
          other templates render their 'banner' heroStyle in the standard
          hero block above): a small image banner with the store name +
          tagline, not the full slider/collection card. */}
          {page === 'home' && !features?.bentoHero && axes.hero === 'banner' && isEasyOrders && config.sections.heroBanner && (
            <div className="reveal store-hero relative h-28 overflow-hidden" style={{ order: previewOrderOf('heroBanner') }}>
              <img
                src={config.images?.hero || meta.previewImage}
                alt={config.storeName}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-black/55" />
              <div className="absolute inset-0 flex flex-col items-center justify-center text-white text-center px-4">
                <h2 className="text-xl font-black leading-tight">{config.storeName}</h2>
                <p className="text-xs font-bold opacity-90 mt-0.5">{config.tagline}</p>
              </div>
            </div>
          )}

          {/* Dark hero (hero axis 'dark'): tall image with a dark gradient,
          big store name + tagline + CTA to the products. A transparent
          top bar sits over the top of this hero (see header). */}
          {page === 'home' && !features?.bentoHero && axes.hero === 'dark' && config.sections.heroBanner && (
            <div className="reveal store-hero relative h-[420px] overflow-hidden" style={{ order: previewOrderOf('heroBanner') }}>
              <img
                src={config.images?.hero || meta.previewImage}
                alt={config.storeName}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/20" />
              <div className="absolute bottom-0 right-0 left-0 p-5 text-white">
                <p className="text-[10px] font-black uppercase tracking-widest opacity-80">{config.tagline}</p>
                <h2 className="text-3xl font-black leading-tight mt-1">{config.storeName}</h2>
                <button
                  type="button"
                  onClick={scrollToProducts}
                  className="mt-3 px-5 py-2 rounded-full text-[var(--on-acc,#FFFFFF)] text-xs font-black"
                  style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                >{t('studio.128')}</button>
              </div>
            </div>
          )}

          {/* Hero axis 'none': the preset deliberately ships no hero, but a
          preview whose top shows no image reads as a blank page — render
          a compact image-led header (same shape as the 'banner' hero) so
          the top always shows the store's imagery. */}
          {page === 'home' && !features?.bentoHero && axes.hero === 'none' && config.sections.heroBanner && (
            <div className="reveal store-hero relative h-28 overflow-hidden" style={{ order: previewOrderOf('heroBanner') }}>
              {previewHeroImg ? (
                <img src={previewHeroImg} alt={config.storeName} className="w-full h-full object-cover" />
              ) : null}
              <div className="absolute inset-0 bg-black/55" />
              <div className="absolute inset-0 flex flex-col items-center justify-center text-white text-center px-4">
                <h2 className="text-xl font-black leading-tight">{config.storeName}</h2>
                <p className="text-xs font-bold opacity-90 mt-0.5">{config.tagline}</p>
              </div>
            </div>
          )}

          {/* Minimal / transparent page links: small underlined text links
          BELOW the hero — the hero comes first with these headers. */}
          {(axes.header === 'minimal' || axes.header === 'transparent') && (
            <div className="store-tabs flex items-center justify-center gap-5 px-3 py-2.5 border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg, order: 15 }}>
              {([
                ['home', t('hero.003')],
                ['offers', t('studio.030')],
                ['products', t('studio.031')],
                ['about', t('studio.032')],
              ] as const).map(([p, label]) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => { playClick(); onScreenChange(p); }}
                  className={`text-xs font-black underline underline-offset-4 ${screen === p ? '' : 'opacity-85'}`}
                  style={screen === p ? { color: 'var(--acc, #D9722B)' } : undefined}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Sticky category tabs (categories axis 'tabs'): underlined text,
          horizontally scrollable, stuck to the top of the scroll area.
          The header is non-sticky with this axis, so the tabs sit at the
          very top. */}
          {axes.categories === 'tabs' && (page === 'home' || page === 'products') && config.sections.categoriesBar && (
            <div className="store-categories sticky top-0 z-10 flex gap-4 overflow-x-auto px-3 py-2 border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg, order: previewOrderOf('categoriesBar') }}>
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => { playClick(); onSelectCategory(c); }}
                  className={`shrink-0 pb-1 text-sm font-black border-b-2 ${selectedCategory === c ? '' : 'border-transparent opacity-60'}`}
                  style={selectedCategory === c ? { borderColor: 'var(--acc, #D9722B)', color: 'var(--acc, #D9722B)' } : undefined}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          {/* Category tiles FIRST (categories axis 'tiles'): big 2-col image
          tiles, one per category, at the very top of the store. */}
          {page === 'home' && axes.categories === 'tiles' && config.sections.categoriesBar && !(isEasyOrders && (eo.categoryTiles === 'tiles' || eo.categoryTiles === 'circles')) && (
            <div className="store-categories px-3 pt-3" style={{ order: previewOrderOf('categoriesBar') }}>
              <div className="grid grid-cols-2 gap-3">
                {config.categories.filter((c) => c !== t('studio.026')).map((c) => {
                  const img = config.products.find((p) => p.category === c)?.imageUrl;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => { playClick(); onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
                      className="relative rounded-2xl overflow-hidden aspect-[4/3] text-right"
                    >
                      {img ? <img src={img} alt={c} className="w-full h-full object-cover" /> : null}
                      <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent flex items-end p-3">
                        <span className="text-white font-black text-sm">{c}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Categories: the categories AXIS decides the control. Pills are
          the chip row; text-links are underlined links; select is a plain
          <select>; list is a vertical list of rows; tiles and tabs have
          their own blocks above, so this row hides for them. */}
          {(page === 'home' || page === 'products') && config.sections.categoriesBar && axes.categories !== 'tiles' && axes.categories !== 'tabs' && !(axes.header === 'standard' && axes.categories === 'pills' && isEasyOrders && (eo.navRow ?? false)) && (
            axes.categories === 'text-links' ? (
              <div className="store-categories flex gap-4 overflow-x-auto px-3 py-2.5" style={{ order: previewOrderOf('categoriesBar') }}>
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => { playClick(); onSelectCategory(c); }}
                    className={`shrink-0 pb-0.5 text-sm font-black border-b-2 ${selectedCategory === c ? '' : 'border-transparent opacity-60'}`}
                    style={selectedCategory === c ? { borderColor: 'var(--acc, #D9722B)', color: 'var(--acc, #D9722B)' } : undefined}
                  >
                    {c}
                  </button>
                ))}
              </div>
            ) : axes.categories === 'select' ? (
              <div className="store-categories px-3 py-2.5" style={{ order: previewOrderOf('categoriesBar') }}>
                <select
                  value={selectedCategory}
                  onChange={(e) => onSelectCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border-2 border-black/20 bg-white text-slate-900 text-sm font-black outline-none"
                  aria-label={t('studio.048')}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            ) : axes.categories === 'list' ? (
              <div className="store-categories px-3 py-2.5 space-y-1.5" style={{ order: previewOrderOf('categoriesBar') }}>
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      playClick();
                      onSelectCategory(c);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border-2 text-sm font-black ${
                      selectedCategory === c ? 'border-transparent text-[var(--on-acc,#FFFFFF)]' : 'border-black/20 hover:border-black'
                    }`}
                    style={selectedCategory === c ? { backgroundColor: 'var(--acc, #D9722B)' } : { backgroundColor: meta.cardBg }}
                  >
                    <span>{c}</span>
                    <span className="text-[11px] font-bold opacity-60">
                      {c === allLabel
                        ? config.products.length
                        : config.products.filter((p) => p.category === c).length}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
            <div className="store-categories flex gap-2 overflow-x-auto px-3 py-2.5" style={{ order: previewOrderOf('categoriesBar') }}>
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
                      ? 'text-[var(--on-acc,#FFFFFF)] border-transparent'
                      : 'border-black/30 hover:border-black'
                  }`}
                  style={
                    selectedCategory === c
                      ? { backgroundColor: 'var(--acc, #D9722B)' }
                      : { backgroundColor: meta.cardBg }
                  }
                >
                  {c}
                  {features?.filterPills && (
                    <span className="ms-1 text-[10px] font-bold opacity-70">({c === allLabel ? config.products.length : config.products.filter((p) => p.category === c).length})</span>
                  )}
                </button>
              ))}
              {/* Trailing spacer: in RTL the scroll-end padding collapses, so the last chip would be cut mid-way at 390px */}
              <span className="shrink-0 w-2" aria-hidden="true" />
            </div>
            )
          )}

 {page === 'home' && axes.categories === 'tiles' && config.sections.categoriesBar && isEasyOrders && (eo.categoryTiles === 'tiles' || eo.categoryTiles === 'circles') && (
 <div className="store-categories px-3 pt-3" style={{ order: previewOrderOf('categoriesBar') }}>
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

 {page === 'home' && showCountdown && isSectionOn(config, 'countdown') && config.offerEndsAt && (
 <div className="px-3 pt-3" style={{ order: previewOrderOf('countdown') }}>
 <div className="rounded-2xl p-4 text-center space-y-2 text-white" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 <p className="font-black text-sm">{features?.countdownTitle ?? eo.countdownTitle ?? t('studio.040')}</p>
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
 <button type="button" onClick={scrollToProducts} className="px-4 py-1.5 rounded-full bg-white font-black text-xs" style={{ color: 'var(--acc, #D9722B)' }}>{t('studio.130')}</button>
 </div>
 </div>
 )}

          {/* Shared template features (templateFeatures map): story rings,
              reels, lookbook, Kicks hero + deal calculator, bundle banner.
              Home only, above the products grid. The preview frame is
              narrow, so ReelsFeed gets an explicit layout: 'reels' for the
              phone frame, 'cinema' for the wide desktop peek (viewport
              breakpoints do not track the frame width). */}
          {/* Teko bento hero: replaces every default hero (all hero branches
              above are guarded with !features?.bentoHero). First in the
              feature sections so it renders where the hero would. */}
          {/* Pinned flow slot 35: template feature sections render
              between the countdown and the grid. They are template
              identity, not reorderable sections. */}
          <div style={{ order: 35 }}>
          {page === 'home' && features?.bentoHero && config.products[0] && (
            <BentoHero
              product={config.products[0]}
              currency={config.currency}
              accent={previewAccent}
              onAccText={previewOnAcc}
              formatPrice={fmt}
              videoUrl={eo.demoVideoUrl}
              onOpenProduct={(p) => onExpand(p.id)}
            />
          )}
          {page === 'home' && features?.storyRings && (
            <StoryRings
              rings={resolveStoryRings(config.products, config.categories)}
              selected={selectedCategory}
              onSelect={(c) => { onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
              accent={previewAccent}
            />
          )}
          {page === 'home' && features?.reels && (
            <ReelsFeed
              products={config.products}
              currency={config.currency}
              accent={previewAccent}
              onAccText={previewOnAcc}
              layout={widePreview ? 'cinema' : 'reels'}
              formatPrice={fmt}
              viewsFor={(p) => resolveProductViews(p, features)}
              onOpenProduct={(p) => onExpand(p.id)}
              onAddToCart={addWithQty}
            />
          )}
          {page === 'home' && features?.lookbook && (
            <LookbookStrip
              products={config.products}
              currency={config.currency}
              accent={previewAccent}
              onAccText={previewOnAcc}
              formatPrice={fmt}
              onOpenProduct={(p) => onExpand(p.id)}
              onAddToCart={addWithQty}
            />
          )}
          {page === 'home' && features?.colorwaySwitcher && config.products[0] && (
            <ColorwaySwitcher
              product={config.products[0]}
              sizes={features.quickSizes ?? config.products[0].sizes ?? []}
              currency={config.currency}
              accent={previewAccent}
              onAccText={previewOnAcc}
              formatPrice={fmt}
              onAddToCart={addWithQty}
            />
          )}
          {page === 'home' && features?.dealCalculator && config.products[0] && (
            <BundleCalculator
              product={config.products[0]}
              sizes={features.quickSizes ?? config.products[0].sizes ?? []}
              currency={config.currency}
              accent={previewAccent}
              onAccText={previewOnAcc}
              formatPrice={fmt}
              onAddToCart={addWithQty}
            />
          )}
          {page === 'home' && features?.bundleBanner && (
            <BundleBar
              text={features.bundleBanner.text}
              cta={features.bundleBanner.cta}
              accent={previewAccent}
              onCta={() => {
                if (features.bundleBanner?.mode === 'add' && bundleRule?.kind === 'fixedCombo') {
                  const combo = resolveComboProducts(config.products, bundleRule);
                  if (combo.a) onAddToCart(combo.a);
                  if (combo.b) onAddToCart(combo.b);
                  onScreenChange('cart');
                } else {
                  scrollToProducts();
                }
              }}
            />
          )}
          {page === 'home' && features?.comparison && (
            <ComparisonBlock
              title={features.comparison.title}
              rows={features.comparison.rows}
              accent={previewAccent}
            />
          )}
          </div>

          {showGrid && (
            <div id={`${idPrefix}-products`} className="px-3 pt-1" style={{ order: previewOrderOf('bestSellers') }}>
 {features?.globalViewToggle && (
 <div className="flex items-center gap-2 mb-2 px-1">
 <span className="text-[11px] font-black opacity-60">العرض:</span>
 <div className="flex rounded-full border border-black/15 overflow-hidden">
 <button
 type="button"
 onClick={() => setViewMode('model')}
 className={`px-3 py-1 text-[11px] font-black transition-colors ${viewMode === 'model' ? 'text-[var(--on-acc,#FFFFFF)]' : ''}`}
 style={viewMode === 'model' ? { backgroundColor: 'var(--acc, #D9722B)' } : undefined}
 aria-pressed={viewMode === 'model'}
 >
 على الموديل
 </button>
 <button
 type="button"
 onClick={() => setViewMode('garment')}
 className={`px-3 py-1 text-[11px] font-black transition-colors ${viewMode === 'garment' ? 'text-[var(--on-acc,#FFFFFF)]' : ''}`}
 style={viewMode === 'garment' ? { backgroundColor: 'var(--acc, #D9722B)' } : undefined}
 aria-pressed={viewMode === 'garment'}
 >
 القطعة فقط
 </button>
 </div>
 </div>
 )}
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
                <div className="rounded-2xl border-2 border-dashed border-black/30 px-3 py-8 text-center space-y-1.5" style={{ backgroundColor: meta.cardBg }}>
                  <Package className="w-8 h-8 mx-auto opacity-40" />
                  <p className="text-sm font-black">
                    {page === 'offers' ? t('studio.049') : t('studio.050')}
                  </p>
                  <p className="text-[11px] font-bold opacity-60">أضف منتجات من قسم «المنتجات» في لوحة التحكم.</p>
                </div>
              ) : axes.products === 'rows' ? (
                /* Product rows (products axis 'rows'): one horizontally
                scrolling row per category (a single discounted row on the
                offers page). Tiny catalogs (≤ 6 products) render a grid
                instead, so they fill the preview width. Tapping a compact
                card expands its detail below the rows / grid. */
                <div className="reveal store-products space-y-4">
                  {isTinyCatalog ? (
                    <div className={tinyCatalogGridClass}>
                      {eoSortedGrid.map((p) => (
                        <article key={p.id} className="effect-tilt flex-1 min-w-0 max-w-sm rounded-2xl border-2 border-black/15 overflow-hidden" style={{ backgroundColor: meta.cardBg }}>
                          <button type="button" onClick={() => onExpand(p.id)} className="block w-full text-right">
                            <img src={previewCardSrc(p)} alt={p.name} className="w-full aspect-square object-cover" />
                            <div className="p-2">
                              <p className="text-xs font-black leading-snug line-clamp-2 min-h-8" dir="auto">{p.name}</p>
                              <p className="text-sm font-black mt-1">
                                <span style={p.originalPrice && p.originalPrice > p.price ? { color: '#DC2626' } : undefined}>{fmt(p.price)}</span>
                                {p.originalPrice && p.originalPrice > p.price && (
                                  <span className="text-[11px] font-bold opacity-50 line-through mr-1.5">{fmt(p.originalPrice)}</span>
                                )}
                              </p>
                            </div>
                          </button>
                          <div className="px-2 pb-2">
                            <button
                              type="button"
                              onClick={() => onAddToCart(p)}
                              className="w-full py-2 rounded-xl text-[var(--on-acc,#FFFFFF)] text-xs font-black flex items-center justify-center gap-1"
                              style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                            >
                              <Plus className="w-3.5 h-3.5" />{t('studio.072')}
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : marketCats.map((cat) => {
                    const rowProducts = cat === null ? eoSortedGrid : eoSortedGrid.filter((p) => p.category === cat);
                    if (rowProducts.length === 0) return null;
                    return (
                      <div key={cat ?? 'offers'}>
                        <h4 className="font-black text-sm mb-1.5">{cat ?? t('studio.045')}</h4>
                        <div className={rowProducts.length <= 2 ? "flex gap-3 pb-1" : "flex gap-3 overflow-x-auto pb-1"}>
                          {rowProducts.map((p) => (
                            <article key={p.id} className={rowProducts.length <= 2 ? "effect-tilt flex-1 min-w-0 max-w-sm rounded-2xl border-2 border-black/15 overflow-hidden" : "effect-tilt w-40 shrink-0 rounded-2xl border-2 border-black/15 overflow-hidden"} style={{ backgroundColor: meta.cardBg }}>
                              <button type="button" onClick={() => onExpand(p.id)} className="block w-full text-right">
                                <img src={previewCardSrc(p)} alt={p.name} className="w-full aspect-square object-cover" />
                                <div className="p-2">
                                  <p className="text-xs font-black leading-snug line-clamp-2 min-h-8" dir="auto">{p.name}</p>
                                  <p className="text-sm font-black mt-1">
                                    <span style={p.originalPrice && p.originalPrice > p.price ? { color: '#DC2626' } : undefined}>{fmt(p.price)}</span>
                                    {p.originalPrice && p.originalPrice > p.price && (
                                      <span className="text-[11px] font-bold opacity-50 line-through mr-1.5">{fmt(p.originalPrice)}</span>
                                    )}
                                  </p>
                                </div>
                              </button>
                              <div className="px-2 pb-2">
                                <button
                                  type="button"
                                  onClick={() => onAddToCart(p)}
                                  className="w-full py-2 rounded-xl text-[var(--on-acc,#FFFFFF)] text-xs font-black flex items-center justify-center gap-1"
                                  style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                                >
                                  <Plus className="w-3.5 h-3.5" />{t('studio.072')}
                                </button>
                              </div>
                            </article>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : axes.products === 'menu-list' ? (
                /* Menu list (products axis 'menu-list'): single-column rows
                — small thumb, name + short description, price, round +
                button. The detail opens inline under its row. */
                <div className="reveal store-products space-y-2">
                  {eoSortedGrid.map((p) => {
                    return (
                      <div key={p.id} className="rounded-2xl border-2 border-black/15 overflow-hidden" style={{ backgroundColor: meta.cardBg }}>
                        <div className="flex items-center gap-3 p-2">
                          <button type="button" onClick={() => onExpand(p.id)} className="shrink-0">
                            <img src={p.imageUrl} alt={p.name} className="w-20 h-20 rounded-xl object-cover" />
                          </button>
                          <button type="button" onClick={() => onExpand(p.id)} className="flex-1 min-w-0 text-right">
                            <p className="text-sm font-black leading-snug" dir="auto">{p.name}</p>
                            {p.description ? (
                              <p className="text-[11px] font-bold opacity-60 leading-relaxed line-clamp-2 mt-0.5">{p.description}</p>
                            ) : null}
                            <p className="text-sm font-black mt-1">
                              <span style={{ color: 'var(--acc, #D9722B)' }}>{fmt(p.price)}</span>
                              {p.originalPrice && p.originalPrice > p.price && (
                                <span className="text-[11px] font-bold opacity-50 line-through mr-1.5">{fmt(p.originalPrice)}</span>
                              )}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddToCart(p)}
                            className="w-9 h-9 rounded-full text-[var(--on-acc,#FFFFFF)] flex items-center justify-center shrink-0"
                            style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                            aria-label={t('studio.072')}
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : axes.products === 'large-cards' && layoutFamily === 'lookbook' ? (
                /* Look cards (products axis 'large-cards' on a lookbook-
                family preset): full-width tall-image cards with the name +
                price overlaid at the bottom and a round + button overlaid
                at the bottom-right. Detail opens below the card. Other
                large-cards presets use the single-column generic grid
                below. */
                <div className="reveal store-products space-y-4">
                  {eoSortedGrid.map((p) => {
                    const discount = p.originalPrice && p.originalPrice > p.price
                      ? Math.round((1 - p.price / p.originalPrice) * 100)
                      : 0;
                    return (
                      <div key={p.id} className="rounded-3xl overflow-hidden border-2 border-black/10" style={{ backgroundColor: meta.cardBg }}>
                        <div className="relative">
                          <button type="button" onClick={() => onExpand(p.id)} className="block w-full text-right relative">
                            <img src={p.imageUrl} alt={p.name} className="w-full aspect-[4/3] object-cover" />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
                            {discount > 0 && isSectionOn(config, 'badges') && (
                              <span className={`absolute top-3 right-3 px-2 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-black${config.offerEndsAt ? ' discount-pulse' : ''}`}>
                                {t('studio.173', { pct: discount })}
                              </span>
                            )}
                            <div className="absolute bottom-0 left-0 right-14 p-3 text-white">
                              <p className="font-black text-base leading-snug" dir="auto">{p.name}</p>
                              <p className="text-sm font-black mt-0.5">
                                {fmt(p.price)}
                                {p.originalPrice && p.originalPrice > p.price && (
                                  <span className="text-[11px] font-bold opacity-70 line-through mr-1.5">{fmt(p.originalPrice)}</span>
                                )}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddToCart(p)}
                            className="absolute bottom-3 right-3 w-10 h-10 rounded-full text-white flex items-center justify-center shadow-lg"
                            style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                            aria-label={t('studio.072')}
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div key={features?.filterPills ? `filter-${selectedCategory}` : 'grid'} className={`reveal store-products ${features?.masonry ? 'tf-masonry' : axes.products === 'large-cards' ? 'grid grid-cols-1 gap-4' : axes.products === 'gallery' ? 'grid grid-cols-2 gap-4' : axes.products === 'grid-3' ? 'grid grid-cols-3 gap-2' : 'grid grid-cols-2 gap-3'} ${features?.filterPills ? 'tf-filter-in' : ''}`}>
 {eoSortedGrid.map((p, pIdx) => {
 const discount = p.originalPrice && p.originalPrice > p.price
 ? Math.round((1 - p.price / p.originalPrice) * 100)
 : 0;
                    const cardCls =
                      meta.cardStyle === 'minimal'
                        ? 'overflow-hidden'
                        : meta.cardStyle === 'editorial'
                          ? 'overflow-hidden border-2 border-black/10'
                          : meta.cardStyle === 'rounded'
                            ? 'rounded-3xl border-2 border-black/10 overflow-hidden shadow-sm'
                            : 'rounded-2xl border-2 border-black/15 overflow-hidden';
                    // Gallery alternates aspect ratios by index for
                    // asymmetry; large-cards uses one large 4/3 image per row.
                    const imgCls =
                      axes.products === 'gallery'
                        ? pIdx % 2 === 0
                          ? 'w-full aspect-square object-cover'
                          : 'w-full aspect-[4/5] object-cover'
                        : axes.products === 'large-cards'
                          ? 'w-full aspect-[4/3] object-cover'
                          : meta.cardStyle === 'editorial'
                            ? 'w-full aspect-[4/5] object-cover'
                            : meta.cardStyle === 'minimal'
                              ? 'w-full aspect-square object-cover rounded-xl'
                              : 'w-full aspect-square object-cover';
                    return (
                      <article
                        key={p.id}
                        className={`effect-tilt ${cardCls} relative`}
                        style={{ backgroundColor: meta.cardBg }}
                      >
                        {previewCardImage(p, imgCls)}
                        <button
                          type="button"
                          onClick={() => onExpand(p.id)}
                          className="block w-full text-right"
                        >
                          <div className="p-2">
                            {p.badge && (
                              <span
                                className="inline-block px-2 py-0.5 rounded-full text-white text-[10px] font-black mb-1"
                                style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                              >
                                {p.badge}
                              </span>
                            )}
                            <p className="text-xs font-black leading-snug line-clamp-2 min-h-8" dir="auto">
                              {p.name}
                            </p>
                            {((isEasyOrders && (eo.cardColorDots ?? false)) || (features?.colorDots ?? false)) && p.colors && p.colors.length > 0 && (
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
                            {features?.specChips && p.features && p.features.length > 0 && (
                              <span className="flex flex-wrap gap-1 mt-1">
                                {p.features.slice(0, 3).map((f) => (
                                  <span key={f} className="px-1.5 py-0.5 rounded-full bg-slate-100 text-[10px] font-black">{f}</span>
                                ))}
                              </span>
                            )}
                            {p.rating ? (
                              <p className="text-[11px] font-bold opacity-70 mt-0.5 flex items-center gap-1">
                                <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                                {p.rating.toFixed(1)}
                              </p>
                            ) : null}
                          </div>
                        </button>
                        {isEasyOrders && discount > 0 && isSectionOn(config, 'badges') && (
                          <span className={`absolute top-2 right-2 px-2 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-black${config.offerEndsAt ? ' discount-pulse' : ''}`}>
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
                        <div className="px-2 pb-2">
                          {features?.quickSize && p.sizes && p.sizes.length > 0 && (
                            <div className="pb-2">
                              <QuickSizeMatrix sizes={features.quickSizes ?? p.sizes} onQuickAdd={(size) => onAddToCart(p, size, p.colors?.[0]?.name ?? '')} accent={previewAccent} onAccText={previewOnAcc} />
                            </div>
                          )}
                          {isEasyOrders && (eo.cardQuickAdd ?? 'bag') === 'bag' ? (
                            <button
                              type="button"
                              onClick={() => onAddToCart(p)}
                              className="ml-auto w-9 h-9 rounded-full text-[var(--on-acc,#FFFFFF)] flex items-center justify-center"
                              style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                              aria-label={t('studio.072')}
                            >
                              <ShoppingBag className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onAddToCart(p)}
                              className="w-full py-2 rounded-xl text-[var(--on-acc,#FFFFFF)] text-xs font-black flex items-center justify-center gap-1"
                              style={{ backgroundColor: 'var(--acc, #D9722B)' }}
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
              style={{ backgroundColor: meta.cardBg, order: previewOrderOf('flashSale') }}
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
                          style={{ backgroundColor: 'var(--acc, #D9722B)' }}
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
            <div className="px-3 pt-3" style={{ order: 55 }}>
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
                    <span className="block px-2 pb-2 text-xs font-black" style={{ color: 'var(--acc, #D9722B)' }}>{fmt(p.price)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {page === 'home' && isEasyOrders && eo.benefits && eo.benefits.length > 0 && isSectionOn(config, 'benefits') && (
            <div className="px-3 pt-3" style={{ order: previewOrderOf('benefits') }}>
              <div className="grid grid-cols-2 gap-2">
                {eo.benefits.map((label, i) => {
                  const Icon = EO_BENEFIT_ICONS[i % EO_BENEFIT_ICONS.length];
                  return (
                    <div key={label} className="rounded-2xl border-2 border-black/10 px-2 py-3 flex flex-col items-center gap-1.5 text-center" style={{ backgroundColor: meta.cardBg }}>
                      <Icon className="w-5 h-5" style={{ color: 'var(--acc, #D9722B)' }} />
                      <span className="text-[11px] font-black">{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {page === 'home' && isEasyOrders && (eo.beforeAfter ?? false) && config.products[0] && (
            <div className="px-3 pt-3" style={{ order: 65 }}>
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
          {page === 'home' && isEasyOrders && eo.faq && eo.faq.length > 0 && (
            <div className="px-3 pt-3" style={{ order: 65 }}>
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

          {page === 'about' && (
            <div
              className="mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4 space-y-2"
              style={{ backgroundColor: meta.cardBg, order: 70 }}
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
                  className="inline-block px-4 py-2 rounded-xl text-[var(--on-acc,#FFFFFF)] text-xs font-black"
                  style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                >
                  {t('studio.185', { number: config.whatsappNumber })}
                </a>
              ) : null}
            </div>
          )}

          {/* Newsletter / trust footers follow the footer AXIS now (any
          preset can have one); minimal / wordmark presets skip these
          blocks and use the plain footer line below. */}
          {/* Footer (pinned slot 80): every footer-axis variant block
              + the compact footer below live in one wrapper gated on
              sections.footer, so the toggle hides the whole footer. */}
          {isSectionOn(config, 'footer') && (
          <div style={{ order: 80 }}>
          {axes.footer === 'newsletter' && isSectionOn(config, 'newsletter') && (
            <div
              className="reveal store-footer mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4 text-center space-y-2"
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
                  style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                >{t('studio.145')}</button>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <PaymentMethodChips chipClassName="px-2 py-0.5 rounded-full border border-black/15 bg-white text-[11px] font-black text-slate-700" logoClassName="w-3.5 h-3.5" />
              </div>
            </div>
          )}
          {axes.footer === 'trust' && (
            <div
              className="reveal store-footer mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4 space-y-2 text-center"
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
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <PaymentMethodChips chipClassName="px-2 py-0.5 rounded-full border border-black/15 bg-white text-[11px] font-black text-slate-700" logoClassName="w-3.5 h-3.5" />
              </div>
            </div>
          )}

          {/* New footer variants (sectionVariants): each renders its own
          block above the plain footer line; their base ('minimal' /
          'trust' / 'newsletter') decides the plain line only. */}
          {rawAxes.footer === 'links-columns' && (
            <div className="reveal store-footer mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4" style={{ backgroundColor: meta.cardBg }}>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="space-y-1.5">
                  <p className="font-black text-xs">{config.storeName}</p>
                  <button type="button" onClick={() => { playClick(); onScreenChange('home'); }} className="block w-full text-[11px] font-bold opacity-70">{t('hero.003')}</button>
                  <button type="button" onClick={() => { playClick(); onScreenChange('products'); }} className="block w-full text-[11px] font-bold opacity-70">{t('studio.031')}</button>
                </div>
                <div className="space-y-1.5">
                  <p className="font-black text-xs">{t('studio.030')}</p>
                  <button type="button" onClick={() => { playClick(); onScreenChange('offers'); }} className="block w-full text-[11px] font-bold opacity-70">{t('studio.030')}</button>
                  <button type="button" onClick={() => { playClick(); onScreenChange('about'); }} className="block w-full text-[11px] font-bold opacity-70">{t('studio.032')}</button>
                </div>
                <div className="space-y-1.5">
                  <p className="font-black text-xs">{t('studio.185', { number: '' }).replace(' — ', '')}</p>
                  <p className="text-[11px] font-bold opacity-70" dir="ltr">{config.whatsappNumber}</p>
                  <p className="text-[11px] font-bold opacity-70">{config.governorate}</p>
                </div>
              </div>
            </div>
          )}
          {rawAxes.footer === 'social' && (
            <div className="reveal store-footer mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4 text-center space-y-2" style={{ backgroundColor: meta.cardBg }}>
              <p className="font-black text-sm">{config.storeName}</p>
              <p className="text-[11px] font-bold opacity-70">{t('studio.146')}</p>
              <div className="flex items-center justify-center gap-2">
                <span className="w-9 h-9 rounded-full text-[var(--on-acc,#FFFFFF)] flex items-center justify-center" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
                  <FacebookIcon className="w-4 h-4" />
                </span>
                <span className="w-9 h-9 rounded-full text-[var(--on-acc,#FFFFFF)] flex items-center justify-center" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
                  <InstagramIcon className="w-4 h-4" />
                </span>
                {waDigits ? (
                  <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" className="px-3 h-9 rounded-full text-white text-[11px] font-black flex items-center" style={{ backgroundColor: '#25D366' }}>WhatsApp</a>
                ) : null}
              </div>
            </div>
          )}
          {rawAxes.footer === 'payment' && (
            <div className="reveal store-footer mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4 text-center space-y-2" style={{ backgroundColor: meta.cardBg }}>
              <p className="font-black text-sm">{t('studio.075')}</p>
              <p className="text-[11px] font-bold opacity-70">{t('studio.076')}</p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <PaymentMethodChips chipClassName="px-2 py-0.5 rounded-full border border-black/15 bg-white text-[11px] font-black text-slate-700" logoClassName="w-3.5 h-3.5" />
              </div>
              <p className="text-[11px] font-bold opacity-70">{t('studio.146')}</p>
            </div>
          )}
          {rawAxes.footer === 'big-cta' && (
            <div className="reveal store-footer mx-3 mt-3 rounded-2xl p-5 text-center space-y-2 text-[var(--on-acc,#FFFFFF)]" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
              <p className="font-black text-lg leading-tight">{config.storeName}</p>
              <p className="text-[11px] font-bold opacity-90">{config.tagline}</p>
              <button
                type="button"
                onClick={() => { playClick(); onScreenChange('products'); scrollToProducts(); }}
                className="mt-1 px-5 py-2 rounded-full bg-white font-black text-xs"
                style={{ color: 'var(--acc, #D9722B)' }}
              >{t('studio.130')}</button>
            </div>
          )}
          {rawAxes.footer === 'contact' && (
            <div className="reveal store-footer mx-3 mt-3 rounded-2xl border-2 border-black/15 p-4 text-center space-y-1.5" style={{ backgroundColor: meta.cardBg }}>
              <p className="font-black text-sm">{config.storeName}</p>
              <p className="text-[11px] font-bold opacity-70">{t('studio.186', { number: config.whatsappNumber })}</p>
              <p className="text-[11px] font-bold opacity-70">{config.governorate}</p>
              {waDigits ? (
                <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" className="inline-block px-4 py-2 rounded-xl text-[var(--on-acc,#FFFFFF)] text-xs font-black" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
                  {t('studio.185', { number: config.whatsappNumber })}
                </a>
              ) : null}
            </div>
          )}

          {/* Store footer preview — compact electrolo-style footer (B1):
          newsletter + link groups (Pages / Shop / Contact Us) + payment
          badges + social icons + policy links + back-to-top, ending in
          a plain left-aligned "Powered by Sketch Order" line linking to
          the platform (not a pill). A 'wordmark' footer adds a big brand wordmark
          above it; a menu-family preset shows contact + powered-by only
          (no copyright line). The footer-axis blocks above stay as the
          preset's own flavour; their newsletter form is not repeated
          here. */}
          <div className="reveal store-footer mt-3 pt-3 border-t-2 border-black/15 px-3 space-y-2.5" style={{ backgroundColor: meta.cardBg }}>
            {axes.footer === 'wordmark' && (
              <p className="font-black leading-none py-1 text-center" style={{ fontSize: '1.9rem' }}>{config.storeName}</p>
            )}
            {axes.footer !== 'newsletter' && axes.footer !== 'trust' && isSectionOn(config, 'newsletter') && (
              <div className="text-center space-y-1.5">
                <p className="font-black text-xs" style={{ color: 'var(--acc, #D9722B)' }}>{t('studio.075')}</p>
                <div className="flex gap-2 max-w-64 mx-auto">
                  <input
                    type="email"
                    placeholder={t('studio.077')}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border-2 border-black/20 bg-white text-slate-900 text-[11px] font-bold outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => playClick()}
                    className="px-3 py-2 rounded-xl text-white text-[11px] font-black shrink-0"
                    style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                  >{t('studio.145')}</button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="space-y-1">
                <p className="font-black text-xs">الصفحات</p>
                <button type="button" onClick={() => { playClick(); onScreenChange('home'); }} className="block w-full text-[11px] font-bold opacity-70">{t('hero.003')}</button>
                <button type="button" onClick={() => { playClick(); onScreenChange('products'); }} className="block w-full text-[11px] font-bold opacity-70">{t('studio.031')}</button>
                <button type="button" onClick={() => { playClick(); onScreenChange('offers'); }} className="block w-full text-[11px] font-bold opacity-70">{t('studio.030')}</button>
                <button type="button" onClick={() => { playClick(); onScreenChange('about'); }} className="block w-full text-[11px] font-bold opacity-70">{t('studio.032')}</button>
              </div>
              <div className="space-y-1">
                <p className="font-black text-xs">تسوّق</p>
                {config.categories.filter((c) => c !== t('studio.026')).slice(0, 4).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => { playClick(); onSelectCategory(c); onScreenChange('products'); }}
                    className="block w-full text-[11px] font-bold opacity-70 truncate"
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="space-y-1">
                <p className="font-black text-xs">تواصل معنا</p>
                <p className="text-[11px] font-bold opacity-70" dir="ltr">{config.whatsappNumber}</p>
                {waDigits ? (
                  <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" className="block text-[11px] font-bold opacity-70">واتساب</a>
                ) : null}
                <p className="text-[11px] font-bold opacity-70">{config.governorate}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <PaymentMethodChips chipClassName="px-2 py-0.5 rounded-full border border-black/15 bg-white text-[11px] font-black text-slate-700" logoClassName="w-3.5 h-3.5" />
            </div>
            <div className="flex items-center justify-center gap-2">
              <span className="w-8 h-8 rounded-full bg-slate-950 text-white flex items-center justify-center">
                <FacebookIcon className="w-4 h-4" />
              </span>
              <span className="w-8 h-8 rounded-full bg-slate-950 text-white flex items-center justify-center">
                <InstagramIcon className="w-4 h-4" />
              </span>
              {waDigits ? (
                <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" className="h-8 px-3 rounded-full bg-[#25D366] text-white text-[11px] font-black flex items-center">WhatsApp</a>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-black">
              {(['الشحن والتوصيل', 'الاستبدال والاسترجاع', 'الشروط والأحكام', 'سياسة الخصوصية'] as const).map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => { playClick(); onScreenChange('about'); }}
                  className="underline underline-offset-2 opacity-80 hover:opacity-100"
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-black/10 pt-2">
              <div className="text-[11px] font-bold opacity-70 space-y-0.5">
                <p>{t('studio.186', { number: config.whatsappNumber })}</p>
                {layoutFamily !== 'menu' && (
                  <p>{t('studio.187', { store: config.storeName })}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => { playClick(); previewRootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
                className="w-8 h-8 rounded-full bg-slate-950 text-white flex items-center justify-center shrink-0"
                aria-label="العودة للأعلى"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
            </div>
            <p dir="ltr" className="text-left text-[11px] font-bold opacity-70 pb-1">
              <a
                href="https://sketchorder.vercel.app"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2 hover:opacity-100"
              >
                Powered by Sketch Order
              </a>
            </p>
          </div>
          </div>
          )}
        </div>
      )}

      {/* Sticky cart bar — cart axis 'sticky-bar' only. The floating and
      bottom-nav cart entries are rendered by the parent as an absolute
      sibling of the frame; 'header-only' has no bar at all (the header
      cart button is the entry). */}
      {axes.cart === 'sticky-bar' && screen === 'home' && cartCount > 0 && isSectionOn(config, 'floatingCart') && (
        <div
          key={cartCount}
          className="store-cart slide-up-in sticky bottom-0 z-10 flex items-center gap-2 px-3 py-2.5 border-t-2 border-black/15"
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
            className="px-4 py-2 rounded-xl text-[var(--on-acc,#FFFFFF)] text-xs font-black"
            style={{ backgroundColor: 'var(--acc, #D9722B)' }}
          >{t('studio.147')}</button>
        </div>
      )}

      {/* Dedicated product page (#4): when a product is tapped, the
      shared StoreProductPage covers the whole preview frame (its own
      scroll) with a back button to the storefront. Cart/checkout keep
      working: add-to-cart uses the preview cart, buy-now jumps to the
      cart screen. */}
      {expandedProduct && (
        <div ref={overlayRef} className="absolute inset-0 z-30 overflow-y-auto" style={{ backgroundColor: meta.cardBg }}>
          <StoreProductPage
            key={expandedProduct.id}
            product={expandedProduct}
            products={config.products}
            currency={config.currency}
            accent={config.accentColor ?? meta.accentColor ?? '#D9722B'}
            onAccText={contrastTextOn(config.accentColor ?? meta.accentColor ?? '#D9722B')}
            dark={meta.dark}
            cardBg={meta.cardBg}
            sizeGuide={isSectionOn(config, 'sizeGuide') ? sizeGuide : undefined}
            sizeGuideExtras={
              isSectionOn(config, 'sizeGuide') && !config.sizeGuide && eo.sizeGuide
                ? { fabric: eo.sizeGuide.fabric, fit: eo.sizeGuide.fit, choose: eo.sizeGuide.choose }
                : undefined
            }
            freeShippingThreshold={freeShipThreshold}
            showGalleryThumbs={eo.galleryThumbs ?? false}
            showWishlist={eo.wishlist ?? false}
            wishlistActive={eoWish.includes(expandedProduct.id)}
            altPhotos={resolveProductViews(expandedProduct, features)}
            mediaToggles={{ frontBack: features?.frontBack, modelGarment: features?.modelGarment }}
            sizeCalc={features?.sizeCalculator}
            specChips={features?.specChips}
            outfit={previewOutfit}
            onAddOutfit={(items) => items.forEach((it) => { for (let i = 0; i < it.qty; i++) onAddToCart(it.product, it.size, it.color); })}
            cod={features?.codQuickOrder ? {
              enabled: true,
              qtyOptions: features.codQuickOrder.qtyOptions,
              // Demo submit (preview only): adds the lines to the preview
              // cart and returns a PREVIEW id — no DB write, no order.
              onSubmit: async (_fields: CodFields, order: CodOrder): Promise<CodSubmitResult> => {
                order.lines.forEach((l) => { for (let i = 0; i < l.qty; i++) onAddToCart(l.product, l.size, l.color); });
                return { ok: true, orderId: `PREVIEW-${Math.floor(1000 + Math.random() * 9000)}` };
              },
              onDone: () => onExpand(null),
            } : undefined}
            onToggleWishlist={(id) => setEoWish((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))}
            showShare={eo.share ?? false}
            onShare={() => {
              if (navigator.clipboard) navigator.clipboard.writeText(`https://sketchorder.vercel.app/#/store/${meta.id}`).catch(() => {});
            }}
            buyLabel={eoBuyLabel}
            onAddToCart={(p, size, color, qty) => { for (let i = 0; i < qty; i++) onAddToCart(p, size, color); }}
            onBuyNow={(p, size, color, qty) => {
              for (let i = 0; i < qty; i++) onAddToCart(p, size, color);
              onExpand(null);
              onScreenChange('cart');
            }}
            onOpenProduct={(p) => onExpand(p.id)}
            onBack={() => onExpand(null)}
            onOpenCart={() => { onExpand(null); onScreenChange('cart'); }}
            cartCount={cartCount}
            onPlayClick={() => playClick()}
          />
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// PreviewChrome — floating cart button / bottom nav for the cart axes
// that live outside the preview scroll content ('floating' /
// 'bottom-nav'). 'sticky-bar' renders inside StorefrontPreview and
// 'header-only' renders nothing here. Rendered by the PARENT as an
// absolutely-positioned
// sibling of the scaled device frame (and of the live-preview modal
// content) — never `fixed` or `sticky` inside the preview scroll content,
// where `fixed` would escape the frame and `sticky` would not persist.
// The call sites wrap it in a frame-width (or max-w-3xl) container that
// positions it at the bottom of the visible preview.
// ---------------------------------------------------------------------------
const PreviewChrome: React.FC<{
  cart: CartAxis;
  cartCount: number;
  cartTotal: number;
  screen: PreviewScreen;
  showFloatingCart: boolean;
  onNavigate: (s: PreviewScreen) => void;
  accent: string;
  cardBg: string;
}> = ({ cart: cartRaw, cartCount, screen, showFloatingCart, onNavigate, accent, cardBg }) => {
  const { t } = useLanguage();
  // New cart variants normalize to a structural base (sectionVariants):
  // floating-pill / center-fab render as the floating button (restyled
  // by the sv-cart-* root class), mini-bar / checkout-bar as the sticky
  // bar, top-bar / drawer render nothing here (their own branches).
  const cart = axisBase('cart', cartRaw);
  if (cartRaw === 'drawer') {
    // Side-edge cart tab (cart axis 'drawer'): a vertical tab on the
    // frame's edge that opens the cart. Hidden on the cart screen, and
    // hidden entirely when the merchant switches the floating-cart
    // section off (the header cart button stays the entry).
    if (screen === 'cart' || !showFloatingCart) return null;
    return (
      <button
        type="button"
        onClick={() => { playClick(); onNavigate('cart'); }}
        className="store-cart-fab relative px-2 py-3 rounded-l-2xl text-white shadow-lg flex flex-col items-center gap-1"
        style={{ backgroundColor: accent }}
        aria-label={t('studio.027')}
      >
        <ShoppingBag className="w-5 h-5" />
        <span className="text-[10px] font-black" style={{ writingMode: 'vertical-rl' }}>{t('studio.027')}</span>
        {cartCount > 0 && (
          <span className="min-w-5 h-5 px-1 rounded-full bg-[#D9722B] text-white text-[11px] font-black flex items-center justify-center">
            {cartCount}
          </span>
        )}
      </button>
    );
  }
  // NOTE: the `cartTotal` prop is still accepted (the parent passes it) but
  // no cart-axis branch renders a total anymore — the old menu bottom bar
  // that showed it was subsumed by the in-preview 'sticky-bar'.
  if (cart === 'bottom-nav') {
    // Sticky bottom nav (cart axis 'bottom-nav'): the navigation itself —
    // visible on every screen, including the cart.
    const tabs = [
      ['home', t('hero.003')],
      ['offers', t('studio.030')],
      ['products', t('studio.031')],
    ] as const;
    return (
      <div className="store-cart flex border-t-2 border-black/15" style={{ backgroundColor: cardBg }}>
        {tabs.map(([p, label]) => (
          <button
            key={p}
            type="button"
            onClick={() => { playClick(); onNavigate(p); }}
            className="flex-1 py-2.5 text-xs font-black"
            style={screen === p ? { color: accent } : { opacity: 0.6 }}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => { playClick(); onNavigate('cart'); }}
          className="relative flex-1 py-2.5 text-xs font-black flex items-center justify-center gap-1"
          style={screen === 'cart' ? { color: accent } : { opacity: 0.6 }}
        >
          <ShoppingBag className="w-4 h-4" />
          {t('studio.027')}
          {cartCount > 0 && (
            <span className="min-w-5 h-5 px-1 rounded-full bg-[#D9722B] text-white text-[11px] font-black flex items-center justify-center">
              {cartCount}
            </span>
          )}
        </button>
      </div>
    );
  }
  if (cart === 'floating') {
    // Floating circular cart button (cart axis 'floating') with a count badge.
    // Hidden on the cart screen itself, and when the merchant switches
    // the floating-cart section off (the header cart button stays the
    // entry). The bottom-nav branch below is navigation, not cart
    // chrome, so the toggle never hides it. Deliberately small (w-11) —
    // the parent wrappers give it bottom-6 + side-6 margins so it floats
    // clear of the frame corner instead of sticking to it.
    if (screen === 'cart' || !showFloatingCart) return null;
    return (
      <button
        key={cartCount}
        type="button"
        onClick={() => { playClick(); onNavigate('cart'); }}
        className="store-cart-fab shake-once relative w-11 h-11 rounded-full text-[var(--on-acc,#FFFFFF)] shadow-lg flex items-center justify-center"
        style={{ backgroundColor: accent }}
        aria-label={t('studio.027')}
      >
        <ShoppingBag className="w-5 h-5" />
        {cartCount > 0 && (
          <span className="absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full bg-[#D9722B] text-white text-[11px] font-black flex items-center justify-center">
            {cartCount}
          </span>
        )}
      </button>
    );
  }
  return null;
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
  // Niche filter for the template picker (Task 5): narrows the template
  // <select> to one of the 20 categories; the current template always
  // stays visible so the filter never loses the merchant's work.
  const [studioNicheFilter, setStudioNicheFilter] = useState<string>('all');
  const [storeConfig, setStoreConfig] = useState<CustomStoreConfig>(() => {
    // Old drafts / old tenant rows predate the newer section keys and
    // the reorder field — fill them so the panel and the preview never
    // read an undefined toggle or order.
    const base = normalizeStoreSections(
      draftMatchesRequest
        ? initialDraft!.storeConfig
        : buildInitialStoreConfig(initialId, initialConfig),
    );
    // Old drafts saved the scheme id only at the draft top level — stamp
    // it into the config itself so it travels with the order.
    const draftSchemeId = draftMatchesRequest ? readSchemeIdFromDraft(initialDraft) : null;
    // Same for the picked font: old drafts kept it only at the top level.
    const draftFont =
      draftMatchesRequest && initialDraft?.selectedFont
        ? FONT_FAMILIES[initialDraft.selectedFont as FontId]
        : undefined;
    if ((draftSchemeId && !base.colorSchemeId) || (draftFont && !base.fontFamily)) {
      return {
        ...base,
        ...(draftSchemeId && !base.colorSchemeId ? { colorSchemeId: draftSchemeId } : {}),
        ...(draftFont && !base.fontFamily ? { fontFamily: draftFont } : {}),
      };
    }
    return base;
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

  // (Removed 2026-12-10: the phone used to scale down to fit the
  // available viewport height — viewportH / isLgUp tracking lived here
  // for that. The phone now renders 1:1 at all times (see the iPhone
  // frame comment below), so the tracking is gone.)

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

  // Item 7 — "Sketch Order style": one click applies the site's own
  // style (colour scheme + accent + font + layout preset) to ANY
  // template's draft, so the preview updates immediately. The tokens
  // come from the runtime lookup above; absent template -> no-op.
  const sketchTokens = sketchOrderStyleTokens();
  const applySketchOrderStyle = () => {
    const tokens = sketchOrderStyleTokens();
    if (!tokens) return;
    playClick();
    // The font picker state must follow the token font, else the preview
    // (fontTouched ? FONT_FAMILIES[selectedFont] : meta.fontFamily) would
    // keep showing the old font while the config carries the new one.
    // The sketch font ("'Cairo', 'Marhey', sans-serif") is not one of
    // the 12 picker families verbatim, so match on the first family name
    // (Cairo) when there is no exact match.
    const firstFamily = tokens.fontFamily.split(',')[0]?.replace(/['"]/g, '').trim();
    const fontEntry = (Object.entries(FONT_FAMILIES) as [FontId, string][]).find(
      ([, family]) => family === tokens.fontFamily || family.split(',')[0]?.replace(/['"]/g, '').trim() === firstFamily,
    );
    setSelectedFont(fontEntry ? fontEntry[0] : 'cairo');
    setFontTouched(true);
    // The sketch colour scheme ('sketch-order') drives the cream page
    // tone in the preview (previewMeta) and the live store — set it like
    // applyColorScheme does, instead of clearing the scheme.
    setSelectedSchemeId(tokens.colorSchemeId ?? null);
    setStoreConfig((p) => ({
      ...p,
      accentColor: tokens.accentColor,
      colorSchemeId: tokens.colorSchemeId,
      fontFamily: tokens.fontFamily,
      layoutPreset: tokens.layoutPreset,
      layoutOverrides: undefined,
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

  const handleToggleSection = (key: StoreSectionKey) => {
    playClick();
    setStoreConfig((prev) => ({
      ...prev,
      sections: { ...prev.sections, [key]: !prev.sections[key] },
    }));
  };

  // Section defs + the merchant's live flow order (validated: unknown
  // keys dropped, missing defaults appended — see effectiveSectionOrder).
  const sectionDefs = getSectionDefs(t);
  const sectionDefByKey = Object.fromEntries(sectionDefs.map((d) => [d.key, d])) as Record<
    StoreSectionKey,
    SectionDef
  >;
  const flowOrder = effectiveSectionOrder(storeConfig.sectionOrder);
  const activeSectionsCount = sectionDefs.filter((s) => isSectionOn(storeConfig, s.key)).length;

  // ---- Section reorder (pointer drag, no new deps) ----
  // One gesture serves both the horizontal strip and the flow rows'
  // drag handles: pointerdown records the pointer, the drag activates
  // only after 8px of movement (a plain tap still toggles, and a
  // scroll starting on a handle is never hijacked — the handle is a
  // narrow grip, the rest of the row scrolls normally). Handles/chips
  // use touch-action: none: that is what actually keeps the browser
  // from stealing the gesture for scrolling — with pan-y/pan-x the
  // browser would take the drag axis and fire pointercancel, so a
  // touch drag could never start. The strip itself keeps pan-x so it
  // still swipe-scrolls when the user grabs its empty gaps.
  const DRAG_THRESHOLD = 8;
  const [dragSection, setDragSection] = useState<OrderableSectionKey | null>(null);
  const [dragTarget, setDragTarget] = useState<OrderableSectionKey | null>(null);
  const [openSectionGroups, setOpenSectionGroups] = useState<Record<SectionGroupId, boolean>>({
    flow: true,
    chrome: true,
    cart: true,
  });
  const dragPointer = useRef<{
    key: OrderableSectionKey;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  // A drag ends with a click on the same row — without this the row
  // would toggle right after being dropped. The flag is cleared by the
  // click itself, or by a zero-timeout when no click follows (cancel).
  const suppressNextToggle = useRef(false);
  const onSectionDragStart = (e: React.PointerEvent, key: OrderableSectionKey) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragPointer.current = { key, startX: e.clientX, startY: e.clientY, active: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onSectionDragMove = (e: React.PointerEvent) => {
    const d = dragPointer.current;
    if (!d) return;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_THRESHOLD) return;
      d.active = true;
      setDragSection(d.key);
    }
    // The element under the pointer tells us the drop target: flow rows
    // and strip chips both carry data-section-key.
    const el = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest?.('[data-section-key]') as HTMLElement | null;
    const target = el?.dataset.sectionKey as OrderableSectionKey | undefined;
    setDragTarget(target && target !== d.key ? target : null);
  };
  const onSectionDragEnd = () => {
    const d = dragPointer.current;
    dragPointer.current = null;
    if (!d) return;
    const target = dragTarget;
    setDragSection(null);
    setDragTarget(null);
    if (!d.active) return;
    suppressNextToggle.current = true;
    window.setTimeout(() => {
      suppressNextToggle.current = false;
    }, 0);
    if (target && target !== d.key) {
      playClick();
      setStoreConfig((prev) => {
        const order = effectiveSectionOrder(prev.sectionOrder);
        const from = order.indexOf(d.key);
        const to = order.indexOf(target);
        if (from < 0 || to < 0 || from === to) return prev;
        const next = [...order];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        return { ...prev, sectionOrder: next };
      });
    }
  };

  const setImages = (patch: Partial<NonNullable<CustomStoreConfig['images']>>) => {
    setStoreConfig((prev) => ({ ...prev, images: { ...(prev.images || {}), ...patch } }));
  };

  // ---- Cart (badge starts at 0 / hidden when empty; each add is exactly +1) ----
  // A line is one product + one size + one colour (B6): the same product
  // in another variant is a separate line, and the pick is stored on the
  // line (selectedSize / selectedColor) so it travels into the order.
  const addToCart = (p: CustomProduct, size?: string, color?: string) => {
    playCashSound();
    playButtonPop();
    flyToCart();
    const selSize = size ?? p.sizes?.[0] ?? '';
    const selColor = color ?? p.colors?.[0]?.name ?? '';
    setCart((prev) => {
      const found = prev.find((i) => i.id === p.id && i.selectedSize === selSize && i.selectedColor === selColor);
      if (found) return prev.map((i) => (i.id === p.id && i.selectedSize === selSize && i.selectedColor === selColor ? { ...i, quantity: i.quantity + 1 } : i));
      return [...prev, { ...p, quantity: 1, selectedSize: selSize, selectedColor: selColor }];
    });
  };
  // Button sounds (Task 7): the storefront sound flag follows the
  // config toggle (default ON); the merchant flips it in the Studio panel.
  useEffect(() => {
    setSoundEnabled(storeConfig.soundsEnabled !== false);
  }, [storeConfig.soundsEnabled]);

  const updateQty = (index: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((i, idx) => (idx === index ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i))
        .filter((i) => i.quantity > 0),
    );
  };
  const removeFromCart = (index: number) => {
    setCart((prev) => prev.filter((_, idx) => idx !== index));
  };

  // ---- Product add / edit / delete (same panel; no invented prices) ----
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formOriginalPrice, setFormOriginalPrice] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  // Variants (B6): sizes as a comma-separated list, colours as a
  // comma-separated list of hex codes (same convention as the portal).
  const [formSizes, setFormSizes] = useState('');
  const [formColors, setFormColors] = useState('');
  const [formError, setFormError] = useState('');

  const resetProductForm = () => {
    setEditingId(null);
    setFormName('');
    setFormPrice('');
    setFormOriginalPrice('');
    setFormCategory('');
    setFormImageUrl('');
    setFormSizes('');
    setFormColors('');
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
    setFormSizes((p.sizes ?? []).join('، '));
    setFormColors((p.colors ?? []).map((c) => c.hex).join('، '));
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
    // Variants (B6): stored only when the merchant enters them — never
    // invented. Colours are hex codes; the display name is the hex itself
    // (same convention as the merchant portal).
    const sizes = formSizes.split(/[,،]/).map((s) => s.trim()).filter(Boolean);
    const colors = formColors
      .split(/[,،]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((hex) => ({ name: hex, hex }));

    if (editingId) {
      setStoreConfig((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === editingId
            ? {
                ...p,
                name: formName.trim(),
                price,
                originalPrice,
                category,
                imageUrl,
                sizes: sizes.length > 0 ? sizes : undefined,
                colors: colors.length > 0 ? colors : undefined,
              }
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
        sizes: sizes.length > 0 ? sizes : undefined,
        colors: colors.length > 0 ? colors : undefined,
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

  // True device widths for the preview frame (px). Desktop renders at
  // full width (the controls panel drops below the preview in desktop
  // mode, so the frame gets the whole main column instead of a narrow
  // centred column); phone renders at a true 390px and is never shrunk
  // (the frame scrolls sideways on a narrower column instead); tablet
  // scales to fit. Switching modes always changes what you see.
  const deviceWidth = viewportMode === 'mobile' ? 390 : viewportMode === 'tablet' ? 768 : 1280;
  const previewFrameHeight = viewportMode === 'desktop' ? 760 : 620;
  // Tablet/desktop scale: 1 when the frame fits the column, otherwise
  // the fit ratio — but NEVER below 0.85. A deep `transform: scale()`
  // downscale is what made the preview pixelated: the browser
  // rasterizes the subtree at the scaled size, so text and images go
  // soft (see the iPhone frame comment below). Below 0.85 the frame
  // simply overflows the column and scrolls sideways inside its
  // `overflow-x-auto` wrapper instead of going blurry.
  const previewScale = viewportMode === 'mobile'
    ? 1
    : previewColWidth > 0
      ? Math.max(0.85, Math.min(1, previewColWidth / deviceWidth))
      : 1;

  // ---- iPhone 13 frame (mobile mode, Item D) ----
  // True device size: 390×844 points, ~47px corner radius, a 10px
  // bezel, the WIDE iPhone 13 notch (190px, speaker slot + front
  // camera — NOT a Dynamic Island pill, which is iPhone 14 Pro) and
  // home indicator. The phone renders 1:1 — NO `transform: scale()`
  // downscale, ever. The old code scaled the whole phone to fit the
  // available viewport height (typically ~0.75 on a laptop), and that
  // downscale is what made the preview pixelated: the browser
  // rasterizes the 390px subtree at the scaled size, so every glyph
  // and image went soft. That is not the whole story for images, though:
  // `?w=600` is NOT ~1.5x the hero — on a DPR-3 phone the ~317 CSS px
  // hero is ~951 device px, so a 600px source is upscaled ~1.6x (worse
  // with the Ken Burns 1.08x zoom), and a pale low-contrast photo reads
  // washed-out in the 16/7 strip whatever its resolution. Hero images
  // that need to read on phones should be served wider (Sitra's is now
  // w=1200) and carry subject matter across the full frame height.
  // A 1:1 phone is 844px tall, so on a short viewport it is taller
  // than the screen: that is handled by layout, not by shrinking —
  // the preview column is sticky with its own scroll (see below), the
  // phone wrapper caps at 50vh with its own scroll below lg, and the
  // storefront itself still scrolls inside the 824px screen
  // (844 - 2×bezel). It is never shrunk.
  const PHONE_W = 390;
  const PHONE_H = 844;
  const PHONE_BEZEL = 10;
  const PHONE_SCREEN_H = PHONE_H - PHONE_BEZEL * 2;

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
    widePreview: viewportMode === 'desktop',
    variantTick: JSON.stringify([storeConfig.colorSchemeId, storeConfig.fontFamily, storeConfig.layoutPreset, storeConfig.layoutOverrides]),
  };

  // Resolved layout axes of the store being previewed, for the
  // parent-owned PreviewChrome (floating cart button / bottom nav) and
  // the layout chooser below. resolveStoreLayout applies the chosen
  // preset + overrides, so the preview updates live as they change.
  const previewAxes = resolveStoreLayout(storeConfig, previewMeta.id);
  // Cart chrome is gated on the NORMALIZED cart axis (sectionVariants):
  // the raw value 'floating-pill' / 'center-fab' normalizes to
  // 'floating', and the live store renders the floating button for
  // those — but the old code gated the overlay on the RAW value, so
  // picking either variant showed NO cart button in the Studio preview
  // while the bought store had one. 'drawer' is raw-only (its base is
  // 'header-only'): the live store renders its side tab from the raw
  // value, so the Studio overlay must too (see the drawer branch
  // below) — previously the drawer tab never appeared in the preview.
  const previewCartBase = axisBase('cart', previewAxes.cart);
  const activePresetId =
    storeConfig.layoutPreset && layoutPresetById(storeConfig.layoutPreset)
      ? storeConfig.layoutPreset
      : storeLayoutFor(selectedTemplateId);
  const activePreset = layoutPresetById(activePresetId);
  // Item 7 — is the draft already wearing the Sketch Order style?
  // (Used for the preset button's active ring.)
  const sketchStyleActive = !!sketchTokens &&
    storeConfig.accentColor === sketchTokens.accentColor &&
    (fontTouched ? FONT_FAMILIES[selectedFont] : meta.fontFamily) === sketchTokens.fontFamily &&
    activePresetId === sketchTokens.layoutPreset &&
    (sketchTokens.colorSchemeId === undefined || storeConfig.colorSchemeId === sketchTokens.colorSchemeId);
  const customLayout = isCustomLayout(storeConfig);
  const presetNameFor = (p: LayoutPreset) => (lang === 'ar' ? p.name : p.nameEn);
  const previewCartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const previewCartTotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const previewChromeProps = {
    cart: previewAxes.cart,
    cartCount: previewCartCount,
    cartTotal: previewCartTotal,
    screen,
    showFloatingCart: isSectionOn(storeConfig, 'floatingCart'),
    onNavigate: setScreen,
    accent: storeConfig.accentColor,
    cardBg: previewMeta.cardBg,
  };

  // ---- Layout chooser + customizer (writes layoutPreset /
  // layoutOverrides into storeConfig; the draft autosave persists them
  // wholesale and resolveStoreLayout applies them to the preview). ----
  const selectLayoutPreset = (id: string) => {
    playClick();
    setStoreConfig((p) => ({ ...p, layoutPreset: id, layoutOverrides: undefined }));
  };
  const setLayoutAxis = <K extends keyof LayoutAxes>(axis: K, value: LayoutAxes[K]) => {
    playClick();
    setStoreConfig((p) => {
      const base =
        layoutPresetById(p.layoutPreset ?? '')?.axes ?? resolveStoreLayout(p, selectedTemplateId);
      const next: Partial<LayoutAxes> = { ...(p.layoutOverrides ?? {}) };
      if (base[axis] === value) delete next[axis];
      else next[axis] = value;
      return { ...p, layoutOverrides: Object.keys(next).length > 0 ? next : undefined };
    });
  };
  const resetLayoutOverrides = () => {
    playClick();
    setStoreConfig((p) => ({ ...p, layoutOverrides: undefined }));
  };

  const dark = studioDark;
  // Rail text colours (Issue 1): pin the context-rail text to the Studio
  // theme — dark #0F0F0F headings / zinc-600 descriptions on the light
  // cards, white / zinc-300 on the dark cards. Second layer under the
  // `html.dark .studio-chrome` carve-out in index.css (the actual fix:
  // the site-wide `html.dark p` rule forced every rail <p> to pale
  // #D4D4D8 on white cards).
  const railHeadCls = dark ? 'text-white' : 'text-[#0F0F0F]';
  const railDescCls = dark ? 'text-zinc-300' : 'text-zinc-600';
  const chromeCls = dark
    ? 'bg-[#111111] text-white border-zinc-700'
    : 'bg-[#FAF8F5] text-[#0F0F0F]';

  const topBtn =
    'fx-btn shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-black/60 bg-white text-[#0F0F0F] text-xs font-black hover:border-[#D9722B] hover:text-[#D9722B] whitespace-nowrap sketch-shadow-sm';

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className={`studio-chrome fx-ambient-bg min-h-screen ${chromeCls}`}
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
            value={studioNicheFilter}
            onChange={(e) => {
              playClick();
              setStudioNicheFilter(e.target.value);
            }}
            className={`${topBtn} max-w-40 cursor-pointer`}
            title={t('categories.all', { count: STUDIO_TEMPLATES.length })}
            aria-label={t('categories.all', { count: STUDIO_TEMPLATES.length })}
          >
            <option value="all">{t('categories.all', { count: STUDIO_TEMPLATES.length })}</option>
            {STORE_CATEGORIES.filter((c) =>
              STUDIO_TEMPLATES.some(
                (tmpl) => storeNicheForTemplate(TEMPLATE_NICHES_MAP[tmpl.id], tmpl.category, tmpl.id) === c.id,
              ),
            ).map((c) => (
              <option key={c.id} value={c.id}>
                {t(`categories.${c.id}`)}
              </option>
            ))}
          </select>

          <select
            value={selectedTemplateId}
            onChange={(e) => handleSelectTemplate(e.target.value as TemplateId)}
            className={`${topBtn} max-w-44 cursor-pointer`}
            title={t('studio.081')}
            aria-label={t('studio.081')}
          >
            {(() => {
              const filtered = STUDIO_TEMPLATES.filter(
                (tmpl) =>
                  studioNicheFilter === 'all' ||
                  storeNicheForTemplate(TEMPLATE_NICHES_MAP[tmpl.id], tmpl.category, tmpl.id) === studioNicheFilter,
              );
              const current = STUDIO_TEMPLATES.find((tmpl) => tmpl.id === selectedTemplateId);
              const visible =
                filtered.some((tmpl) => tmpl.id === selectedTemplateId) || !current
                  ? filtered
                  : [current, ...filtered];
              return visible.map((tmpl) => (
                <option key={tmpl.id} value={tmpl.id}>
                  {pickerTemplateName(tmpl.nameEn)}
                </option>
              ));
            })()}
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
      {/* Desktop mode: single column — the preview takes the full main
      width and the controls panel drops below it. Other modes keep the
      side-by-side layout (preview + sticky panel + context rail). */}
      <main className={`mx-auto w-full max-w-[1680px] 2xl:max-w-[1880px] px-3 sm:px-4 lg:px-6 py-4 flex flex-col gap-4 items-start ${viewportMode === 'desktop' ? 'lg:flex-col' : 'lg:grid lg:grid-cols-[minmax(340px,400px)_minmax(0,1fr)] xl:grid-cols-[minmax(360px,420px)_minmax(0,1fr)_minmax(280px,360px)] 2xl:grid-cols-[minmax(380px,460px)_minmax(0,1fr)_minmax(300px,380px)] lg:justify-center'}`}>
        {/* Preview — first on mobile. Below lg it sticks to the top of the
            viewport (under the Studio top bar) so the merchant always sees
            the result while scrolling the controls; the frame is capped at
            ~50vh on small screens so preview + controls share the screen,
            and the storefront still scrolls inside its own frame. At lg+
            the Studio is a 3-zone grid (panel | preview | context rail,
            Item A): the panel and rail are capped flexible tracks and the
            preview track is `minmax(0, 1fr)` — it STRETCHES to fill the
            workspace, so the grid always spans the full content box and
            the outer margin is just the page padding (~20–24px/side),
            not ~360px of dead space. (The old `minmax(0, auto)` track
            hugged the phone, so the centred grid left ~190px of empty
            track inside the 1680px container plus 120px outside it on
            each side at 1920px — the ~360px the smoke check saw.)
            STICKY AT DESKTOP TOO (2026-12-10): the column is
            `lg:sticky lg:top-14 lg:self-start` — same 56px toolbar
            offset as mobile — with its own scroll
            (`lg:max-h-[calc(100vh-3.5rem)] lg:overflow-y-auto`), so the
            1:1 phone never scrolls away while the controls column
            scrolls, and its bottom (home indicator / bottom nav) stays
            reachable on short viewports by scrolling the column itself.
            SINGLE preview only: the old ≥1800px desktop peek beside the
            phone was removed — it duplicated the store and read as two
            overlapping screens. The phone is centred in the stretched
            track instead. */}
        <div ref={previewColRef} className={`${viewportMode === 'desktop' ? 'order-1 lg:order-1' : 'order-1 lg:order-2'} flex-1 min-w-0 w-full max-sm:w-[calc(100%+24px)] max-sm:translate-x-3 max-lg:sticky max-lg:top-14 max-lg:z-20 max-lg:bg-[#FAF8F5] max-lg:dark:bg-[#111111] max-lg:pb-2 max-lg:border-b-2 max-lg:border-black/10 lg:sticky lg:top-14 lg:self-start lg:z-20 lg:max-h-[calc(100vh-3.5rem)] lg:overflow-y-auto`}>
          <div className="flex items-center justify-between mb-1 px-1">
            <p className="text-xs font-black" style={{ fontFamily: "'Marhey', 'Cairo', sans-serif" }}>{t('studio.190', { name: pickerTemplateName(meta.nameEn) })}</p>
            <p className="text-[11px] font-bold opacity-60">
              {viewportMode === 'mobile' ? t('studio.094') : viewportMode === 'tablet' ? t('studio.095') : t('studio.096')}
            </p>
          </div>
          {viewportMode === 'mobile' ? (
            /* iPhone 13 device frame (Item D): a true 390×844 phone —
            titanium body (rounded-[47px], 10px bezel, hard offset
            shadow), the WIDE iPhone 13 notch anchored to the top of
            the screen, home indicator, side buttons — rendered 1:1,
            never scaled (the old phoneScale downscale is what made
            the preview pixelated). The storefront scrolls inside the
            824px screen at a true 390px width. The wrapper is exactly
            the phone's real size and the phone is centred with
            `mx-auto` (NOT flex justify-center: with justify-center a
            horizontally overflowing child clips on the left and can't
            be scrolled to; auto margins keep it reachable). Below lg
            the wrapper caps at 50vh with its own vertical scroll, so
            the phone bottom stays reachable on small screens; at lg+
            the sticky column itself scrolls. The cart chrome renders
            INSIDE the phone box so it sits on the screen, not the
            bezel. */
            <div
              dir="ltr"
              className="w-full overflow-x-auto overflow-y-auto max-lg:max-h-[50vh] relative"
              style={{ height: PHONE_H }}
            >
              <div dir="rtl" className="relative mx-auto shrink-0" style={{ width: PHONE_W, height: PHONE_H }}>
                <div
                  className="relative"
                  style={{ width: PHONE_W, height: PHONE_H }}
                >
                  {/* Side buttons (decorative): mute + volume left, power right. */}
                  <div aria-hidden="true" className="absolute -left-[2px] top-[120px] h-6 w-[3px] rounded-full bg-[#4a4a4e]" />
                  <div aria-hidden="true" className="absolute -left-[2px] top-[160px] h-10 w-[3px] rounded-full bg-[#4a4a4e]" />
                  <div aria-hidden="true" className="absolute -left-[2px] top-[212px] h-10 w-[3px] rounded-full bg-[#4a4a4e]" />
                  <div aria-hidden="true" className="absolute -right-[2px] top-[170px] h-14 w-[3px] rounded-full bg-[#4a4a4e]" />
                  {/* Body: titanium edge + bezel + hard offset shadow. */}
                  <div className="absolute inset-0 rounded-[47px] border-2 border-black bg-[#262628] p-[10px] shadow-[6px_6px_0_rgba(15,15,15,0.9)]">
                    <div className="relative h-full w-full overflow-hidden rounded-[37px] bg-white">
                      <div className="overflow-y-auto" style={{ height: PHONE_SCREEN_H, paddingTop: 30 }}>
                        <StorefrontPreview {...previewProps} idPrefix="studio" />
                      </div>
                      {/* iPhone 13 notch: the WIDE notch (190px across
                      the top edge, rounded bottom corners) with the
                      earpiece speaker slot and the front-camera lens,
                      anchored to the top of the screen — the old
                      floating Dynamic Island pill was iPhone 14 Pro
                      and looked detached from the frame. */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute left-1/2 top-0 z-20 h-[30px] w-[190px] -translate-x-1/2 rounded-b-[16px] bg-black"
                      >
                        {/* Earpiece speaker slot. */}
                        <div aria-hidden="true" className="absolute left-1/2 top-[9px] h-[5px] w-[52px] -translate-x-1/2 rounded-full bg-[#2e2e31]" />
                        {/* Front camera lens (right side of the notch,
                        like the real iPhone 13), with a faint glint. */}
                        <div aria-hidden="true" className="absolute right-[26px] top-[11px] h-[11px] w-[11px] rounded-full bg-[#101014] ring-1 ring-white/10">
                          <div aria-hidden="true" className="absolute left-[3px] top-[3px] h-[3px] w-[3px] rounded-full bg-[#3a4a6b]" />
                        </div>
                      </div>
                      {/* Home indicator (difference blend: dark on light
                      content, light on dark content). */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-[7px] left-1/2 z-20 h-[5px] w-[120px] -translate-x-1/2 rounded-full bg-white mix-blend-difference"
                      />
                    </div>
                  </div>
                  {/* Layout chrome, on the screen: bottom nav hugs the
                  screen bottom (above the home indicator), the floating
                  button floats 24px above it, the drawer tab sits on
                  the screen's right edge, vertically centred. */}
                  {previewCartBase === 'bottom-nav' ? (
                    <div className="absolute bottom-[10px] left-[10px] z-10" style={{ width: PHONE_W - PHONE_BEZEL * 2 }}>
                      <PreviewChrome {...previewChromeProps} />
                    </div>
                  ) : previewCartBase === 'floating' ? (
                    <div className="absolute bottom-[34px] left-[10px] z-10 pointer-events-none" style={{ width: PHONE_W - PHONE_BEZEL * 2 }}>
                      <div className="flex justify-end pr-6">
                        <div className="pointer-events-auto">
                          <PreviewChrome {...previewChromeProps} />
                        </div>
                      </div>
                    </div>
                  ) : previewAxes.cart === 'drawer' ? (
                    <div className="absolute right-[10px] top-1/2 z-10 -translate-y-1/2">
                      <PreviewChrome {...previewChromeProps} />
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            /* Tablet / desktop: the plain rounded frame, sized to its
            visible width (deviceWidth × scale) inside a centred
            wrapper, so it never clips on one side: the layout width
            matches the visual width. Scale is 1 when the frame fits
            the column, otherwise the fit ratio floored at 0.85 (see
            the previewScale comment above) — a narrower column scrolls
            sideways instead of going blurry. */
            <div dir="ltr" className="w-full overflow-x-auto relative" style={{ height: previewFrameHeight * previewScale }}>
              <div dir="rtl" className="mx-auto" style={{ width: deviceWidth * previewScale, height: previewFrameHeight * previewScale }}>
                <div
                  className="border-2 border-black rounded-2xl bg-white overflow-hidden shadow-[4px_4px_0_#000]"
                  style={{ width: deviceWidth, height: previewFrameHeight, transform: `scale(${previewScale})`, transformOrigin: 'top left' }}
                >
                  <div className="overflow-y-auto" style={{ height: previewFrameHeight }}>
                    <StorefrontPreview {...previewProps} idPrefix="studio" />
                  </div>
                </div>
              </div>
              {/* Layout chrome (floating cart button / bottom nav / drawer
              tab, per the cart axis): absolutely positioned over the
              visible frame — a container exactly the frame's visible
              width, centred the same way. Gated on the NORMALIZED cart
              axis (previewCartBase), so floating-pill / center-fab get
              their floating button like the live store does. */}
              {previewCartBase === 'bottom-nav' ? (
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 z-10" style={{ width: deviceWidth * previewScale }}>
                  <PreviewChrome {...previewChromeProps} />
                </div>
              ) : previewCartBase === 'floating' ? (
                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 pointer-events-none" style={{ width: deviceWidth * previewScale }}>
                  <div className="flex justify-end pr-6">
                    <div className="pointer-events-auto">
                      <PreviewChrome {...previewChromeProps} />
                    </div>
                  </div>
                </div>
              ) : previewAxes.cart === 'drawer' ? (
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none" style={{ width: deviceWidth * previewScale }}>
                  <div className="flex justify-end">
                    <div className="pointer-events-auto">
                      <PreviewChrome {...previewChromeProps} />
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
          {/* (Removed 2026-12-10: the ≥1800px desktop peek — a second
          StorefrontPreview, idPrefix "studio-desktop" — sat beside the
          phone and read as two overlapping preview screens. Single
          preview only now; the phone is centred in the track. The
          fullscreen live preview (idPrefix "live", near the end of
          this file) is a separate view and is untouched. No state was owned by the
          peek: cart/screen/category/expanded state is all parent-owned
          and still drives the one remaining Studio preview.) */}
          <p className="text-[11px] font-bold opacity-60 text-center mt-2">{t('studio.152')}</p>
        </div>

        {/* Controls */}
        <div className={`studio-panel-scroll ${viewportMode === 'desktop' ? 'order-2 lg:order-2' : 'order-2 lg:order-1'} w-full shrink-0 space-y-3 ${viewportMode === 'desktop' ? '' : 'lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto'}`}>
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
                <Undo2 className="w-3.5 h-3.5 inline" /> {t('studio.191', { name: pickerTemplateName(meta.nameEn) })}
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
                      // The picked font travels with the order: stamp the
                      // CSS family into the config itself (like the color
                      // scheme id), so approval + the live store get it.
                      setStoreConfig((p) => ({ ...p, fontFamily: FONT_FAMILIES[f.id] }));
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
            {/* Sketch Order style preset (Item 7): one click applies the
                site's own style — colour scheme + accent + font + layout
                — to ANY template's draft. Runtime lookup; hidden entirely
                while the 'sketch-order' template is absent from the
                catalog. */}
            {sketchTokens && (
              <div>
                <span className="block text-xs font-black mb-1">نمط سكتش أوردر</span>
                <button
                  type="button"
                  onClick={applySketchOrderStyle}
                  className={`w-full rounded-xl border-2 overflow-hidden text-right transition-all ${
                    sketchStyleActive
                      ? 'border-[#D9722B] ring-2 ring-[#D9722B]'
                      : 'border-black/40 hover:border-black'
                  }`}
                >
                  <span className="flex items-center gap-1.5 px-3 py-2.5" style={{ backgroundColor: '#FAF8F5' }}>
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/20"
                      style={{ backgroundColor: sketchTokens.accentColor }}
                    />
                    <span className="text-xs font-black text-[#0F0F0F]" style={{ fontFamily: sketchTokens.fontFamily }}>
                      نمط سكتش أوردر
                    </span>
                    {sketchStyleActive && <Check className="w-3.5 h-3.5 shrink-0 text-[#D9722B]" />}
                  </span>
                  <span className="block px-3 pb-2 text-[10px] font-bold opacity-60">
                    ألوان وخط وهيكل الموقع الأصلي — بضغطة واحدة على أي قالب
                  </span>
                </button>
              </div>
            )}
            {/* Button sounds (Task 7): merchant toggle, stored in the
                config and travelling end-to-end to the live store. */}
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border-2 border-black/15 px-3 py-2">
              <span className="flex items-center gap-2 text-xs font-black">
                {storeConfig.soundsEnabled !== false ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                {t('studio.205')}
              </span>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  const next = storeConfig.soundsEnabled === false;
                  setStoreConfig((p) => ({ ...p, soundsEnabled: next }));
                  setSoundEnabled(next);
                  if (next) playButtonPop();
                }}
                className={`px-3 py-1.5 rounded-full text-[11px] font-black transition-colors ${storeConfig.soundsEnabled !== false ? 'bg-[#D9722B] text-white' : 'bg-black/10'}`}
                aria-pressed={storeConfig.soundsEnabled !== false}
              >
                {storeConfig.soundsEnabled !== false ? t('studio.206') : t('studio.207')}
              </button>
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
            {/* Reorder strip: the six flow sections as draggable chips, in
                live order. Horizontally scrollable when the panel is
                narrow; chips drag left/right to reorder (pointer events,
                8px activation — see onSectionDragStart). */}
            <p className="text-xs font-black opacity-70">{t('studio.208')}</p>
            <div
              className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
              style={{ touchAction: 'pan-x' }}
              role="list"
              aria-label={t('studio.208')}
            >
              {flowOrder.map((key, i) => (
                <span
                  key={key}
                  role="listitem"
                  data-section-key={key}
                  onPointerDown={(e) => onSectionDragStart(e, key)}
                  onPointerMove={onSectionDragMove}
                  onPointerUp={onSectionDragEnd}
                  onPointerCancel={onSectionDragEnd}
                  style={{ touchAction: 'none' }}
                  className={`shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-full border-2 text-[11px] font-black cursor-grab active:cursor-grabbing select-none ${
                    dragSection === key ? 'opacity-50 border-[#D9722B]' : 'border-black/20'
                  } ${dragTarget === key ? 'ring-2 ring-[#D9722B]' : ''} ${
                    isSectionOn(storeConfig, key) ? '' : 'opacity-50'
                  }`}
                >
                  <span className="opacity-60">{i + 1}</span>
                  {sectionDefByKey[key].label}
                </span>
              ))}
            </div>
            <p className="text-[11px] font-bold opacity-60">{t('studio.209')}</p>
            {SECTION_GROUPS.map((g) => {
              // The flow group renders in the merchant's live order; the
              // other groups render in definition order.
              const defs =
                g.id === 'flow'
                  ? flowOrder.map((key) => sectionDefByKey[key])
                  : sectionDefs.filter((d) => d.group === g.id);
              return (
                <div key={g.id} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      setOpenSectionGroups((p) => ({ ...p, [g.id]: !p[g.id] }));
                    }}
                    className="w-full flex items-center justify-between text-xs font-black opacity-70 hover:opacity-100"
                    aria-expanded={openSectionGroups[g.id]}
                  >
                    <span>{t(g.labelKey)}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${openSectionGroups[g.id] ? '' : '-rotate-90'}`}
                    />
                  </button>
                  {openSectionGroups[g.id] &&
                    defs.map((s) => (
                      <div
                        key={s.key}
                        data-section-key={s.orderable ? s.key : undefined}
                        className={`w-full flex items-center gap-1.5 rounded-xl border-2 border-black/20 px-2 py-2 ${
                          dragTarget === s.key ? 'ring-2 ring-[#D9722B]' : ''
                        } ${dragSection === s.key ? 'opacity-50' : ''}`}
                      >
                        {s.orderable ? (
                          <button
                            type="button"
                            aria-label={t('studio.231')}
                            title={t('studio.231')}
                            onPointerDown={(e) => onSectionDragStart(e, s.key as OrderableSectionKey)}
                            onPointerMove={onSectionDragMove}
                            onPointerUp={onSectionDragEnd}
                            onPointerCancel={onSectionDragEnd}
                            style={{ touchAction: 'none' }}
                            className="cursor-grab active:cursor-grabbing shrink-0 p-0.5 rounded-md hover:bg-black/5"
                          >
                            <GripVertical className="w-4 h-4 opacity-50" />
                          </button>
                        ) : (
                          <span className="w-5 shrink-0" aria-hidden="true" />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            // A drag ends with a click on this row — the
                            // flag swallows it so a drop never toggles.
                            if (suppressNextToggle.current) {
                              suppressNextToggle.current = false;
                              return;
                            }
                            handleToggleSection(s.key);
                          }}
                          className="flex-1 min-w-0 flex items-center gap-2 text-right"
                        >
                          <span
                            className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${
                              isSectionOn(storeConfig, s.key)
                                ? 'bg-[#D9722B] border-[#D9722B] text-white'
                                : 'border-black/40'
                            }`}
                          >
                            {isSectionOn(storeConfig, s.key) && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-xs font-black">{s.label}</span>
                            <span className="block text-[11px] font-bold opacity-60">{s.hint}</span>
                          </span>
                          <span className="text-[11px] font-black opacity-70 shrink-0">
                            {isSectionOn(storeConfig, s.key) ? t('studio.105') : t('studio.106')}
                          </span>
                        </button>
                      </div>
                    ))}
                </div>
              );
            })}
          </Panel>

          <Panel
            title={t('layoutChooser.title')}
            icon={<Layers className="w-4 h-4" />}
            open={openSection === 'layout'}
            dark={dark}
            onToggle={() => setOpenSection(openSection === 'layout' ? '' : 'layout')}
          >
            <p className="text-xs font-bold opacity-70">{t('layoutChooser.hint')}</p>
            {customLayout && activePreset && (
              <p className="text-xs font-black px-3 py-2 rounded-xl bg-[#D9722B]/10 border-2 border-[#D9722B]/40">
                {t('layoutChooser.customBasedOn', { name: presetNameFor(activePreset) })}
              </p>
            )}
            {LAYOUT_FAMILIES.map((fam) => (
              <div key={fam.id}>
                <p className="text-xs font-black opacity-70 mb-1.5">{t(fam.labelKey)}</p>
                {/* Layout cards in a wrapping 2-column grid (Item C) —
                every preset of the family is visible in width, no
                sideways scrolling hides any of them. Each card shows a
                wireframe diagram of its structure, name only. */}
                <div className="grid grid-cols-2 gap-2" role="group" aria-label={t(fam.labelKey)}>
                  {LAYOUT_PRESETS.filter((p) => p.family === fam.id).map((p) => {
                    const active = p.id === activePresetId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => selectLayoutPreset(p.id)}
                        className={`w-full rounded-xl border-2 px-2 py-2 text-right transition-all ${
                          active
                            ? 'border-[#D9722B] bg-[#D9722B]/10 ring-2 ring-[#D9722B]'
                            : 'border-black/40 hover:border-black'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-xs font-black">
                          {active && <Check className="w-3.5 h-3.5 shrink-0 text-[#D9722B]" />}
                          <span className="truncate">{presetNameFor(p)}</span>
                        </span>
                        <LayoutWireframe axes={p.axes} accent={storeConfig.accentColor} className="mt-1.5 h-24" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="pt-1 border-t-2 border-dashed border-black/15">
              <p className="text-xs font-black mb-2">{t('layoutChooser.customize')}</p>
              <div className="space-y-2">
                {LAYOUT_AXIS_OPTIONS.map((def) => (
                  <Field key={def.key} label={t(def.labelKey)}>
                    {/* Per-section options as a wrapping 3-column grid
                    (Item C) — every value visible in width, no sideways
                    scrolling hides any of them. Each card has a mini
                    wireframe showing the layout with that value applied. */}
                    <div className="grid grid-cols-3 gap-2" role="group" aria-label={t(def.labelKey)}>
                      {def.values.map((v) => {
                        const active = previewAxes[def.key] === v;
                        return (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setLayoutAxis(def.key, v as LayoutAxes[typeof def.key])}
                            className={`w-full rounded-xl border-2 px-1.5 py-1.5 text-center transition-all ${
                              active
                                ? 'border-[#D9722B] bg-[#D9722B]/10 ring-2 ring-[#D9722B]'
                                : 'border-black/40 hover:border-black'
                            }`}
                          >
                            <AxisWireframe axis={def.key} value={v} baseAxes={previewAxes} accent={storeConfig.accentColor} />
                            <span className="block text-[10px] font-black truncate mt-1">{t(`layoutAxisValue.${v}`)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                ))}
              </div>
              {customLayout && (
                <button
                  type="button"
                  onClick={resetLayoutOverrides}
                  className="mt-2 w-full px-3 py-2 rounded-xl border-2 border-black/40 text-xs font-black hover:border-black"
                >
                  <Undo2 className="w-3.5 h-3.5 inline" /> {t('layoutChooser.reset')}
                </button>
              )}
            </div>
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
              <div className="grid grid-cols-2 gap-2">
                <Field label={t('portal.139')}>
                  <input
                    value={formSizes}
                    onChange={(e) => setFormSizes(e.target.value)}
                    className={textInputCls}
                    placeholder={t('portal.056')}
                  />
                </Field>
                <Field label={t('portal.140')}>
                  <input
                    value={formColors}
                    onChange={(e) => setFormColors(e.target.value)}
                    className={textInputCls}
                    dir="ltr"
                    placeholder={t('portal.057')}
                  />
                </Field>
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

          {/* Size guide (B11) — clothing templates only. The owner edits
          every cell; the table is pre-filled (template guide, else the
          shared default) and saved into storeConfig.sizeGuide so it
          travels Studio -> order -> approval -> live store. Reset clears
          the override and falls back to the template/default guide. */}
          {isClothingNiche(storeConfig.niche) && (
            <Panel
              title="دليل المقاسات"
              icon={<Ruler className="w-4 h-4" />}
              open={openSection === 'sizeGuide'}
              dark={dark}
              onToggle={() => setOpenSection(openSection === 'sizeGuide' ? '' : 'sizeGuide')}
            >
              <p className="text-[11px] font-bold opacity-60 leading-relaxed">
                جدول المقاسات اللي بيشوفه العميل في صفحة المنتج — عدّل أي خلية، وهيتحفظ مع المتجر.
              </p>
              <SizeGuideEditor
                guide={storeConfig.sizeGuide ?? effectiveSizeGuide(undefined, meta.eo?.sizeGuide, storeConfig.niche) ?? DEFAULT_SIZE_GUIDE}
                onChange={(next) => setStoreConfig((prev) => ({ ...prev, sizeGuide: next }))}
              />
              <button
                type="button"
                onClick={() => setStoreConfig((prev) => ({ ...prev, sizeGuide: undefined }))}
                className="mt-2 w-full px-3 py-2 rounded-xl border-2 border-black/40 text-xs font-black hover:border-black"
              >
                إعادة للافتراضي
              </button>
            </Panel>
          )}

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
          <div className="relative rounded-2xl border-2 border-black bg-[#D9722B] text-white p-4 shadow-[3px_3px_0_#000]">
            <span aria-hidden="true" className="sketch-tape absolute -top-2.5 right-6 rotate-[-4deg]" />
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

        {/* Context rail (Item 3, xl+ only, mobile/tablet modes): fills the
        dead left space with what the merchant needs at a glance —
        current template, active layout, store summary, quick actions.
        Hidden below xl so lg stays a clean two-column Studio, and
        hidden in desktop mode where the preview already takes the
        full width. */}
        {viewportMode !== 'desktop' && (
          <aside className="hidden xl:block order-3 w-full lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto space-y-3">
            <div className="relative">
              <span aria-hidden="true" className="sketch-tape absolute -top-2 right-6 z-10" />
              <div className={`rounded-2xl border-2 overflow-hidden shadow-[3px_3px_0_#000] ${dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'}`}>
                {meta.previewImage && (
                  <img src={meta.previewImage} alt={pickerTemplateName(meta.nameEn)} className="w-full h-28 object-cover border-b-2 border-black/10" />
                )}
                <div className="p-3 space-y-1">
                  <p className={`text-[11px] font-black ${railHeadCls}`}>القالب الحالي</p>
                  <p className={`font-black text-sm ${railHeadCls}`}>{pickerTemplateName(meta.nameEn)}</p>
                  <p className={`text-[11px] font-bold ${railDescCls}`}>
                    {meta.category} • {storeConfig.products.length} منتج
                  </p>
                  <p className={`text-[11px] font-bold leading-relaxed ${railDescCls}`}>
                    بدّل القالب من الشريط العلوي — الألوان والخط والهيكل اللي اخترتها بتفضل.
                  </p>
                </div>
              </div>
            </div>

            {activePreset && (
              <div className={`rounded-2xl border-2 p-3 shadow-[3px_3px_0_#000] space-y-2 ${dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'}`}>
                <p className={`text-[11px] font-black ${railHeadCls}`}>الهيكل النشط</p>
                <p className={`font-black text-sm ${railHeadCls}`}>{presetNameFor(activePreset)}</p>
                {customLayout && (
                  <p className="text-[11px] font-black px-2 py-1 rounded-lg bg-[#D9722B]/10 border border-[#D9722B]/40 text-[#D9722B]">
                    {t('layoutChooser.customBasedOn', { name: presetNameFor(activePreset) })}
                  </p>
                )}
                <div className="space-y-1.5 pt-1">
                  {LAYOUT_AXIS_OPTIONS.map((def) => (
                    <div key={def.key} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`font-bold ${railDescCls}`}>{t(def.labelKey)}</span>
                      <span className="font-black px-2 py-0.5 rounded-full bg-[#D9722B]/10 border border-[#D9722B]/40 text-[#D9722B]">
                        {t(`layoutAxisValue.${previewAxes[def.key]}`)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={`rounded-2xl border-2 p-3 shadow-[3px_3px_0_#000] space-y-1.5 ${dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'}`}>
              <p className={`text-[11px] font-black ${railHeadCls}`}>ملخص المتجر</p>
              {[
                ['المنتجات', String(storeConfig.products.length)],
                ['التصنيفات', String(storeConfig.categories.length)],
                ['الأقسام المفعّلة', `${activeSectionsCount} من 4`],
                ['في السلة', previewCartCount > 0 ? `${previewCartCount} • ${fmt(previewCartTotal)}` : 'فارغة'],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-bold ${railDescCls}`}>{label}</span>
                  <span className={`font-black ${railHeadCls}`}>{value}</span>
                </div>
              ))}
            </div>

            <div className={`rounded-2xl border-2 p-3 shadow-[3px_3px_0_#000] space-y-2 ${dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'}`}>
              <p className={`text-[11px] font-black ${railHeadCls}`}>إجراءات سريعة</p>
              <button
                type="button"
                onClick={() => saveStudioDraft(true)}
                className="w-full px-3 py-2 rounded-xl border-2 border-black/60 text-xs font-black flex items-center justify-center gap-1.5 hover:border-[#D9722B] hover:text-[#D9722B]"
              >
                {saveFlash ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                {saveFlash ? t('studio.090') : t('studio.091')}
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setScreen('home');
                  setLivePreview(true);
                }}
                className="w-full px-3 py-2 rounded-xl border-2 border-black/60 text-xs font-black flex items-center justify-center gap-1.5 hover:border-[#D9722B] hover:text-[#D9722B]"
              >
                <Eye className="w-4 h-4" />{t('studio.150')}
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onBuyAndDeploy(storeConfig);
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#D9722B] text-white text-xs font-black flex items-center justify-center gap-1.5 hover:bg-[#C25E1D]"
              >
                <Rocket className="w-4 h-4" />{t('studio.151')}
              </button>
            </div>

            {/* Tip box — same solid treatment as the other rail cards
            (Item B): solid 2px border + hard shadow + full-opacity text,
            so it no longer reads as a faint ghost card. */}
            <div className={`rounded-2xl border-2 p-3 shadow-[3px_3px_0_#000] ${dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'}`}>
              <p className={`text-[11px] font-bold leading-relaxed ${railDescCls}`}>
                تلميح: جرّب قسم «الهيكل» — بدّل شكل المتجر كاملًا بضغطة واحدة، أو خصّص كل جزء لوحده من «تخصيص الهيكل».
              </p>
            </div>
          </aside>
        )}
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
              <StorefrontPreview {...previewProps} idPrefix="live" widePreview />
            </div>
          </div>
          {/* Same layout chrome as the device frame, aligned to the
          centred max-w-3xl store column. The modal root is `fixed`, so
          it is already the positioning context — no `relative` added.
          Gated on the NORMALIZED cart axis (previewCartBase) + the raw
          'drawer' value, like the frame overlay above. */}
          {previewCartBase === 'bottom-nav' ? (
            <div className="absolute bottom-0 inset-x-0 z-10">
              <div className="mx-auto max-w-3xl">
                <PreviewChrome {...previewChromeProps} />
              </div>
            </div>
          ) : previewCartBase === 'floating' ? (
            <div className="absolute bottom-6 inset-x-0 z-10 pointer-events-none">
              <div className="mx-auto max-w-3xl flex justify-end px-6">
                <div className="pointer-events-auto">
                  <PreviewChrome {...previewChromeProps} />
                </div>
              </div>
            </div>
          ) : previewAxes.cart === 'drawer' ? (
            <div className="absolute top-1/2 inset-x-0 z-10 -translate-y-1/2 pointer-events-none">
              <div className="mx-auto max-w-3xl flex justify-end">
                <div className="pointer-events-auto">
                  <PreviewChrome {...previewChromeProps} />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
