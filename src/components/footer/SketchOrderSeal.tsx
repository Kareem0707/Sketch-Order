// Sketch Order — SketchOrderSeal (Module 11, 2026-12-12 upgrade).
//
// Mascot signature seal capsule: Kareem's thumbs-up mascot medallion +
// "مبني بـ Sketch Order" with a hand-drawn orange ink underline, launch
// arrow, and an inverted-contrast hover tooltip ("عايز متجر زي ده في
// 15 دقيقة؟"). Replaces the Phase-4 pen-nib + orange-dot capsule.
//
// Modes (signatureMode):
//   standard   — full capsule + underline draw + tooltip.
//   minimal    — compact medallion + "Sketch Order" only (no tooltip).
//   whitelabel — renders null.
//
// themeMode 'light' | 'dark' is threaded from SketchSignatureFooter's
// resolvedTheme (dark-contrast style forces dark). When the prop is
// absent (standalone use) it derives from the nearest ancestor
// footer[data-theme], defaulting to light.
//
// Link: SITE_URL (src/config/siteUrl.ts) +
// /?utm_source=store_footer&utm_medium=signature_seal&ref=${storeSlug}
// (ref omitted when no storeSlug — platform variant). NEVER
// sketchorder.com (not Kareem's domain).
//
// Touch: tap navigates directly (10ms haptic tick); the tooltip only
// shows under @media (hover:hover) and (pointer:fine) / focus-visible.
// All interaction CSS lives in ./seal.css (.so-seal*), imported below
// so it ships with this chunk on every surface — the live tenant
// store never loads platform.css, where the block used to live, so
// its seal tooltip had no hidden rest state there.
//
// ASSET: /brand/sketch-order-mascot-seal.png (122×128 transparent,
// in the repo). Do NOT point this at the .webp twin: binary files do
// not survive the UTF-8-only GitHub push, so the twin 404s live and
// the pop-out renders as a broken white tall box (same reason
// SupportLauncher keeps support-mascot.png). Plain <img>, never
// SmartStoreImage: a copy-locked brand mark must never be swapped
// for a niche-bank product photo by the image error fallback.
import './seal.css';
import { SITE_URL } from '../../config/siteUrl';
import { useEffect, useRef, useState } from 'react';
import { useStoreLanguage } from '../storefront/storeLanguage';
import { useLanguage } from '../../i18n';
import type { Transition } from 'motion/react';
import { ArrowUpLeft } from 'lucide-react';

export type SketchOrderSealMode = 'standard' | 'minimal' | 'whitelabel';
export type SketchOrderSealThemeMode = 'light' | 'dark';

/** Stamp spring shared by the seal + footer micro-motion. */
export const SPRING_STAMP: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 30,
  mass: 0.6,
};

export interface SketchOrderSealProps {
  storeSlug?: string;
  /** Canonical mode prop (existing API). */
  mode?: SketchOrderSealMode;
  /** Alias matching the footer/config vocabulary; wins over `mode`. */
  signatureMode?: SketchOrderSealMode;
  themeMode?: SketchOrderSealThemeMode;
  className?: string;
}

const MASCOT_SRC = '/brand/sketch-order-mascot-seal.png';

function sealHref(storeSlug?: string): string {
  const base = SITE_URL;
  const utm = 'utm_source=store_footer&utm_medium=signature_seal';
  return storeSlug ? `${base}/?${utm}&ref=${encodeURIComponent(storeSlug)}` : `${base}/?${utm}`;
}

