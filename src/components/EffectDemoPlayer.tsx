// ---------------------------------------------------------------------------
// EffectDemoPlayer (Module 4, 2026-12-13): mini-video demos for the 30
// Studio motion effects («الإيفيكتات والحركة»).
//
// Dual engine: if an effect ever gains a demoVideoUrl in the motion
// config, the player streams that clip (muted, looping, playsInline);
// otherwise it runs a built-in 60fps live motion reel — a 3.2s looped
// choreography on a miniature storefront stage with an animated cursor
// interacting with it. Each of the 30 effects has a bespoke, visually
// unmistakable choreography driven by a single phase value p in [0,1),
// so play/pause/replay are exact and the loop is seamless.
//
// Placement: desktop (>=1024) fixed floating player anchored at the
// bottom corner of the centre stage beside the summary rail
// (end-[276px] — RTL end is the physical left, clear of the 340px
// controls sidebar on the right; fixed, so columns never shift).
// Mobile (<1024): centred frosted modal with backdrop tap-to-close.
// Reduced motion: reels start paused on a static poster frame.
// ---------------------------------------------------------------------------

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { MOTION_EFFECTS, type MotionEffectId } from '../config/motion-effects';
import type { TFunction } from '../i18n';
import { formatCurrencyEGP } from '../utils/format-numbers';
import { ArrowLeft, Check, Pause, Play, RotateCcw, ShoppingCart, Sparkles, X } from 'lucide-react';

export const DEMO_LOOP_MS = 3200;

// ---- phase math -----------------------------------------------------------
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Progress of segment [a,b] within the loop, eased out. */
const seg = (p: number, a: number, b: number) => {
  const t = clamp01((p - a) / (b - a));
  return 1 - Math.pow(1 - t, 3);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Cursor path through [phase, x%, y%] keyframes (linear between). */
function cursorAt(p: number, frames: Array<[number, number, number]>): [number, number] {
  if (p <= frames[0][0]) return [frames[0][1], frames[0][2]];
  for (let i = 1; i < frames.length; i++) {
    if (p <= frames[i][0]) {
      const [p0, x0, y0] = frames[i - 1];
      const [p1, x1, y1] = frames[i];
      const t = clamp01((p - p0) / (p1 - p0 || 1));
      const e = t * t * (3 - 2 * t);
      return [lerp(x0, x1, e), lerp(y0, y1, e)];
    }
  }
  const last = frames[frames.length - 1];
  return [last[1], last[2]];
}
const pressedAt = (p: number, clicks: number[]) => clicks.some((c) => Math.abs(p - c) < 0.035);

// ---- stage building blocks ------------------------------------------------
const Cursor: React.FC<{ x: number; y: number; press?: boolean }> = ({ x, y, press }) => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute z-30"
    style={{ left: `${x}%`, top: `${y}%`, transform: `translate(-2px,-2px) scale(${press ? 0.82 : 1})` }}
  >
    {press && (
      <span className="absolute -left-2.5 -top-2.5 h-7 w-7 rounded-full border-2 border-[#D9722B] opacity-80" />
    )}
    <svg width="18" height="18" viewBox="0 0 24 24" className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]">
      <path d="M5 3l14 7-6.2 1.8L9.5 18z" fill="#fff" stroke="#111" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  </div>
);

const Img: React.FC<{ h?: number; tone?: string; style?: React.CSSProperties; className?: string }> = ({
  h = 34,
  tone = 'linear-gradient(135deg,#3a4356,#1d2431)',
  style,
  className = '',
}) => (
  <div
    className={`w-full overflow-hidden rounded-md ${className}`}
    style={{ height: h, background: tone, ...style }}
  >
    <div className="h-full w-full" style={{ background: 'radial-gradient(circle at 30% 25%, rgba(255,255,255,0.35), transparent 55%)' }} />
  </div>
);

const Lines: React.FC<{ w?: string }> = ({ w = '70%' }) => (
  <div className="mt-1.5 space-y-1">
    <div className="h-1.5 rounded-full bg-zinc-300" style={{ width: w }} />
    <div className="h-1.5 w-2/5 rounded-full bg-[#D9722B]/80" />
  </div>
);

const MiniCard: React.FC<{
  style?: React.CSSProperties;
  tone?: string;
  imgH?: number;
  className?: string;
  children?: React.ReactNode;
}> = ({ style, tone, imgH = 34, className = '', children }) => (
  <div className={`rounded-lg bg-white p-1.5 shadow-[0_6px_16px_rgba(0,0,0,0.35)] ${className}`} style={style}>
    <Img h={imgH} tone={tone} />
    <Lines />
    {children}
  </div>
);

const TONES = [
  'linear-gradient(135deg,#4a3b2c,#241a12)',
  'linear-gradient(135deg,#2c3e50,#16202c)',
  'linear-gradient(135deg,#513252,#2a1830)',
  'linear-gradient(135deg,#275048,#122a26)',
  'linear-gradient(135deg,#5a2e22,#2e150e)',
  'linear-gradient(135deg,#33415e,#171f30)',
];

// ---- the 20 choreographies -------------------------------------------------
// Each receives loop phase p in [0,1) and renders the miniature stage.
type Choreo = (p: number) => React.ReactNode;

