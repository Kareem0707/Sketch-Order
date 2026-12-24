import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBodyScrollLock } from '../../utils/bodyScrollLock';
import { useOverlayHistory } from '../../hooks/useOverlayHistory';
import { useLanguage } from '../../i18n';

/**
 * AccessibleModal — the one dialog shell for Studio chrome popups.
 *
 * Contract (zero side effects on the host page):
 * - Portalled to <body>, so no ancestor overflow/transform can clip it
 *   (the old yellow help sticky-note was sliced by the inspector).
 * - Viewport-clamped with an 8px gutter + safe-area insets on every
 *   side; the panel itself scrolls when content is taller than the
 *   viewport, never the page behind it.
 * - Focus trap: Tab / Shift+Tab cycle inside; Escape closes; backdrop
 *   click closes; focus returns to the element that opened it.
 * - role="dialog" + aria-modal + aria-labelledby wired to `title`.
 */
export const AccessibleModal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  closeLabel?: string;
  dir?: 'rtl' | 'ltr' | 'auto';
  dark?: boolean;
  children: React.ReactNode;
}> = ({ open, onClose, title, closeLabel, dir, dark: darkProp, children }) => {
  const { lang } = useLanguage();
  const resolvedClose = closeLabel ?? (lang === 'en' ? 'Close' : 'إغلاق');
  const resolvedDir = dir ?? (lang === 'en' ? 'ltr' : 'rtl');
  // Default: follow the platform theme class (Studio dark is the
  // platform theme); hosts with an independent theme pass `dark`.
  const dark = darkProp ?? (typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Refcounted scroll lock (nested modals safe): the contract
  // above promises the page behind never scrolls, but nothing
  // enforced it before — the backdrop is fixed, the page was not.
  useBodyScrollLock(open);
  useOverlayHistory(open, onClose);

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = document.activeElement;
    const panel = panelRef.current;
    const focusables = () =>
      panel
        ? [...panel.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          )].filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null)
        : [];
    // Land focus inside the dialog (close button first in DOM order is
    // the header ×; prefer the first focusable so keyboard users start
    // at the top of the content).
    const first = focusables()[0];
    (first ?? panel)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        panel?.focus();
        return;
      }
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === firstEl || active === panel)) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && active === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      const restore = restoreFocusRef.current;
      if (restore instanceof HTMLElement && restore.isConnected) restore.focus();
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-accessible-modal-backdrop
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center"
      style={{
        paddingTop: 'max(8px, env(safe-area-inset-top))',
        paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(8px, env(safe-area-inset-left))',
        paddingRight: 'max(8px, env(safe-area-inset-right))',
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        dir={resolvedDir}
        tabIndex={-1}
        data-accessible-modal
        className={`max-h-full w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl border-2 p-4 shadow-2xl outline-none ${
          dark ? 'border-zinc-600 bg-[#161616] text-white' : 'border-black bg-[#FAF8F5] text-[#0F0F0F]'
        }`}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={titleId} className="min-w-0 text-base font-black">
            {title}
          </h2>
          <button
            type="button"
            aria-label={resolvedClose}
            onClick={onClose}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-black ${
              dark ? 'bg-white/10 text-white' : 'bg-black/5 text-black'
            }`}
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
};
