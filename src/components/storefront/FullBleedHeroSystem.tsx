// FullBleedHeroSystem — 10 hero architectures, prop-driven trees.
// STEP 4: architecture trees are per-variant lazy chunks
// (heroVariants/<variant>.tsx, shared atoms in heroShared.tsx);
// this shell resolves copy/polarity/font and mounts only the
// variant the surface actually renders.
//
// ROOT RULE: no viewport-breakpoint structural classes anywhere in
// this file. viewportMode decides the tree. 'responsive' (live
// store / preview modal / studio phone frame) measures the
// CONTAINER width with ResizeObserver. Covers force the tree.
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_HERO_POLARITY,
  displayFontStack,
} from '../../lib/heroLite';
import { observeCoverResize } from './coverObservers';
import {
  FloatingHeader,
  RICH_BG,
  SURFACE,
  hashOf,
  resolveCopy,
  type Ctx,
  type FullBleedHeroSystemProps,
  type HeroLayoutMode,
  type HeroProductLite,
} from './heroShared';

export type {
  FullBleedHeroSurface,
  FullBleedHeroSystemProps,
  HeroLayoutMode,
  HeroProductLite,
  HeroViewportMode,
} from './heroShared';

const variantLoaders = import.meta.glob<{
  default: React.FC<{ ctx: Ctx }>;
}>('./heroVariants/*.tsx');

export const FullBleedHeroSystem: React.FC<FullBleedHeroSystemProps> = (props) => {
  const lang = props.lang ?? 'ar';
  const layout: HeroLayoutMode =
    props.viewportMode ??
    props.layout ??
    (props.surface === 'live' ? 'responsive' : props.surface === 'desktop-cover' ? 'desktop' : 'mobile');
  // Container-width engine: responsive follows the actual box width
  // (phone frame on desktop = mobile tree), never viewport breakpoints.
  const sectionRef = useRef<HTMLElement | null>(null);
  const [containerMobile, setContainerMobile] = useState<boolean>(
    () => typeof window === 'undefined' || window.innerWidth < 768,
  );
  useEffect(() => {
    if (layout !== 'responsive') return;
    const el = sectionRef.current;
    if (!el) return;
    return observeCoverResize(el, (width) => {
      if (width > 0) setContainerMobile(width < 768);
    });
  }, [layout]);
  const mode: 'mobile' | 'desktop' =
    layout === 'mobile' ? 'mobile' : layout === 'desktop' ? 'desktop' : containerMobile ? 'mobile' : 'desktop';
  const products: HeroProductLite[] =
    props.products ??
    (props.featuredName
      ? [{ name: props.featuredName, price: props.featuredPrice ?? 0, imageUrl: props.heroImage }]
      : []);
  const polarity = props.polarity ?? DEFAULT_HERO_POLARITY[props.variant];
  const font = props.displayFont ?? 'Cairo';
  const ctx: Ctx = {
    props,
    mode,
    lang,
    copy: resolveCopy(props, lang),
    products,
    featured: products[0],
    polarity,
    font,
    fontStack: displayFontStack(font),
    surf: SURFACE[polarity],
    richBg: RICH_BG[hashOf(props.slug) % RICH_BG.length],
  };
  const Tree = useMemo(() => {
    const loader =
      variantLoaders[`./heroVariants/${props.variant}.tsx`] ??
      variantLoaders['./heroVariants/focal-centered-layered.tsx'];
    return React.lazy(() => loader());
  }, [props.variant]);
  const cinema = props.variant === 'fullbleed-cinema-center';
  const heightCls = props.isCover
    ? 'h-full min-h-0 flex-1'
    : mode === 'desktop'
      ? cinema
        ? 'min-h-[100svh]'
        : 'min-h-[88vh]'
      : cinema
        ? 'min-h-[92svh]'
        : '';
  return (
    <section
      ref={sectionRef}
      data-fullbleed-hero={props.variant}
      data-hero-surface={props.surface}
      data-hero-layout={layout}
      data-hero-viewport-mode={mode}
      data-hero-polarity={polarity}
      data-display-font={font}
      dir={lang === 'en' ? 'ltr' : 'rtl'}
      className={`@container group/hero relative flex w-full min-w-0 flex-col overflow-hidden ${heightCls} ${props.className ?? ''}`}
      style={{ fontFamily: `'Tajawal', 'Cairo', sans-serif` }}
    >
      <Suspense
        fallback={
          <div
            // BLOCK1 CLS: reserve the mobile hero height (560) /
            // desktop 88vh so the variant chunk landing does not
            // push <main> down (was 320 -> ~596, CLS 0.169 on nbt).
            className="min-h-[560px] flex-1 lg:min-h-[88vh]"
            style={{ backgroundColor: ctx.surf.bg }}
            aria-hidden="true"
          />
        }
      >
        <Tree ctx={ctx} />
      </Suspense>
      {!props.hideHeader && cinema && <FloatingHeader ctx={ctx} />}
    </section>
  );
};

export default FullBleedHeroSystem;

