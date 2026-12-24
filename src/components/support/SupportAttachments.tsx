// Sketch Order — M7 support chat attachment rendering, shared by
// the customer widget and the admin inbox. Images render as
// thumbnails opening a lightbox; documents render as file cards
// with a download link. URLs are short-lived signed URLs into the
// PRIVATE bucket (minted by the API) — never public links.
import React, { useEffect, useState } from 'react';
import { useOverlayHistory } from '../../hooks/useOverlayHistory';
import { Download, FileArchive, FileSpreadsheet, FileText, X } from 'lucide-react';
import {
  formatFileSize,
  type SupportAttachmentView,
} from '../../lib/supportChat';
import { safeImageUrl, safeUrl } from '../../utils/safe-url';

const fileIcon = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'zip') return <FileArchive className="w-5 h-5" strokeWidth={1.75} />;
  if (ext === 'xls' || ext === 'xlsx')
    return <FileSpreadsheet className="w-5 h-5" strokeWidth={1.75} />;
  return <FileText className="w-5 h-5" strokeWidth={1.75} />;
};

export const SupportAttachments: React.FC<{
  attachments: SupportAttachmentView[];
  /** Bubble side, for card contrast. */
  tone?: 'customer' | 'admin';
}> = ({ attachments, tone = 'admin' }) => {
  const [lightbox, setLightbox] = useState<SupportAttachmentView | null>(null);
  useOverlayHistory(!!lightbox, () => setLightbox(null));

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  if (!attachments.length) return null;
  const images = attachments.filter((a) => a.kind === 'image');
  const files = attachments.filter((a) => a.kind !== 'image');

  return (
    <div className="mt-1.5 space-y-1.5">
      {images.length ? (
        <div className={`grid gap-1.5 ${images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {images.map((a) =>
            safeImageUrl(a.url) ? (
              <button
                key={a.path}
                type="button"
                onClick={() => setLightbox(a)}
                className="block overflow-hidden rounded-xl border border-black/10 focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                aria-label={`تكبير الصورة ${a.name}`}
              >
                <img decoding="async"
                  src={safeImageUrl(a.url)}
                  alt={a.name}
                  loading="lazy"
                  className="w-full max-h-44 object-cover"
                />
              </button>
            ) : (
              <div
                key={a.path}
                className="rounded-xl border border-dashed border-black/20 px-3 py-4 text-center text-[11px] font-bold opacity-70"
              >
                الصورة «{a.name}» مش متاحة دلوقتي
              </div>
            ),
          )}
        </div>
      ) : null}

      {files.map((a) => (
        <div
          key={a.path}
          className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 ${
            tone === 'customer'
              ? 'bg-black/20 text-white'
              : 'bg-[#FAF9F6] dark:bg-[#111318] text-[#141517] dark:text-[#F4F5F7] border border-[#E6E3DC] dark:border-white/10'
          }`}
        >
          <span className="shrink-0 opacity-80">{fileIcon(a.name)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-black" dir="auto">
              {a.name}
            </span>
            <span className="block text-[11px] font-bold opacity-90" dir="ltr">
              {formatFileSize(a.size)}
            </span>
          </span>
          {safeUrl(a.url) ? (
            <a
              href={safeUrl(a.url)}
              download={a.name}
              target="_blank"
              rel="noreferrer"
              aria-label={`تنزيل ${a.name}`}
              className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-black transition-colors ${
                tone === 'customer'
                  ? 'bg-white hover:bg-[#FFF7ED] text-[#9A3412]'
                  : 'bg-[#141517] dark:bg-[#C2410C] hover:bg-[#2a2c30] dark:hover:bg-[#9A3412] text-white'
              }`}
            >
              <Download className="w-3.5 h-3.5" strokeWidth={2} />
              تنزيل
            </a>
          ) : (
            <span className="shrink-0 text-[11px] font-bold opacity-60">غير متاح</span>
          )}
        </div>
      ))}

      {lightbox && safeImageUrl(lightbox.url) ? (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.name}
          onClick={() => setLightbox(null)}
        >
          <button
            type="button"
            aria-label="إغلاق"
            onClick={() => setLightbox(null)}
            className="absolute top-4 end-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" strokeWidth={2} />
          </button>
          <img loading="lazy" decoding="async"
            src={safeImageUrl(lightbox.url)}
            alt={lightbox.name}
            className="max-w-full max-h-[85dvh] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <a
            href={safeUrl(lightbox.url)}
            download={lightbox.name}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-5 inline-flex items-center gap-1.5 rounded-full bg-white text-[#141517] px-4 py-2 text-xs font-black"
          >
            <Download className="w-4 h-4" strokeWidth={2} />
            تنزيل الصورة
          </a>
        </div>
      ) : null}
    </div>
  );
};
