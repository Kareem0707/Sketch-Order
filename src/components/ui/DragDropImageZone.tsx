// DragDropImageZone — Module 3 (2026-12-19).
//
// One reusable image drop zone for Brand Preview + Studio uploaders:
// HTML5 drag enter/over/leave/drop with a dragCounterRef (nested
// children never flicker the highlight), click-to-browse, and
// clipboard paste (when the zone itself is focused, or when the
// parent marks it pasteActive — e.g. the last-touched slot inside
// the Brand Preview modal).
//
// Validation here is the fast MIME gate: JPEG/PNG/WebP/AVIF only.
// SVG/HTML (scriptable) are blocked with an Arabic error even when
// renamed. The deep check (magic bytes) + WebP compression with the
// per-slot caps (logo 120KB / hero+secondary 280KB / product 160KB)
// stay in the callers' existing pipelines — Brand Preview goes
// through previewMediaIdb.putPreviewMedia, Studio through
// high-res-uploader.processImageForSlot — so this component never
// duplicates or bypasses them. `allowSvg` exists ONLY for the
// Studio logo slot, whose existing pipeline deliberately accepts
// SVG logos and re-encodes them to WebP; Brand Preview never sets it.
import React, { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, Loader2, RefreshCw, Trash2, Upload } from 'lucide-react';

export const DRAG_DROP_ALLOWED_MIME = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

export const DRAG_DROP_TYPE_ERROR_AR =
  'الصيغة دي مش مدعومة — ارفع صورة JPG أو PNG أو WebP أو AVIF. ملفات SVG وHTML ممنوعة.';

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
};

/** Fast MIME/extension gate. Returns an Arabic error or null. */
export function dragDropFileError(file: File, allowSvg = false): string | null {
  const declared = (file.type || '').toLowerCase();
  const ext = file.name.includes('.')
    ? (file.name.split('.').pop() ?? '').toLowerCase()
    : '';
  if (declared === 'image/svg+xml' || ext === 'svg' || ext === 'html' || ext === 'htm') {
    return allowSvg && (declared === 'image/svg+xml' || ext === 'svg')
      ? null
      : DRAG_DROP_TYPE_ERROR_AR;
  }
  if (declared) {
    return (DRAG_DROP_ALLOWED_MIME as readonly string[]).includes(declared)
      ? null
      : DRAG_DROP_TYPE_ERROR_AR;
  }
  // Blank MIME (some clipboard / drag sources): fall back to extension.
  return EXT_TO_MIME[ext] && EXT_TO_MIME[ext] !== 'image/svg+xml'
    ? null
    : DRAG_DROP_TYPE_ERROR_AR;
}

export interface DragDropImageZoneProps {
  /** Accessible label, e.g. «شعار المتجر (اللوجو)». */
  label: string;
  previewUrl?: string;
  /** Tailwind aspect/sizing class for the drop area. */
  aspectClass?: string;
  className?: string;
  busy?: boolean;
  disabled?: boolean;
  multiple?: boolean;
  /** Cap for multi-file drops (extra files are reported, not taken). */
  maxFiles?: number;
  onFile?: (file: File) => void;
  onFiles?: (files: File[]) => void;
  onRemove?: () => void;
  removeLabel?: string;
  changeLabel?: string;
  emptyLabel?: string;
  hint?: string;
  /** Parent-owned error (upload failure). Zone type errors merge in. */
  error?: string | null;
  onError?: (message: string | null) => void;
  /**
   * When true, a document-level paste carrying an image file lands
   * in this zone even if focus is elsewhere in the modal. Parents
   * must mark at most ONE zone pasteActive at a time.
   */
  pasteActive?: boolean;
  /** Fired on focus/click so the parent can move pasteActive here. */
  onActivate?: () => void;
  /** Small square variant (product thumbnails). */
  compact?: boolean;
  /** Studio logo only — see header. Never set in Brand Preview. */
  allowSvg?: boolean;
}

