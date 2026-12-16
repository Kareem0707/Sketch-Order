// Admin OS — طلبات الباقة المخصصة (M4, 2026-12-13).
// Sub-tab inside the orders area: custom-plan quote requests from
// admin_custom_quotes (admin-email RLS read), with a status workflow
// (pending -> contacted -> quoted -> accepted/rejected/archived).
// Until admin-schema.sql is (re-)run the table is missing: the module
// says so plainly and still shows quotes saved locally on this
// device (the quote modal's local mirror) marked محلي.

import React, { useCallback, useEffect, useState } from 'react';
import { Mail, MessageCircle, RefreshCcw, Sparkles } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { CUSTOM_QUOTE_LOCAL_KEY } from '../CustomQuoteModal';
import { EmptyState, Pill, btnGhost, cardPrimary, fmtOrderDate, waLink, type PillTone } from './adminUi';
import { SketchSelect } from '../ui/SketchSelect';
import { safeLocalSet, safeJsonParse } from '../../lib/safe';
import { fetchAllPaginated } from '../../lib/paginated';

export type CustomQuoteStatus =
  | 'pending'
  | 'contacted'
  | 'quoted'
  | 'accepted'
  | 'rejected'
  | 'archived';

export interface AdminCustomQuote {
  id?: string;
  quote_code: string;
  customer_name: string;
  whatsapp: string;
  email: string;
  store_type: string | null;
  template_inspiration: string | null;
  features: string[] | null;
  budget: string | null;
  timeline: string | null;
  notes: string | null;
  status: CustomQuoteStatus;
  created_at: string;
  local?: boolean;
}

const STATUS_META: Record<CustomQuoteStatus, { label: string; tone: PillTone }> = {
  pending: { label: 'جديد — بانتظار الرد', tone: 'accent' },
  contacted: { label: 'تم التواصل', tone: 'amber' },
  quoted: { label: 'تم إرسال عرض السعر', tone: 'neutral' },
  accepted: { label: 'مقبول', tone: 'emerald' },
  rejected: { label: 'مرفوض', tone: 'rose' },
  archived: { label: 'مؤرشف', tone: 'neutral' },
};

function loadLocalQuotes(): AdminCustomQuote[] {
  try {
    const raw = localStorage.getItem(CUSTOM_QUOTE_LOCAL_KEY);
    if (!raw) return [];
    const parsed = safeJsonParse(raw) as AdminCustomQuote[];
    return Array.isArray(parsed) ? parsed.filter((q) => q && q.customer_name) : [];
  } catch {
    return [];
  }
}

