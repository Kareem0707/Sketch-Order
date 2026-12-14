// ---------------------------------------------------------------------------
// StorefrontHeader — Phase 5 Module 3: the storefront top header system.
//
// Four selectable presets (headerPresetForAxis maps the 10 header-axis
// values onto them):
//   minimal-glass       <- minimal, compact, hamburger
//   editorial-centered  <- centered, logo-only
//   ecommerce-search    <- standard, split-nav, announcement
//   luxury-transparent  <- transparent, dark-bar (dark glass; the mini's
//                          transparent hero overlay already carries the
//                          store name over the image, so MiniHeader keeps
//                          returning null for transparent — see
//                          templateCardComposition.tsx)
//
// Desktop (>=1024px viewport, or >=64rem @container width in the mini):
// h-[68px], sticky top-0 z-40, NEVER a lonely mobile hamburger — a full
// 3-zone navbar (brand | real nav links الرئيسية/المنتجات/العروض + top 3
// categories | search trigger 'ابحث في المتجر... ⌘K' + cart pill
// 'السلة [2]' + optional WhatsApp icon). An optional slim announcement
// bar (h-9) sits in normal flow ABOVE the navbar, zero overlap.
// Mobile (<1024px / <64rem container): h-[46px] py-0, sticky top-0 z-40,
// px-3.5, bg --store-nav-bg/92 blur-xl border-b; menu trigger 36px +
// logo/name text-[15px] extrabold truncate max-w-[165px] on one side,
// 36px search icon + compact cart pill (🛍 2, live badge) on the other.
// The category pills strip lives BELOW the hero, never flush against
// the status bar — see StorefrontCategoryStrip (used by the live store's
// pills axis) and the tabs sticky contract in FullPageStoreStudio /
// TenantLiveStore (header sticky + tabs sticky-below-header, measured
// from the rendered header; transparent headers let the tabs carry the
// brand instead).
//
// mode 'viewport' uses lg: breakpoints (live store); mode 'container'
// uses @[64rem] container queries (mini storefront, whose root is a
// @container — a 390px phone renders the same at a 1440 viewport as
// at a 390 viewport). No new CSS: 100% --store-* theme-adaptive via
// props. Live cart counts use @number-flow/react.
// ---------------------------------------------------------------------------

