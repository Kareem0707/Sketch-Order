// Modern color-scheme presets for the Studio (2026-12-01).
//
// A scheme is a one-click restyle for ANY template: it sets the preview's
// accent colour (storeConfig.accentColor, the --acc var) AND the preview's
// light/dark tone (bgPage / cardBg / textColor, taken from the template meta
// fields the StorefrontPreview already renders with). The merchant can
// still pick any custom accent afterwards — the tone stays, only the accent
// changes.
//
// The chosen scheme is stored in the Studio draft
// (sketch_studio_draft_v1, field `colorSchemeId`); old drafts without the
// field fall back to the template's own colours. The tone override applies
// to the Studio preview (inline + fullscreen live preview) AND — since
// 2026-12-01 — to the bought live store: the Studio stamps the scheme id
// into storeConfig.colorSchemeId, the order carries it in
// website_orders.store_config, approval copies it into
// tenant_stores.store_config, and TenantLiveStore resolves it here and
// applies accent + page/card backgrounds + text colour + dark handling.
// The accent itself lives in storeConfig, so it also travels with the
// order to the deployed store.

export type ColorSchemeId =
  | 'dark-modern'
  | 'clean-white'
  | 'neon-tech'
  | 'pastel-soft'
  | 'bold'
  | 'luxury'
  | 'forest'
  | 'sunset'
  | 'ocean'
  | 'royal-purple'
  | 'rose-gold'
  | 'ink-paper'
  | 'mint'
  | 'teal-tech'
  | 'crimson'
  | 'sketch-order'
  | 'frame'
  | 'kaset'
  | 'set'
  | 'cero'
  | 'mada'
  | 'kode'
  | 'volt'
  | 'kicks'
  | 'teko';

export interface StudioColorScheme {
  id: ColorSchemeId;
  /** Arabic display name shown in the picker. */
  name: string;
  /** One-line description of the look. */
  hint: string;
  /** Is the preview tone dark? (kept on the overridden meta for consistency) */
  dark: boolean;
  /** Accent colour — becomes storeConfig.accentColor / --acc. Must stay
      readable with white button text (no very light pastels here). */
  accent: string;
  /** Preview page background (overrides meta.bgPage). */
  bgPage: string;
  /** Preview card / header surface (overrides meta.cardBg). */
  cardBg: string;
  /** Preview text colour (overrides meta.textColor). */
  textColor: string;
}

