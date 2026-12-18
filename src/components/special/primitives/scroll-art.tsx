// Scroll-drawn SVG seam + velocity marquee (Phase 2).
// Seam: stroke-dashoffset from scroll progress (transform/opacity
// class of work; no layout). Marquee: CSS loop whose duration and
// tilt react to scroll velocity via rAF-written CSS vars; static
// under prefers-reduced-motion.
import React, { useEffect, useRef } from 'react';
import './special-primitives.css';
import { usePrefersReducedMotion, useScrollProgress, useScrollVelocity } from './hooks';

/** Luminous vein that draws itself as its section scrolls through
 *  the viewport (Chrono/Kintsugi seam). S-curve or straight. */
export const ScrollDrawnSeam: React.FC<{
  curve?: 's' | 'straight';
  height?: number;
  className?: string;
}> = ({ curve = 's', height = 420, className }) => {
  const ref = useRef<HTMLDivElement>(null);
  const progress = useScrollProgress(ref);
  const reduced = usePrefersReducedMotion();
  const drawn = reduced ? 1 : progress;
  const d =
    curve === 's'
      ? 'M50,0 C85,90 15,180 50,270 C78,340 30,390 50,420'
      : 'M50,0 L50,420';
  return (
    <div
      ref={ref}
      data-special-seam
      aria-hidden="true"
      className={`sp-root ${className ?? ''}`}
      style={{ height, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}
    >
      <svg viewBox="0 0 100 420" preserveAspectRatio="none" style={{ height: '100%', width: 100, overflow: 'visible' }}>
        <path d={d} fill="none" stroke="var(--sp-hairline)" strokeWidth="1" />
        <path
          d={d}
          fill="none"
          stroke="var(--sp-accent-text)"
          strokeWidth="1.6"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={100}
          strokeDashoffset={100 - drawn * 100}
          style={{ filter: 'drop-shadow(0 0 6px var(--sp-glow))' }}
        />
        <circle
          cx="50"
          cy={drawn * 420}
          r="3.5"
          fill="var(--sp-accent-strong)"
          opacity={drawn > 0 && drawn < 1 ? 1 : 0}
        />
      </svg>
    </div>
  );
};

export const VelocityMarquee: React.FC<{
  children: React.ReactNode;
  baseDuration?: number;
  className?: string;
}> = ({ children, baseDuration = 28, className }) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const velocity = useScrollVelocity();
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    let lastDuration = baseDuration;
    let lastWrite = 0;
    const tick = (now: number) => {
      const el = trackRef.current;
      if (el) {
        const v = Math.min(60, Math.abs(velocity.current));
        const duration = Math.max(6, baseDuration - v * 0.45);
        // Writing animation-duration every frame rescales progress
        // and the sentence visibly jumps/glitches. Only step it in
        // coarse, throttled increments.
        if (Math.abs(duration - lastDuration) >= 2 && now - lastWrite > 300) {
          lastDuration = duration;
          lastWrite = now;
          el.style.setProperty('--sp-marquee-duration', `${duration}s`);
        }
        el.style.transform = `rotate(${Math.max(-2.4, Math.min(2.4, velocity.current * 0.05))}deg)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [baseDuration, reduced, velocity]);

  return (
    <div
      data-special-marquee
      aria-hidden="true"
      className={`sp-root ${className ?? ''}`}
      style={{ overflow: 'hidden', paddingBlock: 10 }}
    >
      <div ref={trackRef}>
        <div className="sp-marquee-track">
        {[0, 1].map((copy) => (
          <div key={copy} style={{ display: 'flex', flexShrink: 0 }}>
            {children}
          </div>
        ))}
        </div>
      </div>
    </div>
  );
};
