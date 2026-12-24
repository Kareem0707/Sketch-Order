import { SITE_HOST } from '../config/siteUrl';
// Template showcase card compositions (2026-12-06, Tasks 1 + 2; axis-driven
// rework 2026-12-06, Item 3).
//
// Replaces the single hero + 2-thumbs mockup on the templates page with a
// miniature storefront driven by the template's REAL layout axes
// (resolveStoreLayout(null, template.id) — the same preset storeLayoutFor
// assigns, the same default the Studio preview and the bought live store
// use), so the card shows the exact structure the client receives —
// header + hero + categories + products + cart + footer, each in the
// preset's own variant — in both the desktop frame and the phone frame.
//
// Colours (Task 1): every card expresses its OWN template's palette —
// accentColor for the frame, name plate, badges and CTA surfaces; bgPage
// for the preview background; cardBg for inner surfaces; textColor for
// text on those surfaces. Light text is only ever placed on dark enough
// backgrounds (contrastTextOn); the site theme itself is untouched.
//
// Images: every product thumb renders the template's REAL demo product
// imageUrl (DEFAULT_PRODUCTS_MAP / buildFallbackProducts — the same source
// the live store uses); the hero alone keeps previewImage because it IS
// the cover. No hue-rotate fake variety: a mini storefront that used to
// show 6 <img> / 1 distinct src (Sketch modal) now shows one distinct src
// per product. Phone frame: a compact storefront at the frame's own width,
// no scaling (the 390px `transform: scale()` version never painted live —
// pure white on every card despite the content being in the DOM; reworked
// 2026-12-06 to mirror the desktop frame's proven `absolute inset-0`
// structure). Safe-area: card-mini-hosted phone content (MiniStorefront
// with the safeArea prop, checkout sheet, Phone 2 archetype sheets)
// starts with an 11.3cqw (~44px @390) spacer painted in the store's
// bgPage, so the 9:41 status bar + notch overlay empty space and the
// store header never sits under the notch (the frame itself is
// theme-agnostic, so the theme-aware children own the spacer's colour).
// The modal does NOT get the
// spacer: its RealisticIPhone13Frame already owns a dedicated 44px
// status-bar row.
// Phone 2 (gallery left phone): no longer a cloned checkout sheet — one
// of 8 archetype screens (editorial / bento / filmstrip / vs / vault /
// monolith / botanical / cinematic), picked by signature paradigm, then
// paradigm core lists, then layout family; the checkout sheet survives
// only as the unreachable fallback. Sizing is container-driven: the mini
// storefront root is a @container and `sm:` viewport breakpoints inside
// it became @[40rem] container queries, so a 390px phone renders the
// same at a 1440 viewport as at a 390 viewport.
// Product names / prices / categories come from the template's real demo
// products (DEFAULT_PRODUCTS_MAP, same source the live store uses) with
// buildFallbackProducts for templates without an entry. No live preview
// scaling, no new libraries; hover motion is transform-only and disabled
// under prefers-reduced-motion.

import React, { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ensureGoogleFontsLoaded, storeThemeVars } from '../utils/dynamic-fonts';
import {
  ArrowLeft,
  ArrowUpLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Heart,
  House,
  LayoutGrid,
  Lock,
  Mail,
  Menu,
  MessageCircle,
  Phone,
  RefreshCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Timer,
  Truck,
  User,
  X,
  Zap,
} from 'lucide-react';
import type { StudioTemplateMeta } from './studioData';
// Phase 1.6 catalog-lite: this composition must NOT import the
// 144-template catalog (studioData) — the templates gallery loads
// each card's data from ./galleryLite/<id>.ts and passes it in as
// TemplateCardData; hosts that already carry the catalog (modal /
// demo / admin / home strip / studio) register it once via
// catalogCardData.ts. Layout/design-world resolution uses the
// lite equivalents studioData itself wraps (storeLayoutLite +
// design-worlds), so covers resolve byte-identically.
import {
  layoutFamilyForPreset,
  layoutPresetById,
  resolveStoreLayoutLite,
  storeLayoutForLite,
  type StoreLayout,
} from './storeLayoutLite';
import { templateDisplayName } from './studioDataLite';
import {
  designWorldForTraits,
  type DesignWorldId,
} from '../config/design-worlds';
import { storeNicheForTemplate } from './storeCategories';
import type { PreviewMode } from './marketplaceControls';
import type { CustomProduct, LayoutAxes } from '../types';
import { useLanguage, type TFunction } from '../i18n';
import { tplBadge, tplDescription, tplTagline } from '../i18n/templateText';
import { headerPresetForAxis, StorefrontHeader } from './storefront/StorefrontHeader';
import { BrandLogoMark, StoreBrandProvider } from './storefront/BrandLogoMark';
import {
  bottomBarStyleForCart,
  StorefrontBottomBar,
  type BottomBarTab,
} from './storefront/BottomBarSystem';
import { FloatingStoreCart } from './storefront/FloatingStoreCart';
import { StorefrontCarousel } from './storefront/StorefrontCarousel';
import { StoreLanguagePill, StoreLanguageProvider, storeCurrencyLabel, storeT, useStoreLanguage, type StoreLanguage } from './storefront/storeLanguage';
import { CopyOverrideBoundary } from './storefront/CopyOverrideBoundary';
import { motion, useAnimationControls, useReducedMotion, type Variants } from 'motion/react';
import { demoCategoryMatches, scrollDemoTo, useDemoStore } from './storefront/DemoStoreContext';
import { Realistic3DIPhoneFrame } from './hardware/Realistic3DIPhoneFrame';
import { CoverImageSlotContext, SmartStoreImage, type SmartStoreImageProps } from './storefront/SmartStoreImage';
import { AutoFitStaticContext } from './storefront/AutoFitText';
import { CrossfadeStoreImage, ProductCardBadge, VariantSwatchRow, useVariantSelection } from './storefront/ProductVariantBits';
import { isSoldOut } from './storefront/productVariants';
import { SmartHeroBanner, type SmartHeroAlign, type SmartHeroScrim } from './storefront/SmartHeroBanner';
import { FEATURE_FLAGS } from '../config/feature-flags';
import { resolveStoreBackground } from '../config/store-background';
import { TemplateLikeButton } from './TemplateLikeButton';
import {
  applyOverrideToMeta,
  getTemplateOverride,
  type TemplateOverride,
} from '../lib/templateOverrides';
import { MotionEffectsRoot } from './storefront/MotionEffectsEngine';
import {
  BALANCED_MOTION_EFFECTS,
  type MotionEffectId,
} from '../config/motion-effects';
import { SketchSignatureFooter } from './footer/SketchSignatureFooter';
import { SketchBadge as PlatformBadge } from './ui/SketchBadge';
// Dual-tier templates (Phase 1): special templates (Inferno) carry a
// 'Special' pill instead of the catalog tier pill (see TierBadge).
import { isSpecialTemplate } from '../../config/template-tiers';
// Wave 5 (TPL-13): real paradigm components for verbatim covers.
// BUN-01: via the lazy registry — a gallery card downloads only its
// own paradigm chunk when its cover nears the viewport, never all 23.
import {
  LazyInfernoPizza,
  LazyMonolithDrop,
  LazyAtelierCouture,
  LazyStrideKinetic,
  LazyNexusBlueprint,
  LazyAetherGlass,
  LazyChronoVault,
  LazyVoidRaw,
  LazyKutlaStudio,
  LazyNoiseStreet,
  PARADIGM_COMPONENTS,
  type ParadigmComponent,
} from './storefront/paradigmRegistry';
import type { ParadigmFlag } from './storefront/paradigmFlag';
import { codShipping } from '../lib/codShipping';
import {
  DEMO_SYNTHETIC_NUMBER,
  DEMO_WHATSAPP_TOAST_AR,
  StoreContactProvider,
  resolveStoreContact,
} from '../lib/storeContact';
import { ScaledFirstFoldStage, StorefrontFirstFold } from './storefront/StorefrontFirstFold';
import {
  observeCoverIntersection,
  observeCoverResize,
} from './storefront/coverObservers';
import {
  heroArchetypeForTemplate,
  heroPolarityForTemplate,
} from '../lib/heroArchetypeLite';
import { displayFontForTemplate } from '../config/industry-architectures';
import type { CartItem } from '../types';
import {
  getBrandPreviewSnapshotLite as getBrandPreviewSnapshot,
  isBrandPreviewActiveLite as isBrandPreviewActive,
  mergePreviewProductsLite as mergePreviewProducts,
  adaptationOverridesLite,
  getBrandPreviewCacheEpoch,
  heroLinesForCopy,
  merchantBrandCopyField,
  nicheSuggestionCopyLite,
  nicheUrlsForTemplateLite,
  subscribeBrandPreviewLite,
} from '../lib/brandPreviewRegistry';
import {
  brandPreviewNicheRelation,
  HARDCODED_COPY_TEMPLATE_IDS,
  isBrandPreviewAdapted,
} from '../lib/brandPreviewNicheMatch';
import { ImageOverrideBoundary } from './storefront/ImageOverrideBoundary';
import { deriveActiveCategories } from '../lib/activeCategories';
import { variantPolicyFor, sanitizeCartSize } from '../utils/variantPolicy';
import { archetypeFamilyForTemplate, widgetCopyOverrides } from '../lib/brandPreviewPlan';

// ---------------------------------------------------------------------------
// Cover-mini image context (Module 2 blur fix, 2026-12-15).
//
// The dual-phone cover (TemplateMobileStage) renders its mini screens
// NATIVELY at the phone's own ~130-180px width (cqw + compact integer
// typography) — there is no 390px DOM downscaled by a fractional
// transform:scale() anywhere in the mobile cover, and none may be
// reintroduced: fractional rasterisation is what made cover text soft.
// Inside that stage every image is forced onto the 'cover-mini' slot
// (fixed w=600, >3x retina at cover size) so the browser can never
// pick a 400w candidate and upscale it on a DPR-3 phone. Outside the
// stage (desktop 16:10 scaled canvas, preview modal, demo route,
// collage) the context is false and each call site keeps its own slot
// byte-identically.
// ---------------------------------------------------------------------------
// Cover slot forcing now lives in SmartStoreImage itself
// (CoverImageSlotContext) so paradigm/Special heroes rendered
// directly inside a cover are forced too, not just CoverSmartImage
// call sites. This alias keeps existing call sites unchanged.
const CoverSmartImage: React.FC<SmartStoreImageProps> = (props) => (
  <SmartStoreImage {...props} />
);

// ---------------------------------------------------------------------------
// Colour helpers — moved to src/utils/theme-contrast.ts (Module 3,
// 2026-12-14) so deriveSafePalette is the single contrast source of
// truth; re-exported here so existing importers keep working.
// ---------------------------------------------------------------------------

export {
  contrastRatio,
  contrastTextOn,
  deriveSafePalette,
  ensureContrast,
  hexLuminance,
  withAlpha,
} from '../utils/theme-contrast';
export type { SafePalette } from '../utils/theme-contrast';
import { deriveSafePalette, withAlpha, type SafePalette } from '../utils/theme-contrast';

// ---------------------------------------------------------------------------
// Per-template card theme (Task 1 palette + Task 2 family + demo content)
// ---------------------------------------------------------------------------

export interface TemplateCardTheme {
  template: StudioTemplateMeta;
  family: StoreLayout;
  /** The template's REAL layout axes (the preset storeLayoutFor assigns). */
  axes: LayoutAxes;
  accent: string;
  bgPage: string;
  /** True when the page background is dark (drives phone status-bar + stage tint). */
  dark: boolean;
  cardBg: string;
  textColor: string;
  /** Contrast text for surfaces painted with `accent`. */
  onAccent: string;
  /** Module 5: accent walked until onAccent clears 7:1 on it (CTA/chip bg). */
  accentStrong: string;
  /** Module 5: textColor walked to 7:1 on cardBg / bgPage. */
  coverText: string;
  coverTextOnPage: string;
  /** Module 5: accent walked to 7:1 on cardBg (prices / links). */
  priceColor: string;
  /** Module 3: full derived safe palette (see theme-contrast.ts). */
  palette: SafePalette;
  /** Secondary text >= 4.5:1 on cardBg + bgPage (no opacity-muted). */
  muted: string;
  /** Accent as text >= 4.5:1 on cardBg + bgPage (active nav/links). */
  accentText: string;
  /** Card delineation border >= 1.5:1 on cardBg + bgPage. */
  border: string;
  /** Interactive/active boundary >= 3:1 on cardBg + bgPage. */
  borderStrong: string;
  storeName: string;
  previewImage: string;
  /** Real demo products (≥3: map entry or buildFallbackProducts). */
  products: CustomProduct[];
  /** Real categories without the 'الكل' catch-all (≥1). */
  categories: string[];
  /** Catalog niche (TEMPLATE_NICHES_MAP value), when known. */
  niche?: string;
  /** Catalog tagline (TEMPLATE_TAGLINES_MAP value), when known. */
  tagline?: string;
  /** Paradigm flag from the template's features, when known. */
  paradigmFlag: ParadigmFlag | null;
  /** Design DNA world (meta stamp, else derived — designWorldOf). */
  designWorld: DesignWorldId;
  /** Brand-preview («جرّب بيانات متجرك») merchant overrides; absent
   *  when preview inactive — every default renders unchanged. */
  logoUrl?: string;
  /** False = logo-only branding (hide name beside logo). */
  showStoreNameWithLogo?: boolean;
  /** Off-niche Brand Preview adaptation is running on this card
   *  («مُكيّف لمجالك» badge). Absent/false = native or same-niche. */
  brandAdapted?: boolean;
  /** Merchant niche when adapted — variant policy must judge
   *  products by THIS niche, not the template's native one
   *  (food portions on a fashion template, never M/L/XL). */
  brandNiche?: string;
  whatsappNumber?: string;
  announcementText?: string;
  locationText?: string;
  workingHours?: string;
  socialLinks?: { instagram?: string; facebook?: string; tiktok?: string };
  brandImageOverrides?: Record<string, string>;
  /** Native hardcoded copy -> niche variant (adapted surfaces). */
  brandCopyOverrides?: Record<string, string>;
  /** Adapted hero fields: coverHeroProps must never fall back to
   *  native eo.heroLine/categoryBadge/description when adapted. */
  brandHeadline?: string;
  /** Dedicated Special hero lines (preview heroLine1/2 or copy
   *  variant) — hero display lines read these, never categories. */
  brandHeroLine1?: string;
  brandHeroLine2?: string;
  /** Niche-identity cache epoch at theme build (switch invalidation). */
  brandCacheEpoch?: number;
  brandEyebrow?: string;
  brandSubtitle?: string;
  brandCta?: string;
  /** Planner announcement (Special plan / archetype variant). */
  brandAnnouncement?: string;
  /** Planner widget copy keyed by widget id (Special plans). */
  brandWidgetCopy?: Record<string, string>;
  /** Custom niche pill («ملابس شبابي ستريت وير») for card footer. */
  brandCustomNichePill?: string;
}

/**
 * Per-template card data the catalog maps used to supply inline
 * (Phase 1.6). The gallery passes the generated galleryLite data;
 * catalog-carrying hosts register a provider (catalogCardData.ts)
 * so their existing templateCardTheme(template) calls resolve the
 * exact same products/categories/niche/tagline/flag as before.
 */
export interface TemplateCardData {
  products: CustomProduct[];
  categories?: string[] | null;
  niche?: string | null;
  tagline?: string | null;
  paradigmFlag?: ParadigmFlag | null;
}

type CatalogCardDataProvider = (
  template: StudioTemplateMeta,
) => TemplateCardData | undefined;

let catalogCardDataProvider: CatalogCardDataProvider | null = null;

/** Register the catalog-backed card-data provider (idempotent). */
export function registerCatalogCardDataProvider(
  provider: CatalogCardDataProvider,
): void {
  catalogCardDataProvider = provider;
}

/** Resolve everything a showcase card needs from the template meta alone.
 *  M6: a published Master Template Editor override (admin_template_
 *  overrides / local fallback) merges here — the single choke point for
 *  the card cover, home strip and live preview modal. An explicit
 *  `override` argument lets the admin editor preview an unpublished
 *  draft; public callers omit it and read the registry. With no
 *  override the result is byte-identical to the pre-M6 theme. */
function computeTemplateCardTheme(
  templateIn: StudioTemplateMeta,
  override: TemplateOverride | undefined,
  data?: TemplateCardData,
): TemplateCardTheme {
  const cfg = override?.layoutConfig;
  let template = applyOverrideToMeta(templateIn, override);
  // studioData.storeLayoutFor/resolveStoreLayout are exactly these
  // lite calls with the catalog meta's category (see studioData.ts).
  const presetId =
    cfg?.layoutPreset ?? storeLayoutForLite(template.id, template.category);
  const family = layoutFamilyForPreset(presetId);
  const axes = cfg?.layoutPreset || cfg?.layoutOverrides
    ? {
        ...(layoutPresetById(presetId)?.axes ??
          resolveStoreLayoutLite(null, template.id, template.category)),
        ...(cfg?.layoutOverrides ?? {}),
      }
    : resolveStoreLayoutLite(null, template.id, template.category);
  const cardData = data ?? catalogCardDataProvider?.(template);
  let products = cfg?.products ?? cardData?.products ?? [];
  let rawCats = cfg?.categories ?? cardData?.categories ?? [template.categoryBadge];
  // Universal Brand Preview: merchant data merges at this single
  // choke point (covers, home strip, live preview, demo, Specials).
  // Admin draft overrides skip it. Accent/font only when explicitly
  // chosen — otherwise each template keeps its own palette/font.
  const bp = override ? null : getBrandPreviewSnapshot();
  const bpActive = bp !== null && isBrandPreviewActive(bp);
  let bpStoreName: string | undefined;
  let bpTagline: string | undefined;
  let bpPreviewImage: string | undefined;
  let bpExtras: Partial<TemplateCardTheme> = {};
  if (bpActive && bp) {
    const d = bp.data;
    const clean = (v?: string) => (v?.trim() ? v.trim() : undefined);
    bpStoreName = clean(d.storeName);
    // Module 1 relation: native niche (catalog/gallery niche +
    // meta category + id overrides) vs merchant niche. Same/none
    // preserve native photos/copy (explicit merchant fields, logo
    // and uploads still apply); off adapts fully + badge.
    const relation = brandPreviewNicheRelation(
      d.niche,
      template.id,
      cardData?.niche,
      template.category,
    );
    const adapted = isBrandPreviewAdapted(relation, d.nicheMatchImages);
    const archetypeFamily = archetypeFamilyForTemplate({
      templateId: template.id,
      layoutFamily: family,
      heroAxis: axes.hero,
      productsAxis: axes.products,
      niche: d.niche,
    });
    const suggestionCopy = nicheSuggestionCopyLite(
      d, relation, template.id, archetypeFamily,
    );
    // Planner plan copy is merchant-specific and renders even
    // same-niche; bank/adaptation copy stays adapted-only.
    const copyActive = adapted || Boolean(suggestionCopy?.planSource);
    // Merchant-authored copy stamps every template (it IS the
    // merchant's brand line); flat ai_auto copy must not — it is
    // one global suggestion and repeating it erased each
    // template's native headline (same-niche) / seeded variant
    // (adapted). See merchantBrandCopyField.
    const merchantHero = merchantBrandCopyField(d, 'heroTitle');
    const merchantDescription = merchantBrandCopyField(d, 'description');
    const merchantAnnouncement = merchantBrandCopyField(d, 'announcementBar');
    bpTagline =
      merchantHero ||
      merchantDescription ||
      (copyActive ? suggestionCopy?.description : undefined);
    // Per-template niche slice (seeded on template.id): covers/home/
    // demo must not all show the brand-seeded derived hero/secondary.
    const nicheUrls = nicheUrlsForTemplateLite(template.id, d, bp.urls, relation);
    const heroUrl = nicheUrls.hero;
    const secondaryUrl = nicheUrls.secondary;
    bpPreviewImage = heroUrl;
    const headline =
      merchantHero ||
      merchantDescription ||
      (copyActive ? suggestionCopy?.heroTitle : undefined);
    const heroLines = heroLinesForCopy(headline, {
      heroLine1:
        merchantBrandCopyField(d, 'heroLine1') ?? suggestionCopy?.heroLine1,
      heroLine2:
        merchantBrandCopyField(d, 'heroLine2') ?? suggestionCopy?.heroLine2,
    });
    // Locked Special templates keep their own typography: the
    // merchant font never applies to a Special preview (accent and
    // copy/images still carry — those are the editable slots).
    const merchantFont = isSpecialTemplate(template.id)
      ? undefined
      : clean(d.fontFamily);
    // Adapted meta scrub: every native meta slot a renderer can
    // read (categoryBadge/tag/eo heroLine+CTA+marquee) carries the
    // merchant niche, so no off-niche/admin text survives in any
    // eyebrow, chip, announcement or CTA slot.
    // Category badge legitimately carries a category; the tag /
    // eyebrow slots carry the copy variant's eyebrow — categories
    // must not splice into hero/eyebrow lines.
    const adaptedCategoryBadge = adapted
      ? d.categories?.find((c) => c.trim()) || suggestionCopy?.categories[0]
      : undefined;
    const adaptedEyebrow = adapted
      ? d.customNiche?.pillAr || suggestionCopy?.eyebrow || headline
      : undefined;
    const mergedTemplate: StudioTemplateMeta = {
      ...template,
      ...(headline ? { description: headline } : {}),
      ...(heroUrl ? { previewImage: heroUrl } : {}),
      ...(clean(d.accentColor) ? { accentColor: clean(d.accentColor)! } : {}),
      ...(merchantFont ? { fontFamily: merchantFont } : {}),
      ...(merchantAnnouncement || suggestionCopy?.announcement
        ? { tag: merchantAnnouncement || suggestionCopy!.announcement! }
        : adaptedEyebrow
          ? { tag: adaptedEyebrow }
          : {}),
      ...(adaptedCategoryBadge
        ? { categoryBadge: adaptedCategoryBadge }
        : {}),
      ...(adapted && template.eo
        ? {
            eo: {
              ...template.eo,
              heroLine: headline,
              buyCtaLabel:
                suggestionCopy?.widgetCopy?.['hero-cta'] ||
                suggestionCopy?.cta ||
                'تسوق دلوقتي',
              marqueeText:
                merchantAnnouncement ||
                suggestionCopy?.widgetCopy?.['ticker-marquee'] ||
                suggestionCopy?.announcement ||
                headline,
            },
          }
        : {}),
    };
    // Rebind the local template reference via Object.assign on a copy
    // is avoided: palette/storeName below read mergedTemplate fields
    // through the bp* vars; renderers reading theme.template get the
    // merged meta because we return it.
    template = mergedTemplate;
    // Secondary-image target is chosen from the TEMPLATE's products
    // BEFORE the merchant merge, and never an image a merchant
    // product ended up showing — otherwise the secondary override
    // clobbers the merchant's own first product photo.
    const templateProductsPreMerge = products;
    const nativeCategoriesPreMerge = [...rawCats];
    products = mergePreviewProducts(products, d, bp.urls.products, heroUrl || template.previewImage, template.id, relation);
    if (d.categories && d.categories.length > 0) {
      const mine = d.categories.slice(0, 4);
      // Off-niche: merchant categories REPLACE native ones (full
      // transform). Same/none keep the merchant's merge choice.
      rawCats =
        adapted || d.mergeCategories === false
          ? mine
          : [
              ...mine,
              ...rawCats.filter(
                (c) => !mine.some((m) => m.toLowerCase() === c.toLowerCase()),
              ),
            ].slice(0, 8);
    } else if (adapted && suggestionCopy && suggestionCopy.categories.length > 0) {
      rawCats = suggestionCopy.categories;
    }
    const overridesMap: Record<string, string> = {};
    if (heroUrl) overridesMap[templateIn.previewImage] = heroUrl;
    if (secondaryUrl) {
      const merchantProductImages = new Set(
        products
          .filter((p) => p.id.startsWith('brand-preview-'))
          .map((p) => p.imageUrl),
      );
      const secondaryOriginal = templateProductsPreMerge.find(
        (p) =>
          p.imageUrl &&
          p.imageUrl !== templateIn.previewImage &&
          !merchantProductImages.has(p.imageUrl),
      )?.imageUrl;
      if (secondaryOriginal) overridesMap[secondaryOriginal] = secondaryUrl;
    }
    if (adapted && nicheUrls.products.length > 0) {
      // Paradigm/Special components hardcode native product photos;
      // map every distinct native product image onto the niche
      // slice (cycling) so the whole surface adapts, not just
      // hero/secondary. Merchant product images are never keys.
      const merchantImages = new Set(
        products
          .filter((prod) => prod.id.startsWith('brand-preview-'))
          .map((prod) => prod.imageUrl),
      );
      let slot = 0;
      for (const prod of templateProductsPreMerge) {
        const original = prod.imageUrl;
        if (!original || merchantImages.has(original) || overridesMap[original]) {
          continue;
        }
        overridesMap[original] =
          nicheUrls.products[slot % nicheUrls.products.length] as string;
        slot += 1;
      }
    }
    // Real adaptation overrides (2026-12-19): native hardcoded
    // copy/photos -> niche variants. Badge is honest: it renders
    // only when overrides actually exist (engine loaded + adapted).
    // Tabs/categories from the actual merged products (preferred:
    // merchant/suggestion order) — never an orphaned native list.
    rawCats = deriveActiveCategories(products, {
      preferredOrder: rawCats,
    }).tabs;
    const adaptation = adapted
      ? adaptationOverridesLite(template.id, d, relation, {
          forceAll: HARDCODED_COPY_TEMPLATE_IDS.has(template.id),
          categories: rawCats.filter((c) => c !== 'الكل'),
          nativeCategories: nativeCategoriesPreMerge,
          heroLine1: heroLines.heroLine1,
          heroLine2: heroLines.heroLine2,
          imageTargets: [heroUrl],
          // Card/demo surfaces are Arabic-first and merchant niche
          // copy is Arabic: English native hero/subtitle maps to
          // Arabic niche copy (no English leak, Task A). Studio/Buy
          // merge passes config.storeLanguage instead.
          lang: 'ar',
          familyId: archetypeFamily,
        })
      : null;
    if (adaptation) {
      for (const [from, to] of Object.entries(adaptation.images)) {
        if (!overridesMap[from]) overridesMap[from] = to;
      }
    }
    bpExtras = {
      logoUrl: bp.urls.logo,
      showStoreNameWithLogo: d.showStoreNameWithLogo,
      brandAdapted: Boolean(adaptation),
      brandNiche: adapted ? d.niche : undefined,
      brandCopyOverrides: copyActive
        ? {
            ...(adaptation?.copy ?? {}),
            ...widgetCopyOverrides(suggestionCopy?.widgetCopy),
          }
        : adaptation?.copy,
      brandHeadline: copyActive ? headline : undefined,
      brandHeroLine1: copyActive ? heroLines.heroLine1 : undefined,
      brandHeroLine2: copyActive ? heroLines.heroLine2 : undefined,
      brandCacheEpoch: getBrandPreviewCacheEpoch(),
      brandEyebrow: copyActive
        ? d.customNiche?.pillAr || suggestionCopy?.eyebrow || headline
        : undefined,
      brandSubtitle: copyActive ? bpTagline : undefined,
      brandCta: copyActive
        ? suggestionCopy?.widgetCopy?.['hero-cta'] ||
          suggestionCopy?.cta ||
          'تسوق دلوقتي'
        : undefined,
      brandAnnouncement: copyActive
        ? merchantAnnouncement ||
          suggestionCopy?.announcement ||
          suggestionCopy?.widgetCopy?.['announcement-bar'] ||
          suggestionCopy?.widgetCopy?.['ticker-marquee']
        : undefined,
      brandWidgetCopy: copyActive ? suggestionCopy?.widgetCopy : undefined,
      brandCustomNichePill: d.customNiche?.pillAr || undefined,
      whatsappNumber: clean(d.whatsappPhone),
      announcementText:
        merchantAnnouncement ||
        (copyActive ? suggestionCopy?.announcement : undefined),
      locationText: clean(d.locationText),
      workingHours: clean(d.workingHours),
      socialLinks: {
        instagram: clean(d.instagramUrl),
        facebook: clean(d.facebookUrl),
        tiktok: clean(d.tiktokUrl),
      },
      brandImageOverrides: Object.keys(overridesMap).length ? overridesMap : undefined,
    };
  }
  const categories = rawCats.filter((c) => c !== 'الكل');
  const palette = deriveSafePalette({
    accent: template.accentColor,
    bgPage: template.bgPage,
    cardBg: template.cardBg,
    textColor: template.textColor,
  });
  return {
    template,
    family,
    axes,
    accent: template.accentColor,
    bgPage: template.bgPage,
    dark: palette.dark,
    cardBg: template.cardBg,
    textColor: template.textColor,
    onAccent: palette.accentInk,
    accentStrong: palette.accentStrong,
    coverText: palette.textOnCard,
    coverTextOnPage: palette.textOnPage,
    priceColor: palette.priceColor,
    palette,
    muted: palette.muted,
    accentText: palette.accentText,
    border: palette.border,
    borderStrong: palette.borderStrong,
    // #12: the mockup store header shows the template's one-word English
    // display name, never the Arabic meta.name.
    storeName: bpStoreName ?? templateDisplayName(template.nameEn),
    previewImage: bpPreviewImage ?? template.previewImage,
    products,
    categories: categories.length > 0 ? categories : [template.categoryBadge],
    niche: cardData?.niche ?? undefined,
    tagline: bpTagline ?? cardData?.tagline ?? undefined,
    paradigmFlag: cardData?.paradigmFlag ?? null,
    designWorld: template.designWorld ?? designWorldForTraits(template),
    ...bpExtras,
  };
}

// Memoised theme (child C perf): templateCardTheme is the
// applyGlobalBrandPreview choke point and was recomputed by the
// card AND its stage (and again on every page re-render) — niche
// relation, suggestion copy, product merge, adaptation overrides
// and palette derivation per call. Identity-keyed cache: template
// object + override object (+ explicit-vs-registry mode, since an
// explicit admin draft skips brand preview) + card-data object,
// validated against the brand-preview snapshot object + cache
// epoch (engine/bank loads republish a new snapshot, so adapted
// copy/media can never go stale). Latest entry only per key, so
// memory stays bounded by mounted/catalog templates (WeakMaps).
const NO_OVERRIDE_KEY = {};
const NO_DATA_KEY = {};
interface ThemeCacheEntry {
  snapshot: unknown;
  epoch: number;
  theme: TemplateCardTheme;
}
const themeCache = new WeakMap<
  StudioTemplateMeta,
  Map<string, WeakMap<object, WeakMap<object, ThemeCacheEntry>>>
>();

export function templateCardTheme(
  templateIn: StudioTemplateMeta,
  overrideArg?: TemplateOverride,
  data?: TemplateCardData,
): TemplateCardTheme {
  const explicitOverride = overrideArg !== undefined;
  const override = explicitOverride
    ? overrideArg
    : getTemplateOverride(templateIn.id);
  const snapshot = explicitOverride ? null : getBrandPreviewSnapshot();
  const epoch = explicitOverride ? -1 : getBrandPreviewCacheEpoch();
  let byMode = themeCache.get(templateIn);
  if (!byMode) {
    byMode = new Map();
    themeCache.set(templateIn, byMode);
  }
  const mode = explicitOverride ? 'explicit' : 'registry';
  let byOverride = byMode.get(mode);
  if (!byOverride) {
    byOverride = new WeakMap();
    byMode.set(mode, byOverride);
  }
  const overrideKey: object = override ?? NO_OVERRIDE_KEY;
  let byData = byOverride.get(overrideKey);
  if (!byData) {
    byData = new WeakMap();
    byOverride.set(overrideKey, byData);
  }
  const dataKey: object = data ?? NO_DATA_KEY;
  const hit = byData.get(dataKey);
  if (hit && hit.snapshot === snapshot && hit.epoch === epoch) {
    return hit.theme;
  }
  const theme = computeTemplateCardTheme(templateIn, override, data);
  byData.set(dataKey, { snapshot, epoch, theme });
  return theme;
}

