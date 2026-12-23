// Admin OS — cloud sync progress drawer (Worker 2, M1).
// Opening the drawer starts runCloudSync() from the Worker 1 engine and
// renders the 7 domains as a live checklist: running spinner -> tick /
// skip / error, with row counts, per-domain latency and the Arabic,
// actionable error. When a domain failed because an admin_* table is
// missing, a «نسخ تعليمات SQL» button copies placeholder instructions (SQL not bundled).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useOverlayHistory } from '../../hooks/useOverlayHistory';
import { Check, CloudUpload, Copy, Loader2, MinusCircle, X, XCircle } from 'lucide-react';
import {
  discardDeadLetter,
  flushOfflineQueue,
  getDeadLetterMutations,
  getQueuedMutations,
  retryDeadLetter,
  runCloudSync,
  subscribeSyncComplete,
} from '../../lib/admin/cloudSyncEngine';
import { ADMIN_SCHEMA_SQL, ADMIN_SCHEMA_INSTRUCTIONS_AR } from '../../lib/admin/schemaHealth';
import {
  SYNC_DOMAINS,
  SYNC_DOMAIN_LABELS_AR,
  type CloudSyncResult,
  type SyncDomain,
  type SyncProgressEvent,
} from '../../lib/admin/adminTypes';
import { btnAccent, btnGhost, fmtNum } from './adminUi';

type DomainUiStatus = 'waiting' | 'running' | 'ok' | 'skipped' | 'error';

interface DomainUi {
  status: DomainUiStatus;
  count: number;
  latencyMs?: number;
  errorAr?: string;
}

const initialDomains = (): Record<SyncDomain, DomainUi> =>
  Object.fromEntries(
    SYNC_DOMAINS.map((d) => [d, { status: 'waiting', count: 0 }]),
  ) as Record<SyncDomain, DomainUi>;

/** Heuristic: did this domain fail because the schema is not applied? */
function looksLikeMissingTable(errorAr?: string): boolean {
  if (!errorAr) return false;
  return (
    errorAr.includes('مش موجود') ||
    errorAr.includes('SQL') ||
    /does not exist|schema cache|could not find the table/i.test(errorAr)
  );
}

interface SyncDrawerProps {
  open: boolean;
  onClose: () => void;
  /** Fired once per finished run so the shell can refresh stamps/data. */
  onSyncComplete?: (result: CloudSyncResult) => void;
}

