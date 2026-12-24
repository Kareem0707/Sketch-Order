// Admin OS M6 — Master Template Editor (2026-12-13).
//
// Catalog manager (search / niche filter / visible / featured /
// display_order 1..143, Darb #143 by default) + split-screen editor
// (form | live preview: mobile 3D frame, desktop 1280, card cover).
// Publish writes admin_template_overrides (layout_config JSONB) with a
// localStorage fallback when the table/Supabase is unavailable; the
// public catalog merges through src/lib/templateOverrides.ts (home
// featured boost, الكل display_order, hidden excluded, modal + Studio
// defaults). Reset deletes the override row.
//
// Rules enforced in the UI: template display names are English
// one-word only (Arabic fields are niche/tagline/description/badge),
// image warnings (no women, globally unique photos), duplicate
// display_order warnings. Products edit through ProProductEditor.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Star,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_CATEGORIES_MAP,
  DEFAULT_PRODUCTS_MAP,
  LAYOUT_PRESETS,
  PARADIGM_PRESETS,
  STUDIO_TEMPLATES,
  TEMPLATE_NICHES_MAP,
  TEMPLATE_TAGLINES_MAP,
  layoutPresetById,
  resolveStoreLayout,
  storeLayoutFor,
  templateDisplayName,
  type StudioTemplateMeta,
} from '../studioData';
import { STORE_CATEGORIES, storeNicheForTemplate } from '../storeCategories';
import { COLOR_SCHEMES } from '../studioColorSchemes';
import { TemplateMarketplaceCard, TemplateLiveStorefront } from '../templateCardComposition';
import '../catalogCardData'; // Phase 1.6: register catalog card-data provider
import { Realistic3DIPhoneFrame } from '../hardware/Realistic3DIPhoneFrame';
import { ProProductEditor } from '../ProProductEditor';
import { SketchSelect } from '../ui/SketchSelect';
import {
  BALANCED_MOTION_EFFECTS,
  MOTION_EFFECTS,
  MOTION_PRESETS,
  type MotionEffectId,
} from '../../config/motion-effects';
import type { CustomProduct, LayoutAxes } from '../../types';
import {
  effectiveOrder,
  fetchTemplateOverrides,
  findDuplicateImages,
  isValidEnglishDisplayName,
  publishTemplateOverride,
  resetTemplateOverride,
  useTemplateOverrides,
  type TemplateOverride,
  type TemplateOverrideConfig,
} from '../../lib/templateOverrides';
import { logAdminAction } from '../../lib/admin/auditLog';
import { blobToDataUrl, processImageForSlot } from '../../utils/high-res-uploader';
import { safeImageUrl } from '../../utils/safe-url';
import { Pill, btnAccent, btnGhost, cardPrimary, cardSoft, fmtNum, inputCls } from './adminUi';

interface TemplateEditorModuleProps {
  adminEmail: string | null;
  onToast: (message: string, ok: boolean) => void;
}

// ---------------------------------------------------------------------------
// Labels (admin UI is Arabic-first, not i18n-keyed — Stage A convention)
// ---------------------------------------------------------------------------

const FONT_OPTIONS: { label: string; value: string }[] = [
  { label: 'Cairo — القاهرة', value: "'Cairo', sans-serif" },
  { label: 'Marhey — مرحي', value: "'Marhey', 'Cairo', sans-serif" },
  { label: 'Alexandria — إسكندرية', value: "'Alexandria', 'Cairo', sans-serif" },
  { label: 'Tajawal — تجوّل', value: "'Tajawal', 'Cairo', sans-serif" },
  { label: 'Almarai — المراعي', value: "'Almarai', 'Cairo', sans-serif" },
  { label: 'Readex Pro — ريدكس', value: "'Readex Pro', 'Cairo', sans-serif" },
  { label: 'Noto Kufi — كوفي', value: "'Noto Kufi Arabic', 'Cairo', sans-serif" },
  { label: 'Noto Naskh — نسخ', value: "'Noto Naskh Arabic', 'Amiri', serif" },
  { label: 'IBM Plex — بليكس', value: "'IBM Plex Sans Arabic', 'Cairo', sans-serif" },
  { label: 'El Messiri — المسيري', value: "'El Messiri', 'Cairo', sans-serif" },
  { label: 'Changa — تشانجا', value: "'Changa', 'Cairo', sans-serif" },
  { label: 'Baloo — بالو', value: "'Baloo Bhaijaan 2', 'Cairo', sans-serif" },
];

const AXIS_LABELS: Record<keyof LayoutAxes, { label: string; values: Record<string, string> }> = {
  header: {
    label: 'الهيدر (10 أنماط)',
    values: {
      'apple-liquid-glass': 'زجاج آبل السائل',
      'split-dynamic-island': 'جزيرة ديناميكية مقسومة',
      'frosted-edge-glass': 'زجاج مثلج',
      'obsidian-floating-bar': 'شريط أوبسيديان عائم',
      'luxury-centered-editorial': 'تحريري فاخر مركّز',
      'announcement-ticker-glass': 'شريط إعلانات زجاجي',
      'command-search-header': 'هيدر بحث الأوامر',
      'broadsheet-ink-masthead': 'ماست هيد صحفي',
      'transparent-overlay-hero': 'شفاف فوق الهيرو',
      'minimal-corner-docks': 'أركان بسيطة',
      standard: 'قياسي (قديم)',
      minimal: 'بسيط (قديم)',
      transparent: 'شفاف (قديم)',
      'logo-only': 'شعار فقط (قديم)',
      hamburger: 'همبرغر (قديم)',
      centered: 'مركّز (قديم)',
      'split-nav': 'تنقّل مقسوم (قديم)',
      'dark-bar': 'شريط داكن (قديم)',
      compact: 'مدمج (قديم)',
      announcement: 'إعلانات (قديم)',
    },
  },
  hero: {
    label: 'الهيرو',
    values: {
      slider: 'سلايدر', banner: 'بنر', 'full-bleed': 'ملء الشاشة', split: 'مقسوم',
      'split-reverse': 'مقسوم معكوس', dark: 'داكن', gradient: 'تدرّج لوني',
      countdown: 'عدّاد تنازلي', 'minimal-text': 'نص بسيط', none: 'بدون هيرو',
    },
  },
  categories: {
    label: 'التصنيفات',
    values: {
      pills: 'حبوب', 'text-links': 'روابط نصية', tiles: 'بلاطات', tabs: 'تبويبات',
      select: 'قائمة منسدلة', list: 'قائمة', circles: 'دوائر',
      'chips-outline': 'شرائح مفرّغة', 'scroll-cards': 'كروت تمرير', vertical: 'عمودي',
    },
  },
  products: {
    label: 'شبكة المنتجات',
    values: {
      'grid-2': 'شبكة ثنائية', 'grid-3': 'شبكة ثلاثية', 'grid-4': 'شبكة رباعية',
      'large-cards': 'كروت كبيرة', rows: 'صفوف', 'compact-rows': 'صفوف مدمجة',
      'menu-list': 'قائمة طعام', gallery: 'معرض', carousel: 'كاروسيل', masonry: 'ماسونري',
    },
  },
  cart: {
    label: 'الشريط السفلي / السلة (10 أنماط)',
    values: {
      'sticky-bar': 'شريط ثابت', floating: 'عائم', 'bottom-nav': 'تنقّل سفلي',
      'header-only': 'الهيدر فقط', 'floating-pill': 'حبة عائمة', 'mini-bar': 'شريط مصغّر',
      'checkout-bar': 'شريط إتمام الطلب', 'top-bar': 'شريط علوي', drawer: 'درج',
      'center-fab': 'زر مركزي عائم',
    },
  },
  footer: {
    label: 'الفوتر',
    values: {
      newsletter: 'نشرة بريدية', trust: 'ثقة', minimal: 'بسيط', wordmark: 'كلمة علامة',
      'links-columns': 'أعمدة روابط', social: 'سوشيال', payment: 'دفع',
      'big-cta': 'دعوة كبيرة', contact: 'تواصل', dark: 'داكن',
    },
  },
};

