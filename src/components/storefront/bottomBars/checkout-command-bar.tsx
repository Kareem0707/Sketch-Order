// STEP 4: checkout-command-bar bottom-bar style (extracted verbatim from
// BottomBarSystem.tsx; a store downloads only its own style).
import React from 'react';
import { ArrowLeft, MessageCircle, Search } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Bar: React.FC<Record<string, any>> = (ctx) => {
  const { tabs, cartCount, accent, onAccent, textColor, dark, whatsappUrl, styleName, totalFlow, glassStyle, tabBtn, t, storeDir, buzz, onCheckout, onBrowseProducts, onSearch, onOpenCart } = ctx;
      // Full-width frosted dock: quick home/search icons + a dominant
      // accent checkout CTA with live count + subtotal.
      return (
        <div
          className="flex h-[64px] items-center gap-2 border-t px-3"
          style={{ ...glassStyle, borderRadius: 0, background: dark ? 'rgba(22,24,29,0.86)' : 'rgba(255,255,255,0.86)' }}
          role="navigation"
          aria-label={styleName}
        >
          {tabs.slice(0, 1).map((tab: any) => tabBtn(tab))}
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
            tabs.slice(1, 2).map((tab: any) => tabBtn(tab))
          )}
          <button
            type="button"
            data-primary-cta
            onClick={() => { buzz(); if (cartCount === 0) { (onBrowseProducts ?? onOpenCart)?.(); } else { (onCheckout ?? onOpenCart)?.(); } }}
            className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full px-3 text-[13px] font-black shadow-lg"
            style={{ backgroundColor: accent, color: onAccent }}
          >
            <span className="truncate">{cartCount === 0 ? (storeDir === 'rtl' ? 'تصفح المنتجات' : 'Browse products') : t('bottomBar.checkoutNow')}</span>
            {cartCount > 0 && (<>
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white/25 px-1 text-[11px] font-black">
              <span key={cartCount} className="store-count-pop tabular-nums">{cartCount}</span>
            </span>
            <span aria-hidden="true">—</span>
            {totalFlow('shrink-0 whitespace-nowrap text-[13px]')}
            </>)}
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
};
export default Bar;
