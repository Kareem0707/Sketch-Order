import React, { Suspense, useEffect, useState } from 'react';
import { Database, BarChart3, Box, ArrowLeft, CheckCircle2, ShieldCheck, Zap, Check } from 'lucide-react';
import type { PricingPlan } from '../types';
import { playClick } from '../utils/soundEffects';
import { formatNum } from '../utils/format-numbers';
import { useLanguage, type TFunction } from '../i18n';
import { SketchButton } from './ui/SketchButton';
import { SketchBadge } from './ui/SketchBadge';
import {
  LEGACY_TO_PRICING_ID,
  mergePlanViewModel,
  usePricingState,
} from '../lib/pricingPlans';
import { ScrollInkHighlight } from './motion/ScrollInkHighlight';
import { DraftingSheetReveal } from './motion/DraftingSheetReveal';
import { BlueprintSectionSpine } from './motion/MobileScrollExperience';
// Task A: custom-quote modal (and the catalog behind it) loads on
// first open only — PricingPackages is on the landing route.
const CustomQuoteModal = React.lazy(() =>
  import('./CustomQuoteModal').then((m) => ({ default: m.CustomQuoteModal })),
);

interface PricingPackagesProps {
 onSelectPlan: (planId: 'standard' | 'pro' | 'custom') => void;
}

const getBasePricingPlans = (t: TFunction): PricingPlan[] => [
 {
 id: 'standard',
 name: t('pricing.plan.standard.name'),
 nameEn: 'Economy Store',
 price: 3500,
 priceDisplay: t('common.currency', { amount: formatNum(3500) }),
 description: t('pricing.plan.standard.description'),
 features: [
 t('pricing.plan.standard.feature.1'),
 t('pricing.plan.standard.feature.2'),
 t('pricing.plan.standard.feature.3'),
 t('pricing.plan.standard.feature.4'),
 t('pricing.plan.standard.feature.5'),
 t('pricing.plan.standard.feature.6'),
 t('pricing.plan.standard.feature.7'),
 ],
 limitations: t('pricing.plan.standard.limitations'),
 },
 {
 id: 'pro',
 name: t('pricing.plan.pro.name'),
 nameEn: 'Growth & Analytics Pro',
 price: 4800,
 priceDisplay: t('common.currency', { amount: formatNum(4800) }),
 isPopular: true,
 badge: t('pricing.plan.pro.badge'),
 description: t('pricing.plan.pro.description'),
 features: [
 t('pricing.plan.pro.feature.1'),
 t('pricing.plan.pro.feature.2'),
 t('pricing.plan.pro.feature.3'),
 t('pricing.plan.pro.feature.4'),
 t('pricing.plan.pro.feature.5'),
 t('pricing.plan.pro.feature.6'),
 t('pricing.plan.pro.feature.7'),
 t('pricing.plan.pro.feature.8'),
 t('pricing.plan.pro.feature.9'),
 t('pricing.plan.pro.feature.10'),
 ],
 },
 {
 id: 'custom',
 name: t('pricing.plan.custom.name'),
 nameEn: 'VIP Custom Experience',
 price: 'custom',
 priceDisplay: t('pricing.plan.custom.priceDisplay'),
 badge: t('pricing.plan.custom.badge'),
 description: t('pricing.plan.custom.description'),
 features: [
 t('pricing.plan.custom.feature.1'),
 t('pricing.plan.custom.feature.2'),
 t('pricing.plan.custom.feature.3'),
 t('pricing.plan.custom.feature.4'),
 t('pricing.plan.custom.feature.5'),
 t('pricing.plan.custom.feature.6'),
 t('pricing.plan.custom.feature.7'),
 t('pricing.plan.custom.feature.8'),
 ],
 },
];

/**
 * Production pricing plans: i18n base merged with the admin-published
 * plans (Admin OS M8). With nothing published this is exactly the
 * pre-M8 list (3500 / 4800 / custom, no discount badge).
 */
export const getPricingPlans = (
  t: TFunction,
  published?: ReturnType<typeof usePricingState>['plans'],
  lang = 'ar',
): PricingPlan[] =>
  getBasePricingPlans(t).map((base) =>
    mergePlanViewModel(base, published?.[LEGACY_TO_PRICING_ID[base.id]], lang),
  );


