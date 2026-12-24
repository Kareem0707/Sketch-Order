// STEP 4: street-poster-brutalist hero architecture (extracted verbatim from
// FullBleedHeroSystem.tsx; shared atoms in ../heroShared).
import React from 'react';
import {
  Cta,
  Headline,
  Img,
  SHADOW,
  Subtitle,
  type Ctx,
} from '../heroShared';


const Street: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const ticker = 'DROP #04 • LIMITED EDITION • #033 / 100 • ';
  if (m) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden bg-[#111215] pb-6 text-white">
        <div className="overflow-hidden bg-[#F97316] py-2 text-[11px] font-black tracking-[0.14em] text-black">
          <span className="block truncate px-4">{ticker.repeat(2)}</span>
        </div>
        <div className="px-4 pt-4">
          <div className="relative w-full overflow-hidden rounded-[4px] border-2 border-white/80">
            <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-[4/3] w-full object-cover object-center" />
            <span className="absolute bottom-3 end-3 rounded-full bg-black/70 px-3 py-1 text-[11px] font-black">#033 / 100</span>
          </div>
          <Headline ctx={ctx} className="mt-4 w-full max-w-full text-[30px] leading-[1.2]" />
          <Subtitle ctx={ctx} className="mt-2 text-sm text-white/70" />
          <Cta ctx={ctx} className="mt-4 w-full rounded-[2px] bg-[#F97316] text-black" />
        </div>
      </div>
    );
  }
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#111215] text-white">
      <Img ctx={ctx} src={ctx.props.heroImage} className="absolute inset-0 h-full w-full object-cover object-center" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(10,10,12,0.92),rgba(10,10,12,0.25)_55%,rgba(10,10,12,0.35))]" />
      <div className="relative z-10 overflow-hidden bg-[#F97316] py-2 text-xs font-black tracking-[0.16em] text-black">
        <span className="block truncate px-6">{ticker.repeat(4)}</span>
      </div>
      {/* Explicit 1380 content column (see Cinema note). */}
      <div className="relative z-10 mx-auto mt-auto w-full max-w-[1380px] px-8 pb-12">
        <span className="text-xs font-black tracking-[0.2em] text-[#F97316]">SEASON 04 / 2026</span>
        <Headline ctx={ctx} className={`${SHADOW} mt-2 max-w-[900px] text-[64px] leading-[1.05]`} />
        <Subtitle ctx={ctx} className="mt-3 max-w-[560px] text-white/80" />
        <Cta ctx={ctx} className="mt-6 rounded-[2px] bg-[#F97316] px-8 text-black" />
      </div>
    </div>
  );
};

// 9 — interactive-look-checklist (Midtown / Set / Kaira; cap 12)
export default Street;
