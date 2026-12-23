// SmartHeroBanner (HD media, Layer 2 — 2026-12-12).
//
// Image-led hero that never stretches a soft source across a desktop:
//   Mode A — delivered image is high-res landscape
//            (naturalWidth >= 1280 && ratio >= 1.25): full-bleed
//            aspect-[16/7] card, RTL auto-scrim (dark on the text side),
//            SVG micro-grain, headline/CTA over the scrim.
//   Mode B — portrait / low-res source AND container >= 1024px: split
//            studio hero. The image sits in its own rounded frame at a
//            bounded size (never upscaled to full-bleed), over a blurred
//            ambient echo of itself; copy takes the RTL-start column.
//   Mobile — container < 1024px: the caller's existing mobile hero
//            geometry (mobileClassName), hero-mobile slot, no split.
//
// Slot choice is by MEASURED CONTAINER width, not viewport: the preview
// modal renders a 358px phone inside a desktop viewport (must fetch
// hero-mobile) and a ~1352px desktop storefront (must fetch
// hero-desktop). The image is held until the first layout-effect measure
// (synchronous, pre-paint) so the browser never starts fetching the
// wrong candidate. Callers in scaled gallery cards must NOT use this
// component — their 1280px virtual canvas would measure as "desktop"
// while painting at ~360px; cards keep the mini hero on the
// product-card slot.
//
// Classification subtlety: naturalWidth describes the DELIVERED image
// (the srcSet candidate the browser picked), not the source file. With
// the hero-desktop slot the CDN is asked for up to 2048w, so a low-res
// merchant upload served as a data: URL reports its true size (Mode B
// catches it), but a CDN that upscales a small original could report a
// large naturalWidth while still looking soft (Mode A would keep it).
// The threshold stands as spec'd; the demo catalog is audited to wide
// >=1920 sources separately.
//
// No permanent fractional transform / will-change at rest on the hero
// image; the only transform is the Mode B ambient echo (blurred
// backdrop, static) and hover-only CTA motion, both inert under
// prefers-reduced-motion via motion-reduce:transition-none.
import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { SmartStoreImage } from './SmartStoreImage';
import { AutoFitText } from './AutoFitText';
import { deriveSafePalette } from '../../utils/theme-contrast';

export type SmartHeroScrim = 'rtl' | 'bottom' | 'dark' | 'gradient' | 'none';
export type SmartHeroAlign = 'start' | 'center' | 'bottom';

export interface SmartHeroBannerProps {
  src: string;
  alt: string;
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  ctaLabel?: ReactNode;
  onCta?: () => void;
  /** 'desktop-container' hides the CTA on mobile compositions (modal
   *  phone inside a desktop viewport). 'desktop-viewport' is a
   *  deprecated alias with the same container/prop-driven behaviour —
   *  viewport breakpoint classes never decide storefront structure
   *  (Wave 5 TPL-8). */
  ctaVisibility?: 'always' | 'desktop-container' | 'desktop-viewport';
  /** Caller-decided mobile composition (framed phone preview, cover
   *  stage): true forces the mobile hero + hides desktop-only CTA,
   *  false forces desktop, undefined = measured container width. */
  isMobile?: boolean;
  /** Extra subtitle classes (e.g. desktop-only subtitle). */
  subtitleClassName?: string;
  /** Accent (CTA/badge surface) + its contrast text colour. The
   *  banner re-derives the ink-safe pair via deriveSafePalette, so a
   *  raw mid-tone accent can never put unreadable text on the CTA. */
  accent: string;
  onAccent: string;
  /** Store surface colour — Mode B backdrop base + copy colour source. */
  surface: string;
  textColor: string;
  /** Real trust/delivery copy only; omit when the store has none. */
  trustBadges?: string[];
  scrim?: SmartHeroScrim;
  align?: SmartHeroAlign;
  /** Extra classes on the outer frame (margins, reveal, store-hero…). */
  className?: string;
  /** Mobile (<1024px container) frame geometry — the caller's existing
   *  mobile hero classes (height, radius…). Desktop Mode A/B geometry
   *  is owned by this component. */
  mobileClassName?: string;
  /** Overlay slot (transparent-header row, slider dots, countdown
   *  boxes…). Rendered above the scrim in every mode. */
  children?: ReactNode;
  /** data-* / aria passthrough for probes. */
  dataAttrs?: Record<string, string>;
  /** Virtual-canvas callers only (Studio wide preview): the caller has
   *  already decided this is the desktop composition — a 1280px frame
   *  scaled to >=0.85, or the fullscreen live preview in a 768px column
   *  — so the measured rect would misclassify it as mobile. Forces the
   *  hero-desktop slot + Mode A/B classification regardless of measured
   *  width. Live storefronts / demo modal must NOT set this: they are
   *  real containers and measurement is the truth there. */
  forceDesktop?: boolean;
}

