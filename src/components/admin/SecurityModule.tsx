// Admin OS — الأمان والصيانة (Module 3+4, 2026-12-16).
// Abuse-report triage (GET/POST /api/admin/stores/abuse-reports,
// one-tap kill switch per report), maintenance dry-run/run
// (POST /api/cron/maintenance with the admin session), and the
// standing security posture in one place. All endpoints are
// kelshafie8743-only server-side; this module only renders.
import React, { useCallback, useEffect, useState } from 'react';
import {
  Flag,
  Loader2,
  Play,
  Power,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { getAdminSessionToken } from '../SecretAdminGateModal';
import {
  EmptyState,
  Pill,
  btnAccent,
  btnGhost,
  cardPrimary,
  fmtNum,
  fmtOrderDate,
  type PillTone,
} from './adminUi';

interface AbuseReport {
  id: string;
  store_subdomain: string;
  store_brand_name: string | null;
  category: string;
  details: string;
  reporter_name: string | null;
  reporter_email: string | null;
  reporter_phone: string | null;
  status: 'new' | 'reviewed' | 'actioned' | 'dismissed';
  reviewed_by: string | null;
  reviewed_at: string | null;
  resolution_note: string | null;
  created_at: string;
}

const CATEGORY_AR: Record<string, string> = {
  fraud: 'احتيال / نصب',
  counterfeit: 'منتجات مقلدة',
  prohibited_goods: 'منتجات محظورة',
  harassment: 'إساءة أو تحرش',
  spam: 'رسائل مزعجة',
  privacy: 'انتهاك خصوصية',
  other: 'مخالفة أخرى',
};

const STATUS_META: Record<AbuseReport['status'], { label: string; tone: PillTone }> = {
  new: { label: 'جديد', tone: 'rose' },
  reviewed: { label: 'قيد المراجعة', tone: 'amber' },
  actioned: { label: 'تم اتخاذ إجراء', tone: 'emerald' },
  dismissed: { label: 'مرفوض', tone: 'neutral' },
};

async function adminFetch(
  path: string,
  body?: Record<string, unknown>,
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const adminToken = getAdminSessionToken();
  if (adminToken) headers['x-admin-session'] = adminToken;
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, data };
}

const messageOf = (data: Record<string, unknown> | null, fallback: string): string =>
  typeof data?.messageAr === 'string' && data.messageAr ? data.messageAr : fallback;