interface PricingCardProps {
  plan: PricingPlan;
  onSelectPlan: (planId: 'standard' | 'pro' | 'custom') => void;
  /** M4: custom card CTA opens the quote modal (never checkout).
   *  Admin pricing preview omits it — its CTA stays a no-op there. */
  onCustomQuote?: () => void;
  pricingReady?: boolean;
}

/**
 * THE production pricing card (Admin OS M8): the public pricing
 * section and the admin pricing editor preview render this exact
 * component, so the preview can never drift from what visitors see.
 * Discount elements render only when a real compare-at price was
 * published with the badge toggle on — never by default.
 */
export const PricingCard: React.FC<PricingCardProps> = ({ plan, onSelectPlan, onCustomQuote, pricingReady = true }) => {
  const { t } = useLanguage();
  const isPro = plan.id === 'pro';
  const isCustom = plan.id === 'custom';
  return (
 <div
 data-pricing-card={plan.id}
 className={`relative h-full overflow-visible p-6 sm:p-7 flex flex-col justify-between transition-all ${
 isPro
 ? 'border-2 border-[#141517] dark:border-[#D9722B]/60 rounded-[24px] bg-white dark:bg-[#161920] text-[#0F0F0F] dark:text-white sketch-shadow-xl scale-100 lg:-translate-y-2'
 : isCustom
 ? 'border-3 border-[#0F0F0F] dark:border-white/15 bg-[#FAF9F6] dark:bg-[#161920] text-[#0F0F0F] dark:text-white sketch-border-2 sketch-shadow-lg'
 : 'border-3 border-[#0F0F0F]/70 dark:border-white/15 bg-white dark:bg-[#161920] text-[#0F0F0F] dark:text-white sketch-border-3 sketch-shadow-sm hover:border-[#0F0F0F] dark:hover:border-white/30'
 }`}
 >
 {/* Popular / VIP Badge: centered wrapper straddles the card's top
 border; the pill itself is relative + overflow-hidden so the
 specular sheen (::after in index.css) is clipped inside the pill
 and can never leak into a strip across the card. */}
 {plan.badge && (
 <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-20">
 <SketchBadge variant={isPro ? 'ink' : 'accent'} className="pro-badge-sheen relative overflow-hidden px-4 shadow-md">
 {plan.badge}
 </SketchBadge>
 </div>
 )}

 <div>
 {/* Plan Title & En label */}
 <div className="border-b-2 border-[#0F0F0F] dark:border-white/15 pb-4 mb-4">
 <div className="text-xs font-bold text-[#0F0F0F]/60 dark:text-[#9CA3AF]">
 {plan.nameEn}
 </div>
 <h3 className="text-2xl font-black font-heading text-[#0F0F0F] dark:text-white mt-0.5">
 {plan.name}
 </h3>

 {/* Price in EGP */}
 <div className="mt-3 flex items-baseline gap-1.5 flex-wrap">
 {typeof plan.price === 'number' && pricingReady ? (
 <>
 <span className={`text-4xl font-black tracking-tight tabular-nums ${(plan.shimmerEnabled ?? isPro) ? 'pro-price-shimmer' : 'text-[#C2410C] dark:text-[#FB923C]'}`}>
 {formatNum(plan.price)}
 </span>
 <span className="text-sm font-bold text-[#0F0F0F]/80 dark:text-[#E5E7EB]">{t('pricing.008')}{' '}<span className="text-xs text-[#0F0F0F]/60 dark:text-[#9CA3AF]">{t('pricing.009')}</span>
 </span>
 {plan.showDiscountBadge && plan.compareAtPrice ? (
 <span className="text-base font-black tabular-nums text-[#0F0F0F]/60 dark:text-[#9CA3AF] line-through decoration-2">
 {formatNum(plan.compareAtPrice)}
 </span>
 ) : null}
 </>
 ) : (
 <div className="space-y-0.5">
 <span className="text-2xl font-black font-heading text-[#C2410C] dark:text-[#E88B4D]">{pricingReady ? (plan.customPriceLabel ?? t('order.016')) : '—'}</span>
 <span className="block text-[11px] font-bold text-[#0F0F0F]/65 dark:text-[#9CA3AF]">{plan.customNote ?? t('pricing.customNote')}</span>
 </div>
 )}
 </div>
 {plan.showDiscountBadge && plan.discountPct ? (
 <div className="mt-2 flex flex-wrap items-center gap-1.5">
 <SketchBadge variant="accent" size="compact">
 {t('pricing.savePct', { pct: formatNum(plan.discountPct) })}
 </SketchBadge>
 {plan.saveAmountEgp ? (
 <SketchBadge variant="subtle" size="compact">
 {t('pricing.saveAmount', { amount: formatNum(plan.saveAmountEgp) })}
 </SketchBadge>
 ) : null}
 </div>
 ) : null}

 {/* div, not p: global html.dark p colour would override the muted spec colour */}
 <div className="text-xs font-bold text-[#0F0F0F]/75 dark:text-[#9CA3AF] mt-2 leading-relaxed">
 {plan.description}
 </div>
 </div>

 {/* Feature Icons Highlights */}
 <div className="py-2 mb-3 grid grid-cols-2 gap-2 text-[11px] font-bold text-[#0F0F0F]/80 dark:text-[#E5E7EB]">
 <div className="flex items-center gap-1.5 p-1.5 border border-dashed border-[#0F0F0F] dark:border-white/15 sketch-border-tag bg-neutral-50 dark:bg-[#1C2029]">
 <Database className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#E88B4D]" />
 <span>{plan.highlightPills?.[0] ?? t('pricing.011')}</span>
 </div>

 <div className="flex items-center gap-1.5 p-1.5 border border-dashed border-[#0F0F0F] dark:border-white/15 sketch-border-tag bg-neutral-50 dark:bg-[#1C2029]">
 {isCustom ? (
 <>
 <Box className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#E88B4D]" />
 <span>{plan.highlightPills?.[1] ?? t('pricing.012')}</span>
 </>
 ) : (
 <>
 <BarChart3 className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#E88B4D]" />
 <span>{plan.highlightPills?.[1] ?? (isPro ? t('pricing.001') : t('pricing.002'))}</span>
 </>
 )}
 </div>
 </div>

 {/* Features List */}
 <ul className="space-y-2.5 my-4 text-xs font-bold text-[#0F0F0F]/90 dark:text-[#E5E7EB]">
 {plan.features.map((feat, i) => (
 <li key={i} className="flex items-start gap-2">
 <span className="w-4 h-4 rounded-full border border-[#0F0F0F] dark:border-[#F97316] bg-[#0F0F0F] dark:bg-[#F97316] text-white dark:text-[#141517] flex items-center justify-center shrink-0 mt-0.5 text-[11px] font-black">
 <Check className="w-2.5 h-2.5" />
 </span>
 <span className="leading-snug">{feat}</span>
 </li>
 ))}
 </ul>

 {/* Limitation warning if any */}
 {plan.limitations && (
 <div className="p-2 border border-[#0F0F0F] dark:border-white/15 bg-neutral-100 dark:bg-[#1C2029] sketch-border-tag text-[11px] font-bold text-[#0F0F0F]/70 dark:text-[#9CA3AF] text-center my-2">
 {t('pricing.030')}: {plan.limitations}
 </div>
 )}
 </div>

 {/* Plan Action CTA Button */}
 <div className="pt-4 border-t-2 border-[#0F0F0F] dark:border-white/15 mt-4">
 <SketchButton
 data-pricing-cta={plan.id}
 onClick={() => {
 playClick();
 if (isCustom && onCustomQuote) onCustomQuote();
 else onSelectPlan(plan.id);
 }}
 variant={isCustom || isPro ? 'primary' : 'secondary'}
 size="md"
 className="w-full dark:bg-[#C2410C] dark:text-white dark:hover:bg-[#9A3412]"
 >
 {plan.ctaText ? (
 <>
 <span>{plan.ctaText}</span>
 {!isCustom ? <ArrowLeft className="w-4 h-4" /> : null}
 </>
 ) : isCustom ? (
 <span>{t('pricing.customCta')}</span>
 ) : (
 <>
 <span>{t('pricing.013')}</span>
 <ArrowLeft className="w-4 h-4" />
 </>
 )}
 </SketchButton>
 </div>

 </div>
  );
};

