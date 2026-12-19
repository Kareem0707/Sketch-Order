// OutfitBuilder — (c)+(d)+(k) for Set.
//
// Per-piece checkboxes + size selectors with a dynamic bundle total:
// when every piece is selected the bundle percent comes off (Set: 15%,
// bundle 1825 was 2150). Adding the outfit puts the selected pieces in
// the cart at their discounted prices; the COD form orders the same
// selection through the existing tenant order flow.
//
// Hotspot order matches the feature map's hotspots order (cap, hoodie,
// cargo), so hovering a row highlights its dot on the gallery photo.

import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type { CustomProduct } from '../../types';
import { CodQuickOrder, type CodFields, type CodOrder, type CodSubmitResult } from './CodQuickOrder';

import { SmartStoreImage } from './SmartStoreImage';
import { variantPolicyFor, sanitizeCartSize } from '../../utils/variantPolicy';
export interface OutfitBuilderProps {
  pieces: CustomProduct[];
  bundlePercent: number;
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice?: (n: number) => string;
  freeShippingThreshold?: number;
  activeHotspot?: number | null;
  onHotspotSelect?: (index: number) => void;
  onAddOutfit: (items: { product: CustomProduct; size: string; color: string; qty: number }[]) => void;
  cod?: {
    onSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
    onDone?: () => void;
  };
}

export const OutfitBuilder: React.FC<OutfitBuilderProps> = ({
  pieces,
  bundlePercent,
  currency,
  accent,
  onAccText,
  formatPrice,
  freeShippingThreshold,
  activeHotspot,
  onHotspotSelect,
  onAddOutfit,
  cod,
}) => {
  const [selected, setSelected] = useState<boolean[]>(() => pieces.map(() => true));
  const [sizes, setSizes] = useState<string[]>(() =>
    pieces.map((p) => variantPolicyFor(p).defaultOption),
  );
  const fmt = (n: number) => (formatPrice ? formatPrice(n) : `${n} ${currency}`);

  const calc = useMemo(() => {
    const chosen = pieces.filter((_, i) => selected[i]);
    const was = chosen.reduce((s, p) => s + p.price, 0);
    const allSelected = pieces.length > 0 && chosen.length === pieces.length;
    const total = allSelected
      ? Math.round(was * (1 - bundlePercent / 100))
      : was;
    return { chosen, was, total, allSelected, saved: was - total };
  }, [pieces, selected, bundlePercent]);

  if (pieces.length === 0) return null;

  const toggle = (i: number) =>
    setSelected((prev) => prev.map((v, k) => (k === i ? !v : v)));
  const setSize = (i: number, size: string) =>
    setSizes((prev) => prev.map((v, k) => (k === i ? size : v)));

  const chosenItems = calc.chosen.map((p) => {
    const i = pieces.indexOf(p);
    return {
      product: p,
      size: sanitizeCartSize(p, sizes[i]),
      color: p.colors?.[0]?.name ?? '',
      qty: 1,
    };
  });
  // Discounted unit prices for the order lines (bundle % spread across
  // the chosen pieces, so the order total matches the shown total).
  const discountedLines = chosenItems.map((item) => ({
    ...item,
    unitPrice: calc.allSelected
      ? Math.round(item.product.price * (1 - bundlePercent / 100))
      : item.product.price,
  }));

  return (
    <div className="space-y-3">
      <p className="font-black text-sm">اختر مقاس كل قطعة في الطقم</p>
      <div className="space-y-2">
        {pieces.map((p, i) => {
          const isActive = activeHotspot === i;
          return (
            <div
              key={p.id}
              onMouseEnter={() => onHotspotSelect?.(i)}
              className={`flex items-center gap-3 rounded-2xl border p-2.5 transition-colors ${
                isActive ? 'border-black/50 bg-black/5' : 'border-black/10'
              } ${selected[i] ? '' : 'opacity-60'}`}
            >
              <button
                type="button"
                onClick={() => toggle(i)}
                className={`w-6 h-6 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                  selected[i] ? 'text-white border-transparent' : 'border-black/30'
                }`}
                style={selected[i] ? { backgroundColor: accent } : undefined}
                aria-label={selected[i] ? `إلغاء ${p.name}` : `اختيار ${p.name}`}
              >
                {selected[i] && <Check className="w-4 h-4" />}
              </button>
              <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={p.imageUrl} alt={p.name} className="w-12 h-12 rounded-xl object-cover shrink-0 bg-slate-100" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-black truncate" dir="auto">
                  {i + 1}. {p.name}
                </p>
                <p className="text-xs font-black opacity-70 mt-0.5">{fmt(p.price)}</p>
                {variantPolicyFor(p).showSelector && (
                  <div className="flex gap-1 mt-1.5 flex-wrap">
                    {variantPolicyFor(p).options.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSize(i, s)}
                        className={`min-w-7 px-2 py-0.5 rounded-md border text-[11px] font-black ${
                          sizes[i] === s ? 'text-white border-transparent' : 'border-black/15'
                        }`}
                        style={sizes[i] === s ? { backgroundColor: accent } : undefined}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="rounded-2xl border border-black/10 p-3 space-y-1 text-sm font-black">
        <div className="flex items-center justify-between">
          <span className="opacity-70">مجموع القطع المختارة:</span>
          <span>{fmt(calc.was)}</span>
        </div>
        {calc.allSelected && calc.saved > 0 && (
          <div className="flex items-center justify-between" style={{ color: accent }}>
            <span>خصم الطقم الكامل {bundlePercent}%:</span>
            <span>− {fmt(calc.saved)}</span>
          </div>
        )}
        <div className="flex items-center justify-between text-base pt-1 border-t border-black/10">
          <span>إجمالي الطقم:</span>
          <span>{fmt(calc.total)}</span>
        </div>
        {!calc.allSelected && (
          <p className="text-xs font-bold opacity-60">
            اختر كل القطع لتحصل على خصم {bundlePercent}% فوري
          </p>
        )}
      </div>
      <button
        type="button"
        disabled={calc.chosen.length === 0}
        onClick={() => onAddOutfit(chosenItems)}
        className="w-full py-3.5 rounded-full text-white font-black text-sm shadow-lg transition-transform active:scale-95 disabled:opacity-40"
        style={{ backgroundColor: accent }}
      >
        أضف الطقم للسلة — {fmt(calc.total)}
      </button>
      {cod && calc.chosen.length > 0 && (
        <CodQuickOrder
          lines={discountedLines}
          currency={currency}
          accent={accent}
          onAccText={onAccText}
          freeShippingThreshold={freeShippingThreshold}
          totalOverride={calc.total}
          discountNote={
            calc.allSelected && calc.saved > 0 ? `خصم الطقم الكامل ${bundlePercent}%` : undefined
          }
          formatPrice={formatPrice}
          onSubmit={cod.onSubmit}
          onDone={cod.onDone}
        />
      )}
    </div>
  );
};
