// Sketch Order — mobile quick-jump bottom sheet (Phase 1.6 bundle).
//
// Extracted from MobileScrollExperience so vaul (+ radix dialog
// behind it, ~21KB gz) loads on first pill tap instead of riding
// the home first-paint chunk. Markup/classes are verbatim from
// the inline version; the pill keeps it mounted after first open
// so close animations and state behave as before.
import React from 'react';
import { Drawer } from 'vaul';
import { Check, ChevronLeft } from 'lucide-react';
import type { MobileSection } from './MobileScrollExperience';
import { useOverlayHistory } from '../../hooks/useOverlayHistory';

interface MobileSectionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rtl: boolean;
  sections: MobileSection[];
  activeId: string;
  onJump: (id: string) => void;
}

export const MobileSectionSheet: React.FC<MobileSectionSheetProps> = ({
  open,
  onOpenChange,
  rtl,
  sections,
  activeId,
  onJump,
}) => {
  useOverlayHistory(open, () => onOpenChange(false));
  return (
  <Drawer.Root open={open} onOpenChange={onOpenChange}>
    <Drawer.Portal>
      <Drawer.Overlay className="fixed inset-0 z-[75] bg-black/45 backdrop-blur-[2px]" />
      <Drawer.Content
        dir={rtl ? 'rtl' : 'ltr'}
        data-mobile-section-sheet
        aria-label={rtl ? 'التنقل السريع بين أقسام الصفحة' : 'Quick navigation between page sections'}
        className="fixed inset-x-0 bottom-0 z-[80] mx-auto flex w-full max-w-xl flex-col rounded-t-[28px] border-t-2 border-[#141517] bg-[#FAF9F6] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-18px_48px_rgba(20,21,23,0.3)] outline-none dark:border-[#333333] dark:bg-[#1C1C1C]"
      >
        <Drawer.Handle className="mx-auto mb-3 h-1.5 w-12 shrink-0 rounded-full bg-[#141517]/20 dark:bg-white/20" />
        <Drawer.Title className="text-base font-black text-[#141517] dark:text-white">
          {rtl ? 'التنقل السريع' : 'Quick navigation'}
        </Drawer.Title>
        <Drawer.Description className="mb-3 text-xs font-bold text-[#141517]/60 dark:text-white/60">
          {rtl ? 'اختر قسمًا للانتقال إليه مباشرة' : 'Pick a section to jump straight to it'}
        </Drawer.Description>
        <div className="flex flex-col gap-2">
          {sections.map((section) => {
            const isActive = section.id === activeId;
            return (
              <button
                key={section.id}
                type="button"
                data-section-jump={section.id}
                aria-current={isActive ? 'true' : undefined}
                onClick={() => onJump(section.id)}
                className={`flex w-full items-center gap-3 rounded-2xl border-2 px-3 py-3 text-start transition-transform active:scale-[0.98] ${
                  isActive
                    ? 'border-[#F97316] bg-[#F97316]/10'
                    : 'border-[#141517]/12 bg-white dark:border-white/12 dark:bg-[#262626]'
                }`}
              >
                <span
                  className={`flex h-8 w-10 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                    isActive
                      ? 'bg-[#C2410C] text-white'
                      : 'bg-[#141517]/8 text-[#141517]/70 dark:bg-white/10 dark:text-white/70'
                  }`}
                >
                  {section.num}
                </span>
                <span className="flex-1 text-sm font-black text-[#141517] dark:text-white">
                  {rtl ? section.label : section.labelEn}
                </span>
                {isActive ? (
                  <Check
                    className="h-4 w-4 shrink-0 text-[#F97316]"
                    strokeWidth={3}
                  />
                ) : (
                  <ChevronLeft
                    className="h-4 w-4 shrink-0 text-[#141517]/40 ltr:-scale-x-100 dark:text-white/40"
                    strokeWidth={2.6}
                  />
                )}
              </button>
            );
          })}
        </div>
      </Drawer.Content>
    </Drawer.Portal>
  </Drawer.Root>
  );
};
