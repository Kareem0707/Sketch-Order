// ---------------------------------------------------------------------------
// StorefrontCarousel (FIX10, 14-point stabilization 2026-12-13).
//
// The products axis 'carousel' used to fall through to the grid case —
// no arrows, no drag, no snap. This is the real horizontal rail:
//  - 40px frosted arrows (desktop container), scroll by 2 cards,
//    RTL-aware (scrollLeft sign flips in RTL), auto-disable at ends.
//  - Pointer drag with a 6px threshold so a tap/click on a card still
//    opens quick-view on the first try (FIX4 hitbox contract).
//  - Item widths: w-[calc(25%-18px)] min-w-[260px] on desktop
//    container, w-[72%] min-w-[210px] on mobile container.
// ---------------------------------------------------------------------------

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { FrostedEdgeBlur } from '../common/FrostedScrollTrack';

export const StorefrontCarousel: React.FC<{
  children: React.ReactNode;
  className?: string;
  /** Accent for the frosted arrows (defaults to neutral glass). */
  accent?: string;
  /** QA 2026-12-14: Studio wide preview is a scaled 1280 canvas with no
   *  @container ancestor, so @[64rem] arrows/widths never fired there.
   *  `desktop` forces desktop geometry + arrows; `viewportDesktop`
   *  (live store, no container either) measures the track width
   *  instead — no viewport breakpoint classes (Wave 5 TPL-8). */
  desktop?: boolean;
  viewportDesktop?: boolean;
}> = ({ children, className, accent, desktop, viewportDesktop }) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; startScroll: number; active: boolean } | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [isRtl, setIsRtl] = useState(true);
  const [trackWide, setTrackWide] = useState(false);

  const syncArrows = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setTrackWide(el.clientWidth >= 1024);
    const max = el.scrollWidth - el.clientWidth;
    // RTL containers report scrollLeft as negative (Chromium) or
    // descending from max (Firefox); normalise to a 0..max progress.
    const rtl = getComputedStyle(el).direction === 'rtl';
    const pos = rtl ? Math.abs(el.scrollLeft) : el.scrollLeft;
    setIsRtl(rtl);
    setCanPrev(pos > 4);
    setCanNext(max > 4 && pos < max - 4);
  }, []);

  useEffect(() => {
    syncArrows();
    const el = trackRef.current;
    if (!el) return;
    const ro = new ResizeObserver(syncArrows);
    ro.observe(el);
    return () => ro.disconnect();
  }, [syncArrows, children]);

  const scrollByCards = (dir: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>(':scope > *');
    const step = card ? (card.offsetWidth + 12) * 2 : el.clientWidth * 0.8;
    const rtl = getComputedStyle(el).direction === 'rtl';
    // dir=1 means "next" (toward the end of the list). In RTL the end
    // is to the left, so the physical delta flips.
    el.scrollBy({ left: (rtl ? -dir : dir) * step, behavior: 'smooth' });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const el = trackRef.current;
    if (!el || e.pointerType === 'touch') return; // touch: native swipe
    drag.current = { startX: e.clientX, startScroll: el.scrollLeft, active: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const el = trackRef.current;
    const d = drag.current;
    if (!el || !d) return;
    const dx = e.clientX - d.startX;
    if (!d.active && Math.abs(dx) < 6) return; // 6px threshold: clicks pass
    if (!d.active) {
      d.active = true;
      setDragging(true);
      el.setPointerCapture?.(e.pointerId);
    }
    // Pointer dx is screen px; scrollLeft is layout px. Inside a
    // transform-scaled frame (desktop miniature / phone frame) the
    // drag ran 1/scale too fast — normalise by the frame scale.
    const scale = el.offsetWidth > 0 ? el.getBoundingClientRect().width / el.offsetWidth : 1;
    el.scrollLeft = d.startScroll - dx / (scale || 1);
  };
  const endDrag = () => {
    if (drag.current?.active) {
      // Swallow the click that follows a real drag so cards don't open.
      const swallow = (ev: Event) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      trackRef.current?.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(
        () => trackRef.current?.removeEventListener('click', swallow, { capture: true }),
        50,
      );
    }
    drag.current = null;
    setDragging(false);
    syncArrows();
  };

  const wide = desktop || (viewportDesktop ? trackWide : false);
  const arrowCls = `absolute top-1/2 z-20 ${wide ? 'flex' : viewportDesktop ? 'hidden' : 'hidden @[64rem]:flex'} h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/50 bg-white/70 text-zinc-900 shadow-lg backdrop-blur-md transition-opacity disabled:pointer-events-none disabled:opacity-30`;

  return (
    <div className="relative" data-storefront-carousel>
      <div
        ref={trackRef}
        onScroll={syncArrows}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={`storefront-carousel flex snap-x snap-mandatory overflow-x-auto pb-2 ${wide ? 'gap-6 px-0' : viewportDesktop ? 'gap-3 px-3.5' : 'gap-3 px-3.5 @[64rem]:gap-6 @[64rem]:px-0'} ${dragging ? 'is-dragging' : ''} ${className ?? ''}`}
      >
        {/* min-w-0 + max() width: a flex item's automatic minimum size
            is its min-content, which blew Studio cards up to the
            product image's intrinsic width (QA 2026-12-14). */}
        {React.Children.map(children, (child) => (
          <div className={`${wide ? 'w-[max(260px,calc(25%-18px))]' : viewportDesktop ? 'w-[max(210px,72%)]' : 'w-[max(210px,72%)] @[64rem]:w-[max(260px,calc(25%-18px))]'} min-w-0 shrink-0 [&>*]:w-full [&>*]:min-w-0`}>
            {child}
          </div>
        ))}
      </div>
      {/* iOS progressive edge blur (2026-12-14): frosts only the edge
          that still has cards past it; arrows (z-20) stay above it.
          Logical start/prev is the right edge in RTL. */}
      <FrostedEdgeBlur side={isRtl ? 'right' : 'left'} visible={canPrev} width={40} />
      <FrostedEdgeBlur side={isRtl ? 'left' : 'right'} visible={canNext} width={40} />
      <button
        type="button"
        aria-label="السابق"
        data-carousel-prev
        disabled={!canPrev}
        onClick={() => scrollByCards(-1)}
        className={`${arrowCls} start-2`}
        style={accent ? { color: accent } : undefined}
      >
        <ChevronRight className="h-5 w-5 rtl:rotate-0 ltr:rotate-180" />
      </button>
      <button
        type="button"
        aria-label="التالي"
        data-carousel-next
        disabled={!canNext}
        onClick={() => scrollByCards(1)}
        className={`${arrowCls} end-2`}
        style={accent ? { color: accent } : undefined}
      >
        <ChevronLeft className="h-5 w-5 rtl:rotate-0 ltr:rotate-180" />
      </button>
    </div>
  );
};
