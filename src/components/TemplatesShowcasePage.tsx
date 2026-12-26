// Templates marketplace gallery (Worker E rework, 2026-12-10).
//
// The "قوالب المتاجر الحية" marketplace, adapted from the spec's Next.js
// reference into this Vite/React stack (no new deps — see index.css
// "MARKETPLACE GALLERY" + marketplaceControls.tsx for the adaptations).
//
// Zones:
//  1. Sticky header, ONE clean row (Module 2, 2026-12-14): back arrow
//     + heading (القوالب on phones) + count pill (real count from
//     STUDIO_TEMPLATES, updates when filtered) | global [ديسكتوب |
//     موبايل] switcher + search toggle (search bar expands below the
//     row). No امتلك متجرك / امتلك موقعك الآن CTA in this header.
//     M toggles modes globally (ignored while typing).
//  2. Category pills (real niches from the catalog + الأقسام الأكبر)
//     with a sliding orange pill + instant search.
//  3. 3-column grid, locked 16:10 stage per card. Desktop mode: full-bleed
//     live desktop render that gently auto-scrolls on hover + a
//     liquid-glass action capsule. Mobile mode: palette-tinted stage with
//     TWO upright iPhone frames, staggered (right/home higher, left/
//     spotlight lower — never single/tilted/bento). Footer below the
//     stage: English one-word title, niche • paradigm, tier pill, heart.
//  4. Live Preview Modal (TemplateLivePreviewModal) — mounted only when
//     opened, never per card in the grid.
//  5. Bottom dock: FloatingBottomNav (Split 2026 liquid-glass dock —
//     Worker F replaced the socket-circle dock; see that component).
//  6. Mobile <1024px: 52px sticky header row, swipeable pills with
//     arrows outside the scroll area, full-width cards, always-visible
//     thumb-action row.
//
// TIER DATA — there is NO tier/isPro field in StudioTemplateMeta (verified
// by grep: the meta has no tier at all). What exists: every template ships
// free with the package, so the tier pill is مجاني for all templates
// except جديد for the most recently added ones (23 ids: the two
// 2026-12-10 pushes + Inferno 2026-12-15; catalog 144 = 23 جديد +
// 121 مجاني while ENABLE_PRO_TIER=false). The set lives in
// templateCardComposition.tsx (NEW_TEMPLATE_IDS / templateTierFor,
// next to the shared TemplateMarketplaceCard); Pro data stays intact
// behind the flag and no Pro pill renders while it is off. Dual-tier
// Phase 1 (2026-12-16): Inferno's جديد pill is replaced by the
// 'Special' pill (config/template-tiers) and its card moves into
// the premium Special Templates section above the grid. Worker D
// (2026-12-19): that section leads EVERY result — «الكل», each
// category, search, favorites and «الأقسام الأكبر» — with a
// counted divider before the rest; the rest keeps its view order
// and every template still appears exactly once.
//
// "الأقسام الأكبر" (gallery.mostUsed) — no usage telemetry exists
// anywhere in the codebase (no order counts per template are read
// client-side), so the pill is honestly labelled for what it is:
// templates in the three largest niches by real catalog count,
// largest niche first. It must never be relabelled "الأكثر استخداماً"
// until real order counts back it.
//
// FOOTER TITLE — English one-word display name only (#12, Kareem
// 2026-12-12, no exceptions); the Arabic meta.name is a hidden search
// keyword only and is never rendered as a template name.

import '../platform.css';
import { EmptySearchState } from './common/EmptySearchState';
import '../storefront.css';
import React, { Suspense, startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  ArrowRight,
  Heart,
  Search,
  X,
} from 'lucide-react';
import type { TemplateId } from '../types';
import type { StudioTemplateMeta } from './studioData';
// Phase 1.6 catalog-lite: the gallery list runs on the generated
// index (filter/search/order fields only); each card's full data
// (meta + products) loads from ./galleryLite/<id>.ts when its slot
// mounts. The 144-template catalog chunk never downloads for the
// gallery first paint; covers stay verbatim (byte-identical data,
// scripts/verify-gallery-lite.ts).
import { GALLERY_INDEX, type GalleryIndexEntry } from './galleryIndexLite';
import {
  loadGalleryCardData,
  type GalleryCardData,
} from './galleryLite';
import { STORE_CATEGORIES, storeNicheForTemplate, type StoreNicheId } from './storeCategories';
import {
  NEW_TEMPLATE_IDS,
  TemplateMarketplaceCard,
} from './templateCardComposition';
import type { TemplateOverride } from '../lib/templateOverrides';
import { ModeSwitcher, SlidingPillRow, type PreviewMode } from './marketplaceControls';
// Task A: live preview modal loads on first preview only.
const TemplateLivePreviewModal = React.lazy(() =>
  import('./TemplateLivePreviewModal').then((m) => ({ default: m.TemplateLivePreviewModal })),
);
import {
  FLAGSHIP_TOP_TEMPLATE_IDS,
  interleaveWithFlagshipPins,
  partitionSpecialFirst,
} from '../utils/interleave-templates';

// Phase 1.6: start the eager row's per-card data downloads as
// soon as this page chunk evaluates (parallel with first render),
// so flagship covers paint with the page instead of popping in
// after it. Cached promises — VirtualTemplateCard reuses them.
for (const id of FLAGSHIP_TOP_TEMPLATE_IDS.slice(0, 6)) {
  void loadGalleryCardData(id);
}
import { brandMarkFor } from '../config/brand-logos';
import {
  classifyStructuralArchitectures,
  photoSourceFor,
} from '../config/structural-architectures';
import { heroPolarityForTemplate } from '../lib/heroArchetypeLite';
import { playClick, playPaperFlip } from '../utils/soundEffects';
import { useFavorites } from '../lib/favorites';
import { useDockOverlaySignal } from '../lib/dockOverlay';
import { useLanguage } from '../i18n';
import { tplBadge, tplDescription, tplName } from '../i18n/templateText';
import { BrandPreviewTriggerBar } from './templates/BrandPreviewTriggerBar';
import { SketchButton } from './ui/SketchButton';
import { SketchBadge } from './ui/SketchBadge';
import {
  effectiveOrder,
  isTemplateVisible,
  useTemplateOverrides,
  visibleTemplateCount,
} from '../lib/templateOverrides';

interface TemplatesShowcasePageProps {
  onBackToHome: () => void;
  onSelectTemplateToStudio: (templateId: TemplateId) => void;
  onOpenLiveStore: (templateId: TemplateId) => void;
  onBuyTemplate: (templateId: TemplateId) => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  // Item 8 + 10 — favorites filter, controlled by App so the bottom nav's
  // احببته tab (#/templates/favorites) and this page's chip stay in sync.
  // The parent updates the hash when this changes; a reload on
  // #/templates/favorites re-opens the filter.
  favoritesOnly?: boolean;
  onFavoritesOnlyChange?: (showFavorites: boolean) => void;
}

/** Arabic-aware search folding: ة/ه, ي/ى, إ/أ/آ/ا, ؤ/و, ئ/ي and
 *  diacritics/tatweel all match, so "عبايه" finds "عباية" and a query
 *  typed without hamza still hits. Applied to BOTH haystack and query. */
