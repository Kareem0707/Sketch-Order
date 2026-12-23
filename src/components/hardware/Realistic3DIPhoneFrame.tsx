// Sketch Order — Realistic 3D iPhone frame (hardware upgrade).
//
// One component serving both phone contracts via `variant`:
//   studio / modal-hero — caller box 390x844. 5px gutter (side buttons
//     contained, never exceed the box) + 3px machined chassis + 8px
//     black glass bezel = screen inset EXACTLY 16px, screen width
//     358px. Flex column: dedicated 32px status row (notch fused into
//     the bezel above it, never overlapping storefront content),
//     scrollable screen, 20px home-indicator row. Pointer tilt ±5deg
//     (fine pointers only), ambient floor glow.
//   card-mini — gallery card phones (~129-180px). Wrapper owns
//     container-type: inline-size (cqw resolves against phone width;
//     an element can never be its own query container). Aspect-ratio
//     9/19.3, ALL shell sizes in cqw. Status bar + notch + home pill
//     OVERLAY the screen: children own the 8.2cqw safe-area spacer
//     (do NOT expect this frame to add one). Resting pose from
//     perspectiveAngle; no pointer tilt (gallery hover choreography
//     belongs to the caller's wrapper).
//
// Realism layers (iphone-3d.css): finish-shader chassis + extrusion
// shadows + antenna bands, sculpted side buttons, inset bezel groove,
// notch with concave fillets / speaker grille / sapphire lens, glass
// sheen + pointer-tracked glare (CSS vars via DOM ref, zero React
// re-renders), spring tilt via motion. All overlays pointer-events-
// none; screen content stays fully interactive/scrollable.
// prefers-reduced-motion: rotation locked flat, dynamic glare off,
// static chassis/sheen/shadows preserved.
import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { IPhoneStatusBar } from './IPhoneStatusBar';
import './iphone-3d.css';

export type IPhoneVariant = 'card-mini' | 'studio' | 'modal-hero';
export type IPhoneFinish =
  | 'graphite-titanium'
  | 'natural-titanium'
  | 'silver-steel'
  | 'deep-midnight';

export interface Realistic3DIPhoneFrameProps {
  variant: IPhoneVariant;
  finish?: IPhoneFinish;
  /** 'light' (default) = dark icons; 'dark' = white icons. */
  statusBarTheme?: 'light' | 'dark';
  /** Status/home row background (full-scale variants). */
  statusBarBg?: string;
  batteryLevel?: number;
  charging?: boolean;
  /** Default: false everywhere (Fix 7, 2026-12-12 — the finish/3D
   *  toggles were removed; graphite + flat is the only hardware). */
  enable3DTilt?: boolean;
  enableGlassGlare?: boolean;
  /** card-mini resting pose: rotateY ∓6deg, rotateX 2deg. */
  perspectiveAngle?: 'flat' | 'slight-left' | 'slight-right';
  liveNotification?: { title: string; body?: string; time?: string } | null;
  /** Sizing box from caller (e.g. 'h-[844px] w-[390px]'). */
  className?: string;
  children: React.ReactNode;
}

/** Toolbar finish switcher options (first three are the switcher set). */
export const IPHONE_FINISHES: { id: IPhoneFinish; labelAr: string }[] = [
  { id: 'graphite-titanium', labelAr: 'جرافيت تيتانيوم' },
  { id: 'natural-titanium', labelAr: 'تيتانيوم طبيعي' },
  { id: 'silver-steel', labelAr: 'فضي' },
  { id: 'deep-midnight', labelAr: 'منتصف الليل' },
];

/** Sculpted side buttons: mute / vol-up / vol-down left, power right. */
const SIDE_BUTTONS: { side: 'left' | 'right'; top: string; height: string }[] = [
  { side: 'left', top: '14%', height: '3.8%' },
  { side: 'left', top: '20.5%', height: '7.2%' },
  { side: 'left', top: '29.5%', height: '7.2%' },
  { side: 'right', top: '23%', height: '10.8%' },
];

