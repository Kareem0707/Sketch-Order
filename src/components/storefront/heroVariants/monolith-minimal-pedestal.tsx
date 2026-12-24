// STEP 4: monolith-minimal-pedestal hero architecture (extracted verbatim from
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


const Monolith: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const warm = ctx.polarity === 'warm';
  const bg = warm ? '#EAE4DC' : '#09090B';
  const ink = warm ? '#1A1816' : '#FFFFFF';
  return (
    <div className={`relative flex flex-1 flex-col items-center justify-center overflow-hidden text-center ${m ? 'px-4 py-10' : 'px-12 py-16'}`} style={{ backgroundColor: bg, color: ink }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-3 border" style={{ borderColor: warm ? 'rgba(26,24,22,0.18)' : 'rgba(198,161,91,0.45)' }} />
      {/* Explicit 1380 content column (see Cinema note); children
          are max-w capped + centered, so geometry is unchanged. */}
      <div className="relative mx-auto flex w-full max-w-[1380px] flex-col items-center">
      <Eyebrow ctx={ctx} className="relative tracking-[0.3em]" style={{ color: GOLD }} />
      <div className={`relative mt-5 overflow-hidden ${m ? 'w-[72%] max-w-[280px]' : 'w-[min(420px,42%)]'}`}>
        <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-[4/5] w-full object-cover object-center" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(70% 60% at 50% 45%, transparent 55%, ${bg} 100%)` }} />
      </div>
      <Headline ctx={ctx} className={`relative mt-6 max-w-[720px] tracking-[0.04em] ${m ? 'w-full px-4 text-[29px] leading-[1.2]' : 'text-[48px] leading-[1.12]'}`} />
      <Subtitle ctx={ctx} className="relative mt-3 max-w-[520px]" style={{ color: warm ? 'rgba(26,24,22,0.66)' : 'rgba(255,255,255,0.68)' }} />
      <Cta ctx={ctx} className="relative mt-6 rounded-[2px] border bg-transparent px-8 tracking-[0.16em]" style={{ borderColor: GOLD, color: warm ? '#8A6A2F' : GOLD }} />
      </div>
    </div>
  );
};

// 6 — swiss-editorial-magazine (Booksaw / EditorialFashion)
export default Monolith;