const normalizeSearchText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');

// UX24 Egyptian synonyms: shoppers type برفان/كوتشي/هدوم, the
// catalog says عطور/أحذية/ملابس. Each dialect token expands to the
// canonical Arabic + niche id + English terms in the haystack.
const EGYPTIAN_SYNONYMS: Record<string, string[]> = {
  'برفان': ['عطور', 'perfume'], 'برفيوم': ['عطور', 'perfume'], 'عطر': ['عطور', 'perfume'],
  'كوتشي': ['احذيه', 'shoes', 'sneaker'], 'كوتش': ['احذيه', 'shoes'], 'جزمه': ['احذيه', 'shoes'],
  'حذاء': ['احذيه', 'shoes'], 'شنطه': ['شنط', 'shoes', 'luggage'], 'شنط': ['احذيه', 'luggage'],
  'هدوم': ['ملابس', 'fashion'], 'لبس': ['ملابس', 'fashion'], 'عبايه': ['ملابس', 'fashion', 'modest'],
  'فساتين': ['ملابس', 'fashion'], 'فستان': ['ملابس', 'fashion'], 'تيشيرت': ['ملابس', 'fashion', 'tees'],
  'هودي': ['ملابس', 'fashion', 'hoodie'], 'بنطلون': ['ملابس', 'fashion', 'pants'],
  'اكل': ['الطعام', 'food'], 'مطعم': ['الطعام', 'food'], 'برجر': ['الطعام', 'food', 'burger'],
  'بيتزا': ['الطعام', 'food', 'pizza'], 'حلويات': ['الطعام', 'food', 'sweets', 'bakery'],
  'كيك': ['مخبوزات', 'bakery', 'food'], 'قهوه': ['قهوه', 'coffee', 'food'], 'كافيه': ['قهوه', 'coffee'],
  'مكياج': ['تجميل', 'beauty'], 'ميكب': ['تجميل', 'beauty'], 'بشره': ['تجميل', 'beauty', 'skincare'],
  'موبايل': ['الكترونيات', 'electronics'], 'تليفون': ['الكترونيات', 'electronics'],
  'هاتف': ['الكترونيات', 'electronics'], 'لاب توب': ['الكترونيات', 'electronics'],
  'ساعه': ['ساعات', 'watches'], 'نضاره': ['ساعات ونظارات', 'watches'], 'نظاره': ['ساعات ونظارات', 'watches'],
  'دهب': ['مجوهرات', 'jewelry'], 'ذهب': ['مجوهرات', 'jewelry'], 'اكسسوار': ['اكسسوارات', 'jewelry'],
  'عربيه': ['سيارات', 'automotive'], 'سياره': ['سيارات', 'automotive'],
  'كتاب': ['الكتب', 'books'], 'كتب': ['الكتب', 'books'],
  'لعبه': ['العاب', 'toys'], 'العاب': ['العاب', 'toys'], 'اطفال': ['العاب', 'toys', 'kids'],
  'ورد': ['زراعه', 'plants', 'flower'], 'نبات': ['زراعه', 'plants'],
  'اثاث': ['اثاث', 'furniture'], 'كنبه': ['اثاث', 'furniture'], 'ديكور': ['ديكور', 'decor', 'furniture'],
  'رياضه': ['لياقه', 'fitness'], 'جيم': ['لياقه', 'fitness'], 'بروتين': ['لياقه', 'fitness', 'protein'],
  'قطه': ['حيوانات', 'pets'], 'كلب': ['حيوانات', 'pets'],
  'عجله': ['دراجات', 'bikes'], 'دراجه': ['دراجات', 'bikes'],
};
const matchesSearch = (haystack: string, normalizedQuery: string): boolean => {
  if (!normalizedQuery) return true;
  return normalizedQuery.split(/\s+/).filter(Boolean).every((token) => {
    if (haystack.includes(token)) return true;
    const alternatives = EGYPTIAN_SYNONYMS[token] ?? [];
    return alternatives.some((alt) => haystack.includes(normalizeSearchText(alt)));
  });
};

// ---------------------------------------------------------------------------
// WINDOWED GALLERY (Task C): true mount/unmount virtualization for the
// 144-card grid. Previously every card (each a scaled 1280px storefront
// canvas / dual-phone stage) stayed in the DOM and only
// content-visibility skipped its rendering — thousands of nodes, images
// and observers alive for the whole page.
//
// - First 6 cards mount immediately (above the fold, no IO wait).
// - Every slot is observed with rootMargin 90px (Worker E DOM<1400 gate: 1640 @120px/9 cards, row3 top 1006 > 900+90, so 6 cards at load; ~350px rows): a card mounts before
//   it scrolls into view and UNMOUNTS once it leaves the 600px window,
//   so only the visible rows (+600px each side) exist as real cards.
// - Unmounted slots render ONE height-locked skeleton node. Before a
//   card has ever mounted, .tpl-card-skeleton (index.css) reproduces
//   the card geometry exactly (16:10 stage via padding-top % + fixed
//   footer/thumb-row allowance); after first mount the measured px
//   height is locked in, so unmount/remount never shifts scroll
//   position. A width change (resize/rotate) invalidates the lock and
//   the geometric skeleton takes over until the card mounts again.
// - The card itself is React.memo (templateCardComposition) and the
//   page passes stable callbacks, so page re-renders do not re-render
//   mounted cards. content-visibility:auto stays on the card article.
// DOM target: <1400 nodes on the templates page (144 slots + ~1 node
// per unmounted skeleton + only the windowed cards' subtrees).
// ---------------------------------------------------------------------------
// PERF-01 (Pass B): height locks are keyed by template AND preview
// mode (desktop 16:10 stage vs mobile dual-phone stage have different
// heights — a mode switch used to reuse the other mode's lock and
// jump scroll), and a ResizeObserver keeps the lock current while the
// card is mounted (font load / footer wrap / rotation), instead of a
// one-shot layout-effect measure that went stale.
const measuredCardHeights = new Map<string, { height: number; width: number }>();
const heightLockKey = (templateId: string, mode: PreviewMode) => `${templateId}:${mode}`;

// PERF-01: ONE shared IntersectionObserver for all 144 slots instead
// of one observer per card.
type SlotCallback = (isIntersecting: boolean) => void;
// Hysteresis window: mount 200px before the card reaches the
// viewport so heavy Special covers never mount synchronously at
// the scroll edge, unmount beyond 500px so scrolling back/forth
// never thrashes mount/unmount while DOM stays windowed. Two
// shared observers total, callbacks keyed per observer.
const slotObservers = new Map<number, { observer: IntersectionObserver; callbacks: WeakMap<Element, SlotCallback> }>();
const observeSlot = (el: Element, cb: SlotCallback, margin = 250): (() => void) => {
  if (typeof IntersectionObserver === 'undefined') {
    cb(true);
    return () => undefined;
  }
  let entry = slotObservers.get(margin);
  if (!entry) {
    const callbacks = new WeakMap<Element, SlotCallback>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) callbacks.get(e.target)?.(e.isIntersecting);
      },
      { rootMargin: `${margin}px 0px`, threshold: 0 },
    );
    entry = { observer, callbacks };
    slotObservers.set(margin, entry);
  }
  entry.callbacks.set(el, cb);
  entry.observer.observe(el);
  return () => {
    entry.callbacks.delete(el);
    entry.observer.unobserve(el);
  };
};