export const PricingPackages: React.FC<PricingPackagesProps> = ({ onSelectPlan }) => {
  const { t, lang } = useLanguage();
  const pricingState = usePricingState();
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteMounted, setQuoteMounted] = useState(false);
  useEffect(() => { if (quoteOpen) setQuoteMounted(true); }, [quoteOpen]);
  const isDarkMode =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

 return (
 <section className="relative scroll-mt-28 py-16 bg-white dark:bg-[#111111] border-t-2 border-[#0F0F0F] dark:border-[#262626] select-none transition-colors">
 {/* Module 5: blueprint spine down the pricing cards (mobile only) */}
 <BlueprintSectionSpine />
 <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

 {/* Header */}
 <div className="text-center max-w-3xl mx-auto mb-12">

 {/* Guarantees Tag */}
 <div className="inline-flex flex-wrap items-center justify-center gap-3 px-4 py-1.5 border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-pill text-xs font-black mb-4 bg-[#FAF9F6] dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-slate-100 -rotate-1">
 <span className="flex items-center gap-1 text-[#0F0F0F] dark:text-slate-100">
 <CheckCircle2 className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#E88B4D]" />
 <span>{t('pricing.003')}</span>
 </span>
 <span className="text-slate-500 dark:text-slate-400">•</span>
 <span className="flex items-center gap-1 text-[#0F0F0F] dark:text-slate-100">
 <ShieldCheck className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#E88B4D]" />
 <span>{t('order.066')}</span>
 </span>
 <span className="text-slate-500 dark:text-slate-400">•</span>
 <span className="flex items-center gap-1 text-[#C2410C] dark:text-[#E88B4D]">
 <Zap className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#E88B4D]" />
 <span>{t('pricing.004')}</span>
 </span>
 </div>

 <h2 className="text-3xl sm:text-5xl font-black font-heading text-[#0F0F0F] dark:text-white tracking-tight mb-4">
 3 <span className="font-curly">{t('pricing.005')}</span>{' '}{(() => {
 const headline = t('pricing.006');
 const phrase = 'يناسب حجم شغلك';
 const at = headline.indexOf(phrase);
 if (at < 0) return <ScrollInkHighlight variant="loop">{headline}</ScrollInkHighlight>;
 return (<>{headline.slice(0, at)}<ScrollInkHighlight variant="loop">{phrase}</ScrollInkHighlight>{headline.slice(at + phrase.length)}</>);
 })()}</h2>

 <p className="text-base sm:text-lg font-bold text-[#0F0F0F]/80 dark:text-slate-300">{t('pricing.007')}</p>
 <p data-domain-hosting-note className="mt-3 text-sm font-black text-emerald-800 dark:text-emerald-300">{lang === 'ar' ? 'رابط متجرك واستضافتك مشمولين — ولو حبيت تربط دومين خاص .com بنربطهولك في أي وقت' : 'Your store link and hosting are included — and we can connect your own .com domain whenever you like.'}</p>
 </div>

 {/* 3 Packages Grid */}
 <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch">
 {getPricingPlans(t, pricingState.plans, lang).map((plan, planIndex) => (
 <DraftingSheetReveal
 key={plan.id}
 delay={planIndex * 0.07}
 rotateFrom={planIndex % 2 === 0 ? -1.2 : 1.2}
 mobileCardFocus
 className="h-full"
 >
 <PricingCard plan={plan} pricingReady={pricingState.status === 'ready'} onSelectPlan={onSelectPlan} onCustomQuote={() => setQuoteOpen(true)} />
 </DraftingSheetReveal>
 ))}
 </div>

 {/* Ownership Guarantee Callout */}
 <div className="mt-12 p-4 sm:p-6 border-2 border-dashed border-[#0F0F0F] dark:border-[#333333] sketch-border-1 bg-[#FAF9F6] dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-right">
 <div className="flex items-center gap-3">
 <div className="w-12 h-12 border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-circle flex items-center justify-center font-black text-xl bg-white dark:bg-[#1C1C1C] shrink-0">

 </div>
 <div>
 <h4 className="font-heading font-black text-base sm:text-lg">{t('pricing.014')}</h4>
 <p className="text-xs font-bold opacity-75">{t('pricing.015')}</p>
 </div>
 </div>
 </div>

 </div>
 {quoteMounted ? (
   <Suspense fallback={null}>
     <CustomQuoteModal isOpen={quoteOpen} onClose={() => setQuoteOpen(false)} isDarkMode={isDarkMode} />
   </Suspense>
 ) : null}
 </section>
 );
};
