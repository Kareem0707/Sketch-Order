import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

// SketchSelect — the ONE dropdown (Module 6; storefront audit C
// 2026-12-15). Replaces every native select element on platform
// surfaces (checkout, quote modal, Studio, merchant dashboard,
// secret-admin) AND tenant-storefront paradigm COD forms, so
// light/dark rendering is ours, not the OS picker. Storefront hosts
// pin `theme` to their world (light/dark), pass `accentColor` (the
// store accent) so the selected row/check/focus ring match the
// store instead of platform orange, style the trigger through
// `className`/`triggerStyle` (or their scoped `.x-field
// .sketch-select-trigger` CSS), and pass `menuFontFamily` because
// the portalled menu leaves the store root that carries the font.
//
// Behaviour contract:
// - Mobile (<640px): bottom sheet — fixed inset-x-3 bottom-3,
//   max-h-55dvh, z-100 over a dim backdrop, drag-handle bar on top.
// - Desktop: menu anchored to the trigger (same width), max-h-240px;
//   flips UP above the trigger when less than 240px is free below it.
// - The menu is portalled to <body> so modal/toolbar overflow can
//   never clip it; position recomputes on scroll/resize while open.
// - Keyboard: arrows move, Enter/Space pick, Esc closes and returns
//   focus to the trigger. role=listbox/option with aria-selected.
// - theme: 'auto' follows the site .dark class; 'light'/'dark' pin
//   the menu for surfaces with their own theme (admin is always
//   light, Studio/quote modal carry an independent dark flag).

export interface SketchSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  /** Optional group heading (optgroup equivalent). */
  group?: string;
}

export interface SketchSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SketchSelectOption[];
  id?: string;
  'aria-label'?: string;
  title?: string;
  disabled?: boolean;
  placeholder?: string;
  /** Extra classes for the trigger button (sizing/colours of the host form). */
  className?: string;
  /** Extra classes for the wrapper (default: w-full min-w-0). */
  wrapperClassName?: string;
  theme?: 'auto' | 'light' | 'dark';
  dir?: 'rtl' | 'ltr' | 'auto';
  dataAttributes?: Record<string, string>;
  /** Selected-row wash / check / focus-ring colour. Default platform
   *  orange; storefront hosts pass the store accent. */
  accentColor?: string;
  /** Font stack for the portalled menu (it renders under <body>,
   *  outside any store root carrying --store-font-family). */
  menuFontFamily?: string;
  /** Inline style for the trigger (hosts whose field styling is an
   *  inline style object, e.g. VoltLab/Numo COD forms). */
  triggerStyle?: React.CSSProperties;
}

type MenuPlacement =
  | { mode: 'sheet' }
  | { mode: 'below' | 'above'; left: number; width: number; top?: number; bottom?: number };

const MENU_MAX_HEIGHT = 240;
const MENU_GAP = 6;