// Module 5 niche audit: hero CTA names the template's OWN niche —
// never the generic 'تسوق الكولكشن' / 'كوليكشن شتوي' on an audio,
// cycling or modest store. eo.heroCollectionLabel wins when set;
// otherwise a per-template / per-badge Arabic label.
const HERO_CTA_BY_ID: Record<string, string> = {
  volt: 'تسوق الصوتيات', 'darb-bikes': 'تسوق الدراجات', 'pedalhub-bikes': 'تسوق الدراجات',
  'sitra-modest': 'تسوق العبايات', naseej: 'تسوق العبايات', 'skate-store': 'تسوق السكيت',
  codebase: 'تسوق الأدوات', 'codebase-dev': 'تسوق الأدوات', 'sketch-order': 'تصفح القوالب',
  madar: 'تسوق النظارات', 'watch-studio': 'تسوق الساعات', diya: 'تسوق الإضاءة',
  sarh: 'تسوق الماكينات', rashfa: 'تسوق القهوة والماتشا', 'roast-coffee': 'تسوق القهوة',
  'beanie-coffee': 'تسوق القهوة', 'wingtea-tea': 'تسوق الشاي', 'sushi-asian': 'اطلب السوشي',
  'shawarma-spot': 'اطلب الشاورما', 'oriental-sweets': 'تسوق الحلويات', 'juice-smoothie': 'اطلب العصائر',
  'burger-house': 'اطلب البرجر', inferno: 'اطلب البيتزا', 'protein-mart': 'تسوق المكملات', voltlab: 'تسوق المكملات',
  'flower-delivery': 'تسوق الباقات', 'nabta-plants': 'تسوق النباتات', 'plantly-plants': 'تسوق النباتات',
  kicks: 'تسوق السنيكرز', 'sneaker-soul': 'تسوق السنيكرز', 'stylish-shoes': 'تسوق الأحذية',
  'naseem-perfume': 'اكتشف العطور', athar: 'تسوق العطور', 'coldrose-perfume': 'تسوق العطور',
  sabk: 'تسوق الشنط', 'kiddo-fashion': 'تسوق أزياء الأطفال', 'baby-toys': 'تسوق الألعاب',
  'kids-toys-figma': 'تسوق الألعاب', numo: 'تسوق الألعاب', toystore: 'تسوق الألعاب',
  playzone: 'تسوق الجيمنج', 'playzone-gaming': 'تسوق الجيمنج', cinehome: 'تسوق السينما المنزلية',
  'faucet-fixtures': 'تسوق الخلاطات', 'ceramic-pottery': 'تسوق السيراميك',
  'booksaw-books': 'تصفح الكتب', daftar: 'تسوق القرطاسية', 'daftar-paper': 'تسوق القرطاسية',
  palette: 'تسوق أدوات الإبداع', 'palette-studio': 'تسوق أدوات الإبداع',
};
export function heroCtaLabelForTemplate(template: StudioTemplateMeta, lang: StoreLanguage = 'ar'): string {
  const eo = template.eo?.heroCollectionLabel;
  const label = HERO_CTA_BY_ID[template.id];
  if (eo && !/شتوي|الكولكشن/.test(eo)) {
    // EN store: translate the eo label via the dictionary; an eo label
    // with no EN entry falls through to the per-template/generic English
    // CTA below instead of leaking Arabic chrome into an English store.
    if (lang !== 'en') return eo;
    const translated = storeT('en')(eo);
    if (translated !== eo) return translated;
  }
  // EN storefront: dictionary label when known, else a generic English
  // CTA (never Arabic UI chrome in an English store; the category badge
  // is Arabic template content).
  if (lang === 'en') return label ? storeT('en')(label) : 'Shop the collection';
  return label ?? `تسوق ${template.categoryBadge}`;
}
export function heroCtaLabel(theme: TemplateCardTheme, lang: StoreLanguage = 'ar'): string {
  if (theme.brandAdapted) return theme.brandCta ?? 'تسوق دلوقتي';
  return heroCtaLabelForTemplate(theme.template, lang);
}

/**
 * Mobile-cover headline cap (staggered dual-phone covers): on the
 * gallery's right (home) phone the hero headline is at most 28
 * characters, enforced HERE in cover rendering — template descriptions
 * run 70–170 chars and, stacked over a 30px CTA in the flex text band,
 * they ate the whole hero min-height and collapsed the hero image band
 * to a ~2px sliver (measured headless 393px, 2026-12-14). Truncation is
 * at a word boundary and the ellipsis counts inside the cap, so the
 * rendered string is always ≤28 chars. Only the compact cover render
 * applies it (see MiniHero `coverCompact`); the desktop 16:10 stage,
 * the modal and the demo route keep the full description.
 */
export const COVER_HEADLINE_MAX = 28;
export function coverHeadline(text: string, max: number = COVER_HEADLINE_MAX): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if ([...clean].length <= max) return clean;
  const cut = [...clean].slice(0, max - 1).join('');
  const atWord = cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s—–\-،,.:؛]+$/u, '');
  return `${atWord || cut.trimEnd()}…`;
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

/** Price with store-language currency (ج.م / EGP). */
const StorePrice: React.FC<{ product: CustomProduct }> = ({ product }) => {
  const { st } = useStoreLanguage();
  return <>{product.price} {st('ج.م')}</>;
};

/** FIX4+5: bare currency token in store language (ج.م / EGP) — the
 *  hardcoded ج.م after compare prices / cart totals leaked into
 *  English store surfaces (demo/modal EN pill). */
const StoreCurrency: React.FC = () => {
  const { st } = useStoreLanguage();
  return <>{st('ج.م')}</>;
};

/**
 * Product thumb aspect (unified renderer, C1): locked to the product's
 * field, never a stretched fixed height. 4/5 for fashion / editorial /
 * furniture (and everything else by default); square for small hard
 * goods — watches / electronics / cosmetics.
 */
export function thumbAspect(theme: TemplateCardTheme): string {
  const cat = theme.template.category;
  if (cat === 'electronics' || cat === 'beauty' || theme.template.id.includes('watch')) {
    return 'aspect-square';
  }
  return 'aspect-[4/5]';
}

/**
 * Template display title — English one-word ONLY, everywhere, no
 * exceptions (Kareem 2026-12-12: "واسماء التيمبليت كلها تكون انجليزي
 * فقط"; this REVOKES the old bilingual "Arabic — English" footer
 * exception). The Arabic meta.name stays in the data as a hidden
 * search keyword only and is never rendered as a template name.
 * The nameAr parameter is kept so existing callers keep compiling;
 * it is deliberately ignored. Without a nameEn there is no English
 * name to show, so the title is empty rather than Arabic.
 */
export function formatTemplateDisplayTitle(_nameAr: string, nameEn?: string): string {
  return nameEn ? templateDisplayName(nameEn) : '';
}

/** Notch safe-area height: 32px on a 390px phone, in container units so
 * it scales with the phone (8.2cqw ≈ 32px @390, ~9px on a 115px card
 * phone — the notch itself is 5.64cqw tall, so this always clears it).
 * Matches the frame's 8.2cqw status overlay exactly: no dead band
 * between the status bar and the storefront header (fix 6). */
const SAFE_AREA_H = 'h-[8.2cqw]';

/** Module 1 desktop band (10-module upgrade, Worker C): at a >=64rem
 *  container (demo route / modal desktop / 1280 stage canvas) content
 *  bands constrain to max-w-[1280px] centred with px-10 gutters;
 *  full-bleed backgrounds on the root stay edge-to-edge. Card bands
 *  (hero frame, offer/trust strips) sit INSIDE the px-10 gutter, so
 *  they cap at 1200px with a calc width that keeps the gutter at
 *  narrower desktop containers. Below 64rem both are inert — phone
 *  renders are byte-identical. */
const DESKTOP_BAND = '@[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px]';
const DESKTOP_CARD_BAND =
  '@[64rem]:mx-auto @[64rem]:w-[calc(100%-5rem)] @[64rem]:max-w-[1200px]';

/** One-line CTA chip (anti-clutter law: buttons never wrap). Integer
 * compact typography (Module 2 blur fix): h-5 / text-[6px] on the
 * ~115-180px card phone, h-10 / text-[12px] at full phone width —
 * the old clamp(20px,10.3cqw,40px) / clamp(6px,2.2cqw,8px) resolved
 * to fractional sizes between the floors and rasterised soft.
 * `phone2` (Phone 2 sheets): the pinned bottom CTA, rounded-xl at
 * full phone width (Phase 3 density). */
const OneLineCta: React.FC<{
  theme: TemplateCardTheme;
  children: React.ReactNode;
  phone2?: boolean;
}> = ({ theme, children, phone2 }) => (
  <span
    className={`flex h-5 shrink-0 items-center justify-center truncate rounded-full px-1 text-[6px] font-black whitespace-nowrap @[22rem]:h-10 @[22rem]:px-3 @[22rem]:text-[12px] ${
      phone2 ? '@[22rem]:rounded-xl' : ''
    }`}
    style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
  >
    {children}
  </span>
);

// ---------------------------------------------------------------------------
// PHONE 2 ARCHETYPES (unified renderer, C1).
//
// The gallery's left phone used to render MiniCheckoutSheet for EVERY
// template — same structure, only products/prices/accent differed.
// It now renders one of 8 archetype screens, each with genuinely
// different structure, built from the template's REAL products, names,
// prices and theme vars. Mapping rule (in order):
//   1. signature paradigm (paradigms 1–4, one template each),
//   2. paradigm 5–8 core lists,
//   3. cinematic for cinehome + any dark-theme template (computed theme,
//      never the template name — all-store is named dark but computes
//      light bgPage #EAEDED, so it is NOT cinematic),
//   4. layout-family fallback.
// The checkout sheet survives only as the fallback when nothing matches
// — with the family fallback covering all 6 families that cannot happen.
// ---------------------------------------------------------------------------

export type Phone2Archetype =
  | 'editorial'
  | 'bento'
  | 'filmstrip'
  | 'vs'
  | 'vault'
  | 'monolith'
  | 'botanical'
  | 'cinematic'
  | 'checkout';

/** Paradigms 1–4: one signature template each. */
const SIGNATURE_ARCHETYPE: Record<string, Exclude<Phone2Archetype, 'checkout'>> = {
  nasaq: 'editorial',
  mihwar: 'bento',
  teko: 'bento', // bentoHero hero-only — still the bento paradigm
  kadr: 'filmstrip',
  fariq: 'vs',
};

/** Paradigm 5 — vault-drop: numbered sneaker/streetwear editions. */
const VAULT_IDS: ReadonlySet<string> = new Set([
  'kicks', 'sneaker-soul', 'stylish-shoes', 'volt-sport', 'ourfit-streetwear', 'cero', 'kode',
]);
/** Paradigm 6 — monolith-configurator: watches / furniture craft. */
const MONOLITH_IDS: ReadonlySet<string> = new Set(['sarh', 'watch-studio', '3legant-furniture']);
/** Paradigm 7 — spatial-botanical: plants / beauty / grocery routines. */
const BOTANICAL_IDS: ReadonlySet<string> = new Set([
  'nabta-plants', 'plantly-plants', 'flower-delivery', 'glowy-skincare',
  'glowify', 'yousuf-beauty', 'rose-beauty', 'shopery-grocery',
]);

/** Layout-family fallback (step 4): every family maps to an archetype. */
const FAMILY_ARCHETYPE: Record<StoreLayout, Exclude<Phone2Archetype, 'checkout'>> = {
  editorial: 'editorial',
  lookbook: 'editorial',
  gallery: 'cinematic',
  market: 'bento',
  classic: 'bento',
  menu: 'filmstrip',
  // Paradigms are Studio-chosen only (never a template default), so this
  // is a compile-complete fallback, never rendered for a card.
  paradigm: 'bento',
};

export function phone2ArchetypeFor(theme: TemplateCardTheme): Phone2Archetype {
  const id = theme.template.id;
  const sig = SIGNATURE_ARCHETYPE[id];
  if (sig) return sig;
  if (VAULT_IDS.has(id)) return 'vault';
  if (MONOLITH_IDS.has(id)) return 'monolith';
  if (BOTANICAL_IDS.has(id)) return 'botanical';
  if (id === 'cinehome' || theme.dark) return 'cinematic';
  return FAMILY_ARCHETYPE[theme.family] ?? 'checkout';
}

/** Deterministic per-template serial ("087") from the template id — the
 * vault sheet's edition number differs per template instead of cloning
 * one fixed number across every card. */
function serialFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return String((h % 90) + 10).padStart(3, '0');
}

// ---------------------------------------------------------------------------
// Phone frame — compact natural-size composition (rework, 2026-12-06).
//
// WHY: the 390px composition shrunk with `transform: scale()` (Task 2 fix)
// never painted live — pixel sampling showed the frame as pure white on
// every card (Darb/Maskan/Zaman/Sitra/Nabd), even though the content was
// present in the DOM (a11y tree: "Darb" 6x, "Maskan" 5x, phone copy
// included) and scrolled into view with all images loaded. The desktop
// frame — same theme, same images, unscaled, `absolute inset-0` — paints
// fine, so the phone frame now mirrors exactly that proven structure:
// `absolute inset-0 flex flex-col` inside the overflow-hidden frame, at
// the frame's own 132px width, no 390px box, no transform scale, no
// IntersectionObserver. Images use the same previewImage URL as the
// desktop frame (browser cache dedupe, zero extra bytes) with plain
// loading="eager" — the desktop frame's lazy images already paint, so no
// reveal gating is needed here.
// ---------------------------------------------------------------------------

// (CompactPhoneBody lived here until 2026-12-06: the phone frame is
// now MiniStorefront with compact=true — same `absolute inset-0`,
// no scaling, eager images.)


/** Classic desktop browser chrome — dots only; used by classic + menu. */
const DotsBar: React.FC<{ bg: string }> = ({ bg }) => (
  <div
    className="flex h-5 shrink-0 items-center gap-1.5 border-b border-black/10 px-2.5 @[40rem]:h-6"
    style={{ backgroundColor: bg }}
    dir="ltr"
  >
    <span className="h-2 w-2 rounded-full bg-red-400" />
    <span className="h-2 w-2 rounded-full bg-amber-400" />
    <span className="h-2 w-2 rounded-full bg-emerald-400" />
  </div>
);

/** Small accent chip (tag / badge) with contrast-checked text. At full
 * phone width (≥22rem container) it is the 10px eyebrow pill. */
const AccentChip: React.FC<{ theme: TemplateCardTheme; children: React.ReactNode }> = ({ theme, children }) => (
  <span
    className="inline-block w-fit shrink-0 self-start rounded-full px-2 py-0.5 text-[7px] font-black whitespace-nowrap @[22rem]:px-2.5 @[22rem]:py-0.5 @[22rem]:text-[10px] @[40rem]:text-[8px]"
    style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
  >
    {children}
  </span>
);

/** One product thumb card: the REAL product image + name + accent price.
 * The thumb is aspect-locked (4/5 or square, see thumbAspect) and
 * object-cover — never a fixed-height strip stretched across the row.
 * Every aspect-locked <img> in this file also carries overflow-hidden:
 * when an image fails to load, Chrome renders its alt text as content
 * and the text's min-content height OVERRIDES the aspect ratio (a broken
 * 16/10 thumb ballooned to 144px in headless verification) — overflow
 * makes the img a scroll container (min-content 0), so the ratio governs
 * and the alt text is clipped instead of breaking the layout. The same
 * applies to the Phone 2 sheet images below. `stage` (desktop-stage
 * window only): the thumb fills a cqw-height box instead — the stage's
 * scaled-canvas window cannot hold aspect-locked thumbs at desktop
 * widths without pushing the footer out of the pan range (see
 * MiniProducts). `extraClassName` gates the wide-count extras
 * (`hidden @[22rem]:flex`): they show only in phone-width containers
 * (≥22rem), so card phones keep the narrow count. */
const ProductMiniCard: React.FC<{
  theme: TemplateCardTheme;
  product: CustomProduct;
  /** Desktop-stage window: height-fitting thumb (see note above). */
  stage?: boolean;
  extraClassName?: string;
}> = ({ theme, product, stage, extraClassName }) => (
  <div
    className={`group flex min-w-0 flex-col overflow-hidden rounded-xl border @[22rem]:rounded-[14px] ${extraClassName ?? ''}`}
    style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
  >
    <div className="relative overflow-hidden">
      <CoverSmartImage
        src={product.imageUrl}
        alt={product.name}
        className={
          stage
            ? 'h-[18cqw] w-full overflow-hidden object-cover'
            : `w-full overflow-hidden object-cover ${thumbAspect(theme)}`
        }
        loading="lazy"
      />
      {/* Module 5 cover rule: NO absolute text over product cards on
          covers — the old desktop hover quick-add overlay is gone;
          name/price live in the flex text band below the photo. */}
    </div>
    <div className="min-w-0 px-1.5 py-1 @[22rem]:gap-1 @[22rem]:px-2.5 @[22rem]:py-2.5 @[64rem]:px-4 @[64rem]:py-3">
      <div className="line-clamp-1 text-[7px] font-bold @[22rem]:line-clamp-2 @[22rem]:text-[13px] @[22rem]:leading-snug @[40rem]:text-[13px] @[64rem]:text-[15px] @[64rem]:font-black" style={{ color: theme.textColor }}>
        {product.name}
      </div>
      {product.rating != null && (
        <span className="mt-0.5 hidden items-center gap-1 text-[12px] font-bold @[64rem]:flex" style={{ color: theme.textColor }}>
          <span style={{ color: '#F59E0B' }}>★</span>
          {product.rating.toFixed(1)}
          {product.reviewsCount != null && <span style={{ color: theme.muted }}>{`(${product.reviewsCount})`}</span>}
        </span>
      )}
      <div className="flex items-center justify-between gap-1">
        <div className="min-w-0 truncate tabular-nums text-[7px] font-extrabold tabular-nums @[22rem]:text-[13.5px] @[40rem]:text-[13.5px] @[64rem]:text-[16px]" style={{ color: theme.priceColor }}>
          <StorePrice product={product} />
          {product.originalPrice && product.originalPrice > product.price && (
            <span className="compare-price ms-1.5 hidden text-[11px] font-bold @[22rem]:inline" style={{ color: theme.muted, opacity: 1 }}>
              {product.originalPrice} <StoreCurrency />
            </span>
          )}
        </div>
        {/* Phase 3 density: the '+' quick-add, 24px, full-phone width only
            (@[40rem]:hidden keeps it out of the desktop modal). */}
        <span
          className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-full text-[14px] leading-none font-black @[22rem]:flex @[40rem]:hidden"
          style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
          aria-hidden="true"
        >
          +
        </span>
      </div>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Axis-driven miniature storefront (2026-12-06, Item 3).
//
// The card used to render one of 6 STATIC family compositions (ClassicBody
// etc.) — family-correct, but two templates in the same family with
// different presets looked identical, and neither matched the store the
// client actually gets. The card now renders the template's REAL layout
// axes (resolveStoreLayout(null, template.id) — the same preset
// storeLayoutFor assigns, the same default the Studio preview and the
// bought live store use), so the cover IS the structure the client
// receives: header + hero + categories + products + cart + footer, each
// drawn in the preset's own variant. Both frames render the same
// MiniStorefront — the desktop frame at 16/10 (with the DotsBar browser
// chrome above it), the phone frame at its own 132px width, `absolute
// inset-0`, no scaling (the 390px `transform: scale()` version never
// painted live; see the phone-frame note above — CompactPhoneBody is gone,
// the phone frame is MiniStorefront with compact=true).
//
// Per-axis override values (centered, split-nav, minimal-text, countdown,
// circles, grid-4, floating-pill, links-columns, ...) can never come out
// of resolveStoreLayout for a bare template — the 42 presets only use the
// base values — but every block maps them to the nearest base variant
// anyway, so a future override never renders a blank frame. Mappings:
// header centered->logo-only, split-nav->standard, dark-bar->dark bar,
// compact->minimal, announcement->standard+strip; hero split-reverse->
// split (mirrored), gradient->image+accent gradient, minimal-text->text
// only, countdown->image+digit boxes; categories circles/chips-outline->
// tiles/pills, scroll-cards->tiles, vertical->list; products grid-4->
// 4-col grid, carousel->3-col row, compact-rows->rows, masonry->
// staggered 2-col; cart floating-pill/center-fab->floating button,
// mini-bar/checkout-bar->sticky bar, top-bar/drawer->header-only;
// footer links-columns/social/payment/big-cta/contact/dark->their own
// compact blocks. The cart bag shows in the header only when the cart
// axis puts it there (header-only / top-bar / drawer).
// ---------------------------------------------------------------------------

interface MiniProps {
  theme: TemplateCardTheme;
  /** Phone frame: smaller sizes, fewer items, eager images. */
  compact: boolean;
  t: TFunction;
  /**
   * Desktop-stage window (TemplateDesktopStage only): the 16/10 stage
   * scaled 1280px canvas is height-constrained, so the hero
   * is shorter and product thumbs fit the window (see MiniHero /
   * MiniProducts). The modal and the phones are NOT stage windows — they
   * get the full contract (generous hero, aspect-locked thumbs).
   */
  stage?: boolean;
  /**
   * Notch safe-area (card-mini-hosted content ONLY): renders the 11.3cqw
   * spacer above the header. Pass it only where the frame's status bar
   * + notch OVERLAY the content — i.e. inside the card-mini frame (gallery
   * phones). Do NOT pass it for TemplateLiveStorefront: the modal's
   * RealisticIPhone13Frame owns a dedicated 44px status-bar row above
   * its scrollable screen, so a spacer there would double the band.
   * The collage phone has no notch at all, so it never passes it either.
   */
  safeArea?: boolean;
  /**
   * Scrollable full-size context (TemplateLiveStorefront ONLY — the
   * preview modal / live store, whose container scrolls to reveal the
   * whole storefront): the products wrapper keeps its full content
   * height (shrink-0). Without it the wrapper is the only shrinkable
   * child, so in a height-constrained container it absorbs ALL the
   * excess and the products clip to ~113px while the modal scrolls an
   * almost-empty box (measured 2026-12-11: wrapper 113px vs grid
   * 1709px in the desktop modal). Gallery phones + desktop stage +
   * collage do NOT pass it: their fixed peek windows WANT the wrapper
   * to collapse so the footer/cart stay visible inside the frame.
   */
  scrollable?: boolean;
  /**
   * Fill mode (TemplateLiveStorefront `fill`, modal mobile only): the
   * products stretch to fill the phone screen — grid rows share the
   * height (`auto-rows-fr`), list rows grow equally, the feature card
   * grows — instead of leaving the free height as blank page background
   * between the products and the footer. Grows only fill free space,
   * never shrink below content, so a tall storefront still scrolls.
   */
  fill?: boolean;
  /**
   * Interactive mode (Phase 5 Module 4 — TemplateLiveStorefront ONLY,
   * i.e. the preview modal): the storefront is live — category pills
   * filter, search filters, cards open the quick-view drawer, '+' adds
   * to the local demo cart, the header / bottom bar show the live cart.
   * Every interactive branch is gated on this flag, so the static
   * gallery / stage renders are byte-identical. Requires the
   * StoreCartProvider above (TemplateLivePreviewModal mounts it).
   */
  interactive?: boolean;
  /** Mobile header language pill (Module 3): flips ar<->en on surfaces
   *  that own the store-language state (demo route). Omitted in the
   *  modal/static renders — the pill then reflects the provider lang. */
  onStoreLangChange?: (lang: StoreLanguage) => void;
}

/** Accent bag button with a "2" badge — in the header only when the cart lives there (MiniHeader decides).
 * Phase 3 density: at full phone width (≥22rem container) it is the
 * 32px utility icon (w-8 h-8, strokeWidth 1.75, no bulky border); the
 * @[40rem] restores keep the desktop modal's 24px bag.
 * Interactive (Module 4): a real button with the LIVE demo count that
 * opens the cart sheet; the badge hides on an empty demo cart. */
const MiniBag: React.FC<{ theme: TemplateCardTheme; compact: boolean; interactive?: boolean }> = ({ theme, compact, interactive }) => {
  const { st } = useStoreLanguage();
  const demo = useDemoStore();
  const live = interactive && demo;
  const cls = `relative flex shrink-0 items-center justify-center rounded-full ${compact ? 'h-5 w-5 @[22rem]:h-8 @[22rem]:w-8 @[40rem]:h-5 @[40rem]:w-5' : 'h-6 w-6 @[22rem]:h-8 @[22rem]:w-8 @[40rem]:h-6 @[40rem]:w-6'}`;
  const inner = (
    <>
      <ShoppingBag className={`${compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} @[22rem]:h-4 @[22rem]:w-4 @[40rem]:h-3 @[40rem]:w-3`} strokeWidth={1.75} />
      {(!live || demo.count > 0) && (
        <span data-fx-badge className="absolute -top-0.5 -left-0.5 flex h-2.5 w-2.5 items-center justify-center rounded-full bg-white text-[6px] font-black text-zinc-900 ring-1 ring-black/10">
          {live ? demo.count : 2}
        </span>
      )}
    </>
  );
  if (live) {
    return (
      <button
        type="button"
        aria-label={st('السلة')}
        data-header-cart="mobile"
        onClick={() => demo.setCartOpen(true)}
        className={cls}
        style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
      >
        {inner}
      </button>
    );
  }
  return (
    <span className={cls} style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}>
      {inner}
    </span>
  );
};

// ---------------------------------------------------------------------------
// MODULE 4 INTERACTIVE HELPERS (preview modal only — every branch is
// gated on MiniProps.interactive; the static renders never call them).
// ---------------------------------------------------------------------------

/** Per-button '✓ أُضيف' flag: true for 1.2s after a quick-add. */
function useAddedFlag(): [boolean, () => void] {
  const [added, setAdded] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );
  const mark = () => {
    setAdded(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAdded(false), 1200);
  };
  return [added, mark];
}

/** Subtle scale pulse around the header / bottom bar whenever an item is
 *  added (trigger = demo.addedAt). motion drops the transform once the
 *  keyframes settle at scale 1, so sticky positioning is unaffected. */
const BouncePulse: React.FC<{ trigger: number; className?: string; children: React.ReactNode }> = ({
  trigger,
  className,
  children,
}) => {
  const controls = useAnimationControls();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (trigger > 0) void controls.start({ scale: [1, 1.045, 1], transition: { duration: 0.35, ease: 'easeOut' } });
  }, [trigger, controls]);
  return (
    <motion.div animate={controls} className={className}>
      {children}
    </motion.div>
  );
};

/** In-flow in-store search row (rendered under the header while open). */
const DemoSearchBar: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const { st } = useStoreLanguage();
  const demo = useDemoStore();
  if (!demo) return null;
  return (
    <div
      className={`flex shrink-0 items-center gap-2 border-b px-3.5 py-2.5 @[64rem]:px-8 ${DESKTOP_BAND}`}
      style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.12) }}
      data-demo-search
    >
      <Search className="h-4 w-4 shrink-0 opacity-50" style={{ color: theme.textColor }} />
      <input
        type="search"
        autoFocus
        value={demo.searchQuery}
        onChange={(e) => demo.setSearchQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') demo.setSearchOpen(false);
        }}
        placeholder={st('ابحث في المتجر...')}
        aria-label={st('ابحث في المتجر')}
        className="min-w-0 flex-1 bg-transparent text-sm font-bold outline-none placeholder:opacity-40"
        style={{ color: theme.textColor }}
        data-demo-search-input
      />
      <span className="shrink-0 text-[11px] font-black whitespace-nowrap opacity-50" data-demo-search-count>
        {demo.visibleProducts.length} {st('منتج')}
      </span>
      <button
        type="button"
        onClick={() => {
          // ✕ clears the query first (grid restores live); a second
          // tap on the empty bar closes search entirely.
          if (demo.searchQuery) demo.setSearchQuery('');
          else demo.setSearchOpen(false);
        }}
        aria-label={demo.searchQuery ? st('مسح البحث') : st('إغلاق البحث')}
        data-demo-search-clear
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/5"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};


/** Slide-over mobile nav drawer (Fix 4): categories, offers, about and
 *  the WhatsApp entry — every row acts on the local demo state and
 *  closes the drawer. Fixed overlay like the vaul sheets, so it reads
 *  the same in the desktop modal, the phone frame and the demo route.
 *  M2: the WhatsApp row is demo-synthetic (intercepted with the demo
 *  toast) unless Brand Preview supplied the merchant's own number;
 *  never a platform/founder number. */
const DemoMenuDrawer: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const { st } = useStoreLanguage();
  const demo = useDemoStore();
  if (!demo || !demo.menuOpen) return null;
  // Residual fix (2026-12-12): clipped to the phone frame's inner
  // screen box in the modal; full-viewport in desktop/demo. The
  // modal phone wrapper is transform-scaled, so this fixed drawer's
  // containing block is the UNSCALED 390x844 phone box — position in
  // screen coordinates (16px inset, 358x812 screen), not viewport
  // px (viewport px would double-offset past the frame; measured).
  const bounds = demo.sheetBounds;
  const close = () => demo.setMenuOpen(false);
  const rowCls =
    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-black transition-colors hover:bg-black/5';
  return (
    <div
      className="fixed z-[85] overflow-hidden"
      style={
        bounds
          ? { left: 16, top: 16, width: 358, height: 812, borderRadius: 32 }
          : { inset: 0 }
      }
      data-demo-menu-drawer
      role="dialog"
      aria-modal="true"
      aria-label={st('قائمة المتجر')}
    >
      <button
        type="button"
        aria-label={st('إغلاق القائمة')}
        onClick={close}
        className="absolute inset-0 h-full w-full cursor-default bg-black/50 backdrop-blur-[2px]"
      />
      <div
        className="absolute inset-y-0 start-0 flex w-[300px] max-w-[85%] flex-col gap-1 overflow-y-auto p-4 shadow-2xl"
        style={{ backgroundColor: theme.cardBg, color: theme.textColor }}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="truncate font-heading text-base font-black">{theme.storeName}</span>
          <button
            type="button"
            onClick={close}
            aria-label={st('إغلاق')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/5"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <button
          type="button"
          className={rowCls}
          data-demo-menu-search
          onClick={() => { close(); demo.setSearchOpen(true); }}
        >
          <Search className="h-4 w-4 shrink-0" style={{ color: theme.priceColor }} />
          {st('بحث')}
        </button>
        <button
          type="button"
          className={rowCls}
          onClick={() => { close(); demo.setOffersOnly(false); demo.setActiveCategory('الكل'); scrollDemoTo('top'); }}
        >
          <House className="h-4 w-4 shrink-0" style={{ color: theme.priceColor }} />
          {st('الرئيسية')}
        </button>
        <button
          type="button"
          className={rowCls}
          onClick={() => { close(); demo.setOffersOnly(true); scrollDemoTo('products'); }}
        >
          <Zap className="h-4 w-4 shrink-0" style={{ color: theme.priceColor }} />
          {st('العروض')}
        </button>
        <p className="mt-2 px-3 text-[11px] font-black opacity-50">{st('التصنيفات')}</p>
        {demo.filterableCategories.map((c) => (
          <button
            key={c}
            type="button"
            className={rowCls}
            aria-pressed={demo.activeCategory === c && !demo.offersOnly}
            data-demo-menu-category={c}
            onClick={() => { close(); demo.setActiveCategory(c); scrollDemoTo('products'); }}
            style={demo.activeCategory === c && !demo.offersOnly ? { color: theme.priceColor } : undefined}
          >
            <LayoutGrid className="h-4 w-4 shrink-0" style={{ color: theme.priceColor }} />
            {c}
          </button>
        ))}
        <button
          type="button"
          className={rowCls}
          onClick={() => { close(); scrollDemoTo('about'); }}
        >
          <User className="h-4 w-4 shrink-0" style={{ color: theme.priceColor }} />
          {st('عن المتجر')}
        </button>
        <a
          href={resolveStoreContact({ whatsappNumber: theme.whatsappNumber }).whatsappHref()}
          target="_blank"
          rel="noreferrer"
          className={rowCls}
          style={{ color: theme.priceColor }}
          data-demo-menu-whatsapp
          onClick={(e) => {
            if (resolveStoreContact({ whatsappNumber: theme.whatsappNumber }).isDemo) {
              e.preventDefault();
              demo.showToast(DEMO_WHATSAPP_TOAST_AR);
            }
          }}
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          {st('تواصل واتساب')}
        </a>
      </div>
    </div>
  );
};

/** '+' quick-add: adds the product (default size) and morphs to '✓'. */
const QuickAddButton: React.FC<{ theme: TemplateCardTheme; product: CustomProduct; className?: string }> = ({
  theme,
  product,
  className,
}) => {
  const { st } = useStoreLanguage();
  const demo = useDemoStore();
  const [added, markAdded] = useAddedFlag();
  if (!demo) return null;
  const soldOut = isSoldOut(product);
  // FIX4+5 sized CTA: never silently add sizes[0] — open the
  // quick-view sheet so the shopper picks a size, then adds.
  const sized = (product.sizes?.length ?? 0) > 1;
  return (
    <button
      type="button"
      disabled={soldOut}
      data-sized-cta={sized || undefined}
      aria-label={soldOut ? `${st('نفذت الكمية')} — ${product.name}` : `${st(sized ? 'اختر المقاس وأضف' : 'أضف للسلة')}: ${product.name}`}
      onClick={(e) => {
        e.stopPropagation();
        if (soldOut) return;
        if (sized) { demo.setQuickView(product); return; }
        demo.addItem(product, { size: sanitizeCartSize(product, product.sizes?.[0], { niche: theme.brandNiche ?? theme.niche ?? theme.template.category }) });
        markAdded();
      }}
      className={`flex shrink-0 items-center justify-center rounded-full font-black transition-colors ${
        className ?? 'h-6 w-6 text-[14px] leading-none @[22rem]:h-8 @[22rem]:w-8 @[22rem]:text-[16px]'
      }`}
      style={{ backgroundColor: added ? '#14532D' : theme.accentStrong, color: added ? '#FFFFFF' : theme.onAccent }}
      data-demo-quick-add={product.id}
      data-added={added || undefined}
      title={added ? st('✓ تمت الإضافة') : sized ? st('اختر المقاس وأضف') : undefined}
    >
      {added ? <Check className="h-4 w-4" strokeWidth={3} /> : '+'}
    </button>
  );
};

/** Interactive product card — same visuals as ProductMiniCard, but the
 *  whole card opens the quick-view drawer and '+' quick-adds. */
