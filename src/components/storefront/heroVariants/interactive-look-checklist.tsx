// STEP 4: interactive-look-checklist hero architecture (extracted verbatim from
// FullBleedHeroSystem.tsx; shared atoms in ../heroShared).
import React from 'react';
import {
  Cta,
  Eyebrow,
  Headline,
  Img,
  Subtitle,
  formatPrice,
  type Ctx,
} from '../heroShared';


const Checklist: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const bg = ctx.polarity === 'rich' ? ctx.richBg : ctx.surf.bg;
  const ink = ctx.polarity === 'rich' ? '#FFF7EA' : ctx.surf.ink;
  const items = ctx.products.slice(0, 3);
  const list = (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-xs font-black tracking-[0.14em] opacity-60">{ctx.lang === 'en' ? `Look pieces (${items.length || 3})` : `قطع الإطلالة (${items.length || 3} قطع)`}</p>
      {(items.length ? items : [0, 1, 2].map((n) => ({ name: ctx.lang === 'en' ? `Piece ${n + 1}` : `قطعة ${n + 1}`, price: 0, imageUrl: ctx.props.heroImage }))).map((p, i) => (
        <div key={i} className="flex min-w-0 items-center gap-3 rounded-2xl px-3 py-2.5" style={{ backgroundColor: ctx.polarity === 'rich' ? 'rgba(255,247,234,0.1)' : ctx.surf.card }}>
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black text-white" style={{ backgroundColor: ctx.props.accent }}>
            {`0${i + 1}`}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-black">{p.name}</span>
          {p.price > 0 && <span className="shrink-0 text-sm font-black">{formatPrice(p.price, ctx.lang)}</span>}
        </div>
      ))}
      <Cta ctx={ctx} label={ctx.lang === 'en' ? 'Add the full look' : 'أضف الطقم كامل'} className="mt-2 w-full text-white" style={{ backgroundColor: ctx.props.accent }} />
    </div>
  );
  if (m) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden px-4 pt-5 pb-6" style={{ backgroundColor: bg, color: ink }}>
        <Eyebrow ctx={ctx} className="opacity-60" />
        <Headline ctx={ctx} className="mt-2 w-full max-w-full text-[29px] leading-[1.2]" />
        <Subtitle ctx={ctx} className="mt-2 opacity-70" />
        <div className="relative mt-4 w-full overflow-hidden rounded-[20px]">
          <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-[4/3] w-full object-cover object-center" />
          {['top-[18%] start-[30%]', 'top-[48%] start-[62%]', 'top-[74%] start-[38%]'].map((pos, i) => (
            <span key={i} className={`absolute ${pos} flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-[11px] font-black text-white`}>
              {`0${i + 1}`}
            </span>
          ))}
        </div>
        <div className="mt-4">{list}</div>
      </div>
    );
  }
  return (
    <div className="grid flex-1 grid-cols-12 overflow-hidden" style={{ backgroundColor: bg, color: ink }}>
      <div className="relative col-span-7 min-w-0 overflow-hidden">
        <Img ctx={ctx} src={ctx.props.heroImage} className="absolute inset-0 h-full w-full object-cover object-center" />
        {['top-[20%] start-[32%]', 'top-[50%] start-[64%]', 'top-[76%] start-[40%]'].map((pos, i) => (
          <span key={i} className={`absolute ${pos} flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-xs font-black text-white`}>
            {`0${i + 1}`}
          </span>
        ))}
      </div>
      <div className="col-span-5 flex min-w-0 flex-col justify-center px-10 py-14">
        <Eyebrow ctx={ctx} className="opacity-60" />
        <Headline ctx={ctx} className="mt-3 text-[46px] leading-[1.12]" />
        <Subtitle ctx={ctx} className="mt-3 opacity-70" />
        <div className="mt-7">{list}</div>
      </div>
    </div>
  );
};

// 10 — dual-category-visual-split (PetWorld / ToyStore / PedalHub)
export default Checklist;
