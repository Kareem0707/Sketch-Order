// Sketch Order — MobileScrollExperience (Module 5, mobile scroll).
//
// Mobile (<768px) companions to the drafting-pen engine
// (DraftingScrollEngine owns the 3px ink ruler under the header):
//  - MobileSectionPill: floating section pill that appears after
//    160px of scroll, naming the section currently under the header
//    (IntersectionObserver band), tap opens a vaul bottom sheet with
//    the six quick-jump rows.
//  - MobileBackToTop: circular ink-progress button after 500px, on
//    the inline-start side at bottom-[86px] — exactly opposite the
//    support orb (inline-end, bottom-[86px], 52px).
//  - BlueprintSectionSpine: dashed pencil spine + orange ink fill
//    scrubbed by the section's own scroll progress, pinned to the
//    inline-start edge of the steps / pricing sections (mobile only;
//    desktop already has the fixed xl spine).
//
// Section numbering is the Module 5 spec order (01 البداية …
// 06 الباقات). Note the page order differs: core-features renders
// before drafting-steps, so scrolling passes 01 -> 02 -> 05 -> 03 ->
// 04 -> 06. The pill/sheet keep the spec numbers; active tracking is
// by real page position, so the label is always the section on
// screen. Labels are Arabic literals, same precedent as
// DRAFTING_NODES in DraftingScrollEngine (no i18n keys yet).
//
// Motion: `m` from motion/react-m; App provides LazyMotion +
// MotionConfig reducedMotion="user". Transform/opacity/pathLength
// only. Reduced motion: pill/button fade without travel, jumps are
// instant, spine ink renders complete.
import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'motion/react';
import { div as MDiv, path as MPath, span as MSpan } from 'motion/react-m';
import { Drawer } from 'vaul';
import { ArrowUp, Check, ChevronDown, ChevronLeft } from 'lucide-react';
import { DOCK_OVERLAY_EVENT, useDockOverlaySignal } from '../../lib/dockOverlay';
import { playClick } from '../../utils/soundEffects';

export interface MobileSection {
  id: string;
  num: string;
  label: string;
}

export const MOBILE_SECTIONS: MobileSection[] = [
  { id: 'story-chaos', num: '01', label: 'البداية' },
  { id: 'store-playground', num: '02', label: 'القوالب' },
  { id: 'drafting-steps', num: '03', label: 'الخطوات' },
  { id: 'split-simulator', num: '04', label: 'المقارنة' },
  { id: 'core-features', num: '05', label: 'المميزات' },
  { id: 'pricing-plans', num: '06', label: 'الباقات' },
];

const MOBILE_QUERY = '(max-width: 767px)';

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia(MOBILE_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isMobile;
}

function jumpToSection(id: string, reduce: boolean | null) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({
    behavior: reduce ? 'auto' : 'smooth',
    block: 'start',
  });
}

/* ------------------------------------------------------------------ */
/* Floating section pill + bottom-sheet quick jump                     */
/* ------------------------------------------------------------------ */

