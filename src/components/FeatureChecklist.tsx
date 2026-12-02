import React, { useState } from 'react';
import { CheckSquare, Sparkles, ArrowLeft, Check, RotateCcw } from 'lucide-react';
import type { FeatureItem } from '../types';
import { HandDrawnDivider } from './common/HandDrawnDivider';
import { playCheckmark, playClick } from '../utils/soundEffects';
import { useLanguage, type TFunction } from '../i18n';

interface FeatureChecklistProps {
 onSelectPlanAndOrder: (selectedFeatures: string[]) => void;
}

const getAvailableFeatures = (t: TFunction): FeatureItem[] => [
 // Category: Core
 {
 id: 'f-core-store',
 title: t('checklist.feature.f-core-store.title'),
 description: t('checklist.feature.f-core-store.description'),
 category: 'core',
 basePrice: 1850,
 daysNeeded: 2,
 blueprintModule: 'core_canvas',
 sketchIcon: '',
 },
 {
 id: 'f-core-cart',
 title: t('checklist.feature.f-core-cart.title'),
 description: t('checklist.feature.f-core-cart.description'),
 category: 'core',
 basePrice: 500,
 daysNeeded: 1,
 blueprintModule: 'cart_drawer',
 sketchIcon: '',
 },
 {
 id: 'f-core-domain',
 title: t('checklist.feature.f-core-domain.title'),
 description: t('checklist.feature.f-core-domain.description'),
 category: 'core',
 basePrice: 450,
 daysNeeded: 1,
 blueprintModule: 'domain_ssl',
 sketchIcon: '',
 },

 // Category: Orders & WhatsApp
 {
 id: 'f-ord-whatsapp',
 title: t('checklist.feature.f-ord-whatsapp.title'),
 description: t('checklist.feature.f-ord-whatsapp.description'),
 category: 'orders',
 basePrice: 650,
 daysNeeded: 1,
 blueprintModule: 'whatsapp_bridge',
 sketchIcon: '',
 },
 {
 id: 'f-ord-invoice',
 title: t('checklist.feature.f-ord-invoice.title'),
 description: t('checklist.feature.f-ord-invoice.description'),
 category: 'orders',
 basePrice: 400,
 daysNeeded: 1,
 blueprintModule: 'invoice_gen',
 sketchIcon: '',
 },
 {
 id: 'f-ord-tracking',
 title: t('checklist.feature.f-ord-tracking.title'),
 description: t('checklist.feature.f-ord-tracking.description'),
 category: 'orders',
 basePrice: 550,
 daysNeeded: 2,
 blueprintModule: 'order_tracker',
 sketchIcon: '',
 },

 // Category: Custom Identity & Mascots
 {
 id: 'f-brand-stickman',
 title: t('checklist.feature.f-brand-stickman.title'),
 description: t('checklist.feature.f-brand-stickman.description'),
 category: 'identity',
 basePrice: 950,
 daysNeeded: 3,
 blueprintModule: 'custom_mascot',
 sketchIcon: '',
 },
 {
 id: 'f-brand-icons',
 title: t('checklist.feature.f-brand-icons.title'),
 description: t('checklist.feature.f-brand-icons.description'),
 category: 'identity',
 basePrice: 450,
 daysNeeded: 2,
 blueprintModule: 'sketch_icons',
 sketchIcon: '',
 },
 {
 id: 'f-brand-sound',
 title: t('checklist.feature.f-brand-sound.title'),
 description: t('checklist.feature.f-brand-sound.description'),
 category: 'identity',
 basePrice: 350,
 daysNeeded: 1,
 blueprintModule: 'audio_engine',
 sketchIcon: '',
 },

 // Category: Integrations & Payments
 {
 id: 'f-pay-online',
 title: t('checklist.feature.f-pay-online.title'),
 description: t('checklist.feature.f-pay-online.description'),
 category: 'integrations',
 basePrice: 850,
 daysNeeded: 2,
 blueprintModule: 'payment_gateway',
 sketchIcon: '',
 },
 {
 id: 'f-ship-sync',
 title: t('checklist.feature.f-ship-sync.title'),
 description: t('checklist.feature.f-ship-sync.description'),
 category: 'integrations',
 basePrice: 650,
 daysNeeded: 2,
 blueprintModule: 'shipping_bridge',
 sketchIcon: '',
 },
];

