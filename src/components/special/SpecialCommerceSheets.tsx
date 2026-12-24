// STEP 4: Special quick-add/cart sheet JSX extracted verbatim from
// SpecialCommerce.tsx into a lazy chunk — a Special store's first
// paint no longer downloads sheet markup. Hook state/logic stays in
// SpecialCommerce; instant shell paints on first open (UX24).
import React, { Suspense } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import { EGYPT_GOVERNORATES } from '../../lib/governorates';
import { SpecialBottomSheet } from './primitives/SpecialBottomSheetLazy';
import { variantPolicyFor, cartSizeLabel } from '../../utils/variantPolicy';
import { SmartStoreImage } from '../storefront/SmartStoreImage';
import { storeT } from '../storefront/storeLanguage';
import { useCheckoutA11y } from '../storefront/checkoutFieldA11y';

const SketchSelect = React.lazy(() =>
  import('../ui/SketchSelect').then((m) => ({ default: m.SketchSelect })),
);

/* eslint-disable @typescript-eslint/no-explicit-any */
export const SpecialCommerceSheets: React.FC<Record<string, any>> = (props) => {
  const { active, setActive, variant, setVariant, cartOpen, setCartOpen, toast, fields, setFields, sending, doneId, error, setError, cart, onUpdateQty, onRemoveFromCart, cartSubtotal, shippingFee, grandTotal, freeShipThreshold, formatPrice, price, confirmAdd, submit, t, tokens, ink, lang, inputCls, inputStyle } = props;
  const checkoutA11y = useCheckoutA11y();
  return (
    <>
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
                      onClick={() => { setVariant(s); confirmAdd(s); }}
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
            <button type="button" onClick={() => confirmAdd()}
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
            <div className="py-8 text-center">
              <p className="text-sm font-bold" style={{ color: tokens.mutedText }}>
                {t.empty}
              </p>
              <button type="button" onClick={() => setCartOpen(false)}
                className="sp-tap sp-focus mt-4 min-h-11 rounded-full px-6 text-sm font-black"
                style={{ background: tokens.accentStrong, color: tokens.accentInk }}>
                {t.browse}
              </button>
            </div>
          ) : (
            <>
              <ul className="space-y-3">
                {cart.map((item: any, i: any) => (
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
                  if (!checkoutA11y.validate(
                    { name: fields.name, phone: fields.phone, address: fields.address },
                    { lang },
                  )) {
                    setError(lang === 'ar' ? 'كمّل الاسم ورقم الموبايل والعنوان.' : 'Complete name, phone and address.');
                    return;
                  }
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
                <Suspense
                  fallback={
                    <select
                      id={checkoutA11y.fieldId('governorate')}
                      data-checkout-field="governorate"
                      aria-label={t.gov}
                      value={fields.governorate}
                      onChange={(e) => setFields({ ...fields, governorate: e.target.value })}
                      className={inputCls}
                      style={inputStyle}
                    >
                      {EGYPT_GOVERNORATES.map((g) => (
                        <option key={g} value={g}>{storeT(lang)(g)}</option>
                      ))}
                    </select>
                  }
                >
                  <SketchSelect id={checkoutA11y.fieldId('governorate')}
                    dataAttributes={{ 'data-checkout-field': 'governorate' }}
                    aria-label={t.gov} value={fields.governorate}
                    onChange={(v) => setFields({ ...fields, governorate: v })}
                    options={EGYPT_GOVERNORATES.map((g) => ({ value: g, label: storeT(lang)(g) }))} />
                </Suspense>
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
    </>
  );
};
