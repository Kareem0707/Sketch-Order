// ---------------------------------------------------------------------------
// PreviewTopBar + StudioLivePreviewShell (10-module upgrade, Modules 1+3,
// Worker C, 2026-12-12).
//
// One preview chrome for the two full-screen previews:
//   - Demo route (#/demo/:slug, DemoStorefront): dark charcoal bar —
//     back-to-templates + back-to-site + browsing title (RTL start),
//     ديسكتوب/موبايل toggle (centre), تعديل في الاستوديو + امتلك هذا
//     القالب (end).
//   - Studio معاينة المتجر لايف (StudioLivePreviewShell below): light
//     bar — الرجوع للاستوديو + العودة للمنصة (start), toggle (centre),
//     امتلك هذا المتجر (end). The shell owns the mode state and the
//     desktop/mobile geometry so FullPageStoreStudio only wires its
//     module-private StorefrontPreview / PreviewChromeNew in through
//     render props (that file is edited by later waves; keep its diff
//     tiny).
//
// Desktop geometry (Module 1/3): the storefront column is
// max-w-[1280px] mx-auto w-full with NO border and NO 390px wrapper —
// from a desktop browser (>=1024) the Studio live preview ALWAYS opens
// in this clean desktop mode, never inheriting the Studio's phone
// frame. Hero height cap h-[440px] / lg:h-[480px] is enforced here for
// the Studio preview via a descendant max-h on .store-hero (the inline
// Studio heroes are module-private; SmartHeroBanner Mode A aspect/max-h
// would otherwise reach 540px at 1280 — the cap wins).
//
// Mobile geometry: the shared graphite Realistic3DIPhoneFrame
// (390x844, 32px status row), transform-scaled to fit the measured
// body box exactly like the preview modal, so the whole phone (rim +
// home indicator) is visible at any viewport. On a real phone-width
// container (<480px) the frame is dropped and the storefront renders
// full-width — a phone inside a phone helps nobody.
// ---------------------------------------------------------------------------

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ModeSwitcher, type PreviewMode } from './marketplaceControls';
import { Realistic3DIPhoneFrame } from './hardware/Realistic3DIPhoneFrame';
import type { SheetBounds } from './storefront/DemoStoreContext';
import { useLanguage } from '../i18n';
import { playClick } from '../utils/soundEffects';

export type { PreviewMode };

/** Desktop-first initial mode: a desktop browser opens desktop, a
 *  phone opens mobile. Never inherits any Studio viewport state. */
export function initialPreviewMode(): PreviewMode {
  return typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'desktop' : 'mobile';
}

interface PreviewTopBarProps {
  /** 'dark' = demo route charcoal chrome; 'light' = Studio live preview. */
  variant: 'dark' | 'light';
  mode: PreviewMode;
  onModeChange: (mode: PreviewMode) => void;
  /** RTL-start zone: back links (+ divider + title on the demo route). */
  start: React.ReactNode;
  /** End zone: edit / own actions. */
  end: React.ReactNode;
  dataAttrs?: Record<string, string>;
}

