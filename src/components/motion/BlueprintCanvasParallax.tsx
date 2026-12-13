// Sketch Order — BlueprintCanvasParallax (Modules 4+5).
//
// Secondary dot-grid blueprint layer drifting against the scroll:
// useTransform(scrollY, [0, 4000], [0, -180]), opacity 0.045,
// transform-only (GPU). Fixed, pointer-events-none, sits under the
// drafting spine (z-30) and over section backgrounds so the grid reads
// as one continuous sheet. The layer is 180px taller than the viewport
// so the -180px drift never exposes an edge. Reduced motion: frozen.
import React from 'react';
import { useReducedMotion, useScroll, useTransform } from 'motion/react';
import { div as MDiv } from 'motion/react-m';

export const BlueprintCanvasParallax: React.FC = () => {
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 4000], [0, -180]);

  return (
    <MDiv
      aria-hidden="true"
      data-drafting-parallax
      className="drafting-dotgrid pointer-events-none fixed inset-x-0 top-0 z-20 h-[calc(100vh+180px)]"
      style={{
        y: reduce ? 0 : y,
        opacity: 0.045,
        willChange: 'transform',
      }}
    />
  );
};

export default BlueprintCanvasParallax;
