// ---------------------------------------------------------------------------
// LayoutWireframe — small schematic diagrams of a storefront layout, drawn
// with plain divs (no external images). One diagram per layout preset
// (42) in the Studio layout chooser, plus a mini diagram per per-axis
// option value in the "customize structure" rows.
//
// HScrollRow — a horizontally scrollable / swipeable row: native touch
// swipe + mouse drag-to-scroll (pointer events, click suppressed after a
// real drag), scroll-snap on its children.
// ---------------------------------------------------------------------------

import React, { useRef } from 'react';
import type { LayoutAxes } from '../types';

// ---------------------------------------------------------------------------
// HScrollRow
// ---------------------------------------------------------------------------

export const HScrollRow: React.FC<{
  children: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}> = ({ children, className = '', ariaLabel }) => {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; scrollLeft: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  return (
    <div
      ref={ref}
      aria-label={ariaLabel}
      className={`flex gap-2 overflow-x-auto pb-1 snap-x snap-mandatory touch-pan-x select-none cursor-grab active:cursor-grabbing scrollbar-none [&>*]:snap-start [&>*]:shrink-0 ${className}`}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        drag.current = { startX: e.clientX, scrollLeft: ref.current?.scrollLeft ?? 0, moved: false };
        ref.current?.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || !ref.current) return;
        const dx = e.clientX - d.startX;
        if (Math.abs(dx) > 4) {
          d.moved = true;
          suppressClick.current = true;
        }
        if (d.moved) ref.current.scrollLeft = d.scrollLeft - dx;
      }}
      onPointerUp={() => {
        drag.current = null;
        window.setTimeout(() => { suppressClick.current = false; }, 0);
      }}
      onPointerCancel={() => {
        drag.current = null;
        window.setTimeout(() => { suppressClick.current = false; }, 0);
      }}
      onClickCapture={(e) => {
        if (suppressClick.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {children}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Wireframe pieces. Sizes are deliberately tiny and fixed (px) so the
// diagram reads at both preset-card size (h-24) and mini size (h-16);
// `compact` shrinks the fixed blocks for the minis.
// ---------------------------------------------------------------------------

type Scale = { header: number; hero: number; cat: number; foot: number; gap: number };
const FULL: Scale = { header: 14, hero: 30, cat: 12, foot: 14, gap: 3 };
const MINI: Scale = { header: 9, hero: 18, cat: 8, foot: 9, gap: 2 };

const line = 'rounded-[2px] bg-slate-400/80';
const chip = 'rounded-full bg-slate-300';
const sq = 'rounded-[2px] bg-slate-300';

const HeaderDiagram: React.FC<{ value: LayoutAxes['header']; s: Scale }> = ({ value, s }) => {
  const h = { height: s.header };
  const bar = 'w-full rounded-[3px] bg-slate-300 flex items-center px-1 gap-1';
  const logo = 'w-2 h-2 rounded-[2px] bg-slate-500 shrink-0';
  const nav = 'flex-1 flex items-center justify-center gap-1';
  const navLine = 'w-3 h-[3px] rounded-full bg-slate-400/80';
  const cart = 'w-2 h-2 rounded-full bg-slate-500 shrink-0';
  const burger = (
    <span className="flex flex-col gap-[2px] shrink-0">
      <span className="w-2.5 h-[2px] bg-slate-500 rounded-full" />
      <span className="w-2.5 h-[2px] bg-slate-500 rounded-full" />
      <span className="w-2.5 h-[2px] bg-slate-500 rounded-full" />
    </span>
  );
  switch (value) {
    case 'minimal':
      return <div className={bar} style={h}><span className="mx-auto flex items-center gap-1"><span className={logo} /><span className="w-5 h-[3px] rounded-full bg-slate-500" /></span></div>;
    case 'transparent':
      return <div className="w-full rounded-[3px] bg-slate-300/50 flex items-center px-1 gap-1" style={h}><span className={logo} /><span className={nav}><span className={navLine} /><span className={navLine} /></span><span className={cart} /></div>;
    case 'logo-only':
      return <div className={bar} style={h}><span className="mx-auto flex items-center gap-1"><span className={logo} /><span className="w-5 h-[3px] rounded-full bg-slate-500" /></span></div>;
    case 'hamburger':
      return <div className={bar} style={h}><span className={logo} /><span className={nav} /><span>{burger}</span></div>;
    case 'centered':
      return <div className={`${bar} flex-col !gap-[2px] justify-center`} style={{ height: s.header + 4 }}><span className="flex items-center gap-1"><span className={logo} /><span className="w-5 h-[3px] rounded-full bg-slate-500" /></span><span className="flex gap-1"><span className={navLine} /><span className={navLine} /><span className={navLine} /></span></div>;
    case 'split-nav':
      return <div className={bar} style={h}><span className={logo} /><span className={nav}><span className={navLine} /><span className={navLine} /></span><span className={cart} /></div>;
    case 'dark-bar':
      return <div className="w-full rounded-[3px] bg-slate-800 flex items-center px-1 gap-1" style={h}><span className="w-2 h-2 rounded-[2px] bg-white/80 shrink-0" /><span className="flex-1 flex items-center justify-center gap-1"><span className="w-3 h-[3px] rounded-full bg-white/60" /><span className="w-3 h-[3px] rounded-full bg-white/60" /></span><span className="w-2 h-2 rounded-full bg-white/80 shrink-0" /></div>;
    case 'compact':
      return <div className={bar} style={{ height: Math.max(8, s.header - 4) }}><span className={logo} /><span className={nav}><span className={navLine} /></span><span className={cart} /></div>;
    case 'announcement':
      return (
        <div className="w-full space-y-[2px]">
          <div className="w-full h-[5px] rounded-[2px] bg-slate-400/60" />
          <div className={bar} style={h}><span className={logo} /><span className={nav}><span className={navLine} /><span className={navLine} /></span><span className={cart} /></div>
        </div>
      );
    // Module 4 header styles (2026-12-13) — each thumbnail draws the
    // style's actual structure so the Studio picker is scannable.
    case 'apple-liquid-glass':
      return <div className="w-full flex items-center px-1" style={h}><div className="flex w-full items-center gap-1 rounded-full bg-slate-200/90 px-1.5 shadow-inner" style={{ height: Math.max(8, s.header - 3) }}><span className={logo} /><span className={nav}><span className={navLine} /><span className={navLine} /></span><span className={cart} /></div></div>;
    case 'split-dynamic-island':
      return <div className="w-full flex items-center gap-1" style={h}><span className="flex h-full items-center gap-1 rounded-full bg-slate-300 px-1"><span className={logo} /></span><span className="flex h-full flex-1 items-center justify-center gap-1 rounded-full bg-slate-300"><span className={navLine} /><span className={navLine} /></span><span className="flex h-full items-center rounded-full bg-slate-300 px-1"><span className={cart} /></span></div>;
    case 'frosted-edge-glass':
      return <div className="w-full rounded-[1px] bg-slate-200/70 border-b border-white flex items-center px-1 gap-1" style={h}><span className={logo} /><span className={nav}><span className={navLine} /><span className={navLine} /><span className={navLine} /></span><span className={cart} /></div>;
    case 'obsidian-floating-bar':
      return <div className="w-full flex items-center px-1" style={h}><div className="flex w-full items-center gap-1 rounded-[5px] bg-slate-900 px-1.5" style={{ height: Math.max(8, s.header - 3) }}><span className="w-2 h-2 rounded-[2px] bg-white/85 shrink-0" /><span className="flex-1 flex items-center justify-center gap-1"><span className="w-3 h-[3px] rounded-full bg-white/60" /><span className="w-3 h-[3px] rounded-full bg-white/60" /></span><span className="w-2 h-2 rounded-full bg-white/85 shrink-0" /></div></div>;
    case 'luxury-centered-editorial':
      return <div className="w-full border-y-2 border-double border-slate-500 bg-slate-100 flex items-center px-1 gap-1" style={h}><span className="flex gap-1"><span className={navLine} /><span className={navLine} /></span><span className="mx-auto flex items-center gap-1"><span className={logo} /><span className="w-6 h-[3px] rounded-full bg-slate-600" /></span><span className={cart} /></div>;
    case 'announcement-ticker-glass':
      return (
        <div className="w-full space-y-[2px]">
          <div className="w-full h-[5px] rounded-[2px] bg-slate-500 flex items-center gap-1 overflow-hidden px-1"><span className="w-4 h-[2px] rounded-full bg-white/85" /><span className="w-4 h-[2px] rounded-full bg-white/85" /><span className="w-4 h-[2px] rounded-full bg-white/85" /></div>
          <div className="w-full rounded-[1px] bg-slate-200/70 border-b border-white flex items-center px-1 gap-1" style={h}><span className={logo} /><span className={nav}><span className={navLine} /><span className={navLine} /></span><span className={cart} /></div>
        </div>
      );
    case 'command-search-header':
      return <div className={bar} style={h}><span className={logo} /><span className="flex-1 flex items-center gap-1 rounded-full bg-white border border-slate-400/70 px-1.5" style={{ height: Math.max(7, s.header - 5) }}><span className="w-1.5 h-1.5 rounded-full border border-slate-500 shrink-0" /><span className="w-6 h-[2px] rounded-full bg-slate-400" /></span><span className={cart} /></div>;
    case 'broadsheet-ink-masthead':
      return <div className="w-full border-b-2 border-t-4 border-double border-slate-700 bg-slate-50 flex items-center px-1 gap-1" style={h}><span className="w-4 h-[2px] rounded-full bg-slate-400" /><span className="mx-auto w-8 h-[4px] rounded-full bg-slate-700" /><span className={cart} /></div>;
    case 'transparent-overlay-hero':
      return <div className="w-full rounded-[3px] bg-gradient-to-b from-slate-400/60 to-transparent flex items-center px-1 gap-1" style={h}><span className="w-2 h-2 rounded-[2px] bg-white shrink-0" /><span className="flex-1 flex items-center justify-center gap-1"><span className="w-3 h-[3px] rounded-full bg-white/85" /><span className="w-3 h-[3px] rounded-full bg-white/85" /></span><span className="w-2 h-2 rounded-full bg-white shrink-0" /></div>;
    case 'minimal-corner-docks':
      return <div className="w-full flex items-center justify-between" style={h}><span className="flex h-full items-center gap-1 rounded-[4px] bg-slate-300 px-1"><span className={logo} /><span className="w-4 h-[3px] rounded-full bg-slate-500" /></span><span className="flex h-full items-center gap-1 rounded-[4px] bg-slate-300 px-1"><span className={cart} /></span></div>;
    case 'standard':
    default:
      return <div className={bar} style={h}><span className={logo} /><span className={nav}><span className={navLine} /><span className={navLine} /><span className={navLine} /></span><span className={cart} /></div>;
  }
};

const HeroDiagram: React.FC<{ value: LayoutAxes['hero']; s: Scale }> = ({ value, s }) => {
  const block = 'w-full rounded-[3px] bg-slate-300 relative overflow-hidden flex flex-col items-center justify-center gap-1';
  const dots = (
    <span className="absolute bottom-[3px] left-1/2 -translate-x-1/2 flex gap-[2px]">
      <span className="w-[3px] h-[3px] rounded-full bg-slate-600" />
      <span className="w-[3px] h-[3px] rounded-full bg-white/80" />
      <span className="w-[3px] h-[3px] rounded-full bg-white/80" />
    </span>
  );
  const title = <span className="w-8 h-[3px] rounded-full bg-slate-500" />;
  const sub = <span className="w-5 h-[2px] rounded-full bg-slate-400/80" />;
  switch (value) {
    case 'none':
      return null;
    case 'banner':
      return <div className={block} style={{ height: Math.max(12, s.hero - 12) }}>{title}</div>;
    case 'full-bleed':
      return <div className={block} style={{ height: s.hero + 10 }}>{title}{sub}{dots}</div>;
    case 'split':
      return (
        <div className="w-full flex gap-[3px]" style={{ height: s.hero }}>
          <div className="flex-1 rounded-[3px] bg-slate-300 flex flex-col items-start justify-center gap-1 p-1">{title}{sub}</div>
          <div className="flex-1 rounded-[3px] bg-slate-400/70" />
        </div>
      );
    case 'split-reverse':
      return (
        <div className="w-full flex gap-[3px]" style={{ height: s.hero }}>
          <div className="flex-1 rounded-[3px] bg-slate-400/70" />
          <div className="flex-1 rounded-[3px] bg-slate-300 flex flex-col items-start justify-center gap-1 p-1">{title}{sub}</div>
        </div>
      );
    case 'dark':
      return <div className="w-full rounded-[3px] bg-slate-800 relative overflow-hidden flex flex-col items-center justify-center gap-1" style={{ height: s.hero }}><span className="w-8 h-[3px] rounded-full bg-white/80" /><span className="w-5 h-[2px] rounded-full bg-white/50" /></div>;
    case 'minimal-text':
      return <div className="w-full flex flex-col items-center justify-center gap-1 py-[2px]">{title}{sub}</div>;
    case 'countdown':
      return (
        <div className={block} style={{ height: s.hero }}>
          {title}
          <span className="flex gap-[2px]">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="w-3 h-3 rounded-[2px] bg-white/80" />
            ))}
          </span>
        </div>
      );
    case 'gradient':
      return <div className="w-full rounded-[3px] bg-gradient-to-l from-slate-400 to-slate-200 flex flex-col items-center justify-center gap-1" style={{ height: s.hero }}>{title}{sub}</div>;
    case 'slider':
    default:
      return <div className={block} style={{ height: s.hero }}>{title}{sub}{dots}</div>;
  }
};

