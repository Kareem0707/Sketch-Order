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
// The spring indicator is motion layoutId="store-bottom-active" (scoped
// per instance with useId so two mounted bars never share one id).
// Live counts + subtotals use @number-flow/react (NumberFlow).
// ---------------------------------------------------------------------------

import React, { useId } from 'react';
import { motion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import {
  ArrowLeft,
  House,
  LayoutGrid,
  MessageCircle,
  Search,
  ShoppingBag,
  Tag,
  User,
} from 'lucide-react';
import { useLanguage } from '../../i18n';
import { useStoreLanguage } from './storeLanguage';
import type { CartAxis } from '../../types';

export type BottomBarStyleId =
  | 'apple-liquid-glass'
  | 'split-dynamic-island'
  | 'center-fab-dock'
  | 'dark-obsidian-pill'
  | 'morphing-pill-tabs'
  | 'checkout-command-bar'
  | 'editorial-ink-rule'
  | 'frosted-edge-sheet'
  | 'curved-cradle-dock'
  | 'minimal-gesture-strip';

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

/** The cart axis value -> the bottom-bar style it renders. */
export const BOTTOM_BAR_STYLE_FOR_CART: Record<CartAxis, BottomBarStyleId> = {
  'bottom-nav': 'apple-liquid-glass',
  'floating-pill': 'split-dynamic-island',
  'center-fab': 'center-fab-dock',
  'sticky-bar': 'checkout-command-bar',
  'mini-bar': 'minimal-gesture-strip',
  'checkout-bar': 'dark-obsidian-pill',
  'top-bar': 'editorial-ink-rule',
  drawer: 'curved-cradle-dock',
  'header-only': 'frosted-edge-sheet',
  // 'floating' renders the Module 2 floating pill while the
  // floating-cart section is on; this is only its fallback bar.
  floating: 'morphing-pill-tabs',
};

export function bottomBarStyleForCart(cart: CartAxis): BottomBarStyleId {
  return BOTTOM_BAR_STYLE_FOR_CART[cart];
}

/** True when the cart value renders a bottom bar (as opposed to the
 *  standalone floating pill). 'floating' renders a bar only when the
 *  floating-cart section is off. */
export function isBottomBarCart(cart: CartAxis, showFloatingCart: boolean): boolean {
  if (cart === 'floating') return !showFloatingCart;
  return true;
}

export interface BottomBarTab {
  id: string;
  label: string;
  icon: 'home' | 'grid' | 'offers' | 'about' | 'search';
}

const TAB_ICONS = {
  home: House,
  grid: LayoutGrid,
  offers: Tag,
  about: User,
  search: Search,
} as const;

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
  const indicatorScope = useId();
  const indicatorId = `store-bottom-active-${indicatorScope}`;
  const hideCls = mode === 'viewport' ? 'lg:hidden @[64rem]:hidden @max-[64rem]:block' : mode === 'container' ? '@[64rem]:hidden' : '';
  const styleName = t(`bottomBar.${STYLE_LABEL_KEY[styleId]}`);
  const cartLabel = t('studio.027');
  const countBadge = (extra = '') => (
    <span
      className={`absolute -top-1.5 -start-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-black ring-2 ${extra}`}
      style={{ backgroundColor: accent, color: onAccent, ['--tw-ring-color' as string]: cardBg }}
    >
      <NumberFlow value={cartCount} />
    </span>
  );
  const totalFlow = (cls = '') => (
    <span className={`tabular-nums ${cls}`} dir="ltr">
      <NumberFlow value={cartTotal} locales="en-US" format={{ useGrouping: true }} />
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
  let bar: React.ReactNode;
  switch (styleId) {
    case 'apple-liquid-glass':
      // Detached 62px frosted-glass pill; a sliding frosted lens sits
      // behind the active tab (motion layoutId spring).
      bar = (
        <div
          className="mx-3 mb-3 flex h-[62px] items-center justify-between gap-1 rounded-full px-2 @[40rem]:mx-auto @[40rem]:w-[calc(100%-24px)] @[40rem]:max-w-md"
          style={glassStyle}
          role="navigation"
          aria-label={styleName}
        >
          {tabs.map((tab) => {
            const Icon = TAB_ICONS[tab.icon];
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => go(tab.id)}
                aria-current={active ? 'page' : undefined}
                className="relative flex flex-1 items-center justify-center rounded-full py-2.5"
                style={{ color: active ? accent : textColor, opacity: active ? 1 : 0.6 }}
              >
                {active && (
                  <motion.span
                    layoutId={indicatorId}
                    className="absolute inset-0 rounded-full"
                    style={{ backgroundColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.75)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6)' }}
                    transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                  />
                )}
                <Icon className="relative h-5 w-5" strokeWidth={active ? 2.25 : 1.75} />
              </button>
            );
          })}
          <button
            type="button"
            onClick={openCart}
            aria-label={cartLabel}
            className="relative flex flex-1 items-center justify-center rounded-full py-2.5"
            style={{ color: activeTab === 'cart' ? accent : textColor, opacity: activeTab === 'cart' ? 1 : 0.6 }}
          >
            <span className="relative flex">
              <ShoppingBag className="h-5 w-5" strokeWidth={activeTab === 'cart' ? 2.25 : 1.75} />
              {cartCount > 0 && countBadge()}
            </span>
          </button>
        </div>
      );
      break;
    case 'split-dynamic-island':
      // Two detached pills: a wide nav capsule + a solid accent cart
      // capsule with the live subtotal (NumberFlow).
      bar = (
        <div
          className="mx-3 mb-3 flex items-stretch gap-2 @[40rem]:mx-auto @[40rem]:w-[calc(100%-24px)] @[40rem]:max-w-md"
          role="navigation"
          aria-label={styleName}
        >
          <div
            className="flex h-[56px] min-w-0 flex-1 items-center justify-around rounded-full px-1"
            style={glassStyle}
          >
            {tabs.slice(0, 3).map((tab) => tabBtn(tab, { cls: 'min-w-0 flex-1 px-0 py-2.5' }))}
            {onSearch && (
              <button
                type="button"
                onClick={() => { buzz(); onSearch(); }}
                aria-label={t('storefrontHeader.search')}
                className="relative flex min-w-0 flex-1 items-center justify-center rounded-full px-0 py-2.5"
                style={{ color: textColor, opacity: 0.65 }}
              >
                <Search className="h-5 w-5 shrink-0" strokeWidth={1.75} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={openCart}
            aria-label={cartLabel}
            className="flex h-[56px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[12px] font-black shadow-lg"
            style={{ backgroundColor: accent, color: onAccent }}
          >
            <ShoppingBag className="h-4 w-4 shrink-0" />
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white/25 px-1 text-[11px] font-black">
              <NumberFlow value={cartCount} />
            </span>
            <span aria-hidden="true">•</span>
            {totalFlow('text-[12px]')}
          </button>
        </div>
      );
      break;
    case 'center-fab-dock': {
      // Stabilization fix 3 (2026-12-12): strict 5-column grid — the
      // FAB lives IN column 3, never absolute-positioned over a flex
      // row (the old `absolute start-1/2 -translate-x-1/2` sat a full
      // FAB-width off-centre in RTL, colliding with the adjacent
      // icon). Columns (RTL): 1 الرئيسية, 2 العروض, 3 elevated cart
      // FAB (exact centre), 4 المنتجات, 5 بحث.
      const homeTab = tabs.find((tab) => tab.id === 'home') ?? tabs[0];
      const offersTab = tabs.find((tab) => tab.id === 'offers') ?? tabs[1];
      const productsTab = tabs.find((tab) => tab.id === 'products' || tab.icon === 'grid') ?? tabs[2];
      const dockTab = (tab: BottomBarTab | undefined) => {
        if (!tab) return <span aria-hidden="true" />;
        const Icon = TAB_ICONS[tab.icon];
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => go(tab.id)}
            aria-current={active ? 'page' : undefined}
            className="relative flex h-full min-w-0 flex-col items-center justify-end gap-0.5 rounded-full px-0.5 pb-1.5"
            style={{ color: active ? accent : textColor, opacity: active ? 1 : 0.65 }}
          >
            {active && (
              <motion.span
                layoutId={indicatorId}
                className="absolute inset-x-1 inset-y-1.5 rounded-full"
                style={{ backgroundColor: dark ? 'rgba(255,255,255,0.14)' : `${accent}1F` }}
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              />
            )}
            <Icon className="relative h-5 w-5 shrink-0" strokeWidth={active ? 2.25 : 1.75} />
            <span className="relative max-w-full truncate text-[10px] font-bold leading-[1.15]">{tab.label}</span>
          </button>
        );
      };
      bar = (
        <nav
          dir={storeDir}
          className="sticky bottom-0 z-40 mx-3 mb-2.5 grid h-[58px] grid-cols-5 items-center rounded-full border px-1.5 shadow-xl backdrop-blur-xl @[40rem]:mx-auto @[40rem]:w-[calc(100%-24px)] @[40rem]:max-w-md"
          style={{
            background: 'var(--store-bar-bg)',
            borderColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)',
            color: textColor,
          }}
          role="navigation"
          aria-label={styleName}
        >
          {dockTab(homeTab)}
          {dockTab(offersTab)}
          <div className="relative flex h-full items-center justify-center">
            <button
              type="button"
              onClick={openCart}
              aria-label={cartLabel}
              className="relative flex h-[48px] w-[48px] -translate-y-3 items-center justify-center rounded-full shadow-[0_10px_24px_-6px_rgba(0,0,0,0.45)] ring-[3px] ring-[var(--store-bg)] transition-transform active:scale-95"
              style={{ backgroundColor: 'var(--store-accent)', color: onAccent }}
            >
              <ShoppingBag className="h-5 w-5" strokeWidth={2.2} />
              {cartCount > 0 && (
                <span className="absolute -end-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#111215] px-1 text-[10px] font-bold tabular-nums text-white">
                  <NumberFlow value={cartCount} />
                </span>
              )}
            </button>
          </div>
          {dockTab(productsTab)}
          <button
            type="button"
            onClick={() => {
              buzz();
              // Fix 4: Studio/live/modal all pass onSearch now; the
              // products fallback only guards a caller that omits it,
              // so the column is never a dead button.
              if (onSearch) onSearch();
              else if (productsTab) onNavigate?.(productsTab.id);
            }}
            aria-label={t('storefrontHeader.search')}
            className="relative flex h-full min-w-0 flex-col items-center justify-end gap-0.5 rounded-full px-0.5 pb-1.5"
            style={{ color: textColor, opacity: 0.65 }}
          >
            <Search className="h-5 w-5 shrink-0" strokeWidth={1.75} />
            <span className="max-w-full truncate text-[10px] font-bold leading-[1.15]">{t('mockup.008')}</span>
          </button>
        </nav>
      );
      break;
    }
    case 'dark-obsidian-pill':
      // Matte obsidian pill, white text, micro-labels, glowing accent
      // dot above the active tab.
      bar = (
        <div
          className="mx-3 mb-3 flex h-[62px] items-center justify-around rounded-full border border-white/10 px-2 @[40rem]:mx-auto @[40rem]:w-[calc(100%-24px)] @[40rem]:max-w-md"
          style={{ backgroundColor: 'rgba(17,18,21,0.92)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', boxShadow: '0 12px 32px rgba(0,0,0,0.35)' }}
          role="navigation"
          aria-label={styleName}
        >
          {[...tabs.slice(0, 3), { id: 'cart', label: cartLabel, icon: 'cart' as const }].map((tab) => {
            const isCart = tab.id === 'cart';
            const active = activeTab === tab.id;
            const Icon = isCart ? ShoppingBag : TAB_ICONS[tab.icon as keyof typeof TAB_ICONS];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => (isCart ? openCart() : go(tab.id))}
                aria-current={active ? 'page' : undefined}
                className="relative flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-white"
                style={{ opacity: active ? 1 : 0.55 }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full transition-opacity"
                  style={{ backgroundColor: accent, opacity: active ? 1 : 0, boxShadow: active ? `0 0 8px ${accent}` : undefined }}
                />
                <span className="relative flex">
                  <Icon className="h-5 w-5" strokeWidth={active ? 2.25 : 1.75} />
                  {isCart && cartCount > 0 && countBadge()}
                </span>
                <span className="max-w-full truncate text-[9px] font-black leading-none">{tab.label}</span>
              </button>
            );
          })}
        </div>
      );
      break;
    case 'morphing-pill-tabs':
      // Icons only when inactive; the active tab expands into a tinted
      // pill revealing its Arabic label (width transition).
      bar = (
        <div
          className="mx-3 mb-3 flex h-[56px] items-center justify-center gap-1 rounded-full px-2 @[40rem]:mx-auto @[40rem]:w-[calc(100%-24px)] @[40rem]:max-w-md"
          style={glassStyle}
          role="navigation"
          aria-label={styleName}
        >
          {tabs.map((tab) => {
            const Icon = TAB_ICONS[tab.icon];
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => go(tab.id)}
                aria-current={active ? 'page' : undefined}
                className="flex items-center gap-1.5 overflow-hidden rounded-full py-2 transition-all duration-300"
                style={{
                  backgroundColor: active ? accent : 'transparent',
                  color: active ? onAccent : textColor,
                  opacity: active ? 1 : 0.6,
                  paddingInlineStart: active ? 12 : 10,
                  paddingInlineEnd: active ? 12 : 10,
                }}
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={active ? 2.25 : 1.75} />
                <span
                  className="whitespace-nowrap text-[11px] font-black transition-all duration-300"
                  style={{ maxWidth: active ? 80 : 0, opacity: active ? 1 : 0 }}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={openCart}
            aria-label={cartLabel}
            className="relative flex items-center gap-1.5 overflow-hidden rounded-full py-2 transition-all duration-300"
            style={{
              backgroundColor: activeTab === 'cart' ? accent : 'transparent',
              color: activeTab === 'cart' ? onAccent : textColor,
              opacity: activeTab === 'cart' ? 1 : 0.6,
              paddingInlineStart: activeTab === 'cart' ? 12 : 10,
              paddingInlineEnd: activeTab === 'cart' ? 12 : 10,
            }}
          >
            <span className="relative flex shrink-0">
              <ShoppingBag className="h-5 w-5" />
              {cartCount > 0 && countBadge()}
            </span>
            <span
              className="whitespace-nowrap text-[11px] font-black transition-all duration-300"
              style={{ maxWidth: activeTab === 'cart' ? 80 : 0, opacity: activeTab === 'cart' ? 1 : 0 }}
            >
              {cartLabel}
            </span>
          </button>
        </div>
      );
      break;
    case 'checkout-command-bar':
      // Full-width frosted dock: quick home/search icons + a dominant
      // accent checkout CTA with live count + subtotal.
      bar = (
        <div
          className="flex h-[64px] items-center gap-2 border-t px-3"
          style={{ ...glassStyle, borderRadius: 0, background: dark ? 'rgba(22,24,29,0.86)' : 'rgba(255,255,255,0.86)' }}
          role="navigation"
          aria-label={styleName}
        >
          {tabs.slice(0, 1).map((tab) => tabBtn(tab))}
          {onSearch ? (
            <button
              type="button"
              onClick={() => { buzz(); onSearch(); }}
              aria-label={t('storefrontHeader.search')}
              className="relative flex shrink-0 items-center justify-center rounded-full p-2.5"
              style={{ color: textColor, opacity: 0.65 }}
            >
              <Search className="h-5 w-5" strokeWidth={1.75} />
            </button>
          ) : (
            tabs.slice(1, 2).map((tab) => tabBtn(tab))
          )}
          <button
            type="button"
            data-primary-cta
            onClick={() => { buzz(); (onCheckout ?? onOpenCart)?.(); }}
            className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full px-3 text-[13px] font-black shadow-lg"
            style={{ backgroundColor: accent, color: onAccent }}
          >
            <span className="truncate">{t('bottomBar.checkoutNow')}</span>
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white/25 px-1 text-[11px] font-black">
              <NumberFlow value={cartCount} />
            </span>
            <span aria-hidden="true">—</span>
            {totalFlow('shrink-0 whitespace-nowrap text-[13px]')}
            <ArrowLeft className="h-4 w-4 shrink-0" />
          </button>
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="WhatsApp"
              className="relative flex shrink-0 items-center justify-center rounded-full p-2.5"
              style={{ color: textColor, opacity: 0.65 }}
            >
              <MessageCircle className="h-5 w-5" strokeWidth={1.75} />
            </a>
          )}
        </div>
      );
      break;
    case 'editorial-ink-rule':
      // Zero-radius flush bar, hairline top rule, a 2.5px sliding top
      // underline above the active tab (motion layoutId), monospace
      // cart count [02].
      bar = (
        <div
          className="flex h-[58px] items-stretch justify-around border-t-[1.5px] px-2"
          style={{ backgroundColor: cardBg, borderColor: textColor, color: textColor }}
          role="navigation"
          aria-label={styleName}
        >
          {tabs.map((tab) => {
            const Icon = TAB_ICONS[tab.icon];
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => go(tab.id)}
                aria-current={active ? 'page' : undefined}
                className="relative flex flex-1 flex-col items-center justify-center gap-1"
                style={{ color: active ? accent : textColor, opacity: active ? 1 : 0.6 }}
              >
                {active && (
                  <motion.span
                    layoutId={indicatorId}
                    className="absolute -top-[1.5px] inset-x-2 h-[2.5px] rounded-full"
                    style={{ backgroundColor: accent }}
                    transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                  />
                )}
                <Icon className="h-5 w-5" strokeWidth={active ? 2.25 : 1.75} />
                <span className="max-w-full truncate text-[9px] font-black">{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={openCart}
            aria-label={cartLabel}
            className="relative flex flex-1 flex-col items-center justify-center gap-1"
            style={{ color: activeTab === 'cart' ? accent : textColor, opacity: activeTab === 'cart' ? 1 : 0.6 }}
          >
            <span className="relative flex">
              <ShoppingBag className="h-5 w-5" strokeWidth={activeTab === 'cart' ? 2.25 : 1.75} />
              {cartCount > 0 && countBadge()}
            </span>
            <span className="font-mono text-[11px] font-black tabular-nums" dir="ltr">
              [{String(cartCount).padStart(2, '0')}]
            </span>
          </button>
        </div>
      );
      break;
    case 'frosted-edge-sheet':
      // Edge-to-edge translucent tab bar, top specular sheen, 22px
      // icons, soft radial glow behind the active icon.
      bar = (
        <div
          className="relative flex h-[60px] items-center justify-around overflow-hidden px-2"
          style={{ backgroundColor: dark ? 'rgba(22,24,29,0.72)' : 'rgba(255,255,255,0.72)', backdropFilter: 'blur(20px) saturate(160%)', WebkitBackdropFilter: 'blur(20px) saturate(160%)', borderTop: `1px solid ${dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'}` }}
          role="navigation"
          aria-label={styleName}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px"
            style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.8), transparent)' }}
          />
          {tabs.map((tab) => {
            const Icon = TAB_ICONS[tab.icon];
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => go(tab.id)}
                aria-current={active ? 'page' : undefined}
                className="relative flex flex-1 items-center justify-center py-2"
                style={{ color: active ? accent : textColor, opacity: active ? 1 : 0.55 }}
              >
                {active && (
                  <motion.span
                    layoutId={indicatorId}
                    className="absolute h-11 w-11 rounded-full"
                    style={{ background: `radial-gradient(circle, ${accent}33 0%, transparent 70%)` }}
                    transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                  />
                )}
                <Icon className="relative h-[22px] w-[22px]" strokeWidth={active ? 2.25 : 1.75} />
              </button>
            );
          })}
          <button
            type="button"
            onClick={openCart}
            aria-label={cartLabel}
            className="relative flex flex-1 items-center justify-center py-2"
            style={{ color: activeTab === 'cart' ? accent : textColor, opacity: activeTab === 'cart' ? 1 : 0.55 }}
          >
            <span className="relative flex">
              <ShoppingBag className="h-[22px] w-[22px]" strokeWidth={activeTab === 'cart' ? 2.25 : 1.75} />
              {cartCount > 0 && countBadge()}
            </span>
          </button>
        </div>
      );
      break;
    case 'curved-cradle-dock': {
      // Inline-SVG curved dock: the top edge dips into a sculpted
      // cradle in the centre, housing a 48px circular cart button.
      const half = Math.ceil(tabs.length / 2);
      const left = tabs.slice(0, half);
      const right = tabs.slice(half);
      const padSlots = (side: BottomBarTab[]) => [
        ...side.map((tab) => tabBtn(tab)),
        ...Array.from({ length: Math.max(0, half - side.length) }, (_, i) => (
          <span key={`pad-${i}`} aria-hidden="true" className="h-10 w-10 shrink-0" />
        )),
      ];
      bar = (
        <div
          className="relative mx-3 mb-3 h-[64px] @[40rem]:mx-auto @[40rem]:w-[calc(100%-24px)] @[40rem]:max-w-md"
          role="navigation"
          aria-label={styleName}
        >
          <svg
            viewBox="0 0 360 64"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="absolute inset-0 h-full w-full"
          >
            <path
              d="M0,6 Q0,0 10,0 H128 Q146,0 152,16 Q160,38 180,38 Q200,38 208,16 Q214,0 232,0 H350 Q360,0 360,6 V58 Q360,64 354,64 H6 Q0,64 0,58 Z"
              fill={cardBg}
              stroke={dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)'}
              strokeWidth="1"
            />
          </svg>
          <div className="relative flex h-full items-center justify-between px-3">
            <div className="flex flex-1 items-center justify-around">{padSlots(left)}</div>
            <span className="w-[52px] shrink-0" aria-hidden="true" />
            <div className="flex flex-1 items-center justify-around">{padSlots(right)}</div>
          </div>
          <button
            type="button"
            onClick={openCart}
            aria-label={cartLabel}
            className="absolute left-1/2 top-[2px] flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full shadow-xl"
            style={{ backgroundColor: accent, color: onAccent, boxShadow: `0 0 0 3px ${cardBg}, 0 8px 20px rgba(0,0,0,0.25)` }}
          >
            <ShoppingBag className="h-5 w-5" />
            {cartCount > 0 && countBadge()}
          </button>
        </div>
      );
      break;
    }
    case 'minimal-gesture-strip':
    default:
      // Compact centred w-fit pill, 4 icons + a live cart badge dot,
      // no text.
      bar = (
        <div
          className="mx-auto mb-3 flex h-[50px] w-fit items-center gap-1 rounded-full px-2 shadow-lg"
          style={{ backgroundColor: cardBg, color: textColor, border: `1px solid ${dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'}` }}
          role="navigation"
          aria-label={styleName}
        >
          {tabs.slice(0, 3).map((tab) => tabBtn(tab))}
          <button
            type="button"
            onClick={openCart}
            aria-label={cartLabel}
            className="relative flex shrink-0 items-center justify-center rounded-full p-2.5"
            style={{ color: activeTab === 'cart' ? accent : textColor, opacity: activeTab === 'cart' ? 1 : 0.6 }}
          >
            <span className="relative flex">
              <ShoppingBag className="h-5 w-5" strokeWidth={activeTab === 'cart' ? 2.25 : 1.75} />
              {cartCount > 0 && (
                <span
                  className="absolute -top-1 -start-1 h-2.5 w-2.5 rounded-full ring-2"
                  style={{ backgroundColor: accent, ['--tw-ring-color' as string]: cardBg }}
                />
              )}
            </span>
          </button>
        </div>
      );
      break;
  }

  return (
    <div
      className={`@container ${hideCls} ${className}`}
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        // Theme vars for the dock (fix 3 spec): bar surface, accent,
        // page bg behind the bar (FAB halo ring).
        ['--store-bar-bg' as string]: dark ? 'rgba(22,24,29,0.78)' : 'rgba(255,255,255,0.82)',
        ['--store-accent' as string]: accent,
        ['--store-bg' as string]: cardBg,
      }}
      data-bottom-bar-style={styleId}
    >
      {bar}
    </div>
  );
};
