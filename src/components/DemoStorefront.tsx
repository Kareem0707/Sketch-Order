// ---------------------------------------------------------------------------
// Demo storefront (Phase 5 Module 5B) — the #/demo/:templateSlug route and
// the #/store/:slug template fallback.
//
// Renders the SAME interactive runtime as the Module 4 preview modal:
// TemplateLiveStorefront (interactive) inside the local StoreCartProvider,
// with the QuickViewDrawer + CartCheckoutSheet + demo toast. The checkout
// is the modal's simulation — it NEVER writes to Supabase, never sends
// EmailJS, never charges anyone; submitting shows
// 'محاكاة طلب تجريبي ناجحة ✓' and clears the local cart only (see
// DemoStoreContext — this file imports nothing from storePersistence /
// supabase / emailjs; keep it that way).
//
// M1 (Stage 2): the preview bar + merchant-OS plan strip render ONLY
// with showPreviewChrome (explicit ?preview=1 via App). Public
// store/demo URLs render the clean storefront from y=0 with no
// toolbar offset and no device frame, desktop and mobile alike.
// With chrome on, the bar is a fixed-height strip at the top and the
// storefront scrolls in the flex-1 container below it, so the
// storefront's own sticky header parks exactly under the bar.
//
// Module 1 (10-module upgrade, Worker C): the bar is the shared
// PreviewTopBar (h-[54px], sticky) — الرجوع للقوالب (#/templates) +
// العودة للموقع (#/) + divider + browsing title with the English-only
// template name (RTL start), ديسكتوب/موبايل toggle (centre), تعديل في
// الاستوديو + امتلك هذا القالب ← (end). Desktop mode renders the
// storefront full-width; its content bands constrain themselves to
// max-w-[1280px] inside templateCardComposition (container queries),
// backgrounds stay full-bleed. Mobile mode shows the graphite
// 390x844 phone frame (full-bleed on a real phone), sheets contained
// to the frame screen via SheetBounds like the preview modal.
// ---------------------------------------------------------------------------

import '../platform.css';
import '../storefront.css';
import { BALANCED_MOTION_EFFECTS } from '../config/motion-effects';
import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ArrowLeft, Hammer } from 'lucide-react';
import type { StudioTemplateMeta } from './studioData';
import {
  formatTemplateDisplayTitle,
  templateCardTheme,
  TemplateLiveStorefront,
  type TemplateCardData,
} from './templateCardComposition';
// FIX3: NO catalogCardData registration here — it statically pulled
// studioData/productPools/catalogProfiles + templateFeatures into
// every /store/:slug demo fallback. The caller passes this one
// template's galleryLite card data (exact catalog resolution).
import {
  StoreCartProvider,
  useDemoStore,
  type SheetBounds,
} from './storefront/DemoStoreContext';
import {
  DeferredDemoSheets,
  DesktopPreviewFrame,
  PhonePreviewFrame,
  initialPreviewMode,
  useSmallPreviewViewport,
  type PreviewMode,
} from './PreviewTopBar';
// FIX3: preview chrome (top bar + merchant plan strip) renders only
// with ?preview=1 — lazy so a public store/demo visitor never
// downloads it (or pricingPlans/referral behind MerchantPlanUi).
const PreviewTopBar = React.lazy(() =>
  import('./PreviewTopBar').then((m) => ({ default: m.PreviewTopBar })),
);
const PreviewBackLink = React.lazy(() =>
  import('./PreviewTopBar').then((m) => ({ default: m.PreviewBackLink })),
);
const PlanPreviewSwitcher = React.lazy(() =>
  import('./merchant/MerchantPlanUi').then((m) => ({
    default: m.PlanPreviewSwitcher,
  })),
);
const LockedFeature = React.lazy(() =>
  import('./merchant/MerchantPlanUi').then((m) => ({
    default: m.LockedFeature,
  })),
);
import { useLanguage } from '../i18n';
import { TemplateLikeButton } from './TemplateLikeButton';
import { useFavorites } from '../lib/favorites';
import {
  getBrandPreviewSnapshotLite,
  subscribeBrandPreviewLite,
} from '../lib/brandPreviewRegistry';
import { playClick } from '../utils/soundEffects';
import { promoteFirstRowImages } from './storefront/zeroDelay';
import type { TemplateId } from '../types';
import { capabilitiesFor, merchantPlanOf, type MerchantPlanId } from '../config/merchant-plans';
import { storeLangAttrs, StoreLanguagePill, StoreLanguageProvider, type StoreLanguage } from './storefront/storeLanguage';
// Stage 3 L2: clean store/demo URL host (worker Q owns siteUrl.ts).
import { getDemoUrl, getStoreUrl } from '../config/siteUrl';