const InteractiveProductCard: React.FC<{
  theme: TemplateCardTheme;
  product: CustomProduct;
  stage?: boolean;
  extraClassName?: string;
}> = ({ theme, product, stage, extraClassName }) => {
  const { st } = useStoreLanguage();
  const demo = useDemoStore();
  const [added, markAdded] = useAddedFlag();
  // Module 7: merchant colour variants swap the card photo on swatch click.
  const variantSel = useVariantSelection(product);
  const hasVariants = (product.colorVariants?.length ?? 0) > 0;
  const soldOut = isSoldOut(product);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => demo?.setQuickView(product)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          demo?.setQuickView(product);
        }
      }}
      className={`group min-w-0 cursor-pointer ${extraClassName ?? ''}`}
      data-demo-product={product.id}
      data-fx-card=""
      aria-label={product.name}
    >
     <div
      data-fx-card-inner=""
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl border @[22rem]:rounded-[14px]"
      style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
     >
      <div className="relative overflow-hidden">
        <CrossfadeStoreImage
          src={hasVariants ? variantSel.mainImage : product.imageUrl}
          alt={product.name}
          className={
            stage
              ? 'h-[18cqw] w-full overflow-hidden object-cover'
              : `w-full overflow-hidden object-cover ${thumbAspect(theme)}`
          }
          loading="lazy"
        />
        {/* Module 3 anti-overlap: max ONE badge per card. */}
        {(product.promoBadge || product.stockStatus) && (
          <span className="absolute top-1.5 start-1.5 z-10 flex max-w-[calc(100%-12px)]">
            <ProductCardBadge product={product} />
          </span>
        )}
        {/* Module 5: overlay remains interactive-side only, over a
            bottom scrim gradient so the CTA never sits raw on photo. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-20 bg-gradient-to-t from-black/70 via-black/30 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 @[64rem]:block" />
        {/* Phase 5 Module 5A desktop hover quick-add overlay (hidden
            below 64rem). A real button: adds the product, morphs to ✓. */}
        <button
          type="button"
          disabled={soldOut}
          onClick={(e) => {
            e.stopPropagation();
            if (soldOut) return;
            if ((product.sizes?.length ?? 0) > 1) { demo?.setQuickView(product); return; }
            demo?.addItem(product, { size: sanitizeCartSize(product, product.sizes?.[0], { niche: theme.brandNiche ?? theme.niche ?? theme.template.category }), color: variantSel.selected?.nameAr ?? null });
            markAdded();
          }}
          className="absolute inset-x-3 bottom-3 hidden h-10 items-center justify-center rounded-full text-[13px] font-black opacity-0 shadow-lg transition-opacity duration-200 group-hover:opacity-100 @[64rem]:flex disabled:cursor-not-allowed"
          style={{ backgroundColor: added ? '#14532D' : theme.accentStrong, color: added ? '#FFFFFF' : theme.onAccent }}
          aria-label={soldOut ? `${st('نفذت الكمية')} — ${product.name}` : `${st((product.sizes?.length ?? 0) > 1 ? 'اختر المقاس وأضف' : 'أضف للسلة')}: ${product.name}`}
        >
          {soldOut ? st('نفذت الكمية') : added ? st('✓ تمت الإضافة') : st((product.sizes?.length ?? 0) > 1 ? 'اختر المقاس وأضف' : 'أضف للسلة')}
        </button>
      </div>
      <div className="min-w-0 px-1.5 py-1 @[22rem]:gap-1 @[22rem]:px-2.5 @[22rem]:py-2.5 @[64rem]:px-4 @[64rem]:py-3">
        <div className="line-clamp-1 text-[7px] font-bold @[22rem]:line-clamp-2 @[22rem]:text-[13px] @[22rem]:leading-snug @[40rem]:text-[13px] @[64rem]:text-[15px] @[64rem]:font-black" style={{ color: theme.textColor }}>
          {product.name}
        </div>
        {hasVariants && (
          <VariantSwatchRow
            variants={product.colorVariants!}
            selectedId={variantSel.selectedId}
            onSelect={(v) => variantSel.setSelectedId(v.id)}
            accent={theme.accent}
            size={16}
            className="mt-1"
          />
        )}
        {product.rating != null && (
          <span className="mt-0.5 hidden items-center gap-1 text-[12px] font-bold @[64rem]:flex" style={{ color: theme.textColor }}>
            <span style={{ color: '#F59E0B' }}>★</span>
            {product.rating.toFixed(1)}
            {product.reviewsCount != null && <span style={{ color: theme.muted }}>{`(${product.reviewsCount})`}</span>}
          </span>
        )}
        <div className="flex items-center justify-between gap-1">
          <div className="min-w-0 truncate tabular-nums text-[7px] font-extrabold tabular-nums @[22rem]:text-[13.5px] @[40rem]:text-[13.5px] @[64rem]:text-[16px]" style={{ color: theme.priceColor }}>
            <StorePrice product={product} />
            {product.originalPrice && product.originalPrice > product.price && (
              <span className="compare-price ms-1.5 hidden text-[11px] font-bold @[22rem]:inline" style={{ color: theme.muted, opacity: 1 }}>
                {product.originalPrice} <StoreCurrency />
              </span>
            )}
          </div>
          <QuickAddButton theme={theme} product={product} />
        </div>
      </div>
     </div>
    </div>
  );
};

/** Interactive list row — same visuals as the rows case, clickable. */
const InteractiveProductRow: React.FC<{
  theme: TemplateCardTheme;
  product: CustomProduct;
  menu?: boolean;
  /** Fill mode (modal mobile): rows share the free phone height, exactly
   *  like the static rows case — without this a one-product filter left
   *  the stretched container as a ~480px void under the single row
   *  (CineHome, live check 2026-12-12). */
  fill?: boolean;
}> = ({ theme, product, menu, fill }) => {
  const demo = useDemoStore();
  const variantSel = useVariantSelection(product);
  const hasVariants = (product.colorVariants?.length ?? 0) > 0;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => demo?.setQuickView(product)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          demo?.setQuickView(product);
        }
      }}
      className={`flex cursor-pointer items-center gap-2 border-b py-1 last:border-b-0 ${fill ? 'flex-1' : ''}`}
      style={{ borderColor: withAlpha(theme.textColor, 0.12) }}
      data-demo-product={product.id}
      aria-label={product.name}
    >
      <span className="w-[clamp(28px,9cqw,40px)] shrink-0">
        <CrossfadeStoreImage slot="thumbnail"
          src={hasVariants ? variantSel.mainImage : product.imageUrl}
          alt={product.name}
          className="aspect-square w-full overflow-hidden rounded-lg object-cover"
          loading="lazy"
        />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[8px] font-bold @[40rem]:text-[9px]" style={{ color: theme.textColor }}>
          {product.name}
        </div>
        <div className="truncate text-[7px] font-bold" style={{ color: theme.muted }}>{product.category}</div>
        {hasVariants && (
          <VariantSwatchRow
            variants={product.colorVariants!}
            selectedId={variantSel.selectedId}
            onSelect={(v) => variantSel.setSelectedId(v.id)}
            accent={theme.accent}
            size={13}
            className="mt-0.5"
          />
        )}
        {(product.promoBadge || product.stockStatus) && (
          <span className="mt-0.5 flex max-w-full">
            <ProductCardBadge product={product} />
          </span>
        )}
      </div>
      {menu && (
        <span
          className="mx-0.5 hidden flex-1 border-b border-dotted @[40rem]:block"
          style={{ borderColor: withAlpha(theme.textColor, 0.35) }}
        />
      )}
      <span
        className="shrink-0 tabular-nums text-[8px] font-black @[40rem]:text-[9px]"
        style={{ color: theme.priceColor }}
      >
        <StorePrice product={product} />
      </span>
      <QuickAddButton theme={theme} product={product} className="h-6 w-6 text-[13px] leading-none @[22rem]:h-7 @[22rem]:w-7" />
    </div>
  );
};

/** Interactive categories: same axis variants as MiniCategories, but
 *  every item is a button that live-filters the grid. Only pills with
 *  ≥1 matching product are shown (demo.filterableCategories). */
const MiniCategoriesInteractive: React.FC<MiniProps> = ({ theme }) => {
  const demo = useDemoStore();
  const { axes } = theme;
  const cats = demo?.filterableCategories ?? ['الكل', ...theme.categories];
  const active = demo?.activeCategory ?? 'الكل';
  const pick = (c: string) => {
    demo?.setActiveCategory(c);
    scrollDemoTo('products');
  };
  const usedTileImages = new Set<string>();
  const firstFor = (c: string) => {
    const exact = theme.products.filter((p) => p.category === c);
    const pool = exact.length
      ? exact
      : theme.products.filter((p) => demoCategoryMatches(c, p, theme.products));
    const pick =
      pool.find((p) => !usedTileImages.has(p.imageUrl)) ??
      theme.products.find((p) => !usedTileImages.has(p.imageUrl)) ??
      pool[0] ??
      theme.products[0];
    if (pick) usedTileImages.add(pick.imageUrl);
    return pick;
  };
  const wrap = (children: React.ReactNode) => (
    <div
      className="flex shrink-0 items-center gap-[clamp(4px,2cqw,8px)] overflow-hidden px-[clamp(10px,4cqw,16px)] py-1.5 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px] @[64rem]:px-8"
      style={{ backgroundColor: theme.bgPage }}
    >
      {children}
    </div>
  );
  switch (axes.categories) {
    case 'text-links':
      return wrap(
        cats.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => pick(c)}
            aria-pressed={active === c}
            className="truncate text-[8px] font-bold @[40rem]:text-[9px] @[64rem]:text-sm"
            style={{
              color: active === c ? theme.accentText : theme.muted,
              
              textDecoration: active === c ? 'underline' : 'none',
              textUnderlineOffset: 3,
            }}
            data-demo-category={c}
          >
            {c}
          </button>
        )),
      );
    case 'tiles':
    case 'circles':
    case 'scroll-cards': {
      const round = axes.categories === 'circles';
      return (
        <div
          className="grid shrink-0 grid-cols-3 gap-[clamp(6px,3cqw,12px)] px-[clamp(10px,4cqw,16px)] py-1.5 @[64rem]:grid-cols-4 @[64rem]:gap-6 @[64rem]:px-8 @[64rem]:py-6 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px]"
          style={{ backgroundColor: theme.bgPage }}
        >
          {cats.slice(0, 4).map((c, i) => {
            const p = firstFor(c);
            return (
              <button
                key={c}
                type="button"
                onClick={() => pick(c)}
                aria-pressed={active === c}
                className={`flex min-w-0 flex-col ${i >= 3 ? 'hidden @[64rem]:flex' : ''}`}
                data-demo-category={c}
              >
                {/* Module 5: flex stacked image/text — label below the
                    photo, never absolute over it (interactive too). */}
                <span
                  className={`relative block overflow-hidden ${
                    round
                      ? 'mx-auto aspect-square w-[min(100%,clamp(48px,20cqw,120px))] rounded-full'
                      : 'aspect-[16/10] rounded-xl'
                  } ${active === c ? 'ring-2' : ''}`}
                  style={active === c ? ({ ['--tw-ring-color' as string]: theme.accent } as React.CSSProperties) : undefined}
                >
                  <CoverSmartImage
                    src={p.imageUrl}
                    alt={c}
                    className="absolute inset-0 h-full w-full object-cover"
                    loading="lazy"
                  />
                </span>
                <span
                  className="truncate pt-1 text-center text-[7px] font-black @[40rem]:text-[8px] @[64rem]:pt-2 @[64rem]:text-sm"
                  style={{ color: theme.coverTextOnPage }}
                >
                  {c}
                </span>
              </button>
            );
          })}
        </div>
      );
    }
    case 'tabs':
      return (
        <div
          className="flex shrink-0 items-center gap-3 overflow-hidden border-b px-[clamp(10px,4cqw,16px)] py-1.5 @[64rem]:gap-6 @[64rem]:px-8 @[64rem]:py-3 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px]"
          style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
        >
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => pick(c)}
              aria-pressed={active === c}
              className="truncate border-b-2 pb-0.5 text-[8px] font-black @[40rem]:text-[9px] @[64rem]:text-sm"
              style={{
                color: active === c ? theme.accentText : theme.muted,
                borderColor: active === c ? theme.accentText : 'transparent',
                
              }}
              data-demo-category={c}
            >
              {c}
            </button>
          ))}
        </div>
      );
    case 'select':
      // HD-media fix (2026-12-12): the native white select under the
      // hero (Aura screenshot) is replaced by the theme-matched
      // horizontal pills strip (Naseem pattern). Same cats/active/pick
      // state — only the control chrome changes.
      return (
        <div
          className="no-scrollbar flex shrink-0 items-center gap-[clamp(4px,2cqw,8px)] overflow-x-auto px-[clamp(10px,4cqw,16px)] py-1.5 @[22rem]:gap-1.5 @[22rem]:px-3 @[22rem]:py-2.5 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px] @[64rem]:px-8"
          style={{ backgroundColor: theme.bgPage }}
          data-demo-categories
        >
          <span className="demo-categories-label">التصنيفات</span>
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => pick(c)}
              aria-pressed={active === c}
              className="inline-flex shrink-0 items-center truncate rounded-full px-2 py-0.5 text-[7px] font-black whitespace-nowrap @[22rem]:h-[28px] @[22rem]:px-3 @[22rem]:py-0 @[22rem]:text-[11px] @[40rem]:text-[8px] @[64rem]:h-10 @[64rem]:px-5 @[64rem]:text-sm"
              style={
                active === c
                  ? { backgroundColor: theme.accentStrong, color: theme.onAccent }
                  : {
                      backgroundColor: theme.cardBg,
                      color: theme.textColor,
                      border: `1px solid ${withAlpha(theme.textColor, 0.2)}`,
                    }
              }
              data-demo-category={c}
            >
              {c}
            </button>
          ))}
        </div>
      );
    // Residual fix (2026-12-12 live check): 'list'/'vertical' rendered
    // as a tiny vertical text list in the modal (Darb, desktop lime bar
    // + mobile) while Studio shows full-width rows and every other
    // template shows a horizontal strip. In the interactive modal the
    // list axis now uses the same horizontal pills strip as
    // pills/chips-outline (fallthrough below); the static gallery-card
    // mini keeps its vertical list diversity.
    case 'list':
    case 'vertical':
    case 'pills':
    case 'chips-outline':
    default:
      return (
        <div
          className="no-scrollbar flex shrink-0 items-center gap-[clamp(4px,2cqw,8px)] overflow-x-auto px-[clamp(10px,4cqw,16px)] py-1.5 @[22rem]:gap-1.5 @[22rem]:px-3 @[22rem]:py-2.5 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px] @[64rem]:px-8"
          style={{ backgroundColor: theme.bgPage }}
          data-demo-categories
        >
          <span className="demo-categories-label">التصنيفات</span>
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => pick(c)}
              aria-pressed={active === c}
              className={`inline-flex shrink-0 items-center truncate rounded-full px-2 py-0.5 text-[7px] font-black whitespace-nowrap @[22rem]:h-[28px] @[22rem]:px-3 @[22rem]:py-0 @[22rem]:text-[11px] @[40rem]:text-[8px] @[64rem]:h-10 @[64rem]:px-5 @[64rem]:text-sm ${
                axes.categories === 'chips-outline' && active !== c ? 'border' : ''
              }`}
              style={
                active === c
                  ? { backgroundColor: theme.accentStrong, color: theme.onAccent }
                  : {
                      backgroundColor: theme.cardBg,
                      color: theme.textColor,
                      borderColor: withAlpha(theme.textColor, 0.2),
                    }
              }
              data-demo-category={c}
            >
              {c}
            </button>
          ))}
        </div>
      );
  }
};

/** Interactive products: the filtered demo products (ALL of them, not
 *  the static 4–8 peek), per the template's own products axis, with
 *  auto-animate on the container so filtering transitions smoothly. */
const MiniProductsInteractive: React.FC<MiniProps> = ({ theme, t, stage, fill }) => {
  const { st } = useStoreLanguage();
  const demo = useDemoStore();
  // Phase 1.6: auto-animate loads lazily on mount (interactive
  // demo/modal path only — gallery covers never use it). Filtering
  // transitions animate once it lands, exactly as before.
  const animParent = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let cancelled = false;
    void import('@formkit/auto-animate')
      .then((m) => {
        if (!cancelled && animParent.current) m.default(animParent.current);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const { axes } = theme;
  const prods = demo?.visibleProducts ?? theme.products;
  const gap = 'gap-[clamp(6px,3cqw,12px)] @[22rem]:gap-3';
  const fillGrid = fill ? 'flex-1 auto-rows-fr' : '';
  const fillRows = fill ? 'flex-1' : '';
  if (prods.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center">
        <span className="text-sm font-black" style={{ color: theme.textColor }}>
          {st('لا توجد منتجات مطابقة')}
        </span>
        <span className="text-xs font-bold opacity-60">{st('جرّب تصنيفاً آخر أو امسح البحث.')}</span>
        <button
          type="button"
          onClick={() => {
            demo?.setActiveCategory('الكل');
            demo?.setSearchQuery('');
            demo?.setOffersOnly(false);
          }}
          className="mt-1 h-10 rounded-full px-4 text-xs font-black"
          style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
        >
          {st('عرض كل المنتجات')}
        </button>
      </div>
    );
  }
  switch (axes.products) {
    case 'carousel': {
      // FIX10: real rail with arrows/drag — never a grid in disguise.
      return (
        <StorefrontCarousel accent={theme.accent}>
          {prods.map((p) => (
            <InteractiveProductCard key={p.id} theme={theme} product={p} stage={stage} />
          ))}
        </StorefrontCarousel>
      );
    }
    case 'grid-3':
    case 'grid-4': {
      // FIX1 mobile cap: NEVER >=3 cols at native phone width.
      // Editorial/lookbook = 1 col; everything else 2. Desktop 3/4.
      // Stage (scaled gallery canvas) keeps its miniature density.
      const editorial = theme.family === 'editorial' || theme.family === 'lookbook';
      const cols = stage
        ? axes.products === 'grid-4'
          ? 'grid-cols-4'
          : editorial
            ? 'grid-cols-3'
            : 'grid-cols-3 @[64rem]:grid-cols-4'
        : editorial
          ? 'grid-cols-1 @[64rem]:grid-cols-3'
          : 'grid-cols-2 @[64rem]:grid-cols-4';
      return (
        <div ref={animParent} data-product-grid className={`grid ${cols} ${gap} @[64rem]:gap-6 ${fillGrid}`}>
          {prods.map((p) => (
            <InteractiveProductCard key={p.id} theme={theme} product={p} stage={stage} />
          ))}
        </div>
      );
    }
    case 'masonry': {
      const col0 = prods.filter((_, i) => i % 2 === 0);
      const col1 = prods.filter((_, i) => i % 2 === 1);
      return (
        <>
          <div ref={animParent} className={`grid grid-cols-2 @[64rem]:hidden ${fill ? 'items-stretch' : 'items-start'} ${gap} ${fillGrid}`}>
            <div className={`flex flex-col ${gap} ${fill ? 'h-full' : ''}`}>
              {col0.map((p) => (
                <InteractiveProductCard key={p.id} theme={theme} product={p} stage={stage} extraClassName={fill ? 'flex-1' : undefined} />
              ))}
            </div>
            <div className={`flex flex-col ${gap} ${fill ? 'h-full' : ''}`}>
              {col1.map((p) => (
                <InteractiveProductCard key={p.id} theme={theme} product={p} stage={stage} extraClassName={fill ? 'flex-1' : undefined} />
              ))}
            </div>
          </div>
          {/* Phase 5 Module 5A desktop: masonry becomes a true 4-col
              grid (>=64rem) so the 2-col staggered cards never stretch
              to ~660px wide on desktop. Hidden below 64rem. */}
          <div className="hidden grid-cols-4 gap-6 @[64rem]:grid">
            {prods.map((p) => (
              <InteractiveProductCard key={p.id} theme={theme} product={p} stage={stage} />
            ))}
          </div>
        </>
      );
    }
    case 'large-cards': {
      // Fix 4 (2026-12-12): the axis used to render ONLY prods[0] —
      // 25 templates (Sabk included) showed a single product in the
      // modal/Studio preview. Large cards stay large, but they now
      // list EVERY filtered product as a vertical large-card list.
      // `fill` (modal phone) only stretches a lone card; with a list
      // the cards keep their aspect and the phone scrolls.
      return (
        <div ref={animParent} className={`flex flex-col ${gap} @[64rem]:gap-6 ${fill && prods.length === 1 ? 'flex-1' : ''}`}>
          {prods.map((p) => (
            <InteractiveFeatureCard key={p.id} theme={theme} product={p} t={t} stage={stage} fill={fill && prods.length === 1} />
          ))}
        </div>
      );
    }
    case 'rows':
    case 'compact-rows':
    case 'menu-list': {
      const menu = axes.products === 'menu-list';
      return (
        <div ref={animParent} className={`flex flex-col ${gap} ${fillRows}`}>
          {prods.map((p) => (
            <InteractiveProductRow key={p.id} theme={theme} product={p} menu={menu} fill={fill} />
          ))}
        </div>
      );
    }
    case 'gallery': {
      // Filtered sets can hold 1-2 products (category tab): the
      // 3-slot gallery must not map undefined slots (crash on tab
      // click, port/glowify 2026-12-19). Small sets use the grid.
      if (prods.length < 3) {
        return (
          <div ref={animParent} className={`grid grid-cols-2 @[64rem]:grid-cols-4 ${gap} @[64rem]:gap-6 ${fillGrid}`}>
            {prods.map((p) => (
              <InteractiveProductCard key={p.id} theme={theme} product={p} stage={stage} />
            ))}
          </div>
        );
      }
      // Module 3 cover rule: name + price rows BELOW each photo in
      // flex flow (was a tag chip / price chip floating on the image,
      // and the product names never showed at all).
      const [p0, p1, p2] = prods;
      const nameRow = (p: CustomProduct, big?: boolean) => (
        <div className="flex shrink-0 items-center justify-between gap-1.5 px-1 pt-1 @[64rem]:px-2 @[64rem]:pt-2">
          <span
            className={`min-w-0 truncate font-bold ${big ? 'text-[8px] @[64rem]:text-[15px]' : 'text-[7px] @[64rem]:text-[13px]'}`}
            style={{ color: theme.textColor }}
          >
            {p.name}
          </span>
          <span
            className={`shrink-0 tabular-nums font-black ${big ? 'text-[8px] @[64rem]:text-[16px]' : 'text-[7px] @[64rem]:text-[14px]'}`}
            style={{ color: theme.priceColor }}
          >
            <StorePrice product={p} />
          </span>
          <QuickAddButton theme={theme} product={p} className="h-6 w-6 shrink-0 text-[13px] leading-none @[64rem]:h-8 @[64rem]:w-8" />
        </div>
      );
      const slot = (p: CustomProduct, big?: boolean) => (
        <div
          role="button"
          tabIndex={0}
          onClick={() => demo?.setQuickView(p)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); demo?.setQuickView(p); } }}
          className="flex min-h-0 flex-1 cursor-pointer flex-col"
          data-demo-product={p.id}
          aria-label={p.name}
        >
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl">
            <CoverSmartImage
              src={p.imageUrl}
              alt={p.name}
              className="absolute inset-0 h-full w-full object-cover"
              loading="lazy"
            />
          </div>
          {nameRow(p, big)}
        </div>
      );
      return (
        <div className="flex flex-col gap-[clamp(6px,3cqw,12px)] @[64rem]:gap-6">
          <div className={`grid grid-cols-5 ${gap} ${stage ? 'h-[15cqw]' : fill ? 'flex-1' : 'aspect-[16/10] @[64rem]:aspect-[16/7]'}`}>
            <div className="col-span-3 flex min-h-0 flex-col">{slot(p0, true)}</div>
            <div className="col-span-2 flex min-h-0 flex-col gap-[clamp(6px,3cqw,12px)]">
              {[p1, p2].map((p) => (
                <React.Fragment key={p.id}>{slot(p)}</React.Fragment>
              ))}
            </div>
          </div>
          {prods.length > 3 && (
            <div ref={animParent} className={`grid grid-cols-2 @[64rem]:grid-cols-4 ${gap} @[64rem]:gap-6`}>
              {prods.slice(3).map((p) => (
                <InteractiveProductCard key={p.id} theme={theme} product={p} stage={stage} />
              ))}
            </div>
          )}
        </div>
      );
    }
    case 'grid-2':
    default:
      return (
        <div ref={animParent} className={`grid grid-cols-2 @[64rem]:grid-cols-4 ${gap} @[64rem]:gap-6 ${fillGrid}`}>
          {prods.map((p) => (
            <InteractiveProductCard key={p.id} theme={theme} product={p} stage={stage} />
          ))}
        </div>
      );
  }
};

/** Interactive feature card (large-cards axis) — same visuals as the
 *  static feature card, clickable to quick-view, CTA quick-adds. */
const InteractiveFeatureCard: React.FC<{
  theme: TemplateCardTheme;
  product: CustomProduct;
  t: TFunction;
  stage?: boolean;
  fill?: boolean;
}> = ({ theme, product: p0, stage, fill }) => {
  const { st } = useStoreLanguage();
  const demo = useDemoStore();
  const [added, markAdded] = useAddedFlag();
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => demo?.setQuickView(p0)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          demo?.setQuickView(p0);
        }
      }}
      className={`grid cursor-pointer grid-cols-5 gap-2 overflow-hidden rounded-2xl border @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[900px] ${stage ? 'h-[13cqw]' : fill ? 'flex-1' : 'aspect-[16/10] @[64rem]:aspect-[16/7]'}`}
      style={{ borderColor: withAlpha(theme.accent, 0.45), backgroundColor: theme.cardBg }}
      data-demo-product={p0.id}
      aria-label={p0.name}
    >
      <CoverSmartImage
        src={p0.imageUrl}
        alt={p0.name}
        className="col-span-3 h-full w-full overflow-hidden object-cover"
        loading="lazy"
      />
      <div className="col-span-2 flex min-w-0 flex-col justify-center gap-1 p-2 @[64rem]:p-6">
        <AccentChip theme={theme}>{p0.category}</AccentChip>
        <div
          className="truncate font-heading text-[10px] font-black leading-snug @[40rem]:text-[12px] @[64rem]:text-[15px] @[64rem]:whitespace-normal @[64rem]:line-clamp-2"
          style={{ color: theme.textColor }}
        >
          {p0.name}
        </div>
        <div className="tabular-nums text-[9px] font-black @[40rem]:text-[10px] @[64rem]:text-[16px]" style={{ color: theme.priceColor }}>
          <StorePrice product={p0} />
          {p0.originalPrice && p0.originalPrice > p0.price && (
            <span className="compare-price ms-1.5 hidden text-[11px] font-bold @[22rem]:inline" style={{ color: theme.muted, opacity: 1 }}>
              {p0.originalPrice} <StoreCurrency />
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if ((p0.sizes?.length ?? 0) > 1) { demo?.setQuickView(p0); return; }
            demo?.addItem(p0, { size: sanitizeCartSize(p0, p0.sizes?.[0], { niche: theme.brandNiche ?? theme.niche ?? theme.template.category }) });
            markAdded();
          }}
          className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full px-2 py-1 text-[7px] font-black whitespace-nowrap @[40rem]:text-[8px] @[64rem]:h-12 @[64rem]:px-7 @[64rem]:py-0 @[64rem]:text-[15px]"
          style={{ backgroundColor: added ? '#14532D' : theme.accentStrong, color: theme.onAccent }}
        >
          {added ? st('✓ تمت الإضافة') : st((p0.sizes?.length ?? 0) > 1 ? 'اختر المقاس وأضف' : 'أضف للسلة')}
          <ArrowUpRight className="h-2.5 w-2.5" />
        </button>
      </div>
    </div>
  );
};