export const PreviewTopBar: React.FC<PreviewTopBarProps> = ({
  variant,
  mode,
  onModeChange,
  start,
  end,
  dataAttrs,
}) => {
  const { t } = useLanguage();
  const dark = variant === 'dark';
  return (
    <div
      {...dataAttrs}
      className={`sticky top-0 z-50 flex h-[54px] shrink-0 items-center justify-between gap-3 px-4 md:px-6 ${
        dark
          ? 'border-b border-white/10 bg-[#141517] text-white'
          : 'border-b-2 border-black bg-white text-[#0F0F0F]'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">{start}</div>
      <ModeSwitcher
        mode={mode}
        onChange={(m) => {
          playClick();
          onModeChange(m);
        }}
        desktopLabel={t('gallery.modeDesktop')}
        mobileLabel={t('gallery.modeMobile')}
        isDarkMode={dark}
      />
      <div className="flex shrink-0 items-center justify-end gap-2">{end}</div>
    </div>
  );
};

/** Back-link button for the bar's start zone (→ in RTL = ArrowRight). */
export const PreviewBackLink: React.FC<{
  label: string;
  onClick: () => void;
  variant: 'dark' | 'light';
  /** Hide below md (secondary link on a phone-width bar). */
  hideOnSmall?: boolean;
  /** Icon-only below sm so the bar fits 390px with toggle + actions. */
  hideLabelOnSmall?: boolean;
  dataAttrs?: Record<string, string>;
}> = ({ label, onClick, variant, hideOnSmall, hideLabelOnSmall, dataAttrs }) => (
  <button
    type="button"
    {...dataAttrs}
    onClick={() => {
      playClick();
      onClick();
    }}
    aria-label={label}
    className={`fx-btn shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-black whitespace-nowrap transition-colors active:scale-95 ${
      hideOnSmall ? 'hidden md:flex' : 'flex'
    } ${
      variant === 'dark'
        ? 'text-white/85 hover:bg-white/10 hover:text-white'
        : 'text-[#0F0F0F]/80 hover:bg-black/5 hover:text-[#D9722B]'
    }`}
  >
    <ArrowRight className="h-4 w-4 shrink-0" />
    <span className={hideLabelOnSmall ? 'hidden sm:inline' : undefined}>{label}</span>
  </button>
);

// ---------------------------------------------------------------------------
// PhonePreviewFrame — mobile mode of the demo route / Studio live
// preview: graphite 390x844 frame, measured scale-to-fit (same math as
// TemplateLivePreviewModal), optional bottom-chrome overlay hugging the
// 16px screen inset, and screen-bounds reporting so demo sheets
// (quick-view / cart) stay inside the frame edges.
// ---------------------------------------------------------------------------

export const PhonePreviewFrame: React.FC<{
  statusBarTheme?: 'light' | 'dark';
  /** Bottom chrome overlay (Studio PreviewChromeNew), positioned over
   *  the screen's bottom edge inside the scaled frame. */
  overlay?: React.ReactNode;
  /** Measured inner-screen box (viewport coords) for sheet containment;
   *  null when the frame is dropped (real phone width). */
  onScreenBounds?: (bounds: SheetBounds | null) => void;
  children: React.ReactNode;
}> = ({ statusBarTheme = 'light', overlay, onScreenBounds, children }) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  const phoneWrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [framed, setFramed] = useState(true);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const measure = () => {
      const availW = body.clientWidth;
      const availH = body.clientHeight - 32; // py-4 top+bottom
      // Real phone width: no frame, storefront full-bleed.
      setFramed(availW >= 480);
      const s = Math.min(1, (availW - 8) / 390, availH / 844);
      setScale(Number.isFinite(s) && s > 0 ? s : 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(body);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => {
    if (!onScreenBounds) return;
    if (!framed) {
      onScreenBounds(null);
      return;
    }
    const measure = () => {
      const el = phoneWrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0) return;
      const s = rect.width / 390;
      const inset = 16 * s; // chassis+bezel+gutter screen inset
      onScreenBounds({
        left: rect.left + inset,
        top: rect.top + inset,
        width: rect.width - inset * 2,
        height: rect.height - inset * 2,
        bottom: window.innerHeight - (rect.bottom - inset),
      });
    };
    measure();
    const raf = requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    if (bodyRef.current) ro.observe(bodyRef.current);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [framed, scale, onScreenBounds]);

  if (!framed) {
    return (
      <div ref={bodyRef} className="relative flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {overlay && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
            <div className="pointer-events-auto">{overlay}</div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={bodyRef}
      className="flex min-h-0 flex-1 items-start justify-center overflow-hidden py-4"
      data-phone-preview
    >
      <div
        ref={phoneWrapRef}
        className="relative shrink-0"
        data-phone-frame
        // dir="ltr": the inner 390px div overflows this scaled wrapper;
        // in RTL that overflow aligns RIGHT and shifts the phone (same
        // measured trap as the preview modal). LTR aligns it left; the
        // storefront inside still inherits the page direction.
        dir="ltr"
        style={{ width: 390 * scale, height: 844 * scale }}
      >
        <div
          className="relative"
          style={{
            width: 390,
            height: 844,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <Realistic3DIPhoneFrame
            variant="modal-hero"
            finish="graphite-titanium"
            enable3DTilt={false}
            statusBarTheme={statusBarTheme}
            className="h-[844px] w-[390px] max-w-full shrink-0"
          >
            {children}
          </Realistic3DIPhoneFrame>
          {overlay && (
            <div className="absolute bottom-0 left-[16px] z-10" style={{ width: 390 - 32 }}>
              {overlay}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// StudioLivePreviewShell — Module 3: Studio معاينة المتجر لايف.
//
// Full-screen overlay over the Studio (state, not a route — the Studio
// stays mounted underneath, so الرجوع للاستوديو preserves every unsaved
// edit by construction). Opens in clean Desktop mode from a desktop
// browser: max-w-[1280px] mx-auto w-full column, no border, no 390px
// wrapper, mobile bottom bars hidden (chrome renders in 'container'
// mode against the @container column — see the Studio wiring). The
// موبايل toggle shows the 390 phone view with its bottom chrome.
// ---------------------------------------------------------------------------

interface StudioLivePreviewShellProps {
  /** Store name for the browsing title (studio.196). */
  storeName: string;
  onBackToStudio: () => void;
  onOwnStore: () => void;
  /** Storefront render for the current mode (widePreview = desktop). */
  children: (mode: PreviewMode) => React.ReactNode;
  /** Bottom chrome for the current mode (PreviewChromeNew). */
  chrome?: (mode: PreviewMode) => React.ReactNode;
}

export const StudioLivePreviewShell: React.FC<StudioLivePreviewShellProps> = ({
  storeName,
  onBackToStudio,
  onOwnStore,
  children,
  chrome,
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<PreviewMode>(initialPreviewMode);
  return (
    <div
      dir="rtl"
      data-studio-live-preview
      data-preview-mode={mode}
      className="fixed inset-0 z-50 flex flex-col bg-[#FAF8F5] text-[#0F0F0F]"
    >
      <PreviewTopBar
        variant="light"
        mode={mode}
        onModeChange={setMode}
        dataAttrs={{ 'data-live-preview-bar': '' }}
        start={
          <>
            <PreviewBackLink
              variant="light"
              label={t('studio.167')}
              onClick={onBackToStudio}
              dataAttrs={{ 'data-live-preview-back': '' }}
            />
            <PreviewBackLink
              variant="light"
              hideOnSmall
              label={t('portal.029')}
              onClick={() => {
                window.location.hash = '#/';
              }}
              dataAttrs={{ 'data-live-preview-platform': '' }}
            />
            <span aria-hidden="true" className="hidden h-5 w-px shrink-0 bg-black/15 lg:block" />
            <p className="hidden min-w-0 truncate text-xs font-black lg:block">
              {t('studio.196', { store: storeName })}
            </p>
          </>
        }
        end={
          <button
            type="button"
            data-live-preview-own
            onClick={() => {
              playClick();
              onOwnStore();
            }}
            className="fx-btn flex shrink-0 items-center gap-1.5 rounded-full bg-[#D9722B] px-3.5 py-2 text-xs font-black whitespace-nowrap text-white transition-colors hover:bg-[#C25E1D] active:scale-95"
          >
            <span>{t('studio.168')}</span>
            <span aria-hidden="true">←</span>
          </button>
        }
      />
      {mode === 'desktop' ? (
        <div className="relative flex min-h-0 flex-1 flex-col" data-live-preview-desktop>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {/* Module 1 band: content constrained to 1280, centred, no
                border. @container so the bottom chrome's container mode
                hides the mobile bar at this width; hero cap via
                descendant max-h (440 / lg:480) — see file header. */}
            <div className="@container mx-auto min-h-full w-full max-w-[1280px] bg-white [&_.store-hero]:max-h-[440px] lg:[&_.store-hero]:max-h-[480px]">
              {children('desktop')}
            </div>
          </div>
          {chrome && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
              <div className="@container pointer-events-auto mx-auto w-full max-w-[1280px]">
                {chrome('desktop')}
              </div>
            </div>
          )}
        </div>
      ) : (
        <PhonePreviewFrame overlay={chrome?.('mobile')}>{children('mobile')}</PhonePreviewFrame>
      )}
    </div>
  );
};
