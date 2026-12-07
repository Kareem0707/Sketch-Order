// Floating Bottom Navigation (Item 10, 2026-12-07).
//
// Renders on ALL screen sizes (Item E, 2026-12-07: the old md:hidden
// rule hid it on desktop, so Kareem could never see it on his PC).
//
// Replaces the old dark pill dock (which lived in HeroSection). Five tabs —
// الرئيسية / القوالب / احببته (centre, elevated) / الاستوديو / لوحة التاجر.
// "اطلب متجرك" is NOT here: it stays the CTA in the top navbar, hero and
// template cards.
//
// The notch is REAL, not faked: the bar's background is an inline SVG
// <path> (a rounded rect whose top edge dips into a U-shaped concave
// cradle under the active tab, with cubic-Bézier fillets where the dip
// meets the flat edge). The path is rebuilt from the measured pixel width
// and the measured active-tab centre, so it stays pixel-perfect across
// widths and orientations. First/last tab: the dip shrinks and blends
// into the corner radius instead of clipping (see buildBarPath).
//
// The active tab's icon lives in a separate 48×48 white floating circle
// whose centre sits slightly above the bar's top edge; the circle's bottom
// edge stops ~7px short of the notch floor, so page background shows
// through the gap. The notch and the circle glide together on a
// 380ms cubic-bezier(0.4,0,0.2,1) tween driven by requestAnimationFrame;
// tab centres are measured via refs + ResizeObserver (RTL-safe: offsetLeft
// is physical, so no direction math is needed).
//
// Compact refinement (2026-12-07, Kareem + reference image): the bar is
// slim and wide — 62px tall, max 500px wide — so it takes less vertical
// space, like the reference shape but smaller and wider, in the site's
// own orange theme (never the reference's purple).
//
// Routing: the parent (App) owns the active tab and navigation; this
// component is presentational. The احببته tab navigates to
// '#/templates/favorites', which App routes to the templates page with
// the favorites filter on.

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Grid, Hammer, Heart, Home, User } from 'lucide-react';
import { useLanguage } from '../i18n';
import { playClick } from '../utils/soundEffects';
import './FloatingBottomNav.css';

export type BottomNavTabId = 'home' | 'templates' | 'favorites' | 'studio' | 'portal';

interface FloatingBottomNavProps {
  activeTab: BottomNavTabId;
  onSelectTab: (tab: BottomNavTabId) => void;
}

const BAR_HEIGHT = 62;
const CORNER_RADIUS = 20;
// Dip geometry (px, at the bar's top edge) — rescaled for the compact
// 48px circle: the cradle floor (2×26 = 52px) is just wider than the
// circle, the 17px-deep floor leaves the same 7px gap under the circle
// (circle bottom at +10), and the fillets stay smooth.
const NOTCH_HALF = 26; // half-width of the dip floor
const NOTCH_DEPTH = 17; // how far the dip sinks below the top edge
const NOTCH_FILLET = 12; // horizontal run of each entry/exit fillet
const CIRCLE_SIZE = 48;
// Circle centre 14px above the top edge: bottom edge at +10px, i.e. a 7px
// gap of page background above the 17px-deep notch floor.
const CIRCLE_CENTER_Y = -14;
const GLIDE_MS = 380;

// Cubic-bezier(0.4, 0, 0.2, 1) easing (the same curve the CSS transitions
// use), solved so the rAF notch tween matches them exactly.
function cubicBezierEasing(p1x: number, p1y: number, p2x: number, p2y: number) {
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const solveX = (x: number) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-6) return t;
      const d = sampleDX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    while (lo < hi) {
      const v = sampleX(t);
      if (Math.abs(v - x) < 1e-6) return t;
      if (x > v) lo = t;
      else hi = t;
      t = (hi - lo) * 0.5 + lo;
    }
    return t;
  };
  return (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : sampleY(solveX(x)));
}

const easeGlide = cubicBezierEasing(0.4, 0, 0.2, 1);

