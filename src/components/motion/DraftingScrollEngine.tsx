// Sketch Order — DraftingScrollEngine (Modules 4+5, living drafting pen).
//
// Platform landing only. Two faces of one ink line:
//  - Desktop (xl+): a vertical blueprint spine fixed at the inline
//    start edge, vertically centred. Dashed pencil track (#141517 at
//    0.14, dash 3 4), orange #F97316 ink fill driven by
//    useSpring(scrollYProgress, {stiffness:160, damping:28, mass:0.4}),
//    a 16px pen-nib tip riding the ink front with velocity tilt
//    (-12deg scrolling down, +8deg up, via useVelocity), and 5 section
//    nodes (01 الهيرو … 05 الباقات) that pop orange as the ink passes
//    them, show a tooltip on hover, and smooth-jump on click.
//  - Below xl: a 3px ink ruler pinned under the sticky header
//    (top-[54px], z-40), scaleX from the inline-start edge (origin
//    right in RTL) with a 6px ink dot riding the front.
//
// Node positions are measured from the real section offsets, so the
// ink reaches a node exactly when its section reaches the top.
// Reduced motion: no tilt, instant jumps (the ink itself still tracks
// scroll position — it is a position indicator, not decoration).
//
// Motion: `m` from motion/react-m; App provides LazyMotion +
// MotionConfig reducedMotion="user". Transform/opacity/pathLength only.
import React, { useEffect, useRef, useState } from 'react';
import {
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react';
import { div as MDiv, path as MPath } from 'motion/react-m';

export interface DraftingNode {
  id: string;
  num: string;
  label: string;
  labelEn: string;
}

export const DRAFTING_NODES: DraftingNode[] = [
  { id: 'story-chaos', num: '01', label: 'الهيرو', labelEn: 'Hero' },
  { id: 'store-playground', num: '02', label: 'القوالب', labelEn: 'Templates' },
  { id: 'drafting-steps', num: '03', label: 'الخطوات', labelEn: 'Steps' },
  { id: 'split-simulator', num: '04', label: 'المقارنة', labelEn: 'Comparison' },
  { id: 'pricing-plans', num: '05', label: 'الباقات', labelEn: 'Plans' },
];

const TRACK_H = 360; // px, spine track height

interface DraftingScrollEngineProps {
  rtl: boolean;
}

export const DraftingScrollEngine: React.FC<DraftingScrollEngineProps> = ({
  rtl,
}) => {
  const reduce = useReducedMotion();
  const { scrollY, scrollYProgress } = useScroll();
  const ink = useSpring(scrollYProgress, {
    stiffness: 160,
    damping: 28,
    mass: 0.4,
  });

  // Pen-nib tip: rides the ink front, tilts with scroll velocity.
  const tipY = useTransform(ink, (v) => v * (TRACK_H - 16));
  const velocity = useVelocity(scrollY);
  const tiltRaw = useTransform(velocity, [-1600, 0, 1600], [8, 0, -12], {
    clamp: true,
  });
  const tilt = useSpring(tiltRaw, { stiffness: 220, damping: 22, mass: 0.4 });

  // Mobile ruler dot: x across the viewport width from the start edge.
  const [vw, setVw] = useState(() =>
    typeof window === 'undefined' ? 0 : window.innerWidth,
  );
  const dotX = useTransform(ink, (v) =>
    rtl ? -(v * Math.max(0, vw - 7)) : v * Math.max(0, vw - 7),
  );

  // Node fractions measured from real section offsets.
  const [fractions, setFractions] = useState<number[]>(() =>
    DRAFTING_NODES.map((_, i) => i / (DRAFTING_NODES.length - 1)),
  );
  const [activeCount, setActiveCount] = useState(1);
  const fractionsRef = useRef(fractions);
  fractionsRef.current = fractions;

  useEffect(() => {
    const measure = () => {
      setVw(window.innerWidth);
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      const next = DRAFTING_NODES.map((node, i) => {
        const el = document.getElementById(node.id);
        if (!el) return i / (DRAFTING_NODES.length - 1);
        const top = el.getBoundingClientRect().top + window.scrollY;
        return Math.min(1, Math.max(0, (top - 90) / max));
      });
      setFractions(next);
    };
    measure();
    const t = window.setTimeout(measure, 600);
    window.addEventListener('resize', measure);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', measure);
    };
  }, []);

  useMotionValueEvent(ink, 'change', (v) => {
    const count = fractionsRef.current.filter((f) => v >= f - 0.001).length;
    setActiveCount(Math.max(1, count));
  });

  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <>
      {/* ---- Desktop blueprint spine (xl+) ---- */}
      <div
        data-drafting-spine
        className="fixed start-4 top-1/2 z-30 hidden -translate-y-1/2 xl:flex"
        style={{ height: TRACK_H, width: 40 }}
      >
        <svg
          aria-hidden="true"
          className="absolute start-1/2 top-0 -translate-x-1/2 rtl:translate-x-1/2"
          width="6"
          height={TRACK_H}
          viewBox={`0 0 6 ${TRACK_H}`}
          fill="none"
        >
          {/* Dashed pencil track */}
          <path
            d={`M3 2 V${TRACK_H - 2}`}
            className="stroke-[#141517] dark:stroke-white"
            strokeOpacity={0.14}
            strokeWidth={2}
            strokeDasharray="3 4"
            strokeLinecap="round"
          />
          {/* Orange ink fill */}
          <MPath
            d={`M3 2 V${TRACK_H - 2}`}
            stroke="#F97316"
            strokeWidth={2.5}
            strokeLinecap="round"
            style={{ pathLength: ink }}
          />
        </svg>

        {/* Pen-nib tip riding the ink front */}
        <MDiv
          aria-hidden="true"
          data-drafting-pen
          className="absolute start-1/2 top-0 -ms-2"
          style={{ y: tipY, rotate: reduce ? 0 : tilt, width: 16, height: 16 }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path
              d="M8 15 L2.5 3.5 Q8 0.5 13.5 3.5 Z"
              fill="#F97316"
              stroke="#141517"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <circle cx="8" cy="6" r="1.6" fill="#141517" />
            <path d="M8 7.6 V13.4" stroke="#141517" strokeWidth="1.1" />
          </svg>
        </MDiv>

        {/* Section nodes */}
        {DRAFTING_NODES.map((node, i) => {
          const active = i < activeCount;
          return (
            <button
              key={node.id}
              type="button"
              data-drafting-node={node.id}
              aria-label={`${node.num} ${rtl ? node.label : node.labelEn}`}
              onClick={() => jump(node.id)}
              className="group absolute start-1/2 -ms-[13px] flex h-[26px] w-[26px] items-center justify-center after:absolute after:-inset-[9px] after:content-['']"
              style={{ top: fractions[i] * (TRACK_H - 26) }}
            >
              <span
                className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border text-[11px] font-black transition-all duration-300 ${
                  active
                    ? 'scale-110 border-[#F97316] bg-[#C2410C] text-white shadow-[0_2px_10px_rgba(249,115,22,0.45)]'
                    : 'border-[#141517]/25 bg-white/85 text-[#141517]/60 hover:border-[#F97316] hover:text-[#F97316] dark:border-white/25 dark:bg-[#1C1C1C]/85 dark:text-white/60'
                }`}
              >
                {node.num}
              </span>
              <span className="pointer-events-none absolute start-full ms-2 whitespace-nowrap rounded-md border border-[#141517]/15 bg-white px-2 py-0.5 text-[11px] font-black text-[#141517] opacity-0 shadow-md transition-opacity duration-200 group-hover:opacity-100 dark:border-white/15 dark:bg-[#262626] dark:text-white">
                {node.num} · {rtl ? node.label : node.labelEn}
              </span>
            </button>
          );
        })}
      </div>

      {/* ---- Mobile / tablet ink ruler (< xl) ---- */}
      <div
        data-drafting-ruler
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-[54px] z-40 h-[3px] lg:top-[60px] xl:hidden"
      >
        {/* Pencil track under the ink so progress reads at a glance */}
        <div className="absolute inset-0 bg-[#141517]/10 dark:bg-white/10" />
        <MDiv
          className={`absolute inset-0 bg-[#F97316] ${rtl ? 'origin-right' : 'origin-left'}`}
          style={{ scaleX: ink }}
        />
        <MDiv
          className={`absolute top-1/2 -mt-[3.5px] h-[7px] w-[7px] rounded-full border border-white/80 bg-[#F97316] shadow-[0_0_10px_rgba(249,115,22,0.9)] will-change-transform ${
            rtl ? 'right-0' : 'left-0'
          }`}
          style={{ x: dotX }}
        />
      </div>
    </>
  );
};

export default DraftingScrollEngine;
