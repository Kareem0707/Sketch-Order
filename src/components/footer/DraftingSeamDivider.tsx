// Sketch Order — DraftingSeamDivider (Phase 4, signature footer system).
//
// The "architectural drafting stamp" seam: a 1px top hairline with two
// 9x9 SVG crosshairs at the logical start/end edges (opacity 0.45) and
// an optional centered 64px hand-drawn ink micro-wave that draws itself
// (motion pathLength 0 -> 1) once in viewport.
//
// Motion: minimal `m` components from motion/react-m; they pick up their
// animation features from the nearest <LazyMotion> — SketchSignatureFooter
// provides LazyMotion + MotionConfig reducedMotion="user" at its root.
// Rendered standalone (no LazyMotion ancestor) the seam degrades
// gracefully to a static hairline + crosshairs.
import { path as MPath, svg as MSvg } from 'motion/react-m';

export interface DraftingSeamDividerProps {
  /** Draw the centered 64px ink micro-wave once in viewport. Default true. */
  animateWave?: boolean;
  className?: string;
}

// Hand-drawn wobble: three uneven humps, deliberately not a perfect sine.
const WAVE_PATH = 'M2 7 C 9 2.5, 15 11.5, 22 7 S 35 2.5, 42 7 S 55 11, 62 6';

function Crosshair({ className }: { className?: string }) {
  return (
    <svg
      width="9"
      height="9"
      viewBox="0 0 9 9"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M4.5 0 V9 M0 4.5 H9"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.45"
      />
    </svg>
  );
}

export function DraftingSeamDivider({ animateWave = true, className }: DraftingSeamDividerProps) {
  return (
    <div
      aria-hidden="true"
      className={`relative h-px w-full ${className ?? ''}`}
      style={{ backgroundColor: 'var(--ft-border, rgba(15,23,42,0.12))' }}
    >
      {/* Crosshairs sit centred on the hairline at the logical edges. */}
      <span className="absolute start-0 top-1/2 -translate-y-1/2 text-[var(--ft-muted,rgba(17,17,17,0.6))]">
        <Crosshair className="block" />
      </span>
      <span className="absolute end-0 top-1/2 -translate-y-1/2 text-[var(--ft-muted,rgba(17,17,17,0.6))]">
        <Crosshair className="block" />
      </span>
      {animateWave && (
        <span className="absolute start-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-[var(--ft-bg,#FFFFFF)] px-2 text-[var(--ft-accent,#D9722B)]">
          <MSvg
            width="64"
            height="12"
            viewBox="0 0 64 12"
            fill="none"
            className="block"
          >
            <MPath
              d={WAVE_PATH}
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 0 }}
              whileInView={{ pathLength: 1, opacity: 1 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
            />
          </MSvg>
        </span>
      )}
    </div>
  );
}
