// M5 Merchant OS — plan preview switcher, economy lock, quota meter.
// Every lock carries a working upgrade CTA (WhatsApp + pricing order
// link) — never a dead button.
import React from 'react';
import { Lock, MessageCircle } from 'lucide-react';
import {
  MERCHANT_PLAN_LABEL_AR,
  UPGRADE_ORDER_LINK,
  upgradeWhatsAppUrl,
  type MerchantPlanId,
  type QuotaState,
} from '../../config/merchant-plans';

const PLANS: MerchantPlanId[] = ['economy', 'pro', 'custom'];

/** Preview-only plan switcher (demo + portal preview). Switching never
 *  changes the store's real plan — it only re-renders locks/quotas. */
export const PlanPreviewSwitcher: React.FC<{
  value: MerchantPlanId;
  onChange: (plan: MerchantPlanId) => void;
  realPlan?: MerchantPlanId;
  dark?: boolean;
}> = ({ value, onChange, realPlan, dark }) => (
  <div
    data-plan-preview-switcher
    data-preview-plan={value}
    className={`inline-flex items-center gap-1 rounded-full border-2 p-1 ${
      dark ? 'border-[#333333] bg-[#1C1C1C]' : 'border-[#0F0F0F]/20 bg-white'
    }`}
    role="group"
    aria-label="معاينة الباقة"
  >
    <span className="px-2 text-[10px] font-black opacity-60">معاينة الباقة:</span>
    {PLANS.map((plan) => (
      <button
        key={plan}
        type="button"
        data-plan-preview={plan}
        aria-pressed={value === plan}
        onClick={() => onChange(plan)}
        className={`rounded-full px-3 py-1.5 text-[11px] font-black whitespace-nowrap transition-colors ${
          value === plan
            ? 'bg-[#D9722B] text-white'
            : 'opacity-70 hover:opacity-100'
        }`}
      >
        {MERCHANT_PLAN_LABEL_AR[plan]}
        {realPlan === plan ? ' •' : ''}
      </button>
    ))}
  </div>
);

/** Blurred locked feature with upgrade CTA. Children render blurred
 *  behind the lock so the merchant sees what Pro unlocks. */
export const LockedFeature: React.FC<{
  featureAr: string;
  storeName: string;
  dark?: boolean;
  children?: React.ReactNode;
}> = ({ featureAr, storeName, dark, children }) => (
  <div
    data-locked-feature={featureAr}
    className={`relative overflow-hidden rounded-2xl border-2 border-dashed ${
      dark ? 'border-[#333333] bg-[#1C1C1C]' : 'border-[#0F0F0F]/25 bg-white'
    }`}
  >
    {children ? (
      <div aria-hidden className="pointer-events-none select-none blur-[6px] opacity-60">
        {children}
      </div>
    ) : null}
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#D9722B]/15 text-[#D9722B]">
        <Lock className="h-5 w-5" />
      </span>
      <p className="text-sm font-black">{featureAr} — متاحة في الباقة الاحترافية Pro</p>
      <p className="max-w-sm text-[11px] font-bold opacity-70">
        رقّي متجرك للاحترافية (2,400 ج.م) وفعّل الميزة دي وكل أدوات Merchant OS.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <a
          href={upgradeWhatsAppUrl(storeName, featureAr)}
          target="_blank"
          rel="noreferrer"
          data-upgrade-cta="whatsapp"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#D9722B] px-4 py-2 text-xs font-black text-white shadow-sm transition-transform active:scale-95"
        >
          <MessageCircle className="h-4 w-4" />
          رقّي عبر واتساب
        </a>
        <a
          href={UPGRADE_ORDER_LINK}
          data-upgrade-cta="order"
          className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-4 py-2 text-xs font-black ${
            dark ? 'border-[#333333]' : 'border-[#0F0F0F]/25'
          }`}
        >
          شوف الباقات واطلب
        </a>
      </div>
    </div>
  </div>
);

/** Quota meter (categories/products). Unlimited plans show ∞. */
export const QuotaMeter: React.FC<{
  labelAr: string;
  quota: QuotaState;
  storeName: string;
  featureAr: string;
}> = ({ labelAr, quota, storeName, featureAr }) => (
  <div data-quota-meter={labelAr} className="space-y-1.5">
    <div className="flex items-center justify-between text-xs font-black">
      <span>{labelAr}</span>
      <span className="font-mono">
        {quota.used} / {quota.unlimited ? '∞' : quota.max}
      </span>
    </div>
    {!quota.unlimited && (
      <div className="h-2.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
        <div
          className={`h-full rounded-full transition-all ${
            quota.atLimit ? 'bg-red-500' : quota.ratio >= 0.8 ? 'bg-amber-500' : 'bg-[#D9722B]'
          }`}
          style={{ width: `${Math.round(quota.ratio * 100)}%` }}
        />
      </div>
    )}
    {quota.atLimit && (
      <p className="text-[11px] font-bold text-red-500">
        وصلت للحد الأقصى في باقتك.{' '}
        <a
          href={upgradeWhatsAppUrl(storeName, featureAr)}
          target="_blank"
          rel="noreferrer"
          data-upgrade-cta="whatsapp"
          className="underline"
        >
          رقّي لـ Pro لعدد غير محدود
        </a>
      </p>
    )}
  </div>
);