export const SyncDrawer: React.FC<SyncDrawerProps> = ({ open, onClose, onSyncComplete }) => {
  useOverlayHistory(open, onClose);
  const [domains, setDomains] = useState<Record<SyncDomain, DomainUi>>(initialDomains);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CloudSyncResult | null>(null);
  const [copiedSql, setCopiedSql] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [queueTick, setQueueTick] = useState(0);
  const queued = getQueuedMutations();
  const deadLetters = getDeadLetterMutations();
  void queueTick;
  const startedForOpenRef = useRef(false);

  const startSync = useCallback(async () => {
    setDomains(initialDomains());
    setResult(null);
    setCopiedSql('idle');
    setRunning(true);
    const onProgress = (event: SyncProgressEvent) => {
      setDomains((prev) => ({
        ...prev,
        [event.domain]: {
          status: event.status,
          count: event.count,
          latencyMs: event.latencyMs,
          errorAr: event.errorAr,
        },
      }));
    };
    try {
      const res = await runCloudSync(onProgress);
      setQueueTick((t) => t + 1);
      setResult(res);
      onSyncComplete?.(res);
    } finally {
      setRunning(false);
    }
  }, [onSyncComplete]);

  // Opening the drawer is the sync trigger (top-bar button). Guard so a
  // re-render while open never double-runs; closing re-arms it.
  useEffect(() => {
    if (open && !startedForOpenRef.current) {
      startedForOpenRef.current = true;
      void startSync();
    }
    if (!open) startedForOpenRef.current = false;
  }, [open, startSync]);

  // MT-4: another tab finished a sync — refresh queue counts.
  useEffect(
    () => subscribeSyncComplete(() => setQueueTick((t) => t + 1)),
    [],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !running) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, running, onClose]);

  if (!open) return null;

  const anyMissingTable = SYNC_DOMAINS.some(
    (d) => domains[d].status !== 'ok' && looksLikeMissingTable(domains[d].errorAr),
  );
  const doneCount = SYNC_DOMAINS.filter((d) =>
    ['ok', 'skipped', 'error'].includes(domains[d].status),
  ).length;

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(ADMIN_SCHEMA_SQL);
      setCopiedSql('copied');
      window.setTimeout(() => setCopiedSql('idle'), 3000);
    } catch {
      setCopiedSql('failed');
      window.setTimeout(() => setCopiedSql('idle'), 3000);
    }
  };

  return (
    <div className="fixed inset-0 z-[70]" dir="rtl" role="dialog" aria-modal="true" aria-label="المزامنة السحابية الشاملة">
      <button
        type="button"
        aria-label="إغلاق"
        onClick={() => !running && onClose()}
        className="absolute inset-0 bg-[#141517]/45 backdrop-blur-[2px] cursor-default"
      />
      <aside className="absolute inset-y-0 left-0 w-full max-w-md bg-[#FAF9F6] border-r-[1.5px] border-[#141517] shadow-[4px_0_0_rgba(20,21,23,0.15)] flex flex-col animate-fadeIn">
        <header className="h-[60px] shrink-0 px-4 flex items-center justify-between border-b border-[#E6E3DC] bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-[#C2410C] shrink-0">
              <CloudUpload className="w-4.5 h-4.5" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <h2 className="font-black text-sm text-[#141517] leading-tight">مزامنة سحابية شاملة</h2>
              <p className="text-[11px] font-bold text-[#5A5E68]">
                {running
                  ? `جارٍ المزامنة… ${fmtNum(doneCount)} من ${fmtNum(SYNC_DOMAINS.length)}`
                  : result
                    ? result.ok
                      ? `اكتملت بنجاح في ${fmtNum(result.latencyMs)} مللي ثانية`
                      : result.partial
                        ? `اكتملت جزئياً في ${fmtNum(result.latencyMs)} مللي ثانية — راجع الأخطاء تحت`
                        : 'المزامنة لم تكتمل — راجع الأخطاء تحت'
                    : 'جاهزة للبدء'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={running}
            aria-label="إغلاق درج المزامنة"
            className="w-9 h-9 rounded-xl bg-white border border-[#E6E3DC] flex items-center justify-center text-[#141517] disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {SYNC_DOMAINS.map((domain) => {
            const d = domains[domain];
            return (
              <div
                key={domain}
                className="bg-white border border-[#E6E3DC] rounded-2xl px-3.5 py-3 flex items-start gap-3"
              >
                <span className="mt-0.5 shrink-0">
                  {d.status === 'ok' ? (
                    <span className="w-6 h-6 rounded-full bg-neutral-50 border border-neutral-200 flex items-center justify-center text-emerald-700">
                      <Check className="w-3.5 h-3.5" strokeWidth={2.25} />
                    </span>
                  ) : d.status === 'running' ? (
                    <Loader2 className="w-6 h-6 text-[#F97316] animate-spin" strokeWidth={1.75} />
                  ) : d.status === 'error' ? (
                    <XCircle className="w-6 h-6 text-rose-600" strokeWidth={1.75} />
                  ) : d.status === 'skipped' ? (
                    <MinusCircle className="w-6 h-6 text-amber-600" strokeWidth={1.75} />
                  ) : (
                    <span className="block w-6 h-6 rounded-full border border-[#E6E3DC] bg-[#FAF9F6]" />
                  )}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-sm text-[#141517]">{SYNC_DOMAIN_LABELS_AR[domain]}</span>
                    <span className="text-[11px] font-bold text-[#5A5E68] whitespace-nowrap" dir="ltr">
                      {d.status === 'ok' || d.status === 'skipped' || d.status === 'error'
                        ? `${d.count} rows${d.latencyMs !== undefined ? ` · ${d.latencyMs}ms` : ''}`
                        : d.status === 'running'
                          ? '…'
                          : ''}
                    </span>
                  </div>
                  {d.errorAr ? (
                    <p className="text-xs font-bold text-rose-700 leading-relaxed mt-1">{d.errorAr}</p>
                  ) : d.status === 'ok' ? (
                    <p className="text-xs font-bold text-[#5A5E68] mt-0.5">
                      تمت مزامنة {fmtNum(d.count)} عنصر
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}

          {/* CODE-26: offline queue + dead-letter, visible + actionable */}
          <div className="bg-white border border-[#E6E3DC] rounded-2xl px-3.5 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-black text-sm text-[#141517]">طابور التعديلات الأوفلاين</span>
              <span className="text-[11px] font-bold text-[#5A5E68]">
                منتظرة: {fmtNum(queued.length)} · فاشلة نهائياً: {fmtNum(deadLetters.length)}
              </span>
            </div>
            {queued.length === 0 && deadLetters.length === 0 ? (
              <p className="text-xs font-bold text-[#5A5E68]">مفيش تعديلات معلّقة — كل حاجة وصلت السحابة.</p>
            ) : null}
            {queued.map((m) => (
              <p key={m.id} className="text-xs font-bold text-amber-800 leading-relaxed">
                ⏳ {m.summaryAr ?? `${m.op} على ${m.table}`} — محاولات: {fmtNum(m.attempts)}
                {m.lastError ? ` · آخر خطأ: ${m.lastError}` : ''}
              </p>
            ))}
            {deadLetters.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-xl px-2.5 py-2">
                <p className="text-xs font-bold text-red-800 leading-relaxed min-w-0">
                  ⚠️ {m.summaryAr ?? `${m.op} على ${m.table}`} — فشل {fmtNum(m.attempts)} مرات
                  {m.lastError ? `: ${m.lastError}` : ''}
                </p>
                <span className="flex gap-1 shrink-0">
                  <button type="button" className={btnGhost} onClick={() => { void retryDeadLetter(m.id).then(() => setQueueTick((t) => t + 1)); }}>إعادة</button>
                  <button type="button" className={btnGhost} onClick={() => { void discardDeadLetter(m.id).then(() => setQueueTick((t) => t + 1)); }}>تجاهل</button>
                </span>
              </div>
            ))}
            {queued.length ? (
              <button
                type="button"
                className={btnGhost}
                onClick={() => void flushOfflineQueue().then(() => setQueueTick((t) => t + 1))}
              >
                محاولة إرسال دلوقتي
              </button>
            ) : null}
          </div>

          {anyMissingTable && !running ? (
            <div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-4 space-y-2.5">
              <p className="font-black text-sm text-amber-900">جداول Admin OS لسه مش مهيأة في قاعدة البيانات</p>
              <p className="text-xs font-bold text-amber-800 leading-relaxed">{ADMIN_SCHEMA_INSTRUCTIONS_AR}</p>
              <button type="button" onClick={() => void copySql()} className={btnAccent}>
                {copiedSql === 'copied' ? <Check className="w-3.5 h-3.5" strokeWidth={2} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />}
                {copiedSql === 'copied' ? 'اتنسخت التعليمات' : copiedSql === 'failed' ? 'النسخ فشل — حاول تاني' : 'نسخ تعليمات SQL'}
              </button>
            </div>
          ) : null}
        </div>

        <footer className="shrink-0 p-4 border-t border-[#E6E3DC] bg-white flex items-center gap-2">
          <button
            type="button"
            onClick={() => void startSync()}
            disabled={running}
            className={`${btnAccent} flex-1 py-2.5`}
          >
            <CloudUpload className="w-4 h-4" strokeWidth={1.75} />
            {running ? 'جارٍ المزامنة…' : 'إعادة المزامنة'}
          </button>
          <button type="button" onClick={onClose} disabled={running} className={`${btnGhost} py-2.5`}>
            إغلاق
          </button>
        </footer>
      </aside>
    </div>
  );
};
