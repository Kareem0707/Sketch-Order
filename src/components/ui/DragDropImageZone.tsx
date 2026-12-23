// DragDropImageZone — Module 3 (2026-12-19), hardened Area A.
//
// One reusable image drop zone for Brand Preview + Studio uploaders:
// HTML5 drag enter/over/leave/drop with a dragCounterRef (nested
// children never flicker the highlight), click-to-browse, and
// clipboard paste (when the zone itself is focused, or when the
// parent marks it pasteActive — e.g. the last-touched slot inside
// the Brand Preview modal). Paste is File-blobs ONLY: clipboard
// text/URLs are ignored and never fetched (no server/client fetch
// of a pasted URL — SSRF surface stays zero), and a paste aimed at
// a text field is never hijacked.
//
// Validation is ONE unified async validator for single + multi:
// size cap, declared MIME/extension conjunction, and the shared
// magic-byte sniff (utils/imageSniff, incl. polyglot scan) so an
// SVG/HTML payload renamed .jpg is rejected with an Arabic error.
// Blank MIME (some clipboard/drag sources) is accepted only when
// extension + sniffed bytes agree (or sniff alone when no ext).
// `allowSvg` is a conjunction, not a waiver: Studio logo slot only,
// and only when declared type (or blank) AND .svg extension AND
// sniffed SVG bytes all agree — an .html file or a PNG-declared
// SVG never rides it. Brand Preview never sets it. Callers'
// pipelines (previewMediaIdb / high-res-uploader) still re-encode
// and enforce per-slot output caps downstream.
import React, { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, Loader2, RefreshCw, Trash2, Upload } from 'lucide-react';
import { sniffImageMime } from '../../utils/imageSniff';
import { useLanguage } from '../../i18n';

// L1 EN parity: platform surfaces only (Brand Preview + Studio), so
// chrome follows the platform language. Validator errors stay
// Arabic-keyed and are translated at display (dzError below).
const DZ_EN: Record<string, string> = {
  'حذف': 'Delete',
  'تغيير': 'Change',
  'اسحب الصورة هنا أو اضغط للاختيار': 'Drop an image here or tap to choose',
  'في ملفات اترفضت لأن صيغتها مش مدعومة (JPG أو PNG أو WebP أو AVIF بس).':
    'Some files were rejected because their format is not supported (JPG, PNG, WebP or AVIF only).',
  'مفيش مكان لصور زيادة دلوقتي — امسح صورة الأول.':
    'No room for more images right now — delete one first.',
  'أو الصق صورة من الحافظة (Ctrl+V) — JPG أو PNG أو WebP أو AVIF':
    'Or paste an image from the clipboard (Ctrl+V) — JPG, PNG, WebP or AVIF',
  'افلت الصورة هنا للرفع الفوري': 'Drop the image here to upload instantly',
  'جارٍ الرفع والضغط…': 'Uploading and compressing…',
  'اختيار صور': 'Choose images',
  'الصيغة دي مش مدعومة — ارفع صورة JPG أو PNG أو WebP أو AVIF. ملفات SVG وHTML ممنوعة.':
    'That format is not supported — upload a JPG, PNG, WebP or AVIF image. SVG and HTML files are not allowed.',
};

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

export const DRAG_DROP_DEFAULT_MAX_BYTES = 10 * 1024 * 1024;

export interface DragDropValidateOptions {
  allowSvg?: boolean;
  /** Input size cap in bytes (single + multi share it). */
  maxBytes?: number;
}

const fileExt = (name: string): string =>
  name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : '';

/**
 * The unified validator (single + multi, drop/paste/browse all run
 * it). Returns an Arabic error or null. Async because it sniffs
 * magic bytes — declared MIME/extension alone can lie.
 */
