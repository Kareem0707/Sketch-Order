// Hotspots — (c) numbered dots on an outfit photo.
//
// Dots sit at % coordinates over the photo; tapping / hovering one
// highlights it and reports its index so the matching garment row can
// highlight too. Purely positional — the caller owns the piece list.

import React, { useState } from 'react';
import type { HotspotDef } from '../templateFeatures';

import { SmartStoreImage } from './SmartStoreImage';
interface HotspotsProps {
  imageUrl: string;
  alt: string;
  hotspots: HotspotDef[];
  accent: string;
  /** Controlled highlight (the piece rows drive it); falls back to hover. */
  activeIndex?: number | null;
  onSelect?: (index: number) => void;
  className?: string;
}

export const Hotspots: React.FC<HotspotsProps> = ({
  imageUrl,
  alt,
  hotspots,
  accent,
  activeIndex,
  onSelect,
  className,
}) => {
  const [hovered, setHovered] = useState<number | null>(null);
  const active = activeIndex ?? hovered;
  return (
    <div className={`relative overflow-hidden ${className ?? ''}`}>
      <SmartStoreImage loading="lazy" decoding="async" src={imageUrl} alt={alt} className="w-full h-full object-cover" />
      {hotspots.map((h, i) => (
        <button
          key={`${h.label}-${i}`}
          type="button"
          onMouseEnter={() => setHovered(i)}
          onMouseLeave={() => setHovered(null)}
          onFocus={() => setHovered(i)}
          onBlur={() => setHovered(null)}
          onClick={(e) => {
            e.stopPropagation();
            if (onSelect) onSelect(i);
          }}
          className={`absolute w-7 h-7 -translate-x-1/2 -translate-y-1/2 rounded-full text-xs font-black flex items-center justify-center shadow-lg transition-all ${
            active === i ? 'scale-125' : ''
          }`}
          style={{
            left: `${h.x}%`,
            top: `${h.y}%`,
            backgroundColor: active === i ? accent : '#FFFFFF',
            color: active === i ? '#FFFFFF' : '#0F172A',
            boxShadow: '0 0 0 3px rgba(255,255,255,0.45)',
          }}
          aria-label={h.label}
          title={h.label}
        >
          {i + 1}
        </button>
      ))}
    </div>
  );
};