const CategoriesDiagram: React.FC<{ value: LayoutAxes['categories']; s: Scale; accent: string }> = ({ value, s, accent }) => {
  const h = { height: s.cat };
  switch (value) {
    case 'text-links':
      return <div className="w-full flex items-center justify-center gap-2" style={h}><span className={`w-4 h-[3px] ${line}`} /><span className={`w-4 h-[3px] ${line}`} /><span className={`w-4 h-[3px] ${line}`} /></div>;
    case 'tiles':
      return <div className="w-full grid grid-cols-3 gap-[3px]" style={h}><span className={sq} /><span className={sq} /><span className={sq} /></div>;
    case 'tabs':
      return <div className="w-full flex items-end gap-[3px]" style={h}><span className="flex-1 h-full rounded-t-[3px]" style={{ backgroundColor: accent }} /><span className={`flex-1 h-full rounded-t-[3px] ${sq}`} /><span className={`flex-1 h-full rounded-t-[3px] ${sq}`} /></div>;
    case 'select':
      return <div className="w-full rounded-[3px] border border-slate-400/70 flex items-center justify-between px-1" style={h}><span className="w-6 h-[3px] rounded-full bg-slate-400/80" /><span className="text-[6px] text-slate-500 leading-none">▾</span></div>;
    case 'list':
      return <div className="w-full flex flex-col justify-center gap-[3px] px-1" style={h}><span className={`w-3/4 h-[3px] ${line}`} /><span className={`w-1/2 h-[3px] ${line}`} /></div>;
    case 'circles':
      return <div className="w-full flex items-center justify-center gap-2" style={h}><span className="w-3 h-3 rounded-full bg-slate-300" /><span className="w-3 h-3 rounded-full bg-slate-300" /><span className="w-3 h-3 rounded-full bg-slate-300" /></div>;
    case 'chips-outline':
      return <div className="w-full flex items-center justify-center gap-1.5" style={h}><span className="px-1.5 py-[1px] rounded-full border border-slate-400/80 text-[5px] leading-none text-slate-500">•</span><span className="px-1.5 py-[1px] rounded-full border border-slate-400/80 text-[5px] leading-none text-slate-500">•</span><span className="px-1.5 py-[1px] rounded-full border border-slate-400/80 text-[5px] leading-none text-slate-500">•</span></div>;
    case 'scroll-cards':
      return <div className="w-full flex gap-[3px]" style={h}><span className={`flex-1 ${sq}`} /><span className={`flex-1 ${sq}`} /></div>;
    case 'vertical':
      return <div className="w-full flex gap-[3px]" style={h}><span className="w-5 flex flex-col gap-[2px] justify-center"><span className={`w-full h-[2px] ${line}`} /><span className={`w-3/4 h-[2px] ${line}`} /><span className={`w-full h-[2px] ${line}`} /></span><span className={`flex-1 ${sq} opacity-60`} /></div>;
    case 'pills':
    default:
      return <div className="w-full flex items-center gap-1" style={h}><span className={`px-2 h-full ${chip}`} style={{ backgroundColor: accent, opacity: 0.85 }} /><span className={`px-2 h-full ${chip}`} /><span className={`px-2 h-full ${chip}`} /><span className={`px-2 h-full ${chip}`} /></div>;
  }
};

