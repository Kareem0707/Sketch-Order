// AutoFitText — shrink-to-fit display type (Modules 1-2, 2026-12-19).
//
// Why: merchant brand names / edited hero headlines are unbounded
// text set at fixed display sizes (e.g. Atelier's giant wordmark:
// "SOUQ360" clipped at the vault edges). Bucketing font size by
// character count cannot know glyph widths, letter-spacing or the
// real container, so this measures the rendered text and binary-
// searches the largest size (0.5px grid, min..max) that fits.
//
// Modes:
//  - maxLines = 1 (default): single-line nowrap wordmark. Shrinks
//    until the line fits the container width.
//  - maxLines > 1: wraps normally; shrinks only when a single word
//    overflows the width or the wrapped text exceeds maxLines.
//
// Contract:
//  - maxPx omitted => the ceiling is the element's class-driven
//    computed font-size, re-read on every measure (so container-
//    query / breakpoint classes keep working; we only ever shrink
//    below the designed size, never grow past it).
//  - Measurement mutates the inner span's font-size inside
//    useLayoutEffect (before paint) and restores it; the fitted
//    size is applied via state on the outer element. No visual
//    thrash, no cloned probe nodes (inline text editing keeps
//    seeing exactly one copy of the text).
//  - Results memoized module-wide by (text, DOM structure, direction,
//    width, font signature, min/max/maxLines); ResizeObserver is
//    rAF-throttled and a measure with an unchanged key is a no-op.
//  - Fitting uses a 4px safety margin (avail - 4). By default
//    minPx is only a preferred floor — when even minPx spills, the
//    search keeps shrinking below it rather than letting the
//    wordmark overflow its container. With `hardFloor` (live hero
//    headlines) minPx is a HARD floor: the search never goes below
//    it, and if the floor still spills the text wraps / overflows
//    visibly at a readable size instead of collapsing. Inside a
//    cover (AutoFitStaticContext) hardFloor is suspended — the
//    scaled cover canvas keeps fitting below the floor so covers
//    stay 1:1 with the designed first fold.
//  - Measurement is TEXT-rect based, never the range union rect:
//    (a) block children (span.block headline lines) make the union
//    width equal the full container width at EVERY size, so a
//    union-width check fails scale-invariantly and the search ran
//    to the 1px absolute minimum (Monolith/Inferno h1 = 1px);
//    (b) the union height uses font ink metrics (~1.02-1.04em per
//    Cairo line) while tight display leading is 0.92-0.98, so a
//    height check against lhRatio*size*maxLines also failed at
//    every size (Stride h1 = 11.5px, where the +2px slack finally
//    absorbed the ratio). Width = widest text line fragment (plus
//    offset-layer extent); height = count of distinct text line
//    tops vs maxLines.
//  - SSR/headless safe: initial render uses maxPx (or the class
//    size), layout effect degrades to useEffect without window,
//    ResizeObserver absence falls back to a window resize listener,
//    and a zero-width (hidden/headless) container simply defers
//    fitting until it gains size. document.fonts.ready triggers
//    one re-measure so late webfonts cannot leave a stale fit.
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

/**
 * Cover/static scope (Worker E 60fps gallery): inside a template
 * cover the canvas width is fixed (1280px scaled desktop / native
 * dual-phone) and only changes on viewport resize/rotate, so
 * AutoFit measures once (+ fonts.ready + window resize) and creates
 * NO ResizeObserver per cover. The gallery wraps each card in this
 * provider. Live store / preview / Studio keep the shared RO below
 * (split-screen drag resizes the container without a window resize).
 */
export const AutoFitStaticContext = createContext(false);

/** ONE shared ResizeObserver for every non-cover AutoFit instance
 *  (was: one observer per instance). Width-change-only, rAF-coalesced
 *  by each instance's schedule(). */
const autoFitCallbacks = new WeakMap<Element, (width: number) => void>();
let sharedAutoFitObserver: ResizeObserver | null = null;
function observeAutoFit(el: Element, cb: (width: number) => void): () => void {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  if (!sharedAutoFitObserver) {
    sharedAutoFitObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        autoFitCallbacks.get(entry.target)?.(entry.contentRect.width);
      }
    });
  }
  autoFitCallbacks.set(el, cb);
  sharedAutoFitObserver.observe(el);
  return () => {
    autoFitCallbacks.delete(el);
    sharedAutoFitObserver?.unobserve(el);
  };
}

