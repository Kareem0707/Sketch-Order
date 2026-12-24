// STEP 4: morphing-pill-tabs bottom-bar style (extracted verbatim from
// BottomBarSystem.tsx; a store downloads only its own style).
import React from 'react';
import { TAB_ICONS } from './shared';
import { ShoppingBag } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Bar: React.FC<Record<string, any>> = (ctx) => {
  const { tabs, activeTab, cartCount, accent, onAccent, textColor, styleName, cartLabel, countBadge, glassStyle, go, openCart, emptyCart } = ctx;
      // Icons only when inactive; the active tab expands into a tinted
      // pill revealing its Arabic label (width transition).
      return (
        <div
          className="mx-3 mb-3 flex h-[56px] items-center justify-center gap-1 rounded-full px-2 @[40rem]:mx-auto @[40rem]:w-[calc(100%-24px)] @[40rem]:max-w-md"
          style={glassStyle}
          role="navigation"
          aria-label={styleName}
        >
          {tabs.map((tab: any) => {
            const Icon = TAB_ICONS[tab.icon as keyof typeof TAB_ICONS];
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
              style={{ maxWidth: activeTab === 'cart' || emptyCart ? 120 : 0, opacity: activeTab === 'cart' || emptyCart ? 1 : 0 }}
            >
              {cartLabel}
            </span>
          </button>
        </div>
      );
};
export default Bar;
