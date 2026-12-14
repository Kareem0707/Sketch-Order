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
// Module 5 mobile card focus: with `mobileCardFocus`, below 768px the
// entrance becomes scale 0.96 -> 1, y 20 -> 0, opacity 0.6 -> 1 (no
// tilt — a tilted tall card reads as broken on a phone). Desktop
// keeps the sheet settle. With `mobileOnly` too, desktop renders a
// plain div (showcase/feature cards had no desktop reveal; steps and
// pricing keep theirs).
//
// Motion: `m` from motion/react-m; App provides LazyMotion +
// MotionConfig reducedMotion="user". Transform/opacity only.
import React, { useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { div as MDiv } from 'motion/react-m';

interface DraftingSheetRevealProps {
  children: React.ReactNode;
  /** Stagger delay in seconds (steps/pricing use index * 0.07). */
  delay?: number;
  /** Starting tilt in degrees (steps/pricing alternate ±1.2). */
  rotateFrom?: number;
  /** Module 5: <768px entrance is card focus (0.96/20/0.6), no tilt. */
  mobileCardFocus?: boolean;
  /** With mobileCardFocus: no reveal at all at >=768px. */
  mobileOnly?: boolean;
  className?: string;
}

const MOBILE_QUERY = '(max-width: 767px)';

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia(MOBILE_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isMobile;
}

export const DraftingSheetReveal: React.FC<DraftingSheetRevealProps> = ({
  children,
  delay = 0,
  rotateFrom = 0,
  mobileCardFocus = false,
  mobileOnly = false,
  className = '',
}) => {
  const reduce = useReducedMotion();
  const isMobile = useIsMobile();
  const cardFocus = mobileCardFocus && isMobile;

  if (reduce || (mobileOnly && !isMobile)) {
    return <div className={className}>{children}</div>;
  }

  return (
    <MDiv
      className={className}
      data-card-focus={cardFocus || undefined}
      initial={
        cardFocus
          ? { y: 20, scale: 0.96, opacity: 0.6, rotate: 0 }
          : { y: 28, scale: 0.98, opacity: 0.35, rotate: rotateFrom }
      }
      whileInView={{ y: 0, scale: 1, opacity: 1, rotate: 0 }}
      viewport={{ amount: cardFocus ? 0.18 : 0.08, once: true }}
      transition={{
        type: 'spring',
        stiffness: 170,
        damping: 24,
        mass: 0.7,
        delay: cardFocus ? 0 : delay,
      }}
    >
      {children}
    </MDiv>
  );
};

export default DraftingSheetReveal;
