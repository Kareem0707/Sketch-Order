// ScrubImage — (b) front/back preview on a card.
//
// Desktop: hovering the image crossfades to the back photo (pure CSS,
// group-hover). Touch: a small toggle chip flips it (local state).
// When there is no back photo the component is just the front image —
// the caller never shows a toggle it cannot honour.

import React, { useState } from 'react';
import { SmartStoreImage } from './SmartStoreImage';

interface ScrubImageProps {
  front: string;
  back?: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  showToggle?: boolean;
}

export const ScrubImage: React.FC<ScrubImageProps> = ({
  front,
  back,
  alt,
  className,
  imgClassName,
  showToggle = true,
}) => {
  const [showBack, setShowBack] = useState(false);
  if (!back) {
    return (
      <div className={className}>
        <SmartStoreImage src={front} alt={alt} className={imgClassName} />
      </div>
    );
  }
  return (
    <div className={`group relative ${className ?? ''}`}>
      <SmartStoreImage
        src={showBack ? back : front}
        alt={alt}
        className={imgClassName}
      />
      {/* Desktop hover scrub: the back photo fades in over the front. */}
      <SmartStoreImage loading="lazy"
        src={back}
        alt=""
        aria-hidden="true"
        className={`absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none ${showBack ? 'opacity-100' : ''}`}
      />
      {showToggle && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowBack((v) => !v);
          }}
          className="absolute bottom-2 left-2 px-2.5 py-1 rounded-full bg-black/70 text-white text-[10px] font-black backdrop-blur-sm"
        >
          {showBack ? 'الأمام' : 'الظهر'}
        </button>
      )}
    </div>
  );
};
