// STEP 4: apple-liquid-glass bottom-bar style (extracted verbatim from
// BottomBarSystem.tsx; a store downloads only its own style).
import React from 'react';
import { TAB_ICONS } from './shared';
import { ShoppingBag } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Bar: React.FC<Record<string, any>> = (ctx) => {
  const { tabs, activeTab, cartCount, accent, textColor, dark, styleName, cartLabel, countBadge, glassStyle, go, openCart } = ctx;
      // Detached 62px frosted-glass pill; a sliding frosted lens sits
      // behind the active tab (CSS indicator).
      return (
        <div
          className="mx-3 mb-3 flex h-[62px] items-center justify-between gap-1 rounded-full px-2 @[40rem]:mx-auto @[40rem]:w-[calc(100%-24px)] @[40rem]:max-w-md"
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
                className="relative flex flex-1 items-center justify-center rounded-full py-2.5"
                style={{ color: active ? accent : textColor, opacity: active ? 1 : 0.6 }}
              >
                {active && (
                  <span
                    className="store-bottom-indicator absolute inset-0 rounded-full"
                    style={{ backgroundColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.75)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6)' }}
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
};
export default Bar;
