// STEP 4: dual-category-visual-split hero architecture (extracted verbatim from
// FullBleedHeroSystem.tsx; shared atoms in ../heroShared).
import React from 'react';
import {
  Cta,
  Eyebrow,
  Headline,
  Img,
  Subtitle,
  cellImages,
  slugIs,
  type Ctx,
} from '../heroShared';


const Dual: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const bg = ctx.polarity === 'rich' ? ctx.richBg : ctx.surf.bg;
  const ink = ctx.polarity === 'rich' ? '#FFF7EA' : ctx.surf.ink;
  const imgs = cellImages(ctx, 3);
  const cats = (ctx.props.categories?.filter((c) => c && c !== 'الكل').slice(0, 2) ?? []);
  // Label-image binding: card i shows products[i] photo, so its
  // label is THAT product's category (exact garment match) —
  // never categories[i] over a different product's photo.
  const productLabels = [ctx.products[0]?.category, ctx.products[1]?.category];
  const labels =
    productLabels[0] && productLabels[1]
      ? (productLabels as string[])
      : cats.length === 2
        ? cats
        : ctx.props.nicheAdapted
          ? (ctx.lang === 'en' ? ['Shop the collection', 'Best sellers'] : ['تسوق التشكيلة', 'الأكثر مبيعاً'])
          : slugIs(ctx.props, 'pet')
            ? (ctx.lang === 'en' ? ['Shop for cats', 'Shop for dogs'] : ['تسوق للقطط', 'تسوق للكلاب'])
            : slugIs(ctx.props, 'toy')
              ? (ctx.lang === 'en' ? ['0–2 years', '3–5 years'] : ['0–2 سنة', '3–5 سنوات'])
              : slugIs(ctx.props, 'pedal')
                ? (ctx.lang === 'en' ? ['Mountain bikes', 'Road bikes'] : ['دراجات جبلية', 'دراجات طريق'])
                : (ctx.lang === 'en' ? ['Shop category one', 'Shop category two'] : ['تسوق الفئة الأولى', 'تسوق الفئة الثانية']);
  const cards = (
    <div className={`flex w-full min-w-0 gap-3 ${m ? 'flex-row' : 'flex-row'}`}>
      {labels.map((label, i) => (
        <div key={label} className="relative min-w-0 flex-1 overflow-hidden rounded-[20px]">
          <Img ctx={ctx} src={imgs[i + 1] ?? imgs[0]} kind="product" className={`w-full object-cover object-center ${m ? 'aspect-[3/4]' : 'aspect-[4/5]'}`} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.72),transparent_55%)]" />
          <span className="absolute inset-x-3 bottom-3 truncate text-center text-sm font-black text-white">{label}</span>
        </div>
      ))}
    </div>
  );
  return (
    <div className={`flex flex-1 flex-col overflow-hidden text-center ${m ? 'px-4 pt-6 pb-6' : 'py-12'}`} style={{ backgroundColor: bg, color: ink }}>
      {/* Explicit 1380 content column on desktop (see Cinema
          note); mobile keeps its px-4 root, wrapper is inert. */}
      <div className={`mx-auto flex min-h-0 w-full flex-1 flex-col ${m ? '' : 'max-w-[1380px] px-8'}`}>
      <Eyebrow ctx={ctx} className="opacity-60" />
      <Headline ctx={ctx} className={`mx-auto mt-2 ${m ? 'w-full max-w-full px-4 text-[29px] leading-[1.2]' : 'max-w-[820px] text-[50px] leading-[1.12]'}`} />
      <Subtitle ctx={ctx} className="mx-auto mt-2 max-w-[560px] opacity-70" />
      <div className={`mx-auto w-full ${m ? 'mt-5' : 'mt-8 max-w-[880px] flex-1'}`}>{cards}</div>
      <div className="mt-5 flex justify-center">
        <Cta ctx={ctx} className={`text-white ${m ? 'w-full' : ''}`} style={{ backgroundColor: ctx.props.accent }} />
      </div>
      </div>
    </div>
  );
};

export default Dual;
