// Horizontal snap deck (split from sheets-decks, STEP 4: deck
// users must not download vaul for a CSS scroll row).
import React from 'react';
import './special-primitives.css';

/** Horizontal snap deck: one card per swipe on mobile, peek of the
 *  next card; logical padding so RTL starts from the right. */
export const SnapDeck: React.FC<{
  children: React.ReactNode;
  itemWidth?: string;
  ariaLabel?: string;
  className?: string;
}> = ({ children, itemWidth = '82%', ariaLabel, className }) => (
  <div
    data-special-snap-deck
    role="region"
    aria-label={ariaLabel}
    className={`sp-root sp-snap-deck ${className ?? ''}`}
    style={{
      display: 'flex',
      gap: 14,
      overflowX: 'auto',
      paddingInline: 20,
      paddingBlock: 8,
      scrollPaddingInlineStart: 20,
    }}
  >
    {React.Children.map(children, (child, i) => (
      <div
        key={i}
        className="sp-snap-item"
        style={{ flex: `0 0 ${itemWidth}`, minWidth: 0 }}
      >
        {child}
      </div>
    ))}
  </div>
);
