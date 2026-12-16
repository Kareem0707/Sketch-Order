// Bespoke navigation primitives (Phase 2): OrbitalDock (Aether/
// Atelier floating bottom pill, thumb-zone, safe-area, 44px
// targets) and VerticalIndexRail (Monolith/Nexus desktop edge
// rail, logical inset so RTL mirrors; hidden <1024px where the
// dock takes over — dual-native, never a shrunk desktop bar).
import React from 'react';
import './special-primitives.css';

export interface SpecialNavItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: number;
}

export const OrbitalDock: React.FC<{
  items: SpecialNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel?: string;
}> = ({ items, activeId, onSelect, ariaLabel = 'التنقل' }) => (
  <nav
    data-special-orbital-dock
    aria-label={ariaLabel}
    className="sp-root"
    style={{
      position: 'fixed',
      bottom: 'max(14px, env(safe-area-inset-bottom))',
      // Physical centring (not directional content): logical inset
      // would flip the translate sign in RTL and push it off-centre.
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: 60,
      display: 'flex',
      gap: 4,
      padding: 6,
      borderRadius: 999,
      background: 'color-mix(in srgb, var(--sp-tint) 78%, transparent)',
      border: '1px solid var(--sp-hairline)',
      backdropFilter: 'blur(16px) saturate(1.4)',
      boxShadow: '0 22px 54px rgba(0,0,0,.45), 0 0 34px var(--sp-glow)',
      maxWidth: 'calc(100vw - 24px)',
    }}
  >
    {items.map((item) => {
      const active = item.id === activeId;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item.id)}
          aria-current={active ? 'page' : undefined}
          className="sp-tap sp-focus"
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            paddingInline: 14,
            borderRadius: 999,
            border: 'none',
            cursor: 'pointer',
            font: 'inherit',
            fontWeight: 800,
            fontSize: 13,
            transition: 'transform 160ms ease, background 160ms ease',
            background: active ? 'var(--sp-accent-strong)' : 'transparent',
            color: active ? 'var(--sp-accent-ink)' : 'var(--sp-accent-text)',
          }}
        >
          {item.icon}
          <span>{item.label}</span>
          {item.badge ? (
            <span
              aria-label={`${item.badge}`}
              style={{
                position: 'absolute',
                top: 2,
                insetInlineEnd: 2,
                minWidth: 18,
                height: 18,
                borderRadius: 999,
                display: 'grid',
                placeItems: 'center',
                fontSize: 10,
                background: 'var(--sp-accent-strong)',
                color: 'var(--sp-accent-ink)',
                border: '1px solid var(--sp-hairline-strong)',
              }}
            >
              {item.badge}
            </span>
          ) : null}
        </button>
      );
    })}
  </nav>
);

export const VerticalIndexRail: React.FC<{
  items: SpecialNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel?: string;
}> = ({ items, activeId, onSelect, ariaLabel = 'فهرس الأقسام' }) => (
  <nav
    data-special-index-rail
    aria-label={ariaLabel}
    className="sp-root"
    style={{
      position: 'fixed',
      top: '50%',
      insetInlineEnd: 18,
      transform: 'translateY(-50%)',
      zIndex: 55,
      display: 'flex',
      flexDirection: 'column',
      gap: 2,
    }}
  >
    <style>{`@media (max-width:1023px){[data-special-index-rail]{display:none!important}}`}</style>
    {items.map((item, i) => {
      const active = item.id === activeId;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item.id)}
          aria-current={active ? 'true' : undefined}
          className="sp-tap sp-focus"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            paddingInline: 10,
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            font: 'inherit',
            fontSize: 11,
            fontWeight: 900,
            letterSpacing: '0.14em',
            color: active ? 'var(--sp-accent-text)' : 'var(--sp-hairline-strong)',
            transition: 'transform 200ms ease, color 200ms ease',
            transform: active ? 'translateX(-4px)' : 'none',
          }}
        >
          <span>{String(i + 1).padStart(2, '0')}</span>
          <span
            aria-hidden="true"
            style={{
              width: active ? 34 : 16,
              height: 1,
              background: active ? 'var(--sp-accent-strong)' : 'var(--sp-hairline)',
              transition: 'width 240ms ease',
            }}
          />
          <span>{item.label}</span>
        </button>
      );
    })}
  </nav>
);
