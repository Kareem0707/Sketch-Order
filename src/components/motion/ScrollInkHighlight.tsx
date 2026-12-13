// Sketch Order — ScrollInkHighlight (Modules 4+5, living drafting pen).
//
// Hand-drawn orange ink stroke under a headline phrase, three modes:
//  - "mount": double-stroke draws itself on mount (0.4s -> 0.9s) — hero
//    "متجرك مرسوم بقلمك".
//  - "scrub": swoosh scrubbed by scroll (useScroll target, offset
//    ["start 85%", "center 55%"]); scrolling back up erases it —
//    "بجرّة قلم واحدة!".
//  - "loop":  scrubbed stroke that loops back on itself — pricing
//    "يناسب حجم شغلك".
//
// Motion: minimal `m` components from motion/react-m (repo convention,
// see footer/DraftingSeamDivider); the landing page provides
// <LazyMotion features={domAnimation}> + <MotionConfig
// reducedMotion="user"> in App. Reduced motion: static stroke at
// pathLength 1. Only pathLength animates (GPU-friendly).
import React, { useRef } from 'react';
import { useReducedMotion, useScroll, type MotionValue } from 'motion/react';
import { path as MPath } from 'motion/react-m';

export type ScrollInkVariant = 'mount' | 'scrub' | 'loop';

interface ScrollInkHighlightProps {
  children: React.ReactNode;
  variant?: ScrollInkVariant;
  className?: string;
}

// Wavy hand stroke, drawn right-to-left feel via preserveAspectRatio
// "none" stretching to the phrase width.
const SWOOSH = 'M2 8 C 18 3, 34 11, 50 7 S 82 3, 98 7';
// Loop: stroke runs under the phrase then curls back in a small loop.
const LOOP =
  'M2 9 C 20 4, 40 11, 58 7 C 72 4, 84 4, 88 7 C 91 9.5, 87 12, 83 10.5 C 80 9.4, 82 6, 86 6.4 L 98 7';

export const ScrollInkHighlight: React.FC<ScrollInkHighlightProps> = ({
  children,
  variant = 'scrub',
  className = '',
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 85%', 'center 55%'],
  });

  const scrubbed: MotionValue<number> | number = reduce ? 1 : scrollYProgress;

  return (
    <span ref={ref} className={`relative inline-block ${className}`}>
      {children}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-1 start-0 h-[0.32em] w-full overflow-visible text-[#F97316]"
        viewBox="0 0 100 14"
        preserveAspectRatio="none"
        fill="none"
      >
        {variant === 'mount' ? (
          <>
            <MPath
              d={SWOOSH}
              stroke="currentColor"
              strokeWidth={3}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              initial={{ pathLength: reduce ? 1 : 0 }}
              animate={{ pathLength: 1 }}
              transition={
                reduce
                  ? { duration: 0 }
                  : { delay: 0.4, duration: 0.5, ease: [0.22, 1, 0.36, 1] }
              }
            />
            {/* Second, thinner pass — the pen goes over the line again. */}
            <MPath
              d="M4 11 C 22 7, 40 13, 58 10 S 84 7, 96 10"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              opacity={0.55}
              vectorEffect="non-scaling-stroke"
              initial={{ pathLength: reduce ? 1 : 0 }}
              animate={{ pathLength: 1 }}
              transition={
                reduce
                  ? { duration: 0 }
                  : { delay: 0.62, duration: 0.28, ease: [0.22, 1, 0.36, 1] }
              }
            />
          </>
        ) : (
          <MPath
            d={variant === 'loop' ? LOOP : SWOOSH}
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            style={{ pathLength: scrubbed }}
          />
        )}
      </svg>
    </span>
  );
};

export default ScrollInkHighlight;
