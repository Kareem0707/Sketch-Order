// ---------------------------------------------------------------------------
// FloatingStoreCart — Phase 5 Module 2: the morphing floating cart.
//
// Replaces the flat orange rounded square (PreviewChrome w-11 accent
// circle / TenantLiveStore fixed w-11 button) that sat on top of product
// titles (Electra/Ferrari, 22×32px). Empty cart = a sleek compact
// circular liquid-glass badge (w-12 h-12, frosted glass, white specular
// rim, subtle shadow, badge hidden). With items it morphs horizontally
// into a luxury conversion cart pill (h-12 px-4 rounded-full, accent bg,
// ring-white/25) showing the bag icon + animated count badge (NumberFlow)
// + '•' + the live total (NumberFlow) + '←'. Click opens the cart —
// today that is the EXISTING cart/checkout opening path (the Studio
// preview cart screen / the live store's cart drawer); the interactive
// Slide-Over Cart & Quick-Checkout Drawer itself is Module 4's work.
//
// Auto-hide (safety): the pill NEVER renders while any Module 1 bottom
// bar is active — callers pass hidden=true in that case (a single cart
// axis picks one chrome, so this is already structurally true; the prop
// is belt-and-braces). Positioning is caller-owned (fixed bottom-5
// end-4 in the live store — end side, left in RTL, matching the Studio
// preview; the Studio frame wrappers; in-flow end-aligned in the mini
// storefront). Clearance is caller-owned too:
// pb-[96px] on the scroll content so the last row scrolls fully above
// the pill.
// ---------------------------------------------------------------------------

import React from 'react';
import { motion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { ArrowLeft, ShoppingBag } from 'lucide-react';
import { storeCurrencyLabel, useStoreLanguage } from './storeLanguage';

export interface FloatingStoreCartProps {
  cartCount: number;
  cartTotal: number;
  currency: string;
  onOpenCart?: () => void;
  /** UX24: empty cart CTA browses products (label تصفح المنتجات). */
  onBrowseProducts?: () => void;
  accent: string;
  onAccent: string;
  /** Auto-hide safety: true whenever a Module 1 bottom bar is active. */
  hidden?: boolean;
  /** Extra positioning classes for the root (caller-owned). */
  className?: string;
}

const buzz = () => {
  try {
    navigator.vibrate?.(10);
  } catch {
    /* haptics unavailable — ignore */
  }
};

export const FloatingStoreCart: React.FC<FloatingStoreCartProps> = ({
  cartCount,
  cartTotal,
  currency,
  onOpenCart,
  onBrowseProducts,
  accent,
  onAccent,
  hidden = false,
  className = '',
}) => {
  const { st, lang: storeLang } = useStoreLanguage();
  if (hidden) return null;
  const hasItems = cartCount > 0;
  return (
    <motion.button
      type="button"
      layout
      onClick={() => {
        buzz();
        if (hasItems) onOpenCart?.();
        else (onBrowseProducts ?? onOpenCart)?.();
      }}
      aria-label={hasItems ? `${st('السلة')} — ${cartCount}` : st('تصفح المنتجات')}
      initial={false}
      animate={{
        width: 'auto',
        backgroundColor: hasItems ? accent : 'rgba(255,255,255,0.72)',
      }}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
      className={`flex h-11 items-center justify-center gap-2 overflow-hidden rounded-full shadow-xl backdrop-blur-xl px-[18px] ${className}`}
      style={
        hasItems
          ? { color: onAccent, boxShadow: '0 0 0 1px rgba(255,255,255,0.25), 0 12px 28px rgba(0,0,0,0.28)' }
          : {
              color: '#111111',
              boxShadow:
                'inset 0 1px 0 rgba(255,255,255,0.9), inset 0 -1px 0 rgba(0,0,0,0.06), 0 10px 24px rgba(0,0,0,0.18)',
            }
      }
      data-floating-cart={hasItems ? 'pill' : 'badge'}
    >
      <ShoppingBag className="h-5 w-5 shrink-0" strokeWidth={2} />
      {!hasItems && (
        <span className="whitespace-nowrap text-[13px] font-black">{st('تصفح المنتجات')}</span>
      )}
      {hasItems && (
        <>
          <motion.span
            key={cartCount}
            initial={{ scale: 1.5 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 20 }}
            className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white/25 px-1 text-[11px] font-black"
          >
            <NumberFlow value={cartCount} />
          </motion.span>
          <span aria-hidden="true" className="text-[12px] font-black opacity-70">
            |
          </span>
          <span className="whitespace-nowrap text-[13px] font-black tabular-nums" dir="ltr">
            <NumberFlow value={cartTotal} locales="en-US" format={{ useGrouping: true }} />
            {` ${storeCurrencyLabel(currency, storeLang)}`}
          </span>
          <ArrowLeft className="h-4 w-4 shrink-0" />
        </>
      )}
    </motion.button>
  );
};
