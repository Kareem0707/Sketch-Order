// Sketch Order — DraftingSheetReveal (Modules 4+5, living drafting pen).
//
// A sheet of drafting paper settles onto the board: y 28 -> 0,
// scale 0.98 -> 1, opacity 0.35 -> 1, spring, once the sheet is 8% in
// view. Steps/pricing pass a stagger delay (70ms steps) and a small
// rotate (±1.2deg -> 0) so each sheet lands at its own angle.
//
// NEVER invisible above the fold: the floor opacity is 0.35 (not 0),
// and whileInView fires immediately for anything already on screen.
// Reduced motion: renders settled, no transform.
//
// Motion: `m` from motion/react-m; App provides LazyMotion +
// MotionConfig reducedMotion="user". Transform/opacity only.
import React from 'react';
import { useReducedMotion } from 'motion/react';
import { div as MDiv } from 'motion/react-m';

interface DraftingSheetRevealProps {
  children: React.ReactNode;
  /** Stagger delay in seconds (steps/pricing use index * 0.07). */
  delay?: number;
  /** Starting tilt in degrees (steps/pricing alternate ±1.2). */
  rotateFrom?: number;
  className?: string;
}

export const DraftingSheetReveal: React.FC<DraftingSheetRevealProps> = ({
  children,
  delay = 0,
  rotateFrom = 0,
  className = '',
}) => {
  const reduce = useReducedMotion();

  if (reduce) {
    return <div className={className}>{children}</div>;
  }

  return (
    <MDiv
      className={className}
      initial={{ y: 28, scale: 0.98, opacity: 0.35, rotate: rotateFrom }}
      whileInView={{ y: 0, scale: 1, opacity: 1, rotate: 0 }}
      viewport={{ amount: 0.08, once: true }}
      transition={{
        type: 'spring',
        stiffness: 170,
        damping: 24,
        mass: 0.7,
        delay,
      }}
    >
      {children}
    </MDiv>
  );
};

export default DraftingSheetReveal;
