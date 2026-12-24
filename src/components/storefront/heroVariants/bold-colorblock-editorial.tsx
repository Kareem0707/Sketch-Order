// STEP 4: bold-colorblock-editorial hero architecture (extracted verbatim from
// FullBleedHeroSystem.tsx; shared atoms in ../heroShared).
import React from 'react';
import {
  Cta,
  Eyebrow,
  GOLD,
  Headline,
  Img,
  Subtitle,
  type Ctx,
} from '../heroShared';


const Colorblock: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const bg = ctx.polarity === 'dark' ? '#14100C' : ctx.richBg;
  if (m) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden px-4 pt-7 pb-6 text-[#FFF7EA]" style={{ backgroundColor: bg }}>
        <Eyebrow ctx={ctx} style={{ color: GOLD }} />
        <Headline ctx={ctx} className="mt-3 w-full max-w-full text-[30px] leading-[1.2]" />
        <Subtitle ctx={ctx} className="mt-2 text-sm text-[#FFF7EA]/75" />
        <div className="mt-5 w-full overflow-hidden rounded-t-[160px] rounded-b-[20px] border border-white/15">
          <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-[4/3] w-full object-cover object-center" />
        </div>
        <Cta ctx={ctx} className="mt-5 w-full rounded-[2px] border bg-transparent tracking-[0.12em]" style={{ borderColor: GOLD, color: GOLD }} />
      </div>
    );
  }
  return (
    <div className="grid flex-1 grid-cols-12 overflow-hidden text-[#FFF7EA]" style={{ backgroundColor: bg }}>
      <div className="col-span-6 flex min-w-0 flex-col justify-center sf-stage-pad-start py-16">
        <Eyebrow ctx={ctx} style={{ color: GOLD }} />
        <Headline ctx={ctx} className="mt-4 text-[50px] leading-[1.15]" />
        <Subtitle ctx={ctx} className="mt-4 max-w-[480px] text-[#FFF7EA]/75" />
        <div className="mt-8">
          <Cta ctx={ctx} className="rounded-[2px] border bg-transparent px-8 tracking-[0.12em]" style={{ borderColor: GOLD, color: GOLD }} />
        </div>
      </div>
      <div className="relative col-span-6 min-w-0 overflow-hidden">
        <Img ctx={ctx} src={ctx.props.heroImage} className="absolute inset-0 h-full w-full object-cover object-center" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(to left, transparent 55%, ${bg})` }} />
      </div>
    </div>
  );
};

// 4 — dark-bento-tech-grid (Codebase stacked mobile, zero overflow)
export default Colorblock;
