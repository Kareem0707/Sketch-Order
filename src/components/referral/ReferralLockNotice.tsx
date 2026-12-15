// Sketch Order — referral lock explanation (2026-12-15), shared by
// Studio + merchant portal so the locked structure/layout editor
// always explains itself the same way: invite 2 stores with your
// {SLUG}SK code (they get 10% off), each approved/paid referred
// store credits one referral, and 2 credited referrals unlock
// layout editing + the free 2nd-template claim.
import React from 'react';
import { Lock } from 'lucide-react';
import { REFERRAL_UNLOCK_THRESHOLD } from '../../lib/referral';

export interface ReferralLockNoticeProps {
  /** Credited referrals so far (null/undefined = unknown/signed out). */
  credited?: number | null;
  pending?: number | null;
  /** The owner's own referral code, when known (portal). */
  referralCode?: string;
  schemaMissing?: boolean;
  lang?: string;
  dark?: boolean;
}

export const ReferralLockNotice: React.FC<ReferralLockNoticeProps> = ({
  credited,
  pending,
  referralCode,
  schemaMissing,
  lang = 'ar',
  dark,
}) => {
  const ar = lang === 'ar';
  const known = typeof credited === 'number';
  const shown = known ? Math.min(credited, REFERRAL_UNLOCK_THRESHOLD) : 0;
  return (
    <div
      data-referral-lock
      className={`rounded-xl border-2 border-dashed px-3 py-2.5 text-xs font-bold leading-relaxed ${
        dark
          ? 'border-[#E88B4D]/50 bg-[#E88B4D]/10 text-slate-200'
          : 'border-[#D9722B]/60 bg-[#D9722B]/[0.07] text-[#0F0F0F]'
      }`}
      role="note"
    >
      <p className="flex items-center gap-1.5 font-black">
        <Lock className="w-4 h-4 shrink-0 text-[#D9722B]" aria-hidden="true" />
        {ar
          ? 'تعديل الهيكل مقفول لحد ما تفتحه بالإحالات'
          : 'Structure editing is locked until you unlock it with referrals'}
      </p>
      <p className="mt-1 opacity-80">
        {ar ? (
          <>
            ادعُ متاجر تانية بكود الإحالة بتاعك
            {referralCode ? (
              <>
                {' '}
                <span dir="ltr" className="font-mono font-black">
                  {referralCode}
                </span>
              </>
            ) : (
              ' (رابط متجرك بحروف كبيرة + SK)'
            )}{' '}
            — كل متجر يستخدمه بياخد خصم 10% على باقته، ولما طلبه يتعتمد
            ويتدفع بتتحسب لك إحالة مؤكدة. {REFERRAL_UNLOCK_THRESHOLD} إحالة
            مؤكدة تفتح لك تعديل الهيكل هنا + قالب تاني مجاناً تستلمه من
            لوحة تحكم متجرك.
          </>
        ) : (
          <>
            Invite other stores with your referral code
            {referralCode ? (
              <>
                {' '}
                <span dir="ltr" className="font-mono font-black">
                  {referralCode}
                </span>
              </>
            ) : (
              ' (your store slug in capitals + SK)'
            )}{' '}
            — they get 10% off their plan, and each approved/paid referred
            store credits you one referral. {REFERRAL_UNLOCK_THRESHOLD}{' '}
            credited referrals unlock structure editing here plus a free
            second template from your store dashboard.
          </>
        )}
      </p>
      {known ? (
        <p className="mt-1.5 font-black tabular-nums">
          {ar
            ? `إحالاتك المؤكدة: ${shown}/${REFERRAL_UNLOCK_THRESHOLD}`
            : `Your credited referrals: ${shown}/${REFERRAL_UNLOCK_THRESHOLD}`}
          {typeof pending === 'number' && pending > 0
            ? ar
              ? ` — وفي ${pending} إحالة مستنية اعتماد الطلب`
              : ` — ${pending} waiting for order approval`
            : ''}
        </p>
      ) : (
        <p className="mt-1.5 font-black">
          {ar
            ? 'سجّل دخول بحساب صاحب المتجر عشان نشوف إحالاتك ونفتح لك الهيكل لو كملت الإحالتين.'
            : 'Sign in with the store-owner account so we can check your referrals and unlock this.'}
        </p>
      )}
      {schemaMissing ? (
        <p className="mt-1 opacity-70">
          {ar
            ? 'نظام الإحالة لسه بيتم تفعيله على السيرفر — الإحالات اللي اتسجلت على الطلبات هتتحسب أول ما يشتغل.'
            : 'The referral system is still being activated on the server — referrals recorded on orders will count once it is live.'}
        </p>
      ) : null}
    </div>
  );
};
