// CodQuickOrder — (k) 1-step COD quick-order form.
//
// Maps onto the EXISTING tenant order flow: the parent builds a
// TenantCustomerOrder from the submitted lines + total and calls
// submitTenantOrder — this component never touches Supabase or the
// website-order payment methods (InstaPay / Vodafone Cash stay
// untouched). COD here is the storefront's quick-order UX, not a new
// platform payment method.

import React, { useMemo, useState } from 'react';
import { SketchSelect } from '../ui/SketchSelect';
import { CheckCircle2 } from 'lucide-react';
import type { CustomProduct } from '../../types';
// Stage 1 K: helpers from lib/codShipping, NOT templateFeatures —
// this component is statically imported by TenantLiveStore, and
// templateFeatures is the whole per-template config table
// (dynamic-imported by the store on purpose, Pass B).
import { codShipping, qtyOptionTotal, type QtyOption } from '../../lib/codShipping';
import { useShippingSettings } from './shippingSettingsContext';
import { useCheckoutA11y } from './checkoutFieldA11y';
import { localizeCurrencyText, storeCurrencyLabel, useStoreLanguage } from './storeLanguage';
import { safeFiniteNonNeg } from '../../lib/safe';
import { useStoreContactNumbers } from '../../lib/storeContact';

export interface CodLineInput {
  product: CustomProduct;
  size: string;
  color: string;
  qty: number;
  unitPrice: number;
}

export interface CodFields {
  name: string;
  phone: string;
  governorate: string;
  address: string;
}

export interface CodOrder {
  lines: CodLineInput[];
  total: number;
  discountNote?: string;
  /** Total already includes merchant COD extra fee. */
  codFeeIncluded?: boolean;
}

export type CodSubmitResult = { ok: boolean; orderId?: string; error?: string };

// Stage 1 G/K: the store_checkout Turnstile gate lives in
// ./codTurnstileGate (tiny module) so TenantLiveStore can provide
// it without statically importing this whole form into the store
// closure. Re-exported here so paradigm importers are unchanged.
import { useCodTurnstileGate } from './codTurnstileGate';
export {
  CodTurnstileGateContext,
  CodTurnstileGateProvider,
  useCodTurnstileGate,
  type CodTurnstileGate,
} from './codTurnstileGate';

interface CodQuickOrderProps {
  /** Lines to order (single product or outfit pieces). */
  lines: CodLineInput[];
  /** Qty selector for a single product (Frame 2-piece / Volt 2–3 pc). */
  qtyOptions?: QtyOption[];
  currency: string;
  accent: string;
  onAccText: string;
  freeShippingThreshold?: number;
  /** Pre-discounted total (outfit bundle total). Overrides line sums. */
  totalOverride?: number;
  discountNote?: string;
  formatPrice?: (n: number) => string;
  onSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
  onDone?: () => void;
}

const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];

