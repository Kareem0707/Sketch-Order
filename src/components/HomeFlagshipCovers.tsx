// Homepage flagship covers — RICH renderer (2026-12-23 visual restore).
//
// The home strip used to paint a generic lite stage (icon square +
// brand + hero photo + one tagline + اطلب الآن pill on desktop;
// bare-photo phone + generic المنتجات grid on mobile) that looked
// nothing like the bespoke Special covers on /templates. This module
// renders the EXACT same TemplateMarketplaceCard the gallery renders
// (desktop 16:10 browser chrome + scaled 1280 first fold with the
// template's polarity/fonts/bespoke paradigm layout; mobile dual
// staggered iPhones, right = complete hero headline/CTA first fold,
// left = template-styled Phone-2 sheet), fed with the same generated
// per-template galleryLite data the gallery passes as cardData —
// Brand Preview (name/logo/niche adaptation) therefore applies
// through templateCardTheme exactly as on /templates, and admin
// overrides restyle via the override registry the card reads.
//
// Bundle contract: ONLY the six home flagships are referenced (six
// explicit galleryLite imports — no import.meta.glob over the 153
// catalog, no studioData). This whole module is React.lazy from
// HomeTemplatesStrip and mounts only when the strip nears the
// viewport (IntersectionObserver, 400px rootMargin), so neither the
// entry chunk nor first home paint carries the card renderer.
import React, { useEffect } from 'react';
import '../platform.css';
import {
  NEW_TEMPLATE_IDS,
  TemplateMarketplaceCard,
  type TemplateCardData,
} from './templateCardComposition';
import type { PreviewMode } from './marketplaceControls';
import type { StudioTemplateMeta } from './studioData';
import { DraftingSheetReveal } from './motion/DraftingSheetReveal';
import { useTemplateOverrides } from '../lib/templateOverrides';
import { HOME_TEMPLATE_COUNT_LITE } from './homeFlagshipsLite';
// The six home flagships ONLY, in home order (Inferno first).
import infernoData from './galleryLite/inferno';
import monolithData from './galleryLite/monolith';
import atelierData from './galleryLite/atelier';
import strideData from './galleryLite/stride';
import nexusData from './galleryLite/nexus';
import aetherData from './galleryLite/aether';

interface FlagshipCardData extends TemplateCardData {
  meta: StudioTemplateMeta;
}

// Generated galleryLite modules are untyped JSON-shaped defaults;
// the gallery loader casts them the same way (galleryLite.ts).
const FLAGSHIPS = [
  infernoData,
  monolithData,
  atelierData,
  strideData,
  nexusData,
  aetherData,
] as unknown as FlagshipCardData[];

export interface HomeFlagshipCoversProps {
  previewMode: PreviewMode;
  isDarkMode: boolean;
  isFavorite: (id: string) => boolean;
  onToggleFavorite: (id: string) => void;
  onPreview: (template: StudioTemplateMeta) => void;
  onUseTemplate: (template: StudioTemplateMeta) => void;
  /** Live visible-template count once overrides resolve (header pill). */
  onVisibleCount?: (count: number) => void;
}

export const HomeFlagshipCovers: React.FC<HomeFlagshipCoversProps> = ({
  previewMode,
  isDarkMode,
  isFavorite,
  onToggleFavorite,
  onPreview,
  onUseTemplate,
  onVisibleCount,
}) => {
  // Subscribing re-renders the cards when the override registry
  // loads/changes (the card reads getTemplateOverride per render);
  // ensureLoaded() inside also kicks the cloud fetch, exactly like
  // the full strip did — no catalog needed for restyles.
  const overrides = useTemplateOverrides();
  useEffect(() => {
    if (!onVisibleCount) return;
    let hidden = 0;
    overrides.forEach((o) => {
      if (o.isVisible === false) hidden += 1;
    });
    onVisibleCount(Math.max(0, HOME_TEMPLATE_COUNT_LITE - hidden));
  }, [overrides, onVisibleCount]);

  return (
    <>
      {FLAGSHIPS.map((data, coverIdx) => (
        <DraftingSheetReveal key={data.meta.id} mobileCardFocus mobileOnly>
          <div className="drafting-card-hover">
            <TemplateMarketplaceCard
              template={data.meta}
              cardData={data}
              previewMode={previewMode}
              isFavorite={isFavorite(data.meta.id)}
              isNew={NEW_TEMPLATE_IDS.has(data.meta.id)}
              isDarkMode={isDarkMode}
              coverIndex={coverIdx}
              onPreview={onPreview}
              onUseTemplate={onUseTemplate}
              onToggleFavorite={onToggleFavorite}
            />
          </div>
        </DraftingSheetReveal>
      ))}
    </>
  );
};
