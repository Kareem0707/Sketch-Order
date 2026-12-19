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
//  - Results memoized module-wide by (text, width, font signature,
//    min/max/maxLines); ResizeObserver is rAF-throttled and a
//    measure with an unchanged key is a no-op.
//  - SSR/headless safe: initial render uses maxPx (or the class
//    size), layout effect degrades to useEffect without window,
//    ResizeObserver absence falls back to a window resize listener,
//    and a zero-width (hidden/headless) container simply defers
//    fitting until it gains size. document.fonts.ready triggers
//    one re-measure so late webfonts cannot leave a stale fit.
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

export interface AutoFitTextProps
  extends Omit<React.HTMLAttributes<HTMLElement>, 'style' | 'className' | 'children'> {
  /** Plain text to fit. Ignored when children are given. */
  text?: string;
  /** Rich content (coloured spans, <br/>, layered wordmark). */
  children?: React.ReactNode;
  as?: 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'div';
  /** Ceiling size in px. Default: computed class font-size. */
  maxPx?: number;
  /** Floor size in px — never shrink below this. Default 12. */
  minPx?: number;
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

export const AutoFitText: React.FC<AutoFitTextProps> = React.memo(
  function AutoFitText({
    text,
    children,
    as: Tag = 'span',
    maxPx,
    minPx = 12,
    maxLines = 1,
    className = '',
    style,
    ...rest
  }) {
    const outerRef = useRef<HTMLElement | null>(null);
    const innerRef = useRef<HTMLSpanElement | null>(null);
    const [fitted, setFitted] = useState<number | null>(null);
    const lastKeyRef = useRef<string>('');
    const rafRef = useRef<number>(0);

    const measure = useCallback(() => {
      const el = outerRef.current;
      const inner = innerRef.current;
      if (!el || !inner || typeof window === 'undefined') return;
      const cs = window.getComputedStyle(el);
      const padX =
        (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const avail = el.clientWidth - padX;
      if (!(avail > 0)) return; // hidden / headless: defer to RO.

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
      ].join('|');
      const key = [
        inner.textContent ?? '',
        Math.round(avail * 2) / 2,
        fontSig,
        floor,
        ceiling,
        maxLines,
      ].join('␟');
      if (key === lastKeyRef.current) return;
      lastKeyRef.current = key;

      const cached = fitCache.get(key);
      if (cached !== undefined) {
        setFitted((cur) => (cur === cached ? cur : cached));
        return;
      }

      // Line-height ratio at the ceiling (unitless leading scales
      // with font-size; a px leading is treated as its ratio too,
      // which matches how the fitted element will render since the
      // class leading is unitless in every call site).
      inner.style.fontSize = `${ceiling}px`;
      const lhRaw = window.getComputedStyle(inner).lineHeight;
      const lhPx = parseFloat(lhRaw);
      const lhRatio =
        Number.isFinite(lhPx) && lhPx > 0 ? lhPx / ceiling : 1.2;

      // Range rect, not scrollWidth: centered nowrap text overflows
      // both sides and scrollWidth undercounts the left spill in
      // LTR (the Atelier wordmark is centered). The range union
      // also covers block children (full-width block = avail, its
      // overflowing text extends the union past avail) and layered
      // offset outlines (counted, so they never clip).
      const range = document.createRange();
      range.selectNodeContents(inner);
      const fits = (size: number): boolean => {
        inner.style.fontSize = `${size}px`;
        const rect = range.getBoundingClientRect();
        if (rect.width > avail + 1) return false;
        if (maxLines > 1 && rect.height > lhRatio * size * maxLines + 2) {
          return false;
        }
        return true;
      };

      let result: number;
      if (fits(ceiling)) {
        result = ceiling;
      } else if (!fits(floor)) {
        result = floor; // floor wins; caller chose minPx knowingly.
      } else {
        // Binary search on the 0.5px grid: lo fits, hi does not.
        let lo = Math.round(floor * 2);
        let hi = Math.round(ceiling * 2);
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (fits(mid / 2)) lo = mid;
          else hi = mid;
        }
        result = lo / 2;
      }
      inner.style.fontSize = '';

      if (fitCache.size >= FIT_CACHE_MAX) fitCache.clear();
      fitCache.set(key, result);
      setFitted((cur) => (cur === result ? cur : result));
    }, [maxPx, minPx, maxLines, style?.fontSize]);

    // Fit before paint on mount and whenever the content/ceiling
    // inputs change. `children` identity changes per parent render,
    // but measure() no-ops on an unchanged key, so this stays cheap
    // and still catches edited text (textContent is part of the key).
    useIsoLayoutEffect(() => {
      measure();
    });

    useEffect(() => {
      const el = outerRef.current;
      if (!el || typeof window === 'undefined') return;
      const schedule = () => {
        if (rafRef.current) return;
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = 0;
          measure();
        });
      };
      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(schedule);
        ro.observe(el);
      } else {
        window.addEventListener('resize', schedule);
      }
      // Late webfont swap changes glyph widths: refit once.
      let cancelled = false;
      const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
      fonts?.ready.then(() => {
        if (cancelled) return;
        lastKeyRef.current = '';
        schedule();
      }).catch(() => undefined);
      return () => {
        cancelled = true;
        ro?.disconnect();
        window.removeEventListener('resize', schedule);
        if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      };
    }, [measure]);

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
