// Admin OS — طلبات الترقية للباقة الاحترافية (2026-12-15).
// Sub-tab inside the orders area: merchants who paid the
// Pro − Economy difference (1,150 EGP live) and uploaded a receipt
// from the portal's PlanUpgradeModal. Approve flips the store to
// Pro server-side (POST /api/admin/plan-upgrades); reject leaves
// the store untouched. Receipts are private — the viewer mints a
// signed URL through the admin API, never a public link.
import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Crown,
  Mail,
  MessageCircle,
  ReceiptText,
  RefreshCcw,
  X,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { getAdminSessionToken } from '../SecretAdminGateModal';
import { logAdminAction } from '../../lib/admin/auditLog';
import {
  EmptyState,
  Pill,
  btnAccent,
  btnGhost,
  cardPrimary,
  fmtEgp,
  fmtOrderDate,
  inputCls,
  paymentLabel,
  waLink,
  type PillTone,
} from './adminUi';

export type PlanUpgradeStatus = 'pending' | 'approved' | 'rejected';

export interface AdminPlanUpgrade {
  requestCode: string;
  storeSlug: string;
  storeName: string;
  ownerEmail: string;
  ownerName: string;
  ownerPhone: string;
  fromPlan: string;
  toPlan: string;
  amountEgp: number | null;
  economyPriceEgp: number | null;
  proPriceEgp: number | null;
  paymentMethod: string;
  transactionRef: string | null;
  receiptPath: string | null;
  receiptInline: boolean;
  receiptName: string | null;
  status: PlanUpgradeStatus;
  rejectionReason: string | null;
  createdAt: string;
  decidedAt: string | null;
}

const STATUS_META: Record<PlanUpgradeStatus, { label: string; tone: PillTone }> = {
  pending: { label: 'بانتظار مراجعة الإيصال', tone: 'accent' },
  approved: { label: 'اتعتمد — المتجر Pro', tone: 'emerald' },
  rejected: { label: 'مرفوض', tone: 'rose' },
};

async function adminFetch(
  path: string,
  init: { method?: string; body?: Record<string, unknown> } = {},
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const headers: Record<string, string> = {};
  if (init.body) headers['Content-Type'] = 'application/json';
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const adminToken = getAdminSessionToken();
  if (adminToken) headers['x-admin-session'] = adminToken;
  const res = await fetch(path, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers,
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, data };
}

const strField = (data: Record<string, unknown> | null, key: string): string =>
  typeof data?.[key] === 'string' ? (data[key] as string) : '';