const HERO_STYLE_LABELS: Record<StudioTemplateMeta['heroStyle'], string> = {
  overlay: 'تراكب', split: 'مقسوم', centered: 'مركّز', banner: 'بنر',
  giant: 'عملاق', playful: 'مرح', 'full-bleed': 'ملء الشاشة',
};
const CARD_STYLE_LABELS: Record<StudioTemplateMeta['cardStyle'], string> = {
  standard: 'قياسي', minimal: 'بسيط', editorial: 'تحريري', rounded: 'مستدير',
};
const MOTION_PRESET_LABELS: Record<string, string> = {
  calm: 'هادئ', balanced: 'متوازن', creative: 'إبداعي', all: 'الكل', off: 'إيقاف الكل',
};
const EFFECT_GROUP_LABELS: Record<string, string> = {
  standard: 'عادية واحترافية', signature: 'مميزة وعالمية', premium: 'الجيل الجديد',
};

// ---------------------------------------------------------------------------
// Draft seed / diff
// ---------------------------------------------------------------------------

interface Draft {
  slug: string;
  displayNameEn: string;
  taglineAr: string;
  descriptionAr: string;
  categoryBadgeAr: string;
  nicheId: string;
  customNicheAr: string;
  displayOrder: number;
  isVisible: boolean;
  isFeatured: boolean;
  accentColor: string;
  bgPage: string;
  cardBg: string;
  textColor: string;
  dark: boolean;
  fontFamily: string;
  colorSchemeId: string;
  heroStyle: StudioTemplateMeta['heroStyle'];
  cardStyle: StudioTemplateMeta['cardStyle'];
  previewImage: string;
  layoutPreset: string;
  axes: LayoutAxes;
  motionEffects: MotionEffectId[];
  products: CustomProduct[];
  categories: string[];
}

const defaultIndexOf = (slug: string): number =>
  STUDIO_TEMPLATES.findIndex((t) => t.id === slug);

function baseDefaults(meta: StudioTemplateMeta) {
  const preset = storeLayoutFor(meta.id);
  return {
    displayNameEn: templateDisplayName(meta.nameEn),
    taglineAr: TEMPLATE_TAGLINES_MAP[meta.id] ?? meta.eo?.heroLine ?? meta.description,
    descriptionAr: meta.description,
    categoryBadgeAr: meta.categoryBadge,
    nicheId: storeNicheForTemplate(TEMPLATE_NICHES_MAP[meta.id], meta.category, meta.id) as string,
    accentColor: meta.accentColor,
    bgPage: meta.bgPage,
    cardBg: meta.cardBg,
    textColor: meta.textColor,
    dark: meta.dark,
    fontFamily: meta.fontFamily,
    colorSchemeId: meta.colorSchemeId ?? '',
    heroStyle: meta.heroStyle,
    cardStyle: meta.cardStyle,
    previewImage: meta.previewImage,
    layoutPreset: preset,
    axes: resolveStoreLayout(null, meta.id),
    motionEffects: [...BALANCED_MOTION_EFFECTS] as MotionEffectId[],
    products: DEFAULT_PRODUCTS_MAP[meta.id] ?? [],
    categories: DEFAULT_CATEGORIES_MAP[meta.id] ?? ['الكل'],
  };
}

function seedDraft(meta: StudioTemplateMeta, override: TemplateOverride | undefined): Draft {
  const base = baseDefaults(meta);
  const cfg = override?.layoutConfig;
  const preset = cfg?.layoutPreset ?? base.layoutPreset;
  const presetAxes = layoutPresetById(preset)?.axes ?? base.axes;
  return {
    slug: meta.id,
    displayNameEn: cfg?.displayNameEn ?? base.displayNameEn,
    taglineAr: cfg?.taglineAr ?? base.taglineAr,
    descriptionAr: cfg?.descriptionAr ?? base.descriptionAr,
    categoryBadgeAr: cfg?.categoryBadgeAr ?? base.categoryBadgeAr,
    nicheId: cfg?.nicheId ?? base.nicheId,
    customNicheAr: override?.customNicheAr ?? '',
    displayOrder: effectiveOrder(meta.id, defaultIndexOf(meta.id), new Map(override ? [[meta.id, override]] : [])),
    isVisible: override?.isVisible ?? true,
    isFeatured: override?.isFeatured ?? false,
    accentColor: cfg?.accentColor ?? base.accentColor,
    bgPage: cfg?.bgPage ?? base.bgPage,
    cardBg: cfg?.cardBg ?? base.cardBg,
    textColor: cfg?.textColor ?? base.textColor,
    dark: cfg?.dark ?? base.dark,
    fontFamily: cfg?.fontFamily ?? base.fontFamily,
    colorSchemeId: cfg?.colorSchemeId ?? base.colorSchemeId,
    heroStyle: cfg?.heroStyle ?? base.heroStyle,
    cardStyle: cfg?.cardStyle ?? base.cardStyle,
    previewImage: cfg?.previewImage ?? base.previewImage,
    layoutPreset: preset,
    axes: { ...presetAxes, ...(cfg?.layoutOverrides ?? {}) },
    motionEffects: cfg?.motionEffects ? [...cfg.motionEffects] : base.motionEffects,
    products: cfg?.products ?? base.products,
    categories: cfg?.categories ?? base.categories,
  };
}