export const SecurityModule: React.FC<{
  onToast: (message: string, ok: boolean) => void;
  onOpenStore: (subdomain: string) => void;
}> = ({ onToast, onOpenStore }) => {
  const [reports, setReports] = useState<AbuseReport[]>([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('new');
  const [busyId, setBusyId] = useState<string>('');
  const [maintenanceBusy, setMaintenanceBusy] = useState<'' | 'dry' | 'run'>('');
  const [maintenanceResult, setMaintenanceResult] = useState<string>('');

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}&limit=100` : '?limit=100';
      const { status, data } = await adminFetch(`/api/admin/stores/abuse-reports${qs}`);
      if (status !== 200 || data?.ok !== true) {
        onToast(messageOf(data, 'تحميل البلاغات فشل.'), false);
        setReports([]);
        return;
      }
      setTableMissing(data.tableMissing === true);
      setReports(
        Array.isArray(data.reports) ? (data.reports as AbuseReport[]) : [],
      );
      if (data.tableMissing === true && typeof data.warningAr === 'string') {
        onToast(data.warningAr, false);
      }
    } catch {
      onToast('تحميل البلاغات فشل — اتأكد من الاتصال.', false);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onToast]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const triage = async (
    report: AbuseReport,
    action: 'reviewed' | 'actioned' | 'dismissed',
  ) => {
    setBusyId(report.id);
    try {
      const { status, data } = await adminFetch('/api/admin/stores/abuse-reports', {
        id: report.id,
        action,
      });
      if (status !== 200 || data?.ok !== true) {
        onToast(messageOf(data, 'تحديث البلاغ فشل.'), false);
        return;
      }
      onToast('تم تحديث حالة البلاغ.', true);
      await loadReports();
    } catch {
      onToast('تحديث البلاغ فشل — اتأكد من الاتصال.', false);
    } finally {
      setBusyId('');
    }
  };

  const killSwitchFromReport = async (report: AbuseReport) => {
    const reason = window.prompt(
      `إيقاف متجر ${report.store_brand_name || report.store_subdomain} فوراً؟\nاكتب سبب الإيقاف (هيتسجل في سجل التدقيق):`,
      `بلاغ مخالفة: ${CATEGORY_AR[report.category] ?? report.category}`,
    );
    if (reason === null) return;
    setBusyId(report.id);
    try {
      const { status, data } = await adminFetch('/api/admin/stores/kill-switch', {
        subdomain: report.store_subdomain,
        action: 'suspend',
        reason: reason.trim(),
      });
      if (status !== 200 || data?.ok !== true) {
        onToast(messageOf(data, 'إيقاف المتجر فشل.'), false);
        return;
      }
      onToast(messageOf(data, 'تم إيقاف المتجر.'), true);
      const warnings = Array.isArray(data.warnings)
        ? data.warnings.filter((w): w is string => typeof w === 'string')
        : [];
      if (warnings.length) onToast(warnings.join(' — '), false);
      await adminFetch('/api/admin/stores/abuse-reports', {
        id: report.id,
        action: 'actioned',
        resolutionNote: `تم إيقاف المتجر: ${reason.trim()}`,
      }).catch(() => null);
      await loadReports();
    } catch {
      onToast('إيقاف المتجر فشل — اتأكد من الاتصال.', false);
    } finally {
      setBusyId('');
    }
  };

  const runMaintenance = async (dryRun: boolean) => {
    if (
      !dryRun &&
      !window.confirm(
        'تشغيل الصيانة فعلياً؟ هيتحذف ملفات تخزين يتيمة أقدم من 48 ساعة (حد أقصى 200) وصفوف rate-limit منتهية. الملفات المرتبطة بطلبات/رسائل مش بتتلمس.',
      )
    ) {
      return;
    }
    setMaintenanceBusy(dryRun ? 'dry' : 'run');
    setMaintenanceResult('');
    try {
      const { status, data } = await adminFetch('/api/cron/maintenance', { dryRun });
      if (!data || (status !== 200 && status !== 207)) {
        onToast(messageOf(data, 'تشغيل الصيانة فشل.'), false);
        setMaintenanceResult(JSON.stringify(data, null, 2));
        return;
      }
      onToast(messageOf(data, 'خلصت الصيانة.'), data.ok === true);
      setMaintenanceResult(JSON.stringify(data.jobs ?? data, null, 2));
    } catch {
      onToast('تشغيل الصيانة فشل — اتأكد من الاتصال.', false);
    } finally {
      setMaintenanceBusy('');
    }
  };

  const newCount = reports.filter((r) => r.status === 'new').length;

  return (
    <div className="space-y-4">
      {/* Security posture */}
      <section className={`${cardPrimary} p-4 sm:p-5 space-y-3`}>
        <h3 className="font-black text-base text-[#141517] flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
          الأمان والصيانة
        </h3>
        <ul className="text-xs font-bold text-[#5A5E68] leading-relaxed space-y-1.5 list-disc pr-5">
          <li>
            زر إيقاف المتجر (Kill Switch) من قسم «المتاجر والدومينات» أو من بلاغ
            مخالفة تحت — بيوقف الرابط فوراً وبيتسجل في سجل التدقيق بالسبب.
          </li>
          <li>
            بلاغات «إبلاغ عن مخالفة» من فوتر أي متجر حي بتوصل هنا، وبيانات
            المُبلِّغ مش بتظهر لصاحب المتجر.
          </li>
          <li>
            الصيانة الدورية شغالة تلقائياً كل يوم 03:00 UTC
            (<span dir="ltr">/api/cron/maintenance</span> بمفتاح CRON_SECRET):
            حذف ملفات التخزين اليتيمة أقدم من 48 ساعة (حد أقصى 200 في المرة)
            وتنظيف rate-limit المنتهي، مع ملخص تدقيق.
          </li>
          <li>
            الشروط والأحكام على <span dir="ltr">#/terms</span> والموافقة عليها
            إجبارية عند شراء متجر، ووقتها بيتسجل في الطلب.
          </li>
        </ul>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            className={btnGhost}
            disabled={maintenanceBusy !== ''}
            onClick={() => void runMaintenance(true)}
          >
            {maintenanceBusy === 'dry' ? (
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Wrench className="w-4 h-4" strokeWidth={1.75} />
            )}
            معاينة الصيانة (Dry-run)
          </button>
          <button
            type="button"
            className={btnAccent}
            disabled={maintenanceBusy !== ''}
            onClick={() => void runMaintenance(false)}
          >
            {maintenanceBusy === 'run' ? (
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Play className="w-4 h-4" strokeWidth={1.75} />
            )}
            تشغيل الصيانة الآن
          </button>
        </div>
        {maintenanceResult ? (
          <pre
            dir="ltr"
            className="text-[11px] leading-relaxed bg-[#FAF9F6] border border-[#E6E3DC] rounded-xl p-3 overflow-x-auto max-h-80 overflow-y-auto text-left tabular-nums"
          >
            {maintenanceResult}
          </pre>
        ) : null}
      </section>

      {/* Abuse reports */}
      <section className={`${cardPrimary} p-4 sm:p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-black text-base text-[#141517] flex items-center gap-2">
            <Flag className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
            بلاغات المخالفات
            {statusFilter === 'new' && newCount > 0 ? (
              <Pill tone="rose">{fmtNum(newCount)} جديد</Pill>
            ) : null}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {[
              { value: 'new', label: 'الجديدة' },
              { value: 'reviewed', label: 'قيد المراجعة' },
              { value: 'actioned', label: 'تم إجراء' },
              { value: 'dismissed', label: 'المرفوضة' },
              { value: '', label: 'الكل' },
            ].map((opt) => (
              <button
                key={opt.value || 'all'}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={
                  statusFilter === opt.value
                    ? 'px-3 py-1.5 rounded-xl bg-[#141517] text-white text-xs font-black'
                    : 'px-3 py-1.5 rounded-xl bg-white text-[#141517] text-xs font-black border border-[#E6E3DC] hover:bg-[#FAF9F6]'
                }
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              className={btnGhost}
              onClick={() => void loadReports()}
              disabled={loading}
              aria-label="تحديث البلاغات"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
              تحديث
            </button>
          </div>
        </div>

        {tableMissing ? (
          <p className="text-xs font-black p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 leading-relaxed">
            جدول البلاغات لسه مش موجود في قاعدة البيانات — شغّل
            supabase/final-fortress-hardening.sql في Supabase SQL Editor.
          </p>
        ) : loading ? (
          <p className="text-sm font-bold text-[#5A5E68] flex items-center gap-2 py-6 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
            جاري تحميل البلاغات…
          </p>
        ) : reports.length === 0 ? (
          <EmptyState
            icon={<Flag className="w-5 h-5" strokeWidth={1.75} />}
            title="مفيش بلاغات هنا"
            hint="بلاغات «إبلاغ عن مخالفة» من فوتر المتاجر الحية هتظهر هنا للمراجعة."
          />
        ) : (
          <div className="space-y-3">
            {reports.map((report) => {
              const meta = STATUS_META[report.status] ?? STATUS_META.new;
              const busy = busyId === report.id;
              return (
                <article
                  key={report.id}
                  className="border border-[#E6E3DC] rounded-2xl p-4 space-y-2.5 bg-white"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={meta.tone}>{meta.label}</Pill>
                    <Pill tone="accent">
                      {CATEGORY_AR[report.category] ?? report.category}
                    </Pill>
                    <span className="text-xs font-black text-[#141517]">
                      {report.store_brand_name || report.store_subdomain}
                    </span>
                    <span
                      className="text-[11px] font-bold text-[#C2410C] bg-orange-50 border border-orange-200 rounded-md px-2 py-0.5"
                      dir="ltr"
                    >
                      /store/{report.store_subdomain}
                    </span>
                    <span className="text-[11px] font-bold text-[#5A5E68] tabular-nums mr-auto">
                      {fmtOrderDate(report.created_at)}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-[#141517] leading-relaxed whitespace-pre-wrap break-words">
                    {report.details}
                  </p>
                  {(report.reporter_name ||
                    report.reporter_email ||
                    report.reporter_phone) && (
                    <p className="text-[11px] font-bold text-[#5A5E68]">
                      المُبلِّغ: {report.reporter_name || '—'}
                      {report.reporter_email ? (
                        <>
                          {' '}· <span dir="ltr">{report.reporter_email}</span>
                        </>
                      ) : null}
                      {report.reporter_phone ? (
                        <>
                          {' '}· <span dir="ltr">{report.reporter_phone}</span>
                        </>
                      ) : null}
                    </p>
                  )}
                  {report.resolution_note ? (
                    <p className="text-[11px] font-bold text-[#5A5E68]">
                      ملحوظة الإجراء: {report.resolution_note}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      className={btnGhost}
                      onClick={() => onOpenStore(report.store_subdomain)}
                    >
                      فتح المتجر
                    </button>
                    {report.status === 'new' && (
                      <button
                        type="button"
                        className={btnGhost}
                        disabled={busy}
                        onClick={() => void triage(report, 'reviewed')}
                      >
                        قيد المراجعة
                      </button>
                    )}
                    {report.status !== 'actioned' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void killSwitchFromReport(report)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-black border border-rose-900 transition-colors disabled:opacity-50"
                      >
                        <Power className="w-4 h-4" strokeWidth={1.75} />
                        إيقاف المتجر فوراً
                      </button>
                    )}
                    {report.status !== 'dismissed' && (
                      <button
                        type="button"
                        className={btnGhost}
                        disabled={busy}
                        onClick={() => void triage(report, 'dismissed')}
                      >
                        رفض البلاغ
                      </button>
                    )}
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#5A5E68]" strokeWidth={1.75} />
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