export interface AutoFitTextProps
  extends Omit<React.HTMLAttributes<HTMLElement>, 'style' | 'className' | 'children'> {
  /** Plain text to fit. Ignored when children are given. */
  text?: string;
  /** Rich content (coloured spans, <br/>, layered wordmark). */
  children?: React.ReactNode;
  as?: 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'div';
  /** Ceiling size in px. Default: computed class font-size. */
  maxPx?: number;
  /** Preferred floor in px. Fitting wins: shrinks below it if needed. Default 12. */
  minPx?: number;
  /** Live hero headlines: never shrink below minPx (wrap/overflow
   *  visibly instead of collapsing). Suspended inside covers
   *  (AutoFitStaticContext), which keep fitting below the floor. */
  hardFloor?: boolean;
  /** 1 = nowrap wordmark; >1 = wrap, shrink past this many lines. */
  maxLines?: number;
  className?: string;
  style?: React.CSSProperties;
  [key: `data-${string}`]: string | boolean | undefined;
}

const useIsoLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/** (text|width|font|min|max|lines) -> fitted px. Bounded. */
const fitCache = new Map<string, number>();
const FIT_CACHE_MAX = 600;

const half = (px: number) => Math.round(px * 2) / 2;

/** Safety margin: fit against avail - 4 so sub-pixel rounding, letter-
 *  spacing tails and outline offsets never kiss the container edge. */
const SAFETY_PX = 4;
/** Absolute bottom of the search when minPx itself still spills. */
const ABSOLUTE_MIN_PX = 1;

/**
 * Cheap structural signature of the rendered children (tags, classes,
 * inline styles, nesting) — no layout reads. Same textContent with a
 * different structure (a <br/>, a differently-sized span, a layered
 * outline) measures differently, so the cache key must tell them apart.
 */
function structureSig(root: HTMLElement): string {
  const parts: string[] = [];
  const walk = (node: Node): void => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === 1) {
        const el = child as HTMLElement;
        parts.push(
          `<${el.tagName.toLowerCase()}.${el.className}|${el.getAttribute('style') ?? ''}>`,
        );
        walk(el);
        parts.push('</>');
      } else if (child.nodeType === 3) {
        parts.push(`#${child.textContent?.length ?? 0}`);
      }
    });
  };
  walk(root);
  return parts.join('');
}

