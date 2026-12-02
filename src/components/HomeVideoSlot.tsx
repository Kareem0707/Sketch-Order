import React, { useState, useRef } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { playClick } from '../utils/soundEffects';
import { useLanguage } from '../i18n';

// ── فيديو الشاشة الرئيسية ──────────────────────────────────────────
// يُضبط من الكود فقط: ضع رابط MP4 أو يوتيوب هنا عندما يرسل كريم الفيديو
// الحقيقي. اتركه فارغاً حتى يصل الفيديو — القسم كله يختفي تماماً من
// الصفحة الرئيسية حتى يُضبط رابط. (لا توجد أي واجهة في الموقع لتغيير الرابط.)
export const HOME_VIDEO_URL = '';

interface HomeVideoSlotProps {
  initialVideoUrl?: string;
  onOpenStudio?: () => void;
  className?: string;
}

export const HomeVideoSlot: React.FC<HomeVideoSlotProps> = ({
  initialVideoUrl = '',
  onOpenStudio,
  className = '',
}) => {
  const { t } = useLanguage();

  // The video URL comes from code only (HOME_VIDEO_URL above, or the
  // initialVideoUrl prop) — never from a user-facing setting.
  const videoUrl = initialVideoUrl || HOME_VIDEO_URL;

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const playerContainerRef = useRef<HTMLDivElement>(null);
  const videoElementRef = useRef<HTMLVideoElement>(null);

  // Helper: Detect if url is YouTube
  const isYouTubeUrl = (url: string) => {
    return url.includes('youtube.com') || url.includes('youtu.be');
  };

  const getYouTubeEmbedUrl = (url: string) => {
    try {
      if (url.includes('youtu.be/')) {
        const id = url.split('youtu.be/')[1]?.split('?')[0];
        return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0`;
      }
      const match = url.match(/[?&]v=([^&]+)/);
      if (match && match[1]) {
        return `https://www.youtube.com/embed/${match[1]}?autoplay=1&rel=0`;
      }
      return url;
    } catch {
      return url;
    }
  };

  const togglePlay = () => {
    playClick();
    if (!videoUrl || !videoElementRef.current) return;
    if (isPlaying) {
      videoElementRef.current.pause();
    } else {
      videoElementRef.current.play();
    }
  };

  const handleRestart = () => {
    playClick();
    setCurrentTime(0);
    if (videoElementRef.current) {
      videoElementRef.current.currentTime = 0;
      videoElementRef.current.play();
      setIsPlaying(true);
    }
  };

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setCurrentTime(val);
    if (videoElementRef.current) {
      videoElementRef.current.currentTime = val;
    }
  };

  const toggleMute = () => {
    playClick();
    setIsMuted(!isMuted);
    if (videoElementRef.current) {
      videoElementRef.current.muted = !isMuted;
    }
  };

  const toggleFullscreen = () => {
    playClick();
    if (!playerContainerRef.current) return;

    if (!document.fullscreenElement) {
      playerContainerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // No video yet -> render nothing at all: no player, no title, no empty
  // black frame, no media error. The section reappears automatically once
  // HOME_VIDEO_URL (or initialVideoUrl) is set to a real video.
  if (!videoUrl) return null;

  return (
    <div className={`space-y-3.5 select-none ${className}`}>

      {/* ======================================================== */}
      {/* THE VIDEO PLAYER (only the player is shown)              */}
      {/* ======================================================== */}
      <div
        ref={playerContainerRef}
        className="relative group rounded-2xl sm:rounded-3xl border-3 sm:border-4 border-[#0F0F0F] dark:border-[#3A3A3A] bg-neutral-950 text-white sketch-shadow-lg overflow-hidden aspect-video flex flex-col justify-between"
      >
        {/* Wireframe CRT / Paper Background Lines */}
        <div className="absolute inset-0 pointer-events-none opacity-20 bg-[linear-gradient(rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.06)_1px,transparent_1px)] bg-[size:24px_24px] z-0"></div>

        {/* ---------------------------------------------------- */}
        {/* CASE A: EXTERNAL YOUTUBE VIDEO                      */}
        {/* ---------------------------------------------------- */}
        {videoUrl && isYouTubeUrl(videoUrl) ? (
          <div className="w-full h-full relative z-10">
            <iframe
              src={getYouTubeEmbedUrl(videoUrl)}
              title={t('video.001')}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : (
          /* -------------------------------------------------- */
          /* CASE B: DIRECT HTML5 VIDEO (MP4 / WebM)            */
          /* Only reached when a real URL is set (early return above). */
          /* -------------------------------------------------- */
          <div className="w-full h-full relative z-10 flex items-center justify-center">
            <video
              ref={videoElementRef}
              src={videoUrl || undefined}
              className="w-full h-full object-contain"
              onTimeUpdate={() => {
                if (videoElementRef.current) {
                  setCurrentTime(videoElementRef.current.currentTime);
                  setDuration(videoElementRef.current.duration || 0);
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
            />
            {/* Play Overlay if paused */}
            {!isPlaying && (
              <button
                onClick={togglePlay}
                className="absolute inset-0 flex items-center justify-center bg-black/40 hover:bg-black/30 transition-colors z-20"
                aria-label={t('video.002')}
              >
                <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-full bg-[#D9722B] text-white flex items-center justify-center shadow-xl transform group-hover:scale-110 transition-transform border-3 border-white">
                  <Play className="w-8 h-8 fill-current ml-1" />
                </div>
              </button>
            )}
          </div>
        )}

        {/* ---------------------------------------------------- */}
        {/* BOTTOM VIDEO CONTROLS BAR (Wireframe Styled Bar)    */}
        {/* ---------------------------------------------------- */}
        <div className="relative z-20 bg-neutral-900/90 backdrop-blur-md border-t border-zinc-800 p-2.5 sm:p-3 space-y-2">
          {/* Progress Timeline Scrubber */}
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={duration}
              step={0.1}
              value={currentTime}
              onChange={handleScrub}
              className="w-full h-1.5 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-[#D9722B]"
              aria-label={t('video.003')}
            />
          </div>

          {/* Action Buttons Row */}
          <div className="flex items-center justify-between text-xs text-zinc-300">
            {/* Left Controls */}
            <div className="flex items-center gap-2 sm:gap-3">
              {/* Play/Pause Button */}
              <button
                onClick={togglePlay}
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-[#D9722B] hover:text-white transition-colors"
                title={isPlaying ? t('video.004') : t('video.005')}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
              </button>

              {/* Restart Button */}
              <button
                onClick={handleRestart}
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 transition-colors"
                title={t('video.006')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              {/* Time Display */}
              <span className="font-mono text-[11px] text-zinc-400">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>

              {/* Sound Toggle */}
              <button
                onClick={toggleMute}
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 transition-colors"
                title={isMuted ? t('video.007') : t('video.008')}
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-2">
              {onOpenStudio && (
                <button
                  onClick={() => {
                    playClick();
                    onOpenStudio();
                  }}
                  className="hidden md:inline-flex items-center gap-1 text-xs font-black text-white bg-[#D9722B] hover:bg-[#C25E1D] px-3 py-1 rounded-md transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('video.011')}</span>
                </button>
              )}

              {/* Fullscreen Button */}
              <button
                onClick={toggleFullscreen}
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 transition-colors"
                title={isFullscreen ? t('video.009') : t('video.010')}
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
};
