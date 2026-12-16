// Sketch Order — Admin OS Stage A shared UI tokens (Worker 2, 2026-12-13).
// Palette is fixed by spec: #FAF9F6 dot-grid ground, white cards with
// 1.5px #141517 borders + hard 3px offset shadow on primary cards,
// 1px #E6E3DC table/divider lines, ink #141517 / #5A5E68, accent
// #F97316 only, pastel status pills. Monochrome Lucide at 1.75 stroke,
// zero emojis anywhere in the admin surface.
import React from 'react';
import type { AdminOrderStatus, AdminPaymentMethod, AdminPlanId } from '../../lib/admin/adminTypes';
import { parseOrderDate } from '../../lib/admin/adminData';
import {
  formatCurrencyEGP,
  formatDateArLatin,
  formatNum,
  formatPercent,
  toLatinDigits,
} from '../../utils/format-numbers';

export type AdminSectionId =
  | 'overview'
  | 'orders'
  | 'customers'
  | 'stores'
  | 'template-editor'
  | 'pricing'
  | 'backups'
  | 'audit'
  | 'integrations'
  | 'security'
  | 'support';

export const ADMIN_SECTION_TITLES: Record<AdminSectionId, string> = {
  overview: 'نظرة عامة والمبيعات',
  orders: 'الطلبات والتحويلات',
  customers: 'سجل العملاء',
  stores: 'المتاجر والدومينات',
  'template-editor': 'محرر القوالب العام',
  pricing: 'الأسعار والباقات والخصومات',
  backups: 'النسخ الاحتياطية',
  audit: 'سجل التدقيق',
  integrations: 'التكاملات والإشعارات والأمان',
  security: 'الأمان والصيانة',
  support: 'رسائل الدعم',
};

/** Primary card: white, 1.5px ink border, hard offset shadow. */
export const cardPrimary =
  'bg-white border-[1.5px] border-[#141517] rounded-2xl shadow-[3px_3px_0_#141517]';
/** Secondary card / table shell: 1px warm line, no shadow. */
export const cardSoft = 'bg-white border border-[#E6E3DC] rounded-2xl';
export const inputCls =
  'w-full px-3 py-2 text-sm font-bold text-[#141517] bg-white border border-[#E6E3DC] rounded-xl outline-none focus:border-[#F97316] placeholder:text-[#5A5E68]/70 placeholder:font-normal';
export const btnAccent =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-black border-[1.5px] border-[#141517] shadow-[2px_2px_0_#141517] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-50 disabled:pointer-events-none';
export const btnGhost =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF9F6] text-[#141517] text-xs font-black border border-[#E6E3DC] transition-colors disabled:opacity-50 disabled:pointer-events-none';
export const iconBtn =
  'inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white border border-[#E6E3DC] text-[#141517] hover:border-[#141517] transition-colors shrink-0';

export type PillTone = 'emerald' | 'amber' | 'rose' | 'neutral' | 'accent';

const PILL_TONES: Record<PillTone, string> = {
  emerald: 'bg-neutral-50 text-emerald-700 border-neutral-200',
  amber: 'bg-neutral-50 text-amber-700 border-neutral-200',
  rose: 'bg-neutral-50 text-rose-700 border-neutral-200',
  neutral: 'bg-[#FAF9F6] text-[#5A5E68] border-[#E6E3DC]',
  accent: 'bg-orange-50 text-[#C2410C] border-orange-200',
};

export const Pill: React.FC<{ tone?: PillTone; children: React.ReactNode; className?: string }> = ({
  tone = 'neutral',
  children,
  className = '',
}) => (
  <span
    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-black whitespace-nowrap tabular-nums ${PILL_TONES[tone]} ${className}`}
  >
    {children}
  </span>
);

export const STATUS_META: Record<AdminOrderStatus, { label: string; tone: PillTone }> = {
  pending: { label: 'بانتظار المراجعة', tone: 'amber' },
  approved: { label: 'مفعّل', tone: 'emerald' },
  rejected: { label: 'مرفوض', tone: 'rose' },
  archived: { label: 'مؤرشف', tone: 'neutral' },
};

export const PLAN_LABELS_AR: Record<AdminPlanId, string> = {
  economy: 'الاقتصادية',
  pro: 'الاحترافية',
  custom_3d: 'المخصصة',
};

export const PAYMENT_LABELS_AR: Record<AdminPaymentMethod, string> = {
  instapay: 'InstaPay',
  vodafone_cash: 'Vodafone Cash',
  other: 'أخرى',
};

export function planLabel(planId: AdminPlanId | null, planName?: string | null): string {
  if (planId) return PLAN_LABELS_AR[planId];
  return planName || '—';
}

export function paymentLabel(method: AdminPaymentMethod | null): string {
  return method ? PAYMENT_LABELS_AR[method] : '—';
}

/** EGP amount, Western digits, whole pounds, never NaN. */
export function fmtEgp(value: number | null | undefined): string {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return formatCurrencyEGP(Math.round(n));
}

export function fmtNum(value: number | null | undefined): string {
  return formatNum(value);
}

export function fmtPct(ratio: number | null | undefined): string {
  return formatPercent(ratio, { isRatio: true });
}

/**
 * Order timestamp for cards: Arabic date + time, Western digits.
 * Unparseable legacy strings still render, digits Westernised.
 */
export function fmtOrderDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = parseOrderDate(value);
  if (!d) return toLatinDigits(value);
  return formatDateArLatin(d, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** «منذ X» for the last-sync stamp; null when never synced. */
export function relativeSyncAr(iso: string | null): string | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  const diffMs = Math.max(0, Date.now() - then);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'الآن';
  if (mins < 60) return `منذ ${formatNum(mins)} دقيقة`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `منذ ${formatNum(hours)} ساعة`;
  const days = Math.floor(hours / 24);
  return `منذ ${formatNum(days)} يوم`;
}

/** wa.me link from an Egyptian number in any local/international shape. */
export function waLink(phone: string | null | undefined, text?: string): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0020')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `20${digits.slice(1)}`;
  else if (!digits.startsWith('20') && digits.length === 10) digits = `20${digits}`;
  if (digits.length < 11) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}> = ({ icon, title, hint, action }) => (
  <div className={`${cardSoft} border-dashed p-10 text-center space-y-2`}>
    <div className="mx-auto w-11 h-11 rounded-2xl bg-[#FAF9F6] border border-[#E6E3DC] flex items-center justify-center text-[#5A5E68]">
      {icon}
    </div>
    <p className="font-black text-[#141517]">{title}</p>
    {hint ? <p className="text-xs font-bold text-[#5A5E68] max-w-md mx-auto leading-relaxed">{hint}</p> : null}
    {action ? <div className="pt-1">{action}</div> : null}
  </div>
);
