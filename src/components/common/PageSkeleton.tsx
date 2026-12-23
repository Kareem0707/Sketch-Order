// UX24: zero-CLS skeleton + 6s retry, shared store/portal/partner.
import React, { useEffect, useState } from 'react';

export function useSlowLoading(active: boolean, ms = 6000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) { setSlow(false); return; }
    const id = window.setTimeout(() => setSlow(true), ms);
    return () => window.clearTimeout(id);
  }, [active, ms]);
  return slow;
}

export const PageSkeleton: React.FC<{
  label: string; slow?: boolean; retryLabel?: string; slowLabel?: string;
  onRetry?: () => void; dark?: boolean; compact?: boolean;
}> = ({ label, slow = false, retryLabel, slowLabel, onRetry, dark = false, compact = false }) => {
  const b = `animate-pulse ${dark ? 'bg-white/10' : 'bg-black/10'}`;
  return (
    <div role="status" aria-busy={!slow} aria-label={label} data-page-skeleton
      className={`${compact ? 'min-h-[420px]' : 'min-h-screen'} w-full px-4 py-6 ${dark ? 'bg-[#0D0F12] text-white' : 'bg-[#FAF9F6] text-[#141517]'}`}>
      <div className="mx-auto w-full max-w-5xl space-y-4">
        <div className="flex h-14 items-center justify-between">
          <div className={`h-8 w-32 rounded-full ${b}`} /><div className={`h-10 w-10 rounded-full ${b}`} />
        </div>
        <div className={`h-48 rounded-3xl sm:h-64 ${b}`} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <div className={`aspect-square rounded-2xl ${b}`} />
              <div className={`h-4 w-4/5 rounded-full ${b}`} /><div className={`h-4 w-2/5 rounded-full ${b}`} />
            </div>
          ))}
        </div>
        <p className="pt-2 text-center text-sm font-black opacity-70">{label}</p>
        {slow && onRetry ? (
          <div data-slow-retry className={`mx-auto max-w-md space-y-3 rounded-3xl border-2 p-5 text-center ${dark ? 'border-white/20 bg-white/5' : 'border-[#141517] bg-white'}`}>
            <p className="text-sm font-black">{slowLabel ?? label}</p>
            <button type="button" onClick={onRetry} className="min-h-11 rounded-full bg-[#C2410C] px-6 py-2.5 text-sm font-black text-white hover:bg-[#9A3412]">
              {retryLabel ?? 'Retry'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