// Stagger heavy cover mounts one per frame so a scroll fling never
// mounts a whole row of real storefronts in one long task. Each
// mount renders as a transition: React can yield mid-cover instead
// of blocking scroll input on one synchronous storefront render.
let mountQueue: Promise<void> = Promise.resolve();
const scheduleCardMount = (fn: () => void) => {
  mountQueue = mountQueue.then(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => { startTransition(fn); resolve(); });
  }));
};

interface VirtualTemplateCardProps {
  /** Gallery index entry (filter/search/order fields). */
  entry: GalleryIndexEntry;
  previewMode: PreviewMode;
  isFavorite: boolean;
  isNew: boolean;
  isDarkMode: boolean;
  animationDelayMs?: number;
  coverIndex?: number;
  override?: TemplateOverride;
  showLikes?: boolean;
  platformLang?: string;
  onPreview: (template: StudioTemplateMeta) => void;
  onUseTemplate: (templateId: TemplateId) => void;
  onToggleFavorite: (id: string) => void;
  /** Above-the-fold slot: mount immediately, no IO wait. A boolean
   *  (not the grid index) so filtering/search reorders don't change
   *  every card's props and defeat the memo below (PERF-01). */
  eager: boolean;
}

// PERF-01: memoised with an explicit compare. The grid index,
// animationDelayMs and coverIndex are deliberately NOT compared —
// they are mount-time choreography (frozen in refs below), and
// comparing them re-rendered every mounted card on any filter/search
// reorder. Everything that changes what the card SHOWS is compared.
const VirtualTemplateCard: React.FC<VirtualTemplateCardProps> = React.memo(
  function VirtualTemplateCard({ eager, entry, ...cardProps }) {
    const { t, lang } = useLanguage();
    const slotRef = useRef<HTMLDivElement | null>(null);
    const everMountedRef = useRef(eager);
    const [mounted, setMounted] = useState(eager);
    const [lockedHeight, setLockedHeight] = useState<number | null>(null);
    // Phase 1.6: per-card gallery data, loaded when the slot
    // mounts (eager row immediately, windowed cards at the 250px
    // IO margin — the same moment the card itself used to mount).
    // Until it lands the slot shows the existing height-locked
    // skeleton, so the cover never flashes wrong content.
    const [cardData, setCardData] = useState<GalleryCardData | null>(null);
    const templateId = entry.id;
    const previewMode = cardProps.previewMode;
    useEffect(() => {
      if (!mounted || cardData) return;
      let cancelled = false;
      void loadGalleryCardData(templateId).then((data) => {
        if (!cancelled && data) setCardData(data);
      });
      return () => {
        cancelled = true;
      };
    }, [mounted, cardData, templateId]);
    // Frozen mount-time choreography (see compare note above).
    const frozenDelayRef = useRef(cardProps.animationDelayMs);
    const frozenCoverIndexRef = useRef(cardProps.coverIndex);

    // Becoming eager after a reorder mounts immediately.
    useEffect(() => {
      if (eager) {
        everMountedRef.current = true;
        setMounted(true);
      }
    }, [eager]);

    // A preview-mode switch invalidates any lock from the other mode.
    useEffect(() => {
      setLockedHeight(null);
    }, [previewMode]);

    useEffect(() => {
      const slot = slotRef.current;
      if (!slot) {
        setMounted(true);
        return;
      }
      const offNear = observeSlot(slot, (isIntersecting) => {
        slot.dataset.inview = isIntersecting ? '1' : '0';
        if (isIntersecting) {
          everMountedRef.current = true;
          scheduleCardMount(() => setMounted(true));
        }
      }, 200);
      const offFar = observeSlot(slot, (isIntersecting) => {
        if (!isIntersecting) {
          // Lock the exact measured height before unmounting so the
          // skeleton occupies precisely the card's space (no scroll
          // jump). A stale lock from another width/mode is dropped
          // and the geometric skeleton takes over.
          const measured = measuredCardHeights.get(heightLockKey(templateId, previewMode));
          setLockedHeight(
            measured && Math.abs(measured.width - slot.clientWidth) <= 1
              ? measured.height
              : null,
          );
          setMounted(false);
        }
      }, 500);
      return () => { offNear(); offFar(); };
    }, [templateId, previewMode]);

    // Height lock (Worker E: NO ResizeObserver on covers — one RO per
    // mounted card was pure overhead for a value only read at
    // unmount). Measure before paint on mount, once more when
    // webfonts land (footer re-wrap), and rely on the width check at
    // unmount to drop a lock made stale by rotation/resize (the
    // geometric skeleton then takes over). Card geometry is fixed
    // (16:10 stage + fixed footer), so nothing else moves it.
    useLayoutEffect(() => {
      if (!mounted) return;
      const slot = slotRef.current;
      if (!slot) return;
      const measure = () => {
        const height = slot.offsetHeight;
        if (height > 0) {
          measuredCardHeights.set(heightLockKey(templateId, previewMode), {
            height,
            width: slot.clientWidth,
          });
        }
      };
      measure();
      let cancelled = false;
      document.fonts?.ready.then(() => {
        if (!cancelled) measure();
      }).catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, [mounted, templateId, previewMode]);

    return (
      <div ref={slotRef} data-template-slot={templateId} className="tpl-card-slot">
        {mounted && cardData ? (
          <TemplateMarketplaceCard
            template={cardData.meta}
            cardData={cardData}
            previewMode={cardProps.previewMode}
            isFavorite={cardProps.isFavorite}
            isNew={cardProps.isNew}
            isDarkMode={cardProps.isDarkMode}
            override={cardProps.override}
            showLikes={cardProps.showLikes}
            onPreview={cardProps.onPreview}
            onUseTemplate={(tmpl) => cardProps.onUseTemplate(tmpl.id)}
            onToggleFavorite={cardProps.onToggleFavorite}
            coverIndex={frozenCoverIndexRef.current}
            // Entrance stagger only on the very first mount; a card
            // windowed back in must appear instantly, not replay it.
            animationDelayMs={everMountedRef.current && !eager ? 0 : frozenDelayRef.current}
          />
        ) : (
          <div
            data-template-skeleton={templateId}
            className="tpl-card-skeleton"
            style={
              lockedHeight != null
                ? { height: `${lockedHeight}px`, paddingTop: 0 }
                : undefined
            }
          >
            {/* Prompt2 Ctrl+F: unmounted (windowed) cards are not in
                the DOM, so browser find could never reach their
                names — content-visibility on the mounted thumbnail
                was not the blocker, unmounting was. The skeleton
                carries a VISIBLE name/category label (invisible
                text is found but never highlighted/scrolled to);
                find scrolls here and the IO window mounts the
                real card. */}
            <span
              className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 overflow-hidden p-4 text-center ${
                cardProps.isDarkMode ? 'text-[#E4E4E7]' : 'text-[#3F3F46]'
              }`}
              data-template-findable={templateId}
            >
              <span className="text-sm font-black" dir="auto">{entry.nameEn}</span>
              <span className="text-[11px] font-bold">{lang === 'en' ? tplBadge(entry, t) : `${entry.categoryBadge} • ${entry.tag}`}</span>
            </span>
          </div>
        )}
      </div>
    );
  },
  (prev, next) =>
    prev.eager === next.eager &&
    prev.entry === next.entry &&
    prev.previewMode === next.previewMode &&
    prev.isFavorite === next.isFavorite &&
    prev.isNew === next.isNew &&
    prev.isDarkMode === next.isDarkMode &&
    prev.override === next.override &&
    prev.showLikes === next.showLikes &&
    prev.platformLang === next.platformLang &&
    prev.onPreview === next.onPreview &&
    prev.onUseTemplate === next.onUseTemplate &&
    prev.onToggleFavorite === next.onToggleFavorite,
);

export const TemplatesShowcasePage: React.FC<TemplatesShowcasePageProps> = ({
  onBackToHome,
  onSelectTemplateToStudio,
  onOpenLiveStore,
  // onBuyTemplate / onToggleDarkMode stay in the props interface (App
  // passes them) but are no longer destructured: Module 2 (2026-12-14)
  // removed BOTH header CTAs (امتلك متجرك / امتلك موقعك الآن) and the
  // theme toggle so the header is one clean row — back, title, count
  // pill, device toggle, search toggle.
  isDarkMode,
  favoritesOnly = false,
  onFavoritesOnlyChange,
}) => {
  const { t, lang } = useLanguage();
  // Worker E: category/mode switches re-window up to 153 cards —
  // run them as transitions so the pill/header paint first and the
  // grid update never blocks input (60fps filter feel). Search
  // already rides useDeferredValue below.
  const [, startFilterTransition] = useTransition();

  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  // PERF-01: filtering runs on the deferred value so each keystroke
  // paints the input first; the 144-card filter/grid update follows
  // at lower priority instead of blocking typing.
  const deferredSearchQuery = useDeferredValue(searchQuery);
  // Zone 1 — global preview mode (desktop | mobile). The grid stages and
  // the modal's viewport switcher both read it. Crash fix (2026-12-17):
  // a phone opens in MOBILE mode (dual-iPhone covers, native mobile
  // preview) like the home strip already did — defaulting to desktop
  // on a phone mounted scaled-1280 covers and opened the modal's
  // 1280px miniature, which killed Kareem's iPhone tab. The toggle
  // still lets him switch the gallery covers; the modal itself forces
  // mobile below 768px regardless.
  const [previewMode, setPreviewMode] = useState<PreviewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'desktop',
  );
  // PERF-01: eager-mount only the real above-fold row(s). Mobile is
  // one tall card per row — mounting 6 full storefront canvases up
  // front was pure waste; the shared IO windows the rest in.
  const [eagerCardCount] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 2 : 3,
  );
  // Zone 4 — the template open in the live preview modal (null = closed).
  const [previewTemplate, setPreviewTemplate] = useState<StudioTemplateMeta | null>(null);
  // UX24: search bar is always visible below the header row.
  // Onboarding tip: shown once ever, dismissal persisted.
  const [tipVisible, setTipVisible] = useState<boolean>(() => {
    try { return localStorage.getItem('sketch_onboarding_tip_v1') !== 'done'; } catch { return false; }
  });
  const dismissTip = () => {
    setTipVisible(false);
    try { localStorage.setItem('sketch_onboarding_tip_v1', 'done'); } catch { /* private mode */ }
  };
  // Split dock (Worker F, 2026-12-10): while the live preview modal is
  // open the dock retracts so it never collides with its CTAs (the
  // dock counts open/close signals). The signal hook fires exactly
  // once per transition and balances the count if the page unmounts
  // or navigates away while it is open, so the dock never stays
  // retracted. The inline search bar needs no signal — it lives in
  // the header, far from the dock.
  useDockOverlaySignal(previewTemplate != null);
  // Item 8 — liked ids live in localStorage ('sketch-favorites') via the
  // shared hook, so likes survive reloads and match the hearts on the
  // home grid.
  const { favorites, toggleFavorite, isFavorite } = useFavorites();
  // M6: published template overrides (hidden / display_order / niche /
  // copy) merge live; zero overrides = the exact pre-M6 gallery.
  const templateOverrides = useTemplateOverrides();
  const publicCount = visibleTemplateCount(GALLERY_INDEX, templateOverrides);

  const changeMode = useCallback((next: PreviewMode) => {
    startFilterTransition(() => setPreviewMode(next));
    // Haptic tick on the switch (mobile). No-op on desktop.
    try {
      navigator.vibrate?.(10);
    } catch {
      // Ignore — vibration is a nicety, never a failure.
    }
  }, []);

  const toggleMode = useCallback(() => {
    changeMode(previewMode === 'desktop' ? 'mobile' : 'desktop');
  }, [changeMode, previewMode]);

  // M toggles modes globally — ignored while typing in the search input
  // (or any input/textarea/select), and never with a modifier key.
  // e.code is layout-independent, so it works on Arabic keyboards too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyM' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      toggleMode();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleMode]);

  // Category filter built from the 20 store niches (Task 5): every template
  // resolves to exactly one niche via storeNicheForTemplate() (legacy niche
  // map -> curated overrides -> meta category -> id heuristics). Only
  // non-empty niches get a pill; each pill shows its template count.
  const nicheOf = (tmpl: GalleryIndexEntry): StoreNicheId =>
    (templateOverrides.get(tmpl.id)?.layoutConfig?.nicheId as StoreNicheId | undefined) ??
    storeNicheForTemplate(tmpl.niche ?? undefined, tmpl.category, tmpl.id);

  // Per-template search index (built once per language): niche, layout
  // family ("paradigm") and one lowercase haystack covering nameAr,
  // nameEn, description, badge, tag, niche label and family label, so
  // instant search is a single substring test per template.
  const searchIndex = useMemo(
    () =>
      GALLERY_INDEX.filter((tmpl) => isTemplateVisible(tmpl.id, templateOverrides)).map((tmpl) => {
        const niche = nicheOf(tmpl);
        // Family + dark are baked into the gallery index from the
        // same resolvers templateCardTheme used (layout family of
        // the assigned preset; hexLuminance(bgPage) < 0.4).
        const family = tmpl.family;
        const haystack = [
          tmpl.id,
          tmpl.name,
          tmpl.nameEn,
          tplName(tmpl, t),
          tplDescription(tmpl, t),
          tplBadge(tmpl, t),
          tmpl.tag,
          tmpl.categoryBadge,
          t(`categories.${niche}`),
          niche,
          t(`layoutChooser.family.${family}`),
          family,
        ]
          .join(' ')
          .toLowerCase();
        const normalizedHaystack = normalizeSearchText(haystack);
        return { tmpl, niche, family, dark: tmpl.dark, haystack: normalizedHaystack };
      }),
    // nicheOf reads templateOverrides; t changes with the language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, templateOverrides],
  );

  const nicheCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of searchIndex) {
      counts.set(entry.niche, (counts.get(entry.niche) ?? 0) + 1);
    }
    return counts;
  }, [searchIndex]);

  // "الأقسام الأكبر" (see the header note): the three largest
  // niches by real catalog count; ties break by catalog order so the
  // set is stable across renders and languages.
  const mostUsedNiches = useMemo(() => {
    const ranked = STORE_CATEGORIES.filter((c) => (nicheCounts.get(c.id) ?? 0) > 0).sort((a, b) => {
      const diff = (nicheCounts.get(b.id) ?? 0) - (nicheCounts.get(a.id) ?? 0);
      return diff !== 0 ? diff : STORE_CATEGORIES.indexOf(a) - STORE_CATEGORIES.indexOf(b);
    });
    return new Set(ranked.slice(0, 3).map((c) => c.id));
  }, [nicheCounts]);

  // Favorites chip count = favorites that are actually visible in the
  // catalog right now. favorites.length also counts stale ids (deduped
  // templates from an old visit, admin-hidden ones), which made the
  // chip promise more cards than the favorites grid could show.
  const visibleFavoritesCount = useMemo(
    () => searchIndex.filter(({ tmpl }) => favorites.includes(tmpl.id)).length,
    [searchIndex, favorites],
  );

  const mostUsedCount = useMemo(() => {
    let n = 0;
    for (const id of mostUsedNiches) n += nicheCounts.get(id) ?? 0;
    return n;
  }, [mostUsedNiches, nicheCounts]);

  const categories = [
    { id: 'all', label: t('categories.all', { count: publicCount }) },
    ...STORE_CATEGORIES.filter((c) => (nicheCounts.get(c.id) ?? 0) > 0).map((c) => ({
      id: c.id,
      label: `${t(`categories.${c.id}`)} (${nicheCounts.get(c.id) ?? 0})`,
    })),
  ];
  // The pills row is الكل + niches + الأقسام الأكبر (last).
  const pillItems = [
    ...categories,
    { id: 'most-used', label: `${t('gallery.mostUsed')} (${mostUsedCount})` },
  ];
  const pillActiveIndex = Math.max(
    0,
    pillItems.findIndex((p) => p.id === selectedCategoryFilter),
  );

  // Issue 3 — a category pill must leave the favorites view. The pills
  // promise "all templates in this category" (their labels count ALL
  // templates, e.g. الكل (186 قالباً)), but favoritesOnly stayed on when
  // the page was opened via #/templates/favorites, so clicking الكل (or
  // any category) from the favorites view only re-filtered the liked
  // templates and the URL stayed on #/templates/favorites — the pill
  // looked dead. Clearing it here goes through onFavoritesOnlyChange,
  // which in App sets the state AND moves the hash to #/templates, so
  // the route check, the bottom nav tab and a reload all agree.
  const selectCategory = (catId: string) => {
    playPaperFlip();
    startFilterTransition(() => {
      if (favoritesOnly) onFavoritesOnlyChange?.(false);
      setSelectedCategoryFilter(catId);
    });
  };

  const filteredTemplates = useMemo(() => {
    const q = normalizeSearchText(deferredSearchQuery.trim());
    const out = searchIndex
      .filter(({ tmpl, niche, haystack }) => {
        if (favoritesOnly && !favorites.includes(tmpl.id)) return false;
        if (selectedCategoryFilter === 'most-used') {
          if (!mostUsedNiches.has(niche)) return false;
        } else if (selectedCategoryFilter !== 'all' && niche !== selectedCategoryFilter) {
          return false;
        }
        if (q !== '' && !matchesSearch(haystack, q)) return false;
        return true;
      })
      .map(({ tmpl, niche, family, dark }) => ({ tmpl, niche, family, dark }));
    // Default "الكل" ONLY (Module 2, 2026-12-13; top-8 showcase
    // 2026-12-14; Inferno 2026-12-15): Naseem, Inferno, Maskan,
    // Codebase, Kicks, Nabta, Sitra, Sketch, Volt pinned (Maskan is
    // absent from the catalog — deduped 2026-12-10 — so its pin is
    // skipped and the eight present flagships take positions 1-8; see
    // interleave-templates.ts), the rest interleaved for grid
    // diversity (no two horizontally adjacent cards share an
    // archetype or a stage theme), Darb strictly last (#144).
    if (selectedCategoryFilter === 'all' && !favoritesOnly && q === '') {
      // M6: once Kareem publishes any override, الكل respects the
      // effective display_order (Darb defaults to 144, last) instead
      // of the diversity interleave.
      if (templateOverrides.size > 0) {
        const defaultIndex = new Map(GALLERY_INDEX.map((tmpl, i) => [tmpl.id, i] as const));
        return [...out]
          .sort((a, b) => {
            const diff =
              effectiveOrder(a.tmpl.id, defaultIndex.get(a.tmpl.id) ?? 0, templateOverrides) -
              effectiveOrder(b.tmpl.id, defaultIndex.get(b.tmpl.id) ?? 0, templateOverrides);
            if (diff !== 0) return diff;
            const aExplicit = templateOverrides.get(a.tmpl.id)?.displayOrder != null ? 0 : 1;
            const bExplicit = templateOverrides.get(b.tmpl.id)?.displayOrder != null ? 0 : 1;
            return aExplicit !== bExplicit
              ? aExplicit - bExplicit
              : (defaultIndex.get(a.tmpl.id) ?? 0) - (defaultIndex.get(b.tmpl.id) ?? 0);
          })
          .map(({ tmpl }) => tmpl);
      }
      // Module 5 structural diversity: classify the visible catalog
      // into the 16 capped structural architectures, then let the
      // interleave solver order the middle with 0 same architecture
      // in any 3x3 window and 0 adjacent same polarity/font
      // (photo-source at its counting floor). Classification runs
      // over `out`, which is flagship-pinned GALLERY_INDEX order.
      const structuralById = classifyStructuralArchitectures(
        out.map(({ tmpl, family, niche }) => ({
          id: tmpl.id,
          arch: tmpl.arch,
          family,
          heroStyle: tmpl.heroStyle,
          cardStyle: tmpl.cardStyle,
          designWorld: tmpl.designWorld,
          niche: tmpl.niche ?? niche,
        })),
      );
      return interleaveWithFlagshipPins(
        out.map(({ tmpl, family, dark, niche }) => ({
          id: tmpl.id,
          family,
          stageTheme: dark ? ('dark' as const) : ('light' as const),
          // Wave 5 (TPL-9/10): sequential adjacency axes — no adjacent
          // repeat of category / hero architecture / font / logo mark.
          category: tmpl.category,
          arch: tmpl.arch,
          font: tmpl.displayFont,
          structural: structuralById.get(tmpl.id),
          polarity: heroPolarityForTemplate(tmpl.id, tmpl.niche ?? niche),
          photoSource: photoSourceFor(tmpl.previewImage),
          mark: brandMarkFor({
            templateSlug: tmpl.id,
            niche: tmpl.niche ?? niche,
            category: tmpl.category,
            storeName: tmpl.name,
          }),
          tmpl,
        })),
      ).map((entry) => entry.tmpl);
    }
    // Filtered views, search, favorites and "الأقسام الأكبر" keep the
    // raw catalog order for the flexible rest (STUDIO_TEMPLATES
    // itself is flagship-pinned, so restore catalog position
    // explicitly — Darb is not forced last inside its own category).
    // Specials are lifted ahead of that rest by partitionSpecialFirst
    // below, in every view.
    out.sort((a, b) => a.tmpl.catalogIndex - b.tmpl.catalogIndex);
    // Most-used sorts largest niche first (stable: catalog order inside
    // a niche is kept).
    if (selectedCategoryFilter === 'most-used') {
      out.sort((a, b) => (nicheCounts.get(b.niche) ?? 0) - (nicheCounts.get(a.niche) ?? 0));
    }
    return out.map(({ tmpl }) => tmpl);
  }, [searchIndex, favoritesOnly, favorites, selectedCategoryFilter, mostUsedNiches, nicheCounts, deferredSearchQuery, templateOverrides]);

  const isFiltered =
    favoritesOnly || selectedCategoryFilter !== 'all' || deferredSearchQuery.trim() !== '';

  // Dual-tier templates — premium 'Special Templates' section
  // leading EVERY result (Worker D, 2026-12-19): «الكل», each
  // category pill, search, favorites and «الأقسام الأكبر» alike.
  // Before this, filtered views kept raw catalog order, which
  // buried the Specials at catalogIndex 110-119 — near the end of
  // their own category/search results. partitionSpecialFirst lifts
  // them out in the settled canonical order (Inferno first, never
  // the interleave's incidental positions); the rest keeps the
  // exact order filteredTemplates computed for the view. Derived
  // from filteredTemplates (deferred query included), so
  // admin-hidden specials stay hidden, a special card can never
  // appear twice while typing/clearing, and the header counter
  // (filteredTemplates.length / publicCount) is untouched — the
  // section + divider + grid together still show every result
  // exactly once, Darb still last in the default flexible grid.
  const { special: specialTemplates, rest: gridTemplates } =
    partitionSpecialFirst(filteredTemplates);
  // Label-only half of the count badge; the numbers render in the
  // badge's orange numeric segment (shown/total when filtered).
  const counterLabel = isFiltered
    ? t('gallery.countFiltered', { shown: '', total: '' }).replace(/\s+/g, ' ').trim()
    : t('gallery.countAll', { count: '' }).trim();

  const clearAllFilters = () => {
    playClick();
    setSearchQuery('');
    // Grid re-window is the expensive part — transition it like
    // category/mode switches so the tap paints first.
    startFilterTransition(() => {
      if (favoritesOnly) onFavoritesOnlyChange?.(false);
      setSelectedCategoryFilter('all');
    });
  };

  // Stable callbacks: VirtualTemplateCard / the memoised card rely on
  // referential stability so unrelated page re-renders skip mounted cards.
  const openPreview = useCallback((tmpl: StudioTemplateMeta) => {
    playClick();
    setPreviewTemplate(tmpl);
  }, []);
  // App passes onSelectTemplateToStudio inline (new identity per App
  // render); route through a ref so useTemplate itself never changes.
  const onSelectTemplateRef = useRef(onSelectTemplateToStudio);
  onSelectTemplateRef.current = onSelectTemplateToStudio;
  const useTemplate = useCallback((templateId: TemplateId) => {
    playClick();
    onSelectTemplateRef.current(templateId);
  }, []);

  // Search input rendered in the expandable bar below the header row.
  const searchInput = (autoFocus: boolean, id: string) => (
    <div className="relative w-full">
      <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        id={id}
        type="text"
        placeholder={t('gallery.searchPlaceholder')}
        value={searchQuery}
        autoFocus={autoFocus}
        onChange={(e) => setSearchQuery(e.target.value)}
        className={`min-h-11 w-full rounded-full border py-2.5 pr-10 pl-12 text-sm font-bold outline-none transition-all focus:border-[#C2410C] focus:ring-2 focus:ring-[#C2410C]/25 ${
          isDarkMode
            ? 'border-[#2A2A2A] bg-[#1C1C1C] text-white placeholder-slate-500'
            : 'border-[var(--mk-hairline)] bg-white text-[#141517] placeholder-slate-400'
        }`}
      />
      {searchQuery !== '' && (
        <button
          type="button"
          onClick={() => setSearchQuery('')}
          title={t('gallery.searchClear')}
          aria-label={t('gallery.searchClear')}
          className="absolute left-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 hover:bg-black/10 hover:text-[#141517]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );

  return (
    <div
      className={`mk-dot-grid min-h-screen font-body antialiased selection:bg-[#C2410C] selection:text-white pb-32 ${
        isDarkMode ? 'text-white' : 'text-[#0F0F0F]'
      }`}
    >
      {/* ======================================================== */}
      {/* Zone 1 — STICKY MARKETPLACE HEADER (56px on mobile) */}
      {/* ======================================================== */}
      <header
        className={`sticky top-0 z-40 border-b transition-colors ${
          isDarkMode ? 'border-[#262626] bg-[#111111]/95' : 'border-[var(--mk-hairline)] bg-[#FAF9F6]/95'
        }`}
      >
        <div className="mx-auto flex h-[52px] max-w-7xl items-center gap-2 px-3 sm:gap-3 sm:px-6 lg:h-[68px]" data-templates-header-row>
          <button
            onClick={() => {
              playClick();
              onBackToHome();
            }}
            title={t('hero.003')}
            aria-label={t('hero.003')}
            className={`sketch-btn-sm sketch-btn--secondary flex h-11 min-h-11 w-11 shrink-0 items-center justify-center px-0 py-0 ${isDarkMode ? 'text-slate-200' : ''}`}
          >
            <ArrowRight className="h-4 w-4 ltr:rotate-180" />
          </button>

          {/* Dot-grid mark + bold heading + live counter capsule. */}
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="hidden shrink-0 grid-cols-3 gap-[3px] rounded-xl border border-[var(--mk-hairline)] bg-[#F97316]/10 p-2 sm:grid"
            >
              {Array.from({ length: 9 }).map((_, i) => (
                <span key={i} className="h-[5px] w-[5px] rounded-full bg-[#F97316]" />
              ))}
            </span>
            {/* Short title on phones (القوالب) so the single row fits
                at 393px beside back/count/device/search; full title
                from sm up. */}
            <h1 className="truncate text-base font-black tracking-tight whitespace-nowrap sm:text-xl lg:text-[26px]">
              <span className="sm:hidden">{t('gallery.titleShort')}</span>
              <span className="hidden sm:inline">{t('gallery.title')}</span>
            </h1>
            {/* Count pill at every width: numbers-only on phones,
                full label from md up. */}
            <SketchBadge
              variant="ink"
              dark={isDarkMode}
              data-templates-count-pill
              numeric={isFiltered ? `${filteredTemplates.length}/${publicCount}` : publicCount}
            >
              <span className="hidden md:inline">{counterLabel}</span>
            </SketchBadge>
          </div>

          <div className="flex-1" />

          {/* Global preview switcher (compact = icons only on mobile). */}
          <ModeSwitcher
            mode={previewMode}
            onChange={changeMode}
            desktopLabel={t('gallery.modeDesktop')}
            mobileLabel={t('gallery.modeMobile')}
            isDarkMode={isDarkMode}
          />

        </div>

        {/* UX24: search is always visible (desktop + mobile) —
            never hidden behind a toggle tap. */}
        <div className="mx-auto max-w-7xl px-3 pb-3 sm:px-6" data-templates-search-bar>
          <div className="lg:max-w-xl">{searchInput(false, 'gallery-search')}</div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="pt-4 lg:pt-5">
          <BrandPreviewTriggerBar templateCount={publicCount} />
        </div>
        {tipVisible && (
          <div data-onboarding-tip className={`mt-4 flex items-start gap-3 rounded-2xl border-2 p-4 ${isDarkMode ? 'border-[#2A2A2A] bg-[#1C1C1C] text-white' : 'border-black/15 bg-[#FFF7ED] text-[#141517]'}`} role="note">
            <p className="min-w-0 flex-1 text-sm font-bold leading-relaxed">
              {lang === 'ar'
                ? 'أهلاً بيك في Sketch Order — دور على قالب بكلامك العادي (برفان، كوتشي، هدوم)، دوس على أي قالب للمعاينة الحية، وبعدين خصّصه باسم متجرك وصورك قبل الحجز.'
                : 'Welcome to Sketch Order — search in your own words (perfume, shoes, clothes), tap any template for a live preview, then customise it with your store name and photos before ordering.'}
            </p>
            <button type="button" onClick={dismissTip} aria-label={lang === 'ar' ? 'إغلاق النصيحة' : 'Dismiss tip'} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-[#C2410C] px-4 text-xs font-black text-white hover:bg-[#9A3412]">
              {lang === 'ar' ? 'تمام' : 'Got it'}
            </button>
          </div>
        )}
        {/* ======================================================== */}
        {/* Zone 2 — CATEGORY PILLS (search lives in the header bar) */}
        {/* ======================================================== */}
        <section className="pt-4 lg:pt-5">
          {/* Swipeable pills row: favorites chip + sliding-pill categories.
              Arrows sit OUTSIDE the scroll area (reserved slots in
              HorizontalCategoryScroller) so they never overlap a pill.
              D2-01: the full-bleed -mx-4 rail put the 34px arrows in
              their 38px slots just 2px from the viewport edges, so
              their border/shadow clipped at both edges (audit
              overflowX=3px @393). px-[6px] insets the whole rail —
              arrows now sit 8px from each edge, shadow included,
              and the pill scroller shrinks by the same 12px. */}
          {/* Chips WRAP (scoped final): every category chip is visible
              in flowing rows at 360/390/768/1366 — no horizontal
              scroller, no clipped/off-screen chips. */}
          <SlidingPillRow
            activeIndex={pillActiveIndex}
            pillClassName="rounded-full bg-[#C2410C] shadow-[0_6px_16px_-6px_rgba(194,65,12,0.55)]"
            dataAttr={{ 'data-category-chips': '' }}
            className="flex w-full flex-wrap items-center gap-1.5"
          >
            {/* Item 8 — favorites filter chip (the heart is the section's
                logo). Same on/off treatment as the category pills; the
                count is the live number of liked templates. */}
            <button
              type="button"
              onClick={() => {
                playPaperFlip();
                startFilterTransition(() =>
                  onFavoritesOnlyChange?.(!favoritesOnly),
                );
              }}
              aria-pressed={favoritesOnly}
              className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-black whitespace-nowrap transition-all active:scale-95 ${
                favoritesOnly
                  ? 'bg-[#C2410C] text-white shadow-[0_6px_16px_-6px_rgba(249,115,22,0.55)]'
                  : isDarkMode
                    ? 'border border-[#2A2A2A] bg-[#1C1C1C] text-slate-300 hover:border-[#F97316]'
                    : 'border border-[var(--mk-hairline)] bg-white text-slate-700 hover:border-[#F97316]'
              }`}
            >
              <Heart className={`h-4 w-4 shrink-0 ${favoritesOnly ? 'fill-white text-white' : 'text-[#C2410C]'}`} />
              {t('favorites.001')} ({visibleFavoritesCount})
            </button>
              {pillItems.map((pill, idx) => {
                const isSelected = selectedCategoryFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    data-pill-idx={idx}
                    onClick={() => selectCategory(pill.id)}
                    className={`relative z-[1] min-h-11 rounded-full px-3.5 py-2 text-xs font-black whitespace-nowrap transition-colors duration-200 ${
                      isSelected
                        ? 'bg-[#C2410C] text-white'
                        : isDarkMode
                          ? 'text-slate-400 hover:text-white'
                          : 'text-slate-600 hover:text-[#141517]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
          </SlidingPillRow>
        </section>

        {/* ======================================================== */}
        {/* Zone 3 — TEMPLATE GRID (locked 16:10 stages) */}
        {/* ======================================================== */}
        <section className="pt-5 pb-8">
          {/* Dual-tier — premium Special Templates panel leading
              every result (specialTemplates is [] only when the
              current category/search/filter matches no Special).
              Static gradients only (no blur/animation), so it is
              GPU-cheap and reduced-motion safe; overflow-hidden +
              min-w-0 keep it inside 390px. The card inside is the
              SAME VirtualTemplateCard (verbatim cover, iPhone frame,
              likes) as the flexible grid. */}
          {specialTemplates.length > 0 && (
            <div
              data-special-templates-section=""
              className={`relative mb-6 overflow-hidden rounded-[24px] border p-4 sm:p-6 lg:p-7 ${
                isDarkMode
                  ? 'border-[#3A2A1E] bg-[linear-gradient(135deg,#1D1712_0%,#121214_55%,#22150B_100%)] shadow-[0_24px_48px_-24px_rgba(0,0,0,0.8)]'
                  : 'border-[#2A2018] bg-[linear-gradient(135deg,#17130F_0%,#0F0F12_55%,#1C120A_100%)] shadow-[0_24px_48px_-24px_rgba(20,12,4,0.55)]'
              }`}
            >
              {/* Accent hairline + soft corner glow (static paint). */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(249,115,22,0.8),transparent)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(420px_220px_at_85%_0%,rgba(249,115,22,0.16),transparent_70%)]"
              />
              <div className="relative mb-5 flex min-w-0 flex-col gap-1.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-[#F97316] shadow-[0_0_10px_rgba(249,115,22,0.9)]"
                  />
                  <h2
                    dir="ltr"
                    className="min-w-0 truncate text-xl font-black tracking-tight text-white sm:text-2xl"
                  >
                    Special Templates
                  </h2>
                  {/* Result count for THIS view (10 in «الكل», fewer
                      when a category/search matches only some). */}
                  <span
                    data-special-templates-count={specialTemplates.length}
                    className="shrink-0 rounded-full border border-[#F97316]/50 bg-[#F97316]/15 px-2.5 py-0.5 text-xs font-black text-[#FDBA74]"
                  >
                    {specialTemplates.length}
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-px min-w-6 flex-1 bg-[linear-gradient(90deg,rgba(249,115,22,0.45),transparent)]"
                  />
                </div>
                <p className="max-w-2xl text-[13px] leading-relaxed font-bold text-[#D6CFC7] sm:text-sm">
                  {lang === 'en'
                    ? 'Signature templates with bespoke art direction for each design, and carefully curated customisation that preserves the original character. Special templates are Pro plan only.'
                    : 'قوالب توقيعية بإخراج فني خاص لكل قالب، وتخصيص مُنتقى بعناية يحافظ على شخصية التصميم الأصلية. قوالب سبيشيال ضمن باقة برو فقط.'}
                </p>
              </div>
              {/* Same responsive grid as the flexible gallery, so a
                  future set of 6 specials fills 3 columns; with one
                  special the card caps at a sensible 560px and
                  centres instead of stretching full-bleed. */}
              <div className="relative grid grid-cols-1 justify-items-center gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
                {specialTemplates.map((tmpl, idx) => (
                  <div
                    key={tmpl.id}
                    className="w-full min-w-0 max-w-[560px] rounded-[20px] shadow-[0_20px_40px_-18px_rgba(0,0,0,0.65)]"
                  >
                    <VirtualTemplateCard
                      // Same above-the-fold eager budget as the grid
                      // below — the panel now leads filtered views
                      // too, so eager-mounting every Special plus the
                      // grid's first row would double-mount canvases;
                      // the shared IO windows the rest in at 250px.
                      eager={idx < eagerCardCount}
                      entry={tmpl}
                      previewMode={previewMode}
                      isFavorite={isFavorite(tmpl.id)}
                      isNew={NEW_TEMPLATE_IDS.has(tmpl.id)}
                      isDarkMode={isDarkMode}
                      platformLang={lang}
                      animationDelayMs={idx * 60}
                      coverIndex={idx}
                      onPreview={openPreview}
                      onUseTemplate={useTemplate}
                      onToggleFavorite={toggleFavorite}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
          {filteredTemplates.length === 0 ? (
            favoritesOnly && searchQuery.trim() === '' ? (
              /* Item 8 — favorites empty state: the heart is the section's
                  logo, so the empty state is built around it. */
              <div
                className={`site-reveal rounded-[20px] border p-8 text-center sm:p-12 ${
                  isDarkMode ? 'border-[#2A2A2A] bg-[#1C1C1C]' : 'border-[var(--mk-hairline)] bg-white'
                }`}
              >
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#F97316]/30 bg-[#F97316]/10">
                  <Heart className="h-8 w-8 text-[#C2410C]" />
                </div>
                <h3 className="mt-4 text-lg font-black sm:text-2xl">{t('favorites.003')}</h3>
                <p className="mx-auto mt-2 max-w-md text-xs font-bold leading-relaxed opacity-80 sm:text-sm">
                  {t('favorites.002')}
                </p>
                <SketchButton variant="accent" size="md" onClick={clearAllFilters} className="mt-5">
                  {t('categories.all', { count: publicCount })}
                </SketchButton>
              </div>
            ) : (
              /* A search/category combination with no matches used to
                  render a blank grid. Show the query and a way out. */
              <EmptySearchState
                query={searchQuery}
                title={t('gallery.noResults')}
                hint={lang === 'ar' ? 'جرّب كلمة تانية زي: برفان، كوتشي، هدوم، أكل، مكياج، موبايل، ساعة، دهب.' : 'Try another word, e.g. perfume, shoes, clothes, food, makeup, phone, watch, gold.'}
                clearLabel={t('gallery.clearFilters')}
                onClear={clearAllFilters}
                dark={isDarkMode}
              />
            )
          ) : (
            <>
              {/* Clear divider between the Special section and the
                  rest, with both counts for THIS result — rendered
                  only when the result actually has both halves
                  (a Special-only search gets no empty divider/grid,
                  a rest-only result gets no Special panel). */}
              {specialTemplates.length > 0 && gridTemplates.length > 0 && (
                <div
                  data-special-rest-divider=""
                  data-special-count={specialTemplates.length}
                  data-rest-count={gridTemplates.length}
                  className="mb-6 flex min-w-0 items-center gap-3"
                >
                  <span
                    aria-hidden="true"
                    className={`h-px min-w-6 flex-1 ${
                      isDarkMode
                        ? 'bg-[linear-gradient(90deg,transparent,rgba(249,115,22,0.55))]'
                        : 'bg-[linear-gradient(90deg,transparent,rgba(217,114,43,0.55))]'
                    }`}
                  />
                  <span
                    className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 py-1.5 text-xs font-black whitespace-nowrap ${
                      isDarkMode
                        ? 'border-[#3A2A1E] bg-[#1C1C1C] text-slate-200'
                        : 'border-[var(--mk-hairline)] bg-white text-[#141517]'
                    }`}
                  >
                    <span dir="ltr">Special Templates ({specialTemplates.length})</span>
                    <span aria-hidden="true" className="mx-1.5 text-[#C2410C] dark:text-[#FB923C]">·</span>
                    {t('gallery.titleShort')} ({gridTemplates.length})
                  </span>
                  <span
                    aria-hidden="true"
                    className={`h-px min-w-6 flex-1 ${
                      isDarkMode
                        ? 'bg-[linear-gradient(90deg,rgba(249,115,22,0.55),transparent)]'
                        : 'bg-[linear-gradient(90deg,rgba(217,114,43,0.55),transparent)]'
                    }`}
                  />
                </div>
              )}
              {gridTemplates.length > 0 && (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
              {/* gridTemplates = filteredTemplates minus the specials
                  lifted into the panel above (every view); indices
                  shift by the special count — mount choreography
                  only (eager row / stagger / coverIndex). */}
              {gridTemplates.map((tmpl, idx) => (
                <VirtualTemplateCard
                  key={tmpl.id}
                  eager={idx < eagerCardCount}
                  entry={tmpl}
                  previewMode={previewMode}
                  isFavorite={isFavorite(tmpl.id)}
                  isNew={NEW_TEMPLATE_IDS.has(tmpl.id)}
                  isDarkMode={isDarkMode}
                  platformLang={lang}
                  animationDelayMs={Math.min(idx, 12) * 60}
                  coverIndex={idx}
                  onPreview={openPreview}
                  onUseTemplate={useTemplate}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
              )}
            </>
          )}
        </section>
      </main>

      {/* Zone 4 — live preview modal (mounted only when opened). */}
      <Suspense fallback={null}>
      {previewTemplate && (
        <TemplateLivePreviewModal
          template={previewTemplate}
          initialMode={previewMode}
          isDarkMode={isDarkMode}
          onClose={() => setPreviewTemplate(null)}
          onUseTemplate={(id) => {
            setPreviewTemplate(null);
            onSelectTemplateToStudio(id as TemplateId);
          }}
          onOpenLiveStore={(id) => {
            setPreviewTemplate(null);
            onOpenLiveStore(id as TemplateId);
          }}
        />
      )}
      </Suspense>
    </div>
  );
};
