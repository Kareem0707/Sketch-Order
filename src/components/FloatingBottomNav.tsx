// Split 2026 Liquid-Glass Floating Dock (Worker F, 2026-12-10).
//
// SUPERSESSION: this REPLACES Worker D's socket-circle dock (the SVG
// notched bar + 48px floating circle + sink/rise spring glide) AND the
// plain pill dock from the gallery spec's Zone 5. Kareem's complaint
// (raised circle should sit in a circular gap) is answered by THIS
// design — a split dock — not by a socket. There is exactly one dock:
// the socket code (buildBarPath, SCOOP_*, circle glide, fbn-* classes)
// is deleted, not kept alongside.
//
// Desktop (>=1024px) — SPLIT two-capsule dock, centred, 10px gap:
//   Capsule 1: frosted nav pill (الرئيسية | القوالب | أحببتك | لوحة التاجر)
//   with a solid sliding pill behind the active tab (charcoal; morphs to
//   vivid orange "N محفوظات" + a frosted quick-search button when the
//   favorites tab is active). Capsule 2: detached solid-orange
//   "افتح الاستوديو" CTA pill with a specular sheen sweep on hover.
// Mobile (<1024px) — single 62px liquid-glass thumb bar, 5 slots
// (الرئيسية | القوالب | centre elevated Studio FAB | أحببتك | حسابي)
// with a glowing dot that glides under the active non-FAB tab.
//
// No new dependencies: the sliding pill/dot are measured (offsetLeft /
// offsetWidth, RTL-safe) and moved with CSS transform + width
// transitions; the favorites count is the REAL live count from
// useFavorites() (localStorage 'sketch-favorites'); the heart-bounce is
// a window CustomEvent ('sketch:favorite-toggled') dispatched from the
// single choke point, toggleFavorite in lib/favorites.
//
// Smart scroll: one passive scroll listener + rAF throttle nudges the
// dock down slightly on fast scroll-down (never hides it) and restores
// it instantly on scroll-up. A fullscreen modal / mobile sheet retracts
// it fully via the 'sketch:dock-overlay' signal (lib/dockOverlay);
// modal open/close sites dispatch through setDockOverlayOpen.
// Pointer caustic (desktop, hover:fine only) writes --lg-x/--lg-y
// straight onto the capsule element — zero React re-renders.
//
// Routing: the parent (App) owns the active tab and navigation; this
// component is presentational. The احببته tab navigates to
// '#/templates/favorites', which App routes to the templates page with
// the favorites filter on. The quick-search button navigates to the
// templates page and focuses its search input
// (#gallery-search-desktop / #gallery-search-mobile).

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Grid, Heart, Home, Search, Sparkles, Store, User } from 'lucide-react';
import { useLanguage } from '../i18n';
import { playClick } from '../utils/soundEffects';
import { useFavorites, FAVORITE_TOGGLED_EVENT } from '../lib/favorites';
import { DOCK_OVERLAY_EVENT } from '../lib/dockOverlay';
import './FloatingBottomNav.css';

export type BottomNavTabId = 'home' | 'templates' | 'favorites' | 'studio' | 'portal';

interface FloatingBottomNavProps {
  activeTab: BottomNavTabId;
  onSelectTab: (tab: BottomNavTabId) => void;
}

const DESKTOP_ORDER: BottomNavTabId[] = ['home', 'templates', 'favorites', 'portal'];
// Mobile grid order (RTL: first slot is rightmost): home, templates,
// centre Studio FAB, favorites, account (portal).
const MOBILE_ORDER: BottomNavTabId[] = ['home', 'templates', 'studio', 'favorites', 'portal'];

const SCROLL_COMPACT_AFTER_PX = 240;
const SCROLL_DOWN_DELTA_PX = 24;
const SCROLL_UP_DELTA_PX = 10;

