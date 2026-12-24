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
export * from './motion-effects-lite';
import type { MotionEffectId } from './motion-effects-lite';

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

