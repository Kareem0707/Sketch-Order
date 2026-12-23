import React, { Suspense, useState } from 'react';
import type { CustomProduct, CustomStoreConfig } from '../../types';
import { useLanguage } from '../../i18n';

const VisionTools = React.lazy(() => import('./VisionTools'));
const StudioAiCopilotDrawer = React.lazy(() => import('./StudioAiCopilotDrawer'));
const MerchantAiGrowthHub = React.lazy(() => import('./MerchantAiGrowthHub'));
const PlatformAiAssistant = React.lazy(() => import('./PlatformAiAssistant'));
const StoreConcierge = React.lazy(() => import('./StoreConcierge'));
const AdminAiOpsPanel = React.lazy(() => import('./AdminAiOpsPanel'));
const TemplateRecommendationsBanner = React.lazy(() => import('./TemplateRecommendationsBanner'));

const btn = 'inline-flex min-h-11 items-center justify-center rounded-full bg-[#EA580C] px-4 py-2 text-sm font-black text-white shadow-sm transition hover:bg-[#C2410C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]';
const ghost = 'inline-flex min-h-11 items-center justify-center rounded-full border-2 border-current px-4 py-2 text-sm font-black';
const fallback = <div className="p-4 text-sm font-bold" role="status">جاري تجهيز المساعد…</div>;

