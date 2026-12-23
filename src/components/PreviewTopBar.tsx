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

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ModeSwitcher, type PreviewMode } from './marketplaceControls';
import { Realistic3DIPhoneFrame } from './hardware/Realistic3DIPhoneFrame';
import { useDemoStore, type SheetBounds } from './storefront/DemoStoreContext';
import { useLanguage } from '../i18n';
import { playClick } from '../utils/soundEffects';

export type { PreviewMode };

/** Desktop-first initial mode: a desktop browser opens desktop, a
 *  phone opens mobile. Never inherits any Studio viewport state. */
export function initialPreviewMode(): PreviewMode {
  return typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'desktop' : 'mobile';
}

// ---------------------------------------------------------------------------
// Small-viewport preview guard (iPhone preview-crash fix, 2026-12-17).
//
// Kareem's iPhone Chrome died («يتعذّر فتح هذه الصفحة») every time he
// tapped «معاينة حية» on a desktop-mode card: the gallery defaulted to
// desktop mode even on a phone, so the modal opened the true-1280px
// canvas transform-scaled to ~0.29 inside a full-screen backdrop-blur
// over the still-painted gallery — a multi-megapixel composited layer
// stack plus full-size image decodes, which WebKit (all iOS browsers)
// kills under memory/layer pressure. Headless Chromium survives it;
// a real iPhone does not.
//
// Rule: below 768px viewport width every preview surface (modal, demo
// route, Studio live preview) is FORCED to native mobile mode — the
// 1280px miniature is never offered on a phone, and the ديسكتوب/موبايل
// switcher is hidden there. >=768px is byte-identical to before.
// ---------------------------------------------------------------------------

/** Below this viewport width previews are forced to mobile mode. */
export const SMALL_PREVIEW_MAX_WIDTH = 768;

export function isSmallPreviewViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < SMALL_PREVIEW_MAX_WIDTH;
}

/** Live small-viewport flag (rotation / resize aware). */
export function useSmallPreviewViewport(): boolean {
  const [small, setSmall] = useState<boolean>(isSmallPreviewViewport);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${SMALL_PREVIEW_MAX_WIDTH - 1}px)`);
    const onChange = () => setSmall(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return small;
}

// ---------------------------------------------------------------------------
// DeferredDemoSheets — quick-view + cart/checkout vaul sheets, mounted
// only after first opened (same crash fix). Previously both sheets (and
// vaul) were part of the preview modal's initial render even though
// they start closed; now their code loads in separate lazy chunks on
// first open and they stay mounted afterwards so close animations and
// sheet state behave exactly as before. Must render inside
// StoreCartProvider (reads the open flags from the demo store).
// ---------------------------------------------------------------------------

const LazyQuickViewDrawer = React.lazy(() =>
  import('./storefront/QuickViewDrawer').then((m) => ({ default: m.QuickViewDrawer })),
);
const LazyCartCheckoutSheet = React.lazy(() =>
  import('./storefront/CartCheckoutSheet').then((m) => ({ default: m.CartCheckoutSheet })),
);

export const DeferredDemoSheets: React.FC = () => {
  const demo = useDemoStore();
  const [seen, setSeen] = useState({ quickView: false, cart: false });
  const quickViewOpen = !!demo?.quickView;
  const cartOpen = !!demo?.cartOpen;
  useEffect(() => {
    if ((quickViewOpen && !seen.quickView) || (cartOpen && !seen.cart)) {
      setSeen((prev) => ({
        quickView: prev.quickView || quickViewOpen,
        cart: prev.cart || cartOpen,
      }));
    }
  }, [quickViewOpen, cartOpen, seen]);
  return (
    <Suspense fallback={null}>
      {seen.quickView && <LazyQuickViewDrawer />}
      {seen.cart && <LazyCartCheckoutSheet />}
    </Suspense>
  );
};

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
  // Small-viewport guard: no desktop miniature on a phone, so no
  // switcher either (the owners force mobile mode below 768px).
  const smallViewport = useSmallPreviewViewport();
  return (
    <div
      {...dataAttrs}
      className={`sticky top-0 z-50 flex h-12 shrink-0 items-center justify-between gap-3 px-4 md:px-6 ${
        dark
          ? 'border-b border-white/10 bg-[#141517] text-white'
          : 'border-b-2 border-black bg-white text-[#0F0F0F]'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">{start}</div>
      {!smallViewport && (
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
      )}
      <div className="flex shrink-0 items-center justify-end gap-2">{end}</div>
    </div>
  );
};


// ---------------------------------------------------------------------------
// previewDevice (M1, 5-module production upgrade 2026-12-13) — ONE
// device model for every preview surface (demo route, preview modal,
// Studio live preview, Studio in-page preview). isMobileView derives
// STRICTLY from the chosen preview mode, never from the real viewport:
// a phone showing desktop mode renders the true 1280px desktop canvas
// as a scaled miniature (DesktopPreviewFrame below), and a desktop
// browser showing mobile mode renders the 390px phone. The Studio's
// Fix14 in-page scaling uses previewDeviceForViewport (tablet 768).
// ---------------------------------------------------------------------------

