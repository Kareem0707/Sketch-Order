// Shared commerce layer for the 2026-12-17 Special templates
// (Atelier/Stride/Nexus/Aether/Chrono): quick-add variant sheet +
// cart sheet with 1-step COD, mirroring Monolith/Inferno contract.
// Each template keeps its own locked art direction; this file only
// owns the transactional sheets so behaviour stays identical.
import React, { Suspense, useState } from 'react';
import type { CartItem, CustomProduct, TextHighlightRule } from '../../types';
import type { CodFields, CodOrder, CodSubmitResult } from '../storefront/CodQuickOrder';
import { localizeCurrencyText, type StoreLanguage } from '../storefront/storeLanguage';
// STEP 4: governorate select loads with the cart sheet, not in the
// Special store's initial JS; native select fallback keeps geometry.
const SpecialCommerceSheets = React.lazy(() =>
  import('./SpecialCommerceSheets').then((m) => ({
    default: m.SpecialCommerceSheets,
  })),
);
import { EGYPT_GOVERNORATES } from '../../lib/governorates';
import type { SpecialAccentTokens } from '../../utils/special-color-tokens';
import { variantPolicyFor, sanitizeCartSize } from '../../utils/variantPolicy';

export interface SpecialCommerceProps {
  products: CustomProduct[];
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  layout: 'desktop' | 'mobile';
  cart: CartItem[];
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void;
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveFromCart: (index: number) => void;
  bundleResult: unknown;
  cartSubtotal: number;
  shippingFee: number;
  grandTotal: number;
  freeShipThreshold?: number;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
  storeName: string;
  /** Merchant tagline + inline word styling (streetwear trio renders
   *  both with TextHighlight rules; older specials ignore them). */
  tagline?: string;
  heroHeadline?: string;
  heroSubheadline?: string;
  heroCtaText?: string;
  heroImage?: string;
  brandHeadline?: string;
  brandSubtitle?: string;
  brandHeroImage?: string;
  textHighlights?: TextHighlightRule[];
  onBackToHome?: () => void;
  initialLang?: StoreLanguage;
  onLangChange?: (lang: StoreLanguage) => void;
  firstFoldOnly?: boolean;
  isCover?: boolean;
}

export interface CommerceCopy {
  quickAdd: string; chooseVariant: string; addToCart: string; added: string;
  cart: string; empty: string; subtotal: string; shipping: string; total: string;
  checkout: string; browse: string; name: string; phone: string; gov: string; address: string;
  sending: string; done: string; freeShip: string; variant: string;
}

export function useSpecialCommerce(
  props: SpecialCommerceProps,
  lang: StoreLanguage,
  t: CommerceCopy,
  tokens: SpecialAccentTokens,
  ink: string,
) {
  const { cart, onAddToCart, onUpdateQty, onRemoveFromCart, cartSubtotal,
    shippingFee, grandTotal, freeShipThreshold, onCodSubmit,
    formatPrice: formatPriceRaw, isCover = false } = props;
  // ج.م -> EGP in English stores (formatPrice is built upstream from
  // storeConfig.currency, which stays Arabic in the config).
  const formatPrice = (n: number) => localizeCurrencyText(formatPriceRaw(n), lang);
  const [active, setActive] = useState<CustomProduct | null>(null);
  const [variant, setVariant] = useState('');
  const [color, setColor] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [fields, setFields] = useState<CodFields>({
    name: '', phone: '', governorate: EGYPT_GOVERNORATES[0], address: '',
  });
  const [sending, setSending] = useState(false);
  const [doneId, setDoneId] = useState('');
  const [error, setError] = useState('');

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

  const openQuickAdd = (p: CustomProduct) => {
    if (isCover) return;
    setActive(p);
    setVariant(variantPolicyFor(p).defaultOption);
    setColor(p.colors?.[0]?.name ?? '');
  };
  const addDirect = (p: CustomProduct, v?: string) => {
    if (isCover) return;
    onAddToCart(p, sanitizeCartSize(p, v), p.colors?.[0]?.name ?? '');
    setToast(t.added);
    window.setTimeout(() => setToast(''), 2600);
  };
  const confirmAdd = (chosenVariant?: string) => {
    if (!active) return;
    onAddToCart(active, sanitizeCartSize(active, chosenVariant ?? variant), color);
    setActive(null);
    setToast(t.added);
    window.setTimeout(() => setToast(''), 2600);
  };
  const openCart = () => { if (!isCover) setCartOpen(true); };
  const submit = async () => {
    // Field validation runs in the lazy sheets form (STEP 4).
    if (!fields.name.trim() || !fields.phone.trim() || !fields.address.trim()) {
      setError(lang === 'ar' ? 'كمّل الاسم ورقم الموبايل والعنوان.' : 'Complete name, phone and address.');
      return;
    }
    setSending(true); setError('');
    const res = await onCodSubmit(fields, {
      lines: cart.map((i) => ({
        product: i, size: i.selectedSize ?? '', color: i.selectedColor ?? '',
        qty: i.quantity, unitPrice: i.price,
      })),
      total: grandTotal,
    });
    setSending(false);
    if (res.ok) setDoneId(res.orderId ?? 'OK');
    else setError(res.error ?? (lang === 'ar' ? 'حصلت مشكلة، جرّب تاني.' : 'Something failed, try again.'));
  };

  // Optional token override for prices rendered on a surface the
  // hook's tokens weren't derived for (e.g. Kutla's dark BASALT
  // hero, where light-surface accentText measured 1.80:1).
  const price = (p: CustomProduct, priceTokens: SpecialAccentTokens = tokens) => (
    <span className="flex items-baseline gap-2">
      <span className="text-base font-black tabular-nums" style={{ color: priceTokens.accentText }}>
        {formatPrice(p.price)}
      </span>
      {p.originalPrice && p.originalPrice > p.price ? (
        <span className="text-xs font-bold line-through tabular-nums" style={{ color: priceTokens.mutedText }}>
          {formatPrice(p.originalPrice)}
        </span>
      ) : null}
    </span>
  );

  const inputCls = 'sp-tap w-full rounded-2xl px-4 py-3 text-sm font-bold outline-none';
  const inputStyle: React.CSSProperties = {
    background: 'color-mix(in srgb, var(--sp-tint) 60%, transparent)',
    border: '1px solid var(--sp-hairline-strong)', color: ink,
  };

  // STEP 4: sheet JSX is a lazy chunk; shell paints instantly.
  const sheets = (active || cartOpen || toast) ? (
    <Suspense fallback={(
      <div className="fixed inset-x-0 bottom-0 z-[70] mx-auto w-full max-w-lg rounded-t-3xl p-6 space-y-3" style={{ background: 'var(--sp-surface, #fff)' }} role="dialog" aria-label={t.cart}>
        <div className="h-5 w-32 rounded-lg bg-current opacity-10 animate-pulse" />
        <div className="h-20 rounded-2xl bg-current opacity-10 animate-pulse" />
        <div className="h-12 rounded-full bg-current opacity-10 animate-pulse" />
      </div>
    )}>
      <SpecialCommerceSheets {...{active, setActive, variant, setVariant, color, cartOpen, setCartOpen, toast, fields, setFields, sending, doneId, error, setError, cart, onUpdateQty, onRemoveFromCart, cartSubtotal, shippingFee, grandTotal, freeShipThreshold, formatPrice, price, confirmAdd, submit, t, tokens, ink, lang, inputCls, inputStyle}} />
    </Suspense>
  ) : null;
  return { cartCount, openQuickAdd, addDirect, openCart, price, sheets, toast };
}
