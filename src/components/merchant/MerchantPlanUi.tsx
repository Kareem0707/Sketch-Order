// Merchant portal — plan preview switcher, economy lock, quota meter.
// Every lock carries ONE upgrade CTA — «ترقية للباقة الاحترافية الآن ←» —
// opening PlanUpgradeModal (pay the Pro−Economy difference, upload
// the receipt, admin approves). The old WhatsApp + «شوف الباقات»
// buttons are gone from the portal (2026-12-15). Outside the portal
// (demo preview, no store to upgrade) the same single button links
// to the pricing section instead of opening a modal it cannot submit.
import React from 'react';
import { Crown, Lock } from 'lucide-react';
import {
  MERCHANT_PLAN_PRICE_EGP,
  UPGRADE_ORDER_LINK,
  type MerchantPlanId,
  type QuotaState,
} from '../../config/merchant-plans';
import { effectivePlan, usePricingState } from '../../lib/pricingPlans';
import { useLanguage } from '../../i18n';
import { formatNum } from '../../utils/format-numbers';

/** Live upgrade difference (published Pro − Economy), never a
 *  hard-coded figure that drifts when prices change. */
export function useUpgradeDiffEgp(): number | null {
  const pricing = usePricingState();
  if (pricing.status !== 'ready') return null;
  const economy =
    effectivePlan('economy').currentPriceEgp ?? MERCHANT_PLAN_PRICE_EGP.economy ?? 3500;
  const pro = effectivePlan('pro').currentPriceEgp ?? MERCHANT_PLAN_PRICE_EGP.pro ?? 4800;
  return pro - economy;
}

/** The single upgrade button used by every economy lock/quota. */
export const PlanUpgradeButton: React.FC<{
  /** null = render nothing (admin support view). */
  onUpgrade?: (() => void) | null;
  className?: string;
}> = ({ onUpgrade, className }) => {
  const { t } = useLanguage();
  if (onUpgrade === null) return null;
  const cls =
    className ??
    'inline-flex items-center gap-1.5 rounded-xl bg-[#C2410C] px-4 py-2 text-xs font-black text-white shadow-sm transition-transform active:scale-95';
  if (!onUpgrade) {
    return (
      <a href={UPGRADE_ORDER_LINK} data-upgrade-cta="plan-upgrade" className={cls}>
        <Crown className="h-4 w-4" />
        {t('preview.upgradeToPro')}
      </a>
    );
  }
  return (
    <button type="button" onClick={onUpgrade} data-upgrade-cta="plan-upgrade" className={cls}>
      <Crown className="h-4 w-4" />
      {t('preview.upgradeToPro')}
    </button>
  );
};

const PLANS: MerchantPlanId[] = ['economy', 'pro', 'custom'];

/** Preview-only plan switcher (demo + portal preview). Switching never
 *  changes the store's real plan — it only re-renders locks/quotas. */
export const PlanPreviewSwitcher: React.FC<{
  value: MerchantPlanId;
  onChange: (plan: MerchantPlanId) => void;
  realPlan?: MerchantPlanId;
  dark?: boolean;
}> = ({ value, onChange, realPlan, dark }) => {
  const { t } = useLanguage();
  return (
  <div
    data-plan-preview-switcher
    data-preview-plan={value}
    className={`inline-flex items-center gap-1 rounded-full border-2 p-1 ${
      dark ? 'border-[#333333] bg-[#1C1C1C]' : 'border-[#0F0F0F]/20 bg-white'
    }`}
    role="group"
    aria-label={t('preview.planPreview')}
  >
    <span className="px-2 text-[11px] font-black opacity-60">{t('preview.planPreview')}:</span>
    {PLANS.map((plan) => (
      <button
        key={plan}
        type="button"
        data-plan-preview={plan}
        aria-pressed={value === plan}
        onClick={() => onChange(plan)}
        className={`rounded-full px-3 py-1.5 text-[11px] font-black whitespace-nowrap transition-colors ${
          value === plan
            ? 'bg-[#C2410C] text-white'
            : 'opacity-70 hover:opacity-100'
        }`}
      >
        {t(`preview.plan.${plan}`)}
        {realPlan === plan ? ' •' : ''}
      </button>
    ))}
  </div>
  );
};

/** Locked feature with ONE upgrade CTA. No blurred/grey placeholder
 *  preview behind the lock — just the feature name, why Pro helps,
 *  and the single upgrade button. `children` is accepted for call-site
 *  compatibility but intentionally never rendered. */
