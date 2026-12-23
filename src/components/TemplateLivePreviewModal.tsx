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
// screen + home indicator, glass glare). Fix 7 (2026-12-12): the
// finish/3D top-bar toggles were removed — graphite, tilt off.
//
// SHELL STRETCH (Worker C2, 2026-12-11): the desktop body used to strand
// the storefront at its ~339px content height inside an 801px modal body
// (52% white void below). The wrapper chain is now min-h-full flex-col
// all the way down — scroll viewport flex-1 min-h-0, inner wrapper
// min-h-full, storefront wrapper flex-1 — so the mini storefront
// (itself flex min-h-full with a flex-1 products section) fills 100%
// of the modal height; its own page background covers the area instead
// of the modal's white. No max-w cap strands the content anymore.

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ExternalLink, X } from 'lucide-react';
import type { StudioTemplateMeta } from './studioData';
import { templateDisplayName } from './studioDataLite';
import { TemplateLiveStorefront, templateCardTheme, formatTemplateDisplayTitle } from './templateCardComposition';
import {
  getBrandPreviewSnapshotLite,
  subscribeBrandPreviewLite,
} from '../lib/brandPreviewRegistry';
import './catalogCardData'; // Phase 1.6: register catalog card-data provider
import { Realistic3DIPhoneFrame } from './hardware/Realistic3DIPhoneFrame';
import { StoreCartProvider, useDemoStore, type SheetBounds } from './storefront/DemoStoreContext';
import { ModeSwitcher, type PreviewMode } from './marketplaceControls';
import {
  DeferredDemoSheets,
  DesktopPreviewFrame,
  isSmallPreviewViewport,
  useSmallPreviewViewport,
} from './PreviewTopBar';
import { TemplateLikeButton } from './TemplateLikeButton';
import { useFavorites } from '../lib/favorites';
import { useLanguage } from '../i18n';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { useOverlayHistory } from '../hooks/useOverlayHistory';
import { playClick } from '../utils/soundEffects';
import { promoteFirstRowImages } from './storefront/zeroDelay';
import { getOptimizedImageAttrs } from '../utils/smart-image';
import { useTemplateOverrides } from '../lib/templateOverrides';