export function SketchOrderSeal({ storeSlug, mode, signatureMode, themeMode, className }: SketchOrderSealProps) {
  // L1: seal chrome follows the store language inside a storefront
  // and the platform language elsewhere (either EN wins; the seal
  // text itself stays copy-locked in Arabic stores).
  const { lang: storeLang, st } = useStoreLanguage();
  const { lang: platformLang } = useLanguage();
  const sealEn = storeLang === 'en' || platformLang === 'en';
  const resolvedMode = signatureMode ?? mode ?? 'standard';
  const anchorRef = useRef<HTMLAnchorElement>(null);
  const [derivedTheme, setDerivedTheme] = useState<SketchOrderSealThemeMode>('light');

  // Derive from the surrounding footer only when no explicit prop.
  useEffect(() => {
    if (themeMode) return;
    const footer = anchorRef.current?.closest('footer[data-theme]');
    if (footer?.getAttribute('data-theme') === 'dark') setDerivedTheme('dark');
  }, [themeMode]);

  // Whitelabel renders null — the layout stays balanced because the
  // footer keeps its own Band 4 spacing (see SketchSignatureFooter).
  if (resolvedMode === 'whitelabel') return null;

  const dark = (themeMode ?? derivedTheme) === 'dark';
  const full = resolvedMode === 'standard';

  return (
    <a
      dir={sealEn ? 'ltr' : 'rtl'}
      ref={anchorRef}
      href={sealHref(storeSlug)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={sealEn ? 'Built with Sketch Order — create your store now' : 'مبني بمنصة سكتش أوردر — أنشئ متجرك الآن'}
      data-copy-locked
      data-seal-mode={resolvedMode}
      data-seal-theme={dark ? 'dark' : 'light'}
      onClick={() => {
        if (typeof navigator !== 'undefined') navigator.vibrate?.(10);
      }}
      className={`so-seal group relative inline-flex h-[34px] min-h-[34px] items-center gap-2 overflow-visible rounded-full border ps-[54px] pe-3.5 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F97316] active:scale-[0.97] ${
        dark
          ? 'border-white/[0.14] bg-white/[0.06] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_10px_24px_-12px_rgba(0,0,0,0.65)] hover:border-[#F97316]/55 hover:bg-white/[0.11]'
          : 'border-[#141517]/[0.11] bg-white/[0.92] text-[#141517] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_24px_-14px_rgba(20,21,23,0.35)] hover:border-[#F97316]/60 hover:bg-white'
      } ${className ?? ''}`}
    >
      {/* Mascot breakout: transparent PNG popping OUTSIDE the pill rim,
          no circle/box wrapper. Asset is 122x128 tight-cropped, so at
          50px display it carries ~2.4x density (crisp on Retina). */}
      <img
        src={MASCOT_SRC}
        alt=""
        aria-hidden="true"
        width={50}
        height={52}
        loading="eager"
        decoding="sync"
        draggable={false}
        className={`so-seal-mascot pointer-events-none absolute -top-[18px] start-1 h-[52px] w-[50px] shrink-0 select-none object-contain transition-transform duration-300 ease-out group-hover:-translate-y-1 group-hover:scale-105 ${
          dark
            ? 'drop-shadow-[0_4px_8px_rgba(0,0,0,0.55)] drop-shadow-[0_0_1px_rgba(255,255,255,0.28)]'
            : 'drop-shadow-[0_4px_6px_rgba(20,21,23,0.22)]'
        }`}
      />

      {full && <span className="shrink-0 text-[11px] font-bold opacity-70">{sealEn ? 'Built with' : st('مبني بـ')}</span>}

      <span dir="ltr" className="relative shrink-0 text-[12.5px] font-extrabold leading-none">
        Sketch Order
        {full && (
          <svg
            viewBox="0 0 100 4"
            fill="none"
            aria-hidden="true"
            preserveAspectRatio="none"
            className="absolute -bottom-[5px] start-0 h-[4px] w-full overflow-visible"
          >
            <path
              d="M2 2.6 Q 28 0.6, 56 2.2 T 98 1.8"
              pathLength={100}
              stroke="#F97316"
              strokeWidth="2"
              strokeLinecap="round"
              className="so-seal-ink"
            />
          </svg>
        )}
      </span>

      {full && (
        <ArrowUpLeft
          aria-hidden="true"
          strokeWidth={2.5}
          className="so-seal-arrow h-3 w-3 shrink-0 opacity-45 transition-all duration-200 group-hover:text-[#F97316] group-hover:opacity-100"
        />
      )}

      {/* Inverted-contrast tooltip — hover-capable fine pointers and
          keyboard focus only (CSS-gated in seal.css); mobile tap
          navigates straight through. */}
      {full && (
        <span
          role="tooltip"
          className={`so-seal-tip pointer-events-none absolute bottom-[calc(100%+22px)] left-1/2 z-50 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-[12px] font-bold shadow-[0_14px_30px_-10px_rgba(20,21,23,0.45)] ${
            dark ? 'bg-[#FAF9F6] text-[#141517]' : 'bg-[#141517] text-white'
          }`}
        >
          <span aria-hidden="true" className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F97316] opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#F97316]" />
          </span>
          <span>{sealEn ? 'Want a store like this in 15 minutes?' : 'عايز متجر زي ده في 15 دقيقة؟'}</span>
          <span aria-hidden="true" className="font-black text-[#F97316]">
            ←
          </span>
          <span
            aria-hidden="true"
            className={`absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 ${
              dark ? 'bg-[#FAF9F6]' : 'bg-[#141517]'
            }`}
          />
        </span>
      )}
    </a>
  );
}
