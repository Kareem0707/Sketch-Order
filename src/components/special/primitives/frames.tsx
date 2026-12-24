// Chamfered / octagonal clip-path frames (Phase 2):
// Monolith 45deg chamfer, Nexus/Stride octagonal bevel.
// Border = outer clip in hairline colour + inner clip inset 1px,
// so the cut corners keep a true hairline (border can't follow
// clip-path). Logical properties only.
import React from 'react';
import './special-primitives.css';

export type SpecialFrameVariant = 'chamfer' | 'chamfer-sm' | 'octagon' | 'slice';

const POLYGONS: Record<SpecialFrameVariant, string> = {
  chamfer:
    'polygon(28px 0, 100% 0, 100% calc(100% - 28px), calc(100% - 28px) 100%, 0 100%, 0 28px)',
  'chamfer-sm':
    'polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px)',
  octagon:
    'polygon(18px 0, calc(100% - 18px) 0, 100% 18px, 100% calc(100% - 18px), calc(100% - 18px) 100%, 18px 100%, 0 calc(100% - 18px), 0 18px)',
  // Diagonal sliced stage (Stride/Nexus showcase).
  slice: 'polygon(0 6%, 100% 0, 100% 94%, 0 100%)',
};

export interface ClipFrameProps {
  variant?: SpecialFrameVariant;
  children: React.ReactNode;
  /** Inner surface colour; defaults to accent surface tint. */
  surface?: string;
  glow?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const ClipFrame: React.FC<ClipFrameProps> = ({
  variant = 'chamfer',
  children,
  surface,
  glow = false,
  className,
  style,
}) => (
  <div
    data-special-frame={variant}
    className={`sp-root ${className ?? ''}`}
    style={{
      clipPath: POLYGONS[variant],
      background: 'var(--sp-hairline-strong)',
      padding: 1,
      filter: glow ? 'drop-shadow(0 18px 42px var(--sp-glow))' : undefined,
      ...style,
    }}
  >
    <div
      style={{
        clipPath: POLYGONS[variant],
        background: surface ?? 'var(--sp-tint)',
        height: '100%',
      }}
    >
      {children}
    </div>
  </div>
);

/** Corner telemetry crosshairs (Nexus/Chrono viewport framing). */
export const CornerCrosshairs: React.FC<{ inset?: number }> = ({ inset = 14 }) => {
  const arm = 18;
  const base: React.CSSProperties = {
    position: 'absolute',
    width: arm,
    height: arm,
    pointerEvents: 'none',
    borderColor: 'var(--sp-hairline-strong)',
    borderStyle: 'solid',
    borderWidth: 0,
  };
  return (
    <div data-special-crosshairs data-decorative-over-image className="sp-root" aria-hidden="true">
      <span style={{ ...base, top: inset, insetInlineStart: inset, borderTopWidth: 1, borderInlineStartWidth: 1 }} />
      <span style={{ ...base, top: inset, insetInlineEnd: inset, borderTopWidth: 1, borderInlineEndWidth: 1 }} />
      <span style={{ ...base, bottom: inset, insetInlineStart: inset, borderBottomWidth: 1, borderInlineStartWidth: 1 }} />
      <span style={{ ...base, bottom: inset, insetInlineEnd: inset, borderBottomWidth: 1, borderInlineEndWidth: 1 }} />
    </div>
  );
};
