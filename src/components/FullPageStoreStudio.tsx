import { SITE_HOST, extractStoreSlug, getStoreUrl, studioPath } from '../config/siteUrl';
import { useOverlayHistory } from '../hooks/useOverlayHistory';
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
import '../platform.css';
import '../storefront.css';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatNum, formatTimeArLatin } from '../utils/format-numbers';
import { safeImageUrl } from '../utils/safe-url';
import { usePlatformTheme } from '../lib/platformTheme';
import { startVisibilityPoll } from '../lib/visibilityPoll';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  EyeOff,
  Heart,
  Eye,
  Feather,
  Image as ImageIcon,
  Layers,
  Menu,
  MessageCircle,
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
  Search,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Wand2,
  SlidersHorizontal,
  Zap,
  Play,
  LayoutGrid,
  Frame,
  Wind,
  Scissors,
  Type,
  Waves,
  ShoppingCart,
  Repeat,
  Hash,
  PartyPopper,
  Droplets,
  Star,
  Store,
  Sun,
  Tablet,
  Trash2,
  Flame,
  GripVertical,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CartAxis, CartItem, CustomProduct, CustomStoreConfig, LayoutAxes, OrderableSectionKey, StoreSectionKey, TemplateId } from '../types';
import { DEFAULT_SIZE_GUIDE, effectiveSectionOrder, effectiveSizeGuide, isClothingNiche, isSectionOn, normalizeStoreSections } from '../types';
import { SizeGuideEditor } from './SizeGuide';
export { SizeGuideEditor, SizeGuideTable } from './SizeGuide';
import {
  LAYOUT_PRESETS,
  PARADIGM_PRESETS,
  paradigmClassFor,
  designWorldClassFor,
  designWorldVarsFor,
  resolveDesignWorld,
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
import { SketchSignatureFooter } from './footer/SketchSignatureFooter';
import { StoreProductPage } from './StoreProductPage';
import { ProProductEditor } from './ProProductEditor';
import {
  applyOverrideToMeta,
  getTemplateOverride,
  isTemplateVisible,
  useTemplateOverrides,
  visibleTemplateCount,
} from '../lib/templateOverrides';
import { CrossfadeStoreImage, ProductCardBadge, VariantSwatchRow } from './storefront/ProductVariantBits';
import { applyColorMode, deriveSafePalette, resolveColorMode, safePaletteVars, type ColorMode } from '../utils/theme-contrast';
import { ensureGoogleFontsLoaded, storeThemeVars } from '../utils/dynamic-fonts';
import { galleryForVariant, isHiddenProduct, isSoldOut } from './storefront/productVariants';
import { AxisWireframe, LayoutWireframe } from './LayoutWireframe';
import { ButtonStylePicker } from './ButtonStylePicker';
import { buttonStyleClass, resolveButtonStyle } from '../config/button-styles';
import { isSpecialTemplate, isFontHighlightOpenSpecialTemplate } from '../../config/template-tiers';
import {
  BACKGROUND_INTENSITIES,
  BACKGROUND_STYLES,
  resolveStoreBackground,
} from '../config/store-background';
import './storefront/buttonStyles.css';
import {
  bottomBarLabelKey,
  bottomBarStyleForCart,
  isBottomBarCart,
  StorefrontBottomBar,
  type BottomBarTab,
} from './storefront/BottomBarSystem';
import { headerPresetForAxis, StorefrontHeader } from './storefront/StorefrontHeader';
import { BrandLogoMark, StoreBrandProvider } from './storefront/BrandLogoMark';
import { AccessibleModal } from './common/AccessibleModal';
import { FloatingStoreCart } from './storefront/FloatingStoreCart';
import {
  applyBundlePricing,
  getTemplateFeatures,
  prepaidPrice,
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
import { StudioLivePreviewShell, previewDeviceForViewport } from './PreviewTopBar'; // Worker C Module 3 wiring + M1 unified previewDevice
import { useDockOverlaySignal } from '../lib/dockOverlay';
import { useReferralStatus } from '../lib/referral';
import { ReferralLockNotice } from './referral/ReferralLockNotice';
import { getStoredGoogleProfile } from '../services/googleAuthService';
import { StorefrontFirstFold } from './storefront/StorefrontFirstFold';
import { HERO_ARCHETYPES, displayFontForCatalogTemplate, heroArchetypeForTemplate, heroPolarityForTemplate, normalizeHeroArchetype, type HeroArchetypeId } from '../lib/heroArchetypes';
import { RichTextHighlightEditor } from './studio/RichTextHighlightEditor';
import { CopyTextsPanel } from './studio/CopyTextsPanel';
import { HERO_CTA_OVERRIDE_KEY, HERO_HEADLINE_OVERRIDE_KEY } from '../../config/copy-overrides';
import { CopyOverrideBoundary } from './storefront/CopyOverrideBoundary';
import { ImageOverrideBoundary } from './storefront/ImageOverrideBoundary';
import { InlinePreviewEditor, INLINE_HELP_EVENT } from './studio/InlinePreviewEditor';
import { SmartTooltip } from './common/SmartTooltip';
import { ToastContainer } from './common/ToastContainer';
import { StorefrontCarousel } from './storefront/StorefrontCarousel';
import { localizeCurrencyText, resolveStoreLanguage, storeCurrencyLabel, storeLangAttrs, StoreLanguagePill, StoreLanguageProvider, StoreLanguageToggle, useStoreLanguage, type StoreLanguage } from './storefront/storeLanguage';
import { ComparisonBlock } from './storefront/ComparisonBlock';
// Paradigm storefronts (Batch 14): each template owns its whole
// viewport. BUN-01: lazy registry — Studio downloads only the
// selected template's paradigm chunk.
import { ParadigmStorefront, paradigmFlagFor } from './storefront/paradigmRegistry';
import { ShippingSettingsProvider } from './storefront/shippingSettingsContext';
import { shippingFeeFor } from '../lib/merchantOs';
import { resolvePaymentSettings } from '../lib/merchantPayments';
import { StoreContactProvider } from '../lib/storeContact';
import { safeFiniteNonNeg } from '../lib/safe';
import { safeJsonParse } from '../lib/safe';
import {
  deletePreclearSnapshot,
  loadStudioDraftAsync,
  readStudioDraftSync,
  readPreclearSnapshot,
  readStudioDraftMetaSync,
  writePreclearSnapshot,
  writeStudioDraft,
} from '../lib/studioDraftStore';

// Payment badges are InstaPay + Vodafone Cash logo chips
// (PaymentMethodChips — inline SVG, never hotlinked); the old VISA /
// Mastercard / Meeza text pills are gone. Product-page gallery crops
// live in StoreProductPage (4 crops of the SAME photo).

/** B3 / #12: single-word English picker name from a template's nameEn.
 *  Kept as an alias so existing call sites are untouched; the derivation
 *  lives in templateDisplayName (studioData.ts) and is shared by the
 *  showcase, tplName, the card mockups and the default storeName. */
/** Mini wireframe for one of the 12 industry architectures (الهيكل
 *  selector): simple divs sketching the structure's signature layout. */
const HeroArchetypeWireframe = ({ id, accent }: { id: HeroArchetypeId; accent?: string }) => {
  const bar = 'rounded-full bg-white/90';
  const acc = accent ?? '#D9722B';
  const cell = 'rounded-[4px] border border-white/35 bg-white/10';
  const gold = '#C6A15B';
  return (
    <span aria-hidden="true" className="relative block h-16 overflow-hidden rounded-lg border border-black/25 bg-gradient-to-br from-zinc-700 via-zinc-900 to-black">
      <span className="absolute inset-0 opacity-40" style={{ background: `radial-gradient(circle at 70% 20%, ${acc} 0%, transparent 55%)` }} />
      {id === 'fullbleed-cinema-center' && (
        <span className="absolute inset-0 flex flex-col items-center justify-end gap-1.5 bg-[#080808]/70 pb-2">
          <span className={`${bar} h-1.5 w-14`} /><span className={`${bar} h-1 w-9 opacity-60`} />
          <span className="flex gap-1">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-2 w-6 rounded-full border border-white/60" style={i === 0 ? { backgroundColor: acc, borderColor: acc } : undefined} />
            ))}
          </span>
        </span>
      )}
      {id === 'monolith-minimal-pedestal' && (
        <span className="absolute inset-1 flex flex-col items-center justify-center gap-1 bg-[#09090B]" style={{ border: `1px solid ${gold}99` }}>
          <span className="h-6 w-5 rounded-t-full border" style={{ borderColor: gold, backgroundColor: `${acc}55` }} />
          <span className="h-px w-8" style={{ backgroundColor: gold }} />
          <span className="h-2 w-10 border" style={{ borderColor: gold }} />
        </span>
      )}
      {id === 'runway-3-panel-lookbook' && (
        <span className="absolute inset-1.5 flex flex-col items-center gap-1 bg-[#FAF7F2] p-1.5">
          <span className="h-1.5 w-14 rounded-full bg-zinc-800" />
          <span className="grid w-full flex-1 grid-cols-3 gap-1">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`rounded-[3px] opacity-80 ${i === 1 ? 'translate-y-1' : ''}`} style={{ backgroundColor: i === 1 ? acc : '#C9BBA6' }} />
            ))}
          </span>
        </span>
      )}
      {id === 'street-poster-brutalist' && (
        <span className="absolute inset-0 flex flex-col bg-[#111215]">
          <span className="h-2 border-b border-white/70 bg-white" />
          <span className="relative flex-1" style={{ backgroundColor: `${acc}66` }}>
            <span className="absolute end-1.5 top-1 h-8 w-1.5 border border-white/80" />
            <span className="absolute bottom-1.5 start-2 flex flex-col gap-1">
              <span className="h-2 w-14 rounded-[2px] bg-white" />
              <span className="h-2 w-10 rounded-[2px] bg-white" />
            </span>
          </span>
          <span className="h-2 border-t-2 border-[#111215] bg-white" />
        </span>
      )}
      {id === 'dark-bento-tech-grid' && (
        <span className="absolute inset-1.5 grid grid-cols-12 gap-1 bg-[#0B1016] p-0.5">
          <span className={`${cell} col-span-6 flex flex-col justify-center gap-1 px-1.5`}>
            <span className={`${bar} h-1.5 w-10`} /><span className={`${bar} h-1 w-7 opacity-60`} />
            <span className="mt-0.5 h-2 w-8 rounded-full" style={{ backgroundColor: acc }} />
          </span>
          <span className="col-span-4 rounded-[4px] opacity-70" style={{ backgroundColor: acc }} />
          <span className="col-span-2 flex flex-col gap-1">
            <span className={`${cell} flex-1`} />
            <span className={`${cell} h-3.5`} />
          </span>
        </span>
      )}
      {id === 'swiss-editorial-magazine' && (
        <span className="absolute inset-1.5 flex flex-col gap-1 bg-[#F7F3EB] p-1.5">
          <span className="border-y-2 border-zinc-800 py-px text-center">
            <span className="mx-auto block h-1 w-12 rounded-full bg-zinc-800" />
          </span>
          <span className="mx-auto h-1.5 w-16 rounded-full bg-zinc-800" />
          <span className="grid w-full flex-1 grid-cols-3 gap-1 border-t border-zinc-400 pt-1">
            {[0, 1, 2].map((i) => (
              <span key={i} className="relative rounded-[2px] border border-zinc-400" style={{ backgroundColor: i === 0 ? acc : '#E4DCC8' }}>
                {i === 0 && <span className="absolute start-0.5 top-0.5 h-1.5 w-4 rounded-full bg-white" />}
              </span>
            ))}
          </span>
        </span>
      )}
            {id === 'dual-category-visual-split' && (
        <span className="absolute inset-1.5 flex flex-col items-center gap-1 bg-[#FBF3E4] p-1.5">
          <span className="h-1.5 w-14 rounded-full bg-[#33261A]" />
          <span className="flex w-full flex-1 gap-1">
            {[0, 1].map((i) => (
              <span key={i} className="relative flex-1 overflow-hidden rounded-[8px]" style={{ backgroundColor: i === 0 ? acc : '#E8CFA3' }}>
                <span className="absolute inset-x-2 bottom-1 h-1.5 rounded-full bg-white/90" />
              </span>
            ))}
          </span>
        </span>
      )}
            {id === 'interactive-look-checklist' && (
        <span className="absolute inset-0 flex bg-[#F6F2EC]">
          <span className="relative w-3/5" style={{ backgroundColor: `${acc}77` }}>
            {['22%', '48%', '74%'].map((top, i) => (
              <span key={i} className="absolute flex h-2.5 w-2.5 items-center justify-center rounded-full border border-white" style={{ top, insetInlineStart: i === 1 ? '58%' : '40%', backgroundColor: acc }} />
            ))}
          </span>
          <span className="flex flex-1 flex-col justify-center gap-1 px-1.5">
            {[0, 1, 2].map((i) => (
              <span key={i} className="flex items-center gap-1 border-b border-zinc-300 pb-0.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: acc }} />
                <span className="h-1 flex-1 rounded-full bg-zinc-700" />
              </span>
            ))}
            <span className="mt-0.5 h-2.5 w-full bg-zinc-900" />
          </span>
        </span>
      )}
      {id === 'focal-centered-layered' && (
        <span className="absolute inset-0 flex items-center gap-2 bg-[#EEF2E6] px-2">
          <span className="flex w-1/2 flex-col gap-1">
            <span className="h-1.5 w-10 rounded-full bg-[#1E3325]" />
            <span className="h-1 w-7 rounded-full bg-[#1E3325]/50" />
            <span className="mt-0.5 h-2.5 w-9 rounded-full bg-[#1E3325]" />
            <span className="flex gap-0.5">
              {[0, 1].map((i) => (
                <span key={i} className="h-1.5 w-5 rounded-full border border-[#1E3325]/50" />
              ))}
            </span>
          </span>
          <span className="h-12 w-9 rounded-t-full rounded-b-[4px] opacity-85" style={{ backgroundColor: acc }} />
        </span>
      )}
      {id === 'bold-colorblock-editorial' && (
        <span className="absolute inset-0 flex bg-[#0E0D0B]">
          <span className="flex w-1/2 flex-col justify-center gap-1 px-2">
            <span className="h-1 w-6 rounded-full" style={{ backgroundColor: gold }} />
            <span className={`${bar} h-1.5 w-10`} /><span className={`${bar} h-1 w-7 opacity-60`} />
            <span className="mt-0.5 h-2.5 w-9 border" style={{ borderColor: gold }} />
          </span>
          <span className="w-1/2 opacity-70" style={{ backgroundColor: acc }} />
        </span>
      )}
    </span>
  );
};

export const pickerTemplateName = (nameEn: string): string => templateDisplayName(nameEn);

// Benefit-strip icons, paired with eo.benefits labels by index.
const EO_BENEFIT_ICONS = [Eye, Feather, Sun, Sparkles] as const;

import {
  COLOR_SCHEMES,
  getColorScheme,
  readSchemeIdFromDraft,
  resolveColorSchemeId,
} from './studioColorSchemes';
import { HEADER_STYLES, isHeaderStyle, normalizeAxes, sectionVariantClasses } from './sectionVariants';
import { STORE_CATEGORIES, storeNicheForTemplate } from './storeCategories';
import { contrastTextOn, templateCardTheme } from './templateCardComposition';
import {
  awaitBrandPreviewUrls,
  getBrandPreviewSnapshot,
  isBrandPreviewActive,
  missingBrandPreviewImageCount,
  subscribeBrandPreview,
} from '../context/GlobalBrandPreviewContext';
import { applyBrandPreviewToConfig } from '../utils/mergeBrandPreview';
import {
  collectBlobUrlPaths,
  rehydrateBrandPreviewBlobPaths,
  stripBlobUrlsDeep,
} from '../lib/brandPreviewRegistry';
import './catalogCardData'; // Phase 1.6: register catalog card-data provider
import {
  Realistic3DIPhoneFrame,
} from './hardware/Realistic3DIPhoneFrame';
import { playCashSound, playCheckmark, playClick, playPaperFlip, playButtonPop, setSoundEnabled } from '../utils/soundEffects';
import { flyToCart } from '../utils/flyToCart';
import {
  OUTPUT_LIMITS,
  UPLOAD_LIMITS,
  blobToDataUrl,
  classifyHeroQuality,
  isImageFile,
  processImageForSlot,
  type UploadSlot,
} from '../utils/high-res-uploader';
import { useRevealOnScroll } from '../utils/reveal';
import {
  MotionEffectsOverlays,
  MotionEffectsRoot,
  motionRootAttrs,
  useMotionEffects,
} from './storefront/MotionEffectsEngine';
import {
  MOTION_EFFECTS,
  MOTION_PRESETS,
  motionPresetFor,
  resolveMotionEffects,
  type MotionEffectId,
} from '../config/motion-effects';
import { AnimatePresence } from 'motion/react';
import { EffectDemoPlayer } from './EffectDemoPlayer';
import { isSupabaseConfigured } from '../lib/supabase';
import { loadTenantStore, saveTenantStore } from '../lib/storePersistence';
import { queueSaveStudioDraft, STUDIO_DRAFT_CONFLICT_EVENT } from '../lib/userSync';
import { useLanguage, type TFunction } from '../i18n';
import { colorSchemeName, colorSchemeHint, tplTagline } from '../i18n/templateText';
import { SketchSelect } from './ui/SketchSelect';
import { DragDropImageZone } from './ui/DragDropImageZone';
import { SketchBadge } from './ui/SketchBadge';
import { validateEgyptianPhone } from './checkout/egyptian-phone';
import {
  deriveActiveCategories,
  filterByActiveCategory,
} from '../lib/activeCategories';
import { variantPolicyFor, sanitizeCartSize } from '../utils/variantPolicy';

// Compatibility re-exports: other components import these names from this
// file (TemplatesShowcasePage, HeroSection, OwnerAdminPage,
// ClientMerchantPortal, App). They now live in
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
import { DEFAULT_PRODUCTS_MAP } from './studioData';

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
  { name: 'وردي / Pink', hex: '#DB2777' },
  { name: 'فيروزي / Teal', hex: '#0F766E' },
  { name: 'نيلي / Indigo', hex: '#4F46E5' },
  { name: 'بني / Brown', hex: '#92400E' },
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

const fmtWith = (t: TFunction) => (n: number) => t('common.currency', { amount: formatNum(n) });

// Layout chooser data (Studio controls panel): the 6 preset families in
// display order, and the 6 axes with every value a dropdown may offer.
// Preset names/descs come from LAYOUT_PRESETS itself, never locale keys.
const LAYOUT_FAMILIES: { id: StoreLayout; labelKey: string }[] = [
  // Module 6 paradigms first — the creative structures lead the picker.
  { id: 'paradigm', labelKey: 'layoutChooser.family.paradigm' },
  { id: 'classic', labelKey: 'layoutChooser.family.classic' },
  { id: 'editorial', labelKey: 'layoutChooser.family.editorial' },
  { id: 'gallery', labelKey: 'layoutChooser.family.gallery' },
  { id: 'market', labelKey: 'layoutChooser.family.market' },
  { id: 'menu', labelKey: 'layoutChooser.family.menu' },
  { id: 'lookbook', labelKey: 'layoutChooser.family.lookbook' },
];

