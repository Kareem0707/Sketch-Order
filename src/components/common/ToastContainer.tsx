import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ToastItem {
  id: string;
  message: React.ReactNode;
  tone?: 'success' | 'error' | 'neutral';
}

/**
 * ToastContainer — portalled toast stack that can never be clipped.
 *
 * - Portalled to <body>, position:fixed, horizontally centred and
 *   clamped to an 8px gutter + safe-area insets; long messages wrap
 *   inside `calc(100vw - 16px)` instead of running off-screen.
 * - Auto-flip: on short viewports (<480px tall — landscape phones,
 *   split-screen) the stack flips to the top edge so it never covers
 *   the bottom action bar / split handle; otherwise it sits above the
 *   bottom safe area, lifted by `bottomOffset` when the host has its
 *   own bottom chrome (e.g. the preview cart bar).
 * - pointer-events-none: a toast never blocks a tap underneath it.
 */
export const ToastContainer: React.FC<{
  toasts: readonly ToastItem[];
  /** Extra lift above the bottom safe area (px). Default 8. */
  bottomOffset?: number;
}> = ({ toasts, bottomOffset = 8 }) => {
  const [flipTop, setFlipTop] = useState(
    () => typeof window !== 'undefined' && window.innerHeight < 480,
  );
  useEffect(() => {
    const update = () => setFlipTop(window.innerHeight < 480);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  if (toasts.length === 0 || typeof document === 'undefined') return null;

  const toneCls = (tone: ToastItem['tone']) =>
    tone === 'error'
      ? 'bg-red-600 text-white'
      : tone === 'neutral'
        ? 'bg-black text-white'
        : 'bg-[#16A34A] text-white';

  return createPortal(
    <div
      data-toast-container
      data-toast-placement={flipTop ? 'top' : 'bottom'}
      className="pointer-events-none fixed left-1/2 z-[125] flex w-max max-w-[calc(100vw-16px)] -translate-x-1/2 flex-col items-center gap-2"
      style={
        flipTop
          ? { top: 'max(8px, env(safe-area-inset-top))' }
          : {
              bottom: `calc(max(8px, env(safe-area-inset-bottom)) + ${Math.max(0, bottomOffset - 8)}px)`,
            }
      }
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          data-toast
          className={`max-w-full rounded-full px-5 py-3 text-center text-sm font-black break-words shadow-2xl ${toneCls(toast.tone)}`}
        >
          {toast.message}
        </div>
      ))}
    </div>,
    document.body,
  );
};
