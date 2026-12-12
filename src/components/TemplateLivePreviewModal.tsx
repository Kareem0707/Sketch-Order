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
// render sits in the shared Realistic3DIPhoneFrame (variant
// "modal-hero": machined chassis + bezel + 44px status bar + scrollable
// screen + home indicator, pointer tilt + glass glare), and the top bar
// gains a finish switcher + 3D tilt toggle (Worker C, 2026-12-12).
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
import {
  Realistic3DIPhoneFrame,
  IPHONE_FINISHES,
  type IPhoneFinish,
} from './hardware/Realistic3DIPhoneFrame';
import { StoreCartProvider, useDemoStore } from './storefront/DemoStoreContext';
import { QuickViewDrawer } from './storefront/QuickViewDrawer';
import { CartCheckoutSheet } from './storefront/CartCheckoutSheet';
import { ModeSwitcher, type PreviewMode } from './marketplaceControls';
import { useLanguage } from '../i18n';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { playClick } from '../utils/soundEffects';

/** Finish switcher presentation: i18n label + chassis-swatch dot per
 *  finish (the switcher set is IPHONE_FINISHES' first three). */
const PHONE_FINISH_LABEL_KEYS: Record<IPhoneFinish, string> = {
  'graphite-titanium': 'gallery.phoneFinishGraphite',
  'natural-titanium': 'gallery.phoneFinishNatural',
  'silver-steel': 'gallery.phoneFinishSilver',
  'deep-midnight': 'gallery.phoneFinishMidnight',
};
const PHONE_FINISH_DOTS: Record<IPhoneFinish, string> = {
  'graphite-titanium': 'linear-gradient(135deg, #6a6f7a, #17191e)',
  'natural-titanium': 'linear-gradient(135deg, #e2ddd5, #868076)',
  'silver-steel': 'linear-gradient(135deg, #ffffff, #9297a0)',
  'deep-midnight': 'linear-gradient(135deg, #4a5a78, #0b101e)',
};

interface TemplateLivePreviewModalProps {
  template: StudioTemplateMeta;
  initialMode: PreviewMode;
  isDarkMode: boolean;
  onClose: () => void;
  onUseTemplate: (templateId: string) => void;
  onOpenLiveStore: (templateId: string) => void;
}

/** Demo toast (Module 4): the checkout-simulation result, shown inside
 *  the modal overlay. Rendered only while the provider holds a toast. */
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