/** Diff the draft against catalog defaults -> lean layout_config. */
function draftToOverride(
  meta: StudioTemplateMeta,
  draft: Draft,
  adminEmail: string | null,
): TemplateOverride {
  const base = baseDefaults(meta);
  const cfg: TemplateOverrideConfig = {};
  if (draft.displayNameEn.trim() !== base.displayNameEn) cfg.displayNameEn = draft.displayNameEn.trim();
  if (draft.taglineAr !== base.taglineAr) cfg.taglineAr = draft.taglineAr;
  if (draft.descriptionAr !== base.descriptionAr) cfg.descriptionAr = draft.descriptionAr;
  if (draft.categoryBadgeAr !== base.categoryBadgeAr) cfg.categoryBadgeAr = draft.categoryBadgeAr;
  if (draft.nicheId !== base.nicheId) cfg.nicheId = draft.nicheId;
  if (draft.accentColor !== base.accentColor) cfg.accentColor = draft.accentColor;
  if (draft.bgPage !== base.bgPage) cfg.bgPage = draft.bgPage;
  if (draft.cardBg !== base.cardBg) cfg.cardBg = draft.cardBg;
  if (draft.textColor !== base.textColor) cfg.textColor = draft.textColor;
  if (draft.dark !== base.dark) cfg.dark = draft.dark;
  if (draft.fontFamily !== base.fontFamily) cfg.fontFamily = draft.fontFamily;
  if (draft.colorSchemeId !== base.colorSchemeId) cfg.colorSchemeId = draft.colorSchemeId || undefined;
  if (draft.heroStyle !== base.heroStyle) cfg.heroStyle = draft.heroStyle;
  if (draft.cardStyle !== base.cardStyle) cfg.cardStyle = draft.cardStyle;
  if (draft.previewImage !== base.previewImage) cfg.previewImage = draft.previewImage;
  if (draft.layoutPreset !== base.layoutPreset) cfg.layoutPreset = draft.layoutPreset;
  const presetAxes = layoutPresetById(draft.layoutPreset)?.axes ?? base.axes;
  const axisDiff: Partial<LayoutAxes> = {};
  (Object.keys(draft.axes) as (keyof LayoutAxes)[]).forEach((axis) => {
    if (draft.axes[axis] !== presetAxes[axis]) {
      (axisDiff as Record<string, string>)[axis] = draft.axes[axis];
    }
  });
  if (Object.keys(axisDiff).length > 0) cfg.layoutOverrides = axisDiff;
  if (JSON.stringify(draft.motionEffects) !== JSON.stringify(base.motionEffects)) {
    cfg.motionEffects = draft.motionEffects;
  }
  if (JSON.stringify(draft.products) !== JSON.stringify(base.products)) {
    cfg.products = draft.products;
  }
  if (JSON.stringify(draft.categories) !== JSON.stringify(base.categories)) {
    cfg.categories = draft.categories;
  }
  const defaultOrder = defaultIndexOf(meta.id) + 1;
  return {
    templateSlug: meta.id,
    displayOrder: draft.displayOrder === defaultOrder ? null : draft.displayOrder,
    isVisible: draft.isVisible,
    isFeatured: draft.isFeatured,
    customNicheAr: draft.customNicheAr.trim() || null,
    layoutConfig: Object.keys(cfg).length > 0 ? cfg : null,
    updatedBy: adminEmail,
    updatedAt: new Date().toISOString(),
    source: 'local',
  };
}

/** Full (undiffed) override for live draft preview rendering. */
function draftPreviewOverride(meta: StudioTemplateMeta, draft: Draft): TemplateOverride {
  const presetAxes = layoutPresetById(draft.layoutPreset)?.axes;
  const axisDiff: Partial<LayoutAxes> = {};
  if (presetAxes) {
    (Object.keys(draft.axes) as (keyof LayoutAxes)[]).forEach((axis) => {
      if (draft.axes[axis] !== presetAxes[axis]) {
        (axisDiff as Record<string, string>)[axis] = draft.axes[axis];
      }
    });
  }
  return {
    templateSlug: meta.id,
    displayOrder: draft.displayOrder,
    isVisible: draft.isVisible,
    isFeatured: draft.isFeatured,
    customNicheAr: draft.customNicheAr.trim() || null,
    layoutConfig: {
      displayNameEn: isValidEnglishDisplayName(draft.displayNameEn)
        ? draft.displayNameEn.trim()
        : undefined,
      taglineAr: draft.taglineAr,
      descriptionAr: draft.descriptionAr,
      categoryBadgeAr: draft.categoryBadgeAr,
      nicheId: draft.nicheId,
      accentColor: draft.accentColor,
      bgPage: draft.bgPage,
      cardBg: draft.cardBg,
      textColor: draft.textColor,
      dark: draft.dark,
      fontFamily: draft.fontFamily,
      colorSchemeId: draft.colorSchemeId || undefined,
      heroStyle: draft.heroStyle,
      cardStyle: draft.cardStyle,
      previewImage: draft.previewImage,
      layoutPreset: draft.layoutPreset,
      layoutOverrides: Object.keys(axisDiff).length > 0 ? axisDiff : undefined,
      motionEffects: draft.motionEffects,
      products: draft.products,
      categories: draft.categories,
    },
    updatedBy: null,
    updatedAt: null,
    source: 'local',
  };
}

// ---------------------------------------------------------------------------
// Small form helpers
// ---------------------------------------------------------------------------

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({
  label,
  hint,
  children,
}) => (
  <label className="block space-y-1">
    <span className="block text-xs font-black text-[#141517]">{label}</span>
    {children}
    {hint ? <span className="block text-[11px] font-bold text-[#5A5E68] leading-relaxed">{hint}</span> : null}
  </label>
);