export const FloatingBottomNav: React.FC<FloatingBottomNavProps> = ({ activeTab, onSelectTab }) => {
  const { t, lang } = useLanguage();
  // Live saved count — same localStorage source the gallery hearts use.
  const { favorites } = useFavorites();
  const favoritesCount = favorites.length;
  const isRtl = lang === 'ar';

  const wrapRef = useRef<HTMLElement>(null);
  const capsuleRef = useRef<HTMLDivElement>(null);
  const mobileBarRef = useRef<HTMLDivElement>(null);
  const desktopTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const mobileSlotRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const bounceTimerRef = useRef<number | null>(null);
  const reduceMotionRef = useRef(false);

  // Sliding pill (desktop) + gliding dot (mobile), measured in px.
  const [pill, setPill] = useState({ x: 0, w: 0, ready: false });
  const [dot, setDot] = useState({ x: 0, ready: false });

  useEffect(() => {
    try {
      reduceMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      reduceMotionRef.current = false;
    }
  }, []);

  const measure = useCallback(() => {
    const dIdx = DESKTOP_ORDER.indexOf(activeTab);
    const dBtn = dIdx >= 0 ? desktopTabRefs.current[dIdx] : null;
    if (dBtn) {
      setPill((prev) => {
        const next = { x: dBtn.offsetLeft, w: dBtn.offsetWidth, ready: true };
        return prev.x === next.x && prev.w === next.w && prev.ready ? prev : next;
      });
    }
    const mIdx = activeTab === 'studio' ? -1 : MOBILE_ORDER.indexOf(activeTab);
    const mBtn = mIdx >= 0 ? mobileSlotRefs.current[mIdx] : null;
    if (mBtn) {
      const cx = mBtn.offsetLeft + mBtn.offsetWidth / 2;
      setDot((prev) => (prev.x === cx && prev.ready ? prev : { x: cx, ready: true }));
    } else {
      setDot((prev) => (prev.ready ? { x: 0, ready: false } : prev));
    }
  }, [activeTab]);

  // Measure before paint so the pill/dot never flash at 0, and again
  // whenever the active tab, the favorites count (the active favorites
  // label is "N محفوظات", so its width changes with the count) or the
  // language changes.
  useLayoutEffect(() => {
    measure();
  }, [measure, favoritesCount, lang]);

  // Resize / orientation: re-measure and snap.
  useEffect(() => {
    const capsule = capsuleRef.current;
    const bar = mobileBarRef.current;
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    if (capsule) ro.observe(capsule);
    if (bar) ro.observe(bar);
    return () => ro.disconnect();
  }, [measure]);

  // Smart scroll: fast scroll down past 240px nudges the dock down a
  // touch (never hides it); any scroll up restores it instantly.
  // One passive listener + rAF throttle; classes are toggled straight
  // on the wrapper — zero React re-renders.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let lastY = window.scrollY;
    let ticking = false;
    let compact = false;
    const apply = () => {
      ticking = false;
      const y = window.scrollY;
      const delta = y - lastY;
      if (delta > SCROLL_DOWN_DELTA_PX && y > SCROLL_COMPACT_AFTER_PX && !compact) {
        compact = true;
        wrap.classList.add('dock-compact');
      } else if (delta < -SCROLL_UP_DELTA_PX && compact) {
        compact = false;
        wrap.classList.remove('dock-compact');
      }
      lastY = y;
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(apply);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Fullscreen modal / mobile sheet open → retract cleanly (y 96px,
  // opacity 0) so the dock never collides with checkout CTAs. Counted,
  // so two stacked overlays still retract until the last one closes.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let openCount = 0;
    const onOverlay = (e: Event) => {
      const open = (e as CustomEvent<{ open: boolean }>).detail?.open === true;
      openCount = Math.max(0, openCount + (open ? 1 : -1));
      wrap.classList.toggle('dock-retracted', openCount > 0);
    };
    window.addEventListener(DOCK_OVERLAY_EVENT, onOverlay);
    return () => window.removeEventListener(DOCK_OVERLAY_EVENT, onOverlay);
  }, []);

  // Heart-bounce: whenever a heart is tapped anywhere on the page, the
  // dock's أحببتك badge does a celebratory micro-bounce.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const onToggle = () => {
      wrap.classList.remove('dock-bounce');
      // Force a reflow so a second rapid tap re-triggers the animation.
      void wrap.offsetWidth;
      wrap.classList.add('dock-bounce');
      if (bounceTimerRef.current != null) window.clearTimeout(bounceTimerRef.current);
      bounceTimerRef.current = window.setTimeout(() => {
        wrap.classList.remove('dock-bounce');
        bounceTimerRef.current = null;
      }, 650);
    };
    window.addEventListener(FAVORITE_TOGGLED_EVENT, onToggle);
    return () => {
      window.removeEventListener(FAVORITE_TOGGLED_EVENT, onToggle);
      if (bounceTimerRef.current != null) window.clearTimeout(bounceTimerRef.current);
    };
  }, []);

  // Pointer specular caustic (desktop, hover:fine only): writes --lg-x /
  // --lg-y straight onto the capsule element — zero React re-renders.
  const handleCapsulePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const el = capsuleRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--lg-x', `${e.clientX - rect.left}px`);
    el.style.setProperty('--lg-y', `${e.clientY - rect.top}px`);
  };

  // Quick search (favorites-active state): go to the templates page and
  // focus its search input (desktop / mobile id by viewport width).
  const openQuickSearch = () => {
    playClick();
    if (activeTab !== 'templates' && activeTab !== 'favorites') {
      onSelectTab('templates');
    }
    window.setTimeout(() => {
      const id = window.innerWidth >= 1024 ? 'gallery-search-desktop' : 'gallery-search-mobile';
      document.getElementById(id)?.focus({ preventScroll: true });
    }, 160);
  };

  const handleSelect = (tab: BottomNavTabId) => {
    playClick();
    onSelectTab(tab);
  };

  const favoritesActive = activeTab === 'favorites';

  const desktopTabs: Array<{
    id: BottomNavTabId;
    label: string;
    icon: React.ReactNode;
    showBadge: boolean;
  }> = [
    {
      id: 'home',
      label: t('hero.003'),
      icon: <Home className="dock-tab-icon" width={20} height={20} strokeWidth={1.8} />,
      showBadge: false,
    },
    {
      id: 'templates',
      label: t('hero.022'),
      icon: <Grid className="dock-tab-icon" width={20} height={20} strokeWidth={1.8} />,
      showBadge: false,
    },
    {
      id: 'favorites',
      label: favoritesActive ? `${favoritesCount} ${t('favorites.004')}` : t('favorites.001'),
      icon: (
        <Heart
          className="dock-tab-icon"
          width={20}
          height={20}
          strokeWidth={1.8}
          fill={favoritesActive ? 'currentColor' : 'none'}
        />
      ),
      // When favorites is active the count lives in the orange pill
      // label itself, so no separate badge.
      showBadge: favoritesCount > 0 && !favoritesActive,
    },
    {
      id: 'portal',
      label: t('hero.024'),
      icon: <Store className="dock-tab-icon" width={20} height={20} strokeWidth={1.8} />,
      showBadge: false,
    },
  ];

  return (
    <nav ref={wrapRef} aria-label="Bottom Navigation" role="navigation" className="dock">
      {/* ================= Desktop (>=1024px): SPLIT two-capsule dock ================= */}
      <div className="dock-desktop">
        <div
          ref={capsuleRef}
          className="dock-capsule dock-liquid-glass"
          onPointerMove={handleCapsulePointerMove}
        >
          <span className="dock-caustic" aria-hidden="true" />
          <span
            className={`dock-pill${favoritesActive ? ' dock-pill-fav' : ''}`}
            style={{
              opacity: pill.ready ? 1 : 0,
              transform: `translateX(${pill.x}px)`,
              width: pill.w,
            }}
            aria-hidden="true"
          />
          <div className="dock-tabs">
            {desktopTabs.map((tab, idx) => {
              const isActive = tab.id === activeTab;
              return (
                <React.Fragment key={tab.id}>
                  <button
                    type="button"
                    ref={(el) => {
                      desktopTabRefs.current[idx] = el;
                    }}
                    className={`dock-tab${isActive ? ' dock-tab-active' : ''}${
                      tab.id === 'templates' && isActive ? ' dock-tab-templates-active' : ''
                    }`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelect(tab.id)}
                  >
                    {tab.icon}
                    <span className="dock-tab-label">{tab.label}</span>
                    {tab.showBadge ? (
                      <span key={favoritesCount} className="dock-fav-badge" aria-hidden="true">
                        {favoritesCount}
                      </span>
                    ) : null}
                  </button>
                  {/* State 02 — quick search: appears beside the orange
                      favorites pill only while the favorites tab is
                      active. It sits between the templates and favorites
                      tabs (the mock's state-02 row drops the templates
                      tab entirely; all four tabs stay visible here — a
                      nav tab must not vanish when another is active). */}
                  {idx === 1 ? (
                    <button
                      type="button"
                      className={`dock-quick-search${favoritesActive ? ' is-visible' : ''}`}
                      tabIndex={favoritesActive ? 0 : -1}
                      aria-hidden={!favoritesActive}
                      title={t('gallery.searchTitle')}
                      aria-label={t('gallery.searchTitle')}
                      onClick={openQuickSearch}
                    >
                      <Search width={18} height={18} strokeWidth={2} />
                    </button>
                  ) : null}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Detached Studio CTA capsule */}
        <button type="button" className="dock-cta" onClick={() => handleSelect('studio')}>
          <Sparkles className="dock-cta-spark" width={18} height={18} strokeWidth={2} />
          <span>{isRtl ? 'افتح الاستوديو' : `Open ${t('hero.023')}`}</span>
          <span className="dock-cta-arrow" aria-hidden="true">
            {isRtl ? '←' : '→'}
          </span>
        </button>
      </div>

      {/* ================= Mobile (<1024px): thumb dock + centre FAB ================= */}
      <div ref={mobileBarRef} className="dock-mobile dock-liquid-glass">
        <span
          className="dock-dot"
          style={{
            opacity: dot.ready ? 1 : 0,
            transform: `translateX(${dot.x}px) translateX(-50%)`,
          }}
          aria-hidden="true"
        />
        {/* الرئيسية */}
        <button
          type="button"
          ref={(el) => {
            mobileSlotRefs.current[0] = el;
          }}
          className={`dock-slot${activeTab === 'home' ? ' dock-slot-active' : ''}`}
          aria-current={activeTab === 'home' ? 'page' : undefined}
          onClick={() => handleSelect('home')}
        >
          <Home className="dock-slot-icon" width={20} height={20} strokeWidth={1.8} />
          <span className="dock-slot-label">{t('hero.003')}</span>
        </button>
        {/* القوالب */}
        <button
          type="button"
          ref={(el) => {
            mobileSlotRefs.current[1] = el;
          }}
          className={`dock-slot${activeTab === 'templates' ? ' dock-slot-active' : ''}`}
          aria-current={activeTab === 'templates' ? 'page' : undefined}
          onClick={() => handleSelect('templates')}
        >
          <Grid className="dock-slot-icon" width={20} height={20} strokeWidth={1.8} />
          <span className="dock-slot-label">{t('hero.022')}</span>
        </button>
        {/* CENTRE elevated Studio FAB */}
        <button
          type="button"
          ref={(el) => {
            mobileSlotRefs.current[2] = el;
          }}
          className="dock-slot dock-fab-slot"
          aria-label={t('hero.023')}
          onClick={() => {
            try {
              navigator.vibrate?.(14);
            } catch {
              // vibrate unsupported — the tap still opens the Studio.
            }
            handleSelect('studio');
          }}
        >
          <span className="dock-fab" aria-hidden="true">
            <Sparkles width={22} height={22} strokeWidth={2} />
          </span>
        </button>
        {/* أحببتك */}
        <button
          type="button"
          ref={(el) => {
            mobileSlotRefs.current[3] = el;
          }}
          className={`dock-slot${activeTab === 'favorites' ? ' dock-slot-active' : ''}`}
          aria-current={activeTab === 'favorites' ? 'page' : undefined}
          onClick={() => handleSelect('favorites')}
        >
          <span className="dock-slot-icon-wrap">
            <Heart
              className="dock-slot-icon"
              width={20}
              height={20}
              strokeWidth={1.8}
              fill={activeTab === 'favorites' ? 'currentColor' : 'none'}
            />
            {favoritesCount > 0 ? (
              <span key={favoritesCount} className="dock-fav-badge" aria-hidden="true">
                {favoritesCount}
              </span>
            ) : null}
          </span>
          <span className="dock-slot-label">{t('favorites.001')}</span>
        </button>
        {/* حسابي (merchant portal) */}
        <button
          type="button"
          ref={(el) => {
            mobileSlotRefs.current[4] = el;
          }}
          className={`dock-slot${activeTab === 'portal' ? ' dock-slot-active' : ''}`}
          aria-current={activeTab === 'portal' ? 'page' : undefined}
          onClick={() => handleSelect('portal')}
        >
          <User className="dock-slot-icon" width={20} height={20} strokeWidth={1.8} />
          <span className="dock-slot-label">{t('nav.018')}</span>
        </button>
      </div>
    </nav>
  );
};