export const FeatureChecklist: React.FC<FeatureChecklistProps> = ({
 onSelectPlanAndOrder,
}) => {
  const { t } = useLanguage();

 const [selectedIds, setSelectedIds] = useState<string[]>([
 'f-core-store',
 'f-core-cart',
 'f-ord-whatsapp',
 'f-brand-stickman',
 ]);

 const [activeCategory, setActiveCategory] = useState<string>('all');

 const toggleFeature = (id: string) => {
 playCheckmark();
 setSelectedIds((prev) =>
 prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
 );
 };

 const selectAll = () => {
 playClick();
 setSelectedIds(getAvailableFeatures(t).map((f) => f.id));
 };

 const resetSelection = () => {
 playClick();
 setSelectedIds(['f-core-store', 'f-core-cart', 'f-ord-whatsapp']);
 };

 const selectedItems = getAvailableFeatures(t).filter((f) => selectedIds.includes(f.id));
 const rawTotal = selectedItems.reduce((acc, f) => acc + f.basePrice, 0);
 const discount = Math.round(rawTotal * 0.2);
 const finalPrice = rawTotal - discount;

 const filteredFeatures =
 activeCategory === 'all'
 ? getAvailableFeatures(t)
 : getAvailableFeatures(t).filter((f) => f.category === activeCategory);

 return (
 <section id="blueprint-builder" className="py-16 paper-grid relative">
 <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
 
 {/* Header */}
 <div className="text-center max-w-3xl mx-auto mb-12">
 <div className="inline-block border-2 border-[#0F0F0F] bg-white px-3 py-1 sketch-border-tag text-xs font-black rotate-1 mb-3 sketch-shadow-sm">{t('checklist.010')}</div>

 <h2 className="text-3xl sm:text-5xl font-black font-heading tracking-tight mb-4 text-[#0F0F0F]">{t('checklist.011')}{' '}<span className="font-curly">{t('checklist.012')}</span>{' '}{t('checklist.013')}</h2>

 <p className="text-base sm:text-lg font-bold text-[#0F0F0F]/80">{t('checklist.014')}</p>

 {/* Category Filter Tabs */}
 <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
 {[
 { id: 'all', label: t('checklist.001') },
 { id: 'core', label: t('checklist.002') },
 { id: 'orders', label: t('checklist.003') },
 { id: 'identity', label: t('checklist.004') },
 { id: 'integrations', label: t('checklist.005') },
 ].map((tab) => (
 <button
 key={tab.id}
 onClick={() => {
 playClick();
 setActiveCategory(tab.id);
 }}
 className={`px-3 py-1.5 text-xs sm:text-sm font-bold border-2 border-[#0F0F0F] sketch-border-pill transition-all ${
 activeCategory === tab.id
 ? 'bg-[#0F0F0F] text-white sketch-shadow-sm'
 : 'bg-white hover:bg-neutral-100 text-[#0F0F0F]'
 }`}
 >
 {tab.label}
 </button>
 ))}
 </div>
 </div>

 {/* Two-Column Grid */}
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
 
 {/* LEFT: LIVE BLUEPRINT BOARD */}
 <div className="lg:col-span-5 lg:sticky lg:top-28 space-y-4">
 
 <div className="border-3 border-[#0F0F0F] sketch-border-1 bg-white p-5 sm:p-6 sketch-shadow-lg relative overflow-hidden">
 
 <div className="flex items-center justify-between border-b-2 border-[#0F0F0F] pb-3 mb-4">
 <div className="flex items-center gap-2">
 <div className="w-3 h-3 bg-[#0F0F0F] sketch-border-circle"></div>
 <span className="font-mono text-xs font-black tracking-wider">
 BLUEPRINT SCHEMATIC #EG-2026
 </span>
 </div>
 <span className="text-[11px] font-mono font-bold bg-[#0F0F0F] text-white px-2 py-0.5 sketch-border-pill">
 LIVE COMPILER
 </span>
 </div>

 {/* Blueprint Visual Rendering Canvas */}
 <div className="border-2 border-dashed border-[#0F0F0F] p-4 sketch-border-2 bg-[#FBFBFB] min-h-[260px] flex flex-col justify-between relative">
 
 <div className="space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2 border border-[#0F0F0F] p-2 bg-white sketch-border-pill">
 <span className="text-[11px] font-mono font-bold break-all min-w-0">
 {selectedIds.includes('f-core-domain') ? ' sketchorder.vercel.app/#/store/your-brand [SECURE SSL]' : ' sketchorder.vercel.app/#/store/your-brand'}
 </span>
 <span className="text-[10px] font-bold shrink-0">
 {selectedIds.includes('f-brand-sound') ? t('checklist.006') : t('checklist.007')}
 </span>
 </div>

 <div className="grid grid-cols-2 gap-2 text-center text-xs font-bold">
 <div className="border border-[#0F0F0F] p-2.5 bg-white sketch-border-tag flex flex-col items-center justify-center">
 <span className="text-xl"></span>
 <span className="text-[11px] mt-1">{t('checklist.015')}</span>
 </div>

 <div
 className={`border border-[#0F0F0F] p-2.5 sketch-border-tag flex flex-col items-center justify-center transition-colors ${
 selectedIds.includes('f-ord-whatsapp') ? 'bg-white' : 'bg-neutral-100 opacity-50'
 }`}
 >
 <span className="text-xl">
 {selectedIds.includes('f-ord-whatsapp') ? '' : ''}
 </span>
 <span className="text-[11px] mt-1">
 {selectedIds.includes('f-ord-whatsapp') ? t('checklist.008') : t('checklist.009')}
 </span>
 </div>
 </div>

 {selectedIds.includes('f-brand-stickman') && (
 <div className="border-2 border-[#0F0F0F] p-2 bg-white sketch-border-3 text-xs font-bold flex items-center justify-between">
 <span>{t('checklist.016')}</span>
 <span className="font-mono text-[10px] bg-[#0F0F0F] text-white px-1.5 py-0.5 sketch-border-pill">{t('checklist.017')}</span>
 </div>
 )}

 <div className="flex flex-wrap gap-1.5 pt-1">
 {selectedIds.includes('f-pay-online') && (
 <span className="text-[10px] border border-[#0F0F0F] bg-white px-2 py-0.5 sketch-border-pill font-mono font-bold">{t('checklist.018')}</span>
 )}
 {selectedIds.includes('f-ship-sync') && (
 <span className="text-[10px] border border-[#0F0F0F] bg-white px-2 py-0.5 sketch-border-pill font-mono font-bold">{t('checklist.019')}</span>
 )}
 {selectedIds.includes('f-ord-invoice') && (
 <span className="text-[10px] border border-[#0F0F0F] bg-white px-2 py-0.5 sketch-border-pill font-mono font-bold">{t('checklist.020')}</span>
 )}
 </div>
 </div>

 <div className="border-t border-dashed border-[#0F0F0F] pt-2 mt-3 flex justify-between items-center text-[11px] font-mono font-bold text-[#0F0F0F]/80">
 <span>{t('checklist.030', { count: selectedIds.length })}</span>
 <span>{t('checklist.021')}<Check className="w-3.5 h-3.5 inline text-emerald-600" /></span>
 </div>
 </div>

 {/* Price & Delivery Live Estimate Box */}
 <div className="mt-4 pt-4 border-t-2 border-[#0F0F0F] space-y-3">
 <div className="flex justify-between items-baseline">
 <span className="text-sm font-bold">{t('checklist.022')}</span>
 <div className="text-right">
 <span className="text-xs text-[#0F0F0F]/60 line-through font-mono ml-2">
 {t('common.currency', { amount: rawTotal })}
 </span>
 <span className="text-3xl font-black font-heading tracking-tight">
 {finalPrice} <span className="text-sm font-bold">{t('pricing.008')}</span>
 </span>
 </div>
 </div>

 <div className="flex justify-between items-center text-xs font-bold text-[#0F0F0F]/85 border-b border-dashed border-[#0F0F0F] pb-2">
 <span>{t('checklist.023')}</span>
 <span className="font-bold text-[#D9722B] dark:text-[#E88B4D]">{t('checklist.024')}</span>
 </div>

 <div className="p-2 border-2 border-dashed border-[#0F0F0F] bg-neutral-50 sketch-border-tag text-xs font-bold text-center -rotate-1">{t('checklist.025')}{' '}<span className="font-mono font-black text-sm">{t('common.currency', { amount: discount })}</span>
 </div>

 <button
 onClick={() => {
 playClick();
 onSelectPlanAndOrder(selectedIds);
 }}
 className="btn-sketch btn-sketch-primary w-full text-base py-3.5 -rotate-1"
 >
 <Sparkles className="w-5 h-5" />
 <span>{t('checklist.026')}</span>
 <ArrowLeft className="w-4 h-4 mr-auto" />
 </button>
 </div>

 </div>

 <div className="flex items-center justify-between px-2 text-xs font-bold">
 <button
 onClick={selectAll}
 className="hover:underline flex items-center gap-1"
 >
 <CheckSquare className="w-4 h-4" />{t('checklist.027')}</button>
 <button
 onClick={resetSelection}
 className="hover:underline opacity-70"
 >
 <RotateCcw className="w-3.5 h-3.5 inline" />{t('checklist.028')}</button>
 </div>

 </div>

 {/* RIGHT: THE INTERACTIVE CHECKLIST CARDS */}
 <div className="lg:col-span-7 space-y-3">
 {filteredFeatures.map((item) => {
 const isChecked = selectedIds.includes(item.id);

 return (
 <div
 key={item.id}
 onClick={() => toggleFeature(item.id)}
 className={`border-2.5 p-4 sm:p-5 transition-all cursor-pointer select-none sketch-shadow-sm ${
 isChecked
 ? 'border-[#0F0F0F] bg-white sketch-border-1 -translate-y-0.5 sketch-shadow'
 : 'border-[#0F0F0F]/60 bg-white/70 sketch-border-2 hover:border-[#0F0F0F]'
 }`}
 >
 <div className="flex items-start gap-3.5">
 
 <div
 className={`w-7 h-7 shrink-0 border-2.5 border-[#0F0F0F] flex items-center justify-center transition-all ${
 isChecked
 ? 'bg-[#0F0F0F] text-white sketch-border-tag'
 : 'bg-white sketch-border-tag hover:scale-105'
 }`}
 >
 {isChecked ? (
 <svg
 className="w-5 h-5 text-white check-marker"
 viewBox="0 0 24 24"
 fill="none"
 stroke="currentColor"
 strokeWidth="3.5"
 strokeLinecap="round"
 strokeLinejoin="round"
 >
 <polyline points="20 6 9 17 4 12" />
 </svg>
 ) : (
 <span className="opacity-0"><Check className="w-4 h-4" /></span>
 )}
 </div>

 <div className="flex-1 space-y-1">
 <div className="flex items-center justify-between gap-2">
 <h3 className="text-base sm:text-lg font-black font-heading text-[#0F0F0F] flex items-center gap-2">
 <span>{item.sketchIcon}</span>
 <span>{item.title}</span>
 </h3>
 <span className="text-sm font-mono font-black shrink-0">
 +{t('common.currency', { amount: item.basePrice })}
 </span>
 </div>

 <p className="text-xs sm:text-sm font-bold text-[#0F0F0F]/75 leading-relaxed">
 {item.description}
 </p>

 <div className="flex items-center gap-3 pt-1 text-[11px] font-mono font-bold text-[#0F0F0F]/60">
 <span className="text-[#D9722B] dark:text-[#E88B4D]">{t('checklist.029')}</span>
 <span>•</span>
 <span>{t('checklist.031', { module: item.blueprintModule })}</span>
 </div>
 </div>

 </div>
 </div>
 );
 })}
 </div>

 </div>

 </div>

 <HandDrawnDivider variant="squiggly" height={16} className="mt-14 mb-2" />
 </section>
 );
};
