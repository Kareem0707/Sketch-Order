// Deferred motion-effects engine mount for the live store
// (STEP 4 pre-launch veto).
//
// The store's first paint carries only the light surface
// (motionEffectsLight: root attrs + overlay geometry). The engine
// runtime (discovery / IntersectionObserver / pointer effects,
// ~11.5 KB gz) loads on the first of: browser idle, scroll,
// pointerdown, touchstart or keydown — i.e. never in the initial
// transferred JS, and always before the visitor can meaningfully
// interact with an effect. prefers-reduced-motion and an empty
// effect list never download it at all. Studio/demo/modal keep the
// eager MotionEffectsRoot (authoring surfaces, not the veto route).
import React, { Suspense, useEffect, useRef, useState } from 'react';
import type { MotionEffectId } from '../../config/motion-effects-lite';
import {
  effectiveMotionEffects,
  motionRootAttrs,
  MotionEffectsOverlays,
  type MotionEffectsOptions,
} from './motionEffectsLight';

const MotionEffectsAttach = React.lazy(() =>
  import('./MotionEffectsEngine').then((m) => ({
    default: m.MotionEffectsAttach,
  })),
);

/** True once idle or first interaction asks for the engine. */
function useEngineWanted(enabled: boolean): boolean {
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (!enabled || wanted) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let done = false;
    const fire = () => {
      if (done) return;
      done = true;
      cleanup();
      setWanted(true);
    };
    const events = ['pointerdown', 'touchstart', 'keydown', 'scroll'] as const;
    const ric = (
      window as unknown as {
        requestIdleCallback?: (
          cb: () => void,
          opts?: { timeout: number },
        ) => number;
      }
    ).requestIdleCallback;
    const idleId = ric ? ric(fire, { timeout: 2500 }) : undefined;
    const timer = ric ? undefined : window.setTimeout(fire, 1500);
    const cleanup = () => {
      events.forEach((e) => window.removeEventListener(e, fire));
      if (idleId !== undefined) {
        (
          window as unknown as { cancelIdleCallback?: (id: number) => void }
        ).cancelIdleCallback?.(idleId);
      }
      if (timer !== undefined) window.clearTimeout(timer);
    };
    events.forEach((e) =>
      window.addEventListener(e, fire, { passive: true, once: true }),
    );
    return cleanup;
  }, [enabled, wanted]);
  return wanted;
}

/**
 * Generic-branch attach + overlays: overlays render immediately
 * (geometry/marquee identical to eager), the engine hook streams in
 * deferred against the caller's existing root.
 */
export const DeferredMotionEffects: React.FC<{
  rootRef: React.RefObject<HTMLElement | null>;
  effects: readonly MotionEffectId[];
  opts?: MotionEffectsOptions;
}> = ({ rootRef, effects, opts }) => {
  const wanted = useEngineWanted(
    effectiveMotionEffects(effects, opts?.paradigm).length > 0,
  );
  return (
    <>
      <MotionEffectsOverlays effects={effects} opts={opts} />
      {wanted && (
        <Suspense fallback={null}>
          <MotionEffectsAttach rootRef={rootRef} effects={effects} opts={opts} />
        </Suspense>
      )}
    </>
  );
};

/**
 * Paradigm/product-branch root: same stamped div + overlays as
 * MotionEffectsRoot from first paint; engine deferred as above.
 */
export const DeferredMotionRoot: React.FC<{
  effects: readonly MotionEffectId[];
  accent?: string;
  opts?: MotionEffectsOptions;
  className?: string;
  style?: React.CSSProperties;
  dataSurface?: string;
  children: React.ReactNode;
}> = ({ effects, accent, opts, className, style, dataSurface, children }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const wanted = useEngineWanted(
    effectiveMotionEffects(effects, opts?.paradigm).length > 0,
  );
  const attrs = motionRootAttrs(effects, accent, opts);
  return (
    <div
      ref={rootRef}
      {...attrs}
      data-surface={dataSurface}
      className={className}
      style={{ ...attrs.style, ...style }}
    >
      <MotionEffectsOverlays effects={effects} opts={opts} />
      {wanted && (
        <Suspense fallback={null}>
          <MotionEffectsAttach rootRef={rootRef} effects={effects} opts={opts} />
        </Suspense>
      )}
      {children}
    </div>
  );
};