// Rounded rect (radius r) whose top edge dips into a U-shaped concave
// cradle centred at cx. Near the left/right edges the dip shrinks and the
// corner arc blends straight into the dip's entry fillet, so the notch
// never clips or makes a sharp corner on the first/last tab.
function buildBarPath(w: number, h: number, r: number, cx: number): string {
  const c = Math.min(Math.max(cx, 8), w - 8);
  const roomL = c - r - 6;
  const roomR = w - c - r - 6;
  const half = Math.max(12, Math.min(NOTCH_HALF, roomL - NOTCH_FILLET, roomR - NOTCH_FILLET));
  const x1 = c - half - NOTCH_FILLET; // dip entry (top edge)
  const x2 = c - half; // dip floor, left
  const x3 = c + half; // dip floor, right
  const x4 = c + half + NOTCH_FILLET; // dip exit (top edge)
  const d = NOTCH_DEPTH;
  const k = NOTCH_FILLET * 0.6;

  let p = `M 0 ${h - r} L 0 ${r} `;
  if (x1 >= r) {
    p += `Q 0 0 ${r} 0 L ${x1} 0 `;
  } else {
    // The dip swallows the corner: blend the left edge straight into it.
    p += `C 0 ${r * 0.3} ${Math.max(0, x1 - 10)} 0 ${x1} 0 `;
  }
  // Entry fillet: horizontal tangent at the top edge, horizontal tangent
  // at the dip floor — a smooth S into the cradle.
  p += `C ${x1 + k} 0 ${x2 - k} ${d} ${x2} ${d} L ${x3} ${d} `;
  // Exit fillet, mirrored.
  p += `C ${x3 + k} ${d} ${x4 - k} 0 ${x4} 0 `;
  if (x4 <= w - r) {
    p += `L ${w - r} 0 Q ${w} 0 ${w} ${r} `;
  } else {
    p += `C ${x4 + 10} 0 ${w} ${r * 0.3} ${w} ${r} `;
  }
  p += `L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L ${r} ${h} Q 0 ${h} 0 ${h - r} Z`;
  return p;
}

const TAB_ORDER: BottomNavTabId[] = ['home', 'templates', 'favorites', 'studio', 'portal'];