const ProductsDiagram: React.FC<{ value: LayoutAxes['products']; s: Scale }> = ({ value }) => {
  switch (value) {
    case 'grid-3':
      return <div className="w-full flex-1 min-h-[14px] grid grid-cols-3 gap-[3px]"><span className={sq} /><span className={sq} /><span className={sq} /><span className={sq} /><span className={sq} /><span className={sq} /></div>;
    case 'grid-4':
      return <div className="w-full flex-1 min-h-[14px] grid grid-cols-4 gap-[2px]">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (<span key={i} className={sq} />))}</div>;
    case 'large-cards':
      return <div className="w-full flex-1 min-h-[14px] flex flex-col gap-[3px]"><span className={`flex-1 ${sq}`} /><span className={`flex-1 ${sq}`} /></div>;
    case 'rows':
      return (
        <div className="w-full flex-1 min-h-[14px] flex flex-col gap-[3px]">
          {[0, 1].map((i) => (
            <span key={i} className="flex-1 flex gap-[3px]"><span className={`w-1/4 ${sq}`} /><span className={`w-1/4 ${sq}`} /><span className={`w-1/4 ${sq}`} /><span className={`w-1/4 ${sq}`} /></span>
          ))}
        </div>
      );
    case 'menu-list':
      return (
        <div className="w-full flex-1 min-h-[14px] flex flex-col justify-center gap-[4px] px-[2px]">
          {[0, 1, 2].map((i) => (
            <span key={i} className="flex items-center gap-1"><span className="w-3 h-3 rounded-[2px] bg-slate-300 shrink-0" /><span className={`flex-1 h-[3px] ${line}`} /><span className="w-4 h-[3px] rounded-full bg-slate-400/80" /></span>
          ))}
        </div>
      );
    case 'gallery':
      return (
        <div className="w-full flex-1 min-h-[14px] grid grid-cols-3 grid-rows-2 gap-[3px]">
          <span className={`row-span-2 ${sq}`} /><span className={sq} /><span className={sq} /><span className={sq} /><span className={sq} />
        </div>
      );
    case 'carousel':
      return <div className="w-full flex-1 min-h-[14px] flex gap-[3px]"><span className={`w-3/5 ${sq}`} /><span className={`flex-1 ${sq} opacity-70`} /></div>;
    case 'compact-rows':
      return (
        <div className="w-full flex-1 min-h-[14px] flex flex-col justify-center gap-[3px]">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-[2px] bg-slate-300 shrink-0" /><span className={`flex-1 h-[2px] ${line}`} /></span>
          ))}
        </div>
      );
    case 'masonry':
      return (
        <div className="w-full flex-1 min-h-[14px] flex gap-[3px]">
          <span className="flex-1 flex flex-col gap-[3px]"><span className={`h-3/5 ${sq}`} /><span className={`flex-1 ${sq}`} /></span>
          <span className="flex-1 flex flex-col gap-[3px]"><span className={`flex-1 ${sq}`} /><span className={`h-3/5 ${sq}`} /></span>
        </div>
      );
    case 'grid-2':
    default:
      return <div className="w-full flex-1 min-h-[14px] grid grid-cols-2 gap-[3px]"><span className={sq} /><span className={sq} /><span className={sq} /><span className={sq} /></div>;
  }
};

