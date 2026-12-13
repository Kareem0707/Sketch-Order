// ---------------------------------------------------------------------------
// Motion effects registry (Module 2, Worker E, 2026-12-12).
//
// The 30 toggleable storefront motion effects the merchant picks in the
// Studio accordion «الإيفيكتات والحركة». The chosen ids travel in
// CustomStoreConfig.motionEffects through the whole persistence path:
// Studio draft (localStorage sketch_studio_draft_v1, whole config) ->
// OrderModal (website_orders.store_config, whole config) -> OwnerAdminPage
// approval stamp -> tenant_stores.store_config -> TenantLiveStore render.
// The merchant portal spreads the whole config on every save and
// mergeStoreConfigs guards the field, so no editor can strip it.
//
// Semantics (decided 2026-12-12):
//  - motionEffects === undefined  -> BALANCED_MOTION_EFFECTS (متوازن).
//    Existing live stores built before this module gain the balanced set
//    on render without any data migration; new stores get the balanced
//    set stamped explicitly by buildInitialStoreConfig.
//  - motionEffects === []         -> no effects (merchant chose إيقاف الكل).
//  - otherwise                    -> exactly the listed ids (validated
//    against this registry; unknown ids from old/foreign configs drop).
//
// Names/descriptions live in the i18n locales under motion.fx.<id>.name /
// .desc (Arabic is the spec copy; en/fr/de/es translated, parity checked).
// The Arabic strings below mirror the locale copy for non-React consumers
// (reports, probes) — the UI always reads the locale keys.
// ---------------------------------------------------------------------------

export const MOTION_EFFECT_IDS = [
  // Group A — إيفيكتات عادية واحترافية
  'scroll-reveal-fade',
  'stagger-product-grid',
  'image-hover-zoom',
  'card-elevation-lift',
  'button-tactile-press',
  'sticky-glass-navbar',
  'smooth-category-morph',
  'skeleton-shimmer-load',
  'cart-badge-bounce',
  'scroll-progress-bar',
  // Group B — إيفيكتات مميزة وعالمية
  'magnetic-cta-buttons',
  'card-3d-tilt-glare',
  'button-liquid-sheen',
  'hero-depth-parallax',
  'masked-headline-reveal',
  'ambient-spotlight-glow',
  'infinite-smooth-marquee',
  'floating-hero-badge',
  'add-to-cart-spark',
  'section-blur-focus',
  // Group C — إيفيكتات الجيل الجديد (21-30, 2026-12-13)
  'bento-border-beam',
  'kinetic-scroll-skew',
  'clip-path-image-wipe',
  'split-word-blur-reveal',
  'ambient-mesh-aurora',
  'elastic-cart-drawer',
  'hover-product-angle-swap',
  'price-number-roll',
  'checkout-celebration-burst',
  'adaptive-accent-backdrop',
] as const;

export type MotionEffectId = (typeof MOTION_EFFECT_IDS)[number];

export type MotionEffectGroup = 'standard' | 'signature' | 'premium';

export interface MotionEffectDef {
  id: MotionEffectId;
  group: MotionEffectGroup;
  /** Arabic display name (spec copy; UI reads motion.fx.<id>.name). */
  nameAr: string;
  /** Arabic one-line description (UI reads motion.fx.<id>.desc). */
  descAr: string;
  /**
   * Optional future demo clip (mp4/webm) for the Studio EffectDemoPlayer.
   * When set, the player streams it (muted, looping) instead of the
   * built-in live motion reel. Undefined for all effects today — the
   * 3.2s choreographed reel in EffectDemoPlayer.tsx is the demo.
   */
  demoVideoUrl?: string;
}