export const MobileSectionPill: React.FC<{ rtl: boolean }> = ({ rtl }) => {
  const isMobile = useIsMobile();
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);
  const [activeId, setActiveId] = useState(MOBILE_SECTIONS[0].id);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Headline clearance: the pill docks at top-[62px] (54px header +
  // 8px), which is exactly where a section headline sits as its top
  // scrolls under the header (04 المقارنة / 06 الباقات / FAQ). While
  // any h1/h2 — or a tracked section top — is inside the pill band,
  // the pill hides instead of covering the headline.
  const [headlineNear, setHeadlineNear] = useState(false);
  const headlineNearRef = useRef(false);

  // Retract the floating dock while the sheet is up (same signal the
  // order modal / image modal use).
  useDockOverlaySignal(sheetOpen);

  // Module 4 z-index fix: the section pill must NEVER overlap an open
  // overlay (LivePreviewModal / BuyStoreModal / any drawer). Track the
  // shared dock-overlay count AND watch for body scroll-lock as a
  // fallback for overlays that lock without signalling.
  const [overlayOpen, setOverlayOpen] = useState(false);
  useEffect(() => {
    let count = 0;
    const sync = () => {
      const locked =
        document.body.style.overflow === 'hidden' ||
        document.documentElement.style.overflow === 'hidden';
      setOverlayOpen(count > 0 || locked);
    };
    const onSignal = (e: Event) => {
      const open = (e as CustomEvent<{ open: boolean }>).detail?.open;
      count = Math.max(0, count + (open ? 1 : -1));
      sync();
    };
    window.addEventListener(DOCK_OVERLAY_EVENT, onSignal);
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    sync();
    return () => {
      window.removeEventListener(DOCK_OVERLAY_EVENT, onSignal);
      observer.disconnect();
    };
  }, []);

  useMotionValueEvent(scrollY, 'change', (v) => {
    const next = v > 160;
    if (next !== visibleRef.current) {
      visibleRef.current = next;
      setVisible(next);
    }
  });

  // Active section via IntersectionObserver: a band just under the
  // header (top 12%..38% of the viewport). store-playground is nested
  // inside story-chaos, so both can intersect the band at once — the
  // one whose top is lowest (deepest into the page) wins.
  useEffect(() => {
    if (!isMobile) return;
    const intersecting = new Set<string>();
    let observer: IntersectionObserver | null = null;
    let retry: number | undefined;

    const pick = () => {
      let best: string | null = null;
      let bestTop = -Infinity;
      intersecting.forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        const top = el.getBoundingClientRect().top;
        // Activate once the section top passes 200px (just under the
        // header + pill). A taller threshold flips to القوالب the
        // moment the pill appears, so 01 البداية would never show.
        if (top <= 200 && top > bestTop) {
          bestTop = top;
          best = id;
        }
      });
      if (best) setActiveId(best);
    };

    const observe = () => {
      observer?.disconnect();
      intersecting.clear();
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) intersecting.add(entry.target.id);
            else intersecting.delete(entry.target.id);
          });
          pick();
        },
        { rootMargin: '-12% 0px -62% 0px', threshold: 0 },
      );
      let missing = false;
      MOBILE_SECTIONS.forEach((section) => {
        const el = document.getElementById(section.id);
        if (el) observer?.observe(el);
        else missing = true;
      });
      // Sections all mount with the home view, but a late image/font
      // swap can move things; one re-observe settles the band.
      if (missing) retry = window.setTimeout(observe, 600);
    };

    observe();

    // Tall sections stay inside the IO band for thousands of px, so
    // IO alone goes stale (the nested playground crosses the 200px
    // activation line without an IO event). IO maintains the
    // intersecting set; a passive rAF-throttled scroll listener only
    // re-picks among that set.
    // Headline-clearance check (see headlineNear above). Heading
    // list is cached and refreshed at most every 1.5s (sections
    // mount/unmount with route changes); rect reads run inside the
    // same rAF-throttled scroll handler as pick().
    let headings: Element[] = [];
    let headingsAt = 0;
    const checkClearance = () => {
      const now = performance.now();
      if (now - headingsAt > 1500) {
        headingsAt = now;
        headings = Array.from(document.querySelectorAll('h1, h2'));
      }
      // Pill band: docked 62px..~100px; pad to 54..116 so it fades
      // out before touching a headline and back in after it passes.
      let near = headings.some((el) => {
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.top < 116 && r.bottom > 54;
      });
      if (!near) {
        near = MOBILE_SECTIONS.some((section) => {
          const el = document.getElementById(section.id);
          if (!el) return false;
          const top = el.getBoundingClientRect().top;
          return top > 54 && top < 150;
        });
      }
      if (near !== headlineNearRef.current) {
        headlineNearRef.current = near;
        setHeadlineNear(near);
      }
    };
    checkClearance();

    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        pick();
        checkClearance();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    return () => {
      observer?.disconnect();
      if (retry) window.clearTimeout(retry);
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [isMobile]);

  if (!isMobile) return null;

  const active =
    MOBILE_SECTIONS.find((s) => s.id === activeId) ?? MOBILE_SECTIONS[0];

  const handleJump = (id: string) => {
    playClick();
    setSheetOpen(false);
    // Vaul holds the body scroll lock until the sheet finishes
    // closing; jump after it releases (instant under reduced motion,
    // where the sheet still animates but the page jump must not).
    window.setTimeout(() => jumpToSection(id, reduce), reduce ? 60 : 340);
  };

  return (
    <>
      <AnimatePresence>
        {visible && !sheetOpen && !overlayOpen && (
          <MDiv
            key="section-pill"
            data-mobile-section-pill
            className="pointer-events-none fixed inset-x-0 top-[62px] z-40 flex justify-center md:hidden"
            initial={
              reduce ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.94 }
            }
            animate={
              headlineNear
                ? reduce
                  ? { opacity: 0 }
                  : { opacity: 0, y: -14, scale: 0.94 }
                : { opacity: 1, y: 0, scale: 1 }
            }
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26, mass: 0.6 }}
          >
            <button
              type="button"
              onClick={() => {
                playClick();
                setSheetOpen(true);
              }}
              aria-label={`القسم الحالي: ${active.num} ${active.label} — فتح التنقل السريع`}
              aria-haspopup="dialog"
              aria-hidden={headlineNear || undefined}
              tabIndex={headlineNear ? -1 : undefined}
              className={`${headlineNear ? 'pointer-events-none' : 'pointer-events-auto'} flex items-center gap-2 rounded-full border border-[#141517]/15 bg-white/85 py-1.5 pe-3 ps-1.5 shadow-[0_10px_28px_rgba(20,21,23,0.18)] backdrop-blur-xl backdrop-saturate-150 transition-transform active:scale-95 dark:border-white/15 dark:bg-[#1C1C1C]/85`}
            >
              <span className="flex h-6 min-w-8 items-center justify-center rounded-full bg-[#F97316] px-1.5 text-[11px] font-black text-white">
                {active.num}
              </span>
              <span className="relative block h-5 min-w-14 overflow-hidden text-start">
                <AnimatePresence mode="popLayout" initial={false}>
                  <MSpan
                    key={active.id}
                    className="block text-[13px] font-black leading-5 text-[#141517] dark:text-white"
                    initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {active.label}
                  </MSpan>
                </AnimatePresence>
              </span>
              <ChevronDown
                className="h-3.5 w-3.5 text-[#F97316]"
                strokeWidth={2.6}
              />
            </button>
          </MDiv>
        )}
      </AnimatePresence>

      <Drawer.Root open={sheetOpen} onOpenChange={setSheetOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[75] bg-black/45 backdrop-blur-[2px]" />
          <Drawer.Content
            dir={rtl ? 'rtl' : 'ltr'}
            data-mobile-section-sheet
            aria-label="التنقل السريع بين أقسام الصفحة"
            className="fixed inset-x-0 bottom-0 z-[80] mx-auto flex w-full max-w-xl flex-col rounded-t-[28px] border-t-2 border-[#141517] bg-[#FAF9F6] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-18px_48px_rgba(20,21,23,0.3)] outline-none dark:border-[#333333] dark:bg-[#1C1C1C]"
          >
            <Drawer.Handle className="mx-auto mb-3 h-1.5 w-12 shrink-0 rounded-full bg-[#141517]/20 dark:bg-white/20" />
            <Drawer.Title className="text-base font-black text-[#141517] dark:text-white">
              التنقل السريع
            </Drawer.Title>
            <Drawer.Description className="mb-3 text-xs font-bold text-[#141517]/60 dark:text-white/60">
              اختر قسمًا للانتقال إليه مباشرة
            </Drawer.Description>
            <div className="flex flex-col gap-2">
              {MOBILE_SECTIONS.map((section) => {
                const isActive = section.id === active.id;
                return (
                  <button
                    key={section.id}
                    type="button"
                    data-section-jump={section.id}
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => handleJump(section.id)}
                    className={`flex w-full items-center gap-3 rounded-2xl border-2 px-3 py-3 text-start transition-transform active:scale-[0.98] ${
                      isActive
                        ? 'border-[#F97316] bg-[#F97316]/10'
                        : 'border-[#141517]/12 bg-white dark:border-white/12 dark:bg-[#262626]'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-10 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                        isActive
                          ? 'bg-[#F97316] text-white'
                          : 'bg-[#141517]/8 text-[#141517]/70 dark:bg-white/10 dark:text-white/70'
                      }`}
                    >
                      {section.num}
                    </span>
                    <span className="flex-1 text-sm font-black text-[#141517] dark:text-white">
                      {section.label}
                    </span>
                    {isActive ? (
                      <Check
                        className="h-4 w-4 shrink-0 text-[#F97316]"
                        strokeWidth={3}
                      />
                    ) : (
                      <ChevronLeft
                        className="h-4 w-4 shrink-0 text-[#141517]/40 ltr:-scale-x-100 dark:text-white/40"
                        strokeWidth={2.6}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
};

/* ------------------------------------------------------------------ */
/* Circular ink-progress back-to-top (opposite the support orb)        */
/* ------------------------------------------------------------------ */

export const MobileBackToTop: React.FC = () => {
  const isMobile = useIsMobile();
  const reduce = useReducedMotion();
  const { scrollY, scrollYProgress } = useScroll();
  const ink = useSpring(scrollYProgress, {
    stiffness: 160,
    damping: 28,
    mass: 0.4,
  });
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);

  useMotionValueEvent(scrollY, 'change', (v) => {
    const next = v > 500;
    if (next !== visibleRef.current) {
      visibleRef.current = next;
      setVisible(next);
    }
  });

  if (!isMobile) return null;

  return (
    <AnimatePresence>
      {visible && (
        <MDiv
          key="back-to-top"
          className="fixed bottom-[86px] start-3 z-[70] md:hidden"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.8 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.8 }}
          transition={{ type: 'spring', stiffness: 320, damping: 24, mass: 0.6 }}
        >
          <button
            type="button"
            data-mobile-back-to-top
            aria-label="العودة إلى أعلى الصفحة"
            onClick={() => {
              playClick();
              window.scrollTo({
                top: 0,
                behavior: reduce ? 'auto' : 'smooth',
              });
            }}
            className="relative flex h-[52px] w-[52px] items-center justify-center rounded-full border border-white/60 bg-white/70 shadow-[0_12px_32px_rgba(20,21,23,0.25),inset_0_1px_0_rgba(255,255,255,0.7)] backdrop-blur-xl backdrop-saturate-150 transition-transform active:scale-95 dark:border-white/15 dark:bg-[#1C1C1C]/70"
          >
            <svg
              aria-hidden="true"
              className="absolute inset-0 h-full w-full -rotate-90"
              viewBox="0 0 52 52"
              fill="none"
            >
              <circle
                cx="26"
                cy="26"
                r="23"
                className="stroke-[#141517] dark:stroke-white"
                strokeOpacity={0.12}
                strokeWidth={3}
              />
              <MPath
                d="M26 3 A23 23 0 1 1 25.9 3"
                stroke="#F97316"
                strokeWidth={3}
                strokeLinecap="round"
                style={{ pathLength: ink }}
              />
            </svg>
            <ArrowUp
              className="h-5 w-5 text-[#141517] dark:text-white"
              strokeWidth={2.6}
            />
          </button>
        </MDiv>
      )}
    </AnimatePresence>
  );
};

/* ------------------------------------------------------------------ */
/* Blueprint spine inside a section (steps / pricing, mobile only)     */
/* ------------------------------------------------------------------ */

const SPINE_NODE_TOPS = ['4%', '50%', '96%'];

export const BlueprintSectionSpine: React.FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 82%', 'end 58%'],
  });
  const ink = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 26,
    mass: 0.4,
  });
  const [litCount, setLitCount] = useState(reduce ? 3 : 0);
  const litRef = useRef(litCount);

  useMotionValueEvent(ink, 'change', (v) => {
    const next = v >= 0.92 ? 3 : v >= 0.46 ? 2 : v >= 0.02 ? 1 : 0;
    if (next !== litRef.current) {
      litRef.current = next;
      setLitCount(next);
    }
  });

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-blueprint-section-spine
      className="pointer-events-none absolute inset-y-10 start-[5px] z-10 w-[6px] text-[#141517] dark:text-white md:hidden"
    >
      <svg
        className="h-full w-full overflow-visible"
        viewBox="0 0 6 100"
        preserveAspectRatio="none"
        fill="none"
      >
        {/* Dashed pencil track */}
        <path
          d="M3 0 V100"
          stroke="currentColor"
          strokeOpacity={0.16}
          strokeWidth={2}
          strokeDasharray="2 3"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {/* Orange ink, scrubbed by the section's own progress */}
        <MPath
          d="M3 0 V100"
          stroke="#F97316"
          strokeWidth={2.5}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          style={{ pathLength: reduce ? 1 : ink }}
        />
      </svg>
      {SPINE_NODE_TOPS.map((top, i) => (
        <span
          key={top}
          className={`absolute start-1/2 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-colors duration-300 rtl:translate-x-1/2 ${
            i < litCount
              ? 'border-[#F97316] bg-[#F97316] shadow-[0_0_8px_rgba(249,115,22,0.65)]'
              : 'border-[#141517]/30 bg-white dark:border-white/30 dark:bg-[#1C1C1C]'
          }`}
          style={{ top }}
        />
      ))}
    </div>
  );
};
