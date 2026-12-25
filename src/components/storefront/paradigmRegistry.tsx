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
import type { CartItem, CustomProduct, TextHighlightRule } from '../../types';
import type { BundleResult } from '../templateFeatures';
import type { CodFields, CodOrder, CodSubmitResult } from './CodQuickOrder';
import type { StoreLanguage } from './storeLanguage';
import type { ParadigmFlag } from './paradigmFlag';
import { StoreBrandProvider } from './BrandLogoMark';
import {
  StoreContactProvider,
  type StoreContactInput,
} from '../../lib/storeContact';

export {
  PARADIGM_FLAG_ORDER,
  paradigmFlagFor,
  isParadigmFeatures,
  type ParadigmFlag,
} from './paradigmFlag';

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
  tagline?: string;
  /** Merchant logo (module 4): published via StoreBrandProvider
   *  so each paradigm/Special header renders it beside its name
   *  without geometry changes. */
  logoUrl?: string | null;
  showStoreNameWithLogo?: boolean;
  logoFrameStyle?: import('../../../config/logo-frame').LogoFrameStyleId;
  textHighlights?: TextHighlightRule[];
  onBackToHome?: () => void;
  /** Inferno only: mount language + pill sync + cover extraction. */
  initialLang?: StoreLanguage;
  onLangChange?: (lang: StoreLanguage) => void;
  firstFoldOnly?: boolean;
  isCover?: boolean;
  brandAdapted?: boolean;
  brandHeadline?: string;
  brandHeroLine1?: string;
  brandHeroLine2?: string;
  brandSubtitle?: string;
  brandHeroImage?: string;
  heroHeadline?: string;
  heroSubheadline?: string;
  heroCtaText?: string;
  heroImage?: string;
  /** M2: merchant's OWN WhatsApp/payment numbers (live store /
   *  Studio-entered). Omitted = demo: synthetic 01000000000
   *  display + WhatsApp intercept toast, never founder numbers. */
  storeContact?: StoreContactInput;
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
  monolithDrop: lazyParadigm(() => import('./MonolithDrop'), 'MonolithDrop'),
  atelierCouture: lazyParadigm(() => import('./AtelierCouture'), 'AtelierCouture'),
  strideKinetic: lazyParadigm(() => import('./StrideKinetic'), 'StrideKinetic'),
  nexusBlueprint: lazyParadigm(() => import('./NexusBlueprint'), 'NexusBlueprint'),
  aetherGlass: lazyParadigm(() => import('./AetherGlass'), 'AetherGlass'),
  chronoVault: lazyParadigm(() => import('./ChronoVault'), 'ChronoVault'),
  voidRaw: lazyParadigm(() => import('./VoidRaw'), 'VoidRaw'),
  kutlaStudio: lazyParadigm(() => import('./KutlaStudio'), 'KutlaStudio'),
  noiseStreet: lazyParadigm(() => import('./NoiseStreet'), 'NoiseStreet'),
};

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
    <StoreBrandProvider
      brand={{ logoUrl: props.logoUrl, showStoreNameWithLogo: props.showStoreNameWithLogo, logoFrameStyle: props.logoFrameStyle }}
    >
      <StoreContactProvider contact={props.storeContact}>
        <Suspense fallback={fallback}>
          <Component {...props} />
        </Suspense>
      </StoreContactProvider>
    </StoreBrandProvider>
  );
};

/** Inferno alone (cover extraction + interactive demo surfaces). */
export const LazyInfernoPizza: ParadigmComponent =
  PARADIGM_COMPONENTS.infernoPizza;

/** Monolith alone (cover extraction + interactive demo surfaces). */
export const LazyMonolithDrop: ParadigmComponent =
  PARADIGM_COMPONENTS.monolithDrop;

/** 2026-12-17 Special five (cover extraction + interactive demo). */
export const LazyAtelierCouture: ParadigmComponent = PARADIGM_COMPONENTS.atelierCouture;
export const LazyStrideKinetic: ParadigmComponent = PARADIGM_COMPONENTS.strideKinetic;
export const LazyNexusBlueprint: ParadigmComponent = PARADIGM_COMPONENTS.nexusBlueprint;
export const LazyAetherGlass: ParadigmComponent = PARADIGM_COMPONENTS.aetherGlass;
export const LazyChronoVault: ParadigmComponent = PARADIGM_COMPONENTS.chronoVault;

/** 2026-12-18 Special streetwear trio (cover + demo). */
export const LazyVoidRaw: ParadigmComponent = PARADIGM_COMPONENTS.voidRaw;
export const LazyKutlaStudio: ParadigmComponent = PARADIGM_COMPONENTS.kutlaStudio;
export const LazyNoiseStreet: ParadigmComponent = PARADIGM_COMPONENTS.noiseStreet;
