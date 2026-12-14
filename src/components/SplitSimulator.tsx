import React, { useState, useRef, useCallback } from 'react';
import { ShoppingCart, Check } from 'lucide-react';
import { HandDrawnDivider } from './common/HandDrawnDivider';
import { playPencilScratch, playClick } from '../utils/soundEffects';
import { useLanguage } from '../i18n';
import { SketchButton } from './ui/SketchButton';
import { ScrollInkHighlight } from './motion/ScrollInkHighlight';

export const SplitSimulator: React.FC = () => {
  const { t } = useLanguage();

 const [sliderPos, setSliderPos] = useState<number>(50);
 const containerRef = useRef<HTMLDivElement>(null);
 const isDragging = useRef<boolean>(false);
 // Mirrored as state so clip-path can transition on preset jumps but
 // track the pointer 1:1 while dragging.
 const [dragging, setDragging] = useState<boolean>(false);
 // Module 5 — pulsing orange halo on the handle until first grab.
 const [hasGrabbed, setHasGrabbed] = useState<boolean>(false);

 // Both layers are ALWAYS full-width (clip-path reveals, never
 // resizes), so text layout is identical at 0%, 50% and 100% — the
 // old width:% pane reflowed/crushed its copy as it narrowed.
 const posFromClientX = useCallback((clientX: number) => {
 if (!containerRef.current) return null;
 const rect = containerRef.current.getBoundingClientRect();
 if (rect.width <= 0) return null;
 return Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
 }, []);

 const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
 const pos = posFromClientX(e.clientX);
 if (pos !== null) setSliderPos(pos);
 isDragging.current = true;
 setDragging(true);
 setHasGrabbed(true);
 playPencilScratch();
 try { containerRef.current?.setPointerCapture(e.pointerId); } catch { /* nicety only */ }
 };

 const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
 if (!isDragging.current) return;
 const pos = posFromClientX(e.clientX);
 if (pos !== null) setSliderPos(pos);
 }, [posFromClientX]);

 const handlePointerUp = () => {
 isDragging.current = false;
 setDragging(false);
 };

 const handleHandleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
 const step = e.shiftKey ? 10 : 2;
 // Physical keys: ArrowLeft always moves the split left.
 if (e.key === 'ArrowLeft') { e.preventDefault(); setHasGrabbed(true); setSliderPos((p) => Math.max(0, p - step)); }
 else if (e.key === 'ArrowRight') { e.preventDefault(); setHasGrabbed(true); setSliderPos((p) => Math.min(100, p + step)); }
 else if (e.key === 'Home') { e.preventDefault(); setSliderPos(0); }
 else if (e.key === 'End') { e.preventDefault(); setSliderPos(100); }
 };

 const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const clipTransition = dragging || reducedMotion ? undefined : 'clip-path 450ms cubic-bezier(0.22, 1, 0.36, 1)';
 // Handle/badge stay fully inside the frame at the 0/100 extremes
 // while the curtain line itself sits on the true split.
 const handleLeft = `clamp(30px, ${sliderPos}%, calc(100% - 30px))`;

 const setPreset = (val: number) => {
 playClick();
 playPencilScratch();
 setSliderPos(val);
 };

 return (
 <section id="split-simulator" className="scroll-mt-28 py-16 paper-ruled relative overflow-hidden select-none dark:bg-[#111111] transition-colors">
 <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
 
 {/* Header & Explanation */}
 <div className="text-center max-w-3xl mx-auto mb-10">
 <div className="inline-block border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-slate-100 px-3 py-1 sketch-border-tag text-xs font-black -rotate-2 mb-3 sketch-shadow-sm">{t('simulator.003')}</div>

 <h2 className="text-3xl sm:text-5xl font-black font-heading tracking-tight mb-4 text-[#0F0F0F] dark:text-white">{t('simulator.004')}{' '}<ScrollInkHighlight variant="scrub" className="font-curly">{t('simulator.005')}{' '}{t('simulator.006')}</ScrollInkHighlight></h2>

 <p className="text-base sm:text-lg font-bold text-[#0F0F0F]/80 dark:text-slate-300">{t('simulator.007')}</p>

 {/* Quick Preset Buttons */}
 <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
 <SketchButton
 size="sm"
 variant={sliderPos < 25 ? 'primary' : 'secondary'}
 aria-pressed={sliderPos < 25}
 onClick={() => setPreset(15)}
 >{t('simulator.008')}</SketchButton>
 <SketchButton
 size="sm"
 variant={sliderPos >= 25 && sliderPos <= 75 ? 'primary' : 'secondary'}
 aria-pressed={sliderPos >= 25 && sliderPos <= 75}
 onClick={() => setPreset(50)}
 >{t('simulator.009')}</SketchButton>
 <SketchButton
 size="sm"
 variant={sliderPos > 75 ? 'primary' : 'secondary'}
 aria-pressed={sliderPos > 75}
 onClick={() => setPreset(85)}
 >{t('simulator.010')}</SketchButton>
 </div>
 </div>

 {/* The Split Canvas Frame */}
 <div
 ref={containerRef}
 data-split-simulator
 data-split-pos={Math.round(sliderPos)}
 onPointerDown={handlePointerDown}
 onPointerMove={handlePointerMove}
 onPointerUp={handlePointerUp}
 onPointerCancel={handlePointerUp}
 className="relative max-w-5xl mx-auto h-[660px] sm:h-[540px] border-3 md:border-4 border-[#0F0F0F] dark:border-[#3A3A3A] sketch-border-1 bg-white dark:bg-[#111111] sketch-shadow-xl overflow-hidden cursor-ew-resize touch-pan-y"
 >
 {/* LAYER 1: BEFORE (الطريقة التقليدية) — full-width layer,
     revealed right of the split by clip-path only. */}
 <div
 data-split-layer="before"
 className="absolute inset-0 p-3.5 sm:p-8 bg-[#FAF9F6] dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-slate-200 flex flex-col justify-between overflow-hidden"
 style={{ clipPath: `inset(0 0 0 ${sliderPos}%)`, transition: clipTransition, willChange: 'clip-path' }}
 >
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

 {/* LAYER 2: AFTER (مع سكتش أوردر) — full-width layer, revealed
     left of the split by clip-path only. No width, no reflow. */}
 <div
 data-split-layer="after"
 className="absolute inset-0 bg-white dark:bg-[#111111] text-[#0F0F0F] dark:text-white p-3.5 sm:p-8 flex flex-col justify-between overflow-hidden"
 style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)`, transition: clipTransition, willChange: 'clip-path' }}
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

 {/* FROSTED SPLIT CURTAIN — a vertical band centred on the split
     whose backdrop blur ramps in/out under a horizontal gradient
     mask (iOS progressive blur), so both layers soften into the
     seam instead of meeting on a hard edge. Purely visual: the
     canvas owns the drag. */}
 <div
 aria-hidden="true"
 data-split-curtain
 className="pointer-events-none absolute inset-y-0 z-20 w-14 sm:w-20"
 style={{
 left: `${sliderPos}%`,
 transform: 'translateX(-50%)',
 transition: dragging || reducedMotion ? undefined : 'left 450ms cubic-bezier(0.22, 1, 0.36, 1)',
 backdropFilter: 'blur(7px) saturate(1.5)',
 WebkitBackdropFilter: 'blur(7px) saturate(1.5)',
 maskImage: 'linear-gradient(to right, transparent 0%, black 38%, black 62%, transparent 100%)',
 WebkitMaskImage: 'linear-gradient(to right, transparent 0%, black 38%, black 62%, transparent 100%)',
 background: 'linear-gradient(to right, rgba(255,255,255,0), rgba(255,255,255,0.20) 50%, rgba(255,255,255,0))',
 }}
 />
 {/* Seam line on the true split position. */}
 <div
 aria-hidden="true"
 className="pointer-events-none absolute inset-y-0 z-20 w-[3px] sm:w-[4px] bg-[#0F0F0F] dark:bg-[#D9722B] shadow-sm"
 style={{
 left: `${sliderPos}%`,
 transform: 'translateX(-50%)',
 transition: dragging || reducedMotion ? undefined : 'left 450ms cubic-bezier(0.22, 1, 0.36, 1)',
 }}
 />

 {/* Glass handle — clamped inside the frame at 0/100 so it is
     never half-clipped; keyboard-operable slider. */}
 <div
 data-split-handle
 role="slider"
 tabIndex={0}
 aria-label={t('simulator.039')}
 aria-valuemin={0}
 aria-valuemax={100}
 aria-valuenow={Math.round(sliderPos)}
 onKeyDown={handleHandleKeyDown}
 className="absolute top-1/2 z-30 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize flex-col items-center justify-center rounded-full border-2 border-[#0F0F0F] bg-white/70 text-[#0F0F0F] shadow-xl backdrop-blur-md sketch-shadow-lg transition-transform hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9722B] dark:border-[#D9722B]/60 dark:bg-[#1C1C1C]/70 dark:text-zinc-300 sm:h-14 sm:w-14 sm:border-3"
 style={{ left: handleLeft, transitionProperty: dragging || reducedMotion ? 'transform' : 'transform, left', transitionDuration: dragging || reducedMotion ? undefined : '450ms', transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
 >
 {!hasGrabbed && (
 <span data-split-halo aria-hidden="true" className="drafting-halo pointer-events-none absolute inset-0 rounded-full border-[3px] border-[#F97316]"></span>
 )}
 <span className="text-xl sm:text-2xl select-none leading-none -rotate-45"></span>
 <span className="text-[8px] font-mono font-black uppercase text-[#D9722B] dark:text-[#E88B4D] hidden sm:inline">{t('simulator.038')}</span>
 </div>

 <div
 className="pointer-events-none absolute top-3 z-30 -translate-x-1/2 bg-[#0F0F0F] dark:bg-[#D9722B] text-white dark:text-slate-950 text-[10px] sm:text-xs font-mono font-black px-3 py-1 sketch-border-pill -rotate-2 whitespace-nowrap shadow-md"
 style={{ left: `clamp(52px, ${sliderPos}%, calc(100% - 52px))`, transition: dragging || reducedMotion ? undefined : 'left 450ms cubic-bezier(0.22, 1, 0.36, 1)' }}
 >{t('simulator.039')}</div>
 </div>

 </div>

 <HandDrawnDivider variant="pencil" height={14} className="mt-14 mb-0" />
 </section>
 );
};
