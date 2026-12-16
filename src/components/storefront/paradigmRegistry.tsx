// BUN-01 (Pass A, 2026-12-16) — paradigm storefront lazy registry.
//
// The 22 paradigm templates + Inferno (~1.48MB of source) were
// statically imported by TenantLiveStore, FullPageStoreStudio and
// templateCardComposition, so EVERY store/home/templates visitor
// downloaded all 23 storefronts to render at most one (store chunk
// ~775KB gz, StorefrontFirstFold chunk 1.2MB raw). Each paradigm is
// now a React.lazy chunk loaded only when its template actually
// renders (live store, Studio preview, gallery cover, demo).
// Consumers resolve a feature flag -> component through here and
// render inside <Suspense> with a same-surface placeholder, so the
// cover/store geometry never jumps while the chunk streams in.
import React, { Suspense } from 'react';
import type { CartItem, CustomProduct } from '../../types';
import type { BundleResult } from '../templateFeatures';
import type { CodFields, CodOrder, CodSubmitResult } from './CodQuickOrder';
import type { StoreLanguage } from './storeLanguage';

/** Common paradigm props contract (identical across all 23). */
export interface ParadigmProps {
  products: CustomProduct[];
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  layout: 'desktop' | 'mobile';
  cart: CartItem[];
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void;
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveFromCart: (index: number) => void;
  bundleResult: BundleResult;
  cartSubtotal: number;
  shippingFee: number;
  grandTotal: number;
  freeShipThreshold?: number;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
  storeName: string;
  onBackToHome?: () => void;
  /** Inferno only: mount language + pill sync + cover extraction. */
  initialLang?: StoreLanguage;
  onLangChange?: (lang: StoreLanguage) => void;
  firstFoldOnly?: boolean;
  isCover?: boolean;
}

export type ParadigmComponent = React.LazyExoticComponent<
  React.ComponentType<ParadigmProps>
>;

const lazyParadigm = (
  load: () => Promise<Record<string, unknown>>,
  exportName: string,
): ParadigmComponent =>
  React.lazy(() =>
    load().then((m) => ({
      default: m[exportName] as React.ComponentType<ParadigmProps>,
    })),
  );

/** Feature flag (templateFeatures) -> lazy paradigm component. */
export const PARADIGM_COMPONENTS: Record<string, ParadigmComponent> = {
  accordionBlinds: lazyParadigm(() => import('./AtharBlinds'), 'AtharBlinds'),
  dualTrack: lazyParadigm(() => import('./DiyaDualTrack'), 'DiyaDualTrack'),
  galleryDock: lazyParadigm(() => import('./MadarGallery'), 'MadarGallery'),
  archiveTable: lazyParadigm(() => import('./NawahArchive'), 'NawahArchive'),
  studioOS: lazyParadigm(() => import('./PortOS'), 'PortOS'),
  studioOSLight: lazyParadigm(() => import('./MeterOS'), 'MeterOS'),
  spatialCanvas: lazyParadigm(() => import('./SafoCanvas'), 'SafoCanvas'),
  dispenserBox: lazyParadigm(() => import('./RashfaDispenser'), 'RashfaDispenser'),
  ritualConcierge: lazyParadigm(() => import('./NadaRitual'), 'NadaRitual'),
  proofStage: lazyParadigm(() => import('./HalProofStage'), 'HalProofStage'),
  runwayRail: lazyParadigm(() => import('./NaseejRunway'), 'NaseejRunway'),
  cardDeck: lazyParadigm(() => import('./ChromaDeck'), 'ChromaDeck'),
  lookbookSpread: lazyParadigm(() => import('./ArdLookbook'), 'ArdLookbook'),
  milestoneTrack: lazyParadigm(() => import('./NumoMilestones'), 'NumoMilestones'),
  stackTimeline: lazyParadigm(() => import('./VoltLabStack'), 'VoltLabStack'),
  bentoGrid: lazyParadigm(() => import('./MihwarBento'), 'MihwarBento'),
  broadsheet: lazyParadigm(() => import('./NasaqBroadsheet'), 'NasaqBroadsheet'),
  filmstrip: lazyParadigm(() => import('./KadrFilmstrip'), 'KadrFilmstrip'),
  luggageChapters: lazyParadigm(() => import('./SabkChapters'), 'SabkChapters'),
  vsDuel: lazyParadigm(() => import('./FariqDuel'), 'FariqDuel'),
  kineticRibbons: lazyParadigm(() => import('./RiwaqRibbons'), 'RiwaqRibbons'),
  monolithConfigurator: lazyParadigm(
    () => import('./SarhConfigurator'),
    'SarhConfigurator',
  ),
  infernoPizza: lazyParadigm(() => import('./InfernoPizza'), 'InfernoPizza'),
};

/**
 * Flag precedence, in the exact order the old sequential if-chains
 * ran (later matches overwrote earlier ones; Inferno last). Only
 * one flag is set per template in practice, but the order keeps
 * resolution byte-identical if data ever sets two.
 */
export const PARADIGM_FLAG_ORDER = [
  'accordionBlinds',
  'dualTrack',
  'galleryDock',
  'archiveTable',
  'studioOS',
  'studioOSLight',
  'spatialCanvas',
  'dispenserBox',
  'ritualConcierge',
  'proofStage',
  'runwayRail',
  'cardDeck',
  'lookbookSpread',
  'milestoneTrack',
  'stackTimeline',
  'bentoGrid',
  'broadsheet',
  'filmstrip',
  'luggageChapters',
  'vsDuel',
  'kineticRibbons',
  'monolithConfigurator',
  'infernoPizza',
] as const;

export type ParadigmFlag = (typeof PARADIGM_FLAG_ORDER)[number];

/** The paradigm flag a features object selects, or null (generic). */
export function paradigmFlagFor(
  features: Record<string, unknown> | null | undefined,
): ParadigmFlag | null {
  if (!features) return null;
  let flag: ParadigmFlag | null = null;
  for (const candidate of PARADIGM_FLAG_ORDER) {
    if (features[candidate]) flag = candidate;
  }
  return flag;
}

/** True when the features object selects any paradigm storefront. */
export function isParadigmFeatures(
  features: Record<string, unknown> | null | undefined,
): boolean {
  return paradigmFlagFor(features) !== null;
}

/**
 * Render the paradigm for `flag` (Rashfa fallback, matching the old
 * chains' `?? <RashfaDispenser/>`) inside Suspense. `fallback`
 * should paint the store surface colour so streaming the chunk
 * never flashes white / shifts layout.
 */
export const ParadigmStorefront: React.FC<{
  flag: ParadigmFlag | null;
  fallback?: React.ReactNode;
  props: ParadigmProps;
}> = ({ flag, fallback = null, props }) => {
  const Component =
    (flag ? PARADIGM_COMPONENTS[flag] : undefined) ??
    PARADIGM_COMPONENTS.dispenserBox;
  return (
    <Suspense fallback={fallback}>
      <Component {...props} />
    </Suspense>
  );
};

/** Inferno alone (cover extraction + interactive demo surfaces). */
export const LazyInfernoPizza: ParadigmComponent =
  PARADIGM_COMPONENTS.infernoPizza;