const FooterDiagram: React.FC<{ value: LayoutAxes['footer']; s: Scale; accent: string }> = ({ value, s, accent }) => {
  const h = { height: s.foot };
  switch (value) {
    case 'trust':
      return <div className="w-full flex items-center justify-center gap-2 rounded-[3px] bg-slate-200/80" style={h}><span className="w-2.5 h-2.5 rounded-full bg-slate-400/70" /><span className="w-2.5 h-2.5 rounded-full bg-slate-400/70" /><span className="w-2.5 h-2.5 rounded-full bg-slate-400/70" /></div>;
    case 'minimal':
      return <div className="w-full flex items-center justify-center rounded-[3px] bg-slate-200/80" style={h}><span className="w-8 h-[3px] rounded-full bg-slate-400/80" /></div>;
    case 'wordmark':
      return <div className="w-full flex items-center justify-center rounded-[3px] bg-slate-200/80" style={h}><span className="w-10 h-[4px] rounded-full bg-slate-500" /></div>;
    case 'links-columns':
      return (
        <div className="w-full grid grid-cols-3 gap-2 rounded-[3px] bg-slate-200/80 px-2 py-[2px]" style={h}>
          {[0, 1, 2].map((i) => (
            <span key={i} className="flex flex-col gap-[2px]"><span className={`w-full h-[2px] ${line}`} /><span className={`w-3/4 h-[2px] ${line}`} /></span>
          ))}
        </div>
      );
    case 'social':
      return <div className="w-full flex items-center justify-center gap-1.5 rounded-[3px] bg-slate-200/80" style={h}><span className="w-2.5 h-2.5 rounded-full border border-slate-400" /><span className="w-2.5 h-2.5 rounded-full border border-slate-400" /><span className="w-2.5 h-2.5 rounded-full border border-slate-400" /></div>;
    case 'payment':
      return <div className="w-full flex items-center justify-center gap-1 rounded-[3px] bg-slate-200/80" style={h}><span className="w-4 h-2 rounded-[1px] bg-slate-400/70" /><span className="w-4 h-2 rounded-[1px] bg-slate-400/70" /><span className="w-4 h-2 rounded-[1px] bg-slate-400/70" /></div>;
    case 'big-cta':
      return <div className="w-full flex items-center justify-center rounded-[3px]" style={{ ...h, backgroundColor: accent }}><span className="w-8 h-[3px] rounded-full bg-white/90" /></div>;
    case 'contact':
      return <div className="w-full flex items-center gap-1.5 rounded-[3px] bg-slate-200/80 px-1.5" style={h}><span className="w-4 h-4 rounded-[2px] bg-slate-300 shrink-0" /><span className="flex-1 flex flex-col gap-[2px]"><span className={`w-3/4 h-[2px] ${line}`} /><span className={`w-1/2 h-[2px] ${line}`} /></span></div>;
    case 'dark':
      return <div className="w-full flex items-center justify-center gap-2 rounded-[3px] bg-slate-800" style={h}><span className="w-6 h-[3px] rounded-full bg-white/70" /><span className="w-6 h-[3px] rounded-full bg-white/40" /></div>;
    case 'newsletter':
      // Legacy footer style: brand + links (subscribe form removed).
      return <div className="w-full flex flex-col items-center justify-center gap-[3px] rounded-[3px] bg-slate-200/80" style={h}><span className="w-10 h-[4px] rounded-full bg-slate-500" /><span className="flex gap-1"><span className="w-4 h-[2px] rounded-full bg-slate-400/80" /><span className="w-4 h-[2px] rounded-full bg-slate-400/80" /><span className="w-4 h-[2px] rounded-full bg-slate-400/80" /></span></div>;
    default:
      return <div className="w-full flex items-center justify-center rounded-[3px] bg-slate-200/80" style={h}><span className="w-8 h-[3px] rounded-full bg-slate-400/80" /></div>;
  }
};