export async function validateDragDropFile(
  file: File,
  options: DragDropValidateOptions = {},
): Promise<string | null> {
  const { allowSvg = false, maxBytes = DRAG_DROP_DEFAULT_MAX_BYTES } = options;
  if (file.size === 0) return DRAG_DROP_TYPE_ERROR_AR;
  if (file.size > maxBytes) {
    return `الصورة أكبر من الحد المسموح (${Math.round(maxBytes / (1024 * 1024))}MB) — اختار صورة أصغر.`;
  }
  const declared = (file.type || '').toLowerCase();
  const ext = fileExt(file.name);
  if (ext === 'html' || ext === 'htm' || declared === 'text/html') {
    return DRAG_DROP_TYPE_ERROR_AR;
  }
  const sniffed = await sniffImageMime(file);
  // SVG: conjunction of allowSvg + (.svg ext) + (declared svg or
  // blank) + sniffed SVG bytes. Any leg missing => rejected.
  if (sniffed === 'image/svg+xml' || declared === 'image/svg+xml' || ext === 'svg') {
    return allowSvg &&
      ext === 'svg' &&
      (declared === 'image/svg+xml' || declared === '') &&
      sniffed === 'image/svg+xml'
      ? null
      : DRAG_DROP_TYPE_ERROR_AR;
  }
  // HTML / polyglot / unknown bytes: rejected even when renamed or
  // declared as a raster type.
  if (!(DRAG_DROP_ALLOWED_MIME as readonly string[]).includes(sniffed)) {
    return DRAG_DROP_TYPE_ERROR_AR;
  }
  if (declared) {
    return (DRAG_DROP_ALLOWED_MIME as readonly string[]).includes(declared)
      ? null
      : DRAG_DROP_TYPE_ERROR_AR;
  }
  // Blank MIME: extension (when present) must agree with the bytes;
  // no extension at all (clipboard blob) stands on the sniff alone.
  if (ext) {
    return EXT_TO_MIME[ext] === sniffed ? null : DRAG_DROP_TYPE_ERROR_AR;
  }
  return null;
}

/** @deprecated Sync MIME-only gate kept for import compatibility;
 *  use validateDragDropFile (magic bytes + size cap). */
