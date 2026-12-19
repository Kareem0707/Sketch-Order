// Sketch Order — Sketch AI surfaces barrel (2026-12-19).
//
// Lazy by construction: importing this file does NOT pull the
// components (or lib/aiClient) into the caller's chunk. Each surface
// is a React.lazy wrapper; render inside <Suspense> at the mount
// point, ideally only once the merchant/shopper asks for it.
// Types are re-exported for integration code (erased at build).

import { lazy } from 'react';

export const VisionTools = lazy(() => import('./VisionTools'));
export const StudioAiCopilotDrawer = lazy(() => import('./StudioAiCopilotDrawer'));
export const MerchantAiGrowthHub = lazy(() => import('./MerchantAiGrowthHub'));
export const PlatformAiAssistant = lazy(() => import('./PlatformAiAssistant'));
export const StoreConcierge = lazy(() => import('./StoreConcierge'));
export const AdminAiOpsPanel = lazy(() => import('./AdminAiOpsPanel'));
export const TemplateRecommendationsBanner = lazy(
  () => import('./TemplateRecommendationsBanner'),
);

export type {
  VisionToolsProps,
  LogoDna,
  VisionProductDraft,
  InspirationItem,
} from './VisionTools';
export type {
  StudioAiCopilotDrawerProps,
  StudioAiApplyMeta,
} from './StudioAiCopilotDrawer';
export type {
  MerchantAiGrowthHubProps,
  MerchantAiTask,
  MerchantAiResult,
  MerchantAiItem,
  MerchantAiCopyBlock,
  MerchantAiPricingSuggestion,
} from './MerchantAiGrowthHub';
export type {
  PlatformAiAssistantProps,
  PlatformAiTarget,
  PlatformAiHandoffContext,
} from './PlatformAiAssistant';
export type { StoreConciergeProps, StoreConciergePick } from './StoreConcierge';
export type {
  AdminAiOpsPanelProps,
  AdminAiConfig,
  AdminAiTelemetry,
  AdminAiFeatureTelemetry,
} from './AdminAiOpsPanel';
export type {
  TemplateRecommendationsBannerProps,
  TemplateRecommendation,
} from './TemplateRecommendationsBanner';
