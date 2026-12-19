// Optical magnifier / spotlight lens (Phase 2): Chrono/Atelier.
// Desktop: pointer glide moves a circular loupe (transform only).
// Mobile/touch: tap toggles a centred loupe; drag pans it. Never
// hover-only for critical info — the base image + caption stay
// fully visible; the lens is pure enhancement. Keyboard: focus +
// Enter toggles, arrows pan.
import React, { useCallback, useRef, useState } from 'react';
import './special-primitives.css';
import { usePrefersReducedMotion } from './hooks';

import { SmartStoreImage } from '../../storefront/SmartStoreImage';
import { webpImageUrl } from '../../../utils/smart-image';
export interface OpticalLensProps {
  src: string;
  alt: string;
  aspectRatio?: string;
  zoom?: number;
  lensSize?: number;
  className?: string;
}

export const OpticalLens: React.FC<OpticalLensProps> = ({
  src,
  alt,
  aspectRatio = '4 / 5',
  zoom = 2.2,
  lensSize = 168,
  className,
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const reduced = usePrefersReducedMotion();

  const locate = useCallback((clientX: number, clientY: number) => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r) return;
    setPos({
      x: Math.min(1, Math.max(0, (clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (clientY - r.top) / r.height)),
    });
  }, []);

  return (
    <div
      ref={boxRef}
      data-special-lens
      role="button"
      tabIndex={0}
      aria-label={`${alt} — عدسة مكبرة / magnifier`}
      aria-pressed={pos !== null}
      className={`sp-root sp-focus ${className ?? ''}`}
      style={{
        position: 'relative',
        aspectRatio,
        overflow: 'hidden',
        cursor: 'zoom-in',
        touchAction: pos ? 'none' : 'auto',
      }}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' || pos) locate(e.clientX, e.clientY);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setPos(null);
      }}
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse') {
          if (pos) setPos(null);
          else locate(e.clientX, e.clientY);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setPos((p) => (p ? null : { x: 0.5, y: 0.5 }));
        } else if (pos && e.key.startsWith('Arrow')) {
          e.preventDefault();
          const step = 0.06;
          setPos((p) =>
            p
              ? {
                  x: Math.min(1, Math.max(0, p.x + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0))),
                  y: Math.min(1, Math.max(0, p.y + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0))),
                }
              : p,
          );
        }
      }}
    >
      <SmartStoreImage
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        draggable={false}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
      {/* Spotlight warmth follows the lens centre. */}
      {pos && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: `radial-gradient(circle ${lensSize}px at ${pos.x * 100}% ${pos.y * 100}%, transparent 55%, rgba(0,0,0,0.38) 100%)`,
          }}
        />
      )}
      {pos && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            width: lensSize,
            height: lensSize,
            borderRadius: '50%',
            border: '1px solid var(--sp-hairline-strong)',
            boxShadow: '0 24px 60px rgba(0,0,0,.5), 0 0 0 6px var(--sp-glow)',
            pointerEvents: 'none',
            overflow: 'hidden',
            transform: `translate(-50%,-50%) scale(${reduced ? 1 : 1.02})`,
            insetInlineStart: `${pos.x * 100}%`,
            top: `${pos.y * 100}%`,
            background: '#000',
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `url(${webpImageUrl(src, 'gallery-zoom')})`,
              backgroundSize: `${zoom * 100}% ${zoom * 100}%`,
              backgroundPosition: `${pos.x * 100}% ${pos.y * 100}%`,
              backgroundRepeat: 'no-repeat',
            }}
          />
        </div>
      )}
    </div>
  );
};
