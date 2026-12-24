// STEP 4: minimal-gesture-strip bottom-bar style (extracted verbatim from
// BottomBarSystem.tsx; a store downloads only its own style).
import React from 'react';
import { ShoppingBag } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Bar: React.FC<Record<string, any>> = (ctx) => {
  const { tabs, activeTab, cartCount, accent, cardBg, textColor, dark, styleName, cartLabel, openCart, tabBtn } = ctx;
      // Compact centred w-fit pill, 4 icons + a live cart badge dot,
      // no text.
      return (
        <div
          className="mx-auto mb-3 flex h-[50px] w-fit items-center gap-1 rounded-full px-2 shadow-lg"
          style={{ backgroundColor: cardBg, color: textColor, border: `1px solid ${dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'}` }}
          role="navigation"
          aria-label={styleName}
        >
          {tabs.slice(0, 3).map((tab: any) => tabBtn(tab))}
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
};
export default Bar;
