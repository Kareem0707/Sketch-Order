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
// Full-viewport shell: the sleek preview bar is a fixed-height strip at
// the top and the storefront scrolls in the flex-1 container below it,
// so the storefront's own sticky header parks exactly under the bar
// instead of sliding underneath it.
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
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { ArrowLeft, Hammer } from 'lucide-react';
import type { StudioTemplateMeta } from './studioData';
import {
  formatTemplateDisplayTitle,
  templateCardTheme,
  TemplateLiveStorefront,
} from './templateCardComposition';
import './catalogCardData'; // Phase 1.6: register catalog card-data provider
import {
  StoreCartProvider,
  useDemoStore,
  type SheetBounds,
} from './storefront/DemoStoreContext';
import {
  DeferredDemoSheets,
  DesktopPreviewFrame,
  PhonePreviewFrame,
  PreviewBackLink,
  PreviewTopBar,
  initialPreviewMode,
  useSmallPreviewViewport,
  type PreviewMode,
} from './PreviewTopBar';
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
import { PlanPreviewSwitcher, LockedFeature } from './merchant/MerchantPlanUi';
import { storeLangAttrs, StoreLanguagePill, StoreLanguageProvider, type StoreLanguage } from './storefront/storeLanguage';

interface DemoStorefrontProps {
  template: StudioTemplateMeta;
  onEditInStudio: (templateId: TemplateId) => void;
  onOwnTemplate: (templateId: TemplateId) => void;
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
  template,
  onEditInStudio,
  onOwnTemplate, copyOverrides }) => {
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
  const theme = templateCardTheme(template);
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
      const q = new URLSearchParams(window.location.search).get('lang');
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
    void import('../context/GlobalBrandPreviewContext')
      .then((m) => m.getBrandPreviewSnapshot())
      .catch(() => undefined);
  }, []);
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
        className="relative flex h-dvh flex-col overflow-hidden bg-white font-body text-[#0F0F0F]"
      >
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
                className="fx-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#F97316] px-3 text-xs leading-none font-black whitespace-nowrap text-white transition-colors hover:bg-[#EA580C] active:scale-95"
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
              أدوات التاجر في الباقة دي: منتجات {previewCaps.maxProducts === Infinity ? '∞' : previewCaps.maxProducts} — تصنيفات {previewCaps.maxCategories === Infinity ? '∞' : previewCaps.maxCategories}
            </span>
            {previewCaps.analytics ? (
              <span data-os-unlocked className="rounded-full bg-emerald-500/15 text-emerald-700 px-2.5 py-1 text-[10px] font-black">تحليلات + COGS + أكواد خصم + مخزون مقاسات مفعّلة ✓</span>
            ) : (
              <span data-os-locked-note className="rounded-full bg-amber-500/15 text-amber-700 px-2.5 py-1 text-[10px] font-black">التحليلات وCOGS وأكواد الخصم في Pro</span>
            )}
          </div>
          {!previewCaps.analytics && (
            <div className="mx-auto mt-2 max-w-[1280px]">
              <LockedFeature featureAr="لوحة تحليلات التاجر" storeName={title}>
                <div className="flex gap-3 p-4 text-xs font-black"><span>الإيرادات 8,450</span><span>صافي الربح 3,210</span><span>ساعات الذروة 8م</span></div>
              </LockedFeature>
            </div>
          )}
        </div>

        <StoreLanguageProvider lang={storeLang}>
        <div {...storeLangAttrs(storeLang)} className="flex min-h-0 flex-1 flex-col">
        {mode === 'desktop' ? (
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
            <TemplateLiveStorefront template={template} interactive motionEffects={BALANCED_MOTION_EFFECTS} storeLangHint={storeLang} onStoreLangChange={setStoreLang} copyOverrides={copyOverrides} />
          </DesktopPreviewFrame>
        ) : (
          <PhonePreviewFrame
            statusBarTheme={theme.dark ? 'dark' : 'light'}
            onScreenBounds={handleBounds}
          >
            <TemplateLiveStorefront template={template} fill interactive motionEffects={BALANCED_MOTION_EFFECTS} storeLangHint={storeLang} onStoreLangChange={setStoreLang} copyOverrides={copyOverrides} />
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
