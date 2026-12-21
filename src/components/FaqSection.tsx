import React, { useState } from 'react';
import { Plus, Minus } from 'lucide-react';
import { HandDrawnDivider } from './common/HandDrawnDivider';
import { InstaPayLogo, VodafoneCashLogo } from './PaymentMethodLogos';
import { playPencilScratch } from '../utils/soundEffects';
import { useLanguage, type TFunction } from '../i18n';
import { usePlatformPaymentSettings } from '../lib/platformPaymentSettings';

interface FaqItem {
 question: string;
 answer: string;
 doodleTip: string;
 // B10 — the payment-methods answer renders the two payment logos
 // (InstaPay + Vodafone Cash) under its text.
 isPayment?: boolean;
}

const getFaqs = (t: TFunction): FaqItem[] => [
 {
 question: t('faq.q1'),
 answer: t('faq.a1'),
 doodleTip: t('faq.tip1'),
 },
 {
 question: t('faq.q2'),
 answer: t('faq.a2'),
 doodleTip: t('faq.tip2'),
 isPayment: true,
 },
 {
 question: t('faq.q3'),
 answer: t('faq.a3'),
 doodleTip: t('faq.tip3'),
 },
 {
 question: t('faq.q4'),
 answer: t('faq.a4'),
 doodleTip: t('faq.tip4'),
 },
 {
 question: t('faq.q5'),
 answer: t('faq.a5'),
 doodleTip: t('faq.tip5'),
 },
 {
 question: t('faq.q6'),
 answer: t('faq.a6'),
 doodleTip: t('faq.tip6'),
 },
];

export const FaqSection: React.FC = () => {
  const { t, lang } = useLanguage();
  // M2: platform numbers fetched from server env, never bundled.
  const platformPayment = usePlatformPaymentSettings();

 const [openIndex, setOpenIndex] = useState<number | null>(0);

 const toggleFaq = (index: number) => {
 playPencilScratch();
 setOpenIndex(openIndex === index ? null : index);
 };

 return (
 <section className="scroll-mt-24 py-16 paper-pattern relative select-none dark:bg-[#111111] transition-colors">
 <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
 
 {/* Section Header */}
 <div className="text-center mb-10">
 <div className="inline-block border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-slate-100 px-3 py-1 sketch-border-tag text-xs font-black -rotate-1 mb-3 sketch-shadow-sm">{t('faq.001')}</div>

 <h2 className="text-3xl sm:text-5xl font-black font-heading tracking-tight mb-4 text-[#0F0F0F] dark:text-white">{t('faq.002')}{' '}<span className="font-curly">{t('faq.003')}</span>{' '}{t('faq.004')}</h2>

 <p className="text-base sm:text-lg font-bold text-[#0F0F0F]/80 dark:text-slate-300">{t('faq.005')}</p>
 </div>

 {/* FAQ Accordion List */}
 <div className="space-y-4">
 {getFaqs(t).map((faq, idx) => {
 const isOpen = openIndex === idx;

 return (
 <div
 key={idx}
 className={`border-2.5 border-[#0F0F0F] dark:border-[#333333] transition-all duration-150 ${
 isOpen
 ? 'bg-white dark:bg-[#1C1C1C] sketch-border-1 sketch-shadow'
 : 'bg-white/90 dark:bg-[#1C1C1C]/80 sketch-border-2 hover:bg-white dark:hover:bg-[#1C1C1C] sketch-shadow-sm'
 }`}
 >
 <button
 onClick={() => toggleFaq(idx)}
 className="w-full p-4 sm:p-5 text-right flex items-center justify-between gap-4 font-black hover:bg-slate-50 dark:hover:bg-[#262626]/40 transition-colors rounded-xl"
 >
 <span className="text-base sm:text-lg font-heading text-[#0F0F0F] dark:text-white">
 {faq.question}
 </span>

 <div className="w-8 h-8 shrink-0 border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-circle flex items-center justify-center bg-[#FAF9F6] dark:bg-[#262626] text-[#0F0F0F] dark:text-white">
 {isOpen ? <Minus className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
 </div>
 </button>

 {isOpen && (
 <div className="px-4 pb-5 sm:px-5 sm:pb-6 border-t border-[#0F0F0F]/20 dark:border-[#333333] pt-3 space-y-3">
 <p className="text-sm sm:text-base font-bold text-[#0F0F0F]/85 dark:text-slate-300 leading-relaxed">
 {faq.answer}
 </p>

 {faq.isPayment && (
 <div className="flex flex-wrap items-center gap-2 pt-1">
 <span className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#262626] text-xs font-black text-[#0F0F0F] dark:text-white">
 <InstaPayLogo className="w-5 h-5 shrink-0" />
 <span dir="ltr">InstaPay</span>
 </span>
 <span className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#262626] text-xs font-black text-[#0F0F0F] dark:text-white">
 <VodafoneCashLogo className="w-5 h-5 shrink-0" />
 <span dir="ltr">Vodafone Cash</span>
 </span>
 </div>
 )}
 {faq.isPayment && (
 platformPayment.status === 'loading' ? (
 <p className="text-xs font-bold text-[#0F0F0F]/60 dark:text-slate-400" aria-live="polite">
 {lang === 'ar' ? 'جاري تحميل أرقام الدفع…' : 'Loading payment numbers…'}
 </p>
 ) : platformPayment.unavailable ? (
 <p className="text-xs font-bold text-red-600 dark:text-red-400" aria-live="polite">
 {lang === 'ar' ? 'أرقام الدفع مش متاحة دلوقتي — ' : 'Payment numbers unavailable right now — '}
 <button type="button" onClick={platformPayment.retry} className="underline font-black">
 {lang === 'ar' ? 'حاول تاني' : 'Retry'}
 </button>
 </p>
 ) : (
 <div className="flex flex-wrap gap-2 text-xs font-black text-[#0F0F0F] dark:text-white" data-faq-payment-numbers>
 <span>InstaPay: <span dir="ltr" className="tabular-nums">{platformPayment.settings?.instapayNumber}</span></span>
 <span>Vodafone Cash: <span dir="ltr" className="tabular-nums">{platformPayment.settings?.vodafoneCashNumber}</span></span>
 </div>
 )
 )}

 <div className="p-2 border border-dashed border-[#0F0F0F] dark:border-zinc-400/40 dark:border-[#D9722B]/40 bg-[#FAF9F6] dark:bg-[#D9722B]/10 sketch-border-tag text-xs font-bold text-[#0F0F0F] dark:text-zinc-300">
 {faq.doodleTip}
 </div>
 </div>
 )}
 </div>
 );
 })}
 </div>

 </div>

 <HandDrawnDivider variant="squiggly" height={16} className="mt-14 mb-0" />
 </section>
 );
};
