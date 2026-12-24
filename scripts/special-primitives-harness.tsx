// Dev-only harness for Special Templates primitives (Phase 2).
// NOT imported by the app; served manually via vite dev:
//   npx vite --port 5199
//   /scripts/special-primitives-harness.html?dir=rtl
// Self-checks write JSON into #results for headless-Chrome probes.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MaskedMedia } from '../src/components/special/primitives/masks';
import { ClipFrame, CornerCrosshairs } from '../src/components/special/primitives/frames';
import { OpticalLens } from '../src/components/special/primitives/lens';
import { Magnetic, TiltPedestal } from '../src/components/special/primitives/magnetic';
import { OrbitalDock, VerticalIndexRail } from '../src/components/special/primitives/navigation';
import { SpecialBottomSheet } from '../src/components/special/primitives/sheets-decks';
import { SnapDeck } from '../src/components/special/primitives/snap-deck';
import { ScrollDrawnSeam, VelocityMarquee } from '../src/components/special/primitives/scroll-art';
import {
  deriveSpecialAccentTokens,
  specialAccentVars,
} from '../src/utils/special-color-tokens';
import { contrastRatio } from '../src/utils/theme-contrast';

const params = new URLSearchParams(location.search);
const dir = params.get('dir') === 'ltr' ? 'ltr' : 'rtl';
document.documentElement.dir = dir;
document.documentElement.lang = dir === 'rtl' ? 'ar' : 'en';

const IMG =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e63926"/><stop offset="1" stop-color="#1a1a2e"/></linearGradient></defs><rect width="600" height="750" fill="url(#g)"/><circle cx="300" cy="330" r="150" fill="#f5f0e8" opacity="0.85"/></svg>',
  );

const accents = ['#00FF88', '#7C3AED', '#F9C6D3'];
const tokenChecks = accents.map((accent) => {
  const t = deriveSpecialAccentTokens(accent);
  return {
    accent,
    inkOnStrong: +contrastRatio(t.accentInk, t.accentStrong).toFixed(2),
    textOnBg: +contrastRatio(t.accentText, '#080808').toFixed(2),
    textOnCard: +contrastRatio(t.accentText, '#121214').toFixed(2),
  };
});
const tokens = deriveSpecialAccentTokens('#E63926');

const items = [
  { id: 'home', label: 'الرئيسية' },
  { id: 'shop', label: 'المتجر', badge: 2 },
  { id: 'cart', label: 'السلة' },
];

const App: React.FC = () => {
  const [active, setActive] = useState('home');
  const [sheet, setSheet] = useState(false);
  return (
    <div
      style={{
        ...(specialAccentVars(tokens) as React.CSSProperties),
        background: '#080808',
        color: '#f5f0e8',
        fontFamily: 'system-ui, sans-serif',
        minHeight: '220dvh',
        padding: 20,
        position: 'relative',
        overflowX: 'clip',
      }}
    >
      <CornerCrosshairs />
      <h1>Special primitives harness</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 18 }}>
        <MaskedMedia variant="blob" src={IMG} alt="blob" levitate />
        <MaskedMedia variant="arch" src={IMG} alt="arch" />
        <MaskedMedia variant="keyhole" src={IMG} alt="keyhole" />
        <MaskedMedia variant="stone" src={IMG} alt="stone" />
        <ClipFrame variant="chamfer" glow>
          <div style={{ padding: 22 }}>Monolith chamfer</div>
        </ClipFrame>
        <ClipFrame variant="octagon">
          <div style={{ padding: 22 }}>Nexus octagon</div>
        </ClipFrame>
        <OpticalLens src={IMG} alt="lens product" />
        <TiltPedestal>
          <MaskedMedia variant="capsule" src={IMG} alt="pedestal" />
        </TiltPedestal>
      </div>
      <Magnetic>
        <button
          type="button"
          className="sp-tap"
          onClick={() => setSheet(true)}
          style={{
            borderRadius: 999,
            border: 'none',
            paddingInline: 26,
            background: tokens.accentStrong,
            color: tokens.accentInk,
            fontWeight: 900,
            cursor: 'pointer',
          }}
        >
          افتح الشيت
        </button>
      </Magnetic>
      <SnapDeck ariaLabel="deck">
        {[1, 2, 3].map((n) => (
          <ClipFrame key={n} variant="chamfer-sm">
            <div style={{ padding: 30 }}>Card {n}</div>
          </ClipFrame>
        ))}
      </SnapDeck>
      <VelocityMarquee>
        <span style={{ paddingInline: 18, fontWeight: 900 }}>MONOLITH ✦ DROP ✦ </span>
        <span style={{ paddingInline: 18, fontWeight: 900 }}>MONOLITH ✦ DROP ✦ </span>
      </VelocityMarquee>
      <ScrollDrawnSeam />
      <OrbitalDock items={items} activeId={active} onSelect={setActive} />
      <VerticalIndexRail items={items} activeId={active} onSelect={setActive} />
      <SpecialBottomSheet
        open={sheet}
        onOpenChange={setSheet}
        title="اختر المقاس"
        description="Bottom sheet primitive"
        rtl={dir === 'rtl'}
      >
        <button type="button" className="sp-tap" style={{ width: '100%' }}>
          مقاس 42 — أضف للسلة
        </button>
      </SpecialBottomSheet>
      <pre id="results" style={{ whiteSpace: 'pre-wrap', fontSize: 11 }} />
    </div>
  );
};

createRoot(document.getElementById('root')!).render(<App />);

setTimeout(() => {
  if (!params.has('noscroll')) window.scrollTo(0, 600);
  setTimeout(() => {
    const q = (s: string) => document.querySelector(s);
    const qa = (s: string) => [...document.querySelectorAll(s)];
    const dock = q('[data-special-orbital-dock]') as HTMLElement | null;
    const rail = q('[data-special-index-rail]') as HTMLElement | null;
    const seamPath = qa('[data-special-seam] path')[1] as SVGPathElement | undefined;
    const marquee = q('.sp-marquee-track') as HTMLElement | null;
    const tapHeights = qa('.sp-tap').map((el) => Math.round(el.getBoundingClientRect().height)).filter((h) => h > 0);
    const results = {
      dir,
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      masks: qa('[data-special-mask]').length,
      frames: qa('[data-special-frame]').length,
      lens: !!q('[data-special-lens]'),
      magnetic: !!q('[data-special-magnetic]'),
      tilt: !!q('[data-special-tilt]'),
      dockVisible: !!dock && dock.getBoundingClientRect().width > 0,
      dockCenterDelta: dock
        ? Math.round(Math.abs(dock.getBoundingClientRect().left + dock.getBoundingClientRect().width / 2 - window.innerWidth / 2))
        : null,
      railDisplay: rail ? getComputedStyle(rail).display : null,
      snapDeck: !!q('[data-special-snap-deck]'),
      seamDashoffset: seamPath ? seamPath.getAttribute('stroke-dashoffset') : null,
      marqueeAnimation: marquee ? getComputedStyle(marquee).animationName : null,
      minTapHeight: tapHeights.length ? Math.min(...tapHeights) : null,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      tokenChecks,
    };
    document.getElementById('results')!.textContent =
      'HARNESS_RESULTS ' + JSON.stringify(results);
  }, 350);
}, 500);