/** Store header in the preset's own variant. 'transparent' renders nothing here — the hero overlays it (see MiniHero). */
const MiniHeader: React.FC<MiniProps> = ({ theme, compact, interactive, onStoreLangChange }) => {
  const { axes } = theme;
  const { t } = useLanguage();
  const { lang: storeLang } = useStoreLanguage();
  const demo = useDemoStore();
  // Phase 5 Module 3 (non-compact only — modal + desktop stage): the
  // storefront header system. The old MiniHeader had NO desktop branch
  // anywhere — the same hamburger bar rendered at every width, so the
  // desktop modal showed a lonely 'Sketch ≡' (36px × 1352px, audit §2a).
  // StorefrontHeader renders the full 72px 3-zone navbar at >=64rem
  // container width and the 54px mobile bar below it. Compact phone
  // thumbnails (~74px wide) keep the old tiny rendering below.
  // 'transparent' still returns null — MiniHero renders the overlay
  // header (white name + bag) over the image for every hero except
  // 'none', which already falls back to 'minimal'.
  if (!compact) {
    const headerAxis = (axes.header === 'transparent' || axes.header === 'transparent-overlay-hero') && axes.hero === 'none' ? 'frosted-edge-glass' : axes.header;
    // 'transparent' overlays the hero below 64rem (MiniHero's overlayHead);
    // at desktop container widths (>=64rem — the modal, the demo route and
    // the scaled 1280px card canvas) it renders the real luxury-transparent
    // navbar instead, so a desktop preview never lacks nav links / cart.
    // The wrapper hides it below 64rem where the overlay already carries
    // the name + bag, so phone renders are unchanged.
    const transparentDesktopOnly = headerAxis === 'transparent' || headerAxis === 'transparent-overlay-hero';
    const live = interactive && demo;
    // Phase 5 Module 5A sticky fix (5B residual): the inner bars are
    // `position: sticky`, but StorefrontHeader's [data-header-preset]
    // wrapper is exactly header-sized, so a sticky bar inside it has
    // no room to stick — it scrolled away (top −752 @scroll 800 on the
    // demo route, −656 in the modal). The wrapper itself must be the
    // sticky element: it is a direct child of the tall MiniStorefront
    // root, so it parks at the top of the scroll container (the modal
    // scroller / the demo route's overflow-y-auto box, right under the
    // 48px preview bar). The inner bars stay sticky too (harmless,
    // same top-0). Trade-off: an announcement strip (h-9, only for
    // the 'announcement' header axis) sticks along with the navbar.
    const headerEl = (
      <StorefrontHeader
        preset={headerPresetForAxis(headerAxis)}
        mode="container"
        className="sticky top-0 z-40"
        storeName={theme.storeName}
        templateSlug={theme.template.id}
        niche={theme.niche}
        category={theme.template.category}
        tagline={theme.template.tag}
        categories={live ? demo.filterableCategories : theme.categories}
        activeCategory={live ? demo.activeCategory : theme.categories[0]}
        navItems={[
          { id: 'home', label: t('hero.003') },
          { id: 'products', label: t('studio.031') },
          { id: 'offers', label: t('studio.030') },
        ]}
        activeNav={live && demo.offersOnly ? 'offers' : 'home'}
        onNavigate={
          live
            ? (id) => {
                if (id === 'offers') {
                  demo.setOffersOnly(true);
                  scrollDemoTo('products');
                } else if (id === 'products') {
                  demo.setOffersOnly(false);
                  scrollDemoTo('products');
                } else {
                  demo.setOffersOnly(false);
                  scrollDemoTo('top');
                }
              }
            : undefined
        }
        onCategory={
          live
            ? (c) => {
                demo.setActiveCategory(c);
                scrollDemoTo('products');
              }
            : undefined
        }
        onOpenCart={live ? () => demo.setCartOpen(true) : undefined}
        onSearch={live ? () => demo.setSearchOpen(true) : undefined}
        onMenu={live ? () => demo.setMenuOpen(true) : undefined}
        onStoreLanguageChange={onStoreLangChange}
        cartCount={live ? demo.count : 2}
        cartTotal={
          live ? demo.subtotal : theme.products[0].price + theme.products[1 % theme.products.length].price
        }
        currency={storeCurrencyLabel('ج.م', storeLang)}
        announcement={theme.brandAnnouncement || (headerAxis === 'announcement' || headerAxis === 'announcement-ticker-glass' ? theme.template.tag : null)}
        logoUrl={theme.logoUrl}
        showStoreName={theme.showStoreNameWithLogo}
        accent={theme.accent}
        onAccent={theme.onAccent}
        cardBg={theme.cardBg}
        textColor={theme.textColor}
      />
    );
    // Module 4: the header pulses when an item is added (live badge
    // bounce — the count itself rolls via NumberFlow inside the header).
    // The pulse root is ALSO sticky (same reason as the header wrapper
    // above): it is header-sized, so a sticky header inside a static
    // pulse root could never stick. motion drops the transform once
    // the keyframes settle at scale 1, so sticky is unaffected.
    if (live) {
      return (
        <BouncePulse
          trigger={demo.addedAt}
          className={`sticky top-0 z-40 shrink-0 ${transparentDesktopOnly ? 'hidden @[64rem]:block' : ''}`}
        >
          {headerEl}
        </BouncePulse>
      );
    }
    if (transparentDesktopOnly) {
      return <div className="sticky top-0 z-40 hidden shrink-0 @[64rem]:block">{headerEl}</div>;
    }
    return headerEl;
  }
  const cartInHeader = axes.cart === 'header-only' || axes.cart === 'top-bar' || axes.cart === 'drawer';
  // Area B (2026-12-15): compact (cover phone + modal phone) headers
  // follow the same mobile contract as StorefrontHeader — brand
  // truncates inside a min-w-0 flex-1 slot, ONE language pill at the
  // end, NO inline nav links (split-nav previously rendered a category
  // link inline even at cover width; nav lives in the drawer/bottom
  // bar). The pill is cover-scaled below 22rem container and the real
  // 28px pill at phone width; it is a live button only when the surface
  // owns language state, otherwise a decorative span (static covers
  // must not carry dead/nested interactives).
  const { lang: compactLang } = useStoreLanguage();
  const pillLang: StoreLanguage = theme.template.id === 'inferno' && !onStoreLangChange ? 'en' : compactLang;
  const langPill = (dark: boolean) => {
    const cls = `flex h-[18px] min-w-[22px] shrink-0 items-center justify-center rounded-full border px-1.5 text-[8px] leading-none font-black whitespace-nowrap @[22rem]:h-[28px] @[22rem]:min-w-[28px] @[22rem]:px-2 @[22rem]:text-[11px] ${
      dark ? 'border-white/25 bg-white/10 text-white' : 'border-black/15 bg-black/5'
    }`;
    const label = pillLang === 'ar' ? 'EN' : 'ع';
    return onStoreLangChange ? (
      <button
        type="button"
        data-store-language-pill={pillLang}
        aria-label={pillLang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
        onClick={() => onStoreLangChange(pillLang === 'ar' ? 'en' : 'ar')}
        className={cls}
        style={dark ? undefined : { color: theme.textColor }}
      >
        {label}
      </button>
    ) : (
      <span aria-hidden="true" data-store-language-pill={pillLang} className={cls} style={dark ? undefined : { color: theme.textColor }}>
        {label}
      </span>
    );
  };
  const name = (
    <span data-header-brand="mobile" className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden @[22rem]:max-w-[170px]">
      <BrandLogoMark
        templateSlug={theme.template.id}
        niche={theme.niche}
        category={theme.template.category}
        storeName={theme.storeName}
        customLogoUrl={theme.logoUrl}
        size={20}
        background={theme.accentStrong}
        color={theme.onAccent}
      />
      {!(theme.logoUrl && theme.showStoreNameWithLogo === false) && (
        <span
          className="min-w-0 flex-1 truncate font-heading text-[10px] font-black tracking-wide @[22rem]:text-[15px]"
          style={{ color: theme.textColor }}
        >
          {theme.storeName}
        </span>
      )}
    </span>
  );
  const endCluster = (dark = false) => (
    <span className="flex shrink-0 items-center gap-1.5">
      {langPill(dark)}
      {cartInHeader ? <MiniBag theme={theme} compact={compact} interactive={interactive} /> : null}
    </span>
  );
  // (bagOrSpacer/navLinks removed Area B: end cluster = pill + bag,
  // no inline nav at any compact width.)
  // Phase 3 density: the header bar is h-12 max at full phone width
  // (≥22rem container), px-3.5, justify-between, gap-2, shrink-0. The
  // @[40rem] restores keep the desktop modal's original bar.
  const bar = (children: React.ReactNode) => (
    <div
      className="flex w-full shrink-0 items-center justify-between gap-2 overflow-hidden px-[clamp(10px,4cqw,16px)] py-2 @[22rem]:h-12 @[22rem]:px-3.5 @[22rem]:py-0 @[40rem]:h-auto @[40rem]:py-2"
      style={{ backgroundColor: theme.cardBg }}
    >
      {children}
    </div>
  );
  // 'transparent' overlays the hero; with no hero there is nothing to overlay, so fall back to minimal.
  const header = (axes.header === 'transparent' || axes.header === 'transparent-overlay-hero') && axes.hero === 'none' ? 'minimal' : axes.header;
  switch (header) {
    case 'transparent':
    case 'transparent-overlay-hero':
      return null;
    case 'logo-only':
    case 'centered':
    case 'luxury-centered-editorial':
    case 'broadsheet-ink-masthead':
    case 'minimal-corner-docks':
      return bar(
        <>
          {name}
          {endCluster()}
        </>,
      );
    case 'hamburger':
    case 'split-dynamic-island':
      return bar(
        <>
          <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <Menu className="h-3.5 w-3.5 shrink-0 @[22rem]:h-5 @[22rem]:w-5" strokeWidth={1.75} style={{ color: theme.textColor }} />
            {name}
          </span>
          {endCluster()}
        </>,
      );
    case 'minimal':
    case 'compact':
    case 'apple-liquid-glass':
    case 'frosted-edge-glass':
      return (
        <div
          className="flex shrink-0 flex-col px-[clamp(10px,4cqw,16px)] pt-2"
          style={{ backgroundColor: theme.cardBg }}
        >
          <div className="flex w-full items-center justify-between gap-2 overflow-hidden">
            {name}
            {endCluster()}
          </div>
          <span className="mt-1.5 h-0.5 w-8 rounded-full" style={{ backgroundColor: theme.accent }} />
        </div>
      );
    case 'dark-bar':
    case 'obsidian-floating-bar':
      return (
        <div
          className="flex w-full shrink-0 items-center justify-between gap-2 overflow-hidden px-[clamp(10px,4cqw,16px)] py-2 @[22rem]:h-12 @[22rem]:px-3.5 @[22rem]:py-0 @[40rem]:h-auto @[40rem]:py-2"
          style={{ backgroundColor: '#111111' }}
        >
          <span data-header-brand="mobile" className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden @[22rem]:max-w-[170px]">
            <BrandLogoMark templateSlug={theme.template.id} niche={theme.niche} category={theme.template.category} storeName={theme.storeName} customLogoUrl={theme.logoUrl} size={20} background={theme.accentStrong} color={theme.onAccent} />
            {!(theme.logoUrl && theme.showStoreNameWithLogo === false) && (
              <span className="min-w-0 flex-1 truncate font-heading text-[10px] font-black tracking-wide text-white @[22rem]:text-[15px]">{theme.storeName}</span>
            )}
          </span>
          {endCluster(true)}
        </div>
      );
    case 'announcement':
    case 'announcement-ticker-glass':
      return (
        <div className="flex shrink-0 flex-col" style={{ backgroundColor: theme.cardBg }}>
          <div
            className="flex items-center justify-center truncate px-2 py-0.5 text-[7px] font-black"
            style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
          >
            {theme.template.tag}
          </div>
          <div className="flex w-full items-center justify-between gap-2 overflow-hidden px-[clamp(10px,4cqw,16px)] py-1.5 @[22rem]:px-3.5 @[22rem]:py-1 @[40rem]:py-1.5">
            {name}
            {endCluster()}
          </div>
        </div>
      );
    case 'split-nav':
      // No inline nav on mobile (Area B) — split-nav identity is a
      // desktop structure; compact keeps brand + pill/bag end cluster.
      return bar(
        <>
          {name}
          {endCluster()}
        </>,
      );
    case 'standard':
    case 'command-search-header':
    default:
      return bar(
        <>
          {name}
          {endCluster()}
        </>,
      );
  }
};

/** Hero in the preset's own variant. 'none' = no hero, products first.
 * The cover keeps previewImage — it IS the cover (see the file header);
 * only the product thumbs below it had to stop repeating it.
 *
 * Layout contract (C1): generous, agency-grade MIN-heights in container
 * units — never thin strips. The desktop modal was 1280×80 (16:1); the
 * modal phone hero was 64px. cqw resolves against the mini storefront
 * root (the @container), so the hero scales with the render width at any
 * viewport: ~117px on a 390px phone, 320px max on a 1280px modal.
 * `stage` (desktop-stage window) keeps a shorter hero so the footer
 * survives the scaled canvas's pan window. */
const MiniHero: React.FC<MiniProps> = ({ theme, compact, stage, interactive, onStoreLangChange }) => {
  const { axes } = theme;
  const { t } = useLanguage();
  const { lang: storeLang, st } = useStoreLanguage();
  const demo = useDemoStore();
  // HD media (2026-12-12): `interactive` is the ONLY full-scale context
  // (preview modal / demo route) — image-led variants there render
  // SmartHeroBanner (hero-desktop/hero-mobile slot by measured
  // container, Mode A full-bleed / Mode B split for soft sources).
  // Gallery cards, the 1280px scaled stage and phone frames are NOT
  // full-scale: they keep the mini hero below on the product-card slot
  // (max 960w srcSet), so 12+ cards never fetch a 2048px hero.
  const full = !!interactive;
  // First-fold architectures (6+2): the interactive demo/modal hero is
  // the SAME architecture the cover scales down and the live generic
  // store renders — one structure per template across card, demo and
  // bought store. axes.hero 'none' keeps no hero; static/mini renders
  // below are untouched (covers no longer use MiniHero at all).
  if (full && axes.hero !== 'none') {
    const heroProps = coverHeroProps(theme, undefined, storeLang, t);
    return (
      <StorefrontFirstFold
        externalHeader
        // Responsive, never forced desktop (2026-12-23 proportions):
        // the public demo on a real phone (compact=false) used to
        // squeeze the desktop tree into 393px and crush the hero
        // headline. 'responsive' measures the actual container, so
        // a phone gets the mobile tree, a wide demo/modal the
        // desktop tree, and a scaled 1280 miniature (layout width
        // 1280) stays desktop. Covers never reach this branch
        // (full = interactive only), so cover == first fold holds.
        layout={compact ? 'mobile' : 'responsive'}
        {...heroProps}
        lang={storeLang}
        ctaLabel={heroCtaLabel(theme, storeLang)}
        onCta={demo ? () => scrollDemoTo('products') : undefined}
        onSearch={demo ? () => demo.setSearchOpen(true) : undefined}
        onCategory={
          demo
            ? (c) => {
                demo.setActiveCategory(c);
                scrollDemoTo('products');
              }
            : undefined
        }
      />
    );
  }
  // App-like / products-first templates (axes.hero 'none' — Safo's
  // gallery-3, Kicks' vault preset): no full hero by design, but
  // the interactive first fold still needs a real heading block —
  // it previously rendered NO h1/h2, no subtitle and no CTA, so
  // the page had no document heading at all. A slim intro band
  // (eyebrow + h1 + subtitle + CTA, explicit 1380 column) keeps
  // products visible in the first fold and the template's
  // products-first character. Interactive only: covers/static
  // mini renders keep hero 'none' byte-identical.
  if (full && axes.hero === 'none') {
    const intro = coverHeroProps(theme, undefined, storeLang, t);
    return (
      <section
        data-hero-intro-band
        className="shrink-0"
        style={{ backgroundColor: theme.bgPage, boxShadow: `inset 0 -3px 0 ${theme.accent}` }}
      >
        <div className="mx-auto w-full max-w-[1380px] px-4 pt-6 pb-5 @[64rem]:px-8 @[64rem]:pt-10 @[64rem]:pb-8">
          <AccentChip theme={theme}>{storeLang === 'en' && !theme.brandAdapted ? tplBadge(theme.template, t) : theme.template.tag}</AccentChip>
          <h1
            data-hero-headline
            className="mt-3 max-w-[820px] font-heading text-[30px] leading-[1.2] font-black text-balance break-words @[64rem]:text-[52px] @[64rem]:leading-[1.12]"
            style={{ color: theme.coverTextOnPage }}
          >
            {intro.headline}
          </h1>
          {intro.subtitle ? (
            <p
              data-hero-subtitle
              className="mt-2 line-clamp-2 max-w-[640px] text-[15px] leading-relaxed font-bold break-words @[64rem]:text-[17px]"
              style={{ color: theme.muted }}
            >
              {intro.subtitle}
            </p>
          ) : null}
          {demo ? (
            <button
              type="button"
              data-hero-cta
              onClick={() => scrollDemoTo('products')}
              className="mt-4 inline-flex h-[46px] items-center rounded-full px-6 text-sm font-black whitespace-nowrap @[64rem]:h-[52px] @[64rem]:px-7 @[64rem]:text-[15px]"
              style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
            >
              {heroCtaLabel(theme, storeLang)} {storeLang === 'en' ? '→' : '←'}
            </button>
          ) : null}
        </div>
      </section>
    );
  }
  const img = (extra?: string) => (
    <CoverSmartImage
      src={theme.previewImage}
      slot="product-card"
      alt={templateDisplayName(theme.template.nameEn)}
      className={`absolute inset-0 h-full w-full object-cover ${extra ?? ''}`}
      loading="lazy"
    />
  );
  // Transparent header overlays the hero (white store name + bag on the
  // image) below 64rem; at desktop widths MiniHeader renders the real
  // luxury-transparent navbar instead, so the overlay hides there.
  // Module 3: the transparent overlay IS the mobile header, so it
  // follows the same contract — h-[52px] w-full overflow-hidden px-3
  // grid-cols-[auto_1fr_auto], brand max-w-[140px] truncate, end =
  // 28px lang pill + 32px cart + 32px menu. No search icon (drawer /
  // bottom bar own search), no inline nav.
  const overlayHead =
    axes.header === 'transparent' || axes.header === 'transparent-overlay-hero' ? (
      <div
        data-header-mobile=""
        className="absolute inset-x-0 top-0 z-10 grid h-[52px] w-full grid-cols-[auto_1fr_auto] items-center gap-2 overflow-hidden bg-gradient-to-b from-black/50 via-black/25 to-transparent px-3 @[64rem]:hidden"
      >
        <span data-header-brand="mobile" className="flex max-w-[140px] min-w-0 items-center gap-1.5 overflow-hidden">
          {theme.logoUrl && (
            <BrandLogoMark templateSlug={theme.template.id} niche={theme.niche} category={theme.template.category} storeName={theme.storeName} customLogoUrl={theme.logoUrl} size={28} background={theme.accentStrong} color={theme.onAccent} surfaceColor="#101014" />
          )}
          {!(theme.logoUrl && theme.showStoreNameWithLogo === false) && (
            <span className="truncate font-heading text-[15px] font-black tracking-wide text-white drop-shadow">
              {theme.storeName}
            </span>
          )}
        </span>
        <span aria-hidden="true" className="min-w-0" />
        <span className="flex shrink-0 items-center gap-1.5">
          <StoreLanguagePill dark value={storeLang} onChange={onStoreLangChange} />
          <MiniBag theme={theme} compact={compact} interactive={interactive} />
          {interactive && demo && (
            <button
              type="button"
              aria-label={st('القائمة')}
              aria-haspopup="dialog"
              data-header-menu="mobile"
              onClick={() => demo.setMenuOpen(true)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur-sm"
            >
              <Menu className="h-5 w-5" strokeWidth={2} />
            </button>
          )}
        </span>
      </div>
    ) : null;
  const tag = <AccentChip theme={theme}>{storeLang === 'en' && !theme.brandAdapted ? tplBadge(theme.template, t) : theme.template.tag}</AccentChip>;
  // (heroName/desc overlay stack removed Module 3: covers use the
  // flex coverHero text band; full uses SmartHeroBanner.)
  // Phase 5 Module 5A desktop hero (container >=64rem — the 1352px
  // desktop modal): the desktop-only CTA + subtitle, hidden below
  // 64rem so phone / stage renders are byte-identical. Interactive
  // mode scrolls to the products; static mode renders a span.
  const desktopCta = interactive && demo ? (
    <button
      type="button"
      onClick={() => scrollDemoTo('products')}
      className="hero-cascade-160 mt-3 hidden h-12 min-h-[42px] items-center rounded-full px-7 text-[15px] font-black whitespace-nowrap @[64rem]:inline-flex"
      style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
    >
      {heroCtaLabel(theme, storeLang)}
    </button>
  ) : (
    <span
      className="mt-3 hidden h-12 items-center rounded-full px-7 text-[15px] font-black whitespace-nowrap @[64rem]:inline-flex"
      style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
    >
      {heroCtaLabel(theme, storeLang)}
    </span>
  );
  // Phase 5 Module 5A: desktop hero frame — inset rounded-24 card
  // (max-w-7xl scale at the 1352px modal width) instead of a
  // full-bleed ribbon. Below 64rem the frame classes are inert.
  const desktopFrame = ` ${DESKTOP_CARD_BAND} @[64rem]:mt-6 @[64rem]:rounded-[24px]`;
  // Phase 3 density: at full phone width (≥22rem container) the image
  // hero is 215px tall (205–235 range) with a bottom auto-scrim
  // (from-black/75 via-black/25), h1 19px / subtitle 11.5px line-clamp-2.
  // `stage` (desktop-stage window) keeps the shorter hero. The @[40rem]
  // restores keep the DESKTOP modal byte-identical (hero 320px): the
  // @[22rem] rule would otherwise win there too, since the desktop
  // container is also ≥22rem (@[40rem] sorts after @[22rem] in CSS).
  // Module 1 hero cap (full-scale only): h-[440px] at a 1024 container,
  // 480px at 1280 — wins over SmartHeroBanner Mode A aspect/max-h and
  // the old 520/460 desktop min-heights. Cards/stage keep theirs.
  const deskCap = '@[64rem]:min-h-[480px] @[80rem]:min-h-[540px]';
  const tall = stage ? 'min-h-[15cqw]' : `min-h-[clamp(72px,30cqw,320px)] @[22rem]:min-h-[215px] @[40rem]:min-h-[clamp(72px,30cqw,320px)] ${full ? deskCap : '@[64rem]:min-h-[520px]'}`;
  const short = stage ? 'min-h-[13cqw]' : `min-h-[clamp(56px,22cqw,320px)] @[22rem]:min-h-[205px] @[40rem]:min-h-[clamp(56px,22cqw,320px)] ${full ? deskCap : '@[64rem]:min-h-[460px]'}`;
  const textOnly = stage ? 'min-h-[12cqw]' : `min-h-[clamp(48px,16cqw,140px)] ${full ? deskCap : '@[64rem]:min-h-[460px]'}`;
  const countdownH = stage ? 'min-h-[14cqw]' : `min-h-[clamp(64px,26cqw,260px)] @[22rem]:min-h-[215px] @[40rem]:min-h-[clamp(64px,26cqw,260px)] ${full ? deskCap : '@[64rem]:min-h-[460px]'}`;
  // Full-scale image-led hero via SmartHeroBanner. Mobile geometry is
  // the existing mini-hero height class (its @[64rem] part is inert
  // below a 1024px container); desktop geometry is Mode A/B. The CTA
  // stays desktop-container-only, exactly like desktopCta above.
  const smartHero = (
    scrim: SmartHeroScrim,
    align: SmartHeroAlign,
    mobileH: string,
    opts?: { subtitle?: React.ReactNode; subtitleDesktopOnly?: boolean; children?: React.ReactNode },
  ) => (
    <SmartHeroBanner
      src={theme.previewImage}
      alt={templateDisplayName(theme.template.nameEn)}
      title={theme.storeName}
      subtitle={opts?.subtitle}
      subtitleClassName={opts?.subtitleDesktopOnly ? 'hidden @[64rem]:block' : undefined}
      badge={tag}
      ctaLabel={heroCtaLabel(theme, storeLang)}
      ctaVisibility="desktop-container"
      onCta={demo ? () => scrollDemoTo('products') : undefined}
      accent={theme.accentStrong}
      onAccent={theme.onAccent}
      surface={theme.cardBg}
      textColor={theme.textColor}
      scrim={scrim}
      align={align}
      className={`${DESKTOP_CARD_BAND} @[64rem]:mt-6 @[64rem]:h-[480px] @[64rem]:min-h-[480px] @[80rem]:h-[540px]`}
      mobileClassName={mobileH}
    >
      {overlayHead}
      {opts?.children}
    </SmartHeroBanner>
  );

  // Module 3 showcase cover (2026-12-13): STRICT flex separation on
  // covers — every non-full render (dual-phone home, scaled 1280px
  // desktop stage, collage) splits the image-led hero into an image
  // band + a text band below it. No store name, Arabic description,
  // tag chip or CTA ever floats across the hero photo, and the text
  // band is in-flow so the title can never clip against the hero's
  // overflow-hidden top edge (the old absolute bottom-0 stack clipped
  // 48px titles in the 192px stage hero — Sitra/Naseem screenshots in
  // research/5-module-2026-12-13/workerB/). The full interactive
  // storefront (modal / demo route) keeps the overlay SmartHeroBanner.
  // Transparent-header covers get a static name+bag row above the hero
  // instead of the white overlay head on the photo.
  const coverHead =
    !full && (axes.header === 'transparent' || axes.header === 'transparent-overlay-hero') && axes.hero !== 'none' ? (
      <div
        data-header-mobile=""
        className="flex w-full shrink-0 items-center justify-between gap-2 overflow-hidden px-2.5 py-1.5 @[64rem]:hidden"
        style={{ backgroundColor: theme.bgPage }}
      >
        <span
          data-header-brand="mobile"
          className="min-w-0 flex-1 truncate font-heading text-[11px] font-black tracking-wide"
          style={{ color: theme.coverTextOnPage }}
        >
          {theme.storeName}
        </span>
        {/* Single language pill (Area B) — decorative span on static
            covers, same contract as compact MiniHeader. */}
        <span
          aria-hidden="true"
          data-store-language-pill={theme.template.id === 'inferno' ? 'en' : storeLang}
          className="flex h-[18px] min-w-[22px] shrink-0 items-center justify-center rounded-full border border-black/15 bg-black/5 px-1.5 text-[8px] leading-none font-black whitespace-nowrap"
          style={{ color: theme.coverTextOnPage }}
        >
          {(theme.template.id === 'inferno' ? 'en' : storeLang) === 'ar' ? 'EN' : 'ع'}
        </span>
        <MiniBag theme={theme} compact={compact} />
      </div>
    ) : null;
  // Staggered dual-phone mobile cover (gallery right phone + collage
  // phone): compact, non-stage, non-interactive ONLY — the desktop
  // 16:10 stage (compact=false / stage), modal and demo route (full)
  // render exactly as before. On the cover phone the headline is
  // capped at 28 chars (coverHeadline), the CTA is compact and shares
  // one row with the headline, and the hero image band gets a floor
  // height — together they keep hero image + headline + CTA above the
  // stage's crop fold instead of the text band collapsing the image.
  const coverCompact = !!compact && !stage && !full;
  const coverHeadlineText = coverCompact
    ? coverHeadline(theme.template.description)
    : theme.template.description;
  const coverTall = stage
    ? 'min-h-[17.5cqw]'
    : `min-h-[clamp(92px,34cqw,320px)] @[22rem]:min-h-[215px] @[40rem]:min-h-[clamp(92px,34cqw,320px)] @[64rem]:min-h-[520px]`;
  const coverShort = stage
    ? 'min-h-[15.5cqw]'
    : `min-h-[clamp(84px,30cqw,320px)] @[22rem]:min-h-[205px] @[40rem]:min-h-[clamp(84px,30cqw,320px)] @[64rem]:min-h-[460px]`;
  const coverHero = (opts?: {
    height?: string;
    darkBand?: boolean;
    accentEdge?: boolean;
    extra?: React.ReactNode;
  }) => (
    <>
      {coverHead}
      <div
        data-fx-hero
        data-cover-hero="flex"
        className={`flex shrink-0 flex-col overflow-hidden ${opts?.height ?? coverTall}${desktopFrame}`}
        style={{
          backgroundColor: opts?.darkBand ? '#111111' : theme.cardBg,
          boxShadow: opts?.accentEdge ? `inset 0 -3px 0 ${theme.accent}` : undefined,
        }}
      >
        <div
          data-cover-hero-image={coverCompact || undefined}
          className={`relative flex-1 overflow-hidden ${coverCompact ? 'min-h-[52px]' : 'min-h-0'}`}
        >
          {img()}
        </div>
        <div className={`flex shrink-0 flex-col @[64rem]:gap-1.5 @[64rem]:p-5 ${coverCompact ? 'gap-0.5 p-2' : 'gap-1 p-2.5'}`}>
          <div className="flex min-w-0 items-center gap-2">
            {tag}
            <div
              className="min-w-0 truncate font-heading text-[13px] font-black leading-tight line-clamp-1 @[22rem]:text-[18px] @[40rem]:text-base @[64rem]:text-[32px] @[64rem]:leading-[1.15]"
              style={{ color: opts?.darkBand ? '#FFFFFF' : theme.coverText }}
            >
              {theme.storeName}
            </div>
            {opts?.extra}
          </div>
          {/* Module 5: sub clamp-2 11px + CTA h-[30px] px-3.5
              text-[11px] in the flex text band at every cover size
              (stacked on card phones, one row from phone width up);
              desktop container keeps the larger row. */}
          <div
            className={
              coverCompact
                ? 'flex flex-row items-center gap-2'
                : 'flex flex-col items-start gap-1.5 @[22rem]:flex-row @[22rem]:items-center @[22rem]:gap-3 @[64rem]:gap-4'
            }
          >
            <p
              data-cover-headline={coverCompact || undefined}
              className={`min-w-0 flex-1 font-bold leading-snug line-clamp-2 @[64rem]:text-[15px] ${coverCompact ? 'text-[10px]' : 'text-[11px]'}`}
              style={{ color: opts?.darkBand ? '#FFFFFF' : theme.coverText }}
            >
              {coverHeadlineText}
            </p>
            <span
              data-cover-cta={coverCompact || undefined}
              className={`inline-flex shrink-0 items-center rounded-full font-black whitespace-nowrap @[64rem]:h-10 @[64rem]:px-6 @[64rem]:text-[14px] ${
                coverCompact ? 'h-[22px] px-2.5 text-[9px]' : 'h-[30px] px-3.5 text-[11px]'
              }`}
              style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
            >
              {heroCtaLabel(theme, storeLang)}
            </span>
          </div>
        </div>
      </div>
    </>
  );
  switch (axes.hero) {
    case 'none':
      return null;
    case 'banner':
      if (full) {
        return smartHero('rtl', 'start', short, {
          subtitle: theme.template.description,
          subtitleDesktopOnly: true,
        });
      }
      return coverHero({ height: coverShort });
    case 'full-bleed':
      if (full) {
        return smartHero('bottom', 'bottom', tall, { subtitle: theme.template.description });
      }
      return coverHero();
    case 'split':
    case 'split-reverse': {
      // Already a split studio layout — the image never stretches
      // full-bleed, so no Mode A/B classification is needed. Full-scale
      // gets an eager hero fetch sized to the half column; cards stay
      // on the capped product-card slot, lazy.
      const textSide = (
        <div className="flex min-w-0 flex-col items-start justify-center gap-1 p-2.5 @[64rem]:gap-3 @[64rem]:p-8" style={{ backgroundColor: theme.cardBg }}>
          {tag}
          <div
            className="truncate font-heading text-[11px] font-black leading-snug line-clamp-1 @[22rem]:text-[18px] @[22rem]:leading-[1.2] @[40rem]:text-[13px] @[64rem]:text-[48px] @[64rem]:leading-[1.15]"
            style={{ color: theme.coverText }}
          >
            {theme.storeName}
          </div>
          <p data-cover-headline={coverCompact || undefined} className="line-clamp-2 text-[8px] font-bold leading-relaxed opacity-100 @[22rem]:text-[11px] @[22rem]:leading-[1.45] @[40rem]:text-[8px] @[64rem]:max-w-xl @[64rem]:text-lg" style={{ color: theme.coverText }}>
            {coverHeadlineText}
          </p>
          {interactive && demo ? (
            <button
              type="button"
              onClick={() => scrollDemoTo('products')}
              className="mt-0.5 inline-flex w-fit items-center rounded-full px-2 py-1 text-[7px] font-black whitespace-nowrap @[22rem]:h-[30px] @[22rem]:px-3.5 @[22rem]:py-0 @[22rem]:text-[11px] @[40rem]:h-auto @[40rem]:px-2 @[40rem]:py-1 @[40rem]:text-[8px] @[64rem]:h-12 @[64rem]:px-7 @[64rem]:py-0 @[64rem]:text-[15px]"
              style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
            >
              {heroCtaLabel(theme, storeLang)}
            </button>
          ) : (
            <span
              className="mt-0.5 inline-flex w-fit items-center rounded-full px-2 py-1 text-[7px] font-black whitespace-nowrap @[22rem]:h-[30px] @[22rem]:px-3.5 @[22rem]:py-0 @[22rem]:text-[11px] @[40rem]:h-auto @[40rem]:px-2 @[40rem]:py-1 @[40rem]:text-[8px] @[64rem]:h-12 @[64rem]:px-7 @[64rem]:py-0 @[64rem]:text-[15px]"
              style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
            >
              {heroCtaLabel(theme, storeLang)}
            </span>
          )}
        </div>
      );
      const imgSide = (
        <div className="relative min-h-0 overflow-hidden">
          {full ? (
            <CoverSmartImage
              src={theme.previewImage}
              slot="product-card"
              sizes="(max-width: 1024px) 50vw, 640px"
              alt={templateDisplayName(theme.template.nameEn)}
              className="absolute inset-0 h-full w-full object-cover"
              loading="eager"
              fetchPriority="high"
            />
          ) : (
            img()
          )}
        </div>
      );
      return (
        <>
        {coverHead}
        <div data-fx-hero
          className={`relative grid shrink-0 grid-cols-2 overflow-hidden ${tall}${desktopFrame}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          {axes.hero === 'split-reverse' ? (
            <>
              {imgSide}
              {textSide}
            </>
          ) : (
            <>
              {textSide}
              {imgSide}
            </>
          )}
          {full ? overlayHead : null}
        </div>
        </>
      );
    }
    case 'dark':
      if (full) {
        return smartHero('dark', 'bottom', tall, { subtitle: theme.template.description });
      }
      return coverHero({ darkBand: true });
    case 'gradient':
      if (full) {
        return smartHero('gradient', 'bottom', tall);
      }
      return coverHero({ accentEdge: true });
    case 'minimal-text':
      // Text-only by design — no image to optimize.
      return (
        <>
        {coverHead}
        <div data-fx-hero
          className={`flex shrink-0 flex-col items-start justify-center gap-1 px-[clamp(10px,4cqw,16px)] @[64rem]:gap-2 @[64rem]:px-8 @[64rem]:py-6 ${DESKTOP_BAND} ${textOnly}`}
          style={{ backgroundColor: theme.bgPage }}
        >
          <div
            className="max-w-full font-heading text-[12px] font-black line-clamp-2 @[40rem]:text-sm @[64rem]:text-[48px] @[64rem]:leading-[1.15]"
            style={{ color: theme.coverTextOnPage }}
          >
            {theme.storeName}
          </div>
          <p data-cover-headline={coverCompact || undefined} className="w-full truncate text-[7px] font-bold @[40rem]:text-[8px] @[64rem]:max-w-xl @[64rem]:text-lg @[64rem]:whitespace-normal @[64rem]:line-clamp-2" style={{ color: theme.muted }}>
            {coverHeadlineText}
          </p>
          <span className="h-0.5 w-8 rounded-full" style={{ backgroundColor: theme.accent }} />
          {desktopCta}
        </div>
        </>
      );
    case 'countdown': {
      const boxes = (
        <div className="absolute top-14 left-2.5 z-10 flex shrink-0 gap-1 @[64rem]:top-8 @[64rem]:left-8" dir="ltr">
          {['05', '12', '30'].map((v) => (
            <span
              key={v}
              className="rounded-md bg-white/95 px-1.5 py-1 tabular-nums text-[8px] font-black @[64rem]:px-3 @[64rem]:py-2 @[64rem]:text-base"
              style={{ color: theme.priceColor }}
            >
              {v}
            </span>
          ))}
        </div>
      );
      if (full) {
        return smartHero('dark', 'start', countdownH, {
          subtitle: theme.template.tag,
          children: boxes,
        });
      }
      return coverHero({
        height: stage ? 'min-h-[16.5cqw]' : coverTall,
        extra: (
          <span className="ms-auto flex shrink-0 gap-1" dir="ltr">
            {['05', '12', '30'].map((v) => (
              <span
                key={v}
                className="rounded-md px-1.5 py-0.5 tabular-nums text-[8px] font-black @[64rem]:px-2.5 @[64rem]:py-1 @[64rem]:text-sm"
                style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
              >
                {v}
              </span>
            ))}
          </span>
        ),
      });
    }
    case 'slider':
    default:
      if (full) {
        return smartHero('bottom', 'bottom', tall, {
          subtitle: theme.template.description,
          children: (
            <div className="absolute top-14 right-2 z-10 flex gap-1 @[64rem]:top-8 @[64rem]:right-8" dir="ltr">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-1 w-1 rounded-full @[64rem]:h-2 @[64rem]:w-2"
                  style={{ backgroundColor: i === 0 ? theme.accent : 'rgba(255,255,255,0.6)' }}
                />
              ))}
            </div>
          ),
        });
      }
      return coverHero({
        extra: (
          <span className="ms-auto flex shrink-0 gap-1" dir="ltr" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="h-1.5 w-1.5 rounded-full @[64rem]:h-2 @[64rem]:w-2"
                style={{ backgroundColor: i === 0 ? theme.accent : withAlpha(theme.textColor, 0.3) }}
              />
            ))}
          </span>
        ),
      });
  }
};

/** Category navigation in the preset's own variant.
 * Tiles show the REAL product photo for that category (one distinct src
 * per tile) — never the hero image with a hue filter again. Tiles are
 * aspect-[16/10] (the old h-11/h-12 strip was 416×48, 8.67:1, in the
 * desktop modal); circles stay round via aspect-square at a clamped
 * width so they never become ellipses or overflow narrow phones. */
const MiniCategories: React.FC<MiniProps> = ({ theme, compact, t, interactive }) => {
  const { axes } = theme;
  const demo = useDemoStore();
  // Module 4: the interactive variant (buttons that live-filter).
  if (interactive && demo) {
    return <MiniCategoriesInteractive theme={theme} compact={compact} t={t} interactive />;
  }
  const all = [0, 1, 2, 3].map((i) => theme.categories[i % theme.categories.length]);
  const wrap = (children: React.ReactNode) => (
    <div
      className="flex shrink-0 items-center gap-[clamp(4px,2cqw,8px)] overflow-hidden px-[clamp(10px,4cqw,16px)] py-1.5 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px] @[64rem]:px-8"
      style={{ backgroundColor: theme.bgPage }}
    >
      {children}
    </div>
  );
  switch (axes.categories) {
    case 'text-links':
      return wrap(
        all.slice(0, compact ? 2 : 4).map((c, i) => (
          <span
            key={`${c}-${i}`}
            className="truncate text-[8px] font-bold @[40rem]:text-[9px] @[64rem]:text-sm"
            style={{
              color: i === 0 ? theme.accentText : theme.muted,
              
              textDecoration: i === 0 ? 'underline' : 'none',
              textUnderlineOffset: 3,
            }}
          >
            {c}
          </span>
        )),
      );
    case 'tiles':
    case 'circles':
    case 'scroll-cards': {
      const round = axes.categories === 'circles';
      return (
        <div
          className="grid shrink-0 grid-cols-3 gap-[clamp(6px,3cqw,12px)] px-[clamp(10px,4cqw,16px)] py-1.5 @[64rem]:grid-cols-4 @[64rem]:gap-6 @[64rem]:px-8 @[64rem]:py-6 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px]"
          style={{ backgroundColor: theme.bgPage }}
        >
          {all.slice(0, 4).map((c, i) => {
            const used = new Set(
              all.slice(0, i).map((prev) =>
                (theme.products.find((x) => x.category === prev) ?? theme.products[0])?.imageUrl,
              ),
            );
            const exact = theme.products.filter((x) => x.category === c);
            const p =
              exact.find((x) => !used.has(x.imageUrl)) ??
              theme.products.find((x) => !used.has(x.imageUrl)) ??
              exact[0] ??
              theme.products[i % theme.products.length];
            // Module 3 cover rule: category label sits BELOW the photo
            // in flex flow, never across it (was white text on a
            // black/35 wash over the tile image).
            return (
              <div
                key={`${c}-${i}`}
                className={`flex min-w-0 flex-col ${i >= 3 ? 'hidden @[64rem]:flex' : ''}`}
              >
                <div
                  className={`relative overflow-hidden ${
                    round
                      ? 'mx-auto aspect-square w-[min(100%,clamp(48px,20cqw,120px))] rounded-full'
                      : 'aspect-[16/10] rounded-xl'
                  }`}
                >
                  <CoverSmartImage
                    src={p.imageUrl}
                    alt={c}
                    className="absolute inset-0 h-full w-full object-cover"
                    loading="lazy"
                  />
                </div>
                <span
                  className="truncate pt-1 text-center text-[7px] font-black @[40rem]:text-[8px] @[64rem]:pt-2 @[64rem]:text-sm"
                  style={{ color: theme.coverTextOnPage }}
                >
                  {c}
                </span>
              </div>
            );
          })}
        </div>
      );
    }
    case 'tabs':
      return (
        <div
          className="flex shrink-0 items-center gap-3 overflow-hidden border-b px-[clamp(10px,4cqw,16px)] py-1.5 @[64rem]:gap-6 @[64rem]:px-8 @[64rem]:py-3 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px]"
          style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
        >
          {all.slice(0, compact ? 2 : 4).map((c, i) => (
            <span
              key={`${c}-${i}`}
              className="truncate border-b-2 pb-0.5 text-[8px] font-black @[40rem]:text-[9px] @[64rem]:text-sm"
              style={{
                color: i === 0 ? theme.accentText : theme.muted,
                borderColor: i === 0 ? theme.accentText : 'transparent',
                
              }}
            >
              {c}
            </span>
          ))}
        </div>
      );
    case 'select':
      // Static twin of the interactive pills strip above — no native
      // select chrome on gallery cards either.
      return (
        <div
          className="no-scrollbar flex shrink-0 items-center gap-[clamp(4px,2cqw,8px)] overflow-x-auto px-[clamp(10px,4cqw,16px)] py-1.5 @[22rem]:gap-1.5 @[22rem]:px-3 @[22rem]:py-2.5 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px] @[64rem]:px-8"
          style={{ backgroundColor: theme.bgPage }}
        >
          {['الكل', ...all].slice(0, compact ? 2 : 5).map((c, i) => (
            <span
              key={`${c}-${i}`}
              className="inline-flex shrink-0 items-center truncate rounded-full px-2 py-0.5 text-[7px] font-black whitespace-nowrap @[22rem]:h-[28px] @[22rem]:px-3 @[22rem]:py-0 @[22rem]:text-[11px] @[40rem]:text-[8px] @[64rem]:h-10 @[64rem]:px-5 @[64rem]:text-sm"
              style={
                i === 0
                  ? { backgroundColor: theme.accentStrong, color: theme.onAccent }
                  : {
                      backgroundColor: theme.cardBg,
                      color: theme.textColor,
                      border: `1px solid ${withAlpha(theme.textColor, 0.2)}`,
                    }
              }
            >
              {c}
            </span>
          ))}
        </div>
      );
    case 'list':
    case 'vertical':
      return (
        <div
          className="flex shrink-0 flex-col gap-1 px-[clamp(10px,4cqw,16px)] py-1.5 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px] @[64rem]:px-8"
          style={{ backgroundColor: theme.bgPage }}
        >
          {all.slice(0, 2).map((c, i) => (
            <div key={`${c}-${i}`} className="flex items-center gap-1.5">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: i === 0 ? theme.accent : withAlpha(theme.textColor, 0.35) }}
              />
              <span
                className="truncate text-[8px] font-bold"
                style={{ color: theme.textColor, opacity: i === 0 ? 1 : 0.7 }}
              >
                {c}
              </span>
            </div>
          ))}
        </div>
      );
    case 'pills':
    case 'chips-outline':
    default:
      // Phase 3 density: a single scrollable pill row — gap-1.5,
      // py-2.5 px-3, each pill h-[28px] px-3 text-[11px] at full phone
      // width (≥22rem container), no-scrollbar.
      return (
        <div
          className="no-scrollbar flex shrink-0 items-center gap-[clamp(4px,2cqw,8px)] overflow-x-auto px-[clamp(10px,4cqw,16px)] py-1.5 @[22rem]:gap-1.5 @[22rem]:px-3 @[22rem]:py-2.5 @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[1200px] @[64rem]:px-8"
          style={{ backgroundColor: theme.bgPage }}
        >
          {all.slice(0, compact ? 2 : 4).map((c, i) => (
            <span
              key={`${c}-${i}`}
              className={`inline-flex shrink-0 items-center truncate rounded-full px-2 py-0.5 text-[7px] font-black whitespace-nowrap @[22rem]:h-[28px] @[22rem]:px-3 @[22rem]:py-0 @[22rem]:text-[11px] @[40rem]:text-[8px] @[64rem]:h-10 @[64rem]:px-5 @[64rem]:text-sm ${
                axes.categories === 'chips-outline' && i !== 0 ? 'border' : ''
              }`}
              style={
                i === 0
                  ? { backgroundColor: theme.accentStrong, color: theme.onAccent }
                  : {
                      backgroundColor: theme.cardBg,
                      color: theme.textColor,
                      borderColor: withAlpha(theme.textColor, 0.2),
                    }
              }
            >
              {c}
            </span>
          ))}
        </div>
      );
  }
};

/** Product listing in the preset's own variant.
 *
 * Layout contract (C1): every thumb renders the REAL product.imageUrl
 * (never the hero image again); thumbs are aspect-locked via
 * ProductMiniCard (4/5 or square) with object-cover — the old fixed
 * h-8/h-9/h-10/h-16 stretched thumbs are gone. The grids size to their
 * content and flow top-to-bottom: no flex-1, no content-center, no
 * justify-evenly — the products wrapper in MiniStorefront is content
 * sized, so the 571px wrapper holding 82px of centred cards (the modal
 * phone's 60% void) cannot recur.
 *
 * Counts are container-driven: the narrow count fits a ~130px card phone;
 * the wide count (a second row) appears only in phone-width containers
 * (≥22rem: the 390px modal phone) via `hidden @[22rem]:flex` extras, so
 * the modal phone fills instead of ending in a 280px blank band, while
 * card phones and the desktop stage keep the narrow count. The threshold
 * is 22rem (352px), not 24rem (384px): the modal phone's screen is
 * 390 − 2×11px bezel − 2×5px frame padding = 358px wide, so 24rem kept
 * the wide count hidden there and the phone showed only 2 products
 * (measured 2026-12-11: void 278–474px in the modal phone).
 * `stage` (desktop-stage window only): thumbs fit a cqw-height box and
 * the hero is shorter (see MiniHero) — the scaled canvas's pan window
 * cannot hold aspect-locked thumbs at desktop widths without pushing
 * the footer out of the pan range. */
const MiniProducts: React.FC<MiniProps> = ({ theme, compact, t, stage, fill, interactive }) => {
  const { axes } = theme;
  const { lang: storeLang } = useStoreLanguage();
  const demo = useDemoStore();
  // Module 4: the interactive variant (filtered grid + quick-view + quick-add).
  if (interactive && demo) {
    return <MiniProductsInteractive theme={theme} compact={compact} t={t} stage={stage} fill={fill} interactive />;
  }
  const prods = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => theme.products[i % theme.products.length]);
  /** Wide-count extras: hidden on card phones / the desktop stage. */
  const EXTRA = 'hidden @[22rem]:flex';
  // Phase 3 density: grid gap 2.5 + px-3 at full phone width.
  const gap = 'gap-[clamp(6px,3cqw,12px)] @[22rem]:gap-3';
  /** Fill mode (modal mobile only): the listing itself takes the grown
   * wrapper height — grid rows share it (`auto-rows-fr`), list rows
   * grow equally (`flex-1` per row), the feature card grows — so the
   * free height stretches the products instead of pooling as blank
   * page background under them. */
  const fillGrid = fill ? 'flex-1 auto-rows-fr' : '';
  const fillRows = fill ? 'flex-1' : '';
  switch (axes.products) {
    case 'grid-3':
    case 'grid-4':
    case 'carousel': {
      const four = axes.products === 'grid-4';
      const narrow = four ? 4 : 3;
      const wide = four ? 8 : 6;
      // FIX1: native-width renders (not the gallery miniature) cap at
      // 2 cols mobile / 1 editorial; miniature density is untouched.
      const native = !compact && !stage;
      const editorial = theme.family === 'editorial' || theme.family === 'lookbook';
      // Editorial grid-3 delivers 3 cols on desktop (native branch
      // below) — the desktop cover must not promise 4 (Naseem/Codebase
      // covers measured 4 vs delivered 3, 2026-12-14).
      const cols = !native
        ? four
          ? 'grid-cols-4'
          : editorial
            ? 'grid-cols-3'
            : 'grid-cols-3 @[64rem]:grid-cols-4'
        : editorial
          ? 'grid-cols-1 @[64rem]:grid-cols-3'
          : 'grid-cols-2 @[64rem]:grid-cols-4';
      return (
        <div data-product-grid className={`grid ${cols} ${gap} @[64rem]:gap-6 ${fillGrid}`}>
          {prods.slice(0, wide).map((p, i) => (
            <ProductMiniCard
              key={p.id}
              theme={theme}
              product={p}
              stage={stage}
              extraClassName={i >= narrow ? EXTRA : undefined}
            />
          ))}
        </div>
      );
    }
    case 'masonry':
      return (
        <>
          <div className={`grid grid-cols-2 @[64rem]:hidden ${fill ? 'items-stretch' : 'items-start'} ${gap} ${fillGrid}`}>
            <ProductMiniCard theme={theme} product={prods[0]} stage={stage} />
            <div className={`flex flex-col ${gap}`}>
              <ProductMiniCard theme={theme} product={prods[1]} stage={stage} />
              <ProductMiniCard
                theme={theme}
                product={prods[2]}
                stage={stage}
                extraClassName={EXTRA}
              />
            </div>
          </div>
          {/* Phase 5 Module 5A desktop: masonry becomes a true 4-col
              grid (>=64rem). Hidden below 64rem. */}
          <div className="hidden grid-cols-4 gap-6 @[64rem]:grid">
            {prods.slice(0, 8).map((p) => (
              <ProductMiniCard key={p.id} theme={theme} product={p} stage={stage} />
            ))}
          </div>
        </>
      );
    case 'large-cards': {
      const p0 = prods[0];
      return (
        <div
          className={`grid grid-cols-5 gap-2 overflow-hidden rounded-2xl border @[64rem]:mx-auto @[64rem]:w-full @[64rem]:max-w-[900px] ${stage ? 'h-[13cqw]' : fill ? 'flex-1' : 'aspect-[16/10] @[64rem]:aspect-[16/7]'}`}
          style={{ borderColor: withAlpha(theme.accent, 0.45), backgroundColor: theme.cardBg }}
        >
          <CoverSmartImage
            src={p0.imageUrl}
            alt={p0.name}
            className="col-span-3 h-full w-full overflow-hidden object-cover"
            loading="lazy"
          />
          <div className="col-span-2 flex min-w-0 flex-col justify-center gap-1 p-2 @[64rem]:p-6">
            <AccentChip theme={theme}>{p0.category}</AccentChip>
            <div
              className="truncate font-heading text-[10px] font-black leading-snug @[40rem]:text-[12px] @[64rem]:text-[15px] @[64rem]:whitespace-normal @[64rem]:line-clamp-2"
              style={{ color: theme.textColor }}
            >
              {p0.name}
            </div>
            <div className="tabular-nums text-[9px] font-black @[40rem]:text-[10px] @[64rem]:text-[16px]" style={{ color: theme.priceColor }}>
              <StorePrice product={p0} />
              {p0.originalPrice && p0.originalPrice > p0.price && (
                <span className="compare-price ms-1.5 hidden text-[11px] font-bold @[22rem]:inline" style={{ color: theme.muted, opacity: 1 }}>
                  {p0.originalPrice} <StoreCurrency />
                </span>
              )}
            </div>
            <span
              className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full px-2 py-1 text-[7px] font-black whitespace-nowrap @[40rem]:text-[8px] @[64rem]:h-12 @[64rem]:px-7 @[64rem]:py-0 @[64rem]:text-[15px]"
              style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
            >
              {heroCtaLabel(theme, storeLang)}
              <ArrowUpRight className="h-2.5 w-2.5" />
            </span>
          </div>
        </div>
      );
    }
    case 'rows':
    case 'compact-rows':
    case 'menu-list': {
      const menu = axes.products === 'menu-list';
      const rows = prods.slice(0, 4);
      return (
        <div className={`flex flex-col ${gap} ${fillRows}`}>
          {rows.map((p, i) => (
            <div
              key={p.id}
              className={`flex items-center gap-2 border-b py-1 last:border-b-0 ${i >= 2 ? EXTRA : ''} ${fillRows}`}
              style={{ borderColor: withAlpha(theme.textColor, 0.12) }}
            >
              <CoverSmartImage slot="thumbnail"
                src={p.imageUrl}
                alt={p.name}
                className="aspect-square w-[clamp(28px,9cqw,40px)] shrink-0 rounded-lg overflow-hidden object-cover"
                loading="lazy"
              />
              <div className="min-w-0 flex-1">
                <div
                  className="truncate text-[8px] font-bold @[40rem]:text-[9px]"
                  style={{ color: theme.textColor }}
                >
                  {p.name}
                </div>
                <div className="truncate text-[7px] font-bold" style={{ color: theme.muted }}>{p.category}</div>
              </div>
              {menu && (
                <span
                  className="mx-0.5 hidden flex-1 border-b border-dotted @[40rem]:block"
                  style={{ borderColor: withAlpha(theme.textColor, 0.35) }}
                />
              )}
              <span
                className="shrink-0 tabular-nums text-[8px] font-black @[40rem]:text-[9px]"
                style={{ color: theme.priceColor }}
              >
                <StorePrice product={p} />
              </span>
            </div>
          ))}
        </div>
      );
    }
    case 'gallery': {
      // Module 3 cover rule: name + price rows BELOW each photo in
      // flex flow (was a tag chip / price chip floating on the image,
      // and the product names never showed at all).
      const [p0, p1, p2] = prods;
      const nameRow = (p: CustomProduct, big?: boolean) => (
        <div className="flex shrink-0 items-baseline justify-between gap-1.5 px-1 pt-1 @[64rem]:px-2 @[64rem]:pt-2">
          <span
            className={`min-w-0 truncate font-bold ${big ? 'text-[8px] @[64rem]:text-[15px]' : 'text-[7px] @[64rem]:text-[13px]'}`}
            style={{ color: theme.textColor }}
          >
            {p.name}
          </span>
          <span
            className={`shrink-0 tabular-nums font-black ${big ? 'text-[8px] @[64rem]:text-[16px]' : 'text-[7px] @[64rem]:text-[14px]'}`}
            style={{ color: theme.priceColor }}
          >
            <StorePrice product={p} />
          </span>
        </div>
      );
      return (
        <div className={`grid grid-cols-5 ${gap} ${stage ? 'h-[15cqw]' : fill ? 'flex-1' : 'aspect-[16/10] @[64rem]:aspect-[16/7]'}`}>
          <div className="col-span-3 flex min-h-0 flex-col">
            <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl">
              <CoverSmartImage
                src={p0.imageUrl}
                alt={p0.name}
                className="absolute inset-0 h-full w-full object-cover"
                loading="lazy"
              />
            </div>
            {nameRow(p0, true)}
          </div>
          <div className="col-span-2 flex min-h-0 flex-col gap-[clamp(6px,3cqw,12px)]">
            {[p1, p2].map((p) => (
              <div key={p.id} className="flex min-h-0 flex-1 flex-col">
                <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl">
                  <CoverSmartImage
                    src={p.imageUrl}
                    alt={p.name}
                    className="absolute inset-0 h-full w-full object-cover"
                    loading="lazy"
                  />
                </div>
                {nameRow(p)}
              </div>
            ))}
          </div>
        </div>
      );
    }
    case 'grid-2':
    default:
      return (
        <div className={`grid grid-cols-2 @[64rem]:grid-cols-4 ${gap} @[64rem]:gap-6 ${fillGrid}`}>
          {prods.slice(0, 8).map((p, i) => (
            <ProductMiniCard
              key={p.id}
              theme={theme}
              product={p}
              stage={stage}
              extraClassName={i >= 4 ? 'hidden @[64rem]:flex' : i >= 2 ? EXTRA : undefined}
            />
          ))}
        </div>
      );
  }
};

/** Cart in the preset's own variant. header-only / top-bar / drawer render nothing — the bag is in the header. */
const MiniCart: React.FC<MiniProps> = ({ theme, compact, interactive }) => {
  const { axes } = theme;
  const { t } = useLanguage();
  const { lang: storeLang } = useStoreLanguage();
  const demo = useDemoStore();
  const cartTotal = theme.products[0].price + theme.products[1 % theme.products.length].price;
  // Phase 5 Modules 1+2 (non-compact only — modal + desktop stage):
  // the cart axis renders the bottom-bar system / floating cart pill.
  // Compact phone thumbnails keep the old tiny rendering below. The
  // bars hide at >=64rem container width (@[64rem]:hidden) so no mobile
  // tab bar stretches across the desktop modal (audit §3).
  if (!compact) {
    const tabs: BottomBarTab[] = [
      { id: 'home', label: t('hero.003'), icon: 'home' },
      { id: 'offers', label: t('studio.030'), icon: 'offers' },
      { id: 'products', label: t('studio.031'), icon: 'grid' },
    ];
    const live = interactive && demo;
    const liveCount = live ? demo.count : 2;
    const liveTotal = live ? demo.subtotal : cartTotal;
    const onOpenCart = live ? () => demo.setCartOpen(true) : undefined;
    const onNavigate = live
      ? (id: string) => {
          if (id === 'offers') {
            demo.setOffersOnly(true);
            scrollDemoTo('products');
          } else if (id === 'products') {
            demo.setOffersOnly(false);
            scrollDemoTo('products');
          } else {
            demo.setOffersOnly(false);
            scrollDemoTo('top');
          }
        }
      : undefined;
    if (axes.cart === 'floating') {
      return (
        <div className="flex shrink-0 justify-end px-2 pb-2">
          <FloatingStoreCart
            cartCount={liveCount}
            cartTotal={liveTotal}
            currency={storeCurrencyLabel('ج.م', storeLang)}
            accent={theme.accent}
            onAccent={theme.onAccent}
            onOpenCart={onOpenCart}
          />
        </div>
      );
    }
    const bar = (
      <StorefrontBottomBar
        styleId={bottomBarStyleForCart(axes.cart)}
        mode="container"
        tabs={tabs}
        activeTab={live && demo.offersOnly ? 'offers' : 'home'}
        onNavigate={onNavigate}
        onOpenCart={onOpenCart}
        onCheckout={onOpenCart}
        onSearch={live ? () => demo.setSearchOpen(true) : undefined}
        cartCount={liveCount}
        cartTotal={liveTotal}
        currency={storeCurrencyLabel('ج.م', storeLang)}
        accent={theme.accent}
        onAccent={theme.onAccent}
        cardBg={theme.cardBg}
        textColor={theme.textColor}
        dark={theme.dark}
        className="shrink-0"
      />
    );
    // Module 4: the bottom bar pulses when an item is added (live badge
    // bounce — the count / subtotal themselves roll via NumberFlow).
    if (live) {
      return (
        <BouncePulse trigger={demo.addedAt} className="shrink-0">
          {bar}
        </BouncePulse>
      );
    }
    return bar;
  }
  switch (axes.cart) {
    case 'sticky-bar':
    case 'mini-bar':
    case 'checkout-bar':
      return (
        <div
          className="mx-2 mb-2 flex shrink-0 items-center justify-between rounded-full px-2.5 py-1.5"
          style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
        >
          <span className="flex items-center gap-1 text-[8px] font-black">
            <ShoppingBag className="h-3 w-3" />
            <span>2</span>
          </span>
          <span className="tabular-nums text-[8px] font-black">{cartTotal} <StoreCurrency /></span>
        </div>
      );
    // Phase 3 density: the floating cart is NEVER an unpadded absolute
    // bubble over titles/logos (the Sitra collision). The floating /
    // floating-pill / center-fab axes all render as a dedicated
    // bottom-pinned frosted dock in normal flow, after the footer — the
    // scroll container (modal / live store) gives it clearance, and it
    // can never overlap store content.
    case 'floating':
    case 'floating-pill':
    case 'center-fab':
      return (
        <div
          className="mx-2 mb-2 flex shrink-0 items-center justify-between gap-2 rounded-full px-3 py-2 shadow-lg"
          style={{
            backgroundColor: withAlpha(theme.cardBg, 0.92),
            color: theme.textColor,
            backdropFilter: 'blur(8px)',
          }}
        >
          <span className="flex items-center gap-1.5 text-[8px] font-black @[22rem]:text-[11px]">
            <ShoppingBag className="h-3.5 w-3.5 @[22rem]:h-4 @[22rem]:w-4" style={{ color: theme.priceColor }} />
            <span>02</span>
          </span>
          <span className="tabular-nums text-[8px] font-black tabular-nums @[22rem]:text-[11px]" style={{ color: theme.priceColor }}>
            {cartTotal} <StoreCurrency />
          </span>
        </div>
      );
    case 'bottom-nav':
      return (
        <div
          className="flex shrink-0 items-center justify-around border-t px-2 py-1.5"
          style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.12) }}
        >
          <House className="h-4 w-4" style={{ color: theme.priceColor }} />
          <LayoutGrid className="h-4 w-4 opacity-50" style={{ color: theme.textColor }} />
          <span
            className="relative flex h-6 w-6 items-center justify-center rounded-full"
            style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
          >
            <ShoppingBag className="h-3 w-3" />
            <span className="absolute -top-1 -left-1 flex h-3 w-3 items-center justify-center rounded-full bg-white text-[6px] font-black text-zinc-900 ring-1 ring-black/10">
              2
            </span>
          </span>
          <User className="h-4 w-4 opacity-50" style={{ color: theme.textColor }} />
        </div>
      );
    case 'header-only':
    case 'top-bar':
    case 'drawer':
    default:
      return null;
  }
};

/** Footer in the preset's own variant. */
const MiniFooter: React.FC<MiniProps> = ({ theme }) => {
  const { axes } = theme;
  const pad = 'px-[clamp(10px,4cqw,16px)] py-1.5';
  switch (axes.footer) {
    case 'newsletter':
      // Legacy footer style: brand + links (subscribe form removed
      // 2026-12-16, mirroring SketchSignatureFooter's newsletter body).
      return (
        <div
          className={`flex shrink-0 items-center justify-center gap-2 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          <span
            className="truncate font-heading text-[10px] font-black tracking-wide"
            style={{ color: theme.textColor }}
          >
            {theme.storeName}
          </span>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-1 w-5 shrink-0 rounded-full"
              style={{ backgroundColor: withAlpha(theme.textColor, 0.3) }}
            />
          ))}
        </div>
      );
    case 'trust':
      return (
        <div
          className={`flex shrink-0 items-center justify-center gap-3 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          {[ShieldCheck, Truck, RefreshCcw].map((Icon, i) => (
            <span key={i} className="flex items-center gap-1 opacity-70">
              <Icon className="h-3 w-3" style={{ color: theme.priceColor }} />
              <span
                className="h-1 w-6 rounded-full"
                style={{ backgroundColor: withAlpha(theme.textColor, 0.25) }}
              />
            </span>
          ))}
        </div>
      );
    case 'wordmark':
      return (
        <div
          className={`flex shrink-0 items-center justify-center ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          <span
            className="truncate font-heading text-[13px] font-black tracking-wide @[40rem]:text-base"
            style={{ color: theme.textColor }}
          >
            {theme.storeName}
          </span>
        </div>
      );
    case 'links-columns':
      return (
        <div
          className={`grid shrink-0 grid-cols-3 gap-2 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          {[0, 1, 2].map((col) => (
            <div key={col} className="flex flex-col gap-1">
              <span
                className="h-1.5 w-8 rounded-full"
                style={{ backgroundColor: withAlpha(theme.textColor, 0.4) }}
              />
              <span
                className="h-1 w-10 rounded-full"
                style={{ backgroundColor: withAlpha(theme.textColor, 0.18) }}
              />
              <span
                className="h-1 w-8 rounded-full"
                style={{ backgroundColor: withAlpha(theme.textColor, 0.18) }}
              />
            </div>
          ))}
        </div>
      );
    case 'social':
      return (
        <div
          className={`flex shrink-0 items-center justify-center gap-2 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="flex h-5 w-5 items-center justify-center rounded-full border"
              style={{ borderColor: withAlpha(theme.textColor, 0.25), color: theme.textColor }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: theme.accent }} />
            </span>
          ))}
        </div>
      );
    case 'payment':
      return (
        <div
          className={`flex shrink-0 items-center justify-center gap-1.5 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          <span
            className="rounded-full border px-2 py-0.5 text-[7px] font-black"
            style={{ borderColor: withAlpha(theme.textColor, 0.2), color: theme.textColor }}
            dir="ltr"
          >
            InstaPay
          </span>
          <span
            className="rounded-full border px-2 py-0.5 text-[7px] font-black"
            style={{ borderColor: withAlpha(theme.textColor, 0.2), color: theme.textColor }}
            dir="ltr"
          >
            Vodafone Cash
          </span>
        </div>
      );
    case 'big-cta':
      return (
        <div
          className={`flex shrink-0 items-center justify-center ${pad}`}
          style={{ backgroundColor: theme.accent }}
        >
          <span className="truncate text-[9px] font-black" style={{ color: theme.onAccent }}>
            {theme.template.tag}
          </span>
        </div>
      );
    case 'contact':
      return (
        <div
          className={`flex shrink-0 items-center justify-center gap-3 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          <span className="flex items-center gap-1 opacity-70">
            <Phone className="h-3 w-3" style={{ color: theme.priceColor }} />
            <span
              className="h-1 w-10 rounded-full"
              style={{ backgroundColor: withAlpha(theme.textColor, 0.25) }}
            />
          </span>
          <span className="flex items-center gap-1 opacity-70">
            <Mail className="h-3 w-3" style={{ color: theme.priceColor }} />
            <span
              className="h-1 w-12 rounded-full"
              style={{ backgroundColor: withAlpha(theme.textColor, 0.25) }}
            />
          </span>
        </div>
      );
    case 'dark':
      return (
        <div
          className={`flex shrink-0 items-center justify-between gap-2 ${pad}`}
          style={{ backgroundColor: '#111111' }}
        >
          <span className="truncate font-heading text-[10px] font-black text-white">{theme.storeName}</span>
          <span className="flex gap-2">
            <span className="h-1 w-6 rounded-full bg-white/40" />
            <span className="h-1 w-6 rounded-full bg-white/40" />
          </span>
        </div>
      );
    case 'minimal':
    default:
      return (
        <div
          className={`flex shrink-0 items-center justify-center ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          <span className="truncate text-[7px] font-bold opacity-60">© 2026 {theme.storeName}</span>
        </div>
      );
  }
};


/** Full signature footer for the INTERACTIVE storefront (residual fix
 *  2026-12-12 live check): the modal/demo previously rendered the
 *  miniature MiniFooter (tiny icon row / trust strip) while Studio and
 *  the live store render SketchSignatureFooter — Darb's mobile modal
 *  footer had no 2-column links, payments, legal row or seal. The
 *  interactive render now uses the same signature footer as Studio/live
 *  (footerStyle from the template's footer axis, --ft-* tokens from the
 *  theme, container queries decide mobile vs desktop from render
 *  width). Static gallery/stage renders keep MiniFooter byte-identical. */
const DemoSignatureFooter: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const demo = useDemoStore();
  return (
    // studio-no-reveal: the modal/demo has no reveal-on-scroll
    // observer, so the footer's .reveal would stay opacity:0 forever
    // (measured: full footer in DOM, black void on screen).
    <div
      className="studio-no-reveal relative z-10 w-full shrink-0"
      style={
        {
          '--ft-bg': theme.cardBg,
          '--ft-surface': theme.dark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
          '--ft-border': theme.dark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
          '--ft-text': theme.textColor,
          '--ft-muted': theme.dark ? 'rgba(248,250,252,0.62)' : 'rgba(17,17,17,0.60)',
          '--ft-accent': theme.accent,
          '--ft-brand-orange': '#F97316',
          '--ft-dock-clearance': '108px',
        } as React.CSSProperties
      }
    >
      <StoreContactProvider contact={{ whatsappNumber: theme.whatsappNumber }}>
      <SketchSignatureFooter
        variant="storefront"
        themeMode={theme.dark ? 'dark' : 'light'}
        storeSlug={theme.template.id}
        templateSlug={theme.template.id}
        niche={theme.niche}
        category={theme.template.category}
        storeName={theme.storeName}
        logoUrl={theme.logoUrl}
        showStoreName={theme.showStoreNameWithLogo}
        taglineAr={theme.template.description}
        whatsappNumber={theme.whatsappNumber ?? DEMO_SYNTHETIC_NUMBER}
        paymentConfig={{ cod: true, instapay: true, vodafoneCash: true }}
        signatureMode="standard"
        hasFloatingBottomDock
        footerStyle={theme.axes.footer}
        onNavigate={(page) => {
          if (page === 'offers') {
            demo?.setOffersOnly(true);
            scrollDemoTo('products');
          } else if (page === 'products' || page === 'bestSellers') {
            demo?.setOffersOnly(false);
            scrollDemoTo('products');
          } else {
            demo?.setOffersOnly(false);
            scrollDemoTo('top');
          }
        }}
        onBackToTop={() => scrollDemoTo('top')}
      />
      </StoreContactProvider>
    </div>
  );
};

/**
 * The whole miniature storefront: header + hero + categories + products +
 * footer + cart, driven by the template's real axes. Rendered identically
 * in the desktop frame (16/10) and the phone frame (own width, no scaling,
 * eager images when compact) — so the cover always shows the structure the
 * bought store gets.
 *
 * The root is a @container: every `sm:` viewport breakpoint inside the
 * mini components became an @[40rem] container query and every cqw size
 * below resolves against this root's width — a 390px phone renders the
 * same at a 1440 viewport as at a 390 viewport. When safeArea is set
 * (card-mini gallery phones) the storefront starts with the notch
 * safe-area spacer, so the 9:41 status bar + notch overlay empty bgPage
 * and the header never sits under the notch; the modal never sets it
 * because RealisticIPhone13Frame owns its own 44px status-bar row. The
 * products wrapper is content-sized and top-aligned (no flex-1, no
 * justify-center): products flow top-to-bottom and the wrapper can never
 * be a 571px box holding 82px of centred cards again. In a scrollable
 * context (TemplateLiveStorefront only) the wrapper additionally grows
 * (`shrink-0 grow`) to fill any free height, so a short storefront pins
 * its footer to the bottom of the screen instead of stranding a void
 * below it — it never shrinks below its content, so a tall storefront
 * still scrolls whole (Worker A, 2026-12-11).
 */
const MiniStorefront: React.FC<MiniProps> = ({ theme, compact, t, stage, safeArea, scrollable, fill, interactive, onStoreLangChange }) => {
  const demo = useDemoStore();
  const live = interactive && demo;
  // Phase 5 Module 5A sticky fix (2/2): the header wrapper + BouncePulse
  // are sticky, but a sticky element can only stick inside its own
  // parent's box — and in the desktop modal this root was height-clamped
  // to the modal body (~719px) by `flex-1 min-h-0` (flex-basis 0 + shrink
  // under a fixed-height flex column), so the header stuck only until the
  // root's bottom passed, then rode up (measured top −9 @scroll 800
  // instead of the scroller top). The demo route and the mobile phone
  // frame were unaffected (the root is a direct block child there, so it
  // was already content-height). In the live case only, the root is
  // `grow shrink-0` (flex: 1 0 auto): its base is its content height, it
  // never shrinks below it, and it still grows to fill free height for a
  // short storefront (footer pinned to the bottom, no void). Static /
  // gallery / stage renders keep `flex-1 min-h-0` byte-identical.
  return (
    <div
      // Background depth: covers/demo carry no merchant config, so the
      // absent-config default (world/soft) paints the same recipe the
      // Studio preview and bought store start from.
      className={`@container relative flex flex-col dw-${theme.designWorld} ${resolveStoreBackground(null).className} ${live ? 'grow shrink-0' : 'min-h-0 flex-1'}`}
      style={{ backgroundColor: theme.bgPage, '--acc': theme.accent, '--bg-ink': theme.textColor, ...resolveStoreBackground(null).vars } as React.CSSProperties}
      {...(live ? { 'data-demo-storefront': '' } : {})}
    >
      {safeArea && (
        <div
          aria-hidden="true"
          className={`${SAFE_AREA_H} shrink-0`}
        />
      )}
      <MiniHeader theme={theme} compact={compact} t={t} interactive={interactive} onStoreLangChange={onStoreLangChange} />
      {live && demo.searchOpen && <DemoSearchBar theme={theme} />}
      <MiniHero theme={theme} compact={compact} t={t} stage={stage} interactive={interactive} onStoreLangChange={onStoreLangChange} />
      <MiniCategories theme={theme} compact={compact} t={t} interactive={interactive} />
      <div
        data-mini-products
        {...(live ? { 'data-demo-products': '' } : {})}
        className={`flex flex-col gap-[clamp(6px,3cqw,12px)] overflow-hidden px-[clamp(10px,4cqw,16px)] py-[clamp(6px,3cqw,12px)] @[22rem]:gap-3 @[22rem]:px-3.5 @[64rem]:px-8 @[64rem]:py-6 ${DESKTOP_BAND} ${scrollable ? 'shrink-0 grow' : ''}`}
      >
        <MiniProducts theme={theme} compact={compact} t={t} stage={stage} fill={fill} interactive={interactive} />
      </div>
      {/* Phase 5 Module 5A desktop conversion sections (hidden below
          64rem — phone / stage renders are byte-identical):
          Offer strip (only when the template has REAL discounted
          products — never invented) → COD + InstaPay −5% trust bar
          (real platform policy: prepaidPrice() is 5% off vs COD).
          The 4-band Signature Footer is NOT rewired here — it lives in
          TenantLiveStore / Studio preview, not in the mini renderer. */}
      {theme.products.some((p) => p.originalPrice && p.originalPrice > p.price) && (
        <div
          data-desktop-offer-strip
          className={`mt-2 hidden shrink-0 items-center gap-4 rounded-[24px] border px-6 py-4 @[64rem]:flex ${DESKTOP_CARD_BAND}`}
          style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.accent, 0.45) }}
        >
          <span
            className="shrink-0 rounded-full px-3 py-1.5 text-sm font-black whitespace-nowrap"
            style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
          >
            عروض وخصومات
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-4 overflow-hidden">
            {theme.products
              .filter((p) => p.originalPrice && p.originalPrice > p.price)
              .slice(0, 3)
              .map((p) => (
                <span key={p.id} className="flex min-w-0 items-center gap-2 text-sm font-bold" style={{ color: theme.textColor }}>
                  <CoverSmartImage slot="thumbnail" src={p.imageUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" loading="lazy" />
                  <span className="truncate">{p.name}</span>
                  <span className="shrink-0 tabular-nums font-black" style={{ color: theme.priceColor }}>
                    <StorePrice product={p} />
                  </span>
                  <span className="shrink-0 font-bold opacity-50 line-through">{p.originalPrice} <StoreCurrency /></span>
                </span>
              ))}
          </div>
        </div>
      )}
      <div
        data-desktop-trust-bar
        className={`mt-2 mb-2 hidden shrink-0 grid-cols-4 gap-4 rounded-[24px] border px-6 py-4 @[64rem]:grid ${DESKTOP_CARD_BAND}`}
        style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
      >
        {[
          { Icon: Truck, label: 'توصيل سريع لجميع المحافظات' },
          { Icon: ShieldCheck, label: 'الدفع عند الاستلام' },
          { Icon: RefreshCcw, label: 'خصم 5% على الدفع المسبق' },
          { Icon: CheckCircle2, label: 'إنستاباي وفودافون كاش' },
        ].map(({ Icon, label }) => (
          <span key={label} className="flex items-center justify-center gap-2 text-center text-sm font-black" style={{ color: theme.textColor }}>
            <Icon className="h-5 w-5 shrink-0" style={{ color: theme.priceColor }} />
            {label}
          </span>
        ))}
      </div>
      <div {...(live ? { 'data-demo-about': '' } : {})} className="shrink-0">
        {live ? (
          <DemoSignatureFooter theme={theme} />
        ) : (
          <MiniFooter theme={theme} compact={compact} t={t} interactive={interactive} />
        )}
      </div>
      {live && <DemoMenuDrawer theme={theme} />}
      {/* Fix 3 clearance: the center-fab dock's FAB rises 14px + 3px
          ring above the bar; in this in-flow (modal) layout give it
          room so it never covers the footer. Hidden at desktop
          container widths, where the bar itself hides. */}
      {!compact && theme.axes.cart === 'center-fab' && (
        <div aria-hidden="true" className="h-[18px] shrink-0 @[64rem]:hidden" />
      )}
      <MiniCart theme={theme} compact={compact} t={t} interactive={interactive} />
    </div>
  );
};

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Public component: the angled dual-device collage of a showcase card
// (Task 6 clarification, 2026-12-06; phone frame reworked Task 2, 2026-12-06;
// axis-driven MiniStorefront 2026-12-06, Item 3).
//
// Like the Easy Orders cards: a desktop preview tilted at a slight angle
// with a phone mockup overlapping it, on the template's own accent-tinted
// background (not EO's pale green). BOTH frames render the same
// MiniStorefront — the template's real layout axes — the desktop frame at
// 16/10 with the DotsBar browser chrome above it, the phone frame at its
// own width (`absolute inset-0`, no scaling, mirroring the desktop frame's
// proven structure; the 390px `transform: scale()` version never painted
// live). The cover is the structure the bought store gets.
// ---------------------------------------------------------------------------

interface TemplateCardCompositionProps {
  template: StudioTemplateMeta;
  onPreviewClick?: () => void;
  // Item 8 — favorites heart. Optional so older call sites keep working;
  // when onToggleFavorite is absent the heart is not rendered. Rendered
  // as a <span role="button"> (not a <button>) because the home grid
  // nests this composition inside a <button> — a nested button would be
  // invalid HTML and would double-fire the card click.
  isFavorite?: boolean;
  onToggleFavorite?: (id: string) => void;
}

export const TemplateCardComposition: React.FC<TemplateCardCompositionProps> = ({
  template,
  onPreviewClick,
  isFavorite,
  onToggleFavorite,
}) => {
  const { t } = useLanguage();
  const theme = templateCardTheme(template);
  return (
    <div
      onClick={onPreviewClick}
      className="template-collage fx-grain relative w-full cursor-pointer select-none overflow-hidden px-4 pt-5 pb-16 sm:pb-20"
      style={{ backgroundColor: withAlpha(theme.accent, 0.1), color: theme.textColor }}
    >
      {/* Free badge on the preview (the template ships free with the package). */}
      <span
        className="absolute top-2 right-3 z-20 rounded-full px-2.5 py-1 text-[10px] font-black shadow"
        style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
      >
        {t('showcase.023')}
      </span>
      {/* Item 8 — favorites heart, top-left corner opposite the free badge
          so it never covers the angled collage. stopPropagation keeps it
          from opening the Studio / preview underneath. */}
      {onToggleFavorite && (
        <TemplateLikeButton
          slug={template.id}
          isFavorite={isFavorite === true}
          onToggleFavorite={onToggleFavorite}
          variant="overlay"
          className="absolute top-2 left-3 z-20"
        />
      )}
      {/* Desktop frame, tilted at a slight angle: browser chrome + the real mini storefront. */}
      <div className="template-collage-desktop relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-black/10 bg-white shadow-xl">
        <div className="@container absolute inset-0 flex flex-col">
          <DotsBar bg={theme.cardBg} />
          <MiniStorefront theme={theme} compact={false} t={t} />
        </div>
      </div>
      {/* Phone frame overlapping the desktop's bottom-left corner. The same
          mini storefront renders at the frame's own width (`absolute
          inset-0`, no scaling) — mirroring the desktop frame's proven
          structure. */}
      <div
        className="template-collage-phone absolute bottom-3 left-4 z-10 w-[132px] overflow-hidden rounded-[1.4rem] border-[3px] border-black/80 bg-white shadow-2xl sm:w-[150px]"
        style={{ aspectRatio: '9 / 19' }}
      >
        <div className="absolute inset-0 flex flex-col">
          <MiniStorefront theme={theme} compact t={t} />
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// MARKETPLACE GALLERY (Worker E, 2026-12-10).
//
// The gallery page no longer uses the angled collage above for its cards:
// the spec's anatomy is a locked 16:10 stage, so the same real
// MiniStorefront is re-exposed in three stage shapes, all driven by the
// template's real layout axes + real demo products (no screenshots, no
// new images, no full StorefrontPreview mount per card):
//   - TemplateDesktopStage: browser frame + the REAL first fold
//     (StorefrontFirstFold header+hero, 6+2 architectures) rendered at
//     native 1280x800 and scaled by cardWidth/1280 — cover == live.
//     ScaledDesktopPreview (1280px MiniStorefront canvas) remains
//     exported below for the preview-modal path.
//   - TemplateMobileStage: palette-tinted stage with TWO realistic 3D
//     iPhone frames — right = real mobile first fold at native 390px
//     scaled to the phone, left = real products section likewise.
//     (Phone2Sheet survives exported as a fallback, no longer mounted.)
//   - TemplateLiveStorefront: the bare mini storefront at full size,
//     for the preview modal (mounted only when opened).
// The gallery phones use Realistic3DIPhoneFrame variant="card-mini"
// (hardware/): cqw-sized machined chassis + notch + 9:41 status bar
// overlaying the children's 11.3cqw safe-area spacer.
// ---------------------------------------------------------------------------


/**
 * Miniature checkout sheet: the template's REAL first two demo products
 * with real photos, real prices, a COD total and the platform's real
 * payment methods (InstaPay / Vodafone Cash, same pair MiniFooter's
 * payment variant shows). Labels are Arabic demo-store content, like the
 * mockup's other store copy — client store content is not translated.
 *
 * FALLBACK ONLY (unified renderer, C1): the gallery's left phone used to
 * render this sheet for every template; it now renders one of the 8
 * Phone 2 archetype screens (see phone2ArchetypeFor). This sheet stays
 * as the fallback when a template matches no archetype — with the
 * layout-family fallback covering all 6 families that cannot happen.
 * The CTA is one line now ("تأكيد الطلب ←") — the old
 * "تأكيد الطلب — الدفع عند الاستلام" wrapped 2.8 lines.
 */
const MiniCheckoutSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const items = [theme.products[0], theme.products[1 % theme.products.length]];
  const subtotal = items.reduce((sum, p) => sum + p.price, 0);
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      style={{ backgroundColor: theme.bgPage, color: theme.textColor }}
    >
      <div
        aria-hidden="true"
        className={`${SAFE_AREA_H} shrink-0`}
        style={{ backgroundColor: theme.bgPage }}
      />
      <div
        className="flex shrink-0 items-center justify-between px-[clamp(10px,4cqw,16px)] pt-1 pb-0.5"
        style={{ backgroundColor: theme.cardBg }}
      >
        <span className="truncate font-heading text-[10px] font-black">{theme.storeName}</span>
        <X className="h-3 w-3 shrink-0 opacity-60" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 px-[clamp(10px,4cqw,16px)] py-1">
        <div className="shrink-0">
          <div className="text-[11px] font-black leading-tight">إتمام الطلب</div>
          <div className="text-[7px] font-bold leading-tight opacity-60">الدفع عند الاستلام</div>
        </div>
        {items.map((p) => (
          <div
            key={p.id}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border px-1.5 py-0.5"
            style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
          >
            <CoverSmartImage slot="thumbnail"
              src={p.imageUrl}
              alt={p.name}
              className="h-4 w-4 shrink-0 rounded-md object-cover"
              loading="lazy"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[7px] leading-tight font-bold">{p.name}</div>
              <div className="text-[6px] leading-tight opacity-60">×1</div>
            </div>
            <span className="shrink-0 tabular-nums text-[7px] font-black" style={{ color: theme.priceColor }}>
              <StorePrice product={p} />
            </span>
          </div>
        ))}
        <div className="flex shrink-0 flex-col gap-0 border-t pt-1" style={{ borderColor: withAlpha(theme.textColor, 0.12) }}>
          <div className="flex items-center justify-between text-[7px] font-bold leading-tight opacity-70">
            <span>المجموع الفرعي</span>
            <span className="tabular-nums">{subtotal} <StoreCurrency /></span>
          </div>
          <div className="flex items-center justify-between text-[7px] font-bold leading-tight opacity-70">
            <span>التوصيل</span>
            <span>مجاني</span>
          </div>
          <div className="flex items-center justify-between text-[8px] font-black leading-tight">
            <span>الإجمالي</span>
            <span className="tabular-nums" style={{ color: theme.priceColor }}>{subtotal} <StoreCurrency /></span>
          </div>
        </div>
        <OneLineCta theme={theme} phone2>تأكيد الطلب ←</OneLineCta>
        <div className="flex shrink-0 items-center justify-center gap-1">
          {['InstaPay', 'Vodafone Cash'].map((m) => (
            <span
              key={m}
              className="rounded-full border px-1.5 py-0 text-[6px] font-black leading-tight"
              style={{ borderColor: withAlpha(theme.textColor, 0.2) }}
              dir="ltr"
            >
              {m}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// PHONE 2 ARCHETYPE SHEETS (unified renderer, C1).
//
// Each sheet is a genuinely different structure — not a recolour — built
// from the template's REAL products, names, prices and theme vars. All
// sheets start with the notch safe-area spacer (SAFE_AREA_H) and share
// the SheetShell header (store name + close X). They render only in the
// gallery's left phone (~138px wide at a 390 viewport), so the rhythm is
// tight and every button is one line (OneLineCta). Vertical budget: the
// phones are crop-to-fill at 43% stage width (Phase 3), so each sheet is
// gracefully cropped at the stage edge with the 26px edge fade.
// ---------------------------------------------------------------------------

/** Shared phone-sheet shell: safe-area + mini header. Phase 3 density:
 * at full phone width the header is h-[44px] px-3.5. */
const SheetShell: React.FC<{ theme: TemplateCardTheme; children: React.ReactNode }> = ({
  theme,
  children,
}) => (
  <div
    className="flex min-h-0 flex-1 flex-col"
    style={{ backgroundColor: theme.bgPage, color: theme.textColor }}
  >
    <div
      aria-hidden="true"
      className={`${SAFE_AREA_H} shrink-0`}
      style={{ backgroundColor: theme.bgPage }}
    />
    <div
      className="flex shrink-0 items-center justify-between px-[clamp(10px,4cqw,16px)] pt-1 pb-0.5 @[22rem]:h-[44px] @[22rem]:px-3.5 @[22rem]:py-0"
      style={{ backgroundColor: theme.cardBg }}
    >
      <span className="truncate font-heading text-[10px] font-black @[22rem]:text-[12px]">{theme.storeName}</span>
      <X className="h-3 w-3 shrink-0 opacity-60 @[22rem]:h-4 @[22rem]:w-4" />
    </div>
    {children}
  </div>
);

/** Sheet body: tight top-to-bottom flow; the CTA is pushed to the bottom
 * with mt-auto so the sheet fills the phone instead of floating. The
 * horizontal padding is 6px at gallery-phone scale (the 25% phone's
 * screen is ~70px — 10px sides would leave a 50px body in which no
 * price or name fits); it grows to 16px in a full-size phone. */
const SHEET_BODY =
  'flex min-h-0 flex-1 flex-col gap-[clamp(4px,2cqw,8px)] px-[clamp(6px,2.5cqw,16px)] py-1.5';

/** Sheet CTA wrapper: pins the one-line CTA to the sheet bottom. */
const SheetCta: React.FC<{ theme: TemplateCardTheme; children: React.ReactNode }> = ({
  theme,
  children,
}) => (
  <div className="mt-auto shrink-0 pt-1">
    <OneLineCta theme={theme} phone2>{children}</OneLineCta>
  </div>
);

/** 1 — Editorial Story / Lookbook Sheet (nasaq): big cover + headline +
 * numbered chapters, each a real product with its photo and price. */
const EditorialStorySheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1, p2] = [0, 1, 2].map((i) => theme.products[i % theme.products.length]);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="shrink-0">
          <CoverSmartImage src={p0.imageUrl} alt={p0.name} className="aspect-[16/10] w-full overflow-hidden rounded-xl object-cover @[22rem]:rounded-[12px]" loading="lazy" />
          {/* Module 3: tag + name in flex flow below the photo. */}
          <div className="flex items-center gap-1.5 pt-1">
            <AccentChip theme={theme}>{theme.template.tag}</AccentChip>
            <span className="min-w-0 truncate text-[7px] font-bold @[22rem]:text-[11.5px]">{p0.name}</span>
          </div>
        </div>
        {[p1, p2].map((p, i) => (
          <div
            key={p.id}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border px-1.5 py-0.5 @[22rem]:py-2"
            style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
          >
            <span
              className="shrink-0 tabular-nums text-[8px] font-black"
              style={{ color: theme.priceColor }}
              dir="ltr"
            >
              0{i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[7px] leading-tight font-bold @[22rem]:text-[11.5px]">{p.name}</div>
              <div className="tabular-nums text-[7px] font-black @[22rem]:text-[11.5px]" style={{ color: theme.priceColor }}>
                {p.price} ج
              </div>
            </div>
          </div>
        ))}
        <SheetCta theme={theme}>تسوق الإطلالة ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 2 — Bento Spec & Gallery Inspector (mihwar; teko): one big tile + a
 * 3-thumb gallery strip + a one-line name / rating / price spec line.
 * (Was: big tile + two spec tiles — at the 25% gallery phone the spec
 * tiles' content box is ~6px wide, so "490 ج.م" wrapped to 3 lines and
 * the sheet overflowed past the CTA. The spec line keeps the inspector
 * character with real price + rating in one truncating row.) */
const BentoSpecSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1, p2, p3] = [0, 1, 2, 3].map((i) => theme.products[i % theme.products.length]);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <CoverSmartImage
          src={p0.imageUrl}
          alt={p0.name}
          className="aspect-[16/10] w-full shrink-0 rounded-xl overflow-hidden object-cover @[22rem]:rounded-[12px]"
          loading="lazy"
        />
        <div className="grid shrink-0 grid-cols-3 gap-[clamp(4px,2cqw,8px)]">
          {[p1, p2, p3].map((p) => (
            <CoverSmartImage
              key={p.id}
              src={p.imageUrl}
              alt={p.name}
              className="aspect-square w-full rounded-lg overflow-hidden object-cover @[22rem]:rounded-[12px]"
              loading="lazy"
            />
          ))}
        </div>
        <div className="min-w-0 shrink-0">
          <div className="truncate text-[8px] font-black leading-tight @[22rem]:text-[12px]">{p0.name}</div>
          <div className="flex items-center gap-0.5 truncate text-[7px] font-black @[22rem]:py-2 @[22rem]:text-[11.5px]">
            <Star className="h-2 w-2 shrink-0 fill-amber-400 text-amber-400" />
            <span className="shrink-0">{p0.rating ? p0.rating.toFixed(1) : 'جديد'}</span>
            <span className="shrink-0 tabular-nums" style={{ color: theme.priceColor }}>
              {p0.price} ج
            </span>
          </div>
        </div>
        <SheetCta theme={theme}>عرض المواصفات ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 3 — Size & Kit Configurator Sheet (kadr): big photo + filmstrip with
 * an active frame + real size chips + "complete the kit" row. At the
 * 25% gallery phone the size chips only fit 3-across at h-4, the kit row
 * is stacked (name over price, no Plus — the row is 38px wide), and the
 * hero carries p0's price as an overlay chip. */
const FilmstripConfiguratorSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const { st } = useStoreLanguage();
  const [p0, p1, p2] = [0, 1, 2].map((i) => theme.products[i % theme.products.length]);
  const sizes = variantPolicyFor(p0, { niche: theme.brandNiche ?? theme.niche ?? theme.template.category }).options.slice(0, 3);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="shrink-0">
          <CoverSmartImage
            src={p0.imageUrl}
            alt={p0.name}
            className="aspect-[2/1] w-full overflow-hidden rounded-xl object-cover @[22rem]:aspect-[16/10] @[22rem]:rounded-[12px]"
            loading="lazy"
          />
          {/* Module 3: name + price below the photo, never on it. */}
          <div className="flex items-baseline justify-between gap-1.5 pt-1">
            <span className="min-w-0 truncate text-[7px] font-bold @[22rem]:text-[11.5px]">{p0.name}</span>
            <span className="shrink-0 tabular-nums text-[7px] font-black @[22rem]:text-[11.5px]" style={{ color: theme.priceColor }}>
              <StorePrice product={p0} />
            </span>
          </div>
        </div>
        <div className="flex shrink-0 gap-[clamp(4px,2cqw,8px)]">
          {[p0, p1, p2].map((p, i) => (
            <CoverSmartImage
              key={p.id}
              src={p.imageUrl}
              alt={p.name}
              className={`aspect-[4/3] w-full flex-1 rounded-lg overflow-hidden object-cover ${
                i === 0 ? 'ring-2' : 'opacity-70'
              }`}
              style={i === 0 ? ({ '--tw-ring-color': theme.accent } as React.CSSProperties) : undefined}
              loading="lazy"
            />
          ))}
        </div>
        {sizes.length > 0 && (
        <div className="shrink-0">
          <div className="flex gap-0.5">
            {sizes.map((s, i) => (
              <span
                key={s}
                className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-md border px-0.5 text-[7px] font-black @[22rem]:h-[30px] @[22rem]:min-w-[30px] @[22rem]:px-2.5 @[22rem]:text-[11px]"
                style={
                  i === 0
                    ? { backgroundColor: theme.accentStrong, color: theme.onAccent, borderColor: theme.accent }
                    : { backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.2) }
                }
              >
                {s}
              </span>
            ))}
          </div>
        </div>
        )}
        <div
          className="min-w-0 shrink-0 rounded-xl border px-1.5 py-0.5"
          style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
        >
          <div className="truncate text-[7px] font-bold">أكمل الطقم: {p1.name}</div>
          <div className="tabular-nums text-[7px] font-black" style={{ color: theme.priceColor }}>
            <StorePrice product={p1} />
          </div>
        </div>
        <SheetCta theme={theme}>{st('أضف للسلة')} ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 4 — VS comparison screen (fariq): two real products head-to-head
 * with a VS badge, the cheaper one flagged, and the saving named. At
 * the 25% gallery phone each card is ~27px wide, so no price fits under
 * the thumbs — the verdict bar carries the cheaper name + the saving. */
const VsComparisonSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1] = [0, 1].map((i) => theme.products[i % theme.products.length]);
  const cheaper = p0.price <= p1.price ? p0 : p1;
  const saving = Math.abs(p0.price - p1.price);
  const card = (p: CustomProduct) => (
    <div
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border"
      style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
    >
      <CoverSmartImage src={p.imageUrl} alt={p.name} className="aspect-square w-full overflow-hidden object-cover" loading="lazy" />
      <div className="min-w-0 px-1 py-1">
        <div className="truncate text-[7px] font-bold">{p.name}</div>
      </div>
    </div>
  );
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="flex shrink-0 items-stretch gap-[clamp(4px,2cqw,8px)]">
          <div className="min-w-0 flex-1">{card(p0)}</div>
          {/* Module 3: VS badge in its own flex column between the
              cards — it used to float across both photos. */}
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center self-center rounded-full text-[8px] font-black shadow"
            style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
            dir="ltr"
          >
            VS
          </span>
          <div className="min-w-0 flex-1">{card(p1)}</div>
        </div>
        <div
          className="min-w-0 shrink-0 rounded-xl border px-2 py-1"
          style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.accent, 0.45) }}
        >
          <div className="truncate text-[6px] font-bold">{cheaper.name}</div>
          <div className="truncate tabular-nums text-[6px] font-black" style={{ color: theme.priceColor }}>
            وفّر {saving} ج · الأرخص
          </div>
        </div>
        <SheetCta theme={theme}>قارن واطلب ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 5 — Numbered Edition Serial Reserve Card (vault core): serial header
 * + countdown + 16:10 card with a frosted name/price overlay +
 * scarcity bar + reserve CTA. The serial is deterministic per template.
 * At the 25% gallery phone the serial and the countdown cannot share a
 * row (40px + 46px > 58px), so the countdown is one "05:12:30" chip. */
const VaultDropSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0] = [0].map((i) => theme.products[i % theme.products.length]);
  const serial = serialFor(theme.template.id);
  const remaining = (Number(serial) % 14) + 6;
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="flex shrink-0 items-center justify-between">
          <span className="truncate font-heading text-[10px] font-black" dir="ltr">
            #{serial}/100
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1" dir="ltr">
          <span
            className="flex items-center gap-1 rounded-md px-1.5 py-0 tabular-nums text-[7px] font-black"
            style={{ backgroundColor: theme.cardBg, color: theme.priceColor }}
          >
            <Timer className="h-2.5 w-2.5" />
            05:12:30
          </span>
        </div>
        <div className="shrink-0">
          <CoverSmartImage src={p0.imageUrl} alt={p0.name} className="aspect-[16/10] w-full overflow-hidden rounded-xl object-cover @[22rem]:rounded-[12px]" loading="lazy" />
          {/* Module 3: edition name + price in flex flow below the
              photo (was a frosted gradient overlay across it). */}
          <div className="flex items-baseline justify-between gap-1.5 pt-1">
            <span className="min-w-0 truncate text-[8px] font-black @[22rem]:text-[12px]">{p0.name}</span>
            <span className="shrink-0 tabular-nums text-[8px] font-black @[22rem]:text-[11.5px]" style={{ color: theme.priceColor }}>
              <StorePrice product={p0} />
            </span>
          </div>
        </div>
        <div className="shrink-0">
          <div className="flex items-center justify-between pb-0.5 text-[7px] font-bold">
            <span className="opacity-70">متبقي {remaining}/100</span>
            <span style={{ color: theme.priceColor }}>{remaining}%</span>
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full"
            style={{ backgroundColor: withAlpha(theme.textColor, 0.15) }}
          >
            <div className="h-full rounded-full" style={{ width: `${remaining}%`, backgroundColor: theme.accent }} />
          </div>
        </div>
        <SheetCta theme={theme}>احجز نسختك ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 6 — Technical Craftsmanship & Build Summary (monolith core): angle
 * gallery with dots + a one-line spec (rating + price) + build bar.
 * At the 25% gallery phone the 3 spec cards were ~14px wide each — no
 * value fits — so the specs collapse to one truncating line and the
 * build bar carries the price. */
const MonolithCraftSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0] = [0].map((i) => theme.products[i % theme.products.length]);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="shrink-0">
          <CoverSmartImage src={p0.imageUrl} alt={p0.name} className="aspect-[16/10] w-full overflow-hidden rounded-xl object-cover @[22rem]:rounded-[12px]" loading="lazy" />
          {/* Module 3: gallery dots + name below the photo. */}
          <div className="flex items-center gap-1.5 pt-1">
            <span className="flex shrink-0 gap-1" dir="ltr" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-1 w-1 rounded-full"
                  style={{ backgroundColor: i === 0 ? theme.accent : withAlpha(theme.textColor, 0.3) }}
                />
              ))}
            </span>
            <span className="min-w-0 truncate text-[7px] font-bold @[22rem]:text-[11.5px]">{p0.name}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 truncate text-[6px] font-black @[22rem]:py-2 @[22rem]:text-[11.5px]">
          <Star className="h-2 w-2 shrink-0 fill-amber-400 text-amber-400" />
          <span className="shrink-0">{p0.rating ? p0.rating.toFixed(1) : 'جديد'}</span>
          <span className="shrink-0 opacity-50">·</span>
          <span className="shrink-0">{p0.category}</span>
          <span className="shrink-0 opacity-50">·</span>
          <span className="shrink-0 tabular-nums" style={{ color: theme.priceColor }}>
            {p0.price} ج
          </span>
        </div>
        <div
          className="shrink-0 rounded-xl border px-2 py-1"
          style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
        >
          <div className="text-center tabular-nums text-[7px] font-black" style={{ color: theme.priceColor }}>
            <StorePrice product={p0} />
          </div>
          <div
            className="mt-1 h-1 overflow-hidden rounded-full"
            style={{ backgroundColor: withAlpha(theme.textColor, 0.15) }}
          >
            <div className="h-full w-4/5 rounded-full" style={{ backgroundColor: theme.accent }} />
          </div>
        </div>
        <SheetCta theme={theme}>اطلب بالمواصفات ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 7 — Routine / Room Bundle Builder (botanical core): 3-step visual
 * routine cards with checkmarks + a bundle discount bar (-15%). At the
 * 25% gallery phone a step row holds a check + a name only (thumb +
 * price + "الخطوة N" do not fit in 46px), and the bundle bar is two
 * short lines — the saving, not the struck-through sum, is the point. */
const BotanicalBundleSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1, p2] = [0, 1, 2].map((i) => theme.products[i % theme.products.length]);
  const steps = [p0, p1, p2];
  const sum = steps.reduce((s, p) => s + p.price, 0);
  const discount = Math.round(sum * 0.15);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        {steps.map((p) => (
          <div
            key={p.id}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border px-1.5 py-0.5"
            style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
          >
            <span
              className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
            >
              <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[7px] leading-tight font-bold">{p.name}</div>
            </div>
          </div>
        ))}
        <div
          className="shrink-0 rounded-xl px-2 py-0.5"
          style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
        >
          <div className="truncate text-[7px] font-bold">الباقة كاملة</div>
          <div className="truncate pt-0.5 text-[6px] font-black">وفّر {discount} ج (-15%)</div>
        </div>
        <SheetCta theme={theme}>أضف الباقة ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 8 — Immersive Product Showcase & Quick-Bag Drawer (cinematic core):
 * dark glass preview + glowing CTA + quick-bag rows + a COD / InstaPay
 * -5% compact pill. Glass tints follow the theme (dark glass on dark
 * stores, light glass on light ones) — the archetype is picked by the
 * COMPUTED theme, never the template name. At the 25% gallery phone the
 * bag rows are thumb + name (prices live in the glass overlay), and the
 * two pills collapse to one "InstaPay -5% · COD" pill. */
const CinematicShowcaseSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1] = [0, 1].map((i) => theme.products[i % theme.products.length]);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="shrink-0">
          <CoverSmartImage src={p0.imageUrl} alt={p0.name} className="aspect-[16/9] w-full overflow-hidden rounded-xl object-cover @[22rem]:rounded-[12px]" loading="lazy" />
          {/* Module 3: name + price in a flex band below the photo
              (was a glass overlay floating across it). */}
          <div
            className="mt-1 flex items-baseline justify-between gap-1.5 rounded-lg px-1.5 py-1"
            style={{ backgroundColor: theme.cardBg, color: theme.textColor }}
          >
            <span className="min-w-0 truncate text-[8px] font-black leading-tight @[22rem]:text-[12px]">{p0.name}</span>
            <span className="shrink-0 tabular-nums text-[8px] font-black @[22rem]:text-[11.5px]" style={{ color: theme.priceColor }}>
              <StorePrice product={p0} />
            </span>
          </div>
        </div>
        <div className="shrink-0">
          {[p0, p1].map((p) => (
            <div key={p.id} className="flex items-center gap-1.5 border-b py-0.5 last:border-b-0" style={{ borderColor: withAlpha(theme.textColor, 0.12) }}>
              <CoverSmartImage slot="thumbnail" src={p.imageUrl} alt={p.name} className="h-3.5 w-3.5 shrink-0 rounded-md object-cover" loading="lazy" />
              <div className="min-w-0 flex-1 truncate text-[7px] font-bold">{p.name}</div>
            </div>
          ))}
        </div>
        <div className="mt-auto shrink-0 pt-1">
          <span
            className="flex h-5 items-center justify-center gap-1 truncate rounded-full px-1 text-[6px] font-black whitespace-nowrap @[22rem]:h-10 @[22rem]:rounded-xl @[22rem]:px-3 @[22rem]:text-[12px]"
            style={{
              backgroundColor: theme.accent,
              color: theme.onAccent,
              boxShadow: `0 0 18px ${withAlpha(theme.accent, 0.65)}`,
            }}
          >
            <Zap className="h-3 w-3 shrink-0" />
            اطلب الآن ←
          </span>
          <div className="flex items-center justify-center gap-1">
            <span
              className="truncate rounded-full border px-1 py-0.5 text-[5px] font-black"
              style={{ borderColor: withAlpha(theme.textColor, 0.2) }}
            >
              InstaPay -5%·COD
            </span>
          </div>
        </div>
      </div>
    </SheetShell>
  );
};

/** Phone 2 switch: archetype screen for the template, checkout sheet
 * only as the unreachable fallback. */
export const Phone2Sheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  switch (phone2ArchetypeFor(theme)) {
    case 'editorial':
      return <EditorialStorySheet theme={theme} />;
    case 'bento':
      return <BentoSpecSheet theme={theme} />;
    case 'filmstrip':
      return <FilmstripConfiguratorSheet theme={theme} />;
    case 'vs':
      return <VsComparisonSheet theme={theme} />;
    case 'vault':
      return <VaultDropSheet theme={theme} />;
    case 'monolith':
      return <MonolithCraftSheet theme={theme} />;
    case 'botanical':
      return <BotanicalBundleSheet theme={theme} />;
    case 'cinematic':
      return <CinematicShowcaseSheet theme={theme} />;
    case 'checkout':
    default:
      return <MiniCheckoutSheet theme={theme} />;
  }
};

/**
 * ScaledDesktopPreview (2026-12-12, desktop-card zoom fix).
 *
 * The desktop card used to render MiniStorefront raw inside the ~360px
 * 16/10 stage. MiniStorefront is container-driven, so at 360px it took
 * its MOBILE branch: hamburger bar, the "سلة التسوق [2]" pill eating
 * ~37% of the navbar, clipped store names ("...base"), cramped hero,
 * first product row below the fold — a zoomed phone layout labelled
 * "desktop". The card now renders the SAME MiniStorefront (same axes,
 * same Phase 5 header presets, same theme/products — no parallel
 * renderer, so the miniature stays faithful to the modal's live
 * storefront) on a true 1280px virtual desktop canvas, downscaled into
 * the stage with transform: scale(stageWidth / 1280) ≈ 0.281. At a
 * 1280px container every @[64rem] desktop rule fires exactly as in the
 * 1352px modal: 72px 3-zone navbar with horizontal nav links (zero
 * hamburgers), h1 48px, CTA h-12 px-7 15px, 4-col product grid,
 * titles 15px / prices 16px tabular — then the whole canvas shrinks
 * proportionally, like a real desktop screenshot in a card.
 *
 * Chrome strip: h-[22px] at REAL card scale (never scaled) — traffic
 * dots + an honest URL pill (<SITE_HOST>/demo/<id>, the
 * template's real demo route; sketchorder.com is NOT Kareem's domain
 * and is never rendered).
 *
 * Hover pan: the scale lives on the OUTER canvas div, the pan
 * translateY on an INNER child (.mk-desktop-pan, index.css) so the two
 * transforms never conflict. Fine pointers only, ~3.4s ease-in-out
 * down to --mk-pan (revealing the product grid / footer), glide back
 * on leave; prefers-reduced-motion: no pan. The pan distance is the
 * measured content height clamped to [visible, visible + 680] virtual
 * px, so a short storefront (hero 'none' + rows) pans only as far as
 * its footer and a tall one pans the full 680.
 *
 * White-frame history: a 390px transform-scale phone once never
 * painted live (see the phone-frame note at the top of this file).
 * This canvas is a different structure — the scaled element is a
 * plain block with an explicit 1280px width inside an overflow-hidden
 * viewport, measured by ResizeObserver before paint
 * (useLayoutEffect), no IntersectionObserver / lazy reveal gating —
 * and it is probe-verified painting headless at card sizes
 * (research/desktop-card-scaler-2026-12-12/: stage pixel sampling,
 * 12+ cards, scroll paint cost). will-change is hover-only (CSS).
 */
const DESKTOP_CANVAS_W = 1280;
const DESKTOP_CHROME_H = 22;
const DESKTOP_PAN_MAX = 680;

export const ScaledDesktopPreview: React.FC<{ template: StudioTemplateMeta; override?: TemplateOverride; cardData?: TemplateCardData }> = ({ template, override, cardData }) => {
  const { t } = useLanguage();
  const theme = templateCardTheme(template, override, cardData);
  const stageRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<HTMLDivElement>(null);
  // 360×225 is the typical card stage; the layout effect below measures
  // the real stage synchronously before first paint.
  const [stageSize, setStageSize] = useState({ w: 360, h: 225 });
  const [naturalH, setNaturalH] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setStageSize((prev) =>
          Math.abs(prev.w - r.width) > 0.5 || Math.abs(prev.h - r.height) > 0.5
            ? { w: r.width, h: r.height }
            : prev,
        );
      }
    };
    measure();
    return observeCoverResize(el, measure);
  }, []);

  // Natural (unclipped) content height at 1280px, so the canvas is
  // exactly as tall as the storefront needs: the products wrapper is
  // measured by its content (it grows to pin the footer when the
  // canvas is taller than the content — scrollable mode), every other
  // section by its own height, plus vertical margins (offer/trust
  // strips). Re-measured on root resize (font/image settle).
  useLayoutEffect(() => {
    const root = panRef.current?.firstElementChild as HTMLElement | null;
    if (!root) return;
    const measure = () => {
      let total = 0;
      for (const child of Array.from(root.children) as HTMLElement[]) {
        if (child.offsetHeight === 0) continue; // e.g. bottom bar hidden @64rem
        const cs = getComputedStyle(child);
        total += (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
        if (child.hasAttribute('data-mini-products')) {
          const inner = Math.max(
            0,
            ...Array.from(child.children).map((c) => (c as HTMLElement).offsetHeight),
          );
          total += inner + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
        } else {
          total += child.offsetHeight;
        }
      }
      if (total > 0) {
        setNaturalH((prev) => (prev === null || Math.abs(prev - total) > 4 ? total : prev));
      }
    };
    measure();
    return observeCoverResize(root, measure);
  }, [template.id]);

  const scale = stageSize.w / DESKTOP_CANVAS_W;
  const visibleH = Math.max(0, (stageSize.h - DESKTOP_CHROME_H) / scale);
  const canvasH = Math.min(
    Math.max(naturalH ?? visibleH + DESKTOP_PAN_MAX, visibleH),
    visibleH + DESKTOP_PAN_MAX,
  );
  const pan = Math.max(0, canvasH - visibleH);

  return (
    <div
      ref={stageRef}
      data-desktop-stage
      className="absolute inset-0 flex flex-col overflow-hidden"
      style={
        {
          backgroundColor: theme.bgPage,
          '--mk-scale': scale.toFixed(4),
          '--mk-pan': `-${pan.toFixed(1)}px`,
        } as React.CSSProperties
      }
    >
      {/* Browser chrome at real card scale — dots + honest URL pill. */}
      <div
        data-browser-chrome
        className="flex h-[22px] shrink-0 items-center gap-2 border-b border-black/10 px-2.5"
        style={{ backgroundColor: theme.cardBg }}
        dir="ltr"
      >
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-red-400" />
          <span className="h-2 w-2 rounded-full bg-amber-400" />
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
        </span>
        <span
          data-browser-url
          className="flex h-[15px] min-w-0 flex-1 items-center justify-center gap-1 truncate rounded-full px-2 tabular-nums text-[8px] font-bold whitespace-nowrap"
          style={{ backgroundColor: withAlpha(theme.textColor, 0.07), color: theme.textColor }}
        >
          <Lock className="h-2.5 w-2.5 shrink-0 opacity-60" />
          <span className="truncate">{SITE_HOST}/demo/{template.id}</span>
        </span>
        <span className="w-[42px] shrink-0" aria-hidden="true" />
      </div>
      {/* Scaled viewport: 1280px canvas (outer, scale) → pan (inner,
          translateY) → the real MiniStorefront in stage mode (shorter
          hero / height-fitting thumbs, so hero + first product row are
          visible at rest inside the ~722 virtual px viewport). */}
      <div className="relative flex-1 overflow-hidden">
        <div
          data-scaled-canvas
          className="absolute top-0 left-0"
          style={{
            width: DESKTOP_CANVAS_W,
            height: canvasH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <div
            ref={panRef}
            data-desktop-pan
            className="mk-desktop-pan flex flex-col"
            style={{ height: canvasH }}
          >
            <MiniStorefront theme={theme} compact={false} t={t} stage scrollable />
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Cover hero props (full-bleed hero system, Part A): headline is the
 * template's own short hero line (override tagline > eo.heroLine >
 * TEMPLATE_TAGLINES_MAP > capped description — theme carries no
 * headline/tagline fields), tagline is the category badge, featured
 * is the first real demo product. Variant comes from the ordered
 * catalog map in lib/heroArchetypes (adjacency-safe), never a hash.
 */
const COVER_ARABIC_RE = /[\u0600-\u06FF]/;
/** EN cover text: dictionary translation when one exists, else the
 *  English fallback — an Arabic template-content string never leaks
 *  into an English-platform cover (scoped final: ?lang=en zero
 *  Arabic). Brand-adapted (merchant's own copy) covers are exempt:
 *  that text is the merchant's, in their language. */
export function coverTextEn(text: string | undefined, fallback: string): string {
  if (!text) return fallback;
  if (!COVER_ARABIC_RE.test(text)) return text;
  const translated = storeT('en')(text);
  return translated !== text && !COVER_ARABIC_RE.test(translated) ? translated : fallback;
}
export function localizedCoverProducts(theme: TemplateCardTheme, lang: StoreLanguage): CustomProduct[] {
  if (lang !== 'en' || theme.brandAdapted) return theme.products;
  return theme.products.map((p, i) => ({
    ...p,
    name: coverTextEn(p.name, `Featured item ${i + 1}`),
    category: coverTextEn(p.category, 'Featured'),
    description: p.description ? coverTextEn(p.description, '') : p.description,
    tag: p.tag ? coverTextEn(p.tag, '') || undefined : p.tag,
    badge: p.badge ? coverTextEn(p.badge, '') || undefined : p.badge,
    sizes: p.sizes?.filter((s) => !COVER_ARABIC_RE.test(s)),
    colors: p.colors?.map((c, ci) => ({ ...c, name: coverTextEn(c.name, `Colour ${ci + 1}`) })),
    features: p.features?.filter((x) => !COVER_ARABIC_RE.test(x)),
  }));
}
export function localizedCoverCategories(theme: TemplateCardTheme, lang: StoreLanguage): string[] {
  if (lang !== 'en' || theme.brandAdapted) return theme.categories;
  return theme.categories.map((c, i) => coverTextEn(c, i === 0 ? 'Featured' : `Collection ${i + 1}`));
}

function coverHeroProps(theme: TemplateCardTheme, override?: TemplateOverride, lang: StoreLanguage = 'ar', t?: TFunction) {
  const en = lang === 'en' && !theme.brandAdapted;
  const taglineAr = (override ?? getTemplateOverride(theme.template.id))?.layoutConfig?.taglineAr;
  const headline = theme.brandAdapted
    ? theme.brandHeadline ?? theme.tagline ?? coverHeadline(theme.template.description, 48)
    : en && t
      ? coverHeadline(tplTagline(theme.template, t), 48)
      : taglineAr ??
        theme.template.eo?.heroLine ??
        theme.tagline ??
        coverHeadline(theme.template.description, 48);
  const coverProducts = localizedCoverProducts(theme, lang);
  const featured = coverProducts[0];
  return {
    name: theme.storeName,
    slug: theme.template.id,
    niche: theme.niche,
    heroImage: theme.previewImage,
    accent: theme.accent,
    headline,
    heroLine1: theme.brandAdapted ? theme.brandHeroLine1 : undefined,
    heroLine2: theme.brandAdapted ? theme.brandHeroLine2 : undefined,
    tagline: theme.brandAdapted
      ? theme.brandEyebrow ?? theme.template.categoryBadge
      : en && t
        ? tplBadge(theme.template, t)
        : theme.template.categoryBadge,
    subtitle: theme.brandAdapted
      ? theme.brandSubtitle ?? theme.template.description
      : en && t
        ? tplDescription(theme.template, t)
        : theme.template.description,
    featuredName: featured?.name,
    featuredPrice: featured?.price,
    products: coverProducts.slice(0, 4).map((p) => ({
      name: p.name,
      price: p.price,
      imageUrl: p.imageUrl,
      originalPrice: p.originalPrice,
      category: p.category,
    })),
    categories: localizedCoverCategories(theme, lang),
    variant: heroArchetypeForTemplate(theme.template.id, theme.niche),
    polarity: heroPolarityForTemplate(theme.template.id, theme.niche),
    displayFont: displayFontForTemplate(
      theme.template.id,
      theme.niche,
      theme.template.category,
    ),
    ctaLabel: theme.brandAdapted ? theme.brandCta ?? heroCtaLabel(theme) : heroCtaLabel(theme, lang),
    logoUrl: theme.logoUrl,
    showStoreName: theme.showStoreNameWithLogo,
    nicheAdapted: theme.brandAdapted,
    headerPreset: headerPresetForAxis(theme.axes.header),
    cardBg: theme.cardBg,
    textColor: theme.textColor,
    onAccent: theme.onAccent,
    category: theme.template.category,
    cartCount: 2,
    cartTotal: theme.products[0].price + theme.products[1 % theme.products.length].price,
    announcement:
      theme.brandAnnouncement ||
      (theme.axes.header === 'announcement' || theme.axes.header === 'announcement-ticker-glass'
        ? en && t
          ? tplBadge(theme.template, t)
          : theme.template.tag
        : null),
  };
}

/**
 * Inferno cover first fold: the REAL InfernoPizza header + blended
 * hero (firstFoldOnly extraction), handlers disabled via isCover.
 * Generic templates are exact — same StorefrontFirstFold the live
 * store renders. Paradigm templates mount their REAL component
 * (ParadigmCoverFirstFold below, Wave 5 TPL-13).
 */
const InfernoCoverFirstFold: React.FC<{
  theme: TemplateCardTheme;
  layout: 'desktop' | 'mobile';
}> = ({ theme, layout }) => {
  const { t, lang: platformLang } = useLanguage();
  const coverLang: StoreLanguage = theme.brandAdapted ? 'ar' : platformLang;
  const currency = coverLang === 'en' || (theme.template.id === 'inferno' && !theme.brandAdapted) ? 'EGP' : 'ج.م';
  const SpecialCover =
    theme.template.id === 'monolith' ? LazyMonolithDrop
    : theme.template.id === 'atelier' ? LazyAtelierCouture
    : theme.template.id === 'stride' ? LazyStrideKinetic
    : theme.template.id === 'nexus' ? LazyNexusBlueprint
    : theme.template.id === 'aether' ? LazyAetherGlass
    : theme.template.id === 'chrono' ? LazyChronoVault
    : theme.template.id === 'void-raw' ? LazyVoidRaw
    : theme.template.id === 'kutla-studio' ? LazyKutlaStudio
    : theme.template.id === 'noise-street' ? LazyNoiseStreet
    : LazyInfernoPizza;
  return (
  <StoreLanguageProvider lang={coverLang}>
  <StoreBrandProvider brand={{ logoUrl: theme.logoUrl, showStoreNameWithLogo: theme.showStoreNameWithLogo }}>
  <Suspense
    fallback={
      <div className="h-full w-full" style={{ backgroundColor: theme.bgPage }} aria-hidden="true" />
    }
  >
  <SpecialCover
    firstFoldOnly
    isCover
    products={localizedCoverProducts(theme, coverLang)}
    currency={currency}
    accent={theme.accent}
    onAccText={theme.onAccent}
    formatPrice={(n) => `${n.toLocaleString('en-US')} ${currency}`}
    layout={layout}
    cart={[]}
    onAddToCart={() => {}}
    onUpdateQty={() => {}}
    onRemoveFromCart={() => {}}
    bundleResult={{ lines: [], discount: 0, applied: false }}
    cartSubtotal={0}
    shippingFee={0}
    grandTotal={0}
    freeShipThreshold={theme.template.eo?.freeShippingThreshold}
    onCodSubmit={async () => ({ ok: false, error: 'cover' })}
    storeName={theme.storeName}
    tagline={coverLang === 'en' ? tplTagline(theme.template, t) : theme.tagline}
    brandAdapted={theme.brandAdapted}
    brandHeadline={theme.brandHeadline}
    brandHeroLine1={theme.brandHeroLine1}
    brandHeroLine2={theme.brandHeroLine2}
    brandSubtitle={theme.brandSubtitle}
    brandHeroImage={theme.brandAdapted ? theme.previewImage : undefined}
    logoUrl={theme.logoUrl}
    showStoreNameWithLogo={theme.showStoreNameWithLogo}
    initialLang={theme.brandAdapted ? 'ar' : platformLang === 'en' ? 'en' : theme.template.id === 'inferno' && !/[\u0600-\u06FF]/.test(theme.tagline ?? '') ? 'en' : 'ar'}
  />
  </Suspense>
  </StoreBrandProvider>
  </StoreLanguageProvider>
  );
};


/** Theme -> lazy paradigm cover component (undefined = generic). */
export function paradigmCoverComponentFor(
  theme: TemplateCardTheme,
): ParadigmComponent | undefined {
  const flag = theme.paradigmFlag;
  // Inferno has its own firstFoldOnly cover extraction above.
  if (!flag || flag === 'infernoPizza' || flag === 'monolithDrop' || flag === 'atelierCouture' || flag === 'strideKinetic' || flag === 'nexusBlueprint' || flag === 'aetherGlass' || flag === 'chronoVault' || flag === 'voidRaw' || flag === 'kutlaStudio' || flag === 'noiseStreet') return undefined;
  return PARADIGM_COMPONENTS[flag];
}

/**
 * Paradigm cover first fold (Wave 5, TPL-13): mounts the template's
 * REAL paradigm storefront at native size inside the scaled stage,
 * inert (pointer-events-none via the stage canvas) and cropped to
 * the first fold by the stage height — the cover is the actual
 * component top, not an architecture-rendered approximation. The
 * stage lazy-mounts near the viewport, so a 144-card gallery never
 * mounts all 22 at once. Honest caveat: components sized in dvh
 * resolve against the viewer's viewport height, so the crop point
 * can differ a few % from a specific device — the composition,
 * header, hero, products and copy are the real ones.
 */
const ParadigmCoverFirstFold: React.FC<{
  theme: TemplateCardTheme;
  layout: 'desktop' | 'mobile';
  component: ParadigmComponent;
}> = ({ theme, layout, component: Component }) => {
  const { lang: platformLang } = useLanguage();
  const coverLang: StoreLanguage = theme.brandAdapted ? 'ar' : platformLang;
  const currency = coverLang === 'en' ? 'EGP' : 'ج.م';
  return (
  <div
    dir={coverLang === 'en' ? 'ltr' : 'rtl'}
    data-paradigm-cover={theme.template.id}
    className={`pointer-events-none h-full w-full overflow-hidden select-none dw-${theme.designWorld} ${resolveStoreBackground(null).className}`}
    style={{ backgroundColor: theme.bgPage, fontFamily: theme.template.fontFamily, '--acc': theme.accent, '--bg-ink': theme.textColor, ...resolveStoreBackground(null).vars } as React.CSSProperties}
  >
    <StoreLanguageProvider lang={coverLang}>
    <StoreBrandProvider brand={{ logoUrl: theme.logoUrl, showStoreNameWithLogo: theme.showStoreNameWithLogo }}>
    <Suspense
      fallback={
        <div className="h-full w-full" style={{ backgroundColor: theme.bgPage }} aria-hidden="true" />
      }
    >
    <Component
      products={localizedCoverProducts(theme, coverLang)}
      currency={currency}
      accent={theme.accent}
      onAccText={theme.onAccent}
      formatPrice={(n) => `${n.toLocaleString('en-US')} ${currency}`}
      layout={layout}
      cart={[]}
      onAddToCart={() => {}}
      onUpdateQty={() => {}}
      onRemoveFromCart={() => {}}
      bundleResult={{ lines: [], discount: 0, applied: false }}
      cartSubtotal={0}
      shippingFee={0}
      grandTotal={0}
      freeShipThreshold={theme.template.eo?.freeShippingThreshold}
      onCodSubmit={async () => ({ ok: false, error: 'cover' })}
      storeName={theme.storeName}
      logoUrl={theme.logoUrl}
      showStoreNameWithLogo={theme.showStoreNameWithLogo}
    />
    </Suspense>
    </StoreBrandProvider>
    </StoreLanguageProvider>
  </div>
  );
};

/** Boundary wrap so adapted covers replace native hardcoded
 *  copy/photos (Special/paradigm/generic alike). No overrides =
 *  display:contents pass-through, geometry untouched. */
const AdaptedSurface: React.FC<{ theme: TemplateCardTheme; children: React.ReactNode }> = ({ theme, children }) => (
  <CopyOverrideBoundary overrides={theme.brandCopyOverrides}>
    <ImageOverrideBoundary overrides={theme.brandImageOverrides}>
      {children}
    </ImageOverrideBoundary>
  </CopyOverrideBoundary>
);

/** Cover first fold at native size (1280 desktop / 390 mobile). */
const CoverFirstFold: React.FC<{
  theme: TemplateCardTheme;
  override?: TemplateOverride;
  layout: 'desktop' | 'mobile';
}> = ({ theme, override, layout }) => {
  const { t, lang: platformLang } = useLanguage();
  const coverLang: StoreLanguage = theme.brandAdapted ? 'ar' : platformLang;
  if (isSpecialTemplate(theme.template.id)) {
    return (
      <AdaptedSurface theme={theme}>
        <InfernoCoverFirstFold theme={theme} layout={layout} />
      </AdaptedSurface>
    );
  }
  const paradigmComponent = paradigmCoverComponentFor(theme);
  if (paradigmComponent) {
    return (
      <AdaptedSurface theme={theme}>
        <ParadigmCoverFirstFold theme={theme} layout={layout} component={paradigmComponent} />
      </AdaptedSurface>
    );
  }
  return (
    <AdaptedSurface theme={theme}>
      <StoreLanguageProvider lang={coverLang}>
        <StorefrontFirstFold
          {...coverHeroProps(theme, override, coverLang, t)}
          layout={layout}
          isCover
          lang={coverLang}
        />
      </StoreLanguageProvider>
    </AdaptedSurface>
  );
};

/**
 * Left phone: the template's REAL products section at native 390px
 * (header row + category chips + 2-col product grid with real photos,
 * names and prices), scaled into the phone by ScaledFirstFoldStage.
 * Inert spans only — no cart side effects from a cover.
 */
const CoverProductsFold: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const { lang: platformLang } = useLanguage();
  const coverLang: StoreLanguage = theme.brandAdapted ? 'ar' : platformLang;
  const inferno = (theme.template.id === 'inferno' && !theme.brandAdapted) || coverLang === 'en';
  const coverCategories = localizedCoverCategories(theme, coverLang);
  const coverProducts = localizedCoverProducts(theme, coverLang);
  return (
    <AdaptedSurface theme={theme}>
    <div
      dir={inferno ? 'ltr' : 'rtl'}
      aria-hidden="true"
      className="pointer-events-none flex h-full w-full flex-col overflow-hidden select-none"
      style={{ backgroundColor: theme.bgPage, color: theme.textColor }}
    >
      <div
        className="flex shrink-0 items-center justify-between px-4 pt-4 pb-3"
        style={{ backgroundColor: theme.cardBg }}
      >
        <span dir="auto" className="flex min-w-0 items-center gap-2 truncate text-lg font-black">
          {theme.logoUrl && (
            <BrandLogoMark
              customLogoUrl={theme.logoUrl}
              size={30}
              background={theme.cardBg}
              surfaceColor={theme.cardBg}
              storeName={theme.storeName}
            />
          )}
          {theme.showStoreNameWithLogo === false && theme.logoUrl ? '' : theme.storeName}
          <span aria-hidden="true" style={{ color: theme.accent }}>. </span>
        </span>
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: theme.accentStrong }}
        >
          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <div className="shrink-0 px-4 pt-4">
        <p className="text-2xl font-black">{coverLang === 'en' ? 'Products' : inferno ? 'The Menu' : 'المنتجات'}</p>
        <div className="mt-3 flex gap-2 overflow-hidden">
          {coverCategories.slice(0, 4).map((c, i) => (
            <span
              key={c}
              className="shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-black whitespace-nowrap"
              style={
                i === 0
                  ? { backgroundColor: theme.accentStrong, borderColor: theme.accentStrong, color: theme.onAccent }
                  : { backgroundColor: theme.cardBg, borderColor: theme.border }
              }
            >
              {c}
            </span>
          ))}
        </div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-3 overflow-hidden px-4 py-4">
        {coverProducts.slice(0, 6).map((prod) => (
          <div
            key={prod.id}
            className="flex flex-col gap-1.5 rounded-2xl border p-2.5"
            style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
          >
            <CoverSmartImage
              slot="product-card"
              src={prod.imageUrl}
              alt=""
              className="aspect-[4/5] w-full rounded-xl object-cover"
              loading="lazy"
            />
            <p className="line-clamp-2 min-h-[2.4em] text-[13px] leading-snug font-black">
              {prod.name}
            </p>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-black tabular-nums" style={{ color: theme.priceColor }}>
                {prod.price.toLocaleString('en-US')} {inferno ? 'EGP' : 'ج.م'}
              </span>
              <span
                className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-black"
                style={{ backgroundColor: theme.accentStrong, color: theme.onAccent }}
              >
                {inferno ? 'Add' : 'أضف'}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
    </AdaptedSurface>
  );
};

/**
 * Desktop stage (full-bleed hero system, Part A): browser frame
 * (chrome dots + honest demo URL) around the template's full-bleed
 * hero archetype at desktop-cover scale. ScaledDesktopPreview above
 * is kept exported for the preview modal path; the card stage no
 * longer renders the scaled 1280px MiniStorefront.
 */
/** Font stacks a cover canvas renders in: template meta stack +
 *  catalog display font (+ Playfair for the broadsheet masthead /
 *  Inferno serif). Handed to ScaledFirstFoldStage, which loads them
 *  batched when the card nears the viewport (Task B). */
function coverFontStacks(theme: TemplateCardTheme): string[] {
  const stacks = [
    theme.template.fontFamily,
    displayFontForTemplate(theme.template.id, theme.niche, theme.template.category),
  ];
  if (theme.axes.header === 'broadsheet-ink-masthead' || theme.template.id === 'inferno') {
    stacks.push("'Playfair Display', 'Amiri', serif");
  }
  return stacks;
}

export const TemplateDesktopStage: React.FC<{ template: StudioTemplateMeta; override?: TemplateOverride; cardData?: TemplateCardData }> = ({ template, override, cardData }) => {
  const theme = templateCardTheme(template, override, cardData);
  return (
    <div className="absolute inset-0 flex flex-col overflow-hidden rounded-[16px] border border-[#141517]/15 bg-[#080808]">
      <div
        data-browser-chrome
        className="flex h-[22px] shrink-0 items-center gap-2 border-b border-white/10 bg-[#141517] px-2.5"
        dir="ltr"
      >
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-red-400" />
          <span className="h-2 w-2 rounded-full bg-amber-400" />
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
        </span>
        <span
          data-browser-url
          className="flex h-[15px] min-w-0 flex-1 items-center justify-center gap-1 truncate rounded-full bg-white/10 px-2 text-[8px] font-bold whitespace-nowrap text-white/75 tabular-nums"
        >
          <Lock className="h-2.5 w-2.5 shrink-0 opacity-60" />
          <span className="truncate">{SITE_HOST}/demo/{template.id}</span>
        </span>
        <span className="w-[42px] shrink-0" aria-hidden="true" />
      </div>
      <div className="relative flex-1">
        {/* Real first fold at native 1280x800, scaled by
            cardWidth/1280 into the 16:10 browser frame (bottom crops
            under the chrome strip like a real browser viewport). */}
        <ScaledFirstFoldStage nativeWidth={1280} nativeHeight={800} placeholderBg={theme.bgPage} fontStacks={coverFontStacks(theme)}>
          <CoverFirstFold theme={theme} override={override} layout="desktop" />
        </ScaledFirstFoldStage>
      </div>
    </div>
  );
};

/**
 * Mobile stage: the stage cross-tints to the template's own palette
 * (accent wash over bgPage, radial vignette) with TWO upright iPhone 13
 * frames side-by-side — right phone (higher) = storefront home, left
 * phone (lower) = Phone 2 archetype screen (Phone2Sheet: editorial /
 * bento / filmstrip / vs / vault / monolith / botanical / cinematic —
 * the checkout sheet survives only as the unreachable fallback).
 * Both phones show the real live renders, scaled by the frame itself
 * (cqw), never a full StorefrontPreview per phone per card.
 *
 * CROP-TO-FILL (Phase 3 — this SUPERSEDES the C1 "phones must fit the
 * stage" note; Kareem explicitly wants the Apple/Framer/Mobbin look):
 * each phone is 46% of the stage width with a 2% gap; the bottom
 * ~32%/~37% extends past the stage's overflow-hidden bottom edge,
 * blended by a 26px edge-fade gradient.
 *
 * STAGGERED CHOREOGRAPHY (Kareem, 2026-12-14 — supersedes the old
 * -mt-4 + CSS translateY(16px) pair, which cancelled out to a measured
 * 2.9px stagger): the RIGHT phone (home: hero image above the fold,
 * ≤28-char headline, compact CTA) rises first, delay 0, and settles at
 * y=-14; the LEFT phone (product-spotlight Phone 2 sheet) follows at
 * delay 0.14s and settles at y=+14 — a fixed 28px stagger delta.
 * Spring physics; entrance is whileInView once (amount 0.15), except
 * the first 3 cards (coverIndex < 3) which animate on mount. Hover
 * elevates BOTH phones by 6px, preserving the delta. The row is
 * padded 14px at the top so the home phone's settled top sits flush
 * with the stage top (nothing clips) and the sheet sits 28px lower.
 * Physical sides are fixed regardless of direction: the row is
 * dir="ltr" with explicit order (sheet left, home right) even though
 * DOM order stays home-first. prefers-reduced-motion renders the
 * final settled positions with no animation (initial='show').
 *
 * 3D POSE (2026-12-12, .mk-phone3d-* in index.css): the stage row owns
 * perspective:1100px; the INNER wrappers carry only the rotate pose —
 * right rotateY(-6deg) rotateX(2deg) translateZ(16px) z-20, left
 * rotateY(6deg) rotateX(2deg) z-10 — all Y movement belongs to the
 * motion variants above, so CSS hover/reduced-motion rules can never
 * fight the stagger. Fine-pointer hover glides both front-facing with
 * a metallic sheen sweep; touch keeps the static ±6deg pose.
 *
 * CRISP RENDER (Module 2 blur fix, 2026-12-15): the mini screens are
 * native DOM at the phone's own width (cqw + compact integer
 * typography + 1px borders + antialiased text + w=600 cover-mini
 * images via CoverImageSlotContext) — no 390px box, no fractional
 * transform:scale() downscale, no persistent will-change. The
 * entrance spring is rounded to integer translateY every frame
 * (transformTemplate) and settles exactly at -14/+14;
 * onAnimationComplete clears will-change so no GPU layer (and its
 * soft raster) survives the entrance or a hover glide.
 */
const COVER_SPRING = { type: 'spring', stiffness: 260, damping: 24, mass: 0.9 } as const;
const COVER_HOME_VARIANTS: Variants = {
  hidden: { y: 14, opacity: 0 },
  show: { y: -14, opacity: 1, transition: { ...COVER_SPRING, delay: 0 } },
  hover: { y: -20, opacity: 1, transition: { ...COVER_SPRING, delay: 0 } },
};
const COVER_SHEET_VARIANTS: Variants = {
  hidden: { y: 42, opacity: 0 },
  show: { y: 14, opacity: 1, transition: { ...COVER_SPRING, delay: 0.14 } },
  hover: { y: 8, opacity: 1, transition: { ...COVER_SPRING, delay: 0 } },
};
export const TemplateMobileStage: React.FC<{
  template: StudioTemplateMeta;
  override?: TemplateOverride;
  /** Grid position: the first 3 cards animate on mount, the rest on
   *  whileInView. Omitted (admin draft) = whileInView. */
  coverIndex?: number;
  cardData?: TemplateCardData;
}> = ({ template, override, coverIndex, cardData }) => {
  const theme = templateCardTheme(template, override, cardData);
  const reduceMotion = useReducedMotion();
  const animateOnMount = coverIndex !== undefined && coverIndex < 3;
  // Blur fix: once a phone's entrance/hover animation completes, drop
  // will-change from it and its 3D-pose wrapper — a permanent GPU
  // layer keeps the mini screen on a soft cached raster.
  const homePhoneRef = useRef<HTMLDivElement>(null);
  const sheetPhoneRef = useRef<HTMLDivElement>(null);
  const clearWillChange = (el: HTMLDivElement | null) => {
    if (!el) return;
    el.style.willChange = 'auto';
    // Clear every descendant motion/CSS may have promoted (3D pose
    // wrapper, sheen, frame) — a surviving GPU layer keeps the native
    // 1:1 mini screen on a soft cached raster (cover blur).
    el.querySelectorAll<HTMLElement>('*').forEach((node) => {
      if (node.style.willChange) node.style.willChange = 'auto';
    });
    el.querySelector<HTMLElement>('.mk-phone3d')?.style.setProperty('will-change', 'auto');
  };
  const clearStageWillChange = () => {
    clearWillChange(homePhoneRef.current);
    clearWillChange(sheetPhoneRef.current);
  };
  // Module 3 palette-tinted radial stage: flagship templates carry a
  // hand-derived mobileStageTintHex (accent washed into bgPage, see
  // studioData); every other template derives the same wash here.
  // An ambient radial spotlight sits behind the phones — accent glow
  // on dark stages (phones glow), a deeper tint vignette on light
  // stages (phones pop).
  const stageTint = template.mobileStageTintHex ?? theme.bgPage;
  return (
    <div
      data-mobile-stage
      data-stage-tint={stageTint}
      className="absolute inset-0 overflow-hidden antialiased"
      style={{
        background: `radial-gradient(90% 75% at 50% 38%, ${withAlpha(theme.accent, theme.dark ? 0.42 : 0.3)}, transparent 70%), radial-gradient(130% 100% at 50% 0%, ${withAlpha(theme.accent, theme.dark ? 0.3 : 0.2)}, ${stageTint} 72%)`,
      }}
    >
      {/* Ambient spotlight core behind the phones + edge vignette:
          warm white core on dark tints, soft shadow falloff on light. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: theme.dark
            ? `radial-gradient(65% 55% at 50% 42%, rgba(255,255,255,0.16), transparent 70%), radial-gradient(120% 120% at 50% 50%, transparent 52%, rgba(0,0,0,0.42) 100%)`
            : `radial-gradient(65% 55% at 50% 42%, rgba(255,255,255,0.5), transparent 70%), radial-gradient(120% 120% at 50% 50%, transparent 55%, ${withAlpha(theme.accent, 0.16)} 100%)`,
        }}
      />
      <motion.div
        dir="ltr"
        data-cover-row
        className="absolute inset-x-0 top-0 flex items-start justify-center gap-[2%] pt-[14px]"
        style={{ perspective: '1100px' }}
        initial={reduceMotion ? 'show' : 'hidden'}
        {...(animateOnMount
          ? { animate: 'show' }
          : { whileInView: 'show', viewport: { once: true, amount: 0.15 } })}
        whileHover={reduceMotion ? undefined : 'hover'}
        onHoverEnd={clearStageWillChange}
        onAnimationComplete={clearStageWillChange}
      >
        <CoverImageSlotContext.Provider value="cover-mini">
        <motion.div
          ref={homePhoneRef}
          data-cover-phone="home"
          variants={COVER_HOME_VARIANTS}
          className="relative z-20 order-2 w-[46%]"
          transformTemplate={({ y }) => `translateY(${Math.round(Number(y ?? 0))}px)`}
          onAnimationComplete={() => clearWillChange(homePhoneRef.current)}
        >
          <div className="mk-phone3d mk-phone3d-home relative">
            <Realistic3DIPhoneFrame
              variant="card-mini"
              statusBarTheme={theme.dark ? 'dark' : 'light'}
              statusBarBg={theme.bgPage}
            >
              {/* Real mobile first fold at native 390x844 scaled to
                  the phone width; 32px native safe-area spacer clears
                  the frame's status-bar/notch overlay. */}
              <ScaledFirstFoldStage nativeWidth={390} nativeHeight={844} placeholderBg={theme.bgPage} fontStacks={coverFontStacks(theme)}>
                <div className="flex h-full w-full flex-col" style={{ backgroundColor: theme.bgPage }}>
                  <div aria-hidden="true" className="h-8 shrink-0" />
                  <div className="min-h-0 flex-1">
                    <CoverFirstFold theme={theme} override={override} layout="mobile" />
                  </div>
                </div>
              </ScaledFirstFoldStage>
            </Realistic3DIPhoneFrame>
            <span aria-hidden="true" className="mk-phone3d-sheen" />
          </div>
        </motion.div>
        <motion.div
          ref={sheetPhoneRef}
          data-cover-phone="spotlight"
          variants={COVER_SHEET_VARIANTS}
          className="relative z-10 order-1 w-[46%]"
          transformTemplate={({ y }) => `translateY(${Math.round(Number(y ?? 0))}px)`}
          onAnimationComplete={() => clearWillChange(sheetPhoneRef.current)}
        >
          <div className="mk-phone3d mk-phone3d-sheet relative">
            <Realistic3DIPhoneFrame
              variant="card-mini"
              statusBarTheme={theme.dark ? 'dark' : 'light'}
              statusBarBg={theme.bgPage}
            >
              {/* Real products section at native 390x844, scaled. */}
              <ScaledFirstFoldStage nativeWidth={390} nativeHeight={844} placeholderBg={theme.bgPage} fontStacks={coverFontStacks(theme)}>
                <div className="flex h-full w-full flex-col" style={{ backgroundColor: theme.bgPage }}>
                  <div aria-hidden="true" className="h-8 shrink-0" />
                  <div className="min-h-0 flex-1">
                    <CoverProductsFold theme={theme} />
                  </div>
                </div>
              </ScaledFirstFoldStage>
            </Realistic3DIPhoneFrame>
            <span aria-hidden="true" className="mk-phone3d-sheen" />
          </div>
        </motion.div>
        </CoverImageSlotContext.Provider>
      </motion.div>
      {/* Bottom 26px edge-blend: stage tint -> transparent, so the
          cropped phone bottoms fade into the stage instead of slicing. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-[26px]"
        style={{ background: `linear-gradient(to top, ${stageTint}, transparent)` }}
      />
    </div>
  );
};

/**
 * Narrow REAL viewport (2026-12-23 proportions): the public demo
 * route renders TemplateLiveStorefront interactive with
 * compact=false / fill=false at any width, so Special/Inferno
 * paradigms were forced layout='desktop' on a 393px phone — the
 * desktop tree squeezed into phone width (Kutla h1 20px, CTA below
 * the fold). Both preview surfaces already force mobile mode on
 * small viewports (DemoStorefront + TemplateLivePreviewModal via
 * useSmallPreviewViewport, fill=true), and covers/admin previews
 * are non-interactive, so interactive + !compact + !fill + narrow
 * window is exactly the public demo. The hook is inert unless
 * `enabled`, and covers (native 1280/390 canvas, isCover) never
 * pass through here.
 */
function useNarrowRealViewport(enabled: boolean): boolean {
  const [narrow, setNarrow] = useState<boolean>(
    () => enabled && typeof window !== 'undefined' && window.innerWidth < 768,
  );
  useEffect(() => {
    if (!enabled) { setNarrow(false); return; }
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setNarrow(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [enabled]);
  return enabled && narrow;
}

/**
 * The bare mini storefront at full size, for the preview modal only
 * (mounted when the modal opens, never in the grid). The modal wraps
 * it in a scrollable container, so it fills at least the viewport and
 * grows with its content.
 */
export const TemplateLiveStorefront: React.FC<{
  template: StudioTemplateMeta;
  compact?: boolean;
  /**
   * Fill mode (preview-modal MOBILE branch only — Worker A, 2026-12-11):
   * the mini storefront stretches its products to fill the 844px phone
   * screen, so a short storefront (no hero + short product rows) cannot
   * strand a blank band of page background between the products and the
   * footer. Desktop modal / gallery / Studio never pass it, so their
   * renders are byte-identical.
   */
  fill?: boolean;
  /**
   * Interactive mode (Phase 5 Module 4): the storefront is live —
   * filters, search, quick-view, demo cart and checkout sheet. The
   * modal mounts the StoreCartProvider; every other call site leaves
   * this off and renders the static storefront exactly as before.
   */
  interactive?: boolean;
  /**
   * Motion effects (Module 2): interactive surfaces (preview modal, demo
   * route) run the engine with the balanced default set — there is no
   * merchant config on those surfaces yet. Static/gallery renders never
   * mount the engine (143 cards stay effect-free for performance).
   */
  motionEffects?: readonly MotionEffectId[];
  /** M6 admin draft preview: unpublished override to merge instead of
   *  the published registry entry. Public callers omit it. */
  override?: TemplateOverride;
  /** Inferno demo route: the route's store-language state, so the
   *  paradigm mounts in it and its header pill stays in sync with the
   *  preview top-bar toggle. The preview modal omits it (English
   *  default — Inferno is English-first). */
  storeLangHint?: StoreLanguage;
  onStoreLangChange?: (lang: StoreLanguage) => void;
  /** Merchant copy overrides («النصوص») when a config exists for
   *  this surface (demo/preview callers normally have none, so
   *  defaults render unchanged). */
  copyOverrides?: Record<string, string>;
  /** FIX3: per-template galleryLite card data (demo/store fallback
   *  hosts pass it so no catalog provider registration is needed). */
  cardData?: TemplateCardData;
}> = ({ template, compact = false, fill = false, interactive = false, motionEffects, override, storeLangHint, onStoreLangChange: onStoreLangChangeProp, copyOverrides, cardData }) => {
  const { t } = useLanguage();
  // Module 3 mobile header pill: surfaces that own the language state
  // (demo route) pass onStoreLangChange; the preview modal does not, so
  // interactive renders fall back to a local state + provider wrap
  // below — the pill is never a dead button. Initial = hint / ambient
  // provider lang (Inferno English-first), exactly as before.
  const ambientLang = useStoreLanguage().lang;
  const [localLang, setLocalLang] = useState<StoreLanguage>(
    () => storeLangHint ?? (template.id === 'inferno' ? 'en' : ambientLang),
  );
  const onStoreLangChange = onStoreLangChangeProp ?? setLocalLang;
  // Public demo on a real phone: Special/Inferno paradigms get the
  // mobile tree (see useNarrowRealViewport). Standard templates
  // resolve through MiniHero's responsive first fold instead.
  const narrowLive = useNarrowRealViewport(interactive && !compact && !fill);
  const paradigmLayout: 'mobile' | 'desktop' =
    fill || compact || narrowLive ? 'mobile' : 'desktop';
  React.useSyncExternalStore(subscribeBrandPreviewLite, getBrandPreviewSnapshot, getBrandPreviewSnapshot);
  const theme = templateCardTheme(template, override, cardData);
  const demo = useDemoStore();
  const effectiveMotion =
    motionEffects ?? override?.layoutConfig?.motionEffects ??
    getTemplateOverride(template.id)?.layoutConfig?.motionEffects;
  // Inferno flagship paradigm (2026-12-15): interactive surfaces
  // (demo route + preview modal) render the real InfernoPizza
  // storefront wired to the demo cart; static covers keep the
  // MiniStorefront (dark menu-6 axes + real products) exactly like
  // every other paradigm template's card.
  const SpecialDemo =
    template.id === 'monolith' ? LazyMonolithDrop
    : template.id === 'atelier' ? LazyAtelierCouture
    : template.id === 'stride' ? LazyStrideKinetic
    : template.id === 'nexus' ? LazyNexusBlueprint
    : template.id === 'aether' ? LazyAetherGlass
    : template.id === 'chrono' ? LazyChronoVault
    : template.id === 'void-raw' ? LazyVoidRaw
    : template.id === 'kutla-studio' ? LazyKutlaStudio
    : template.id === 'noise-street' ? LazyNoiseStreet
    : null;
  const infernoBody =
    interactive && (template.id === 'inferno' || SpecialDemo) && demo ? (
      <Suspense
        fallback={
          <div className="min-h-full w-full" style={{ backgroundColor: theme.bgPage }} aria-hidden="true" />
        }
      >
      {SpecialDemo ? (
      <SpecialDemo
        products={theme.products}
        currency={storeCurrencyLabel('ج.م', localLang)}
        accent={theme.accent}
        onAccText={theme.onAccent}
        formatPrice={(n) => `${n} ${storeCurrencyLabel('ج.م', localLang)}`}
        layout={paradigmLayout}
        cart={demo.lines.map((l): CartItem => ({ ...l.product, quantity: l.qty, selectedSize: l.size, selectedColor: l.color ?? '' }))}
        onAddToCart={(prod, size, color) => demo.addItem(prod, { size: size || 'L', color: color || null })}
        onUpdateQty={(index, delta) => { const line = demo.lines[index]; if (line) demo.updateQty(line.key, delta); }}
        onRemoveFromCart={(index) => { const line = demo.lines[index]; if (line) demo.removeItem(line.key); }}
        bundleResult={{ lines: [], discount: 0, applied: false }}
        cartSubtotal={demo.subtotal}
        shippingFee={codShipping(demo.subtotal, theme.template.eo?.freeShippingThreshold, false, { governorate: 'الجيزة' })}
        grandTotal={demo.subtotal + codShipping(demo.subtotal, theme.template.eo?.freeShippingThreshold, false, { governorate: 'الجيزة' })}
        freeShipThreshold={theme.template.eo?.freeShippingThreshold}
        onCodSubmit={async () => { demo.clearCart(); demo.showToast('محاكاة طلب تجريبي ناجحة ✓'); return { ok: true, orderId: `DEMO-${Math.floor(1000 + Math.random() * 9000)}` }; }}
        storeName={theme.storeName}
        tagline={theme.tagline}
        logoUrl={theme.logoUrl}
        showStoreNameWithLogo={theme.showStoreNameWithLogo}
        initialLang={storeLangHint ?? 'ar'}
        onLangChange={onStoreLangChange}
      />
      ) : (
      <LazyInfernoPizza
        products={theme.products}
        currency={storeCurrencyLabel('ج.م', localLang)}
        accent={theme.accent}
        onAccText={theme.onAccent}
        formatPrice={(n) => `${n} ${storeCurrencyLabel('ج.م', localLang)}`}
        layout={paradigmLayout}
        cart={demo.lines.map(
          (l): CartItem => ({
            ...l.product,
            quantity: l.qty,
            selectedSize: l.size,
            selectedColor: l.color ?? '',
          }),
        )}
        onAddToCart={(prod, size, color) =>
          demo.addItem(prod, { size: size || 'Regular', color: color || null })
        }
        onUpdateQty={(index, delta) => {
          const line = demo.lines[index];
          if (line) demo.updateQty(line.key, delta);
        }}
        onRemoveFromCart={(index) => {
          const line = demo.lines[index];
          if (line) demo.removeItem(line.key);
        }}
        bundleResult={{ lines: [], discount: 0, applied: false }}
        cartSubtotal={demo.subtotal}
        shippingFee={codShipping(demo.subtotal, theme.template.eo?.freeShippingThreshold, false, { governorate: 'الجيزة' })}
        grandTotal={demo.subtotal + codShipping(demo.subtotal, theme.template.eo?.freeShippingThreshold, false, { governorate: 'الجيزة' })}
        freeShipThreshold={theme.template.eo?.freeShippingThreshold}
        onCodSubmit={async () => {
          // Demo simulation only — never a real order (DemoStoreContext).
          demo.clearCart();
          demo.showToast('محاكاة طلب تجريبي ناجحة ✓');
          return { ok: true, orderId: `DEMO-${Math.floor(1000 + Math.random() * 9000)}` };
        }}
        storeName={theme.storeName}
        tagline={theme.tagline}
        brandAdapted={theme.brandAdapted}
        brandHeadline={theme.brandHeadline}
        brandHeroLine1={theme.brandHeroLine1}
        brandHeroLine2={theme.brandHeroLine2}
        brandSubtitle={theme.brandSubtitle}
        brandHeroImage={theme.brandAdapted ? theme.previewImage : undefined}
        logoUrl={theme.logoUrl}
        showStoreNameWithLogo={theme.showStoreNameWithLogo}
        initialLang={theme.brandAdapted ? 'ar' : (storeLangHint ?? 'en')}
        onLangChange={onStoreLangChange}
      />
      )}
      </Suspense>
    ) : null;
  const rawBody = infernoBody ?? (
    <MiniStorefront theme={theme} compact={compact} t={t} scrollable fill={fill} interactive={interactive} onStoreLangChange={onStoreLangChange} />
  );
  const body = (
    <StoreBrandProvider brand={{ logoUrl: theme.logoUrl, showStoreNameWithLogo: theme.showStoreNameWithLogo }}>
      <CopyOverrideBoundary overrides={{ ...theme.brandCopyOverrides, ...copyOverrides }}>
        <ImageOverrideBoundary overrides={theme.brandImageOverrides}>
          {rawBody}
        </ImageOverrideBoundary>
      </CopyOverrideBoundary>
    </StoreBrandProvider>
  );
  // Audit C: the demo/preview root binds the template's OWN font +
  // accent tokens (it previously inherited the platform font and set
  // no --acc, so demo != Studio preview != bought store for every
  // template whose meta font is not Cairo). Gallery card covers use
  // MiniStorefront directly and are untouched.
  const demoFontFamily = theme.template.fontFamily;
  const demoDisplayFont = displayFontForTemplate(
    template.id,
    theme.niche,
    template.category,
  );
  useEffect(() => {
    // Preview/demo on demand (Task B): meta stack + catalog display
    // font + Playfair (broadsheet masthead / Inferno serif accent),
    // one batched CSS2 request.
    ensureGoogleFontsLoaded(
      demoFontFamily,
      demoDisplayFont,
      "'Playfair Display', 'Amiri', serif",
    );
  }, [demoFontFamily, demoDisplayFont]);
  const rootThemeStyle = {
    backgroundColor: theme.bgPage,
    '--acc': theme.accentStrong,
    '--on-acc': theme.onAccent,
    '--acc-text': theme.accentText,
    '--acc-raw': theme.accent,
    ...storeThemeVars({ fontFamily: demoFontFamily, accentColor: theme.accent }),
  } as React.CSSProperties;
  if (!interactive) {
    return (
      <div className="flex min-h-full flex-col" style={rootThemeStyle} data-surface="store">
        {body}
      </div>
    );
  }
  const interactiveBody = (
    <MotionEffectsRoot
      effects={effectiveMotion ?? BALANCED_MOTION_EFFECTS}
      accent={theme.accent}
      className="relative flex min-h-full flex-col"
      style={rootThemeStyle}
      dataSurface="store"
    >
      {body}
    </MotionEffectsRoot>
  );
  // Demo route already wraps us in its provider (it owns the state);
  // modal renders get the local provider so the pill flip re-renders
  // the whole storefront in the other language/direction.
  return onStoreLangChangeProp ? (
    interactiveBody
  ) : (
    <StoreLanguageProvider lang={localLang}>{interactiveBody}</StoreLanguageProvider>
  );
};

// ---------------------------------------------------------------------------
// SHARED MARKETPLACE CARD (Worker 2, home-strip unification, 2026-12-11).
//
// The gallery card, extracted verbatim from TemplatesShowcasePage so the
// home strip ("قوالب المتاجر الحية") and the #/templates gallery render
// the SAME card from the SAME component — one source of truth, no copied
// markup to drift apart again. Previously the home strip used the older
// TemplateCardComposition angled collage (tilted desktop frame + one
// overlapping phone, name-only caption, whole card a <button>), while the
// gallery used the locked 16:10 stage + dual iPhone frames + full
// footer + action rows — the mismatch Kareem's 2026-12-11 iPhone
// screenshots caught. Both call sites now render this component; the
// only per-site differences are the props: the gallery passes its live
// previewMode + stagger delay, the home strip passes its own live
// previewMode (ModeSwitcher beside the "قوالب المتاجر الحية" heading,
// default mobile — the mode Kareem compared, and the phone-first
// audience's view) and no stagger.
// ---------------------------------------------------------------------------

// The 22 most recently added templates (2026-12-10): Batch 14
// (Athar, Diya, Madar, Nawah, Port, Meter, Safo, Rashfa) + the
// 14-template push (Mihwar, Nasaq, Kadr, Sabk, Fariq, Riwaq, Sarh, Nada,
// Hal, Naseej, Chroma, Ard, Numo, VoltLab).
export const NEW_TEMPLATE_IDS: ReadonlySet<string> = new Set([
  'athar', 'diya', 'madar', 'nawah', 'port', 'meter', 'safo', 'rashfa',
  'mihwar', 'nasaq', 'kadr', 'sabk', 'fariq', 'riwaq', 'sarh', 'nada',
  'hal', 'naseej', 'chroma', 'ard', 'numo', 'voltlab',
  'inferno', // flagship artisan pizza (2026-12-15)
  'monolith', // Special streetwear drop (2026-12-16)
  'atelier', 'stride', 'nexus', 'aether', 'chrono', // Special five (2026-12-17)
  'void-raw', 'kutla-studio', 'noise-street', // Special streetwear trio (2026-12-18)
]);

// ---------------------------------------------------------------------------
// CATALOG TIER (Phase 3, decided by Kareem 2026-12-11 ~20:05 EET).
// Precedence: جديد > Pro > مجاني. Tier is a CATALOG label only — no
// pricing, checkout or plan gating anywhere.
// Fix 5 (2026-12-12): FEATURE_FLAGS.ENABLE_PRO_TIER=false hides Pro
// everywhere (precedence becomes جديد > مجاني); data below unchanged.
//
// - جديد: NEW_TEMPLATE_IDS above (22 + Inferno 2026-12-15 = 23;
//   catalog 144 = جديد 23 + مجاني 121 while the Pro tier is off).
// - Pro: the featured Batch 13–16 set — i.e. the TEMPLATE_FEATURES keys
//   in templateFeatures.ts minus the 22 جديد ids. Verified FROM CODE by
//   the Phase 3 probe (research/gallery-density-2026-12-11/worker-density/
//   tier-probe.ts): TEMPLATE_FEATURES has 31 keys; the 22 dedicated
//   paradigm components (AtharBlinds … SarhConfigurator, wired in
//   TenantLiveStore / FullPageStoreStudio) are exactly the 22 جديد ids,
//   so Pro is the 9 remaining featured ids below. NOTE the count differs
//   from the brief's expected 8: the brief assumed Mada was deleted in
//   the dedup, but Mada IS in the 143 (STUDIO_TEMPLATES, probe-verified),
//   so the code-grounded counts are جديد 22 / Pro 9 / مجاني 112 = 143.
//   If Kareem wants Mada out of Pro (or out of the catalog), that is a
//   one-line change here — do not silently drop it.
// - مجاني: everything else.
// ---------------------------------------------------------------------------
export type TemplateTier = 'new' | 'pro' | 'free';

export const PRO_TEMPLATE_IDS: ReadonlySet<string> = new Set([
  'frame', 'kaset', 'set', 'cero', 'mada', 'kode', 'volt', 'kicks', 'teko',
]);

export function templateTierFor(id: string): TemplateTier {
  // Kareem 2026-12-18: Special = Pro category (badge/filter/order
  // gating all read this). The Special pill still renders instead
  // of the plain Pro pill, labelled «سبيشيال • برو».
  if (isSpecialTemplate(id)) return 'pro';
  if (NEW_TEMPLATE_IDS.has(id)) return 'new';
  // Fix 5 (2026-12-12): Pro tier disabled via FEATURE_FLAGS.ENABLE_PRO_TIER
  // — former Pro templates read مجاني (جديد > مجاني), data above intact.
  if (FEATURE_FLAGS.ENABLE_PRO_TIER && PRO_TEMPLATE_IDS.has(id)) return 'pro';
  return 'free';
}

/**
 * Dual-tier 'Special' pill (Phase 1): premium dark-ink gradient with an
 * accent dot + hairline, «سبيشيال» label (Kareem 2026-12-18), compact h-26 to sit in the
 * single-row card footer exactly where the catalog tier pill sat.
 * HomeTemplatesStrip duplicates this markup inline (importing this
 * module would pull the marketplace card chunk onto the home page).
 */
export const SpecialTemplateBadge: React.FC = () => {
  const { lang } = useLanguage();
  return (
  <span
    dir={lang === 'en' ? 'ltr' : 'rtl'}
    data-special-template-badge=""
    className="inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border border-[#F97316]/45 bg-gradient-to-b from-[#26262B] to-[#101013] px-2.5 text-[11.5px] font-black leading-none tracking-wide whitespace-nowrap text-white shadow-[0_4px_14px_-6px_rgba(249,115,22,0.55)] select-none"
  >
    <span
      aria-hidden="true"
      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F97316] shadow-[0_0_6px_rgba(249,115,22,0.9)]"
    />
    {lang === 'en' ? 'Special • Pro' : 'سبيشيال • برو'}
  </span>
  );
};

/** Catalog tier pill: مجاني subtle | برو ink | جديد accent (no emoji), compact h-26.
 *  Special-tier templates (config/template-tiers) REPLACE the catalog
 *  pill with the Special pill — the footer is a single row, so the two
 *  never stack; likes/heart beside it are untouched. */
export const TierBadge: React.FC<{ tier: TemplateTier; templateId?: string }> = ({
  tier,
  templateId,
}) => {
  const { t } = useLanguage();
  if (isSpecialTemplate(templateId)) {
    return <SpecialTemplateBadge />;
  }
  if (tier === 'new') {
    return (
      <PlatformBadge variant="accent" size="compact">{t('gallery.tierNew')}</PlatformBadge>
    );
  }
  // Defensive: even a direct 'pro' prop renders مجاني while the flag is off.
  if (tier === 'pro' && FEATURE_FLAGS.ENABLE_PRO_TIER) {
    return (
      <PlatformBadge variant="ink" size="compact">{t('gallery.tierPro')}</PlatformBadge>
    );
  }
  return (
    <PlatformBadge variant="subtle" size="compact">{t('gallery.tierFree')}</PlatformBadge>
  );
};

export interface TemplateMarketplaceCardProps {
  template: StudioTemplateMeta;
  previewMode: PreviewMode;
  isFavorite: boolean;
  /** Legacy: the tier is now derived from the id via templateTierFor
   * (Phase 3); call sites still pass this, kept for compatibility. */
  isNew: boolean;
  isDarkMode: boolean;
  /** Stagger for the site-reveal entrance (gallery only). */
  animationDelayMs?: number;
  onPreview: (template: StudioTemplateMeta) => void;
  onUseTemplate: (template: StudioTemplateMeta) => void;
  onToggleFavorite: (id: string) => void;
  /** M6 admin draft preview (unpublished override). Public omits it. */
  override?: TemplateOverride;
  /** M2 likes pill. Admin draft preview passes false (its favorite
   *  toggle is a no-op, so a live counter there would lie). */
  showLikes?: boolean;
  /** Grid position for the dual-phone cover choreography: first 3
   *  cards animate on mount, the rest whileInView (mobile stage). */
  coverIndex?: number;
  /** Phase 1.6 gallery data (products/categories/niche/tagline/
   *  flag). Catalog hosts omit it and use the registered provider. */
  cardData?: TemplateCardData;
}

// Memoised (Task C virtualization): the gallery windows 144 cards in/out
// of the DOM; a mounted card must not re-render when the page re-renders
// (search keystroke, favorite toggle elsewhere) as long as its own props
// are unchanged. Call sites pass stable callbacks (useCallback in the
// showcase page) so the shallow compare actually holds.
export const TemplateMarketplaceCard: React.FC<TemplateMarketplaceCardProps> = React.memo(
  function TemplateMarketplaceCard({
    template,
    previewMode,
    isFavorite,
    isDarkMode,
    animationDelayMs,
    onPreview,
    onUseTemplate,
    onToggleFavorite,
    override,
    showLikes = true,
    coverIndex,
    cardData,
  }: TemplateMarketplaceCardProps) {
  const { t } = useLanguage();
  // Brand-preview revision: mounted (virtualized) cards re-render on
  // apply/pause/clear; unmounted slots never subscribe.
  React.useSyncExternalStore(subscribeBrandPreviewLite, getBrandPreviewSnapshot, getBrandPreviewSnapshot);
  const theme = templateCardTheme(template, override, cardData);
  const effectiveOverride = override ?? getTemplateOverride(template.id);
  const niche =
    effectiveOverride?.layoutConfig?.nicheId ??
    storeNicheForTemplate(theme.niche, template.category, template.id);
  // Catalog tier is derived from the id (Phase 3: جديد > Pro > مجاني);
  // the isNew prop stays in the interface for the existing call sites
  // but the tier function is the single source of truth.
  const tier = templateTierFor(template.id);
  // cover-paused: mounted-but-offscreen covers (gallery prefetch
  // window, home strip below the fold) freeze CSS animations via
  // a class toggled directly on the article — shared IO, no React
  // re-render. The gallery slot's data-inview rule stays as the
  // slot-level backstop; this covers home/admin cards too.
  const cardRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    return observeCoverIntersection(el, (isIntersecting) => {
      el.classList.toggle('cover-paused', !isIntersecting);
    });
  }, []);

  // Cursor tilt on template cards (desktop only). The pointer position
  // over a card writes --rx / --ry (max ±2deg); the .fx-tilt-card rule
  // turns them into a small rotateX/rotateY, so the card follows the
  // cursor like a physical card being held. Touch pointers and
  // prefers-reduced-motion are ignored — the card stays flat.
  const handleCardPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', `${(px * 4).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${(-py * 4).toFixed(2)}deg`);
  };
  const handleCardPointerLeave = (e: React.PointerEvent<HTMLElement>) => {
    e.currentTarget.style.setProperty('--rx', '0deg');
    e.currentTarget.style.setProperty('--ry', '0deg');
  };

  return (
    <article
      ref={cardRef}
      data-template-cover={template.id}
      onPointerMove={handleCardPointerMove}
      onPointerLeave={handleCardPointerLeave}
      // STEP 6: content-visibility lives ONLY on the thumbnail stage
      // below (the scaled storefront canvas), never on the whole card
      // — card chrome/footer/actions always render (find-in-page,
      // focus and screen readers keep the full card).
      className={`tpl-cover-card site-reveal fx-tilt-card group relative flex flex-col rounded-[20px] border border-[var(--mk-hairline)] bg-[var(--mk-card)] p-3.5 shadow-[0_8px_20px_-12px_rgba(20,21,23,0.14)] transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-1 hover:border-[#F97316] hover:shadow-[0_18px_36px_-16px_rgba(20,21,23,0.28)] motion-reduce:transform-none`}
      style={animationDelayMs !== undefined ? { animationDelay: `${animationDelayMs}ms` } : undefined}
    >
      {/* Worker E: covers are fixed-width canvases — AutoFit inside
          measures once, no ResizeObserver per cover. */}
      <AutoFitStaticContext.Provider value={true}>
      {/* Locked 16:10 preview stage. */}
      <div data-cover-thumbnail className="relative aspect-[16/10] overflow-hidden rounded-[14px] [content-visibility:auto] [contain-intrinsic-size:auto_220px]">
        <div data-surface="store" className="absolute inset-0">
        <CoverImageSlotContext.Provider
          value={previewMode === 'mobile' ? 'cover-mini' : 'cover-desktop'}
        >
          {previewMode === 'desktop' ? (
            <TemplateDesktopStage template={template} override={override} cardData={cardData} />
          ) : (
            <TemplateMobileStage template={template} override={override} coverIndex={coverIndex} cardData={cardData} />
          )}
        </CoverImageSlotContext.Provider>
        </div>
        {theme.brandAdapted && (
          <span
            data-brand-adapted-badge
            className="absolute start-2.5 top-2.5 z-20 rounded-full bg-[#111111]/90 px-2.5 py-1 text-[10px] font-black text-white shadow-lg"
          >
            {t('gallery.brandAdapted')}
          </span>
        )}
        {/* Hover action capsule (fine pointers only — touch
            gets the always-visible thumb row below). */}
        <div className="mk-action-capsule absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
          <div className="marketplace-liquid-glass flex items-center gap-1.5 rounded-full p-1.5">
            <button
              type="button"
              onClick={() => onPreview(template)}
              className="sketch-btn-sm sketch-btn--secondary fx-btn flex !min-h-12 items-center gap-1.5 !px-3.5 !py-1 text-[11px] font-black whitespace-nowrap"
            >
              <ArrowUpLeft className="h-3.5 w-3.5" />
              <span>
                {previewMode === 'desktop' ? t('gallery.livePreview') : t('gallery.mobilePreview')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onUseTemplate(template)}
              className="sketch-btn-sm fx-btn flex !min-h-12 items-center gap-1.5 !px-3.5 !py-1 text-[11px] font-black whitespace-nowrap bg-[#9A3412] text-white hover:bg-[#7C2D12]"
            >
              <span>{t('gallery.useTemplate')}</span>
              <ArrowLeft className="h-3.5 w-3.5 ltr:rotate-180" />
            </button>
          </div>
        </div>
      </div>

      {/* Metadata footer — ONE single line (2026-12-12): English
          one-word title + niche/family subtitle inline on the same
          baseline at the RTL-start side (subtitle truncates first),
          TierBadge + heart vertically centered at the RTL-end side.
          The old stacked title-over-subtitle read as two lines and
          made the footer 52.6px tall; this is one ~32px row that
          never wraps. */}
      <div data-card-footer className="flex items-start justify-between gap-2 px-0.5 pt-3">
        {/* Module 5 cover hygiene: flex stacked title/sub — title
            line-clamp-1 at 18px, sub line-clamp-2 at 11px, both
            truncate-safe and >=7:1 on the card surface. */}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3
            data-card-title
            className="min-w-0 truncate text-[18px] leading-tight font-black line-clamp-1"
            style={{ color: isDarkMode ? '#FFFFFF' : '#111111' }}
            dir="auto"
          >
            {formatTemplateDisplayTitle(theme.template.name, theme.template.nameEn)}
          </h3>
          <p
            className="min-w-0 text-[11px] leading-snug font-bold line-clamp-2"
            style={{ color: isDarkMode ? '#E4E4E7' : '#3F3F46' }}
          >
            {theme.brandCustomNichePill ?? effectiveOverride?.customNicheAr ?? t(`categories.${niche}`)} • {t(`layoutChooser.family.${theme.family}`)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
          <TierBadge tier={tier} templateId={template.id} />
          {showLikes ? (
            <TemplateLikeButton
              slug={template.id}
              isFavorite={isFavorite}
              onToggleFavorite={onToggleFavorite}
              isDarkMode={isDarkMode}
              variant="card"
            />
          ) : (
            <span
              aria-hidden="true"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                isDarkMode ? 'border-[#2A2A2A] bg-[#262626]' : 'border-[var(--mk-hairline)] bg-white'
              }`}
            >
              <Heart className={`h-4 w-4 ${isDarkMode ? 'text-[#D4D4D8]' : 'text-[#52525B]'}`} />
            </span>
          )}
        </div>
      </div>

      {/* Zone 6 — always-visible thumb-action row (touch). */}
      <div className="mk-thumb-actions grid grid-cols-2 gap-2 pt-2 lg:hidden">
          <button
            type="button"
            onClick={() => onPreview(template)}
            className="sketch-btn-sm sketch-btn--secondary fx-btn flex !min-h-12 items-center justify-center gap-1.5 !px-3.5 !py-1 text-[11px] font-black"
          >
            <ArrowUpLeft className="h-4 w-4 text-[#9A3412] dark:text-[#FDBA74]" />
            <span>
              {previewMode === 'desktop' ? t('gallery.livePreview') : t('gallery.mobilePreview')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onUseTemplate(template)}
            className="sketch-btn-sm fx-btn flex !min-h-12 items-center justify-center gap-1.5 !px-3.5 !py-1 text-[11px] font-black bg-[#9A3412] text-white"
          >
            <span>{t('gallery.useTemplate')}</span>
            <ArrowLeft className="h-4 w-4 ltr:rotate-180" />
          </button>
        </div>
      </AutoFitStaticContext.Provider>
    </article>
  );
});
