// Live Preview Modal (Worker E, 2026-12-10) — Zone 4 of the marketplace
// gallery.
//
// Near-fullscreen (94vw × 92dvh, rounded-24px) with a top bar (template
// name, viewport switcher pre-locked to the gallery's global mode,
// 'استخدام القالب الآن', live-store link, close). Mounted ONLY when
// opened — the grid never mounts live previews per card. The live render
// is the template's real axes-driven mini storefront
// (TemplateLiveStorefront, same render as the card stages); the true 1:1
// live store stays one click away via onOpenLiveStore, because the
// full StorefrontPreview is module-private to FullPageStoreStudio and
// that file is off-limits to this worker. In mobile mode the 390px live
// render sits in the shared RealisticIPhone13Frame (bezel + 44px status
// bar + scrollable screen + home indicator).
//
// SHELL STRETCH (Worker C2, 2026-12-11): the desktop body used to strand
// the storefront at its ~339px content height inside an 801px modal body
// (52% white void below). The wrapper chain is now min-h-full flex-col
// all the way down — scroll viewport flex-1 min-h-0, inner wrapper
// min-h-full, storefront wrapper flex-1 — so the mini storefront
// (itself flex min-h-full with a flex-1 products section) fills 100%
// of the modal height; its own page background covers the area instead
// of the modal's white. No max-w cap strands the content anymore.

import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, X } from 'lucide-react';
import type { StudioTemplateMeta } from './studioData';
import { templateDisplayName } from './studioData';
import { TemplateLiveStorefront, templateCardTheme, formatTemplateDisplayTitle } from './templateCardComposition';
import { RealisticIPhone13Frame } from './RealisticIPhone13Frame';
import { ModeSwitcher, type PreviewMode } from './marketplaceControls';
import { useLanguage } from '../i18n';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { playClick } from '../utils/soundEffects';

interface TemplateLivePreviewModalProps {
  template: StudioTemplateMeta;
  initialMode: PreviewMode;
  isDarkMode: boolean;
  onClose: () => void;
  onUseTemplate: (templateId: string) => void;
  onOpenLiveStore: (templateId: string) => void;
}

