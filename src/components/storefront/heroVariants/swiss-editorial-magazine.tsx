// STEP 4: swiss-editorial-magazine hero architecture (extracted verbatim from
// FullBleedHeroSystem.tsx; shared atoms in ../heroShared).
import React from 'react';
import {
  Chip,
  Cta,
  Headline,
  Img,
  Subtitle,
  cellImages,
  type Ctx,
} from '../heroShared';


const Swiss: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const warm = ctx.polarity === 'warm';
  const bg = warm ? '#F7F3EB' : '#FFFFFF';
  const imgs = cellImages(ctx, 3);
  if (m) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden px-4 pt-5 pb-6 text-[#141517]" style={{ backgroundColor: bg }}>
        <div className="flex items-center justify-between border-y-2 border-[#141517] py-2 text-[11px] font-black tracking-[0.14em]">
          <span>{ctx.lang === 'en' ? 'Issue 2026' : 'العدد 2026'}</span><span>{ctx.copy.eyebrow ?? (ctx.lang === 'en' ? 'Editorial picks' : 'مختارات تحريرية')}</span><span>01</span>
        </div>
        <Headline ctx={ctx} className="mt-4 w-full max-w-full text-[29px] leading-[1.2]" />
        <Subtitle ctx={ctx} className="mt-2 text-sm text-black/60" />
        <div className="relative mt-5 w-full overflow-hidden">
          <Img ctx={ctx} src={imgs[0]} className="aspect-[4/3] w-full object-cover object-center" />
          <span className="absolute top-3 start-3 bg-[#141517] px-3 py-1 text-[11px] font-black text-white">{ctx.lang === 'en' ? 'Readers’ choice' : 'اختيار القراء'}</span>
        </div>
        <div className="mt-4 flex max-w-full gap-2 overflow-x-auto pb-1">
          {(ctx.props.categories?.slice(0, 4) ?? (ctx.lang === 'en' ? ['Novels', 'Self-growth', 'Kids'] : ['روايات', 'تطوير ذات', 'أطفال'])).map((c) => (
            <Chip key={c} ctx={ctx} label={c} className="border-black/25 text-[#141517]" />
          ))}
        </div>
        <Cta ctx={ctx} className="mt-4 w-full rounded-[2px] bg-[#141517] text-white" />
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col overflow-hidden sf-stage-pad py-10 text-[#141517]" style={{ backgroundColor: bg }}>
      <div className="flex items-center justify-between border-y-2 border-[#141517] py-3 text-xs font-black tracking-[0.18em]">
        <span>{ctx.lang === 'en' ? 'Issue 2026' : 'العدد 2026'}</span><span>{ctx.copy.eyebrow ?? (ctx.lang === 'en' ? 'Editorial picks' : 'مختارات تحريرية')}</span><span>01 / 2026</span>
      </div>
      <div className="mt-8 grid flex-1 grid-cols-12 gap-6">
        <div className="col-span-5 flex min-w-0 flex-col justify-center">
          <Headline ctx={ctx} className="text-[50px] leading-[1.12]" />
          <Subtitle ctx={ctx} className="mt-4 text-black/60" />
          <div className="mt-7">
            <Cta ctx={ctx} className="rounded-[2px] bg-[#141517] text-white" />
          </div>
        </div>
        <div className="col-span-7 grid min-w-0 grid-cols-3 gap-4">
          {imgs.map((src, i) => (
            <div key={i} className={`relative min-w-0 overflow-hidden ${i === 1 ? 'mt-10' : ''}`}>
              <Img ctx={ctx} src={src} kind={i === 0 ? 'hero' : 'product'} className="aspect-[3/4] w-full object-cover object-center" />
              {i === 0 && <span className="absolute top-3 start-3 bg-[#141517] px-3 py-1 text-[11px] font-black text-white">{ctx.lang === 'en' ? 'Book of the week' : 'كتاب الأسبوع'}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// 7 — runway-3-panel-lookbook (Sitra; fashion only, cap 12)
export default Swiss;