export interface PreviewDevice {
  mode: PreviewMode | 'tablet';
  /** True canvas width the storefront lays out against. */
  virtualWidth: number;
  /** Measured stage/container width (0 until measured). */
  stageWidth: number;
  /** STRICTLY mode-derived: mobile mode only. */
  isMobileView: boolean;
  /** fitScale = min(1, stage/virtual); 1 for native mobile. */
  fitScale: number;
}

export function previewDeviceForViewport(
  mode: PreviewMode | 'tablet',
  stageWidth = 0,
): PreviewDevice {
  const virtualWidth = mode === 'desktop' ? 1280 : mode === 'tablet' ? 768 : 390;
  const fitScale =
    mode === 'mobile' || stageWidth <= 0 ? 1 : Math.min(1, stageWidth / virtualWidth);
  return { mode, virtualWidth, stageWidth, isMobileView: mode === 'mobile', fitScale };
}

export function previewDeviceFor(mode: PreviewMode, stageWidth = 0): PreviewDevice {
  return previewDeviceForViewport(mode, stageWidth);
}

/** Desktop-on-phone miniature scale: exactly (vw - 16) / 1280. */
export function desktopMiniatureScale(viewportWidth: number): number {
  return Math.min(1, Math.max(0.05, (viewportWidth - 16) / 1280));
}

/** Below this container width desktop mode becomes the miniature. */
export const DESKTOP_MINIATURE_MAX_WIDTH = 768;

// ---------------------------------------------------------------------------
// DesktopPreviewFrame — desktop mode of demo / modal / Studio live
// preview. Wide container (>=768): native full-width scroll column
// (content bands cap themselves; optional browser-chrome bar when
// browserLabel is set — the preview modal). Phone-width container:
// the storefront lays out on a true 1280px canvas inside a miniature
// browser frame, transform-scaled by (vw-16)/1280, with the
// وضع الديسكتوب (1280px) — معاينة مصغّرة pill above it. The inner
// 1280px column scrolls vertically inside the frame, so sticky
// storefront headers and container queries see a real desktop.
// ---------------------------------------------------------------------------