const CartDiagram: React.FC<{ value: LayoutAxes['cart']; accent: string }> = ({ value, accent }) => {
  // Phase 5 Module 1: every cart value has its OWN wireframe — the
  // audit found 'floating'/'floating-pill' (and 'sticky-bar' /
  // 'mini-bar' / 'checkout-bar') sharing one diagram, so the two tiles
  // were indistinguishable in every respect. Each case below draws the
  // BottomBarSystem style that value renders (see
  // BOTTOM_BAR_STYLE_FOR_CART).
  switch (value) {
    case 'floating':
      // FloatingStoreCart pill (Module 2): a single dot, bottom-end.
      return <span className="absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full shadow" style={{ backgroundColor: accent }} aria-hidden="true" />;
    case 'floating-pill':
      // split-dynamic-island: wide nav capsule + detached accent cart capsule.
      return (
        <div className="flex h-[10px] items-center gap-1">
          <span className="h-full flex-1 rounded-full bg-slate-300" />
          <span className="h-full w-8 rounded-full shadow" style={{ backgroundColor: accent }} />
        </div>
      );
    case 'center-fab':
      // center-fab-dock: raised centre cart button.
      return <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full shadow" style={{ backgroundColor: accent }} aria-hidden="true" />;
    case 'drawer':
      // curved-cradle-dock: full-width bar with a centre dip + cart dot.
      return (
        <div className="relative h-[12px] w-full rounded-[3px] bg-slate-300">
          <span className="absolute left-1/2 top-0 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow" style={{ backgroundColor: accent }} />
        </div>
      );
    case 'bottom-nav':
      // apple-liquid-glass: detached frosted pill with 4 tab dots.
      return (
        <div className="mx-auto flex h-[10px] w-4/5 items-center justify-around rounded-full bg-slate-300 px-1">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="w-2 h-2 rounded-[2px] bg-slate-500/70" />
          ))}
        </div>
      );
    case 'sticky-bar':
      // checkout-command-bar: full-width dock, dominant accent CTA.
      return (
        <div className="flex h-[10px] w-full items-center justify-between rounded-[3px] bg-slate-200 px-1.5">
          <span className="h-[3px] w-3 rounded-full bg-slate-400/80" />
          <span className="h-[6px] w-10 rounded-full" style={{ backgroundColor: accent }} />
        </div>
      );
    case 'mini-bar':
      // minimal-gesture-strip: compact centred pill, icons only.
      return (
        <div className="flex w-full items-center justify-center">
          <span className="flex h-[10px] w-16 items-center justify-center gap-[3px] rounded-full bg-slate-300">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="h-1.5 w-1.5 rounded-full bg-slate-500/70" />
            ))}
          </span>
        </div>
      );
    case 'checkout-bar':
      // dark-obsidian-pill: dark pill, white micro-dots.
      return (
        <div className="flex h-[10px] w-full items-center justify-around rounded-full bg-slate-800 px-2">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="h-1.5 w-1.5 rounded-full bg-white/70" />
          ))}
        </div>
      );
    case 'top-bar':
      // editorial-ink-rule: flush bar, hairline top rule + accent underline.
      return (
        <div className="flex h-[10px] w-full items-start justify-center border-t-2 border-slate-500 bg-slate-100">
          <span className="h-[2px] w-6 rounded-full" style={{ backgroundColor: accent }} />
        </div>
      );
    case 'header-only':
      // frosted-edge-sheet: edge-to-edge translucent bar with sheen.
      return (
        <div className="flex h-[10px] w-full items-center justify-around rounded-[2px] border-t border-white bg-slate-200/90 px-1">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="h-2 w-2 rounded-[2px] bg-slate-400/70" />
          ))}
        </div>
      );
    default:
      return null;
  }
};

