// STEP 4: focal-centered-layered hero architecture (extracted verbatim from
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


const Focal: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const dark = ctx.polarity === 'dark' || ctx.polarity === 'rich';
  const bg = ctx.polarity === 'rich' ? ctx.richBg : ctx.polarity === 'warm' ? '#EEF2E9' : ctx.surf.bg;
  const ink = dark ? '#FFFFFF' : '#102419';
  const sub = dark ? 'rgba(255,255,255,0.78)' : 'rgba(16,36,25,0.7)';
  if (m) {
    return (
      <div className="relative flex min-h-[560px] flex-1 flex-col justify-between overflow-hidden px-5 pt-7 pb-6" style={{ backgroundColor: bg, color: ink }}>
        <div className="flex min-w-0 flex-col items-center text-center">
          <Eyebrow ctx={ctx} style={{ color: dark ? GOLD : '#2F5D3A' }} />
          <div className="relative mt-4 w-[88%] max-w-[320px] overflow-hidden rounded-t-[180px] rounded-b-[20px]">
            <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-square w-full object-cover object-center" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(16,36,25,0.28),transparent_45%)]" />
          </div>
          <Headline ctx={ctx} className="mt-5 w-full max-w-full px-4 text-[30px] leading-[1.2]" style={{ color: ink }} />
          <Subtitle ctx={ctx} className="mt-2 px-4 text-sm" style={{ color: sub }} />
        </div>
        <div className="mt-5 flex w-full min-w-0 flex-col items-center gap-3">
          <Cta ctx={ctx} className="w-full text-white" style={{ backgroundColor: dark ? ctx.props.accent : '#1E4630' }} />
          <div className="flex w-full items-center justify-between gap-2 text-[11px] font-black" style={{ color: sub }}>
            <span>{ctx.lang === 'en' ? 'Natural light' : 'إضاءة طبيعية'}</span><span aria-hidden="true">•</span>
            <span>{ctx.lang === 'en' ? 'Safe delivery' : 'توصيل آمن'}</span><span aria-hidden="true">•</span>
            <span>{ctx.lang === 'en' ? 'Care guide' : 'دليل عناية'}</span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden py-16 text-center" style={{ backgroundColor: bg, color: ink }}>
      {/* Explicit 1380 content column (see Cinema note). */}
      <div className="mx-auto flex w-full max-w-[1380px] flex-col items-center px-8">
      <Eyebrow ctx={ctx} style={{ color: dark ? GOLD : '#2F5D3A' }} />
      <div className="relative mt-6 w-[min(520px,60%)] overflow-hidden rounded-t-[999px] rounded-b-[24px]">
        <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-[4/3] w-full object-cover object-center" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(16,36,25,0.3),transparent_50%)]" />
      </div>
      <Headline ctx={ctx} className="mt-7 max-w-[760px] text-[48px] leading-[1.15]" style={{ color: ink }} />
      <Subtitle ctx={ctx} className="mt-3 max-w-[560px]" style={{ color: sub }} />
      <Cta ctx={ctx} className="mt-6 text-white" style={{ backgroundColor: dark ? ctx.props.accent : '#1E4630' }} />
      <div className="mt-6 flex items-center gap-3 text-xs font-black" style={{ color: sub }}>
        <span>{ctx.lang === 'en' ? 'Natural light' : 'إضاءة طبيعية'}</span><span aria-hidden="true">•</span><span>{ctx.lang === 'en' ? 'Safe delivery' : 'توصيل آمن'}</span><span aria-hidden="true">•</span><span>{ctx.lang === 'en' ? 'Care guide' : 'دليل عناية'}</span>
      </div>
      </div>
    </div>
  );
};

// 3 — bold-colorblock-editorial (Naseem espresso/gold; Sanaa/Mada crafts)
export default Focal;
