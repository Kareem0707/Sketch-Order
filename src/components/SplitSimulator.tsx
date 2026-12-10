import React, { useState, useRef, useCallback } from 'react';
import { ShoppingCart, Check } from 'lucide-react';
import { HandDrawnDivider } from './common/HandDrawnDivider';
import { playPencilScratch, playClick } from '../utils/soundEffects';
import { useLanguage } from '../i18n';

export const SplitSimulator: React.FC = () => {
  const { t } = useLanguage();

 const [sliderPos, setSliderPos] = useState<number>(50);
 const containerRef = useRef<HTMLDivElement>(null);
 const isDragging = useRef<boolean>(false);

 const handlePointerDown = () => {
 isDragging.current = true;
 playPencilScratch();
 };

 const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
 if (!isDragging.current || !containerRef.current) return;
 const rect = containerRef.current.getBoundingClientRect();
 const clientX = e.clientX;
 const offset = clientX - rect.left;
 const percentage = Math.max(5, Math.min(95, (offset / rect.width) * 100));
 setSliderPos(percentage);
 }, []);

 const handlePointerUp = () => {
 isDragging.current = false;
 };

 const setPreset = (val: number) => {
 playClick();
 playPencilScratch();
 setSliderPos(val);
 };

 return (
 <section id="split-simulator" className="scroll-mt-24 py-16 paper-ruled relative overflow-hidden select-none dark:bg-[#111111] transition-colors">
 <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
 
 {/* Header & Explanation */}
 <div className="text-center max-w-3xl mx-auto mb-10">
 <div className="inline-block border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-slate-100 px-3 py-1 sketch-border-tag text-xs font-black -rotate-2 mb-3 sketch-shadow-sm">{t('simulator.003')}</div>

 <h2 className="text-3xl sm:text-5xl font-black font-heading tracking-tight mb-4 text-[#0F0F0F] dark:text-white">{t('simulator.004')}{' '}<span className="font-curly">{t('simulator.005')}</span>{' '}{t('simulator.006')}</h2>

 <p className="text-base sm:text-lg font-bold text-[#0F0F0F]/80 dark:text-slate-300">{t('simulator.007')}</p>

 {/* Quick Preset Buttons */}
 <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
 <button
 onClick={() => setPreset(15)}
 className={`px-3 py-1.5 text-xs font-black border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-pill transition-all ${
 sliderPos < 25
 ? 'bg-[#0F0F0F] text-white dark:bg-[#D9722B] dark:text-slate-950'
 : 'bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-slate-300 hover:bg-neutral-100 dark:hover:bg-[#262626]'
 }`}
 >{t('simulator.008')}</button>
 <button
 onClick={() => setPreset(50)}
 className={`px-3 py-1.5 text-xs font-black border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-pill transition-all ${
 sliderPos >= 25 && sliderPos <= 75
 ? 'bg-[#0F0F0F] text-white dark:bg-[#D9722B] dark:text-slate-950'
 : 'bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-slate-300 hover:bg-neutral-100 dark:hover:bg-[#262626]'
 }`}
 >{t('simulator.009')}</button>
 <button
 onClick={() => setPreset(85)}
 className={`px-3 py-1.5 text-xs font-black border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-pill transition-all ${
 sliderPos > 75
 ? 'bg-[#0F0F0F] text-white dark:bg-[#D9722B] dark:text-slate-950'
 : 'bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-slate-300 hover:bg-neutral-100 dark:hover:bg-[#262626]'
 }`}
 >{t('simulator.010')}</button>
 </div>
 </div>

 {/* The Split Canvas Frame */}
 <div
 ref={containerRef}
 onPointerMove={handlePointerMove}
 onPointerUp={handlePointerUp}
 onPointerLeave={handlePointerUp}
 className="relative max-w-5xl mx-auto h-[660px] sm:h-[540px] border-3 md:border-4 border-[#0F0F0F] dark:border-[#3A3A3A] sketch-border-1 bg-white dark:bg-[#111111] sketch-shadow-xl overflow-hidden cursor-ew-resize"
 >
 {/* LAYER 1: RIGHT SIDE (BEFORE - الطريقة التقليدية) */}
 <div className="absolute inset-0 p-3.5 sm:p-8 bg-[#FAF9F6] dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-slate-200 flex flex-col justify-between overflow-hidden">
 {/* Header Badge */}
 <div className="flex flex-wrap items-center justify-between border-b-2 border-dashed border-[#0F0F0F] dark:border-[#333333] pb-2 sm:pb-3 gap-1">
 <div className="flex items-center gap-1.5 sm:gap-2">
 <span className="w-5 h-5 sm:w-6 sm:h-6 border-2 border-[#0F0F0F] dark:border-red-500 rounded-full flex items-center justify-center font-bold text-xs bg-white dark:bg-[#1C1C1C] text-red-600">
 
 </span>
 <span className="text-sm sm:text-lg font-black font-heading text-[#0F0F0F] dark:text-white">{t('simulator.008')}</span>
 </div>
 <span className="text-[10px] sm:text-xs font-mono font-bold line-through opacity-80 text-red-500">{t('simulator.011')}</span>
 </div>

 {/* Chaotic Desk Mockup Content */}
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-auto relative">
 {/* Crumpled Note 1: Manual Math Errors */}
 <div className="border-2 border-[#0F0F0F] dark:border-[#333333] p-4 sketch-border-2 bg-white dark:bg-[#262626] rotate-1 sketch-shadow-sm space-y-2">
 <div className="text-xs font-mono font-bold text-[#0F0F0F]/70 dark:text-slate-400 border-b border-[#0F0F0F] dark:border-[#333333] pb-1">{t('simulator.012')}</div>
 <div className="text-sm font-bold space-y-1">
 <div>{t('simulator.040')} <span className="line-through text-red-500">2200</span>{' '}{t('simulator.014')}</div>
 <div>{t('simulator.041')} <span className="line-through text-red-500">40</span>{' '}{t('simulator.016')}</div>
 <div className="text-xs border-t border-dashed border-[#0F0F0F] dark:border-[#333333] pt-1 font-mono text-red-500">{t('simulator.017')}{' '}<span className="line-through font-bold">2510</span>{' '}{t('simulator.018')}</div>
 </div>
 </div>

 {/* Crumpled Note 2: Lost WhatsApp Chat */}
 <div className="border-2 border-[#0F0F0F] dark:border-[#333333] p-4 sketch-border-3 bg-white dark:bg-[#262626] -rotate-2 sketch-shadow-sm space-y-2">
 <div className="text-xs font-mono font-bold text-[#0F0F0F]/70 dark:text-slate-400 border-b border-[#0F0F0F] dark:border-[#333333] pb-1">{t('simulator.019')}</div>
 <div className="text-xs space-y-1.5 font-bold">
 <div className="p-1 border border-[#0F0F0F] dark:border-[#333333] sketch-border-tag bg-slate-50 dark:bg-[#1C1C1C]/60">
 {t('simulator.001')}
 </div>
 <div className="p-1 border border-[#0F0F0F] dark:border-[#333333] sketch-border-tag bg-neutral-100 dark:bg-[#1C1C1C]/60">
 {t('simulator.002')}
 </div>
 </div>
 </div>

 {/* Note 3 */}
 <div className="border-2 border-dashed border-[#0F0F0F] dark:border-zinc-400/40 dark:border-[#D9722B]/40 p-3 sketch-border-1 bg-white dark:bg-[#D9722B]/10 text-[#0F0F0F] dark:text-zinc-300 rotate-2 sm:col-span-2 text-center text-xs font-bold">{t('simulator.022')}</div>
 </div>

 {/* Bottom Status */}
 <div className="border-t-2 border-[#0F0F0F] dark:border-[#333333] pt-3 text-xs font-mono font-bold flex justify-between items-center text-[#0F0F0F]/80 dark:text-slate-400">
 <span>{t('simulator.023')}</span>
 <span>{t('simulator.024')}</span>
 </div>
 </div>

 {/* LAYER 2: LEFT SIDE (AFTER - مع سكتش أوردر) */}
 <div
 className="absolute inset-y-0 left-0 bg-white dark:bg-[#111111] text-[#0F0F0F] dark:text-white p-3.5 sm:p-8 flex flex-col justify-between overflow-hidden border-r-3 border-[#0F0F0F] dark:border-[#D9722B] dark:border-[#D9722B]/60"
 style={{ width: `${sliderPos}%` }}
 >
 {/* Header Badge */}
 <div className="flex flex-wrap items-center justify-between border-b-2 border-[#0F0F0F] dark:border-[#333333] pb-2 sm:pb-3 gap-1">
 <div className="flex items-center gap-1.5 sm:gap-2">
 <span className="w-5 h-5 sm:w-6 sm:h-6 border-2 border-[#0F0F0F] dark:border-[#D9722B] dark:border-[#D9722B]/60 rounded-full flex items-center justify-center font-bold text-xs bg-[#0F0F0F] dark:bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white dark:text-slate-950">
 <Check className="w-3 h-3" />
 </span>
 <span className="text-sm sm:text-lg font-black font-heading whitespace-nowrap text-[#0F0F0F] dark:text-white">{t('simulator.025')}</span>
 </div>
 <span className="text-[10px] sm:text-xs font-mono font-bold bg-[#0F0F0F] dark:bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white dark:text-slate-950 px-2 py-0.5 sketch-border-pill">{t('simulator.026')}</span>
 </div>

 {/* Clean Wireframe Store Flow Mockup */}
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 my-auto">
 {/* Feature 1 */}
 <div className="border-2 border-[#0F0F0F] dark:border-[#333333] p-4 sketch-border-1 bg-neutral-50 dark:bg-[#262626] sketch-shadow-sm space-y-2">
 <div className="flex items-center justify-between border-b border-[#0F0F0F] dark:border-[#333333] pb-1">
 <span className="text-xs font-bold flex items-center gap-1 text-[#D9722B] dark:text-[#E88B4D]">
 <ShoppingCart className="w-3.5 h-3.5" />{t('simulator.027')}</span>
 <span className="text-xs font-mono font-bold text-[#D9722B] dark:text-[#E88B4D]">{t('simulator.028')}</span>
 </div>
 <p className="text-xs font-bold text-[#0F0F0F]/80 dark:text-slate-300">{t('simulator.029')}</p>
 <div className="text-[10px] font-mono font-bold text-right border-t border-dashed border-[#0F0F0F] dark:border-[#333333] pt-1 text-[#D9722B] dark:text-[#E88B4D]">{t('simulator.030')}</div>
 </div>

 {/* Feature 2 */}
 <div className="border-2 border-[#0F0F0F] dark:border-[#333333] p-4 sketch-border-2 bg-white dark:bg-[#262626] sketch-shadow-sm space-y-2">
 <div className="flex items-center justify-between border-b border-[#0F0F0F] dark:border-[#333333] pb-1">
 <span className="text-xs font-bold flex items-center gap-1 text-[#D9722B] dark:text-[#E88B4D]">
 <Check className="w-3.5 h-3.5" />{t('simulator.031')}</span>
 <span className="text-[10px] bg-[#0F0F0F] dark:bg-[#1C1C1C] text-white px-1.5 py-0.5 sketch-border-pill font-mono border dark:border-[#333333]">{t('simulator.032')}</span>
 </div>
 <p className="text-xs font-bold text-[#0F0F0F]/80 dark:text-slate-300">{t('simulator.033')}</p>
 <div className="text-[10px] font-mono font-bold border-t border-dashed border-[#0F0F0F] dark:border-[#333333] pt-1 text-zinc-400">{t('simulator.034')}</div>
 </div>

 {/* Feature 3 */}
 <div className="border-2 border-[#0F0F0F] dark:border-[#D9722B] dark:border-[#D9722B]/60/50 p-3 sketch-border-3 bg-[#0F0F0F] dark:bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white dark:text-slate-950 sm:col-span-2 text-center text-xs font-bold flex items-center justify-center gap-2">
 <span>{t('simulator.035')}</span>
 </div>
 </div>

 {/* Bottom Status */}
 <div className="border-t-2 border-[#0F0F0F] dark:border-[#333333] pt-3 text-xs font-mono font-bold flex flex-wrap justify-between items-center gap-x-3 gap-y-1 text-[#0F0F0F] dark:text-slate-300 min-w-0">
 <span>{t('simulator.036')}</span>
 <span>{t('simulator.037')}</span>
 </div>
 </div>

 {/* DRAGGABLE SLIDER DIVIDER WITH PENCIL / ERASER HANDLE */}
 <div
 className="absolute inset-y-0 z-30 flex items-center justify-center pointer-events-auto"
 style={{ left: `${sliderPos}%`, transform: 'translateX(-50%)' }}
 onPointerDown={handlePointerDown}
 >
 <div className="w-[3px] sm:w-[4px] h-full bg-[#0F0F0F] dark:bg-[#D9722B] shadow-sm"></div>

 {/* Central Pencil/Eraser Handle with gentle pulse */}
 <div className="absolute top-1/2 -translate-y-1/2 w-12 h-12 sm:w-14 sm:h-14 border-2 sm:border-3 border-[#0F0F0F] dark:border-[#D9722B] dark:border-[#D9722B]/60 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-zinc-400 rounded-full flex flex-col items-center justify-center sketch-shadow-lg cursor-ew-resize hover:scale-110 active:scale-95 transition-transform animate-pulse shadow-xl">
 <span className="text-xl sm:text-2xl select-none leading-none -rotate-45"></span>
 <span className="text-[8px] font-mono font-black uppercase text-[#D9722B] dark:text-[#E88B4D] hidden sm:inline">{t('simulator.038')}</span>
 </div>

 <div className="absolute top-3 bg-[#0F0F0F] dark:bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white dark:text-slate-950 text-[10px] sm:text-xs font-mono font-black px-3 py-1 sketch-border-pill -rotate-2 whitespace-nowrap shadow-md">{t('simulator.039')}</div>
 </div>
 </div>

 </div>

 <HandDrawnDivider variant="pencil" height={14} className="mt-14 mb-0" />
 </section>
 );
};