export const COLOR_SCHEMES: StudioColorScheme[] = [
  {
    id: 'dark-modern',
    name: 'داكن عصري',
    hint: 'كروم داكن بلمسة نيون سماوية',
    dark: true,
    accent: '#0891B2',
    bgPage: '#0F172A',
    cardBg: '#1E293B',
    textColor: '#F8FAFC',
  },
  {
    id: 'clean-white',
    name: 'أبيض نضيف',
    hint: 'أبيض وأسود بسيط ونضيف',
    dark: false,
    accent: '#111111',
    bgPage: '#FFFFFF',
    cardBg: '#FFFFFF',
    textColor: '#111111',
  },
  {
    id: 'neon-tech',
    name: 'نيون تقني',
    hint: 'أسود كهربائي مع لايم مضيء',
    dark: true,
    accent: '#65A30D',
    bgPage: '#050505',
    cardBg: '#171717',
    textColor: '#F5F5F5',
  },
  {
    id: 'pastel-soft',
    name: 'باستيل ناعم',
    hint: 'ألوان هادية وردية وكريمية',
    dark: false,
    accent: '#EC4899',
    bgPage: '#FFF8F3',
    cardBg: '#FFFFFF',
    textColor: '#44403C',
  },
  {
    id: 'bold',
    name: 'جريء',
    hint: 'برتقالي ناري يخطف العين',
    dark: false,
    accent: '#EA580C',
    bgPage: '#FFF7ED',
    cardBg: '#FFFFFF',
    textColor: '#1C1917',
  },
  {
    id: 'luxury',
    name: 'فاخر',
    hint: 'أسود فاخر مع ذهبي ملكي',
    dark: true,
    accent: '#B45309',
    bgPage: '#12100C',
    cardBg: '#1C1917',
    textColor: '#F5F0E6',
  },
  {
    id: 'forest',
    name: 'غابة',
    hint: 'أخضر غامق هادئ بلمسة طبيعية',
    dark: true,
    accent: '#15803D',
    bgPage: '#052E16',
    cardBg: '#14532D',
    textColor: '#F0FDF4',
  },
  {
    id: 'sunset',
    name: 'غروب',
    hint: 'وردي دافئ بلون الغروب',
    dark: false,
    accent: '#BE185D',
    bgPage: '#FFF1F2',
    cardBg: '#FFFFFF',
    textColor: '#4C0519',
  },
  {
    id: 'ocean',
    name: 'محيط',
    hint: 'أزرق عميق بلمسة بحرية',
    dark: true,
    accent: '#0369A1',
    bgPage: '#082F49',
    cardBg: '#0C4A6E',
    textColor: '#F0F9FF',
  },
  {
    id: 'royal-purple',
    name: 'ملكي بنفسجي',
    hint: 'بنفسجي ملكي فاخر',
    dark: true,
    accent: '#7C3AED',
    bgPage: '#1E1B4B',
    cardBg: '#2E1065',
    textColor: '#F5F3FF',
  },
  {
    id: 'rose-gold',
    name: 'ذهبي وردي',
    hint: 'وردي ذهبي ناعم وراقٍ',
    dark: false,
    accent: '#9C4A5A',
    bgPage: '#FDF2F4',
    cardBg: '#FFFFFF',
    textColor: '#3F1D24',
  },
  {
    id: 'ink-paper',
    name: 'حبر وورق',
    hint: 'ورق دافئ بحبر أسود كلاسيكي',
    dark: false,
    accent: '#1A1A1A',
    bgPage: '#F5F1E8',
    cardBg: '#FFFFFF',
    textColor: '#1A1A1A',
  },
  {
    id: 'mint',
    name: 'نعناعي',
    hint: 'أخضر نعناعي منعش وخفيف',
    dark: false,
    accent: '#059669',
    bgPage: '#ECFDF5',
    cardBg: '#FFFFFF',
    textColor: '#022C22',
  },
  {
    id: 'teal-tech',
    name: 'تيل تقني',
    hint: 'إلكترونيات بلون تركوازي عميق',
    dark: true,
    accent: '#0D9488',
    bgPage: '#042F2E',
    cardBg: '#134E4A',
    textColor: '#F0FDFA',
  },
  {
    id: 'crimson',
    name: 'قرمزي',
    hint: 'أحمر قرمزي عميق وجريء',
    dark: true,
    accent: '#B91C1C',
    bgPage: '#1C0A0A',
    cardBg: '#450A0A',
    textColor: '#FEF2F2',
  },
  {
    id: 'sketch-order',
    name: 'سكتش',
    hint: 'هوية Sketch Order — كريمي مع برتقالي وأسود جريء',
    dark: false,
    accent: '#D9722B',
    bgPage: '#FAF8F5',
    cardBg: '#FFFFFF',
    textColor: '#0F0F0F',
  },
  {
    id: 'frame',
    name: 'فريم',
    hint: 'ستريت وير داكن OLED مع وردي نيون — دروب الريلز',
    dark: true,
    accent: '#FF2E63',
    bgPage: '#0A0A0A',
    cardBg: '#141414',
    textColor: '#FFFFFF',
  },
  {
    id: 'kaset',
    name: 'كاسيت',
    hint: 'فينتج جرافيك وبوب — كريمي مع أزرق كوبالت ومستردة',
    dark: false,
    accent: '#1D4ED8',
    bgPage: '#F6F1E7',
    cardBg: '#FFFDF7',
    textColor: '#1F2937',
  },
  {
    id: 'set',
    name: 'سيت',
    hint: 'أطقم جاهزة وباني الطقم — أخضر هادئ على أبيض',
    dark: false,
    accent: '#0E9F6E',
    bgPage: '#FFFFFF',
    cardBg: '#FFFFFF',
    textColor: '#111111',
  },
  {
    id: 'cero',
    name: 'سيرو',
    hint: 'كروم داكن مع أزرق كهربائي — دروب محدود',
    dark: true,
    accent: '#2B6CFF',
    bgPage: '#0B0E14',
    cardBg: '#121826',
    textColor: '#F8FAFC',
  },
  {
    id: 'mada',
    name: 'مدى',
    hint: 'هدوء فاخر — بيج دافئ مع بني إسبريسو',
    dark: false,
    accent: '#4A3226',
    bgPage: '#EFEAE3',
    cardBg: '#FAF7F2',
    textColor: '#2B2118',
  },
  {
    id: 'kode',
    name: 'كود',
    hint: 'بروتاليست لايم صارخ على أبيض — دروب 04',
    dark: false,
    accent: '#C8FF00',
    bgPage: '#FFFFFF',
    cardBg: '#FFFFFF',
    textColor: '#111111',
  },
  {
    id: 'volt',
    name: 'فولت',
    hint: 'إلكترونيات وصوتيات — برتقالي كهربائي على أبيض',
    dark: false,
    accent: '#FF4D2E',
    bgPage: '#FFFFFF',
    cardBg: '#FFFFFF',
    textColor: '#111111',
  },
  {
    id: 'kicks',
    name: 'كيكس',
    hint: 'سنيكرز أركيد بوب — أحمر صارخ على أبيض مع أصفر #FFD600 لشارات العروض',
    dark: false,
    accent: '#FF2E3B',
    bgPage: '#FFFFFF',
    cardBg: '#EEF1F6',
    textColor: '#111111',
  },
  {
    // Teko (2026-12-09): 9th template — Smart Gadgets Funnel Pop.
    id: 'teko',
    name: 'تيكو',
    hint: 'أدوات ذكية — أزرق كهربائي #0066FF على أبيض ثلجي مع كحلي #0B162C وأصفر فلاش #FFE500',
    dark: false,
    accent: '#0066FF',
    bgPage: '#F7F9FC',
    cardBg: '#FFFFFF',
    textColor: '#0B162C',
  },
];

/** Look a scheme up by id; unknown / empty ids return null (template default). */
export const getColorScheme = (id: string | null | undefined): StudioColorScheme | null => {
  if (!id) return null;
  return COLOR_SCHEMES.find((s) => s.id === id) ?? null;
};

/** Validate a raw value (e.g. from an old draft) into a known scheme id. */
export const resolveColorSchemeId = (value: unknown): ColorSchemeId | null => {
  if (typeof value !== 'string') return null;
  return COLOR_SCHEMES.some((s) => s.id === value) ? (value as ColorSchemeId) : null;
};

/** Read the saved scheme id out of a draft object (any shape, old or new). */
export const readSchemeIdFromDraft = (draft: unknown): ColorSchemeId | null => {
  if (!draft || typeof draft !== 'object') return null;
  return resolveColorSchemeId((draft as { colorSchemeId?: unknown }).colorSchemeId);
};