const LAYOUT_AXIS_OPTIONS: { key: keyof LayoutAxes; labelKey: string; values: string[] }[] = [
  // Module 4: الهيدر offers the 10 header styles (legacy values in old
  // configs still render; they are no longer offered as new choices).
  { key: 'header', labelKey: 'layoutAxis.header', values: [...HEADER_STYLES] },
  { key: 'hero', labelKey: 'layoutAxis.hero', values: ['slider', 'banner', 'full-bleed', 'split', 'dark', 'none', 'minimal-text', 'countdown', 'split-reverse', 'gradient'] },
  { key: 'categories', labelKey: 'layoutAxis.categories', values: ['pills', 'text-links', 'tiles', 'tabs', 'select', 'list', 'circles', 'chips-outline', 'scroll-cards', 'vertical'] },
  { key: 'products', labelKey: 'layoutAxis.products', values: ['grid-2', 'grid-3', 'large-cards', 'rows', 'menu-list', 'gallery', 'grid-4', 'carousel', 'compact-rows', 'masonry'] },
  { key: 'cart', labelKey: 'layoutAxis.cart', values: ['sticky-bar', 'floating', 'bottom-nav', 'header-only', 'floating-pill', 'mini-bar', 'checkout-bar', 'top-bar', 'drawer', 'center-fab'] },
  { key: 'footer', labelKey: 'layoutAxis.footer', values: ['trust', 'minimal', 'wordmark', 'links-columns', 'social', 'payment', 'big-cta', 'contact', 'dark'] },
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
  sectionId?: string;
  children: React.ReactNode;
}> = ({ title, icon, open, dark, onToggle, sectionId, children }) => (
  <section
    data-studio-section={sectionId}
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
      <span className="text-[#C2410C]">{icon}</span>
      <span className="flex-1 text-start">{title}</span>
      {open ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
    </button>
    {open && (
      <div className="px-4 pb-4 pt-1 border-t-2 border-dashed border-black/15 space-y-3">{children}</div>
    )}
  </section>
);

/** Hero quality badge colours per classifyHeroQuality level. */
const HERO_QUALITY_BADGE_CLS: Record<'excellent' | 'good' | 'split', string> = {
  excellent: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  good: 'bg-amber-100 text-amber-800 border-amber-300',
  split: 'bg-sky-100 text-sky-800 border-sky-300',
};

/** Hero quality badge i18n key per classifyHeroQuality level. */
const HERO_QUALITY_LABEL_KEY: Record<'excellent' | 'good' | 'split', string> = {
  excellent: 'studio.235',
  good: 'studio.236',
  split: 'studio.237',
};

/**
 * Image slot: upload with preview, or clear. Used for logo / hero / banner /
 * product image. The picked file runs through processImageForSlot (per-slot
 * downscale + WebP re-encode, logo PNG/SVG kept lossless) and the processed
 * result is stored as a data URL, exactly where the raw file used to land.
 * Input limits: hero/banner + product 8MB, logo 2MB (UPLOAD_LIMITS).
 */
const ImageUpload: React.FC<{
  label: string;
  slot: UploadSlot;
  /** Show the hero-quality badge under the uploader (hero only). */
  showQualityBadge?: boolean;
  value?: string;
  onChange: (dataUrl: string) => void;
  onClear: () => void;
  onError: (msg: string) => void;
}> = ({ label, slot, showQualityBadge, value, onChange, onClear, onError }) => {
  const { t, lang } = useLanguage();
  const [busy, setBusy] = useState(false);
  // Generation guard: clearing (or picking again) while a previous
  // file is still processing must not let the stale async result
  // resurrect the cleared image when it lands.
  const uploadGenRef = useRef(0);
  // Natural dimensions of the current hero image, for the quality badge.
  // Set from the processed file on pick; derived from the stored value
  // (restored config / template default) by the effect below.
  const [heroDims, setHeroDims] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!showQualityBadge || !value) {
      setHeroDims(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled && img.naturalWidth > 0) {
        setHeroDims({ width: img.naturalWidth, height: img.naturalHeight });
      }
    };
    img.onerror = () => {
      if (!cancelled) setHeroDims(null);
    };
    img.src = value;
    return () => {
      cancelled = true;
    };
  }, [showQualityBadge, value]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const gen = ++uploadGenRef.current;
    if (!isImageFile(file)) {
      onError(t('studio.023'));
      return;
    }
    const limit = UPLOAD_LIMITS[slot];
    if (file.size > limit) {
      onError(t('studio.232', { mb: Math.round(limit / (1024 * 1024)) }));
      return;
    }
    setBusy(true);
    try {
      const processed = await processImageForSlot(file, slot);
      // VER-01: stored image must fit the slot output cap (SVG logo
      // passthrough is the one path compression cannot shrink) —
      // reject in Arabic here instead of a 413 at order submit.
      if (processed.blob.size > OUTPUT_LIMITS[slot]) {
        if (gen === uploadGenRef.current) {
          onError(
            lang === 'en' ? `The compressed image is still over the limit (${Math.round(OUTPUT_LIMITS[slot] / 1024)}KB) — pick a smaller or simpler image and try again.` : `الصورة بعد الضغط لسه أكبر من الحد المسموح (${Math.round(OUTPUT_LIMITS[slot] / 1024)}KB) — اختار صورة أصغر أو أبسط وحاول تاني.`,
          );
        }
        return;
      }
      const dataUrl = await blobToDataUrl(processed.blob);
      if (gen !== uploadGenRef.current) return;
      onError('');
      if (showQualityBadge && processed.width > 0) {
        setHeroDims({ width: processed.width, height: processed.height });
      }
      onChange(dataUrl);
    } catch {
      if (gen === uploadGenRef.current) onError(t('studio.233'));
    } finally {
      if (gen === uploadGenRef.current) setBusy(false);
    }
  };

  const heroQuality = showQualityBadge && value && heroDims
    ? classifyHeroQuality(heroDims.width, heroDims.height)
    : null;

  return (
    <div data-image-upload-slot={slot}>
      <DragDropImageZone
        label={label}
        previewUrl={value || undefined}
        aspectClass={slot === 'logo' ? 'h-32' : 'aspect-[16/7]'}
        previewFit={slot === 'logo' ? 'contain' : 'cover'}
        busy={busy}
        allowSvg={slot === 'logo'}
        maxBytes={UPLOAD_LIMITS[slot]}
        emptyLabel={t('studio.238', { label, mb: Math.round(UPLOAD_LIMITS[slot] / (1024 * 1024)) })}
        onFile={(file) => void handleFile(file)}
        onError={(msg) => { if (msg) onError(msg); }}
        onRemove={
          value
            ? () => {
                uploadGenRef.current += 1;
                setBusy(false);
                onClear();
              }
            : undefined
        }
        changeLabel={t('studio.122')}
        removeLabel={t('studio.118')}
      />
      {heroQuality && (
        <p
          className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-black leading-relaxed ${HERO_QUALITY_BADGE_CLS[heroQuality.level]}`}
        >
          {heroQuality.level === 'split' ? (
            <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          {HERO_QUALITY_LABEL_KEY[heroQuality.level]
            ? t(HERO_QUALITY_LABEL_KEY[heroQuality.level])
            : heroQuality.labelAr}
        </p>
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
  /** In-store search (Fix 4): lifted to the Studio parent so the
   *  bottom-bar بحث column (PreviewChromeNew, a sibling overlay) and
   *  the header search icons drive the same bar + filter. */
  searchOpen: boolean;
  searchQuery: string;
  onSearchOpenChange: (v: boolean) => void;
  onSearchQueryChange: (q: string) => void;
  /** Demo checkout confirmation clears the preview cart. */
  onClearCart: () => void;
  idPrefix: string;
  /** Desktop-width preview frame (B8): hero images use a wide desktop
   *  composition instead of the tall phone aspect. */
  widePreview?: boolean;
  /** Mobile header language pill (Module 3): writes config.storeLanguage. */
  onStoreLanguageChange?: (lang: StoreLanguage) => void;
  /** Variant signature (scheme+font+preset+overrides): the preview root is
   *  keyed by it so a variant switch remounts + crossfades (Task 7c). */
  variantTick?: string;
  onInlineCopy?: (next: Record<string, string>) => void;
  onInlineImage?: (next: Record<string, string>) => void;
}

const StorefrontPreviewInner: React.FC<StorefrontPreviewProps> = ({
  config,
  meta,
  fontFamily,
  cart,
  onAddToCart: onAddToCartProp,
  onUpdateQty,
  onRemoveFromCart,
  screen,
  onScreenChange,
  selectedCategory,
  onSelectCategory,
  expandedId,
  onExpand,
  searchOpen,
  searchQuery,
  onSearchOpenChange,
  onSearchQueryChange,
  onClearCart,
  idPrefix,
  variantTick,
  widePreview,
  onStoreLanguageChange,
}) => {
  const { t } = useLanguage();
  const { lang: previewLang, st } = useStoreLanguage();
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
  // Module 3: preview derives the same safe palette as the bought
  // live store (TenantLiveStore) so preview == delivered store.
  const previewPalette = deriveSafePalette({
    accent: previewAccent,
    bgPage: meta.bgPage,
    cardBg: meta.cardBg,
    textColor: meta.textColor,
  });
  const previewOnAcc = previewPalette.accentInk;
  // Hero image for the image-led heroes below (the collectionCard hero
  // and the 'none' fallback): the merchant's uploaded hero image wins,
  // then the template's cover, then the first product photo — so the top
  // of the preview never renders a blank block.
  const previewHeroImg = config.images?.hero || meta.previewImage || config.products.find((p) => !isHiddenProduct(p))?.imageUrl;
  // Module 4: dynamically load the picked Studio font (and any
  // TextHighlightRule fonts) so changing the font in the panel updates
  // the preview even for families index.html does not preload.
  // Idempotent — already-loaded families inject nothing.
  const highlightFonts = (config.textHighlights ?? [])
    .map((rule) => rule.fontFamily)
    .filter(Boolean)
    .join('|');
  const designWorldDisplayFont = designWorldVarsFor(config, meta.id)['--dw-display-font'];
  const catalogDisplayFont = displayFontForCatalogTemplate(meta.id);
  useEffect(() => {
    // Studio on demand (Task B), one batched CSS2 request: picked
    // font + design-world + catalog display fonts + highlight fonts
    // + Playfair (broadsheet masthead / Inferno serif) + every picker
    // family, since each picker button previews in its own font.
    ensureGoogleFontsLoaded(
      fontFamily,
      designWorldDisplayFont,
      catalogDisplayFont,
      "'Playfair Display', 'Amiri', serif",
      ...highlightFonts.split('|'),
      ...Object.values(FONT_FAMILIES),
    );
  }, [fontFamily, highlightFonts, designWorldDisplayFont, catalogDisplayFont]);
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
  // QA 2026-12-14 (worker C): products 'carousel' renders the real
  // StorefrontCarousel (arrows + drag) in the preview, not a bare
  // overflow div. Shell switch avoids duplicating the card map.
  const ProductsShell = axes.products === 'carousel' ? StorefrontCarousel : 'div';
  const variantCls = sectionVariantClasses(rawAxes);
  // Scroll-reveal inside the preview frame (Task 7b): .reveal descendants
  // fade/slide in as they enter view; re-observed when the screen,
  // category, catalog or layout variant changes. The variant signature
  // (variantTick) MUST be a dep: a layout/color/font change swaps in new
  // .reveal nodes, and without it they are never observed and stay at
  // opacity 0 until a full refresh (blank preview after any edit).
  const previewRootRef = useRef<HTMLDivElement>(null);
  useRevealOnScroll(previewRootRef, [screen, selectedCategory, config.products?.length, variantTick]);
  // Motion effects (Module 2): same engine + same resolved list the live
  // store runs, so toggling in the accordion previews 1:1. mountKey covers
  // paradigm<->standard template switches remounting the root.
  const previewMotionEffects = resolveMotionEffects(config);
  useMotionEffects(previewRootRef, previewMotionEffects, {
    suppressMarqueeStrip: showMarquee,
    mountKey: `${idPrefix}:${meta.id}`,
  });
  // Fix 4 add-to-cart feedback + demo-checkout confirmation: one
  // preview-local toast for every add path (cards, rows, product page,
  // paradigm storefronts all funnel through onAddToCart below).
  const [previewToast, setPreviewToast] = useState<string | null>(null);
  const previewToastTimer = useRef<number | null>(null);
  const showPreviewToast = useCallback((msg: string) => {
    setPreviewToast(msg);
    if (previewToastTimer.current) window.clearTimeout(previewToastTimer.current);
    previewToastTimer.current = window.setTimeout(() => setPreviewToast(null), 2200);
  }, []);
  const onAddToCart = useCallback(
    (prod: CustomProduct, size?: string, color?: string) => {
      onAddToCartProp(prod, size, color);
      showPreviewToast(st('تمت الإضافة'));
    },
    [onAddToCartProp, showPreviewToast],
  );
  // Prompt2 sized-CTA isolation: a card CTA on a multi-size product
  // must never silently add sizes[0] — it opens the product so the
  // size is chosen explicitly (cart lines stay isolated per size).
  // QuickSizeMatrix cards already expose the size choice on-card.
  const needsSizeChoice = (p: CustomProduct) =>
    (p.sizes?.length ?? 0) > 1 && !features?.quickSize;
  const cardCta = (p: CustomProduct, color?: string) => {
    if (needsSizeChoice(p)) { onExpand(p.id); return; }
    onAddToCart(p, undefined, color);
  };
  // Toasts render through the portalled ToastContainer: clamped to an
  // 8px gutter + safe-area, wrapping instead of running off-screen
  // (the old fixed nowrap pill clipped at the viewport edge), lifted
  // 96px so it clears the preview bottom bar, auto-flipping to the
  // top on short viewports.
  const previewToastEl = previewToast ? (
    <ToastContainer
      bottomOffset={96}
      toasts={[{ id: 'preview-toast', message: <span data-preview-toast>{previewToast}</span>, tone: 'success' }]}
    />
  ) : null;
  // Fix 4 cart payment choice (preview checkout): COD vs prepaid
  // InstaPay/Vodafone −5% with live total recalc; confirming is a
  // simulation only — toast + local cart clear, never an order write.
  const [previewPayMethod, setPreviewPayMethod] = useState<'cod' | 'instapay' | 'vodafone'>('cod');
  // Scroll container for the signature footer's back-to-top: the
  // Realistic3DIPhoneFrame owns its scrollable screen div and exposes
  // no ref, so resolve the nearest scrollable ancestor of the preview
  // root after every render — the frame's screen div (mobile phone),
  // the fixed-height overflow div (tablet/desktop), or the fullscreen
  // live preview's flex-1 overflow div (live; the max-w-3xl wrapper in
  // between is NOT scrollable, so parentElement alone would be wrong).
  const previewScrollRef = useRef<HTMLElement | null>(null);
  // Nearest scrollable ancestor of the preview root: the pinned
  // split-screen pane (natural card), the iPhone frame screen, the
  // scaled tablet/desktop frame column, or the live-preview shell.
  const resolvePreviewScroller = useCallback((): HTMLElement | null => {
    let el: HTMLElement | null = previewRootRef.current?.parentElement ?? null;
    while (el && el !== document.body) {
      const oy = window.getComputedStyle(el).overflowY;
      if (oy === 'auto' || oy === 'scroll') return el;
      el = el.parentElement;
    }
    return null;
  }, []);
  // Root's offset inside the scroller's content box, in layout px
  // (rect deltas are screen px — divide by the frame scale).
  const previewRootOffsetInScroller = useCallback((scroller: HTMLElement): number => {
    const root = previewRootRef.current;
    if (!root) return 0;
    const scale = root.offsetWidth > 0 ? root.getBoundingClientRect().width / root.offsetWidth : 1;
    return (
      (root.getBoundingClientRect().top - scroller.getBoundingClientRect().top) / (scale || 1) +
      scroller.scrollTop
    );
  }, []);
  useEffect(() => {
    previewScrollRef.current =
      resolvePreviewScroller() ?? previewRootRef.current?.parentElement ?? null;
  });
  // Fix 4 bottom tabs / page nav: smooth-scroll INSIDE the preview
  // scroll container — offers/products land on the products section,
  // home/about land at the top. Skips the first render.
  const screenScrollFirst = useRef(true);
  useEffect(() => {
    if (screenScrollFirst.current) {
      screenScrollFirst.current = false;
      return;
    }
    if (screen === 'cart') return;
    const id = window.setTimeout(() => {
      if (screen === 'offers' || screen === 'products') {
        document.getElementById(`${idPrefix}-products`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        const scroller = previewScrollRef.current;
        if (scroller === document.documentElement || scroller === document.body) {
          // Natural-scroll card: land at the card top below the Studio
          // header, not at the very top of the Studio page.
          const root = previewRootRef.current;
          const rootDocTop = root ? root.getBoundingClientRect().top + window.scrollY : 0;
          window.scrollTo({
            top: Math.max(0, rootDocTop - (window.innerWidth < 1024 ? 52 : 0) - 8),
            behavior: 'smooth',
          });
        } else {
          scroller?.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    }, 60);
    return () => window.clearTimeout(id);
  }, [screen, idPrefix]);
  // Phase 5 Module 3 sticky contract — the header is sticky (except
  // the transparent overlay on home); the category tabs row sticks
  // BELOW it, at the header's MEASURED height (offsetHeight = layout
  // px, so the tablet/desktop frame's preview scale never corrupts it).
  // Measured, not hardcoded: the eo pill/centred headers are taller
  // than the 54px standard bar. When the header is the transparent
  // overlay it is not sticky, so the tabs stick at top-0 and carry the
  // brand name themselves (see the tabs row below).
  const [previewHeaderH, setPreviewHeaderH] = useState(54);
  useLayoutEffect(() => {
    const root = previewRootRef.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector('.store-header') as HTMLElement | null;
      if (el && el.offsetHeight > 0) setPreviewHeaderH(el.offsetHeight);
    };
    measure();
    const el = root.querySelector('.store-header') as HTMLElement | null;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rawAxes.header, screen, isEasyOrders, eoHeaderKind, variantTick, widePreview]);
  // Phase 5 Module 5A desktop: in widePreview the header is the shared
  // StorefrontHeader (always sticky, 72px) — never the transparent
  // overlay — so the tabs stick below it at its measured height.
  const previewHeaderSticky = widePreview || !(rawAxes.header === 'transparent' && screen === 'home');
  // Store slug for the seal's UTM ref link: the Studio draft has no
  // bought subdomain yet (TenantLiveStore passes the tenant subdomain),
  // so slugify the store name; a non-Latin name yields no slug and the
  // ref param is omitted (the footer handles an undefined slug).
  const studioStoreSlug =
    config.storeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || undefined;
  const presetId =
    config.layoutPreset && layoutPresetById(config.layoutPreset)
      ? config.layoutPreset
      : storeLayoutFor(meta.id);
  const layoutFamily = layoutFamilyForPreset(presetId);
  const allLabel = t('studio.026');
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
  // Residual fix (2026-12-12): the menu drawer is clipped to the phone
  // preview's screen box (measured from the preview scroll container)
  // instead of fixed inset-0 viewport-wide spilling past the frame.
  // Wide (desktop/tablet) previews keep the full-viewport drawer.
  const [menuBounds, setMenuBounds] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    if (!layoutMenuOpen || widePreview) {
      setMenuBounds(null);
      return;
    }
    const measure = () => {
      // The preview root's parent IS the frame screen scroll box in
      // mobile mode. The drawer is positioned ABSOLUTE inside the
      // (relative, content-tall) preview root at the scroll box's
      // current scrollTop: fixed positioning double-offsets here
      // because the 3D frame creates a fixed containing block
      // (measured: viewport coords rendered +485/+88 past the phone).
      const el = resolvePreviewScroller() ?? previewScrollRef.current;
      if (!el || el.clientHeight === 0) return;
      // Size the drawer to the scroller's visible box (split-screen
      // pane / frame screen), in the root's layout px: top is the
      // visible content top minus the root's own offset inside the
      // scroller (card padding), height the pane height / scale.
      const root = previewRootRef.current;
      const scale =
        root && root.offsetWidth > 0 ? root.getBoundingClientRect().width / root.offsetWidth : 1;
      setMenuBounds({
        top: Math.max(0, el.scrollTop - previewRootOffsetInScroller(el)),
        height: el.clientHeight / (scale || 1),
      });
    };
    measure();
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [layoutMenuOpen, widePreview, resolvePreviewScroller, previewRootOffsetInScroller]);
  // Dedicated product page (#4): tapping any product opens the shared
  // product page as a full-frame overlay (see the end of this return).
  // `expandedId` is the open product's id; null = storefront.
  const expandedProduct = expandedId ? config.products.find((p) => p.id === expandedId && !isHiddenProduct(p)) ?? null : null;
 // Countdown ticker (only while a countdown template is previewed).
  useEffect(() => {
    if (!showCountdown) return;
    // MT-5: countdown ticks only while visible; refresh on return.
    return startVisibilityPoll(() => setEoNow(Date.now()), 1000);
  }, [showCountdown]);
  // Product page (#4): when it opens (or switches product), bring its
  // top into view — the frame keeps its scroll offset otherwise and
  // the page would open mid-way down.
  const overlayRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // QA 2026-12-14 (worker C): `absolute inset-0` stretched the product
    // overlay over the FULL home column height (~5300px), so the details
    // page ended in a ~2850px blank void and double-scrolled. Size/place
    // the overlay to the frame's visible viewport instead and lock the
    // outer scroller while it is open (details scroll internally).
    const overlay = overlayRef.current;
    const scroller = previewScrollRef.current;
    if (!expandedProduct || !overlay || !scroller) return;
    // Natural-scroll card: the scroller is the document — place the
    // overlay over the visible window below the Studio header and
    // lock page scroll while it is open.
    const isDocScroller =
      scroller === document.documentElement || scroller === document.body;
    if (isDocScroller) {
      const root = previewRootRef.current;
      const rootRectTop = root ? root.getBoundingClientRect().top : 0;
      const rootDocTop = rootRectTop + window.scrollY;
      const headerH = window.innerWidth < 1024 ? 52 : 0;
      const visibleTop = Math.max(headerH, rootRectTop);
      overlay.style.top = `${Math.max(0, visibleTop + window.scrollY - rootDocTop)}px`;
      overlay.style.height = `${window.innerHeight - visibleTop}px`;
    } else {
      const root = previewRootRef.current;
      const scale =
        root && root.offsetWidth > 0 ? root.getBoundingClientRect().width / root.offsetWidth : 1;
      overlay.style.top = `${Math.max(0, scroller.scrollTop - previewRootOffsetInScroller(scroller))}px`;
      overlay.style.height = `${scroller.clientHeight / (scale || 1)}px`;
    }
    const prevOverflowY = scroller.style.overflowY;
    scroller.style.overflowY = 'hidden';
    return () => {
      scroller.style.overflowY = prevOverflowY;
    };
  }, [expandedProduct, previewRootOffsetInScroller]);
  // Module 7: hidden products (visible === false) never render on any
  // storefront surface; they stay editable in the products panel.
  const visibleProducts = config.products.filter((p) => !isHiddenProduct(p));
  // Tabs from actual resolved products (preferred config order);
  // stale selection fails safe to All (Task A zero empty grids).
  const { tabs: categories, active: effectiveCategory } =
    deriveActiveCategories(visibleProducts, {
      allLabel,
      selected: selectedCategory,
      preferredOrder: config.categories,
    });
  const filtered = filterByActiveCategory(
    visibleProducts,
    effectiveCategory,
    allLabel,
  );
  const discounted = visibleProducts.filter((p) => p.originalPrice && p.originalPrice > p.price);
  // Bought-store pages: the preview mirrors the live store's 4 pages
  // (home / offers / products / about) so the client sees the complete
  // website while customizing. The cart screen keeps its own state.
  const page: 'home' | 'offers' | 'products' | 'about' =
    screen === 'offers' || screen === 'products' || screen === 'about' ? screen : 'home';
  // Fix 4 in-store search: live filter over the page/category list
  // (name + category, Arabic-normalised like the demo modal).
  const searchNorm = (v: string) =>
    v.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().trim();
  const gridList = (page === 'offers' ? discounted : filtered).filter((prod) => {
    const q = searchNorm(searchQuery);
    return q === '' || searchNorm(prod.name).includes(q) || searchNorm(prod.category).includes(q);
  });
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
    : widePreview ? 'grid grid-cols-3 gap-3 justify-items-center' : 'grid grid-cols-2 gap-3 px-3.5 justify-items-center';
  // Market rows: one row per category when "All" is selected (or a single
  // discounted row on the offers page); a single row when one category is.
  const marketCats: (string | null)[] =
    page === 'offers'
      ? [null]
      : effectiveCategory === allLabel
        ? [...new Set(eoSortedGrid.map((p) => p.category))]
        : [effectiveCategory];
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

  // Module 3 header controls: menu opens the slide-over drawer (nav +
  // search live there on mobile). Wide preview via StorefrontHeader.
  const previewMenuBtn = (
    <button
      type="button"
      onClick={() => { playClick(); setLayoutMenuOpen(true); }}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-black/60 hover:border-[#D9722B]"
      aria-label={t('storeLayout.menu')}
      aria-haspopup="dialog"
      aria-expanded={layoutMenuOpen}
      data-preview-menu-btn
      data-header-menu="mobile"
    >
      <Menu className="h-5 w-5" strokeWidth={2} />
    </button>
  );
  // Module 3 mobile end cluster pieces (legacy header branches):
  // 28px lang pill + 32px cart + 32px menu, brand capped at 140px.
  const previewCartBtn = (
    <button
      type="button"
      onClick={() => { playClick(); onScreenChange('cart'); }}
      className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-black/60 hover:border-[#D9722B]"
      title={t('studio.027')}
      aria-label={t('studio.027')}
      data-header-cart="mobile"
    >
      <ShoppingBag className="h-4 w-4" />
      {cartCount > 0 && (
        <span className="absolute -top-1 -end-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C2410C] px-0.5 text-[10px] font-black text-white">
          {cartCount}
        </span>
      )}
    </button>
  );
  const previewBrandMobile = (serif = false) => (
    <span data-header-brand="mobile" className="flex max-w-[140px] min-w-0 items-center gap-1.5 overflow-hidden">
      <BrandLogoMark
        templateSlug={config.templateId}
        niche={config.niche}
        storeName={config.storeName}
        customLogoUrl={config.images?.logo}
        size={28}
        background="var(--acc, #D9722B)"
        color="#FFFFFF"
      />
      {!(config.images?.logo && config.showStoreNameWithLogo === false) && (
        <span
          className="min-w-0 flex-1 truncate text-[15px] leading-tight font-black"
          style={serif ? { fontFamily: "'Playfair Display', serif" } : undefined}
        >
          <bdi>{config.storeName}</bdi>
        </span>
      )}
    </span>
  );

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
  // Module 7: per-card colour-variant selection (productId -> variantId).
  // Only merchant-configured colorVariants get swatches on cards, so the
  // 143 template demos render exactly as before.
  const [cardVariant, setCardVariant] = useState<Record<string, string>>({});
  const cardVariantOf = (p: CustomProduct) =>
    p.colorVariants?.find((v) => v.id === cardVariant[p.id]) ?? null;
  const previewCardSrc = (p: CustomProduct): string => {
    const variant = cardVariantOf(p);
    if (variant) return galleryForVariant(p, variant)[0];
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
        <CrossfadeStoreImage src={src} alt={p.name} className={imgCls} />
      </button>
    );
  };

  // (c)+(d) Outfit builder (Set) for the product-page overlay: the open
  // product counts as its own group's piece. Only when all 3 groups
  // resolve — otherwise the normal buy block.
  const previewOutfit = expandedProduct && features?.outfitBuilder && bundleRule?.kind === 'allPiecesPercent'
    ? (() => {
      const pieces = resolveOutfitPieces(visibleProducts, bundleRule.groups);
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
  const paradigmFlag = paradigmFlagFor(features as Record<string, unknown> | undefined);
  if (paradigmFlag) {
    // Demo submit (preview only): same stub as the product-page COD —
    // adds the lines to the preview cart and returns a PREVIEW id.
    const previewCodSubmit = async (_fields: CodFields, order: CodOrder): Promise<CodSubmitResult> => {
      order.lines.forEach((l) => { for (let i = 0; i < l.qty; i++) onAddToCart(l.product, l.size, l.color); });
      return { ok: true, orderId: `PREVIEW-${Math.floor(1000 + Math.random() * 9000)}` };
    };
    const previewShipFree =
      ((freeShipThreshold ?? 0) > 0 && cartTotal >= (freeShipThreshold ?? 0)) ||
      (bundleResult.freeShipping ?? false);
    const previewShippingFee = cartTotal > 0 ? (previewShipFree ? 0 : shippingFeeFor(config.merchantSettings, 'القاهرة', cartTotal, freeShipThreshold)) : 0;
    const paradigmProps = {
      products: visibleProducts,
      currency: storeCurrencyLabel(config.currency, previewLang),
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
      tagline: config.tagline,
      heroHeadline: config.copyOverrides?.[HERO_HEADLINE_OVERRIDE_KEY],
      heroSubheadline: config.tagline,
      heroCtaText: config.copyOverrides?.[HERO_CTA_OVERRIDE_KEY],
      heroImage: config.images?.hero,
      brandHeadline: config.copyOverrides?.[HERO_HEADLINE_OVERRIDE_KEY],
      brandSubtitle: config.tagline,
      brandHeroImage: config.images?.hero,
      logoUrl: config.images?.logo ?? null,
      showStoreNameWithLogo: config.showStoreNameWithLogo,
      logoFrameStyle: config.logoFrameStyle,
      textHighlights: config.textHighlights,
      onBackToHome: () => onScreenChange('home'),
      // M2: preview shows merchant-entered numbers; synthetic demo
      // display + WhatsApp intercept until a real number is typed.
      storeContact: {
        whatsappNumber: config.whatsappNumber,
        instapayNumber: resolvePaymentSettings(config).instapay.enabled
          ? resolvePaymentSettings(config).instapay.accountValue
          : '',
        vodafoneCashNumber: resolvePaymentSettings(config).vodafoneCash.enabled
          ? resolvePaymentSettings(config).vodafoneCash.walletNumber
          : '',
      },
    };
    const paradigmEl = (
      <ParadigmStorefront
        flag={paradigmFlag}
        fallback={<div className="h-full w-full" style={{ backgroundColor: meta.bgPage }} aria-hidden="true" />}
        props={{
          ...paradigmProps,
          ...(paradigmFlag === 'infernoPizza' || paradigmFlag === 'monolithDrop' || paradigmFlag === 'atelierCouture' || paradigmFlag === 'strideKinetic' || paradigmFlag === 'nexusBlueprint' || paradigmFlag === 'aetherGlass' || paradigmFlag === 'chronoVault' || paradigmFlag === 'voidRaw' || paradigmFlag === 'kutlaStudio' || paradigmFlag === 'noiseStreet' ? { initialLang: previewLang, onLangChange: onStoreLanguageChange } : {}),
        }}
      />
    );
    return (
      <div {...storeLangAttrs(previewLang)} data-store-theme data-preview-product-count={visibleProducts.length} className="relative h-full w-full">
      <MotionEffectsRoot
        effects={previewMotionEffects}
        accent={previewAccent}
        opts={{ paradigm: true }}
        className={`relative h-full w-full ${buttonStyleClass(config)} dw-${resolveDesignWorld(config, meta.id)} ${resolveStoreBackground(config).className}`}
        // Module 4: paradigm templates (Inferno incl.) read the Studio
        // font/accent from these root tokens — changing font or accent
        // in the panel re-renders them with the new values.
        style={{ '--acc': previewAccent, '--on-acc': previewPalette.accentInk, '--acc-text': previewPalette.accentText, '--acc-raw': previewAccent, '--fx-accent': previewAccent, ...designWorldVarsFor(config, meta.id), ...resolveStoreBackground(config).vars, ...storeThemeVars({ fontFamily, accentColor: previewAccent }) } as React.CSSProperties}
      >
        <ShippingSettingsProvider settings={config.merchantSettings} codExtraFeeEgp={safeFiniteNonNeg(resolvePaymentSettings(config).cod.extraFeeEgp)}>
          {paradigmEl}
        </ShippingSettingsProvider>
        {previewToastEl}
      </MotionEffectsRoot>
      </div>
    );
  }

  const previewFxAttrs = motionRootAttrs(previewMotionEffects, previewAccent, {
    suppressMarqueeStrip: showMarquee,
  });
  return (
    <div
      ref={previewRootRef}
      {...storeLangAttrs(previewLang)}
      {...previewFxAttrs}
      data-design-world={resolveDesignWorld(config, meta.id)}
      data-store-theme
      data-surface="store"
      data-preview-product-count={visibleProducts.length}
      style={{ ...storeThemeVars({ fontFamily, accentColor: previewAccent }), '--acc': previewPalette.accentStrong, '--on-acc': previewPalette.accentInk, '--acc-text': previewPalette.accentText, '--acc-raw': previewAccent, ...safePaletteVars(previewPalette), ...designWorldVarsFor(config, meta.id), ...resolveStoreBackground(config).vars, '--fx-accent': previewAccent, backgroundColor: meta.bgPage, color: meta.textColor } as unknown as React.CSSProperties}
 className={`store-preview store-preview-swap min-h-full relative ${variantCls} ${designWorldClassFor(config, meta.id)} ${paradigmClassFor(config)} ${buttonStyleClass(config)} ${resolveStoreBackground(config).className} ${idPrefix === 'studio' ? 'studio-no-reveal' : ''} ${widePreview ? '[&_.store-hero]:max-h-[480px]' : ''}`}
 >
 <MotionEffectsOverlays effects={previewMotionEffects} opts={{ suppressMarqueeStrip: showMarquee }} />
 {showMarquee && rawAxes.header !== 'announcement-ticker-glass' && isSectionOn(config, 'announcementBar') && (eo.marqueeText ?? features?.marqueeText) && (
 <div className="overflow-hidden py-1.5 text-[11px] font-black" style={{ backgroundColor: eo.marqueeBg ?? 'var(--acc, #D9722B)', color: eo.marqueeFg ?? 'var(--on-acc, #FFFFFF)' }}>
 <div className="eo-marquee-track">
 <span className="whitespace-nowrap px-2">{`${localizeCurrencyText(eo.marqueeText ?? features?.marqueeText ?? '', previewLang)} `.repeat(3)}</span>
 <span className="whitespace-nowrap px-2" aria-hidden="true">{`${localizeCurrencyText(eo.marqueeText ?? features?.marqueeText ?? '', previewLang)} `.repeat(3)}</span>
 </div>
 </div>
 )}
 {/* Header variant 'announcement': a slim offer bar above the header
 showing the store tagline. Cart variant 'top-bar': a slim bar above
 the header with the live cart summary + a button to the cart. */}
 {rawAxes.header === 'announcement' && !showMarquee && isSectionOn(config, 'announcementBar') && (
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
 eo/standard headers.
 Phase 5 Module 5A desktop (widePreview only — the 1280px frame):
 the 54px mobile bars above are replaced by the shared StorefrontHeader
 (full 72px 3-zone navbar, no lonely hamburger), the same component the
 modal and live stores use. mode 'viewport': the wide frame has NO
 @container ancestor (the frame is a plain div, not .mk-iphone), so
 container queries would never match — the 1440 Studio viewport is the
 breakpoint. className carries 'store-header' so the tabs ResizeObserver
 below keeps measuring the header height (72px now), and 'sticky top-0
 z-40' so the bar sticks (same wrapper trap as the mini: the inner bars
 are sticky inside a header-sized wrapper — see MiniHeader). The pages
 tabs row and hamburger dropdown below are hidden in widePreview: the
 navbar already carries those links. Mobile / tablet previews render
 the branches below byte-identical. */}
 {widePreview ? (
 <StorefrontHeader
 preset={headerPresetForAxis((rawAxes.header === 'transparent' || rawAxes.header === 'transparent-overlay-hero') && axes.hero === 'none' ? 'frosted-edge-glass' : rawAxes.header)}
 mode="viewport"
 forceBreakpoint="desktop"
 opaque
 className="sticky top-0 z-40 store-header"
 storeName={config.storeName}
 templateSlug={config.templateId}
 niche={config.niche}
 tagline={config.tagline}
 logoUrl={config.images?.logo ?? null}
        showStoreName={config.showStoreNameWithLogo}
 categories={categories}
 activeCategory={effectiveCategory}
 navItems={[
 { id: 'home', label: t('hero.003') },
 { id: 'products', label: t('studio.031') },
 { id: 'offers', label: t('studio.030') },
 ]}
 activeNav={screen === 'offers' ? 'offers' : screen === 'products' ? 'products' : 'home'}
 onNavigate={(id) => {
 playClick();
 if (id === 'products') { onScreenChange('products'); scrollToProducts(); }
 else if (id === 'offers') { onScreenChange('offers'); scrollToProducts(); }
 else { onScreenChange('home'); previewScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }); }
 }}
 onCategory={(c) => { playClick(); onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
 onOpenCart={() => { playClick(); onScreenChange('cart'); }}
 onSearch={() => { playClick(); onSearchOpenChange(true); }}
 onMenu={() => { playClick(); setLayoutMenuOpen(true); }}
 onStoreLanguageChange={onStoreLanguageChange}
 cartCount={cartCount}
 cartTotal={cartTotal}
 currency={st('ج.م')}
 announcement={rawAxes.header === 'announcement-ticker-glass' && isSectionOn(config, 'announcementBar') ? config.tagline : null}
 accent={config.accentColor ?? meta.accentColor ?? '#D9722B'}
 onAccent={previewPalette.accentInk}
 cardBg={meta.cardBg}
 textColor={meta.textColor}
 />
 ) : null}
 {/* Module 4: phone frame renders the shared StorefrontHeader forced
     to its mobile bar, so every header style is live on mobile exactly
     as on desktop. Legacy header values keep the branches below. */}
 {!widePreview && isHeaderStyle(rawAxes.header) ? (
 <StorefrontHeader
 preset={headerPresetForAxis(rawAxes.header === 'transparent-overlay-hero' && axes.hero === 'none' ? 'frosted-edge-glass' : rawAxes.header)}
 mode="viewport"
 forceBreakpoint="mobile"
 opaque
 className="sticky top-0 z-40 store-header"
 storeName={config.storeName}
 templateSlug={config.templateId}
 niche={config.niche}
 tagline={config.tagline}
 logoUrl={config.images?.logo ?? null}
        showStoreName={config.showStoreNameWithLogo}
 categories={categories}
 activeCategory={effectiveCategory}
 navItems={[
 { id: 'home', label: t('hero.003') },
 { id: 'products', label: t('studio.031') },
 { id: 'offers', label: t('studio.030') },
 ]}
 activeNav={screen === 'offers' ? 'offers' : screen === 'products' ? 'products' : 'home'}
 onNavigate={(id) => {
 playClick();
 if (id === 'products') { onScreenChange('products'); scrollToProducts(); }
 else if (id === 'offers') { onScreenChange('offers'); scrollToProducts(); }
 else { onScreenChange('home'); previewScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }); }
 }}
 onCategory={(c) => { playClick(); onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
 onOpenCart={() => { playClick(); onScreenChange('cart'); }}
 onSearch={() => { playClick(); onSearchOpenChange(true); }}
 onMenu={() => { playClick(); setLayoutMenuOpen(true); }}
 onStoreLanguageChange={onStoreLanguageChange}
 cartCount={cartCount}
 cartTotal={cartTotal}
 currency={st('ج.م')}
 announcement={rawAxes.header === 'announcement-ticker-glass' && isSectionOn(config, 'announcementBar') ? config.tagline : null}
 accent={config.accentColor ?? meta.accentColor ?? '#D9722B'}
 onAccent={previewPalette.accentInk}
 cardBg={meta.cardBg}
 textColor={meta.textColor}
 />
 ) : null}
 {!widePreview && !isHeaderStyle(rawAxes.header) && (() => {
   // Module 3 mobile contract for every legacy header value
   // (minimal/hamburger/logo-only/transparent/eo pill/eo centered/
   // dark-bar/standard): ONE row — w-full overflow-hidden px-3
   // h-[52px] grid-cols-[auto_1fr_auto], brand max-w-[140px]
   // truncate, end = 28px lang pill + 32px cart + 32px menu.
   // No inline nav, no search icon, no tagline/phone crammed in
   // (drawer owns nav+search; hero owns the tagline). Only the
   // surface identity differs per legacy value.
   const isDarkBar = rawAxes.header === 'dark-bar';
   const isTransparent = axes.header === 'transparent' && screen === 'home';
   const isEoPill = isEasyOrders && eoHeaderKind === 'pill';
   const isEoCentered = isEasyOrders && eoHeaderKind === 'centered';
   return (
     <div
       data-header-mobile=""
       className={`store-header ${isTransparent ? 'absolute inset-x-0 top-0 z-20 text-white' : 'sticky top-0 z-10'} grid h-[52px] w-full grid-cols-[auto_1fr_auto] items-center gap-2 overflow-hidden px-3 py-0 ${
         isTransparent
           ? 'bg-gradient-to-b from-black/60 via-black/25 to-transparent'
           : isEoPill
             ? 'rounded-full border-2 border-black/15 shadow-sm'
             : 'border-b-2 border-black/10'
       }`}
       style={
         isTransparent
           ? undefined
           : isDarkBar
             ? { backgroundColor: '#111827', color: '#FFFFFF' }
             : { backgroundColor: meta.cardBg }
       }
     >
       {previewBrandMobile(isEoPill || isEoCentered)}
       <span aria-hidden="true" className="min-w-0" />
       <span className="flex shrink-0 items-center gap-1.5">
         <StoreLanguagePill
           value={previewLang}
           onChange={onStoreLanguageChange}
           dark={isDarkBar || isTransparent}
         />
         {previewCartBtn}
         {previewMenuBtn}
       </span>
     </div>
   );
 })()}

      {/* Fix 4 search bar: live instant filter under the header,
          opened by the header search / bottom-bar بحث; the clear button clears the
          query first, then closes. */}
      {searchOpen && screen !== 'cart' && (
        <div
          className="sticky z-10 flex shrink-0 items-center gap-2 border-b-2 border-black/10 px-3.5 py-2.5"
          style={{ backgroundColor: meta.cardBg, top: previewHeaderSticky ? previewHeaderH : 0 }}
          data-preview-search
        >
          <Search className="h-4 w-4 shrink-0 opacity-50" />
          <input
            type="search"
            autoFocus
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { onSearchQueryChange(''); onSearchOpenChange(false); } }}
            placeholder={st('ابحث في المتجر...')}
            aria-label={st('ابحث في المتجر')}
            className="min-w-0 flex-1 bg-transparent text-sm font-bold outline-none placeholder:opacity-40"
            data-preview-search-input
          />
          <span className="shrink-0 text-[11px] font-black whitespace-nowrap opacity-50" data-preview-search-count>
            {gridList.length} {st('منتج')}
          </span>
          <button
            type="button"
            onClick={() => {
              if (searchQuery) onSearchQueryChange('');
              else onSearchOpenChange(false);
            }}
            aria-label={searchQuery ? st('مسح البحث') : st('إغلاق البحث')}
            data-preview-search-clear
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Fix 4 slide-over menu drawer (≡ on every mobile header +
          wide navbar): categories, offers, about, WhatsApp — each row
          acts on the preview and closes the drawer. */}
      {layoutMenuOpen && screen !== 'cart' && (
        <div
          className={menuBounds ? 'absolute inset-x-0 z-[85] overflow-hidden' : 'fixed z-[85] overflow-hidden'}
          style={
            menuBounds
              ? { top: menuBounds.top, height: menuBounds.height, borderRadius: 32 }
              : { inset: 0 }
          }
          data-preview-menu-drawer
          role="dialog"
          aria-modal="true"
          aria-label={st('قائمة المتجر')}
        >
          <button
            type="button"
            aria-label={st('إغلاق القائمة')}
            onClick={() => setLayoutMenuOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-black/50 backdrop-blur-[2px]"
          />
          <div
            className="absolute inset-y-0 start-0 flex w-[300px] max-w-[85%] flex-col gap-1 overflow-y-auto p-4 shadow-2xl"
            style={{ backgroundColor: meta.cardBg, color: meta.textColor }}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="truncate text-base font-black">{config.storeName}</span>
              <button
                type="button"
                onClick={() => setLayoutMenuOpen(false)}
                aria-label={st('إغلاق')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              data-preview-menu-search
              onClick={() => { playClick(); setLayoutMenuOpen(false); onSearchOpenChange(true); }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-black hover:bg-black/5"
            >
              <Search className="h-4 w-4 shrink-0" />
              {st('بحث')}
            </button>
            {([
              ['home', t('hero.003')],
              ['offers', t('studio.030')],
              ['products', t('studio.031')],
              ['about', t('studio.032')],
            ] as const).map(([pg, label]) => (
              <button
                key={pg}
                type="button"
                onClick={() => {
                  playClick();
                  setLayoutMenuOpen(false);
                  onScreenChange(pg);
                  if (pg === 'offers' || pg === 'products') scrollToProducts();
                  else previewScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-black hover:bg-black/5"
                style={screen === pg ? { color: 'var(--acc, #D9722B)' } : undefined}
              >
                {label}
              </button>
            ))}
            <p className="mt-2 px-3 text-[11px] font-black opacity-50">{st('التصنيفات')}</p>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                data-preview-menu-category={c}
                aria-pressed={effectiveCategory === c}
                onClick={() => {
                  playClick();
                  setLayoutMenuOpen(false);
                  onSelectCategory(c);
                  onScreenChange('products');
                  scrollToProducts();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-black hover:bg-black/5"
                style={effectiveCategory === c ? { color: 'var(--acc, #D9722B)' } : undefined}
              >
                <bdi>{st(c)}</bdi>
              </button>
            ))}
            {waDigits ? (
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noreferrer"
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-black hover:bg-black/5"
                style={{ color: 'var(--acc, #D9722B)' }}
                data-preview-menu-whatsapp
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                {t('studio.185', { number: config.whatsappNumber })}
              </a>
            ) : null}
          </div>
        </div>
      )}


      {/* Module 3: NO inline page-nav tabs on mobile — the ≡ drawer
          above carries home/offers/products/about for every header
          value; desktop navbar carries them horizontally. */}

 {screen !== 'cart' && axes.header === 'standard' && axes.categories === 'pills' && isEasyOrders && (eo.navRow ?? false) && (
 <div className="store-tabs flex gap-1.5 px-3 py-2 overflow-x-auto border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg }}>
 {categories.filter((c) => c !== allLabel).map((c) => (
 <button
 key={c}
 type="button"
 onClick={() => { playClick(); onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
 className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-black ${effectiveCategory === c ? 'text-white' : 'border-2 border-black/30 hover:border-black'}`}
 style={effectiveCategory === c ? { backgroundColor: 'var(--acc, #D9722B)' } : { backgroundColor: meta.cardBg }}
 >
 <bdi>{st(c)}</bdi>
 {features?.filterPills && (
 <span className="ms-1 text-[10px] font-bold opacity-70">({c === allLabel ? visibleProducts.length : visibleProducts.filter((p) => p.category === c).length})</span>
 )}
 </button>
 ))}
        </div>
      )}

      {screen === 'cart' ? (
        /* ------------------------------ Cart screen ------------------------------
           pb-[96px] when the bottom-nav bar stays visible on the cart
           screen (it is navigation — the only chrome that shows here). */
        <div className={`p-3 space-y-3 ${rawAxes.cart === 'bottom-nav' ? 'pb-[96px]' : ''}`}>
          <button
            type="button"
            onClick={() => {
              playClick();
              onScreenChange('home');
            }}
            className="text-xs font-black flex items-center gap-1 hover:text-[#C2410C]"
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
                    <img loading="lazy" decoding="async" src={safeImageUrl(item.imageUrl) || undefined} alt={item.name} className="w-12 h-12 rounded-lg object-cover shrink-0" />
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
                  products={visibleProducts}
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
                <p className="text-[11px] font-black text-green-600">{bundleResult.label ?? `${st('وفّرت')} ${Math.round(bundleResult.discount)} ${storeCurrencyLabel(config.currency, previewLang)} ${st('مع عرض الباقة')}`}</p>
              )}
              <div
                className="flex items-center justify-between rounded-xl border-2 border-black px-3 py-2"
                style={{ backgroundColor: meta.cardBg }}
              >
                <span className="text-sm font-black">{t('studio.125')}</span>
                <span className="text-base font-black" data-preview-cart-total>
                  {fmt(previewPayMethod === 'cod' ? cartTotal : prepaidPrice(cartTotal, 5))}
                </span>
              </div>
              {/* Fix 4 payment choice: COD vs prepaid InstaPay/Vodafone
                  −5% (prepaidPrice), total above recalcs live. Confirm
                  is a preview simulation only. */}
              <div className="space-y-1.5" data-preview-pay-methods>
                <p className="text-[11px] font-black opacity-70">{st('طريقة الدفع')}</p>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={st('طريقة الدفع')}>
                  {([
                    ['cod', st('الدفع عند الاستلام')],
                    ['instapay', st('إنستاباي −5%')],
                    ['vodafone', st('فودافون كاش −5%')],
                  ] as const).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={previewPayMethod === v}
                      data-pay-method={v}
                      onClick={() => { playClick(); setPreviewPayMethod(v); }}
                      className={`px-3 py-1.5 rounded-full border-2 text-[11px] font-black whitespace-nowrap ${previewPayMethod === v ? 'text-[var(--on-acc,#FFFFFF)] border-transparent' : 'border-black/30'}`}
                      style={previewPayMethod === v ? { backgroundColor: 'var(--acc, #D9722B)' } : { backgroundColor: meta.cardBg }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {previewPayMethod !== 'cod' && cartTotal > 0 && (
                  <p className="text-[11px] font-black text-green-600">
                    {st('خصم الدفع المسبق −5%: وفّرت')} {fmt(cartTotal - prepaidPrice(cartTotal, 5))}
                  </p>
                )}
              </div>
              <button
                type="button"
                data-preview-checkout-confirm
                onClick={() => {
                  playClick();
                  onClearCart();
                  setPreviewPayMethod('cod');
                  onScreenChange('home');
                  showPreviewToast(st('محاكاة طلب تجريبي ناجحة'));
                }}
                className="block w-full text-center py-2.5 rounded-xl text-[var(--on-acc,#FFFFFF)] text-sm font-black"
                style={{ backgroundColor: 'var(--acc, #D9722B)' }}
              >
                {st('تأكيد الطلب التجريبي —')} {fmt(previewPayMethod === 'cod' ? cartTotal : prepaidPrice(cartTotal, 5))}
              </button>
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
        /* ------------------------------ Home screen ------------------------------
           Phase 5 Modules 1+2 clearance: the bottom bar / floating pill
           is an absolute overlay over the frame, so the scroll content
           carries pb-[120px] (M4) — the last product row + footer scroll fully
           above the chrome instead of under it (the old pb-14 covered
           bottom-nav only; floating axes got 16px and the pill covered
           titles, audit §7). */
        <div style={{ display: 'flex', flexDirection: 'column' }} className="pb-[120px]">
          {/* Transparent band: the preview root paints bgPage +
              .store-bg depth layers; an opaque bg here would hide them. */}
          {/* Generic hero = StorefrontFirstFold hero (12 industry architectures),
              same component + variant resolution as TenantLiveStore and
              the covers, so preview == bought store == card. The real
              Studio header above stays external (sticky + wiring);
              paradigm templates early-return above; the Teko bento
              feature hero below suppresses this. */}
          {page === 'home' && !features?.bentoHero && config.sections.heroBanner && previewHeroImg && (
            <div style={{ order: previewOrderOf('heroBanner') }}>
              <StorefrontFirstFold externalHeader
                layout={widePreview ? 'desktop' : 'mobile'}
                name={config.storeName}
                slug={meta.id}
                niche={config.niche}
                heroImage={previewHeroImg}
                accent={previewAccent}
                headline={config.copyOverrides?.[HERO_HEADLINE_OVERRIDE_KEY] || config.tagline}
                tagline={config.tagline || meta.categoryBadge}
                subtitle={config.tagline && config.tagline !== (config.copyOverrides?.[HERO_HEADLINE_OVERRIDE_KEY] || config.tagline) ? config.tagline : meta.description}
                featuredName={visibleProducts[0]?.name}
                featuredPrice={visibleProducts[0]?.price}
                products={visibleProducts.slice(0, 4).map((p) => ({ name: p.name, price: p.price, imageUrl: p.imageUrl, originalPrice: p.originalPrice }))}
                categories={categories}
                variant={normalizeHeroArchetype(config.heroArchetype) ?? heroArchetypeForTemplate(meta.id)}
                polarity={normalizeHeroArchetype(config.heroArchetype) ? undefined : heroPolarityForTemplate(meta.id)}
                displayFont={displayFontForCatalogTemplate(meta.id)}
                lang={previewLang}
                highlights={config.textHighlights}
                ctaLabel={config.copyOverrides?.[HERO_CTA_OVERRIDE_KEY] || t('studio.128')}
                onCta={scrollToProducts}
                onCategory={(c) => { onSelectCategory(c); scrollToProducts(); }}
                onSearch={(q) => { onSearchQueryChange(q); onSearchOpenChange(true); scrollToProducts(); }}
              />
            </div>
          )}

          {/* Module 3 purge: the under-hero pages row
              (الرئيسية/العروض/المنتجات/عن المتجر) is REMOVED for every
              template — it duplicated the header menu drawer + bottom
              bar navigation. Pages stay reachable from the header menu
              (and bottom bar where the cart axis has one). */}

          {/* Sticky category tabs (categories axis 'tabs'): underlined text,
          horizontally scrollable. Phase 5 Module 3 sticky contract:
          the header stays sticky AND the tabs stick BELOW it (top =
          the header's measured height) — the old code un-stuck the
          header so the tabs sat at the very top alone, and after
          scrolling 500px the header was gone (Electra, audit §2b).
          The one exception is the transparent overlay header on home:
          it is not sticky, so the tabs stick at top-0 and carry the
          store brand themselves. */}
          {axes.categories === 'tabs' && (page === 'home' || page === 'products') && config.sections.categoriesBar && (
            <div className="store-categories sticky z-10 flex gap-4 overflow-x-auto px-3 py-2 border-b-2 border-black/10" style={{ backgroundColor: meta.cardBg, order: previewOrderOf('categoriesBar'), top: previewHeaderSticky ? previewHeaderH : 0 }}>
              {!previewHeaderSticky && (
                <span className="shrink-0 self-center truncate text-sm font-black" style={{ color: 'var(--acc, #D9722B)' }}>{config.storeName}</span>
              )}
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => { playClick(); onSelectCategory(c); scrollToProducts(); }}
                  className={`inline-flex min-h-11 shrink-0 items-center pb-1 text-sm font-black border-b-2 ${effectiveCategory === c ? '' : 'border-transparent opacity-60'}`}
                  style={effectiveCategory === c ? { borderColor: 'var(--acc, #D9722B)', color: 'var(--acc, #D9722B)' } : undefined}
                >
                  <bdi>{st(c)}</bdi>
                </button>
              ))}
            </div>
          )}

          {/* Category tiles FIRST (categories axis 'tiles'): big 2-col image
          tiles, one per category, at the very top of the store. */}
          {page === 'home' && axes.categories === 'tiles' && config.sections.categoriesBar && !(isEasyOrders && (eo.categoryTiles === 'tiles' || eo.categoryTiles === 'circles')) && (
            <div className={`store-categories pt-3 ${widePreview ? 'px-8 pt-6' : 'px-3'}`} style={{ order: previewOrderOf('categoriesBar') }}>
              <div className={`grid gap-3 ${widePreview ? 'grid-cols-4 gap-6' : 'grid-cols-2'}`}>
                {categories.filter((c) => c !== allLabel).map((c) => {
                  const img = visibleProducts.find((p) => p.category === c)?.imageUrl;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => { playClick(); onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
                      className={`relative rounded-2xl overflow-hidden text-right ${widePreview ? 'aspect-[16/10]' : 'aspect-[4/3]'}`}
                    >
                      {img ? <img src={safeImageUrl(img) || undefined} alt={c} className="w-full h-full object-cover" /> : null}
                      <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent flex items-end p-3">
                        <span className={`text-white font-black ${widePreview ? 'text-base' : 'text-sm'}`}><bdi>{st(c)}</bdi></span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Categories: the categories AXIS decides the control. Pills are
          the chip row; text-links are underlined links; select renders
          the same theme-matched horizontal pills strip as the demo/live
          renderers (HD-media fix 2026-12-12 — no native white select element
          under the hero); list is a vertical list of rows; tiles and
          tabs have their own blocks above, so this row hides for them. */}
          {(page === 'home' || page === 'products') && config.sections.categoriesBar && axes.categories !== 'tiles' && axes.categories !== 'tabs' && !(axes.header === 'standard' && axes.categories === 'pills' && isEasyOrders && (eo.navRow ?? false)) && (
            axes.categories === 'text-links' ? (
              <div className="store-categories flex gap-4 overflow-x-auto px-3 py-2.5" style={{ order: previewOrderOf('categoriesBar') }}>
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => { playClick(); onSelectCategory(c); scrollToProducts(); }}
                    className={`inline-flex min-h-11 shrink-0 items-center pb-0.5 text-sm font-black border-b-2 ${effectiveCategory === c ? '' : 'border-transparent opacity-60'}`}
                    style={effectiveCategory === c ? { borderColor: 'var(--acc, #D9722B)', color: 'var(--acc, #D9722B)' } : undefined}
                  >
                    <bdi>{st(c)}</bdi>
                  </button>
                ))}
              </div>
            ) : axes.categories === 'select' ? (
              <div
                className={`store-categories no-scrollbar flex items-center gap-1.5 overflow-x-auto px-3 py-2.5 ${widePreview ? 'flex-wrap gap-2 overflow-x-visible px-8 py-3' : ''}`}
                style={{ order: previewOrderOf('categoriesBar') }}
                role="group"
                aria-label={t('studio.048')}
                data-studio-categories
              >
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => { playClick(); onSelectCategory(c); scrollToProducts(); }}
                    aria-pressed={effectiveCategory === c}
                    className={`inline-flex shrink-0 items-center rounded-full font-black whitespace-nowrap transition-colors ${
                      widePreview ? 'min-h-11 px-5 text-sm' : 'min-h-11 px-3 text-[11px]'
                    } ${
                      effectiveCategory === c
                        ? 'text-[var(--on-acc,#FFFFFF)] border border-transparent'
                        : 'border border-black/20 hover:border-black/50'
                    }`}
                    style={
                      effectiveCategory === c
                        ? { backgroundColor: 'var(--acc, #D9722B)' }
                        : { backgroundColor: meta.cardBg, color: meta.textColor }
                    }
                  >
                    <bdi>{st(c)}</bdi>
                  </button>
                ))}
                {/* Trailing spacer: RTL scroll-end padding collapses (same as pills row below) */}
                <span className="shrink-0 w-2" aria-hidden="true" />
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
                      scrollToProducts();
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border-2 text-sm font-black ${
                      effectiveCategory === c ? 'border-transparent text-[var(--on-acc,#FFFFFF)]' : 'border-black/20 hover:border-black'
                    }`}
                    style={effectiveCategory === c ? { backgroundColor: 'var(--acc, #D9722B)' } : { backgroundColor: meta.cardBg }}
                  >
                    <span><bdi>{st(c)}</bdi></span>
                    <span className="text-[11px] font-bold opacity-60">
                      {c === allLabel
                        ? visibleProducts.length
                        : visibleProducts.filter((p) => p.category === c).length}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
            <div className="store-categories no-scrollbar flex gap-1.5 overflow-x-auto px-3 py-2.5" style={{ order: previewOrderOf('categoriesBar') }}>
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    playClick();
                    onSelectCategory(c);
                    scrollToProducts();
                  }}
                  className={`inline-flex min-h-11 shrink-0 items-center px-3 rounded-full border-2 text-[11px] font-black whitespace-nowrap transition-colors ${
                    effectiveCategory === c
                      ? 'text-[var(--on-acc,#FFFFFF)] border-transparent'
                      : 'border-black/30 hover:border-black'
                  }`}
                  style={
                    effectiveCategory === c
                      ? { backgroundColor: 'var(--acc, #D9722B)' }
                      : { backgroundColor: meta.cardBg }
                  }
                >
                  <bdi>{st(c)}</bdi>
                  {features?.filterPills && (
                    <span className="ms-1 text-[10px] font-bold opacity-70">({c === allLabel ? visibleProducts.length : visibleProducts.filter((p) => p.category === c).length})</span>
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
 <div className={eo.categoryTiles === 'circles' ? 'flex gap-3 overflow-x-auto pb-1' : `grid gap-2 ${widePreview ? 'grid-cols-4 gap-6' : 'grid-cols-3'}`}>
 {categories.filter((c) => c !== allLabel).map((c) => {
 const img = visibleProducts.find((p) => p.category === c)?.imageUrl;
 return eo.categoryTiles === 'circles' ? (
 <button
 key={c}
 type="button"
 onClick={() => { playClick(); onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
 className="shrink-0 flex flex-col items-center gap-1"
 >
 <span className="w-16 h-16 rounded-full overflow-hidden border-2 border-black/10 bg-slate-100 block">
 {img ? <img src={safeImageUrl(img) || undefined} alt={c} className="w-full h-full object-cover" /> : null}
 </span>
 <span className="text-[11px] font-black"><bdi>{st(c)}</bdi></span>
 </button>
 ) : (
 <button
 key={c}
 type="button"
 onClick={() => { playClick(); onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
 className={`relative rounded-2xl overflow-hidden ${widePreview ? 'aspect-[16/10]' : 'aspect-[4/3]'}`}
 >
 {img ? <img src={safeImageUrl(img) || undefined} alt={c} className="w-full h-full object-cover" /> : null}
 <span className="absolute inset-0 bg-black/40 flex items-end p-2">
 <span className={`text-white font-black ${widePreview ? 'text-base' : 'text-xs'}`}><bdi>{st(c)}</bdi></span>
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
 <span className="block tabular-nums font-black text-base">{String(v).padStart(2, '0')}</span>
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
          {page === 'home' && features?.bentoHero && visibleProducts[0] && (
            <BentoHero
              product={visibleProducts[0]}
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
              rings={resolveStoryRings(visibleProducts, categories)}
              selected={effectiveCategory}
              onSelect={(c) => { onSelectCategory(c); onScreenChange('products'); scrollToProducts(); }}
              accent={previewAccent}
            />
          )}
          {page === 'home' && features?.reels && (
            <ReelsFeed
              products={visibleProducts}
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
              products={visibleProducts}
              currency={config.currency}
              accent={previewAccent}
              onAccText={previewOnAcc}
              formatPrice={fmt}
              onOpenProduct={(p) => onExpand(p.id)}
              onAddToCart={addWithQty}
            />
          )}
          {page === 'home' && features?.colorwaySwitcher && visibleProducts[0] && (
            <ColorwaySwitcher
              product={visibleProducts[0]}
              sizes={features.quickSizes ?? visibleProducts[0].sizes ?? []}
              currency={config.currency}
              accent={previewAccent}
              onAccText={previewOnAcc}
              formatPrice={fmt}
              onAddToCart={addWithQty}
            />
          )}
          {page === 'home' && features?.dealCalculator && visibleProducts[0] && (
            <BundleCalculator
              product={visibleProducts[0]}
              sizes={features.quickSizes ?? visibleProducts[0].sizes ?? []}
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
                  const combo = resolveComboProducts(visibleProducts, bundleRule);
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
 <span className="text-[11px] font-black opacity-60">{st('العرض:')}</span>
 <div className="flex rounded-full border border-black/15 overflow-hidden">
 <button
 type="button"
 onClick={() => setViewMode('model')}
 className={`px-3 py-1 text-[11px] font-black transition-colors ${viewMode === 'model' ? 'text-[var(--on-acc,#FFFFFF)]' : ''}`}
 style={viewMode === 'model' ? { backgroundColor: 'var(--acc, #D9722B)' } : undefined}
 aria-pressed={viewMode === 'model'}
 >
 {st('على الموديل')}
 </button>
 <button
 type="button"
 onClick={() => setViewMode('garment')}
 className={`px-3 py-1 text-[11px] font-black transition-colors ${viewMode === 'garment' ? 'text-[var(--on-acc,#FFFFFF)]' : ''}`}
 style={viewMode === 'garment' ? { backgroundColor: 'var(--acc, #D9722B)' } : undefined}
 aria-pressed={viewMode === 'garment'}
 >
 {st('القطعة فقط')}
 </button>
 </div>
 </div>
 )}
 <div className="flex items-center justify-between gap-2 mb-2">
 <h3 className="font-black text-sm">{page === 'offers' ? t('studio.045') : page === 'products' ? t('studio.046') : t('studio.047')}</h3>
 {isEasyOrders && (eo.sortable ?? false) && (
 <div className="flex shrink-0 items-center gap-1" role="group" aria-label={t('studio.048')} data-preview-sort>
 {([
 ['featured', t('studio.131')],
 ['low', t('studio.132')],
 ['high', t('studio.133')],
 ] as const).map(([v, label]) => (
 <button
 key={v}
 type="button"
 aria-pressed={eoSort === v}
 onClick={() => { playClick(); setEoSort(v); }}
 className={`px-2 py-1 rounded-full border text-[11px] font-black whitespace-nowrap ${eoSort === v ? 'text-[var(--on-acc,#FFFFFF)] border-transparent' : 'border-black/20 bg-white text-slate-900'}`}
 style={eoSort === v ? { backgroundColor: 'var(--acc, #D9722B)' } : undefined}
 >
 {label}
 </button>
 ))}
 </div>
 )}
 </div>
              {gridList.length === 0 ? (
                <div className="rounded-2xl border-2 border-dashed border-black/30 px-3 py-8 text-center space-y-1.5" style={{ backgroundColor: meta.cardBg }}>
                  <Package className="w-8 h-8 mx-auto opacity-40" />
                  <p className="text-sm font-black">
                    {page === 'offers' ? t('studio.049') : t('studio.050')}
                  </p>
                  <p className="text-[11px] font-bold opacity-60">{st('أضف منتجات من قسم «المنتجات» في لوحة التحكم.')}</p>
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
                            <img src={safeImageUrl(previewCardSrc(p)) || undefined} alt={p.name} className="w-full aspect-square object-cover" />
                            <div className="p-2">
                              <p className="text-xs font-black leading-snug line-clamp-2 min-h-8" dir="auto">{p.name}</p>
                              <p className="text-sm font-black mt-1">
                                <span style={p.originalPrice && p.originalPrice > p.price ? { color: '#DC2626' } : undefined}>{fmt(p.price)}</span>
                                {p.originalPrice && p.originalPrice > p.price && (
                                  <span className="compare-price text-[11px] font-bold mr-1.5">{fmt(p.originalPrice)}</span>
                                )}
                              </p>
                            </div>
                          </button>
                          <div className="px-2 pb-2">
                            <button
                              type="button"
                              onClick={() => cardCta(p)}
                              className="w-full py-2 rounded-xl text-[var(--on-acc,#FFFFFF)] text-xs font-black flex items-center justify-center gap-1"
                              style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                            >
                              <Plus className="w-3.5 h-3.5" />{needsSizeChoice(p) ? st('اختر المقاس وأضف') : t('studio.072')}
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
                                <img src={safeImageUrl(previewCardSrc(p)) || undefined} alt={p.name} className="w-full aspect-square object-cover" />
                                <div className="p-2">
                                  <p className="text-xs font-black leading-snug line-clamp-2 min-h-8" dir="auto">{p.name}</p>
                                  <p className="text-sm font-black mt-1">
                                    <span style={p.originalPrice && p.originalPrice > p.price ? { color: '#DC2626' } : undefined}>{fmt(p.price)}</span>
                                    {p.originalPrice && p.originalPrice > p.price && (
                                      <span className="compare-price text-[11px] font-bold mr-1.5">{fmt(p.originalPrice)}</span>
                                    )}
                                  </p>
                                </div>
                              </button>
                              <div className="px-2 pb-2">
                                <button
                                  type="button"
                                  onClick={() => cardCta(p)}
                                  className="w-full py-2 rounded-xl text-[var(--on-acc,#FFFFFF)] text-xs font-black flex items-center justify-center gap-1"
                                  style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                                >
                                  <Plus className="w-3.5 h-3.5" />{needsSizeChoice(p) ? st('اختر المقاس وأضف') : t('studio.072')}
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
                            <img loading="lazy" decoding="async" src={safeImageUrl(p.imageUrl) || undefined} alt={p.name} className="w-20 h-20 rounded-xl object-cover" />
                          </button>
                          <button type="button" onClick={() => onExpand(p.id)} className="flex-1 min-w-0 text-right">
                            <p className="text-sm font-black leading-snug" dir="auto">{p.name}</p>
                            {p.description ? (
                              <p className="text-[11px] font-bold opacity-60 leading-relaxed line-clamp-2 mt-0.5">{p.description}</p>
                            ) : null}
                            <p className="text-sm font-black mt-1">
                              <span style={{ color: 'var(--acc, #D9722B)' }}>{fmt(p.price)}</span>
                              {p.originalPrice && p.originalPrice > p.price && (
                                <span className="compare-price text-[11px] font-bold mr-1.5">{fmt(p.originalPrice)}</span>
                              )}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => cardCta(p)}
                            className="w-9 h-9 rounded-full text-[var(--on-acc,#FFFFFF)] flex items-center justify-center shrink-0"
                            style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                            aria-label={needsSizeChoice(p) ? st('اختر المقاس وأضف') : t('studio.072')}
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
                            <img src={safeImageUrl(p.imageUrl) || undefined} alt={p.name} className="w-full aspect-[4/3] object-cover" />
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
                                  <span className="compare-price text-[11px] font-bold mr-1.5">{fmt(p.originalPrice)}</span>
                                )}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => cardCta(p)}
                            className="absolute bottom-3 right-3 w-10 h-10 rounded-full text-white flex items-center justify-center shadow-lg"
                            style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                            aria-label={needsSizeChoice(p) ? st('اختر المقاس وأضف') : t('studio.072')}
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <ProductsShell key={features?.filterPills ? `filter-${effectiveCategory}` : 'grid'} {...(axes.products === 'carousel' ? { accent: previewAccent, desktop: widePreview } : {})} className={`reveal store-products ${features?.masonry ? 'tf-masonry' : axes.products === 'large-cards' ? `grid grid-cols-1 gap-4 ${widePreview ? 'gap-6 justify-items-center' : ''}` : axes.products === 'gallery' ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-3' : axes.products === 'carousel' ? '' : axes.products === 'grid-3' || axes.products === 'grid-4' ? `grid gap-3 px-3.5 ${widePreview ? 'grid-cols-4 gap-6 px-0' : meta.cardStyle === 'editorial' ? 'grid-cols-1' : 'grid-cols-2'}` : `grid gap-3 px-3.5 ${widePreview ? 'grid-cols-4 gap-6 px-0' : meta.cardStyle === 'editorial' ? 'grid-cols-1' : 'grid-cols-2'}`} ${features?.filterPills ? 'tf-filter-in' : ''}`}>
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
                    // Phase 5 Module 5A desktop (widePreview): the generic
                    // grid image locks to aspect-[4/5] (never square-stretched
                    // fixed heights) with a hover zoom.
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
                              ? `w-full ${widePreview ? 'aspect-[4/5]' : 'aspect-square'} object-cover rounded-xl`
                              : `w-full ${widePreview ? 'aspect-[4/5]' : 'aspect-square'} object-cover`;
                    return (
                      <article
                        key={p.id}
                        className={`effect-tilt ${cardCls} relative${widePreview ? ' group' : ''}${widePreview && axes.products === 'large-cards' ? ' w-full max-w-[900px]' : ''}`}
                        style={{ backgroundColor: meta.cardBg }}
                      >
                        {previewCardImage(p, imgCls)}
                        <button
                          type="button"
                          onClick={() => onExpand(p.id)}
                          className="block w-full text-right"
                        >
                          <div className="p-2.5">
                            {/* Module 3: max ONE badge per card. */}
                            {(p.badge || p.promoBadge || p.stockStatus) && (
                              <span className="mb-1 flex max-w-full">
                                {p.stockStatus === 'sold-out' || p.stockStatus === 'low-stock' || !p.badge ? (
                                  <ProductCardBadge product={p} />
                                ) : (
                                  <span
                                    className="inline-flex max-w-full items-center truncate px-2 py-0.5 rounded-full text-[var(--on-acc,#FFFFFF)] text-[10px] font-black"
                                    style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                                  >
                                    {p.badge}
                                  </span>
                                )}
                              </span>
                            )}
                            <p className={`font-bold leading-snug line-clamp-2 min-h-8 ${widePreview ? 'text-[15px] font-black' : 'text-[13px]'}`} dir="auto">
                              {p.name}
                            </p>
                            {((isEasyOrders && (eo.cardColorDots ?? false)) || (features?.colorDots ?? false)) && p.colors && p.colors.length > 0 && (
                              <span className="flex gap-1 mt-1">
                                {p.colors.slice(0, 4).map((c) => (
                                  <span key={c.name} title={c.name} className="w-3 h-3 rounded-full border border-black/20 inline-block" style={{ backgroundColor: c.hex }} />
                                ))}
                              </span>
                            )}
                            <p className={`font-extrabold tabular-nums mt-1 ${widePreview ? 'text-[16px]' : 'text-[13.5px]'}`}>
                              <span style={isEasyOrders && discount > 0 ? { color: '#DC2626' } : undefined}>{fmt(p.price)}</span>
                              {p.originalPrice && p.originalPrice > p.price && (
                                <span className="compare-price text-[11px] font-bold mr-1.5">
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
                        <div className="px-2.5 pb-2.5">
                          {p.colorVariants && p.colorVariants.length > 0 && (
                            <div className="pb-2">
                              <VariantSwatchRow
                                variants={p.colorVariants}
                                selectedId={cardVariant[p.id] ?? null}
                                onSelect={(v) => setCardVariant((prev) => ({ ...prev, [p.id]: v.id }))}
                                accent={previewAccent}
                                size={20}
                              />
                            </div>
                          )}
                          {features?.quickSize && variantPolicyFor({ ...p, sizes: features.quickSizes ?? p.sizes }, { niche: config.brandNiche ?? config.niche, decision: config.variantDecision, variantsOverride: config.variantsOverride }).showSelector && (
                            <div className="pb-2">
                              <QuickSizeMatrix sizes={variantPolicyFor({ ...p, sizes: features.quickSizes ?? p.sizes }, { niche: config.brandNiche ?? config.niche, decision: config.variantDecision, variantsOverride: config.variantsOverride }).options} onQuickAdd={(size) => onAddToCart(p, size, p.colors?.[0]?.name ?? '')} accent={previewAccent} onAccText={previewOnAcc} />
                            </div>
                          )}
                          {isEasyOrders && (eo.cardQuickAdd ?? 'bag') === 'bag' ? (
                            <button
                              type="button"
                              disabled={isSoldOut(p)}
                              onClick={() => cardCta(p, cardVariantOf(p)?.nameAr)}
                              className="ml-auto w-8 h-8 rounded-full text-[var(--on-acc,#FFFFFF)] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
                              style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                              aria-label={isSoldOut(p) ? t('editor.stockOut') : needsSizeChoice(p) ? st('اختر المقاس وأضف') : t('studio.072')}
                            >
                              <ShoppingBag className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isSoldOut(p)}
                              onClick={() => cardCta(p, cardVariantOf(p)?.nameAr)}
                              className={`w-full rounded-xl text-[var(--on-acc,#FFFFFF)] font-black flex items-center justify-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed ${widePreview ? 'py-3 text-sm' : 'py-2 text-xs'}`}
                              style={{ backgroundColor: 'var(--acc, #D9722B)' }}
                            >
                              {isSoldOut(p) ? t('editor.stockOut') : (<><Plus className="w-3.5 h-3.5" />{needsSizeChoice(p) ? st('اختر المقاس وأضف') : t('studio.072')}</>)}</button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </ProductsShell>
              )}
            </div>
          )}

          {page === 'home' && config.sections.flashSale && (
            <div
              className="mx-3 mt-3 rounded-2xl border-2 border-black overflow-hidden"
              style={{ backgroundColor: meta.cardBg, order: previewOrderOf('flashSale') }}
            >
              {config.images?.banner && (
                <img loading="lazy" decoding="async" src={safeImageUrl(config.images.banner) || undefined} alt={t('studio.073')} className="w-full h-20 object-cover" />
              )}
              <div className="p-3">
                <p className="font-black text-sm"><Flame className="w-4 h-4 inline text-[#C2410C]" />{t('studio.138')}</p>
                {discounted.length > 0 ? (
                  <div className="space-y-1.5 mt-2">
                    {discounted.map((p) => (
                      <div key={p.id} className="flex items-center gap-2 text-xs font-bold">
                        <img loading="lazy" decoding="async" src={safeImageUrl(p.imageUrl) || undefined} alt={p.name} className="w-8 h-8 rounded-lg object-cover shrink-0" />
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
                {visibleProducts.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onExpand(p.id)}
                    className="rounded-2xl overflow-hidden text-right border-2 border-black/10"
                    style={{ backgroundColor: meta.cardBg }}
                  >
                    <img src={safeImageUrl(p.imageUrl) || undefined} alt={p.name} className="w-full aspect-square object-cover" />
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
          {page === 'home' && isEasyOrders && (eo.beforeAfter ?? false) && visibleProducts[0] && (
            <div className="px-3 pt-3" style={{ order: 65 }}>
              <h3 className="font-black text-sm mb-2">{t('studio.140')}</h3>
              <div className="relative rounded-2xl overflow-hidden aspect-[4/3] select-none">
                <img src={safeImageUrl(visibleProducts[0].imageUrl) || undefined} alt={visibleProducts[0].name} className="absolute inset-0 w-full h-full object-cover" />
                <div className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${eoBeforeAfter}%` }}>
                  <img src={safeImageUrl(visibleProducts[0].imageUrl) || undefined} alt="" className="absolute inset-y-0 left-0 h-full object-cover grayscale" style={{ width: '100vw', maxWidth: 'none' }} />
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

          {/* Footer (pinned slot 80): ONE footer only — the Phase 4
              signature footer <SketchSignatureFooter variant="storefront">
              below, the same footer the live store renders (TenantLiveStore
              wiring mirrored here). The old preset-flavour variant blocks
              (newsletter / trust / links-columns / social / payment /
              big-cta / contact / wordmark) + the compact footer were
              deleted 2026-12-11 (Phase 4 worker 2): they rendered ABOVE
              the new footer, duplicated the store name up to 3x, with
              underlined policy links and hardcoded bg-white payment
              chips. Since 2026-12-12 (Fix 2) the footer axis IS wired:
              rawAxes.footer passes as footerStyle, so الهيكل -> الفوتر
              switches among the 10 footer styles live in this preview
              (isMobileView keys the mobile layout off device mode, not
              the host viewport). The seal capsule in
              Band 4 replaces the old plain-line Powered-by (Phase 4,
              ADAPTATION 4). */}
          {isSectionOn(config, 'footer') && (
          <div
            className="relative z-10 w-full shrink-0"
            style={{
              order: 80,
              // --ft-* theme tokens for the signature footer (same values
              // TenantLiveStore sets from the live colour scheme / dark
              // flag; here from the preview meta + accent).
              '--ft-bg': meta.cardBg,
              '--ft-surface': meta.dark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
              '--ft-border': meta.dark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
              '--ft-text': meta.textColor,
              '--ft-muted': meta.dark ? 'rgba(248,250,252,0.62)' : 'rgba(17,17,17,0.60)',
              '--ft-accent': previewAccent,
              '--ft-brand-orange': '#F97316',
              '--ft-dock-clearance': '108px',
            } as React.CSSProperties}
          >
            {/* Signature footer (variant="storefront"): drafting seam +
                brand/contact, link grid + trust, payment capsules, legal
                + seal + in-row back-to-top. Phone appears once (WhatsApp
                pill); no white pills, no neon green, no underlines; the
                InstaPay -5% micro-tag stays OFF (no instapayDiscountPct —
                no such offer exists in code). hasFloatingBottomDock is
                true whenever a Module 1 bottom bar renders (any cart
                axis except 'floating' with the floating pill), so Band 4
                + seal stay fully visible and tappable above it — same
                expression as the live store. */}
            <StoreContactProvider contact={{ whatsappNumber: config.whatsappNumber }}>
            <SketchSignatureFooter
              variant="storefront"
              themeMode={meta.dark ? 'dark' : 'light'}
              storeSlug={studioStoreSlug}
              storeName={config.storeName}
              logoUrl={config.images?.logo}
              showStoreName={config.showStoreNameWithLogo}
              taglineAr={config.tagline}
              whatsappNumber={config.whatsappNumber}
              paymentConfig={{ cod: true, instapay: true, vodafoneCash: true }}
              signatureMode="standard"
              footerStyle={rawAxes.footer}
              isMobileView={!widePreview}
              hasFloatingBottomDock={isBottomBarCart(rawAxes.cart, isSectionOn(config, 'floatingCart')) || (rawAxes.cart === 'floating' && isSectionOn(config, 'floatingCart')) || !!features?.stickyBuyBar}
              scrollContainerRef={previewScrollRef}
              onNavigate={(page) => {
                playClick();
                // 'bestSellers' has no dedicated page: the products page
                // is where best sellers are browsed (same mapping as the
                // live store). Scroll the phone preview to the top.
                onScreenChange(page === 'bestSellers' ? 'products' : page);
                previewScrollRef.current?.scrollTo({ top: 0 });
              }}
            />
            </StoreContactProvider>
          </div>
          )}
        </div>
      )}

      {/* Phase 5 Modules 1+2: the in-preview sticky cart bar is gone —
      the bottom chrome lives ONLY in the parent-owned absolute overlay
      (PreviewChromeNew below), one chrome per cart axis. The old bar
      rendered only for 'sticky-bar' on the home screen with items, so
      'sticky-bar' stores showed a second bar under the overlay nav on
      other screens. Clearance is the home column's pb-[120px] (M4). */}

      {/* Dedicated product page (#4): when a product is tapped, the
      shared StoreProductPage covers the whole preview frame (its own
      scroll) with a back button to the storefront. Cart/checkout keep
      working: add-to-cart uses the preview cart, buy-now jumps to the
      cart screen. */}
      {expandedProduct && (
        <div ref={overlayRef} className="absolute inset-x-0 top-0 z-30 overflow-y-auto" style={{ backgroundColor: meta.cardBg }}>
          <StoreProductPage
            key={expandedProduct.id}
            product={expandedProduct}
            products={visibleProducts}
            currency={config.currency}
            accent={config.accentColor ?? meta.accentColor ?? '#D9722B'}
            onAccText={contrastTextOn(config.accentColor ?? meta.accentColor ?? '#D9722B')}
            dark={meta.dark}
            cardBg={meta.cardBg}
            isMobileView={!widePreview}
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
            variantDecision={config.variantDecision}
            variantsOverride={config.variantsOverride}
            variantNiche={config.brandNiche ?? config.niche}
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
              if (navigator.clipboard) navigator.clipboard.writeText(getStoreUrl(meta.id)).catch(() => {});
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
      {previewToastEl}
    </div>
  );
};

// Fix 8: memoised centre preview — sidebar accordion/scroll re-renders
// in the Studio parent no longer re-render the storefront (props are
// stabilised in the parent: useCallback cart handlers + useMemo
// previewProps).
const StorefrontPreviewInnerMemo = React.memo(StorefrontPreviewInner);
// Storefront language: the preview renders in config.storeLanguage
// (ar default / en LTR) regardless of the platform language — the
// provider pins t()/st() inside the preview to the store language.
const StorefrontPreview: React.FC<StorefrontPreviewProps> = (props) => (
  <StoreLanguageProvider lang={resolveStoreLanguage(props.config)}>
    <StoreBrandProvider brand={{ logoUrl: props.config.images?.logo, showStoreNameWithLogo: props.config.showStoreNameWithLogo, logoFrameStyle: props.config.logoFrameStyle }}>
    {/* @container: frame width (390 phone / 1280 miniature) drives
        header/bottom-bar/masonry container queries, never host viewport. */}
    <div className="@container">
      {/* Merchant copy overrides («النصوص»): exact-default text
          replacement over the whole preview, paradigm + generic. */}
      <CopyOverrideBoundary overrides={props.config.copyOverrides}>
        <ImageOverrideBoundary overrides={props.config.imageOverrides} heroImage={props.config.images?.hero} heroDefault={props.meta.previewImage}>
          {props.onInlineCopy && props.onInlineImage ? (
            <InlinePreviewEditor copyOverrides={props.config.copyOverrides} onCopyChange={props.onInlineCopy} imageOverrides={props.config.imageOverrides} onImageChange={props.onInlineImage}>
              <StorefrontPreviewInnerMemo {...props} />
            </InlinePreviewEditor>
          ) : <StorefrontPreviewInnerMemo {...props} />}
        </ImageOverrideBoundary>
      </CopyOverrideBoundary>
    </div>
    </StoreBrandProvider>
  </StoreLanguageProvider>
);

// ---------------------------------------------------------------------------
// PreviewChromeNew — Phase 5 Modules 1+2: the preview's bottom chrome,
// replacing PreviewChrome (the flat 44px accent circle that overlapped
// product titles, audit §7). Rendered by the PARENT as an
// absolutely-positioned sibling of the scaled device frame (and of the
// live-preview modal content) — never `fixed` or `sticky` inside the
// preview scroll content. The call sites wrap it in a frame-width (or
// max-w-3xl) container positioned at the bottom of the visible preview.
// One chrome per cart axis (see BOTTOM_BAR_STYLE_FOR_CART): the 10
// values render the 10 bottom-bar styles, except 'floating', which
// renders the Module 2 morphing <FloatingStoreCart /> pill while the
// floating-cart section is on (and the morphing-pill-tabs bar when it
// is off). The pill NEVER renders while a bottom bar is active — the
// auto-hide is structural (one axis picks one chrome) and enforced by
// the `hidden` prop as well. The apple-liquid-glass bar (bottom-nav)
// stays visible on the cart screen (it is navigation, like the old
// bottom-nav); every other chrome hides there. Clearance is the preview
// home column's pb-[120px] (M4), so content scrolls fully above the chrome.
// ---------------------------------------------------------------------------
const PreviewChromeNew: React.FC<{
  cart: CartAxis;
  cartCount: number;
  cartTotal: number;
  currency: string;
  screen: PreviewScreen;
  showFloatingCart: boolean;
  onNavigate: (s: PreviewScreen) => void;
  /** Bottom-bar بحث column (Fix 4): opens the preview search bar. */
  onSearch: () => void;
  accent: string;
  cardBg: string;
  textColor: string;
  dark: boolean;
  // Phase 5 Module 5A desktop: the wide (1280px) preview hides its
  // bottom bar (mode 'viewport' = lg:hidden at the 1440 Studio
  // viewport). The phone/tablet frames and the fullscreen 768px column
  // keep mode 'always' (default) — their chrome is mobile chrome even
  // at a 1440 viewport, and the chrome sits OUTSIDE the preview frame
  // (absolutely positioned over the track), so the 'container' mode
  // would never see a container and never hide.
  mode?: 'viewport' | 'container' | 'always';
  /** Paradigm/Special templates render their own dock/bar inside the
   *  preview stage (now contained by .preview-stage-trap); the studio
   *  chrome would double up over it, so it is suppressed for them. */
  suppressed?: boolean;
}> = ({ suppressed, cart, cartCount, cartTotal, currency, screen, showFloatingCart, onNavigate, onSearch, accent, cardBg, textColor, dark, mode = 'always' }) => {
  const { t } = useLanguage();
  const tabs: BottomBarTab[] = [
    { id: 'home', label: t('hero.003'), icon: 'home' },
    { id: 'offers', label: t('studio.030'), icon: 'offers' },
    { id: 'products', label: t('studio.031'), icon: 'grid' },
  ];
  const openCart = () => onNavigate('cart');
  if (suppressed) return null;
  if (screen === 'cart' && cart !== 'bottom-nav') return null;
  if (cart === 'floating' && showFloatingCart) {
    // The pill sits on the END side (left in RTL): `justify-end` in
    // the preview's RTL context puts it at the left, the same side as
    // the live store's `end-4` (see TenantLiveStore), so the preview
    // matches the live store. Do not flip this to justify-start
    // without re-measuring the Ferrari-title overlap (audit §7) —
    // the start side covered the first title by 125x19px live.
    // Residual (measured 2026-12-11): at scroll 0 the 48px badge still
    // overlaps the Ferrari title's container by 48x19px because the
    // first row sits at the viewport bottom; at scroll 500 the overlap
    // is 0, and the last row scrolls fully above the pill.
    return (
      <div className="pointer-events-none flex justify-end px-6 pb-6">
        <div className="pointer-events-auto">
          <FloatingStoreCart
            cartCount={cartCount}
            cartTotal={cartTotal}
            currency={currency}
            onOpenCart={openCart}
            accent={accent}
            onAccent={contrastTextOn(accent)}
            hidden={false}
          />
        </div>
      </div>
    );
  }
  return (
    <StorefrontBottomBar
      styleId={bottomBarStyleForCart(cart)}
      mode={mode}
      tabs={tabs}
      activeTab={screen === 'cart' ? 'cart' : screen}
      onNavigate={(id) => onNavigate(id as PreviewScreen)}
      cartCount={cartCount}
      cartTotal={cartTotal}
      currency={currency}
      onOpenCart={openCart}
      onCheckout={openCart}
      onSearch={onSearch}
      accent={accent}
      onAccent={contrastTextOn(accent)}
      cardBg={cardBg}
      textColor={textColor}
      dark={dark}
    />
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
  // Referral lock (2026-12-15): structure/layout editing unlocks at
  // 2 credited referrals (verified owner status; platform admin
  // bypasses). Before that the الهيكل panel shows the explanation
  // and its controls are disabled — the template's own default
  // layout (or an already-chosen one) keeps rendering untouched.
  const referral = useReferralStatus(getStoredGoogleProfile()?.email);
  const layoutLocked = !referral.unlocked;

  // Draft restore: same rules as before — restore the saved draft when no
  // explicit template was requested, or when the requested template IS the
  // draft's template. A different requested template starts fresh.
  const rawDraft = !initialConfig ? (initialTemplateId ? readStudioDraftSync(initialTemplateId) : loadStudioDraft()) : null;
  // A draft whose config lost its product/category arrays (quota-
  // truncated or hand-edited localStorage) would crash the preview on
  // first render — discard it and start from the template defaults.
  const initialDraft =
    rawDraft &&
    Array.isArray(rawDraft.storeConfig?.products) &&
    Array.isArray(rawDraft.storeConfig?.categories)
      ? rawDraft
      : null;
  const draftMatchesRequest =
    !!initialDraft && (!initialTemplateId || initialTemplateId === initialDraft.templateId);
  // STEP1: a quota-sized draft lives in IndexedDB with only a meta
  // record in localStorage. The meta still names the template (so
  // first paint opens the right one) and blocks the brand-preview
  // import until the async IDB draft lands below — the merchant's
  // saved work outranks a fresh import.
  const rawDraftMeta = !initialConfig ? readStudioDraftMetaSync() : null;
  const draftMetaMatchesRequest =
    !!rawDraftMeta &&
    (!initialTemplateId || initialTemplateId === rawDraftMeta.templateId);
  // Old drafts / deep links may reference a removed template id — fall
  // back to Kaira (the first Figma template) instead of breaking.
  const isValidTemplate = (id: unknown): id is TemplateId =>
    typeof id === 'string' && STUDIO_TEMPLATES.some((t) => t.id === id);
  // An explicit config wins over a requested template id: App keeps a
  // stale activeStudioTemplateId after the merchant switches templates
  // inside Studio and buys, and preferring it here silently discarded
  // the whole customized config on the next Studio mount.
  const initialId: TemplateId =
    (initialConfig && isValidTemplate(initialConfig.templateId) ? initialConfig.templateId : undefined) ||
    (initialTemplateId && isValidTemplate(initialTemplateId) ? initialTemplateId : undefined) ||
    (initialDraft && isValidTemplate(initialDraft.templateId) ? initialDraft.templateId : undefined) ||
    (draftMetaMatchesRequest && isValidTemplate(rawDraftMeta!.templateId)
      ? rawDraftMeta!.templateId
      : undefined) ||
    'kaira-fashion';
  const [selectedTemplateId, setSelectedTemplateId] = useState<TemplateId>(
    draftMatchesRequest ? initialDraft!.templateId : initialId,
  );
  // Niche filter for the template picker (Task 5): narrows the template
  // SketchSelect to one of the 20 categories; the current template always
  // stays visible so the filter never loses the merchant's work.
  const [studioNicheFilter, setStudioNicheFilter] = useState<string>('all');
  const [storeConfig, setStoreConfig] = useState<CustomStoreConfig>(() => {
    // Old drafts / old tenant rows predate the newer section keys and
    // the reorder field — fill them so the panel and the preview never
    // read an undefined toggle or order.
    const freshBase = normalizeStoreSections(
      draftMatchesRequest
        ? initialDraft!.storeConfig
        : buildInitialStoreConfig(initialId, initialConfig),
    );
    // Scoped final: a FRESH Studio opened in English starts as an
    // English store (LTR preview, EGP — never an Arabic/EGP mix).
    // Restored drafts and explicit configs keep the merchant's own
    // language/currency untouched.
    const freshMeta = STUDIO_TEMPLATES.find((tmpl) => tmpl.id === initialId);
    const base =
      !draftMatchesRequest && !initialConfig && lang === 'en' && freshMeta
        ? { ...freshBase, storeLanguage: 'en' as const, currency: 'EGP', tagline: tplTagline(freshMeta, t) }
        : freshBase;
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
  // Brand-preview carry-over: fresh Studio (no draft/config) imports
  // «جرّب بيانات متجرك» data once. Paused carries nowhere (context
  // rule). Import WAITS for IDB image-URL resolution instead of
  // applying text-only and silently dropping the merchant's images;
  // a genuinely missing blob is surfaced in the banner.
  const [brandPreviewNotice, setBrandPreviewNotice] = useState<string | null>(null);
  const brandPreviewAppliedRef = React.useRef(false);
  // Blob slots stripped from the persisted draft (or dead blob: URLs
  // in an old draft) are re-resolved from IDB on load — the draft
  // itself never persists a blob: URL (see saveStudioDraft).
  const brandPreviewBlobPathsRef = React.useRef<string[]>(
    (initialDraft as { brandPreviewBlobPaths?: string[] } | null)
      ?.brandPreviewBlobPaths ?? collectBlobUrlPaths(storeConfig),
  );
  React.useEffect(() => {
    let cancelled = false;
    // Rehydrate stripped/dead blob slots in a restored draft/config.
    const blobPaths = brandPreviewBlobPathsRef.current;
    if (blobPaths.length > 0) {
      void (async () => {
        const generationBefore = getBrandPreviewSnapshot().generation;
        const bp = await awaitBrandPreviewUrls();
        // Account switch/clear during the wait: the draft and the
        // preview now belong to different accounts — never rehydrate
        // the old draft's image slots from the new account's URLs.
        if (cancelled || bp.generation !== generationBefore) return;
        let stillMissing = false;
        setStoreConfig((prev) => {
          const next = rehydrateBrandPreviewBlobPaths(prev, blobPaths, bp);
          stillMissing = blobPaths.some((path) => {
            let node: unknown = next;
            for (const segment of path.split('.')) {
              if (Array.isArray(node)) node = node[Number(segment)];
              else if (node && typeof node === 'object') {
                node = (node as Record<string, unknown>)[segment];
              } else return false;
            }
            return node === '';
          });
          return next;
        });
        if (stillMissing) {
          setBrandPreviewNotice(
            lang === 'en' ? 'Some images from your store data did not load — re-upload them from “Try your store data” or in the Studio.' : 'في صور من بيانات متجرك ما اتحملتش — ارفعها تاني من «جرّب بيانات متجرك» أو من الاستوديو.',
          );
        }
      })();
    }
    if (initialConfig || draftMatchesRequest || draftMetaMatchesRequest || brandPreviewAppliedRef.current) {
      return () => {
        cancelled = true;
      };
    }
    let attempting = false;
    const tryApply = async (): Promise<boolean> => {
      if (brandPreviewAppliedRef.current) return true;
      if (attempting) return false;
      const before = getBrandPreviewSnapshot();
      if (!isBrandPreviewActive(before)) return false;
      attempting = true;
      try {
        // Always await when active: awaitBrandPreviewUrls also waits
        // for the lazy niche engine (niche media/smartComplete merge
        // synchronously), not just pending IDB image URLs — importing
        // from the snapshot alone could stamp a niche-less config.
        const bp = await awaitBrandPreviewUrls();
        if (cancelled || brandPreviewAppliedRef.current) return true;
        // Generation changed during the wait (account switch/clear):
        // do not import across accounts; the subscription retries
        // against the reset config with the current profile.
        if (bp.generation !== before.generation) return false;
        if (!isBrandPreviewActive(bp)) return false;
        brandPreviewAppliedRef.current = true;
        const missingImages = missingBrandPreviewImageCount(bp);
        setStoreConfig((prev) => {
          const merged = applyBrandPreviewToConfig(prev, bp.data, bp.urls);
          // Category merge (modal toggle) + locked Special font:
          // mergeBrandPreview replaces categories and stamps the
          // merchant font; both are corrected here at import.
          const categories =
            bp.data.mergeCategories !== false && bp.data.categories?.length
              ? [
                  ...bp.data.categories.slice(0, 4),
                  ...prev.categories.filter(
                    (c) =>
                      !bp.data.categories?.some(
                        (m) => m.toLowerCase() === c.toLowerCase(),
                      ),
                  ),
                ].slice(0, 8)
              : merged.categories;
          return {
            ...merged,
            categories,
            ...(isSpecialTemplate(selectedTemplateId)
              ? { fontFamily: prev.fontFamily }
              : {}),
          };
        });
        setBrandPreviewNotice(
          missingImages > 0
            ? (lang === 'en' ? 'Your store data was imported, but some images did not load — re-upload them before reserving.' : 'تم استيراد بيانات متجرك، بس في صور ما اتحملتش — ارفعها تاني قبل الحجز.')
            : (lang === 'en' ? 'Your store data was imported automatically — keep editing or reserve your store now.' : 'تم استيراد بيانات متجرك تلقائياً — تقدر تكمل تعديل أو تحجز المتجر فوراً'),
        );
        return true;
      } finally {
        attempting = false;
      }
    };
    void tryApply();
    const unsub = subscribeBrandPreview(() => {
      void tryApply().then((done) => {
        if (done) unsub();
      });
    });
    const timer = window.setTimeout(unsub, 8000);
    return () => {
      cancelled = true;
      unsub();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [selectedFont, setSelectedFont] = useState<FontId>(() => {
    if (draftMatchesRequest && initialDraft?.selectedFont) {
      return initialDraft.selectedFont as FontId;
    }
    // A config that already carries a stamped font (portal edit, Sketch
    // style, template override) must show that font selected — and in
    // the preview — not the picker default.
    const entry = (Object.entries(FONT_FAMILIES) as [FontId, string][]).find(
      ([, family]) => family === storeConfig.fontFamily,
    );
    return entry ? entry[0] : 'marhey';
  });
  // The template's own display font applies until the merchant picks a font
  // manually; switching templates resets to the new template's font. A
  // font already stamped into the config counts as picked.
  const [fontTouched, setFontTouched] = useState<boolean>(
    !!(
      (draftMatchesRequest && initialDraft?.selectedFont) ||
      storeConfig.fontFamily
    ),
  );

  // Modern color-scheme preset: one-click restyle for any template
  // (accent + light/dark tone). Restored from the draft; old drafts
  // without the field fall back to the template's own colours.
  const [selectedSchemeId, setSelectedSchemeId] = useState<string | null>(
    () =>
      (draftMatchesRequest ? readSchemeIdFromDraft(initialDraft) : null) ??
      // The config's own stamped scheme (initialConfig, a template's
      // native scheme, or a draft whose top-level id was lost) drives
      // the preview tone — without this the preview rendered template
      // colours while the order/live store rendered the scheme.
      resolveColorSchemeId(storeConfig.colorSchemeId),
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
  const { isDarkMode: studioDark } = usePlatformTheme();
  const [viewportMode, setViewportMode] = useState<ViewportMode>('mobile');
  // Fix 7: finish/3D toggles removed — graphite-titanium, tilt off,
  // hardcoded at the frame call site below.
  const [livePreview, setLivePreview] = useState<boolean>(false);

  // ---- Mobile Studio split-screen (<1024, Kareem 2026-12-14) ----
  // Below lg the Studio is ONE screen, no tabs: a single-line 50px
  // scrollable toolbar, the live preview pinned on top (~46dvh) and
  // the customization accordions below it — TWO independent internal
  // scrolls (preview pane / controls pane), the page itself never
  // scrolls. The ratio handle between the panes drags freely and
  // snaps to the 46 / 68 / 30 (dvh) presets; a tap cycles them.
  // Desktop (>=1024) is untouched: every mobile-only node is
  // lg:hidden and every layout change is max-lg:* / isNarrow-gated.
  // isNarrow/isPhone drive only the preview surface choice (natural
  // full-width card under 768 vs the 390 bezel at 768-1023).
  const SPLIT_PRESETS = [46, 68, 30] as const;
  const [splitRatio, setSplitRatio] = useState<number>(46);
  const [splitDragging, setSplitDragging] = useState(false);
  const splitDragRef = useRef<{ startY: number; startRatio: number; moved: boolean } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  useOverlayHistory(pickerOpen, () => setPickerOpen(false));
  // Hide/show BOTH side sections (controls + summary) on desktop so
  // the preview expands full-width; the edge toggle lives on the
  // LEFT edge and brings them back. Persisted per device.
  const [sideHidden, setSideHidden] = useState<boolean>(() => {
    try { return localStorage.getItem('sketch-studio-side-hidden') === '1'; } catch { return false; }
  });
  const toggleSideHidden = () => {
    setSideHidden((prev) => {
      try { localStorage.setItem('sketch-studio-side-hidden', prev ? '0' : '1'); } catch { /* noop */ }
      return !prev;
    });
  };
  const [pickerQuery, setPickerQuery] = useState('');
  // Hide the global bottom dock for the whole Studio route (the App
  // studio branch mounts no FloatingBottomNav; this signal also
  // retracts any dock/scrollbar mounted around it, balanced on exit).
  useDockOverlaySignal(true);
  const [isNarrow, setIsNarrow] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024,
  );
  const [isPhone, setIsPhone] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768,
  );
  useEffect(() => {
    const mqNarrow = window.matchMedia('(max-width: 1023px)');
    const mqPhone = window.matchMedia('(max-width: 767px)');
    const sync = () => {
      setIsNarrow(mqNarrow.matches);
      setIsPhone(mqPhone.matches);
    };
    sync();
    mqNarrow.addEventListener('change', sync);
    mqPhone.addEventListener('change', sync);
    return () => {
      mqNarrow.removeEventListener('change', sync);
      mqPhone.removeEventListener('change', sync);
    };
  }, []);
  // Ratio handle: drag = free resize (clamped 24-74dvh, snaps to the
  // nearest preset on release); tap (no drag) cycles 46 -> 68 -> 30.
  const cycleSplitRatio = () => {
    playClick();
    setSplitRatio((r) => {
      const idx = SPLIT_PRESETS.indexOf(r as (typeof SPLIT_PRESETS)[number]);
      return SPLIT_PRESETS[(idx + 1) % SPLIT_PRESETS.length];
    });
  };
  const onSplitHandlePointerDown = (e: React.PointerEvent) => {
    splitDragRef.current = { startY: e.clientY, startRatio: splitRatio, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onSplitHandlePointerMove = (e: React.PointerEvent) => {
    const d = splitDragRef.current;
    if (!d) return;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.abs(dy) < 6) return;
    d.moved = true;
    setSplitDragging(true);
    const next = d.startRatio + (dy / Math.max(1, window.innerHeight)) * 100;
    setSplitRatio(Math.min(74, Math.max(24, Math.round(next))));
  };
  const onSplitHandlePointerUp = () => {
    const d = splitDragRef.current;
    splitDragRef.current = null;
    setSplitDragging(false);
    if (!d) return;
    if (!d.moved) {
      cycleSplitRatio();
      return;
    }
    // Snap the free drag to the nearest preset.
    setSplitRatio((r) =>
      SPLIT_PRESETS.reduce((best, preset) =>
        Math.abs(preset - r) < Math.abs(best - r) ? preset : best,
      ),
    );
  };
  // Picker sheet locks page scroll while open.
  useEffect(() => {
    if (!pickerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [pickerOpen]);

  // Preview column width (measured): the frame is rendered at the true
  // device width and scaled down to fit. On a phone the column is only
  // ~390px wide, so a plain max-width:100% cap used to collapse tablet
  // (768px) and desktop (100%) to the same width as mobile — the toggle
  // looked dead even though the state changed.
  const previewColRef = useRef<HTMLDivElement | null>(null);
  const [previewColWidth, setPreviewColWidth] = useState(0);
  const [previewColHeight, setPreviewColHeight] = useState(0);
  useEffect(() => {
    const el = previewColRef.current;
    if (!el) return;
    const update = () => {
      setPreviewColWidth(el.clientWidth);
      setPreviewColHeight(el.clientHeight);
    };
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
  // Fix 4 in-store search (lifted: header icons + bottom-bar بحث +
  // search bar all drive this).
  const [previewSearchOpen, setPreviewSearchOpen] = useState(false);
  const [previewSearchQuery, setPreviewSearchQuery] = useState('');

  // Collapsible panel
  const [openSection, setOpenSection] = useState<string | null>(null); // FIX13: all collapsed by default

  // Clear-canvas (2026-12-23): snapshot kept in memory + localStorage
  // per template so restore survives reload; cleared state travels
  // in config.canvasCleared through order/approval/live.
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearOpts, setClearOpts] = useState({ texts: true, images: true, products: true });
  const [preClearSnapshot, setPreClearSnapshot] = useState<CustomStoreConfig | null>(() => {
    try {
      const raw = localStorage.getItem(`sketch_preclear_${selectedTemplateId}`);
      return raw ? (JSON.parse(raw) as CustomStoreConfig) : null;
    } catch { return null; }
  });
  // STEP3-4: the restore snapshot is per-template — reloading it on
  // template switch stops Restore from overwriting the new template
  // with the previous template's whole config.
  useEffect(() => {
    let cancelled = false;
    try {
      const raw = localStorage.getItem(`sketch_preclear_${selectedTemplateId}`);
      if (raw) {
        setPreClearSnapshot(JSON.parse(raw) as CustomStoreConfig);
        return () => { cancelled = true; };
      }
    } catch { /* fall through to IndexedDB */ }
    // BLOCK3-4: quota-sized snapshots live in IndexedDB (the
    // localStorage write in clearCanvas silently failed for them).
    setPreClearSnapshot(null);
    void readPreclearSnapshot(selectedTemplateId).then((config) => {
      if (!cancelled && config) setPreClearSnapshot(config);
    });
    return () => { cancelled = true; };
  }, [selectedTemplateId]);
  const clearCanvas = () => {
    if (!clearOpts.texts && !clearOpts.images && !clearOpts.products) return;
    const snapshot = JSON.parse(JSON.stringify(storeConfig)) as CustomStoreConfig;
    setPreClearSnapshot(snapshot);
    try { localStorage.setItem(`sketch_preclear_${selectedTemplateId}`, JSON.stringify(snapshot)); } catch { /* IndexedDB copy below is the quota-proof one */ }
    void writePreclearSnapshot(selectedTemplateId, snapshot);
    setStoreConfig((p) => {
      const next: CustomStoreConfig = { ...p, canvasCleared: true };
      if (clearOpts.texts) {
        next.tagline = '';
        next.copyOverrides = {};
        next.announcementText = '';
        next.textHighlights = undefined;
      }
      if (clearOpts.images) {
        next.images = { ...(p.images ?? {}), hero: '', banner: '' };
        next.imageOverrides = {};
      }
      if (clearOpts.products) {
        const tomb = new Set<string>(p.deletedProductIds ?? []);
        for (const prod of p.products ?? []) tomb.add(prod.id);
        for (const prod of DEFAULT_PRODUCTS_MAP[selectedTemplateId] ?? []) tomb.add(prod.id);
        next.products = [];
        next.categories = ['الكل'];
        next.deletedProductIds = Array.from(tomb);
      }
      return next;
    });
    setClearModalOpen(false);
    setOpenSection('identity');
    // Cleared demo products must not linger in the preview cart.
    setCart([]);
    setExpandedId(null);
    setPreviewSearchQuery('');
    setScreen('home');
  };
  const restoreCanvas = () => {
    const restored = preClearSnapshot ?? buildInitialStoreConfig(selectedTemplateId);
    setStoreConfig({
      ...restored,
      // Identity/contact the merchant typed after clearing survives a
      // defaults-restore; snapshot restore already carries its own.
      ...(preClearSnapshot ? {} : {
        storeName: storeConfig.storeName,
        whatsappNumber: storeConfig.whatsappNumber,
        customDomain: storeConfig.customDomain,
        accentColor: storeConfig.accentColor,
      }),
      canvasCleared: undefined,
    });
    setCart([]);
    setExpandedId(null);
    setPreClearSnapshot(null);
    try { localStorage.removeItem(`sketch_preclear_${selectedTemplateId}`); } catch { /* noop */ }
    void deletePreclearSnapshot(selectedTemplateId);
  };
  const handleBuy = () => {
    saveStudioDraftRef.current(false);
    if (storeConfig.canvasCleared && (!storeConfig.storeName.trim() || (storeConfig.products ?? []).length === 0)) {
      setUploadError(lang === 'en' ? 'Your store is still empty — add a store name and at least one product before reserving, or restore the original content.' : 'متجرك لسه فاضي — اكتب اسم المتجر وضيف منتج واحد على الأقل قبل الحجز، أو استرجع المحتوى الأصلي.');
      setOpenSection((storeConfig.products ?? []).length === 0 ? 'products' : 'identity');
      return;
    }
    onBuyAndDeploy(storeConfig);
  };

  // ---- Split-screen auto-focus (<1024 only) ----
  // Opening a customization section smoothly scrolls the PINNED
  // preview pane to the part being edited (identity -> header/top,
  // colours/schemes/images/motion -> hero, sections -> categories,
  // products/size-guide -> product grid, layout -> top; the footer
  // axis/toggle call focusPreview('footer') directly). Desktop keeps
  // its exact behaviour: the gate is the live viewport, not state.
  const focusPreview = useCallback((target: 'top' | 'hero' | 'categories' | 'products' | 'footer') => {
    if (typeof window === 'undefined' || !window.matchMedia('(max-width: 1023px)').matches) return;
    setExpandedId(null);
    setScreen((cur) => (cur === 'home' ? cur : 'home'));
    window.setTimeout(() => {
      const stage = previewColRef.current;
      if (!stage) return;
      const root = stage.querySelector('.store-preview') as HTMLElement | null;
      // Innermost scrollable ancestor of the preview root = the pane
      // scroller (natural card), the iPhone frame screen, or the
      // scaled tablet/desktop frame's inner column.
      let scroller: HTMLElement | null = null;
      let el: HTMLElement | null = root?.parentElement ?? null;
      while (el && el !== stage.parentElement) {
        const oy = window.getComputedStyle(el).overflowY;
        if (oy === 'auto' || oy === 'scroll') { scroller = el; break; }
        if (el === stage) break;
        el = el.parentElement;
      }
      if (!scroller) return;
      const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      if (target === 'top') { scroller.scrollTo({ top: 0, behavior }); return; }
      if (target === 'footer') {
        scroller.scrollTo({ top: scroller.scrollHeight - scroller.clientHeight, behavior });
        return;
      }
      const selectors: Record<string, string[]> = {
        hero: ['.store-hero'],
        categories: ['.store-categories', '.store-hero'],
        products: ['[id$="-products"]', '.store-products'],
      };
      let targetEl: HTMLElement | null = null;
      for (const sel of selectors[target] ?? []) {
        targetEl = stage.querySelector(sel) as HTMLElement | null;
        if (targetEl) break;
      }
      if (!targetEl) { scroller.scrollTo({ top: 0, behavior }); return; }
      // Layout-px offset inside the scroller. The rect delta is in
      // screen px, so divide by the frame scale (1280 canvas scaled
      // to the phone = ~0.29; natural card / iPhone frame = 1).
      const scale = root && root.offsetWidth > 0 ? root.getBoundingClientRect().width / root.offsetWidth : 1;
      const headerEl = stage.querySelector('.store-header') as HTMLElement | null;
      let stickyOffset = headerEl?.offsetHeight ?? 0;
      if (target === 'products') {
        const catsEl = stage.querySelector('.store-categories') as HTMLElement | null;
        if (catsEl && window.getComputedStyle(catsEl).position === 'sticky') {
          stickyOffset += catsEl.offsetHeight;
        }
      }
      const top =
        scroller.scrollTop +
        (targetEl.getBoundingClientRect().top - scroller.getBoundingClientRect().top) / (scale || 1) -
        stickyOffset -
        6;
      scroller.scrollTo({ top: Math.max(0, top), behavior });
    }, 90);
  }, []);
  const SECTION_FOCUS: Record<string, 'top' | 'hero' | 'categories' | 'products' | 'footer'> = {
    identity: 'top',
    texts: 'hero',
    schemes: 'hero',
    colors: 'hero',
    sections: 'categories',
    layout: 'top',
    motion: 'hero',
    products: 'products',
    sizeGuide: 'products',
    images: 'hero',
  };
  const toggleStudioSection = (id: string) => {
    if (openSection === id) {
      setOpenSection('');
      return;
    }
    setOpenSection(id);
    const target = SECTION_FOCUS[id];
    if (target) focusPreview(target);
  };

  // Save
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [saveFlash, setSaveFlash] = useState(false);
  // STEP1 autosave indicator: saving (edit debouncing / writing) ->
  // saved (localStorage and/or IndexedDB accepted) -> error (both
  // refused). Visible on desktop AND mobile (the old last-saved
  // stamp was >=1440px only, so phone merchants saw nothing).
  const [autosaveState, setAutosaveState] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const autosaveSeqRef = useRef(0);
  // BLOCK3-4: an edit inside the 800ms debounce used to die on
  // reload/tab-kill (measured: fast reload kept the old name).
  // Dirty flag + pagehide/visibility flush below close that gap;
  // writeStudioDraft's localStorage mirror is synchronous.
  const autosaveDirtyRef = useRef(false);
  const studioEditedRef = useRef(false);
  const [uploadError, setUploadError] = useState('');
  // MT-1 optimistic concurrency: this tab edits from a known draft
  // revision. Autosave must never silently overwrite a draft another
  // tab/device saved meanwhile (the old code regenerated savedAt on
  // every autosave, so the stalest tab always looked newest).
  const draftBaseRevisionRef = useRef<string>(
    draftMatchesRequest ? (initialDraft?.revision ?? '') : '',
  );
  const draftBaseSavedAtRef = useRef<string>(
    draftMatchesRequest ? (initialDraft?.savedAt ?? '') : '',
  );
  // Account-bleed guard: set on sign-out/switch (same tab event or
  // cross-tab owner-stamp change) until the reset config renders;
  // saveStudioDraft refuses while set so the previous account's
  // in-memory config can never re-save under the new account.
  const draftBleedBlockRef = useRef(false);
  const skipNextAutosaveRef = useRef(false);
  const draftServerRevisionRef = useRef<string>('');

  const readStoredDraftStamp = (): { revision: string; savedAt: string } | null => {
    try {
      const raw = localStorage.getItem(STUDIO_DRAFT_KEY);
      if (!raw) return null;
      const parsed = safeJsonParse<Record<string, unknown> | null>(raw, null);
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        revision: typeof parsed.revision === 'string' ? parsed.revision : '',
        savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
      };
    } catch {
      return null;
    }
  };

  // Another tab saved the draft (storage event fires only in OTHER
  // tabs) or the server refused this tab's revision: banner, and
  // autosave pauses until the merchant picks a copy.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STUDIO_DRAFT_KEY || !e.newValue) return;
      const stamp = readStoredDraftStamp();
      if (!stamp) return;
      const foreign = stamp.revision
        ? stamp.revision !== draftBaseRevisionRef.current
        : stamp.savedAt !== '' &&
          stamp.savedAt !== draftBaseSavedAtRef.current;
      if (foreign) { draftBaseRevisionRef.current = stamp.revision; draftBaseSavedAtRef.current = stamp.savedAt; }
    };
    const onServerConflict = (e: Event) => {
      const detail = (e as CustomEvent<{ serverRevision?: string }>).detail;
      if (detail?.serverRevision) {
        draftServerRevisionRef.current = detail.serverRevision;
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(STUDIO_DRAFT_CONFLICT_EVENT, onServerConflict);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(STUDIO_DRAFT_CONFLICT_EVENT, onServerConflict);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveStudioDraft = (showFlash = false, force = false) => {
    if (draftBleedBlockRef.current) return;
    autosaveDirtyRef.current = false;
    // Local CAS: if storage no longer holds the revision this tab
    // edited from, another tab saved meanwhile — do not overwrite
    // it locally, in the cloud, or on the live store.
    // Last-write-wins (Kareem 2026-12-23): no conflict banner, no
    // paused autosave. This tab's latest edit always saves; the
    // base revision adopts whatever is currently stored so the
    // server accepts the write instead of refusing it.
    const storedStamp = readStoredDraftStamp();
    const revision =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    // Brand-preview images are session blob: URLs — a persisted
    // draft (local + cloud) must never carry one. Strip to '' and
    // record the exact paths; load re-resolves them from IDB.
    const strippedConfig = stripBlobUrlsDeep(storeConfig);
    const draft = {
      templateId: selectedTemplateId,
      storeConfig: strippedConfig.value,
      brandPreviewBlobPaths: strippedConfig.paths.length
        ? strippedConfig.paths
        : undefined,
      selectedFont: fontTouched ? selectedFont : undefined,
      colorSchemeId: selectedSchemeId ?? undefined,
      savedAt: new Date().toISOString(),
      revision,
      baseRevision:
        draftServerRevisionRef.current ||
        storedStamp?.revision ||
        draftBaseRevisionRef.current,
    };
    // STEP1: write BOTH layers (localStorage mirror/meta +
    // IndexedDB full draft). Quota-sized drafts (data:-URL images)
    // now save to IDB instead of vanishing; the indicator only
    // claims "saved" when a layer actually accepted the draft.
    const seq = ++autosaveSeqRef.current;
    setAutosaveState('saving');
    const { localSaved, idbSaved } = writeStudioDraft(draft);
    const finishSave = (ok: boolean) => {
      if (seq !== autosaveSeqRef.current) return;
      if (ok) {
        setAutosaveState('saved');
        setLastSavedAt(formatTimeArLatin(new Date()));
        if (showFlash) {
          playCheckmark();
          setSaveFlash(true);
          setTimeout(() => setSaveFlash(false), 2000);
        }
      } else {
        setAutosaveState('error');
        if (showFlash) {
          setUploadError(lang === 'en' ? 'The draft could not be saved in this browser — reduce image sizes and try again.' : 'المسودة ما اتحفظتش في المتصفح ده — قلّل حجم الصور وحاول تاني.');
        }
      }
    };
    if (localSaved) finishSave(true);
    void idbSaved.then((idbOk) => {
      // IDB is the full-draft layer: its success saves even when
      // localStorage only took the meta record; its failure only
      // errors when no layer holds the full draft.
      if (idbOk) finishSave(true);
      else if (!localSaved) finishSave(false);
    });
    // This tab now edits from the revision it just wrote, whether
    // or not localStorage accepted it (the cloud copy carries it).
    draftBaseRevisionRef.current = revision;
    draftBaseSavedAtRef.current = draft.savedAt;
    void force;
    // M4: cloud save-state for the draft (signed-in only, debounced
    // in userSync; oversized drafts stay device-local). The server
    // checks baseRevision and re-stamps savedAt with server time.
    queueSaveStudioDraft(draft as unknown as Record<string, unknown>);
    // Supabase: push the draft into the merchant's live store record
    // ONLY when this draft IS that store (its customDomain slug is the
    // logged merchant's slug). The old unconditional push meant merely
    // browsing Studio with another template while logged in overwrote
    // the live store's identity/products with the draft being viewed.
    try {
      if (isSupabaseConfigured) {
        const loggedSub = localStorage.getItem('sketch_logged_merchant');
        const draftSlug = extractStoreSlug(storeConfig.customDomain);
        if (loggedSub && draftSlug === loggedSub.toLowerCase()) {
          void loadTenantStore(loggedSub).then((store) => {
            if (store && store.subdomain === loggedSub) {
              // DB-15: Studio live-push failure is surfaced, never silent.
              void saveTenantStore(
                { ...store, storeConfig: strippedConfig.value },
                { baseStore: store },
              ).then((ok) => {
                if (!ok) {
                  setUploadError(
                    lang === 'en' ? 'Saving your live-store edits failed — refresh and try again.' : 'حفظ تعديلات المتجر المباشر فشل — حدّث الصفحة وحاول تاني.',
                  );
                }
              });
            }
          });
        }
      }
    } catch {}
  };

  const studioAutosaveMountedRef = useRef(false);
  useEffect(() => {
    // MT-1: mounting is not an edit — an autosave-on-mount in a
    // second tab would mint a revision and conflict the first tab.
    if (!studioAutosaveMountedRef.current) {
      studioAutosaveMountedRef.current = true;
      return;
    }
    // Account-switch reset is not an edit either: skip its autosave
    // (no fresh draft minted for the new account) and lift the
    // bleed block now that the fresh config has rendered.
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      draftBleedBlockRef.current = false;
      return;
    }
    studioEditedRef.current = true;
    autosaveDirtyRef.current = true;
    setAutosaveState('saving');
    const t = setTimeout(() => saveStudioDraft(false), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeConfig, selectedTemplateId, selectedFont, fontTouched, selectedSchemeId]);

  // BLOCK3-4 flush: reload / tab-kill / app-switch inside the
  // debounce window saves synchronously (local mirror first, IDB
  // put started) instead of losing the guest's last edit.
  const saveStudioDraftRef = useRef(saveStudioDraft);
  saveStudioDraftRef.current = saveStudioDraft;
  useEffect(() => {
    const flush = () => {
      if (autosaveDirtyRef.current) saveStudioDraftRef.current(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // STEP1: IndexedDB draft restore. The sync local mirror already
  // painted; if IDB holds a NEWER draft (quota-sized, meta-only
  // local, or a newer tab's save), apply it — but only before the
  // merchant's first edit and only for the requested template, so
  // it can never clobber live work or a deep-linked template.
  useEffect(() => {
    if (initialConfig) return;
    let cancelled = false;
    void loadStudioDraftAsync(initialTemplateId || selectedTemplateId).then((draft) => {
      if (cancelled || !draft || studioEditedRef.current) return;
      if (draftBleedBlockRef.current) return;
      if (!isValidTemplate(draft.templateId)) return;
      if (initialTemplateId && initialTemplateId !== draft.templateId) return;
      if (draft.revision && draft.revision === initialDraft?.revision) return;
      if (
        draftMatchesRequest &&
        (Date.parse(draft.savedAt ?? '') || 0) <=
          (Date.parse(initialDraft?.savedAt ?? '') || 0)
      ) {
        return;
      }
      skipNextAutosaveRef.current = true;
      draftBaseRevisionRef.current = draft.revision ?? '';
      draftBaseSavedAtRef.current = draft.savedAt ?? '';
      brandPreviewBlobPathsRef.current =
        draft.brandPreviewBlobPaths ?? collectBlobUrlPaths(draft.storeConfig);
      setSelectedTemplateId(draft.templateId);
      const base = normalizeStoreSections(draft.storeConfig);
      const schemeId = readSchemeIdFromDraft(draft);
      const draftFont = draft.selectedFont
        ? FONT_FAMILIES[draft.selectedFont as FontId]
        : undefined;
      setStoreConfig({
        ...base,
        ...(schemeId && !base.colorSchemeId ? { colorSchemeId: schemeId } : {}),
        ...(draftFont && !base.fontFamily ? { fontFamily: draftFont } : {}),
      });
      if (draft.selectedFont) {
        setSelectedFont(draft.selectedFont as FontId);
        setFontTouched(true);
      }
      setSelectedSchemeId(schemeId ?? resolveColorSchemeId(base.colorSchemeId));
      setAutosaveState('saved');
      if (draft.savedAt) {
        const at = new Date(draft.savedAt);
        if (!Number.isNaN(at.getTime())) {
          setLastSavedAt(formatTimeArLatin(at));
        }
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draft account bleed: storage wipes (userScope) cannot reach this
  // mounted Studio's in-memory config. On sign-out/switch — same tab
  // (sketch:account-switched) or another tab (owner stamp changes
  // from a non-empty email) — reset to the template default and
  // block saves until the reset renders, so autosave/cloud-save/Buy
  // can never carry the previous account's draft into the next one.
  // Anonymous -> sign-in fires neither signal, so a merchant who
  // signs in mid-Studio to buy keeps their work.
  useEffect(() => {
    const resetForAccountChange = () => {
      draftBleedBlockRef.current = true;
      skipNextAutosaveRef.current = true;
      draftBaseRevisionRef.current = '';
      draftBaseSavedAtRef.current = '';
      brandPreviewAppliedRef.current = false;
      setSelectedSchemeId(null);
      setStoreConfig(
        normalizeStoreSections(buildInitialStoreConfig(selectedTemplateId)),
      );
      setBrandPreviewNotice(
        lang === 'en' ? 'The account changed, so the previous account draft was cleared from the Studio — start fresh or reopen the Studio to import the current account data.' : 'اتبدّل الحساب، فمسحنا مسودة الحساب اللي فات من الاستوديو — ابدأ من جديد أو اقفل الاستوديو وافتحه لاستيراد بيانات الحساب الحالي.',
      );
    };
    const onAccountSwitched = () => resetForAccountChange();
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === 'sketch_user_state_owner_email' &&
        e.oldValue &&
        e.newValue !== e.oldValue
      ) {
        resetForAccountChange();
      }
    };
    window.addEventListener('sketch:account-switched', onAccountSwitched);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('sketch:account-switched', onAccountSwitched);
      window.removeEventListener('storage', onStorage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTemplateId]);

  // M6: published template overrides merge into the Studio meta +
  // picker (hidden templates leave the picker; the current selection
  // stays even if hidden so an open draft never breaks).
  const templateOverrides = useTemplateOverrides();
  const baseMeta: StudioTemplateMeta =
    STUDIO_TEMPLATES.find((t) => t.id === selectedTemplateId) || STUDIO_TEMPLATES.find((t) => t.id === 'kaira-fashion') || STUDIO_TEMPLATES[0];
  const meta: StudioTemplateMeta = applyOverrideToMeta(baseMeta, getTemplateOverride(baseMeta.id));
  // Phase 1 Dual-Tier: Special templates get Curated Customization in
  // the Studio — layout/typography/spacing/animation are locked art
  // direction; only identity/copy/images/accent/products/contact (and
  // colour polarity + store language) stay editable. Panels/controls
  // below hide on isSpecial and the writers early-return as defense in
  // depth. Existing locked values in the draft are NOT deleted here —
  // sanitize/stamp strips them at save/order time.
  const isSpecial = isSpecialTemplate(selectedTemplateId);
  // 2026-12-18 streetwear trio: layout stays locked, but font +
  // inline word styling open in Studio (server strip mirrors this).
  const fontHighlightOpen = isFontHighlightOpenSpecialTemplate(selectedTemplateId);

  // The scheme overrides the template's own colours in the preview:
  // accent (also written into storeConfig) + light/dark tone
  // (bgPage / cardBg / textColor). The template's hero/card layout and
  // font stay untouched.
  const activeScheme = getColorScheme(selectedSchemeId);
  // Colour mode (dark/light toggle): applied AFTER the scheme tone, so
  // the toggle flips whichever palette is showing (template native or
  // scheme) into accent-tinted opposite surfaces; deriveSafePalette in
  // the preview then guarantees the same contrast floors as the live
  // store, which runs the identical applyColorMode on the same inputs.
  // Mode absent/same-as-native -> palette unchanged.
  const previewMeta: StudioTemplateMeta = useMemo(() => {
    const base: StudioTemplateMeta = activeScheme
      ? {
          ...meta,
          accentColor: activeScheme.accent,
          bgPage: activeScheme.bgPage,
          cardBg: activeScheme.cardBg,
          textColor: activeScheme.textColor,
          dark: activeScheme.dark,
        }
      : meta;
    const tone = applyColorMode(
      {
        accent: storeConfig.accentColor ?? base.accentColor,
        bgPage: base.bgPage,
        cardBg: base.cardBg,
        textColor: base.textColor,
      },
      storeConfig.colorMode,
    );
    return { ...base, accentColor: storeConfig.accentColor ?? base.accentColor, bgPage: tone.bgPage, cardBg: tone.cardBg, textColor: tone.textColor, dark: tone.dark };
  }, [activeScheme, meta, storeConfig.accentColor, storeConfig.colorMode]);
  // Effective mode for the toggle UI: explicit pick, else the tone
  // currently showing (scheme tone wins over template native).
  const effectiveColorMode: ColorMode = resolveColorMode(
    { bgPage: (activeScheme ?? meta).bgPage },
    storeConfig.colorMode,
  );
  const setColorMode = (mode: ColorMode) => {
    playClick();
    setStoreConfig((p) => ({ ...p, colorMode: mode }));
    focusPreview('top');
  };

  const applyColorScheme = (id: string | null) => {
    if (isSpecial) return; // Curated: schemes locked on Special templates
    playClick();
    const scheme = getColorScheme(id);
    setSelectedSchemeId(scheme ? scheme.id : null);
    // The scheme id is stamped into the config itself (next to the accent)
    // so it survives the whole path: draft -> order -> approval -> live store.
    setStoreConfig((p) => ({
      ...p,
      accentColor: scheme ? scheme.accent : meta.accentColor,
      colorSchemeId: scheme ? scheme.id : undefined,
      // Picking a scheme resets the dark/light flip to the scheme's
      // (or template's) native tone, stamped EXPLICITLY: `undefined`
      // is dropped by the draft JSON round-trip and the merge guard
      // then resurrects the live store's old flipped mode.
      colorMode: (scheme ? scheme.dark : meta.dark) ? 'dark' : 'light',
    }));
  };

  // Item 7 — "Sketch Order style": one click applies the site's own
  // style (colour scheme + accent + font + layout preset) to ANY
  // template's draft, so the preview updates immediately. The tokens
  // come from the runtime lookup above; absent template -> no-op.
  const sketchTokens = sketchOrderStyleTokens();
  const applySketchOrderStyle = () => {
    if (isSpecial) return; // Curated: style preset locked on Special templates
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
      colorMode: getColorScheme(tokens.colorSchemeId)?.dark ? 'dark' : 'light',
      fontFamily: tokens.fontFamily,
      // Referral lock: the style's layout preset only applies once
      // structure editing is unlocked; colours/font always apply.
      ...(layoutLocked
        ? {}
        : { layoutPreset: tokens.layoutPreset, layoutOverrides: undefined }),
    }));
  };

  const [pendingTemplateId, setPendingTemplateId] = useState<TemplateId | null>(null);
  const handleSelectTemplate = (tmplId: TemplateId) => {
    // Re-picking the current template must not wipe every edit.
    if (tmplId === selectedTemplateId) return;
    // STEP3-4: inline copy/image overrides are template-shaped and do
    // not carry over — ask before dropping them (everything else the
    // merchant typed carries, see applyTemplateSwitch).
    const hasOverrides =
      Object.keys(storeConfig.copyOverrides ?? {}).length > 0 ||
      Object.keys(storeConfig.imageOverrides ?? {}).length > 0;
    if (hasOverrides) {
      setPendingTemplateId(tmplId);
      return;
    }
    applyTemplateSwitch(tmplId);
  };
  const applyTemplateSwitch = (tmplId: TemplateId) => {
    playPaperFlip();
    const prev = storeConfig;
    setSelectedTemplateId(tmplId);
    // STEP1 deep link follows the switch (replaceState: the URL is
    // shareable/reloadable for THIS template, Back is not spammed).
    try {
      const params = new URLSearchParams(window.location.search);
      params.delete('template');
      const rest = params.toString();
      window.history.replaceState(
        window.history.state,
        '',
        studioPath(tmplId) + (rest ? `?${rest}` : ''),
      );
    } catch {
      // URL sync is cosmetic; the switch itself already happened.
    }
    const next = buildInitialStoreConfig(tmplId);
    // Carry the merchant's own work across templates (the rail always
    // promised colours/font/layout stay): identity, contact, language,
    // currency, logo and — when they differ from the old template's
    // demo set — products/categories. Demo name/products stay behind.
    const prevMeta = STUDIO_TEMPLATES.find((tmpl) => tmpl.id === selectedTemplateId);
    const prevDefaults = DEFAULT_PRODUCTS_MAP[selectedTemplateId] ?? [];
    const productsCustomized =
      prev.canvasCleared === true ||
      prev.products.length !== prevDefaults.length ||
      prev.products.some((prod, i) => {
        const d = prevDefaults[i];
        return !d || prod.id !== d.id || prod.name !== d.name || prod.price !== d.price;
      });
    if (prev.storeName.trim() && prev.storeName !== prevMeta?.name && prev.storeName !== pickerTemplateName(prevMeta?.nameEn ?? '')) {
      next.storeName = prev.storeName;
    }
    if (prev.tagline.trim() && prev.canvasCleared) next.tagline = prev.tagline;
    if (prev.whatsappNumber && prev.whatsappNumber !== '01012345678') next.whatsappNumber = prev.whatsappNumber;
    if (prev.customDomain) next.customDomain = prev.customDomain;
    if (prev.governorate) next.governorate = prev.governorate;
    next.currency = prev.currency || next.currency;
    next.storeLanguage = prev.storeLanguage;
    next.canvasCleared = prev.canvasCleared;
    if (prev.images?.logo) next.images = { ...(next.images ?? {}), logo: prev.images.logo };
    if (productsCustomized) {
      next.products = prev.products;
      next.categories = prev.categories;
      next.deletedProductIds = prev.deletedProductIds;
    }
    if (prev.merchantSettings) next.merchantSettings = prev.merchantSettings;
    // Design choices carry to flexible templates; Specials keep their
    // locked art direction (accent/language/products still carry).
    if (!isSpecialTemplate(tmplId)) {
      if (prev.fontFamily) next.fontFamily = prev.fontFamily;
      if (prev.layoutPreset) next.layoutPreset = prev.layoutPreset;
      if (prev.layoutOverrides) next.layoutOverrides = prev.layoutOverrides;
      if (prev.motionEffects) next.motionEffects = prev.motionEffects;
      if (prev.buttonStyle) next.buttonStyle = prev.buttonStyle;
      if (prev.backgroundStyle) next.backgroundStyle = prev.backgroundStyle;
      if (prev.sections) next.sections = prev.sections;
      if (prev.sectionOrder) next.sectionOrder = prev.sectionOrder;
    } else if (prev.accentColor) {
      next.accentColor = prev.accentColor;
    }
    // A picked scheme survives a template switch: it restyles the new
    // template too (its accent overrides the new template's own accent).
    const scheme = getColorScheme(selectedSchemeId);
    if (scheme) {
      next.accentColor = scheme.accent;
      next.colorSchemeId = scheme.id;
      // Scheme tone wins over the new template's stamped native mode
      // (explicit, like applyColorScheme — never `undefined`).
      next.colorMode = scheme.dark ? 'dark' : 'light';
    }
    setStoreConfig(next);
    // The new template's stamped font (override) or its own display
    // font applies; a previously picked font does not carry over.
    setFontTouched(!!next.fontFamily);
    setCart([]);
    setSelectedCategory(t('studio.026'));
    setScreen('home');
    setExpandedId(null);
    setLivePreview(false);
  };

  const handleToggleSection = (key: StoreSectionKey) => {
    if (isSpecial) return; // Curated: sections locked on Special templates
    playClick();
    const turningOn = !isSectionOn(storeConfig, key);
    setStoreConfig((prev) => ({
      ...prev,
      // isSectionOn treats a missing key as ON; negating the raw
      // undefined made the first click on an old config a no-op.
      sections: { ...prev.sections, [key]: !isSectionOn(prev, key) },
    }));
    if (turningOn) {
      const target =
        key === 'footer' || key === 'newsletter'
          ? 'footer'
          : key === 'categoriesBar'
            ? 'categories'
            : key === 'bestSellers' || key === 'flashSale'
              ? 'products'
              : key === 'announcementBar'
                ? 'top'
                : 'hero';
      focusPreview(target);
    }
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
    flow: false,
    chrome: false,
    cart: false,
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
    if (isSpecial) return; // Curated: section order locked on Special templates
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
  const setHeroOverride = (key: string, value: string) => {
    setStoreConfig((prev) => {
      const next = { ...(prev.copyOverrides ?? {}) };
      if (value.trim()) next[key] = value;
      else delete next[key];
      return { ...prev, copyOverrides: next };
    });
  };

  // ---- Cart (badge starts at 0 / hidden when empty; each add is exactly +1) ----
  // A line is one product + one size + one colour (B6): the same product
  // in another variant is a separate line, and the pick is stored on the
  // line (selectedSize / selectedColor) so it travels into the order.
  const addToCart = useCallback((p: CustomProduct, size?: string, color?: string) => {
    if (isSoldOut(p)) return; // Module 7: نفذت الكمية never enters the cart
    playCashSound();
    playButtonPop();
    flyToCart();
    const selSize = sanitizeCartSize(p, size ?? p.sizes?.[0], { niche: storeConfig.brandNiche ?? storeConfig.niche, decision: storeConfig.variantDecision, variantsOverride: storeConfig.variantsOverride });
    const selColor = color ?? p.colors?.[0]?.name ?? '';
    setCart((prev) => {
      const found = prev.find((i) => i.id === p.id && i.selectedSize === selSize && i.selectedColor === selColor);
      if (found) return prev.map((i) => (i.id === p.id && i.selectedSize === selSize && i.selectedColor === selColor ? { ...i, quantity: i.quantity + 1 } : i));
      return [...prev, { ...p, quantity: 1, selectedSize: selSize, selectedColor: selColor }];
    });
  }, []);
  const clearCart = useCallback(() => setCart([]), []);
  // Button sounds (Task 7): the storefront sound flag follows the
  // config toggle (default ON); the merchant flips it in the Studio panel.
  useEffect(() => {
    setSoundEnabled(storeConfig.soundsEnabled !== false);
  }, [storeConfig.soundsEnabled]);

  const updateQty = useCallback((index: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((i, idx) => (idx === index ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i))
        .filter((i) => i.quantity > 0),
    );
  }, []);
  const removeFromCart = useCallback((index: number) => {
    setCart((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  // ---- Product add / edit / delete / duplicate (Module 7 pro editor).
  // The form itself lives in ProProductEditor; here we only own which
  // product is being edited and how a saved product lands in the config
  // (a brand-new category created inline joins config.categories so it
  // appears in the storefront pills immediately).
  const [editingId, setEditingId] = useState<string | null>(null);
  // Bumped to remount the editor with a blank draft after each save.
  const [editorNonce, setEditorNonce] = useState(0);
  // Batch A (item 5): visible confirmation after adding a product, so
  // a successful add never reads as "nothing happened".
  const [savedProductName, setSavedProductName] = useState('');

  const resetProductForm = () => {
    setEditingId(null);
    setEditorNonce((n) => n + 1);
  };

  const startEditProduct = (p: CustomProduct) => {
    playClick();
    setEditingId(p.id);
    setEditorNonce((n) => n + 1);
    setOpenSection('products');
    focusPreview('products');
    // The editor sits at the top of the panel; from a long product
    // list the tap looked dead because the form was off-screen.
    window.setTimeout(() => {
      document.querySelector('[data-pro-product-editor]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const saveProduct = (product: CustomProduct, newCategory?: string) => {
    setStoreConfig((prev) => ({
      ...prev,
      categories: [
        ...prev.categories,
        ...[newCategory, product.category].filter(
          (category): category is string =>
            Boolean(category) && !prev.categories.includes(category as string),
        ),
      ],
      products: prev.products.some((p) => p.id === product.id)
        ? prev.products.map((p) => (p.id === product.id ? product : p))
        : [product, ...prev.products],
    }));
    if (!editingId) { playCashSound(); setSavedProductName(product.name); }
    // A saved product must be visible immediately: clear any stale
    // category/search filter that would hide it from the preview.
    setSelectedCategory(t('studio.026'));
    setPreviewSearchQuery('');
    setScreen('home');
    resetProductForm();
  };

  // One-click duplicate: deep copy (variants/gallery included) with a
  // fresh id and a "(نسخة)" name suffix, inserted right after the source.
  const duplicateProduct = (source: CustomProduct) => {
    playClick();
    const copy: CustomProduct = {
      ...JSON.parse(JSON.stringify(source)),
      id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: `${source.name} ${t('editor.copySuffix')}`,
    };
    setStoreConfig((prev) => {
      const idx = prev.products.findIndex((p) => p.id === source.id);
      const products = [...prev.products];
      products.splice(idx >= 0 ? idx + 1 : 0, 0, copy);
      return {
        ...prev,
        categories: prev.categories.includes(copy.category)
          ? prev.categories
          : [...prev.categories, copy.category],
        products,
      };
    });
    resetProductForm();
  };

  const [deletedProduct, setDeletedProduct] = useState<{ product: CustomProduct; index: number } | null>(null);
  const deleteProduct = (id: string) => {
    playClick();
    const index = storeConfig.products.findIndex((prod) => prod.id === id);
    if (index >= 0) setDeletedProduct({ product: storeConfig.products[index], index });
    // Tombstone the id so a Studio <-> portal merge never resurrects a
    // product deleted here (see mergeStoreConfigs in storePersistence.ts).
    setStoreConfig((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== id),
      deletedProductIds: [...(prev.deletedProductIds ?? []), id],
    }));
    setCart((prev) => prev.filter((i) => i.id !== id));
    setSelectedCategory(t('studio.026'));
    setPreviewSearchQuery('');
    if (editingId === id) resetProductForm();
  };
  const undoDeleteProduct = () => {
    if (!deletedProduct) return;
    playClick();
    const { product, index } = deletedProduct;
    setStoreConfig((prev) => {
      if (prev.products.some((prod) => prod.id === product.id)) return prev;
      const products = [...prev.products];
      products.splice(Math.min(index, products.length), 0, product);
      return {
        ...prev,
        products,
        deletedProductIds: (prev.deletedProductIds ?? []).filter((x) => x !== product.id),
      };
    });
    setDeletedProduct(null);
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
  // Fix 8: discrete scale steps only (1 / 0.95 / 0.9 / 0.85) — no
  // floating-point scale recalc per resize/scroll frame, and the
  // wrapper dims below are rounded to integers.
  // FIX14: clean reusable previewDevice scaling — fitScale is exactly
  // stage/virtual (ResizeObserver-measured column / device width),
  // capped at 1. No 0.85 floor: a desktop preview on a 393px phone
  // scales the full 1280 canvas down instead of overflowing/clipping.
  // M1 unified: same previewDevice model as demo/modal/live-preview —
  // isMobileView strictly from the chosen mode, fitScale stage/virtual.
  const previewDevice = previewDeviceForViewport(viewportMode, previewColWidth);
  const previewScale = previewDevice.fitScale;
  // Mobile Studio split-screen: a scaled 1280 desktop canvas at 393px
  // is ~0.29x, so grow the canvas height until the miniature fills
  // the pinned preview pane EXACTLY (measured stage height / scale,
  // minus the 28px browser chrome) — the storefront then scrolls
  // inside the frame only, never the pane around it. Before the
  // stage is measured, fall back to a ~46dvh miniature. Desktop
  // Studio keeps the exact 760/620 heights.
  const effectiveFrameHeight =
    isNarrow && viewportMode !== 'mobile' && previewScale > 0
      ? previewColHeight > 0
        ? Math.min(3400, Math.max(320, Math.round(previewColHeight / previewScale) - 28))
        : Math.min(2600, Math.round(400 / previewScale))
      : previewFrameHeight;

  // ---- iPhone 13 frame (mobile mode, Item D) ----
  // True device size: 390×844 points. The phone renders 1:1 — NO
  // `transform: scale()` downscale, ever (see the pixelation note that
  // used to live here: the old code scaled the whole phone to fit the
  // available viewport height, typically ~0.75 on a laptop, and the
  // browser rasterized the 390px subtree at the scaled size, so every
  // glyph and image went soft).
  // The frame itself is the shared Realistic3DIPhoneFrame (variant
  // "studio", Worker C 2026-12-12) — machined chassis + bezel +
  // contained side buttons + 44px status bar (9:41) + notch +
  // scrollable screen + home indicator + pointer tilt/glare. Its
  // 44px status bar replaces the old manual safe-area (paddingTop: 30
  // on the scroll container), so there is no double gap. The old ±2px
  // side buttons made the body 2px wider than the viewport
  // (scrollWidth 392 vs 390); the frame's buttons are contained.
  // A 1:1 phone is 844px tall, so on a short viewport it is taller
  // than the screen: that is handled by layout, not by shrinking —
  // the preview column is sticky with its own scroll (see below), the
  // phone wrapper caps at 50vh with its own scroll below lg, and the
  // storefront itself still scrolls inside the frame's screen region.
  // It is never shrunk.
  // (Image note, kept: `?w=600` is NOT ~1.5x the hero — on a DPR-3
  // phone the ~317 CSS px hero is ~951 device px, so a 600px source
  // is upscaled ~1.6x, worse with the Ken Burns 1.08x zoom, and a pale
  // low-contrast photo reads washed-out in the 16/7 strip whatever its
  // resolution. Hero images that need to read on phones should be
  // served wider — Sitra's is now w=1200 — and carry subject matter
  // across the full frame height.)
  const PHONE_W = 390;
  const PHONE_H = 844;
  // Screen inset of the shared frame inside the 390×844 box: 5px
  // gutter + 3px chassis + 8px bezel, so the screen starts exactly
  // 16px in from each side and 11px (3+8) from the top and bottom.
  // The layout chrome below is positioned against this inset so it
  // lands flush on the screen, not over the bezel.

  // Fix 8: stable props object so the memoised centre preview only
  // re-renders when the store/preview state actually changes — not on
  // sidebar accordion toggles or scroll-driven parent renders.
  const previewProps = useMemo(
    () => ({
      config: storeConfig,
      meta: previewMeta,
      // Live parity: TenantLiveStore renders config.fontFamily ??
      // template font, so the preview must too — a stamped font the
      // picker state doesn't know about (override/portal/Sketch style)
      // still previews exactly as it will ship.
      fontFamily: storeConfig.fontFamily ?? (fontTouched ? FONT_FAMILIES[selectedFont] : meta.fontFamily),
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
      searchOpen: previewSearchOpen,
      searchQuery: previewSearchQuery,
      onSearchOpenChange: setPreviewSearchOpen,
      onSearchQueryChange: setPreviewSearchQuery,
      onClearCart: clearCart,
      onStoreLanguageChange: (next: StoreLanguage) => {
        playClick();
        setStoreConfig((p) => ({ ...p, storeLanguage: next }));
      },
      onInlineCopy: (copyOverrides: Record<string, string>) => setStoreConfig((prev) => ({ ...prev, copyOverrides })),
      onInlineImage: (imageOverrides: Record<string, string>) => setStoreConfig((prev) => ({ ...prev, imageOverrides })),
      widePreview: viewportMode === 'desktop',
      variantTick: JSON.stringify([storeConfig.colorSchemeId, storeConfig.colorMode, storeConfig.fontFamily, storeConfig.layoutPreset, storeConfig.layoutOverrides, storeConfig.buttonStyle, storeConfig.storeLanguage, storeConfig.heroArchetype, storeConfig.backgroundStyle, storeConfig.backgroundIntensity]),
    }),
    [storeConfig, previewMeta, fontTouched, selectedFont, meta.fontFamily, cart, addToCart, updateQty, removeFromCart, screen, selectedCategory, expandedId, previewSearchOpen, previewSearchQuery, clearCart, viewportMode],
  );

  // Resolved layout axes of the store being previewed, for the
  // parent-owned PreviewChromeNew (bottom bar / floating pill) and
  // the layout chooser below. resolveStoreLayout applies the chosen
  // preset + overrides, so the preview updates live as they change.
  // Phase 5: the chrome keys off the RAW cart value (one style per
  // value — see BOTTOM_BAR_STYLE_FOR_CART), not the normalized base.
  const previewAxes = resolveStoreLayout(storeConfig, previewMeta.id);
  const activePresetId =
    storeConfig.layoutPreset && layoutPresetById(storeConfig.layoutPreset)
      ? storeConfig.layoutPreset
      : storeLayoutFor(selectedTemplateId);
  // STEP 4: picker names live in the full preset tables (already
  // imported for the chooser); layoutPresetById is axes-only lite.
  const activePreset =
    LAYOUT_PRESETS.find((p) => p.id === activePresetId) ??
    PARADIGM_PRESETS.find((p) => p.id === activePresetId);
  // Hero archetype shown in the preview: merchant pick, else template default.
  const activeHeroArchetype = normalizeHeroArchetype(storeConfig.heroArchetype) ?? heroArchetypeForTemplate(selectedTemplateId);
  // Paradigm templates own their whole viewport (see StorefrontPreview):
  // section toggles / layout axes / hero-banner images do not reshape
  // them, in preview or live. The panels say so instead of offering
  // controls that silently do nothing on these templates.
  const paradigmFeatures = getTemplateFeatures(selectedTemplateId);
  const isParadigmTemplate = !!(
    paradigmFeatures?.accordionBlinds || paradigmFeatures?.dualTrack ||
    paradigmFeatures?.galleryDock || paradigmFeatures?.archiveTable ||
    paradigmFeatures?.studioOS || paradigmFeatures?.studioOSLight ||
    paradigmFeatures?.spatialCanvas || paradigmFeatures?.dispenserBox ||
    paradigmFeatures?.ritualConcierge || paradigmFeatures?.proofStage ||
    paradigmFeatures?.runwayRail || paradigmFeatures?.cardDeck ||
    paradigmFeatures?.lookbookSpread || paradigmFeatures?.milestoneTrack ||
    paradigmFeatures?.stackTimeline || paradigmFeatures?.bentoGrid ||
    paradigmFeatures?.broadsheet || paradigmFeatures?.filmstrip ||
    paradigmFeatures?.luggageChapters || paradigmFeatures?.vsDuel ||
    paradigmFeatures?.kineticRibbons || paradigmFeatures?.monolithConfigurator ||
    paradigmFeatures?.infernoPizza || paradigmFeatures?.monolithDrop ||
    paradigmFeatures?.atelierCouture || paradigmFeatures?.strideKinetic ||
    paradigmFeatures?.nexusBlueprint || paradigmFeatures?.aetherGlass ||
    paradigmFeatures?.chronoVault || paradigmFeatures?.voidRaw ||
    paradigmFeatures?.kutlaStudio || paradigmFeatures?.noiseStreet
  );
  const paradigmNotice = isParadigmTemplate && !isSpecial ? (
    <p className="text-[11px] font-bold leading-relaxed rounded-xl border-2 border-dashed border-[#D9722B]/60 bg-[#D9722B]/10 px-3 py-2">
      {lang === 'ar'
        ? 'القالب ده له هيكل خاص ثابت — الأقسام والهيكل وصور الهيرو/البانر مش هتغيّر شكله. الألوان والخط والمنتجات والاسم بتتطبق عادي.'
        : 'This template has a fixed signature structure — sections, layout and hero/banner images will not reshape it. Colours, font, products and name still apply.'}
    </p>
  ) : null;
  // Curated Customization notice (Special tier): same dashed-orange
  // family as paradigmNotice but solid-bordered with a premium label
  // row, so the two locks never read as the same thing. Text inherits
  // the Studio chrome colour (dark-safe); the label stays English per
  // the tier name, the explanation follows the Studio language.
  // Compact (2026-12-23): one label row + one short line — the old
  // tall orange box ate the top of the mobile controls column. The
  // lock semantics are unchanged, just said in fewer words.
  const specialNotice = isSpecial ? (
    <div
      data-studio-special-notice
      className="rounded-xl border-2 border-[#D9722B] bg-[#D9722B]/10 px-2.5 py-2"
    >
      <p className="flex items-center gap-1.5 text-[11px] font-black tracking-wide text-[#C2410C]">
        <Flame className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} />
        <span dir="ltr">Special Templates</span>
      </p>
      <p className="mt-0.5 text-[11px] font-bold leading-snug">
        {fontHighlightOpen
          ? (lang === 'ar'
            ? 'الهيكل والحركة مقفولة كإخراج فني — عدّل الهوية والنصوص والصور ولون التمييز والخط وتنسيق الكلمات والمنتجات والتواصل.'
            : 'Layout, spacing and animation are locked — edit brand, copy, images, accent, font, word styling, products and contact details.')
          : (lang === 'ar'
            ? 'الهيكل والخطوط والحركة مقفولة كإخراج فني — عدّل الهوية والنصوص والصور ولون التمييز والمنتجات والتواصل.'
            : 'Layout, typography, spacing and animation are locked — edit brand, copy, images, accent, products and contact details only.')}
      </p>
    </div>
  ) : null;
  // Item 7 — is the draft already wearing the Sketch Order style?
  // (Used for the preset button's active ring.)
  const sketchStyleActive = !!sketchTokens &&
    storeConfig.accentColor === sketchTokens.accentColor &&
    (storeConfig.fontFamily ?? (fontTouched ? FONT_FAMILIES[selectedFont] : meta.fontFamily)) === sketchTokens.fontFamily &&
    activePresetId === sketchTokens.layoutPreset &&
    (sketchTokens.colorSchemeId === undefined || storeConfig.colorSchemeId === sketchTokens.colorSchemeId);
  const customLayout = isCustomLayout(storeConfig);
  const presetNameFor = (p: LayoutPreset) => (lang === 'ar' ? p.name : p.nameEn);
  const previewCartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const previewCartTotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const previewChromeProps = {
    suppressed: isParadigmTemplate,
    cart: previewAxes.cart,
    cartCount: previewCartCount,
    cartTotal: previewCartTotal,
    currency: storeCurrencyLabel(storeConfig.currency, resolveStoreLanguage(storeConfig)),
    screen,
    showFloatingCart: isSectionOn(storeConfig, 'floatingCart'),
    onNavigate: setScreen,
    onSearch: () => { setScreen('home'); setPreviewSearchOpen(true); },
    accent: storeConfig.accentColor,
    cardBg: previewMeta.cardBg,
    textColor: previewMeta.textColor,
    dark: previewMeta.dark,
  };

  // ---- Layout chooser + customizer (writes layoutPreset /
  // layoutOverrides into storeConfig; the draft autosave persists them
  // wholesale and resolveStoreLayout applies them to the preview). ----
  const selectLayoutPreset = (id: string) => {
    if (layoutLocked || isSpecial) return;
    playClick();
    setStoreConfig((p) => ({ ...p, layoutPreset: id, layoutOverrides: undefined }));
    focusPreview('top');
  };
  const setLayoutAxis = <K extends keyof LayoutAxes>(axis: K, value: LayoutAxes[K]) => {
    if (layoutLocked || isSpecial) return;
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
    if (layoutLocked || isSpecial) return;
    playClick();
    setStoreConfig((p) => ({ ...p, layoutOverrides: undefined }));
  };

  // ---- Motion effects (Module 2): writes config.motionEffects; the draft
  // autosave persists it wholesale and it travels order -> approval ->
  // live store like layoutPreset. Undefined (old draft) reads as the
  // balanced default; the first toggle/preset stamps an explicit list. ----
  const MOTION_FX_ICONS: Partial<Record<MotionEffectId, React.ReactNode>> = {
    'bento-border-beam': <Frame className="h-4 w-4" strokeWidth={1.75} />,
    'kinetic-scroll-skew': <Wind className="h-4 w-4" strokeWidth={1.75} />,
    'clip-path-image-wipe': <Scissors className="h-4 w-4" strokeWidth={1.75} />,
    'split-word-blur-reveal': <Type className="h-4 w-4" strokeWidth={1.75} />,
    'ambient-mesh-aurora': <Waves className="h-4 w-4" strokeWidth={1.75} />,
    'elastic-cart-drawer': <ShoppingCart className="h-4 w-4" strokeWidth={1.75} />,
    'hover-product-angle-swap': <Repeat className="h-4 w-4" strokeWidth={1.75} />,
    'price-number-roll': <Hash className="h-4 w-4" strokeWidth={1.75} />,
    'checkout-celebration-burst': <PartyPopper className="h-4 w-4" strokeWidth={1.75} />,
    'adaptive-accent-backdrop': <Droplets className="h-4 w-4" strokeWidth={1.75} />,
  };
  const MOTION_PRESET_ICONS: Record<string, React.ReactNode> = {
    calm: <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />,
    balanced: <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />,
    creative: <Wand2 className="h-3.5 w-3.5" strokeWidth={1.75} />,
    all: <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.75} />,
    off: <Zap className="h-3.5 w-3.5" strokeWidth={1.75} />,
  };
  const activeMotionEffects = resolveMotionEffects(storeConfig);
  const activeMotionPreset = motionPresetFor(activeMotionEffects);
  const toggleMotionEffect = (id: MotionEffectId) => {
    if (isSpecial) return; // Curated: motion locked on Special templates
    playClick();
    setStoreConfig((p) => {
      const current = resolveMotionEffects(p);
      const next = current.includes(id)
        ? current.filter((x) => x !== id)
        : MOTION_EFFECTS.map((fx) => fx.id).filter(
            (x) => x === id || current.includes(x),
          );
      return { ...p, motionEffects: next };
    });
    // Immediate preview feedback for the effect just switched on.
    window.setTimeout(
      () => window.dispatchEvent(new CustomEvent('sketch-fx-try', { detail: { id } })),
      90,
    );
  };
  const applyMotionPreset = (effects: readonly MotionEffectId[]) => {
    if (isSpecial) return; // Curated: motion locked on Special templates
    playClick();
    setStoreConfig((p) => ({ ...p, motionEffects: [...effects] }));
  };
  // EffectDemoPlayer (Module 4): clicking an effect card (or its عرض
  // pill) opens the floating mini-video demo; the toggle switch toggles
  // immediately without opening. Fixed-position player, so the Studio
  // columns never shift (zero jitter).
  const [demoEffectId, setDemoEffectId] = useState<MotionEffectId | null>(null);
  const openEffectDemo = (id: MotionEffectId) => {
    playClick();
    setDemoEffectId(id);
    // Also micro-trigger the effect in the live preview when active.
    window.dispatchEvent(new CustomEvent('sketch-fx-try', { detail: { id } }));
  };
  const nextEffectDemo = () => {
    setDemoEffectId((cur) => {
      const idx = MOTION_EFFECTS.findIndex((fx) => fx.id === cur);
      return MOTION_EFFECTS[(idx + 1) % MOTION_EFFECTS.length].id;
    });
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

  // Module 7: Studio top-bar controls wear the unified compact token
  // (.sketch-btn-sm — 1.75px ink, organic radius, 3px hard shadow,
  // same family as .sketch-nav-ctrl). min-h overridden to 36px so
  // the 56px top bar keeps its rhythm; white fill kept in both
  // studio themes (studio dark is independent of site dark).
  const topBtn =
    'sketch-btn-sm shrink-0 flex min-h-11 items-center gap-1.5 px-2.5 py-1 bg-white text-[#0F0F0F] text-xs font-black hover:text-[#C2410C] whitespace-nowrap';

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className={`studio-chrome fx-ambient-bg min-h-screen max-lg:flex max-lg:h-dvh max-lg:min-h-0 max-lg:flex-col max-lg:overflow-hidden lg:flex lg:h-dvh lg:flex-col lg:overflow-hidden ${chromeCls}`}
      style={
        dark
          ? undefined
          : {
              backgroundImage: 'radial-gradient(#0F0F0F14 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }
      }
    >
      {brandPreviewNotice && (
        <div role="status" data-brand-preview-imported className="flex shrink-0 items-center justify-between gap-2 bg-[#C2410C] px-4 py-2 text-sm font-black text-white">
          <span>{brandPreviewNotice}</span>
          <button type="button" aria-label={lang === 'en' ? 'Close' : 'إغلاق'} className="flex h-11 w-11 shrink-0 items-center justify-center" onClick={() => setBrandPreviewNotice(null)}>×</button>
        </div>
      )}
      {/* ------------------------------ Top bar ------------------------------ */}
      <header data-studio-header
        className={`sticky top-0 z-30 h-14 max-h-14 shrink-0 overflow-hidden border-b-2 lg:static lg:h-[48px] ${
          dark ? 'bg-[#111111]/95 border-zinc-700' : 'bg-[#FAF8F5]/95 border-black'
        } backdrop-blur-sm`}
      >
        {/* Mobile Studio toolbar (<1024, 2026-12-23): ONE sticky
            h-14 row of nowrap pills — [back + template] | معاينة |
            امتلكه. Nothing scrolls sideways and nothing wraps: the
            template name truncates, every other pill is shrink-0
            nowrap. Device toggle / حفظ / ؟ live in the
            controls-column strip below the split handle. */}
        <div data-studio-mobile-header className="lg:hidden">
          <div
            data-studio-mobile-toolbar
            className="flex h-14 flex-nowrap items-center gap-1 overflow-hidden px-2"
          >
            <div className="sketch-btn-sm flex h-11 min-w-0 flex-1 items-center overflow-hidden bg-white p-0 text-[#0F0F0F]">
              <button
                type="button"
                data-studio-mobile-back
                onClick={() => {
                  playClick();
                  onBackToHome();
                }}
                className="flex h-11 w-11 shrink-0 items-center justify-center"
                title={t('studio.080')}
                aria-label={t('hero.003')}
              >
                <ArrowRight className={`h-4 w-4 ${lang === 'en' ? 'rotate-180' : ''}`} />
              </button>
              <span aria-hidden="true" className="h-5 w-px shrink-0 bg-black/15" />
              <button
                type="button"
                data-studio-template-pill
                onClick={() => {
                  playClick();
                  setPickerOpen(true);
                }}
                className="flex h-11 min-w-0 flex-1 items-center gap-0.5 px-1.5 text-xs font-black"
                aria-haspopup="dialog"
                title={t('studio.081')}
              >
                
                <span className="min-w-0 flex-1 truncate text-start whitespace-nowrap" dir="ltr">
                  {pickerTemplateName(meta.nameEn)}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
              </button>
            </div>
            <button
              type="button"
              data-studio-mobile-preview
              onClick={() => {
                playClick();
                setScreen('home');
                setLivePreview(true);
              }}
              className="sketch-btn-sm flex h-11 shrink-0 items-center justify-center gap-1 bg-white px-2 text-xs font-black whitespace-nowrap text-[#0F0F0F]"
              title={t('studio.092')}
            >
              <Eye className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">{lang === 'ar' ? 'معاينة' : 'Preview'}</span>
            </button>
            <button
              type="button"
              data-studio-mobile-own
              onClick={() => {
                playClick();
                handleBuy();
              }}
              className="sketch-btn-sm sketch-btn--accent flex h-11 shrink-0 items-center justify-center gap-1 px-2 text-xs font-black whitespace-nowrap"
              title={t('studio.093')}
            >
              <Rocket className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">{lang === 'ar' ? 'امتلكه' : 'Own it'}</span>
            </button>
          </div>
        </div>
        {/* Desktop toolbar (2026-12-23): three zones on ONE nowrap
            line — identity/back | mode/tools | save/preview/own.
            No horizontal scroll, no wrap; selects truncate. */}
        <div data-studio-toolbar="" className="flex h-full flex-nowrap items-center justify-between gap-3 overflow-hidden px-3 max-lg:hidden">
          <div data-studio-toolbar-zone="identity" className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              playClick();
              onBackToHome();
            }}
            className={topBtn}
            title={t('studio.080')}
          >
            <ArrowRight className={`w-4 h-4 ${lang === 'en' ? 'rotate-180' : ''}`} />
            <span className="hidden min-[1280px]:inline">{t('hero.003')}</span>
          </button>

          <button type="button" data-studio-all-templates onClick={() => { playClick(); setStudioNicheFilter('all'); setPickerOpen(true); }} className={`${topBtn} shrink-0`} aria-haspopup="dialog">{t('categories.all', { count: visibleTemplateCount(STUDIO_TEMPLATES, templateOverrides) })}</button>

          <SketchSelect
            value={selectedTemplateId}
            onChange={(v) => handleSelectTemplate(v as TemplateId)}
            className={`${topBtn} max-w-40 min-w-0 cursor-pointer`}
            wrapperClassName="w-auto min-w-0 shrink"
            theme="light"
            title={t('studio.081')}
            aria-label={t('studio.081')}
            options={(() => {
              const filtered = STUDIO_TEMPLATES.filter(
                (tmpl) =>
                  isTemplateVisible(tmpl.id, templateOverrides) &&
                  (studioNicheFilter === 'all' ||
                    (templateOverrides.get(tmpl.id)?.layoutConfig?.nicheId ??
                      storeNicheForTemplate(TEMPLATE_NICHES_MAP[tmpl.id], tmpl.category, tmpl.id)) ===
                      studioNicheFilter),
              );
              const current = STUDIO_TEMPLATES.find((tmpl) => tmpl.id === selectedTemplateId);
              const visible =
                filtered.some((tmpl) => tmpl.id === selectedTemplateId) || !current
                  ? filtered
                  : [current, ...filtered];
              return visible.map((tmpl) => ({
                value: tmpl.id,
                label:
                  templateOverrides.get(tmpl.id)?.layoutConfig?.displayNameEn ??
                  pickerTemplateName(tmpl.nameEn),
              }));
            })()}
          />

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
              <span className="hidden min-[1440px]:inline">{t('studio.149')}</span>
            </button>
          )}

          </div>
          <div data-studio-toolbar-zone="tools" className="flex shrink-0 items-center gap-2">
          <div
            className="sketch-seg-frame flex items-center overflow-hidden shrink-0 bg-white"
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
                className={`min-h-11 min-w-11 px-2.5 py-1.5 text-xs font-black flex items-center justify-center gap-1 ${
                  viewportMode === d.id ? 'bg-[#C2410C] text-white' : 'text-[#0F0F0F] hover:bg-zinc-100'
                }`}
                title={d.label}
              >
                {d.icon}
                <span className="hidden min-[1280px]:inline">{d.label}</span>
              </button>
            ))}
          </div>


          {/* Help affordance (Kareem 2026-12-18): the in-preview «؟»
              disappeared on PC (scaled/clipped frame), so the top
              bar carries a permanent visible help button. */}
          <span data-studio-lang-chip className="hidden shrink-0 items-center gap-1 rounded-full border border-black/20 px-2.5 py-1 text-[10px] font-black whitespace-nowrap min-[1440px]:inline-flex" title={lang === 'en' ? 'Platform language vs the language your customers see in the store' : 'لغة المنصة مقابل لغة المتجر اللي العميل هيشوفها'}>
            {lang === 'en' ? 'Platform: English' : 'المنصة: عربي'}
            <span aria-hidden="true" className="opacity-40">•</span>
            {lang === 'en' ? `Store: ${resolveStoreLanguage(storeConfig) === 'en' ? 'English' : 'Arabic'}` : `المتجر: ${resolveStoreLanguage(storeConfig) === 'en' ? 'English' : 'عربي'}`}
          </span>
          <SmartTooltip label={lang === 'en' ? 'How to edit: tap any text, long-press any image' : 'طريقة التعديل: دوس على أي نص، ودوسة مطولة على أي صورة'}>
          <button
            type="button"
            data-studio-help
            onClick={() => { playClick(); window.dispatchEvent(new Event(INLINE_HELP_EVENT)); }}
            className={topBtn}
            aria-label={lang === 'en' ? 'How to edit' : 'طريقة التعديل'}
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-black text-[13px] font-black text-white">{lang === 'en' ? '?' : '؟'}</span>
          </button>
          </SmartTooltip>
          </div>
          <div data-studio-toolbar-zone="actions" className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => saveStudioDraft(true)}
            className={
              saveFlash
                ? 'sketch-btn-sm shrink-0 flex min-h-11 items-center gap-1.5 px-2.5 py-1 border-emerald-500 bg-emerald-500 text-white text-xs font-black whitespace-nowrap'
                : topBtn
            }
            title={t('studio.089')}
          >
            {saveFlash ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{saveFlash ? t('studio.090') : t('studio.091')}</span>
            {lastSavedAt && !saveFlash && (
              <span className="hidden min-[1440px]:inline opacity-60 text-[11px]">{t('studio.189', { time: lastSavedAt })}</span>
            )}
          </button>

          <span
            data-autosave-indicator
            data-studio-save-status={autosaveState}
            data-autosave-state={autosaveState}
            aria-live="polite"
            className={`shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-black whitespace-nowrap ${autosaveState === 'error' ? 'border-red-300 text-red-600' : autosaveState === 'saved' ? 'border-emerald-300 text-emerald-700' : 'border-black/15 opacity-70'} ${'hidden md:inline-flex'}`}
          >
            {autosaveState === 'saving'
              ? lang === 'en' ? 'Saving…' : 'جار الحفظ…'
              : autosaveState === 'error'
                ? lang === 'en' ? 'Save failed' : 'الحفظ فشل'
                : autosaveState === 'saved'
                  ? lang === 'en' ? 'Saved' : 'تم الحفظ'
                  : lang === 'en' ? 'Autosave on' : 'حفظ تلقائي'}
            {autosaveState === 'saved' && lastSavedAt && (
              <span className="hidden lg:inline">{lastSavedAt}</span>
            )}
          </span>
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
              handleBuy();
            }}
            className="sketch-btn-sm sketch-btn--accent shrink-0 flex min-h-11 items-center gap-1.5 px-2.5 py-1 text-xs font-black whitespace-nowrap"
            title={t('studio.093')}
          >
            <Rocket className="w-4 h-4" />
            <span>{t('studio.151')}</span>
          </button>
          </div>
        </div>
      </header>


      {/* ------------------------------ Main ------------------------------ */}
      {/* Desktop mode: single column — the preview takes the full main
      width and the controls panel drops below it. Other modes keep the
      side-by-side layout (preview + sticky panel + context rail). */}
      {/* Fix 8 shell (≥1024): locked h-dvh column — 56px top bar,
          then grid [controls 340 | stage 1fr | summary 260] with each
          column scrolling independently (RTL: first track renders on
          the right = controls, last on the left = summary). */}
      <main className={`relative mx-auto flex w-full max-w-[1680px] flex-col items-start gap-4 px-3 py-4 sm:px-4 max-lg:min-h-0 max-lg:flex-1 max-lg:items-stretch max-lg:gap-0 max-lg:overflow-hidden max-lg:px-0 max-lg:py-0 lg:mx-0 lg:grid lg:min-h-0 lg:max-w-none lg:flex-1 lg:gap-0 lg:overflow-hidden lg:px-0 lg:py-0 ${sideHidden ? 'lg:grid-cols-[minmax(0,1fr)]' : 'lg:grid-cols-[340px_minmax(0,1fr)_260px]'}`} data-studio-shell data-studio-side-hidden={sideHidden || undefined}>
        {/* Edge toggle (desktop): hide/show both side sections.
            Always reachable from the LEFT edge, preview expands. */}
        <button
          type="button"
          data-studio-side-toggle
          aria-expanded={!sideHidden}
          aria-label={lang === 'en' ? (sideHidden ? 'Show side panels' : 'Hide side panels') : (sideHidden ? 'إظهار الأقسام الجانبية' : 'إخفاء الأقسام الجانبية')}
          title={lang === 'en' ? (sideHidden ? 'Show side panels' : 'Hide side panels') : (sideHidden ? 'إظهار الأقسام الجانبية' : 'إخفاء الأقسام الجانبية')}
          onClick={() => { playClick(); toggleSideHidden(); }}
          className="absolute left-0 top-1/2 z-40 hidden h-16 w-7 -translate-y-1/2 items-center justify-center rounded-r-xl border-2 border-l-0 border-black bg-[#C2410C] text-white shadow-[2px_2px_0_#000] lg:flex"
        >
          {sideHidden ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
        </button>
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
        <div
          ref={previewColRef}
          data-studio-stage
          data-studio-split-ratio={isNarrow ? splitRatio : undefined}
          style={isNarrow ? { height: `${splitRatio}dvh` } : undefined}
          className={`relative order-1 flex w-full min-w-0 flex-1 flex-col max-lg:flex-none max-lg:shrink-0 max-lg:overflow-hidden lg:order-2 lg:h-full lg:min-h-0 lg:overflow-hidden lg:[contain:layout_paint] ${splitDragging ? '' : 'max-lg:transition-[height] max-lg:duration-300 max-lg:ease-out'}`}
        >
          <div className="flex min-h-0 w-full flex-1 flex-col items-center min-h-0 overflow-y-auto overscroll-contain pb-24 [scrollbar-gutter:stable] lg:py-6 lg:pb-24" data-studio-stage-scroll>
          <div className="mb-0.5 flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-0 self-stretch px-4 max-lg:hidden">
            <p className="text-[11px] font-black leading-tight" style={{ fontFamily: "'Marhey', 'Cairo', sans-serif" }}>{t('studio.190', { name: pickerTemplateName(meta.nameEn) })}</p>
            <p className="text-[11px] font-bold opacity-60">
              {viewportMode === 'mobile' ? t('studio.094') : viewportMode === 'tablet' ? t('studio.095') : t('studio.096')}
            </p>
          </div>
          {viewportMode === 'mobile' && isPhone ? (
            /* Mobile Studio split-screen (<768): NO fake bezel / 9:41
               status bar — the storefront is a full-width card that
               scrolls INSIDE the pinned preview pane (its own scroll,
               independent of the accordions below), exactly like the
               bought store on this phone. The store header sticks to
               the pane top (top-0); the bottom chrome overlays the
               pane bottom as a stage sibling below — never fixed
               over the customization pane. (Attr renamed from
               data-studio-natural-preview: the index.css rules under
               that name pin the header 154px down for the old
               page-scroll layout.) */
            <div data-studio-split-preview className="relative flex min-h-0 w-full flex-1 self-stretch px-3 pb-3 pt-2.5">
              {/* Containing-block trap sized to the split pane: the
                  storefront scrolls in the inner box and its fixed
                  bottom bar (e.g. Monolith lime CTA) pins to the
                  card bottom instead of escaping over the editor
                  below. See .preview-stage-trap in index.css. */}
              <div data-preview-stage-trap="" className="preview-stage-trap relative min-h-0 w-full flex-1 overflow-hidden rounded-[24px] border-2 border-black bg-white shadow-[4px_4px_0_#000]">
                <div className="h-full overflow-y-auto overscroll-contain" data-studio-split-scroll="">
                  <StorefrontPreview {...previewProps} idPrefix="studio" />
                </div>
              </div>
            </div>
          ) : viewportMode === 'mobile' ? (
            /* iPhone device frame (Item D): the shared
            Realistic3DIPhoneFrame at a true 390×844, rendered 1:1,
            never scaled (the old phoneScale downscale is what made
            the preview pixelated). The storefront scrolls inside the
            frame's screen region. The wrapper is exactly the phone's
            real size and the phone is centred with `mx-auto` (NOT flex
            justify-center: with justify-center a horizontally
            overflowing child clips on the left and can't be scrolled
            to; auto margins keep it reachable). Below lg the wrapper
            caps at 50vh with its own vertical scroll, so the phone
            bottom stays reachable on small screens; at lg+ the sticky
            column itself scrolls. The cart chrome renders INSIDE the
            phone box so it sits on the screen, not the bezel. */
            <div
              dir="ltr"
              data-studio-phone-wrap
              // Fix 8 mobile: fixed preview wrapper (shrink-0,
              // layout/style containment) so accordion scrolling below
              // never resizes/jitters the preview. lg: 864px integer
              // (844 phone + 20 glow paint room).
              // M4 (2026-12-13, Codebase footer cut off): mobile wrap is
              // a 560px inner scroll with py-3 paint room — the full
              // 844px iPhone frame scrolls inside it (never clipped by
              // the sticky stage), and the storefront column's
              // pb-[120px] lets footer + seal clear the bottom chrome.
              className="relative w-full shrink-0 overflow-x-auto overflow-y-auto py-3 max-lg:overflow-visible lg:h-[min(780px,calc(100dvh-116px))]"
            >
              <div dir={resolveStoreLanguage(storeConfig) === 'en' ? 'ltr' : 'rtl'} data-studio-phone-native className="relative mx-auto shrink-0 transform-none" style={{ width: PHONE_W, height: PHONE_H, transform: 'none' }}>
                <div
                  className="relative"
                  style={{ width: PHONE_W, height: PHONE_H }}
                >
                  {/* 3D iPhone frame (Worker C, 2026-12-12): the shared
                  Realistic3DIPhoneFrame (variant "studio") owns the
                  chassis + bezel + side buttons + 44px status bar
                  (9:41) + notch + scrollable screen + home indicator.
                  Its 44px status bar replaces the old manual
                  safe-area (paddingTop: 30 on the scroll container), so
                  there is no double gap — the storefront is the frame's
                  children and scrolls inside its screen region. The old
                  ±2px side buttons made the body 2px wider than the
                  viewport (scrollWidth 392 vs 390); the frame's buttons
                  are contained. The frame is sized explicitly (390×844,
                  same as this relative box) — NOT via `absolute inset-0`:
                  the frame's own root carries `relative`, which wins
                  over an `absolute` className in the cascade and would
                  leave the frame content-height (3013px, no internal
                  scroll). statusBarTheme mirrors the template theme,
                  the way the old isDarkTop did. */}
                  {/* No liveNotification trigger exists in Studio (the
                      old frame's prop was never wired here either), so
                      the toast stays unwired. */}
                  <Realistic3DIPhoneFrame
                    variant="studio"
                    finish="graphite-titanium"
                    enable3DTilt={false}
                    statusBarTheme={templateCardTheme(previewMeta).dark ? 'dark' : 'light'}
                    className="h-[844px] w-[390px]"
                  >
                    <StorefrontPreview {...previewProps} idPrefix="studio" />
                  </Realistic3DIPhoneFrame>
                  {/* Phase 5 Modules 1+2 chrome, on the screen: one
                  chrome per cart axis (bottom-bar style or floating
                  pill — PreviewChromeNew decides). The wrapper hugs
                  the frame's 16px screen inset (see PHONE_W/PHONE_H
                  above), so the chrome lands flush on the screen
                  instead of overhanging the bezel; the bar's own
                  mb-3 puts it 12px above the home indicator. */}
                  <div className="absolute bottom-0 left-[16px] z-10" style={{ width: PHONE_W - 32 }}>
                    <PreviewChromeNew {...previewChromeProps} />
                  </div>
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
            <div dir="ltr" data-preview-device={viewportMode} data-preview-scale={previewScale.toFixed(3)} className={`relative w-full shrink-0 overflow-hidden ${viewportMode === 'desktop' ? 'max-lg:[&_button:has(>.lucide-menu)]:hidden' : ''}`} style={{ height: Math.round((effectiveFrameHeight + 28) * previewScale) }}>
              {previewScale < 1 && (
                <span data-scaled-desktop-badge="" className="absolute end-2 top-2 z-20 rounded-full bg-[#0F0F0F] px-2.5 py-1 text-[10px] font-black text-white shadow-lg" dir={lang === 'en' ? 'ltr' : 'rtl'}>
                  {lang === 'en' ? 'Scaled desktop view' : 'عرض ديسكتوب مصغّر'} {Math.round(previewScale * 100)}%
                </span>
              )}
              <div dir="ltr" className="mx-auto" style={{ width: Math.round(deviceWidth * previewScale), height: Math.round((effectiveFrameHeight + 28) * previewScale) }}>
                <div
                  data-preview-stage-trap=""
                  className="border-2 border-black rounded-2xl bg-white overflow-hidden shadow-[4px_4px_0_#000] isolate [contain:layout_paint]"
                  style={{ width: deviceWidth, height: effectiveFrameHeight + 28, transform: `scale(${previewScale})`, transformOrigin: 'top left' }}
                >
                  {/* Browser frame chrome (FIX14) */}
                  <div dir="ltr" className="flex h-7 items-center gap-2 border-b border-black/10 bg-zinc-100 px-3" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
                    <span className="ms-2 flex-1 truncate rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-500">{SITE_HOST}</span>
                  </div>
                  <div data-studio-preview-scroller className="overflow-y-auto overscroll-contain" style={{ height: effectiveFrameHeight }}>
                    <StorefrontPreview {...previewProps} idPrefix="studio" />
                  </div>
                </div>
              </div>
              {/* Phase 5 Modules 1+2 chrome: absolutely positioned over
              the visible frame — a container exactly the frame's visible
              width, centred the same way. One chrome per cart axis
              (PreviewChromeNew decides). Phase 5 Module 5A desktop: the
              wide (1280px) preview hides the bottom bar (mode
              'viewport'); the tablet frame keeps it ('always') — the
              tablet is a mobile device preview even at a 1440 Studio
              viewport. The floating pill (cart 'floating') is unaffected
              — it is the cart trigger, not a bottom bar. */}
              {!(viewportMode === 'desktop' && previewScale < 1) && (
                <div className="absolute bottom-0 left-1/2 z-10 -translate-x-1/2" style={{ width: Math.round(deviceWidth * previewScale) }}>
                  <PreviewChromeNew {...previewChromeProps} mode={viewportMode === 'desktop' ? 'viewport' : 'always'} />
                </div>
              )}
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
          {/* Bottom live-preview hint removed (2026-12-23): it sat
              sliced at the stage's bottom edge; the ؟ help modal and
              the preview itself already say this. */}
          </div>
          {/* Split-screen bottom chrome (<768, mobile mode): pinned to
              the preview pane's bottom edge, above the card. */}
          {viewportMode === 'mobile' && isPhone && (
            <div data-studio-natural-chrome className="absolute inset-x-6 bottom-2 z-30 lg:hidden">
              <PreviewChromeNew {...previewChromeProps} />
            </div>
          )}
        </div>

        {/* Ratio handle (<1024): drag to resize the preview pane
            (snaps to 46/68/30 dvh), tap to cycle the presets. */}
        <div
          data-studio-split-handle
          role="slider"
          tabIndex={0}
          aria-label={lang === 'en' ? 'Preview size' : 'حجم المعاينة'}
          aria-valuemin={30}
          aria-valuemax={68}
          aria-valuenow={splitRatio}
          aria-valuetext={`${splitRatio}%`}
          onPointerDown={onSplitHandlePointerDown}
          onPointerMove={onSplitHandlePointerMove}
          onPointerUp={onSplitHandlePointerUp}
          onPointerCancel={onSplitHandlePointerUp}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              cycleSplitRatio();
            }
          }}
          className={`order-2 flex h-7 shrink-0 cursor-row-resize touch-none select-none items-center justify-center gap-2 border-y-2 lg:hidden ${
            dark ? 'border-zinc-700 bg-[#111111] text-white' : 'border-black/15 bg-[#FAF8F5] text-[#0F0F0F]'
          }`}
        >
          <span aria-hidden="true" className="h-1.5 w-12 rounded-full bg-current opacity-30" />
          <span className="text-[10px] font-black opacity-60">{lang === 'en' ? 'Preview' : 'المعاينة'} {splitRatio}%</span>
        </div>

        {/* Controls (right column ≥1024; accordion list on mobile —
            overflow-anchor none so expanding a panel never jumps). */}
        <div data-studio-controls className={`studio-panel-scroll order-3 w-full min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 pb-24 pt-3 [overflow-anchor:none] lg:order-1 lg:h-full lg:flex-none lg:p-2.5 lg:pb-24 lg:[scrollbar-gutter:stable] ${sideHidden ? 'lg:hidden' : ''}`}>
          {/* Mobile secondary strip (<1024): حفظ / ؟ / device toggle
              re-homed here when the top bar went to 4 pills — same
              handlers, same data hooks, one nowrap row. */}
          <div data-studio-mobile-tools className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 lg:hidden">
            <button
              type="button"
              data-studio-mobile-save
              onClick={() => saveStudioDraft(true)}
              className={
                saveFlash
                  ? 'sketch-btn-sm flex h-11 min-h-11 shrink-0 items-center justify-center gap-1.5 border-emerald-500 bg-emerald-500 px-3 text-xs font-black whitespace-nowrap text-white'
                  : `${topBtn} h-11 justify-center`
              }
              title={t('studio.089')}
            >
              {saveFlash ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              <span className="whitespace-nowrap">{saveFlash ? t('studio.090') : t('studio.091')}</span>
            </button>
            <span
            data-autosave-indicator
            data-studio-save-status={autosaveState}
            data-autosave-state={autosaveState}
            aria-live="polite"
            className={`shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-black whitespace-nowrap ${autosaveState === 'error' ? 'border-red-300 text-red-600' : autosaveState === 'saved' ? 'border-emerald-300 text-emerald-700' : 'border-black/15 opacity-70'} ${'inline-flex'}`}
          >
            {autosaveState === 'saving'
              ? lang === 'en' ? 'Saving…' : 'جار الحفظ…'
              : autosaveState === 'error'
                ? lang === 'en' ? 'Save failed' : 'الحفظ فشل'
                : autosaveState === 'saved'
                  ? lang === 'en' ? 'Saved' : 'تم الحفظ'
                  : lang === 'en' ? 'Autosave' : 'تلقائي'}
            {autosaveState === 'saved' && lastSavedAt && (
              <span className="hidden lg:inline">{lastSavedAt}</span>
            )}
          </span>
            <button
              type="button"
              data-studio-mobile-help
              onClick={() => { playClick(); window.dispatchEvent(new Event(INLINE_HELP_EVENT)); }}
              className={`${topBtn} h-11 justify-center`}
              title={lang === 'en' ? 'How to edit' : 'طريقة التعديل'}
              aria-label={lang === 'en' ? 'How to edit' : 'طريقة التعديل'}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-black text-[13px] font-black text-white">؟</span>
              <span className="whitespace-nowrap">{lang === 'en' ? 'How to edit' : 'طريقة التعديل'}</span>
            </button>
            <button type="button" data-studio-all-templates onClick={() => { playClick(); setStudioNicheFilter('all'); setPickerOpen(true); }} className={`${topBtn} h-11 shrink-0 justify-center whitespace-nowrap`}>{t('categories.all', { count: visibleTemplateCount(STUDIO_TEMPLATES, templateOverrides) })}</button>
            <div
              data-studio-device-toggle
              className="sketch-seg-frame ms-auto flex shrink-0 items-center overflow-hidden bg-white"
              role="group"
              aria-label={t('studio.083')}
            >
              {(
                [
                  { id: 'mobile', label: t('studio.084'), icon: <Smartphone className="w-4 h-4" /> },
                  { id: 'desktop', label: t('studio.086'), icon: <Monitor className="w-4 h-4" /> },
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  data-studio-device={d.id}
                  aria-pressed={viewportMode === d.id}
                  aria-label={d.label}
                  onClick={() => {
                    playClick();
                    setViewportMode(d.id);
                  }}
                  className={`flex h-11 min-h-11 min-w-11 items-center justify-center px-3 text-xs font-black ${
                    viewportMode === d.id ? 'bg-[#C2410C] text-white' : 'text-[#0F0F0F] hover:bg-zinc-100'
                  }`}
                  title={d.label}
                >
                  {d.icon}
                </button>
              ))}
            </div>
          </div>
          {specialNotice}
          <div className="mb-3 rounded-2xl border-2 border-dashed border-black/25 p-3" data-clear-canvas>
            {storeConfig.canvasCleared ? (
              <div className="space-y-2">
                <p className="text-xs font-black">{lang === 'en' ? 'Canvas cleared — write your store name in the Identity section and add your products from scratch.' : 'القالب مفرّغ — اكتب اسم متجرك هنا من قسم الهوية، وضيف منتجاتك على نضيف.'}</p>
                <button type="button" data-clear-add-hero onClick={() => { setOpenSection('images'); window.setTimeout(() => document.querySelector('[data-studio-section="images"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }} className="min-h-11 w-full rounded-xl border border-dashed border-black/30 p-3 text-center text-xs font-bold">{lang === 'en' ? '+ Add a hero image from Store images' : '+ اضغط لإضافة صورة الهيرو من قسم صور المتجر'}</button>
                <button type="button" onClick={() => { setOpenSection('products'); window.setTimeout(() => document.querySelector('[data-pro-product-editor]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }} className="min-h-11 w-full rounded-xl bg-[#C2410C] px-3 text-xs font-black text-white">{lang === 'en' ? '+ Add your first product' : '+ أضف أول منتج في متجرك'}</button>
                <button type="button" data-restore-canvas onClick={restoreCanvas} className="min-h-11 w-full rounded-xl border-2 border-black bg-emerald-600 px-3 text-sm font-black text-white">{lang === 'en' ? 'Restore original content' : 'استعادة المحتوى الأصلي'}</button>
              </div>
            ) : (
              <button type="button" data-clear-canvas-btn onClick={() => setClearModalOpen(true)} className="min-h-11 w-full rounded-xl border-2 border-black px-3 text-xs font-black">
                {lang === 'en' ? 'Clear template (start from scratch)' : 'تفريغ القالب (ابدأ من الصفر)'}
              </button>
            )}
          </div>
          <AccessibleModal open={clearModalOpen} onClose={() => setClearModalOpen(false)} title={lang === 'en' ? 'Clear the demo template content?' : 'تفريغ محتوى القالب التجريبي؟'} closeLabel={lang === 'en' ? 'Close' : 'إغلاق'} dir={lang === 'en' ? 'ltr' : 'rtl'}>
            <div data-studio-clear-dialog className="space-y-3 text-sm font-bold leading-relaxed">
              <p>{lang === 'en' ? 'Only the demo copy, images and products are cleared — the template design and colours stay, so you can add your own data cleanly. You can restore the original content any time with one tap.' : 'هيتم مسح الكلام والصور والمنتجات التجريبية بس — مع الحفاظ على تصميم القالب وألوانه، عشان تضيف بياناتك ومنتجاتك على نضيف. تقدر ترجّع المحتوى الأصلي في أي وقت بضغطة واحدة.'}</p>
              {([
                ['texts', lang === 'en' ? 'Clear demo texts and headings' : 'تفريغ النصوص والعناوين التجريبية'],
                ['images', lang === 'en' ? 'Clear demo images' : 'تفريغ الصور التجريبية'],
                ['products', lang === 'en' ? `Clear demo products (${(storeConfig.products ?? []).length})` : `تفريغ المنتجات التجريبية (${(storeConfig.products ?? []).length} منتج)`],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex min-h-11 cursor-pointer items-center gap-2">
                  <input type="checkbox" className="h-5 w-5 accent-[#D9722B]" checked={clearOpts[key]} onChange={(e) => setClearOpts((p) => ({ ...p, [key]: e.target.checked }))} />
                  {label}
                </label>
              ))}
              <div className="flex gap-2">
                <button type="button" data-clear-canvas-confirm aria-disabled={!clearOpts.texts && !clearOpts.images && !clearOpts.products} onClick={clearCanvas} className={`min-h-11 flex-1 rounded-xl bg-[#C2410C] px-3 font-black text-white ${!clearOpts.texts && !clearOpts.images && !clearOpts.products ? 'opacity-50' : ''}`}>{!clearOpts.texts && !clearOpts.images && !clearOpts.products ? (lang === 'en' ? 'Pick at least one item' : 'اختر عنصرًا واحدًا على الأقل') : (lang === 'en' ? 'Clear template now' : 'تفريغ القالب الآن')}</button>
                <button type="button" onClick={() => setClearModalOpen(false)} className="min-h-11 flex-1 rounded-xl border-2 border-black/30 px-3 font-black">{lang === 'en' ? 'Cancel' : 'إلغاء'}</button>
              </div>
            </div>
          </AccessibleModal>
          <Panel
            title={t('studio.097')}
            icon={<Store className="w-4 h-4" />}
            open={openSection === 'identity'}
            sectionId="identity"
            dark={dark}
            onToggle={() => toggleStudioSection('identity')}
          >
            <Field label={t('studio.098')}>
              <input
                data-store-name-input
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
            {!validateEgyptianPhone(storeConfig.whatsappNumber).ok && (
              <p className="text-[11px] font-bold text-red-500 leading-relaxed">
                {lang === 'ar'
                  ? 'اكتب رقم واتساب حقيقي (01xxxxxxxxx) — الرقم التجريبي مش هيوصل لمتجرك، وهنطلبه منك تاني عند الشراء.'
                  : 'Enter a real WhatsApp number (01xxxxxxxxx) — the placeholder will not reach your store and checkout will ask again.'}
              </p>
            )}
            <div>
              <span className="block text-xs font-black mb-1">{t('studio.153')}</span>
              <ImageUpload
                label={t('studio.101')}
                slot="logo"
                value={storeConfig.images?.logo}
                onChange={(v) => setImages({ logo: v })}
                onClear={() => setImages({ logo: '' })}
                onError={setUploadError}
              />
              <div className="mt-2" data-logo-frame-selector>
                <span className="block text-xs font-black mb-1">{lang === 'en' ? 'Logo frame shape' : 'شكل إطار اللوجو'}</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={lang === 'en' ? 'Logo frame shape' : 'شكل إطار اللوجو'}>
                  {([
                    ['auto', lang === 'en' ? 'No frame (smart auto)' : 'بدون إطار (تلقائي شيك)'],
                    ['soft', lang === 'en' ? 'Soft frame' : 'إطار ناعم'],
                    ['circle', lang === 'en' ? 'Circle' : 'دائري'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      data-logo-frame-option={id}
                      aria-pressed={(storeConfig.logoFrameStyle ?? 'auto') === id}
                      onClick={() => { playClick(); setStoreConfig((p) => ({ ...p, logoFrameStyle: id })); }}
                      className={`min-h-11 rounded-full border-2 px-3 text-[11px] font-black whitespace-nowrap ${(storeConfig.logoFrameStyle ?? 'auto') === id ? 'border-black bg-[#C2410C] text-white' : 'border-black/20 bg-white text-black dark:bg-white/10 dark:text-white'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="mt-2 flex min-h-11 cursor-pointer items-center justify-between gap-3 text-xs font-black">
                <span>
                  {lang === 'ar' ? 'إظهار اسم المتجر جنب اللوجو' : 'Show store name beside the logo'}
                  <span className="block text-[11px] font-bold opacity-60">
                    {lang === 'ar'
                      ? 'اقفلها لو اللوجو فيه الاسم أصلاً — هيظهر اللوجو لوحده في الهيدر والفوتر.'
                      : 'Turn off if the logo already contains the name.'}
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-[#D9722B]"
                  checked={storeConfig.showStoreNameWithLogo !== false}
                  onChange={(e) =>
                    setStoreConfig((p) => ({
                      ...p,
                      showStoreNameWithLogo: e.target.checked ? undefined : false,
                    }))
                  }
                />
              </label>
            </div>
            {uploadError && <p className="text-xs font-bold text-red-500">{uploadError}</p>}
          </Panel>

          {/* «النصوص» — merchant text editability (2026-12-18).
              Visible for EVERY template incl. Special: copy is
              content; locked layout/geometry/motion untouched.
              Registry lazy-loads when the panel opens. */}
          <Panel
            title={`${lang === 'en' ? 'Texts' : 'النصوص'}${
              storeConfig.copyOverrides &&
              Object.keys(storeConfig.copyOverrides).length > 0
                ? ` · ${Object.keys(storeConfig.copyOverrides).length} ${lang === 'en' ? 'edited' : 'معدّلة'}`
                : ''
            }`}
            icon={<Type className="w-4 h-4" />}
            open={openSection === 'texts'}
            sectionId="texts"
            dark={dark}
            onToggle={() => toggleStudioSection('texts')}
          >
            <div data-hero-brand-controls className="space-y-3 rounded-2xl border-2 border-dashed border-[#D9722B]/60 p-3">
              <p className="text-sm font-black">{lang === 'en' ? 'Hero & brand' : 'الهيرو والهوية'}</p>
              <Field label={lang === 'en' ? 'Hero headline' : 'عنوان الهيرو الرئيسي (Hero Headline)'}>
                <input data-hero-headline value={storeConfig.copyOverrides?.[HERO_HEADLINE_OVERRIDE_KEY] ?? ''} placeholder={storeConfig.tagline} onChange={(e) => setHeroOverride(HERO_HEADLINE_OVERRIDE_KEY, e.target.value)} className={textInputCls} />
              </Field>
              <Field label={lang === 'en' ? 'Hero subheadline / tagline' : 'النص الفرعي / الوصف (Hero Subheadline / Tagline)'}>
                <input data-hero-subheadline value={storeConfig.tagline} onChange={(e) => setStoreConfig((p) => ({ ...p, tagline: e.target.value }))} className={textInputCls} />
              </Field>
              <Field label={lang === 'en' ? 'Hero CTA button' : 'نص زر الهيرو (Hero CTA Button)'}>
                <input data-hero-cta value={storeConfig.copyOverrides?.[HERO_CTA_OVERRIDE_KEY] ?? ''} placeholder={t('studio.128')} onChange={(e) => setHeroOverride(HERO_CTA_OVERRIDE_KEY, e.target.value)} className={textInputCls} />
              </Field>
              <div>
                <span className="block text-xs font-black mb-1">{lang === 'en' ? 'Hero banner image' : 'صورة الهيرو (Hero Banner Image)'}</span>
                <ImageUpload label={lang === 'en' ? 'Hero image' : 'صورة الهيرو'} slot="hero" showQualityBadge value={storeConfig.images?.hero} onChange={(v) => setImages({ hero: v })} onClear={() => setImages({ hero: '' })} onError={setUploadError} />
              </div>
              <div>
                <span className="block text-xs font-black mb-1">{lang === 'en' ? 'Store logo' : 'لوجو المتجر (Store Logo)'}</span>
                <ImageUpload label={lang === 'en' ? 'Store logo' : 'لوجو المتجر'} slot="logo" value={storeConfig.images?.logo} onChange={(v) => setImages({ logo: v })} onClear={() => setImages({ logo: '' })} onError={setUploadError} />
              </div>
            </div>
            <CopyTextsPanel
              templateId={selectedTemplateId}
              overrides={storeConfig.copyOverrides}
              onChange={(copyOverrides) =>
                setStoreConfig((p) => ({ ...p, copyOverrides }))
              }
              excludeKeys={[storeConfig.storeName, storeConfig.tagline]}
              dark={dark}
            />
          </Panel>

          {!isSpecial && (
          <Panel
            title={t('studio.102')}
            icon={<Sparkles className="w-4 h-4" />}
            open={openSection === 'schemes'}
            sectionId="schemes"
            dark={dark}
            onToggle={() => toggleStudioSection('schemes')}
          >
            <p className="text-xs font-bold opacity-70">{t('studio.154')}</p>
            <div className="grid grid-cols-2 gap-2">
              {COLOR_SCHEMES.map((s) => {
                const active = selectedSchemeId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    data-color-scheme={s.id}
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
          )}

          <Panel
            title={t('studio.103')}
            icon={<Palette className="w-4 h-4" />}
            open={openSection === 'colors'}
            sectionId="colors"
            dark={dark}
            onToggle={() => toggleStudioSection('colors')}
          >
            {/* Dark/light colour mode: flips the storefront tone
                (config.colorMode) with accent-tinted surfaces; the
                preview and the bought live store derive the same
                contrast-safe palette from it. Default = the
                template's (or scheme's) native tone. */}
            <div>
              <span className="block text-xs font-black mb-1">{lang === 'en' ? 'Colour mode' : 'وضع الألوان'}</span>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label={lang === 'en' ? 'Colour mode' : 'وضع الألوان'}>
                {(
                  [
                    { mode: 'light' as ColorMode, label: lang === 'en' ? 'Light' : 'فاتح', Icon: Sun },
                    { mode: 'dark' as ColorMode, label: lang === 'en' ? 'Dark' : 'داكن', Icon: Moon },
                  ]
                ).map(({ mode, label, Icon }) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={effectiveColorMode === mode}
                    onClick={() => setColorMode(mode)}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border-2 text-xs font-black transition-all ${
                      effectiveColorMode === mode
                        ? 'border-[#D9722B] bg-[#D9722B]/10 text-[#C2410C]'
                        : 'border-black/40 hover:border-black'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                    {effectiveColorMode === mode && <Check className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>
              <p className="text-[11px] font-bold opacity-60 mt-1.5 leading-relaxed">
                {lang === 'en' ? 'Flips the store background light/dark in your brand colour, and reaches your store after purchase exactly as previewed.' : 'بيقلب خلفية المتجر فاتح/داكن بنفس لون الهوية، وبيوصل لمتجرك بعد الشراء زي المعاينة بالظبط.'}
              </p>
            </div>
            {/* Background depth (Phase 1.5): style + intensity write
                config.backgroundStyle/backgroundIntensity and travel to
                the bought store like colorMode. Swatches render the
                real .store-bg recipe for this template's design world
                at the picked intensity, over the preview bgPage. */}
            {!isSpecial && (
            <div>
              <span className="block text-xs font-black mb-1">{lang === 'en' ? 'Background depth' : 'عمق الخلفية'}</span>
              <div className="grid grid-cols-4 gap-2" role="group" aria-label={lang === 'en' ? 'Background depth' : 'عمق الخلفية'}>
                {BACKGROUND_STYLES.map((s) => {
                  const active = resolveStoreBackground(storeConfig).style === s.id;
                  const swatch = resolveStoreBackground({ ...storeConfig, backgroundStyle: s.id });
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={active}
                      title={lang === 'en' ? s.descEn : s.descAr}
                      onClick={() => {
                        playClick();
                        if (isSpecial) return;
                        setStoreConfig((p) => ({ ...p, backgroundStyle: s.id }));
                      }}
                      className={`overflow-hidden rounded-xl border-2 text-[11px] font-black transition-all ${
                        active
                          ? 'border-[#D9722B] text-[#C2410C]'
                          : 'border-black/40 hover:border-black'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`block h-9 w-full dw-${resolveDesignWorld(storeConfig, meta.id)} ${swatch.className}`}
                        style={{ ...swatch.vars, '--acc': storeConfig.accentColor ?? meta.accentColor, backgroundColor: previewMeta.bgPage, color: previewMeta.textColor } as React.CSSProperties}
                      />
                      <span className="flex items-center justify-center gap-1 px-1 py-1.5">
                        {lang === 'en' ? s.labelEn : s.labelAr}
                        {active && <Check className="w-3 h-3 shrink-0" />}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-3 gap-2 mt-2" role="group" aria-label={lang === 'en' ? 'Background depth intensity' : 'قوة عمق الخلفية'}>
                {BACKGROUND_INTENSITIES.map((i) => {
                  const active = resolveStoreBackground(storeConfig).intensity === i.id;
                  const disabled = resolveStoreBackground(storeConfig).style === 'plain';
                  return (
                    <button
                      key={i.id}
                      type="button"
                      aria-pressed={active}
                      disabled={disabled}
                      onClick={() => {
                        playClick();
                        if (isSpecial) return;
                        setStoreConfig((p) => ({ ...p, backgroundIntensity: i.id }));
                      }}
                      className={`px-2 py-1.5 rounded-xl border-2 text-[11px] font-black transition-all disabled:opacity-40 ${
                        active
                          ? 'border-[#D9722B] bg-[#D9722B]/10 text-[#C2410C]'
                          : 'border-black/40 hover:border-black'
                      }`}
                    >
                      {lang === 'en' ? i.labelEn : i.labelAr}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] font-bold opacity-60 mt-1.5 leading-relaxed">
                {BACKGROUND_STYLES.find((s) => s.id === resolveStoreBackground(storeConfig).style)?.[lang === 'en' ? 'descEn' : 'descAr']}
                {lang === 'en' ? ' — and it reaches your store after purchase exactly as previewed.' : ' — وبيوصل لمتجرك بعد الشراء زي المعاينة بالظبط.'}
              </p>
            </div>
            )}
            <div>
              <span className="block text-xs font-black mb-1">{t('studio.156')}</span>
              <div className="flex flex-wrap gap-2">
                {getAccentOptions(t).map((col) => (
                  <button
                    key={col.hex}
                    type="button"
                    title={col.name}
                    data-color-swatch={col.hex}
                    aria-label={col.name}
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
            {(!isSpecial || fontHighlightOpen) && (
            <div>
              <span className="block text-xs font-black mb-1">{t('studio.158')}</span>
              <div className="grid grid-cols-2 gap-2">
                {getFontOptions(t).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      if (isSpecial && !fontHighlightOpen) return;
                      playClick();
                      setSelectedFont(f.id);
                      setFontTouched(true);
                      // The picked font travels with the order: stamp the
                      // CSS family into the config itself (like the color
                      // scheme id), so approval + the live store get it.
                      setStoreConfig((p) => ({ ...p, fontFamily: FONT_FAMILIES[f.id] }));
                    }}
                    className={`px-3 py-2 rounded-xl border-2 text-xs font-black ${
                      // Active only when this font is actually in
                      // effect — not the picker default on a template
                      // wearing its own display font.
                      (storeConfig.fontFamily
                        ? storeConfig.fontFamily === FONT_FAMILIES[f.id]
                        : fontTouched && selectedFont === f.id)
                        ? 'border-[#D9722B] bg-[#D9722B]/10 text-[#C2410C]'
                        : 'border-black/40 hover:border-black'
                    }`}
                    style={{ fontFamily: FONT_FAMILIES[f.id] }}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            </div>
            )}
            {/* Sketch Order style preset (Item 7): one click applies the
                site's own style — colour scheme + accent + font + layout
                — to ANY template's draft. Runtime lookup; hidden entirely
                while the 'sketch-order' template is absent from the
                catalog. */}
            {!isSpecial && sketchTokens && (
              <div>
                <span className="block text-xs font-black mb-1">{lang === 'en' ? 'Sketch Order style' : 'نمط سكتش أوردر'}</span>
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
                      {lang === 'en' ? 'Sketch Order style' : 'نمط سكتش أوردر'}
                    </span>
                    {sketchStyleActive && <Check className="w-3.5 h-3.5 shrink-0 text-[#C2410C]" />}
                  </span>
                  <span className="block px-3 pb-2 text-[10px] font-bold opacity-60">
                    {lang === 'en' ? 'The original site colours, font and layout — one tap on any template' : 'ألوان وخط وهيكل الموقع الأصلي — بضغطة واحدة على أي قالب'}
                  </span>
                </button>
              </div>
            )}
            {/* Button sounds (Task 7): merchant toggle, stored in the
                config and travelling end-to-end to the live store. */}
            {!isSpecial && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border-2 border-black/15 px-3 py-2">
              <span className="flex items-center gap-2 text-xs font-black">
                {storeConfig.soundsEnabled !== false ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                {t('studio.205')}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (isSpecial) return;
                  playClick();
                  const next = storeConfig.soundsEnabled === false;
                  setStoreConfig((p) => ({ ...p, soundsEnabled: next }));
                  setSoundEnabled(next);
                  if (next) playButtonPop();
                }}
                className={`px-3 py-1.5 rounded-full text-[11px] font-black transition-colors ${storeConfig.soundsEnabled !== false ? 'bg-[#C2410C] text-white' : 'bg-black/10'}`}
                aria-pressed={storeConfig.soundsEnabled !== false}
              >
                {storeConfig.soundsEnabled !== false ? t('studio.206') : t('studio.207')}
              </button>
            </div>
            )}
            {/* Storefront language (ar|en): merchant toggle, stored in
                config.storeLanguage and travelling Studio -> order ->
                approval -> live store. The preview re-renders in the
                chosen language/direction immediately. */}
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border-2 border-black/15 px-3 py-2">
              <span className="text-xs font-black">{lang === 'en' ? 'Store language (what customers see)' : 'لغة المتجر (اللي العميل هيشوفها)'}</span>
              <StoreLanguageToggle
                uiLang={lang}
                value={resolveStoreLanguage(storeConfig)}
                onChange={(next) => {
                  playClick();
                  setStoreConfig((p) => ({ ...p, storeLanguage: next }));
                }}
              />
            </div>
            {/* Inline word/phrase styler (Module 4): rules live in
                config.textHighlights and travel with the order;
                applying one re-renders the preview in the same tick. */}
            {(!isSpecial || fontHighlightOpen) && (
              <RichTextHighlightEditor
                storeName={storeConfig.storeName}
                tagline={storeConfig.tagline}
                rules={storeConfig.textHighlights}
                onChange={(next) => setStoreConfig((p) => ({ ...p, textHighlights: next }))}
              />
            )}
          </Panel>

          {!isSpecial && (
          <Panel
            title={t('studio.104')}
            icon={<Layers className="w-4 h-4" />}
            open={openSection === 'sections'}
            dark={dark}
            onToggle={() => toggleStudioSection('sections')}
          >
            <p className="text-xs font-bold opacity-70">
              {t('studio.192', { count: activeSectionsCount })}
            </p>
            {paradigmNotice}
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
                                ? 'bg-[#C2410C] border-[#D9722B] text-white'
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
          )}

          {!isSpecial && (
          <Panel
            title={t('layoutChooser.title')}
            icon={<Layers className="w-4 h-4" />}
            open={openSection === 'layout'}
            dark={dark}
            onToggle={() => toggleStudioSection('layout')}
          >
            <p className="text-xs font-bold opacity-70">{t('layoutChooser.hint')}</p>
            {paradigmNotice}
            {layoutLocked && (
              <ReferralLockNotice
                credited={referral.status?.creditedCount}
                pending={referral.status?.pendingCount}
                referralCode={referral.status?.stores[0]?.referralCode}
                schemaMissing={referral.status?.schemaMissing}
                lang={lang}
                dark={dark}
              />
            )}
            {customLayout && activePreset && (
              <p className="text-xs font-black px-3 py-2 rounded-xl bg-[#D9722B]/10 border-2 border-[#D9722B]/40">
                {t('layoutChooser.customBasedOn', { name: presetNameFor(activePreset) })}
              </p>
            )}
            {/* Hero architecture selector: 12 industry architectures.
                Writes config.heroArchetype (travels order -> approval ->
                live store like layoutPreset); preview switches instantly.
                Same referral lock + paradigm notice as the rest of الهيكل. */}
            <div className="pt-1">
              <p className="text-xs font-black mb-1">{lang === 'en' ? 'Opening screen (hero)' : 'شاشة البداية (الهيرو)'}</p>
              <p className="text-[11px] font-bold opacity-70 mb-2">{lang === 'en' ? 'Pick the first screen customers see — the preview updates instantly.' : 'اختار شكل أول شاشة العميل يشوفها — المعاينة بتتغيّر على طول.'}</p>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label={lang === 'en' ? 'Opening screen (hero)' : 'شاشة البداية (الهيرو)'}>
                {HERO_ARCHETYPES.map((a) => {
                  const active = a.id === activeHeroArchetype;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      data-hero-archetype={a.id}
                      disabled={layoutLocked || isParadigmTemplate || !!paradigmFeatures?.bentoHero}
                      aria-disabled={layoutLocked || isParadigmTemplate || !!paradigmFeatures?.bentoHero}
                      aria-pressed={active}
                      onClick={() => {
                        if (layoutLocked || isParadigmTemplate || paradigmFeatures?.bentoHero) return;
                        playClick();
                        if (isSpecial) return;
                        setStoreConfig((p) => ({ ...p, heroArchetype: a.id }));
                        focusPreview('hero');
                      }}
                      className={`w-full rounded-xl border-2 px-2 py-2 text-right transition-all disabled:opacity-50 ${
                        active
                          ? 'border-[#D9722B] bg-[#D9722B]/10 ring-2 ring-[#D9722B]'
                          : 'border-black/40 hover:border-black'
                      }`}
                    >
                      <HeroArchetypeWireframe id={a.id} accent={storeConfig.accentColor} />
                      <span className="mt-1.5 flex items-center gap-1.5 text-xs font-black">
                        {active && <Check className="w-3.5 h-3.5 shrink-0 text-[#C2410C]" />}
                        <span className="truncate">{lang === 'en' ? a.labelEn : a.labelAr}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            {LAYOUT_FAMILIES.map((fam) => (
              <div key={fam.id}>
                <p className="text-xs font-black opacity-70 mb-1.5">{t(fam.labelKey)}</p>
                {/* Layout cards in a wrapping 2-column grid (Item C) —
                every preset of the family is visible in width, no
                sideways scrolling hides any of them. Each card shows a
                wireframe diagram of its structure, name only. */}
                <div className="grid grid-cols-2 gap-2" role="group" aria-label={t(fam.labelKey)}>
                  {(fam.id === 'paradigm' ? PARADIGM_PRESETS : LAYOUT_PRESETS.filter((p) => p.family === fam.id)).map((p) => {
                    const active = p.id === activePresetId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        data-layout-preset={p.id}
                        disabled={layoutLocked}
                        aria-disabled={layoutLocked}
                        onClick={() => selectLayoutPreset(p.id)}
                        className={`w-full rounded-xl border-2 px-2 py-2 text-right transition-all ${
                          active
                            ? 'border-[#D9722B] bg-[#D9722B]/10 ring-2 ring-[#D9722B]'
                            : 'border-black/40 hover:border-black'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-xs font-black">
                          {active && <Check className="w-3.5 h-3.5 shrink-0 text-[#C2410C]" />}
                          <span className="truncate">{presetNameFor(p)}</span>
                        </span>
                        <LayoutWireframe axes={p.axes} accent={storeConfig.accentColor} className="mt-1.5 h-24" />
                        {fam.id === 'paradigm' && (
                          <span className="mt-1 block text-[10px] font-bold leading-snug opacity-60">{lang === 'en' ? (p.descEn ?? p.nameEn) : p.desc}</span>
                        )}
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
                            data-layout-axis={`${def.key}:${v}`}
                            disabled={layoutLocked}
                            aria-disabled={layoutLocked}
                            onClick={() => {
                              setLayoutAxis(def.key, v as LayoutAxes[typeof def.key]);
                              focusPreview(
                                def.key === 'footer'
                                  ? 'footer'
                                  : def.key === 'categories'
                                    ? 'categories'
                                    : def.key === 'products' || def.key === 'cart'
                                      ? 'products'
                                      : def.key === 'hero'
                                        ? 'hero'
                                        : 'top',
                              );
                            }}
                            title={def.key === 'cart' ? t(bottomBarLabelKey(bottomBarStyleForCart(v as CartAxis))) : undefined}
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
                  disabled={layoutLocked}
                  onClick={resetLayoutOverrides}
                  className="mt-2 w-full px-3 py-2 rounded-xl border-2 border-black/40 text-xs font-black hover:border-black"
                >
                  <Undo2 className="w-3.5 h-3.5 inline" /> {t('layoutChooser.reset')}
                </button>
              )}
            </div>
            <div className="pt-1 border-t-2 border-dashed border-black/15">
              <ButtonStylePicker
                value={resolveButtonStyle(storeConfig)}
                accent={storeConfig.accentColor}
                lang={lang}
                onSelect={(id) => {
                  if (isSpecial) return;
                  playClick();
                  setStoreConfig((p) => ({ ...p, buttonStyle: id }));
                  focusPreview('products');
                }}
              />
            </div>
          </Panel>
          )}

          {/* Motion effects (Module 2 + 21-30): 30 toggleable effects in
              two groups + presets. Writes config.motionEffects (draft ->
              order -> approval -> live store). جرّب fires a micro-trigger
              into the preview engine; hover/pointer effects preview live
              the moment they are toggled on. */}
          {!isSpecial && (
          <Panel
            title={`${t('motion.title')} · ${t('motion.badge', { n: activeMotionEffects.length })}`}
            icon={<Sparkles className="w-4 h-4" strokeWidth={1.75} />}
            open={openSection === 'motion'}
            dark={dark}
            onToggle={() => toggleStudioSection('motion')}
          >
            <p className="text-xs font-bold opacity-70">{t('motion.hint')}</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('motion.presetsLabel')}>
              {MOTION_PRESETS.map((preset) => {
                const active = activeMotionPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-motion-preset={preset.id}
                    aria-pressed={active}
                    onClick={() => applyMotionPreset(preset.effects)}
                    className={`inline-flex min-h-11 items-center rounded-full border-2 px-3 text-xs font-black transition-all ${
                      active
                        ? 'border-[#D9722B] bg-[#C2410C] text-white shadow-[2px_2px_0_#000]'
                        : 'border-black/40 hover:border-black'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {MOTION_PRESET_ICONS[preset.id]}
                      {t(preset.labelKey)} ({preset.effects.length})
                    </span>
                  </button>
                );
              })}
            </div>
            {(['standard', 'signature', 'premium'] as const).map((group) => (
              <div key={group}>
                <p className="flex items-center gap-1.5 text-xs font-black opacity-70 mb-1.5">
                  {group === 'standard' ? <Layers className="h-3.5 w-3.5" strokeWidth={1.75} /> : group === 'signature' ? <Wand2 className="h-3.5 w-3.5" strokeWidth={1.75} /> : <Palette className="h-3.5 w-3.5" strokeWidth={1.75} />}
                  {t(group === 'standard' ? 'motion.groupStandard' : group === 'signature' ? 'motion.groupSignature' : 'motion.groupPremium')}
                </p>
                <div className="space-y-1.5">
                  {MOTION_EFFECTS.filter((fx) => fx.group === group).map((fx) => {
                    const on = activeMotionEffects.includes(fx.id);
                    return (
                      <div
                        key={fx.id}
                        data-motion-effect={fx.id}
                        onClick={() => openEffectDemo(fx.id)}
                        className={`flex cursor-pointer items-center gap-2 rounded-xl border-2 px-2.5 py-2 transition-all ${
                          on ? 'border-[#D9722B]/70 bg-[#D9722B]/5' : 'border-black/15'
                        } ${demoEffectId === fx.id ? 'ring-2 ring-[#D9722B]/60' : ''}`}
                      >
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${on ? 'border-[#D9722B]/50 text-[#C2410C]' : 'border-black/15 opacity-60'}`} aria-hidden="true">
                          {MOTION_FX_ICONS[fx.id] ?? <Sparkles className="h-4 w-4" strokeWidth={1.75} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-black leading-snug">{t(`motion.fx.${fx.id}.name`)}</p>
                          <p className="text-[11px] font-bold leading-snug opacity-60">{t(`motion.fx.${fx.id}.desc`)}</p>
                        </div>
                        <button
                          type="button"
                          data-motion-show={fx.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            openEffectDemo(fx.id);
                          }}
                          className="shrink-0 rounded-full border border-black/30 px-2 py-1 text-[10px] font-black hover:border-black"
                        >
                          <span className="inline-flex items-center gap-1"><Play className="h-3 w-3" strokeWidth={1.75} />{t('motion.show')}</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          aria-label={t(`motion.fx.${fx.id}.name`)}
                          data-motion-toggle={fx.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleMotionEffect(fx.id);
                          }}
                          className={`relative h-6 w-11 shrink-0 rounded-full border-2 transition-colors ${
                            on ? 'border-[#D9722B] bg-[#D9722B]' : 'border-black/40 bg-black/10'
                          }`}
                        >
                          <span
                            className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow transition-all ${
                              on ? 'inset-inline-start-[22px]' : 'inset-inline-start-[2px]'
                            }`}
                            style={{ insetInlineStart: on ? 22 : 2 }}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <p className="text-[11px] font-bold opacity-60">{t('motion.reducedNote')}</p>
          </Panel>
          )}

          <Panel
            title={t('studio.193', { count: storeConfig.products.length })}
            icon={<Package className="w-4 h-4" />}
            open={openSection === 'products'}
            sectionId="products"
            dark={dark}
            onToggle={() => toggleStudioSection('products')}
          >
            {/* Batch A item 5: this prominent button used to resetProductForm() unconditionally, silently wiping a typed name+price draft. With a dirty new draft it now submits that draft (same as حفظ المنتج); clean/editing state keeps the blank-form behaviour. */}
            <button type="button" data-studio-add-product onClick={() => { playClick(); setSavedProductName(''); const dirtyDraft = document.querySelector('[data-pro-product-editor][data-editor-dirty="true"]'); if (dirtyDraft && !editingId) { document.querySelector<HTMLButtonElement>('[data-editor-save]')?.click(); return; } resetProductForm(); window.setTimeout(() => document.querySelector('[data-editor-name]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); }} className="min-h-11 w-full rounded-xl bg-[#C2410C] px-3 text-sm font-black text-white">{lang === 'en' ? '+ Add a new product' : '+ إضافة منتج جديد'}</button>
            {savedProductName && (<p role="status" data-product-saved className="rounded-xl border-2 border-emerald-600/50 bg-emerald-50 px-3 py-2 text-center text-xs font-black text-emerald-800">{lang === 'en' ? `Added “${savedProductName}” ✓ — it is at the top of your products below.` : `اتضاف «${savedProductName}» ✓ — هتلاقيه أول منتج في القائمة تحت.`}</p>)}
            <ProProductEditor
              key={`${editingId ?? 'new'}-${editorNonce}`}
              initial={
                editingId
                  ? storeConfig.products.find((p) => p.id === editingId) ?? null
                  : null
              }
              categories={storeConfig.categories}
              fallbackImage={meta.previewImage}
              onSave={saveProduct}
              onCancel={resetProductForm}
              onDuplicate={duplicateProduct}
            />

            {deletedProduct && (
              <div role="status" className="flex items-center justify-between gap-2 rounded-xl border-2 border-dashed border-black/30 px-3 py-2 text-xs font-black">
                <span className="min-w-0 truncate">{lang === 'en' ? `Deleted “${deletedProduct.product.name}”` : `اتحذف «${deletedProduct.product.name}»`}</span>
                <button type="button" data-undo-delete-product onClick={undoDeleteProduct} className="min-h-11 shrink-0 rounded-lg bg-[#C2410C] px-3 font-black text-white">{lang === 'en' ? 'Undo' : 'تراجع'}</button>
              </div>
            )}
            {storeConfig.products.length === 0 && (
              <p className="rounded-xl border border-dashed border-black/25 p-3 text-center text-xs font-bold opacity-70">{lang === 'en' ? 'No products yet — add your first product with the form above.' : 'لسه مفيش منتجات — ضيف أول منتج من النموذج اللي فوق.'}</p>
            )}
            <div className="space-y-2">
              {storeConfig.products.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 rounded-xl border-2 border-black/15 bg-white p-2"
                >
                  <img loading="lazy" decoding="async"
                    src={safeImageUrl(p.imageUrl) || undefined}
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
                      {p.visible === false && (
                        <span className="ms-1.5 inline-flex items-center gap-0.5 rounded-full bg-zinc-200 px-1.5 py-px text-[9px] font-black text-zinc-600" data-hidden-chip>
                          <EyeOff className="w-2.5 h-2.5" />
                          {t('editor.hiddenNote').split('—')[0].trim()}
                        </span>
                      )}
                      {p.stockStatus === 'sold-out' && (
                        <span className="ms-1.5 rounded-full bg-slate-900 px-1.5 py-px text-[9px] font-black text-white">
                          {t('editor.stockOut')}
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => duplicateProduct(p)}
                    className="p-2 rounded-lg border-2 border-black/30 hover:border-[#D9722B] hover:text-[#C2410C] shrink-0"
                    title={t('editor.duplicate')}
                    aria-label={`${t('editor.duplicate')} — ${p.name}`}
                    data-duplicate-product={p.id}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startEditProduct(p)}
                    className="p-2 rounded-lg border-2 border-black/30 hover:border-[#D9722B] hover:text-[#C2410C] shrink-0"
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
          {!isSpecial && isClothingNiche(storeConfig.niche) && (
            <Panel
              title={lang === 'en' ? 'Size guide' : 'دليل المقاسات'}
              icon={<Ruler className="w-4 h-4" />}
              open={openSection === 'sizeGuide'}
              dark={dark}
              onToggle={() => toggleStudioSection('sizeGuide')}
            >
              <p className="text-[11px] font-bold opacity-60 leading-relaxed">
                {lang === 'en' ? 'The size table customers see on the product page — edit any cell and it saves with your store.' : 'جدول المقاسات اللي بيشوفه العميل في صفحة المنتج — عدّل أي خلية، وهيتحفظ مع المتجر.'}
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
                {lang === 'en' ? 'Reset to default' : 'إعادة للافتراضي'}
              </button>
            </Panel>
          )}

          <Panel
            title={t('studio.119')}
            icon={<ImageIcon className="w-4 h-4" />}
            open={openSection === 'images'}
            sectionId="images"
            dark={dark}
            onToggle={() => toggleStudioSection('images')}
          >
            <div>
              <span className="block text-xs font-black mb-1">{t('studio.161')}</span>
              <ImageUpload
                label={t('studio.120')}
                slot="hero"
                showQualityBadge
                value={storeConfig.images?.hero}
                onChange={(v) => setImages({ hero: v })}
                onClear={() => setImages({ hero: '' })}
                onError={setUploadError}
              />
            </div>
            <div>
              <span className="block text-xs font-black mb-1">{t('studio.162')}</span>
              <ImageUpload
                label={t('studio.121')}
                slot="banner"
                value={storeConfig.images?.banner}
                onChange={(v) => setImages({ banner: v })}
                onClear={() => setImages({ banner: '' })}
                onError={setUploadError}
              />
              <label className="mt-2 flex min-h-11 cursor-pointer items-center justify-between gap-3 text-xs font-black">
                <span>
                  {lang === 'ar' ? 'إظهار اسم المتجر جنب اللوجو' : 'Show store name beside the logo'}
                  <span className="block text-[11px] font-bold opacity-60">
                    {lang === 'ar'
                      ? 'اقفلها لو اللوجو فيه الاسم أصلاً — هيظهر اللوجو لوحده في الهيدر والفوتر.'
                      : 'Turn off if the logo already contains the name.'}
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-[#D9722B]"
                  checked={storeConfig.showStoreNameWithLogo !== false}
                  onChange={(e) =>
                    setStoreConfig((p) => ({
                      ...p,
                      showStoreNameWithLogo: e.target.checked ? undefined : false,
                    }))
                  }
                />
              </label>
            </div>
            {uploadError && <p className="text-xs font-bold text-red-500">{uploadError}</p>}
            {paradigmNotice}
            <p className="text-[11px] font-bold opacity-60 leading-relaxed">{t('studio.163')}</p>
          </Panel>

          {/* Buy card */}
          <div className="relative rounded-2xl border-2 border-black bg-[#C2410C] text-white p-4 shadow-[3px_3px_0_#000]">
            <span aria-hidden="true" className="sketch-tape absolute -top-2.5 right-6 rotate-[-4deg]" />
            <p className="font-black text-sm">{t('studio.164')}</p>
            <p className="text-xs font-bold opacity-90 mt-1 leading-relaxed">{t('studio.165')}</p>
            <button
              type="button"
              onClick={() => {
                playClick();
                handleBuy();
              }}
              className="mt-3 w-full py-2.5 rounded-xl bg-white text-[#C2410C] font-black text-sm flex items-center justify-center gap-1.5 hover:bg-zinc-100"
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
        {(
          <aside data-studio-summary className={`order-3 hidden w-full space-y-3 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:p-2.5 lg:pb-24 lg:[scrollbar-gutter:stable] ${sideHidden ? 'lg:hidden' : 'lg:block'}`}>
            <div className="relative">
              <span aria-hidden="true" className="sketch-tape absolute -top-2 right-6 z-10" />
              <div className={`rounded-2xl border-2 overflow-hidden shadow-[3px_3px_0_#000] ${dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'}`}>
                {meta.previewImage && (
                  <img loading="lazy" decoding="async" src={safeImageUrl(meta.previewImage) || undefined} alt={pickerTemplateName(meta.nameEn)} className="w-full h-28 object-cover border-b-2 border-black/10" />
                )}
                <div className="p-3 space-y-1">
                  <p className={`text-[11px] font-black ${railHeadCls}`}>{lang === 'en' ? 'Current template' : 'القالب الحالي'}</p>
                  <p className={`font-black text-sm ${railHeadCls}`}>{pickerTemplateName(meta.nameEn)}</p>
                  <p className={`text-[11px] font-bold ${railDescCls}`}>
                    {t(`categories.${storeNicheForTemplate(TEMPLATE_NICHES_MAP[meta.id], meta.category, meta.id)}`)} • {storeConfig.products.length} {lang === 'en' ? 'products' : 'منتج'}
                  </p>
                  <p className={`text-[11px] font-bold leading-relaxed ${railDescCls}`}>
                    {lang === 'en' ? 'Switch templates from the top bar — your colours, font and layout stay.' : 'بدّل القالب من الشريط العلوي — الألوان والخط والهيكل اللي اخترتها بتفضل.'}
                  </p>
                </div>
              </div>
            </div>

            {activePreset && (
              <div className={`rounded-2xl border-2 p-3 shadow-[3px_3px_0_#000] space-y-2 ${dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'}`}>
                <p className={`text-[11px] font-black ${railHeadCls}`}>{lang === 'en' ? 'Active layout' : 'الهيكل النشط'}</p>
                <p className={`font-black text-sm ${railHeadCls}`}>{presetNameFor(activePreset)}</p>
                {customLayout && (
                  <p className="text-[11px] font-black px-2 py-1 rounded-lg bg-[#D9722B]/10 border border-[#D9722B]/40 text-[#C2410C]">
                    {t('layoutChooser.customBasedOn', { name: presetNameFor(activePreset) })}
                  </p>
                )}
                <div className="space-y-1.5 pt-1">
                  {LAYOUT_AXIS_OPTIONS.map((def) => (
                    <div key={def.key} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`font-bold ${railDescCls}`}>{t(def.labelKey)}</span>
                      <SketchBadge variant="subtle" size="compact" dark={dark}>
                        {t(`layoutAxisValue.${previewAxes[def.key]}`)}
                      </SketchBadge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={`rounded-2xl border-2 p-3 shadow-[3px_3px_0_#000] space-y-1.5 ${dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'}`}>
              <p className={`text-[11px] font-black ${railHeadCls}`}>{lang === 'en' ? 'Store summary' : 'ملخص المتجر'}</p>
              {[
                [lang === 'en' ? 'Products' : 'المنتجات', String(storeConfig.products.length)],
                [lang === 'en' ? 'Categories' : 'التصنيفات', String(storeConfig.categories.length)],
                [lang === 'en' ? 'Active sections' : 'الأقسام المفعّلة', `${activeSectionsCount} ${lang === 'en' ? 'of' : 'من'} ${sectionDefs.length}`],
                [lang === 'en' ? 'In cart' : 'في السلة', previewCartCount > 0 ? `${previewCartCount} • ${fmt(previewCartTotal)}` : (lang === 'en' ? 'Empty' : 'فارغة')],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-bold ${railDescCls}`}>{label}</span>
                  {/^\d/.test(value) ? (
                    <SketchBadge variant="subtle" size="compact" dark={dark} numeric={value} />
                  ) : (
                    <SketchBadge variant="subtle" size="compact" dark={dark}>{value}</SketchBadge>
                  )}
                </div>
              ))}
            </div>

            {/* إجراءات سريعة card removed (2026-12-23): it duplicated
                حفظ/معاينة/امتلكه from the top bar's actions zone. */}

            {/* Tip box — same solid treatment as the other rail cards
            (Item B): solid 2px border + hard shadow + full-opacity text,
            so it no longer reads as a faint ghost card. */}
            <div className={`rounded-2xl border-2 p-3 shadow-[3px_3px_0_#000] ${dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'}`}>
              <p className={`text-[11px] font-bold leading-relaxed ${railDescCls}`}>
                {lang === 'en' ? 'Tip: try the Layout section — reshape the whole store in one tap, or customize each part under Layout customization.' : 'تلميح: جرّب قسم «الهيكل» — بدّل شكل المتجر كاملًا بضغطة واحدة، أو خصّص كل جزء لوحده من «تخصيص الهيكل».'}
              </p>
            </div>
          </aside>
        )}
      </main>

      <AccessibleModal
        open={pendingTemplateId !== null}
        onClose={() => setPendingTemplateId(null)}
        title={lang === 'en' ? 'Switch template?' : 'تبديل القالب؟'}
        closeLabel={lang === 'en' ? 'Close' : 'إغلاق'}
        dir={lang === 'en' ? 'ltr' : 'rtl'}
      >
        <div className="space-y-3 text-sm font-bold leading-relaxed">
          <p>{lang === 'en'
            ? 'Your store name, products, colours, font and layout carry over. Text/image edits made directly on this template’s demo content will not — they belong to this template’s shape.'
            : 'اسم متجرك ومنتجاتك وألوانك وخطك وهيكلك هيتنقلوا معاك. تعديلات النصوص والصور اللي عملتها على محتوى القالب التجريبي نفسه مش هتتنقل — دي مرتبطة بشكل القالب ده.'}</p>
          <div className="flex gap-2">
            <button type="button" data-confirm-template-switch onClick={() => { const id = pendingTemplateId; setPendingTemplateId(null); setPickerOpen(false); if (id) applyTemplateSwitch(id); }} className="min-h-11 flex-1 rounded-xl bg-[#C2410C] px-3 font-black text-white">{lang === 'en' ? 'Switch template' : 'بدّل القالب'}</button>
            <button type="button" onClick={() => setPendingTemplateId(null)} className="min-h-11 flex-1 rounded-xl border-2 border-black/30 px-3 font-black">{lang === 'en' ? 'Stay here' : 'خليك هنا'}</button>
          </div>
        </div>
      </AccessibleModal>

      {/* Template picker sheet (<1024): opened by the header template
          pill. Search + niche chips + 2-col template grid; picking a
          template applies it in the pinned preview above. */}
      {pickerOpen && (
        <div className="fixed inset-0 z-[130]" role="dialog" aria-modal="true" aria-label={t('studio.081')} data-studio-picker-sheet data-studio-template-picker>
          <button
            type="button"
            aria-label={lang === 'en' ? 'Close' : 'إغلاق'}
            onClick={() => setPickerOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-black/50 backdrop-blur-[2px]"
          />
          <div
            className={`absolute inset-x-0 bottom-0 mx-auto flex max-h-[88dvh] w-full max-w-3xl flex-col rounded-t-[28px] border-t-2 lg:bottom-6 lg:rounded-[28px] lg:border-2 ${
              dark ? 'border-zinc-600 bg-[#111111] text-white' : 'border-black bg-[#FAF8F5] text-[#0F0F0F]'
            }`}
          >
            <div className="shrink-0 px-4 pt-3">
              <span aria-hidden="true" className="mx-auto mb-3 block h-1.5 w-12 rounded-full bg-current opacity-20" />
              <div className="flex items-center justify-between gap-2">
                <p className="text-base font-black">{lang === 'en' ? 'Choose a template' : 'اختر القالب'}</p>
                <button
                  type="button"
                  aria-label={lang === 'en' ? 'Close' : 'إغلاق'}
                  onClick={() => setPickerOpen(false)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/5 dark:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div
                className={`mt-3 flex items-center gap-2 rounded-full border-2 px-3.5 py-2.5 ${
                  dark ? 'border-zinc-600 bg-zinc-900' : 'border-black/70 bg-white'
                }`}
              >
                <Search className="h-4 w-4 shrink-0 opacity-50" />
                <input
                  type="search"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder={lang === 'en' ? 'Search templates...' : 'ابحث عن قالب...'}
                  aria-label={lang === 'en' ? 'Search templates' : 'ابحث عن قالب'}
                  data-studio-picker-search
                  className="min-w-0 flex-1 bg-transparent text-sm font-bold outline-none placeholder:opacity-40"
                />
                {pickerQuery && (
                  <button
                    type="button"
                    aria-label={lang === 'en' ? 'Clear search' : 'مسح البحث'}
                    onClick={() => setPickerQuery('')}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 py-3">
                {[{ id: 'all', label: t('categories.all', { count: visibleTemplateCount(STUDIO_TEMPLATES, templateOverrides) }) },
                  ...STORE_CATEGORIES.filter((c) =>
                    STUDIO_TEMPLATES.some(
                      (tmpl) => storeNicheForTemplate(TEMPLATE_NICHES_MAP[tmpl.id], tmpl.category, tmpl.id) === c.id,
                    ),
                  ).map((c) => ({ id: c.id, label: t(`categories.${c.id}`) })),
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={studioNicheFilter === c.id}
                    onClick={() => {
                      playClick();
                      setStudioNicheFilter(c.id);
                    }}
                    className={`inline-flex min-h-11 shrink-0 items-center rounded-full border-2 px-3 text-xs font-black whitespace-nowrap ${
                      studioNicheFilter === c.id
                        ? 'border-[#D9722B] bg-[#C2410C] text-white'
                        : dark
                          ? 'border-zinc-600 bg-zinc-900'
                          : 'border-black/40 bg-white'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(20px+env(safe-area-inset-bottom))]">
              {(() => {
                const q = pickerQuery.trim().toLowerCase();
                const list = STUDIO_TEMPLATES.filter(
                  (tmpl) =>
                    isTemplateVisible(tmpl.id, templateOverrides) &&
                    (studioNicheFilter === 'all' ||
                      (templateOverrides.get(tmpl.id)?.layoutConfig?.nicheId ??
                        storeNicheForTemplate(TEMPLATE_NICHES_MAP[tmpl.id], tmpl.category, tmpl.id)) ===
                        studioNicheFilter) &&
                    (!q ||
                      pickerTemplateName(tmpl.nameEn).toLowerCase().includes(q) ||
                      tmpl.nameEn.toLowerCase().includes(q) ||
                      tmpl.id.includes(q) ||
                      tmpl.category.toLowerCase().includes(q) ||
                      (tmpl.categoryBadge ?? '').includes(pickerQuery.trim()) ||
                      t(`categories.${storeNicheForTemplate(TEMPLATE_NICHES_MAP[tmpl.id], tmpl.category, tmpl.id)}`).includes(pickerQuery.trim())),
                );
                if (list.length === 0) {
                  return <p className="py-10 text-center text-sm font-black opacity-60">{lang === 'en' ? 'No matching templates' : 'لا توجد قوالب مطابقة'}</p>;
                }
                return (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {list.map((tmpl) => {
                      const active = tmpl.id === selectedTemplateId;
                      const name =
                        templateOverrides.get(tmpl.id)?.layoutConfig?.displayNameEn ??
                        pickerTemplateName(tmpl.nameEn);
                      return (
                        <button
                          key={tmpl.id}
                          type="button"
                          data-studio-picker-template={tmpl.id}
                          aria-pressed={active}
                          onClick={() => {
                            handleSelectTemplate(tmpl.id);
                            setPickerOpen(false);
                          }}
                          className={`overflow-hidden rounded-2xl border-2 text-start ${
                            active
                              ? 'border-[#D9722B] ring-2 ring-[#D9722B]'
                              : dark
                                ? 'border-zinc-600 bg-zinc-900'
                                : 'border-black/50 bg-white'
                          }`}
                        >
                          <span className="relative block">
                            {tmpl.previewImage ? (
                              <img decoding="async" src={safeImageUrl(tmpl.previewImage) || undefined} alt={name} loading="lazy" className="h-24 w-full object-cover" />
                            ) : (
                              <span className="block h-24 w-full" style={{ backgroundColor: tmpl.bgPage }} />
                            )}
                            {active && (
                              <span className="absolute end-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#C2410C] text-white">
                                <Check className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </span>
                          <span className="block truncate px-2.5 py-2 text-[13px] font-black" dir="ltr">
                            {name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
              {onOpenTemplatesPage && (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setPickerOpen(false);
                    onOpenTemplatesPage();
                  }}
                  className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 py-3 text-sm font-black ${
                    dark ? 'border-zinc-600 bg-zinc-900' : 'border-black bg-white'
                  }`}
                >
                  <Layers className="h-4 w-4 text-[#C2410C]" />
                  {t('studio.149')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------ Fullscreen live preview ------------------------------ */}
      {/* Worker C Module 3 wiring (2026-12-12): geometry + top bar live in
          StudioLivePreviewShell (PreviewTopBar.tsx) — clean Desktop mode
          max-w-[1280px] from a desktop browser, 390 phone view on the
          موبايل toggle, no bordered 768px column. This block only wires
          the module-private preview + chrome in. State, not a route:
          the Studio stays mounted underneath, so back preserves edits. */}
      {livePreview && (
        <StudioLivePreviewShell
          storeName={storeConfig.storeName}
          onBackToStudio={() => setLivePreview(false)}
          onOwnStore={handleBuy}
          chrome={(mode) => (
            <PreviewChromeNew
              {...previewChromeProps}
              mode={mode === 'desktop' ? 'container' : 'always'}
            />
          )}
        >
          {(mode) => (
            <StorefrontPreview
              {...previewProps}
              idPrefix="live"
              widePreview={mode === 'desktop'}
            />
          )}
        </StudioLivePreviewShell>
      )}

      {/* EffectDemoPlayer (Module 4): fixed floating mini-video demo —
          desktop anchored beside the stage, mobile centred modal. */}
      <AnimatePresence>
        {demoEffectId && (
          <EffectDemoPlayer
            key="fx-demo-player"
            effectId={demoEffectId}
            active={activeMotionEffects.includes(demoEffectId)}
            onClose={() => setDemoEffectId(null)}
            onNext={nextEffectDemo}
            onToggleActive={() => toggleMotionEffect(demoEffectId)}
            t={t}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
