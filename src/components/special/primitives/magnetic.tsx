// Magnetic wrapper + 3D tilt pedestal (Phase 2).
// Fine-pointer only (matchMedia hover+pointer:fine); touch devices
// get a plain wrapper with :active tap feedback. rAF lerp spring,
// transform only, disabled under prefers-reduced-motion.
import React, { useEffect, useRef } from 'react';
import './special-primitives.css';
import { usePrefersReducedMotion } from './hooks';

function useFinePointer(): boolean {
  const ref = useRef(false);
  useEffect(() => {
    ref.current = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  }, []);
  return ref.current;
}

export const Magnetic: React.FC<{
  children: React.ReactNode;
  strength?: number;
  className?: string;
}> = ({ children, strength = 0.35, className }) => {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const fine = useFinePointer();
  const target = useRef({ x: 0, y: 0 });
  const current = useRef({ x: 0, y: 0 });
  const raf = useRef(0);

  const loop = () => {
    const el = ref.current;
    if (!el) return;
    current.current.x += (target.current.x - current.current.x) * 0.16;
    current.current.y += (target.current.y - current.current.y) * 0.16;
    el.style.transform = `translate3d(${current.current.x}px, ${current.current.y}px, 0)`;
    if (
      Math.abs(target.current.x - current.current.x) > 0.1 ||
      Math.abs(target.current.y - current.current.y) > 0.1
    ) {
      raf.current = requestAnimationFrame(loop);
    } else {
      raf.current = 0;
    }
  };
  const kick = () => {
    if (!raf.current) raf.current = requestAnimationFrame(loop);
  };

  return (
    <div
      ref={ref}
      data-special-magnetic
      className={className}
      style={{ display: 'inline-block', willChange: 'transform' }}
      onPointerMove={(e) => {
        if (reduced || !fine || e.pointerType !== 'mouse') return;
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        target.current = {
          x: (e.clientX - (r.left + r.width / 2)) * strength,
          y: (e.clientY - (r.top + r.height / 2)) * strength,
        };
        kick();
      }}
      onPointerLeave={() => {
        target.current = { x: 0, y: 0 };
        kick();
      }}
    >
      {children}
    </div>
  );
};

export const TiltPedestal: React.FC<{
  children: React.ReactNode;
  maxDeg?: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({ children, maxDeg = 9, className, style }) => {
  const ref = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const fine = useFinePointer();

  return (
    <div
      ref={ref}
      data-special-tilt
      className={`sp-root ${className ?? ''}`}
      style={{ perspective: 900, ...style }}
      onPointerMove={(e) => {
        if (reduced || !fine || e.pointerType !== 'mouse') return;
        const r = ref.current?.getBoundingClientRect();
        const inner = innerRef.current;
        if (!r || !inner) return;
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        inner.style.transform = `rotateY(${px * maxDeg * 2}deg) rotateX(${-py * maxDeg * 2}deg) translateZ(0)`;
      }}
      onPointerLeave={() => {
        if (innerRef.current)
          innerRef.current.style.transform = 'rotateY(0deg) rotateX(0deg)';
      }}
    >
      <div
        ref={innerRef}
        style={{
          transformStyle: 'preserve-3d',
          transition: reduced ? 'none' : 'transform 180ms ease-out',
          willChange: 'transform',
          filter: 'drop-shadow(0 34px 44px var(--sp-glow))',
        }}
      >
        {children}
      </div>
      {/* Pedestal shadow ellipse */}
      <div
        aria-hidden="true"
        style={{
          height: 22,
          marginInline: '12%',
          marginTop: 10,
          borderRadius: '50%',
          background:
            'radial-gradient(ellipse at center, var(--sp-glow) 0%, transparent 70%)',
          opacity: 0.7,
        }}
      />
    </div>
  );
};