import React, { useEffect, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { Menu, MessageCircle, Search, ShoppingBag } from 'lucide-react';
import { useLanguage } from '../../i18n';
import type { HeaderAxis } from '../../types';
import { isHeaderStyle, type HeaderStyle } from '../sectionVariants';

/** #rrggbb -> rgba() with the given alpha (falls back to the raw value
 *  for non-hex colours). Local copy — do NOT import withAlpha from
 *  templateCardComposition here, it would be a circular import
 *  (that file imports this header). */
const hexA = (hex: string, alpha: number): string => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

export type StorefrontHeaderPreset =
  | 'minimal-glass'
  | 'editorial-centered'
  | 'ecommerce-search'
  | 'luxury-transparent'
  // Module 4 header styles (2026-12-13) — the axis value IS the preset.
  | HeaderStyle;

/** Map a header-axis value onto its rendering preset. Module 4 styles
 *  render as themselves; legacy values (old stored configs) keep the
 *  four Phase 5 presets exactly as before. */
export function headerPresetForAxis(header: HeaderAxis): StorefrontHeaderPreset {
  if (isHeaderStyle(header)) return header;
  switch (header) {
    case 'centered':
    case 'logo-only':
      return 'editorial-centered';
    case 'standard':
    case 'split-nav':
    case 'announcement':
      return 'ecommerce-search';
    case 'transparent':
    case 'dark-bar':
      return 'luxury-transparent';
    case 'minimal':
    case 'compact':
    case 'hamburger':
    default:
      return 'minimal-glass';
  }
}

export interface StorefrontHeaderProps {
  preset: StorefrontHeaderPreset;
  /** 'viewport' = lg: breakpoints (live store); 'container' = @[64rem]
   *  container queries (mini storefront). */
  mode?: 'viewport' | 'container';
  /** Force the mobile or desktop bar regardless of width — Studio
   *  phone frame (narrow frame, wide viewport) forces 'mobile'. */
  forceBreakpoint?: 'mobile' | 'desktop';
  storeName: string;
  tagline?: string;
  logoUrl?: string | null;
  categories: string[];
  activeCategory?: string;
  navItems: { id: string; label: string }[];
  activeNav?: string;
  onNavigate?: (id: string) => void;
  onCategory?: (c: string) => void;
  onOpenCart?: () => void;
  onSearch?: () => void;
  onMenu?: () => void;
  cartCount: number;
  cartTotal?: number;
  currency?: string;
  /** Slim announcement bar above the navbar (normal flow, h-9). */
  announcement?: string | null;
  whatsappUrl?: string | null;
  accent: string;
  onAccent: string;
  cardBg: string;
  textColor: string;
  sticky?: boolean;
  /** Fully opaque bar (no glass translucency) — Studio live preview,
   *  where content scrolling under the sticky navbar must not ghost
   *  through beneath the preview back bar. Live store keeps glass. */
  opaque?: boolean;
  className?: string;
}

const buzz = () => {
  try {
    navigator.vibrate?.(10);
  } catch {
    /* haptics unavailable — ignore */
  }
};

export const StorefrontHeader: React.FC<StorefrontHeaderProps> = ({
  preset,
  mode = 'viewport',
  forceBreakpoint,
  storeName,
  tagline: _tagline, // M2: never crammed into the 68px bar
  logoUrl,
  categories: _categories, // M2: strip under hero owns categories
  activeCategory,
  navItems,
  activeNav,
  onNavigate,
  onCategory,
  onOpenCart,
  onSearch,
  onMenu,
  cartCount,
  cartTotal,
  currency = 'ج.م',
  announcement,
  whatsappUrl,
  accent,
  onAccent,
  cardBg,
  textColor,
  sticky = true,
  opaque = false,
  className = '',
}) => {
  const { t } = useLanguage();
  // 'viewport' mode ALSO carries the @[64rem] container equivalents:
  // Tailwind emits @container rules after @media rules, so when a
  // @container ancestor exists (Studio live-preview desktop miniature
  // on a phone, any framed render) the FRAME width decides and the
  // hamburger bar can never leak into a desktop preview; with no
  // container ancestor (live store) the @[] classes are inert and lg:
  // decides exactly as before.
  const desktopShow =
    forceBreakpoint === 'desktop' ? 'flex' : forceBreakpoint === 'mobile' ? 'hidden' : mode === 'viewport' ? 'hidden lg:flex @[64rem]:flex @max-[64rem]:hidden' : 'hidden @[64rem]:flex';
  const bandPad = mode === 'viewport' ? 'px-6 lg:px-8 @[64rem]:px-8' : 'px-6 @[64rem]:px-8';
  const mobileShow =
    forceBreakpoint === 'mobile' ? 'flex' : forceBreakpoint === 'desktop' ? 'hidden' : mode === 'viewport' ? 'flex lg:hidden @[64rem]:hidden @max-[64rem]:flex' : 'flex @[64rem]:hidden';
  const stickyCls = sticky ? 'sticky top-0 z-40' : 'relative z-40';
  const isDarkPreset = preset === 'luxury-transparent' || preset === 'obsidian-floating-bar';
  // transparent-overlay-hero: clear over the hero, frosted glass once
  // scrolled past 40px. Capture-phase listener catches the Studio
  // frame / modal scroller as well as window scroll.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (preset !== 'transparent-overlay-hero') return;
    const onScroll = (e: Event) => {
      const t = e.target as HTMLElement | Document;
      const y = t instanceof Document ? window.scrollY : (t.scrollTop ?? 0);
      setScrolled(y > 40);
    };
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [preset]);
  // Luxury-transparent is a dark glass bar (white text); every other
  // preset rides the store's own card bg at 92% + blur.
  const barText = isDarkPreset ? '#FFFFFF' : textColor;
  const barStyle: React.CSSProperties = opaque
    ? { backgroundColor: isDarkPreset ? '#111111' : cardBg, color: barText }
    : isDarkPreset
      ? { backgroundColor: 'rgba(17,17,17,0.92)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', color: '#FFFFFF' }
      : { backgroundColor: hexA(cardBg, 0.92), backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', color: textColor };
  const brand = (size: 'mobile' | 'desktop') => (
    <span className={`flex min-w-0 items-center gap-2 ${size === 'desktop' ? 'max-w-[280px]' : ''}`}>
      {logoUrl ? (
        <img
          src={logoUrl}
          alt=""
          className={`${size === 'mobile' ? 'h-8 w-8' : 'h-9 w-9'} shrink-0 rounded-full border object-cover`}
          style={{ borderColor: isDarkPreset ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.15)' }}
        />
      ) : (
        <span
          className={`${size === 'mobile' ? 'h-8 w-8 text-[13px]' : 'h-9 w-9 text-sm'} flex shrink-0 items-center justify-center rounded-full font-black`}
          style={{ backgroundColor: accent, color: onAccent }}
        >
          {storeName.trim().charAt(0) || '•'}
        </span>
      )}
      <span className="min-w-0">
        <span
          data-store-name=""
          className={`block truncate font-black leading-tight ${size === 'mobile' ? 'min-w-0 max-w-[200px] text-[15px]' : 'max-w-[220px] text-xl'}`}
          style={{ color: barText }}
        >
          <bdi>{storeName}</bdi>
        </span>
      </span>
    </span>
  );
  const navLinks = (count?: number) => {
    // M2 (Worker D): ONE nav — page links only. Categories render once,
    // in the strip under the hero; repeating them here was the duplicate
    // secondary nav (Naseem repro).
    const pages = navItems.slice(0, 3);
    const items: { id: string; label: string; kind: 'page' | 'cat' }[] =
      pages.map((p) => ({ ...p, kind: 'page' as const })).slice(0, count ?? 3);
    return (
      <span className="flex min-w-0 items-center justify-center gap-5">
        {items.map((it) => {
          const active = it.kind === 'page' ? activeNav === it.id : activeCategory === it.label;
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => {
                buzz();
                if (it.kind === 'page') onNavigate?.(it.id);
                else onCategory?.(it.label);
              }}
              aria-current={active ? 'page' : undefined}
              className="relative shrink-0 whitespace-nowrap text-sm font-semibold"
              style={{ color: active ? accent : barText, opacity: active ? 1 : 0.8 }}
            >
              {it.label}
              {active && (
                <span
                  className="absolute -bottom-1.5 start-0 h-[2.5px] w-full rounded-full"
                  style={{ backgroundColor: accent }}
                />
              )}
            </button>
          );
        })}
      </span>
    );
  };
  const searchTrigger = (size: 'mobile' | 'desktop') =>
    size === 'desktop' && (preset === 'ecommerce-search' || preset === 'command-search-header') ? (
      <button
        type="button"
        onClick={() => {
          buzz();
          onSearch?.();
        }}
        className={`flex h-10 w-full items-center gap-2 rounded-full border px-3.5 text-xs font-bold ${preset === 'command-search-header' ? 'max-w-[520px] h-11 text-[13px] shadow-[0_8px_24px_-12px_rgba(0,0,0,0.35)]' : 'max-w-[240px]'}`}
        style={{
          borderColor: isDarkPreset ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.15)',
          color: barText,
          backgroundColor: isDarkPreset ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)',
        }}
      >
        <Search className="h-4 w-4 shrink-0 opacity-60" />
        <span className="flex-1 truncate text-start opacity-70">{t('storefrontHeader.search')}</span>
        <kbd
          className="shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-black"
          style={{ borderColor: isDarkPreset ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.15)' }}
          dir="ltr"
        >
          ⌘K
        </kbd>
      </button>
    ) : (
      <button
        type="button"
        onClick={() => {
          buzz();
          onSearch?.();
        }}
        aria-label={t('storefrontHeader.search')}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        style={{ color: barText, opacity: 0.85 }}
      >
        <Search className="h-5 w-5" strokeWidth={1.75} />
      </button>
    );
  const cartPill = (size: 'mobile' | 'desktop') => (
    <button
      type="button"
      onClick={() => {
        buzz();
        onOpenCart?.();
      }}
      aria-label={t('studio.027')}
      className={`relative flex shrink-0 items-center justify-center gap-1.5 rounded-full font-black ${
        size === 'mobile' ? 'h-[34px] px-2.5 text-[12px]' : 'h-10 px-4 text-[13px]'
      }`}
      style={{ backgroundColor: accent, color: onAccent, boxShadow: '0 4px 14px rgba(0,0,0,0.18)' }}
    >
      <ShoppingBag className={size === 'mobile' ? 'h-4 w-4' : 'h-5 w-5'} />
      {size === 'desktop' && <span>{t('studio.027')}</span>}
      <span data-fx-badge className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white/25 px-1 text-[11px] font-black">
        <NumberFlow value={cartCount} />
      </span>
      {size === 'desktop' && cartTotal !== undefined && (
        <span className="whitespace-nowrap text-[12px] font-black tabular-nums" dir="ltr">
          <NumberFlow value={cartTotal} locales="en-US" format={{ useGrouping: true }} />
          {` ${currency}`}
        </span>
      )}
    </button>
  );

  // ---------------------------------------------------------------------
  // Module 4 header styles (2026-12-13). Each style is structurally
  // distinct on desktop AND mobile; heights stay in the established
  // slots (desktop 68px, mobile 46px bar) so sticky/tab offsets hold.
  // Only announcement-ticker-glass renders an announcement (the ticker);
  // every other style suppresses the strip — no duplicate شريط إعلان.
  // ---------------------------------------------------------------------
  const menuBtn = (
    <button
      type="button"
      onClick={() => { buzz(); onMenu?.(); }}
      aria-label={t('storeLayout.menu')}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
      style={{ color: barText }}
    >
      <Menu className="h-5 w-5" strokeWidth={2} />
    </button>
  );
  const waBtn = whatsappUrl ? (
    <a href={whatsappUrl} target="_blank" rel="noreferrer" aria-label="WhatsApp"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ color: barText, opacity: 0.85 }}>
      <MessageCircle className="h-5 w-5" />
    </a>
  ) : null;
  const glassStyle: React.CSSProperties = opaque
    ? { backgroundColor: cardBg, color: textColor }
    : { backgroundColor: hexA(cardBg, 0.72), backdropFilter: 'blur(22px) saturate(1.6)', WebkitBackdropFilter: 'blur(22px) saturate(1.6)', color: textColor };
  const obsidianStyle: React.CSSProperties = {
    backgroundColor: opaque ? '#0B0B0F' : 'rgba(11,11,15,0.94)',
    backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)', color: '#FFFFFF',
  };
  const tickerText = announcement || _tagline || storeName;
  const ticker = preset === 'announcement-ticker-glass' ? (
    <div className="relative h-8 overflow-hidden" style={{ backgroundColor: accent, color: onAccent }} data-header-ticker>
      <div className="header-ticker-track flex h-full w-max items-center gap-10 whitespace-nowrap text-[11px] font-black">
        {[0, 1].map((half) => (
          <span key={half} className="flex items-center gap-10" aria-hidden={half === 1}>
            {[0, 1, 2, 3].map((i) => (<span key={i}>{tickerText} ✦</span>))}
          </span>
        ))}
      </div>
    </div>
  ) : null;

  const styleDesktop = (): React.ReactNode => {
    switch (preset) {
      case 'apple-liquid-glass':
        return (
          <div className={`${desktopShow} ${stickyCls} h-[68px] items-center ${bandPad}`}>
            <div className="mx-auto flex h-14 w-full max-w-[1216px] items-center gap-6 rounded-full border border-white/50 px-5 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.65)]" style={glassStyle}>
              <div className="flex shrink-0 items-center">{brand('desktop')}</div>
              <div className="flex min-w-0 flex-1 items-center justify-center">{navLinks()}</div>
              <div className="flex shrink-0 items-center gap-2">{searchTrigger('desktop')}{cartPill('desktop')}{waBtn}</div>
            </div>
          </div>
        );
      case 'split-dynamic-island':
        return (
          <div className={`${desktopShow} ${stickyCls} h-[68px] items-center gap-3 ${bandPad}`}>
            <div className="flex h-12 shrink-0 items-center gap-2 rounded-full border border-black/10 px-4 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.4)]" style={glassStyle}>{menuBtn}{brand('desktop')}</div>
            <div className="mx-auto flex h-12 items-center rounded-full border border-black/10 px-6 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.4)]" style={glassStyle}>{navLinks()}</div>
            <div className="flex h-12 shrink-0 items-center gap-2 rounded-full border border-black/10 px-3 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.4)]" style={glassStyle}>{searchTrigger('desktop')}{cartPill('desktop')}{waBtn}</div>
          </div>
        );
      case 'frosted-edge-glass':
        return (
          <div className={`${desktopShow} ${stickyCls} h-[68px] items-center border-b border-white/40 shadow-[0_10px_30px_-18px_rgba(0,0,0,0.35)]`} style={glassStyle}>
            <div className={`mx-auto flex w-full max-w-[1280px] items-center gap-6 ${bandPad}`}>
              <div className="flex shrink-0 items-center">{brand('desktop')}</div>
              <div className="flex min-w-0 flex-1 items-center justify-center">{navLinks()}</div>
              <div className="flex shrink-0 items-center gap-2">{searchTrigger('desktop')}{cartPill('desktop')}{waBtn}</div>
            </div>
          </div>
        );
      case 'obsidian-floating-bar':
        return (
          <div className={`${desktopShow} ${stickyCls} h-[68px] items-center ${bandPad}`}>
            <div className="mx-auto flex h-14 w-full max-w-[1216px] items-center gap-6 rounded-[20px] border border-white/10 px-5 shadow-[0_22px_44px_-18px_rgba(0,0,0,0.65)]" style={obsidianStyle}>
              <div className="flex shrink-0 items-center">{brand('desktop')}</div>
              <div className="flex min-w-0 flex-1 items-center justify-center">{navLinks()}</div>
              <div className="flex shrink-0 items-center gap-2">{searchTrigger('desktop')}{cartPill('desktop')}{waBtn}</div>
            </div>
          </div>
        );
      case 'luxury-centered-editorial':
        return (
          <div className={`${desktopShow} ${stickyCls} h-[68px] items-center border-y border-double`} style={{ ...barStyle, borderColor: hexA(textColor, 0.35), borderTopWidth: 3, borderBottomWidth: 3 }}>
            <div className={`mx-auto grid w-full max-w-[1280px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-6 ${bandPad}`}>
              <div className="flex min-w-0 items-center justify-start tracking-[0.14em] uppercase">{navLinks(4)}</div>
              <div className="flex shrink-0 items-center justify-center tracking-[0.22em] uppercase">{brand('desktop')}</div>
              <div className="flex shrink-0 items-center justify-end gap-2">{searchTrigger('desktop')}{cartPill('desktop')}{waBtn}</div>
            </div>
          </div>
        );
      case 'announcement-ticker-glass':
        return (
          <div className={`${desktopShow} ${stickyCls} h-[68px] items-center border-b border-white/40`} style={glassStyle}>
            <div className={`mx-auto flex w-full max-w-[1280px] items-center gap-6 ${bandPad}`}>
              <div className="flex shrink-0 items-center">{brand('desktop')}</div>
              <div className="flex min-w-0 flex-1 items-center justify-center">{navLinks()}</div>
              <div className="flex shrink-0 items-center gap-2">{searchTrigger('desktop')}{cartPill('desktop')}{waBtn}</div>
            </div>
          </div>
        );
      case 'command-search-header':
        return (
          <div className={`${desktopShow} ${stickyCls} h-[68px] items-center border-b`} style={{ ...barStyle, borderColor: 'rgba(0,0,0,0.08)' }}>
            <div className={`mx-auto flex w-full max-w-[1280px] items-center gap-5 ${bandPad}`}>
              <div className="flex shrink-0 items-center">{brand('desktop')}</div>
              <div className="flex min-w-0 flex-1 items-center justify-center">{searchTrigger('desktop')}</div>
              <div className="flex shrink-0 items-center gap-4">{navLinks(2)}{cartPill('desktop')}{waBtn}</div>
            </div>
          </div>
        );
      case 'broadsheet-ink-masthead':
        return (
          <div className={`${desktopShow} ${stickyCls} h-[68px] flex-col justify-center gap-1 border-b-[3px] border-t-[6px] border-double`} style={{ ...barStyle, borderColor: textColor }}>
            <div className={`mx-auto grid w-full max-w-[1280px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-6 ${bandPad}`}>
              <div className="flex min-w-0 overflow-hidden items-center justify-start text-[11px] font-bold tracking-[0.18em] uppercase opacity-80">{_tagline ? <span className="truncate">{_tagline}</span> : navLinks(2)}</div>
              <div className="flex shrink-0 items-center justify-center" style={{ fontFamily: "'Playfair Display', Georgia, serif" }}>{brand('desktop')}</div>
              <div className="flex shrink-0 items-center justify-end gap-2">{searchTrigger('desktop')}{cartPill('desktop')}{waBtn}</div>
            </div>
            <div className={`mx-auto flex w-full max-w-[1280px] items-center justify-center border-t ${bandPad}`} style={{ borderColor: hexA(textColor, 0.3) }}>{navLinks(4)}</div>
          </div>
        );
      case 'transparent-overlay-hero':
        return (
          <div className={`${desktopShow} ${stickyCls} h-[68px] items-center transition-all duration-300 ${scrolled ? 'border-b border-white/40 shadow-[0_14px_34px_-20px_rgba(0,0,0,0.45)]' : ''}`}
            style={scrolled ? glassStyle : { backgroundColor: 'transparent', color: textColor }} data-header-scrolled={scrolled || undefined}>
            <div className={`mx-auto flex w-full max-w-[1280px] items-center gap-6 ${bandPad}`}>
              <div className="flex shrink-0 items-center">{brand('desktop')}</div>
              <div className="flex min-w-0 flex-1 items-center justify-center">{navLinks()}</div>
              <div className="flex shrink-0 items-center gap-2">{searchTrigger('desktop')}{cartPill('desktop')}{waBtn}</div>
            </div>
          </div>
        );
      case 'minimal-corner-docks':
        return (
          <div className={`${desktopShow} ${stickyCls} h-[68px] items-center justify-between ${bandPad}`} style={{ color: textColor }}>
            <div className="flex h-12 shrink-0 items-center gap-2 rounded-2xl border border-black/10 px-4 shadow-[0_14px_30px_-18px_rgba(0,0,0,0.4)]" style={glassStyle}>{menuBtn}{brand('desktop')}</div>
            <div className="flex min-w-0 items-center justify-center">{navLinks()}</div>
            <div className="flex h-12 shrink-0 items-center gap-2 rounded-2xl border border-black/10 px-3 shadow-[0_14px_30px_-18px_rgba(0,0,0,0.4)]" style={glassStyle}>{searchTrigger('desktop')}{cartPill('desktop')}{waBtn}</div>
          </div>
        );
      default:
        return null;
    }
  };

  const styleMobile = (): React.ReactNode => {
    const row = (inner: React.ReactNode, cls: string, style: React.CSSProperties) => (
      <div className={`${mobileShow.replace(/^flex/, 'grid')} ${stickyCls} h-[46px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3.5 py-0 ${cls}`} style={style} data-header-mobile-grid="">{inner}</div>
    );
    const start = (<span className="flex min-w-0 items-center gap-1.5">{menuBtn}{brand('mobile')}</span>);
    const end = (<span className="flex shrink-0 items-center gap-1.5">{searchTrigger('mobile')}{cartPill('mobile')}</span>);
    switch (preset) {
      case 'apple-liquid-glass':
        return (
          <div className={`${mobileShow} ${stickyCls} px-3 pt-2 pb-1`}>
            <div className="flex h-[46px] w-full items-center justify-between gap-2 rounded-full border border-white/50 px-3 shadow-[0_16px_34px_-16px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.65)]" style={glassStyle}>{start}{end}</div>
          </div>
        );
      case 'split-dynamic-island':
        return (
          <div className={`${mobileShow} ${stickyCls} items-center justify-between gap-2 px-3 pt-2 pb-1`}>
            <div className="flex h-[46px] min-w-0 items-center gap-1 rounded-full border border-black/10 px-2.5 shadow-[0_14px_28px_-16px_rgba(0,0,0,0.4)]" style={glassStyle}>{start}</div>
            <div className="flex h-[46px] shrink-0 items-center rounded-full border border-black/10 px-2 shadow-[0_14px_28px_-16px_rgba(0,0,0,0.4)]" style={glassStyle}>{end}</div>
          </div>
        );
      case 'obsidian-floating-bar':
        return (
          <div className={`${mobileShow} ${stickyCls} px-3 pt-2 pb-1`}>
            <div className="flex h-[46px] w-full items-center justify-between gap-2 rounded-[18px] border border-white/10 px-3 shadow-[0_20px_38px_-16px_rgba(0,0,0,0.65)]" style={obsidianStyle}>{start}{end}</div>
          </div>
        );
      case 'minimal-corner-docks':
        return (
          <div className={`${mobileShow} ${stickyCls} items-center justify-between gap-2 px-3 pt-2 pb-1`} style={{ color: textColor }}>
            <div className="flex h-[46px] min-w-0 items-center gap-1 rounded-2xl border border-black/10 px-2.5 shadow-[0_14px_28px_-16px_rgba(0,0,0,0.4)]" style={glassStyle}>{start}</div>
            <div className="flex h-[46px] shrink-0 items-center rounded-2xl border border-black/10 px-2 shadow-[0_14px_28px_-16px_rgba(0,0,0,0.4)]" style={glassStyle}>{end}</div>
          </div>
        );
      case 'luxury-centered-editorial':
        return row(<>{menuBtn}<div className="flex min-w-0 flex-1 items-center justify-center tracking-[0.18em] uppercase">{brand('mobile')}</div>{end}</>,
          'border-y border-double', { ...barStyle, borderColor: hexA(textColor, 0.35), borderTopWidth: 3, borderBottomWidth: 3 });
      case 'broadsheet-ink-masthead':
        return row(<>{menuBtn}<div className="flex min-w-0 flex-1 items-center justify-center" style={{ fontFamily: "'Playfair Display', Georgia, serif" }}>{brand('mobile')}</div>{end}</>,
          'border-b-[3px] border-t-[5px] border-double', { ...barStyle, borderColor: textColor });
      case 'command-search-header':
        return row(
          <>{brand('mobile')}
            <button type="button" onClick={() => { buzz(); onSearch?.(); }}
              className="flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold"
              style={{ borderColor: 'rgba(0,0,0,0.15)', color: barText, backgroundColor: 'rgba(0,0,0,0.04)' }}>
              <Search className="h-4 w-4 shrink-0 opacity-60" />
              <span className="flex-1 truncate text-start opacity-70">{t('storefrontHeader.search')}</span>
            </button>
            {cartPill('mobile')}</>,
          'border-b', { ...barStyle, borderColor: 'rgba(0,0,0,0.08)' });
      case 'transparent-overlay-hero':
        return (
          <div className={`${mobileShow} ${stickyCls} h-[46px] items-center justify-between gap-2 px-3.5 py-0 transition-all duration-300 ${scrolled ? 'border-b border-white/40 shadow-[0_12px_28px_-18px_rgba(0,0,0,0.45)]' : ''}`}
            style={scrolled ? glassStyle : { backgroundColor: 'transparent', color: textColor }} data-header-scrolled={scrolled || undefined}>
            {start}{end}
          </div>
        );
      case 'frosted-edge-glass':
      case 'announcement-ticker-glass':
        return row(<>{start}{end}</>, 'border-b border-white/40 shadow-[0_10px_26px_-18px_rgba(0,0,0,0.35)]', glassStyle);
      default:
        return null;
    }
  };

  const isStyle = isHeaderStyle(preset);
  return (
    <div className={className} data-header-preset={preset}>
      {/* Announcement: ONLY the ticker style (its ticker) or a legacy
          preset with an explicit announcement renders a strip — never
          both, never duplicated (Module 4 dedupe). */}
      {ticker}
      {!isStyle && announcement && (
        <div
          className="flex h-9 items-center justify-center px-3 text-center text-[11px] font-black"
          style={{ backgroundColor: accent, color: onAccent }}
        >
          <span className="truncate">{announcement}</span>
        </div>
      )}
      {isStyle && styleDesktop()}
      {isStyle && styleMobile()}
      {/* Desktop: full navbar — never a lonely hamburger. The four
          presets are structurally distinct at desktop widths (the card
          canvas, modal and live store all share this, so the miniature
          stays faithful):
          - ecommerce-search: split tech/sport bar — brand | nav links |
            search trigger + cart pill, full-bleed with a hairline.
          - editorial-centered: centered brand — nav at the start side,
            brand dead-centre, actions at the end side.
          - luxury-transparent: centered luxury — same centred grid on
            the dark glass bar.
          - minimal-glass: floating glass pill — an inset rounded-full
            capsule inside the same 68px sticky slot (header height is
            unchanged, so sticky/tab offsets measured from the rendered
            header do not move). */}
      {!isStyle && (preset === 'minimal-glass' ? (
        <div className={`${desktopShow} ${stickyCls} h-[68px] items-center ${bandPad}`}>
          <div
            className="mx-auto flex h-14 w-full max-w-[1216px] items-center gap-6 rounded-full border px-5 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.35)]"
            style={{ ...barStyle, borderColor: 'rgba(0,0,0,0.10)' }}
          >
            <div className="flex shrink-0 items-center">{brand('desktop')}</div>
            <div className="flex min-w-0 flex-1 items-center justify-center">{navLinks()}</div>
            <div className="flex shrink-0 items-center gap-2">
              {searchTrigger('desktop')}
              {cartPill('desktop')}
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="WhatsApp"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                  style={{ color: barText, opacity: 0.85 }}
                >
                  <MessageCircle className="h-5 w-5" />
                </a>
              )}
            </div>
          </div>
        </div>
      ) : preset === 'editorial-centered' || preset === 'luxury-transparent' ? (
        <div
          className={`${desktopShow} ${stickyCls} h-[68px] items-center border-b`}
          style={{ ...barStyle, borderColor: isDarkPreset ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)' }}
        >
          <div className={`mx-auto grid w-full max-w-[1280px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-6 ${bandPad}`}>
            <div className="flex min-w-0 items-center justify-start">{navLinks(4)}</div>
            <div className="flex shrink-0 items-center justify-center">{brand('desktop')}</div>
            <div className="flex shrink-0 items-center justify-end gap-2">
              {searchTrigger('desktop')}
              {cartPill('desktop')}
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="WhatsApp"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                  style={{ color: barText, opacity: 0.85 }}
                >
                  <MessageCircle className="h-5 w-5" />
                </a>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`${desktopShow} ${stickyCls} h-[68px] items-center border-b`}
          style={{ ...barStyle, borderColor: 'rgba(0,0,0,0.08)' }}
        >
          <div className={`mx-auto flex w-full max-w-[1280px] items-center gap-6 ${bandPad}`}>
            <div className="flex shrink-0 items-center">{brand('desktop')}</div>
            <div className="flex min-w-0 flex-1 items-center justify-center">{navLinks()}</div>
            <div className="flex shrink-0 items-center gap-2">
              {searchTrigger('desktop')}
              {cartPill('desktop')}
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="WhatsApp"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                  style={{ color: barText, opacity: 0.85 }}
                >
                  <MessageCircle className="h-5 w-5" />
                </a>
              )}
            </div>
          </div>
        </div>
      ))}
      {/* Mobile: 46px bar, py-0 px-3.5 — menu trigger + brand | search + cart pill. */}
      {!isStyle && (
      <div
        data-header-mobile-grid=""
        className={`${mobileShow.replace(/^flex/, 'grid')} ${stickyCls} h-[46px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b px-3.5 py-0`}
        style={{ ...barStyle, borderColor: isDarkPreset ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)' }}
      >
        {preset === 'editorial-centered' ? (
          <>
            <button
              type="button"
              onClick={() => {
                buzz();
                onMenu?.();
              }}
              aria-label={t('storeLayout.menu')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
              style={{ color: barText }}
            >
              <Menu className="h-5 w-5" strokeWidth={2} />
            </button>
            <div className="flex min-w-0 flex-1 items-center justify-center">{brand('mobile')}</div>
            <div className="flex shrink-0 items-center gap-1.5">
              {searchTrigger('mobile')}
              {cartPill('mobile')}
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                buzz();
                onMenu?.();
              }}
              aria-label={t('storeLayout.menu')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
              style={{ color: barText }}
            >
              <Menu className="h-5 w-5" strokeWidth={2} />
            </button>
            <span className="flex min-w-0 items-center">{brand('mobile')}</span>
            <span className="flex shrink-0 items-center gap-1.5">
              {searchTrigger('mobile')}
              {cartPill('mobile')}
            </span>
          </>
        )}
      </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// StorefrontCategoryStrip — the category pills strip BELOW the hero:
// padded px-3.5 py-2.5, horizontally scrollable, with an edge fade —
// never flush against the status bar. Used by the live store's pills
// axis (TenantLiveStore renderCategoryPills).
// ---------------------------------------------------------------------------

export const StorefrontCategoryStrip: React.FC<{
  categories: string[];
  activeCategory: string;
  onCategory?: (c: string) => void;
  accent: string;
  onAccent: string;
  cardBg: string;
  textColor: string;
  bgPage: string;
}> = ({ categories, activeCategory, onCategory, accent, onAccent, cardBg, textColor, bgPage }) => (
  <div className="relative mx-auto w-full max-w-[1200px] px-3.5 py-2.5 lg:px-8 lg:mt-10 lg:mb-5">
    <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
      {categories.map((c) => {
        const active = activeCategory === c;
        return (
          <button
            key={c}
            type="button"
            onClick={() => {
              buzz();
              onCategory?.(c);
            }}
            aria-pressed={active}
            className="inline-flex h-[28px] shrink-0 items-center whitespace-nowrap rounded-full border-2 px-3 text-[11px] font-black transition-colors"
            style={
              active
                ? { backgroundColor: accent, color: onAccent, borderColor: 'transparent' }
                : { backgroundColor: cardBg, color: textColor, borderColor: 'rgba(0,0,0,0.2)' }
            }
          >
            {c}
          </button>
        );
      })}
    </div>
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 end-0 w-8"
      style={{ background: `linear-gradient(to left, ${bgPage}, transparent)` }}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 start-0 w-8"
      style={{ background: `linear-gradient(to right, ${bgPage}, transparent)` }}
    />
  </div>
);