// M1 preload (Worker D): no card hover hook exists in
// templateCardComposition (another worker's file), so a document-level
// pointerover listener in this module preloads the hero-desktop
// candidate when a gallery card (.fx-tilt-card) is first hovered —
// by click time the modal hero is already in cache. Deduped per src.
// Crash fix (2026-12-17): hover-capable wide screens ONLY. On a phone
// a tap fires pointerover right before click, so this used to start a
// sync-decoding 2048px hero fetch at the exact moment the modal was
// mounting its heaviest render — pure memory pressure on WebKit.
const preloadedHeroes = new Set<string>();
if (
  typeof document !== 'undefined' &&
  window.matchMedia('(hover: hover) and (min-width: 768px)').matches
) {
  document.addEventListener(
    'pointerover',
    (e) => {
      const card = (e.target as Element | null)?.closest?.('.fx-tilt-card');
      const img = card?.querySelector('img');
      const src = img?.currentSrc || img?.src;
      if (!src || preloadedHeroes.has(src)) return;
      preloadedHeroes.add(src);
      const attrs = getOptimizedImageAttrs(src, 'hero-desktop');
      const pre = new Image();
      pre.decoding = 'sync';
      if (attrs.srcSet) {
        pre.srcset = attrs.srcSet;
        pre.sizes = attrs.sizes;
      }
      pre.src = attrs.src;
    },
    { passive: true },
  );
}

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
  const { isFavorite, toggleFavorite } = useFavorites();
  // M6: re-render with the merged override (name/colours/products/
  // motion) when overrides load or change under the open modal.
  useTemplateOverrides();
  // Crash fix (2026-12-17): below 768px the preview is FORCED to
  // native mobile mode whatever the gallery mode is — the scaled
  // 1280px desktop miniature inside a blurred full-screen overlay is
  // what killed Kareem's iPhone tab. The switcher hides there too;
  // rotating/resizing back to >=768px restores the chosen mode.
  const smallViewport = useSmallPreviewViewport();
  const [chosenMode, setMode] = useState<PreviewMode>(() =>
    isSmallPreviewViewport() ? 'mobile' : initialMode,
  );
  const mode: PreviewMode = smallViewport ? 'mobile' : chosenMode;
  const closeRef = useRef<HTMLButtonElement>(null);
  // Same frozen-theme guard as DemoStorefront: recompute when the
  // brand-preview snapshot publishes after mount.
  React.useSyncExternalStore(
    subscribeBrandPreviewLite,
    getBrandPreviewSnapshotLite,
    getBrandPreviewSnapshotLite,
  );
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
  const phoneWrapRef = useRef<HTMLDivElement>(null);
  // Residual fix (2026-12-12): measured inner-screen box of the phone
  // frame so vaul sheets + the menu drawer stay inside its edges
  // instead of rendering viewport-wide (sm:max-w-xl) past the frame.
  const [sheetBounds, setSheetBounds] = useState<SheetBounds | null>(null);
  const thumbButtonRef = useRef<HTMLButtonElement>(null);
  // M1: mobile mode on a real phone = native full-width, no double
  // bezel. The modal body width decides (94vw of a phone < 480px).
  const [bodyWidth, setBodyWidth] = useState(0);
  const mobileNative = mode === 'mobile' && bodyWidth > 0 && bodyWidth < 480;
  useEffect(() => {
    if (mode !== 'mobile') return;
    const body = bodyRef.current;
    if (!body) return;
    const measure = () => {
      // bodyRef.current, not the captured node: native/framed branches
      // swap the element, and a detached node's clientWidth is 0.
      setBodyWidth(bodyRef.current?.clientWidth ?? body.clientWidth);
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

  useEffect(() => {
    if (mode !== 'mobile' || mobileNative) {
      setSheetBounds(null);
      return;
    }
    const measure = () => {
      const el = phoneWrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0) return;
      const inset = 16; // native 1:1 frame: chassis+bezel+gutter inset
      const next: SheetBounds = {
        left: rect.left + inset,
        top: rect.top + inset,
        width: rect.width - inset * 2,
        height: rect.height - inset * 2,
        bottom: window.innerHeight - (rect.bottom - inset),
      };
      setSheetBounds((prev) =>
        prev &&
        Math.abs(prev.left - next.left) < 0.5 &&
        Math.abs(prev.top - next.top) < 0.5 &&
        Math.abs(prev.width - next.width) < 0.5 &&
        Math.abs(prev.height - next.height) < 0.5
          ? prev
          : next,
      );
    };
    measure();
    const raf = requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    if (bodyRef.current) ro.observe(bodyRef.current);
    window.addEventListener('resize', measure);
    const body = bodyRef.current;
    body?.addEventListener('scroll', measure, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', measure);
      body?.removeEventListener('scroll', measure);
    };
  }, [mode, mobileNative]);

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
  useOverlayHistory(true, onClose);
  // Crash fix: on small viewports, while the modal is open the page
  // behind it (gallery / home, with its mounted covers) is
  // visibility:hidden — layout and scroll position are preserved
  // exactly, but WebKit no longer has to composite/retain that whole
  // layer tree under the modal. The modal itself portals to <body>,
  // outside #root, so it is unaffected. Desktop keeps the page
  // visible under its backdrop-blur, exactly as before.
  useEffect(() => {
    if (!smallViewport) return;
    const root = document.getElementById('root');
    if (!root) return;
    const previous = root.style.visibility;
    root.style.visibility = 'hidden';
    return () => {
      root.style.visibility = previous;
    };
  }, [smallViewport]);
  // Zero-delay first row (hero + 4 products eager/sync) is a desktop
  // nicety; on a phone sync-decoding full-size images during mount is
  // part of the crash pressure, so small viewports skip it and keep
  // the images' own lazy/async attributes.
  useLayoutEffect(() => {
    if (smallViewport) return;
    promoteFirstRowImages();
    const raf = requestAnimationFrame(() => promoteFirstRowImages());
    return () => cancelAnimationFrame(raf);
  }, [template.id, mode, smallViewport]);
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
  return createPortal(
    <StoreCartProvider theme={theme} sheetBounds={sheetBounds}>
    <div
      // Crash fix: NO full-screen backdrop-blur below md — blurring the
      // whole gallery under the modal is a full-viewport composited
      // pass WebKit pays for in memory (platform.css already bans
      // full-screen backdrop-filter). Desktop keeps the blur.
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-2 sm:p-4 md:backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={formatTemplateDisplayTitle(theme.template.name, theme.template.nameEn)}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex h-[92dvh] w-[94vw] flex-col overflow-hidden rounded-3xl border shadow-2xl ${
          isDarkMode ? 'border-[#2A2A2A] bg-[#1C1C1C] text-white' : 'border-[var(--mk-hairline)] bg-white text-[#141517]'
        }`}
      >
        {/* Top bar (Fix 7, 2026-12-12): template name (start) |
            ديسكتوب/موبايل switcher (centre) | استخدام القالب الآن +
            ↗ + ✕ (end). The finish/3D toggles are gone — the phone
            is hardcoded graphite-titanium, tilt off. */}
        <div
          className={`grid h-[52px] shrink-0 grid-cols-[minmax(0,92px)_auto_minmax(0,1fr)] items-center gap-2 overflow-hidden border-b px-3 sm:h-auto sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-3 sm:px-4 sm:py-2.5 ${
            isDarkMode ? 'border-[#2A2A2A]' : 'border-[var(--mk-hairline)]'
          }`}
        >
          <p className="min-w-0 max-w-[92px] truncate text-[14px] font-extrabold sm:max-w-none sm:text-base sm:font-black" dir="auto">
            {formatTemplateDisplayTitle(theme.template.name, theme.template.nameEn)}
          </p>
          {/* Wrapper keeps the 3-column top-bar grid intact when the
              switcher hides on small viewports (forced mobile). */}
          <div className="min-w-0">
            {!smallViewport && (
              <ModeSwitcher
                mode={mode}
                onChange={setMode}
                desktopLabel={t('gallery.modeDesktop')}
                mobileLabel={t('gallery.modeMobile')}
                isDarkMode={isDarkMode}
                compact
              />
            )}
          </div>
          <div className="flex min-w-0 shrink-0 items-center justify-end gap-1.5 sm:gap-3">
          <TemplateLikeButton
            slug={template.id}
            isFavorite={isFavorite(template.id)}
            onToggleFavorite={toggleFavorite}
            isDarkMode={isDarkMode}
            variant="bar"
            className="!h-[30px] !px-2"
          />
          <button
            type="button"
            onClick={() => {
              playClick();
              onUseTemplate(template.id);
            }}
            className="fx-btn hidden h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#C2410C] px-3.5 text-xs leading-none font-black whitespace-nowrap text-white hover:bg-[#9A3412] active:scale-95 sm:flex"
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
            className={`fx-btn flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border transition-colors sm:h-auto sm:w-auto sm:p-2 ${
              isDarkMode
                ? 'border-[#2A2A2A] text-slate-300 hover:border-[#F97316] hover:text-[#C2410C]'
                : 'border-[var(--mk-hairline)] text-slate-600 hover:border-[#F97316] hover:text-[#C2410C]'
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
            className={`fx-btn flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border transition-colors sm:h-auto sm:w-auto sm:p-2 ${
              isDarkMode
                ? 'border-[#2A2A2A] text-slate-300 hover:border-[#F97316] hover:text-[#C2410C]'
                : 'border-[var(--mk-hairline)] text-slate-600 hover:border-[#F97316] hover:text-[#C2410C]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
          </div>
        </div>

        {/* Body: the live render, desktop-width or in the iPhone frame.
            Desktop: the scroll viewport is flex-1 min-h-0 and the inner
            wrapper is min-h-full flex-col, so the storefront wrapper
            (flex-1) stretches the mini storefront to 100% of the modal
            height — no void below it. The browser chrome is shrink-0. */}
        {mode === 'desktop' ? (
          /* M1: native desktop on wide screens; on a phone the true
             1280px canvas scaled into a miniature browser frame. */
          <DesktopPreviewFrame
            browserLabel={templateDisplayName(theme.template.nameEn)}
            dataAttrs={{ 'data-modal-desktop': '' }}
          >
            <TemplateLiveStorefront template={template} interactive />
          </DesktopPreviewFrame>
        ) : (
          mobileNative ? (
            /* M1: real phone + mobile mode = native full-width
               storefront, no phone-in-phone bezel. */
            <div
              ref={bodyRef}
              data-preview-device="mobile"
              data-is-mobile-view="true"
              data-mobile-native=""
              className="relative flex min-h-0 flex-1 flex-col"
            >
              {/* Containing-block trap: fixed storefront bars pin to
                  the modal stage (above the use-now row), not the
                  viewport bottom. */}
              <div data-preview-stage-trap="" className="preview-stage-trap relative min-h-0 flex-1 overflow-hidden">
                <div className="h-full overflow-y-auto">
                  <TemplateLiveStorefront template={template} fill interactive />
                </div>
              </div>
              <div className="flex shrink-0 items-center justify-center border-t border-black/5 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onUseTemplate(template.id);
                  }}
                  className="fx-btn flex h-10 items-center gap-1.5 rounded-full bg-[#C2410C] px-5 text-xs leading-none font-black whitespace-nowrap text-white hover:bg-[#9A3412] active:scale-95"
                >
                  <span>{t('gallery.modalUseNow')}</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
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
                ref={phoneWrapRef}
                className="h-[min(780px,calc(100dvh-116px))] w-[390px] max-w-full shrink-0 [transform:none] [will-change:auto]"
                data-phone-frame
                dir="ltr"
              >
                <Realistic3DIPhoneFrame
                  variant="modal-hero"
                  finish="graphite-titanium"
                  enable3DTilt={false}
                  statusBarTheme={theme.dark ? 'dark' : 'light'}
                  className="h-full w-[390px] max-w-full shrink-0"
                >
                  <TemplateLiveStorefront template={template} fill interactive />
                </Realistic3DIPhoneFrame>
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
                className="fx-btn flex h-10 items-center gap-1.5 rounded-full bg-[#C2410C] px-5 text-xs leading-none font-black whitespace-nowrap text-white hover:bg-[#9A3412] active:scale-95 sm:hidden"
              >
                <span>{t('gallery.modalUseNow')}</span>
                <ArrowLeft className="h-4 w-4" />
              </button>
            </div>
          </div>
          )
        )}
      </div>
      {/* Crash fix: vaul sheets mount lazily on first open, not with
          the modal's initial render. */}
      <DeferredDemoSheets />
      <DemoToast />
    </div>
    </StoreCartProvider>,
    document.body,
  );
};