const Notch: React.FC = () => (
  <div aria-hidden="true" className="ip3d-notch">
    {/* Concave fillets fusing the notch into the bezel. */}
    <svg className="ip3d-notch-fillet ip3d-notch-fillet--left" viewBox="0 0 10 10">
      <path d="M10 0 L10 10 Q10 0 0 0 Z" fill="#060709" />
    </svg>
    <svg className="ip3d-notch-fillet ip3d-notch-fillet--right" viewBox="0 0 10 10">
      <path d="M10 0 L10 10 Q10 0 0 0 Z" fill="#060709" />
    </svg>
    <span className="ip3d-speaker" />
    <span className="ip3d-lens" />
  </div>
);

export const Realistic3DIPhoneFrame: React.FC<Realistic3DIPhoneFrameProps> = ({
  variant,
  finish = 'graphite-titanium',
  statusBarTheme = 'light',
  statusBarBg,
  batteryLevel = 86,
  charging = false,
  enable3DTilt,
  enableGlassGlare = true,
  perspectiveAngle = 'flat',
  liveNotification,
  className,
  children,
}) => {
  const mini = variant === 'card-mini';
  const dark = statusBarTheme === 'dark';
  const tiltEnabled = !mini && (enable3DTilt ?? false);

  const rootRef = useRef<HTMLDivElement>(null);
  const glareRef = useRef<HTMLDivElement>(null);
  const inputFocusedRef = useRef(false);

  // Fine-pointer + reduced-motion gate for tilt (CSS gates the glare).
  const [canTilt, setCanTilt] = useState(false);
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setCanTilt(fine.matches && !reduced.matches);
    update();
    fine.addEventListener('change', update);
    reduced.addEventListener('change', update);
    return () => {
      fine.removeEventListener('change', update);
      reduced.removeEventListener('change', update);
    };
  }, []);

  // Spring tilt: normalized pointer -0.5..0.5 -> ±5deg.
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const springX = useSpring(pointerX, { stiffness: 170, damping: 24, mass: 0.7 });
  const springY = useSpring(pointerY, { stiffness: 170, damping: 24, mass: 0.7 });
  const rotateY = useTransform(springX, [-0.5, 0.5], [-5, 5]);
  const rotateX = useTransform(springY, [-0.5, 0.5], [5, -5]);

  const snapFlat = () => {
    if (pointerX.get() !== 0) pointerX.set(0);
    if (pointerY.get() !== 0) pointerY.set(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const root = rootRef.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    // Dynamic glare: CSS vars via DOM ref, zero React re-renders.
    if (enableGlassGlare && glareRef.current) {
      glareRef.current.style.setProperty('--glare-x', `${(nx * 100).toFixed(2)}%`);
      glareRef.current.style.setProperty('--glare-y', `${(ny * 100).toFixed(2)}%`);
    }
    if (tiltEnabled && canTilt && !inputFocusedRef.current) {
      pointerX.set(Math.max(-0.5, Math.min(0.5, nx - 0.5)));
      pointerY.set(Math.max(-0.5, Math.min(0.5, ny - 0.5)));
    }
  };

  const handleFocusCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.matches('input, textarea, select, [contenteditable="true"]')) {
      inputFocusedRef.current = true;
      snapFlat();
    }
  };

  // Live notification toast (full-scale only): in at 30ms, out at 3.5s,
  // unmounted at 4.1s — same behaviour as the old frame.
  const [toast, setToast] = useState<Realistic3DIPhoneFrameProps['liveNotification']>(null);
  const [toastShown, setToastShown] = useState(false);
  const toastTimers = useRef<number[]>([]);
  useEffect(() => {
    toastTimers.current.forEach((t) => window.clearTimeout(t));
    toastTimers.current = [];
    if (!liveNotification || mini) {
      setToastShown(false);
      return;
    }
    setToast(liveNotification);
    toastTimers.current.push(window.setTimeout(() => setToastShown(true), 30));
    toastTimers.current.push(window.setTimeout(() => setToastShown(false), 3500));
    toastTimers.current.push(window.setTimeout(() => setToast(null), 4100));
    return () => {
      toastTimers.current.forEach((t) => window.clearTimeout(t));
      toastTimers.current = [];
    };
  }, [liveNotification, mini]);

  const screenBg = statusBarBg ?? (dark ? '#090D16' : '#FAFAFA');
  const homePillClass = `ip3d-home-pill ${dark ? 'ip3d-home-pill--on-dark' : 'ip3d-home-pill--on-light'}`;

  const antennaStyle = (corner: 'tl' | 'bl' | 'tr' | 'br'): React.CSSProperties => {
    const inset = mini ? '1.3cqw' : '5px';
    const along = mini ? '16.4cqw' : '64px';
    return {
      ...(corner.endsWith('l') ? { left: inset } : { right: inset }),
      ...(corner.startsWith('t') ? { top: along } : { bottom: along }),
    };
  };

  const hardware = (
    <>
      {SIDE_BUTTONS.map((btn, i) => (
        <div
          key={i}
          aria-hidden="true"
          className={`ip3d-btn ip3d-btn--${btn.side}`}
          style={{ top: btn.top, height: btn.height }}
        />
      ))}
      {(['tl', 'bl', 'tr', 'br'] as const).map((corner) => (
        <div key={corner} aria-hidden="true" className="ip3d-antenna" style={antennaStyle(corner)} />
      ))}
      <div className="ip3d-chassis">
        <div className="ip3d-bezel">
          <div className="ip3d-screen" style={{ backgroundColor: screenBg }}>
            {mini ? (
              <>
                {/* Children fill the screen and own the 8.2cqw
                    safe-area spacer under this overlay. */}
                <div className="absolute inset-0 flex flex-col overflow-hidden">{children}</div>
                <div className="pointer-events-none absolute inset-x-0 top-0 z-40 h-[8.2cqw]">
                  <IPhoneStatusBar
                    theme={statusBarTheme}
                    batteryLevel={batteryLevel}
                    charging={charging}
                    scale="mini"
                  />
                </div>
                <Notch />
                <div className="pointer-events-none absolute bottom-[2.1cqw] left-1/2 z-[55] -translate-x-1/2">
                  <div aria-hidden="true" className={homePillClass} />
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col">
                {/* Dedicated 32px status row — never overlaps content,
                    no extra padding before the storefront header. */}
                <div className="relative h-[32px] shrink-0">
                  <IPhoneStatusBar
                    theme={statusBarTheme}
                    batteryLevel={batteryLevel}
                    charging={charging}
                    scale="full"
                  />
                </div>
                <Notch />
                {toast && (
                  <div
                    className={`ip3d-toast${toastShown ? ' ip3d-toast--shown' : ''}`}
                    role="status"
                  >
                    <div className="ip3d-toast-card">
                      <div className="ip3d-toast-head">
                        <p className="ip3d-toast-title" dir="auto">
                          {toast.title}
                        </p>
                        {toast.time && <span className="ip3d-toast-time">{toast.time}</span>}
                      </div>
                      {toast.body && (
                        <p className="ip3d-toast-body" dir="auto">
                          {toast.body}
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {/* Scrollable screen content, inside a non-scrolling
                    containing-block trap sized to the screen viewport:
                    fixed storefront bars/docks pin to the screen
                    bottom (above the home indicator), never escape
                    to the host viewport (Studio caption / editor,
                    preview-modal chrome). See .preview-stage-trap. */}
                <div data-preview-stage-trap="" className="preview-stage-trap relative min-h-0 flex-1 overflow-hidden">
                  <div className="h-full overflow-y-auto overscroll-contain">{children}</div>
                </div>
                {/* Home-indicator safe-area. */}
                <div className="flex h-[20px] shrink-0 items-center justify-center">
                  <div aria-hidden="true" className={homePillClass} />
                </div>
              </div>
            )}
            {enableGlassGlare && <div ref={glareRef} aria-hidden="true" className="ip3d-glare" />}
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div
      ref={rootRef}
      className={`ip3d-root ${mini ? 'ip3d-mini' : 'ip3d-full'} ip3d-finish-${finish} ${className ?? ''}`}
      onPointerMove={handlePointerMove}
      onPointerLeave={snapFlat}
      onScrollCapture={snapFlat}
      onFocusCapture={handleFocusCapture}
      onBlurCapture={() => {
        inputFocusedRef.current = false;
      }}
    >
      {mini ? (
        <div className={`ip3d-tilt ip3d-angle-${perspectiveAngle} px-[1.3cqw]`}>{hardware}</div>
      ) : (
        <motion.div className="ip3d-tilt px-[5px]" style={{ rotateX, rotateY }}>
          {hardware}
        </motion.div>
      )}
    </div>
  );
};
