// ---------------------------------------------------------------------------
// BottomBarSystem — Phase 5 Module 1: the 10 storefront bottom-bar styles.
//
// One <StorefrontBottomBar styleId={...} /> renders the bottom chrome for
// a store. The style is chosen by the cart axis (see
// BOTTOM_BAR_STYLE_FOR_CART): the 10 cart-axis values ARE the 10 styles,
// so the Studio "تخصيص الهيكل" cart selector picks a style and the
// preview updates live with zero overlap (the preview/live renderers
// give the scroll content pb-[96px] clearance; see FullPageStoreStudio
// + TenantLiveStore). The mapping is 1:1 with three documented semantic
// retirements — the old one-off chromes are gone, the new system is the
// only bottom chrome:
//   - 'top-bar' used to render a slim summary bar ABOVE the header; it
//     now renders the editorial-ink-rule bottom bar (count + total live
//     in the bar's monospace [02] + cart pill instead).
//   - 'drawer' used to render a vertical side-edge tab; it now renders
//     the curved-cradle-dock bottom dock (its 48px cart button is the
//     cart entry instead).
//   - 'header-only' used to render NO bottom chrome; it now renders the
//     frosted-edge-sheet tab bar (the cart entry stays in the header).
//   - 'floating' renders NO bottom bar: when the floating-cart section
//     is ON it renders the Module 2 <FloatingStoreCart /> pill instead
//     (see FloatingStoreCart.tsx); when the section is OFF it falls back
//     to the morphing-pill-tabs bar, so the store never loses its nav.
// Shared contract: RTL/LTR logical only (no physical left/right),
// 100% --store-* theme-adaptive via props, hidden on desktop
// (mode 'viewport' = lg:hidden; mode 'container' = @[64rem]:hidden for
// the @container mini storefront; mode 'always' = Studio preview
// frames, which are device previews, not the live site). Every tap
// buzzes navigator.vibrate?.(10); safe-area-inset-bottom is padded.
// STEP 4 (pre-launch veto): the active indicator + live counts are
// CSS-only (.store-bottom-indicator / .store-count-pop in
// storefront.css). The motion + NumberFlow libraries (56 + 6 KB gz)
// no longer ride the store route for a tab pill and a digit pop.
// ---------------------------------------------------------------------------

import React, { useMemo } from 'react';
import { TAB_ICONS } from './bottomBars/shared';
import { useLanguage } from '../../i18n';
import { useStoreLanguage } from './storeLanguage';
import type { BottomBarStyleId, BottomBarTab } from '../storeLayoutLite';
export {
  bottomBarStyleForCart,
  isBottomBarCart,
  BOTTOM_BAR_STYLE_FOR_CART,
  type BottomBarStyleId,
  type BottomBarTab,
} from '../storeLayoutLite';

export const BOTTOM_BAR_STYLE_IDS: BottomBarStyleId[] = [
  'apple-liquid-glass',
  'split-dynamic-island',
  'center-fab-dock',
  'dark-obsidian-pill',
  'morphing-pill-tabs',
  'checkout-command-bar',
  'editorial-ink-rule',
  'frosted-edge-sheet',
  'curved-cradle-dock',
  'minimal-gesture-strip',
];

/** i18n key suffix for a style's display name (bottomBar.<suffix>). */
const STYLE_LABEL_KEY: Record<BottomBarStyleId, string> = {
  'apple-liquid-glass': 'appleLiquidGlass',
  'split-dynamic-island': 'splitDynamicIsland',
  'center-fab-dock': 'centerFabDock',
  'dark-obsidian-pill': 'darkObsidianPill',
  'morphing-pill-tabs': 'morphingPillTabs',
  'checkout-command-bar': 'checkoutCommandBar',
  'editorial-ink-rule': 'editorialInkRule',
  'frosted-edge-sheet': 'frostedEdgeSheet',
  'curved-cradle-dock': 'curvedCradleDock',
  'minimal-gesture-strip': 'minimalGestureStrip',
};

/** Full i18n key for a style's display name (bottomBar.<suffix>). */
export function bottomBarLabelKey(styleId: BottomBarStyleId): string {
  return `bottomBar.${STYLE_LABEL_KEY[styleId]}`;
}

export interface StorefrontBottomBarProps {
  styleId: BottomBarStyleId;
  /** 'viewport' hides on desktop viewports (lg:hidden, live store);
   *  'container' hides on desktop-wide @container widths (mini
   *  storefront); 'always' never hides (Studio device previews). */
  mode?: 'viewport' | 'container' | 'always';
  /** Nav pages (cart excluded — it is the cart entry, not a page). */
  tabs: BottomBarTab[];
  activeTab: string;
  onNavigate?: (tabId: string) => void;
  cartCount: number;
  cartTotal: number;
  currency: string;
  onOpenCart?: () => void;
  onCheckout?: () => void;
  /** UX24: empty-cart primary CTA browses products instead. */
  onBrowseProducts?: () => void;
  onSearch?: () => void;
  accent: string;
  onAccent: string;
  cardBg: string;
  textColor: string;
  dark?: boolean;
  whatsappUrl?: string | null;
  /** Extra positioning classes for the root (caller-owned). */
  className?: string;
}

const buzz = () => {
  try {
    navigator.vibrate?.(10);
  } catch {
    /* haptics unavailable — ignore */
  }
};

const barLoaders = import.meta.glob<{
  default: React.FC<Record<string, unknown>>;
}>('./bottomBars/*.tsx');

