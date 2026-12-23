// BundleBar — (d) bundle offer banner above the grid.
//
// mode 'add' adds the resolved combo to the cart (parent handler);
// mode 'scroll' scrolls to the products (the discount applies itself
// in the cart once the pieces are there).

import React from 'react';

interface BundleBarProps {
  text: string;
  cta: string;
  accent: string;
  onCta: () => void;
}

export const BundleBar: React.FC<BundleBarProps> = ({ text, cta, accent, onCta }) => (
  <section className="@container max-w-[1380px] mx-auto pt-4"><div className="px-4 @[40rem]:px-6">
    <div
      className="rounded-3xl px-4 py-3.5 flex flex-col @[40rem]:flex-row items-center gap-3 justify-between text-white"
      style={{ backgroundColor: accent }}
    >
      <p className="font-black text-sm leading-relaxed text-center @[40rem]:text-right">{text}</p>
      <button
        type="button"
        onClick={onCta}
        className="shrink-0 px-5 py-2.5 rounded-full bg-white font-black text-xs transition-transform active:scale-95"
        style={{ color: accent }}
      >
        {cta}
      </button>
    </div>
  </div></section>
);
