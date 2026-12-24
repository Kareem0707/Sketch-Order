// STEP 4: fullbleed-cinema-center hero architecture (extracted verbatim from
// FullBleedHeroSystem.tsx; shared atoms in ../heroShared).
import React from 'react';
import {
  Chip,
  Cta,
  Eyebrow,
  GOLD,
  Headline,
  Img,
  SHADOW,
  Subtitle,
  type Ctx,
} from '../heroShared';


const Cinema: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#080808]">
      <Img ctx={ctx} src={ctx.props.heroImage} className="absolute inset-0 h-full w-full object-cover object-center" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(72%_62%_at_50%_50%,rgba(0,0,0,0.55),rgba(0,0,0,0.18)_70%,rgba(0,0,0,0.6))]" />
      {/* Desktop content column is a real max-w-[1380px] box
          (geometry-identical to sf-stage-pad: 1380 stage + 32px
          rhythm; inert on the 1280 cover canvas), not padding on a
          full-bleed box — the inner hero container is explicit. */}
      <div className={`relative z-10 mx-auto flex w-full flex-1 flex-col items-center justify-center text-center text-white ${m ? 'px-4 py-16' : 'max-w-[1380px] px-8 py-24'}`}>
        <Eyebrow ctx={ctx} style={{ color: GOLD }} />
        <Headline ctx={ctx} className={`${SHADOW} mt-3 ${m ? 'text-[30px] leading-[1.2]' : 'text-[56px] leading-[1.08]'}`} />
        <Subtitle ctx={ctx} className={`mt-3 max-w-[560px] text-white/80 ${SHADOW}`} />
        <Cta ctx={ctx} className="mt-6 text-white" style={{ backgroundColor: ctx.props.accent }} />
        {m && (
          <div className="mt-6 flex max-w-full gap-2 overflow-x-auto pb-1">
            {(ctx.props.categories?.slice(0, 3) ?? (ctx.lang === 'en' ? ['All', 'Featured', 'Classic'] : ['الكل', 'المميز', 'الكلاسيك'])).map((c) => (
              <Chip key={c} ctx={ctx} label={c} className="border-white/35 bg-black/35 text-white" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// 2 — focal-centered-layered (Nabta art direction; no orphan price pill)
export default Cinema;