export const DragDropImageZone: React.FC<DragDropImageZoneProps> = ({
  label,
  previewUrl,
  aspectClass = 'aspect-video',
  className = '',
  busy = false,
  disabled = false,
  multiple = false,
  maxFiles,
  onFile,
  onFiles,
  onRemove,
  removeLabel = 'حذف',
  changeLabel = 'تغيير',
  emptyLabel = 'اسحب الصورة هنا أو اضغط للاختيار',
  hint,
  error,
  onError,
  pasteActive = false,
  onActivate,
  compact = false,
  allowSvg = false,
}) => {
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const dragCounterRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const inputId = `ddz-${uid}`;
  const shownError = error ?? localError;
  const accept = allowSvg
    ? 'image/jpeg,image/png,image/webp,image/avif,image/svg+xml'
    : 'image/jpeg,image/png,image/webp,image/avif';

  const reportError = (message: string | null) => {
    setLocalError(message);
    onError?.(message);
  };

  const acceptFiles = (incoming: File[]) => {
    if (disabled || busy || incoming.length === 0) return;
    const valid: File[] = [];
    let firstError: string | null = null;
    for (const file of incoming) {
      const err = dragDropFileError(file, allowSvg);
      if (err) firstError = firstError ?? err;
      else valid.push(file);
    }
    if (valid.length === 0) {
      reportError(firstError ?? DRAG_DROP_TYPE_ERROR_AR);
      return;
    }
    if (multiple) {
      const cap = maxFiles && maxFiles > 0 ? maxFiles : valid.length;
      const taken = valid.slice(0, cap);
      if (valid.length > cap) {
        reportError(`أخدنا أول ${cap} صور بس — ده الحد الأقصى المتاح دلوقتي.`);
      } else if (firstError) {
        reportError('في ملفات اترفضت لأن صيغتها مش مدعومة (JPG أو PNG أو WebP أو AVIF بس).');
      } else {
        reportError(null);
      }
      if (onFiles) onFiles(taken);
      else if (taken[0]) onFile?.(taken[0]);
      return;
    }
    reportError(firstError);
    onFile?.(valid[0]);
  };

  // Document paste while this zone is the modal's active slot.
  useEffect(() => {
    if (!pasteActive || disabled) return;
    const onPaste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
        f.type.startsWith('image/'),
      );
      if (files.length === 0) return; // plain text paste: leave it alone
      event.preventDefault();
      acceptFiles(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
    // acceptFiles is recreated per render; pasteActive/disabled/busy
    // are the meaningful gates and busy is re-checked inside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasteActive, disabled, busy, multiple, maxFiles, allowSvg]);

  // A drag that ends outside the window must not leave us highlighted.
  useEffect(() => {
    if (!dragging) return;
    const reset = () => {
      dragCounterRef.current = 0;
      setDragging(false);
    };
    window.addEventListener('drop', reset);
    window.addEventListener('dragend', reset);
    return () => {
      window.removeEventListener('drop', reset);
      window.removeEventListener('dragend', reset);
    };
  }, [dragging]);

  const openPicker = () => {
    if (disabled || busy) return;
    onActivate?.();
    inputRef.current?.click();
  };

  return (
    <div
      dir="rtl"
      className={className}
      style={{ fontFamily: "'Cairo', sans-serif" }}
    >
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} — اسحب صورة هنا أو اضغط للاختيار، أو الصق صورة من الحافظة`}
        aria-disabled={disabled || busy}
        onFocus={() => onActivate?.()}
        onClick={openPicker}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openPicker();
          }
        }}
        onPaste={(event) => {
          const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
            f.type.startsWith('image/'),
          );
          if (files.length === 0) return;
          event.preventDefault();
          acceptFiles(files);
        }}
        onDragEnter={(event) => {
          event.preventDefault();
          if (disabled) return;
          dragCounterRef.current += 1;
          setDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) event.dataTransfer.dropEffect = 'copy';
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
          if (dragCounterRef.current === 0) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          dragCounterRef.current = 0;
          setDragging(false);
          onActivate?.();
          acceptFiles(Array.from(event.dataTransfer?.files ?? []));
        }}
        className={`relative w-full overflow-hidden rounded-2xl border-2 border-dashed outline-none transition focus-visible:ring-2 focus-visible:ring-[#F97316]/60 ${aspectClass} ${
          dragging
            ? 'border-[#F97316] bg-[#F97316]/10'
            : 'border-black/20 bg-black/[0.03] hover:border-[#F97316]/70 dark:border-white/20 dark:bg-white/5'
        } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
      >
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={label}
            className="absolute inset-0 h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <div
            className={`absolute inset-0 flex flex-col items-center justify-center text-center text-[#5A5E68] dark:text-white/55 ${
              compact ? 'gap-1 p-1' : 'gap-2 p-4'
            }`}
          >
            <ImagePlus size={compact ? 22 : 30} aria-hidden />
            <span className={`${compact ? 'text-[11px] leading-4' : 'text-sm'} font-bold`}>
              {emptyLabel}
            </span>
            {!compact && (
              <span className="text-xs font-semibold text-[#5A5E68]/80 dark:text-white/45">
                أو الصق صورة من الحافظة (Ctrl+V) — JPG أو PNG أو WebP أو AVIF
              </span>
            )}
          </div>
        )}

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#F97316]/15 px-3 text-center">
            <Upload size={compact ? 22 : 30} className="text-[#EA580C]" aria-hidden />
            <span className={`${compact ? 'text-xs' : 'text-base'} font-black text-[#C2410C] dark:text-[#FDBA74]`}>
              افلت الصورة هنا للرفع الفوري
            </span>
          </div>
        )}

        {busy && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/45 text-sm font-bold text-white">
            <Loader2 size={26} className="animate-spin" aria-hidden />
            جارٍ الرفع والضغط…
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        aria-label={label}
        disabled={disabled || busy}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          acceptFiles(files);
        }}
      />

      {(previewUrl || multiple) && (
        <div className={`mt-2 flex flex-wrap gap-2 ${compact ? 'flex-col' : ''}`}>
          <button
            type="button"
            disabled={disabled || busy}
            onClick={openPicker}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[#141517] px-4 text-sm font-bold text-white transition enabled:hover:bg-black disabled:opacity-40 dark:bg-white dark:text-[#141517]"
          >
            <RefreshCw size={15} aria-hidden />
            {previewUrl ? changeLabel : 'اختيار صور'}
          </button>
          {previewUrl && onRemove && (
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => {
                reportError(null);
                onRemove();
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-black/15 px-4 text-sm font-bold text-[#141517] transition enabled:hover:border-red-500 enabled:hover:text-red-600 disabled:opacity-40 dark:border-white/20 dark:text-white"
            >
              <Trash2 size={15} aria-hidden />
              {removeLabel}
            </button>
          )}
        </div>
      )}

      {hint && (
        <p className="mt-1 text-xs leading-5 text-[#5A5E68] dark:text-white/55">{hint}</p>
      )}
      {shownError && (
        <p role="alert" className="mt-1.5 text-sm font-semibold text-red-600 dark:text-red-400">
          {shownError}
        </p>
      )}
    </div>
  );
};

export default DragDropImageZone;