// ---------------------------------------------------------------------------
// LayoutWireframe — one diagram per preset (42), driven by its axes.
// AxisWireframe — mini diagram for one axis value: the store's current
// axes with that single value applied, so the merchant sees the result.
// ---------------------------------------------------------------------------

export const LayoutWireframe: React.FC<{
  axes: LayoutAxes;
  accent?: string;
  compact?: boolean;
  className?: string;
}> = ({ axes, accent = '#D9722B', compact = false, className = '' }) => {
  const s = compact ? MINI : FULL;
  return (
    <div
      aria-hidden="true"
      className={`relative w-full rounded-lg border border-black/15 bg-white overflow-hidden flex flex-col p-[3px] ${className}`}
      style={{ gap: s.gap }}
    >
      <HeaderDiagram value={axes.header} s={s} />
      <HeroDiagram value={axes.hero} s={s} />
      <CategoriesDiagram value={axes.categories} s={s} accent={accent} />
      <ProductsDiagram value={axes.products} s={s} />
      <FooterDiagram value={axes.footer} s={s} accent={accent} />
      {/* Phase 5 Module 1: every cart value renders its bottom chrome
          in-flow at the bottom (top-bar / drawer / header-only included
          — they are bottom-bar styles now, see BottomBarSystem); only
          the floating pill and the centre FAB stay absolute overlays. */}
      {(axes.cart === 'floating' || axes.cart === 'center-fab') && (
        <CartDiagram value={axes.cart} accent={accent} />
      )}
      {axes.cart !== 'floating' && axes.cart !== 'center-fab' && (
        <CartDiagram value={axes.cart} accent={accent} />
      )}
    </div>
  );
};

export const AxisWireframe: React.FC<{
  axis: keyof LayoutAxes;
  value: string;
  baseAxes: LayoutAxes;
  accent?: string;
}> = ({ axis, value, baseAxes, accent }) => (
  <LayoutWireframe compact axes={{ ...baseAxes, [axis]: value } as LayoutAxes} accent={accent} className="h-16" />
);