export const MOTION_EFFECTS: readonly MotionEffectDef[] = [
  { id: 'scroll-reveal-fade', group: 'standard', nameAr: 'ظهور ناعم مع السكرول', descAr: 'الأقسام تظهر بانزلاق هادئ لأعلى أثناء التمرير' },
  { id: 'stagger-product-grid', group: 'standard', nameAr: 'تتابع ظهور المنتجات', descAr: 'كروت المنتجات تدخل واحدة وراء الأخرى بإيقاع سريع' },
  { id: 'image-hover-zoom', group: 'standard', nameAr: 'زووم سينمائي للصور', descAr: 'صورة المنتج تكبر بسلاسة عند تمرير المؤشر عليها' },
  { id: 'card-elevation-lift', group: 'standard', nameAr: 'ارتفاع ناعم للكروت', descAr: 'الكارت يرتفع قليلًا مع ظل أعمق عند اللمس أو التمرير' },
  { id: 'button-tactile-press', group: 'standard', nameAr: 'استجابة ضغط الأزرار', descAr: 'الأزرار تنبض تحت إصبعك والسهم ينزلق باتجاه الشراء' },
  { id: 'sticky-glass-navbar', group: 'standard', nameAr: 'هيدر زجاجي ذكي', descAr: 'الشريط العلوي يتحول لزجاج ضبابي أنيق أثناء التمرير' },
  { id: 'smooth-category-morph', group: 'standard', nameAr: 'انتقال سلس بين الأقسام', descAr: 'التبديل بين التصنيفات يذوب بسلاسة بدل القفزة المفاجئة' },
  { id: 'skeleton-shimmer-load', group: 'standard', nameAr: 'وميض تحميل احترافي', descAr: 'الصور تظهر من ضباب ناعم مع وميض أثناء التحميل' },
  { id: 'cart-badge-bounce', group: 'standard', nameAr: 'نبضة عدّاد السلة', descAr: 'رقم السلة يقفز بنبضة مرنة مع كل إضافة' },
  { id: 'scroll-progress-bar', group: 'standard', nameAr: 'شريط تقدم القراءة', descAr: 'خط رفيع بلون متجرك يوضح تقدم الزائر في الصفحة' },
  { id: 'magnetic-cta-buttons', group: 'signature', nameAr: 'الأزرار المغناطيسية', descAr: 'أزرار الشراء تنجذب بلطف نحو مؤشر الماوس' },
  { id: 'card-3d-tilt-glare', group: 'signature', nameAr: 'إمالة 3D ولمعة زجاجية للكروت', descAr: 'الكارت يميل مع الماوس ولمعة ضوئية تعبر سطحه' },
  { id: 'button-liquid-sheen', group: 'signature', nameAr: 'لمعة معدنية متحركة للأزرار', descAr: 'بريق سائل يعبر أزرار الشراء كل بضع ثوانٍ' },
  { id: 'hero-depth-parallax', group: 'signature', nameAr: 'عمق البارالاكس للهيرو', descAr: 'صورة الواجهة تتحرك أبطأ من المحتوى لعمق سينمائي' },
  { id: 'masked-headline-reveal', group: 'signature', nameAr: 'كشف العناوين السينمائي', descAr: 'العنوان الرئيسي يُكشف من خلف قناع كأفلام الإعلانات' },
  { id: 'ambient-spotlight-glow', group: 'signature', nameAr: 'إضاءة متتبعة للماوس', descAr: 'توهج خفيف بلون متجرك يتبع حركة المؤشر' },
  { id: 'infinite-smooth-marquee', group: 'signature', nameAr: 'شريط عروض لا نهائي سلس', descAr: 'شريط متحرك بمزايا متجرك لا يتوقف إلا عند اللمس' },
  { id: 'floating-hero-badge', group: 'signature', nameAr: 'طفو ناعم للشارات', descAr: 'شارات العروض تطفو بهدوء فوق الواجهة' },
  { id: 'add-to-cart-spark', group: 'signature', nameAr: 'شرارة احتفال الإضافة للسلة', descAr: 'شرارات صغيرة تحتفل بكل إضافة ناجحة للسلة' },
  { id: 'section-blur-focus', group: 'signature', nameAr: 'دخول بتركيز العدسة', descAr: 'الأقسام تدخل من ضباب خفيف إلى تركيز حاد كعدسة كاميرا' },
  { id: 'bento-border-beam', group: 'premium', nameAr: 'شعاع حدود البينتو', descAr: 'خط ضوئي يدور حول حدود الكروت المميزة' },
  { id: 'kinetic-scroll-skew', group: 'premium', nameAr: 'ميل حركي مع السكرول', descAr: 'المحتوى يميل بخفة مع سرعة التمرير ثم يستقر' },
  { id: 'clip-path-image-wipe', group: 'premium', nameAr: 'كشف الصور بالمسح', descAr: 'الصور تُكشف بمسحة قصّ سينمائية عند الظهور' },
  { id: 'split-word-blur-reveal', group: 'premium', nameAr: 'كشف الكلمات الضبابي', descAr: 'كلمات العنوان تظهر كلمة كلمة من ضباب ناعم' },
  { id: 'ambient-mesh-aurora', group: 'premium', nameAr: 'هالة شبكية محيطية', descAr: 'تدرجات ضوئية ناعمة تتحرك خلف المحتوى' },
  { id: 'elastic-cart-drawer', group: 'premium', nameAr: 'درج سلة مرن', descAr: 'درج السلة يدخل بارتداد مرن حيوي' },
  { id: 'hover-product-angle-swap', group: 'premium', nameAr: 'تبديل زاوية المنتج', descAr: 'صورة المنتج تتبدل لزاوية ثانية عند التمرير' },
  { id: 'price-number-roll', group: 'premium', nameAr: 'تدحرج أرقام الأسعار', descAr: 'الأسعار تعدّ وتتدحرج عند تغيّرها' },
  { id: 'checkout-celebration-burst', group: 'premium', nameAr: 'احتفال إتمام الطلب', descAr: 'انفجار قصاصات عند نجاح الطلب' },
  { id: 'adaptive-accent-backdrop', group: 'premium', nameAr: 'خلفية تتكيف مع لون المتجر', descAr: 'توهج خلفي يتنقل مع أقسام الصفحة بلون متجرك' },
];

/** هادئ (4): the quiet essentials — reveal, zoom, tactile, glass header. */
export const CALM_MOTION_EFFECTS: readonly MotionEffectId[] = [
  'scroll-reveal-fade',
  'image-hover-zoom',
  'button-tactile-press',
  'sticky-glass-navbar',
];

