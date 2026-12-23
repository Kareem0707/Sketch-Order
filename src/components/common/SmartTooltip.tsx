import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * SmartTooltip — hover/focus tooltip that can never leave the viewport.
 *
 * - Portalled to <body> with position:fixed; clamped to an 8px gutter
 *   on every side and auto-flipped above/below the anchor depending on
 *   which side has room.
 * - Hover-none devices (touch): never shows — the media query
 *   `(hover: hover) and (pointer: fine)` gates both mouse and focus
 *   display, so a tap on mobile can't leave a stuck tooltip behind.
 *   (Accessible names stay on the wrapped control itself.)
 * - The wrapper is a plain inline-flex span: layout of the wrapped
 *   control is unchanged.
 */
export const SmartTooltip: React.FC<{
  label: string;
  children: React.ReactNode;
  className?: string;
}> = ({ label, children, className = '' }) => {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const canHover = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const show = useCallback(() => {
    if (!canHover()) return;
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    // Provisional spot below the anchor; the layout effect below
    // measures the real tooltip box and clamps/flips it into view.
    setPos({ left: rect.left + rect.width / 2, top: rect.bottom + 8 });
  }, []);
  const hide = useCallback(() => setPos(null), []);

  useEffect(() => {
    if (!pos) return;
    const tip = tipRef.current;
    const anchor = anchorRef.current;
    if (!tip || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const gutter = 8;
    const left = Math.max(
      gutter,
      Math.min(rect.left + rect.width / 2 - tipRect.width / 2, window.innerWidth - tipRect.width - gutter),
    );
    // Auto-flip: below unless it would cross the bottom gutter and
    // there is room above.
    let top = rect.bottom + 8;
    if (top + tipRect.height > window.innerHeight - gutter && rect.top - tipRect.height - 8 >= gutter) {
      top = rect.top - tipRect.height - 8;
    }
    top = Math.max(gutter, Math.min(top, window.innerHeight - tipRect.height - gutter));
    if (Math.abs(left - pos.left) > 0.5 || Math.abs(top - pos.top) > 0.5) {
      setPos({ left, top });
    }
    const onScrollOrResize = () => hide();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [pos, hide]);

  return (
    <span
      ref={anchorRef}
      className={`inline-flex shrink-0 ${className}`}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            ref={tipRef}
            role="tooltip"
            data-smart-tooltip
            className="pointer-events-none fixed z-[130] max-w-[calc(100vw-16px)] rounded-xl bg-black px-3 py-1.5 text-[11px] font-black whitespace-nowrap text-white shadow-2xl"
            style={{ left: pos.left, top: pos.top }}
          >
            {label}
          </span>,
          document.body,
        )}
    </span>
  );
};