export const PlanUpgradesModule: React.FC = () => {
  const [requests, setRequests] = useState<AdminPlanUpgrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [errorAr, setErrorAr] = useState('');
  const [noticeAr, setNoticeAr] = useState('');
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [rejectingCode, setRejectingCode] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await adminFetch('/api/admin/plan-upgrades');
      if (!data?.ok) {
        setErrorAr(strField(data, 'messageAr') || 'جلب طلبات الترقية فشل — حاول تاني.');
        setRequests([]);
        return;
      }
      setErrorAr('');
      setTableMissing(Boolean(data.tableMissing));
      setRequests(
        Array.isArray(data.requests) ? (data.requests as AdminPlanUpgrade[]) : [],
      );
    } catch {
      setErrorAr('الاتصال بالسيرفر فشل — حاول تاني.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (
    request: AdminPlanUpgrade,
    action: 'approve' | 'reject',
    reason = '',
  ) => {
    setBusyCode(request.requestCode);
    setErrorAr('');
    setNoticeAr('');
    try {
      const { data } = await adminFetch('/api/admin/plan-upgrades', {
        body: { action, requestCode: request.requestCode, ...(reason ? { reason } : {}) },
      });
      if (!data?.ok) {
        setErrorAr(strField(data, 'messageAr') || 'الإجراء فشل — حاول تاني.');
        return;
      }
      const warnings = Array.isArray(data.warnings)
        ? (data.warnings as string[]).filter(Boolean)
        : [];
      setNoticeAr(
        [strField(data, 'messageAr'), ...warnings].filter(Boolean).join(' '),
      );
      void logAdminAction(
        action === 'approve' ? 'PLAN_UPGRADE_APPROVED' : 'PLAN_UPGRADE_REJECTED',
        'order',
        action === 'approve'
          ? `اعتماد ترقية ${request.requestCode} — متجر ${request.storeSlug} بقى Pro`
          : `رفض ترقية ${request.requestCode} — متجر ${request.storeSlug}`,
        { requestCode: request.requestCode, storeSlug: request.storeSlug },
        request.requestCode,
      );
      setRejectingCode(null);
      setRejectReason('');
      await load();
    } catch {
      setErrorAr('الاتصال بالسيرفر فشل — الإجراء ما اتنفذش، حاول تاني.');
    } finally {
      setBusyCode(null);
    }
  };

  const openReceipt = async (request: AdminPlanUpgrade) => {
    setBusyCode(request.requestCode);
    setErrorAr('');
    try {
      const { data } = await adminFetch('/api/admin/plan-upgrades', {
        body: { action: 'receipt', requestCode: request.requestCode },
      });
      const url = strField(data, 'receiptUrl');
      if (!data?.ok || !url) {
        setErrorAr(strField(data, 'messageAr') || 'فتح الإيصال فشل — حاول تاني.');
        return;
      }
      setReceiptUrl(url);
    } catch {
      setErrorAr('الاتصال بالسيرفر فشل — حاول تاني.');
    } finally {
      setBusyCode(null);
    }
  };

  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  return (
    <div className="space-y-4" data-plan-upgrades-module>
      <div className={`${cardPrimary} flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4`}>
        <div className="flex items-center gap-2">
          <Crown className="h-5 w-5 text-[#F97316]" strokeWidth={1.75} />
          <h3 className="text-base font-black text-[#141517]">طلبات الترقية للباقة الاحترافية</h3>
          <Pill tone={pendingCount ? 'accent' : 'neutral'}>
            {pendingCount ? `${pendingCount} بانتظار المراجعة` : requests.length}
          </Pill>
        </div>
        <button type="button" className={btnGhost} onClick={() => void load()}>
          <RefreshCcw className="h-3.5 w-3.5" />
          تحديث
        </button>
      </div>

      {tableMissing && (
        <p className="rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs leading-relaxed font-bold text-amber-800">
          جدول plan_upgrade_requests مش موجود لسه في Supabase — شغّل ملف
          supabase/plan-upgrade-requests.sql من SQL Editor عشان طلبات الترقية
          تتسجل وتظهر هنا. لحد ما يشتغل، زرار الترقية في لوحة التاجر هيرجع
          رسالة صريحة ومفيش أي باقة هتتغير.
        </p>
      )}
      {errorAr && (
        <p className="rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs font-bold text-rose-800" role="alert">
          {errorAr}
        </p>
      )}
      {noticeAr && (
        <p className="rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs font-bold text-emerald-800">
          {noticeAr}
        </p>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm font-bold text-[#5A5E68]">جاري التحميل…</p>
      ) : requests.length === 0 ? (
        <EmptyState
          icon={<Crown className="w-5 h-5" strokeWidth={1.75} />}
          title="لسه مفيش طلبات ترقية"
          hint="أول ما تاجر على الباقة الاقتصادية يضغط «ترقية للباقة الاحترافية» ويدفع فرق الباقة ويرفع الإيصال، طلبه هيظهر هنا للمراجعة والاعتماد."
        />
      ) : (
        <div className="space-y-3.5">
          {requests.map((request) => {
            const meta = STATUS_META[request.status] ?? STATUS_META.pending;
            const busy = busyCode === request.requestCode;
            const wa = waLink(
              request.ownerPhone,
              `أهلاً ${request.ownerName}، بخصوص طلب ترقية متجر ${request.storeName} للباقة الاحترافية (${request.requestCode})`,
            );
            return (
              <article
                key={request.requestCode}
                className={`${cardPrimary} space-y-3 p-4 sm:p-5`}
                data-plan-upgrade={request.requestCode}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E3DC] pb-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                    <span
                      className="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-[13px] font-black text-[#C2410C]"
                      dir="ltr"
                    >
                      {request.requestCode}
                    </span>
                    <h4 className="truncate text-base font-black text-[#141517]">
                      {request.storeName || request.storeSlug}
                    </h4>
                    <span className="text-[11px] font-bold text-[#5A5E68]" dir="ltr">
                      /store/{request.storeSlug}
                    </span>
                    <Pill tone={meta.tone}>{meta.label}</Pill>
                  </div>
                  <span className="text-[11px] font-bold text-[#5A5E68]">
                    {fmtOrderDate(request.createdAt)}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
                  <div className="min-w-0">
                    <p className="mb-1 text-[11px] font-black text-[#5A5E68]">صاحب المتجر</p>
                    <p className="truncate font-black text-[#141517]">{request.ownerName || '—'}</p>
                    {wa ? (
                      <a
                        href={wa}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1.5 text-xs font-black text-[#C2410C] hover:underline"
                      >
                        <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span className="" dir="ltr">{request.ownerPhone}</span>
                      </a>
                    ) : null}
                    {request.ownerEmail ? (
                      <a
                        href={`mailto:${request.ownerEmail}`}
                        className="mt-1 flex items-center gap-1.5 text-xs font-bold text-[#5A5E68] hover:underline"
                      >
                        <Mail className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                        <span className="truncate" dir="ltr">{request.ownerEmail}</span>
                      </a>
                    ) : null}
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-black text-[#5A5E68]">فرق الترقية المدفوع</p>
                    <p className="text-base font-black text-[#141517]">{fmtEgp(request.amountEgp)}</p>
                    <p className="mt-0.5 text-xs font-bold text-[#5A5E68]">
                      الاحترافية {fmtEgp(request.proPriceEgp)} − الاقتصادية{' '}
                      {fmtEgp(request.economyPriceEgp)} · {paymentLabel(request.paymentMethod as 'instapay' | 'vodafone_cash')}
                    </p>
                    {request.transactionRef ? (
                      <p className="mt-0.5 text-[11px] font-bold text-[#5A5E68]" dir="ltr">
                        Ref: {request.transactionRef}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-black text-[#5A5E68]">إيصال التحويل</p>
                    {request.receiptPath || request.receiptInline ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void openReceipt(request)}
                        className={`${btnGhost} !py-2`}
                      >
                        <ReceiptText className="h-4 w-4" strokeWidth={1.75} />
                        عرض الإيصال
                      </button>
                    ) : (
                      <Pill tone="rose">مفيش إيصال مرفوع</Pill>
                    )}
                  </div>
                </div>

                {request.status === 'rejected' && request.rejectionReason ? (
                  <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs font-bold text-rose-800">
                    سبب الرفض: {request.rejectionReason}
                  </p>
                ) : null}

                {rejectingCode === request.requestCode ? (
                  <div className="space-y-2.5 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5">
                    <label
                      className="block text-xs font-black text-rose-900"
                      htmlFor={`upgrade-reject-${request.requestCode}`}
                    >
                      سبب الرفض (هيظهر للتاجر لما يفتح الترقية تاني)
                    </label>
                    <textarea
                      id={`upgrade-reject-${request.requestCode}`}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      rows={2}
                      placeholder="مثال: الإيصال مش واضح / المبلغ مش مطابق لفرق الباقة…"
                      className={inputCls}
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void decide(request, 'reject', rejectReason.trim())}
                        className="inline-flex items-center gap-1.5 rounded-xl border-[1.5px] border-[#141517] bg-rose-600 px-4 py-2 text-xs font-black text-white shadow-[2px_2px_0_#141517] disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2} />
                        تأكيد الرفض
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingCode(null);
                          setRejectReason('');
                        }}
                        className={btnGhost}
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : null}

                {request.status === 'pending' ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E6E3DC] pt-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void decide(request, 'approve')}
                      data-upgrade-approve={request.requestCode}
                      className={`${btnAccent} !px-5 !py-2.5`}
                    >
                      <Check className="h-4 w-4" strokeWidth={2.25} />
                      اعتماد الترقية وتفعيل Pro
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setRejectingCode(request.requestCode);
                        setRejectReason('');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-xs font-black text-rose-700 transition-colors hover:bg-neutral-50 disabled:opacity-50"
                    >
                      <X className="h-4 w-4" strokeWidth={1.75} />
                      رفض الطلب
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {receiptUrl ? (
        <div
          className="fixed inset-0 z-[90] flex justify-center overflow-y-auto bg-[#141517]/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="إيصال تحويل الترقية"
          onClick={() => setReceiptUrl(null)}
        >
          <div
            className="m-auto w-full max-w-xl space-y-3 rounded-2xl border-[1.5px] border-[#141517] bg-white p-4 shadow-[4px_4px_0_#141517]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-[#141517]">إيصال تحويل الترقية</h3>
              <button
                type="button"
                onClick={() => setReceiptUrl(null)}
                aria-label="إغلاق الإيصال"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E3DC] bg-white text-[#141517] hover:border-[#141517]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="flex max-h-[70vh] items-start justify-center overflow-auto rounded-xl border border-[#E6E3DC] bg-[#FAF9F6]">
              <img loading="lazy" decoding="async"
                src={receiptUrl}
                alt="إيصال تحويل الترقية"
                className="max-h-[68vh] w-auto rounded-lg object-contain"
              />
            </div>
            <p className="text-center text-[11px] font-bold text-[#5A5E68]">
              اتأكد من المبلغ (فرق الباقة) ورقم العملية قبل اعتماد الترقية
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
};
