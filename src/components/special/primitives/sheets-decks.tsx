// Bottom-sheet + horizontal snap deck (Phase 2), mobile-native.
// Sheet reuses vaul (already in the app for cart/quick-view, so a
// special template importing it adds no new vendor weight beyond
// the existing lazy chunk): drag-to-dismiss, safe-area padding,
// 44px close target, focus-trapped by radix under vaul.
import React from 'react';
import { Drawer } from 'vaul';
import './special-primitives.css';

export const SpecialBottomSheet: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  rtl?: boolean;
}> = ({ open, onOpenChange, title, description, children, rtl }) => (
  <Drawer.Root open={open} onOpenChange={onOpenChange}>
    <Drawer.Portal>
      <Drawer.Overlay
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 70,
          background: 'rgba(0,0,0,.55)',
          backdropFilter: 'blur(3px)',
        }}
      />
      <Drawer.Content
        data-special-bottom-sheet
        dir={rtl ? 'rtl' : 'ltr'}
        className="sp-root"
        style={{
          position: 'fixed',
          insetInline: 0,
          bottom: 0,
          zIndex: 71,
          marginInline: 'auto',
          width: '100%',
          maxWidth: 560,
          maxHeight: '88dvh',
          display: 'flex',
          flexDirection: 'column',
          borderStartStartRadius: 28,
          borderStartEndRadius: 28,
          borderTop: '1px solid var(--sp-hairline-strong)',
          background: 'var(--sp-tint)',
          paddingInline: 20,
          paddingTop: 10,
          paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
          boxShadow: '0 -24px 64px rgba(0,0,0,.5)',
          outline: 'none',
        }}
      >
        <Drawer.Handle
          style={{
            marginInline: 'auto',
            marginBottom: 12,
            height: 5,
            width: 48,
            borderRadius: 999,
            background: 'var(--sp-hairline-strong)',
            flexShrink: 0,
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <Drawer.Title style={{ fontSize: 18, fontWeight: 900, margin: 0 }}>
              {title}
            </Drawer.Title>
            {description ? (
              <Drawer.Description style={{ fontSize: 13, opacity: 0.72, margin: '4px 0 0' }}>
                {description}
              </Drawer.Description>
            ) : (
              <Drawer.Description style={{ display: 'none' }}>{title}</Drawer.Description>
            )}
          </div>
          <Drawer.Close
            aria-label={rtl ? 'إغلاق' : 'Close'}
            className="sp-tap sp-focus"
            style={{
              borderRadius: 999,
              border: '1px solid var(--sp-hairline)',
              background: 'transparent',
              color: 'inherit',
              cursor: 'pointer',
              fontSize: 16,
              flexShrink: 0,
            }}
          >
            ✕
          </Drawer.Close>
        </div>
        <div style={{ overflowY: 'auto', marginTop: 14 }}>{children}</div>
      </Drawer.Content>
    </Drawer.Portal>
  </Drawer.Root>
);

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
