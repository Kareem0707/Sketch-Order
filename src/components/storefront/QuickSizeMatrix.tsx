// QuickSizeMatrix — (j) size chips on a card: one tap adds that size
// straight to the cart. The parent owns the add; this only reports the
// chosen size. Renders nothing when the product has no sizes.

import React from 'react';

interface QuickSizeMatrixProps {
  sizes: string[];
  onQuickAdd: (size: string) => void;
  accent: string;
  onAccText: string;
  label?: string;
}

export const QuickSizeMatrix: React.FC<QuickSizeMatrixProps> = ({
  sizes,
  onQuickAdd,
  accent,
  onAccText,
  label,
}) => {
  if (!sizes || sizes.length === 0) return null;
  return (
    <div
      className="flex items-center gap-1.5 flex-wrap"
      onClick={(e) => e.stopPropagation()}
    >
      {label ? <span className="text-[11px] font-black opacity-60">{label}</span> : null}
      {sizes.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onQuickAdd(s)}
          className="min-w-8 px-2 py-1 rounded-lg border border-black/15 text-xs font-black hover:text-white transition-colors"
          style={{ backgroundColor: 'transparent' }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = accent;
            e.currentTarget.style.color = onAccText;
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
            e.currentTarget.style.color = '';
          }}
          aria-label={`أضف مقاس ${s} للسلة`}
        >
          {s}
        </button>
      ))}
    </div>
  );
};