export const SketchSelect: React.FC<SketchSelectProps> = ({
  value,
  onChange,
  options,
  id,
  'aria-label': ariaLabel,
  title,
  disabled = false,
  placeholder,
  className = '',
  wrapperClassName = '',
  theme = 'auto',
  dir,
  dataAttributes,
  accentColor,
  menuFontFamily,
  triggerStyle,
}) => {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<MenuPlacement>({ mode: 'below', left: 0, width: 0, top: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef(new Map<string, HTMLButtonElement>());
  const listboxId = useId();

  const selected = options.find((o) => o.value === value);
  const triggerLabel = selected?.label ?? (value ? value : placeholder ?? '');

  const computePlacement = useCallback((): MenuPlacement => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches) {
      return { mode: 'sheet' };
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return { mode: 'below', left: 0, width: 0, top: 0 };
    const spaceBelow = window.innerHeight - rect.bottom;
    // Flip up when the full 240px menu would not fit below.
    if (spaceBelow < MENU_MAX_HEIGHT + MENU_GAP && rect.top > spaceBelow) {
      return {
        mode: 'above',
        left: rect.left,
        width: rect.width,
        bottom: window.innerHeight - rect.top + MENU_GAP,
      };
    }
    return { mode: 'below', left: rect.left, width: rect.width, top: rect.bottom + MENU_GAP };
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    setPlacement(computePlacement());
    setOpen(true);
  }, [computePlacement, disabled]);

  const closeMenu = useCallback((refocus = false) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  // Keep the desktop menu glued to its trigger while the page/modal
  // scrolls underneath it; the mobile sheet is viewport-fixed already.
  useEffect(() => {
    if (!open) return;
    const reposition = () => setPlacement(computePlacement());
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, computePlacement]);

  // Focus the selected option (or the first enabled one) on open.
  useLayoutEffect(() => {
    if (!open) return;
    const firstEnabled = options.find((o) => !o.disabled)?.value;
    const target =
      optionRefs.current.get(value) ??
      (firstEnabled !== undefined ? optionRefs.current.get(firstEnabled) : undefined);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const pick = (option: SketchSelectOption) => {
    if (option.disabled) return;
    onChange(option.value);
    closeMenu(true);
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
      return;
    }
    if (e.key === 'Tab') {
      closeMenu();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const enabled = options.filter((o) => !o.disabled);
    if (!enabled.length) return;
    const currentValue = (document.activeElement as HTMLElement | null)?.dataset?.sketchOptionValue;
    const currentIndex = enabled.findIndex((o) => o.value === currentValue);
    let nextIndex: number;
    if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = enabled.length - 1;
    else if (e.key === 'ArrowDown') nextIndex = Math.min(enabled.length - 1, currentIndex + 1);
    else nextIndex = Math.max(0, currentIndex - 1);
    const next = enabled[nextIndex];
    const el = next ? optionRefs.current.get(next.value) : undefined;
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest' });
  };

  const menuTheme =
    theme === 'dark'
      ? 'bg-[#1C1C1C] text-white border-[#333333]'
      : theme === 'light'
        ? 'bg-white text-[#0F0F0F] border-black/20'
        : 'bg-white text-[#0F0F0F] border-black/20 dark:bg-[#1C1C1C] dark:text-white dark:border-[#333333]';
  const optionHover =
    theme === 'dark'
      ? 'hover:bg-white/[0.06] focus:bg-white/[0.06]'
      : theme === 'light'
        ? 'hover:bg-black/[0.04] focus:bg-black/[0.04]'
        : 'hover:bg-black/[0.04] focus:bg-black/[0.04] dark:hover:bg-white/[0.06] dark:focus:bg-white/[0.06]';
  const triggerTheme =
    theme === 'dark'
      ? 'bg-[#1C1C1C] text-white'
      : theme === 'light'
        ? 'bg-white text-[#0F0F0F]'
        : 'bg-white text-[#0F0F0F] dark:bg-[#1C1C1C] dark:text-white';

  let lastGroup: string | undefined;

  return (
    <div
      className={`relative min-w-0 ${/(^|\s)w-/.test(wrapperClassName) ? '' : 'w-full'} ${wrapperClassName}`}
      dir={dir}
    >
      <button
        ref={triggerRef}
        type="button"
        id={id}
        title={title}
        aria-label={ariaLabel ? `${ariaLabel}: ${triggerLabel}` : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            openMenu();
          }
        }}
        style={
          accentColor || triggerStyle
            ? {
                ...triggerStyle,
                ...(accentColor
                  ? ({ '--sketch-select-accent': accentColor } as React.CSSProperties)
                  : null),
              }
            : undefined
        }
        className={`sketch-select-trigger flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 text-start font-bold outline-none focus-visible:ring-2 focus-visible:ring-[var(--sketch-select-accent,#D9722B)]/60 disabled:cursor-not-allowed disabled:opacity-50 ${triggerTheme} ${className}`}
        {...dataAttributes}
      >
        <span className={`min-w-0 flex-1 truncate ${selected || value ? '' : 'opacity-50'}`}>
          {triggerLabel}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 opacity-60 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open &&
        createPortal(
          <>
            <div
              aria-hidden="true"
              onMouseDown={() => closeMenu()}
              className="fixed inset-0 z-[99] bg-black/40 sm:bg-transparent"
            />
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              dir={dir}
              onKeyDown={handleMenuKeyDown}
              style={{
                ...(placement.mode === 'sheet'
                  ? null
                  : {
                      left: placement.left,
                      width: placement.width,
                      top: placement.top,
                      bottom: placement.bottom,
                    }),
                ...(menuFontFamily ? { fontFamily: menuFontFamily } : null),
              }}
              className={
                placement.mode === 'sheet'
                  ? `fixed inset-x-3 bottom-3 z-[100] max-h-[55dvh] overflow-y-auto overscroll-contain rounded-2xl border-2 p-1.5 shadow-2xl ${menuTheme}`
                  : `fixed z-[100] max-h-[240px] overflow-y-auto overscroll-contain rounded-xl border-2 p-1 shadow-xl ${menuTheme}`
              }
            >
              {placement.mode === 'sheet' && (
                <div aria-hidden="true" className="mx-auto mb-1.5 mt-1 h-1.5 w-10 rounded-full bg-current opacity-20" />
              )}
              {options.map((option) => {
                const showGroup = option.group !== undefined && option.group !== lastGroup;
                lastGroup = option.group;
                const isSelected = option.value === value;
                return (
                  <React.Fragment key={`${option.group ?? ''}:${option.value}`}>
                    {showGroup && (
                      <div className="px-3 pb-1 pt-2.5 text-[11px] font-black uppercase tracking-wide opacity-50">
                        {option.group}
                      </div>
                    )}
                    <button
                      ref={(el) => {
                        if (el) optionRefs.current.set(option.value, el);
                        else optionRefs.current.delete(option.value);
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={option.disabled}
                      data-sketch-option-value={option.value}
                      onClick={() => pick(option)}
                      style={
                        isSelected && accentColor
                          ? {
                              backgroundColor: `color-mix(in srgb, ${accentColor} 10%, transparent)`,
                            }
                          : undefined
                      }
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-start text-sm outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:py-2 ${
                        isSelected
                          ? `${accentColor ? '' : 'bg-[#D9722B]/[0.07]'} font-black`
                          : `font-bold ${optionHover}`
                      }`}
                    >
                      <span className="min-w-0 flex-1 leading-snug">{option.label}</span>
                      {isSelected && (
                        <Check
                          className={`h-4 w-4 shrink-0 ${accentColor ? '' : 'text-[#D9722B]'}`}
                          style={accentColor ? { color: accentColor } : undefined}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </React.Fragment>
                );
              })}
              {options.length === 0 && (
                <div className="px-3 py-2.5 text-sm font-bold opacity-50">—</div>
              )}
            </div>
          </>,
          document.body,
        )}
    </div>
  );
};

export default SketchSelect;
