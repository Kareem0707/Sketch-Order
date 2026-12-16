// Admin OS M9 — النسخ الاحتياطية (2026-12-13).
// Create (snapshot -> admin_backups or local mirror + instant JSON
// download), history, download / restore (safety modal + automatic
// pre-restore backup first) / delete, and local .json import with
// drag-drop + validation before any restore. Data layer:
// lib/admin/backups.ts.
import React from 'react';
import {
  Archive,
  AlertTriangle,
  Download,
  FileUp,
  History,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { ClientOrderRequest, TenantStoreAccount } from '../../types';
import type { AdminOrder } from '../../lib/admin/adminTypes';
import { formatNum } from '../../utils/format-numbers';
import {
  BACKUP_DOMAIN_LABELS_AR,
  BACKUP_TRIGGER_LABELS_AR,
  createBackup,
  downloadBackupSnapshot,
  deleteBackup,
  getBackupSnapshot,
  listBackups,
  restoreSnapshot,
  validateBackupSnapshot,
  type AdminBackupSnapshot,
  type BackupCounts,
  type BackupEntry,
} from '../../lib/admin/backups';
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
import { safeJsonParse } from '../../lib/safe';

export interface BackupsModuleProps {
  orders: ClientOrderRequest[];
  adminOrders: AdminOrder[];
  tenantStores: Record<string, TenantStoreAccount>;
  onRestored: (snapshot: AdminBackupSnapshot) => void;
  onToast: (message: string, ok: boolean) => void;
}

const TRIGGER_TONES: Record<BackupEntry['triggerType'], PillTone> = {
  manual: 'accent',
  auto: 'amber',
  pre_sync: 'neutral',
  pre_restore: 'amber',
  auto_upgrade_guard: 'amber',
};

// BAK-1: shared helper reports whether the download was actually
// dispatched; persistence flags come from createBackup itself.
const downloadSnapshot = downloadBackupSnapshot;

function fmtSize(sizeBytes: number | null): string {
  if (sizeBytes === null) return '—';
  const kb = sizeBytes / 1024;
  if (kb < 1024) return `${formatNum(kb, { maximumFractionDigits: 1 })} KB`;
  return `${formatNum(kb / 1024, { maximumFractionDigits: 2 })} MB`;
}

const CountsLine: React.FC<{ counts: BackupCounts | null }> = ({ counts }) => {
  if (!counts) return <span className="text-[#5A5E68]">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {(Object.keys(BACKUP_DOMAIN_LABELS_AR) as (keyof BackupCounts)[]).map((key) => (
        <Pill key={key} tone="neutral">
          {BACKUP_DOMAIN_LABELS_AR[key]}: {fmtNum(counts[key] ?? 0)}
        </Pill>
      ))}
    </span>
  );
};

interface RestoreTarget {
  snapshot: AdminBackupSnapshot;
  sourceLabel: string;
}

