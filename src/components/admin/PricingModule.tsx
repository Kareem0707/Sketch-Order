// Admin OS — M8 Pricing manager + promo codes (Worker 2, 2026-12-13).
// Per-plan editor (economy 1250 / pro 2400 / custom): current +
// before price with discount % computed BOTH directions, وفر X% +
// وفر مبلغ badge toggle, name/subtitle/top badge/CTA/features
// (add/edit/reorder/delete), highlight pills, note, shimmer toggle,
// custom-price mode. Live preview renders the EXACT production
// PricingCard beside the editor. Publish -> admin_pricing_plans +
// public merge (local fallback), audit PRICING_UPDATED. Defaults are
// the live prices with NO before-price/badge until Kareem sets one.
// Promo codes CRUD below (code, %, max uses, expiry, active).
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BadgePercent,
  Plus,
  RotateCcw,
  Sparkles,
  Tags,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { PricingCard } from '../PricingPackages';
import { logAdminAction } from '../../lib/admin/auditLog';
import {
  currentFromDiscount,
  defaultPlan,
  deletePromo,
  discountPctFromPrices,
  draftToViewModel,
  loadPlansForAdmin,
  loadPromosForAdmin,
  normalizePromoCode,
  publishPlan,
  savePromo,
  type PricingPlanId,
  type PromoCode,
  type PublishedPlan,
} from '../../lib/pricingPlans';
import {
  EmptyState,
  Pill,
  btnAccent,
  btnGhost,
  cardPrimary,
  cardSoft,
  fmtEgp,
  fmtNum,
  fmtOrderDate,
  iconBtn,
  inputCls,
} from './adminUi';

interface PricingModuleProps {
  onToast: (message: string, ok: boolean) => void;
}

const PLAN_TABS: { id: PricingPlanId; labelAr: string }[] = [
  { id: 'economy', labelAr: 'الاقتصادية' },
  { id: 'pro', labelAr: 'الاحترافية' },
  { id: 'custom_3d', labelAr: 'المخصصة' },
];

const numOrNull = (value: string): number | null => {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const Toggle: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, hint, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 py-2 cursor-pointer">
    <span>
      <span className="block text-sm font-black text-[#141517]">{label}</span>
      {hint ? <span className="block text-xs font-bold text-[#5A5E68]">{hint}</span> : null}
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.preventDefault();
        onChange(!checked);
      }}
      className={`relative w-11 h-6 rounded-full border-[1.5px] border-[#141517] transition-colors shrink-0 ${
        checked ? 'bg-[#F97316]' : 'bg-[#E6E3DC]'
      }`}
    >
      <span
        className={`absolute top-0.5 w-4.5 h-4.5 w-[18px] h-[18px] rounded-full bg-white border border-[#141517] transition-all ${
          checked ? 'right-[22px]' : 'right-0.5'
        }`}
      />
    </button>
  </label>
);

interface PromoForm {
  code: string;
  discountPct: string;
  maxUses: string;
  expiresAt: string;
  isActive: boolean;
}

const emptyPromoForm: PromoForm = {
  code: '',
  discountPct: '',
  maxUses: '',
  expiresAt: '',
  isActive: true,
};

