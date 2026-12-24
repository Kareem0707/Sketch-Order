import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Headphones,
  ShoppingBag,
  Sparkles,
  CheckCircle2,
  Maximize2,
  X,
  ArrowLeft,
  Award,
} from 'lucide-react';
import { playClick, playPaperFlip } from '../utils/soundEffects';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { useOverlayHistory } from '../hooks/useOverlayHistory';
import { useDockOverlaySignal } from '../lib/dockOverlay';
import { useLanguage } from '../i18n';
import { SketchButton } from './ui/SketchButton';
import { DraftingSheetReveal } from './motion/DraftingSheetReveal';
import { ensureGoogleFontLoaded } from '../utils/dynamic-fonts';

interface CoreFeaturesSectionProps {
  onOpenOrderModal: () => void;
  onOpenStudio: () => void;
  className?: string;
}

export const CoreFeaturesSection: React.FC<CoreFeaturesSectionProps> = ({
  onOpenOrderModal,
  onOpenStudio: _onOpenStudio,
  className = '',
}) => {
  const { t, lang } = useLanguage();

  const [selectedImageModal, setSelectedImageModal] = useState<{
    src: string;
    srcWebp: string;
    width: number;
    height: number;
    title: string;
    badge: string;
    description: string;
  } | null>(null);

  useBodyScrollLock(!!selectedImageModal);
  useOverlayHistory(!!selectedImageModal, () => setSelectedImageModal(null));

  // Platform display accent (.font-curly = Marhey, index.css) loads on
  // demand (Task B: index.html carries core fonts only). This section
  // mounts in the same homepage commit as the hero, the first surface
  // using .font-curly, so one request covers every homepage section.
  useEffect(() => {
    ensureGoogleFontLoaded("'Marhey', cursive");
  }, []);

  // Split dock: while the image-enlargement modal is open the dock
  // retracts so it never covers the modal. The signal hook fires exactly
  // once per transition and balances the count if the page unmounts
  // while the modal is open.
  useDockOverlaySignal(selectedImageModal != null);

  // Esc closes the image-enlargement modal.
  useEffect(() => {
    if (!selectedImageModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedImageModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedImageModal]);

  const features = [
    {
      id: 'buy-once',
      title: t('features.001'),
      titleEn: 'BUY ONCE, OWN FOREVER',
      badge: t('features.002'),
      tagColor: 'bg-[#141517] text-white dark:bg-[#26282B]',
      image: '/assets/features/buy-once-own-forever.jpg',
      imageWebp480: '/assets/features/buy-once-own-forever-480.webp',
      imageWebp800: '/assets/features/buy-once-own-forever-800.webp',
      imageWidth: 800,
      imageHeight: 597,
      points: [
        t('features.003'),
        t('features.004'),
        t('features.005'),
      ],
      icon: ShoppingBag,
    },
    {
      id: 'support-24-7',
      title: t('features.006'),
      titleEn: '24/7 DEDICATED SUPPORT',
      badge: t('features.007'),
      tagColor: 'bg-[#C2410C] text-white dark:bg-[#D9722B] dark:text-[#0F0F0F]',
      image: '/assets/features/support-24-7.jpg',
      imageWebp480: '/assets/features/support-24-7-480.webp',
      imageWebp800: '/assets/features/support-24-7-800.webp',
      imageWidth: 800,
      imageHeight: 800,
      points: [
        t('features.008'),
        t('features.009'),
        t('features.010'),
      ],
      icon: Headphones,
    },
    {
      id: 'lifetime-warranty',
      title: t('features.011'),
      titleEn: 'LIFETIME WARRANTY & PEACE OF MIND',
      badge: t('features.012'),
      tagColor: 'bg-[#5A5E68] text-white dark:bg-[#5A5E68]',
      image: '/assets/features/lifetime-warranty.jpg',
      imageWebp480: '/assets/features/lifetime-warranty-480.webp',
      imageWebp800: '/assets/features/lifetime-warranty-800.webp',
      imageWidth: 800,
      imageHeight: 597,
      points: [
        t('features.013'),
        t('features.014'),
        t('features.015'),
      ],
      icon: ShieldCheck,
    },
  ];

  return (
    <section id="core-features" className={`scroll-mt-28 py-8 sm:py-12 select-none ${className}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">
        
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#1C1C1C] text-xs font-black -rotate-1 sketch-shadow-sm">
            <Sparkles className="w-3.5 h-3.5 text-[#C2410C]" />
            <span>{t('features.017')}</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-black font-heading tracking-tight text-[#0F0F0F] dark:text-white">
            {t('features.024')}{' '}
            <span className="text-[#C2410C] dark:text-[#E88B4D] relative inline-block font-curly">{t('features.018')}</span>
          </h2>

          <p className="text-xs sm:text-sm font-bold text-zinc-600 dark:text-zinc-300 leading-relaxed">{t('features.019')}</p>
        </div>

        {/* M6 (2026-12-13): 3 equal-height cards, NO per-card CTA —
            one unified banner below the grid carries the single
            booking button. Grid + banner share this wrapper so the
            banner is exactly the grid's width with mt-6 between. */}
        <div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6 items-stretch">
          {features.map((feature, idx) => {
            const Icon = feature.icon;
            return (
              <DraftingSheetReveal
                key={feature.id}
                mobileCardFocus
                mobileOnly
                className="h-full"
              >
              <div
                className={`rounded-2xl md:rounded-3xl border-3 border-[#0F0F0F] dark:border-[#3A3A3A] bg-white dark:bg-[#111111] overflow-hidden sketch-shadow transition-transform hover:-translate-y-1.5 flex flex-col h-full ${
                  idx === 0 ? 'sketch-border-1' : idx === 1 ? 'sketch-border-2' : 'sketch-border-3'
                }`}
              >
                {/* Card Top Artwork — aspect-[5/4] so ~80%+ of every
                    illustration stays visible, cropped from the BOTTOM
                    only (object-top below). Cover math, verified
                    2026-12-11: the two 2400x1792 (4:3) images show
                    100% of their height and 93% of their width; the
                    square 2048x2048 support image shows exactly 80% of
                    its height. The old h-36/40/44 strip showed only
                    61% (4:3) / 45% (square) of the height at desktop —
                    "almost half the picture" in Kareem's screenshot.
                    aspect 15/14 was rejected: it would cut 10% off
                    EACH SIDE of the 4:3 illustrations (clipping the
                    "0% FEES" badge and edge shields). Do not go back
                    to a short fixed height here. */}
                <div className="relative group bg-neutral-100 dark:bg-[#262626]/80 border-b-2 sm:border-b-3 border-[#0F0F0F] dark:border-[#333333] aspect-[5/4] overflow-hidden cursor-pointer">
                  <picture className="block h-full w-full">
                    <source
                      type="image/webp"
                      srcSet={`${feature.imageWebp480} 480w, ${feature.imageWebp800} 800w`}
                      sizes="(max-width: 767px) calc(100vw - 32px), (max-width: 1279px) 33vw, 400px"
                    />
                    <img
                      src={feature.image}
                      srcSet={`${feature.image} 800w`}
                      sizes="(max-width: 767px) calc(100vw - 32px), (max-width: 1279px) 33vw, 400px"
                      width={feature.imageWidth}
                      height={feature.imageHeight}
                      alt={feature.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                      onClick={() => {
                        playPaperFlip();
                        setSelectedImageModal({
                          src: feature.image,
                          srcWebp: feature.imageWebp800,
                          width: feature.imageWidth,
                          height: feature.imageHeight,
                          title: feature.title,
                          badge: feature.badge,
                          description: feature.titleEn,
                        });
                      }}
                    />
                  </picture>
                  
                  {/* Floating Badge on Image */}
                  <div className="absolute top-2.5 right-2.5 z-10">
                    <span className={`text-[11px] font-black px-2.5 py-0.5 rounded-full shadow-sm ${feature.tagColor}`}>
                      {feature.badge}
                    </span>
                  </div>

                  {/* Zoom Preview Cue */}
                  <button
                    onClick={() => {
                      playPaperFlip();
                      setSelectedImageModal({
                        src: feature.image,
                        srcWebp: feature.imageWebp800,
                        width: feature.imageWidth,
                        height: feature.imageHeight,
                        title: feature.title,
                        badge: feature.badge,
                        description: feature.titleEn,
                      });
                    }}
                    aria-label={t('features.016')}
                    className="absolute bottom-2 left-2 flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-black/60 hover:bg-black/80 text-white backdrop-blur-xs transition-colors shadow-sm opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
                    title={t('features.016')}
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Card Body */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-[#D9722B]/15 text-[#C2410C] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <h3 className="font-heading font-black text-base sm:text-lg text-[#0F0F0F] dark:text-white leading-tight">
                        {feature.title}
                      </h3>
                    </div>

                    {/* Bullet Points */}
                    <ul className="space-y-1.5 pt-1">
                      {feature.points.map((pt, pIdx) => (
                        <li key={pIdx} className="flex items-start gap-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300 leading-snug">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

              </div>
              </DraftingSheetReveal>
            );
          })}
        </div>

        {/* Unified banner: exact grid width, reassurance + the ONE
            booking CTA for all three features (opens checkout). */}
        <div className="mt-6 w-full rounded-[20px] border-2 border-[#0F0F0F] dark:border-[#333333] bg-neutral-50 dark:bg-[#1C1C1C] p-4 sm:p-5 shadow-[4px_4px_0_#0F0F0F] dark:shadow-[4px_4px_0_#262626] flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-right">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#C2410C] text-white flex items-center justify-center shrink-0 shadow-sm -rotate-2">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h4 className="font-heading font-black text-sm sm:text-base text-[#0F0F0F] dark:text-white">{t('features.021')}</h4>
              <p className="text-[11px] sm:text-xs font-bold text-zinc-600 dark:text-zinc-400 leading-relaxed">{t('features.022')}</p>
            </div>
          </div>

          <SketchButton
            variant="primary"
            size="md"
            onClick={() => {
              playClick();
              onOpenOrderModal();
            }}
            className="shrink-0 w-full md:w-auto"
          >
            <span>{t('features.020')}</span>
            <ArrowLeft className="w-4 h-4 shrink-0" />
          </SketchButton>
        </div>
        </div>

      </div>

      {/* ======================================================== */}
      {/* IMAGE ENLARGEMENT MODAL                                  */}
      {/* ======================================================== */}
      {selectedImageModal && (
        <div className="fixed inset-0 z-50 flex justify-center overflow-y-auto overscroll-contain p-4 bg-black/85 backdrop-blur-sm animate-fadeIn">
          <div className="relative max-w-2xl w-full m-auto bg-white dark:bg-[#111111] rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] p-5 sketch-shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-[#333333] pb-3">
              <div>
                <h3 className="font-heading font-black text-lg text-[#0F0F0F] dark:text-white">
                  {selectedImageModal.title}
                </h3>
                <span className="text-xs text-zinc-400">{selectedImageModal.description}</span>
              </div>
              <button
                onClick={() => setSelectedImageModal(null)}
                aria-label={lang === 'en' ? 'Close' : 'إغلاق'}
                className="p-1.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-[#262626] text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden border-2 border-zinc-200 dark:border-[#333333] aspect-4/3 bg-neutral-100">
              <picture className="block h-full w-full">
                <source type="image/webp" srcSet={`${selectedImageModal.srcWebp} 800w`} sizes="(max-width: 767px) calc(100vw - 72px), 632px" />
                <img
                  src={selectedImageModal.src}
                  srcSet={`${selectedImageModal.src} 800w`}
                  sizes="(max-width: 767px) calc(100vw - 72px), 632px"
                  width={selectedImageModal.width}
                  height={selectedImageModal.height}
                  alt={selectedImageModal.title}
                  loading="eager"
                  decoding="async"
                  className="w-full h-full object-contain"
                />
              </picture>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#D9722B]/20 text-[#C2410C]">
                {selectedImageModal.badge}
              </span>
              <SketchButton
                variant="primary"
                size="md"
                onClick={() => {
                  setSelectedImageModal(null);
                  onOpenOrderModal();
                }}
              >
                <span>{t('features.023')}</span>
              </SketchButton>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
