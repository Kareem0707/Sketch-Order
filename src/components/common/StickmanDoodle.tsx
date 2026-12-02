import React from 'react';
import mascotPng from '../../assets/sketch-mascot.png';
import { useLanguage } from '../../i18n';

export type StickmanPose =
  | 'mascot'
  | 'pointing'
  | 'stressed'
  | 'celebrating'
  | 'juggling'
  | 'relaxing'
  | 'drawing'
  | 'delivering';

interface StickmanProps {
  pose?: StickmanPose;
  className?: string;
  size?: number;
  animated?: boolean;
}

export const StickmanDoodle: React.FC<StickmanProps> = ({
  className = '',
  size = 140,
  animated = true,
}) => {
  const { t } = useLanguage();

  const animClass = animated ? 'animate-wobble-slow' : '';

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none ${animClass} ${className}`}
      style={{ height: `${size}px`, width: `${Math.round(size * 0.45)}px` }}
    >
      <img
        src={mascotPng}
        alt={t('doodle.008')}
        className="w-full h-full object-contain select-none pointer-events-none transition-transform"
      />
    </div>
  );
};