export const LockedFeature: React.FC<{
  featureAr: string;
  storeName: string;
  dark?: boolean;
  /** Opens PlanUpgradeModal in the merchant portal. null = no button
   *  (admin support view — only the owner can submit an upgrade). */
  onUpgrade?: (() => void) | null;
  children?: React.ReactNode;
}> = ({ featureAr, dark, onUpgrade }) => {
  const { t } = useLanguage();
  const diffEgp = useUpgradeDiffEgp();
  return (
  <div
    data-locked-feature={featureAr}
    className={`rounded-2xl border-2 border-dashed ${
      dark ? 'border-[#333333] bg-[#1C1C1C]' : 'border-[#0F0F0F]/25 bg-white'
    }`}
  >
    <div className="flex flex-col items-center justify-center gap-2 p-5 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#D9722B]/15 text-[#C2410C] dark:text-[#E88B4D]">
        <Lock className="h-5 w-5" />
      </span>
      <p className="text-sm font-black">{t('preview.lockedFeatureTitle', { feature: featureAr })}</p>
      <p className="max-w-sm text-[11px] font-bold opacity-70">
        {onUpgrade === null
          ? t('preview.lockedFeatureOwner')
          : diffEgp === null ? 'جار تحميل سعر الترقية…' : t('preview.lockedFeatureBody', { diff: formatNum(diffEgp) })}
      </p>
      {onUpgrade !== null && <PlanUpgradeButton onUpgrade={onUpgrade} />}
    </div>
  </div>
  );
};

/** ONE unified Pro upgrade card (Overview): COGS/profit + peak-hours
 *  (and the other Pro perks) as bullets, ONE upgrade button opening
 *  PlanUpgradeModal. Replaces the separate lock cards. */
export const UnifiedProUpgradeCard: React.FC<{
  dark?: boolean;
  onUpgrade?: (() => void) | null;
}> = ({ dark, onUpgrade }) => {
  const diffEgp = useUpgradeDiffEgp();
  const perks = [
    'حساب التكلفة وصافي الربح لكل طلب',
    'تحليل ساعات الذروة — اعرف أنسب وقت للإعلانات والعروض',
    'تحليلات مبيعات كاملة لمتجرك',
    'منتجات وتصنيفات بعدد غير محدود',
    'أكواد خصم وإعداد طرق الدفع بأرقامك',
  ];
  return (
    <div
      data-unified-pro-upgrade
      className={`rounded-2xl border-2 border-dashed p-5 space-y-3 ${
        dark ? 'border-[#333333] bg-[#1C1C1C]' : 'border-[#0F0F0F]/25 bg-white'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#D9722B]/15 text-[#C2410C] dark:text-[#E88B4D]">
          <Crown className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-black">أدوات الباقة الاحترافية Pro</p>
          <p className="text-[11px] font-bold opacity-70">
            {onUpgrade === null
              ? 'الأدوات دي بتتفعّل لما صاحب المتجر يرقّي باقته للاحترافية.'
              : diffEgp === null ? 'جار تحميل سعر الترقية…' : `ادفع فرق الباقة بس (${formatNum(diffEgp)} ج.م) وفعّل كل ده مرة واحدة:`}
          </p>
        </div>
      </div>
      <ul className="space-y-1.5 text-xs font-bold">
        {perks.map((perk) => (
          <li key={perk} className="flex items-start gap-2">
            <span aria-hidden className="mt-0.5 text-[#C2410C] dark:text-[#E88B4D]">✓</span>
            <span>{perk}</span>
          </li>
        ))}
      </ul>
      {onUpgrade !== null && <PlanUpgradeButton onUpgrade={onUpgrade} />}
    </div>
  );
};

/** Quota meter (categories/products). Unlimited plans show ∞. */
export const QuotaMeter: React.FC<{
  labelAr: string;
  quota: QuotaState;
  storeName: string;
  featureAr: string;
  /** Opens PlanUpgradeModal in the merchant portal. null = no button. */
  onUpgrade?: (() => void) | null;
}> = ({ labelAr, quota, onUpgrade }) => (
  <div data-quota-meter={labelAr} className="space-y-1.5">
    <div className="flex items-center justify-between text-xs font-black">
      <span>{labelAr}</span>
      <span className="">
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
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] font-bold text-red-700 dark:text-red-400">
          وصلت للحد الأقصى في باقتك — الاحترافية بعدد غير محدود.
        </p>
        {onUpgrade !== null && (
          <PlanUpgradeButton
            onUpgrade={onUpgrade}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C2410C] px-3 py-1.5 text-[11px] font-black text-white shadow-sm transition-transform active:scale-95"
          />
        )}
      </div>
    )}
  </div>
);
