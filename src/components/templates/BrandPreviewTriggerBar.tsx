// BrandPreviewTriggerBar — entry point for «جرّب بيانات متجرك على
// كل القوالب» above the template catalogue.
//
// Empty state: one pill button. Active state: a chip with the
// visitor's logo + store name, how many templates/fields it covers,
// edit / pause-resume / clear-all actions.
//
// The modal is lazy-loaded on first click only (React.lazy dynamic
// import) so the catalogue bundle pays nothing for visitors who
// never open it.
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Check, Pause, Pencil, Play, SlidersHorizontal, Store, Trash } from 'lucide-react';
import {
  brandPreviewClearCounts,
  useGlobalBrandPreview,
} from '../../context/GlobalBrandPreviewContext';

const GlobalBrandPreviewModal = lazy(() => import('./GlobalBrandPreviewModal'));

export interface BrandPreviewTriggerBarProps {
  /** Live catalogue size (dynamic — never hardcode). */
  templateCount: number;
  className?: string;
}

export const BrandPreviewTriggerBar: React.FC<BrandPreviewTriggerBarProps> = ({
  templateCount,
  className = '',
}) => {
  const { data, paused, generation, urls, filledCount, active, setPaused, clearAll } =
    useGlobalBrandPreview();
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const hasData = active || filledCount > 0;
  const storeName =
    typeof data?.storeName === 'string' && data.storeName.trim() ? data.storeName.trim() : 'متجرك';

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  // A wipe/account switch under an open confirm must not let the
  // stale «أيوه، مسح الكل» delete the new profile.
  useEffect(() => {
    setConfirmClear(false);
  }, [generation]);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  };

  const clearCounts = brandPreviewClearCounts({ data });
  const handleClear = () => {
    // Confirm when there's real work to lose: >2 fields, or any
    // products/images (filledCount counts products as one field).
    if (
      (filledCount > 2 || clearCounts.products > 0 || clearCounts.images > 0) &&
      !confirmClear
    ) {
      setConfirmClear(true);
      return;
    }
    clearAll();
    setConfirmClear(false);
    showToast('تم مسح بيانات متجرك، ورجعت القوالب لشكلها الأصلي.');
  };

  return (
    <div dir="rtl" className={className}>
      {!hasData ? (
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex h-11 min-h-11 items-center gap-2 rounded-full bg-[#141517] px-5 text-sm font-bold text-white shadow-md transition hover:bg-black active:scale-[0.98] dark:bg-white dark:text-[#141517] dark:hover:bg-white/90"
        >
          <SlidersHorizontal size={18} className="text-[#F97316]" aria-hidden />
          جرّب بيانات متجرك على كل القوالب
        </button>
      ) : (
        <div
          className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-3xl border px-3 py-2 sm:rounded-full ${
            paused
              ? 'border-black/10 bg-black/[0.03] dark:border-white/12 dark:bg-white/5'
              : 'border-[#F97316]/40 bg-[#F97316]/[0.07] dark:bg-[#F97316]/10'
          }`}
        >
          {/* Identity chip */}
          <span className="inline-flex min-w-0 items-center gap-2.5">
            {urls?.logo ? (
              <img
                src={urls.logo}
                alt=""
                className="h-9 w-9 shrink-0 rounded-full border border-black/10 object-cover dark:border-white/15"
              />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#141517] text-white dark:bg-white dark:text-[#141517]">
                <Store size={17} aria-hidden />
              </span>
            )}
            <span className="min-w-0">
              <span className="block max-w-44 truncate text-sm font-black leading-5 text-[#141517] dark:text-white">
                {storeName}
              </span>
              <span className="block text-xs font-semibold leading-4 text-[#5A5E68] dark:text-white/60">
                {paused
                  ? 'متوقف مؤقتًا — القوالب بشكلها الأصلي'
                  : `مُطبّق على ${templateCount} قالب (${filledCount} حقول)`}
              </span>
            </span>
          </span>

          <span className="ms-auto inline-flex flex-wrap items-center gap-1.5">
            {confirmClear ? (
              <>
                <span className="text-sm font-bold text-[#141517] dark:text-white">
                  هيتمسح {clearCounts.products} منتج و{clearCounts.images} صورة وكل البيانات؟
                </span>
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex min-h-11 items-center rounded-full bg-red-600 px-3.5 text-sm font-bold text-white transition hover:bg-red-700"
                >
                  أيوه، مسح الكل
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="inline-flex min-h-11 items-center rounded-full border border-black/15 px-3.5 text-sm font-bold text-[#141517] transition hover:border-black/30 dark:border-white/20 dark:text-white"
                >
                  إلغاء
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#F97316] px-4 text-sm font-bold text-white transition hover:bg-[#EA580C] active:scale-[0.98]"
                >
                  <Pencil size={15} aria-hidden />
                  تعديل البيانات
                </button>
                <button
                  type="button"
                  onClick={() => setPaused(!paused)}
                  aria-pressed={paused}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-black/15 px-4 text-sm font-bold text-[#141517] transition hover:border-[#F97316] hover:text-[#F97316] dark:border-white/20 dark:text-white"
                >
                  {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
                  {paused ? 'تشغيل' : 'إيقاف مؤقت'}
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="مسح الكل"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-[#5A5E68] transition hover:text-red-600 dark:text-white/60"
                >
                  <Trash size={15} aria-hidden />
                  مسح الكل
                </button>
              </>
            )}
          </span>
        </div>
      )}

      {modalOpen && (
        <Suspense fallback={null}>
          <GlobalBrandPreviewModal
            templateCount={templateCount}
            onClose={() => setModalOpen(false)}
            onApplied={() =>
              showToast(`تم تطبيق بيانات متجرك على الـ${templateCount} قالب.`)
            }
          />
        </Suspense>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 bottom-6 z-[80] flex justify-center px-4"
        >
          <p className="inline-flex max-w-full items-center gap-2 rounded-full bg-[#141517] px-5 py-3 text-sm font-bold text-white shadow-2xl dark:bg-white dark:text-[#141517]">
            <Check size={17} className="shrink-0 text-[#F97316]" aria-hidden />
            {toast}
          </p>
        </div>
      )}
    </div>
  );
};

export default BrandPreviewTriggerBar;
