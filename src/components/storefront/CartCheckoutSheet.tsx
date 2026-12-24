// ---------------------------------------------------------------------------
// CartCheckoutSheet — Phase 5 Module 4: the cart + flexible checkout sheet.
//
// A vaul bottom sheet (shared under storefront/ so the live store can
// reuse it later; wired in the preview modal only for this step).
// Cart lines with quantity steppers, payment choice (COD vs InstaPay /
// Vodafone Cash −5% via the real prepaidPrice() helper — the discount IS
// real in checkout), name/phone/address, and a demo submit.
//
// DEMO SAFETY — this sheet is a SIMULATION ONLY: it never writes a real
// order to Supabase, never sends EmailJS, never charges anyone. Submitting
// shows the 'محاكاة طلب تجريبي ناجحة ✓' toast and clears the LOCAL demo
// cart. This file imports nothing from storePersistence, supabase or
// emailjs — keep it that way.
// ---------------------------------------------------------------------------

import React, { useEffect, useState } from 'react';
import { Drawer } from 'vaul';
import NumberFlow from '@number-flow/react';
import { Banknote, Check, Minus, Plus, Smartphone, Trash2, X, Zap } from 'lucide-react';
import { useDemoStore } from './DemoStoreContext';
import { useCheckoutA11y } from './checkoutFieldA11y';
import { Bdi, storeLangAttrs, useStoreLanguage } from './storeLanguage';
// BLOCK1: source-module imports only (see QuickViewDrawer) —
// templateCardComposition/templateFeatures must not ride this sheet.
import { contrastTextOn, hexLuminance } from '../../utils/theme-contrast';
import { prepaidPrice } from '../../lib/merchantPayments';

import { SmartStoreImage } from './SmartStoreImage';
import { cartSizeLabel } from '../../utils/variantPolicy';
type PayMethod = 'cod' | 'instapay' | 'vodafone';

const PAY_METHODS: { id: PayMethod; label: string; hint: string; icon: React.ReactNode }[] = [
  { id: 'cod', label: 'الدفع عند الاستلام', hint: 'ادفع كاش لما يوصلك الطلب', icon: <Banknote className="h-5 w-5" /> },
  { id: 'instapay', label: 'إنستاباي', hint: 'خصم 5% — الدفع المسبق', icon: <Zap className="h-5 w-5" /> },
  { id: 'vodafone', label: 'فودافون كاش', hint: 'خصم 5% — الدفع المسبق', icon: <Smartphone className="h-5 w-5" /> },
];


/** Accent adjusted toward the sheet ink until it clears 4.5:1 on the
 *  sheet background (price text): the raw accent can sit at ~3.3:1 on
 *  cardBg (Sketch orange on white, CineHome red on near-black). The
 *  template's own accent is untouched — only this sheet's price ink
 *  darkens/lightens, hue preserved. */
function readableAccentOn(accent: string, bg: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(accent.trim());
  if (!m) return accent;
  const n = parseInt(m[1], 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const target = contrastTextOn(bg) === '#FFFFFF' ? 255 : 0;
  const bgLum = hexLuminance(bg);
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const mixed = rgb.map((v) => Math.round(v + (target - v) * t));
    const hex = '#' + mixed.map((v) => v.toString(16).padStart(2, '0')).join('');
    const lum = hexLuminance(hex);
    const ratio = (Math.max(lum, bgLum) + 0.05) / (Math.min(lum, bgLum) + 0.05);
    if (ratio >= 4.5) return hex;
  }
  return contrastTextOn(bg);
}

