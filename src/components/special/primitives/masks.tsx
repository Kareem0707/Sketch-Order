// SVG mask wrappers (Phase 2): organic blob (Aether), cathedral
// arch + keyhole (Atelier/Chrono), carved stone (Chrono/Aether),
// capsule. clipPathUnits=objectBoundingBox so masks scale to any
// box; explicit aspect-ratio => CLS 0. Optional levitation drift
// (transform only, off under prefers-reduced-motion via CSS).
import React, { useId } from 'react';
import './special-primitives.css';

import { SmartStoreImage } from '../../storefront/SmartStoreImage';
export type SpecialMaskVariant = 'blob' | 'arch' | 'keyhole' | 'stone' | 'capsule';

const PATHS: Record<SpecialMaskVariant, string> = {
  // Morphing-look organic blob (asymmetric, no perfect ellipse).
  blob: 'M0.52,0.02 C0.78,0.00 0.99,0.20 0.98,0.46 C0.97,0.72 0.82,0.98 0.55,0.99 C0.28,1.00 0.03,0.84 0.02,0.56 C0.01,0.28 0.26,0.04 0.52,0.02 Z',
  // Cathedral arch: semicircular crown, straight legs.
  arch: 'M0.02,1 L0.02,0.34 C0.02,0.15 0.23,0.01 0.50,0.01 C0.77,0.01 0.98,0.15 0.98,0.34 L0.98,1 Z',
  // Keyhole: round crown pinching into a tapered stem.
  keyhole:
    'M0.50,0.01 C0.74,0.01 0.92,0.17 0.92,0.36 C0.92,0.52 0.82,0.62 0.70,0.68 L0.78,0.99 L0.22,0.99 L0.30,0.68 C0.18,0.62 0.08,0.52 0.08,0.36 C0.08,0.17 0.26,0.01 0.50,0.01 Z',
  // Hand-carved stone: irregular asymmetric silhouette.
  stone:
    'M0.30,0.03 C0.55,-0.02 0.86,0.06 0.95,0.28 C1.02,0.48 0.94,0.78 0.74,0.93 C0.54,1.05 0.22,1.00 0.10,0.80 C-0.01,0.60 0.02,0.30 0.14,0.15 C0.19,0.08 0.24,0.05 0.30,0.03 Z',
  capsule:
    'M0.50,0.01 C0.80,0.01 0.98,0.16 0.98,0.34 L0.98,0.66 C0.98,0.84 0.80,0.99 0.50,0.99 C0.20,0.99 0.02,0.84 0.02,0.66 L0.02,0.34 C0.02,0.16 0.20,0.01 0.50,0.01 Z',
};

export interface MaskedMediaProps {
  variant: SpecialMaskVariant;
  src: string;
  alt: string;
  /** CSS aspect-ratio, default portrait 4/5 (mobile-native). */
  aspectRatio?: string;
  levitate?: boolean;
  eager?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const MaskedMedia: React.FC<MaskedMediaProps> = ({
  variant,
  src,
  alt,
  aspectRatio = '4 / 5',
  levitate = false,
  eager = false,
  className,
  style,
}) => {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <div
      data-special-mask={variant}
      className={`sp-root ${levitate ? 'sp-levitate' : ''} ${className ?? ''}`}
      style={{ position: 'relative', aspectRatio, ...style }}
    >
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <defs>
          <clipPath id={`sp-mask-${id}`} clipPathUnits="objectBoundingBox">
            <path d={PATHS[variant]} />
          </clipPath>
        </defs>
      </svg>
      {/* STEP3 opaque backing inside the mask shape: a
          transparent merchant upload must not let the page grid /
          ghost type show through the arch/blob/keyhole. */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background: 'var(--sp-tint, #fff)',
          clipPath: `url(#sp-mask-${id})`,
        }}
      />
      <SmartStoreImage
        src={src}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: 'block',
          backgroundColor: 'var(--sp-tint, #fff)',
          clipPath: `url(#sp-mask-${id})`,
        }}
      />
      {/* Hairline echo of the mask silhouette (accent-tinted). */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          transform: 'scale(1.015)',
          opacity: 0.55,
        }}
      >
        <path
          d={PATHS[variant]}
          transform="scale(100)"
          fill="none"
          stroke="var(--sp-hairline-strong)"
          strokeWidth="0.35"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
};
