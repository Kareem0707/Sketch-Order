import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// HorizontalCategoryScroller (Module 4, 2026-12-12) — wraps the
// templates-gallery category pills in a horizontally scrollable row
// with auto-visible frosted arrows, edge gradient fades, vertical
// wheel -> horizontal translation, and click-drag scrolling.
//
// RTL scrollLeft: browsers disagree on the sign convention (Chrome/
// Firefox use negative values in RTL, Safari historically positive).
// Everything here is computed from the MAGNITUDE: scrolled distance
// from the inline-start edge = |scrollLeft|, max = scrollWidth -
// clientWidth. That is correct under every convention. For writing
// scrollLeft (arrows/wheel/drag) we detect the convention once:
// in RTL, if scrollLeft can go negative the browser uses the
// negative model; the sign of the current value (or a probe write
// when at 0) tells us. `dirSign` = direction scrollLeft moves when
// scrolling toward the inline END: LTR +1, RTL-negative -1,
// RTL-positive +1.

interface HorizontalCategoryScrollerProps {
  children: React.ReactNode;
  isDarkMode?: boolean;
  /** Accessible labels for the two arrows (i18n supplied by caller). */
  prevLabel?: string;
  nextLabel?: string;
  className?: string;
}

const SCROLL_STEP = 280;
const DRAG_THRESHOLD = 6; // px of movement before a press becomes a drag

