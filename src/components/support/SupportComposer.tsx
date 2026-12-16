// Sketch Order — M7 support chat composer, shared by the customer
// widget and the admin inbox reply box. Attachment previews with
// remove buttons, per-file upload progress, Enter to send
// (Shift+Enter for a new line). Upload itself is owned by the
// parent (it knows the visitor/conversation namespace); this
// component only collects text + files and reports progress state
// the parent feeds back.
import React, { useEffect, useRef, useState } from 'react';
import { FileText, Loader2, Paperclip, SendHorizonal, X } from 'lucide-react';
import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS,
  formatFileSize,
  validateClientFile,
} from '../../lib/supportChat';

export interface ComposerFile {
  file: File;
  previewUrl: string | null;
  /** 0-100 while uploading, null before/after. */
  progress: number | null;
}

export const SupportComposer: React.FC<{
  placeholder: string;
  busy: boolean;
  disabled?: boolean;
  files: ComposerFile[];
  onFilesChange: (files: ComposerFile[]) => void;
  /** Resolve false on failure — the draft text is kept for retry. */
  onSend: (text: string) => boolean | Promise<boolean>;
  onError: (message: string) => void;
  autoFocus?: boolean;
}> = ({ placeholder, busy, disabled, files, onFilesChange, onSend, onError, autoFocus }) => {
  const [text, setText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus]);

  // Auto-grow with content (rows=1 + max-h-24 was a 1-line scrollbox).
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
  }, [text]);

  // Revoke object URLs for removed previews.
  const filesRef = useRef<ComposerFile[]>([]);
  useEffect(() => {
    const prev = filesRef.current;
    for (const f of prev) {
      if (f.previewUrl && !files.some((n) => n.previewUrl === f.previewUrl)) {
        URL.revokeObjectURL(f.previewUrl);
      }
    }
    filesRef.current = files;
  }, [files]);

  const addFiles = (picked: FileList | null) => {
    if (!picked?.length) return;
    const next = [...files];
    for (const file of Array.from(picked)) {
      if (next.length >= MAX_ATTACHMENTS) {
        onError(`أقصى عدد مرفقات في الرسالة الواحدة ${MAX_ATTACHMENTS} ملفات.`);
        break;
      }
      const error = validateClientFile(file);
      if (error) {
        onError(error);
        continue;
      }
      next.push({
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
        progress: null,
      });
    }
    onFilesChange(next);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const submit = () => {
    if (busy || disabled) return;
    if (!text.trim() && !files.length) return;
    const sent = text.trim();
    // Clear only after the parent confirms the send — a failed
    // send used to eat the customer's typed message.
    void Promise.resolve(onSend(sent)).then((ok) => {
      if (ok) setText((cur) => (cur.trim() === sent ? '' : cur));
    });
  };

  const canSend = !busy && !disabled && (text.trim().length > 0 || files.length > 0);

  return (
    <div className="border-t border-[#E6E3DC] dark:border-white/10 bg-white dark:bg-[#181B23] px-3 pt-2 pb-3">
      {files.length ? (
        <div className="flex flex-wrap gap-2 pb-2">
          {files.map((item, idx) => (
            <div
              key={`${item.file.name}-${item.file.size}-${idx}`}
              className="relative flex items-center gap-2 rounded-xl border border-[#E6E3DC] dark:border-white/10 bg-[#FAF9F6] dark:bg-[#1C2029] pe-2 ps-1.5 py-1.5 max-w-full"
            >
              {item.previewUrl ? (
                <img loading="lazy" decoding="async"
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="w-9 h-9 rounded-lg object-cover shrink-0"
                />
              ) : (
                <span className="w-9 h-9 rounded-lg bg-white dark:bg-[#111318] border border-[#E6E3DC] dark:border-white/10 flex items-center justify-center text-[#5A5E68] dark:text-[#9CA3AF] shrink-0">
                  <FileText className="w-4.5 h-4.5" strokeWidth={1.75} />
                </span>
              )}
              <span className="min-w-0">
                <span className="block max-w-[130px] truncate text-[11px] font-black text-[#141517] dark:text-[#F4F5F7]">
                  {item.file.name}
                </span>
                <span className="block text-[11px] font-bold text-[#5A5E68] dark:text-[#9CA3AF]" dir="ltr">
                  {item.progress != null && item.progress < 100
                    ? `${item.progress}%`
                    : formatFileSize(item.file.size)}
                </span>
                {item.progress != null && item.progress < 100 ? (
                  <span className="mt-0.5 block h-1 w-24 overflow-hidden rounded-full bg-[#E6E3DC] dark:bg-white/15">
                    <span
                      className="block h-full rounded-full bg-[#F97316] transition-[width] duration-150"
                      style={{ width: `${item.progress}%` }}
                    />
                  </span>
                ) : null}
              </span>
              <button
                type="button"
                aria-label={`حذف المرفق ${item.file.name}`}
                disabled={busy}
                onClick={() => onFilesChange(files.filter((_, i) => i !== idx))}
                className="shrink-0 w-6 h-6 rounded-full bg-white dark:bg-[#1C2029] border border-[#E6E3DC] dark:border-white/15 text-[#5A5E68] dark:text-[#9CA3AF] hover:text-rose-600 dark:hover:text-rose-300 hover:border-neutral-300 dark:hover:border-rose-400/50 flex items-center justify-center disabled:opacity-40"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex items-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ATTACHMENT_ACCEPT}
          className="hidden"
          aria-label="إرفاق ملفات"
          onChange={(e) => addFiles(e.target.files)}
        />
        <button
          type="button"
          aria-label="إرفاق صورة أو ملف"
          title="إرفاق صورة أو ملف (حتى 4 ملفات، 10MB للملف)"
          disabled={busy || disabled || files.length >= MAX_ATTACHMENTS}
          onClick={() => fileInputRef.current?.click()}
          className="shrink-0 w-10 h-10 rounded-xl border border-[#E6E3DC] dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1C2029] text-[#5A5E68] dark:text-[#9CA3AF] hover:text-[#141517] dark:hover:text-white hover:border-[#141517] dark:hover:border-white/40 flex items-center justify-center transition-colors disabled:opacity-40"
        >
          <Paperclip className="w-5 h-5" strokeWidth={1.75} />
        </button>
        <textarea
          ref={textareaRef}
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          rows={1}
          maxLength={4000}
          aria-label={placeholder}
          className="flex-1 min-w-0 max-h-24 resize-none rounded-xl border border-[#E6E3DC] dark:border-white/15 bg-[#FAF9F6] dark:bg-[#111318] px-3 py-2.5 text-sm font-bold text-[#141517] dark:text-[#F4F5F7] outline-none focus:border-[#F97316] focus:bg-white dark:focus:bg-[#1C2029] placeholder:text-[#5A5E68] dark:placeholder:text-[#9CA3AF] placeholder:font-normal disabled:opacity-50"
        />
        <button
          type="button"
          aria-label="إرسال الرسالة"
          disabled={!canSend}
          onClick={submit}
          className="shrink-0 w-10 h-10 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-[#141517] border-[1.5px] border-[#141517] dark:border-black/40 shadow-[2px_2px_0_#141517] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex items-center justify-center transition-transform disabled:opacity-40 disabled:pointer-events-none"
        >
          {busy ? (
            <Loader2 className="w-5 h-5 animate-spin" strokeWidth={2} />
          ) : (
            <SendHorizonal className="w-5 h-5 -scale-x-100" strokeWidth={2} />
          )}
        </button>
      </div>
    </div>
  );
};