const DESKTOP_MIN = 1024;

const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E\")";

export function SmartHeroBanner({
  src,
  alt,
  title,
  subtitle,
  badge,
  ctaLabel,
  onCta,
  ctaVisibility = 'always',
  subtitleClassName = '',
  accent,
  onAccent: _onAccent,
  surface,
  textColor,
  trustBadges,
  scrim = 'rtl',
  align = 'start',
  className = '',
  mobileClassName = 'min-h-[215px] rounded-[24px]',
  children,
  dataAttrs,
  forceDesktop = false,
  isMobile,
}: SmartHeroBannerProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  // null until the first measure — the <img> is held so no wrong-slot
  // fetch starts (see header). useLayoutEffect runs pre-paint, so this
  // costs no visible flash; the frame reserves its height meanwhile.
  const [containerW, setContainerW] = useState<number | null>(null);
  // null until onLoad classifies; default render is Mode A geometry so a
  // high-res hero (the common demo case) never jumps after load.
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => {
      // Layout width, NEVER the scaled rect: in the desktop miniature
      // (1280px canvas transform-scaled onto a phone) the rect reads
      // ~377px and the hero classified itself mobile — mobile scrim /
      // copy layout + hero-mobile image slot inside a desktop preview
      // (measured 2026-12-14, all 5 image-led flagships). offsetWidth
      // is the unscaled canvas width in every frame.
      const w = el.offsetWidth;
      if (w > 0) {
        setContainerW((prev) => (prev === null || Math.abs(prev - w) > 1 ? w : prev));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A new src re-arms classification (slider heroes swap images).
  const [classifiedSrc, setClassifiedSrc] = useState(src);
  if (classifiedSrc !== src) {
    setClassifiedSrc(src);
    setNatural(null);
  }

  const isDesktop =
    isMobile !== undefined
      ? !isMobile
      : forceDesktop || (containerW !== null && containerW >= DESKTOP_MIN);
  const slot = isDesktop ? 'hero-desktop' : 'hero-mobile';
  const ratio = natural && natural.h > 0 ? natural.w / natural.h : null;
  const isHighResLandscape =
    natural !== null && natural.w >= 1280 && ratio !== null && ratio >= 1.25;
  const modeB = isDesktop && natural !== null && !isHighResLandscape;

  const handleLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth > 0) {
      setNatural({ w: img.naturalWidth, h: img.naturalHeight });
    }
  };

  // Module 3: never trust the raw accent/text pair — derive the
  // ink-safe accent surface (>=7:1), 7:1 title text and 4.5:1 muted
  // for the split (Mode B) copy from whatever the caller passed.
  // Idempotent for callers already passing accentStrong + its ink.
  const palette = deriveSafePalette({ accent, bgPage: surface, cardBg: surface, textColor });
  // Prop/measure-driven, never a viewport breakpoint: isMobile (or the
  // measured container) already decided isDesktop above.
  const ctaDisplay =
    ctaVisibility === 'always' ? 'inline-flex' : isDesktop ? 'inline-flex' : 'hidden';
  const cta = ctaLabel ? (
    onCta ? (
      <button
        type="button"
        data-primary-cta
        onClick={onCta}
        className={`hero-cascade-160 mt-1 ${ctaDisplay} ${isDesktop ? 'h-[52px]' : 'h-[46px]'} w-fit items-center rounded-full px-7 text-[15px] font-black whitespace-nowrap shadow-lg`}
        style={{ backgroundColor: palette.accentStrong, color: palette.accentInk }}
      >
        {ctaLabel}
      </button>
    ) : (
      <span
        className={`hero-cascade-160 mt-1 ${ctaDisplay} ${isDesktop ? 'h-[52px]' : 'h-[46px]'} w-fit items-center rounded-full px-7 text-[15px] font-black whitespace-nowrap shadow-lg`}
        style={{ backgroundColor: palette.accentStrong, color: palette.accentInk }}
      >
        {ctaLabel}
      </span>
    )
  ) : null;

  const trust =
    trustBadges && trustBadges.length > 0 ? (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {trustBadges.map((label) => (
          <span
            key={label}
            className="inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-black whitespace-nowrap"
            style={{
              borderColor: modeB ? palette.borderStrong : 'rgba(255,255,255,0.5)',
              color: modeB ? palette.text : '#FFFFFF',
              backgroundColor: modeB ? 'transparent' : 'rgba(0,0,0,0.45)',
            }}
          >
            {label}
          </span>
        ))}
      </div>
    ) : null;

  const copy = (onImage: boolean) => (
    <>
      {badge ? <span className="flex max-w-full min-w-0 [&>*]:max-w-full [&>*]:truncate">{badge}</span> : null}
      <AutoFitText
        as="div"
        maxLines={2}
        minPx={isDesktop ? 28 : 22}
        data-fx-headline=""
        className={`hero-cascade-0 w-full max-w-full font-heading font-black leading-[1.15] ${
          isDesktop ? 'text-[clamp(2.75rem,4cqw,4.5rem)]' : 'text-[clamp(1.75rem,8.5cqw,2.75rem)] leading-[1.18]'
        } ${onImage ? 'text-white drop-shadow-sm' : ''}`}
        style={onImage ? undefined : { color: palette.text }}
      >
        {title}
      </AutoFitText>
      {subtitle ? (
        <p
          className={`hero-cascade-90 line-clamp-2 font-bold ${
            isDesktop ? 'max-w-xl text-[17px] leading-relaxed' : 'max-w-[320px] text-sm leading-[1.5]'
          } ${onImage ? 'text-white/85' : ''} ${subtitleClassName}`}
          style={onImage ? undefined : { color: palette.muted }}
        >
          {subtitle}
        </p>
      ) : null}
      {trust}
      {cta}
    </>
  );

  // ---- Mode B: split studio hero (desktop, portrait/low-res) ----
  if (modeB) {
    const portrait = ratio !== null && ratio < 1;
    return (
      <div
        ref={frameRef}
        dir="rtl"
        data-smart-hero="mode-b"
        {...dataAttrs}
        className={`@container relative grid h-[480px] min-h-[480px] grid-cols-12 overflow-hidden rounded-[24px] @[80rem]:h-[540px] @[80rem]:min-h-[540px] ${className}`}
        style={{ backgroundColor: surface }}
      >
        {/* Blurred ambient echo of the same image over the store surface. */}
        <SmartStoreImage
          src={src}
          slot="thumbnail"
          alt=""
          aria-hidden="true"
          loading="lazy"
          fetchPriority="low"
          className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-3xl [animation:none]"
        />
        <div className="relative z-10 col-span-5 flex min-w-0 flex-col items-start justify-center gap-3 p-8">
          {copy(false)}
        </div>
        <div className="relative z-10 col-span-7 flex items-center justify-center p-8">
          <SmartStoreImage
            src={src}
            slot={slot}
            alt={alt}
            loading="eager"
            decoding="sync"
            fetchPriority="high"
            onLoad={handleLoad}
            className={`w-full max-w-[520px] overflow-hidden rounded-[20px] border border-white/15 object-cover shadow-2xl [animation:none] ${
              portrait ? 'aspect-[4/5] max-h-[520px]' : 'aspect-[16/10]'
            }`}
          />
        </div>
        {children}
      </div>
    );
  }

  // ---- Mode A (desktop) / mobile full-width ----
  const scrimEl =
    scrim === 'rtl' ? (
      <div className="absolute inset-0 bg-gradient-to-l from-black/75 via-black/35 to-transparent" />
    ) : scrim === 'bottom' ? (
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
    ) : scrim === 'dark' ? (
      <div className="absolute inset-0 bg-black/55" />
    ) : scrim === 'gradient' || scrim === 'none' ? (
      <div
        className="absolute inset-0"
        style={{ background: `linear-gradient(to top, rgba(0,0,0,0.55), transparent 55%), linear-gradient(to top, ${/^#[0-9a-f]{6}$/i.test(palette.accentStrong) ? `${palette.accentStrong}D9` : palette.accentStrong}, transparent 70%)` }}
      />
    ) : null;

  // Header clearance (Module 3): copy starts below the transparent-
  // header overlay row (~48-56px) in every align mode. Desktop gets
  // symmetric bottom padding (optically centred in the remaining
  // box); mobile heroes are ~215px, so clearance there is top-only
  // or badge+title+subtitle+CTA would clip.
  const copyWrap =
    align === 'center'
      ? 'absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 overflow-hidden p-4 pt-14 pb-4 text-center @[64rem]:p-8 @[64rem]:pt-20 @[64rem]:pb-20'
      : align === 'bottom'
        ? 'absolute inset-x-0 bottom-0 z-10 flex max-h-full flex-col items-start gap-1 overflow-hidden p-2.5 pt-14 @[64rem]:gap-2 @[64rem]:p-8 @[64rem]:pt-20'
        : 'absolute inset-0 z-10 flex flex-col items-start justify-center gap-1 overflow-hidden p-2.5 pt-14 pb-4 @[64rem]:gap-2 @[64rem]:p-8 @[64rem]:pt-20 @[64rem]:pb-20';

  const frameStyle: CSSProperties = isDesktop ? { backgroundColor: surface } : { backgroundColor: surface, minHeight: 320 };
  return (
    <div
      ref={frameRef}
      dir="rtl"
      data-smart-hero={isDesktop ? 'mode-a' : 'mobile'}
      {...dataAttrs}
      className={`@container relative shrink-0 overflow-hidden ${
        isDesktop
          ? 'h-[480px] min-h-[480px] rounded-[24px] @[80rem]:h-[540px] @[80rem]:min-h-[540px]'
          : mobileClassName
      } ${className}`}
      style={frameStyle}
    >
      {(containerW !== null || forceDesktop) && (
        <>
          {/* M1: themed surface shimmer while the hero photo loads —
              never a black void (Naseem modal repro). */}
          {natural === null && (
            <div aria-hidden="true" className="worker-d-hero-shimmer absolute inset-0" style={{ backgroundColor: surface }} />
          )}
          <SmartStoreImage
            src={src}
            slot={slot}
            alt={alt}
            loading="eager"
            decoding="sync"
            fetchPriority="high"
            onLoad={handleLoad}
            className="absolute inset-0 h-full w-full overflow-hidden object-cover [animation:none]"
          />
        </>
      )}
      {scrimEl}
      {/* SVG micro-grain: kills banding on the scrim, near-invisible. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.025]"
        style={{ backgroundImage: GRAIN }}
      />
      {children}
      <div className={copyWrap}>{copy(true)}</div>
    </div>
  );
}

export default SmartHeroBanner;