export const FloatingBottomNav: React.FC<FloatingBottomNavProps> = ({ activeTab, onSelectTab }) => {
  const { t } = useLanguage();

  const barRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [barWidth, setBarWidth] = useState(0);
  const [targetX, setTargetX] = useState<number | null>(null);
  const [notchX, setNotchX] = useState(0);
  const notchXRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const reduceMotionRef = useRef(false);
  const mountedRef = useRef(false);
  const lastWidthRef = useRef(0);

  useEffect(() => {
    try {
      reduceMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      reduceMotionRef.current = false;
    }
  }, []);

  // Measure the active tab's centre (physical px, RTL-safe) and the bar
  // width. Tab switches glide; resizes/orientation changes snap.
  const measure = useCallback(
    (animate: boolean) => {
      const bar = barRef.current;
      if (!bar) return;
      const w = bar.clientWidth;
      if (w > 0) {
        lastWidthRef.current = w;
        setBarWidth((prev) => (prev === w ? prev : w));
      }
      const idx = TAB_ORDER.indexOf(activeTab);
      const btn = tabRefs.current[idx];
      if (!btn) return;
      const cx = btn.offsetLeft + btn.offsetWidth / 2;
      if (animate && !reduceMotionRef.current) {
        setTargetX(cx);
      } else {
        if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
        notchXRef.current = cx;
        setNotchX(cx);
        setTargetX(cx);
      }
    },
    [activeTab],
  );

  // First paint only: measure before paint so the notch never flashes
  // at 0. (Guarded by mountedRef — this must NOT re-run on tab switches,
  // or it would snap the notch and kill the glide.)
  useLayoutEffect(() => {
    if (mountedRef.current) return;
    mountedRef.current = true;
    measure(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Glide the notch to a new tab.
  useEffect(() => {
    if (targetX == null) return;
    const from = notchXRef.current;
    if (from === targetX) return;
    if (reduceMotionRef.current) {
      notchXRef.current = targetX;
      setNotchX(targetX);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / GLIDE_MS);
      const v = from + (targetX - from) * easeGlide(p);
      notchXRef.current = v;
      setNotchX(v);
      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [targetX]);

  // Tab switch: glide. Resize/orientation: re-measure and snap.
  useEffect(() => {
    measure(true);
  }, [activeTab, measure]);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar || typeof ResizeObserver === 'undefined') return;
    // Ignore the observer's initial fire (same width as the mount
    // measure) — only real resizes/orientation changes snap the notch.
    const ro = new ResizeObserver(() => {
      if (bar.clientWidth !== lastWidthRef.current) measure(false);
    });
    ro.observe(bar);
    return () => ro.disconnect();
  }, [measure]);

  const tabs: Array<{
    id: BottomNavTabId;
    label: string;
    icon: React.ReactNode;
    activeIcon: React.ReactNode;
  }> = [
    {
      id: 'home',
      label: t('hero.003'),
      icon: <Home className="fbn-icon-svg" width={20} height={20} strokeWidth={1.6} />,
      activeIcon: <Home width={23} height={23} strokeWidth={2} stroke="#D9722B" fill="#FBE3D0" />,
    },
    {
      id: 'templates',
      label: t('hero.022'),
      icon: <Grid className="fbn-icon-svg" width={20} height={20} strokeWidth={1.6} />,
      activeIcon: <Grid width={23} height={23} strokeWidth={2} stroke="#D9722B" fill="#FBE3D0" />,
    },
    {
      id: 'favorites',
      label: t('favorites.001'),
      icon: <Heart className="fbn-icon-svg" width={20} height={20} strokeWidth={1.6} />,
      activeIcon: <Heart width={23} height={23} strokeWidth={2} stroke="#D9722B" fill="#FBE3D0" />,
    },
    {
      id: 'studio',
      label: t('hero.023'),
      icon: <Hammer className="fbn-icon-svg" width={20} height={20} strokeWidth={1.6} />,
      activeIcon: <Hammer width={23} height={23} strokeWidth={2} stroke="#D9722B" fill="#FBE3D0" />,
    },
    {
      id: 'portal',
      label: t('hero.024'),
      icon: <User className="fbn-icon-svg" width={20} height={20} strokeWidth={1.6} />,
      activeIcon: <User width={23} height={23} strokeWidth={2} stroke="#D9722B" fill="#FBE3D0" />,
    },
  ];

  const activeDef = tabs.find((tab) => tab.id === activeTab) ?? tabs[0];
  const pathD = barWidth > 0 && targetX != null ? buildBarPath(barWidth, BAR_HEIGHT, CORNER_RADIUS, notchX) : '';

  return (
    <nav aria-label="Bottom Navigation" className="fbn">
      <div ref={barRef} className="fbn-bar">
        {pathD ? (
          <svg
            className="fbn-bg"
            width={barWidth}
            height={BAR_HEIGHT}
            viewBox={`0 0 ${barWidth} ${BAR_HEIGHT}`}
            aria-hidden="true"
            focusable="false"
          >
            <path d={pathD} fill="#FFFFFF" stroke="#0F0F0F" strokeWidth={2} />
          </svg>
        ) : null}
        <ul className="fbn-tabs">
          {tabs.map((tab, idx) => {
            const isActive = tab.id === activeTab;
            return (
              <li key={tab.id} className="fbn-tab-item">
                <button
                  type="button"
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  className={`fbn-tab${isActive ? ' fbn-tab-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    playClick();
                    onSelectTab(tab.id);
                  }}
                >
                  {/* The active icon is rendered invisible here to hold the
                      layout; the visible one lives in the floating circle. */}
                  <span className="fbn-icon" aria-hidden="true">
                    {tab.icon}
                  </span>
                  <span className="fbn-label">{tab.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {/* Thin home-indicator pill near the bottom edge, like the
            reference shape (decorative only). */}
        <div className="fbn-indicator" aria-hidden="true" />
        {/* Floating circle: the active tab's duotone icon, nested in the
            notch. key={activeTab} re-triggers the pop animation on switch. */}
        {pathD ? (
          <div
            className="fbn-circle"
            style={{ left: notchX, top: CIRCLE_CENTER_Y - CIRCLE_SIZE / 2 }}
            aria-hidden="true"
          >
            <span key={activeTab} className="fbn-circle-icon">
              {activeDef.activeIcon}
            </span>
          </div>
        ) : null}
      </div>
    </nav>
  );
};