export const TemplateLivePreviewModal: React.FC<TemplateLivePreviewModalProps> = ({
  template,
  initialMode,
  isDarkMode,
  onClose,
  onUseTemplate,
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<PreviewMode>(initialMode);
  // 3D phone hardware controls (mobile mode): chassis finish + pointer
  // tilt, driven from the top bar. Modal-local, never persisted.
  const [phoneFinish, setPhoneFinish] = useState<IPhoneFinish>('graphite-titanium');
  const [phoneTilt, setPhoneTilt] = useState(true);
  const closeRef = useRef<HTMLButtonElement>(null);
  const theme = templateCardTheme(template);

  // MOBILE PHONE FIT (Worker A, 2026-12-11 — live failure: the 390×844
  // phone is taller than the 92dvh modal body, so its bottom + home
  // indicator were cut off by the modal edge). The phone is rendered at
  // its true 390×844 size inside a sized wrapper and transform-scaled
  // to fit the measured modal-body box (width AND height, thumb button
  // included on small screens where it shows). The scale is measured,
  // never guessed: ResizeObserver + window resize re-measure, so a
  // 1440×900 viewport (~0.88) and a 390×844 phone viewport (~0.76)
  // both show the whole phone. The frame's own screen still scrolls
  // internally for storefronts taller than the screen.
  const bodyRef = useRef<HTMLDivElement>(null);
  const thumbButtonRef = useRef<HTMLButtonElement>(null);
  const [phoneScale, setPhoneScale] = useState(1);
  useEffect(() => {
    if (mode !== 'mobile') return;
    const body = bodyRef.current;
    if (!body) return;
    const measure = () => {
      const btnH = thumbButtonRef.current?.offsetHeight ?? 0; // 0 when sm:hidden
      const availH = body.clientHeight - 32 - (btnH > 0 ? btnH + 12 : 0);
      const availW = body.clientWidth - 8;
      const s = Math.min(1, availW / 400, availH / 844);
      setPhoneScale(Number.isFinite(s) && s > 0 ? s : 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(body);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [mode]);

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

  // MODULE 5B: the ↗ button goes STRICTLY to the demo route
  // (#/demo/<template id>) — never #/store/…, which 404s for template
  // ids. The onOpenLiveStore prop stays in the interface (call sites
  // pass it) but is no longer read here.
  return (
    <StoreCartProvider theme={theme}>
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
        {/* Top bar: name, viewport switcher, phone hardware controls
            (mobile mode), use-now, live-store link, close. flex-wrap:
            below sm the finish/tilt controls take their own centred
            second row instead of crowding the 390px bar. */}
        <div
          className={`flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2.5 sm:gap-3 sm:px-4 ${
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
          {mode === 'mobile' && (
            <div
              data-phone-controls
              className="flex shrink-0 items-center gap-1.5 max-sm:order-5 max-sm:w-full max-sm:justify-center"
            >
              {/* Finish switcher: swatch dots always, text labels from
                  lg up (desktop modal width), tooltip/aria below that. */}
              <div
                role="group"
                aria-label={t('gallery.phoneFinish')}
                className={`flex h-11 shrink-0 items-center gap-0.5 rounded-full border p-1 ${
                  isDarkMode ? 'border-[#2A2A2A] bg-[#1C1C1C]' : 'border-[var(--mk-hairline)] bg-white'
                }`}
              >
                {IPHONE_FINISHES.slice(0, 3).map((finish) => {
                  const isActive = finish.id === phoneFinish;
                  return (
                    <button
                      key={finish.id}
                      type="button"
                      data-phone-finish={finish.id}
                      aria-pressed={isActive}
                      aria-label={t(PHONE_FINISH_LABEL_KEYS[finish.id])}
                      title={t(PHONE_FINISH_LABEL_KEYS[finish.id])}
                      onClick={() => {
                        playClick();
                        setPhoneFinish(finish.id);
                      }}
                      className={`fx-btn flex h-9 items-center gap-1.5 rounded-full px-2 text-[11px] font-black whitespace-nowrap transition-colors lg:px-2.5 ${
                        isActive
                          ? isDarkMode
                            ? 'bg-white text-[#141517] shadow-[0_4px_12px_-4px_rgba(0,0,0,0.6)]'
                            : 'bg-[#141517] text-white shadow-[0_4px_12px_-4px_rgba(20,21,23,0.5)]'
                          : isDarkMode
                            ? 'text-slate-300 hover:text-white'
                            : 'text-slate-600 hover:text-[#141517]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/20"
                        style={{ background: PHONE_FINISH_DOTS[finish.id] }}
                      />
                      <span className="hidden lg:inline">{t(PHONE_FINISH_LABEL_KEYS[finish.id])}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                data-phone-tilt
                aria-pressed={phoneTilt}
                aria-label={t('gallery.phoneTilt3d')}
                title={t('gallery.phoneTilt3d')}
                onClick={() => {
                  playClick();
                  setPhoneTilt((v) => !v);
                }}
                className={`fx-btn h-11 shrink-0 rounded-full border px-3 text-xs font-black transition-colors ${
                  phoneTilt
                    ? isDarkMode
                      ? 'border-white bg-white text-[#141517]'
                      : 'border-[#141517] bg-[#141517] text-white'
                    : isDarkMode
                      ? 'border-[#2A2A2A] text-slate-300 hover:border-[#F97316] hover:text-[#F97316]'
                      : 'border-[var(--mk-hairline)] text-slate-600 hover:border-[#F97316] hover:text-[#F97316]'
                }`}
              >
                3D
              </button>
            </div>
          )}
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
              // MODULE 5B: ↗ opens the dedicated demo route, not #/store/…
              window.location.hash = `#/demo/${template.id}`;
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
                <TemplateLiveStorefront template={template} interactive />
              </div>
            </div>
          </div>
        ) : (
          <div ref={bodyRef} className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto py-4">
            <div className="flex w-full min-w-0 shrink-0 flex-col items-center gap-3">
              {/* Scale-to-fit wrapper (Worker A, 2026-12-11): the outer
                  div is exactly the scaled phone box, the inner div is
                  the true 390×844 phone scaled down from its top-left
                  corner — the whole phone (rim + home indicator) fits
                  the modal body at any viewport, no modal scrolling. */}
              <div
                className="shrink-0"
                // dir="ltr": the inner 390px div overflows this scaled
                // wrapper; in the app's RTL context that overflow aligns
                // RIGHT, shifting the phone ~100px left and clipping the
                // 9:41/status bar (measured 2026-12-11: frame x=-50 at a
                // 390 viewport). LTR aligns it left so the scaled phone
                // starts exactly at the wrapper's left edge. The inner
                // div itself carries no dir, so the storefront inside
                // still inherits the page direction as before.
                dir="ltr"
                style={{ width: 390 * phoneScale, height: 844 * phoneScale }}
              >
                <div
                  style={{
                    width: 390,
                    height: 844,
                    transform: `scale(${phoneScale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  {/* 3D frame (Worker C, 2026-12-12): same 390×844 box
                      and 16px screen inset as the old frame, so the
                      scale-to-fit wrapper and fill storefront are
                      untouched. Its ambient floor glow paints 16px
                      below the box — inside this body's py-4 bottom
                      padding once scaled (16×scale ≤ 16), so nothing
                      clips. statusBarTheme mirrors the old isDarkTop. */}
                  <Realistic3DIPhoneFrame
                    variant="modal-hero"
                    finish={phoneFinish}
                    enable3DTilt={phoneTilt}
                    statusBarTheme={theme.dark ? 'dark' : 'light'}
                    className="h-[844px] w-[390px] max-w-full shrink-0"
                  >
                    <TemplateLiveStorefront template={template} fill interactive />
                  </Realistic3DIPhoneFrame>
                </div>
              </div>
              {/* Thumb action on small screens (the top-bar use-now button
                  hides below sm). */}
              <button
                ref={thumbButtonRef}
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
      <QuickViewDrawer />
      <CartCheckoutSheet />
      <DemoToast />
    </div>
    </StoreCartProvider>
  );
};
