// DemoVideoModal — Teko 15-second product-demo video modal.
//
// The video URL is configurable per template (eo.demoVideoUrl). With a
// URL it plays a real <video>; WITHOUT one it shows a graceful demo
// placeholder (hero product photo + animated charging ring + the
// "15 seconds • live" chip) — NEVER a broken player, never a dead
// iframe. No video asset exists in the repo (push-files is text-only),
// so the placeholder is the default state until the merchant attaches
// a video URL.

import React, { useEffect } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { X, Play, Zap } from 'lucide-react';

import { SmartStoreImage } from './SmartStoreImage';
import { safeUrl } from '../../utils/safe-url';
interface DemoVideoModalProps {
  open: boolean;
  onClose: () => void;
  /** Configurable video URL (eo.demoVideoUrl). Undefined -> placeholder. */
  videoUrl?: string;
  productName: string;
  productImage: string;
  accent: string;
  /** e.g. '15 ثانية'. */
  durationLabel?: string;
}

export const DemoVideoModal: React.FC<DemoVideoModalProps> = ({
  open,
  onClose,
  videoUrl,
  productName,
  productImage,
  accent,
  durationLabel = '15 ثانية',
}) => {
  const { st } = useStoreLanguage();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  // ATOM07: video src is https/relative only, never a raw
  // javascript:/data:/http: URL from template/store config.
  const safeVideoUrl = safeUrl(videoUrl);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`معاينة ${productName}`}
    >
      <button
        type="button"
        aria-label={st('إغلاق')}
        onClick={onClose}
        className="absolute inset-0 bg-black/75"
      />
      <div className="relative w-full max-w-lg rounded-3xl overflow-hidden bg-white text-slate-900 shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3">
          <p className="font-black text-sm truncate">
            معاينة {productName} • {durationLabel}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label={st('إغلاق المعاينة')}
            className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {safeVideoUrl ? (
          <video
            src={safeVideoUrl}
            controls
            autoPlay
            playsInline
            className="w-full aspect-video bg-black"
          />
        ) : (
          <div className="relative aspect-video overflow-hidden bg-[#0B162C]">
            <SmartStoreImage loading="lazy" decoding="async"
              src={productImage}
              alt={productName}
              className="w-full h-full object-cover opacity-90"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B162C]/80 via-transparent to-transparent" />
            {/* Animated charging demo: pulsing ring + bolt, so the
                placeholder reads as a live demo, not a dead frame. */}
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
              <span className="relative flex items-center justify-center w-16 h-16">
                <span
                  className="absolute inline-flex w-full h-full rounded-full opacity-60 animate-ping"
                  style={{ backgroundColor: accent }}
                />
                <span
                  className="relative flex items-center justify-center w-14 h-14 rounded-full text-white shadow-lg"
                  style={{ backgroundColor: accent }}
                >
                  <Zap className="w-7 h-7" />
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 text-xs font-black">
                <Play className="w-3.5 h-3.5" />
                معاينة {durationLabel} • شغال فعلياً
              </span>
              <p className="text-[11px] font-bold opacity-80 px-6 text-center">
                فيديو المعاينة يُضاف من إعدادات المتجر (رابط فيديو 15 ثانية)
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
