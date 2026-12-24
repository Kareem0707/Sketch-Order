// STEP 4: frosted-edge-sheet bottom-bar style (extracted verbatim from
// BottomBarSystem.tsx; a store downloads only its own style).
import React from 'react';
import { TAB_ICONS } from './shared';
import { ShoppingBag } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Bar: React.FC<Record<string, any>> = (ctx) => {
  const { tabs, activeTab, cartCount, accent, textColor, dark, styleName, cartLabel, countBadge, go, openCart } = ctx;
      // Edge-to-edge translucent tab bar, top specular sheen, 22px
      // icons, soft radial glow behind the active icon.
      return (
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
          {tabs.map((tab: any) => {
            const Icon = TAB_ICONS[tab.icon as keyof typeof TAB_ICONS];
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
                  <span
                    className="store-bottom-indicator absolute h-11 w-11 rounded-full"
                    style={{ background: `radial-gradient(circle, ${accent}33 0%, transparent 70%)` }}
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
};
export default Bar;