export function dragDropFileError(file: File, allowSvg = false): string | null {
  const declared = (file.type || '').toLowerCase();
  const ext = fileExt(file.name);
  if (declared === 'image/svg+xml' || ext === 'svg' || ext === 'html' || ext === 'htm') {
    return allowSvg && ext === 'svg' && (declared === 'image/svg+xml' || declared === '')
      ? null
      : DRAG_DROP_TYPE_ERROR_AR;
  }
  if (declared) {
    return (DRAG_DROP_ALLOWED_MIME as readonly string[]).includes(declared)
      ? null
      : DRAG_DROP_TYPE_ERROR_AR;
  }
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
  previewFit?: 'cover' | 'contain';
  /** Input size cap in bytes, shared by single + multi. Default 10MB. */
  maxBytes?: number;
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
  removeLabel,
  changeLabel,
  emptyLabel,
  hint,
  error,
  onError,
  pasteActive = false,
  onActivate,
  compact = false,
  allowSvg = false,
  previewFit = 'cover',
  maxBytes = DRAG_DROP_DEFAULT_MAX_BYTES,
}) => {
  const { lang } = useLanguage();
  const dz = (ar: string) => (lang === 'en' ? DZ_EN[ar] ?? ar : ar);
  const dzError = (msg: string | null): string | null => {
    if (!msg || lang !== 'en') return msg;
    const size = /الصورة أكبر من الحد المسموح \((\d+)MB\)/.exec(msg);
    if (size) return `That image is over the allowed limit (${size[1]}MB) — choose a smaller image.`;
    const cap = /أخدنا أول (\d+) صور بس.*و(\d+) زيادة/.exec(msg);
    if (cap) return `We took only the first ${cap[1]} images — that is the current maximum, and ${cap[2]} extra were not taken.`;
    const one = /أخدنا أول صورة بس — (\d+) صورة زيادة/.exec(msg);
    if (one) return `We took only the first image — ${one[1]} extra images were not taken.`;
    return DZ_EN[msg] ?? msg;
  };
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const dragCounterRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const inputId = `ddz-${uid}`;
  const shownError = dzError(error ?? localError);
  const accept = allowSvg
    ? 'image/jpeg,image/png,image/webp,image/avif,image/svg+xml'
    : 'image/jpeg,image/png,image/webp,image/avif';

  // Latest-callback refs: validation is async (magic-byte sniff),
  // so by the time it resolves the parent may have re-rendered with
  // fresh onFile/onFiles/onError closures. Always call through the
  // refs — never a stale captured prop (the document-paste effect
  // likewise reads the ref, so it needs no callback deps).
  const onFileRef = useRef(onFile);
  onFileRef.current = onFile;
  const onFilesRef = useRef(onFiles);
  onFilesRef.current = onFiles;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const reportError = (message: string | null) => {
    setLocalError(message);
    onErrorRef.current?.(message);
  };

  const acceptFiles = async (incoming: File[]): Promise<void> => {
    if (disabled || busy || incoming.length === 0) return;
    const valid: File[] = [];
    let rejected = 0;
    let firstError: string | null = null;
    for (const file of incoming) {
      const err = await validateDragDropFile(file, { allowSvg, maxBytes });
      if (err) {
        rejected += 1;
        firstError = firstError ?? err;
      } else {
        valid.push(file);
      }
    }
    if (valid.length === 0) {
      reportError(firstError ?? DRAG_DROP_TYPE_ERROR_AR);
      return;
    }
    const cap = multiple
      ? maxFiles === undefined
        ? valid.length
        : Math.max(0, maxFiles)
      : 1;
    const taken = valid.slice(0, cap);
    const extras = valid.length - taken.length;
    // Report BOTH kinds of leftovers (invalid + over-cap extras),
    // in single mode too — silently dropping files reads as a bug.
    const notes: string[] = [];
    if (rejected > 0) {
      notes.push(
        firstError ??
          'في ملفات اترفضت لأن صيغتها مش مدعومة (JPG أو PNG أو WebP أو AVIF بس).',
      );
    }
    if (extras > 0) {
      notes.push(
        multiple
          ? `أخدنا أول ${cap} صور بس — ده الحد الأقصى المتاح دلوقتي، و${extras} زيادة ما اتاخدوش.`
          : `أخدنا أول صورة بس — ${extras} صورة زيادة ما اتاخدوش.`,
      );
    }
    if (taken.length === 0) {
      // maxFiles = 0 (no room): report, never call onFiles([]).
      reportError(dz('مفيش مكان لصور زيادة دلوقتي — امسح صورة الأول.'));
      return;
    }
    reportError(notes.length ? notes.map((n) => dzError(n) ?? n).join(' ') : null);
    if (multiple && onFilesRef.current) onFilesRef.current(taken);
    else if (taken[0]) onFileRef.current?.(taken[0]);
  };
  const acceptFilesRef = useRef(acceptFiles);
  acceptFilesRef.current = acceptFiles;

  // Document paste while this zone is the modal's active slot.
  useEffect(() => {
    if (!pasteActive || disabled) return;
    const onPaste = (event: ClipboardEvent) => {
      // Never hijack a paste aimed at a text field / editor.
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, [contenteditable="true"], [contenteditable=""]',
        )
      ) {
        return;
      }
      // File blobs ONLY. Clipboard text/URLs are ignored outright —
      // a pasted image URL is never read, let alone fetched (no
      // client or server fetch of user-supplied URLs: SSRF-safe).
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length === 0) return;
      event.preventDefault();
      void acceptFilesRef.current(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [pasteActive, disabled]);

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
      dir={lang === 'en' ? 'ltr' : 'rtl'}
      className={className}
      style={{ fontFamily: "'Cairo', sans-serif" }}
    >
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} — ${lang === 'en' ? 'drop an image here or tap to choose, or paste an image from the clipboard' : 'اسحب صورة هنا أو اضغط للاختيار، أو الصق صورة من الحافظة'}`}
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
          // File blobs only — pasted text/URLs ignored, never fetched.
          const files = Array.from(event.clipboardData?.files ?? []);
          if (files.length === 0) return;
          event.preventDefault();
          void acceptFiles(files);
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
          void acceptFiles(Array.from(event.dataTransfer?.files ?? []));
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
            className={previewFit === 'contain' ? 'absolute inset-0 h-full w-full object-contain p-4' : 'absolute inset-0 h-full w-full object-cover'} data-preview-fit={previewFit}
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
              {emptyLabel ?? dz('اسحب الصورة هنا أو اضغط للاختيار')}
            </span>
            {!compact && (
              <span className="text-xs font-semibold text-[#5A5E68]/80 dark:text-white/45">
                {dz('أو الصق صورة من الحافظة (Ctrl+V) — JPG أو PNG أو WebP أو AVIF')}
              </span>
            )}
          </div>
        )}

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#F97316]/15 px-3 text-center">
            <Upload size={compact ? 22 : 30} className="text-[#EA580C]" aria-hidden />
            <span className={`${compact ? 'text-xs' : 'text-base'} font-black text-[#C2410C] dark:text-[#FDBA74]`}>
              {dz('افلت الصورة هنا للرفع الفوري')}
            </span>
          </div>
        )}

        {busy && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/45 text-sm font-bold text-white">
            <Loader2 size={26} className="animate-spin" aria-hidden />
            {dz('جارٍ الرفع والضغط…')}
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
          void acceptFiles(files);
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
            {previewUrl ? (changeLabel ?? dz('تغيير')) : dz('اختيار صور')}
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
              {removeLabel ?? dz('حذف')}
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
