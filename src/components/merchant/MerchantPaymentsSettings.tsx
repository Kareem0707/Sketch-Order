// MerchantPaymentsSettings (2026-12-15, Module 2B) — the 4 uniform
// payment-method toggle cards inside /portal/:slug -> الشحن وطرق الدفع.
// Strict Sketch Order tokens (ink / paper / orange), zero rainbow:
// card logos render monochrome. Validation + persistence live in the
// portal save handler (lib/merchantPayments.validatePaymentSettings).
import React from 'react';
import { Banknote, CreditCard, Landmark, ShieldCheck, Smartphone } from 'lucide-react';
import {
  checkPaymentUrl,
  type PaymentLinkKind,
} from '../../utils/payment-url-guard';
import type {
  AcceptedCard,
  MerchantPaymentSettings,
  OnlineGatewayProvider,
} from '../../lib/merchantPayments';
import { SketchSelect } from '../ui/SketchSelect';

interface Props {
  value: MerchantPaymentSettings;
  onChange: (next: MerchantPaymentSettings) => void;
  dark?: boolean;
}

const inputCls =
  'w-full p-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-transparent font-bold text-xs outline-none focus:border-[#D9722B]';
const labelCls = 'block font-black text-[11px] mb-1 opacity-80';

const Toggle: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  dataKey: string;
}> = ({ checked, onChange, label, dataKey }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    data-payment-switch={dataKey}
    onClick={() => onChange(!checked)}
    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-[#C2410C]' : 'bg-black/20 dark:bg-white/20'}`}
  >
    <span
      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'inset-inline-start-[22px] start-[22px]' : 'start-0.5'}`}
      style={{ insetInlineStart: checked ? 22 : 2 }}
    />
  </button>
);

const CardShell: React.FC<{
  icon: React.ReactNode;
  title: string;
  hint: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  dataKey: string;
  children?: React.ReactNode;
}> = ({ icon, title, hint, enabled, onToggle, dataKey, children }) => (
  <div
    data-payment-card={dataKey}
    className={`rounded-2xl border-2 p-4 space-y-3 transition-colors ${enabled ? 'border-[#0F0F0F] dark:border-[#444444]' : 'border-black/10 dark:border-white/10 opacity-80'}`}
  >
    <div className="flex items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#141517] text-white dark:bg-white dark:text-[#141517]">
        {icon}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-heading font-black text-sm">{title}</span>
        <span className="block text-[11px] font-bold opacity-60 leading-relaxed">{hint}</span>
      </span>
      <span className={`text-[11px] font-black ${enabled ? 'text-[#C2410C] dark:text-[#E88B4D]' : 'opacity-50'}`}>
        {enabled ? 'مفعّلة' : 'مقفولة'}
      </span>
      <Toggle checked={enabled} onChange={onToggle} label={title} dataKey={dataKey} />
    </div>
    {enabled && children}
  </div>
);

const NumField: React.FC<{
  label: string;
  value: number | undefined;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  dataKey: string;
}> = ({ label, value, onChange, min = 0, max, dataKey }) => (
  <label className="block">
    <span className={labelCls}>{label}</span>
    <input
      type="number"
      inputMode="numeric"
      dir="ltr"
      min={min}
      max={max}
      data-payment-field={dataKey}
      value={value ?? 0}
      onChange={(e) => onChange(Math.max(min, Math.min(max ?? 100000, Number(e.target.value) || 0)))}
      className={`${inputCls} tabular-nums text-left`}
    />
  </label>
);

const ReceiptToggle: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  dataKey: string;
}> = ({ checked, onChange, dataKey }) => (
  <label className="flex items-center gap-2 font-black text-xs cursor-pointer">
    <input
      type="checkbox"
      data-payment-field={dataKey}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="h-4 w-4 accent-[#C2410C]"
    />
    طلب صورة إيصال التحويل من الزبون
  </label>
);

/** Module 2: live allowlist verdict under a payment-link input —
 *  green verified-host pill, or the exact Arabic rejection. */
const PaymentHostPill: React.FC<{ value: string; kind: PaymentLinkKind }> = ({
  value,
  kind,
}) => {
  if (!value.trim()) return null;
  const verdict = checkPaymentUrl(value, kind);
  if (!verdict.ok) {
    return (
      <span role="alert" data-payment-host-pill="rejected" className="mt-1.5 block text-[11px] font-black leading-relaxed text-red-600 dark:text-red-400">
        {verdict.messageAr}
      </span>
    );
  }
  return (
    <span
      data-payment-host-pill="verified"
      className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-600/40 bg-emerald-600/10 px-2 py-0.5 text-[11px] font-black text-emerald-700 dark:text-emerald-300"
    >
      <ShieldCheck className="h-3.5 w-3.5" />
      دومين دفع معتمد: <span dir="ltr">{verdict.host}</span>
    </span>
  );
};

const CARD_LABELS: Array<[AcceptedCard, string]> = [
  ['visa', 'Visa'],
  ['mastercard', 'Mastercard'],
  ['meeza', 'Meeza'],
  ['apple_pay', 'Apple Pay'],
];

export const MerchantPaymentsSettings: React.FC<Props> = ({ value, onChange, dark }) => {
  const set = (patch: Partial<MerchantPaymentSettings>) => onChange({ ...value, ...patch });
  const og = value.onlineGateway;
  return (
    <div className="space-y-3" data-merchant-payments>
      {/* Card 1 — COD */}
      <CardShell
        dataKey="cod"
        icon={<Banknote className="h-4.5 w-4.5" />}
        title="الدفع عند الاستلام (COD)"
        hint="الزبون يدفع كاش للمندوب وقت التسليم."
        enabled={value.cod.enabled}
        onToggle={(v) => set({ cod: { ...value.cod, enabled: v } })}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <NumField
            label="رسوم إضافية عند الاستلام (ج.م) — اختياري"
            value={value.cod.extraFeeEgp}
            dataKey="cod-extra-fee"
            onChange={(v) => set({ cod: { ...value.cod, extraFeeEgp: v } })}
          />
          <label className="block">
            <span className={labelCls}>ملاحظة للزبون (اختياري)</span>
            <input
              data-payment-field="cod-note"
              value={value.cod.noteAr ?? ''}
              placeholder="مثال: جهّز المبلغ كاش للمندوب"
              onChange={(e) => set({ cod: { ...value.cod, noteAr: e.target.value } })}
              className={inputCls}
            />
          </label>
        </div>
      </CardShell>

      {/* Card 2 — InstaPay */}
      <CardShell
        dataKey="instapay"
        icon={<Landmark className="h-4.5 w-4.5" />}
        title="إنستاباي (InstaPay)"
        hint="الزبون يحوّل على حسابك أنت قبل الشحن."
        enabled={value.instapay.enabled}
        onToggle={(v) => set({ instapay: { ...value.instapay, enabled: v } })}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className={labelCls}>رقم الهاتف أو عنوان إنستاباي (IPA) *</span>
            <input
              dir="ltr"
              data-payment-field="instapay-account"
              value={value.instapay.accountValue}
              placeholder="010xxxxxxxx أو store@instapay"
              onChange={(e) => set({ instapay: { ...value.instapay, accountValue: e.target.value } })}
              className={`${inputCls} text-left tabular-nums`}
            />
          </label>
          <label className="block">
            <span className={labelCls}>اسم صاحب الحساب</span>
            <input
              data-payment-field="instapay-name"
              value={value.instapay.accountName ?? ''}
              placeholder="الاسم اللي هيظهر للزبون للتحقق"
              onChange={(e) => set({ instapay: { ...value.instapay, accountName: e.target.value } })}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className={labelCls}>رابط إنستاباي (اختياري)</span>
            <input
              dir="ltr"
              data-payment-field="instapay-link"
              value={value.instapay.paymentLink ?? ''}
              placeholder="https://ipn.eg/..."
              onChange={(e) => set({ instapay: { ...value.instapay, paymentLink: e.target.value } })}
              className={`${inputCls} text-left`}
            />
            <PaymentHostPill value={value.instapay.paymentLink ?? ''} kind="instapay" />
          </label>
          <NumField
            label="خصم الدفع المسبق % (0 - 20)"
            value={value.instapay.discountPct}
            max={20}
            dataKey="instapay-discount"
            onChange={(v) => set({ instapay: { ...value.instapay, discountPct: v } })}
          />
        </div>
        <ReceiptToggle
          dataKey="instapay-require-receipt"
          checked={value.instapay.requireReceipt}
          onChange={(v) => set({ instapay: { ...value.instapay, requireReceipt: v } })}
        />
      </CardShell>

      {/* Card 3 — Vodafone Cash */}
      <CardShell
        dataKey="vodafoneCash"
        icon={<Smartphone className="h-4.5 w-4.5" />}
        title="فودافون كاش (Vodafone Cash)"
        hint="الزبون يحوّل على محفظتك أنت قبل الشحن."
        enabled={value.vodafoneCash.enabled}
        onToggle={(v) => set({ vodafoneCash: { ...value.vodafoneCash, enabled: v } })}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className={labelCls}>رقم محفظة فودافون كاش *</span>
            <input
              dir="ltr"
              inputMode="tel"
              data-payment-field="vodafone-wallet"
              value={value.vodafoneCash.walletNumber}
              placeholder="010xxxxxxxx"
              onChange={(e) => set({ vodafoneCash: { ...value.vodafoneCash, walletNumber: e.target.value } })}
              className={`${inputCls} text-left tabular-nums`}
            />
          </label>
          <NumField
            label="خصم الدفع المسبق % (0 - 20)"
            value={value.vodafoneCash.discountPct}
            max={20}
            dataKey="vodafone-discount"
            onChange={(v) => set({ vodafoneCash: { ...value.vodafoneCash, discountPct: v } })}
          />
        </div>
        <ReceiptToggle
          dataKey="vodafone-require-receipt"
          checked={value.vodafoneCash.requireReceipt}
          onChange={(v) => set({ vodafoneCash: { ...value.vodafoneCash, requireReceipt: v } })}
        />
      </CardShell>

      {/* Card 4 — Online card gateway */}
      <CardShell
        dataKey="onlineGateway"
        icon={<CreditCard className="h-4.5 w-4.5" />}
        title="بوابات الدفع الإلكتروني (فيزا / ماستركارد / ميزة)"
        hint="الزبون يدفع بالبطاقة من رابط بوابة الدفع بتاعتك."
        enabled={og.enabled}
        onToggle={(v) => set({ onlineGateway: { ...og, enabled: v } })}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className={labelCls}>بوابة الدفع</span>
            <SketchSelect
              value={og.provider}
              onChange={(v) => set({ onlineGateway: { ...og, provider: v as OnlineGatewayProvider } })}
              theme={dark ? 'dark' : 'light'}
              aria-label="بوابة الدفع"
              className="w-full p-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-transparent font-bold text-xs"
              dataAttributes={{ 'data-payment-field': 'gateway-provider' }}
              options={[
                { value: 'paymob', label: 'Paymob' },
                { value: 'kashier', label: 'Kashier' },
                { value: 'fawry', label: 'Fawry' },
                { value: 'custom_link', label: 'رابط دفع مباشر' },
              ]}
            />
          </div>
          <label className="block">
            <span className={labelCls}>رابط الدفع / رابط تحصيل الكروت *</span>
            <input
              dir="ltr"
              data-payment-field="gateway-url"
              value={og.checkoutUrl ?? ''}
              placeholder="https://..."
              onChange={(e) => set({ onlineGateway: { ...og, checkoutUrl: e.target.value } })}
              className={`${inputCls} text-left`}
            />
            <PaymentHostPill value={og.checkoutUrl ?? ''} kind="gateway" />
          </label>
          <label className="block sm:col-span-2">
            <span className={labelCls}>رقم التاجر / المفتاح العام عند البوابة (اختياري)</span>
            <input
              dir="ltr"
              data-payment-field="gateway-merchant-id"
              value={og.publicKeyOrMerchantId ?? ''}
              placeholder="Merchant ID"
              onChange={(e) => set({ onlineGateway: { ...og, publicKeyOrMerchantId: e.target.value } })}
              className={`${inputCls} text-left tabular-nums`}
            />
          </label>
        </div>
        <div>
          <span className={labelCls}>البطاقات المقبولة</span>
          <div className="flex flex-wrap gap-1.5">
            {CARD_LABELS.map(([card, label]) => {
              const active = og.acceptedCards.includes(card);
              return (
                <button
                  key={card}
                  type="button"
                  aria-pressed={active}
                  data-accepted-card={card}
                  onClick={() =>
                    set({
                      onlineGateway: {
                        ...og,
                        acceptedCards: active
                          ? og.acceptedCards.filter((c) => c !== card)
                          : [...og.acceptedCards, card],
                      },
                    })
                  }
                  className={`rounded-full border px-3 py-1.5 text-[11px] font-black grayscale transition-colors ${active ? 'bg-[#141517] text-white border-[#141517] dark:bg-white dark:text-[#141517] dark:border-white' : 'border-black/20 dark:border-white/20 opacity-60'}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </CardShell>
      <p className="text-[11px] font-bold opacity-60">
        الأرقام والروابط دي بتاعتك أنت كتاجر — الزبون هيحوّل ويدفع عليها مباشرة، والطلب هيوصلك هنا في أوردرات الزبائن.
      </p>
    </div>
  );
};
