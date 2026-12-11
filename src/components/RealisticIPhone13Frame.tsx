// Sketch Order — Realistic iPhone 13 frame (unified-renderer refactor, C3).
//
// One frame for every surface that shows a phone (live-store preview modal,
// Studio preview). The caller owns the width/height via `className`
// (e.g. `w-[390px] h-[844px]`); the frame itself only wraps its children.
//
// CONTAINMENT: the physical side buttons stick out 4px on each side, so
// the outer wrapper carries 5px of horizontal padding — the buttons end
// 1px inside the wrapper's border box and can never push the page wider
// than the viewport (the old phone already measured scrollWidth 392 vs
// viewport 390; this frame must measure ==).
//
// Layout (flex column, top to bottom):
//   1. 44px status bar (shrink-0, ABOVE the scrollable screen, never
//      overlapping content): 9:41 + location arrow (left), fused notch
//      (center), signal / 5G / battery (right). Colours follow isDarkTop.
//   2. Screen: flex-1 min-h-0 overflow-y-auto — `children` live here.
//   3. 20px home-indicator safe-area (shrink-0).
//
// C2 imports this in TemplateLivePreviewModal + FullPageStoreStudio.
// Props contract (exact — do not rename without telling C2):
//   { children, isDarkTop, charging, liveNotification, className }
import { useEffect, useRef, useState } from 'react';
import type React from 'react';

export interface LiveNotification {
  title: string;
  subtitle?: string;
}

export function RealisticIPhone13Frame({
  children,
  isDarkTop,
  charging,
  liveNotification,
  className,
}: {
  children: React.ReactNode;
  isDarkTop?: boolean;
  charging?: boolean;
  liveNotification?: { title: string; subtitle?: string } | null;
  className?: string;
}) {
  const dark = isDarkTop ?? false;

  // Live notification toast: slides in from under the notch, shows for
  // 3.5s, slides back up. Timers are cleared on unmount / new notification.
  const [toast, setToast] = useState<LiveNotification | null>(null);
  const [toastShown, setToastShown] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    if (!liveNotification) {
      setToastShown(false);
      return;
    }
    setToast(liveNotification);
    timers.current.push(window.setTimeout(() => setToastShown(true), 30));
    timers.current.push(window.setTimeout(() => setToastShown(false), 3500));
    timers.current.push(window.setTimeout(() => setToast(null), 4100));
    return () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      timers.current = [];
    };
  }, [liveNotification]);

  const statusColor = dark ? '#FFFFFF' : '#111111';
  const homePill = dark ? 'bg-white/35' : 'bg-black/25';

  return (
    <div className={`relative mx-auto max-w-full px-[5px] ${className ?? ''}`}>
      {/* Metallic outer bezel: dual-layer rim + drop shadow. */}
      <div className="relative flex h-full flex-col rounded-[48px] bg-[#111215] p-[11px] shadow-[0_0_0_1.5px_#3A3D45,0_0_0_3px_#18191D,0_30px_60px_-18px_rgba(0,0,0,0.45)]">
        {/* Physical side buttons (decorative, 3px wide, sticking out 4px). */}
        <div aria-hidden="true" className="absolute -left-[4px] top-[96px] h-6 w-[3px] rounded-full bg-[#2D3037]" />
        <div aria-hidden="true" className="absolute -left-[4px] top-[142px] h-11 w-[3px] rounded-full bg-[#2D3037]" />
        <div aria-hidden="true" className="absolute -left-[4px] top-[198px] h-11 w-[3px] rounded-full bg-[#2D3037]" />
        <div aria-hidden="true" className="absolute -right-[4px] top-[156px] h-[68px] w-[3px] rounded-full bg-[#2D3037]" />

        {/* Screen: status bar + scrollable content + home-indicator safe-area. */}
        <div
          className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-[37px]"
          style={{ backgroundColor: dark ? '#090D16' : '#FAFAFA', color: statusColor }}
        >
          {/* 44px status bar — dedicated row, never overlapping content. */}
          <div className="relative flex h-[44px] shrink-0 items-center justify-between px-6" dir="ltr">
            <span className="flex items-center gap-1 text-[13px] font-semibold tabular-nums">
              9:41
              {/* Tiny location-services arrow, as on a real iPhone. */}
              <svg width="9" height="9" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">
                <path d="M5 0.5 9.5 8.5 5 6.8 0.5 8.5Z" />
              </svg>
            </span>
            <span className="flex items-center gap-1.5">
              {/* 4-bar cellular signal, 15px. */}
              <svg width="15" height="11" viewBox="0 0 15 11" fill="currentColor" aria-hidden="true">
                <rect x="0" y="7" width="3" height="4" rx="0.7" />
                <rect x="4" y="5" width="3" height="6" rx="0.7" />
                <rect x="8" y="2.5" width="3" height="8.5" rx="0.7" />
                <rect x="12" y="0" width="3" height="11" rx="0.7" />
              </svg>
              <span className="text-[10px] font-bold leading-none">5G</span>
              {/* Battery 24x12, 86% fill, 1.5px terminal cap. Green fill only when charging. */}
              <svg width="24" height="12" viewBox="0 0 25 12" fill="none" aria-hidden="true">
                <rect x="0.5" y="0.5" width="21" height="11" rx="3.5" stroke="currentColor" strokeOpacity="0.4" />
                <rect
                  x="2"
                  y="2"
                  width="14.6"
                  height="8"
                  rx="2"
                  fill={charging ? '#22C55E' : 'currentColor'}
                />
                <rect x="23" y="3.5" width="1.5" height="5" rx="0.75" fill="currentColor" fillOpacity="0.4" />
              </svg>
            </span>
            {/* Fused notch, centred, hanging from the top edge. */}
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-0 flex h-[27px] w-[138px] -translate-x-1/2 items-center justify-center gap-2 rounded-b-[18px] bg-[#111215]"
            >
              <span className="h-1 w-11 rounded-full bg-[#24262C]" />
              <span
                className="h-2 w-2 rounded-full ring-1 ring-white/10"
                style={{ background: 'radial-gradient(circle at 35% 35%, #3A3D45 0%, #0B0C0E 70%)' }}
              />
            </div>
          </div>

          {/* Live notification toast (optional): frosted iOS pill sliding
              from under the notch; overlays the screen, never shifts it. */}
          {toast && (
            <div
              className={`pointer-events-none absolute inset-x-3 top-[50px] z-30 transition-all duration-500 ${
                toastShown ? 'translate-y-0 opacity-100' : '-translate-y-3 opacity-0'
              }`}
              role="status"
            >
              <div className="rounded-[18px] border border-white/15 bg-black/75 px-3.5 py-2.5 text-white shadow-xl backdrop-blur-xl">
                <p className="text-[13px] font-bold leading-snug" dir="auto">{toast.title}</p>
                {toast.subtitle && (
                  <p className="mt-0.5 text-[11px] font-semibold leading-snug text-white/70" dir="auto">
                    {toast.subtitle}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Scrollable screen content — below the status bar, above the
              home-indicator safe-area. */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>

          {/* Home-indicator safe-area. */}
          <div className="flex h-[20px] shrink-0 items-center justify-center">
            <div aria-hidden="true" className={`h-[4.5px] w-[126px] rounded-full ${homePill}`} />
          </div>
        </div>
      </div>
    </div>
  );
}
