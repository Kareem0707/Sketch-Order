// Sketch Order — iPhone status bar for the 3D hardware frame.
//
// Decorative hardware chrome: 9:41 + location arrow (left, dir=ltr),
// signal bars / 5G / battery (right). Colours auto-contrast by theme:
// 'light' = dark icons for light storefronts (default), 'dark' = white
// icons for dark storefronts. Battery fill follows batteryLevel
// (default 86) and turns green while charging.
//
// Scale 'full' uses px geometry (32px status row, pt-0.5 px-5, snug
// alongside the 126x22 notch); scale 'mini' uses cqw geometry
// (8.2cqw row) resolved against the card-mini wrapper
// query container. All sizing lives in iphone-3d.css (.ip3d-status*).
import type React from 'react';

export interface IPhoneStatusBarProps {
  /** 'light' = dark icons on light bg; 'dark' = white icons on dark bg. */
  theme?: 'light' | 'dark';
  /** 0-100, default 86. */
  batteryLevel?: number;
  /** Green battery fill. */
  charging?: boolean;
  /** 'full' = px (studio/modal-hero); 'mini' = cqw (card-mini). */
  scale?: 'full' | 'mini';
}

export const IPhoneStatusBar: React.FC<IPhoneStatusBarProps> = ({
  theme = 'light',
  batteryLevel = 86,
  charging = false,
  scale = 'full',
}) => {
  const level = Math.max(0, Math.min(100, batteryLevel));
  // Inner battery track is 17 units wide (x=2..19 in a 25x12 viewBox).
  const fillWidth = (17 * level) / 100;

  return (
    <div
      aria-hidden="true"
      dir="ltr"
      className={`ip3d-status${scale === 'mini' ? ' ip3d-status--mini' : ''}`}
      style={{ color: theme === 'dark' ? '#FFFFFF' : '#111111' }}
    >
      <span className="ip3d-status-left">
        9:41
        {/* Location-services arrow, as on a real iPhone. */}
        <svg className="ip3d-ico-arrow" viewBox="0 0 10 10" fill="currentColor">
          <path d="M5 0.5 9.5 8.5 5 6.8 0.5 8.5Z" />
        </svg>
      </span>
      <span className="ip3d-status-right">
        {/* 4-bar cellular signal. */}
        <svg className="ip3d-ico-signal" viewBox="0 0 15 11" fill="currentColor">
          <rect x="0" y="7" width="3" height="4" rx="0.7" />
          <rect x="4" y="5" width="3" height="6" rx="0.7" />
          <rect x="8" y="2.5" width="3" height="8.5" rx="0.7" />
          <rect x="12" y="0" width="3" height="11" rx="0.7" />
        </svg>
        <span className="ip3d-5g">5G</span>
        {/* Battery 25x12 with dynamic fill + terminal cap. */}
        <svg className="ip3d-ico-battery" viewBox="0 0 25 12" fill="none">
          <rect
            x="0.5"
            y="0.5"
            width="21"
            height="11"
            rx="3.5"
            stroke="currentColor"
            strokeOpacity="0.4"
          />
          <rect
            x="2"
            y="2"
            width={fillWidth}
            height="8"
            rx="2"
            fill={charging ? '#22C55E' : 'currentColor'}
          />
          <rect
            x="23"
            y="3.5"
            width="1.5"
            height="5"
            rx="0.75"
            fill="currentColor"
            fillOpacity="0.4"
          />
        </svg>
      </span>
    </div>
  );
};
