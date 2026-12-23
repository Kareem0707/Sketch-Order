// ---------------------------------------------------------------------------
// Motion effects engine (Module 2, Worker E, 2026-12-12).
//
// One engine, four surfaces — Studio preview, preview modal, demo route and
// the bought live store all run the SAME code so what the merchant toggles
// is exactly what customers get:
//   - Studio preview / TenantLiveStore: useMotionEffects(rootRef, effects)
//     + motionRootAttrs(effects, accent) spread on the existing root +
//     <MotionEffectsOverlays> as first child.
//   - Modal / demo: TemplateLiveStorefront wraps its interactive render in
//     <MotionEffectsRoot> (gallery cards never mount it — effects OFF there
//     for the 143-card grid).
//   - Paradigm templates (bespoke full-viewport storefronts): wrapped with
//     paradigm=true — only global layers run (progress bar, spotlight,
//     button press/sheen/magnetic, spark, badge pop). Reveal/stagger/tilt/
//     marquee/parallax/headline/float/blur are suppressed so bespoke
//     layouts can never break.
//
// How effects attach: the root carries data-fx-root + data-fx="<ids>" and
// the CSS block in index.css (WORKER E delimited) does the visual work.
// JS only: discovers cards/CTAs/badges at runtime (the three renderers have
// no shared card component), drives IntersectionObserver entrances, scroll
// (progress/glass/parallax), pointer (magnetic/tilt/spotlight, rAF-throttled,
// pointer:fine only), add-to-cart sparks and badge pops.
//
// Invariants:
//  - transform / opacity / translate / scale / filter only — no layout
//    animation, passive listeners, one rAF-throttled pointer handler.
//  - Entrance hidden states are applied by JS (.fx-pre) and always resolve
//    (.fx-in via IO + 1.2s safety sweep, same net as utils/reveal.ts), so
//    content can never stay invisible. Elements already carrying .reveal
//    are owned by reveal.ts and are never double-animated.
//  - prefers-reduced-motion: JS layer fully off, CSS block neutralised.
//  - overflow-x: clip on the root while any effect is on.
// ---------------------------------------------------------------------------

import React, { useEffect, useRef } from 'react';
import { formatNum } from '../../utils/format-numbers';
import {
  fxMap,
  resolveMotionEffects,
  type MotionEffectId,
} from '../../config/motion-effects';

export interface MotionEffectsOptions {
  /** Bespoke paradigm storefront: global layers only (see header). */
  paradigm?: boolean;
  /** Suppress the engine marquee strip when the template already renders
   *  its own announcement marquee (Studio/Tenant showMarquee). */
  suppressMarqueeStrip?: boolean;
  /** Marquee strip copy override; defaults to real platform policies. */
  marqueeText?: string;
  /** Re-attach when the root mounts late (live store loads async while the
   *  effects list stays identical) — pass e.g. the store subdomain. */
  mountKey?: string;
}

/** Effects suppressed on paradigm storefronts (layout-owning templates). */
const PARADIGM_SUPPRESSED: ReadonlySet<MotionEffectId> = new Set([
  'scroll-reveal-fade',
  'stagger-product-grid',
  'image-hover-zoom',
  'card-elevation-lift',
  'sticky-glass-navbar',
  'smooth-category-morph',
  'skeleton-shimmer-load',
  'card-3d-tilt-glare',
  'hero-depth-parallax',
  'masked-headline-reveal',
  'infinite-smooth-marquee',
  'floating-hero-badge',
  'section-blur-focus',
  'bento-border-beam',
  'kinetic-scroll-skew',
  'clip-path-image-wipe',
  'split-word-blur-reveal',
  'hover-product-angle-swap',
]);

export function effectiveMotionEffects(
  effects: readonly MotionEffectId[],
  paradigm?: boolean,
): MotionEffectId[] {
  return paradigm ? effects.filter((id) => !PARADIGM_SUPPRESSED.has(id)) : [...effects];
}

/** Attributes for a storefront root running the engine. */
export function motionRootAttrs(
  effects: readonly MotionEffectId[],
  accent?: string,
  opts?: MotionEffectsOptions,
): { [key: string]: string | React.CSSProperties | undefined; style?: React.CSSProperties } {
  const active = effectiveMotionEffects(effects, opts?.paradigm);
  // FIX2: attrs are ALWAYS stamped — an absent root used to mean both
  // "gallery card" and "merchant turned everything off", so hardcoded
  // animations leaked through إيقاف الكل. Empty list => data-fx="" +
  // data-fx-off, and the CSS kill-switch makes the store 100% static.
  return {
    'data-fx-root': '',
    'data-fx': active.join(' '),
    'data-fx-map': JSON.stringify(fxMap(active)),
    ...(active.length === 0 ? { 'data-fx-off': '' } : {}),
    ...(opts?.paradigm ? { 'data-fx-paradigm': '' } : {}),
    style: { '--fx-accent': accent || '#D9722B' } as React.CSSProperties,
  };
}

const DEFAULT_MARQUEE =
  'الدفع عند الاستلام ✦ شحن لجميع المحافظات ✦ إنستاباي وفودافون كاش ✦ خصم 5% على الدفع المسبق ✦ ';

/**
 * Overlay layers rendered inside the root: scroll progress bar, ambient
 * spotlight, marquee strip and the spark layer. All pointer-events-none
 * except the marquee (hover-pause). The progress bar is sticky so it parks
 * at the top of whatever scrolls (window, modal body, phone frame) with a
 * negative bottom margin — zero layout shift.
 */
