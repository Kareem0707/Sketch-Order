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
import {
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
  if (active.length === 0) return {};
  return {
    'data-fx-root': '',
    'data-fx': active.join(' '),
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
  children: React.ReactNode;
}> = ({ effects, accent, opts, className, style, children }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  useMotionEffects(rootRef, effects, opts);
  const attrs = motionRootAttrs(effects, accent, opts);
  return (
    <div
      ref={rootRef}
      {...attrs}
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

function findScroller(root: HTMLElement): HTMLElement | Window {
  let node: HTMLElement | null = root.parentElement;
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

    // ---- Entrances: reveal / stagger / blur-focus / headline ----------
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (entry.isIntersecting) {
                  entry.target.classList.add('fx-in');
                  io?.unobserve(entry.target);
                }
              }
            },
            { threshold: 0.08, rootMargin: '0px 0px -4% 0px' },
          )
        : null;

    const armEntrances = (replay = false) => {
      const targets: HTMLElement[] = [];
      if (has('scroll-reveal-fade') || has('section-blur-focus')) {
        root
          .querySelectorAll(
            '.store-hero, [data-fx-hero], [data-smart-hero], .store-products, [data-mini-products], [data-fx-section]',
          )
          .forEach((el) => {
            // .reveal sections belong to reveal.ts — never double-animate.
            if (!(el as HTMLElement).classList.contains('reveal')) {
              targets.push(el as HTMLElement);
            }
          });
      }
      if (has('stagger-product-grid')) {
        const cards = [...root.querySelectorAll('[data-fx-card]')] as HTMLElement[];
        cards.forEach((card, i) => {
          card.style.setProperty('--fx-i', String(Math.min(i, 14)));
          targets.push(card);
        });
      }
      if (has('masked-headline-reveal')) {
        root
          .querySelectorAll('[data-fx-headline]')
          .forEach((el) => targets.push(el as HTMLElement));
      }
      for (const el of targets) {
        if (replay) el.classList.remove('fx-in');
        if (!el.classList.contains('fx-pre')) el.classList.add('fx-pre');
        if (io) io.observe(el);
        else el.classList.add('fx-in');
      }
      // In-view at arm time (hero on load, esp. inside the demo phone
      // frame / preview scroll container): release next frame so the
      // entrance still animates but content never sits invisible
      // waiting on the IO rootMargin/threshold or the safety timer.
      requestAnimationFrame(() => {
        for (const el of targets) {
          const r = el.getBoundingClientRect();
          if (r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth) {
            el.classList.add('fx-in');
            io?.unobserve(el);
          }
        }
      });
      // Safety net: nothing may stay hidden (mirrors reveal.ts), then the
      // entrance classes come off entirely so the stagger transition-delay
      // can never leak into hover transitions (card lift / press).
      later(() => targets.forEach((el) => el.classList.add('fx-in')), 2500);
      later(
        () => targets.forEach((el) => el.classList.remove('fx-pre', 'fx-in')),
        4500,
      );
    };
    armEntrances();
    // Two frames later the just-armed .fx-pre state has painted; releasing
    // in-view targets through the IO is instant, below-fold ones wait.
    cleanups.push(() => io?.disconnect());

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
    const scroller = findScroller(root);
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
      });
    };
    if (has('sticky-glass-navbar') || progressFill || heroImg) {
      scroller.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
      cleanups.push(() => {
        scroller.removeEventListener('scroll', onScroll);
        if (scrollRaf) cancelAnimationFrame(scrollRaf);
        root.classList.remove('fx-scrolled');
        if (heroImg) heroImg.style.translate = '';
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
          root.querySelectorAll('[data-fx-card]').forEach((el) => {
            const node = el as HTMLElement;
            if (node !== card && node.style.transform) node.style.transform = '';
          });
          if (card) {
            const r = card.getBoundingClientRect();
            const px = (e.clientX - r.left) / r.width;
            const py = (e.clientY - r.top) / r.height;
            card.style.transform = `perspective(900px) rotateX(${((0.5 - py) * 8).toFixed(2)}deg) rotateY(${((px - 0.5) * 8).toFixed(2)}deg)`;
            card.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
            card.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
          }
        }
      };
      const onPointerMove = (e: PointerEvent) => {
        lastEvent = e;
        if (!pointerRaf) pointerRaf = requestAnimationFrame(applyPointer);
      };
      const onPointerLeave = () => {
        root.querySelectorAll('[data-fx-cta], [data-fx-card]').forEach((el) => {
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
      if (has('smooth-category-morph') && target.closest?.('[data-fx-cat]')) {
        // Let the renderer swap the grid, then replay the stagger cascade
        // on the fresh cards (the pill itself morphs via CSS transition).
        later(() => {
          discover(root);
          armEntrances(true);
        }, 60);
      }
    };
    if (has('add-to-cart-spark') || has('smooth-category-morph') || has('cart-badge-bounce')) {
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

    // ---- جرّب micro-triggers from the Studio panel ----------------------
    const onTry = (e: Event) => {
      const id = (e as CustomEvent<{ id?: MotionEffectId }>).detail?.id;
      if (!id || !has(id)) return;
      if (
        id === 'scroll-reveal-fade' ||
        id === 'stagger-product-grid' ||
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
      }
      // Hover/pointer effects (zoom, lift, press, magnetic, tilt, sheen,
      // spotlight, float, glass, progress, parallax, morph) preview live
      // in the frame the moment they are toggled on — no trigger needed.
    };
    window.addEventListener('sketch-fx-try', onTry);
    cleanups.push(() => window.removeEventListener('sketch-fx-try', onTry));

    // ---- Rescan on DOM changes (category switch, search, cart) ---------
    let rescanRaf = 0;
    const mo = new MutationObserver(() => {
      if (rescanRaf) return;
      rescanRaf = requestAnimationFrame(() => {
        rescanRaf = 0;
        discover(root);
        armEntrances();
        armBadges();
        (root as unknown as { __fxArmImages?: () => void }).__fxArmImages?.();
      });
    });
    mo.observe(root, { childList: true, subtree: true });
    cleanups.push(() => {
      mo.disconnect();
      if (rescanRaf) cancelAnimationFrame(rescanRaf);
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      cleanups.forEach((fn) => fn());
      root
        .querySelectorAll('.fx-pre')
        .forEach((el) => el.classList.remove('fx-pre', 'fx-in'));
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
