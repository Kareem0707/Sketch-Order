// STEP 4: split-dynamic-island bottom-bar style (extracted verbatim from
// BottomBarSystem.tsx; a store downloads only its own style).
import React from 'react';
import { Search, ShoppingBag } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Bar: React.FC<Record<string, any>> = (ctx) => {
  const { tabs, cartCount, accent, onAccent, textColor, styleName, cartLabel, totalFlow, glassStyle, openCart, tabBtn, t, buzz, onSearch, emptyCart, browseLabel } = ctx;
      // Two detached pills: a wide nav capsule + a solid accent cart
      // capsule with the live subtotal.
      return (
        <div
          className="mx-3 mb-3 flex items-stretch gap-2 @[40rem]:mx-auto @[40rem]:w-[calc(100%-24px)] @[40rem]:max-w-md"
          role="navigation"
          aria-label={styleName}
        >
          <div
            className="flex h-[56px] min-w-0 flex-1 items-center justify-around rounded-full px-1"
            style={glassStyle}
          >
            {tabs.slice(0, 3).map((tab: any) => tabBtn(tab, { cls: 'min-w-0 flex-1 px-0 py-2.5' }))}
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
            {emptyCart ? (
              <span>{browseLabel}</span>
            ) : (<>
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white/25 px-1 text-[11px] font-black">
              <span key={cartCount} className="store-count-pop tabular-nums">{cartCount}</span>
            </span>
            <span aria-hidden="true">•</span>
            {totalFlow('text-[12px]')}
            </>)}
          </button>
        </div>
      );
};
export default Bar;
