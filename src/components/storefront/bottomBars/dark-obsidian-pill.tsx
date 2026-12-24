// STEP 4: dark-obsidian-pill bottom-bar style (extracted verbatim from
// BottomBarSystem.tsx; a store downloads only its own style).
import React from 'react';
import { TAB_ICONS } from './shared';
import { ShoppingBag } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Bar: React.FC<Record<string, any>> = (ctx) => {
  const { tabs, activeTab, cartCount, accent, styleName, cartLabel, countBadge, go, openCart } = ctx;
      // Matte obsidian pill, white text, micro-labels, glowing accent
      // dot above the active tab.
      return (
        <div
          className="mx-3 mb-3 flex h-[62px] items-center justify-around rounded-full border border-white/10 px-2 @[40rem]:mx-auto @[40rem]:w-[calc(100%-24px)] @[40rem]:max-w-md"
          style={{ backgroundColor: 'rgba(17,18,21,0.92)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', boxShadow: '0 12px 32px rgba(0,0,0,0.35)' }}
          role="navigation"
          aria-label={styleName}
        >
          {[...tabs.slice(0, 3), { id: 'cart', label: cartLabel, icon: 'cart' as const }].map((tab: any) => {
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
};
export default Bar;
