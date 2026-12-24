// STEP 4: dark-bento-tech-grid hero architecture (extracted verbatim from
// FullBleedHeroSystem.tsx; shared atoms in ../heroShared).
import React from 'react';
import {
  Cta,
  Eyebrow,
  Headline,
  Img,
  Subtitle,
  cellImages,
  formatPrice,
  type Ctx,
} from '../heroShared';


const Bento: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const imgs = cellImages(ctx, 3);
  if (m) {
    return (
      <div className="flex flex-1 flex-col gap-3 overflow-hidden bg-[#0B1016] px-4 pt-4 pb-6 text-white">
        <div className="relative w-full overflow-hidden rounded-2xl border border-white/[0.08]">
          <Img ctx={ctx} src={imgs[0]} className="aspect-[16/10] w-full object-cover object-center" />
          <span className="absolute top-3 start-3 rounded-full bg-black/55 px-3 py-1 text-[11px] font-black text-emerald-300">
            {ctx.copy.eyebrow ?? (ctx.lang === 'en' ? 'Tech' : 'تقنية')}
          </span>
        </div>
        <div className="w-full min-w-0 rounded-2xl border border-white/[0.08] bg-[#121A24] p-4">
          <Headline ctx={ctx} className="w-full max-w-full text-[29px] leading-[1.2]" />
          <Subtitle ctx={ctx} className="mt-2 text-sm text-white/65" />
          <Cta ctx={ctx} className="mt-4 w-full text-white" style={{ backgroundColor: ctx.props.accent }} />
        </div>
        {ctx.featured && (
          <div className="flex w-full min-w-0 items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#121A24] px-4 py-3">
            <span className="min-w-0 truncate text-sm font-black">{ctx.featured.name}</span>
            <span className="shrink-0 text-sm font-black text-emerald-300">{formatPrice(ctx.featured.price, ctx.lang)}</span>
            <span className="shrink-0 rounded-full px-3 py-1 text-xs font-black text-white" style={{ backgroundColor: ctx.props.accent }}>{ctx.lang === 'en' ? '+ Add' : '+ أضف'}</span>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="grid flex-1 grid-cols-12 gap-4 overflow-hidden bg-[#0B1016] sf-stage-pad py-6 text-white">
      <div className="col-span-7 flex min-w-0 flex-col justify-center rounded-3xl border border-white/[0.08] bg-[#121A24] px-12 py-14">
        <Eyebrow ctx={ctx} className="text-emerald-300" />
        <Headline ctx={ctx} className="mt-4 text-[48px] leading-[1.15]" />
        <Subtitle ctx={ctx} className="mt-4 max-w-[520px] text-white/65" />
        <div className="mt-8">
          <Cta ctx={ctx} className="text-white" style={{ backgroundColor: ctx.props.accent }} />
        </div>
      </div>
      <div className="col-span-5 flex min-w-0 flex-col gap-4">
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-3xl border border-white/[0.08]">
          <Img ctx={ctx} src={imgs[0]} className="absolute inset-0 h-full w-full object-cover object-center" />
        </div>
        {ctx.featured && (
          <div className="flex items-center gap-4 rounded-3xl border border-white/[0.08] bg-[#121A24] p-4">
            <Img ctx={ctx} src={ctx.featured.imageUrl} kind="product" className="h-16 w-16 shrink-0 rounded-2xl object-cover" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-black">{ctx.featured.name}</span>
              <span className="block text-sm font-black text-emerald-300">{formatPrice(ctx.featured.price, ctx.lang)}</span>
            </span>
            <span className="shrink-0 rounded-full px-4 py-2 text-xs font-black text-white" style={{ backgroundColor: ctx.props.accent }}>{ctx.lang === 'en' ? '+ Add' : '+ أضف'}</span>
          </div>
        )}
      </div>
    </div>
  );
};

// 5 — monolith-minimal-pedestal (Aura / ChilsoJewelers)
export default Bento;
