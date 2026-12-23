// A11Y-1 (Pass B, 2026-12-16): shared accessible modal primitive.
//
// The audit counted 63 overlays with zero focus trap/restore; the
// checkout overlay had no dialog role, no Escape, no focus handling —
// a keyboard/screen-reader shopper could tab into the page behind
// the sheet and never get back. New/converted overlays render through
// this primitive; legacy overlays adopt it incrementally (it wraps
// existing markup without restyling: pass the same overlay/panel
// classNames the overlay already used).
//
// Behaviour: role=dialog + aria-modal + aria-label, focus moves to
// the first focusable (or the panel), Tab/Shift+Tab cycle inside,
// Escape closes (unless closeOnEscape=false for payment-critical
// sheets), focus restores to the opener on unmount, backdrop click
// closes only when the click lands on the backdrop itself.
import React, { useEffect, useRef } from 'react';
import { useBodyScrollLock } from '../../utils/bodyScrollLock';
import { useOverlayHistory } from '../../hooks/useOverlayHistory';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface AccessibleModalProps {
  /** Accessible name (Arabic store copy / platform i18n string). */
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Overlay (backdrop) classes — keep the overlay's existing look. */
  className?: string;
  /** Panel classes. */
  panelClassName?: string;
  panelStyle?: React.CSSProperties;
  dir?: 'rtl' | 'ltr';
  closeOnEscape?: boolean;
  closeOnBackdrop?: boolean;
  /** data-* / id passthrough for existing selectors. */
  dataAttrs?: Record<string, string | undefined>;
  /** Extra panel props (e.g. swipe-to-close touch handlers). */
  panelProps?: React.HTMLAttributes<HTMLDivElement>;
}

export const AccessibleModal: React.FC<AccessibleModalProps> = ({
  label,
  onClose,
  children,
  className = 'fixed inset-0 z-50 bg-black/70 flex items-center justify-center',
  panelClassName = '',
  panelStyle,
  dir,
  closeOnEscape = true,
  closeOnBackdrop = true,
  dataAttrs,
  panelProps,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Refcounted body scroll lock for the modal's lifetime (hosts
  // that already lock compose safely; the last close unlocks).
  useBodyScrollLock(true);
  // Back closes this overlay only (nested stack in the hook).
  useOverlayHistory(true, onClose);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel) {
      const first = panel.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel).focus({ preventScroll: true });
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && closeOnEscape) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const items = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (items.length === 0) {
        event.preventDefault();
        panelRef.current.focus({ preventScroll: true });
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && (active === first || !panelRef.current.contains(active))) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && (active === last || !panelRef.current.contains(active))) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      // Restore focus to the opener (cart button, product card, …).
      if (opener && document.contains(opener)) {
        opener.focus({ preventScroll: true });
      }
    };
    // Mount-only: opener capture + trap. closeOnEscape is read live
    // enough for a modal lifetime; onClose goes through the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={className}
      dir={dir}
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
          onCloseRef.current();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={panelClassName}
        style={panelStyle}
        {...panelProps}
        {...dataAttrs}
      >
        {children}
      </div>
    </div>
  );
};

export default AccessibleModal;
