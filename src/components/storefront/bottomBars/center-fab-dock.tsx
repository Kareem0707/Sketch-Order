// STEP 4: center-fab-dock bottom-bar style (extracted verbatim from
// BottomBarSystem.tsx; a store downloads only its own style).
import React from 'react';
import type { BottomBarTab } from '../../storeLayoutLite';
import { TAB_ICONS } from './shared';
import { Search, ShoppingBag } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Bar: React.FC<Record<string, any>> = (ctx) => {
  const { tabs, activeTab, cartCount, accent, onAccent, textColor, dark, styleName, cartLabel, go, openCart, t, storeDir, buzz, onSearch, onNavigate } = ctx;
      // Stabilization fix 3 (2026-12-12): strict 5-column grid — the
      // FAB lives IN column 3, never absolute-positioned over a flex
      // row (the old `absolute start-1/2 -translate-x-1/2` sat a full
      // FAB-width off-centre in RTL, colliding with the adjacent
      // icon). Columns (RTL): 1 الرئيسية, 2 العروض, 3 elevated cart
      // FAB (exact centre), 4 المنتجات, 5 بحث.
      const homeTab = tabs.find((tab: any) => tab.id === 'home') ?? tabs[0];
      const offersTab = tabs.find((tab: any) => tab.id === 'offers') ?? tabs[1];
      const productsTab = tabs.find((tab: any) => tab.id === 'products' || tab.icon === 'grid') ?? tabs[2];
      const dockTab = (tab: BottomBarTab | undefined) => {
        if (!tab) return <span aria-hidden="true" />;
        const Icon = TAB_ICONS[tab.icon as keyof typeof TAB_ICONS];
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
              <span
                className="store-bottom-indicator absolute inset-x-1 inset-y-1.5 rounded-full"
                style={{ backgroundColor: dark ? 'rgba(255,255,255,0.14)' : `${accent}1F` }}
              />
            )}
            <Icon className="relative h-5 w-5 shrink-0" strokeWidth={active ? 2.25 : 1.75} />
            <span className="relative max-w-full truncate text-[10px] font-bold leading-[1.15]">{tab.label}</span>
          </button>
        );
      };
      return (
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
                  <span key={cartCount} className="store-count-pop tabular-nums">{cartCount}</span>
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
};
export default Bar;
