// Lazy Special bottom sheet (STEP 4 pre-launch veto).
//
// vaul + radix (~21 KB gz) loads only when a sheet first opens —
// never in a Special store's initial transferred JS for closed
// quick-add/cart/guide sheets. UX24: the tap paints an instant
// sheet shell (same geometry/title/close) in the same frame while
// the vaul chunk streams in; once mounted it stays mounted so
// close/drag animations are the real vaul ones.
import React, { Suspense, useEffect, useState } from 'react';

const LazySheet = React.lazy(() =>
  import('./sheets-decks').then((m) => ({ default: m.SpecialBottomSheet })),
);

export const SpecialBottomSheet: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  rtl?: boolean;
}> = (props) => {
  const [wanted, setWanted] = useState(props.open);
  useEffect(() => {
    if (props.open) setWanted(true);
  }, [props.open]);
  if (!wanted) return null;
  const shell = props.open ? (
    <div data-special-bottom-sheet-shell role="dialog" aria-modal="true" aria-busy="true" aria-label={props.title}>
      <div
        style={{
          position: 'fixed', inset: 0, zIndex: 70,
          background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(3px)',
        }}
      />
      <div
        dir={props.rtl ? 'rtl' : 'ltr'}
        className="sp-root"
        style={{
          position: 'fixed', insetInline: 0, bottom: 0, zIndex: 71,
          marginInline: 'auto', width: '100%', maxWidth: 560,
          minHeight: 220, borderStartStartRadius: 28, borderStartEndRadius: 28,
          background: 'var(--sp-tint, #fff)', paddingInline: 20, paddingTop: 10,
          paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
          boxShadow: '0 -24px 64px rgba(0,0,0,.5)',
        }}
      >
        <div style={{ marginInline: 'auto', marginBottom: 12, height: 5, width: 48, borderRadius: 999, background: 'var(--sp-hairline-strong, rgba(0,0,0,.2))' }} />
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <p style={{ fontSize: 18, fontWeight: 900, margin: 0 }}>{props.title}</p>
          <button
            type="button"
            aria-label={props.rtl ? 'إغلاق' : 'Close'}
            className="sp-tap sp-focus"
            onClick={() => props.onOpenChange(false)}
            style={{ borderRadius: 999, border: '1px solid var(--sp-hairline, rgba(0,0,0,.15))', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 16, flexShrink: 0 }}
          >
            ✕
          </button>
        </div>
        <div aria-hidden="true" style={{ marginTop: 18, display: 'grid', gap: 10 }}>
          <div style={{ height: 44, borderRadius: 16, background: 'rgba(127,127,127,.18)' }} />
          <div style={{ height: 44, borderRadius: 16, background: 'rgba(127,127,127,.14)' }} />
          <div style={{ height: 52, borderRadius: 999, background: 'rgba(127,127,127,.22)' }} />
        </div>
      </div>
    </div>
  ) : null;
  return (
    <Suspense fallback={shell}>
      <LazySheet {...props} />
    </Suspense>
  );
};
