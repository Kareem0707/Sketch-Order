// StoryRings — (g) circular Instagram-style rings for collections.
//
// One ring per category, using that category's first product photo.
// Tapping a ring selects the category (the parent scrolls to the grid).

import React from 'react';

import { SmartStoreImage } from './SmartStoreImage';
interface StoryRingsProps {
  rings: { label: string; imageUrl: string }[];
  selected: string;
  onSelect: (label: string) => void;
  accent: string;
}

export const StoryRings: React.FC<StoryRingsProps> = ({ rings, selected, onSelect, accent }) => {
  if (rings.length === 0) return null;
  return (
    <section className="@container max-w-[1380px] mx-auto pt-4"><div className="px-4 @[40rem]:px-6">
      <div className="flex gap-4 overflow-x-auto pb-1 scrollbar-none snap-x">
        {rings.map((r) => {
          const isActive = selected === r.label;
          return (
            <button
              key={r.label}
              type="button"
              onClick={() => onSelect(r.label)}
              className="shrink-0 flex flex-col items-center gap-1.5 snap-start"
              aria-label={r.label}
            >
              <span
                className="w-16 h-16 rounded-full p-[2.5px] block transition-transform active:scale-95"
                style={{
                  background: isActive
                    ? accent
                    : 'linear-gradient(135deg, #F59E0B, #EF4444, #8B5CF6)',
                }}
              >
                <span className="block w-full h-full rounded-full overflow-hidden border-2 border-white bg-slate-100">
                  <SmartStoreImage loading="lazy" decoding="async" src={r.imageUrl} alt="" className="w-full h-full object-cover" />
                </span>
              </span>
              <span className={`text-[11px] font-black max-w-16 truncate ${isActive ? '' : 'opacity-70'}`}>
                {r.label}
              </span>
            </button>
          );
        })}
      </div>
    </div></section>
  );
};