const CHOREOS: Record<MotionEffectId, Choreo> = {
  // 1 scroll-reveal-fade: mini page scrolls, 3 blocks glide up + fade in.
  'scroll-reveal-fade': (p) => {
    const scroll = seg(p, 0.08, 0.8);
    return (
      <div className="absolute inset-0 overflow-hidden">
        <div style={{ transform: `translateY(${-scroll * 46}%)` }} className="space-y-2.5 p-4 pt-6">
          {[0, 1, 2, 3].map((i) => {
            const t = seg(p, 0.12 + i * 0.16, 0.42 + i * 0.16);
            return (
              <div
                key={i}
                className="rounded-xl bg-white p-2.5 shadow-lg"
                style={{ opacity: 0.25 + t * 0.75, transform: `translateY(${(1 - t) * 26}px)` }}
              >
                <Img h={i === 0 ? 44 : 30} tone={TONES[i]} />
                <Lines w={i % 2 ? '55%' : '75%'} />
              </div>
            );
          })}
        </div>
        <div className="absolute end-1.5 top-8 h-16 w-1 rounded-full bg-white/15">
          <div className="w-full rounded-full bg-[#D9722B]" style={{ height: `${18 + scroll * 60}%` }} />
        </div>
      </div>
    );
  },

  // 2 stagger-product-grid: 3x2 grid cascade, 45ms steps, orange accents.
  'stagger-product-grid': (p) => (
    <div className="absolute inset-0 p-4 pt-7">
      <div className="mb-2.5 h-2 w-24 rounded-full bg-white/70" />
      <div className="grid grid-cols-3 gap-2" dir="rtl">
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const t = seg(p, 0.06 + i * 0.045, 0.3 + i * 0.045);
          const hold = p > 0.92 ? 1 - seg(p, 0.92, 1) : 1;
          return (
            <MiniCard
              key={i}
              tone={TONES[i]}
              imgH={30}
              style={{
                opacity: t * hold,
                transform: `translateY(${(1 - t) * 14}px) scale(${0.94 + t * 0.06})`,
                outline: i === 0 ? '2px solid #D9722B' : undefined,
              }}
            />
          );
        })}
      </div>
    </div>
  ),

  // 3 image-hover-zoom: cursor onto card, photo scales 1 -> 1.12 in frame.
  'image-hover-zoom': (p) => {
    const [cx, cy] = cursorAt(p, [[0, 12, 82], [0.3, 50, 46], [0.85, 50, 46], [1, 12, 82]]);
    const zoom = seg(p, 0.3, 0.55) * (1 - seg(p, 0.85, 0.98));
    return (
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="w-40 rounded-xl bg-white p-2 shadow-2xl">
          <div className="overflow-hidden rounded-lg">
            <div style={{ transform: `scale(${1 + zoom * 0.12})` }}>
              <Img h={78} tone={TONES[1]} />
            </div>
          </div>
          <Lines w="65%" />
        </div>
        <Cursor x={cx} y={cy} />
      </div>
    );
  },

  // 4 card-elevation-lift: centre card rises -8px, shadow expands.
  'card-elevation-lift': (p) => {
    const lift = seg(p, 0.25, 0.5) * (1 - seg(p, 0.8, 0.97));
    const [cx, cy] = cursorAt(p, [[0, 10, 85], [0.25, 50, 62], [0.8, 50, 62], [1, 10, 85]]);
    return (
      <div className="absolute inset-0 flex items-center justify-center gap-2.5 px-5">
        {[0, 1, 2].map((i) => (
          <MiniCard
            key={i}
            tone={TONES[i + 1]}
            imgH={42}
            className="w-[30%]"
            style={
              i === 1
                ? {
                    transform: `translateY(${-lift * 8}px)`,
                    boxShadow: `0 ${8 + lift * 22}px ${18 + lift * 26}px rgba(0,0,0,${0.35 + lift * 0.3})`,
                  }
                : { opacity: 0.75 }
            }
          />
        ))}
        <Cursor x={cx} y={cy} />
      </div>
    );
  },

  // 5 button-tactile-press: cursor presses اطلب الآن, scale .94 -> 1.03, arrow -5px.
  'button-tactile-press': (p) => {
    const [cx, cy] = cursorAt(p, [[0, 14, 84], [0.32, 52, 58], [0.78, 52, 58], [1, 14, 84]]);
    const press = pressedAt(p, [0.38, 0.62]);
    const bounce = Math.max(seg(p, 0.38, 0.46) * (1 - seg(p, 0.46, 0.56)), seg(p, 0.62, 0.7) * (1 - seg(p, 0.7, 0.8)));
    const scale = press ? 0.94 : 1 + bounce * 0.03;
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
        <div className="h-2 w-32 rounded-full bg-white/60" />
        <button
          type="button"
          tabIndex={-1}
          className="flex items-center gap-2 rounded-full bg-[#D9722B] px-7 py-2.5 text-sm font-black text-white shadow-[0_10px_24px_rgba(217,114,43,0.45)]"
          style={{ transform: `scale(${scale})` }}
        >
          اطلب الآن
          <span style={{ transform: `translateX(${press || bounce > 0.4 ? -5 : 0}px)` }} className="inline-block transition-transform duration-150">←</span>
        </button>
        <div className="h-1.5 w-20 rounded-full bg-white/25" />
        <Cursor x={cx} y={cy} press={press} />
      </div>
    );
  },

  // 6 sticky-glass-navbar: page scrolls, navbar shrinks + frosted blur.
  'sticky-glass-navbar': (p) => {
    const s = seg(p, 0.1, 0.55) * (1 - seg(p, 0.85, 0.99));
    return (
      <div className="absolute inset-0 overflow-hidden">
        <div className="space-y-2.5 p-4" style={{ transform: `translateY(${-s * 52}px)`, paddingTop: 52 }}>
          {[0, 1, 2].map((i) => (
            <MiniCard key={i} tone={TONES[i]} imgH={38} />
          ))}
        </div>
        <div
          className="absolute inset-x-3 top-2.5 flex items-center justify-between rounded-full px-4 text-[11px] font-black text-white"
          style={{
            height: 40 - s * 12,
            background: `rgba(24,28,36,${0.92 - s * 0.42})`,
            backdropFilter: `blur(${s * 14}px) saturate(1.5)`,
            WebkitBackdropFilter: `blur(${s * 14}px) saturate(1.5)`,
            boxShadow: `0 ${4 + s * 10}px ${14 + s * 16}px rgba(0,0,0,${0.25 + s * 0.25})`,
            border: '1px solid rgba(255,255,255,0.18)',
          }}
        >
          <span>متجرك</span>
          <span className="flex gap-2 text-white/70"><i className="h-1.5 w-6 rounded-full bg-current" /><i className="h-1.5 w-6 rounded-full bg-current" /><i className="h-1.5 w-6 rounded-full bg-[#D9722B]" /></span>
        </div>
      </div>
    );
  },

  // 7 smooth-category-morph: cursor taps الكل -> ساعات -> عروض, pill morphs, grid reshuffles.
  'smooth-category-morph': (p) => {
    const cats = ['الكل', 'ساعات', 'عروض'];
    const active = p < 0.36 ? 0 : p < 0.68 ? 1 : 2;
    const [cx, cy] = cursorAt(p, [[0, 78, 30], [0.3, 78, 30], [0.42, 50, 30], [0.62, 50, 30], [0.74, 24, 30], [0.92, 24, 30], [1, 78, 30]]);
    const shuffle = seg(p, active === 0 ? 0.02 : active === 1 ? 0.38 : 0.7, active === 0 ? 0.24 : active === 1 ? 0.6 : 0.92);
    return (
      <div className="absolute inset-0 p-4 pt-6">
        <div className="relative mb-3 flex justify-center gap-1.5" dir="rtl">
          {cats.map((c, i) => (
            <span key={c} className="relative rounded-full px-4 py-1 text-[11px] font-black text-white/80">
              {active === i && (
                <motion.span
                  layoutId="fx-demo-cat-pill"
                  className="absolute inset-0 rounded-full bg-[#D9722B]"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                />
              )}
              <span className={`relative ${active === i ? 'text-white' : ''}`}>{c}</span>
            </span>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2" dir="rtl">
          {[0, 1, 2].map((i) => {
            const idx = (i + active * 2) % TONES.length;
            return (
              <MiniCard
                key={`${active}-${i}`}
                tone={TONES[idx]}
                imgH={40}
                style={{ opacity: 0.25 + shuffle * 0.75, transform: `translateY(${(1 - shuffle) * 10}px) scale(${0.95 + shuffle * 0.05})` }}
              />
            );
          })}
        </div>
        <Cursor x={cx} y={cy} press={pressedAt(p, [0.36, 0.68])} />
      </div>
    );
  },

  // 8 skeleton-shimmer-load: diagonal shimmer, then blur 8 -> 0 sharp photo.
  'skeleton-shimmer-load': (p) => {
    const loaded = seg(p, 0.45, 0.75);
    const shimmerX = lerp(-120, 220, clamp01(p / 0.5));
    return (
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="w-44 rounded-xl bg-white p-2 shadow-2xl">
          <div className="relative overflow-hidden rounded-lg">
            <div style={{ filter: `blur(${(1 - loaded) * 8}px) saturate(${0.6 + loaded * 0.4})`, opacity: 0.55 + loaded * 0.45 }}>
              <Img h={76} tone={TONES[3]} />
            </div>
            {loaded < 1 && (
              <div
                className="absolute inset-y-0 w-1/2"
                style={{
                  left: `${shimmerX}%`,
                  background: 'linear-gradient(100deg, transparent, rgba(255,255,255,0.75), transparent)',
                  transform: 'skewX(-18deg)',
                }}
              />
            )}
          </div>
          <div className="mt-2 space-y-1.5">
            <div className="h-2 rounded-full" style={{ width: '70%', background: loaded > 0.6 ? '#d4d4d8' : '#e4e4e7' }} />
            <div className="h-2 w-2/5 rounded-full bg-[#D9722B]/80" style={{ opacity: loaded }} />
          </div>
        </div>
      </div>
    );
  },

  // 9 cart-badge-bounce: tap add, cart bounces, counter 0 -> 1 -> 2.
  'cart-badge-bounce': (p) => {
    const count = p < 0.34 ? 0 : p < 0.66 ? 1 : 2;
    const bounce = Math.max(seg(p, 0.34, 0.42) * (1 - seg(p, 0.42, 0.55)), seg(p, 0.66, 0.74) * (1 - seg(p, 0.74, 0.87)));
    const [cx, cy] = cursorAt(p, [[0, 16, 84], [0.3, 42, 72], [0.55, 42, 72], [0.64, 42, 72], [0.85, 42, 72], [1, 16, 84]]);
    return (
      <div className="absolute inset-0 p-4 pt-6">
        <div className="mb-3 flex items-center justify-between" dir="rtl">
          <span className="text-xs font-black text-white">متجرك</span>
          <span
            className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white text-base shadow-lg"
            style={{ transform: `translateY(${-bounce * 5}px) scale(${1 + bounce * 0.12})` }}
          >
            <ShoppingCart className="h-4.5 w-4.5 text-zinc-800" strokeWidth={1.75} />
            <span
              className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#D9722B] text-[11px] font-black text-white"
              style={{ transform: `scale(${1 + bounce * 0.45})` }}
            >
              {count}
            </span>
          </span>
        </div>
        <div className="mx-auto w-36">
          <MiniCard tone={TONES[4]} imgH={44}>
            <div className="mt-2 rounded-full bg-[#D9722B] py-1 text-center text-[11px] font-black text-white">+ أضف للسلة</div>
          </MiniCard>
        </div>
        <Cursor x={cx} y={cy} press={pressedAt(p, [0.34, 0.66])} />
      </div>
    );
  },

  // 10 scroll-progress-bar: orange hairline fills 0 -> 100% as page scrolls.
  'scroll-progress-bar': (p) => {
    const s = seg(p, 0.05, 0.9);
    return (
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute inset-x-0 top-0 z-10 h-[3px] bg-white/25">
          <div className="h-full bg-[#D9722B]" style={{ width: `${s * 100}%`, boxShadow: '0 0 10px rgba(217,114,43,0.8)' }} />
        </div>
        <div className="space-y-2.5 p-4 pt-6" style={{ transform: `translateY(${-s * 120}px)` }}>
          {[0, 1, 2, 3].map((i) => (
            <MiniCard key={i} tone={TONES[i]} imgH={36} />
          ))}
        </div>
        <span className="absolute bottom-2.5 left-3 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-black text-white">
          {Math.round(s * 100)}%
        </span>
      </div>
    );
  },

  // 11 magnetic-cta-buttons: cursor circles امتلك متجرك, button leans, snaps back.
  'magnetic-cta-buttons': (p) => {
    const angle = p * Math.PI * 2;
    const cx = 50 + Math.cos(angle) * 26;
    const cy = 52 + Math.sin(angle) * 24;
    const lean = p > 0.88 ? 1 - seg(p, 0.88, 0.97) : seg(p, 0.02, 0.14);
    const dx = (cx - 50) * 0.22 * lean;
    const dy = (cy - 52) * 0.22 * lean;
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
        <div className="h-2 w-36 rounded-full bg-white/60" />
        <div className="relative">
          <span className="absolute inset-0 rounded-full border border-dashed border-[#D9722B]/50" style={{ transform: 'scale(1.35)' }} />
          <button
            type="button"
            tabIndex={-1}
            className="relative rounded-full bg-[#D9722B] px-7 py-2.5 text-sm font-black text-white shadow-[0_10px_24px_rgba(217,114,43,0.45)]"
            style={{ transform: `translate(${dx}px, ${dy}px)` }}
          >
            امتلك متجرك
          </button>
        </div>
        <Cursor x={cx} y={cy} />
      </div>
    );
  },

  // 12 card-3d-tilt-glare: cursor diagonal sweep, rotateX/Y + specular beam.
  'card-3d-tilt-glare': (p) => {
    const sweep = seg(p, 0.1, 0.75) * (1 - seg(p, 0.88, 0.99));
    const rx = lerp(7, -7, sweep);
    const ry = lerp(-9, 9, sweep);
    const [cx, cy] = cursorAt(p, [[0, 18, 82], [0.75, 82, 22], [1, 18, 82]]);
    return (
      <div className="absolute inset-0 flex items-center justify-center" style={{ perspective: 700 }}>
        <div
          className="relative w-40 overflow-hidden rounded-xl bg-white p-2 shadow-2xl"
          style={{ transform: `rotateX(${rx}deg) rotateY(${ry}deg)`, transformStyle: 'preserve-3d' }}
        >
          <Img h={72} tone={TONES[2]} />
          <Lines w="60%" />
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: `radial-gradient(180px circle at ${sweep * 100}% ${100 - sweep * 100}%, rgba(255,255,255,0.5), transparent 55%)` }}
          />
        </div>
        <Cursor x={cx} y={cy} />
      </div>
    );
  },

  // 13 button-liquid-sheen: diagonal sweep every ~1.8s (twice per loop).
  'button-liquid-sheen': (p) => {
    const cycle = (p * 2) % 1;
    const x = lerp(150, -150, seg(cycle, 0.35, 0.75));
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
        <div className="h-2 w-32 rounded-full bg-white/60" />
        <button
          type="button"
          tabIndex={-1}
          className="relative overflow-hidden rounded-full bg-[#D9722B] px-8 py-2.5 text-sm font-black text-white shadow-[0_10px_24px_rgba(217,114,43,0.45)]"
        >
          اطلب الآن
          <span
            className="absolute inset-y-[-40%] w-1/2"
            style={{
              left: `${x}%`,
              background: 'linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.65) 50%, transparent 70%)',
              transform: 'skewX(-20deg)',
            }}
          />
        </button>
        <div className="h-1.5 w-20 rounded-full bg-white/25" />
      </div>
    );
  },

  // 14 hero-depth-parallax: background moves 0.45x, text 1x.
  'hero-depth-parallax': (p) => {
    const s = seg(p, 0.05, 0.7) * (1 - seg(p, 0.88, 1));
    return (
      <div className="absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-[-18%_0]"
          style={{
            transform: `translateY(${-s * 34 * 0.45}px) scale(1.08)`,
            background: 'linear-gradient(160deg,#3d4a63 0%,#1c2536 55%,#0f1115 100%)',
          }}
        >
          <div className="absolute left-[16%] top-[22%] h-16 w-16 rounded-full bg-[#D9722B]/35 blur-md" />
          <div className="absolute bottom-[18%] right-[14%] h-20 w-20 rounded-full bg-white/30 blur-lg" />
        </div>
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center"
          style={{ transform: `translateY(${-s * 34}px)` }}
        >
          <span className="text-lg font-black text-white drop-shadow">متجرك الإلكتروني</span>
          <span className="h-1.5 w-24 rounded-full bg-white/50" />
          <span className="mt-1 rounded-full bg-[#D9722B] px-5 py-1.5 text-[11px] font-black text-white">تسوّق الآن</span>
        </div>
        <span className="absolute bottom-2 left-2.5 rounded bg-black/55 px-1.5 py-0.5 text-[11px] font-bold text-white/85">bg 0.45x · text 1x</span>
      </div>
    );
  },

  // 15 masked-headline-reveal: two lines rise from clip masks.
  'masked-headline-reveal': (p) => {
    const l1 = seg(p, 0.1, 0.42);
    const l2 = seg(p, 0.3, 0.62);
    const out = 1 - seg(p, 0.9, 1);
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center" style={{ opacity: out }}>
        {[
          { text: 'متجرك الإلكتروني', t: l1 },
          { text: 'بشكل احترافي', t: l2 },
        ].map(({ text, t }) => (
          <div key={text} className="overflow-hidden py-0.5">
            <div
              className="text-[21px] font-black leading-tight text-white"
              style={{ transform: `translateY(${(1 - t) * 110}%)` }}
            >
              {text}
            </div>
          </div>
        ))}
        <span
          className="mt-2 h-1 rounded-full bg-[#D9722B]"
          style={{ width: `${seg(p, 0.55, 0.8) * 72}px` }}
        />
      </div>
    );
  },

  // 16 ambient-spotlight-glow: cursor across 2x2 dark bento, orange radial follows.
  'ambient-spotlight-glow': (p) => {
    const [cx, cy] = cursorAt(p, [[0, 24, 30], [0.28, 76, 30], [0.52, 76, 74], [0.76, 24, 74], [1, 24, 30]]);
    return (
      <div className="absolute inset-0 p-4 pt-6">
        <div className="grid h-full grid-cols-2 gap-2" dir="rtl">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
              <div className="h-1.5 w-3/5 rounded-full bg-white/50" />
              <div className="mt-1.5 h-1.5 w-2/5 rounded-full bg-white/25" />
            </div>
          ))}
        </div>
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: `radial-gradient(150px circle at ${cx}% ${cy}%, rgba(217,114,43,0.42), transparent 65%)` }}
        />
        <Cursor x={cx} y={cy} />
      </div>
    );
  },

  // 17 infinite-smooth-marquee: dual ribbons, opposite directions.
  'infinite-smooth-marquee': (p) => {
    const text = 'شحن مجاني • خصم 15% • الدفع عند الاستلام • ';
    const off = (p * 50) % 50;
    const ribbon = (dir: 1 | -1, cls: string) => (
      <div dir="ltr" className={`overflow-hidden py-1.5 ${cls}`}>
        <div
          className="flex w-max whitespace-nowrap text-[11px] font-black"
          style={{ transform: `translateX(${dir === 1 ? -off : off - 50}%)` }}
        >
          <span>{text.repeat(3)}</span>
          <span>{text.repeat(3)}</span>
        </div>
      </div>
    );
    return (
      <div className="absolute inset-0 flex flex-col justify-center gap-2.5">
        {ribbon(1, 'bg-[#D9722B] text-white')}
        <div className="mx-auto w-36">
          <MiniCard tone={TONES[5]} imgH={40} />
        </div>
        {ribbon(-1, 'bg-white text-zinc-900')}
      </div>
    );
  },

  // 18 floating-hero-badge: خصم 25% / الأكثر مبيعاً opposing sine bob.
  'floating-hero-badge': (p) => {
    const bob = Math.sin(p * Math.PI * 4) * 6;
    return (
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="relative w-44">
          <MiniCard tone={TONES[0]} imgH={76} />
          <span
            className="absolute -top-3 right-2 rounded-full bg-[#D9722B] px-2.5 py-1 text-[11px] font-black text-white shadow-lg"
            style={{ transform: `translateY(${bob}px) rotate(-4deg)` }}
          >
            خصم 25%
          </span>
          <span
            className="absolute -bottom-3 left-2 rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-black text-white shadow-lg"
            style={{ transform: `translateY(${-bob}px) rotate(3deg)` }}
          >
            الأكثر مبيعاً
          </span>
        </div>
      </div>
    );
  },

  // 19 add-to-cart-spark: click أضف للسلة, 8 orange sparks + check morph.
  'add-to-cart-spark': (p) => {
    const clickAt = 0.4;
    const burst = clamp01((p - clickAt) / 0.3);
    const done = p >= clickAt && p < 0.88;
    const [cx, cy] = cursorAt(p, [[0, 15, 85], [0.36, 50, 64], [0.8, 50, 64], [1, 15, 85]]);
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
        <div className="w-36">
          <MiniCard tone={TONES[1]} imgH={46} />
        </div>
        <div className="relative">
          <button
            type="button"
            tabIndex={-1}
            className={`rounded-full px-6 py-2 text-xs font-black text-white shadow-lg transition-colors duration-200 ${done ? 'bg-emerald-500' : 'bg-[#D9722B]'}`}
            style={{ transform: `scale(${pressedAt(p, [clickAt]) ? 0.94 : 1})` }}
          >
            {done ? <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5" strokeWidth={2.2} /> تمت الإضافة</span> : '+ أضف للسلة'}
          </button>
          {burst > 0 && burst < 1 &&
            Array.from({ length: 8 }).map((_, i) => {
              const a = (i / 8) * Math.PI * 2;
              const d = burst * 46;
              return (
                <span
                  key={i}
                  className="absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full bg-[#D9722B]"
                  style={{
                    transform: `translate(${Math.cos(a) * d - 3}px, ${Math.sin(a) * d - 3 - burst * 8}px) scale(${1 - burst * 0.7})`,
                    opacity: 1 - burst,
                  }}
                />
              );
            })}
        </div>
        <Cursor x={cx} y={cy} press={pressedAt(p, [clickAt])} />
      </div>
    );
  },

  // 20 section-blur-focus: blur 10 scale .94 -> blur 0 scale 1.
  'section-blur-focus': (p) => {
    const t = seg(p, 0.12, 0.55) * (1 - seg(p, 0.9, 1));
    return (
      <div className="absolute inset-0 flex items-center justify-center px-6">
        <div
          className="w-full rounded-2xl bg-white p-3 shadow-2xl"
          style={{ filter: `blur(${(1 - t) * 10}px)`, transform: `scale(${0.94 + t * 0.06})`, opacity: 0.35 + t * 0.65 }}
        >
          <Img h={62} tone={TONES[3]} />
          <div className="mt-2.5 h-2 w-3/5 rounded-full bg-zinc-300" />
          <div className="mt-1.5 h-2 w-2/5 rounded-full bg-[#D9722B]/80" />
          <div className="mt-3 rounded-full bg-zinc-900 py-1.5 text-center text-[11px] font-black text-white">اطلب الآن</div>
        </div>
      </div>
    );
  },
  // 21 bento-border-beam: beam travels bento card borders.
  'bento-border-beam': (p) => {
    const angle = p * 360;
    const beam = (i: number): React.CSSProperties => ({
      position: 'absolute', inset: 0, borderRadius: 12, padding: 2, pointerEvents: 'none',
      background: `conic-gradient(from ${angle + i * 90}deg, transparent 0 70%, #D9722B 86%, #fff 92%, transparent 100%)`,
      WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
      WebkitMaskComposite: 'xor', maskComposite: 'exclude',
    } as React.CSSProperties);
    return (
      <div className="absolute inset-0 grid grid-cols-3 gap-2 p-4 pt-6" dir="rtl">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={`relative rounded-xl bg-white p-1.5 shadow-lg ${i === 0 ? 'col-span-2' : ''}`}>
            <Img h={i === 0 ? 52 : 38} tone={TONES[i]} />
            <Lines />
            <span style={beam(i)} />
          </div>
        ))}
      </div>
    );
  },

  // 22 kinetic-scroll-skew: page scrolls fast, cards skew then settle.
  'kinetic-scroll-skew': (p) => {
    const scroll = seg(p, 0.08, 0.62) * (1 - seg(p, 0.86, 1));
    const skew = Math.sin(clamp01((p - 0.08) / 0.54) * Math.PI) * -3.2 * (p < 0.86 ? 1 : 0);
    return (
      <div className="absolute inset-0 overflow-hidden p-4 pt-6">
        <div className="grid grid-cols-3 gap-2" dir="rtl" style={{ transform: `translateY(${-scroll * 44}px) skewY(${skew}deg)` }}>
          {[0, 1, 2, 3, 4, 5].map((i) => <MiniCard key={i} tone={TONES[i]} imgH={36} />)}
        </div>
        <span className="absolute bottom-2.5 left-3 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-black text-white">skew {skew.toFixed(1)}°</span>
      </div>
    );
  },

  // 23 clip-path-image-wipe: images wipe-reveal left-to-right stagger.
  'clip-path-image-wipe': (p) => (
    <div className="absolute inset-0 grid grid-cols-3 gap-2 p-4 pt-7" dir="rtl">
      {[0, 1, 2].map((i) => {
        const t = seg(p, 0.1 + i * 0.16, 0.5 + i * 0.16) * (1 - seg(p, 0.93, 1));
        return (
          <div key={i} className="rounded-xl bg-white p-1.5 shadow-lg">
            <div style={{ clipPath: `inset(0 ${(1 - t) * 100}% 0 0)`, transform: `scale(${1.1 - t * 0.1})` }}>
              <Img h={62} tone={TONES[i + 1]} />
            </div>
            <Lines />
          </div>
        );
      })}
    </div>
  ),

  // 24 split-word-blur-reveal: words unblur one by one.
  'split-word-blur-reveal': (p) => {
    const words = ['متجرك', 'الإلكتروني', 'بشكل', 'احترافي', 'تمامًا'];
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="flex flex-wrap justify-center gap-x-2.5" dir="rtl">
          {words.map((w, i) => {
            const t = seg(p, 0.08 + i * 0.13, 0.38 + i * 0.13) * (1 - seg(p, 0.93, 1));
            return (
              <span key={w} className="text-[21px] font-black text-white" style={{ opacity: t, filter: `blur(${(1 - t) * 9}px)`, transform: `translateY(${(1 - t) * 12}px)` }}>
                {w}
              </span>
            );
          })}
        </div>
        <span className="h-1 rounded-full bg-[#D9722B]" style={{ width: `${seg(p, 0.6, 0.85) * 76}px` }} />
      </div>
    );
  },

  // 25 ambient-mesh-aurora (FIX5 vivid): 3 saturated orbs
  // #F97316 / #F59E0B / #8B5CF6->#38BDF8, blur 22, opacity 0.72,
  // figure-8 drift behind a dark glass hero card — unmissable at
  // reel size (the old /50 blur-3xl blobs washed out to grey).
  'ambient-mesh-aurora': (p) => {
    const t = p * Math.PI * 2;
    const fx = Math.sin(t) * 34;
    const fy = Math.sin(t * 2) * 14; // figure-8 (lemniscate) path
    const orbs = [
      { bg: '#F97316', left: '2%', top: '-12%', x: fx, y: fy },
      { bg: '#F59E0B', left: '58%', top: '6%', x: -fx * 0.8, y: -fy },
      { bg: 'linear-gradient(135deg,#8B5CF6,#38BDF8)', left: '30%', top: '52%', x: fx * 0.6, y: fy * 1.2 },
    ];
    return (
      <div className="absolute inset-0 overflow-hidden bg-[#0B0B10]" data-aurora-reel="">
        {orbs.map((o, i) => (
          <div
            key={i}
            className="absolute h-40 w-40 rounded-full"
            style={{
              left: o.left,
              top: o.top,
              background: o.bg,
              opacity: 0.72,
              filter: 'blur(22px)',
              transform: `translate(${o.x}px, ${o.y}px)`,
            }}
          />
        ))}
        <div className="relative flex h-full items-center justify-center p-5" dir="rtl">
          <div className="w-full max-w-[240px] rounded-3xl border border-white/25 bg-black/45 p-4 text-center shadow-2xl backdrop-blur-md">
            <p className="text-[15px] font-black text-white">واجهة متجرك</p>
            <p className="mt-1 text-[11px] font-bold text-white/85">هالة ضوئية حيّة خلف المحتوى</p>
            <div className="mx-auto mt-3 w-fit rounded-full bg-[#F97316] px-4 py-1.5 text-[11px] font-black text-white shadow-[0_0_24px_rgba(249,115,22,0.8)]">
              تسوّق الآن
            </div>
          </div>
        </div>
      </div>
    );
  },

  // 26 elastic-cart-drawer: sheet springs up with overshoot.
  'elastic-cart-drawer': (p) => {
    const t = seg(p, 0.12, 0.5);
    const overshoot = Math.sin(clamp01((p - 0.12) / 0.5) * Math.PI) * (p < 0.62 ? 1 : 0);
    const y = (1 - t) * 130 - overshoot * 9;
    const out = seg(p, 0.86, 1) * 130;
    const [cx, cy] = cursorAt(p, [[0, 20, 84], [0.1, 50, 74], [0.8, 50, 74], [1, 20, 84]]);
    return (
      <div className="absolute inset-0 overflow-hidden">
        <div className="grid grid-cols-3 gap-2 p-4 pt-6 opacity-70" dir="rtl">
          {[0, 1, 2].map((i) => <MiniCard key={i} tone={TONES[i]} imgH={38} />)}
        </div>
        <div className="absolute inset-x-3 bottom-0 rounded-t-3xl bg-white p-3 pb-4 shadow-2xl" style={{ transform: `translateY(${y + out}px) scale(${1 + overshoot * 0.012})`, transformOrigin: '50% 100%' }}>
          <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-zinc-300" />
          <p className="text-[11px] font-black text-zinc-900" dir="rtl">سلة مشترياتك (2)</p>
          <div className="mt-2 space-y-1.5">
            {[0, 1].map((i) => (
              <div key={i} className="flex items-center gap-2" dir="rtl">
                <div className="h-7 w-7 rounded-md" style={{ background: TONES[i] }} />
                <div className="h-1.5 flex-1 rounded-full bg-zinc-200" />
                <span className="text-[11px] font-black text-[#D9722B]">{i ? '499' : '899'} ج.م</span>
              </div>
            ))}
          </div>
          <div className="mt-2.5 rounded-full bg-[#D9722B] py-1.5 text-center text-[11px] font-black text-white">إتمام الطلب</div>
        </div>
        <Cursor x={cx} y={cy} press={pressedAt(p, [0.12])} />
      </div>
    );
  },

  // 27 hover-product-angle-swap: cursor hover crossfades to second angle.
  'hover-product-angle-swap': (p) => {
    const swap = seg(p, 0.32, 0.58) * (1 - seg(p, 0.85, 0.98));
    const [cx, cy] = cursorAt(p, [[0, 12, 84], [0.3, 50, 44], [0.84, 50, 44], [1, 12, 84]]);
    return (
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="relative w-40 overflow-hidden rounded-xl bg-white p-2 shadow-2xl">
          <Img h={80} tone={TONES[1]} />
          <div className="absolute inset-2" style={{ opacity: swap, transform: `scale(${1.14 - swap * 0.1}) rotate(${-2 + swap * 2}deg)`, filter: 'saturate(1.25) contrast(1.08)' }}>
            <Img h={80} tone="linear-gradient(135deg,#7a4a21,#3a2210)" />
          </div>
          <span className="absolute end-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-black text-white">{swap > 0.5 ? 'زاوية 2' : 'زاوية 1'}</span>
          <Lines w="60%" />
        </div>
        <Cursor x={cx} y={cy} />
      </div>
    );
  },

  // 28 price-number-roll: total counts 899 -> 1,398 with rolling digits.
  'price-number-roll': (p) => {
    const t = seg(p, 0.3, 0.72);
    const value = Math.round(899 + (1398 - 899) * t);
    const qty = p < 0.3 ? 1 : 2;
    const [cx, cy] = cursorAt(p, [[0, 16, 84], [0.28, 62, 66], [0.85, 62, 66], [1, 16, 84]]);
    return (
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="w-48 rounded-2xl bg-white p-3 shadow-2xl" dir="rtl">
          <div className="flex items-center gap-2">
            <div className="h-10 w-10 rounded-lg" style={{ background: TONES[4] }} />
            <div className="flex-1 space-y-1.5"><div className="h-2 w-3/4 rounded-full bg-zinc-300" /><div className="h-2 w-1/2 rounded-full bg-zinc-200" /></div>
            <span className="flex items-center gap-1.5 text-xs font-black text-zinc-800">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#D9722B] text-white">+</span>{qty}
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-dashed border-zinc-200 pt-2.5">
            <span className="text-[11px] font-black text-zinc-500">الإجمالي</span>
            <span className="text-lg font-black tabular-nums text-[#D9722B]" style={{ transform: `translateY(${t > 0 && t < 1 ? Math.sin(t * Math.PI) * -3 : 0}px)`, display: 'inline-block' }}>
              {formatCurrencyEGP(value)}
            </span>
          </div>
        </div>
        <Cursor x={cx} y={cy} press={pressedAt(p, [0.3])} />
      </div>
    );
  },

  // 29 checkout-celebration-burst: success check + confetti explosion.
  'checkout-celebration-burst': (p) => {
    const burst = clamp01((p - 0.34) / 0.5);
    const check = seg(p, 0.2, 0.42);
    const colors = ['#D9722B', '#16a34a', '#f5b301', '#7c5cff', '#22c3aa'];
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 overflow-hidden">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow-[0_12px_30px_rgba(22,163,74,0.5)]" style={{ transform: `scale(${0.4 + check * 0.6})`, opacity: check }}>
          <Check className="h-7 w-7" strokeWidth={2.4} />
        </span>
        <p className="text-sm font-black text-white" style={{ opacity: check }}>تم استلام طلبك بنجاح</p>
        <p className="text-[11px] font-bold text-white/85" style={{ opacity: check }}>رقم الطلب SK-1042</p>
        {burst > 0 && burst < 1 && Array.from({ length: 30 }).map((_, i) => {
          const a = (i / 30) * Math.PI * 2;
          const d = burst * (70 + (i % 5) * 16);
          return (
            <span key={i} className="absolute left-1/2 top-[38%] h-[11px] w-[7px] rounded-[2px]"
              style={{ background: colors[i % colors.length], opacity: 1 - burst, transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d * 0.72 + burst * burst * 90}px) rotate(${burst * (360 + i * 37)}deg)` }} />
          );
        })}
      </div>
    );
  },

  // 30 adaptive-accent-backdrop: glow travels sections, hue shifts.
  'adaptive-accent-backdrop': (p) => {
    const s = seg(p, 0.06, 0.88);
    return (
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute inset-0" style={{
          background: `radial-gradient(300px circle at 82% ${10 + s * 68}%, rgba(217,114,43,0.42), transparent 65%), radial-gradient(260px circle at 12% ${34 + s * 52}%, rgba(124,92,255,0.3), transparent 65%)`,
          filter: `hue-rotate(${s * 46 - 23}deg)`,
        }} />
        <div className="relative space-y-2.5 p-4 pt-6" style={{ transform: `translateY(${-s * 56}px)` }}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-white/15 bg-white/[0.06] p-2.5 backdrop-blur-sm">
              <div className="h-2 w-2/5 rounded-full bg-white/70" />
              <div className="mt-2 grid grid-cols-3 gap-2" dir="rtl">
                {[0, 1, 2].map((j) => <MiniCard key={j} tone={TONES[(i + j) % TONES.length]} imgH={30} />)}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  },
};

// ---- player shell ----------------------------------------------------------
export interface EffectDemoPlayerProps {
  effectId: MotionEffectId;
  active: boolean;
  onClose: () => void;
  onNext: () => void;
  onToggleActive: () => void;
  t: TFunction;
}

export const EffectDemoPlayer: React.FC<EffectDemoPlayerProps> = ({
  effectId,
  active,
  onClose,
  onNext,
  onToggleActive,
  t,
}) => {
  const def = MOTION_EFFECTS.find((fx) => fx.id === effectId) ?? MOTION_EFFECTS[0];
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState(!reduced);
  const [phase, setPhase] = useState(reduced ? 0.55 : 0);
  const startRef = useRef<number | null>(null);
  const phaseRef = useRef(phase);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Restart the loop from 0 whenever the demo swaps.
  useEffect(() => {
    startRef.current = null;
    phaseRef.current = reduced ? 0.55 : 0;
    setPhase(phaseRef.current);
    setPlaying(!reduced);
  }, [effectId, reduced]);

  useEffect(() => {
    if (!playing || def.demoVideoUrl) return;
    let raf = 0;
    const tick = (now: number) => {
      if (startRef.current === null) {
        startRef.current = now - phaseRef.current * DEMO_LOOP_MS;
      }
      const p = ((now - startRef.current) % DEMO_LOOP_MS) / DEMO_LOOP_MS;
      phaseRef.current = p;
      setPhase(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      startRef.current = null;
    };
  }, [playing, def.demoVideoUrl, effectId]);

  const replay = () => {
    startRef.current = null;
    phaseRef.current = 0;
    setPhase(0);
    setPlaying(true);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      void videoRef.current.play();
    }
  };

  const togglePlay = () => {
    if (def.demoVideoUrl && videoRef.current) {
      if (playing) videoRef.current.pause();
      else void videoRef.current.play();
    }
    setPlaying((v) => !v);
  };

  const choreo = CHOREOS[def.id];

  return (
    <>
      {/* Mobile backdrop (desktop player floats, no backdrop) */}
      <div
        data-fx-demo-backdrop
        className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <motion.div
        data-fx-demo-player={def.id}
        role="dialog"
        aria-label={t(`motion.fx.${def.id}.name`)}
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.97 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="fixed z-50 w-[320px] overflow-hidden rounded-2xl border-2 border-black/70 bg-[#171A21] text-white shadow-[0_24px_60px_rgba(0,0,0,0.5)] max-lg:inset-0 max-lg:m-auto max-lg:h-fit max-lg:w-[calc(100vw-32px)] max-lg:max-w-[360px] lg:bottom-6 lg:end-[276px]"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={def.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            {/* Header */}
            <div className="flex items-center gap-2 px-3.5 pb-2 pt-3">
              <p className="min-w-0 flex-1 truncate text-[13px] font-black">
                {t(`motion.fx.${def.id}.name`)}
              </p>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-black ${
                  def.group === 'premium' ? 'bg-[#141517] text-white' : def.group === 'signature' ? 'bg-[#D9722B] text-white' : 'bg-white/12 text-white/85'
                }`}
              >
                {def.group === 'standard' ? t('motion.demo.standard') : (
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                    {t(def.group === 'premium' ? 'motion.demo.premium' : 'motion.demo.signature')}
                  </span>
                )}
              </span>
              <button
                type="button"
                data-fx-demo-close
                onClick={onClose}
                aria-label={t('motion.demo.close')}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-black hover:bg-white/20"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>

            {/* Cinema stage */}
            <div className="px-3">
              <div
                data-fx-demo-stage
                className="relative aspect-[16/10] overflow-hidden rounded-xl bg-[#0F1115]"
                dir="rtl"
              >
                {def.demoVideoUrl ? (
                  <video
                    ref={videoRef}
                    src={def.demoVideoUrl}
                    autoPlay={!reduced}
                    muted
                    loop
                    playsInline
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  choreo(phase)
                )}
                <span className="absolute left-2 top-2 z-40 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-black tracking-wider text-white/90">
                  LOOP • HD
                </span>
                {/* Controls */}
                <div className="absolute bottom-2.5 inset-x-2.5 z-40 flex items-center justify-between">
                  <button
                    type="button"
                    data-fx-demo-playpause
                    onClick={togglePlay}
                    className="rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-black text-white backdrop-blur hover:bg-black/80"
                  >
                    {playing ? <span className="inline-flex items-center gap-1"><Pause className="h-3 w-3" strokeWidth={1.75} />{t('motion.demo.pause')}</span> : <span className="inline-flex items-center gap-1"><Play className="h-3 w-3" strokeWidth={1.75} />{t('motion.demo.play')}</span>}
                  </button>
                  <button
                    type="button"
                    data-fx-demo-replay
                    onClick={replay}
                    className="rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-black text-white backdrop-blur hover:bg-black/80"
                  >
                    <span className="inline-flex items-center gap-1"><RotateCcw className="h-3 w-3" strokeWidth={1.75} />{t('motion.demo.replay')}</span>
                  </button>
                </div>
                {/* Looping progress */}
                <div className="absolute inset-x-0 bottom-0 z-40 h-[3px] bg-white/12">
                  <div
                    data-fx-demo-progress
                    className="h-full bg-[#D9722B]"
                    style={{ width: `${(def.demoVideoUrl ? 0 : phase) * 100}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Caption */}
            <p className="px-3.5 pt-2.5 text-[11.5px] font-bold leading-relaxed text-white/75">
              {t(`motion.fx.${def.id}.caption`)}
            </p>

            {/* Footer */}
            <div className="flex items-center gap-2 px-3.5 pb-3.5 pt-2.5">
              <button
                type="button"
                data-fx-demo-activate
                aria-pressed={active}
                onClick={onToggleActive}
                className={`flex-1 rounded-full py-2 text-xs font-black transition-colors ${
                  active
                    ? 'bg-emerald-500 text-white'
                    : 'bg-[#D9722B] text-white hover:bg-[#c4641f]'
                }`}
              >
                {active ? <span className="inline-flex items-center justify-center gap-1"><Check className="h-3.5 w-3.5" strokeWidth={2} />{t('motion.demo.active')}</span> : `+ ${t('motion.demo.activate')}`}
              </button>
              <button
                type="button"
                data-fx-demo-next
                onClick={onNext}
                className="shrink-0 rounded-full bg-white/10 px-3.5 py-2 text-xs font-black text-white hover:bg-white/20"
              >
                <span className="inline-flex items-center gap-1">{t('motion.demo.next')}<ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} /></span>
              </button>
            </div>
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </>
  );
};