const ColorField: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
}> = ({ label, value, onChange }) => (
  <Field label={label}>
    <span className="flex items-center gap-2">
      <input
        type="color"
        value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-[#E6E3DC] bg-white p-0.5"
        aria-label={label}
      />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        dir="ltr"
        className={`${inputCls} text-left`}
      />
    </span>
  </Field>
);

/** Scale a fixed-width canvas (1280 desktop / 390 phone) to fit. */
const ScaledCanvas: React.FC<{
  width: number;
  height: number;
  children: React.ReactNode;
}> = ({ width, height, children }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setScale(Math.min(1, el.clientWidth / width));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  return (
    <div ref={wrapRef} className="w-full overflow-hidden" dir="ltr">
      <div style={{ width: width * scale, height: height * scale }} className="mx-auto">
        <div
          style={{
            width,
            height,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
          className="overflow-y-auto"
        >
          {children}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module
// ---------------------------------------------------------------------------

export const TemplateEditorModule: React.FC<TemplateEditorModuleProps> = ({
  adminEmail,
  onToast,
}) => {
  const overrides = useTemplateOverrides();
  const [selectedSlug, setSelectedSlug] = useState<string>(STUDIO_TEMPLATES[0].id);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [query, setQuery] = useState('');
  const [nicheFilter, setNicheFilter] = useState('all');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'visible' | 'hidden' | 'featured' | 'overridden'>('all');
  const [previewTab, setPreviewTab] = useState<'mobile' | 'desktop' | 'card'>('mobile');
  const [busy, setBusy] = useState(false);
  const [sourceNote, setSourceNote] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<CustomProduct | null | 'new'>(null);
  const [orderEdits, setOrderEdits] = useState<Record<string, string>>({});
  const heroFileRef = useRef<HTMLInputElement>(null);

  const meta = useMemo(
    () => STUDIO_TEMPLATES.find((t) => t.id === selectedSlug) ?? STUDIO_TEMPLATES[0],
    [selectedSlug],
  );

  // Load cloud overrides on open (admin session sees hidden rows too).
  useEffect(() => {
    let cancelled = false;
    void fetchTemplateOverrides(true).then((res) => {
      if (cancelled) return;
      setSourceNote(
        res.source === 'cloud'
          ? `متصل بالسحابة — ${fmtNum(res.count)} تعديل منشور.`
          : (res.warningAr ?? 'شغال بالنسخة المحلية على الجهاز ده (لسه مفيش اتصال سحابي).'),
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // (Re)seed the draft when the selection changes. Published-override
  // changes under the same selection do not clobber an open draft.
  const seededForRef = useRef<string>('');
  // FLOW-53: cloud updated_at at seed time — publish CAS-checks it.
  const seededUpdatedAtRef = useRef<string | null>(null);
  useEffect(() => {
    if (seededForRef.current === meta.id && draft) return;
    seededForRef.current = meta.id;
    seededUpdatedAtRef.current = overrides.get(meta.id)?.updatedAt ?? null;
    setDraft(seedDraft(meta, overrides.get(meta.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.id]);

  const patch = (partial: Partial<Draft>) =>
    setDraft((d) => (d ? { ...d, ...partial } : d));

  const managerRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STUDIO_TEMPLATES.map((tmpl, index) => {
      const override = overrides.get(tmpl.id);
      const nicheId =
        override?.layoutConfig?.nicheId ??
        storeNicheForTemplate(TEMPLATE_NICHES_MAP[tmpl.id], tmpl.category, tmpl.id);
      return {
        tmpl,
        index,
        override,
        nicheId,
        order: effectiveOrder(tmpl.id, index, overrides),
        displayName:
          override?.layoutConfig?.displayNameEn ?? templateDisplayName(tmpl.nameEn),
      };
    })
      .filter(({ tmpl, nicheId, override, displayName }) => {
        if (nicheFilter !== 'all' && nicheId !== nicheFilter) return false;
        if (visibilityFilter === 'visible' && override?.isVisible === false) return false;
        if (visibilityFilter === 'hidden' && override?.isVisible !== false) return false;
        if (visibilityFilter === 'featured' && !override?.isFeatured) return false;
        if (visibilityFilter === 'overridden' && !override) return false;
        if (q && !`${displayName} ${tmpl.id} ${tmpl.name} ${tmpl.categoryBadge}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.order - b.order || a.index - b.index);
  }, [overrides, query, nicheFilter, visibilityFilter]);

  const duplicateOrders = useMemo(() => {
    const byOrder = new Map<number, string[]>();
    STUDIO_TEMPLATES.forEach((tmpl, index) => {
      const order = effectiveOrder(tmpl.id, index, overrides);
      const list = byOrder.get(order) ?? [];
      list.push(tmpl.id);
      byOrder.set(order, list);
    });
    return [...byOrder.entries()].filter(([, ids]) => ids.length > 1);
  }, [overrides]);

  const duplicateImages = useMemo(() => {
    if (!draft) return [];
    const others = new Map<string, string[]>();
    for (const tmpl of STUDIO_TEMPLATES) {
      if (tmpl.id === meta.id) continue;
      const other = overrides.get(tmpl.id)?.layoutConfig;
      const products = other?.products ?? DEFAULT_PRODUCTS_MAP[tmpl.id] ?? [];
      others.set(tmpl.id, [
        other?.previewImage ?? tmpl.previewImage,
        ...products.map((p) => p.imageUrl),
      ]);
    }
    return findDuplicateImages(
      [draft.previewImage, ...draft.products.map((p) => p.imageUrl)],
      others,
    );
  }, [draft, meta.id, overrides]);

  const nameValid = draft ? isValidEnglishDisplayName(draft.displayNameEn) : false;
  const orderValid = draft ? draft.displayOrder >= 1 && draft.displayOrder <= 150 : false;
  const previewOverride = useMemo(
    () => (draft ? draftPreviewOverride(meta, draft) : undefined),
    [meta, draft],
  );

  const publish = async (
    override: TemplateOverride,
    summaryAr: string,
    expectedUpdatedAt?: string | null,
  ) => {
    setBusy(true);
    try {
      const result = await publishTemplateOverride(override, {
        expectedUpdatedAt:
          expectedUpdatedAt !== undefined
            ? expectedUpdatedAt
            : (overrides.get(override.templateSlug)?.updatedAt ?? null),
      });
      if (result.conflict) {
        onToast(result.warningAr ?? 'تعارض نشر — اتحمّلت النسخة الأحدث.', false);
        if (override.templateSlug === meta.id) {
          seededForRef.current = '';
          seededUpdatedAtRef.current = overrides.get(meta.id)?.updatedAt ?? null;
          setDraft(seedDraft(meta, overrides.get(meta.id)));
          seededForRef.current = meta.id;
        }
        return result;
      }
      void logAdminAction(
        'TEMPLATE_OVERRIDE_PUBLISHED',
        'template',
        summaryAr,
        { slug: override.templateSlug, source: result.source },
        override.templateSlug,
      );
      onToast(
        result.source === 'cloud'
          ? `${summaryAr} — اتنشر على الموقع.`
          : `${summaryAr} — ${result.warningAr ?? 'اتحفظ محلياً.'}`,
        result.source === 'cloud',
      );
      return result;
    } finally {
      setBusy(false);
    }
  };

  const handlePublishDraft = async () => {
    if (!draft || !nameValid || !orderValid) return;
    const result = await publish(
      draftToOverride(meta, draft, adminEmail),
      `نشر تعديل قالب ${draft.displayNameEn}`,
      seededUpdatedAtRef.current,
    );
    if (result.source === 'cloud' && !result.conflict) {
      seededUpdatedAtRef.current = result.updatedAt ?? seededUpdatedAtRef.current;
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      const result = await resetTemplateOverride(meta.id, {
        expectedUpdatedAt: seededUpdatedAtRef.current,
      });
      if (result.conflict) {
        onToast(result.warningAr ?? 'تعارض — اتحمّلت النسخة الأحدث.', false);
        return;
      }
      void logAdminAction(
        'TEMPLATE_OVERRIDE_RESET',
        'template',
        `إعادة قالب ${templateDisplayName(meta.nameEn)} للوضع الافتراضي`,
        { slug: meta.id, source: result.source },
        meta.id,
      );
      seededForRef.current = '';
      setDraft(seedDraft(meta, undefined));
      seededForRef.current = meta.id;
      onToast(
        result.source === 'cloud'
          ? 'اتحذف التعديل — القالب رجع للافتراضي على الموقع.'
          : `اتحذف محلياً. ${result.warningAr ?? ''}`,
        result.source === 'cloud',
      );
    } finally {
      setBusy(false);
    }
  };

  /** Quick visible/featured toggle from the manager (publishes at once). */
  const quickToggle = async (slug: string, field: 'isVisible' | 'isFeatured') => {
    const tmpl = STUDIO_TEMPLATES.find((t) => t.id === slug);
    if (!tmpl) return;
    const existing = overrides.get(slug);
    const next: TemplateOverride = existing
      ? { ...existing, [field]: !existing[field], updatedBy: adminEmail }
      : {
          templateSlug: slug,
          displayOrder: null,
          isVisible: field === 'isVisible' ? false : true,
          isFeatured: field === 'isFeatured',
          customNicheAr: null,
          layoutConfig: null,
          updatedBy: adminEmail,
          updatedAt: new Date().toISOString(),
          source: 'local',
        };
    await publish(
      next,
      field === 'isVisible'
        ? `${next.isVisible ? 'إظهار' : 'إخفاء'} قالب ${templateDisplayName(tmpl.nameEn)}`
        : `${next.isFeatured ? 'تمييز' : 'إلغاء تمييز'} قالب ${templateDisplayName(tmpl.nameEn)}`,
    );
    if (slug === meta.id) patch({ [field]: next[field] } as Partial<Draft>);
  };

  /** Manager display_order edit (publishes at once, 1..143). */
  const saveOrder = async (slug: string) => {
    const raw = orderEdits[slug];
    const value = raw === undefined ? NaN : Number(raw);
    if (!Number.isInteger(value) || value < 1 || value > 150) {
      onToast('ترتيب العرض لازم يكون رقم صحيح من 1 لـ 150.', false);
      return;
    }
    const tmpl = STUDIO_TEMPLATES.find((t) => t.id === slug);
    if (!tmpl) return;
    const existing = overrides.get(slug);
    const defaultOrder = defaultIndexOf(slug) + 1;
    await publish(
      {
        templateSlug: slug,
        displayOrder: value === defaultOrder ? null : value,
        isVisible: existing?.isVisible ?? true,
        isFeatured: existing?.isFeatured ?? false,
        customNicheAr: existing?.customNicheAr ?? null,
        layoutConfig: existing?.layoutConfig ?? null,
        updatedBy: adminEmail,
        updatedAt: new Date().toISOString(),
        source: 'local',
      },
      `ترتيب قالب ${templateDisplayName(tmpl.nameEn)} بقى ${fmtNum(value)}`,
    );
    setOrderEdits((prev) => {
      const next = { ...prev };
      delete next[slug];
      return next;
    });
    if (slug === meta.id) patch({ displayOrder: value });
  };

  const handleHeroFile = async (file: File) => {
    try {
      const processed = await processImageForSlot(file, 'hero');
      patch({ previewImage: await blobToDataUrl(processed.blob) });
    } catch {
      onToast('رفع صورة الهيرو فشل — جرّب صورة تانية أو رابط مباشر.', false);
    }
  };

  if (!draft) return null;
  const published = overrides.get(meta.id);

  return (
    <div className="space-y-4">
      <div className={`${cardSoft} px-4 py-3 flex flex-wrap items-center gap-2`}>
        <Pill tone="accent">محرر القوالب العام</Pill>
        <p className="text-xs font-bold text-[#5A5E68] leading-relaxed flex-1 min-w-52">
          {sourceNote ?? 'بيحمّل التعديلات المنشورة…'} المخفي بيختفي من الموقع، والمميز بيطلع في
          الشريط الرئيسي، وترتيب العرض بيتحترم في «الكل» (Darb افتراضياً #144 آخر واحد).
        </p>
        <Pill>{fmtNum(STUDIO_TEMPLATES.length)} قالب</Pill>
        <Pill tone={overrides.size > 0 ? 'amber' : 'neutral'}>
          {fmtNum(overrides.size)} تعديل منشور
        </Pill>
      </div>

      {duplicateOrders.length > 0 ? (
        <div className="bg-neutral-50 border border-neutral-200 rounded-2xl px-4 py-3 flex items-start gap-2.5">
          <TriangleAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          <p className="text-xs font-bold text-amber-900 leading-relaxed">
            ترتيب عرض مكرر: {duplicateOrders.map(([order, ids]) => `#${fmtNum(order)} (${ids.join('، ')})`).join(' — ')}.
            القوالب اللي بنفس الرقم هتترتب بترتيب الكتالوج الافتراضي بينها.
          </p>
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[400px_minmax(0,1fr)] items-start">
        {/* ---------- Catalog manager ---------- */}
        <section className={`${cardPrimary} p-4 space-y-3 xl:sticky xl:top-[76px]`} aria-label="مدير كتالوج القوالب">
          <h2 className="font-black text-sm">كتالوج القوالب</h2>
          <div className="relative">
            <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#5A5E68]" strokeWidth={1.75} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالاسم الإنجليزي أو المجال…"
              className={`${inputCls} pr-9`}
              aria-label="بحث في القوالب"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <SketchSelect
              value={nicheFilter}
              onChange={setNicheFilter}
              className={inputCls}
              theme="light"
              aria-label="فلترة بالمجال"
              options={[
                { value: 'all', label: 'كل المجالات' },
                ...STORE_CATEGORIES.map((c) => ({ value: c.id, label: c.nameAr })),
              ]}
            />
            <SketchSelect
              value={visibilityFilter}
              onChange={(v) => setVisibilityFilter(v as typeof visibilityFilter)}
              className={inputCls}
              theme="light"
              aria-label="فلترة بالحالة"
              options={[
                { value: 'all', label: 'كل الحالات' },
                { value: 'visible', label: 'ظاهر' },
                { value: 'hidden', label: 'مخفي' },
                { value: 'featured', label: 'مميز' },
                { value: 'overridden', label: 'عليه تعديل' },
              ]}
            />
          </div>
          <p className="text-[11px] font-bold text-[#5A5E68]">
            {fmtNum(managerRows.length)} قالب مطابق — مرتب بترتيب العرض الفعلي.
          </p>
          <ul className="space-y-1.5 max-h-[560px] overflow-y-auto pl-1">
            {managerRows.map(({ tmpl, override, order, displayName }) => {
              const active = tmpl.id === meta.id;
              const hidden = override?.isVisible === false;
              return (
                <li
                  key={tmpl.id}
                  className={`rounded-xl border px-2.5 py-2 ${active ? 'border-[#141517] bg-[#FAF9F6]' : 'border-[#E6E3DC] bg-white'} ${hidden ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-center gap-2">
                    <img
                      src={override?.layoutConfig?.previewImage ?? tmpl.previewImage}
                      alt=""
                      className="w-11 h-11 rounded-lg object-cover border border-[#E6E3DC] shrink-0"
                      loading="lazy"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedSlug(tmpl.id)}
                      className="flex-1 min-w-0 text-right"
                    >
                      <span className="block font-black text-[13px] truncate" dir="auto">
                        {displayName}
                      </span>
                      <span className="block text-[11px] font-bold text-[#5A5E68] truncate">
                        {override?.customNicheAr ?? tmpl.categoryBadge}
                        {override ? ' • عليه تعديل' : ''}
                        {hidden ? ' • مخفي' : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void quickToggle(tmpl.id, 'isFeatured')}
                      aria-label={override?.isFeatured ? 'إلغاء التمييز' : 'تمييز في الرئيسي'}
                      title="مميز — يطلع في الشريط الرئيسي"
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${override?.isFeatured ? 'bg-orange-50 border-orange-200 text-[#C2410C]' : 'bg-white border-[#E6E3DC] text-[#5A5E68]'}`}
                    >
                      <Star className="w-4 h-4" strokeWidth={1.75} fill={override?.isFeatured ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void quickToggle(tmpl.id, 'isVisible')}
                      aria-label={hidden ? 'إظهار القالب' : 'إخفاء القالب'}
                      title={hidden ? 'إظهار' : 'إخفاء من الموقع'}
                      className="w-8 h-8 rounded-lg border bg-white border-[#E6E3DC] text-[#5A5E68] flex items-center justify-center shrink-0"
                    >
                      {hidden ? <EyeOff className="w-4 h-4" strokeWidth={1.75} /> : <Eye className="w-4 h-4" strokeWidth={1.75} />}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1.5">
                    <span className="text-[11px] font-black text-[#5A5E68]">الترتيب</span>
                    <input
                      type="number"
                      min={1}
                      max={150}
                      value={orderEdits[tmpl.id] ?? String(order)}
                      onChange={(e) => setOrderEdits((prev) => ({ ...prev, [tmpl.id]: e.target.value }))}
                      className="w-20 px-2 py-1 text-xs font-black border border-[#E6E3DC] rounded-lg outline-none focus:border-[#F97316]"
                      aria-label={`ترتيب عرض ${displayName}`}
                    />
                    {orderEdits[tmpl.id] !== undefined && orderEdits[tmpl.id] !== String(order) ? (
                      <button type="button" disabled={busy} onClick={() => void saveOrder(tmpl.id)} className={btnAccent}>
                        حفظ الترتيب
                      </button>
                    ) : (
                      <span className="text-[11px] font-bold text-[#5A5E68]">
                        #{fmtNum(order)}{tmpl.id === 'darb-bikes' && !override?.displayOrder ? ' (افتراضي — الأخير)' : ''}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* ---------- Split editor + preview ---------- */}
        <section className="space-y-4 min-w-0" aria-label="محرر القالب">
          <div className={`${cardPrimary} p-4 space-y-3`}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-black text-base" dir="auto">
                {draft.displayNameEn || templateDisplayName(meta.nameEn)}
              </h2>
              <Pill>#{fmtNum(draft.displayOrder)} في «الكل»</Pill>
              {published ? (
                <Pill tone="amber">عليه تعديل منشور ({published.source === 'cloud' ? 'سحابي' : 'محلي'})</Pill>
              ) : (
                <Pill>الافتراضي — بدون تعديل</Pill>
              )}
              {!draft.isVisible ? <Pill tone="rose">مخفي من الموقع</Pill> : null}
              {draft.isFeatured ? <Pill tone="accent">مميز في الرئيسي</Pill> : null}
              <span className="flex-1" />
              <button type="button" disabled={busy || !published} onClick={() => void handleReset()} className={btnGhost}>
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                إعادة للافتراضي
              </button>
              <button
                type="button"
                disabled={busy || !nameValid || !orderValid}
                onClick={() => void handlePublishDraft()}
                className={btnAccent}
              >
                نشر التعديل
              </button>
            </div>
            {!nameValid ? (
              <p className="text-xs font-black text-rose-700 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2">
                اسم القالب لازم يكون إنجليزي كلمة واحدة (حروف وأرقام بس، من غير مسافات أو عربي) — النشر متوقف لحد ما يتصلح.
              </p>
            ) : null}
            {!orderValid ? (
              <p className="text-xs font-black text-rose-700 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2">
                ترتيب العرض لازم يكون من 1 لـ 150.
              </p>
            ) : null}
            {duplicateImages.length > 0 ? (
              <div className="bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2.5 flex items-start gap-2">
                <TriangleAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <p className="text-xs font-bold text-amber-900 leading-relaxed">
                  صور مكررة مع قوالب تانية ({fmtNum(duplicateImages.length)}):{' '}
                  {duplicateImages.slice(0, 4).map((d) => d.usedBy.join('، ')).join(' — ')}.
                  القاعدة: كل صورة تظهر في قالب واحد بس.
                </p>
              </div>
            ) : null}
          </div>

          <div className="grid gap-4 2xl:grid-cols-2 items-start">
            {/* Form */}
            <div className="space-y-4 min-w-0">
              <div className={`${cardSoft} p-4 space-y-3`}>
                <h3 className="font-black text-sm">الهوية والظهور</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field label="اسم القالب (إنجليزي — كلمة واحدة)" hint="بيظهر في كل مكان: الكروت، الاستوديو، الطلبات.">
                    <input
                      value={draft.displayNameEn}
                      onChange={(e) => patch({ displayNameEn: e.target.value })}
                      dir="ltr"
                      className={`${inputCls} text-left ${nameValid ? '' : 'border-neutral-300'}`}
                    />
                  </Field>
                  <Field label="ترتيب العرض في «الكل» (1–150)">
                    <input
                      type="number"
                      min={1}
                      max={150}
                      value={draft.displayOrder}
                      onChange={(e) => patch({ displayOrder: Number(e.target.value) })}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="المجال (فلترة المعرض)">
                    <SketchSelect
                      value={draft.nicheId}
                      onChange={(v) => patch({ nicheId: v })}
                      className={inputCls}
                      theme="light"
                      options={STORE_CATEGORIES.map((c) => ({ value: c.id, label: c.nameAr }))}
                    />
                  </Field>
                  <Field label="اسم المجال المعروض (عربي — اختياري)" hint="بيحل محل شارة التصنيف على الكارت.">
                    <input
                      value={draft.customNicheAr}
                      onChange={(e) => patch({ customNicheAr: e.target.value })}
                      placeholder={meta.categoryBadge}
                      className={inputCls}
                    />
                  </Field>
                </div>
                <Field label="السطر التعريفي (عربي — tagline)">
                  <input value={draft.taglineAr} onChange={(e) => patch({ taglineAr: e.target.value })} className={inputCls} />
                </Field>
                <Field label="وصف الكتالوج (عربي)">
                  <textarea
                    value={draft.descriptionAr}
                    onChange={(e) => patch({ descriptionAr: e.target.value })}
                    rows={2}
                    className={inputCls}
                  />
                </Field>
                <Field label="شارة التصنيف (عربي)">
                  <input value={draft.categoryBadgeAr} onChange={(e) => patch({ categoryBadgeAr: e.target.value })} className={inputCls} />
                </Field>
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 text-xs font-black cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.isVisible}
                      onChange={(e) => patch({ isVisible: e.target.checked })}
                      className="w-4 h-4 accent-[#F97316]"
                    />
                    ظاهر في الموقع
                  </label>
                  <label className="flex items-center gap-2 text-xs font-black cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.isFeatured}
                      onChange={(e) => patch({ isFeatured: e.target.checked })}
                      className="w-4 h-4 accent-[#F97316]"
                    />
                    مميز — يطلع في الشريط الرئيسي
                  </label>
                  <label className="flex items-center gap-2 text-xs font-black cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.dark}
                      onChange={(e) => patch({ dark: e.target.checked })}
                      className="w-4 h-4 accent-[#F97316]"
                    />
                    قالب داكن
                  </label>
                </div>
              </div>

              <div className={`${cardSoft} p-4 space-y-3`}>
                <h3 className="font-black text-sm">الهيكل والتخطيط</h3>
                <Field label="بريسيت الهيكل (42 بريسيت + 12 بنية إبداعية)" hint="اختيار بريسيت بيظبط المحاور الستة؛ عدّل أي محور بعدها براحتك.">
                  <SketchSelect
                    value={draft.layoutPreset}
                    onChange={(v) => {
                      const preset = layoutPresetById(v);
                      patch({
                        layoutPreset: v,
                        axes: preset ? { ...preset.axes } : draft.axes,
                      });
                    }}
                    className={inputCls}
                    theme="light"
                    options={[
                      ...LAYOUT_PRESETS.map((p) => ({
                        value: p.id,
                        label: `${p.name} — ${p.nameEn}`,
                        group: 'البريسيتات الـ42',
                      })),
                      ...PARADIGM_PRESETS.map((p) => ({
                        value: p.id,
                        label: `${p.name} — ${p.nameEn}`,
                        group: 'البنى الإبداعية الـ12',
                      })),
                    ]}
                  />
                </Field>
                <div className="grid sm:grid-cols-2 gap-3">
                  {(Object.keys(AXIS_LABELS) as (keyof LayoutAxes)[]).map((axis) => (
                    <Field key={axis} label={AXIS_LABELS[axis].label}>
                      <SketchSelect
                        value={draft.axes[axis]}
                        onChange={(v) => patch({ axes: { ...draft.axes, [axis]: v } })}
                        className={inputCls}
                        theme="light"
                        aria-label={AXIS_LABELS[axis].label}
                        options={Object.entries(AXIS_LABELS[axis].values).map(([value, label]) => ({
                          value,
                          label,
                        }))}
                      />
                    </Field>
                  ))}
                  <Field label="نمط الهيرو (الكارت والمتجر)">
                    <SketchSelect
                      value={draft.heroStyle}
                      onChange={(v) => patch({ heroStyle: v as Draft['heroStyle'] })}
                      className={inputCls}
                      theme="light"
                      options={Object.entries(HERO_STYLE_LABELS).map(([value, label]) => ({
                        value,
                        label,
                      }))}
                    />
                  </Field>
                  <Field label="نمط الكارت">
                    <SketchSelect
                      value={draft.cardStyle}
                      onChange={(v) => patch({ cardStyle: v as Draft['cardStyle'] })}
                      className={inputCls}
                      theme="light"
                      options={Object.entries(CARD_STYLE_LABELS).map(([value, label]) => ({
                        value,
                        label,
                      }))}
                    />
                  </Field>
                </div>
              </div>

              <div className={`${cardSoft} p-4 space-y-3`}>
                <h3 className="font-black text-sm">الألوان والخط وصورة الهيرو</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                  <ColorField label="لون التمييز" value={draft.accentColor} onChange={(v) => patch({ accentColor: v })} />
                  <ColorField label="خلفية الصفحة" value={draft.bgPage} onChange={(v) => patch({ bgPage: v })} />
                  <ColorField label="خلفية الكروت" value={draft.cardBg} onChange={(v) => patch({ cardBg: v })} />
                  <ColorField label="لون النص" value={draft.textColor} onChange={(v) => patch({ textColor: v })} />
                  <Field label="نظام الألوان الجاهز">
                    <SketchSelect
                      value={draft.colorSchemeId}
                      onChange={(v) => {
                        const scheme = COLOR_SCHEMES.find((s) => s.id === v);
                        patch(
                          scheme
                            ? {
                                colorSchemeId: scheme.id,
                                accentColor: scheme.accent,
                                bgPage: scheme.bgPage,
                                cardBg: scheme.cardBg,
                                textColor: scheme.textColor,
                                dark: scheme.dark,
                              }
                            : { colorSchemeId: '' },
                        );
                      }}
                      className={inputCls}
                      theme="light"
                      options={[
                        { value: '', label: 'ألوان القالب نفسه' },
                        ...COLOR_SCHEMES.map((s) => ({ value: s.id, label: s.name })),
                      ]}
                    />
                  </Field>
                  <Field label="الخط الافتراضي">
                    <SketchSelect
                      value={draft.fontFamily}
                      onChange={(v) => patch({ fontFamily: v })}
                      className={inputCls}
                      theme="light"
                      options={[
                        ...(!FONT_OPTIONS.some((f) => f.value === draft.fontFamily)
                          ? [{ value: draft.fontFamily, label: 'خط القالب الحالي' }]
                          : []),
                        ...FONT_OPTIONS.map((f) => ({ value: f.value, label: f.label })),
                      ]}
                    />
                  </Field>
                </div>
                <Field
                  label="صورة الهيرو / غلاف الكارت"
                  hint="قاعدة الصور: ممنوع صور نساء، وممنوع تكرار نفس الصورة في قالبين، وتجنّب شعارات البراندات."
                >
                  <span className="flex items-center gap-2">
                    <img src={safeImageUrl(draft.previewImage) || undefined} alt="" className="w-16 h-12 rounded-lg object-cover border border-[#E6E3DC] shrink-0" />
                    <input
                      value={draft.previewImage.startsWith('data:') ? '' : draft.previewImage}
                      placeholder={draft.previewImage.startsWith('data:') ? 'صورة مرفوعة من الجهاز' : 'رابط الصورة'}
                      onChange={(e) => patch({ previewImage: e.target.value })}
                      dir="ltr"
                      className={`${inputCls} text-left`}
                    />
                    <button type="button" onClick={() => heroFileRef.current?.click()} className={btnGhost}>
                      <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                      رفع
                    </button>
                    <input
                      ref={heroFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleHeroFile(file);
                        e.target.value = '';
                      }}
                    />
                  </span>
                </Field>
              </div>

              <div className={`${cardSoft} p-4 space-y-3`}>
                <h3 className="font-black text-sm">إيفيكتات الحركة الافتراضية ({fmtNum(draft.motionEffects.length)} من 30)</h3>
                <div className="flex flex-wrap gap-1.5">
                  {MOTION_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => patch({ motionEffects: [...preset.effects] })}
                      className={btnGhost}
                    >
                      {MOTION_PRESET_LABELS[preset.id]} ({fmtNum(preset.effects.length)})
                    </button>
                  ))}
                </div>
                {(['standard', 'signature', 'premium'] as const).map((group) => (
                  <div key={group} className="space-y-1.5">
                    <p className="text-[11px] font-black text-[#5A5E68]">{EFFECT_GROUP_LABELS[group]}</p>
                    <div className="grid sm:grid-cols-2 gap-1">
                      {MOTION_EFFECTS.filter((fx) => fx.group === group).map((fx) => {
                        const checked = draft.motionEffects.includes(fx.id);
                        return (
                          <label key={fx.id} className="flex items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-[#FAF9F6] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                patch({
                                  motionEffects: e.target.checked
                                    ? [...draft.motionEffects, fx.id]
                                    : draft.motionEffects.filter((id) => id !== fx.id),
                                })
                              }
                              className="w-4 h-4 mt-0.5 accent-[#F97316] shrink-0"
                            />
                            <span className="min-w-0">
                              <span className="block text-xs font-black leading-tight">{fx.nameAr}</span>
                              <span className="block text-[11px] font-bold text-[#5A5E68] leading-tight">{fx.descAr}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className={`${cardSoft} p-4 space-y-3`}>
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-sm flex-1">
                    المنتجات الافتراضية ({fmtNum(draft.products.length)})
                  </h3>
                  <button type="button" onClick={() => setEditingProduct('new')} className={btnGhost}>
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    منتج جديد
                  </button>
                </div>
                <p className="text-[11px] font-bold text-[#5A5E68] leading-relaxed">
                  التعديل بيتم بمحرر المنتجات الاحترافي (صور لكل لون، مقاسات، مخزون، شارات).
                  قاعدة الصور: ممنوع صور نساء، وكل صورة لقالب واحد بس.
                </p>
                <ul className="space-y-1.5 max-h-80 overflow-y-auto pl-1">
                  {draft.products.map((product) => (
                    <li key={product.id} className="flex items-center gap-2 rounded-xl border border-[#E6E3DC] bg-white px-2.5 py-1.5">
                      <img src={safeImageUrl(product.imageUrl) || undefined} alt="" className="w-10 h-10 rounded-lg object-cover border border-[#E6E3DC] shrink-0" loading="lazy" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs font-black truncate">{product.name}</span>
                        <span className="block text-[11px] font-bold text-[#5A5E68]">
                          {product.category} • {fmtNum(product.price)} ج.م
                          {product.visible === false ? ' • مخفي' : ''}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingProduct(product)}
                        aria-label={`تعديل ${product.name}`}
                        className="w-8 h-8 rounded-lg border bg-white border-[#E6E3DC] flex items-center justify-center shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => patch({ products: draft.products.filter((p) => p.id !== product.id) })}
                        aria-label={`حذف ${product.name}`}
                        className="w-8 h-8 rounded-lg border bg-white border-[#E6E3DC] text-rose-600 flex items-center justify-center shrink-0"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </li>
                  ))}
                </ul>
                <Field label="تصنيفات المتجر (افصل بفاصلة)">
                  <input
                    value={draft.categories.join('، ')}
                    onChange={(e) =>
                      patch({
                        categories: e.target.value
                          .split(/[،,]/)
                          .map((c) => c.trim())
                          .filter(Boolean),
                      })
                    }
                    className={inputCls}
                  />
                </Field>
              </div>
            </div>

            {/* Preview */}
            <div className={`${cardPrimary} p-4 space-y-3 min-w-0 2xl:sticky 2xl:top-[76px]`}>
              <div className="flex items-center gap-1.5" role="tablist" aria-label="معاينة القالب">
                {(
                  [
                    { id: 'mobile', label: 'موبايل', icon: <Smartphone className="w-3.5 h-3.5" strokeWidth={1.75} /> },
                    { id: 'desktop', label: 'ديسكتوب 1280', icon: <Monitor className="w-3.5 h-3.5" strokeWidth={1.75} /> },
                    { id: 'card', label: 'غلاف الكارت', icon: <Eye className="w-3.5 h-3.5" strokeWidth={1.75} /> },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={previewTab === tab.id}
                    onClick={() => setPreviewTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border ${previewTab === tab.id ? 'bg-[#141517] text-white border-[#141517]' : 'bg-white border-[#E6E3DC] text-[#141517]'}`}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                ))}
                <span className="text-[11px] font-bold text-[#5A5E68]">معاينة حية للمسودة قبل النشر</span>
              </div>
              {previewTab === 'mobile' ? (
                <div data-admin-preview>
                <ScaledCanvas width={390} height={844}>
                  <Realistic3DIPhoneFrame
                    variant="modal-hero"
                    statusBarTheme={draft.dark ? 'dark' : 'light'}
                    statusBarBg={draft.bgPage}
                    className="h-[844px] w-[390px] shrink-0"
                  >
                    <TemplateLiveStorefront template={meta} override={previewOverride} fill />
                  </Realistic3DIPhoneFrame>
                </ScaledCanvas>
                </div>
              ) : previewTab === 'desktop' ? (
                <div className="rounded-2xl border border-[#E6E3DC] overflow-hidden bg-white">
                  <div data-admin-preview>
                  <ScaledCanvas width={1280} height={800}>
                    <TemplateLiveStorefront template={meta} override={previewOverride} />
                  </ScaledCanvas>
                  </div>
                </div>
              ) : (
                <div className="max-w-md mx-auto w-full" data-admin-preview>
                  <TemplateMarketplaceCard
                    template={meta}
                    override={previewOverride}
                    previewMode="mobile"
                    isFavorite={false}
                    isNew={false}
                    isDarkMode={false}
                    onPreview={() => setPreviewTab('mobile')}
                    onUseTemplate={() => undefined}
                    onToggleFavorite={() => undefined}
                    showLikes={false}
                  />
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* ProProductEditor overlay */}
      {editingProduct !== null ? (
        <div
          dir="rtl"
          className="fixed inset-0 z-[95] flex justify-center overflow-y-auto overscroll-contain p-3 sm:p-6 bg-[#141517]/60 backdrop-blur-[2px] animate-fadeIn"
          role="dialog"
          aria-label="محرر المنتج"
        >
          <div className="w-full max-w-2xl m-auto">
            <ProProductEditor
              initial={editingProduct === 'new' ? null : editingProduct}
              categories={draft.categories}
              fallbackImage={draft.previewImage}
              onCancel={() => setEditingProduct(null)}
              onDuplicate={(product) => {
                patch({
                  products: [
                    ...draft.products,
                    { ...product, id: `prod-${Date.now()}`, name: `${product.name} (نسخة)` },
                  ],
                });
                setEditingProduct(null);
              }}
              onSave={(product, newCategory) => {
                const exists = draft.products.some((p) => p.id === product.id);
                patch({
                  products: exists
                    ? draft.products.map((p) => (p.id === product.id ? product : p))
                    : [...draft.products, product],
                  categories:
                    newCategory && !draft.categories.includes(newCategory)
                      ? [...draft.categories, newCategory]
                      : draft.categories,
                });
                setEditingProduct(null);
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
};