interface DemoStorefrontProps {
  template: StudioTemplateMeta;
  /** FIX3: this template's galleryLite card data (products /
   *  categories / niche / tagline / paradigm flag). Without it the
   *  theme falls back to a registered catalog provider (hosts that
   *  already carry the catalog) or empty products. */
  cardData?: TemplateCardData;
  onEditInStudio: (templateId: TemplateId) => void;
  onOwnTemplate: (templateId: TemplateId) => void;
  /** M1: preview chrome (PreviewTopBar + merchant-OS plan strip)
   *  renders ONLY when true — App passes it solely for an explicit
   *  ?preview=1 opt-in. Public store/demo URLs get the clean
   *  storefront from y=0: no toolbar, no plan switcher, no upsell,
   *  no device frame. Defaults to false (public-safe). */
  showPreviewChrome?: boolean;
  /** Merchant copy overrides when the caller has a store config;
   *  the public demo route has none (defaults render unchanged). */
  copyOverrides?: Record<string, string>;
}

/** Demo toast — same markup/copy as the preview modal's (Module 4). */
const DemoToast: React.FC = () => {
  const demo = useDemoStore();
  if (!demo?.toast) return null;
  return (
    <div
      role="status"
      className="absolute bottom-5 left-1/2 z-[95] -translate-x-1/2 rounded-full bg-[#16A34A] px-5 py-3 text-sm font-black whitespace-nowrap text-white shadow-2xl"
      data-demo-toast
    >
      {demo.toast}
    </div>
  );
};