export const HorizontalCategoryScroller: React.FC<HorizontalCategoryScrollerProps> = ({
  children,
  isDarkMode = false,
  prevLabel = 'السابق',
  nextLabel = 'التالي',
  className = '',
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollStart, setCanScrollStart] = useState(false);
  const [canScrollEnd, setCanScrollEnd] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  } | null>(null);
  // Set true after a real drag so the click that follows pointerup
  // does not activate the pill under the cursor.
  const suppressClickRef = useRef(false);

  const isRtl = () =>
    typeof document !== 'undefined' && document.documentElement.dir === 'rtl';

  // Sign scrollLeft moves toward the inline end. At a non-zero
  // scrollLeft in RTL the sign of the value itself is the answer;
  // at 0 in RTL we probe: write -1, read back, restore. Chrome/
  // Firefox keep -1 (negative model); Safari clamps to 0
  // (positive model).
  // Cached per direction: the probe write must be INSTANT, so
  // scroll-behavior is forced to auto for its duration — under
  // scroll-smooth the -1 write animates and reads back as 0,
  // which misdetects Chrome/Firefox as the positive model.
  const dirSignCache = useRef<{ rtl: boolean; sign: 1 | -1 } | null>(null);
  const dirSign = useCallback((el: HTMLDivElement): 1 | -1 => {
    const rtl = isRtl();
    if (!rtl) return 1;
    if (dirSignCache.current?.rtl === rtl) return dirSignCache.current.sign;
    if (el.scrollLeft !== 0) {
      const sign = el.scrollLeft < 0 ? -1 : 1;
      dirSignCache.current = { rtl, sign };
      return sign;
    }
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 0) return -1;
    const prevBehavior = el.style.scrollBehavior;
    el.style.scrollBehavior = 'auto';
    el.scrollLeft = -1;
    const negativeModel = el.scrollLeft < 0;
    el.scrollLeft = 0;
    el.style.scrollBehavior = prevBehavior;
    const sign = negativeModel ? -1 : 1;
    dirSignCache.current = { rtl, sign };
    return sign;
  }, []);

  const updateArrows = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const pos = Math.abs(el.scrollLeft);
    setCanScrollStart(pos > 4);
    setCanScrollEnd(max - pos > 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateArrows();
    el.addEventListener('scroll', updateArrows, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateArrows) : null;
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    window.addEventListener('resize', updateArrows);
    return () => {
      el.removeEventListener('scroll', updateArrows);
      ro?.disconnect();
      window.removeEventListener('resize', updateArrows);
    };
  }, [updateArrows, children]);

  // Wheel: vertical wheel scrolls the row horizontally. Native
  // listener (not React onWheel) because preventDefault needs a
  // non-passive listener. Wheel down (deltaY > 0) moves toward the
  // inline END in both directions: scrollLeft += dirSign * deltaY,
  // which in RTL-negative Chrome is scrollLeft -= deltaY.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const pos = Math.abs(el.scrollLeft);
      const towardEnd = e.deltaY > 0;
      // At either edge, let the page scroll instead of trapping it.
      if ((towardEnd && max - pos <= 1) || (!towardEnd && pos <= 1)) return;
      e.preventDefault();
      el.scrollLeft += dirSign(el) * e.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [dirSign]);

  const scrollByStep = (towardEnd: boolean) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dirSign(el) * (towardEnd ? SCROLL_STEP : -SCROLL_STEP), behavior: 'smooth' });
  };

  // Click-drag (mouse/pen only — touch keeps native swipe). The
  // content follows the pointer: dragging left reveals content to
  // the right in LTR, i.e. scrollLeft -= dx; in RTL-negative the
  // same physical drag is scrollLeft += dx, hence dirSign.
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const el = scrollerRef.current;
    if (!el) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = scrollerRef.current;
    if (!drag || !el || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < DRAG_THRESHOLD) return;
    if (!drag.moved) {
      drag.moved = true;
      setIsDragging(true);
      // Direct scrollLeft writes must track the pointer 1:1, not
      // animate under scroll-smooth.
      el.style.scrollBehavior = 'auto';
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture is a nicety; dragging still works without it.
      }
    }
    el.scrollLeft = drag.startScrollLeft - dirSign(el) * dx;
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (drag.moved) {
      suppressClickRef.current = true;
      // Clear after the click event that follows pointerup fires.
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    dragRef.current = null;
    setIsDragging(false);
    if (scrollerRef.current) scrollerRef.current.style.scrollBehavior = '';
  };

  const onClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressClickRef.current = false;
    }
  };

  // In RTL the inline start is the right edge: the "back to start"
  // arrow sits on the right pointing right (›), the "more" arrow on
  // the left pointing left (‹). In LTR they mirror. Using logical
  // positioning (start-*/end-*) + dir-aware icons keeps both right.
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
  const StartIcon = rtl ? ChevronRight : ChevronLeft;
  const EndIcon = rtl ? ChevronLeft : ChevronRight;

  const arrowClass = `absolute top-1/2 z-10 flex h-[34px] w-[34px] -translate-y-1/2 items-center justify-center rounded-full border backdrop-blur-md transition-all duration-200 active:scale-95 ${
    isDarkMode
      ? 'border-[#333333] bg-[#1C1C1C]/85 text-white shadow-[0_4px_14px_rgba(0,0,0,0.45)] hover:bg-[#262626]'
      : 'border-[#E6E3DC] bg-white/85 text-[#141517] shadow-[0_4px_14px_rgba(20,21,23,0.14)] hover:bg-white'
  }`;
  const fadeBase = 'pointer-events-none absolute inset-y-0 z-[5] w-10 transition-opacity duration-200';
  // Inline style, not a gradient utility: the fade direction is
  // logical (from the inline edge toward the centre) and must flip
  // with dir. Start edge is right in RTL, left in LTR.
  const fadeRgb = isDarkMode ? '17,17,17' : '250,249,246';
  const startFade = {
    background: `linear-gradient(to ${rtl ? 'left' : 'right'}, rgba(${fadeRgb},0.95), rgba(${fadeRgb},0))`,
  };
  const endFade = {
    background: `linear-gradient(to ${rtl ? 'right' : 'left'}, rgba(${fadeRgb},0.95), rgba(${fadeRgb},0))`,
  };

  return (
    <div className={`relative flex items-center ${className}`}>
      <div
        ref={scrollerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={onClickCapture}
        className={`no-scrollbar w-full overflow-x-auto scroll-smooth px-1 py-1 select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {children}
      </div>

      {/* Edge gradient fades (inline-start / inline-end). */}
      <div
        aria-hidden="true"
        style={startFade}
        className={`${fadeBase} start-0 ${canScrollStart ? 'opacity-100' : 'opacity-0'}`}
      />
      <div
        aria-hidden="true"
        style={endFade}
        className={`${fadeBase} end-0 ${canScrollEnd ? 'opacity-100' : 'opacity-0'}`}
      />

      {canScrollStart && (
        <button
          type="button"
          onClick={() => scrollByStep(false)}
          aria-label={prevLabel}
          title={prevLabel}
          className={`${arrowClass} start-0.5`}
        >
          <StartIcon className="h-4 w-4" strokeWidth={2.25} />
        </button>
      )}
      {canScrollEnd && (
        <button
          type="button"
          onClick={() => scrollByStep(true)}
          aria-label={nextLabel}
          title={nextLabel}
          className={`${arrowClass} end-0.5`}
        >
          <EndIcon className="h-4 w-4" strokeWidth={2.25} />
        </button>
      )}
    </div>
  );
};

export default HorizontalCategoryScroller;