export const CodQuickOrder: React.FC<CodQuickOrderProps> = ({
  lines,
  qtyOptions,
  currency,
  accent,
  onAccText,
  freeShippingThreshold,
  totalOverride,
  discountNote,
  formatPrice,
  onSubmit,
  onDone,
}) => {
  const { st, lang: storeLang } = useStoreLanguage();
  const codTurnstileReady = useCodTurnstileGate();
  const { isDemo } = useStoreContactNumbers();
  const checkoutA11y = useCheckoutA11y();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(GOVERNORATES[0]);
  const [address, setAddress] = useState('');
  const [qtyIdx, setQtyIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fmt = (n: number) =>
    formatPrice ? localizeCurrencyText(formatPrice(n), storeLang) : `${n} ${storeCurrencyLabel(currency, storeLang)}`;
  // FLOW-41: merchant shipping fees (shipping_rates_json) + COD fee.
  const { settings: merchantSettings, codExtraFeeEgp } = useShippingSettings();
  const shipOpts = { governorate, settings: merchantSettings };
  const codFee = safeFiniteNonNeg(codExtraFeeEgp);

  const computed = useMemo(() => {
    if (totalOverride !== undefined) {
      const shipping = codShipping(totalOverride, freeShippingThreshold, false, shipOpts);
      return { linesOut: lines, subtotal: totalOverride, shipping, total: totalOverride + shipping + codFee, note: discountNote };
    }
    const option = qtyOptions?.[qtyIdx];
    const base = lines[0];
    if (!base) return { linesOut: lines, subtotal: 0, shipping: 0, total: 0, note: undefined };
    if (!option || option.qty <= 1) {
      const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
      const shipping = codShipping(subtotal, freeShippingThreshold, false, shipOpts);
      return { linesOut: lines, subtotal, shipping, total: subtotal + shipping + codFee, note: undefined };
    }
    // Bake the qty saving into the unit price so order lines stay
    // consistent with the order total. When the total does not divide
    // evenly (Kicks 2 pairs: 2,235 / 2 = 1,117.5), split into two
    // lines — the first `remainder` units at ceil, the rest at floor —
    // so the lines sum EXACTLY to the total (no ±1 EGP drift).
    const total = qtyOptionTotal(base.unitPrice, option);
    const unitFloor = Math.floor(total / option.qty);
    const remainder = total - unitFloor * option.qty;
    const linesOut: CodLineInput[] =
      remainder === 0
        ? [{ ...base, qty: option.qty, unitPrice: unitFloor }]
        : [
            { ...base, qty: remainder, unitPrice: unitFloor + 1 },
            { ...base, qty: option.qty - remainder, unitPrice: unitFloor },
          ];
    const shipping = codShipping(total, freeShippingThreshold, option.freeShip ?? false, shipOpts);
    const note = option.thirdHalf
      ? st('الثالثة بنصف الثمن')
      : option.percent
        ? storeLang === 'en' ? `Quantity discount ${option.percent}%` : `خصم كمية ${option.percent}%`
        : option.saveAmount
          ? storeLang === 'en' ? `Quantity discount ${option.saveAmount} EGP` : `خصم كمية ${option.saveAmount} ج.م`
          : undefined;
    return { linesOut, subtotal: total, shipping, total: total + shipping + codFee, note };
  }, [lines, qtyOptions, qtyIdx, totalOverride, freeShippingThreshold, discountNote, governorate, merchantSettings, codFee, st, storeLang]);

  if (doneId) {
    return (
      <div className="rounded-2xl border border-black/10 p-4 text-center space-y-2">
        <CheckCircle2 className="w-10 h-10 mx-auto" style={{ color: accent }} />
        <p className="font-black text-base">{isDemo ? st('محاكاة طلب تجريبي ناجحة ✓') : st('تم استلام طلبك بنجاح')}</p>
        <p className="text-xs font-bold opacity-70">{st('رقم الطلب:')} {doneId}</p>
        {isDemo ? (
          <p data-demo-checkout-notice className="text-xs font-black">{st('معاينة تجريبية — لم يتم إرسال أي طلب حقيقي')}</p>
        ) : (
          <p className="text-xs font-bold opacity-70">{st('هنتواصل معاك للتأكيد، والدفع عند الاستلام')}</p>
        )}
        {onDone && (
          <button
            type="button"
            onClick={onDone}
            className="px-5 py-2.5 rounded-full text-white font-black text-xs"
            style={{ backgroundColor: accent }}
          >
            {st('متابعة التسوق')}
          </button>
        )}
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !codTurnstileReady) return;
    if (!checkoutA11y.validate({ name, phone, address }, { lang: storeLang })) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await onSubmit(
        { name: name.trim(), phone: phone.trim(), governorate, address: address.trim() },
        { lines: computed.linesOut, total: computed.total, discountNote: computed.note, codFeeIncluded: true },
      );
      if (res.ok && res.orderId) setDoneId(res.orderId);
      else setError(res.error ?? st('تعذر إرسال الطلب — حاول مرة أخرى'));
    } catch {
      setError(st('تعذر إرسال الطلب — حاول مرة أخرى'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="rounded-2xl border border-black/10 p-3 space-y-2.5">
      <p className="font-black text-sm">{st('اطلب فوراً — الدفع عند الاستلام')}</p>
      {isDemo && (
        <p data-demo-checkout-notice role="note" className="rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-[11px] font-black leading-relaxed">
          {st('معاينة تجريبية — ده طلب تجريبي (Demo) ومش هيتبعت أي طلب حقيقي')}
        </p>
      )}
      {qtyOptions && qtyOptions.length > 1 && lines[0] && (
        <div className="space-y-1.5">
          {qtyOptions.map((opt, i) => {
            const total = qtyOptionTotal(lines[0].unitPrice, opt);
            const was = lines[0].unitPrice * opt.qty;
            return (
              <button
                key={opt.qty}
                type="button"
                onClick={() => setQtyIdx(i)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-black transition-all ${
                  qtyIdx === i ? 'border-transparent text-white' : 'border-black/15'
                }`}
                style={qtyIdx === i ? { backgroundColor: accent, color: onAccText } : undefined}
              >
                <span>
                  {opt.qty === 1 ? st('قطعة واحدة') : opt.qty === 2 ? st('قطعتين') : storeLang === 'en' ? `${opt.qty} pieces` : `${opt.qty} قطع`}
                  {opt.thirdHalf ? st(' — الثالثة بنصف الثمن') : ''}
                  {opt.percent ? (storeLang === 'en' ? ` — save ${opt.percent}%` : ` — وفر ${opt.percent}%`) : ''}
                  {opt.saveAmount ? (storeLang === 'en' ? ` — save ${opt.saveAmount} EGP` : ` — وفر ${opt.saveAmount} ج.م`) : ''}
                  {opt.freeShip ? st(' + شحن مجاني') : ''}
                </span>
                <span>
                  {fmt(total)}
                  {total < was && <span className="line-through opacity-60 mr-1.5 font-bold">{fmt(was)}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs font-bold" {...checkoutA11y.labelProps('name')}>
          {st('الاسم الكامل')}
          <input
            type="text"
            required
            value={name}
            {...checkoutA11y.fieldProps('name')}
            onChange={(e) => setName(e.target.value)}
            placeholder={st('ادخل اسمك بالكامل')}
            className="mt-1 w-full p-2.5 rounded-xl border border-black/20 bg-inherit font-bold text-base"
          />
          {checkoutA11y.errorEl('name')}
        </label>
        <label className="block text-xs font-bold" {...checkoutA11y.labelProps('phone')}>
          {st('رقم الموبايل')}
          <input
            type="tel"
            required
            value={phone}
            {...checkoutA11y.fieldProps('phone')}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="01xxxxxxxxx"
            className="mt-1 w-full p-2.5 rounded-xl border border-black/20 bg-inherit font-bold text-base"
          />
          {checkoutA11y.errorEl('phone')}
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs font-bold" {...checkoutA11y.labelProps('governorate')}>
          {st('المحافظة')}
          <SketchSelect
            id={checkoutA11y.fieldId('governorate')}
            dataAttributes={{ 'data-checkout-field': 'governorate' }}
            value={governorate}
            onChange={(v) => setGovernorate(v)}
            options={GOVERNORATES.map((g) => ({ value: g, label: st(g) }))}
            theme="auto"
            aria-label={st('المحافظة')}
            menuFontFamily="var(--store-font-family, inherit)"
            accentColor={accent}
            className="mt-1 w-full p-2.5 rounded-xl border border-black/20 bg-inherit font-bold text-base"
          />
        </label>
        <label className="block text-xs font-bold" {...checkoutA11y.labelProps('address')}>
          {st('العنوان بالتفصيل')}
          <input
            type="text"
            required
            value={address}
            {...checkoutA11y.fieldProps('address')}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={st('اسم الشارع، رقم المبنى، الشقة')}
            className="mt-1 w-full p-2.5 rounded-xl border border-black/20 bg-inherit font-bold text-base"
          />
          {checkoutA11y.errorEl('address')}
        </label>
      </div>
      <div className="flex items-center justify-between text-xs font-bold px-1">
        <span className="opacity-70">{st('الإجمالي')} {computed.shipping === 0 ? st('— شحن مجاني') : ''}:</span>
        <span className="font-black text-base">{fmt(computed.total)}</span>
      </div>
      {error && <p className="text-xs font-black text-red-600">{error}</p>}
      <button
        type="submit"
        data-primary-cta
        disabled={submitting || computed.linesOut.length === 0 || !codTurnstileReady}
        className="w-full py-3.5 rounded-full text-white font-black text-sm shadow-lg transition-transform active:scale-95 disabled:opacity-50"
        style={{ backgroundColor: accent }}
      >
        {submitting ? st('جاري إرسال الطلب...') : `${st('تأكيد الطلب الآن')} — ${fmt(computed.total)}`}
      </button>
      <p className="text-[11px] font-bold opacity-60 text-center">
        {st('شحن سريع خلال 24-48 ساعة • استبدال مجاني للمقاس')}
      </p>
    </form>
  );
};