export const DemoStorefront: React.FC<DemoStorefrontProps> = ({
  template, cardData,
  onEditInStudio,
  onOwnTemplate, copyOverrides, showPreviewChrome = false }) => {
  const { t, lang } = useLanguage();
  const { isFavorite, toggleFavorite } = useFavorites();
  // Recompute the theme when the brand-preview snapshot publishes
  // (engine/copy-bank load after mount): StoreCartProvider's
  // visibleProducts derive from this theme, so a frozen mount-time
  // theme kept native product names in the grid while the hero
  // adapted (oversized-tees/meter/sitra stale-copy defect).
  React.useSyncExternalStore(
    subscribeBrandPreviewLite,
    getBrandPreviewSnapshotLite,
    getBrandPreviewSnapshotLite,
  );
  const theme = templateCardTheme(template, undefined, cardData);
  const title = formatTemplateDisplayTitle(template.name, template.nameEn);
  const [chosenMode, setMode] = useState<PreviewMode>(initialPreviewMode);
  // Crash fix (2026-12-17): below 768px the demo is native mobile only
  // — toggling to the scaled 1280px miniature on a phone is the same
  // WebKit layer/memory pressure that killed the preview modal.
  const smallViewport = useSmallPreviewViewport();
  const mode: PreviewMode = smallViewport ? 'mobile' : chosenMode;
  // M5 Merchant OS plan preview (demo): switching re-renders the
  // merchant-tools strip locks/quotas; nothing is bought or saved.
  const [previewPlan, setPreviewPlan] = useState<MerchantPlanId>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('plan');
      return q ? merchantPlanOf(q) : 'economy';
    } catch { return 'economy'; }
  });
  const previewCaps = capabilitiesFor(previewPlan);
  // Storefront language demo: ar|en toggle (default ar; ?lang=en deep
  // link). The storefront + drawers render in this language/direction
  // regardless of the platform language, exactly like a bought store
  // whose config.storeLanguage is set in the Studio.
  const [storeLang, setStoreLang] = useState<StoreLanguage>(() => {
    try {
      // ?lang= in the search query OR the hash query
      // (#/store/x?lang=en) — shared links carry both shapes.
      const fromSearch = new URLSearchParams(window.location.search).get('lang');
      const hashQ = window.location.hash.indexOf('?');
      const fromHash =
        hashQ >= 0
          ? new URLSearchParams(window.location.hash.slice(hashQ + 1)).get('lang')
          : null;
      const q = fromSearch ?? fromHash;
      if (q === 'en' || q === 'ar') return q;
    } catch {}
    // Inferno is English-first: its demo opens in en/LTR unless the
    // ?lang= deep link says otherwise.
    if (template.id === 'inferno') return 'en';
    return lang === 'en' ? 'en' : 'ar';
  });
  // Zero-delay sync first row is desktop-only (crash fix): phones keep
  // lazy/async image decoding.
  useLayoutEffect(() => {
    if (smallViewport) return;
    promoteFirstRowImages();
    const raf = requestAnimationFrame(() => promoteFirstRowImages());
    return () => cancelAnimationFrame(raf);
  }, [template.id, mode, smallViewport]);
  // Brand preview: boot the engine (dynamic, off the demo first
  // paint) so a direct demo link reflects «جرّب بيانات متجرك».
  useLayoutEffect(() => {
    // FIX3: boot the brand-preview engine only when a preview is
    // actually saved on this device; otherwise the context chunk
    // (+ registry/niche banks behind it) is dead weight on a cold
    // public store/demo visit.
    let hasPreview = false;
    try {
      hasPreview = Boolean(
        localStorage.getItem('sketch_brand_preview_meta_v1'),
      );
    } catch { /* storage unavailable: no preview to reflect */ }
    if (!hasPreview) return;
    void import('../context/GlobalBrandPreviewContext')
      .then((m) => m.getBrandPreviewSnapshot())
      .catch(() => undefined);
  }, []);
  // L2 head sync for the demo/store route: title, description,
  // canonical, og:url and <html lang/dir> follow the template + store
  // language. Canonical keeps the route shape the visitor arrived on
  // (/store/<slug> fallback vs /demo/<slug>), always clean on SITE_HOST.
  // (No not-found state here: App resolves the template before mounting
  // this component; unknown slugs land in TenantLiveStore's L2 gate.)
  useEffect(() => {
    const onStoreRoute =
      window.location.pathname.startsWith('/store/') ||
      window.location.hash.startsWith('#/store/');
    const canonical = onStoreRoute ? getStoreUrl(template.id) : getDemoUrl(template.id);
    const pageTitle = `${title} — Sketch Order`;
    const description =
      storeLang === 'en'
        ? `${title} — a Sketch Order storefront template. Browse the products and try the demo store.`
        : template.description?.trim().slice(0, 160) ||
          `${title} — قالب متجر من Sketch Order. تصفّح المنتجات وجرّب المتجر التجريبي.`;
    document.title = pageTitle;
    const setMeta = (selector: string, attr: string, value: string) =>
      document.querySelector(selector)?.setAttribute(attr, value);
    setMeta('meta[name="description"]', 'content', description);
    setMeta('meta[property="og:title"]', 'content', pageTitle);
    setMeta('meta[name="twitter:title"]', 'content', pageTitle);
    setMeta('meta[property="og:description"]', 'content', description);
    setMeta('meta[name="twitter:description"]', 'content', description);
    setMeta('link[rel="canonical"]', 'href', canonical);
    setMeta('meta[property="og:url"]', 'content', canonical);
    setMeta('meta[property="og:locale"]', 'content', storeLang === 'en' ? 'en_US' : 'ar_EG');
    const prevLang = document.documentElement.lang;
    const prevDir = document.documentElement.dir;
    document.documentElement.lang = storeLang;
    document.documentElement.dir = storeLang === 'en' ? 'ltr' : 'rtl';
    return () => {
      if (prevLang) document.documentElement.lang = prevLang;
      if (prevDir) document.documentElement.dir = prevDir;
    };
  }, [template.id, template.description, title, storeLang]);

  const [sheetBounds, setSheetBounds] = useState<SheetBounds | null>(null);
  const handleBounds = useCallback((bounds: SheetBounds | null) => {
    setSheetBounds((prev) =>
      prev &&
      bounds &&
      Math.abs(prev.left - bounds.left) < 0.5 &&
      Math.abs(prev.top - bounds.top) < 0.5 &&
      Math.abs(prev.width - bounds.width) < 0.5 &&
      Math.abs(prev.height - bounds.height) < 0.5
        ? prev
        : bounds,
    );
  }, []);

  return (
    <StoreCartProvider theme={theme} sheetBounds={mode === 'mobile' ? sheetBounds : null}>
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        data-demo-mode={mode}
        data-preview-chrome={showPreviewChrome ? 'on' : 'off'}
        className="relative flex h-dvh flex-col overflow-hidden bg-white font-body text-[#0F0F0F]"
      >
        {showPreviewChrome && (
        <React.Suspense fallback={null}>
        <>
        <PreviewTopBar
          variant="dark"
          mode={mode}
          onModeChange={setMode}
          dataAttrs={{ 'data-demo-preview-bar': '' }}
          start={
            <>
              <PreviewBackLink
                variant="dark"
                hideLabelOnSmall
                label={t('preview.backToTemplates')}
                onClick={() => {
                  window.location.hash = '#/templates';
                }}
                dataAttrs={{ 'data-demo-back-templates': '' }}
              />
              <PreviewBackLink
                variant="dark"
                hideOnSmall
                label={t('preview.backToSite')}
                onClick={() => {
                  window.location.hash = '#/';
                }}
                dataAttrs={{ 'data-demo-back-site': '' }}
              />
              <span aria-hidden="true" className="hidden h-5 w-px shrink-0 bg-white/20 lg:block" />
              <p className="hidden min-w-0 truncate text-xs font-black lg:block">
                {t('preview.browsingTemplate', { name: title })}
              </p>
            </>
          }
          end={
            <>
              {/* Module 3: single compact 28px pill (EN or ع), never the dual segmented toggle in a 390px bar. */}
              <StoreLanguagePill dark value={storeLang} onChange={(next) => { playClick(); setStoreLang(next); }} />
              <TemplateLikeButton
                slug={template.id}
                isFavorite={isFavorite(template.id)}
                onToggleFavorite={toggleFavorite}
                isDarkMode
                variant="bar"
              />
              <button
                type="button"
                data-demo-edit-studio
                onClick={() => {
                  playClick();
                  onEditInStudio(template.id);
                }}
                className="fx-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/25 px-3 text-xs leading-none font-black whitespace-nowrap text-white transition-colors hover:border-white/60 active:scale-95"
              >
                <Hammer className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('demo.002')}</span>
              </button>
              <button
                type="button"
                data-demo-own-template
                onClick={() => {
                  playClick();
                  onOwnTemplate(template.id);
                }}
                className="fx-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#C2410C] px-3 text-xs leading-none font-black whitespace-nowrap text-white transition-colors hover:bg-[#9A3412] active:scale-95"
              >
                <span>{t('demo.003')}</span>
                <ArrowLeft className="h-4 w-4" />
              </button>
            </>
          }
        />

        {/* M5 Merchant OS preview strip: what the merchant portal
            unlocks per plan (preview only, clearly labelled). */}
        <div data-merchant-os-preview className="shrink-0 border-b border-black/10 bg-[#FAF8F5] px-3 py-2">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-2">
            <PlanPreviewSwitcher value={previewPlan} onChange={(plan) => { playClick(); setPreviewPlan(plan); }} />
            <span className="text-[11px] font-black opacity-70">
              {t('preview.merchantTools', {
                products: previewCaps.maxProducts === Infinity ? '∞' : previewCaps.maxProducts,
                categories: previewCaps.maxCategories === Infinity ? '∞' : previewCaps.maxCategories,
              })}
            </span>
            {previewCaps.analytics ? (
              <span data-os-unlocked className="rounded-full bg-emerald-500/15 text-emerald-700 px-2.5 py-1 text-[10px] font-black">{t('preview.analyticsUnlocked')}</span>
            ) : (
              <span data-os-locked-note className="rounded-full bg-amber-500/15 text-amber-700 px-2.5 py-1 text-[10px] font-black">{t('preview.analyticsInPro')}</span>
            )}
          </div>
          {!previewCaps.analytics && (
            <div className="mx-auto mt-2 max-w-[1280px]">
              <LockedFeature featureAr={t('preview.analyticsFeature')} storeName={title} />
            </div>
          )}
        </div>
        </>
        </React.Suspense>
        )}

        {/* Inline colour: platform html.dark p rules override
            text-amber-950 to light grey on amber (1.13:1, measured). */}
        <p data-demo-checkout-notice role="note" style={{ color: '#451A03' }} className="shrink-0 bg-amber-400 px-3 py-1.5 text-center text-[11px] font-black leading-relaxed text-amber-950">
          {lang === 'en' ? 'Demo preview — this is a trial storefront and no real order will be sent' : 'معاينة تجريبية — ده متجر تجريبي (Demo) ومش هيتبعت أي طلب حقيقي'}
        </p>
        <StoreLanguageProvider lang={storeLang}>
        <div {...storeLangAttrs(storeLang)} className="flex min-h-0 flex-1 flex-col">
        {!showPreviewChrome ? (
          /* M1 public store/demo: the storefront itself from y=0 —
             no toolbar offset, no phone/desktop frame, native
             responsive layout on desktop and mobile alike. The
             @container wrapper keeps container queries identical
             to the preview frames. Containing-block trap
             (demo/template-fallback only — the real tenant store
             renders TenantLiveStore, never this): fixed bars pin
             to the demo stage rect, which here coincides with the
             viewport, so public demo geometry is unchanged while
             preview-chrome stages stay contained. */
          <div data-preview-stage-trap="" className="preview-stage-trap relative min-h-0 flex-1 overflow-hidden">
            <div className="@container h-full overflow-y-auto" data-public-storefront="" data-surface="store">
              <TemplateLiveStorefront template={template} cardData={cardData} interactive motionEffects={BALANCED_MOTION_EFFECTS} storeLangHint={storeLang} onStoreLangChange={setStoreLang} copyOverrides={copyOverrides} />
            </div>
          </div>
        ) : mode === 'desktop' ? (
          /* M1: desktop mode is ALWAYS a desktop layout — native
             full-width on a wide screen, scaled 1280 miniature
             browser frame on a phone (DesktopPreviewFrame). The
             storefront's sticky header parks inside that scroll box. */
          <DesktopPreviewFrame
            browserLabel={title}
            nativeChrome={false}
            contentDir={storeLang === 'ar' ? 'rtl' : 'ltr'}
            dataAttrs={{ 'data-demo-desktop': '' }}
          >
            <TemplateLiveStorefront template={template} cardData={cardData} interactive motionEffects={BALANCED_MOTION_EFFECTS} storeLangHint={storeLang} onStoreLangChange={setStoreLang} copyOverrides={copyOverrides} />
          </DesktopPreviewFrame>
        ) : (
          <PhonePreviewFrame
            statusBarTheme={theme.dark ? 'dark' : 'light'}
            onScreenBounds={handleBounds}
          >
            <TemplateLiveStorefront template={template} cardData={cardData} fill interactive motionEffects={BALANCED_MOTION_EFFECTS} storeLangHint={storeLang} onStoreLangChange={setStoreLang} copyOverrides={copyOverrides} />
          </PhonePreviewFrame>
        )}

        </div>
        <DeferredDemoSheets />
        </StoreLanguageProvider>
        <DemoToast />
      </div>
    </StoreCartProvider>
  );
};