/**
 * متوازن (8) — default stamped explicitly on NEW stores
 * (buildInitialStoreConfig). Old balanced 6 + skeleton shimmer +
 * cart-badge bounce: entrance, hover depth, touch feedback, glass
 * chrome, loading polish, cart feedback. No pointer-tracking/loops.
 */
export const BALANCED_MOTION_EFFECTS: readonly MotionEffectId[] = [
  'scroll-reveal-fade',
  'stagger-product-grid',
  'image-hover-zoom',
  'card-elevation-lift',
  'button-tactile-press',
  'sticky-glass-navbar',
  'skeleton-shimmer-load',
  'cart-badge-bounce',
];

/**
 * Pre-2026-12-13 balanced set (6). Stores whose config predates the
 * module (motionEffects === undefined) keep resolving to exactly this —
 * existing stamped/unstamped sets are unchanged by the 21-30 expansion;
 * only new stores get the 8-effect balanced default stamped.
 */
export const LEGACY_DEFAULT_MOTION_EFFECTS: readonly MotionEffectId[] = [
  'scroll-reveal-fade',
  'stagger-product-grid',
  'image-hover-zoom',
  'card-elevation-lift',
  'button-tactile-press',
  'sticky-glass-navbar',
];

/** إبداعي (15): balanced + progress/sheen/headline/float + beam, wipe, price roll. */
export const CREATIVE_MOTION_EFFECTS: readonly MotionEffectId[] = [
  ...BALANCED_MOTION_EFFECTS,
  'scroll-progress-bar',
  'button-liquid-sheen',
  'masked-headline-reveal',
  'floating-hero-badge',
  'bento-border-beam',
  'clip-path-image-wipe',
  'price-number-roll',
];

/** @deprecated alias — إبداعي replaced فخم (2026-12-13). */
export const LUXE_MOTION_EFFECTS = CREATIVE_MOTION_EFFECTS;

export interface MotionPresetDef {
  id: 'calm' | 'balanced' | 'creative' | 'all' | 'off';
  /** i18n key for the preset label (motion.preset.<id>). */
  labelKey: string;
  effects: readonly MotionEffectId[];
}

export const MOTION_PRESETS: readonly MotionPresetDef[] = [
  { id: 'calm', labelKey: 'motion.preset.calm', effects: CALM_MOTION_EFFECTS },
  { id: 'balanced', labelKey: 'motion.preset.balanced', effects: BALANCED_MOTION_EFFECTS },
  { id: 'creative', labelKey: 'motion.preset.creative', effects: CREATIVE_MOTION_EFFECTS },
  { id: 'all', labelKey: 'motion.preset.all', effects: MOTION_EFFECT_IDS },
  { id: 'off', labelKey: 'motion.preset.off', effects: [] },
];

const KNOWN = new Set<string>(MOTION_EFFECT_IDS);

/** FIX2 (14-point): THE single source of truth for effect gating.
 *  Every surface (Hero/Header/Grid/Card/Detail/Cart/BottomBar) asks
 *  hasFx — never a local boolean, never a hardcoded animation class. */
export function hasFx(
  effects: readonly MotionEffectId[] | null | undefined,
  id: MotionEffectId,
): boolean {
  return !!effects && effects.includes(id);
}

/** data-fx map for a storefront root: every id -> on/off, so CSS and
 *  headless probes can read the full gating state from one place. */
export function fxMap(
  effects: readonly MotionEffectId[],
): Record<MotionEffectId, boolean> {
  const on = new Set(effects);
  return Object.fromEntries(MOTION_EFFECT_IDS.map((id) => [id, on.has(id)])) as Record<
    MotionEffectId,
    boolean
  >;
}

/** Validate + dedupe an untrusted config value, preserving registry order. */
export function sanitizeMotionEffects(value: unknown): MotionEffectId[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const picked = new Set(value.filter((v): v is MotionEffectId => typeof v === 'string' && KNOWN.has(v)));
  return MOTION_EFFECT_IDS.filter((id) => picked.has(id));
}

/**
 * The effects a storefront should actually run:
 * undefined (pre-module config) -> legacy balanced 6 (unchanged); [] -> none;
 * otherwise the sanitized explicit list.
 */
export function resolveMotionEffects(
  config: { motionEffects?: readonly MotionEffectId[] } | null | undefined,
): MotionEffectId[] {
  if (!config || config.motionEffects === undefined) return [...LEGACY_DEFAULT_MOTION_EFFECTS];
  return sanitizeMotionEffects(config.motionEffects) ?? [...LEGACY_DEFAULT_MOTION_EFFECTS];
}

/** True when the list exactly matches a named preset (for Studio chips). */
export function motionPresetFor(effects: readonly MotionEffectId[]): MotionPresetDef['id'] | null {
  const key = [...effects].sort().join(',');
  for (const preset of MOTION_PRESETS) {
    if ([...preset.effects].sort().join(',') === key) return preset.id;
  }
  return null;
}