export const CartCheckoutSheet: React.FC = () => {
  const { st, lang: storeLang } = useStoreLanguage();
  const demo = useDemoStore();
  const [method, setMethod] = useState<PayMethod>('cod');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const checkoutA11y = useCheckoutA11y();

  const open = demo?.cartOpen ?? false;
  const lines = demo?.lines ?? [];
  const subtotal = demo?.subtotal ?? 0;
  const theme = demo?.theme;
  const accent = theme?.accent ?? '#F97316';
  const onAccent = theme?.onAccent ?? '#FFFFFF';
  const cardBg = theme?.cardBg ?? '#FFFFFF';
  // Sheet ink derives from the cardBg contrast (live-check fix
  // 2026-12-12): theme.textColor + opacity-70/60 secondaries rendered
  // pale grey on the sheet. contrastTextOn picks white / near-black by
  // WCAG ratio, so light and dark templates both clear 4.5:1.
  const textColor = contrastTextOn(cardBg);
  const inkRgb = textColor === '#FFFFFF' ? '255,255,255' : '0,0,0';
  const ink = (a: number) => `rgba(${inkRgb},${a})`;
  const priceColor = readableAccentOn(accent, cardBg);
  // Residual fix (2026-12-12): inside the modal phone frame the sheet
  // is pinned to the frame's inner screen box (measured by the modal)
  // instead of a viewport-wide max-width spilling past the frame.
  const bounds = demo?.sheetBounds ?? null;
  // Wave 5 (TPL-8): no viewport breakpoint classes in the sheet — a
  // framed phone preview inside a desktop viewport must stay mobile.
  // Width truth: the measured frame bounds when framed, else the
  // real viewport via matchMedia (live/demo full-screen sheet).
  const [viewportMobile, setViewportMobile] = useState(
    () => typeof window === 'undefined' || window.matchMedia('(max-width: 639px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = () => setViewportMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const isMobile = bounds ? bounds.width < 640 : viewportMobile;

  const prepaid = method !== 'cod';
  const total = prepaid ? prepaidPrice(subtotal, 5) : subtotal;
  const saving = prepaid ? subtotal - total : 0;

  const submitDemo = () => {
    if (lines.length === 0) {
      setError(st('سلتك فارغة — أضف منتجات أولاً.'));
      return;
    }
    // L3: address stays optional in the demo sheet (labelled so);
    // when filled it must still meet the address bounds.
    if (!checkoutA11y.validate({ name, phone, address }, { lang: storeLang, required: { address: false } })) {
      setError(st('من فضلك اكتب الاسم ورقم الموبايل لإتمام المحاكاة.'));
      return;
    }
    setError(null);
    demo?.clearCart();
    demo?.setCartOpen(false);
    demo?.showToast(st('محاكاة طلب تجريبي ناجحة ✓'));
    setName('');
    setPhone('');
    setAddress('');
    setMethod('cod');
  };

  return (
    <Drawer.Root open={open} onOpenChange={(o) => demo?.setCartOpen(o)}>
      <Drawer.Portal>
        <Drawer.Overlay
          className="fixed z-[90] backdrop-blur-[2px]"
          style={
            bounds
              ? { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height, borderRadius: 32 }
              : { inset: 0 }
          }
        />
        <Drawer.Content
          {...storeLangAttrs(storeLang)}
          className={`fixed z-[90] overflow-y-auto rounded-t-[28px] shadow-2xl outline-none ${
            bounds ? '' : 'inset-x-0 bottom-0 mx-auto max-h-[88dvh] w-full'
          }`}
          style={{
            backgroundColor: cardBg,
            color: textColor,
            ...(bounds
              ? { left: bounds.left, width: bounds.width, bottom: bounds.bottom, maxHeight: bounds.height * 0.88 }
              : { maxWidth: isMobile ? undefined : 576 }),
          }}
          aria-label={st('سلة المشتريات وإتمام الطلب')}
        >
          <Drawer.Handle className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full" style={{ backgroundColor: ink(0.25) }} />
          <Drawer.Title className="sr-only">{st('سلة المشتريات وإتمام الطلب')}</Drawer.Title>
          <Drawer.Description className="sr-only">
            {st('مراجعة منتجات السلة واختيار طريقة الدفع وإتمام طلب تجريبي — محاكاة فقط، لا يتم إرسال أي طلب حقيقي.')}
          </Drawer.Description>
          <div className={`flex flex-col gap-4 pb-6 ${isMobile ? 'p-4' : 'p-5'}`} data-cart-sheet>
            <div className="flex items-center justify-between gap-3">
              <p className="text-lg font-black">
                {st('سلة مشترياتك')}{demo && demo.count > 0 ? ` (${demo.count})` : ''}
              </p>
              <button
                type="button"
                onClick={() => demo?.setCartOpen(false)}
                aria-label={st('إغلاق')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: ink(0.06) }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {lines.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <p className="text-sm font-black opacity-70">{st('سلتك فارغة')}</p>
                <p className="text-xs font-bold opacity-70">{st('أضف منتجات من المتجر لتجربة إتمام الطلب.')}</p>
                <button
                  type="button"
                  onClick={() => demo?.setCartOpen(false)}
                  className="mt-2 h-11 rounded-full px-5 text-sm font-black"
                  style={{ backgroundColor: accent, color: onAccent }}
                >
                  {st('تصفح المنتجات')}
                </button>
              </div>
            ) : (
              <>
                {/* Lines. */}
                <div className="flex flex-col gap-2" data-cart-lines>
                  {lines.map((l) => (
                    <div
                      key={l.key}
                      className="flex items-center gap-3 rounded-2xl border p-2"
                      style={{ borderColor: ink(0.1) }}
                      data-cart-line
                    >
                      <SmartStoreImage slot="thumbnail"
                        src={l.product.imageUrl}
                        alt={l.product.name}
                        className="h-16 w-16 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-black"><Bdi>{l.product.name}</Bdi></p>
                        <p className="mt-0.5 text-[11px] font-bold opacity-70">
                          {cartSizeLabel(l.product, l.size, { niche: demo?.theme.brandNiche ?? demo?.theme.niche ?? demo?.theme.template.category })}
                          {l.color ? ` • ${l.color}` : ''}
                        </p>
                        <p className="mt-0.5 text-sm font-black tabular-nums" style={{ color: priceColor }} dir="ltr">
                          {l.product.price} {st('ج.م')}
                        </p>
                      </div>
                      <span className="flex shrink-0 items-center gap-0.5 rounded-full border px-0.5" style={{ borderColor: ink(0.15) }}>
                        <button
                          type="button"
                          aria-label={st('تقليل الكمية')}
                          onClick={() => demo?.updateQty(l.key, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-5 text-center text-sm font-black tabular-nums">{l.qty}</span>
                        <button
                          type="button"
                          aria-label={st('زيادة الكمية')}
                          onClick={() => demo?.updateQty(l.key, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-full"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </span>
                      <button
                        type="button"
                        aria-label={`${st('حذف')} ${l.product.name}`}
                        onClick={() => demo?.removeItem(l.key)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: ink(0.06) }}
                      >
                        <Trash2 className="h-4 w-4 opacity-70" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Payment methods. */}
                <div>
                  <p className="mb-2 text-xs font-black opacity-70">{st('طريقة الدفع')}</p>
                  <div className="flex flex-col gap-2" role="radiogroup" aria-label={st('طريقة الدفع')}>
                    {PAY_METHODS.map((m) => {
                      const active = method === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setMethod(m.id)}
                          className="flex items-center gap-3 rounded-2xl border-2 p-3 text-start transition-colors"
                          style={
                            active
                              ? { borderColor: accent, backgroundColor: ink(0.03) }
                              : { borderColor: ink(0.12), backgroundColor: 'transparent' }
                          }
                          data-pay-method={m.id}
                        >
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                            style={{ backgroundColor: active ? accent : ink(0.06), color: active ? onAccent : textColor }}
                          >
                            {m.icon}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-black">{st(m.label)}</span>
                            <span className="block text-[11px] font-bold opacity-70">{st(m.hint)}</span>
                          </span>
                          <span
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2"
                            style={{ borderColor: active ? accent : ink(0.25), backgroundColor: active ? accent : 'transparent' }}
                          >
                            {active && <Check className="h-3.5 w-3.5" strokeWidth={3} style={{ color: onAccent }} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Totals. */}
                <div className="flex flex-col gap-1.5 rounded-2xl p-3 text-sm font-bold" style={{ backgroundColor: ink(0.05) }}>
                  <span className="flex items-center justify-between">
                    <span className="opacity-70">{st('المجموع الفرعي')}</span>
                    <span className="tabular-nums" dir="ltr">
                      <NumberFlow value={subtotal} locales="en-US" format={{ useGrouping: true }} /> {st('ج.م')}
                    </span>
                  </span>
                  {prepaid && saving > 0 && (
                    <span className={`flex items-center justify-between ${textColor === '#FFFFFF' ? 'text-emerald-400' : 'text-emerald-700'}`}>
                      <span>{st('خصم الدفع المسبق −5%')}</span>
                      <span className="tabular-nums" dir="ltr">
                        −<NumberFlow value={saving} locales="en-US" format={{ useGrouping: true }} /> {st('ج.م')}
                      </span>
                    </span>
                  )}
                  <span className="mt-1 flex items-center justify-between border-t pt-2 text-base font-black" style={{ borderColor: ink(0.1) }}>
                    <span>{st('الإجمالي')}</span>
                    <span className="tabular-nums" dir="ltr" data-cart-total>
                      <NumberFlow value={total} locales="en-US" format={{ useGrouping: true }} /> {st('ج.م')}
                    </span>
                  </span>
                </div>

                {/* Customer fields (demo only). */}
                <form
                  noValidate
                  className="flex flex-col gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitDemo();
                  }}
                >
                  <label className="sr-only" {...checkoutA11y.labelProps('name')}>
                    {st('الاسم بالكامل')}
                  </label>
                  <input
                    type="text"
                    value={name}
                    {...checkoutA11y.fieldProps('name')}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={st('الاسم بالكامل')}
                    aria-label={st('الاسم بالكامل')}
                    className="h-12 w-full rounded-xl border bg-transparent px-3.5 text-base font-bold outline-none placeholder:opacity-70"
                    style={{ borderColor: ink(0.18) }}
                    data-demo-field="name"
                  />
                  {checkoutA11y.errorEl('name')}
                  <label className="sr-only" {...checkoutA11y.labelProps('phone')}>
                    {st('رقم الموبايل')}
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    {...checkoutA11y.fieldProps('phone')}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={st('رقم الموبايل')}
                    aria-label={st('رقم الموبايل')}
                    dir="ltr"
                    className="h-12 w-full rounded-xl border bg-transparent px-3.5 text-base font-bold outline-none placeholder:opacity-70"
                    style={{ borderColor: ink(0.18) }}
                    data-demo-field="phone"
                  />
                  {checkoutA11y.errorEl('phone')}
                  <label className="sr-only" {...checkoutA11y.labelProps('address')}>
                    {st('العنوان')}
                  </label>
                  <input
                    type="text"
                    value={address}
                    {...checkoutA11y.fieldProps('address', undefined, { required: false })}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={st('العنوان (اختياري)')}
                    aria-label={st('العنوان')}
                    className="h-12 w-full rounded-xl border bg-transparent px-3.5 text-base font-bold outline-none placeholder:opacity-70"
                    style={{ borderColor: ink(0.18) }}
                    data-demo-field="address"
                  />
                  {checkoutA11y.errorEl('address')}
                {error && (
                  <p className={`text-center text-xs font-black ${textColor === '#FFFFFF' ? 'text-red-300' : 'text-red-700'}`} role="alert">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  className="flex h-[52px] items-center justify-center gap-2 rounded-full text-sm font-black shadow-lg"
                  style={{ backgroundColor: accent, color: onAccent }}
                  data-demo-submit
                >
                  {st('تأكيد الطلب التجريبي —')} <span dir="ltr">{total} {st('ج.م')}</span>
                </button>
                <p className="text-center text-[11px] leading-relaxed font-bold opacity-70">
                  {st('محاكاة فقط — لن يتم إرسال أي طلب حقيقي أو خصم أي مبلغ.')}
                </p>
                </form>
              </>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
};
