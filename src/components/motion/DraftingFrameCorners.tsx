// Sketch Order — DraftingFrameCorners (Module 5 micro-interaction).
//
// Registration crosshairs (+) pinned to the four corners of a drafting
// frame (hero banner, templates panel). When the frame is active in
// view the marks rotate 45deg (duration-500) and take the ink colour;
// out of view they settle back. Reduced motion: no rotation.
import React, { useRef } from 'react';
import { useInView, useReducedMotion } from 'motion/react';

const CORNERS = [
  'top-2 start-2',
  'top-2 end-2',
  'bottom-2 start-2',
  'bottom-2 end-2',
] as const;

export const DraftingFrameCorners: React.FC = () => {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { amount: 0.25 });
  const reduce = useReducedMotion();
  const active = inView && !reduce;

  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-drafting-corners
      data-active={active ? 'true' : 'false'}
      className="pointer-events-none absolute inset-0 z-20"
    >
      {CORNERS.map((pos) => (
        <svg
          key={pos}
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          className={`absolute ${pos} transition-all duration-500 ${
            active
              ? 'rotate-45 text-[#F97316] opacity-90'
              : 'rotate-0 text-[#141517] opacity-30 dark:text-white'
          }`}
        >
          <path
            d="M7 1 V13 M1 7 H13"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="7" cy="7" r="2.4" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      ))}
    </span>
  );
};

export default DraftingFrameCorners;
