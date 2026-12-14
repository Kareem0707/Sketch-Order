// FrostedScrollTrack — iOS-style progressive edge blur for horizontal
// scrollers (2026-12-14).
//
// iOS does not fade scroll content to transparent at the edges; it
// blurs it progressively — strongest at the very edge, dissolving to
// sharp a few dozen px in. That is a narrow overlay strip carrying
// `backdrop-filter: blur()` under a gradient `mask-image`, so the blur
// itself ramps down instead of ending on a hard line. A whisper of
// translucent tint rides the same gradient for the frosted-glass feel.
//
// Rules baked in:
//  - An edge only frosts while there IS more content that way
//    (canStart/canEnd from real scroll position), so at rest the
//    first/last item is never blurred or sat on — the failure mode
//    that got the old static gradient fades removed from the
//    category scroller.
//  - Overlays are pointer-events-none + aria-hidden: purely visual,
//    never intercept taps, drags, or wheel.
//  - RTL-correct: logical start/end map to physical right/left from
//    the scroller's computed direction, and scroll progress is read
//    as |scrollLeft| (correct under Chrome's negative-RTL model and
//    Safari's positive one).
//  - No global CSS: everything is component-local inline style, so
//    index.css stays untouched.
//
// Two entry points:
//  - <FrostedScrollTrack> — drop-in scroller: give it the row classes
//    (flex/gap/padding), it owns overflow + edge state.
//  - <FrostedEdgeBlur> — a single overlay strip for scrollers that
//    already manage their own scroll state (HorizontalCategoryScroller,
//    StorefrontCarousel); parent must be position:relative.
//
// Studio toolbar integration note (2026-12-14): FullPageStoreStudio's
// toolbar (`data-studio-toolbar`, ~line 4742) is being rebuilt by the
// split-screen worker, so it is deliberately NOT touched here. When
// that lands, wrap the toolbar row in a relative div and add
// <FrostedEdgeBlur side="left" visible={canScrollLeft} /> +
// side="right" twin, or swap the row for <FrostedScrollTrack> if the
// toolbar has no drag logic of its own. Same for the store-categories
// bars in TenantLiveStore/FullPageStoreStudio (hot files).

import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface FrostedEdgeBlurProps {
  /** Physical edge the strip hugs. */
  side: 'left' | 'right';
  /** Only frost while more content exists past this edge. */
  visible: boolean;
  /** Strip width in px — the distance over which blur ramps to zero. */
  width?: number;
  /** Peak backdrop blur at the edge, in px. */
  blur?: number;
  className?: string;
}

export const FrostedEdgeBlur: React.FC<FrostedEdgeBlurProps> = ({
  side,
  visible,
  width = 36,
  blur = 8,
  className = '',
}) => {
  // Mask + tint ramp: opaque at the edge -> transparent inward.
  const towardInward = side === 'left' ? 'to right' : 'to left';
  const mask = `linear-gradient(${towardInward}, black 0%, rgba(0,0,0,0.55) 45%, transparent 100%)`;
  return (
    <div
      aria-hidden="true"
      data-frosted-edge={side}
      data-frosted-visible={visible || undefined}
      className={`pointer-events-none absolute inset-y-0 z-10 motion-safe:transition-opacity motion-safe:duration-300 ${className}`}
      style={{
        [side]: 0,
        width,
        opacity: visible ? 1 : 0,
        backdropFilter: `blur(${blur}px) saturate(1.5)`,
        WebkitBackdropFilter: `blur(${blur}px) saturate(1.5)`,
        maskImage: mask,
        WebkitMaskImage: mask,
        // Frost tint on the same ramp; low alpha so it reads on both
        // the paper-light and charcoal-dark themes without a variant.
        background: `linear-gradient(${towardInward}, rgba(255,255,255,0.22), rgba(255,255,255,0) 100%)`,
      }}
    />
  );
};

export interface FrostedScrollTrackProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onScroll'> {
  children: React.ReactNode;
  /** Classes for the scrolling row itself (flex, gap, padding…). */
  className?: string;
  /** Classes for the relative positioning wrapper. */
  wrapperClassName?: string;
  edgeWidth?: number;
  edgeBlur?: number;
}

export const FrostedScrollTrack: React.FC<FrostedScrollTrackProps> = ({
  children,
  className = '',
  wrapperClassName = '',
  edgeWidth = 36,
  edgeBlur = 8,
  ...rest
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canStart, setCanStart] = useState(false);
  const [canEnd, setCanEnd] = useState(false);
  const [isRtl, setIsRtl] = useState(
    () => typeof document !== 'undefined' && document.documentElement.dir === 'rtl',
  );

  const syncEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const pos = Math.abs(el.scrollLeft);
    setCanStart(pos > 4);
    setCanEnd(max - pos > 4);
    setIsRtl(getComputedStyle(el).direction === 'rtl');
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    syncEdges();
    el.addEventListener('scroll', syncEdges, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncEdges) : null;
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    window.addEventListener('resize', syncEdges);
    return () => {
      el.removeEventListener('scroll', syncEdges);
      ro?.disconnect();
      window.removeEventListener('resize', syncEdges);
    };
  }, [syncEdges, children]);

  // Logical start sits on the right in RTL, on the left in LTR.
  const startSide = isRtl ? 'right' : 'left';
  const endSide = isRtl ? 'left' : 'right';

  return (
    <div className={`relative min-w-0 ${wrapperClassName}`} data-frosted-scroll-track>
      <div
        ref={scrollerRef}
        {...rest}
        className={`overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
      >
        {children}
      </div>
      <FrostedEdgeBlur side={startSide} visible={canStart} width={edgeWidth} blur={edgeBlur} />
      <FrostedEdgeBlur side={endSide} visible={canEnd} width={edgeWidth} blur={edgeBlur} />
    </div>
  );
};

export default FrostedScrollTrack;