export const MotionEffectsOverlays: React.FC<{
  effects: readonly MotionEffectId[];
  opts?: MotionEffectsOptions;
}> = ({ effects, opts }) => {
  const active = new Set(effectiveMotionEffects(effects, opts?.paradigm));
  if (active.size === 0) return null;
  const marquee = active.has('infinite-smooth-marquee') && !opts?.suppressMarqueeStrip;
  const text = opts?.marqueeText || DEFAULT_MARQUEE;
  return (
    <>
      {active.has('scroll-progress-bar') && (
        <div className="fx-progress" data-fx-progress aria-hidden="true" style={{ order: -40 }}>
          <div className="fx-progress-fill" data-fx-progress-fill />
        </div>
      )}
      {marquee && (
        <div className="fx-marquee" data-fx-marquee aria-hidden="true" style={{ order: -39 }}>
          <div className="fx-marquee-track">
            <span>{text.repeat(3)}</span>
            <span>{text.repeat(3)}</span>
          </div>
        </div>
      )}
      {active.has('ambient-spotlight-glow') && (
        <div className="fx-spotlight" data-fx-spotlight aria-hidden="true" />
      )}
      {active.has('add-to-cart-spark') && (
        <div className="fx-spark-layer" data-fx-spark-layer aria-hidden="true" />
      )}
      {active.has('ambient-mesh-aurora') && (
        <div className="fx-aurora" data-fx-aurora aria-hidden="true"><i /><i /><i /></div>
      )}
      {active.has('adaptive-accent-backdrop') && (
        <div className="fx-accent-backdrop" data-fx-accent-backdrop aria-hidden="true" />
      )}
      {active.has('checkout-celebration-burst') && (
        <div className="fx-celebrate-layer" data-fx-celebrate-layer aria-hidden="true" />
      )}
    </>
  );
};

/** Wrapper form for surfaces without an existing root (modal/demo/paradigm). */
export const MotionEffectsRoot: React.FC<{
  effects: readonly MotionEffectId[];
  accent?: string;
  opts?: MotionEffectsOptions;
  className?: string;
  style?: React.CSSProperties;
  /** UX24: 'store' shields the subtree from platform html.dark. */
  dataSurface?: string;
  children: React.ReactNode;
}> = ({ effects, accent, opts, className, style, dataSurface, children }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  useMotionEffects(rootRef, effects, opts);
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
      {children}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Runtime discovery. The mini renderer, Studio preview and live store each
// render product cards their own way, so the engine marks the shared roles
// in the DOM instead of forcing annotations through three renderers:
//   [data-fx-card]  product cards (children of product grids/rows with img)
//   [data-fx-add]   add-to-cart buttons (aria-label / text match)
//   [data-fx-cta]   add buttons + hero CTAs (magnetic / sheen targets)
//   [data-fx-badge] cart count badges (annotated in MiniBag; discovered
//                   elsewhere as small numeric pills inside header/cart)
//   [data-fx-cat]   category buttons (morph + stagger replay trigger)
//   [data-fx-headline] hero headline, [data-fx-float] hero badge pill
// Explicit annotations in markup always win; discovery only fills gaps.
// ---------------------------------------------------------------------------

const ADD_LABEL = /أضف|إضافة|add to cart/i;

function discover(root: HTMLElement): void {
  // Cards: direct children of containers inside the products areas that
  // hold an image. Covers grid, rows, masonry columns and feature cards.
  const areas = root.querySelectorAll('[data-mini-products], .store-products');
  areas.forEach((area) => {
    area.querySelectorAll(':scope > *, :scope > * > *').forEach((el) => {
      const node = el as HTMLElement;
      if (node.dataset.fxCard !== undefined) return;
      if (!node.querySelector('img')) return;
      // A wrapper holding several card-like children is not itself a card.
      const imgChildren = [...node.children].filter((c) => c.querySelector('img'));
      if (imgChildren.length > 1 && node.children.length > 2) return;
      if (node.querySelector('[data-fx-card]')) return;
      node.dataset.fxCard = '';
    });
  });
  root.querySelectorAll('[data-demo-product]').forEach((el) => {
    (el as HTMLElement).dataset.fxCard = '';
  });

  root.querySelectorAll('button').forEach((btn) => {
    const label = `${btn.getAttribute('aria-label') || ''} ${btn.textContent || ''}`;
    if (ADD_LABEL.test(label) && !/المفضلة|wishlist/i.test(label)) {
      btn.dataset.fxAdd = '';
      btn.dataset.fxCta = '';
    }
  });
  root
    .querySelectorAll('.store-hero button, [data-fx-hero] button, [data-smart-hero] button')
    .forEach((btn) => ((btn as HTMLElement).dataset.fxCta = ''));

  root
    .querySelectorAll('[data-demo-category]')
    .forEach((el) => ((el as HTMLElement).dataset.fxCat = ''));
  // Studio preview + live store category bars (Module 2 fix): without
  // this, category switches there never replayed the stagger cascade.
  root
    .querySelectorAll('.store-categories button, [data-studio-categories] button')
    .forEach((el) => ((el as HTMLElement).dataset.fxCat = ''));

  // Cart badges without an explicit annotation (tenant/Studio mobile
  // headers): a small numeric pill inside the header chrome.
  root
    .querySelectorAll('[data-header-preset] span, .store-header span, header span')
    .forEach((el) => {
      const node = el as HTMLElement;
      const cls = typeof node.className === 'string' ? node.className : '';
      if (
        node.dataset.fxBadge === undefined &&
        cls.includes('rounded-full') &&
        /^\d+$/.test((node.textContent || '').trim())
      ) {
        node.dataset.fxBadge = '';
      }
    });

  const hero = root.querySelector('.store-hero, [data-fx-hero], [data-smart-hero]');
  if (hero) {
    const headline =
      hero.querySelector('[data-fx-headline]') ||
      hero.querySelector('h1, h2') ||
      hero.querySelector('.font-heading');
    if (headline) (headline as HTMLElement).dataset.fxHeadline = '';
    if (!hero.querySelector('[data-fx-float]')) {
      const pill = [...hero.querySelectorAll('span, div')].find((el) => {
        const c = (el as HTMLElement).className || '';
        return typeof c === 'string' && c.includes('absolute') && c.includes('rounded-full');
      });
      if (pill) (pill as HTMLElement).dataset.fxFloat = '';
    }
  }
}

const splitOriginals = new WeakMap<HTMLElement, string>();
/** 24 split-word-blur-reveal: wrap headline words in .fx-word spans.
 *  Only plain-text headlines are split (rich markup is left untouched);
 *  original text is restored on engine cleanup. */
function splitHeadlineWords(el: HTMLElement): void {
  if (el.querySelector('.fx-word')) return;
  if (el.children.length > 0) return;
  const text = el.textContent || '';
  if (!text.trim()) return;
  if (!splitOriginals.has(el)) splitOriginals.set(el, text);
  el.textContent = '';
  text.split(/(\s+)/).forEach((part, i) => {
    if (!part) return;
    if (/^\s+$/.test(part)) { el.appendChild(document.createTextNode(' ')); return; }
    const span = document.createElement('span');
    span.className = 'fx-word';
    span.style.setProperty('--fx-w', String(Math.min(i, 14)));
    span.textContent = part;
    el.appendChild(span);
  });
}

function findScroller(root: HTMLElement): HTMLElement | Window {
  let node: HTMLElement | null = root;
  while (node && node !== document.body) {
    const { overflowY } = getComputedStyle(node);
    if (/(auto|scroll)/.test(overflowY) && node.scrollHeight > node.clientHeight + 4) {
      return node;
    }
    node = node.parentElement;
  }
  return window;
}

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The engine hook. `effects` is the merchant's resolved list (see
 * resolveMotionEffects); pass the config's raw field through
 * resolveMotionEffects at the call site so undefined -> balanced.
 */
