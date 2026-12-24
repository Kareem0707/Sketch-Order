// UX24 shared empty-search state: one component for templates
// gallery + admin command search (+ any future search surface) —
// query echo, plain-language hint, and a 44px clear action.
import React from 'react';
import { Search } from 'lucide-react';

export const EmptySearchState: React.FC<{
  query?: string;
  title: string;
  hint?: string;
  clearLabel?: string;
  onClear?: () => void;
  dark?: boolean;
}> = ({ query, title, hint, clearLabel, onClear, dark = false }) => (
  <div
    data-empty-search="true"
    data-empty-search-state="true"
    className={`rounded-[20px] border p-8 text-center sm:p-12 ${
      dark ? 'border-[#2A2A2A] bg-[#1C1C1C] text-white' : 'border-black/10 bg-white text-[#141517]'
    }`}
  >
    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#C2410C]/30 bg-[#C2410C]/10">
      <Search className="h-8 w-8 text-[#C2410C] dark:text-[#FB923C]" />
    </div>
    {query ? (
      <p dir="auto" className="mx-auto mt-4 max-w-md truncate text-sm font-black sm:text-base">
        “{query}”
      </p>
    ) : null}
    <p className="mx-auto mt-2 max-w-md text-sm font-black">{title}</p>
    {hint ? (
      <p className="mx-auto mt-1 max-w-md text-xs font-bold leading-relaxed opacity-75 sm:text-sm">{hint}</p>
    ) : null}
    {onClear && clearLabel ? (
      <button
        type="button"
        onClick={onClear}
        className="mt-5 min-h-11 rounded-full bg-[#C2410C] px-6 py-2.5 text-sm font-black text-white hover:bg-[#9A3412]"
      >
        {clearLabel}
      </button>
    ) : null}
  </div>
);