export const BackupsModule: React.FC<BackupsModuleProps> = ({
  orders,
  adminOrders,
  tenantStores,
  onRestored,
  onToast,
}) => {
  const [entries, setEntries] = React.useState<BackupEntry[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [listWarning, setListWarning] = React.useState<string | null>(null);
  const [label, setLabel] = React.useState('');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = React.useState<RestoreTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<BackupEntry | null>(null);
  const [dragOver, setDragOver] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const refresh = React.useCallback(async () => {
    setLoading(true);
    const result = await listBackups();
    setEntries(result.entries);
    setListWarning(result.errorAr ?? null);
    setLoading(false);
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleCreate = async () => {
    setBusy('create');
    try {
      const result = await createBackup({
        orders,
        adminOrders,
        stores: tenantStores,
        label: label.trim() || null,
        trigger: 'manual',
      });
      // Instant JSON download — the file exists even pre-SQL.
      const downloaded = downloadSnapshot(result.snapshot);
      setLabel('');
      const persisted =
        result.persistedCloud || result.persistedLocal || downloaded;
      onToast(
        result.warningAr ??
          (persisted
            ? `اتعملت نسخة احتياطية (${fmtSize(result.entry.sizeBytes)}) — ${result.persistedCloud ? 'اتحفظت في السحابة' : result.persistedLocal ? 'اتحفظت محلياً على الجهاز ده' : 'نزلت كملف JSON على جهازك'}.`
            : 'النسخة اتعملت بس ما اتحفظتش في أي مكان — نزّلها كملف JSON دلوقتي.'),
        persisted && !result.warningAr,
      );
      await refresh();
    } catch (err) {
      onToast(
        `إنشاء النسخة الاحتياطية فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}).`,
        false,
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async (entry: BackupEntry) => {
    setBusy(`download-${entry.id}`);
    const { snapshot, errorAr } = await getBackupSnapshot(entry);
    setBusy(null);
    if (!snapshot) {
      onToast(errorAr ?? 'مش قادر أجيب النسخة دي.', false);
      return;
    }
    downloadSnapshot(snapshot);
    onToast('نزل ملف النسخة الاحتياطية JSON.', true);
  };

  const openRestore = async (entry: BackupEntry) => {
    setBusy(`restore-open-${entry.id}`);
    const { snapshot, errorAr } = await getBackupSnapshot(entry);
    setBusy(null);
    if (!snapshot) {
      onToast(errorAr ?? 'مش قادر أجيب النسخة دي للاستعادة.', false);
      return;
    }
    setRestoreTarget({
      snapshot,
      sourceLabel: entry.label || `نسخة ${fmtOrderDate(entry.createdAt)}`,
    });
  };

  const handleRestore = async () => {
    if (!restoreTarget) return;
    setBusy('restore');
    try {
      // FLOW-56: restoreSnapshot itself validates, gates partial
      // backups, and takes the pre_restore snapshot before any
      // mutation. Confirming this modal (with the partial warning
      // shown below when present) is the explicit allowPartial.
      const result = await restoreSnapshot(restoreTarget.snapshot, restoreTarget.sourceLabel, {
        allowPartial: restoreTarget.snapshot.partial_error.length > 0,
      });
      onRestored(restoreTarget.snapshot);
      setRestoreTarget(null);
      onToast(
        `تمت الاستعادة: ${fmtNum(result.counts.orders)} طلب، ${fmtNum(result.counts.customers)} عميل، ${fmtNum(result.counts.stores)} متجر.` +
          (result.cloudDomains.length
            ? ` اترفع للسحابة: ${result.cloudDomains.join('، ')}.`
            : ' الاستعادة محلية على الجهاز ده.') +
          (result.warningsAr.length ? ` تنبيهات: ${result.warningsAr.join(' ')}` : ''),
        result.warningsAr.length === 0,
      );
      await refresh();
    } catch (err) {
      onToast(
        `الاستعادة فشلت (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — البيانات الحالية زي ما هي، ونسخة ما قبل الاستعادة اتعملت.`,
        false,
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy('delete');
    const result = await deleteBackup(deleteTarget);
    setBusy(null);
    setDeleteTarget(null);
    onToast(result.ok ? 'اتمسحت النسخة الاحتياطية.' : result.errorAr ?? 'الحذف فشل.', result.ok);
    await refresh();
  };

  const handleImportFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.json')) {
      onToast('الملف لازم يكون .json صادر من لوحة الأدمن.', false);
      return;
    }
    try {
      const text = await file.text();
      const INVALID = Symbol('invalid-json');
      const parsed: unknown = safeJsonParse<unknown>(text, INVALID);
      if (parsed === INVALID) {
        onToast('الملف مش JSON صالح — اختار ملف نسخة احتياطية صادر من هنا.', false);
        return;
      }
      const validated = validateBackupSnapshot(parsed);
      if (!validated.ok) {
        onToast(validated.errorAr, false);
        return;
      }
      setRestoreTarget({ snapshot: validated.snapshot, sourceLabel: `ملف ${file.name}` });
    } catch {
      onToast('قراءة الملف فشلت — حاول تاني.', false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Create + import */}
      <section className={`${cardPrimary} p-4 sm:p-6 space-y-5`} aria-label="إنشاء نسخة احتياطية">
        <div className="border-b border-[#E6E3DC] pb-4">
          <h2 className="font-black text-lg text-[#141517] flex items-center gap-2">
            <Archive className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
            النسخ الاحتياطية
          </h2>
          <p className="text-xs font-bold text-[#5A5E68] mt-1 leading-relaxed">
            نسخة واحدة فيها الطلبات والعملاء والمتاجر وباقات الأسعار وأكواد الخصم وتعديلات
            القوالب والإعدادات. بتتحفظ في السحابة (admin_backups) وبينزل ملف JSON على جهازك
            في نفس اللحظة. قبل أي مزامنة سحابية بتتعمل نسخة تلقائية (مرة كل 6 ساعات بالكتير)،
            وقبل أي استعادة بتتعمل نسخة من الحالة الحالية.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="اسم اختياري للنسخة — مثال: قبل تغيير الأسعار"
            className={`${inputCls} flex-1`}
            aria-label="اسم النسخة الاحتياطية"
          />
          <button
            type="button"
            onClick={() => void handleCreate()}
            disabled={busy !== null}
            className={`${btnAccent} whitespace-nowrap`}
          >
            {busy === 'create' ? (
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Plus className="w-4 h-4" strokeWidth={1.75} />
            )}
            إنشاء نسخة احتياطية الآن
          </button>
        </div>

        <div
          role="button"
          tabIndex={0}
          aria-label="استيراد نسخة احتياطية من ملف JSON"
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleImportFile(file);
          }}
          className={`p-5 rounded-2xl border-[1.5px] border-dashed text-center cursor-pointer transition-colors ${
            dragOver ? 'border-[#F97316] bg-orange-50' : 'border-[#E6E3DC] bg-[#FAF9F6]'
          }`}
        >
          <FileUp className="w-6 h-6 mx-auto text-[#C2410C]" strokeWidth={1.75} />
          <p className="font-black text-sm text-[#141517] mt-2">
            استيراد نسخة من ملف .json
          </p>
          <p className="text-xs font-bold text-[#5A5E68] mt-1">
            اسحب الملف هنا أو اضغط للاختيار — هيتفحص (schemaVersion والمفاتيح المطلوبة)
            قبل ما تظهر شاشة الاستعادة.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label="اختيار ملف نسخة احتياطية"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportFile(file);
              e.target.value = '';
            }}
          />
        </div>
      </section>

      {/* History */}
      <section className={`${cardSoft} overflow-hidden`} aria-label="سجل النسخ الاحتياطية">
        <div className="p-4 sm:p-5 border-b border-[#E6E3DC] flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-black text-base text-[#141517] flex items-center gap-2">
            <History className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
            سجل النسخ ({fmtNum(entries.length)})
          </h3>
          <button type="button" onClick={() => void refresh()} disabled={loading} className={btnGhost}>
            تحديث
          </button>
        </div>
        {listWarning ? (
          <p className="mx-4 sm:mx-5 mt-4 text-xs font-black p-3 rounded-xl border bg-neutral-50 border-neutral-200 text-amber-900 leading-relaxed">
            {listWarning}
          </p>
        ) : null}
        {loading ? (
          <p className="p-8 text-center text-sm font-bold text-[#5A5E68]">جاري تحميل النسخ…</p>
        ) : entries.length === 0 ? (
          <div className="p-4 sm:p-5">
            <EmptyState
              icon={<Archive className="w-5 h-5" strokeWidth={1.75} />}
              title="مفيش نسخ احتياطية لسه"
              hint="اضغط «إنشاء نسخة احتياطية الآن» — هتتحفظ هنا وبينزل ملف JSON على جهازك."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="text-right text-[11px] font-black text-[#5A5E68] border-b border-[#E6E3DC]">
                  <th className="p-3">التاريخ</th>
                  <th className="p-3">الاسم / النوع</th>
                  <th className="p-3">المحتويات</th>
                  <th className="p-3">الحجم</th>
                  <th className="p-3">المصدر</th>
                  <th className="p-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b border-[#E6E3DC]/70 align-top">
                    <td className="p-3 font-bold text-[#141517] whitespace-nowrap">
                      {fmtOrderDate(entry.createdAt)}
                      {entry.createdBy ? (
                        <span className="block text-[11px] font-bold text-[#5A5E68]" dir="ltr">
                          {entry.createdBy}
                        </span>
                      ) : null}
                    </td>
                    <td className="p-3">
                      <span className="font-black text-[#141517] block">
                        {entry.label || 'بدون اسم'}
                      </span>
                      <Pill tone={TRIGGER_TONES[entry.triggerType]}>
                        {BACKUP_TRIGGER_LABELS_AR[entry.triggerType]}
                      </Pill>
                    </td>
                    <td className="p-3">
                      <CountsLine counts={entry.counts} />
                    </td>
                    <td className="p-3 font-bold text-[#141517] whitespace-nowrap" dir="ltr">
                      {fmtSize(entry.sizeBytes)}
                    </td>
                    <td className="p-3">
                      <Pill tone={entry.source === 'cloud' ? 'emerald' : 'amber'}>
                        {entry.source === 'cloud' ? 'سحابة' : 'محلي'}
                      </Pill>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDownload(entry)}
                          disabled={busy !== null}
                          className={btnGhost}
                        >
                          <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                          تحميل JSON
                        </button>
                        <button
                          type="button"
                          onClick={() => void openRestore(entry)}
                          disabled={busy !== null}
                          className={btnGhost}
                        >
                          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                          استعادة
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(entry)}
                          disabled={busy !== null}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-neutral-50 text-rose-700 text-xs font-black border border-neutral-200 transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Restore safety modal */}
      {restoreTarget ? (
        <div
          dir="rtl"
          className="fixed inset-0 z-[95] flex justify-center overflow-y-auto overscroll-contain p-4 bg-[#141517]/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد استعادة نسخة احتياطية"
        >
          <div className="max-w-lg w-full m-auto bg-white rounded-2xl p-6 border-[1.5px] border-[#141517] shadow-[4px_4px_0_#141517] space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6E3DC] pb-3">
              <h3 className="font-black text-base text-[#141517] flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
                استعادة: {restoreTarget.sourceLabel}
              </h3>
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="text-[#5A5E68] p-1"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>
            <p className="text-xs font-bold text-[#5A5E68]">
              تاريخ النسخة: {fmtOrderDate(restoreTarget.snapshot.createdAt)} — المحتويات:
            </p>
            <CountsLine counts={restoreTarget.snapshot.counts} />
            {restoreTarget.snapshot.partial_error.length ? (
              <div className="text-xs font-black text-red-900 bg-red-50 border border-red-300 rounded-xl p-3 leading-relaxed">
                ⚠️ دي نسخة جزئية: {fmtNum(restoreTarget.snapshot.partial_error.length)} مصدر فشل
                يقرأ وقت النسخ ({restoreTarget.snapshot.partial_error.map((e) => e.table).join('، ')}).
                تأكيد الاستعادة معناه إنك موافق تستعيد نسخة ناقصة — الجداول الفاشلة مش هترجع منها حاجة.
              </div>
            ) : null}
            <div className="text-xs font-bold text-amber-900 bg-neutral-50 border border-neutral-200 rounded-xl p-3 leading-relaxed space-y-1.5">
              <p>
                الاستعادة هتستبدل البيانات المحلية على الجهاز ده بمحتويات النسخة، وهترفعها
                للسحابة (طلبات/عملاء/متاجر/إعدادات/أسعار/أكواد/قوالب).
              </p>
              <p>
                أكواد الخصم وتعديلات القوالب الحالية اللي مش في النسخة هتتمسح/ترجع للافتراضي.
                الطلبات والعملاء والمتاجر الزيادة على السحابة مش هتتمسح تلقائياً.
              </p>
              <p className="font-black">
                قبل الاستعادة هتتعمل نسخة تلقائية من الحالة الحالية — تقدر ترجع لها لو حصل أي حاجة.
              </p>
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                disabled={busy !== null}
                className={btnGhost}
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void handleRestore()}
                disabled={busy !== null}
                className={btnAccent}
              >
                {busy === 'restore' ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                ) : (
                  <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
                )}
                تأكيد الاستعادة
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Delete confirm */}
      {deleteTarget ? (
        <div
          dir="rtl"
          className="fixed inset-0 z-[95] flex justify-center overflow-y-auto overscroll-contain p-4 bg-[#141517]/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد حذف نسخة احتياطية"
        >
          <div className="max-w-sm w-full m-auto bg-white rounded-2xl p-6 border-[1.5px] border-[#141517] shadow-[4px_4px_0_#141517] space-y-4">
            <h3 className="font-black text-base text-[#141517]">حذف النسخة الاحتياطية؟</h3>
            <p className="text-xs font-bold text-[#5A5E68] leading-relaxed">
              {deleteTarget.label || 'بدون اسم'} — {fmtOrderDate(deleteTarget.createdAt)}.
              الحذف نهائي من {deleteTarget.source === 'cloud' ? 'السحابة' : 'الجهاز ده'}،
              وملف JSON اللي نزّلته قبل كده هيفضل معاك.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={busy !== null}
                className={btnGhost}
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black border-[1.5px] border-[#141517] shadow-[2px_2px_0_#141517] disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                حذف نهائي
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
