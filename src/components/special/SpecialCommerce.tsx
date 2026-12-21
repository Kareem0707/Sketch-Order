// Shared commerce layer for the 2026-12-17 Special templates
// (Atelier/Stride/Nexus/Aether/Chrono): quick-add variant sheet +
// cart sheet with 1-step COD, mirroring Monolith/Inferno contract.
// Each template keeps its own locked art direction; this file only
// owns the transactional sheets so behaviour stays identical.
import React, { useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import type { CartItem, CustomProduct, TextHighlightRule } from '../../types';
import type { CodFields, CodOrder, CodSubmitResult } from '../storefront/CodQuickOrder';
import { localizeCurrencyText, storeT, type StoreLanguage } from '../storefront/storeLanguage';
import { SketchSelect } from '../ui/SketchSelect';
import { EGYPT_GOVERNORATES } from '../../lib/governorates';
import type { SpecialAccentTokens } from '../../utils/special-color-tokens';
import { SpecialBottomSheet } from './primitives/sheets-decks';
import { variantPolicyFor, sanitizeCartSize, cartSizeLabel } from '../../utils/variantPolicy';

import { SmartStoreImage } from '../storefront/SmartStoreImage';
import { useCheckoutA11y } from '../storefront/checkoutFieldA11y';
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
  checkout: string; name: string; phone: string; gov: string; address: string;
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
  const checkoutA11y = useCheckoutA11y();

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
  const confirmAdd = () => {
    if (!active) return;
    onAddToCart(active, sanitizeCartSize(active, variant), color);
    setActive(null);
    setToast(t.added);
    window.setTimeout(() => setToast(''), 2600);
  };
  const openCart = () => { if (!isCover) setCartOpen(true); };
  const submit = async () => {
    if (!checkoutA11y.validate(
      { name: fields.name, phone: fields.phone, address: fields.address },
      { lang },
    )) {
      setError(lang === 'ar' ? 'كمّل الاسم ورقم الموبايل والعنوان.' : 'Complete name, phone and address.');
      return;
    }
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

  const price = (p: CustomProduct) => (
    <span className="flex items-baseline gap-2">
      <span className="text-base font-black tabular-nums" style={{ color: tokens.accentText }}>
        {formatPrice(p.price)}
      </span>
      {p.originalPrice && p.originalPrice > p.price ? (
        <span className="text-xs font-bold line-through tabular-nums" style={{ color: tokens.mutedText }}>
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

  const sheets = (
    <>
      <SpecialBottomSheet
        open={!!active}
        onOpenChange={(o) => { if (!o) setActive(null); }}
        title={active?.name ?? t.quickAdd}
        description={active ? `${variantPolicyFor(active).showSelector ? `${t.chooseVariant} — ` : ''}${formatPrice(active.price)}` : undefined}
        rtl={lang === 'ar'}
      >
        {active ? (
          <div style={{ color: ink }}>
            <div className="flex gap-4">
              <SmartStoreImage src={active.imageUrl} alt={active.name}
                className="h-28 w-24 shrink-0 rounded-2xl object-cover" />
              <div className="min-w-0">
                <p className="text-xs font-black tracking-widest" style={{ color: tokens.mutedText }}>
                  {active.category}
                </p>
                {price(active)}
                <p className="mt-1 text-[13px] leading-relaxed" style={{ color: tokens.mutedText }}>
                  {active.description}
                </p>
              </div>
            </div>
            {variantPolicyFor(active).showSelector ? (
              <div className="mt-5">
                <p className="mb-2 text-[13px] font-black">{t.variant}</p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t.variant}>
                  {variantPolicyFor(active).options.map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={variant === s}
                      onClick={() => setVariant(s)}
                      className="sp-tap sp-focus rounded-full px-4 text-sm font-black"
                      style={{
                        background: variant === s ? tokens.accentStrong : 'transparent',
                        color: variant === s ? tokens.accentInk : ink,
                        border: `1px solid ${variant === s ? tokens.accentStrong : 'var(--sp-hairline-strong)'}`,
                      }}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <button type="button" onClick={confirmAdd}
              className="sp-tap sp-focus mt-6 w-full rounded-full py-3.5 text-[15px] font-black"
              style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
              {t.addToCart} — {formatPrice(active.price)}
            </button>
          </div>
        ) : null}
      </SpecialBottomSheet>

      <SpecialBottomSheet open={cartOpen} onOpenChange={setCartOpen}
        title={t.cart} rtl={lang === 'ar'}>
        <div style={{ color: ink }}>
          {doneId ? (
            <div className="py-8 text-center">
              <span className="mx-auto grid h-16 w-16 place-items-center rounded-full"
                style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                <Check size={30} />
              </span>
              <p className="mt-4 text-lg font-black">{t.done}</p>
              <p className="mt-1 text-sm font-bold tabular-nums" style={{ color: tokens.mutedText }}>
                #{doneId}
              </p>
            </div>
          ) : cart.length === 0 ? (
            <p className="py-8 text-center text-sm font-bold" style={{ color: tokens.mutedText }}>
              {t.empty}
            </p>
          ) : (
            <>
              <ul className="space-y-3">
                {cart.map((item, i) => (
                  <li key={`${item.id}-${item.selectedSize}-${i}`}
                    className="flex items-center gap-3 rounded-2xl p-3"
                    style={{ border: '1px solid var(--sp-hairline)' }}>
                    <SmartStoreImage slot="thumbnail" src={item.imageUrl} alt={item.name}
                      className="h-16 w-14 shrink-0 rounded-xl object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-black">{item.name}</p>
                      <p className="text-xs font-bold" style={{ color: tokens.mutedText }}>
                        {cartSizeLabel(item, item.selectedSize) ? `${t.variant}: ${cartSizeLabel(item, item.selectedSize)} · ` : ''}
                        {formatPrice(item.price)}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <button type="button" aria-label="-" onClick={() => onUpdateQty(i, -1)}
                          className="sp-tap sp-focus grid place-items-center rounded-full"
                          style={{ border: '1px solid var(--sp-hairline-strong)' }}>
                          <Minus size={15} />
                        </button>
                        <span className="min-w-6 text-center text-sm font-black tabular-nums">
                          {item.quantity}
                        </span>
                        <button type="button" aria-label="+" onClick={() => onUpdateQty(i, 1)}
                          className="sp-tap sp-focus grid place-items-center rounded-full"
                          style={{ border: '1px solid var(--sp-hairline-strong)' }}>
                          <Plus size={15} />
                        </button>
                      </div>
                    </div>
                    <button type="button" aria-label={lang === 'ar' ? 'حذف' : 'Remove'}
                      onClick={() => onRemoveFromCart(i)}
                      className="sp-tap sp-focus grid place-items-center rounded-full"
                      style={{ color: tokens.mutedText }}>
                      <X size={17} />
                    </button>
                  </li>
                ))}
              </ul>
              <dl className="mt-5 space-y-1.5 text-sm font-bold">
                <div className="flex justify-between"><dt>{t.subtotal}</dt>
                  <dd className="tabular-nums">{formatPrice(cartSubtotal)}</dd></div>
                <div className="flex justify-between"><dt>{t.shipping}</dt>
                  <dd className="tabular-nums">
                    {shippingFee === 0 ? t.freeShip : formatPrice(shippingFee)}
                  </dd></div>
                {freeShipThreshold && cartSubtotal < freeShipThreshold ? (
                  <p className="text-xs" style={{ color: tokens.accentText }}>
                    {lang === 'ar'
                      ? `ضيف ${formatPrice(freeShipThreshold - cartSubtotal)} كمان والشحن يبقى مجاني`
                      : `Add ${formatPrice(freeShipThreshold - cartSubtotal)} more for free shipping`}
                  </p>
                ) : null}
                <div className="flex justify-between border-t pt-2 text-base font-black"
                  style={{ borderColor: 'var(--sp-hairline)' }}>
                  <dt>{t.total}</dt><dd className="tabular-nums">{formatPrice(grandTotal)}</dd>
                </div>
              </dl>
              <form
                noValidate
                className="mt-5 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit();
                }}
              >
                <label className="sr-only" {...checkoutA11y.labelProps('name')}>{t.name}</label>
                <input className={inputCls} style={inputStyle} placeholder={t.name}
                  aria-label={t.name} value={fields.name}
                  {...checkoutA11y.fieldProps('name', undefined, { lang })}
                  onChange={(e) => setFields({ ...fields, name: e.target.value })} />
                {checkoutA11y.errorEl('name')}
                <label className="sr-only" {...checkoutA11y.labelProps('phone')}>{t.phone}</label>
                <input className={inputCls} style={inputStyle} placeholder={t.phone}
                  aria-label={t.phone} value={fields.phone}
                  {...checkoutA11y.fieldProps('phone', undefined, { lang })}
                  onChange={(e) => setFields({ ...fields, phone: e.target.value })} />
                {checkoutA11y.errorEl('phone')}
                <label className="sr-only" {...checkoutA11y.labelProps('governorate')}>{t.gov}</label>
                <SketchSelect id={checkoutA11y.fieldId('governorate')}
                  dataAttributes={{ 'data-checkout-field': 'governorate' }}
                  aria-label={t.gov} value={fields.governorate}
                  onChange={(v) => setFields({ ...fields, governorate: v })}
                  options={EGYPT_GOVERNORATES.map((g) => ({ value: g, label: storeT(lang)(g) }))} />
                <label className="sr-only" {...checkoutA11y.labelProps('address')}>{t.address}</label>
                <textarea className={inputCls} style={inputStyle} placeholder={t.address}
                  aria-label={t.address} rows={2} value={fields.address}
                  {...checkoutA11y.fieldProps('address', undefined, { lang, textarea: true })}
                  onChange={(e) => setFields({ ...fields, address: e.target.value })} />
                {checkoutA11y.errorEl('address')}
                {error ? (
                  <p role="alert" className="mt-3 text-sm font-black" style={{ color: tokens.accentText }}>
                    {error}
                  </p>
                ) : null}
                <button type="submit" disabled={sending}
                  className="sp-tap sp-focus mt-5 w-full rounded-full py-3.5 text-[15px] font-black disabled:opacity-60"
                  style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                  {sending ? t.sending : `${t.checkout} — ${formatPrice(grandTotal)}`}
                </button>
              </form>
            </>
          )}
        </div>
      </SpecialBottomSheet>

      {toast ? (
        <div role="status"
          className="fixed inset-x-0 z-[80] mx-auto w-fit rounded-full px-5 py-3 text-sm font-black shadow-2xl"
          style={{
            bottom: 'max(96px, calc(env(safe-area-inset-bottom) + 84px))',
            background: tokens.accentStrong, color: tokens.accentInk,
          }}>
          {toast}
        </div>
      ) : null}
    </>
  );

  return { cartCount, openQuickAdd, addDirect, openCart, price, sheets, toast };
}