export function StudioAiSurface({ config, isSpecial, onConfig, variant = 'full', triggerClassName }: {
  config: CustomStoreConfig; isSpecial?: boolean;
  onConfig: (next: CustomStoreConfig) => void;
  /**
   * Studio-chrome placement (2026-12-23): the top bar carries ONLY the
   * compact «مساعد AI» pill (`variant="assistant"` — one nowrap pill,
   * never the old two long buttons that crushed the mobile bar); the
   * image tools live inside the «صور المتجر» accordion
   * (`variant="vision"`). `full` keeps the legacy pair for any other
   * host. Functionality is identical — same drawer, same VisionTools.
   */
  variant?: 'full' | 'assistant' | 'vision';
  /** Host pill styling for the assistant trigger (Studio top bar). */
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [vision, setVision] = useState(false);
  return <>
    {variant !== 'vision' && (
      <button
        type="button"
        data-studio-ai-trigger
        className={triggerClassName ?? btn}
        onClick={() => setOpen(true)}
        aria-label="مساعد الاستوديو الذكي"
        title="مساعد الاستوديو الذكي"
      >
        <span aria-hidden="true">✦</span>
        <span className="whitespace-nowrap">{variant === 'assistant' ? 'مساعد AI' : 'مساعد الاستوديو الذكي'}</span>
      </button>
    )}
    {variant !== 'assistant' && (
      <button type="button" data-studio-vision-trigger className={`${ghost} w-full whitespace-nowrap`} onClick={() => setVision((v) => !v)}>أدوات الصور الذكية</button>
    )}
    {vision && <div
      className="fixed inset-x-2 z-[90] max-h-[calc(100dvh-16px)] overflow-auto rounded-3xl bg-white p-3 shadow-2xl dark:bg-[#141517] sm:inset-x-auto sm:end-2 sm:w-[520px] sm:max-w-[calc(100vw-16px)]"
      style={{ bottom: 'max(8px, env(safe-area-inset-bottom))' }}
    >
      <button type="button" className={ghost} onClick={() => setVision(false)}>إغلاق</button>
      <Suspense fallback={fallback}><VisionTools storeName={config.storeName} niche={config.niche} categories={config.categories}
        onApplyLogoDna={(dna, image) => onConfig({ ...config, accentColor: dna.accentColor ?? config.accentColor, fontFamily: dna.fontFamily ?? config.fontFamily, tagline: dna.taglineAr ?? config.tagline, images: { ...config.images, logo: image.dataUrl } })}
        onFillProduct={(draft, image) => onConfig({ ...config, categories: config.categories.includes(draft.category) ? config.categories : [...config.categories, draft.category].slice(0, 12), products: [{ id: `ai-${Date.now()}`, name: draft.name, price: draft.price ?? 0, category: draft.category, description: draft.description, imageUrl: image.dataUrl, sizes: draft.sizes, tag: draft.tag } as CustomProduct, ...config.products] })}
      /></Suspense></div>}
    {open && <Suspense fallback={fallback}><StudioAiCopilotDrawer open={open} onClose={() => setOpen(false)} config={config} isSpecial={isSpecial}
      onApplyActions={(_actions, meta) => { if (meta.nextConfig) onConfig(meta.nextConfig); }}
      onRestoreSnapshot={(snapshot) => { if (snapshot && typeof snapshot === 'object') onConfig(snapshot as CustomStoreConfig); }}
    /></Suspense>}
  </>;
}

export function PortalAiSurface({ authToken, storeSlug, storeName, niche, planTier, config, onSaveConfig }: {
  authToken?: string | null; storeSlug: string; storeName: string; niche?: string;
  planTier?: string; config: CustomStoreConfig;
  onSaveConfig: (patch: Partial<CustomStoreConfig>) => Promise<boolean> | boolean;
}) {
  const [open, setOpen] = useState(false);
  const isPro = planTier === 'pro' || planTier === 'custom';
  const enabled = config.aiConcierge?.enabled === true;
  return <section className="space-y-3 rounded-3xl border-2 border-[#EA580C]/50 bg-white p-4 dark:bg-[#1C1C1C]" data-ai-growth>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-black">مساعد النمو الذكي</h3><p className="text-xs font-bold opacity-70">فحص تحويل، إعلانات، ردود واتساب، وتسعير — من غير حفظ تلقائي.</p></div>
      <button type="button" className={btn} onClick={() => setOpen((v) => !v)}>{open ? 'إخفاء المساعد' : 'افتح المساعد'}</button>
    </div>
    <label className="flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-orange-50 px-3 py-2 text-sm font-black dark:bg-white/5">
      <span>تفعيل مساعد التسوق الذكي للعملاء {isPro ? '' : '(متاح في Pro)'}</span>
      <input type="checkbox" className="h-6 w-6 accent-[#EA580C]" disabled={!isPro} checked={enabled}
        onChange={(e) => void onSaveConfig({ aiConcierge: { enabled: e.target.checked } })} />
    </label>
    {open && <Suspense fallback={fallback}>
      <MerchantAiGrowthHub authToken={authToken} storeSlug={storeSlug} storeName={storeName} niche={niche}
        onApplyPricingSuggestion={(s) => { if (s.productId) void onSaveConfig({ products: config.products.map((p) => p.id === s.productId ? { ...p, originalPrice: p.originalPrice && p.originalPrice > s.suggestedPrice ? p.originalPrice : p.price, price: s.suggestedPrice } : p) }); }} />
      <VisionTools authToken={authToken} storeName={storeName} niche={niche} categories={config.categories}
        onFillProduct={(draft, image) => void onSaveConfig({ categories: config.categories.includes(draft.category) ? config.categories : [...config.categories, draft.category], products: [{ id: `ai-${Date.now()}`, name: draft.name, price: draft.price ?? 0, category: draft.category, description: draft.description, imageUrl: image.dataUrl, sizes: draft.sizes, tag: draft.tag } as CustomProduct, ...config.products] })} />
    </Suspense>}
  </section>;
}

export function AdminAiSurface({ authToken }: { authToken?: string | null }) {
  return <Suspense fallback={fallback}><AdminAiOpsPanel authToken={authToken} /></Suspense>;
}

export function SupportAiSurface({ onHumanHandoff }: { onHumanHandoff: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={btn} onClick={() => setOpen(true)}>اسأل مساعد سكتش أوردر الفوري</button>
    {open && <Suspense fallback={fallback}><PlatformAiAssistant open={open} hideLauncher onOpenChange={setOpen}
      onHumanHandoff={() => { setOpen(false); onHumanHandoff(); }} /></Suspense>}
  </>;
}

export function StoreAiSurface({ enabled, planTier, storeName, storeSlug, products, currency, accentColor, onAddToCart }: {
  enabled?: boolean; planTier?: string; storeName: string; storeSlug: string;
  products: readonly CustomProduct[]; currency?: string; accentColor?: string;
  onAddToCart: (product: CustomProduct) => void;
}) {
  if (!enabled || (planTier !== 'pro' && planTier !== 'custom')) return null;
  return <Suspense fallback={null}><StoreConcierge storeName={storeName} storeSlug={storeSlug} products={products}
    currency={currency} accentColor={accentColor} onAddToCart={onAddToCart} /></Suspense>;
}

export function BrandAiSurface({ storeName, niche, brief, categories, onApplyLogoDna, onFillProduct, onPickTemplate }: {
  storeName?: string; niche?: string; brief?: string; categories?: readonly string[];
  onApplyLogoDna?: React.ComponentProps<typeof VisionTools>['onApplyLogoDna'];
  onFillProduct?: React.ComponentProps<typeof VisionTools>['onFillProduct'];
  onPickTemplate?: (templateId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { lang } = useLanguage();
  const en = lang === 'en';
  return <section className="space-y-3">
    <button type="button" className={btn} onClick={() => setOpen((v) => !v)}>{en ? 'Smart tools for images & template picks' : 'أدوات ذكية للصور وترشيح القوالب'}</button>
    {open && <Suspense fallback={<div className="p-4 text-sm font-bold" role="status">{en ? 'Preparing the assistant…' : 'جاري تجهيز المساعد…'}</div>}>
      <VisionTools storeName={storeName} niche={niche} categories={categories} onApplyLogoDna={onApplyLogoDna} onFillProduct={onFillProduct}
        onPickInspiration={(item) => { if (item.templateId) onPickTemplate?.(item.templateId); }} />
      {(brief || niche) && <TemplateRecommendationsBanner brief={brief} niche={niche} storeName={storeName}
        onPickTemplate={(item) => onPickTemplate?.(item.templateId)} />}
    </Suspense>}
  </section>;
}
