import React, { Suspense, useCallback, useMemo, useState, useEffect, useLayoutEffect, useRef } from 'react';
const StoreAiSurface = React.lazy(() => import('./ai/AiSurfaces').then((m) => ({ default: m.StoreAiSurface })));
import '../storefront.css';
import {
 ShoppingBag,
 Heart,
 Star,
 Search,
 CheckCircle2,
 X,
 Send,
 Plus,
 MessageCircle,
 Menu,
 Sun,
 Moon,
 Scale,
 Eye,
 Feather,
 Sparkles,
 ChevronDown,
 Volume2,
 VolumeX,
 Flame,
 Truck,
 ShieldCheck,
 Banknote,
 BadgePercent,
 Trash2,
} from 'lucide-react';
import type {
 TenantStoreAccount,
 TenantCustomerOrder,
 CustomProduct,
 CartItem,
 OrderableSectionKey,
} from '../types';
import { effectiveSectionOrder, effectiveSizeGuide, isSectionOn } from '../types';
import { playClick, playCashSound, playButtonPop, setSoundEnabled } from '../utils/soundEffects';
import { flyToCart } from '../utils/flyToCart';
import { useRevealOnScroll } from '../utils/reveal';
import { formatNum } from '../utils/format-numbers';
import { parseOrderTimestamp, toIsoTimestamp } from '../lib/cairoTime';
import { useZeroDelayFirstRow } from './storefront/zeroDelay';
import { Bdi, loadStoreEn, resolveStoreLanguage, storeCurrencyLabel, storeLangAttrs, storeT, StoreLanguagePill, StoreLanguageProvider, type StoreLanguage } from './storefront/storeLanguage';
import {
  MotionEffectsOverlays,
  MotionEffectsRoot,
  motionRootAttrs,
  useMotionEffects,
} from './storefront/MotionEffectsEngine';
import { resolveMotionEffects } from '../config/motion-effects';
import { buttonStyleClass } from '../config/button-styles';
import { resolveStoreBackground } from '../config/store-background';
import './storefront/buttonStyles.css';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { useOverlayHistory } from '../hooks/useOverlayHistory';
// Pass B bundle (BUN-01): lite data path — no supabase-js, no
// catalog, no platform persistence in the store chunk.
import {
  loadTenantStoreLite as loadTenantStore,
  loadTenantOrdersLite as loadTenantOrders,
  submitTenantOrderLite as submitTenantOrder,
  foreignTemplateHeroFallback,
  fetchPendingStoreBySlugLite as fetchPendingStoreBySlug,
} from '../lib/storefrontData';
import { isSupabaseConfigured } from '../lib/supabaseConfig';
import { startVisibilityPoll } from '../lib/visibilityPoll';
import {
  resolvePaymentSettings, enabledCheckoutMethods, discountPctFor,
  type CheckoutPaymentMethod,
} from '../lib/merchantPayments';
// Stage 1 K bundle: receiptImage/receiptUpload dynamic-imported
// in the checkout handler (receipt path only), not static here.
import { BrandLogoMark } from './storefront/BrandLogoMark';
import { generateIdempotencyKey, generateOrderId } from '../lib/orderIds';
import type { EasyOrdersOptions } from './studioData';
// Pass B: layout/design resolution + this template's lite meta only
// (templateLite glob chunk), never the 144-template catalog.
import {
  bottomBarStyleForCart,
  designWorldClassForLite,
  designWorldVarsForLite,
  isBottomBarCart,
  layoutFamilyForPreset,
  layoutPresetById,
  paradigmClassFor,
  resolveDesignWorldLite,
  resolveStoreLayoutLite,
  storeLayoutForLite,
  type BottomBarTab,
} from './storeLayoutLite';
import { loadTemplateLite, type TemplateLiteMeta } from './templateLite';
import { getColorScheme } from './studioColorSchemes';
import { normalizeAxes, sectionVariantClasses } from './sectionVariants';
// Pass B: bottom chrome is motion-powered — lazy so the motion
// library streams in after first paint instead of blocking it.
const StorefrontBottomBar = React.lazy(() =>
  import('./storefront/BottomBarSystem').then((m) => ({
    default: m.StorefrontBottomBar,
  })),
);
const FloatingStoreCart = React.lazy(() =>
  import('./storefront/FloatingStoreCart').then((m) => ({
    default: m.FloatingStoreCart,
  })),
);
import { StorefrontCarousel } from './storefront/StorefrontCarousel';
import { applyColorMode, deriveSafePalette, safePaletteVars } from '../utils/theme-contrast';
import { ensureGoogleFontsLoaded, storeThemeVars } from '../utils/dynamic-fonts';
// Pass B: product page + signature footer (motion seal) load on
// demand / below the fold, not in the store's first paint.
const StoreProductPage = React.lazy(() =>
  import('./StoreProductPage').then((m) => ({ default: m.StoreProductPage })),
);
const SketchSignatureFooter = React.lazy(() =>
  import('./footer/SketchSignatureFooter').then((m) => ({
    default: m.SketchSignatureFooter,
  })),
);
// Pass B: templateFeatures (41KB gz of per-template configs) is
// dynamic-imported in the load effect ONLY for featured templates
// (meta.featured); generic stores never download it. prepaidPrice
// moved to merchantPayments (every checkout needs it).
import { prepaidPrice } from '../lib/merchantPayments';
import { checkPaymentUrl } from '../utils/payment-url-guard';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../utils/turnstile-loader';
// Module 1: widget chunk loads only when a checkout surface needs it.
const TurnstileWidget = React.lazy(() =>
  import('./security/TurnstileWidget').then((m) => ({ default: m.TurnstileWidget })),
);
import type { TemplateFeatures } from './templateFeatures';
type TemplateFeaturesModule = typeof import('./templateFeatures');
// Stage 1 K bundle: gate provider from its tiny module — importing
// it from CodQuickOrder dragged the COD form + SketchSelect into
// the store static closure. Cod* types stay type-only (erased).
import { CodTurnstileGateProvider } from './storefront/codTurnstileGate';
import { useCheckoutA11y } from './storefront/checkoutFieldA11y';
import type {
  CodFields,
  CodOrder,
  CodSubmitResult,
} from './storefront/CodQuickOrder';
import { ShippingSettingsProvider } from './storefront/shippingSettingsContext';
// Per-store splitting: copy overrides load only for stores that
// actually have them; other stores render children directly and
// never download the boundary chunk.
const LazyCopyOverrideBoundary = React.lazy(() =>
  import('./storefront/CopyOverrideBoundary').then((m) => ({
    default: m.CopyOverrideBoundary,
  })),
);
const CopyOverrideBoundary: React.FC<{
  overrides?: Record<string, string> | null;
  children: React.ReactNode;
}> = ({ overrides, children }) =>
  overrides && Object.keys(overrides).length > 0 ? (
    <Suspense fallback={<div style={{ display: 'contents' }}>{children}</div>}>
      <LazyCopyOverrideBoundary overrides={overrides}>
        {children}
      </LazyCopyOverrideBoundary>
    </Suspense>
  ) : (
    <>{children}</>
  );
// Per-store splitting: the override boundary (image swap +
// niche-error fallback) streams in after first paint; children
// render immediately in its place so geometry never waits on it.
const LazyImageOverrideBoundary = React.lazy(() =>
  import('./storefront/ImageOverrideBoundary').then((m) => ({
    default: m.ImageOverrideBoundary,
  })),
);
const ImageOverrideBoundary: React.FC<{
  overrides?: Record<string, string> | null;
  heroImage?: string;
  heroDefault?: string;
  children: React.ReactNode;
}> = ({ children, ...props }) => (
  <Suspense fallback={<div style={{ display: 'contents' }}>{children}</div>}>
    <LazyImageOverrideBoundary {...props}>{children}</LazyImageOverrideBoundary>
  </Suspense>
);
import { safeFiniteNonNeg } from '../lib/safe';
// Pass B: feature sections are lazy — a store downloads only the
// sections its template actually renders (most render none).
const StoryRings = React.lazy(() => import('./storefront/StoryRings').then((m) => ({ default: m.StoryRings })));
const ReelsFeed = React.lazy(() => import('./storefront/ReelsFeed').then((m) => ({ default: m.ReelsFeed })));
const LookbookStrip = React.lazy(() => import('./storefront/LookbookStrip').then((m) => ({ default: m.LookbookStrip })));
const BundleBar = React.lazy(() => import('./storefront/BundleBar').then((m) => ({ default: m.BundleBar })));
const CartUpsell = React.lazy(() => import('./storefront/CartUpsell').then((m) => ({ default: m.CartUpsell })));
const QuickSizeMatrix = React.lazy(() => import('./storefront/QuickSizeMatrix').then((m) => ({ default: m.QuickSizeMatrix })));
const ScrubImage = React.lazy(() => import('./storefront/ScrubImage').then((m) => ({ default: m.ScrubImage })));
const Hotspots = React.lazy(() => import('./storefront/Hotspots').then((m) => ({ default: m.Hotspots })));
const StickyBuyBar = React.lazy(() => import('./storefront/StickyBuyBar').then((m) => ({ default: m.StickyBuyBar })));
const ColorwaySwitcher = React.lazy(() => import('./storefront/ColorwaySwitcher').then((m) => ({ default: m.ColorwaySwitcher })));
const BundleCalculator = React.lazy(() => import('./storefront/BundleCalculator').then((m) => ({ default: m.BundleCalculator })));
const BentoHero = React.lazy(() => import('./storefront/BentoHero').then((m) => ({ default: m.BentoHero })));
const ComparisonBlock = React.lazy(() => import('./storefront/ComparisonBlock').then((m) => ({ default: m.ComparisonBlock })));
// Paradigm storefronts (Batch 14): each template owns its whole
// viewport. BUN-01: lazy registry — only this store's paradigm chunk
// downloads, never all 23.
import { paradigmFlagFor } from './storefront/paradigmFlag';
// Pass B: registry (shared storefront deps) loads only for paradigm
// stores; generic stores never download it.
const ParadigmStorefront = React.lazy(() =>
  import('./storefront/paradigmRegistry').then((m) => ({
    default: m.ParadigmStorefront,
  })),
);
import { SmartStoreImage } from './storefront/SmartStoreImage';
import { CrossfadeStoreImage, ProductCardBadge, VariantSwatchRow } from './storefront/ProductVariantBits';
import { galleryForVariant, isHiddenProduct, isSoldOut } from './storefront/productVariants';
import {
  validateCartStock, blockingStockIssues, clampQtyToStock, stockOf,
  freezeOrderCogs, shippingFeeFor, promoDiscountFor,
} from '../lib/merchantOs';
import { EGYPT_GOVERNORATES, DEFAULT_GOVERNORATE_SHIPPING_FEES } from '../lib/governorates';
// Pass B: generic hero system lazy — paradigm stores never load it.
const StorefrontFirstFold = React.lazy(() =>
  import('./storefront/StorefrontFirstFold').then((m) => ({
    default: m.StorefrontFirstFold,
  })),
);
// Hero archetype/polarity/display-font resolution moved into the
// lazy StorefrontFirstFold chunk (bundle trim 2026-12-23) — the
// industry-architectures tables no longer ride the store static
// closure. Tenant passes the raw merchant pick + lite-meta font.
// Stage 2 bundle trim: SketchSelect (3.1 KB gz) is used only by the
// checkout modal's governorate field — lazy so it leaves the store
// static closure; preloaded when the cart drawer opens (the step
// right before checkout) so the modal never waits on it in practice.
const SketchSelect = React.lazy(() =>
  import('./ui/SketchSelect').then((m) => ({ default: m.SketchSelect })),
);
import { AccessibleModal } from './ui/AccessibleModal';
import { Ltr } from './ui/Bidi';
import {
  clearCartForSlug,
  restoreCartForSlug,
  saveCartForSlug,
  type PriceChange,
} from '../lib/cartPersistence';
import { fetchStoreSlugTaken } from '../lib/tenantStoreReads';
import { restRpc } from '../lib/restClient';
// Stage 3 L2: clean store URL host (worker Q owns src/config/siteUrl.ts;
// SITE_HOST is the specified export — the configured site host).
import { SITE_HOST, getStoreUrl } from '../config/siteUrl';
import { deriveActiveCategories } from '../lib/activeCategories';
import { variantPolicyFor, sanitizeCartSize } from '../utils/variantPolicy';

// Easy-orders shared constants (data, not per-template copy):
// Benefit-strip icons, paired with eo.benefits labels by index.
const EO_BENEFIT_ICONS = [Eye, Feather, Sun, Sparkles] as const;

// ---------------------------------------------------------------------------
// Stage 3 L2: store not-found / inactive states + store-route head sync.
//
// Copy below is ASSUMED clean AR/EN copy (exact L2 copy was not in the
// worker context) — flagged for Kareem/parent to confirm or replace.
// It lives here, not in storeLanguage's STORE_EN, because that dictionary
// has no suspended/archived entries and is outside this worker's files.
//
// Status distinction available today:
//   owner/local read  -> full status (pending/suspended/archived gate)
//   anon pending      -> get_store_slug_status 'taken' after the active
//                        public read failed (LIFE-2, unchanged)
//   anon suspended/archived vs nonexistent -> NOT distinguishable via the
//                        existing public RPC/view (both active-only;
//                        slug-status covers active+pending only). The
//                        probe below calls a future server-safe
//                        get_public_store_status(p_slug) RPC returning
//                        {status, brand_name} (brand null for
//                        pending/not_found, no owner PII); until that SQL
//                        lands the RPC errors, the probe returns null and
//                        behaviour is exactly today's. Partial until then.
// ---------------------------------------------------------------------------
type StoreGateKind = 'not_found' | 'pending' | 'suspended' | 'archived' | 'unavailable';

const STORE_GATE_COPY: Record<
  StoreGateKind,
  Record<StoreLanguage, { title: string; body: string }>
> = {
  not_found: {
    ar: {
      title: 'المتجر غير موجود',
      body: 'الرابط ده مش مربوط بمتجر على Sketch Order. تأكد من الاسم وحاول تاني، أو تصفّح القوالب واطلب متجرك الخاص.',
    },
    en: {
      title: 'Store not found',
      body: 'This link does not belong to a store on Sketch Order. Check the name and try again, or browse the templates and get your own store.',
    },
  },
  pending: {
    ar: {
      title: 'المتجر قيد التجهيز',
      body: 'الطلب قيد مراجعة الإدارة دلوقتي، وأول ما تتم الموافقة هيشتغل الرابط ده على طول — عادةً خلال أقل من 15 دقيقة.',
    },
    en: {
      title: 'This store is being set up',
      body: 'The order is being reviewed right now. As soon as it is approved, this link will go live — usually within 15 minutes.',
    },
  },
  suspended: {
    ar: {
      title: 'المتجر متوقف مؤقتاً',
      body: 'المتجر ده متوقف مؤقتاً ومش بيستقبل طلبات دلوقتي. جرّب تاني بعد شوية، ولو انت صاحب المتجر راجع إدارة Sketch Order لإعادة تفعيله.',
    },
    en: {
      title: 'This store is temporarily paused',
      body: 'This store is temporarily paused and is not taking orders right now. Please try again later. If this is your store, contact Sketch Order to reactivate it.',
    },
  },
  archived: {
    ar: {
      title: 'المتجر لم يعد متاحاً',
      body: 'المتجر ده اتأرشف ومش بيستقبل طلبات. شكراً لزيارتك — تقدر تصفّح قوالب Sketch Order وتطلب متجرك الخاص.',
    },
    en: {
      title: 'This store is no longer available',
      body: 'This store has been archived and is not taking orders. Thanks for visiting — browse the Sketch Order templates and get your own store.',
    },
  },
  unavailable: {
    ar: {
      title: 'المتجر غير متاح حالياً',
      body: 'المتجر ده مش مفعّل لاستقبال الطلبات دلوقتي. جرّب تاني بعد شوية أو راجع إدارة Sketch Order.',
    },
    en: {
      title: 'This store is currently unavailable',
      body: 'This store is not active for orders right now. Please try again later or contact Sketch Order.',
    },
  },
};

const STORE_GATE_CTA: Record<
  StoreLanguage,
  { home: string; templates: string; refresh: string }
> = {
  ar: { home: 'الرجوع للرئيسية', templates: 'تصفح القوالب', refresh: 'تحديث الحالة' },
  en: { home: 'Back to home', templates: 'Browse templates', refresh: 'Refresh status' },
};

/** Clean canonical store URL (no hash) for display + head sync. */
const cleanStoreUrl = (slug: string): string => getStoreUrl(slug);

/** ?lang= deep link (search or hash query); fr/de/es map to en (L1a). */
const routeLangFromUrl = (): StoreLanguage | null => {
  try {
    const fromSearch = new URLSearchParams(window.location.search).get('lang');
    const hashQ = window.location.hash.indexOf('?');
    const fromHash =
      hashQ >= 0
        ? new URLSearchParams(window.location.hash.slice(hashQ + 1)).get('lang')
        : null;
    const q = (fromSearch ?? fromHash)?.toLowerCase();
    if (q === 'ar') return 'ar';
    if (q === 'en' || q === 'fr' || q === 'de' || q === 'es') return 'en';
  } catch {
    // Non-browser / malformed URL: no route language.
  }
  return null;
};

const setMetaContent = (selector: string, attr: string, value: string): void => {
  document.querySelector(selector)?.setAttribute(attr, value);
};

/**
 * Store-route head sync: title, description, canonical, og:/twitter:
 * mirrors, og:locale, robots, and <html lang/dir> — per store + language.
 * Canonical/og:url always the clean /store/<slug> URL on SITE_HOST.
 */
const syncStoreHead = (opts: {
  slug: string;
  lang: StoreLanguage;
  title?: string;
  description?: string;
  indexable: boolean;
}): void => {
  const canonical = cleanStoreUrl(opts.slug);
  if (opts.title) {
    document.title = opts.title;
    setMetaContent('meta[property="og:title"]', 'content', opts.title);
    setMetaContent('meta[name="twitter:title"]', 'content', opts.title);
  }
  if (opts.description) {
    setMetaContent('meta[name="description"]', 'content', opts.description);
    setMetaContent('meta[property="og:description"]', 'content', opts.description);
    setMetaContent('meta[name="twitter:description"]', 'content', opts.description);
  }
  setMetaContent('link[rel="canonical"]', 'href', canonical);
  setMetaContent('meta[property="og:url"]', 'content', canonical);
  setMetaContent(
    'meta[property="og:locale"]',
    'content',
    opts.lang === 'en' ? 'en_US' : 'ar_EG',
  );
  setMetaContent(
    'meta[name="robots"]',
    'content',
    opts.indexable ? 'index, follow, max-image-preview:large' : 'noindex, nofollow',
  );
  document.documentElement.lang = opts.lang;
  document.documentElement.dir = opts.lang === 'en' ? 'ltr' : 'rtl';
};

/**
 * Future server-safe status probe (see L2 note above). Returns null when
 * the RPC does not exist yet / errors / answers an unknown shape, so the
 * caller falls back to today's slug-taken logic. Never throws, never
 * logs; only status + (suspended/archived) brand name are read.
 */
const fetchPublicStoreStatus = async (
  slug: string,
): Promise<{ status: StoreGateKind | 'active'; brandName: string | null } | null> => {
  try {
    const { data, error } = await restRpc('get_public_store_status', {
      p_slug: slug.trim().toLowerCase(),
    });
    if (error || !data || typeof data !== 'object') return null;
    const row = data as Record<string, unknown>;
    const status = typeof row.status === 'string' ? row.status.toLowerCase() : '';
    if (!['active', 'pending', 'suspended', 'archived', 'not_found'].includes(status)) {
      return null;
    }
    const brand =
      typeof row.brand_name === 'string' && row.brand_name.trim()
        ? row.brand_name.trim()
        : null;
    return {
      status: status as StoreGateKind | 'active',
      // Brand is only surfaced for stores that were once public.
      brandName: status === 'suspended' || status === 'archived' ? brand : null,
    };
  } catch {
    return null;
  }
};

/** L2 gate page: distinct copy per kind, clean URL in <bdi dir="ltr">,
 *  home/templates CTAs, no preview toolbar, 390px-safe (wraps, no
 *  sideways overflow: long URLs break anywhere). */