export const AutoFitText: React.FC<AutoFitTextProps> = React.memo(
  function AutoFitText({
    text,
    children,
    as: Tag = 'span',
    maxPx,
    minPx = 12,
    hardFloor = false,
    maxLines = 1,
    className = '',
    style,
    ...rest
  }) {
    const staticCover = useContext(AutoFitStaticContext);
    const outerRef = useRef<HTMLElement | null>(null);
    const innerRef = useRef<HTMLSpanElement | null>(null);
    const [fitted, setFitted] = useState<number | null>(null);
    const lastKeyRef = useRef<string>('');
    const lastContentSigRef = useRef<string>('');
    const lastObservedWidthRef = useRef<number>(-1);
    const measuringRef = useRef<boolean>(false);
    const rafRef = useRef<number>(0);

    const measureInner = useCallback(() => {
      const el = outerRef.current;
      const inner = innerRef.current;
      if (!el || !inner || typeof window === 'undefined') return;
      const cs = window.getComputedStyle(el);
      const padX =
        (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const avail = el.clientWidth - padX;
      // Hidden / headless / degenerate container: never shrink on a
      // meaningless width — keep the designed size and refit when
      // the container gains real size (RO / resize).
      if (!(avail >= 40)) return;
      const fitAvail = Math.max(1, avail - SAFETY_PX);

      // Ceiling: explicit maxPx, else the class-driven size. Clear
      // our inline size first so a previously fitted (smaller) size
      // is never mistaken for the designed ceiling.
      let ceiling = maxPx;
      if (ceiling === undefined) {
        const prev = el.style.fontSize;
        // Style-driven size (e.g. clamp(44px,13vw,64px)): restore
        // the authored value and read its resolved px. Class-driven
        // size: clear our inline fitted size and read the class.
        el.style.fontSize =
          style?.fontSize !== undefined ? String(style.fontSize) : '';
        ceiling = parseFloat(window.getComputedStyle(el).fontSize) || minPx;
        el.style.fontSize = prev;
      }
      ceiling = half(Math.max(ceiling, minPx));
      const floor = half(Math.min(minPx, ceiling));

      const fontSig = [
        cs.fontFamily,
        cs.fontWeight,
        cs.fontStyle,
        cs.letterSpacing,
        cs.textTransform,
        cs.lineHeight,
        // Direction changes shaping/overflow side; structure changes
        // measured size at identical textContent. Both belong in the key.
        cs.direction,
        (cs as CSSStyleDeclaration & { fontStretch?: string }).fontStretch ?? '',
        structureSig(inner),
      ].join('|');
      // Effective hard floor: live heroes only. Covers keep fitting
      // below minPx (scaled canvas must stay 1:1).
      const hard = hardFloor && !staticCover;
      const key = [
        inner.textContent ?? '',
        Math.round(fitAvail * 2) / 2,
        fontSig,
        floor,
        ceiling,
        maxLines,
        hard ? 'hard' : 'soft',
      ].join('␟');
      if (key === lastKeyRef.current) return;
      lastKeyRef.current = key;

      const cached = fitCache.get(key);
      if (cached !== undefined) {
        setFitted((cur) => (cur === cached ? cur : cached));
        return;
      }

      // Text-node rects, NOT the range union rect (see header):
      // block children pin the union width to the container width
      // and font ink metrics pin the union height above tight
      // display leading — both fail at every size and collapsed
      // live heroes to 1-11px. Per text node, getClientRects gives
      // one fragment per rendered line: width = widest fragment
      // (offset outline layers widen the extent, so they still
      // count), lines = distinct fragment tops.
      const textNodes: Text[] = [];
      const walker = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if ((n.textContent ?? '').trim()) textNodes.push(n as Text);
      }
      const range = document.createRange();
      const fits = (size: number): boolean => {
        inner.style.fontSize = `${size}px`;
        let widest = 0;
        let minLeft = Infinity;
        let maxRight = -Infinity;
        const tops: number[] = [];
        for (const node of textNodes) {
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) {
            if (!(rect.width > 0)) continue;
            if (rect.width > widest) widest = rect.width;
            if (rect.left < minLeft) minLeft = rect.left;
            if (rect.right > maxRight) maxRight = rect.right;
            // Cluster tops: same line = same top (superscripts /
            // diacritic fragments sit within half an em); real
            // lines are a full leading apart.
            if (!tops.some((t) => Math.abs(t - rect.top) < size * 0.5)) {
              tops.push(rect.top);
            }
          }
        }
        if (widest === 0) return true; // no text: nothing to fit
        // Extent covers offset layers (Atelier outline +7px) and
        // centered spill; widest covers a single long line. For
        // same-alignment multi-line heroes extent == widest line.
        const needed = Math.max(widest, maxRight - minLeft);
        if (needed > fitAvail) return false;
        if (maxLines > 1 && tops.length > maxLines) return false;
        return true;
      };

      let result: number;
      if (fits(ceiling)) {
        result = ceiling;
      } else if (hard && !fits(floor)) {
        // Hard floor (live hero): readable size wins over perfect
        // fit — wrap / overflow visibly, never collapse.
        result = floor;
      } else {
        // Binary search on the 0.5px grid: lo fits, hi does not —
        // the largest fitting size, i.e. the gentlest step-down.
        // Soft floor: when minPx still spills, keep shrinking
        // below it — a small wordmark beats a clipped one. Only
        // ABSOLUTE_MIN_PX stops the search.
        const searchFloor = fits(floor)
          ? floor
          : Math.min(floor, ABSOLUTE_MIN_PX);
        if (!fits(searchFloor)) {
          result = searchFloor;
        } else {
          let lo = Math.round(searchFloor * 2);
          let hi = Math.round((searchFloor === floor ? ceiling : floor) * 2);
          while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (fits(mid / 2)) lo = mid;
            else hi = mid;
          }
          result = lo / 2;
        }
      }
      inner.style.fontSize = '';

      if (fitCache.size >= FIT_CACHE_MAX) fitCache.clear();
      fitCache.set(key, result);
      setFitted((cur) => (cur === result ? cur : result));
    }, [maxPx, minPx, hardFloor, staticCover, maxLines, style?.fontSize]);

    const measure = useCallback(() => {
      if (measuringRef.current) return; // re-entrancy guard
      measuringRef.current = true;
      try {
        measureInner();
      } finally {
        measuringRef.current = false;
      }
    }, [maxPx, minPx, hardFloor, staticCover, maxLines, style?.fontSize]);

    // Fit before paint on mount and whenever the content/ceiling
    // inputs change. `children` identity changes per parent render,
    // but measure() no-ops on an unchanged key, so this stays cheap
    // and still catches edited text (textContent is part of the key).
    useIsoLayoutEffect(() => {
      // Cheap precheck (no layout reads): if the content/structure and
      // sizing props are unchanged since the last fit, skip measure()
      // entirely — parent re-renders must not force clientWidth /
      // getComputedStyle thrash. Container resizes still refit via
      // ResizeObserver below, late fonts via fonts.ready.
      const inner = innerRef.current;
      if (inner && fitted !== null) {
        const sig = [
          inner.textContent ?? '',
          structureSig(inner),
          className,
          maxPx ?? '',
          minPx,
          hardFloor ? 'hard' : 'soft',
          maxLines,
          JSON.stringify(style ?? {}),
          (rest as Record<string, unknown>).dir ?? '',
          (rest as Record<string, unknown>).lang ?? '',
        ].join('␟');
        if (sig === lastContentSigRef.current) return;
        lastContentSigRef.current = sig;
      }
      measure();
    });

    useEffect(() => {
      const el = outerRef.current;
      if (!el || typeof window === 'undefined') return;
      // RO loop guard: NEVER measure synchronously inside the RO
      // callback — mutating font-size there resizes the observed box
      // in the same frame and Chrome reports "ResizeObserver loop
      // completed with undelivered notifications". Always defer to
      // rAF (coalesced), and ignore height-only notifications: our
      // own fitted size changes height, not width, so a same-width
      // entry is self-induced and refitting it would loop. Only a
      // real width change can change the fit.
      const schedule = () => {
        if (rafRef.current) return;
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = 0;
          measure();
        });
      };
      // Covers: no ResizeObserver at all — viewport resize/rotate is
      // the only width change a fixed cover canvas ever sees.
      // Elsewhere: the one shared observer (see observeAutoFit).
      let unobserve: (() => void) | null = null;
      if (!staticCover && typeof ResizeObserver !== 'undefined') {
        unobserve = observeAutoFit(el, (width) => {
          if (Math.abs(width - lastObservedWidthRef.current) < 0.5) return;
          lastObservedWidthRef.current = width;
          schedule();
        });
      } else {
        window.addEventListener('resize', schedule);
      }
      // Late webfont swap changes glyph widths: refit once.
      let cancelled = false;
      const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
      fonts?.ready.then(() => {
        if (cancelled) return;
        // Glyph widths changed under every cached fit: drop the whole
        // module cache, not just this instance's key, or other
        // instances keep serving pre-webfont sizes.
        fitCache.clear();
        lastKeyRef.current = '';
        schedule();
      }).catch(() => undefined);
      return () => {
        cancelled = true;
        unobserve?.();
        window.removeEventListener('resize', schedule);
        if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      };
    }, [measure, staticCover]);

    const singleLine = maxLines <= 1;
    return (
      <Tag
        {...rest}
        ref={outerRef as React.Ref<never>}
        className={`block min-w-0 max-w-full ${className}`}
        style={{
          ...style,
          fontSize: fitted ?? maxPx ?? style?.fontSize,
          whiteSpace: singleLine ? 'nowrap' : undefined,
          // CLS: the fit lands in a layout effect (before paint) on
          // mount/content change, so no post-paint shrink shift;
          // overflow-anchor off stops scroll-anchoring jumps when a
          // resize refit does change the box height.
          overflowAnchor: 'none',
          // No overflow clip: layered wordmarks (offset outline,
          // text-shadow) legitimately paint a few px outside the
          // text box; the fitted size already prevents real spill.
        }}
      >
        <span
          ref={innerRef}
          className="block min-w-0 max-w-full"
          style={
            singleLine
              ? { whiteSpace: 'nowrap' }
              : // No break-word: an overflowing word must be visible
                // to the range rect, so the search shrinks instead of
                // silently splitting the word.
                { overflowWrap: 'normal', wordBreak: 'normal' }
          }
        >
          {children ?? text}
        </span>
      </Tag>
    );
  },
);

export default AutoFitText;
