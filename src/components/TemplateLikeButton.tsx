// TemplateLikeButton (M2, 5-module production upgrade 2026-12-13) —
// the heart+count pill on every template card surface (home gallery,
// /templates, احببته favorites — all TemplateMarketplaceCard), the
// collage card, and the live-preview modal top bar.
//
// One tap = one truth: it flips the favorites store (احببته filter +
// dock badge) AND the likes counter (optimistic, NumberFlow pop,
// Supabase RPC reconcile / localStorage fallback — lib/templateLikes).
// The count is a plain number; the UI never claims seeded base counts
// are real people (see the seed warning in lib/templateLikes.ts).

import React from 'react';
import { Heart } from 'lucide-react';
import NumberFlow from '@number-flow/react';
import { useLanguage } from '../i18n';
import { setTemplateLiked, useTemplateLikeCount } from '../lib/templateLikes';
import { playClick } from '../utils/soundEffects';

interface TemplateLikeButtonProps {
  slug: string;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  isDarkMode?: boolean;
  /** 'card' = footer pill; 'overlay' = on the collage stage;
   *  'bar' = preview modal / demo top bar. */
  variant?: 'card' | 'overlay' | 'bar';
  className?: string;
}

export const TemplateLikeButton: React.FC<TemplateLikeButtonProps> = ({
  slug,
  isFavorite,
  onToggleFavorite,
  isDarkMode,
  variant = 'card',
  className = '',
}) => {
  const { t } = useLanguage();
  const count = useTemplateLikeCount(slug);

  const toggle = () => {
    playClick();
    const next = !isFavorite;
    onToggleFavorite(slug);
    // Pass the pre-tap heart state: the count delta must follow the
    // heart transition even when the local likes mirror was wiped
    // (sign-out/hydrate) while the favorite itself was restored.
    void setTemplateLiked(slug, next, isFavorite);
  };

  const surface =
    variant === 'overlay'
      ? 'border-2 border-[#0F0F0F] bg-white text-[#0F0F0F] shadow-[-2px_2px_0px_#0F0F0F]'
      : variant === 'bar'
        ? isDarkMode
          ? 'border border-white/25 bg-white/5 text-white hover:border-[#F97316]'
          : 'border border-[var(--mk-hairline)] bg-white text-[#141517] hover:border-[#F97316]'
        : isDarkMode
          ? 'border border-[#2A2A2A] bg-[#262626] text-[#E4E4E7] hover:border-[#F97316]'
          : 'border border-[var(--mk-hairline)] bg-white text-[#3F3F46] hover:border-[#F97316]';

  return (
    <button
      type="button"
      data-template-like={slug}
      data-like-count={count}
      aria-pressed={isFavorite}
      aria-label={isFavorite ? t('likes.unlike') : t('likes.like')}
      title={isFavorite ? t('likes.unlike') : t('likes.like')}
      onClick={(e) => {
        e.stopPropagation();
        toggle();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className={`relative flex h-[26px] shrink-0 items-center after:absolute after:-inset-x-1 after:-inset-y-[9px] after:content-[''] gap-1.5 rounded-full px-2.5 text-[11.5px] font-bold whitespace-nowrap tabular-nums transition-transform hover:scale-105 active:scale-95 ${surface} ${className}`}
    >
      <Heart
        key={isFavorite ? 'liked' : 'unliked'}
        className={`h-3.5 w-3.5 shrink-0 ${
          isFavorite
            ? 'mk-heart-pop fill-[#D9722B] text-[#D9722B]'
            : variant === 'bar' && isDarkMode
              ? 'text-white/80'
              : 'text-current opacity-70'
        }`}
      />
      <span className="tabular-nums" dir="ltr">
        <NumberFlow value={count} locales="en-US" />
      </span>
    </button>
  );
};
