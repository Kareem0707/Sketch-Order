// STEP 4: editorial-ink-rule bottom-bar style (extracted verbatim from
// BottomBarSystem.tsx; a store downloads only its own style).
import React from 'react';
import { TAB_ICONS } from './shared';
import { ShoppingBag } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Bar: React.FC<Record<string, any>> = (ctx) => {
  const { tabs, activeTab, cartCount, accent, cardBg, textColor, styleName, cartLabel, countBadge, go, openCart, emptyCart, browseLabel } = ctx;
      // Zero-radius flush bar, hairline top rule, a 2.5px top
      // underline above the active tab (CSS indicator), monospace
      // cart count [02].
      return (
        <div
          className="flex h-[58px] items-stretch justify-around border-t-[1.5px] px-2"
          style={{ backgroundColor: cardBg, borderColor: textColor, color: textColor }}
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
                className="relative flex flex-1 flex-col items-center justify-center gap-1"
                style={{ color: active ? accent : textColor, opacity: active ? 1 : 0.6 }}
              >
                {active && (
                  <span
                    className="store-bottom-indicator absolute -top-[1.5px] inset-x-2 h-[2.5px] rounded-full"
                    style={{ backgroundColor: accent }}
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
            {emptyCart ? (
              <span className="max-w-full truncate text-[10px] font-black">{browseLabel}</span>
            ) : (
            <span className="font-mono text-[11px] font-black tabular-nums" dir="ltr">
              [{String(cartCount).padStart(2, '0')}]
            </span>
            )}
          </button>
        </div>
      );
};
export default Bar;
