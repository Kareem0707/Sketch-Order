import React from 'react';
import { Check } from 'lucide-react';
import { BUTTON_STYLES, type ButtonStyleId } from '../config/button-styles';
import { deriveSafePalette } from '../utils/theme-contrast';
import './storefront/buttonStyles.css';

// Studio «الهيكل» -> 3D button style picker (2026-12-14). Each card wears
// the real treatment: the card wrapper carries `btn3d btn3d-<id>` and the
// sample chip is a [data-primary-cta] filled with the store accent, so
// buttonStyles.css styles it exactly like a live primary CTA (hover/press
// included) — what the merchant sees is what the bought store gets.
// Selecting writes config.buttonStyle in the parent (draft autosave ->
// order -> approval -> live store; see src/config/button-styles.ts).
// Copy is ar/en from the registry (layout-preset pattern), no locale keys.
export const ButtonStylePicker: React.FC<{
  value: ButtonStyleId | null;
  accent: string;
  lang: string;
  onSelect: (id: ButtonStyleId) => void;
}> = ({ value, accent, lang, onSelect }) => {
  const ar = lang === 'ar';
  const palette = deriveSafePalette({
    accent,
    bgPage: '#FFFFFF',
    cardBg: '#FFFFFF',
    textColor: '#111111',
  });
  return (
    <div>
      <p className="text-xs font-black mb-1">
        {ar ? 'شكل الأزرار ثلاثي الأبعاد' : '3D button style'}
      </p>
      <p className="text-[11px] font-bold opacity-60 mb-2">
        {ar
          ? 'بيتطبق على أزرار الشراء والإضافة وإتمام الطلب في المتجر — جرّب تضغط على أي نموذج.'
          : 'Applies to buy, add-to-cart and checkout buttons — try pressing a sample.'}
      </p>
      <div
        className="grid grid-cols-2 gap-2"
        role="group"
        aria-label={ar ? 'شكل الأزرار ثلاثي الأبعاد' : '3D button style'}
      >
        {BUTTON_STYLES.map((def) => {
          const active = value === def.id;
          return (
            <button
              key={def.id}
              type="button"
              data-button-style={def.id}
              aria-pressed={active}
              onClick={() => onSelect(def.id)}
              className={`btn3d btn3d-${def.id} w-full rounded-xl border-2 px-2 py-2.5 text-right transition-all ${
                active
                  ? 'border-[#D9722B] bg-[#D9722B]/10 ring-2 ring-[#D9722B]'
                  : 'border-black/40 hover:border-black'
              }`}
              style={
                {
                  '--acc': palette.accentStrong,
                  '--on-acc': palette.accentInk,
                } as React.CSSProperties
              }
            >
              <span
                data-primary-cta
                className="flex items-center justify-center rounded-full px-3 py-2 text-xs font-black"
                style={{
                  backgroundColor: 'var(--acc, #D9722B)',
                  color: 'var(--on-acc, #FFFFFF)',
                }}
              >
                {ar ? 'اشتري الآن' : 'Buy now'}
              </span>
              <span className="mt-2 flex items-center gap-1.5 text-xs font-black">
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#D9722B]" />}
                <span className="truncate">{ar ? def.name : def.nameEn}</span>
              </span>
              <span className="mt-0.5 block text-[10px] font-bold leading-snug opacity-60">
                {ar ? def.desc : def.descEn}
              </span>
            </button>
          );
        })}
      </div>
      {value === null && (
        <p className="mt-2 text-[11px] font-bold opacity-60">
          {ar
            ? 'المتجر الحالي على الشكل المسطح القديم — اختر أي شكل لتفعيله.'
            : 'This store still uses the old flat buttons — pick a style to enable it.'}
        </p>
      )}
    </div>
  );
};