const StoreGatePage: React.FC<{
  kind: StoreGateKind;
  slug: string;
  lang: StoreLanguage;
  brandName?: string | null;
  onBackToHome: () => void;
}> = ({ kind, slug, lang, brandName, onBackToHome }) => {
  const copy = STORE_GATE_COPY[kind][lang];
  const cta = STORE_GATE_CTA[lang];
  const showRefresh = kind === 'pending' || kind === 'suspended' || kind === 'unavailable';
  return (
    <div
      className="min-h-dvh flex items-center justify-center bg-[#FAF8F5] text-[#141517] font-sans p-6 overflow-x-clip"
      dir={lang === 'en' ? 'ltr' : 'rtl'}
      lang={lang}
      data-store-status-gate={kind}
    >
      <div className="text-center space-y-4 w-full max-w-md">
        {brandName ? (
          <p className="text-3xl sm:text-4xl font-black leading-snug break-words">
            <Bdi>{brandName}</Bdi>
          </p>
        ) : null}
        <h1 className="text-3xl sm:text-4xl font-black leading-snug">{copy.title}</h1>
        {kind === 'not_found' ? (
          <p className="font-bold text-zinc-600 leading-relaxed break-all">
            {lang === 'en' ? (
              <>The link <bdi dir="ltr">{getStoreUrl(slug)}</bdi> does not match an active store.</>
            ) : (
              <>الرابط <bdi dir="ltr">{getStoreUrl(slug)}</bdi> لا يخص متجراً مفعلاً حالياً.</>
            )}
          </p>
        ) : (
          <>
            <p className="font-bold text-zinc-600 leading-relaxed">{copy.body}</p>
            <p className="text-xs font-bold text-zinc-500 break-all">
              <bdi dir="ltr">{`${SITE_HOST}/store/${slug.trim().toLowerCase()}`}</bdi>
            </p>
          </>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {showRefresh ? (
            <button
              type="button"
              onClick={() => { playClick(); window.location.reload(); }}
              className="min-h-11 px-4 py-2.5 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white font-black text-xs"
            >
              {cta.refresh}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => { playClick(); onBackToHome(); }}
            className="min-h-11 px-4 py-2.5 rounded-xl bg-[#141517] text-white font-black text-xs"
          >
            {cta.home}
          </button>
          <button
            type="button"
            onClick={() => { playClick(); window.location.hash = '#/templates'; }}
            className="min-h-11 px-4 py-2.5 rounded-xl bg-white border-2 border-zinc-300 text-zinc-800 font-black text-xs"
          >
            {cta.templates}
          </button>
        </div>
        <p className="text-[11px] font-bold text-zinc-400">Powered by Sketch Order</p>
      </div>
    </div>
  );
};



interface TenantLiveStoreProps {
 subdomain: string;
 onBackToMerchantPortal: () => void;
 onBackToHome: () => void;
}

export const TenantLiveStore: React.FC<TenantLiveStoreProps> = ({
 subdomain,
 onBackToMerchantPortal: _onBackToMerchantPortal,
 onBackToHome,
}) => {
 const [store, setStore] = useState<TenantStoreAccount | null>(null);
 // Storefront language (ar default / en LTR) from the merchant's config;
 // st() translates hardcoded UI strings, the provider below pins nested
 // t()/st() consumers (header, product page, footer) to the same language.
 // Module 3: the mobile header's single 28px pill lets the CUSTOMER flip
 // ar<->en locally (like Inferno); merchant config stays the default.
 const [customerLang, setCustomerLang] = useState<StoreLanguage | null>(null);
 const storeLang = customerLang ?? resolveStoreLanguage(store?.storeConfig);
 const handleCustomerLangChange = (lang: StoreLanguage) => {
   if (lang === 'en') {
     void loadStoreEn().then(() => setCustomerLang(lang));
   } else {
     setCustomerLang(lang);
   }
 };
 const st = storeT(storeLang);
 const [storeNotFound, setStoreNotFound] = useState<boolean>(false);
 // RPC/REST failure state: error+retry, never not-found/demo.
 const [storeLoadError, setStoreLoadError] = useState<boolean>(false);
 const [storeLoadRetry, setStoreLoadRetry] = useState(0);
 // Pass B: this template's lite meta + (featured only) the
 // templateFeatures module, loaded in the load effect below before
 // the store first renders — no palette/feature flash.
 const [templateLite, setTemplateLite] = useState<TemplateLiteMeta | null>(null);
 const [featuresModule, setFeaturesModule] = useState<TemplateFeaturesModule | null>(null);
 // STEP3-4 single-source pricing: config/bundle-pricing (bundle rule
 // + COD qty offers + free-shipping threshold) and the AHLAN10
 // opt-in resolver load for EVERY template (dynamic chunks, not the
 // store static closure) — the same tables the server charges by,
 // so display and charge cannot drift for non-featured templates.
 const [pricingModule, setPricingModule] = useState<typeof import('../../config/bundle-pricing') | null>(null);
 const [newsletterModule, setNewsletterModule] = useState<typeof import('../../config/newsletter-promo') | null>(null);
 // M4 holding page: set when this slug belongs to a store still
 // pending approval (brand name for the branded holding copy).
 const [pendingHolding, setPendingHolding] = useState<{
   brandName: string;
   lang: StoreLanguage | null;
 } | null>(null);
 // L2: anon suspended/archived holding (only once the server-safe
 // get_public_store_status RPC exists; null until then).
 const [inactiveHolding, setInactiveHolding] = useState<{
   kind: 'suspended' | 'archived';
   brandName: string | null;
 } | null>(null);
 // L2: ?lang= deep-link language for gate states with no store config.
 const [routeLang] = useState<StoreLanguage | null>(() => routeLangFromUrl());
 const [selectedCategory, setSelectedCategory] = useState<string>('الكل');
 const [searchQuery, setSearchQuery] = useState<string>('');
 const [cart, setCart] = useState<CartItem[]>([]);
 // LIFE-3/4: per-slug persisted cart + price-change notice on restore.
 const [cartPriceChanges, setCartPriceChanges] = useState<PriceChange[]>([]);
 const [cartDroppedNames, setCartDroppedNames] = useState<string[]>([]);
 const cartRestoredSlugRef = useRef<string | null>(null);
 const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
 // Button sounds (Task 7): ON by default; the merchant's Studio toggle
 // (storeConfig.soundsEnabled) drives it, and the customer can mute it
 // from the store header. The global flag lives in soundEffects.
 const [soundsOn, setSoundsOn] = useState(true);
 // Module 7: per-card colour-variant selection (productId -> variantId).
 // Declared with the other hooks, above the loading early returns.
 const [cardVariant, setCardVariant] = useState<Record<string, string>>({});
 const toggleSounds = () => {
 const next = !soundsOn;
 setSoundsOn(next);
 setSoundEnabled(next);
 if (next) playButtonPop();
 };
 const soundToggleBtn = (
 <button type="button" onClick={toggleSounds} className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0" aria-label={soundsOn ? st('كتم الصوت') : st('تشغيل الصوت')}>
 {soundsOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
 </button>
 );
 // Scroll-reveal (Task 7b): .reveal sections fade/slide in as they enter
 // view; re-observed when the page or catalog changes.
 const tenantRootRef = useRef<HTMLDivElement>(null);
 const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
 // Module 1 Turnstile (store_checkout): token shared by cart
 // checkout + COD quick-order; widget mounts lazily when a checkout
 // surface opens (or after a tokenless submit attempt from a
 // paradigm COD form) and resets after every attempt.
 const turnstileTokenRef = useRef<string | null>(null);
 const turnstileResetRef = useRef<(() => void) | null>(null);
 const [turnstileWanted, setTurnstileWanted] = useState(false);
 const [turnstileReady, setTurnstileReady] = useState(false);
 const handleTurnstileToken = (token: string | null) => {
   turnstileTokenRef.current = token;
   setTurnstileReady(Boolean(token));
 };
 // COD quick-order gate (Stage 1 G): paradigm + product-page COD
 // submit buttons consume this and stay disabled until the
 // store_checkout token exists; mounting a COD form requests the
 // widget so the token can mint before the shopper submits.
 const requestCodTurnstile = useCallback(() => setTurnstileWanted(true), []);
 const codTurnstileGate = useMemo(
   () => ({ ready: turnstileReady, requestToken: requestCodTurnstile }),
   [turnstileReady, requestCodTurnstile],
 );
 // Stage 1 Turnstile (receipt_upload): fresh token for the shopper
 // receipt mint, distinct from the store_checkout token.
 const receiptTurnstileTokenRef = useRef<string | null>(null);
 const receiptTurnstileResetRef = useRef<(() => void) | null>(null);
 const [receiptTurnstileReady, setReceiptTurnstileReady] = useState(false);
 const handleReceiptTurnstileToken = (token: string | null) => {
   receiptTurnstileTokenRef.current = token;
   setReceiptTurnstileReady(Boolean(token));
 };
 const [activeProduct, setActiveProduct] = useState<CustomProduct | null>(null);
 const [selectedSize, setSelectedSize] = useState<string>('42');
 const [selectedColor, setSelectedColor] = useState<string>('Crimson / Ember');
 const [wishlist, setWishlist] = useState<string[]>([]);
 const toggleWishlist = (id: string) =>
 setWishlist((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
 const [orderConfirmed, setOrderConfirmed] = useState<TenantCustomerOrder | null>(null);

 // Easy-orders layout state (only used when the template's layout flag
 // is 'easyOrders'): gallery index, quantity, description toggle,
 // header menu/search toggles, hero slider index,
 // real-orders social proof (toast).
 const [eoMenuOpen, setEoMenuOpen] = useState(false);
 const [eoShowSearch, setEoShowSearch] = useState(false);
 const [addedToast, setAddedToast] = useState(false);
 const addedToastTimer = useRef<number | null>(null);
 const [recentOrders, setRecentOrders] = useState<TenantCustomerOrder[] | null>(null);
 const [toastVisible, setToastVisible] = useState(false);
 const [toastDismissed, setToastDismissed] = useState(false);
 const [eoNow, setEoNow] = useState(() => Date.now());
 const [eoDarkOverride, setEoDarkOverride] = useState<boolean | null>(null);
 const [compareIds, setCompareIds] = useState<string[]>([]);
 const [isCompareOpen, setIsCompareOpen] = useState(false);

 // Lock body scrolling while any overlay (checkout / confirmation
 // modal, cart drawer, compare sheet) is open. The product page is a
 // dedicated view, not an overlay, so it scrolls on its own and is not
 // part of the lock.
 useBodyScrollLock(isCheckoutOpen || !!orderConfirmed || isCartOpen || isCompareOpen);
 // Cart/checkout/confirmation register via AccessibleModal; compare
 // sheet + product page register here (Back closes top only).
 useOverlayHistory(isCompareOpen, () => setIsCompareOpen(false));
 useOverlayHistory(!!activeProduct, () => setActiveProduct(null));
 // UX24 inline skeleton (keeps PageSkeleton out of store bundle).
 const [storeSlowLoading, setStoreSlowLoading] = useState(false);
 useEffect(() => {
   if (store) { setStoreSlowLoading(false); return; }
   const id = window.setTimeout(() => setStoreSlowLoading(true), 6000);
   return () => window.clearTimeout(id);
 }, [store]);
 // Phase 5 Module 3 sticky restore — the <body> tag in index.html
 // carries Tailwind's `overflow-x-hidden` class, which makes the body a
 // scroll container (computed overflow hidden/auto) so NO viewport-level
 // `position: sticky` inside it ever engages: the live header + tabs
 // scroll away (headless-verified 2026-12-11: header y=-759 at
 // scrollY=800, tabs y=-173). The index.css `overflow-x: clip` guard
 // cannot win over the body class, and index.css/index.html are outside
 // this step's files — the platform-wide fix is removing that class
 // from the body tag (see the step report). Until then, this effect
 // sets the body's overflow inline to `clip visible` while a live
 // store is mounted (verified: body computes clip/visible, header
 // sticks at y=0, tabs at top:liveHeaderH, horizontal scrolling stays
 // clipped, scrollWidth == innerWidth at 390/1440/1920). It is
 // declared AFTER the scroll lock above so it re-applies after the
 // lock's unlock on every overlay open/close; while an overlay is open
 // it yields to the lock (hidden) and does not fight it. Cleanup
 // restores the body's previous inline overflow.
 const overlaysOpen = isCheckoutOpen || !!orderConfirmed || isCartOpen || isCompareOpen;
 // Preload the lazy checkout governorate select while the cart
 // drawer is open, so opening checkout renders it synchronously.
 useEffect(() => {
   if (isCartOpen) void import('./ui/SketchSelect');
 }, [isCartOpen]);
 useEffect(() => {
   if (overlaysOpen) return;
   const prev = document.body.style.overflow;
   document.body.style.overflow = 'clip visible';
   return () => {
     document.body.style.overflow = prev;
   };
 }, [overlaysOpen]);
 const [eoFaqOpen, setEoFaqOpen] = useState<string | null>(null);
 const [eoBeforeAfter, setEoBeforeAfter] = useState(50);
 const [eoSort, setEoSort] = useState<'featured' | 'low' | 'high'>('featured');
 // Shared template features (templateFeatures map): global on-model /
 // garment toggle for the product cards (mada / kode). Default is the
 // on-model view, matching the specs.
 const [viewMode, setViewMode] = useState<'model' | 'garment'>('model');
 // Responsive-cart swipe-down-to-close: touch start Y for the drawer.
 const cartTouchStartY = useRef<number | null>(null);

 // Bought-store pages: the store is a complete website (home / offers /
 // products / about), not just a product grid.
 const [activePage, setActivePage] = useState<'home' | 'offers' | 'products' | 'about'>('home');

 // Checkout form states
 const [customerName, setCustomerName] = useState<string>('');
 const [customerPhone, setCustomerPhone] = useState<string>('');
 const [customerGov, setCustomerGov] = useState<string>('القاهرة');
 const [customerAddress, setCustomerAddress] = useState<string>('');
 const checkoutA11y = useCheckoutA11y();
 const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentMethod>('cash_on_delivery');
 const [receiptFile, setReceiptFile] = useState<File | null>(null);
 const [receiptError, setReceiptError] = useState('');
 const [checkoutBusy, setCheckoutBusy] = useState(false);
 // DB-02/06 idempotency: one stable SECRET key per checkout
 // fingerprint (cart+customer+method). Retry/double-click reuses
 // it; the server stores only its hash, mints display_id itself,
 // and answers a duplicate with a minimal order (no PII). orderId
 // here is only the offline/local-mode id.
 const checkoutAttemptRef = useRef<{ fingerprint: string; orderId: string; idempotencyKey: string } | null>(null);
 const codAttemptRef = useRef<{ fingerprint: string; orderId: string; idempotencyKey: string } | null>(null);
 const [copiedPayNumber, setCopiedPayNumber] = useState(false);
 // Auto-select the first enabled method once the store (and its
 // payment settings) load; keep the shopper's pick while it stays enabled.
 useEffect(() => {
   if (!store) return;
   const enabled = enabledCheckoutMethods(resolvePaymentSettings(store.storeConfig));
   setPaymentMethod((prev) => (enabled.includes(prev) ? prev : enabled[0]));
 }, [store]);
 const [orderNotes, setOrderNotes] = useState<string>('');
 // M5 Merchant OS checkout: promo code + stock validation message.
 const [promoCodeInput, setPromoCodeInput] = useState<string>('');
 const [stockError, setStockError] = useState<string>('');

 // Load store config: Supabase when configured, localStorage otherwise.
 useEffect(() => {
 let cancelled = false;
 const load = async () => {
 let found: Awaited<ReturnType<typeof loadTenantStore>>;
 try {
   found = await loadTenantStore(subdomain);
 } catch {
   if (cancelled) return;
   setStore(null);
   setStoreNotFound(false);
   setPendingHolding(null);
   setInactiveHolding(null);
   setStoreLoadError(true);
   return;
 }
 setStoreLoadError(false);
 if (cancelled) return;
 if (found && found.status !== 'pending') {
 const lite = await loadTemplateLite(found.templateId);
 const featMod = lite?.featured
   ? await import('./templateFeatures').catch(() => null)
   : null;
 const [pricingMod, newsletterMod] = await Promise.all([
   import('../../config/bundle-pricing').catch(() => null),
   import('../../config/newsletter-promo').catch(() => null),
 ]);
 // Bundle trim: EN dictionary is a lazy chunk — preload it during
 // the async store load for English stores so first render is
 // already translated (Arabic stores never download it).
 if (resolveStoreLanguage(found.storeConfig) === 'en') {
   await loadStoreEn();
 }
 if (cancelled) return;
 setTemplateLite(lite);
 setFeaturesModule(featMod);
 setPricingModule(pricingMod);
 setNewsletterModule(newsletterMod);
 setStore(found);
 setStoreNotFound(false);
 setPendingHolding(null);
 setInactiveHolding(null);
 return;
 }
 if (found && found.status === 'pending') {
 // Owner-readable pending tenant store: holding page, not the
 // storefront (it is not approved/live yet).
 setStore(null);
 setStoreNotFound(false);
 setPendingHolding({
   brandName: found.brandName,
   lang: resolveStoreLanguage(found.storeConfig),
 });
 setInactiveHolding(null);
 return;
 }
 // Not a live store. If this slug is a PENDING store (order under
 // review), show the branded holding page; unknown slugs keep the
 // existing not-found state (template slugs never reach here — App
 // renders the demo fallback for them first).
 const pending = await fetchPendingStoreBySlug(subdomain);
 if (cancelled) return;
 if (pending) {
 setStore(null);
 setStoreNotFound(false);
 setPendingHolding({ brandName: pending.brandName, lang: null });
 setInactiveHolding(null);
 return;
 }
 // LIFE-2: other-device/anon pending store. The existing
 // get_store_slug_status RPC (Pass A SQL) answers taken/free for
 // active+pending slugs; the active store already failed to load
 // above, so "taken" here means pending (or suspended) — show the
 // holding page instead of not-found/demo. Brand name is not in
 // that RPC, so the slug stands in until module2 extends it to
 // return status+brand_name (noted, no SQL edited here).
 // L2: server-safe status probe — distinguishes anon
 // suspended/archived from nonexistent once get_public_store_status
 // exists; null (RPC absent today) falls through unchanged.
 const publicStatus = await fetchPublicStoreStatus(subdomain);
 if (cancelled) return;
 if (publicStatus?.status === 'suspended' || publicStatus?.status === 'archived') {
 setStore(null);
 setStoreNotFound(false);
 setPendingHolding(null);
 setInactiveHolding({ kind: publicStatus.status, brandName: publicStatus.brandName });
 return;
 }
 if (publicStatus?.status === 'pending') {
 setStore(null);
 setStoreNotFound(false);
 setPendingHolding({ brandName: subdomain, lang: null });
 setInactiveHolding(null);
 return;
 }
 const slugTaken = await fetchStoreSlugTaken(subdomain);
 if (cancelled) return;
 if (slugTaken) {
 setStore(null);
 setStoreNotFound(false);
 setPendingHolding({ brandName: subdomain, lang: null });
 setInactiveHolding(null);
 return;
 }
 setStoreNotFound(true);
 setStore(null);
 setPendingHolding(null);
 setInactiveHolding(null);
 };
 setStore(null);
 setStoreNotFound(false);
 setPendingHolding(null);
 setInactiveHolding(null);
 setStoreLoadError(false);
 void load();
 return () => {
 cancelled = true;
 };
 }, [subdomain, storeLoadRetry]);

 // LIFE-4: restore this slug's cart once the active store (and its
 // current catalog) loads; LIFE-3: surface every price that moved
 // since the cart was saved, before any payment. Save on change —
 // but never before restore ran, or the initial [] would wipe it.
 // Cart scope = slug + store epoch: a reused slug (new owner) must
 // never inherit the previous store's cart, and switching slugs in
 // the same mounted component must reset, not leak, the cart.
 const cartScopeOf = (account: TenantStoreAccount): string => {
   const cfg = account.storeConfig as unknown as Record<string, unknown>;
   const epoch =
     (account as unknown as Record<string, unknown>).storeEpoch ??
     cfg.storeEpoch ?? cfg.ownerEpoch ?? cfg.epoch ??
     `${account.tenantId}:${account.createdAt}`;
   return `${subdomain}:${String(epoch).replace(/[^a-zA-Z0-9:_-]/g, '')}`;
 };
 useEffect(() => {
   // Slug changed under a mounted component: hard-reset shopper
   // state so store A's cart/promo/receipt/attempt can never be
   // submitted to store B.
   setCart([]);
   setCartPriceChanges([]);
   setCartDroppedNames([]);
   setPromoCodeInput('');
   setReceiptFile(null);
   checkoutAttemptRef.current = null;
   codAttemptRef.current = null;
   cartRestoredSlugRef.current = null;
 }, [subdomain]);
 useEffect(() => {
   if (!store || store.status !== 'active' || store.subdomain !== subdomain) return;
   const scope = cartScopeOf(store);
   if (cartRestoredSlugRef.current === scope) return;
   cartRestoredSlugRef.current = scope;
   const restored = restoreCartForSlug(scope, store.storeConfig.products);
   // Economy plan cap mirror (server sells first 40 visible):
   // restored lines past the cap drop with a notice, never checkout
   // into a server refusal after payment.
   const plan = String(store.planTier ?? store.storeConfig.planTier ?? 'standard').toLowerCase();
   const economy = plan !== 'pro' && plan !== 'custom' && plan !== 'custom_3d';
   let items = restored.items;
   let dropped = restored.droppedNames;
   if (economy) {
     const sellable = new Set(
       store.storeConfig.products.filter((prod) => prod.visible !== false).slice(0, 40).map((prod) => prod.id),
     );
     dropped = [...dropped, ...items.filter((i) => !sellable.has(i.id)).map((i) => i.name)];
     items = items.filter((i) => sellable.has(i.id));
   }
   setCart(items);
   setCartPriceChanges(restored.priceChanges);
   setCartDroppedNames(dropped);
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [store, subdomain]);
 useEffect(() => {
   if (!store || store.subdomain !== subdomain) return;
   const scope = cartScopeOf(store);
   if (cartRestoredSlugRef.current !== scope) return;
   saveCartForSlug(scope, cart);
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [cart, subdomain, store]);

 // L2 head sync (extends SEO-2): title / description / canonical /
 // og:url / og:locale / robots / <html lang/dir> per store + language,
 // for the active store AND every gate state. Canonical is always the
 // clean SITE_HOST/store/<slug> URL. Gate states are noindex.
 useEffect(() => {
   if (store && store.status === 'active') {
     const tagline = store.storeConfig.tagline?.trim();
     syncStoreHead({
       slug: subdomain,
       lang: storeLang,
       title: `${store.brandName} — Sketch Order`,
       description:
         tagline && tagline.length >= 12
           ? tagline.slice(0, 160)
           : storeLang === 'en'
             ? `${store.brandName} — shop online and order in minutes. Powered by Sketch Order.`
             : `${store.brandName} — تسوّق أونلاين واطلب في دقائق. متجر مستقل عبر Sketch Order.`,
       indexable: true,
     });
     return;
   }
   const gate: { kind: StoreGateKind; lang: StoreLanguage; brandName?: string | null } | null =
     store && store.status !== 'active'
       ? {
           kind:
             store.status === 'suspended' || store.status === 'archived' || store.status === 'pending'
               ? store.status
               : 'unavailable',
           lang: storeLang,
           brandName: store.brandName,
         }
       : pendingHolding
         ? { kind: 'pending', lang: pendingHolding.lang ?? routeLang ?? 'ar', brandName: pendingHolding.brandName }
         : inactiveHolding
           ? { kind: inactiveHolding.kind, lang: routeLang ?? 'ar', brandName: inactiveHolding.brandName }
           : storeNotFound
             ? { kind: 'not_found', lang: routeLang ?? 'ar' }
             : null;
   if (gate) {
     const copy = STORE_GATE_COPY[gate.kind][gate.lang];
     syncStoreHead({
       slug: subdomain,
       lang: gate.lang,
       title: gate.brandName
         ? `${gate.brandName} — ${copy.title} | Sketch Order`
         : `${copy.title} | Sketch Order`,
       description: copy.body,
       indexable: false,
     });
     return;
   }
   // Loading: pin canonical/lang/dir only; title/description land with
   // the resolved state above (no wrong-store flash).
   syncStoreHead({ slug: subdomain, lang: routeLang ?? storeLang, indexable: false });
 }, [store, storeNotFound, pendingHolding, inactiveHolding, subdomain, storeLang, routeLang]);
 // Restore platform <html lang/dir> when leaving the store route.
 useEffect(() => {
   const prevLang = document.documentElement.lang;
   const prevDir = document.documentElement.dir;
   return () => {
     if (prevLang) document.documentElement.lang = prevLang;
     if (prevDir) document.documentElement.dir = prevDir;
   };
 }, []);

 // Easy-orders flags, resolved early (store may still be loading) so the
 // social-proof effect below can depend on them without breaking hook
 // order. Everything the variant renders reads `eo` — a future template
 // only changes its meta entry in studioData.ts.
 const templateMetaEarly = templateLite ?? undefined;
 const isEasyOrders = templateMetaEarly?.layout === 'easyOrders';
 const eo: EasyOrdersOptions = templateMetaEarly?.eo ?? {};
 // Shared template features (templateFeatures map), resolved early so
 // the countdown ticker below can depend on them. Undefined for the
 // 186 existing templates — every use below tolerates that.
 const features: TemplateFeatures | undefined = featuresModule?.getTemplateFeatures(store?.templateId);
 const showCountdown = (isEasyOrders && (eo.countdown ?? false)) || (features?.countdown ?? false);

 // Paradigm storefronts (Batch 14) need an explicit desktop/mobile
 // layout: the live store derives it from the real viewport (the
 // Studio preview frame is a fixed deviceWidth with a CSS scale, so
 // viewport breakpoints do not track the frame width there — the
 // Studio passes its own layout instead).
 const [isDesktopLayout, setIsDesktopLayout] = useState(
 () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches,
 );
 useEffect(() => {
 const mq = window.matchMedia('(min-width: 1024px)');
 const onChange = () => setIsDesktopLayout(mq.matches);
 mq.addEventListener('change', onChange);
 return () => mq.removeEventListener('change', onChange);
 }, []);

 // Social-proof toast: best-effort load of the store's REAL orders.
 // Under strict RLS an anonymous storefront cannot read tenant_orders,
 // so this normally resolves empty (local fallback) and nothing shows.
 // When the merchant views their own store signed in, real orders load
 // and the toast shows the latest one. Never invent names or times.
 useEffect(() => {
 if (!isEasyOrders || !(eo.socialProofToast ?? false)) return;
 let cancelled = false;
 loadTenantOrders(subdomain)
 .then((list) => { if (!cancelled) setRecentOrders(list.filter((o) => o.status !== 'cancelled')); })
 .catch(() => { if (!cancelled) setRecentOrders([]); });
 return () => { cancelled = true; };
 }, [isEasyOrders, eo.socialProofToast, subdomain]);

 useEffect(() => {
 if (!showCountdown) return;
 // MT-5: countdown ticks only while visible; refresh on return.
 return startVisibilityPoll(() => setEoNow(Date.now()), 1000);
 }, [showCountdown]);

 useEffect(() => {
 if (!isEasyOrders || !(eo.socialProofToast ?? false) || !recentOrders || recentOrders.length === 0 || toastDismissed) return;
 const show = setTimeout(() => setToastVisible(true), 4000);
 const hide = setTimeout(() => setToastVisible(false), 14000);
 return () => { clearTimeout(show); clearTimeout(hide); };
 }, [isEasyOrders, eo.socialProofToast, recentOrders, toastDismissed]);

 // Button sounds (Task 7) + scroll-reveal (Task 7b) — these hooks MUST
 // stay ABOVE the `if (storeNotFound)` / `if (!store)` early returns
 // below. React requires the same hooks in the same order on every
 // render; the loading render returns early, so any hook placed after
 // those returns runs only on the loaded render and React throws
 // "Rendered more hooks than during the previous render" and unmounts
 // the whole page — that was the b858ae1 blank-black-store regression.
 // `store` is null while loading, so both read it defensively.
 // Module 4: load the merchant/template font (+ TextHighlightRule
 // fonts) dynamically; idempotent, no-ops while loading. Above the
 // early returns like the hooks around it.
 const liveFontStack =
   store?.storeConfig.fontFamily ?? templateLite?.fontFamily;
 const liveHighlightFonts = (store?.storeConfig.textHighlights ?? [])
   .map((rule) => rule.fontFamily)
   .filter(Boolean)
   .join('|');
 const liveDisplayFont = store
   ? designWorldVarsForLite(store.storeConfig, templateLite?.designWorld)['--dw-display-font']
   : undefined;
 const liveCatalogDisplayFont = store ? templateLite?.displayFont : undefined;
 useEffect(() => {
   // Store on demand (Task B), one batched CSS2 request.
   ensureGoogleFontsLoaded(
     liveFontStack,
     liveDisplayFont,
     liveCatalogDisplayFont,
     "'Playfair Display', 'Amiri', serif",
     ...liveHighlightFonts.split('|'),
   );
 }, [liveFontStack, liveHighlightFonts, liveDisplayFont, liveCatalogDisplayFont]);
 const soundsEnabledFlag = store?.storeConfig.soundsEnabled;
 useEffect(() => {
 const enabled = soundsEnabledFlag !== false;
 setSoundsOn(enabled);
 setSoundEnabled(enabled);
 }, [soundsEnabledFlag]);
 // Scroll-reveal: .reveal sections fade/slide in as they enter view;
 // re-observed when the page or catalog changes. No-ops while loading
 // (the root div is not mounted yet), then observes on the loaded render.
 useRevealOnScroll(tenantRootRef, [activePage, store?.storeConfig.products.length]);
 useZeroDelayFirstRow([activePage, store?.storeConfig.products.length]);
 // Motion effects (Module 2): the merchant's Studio picks, resolved from
 // store_config (undefined on pre-module stores -> balanced defaults,
 // explicit [] -> none). Above the early returns like the hooks around it;
 // mountKey re-attaches once the async store load mounts the root.
 const tenantMotionEffects = resolveMotionEffects(store?.storeConfig);
 const tenantSuppressMarquee =
   (isEasyOrders ? (eo.announcement ?? 'none') : 'shipping') === 'marquee' ||
   (features?.marquee ?? false);
 useMotionEffects(tenantRootRef, tenantMotionEffects, {
   suppressMarqueeStrip: tenantSuppressMarquee,
   mountKey: store ? subdomain : 'loading',
 });
 // Phase 5 Module 3 header-height measurement — these hooks MUST stay
 // above the early returns too (same b858ae1 rule as above): the header
 // is only mounted on the loaded render, so the effect no-ops while
 // loading (ref null) and measures once the store loads — deps are
 // [activePage, store] because the live store's axes never change after
 // load, and the ResizeObserver re-measures on any height change.
 const liveHeaderRef = useRef<HTMLElement | null>(null);
 const [liveHeaderH, setLiveHeaderH] = useState(64);
 useLayoutEffect(() => {
   const el = liveHeaderRef.current;
   if (!el) return;
   const measure = () => {
     if (el.offsetHeight > 0) setLiveHeaderH(el.offsetHeight);
   };
   measure();
   const ro = new ResizeObserver(measure);
   ro.observe(el);
   return () => ro.disconnect();
 }, [activePage, store]);

 if (pendingHolding) {
 return (
 <StoreGatePage
   kind="pending"
   slug={subdomain}
   lang={pendingHolding.lang ?? routeLang ?? 'ar'}
   brandName={pendingHolding.brandName}
   onBackToHome={onBackToHome}
 />
 );
 }

 if (inactiveHolding) {
 return (
 <StoreGatePage
   kind={inactiveHolding.kind}
   slug={subdomain}
   lang={routeLang ?? 'ar'}
   brandName={inactiveHolding.brandName}
   onBackToHome={onBackToHome}
 />
 );
 }

 if (storeNotFound) {
 return (
 <StoreGatePage
   kind="not_found"
   slug={subdomain}
   lang={routeLang ?? 'ar'}
   onBackToHome={onBackToHome}
 />
 );
 }

 if (storeLoadError && !store) {
 const en = (routeLang ?? storeLang) === 'en';
 return (
 <div dir={en ? 'ltr' : 'rtl'} className="flex min-h-screen w-full items-center justify-center bg-[#0D0F12] px-4 py-6 text-white">
   <div className="max-w-md space-y-4 text-center">
     <p className="text-2xl font-black">{en ? 'The store could not load right now' : 'المتجر ما اتحمّلش دلوقتي'}</p>
     <p className="font-bold text-white/70">{en ? 'A temporary connection problem — this does not mean the store does not exist.' : 'مشكلة مؤقتة في الاتصال — ده مش معناه إن المتجر مش موجود.'}</p>
     <button type="button" onClick={() => setStoreLoadRetry((n) => n + 1)} className="min-h-11 rounded-full bg-[#C2410C] px-6 py-2.5 font-black text-white hover:bg-[#9A3412]">
       {en ? 'Retry' : 'حاول تاني'}
     </button>
   </div>
 </div>
 );
 }

 if (!store) {
 const en = (routeLang ?? storeLang) === 'en';
 const b = 'animate-pulse bg-white/10';
 return (
 <div role="status" aria-busy={!storeSlowLoading} data-page-skeleton className="min-h-[100dvh] w-full bg-[#0D0F12] px-4 py-6 text-white [overflow-anchor:none]">
   <div className="mx-auto w-full max-w-5xl space-y-4">
     <div className="flex h-16 items-center justify-between"><div className={`h-8 w-32 rounded-full ${b}`} /><div className={`h-11 w-11 rounded-full ${b}`} /></div>
     <div className={`min-h-[320px] rounded-3xl sm:min-h-[420px] ${b}`} />
     <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[0,1,2,3].map((i) => <div key={i} className="space-y-2"><div className={`aspect-[4/5] rounded-2xl ${b}`} /><div className={`h-4 w-4/5 rounded-full ${b}`} /><div className={`h-4 w-2/5 rounded-full ${b}`} /></div>)}</div>
     <p className="pt-2 text-center text-sm font-black opacity-70">{en ? 'Loading the store...' : st('جاري تحميل المتجر المستقل...')}</p>
     {storeSlowLoading ? (
       <div data-slow-retry className="mx-auto max-w-md space-y-3 rounded-3xl border-2 border-white/20 bg-white/5 p-5 text-center">
         <p className="text-sm font-black">{en ? 'This is taking longer than usual. Check your connection and retry.' : 'التحميل طول شوية — اتأكد من النت وحاول تاني.'}</p>
         <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-full bg-[#C2410C] px-6 py-2.5 text-sm font-black text-white">{en ? 'Retry' : 'حاول تاني'}</button>
       </div>
     ) : null}
   </div>
 </div>
 );
 }

 // LIFE-1 (Pass A): TOP-LEVEL status gate — every branch below
 // (paradigm, product page, standard/easyOrders) is shoppable, so a
 // non-active store must stop HERE, before any cart/checkout/receipt
 // upload. Before this, suspended paradigm/product branches sold
 // normally and the server only rejected at submit — after the
 // shopper had already transferred money. Pending keeps its holding
 // page above; suspended/archived/unknown get this Arabic gate.
 if (store.status !== 'active') {
 return (
 <StoreGatePage
   kind={
     store.status === 'suspended' || store.status === 'archived' || store.status === 'pending'
       ? store.status
       : 'unavailable'
   }
   slug={subdomain}
   lang={storeLang}
   brandName={store.brandName}
   onBackToHome={onBackToHome}
 />
 );
 }

 const { storeConfig } = store;
 // One-point currency label: ج.م prints as EGP in an English store
 // (and EGP as ج.م in Arabic); merchant-set currencies pass through.
 const currencyLabel = storeCurrencyLabel(storeConfig.currency, storeLang);
 // Category tabs from actual resolved products (preferred config
 // order); a stale/orphaned selection fails safe to الكل so the
 // grid is never empty while products exist (Task A).
 const { tabs: liveCategories, active: effectiveCategory } =
  deriveActiveCategories(storeConfig.products, {
   selected: selectedCategory,
   preferredOrder: storeConfig.categories,
  });
 const templateMeta = templateLite ?? undefined;
 // Hero image for the image-led heroes below (the collectionCard hero
 // and the 'none' fallback): the merchant's uploaded hero image wins,
 // then the template's cover, then the first product photo — so the top
 // of the store never renders a blank block.
 const collectionHeroImg = storeConfig.images?.hero ?? templateMeta?.previewImage ?? storeConfig.products[0]?.imageUrl;
 // Hero title: the store's own tagline wins — unless it is just the
 // template description (stamped at approval for orders placed without
 // the Studio, where the approval falls back to templateMeta.description),
 // in which case the tagline map wins, then the store name. The template
 // description is never a hero title (tech-market case: a paragraph of
 // description text rendered as the big <h1>).
 // Cross-template bleed guard (nbt): a tagline that is exactly another
 // template's default hero line never renders on this store — fall back
 // to the own template's hero line, then the store name. (Load-path
 // sanitize in storePersistence already cleans this; this is the
 // render-side belt-and-braces for any config that reaches here raw.)
 const displayTagline =
  foreignTemplateHeroFallback(storeConfig.tagline, store.templateId, storeConfig.storeName, templateMeta?.tagline) ??
  storeConfig.tagline;
 const heroTitle =
  displayTagline && displayTagline !== templateMeta?.description
  ? displayTagline
  : templateMeta?.tagline || storeConfig.storeName;
 // The merchant's uploaded logo (Studio -> order -> approval stamps it
 // into store_config.images) — shown in the header brand slot when
 // present; the store-name text is the fallback so stores without a
 // logo render exactly as before.
 const storeLogoImg = storeConfig.images?.logo;
 // Banner image for the 'banner' hero axis: the merchant's uploaded
 // banner wins, then the first product photo (previous behavior).
 const storeBannerImg = storeConfig.images?.banner ?? storeConfig.products[0]?.imageUrl;
 // Header brand slot: logo image when the merchant uploaded one, else
 // the store-name text in the branch's own typography. `useSpan`
 // keeps the standard header's <span> fallback identical.
 const storeBrand = (textClassName: string, _imgClassName: string, useSpan = false) =>
   storeLogoImg ? (
     <span className="inline-flex min-w-0 items-center gap-2">
       <BrandLogoMark
         templateSlug={store.templateId}
         niche={storeConfig.niche}
         storeName={storeConfig.storeName}
         customLogoUrl={storeLogoImg}
         frameStyle={storeConfig.logoFrameStyle}
         size={34}
         background="var(--acc,#D9722B)"
         color="var(--on-acc,#FFFFFF)"
         surfaceColor={liveCardBg}
       />
       {storeConfig.showStoreNameWithLogo !== false && (
         useSpan ? (
           <span className={textClassName}><Bdi>{storeConfig.storeName}</Bdi></span>
         ) : (
           <span className={textClassName} style={{ fontFamily: "'Playfair Display', serif" }}>
             {storeConfig.storeName}
           </span>
         )
       )}
     </span>
   ) : (
     <span className="inline-flex min-w-0 items-center gap-2">
       <BrandLogoMark
         templateSlug={store.templateId}
         niche={storeConfig.niche}
         storeName={storeConfig.storeName}
         size={34}
         background="var(--acc,#D9722B)"
         color="var(--on-acc,#FFFFFF)"
       />
       {useSpan ? (
         <span className={textClassName}><Bdi>{storeConfig.storeName}</Bdi></span>
       ) : (
         <span className={textClassName} style={{ fontFamily: "'Playfair Display', serif" }}>
           {storeConfig.storeName}
         </span>
       )}
     </span>
   );
 // The Studio color-scheme choice travels with the order into
 // store_config.colorSchemeId — apply it here so the bought site looks
 // like the customized preview: accent via the --acc var (used by the
 // accent classes below), page/card backgrounds, text colour, and dark
 // handling. No scheme id → today's behavior unchanged.
 const liveScheme = getColorScheme(storeConfig.colorSchemeId);
 // Colour mode (Studio dark/light toggle): config.colorMode flips the
 // scheme/template tone into accent-tinted opposite surfaces via the
 // same applyColorMode the Studio preview runs, so preview = live.
 // Absent/same-as-native -> tone unchanged. liveTone is only set when
 // a scheme exists OR the mode actually flipped, preserving the old
 // class-based surfaces for native no-scheme stores byte-for-byte.
 // The merchant's stamped accentColor wins (it is what the preview
 // showed; scheme/template accent are the fallbacks for old stores).
 const liveAccent = storeConfig.accentColor ?? liveScheme?.accent ?? templateMeta?.accentColor ?? '#D9722B';
 const liveToneRaw = applyColorMode(
  {
   accent: liveAccent,
   bgPage: liveScheme?.bgPage ?? templateMeta?.bgPage ?? '#FAFAFA',
   cardBg: liveScheme?.cardBg ?? templateMeta?.cardBg ?? '#FFFFFF',
   textColor: liveScheme?.textColor ?? templateMeta?.textColor ?? '#0F172A',
  },
  storeConfig.colorMode,
 );
 const liveModeFlipped = liveToneRaw.dark !== (liveScheme ? liveScheme.dark : (templateMeta?.dark ?? false));
 const liveTone = liveScheme || liveModeFlipped ? liveToneRaw : undefined;
 const isDarkTemplate = eoDarkOverride ?? liveToneRaw.dark;
 const liveCardBg = liveTone?.cardBg;
 // Easy-orders derived switches (all from `eo`, with defaults, so a new
 // template can omit them). Palette comes from accentColor/bgPage/cardBg
 // via the --acc var and liveScheme, as always.
 const eoAnnouncement = isEasyOrders ? (eo.announcement ?? 'none') : 'shipping';
 // Shared template features: the marquee reuses the eo marquee track;
 // a feature template shows it even when its eo announcement is not
 // 'marquee'. When it shows, the generic shipping strip stays hidden
 // so the store does not get two announcement strips.
 const showMarquee = eoAnnouncement === 'marquee' || (features?.marquee ?? false);
 // Module 3: contrast-safe tokens for the live store. --acc is the
 // ink-safe accent SURFACE (accentInk >= 7:1 on it); accent-as-text
 // uses --acc-text (>= 4.5:1 on card + page); raw accent survives as
 // --acc-raw for decorative fx. See utils/theme-contrast.ts.
 const livePalette = deriveSafePalette(liveToneRaw);
 const liveOnAcc = livePalette.accentInk;
 const bundleRule = pricingModule?.bundleRuleForTemplate(store.templateId) ?? features?.bundle;
 const isEconomyStore = !['pro', 'custom', 'custom_3d'].includes(
   String(store.planTier ?? storeConfig.planTier ?? 'standard').toLowerCase(),
 );
 const eoHeaderKind = isEasyOrders ? (eo.header ?? 'centered') : 'standard';
 const eoHeaderCentered = eoHeaderKind === 'centered';
 const eoHeaderAccent = isEasyOrders && (eo.headerAccent ?? false);
 // Size guide for the product detail (B11): the owner's stored guide
 // wins, then the template's own guide, then the shared default for
 // clothing niches. Other niches get no guide at all.
 const sizeGuide = effectiveSizeGuide(storeConfig.sizeGuide, eo.sizeGuide, storeConfig.niche);
 // Storefront layout AXES — resolved ONCE from the SAVED store config
 // (tenant_stores.store_config, loaded as store.storeConfig — see
 // loadTenantStore → tenantStoreRowToAccount in storePersistence.ts)
 // + the template id, via the same resolveStoreLayout() the Studio
 // preview calls with the draft config, so preview = bought store.
 // Old stores without a saved layoutPreset fall back to the
 // template-derived preset inside the resolver. The preset id below
 // only feeds the family (minor flavor: look-cards for large-cards in
 // lookbook stores); every structural branch keys off `axes`.
 const resolvedPresetId = storeConfig.layoutPreset && layoutPresetById(storeConfig.layoutPreset)
  ? storeConfig.layoutPreset
  : storeLayoutForLite(store.templateId, templateMeta?.category);
 // `rawAxes` keeps the merchant's chosen variant values (incl. the new
 // per-section values); `axes` is their structural base (sectionVariants
 // normalizeAxes) and `variantCls` carries the root classes that style
 // the chosen variants in index.css.
 const rawAxes = resolveStoreLayoutLite(storeConfig, store.templateId, templateMeta?.category);
 const axes = normalizeAxes(rawAxes);
 // QA 2026-12-14 (worker C): live-store carousel parity with Studio —
 // real arrows/drag rail instead of falling through to the grid.
 const ProductsShell = axes.products === 'carousel' ? StorefrontCarousel : 'div';
 // Storefront sections (Studio "الأقسام"): the home-flow order the
 // merchant chose, and the per-block toggles. Missing keys on old
 // configs read as ON (see isSectionOn). Pinned (non-orderable) slots:
 // chrome -30..-10, pages nav 15, template features 35, shop-the-look
 // 55, before/after + FAQ 65, footer 80, bottom spacers 90.
 const liveFlowOrder = effectiveSectionOrder(storeConfig.sectionOrder);
 const liveOrderOf = (key: OrderableSectionKey) => 10 + liveFlowOrder.indexOf(key) * 10;
 // bestSellers hides the products grid on HOME only — the products /
 // offers pages always show it (same rule as the Studio preview).
 const showBestSellersLive = activePage !== 'home' || isSectionOn(storeConfig, 'bestSellers');
 // <main> holds the grid AND the in-main category controls (text-links
 // / list / select). On home with bestSellers off it renders only when
 // those controls are live — otherwise it would leave an empty padded
 // shell between the flow and the footer.
 const liveMainHasInMainCategories =
  (activePage === 'home' || activePage === 'products') &&
  (axes.categories === 'text-links' || axes.categories === 'list' || axes.categories === 'select') &&
  isSectionOn(storeConfig, 'categoriesBar');
 const showLiveMain = showBestSellersLive || liveMainHasInMainCategories;
 const variantCls = sectionVariantClasses(rawAxes);
 const layoutFamily = layoutFamilyForPreset(resolvedPresetId);
 // Minor family flavor only: lookbook stores render large-cards
 // products as full-width look cards; all other branches key off axes.
 const isLookbookFamily = layoutFamily === 'lookbook';
 const isHeaderStandard = axes.header === 'standard';
 // Full-bleed hero system: the generic hero no longer hosts an overlay
 // header (that lived inside the old 'dark' SmartHeroBanner), so the
 // sticky header always renders above the hero — cart/menu stay reachable.
 const showOverlayHeader = false;
 // Phase 5 Module 3 sticky contract — the header is ALWAYS sticky now
 // (the old `tabs` -> `relative` made it scroll away while the tabs
 // stuck alone at the top, audit §2b); the tabs row sticks BELOW it at
 // the header's measured height (mobile rows 54px, desktop navbar
 // 72px, eo headers taller — measured, not hardcoded). When the header
 // is the transparent overlay it does not render at all, so the tabs
 // stick at top-0 and carry the brand (see the tabs row below).
 const isProductsRows = axes.products === 'rows';
 const isProductsMenuList = axes.products === 'menu-list';
 const isProductsLargeCards = axes.products === 'large-cards';
 const isProductsGallery = axes.products === 'gallery';
 // Product grid classes per products axis. grid-2 keeps the classic
 // 2/3/4-col responsive grid (classic-1 unchanged); grid-3 caps at 3.
 // FIX1 mobile cap: never >=3 cols on a phone (3 starts at md/tablet);
 // editorial card style = 1 col mobile. gap-3 px-3.5 native.
 const productGridClass = isProductsLargeCards
  ? 'grid grid-cols-1 max-w-2xl mx-auto gap-6 flex-1 min-w-0'
  : axes.products === 'grid-3'
  ? `grid ${templateMeta?.cardStyle === 'editorial' ? 'grid-cols-1' : 'grid-cols-2'} md:grid-cols-3 gap-3 px-3.5 md:gap-6 lg:gap-7 flex-1 min-w-0`
  : isProductsGallery
  ? 'grid grid-cols-2 gap-3 px-3.5 md:gap-6 flex-1 min-w-0'
  : `grid ${templateMeta?.cardStyle === 'editorial' ? 'grid-cols-1' : 'grid-cols-2'} md:grid-cols-3 lg:grid-cols-4 gap-3 px-3.5 md:gap-6 flex-1 min-w-0`;
 const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
 // Module 3 mobile header contract (every header axis / 10 styles via
 // their normalized bases): w-full overflow-hidden px-3 h-[52px]
 // grid-cols-[auto_1fr_auto]; brand max-w-[140px] truncate; end =
 // 28px lang pill + 32px cart + 32px menu. No inline nav/search/
 // sound/dark toggles on mobile — the ≡ drawer carries them.
 // Desktop rows below keep the horizontal nav exactly as before.
 const mobileHeaderDark = isDarkTemplate || eoHeaderAccent;
 const mobileBrand = (
   <span data-header-brand="mobile" className="flex max-w-[140px] min-w-0 items-center gap-1.5 overflow-hidden">
     <BrandLogoMark
       templateSlug={store.templateId}
       niche={storeConfig.niche}
       storeName={storeConfig.storeName}
       customLogoUrl={storeLogoImg}
         frameStyle={storeConfig.logoFrameStyle}
       size={28}
       background="var(--acc,#D9722B)"
       color="var(--on-acc,#FFFFFF)"
     />
     {!(storeLogoImg && storeConfig.showStoreNameWithLogo === false) && (
       <span className="min-w-0 flex-1 truncate text-[15px] leading-tight font-black">
         <Bdi>{storeConfig.storeName}</Bdi>
       </span>
     )}
   </span>
 );
 const mobileHeaderEnd = (
   <span className="flex shrink-0 items-center gap-1.5">
     <StoreLanguagePill dark={mobileHeaderDark} value={storeLang} onChange={handleCustomerLangChange} />
     <button
       type="button"
       onClick={() => { playClick(); setIsCartOpen(true); }}
       className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] shadow-sm transition-transform active:scale-95"
       aria-label={st('السلة')}
       data-header-cart="mobile"
     >
       <ShoppingBag className="h-4 w-4" />
       {cartCount > 0 && (
         <span className="absolute -top-1 -end-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-950 px-0.5 text-[10px] font-black text-white ring-1 ring-white/40">
           {cartCount}
         </span>
       )}
     </button>
     <button
       type="button"
       onClick={() => { playClick(); setEoMenuOpen(true); }}
       className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-slate-500/10 transition-colors"
       aria-label={st('القائمة')}
       aria-haspopup="dialog"
       data-header-menu="mobile"
     >
       <Menu className="h-5 w-5" strokeWidth={2} />
     </button>
   </span>
 );
 const mobileHeaderRow = (
   <div
     data-header-mobile=""
     className="grid h-[52px] w-full grid-cols-[auto_1fr_auto] items-center gap-2 overflow-hidden px-3 lg:hidden"
   >
     {mobileBrand}
     <span aria-hidden="true" className="min-w-0" />
     {mobileHeaderEnd}
   </div>
 );
 const eoBuyLabel = eo.buyCtaLabel ?? st('إتمام الطلب');
 const eoHeroProduct = storeConfig.products[0];
 // Countdown (real target from storeConfig.offerEndsAt; hidden when unset).
 const eoOfferEnd = storeConfig.offerEndsAt ? new Date(storeConfig.offerEndsAt).getTime() : 0;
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
 // Compare tray (live store only).
 const eoCompareProducts = storeConfig.products.filter((p) => compareIds.includes(p.id));
 // How many real orders contain this product (social proof, real data only).
 const eoBoughtCount = (productId: string) =>
 (recentOrders ?? []).filter((o) => o.items.some((i) => i.id === productId)).length;
 // Latest real order for the toast (null → no toast).
 const toastOrder = (recentOrders ?? [])[0] ?? null;
 const toastFirstName = toastOrder ? toastOrder.customerName.split(' ')[0] : '';
 const toastProductName = toastOrder?.items[0]?.name ?? st('منتج من المتجر');
 const toastMinutes = toastOrder ? Math.max(1, Math.round((Date.now() - (parseOrderTimestamp(toastOrder.createdAt)?.getTime() ?? Date.now())) / 60000)) : 0; // TZ-3: legacy Arabic strings parse as Cairo, never Invalid/NaN
 const toastAgo = toastMinutes < 60
 ? (storeLang === 'en' ? `${toastMinutes} min ago` : `قبل ${toastMinutes} دقيقة`)
 : toastMinutes < 1440
 ? (storeLang === 'en' ? `${Math.floor(toastMinutes / 60)} h ago` : `قبل ${Math.floor(toastMinutes / 60)} ساعة`)
 : (storeLang === 'en' ? `${Math.floor(toastMinutes / 1440)} d ago` : `قبل ${Math.floor(toastMinutes / 1440)} يوم`);

 const handleAddToCart = (product: CustomProduct, sizeIn = selectedSize, color = selectedColor, qty = 1) => {
 if (store.status !== 'active') return; // LIFE-1 gate (defense in depth)
 // Economy plan cap mirror: server sells only the first 40 visible
 // products — block here instead of refusing at checkout.
 if (isEconomyStore) {
   const visibleIdx = storeConfig.products.filter((prod) => prod.visible !== false).findIndex((prod) => prod.id === product.id);
   if (visibleIdx >= 40) { setStockError(st('المنتج ده مش متاح للطلب دلوقتي')); return; }
 }
 // VariantPolicy: never stamp an apparel letter / shoe number on a
 // product whose policy is none; direct add always works.
 const size = sanitizeCartSize(product, sizeIn, { niche: storeConfig.brandNiche ?? storeConfig.niche, decision: storeConfig.variantDecision ?? null, variantsOverride: storeConfig.variantsOverride ?? null });
 if (isSoldOut(product)) return; // Module 7: نفذت الكمية never enters the cart
 // M5: clamp to tracked stock (variant-aware); untracked = unlimited.
 const tracked = stockOf(product, size, color);
 if (tracked !== null && tracked <= 0) { setStockError(`«${product.name}» ${st('نفذت الكمية')}`); return; }
 const inCart = cart.filter((i) => i.id === product.id && i.selectedSize === size && i.selectedColor === color)
   .reduce((sum, i) => sum + i.quantity, 0);
 qty = clampQtyToStock(product, qty, size, color);
 if (tracked !== null) qty = Math.max(0, Math.min(qty, tracked - inCart));
 if (qty <= 0) { setStockError(storeLang === 'en' ? `«${product.name}» — only ${tracked} left, that is all the stock available` : `«${product.name}» متبقي ${tracked} فقط — دي كل الكمية المتاحة`); return; }
 setStockError('');
 playCashSound();
 setAddedToast(true);
 if (addedToastTimer.current) window.clearTimeout(addedToastTimer.current);
 addedToastTimer.current = window.setTimeout(() => setAddedToast(false), 1800);
 playButtonPop();
 flyToCart();
 setCart((prev) => {
 // A line is one product + one size + one colour: the same product
 // in another colour/size is a separate line, never merged into it.
 const existing = prev.find(
 (item) => item.id === product.id && item.selectedSize === size && item.selectedColor === color
 );
 if (existing) {
 return prev.map((item) =>
 item.id === product.id && item.selectedSize === size && item.selectedColor === color
 ? { ...item, quantity: item.quantity + qty }
 : item
 );
 }
 return [
 ...prev,
 {
 ...product,
 quantity: qty,
 selectedSize: size,
 selectedColor: color,
 },
 ];
 });
 };

 // Open a product's dedicated page and reset the quick-add selectors to
 // the product's own first colour/size. Always reset (empty when the
 // product defines none) so a previous product's size/colour never
 // leaks into this product's cart line. The page itself (shared
 // StoreProductPage) owns its own qty/gallery/size/colour state.
 const openProduct = (prod: CustomProduct) => {
 playClick();
 setActiveProduct(prod);
 // The product page is a full view: start at its top.
 window.scrollTo(0, 0);
 setSelectedSize(variantPolicyFor(prod, { niche: storeConfig.brandNiche ?? storeConfig.niche, decision: storeConfig.variantDecision ?? null, variantsOverride: storeConfig.variantsOverride ?? null }).defaultOption);
 setSelectedColor(prod.colors && prod.colors.length > 0 ? prod.colors[0].name : '');
 };

 const handleUpdateQty = (index: number, delta: number) => {
 playClick();
 setCart((prev) => {
 const updated = [...prev];
 const line = updated[index];
 const catalogProduct = storeConfig.products.find((prod) => prod.id === line.id) ?? line;
 const nextQty = line.quantity + delta;
 updated[index] = { ...line, quantity: delta > 0 ? clampQtyToStock(catalogProduct, nextQty, line.selectedSize, line.selectedColor) : nextQty };
 if (updated[index].quantity <= 0) {
 return updated.filter((_, i) => i !== index);
 }
 return updated;
 });
 };

 // Bundle pricing (templateFeatures): the cart lines below are the
 // DISCOUNTED lines, so the bundle discount flows into the subtotal,
 // the checkout items and the order total — not just the display.
 const bundleResult = pricingModule
   ? pricingModule.applyBundlePricing(cart, bundleRule, pricingModule.codQtyOptionsForTemplate(store.templateId))
   : featuresModule
     ? featuresModule.applyBundlePricing(cart, bundleRule)
     : { lines: cart, discount: 0, applied: false };
 const cartSubtotal = bundleResult.lines.reduce((sum, item) => sum + item.price * item.quantity, 0);
 // Free shipping: canonical config threshold (the server's table)
 // first — eo/features literals are display copy and must not win.
 const freeShipThreshold =
   pricingModule?.freeShippingThresholdForTemplate(store.templateId) ??
   eo.freeShippingThreshold ??
   features?.freeShippingThreshold;
 const eoFreeShipReached = ((freeShipThreshold ?? 0) > 0 && cartSubtotal >= (freeShipThreshold ?? 0)) || (bundleResult.freeShipping ?? false);
 // M5: merchant's own shipping config when set (per-governorate /
 // default / free threshold); absent settings = legacy flat 50.
 const merchantSettings = storeConfig.merchantSettings;
 const shippingFee = eoFreeShipReached
   ? 0
   : shippingFeeFor(merchantSettings, customerGov, cartSubtotal, freeShipThreshold);
 // AHLAN10 opt-in (merchant-enabled only, default off) + economy
 // promo gate mirror the server: merchant codes are Pro-only,
 // the explicitly-enabled welcome code works on every plan.
 const newsletterPromo = newsletterModule?.resolveNewsletterPromo(storeConfig);
 const promo = promoDiscountFor(
   isEconomyStore && merchantSettings ? { ...merchantSettings, promoCodes: undefined } : merchantSettings,
   promoCodeInput,
   cartSubtotal,
   storeConfig,
 );
 const promoDiscount = promo?.discount ?? 0;
 const discountedSubtotal = Math.max(0, cartSubtotal - promoDiscount);
 const grandTotal = discountedSubtotal + shippingFee;
 // Wave-2: prepaid (InstaPay / Vodafone Cash) really is -5% on the
 // goods subtotal — the checkout display AND the saved order total use
 // checkoutTotal, so the discount the copy promises actually applies.
 // Module 2: merchant payment gateways drive methods, prepaid
 // discount % and COD fee — only enabled methods ever render.
 const paymentSettings = resolvePaymentSettings(storeConfig);
 // No fake card: a gateway public key without a checkout URL
 // cannot collect payment — never offer it (server mirrors this).
 const availablePayMethods = enabledCheckoutMethods(paymentSettings).filter(
   (method) => method !== 'card' || !!paymentSettings.onlineGateway.checkoutUrl,
 );
 const activePayMethod = availablePayMethods.includes(paymentMethod)
   ? paymentMethod
   : availablePayMethods[0];
 const prepaidDiscountPct = discountPctFor(paymentSettings, activePayMethod);
 const prepaidDiscountAmount = prepaidDiscountPct > 0
   ? discountedSubtotal - prepaidPrice(discountedSubtotal, prepaidDiscountPct)
   : 0;
 const codFeeAmount = activePayMethod === 'cash_on_delivery'
   ? Math.max(0, paymentSettings.cod.extraFeeEgp || 0)
   : 0;
 const checkoutTotal = discountedSubtotal - prepaidDiscountAmount + shippingFee + codFeeAmount;
 const receiptRequired =
   (activePayMethod === 'instapay' && paymentSettings.instapay.requireReceipt) ||
   (activePayMethod === 'vodafone_cash' && paymentSettings.vodafoneCash.requireReceipt);
 const cartStockIssues = validateCartStock(cart, storeConfig.products);
 // LIFE-3 price-change notice (cart drawer + checkout, before payment).
 const cartPriceNotice = (cartPriceChanges.length > 0 || cartDroppedNames.length > 0) ? (
 <div data-cart-price-notice role="alert" className="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-3 text-[11px] font-black leading-relaxed">
 <p>{st('الأسعار اتحدثت من آخر زيارة — الإجمالي المعروض هو السعر الحالي:')}</p>
 {cartPriceChanges.map((c) => (
 <p key={c.id}><Bdi>{c.name}</Bdi>: <Ltr>{formatNum(c.oldPrice)} ← {formatNum(c.newPrice)}</Ltr> {currencyLabel}</p>
 ))}
 {cartDroppedNames.map((name) => (
 <p key={name}><Bdi>{name}</Bdi> {st('لم يعد متاحاً واتشال من السلة')}</p>
 ))}
 <button type="button" onClick={() => { setCartPriceChanges([]); setCartDroppedNames([]); }} className="mt-1 underline">{st('فهمت')}</button>
 </div>
 ) : null;
 const cartStockBlocked = blockingStockIssues(cartStockIssues);
 const scrollToProducts = () => {
 const el = document.getElementById('products-section');
 if (el) el.scrollIntoView({ behavior: 'smooth' });
 };
 const openStoreSearch = () => {
 playClick();
 setEoShowSearch(true);
 window.scrollTo({ top: 0, behavior: 'smooth' });
 window.setTimeout(() => document.querySelector<HTMLInputElement>('[data-store-search-input]')?.focus(), 60);
 };

 // WAVE 1 (SEC-4): checkout goes ONLY through POST
 // /api/store/checkout — the server re-prices from the catalog,
 // validates stock, deducts atomically and inserts the order
 // (stock_state='deducted'). No anon tenant_orders insert and no
 // client-priced totals leave the browser; the confirmation below
 // renders the server's authoritative order. The localStorage
 // path remains only for the fully-offline (no Supabase) mode.
 const submitStoreCheckout = async (payload: {
   idempotencyKey: string;
   customerName: string;
   customerPhone: string;
   customerGovernorate: string;
   customerAddress: string;
   notes?: string;
   paymentMethod: CheckoutPaymentMethod;
   promoCode?: string;
   paymentReceiptUrl?: string;
   items: Array<{ productId: string; quantity: number; selectedSize?: string; selectedColor?: string }>;
 }): Promise<{ ok: true; order: TenantCustomerOrder } | { ok: false; error: string; unknown?: boolean }> => {
   try {
     const res = await fetch('/api/store/checkout', {
       method: 'POST',
       cache: 'no-store',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({
         subdomain,
         ...payload,
         turnstileToken: turnstileTokenRef.current ?? undefined,
       }),
     });
     // Single-use token: mint a fresh one for the next attempt.
     turnstileResetRef.current?.();
     const data = (await res.json().catch(() => null)) as {
       ok?: boolean;
       messageAr?: string;
       unknown?: boolean;
       errorCode?: string;
       order?: TenantCustomerOrder;
     } | null;
     if (!res.ok || !data?.ok || !data.order) {
       return {
         ok: false,
         unknown: data?.unknown === true || data?.errorCode === 'checkout_unknown',
         error: data?.messageAr || st('تعذر إرسال الطلب — حاول مرة أخرى'),
       };
     }
     const serverOrder = data.order;
     // Merge catalog display fields back onto the server-priced
     // lines (server price/quantity always win).
     const items = (serverOrder.items ?? []).map((line) => {
       const catalog = storeConfig.products.find((prod) => prod.id === line.id);
       return {
         ...(catalog ?? ({} as CustomProduct)),
         ...line,
         category: line.category ?? catalog?.category ?? '',
         imageUrl: line.imageUrl ?? catalog?.imageUrl ?? '',
       };
     });
     return {
       ok: true,
       order: {
         ...serverOrder,
         items,
         createdAt: toIsoTimestamp(serverOrder.createdAt) || new Date().toISOString(),
       },
     };
   } catch {
     turnstileResetRef.current?.();
     // Network loss mid-submit: the order may have landed. Keep the
     // same idempotency attempt so a retry resolves as duplicate.
     return { ok: false, unknown: true, error: st('طلبك ممكن يكون اتسجل — ما تطلبش تاني دلوقتي. حاول بنفس البيانات ولو اتسجل هنقولك رقمه.') };
   }
 };

 const announceConfirmedOrder = (confirmed: TenantCustomerOrder) => {
   window.dispatchEvent(
     new CustomEvent('sketch_new_tenant_order', {
       detail: { subdomain, order: confirmed },
     }),
   );
   // Owner new-order email: server store-checkout sends it for cloud
   // orders; offline submitTenantOrder sends it for local orders.
   // Sending here too duplicated the owner email — do not re-add.
   setOrderConfirmed(confirmed);
 };

 // Submit Order
 const handleCompleteOrder = async (e: React.FormEvent) => {
 e.preventDefault();
 if (store.status !== 'active') return; // LIFE-1: never take a receipt for a dead store
 if (cart.length === 0 || checkoutBusy) return;
 if (!checkoutA11y.validate(
   { name: customerName, phone: customerPhone, address: customerAddress, notes: orderNotes },
   { lang: storeLang },
 )) return;
 if (turnstileLocalBlock('store_checkout', turnstileTokenRef.current)) {
   setTurnstileWanted(true);
   setStockError(st(TURNSTILE_WAIT_AR));
   return;
 }
 // M5 pre-checkout stock validation against the live catalog:
 // نفذت الكمية / over-stock blocks with a clear message. (The
 // server re-validates against fresh stock either way.)
 const issues = blockingStockIssues(validateCartStock(bundleResult.lines, storeConfig.products));
 if (issues.length > 0) {
 setStockError(issues.map((i) => i.messageAr).join(' — '));
 return;
 }
 setStockError('');
 if (receiptRequired && !receiptFile) {
   setReceiptError(st('ارفع صورة إيصال التحويل الأول عشان نأكد طلبك'));
   return;
 }
 setReceiptError('');
 if (
   receiptFile &&
   (activePayMethod === 'instapay' || activePayMethod === 'vodafone_cash') &&
   turnstileLocalBlock('receipt_upload', receiptTurnstileTokenRef.current)
 ) {
   setTurnstileWanted(true);
   setReceiptError(st(TURNSTILE_WAIT_AR));
   return;
 }
 setCheckoutBusy(true);
 playCashSound();

 const fingerprint = JSON.stringify({
   scope: cartScopeOf(store),
   lines: bundleResult.lines.map((l) => [l.id, l.quantity, l.selectedSize ?? '', l.selectedColor ?? '']).sort(),
   name: customerName.trim(),
   phone: customerPhone.replace(/[^\d]/g, ''),
   gov: customerGov,
   address: customerAddress.trim(),
   notes: orderNotes.trim(),
   method: activePayMethod,
   promo: promoCodeInput.trim().toUpperCase(),
   receipt: receiptFile ? `${receiptFile.name}:${receiptFile.size}` : '',
   total: checkoutTotal,
 });
 if (checkoutAttemptRef.current?.fingerprint !== fingerprint) {
   checkoutAttemptRef.current = { fingerprint, orderId: generateOrderId('ORD'), idempotencyKey: generateIdempotencyKey() };
 }
 const orderId = checkoutAttemptRef.current.orderId;
 try {
 // Upload the transfer receipt (compressed <180KB) to private storage
 // BEFORE submitting so the order row carries its path. A required
 // receipt that fails to upload blocks honestly instead of silently
 // dropping the proof of payment.
 let paymentReceiptUrl: string | undefined;
 if (receiptFile && (activePayMethod === 'instapay' || activePayMethod === 'vodafone_cash')) {
   let compressed: File;
   let uploadTenantOrderReceipt: typeof import('../lib/receiptUpload').uploadTenantOrderReceipt;
   try {
     const [receiptImage, receiptUpload] = await Promise.all([
       import('../lib/receiptImage'),
       import('../lib/receiptUpload'),
     ]);
     uploadTenantOrderReceipt = receiptUpload.uploadTenantOrderReceipt;
     compressed = await receiptImage.compressReceiptImage(receiptFile);
   } catch (err) {
     setReceiptError(
       err instanceof Error && err.name === 'ImageConversionError'
         ? err.message
         : st('رفع صورة الإيصال فشل — اتأكد من النت وحاول تاني'),
     );
     return;
   }
   const uploaded = await uploadTenantOrderReceipt(
     subdomain,
     compressed,
     receiptTurnstileTokenRef.current ?? undefined,
   );
   receiptTurnstileResetRef.current?.();
   if (uploaded) {
     paymentReceiptUrl = uploaded;
   } else {
     // A provided receipt that failed to upload must never become a
     // silent no-proof prepaid order — required or optional.
     setReceiptError(st('رفع صورة الإيصال فشل — اتأكد من النت وحاول تاني'));
     return;
   }
 }

 if (!isSupabaseConfigured) {
   // Offline/local mode only: previous localStorage behavior.
   const frozen = freezeOrderCogs(bundleResult.lines, storeConfig.products);
   const localOrder: TenantCustomerOrder = {
     id: orderId,
     tenantSubdomain: subdomain,
     createdAt: new Date().toISOString(),
     customerName,
     customerPhone,
     customerGovernorate: customerGov,
     customerAddress,
     items: frozen.items,
     totalAmount: checkoutTotal,
     paymentMethod: activePayMethod,
     status: 'new',
     notes: [orderNotes, bundleResult.label].filter(Boolean).join(' — '),
     shippingFee,
     promoCode: promo?.code,
     discountAmount: promoDiscount || undefined,
     paymentReceiptUrl,
     paymentDiscountAmount: prepaidDiscountAmount || undefined,
     ...({ paymentStatus: activePayMethod === 'cash_on_delivery' ? 'cod' : activePayMethod === 'card' || paymentReceiptUrl ? 'pending_verification' : 'awaiting_receipt' } as Record<string, string>),
     codFee: codFeeAmount || undefined, // CODE-21: only when COD is the active method
     cogsTotal: frozen.cogsTotal ?? undefined,
     netProfit: frozen.netProfit ?? undefined,
   };
   await submitTenantOrder(localOrder, store);
   turnstileResetRef.current?.();
   announceConfirmedOrder(localOrder);
 } else {
   const result = await submitStoreCheckout({
     idempotencyKey: checkoutAttemptRef.current.idempotencyKey,
     customerName,
     customerPhone,
     customerGovernorate: customerGov,
     customerAddress,
     notes: [orderNotes, bundleResult.label].filter(Boolean).join(' — '),
     paymentMethod: activePayMethod,
     promoCode: promoCodeInput.trim() || undefined,
     paymentReceiptUrl,
     items: bundleResult.lines.map((line) => ({
       productId: line.id,
       quantity: line.quantity,
       selectedSize: line.selectedSize,
       selectedColor: line.selectedColor,
     })),
   });
   if (!result.ok) {
     setStockError(result.error);
     return;
   }
   announceConfirmedOrder(result.order);
 }
 checkoutAttemptRef.current = null;
 setCart([]);
 clearCartForSlug(cartScopeOf(store));
 clearCartForSlug(subdomain);
 setCartPriceChanges([]);
 setCartDroppedNames([]);
 setReceiptFile(null);
 setIsCheckoutOpen(false);
 // Card gateway: order is recorded first, then the shopper is sent to
 // the merchant's own gateway checkout to pay.
 if (activePayMethod === 'card' && paymentSettings.onlineGateway.checkoutUrl) {
   window.open(paymentSettings.onlineGateway.checkoutUrl, '_blank', 'noopener,noreferrer');
 }
 } finally {
   setCheckoutBusy(false);
 }
 };

 // (k) 1-step COD quick-order (product page / outfit builder): maps
 // onto the SAME server checkout as the cart (WAVE 1) — COD is
 // storefront quick-order UX, NOT a new platform payment method
 // (InstaPay / Vodafone Cash untouched). The server re-prices the
 // lines from the catalog; the form's displayed total is advisory.
 const handleCodSubmit = async (fields: CodFields, order: CodOrder): Promise<CodSubmitResult> => {
 if (turnstileLocalBlock('store_checkout', turnstileTokenRef.current)) {
   setTurnstileWanted(true);
   return { ok: false, error: st(TURNSTILE_WAIT_AR) };
 }
 if (store.status !== 'active') {
   return { ok: false, error: st('المتجر متوقف مؤقتاً ومش بيستقبل طلبات دلوقتي') };
 }
 // Module 2: quick-order is COD-only, so it respects the merchant's
 // payment settings — COD off means shoppers use cart checkout.
 if (!paymentSettings.cod.enabled) {
   return { ok: false, error: st('الدفع عند الاستلام مش متاح في المتجر ده — كمّل طلبك من السلة واختار طريقة الدفع المتاحة') };
 }
 const codIssues = blockingStockIssues(validateCartStock(
   order.lines.map((l) => ({ id: l.product.id, name: l.product.name, quantity: l.qty, selectedSize: l.size, selectedColor: l.color })),
   storeConfig.products,
 ));
 if (codIssues.length > 0) {
 return { ok: false, error: codIssues.map((i) => i.messageAr).join(' — ') };
 }
 const codFingerprint = JSON.stringify({
   scope: cartScopeOf(store),
   lines: order.lines.map((l) => [l.product.id, l.qty, l.size, l.color, l.unitPrice]).sort(),
   name: fields.name.trim(),
   phone: fields.phone.replace(/[^\d]/g, ''),
   gov: fields.governorate,
   address: fields.address.trim(),
   note: order.discountNote ?? '',
   method: 'cash_on_delivery',
   total: order.total,
 });
 if (codAttemptRef.current?.fingerprint !== codFingerprint) {
   codAttemptRef.current = { fingerprint: codFingerprint, orderId: generateOrderId('ORD'), idempotencyKey: generateIdempotencyKey() };
 }
 const orderId = codAttemptRef.current.orderId;
 if (!isSupabaseConfigured) {
   const localOrder: TenantCustomerOrder = {
     id: orderId,
     tenantSubdomain: subdomain,
     createdAt: new Date().toISOString(),
     customerName: fields.name,
     customerPhone: fields.phone,
     customerGovernorate: fields.governorate,
     customerAddress: fields.address,
     items: freezeOrderCogs(order.lines.map((l) => ({
       ...l.product,
       quantity: l.qty,
       selectedSize: l.size,
       selectedColor: l.color,
       price: l.unitPrice,
     })), storeConfig.products).items,
     totalAmount: order.total + (order.codFeeIncluded ? 0 : safeFiniteNonNeg(paymentSettings.cod.extraFeeEgp)),
     paymentMethod: 'cash_on_delivery',
     status: 'new',
     notes: order.discountNote,
     codFee: safeFiniteNonNeg(paymentSettings.cod.extraFeeEgp) || undefined,
   };
   await submitTenantOrder(localOrder, store);
   turnstileResetRef.current?.();
   codAttemptRef.current = null;
   announceConfirmedOrder(localOrder);
   setActiveProduct(null);
   return { ok: true, orderId };
 }
 const result = await submitStoreCheckout({
   idempotencyKey: codAttemptRef.current.idempotencyKey,
   customerName: fields.name,
   customerPhone: fields.phone,
   customerGovernorate: fields.governorate,
   customerAddress: fields.address,
   notes: order.discountNote,
   paymentMethod: 'cash_on_delivery',
   items: order.lines.map((l) => ({
     productId: l.product.id,
     quantity: l.qty,
     selectedSize: l.size,
     selectedColor: l.color,
   })),
 });
 if (!result.ok) return { ok: false, error: result.error };
 codAttemptRef.current = null;
 announceConfirmedOrder(result.order);
 setActiveProduct(null);
 return { ok: true, orderId: result.order.id };
 };

 const filteredProducts = storeConfig.products.filter((p) => {
 if (isHiddenProduct(p)) return false; // Module 7: إظهار في المتجر off
 const matchesCategory =
 effectiveCategory === 'الكل' || p.category === effectiveCategory;
 const matchesSearch =
 searchQuery === '' ||
 p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
 p.category.toLowerCase().includes(searchQuery.toLowerCase());
 return matchesCategory && matchesSearch;
 });

 // Offers = products with a REAL old price (a genuine discount).
 const offerProducts = storeConfig.products.filter(
 (p) => !isHiddenProduct(p) && p.originalPrice && p.originalPrice > p.price,
 );
 const pageProducts = activePage === 'offers' ? offerProducts : filteredProducts;
 const eoVisibleProducts = isEasyOrders && (eo.sortable ?? false) && eoSort !== 'featured'
 ? [...pageProducts].sort((a, b) => (eoSort === 'low' ? a.price - b.price : b.price - a.price))
 : pageProducts;
 // Grid fallback for tiny catalogs: a store with ≤ 6 products renders
 // its products as a grid instead of per-category rows, so a 4-product
 // store fills a 1920px desktop instead of one 384px card per row with
 // ~60% empty space. Larger catalogs keep the rows identity unchanged.
 // Columns follow the visible (filtered / sorted) count, so a selected
 // category still shows its own products in the grid; the EO sort order
 // is preserved because the grid renders eoVisibleProducts as-is.
 // 1 column on a 390px phone (near-full-width cards), 2 on sm, 3–4 on lg.
 const isTinyCatalog = storeConfig.products.length <= 6;
 const tinyCatalogGridClass = eoVisibleProducts.length <= 1
  ? 'grid grid-cols-1 gap-4 sm:gap-6 justify-items-center'
  : eoVisibleProducts.length === 2
  ? 'grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 justify-items-center'
  : eoVisibleProducts.length === 3
  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 justify-items-center'
  : eoVisibleProducts.length === 4
  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 justify-items-center'
  : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 justify-items-center';
 const discountPct = (p: CustomProduct) =>
 p.originalPrice && p.originalPrice > p.price
 ? Math.round((1 - p.price / p.originalPrice) * 100)
 : 0;

 // Card image for a product (shared by both card branches below):
 // the global view toggle (mada / kode) swaps the model / garment
 // photo for ALL cards; hover-scrub (cero) crossfades to the back
 // photo; hotspots (set) render dots over the photo. Without any
 // feature flag the product's own photo is used unchanged.
 const cardVariantOf = (prod: CustomProduct) =>
 prod.colorVariants?.find((v) => v.id === cardVariant[prod.id]) ?? null;
 const cardVariantSwatches = (prod: CustomProduct, size = 18) =>
 prod.colorVariants && prod.colorVariants.length > 0 ? (
 <VariantSwatchRow
 variants={prod.colorVariants}
 selectedId={cardVariant[prod.id] ?? null}
 onSelect={(v) => setCardVariant((prev) => ({ ...prev, [prod.id]: v.id }))}
 accent={liveAccent}
 size={size}
 />
 ) : null;
 const cardViews = (prod: CustomProduct) => {
 const views = featuresModule ? featuresModule.resolveProductViews(prod, features) : { front: prod.imageUrl };
 const variant = cardVariantOf(prod);
 const src = variant
 ? galleryForVariant(prod, variant)[0]
 : features?.globalViewToggle
 ? (viewMode === 'garment' ? views.garment ?? views.model ?? prod.imageUrl : views.model ?? prod.imageUrl)
 : prod.imageUrl;
 return { views, src };
 };
 const renderCardImage = (prod: CustomProduct, imgClassName: string) => {
 const { views, src } = cardViews(prod);
 if (features?.hotspots) {
 return <Suspense fallback={null}><Hotspots imageUrl={src} alt={prod.name} hotspots={features.hotspots} accent={liveAccent} onSelect={() => openProduct(prod)} className="w-full h-full" /></Suspense>;
 }
 if (features?.hoverScrub && views.back) {
 return <Suspense fallback={null}><ScrubImage front={src} back={views.back} alt={prod.name} className="w-full h-full" imgClassName={imgClassName} showToggle={false} /></Suspense>;
 }
 return <CrossfadeStoreImage src={src} alt={prod.name} className={imgClassName} />;
 };


 // Storefront layout families — shared page list + per-family product
 // renderers (compact market card, menu row, look card). All reuse the
 // same openProduct / handleAddToCart handlers as the standard cards.
 const STORE_PAGES = [
  ['home', st('الرئيسية')],
  ['offers', st('العروض')],
  ['products', st('المنتجات')],
  ['about', st('عن المتجر')],
 ] as const;
 // L4 market: compact card for horizontally scrolling category rows.
 // `grow` stretches a card when its row holds only 1–2 cards, so a small
 // catalog does not leave a single 176px card in a wide column.
 const renderMarketCard = (prod: CustomProduct, grow = false) => {
  const discount = discountPct(prod);
  return (
   <div
    key={prod.id}
    onClick={() => openProduct(prod)}
    className={grow
     ? "effect-tilt flex-1 min-w-0 max-w-sm bg-white text-slate-900 rounded-3xl overflow-hidden cursor-pointer border border-slate-200 hover:shadow-lg transition-shadow"
     : "effect-tilt w-44 shrink-0 bg-white text-slate-900 rounded-3xl overflow-hidden cursor-pointer border border-slate-200 hover:shadow-lg transition-shadow"}
    style={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}
   >
    <div className="relative aspect-square bg-slate-100 overflow-hidden">
     <CrossfadeStoreImage src={cardViews(prod).src} alt={prod.name} className="w-full h-full object-cover" />
     {/* Module 3: max ONE badge per card (stock > discount > promo). */}
     {(prod.promoBadge || prod.stockStatus || (discount > 0 && isSectionOn(storeConfig, 'badges'))) && (
      <span className="absolute top-2 right-2 z-10 flex max-w-[calc(100%-16px)]">
       <ProductCardBadge product={prod} discountPct={isSectionOn(storeConfig, 'badges') ? discount : 0} discountPulse={!!storeConfig.offerEndsAt} />
      </span>
     )}
    </div>
    <div className="p-3 space-y-1">
     <h3 className="font-black text-sm leading-snug line-clamp-2" dir="auto"><Bdi>{prod.name}</Bdi></h3>
     {cardVariantSwatches(prod)}
     <p className="font-black text-base">
      {prod.price} {currencyLabel}
      {prod.originalPrice && prod.originalPrice > prod.price && (
       <span className="text-xs line-through mr-1.5 font-bold" style={{ color: 'var(--sf-muted)' }}>{prod.originalPrice}</span>
      )}
     </p>
     <button
      disabled={isSoldOut(prod)}
      onClick={(e) => {
       e.stopPropagation();
       handleAddToCart(prod, prod.sizes?.[0] || selectedSize, cardVariantOf(prod)?.nameAr || prod.colors?.[0]?.name || selectedColor);
      }}
      className="w-full py-2 rounded-full text-[var(--on-acc,#FFFFFF)] font-black text-xs disabled:opacity-50 disabled:cursor-not-allowed"
      style={{ backgroundColor: 'var(--acc, #D9722B)' }}
     >
      {isSoldOut(prod) ? st('نفذت الكمية') : st('أضف إلى السلة')}
     </button>
    </div>
   </div>
  );
 };
 // Rows fix: a row with 1–2 cards stretches to fill the width instead of
 // leaving a single 176px card in a wide column; rows with 3+ cards keep
 // the horizontally scrolling identity unchanged.
 const renderMarketRow = (prods: CustomProduct[]) => {
  const sparse = prods.length <= 2;
  return (
   <div className={sparse ? "flex gap-3 pb-2" : "flex gap-3 overflow-x-auto pb-2"}>
    {prods.map((p) => renderMarketCard(p, sparse))}
   </div>
  );
 };
 // L5 menu: horizontal menu-item row (thumb + name + desc + price + round add).
 const renderMenuRow = (prod: CustomProduct) => (
  <div
   key={prod.id}
   onClick={() => openProduct(prod)}
   className={`flex items-center gap-3 rounded-2xl border p-3 cursor-pointer hover:shadow-md transition-shadow ${
    isDarkTemplate ? 'bg-[#131A29] border-slate-800' : 'bg-white border-slate-200'
   }`}
   style={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}
  >
   <span className="w-20 shrink-0"><CrossfadeStoreImage slot="thumbnail" src={cardViews(prod).src} alt={prod.name} className="w-20 h-20 rounded-xl object-cover" /></span>
   <div className="flex-1 min-w-0">
    <h3 className="font-black text-sm leading-snug line-clamp-2" dir="auto"><Bdi>{prod.name}</Bdi></h3>
    {(prod.promoBadge || prod.stockStatus) && (
     <span className="mt-0.5 flex max-w-full"><ProductCardBadge product={prod} /></span>
    )}
    {cardVariantSwatches(prod, 16)}
    <p className="text-xs font-bold line-clamp-2 mt-0.5" style={{ color: 'var(--sf-muted)' }}>{prod.description || prod.category}</p>
    <p className="font-black text-base mt-1">
     {prod.price} {currencyLabel}
     {prod.originalPrice && prod.originalPrice > prod.price && (
      <span className="text-xs line-through mr-1.5 font-bold" style={{ color: 'var(--sf-muted)' }}>{prod.originalPrice}</span>
     )}
    </p>
   </div>
   <button
    disabled={isSoldOut(prod)}
    onClick={(e) => {
     e.stopPropagation();
     handleAddToCart(prod, prod.sizes?.[0] || selectedSize, cardVariantOf(prod)?.nameAr || prod.colors?.[0]?.name || selectedColor);
    }}
    className="w-10 h-10 rounded-full text-[var(--on-acc,#FFFFFF)] shrink-0 flex items-center justify-center shadow disabled:opacity-40 disabled:cursor-not-allowed"
    style={{ backgroundColor: 'var(--acc, #D9722B)' }}
    aria-label={isSoldOut(prod) ? st('نفذت الكمية') : st('أضف للسلة')}
   >
    <Plus className="w-5 h-5" />
   </button>
  </div>
 );
 // L6 lookbook: full-width look card, name + price overlaid on the image.
 const renderLookCard = (prod: CustomProduct) => (
  <div
   key={prod.id}
   onClick={() => openProduct(prod)}
   className="relative rounded-3xl overflow-hidden cursor-pointer group"
  >
   <CrossfadeStoreImage src={cardViews(prod).src} alt={prod.name} className="w-full aspect-[4/3] object-cover group-hover:scale-105 transition-transform duration-300 motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
   <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
   {(prod.promoBadge || prod.stockStatus) && (
    <span className="absolute top-3 right-3 z-10 flex max-w-[calc(100%-24px)]"><ProductCardBadge product={prod} /></span>
   )}
   <div className="absolute bottom-0 right-0 left-0 p-5 flex items-end justify-between gap-3 text-white">
    <div className="min-w-0">
     <h3 className="font-black text-lg leading-snug line-clamp-2" dir="auto"><Bdi>{prod.name}</Bdi></h3>
     <p className="font-black text-base mt-0.5">
      {prod.price} {currencyLabel}
      {prod.originalPrice && prod.originalPrice > prod.price && (
       <span className="text-xs opacity-70 line-through mr-1.5 font-bold">{prod.originalPrice}</span>
      )}
     </p>
    </div>
    <button
     disabled={isSoldOut(prod)}
     onClick={(e) => {
      e.stopPropagation();
      handleAddToCart(prod, prod.sizes?.[0] || selectedSize, cardVariantOf(prod)?.nameAr || prod.colors?.[0]?.name || selectedColor);
     }}
     className="w-11 h-11 rounded-full bg-white text-slate-900 shrink-0 flex items-center justify-center shadow-lg disabled:opacity-40 disabled:cursor-not-allowed"
     aria-label={isSoldOut(prod) ? st('نفذت الكمية') : st('أضف للسلة')}
    >
     <Plus className="w-5 h-5" />
    </button>
   </div>
  </div>
 );

 // Category pills bar (categories axis 'pills'). Rendered inside the
 // standard header when it is sticky, or as a standalone bar below any
 // other header variant.
// Teko filter pills: product count per category ('الكل' = all products).
 const countForCategory = (cat: string) =>
  cat === 'الكل'
   ? storeConfig.products.length
   : storeConfig.products.filter((p) => p.category === cat).length;

 const renderCategoryPills = () => (
  <div className="store-categories border-t border-inherit/20 overflow-x-auto scrollbar-none snap-x scroll-smooth">
   <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center gap-2">
    {liveCategories.map((cat, i) => (
     <button
      key={i}
      onClick={() => {
       playClick();
       setSelectedCategory(cat);
      }}
      className={`px-4 py-1.5 rounded-full text-xs font-black whitespace-nowrap snap-start transition-all ${
       effectiveCategory === cat
        ? 'bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:text-[var(--on-acc,#FFFFFF)] shadow-xs'
        : 'bg-inherit hover:bg-slate-500/10 opacity-85 hover:opacity-100'
      }`}
     >
      <Bdi>{st(cat)}</Bdi>
      {features?.filterPills && (
       <span className="ms-1 text-[10px] font-bold opacity-70">({countForCategory(cat)})</span>
      )}
     </button>
    ))}
    {/* Trailing spacer: in RTL the scroll-end padding collapses, so the last chip would be cut mid-way on phones */}
    <span className="shrink-0 w-2" aria-hidden="true" />
   </div>
  </div>
 );

 // Merchant contact for the footer / about page.
 const contactPhone = store.ownerPhone || storeConfig.whatsappNumber || '';
 const waDigits = contactPhone.replace(/\D/g, '').replace(/^0/, '20');



 // (c)+(d) Outfit builder (Set): the open product counts as its own
 // group's piece, so the look on the page is the look being bought.
 // Only when all 3 groups resolve — otherwise the normal buy block.
 const activeOutfit = activeProduct && features?.outfitBuilder && bundleRule?.kind === 'allPiecesPercent'
 ? (() => {
 const pieces = featuresModule ? featuresModule.resolveOutfitPieces(storeConfig.products, bundleRule.groups) : [];
 return pieces.length >= 2
 ? { pieces, hotspots: features?.hotspots, bundlePercent: bundleRule.percent }
 : undefined;
 })()
 : undefined;



 // Paradigm storefronts (Batch 14: Athar, Diya, Madar, Nawah, Port,
 // Meter, Safo, Rashfa; Batch 15: Nada, Hal, Naseej, Chroma, Ard,
 // Numo, VoltLab): the template owns its whole viewport, so the
 // standard header / hero / grid / footer / cart are suppressed and
 // the paradigm component renders instead. Placed here — after every
 // hook and derived value, before the product-page early return — so
 // no hook ever runs after an early return. The components never call
 // openProduct, so activeProduct stays null for these templates.
 const addedToastEl = addedToast ? (
 <div data-added-toast className="pointer-events-none fixed bottom-24 left-1/2 z-[90] -translate-x-1/2 rounded-full bg-slate-950 px-5 py-2.5 text-sm font-black text-white shadow-2xl">
 {st('✓ تمت الإضافة')}
 </div>
 ) : null;
 const receiptUploadNeeded =
   isCheckoutOpen &&
   !!receiptFile &&
   (activePayMethod === 'instapay' || activePayMethod === 'vodafone_cash');
 const turnstileEl =
   turnstileWanted || isCheckoutOpen || isCartOpen || !!activeProduct ? (
     <div className="fixed bottom-4 left-1/2 z-[130] -translate-x-1/2" data-store-turnstile>
       <Suspense fallback={null}>
         <TurnstileWidget
           action="store_checkout"
           onToken={handleTurnstileToken}
           resetRef={turnstileResetRef}
           theme={isDarkTemplate ? 'dark' : 'light'}
           language={storeLang}
         />
         {receiptUploadNeeded ? (
           <TurnstileWidget
             action="receipt_upload"
             onToken={handleReceiptTurnstileToken}
             resetRef={receiptTurnstileResetRef}
             theme={isDarkTemplate ? 'dark' : 'light'}
             language={storeLang}
           />
         ) : null}
       </Suspense>
     </div>
   ) : null;
 const paradigmFlag = paradigmFlagFor(features as Record<string, unknown> | undefined);
 if (paradigmFlag) {
 const paradigmAccent = liveAccent;
 const paradigmProps = {
 products: storeConfig.products,
 currency: currencyLabel,
 accent: paradigmAccent,
 onAccText: liveOnAcc,
 formatPrice: (n: number) => `${formatNum(n)} ${currencyLabel}`,
 layout: (isDesktopLayout ? 'desktop' : 'mobile') as 'desktop' | 'mobile',
 cart,
 onAddToCart: (p: CustomProduct, size?: string, color?: string) => handleAddToCart(p, size ?? '', color ?? '', 1),
 onUpdateQty: handleUpdateQty,
 onRemoveFromCart: (index: number) => setCart((prev) => prev.filter((_, i) => i !== index)),
 bundleResult,
 cartSubtotal,
 shippingFee,
 grandTotal,
 freeShipThreshold,
 onCodSubmit: handleCodSubmit,
 storeName: storeConfig.storeName,
 tagline: storeConfig.tagline,
 logoUrl: storeConfig.images?.logo ?? null,
 showStoreNameWithLogo: storeConfig.showStoreNameWithLogo,
 logoFrameStyle: storeConfig.logoFrameStyle,
 textHighlights: storeConfig.textHighlights,
 onBackToHome,
 // M2: paradigm checkout/contact shows the MERCHANT's own numbers
 // (never platform/founder, never synthetic in a live store).
 storeContact: {
 demo: false,
 whatsappNumber: contactPhone,
 instapayNumber: paymentSettings.instapay.enabled ? paymentSettings.instapay.accountValue : '',
 vodafoneCashNumber: paymentSettings.vodafoneCash.enabled ? paymentSettings.vodafoneCash.walletNumber : '',
 },
 };
 const paradigmEl = (
 <Suspense fallback={<div className="min-h-screen" style={{ backgroundColor: liveToneRaw.bgPage }} aria-hidden="true" />}>
 <ParadigmStorefront
 flag={paradigmFlag}
 fallback={<div className="min-h-screen" style={{ backgroundColor: liveToneRaw.bgPage }} aria-hidden="true" />}
 props={{
 ...paradigmProps,
 ...(paradigmFlag === 'infernoPizza' || paradigmFlag === 'monolithDrop' || paradigmFlag === 'atelierCouture' || paradigmFlag === 'strideKinetic' || paradigmFlag === 'nexusBlueprint' || paradigmFlag === 'aetherGlass' || paradigmFlag === 'chronoVault' || paradigmFlag === 'voidRaw' || paradigmFlag === 'kutlaStudio' || paradigmFlag === 'noiseStreet'
 ? { initialLang: storeLang, onLangChange: handleCustomerLangChange }
 : {}),
 }}
 />
 </Suspense>
 );
 return (
 <StoreLanguageProvider lang={storeLang}>
 <ShippingSettingsProvider settings={merchantSettings} codExtraFeeEgp={safeFiniteNonNeg(paymentSettings.cod.extraFeeEgp)}>
 <CopyOverrideBoundary overrides={storeConfig.copyOverrides}><ImageOverrideBoundary overrides={storeConfig.imageOverrides} heroImage={storeConfig.images?.hero} heroDefault={templateMeta?.previewImage}>
 <div {...storeLangAttrs(storeLang)} data-store-theme>
 <MotionEffectsRoot effects={tenantMotionEffects} accent={paradigmAccent} opts={{ paradigm: true }} className={`relative ${buttonStyleClass(storeConfig)} dw-${resolveDesignWorldLite(storeConfig, templateMeta?.designWorld)} ${resolveStoreBackground(storeConfig).className}`} style={{ '--acc': paradigmAccent, '--on-acc': livePalette.accentInk, '--acc-text': livePalette.accentText, '--acc-raw': paradigmAccent, '--fx-accent': paradigmAccent, ...designWorldVarsForLite(storeConfig, templateMeta?.designWorld), ...resolveStoreBackground(storeConfig).vars, ...storeThemeVars({ fontFamily: storeConfig.fontFamily ?? templateMeta?.fontFamily, accentColor: paradigmAccent }) } as React.CSSProperties}>
 <CodTurnstileGateProvider value={codTurnstileGate}>{paradigmEl}</CodTurnstileGateProvider>{(storeConfig.aiConcierge?.enabled && (store.planTier ?? storeConfig.planTier) !== 'standard') ? <StoreAiSurface enabled={storeConfig.aiConcierge?.enabled} planTier={store.planTier ?? storeConfig.planTier} storeName={storeConfig.storeName} storeSlug={subdomain} products={storeConfig.products} currency={currencyLabel} accentColor={storeConfig.accentColor} onAddToCart={(p) => handleAddToCart(p, p.sizes?.[0] ?? '', p.colors?.[0]?.name ?? '', 1)} /> : null}
 {addedToastEl}{turnstileEl}
 </MotionEffectsRoot>
 </div>
 </ImageOverrideBoundary></CopyOverrideBoundary>
 </ShippingSettingsProvider>
 </StoreLanguageProvider>
 );
 }

 // Dedicated product page (view state, NOT a modal): when a product is
 // open, the storefront is replaced by the shared StoreProductPage.
 // Placed here — after every hook and derived value, before the
 // storefront return — so no hook ever runs after an early return.
 if (activeProduct) {
 return (
 <StoreLanguageProvider lang={storeLang}>
 <ShippingSettingsProvider settings={merchantSettings} codExtraFeeEgp={safeFiniteNonNeg(paymentSettings.cod.extraFeeEgp)}>
 <CopyOverrideBoundary overrides={storeConfig.copyOverrides}><ImageOverrideBoundary overrides={storeConfig.imageOverrides} heroImage={storeConfig.images?.hero} heroDefault={templateMeta?.previewImage}>
 <div {...storeLangAttrs(storeLang)} data-store-theme>
 <MotionEffectsRoot effects={tenantMotionEffects} accent={liveAccent} opts={{ paradigm: true }} className={`relative ${buttonStyleClass(storeConfig)}`} style={{ '--acc': livePalette.accentStrong, '--on-acc': livePalette.accentInk, ...storeThemeVars({ fontFamily: storeConfig.fontFamily ?? templateMeta?.fontFamily, accentColor: liveAccent }) } as React.CSSProperties}>
 <CodTurnstileGateProvider value={codTurnstileGate}><Suspense fallback={<div className="min-h-screen" aria-hidden="true" />}><StoreProductPage
 key={activeProduct.id}
 product={activeProduct}
 products={storeConfig.products.filter((p) => p.visible !== false)}
 currency={currencyLabel}
 accent={liveAccent}
 onAccText={livePalette.accentInk}
 dark={isDarkTemplate}
 cardBg={liveCardBg}
 fullPage
 sizeGuide={isSectionOn(storeConfig, 'sizeGuide') ? sizeGuide : undefined}
 sizeGuideExtras={
 isSectionOn(storeConfig, 'sizeGuide') && !storeConfig.sizeGuide && eo.sizeGuide
 ? { fabric: eo.sizeGuide.fabric, fit: eo.sizeGuide.fit, choose: eo.sizeGuide.choose }
 : undefined
 }
 freeShippingThreshold={freeShipThreshold}
 showGalleryThumbs={eo.galleryThumbs ?? false}
 boughtCount={(eo.socialProofLine ?? false) ? eoBoughtCount(activeProduct.id) : undefined}
 altPhotos={featuresModule ? featuresModule.resolveProductViews(activeProduct, features) : { front: activeProduct.imageUrl }}
 mediaToggles={{ frontBack: features?.frontBack, modelGarment: features?.modelGarment }}
 sizeCalc={features?.sizeCalculator}
 specChips={features?.specChips}
 variantDecision={storeConfig.variantDecision ?? null}
 variantsOverride={storeConfig.variantsOverride ?? null}
 variantNiche={storeConfig.brandNiche ?? storeConfig.niche}
 outfit={activeOutfit}
 onAddOutfit={(items) => items.forEach((it) => handleAddToCart(it.product, it.size, it.color, it.qty))}
 cod={features?.codQuickOrder ? { enabled: true, qtyOptions: features.codQuickOrder.qtyOptions, onSubmit: handleCodSubmit, onDone: () => setActiveProduct(null) } : undefined}
 showWishlist={eo.wishlist ?? false}
 wishlistActive={wishlist.includes(activeProduct.id)}
 onToggleWishlist={(id) => { playClick(); toggleWishlist(id); }}
 showCompare={eo.compare ?? false}
 compareActive={compareIds.includes(activeProduct.id)}
 onToggleCompare={(id) => {
 playClick();
 setCompareIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 3 ? prev : [...prev, id]);
 }}
 showShare={eo.share ?? false}
 onShare={() => {
 const link = cleanStoreUrl(subdomain); // L2: clean share URL, no hash
 if (navigator.clipboard) { navigator.clipboard.writeText(link).catch(() => {}); }
 }}
 buyLabel={eoBuyLabel}
 onAddToCart={(p, size, color, qty) => handleAddToCart(p, size, color, qty)}
 onBuyNow={(p, size, color, qty) => {
 handleAddToCart(p, size, color, qty);
 setActiveProduct(null);
 setIsCheckoutOpen(true);
 }}
 onOpenProduct={openProduct}
 onBack={() => setActiveProduct(null)}
 onOpenCart={() => { setActiveProduct(null); setIsCartOpen(true); }}
 cartCount={cartCount}
 onPlayClick={() => playClick()}
 /></Suspense></CodTurnstileGateProvider>
 {addedToastEl}{turnstileEl}
 </MotionEffectsRoot>
 </div>
 </ImageOverrideBoundary></CopyOverrideBoundary>
 </ShippingSettingsProvider>
 </StoreLanguageProvider>
 );
 }

 const tenantFxAttrs = motionRootAttrs(tenantMotionEffects, liveAccent, {
   suppressMarqueeStrip: showMarquee,
 });
 return (
 <StoreLanguageProvider lang={storeLang}>
 <ShippingSettingsProvider settings={merchantSettings} codExtraFeeEgp={safeFiniteNonNeg(paymentSettings.cod.extraFeeEgp)}>
 <CopyOverrideBoundary overrides={storeConfig.copyOverrides}><ImageOverrideBoundary overrides={storeConfig.imageOverrides} heroImage={storeConfig.images?.hero} heroDefault={templateMeta?.previewImage}>
 <div
 ref={tenantRootRef}
 {...tenantFxAttrs}
 // Bought-store language is the merchant's Studio choice, regardless of
 // the platform language: ar (default) pins RTL, en renders LTR — so
 // switching the site to en/fr/de/es never flips a client's store.
 {...storeLangAttrs(storeLang)}
 data-design-world={resolveDesignWorldLite(storeConfig, templateMeta?.designWorld)}
 data-store-theme
 data-surface="store"
 className={`tenant-store relative min-h-screen font-body antialiased selection:bg-[var(--acc,#D9722B)] selection:text-[var(--on-acc,#FFFFFF)] ${variantCls} ${designWorldClassForLite(storeConfig, templateMeta?.designWorld)} ${paradigmClassFor(storeConfig)} ${buttonStyleClass(storeConfig)} ${resolveStoreBackground(storeConfig).className} ${
 isDarkTemplate ? 'bg-[#090D16] text-white' : 'bg-[#FAFAFA] text-slate-900'
 }`}
 style={{
 // Flex column so the home-flow blocks can be reordered with CSS
 // `order` (see liveOrderOf): the merchant's section order renders
 // visually without moving any JSX. Fixed/absolute chrome (cart
 // drawer, modals, floating buttons) is out of flow and unaffected.
 display: 'flex',
 flexDirection: 'column',
 ...(tenantFxAttrs.style as React.CSSProperties),
 // --acc is ALWAYS set: scheme accent, else the template's own accent,
 // else the platform default — so no store (e.g. old stores with no
 // colorSchemeId) ever renders a bare var(--acc) as transparent.
 '--acc': livePalette.accentStrong,
 '--on-acc': livePalette.accentInk,
 '--acc-text': livePalette.accentText,
 '--acc-raw': liveAccent,
 ...safePaletteVars(livePalette),
 // Design DNA World geometry tokens (design-worlds.ts); paradigm
 // tokens in index.css still override these where both apply.
 ...designWorldVarsForLite(storeConfig, templateMeta?.designWorld),
 // Background depth vars (store-background.ts); the .store-bg layers
 // paint over the bgPage backgroundColor below.
 ...resolveStoreBackground(storeConfig).vars,
 ...(liveTone ? { backgroundColor: liveTone.bgPage, color: liveTone.textColor } : {}),
 // Module 4: the font the merchant picked in the Studio
 // (storeConfig.fontFamily) wins over the template's own font, and
 // config.accentColor (via liveAccent) binds --store-accent{,-ink,
 // -soft}; headings pick the font up via the [data-store-theme] rule
 // in index.css, body text inherits var(--store-font-family) here.
 ...storeThemeVars({ fontFamily: storeConfig.fontFamily ?? templateMeta?.fontFamily, accentColor: liveAccent }),
 } as React.CSSProperties}
 >
 <MotionEffectsOverlays effects={tenantMotionEffects} opts={{ suppressMarqueeStrip: showMarquee }} />
 {/* No platform banner above a live store: the shopper sees the
     store itself from y=0. (Demo PreviewTopBar is untouched.) */}
 {/* LIFE-1: suspended/archived stores never reach this branch —
     the top-level status gate above returns first. */}
 {/* ======================================================== */}
 {/* 1. STORE HEADER */}
 {/* ======================================================== */}
 {/* Announcement Strip */}
 {eoAnnouncement === 'shipping' && !showMarquee && rawAxes.header !== 'announcement-ticker-glass' && isSectionOn(storeConfig, 'announcementBar') && (
 <div className="bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:text-[var(--on-acc,#FFFFFF)] text-[11px] font-black py-1.5 px-3 sm:px-4 text-center truncate overflow-hidden" style={{ order: -20 }}>
 {st('شحن سريع لجميع المحافظات خلال 24-48 ساعة • الدفع عند الاستلام أو إنستاباي')}
 </div>
 )}
 {eoAnnouncement === 'returns' && rawAxes.header !== 'announcement-ticker-glass' && isSectionOn(storeConfig, 'announcementBar') && (
 <div className="bg-black text-white text-[11px] font-black py-1.5 px-3 sm:px-4 text-center truncate overflow-hidden" style={{ order: -20 }}>
 {st('استلام | استبدال أو استرجاع خلال 14 يوم')}
 </div>
 )}
 {showMarquee && rawAxes.header !== 'announcement-ticker-glass' && (eo.marqueeText ?? features?.marqueeText) && isSectionOn(storeConfig, 'announcementBar') && (
 <div className="overflow-hidden py-1.5 text-[11px] font-black" style={{ backgroundColor: eo.marqueeBg ?? 'var(--acc, #D9722B)', color: eo.marqueeFg ?? 'var(--on-acc, #FFFFFF)', order: -20 }}>
 <div className="eo-marquee-track">
 <span className="whitespace-nowrap px-2">{`${eo.marqueeText ?? features?.marqueeText} `.repeat(3)}</span>
 <span className="whitespace-nowrap px-2" aria-hidden="true">{`${eo.marqueeText ?? features?.marqueeText} `.repeat(3)}</span>
 </div>
 </div>
 )}
 {/* Header variant 'announcement': a slim offer bar above the header
 showing the store tagline. Cart variant 'top-bar': a slim bar above
 the header with the live cart summary + a button to the cart. */}
{rawAxes.header === 'announcement' && !showMarquee && eoAnnouncement !== 'shipping' && eoAnnouncement !== 'returns' && isSectionOn(storeConfig, 'announcementBar') && (
<div className="bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] text-[11px] font-black py-1.5 px-3 sm:px-4 text-center truncate overflow-hidden" style={{ order: -20 }}>
{displayTagline}
</div>
)}
{/* Module 4 ticker header: the ticker IS the announcement strip —
    every other strip above is suppressed for this style (no duplicate). */}
{rawAxes.header === 'announcement-ticker-glass' && isSectionOn(storeConfig, 'announcementBar') && (
<div className="relative h-8 overflow-hidden bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)]" style={{ order: -20 }} data-header-ticker>
<div className="header-ticker-track flex h-full w-max items-center whitespace-nowrap text-[11px] font-black">
{[0, 1].map((half) => (
<span key={half} className="flex items-center gap-10 pe-10" aria-hidden={half === 1}>
{[0, 1, 2, 3].map((i) => (<span key={i}>{displayTagline} ✦</span>))}
</span>
))}
</div>
</div>
)}
 {rawAxes.cart === 'top-bar' && (
 <div className="flex w-full items-center gap-2 overflow-hidden px-3 py-1.5 text-xs font-black border-b border-slate-200 bg-white text-slate-900" style={{ order: -20 }}>
 <ShoppingBag className="w-4 h-4 shrink-0" />
 <span className="flex-1 truncate">{cartCount} {st('منتج —')} {grandTotal} {currencyLabel}</span>
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="px-3 py-1 rounded-lg text-[var(--on-acc,#FFFFFF)] text-[11px] font-black shrink-0"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 {st('عرض الطلب')}
 </button>
 </div>
 )}
 {showOverlayHeader ? null : (
 <header
 ref={liveHeaderRef}
 className={`store-header sticky top-0 z-30 w-full max-w-full overflow-hidden border-b backdrop-blur-md transition-colors ${
 eoHeaderAccent
 ? 'border-transparent text-[var(--on-acc,#FFFFFF)]'
 : isDarkTemplate
 ? 'bg-[#090D16]/95 border-slate-800 text-white'
 : 'bg-white/95 border-slate-200 text-slate-900'
 }`}
 style={{ ...(eoHeaderAccent ? { backgroundColor: 'var(--acc, #D9722B)', color: 'var(--on-acc, #FFFFFF)' } : liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : {}), order: -10 }}
 >
 {mobileHeaderRow}
 {isHeaderStandard && eoHeaderCentered && (
 <>
 <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-3 hidden lg:flex items-center gap-3">
 <button
 onClick={() => { playClick(); setEoMenuOpen(true); }}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label={st('القائمة')}
 >
 <Menu className="w-5 h-5" />
 </button>
 <div className="flex-1 min-w-0 text-center">
 {storeBrand('font-black text-lg sm:text-xl tracking-wide truncate', 'h-10 w-10 rounded-full object-cover mx-auto')}
 {eo.headerTagline ? (
 <p className="text-[9px] font-bold tracking-[0.3em] opacity-80">{eo.headerTagline}</p>
 ) : null}
 {(eo.headerPhone ?? false) && contactPhone ? (
 <p className="text-[11px] font-bold opacity-70" dir="ltr">{contactPhone}</p>
 ) : null}
 </div>
 <button
 onClick={openStoreSearch}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label={st('بحث')}
 >
 <Search className="w-5 h-5" />
 </button>
 {(eo.darkToggle ?? false) && (
 <button
 onClick={() => { playClick(); setEoDarkOverride((v) => (v === null ? !isDarkTemplate : !v)); }}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label={st('تبديل المظهر')}
 >
 {isDarkTemplate ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
 </button>
 )}
 {soundToggleBtn}
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label={st('السلة')}
 >
 <ShoppingBag className="w-5 h-5" />
 {cart.length > 0 && (
 <span className="absolute -top-0.5 -left-0.5 min-w-5 h-5 px-1 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cart.reduce((sum, item) => sum + item.quantity, 0)}
 </span>
 )}
 </button>
 </div>
 </>
 )}
 {isHeaderStandard && isEasyOrders && eoHeaderKind === 'pill' && (
 <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-3 hidden lg:block">
 <div className="flex items-center gap-2 rounded-full border border-black/10 bg-white text-slate-900 shadow-sm px-3 py-2">
 {storeBrand('font-black text-base truncate', 'h-8 w-8 rounded-full object-cover shrink-0')}
 {/* No category chips here: the categories axis already renders the
     single filterable category nav below the hero (tabs / pills /
     tiles / text-links / select / list, or the EO navRow for pills).
     The old first-3-categories chips duplicated that nav on desktop
     (hidden md:flex) for every pill-header template, regardless of
     the axis — and showed only 3 of the categories. Filtering stays
     fully reachable through the axis nav. */}
 <span className="flex-1" />
 <button
 onClick={openStoreSearch}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label={st('بحث')}
 >
 <Search className="w-5 h-5" />
 </button>
 {(eo.darkToggle ?? false) && (
 <button
 onClick={() => { playClick(); setEoDarkOverride((v) => (v === null ? !isDarkTemplate : !v)); }}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label={st('تبديل المظهر')}
 >
 {isDarkTemplate ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
 </button>
 )}
 {soundToggleBtn}
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label={st('السلة')}
 >
 <ShoppingBag className="w-5 h-5" />
 {cart.length > 0 && (
 <span className="absolute -top-0.5 -left-0.5 min-w-5 h-5 px-1 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cart.reduce((sum, item) => sum + item.quantity, 0)}
 </span>
 )}
 </button>
 </div>
 </div>
 )}

 {isHeaderStandard && eoHeaderKind === 'standard' && (
 <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 hidden lg:flex items-center justify-between gap-4">
 {/* Brand */}
 <div className="flex items-center gap-2">
 {storeBrand('font-heading font-black text-xl sm:text-2xl tracking-tight', 'h-10 w-10 rounded-full object-cover shrink-0', true)}
 </div>

 {/* Search Bar */}
 <div className="hidden md:flex items-center flex-1 max-w-md mx-6 relative">
 <Search className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 opacity-40 pointer-events-none" />
 <input
 type="text"
 placeholder={st('ابحث عن أي منتج...')}
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 className={`w-full pr-10 pl-4 py-2 rounded-full text-xs font-bold border transition-colors outline-none ${
 isDarkTemplate
 ? 'bg-slate-900 border-slate-700 text-white focus:border-[var(--acc,#D9722B)] dark:border-[#D9722B]/60'
 : 'bg-slate-100 border-slate-300 text-slate-900 focus:border-[var(--acc,#D9722B)] dark:border-[#D9722B]/60'
 }`}
 />
 </div>

 {/* Cart Icon & Actions */}
 <div className="flex items-center gap-3">
 <button onClick={() => { playClick(); setEoMenuOpen(true); }} className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 transition-colors shrink-0 lg:hidden" aria-label={st('القائمة')}>
 <Menu className="w-5 h-5" />
 </button>
 <button onClick={openStoreSearch} className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 transition-colors shrink-0 md:hidden" aria-label={st('بحث')}>
 <Search className="w-5 h-5" />
 </button>
 {(eo.darkToggle ?? false) && isEasyOrders && (
 <button
 onClick={() => { playClick(); setEoDarkOverride((v) => (v === null ? !isDarkTemplate : !v)); }}
 className="p-2 rounded-full hover:opacity-70 shrink-0"
 aria-label={st('تبديل المظهر')}
 >
 {isDarkTemplate ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
 </button>
 )}
 {soundToggleBtn}
 <button
 onClick={() => {
 playClick();
 setIsCartOpen(true);
 }}
 className="relative p-2.5 rounded-2xl bg-[var(--acc,#D9722B)] hover:bg-[#C25E1D] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:hover:bg-[#C25E1D] dark:text-[var(--on-acc,#FFFFFF)] font-black text-xs flex items-center gap-2 shadow-sm transition-transform active:scale-95"
 >
 <ShoppingBag className="w-5 h-5" />
 <span className="hidden sm:inline">{st('السلة')}</span>
 {cart.length > 0 && (
 <span className="w-5 h-5 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cart.reduce((sum, item) => sum + item.quantity, 0)}
 </span>
 )}
 </button>
 </div>
 </div>
 )}

 {isHeaderStandard && axes.categories === 'pills' && isEasyOrders && (eo.navRow ?? false) && (
 <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pb-2 hidden lg:flex gap-2 overflow-x-auto">
 <button
 onClick={() => { playClick(); setActivePage('home'); }}
 className="shrink-0 px-3 py-1.5 rounded-full text-xs font-black border border-black/15 hover:border-black"
 >
 {st('الرئيسية')}
 </button>
 {liveCategories.filter((c) => c !== 'الكل').map((c) => (
 <button
 key={c}
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-black ${effectiveCategory === c ? 'text-[var(--on-acc,#FFFFFF)]' : 'border border-black/15 hover:border-black'}`}
 style={effectiveCategory === c ? { backgroundColor: 'var(--acc, #D9722B)' } : undefined}
 >
 <Bdi>{st(c)}</Bdi>
 {features?.filterPills && (
 <span className="ms-1 text-[10px] font-bold opacity-70">({countForCategory(c)})</span>
 )}
 </button>
 ))}
 </div>
 )}


 {/* Module 3: minimal/transparent/logo-only/hamburger mobile rows are
     the shared mobileHeaderRow above (52px contract); their desktop
     navbar is the !isHeaderStandard block below. */}


 {/* Store pages nav — the bought store is a complete website:
     home / offers / products / about. */}
 {isHeaderStandard && (
 <nav className="hidden border-t border-inherit/20 lg:block">
 <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-2 overflow-x-auto scrollbar-none">
 {([
 ['home', st('الرئيسية')],
 ['offers', st('العروض')],
 ['products', st('المنتجات')],
 ['about', st('عن المتجر')],
 ] as const).map(([page, label]) => (
 <button
 key={page}
 onClick={() => {
 playClick();
 setActivePage(page);
 }}
 className={`px-4 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition-all ${
 activePage === page
 ? 'bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] shadow-xs'
 : 'hover:bg-slate-500/10 opacity-90 hover:opacity-100'
 }`}
 >
 {label}
 </button>
 ))}
 </div>
 </nav>
 )}

 {/* Phase 5 Module 3 — desktop navbar for the NON-standard headers
     (minimal / transparent / logo-only / hamburger): on desktop the
     mobile 54px rows above hide (lg:hidden) and this full 72px 3-zone
     navbar takes over — brand | real nav links + top 3 categories |
     search + cart pill + WhatsApp — so a desktop live store NEVER
     shows a lonely hamburger (Sketch's gallery-6 header is
     'hamburger'). Standard headers keep their own eo/desktop rows
     above and render nothing here. */}
 {!isHeaderStandard && (
 <div className="hidden h-[72px] items-center border-t border-inherit/20 lg:flex">
 <div className="mx-auto flex w-full max-w-[1280px] items-center gap-6 px-6 lg:px-8">
 <div className="flex shrink-0 items-center">
 {storeBrand('font-heading font-black text-xl tracking-tight', 'h-10 w-10 rounded-full object-cover shrink-0', true)}
 </div>
 <div className="flex min-w-0 flex-1 items-center justify-center gap-5">
 {STORE_PAGES.map(([page, label]) => (
 <button
 key={page}
 onClick={() => { playClick(); setActivePage(page); }}
 className={`relative shrink-0 whitespace-nowrap text-sm font-semibold ${activePage === page ? 'text-[var(--acc-text,#B85A1B)]' : 'opacity-80 hover:opacity-100'}`}
 >
 {label}
 {activePage === page && (
 <span className="absolute -bottom-1.5 start-0 h-[2.5px] w-full rounded-full bg-[var(--acc,#D9722B)]" />
 )}
 </button>
 ))}
 {liveCategories.filter((c) => c !== 'الكل').slice(0, 3).map((c) => (
 <button
 key={c}
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); window.setTimeout(scrollToProducts, 60); }}
 className={`hidden shrink-0 whitespace-nowrap text-sm font-semibold xl:block ${effectiveCategory === c && activePage === 'products' ? 'text-[var(--acc-text,#B85A1B)]' : 'opacity-80 hover:opacity-100'}`}
 >
 <Bdi>{st(c)}</Bdi>
 </button>
 ))}
 </div>
 <div className="flex shrink-0 items-center gap-2">
 <div className="relative hidden items-center md:flex">
 <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 opacity-40" />
 <input
 type="text"
 placeholder={st('ابحث عن أي منتج...')}
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 className={`w-full max-w-[240px] rounded-full border py-2 pe-4 ps-10 text-xs font-bold outline-none transition-colors ${
 isDarkTemplate
 ? 'border-slate-700 bg-slate-900 text-white focus:border-[var(--acc,#D9722B)]'
 : 'border-slate-300 bg-slate-100 text-slate-900 focus:border-[var(--acc,#D9722B)]'
 }`}
 />
 </div>
 {soundToggleBtn}
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-black text-[var(--on-acc,#FFFFFF)] shadow-sm transition-transform active:scale-95"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 <ShoppingBag className="h-5 w-5" />
 <span>{st('السلة')}</span>
 {cart.length > 0 && (
 <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-950 px-1 text-[11px] font-bold text-white">
 {cartCount}
 </span>
 )}
 {cart.length > 0 && (
 <span className="whitespace-nowrap text-[12px] font-black tabular-nums" dir="ltr">
 {grandTotal} {currencyLabel}
 </span>
 )}
 </button>
 <a
 href={`https://wa.me/${waDigits}`}
 target="_blank"
 rel="noreferrer"
 aria-label="WhatsApp"
 className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full opacity-85 hover:opacity-100"
 >
 <MessageCircle className="h-5 w-5" />
 </a>
 </div>
 </div>
 </div>
 )}

 </header>
 )}
 {eoShowSearch && (
 <div data-store-search className="mx-auto w-full max-w-[1280px] px-4 pt-3 sm:px-6 lg:px-8" style={{ order: -20 }}>
 <div className="flex items-center gap-2 rounded-full border border-black/15 bg-white px-4 py-2.5 text-slate-900 shadow-sm dark:border-white/15 dark:bg-slate-900 dark:text-white">
 <Search className="h-4 w-4 shrink-0 opacity-50" />
 <input
 data-store-search-input
 type="text"
 placeholder={st('ابحث عن أي منتج...')}
 value={searchQuery}
 onChange={(e) => { setSearchQuery(e.target.value); if (activePage !== 'products' && activePage !== 'offers') setActivePage('products'); }}
 className="min-w-0 flex-1 bg-transparent text-sm font-bold outline-none"
 />
 {searchQuery && (
 <span className="shrink-0 text-[11px] font-black opacity-60">{filteredProducts.length} {st('نتيجة')}</span>
 )}
 <button
 type="button"
 aria-label={searchQuery ? st('مسح البحث') : st('إغلاق البحث')}
 data-store-search-clear
 onClick={() => { if (searchQuery) setSearchQuery(''); else setEoShowSearch(false); }}
 className="shrink-0 rounded-full p-1 hover:bg-black/5 dark:hover:bg-white/10"
 >
 <X className="h-4 w-4" />
 </button>
 </div>
 </div>
 )}
 {eoMenuOpen && (
 <div className="fixed inset-0 z-[80]" role="dialog" aria-label={st('قائمة المتجر')}>
 <button type="button" aria-label={st('إغلاق القائمة')} className="absolute inset-0 h-full w-full bg-black/50" onClick={() => setEoMenuOpen(false)} />
 <aside data-store-menu-drawer className="absolute inset-y-0 start-0 flex w-[300px] max-w-[85vw] flex-col gap-1 overflow-y-auto bg-white p-4 text-slate-900 shadow-2xl dark:bg-slate-900 dark:text-white">
 <div className="mb-2 flex items-center justify-between">
 <p className="text-base font-black"><Bdi>{storeConfig.storeName}</Bdi></p>
 <button type="button" aria-label={st('إغلاق')} onClick={() => setEoMenuOpen(false)} className="rounded-full p-1.5 hover:bg-black/5 dark:hover:bg-white/10">
 <X className="h-5 w-5" />
 </button>
 </div>
 <button type="button" data-store-menu-search onClick={() => { setEoMenuOpen(false); openStoreSearch(); }} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-black hover:bg-slate-500/10">
 <Search className="h-4 w-4 shrink-0" />{st('بحث')}
 </button>
 <button type="button" data-store-menu-sound onClick={toggleSounds} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-black hover:bg-slate-500/10">
 {soundsOn ? <Volume2 className="h-4 w-4 shrink-0" /> : <VolumeX className="h-4 w-4 shrink-0" />}{soundsOn ? st('كتم الصوت') : st('تشغيل الصوت')}
 </button>
 {(eo.darkToggle ?? false) && (
 <button type="button" data-store-menu-dark onClick={() => { playClick(); setEoDarkOverride((v) => (v === null ? !isDarkTemplate : !v)); }} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-black hover:bg-slate-500/10">
 {isDarkTemplate ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}{st('تبديل المظهر')}
 </button>
 )}
 {STORE_PAGES.map(([page, label]) => (
 <button
 key={page}
 type="button"
 onClick={() => { playClick(); setActivePage(page as 'home' | 'offers' | 'products' | 'about'); setEoMenuOpen(false); if (page === 'products' || page === 'offers') window.setTimeout(scrollToProducts, 60); else window.scrollTo({ top: 0, behavior: 'smooth' }); }}
 className={`rounded-xl px-3 py-2.5 text-start text-sm font-black ${activePage === page ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'hover:bg-black/5 dark:hover:bg-white/10'}`}
 >
 {label}
 </button>
 ))}
 <p className="mt-3 px-3 text-[11px] font-black opacity-50">{st('التصنيفات')}</p>
 {liveCategories.filter((c) => c !== 'الكل').map((c) => (
 <button
 key={c}
 type="button"
 data-store-menu-category={c}
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); setEoMenuOpen(false); window.setTimeout(scrollToProducts, 60); }}
 className={`rounded-xl px-3 py-2.5 text-start text-sm font-bold ${effectiveCategory === c ? 'bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)]' : 'hover:bg-black/5 dark:hover:bg-white/10'}`}
 >
 <Bdi>{st(c)}</Bdi>
 </button>
 ))}
 <a
 href={`https://wa.me/${waDigits}`}
 target="_blank"
 rel="noreferrer"
 data-store-menu-whatsapp
 className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2.5 text-sm font-black text-emerald-600 dark:text-emerald-400"
 >
 <MessageCircle className="h-4 w-4" />
 {st('تواصل واتساب')}
 </a>
 </aside>
 </div>
 )}


 {/* Generic hero = StorefrontFirstFold hero (12 industry architectures) —
     the same component the covers scale down, so card == bought
     store. Paradigm templates early-return above with their own
     viewport; the Teko bento feature hero below suppresses this one.
     Announcement bar + real sticky header above are untouched
     (externalHeader: cart/search/menu wiring stays there); sections
     below / cart / checkout unchanged. Variant: merchant's Studio
     pick (legacy values normalized), else the template's archetype. */}
 {activePage === 'home' && !features?.bentoHero && isSectionOn(storeConfig, 'heroBanner') && collectionHeroImg && (
 <div style={{ order: liveOrderOf('heroBanner') }}>
 <Suspense fallback={<div className="min-h-[320px]" aria-hidden="true" />}><StorefrontFirstFold externalHeader
 layout="responsive"
 name={storeConfig.storeName}
 slug={store.templateId}
 niche={storeConfig.niche}
 heroImage={collectionHeroImg}
 accent={liveAccent}
 headline={heroTitle}
 tagline={templateMeta?.categoryBadge}
 subtitle={displayTagline !== heroTitle ? displayTagline : templateMeta?.description}
 featuredName={storeConfig.products[0]?.name}
 featuredPrice={storeConfig.products[0]?.price}
 products={storeConfig.products.slice(0, 4).map((p) => ({ name: p.name, price: p.price, imageUrl: p.imageUrl, originalPrice: p.originalPrice }))}
 categories={liveCategories}
 resolveHeroForTemplate
 heroArchetypeRaw={storeConfig.heroArchetype}
 displayFontRaw={templateLite?.displayFont}
 lang={storeLang}
 highlights={storeConfig.textHighlights}
 ctaLabel={st('تسوق المجموعة الآن')}
 onCta={() => { const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 onSearch={(q) => { setSearchQuery(q); setActivePage('products'); window.setTimeout(scrollToProducts, 60); }}
 onCategory={(c) => { setSelectedCategory(c); setActivePage('products'); window.setTimeout(scrollToProducts, 60); }}
 /></Suspense>
 </div>
 )}

 {/* Module 3 purge: the under-hero pages row
     (الرئيسية/العروض/المنتجات/عن المتجر) is REMOVED for every
     template — it duplicated the header menu drawer + bottom bar
     navigation. Pages stay reachable from the header menu (and the
     bottom bar where the cart axis has one). */}

 {axes.categories === 'tabs' && (activePage === 'home' || activePage === 'products') && isSectionOn(storeConfig, 'categoriesBar') && (
 <div
 className="store-categories sticky z-20 border-b"
 style={{ ...(liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : { backgroundColor: isDarkTemplate ? '#090D16' : '#FFFFFF' }), order: liveOrderOf('categoriesBar'), top: showOverlayHeader ? 0 : liveHeaderH }}
 >
 <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-5 overflow-x-auto scrollbar-none">
 {showOverlayHeader && (
 <span className="shrink-0 truncate text-sm font-black" style={{ color: 'var(--acc, #D9722B)' }}><Bdi>{storeConfig.storeName}</Bdi></span>
 )}
 {liveCategories.map((cat) => (
 <button
 key={cat}
 onClick={() => { playClick(); setSelectedCategory(cat); setActivePage('products'); window.setTimeout(scrollToProducts, 60); }}
 className={`shrink-0 text-sm font-black pb-0.5 border-b-2 whitespace-nowrap ${effectiveCategory === cat ? 'border-[var(--acc-text,#B85A1B)] text-[var(--acc-text,#B85A1B)]' : 'border-transparent opacity-85 hover:opacity-100'}`}
 >
 <Bdi>{st(cat)}</Bdi>
 </button>
 ))}
 </div>
 </div>
 )}

 {axes.categories === 'tiles' && activePage === 'home' && !(isEasyOrders && (eo.categoryTiles === 'tiles' || eo.categoryTiles === 'circles')) && isSectionOn(storeConfig, 'categoriesBar') && (
 <section className="store-categories max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6" style={{ order: liveOrderOf('categoriesBar') }}>
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
 {liveCategories.filter((c) => c !== 'الكل').map((c) => {
 const img = storeConfig.products.find((p) => p.category === c)?.imageUrl;
 return (
 <button
 key={c}
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className="relative rounded-2xl overflow-hidden aspect-[4/3] lg:aspect-[16/10] group text-right"
 >
 {img ? <SmartStoreImage src={img} alt={c} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 motion-reduce:transition-none motion-reduce:group-hover:scale-100" /> : null}
 <span className="absolute inset-0 bg-black/40 flex items-end p-3">
 <span className="text-white font-black text-base"><Bdi>{st(c)}</Bdi></span>
 </span>
 </button>
 );
 })}
 </div>
 </section>
 )}

 {/* Pills categories nav — one line for every header variant
     (the old standard/non-standard pair was complementary), placed
     after the hero like the Studio preview. Suppressed when the EO
     navRow pills already render it (standard header + navRow template). */}
 {(activePage === 'home' || activePage === 'products') && axes.categories === 'pills' && isSectionOn(storeConfig, 'categoriesBar') && !(isHeaderStandard && isEasyOrders && (eo.navRow ?? false)) && (<div style={{ order: liveOrderOf('categoriesBar') }}>{renderCategoryPills()}</div>)}

 {/* Easy-orders home sections: category tiles + countdown */}
 {activePage === 'home' && axes.categories === 'tiles' && isEasyOrders && (eo.categoryTiles === 'tiles' || eo.categoryTiles === 'circles') && isSectionOn(storeConfig, 'categoriesBar') && (
 <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6" style={{ order: liveOrderOf('categoriesBar') }}>
 <div className={eo.categoryTiles === 'circles' ? 'flex gap-4 overflow-x-auto pb-1' : 'grid grid-cols-3 lg:grid-cols-4 gap-3 lg:gap-6'}>
 {liveCategories.filter((c) => c !== 'الكل').map((c) => {
 const img = storeConfig.products.find((p) => p.category === c)?.imageUrl;
 return eo.categoryTiles === 'circles' ? (
 <button
 key={c}
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className="shrink-0 flex flex-col items-center gap-1.5"
 >
 <span className="w-20 h-20 rounded-full overflow-hidden border-2 border-black/10 bg-slate-100 block">
 {img ? <SmartStoreImage src={img} alt={c} className="w-full h-full object-cover" /> : null}
 </span>
 <span className="text-xs font-black"><Bdi>{st(c)}</Bdi></span>
 </button>
 ) : (
 <button
 key={c}
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className="relative rounded-2xl overflow-hidden aspect-[4/3] lg:aspect-[16/10] group"
 >
 {img ? <SmartStoreImage src={img} alt={c} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 motion-reduce:transition-none motion-reduce:group-hover:scale-100" /> : null}
 <span className="absolute inset-0 bg-black/40 flex items-end p-3">
 <span className="text-white font-black text-sm lg:text-base"><Bdi>{st(c)}</Bdi></span>
 </span>
 </button>
 );
 })}
 </div>
 </section>
 )}

 {activePage === 'home' && showCountdown && storeConfig.offerEndsAt && isSectionOn(storeConfig, 'countdown') && (
 <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6" style={{ order: liveOrderOf('countdown') }}>
 <div className="rounded-3xl p-5 text-center space-y-3 text-white" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 <h3 className="font-black text-lg">{features?.countdownTitle ?? eo.countdownTitle ?? st('عرض لفترة محدودة')}</h3>
 {eoCountdownMs > 0 ? (
 <div className="flex items-center justify-center gap-2" dir="ltr">
 {[
 [eoCountdownParts.days, st('يوم')],
 [eoCountdownParts.hours, st('ساعة')],
 [eoCountdownParts.mins, st('دقيقة')],
 [eoCountdownParts.secs, st('ثانية')],
 ].map(([v, label]) => (
 <span key={label as string} className="min-w-14 rounded-2xl bg-white/15 px-2 py-2">
 <span className="block font-mono font-black text-xl">{String(v).padStart(2, '0')}</span>
 <span className="block text-[10px] font-bold opacity-80">{label as string}</span>
 </span>
 ))}
 </div>
 ) : (
 <p className="font-black text-sm">{st('انتهى العرض')}</p>
 )}
 <button
 onClick={() => { const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className="px-5 py-2 rounded-full bg-white font-black text-xs"
 style={{ color: 'var(--acc, #D9722B)' }}
 >
 {st('تسوق الآن')}
 </button>
 </div>
 </section>
 )}

 {/* Shared template features (templateFeatures map): story rings,
     reels, lookbook, Kicks hero + deal calculator, bundle banner.
     Home only, above the products grid. */}
 {/* Teko bento hero: replaces every default hero (all hero branches
     above are guarded with !features?.bentoHero). First in the feature
     sections so it renders where the hero would. */}
 {/* Pinned flow slot 35: template feature sections render between
     the countdown and the grid. They are template identity, not
     reorderable sections. */}
 <div style={{ order: 35 }}>
 {activePage === 'home' && features?.bentoHero && eoHeroProduct && (
 <Suspense fallback={null}><BentoHero
 product={eoHeroProduct}
 currency={currencyLabel}
 accent={liveAccent}
 onAccText={liveOnAcc}
 videoUrl={eo.demoVideoUrl}
 onOpenProduct={openProduct}
 /></Suspense>
 )}
 {activePage === 'home' && features?.storyRings && (
 <Suspense fallback={null}><StoryRings
 rings={featuresModule ? featuresModule.resolveStoryRings(storeConfig.products, liveCategories) : []}
 selected={effectiveCategory}
 onSelect={(c) => { playClick(); setSelectedCategory(c); setActivePage('products'); const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 accent={liveAccent}
 /></Suspense>
 )}
 {activePage === 'home' && features?.reels && (
 <Suspense fallback={null}><ReelsFeed
 products={storeConfig.products.filter((p) => p.visible !== false)}
 currency={currencyLabel}
 accent={liveAccent}
 onAccText={liveOnAcc}
 layout="auto"
 viewsFor={(p) => (featuresModule ? featuresModule.resolveProductViews(p, features) : { front: p.imageUrl })}
 onOpenProduct={openProduct}
 onAddToCart={(p, s, c, q) => handleAddToCart(p, s ?? '', c ?? '', q ?? 1)}
 /></Suspense>
 )}
 {activePage === 'home' && features?.lookbook && (
 <Suspense fallback={null}><LookbookStrip
 products={storeConfig.products.filter((p) => p.visible !== false)}
 currency={currencyLabel}
 accent={liveAccent}
 onAccText={liveOnAcc}
 onOpenProduct={openProduct}
 onAddToCart={(p, s, c, q) => handleAddToCart(p, s ?? '', c ?? '', q ?? 1)}
 /></Suspense>
 )}
 {activePage === 'home' && features?.colorwaySwitcher && eoHeroProduct && (
 <Suspense fallback={null}><ColorwaySwitcher
 product={eoHeroProduct}
 sizes={features.quickSizes ?? eoHeroProduct.sizes ?? []}
 currency={currencyLabel}
 accent={liveAccent}
 onAccText={liveOnAcc}
 onAddToCart={(p, size, color, qty) => handleAddToCart(p, size, color, qty)}
 /></Suspense>
 )}
 {activePage === 'home' && features?.dealCalculator && eoHeroProduct && (
 <Suspense fallback={null}><BundleCalculator
 product={eoHeroProduct}
 sizes={features.quickSizes ?? eoHeroProduct.sizes ?? []}
 currency={currencyLabel}
 accent={liveAccent}
 onAccText={liveOnAcc}
 onAddToCart={(p, size, color, qty) => handleAddToCart(p, size, color, qty)}
 /></Suspense>
 )}
 {activePage === 'home' && features?.bundleBanner && (
 <Suspense fallback={null}><BundleBar
 text={features.bundleBanner.text}
 cta={features.bundleBanner.cta}
 accent={liveAccent}
 onCta={() => {
 if (features.bundleBanner?.mode === 'add' && bundleRule?.kind === 'fixedCombo') {
 const combo = featuresModule ? featuresModule.resolveComboProducts(storeConfig.products, bundleRule) : {};
 if (combo.a) handleAddToCart(combo.a, combo.a.sizes?.[0] ?? '', combo.a.colors?.[0]?.name ?? '', 1);
 if (combo.b) handleAddToCart(combo.b, combo.b.sizes?.[0] ?? '', combo.b.colors?.[0]?.name ?? '', 1);
 setIsCartOpen(true);
 } else {
 const el = document.getElementById('products-section');
 if (el) el.scrollIntoView({ behavior: 'smooth' });
 }
 }}
 /></Suspense>
 )}
 {activePage === 'home' && features?.comparison && (
 <Suspense fallback={null}><ComparisonBlock
 title={features.comparison.title}
 rows={features.comparison.rows}
 accent={liveAccent}
 /></Suspense>
 )}
 </div>

 {/* ======================================================== */}
 {/* 3. PRODUCTS GRID */}
 {/* ======================================================== */}
 {showLiveMain && (
 <main id="products-section" className="mx-auto w-full min-w-0 max-w-[1280px] px-4 sm:px-6 lg:px-8 py-10 space-y-6" style={{ order: liveOrderOf('bestSellers') }}>
 {activePage === 'about' ? (
 <div
 className={`rounded-3xl border p-6 sm:p-8 space-y-4 ${
 isDarkTemplate ? 'bg-[#131A29] border-slate-800' : 'bg-white border-slate-200'
 }`}
 style={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}
 >
 <h2 className="text-xl sm:text-2xl font-black font-heading">{st('عن')} <Bdi>{storeConfig.storeName}</Bdi></h2>
 <p className="text-sm font-bold leading-relaxed opacity-80 break-words">{displayTagline}</p>
 <p className="text-xs font-bold leading-relaxed opacity-70">
 {st('متجر')} <Bdi>{storeConfig.storeName}</Bdi> {st('— تسوّق أونلاين بسهولة: ادفع عند الاستلام أو عبر إنستاباي، والشحن سريع لجميع المحافظات خلال 24-48 ساعة.')}
 </p>
 <div className="pt-2 space-y-3 text-sm font-bold">
 <p>{st('صاحب المتجر:')} {store.ownerName}</p>
 <p>
 {st('للتواصل والطلبات:')}{' '}
 <a href={`tel:${contactPhone}`} className="text-[var(--acc-text,#B85A1B)] underline underline-offset-2" dir="ltr">
 {contactPhone}
 </a>
 </p>
 <a
 href={`https://wa.me/${waDigits}`}
 target="_blank"
 rel="noreferrer"
 className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] font-black text-xs"
 >
 <MessageCircle className="w-4 h-4" />
 <span>{st('تواصل واتساب')}</span>
 </a>
 </div>
 </div>
 ) : (
 <>

 {axes.categories === 'text-links' && (activePage === 'home' || activePage === 'products') && ( isSectionOn(storeConfig, 'categoriesBar') && (
 <div className="store-categories flex flex-wrap items-center gap-x-5 gap-y-2">
 {liveCategories.map((cat) => (
 <button
 key={cat}
 onClick={() => { playClick(); setSelectedCategory(cat); setActivePage('products'); window.setTimeout(scrollToProducts, 60); }}
 className={`text-sm font-black underline underline-offset-4 ${effectiveCategory === cat ? 'text-[var(--acc-text,#B85A1B)]' : 'opacity-70 hover:opacity-100'}`}
 >
 <Bdi>{st(cat)}</Bdi>
 </button>
 ))}
 </div>
 ))}
 {(axes.categories === 'list' || axes.categories === 'select') && (activePage === 'home' || activePage === 'products') && ( isSectionOn(storeConfig, 'categoriesBar') && (
 <div className={`store-categories overflow-x-auto scrollbar-none ${axes.categories === 'list' ? 'lg:hidden' : ''}`}>
 <div className="flex items-center gap-2 py-1">
 {liveCategories.map((cat, i) => (
 <button
 key={i}
 onClick={() => { playClick(); setSelectedCategory(cat); setActivePage('products'); window.setTimeout(scrollToProducts, 60); }}
 aria-pressed={effectiveCategory === cat}
 className={`px-4 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition-all ${
 effectiveCategory === cat
 ? 'bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] shadow-xs'
 : 'border border-inherit/30 opacity-85 hover:opacity-100'
 }`}
 >
 <Bdi>{st(cat)}</Bdi>
 </button>
 ))}
 <span className="shrink-0 w-2" aria-hidden="true" />
 </div>
 </div>
 ))}
 {features?.globalViewToggle && (
 <div className="flex items-center gap-2">
 <span className="text-xs font-black opacity-60">{st('العرض:')}</span>
 <div className="flex rounded-full border border-black/15 overflow-hidden">
 <button
 type="button"
 onClick={() => setViewMode('model')}
 className={`px-4 py-1.5 text-xs font-black transition-colors ${viewMode === 'model' ? 'text-[var(--on-acc,#FFFFFF)]' : ''}`}
 style={viewMode === 'model' ? { backgroundColor: 'var(--acc, #D9722B)' } : undefined}
 aria-pressed={viewMode === 'model'}
 >
 {st('على الموديل')}
 </button>
 <button
 type="button"
 onClick={() => setViewMode('garment')}
 className={`px-4 py-1.5 text-xs font-black transition-colors ${viewMode === 'garment' ? 'text-[var(--on-acc,#FFFFFF)]' : ''}`}
 style={viewMode === 'garment' ? { backgroundColor: 'var(--acc, #D9722B)' } : undefined}
 aria-pressed={viewMode === 'garment'}
 >
 {st('القطعة فقط')}
 </button>
 </div>
 </div>
 )}
 {showBestSellersLive && (
 <>
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div className="min-w-0">
 <h2 className="text-xl sm:text-2xl font-black font-heading">
 {activePage === 'offers' ? st('العروض والخصومات') : activePage === 'products' ? st('كل المنتجات') : st('أحدث المنتجات المعروضة')} ({pageProducts.length})
 </h2>
 <p className="text-xs opacity-60 font-bold mt-0.5">
 {activePage === 'offers'
 ? st('خصومات حقيقية — السعر القديم مشطوب والخصم محسوب من السعر الأصلي')
 : st('اضغط على أي منتج لمعاينة المقاسات والألوان والطلب الفوري')}
 </p>
 </div>

 <span className="text-xs font-mono font-bold text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D]">
 {effectiveCategory}
 </span>
 {isEasyOrders && (eo.sortable ?? false) && (
 <div data-store-sort className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label={st('ترتيب المنتجات')}>
 {([['featured', st('الأكثر رواجاً')], ['low', st('السعر: من الأقل')], ['high', st('السعر: من الأعلى')]] as const).map(([v, label]) => (
 <button
 key={v}
 type="button"
 onClick={() => { playClick(); setEoSort(v); }}
 className={`rounded-full px-2.5 py-1.5 text-xs font-black ${eoSort === v ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'border border-black/20 bg-white text-slate-900 dark:border-white/20 dark:bg-slate-900 dark:text-white'}`}
 >
 {label}
 </button>
 ))}
 </div>
 )}
 </div>

 {pageProducts.length === 0 ? (
 <p className="text-center py-16 text-sm font-bold opacity-60">
 {activePage === 'offers'
 ? st('لا توجد عروض حالياً — تابعنا قريباً لأحدث الخصومات.')
 : st('لا توجد منتجات مطابقة لبحثك.')}
 </p>
 ) : (
 isProductsRows ? (
 isTinyCatalog ? (
 <div className={tinyCatalogGridClass}>
 {eoVisibleProducts.map((p) => renderMarketCard(p, true))}
 </div>
 ) : (
 <div className="reveal-instant store-products space-y-8">
 {activePage === 'offers' ? (
 <div>
 <h3 className="font-black text-base mb-3">{st('العروض والخصومات')}</h3>
 {renderMarketRow(eoVisibleProducts)}
 </div>
 ) : effectiveCategory !== 'الكل' ? (
 <div>
 <h3 className="font-black text-base mb-3">{effectiveCategory}</h3>
 {renderMarketRow(eoVisibleProducts)}
 </div>
 ) : (
 liveCategories.filter((c) => c !== 'الكل').map((c) => {
 const rowProds = eoVisibleProducts.filter((p) => p.category === c);
 if (rowProds.length === 0) return null;
 return (
 <div key={c}>
 <h3 className="font-black text-base mb-3">{c}</h3>
 {renderMarketRow(rowProds)}
 </div>
 );
 })
 )}
 </div>
 )
 ) : isProductsMenuList ? (
 <div className="reveal-instant store-products space-y-3">
 {eoVisibleProducts.map(renderMenuRow)}
 </div>
 // Products axis 'large-cards' in a lookbook store: full-width look
 // cards (family flavor — the only family-keyed product branch).
 ) : isProductsLargeCards && isLookbookFamily ? (
 <div className="space-y-6">
 {eoVisibleProducts.map(renderLookCard)}
 </div>
 ) : (
 <div className="flex items-start gap-6">
 {axes.categories === 'list' && (
 <aside className="hidden lg:block w-48 shrink-0">
 <p className="font-black text-sm mb-3">{st('التصنيفات')}</p>
 <div className="space-y-2">
 {liveCategories.map((cat) => (
 <button
 key={cat}
 onClick={() => { playClick(); setSelectedCategory(cat); setActivePage('products'); window.setTimeout(scrollToProducts, 60); }}
 className={`block text-sm font-black ${effectiveCategory === cat ? 'text-[var(--acc-text,#B85A1B)]' : 'opacity-60 hover:opacity-100'}`}
 >
 <Bdi>{st(cat)}</Bdi>
 </button>
 ))}
 </div>
 </aside>
 )}
 <ProductsShell key={features?.filterPills ? `filter-${effectiveCategory}` : 'grid'} {...(axes.products === 'carousel' ? { accent: liveAccent, viewportDesktop: true } : {})} className={`reveal-instant store-products ${axes.products === 'carousel' ? 'flex-1 min-w-0' : features?.masonry ? 'tf-masonry' : productGridClass} ${features?.filterPills ? 'tf-filter-in' : ''}`}>
 {eoVisibleProducts.map((prod, prodIdx) => {
 const isWish = wishlist.includes(prod.id);
 if (isEasyOrders) {
 const discount = prod.originalPrice && prod.originalPrice > prod.price
 ? Math.round((1 - prod.price / prod.originalPrice) * 100)
 : 0;
 const quickAdd = eo.cardQuickAdd ?? 'bar';
 return (
 <div
 key={prod.id}
 onClick={() => openProduct(prod)}
 className="effect-tilt bg-white text-slate-900 rounded-3xl overflow-hidden cursor-pointer hover:-translate-y-1 hover:shadow-xl transition-all duration-300 border border-slate-200"
 style={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}
 >
 <div className={`relative ${isProductsGallery ? (prodIdx % 2 === 0 ? 'aspect-square' : 'aspect-[4/5]') : isProductsLargeCards ? 'aspect-[16/10]' : 'aspect-[4/5]'} bg-slate-100 overflow-hidden`}>
 {renderCardImage(prod, 'w-full h-full object-cover')}
 {/* Module 3: max ONE badge per card; bottom corner stays free
     for the quick-add bag (was overlapping the badge stack). */}
 {(prod.promoBadge || prod.stockStatus || (discount > 0 && isSectionOn(storeConfig, 'badges'))) && (
 <span className="absolute top-2 right-2 z-10 flex max-w-[calc(100%-16px)]">
 <ProductCardBadge product={prod} discountPct={isSectionOn(storeConfig, 'badges') ? discount : 0} discountPulse={!!storeConfig.offerEndsAt} />
 </span>
 )}
 {(eo.wishlist ?? false) && (
 <button
 onClick={(e) => { e.stopPropagation(); playClick(); toggleWishlist(prod.id); }}
 className="absolute top-2 left-2 p-2 rounded-full bg-white/90 text-slate-900 shadow"
 aria-label={st('أضف للمفضلة')}
 >
 <Heart className={`w-4 h-4 ${wishlist.includes(prod.id) ? 'fill-red-500 text-red-500' : ''}`} />
 </button>
 )}
 {(eo.compare ?? false) && (
 <button
 onClick={(e) => {
 e.stopPropagation(); playClick();
 setCompareIds((prev) => prev.includes(prod.id) ? prev.filter((id) => id !== prod.id) : prev.length >= 3 ? prev : [...prev, prod.id]);
 }}
 className={`absolute ${eo.wishlist ? 'top-11 left-2' : 'top-2 left-2'} p-2 rounded-full shadow ${compareIds.includes(prod.id) ? 'bg-slate-950 text-white' : 'bg-white/90 text-slate-900'}`}
 aria-label={st('قارن المنتج')}
 >
 <Scale className="w-4 h-4" />
 </button>
 )}
 {quickAdd === 'bag' && (
 <button
 disabled={isSoldOut(prod)}
 onClick={(e) => {
 e.stopPropagation();
 if ((prod.sizes?.length ?? 0) > 1) { openProduct(prod); return; }
 handleAddToCart(prod, prod.sizes?.[0] || selectedSize, cardVariantOf(prod)?.nameAr || prod.colors?.[0]?.name || selectedColor);
 }}
 className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-white shadow-lg flex items-center justify-center transition-transform active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
 aria-label={isSoldOut(prod) ? st('نفذت الكمية') : (prod.sizes?.length ?? 0) > 1 ? st('اختر المقاس وأضف') : st('أضف للسلة')}
 >
 <ShoppingBag className="w-5 h-5" />
 </button>
 )}
 </div>
 <div className="p-3 space-y-1">
 <p className="text-[11px] font-bold" style={{ color: 'var(--sf-muted)' }}>{prod.category}</p>
 <h3 className="font-black text-sm leading-snug line-clamp-2" dir="auto">
 <Bdi>{prod.name}</Bdi>
 </h3>
 {cardVariantSwatches(prod)}
 {((eo.cardColorDots ?? false) || (features?.colorDots ?? false)) && !prod.colorVariants && prod.colors && prod.colors.length > 0 && (
 <div className="flex items-center gap-1.5 pt-0.5">
 {prod.colors.map((c) => (
 <span
 key={c.name}
 title={c.name}
 className="w-4 h-4 rounded-full border border-black/15"
 style={{ backgroundColor: c.hex }}
 />
 ))}
 </div>
 )}
 <p className="font-black text-base lg:text-[16px] tabular-nums pt-0.5">
 {discount > 0 ? (
 <span className="text-[#C0392B]">{prod.price} {currencyLabel}</span>
 ) : (
 <span>{prod.price} {currencyLabel}</span>
 )}
 {prod.originalPrice && prod.originalPrice > prod.price && (
 <span className="text-xs opacity-50 line-through mr-1.5 font-bold">
 {prod.originalPrice}
 </span>
 )}
 </p>
 {features?.specChips && prod.features && prod.features.length > 0 && (
 <div className="flex flex-wrap gap-1 pt-1">
 {prod.features.slice(0, 4).map((f) => (
 <span key={f} className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-black">{f}</span>
 ))}
 </div>
 )}
 {features?.quickSize && variantPolicyFor({ ...prod, sizes: features.quickSizes ?? prod.sizes }, { niche: storeConfig.brandNiche ?? storeConfig.niche, decision: storeConfig.variantDecision ?? null, variantsOverride: storeConfig.variantsOverride ?? null }).showSelector && (
 <div className="pt-1">
 <Suspense fallback={null}><QuickSizeMatrix sizes={variantPolicyFor({ ...prod, sizes: features.quickSizes ?? prod.sizes }, { niche: storeConfig.brandNiche ?? storeConfig.niche, decision: storeConfig.variantDecision ?? null, variantsOverride: storeConfig.variantsOverride ?? null }).options} onQuickAdd={(size) => handleAddToCart(prod, size, prod.colors?.[0]?.name ?? '', 1)} accent={liveAccent} onAccText={liveOnAcc} label={st('المقاس:')} /></Suspense>
 </div>
 )}
 {quickAdd === 'bar' && (
 <button
 disabled={isSoldOut(prod)}
 onClick={(e) => {
 e.stopPropagation();
 if ((prod.sizes?.length ?? 0) > 1) { openProduct(prod); return; }
 handleAddToCart(prod, prod.sizes?.[0] || selectedSize, cardVariantOf(prod)?.nameAr || prod.colors?.[0]?.name || selectedColor);
 }}
 className="w-full py-2.5 rounded-full text-[var(--on-acc,#FFFFFF)] font-black text-xs transition-transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
 style={{ backgroundColor: 'var(--acc, #C2410C)' }}
 >
 {isSoldOut(prod) ? st('نفذت الكمية') : (prod.sizes?.length ?? 0) > 1 ? st('اختر المقاس وأضف') : st('أضف إلى السلة')}
 </button>
 )}
 </div>
 </div>
 );
 }

 return (
 <div
 key={prod.id}
 onClick={() => openProduct(prod)}
 className={`rounded-3xl border overflow-hidden flex flex-col justify-between transition-all duration-300 group cursor-pointer hover:-translate-y-1 hover:shadow-xl ${
 isDarkTemplate
 ? 'bg-[#131A29] border-slate-800'
 : 'bg-white border-slate-200'
 }`}
 style={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}
 >
 {/* Image Container */}
 <div className={`relative ${isProductsGallery ? (prodIdx % 2 === 0 ? 'aspect-square' : 'aspect-[4/5]') : isProductsLargeCards ? 'aspect-[4/3]' : 'aspect-square lg:aspect-[4/5] lg:h-auto'} bg-slate-100 dark:bg-slate-900 overflow-hidden flex items-center justify-center`}>
 {/* Module 3: max ONE badge per card (stock > label > promo). */}
 {(prod.badge || prod.promoBadge || prod.stockStatus) && (
 <span className="absolute top-3 right-3 z-10 flex max-w-[calc(100%-24px)]">
 {prod.stockStatus === 'sold-out' || prod.stockStatus === 'low-stock' || !prod.badge ? (
 <ProductCardBadge product={prod} />
 ) : (
 <span className="inline-flex max-w-full items-center truncate text-[10px] font-black bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] px-2.5 py-0.5 rounded-full shadow-xs">
 {prod.badge}
 </span>
 )}
 </span>
 )}

 <button
 onClick={(e) => {
 e.stopPropagation();
 playClick();
 setWishlist((prev) =>
 prev.includes(prod.id) ? prev.filter((id) => id !== prod.id) : [...prev, prod.id]
 );
 }}
 className="absolute top-3 left-3 p-2 rounded-full bg-white/90 dark:bg-slate-800/90 shadow-xs z-10"
 >
 <Heart
 className={`w-4 h-4 ${
 isWish ? 'fill-red-500 text-red-500' : 'text-slate-400'
 }`}
 />
 </button>

 {renderCardImage(prod, 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 motion-reduce:transition-none motion-reduce:group-hover:scale-100')}
 </div>

 {/* Details */}
 <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
 <div>
 <div className="flex items-center gap-1 text-[11px] text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D] font-bold mb-1">
 <Star className="w-3.5 h-3.5 fill-[var(--acc-text,#B85A1B)]" />
 <span>{prod.rating || 4.8}</span>
 </div>

 <h3 className="font-heading font-black text-sm sm:text-base lg:text-[15px] line-clamp-1 lg:line-clamp-2 leading-tight">
 <Bdi>{prod.name}</Bdi>
 </h3>
 <p className="text-[11px] font-bold line-clamp-1 mt-0.5" style={{ color: 'var(--sf-muted)' }}>
 {prod.category}
 </p>
 {prod.colorVariants && prod.colorVariants.length > 0 ? (
 <div className="pt-1">{cardVariantSwatches(prod)}</div>
 ) : features?.colorDots && prod.colors && prod.colors.length > 0 && (
 <div className="flex items-center gap-1.5 pt-1">
 {prod.colors.map((c) => (
 <span key={c.name} title={c.name} className="w-3.5 h-3.5 rounded-full border border-black/15" style={{ backgroundColor: c.hex }} />
 ))}
 </div>
 )}
 {features?.specChips && prod.features && prod.features.length > 0 && (
 <div className="flex flex-wrap gap-1 pt-1">
 {prod.features.slice(0, 4).map((f) => (
 <span key={f} className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-black">{f}</span>
 ))}
 </div>
 )}
 {features?.quickSize && prod.sizes && prod.sizes.length > 0 && (
 <div className="pt-1">
 <Suspense fallback={null}><QuickSizeMatrix sizes={features.quickSizes ?? prod.sizes} onQuickAdd={(size) => handleAddToCart(prod, size, prod.colors?.[0]?.name ?? '', 1)} accent={liveAccent} onAccText={liveOnAcc} label={st('المقاس:')} /></Suspense>
 </div>
 )}
 </div>

 {/* Price & Add to Cart button */}
 <div className="pt-2 border-t border-inherit/20 flex items-baseline justify-between">
 <div>
 <span className="text-base sm:text-lg lg:text-[16px] font-black font-mono tabular-nums text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D]">
 {prod.price} {currencyLabel}
 </span>
 {prod.originalPrice && (
 <span className="text-xs line-through mr-1 font-mono" style={{ color: 'var(--sf-muted)' }}>
 {prod.originalPrice}
 </span>
 )}
 </div>

 <button
 disabled={isSoldOut(prod)}
 onClick={(e) => {
 e.stopPropagation();
 if ((prod.sizes?.length ?? 0) > 1) { openProduct(prod); return; }
 handleAddToCart(prod, prod.sizes?.[0], cardVariantOf(prod)?.nameAr);
 }}
 className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-black text-xs hover:bg-[#C25E1D] dark:hover:bg-[#C25E1D] hover:text-slate-950 transition-colors shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
 >
 <span className="hidden sm:inline">{isSoldOut(prod) ? st('نفذت الكمية') : (prod.sizes?.length ?? 0) > 1 ? st('اختر المقاس وأضف') : st('أضف للسلة')}</span>
 <Plus className="w-4 h-4 sm:hidden" />
 </button>
 </div>
 </div>
 </div>
 );
 })}
 </ProductsShell>
 </div>
 ))}
 </>
 )}
 </>
 )}
 </main>
 )}
 {/* Phase 5 Module 5A desktop trust bar (desktop-only — mobile keeps
     its existing benefits/trust sections byte-identical): COD +
     InstaPay / Vodafone Cash −5% prepaid (real: prepaidPrice() is 5%
     off vs COD) + fast delivery. Desktop flex only (hidden lg:flex). */}
 {activePage === 'home' && (
 <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 hidden lg:block" style={{ order: liveOrderOf('benefits') }}>
 <div
 className="rounded-[24px] border px-6 py-4 hidden lg:grid grid-cols-4 gap-4"
 style={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}
 data-desktop-trust-bar
 >
 {[
 { Icon: Banknote, label: st('الدفع عند الاستلام') },
 { Icon: BadgePercent, label: st('خصم 5% على الدفع المسبق') },
 { Icon: ShieldCheck, label: st('إنستاباي وفودافون كاش') },
 { Icon: Truck, label: st('توصيل سريع خلال 24-48 ساعة') },
 ].map(({ Icon, label }) => (
 <span key={label} className="flex items-center justify-center gap-2 text-center text-sm font-black">
 <Icon className="h-5 w-5 shrink-0" style={{ color: 'var(--acc, #D9722B)' }} />
 {label}
 </span>
 ))}
 </div>
 </section>
 )}
 {/* Flash sale (home only): the discounted-products strip the Studio
     preview shows. Gated on sections.flashSale; hidden when the store
     has no genuinely discounted product. */}
 {activePage === 'home' && isSectionOn(storeConfig, 'flashSale') && offerProducts.length > 0 && (
 <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6" style={{ order: liveOrderOf('flashSale') }}>
 <div className="rounded-3xl border border-black/10 overflow-hidden" style={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}>
 {storeBannerImg ? (
 <SmartStoreImage slot="product-card" sizes="(max-width: 1024px) 100vw, 1280px" src={storeBannerImg} alt={storeConfig.storeName} className="w-full h-20 object-cover" />
 ) : null}
 <div className="p-4">
 <p className="font-black text-base"><Flame className="w-4 h-4 inline text-[#D9722B]" /> {st('عروض وخصومات')}</p>
 {offerProducts.map((p) => {
 const pct = discountPct(p);
 return (
 <div key={p.id} className="flex items-center gap-2 text-xs font-bold mt-2">
 <SmartStoreImage slot="thumbnail" src={p.imageUrl} alt={p.name} className="w-8 h-8 rounded-lg object-cover shrink-0" />
 <span className="flex-1 min-w-0 truncate" dir="auto"><Bdi>{p.name}</Bdi></span>
 {p.originalPrice && p.originalPrice > p.price ? (
 <span className="line-through opacity-50">{p.originalPrice}</span>
 ) : null}
 <span className="font-black">{p.price} {currencyLabel}</span>
 {pct > 0 ? (
 <span className="px-1.5 py-0.5 rounded-full text-white text-[10px] font-black shrink-0" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 {st('خصم')} {pct}%
 </span>
 ) : null}
 </div>
 );
 })}
 </div>
 </div>
 </section>
 )}
 {/* Easy-orders after-grid sections (home only): shop the look, benefits, before/after, FAQ */}
 {activePage === 'home' && isEasyOrders && (eo.shopTheLook ?? false) && (
 <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6" style={{ order: 55 }}>
 <h3 className="font-black text-lg mb-3">{st('تسوق الإطلالة')}</h3>
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
 {storeConfig.products.slice(0, 4).map((p) => (
 <button key={p.id} onClick={() => openProduct(p)} className="rounded-2xl overflow-hidden bg-white text-slate-900 border border-slate-200 text-right">
 <SmartStoreImage src={p.imageUrl} alt={p.name} className="w-full aspect-square object-cover" />
 <span className="block px-3 py-2 text-xs font-black truncate"><Bdi>{p.name}</Bdi></span>
 <span className="block px-3 pb-3 text-sm font-black" style={{ color: 'var(--acc, #D9722B)' }}>{p.price} {currencyLabel}</span>
 </button>
 ))}
 </div>
 </section>
 )}
 {activePage === 'home' && isEasyOrders && eo.benefits && eo.benefits.length > 0 && isSectionOn(storeConfig, 'benefits') && (
 <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6" style={{ order: liveOrderOf('benefits') }}>
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
 {eo.benefits.map((label, i) => {
 const Icon = EO_BENEFIT_ICONS[i % EO_BENEFIT_ICONS.length];
 return (
 <div key={label} className="rounded-2xl border border-black/10 px-3 py-4 flex flex-col items-center gap-2 text-center">
 <Icon className="w-6 h-6" style={{ color: 'var(--acc, #D9722B)' }} />
 <span className="text-xs font-black">{label}</span>
 </div>
 );
 })}
 </div>
 </section>
 )}
 {activePage === 'home' && isEasyOrders && (eo.beforeAfter ?? false) && storeConfig.products[0] && (
 <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6" style={{ order: 65 }}>
 <h3 className="font-black text-lg mb-3">{st('جرّب بنفسك')}</h3>
 <div className="relative rounded-3xl overflow-hidden aspect-[4/3] sm:aspect-[16/7] select-none">
 <SmartStoreImage slot="product-card" sizes="(max-width: 1024px) 100vw, 1280px" src={storeConfig.products[0].imageUrl} alt={storeConfig.products[0].name} className="absolute inset-0 w-full h-full object-cover" />
 <div className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${eoBeforeAfter}%` }}>
 <SmartStoreImage slot="product-card" sizes="(max-width: 1024px) 100vw, 1280px" src={storeConfig.products[0].imageUrl} alt="" className="absolute inset-y-0 left-0 h-full object-cover grayscale" style={{ width: '100vw', maxWidth: 'none' }} />
 </div>
 <div className="absolute inset-y-0 bg-white w-1 shadow" style={{ left: `${eoBeforeAfter}%` }} />
 <span className="absolute top-3 right-3 px-2 py-1 rounded-full bg-black/70 text-white text-[11px] font-black">{st('قبل')}</span>
 <span className="absolute top-3 left-3 px-2 py-1 rounded-full bg-white/90 text-slate-900 text-[11px] font-black">{st('بعد')}</span>
 <input
 type="range" min={0} max={100} value={eoBeforeAfter}
 onChange={(e) => setEoBeforeAfter(Number(e.target.value))}
 className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
 aria-label={st('مقارنة قبل وبعد')}
 />
 </div>
 </section>
 )}
 {activePage === 'home' && isEasyOrders && eo.faq && eo.faq.length > 0 && (
 <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6" style={{ order: 65 }}>
 <h3 className="font-black text-lg mb-3">{st('الأسئلة الشائعة')}</h3>
 <div className="space-y-2">
 {eo.faq.map((item) => (
 <div key={item.q} className="rounded-2xl border border-black/10 overflow-hidden">
 <button
 onClick={() => setEoFaqOpen(eoFaqOpen === item.q ? null : item.q)}
 className="w-full px-4 py-3 flex items-center justify-between gap-2 text-sm font-black"
 >
 <span className="text-right">{item.q}</span>
 <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${eoFaqOpen === item.q ? 'rotate-180' : ''}`} />
 </button>
 {eoFaqOpen === item.q && (
 <p className="px-4 pb-3 text-sm leading-relaxed opacity-80">{item.a}</p>
 )}
 </div>
 ))}
 </div>
 </section>
 )}


 {/* ======================================================== */}
 {/* 5. SHOPPING CART DRAWER */}
 {/* ======================================================== */}
 {isCartOpen && (
 <AccessibleModal
 label={st('سلة مشترياتك')}
 onClose={() => setIsCartOpen(false)}
 className={`fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex animate-fadeIn ${features?.cartResponsive ? 'items-end sm:items-stretch justify-center sm:justify-end' : 'justify-end'}`}
 panelClassName={`w-full max-w-md flex flex-col justify-between p-6 shadow-2xl ${
 features?.cartResponsive ? 'h-auto max-h-[88dvh] rounded-t-3xl sm:h-full sm:rounded-none' : 'h-full'
 } ${
 isDarkTemplate ? 'bg-[#111827] text-white' : 'bg-white text-slate-900'
 }`}
 panelStyle={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}
 panelProps={{
 onTouchStart: features?.cartResponsive ? (e) => { cartTouchStartY.current = e.touches[0].clientY; } : undefined,
 onTouchEnd: features?.cartResponsive ? (e) => { const start = cartTouchStartY.current; cartTouchStartY.current = null; if (start !== null && e.changedTouches[0].clientY - start > 70) setIsCartOpen(false); } : undefined,
 }}
 >
 {features?.cartResponsive && (
 <div className="sm:hidden mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-300 shrink-0" aria-hidden="true" />
 )}
 {/* Header */}
 <div className="flex items-center justify-between border-b pb-4 border-inherit/20">
 <div className="flex items-center gap-2">
 <ShoppingBag className="w-5 h-5 text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D]" />
 <h3 className="font-heading font-black text-lg">{st('سلة مشترياتك')} ({cart.length})</h3>
 </div>
 <button
 type="button"
 aria-label={st('إغلاق')}
 onClick={() => setIsCartOpen(false)}
 className="p-1 rounded-full opacity-60 hover:opacity-100"
 >
 <X className="w-5 h-5" />
 </button>
 </div>
 {cartPriceNotice}

 {/* Cart Items List */}
 <div className="flex-1 overflow-y-auto py-4 space-y-3">
 {cart.length === 0 ? (
 <div className="text-center py-16 space-y-3 opacity-60">
 <ShoppingBag className="w-12 h-12 mx-auto stroke-1" />
 <p className="font-bold text-sm">{st('سلتك فارغة حالياً')}</p>
 </div>
 ) : (
 // Discounted lines (same order/length as cart, so the index-based
 // qty buttons still line up) — the unit price shown matches the
 // subtotal, not the pre-discount price.
 bundleResult.lines.map((item, index) => (
 <div
 key={`${item.id}-${item.selectedSize ?? ''}-${item.selectedColor ?? ''}`}
 className="p-3 rounded-2xl border border-inherit/20 flex items-center gap-3"
 >
 <SmartStoreImage
 slot="thumbnail"
 src={item.imageUrl}
 alt={item.name}
 className="w-14 h-14 rounded-xl object-contain bg-slate-100 dark:bg-slate-800 p-1"
 />
 <div className="flex-1">
 <h4 className="font-bold text-xs line-clamp-1"><Bdi>{item.name}</Bdi></h4>
 <div className="text-[11px] opacity-60 mt-0.5 font-mono">
 {item.price} {currencyLabel} {item.selectedSize ? `• ${st('المقاس:')} ${item.selectedSize}` : ''}{item.selectedColor ? ` • ${item.selectedColor}` : ''}
 </div>
 <div className="flex items-center gap-2 mt-2">
 <button
 onClick={() => handleUpdateQty(index, -1)}
 className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold"
 >
 -
 </button>
 <span className="font-mono font-bold text-xs">{item.quantity}</span>
 <button
 onClick={() => handleUpdateQty(index, 1)}
 className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold"
 >
 +
 </button>
 <button
 type="button"
 aria-label={st('إزالة من السلة')}
 data-cart-remove
 onClick={() => { playClick(); setCart((prev) => prev.filter((_, i) => i !== index)); }}
 className="ms-auto flex items-center gap-1 text-[11px] font-black text-red-500 hover:text-red-600"
 >
 <Trash2 className="h-3.5 w-3.5" />
 {st('إزالة')}
 </button>
 </div>
 </div>
 </div>
 ))
 )}
 </div>

 {/* Summary & Checkout CTA */}
 {cart.length > 0 && (
 <div className="border-t pt-4 border-inherit/20 space-y-3">
 {features?.upsell && (
 <Suspense fallback={null}><CartUpsell
 products={storeConfig.products.filter((p) => p.visible !== false)}
 cart={cart}
 keywords={features.upsell.keywords}
 maxPrice={features.upsell.maxPrice}
 title={features.upsell.title}
 currency={currencyLabel}
 accent={liveAccent}
 onAccText={liveOnAcc}
 onAdd={(p) => handleAddToCart(p, p.sizes?.[0] ?? '', p.colors?.[0]?.name ?? '', 1)}
 /></Suspense>
 )}
 {bundleResult.discount > 0 && (
 <p className="text-[11px] font-black text-green-600">{bundleResult.label ?? `${st('وفّرت')} ${Math.round(bundleResult.discount)} ${currencyLabel} ${st('مع عرض الباقة')}`}</p>
 )}
 {freeShipThreshold && freeShipThreshold > 0 && (
 <div className="space-y-1.5">
 <p className="text-[11px] font-bold">
 {eoFreeShipReached
 ? st('مبروك! طلبك مؤهل للشحن المجاني')
 : `${st('أضف')} ${freeShipThreshold - cartSubtotal} ${currencyLabel} ${st('للشحن المجاني')}`}
 </p>
 <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
 <div
 className="h-full rounded-full transition-all"
 style={{ width: `${Math.min(100, (cartSubtotal / (freeShipThreshold ?? 1)) * 100)}%`, backgroundColor: 'var(--acc, #D9722B)' }}
 />
 </div>
 </div>
 )}
 <div className="space-y-1.5 text-xs font-bold">
 <div className="flex justify-between">
 <span className="opacity-70">{st('المجموع الفرعي:')}</span>
 <span className="font-mono">{cartSubtotal} {currencyLabel}</span>
 </div>
 <div className="flex justify-between">
 <span className="opacity-70">{st('مصاريف الشحن:')}</span>
 <span className="font-mono text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D]">{shippingFee} {currencyLabel}</span>
 </div>
 <div className="flex justify-between text-base font-black pt-2 border-t border-inherit/15">
 <span>{st('الإجمالي الكلي:')}</span>
 <span className="font-mono text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D]">{grandTotal} {currencyLabel}</span>
 </div>
 </div>

 <button
 onClick={() => {
 setIsCartOpen(false);
 setIsCheckoutOpen(true);
 }}
 className="w-full py-4 rounded-2xl bg-[var(--acc,#D9722B)] hover:bg-[#C25E1D] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:hover:bg-[#C25E1D] dark:text-[var(--on-acc,#FFFFFF)] font-black text-sm shadow-xl transition-transform active:scale-95"
 >
 {st('متابعة إلى إتمام الشراء')} 
 </button>
 </div>
 )}
 </AccessibleModal>
 )}

 {/* ======================================================== */}
 {/* 6. CHECKOUT MODAL (Customer Details) */}
 {/* ======================================================== */}
 {isCheckoutOpen && (
 <AccessibleModal
 label={st('إتمام الطلب')}
 onClose={() => setIsCheckoutOpen(false)}
 className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm p-4 flex justify-center overflow-y-auto overscroll-contain animate-fadeIn"
 panelClassName={`max-w-md w-full m-auto rounded-3xl p-6 space-y-4 shadow-2xl border ${
 isDarkTemplate
 ? 'bg-[#111827] border-slate-700 text-white'
 : 'bg-white border-slate-200 text-slate-900'
 }`}
 panelStyle={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}
 >
 <div className="flex items-center justify-between border-b pb-3 border-inherit/20">
 <h3 className="font-heading font-black text-base">{st('إتمام طلبك من')} <Bdi>{storeConfig.storeName}</Bdi></h3>
 <button
 type="button"
 aria-label={st('إغلاق')}
 onClick={() => setIsCheckoutOpen(false)}
 className="p-1 rounded-full opacity-60 hover:opacity-100"
 >
 <X className="w-5 h-5" />
 </button>
 </div>
 {cartPriceNotice}

 <form onSubmit={handleCompleteOrder} noValidate className="space-y-3 text-xs">
 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('name')}>{st('اسمك بالكامل:')} <span className="rounded-full bg-[#C2410C] px-1.5 py-px text-[9px] font-black text-white">{st('مطلوب')}</span></label>
 <input
 type="text"
 required
 placeholder={st('مثال: كريم عبد العزيز')}
 value={customerName}
 {...checkoutA11y.fieldProps('name', undefined, { lang: storeLang })}
 onChange={(e) => setCustomerName(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 {checkoutA11y.errorEl('name')}
 </div>

 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('phone')}>{st('رقم الواتساب / الهاتف للتأكيد:')} <span className="rounded-full bg-[#C2410C] px-1.5 py-px text-[9px] font-black text-white">{st('مطلوب')}</span></label>
 <input
 type="tel"
 dir="ltr"
 inputMode="tel"
 autoComplete="tel"
 required
 placeholder="010XXXXXXXX"
 value={customerPhone}
 {...checkoutA11y.fieldProps('phone', undefined, { lang: storeLang })}
 onChange={(e) => setCustomerPhone(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-mono font-bold"
 />
 {checkoutA11y.errorEl('phone')}
 </div>

 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('governorate')}>{st('المحافظة:')} <span className="rounded-full bg-[#C2410C] px-1.5 py-px text-[9px] font-black text-white">{st('مطلوب')}</span></label>
 <Suspense fallback={<div aria-hidden="true" className="w-full min-h-[44px] p-2.5 rounded-xl border border-inherit/30 bg-inherit" />}>
 <SketchSelect
value={customerGov}
onChange={(v) => { playClick(); setCustomerGov(v); }}
options={EGYPT_GOVERNORATES.map((g) => {
const fee = merchantSettings?.shippingFees?.[g] ?? merchantSettings?.shippingFeeDefault ?? DEFAULT_GOVERNORATE_SHIPPING_FEES[g];
return { value: g, label: `${st(g)} — ${st('الشحن')} ${fee} ${currencyLabel}` };
})}
theme={isDarkTemplate ? 'dark' : 'light'}
aria-label={st('المحافظة')}
menuFontFamily="var(--store-font-family, inherit)"
accentColor={liveAccent}
className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
id={checkoutA11y.fieldId('governorate')}
dataAttributes={{ 'data-checkout-governorate': '', 'data-checkout-field': 'governorate' }}
/>
 </Suspense>

 </div>

 <div>
 <label className="block font-bold mb-1">{st('طريقة الدفع:')}</label>
 <div data-checkout-pay-methods className="flex flex-wrap gap-1.5" role="group" aria-label={st('طريقة الدفع')}>
 {availablePayMethods.map((v) => {
   const pct = discountPctFor(paymentSettings, v);
   const label =
     v === 'cash_on_delivery'
       ? st('الدفع عند الاستلام')
       : v === 'instapay'
         ? `${st('تحويل إنستاباي')}${pct > 0 ? ` −${pct}%` : ''}`
         : v === 'vodafone_cash'
           ? `${st('فودافون كاش')}${pct > 0 ? ` −${pct}%` : ''}`
           : st('الدفع بالبطاقة البنكية');
   return (
     <button
       key={v}
       type="button"
       data-pay-method={v}
       aria-pressed={activePayMethod === v}
       onClick={() => { playClick(); setPaymentMethod(v); setReceiptError(''); }}
       className={`rounded-full px-3 py-1.5 text-xs font-black ${activePayMethod === v ? 'bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)]' : 'border border-black/20 dark:border-white/20'}`}
     >
       {label}
     </button>
   );
 })}
 </div>
 {/* Merchant payment details for the selected method (Module 2) */}
 {activePayMethod === 'cash_on_delivery' && (codFeeAmount > 0 || paymentSettings.cod.noteAr) && (
   <p className="mt-2 text-[11px] font-black rounded-xl border border-inherit/20 p-2.5" data-cod-details>
     {codFeeAmount > 0 && <span>{st('رسوم إضافية عند الاستلام:')} {codFeeAmount} {currencyLabel}</span>}
     {paymentSettings.cod.noteAr && <span className="block opacity-75">{paymentSettings.cod.noteAr}</span>}
   </p>
 )}
 {(activePayMethod === 'instapay' || activePayMethod === 'vodafone_cash') && (() => {
   const isIp = activePayMethod === 'instapay';
   const value = isIp ? paymentSettings.instapay.accountValue : paymentSettings.vodafoneCash.walletNumber;
   return (
     <div className="mt-2 space-y-2 rounded-xl border border-inherit/20 p-3" data-merchant-pay-details={activePayMethod}>
       <p className="text-[11px] font-black">
         {isIp ? st('حوّل على إنستاباي المتجر:') : st('حوّل على فودافون كاش المتجر:')}
       </p>
       <div className="flex items-center gap-2">
         <span className="flex-1 min-w-0 truncate text-sm font-black tabular-nums" dir="ltr">{value}</span>
         <button
           type="button"
           data-copy-pay-number
           onClick={() => {
             void navigator.clipboard?.writeText(value).then(() => {
               setCopiedPayNumber(true);
               window.setTimeout(() => setCopiedPayNumber(false), 2000);
             }).catch(() => setCopiedPayNumber(false));
           }}
           className="shrink-0 rounded-lg bg-[#141517] px-2.5 py-1.5 text-[11px] font-black text-white dark:bg-white dark:text-[#141517]"
         >
           {copiedPayNumber ? st('اتنسخ!') : st('نسخ الرقم')}
         </button>
       </div>
       {isIp && paymentSettings.instapay.accountName && (
         <p className="text-[11px] font-bold opacity-75">{st('اسم صاحب الحساب:')} {paymentSettings.instapay.accountName}</p>
       )}
       {isIp && paymentSettings.instapay.paymentLink && (
         <span className="flex flex-wrap items-center gap-1.5">
           <a
             href={paymentSettings.instapay.paymentLink}
             target="_blank"
             rel="noreferrer"
             data-instapay-link
             className="inline-flex rounded-lg border-2 border-inherit/30 px-2.5 py-1.5 text-[11px] font-black"
           >
             {st('فتح رابط إنستاباي')}
           </a>
           <span data-payment-host-pill="verified" className="inline-flex items-center gap-1 rounded-full border border-emerald-600/40 bg-emerald-600/10 px-2 py-0.5 text-[10px] font-black text-emerald-700 dark:text-emerald-300">
             {st('دومين دفع معتمد')}: <span dir="ltr">{checkPaymentUrl(paymentSettings.instapay.paymentLink, 'instapay').host}</span>
           </span>
         </span>
       )}
       <label className="block">
         <span className="mb-1 block text-[11px] font-black">
           {st('صورة إيصال التحويل')}{receiptRequired ? ' *' : ` (${st('اختياري')})`}
         </span>
         <input
           type="file"
           accept="image/*"
           data-receipt-upload
           onChange={(e) => { setReceiptFile(e.target.files?.[0] ?? null); setReceiptError(''); }}
           className="w-full rounded-xl border border-inherit/30 bg-inherit p-2.5 text-xs font-bold"
         />
         {receiptFile && <span className="mt-1 block truncate text-[11px] font-bold opacity-70">{receiptFile.name}</span>}
       </label>
       {receiptError && <p role="alert" className="text-[11px] font-black text-red-600 dark:text-red-400">{receiptError}</p>}
     </div>
   );
 })()}
 {activePayMethod === 'card' && (
   <div className="mt-2 space-y-2 rounded-xl border border-inherit/20 p-3" data-card-gateway-details>
     <div className="flex flex-wrap gap-1.5 grayscale" aria-label={st('البطاقات المقبولة')}>
       {paymentSettings.onlineGateway.acceptedCards.map((card) => (
         <span key={card} data-accepted-card={card} className="rounded-md border border-black/25 px-2 py-1 text-[11px] font-black dark:border-white/25">
           {card === 'visa' ? 'Visa' : card === 'mastercard' ? 'Mastercard' : card === 'meeza' ? 'Meeza' : 'Apple Pay'}
         </span>
       ))}
     </div>
     <p className="text-[11px] font-bold opacity-75">
       {st('هنسجل طلبك الأول وبعدين هنفتحلك صفحة الدفع بالبطاقة بتاعة المتجر.')}
     </p>
     {paymentSettings.onlineGateway.checkoutUrl && (
       <span data-payment-host-pill="verified" className="inline-flex items-center gap-1 rounded-full border border-emerald-600/40 bg-emerald-600/10 px-2 py-0.5 text-[10px] font-black text-emerald-700 dark:text-emerald-300">
         {st('دومين دفع معتمد')}: <span dir="ltr">{checkPaymentUrl(paymentSettings.onlineGateway.checkoutUrl, 'gateway').host}</span>
       </span>
     )}
   </div>
 )} </div>

 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('address')}>{st('العنوان التفصيلي للتوصيل:')} <span className="rounded-full bg-[#C2410C] px-1.5 py-px text-[9px] font-black text-white">{st('مطلوب')}</span></label>
 <input
 type="text"
 required
 placeholder={st('اسم الشارع، رقم العمارة، رقم الشقة')}
 value={customerAddress}
 {...checkoutA11y.fieldProps('address', undefined, { lang: storeLang })}
 onChange={(e) => setCustomerAddress(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 {checkoutA11y.errorEl('address')}
 </div>

 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('notes')}>{st('ملاحظات للمندوب (اختياري):')}</label>
 <textarea
 rows={2}
 placeholder={st('مثال: رن الجرس واسيب الأوردر مع الأمن')}
 value={orderNotes}
 {...checkoutA11y.fieldProps('notes', undefined, { lang: storeLang, textarea: true })}
 onChange={(e) => setOrderNotes(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 {checkoutA11y.errorEl('notes')}
 </div>

 {((!isEconomyStore && merchantSettings?.promoCodes?.some((c) => c.active)) || newsletterPromo?.enabled) && (
 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('promo')}>{st('كود الخصم (اختياري):')}</label>
 <input {...checkoutA11y.fieldProps('promo')} data-promo-input placeholder="CODE" value={promoCodeInput} onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())} className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-mono font-bold" />
 {promo && <p className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 mt-1" data-promo-applied>{st('اتطبق خصم')} {promoDiscount} {currencyLabel} بكود {promo.code} ✓</p>}
 </div>
 )}
 {cartStockIssues.length > 0 && (
 <div data-stock-warnings className="space-y-1">
 {cartStockIssues.map((issue) => (
 <p key={issue.productId + issue.messageAr} className={`text-[11px] font-black rounded-xl p-2.5 border ${issue.level === 'out' ? 'bg-red-500/10 border-red-500/40 text-red-600 dark:text-red-400' : 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-300'}`}>{issue.messageAr}</p>
 ))}
 </div>
 )}
 {stockError && <p data-stock-error className="text-[11px] font-black rounded-xl p-2.5 border bg-red-500/10 border-red-500/40 text-red-600 dark:text-red-400">{stockError}</p>}
 <div className="p-3 rounded-xl bg-[#D9722B]/10 border border-[#D9722B]/30 font-bold flex justify-between items-center text-xs">
 <span>{st('المبلغ المطلوب تسليمه:')}</span>
 <span data-checkout-total className="text-base font-black font-mono text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D]">
 {checkoutTotal} {currencyLabel}
 </span>
 </div>
 {prepaidDiscountAmount > 0 && (
 <p className="text-center text-[11px] font-black text-emerald-600 dark:text-emerald-400" data-prepaid-discount>
 {st('وفّرت')} {prepaidDiscountAmount} {currencyLabel} {st('بالدفع المسبق')} (−{prepaidDiscountPct}%)
 </p>
 )}
 {codFeeAmount > 0 && (
 <p className="text-center text-[11px] font-black opacity-70" data-cod-fee-note>
 {st('شامل رسوم الدفع عند الاستلام')} +{codFeeAmount} {currencyLabel}
 </p>
 )}

 <button
 type="submit"
 disabled={checkoutBusy}
 aria-disabled={cartStockBlocked.length > 0 || !turnstileReady || (receiptUploadNeeded && !receiptTurnstileReady)}
 onClick={(e) => {
   if (cartStockBlocked.length > 0) {
     e.preventDefault();
     setStockError(cartStockBlocked.map((i) => i.messageAr).join(' — '));
     document.querySelector('[data-stock-warnings], [data-stock-error]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
   } else if (!turnstileReady || (receiptUploadNeeded && !receiptTurnstileReady)) {
     e.preventDefault();
     setTurnstileWanted(true);
     setStockError(st(TURNSTILE_WAIT_AR));
   }
 }}
 className={`sticky bottom-0 w-full py-3.5 rounded-2xl bg-[var(--acc,#C2410C)] disabled:opacity-50 hover:bg-[#9A3412] text-[var(--on-acc,#FFFFFF)] font-black text-sm shadow-xl transition-transform active:scale-95 flex items-center justify-center gap-2 ${cartStockBlocked.length > 0 || !turnstileReady ? 'opacity-70' : ''}`}
 >
 <Send className="w-4 h-4" />
 <span>{checkoutBusy ? st('بنبعت طلبك…') : activePayMethod === 'cash_on_delivery' ? st('تأكيد الطلب الآن') : activePayMethod === 'card' ? st('تأكيد الطلب والدفع بالبطاقة') : st('تأكيد وإرسال الطلب الآن')} </span>
 </button>
 </form>
 </AccessibleModal>
 )}

 {/* Footer (pinned slot 80): ONE footer only — the Phase 4 signature
     footer <SketchSignatureFooter variant="storefront"> below. The old
     preset-flavour variant blocks (newsletter / trust / links-columns /
     social / payment / big-cta / contact / wordmark) were deleted
     2026-12-11 (footer fix, worker B): they rendered ABOVE the new
     footer on old stored configs and duplicated the store name/
     description up to 3x, with underlined policy links and hardcoded
     bg-white payment chips. Wave-2: the footer axis IS threaded now
     (footerStyle={rawAxes.footer}, mirroring the Studio preview) so the
     bought store shows the same one of the 10 footer styles the merchant
     previewed; every preset/override still gets exactly one footer. The
     The seal capsule in Band 4 replaces the old plain-line
     Powered-by (Phase 4, ADAPTATION 4). */}
 {isSectionOn(storeConfig, 'footer') && (
 <div
 className="relative z-10 w-full shrink-0"
 style={{
 order: 80,
 // --ft-* theme tokens for the signature footer (Phase 4 replaces the
 // --store-* tokens worker B set here — the footer reads --ft-* with
 // light fallbacks, so a preview without these vars still renders).
 // Dark-modern default (#1E293B card) matches the old compact
 // footer's look.
 '--ft-bg': liveCardBg ?? (isDarkTemplate ? '#1E293B' : '#FFFFFF'),
 '--ft-surface': isDarkTemplate ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
 '--ft-border': isDarkTemplate ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
 '--ft-text': liveTone?.textColor ?? (isDarkTemplate ? '#F8FAFC' : '#111111'),
 '--ft-muted': isDarkTemplate ? 'rgba(248,250,252,0.62)' : 'rgba(17,17,17,0.60)',
 '--ft-accent': liveAccent,
 '--ft-brand-orange': '#F97316',
 '--ft-dock-clearance': '108px',
 } as React.CSSProperties}
 >
 {/* Signature footer (variant="storefront"): drafting seam + brand/
     contact, link grid + trust, payment capsules, legal + seal +
     in-row back-to-top. Phone appears once (WhatsApp pill); no white
     pills, no neon green, no underlines; the InstaPay -5% micro-tag
     stays OFF (no instapayDiscountPct — no such offer exists in code).
     hasFloatingBottomDock is true whenever a Module 1 bottom bar
     renders (any cart axis except 'floating' with the floating pill),
     so Band 4 + seal stay fully visible and tappable above it. */}
 <Suspense fallback={null}><SketchSignatureFooter
 variant="storefront"
 footerStyle={rawAxes.footer}
 themeMode={isDarkTemplate ? 'dark' : 'light'}
 storeSlug={subdomain}
 templateSlug={store.templateId}
 niche={storeConfig.niche}
 storeName={storeConfig.storeName}
 logoUrl={storeLogoImg}
 showStoreName={storeConfig.showStoreNameWithLogo}
 taglineAr={displayTagline}
 whatsappNumber={contactPhone}
 paymentConfig={{
   cod: paymentSettings.cod.enabled,
   instapay: paymentSettings.instapay.enabled,
   vodafoneCash: paymentSettings.vodafoneCash.enabled,
   instapayDiscountPct: paymentSettings.instapay.discountPct || undefined,
 }}
 signatureMode="standard"
 enableAbuseReport
 hasFloatingBottomDock={isBottomBarCart(rawAxes.cart, isSectionOn(storeConfig, 'floatingCart')) || (rawAxes.cart === 'floating' && isSectionOn(storeConfig, 'floatingCart')) || !!features?.stickyBuyBar}
 onNavigate={(page) => {
 playClick();
 // 'bestSellers' has no dedicated page: the products page is where
 // best sellers are browsed (its best-sellers section lives on home).
 setActivePage(page === 'bestSellers' ? 'products' : page);
 window.scrollTo({ top: 0 });
 }}
 onBackToTop={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
 /></Suspense>
 </div>
 )}

 {/* ======================================================== */}
 {/* 7. ORDER CONFIRMATION MODAL */}
 {/* ======================================================== */}
 {orderConfirmed && (
 <AccessibleModal
 label={st('تم تأكيد طلبك بنجاح!')}
 onClose={() => setOrderConfirmed(null)}
 className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md p-4 flex justify-center overflow-y-auto overscroll-contain animate-fadeIn"
 panelClassName="max-w-md w-full m-auto bg-slate-900 border-2 border-[var(--acc,#D9722B)] dark:border-[#D9722B]/60 rounded-3xl p-6 text-white text-center space-y-4 shadow-2xl"
 >
 <div className="w-16 h-16 rounded-full bg-[#D9722B]/20 text-zinc-400 mx-auto flex items-center justify-center">
 <CheckCircle2 className="w-10 h-10" />
 </div>

 <h3 className="font-heading font-black text-2xl">{st('تم تأكيد طلبك بنجاح!')} </h3>
 <div className="font-mono text-sm font-bold bg-slate-800 p-2 rounded-xl text-zinc-400">
 {st('رقم الطلب:')} <Ltr>#{orderConfirmed?.id}</Ltr>
 </div>

 <p className="text-xs text-slate-300 leading-relaxed font-bold">
 {st('شكراً يا')} <Bdi>{orderConfirmed?.customerName}</Bdi>!{' '}
 {(orderConfirmed as TenantCustomerOrder & { paymentStatus?: string }).paymentStatus === 'pending_verification'
   ? st('تم استلام طلبك، والدفع لسه في انتظار تأكيد المتجر — هيتواصلوا معاك بعد مراجعة التحويل.')
   : (orderConfirmed as TenantCustomerOrder & { paymentStatus?: string }).paymentStatus === 'awaiting_receipt'
     ? st('تم استلام طلبك، ولسه محتاجين تأكيد التحويل — ابعت صورة الإيصال للمتجر على واتساب.')
     : <>{st('تم استلام طلبك وجاري تجهيزه للشحن إلى')} {st(orderConfirmed.customerGovernorate)}.</>}
 {' '}{st('المبلغ الإجمالي:')} {orderConfirmed.totalAmount} {st('ج.م')}.
 </p>
 {orderConfirmed.paymentMethod === 'card' && paymentSettings.onlineGateway.checkoutUrl && (
 <a href={paymentSettings.onlineGateway.checkoutUrl} target="_blank" rel="noopener noreferrer" data-card-pay-link className="block w-full py-3 rounded-2xl bg-[var(--acc,#D9722B)] hover:bg-[#C25E1D] text-[var(--on-acc,#FFFFFF)] font-black text-xs shadow-md">
 {st('إكمال الدفع بالبطاقة')}
 </a>
 )}

 <div className="pt-2 space-y-2">
 <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300 font-medium">
            {st('تم إرسال تفاصيل الفاتورة ومتابعة الشحن تلقائياً لخدمة عملاء المتجر عبر واتساب.')}
          </div>

          <a
            href={contactPhone ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
              `أهلاً، أود متابعة شحن طلبي رقم #${orderConfirmed?.id} باسم ${orderConfirmed?.customerName}`
            )}` : '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3 rounded-2xl bg-[var(--acc,#D9722B)] hover:bg-[#C25E1D] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:hover:bg-[#C25E1D] dark:text-[var(--on-acc,#FFFFFF)] font-black text-xs shadow-md flex items-center justify-center gap-2 transition-transform active:scale-95"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{st('متابعة الشحن مع خدمة العملاء عبر واتساب')}</span>
          </a>

 <button
 onClick={() => setOrderConfirmed(null)}
 className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs"
 >
 {st('متابعة التسوق')}
 </button>
 </div>
 </AccessibleModal>
 )}

 {/* Easy-orders sticky buy bar + floating WhatsApp + social-proof toast.
     All gated on eo flags; the toast shows ONLY a real recent order. */}
 {isEasyOrders && axes.cart === 'sticky-bar' && (eo.stickyBuyBar ?? false) && isSectionOn(storeConfig, 'floatingCart') && eoHeroProduct && !isCartOpen && !isCheckoutOpen && !activeProduct && (
 <div key={cart.length} className="store-cart slide-up-in fixed bottom-0 inset-x-0 z-40 border-t border-black/10 bg-white/95 backdrop-blur px-4 py-3 flex items-center gap-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] text-slate-900">
 <SmartStoreImage slot="thumbnail" src={eoHeroProduct.imageUrl} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
 <div className="flex-1 min-w-0">
 <p className="text-xs font-black truncate" dir="auto"><Bdi>{eoHeroProduct.name}</Bdi></p>
 <p className="text-xs font-black" style={{ color: 'var(--acc, #D9722B)' }}>{eoHeroProduct.price} {currencyLabel}</p>
 </div>
 <button
 onClick={() => openProduct(eoHeroProduct)}
 className="px-5 py-2.5 rounded-full text-white font-black text-xs shadow-md transition-transform active:scale-95"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 {eoBuyLabel}
 </button>
 </div>
 )}
 {/* Shared template features: sticky buy bar (set / mada / volt /
     kicks) when the template's eo block does not already enable the
     easy-orders sticky bar. Not on bottom-nav stores (their own nav
     already sits at the bottom). */}
 {features?.stickyBuyBar && !(isEasyOrders && (eo.stickyBuyBar ?? false)) && axes.cart !== 'bottom-nav' && isSectionOn(storeConfig, 'floatingCart') && eoHeroProduct && !isCartOpen && !isCheckoutOpen && !activeProduct && (
 <Suspense fallback={null}><StickyBuyBar
 product={eoHeroProduct}
 currency={currencyLabel}
 accent={liveAccent}
 onAccText={liveOnAcc}
 buyLabel={eoBuyLabel}
 onOpenProduct={openProduct}
 /></Suspense>
 )}
 {isEasyOrders && axes.cart === 'sticky-bar' && (eo.stickyBuyBar ?? false) && isSectionOn(storeConfig, 'instantWhatsappCart') && (
 <a
 href={`https://wa.me/${waDigits}`}
 target="_blank"
 rel="noreferrer"
 aria-label={st('تواصل واتساب')}
 className="fixed bottom-20 left-4 z-40 w-12 h-12 rounded-full bg-[#25D366] text-white shadow-xl flex items-center justify-center transition-transform active:scale-90"
 >
 <MessageCircle className="w-6 h-6" />
 </a>
 )}
 {isEasyOrders && (eo.socialProofToast ?? false) && toastVisible && toastOrder && (
 <div className="fixed bottom-24 right-4 z-50 max-w-[calc(100vw-2rem)] w-80 rounded-2xl bg-white text-slate-900 shadow-2xl border border-black/10 p-3 flex items-start gap-3 animate-fadeIn">
 <span className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-white" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 <ShoppingBag className="w-4 h-4" />
 </span>
 <div className="flex-1 min-w-0">
 <p className="text-xs font-black leading-relaxed">{toastFirstName} {st('اشترى')} {toastProductName}</p>
 <p className="text-[11px] font-bold opacity-60">{toastAgo}</p>
 </div>
 <button
 onClick={() => { setToastVisible(false); setToastDismissed(true); }}
 className="p-1 shrink-0"
 aria-label={st('إغلاق')}
 >
 <X className="w-4 h-4" />
 </button>
 </div>
 )}
 {isEasyOrders && axes.cart === 'sticky-bar' && (eo.stickyBuyBar ?? false) && !isSectionOn(storeConfig, 'footer') && (
 <div className="h-16" aria-hidden="true" style={{ order: 90 }} />
 )}


 {/* Phase 5 Modules 1+2 chrome — one chrome per (raw) cart axis
     (see BOTTOM_BAR_STYLE_FOR_CART): the 10 values render the 10
     bottom-bar styles, except 'floating', which renders the Module 2
     morphing <FloatingStoreCart /> pill while the floating-cart section
     is on (and the morphing-pill-tabs bar when it is off). The pill
     NEVER renders while a bottom bar is active — structural (one axis
     picks one chrome) and enforced by the `hidden` prop. Bars hide on
     desktop (lg:hidden, inside StorefrontBottomBar); the pill stays
     visible at all widths, like the old floating button. Clearance is
     the h-[96px] spacer (order 90) so the last row + footer scroll
     fully above the chrome — the old h-16 spacers covered bottom-nav /
     sticky-bar only and the floating pill had 16px, so it covered
     titles (audit §7). The sticky buy bars (eo / feature) ARE the
     bottom chrome when they render, so this block returns null then —
     the eo buy bar keeps its own h-16 spacer above. The
     checkout-command-bar (sticky-bar) shows only with items in the
     cart and only while the floating-cart section is on, like the old
     sticky bar. The old side-edge drawer tab is retired: the
     curved-cradle-dock's 48px cart button is the cart entry. */}
 {(() => {
   const showFloating = isSectionOn(storeConfig, 'floatingCart');
   const eoBuyBar = isEasyOrders && axes.cart === 'sticky-bar' && (eo.stickyBuyBar ?? false) && showFloating;
   const featureBuyBar =
     !!features?.stickyBuyBar && showFloating && !(isEasyOrders && (eo.stickyBuyBar ?? false)) &&
     axes.cart !== 'bottom-nav' && !!eoHeroProduct;
   if (eoBuyBar || featureBuyBar) return null;
   const tabs: BottomBarTab[] = [
     { id: 'home', label: st('الرئيسية'), icon: 'home' },
     { id: 'offers', label: st('العروض'), icon: 'offers' },
     { id: 'products', label: st('المنتجات'), icon: 'grid' },
     { id: 'about', label: st('عن المتجر'), icon: 'about' },
   ];
   const openCart = () => { playClick(); setIsCartOpen(true); };
   const barCardBg = liveCardBg ?? (isDarkTemplate ? '#090D16' : '#FFFFFF');
   const barTextColor = liveTone?.textColor ?? (isDarkTemplate ? '#F8FAFC' : '#111111');
   if (rawAxes.cart === 'floating' && showFloating) {
     return (
       <>
         {/* The pill sits on the END side (left in RTL, `end-4`) — the
         same side as the Studio preview (PreviewChromeNew's
         `justify-end`), so what the merchant sees is what the customer
         gets. (The START side was tried first: it covered the first
         product's title at scroll 0 by 125x19px on the Sketch live
         store. The end side does NOT fully clear it either — the wide
         pill still covers the left column's title at scroll 0 by
         135x31px, empty badge by 29x35px of glyphs — because the first
         row sits at the viewport bottom at scroll 0 in both grids;
         scrolling ~30px reveals the title fully, and the last row
         scrolls fully above the pill via the pb clearance. The Studio
         Ferrari case is the same: the 48px badge overlaps the Ferrari
         title BLOCK by 48x19px at scroll 0 — see the step report for
         the text-level numbers. The brief allows `end-4` per setting.) */}
         <div className="fixed bottom-5 end-4 z-40">
           <Suspense fallback={null}><FloatingStoreCart
             cartCount={cartCount}
             cartTotal={grandTotal}
             currency={currencyLabel}
             onOpenCart={openCart}
             onBrowseProducts={scrollToProducts}
             accent={liveAccent}
             onAccent={liveOnAcc}
             hidden={isBottomBarCart(rawAxes.cart, showFloating)}
           /></Suspense>
         </div>
         {!isSectionOn(storeConfig, 'footer') && <div className="h-24" aria-hidden="true" style={{ order: 90 }} />}
       </>
     );
   }
   if (rawAxes.cart === 'sticky-bar' && !showFloating) return null;
   if (rawAxes.cart === 'sticky-bar' && cart.length === 0) {
     return (
       <div className="fixed bottom-0 inset-x-0 z-40 border-t border-black/10 bg-white/95 backdrop-blur px-4 py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
         <button type="button" data-bottom-cta="browse" onClick={() => { playClick(); scrollToProducts(); }} className="w-full py-3 rounded-full text-[var(--on-acc,#FFFFFF)] font-black text-sm" style={{ backgroundColor: 'var(--acc, #C2410C)' }}>
           {st('تصفح المنتجات')}
         </button>
       </div>
     );
   }
   return (
     <>
       <div className="fixed bottom-0 inset-x-0 z-40">
         <Suspense fallback={null}><StorefrontBottomBar
           styleId={bottomBarStyleForCart(rawAxes.cart)}
           mode="viewport"
           tabs={tabs}
           activeTab={isCartOpen ? 'cart' : activePage}
           onNavigate={(id) => { playClick(); setActivePage(id as 'home' | 'offers' | 'products' | 'about'); if (id === 'products' || id === 'offers') window.setTimeout(scrollToProducts, 60); else window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          onSearch={openStoreSearch}
           cartCount={cartCount}
           cartTotal={grandTotal}
           currency={currencyLabel}
           onOpenCart={openCart}
           onCheckout={openCart}
           onBrowseProducts={scrollToProducts}
           accent={liveAccent}
           onAccent={liveOnAcc}
           cardBg={barCardBg}
           textColor={barTextColor}
           dark={isDarkTemplate}
           whatsappUrl={`https://wa.me/${waDigits}`}
         /></Suspense>
       </div>
       {!isSectionOn(storeConfig, 'footer') && <div className="h-[96px]" aria-hidden="true" style={{ order: 90 }} />}
     </>
   );
 })()}

 {/* Compare tray (live store only) */}
 {isEasyOrders && (eo.compare ?? false) && compareIds.length > 0 && !isCompareOpen && (
 <button
 onClick={() => setIsCompareOpen(true)}
 className="fixed bottom-20 right-4 z-40 flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-950 text-white text-xs font-black shadow-xl"
 >
 <Scale className="w-4 h-4" />
 {st('قارن المنتجات')} ({compareIds.length})
 </button>
 )}
 {isEasyOrders && (eo.compare ?? false) && isCompareOpen && (
 <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-6 overflow-y-auto overscroll-contain" onClick={() => setIsCompareOpen(false)}>
 <div className="bg-white text-slate-900 w-full max-w-2xl rounded-t-3xl sm:rounded-3xl p-5 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
 <div className="flex items-center justify-between mb-4">
 <h3 className="font-black text-lg">{st('مقارنة المنتجات')}</h3>
 <button onClick={() => setIsCompareOpen(false)} className="p-2 rounded-full hover:bg-slate-100" aria-label={st('إغلاق')}>
 <X className="w-5 h-5" />
 </button>
 </div>
 {eoCompareProducts.length === 0 ? (
 <p className="text-sm font-bold opacity-70">{st('لا توجد منتجات للمقارنة.')}</p>
 ) : (
 <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${eoCompareProducts.length}, minmax(0, 1fr))` }}>
 {eoCompareProducts.map((p) => (
 <div key={p.id} className="space-y-2 text-center">
 <SmartStoreImage src={p.imageUrl} alt={p.name} className="w-full aspect-square object-cover rounded-2xl" />
 <p className="text-sm font-black"><Bdi>{p.name}</Bdi></p>
 <p className="font-black" style={{ color: 'var(--acc, #D9722B)' }}>{p.price} {currencyLabel}</p>
 {p.originalPrice && p.originalPrice > p.price ? (
 <p className="text-xs line-through opacity-50">{p.originalPrice} {currencyLabel}</p>
 ) : null}
 <button
 onClick={() => { handleAddToCart(p, p.sizes?.[0] ?? '', p.colors?.[0]?.name ?? '', 1); setIsCompareOpen(false); }}
 className="w-full py-2 rounded-full text-white text-xs font-black"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 {st('أضف للسلة')}
 </button>
 <button
 onClick={() => setCompareIds((prev) => prev.filter((id) => id !== p.id))}
 className="text-xs font-black text-red-500"
 >
 {st('إزالة')}
 </button>
 </div>
 ))}
 </div>
 )}
 </div>
 </div>
 )}
 {addedToastEl}{turnstileEl}
 </div>
 </ImageOverrideBoundary></CopyOverrideBoundary>
 </ShippingSettingsProvider>
 </StoreLanguageProvider>
 );
};