export const TemplateLivePreviewModal: React.FC<TemplateLivePreviewModalProps> = ({
  template,
  initialMode,
  isDarkMode,
  onClose,
  onUseTemplate,
  onOpenLiveStore,
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<PreviewMode>(initialMode);
  const closeRef = useRef<HTMLButtonElement>(null);
  const theme = templateCardTheme(template);

  // Esc closes; focus the close button. Page-scroll locking goes
  // through the shared reference-counted hook (Worker 3, 2026-12-11):
  // the modal previously set document.body.style.overflow directly,
  // which does NOT compose with the counted lock every other modal
  // uses — if the two overlapped and the preview closed first, the
  // counted unlock restored the 'hidden' the preview had left behind
  // and the page stayed unscrollable with no modal open. The hook also
  // locks <html>, which the direct lock never did, so on iOS Safari
  // the page behind the preview can no longer scroll.
  // The modal is mounted ONLY while open, so the lock is always active.
  useBodyScrollLock(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    closeRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={formatTemplateDisplayTitle(template.name, template.nameEn)}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex h-[92dvh] w-[94vw] flex-col overflow-hidden rounded-3xl border shadow-2xl ${
          isDarkMode ? 'border-[#2A2A2A] bg-[#1C1C1C] text-white' : 'border-[var(--mk-hairline)] bg-white text-[#141517]'
        }`}
      >
        {/* Top bar: name, viewport switcher, use-now, live-store link, close. */}
        <div
          className={`flex shrink-0 items-center gap-2 border-b px-3 py-2.5 sm:gap-3 sm:px-4 ${
            isDarkMode ? 'border-[#2A2A2A]' : 'border-[var(--mk-hairline)]'
          }`}
        >
          <p className="min-w-0 flex-1 truncate text-sm font-black sm:text-base" dir="auto">
            {formatTemplateDisplayTitle(template.name, template.nameEn)}
          </p>
          <ModeSwitcher
            mode={mode}
            onChange={setMode}
            desktopLabel={t('gallery.modeDesktop')}
            mobileLabel={t('gallery.modeMobile')}
            isDarkMode={isDarkMode}
          />
          <button
            type="button"
            onClick={() => {
              playClick();
              onUseTemplate(template.id);
            }}
            className="fx-btn hidden shrink-0 items-center gap-1.5 rounded-full bg-[#F97316] px-3.5 py-2 text-xs font-black text-white hover:bg-[#EA580C] active:scale-95 sm:flex"
          >
            <span>{t('gallery.modalUseNow')}</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenLiveStore(template.id);
            }}
            title={t('showcase.019')}
            aria-label={t('showcase.019')}
            className={`fx-btn shrink-0 rounded-full border p-2 transition-colors ${
              isDarkMode
                ? 'border-[#2A2A2A] text-slate-300 hover:border-[#F97316] hover:text-[#F97316]'
                : 'border-[var(--mk-hairline)] text-slate-600 hover:border-[#F97316] hover:text-[#F97316]'
            }`}
          >
            <ExternalLink className="h-4 w-4" />
          </button>
          <button
            ref={closeRef}
            type="button"
            onClick={() => {
              playClick();
              onClose();
            }}
            title={t('gallery.modalClose')}
            aria-label={t('gallery.modalClose')}
            className={`fx-btn shrink-0 rounded-full border p-2 transition-colors ${
              isDarkMode
                ? 'border-[#2A2A2A] text-slate-300 hover:border-[#F97316] hover:text-[#F97316]'
                : 'border-[var(--mk-hairline)] text-slate-600 hover:border-[#F97316] hover:text-[#F97316]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body: the live render, desktop-width or in the iPhone frame.
            Desktop: the scroll viewport is flex-1 min-h-0 and the inner
            wrapper is min-h-full flex-col, so the storefront wrapper
            (flex-1) stretches the mini storefront to 100% of the modal
            height — no void below it. The browser chrome is shrink-0. */}
        {mode === 'desktop' ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <div className="mx-auto flex min-h-full w-full flex-col">
              {/* Browser chrome above the live storefront. */}
              <div
                className="flex shrink-0 items-center gap-2 border-b px-3 py-2"
                style={{ backgroundColor: theme.cardBg }}
                dir="ltr"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span className="mx-auto truncate rounded-full bg-black/5 px-3 py-1 text-[11px] font-bold text-slate-500">
                  {templateDisplayName(template.nameEn)}
                </span>
                <span className="font-mono text-[11px] font-bold text-slate-400">1440px</span>
              </div>
              <div className="flex min-h-0 flex-1 flex-col">
                <TemplateLiveStorefront template={template} />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto py-4">
            <div className="flex w-full min-w-0 shrink-0 flex-col items-center gap-3">
              {/* The frame owns the bezel + 44px status bar + scrollable
                  screen area + home indicator; the mini storefront is
                  its children and scrolls inside the screen region.
                  isDarkTop mirrors the old MkIPhone statusDark: the
                  template's dark theme gets white status icons. */}
              <RealisticIPhone13Frame className="h-[844px] w-[390px] max-w-full shrink-0" isDarkTop={theme.dark}>
                <TemplateLiveStorefront template={template} />
              </RealisticIPhone13Frame>
              {/* Thumb action on small screens (the top-bar use-now button
                  hides below sm). */}
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onUseTemplate(template.id);
                }}
                className="fx-btn flex items-center gap-1.5 rounded-full bg-[#F97316] px-5 py-2.5 text-xs font-black text-white hover:bg-[#EA580C] active:scale-95 sm:hidden"
              >
                <span>{t('gallery.modalUseNow')}</span>
                <ArrowLeft className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