export const CustomQuotesModule: React.FC = () => {
  const [quotes, setQuotes] = useState<AdminCustomQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [statusError, setStatusError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const local = loadLocalQuotes();
    if (!isSupabaseConfigured || !supabase) {
      setTableMissing(true);
      setQuotes(local);
      setLoading(false);
      return;
    }
    try {
      const client = supabase;
      const read = await fetchAllPaginated<AdminCustomQuote>((from, to, signal) =>
        client
          .from('admin_custom_quotes')
          .select('*')
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to)
          .abortSignal(signal),
      );
      if (!read.complete && read.rows.length === 0) {
        throw new Error(read.error?.message ?? 'quotes read failed');
      }
      const remote = read.rows;
      const remoteCodes = new Set(remote.map((q) => q.quote_code));
      // Local mirror entries not yet in the DB (same-device submits
      // before the schema ran) stay visible, marked محلي.
      const localOnly = local.filter((q) => !q.quote_code || !remoteCodes.has(q.quote_code));
      setQuotes([...localOnly, ...remote]);
      setTableMissing(false);
    } catch {
      setTableMissing(true);
      setQuotes(local);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (quote: AdminCustomQuote, status: CustomQuoteStatus) => {
    const previous = quote.status;
    setStatusError('');
    setQuotes((prev) =>
      prev.map((q) => (q.quote_code === quote.quote_code && q.created_at === quote.created_at ? { ...q, status } : q)),
    );
    if (quote.local || !supabase) {
      // Local-only quote: persist the status in the local mirror,
      // otherwise it silently reverted on the next load.
      try {
        const local = loadLocalQuotes().map((q) =>
          q.quote_code === quote.quote_code && q.created_at === quote.created_at ? { ...q, status } : q,
        );
        safeLocalSet(CUSTOM_QUOTE_LOCAL_KEY, JSON.stringify(local));
      } catch {
        setStatusError('حفظ حالة الطلب المحلي فشل — الحالة هترجع لما تحدّث الصفحة.');
      }
      return;
    }
    setBusyCode(quote.quote_code);
    try {
      const { error } = await supabase
        .from('admin_custom_quotes')
        .update({ status })
        .eq('quote_code', quote.quote_code);
      if (error) throw error;
    } catch {
      setQuotes((prev) =>
        prev.map((q) => (q.quote_code === quote.quote_code && q.created_at === quote.created_at ? { ...q, status: previous } : q)),
      );
      setStatusError('حفظ حالة طلب عرض السعر فشل — رجعنا الحالة زي ما كانت، حاول تاني.');
    } finally {
      setBusyCode(null);
    }
  };

  return (
    <div className="space-y-4" data-custom-quotes-module>
      <div className={`${cardPrimary} flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4`}>
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#F97316]" strokeWidth={1.75} />
          <h3 className="text-base font-black text-[#141517]">طلبات الباقة المخصصة</h3>
          <Pill tone="accent">{quotes.length}</Pill>
        </div>
        <button type="button" className={btnGhost} onClick={() => void load()}>
          <RefreshCcw className="h-3.5 w-3.5" />
          تحديث
        </button>
      </div>

      {statusError && (
        <p role="alert" className="rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs leading-relaxed font-black text-rose-800">
          {statusError}
        </p>
      )}

      {tableMissing && (
        <p className="rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs leading-relaxed font-bold text-amber-800">
          جدول admin_custom_quotes مش موجود لسه في Supabase — شغّل ملف
          supabase/admin-schema.sql من SQL Editor عشان طلبات عرض السعر تتسجل
          وتظهر هنا من كل الأجهزة. اللي ظاهر تحت دلوقتي محفوظ محلياً على
          الجهاز ده بس.
        </p>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm font-bold text-[#5A5E68]">جاري التحميل…</p>
      ) : quotes.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-5 w-5" strokeWidth={1.75} />}
          title="لسه مفيش طلبات باقة مخصصة"
          hint="أول ما عميل يضغط «اطلب عرض سعر لمتجرك المخصص» ويبعت النموذج، طلبه هيظهر هنا برقم #CQ-XXXX."
        />
      ) : (
        <div className="space-y-3.5">
          {quotes.map((q) => {
            const meta = STATUS_META[q.status] ?? STATUS_META.pending;
            const wa = waLink(
              q.whatsapp,
              `أهلاً ${q.customer_name}، بخصوص طلب عرض سعر الباقة المخصصة ${q.quote_code || ''} من Sketch Order`,
            );
            return (
              <article
                key={`${q.quote_code}-${q.created_at}`}
                className={`${cardPrimary} space-y-3 p-4 sm:p-5`}
                data-custom-quote={q.quote_code}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E3DC] pb-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                    <span
                      className="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-[13px] font-black text-[#C2410C]"
                      dir="ltr"
                    >
                      {q.quote_code || '#CQ-LOCAL'}
                    </span>
                    <h4 className="truncate text-base font-black text-[#141517]">
                      {q.customer_name}
                    </h4>
                    {q.local && <Pill tone="amber">محلي</Pill>}
                    <Pill tone={meta.tone}>{meta.label}</Pill>
                  </div>
                  <span className="text-[11px] font-bold text-[#5A5E68]">
                    {fmtOrderDate(q.created_at)}
                  </span>
                </div>

                <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-[13px] font-bold text-[#141517] sm:grid-cols-2">
                  <div>واتساب: <span dir="ltr">{q.whatsapp}</span></div>
                  <div>الإيميل: <span dir="ltr">{q.email}</span></div>
                  {q.store_type && <div>نوع المتجر: {q.store_type}</div>}
                  {q.template_inspiration && (
                    <div>قالب للإلهام: <span dir="auto">{q.template_inspiration}</span></div>
                  )}
                  {q.budget && <div>الميزانية: {q.budget}</div>}
                  {q.timeline && <div>المدة: {q.timeline}</div>}
                  {q.features && q.features.length > 0 && (
                    <div className="sm:col-span-2">المميزات: {q.features.join('، ')}</div>
                  )}
                  {q.notes && <div className="sm:col-span-2">تفاصيل: {q.notes}</div>}
                </dl>

                <div className="flex flex-wrap items-center gap-2">
                  {wa && (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803D] px-3.5 py-2 text-xs font-black text-white transition-colors hover:bg-[#166534]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      واتساب العميل
                    </a>
                  )}
                  <a
                    href={`mailto:${q.email}?subject=${encodeURIComponent(`عرض سعر الباقة المخصصة ${q.quote_code}`)}`}
                    className={btnGhost}
                  >
                    <Mail className="h-3.5 w-3.5" />
                    إيميل العميل
                  </a>
                  <div className="mr-auto flex items-center gap-2 text-xs font-black text-[#5A5E68]">
                    الحالة
                    <SketchSelect
                      value={q.status}
                      disabled={busyCode === q.quote_code}
                      onChange={(v) => void setStatus(q, v as CustomQuoteStatus)}
                      className="rounded-xl border border-[#E6E3DC] bg-white px-2.5 py-2 text-xs font-black text-[#141517] outline-none focus:border-[#F97316]"
                      wrapperClassName="w-auto shrink-0"
                      theme="light"
                      aria-label="حالة طلب عرض السعر"
                      options={(Object.keys(STATUS_META) as CustomQuoteStatus[]).map((id) => ({
                        value: id,
                        label: STATUS_META[id].label,
                      }))}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
