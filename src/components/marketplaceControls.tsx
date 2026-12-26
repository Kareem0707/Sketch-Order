// Marketplace gallery controls (Worker E, 2026-12-10).
//
// The spec's sliding pills (motion `layoutId`) are adapted to this stack
// with NO new deps: a measured absolute pill element that glides on
// transform + width (see .mk-sliding-pill in index.css). Measurement is
// physical px (offsetLeft / offsetWidth), so it is RTL-safe, and the pill
// hides itself if measurement fails — the active button then falls back
// to its own solid background, so a failed measure never leaves the
// active option unmarked.

import React, { useLayoutEffect, useRef, useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';

export type PreviewMode = 'desktop' | 'mobile';

/**
 * Row whose active child (marked data-pill-idx={i}) gets a sliding pill
 * behind it. Children must be direct buttons with data-pill-idx and
 * `relative z-[1]` so they sit above the pill. The pill's own background
 * comes from pillClassName.
 */
export const SlidingPillRow: React.FC<{
  activeIndex: number;
  pillClassName?: string;
  /** Vertical inset (px) of the pill inside the row — 4 for the padded
      mode switcher, 0 for the flush category pills. */
  pillInsetY?: number;
  className?: string;
  dataAttr?: Record<string, string>;
  children: React.ReactNode;
}> = ({ activeIndex, pillClassName, pillInsetY = 0, className, dataAttr, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current?.querySelector<HTMLElement>(`[data-pill-idx="${activeIndex}"]`);
      if (!el || el.offsetWidth === 0) {
        setPill((prev) => (prev === null ? prev : null));
        return;
      }
      const x = el.offsetLeft;
      const y = el.offsetTop;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      setPill((prev) => (prev && prev.x === x && prev.y === y && prev.w === w && prev.h === h ? prev : { x, y, w, h }));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ref.current && ro) ro.observe(ref.current);
    window.addEventListener('resize', measure);
    // Webfonts landing late change pill widths; re-measure once they settle.
    let fontTimer: number | undefined;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      fontTimer = window.setTimeout(() => {
        void document.fonts?.ready.then(measure);
      }, 0);
    }
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      if (fontTimer !== undefined) window.clearTimeout(fontTimer);
    };
  }, [activeIndex]);

  return (
    <div ref={ref} {...dataAttr} className={`relative ${className ?? ''}`}>
      {pill && (
        <span
          aria-hidden="true"
          className={`mk-sliding-pill ${pillClassName ?? ''}`}
          style={{ width: pill.w, height: Math.max(0, pill.h - pillInsetY * 2), transform: `translate(${pill.x}px, ${pill.y + pillInsetY}px)`, top: 0, left: 0 }}
        />
      )}
      {children}
    </div>
  );
};

/**
 * Global [💻 ديسكتوب | 📱 موبايل] switcher capsule (h-44px, rounded-full,
 * white, hairline border) with a solid charcoal sliding pill on the
 * active option. Labels collapse to icons below the sm breakpoint
 * (the compact mobile switcher). The parent owns the mode state and the
 * M keyboard shortcut; this is presentational.
 */
export const ModeSwitcher: React.FC<{
  mode: PreviewMode;
  onChange: (mode: PreviewMode) => void;
  desktopLabel: string;
  mobileLabel: string;
  isDarkMode?: boolean;
  compact?: boolean;
}> = ({ mode, onChange, desktopLabel, mobileLabel, isDarkMode, compact }) => {
  const options: Array<{ id: PreviewMode; label: string; icon: React.ReactNode }> = [
    {
      id: 'desktop',
      label: desktopLabel,
      icon: <Monitor className={compact ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} />,
    },
    {
      id: 'mobile',
      label: mobileLabel,
      icon: <Smartphone className={compact ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} />,
    },
  ];
  const activeIndex = mode === 'desktop' ? 0 : 1;
  return (
    <SlidingPillRow
      activeIndex={activeIndex}
      pillInsetY={4}
      pillClassName="rounded-full bg-[#141517] shadow-[0_4px_12px_-4px_rgba(20,21,23,0.5)]"
      // Module 7: frame wears the unified sketch family token
      // (.sketch-seg-frame — 1.75px ink, organic radius, 2px hard
      // shadow, same as .sketch-nav-ctrl); sliding pill unchanged.
      className={`sketch-seg-frame flex shrink-0 items-center ${compact ? 'p-0.5' : 'p-1'} ${
        isDarkMode ? 'bg-[#1C1C1C]' : 'bg-white'
      }`}
    >
      {options.map((opt, i) => {
        const isActive = opt.id === mode;
        return (
          <button
            key={opt.id}
            type="button"
            data-pill-idx={i}
            aria-pressed={isActive}
            onClick={() => onChange(opt.id)}
            title="M"
            className={`relative z-[1] flex min-w-11 items-center justify-center gap-1.5 rounded-full text-xs font-black whitespace-nowrap transition-colors duration-200 ${compact ? 'min-h-11 px-2' : 'min-h-11 px-2.5 sm:px-3.5'} ${
              isActive
                ? 'bg-[#141517] text-white'
                : isDarkMode
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-[#6F6E68] hover:text-[#141517]'
            }`}
          >
            {opt.icon}
            <span className="hidden sm:inline">{opt.label}</span>
          </button>
        );
      })}
    </SlidingPillRow>
  );
};