export const DesktopPreviewFrame: React.FC<{
  /** Browser-chrome label (template/store name); native chrome bar
   *  renders only when set. The miniature always shows its chrome. */
  browserLabel?: string;
  /** Show the chrome bar in native (wide) mode too. Default: only
   *  when browserLabel is set AND nativeChrome is not false. The
   *  miniature frame always shows its chrome. */
  nativeChrome?: boolean;
  /** Direction for the storefront content inside the miniature. */
  contentDir?: 'rtl' | 'ltr';
  /** Bottom chrome overlay (Studio PreviewChromeNew), unscaled. */
  overlay?: React.ReactNode;
  dataAttrs?: Record<string, string>;
  children: React.ReactNode;
}> = ({ browserLabel, nativeChrome, contentDir = 'rtl', overlay, dataAttrs, children }) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const measure = () =>
      setBox((prev) =>
        prev.w === body.clientWidth && prev.h === body.clientHeight
          ? prev
          : { w: body.clientWidth, h: body.clientHeight },
      );
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(body);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const device = previewDeviceFor('desktop', box.w);
  const miniature = box.w > 0 && box.w < DESKTOP_MINIATURE_MAX_WIDTH;
  const scale = desktopMiniatureScale(box.w || 393);
  // Frame box inside the padded body: pill row (~40px incl. gaps) is
  // outside the frame; the frame itself is measured for exact height.
  const [frameH, setFrameH] = useState(0);
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => setFrameH(el.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [miniature]);

  if (!miniature) {
    return (
      <div
        ref={bodyRef}
        {...dataAttrs}
        data-preview-device="desktop"
        data-is-mobile-view={String(device.isMobileView)}
        className="relative flex min-h-0 flex-1 flex-col"
      >
        {browserLabel !== undefined && nativeChrome !== false && (
          <div
            className="flex shrink-0 items-center gap-2 border-b border-black/10 bg-black/[0.03] px-3 py-2"
            dir="ltr"
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[#141517]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#F97316]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#9CA3AF]" />
            <span className="mx-auto truncate rounded-full bg-black/5 px-3 py-1 text-[11px] font-bold text-slate-500">
              {browserLabel}
            </span>
            <span className="text-[11px] font-bold text-slate-400">1280px</span>
          </div>
        )}
        {/* Containing-block trap: non-scrolling stage rect around the
            scroll box, so fixed storefront bars pin to the stage
            bottom, never the viewport (see .preview-stage-trap). */}
        <div data-preview-stage-trap="" className="preview-stage-trap relative min-h-0 flex-1 overflow-hidden">
          <div className="h-full overflow-y-auto" data-desktop-preview-scroll="">
            <div className="@container min-h-full w-full">{children}</div>
          </div>
        </div>
        {overlay && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
            <div className="@container pointer-events-auto mx-auto w-full max-w-[1200px]">
              {overlay}
            </div>
          </div>
        )}
      </div>
    );
  }

  const innerH = frameH > 0 ? Math.max(320, Math.round(frameH / scale)) : 1600;
  return (
    <div
      ref={bodyRef}
      {...dataAttrs}
      data-preview-device="desktop"
      data-desktop-miniature=""
      data-is-mobile-view={String(device.isMobileView)}
      className="flex min-h-0 flex-1 flex-col bg-[#ECE8E1] pt-2"
    >
      <div
        ref={frameRef}
        className="relative mx-2 mb-2 min-h-0 flex-1 overflow-hidden rounded-2xl border border-black/20 bg-white shadow-[0_18px_40px_-18px_rgba(20,21,23,0.45)]"
        data-desktop-miniature-frame
        data-miniature-scale={scale.toFixed(4)}
      >
        {/* dir=ltr wrapper: the 1280px canvas overflows the scaled box;
            LTR aligns it left (same trap as the phone frame). Content
            direction is restored on the canvas itself. */}
        <div dir="ltr" className="relative" style={{ width: 1280 * scale, height: frameH || undefined }}>
          <div
            className="scaled-desktop-stage"
            data-preview-stage-trap=""
            data-scaled-preview="true"
            style={{
              width: 1280,
              height: innerH,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            <div className="flex h-full flex-col" dir={contentDir}>
              <div
                className="flex shrink-0 items-center gap-2 border-b border-black/10 bg-[#F4F1EA] px-4 py-2.5"
                dir="ltr"
              >
                <span className="h-3 w-3 rounded-full bg-[#141517]" />
                <span className="h-3 w-3 rounded-full bg-[#F97316]" />
                <span className="h-3 w-3 rounded-full bg-[#9CA3AF]" />
                <span className="mx-auto truncate rounded-full bg-black/5 px-4 py-1 text-[13px] font-bold text-slate-500">
                  {browserLabel ?? 'Sketch Order'}
                </span>
                <span className="text-[13px] font-bold text-slate-400">1280px</span>
              </div>
              <div className="@container min-h-0 flex-1 overflow-y-auto" data-desktop-preview-scroll="">
                {children}
              </div>
            </div>
          </div>
        </div>
        {overlay && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
            <div className="pointer-events-auto">{overlay}</div>
          </div>
        )}
      </div>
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
      <div ref={bodyRef} data-preview-device="mobile" data-is-mobile-view="true" data-mobile-native="" className="relative flex min-h-0 flex-1 flex-col">
        {/* Containing-block trap around the scroll box (fixed bars
            pin to this stage, not the viewport). */}
        <div data-preview-stage-trap="" className="preview-stage-trap relative min-h-0 flex-1 overflow-hidden">
          <div className="h-full overflow-y-auto">{children}</div>
        </div>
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
          data-preview-stage-trap=""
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
  // Small-viewport guard: on a phone the Studio live preview is native
  // mobile only — never the scaled 1280px miniature (crash fix).
  const smallViewport = useSmallPreviewViewport();
  const effectiveMode: PreviewMode = smallViewport ? 'mobile' : mode;
  return (
    <div
      dir="rtl"
      data-studio-live-preview
      data-preview-mode={effectiveMode}
      className="fixed inset-0 z-50 flex flex-col bg-[#FAF8F5] text-[#0F0F0F]"
    >
      <PreviewTopBar
        variant="light"
        mode={effectiveMode}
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
            className="fx-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#D9722B] px-3.5 text-xs leading-none font-black whitespace-nowrap text-white transition-colors hover:bg-[#C25E1D] active:scale-95"
          >
            <span>{t('studio.168')}</span>
            <span aria-hidden="true">←</span>
          </button>
        }
      />
      {effectiveMode === 'desktop' ? (
        /* M1: wide container = native full-width desktop. The scaled
           1280 miniature only remains for 768–1023px containers; below
           768px effectiveMode is forced mobile (crash fix). */
        <DesktopPreviewFrame
          browserLabel={storeName}
          nativeChrome={false}
          overlay={chrome?.('desktop')}
          dataAttrs={{ 'data-live-preview-desktop': '' }}
        >
          <div className="min-h-full w-full bg-white">{children('desktop')}</div>
        </DesktopPreviewFrame>
      ) : (
        <PhonePreviewFrame overlay={chrome?.('mobile')}>{children('mobile')}</PhonePreviewFrame>
      )}
    </div>
  );
};
