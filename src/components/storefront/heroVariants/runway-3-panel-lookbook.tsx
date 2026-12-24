// STEP 4: runway-3-panel-lookbook hero architecture (extracted verbatim from
// FullBleedHeroSystem.tsx; shared atoms in ../heroShared).
import React from 'react';
import {
  Cta,
  Eyebrow,
  Headline,
  Img,
  Subtitle,
  cellImages,
  type Ctx,
} from '../heroShared';


const Runway: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const bg = ctx.polarity === 'light' ? '#FFFFFF' : '#FAF7F2';
  const imgs = cellImages(ctx, 3);
  if (m) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden px-4 pt-6 pb-6 text-center text-[#1A1816]" style={{ backgroundColor: bg }}>
        <Eyebrow ctx={ctx} className="text-black/50" />
        <Headline ctx={ctx} className="mt-2 w-full max-w-full px-4 text-[29px] leading-[1.2]" />
        <Subtitle ctx={ctx} className="mt-2 text-sm text-black/60" />
        <div className="mt-5 flex w-full snap-x gap-3 overflow-x-auto pb-2">
          {imgs.map((src, i) => (
            <div key={i} className="w-[72%] shrink-0 snap-center overflow-hidden rounded-[4px]">
              <Img ctx={ctx} src={src} kind={i === 0 ? 'hero' : 'product'} className="aspect-[4/5] w-full object-cover object-center" />
            </div>
          ))}
        </div>
        <Cta ctx={ctx} className="mt-4 w-full bg-[#1A1816] text-white" />
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col overflow-hidden py-10 text-center text-[#1A1816]" style={{ backgroundColor: bg }}>
      {/* Explicit 1380 content column (see Cinema note). */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1380px] flex-1 flex-col px-8">
      <Eyebrow ctx={ctx} className="text-black/50" />
      <Headline ctx={ctx} className="mx-auto mt-2 max-w-[820px] text-[48px] leading-[1.12]" />
      <Subtitle ctx={ctx} className="mx-auto mt-2 max-w-[560px] text-black/60" />
      <div className="mt-6">
        <Cta ctx={ctx} className="bg-[#1A1816] text-white" />
      </div>
      <div className="mt-8 grid min-h-0 flex-1 grid-cols-3 gap-4">
        {imgs.map((src, i) => (
          <div key={i} className="relative min-w-0 overflow-hidden rounded-[4px]">
            <Img ctx={ctx} src={src} kind={i === 0 ? 'hero' : 'product'} className="absolute inset-0 h-full w-full object-cover object-center" />
          </div>
        ))}
      </div>
      </div>
    </div>
  );
};

// 8 — street-poster-brutalist (Kicks / Aviator)
export default Runway;