export function useMotionEffects(
  rootRef: React.RefObject<HTMLElement | null>,
  effects: readonly MotionEffectId[],
  opts?: MotionEffectsOptions,
): void {
  const key = effectiveMotionEffects(effects, opts?.paradigm).join(' ');
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !key) return;
    const active = new Set(key.split(' ') as MotionEffectId[]);
    const has = (id: MotionEffectId) => active.has(id);
    if (reducedMotion()) {
      root.dataset.fxReduced = '';
      return () => delete root.dataset.fxReduced;
    }

    const cleanups: Array<() => void> = [];
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => {
      timers.push(window.setTimeout(fn, ms));
    };

    discover(root);

    // FIX9: hero cascade replays on every effect toggle (this effect
    // re-runs when the resolved list changes). Restart the CSS
    // animations in place; delays 0/90/160ms live in index.css.
    root
      .querySelectorAll<HTMLElement>('.hero-cascade-0, .hero-cascade-90, .hero-cascade-160')
      .forEach((el) => {
        el.style.animation = 'none';
        void el.offsetWidth;
        el.style.animation = '';
      });

    // ---- Entrances: reveal / stagger / blur-focus / headline ----------
    // Module 2 fix (2026-12-13, Codebase Studio void): the old engine
    // gated every entrance on a viewport-root IntersectionObserver at
    // threshold 0.08 with a -4% rootMargin, re-armed .fx-pre on EVERY
    // MutationObserver rescan, and stripped classes on shared 2.5s/4.5s
    // timers — so a strip from an earlier arm could remove .fx-in from a
    // fresh arm, the next rescan re-hid the cards, and inside the Studio
    // phone-frame / modal nested scroller the observer (ratio vs. a tall
    // section, clipped by the frame) might never fire again. Products
    // sat invisible under «منتجات المتجر».
    // New contract:
    //  - Stagger delay is capped: index % 6, 42ms steps (max 210ms),
    //    0.28s duration in CSS — whole cascade < 0.49s.
    //  - Inside a nested scroll container (Studio frame, modal body)
    //    cards animate immediately on render / category change / toggle
    //    replay — never IO-gated. On a window-scrolled surface (live
    //    store, demo page) they release via IO rooted at the actual
    //    scroll container, amount 'some' (threshold [0, 0.05]).
    //  - Reveal / blur-focus sections use the same root + amount rule.
    //  - Hard failsafe: 550ms after arming, any target intersecting the
    //    scroller viewport that has not transitioned is forced visible
    //    (.fx-force: opacity 1, transform none, no transition).
    //  - Once an entrance completes the classes come off per element and
    //    it is marked done; rescans never re-hide a done element (only an
    //    explicit replay — category switch, جرّب/عرض, effect toggle —
    //    re-arms it), so the stagger delay can't leak into hover either.
    const scroller = findScroller(root);
    const nestedScroller = scroller !== window ? (scroller as HTMLElement) : null;
    const pending = new Set<HTMLElement>();
    const entering = new Set<HTMLElement>();
    const stripTimers = new WeakMap<HTMLElement, number>();

    const intersectsViewport = (el: HTMLElement): boolean => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return false;
      const box = nestedScroller
        ? nestedScroller.getBoundingClientRect()
        : { top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth };
      return r.bottom > box.top && r.top < box.bottom && r.right > box.left && r.left < box.right;
    };

    const markIn = (el: HTMLElement, force = false) => {
      pending.delete(el);
      entering.add(el);
      io?.unobserve(el);
      if (force) el.classList.add('fx-force');
      el.classList.add('fx-in');
      const prev = stripTimers.get(el);
      if (prev) window.clearTimeout(prev);
      const isCard = el.dataset.fxCard !== undefined;
      const timer = window.setTimeout(
        () => {
          entering.delete(el);
          el.classList.remove('fx-pre', 'fx-in', 'fx-force');
          el.dataset.fxDone = '';
        },
        force ? 120 : isCard ? 560 : 980,
      );
      stripTimers.set(el, timer);
      timers.push(timer);
    };

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (entry.isIntersecting) markIn(entry.target as HTMLElement);
              }
            },
            // Root = the real scroll container (Studio frame / modal),
            // amount 'some': any intersection releases, 0.05 is the
            // reporting threshold — never 0.5, never a shrunk rootMargin.
            { root: nestedScroller, threshold: [0, 0.05], rootMargin: '0px' },
          )
        : null;

    let lastArmAt = 0;
    const armEntrances = (replay = false, cardsOnly = false) => {
      lastArmAt = performance.now();
      const targets: Array<{ el: HTMLElement; card: boolean }> = [];
      if (!cardsOnly && (has('scroll-reveal-fade') || has('section-blur-focus'))) {
        root
          .querySelectorAll(
            '.store-hero, [data-fx-hero], [data-smart-hero], .store-products, [data-mini-products], [data-fx-section]',
          )
          .forEach((el) => {
            // .reveal sections belong to reveal.ts — never double-animate.
            if (!(el as HTMLElement).classList.contains('reveal')) {
              targets.push({ el: el as HTMLElement, card: false });
            }
          });
      }
      if (has('stagger-product-grid') || has('clip-path-image-wipe')) {
        const cards = [...root.querySelectorAll('[data-fx-card]')] as HTMLElement[];
        cards.forEach((card, i) => {
          // Capped cascade: 6-step cycle, max delay 5 * 42ms = 210ms.
          card.style.setProperty('--fx-i', String(Math.min(i % 6, 5)));
          targets.push({ el: card, card: true });
        });
      }
      if (!cardsOnly && has('masked-headline-reveal')) {
        root
          .querySelectorAll('[data-fx-headline]')
          .forEach((el) => targets.push({ el: el as HTMLElement, card: false }));
      }
      if (!cardsOnly && has('split-word-blur-reveal')) {
        root.querySelectorAll('[data-fx-headline]').forEach((el) => {
          const node = el as HTMLElement;
          if (node.classList.contains('fx-words-in') && node.querySelector('.fx-word')) return;
          splitHeadlineWords(node);
          node.classList.remove('fx-words-in');
          // Release next frame so word transitions run from blur state.
          requestAnimationFrame(() => requestAnimationFrame(() => node.classList.add('fx-words-in')));
        });
      }

      const armed: HTMLElement[] = [];
      for (const { el, card } of targets) {
        if (replay && (pending.has(el) || entering.has(el))) {
          // Already entering (e.g. the MutationObserver rescan armed the
          // fresh category grid before this replay fired) — restarting
          // would double the cascade. Release if in view, else leave it
          // to the observer.
          if (intersectsViewport(el)) markIn(el);
          continue;
        }
        if (replay) {
          const prev = stripTimers.get(el);
          if (prev) window.clearTimeout(prev);
          delete el.dataset.fxDone;
          el.classList.remove('fx-in', 'fx-force');
        } else if (el.dataset.fxDone !== undefined || pending.has(el)) {
          continue; // already entered (or entering) — never re-hide
        }
        el.classList.add('fx-pre');
        pending.add(el);
        armed.push(el);
        // Nested scroller: cards animate immediately on render; sections
        // release as soon as any part intersects the container. Window
        // scroller: IO (root = viewport) releases on scroll into view,
        // with the in-view check below covering above-the-fold.
        if (card && nestedScroller) {
          // Force a style flush so the from-state registers, then release
          // in the same task — the transition runs from the flushed
          // from-state, keeping click-to-visible inside the 0.45s budget
          // (16ms replay delay + 210ms max stagger + 280ms duration).
          void el.offsetWidth;
          markIn(el);
        } else if (io) {
          io.observe(el);
        } else {
          requestAnimationFrame(() => markIn(el));
        }
      }
      if (armed.length === 0) return;
      // In-view at arm time (hero on load, products already showing in
      // the frame): release next frame instead of waiting on the IO.
      requestAnimationFrame(() => {
        for (const el of armed) {
          if (pending.has(el) && intersectsViewport(el)) markIn(el);
        }
      });
      // Hard failsafe: anything intersecting the scroller viewport that
      // still has not transitioned after 550ms is forced visible.
      later(() => {
        for (const el of armed) {
          if (pending.has(el) && intersectsViewport(el)) markIn(el, true);
        }
      }, 550);
    };
    armEntrances();
    cleanups.push(() => io?.disconnect());

    // Scroll check (belt-and-braces next to the IO): a tall section
    // entering a nested frame releases on any intersection, even if the
    // observer ratio has not crossed 0.05 yet.
    if (has('scroll-reveal-fade') || has('section-blur-focus') || has('stagger-product-grid') || has('masked-headline-reveal')) {
      let pendingRaf = 0;
      const onPendingScroll = () => {
        if (pendingRaf || pending.size === 0) return;
        pendingRaf = requestAnimationFrame(() => {
          pendingRaf = 0;
          for (const el of [...pending]) {
            if (intersectsViewport(el)) markIn(el);
          }
        });
      };
      scroller.addEventListener('scroll', onPendingScroll, { passive: true });
      cleanups.push(() => {
        scroller.removeEventListener('scroll', onPendingScroll);
        if (pendingRaf) cancelAnimationFrame(pendingRaf);
      });
    }

    // ---- Skeleton shimmer: blur-up images as they load -----------------
    if (has('skeleton-shimmer-load')) {
      const armImages = () => {
        root.querySelectorAll('img').forEach((img) => {
          if (img.complete && img.naturalWidth > 0) return;
          if (img.dataset.fxImgArmed) return;
          img.dataset.fxImgArmed = '';
          img.classList.add('fx-img-loading');
          const done = () => img.classList.remove('fx-img-loading');
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          later(done, 4000);
        });
      };
      armImages();
      cleanups.push(() => {
        root
          .querySelectorAll('.fx-img-loading')
          .forEach((el) => el.classList.remove('fx-img-loading'));
      });
      (root as unknown as { __fxArmImages?: () => void }).__fxArmImages = armImages;
    }

    // ---- Scroll: progress / glass / parallax (passive + rAF) ----------
    const scrollTop = () =>
      scroller === window ? window.scrollY : (scroller as HTMLElement).scrollTop;
    const scrollMax = () =>
      scroller === window
        ? document.documentElement.scrollHeight - window.innerHeight
        : (scroller as HTMLElement).scrollHeight - (scroller as HTMLElement).clientHeight;
    const progressFill = root.querySelector('[data-fx-progress-fill]') as HTMLElement | null;
    const heroImg = has('hero-depth-parallax')
      ? (root.querySelector('.store-hero img, [data-fx-hero] img, [data-smart-hero] img') as HTMLElement | null)
      : null;
    let scrollRaf = 0;
    let lastScrollTop = scrollTop();
    let lastScrollAt = performance.now();
    let skewDecay = 0;
    const onScroll = () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        const top = scrollTop();
        if (has('sticky-glass-navbar')) {
          root.classList.toggle('fx-scrolled', top > 40);
        }
        if (progressFill) {
          const max = scrollMax();
          const p = max > 0 ? Math.min(1, Math.max(0, top / max)) : 0;
          progressFill.style.transform = `scaleX(${p})`;
        }
        if (heroImg) {
          const y = Math.min(60, Math.max(0, top * 0.14));
          heroImg.style.translate = `0 ${y.toFixed(1)}px`;
        }
        if (has('kinetic-scroll-skew')) {
          const now = performance.now();
          const velocity = (top - lastScrollTop) / Math.max(16, now - lastScrollAt); // px/ms
          const skew = Math.max(-2.4, Math.min(2.4, velocity * 1.6));
          root.style.setProperty('--fx-skew', `${skew.toFixed(2)}deg`);
          window.clearTimeout(skewDecay);
          skewDecay = window.setTimeout(() => root.style.setProperty('--fx-skew', '0deg'), 140);
          lastScrollTop = top;
          lastScrollAt = now;
        }
        if (has('adaptive-accent-backdrop')) {
          const max = scrollMax();
          const p = max > 0 ? Math.min(1, Math.max(0, top / max)) : 0;
          root.style.setProperty('--fx-backdrop-shift', `${(p * 14).toFixed(2)}%`);
        }
      });
    };
    if (has('sticky-glass-navbar') || progressFill || heroImg || has('kinetic-scroll-skew') || has('adaptive-accent-backdrop')) {
      scroller.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
      cleanups.push(() => {
        scroller.removeEventListener('scroll', onScroll);
        if (scrollRaf) cancelAnimationFrame(scrollRaf);
        root.classList.remove('fx-scrolled');
        if (heroImg) heroImg.style.translate = '';
        window.clearTimeout(skewDecay);
        root.style.removeProperty('--fx-skew');
        root.style.removeProperty('--fx-backdrop-shift');
      });
    }

    // ---- Pointer: magnetic / tilt-glare / spotlight (fine pointers) ---
    const fine = window.matchMedia('(pointer: fine)').matches;
    if (
      fine &&
      (has('magnetic-cta-buttons') || has('card-3d-tilt-glare') || has('ambient-spotlight-glow'))
    ) {
      let pointerRaf = 0;
      let lastEvent: PointerEvent | null = null;
      const applyPointer = () => {
        pointerRaf = 0;
        const e = lastEvent;
        if (!e) return;
        const target = e.target as HTMLElement;
        if (has('ambient-spotlight-glow')) {
          const r = root.getBoundingClientRect();
          root.style.setProperty('--mx', `${e.clientX - r.left}px`);
          root.style.setProperty('--my', `${e.clientY - r.top}px`);
        }
        if (has('magnetic-cta-buttons')) {
          const cta = target.closest?.('[data-fx-cta]') as HTMLElement | null;
          root.querySelectorAll('[data-fx-cta]').forEach((el) => {
            const node = el as HTMLElement;
            if (node !== cta && node.style.translate) node.style.translate = '';
          });
          if (cta) {
            const r = cta.getBoundingClientRect();
            const dx = ((e.clientX - (r.left + r.width / 2)) / r.width) * 10;
            const dy = ((e.clientY - (r.top + r.height / 2)) / r.height) * 10;
            cta.style.translate = `${Math.max(-5, Math.min(5, dx)).toFixed(1)}px ${Math.max(-5, Math.min(5, dy)).toFixed(1)}px`;
          }
        }
        if (has('card-3d-tilt-glare')) {
          const card = target.closest?.('[data-fx-card]') as HTMLElement | null;
          // FIX4 static hitbox: tilt lands on the INNER visual only;
          // the outer [data-fx-card] wrapper (pointer target) never
          // transforms, so the click target can't slide out from
          // under the finger/cursor. ±3.5deg max.
          const visualOf = (el: HTMLElement) =>
            (el.querySelector('[data-fx-card-inner]') as HTMLElement | null) ?? el;
          root.querySelectorAll('[data-fx-card]').forEach((el) => {
            const node = el as HTMLElement;
            if (node !== card) {
              const v = visualOf(node);
              if (v.style.transform) v.style.transform = '';
            }
          });
          if (card) {
            const r = card.getBoundingClientRect();
            const px = (e.clientX - r.left) / r.width;
            const py = (e.clientY - r.top) / r.height;
            const visual = visualOf(card);
            visual.style.transform = `perspective(900px) rotateX(${((0.5 - py) * 7).toFixed(2)}deg) rotateY(${((px - 0.5) * 7).toFixed(2)}deg)`;
            visual.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
            visual.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
          }
        }
      };
      const onPointerMove = (e: PointerEvent) => {
        lastEvent = e;
        if (!pointerRaf) pointerRaf = requestAnimationFrame(applyPointer);
      };
      const onPointerLeave = () => {
        root.querySelectorAll('[data-fx-cta], [data-fx-card], [data-fx-card-inner]').forEach((el) => {
          (el as HTMLElement).style.translate = '';
          (el as HTMLElement).style.transform = '';
        });
      };
      root.addEventListener('pointermove', onPointerMove, { passive: true });
      root.addEventListener('pointerleave', onPointerLeave, { passive: true });
      cleanups.push(() => {
        root.removeEventListener('pointermove', onPointerMove);
        root.removeEventListener('pointerleave', onPointerLeave);
        if (pointerRaf) cancelAnimationFrame(pointerRaf);
        onPointerLeave();
        root.style.removeProperty('--mx');
        root.style.removeProperty('--my');
      });
    }

    // ---- Click: spark + category morph replay --------------------------
    const sparkLayer = root.querySelector('[data-fx-spark-layer]') as HTMLElement | null;
    const burst = (clientX: number, clientY: number) => {
      if (!sparkLayer) return;
      const r = root.getBoundingClientRect();
      const x = clientX - r.left;
      const y = clientY - r.top;
      for (let i = 0; i < 6; i++) {
        const spark = document.createElement('span');
        spark.className = 'fx-spark';
        const angle = (i / 6) * Math.PI * 2;
        spark.style.left = `${x}px`;
        spark.style.top = `${y}px`;
        spark.style.setProperty('--sx', `${Math.cos(angle) * 34}px`);
        spark.style.setProperty('--sy', `${Math.sin(angle) * 34 - 10}px`);
        sparkLayer.appendChild(spark);
        later(() => spark.remove(), 750);
      }
      const check = document.createElement('span');
      check.className = 'fx-spark-check';
      check.textContent = '✓';
      check.style.left = `${x}px`;
      check.style.top = `${y}px`;
      sparkLayer.appendChild(check);
      later(() => check.remove(), 750);
    };
    const popBadges = () => {
      root.querySelectorAll('[data-fx-badge]').forEach((badge) => {
        badge.classList.remove('fx-pop');
        void (badge as HTMLElement).offsetWidth;
        badge.classList.add('fx-pop');
      });
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (has('add-to-cart-spark') && target.closest?.('[data-fx-add]')) {
        burst(e.clientX, e.clientY);
      }
      // Badge pop also fires from the add click itself: NumberFlow badges
      // (modal/demo header) render the count in shadow DOM, so the text
      // MutationObserver below can never see the change there.
      if (has('cart-badge-bounce') && target.closest?.('[data-fx-add]')) {
        later(popBadges, 180);
      }
      if (
        (has('smooth-category-morph') || has('stagger-product-grid')) &&
        target.closest?.('[data-fx-cat]')
      ) {
        // Let the renderer swap the grid, then replay the stagger cascade
        // on the fresh cards (the pill itself morphs via CSS transition).
        // 16ms (let React commit the grid swap) + synchronous release +
        // 210ms max stagger delay + 280ms duration ≈ 0.51s worst card,
        // first cards visible almost immediately.
        later(() => {
          discover(root);
          armEntrances(true, true);
        }, 16);
      }
    };
    if (
      has('add-to-cart-spark') ||
      has('smooth-category-morph') ||
      has('stagger-product-grid') ||
      has('cart-badge-bounce')
    ) {
      root.addEventListener('click', onClick, { passive: true });
      cleanups.push(() => root.removeEventListener('click', onClick));
    }

    // ---- Cart badge pop on count change --------------------------------
    const badgeObservers: MutationObserver[] = [];
    const observedBadges = new WeakSet<HTMLElement>();
    const armBadges = () => {
      if (!has('cart-badge-bounce')) return;
      root.querySelectorAll('[data-fx-badge]').forEach((el) => {
        const badge = el as HTMLElement;
        if (observedBadges.has(badge)) return;
        observedBadges.add(badge);
        let last = badge.textContent;
        const mo = new MutationObserver(() => {
          if (badge.textContent === last) return;
          last = badge.textContent;
          badge.classList.remove('fx-pop');
          void badge.offsetWidth;
          badge.classList.add('fx-pop');
        });
        mo.observe(badge, { childList: true, characterData: true, subtree: true });
        badgeObservers.push(mo);
      });
    };
    armBadges();
    cleanups.push(() => badgeObservers.forEach((mo) => mo.disconnect()));

    // ---- 21 bento-border-beam: beam only the first 8 cards (perf) ----
    const markBeamCards = () => {
      if (!has('bento-border-beam')) return;
      root.querySelectorAll('[data-fx-card]').forEach((card, i) => {
        if (i < 8) (card as HTMLElement).dataset.fxBeam = '';
        else delete (card as HTMLElement).dataset.fxBeam;
      });
    };
    if (has('bento-border-beam')) {
      markBeamCards();
      (root as unknown as { __fxMarkBeam?: () => void }).__fxMarkBeam = markBeamCards;
      cleanups.push(() => root.querySelectorAll('[data-fx-beam]').forEach((el) => delete (el as HTMLElement).dataset.fxBeam));
    }

    // ---- 27 hover-product-angle-swap: second-angle clone layer --------
    const syncAngleClones = () => {
      if (!has('hover-product-angle-swap')) return;
      [...root.querySelectorAll('[data-fx-card]')].slice(0, 12).forEach((card) => {
        const node = card as HTMLElement;
        const img = node.querySelector('img:not(.fx-angle-clone)') as HTMLImageElement | null;
        if (!img) return;
        let clone = node.querySelector('.fx-angle-clone') as HTMLImageElement | null;
        if (!clone) {
          clone = document.createElement('img');
          clone.className = 'fx-angle-clone';
          clone.alt = '';
          clone.setAttribute('aria-hidden', 'true');
          node.appendChild(clone);
        }
        if (clone.src === img.src && clone.style.width) return; // already synced — no layout reads
        clone.src = img.src;
        const cr = node.getBoundingClientRect();
        const ir = img.getBoundingClientRect();
        clone.style.left = `${ir.left - cr.left}px`;
        clone.style.top = `${ir.top - cr.top}px`;
        clone.style.width = `${ir.width}px`;
        clone.style.height = `${ir.height}px`;
      });
    };
    if (has('hover-product-angle-swap')) {
      requestAnimationFrame(syncAngleClones);
      cleanups.push(() => root.querySelectorAll('.fx-angle-clone').forEach((el) => el.remove()));
      (root as unknown as { __fxSyncAngle?: () => void }).__fxSyncAngle = syncAngleClones;
    }

    // ---- 28 price-number-roll: count between old/new price text -------
    const priceState = new WeakMap<HTMLElement, number>();
    const PRICE_RE = /([\d][\d,\u0660-\u0669]*)/;
    const rollPrice = (el: HTMLElement, from: number, to: number) => {
      const template = el.textContent || '';
      const start = performance.now();
      el.classList.remove('fx-price-rolling');
      void el.offsetWidth;
      el.classList.add('fx-price-rolling');
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 450);
        const eased = 1 - Math.pow(1 - t, 3);
        const value = Math.round(from + (to - from) * eased);
        el.textContent = template.replace(PRICE_RE, formatNum(value));
        if (t < 1) requestAnimationFrame(tick);
        else later(() => el.classList.remove('fx-price-rolling'), 60);
      };
      requestAnimationFrame(tick);
    };
    let priceElsCache: HTMLElement[] = [];
    let priceCardCount = -1;
    const scanPrices = (rollChanged: boolean) => {
      if (!has('price-number-roll')) return;
      const cardCount = root.querySelectorAll('[data-fx-card]').length;
      if (cardCount !== priceCardCount) {
        priceCardCount = cardCount;
        const els = new Set<HTMLElement>();
        root.querySelectorAll('[data-cart-total], [data-preview-cart-total], [data-fx-price]').forEach((el) => els.add(el as HTMLElement));
        root.querySelectorAll('[data-fx-card] *').forEach((el) => {
          const node = el as HTMLElement;
          if (node.children.length === 0 && /(ج\.م|EGP|ر\.س|\$)/.test(node.textContent || '')) els.add(node);
        });
        priceElsCache = [...els];
      }
      const els = priceElsCache.filter((el) => el.isConnected);
      els.forEach((el) => {
        if (el.classList.contains('fx-price-rolling')) return; // own roll writes
        const m = (el.textContent || '').replace(/,/g, '').match(/[\d]+/);
        if (!m) return;
        const value = parseInt(m[0], 10);
        const prev = priceState.get(el);
        priceState.set(el, value);
        if (rollChanged && prev !== undefined && prev !== value && !el.classList.contains('fx-price-rolling')) {
          rollPrice(el, prev, value);
          priceState.set(el, value);
        }
      });
    };
    if (has('price-number-roll')) scanPrices(false);

    // ---- 29 checkout-celebration-burst --------------------------------
    const celebrated = new WeakSet<Element>();
    const celebrate = () => {
      const layer = root.querySelector('[data-fx-celebrate-layer]') as HTMLElement | null;
      const accent = getComputedStyle(root).getPropertyValue('--fx-accent').trim() || '#D9722B';
      // DOM confetti pieces (no extra bundle; GPU transform/opacity).
      if (layer) {
        const colors = [accent, '#16a34a', '#f5b301', '#7c5cff', '#22c3aa'];
        const w = layer.clientWidth || root.clientWidth;
        for (let i = 0; i < 30; i++) {
          const piece = document.createElement('span');
          piece.className = 'fx-confetti-piece';
          piece.style.left = `${w / 2 + (Math.random() - 0.5) * w * 0.5}px`;
          piece.style.top = '18%';
          piece.style.background = colors[i % colors.length];
          piece.style.setProperty('--cx', `${(Math.random() - 0.5) * 340}px`);
          piece.style.setProperty('--cy', `${180 + Math.random() * 260}px`);
          piece.style.setProperty('--cr', `${360 + Math.random() * 540}deg`);
          piece.style.animationDelay = `${Math.random() * 0.18}s`;
          layer.appendChild(piece);
          later(() => piece.remove(), 1900);
        }
      }
      // canvas-confetti (already a platform dependency) for the big burst.
      void import('canvas-confetti')
        .then((mod) => {
          const confetti = (mod as { default: (o: Record<string, unknown>) => void }).default;
          confetti({ particleCount: 90, spread: 75, origin: { y: 0.3 }, colors: [accent, '#16a34a', '#f5b301'], disableForReducedMotion: true });
        })
        .catch(() => undefined);
    };
    const scanCelebration = () => {
      if (!has('checkout-celebration-burst')) return;
      root.querySelectorAll('h1, h2, h3, p, [data-order-success]').forEach((el) => {
        if (celebrated.has(el)) return;
        if (el.hasAttribute('data-order-success') || /تم استلام طلبك|تم تأكيد الطلب|order (confirmed|received)/i.test(el.textContent || '')) {
          celebrated.add(el);
          celebrate();
        }
      });
    };
    if (has('checkout-celebration-burst')) scanCelebration();

    // ---- 26 elastic-cart-drawer: sheet portals outside the root -------
    if (has('elastic-cart-drawer')) {
      const seenSheets = new WeakSet<Element>();
      const armSheet = () => {
        document.querySelectorAll('[data-cart-sheet], [data-fx-cart-drawer]').forEach((sheet) => {
          if (seenSheets.has(sheet)) return;
          seenSheets.add(sheet);
          const target = (sheet.parentElement || sheet) as HTMLElement;
          target.classList.remove('fx-elastic-in');
          void target.offsetWidth;
          target.classList.add('fx-elastic-in');
          later(() => target.classList.remove('fx-elastic-in'), 700);
        });
      };
      armSheet();
      const sheetMo = new MutationObserver(armSheet);
      sheetMo.observe(document.body, { childList: true, subtree: true });
      cleanups.push(() => sheetMo.disconnect());
    }

    // ---- جرّب micro-triggers from the Studio panel ----------------------
    const onTry = (e: Event) => {
      const id = (e as CustomEvent<{ id?: MotionEffectId }>).detail?.id;
      if (!id || !has(id)) return;
      // The Studio toggle both re-runs this effect (arm) and fires
      // sketch-fx-try 90ms later — replaying again would restart the
      // cascade mid-flight and double its visible duration.
      if (performance.now() - lastArmAt < 700) return;
      if (id === 'stagger-product-grid') {
        armEntrances(true, true);
      } else if (
        id === 'scroll-reveal-fade' ||
        id === 'section-blur-focus' ||
        id === 'masked-headline-reveal'
      ) {
        armEntrances(true);
      } else if (id === 'add-to-cart-spark') {
        const r = root.getBoundingClientRect();
        burst(r.left + r.width / 2, r.top + Math.min(320, r.height / 2));
      } else if (id === 'cart-badge-bounce') {
        popBadges();
      } else if (id === 'infinite-smooth-marquee') {
        const track = root.querySelector('.fx-marquee-track') as HTMLElement | null;
        if (track) {
          track.style.animation = 'none';
          void track.offsetWidth;
          track.style.animation = '';
        }
      } else if (id === 'skeleton-shimmer-load') {
        root.querySelectorAll('[data-fx-card] img, .store-hero img, [data-smart-hero] img').forEach((img) => {
          img.classList.add('fx-img-loading');
          later(() => img.classList.remove('fx-img-loading'), 900);
        });
      } else if (id === 'clip-path-image-wipe') {
        armEntrances(true, true);
      } else if (id === 'split-word-blur-reveal') {
        root.querySelectorAll('[data-fx-headline]').forEach((el) => {
          const node = el as HTMLElement;
          splitHeadlineWords(node);
          node.classList.remove('fx-words-in');
          requestAnimationFrame(() => requestAnimationFrame(() => node.classList.add('fx-words-in')));
        });
      } else if (id === 'kinetic-scroll-skew') {
        root.style.setProperty('--fx-skew', '-2.2deg');
        later(() => root.style.setProperty('--fx-skew', '0deg'), 420);
      } else if (id === 'price-number-roll') {
        root.querySelectorAll('[data-cart-total], [data-preview-cart-total], [data-fx-price]').forEach((el) => {
          const node = el as HTMLElement;
          const m = (node.textContent || '').replace(/,/g, '').match(/[\d]+/);
          if (m) rollPrice(node, Math.round(parseInt(m[0], 10) * 0.8), parseInt(m[0], 10));
        });
      } else if (id === 'checkout-celebration-burst') {
        celebrate();
      } else if (id === 'elastic-cart-drawer') {
        document.querySelectorAll('[data-cart-sheet]').forEach((sheet) => {
          const target = (sheet.parentElement || sheet) as HTMLElement;
          target.classList.remove('fx-elastic-in');
          void target.offsetWidth;
          target.classList.add('fx-elastic-in');
        });
      }
      // Hover/pointer effects (zoom, lift, press, magnetic, tilt, sheen,
      // spotlight, float, glass, progress, parallax, morph) preview live
      // in the frame the moment they are toggled on — no trigger needed.
    };
    window.addEventListener('sketch-fx-try', onTry);
    cleanups.push(() => window.removeEventListener('sketch-fx-try', onTry));

    // ---- Rescan on DOM changes (category switch, search, cart) ---------
    let rescanRaf = 0;
    const mo = new MutationObserver((mutations) => {
      const addedText = mutations.some((m) =>
        [...m.addedNodes].some((n) => /تم استلام|تم تأكيد|order (confirmed|received)/i.test(n.textContent || '')),
      );
      if (rescanRaf) return;
      rescanRaf = requestAnimationFrame(() => {
        rescanRaf = 0;
        discover(root);
        armEntrances();
        armBadges();
        (root as unknown as { __fxArmImages?: () => void }).__fxArmImages?.();
        (root as unknown as { __fxSyncAngle?: () => void }).__fxSyncAngle?.();
        (root as unknown as { __fxMarkBeam?: () => void }).__fxMarkBeam?.();
        scanPrices(true);
        if (addedText) scanCelebration();
      });
    });
    mo.observe(root, { childList: true, subtree: true, characterData: has('price-number-roll') });
    cleanups.push(() => {
      mo.disconnect();
      if (rescanRaf) cancelAnimationFrame(rescanRaf);
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      cleanups.forEach((fn) => fn());
      pending.clear();
      entering.clear();
      root.querySelectorAll('[data-fx-headline]').forEach((el) => {
        const node = el as HTMLElement;
        const original = splitOriginals.get(node);
        if (original !== undefined && node.querySelector('.fx-word')) node.textContent = original;
        node.classList.remove('fx-words-in');
      });
      root.querySelectorAll('.fx-pre, [data-fx-done]').forEach((el) => {
        el.classList.remove('fx-pre', 'fx-in', 'fx-force');
        delete (el as HTMLElement).dataset.fxDone;
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, opts?.mountKey]);
}

/** Convenience: resolved effects for a config (undefined -> balanced). */
export function motionEffectsForConfig(
  config: { motionEffects?: readonly MotionEffectId[] } | null | undefined,
): MotionEffectId[] {
  return resolveMotionEffects(config);
}
