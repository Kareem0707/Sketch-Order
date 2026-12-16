// Admin OS M10 — سجل التدقيق (2026-12-13).
// Timeline over admin_audit_logs merged with the local mirror
// (lib/admin/auditLog.ts): category filter, search, date range,
// icon + pill + Arabic label + actor + timestamp per entry,
// expandable metadata JSON, CSV export (UTF-8 BOM).
import React from 'react';
import {
  Archive,
  ChevronDown,
  Download,
  LayoutTemplate,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
  Settings2,
  ShoppingBag,
  Tag,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { AdminAuditLog } from '../../lib/admin/adminTypes';
import { cairoDateKey } from '../../lib/cairoTime'; // TZ-4: Cairo date, not UTC
import {
  AUDIT_CATEGORIES,
  auditActionLabelAr,
  auditCategory,
  buildAuditCsv,
  filterAuditLogs,
  loadAuditLogs,
  type AuditCategory,
} from '../../lib/admin/auditLog';
import {
  EmptyState,
  Pill,
  btnAccent,
  btnGhost,
  cardPrimary,
  cardSoft,
  fmtNum,
  fmtOrderDate,
  inputCls,
  type PillTone,
} from './adminUi';

const CATEGORY_ICONS: Record<AuditCategory, LucideIcon> = {
  orders: ShoppingBag,
  pricing: Tag,
  templates: LayoutTemplate,
  customers: Users,
  backups: Archive,
  settings: Settings2,
  sync: RefreshCw,
  other: ScrollText,
};

const CATEGORY_TONES: Record<AuditCategory, PillTone> = {
  orders: 'accent',
  pricing: 'emerald',
  templates: 'neutral',
  customers: 'amber',
  backups: 'neutral',
  settings: 'rose',
  sync: 'emerald',
  other: 'neutral',
};

const CATEGORY_LABELS: Record<AuditCategory, string> = {
  orders: 'الطلبات',
  pricing: 'الأسعار والخصومات',
  templates: 'القوالب',
  customers: 'العملاء',
  backups: 'النسخ الاحتياطية',
  settings: 'الإعدادات والأمان',
  sync: 'المزامنة',
  other: 'أخرى',
};

export const AuditModule: React.FC<{
  onToast: (message: string, ok: boolean) => void;
}> = ({ onToast }) => {
  const [logs, setLogs] = React.useState<AdminAuditLog[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [warning, setWarning] = React.useState<string | null>(null);
  const [category, setCategory] = React.useState<AuditCategory | 'all'>('all');
  const [query, setQuery] = React.useState('');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  const refresh = React.useCallback(async () => {
    setLoading(true);
    const result = await loadAuditLogs();
    setLogs(result.logs);
    setWarning(result.errorAr ?? null);
    setLoading(false);
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const filtered = React.useMemo(
    () =>
      filterAuditLogs(logs, {
        category,
        query,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }),
    [logs, category, query, fromDate, toDate],
  );

  const countsByCategory = React.useMemo(() => {
    const counts = new Map<AuditCategory | 'all', number>();
    counts.set('all', logs.length);
    for (const log of logs) {
      const cat = auditCategory(log.actionType);
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return counts;
  }, [logs]);

  const handleExportCsv = () => {
    if (filtered.length === 0) {
      onToast('مفيش سجلات مطابقة للفلتر الحالي عشان تتصدّر.', false);
      return;
    }
    const blob = new Blob([buildAuditCsv(filtered)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sketch-order-audit-${cairoDateKey()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onToast(`اتصدّر ${fmtNum(filtered.length)} سجل CSV.`, true);
  };

  return (
    <div className="space-y-4">
      <section className={`${cardPrimary} p-4 sm:p-6 space-y-4`} aria-label="فلاتر سجل التدقيق">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E3DC] pb-4">
          <div>
            <h2 className="font-black text-lg text-[#141517] flex items-center gap-2">
              <ScrollText className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
              سجل التدقيق
            </h2>
            <p className="text-xs font-bold text-[#5A5E68] mt-1 leading-relaxed">
              كل إجراء إداري متسجل: اعتماد/رفض الطلبات، الأسعار وأكواد الخصم، تعديلات
              القوالب، العملاء، النسخ الاحتياطية، المزامنة، الإعدادات وتسجيل الدخول.
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void refresh()} disabled={loading} className={btnGhost}>
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
              )}
              تحديث
            </button>
            <button type="button" onClick={handleExportCsv} className={btnAccent}>
              <Download className="w-4 h-4" strokeWidth={1.75} />
              تصدير CSV
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="تصنيف السجل">
          {AUDIT_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              aria-pressed={category === cat.id}
              className={`px-3 py-1.5 rounded-full border text-xs font-black transition-colors ${
                category === cat.id
                  ? 'bg-[#141517] text-white border-[#141517]'
                  : 'bg-white text-[#141517] border-[#E6E3DC] hover:border-[#141517]'
              }`}
            >
              {cat.labelAr} ({fmtNum(countsByCategory.get(cat.id) ?? 0)})
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="relative block">
            <Search
              className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#5A5E68]"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالملخص، المنفّذ، رقم الطلب…"
              className={`${inputCls} pr-9`}
              aria-label="بحث في سجل التدقيق"
            />
          </label>
          <label className="block">
            <span className="sr-only">من تاريخ</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className={inputCls}
              aria-label="من تاريخ"
            />
          </label>
          <label className="block">
            <span className="sr-only">إلى تاريخ</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className={inputCls}
              aria-label="إلى تاريخ"
            />
          </label>
        </div>
        {warning ? (
          <p className="text-xs font-black p-3 rounded-xl border bg-neutral-50 border-neutral-200 text-amber-900 leading-relaxed">
            {warning}
          </p>
        ) : null}
      </section>

      <section className={`${cardSoft} p-4 sm:p-5`} aria-label="الخط الزمني للنشاط">
        {loading ? (
          <p className="p-8 text-center text-sm font-bold text-[#5A5E68]">جاري تحميل السجل…</p>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ScrollText className="w-5 h-5" strokeWidth={1.75} />}
            title={logs.length === 0 ? 'مفيش نشاط متسجل لسه' : 'مفيش سجلات مطابقة للفلتر'}
            hint={
              logs.length === 0
                ? 'أي إجراء إداري (اعتماد طلب، نشر سعر، نسخة احتياطية…) هيظهر هنا على طول.'
                : 'جرّب تصنيف تاني أو وسّع نطاق التاريخ.'
            }
          />
        ) : (
          <ol className="relative space-y-1">
            {filtered.map((log, index) => {
              const cat = auditCategory(log.actionType);
              const Icon = CATEGORY_ICONS[cat];
              const expanded = expandedId === (log.id ?? String(index));
              const hasMetadata = Boolean(log.metadata && Object.keys(log.metadata).length > 0);
              return (
                <li key={log.id ?? index} className="relative flex gap-3">
                  {/* Timeline rail */}
                  <div className="flex flex-col items-center">
                    <span className="w-9 h-9 rounded-xl bg-[#FAF9F6] border border-[#E6E3DC] flex items-center justify-center text-[#C2410C] shrink-0 z-10">
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                    </span>
                    {index < filtered.length - 1 ? (
                      <span className="w-px flex-1 bg-[#E6E3DC] min-h-3" aria-hidden="true" />
                    ) : null}
                  </div>
                  <div className="flex-1 min-w-0 pb-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone={CATEGORY_TONES[cat]}>{auditActionLabelAr(log.actionType)}</Pill>
                      <span className="text-[11px] font-black text-[#5A5E68]">
                        {CATEGORY_LABELS[cat]}
                      </span>
                      <span className="text-[11px] font-bold text-[#5A5E68]">
                        {fmtOrderDate(log.createdAt)}
                      </span>
                      {log.actorEmail ? (
                        <span className="text-[11px] font-bold text-[#5A5E68]" dir="ltr">
                          {log.actorEmail}
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold text-[#5A5E68]">الأدمن</span>
                      )}
                    </div>
                    <p className="font-bold text-sm text-[#141517] mt-1 leading-relaxed">
                      {log.summaryAr || auditActionLabelAr(log.actionType)}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="text-[11px] font-bold text-[#5A5E68]" dir="ltr">
                        {log.actionType}
                        {log.entityId ? ` · ${log.entityId}` : ''}
                      </span>
                      {hasMetadata ? (
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : log.id ?? String(index))}
                          aria-expanded={expanded}
                          className="inline-flex items-center gap-1 text-[11px] font-black text-[#C2410C] hover:underline"
                        >
                          التفاصيل
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
                            strokeWidth={1.75}
                          />
                        </button>
                      ) : null}
                    </div>
                    {expanded && hasMetadata ? (
                      <pre
                        dir="ltr"
                        className="mt-2 p-3 rounded-xl bg-[#141517] text-[#FAF9F6] text-[11px] leading-relaxed overflow-x-auto text-left"
                      >
                        {JSON.stringify(log.metadata, null, 2)}
                      </pre>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
};