export const PricingModule: React.FC<PricingModuleProps> = ({ onToast }) => {
  const [plans, setPlans] = useState<PublishedPlan[]>([]);
  const [promos, setPromos] = useState<PromoCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [sourceNote, setSourceNote] = useState<string | null>(null);
  const [activePlanId, setActivePlanId] = useState<PricingPlanId>('pro');
  const [draft, setDraft] = useState<PublishedPlan>(() => defaultPlan('pro'));
  const [publishing, setPublishing] = useState(false);
  const [promoForm, setPromoForm] = useState<PromoForm>(emptyPromoForm);
  const [editingPromo, setEditingPromo] = useState<PromoCode | null>(null);
  const [promoFormOpen, setPromoFormOpen] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [promoSaving, setPromoSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadPlansForAdmin(), loadPromosForAdmin()]).then(([planResult, promoResult]) => {
      if (cancelled) return;
      setPlans(planResult.plans);
      setPromos(promoResult.promos);
      setDraft(planResult.plans.find((p) => p.id === 'pro') ?? defaultPlan('pro'));
      setSourceNote(planResult.errorAr ?? promoResult.errorAr ?? null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const publishedDraft = plans.find((p) => p.id === activePlanId);
  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(publishedDraft ?? defaultPlan(activePlanId)),
    [draft, publishedDraft, activePlanId],
  );

  const pickPlan = (id: PricingPlanId) => {
    setActivePlanId(id);
    setDraft(plans.find((p) => p.id === id) ?? defaultPlan(id));
  };

  const patch = (partial: Partial<PublishedPlan>) => setDraft((d) => ({ ...d, ...partial }));

  // Discount math, both directions:
  //  before + current -> % ; % + before -> current.
  const onCurrentChange = (value: string) => {
    const current = numOrNull(value);
    patch({
      currentPriceEgp: current,
      discountPct: discountPctFromPrices(draft.compareAtPriceEgp, current),
    });
  };
  const onCompareAtChange = (value: string) => {
    const compareAt = numOrNull(value);
    patch({
      compareAtPriceEgp: compareAt,
      discountPct: discountPctFromPrices(compareAt, draft.currentPriceEgp),
    });
  };
  const onDiscountPctChange = (value: string) => {
    const pct = numOrNull(value);
    const current = currentFromDiscount(draft.compareAtPriceEgp, pct);
    patch({
      discountPct: pct,
      currentPriceEgp: current ?? draft.currentPriceEgp,
    });
  };

  const publish = async () => {
    if (!draft.isCustomPrice && (draft.currentPriceEgp === null || draft.currentPriceEgp <= 0)) {
      onToast('السعر الحالي لازم يكون رقم أكبر من صفر — أو فعّل وضع السعر المخصص.', false);
      return;
    }
    if (
      draft.showDiscountBadge &&
      discountPctFromPrices(draft.compareAtPriceEgp, draft.currentPriceEgp) === null
    ) {
      onToast('شارة الخصم محتاجة سعر قبل الخصم أكبر من السعر الحالي.', false);
      return;
    }
    const toPublish: PublishedPlan = {
      ...draft,
      features: draft.features.map((f) => f.trim()).filter(Boolean),
      highlightPills: draft.highlightPills.map((f) => f.trim()).filter(Boolean).slice(0, 2),
      discountPct: discountPctFromPrices(draft.compareAtPriceEgp, draft.currentPriceEgp),
      updatedAt: new Date().toISOString(),
    };
    setPublishing(true);
    const result = await publishPlan(toPublish);
    setPlans((prev) => prev.map((p) => (p.id === toPublish.id ? toPublish : p)));
    setDraft(toPublish);
    void logAdminAction(
      'PRICING_UPDATED',
      'pricing_plan',
      `نشر باقة ${toPublish.nameAr}: ${
        toPublish.isCustomPrice
          ? (toPublish.customPriceLabelAr ?? 'سعر مخصص')
          : fmtEgp(toPublish.currentPriceEgp)
      }${
        toPublish.showDiscountBadge && toPublish.discountPct
          ? ` (خصم ${toPublish.discountPct}٪ من ${fmtEgp(toPublish.compareAtPriceEgp)})`
          : ''
      }`,
      {
        planId: toPublish.id,
        currentPriceEgp: toPublish.currentPriceEgp,
        compareAtPriceEgp: toPublish.compareAtPriceEgp,
        discountPct: toPublish.discountPct,
        showDiscountBadge: toPublish.showDiscountBadge,
        isCustomPrice: toPublish.isCustomPrice,
        cloud: result.cloud,
      },
      toPublish.id,
    );
    setPublishing(false);
    onToast(
      result.cloud
        ? `اتنشرت باقة ${toPublish.nameAr} — الزوار شايفينها دلوقتي على الموقع.`
        : (result.errorAr ?? 'اتنشرت محلياً على الجهاز ده.'),
      result.cloud,
    );
  };

  const moveFeature = (index: number, direction: -1 | 1) => {
    const features = [...draft.features];
    const target = index + direction;
    if (target < 0 || target >= features.length) return;
    [features[index], features[target]] = [features[target], features[index]];
    patch({ features });
  };

  // ---- Promo CRUD ----
  const openPromoAdd = () => {
    setEditingPromo(null);
    setPromoForm(emptyPromoForm);
    setPromoError('');
    setPromoFormOpen(true);
  };
  const openPromoEdit = (promo: PromoCode) => {
    setEditingPromo(promo);
    setPromoForm({
      code: promo.code,
      discountPct: String(promo.discountPct),
      maxUses: promo.maxUses === null ? '' : String(promo.maxUses),
      expiresAt: promo.expiresAt ? promo.expiresAt.slice(0, 16) : '',
      isActive: promo.isActive,
    });
    setPromoError('');
    setPromoFormOpen(true);
  };

  const submitPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizePromoCode(promoForm.code);
    const discountPct = numOrNull(promoForm.discountPct);
    if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
      return setPromoError('الكود لازم يكون 3-32 حرف/رقم إنجليزي (من غير مسافات).');
    }
    if (discountPct === null || discountPct <= 0 || discountPct > 100) {
      return setPromoError('نسبة الخصم لازم تكون بين 1 و100.');
    }
    const maxUses = promoForm.maxUses.trim() === '' ? null : numOrNull(promoForm.maxUses);
    if (promoForm.maxUses.trim() !== '' && (maxUses === null || maxUses <= 0)) {
      return setPromoError('أقصى مرات استخدام لازم يكون رقم أكبر من صفر، أو سيبه فاضي لاستخدام غير محدود.');
    }
    const duplicate = promos.some(
      (p) => p.code === code && p.code !== editingPromo?.code,
    );
    if (duplicate) return setPromoError(`الكود ${code} موجود أصلاً — عدّله من القائمة.`);
    const promo: PromoCode = {
      id: editingPromo?.id ?? null,
      code,
      discountPct,
      maxUses: maxUses === null ? null : Math.floor(maxUses),
      usedCount: editingPromo?.usedCount ?? 0,
      expiresAt: promoForm.expiresAt ? new Date(promoForm.expiresAt).toISOString() : null,
      isActive: promoForm.isActive,
      createdAt: editingPromo?.createdAt ?? null,
      updatedAt: new Date().toISOString(),
    };
    setPromoSaving(true);
    const result = await savePromo(promo);
    setPromos((prev) => {
      const rest = prev.filter((p) => p.code !== code && p.code !== editingPromo?.code);
      return [promo, ...rest];
    });
    void logAdminAction(
      editingPromo ? 'PROMO_UPDATED' : 'PROMO_CREATED',
      'promo_code',
      `${editingPromo ? 'تعديل' : 'إنشاء'} كود خصم ${code} (${discountPct}٪)`,
      { code, discountPct, maxUses: promo.maxUses, expiresAt: promo.expiresAt, cloud: result.cloud },
      code,
    );
    setPromoSaving(false);
    setPromoFormOpen(false);
    onToast(
      result.cloud ? `اتحفظ كود ${code} واتزامن مع السحابة.` : (result.errorAr ?? 'اتحفظ الكود محلياً.'),
      result.cloud,
    );
  };

  const removePromo = async (promo: PromoCode) => {
    if (!window.confirm(`تمسح كود الخصم ${promo.code} نهائياً؟`)) return;
    const result = await deletePromo(promo.code);
    setPromos((prev) => prev.filter((p) => p.code !== promo.code));
    void logAdminAction(
      'PROMO_DELETED',
      'promo_code',
      `حذف كود خصم ${promo.code}`,
      { code: promo.code, cloud: result.cloud },
      promo.code,
    );
    onToast(result.cloud ? `اتمسح كود ${promo.code}.` : (result.errorAr ?? 'اتمسح محلياً.'), result.cloud);
  };

  const togglePromoActive = async (promo: PromoCode) => {
    const next = { ...promo, isActive: !promo.isActive };
    const result = await savePromo(next);
    setPromos((prev) => prev.map((p) => (p.code === promo.code ? next : p)));
    void logAdminAction(
      'PROMO_UPDATED',
      'promo_code',
      `${next.isActive ? 'تفعيل' : 'إيقاف'} كود خصم ${promo.code}`,
      { code: promo.code, isActive: next.isActive, cloud: result.cloud },
      promo.code,
    );
  };

  if (loading) {
    return (
      <div className={`${cardSoft} p-10 text-center text-sm font-black text-[#5A5E68]`}>
        بنحمّل الباقات وأكواد الخصم…
      </div>
    );
  }

  const previewPlan = draftToViewModel(draft);

  return (
    <div className="space-y-4">
      {sourceNote ? (
        <p className="text-xs font-bold text-amber-800 bg-neutral-50 border border-neutral-200 rounded-2xl px-4 py-3 leading-relaxed">
          {sourceNote}
        </p>
      ) : null}

      {/* Plan tabs */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="الباقات">
        {PLAN_TABS.map((tab) => {
          const plan = plans.find((p) => p.id === tab.id);
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activePlanId === tab.id}
              onClick={() => pickPlan(tab.id)}
              className={`px-4 py-2.5 rounded-2xl text-sm font-black border-[1.5px] transition-colors ${
                activePlanId === tab.id
                  ? 'bg-[#141517] text-white border-[#141517] shadow-[2px_2px_0_rgba(20,21,23,0.3)]'
                  : 'bg-white text-[#141517] border-[#E6E3DC] hover:border-[#141517]'
              }`}
            >
              {tab.labelAr}
              <span className={`block text-[11px] font-bold ${activePlanId === tab.id ? 'text-white/70' : 'text-[#5A5E68]'}`}>
                {plan?.isCustomPrice
                  ? (plan.customPriceLabelAr ?? 'سعر مخصص')
                  : fmtEgp(plan?.currentPriceEgp)}
                {plan?.showDiscountBadge && plan.discountPct ? ` • وفر ${plan.discountPct}٪` : ''}
              </span>
            </button>
          );
        })}
        {dirty ? <Pill tone="amber">فيه تعديلات لسه ما اتنشرتش</Pill> : <Pill tone="emerald">منشور ومتطابق مع الموقع</Pill>}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_400px] gap-4 items-start">
        {/* Editor */}
        <div className={`${cardPrimary} p-4 sm:p-5 space-y-5`}>
          <section className="space-y-3">
            <h2 className="font-black text-base text-[#141517] flex items-center gap-2">
              <Tags className="w-4.5 h-4.5 w-[18px] h-[18px] text-[#C2410C]" strokeWidth={1.75} />
              السعر والخصم
            </h2>
            <Toggle
              label="سعر مخصص حسب المطلوب"
              hint="من غير رقم ثابت — العميل بيطلب عرض سعر"
              checked={draft.isCustomPrice}
              onChange={(checked) => patch({ isCustomPrice: checked })}
            />
            {draft.isCustomPrice ? (
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="plan-custom-label">
                  نص السعر المخصص
                </label>
                <input
                  id="plan-custom-label"
                  value={draft.customPriceLabelAr ?? ''}
                  onChange={(e) => patch({ customPriceLabelAr: e.target.value || null })}
                  placeholder="سعر مخصص حسب المطلوب"
                  className={inputCls}
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-black mb-1.5" htmlFor="plan-current">
                    السعر الحالي (ج.م)
                  </label>
                  <input
                    id="plan-current"
                    type="number"
                    min={0}
                    dir="ltr"
                    value={draft.currentPriceEgp ?? ''}
                    onChange={(e) => onCurrentChange(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-black mb-1.5" htmlFor="plan-compare">
                    السعر قبل الخصم (ج.م)
                  </label>
                  <input
                    id="plan-compare"
                    type="number"
                    min={0}
                    dir="ltr"
                    value={draft.compareAtPriceEgp ?? ''}
                    onChange={(e) => onCompareAtChange(e.target.value)}
                    placeholder="سيبه فاضي = مفيش خصم"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-black mb-1.5" htmlFor="plan-pct">
                    نسبة الخصم ٪
                  </label>
                  <input
                    id="plan-pct"
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    dir="ltr"
                    value={draft.discountPct ?? ''}
                    onChange={(e) => onDiscountPctChange(e.target.value)}
                    placeholder="—"
                    className={inputCls}
                  />
                </div>
              </div>
            )}
            {!draft.isCustomPrice ? (
              <p className="text-xs font-bold text-[#5A5E68] leading-relaxed">
                النسبة بتتحسب أوتوماتيك من السعرين، ولو كتبت النسبة السعر الحالي بيتحسب منها.
                {draft.compareAtPriceEgp && draft.currentPriceEgp && draft.discountPct
                  ? ` دلوقتي: من ${fmtEgp(draft.compareAtPriceEgp)} إلى ${fmtEgp(draft.currentPriceEgp)} — وفر ${draft.discountPct}٪ (${fmtEgp(draft.compareAtPriceEgp - draft.currentPriceEgp)}).`
                  : ' مفيش سعر قبل خصم = مفيش شارة خصم على الموقع.'}
              </p>
            ) : null}
            <div className="divide-y divide-[#E6E3DC] border-y border-[#E6E3DC]">
              <Toggle
                label="شارة الخصم (وفر X٪ + وفر مبلغ)"
                hint="بتظهر على كارت الباقة في الموقع مع السعر قبل الخصم مشطوب"
                checked={draft.showDiscountBadge}
                onChange={(checked) => patch({ showDiscountBadge: checked })}
              />
              <Toggle
                label="لمعة السعر (Shimmer)"
                hint="اللمعة الذهبية المتحركة على رقم السعر"
                checked={draft.shimmerEnabled}
                onChange={(checked) => patch({ shimmerEnabled: checked })}
              />
              <Toggle
                label="الباقة مفعّلة على الموقع"
                checked={draft.isActive}
                onChange={(checked) => patch({ isActive: checked })}
              />
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-black text-base text-[#141517]">النصوص</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="plan-name">اسم الباقة</label>
                <input id="plan-name" value={draft.nameAr} onChange={(e) => patch({ nameAr: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="plan-name-en">الاسم بالإنجليزي</label>
                <input id="plan-name-en" dir="ltr" value={draft.nameEn} onChange={(e) => patch({ nameEn: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="plan-badge">شارة أعلى الكارت</label>
                <input id="plan-badge" value={draft.badgeAr ?? ''} onChange={(e) => patch({ badgeAr: e.target.value || null })} placeholder="الأكثر طلباً واختياراً" className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="plan-cta">نص زر الشراء</label>
                <input id="plan-cta" value={draft.ctaTextAr ?? ''} onChange={(e) => patch({ ctaTextAr: e.target.value || null })} className={inputCls} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="plan-subtitle">الوصف تحت السعر</label>
              <textarea id="plan-subtitle" rows={2} value={draft.subtitleAr ?? ''} onChange={(e) => patch({ subtitleAr: e.target.value || null })} className={`${inputCls} resize-none`} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="plan-pill-1">شارة مميزة 1</label>
                <input id="plan-pill-1" value={draft.highlightPills[0] ?? ''} onChange={(e) => patch({ highlightPills: [e.target.value, draft.highlightPills[1] ?? ''] })} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="plan-pill-2">شارة مميزة 2</label>
                <input id="plan-pill-2" value={draft.highlightPills[1] ?? ''} onChange={(e) => patch({ highlightPills: [draft.highlightPills[0] ?? '', e.target.value] })} className={inputCls} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="plan-note">
                {draft.id === 'custom_3d' ? 'ملحوظة تحت السعر المخصص' : 'ملحوظة / حد الباقة'}
              </label>
              <input id="plan-note" value={draft.noteAr ?? ''} onChange={(e) => patch({ noteAr: e.target.value || null })} className={inputCls} />
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-black text-base text-[#141517]">المميزات ({fmtNum(draft.features.length)})</h2>
              <button
                type="button"
                onClick={() => patch({ features: [...draft.features, ''] })}
                className={btnGhost}
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                إضافة ميزة
              </button>
            </div>
            <ul className="space-y-2">
              {draft.features.map((feature, index) => (
                <li key={index} className="flex items-center gap-1.5">
                  <span className="text-xs font-black text-[#5A5E68] w-6 text-center shrink-0">
                    {fmtNum(index + 1)}
                  </span>
                  <input
                    value={feature}
                    onChange={(e) =>
                      patch({
                        features: draft.features.map((f, i) => (i === index ? e.target.value : f)),
                      })
                    }
                    className={inputCls}
                    aria-label={`ميزة ${index + 1}`}
                  />
                  <button type="button" aria-label="نقل الميزة لفوق" disabled={index === 0} onClick={() => moveFeature(index, -1)} className={`${iconBtn} disabled:opacity-40`}>
                    <ArrowUp className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                  <button type="button" aria-label="نقل الميزة لتحت" disabled={index === draft.features.length - 1} onClick={() => moveFeature(index, 1)} className={`${iconBtn} disabled:opacity-40`}>
                    <ArrowDown className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    aria-label="حذف الميزة"
                    onClick={() => patch({ features: draft.features.filter((_, i) => i !== index) })}
                    className={`${iconBtn} hover:text-rose-700`}
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#E6E3DC]">
            <button type="button" disabled={publishing} onClick={() => void publish()} className={`${btnAccent} px-5 py-2.5`}>
              <UploadCloud className="w-4 h-4" strokeWidth={1.75} />
              {publishing ? 'بيتنشر…' : 'نشر على الموقع'}
            </button>
            <button
              type="button"
              onClick={() => setDraft(defaultPlan(activePlanId))}
              className={btnGhost}
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              رجوع للافتراضي (قبل النشر)
            </button>
            <p className="text-xs font-bold text-[#5A5E68] mr-auto">
              النشر بيحدّث قسم الأسعار ونافذة الشراء فوراً.
            </p>
          </div>
        </div>

        {/* Live exact production preview */}
        <div className="space-y-2 xl:sticky xl:top-[76px]">
          <p className="text-xs font-black text-[#5A5E68] flex items-center gap-1.5 px-1">
            <Sparkles className="w-3.5 h-3.5 text-[#C2410C]" strokeWidth={1.75} />
            معاينة حية — نفس كارت الموقع بالظبط
          </p>
          <div dir="rtl" className="pt-4">
            <PricingCard plan={previewPlan} onSelectPlan={() => undefined} />
          </div>
        </div>
      </div>

      {/* Promo codes unified into AdminCouponsPanel 2026-12-23 */}
      {false && (<section className={`${cardPrimary} p-4 sm:p-5 space-y-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-black text-base text-[#141517] flex items-center gap-2">
            <BadgePercent className="w-[18px] h-[18px] text-[#C2410C]" strokeWidth={1.75} />
            أكواد الخصم ({fmtNum(promos.length)})
          </h2>
          <p className="text-xs font-bold text-[#5A5E68]">
            العميل بيكتب الكود في نافذة الشراء والخصم بيتحسب على الإجمالي وبيتسجل في الطلب
          </p>
          <button type="button" onClick={openPromoAdd} className={`${btnAccent} mr-auto`}>
            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            كود جديد
          </button>
        </div>

        {promos.length === 0 ? (
          <EmptyState
            icon={<BadgePercent className="w-5 h-5" strokeWidth={1.75} />}
            title="لسه مفيش أكواد خصم"
            hint="اعمل أول كود — هيظهر للعميل في خطوة الدفع، والخصم هيتطبق على سعر الباقة ويتسجل في الطلب."
            action={
              <button type="button" onClick={openPromoAdd} className={btnAccent}>
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                كود جديد
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm min-w-[640px]">
              <thead>
                <tr className="border-b border-[#E6E3DC] bg-[#FAF9F6] text-[11px] font-black text-[#5A5E68]">
                  <th className="px-3 py-2.5">الكود</th>
                  <th className="px-3 py-2.5">الخصم</th>
                  <th className="px-3 py-2.5">الاستخدام</th>
                  <th className="px-3 py-2.5">ينتهي</th>
                  <th className="px-3 py-2.5">الحالة</th>
                  <th className="px-3 py-2.5" aria-label="إجراءات" />
                </tr>
              </thead>
              <tbody>
                {promos.map((promo) => {
                  const expired = promo.expiresAt !== null && new Date(promo.expiresAt).getTime() <= Date.now();
                  const exhausted = promo.maxUses !== null && promo.usedCount >= promo.maxUses;
                  return (
                    <tr key={promo.code} className="border-b border-[#E6E3DC] last:border-0 hover:bg-[#FAF9F6]">
                      <td className="px-3 py-3 font-black text-[#141517]" dir="ltr">{promo.code}</td>
                      <td className="px-3 py-3 font-black text-[#C2410C]">{fmtNum(promo.discountPct)}٪</td>
                      <td className="px-3 py-3 font-bold text-[#141517]">
                        {fmtNum(promo.usedCount)}
                        {promo.maxUses !== null ? ` / ${fmtNum(promo.maxUses)}` : ' / غير محدود'}
                      </td>
                      <td className="px-3 py-3 font-bold text-[#5A5E68] text-xs">
                        {promo.expiresAt ? fmtOrderDate(promo.expiresAt) : 'من غير انتهاء'}
                      </td>
                      <td className="px-3 py-3">
                        {!promo.isActive ? (
                          <Pill tone="rose">موقوف</Pill>
                        ) : expired ? (
                          <Pill tone="rose">منتهي</Pill>
                        ) : exhausted ? (
                          <Pill tone="amber">خلصت مراته</Pill>
                        ) : (
                          <Pill tone="emerald">شغال</Pill>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5 justify-end">
                          <button type="button" onClick={() => void togglePromoActive(promo)} className={btnGhost}>
                            {promo.isActive ? 'إيقاف' : 'تفعيل'}
                          </button>
                          <button type="button" onClick={() => openPromoEdit(promo)} className={btnGhost}>
                            تعديل
                          </button>
                          <button type="button" aria-label={`حذف كود ${promo.code}`} onClick={() => void removePromo(promo)} className={`${iconBtn} hover:text-rose-700`}>
                            <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>)}

      {/* Promo add/edit modal */}
      {promoFormOpen ? (
        <div className="fixed inset-0 z-[80] flex justify-center overflow-y-auto overscroll-contain p-4 bg-[#141517]/60 backdrop-blur-[2px] animate-fadeIn">
          <form
            onSubmit={(e) => void submitPromo(e)}
            dir="rtl"
            className="max-w-md w-full m-auto bg-white rounded-2xl p-5 border-[1.5px] border-[#141517] shadow-[4px_4px_0_#141517] space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#E6E3DC] pb-3">
              <h2 className="font-black text-base text-[#141517]">
                {editingPromo ? `تعديل كود ${editingPromo.code}` : 'كود خصم جديد'}
              </h2>
              <button type="button" aria-label="إغلاق" onClick={() => setPromoFormOpen(false)} className={iconBtn}>
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            {promoError ? (
              <p className="text-xs font-black text-rose-700 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2">
                {promoError}
              </p>
            ) : null}
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="promo-code">الكود</label>
              <input
                id="promo-code"
                dir="ltr"
                value={promoForm.code}
                onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })}
                placeholder="SKETCH10"
                className={`${inputCls} `}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="promo-pct">نسبة الخصم ٪</label>
                <input id="promo-pct" type="number" min={1} max={100} dir="ltr" value={promoForm.discountPct} onChange={(e) => setPromoForm({ ...promoForm, discountPct: e.target.value })} className={inputCls} required />
              </div>
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="promo-max">أقصى مرات استخدام</label>
                <input id="promo-max" type="number" min={1} dir="ltr" value={promoForm.maxUses} onChange={(e) => setPromoForm({ ...promoForm, maxUses: e.target.value })} placeholder="فاضي = غير محدود" className={inputCls} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="promo-expiry">تاريخ الانتهاء</label>
              <input id="promo-expiry" type="datetime-local" dir="ltr" value={promoForm.expiresAt} onChange={(e) => setPromoForm({ ...promoForm, expiresAt: e.target.value })} className={inputCls} />
            </div>
            <Toggle
              label="الكود شغال"
              checked={promoForm.isActive}
              onChange={(checked) => setPromoForm({ ...promoForm, isActive: checked })}
            />
            {editingPromo ? (
              <p className="text-xs font-bold text-[#5A5E68]">
                اتستخدم {fmtNum(editingPromo.usedCount)} مرة لحد دلوقتي — العداد مش بيتصفّر بالتعديل.
              </p>
            ) : null}
            <div className="flex gap-2 justify-end pt-1">
              <button type="button" onClick={() => setPromoFormOpen(false)} className={btnGhost}>
                إلغاء
              </button>
              <button type="submit" disabled={promoSaving} className={btnAccent}>
                {promoSaving ? 'بيتحفظ…' : editingPromo ? 'حفظ التعديل' : 'إنشاء الكود'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};
