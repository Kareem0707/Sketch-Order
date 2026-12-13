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

import { BALANCED_MOTION_EFFECTS } from '../config/motion-effects';
import React, { useCallback, useState } from 'react';
import { ArrowLeft, Hammer } from 'lucide-react';
import type { StudioTemplateMeta } from './studioData';
import {
  formatTemplateDisplayTitle,
  templateCardTheme,
  TemplateLiveStorefront,
} from './templateCardComposition';
import {
  StoreCartProvider,
  useDemoStore,
  type SheetBounds,
} from './storefront/DemoStoreContext';
import { QuickViewDrawer } from './storefront/QuickViewDrawer';
import { CartCheckoutSheet } from './storefront/CartCheckoutSheet';
import {
  PhonePreviewFrame,
  PreviewBackLink,
  PreviewTopBar,
  initialPreviewMode,
  type PreviewMode,
} from './PreviewTopBar';
import { useLanguage } from '../i18n';
import { playClick } from '../utils/soundEffects';
import { useZeroDelayFirstRow } from './storefront/zeroDelay';
import type { TemplateId } from '../types';

interface DemoStorefrontProps {
  template: StudioTemplateMeta;
  onEditInStudio: (templateId: TemplateId) => void;
  onOwnTemplate: (templateId: TemplateId) => void;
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
  onOwnTemplate,
}) => {
  const { t, lang } = useLanguage();
  const theme = templateCardTheme(template);
  const title = formatTemplateDisplayTitle(template.name, template.nameEn);
  const [mode, setMode] = useState<PreviewMode>(initialPreviewMode);
  useZeroDelayFirstRow([template.id, mode]);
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
              <button
                type="button"
                data-demo-edit-studio
                onClick={() => {
                  playClick();
                  onEditInStudio(template.id);
                }}
                className="fx-btn flex shrink-0 items-center gap-1.5 rounded-full border border-white/25 px-3 py-1.5 text-xs font-black whitespace-nowrap text-white transition-colors hover:border-white/60 active:scale-95"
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
                className="fx-btn flex shrink-0 items-center gap-1.5 rounded-full bg-[#F97316] px-3 py-1.5 text-xs font-black whitespace-nowrap text-white transition-colors hover:bg-[#EA580C] active:scale-95"
              >
                <span>{t('demo.003')}</span>
                <ArrowLeft className="h-4 w-4" />
              </button>
            </>
          }
        />

        {mode === 'desktop' ? (
          /* The interactive storefront scrolls in this container; its
             own sticky header sticks at the top of THIS box, right
             under the preview bar. Content bands cap at 1280 inside
             the mini renderer; the page background stays full-bleed. */
          <div className="min-h-0 flex-1 overflow-y-auto" data-demo-desktop>
            <TemplateLiveStorefront template={template} interactive motionEffects={BALANCED_MOTION_EFFECTS} />
          </div>
        ) : (
          <PhonePreviewFrame
            statusBarTheme={theme.dark ? 'dark' : 'light'}
            onScreenBounds={handleBounds}
          >
            <TemplateLiveStorefront template={template} fill interactive motionEffects={BALANCED_MOTION_EFFECTS} />
          </PhonePreviewFrame>
        )}

        <QuickViewDrawer />
        <CartCheckoutSheet />
        <DemoToast />
      </div>
    </StoreCartProvider>
  );
};