export const StorefrontBottomBar: React.FC<StorefrontBottomBarProps> = ({
  styleId,
  mode = 'viewport',
  tabs,
  activeTab,
  onNavigate,
  cartCount,
  cartTotal,
  currency,
  onOpenCart,
  onCheckout,
  onBrowseProducts,
  onSearch,
  accent,
  onAccent,
  cardBg,
  textColor,
  dark = false,
  whatsappUrl,
  className = '',
}) => {
  const { t } = useLanguage();
  const { dir: storeDir } = useStoreLanguage();
  const hideCls = mode === 'viewport' ? 'lg:hidden @[64rem]:hidden @max-[64rem]:block' : mode === 'container' ? '@[64rem]:hidden' : '';
  const styleName = t(`bottomBar.${STYLE_LABEL_KEY[styleId]}`);
  // STEP 5 (pre-launch veto): empty cart => every bottom-bar style's
  // cart entry becomes «تصفح المنتجات» / Browse products and scrolls
  // to products — never a confirm/checkout CTA for an empty cart.
  const emptyCart = cartCount === 0;
  const browseLabel = storeDir === 'rtl' ? 'تصفح المنتجات' : 'Browse products';
  const cartLabel = emptyCart ? browseLabel : t('studio.027');
  const countBadge = (extra = '') => (
    <span
      className={`absolute -top-1.5 -start-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-black ring-2 ${extra}`}
      style={{ backgroundColor: accent, color: onAccent, ['--tw-ring-color' as string]: cardBg }}
    >
      <span key={cartCount} className="store-count-pop tabular-nums">{cartCount}</span>
    </span>
  );
  const totalFlow = (cls = '') => (
    <span className={`tabular-nums ${cls}`} dir="ltr">
      <span key={cartTotal} className="store-count-pop">{cartTotal.toLocaleString('en-US')}</span>
      {` ${currency}`}
    </span>
  );
  const glassBg = dark
    ? 'linear-gradient(180deg, rgba(22,24,29,0.78), rgba(22,24,29,0.5))'
    : 'linear-gradient(180deg, rgba(255,255,255,0.82), rgba(255,255,255,0.55))';
  const glassStyle: React.CSSProperties = {
    background: glassBg,
    backdropFilter: 'blur(26px) saturate(190%)',
    WebkitBackdropFilter: 'blur(26px) saturate(190%)',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.55), 0 12px 32px rgba(0,0,0,0.18)',
  };
  const go = (id: string) => {
    buzz();
    onNavigate?.(id);
  };
  const openCart = () => {
    buzz();
    if (emptyCart) {
      if (onBrowseProducts) { onBrowseProducts(); return; }
      const productsTab = tabs.find((tab) => tab.id === 'products' || tab.icon === 'grid');
      if (productsTab && onNavigate) { onNavigate(productsTab.id); return; }
    }
    onOpenCart?.();
  };
  const tabBtn = (
    tab: BottomBarTab,
    opts: { showLabel?: boolean; iconCls?: string; labelCls?: string; activeCls?: React.CSSProperties; cls?: string } = {},
  ) => {
    const Icon = TAB_ICONS[tab.icon];
    const active = activeTab === tab.id;
    return (
      <button
        key={tab.id}
        type="button"
        onClick={() => go(tab.id)}
        aria-current={active ? 'page' : undefined}
        className={`relative flex shrink-0 items-center justify-center gap-1.5 rounded-full ${opts.cls ?? (opts.showLabel ? 'px-2.5 py-2' : 'p-2.5')}`}
        style={active ? { color: accent, ...(opts.activeCls ?? {}) } : { color: textColor, opacity: 0.65 }}
      >
        <Icon className={`${opts.iconCls ?? 'h-5 w-5'} shrink-0`} strokeWidth={active ? 2.25 : 1.75} />
        {opts.showLabel && (
          <span className={`whitespace-nowrap text-[11px] font-black ${opts.labelCls ?? ''}`}>{tab.label}</span>
        )}
      </button>
    );
  };
  // -- The 10 styles -------------------------------------------------------
  // STEP 4: per-style lazy chunk — only this store's style loads.
  const Bar = useMemo(() => {
    const loader =
      barLoaders[`./bottomBars/${styleId}.tsx`] ??
      barLoaders['./bottomBars/minimal-gesture-strip.tsx'];
    return React.lazy(() => loader());
  }, [styleId]);
  const ctx = {
    tabs, activeTab, cartCount, cartTotal, currency, accent, onAccent,
    cardBg, textColor, dark, whatsappUrl, styleName, cartLabel,
    countBadge, totalFlow, glassStyle, glassBg, go, openCart, tabBtn,
    t, storeDir, buzz, onCheckout, onBrowseProducts, onSearch, mode, emptyCart, browseLabel,
    onNavigate, onOpenCart, styleId,
  };
  return (
    <div
      className={`@container ${hideCls} ${className}`}
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        ['--store-bar-bg' as string]: dark ? 'rgba(22,24,29,0.78)' : 'rgba(255,255,255,0.82)',
        ['--store-accent' as string]: accent,
        ['--store-bg' as string]: cardBg,
      }}
      data-bottom-bar-style={styleId}
    >
      <React.Suspense
        fallback={<div className="mx-auto mb-3 h-[50px] w-40 rounded-full" style={{ backgroundColor: cardBg }} aria-hidden="true" />}
      >
        <Bar {...ctx} />
      </React.Suspense>
    </div>
  );
};
