// STEP 4: curved-cradle-dock bottom-bar style (extracted verbatim from
// BottomBarSystem.tsx; a store downloads only its own style).
import React from 'react';
import type { BottomBarTab } from '../../storeLayoutLite';
import { ShoppingBag } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Bar: React.FC<Record<string, any>> = (ctx) => {
  const { tabs, cartCount, accent, onAccent, cardBg, dark, styleName, cartLabel, countBadge, openCart, tabBtn } = ctx;
      // Inline-SVG curved dock: the top edge dips into a sculpted
      // cradle in the centre, housing a 48px circular cart button.
      const half = Math.ceil(tabs.length / 2);
      const left = tabs.slice(0, half);
      const right = tabs.slice(half);
      const padSlots = (side: BottomBarTab[]) => [
        ...side.map((tab: any) => tabBtn(tab)),
        ...Array.from({ length: Math.max(0, half - side.length) }, (_, i) => (
          <span key={`pad-${i}`} aria-hidden="true" className="h-10 w-10 shrink-0" />
        )),
      ];
      return (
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
};
export default Bar;
