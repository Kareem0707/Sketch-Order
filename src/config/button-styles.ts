// ---------------------------------------------------------------------------
// 3D button styles (Studio «الهيكل» picker, 2026-12-14).
//
// The merchant picks one of 8 genuinely distinct 3D treatments for the
// storefront's primary CTAs. The chosen id travels in
// CustomStoreConfig.buttonStyle through the whole persistence path, exactly
// like motionEffects / layoutPreset:
//   Studio draft (localStorage sketch_studio_draft_v1, whole config)
//   -> OrderModal (website_orders.store_config, whole config)
//   -> OwnerAdminPage approval stamp
//   -> tenant_stores.store_config
//   -> TenantLiveStore render (same root class the Studio preview uses,
//      so preview = bought store).
// mergeStoreConfigs guards the field so an editor whose config predates it
// cannot strip another editor's pick. No schema change: it rides inside
// store_config JSON.
//
// Semantics:
//  - buttonStyle === undefined / unknown id -> NO 3D treatment (legacy flat
//    buttons). Existing live stores built before this module keep their
//    exact current look until the merchant picks a style.
//  - New stores get DEFAULT_BUTTON_STYLE stamped explicitly by
//    buildInitialStoreConfig, so a fresh Studio draft already wears a 3D
//    style and the picker shows it active; the merchant can switch freely.
//
// Rendering: resolveButtonStyle() -> buttonStyleClass() puts
// `btn3d btn3d-<id>` on the storefront root (Studio preview root +
// paradigm wrapper, TenantLiveStore root + paradigm wrapper). The actual
// treatments live in src/components/storefront/buttonStyles.css and target
// primary CTAs only (accent-filled buttons/links, [data-primary-cta],
// [data-buy-now], [data-demo-submit], paradigm *-cta/*-submit/*-buy).
// Only transform + box-shadow animate (GPU-cheap); background-image
// gradient overlays layer over the existing accent fill, so no CTA markup
// or colour changes. prefers-reduced-motion kills transform/transition.
//
// Names/descriptions are carried here (ar + en) instead of i18n locale
// keys — same pattern as LAYOUT_PRESETS name/nameEn — so the picker needs
// no locale-file edits; non-Arabic UI languages read the English copy.
// ---------------------------------------------------------------------------

export const BUTTON_STYLE_IDS = [
  'ledge',
  'hard-shadow',
  'layered',
  'bevel',
  'glass',
  'clay',
  'glow',
  'sticker',
] as const;

export type ButtonStyleId = (typeof BUTTON_STYLE_IDS)[number];

/** Stamped into NEW store configs by buildInitialStoreConfig. */
export const DEFAULT_BUTTON_STYLE: ButtonStyleId = 'ledge';

export interface ButtonStyleDef {
  id: ButtonStyleId;
  name: string;
  nameEn: string;
  desc: string;
  descEn: string;
}

export const BUTTON_STYLES: ButtonStyleDef[] = [
  {
    id: 'ledge',
    name: 'حافة صلبة',
    nameEn: 'Ledge',
    desc: 'قاعدة غامقة تحت الزر بينضغط عليها فعليًا عند اللمس',
    descEn: 'A solid darker base the button physically presses into',
  },
  {
    id: 'hard-shadow',
    name: 'ظل صلب',
    nameEn: 'Hard Shadow',
    desc: 'ظل أسود حاد مزاح وإطار سميك — ستايل نيو-بروتال',
    descEn: 'Offset solid black shadow with a heavy outline — neo-brutal',
  },
  {
    id: 'layered',
    name: 'طبقات',
    nameEn: 'Layered',
    desc: 'طبقات مكدّسة تحت الزر كأنها ورق متراكب',
    descEn: 'Stacked sheets under the button, like layered paper',
  },
  {
    id: 'bevel',
    name: 'مشطوف',
    nameEn: 'Bevel',
    desc: 'حواف مشطوفة بإضاءة علوية وظل سفلي — كلاسيك مصقول',
    descEn: 'Chamfered edges, top light and bottom shade — polished classic',
  },
  {
    id: 'glass',
    name: 'زجاجي',
    nameEn: 'Glass Depth',
    desc: 'لمعة زجاجية شفافة فوق لون المتجر مع عمق ناعم',
    descEn: 'A translucent glass sheen over the store colour, soft depth',
  },
  {
    id: 'clay',
    name: 'طيني ناعم',
    nameEn: 'Soft Clay',
    desc: 'انتفاخ طري بإضاءة داخلية — إحساس Claymorphism',
    descEn: 'Puffy inner light and shade — claymorphism feel',
  },
  {
    id: 'glow',
    name: 'متوهج',
    nameEn: 'Glow',
    desc: 'هالة ضوئية بلون المتجر حوالين الزر بتقوى عند المرور',
    descEn: 'A halo of store-colour light that intensifies on hover',
  },
  {
    id: 'sticker',
    name: 'ستيكر',
    nameEn: 'Sticker',
    desc: 'إطار أبيض سميك كأنه ملصق، بيميل خفيف عند المرور',
    descEn: 'Thick white die-cut border like a sticker, tilts on hover',
  },
];

export function isButtonStyleId(value: unknown): value is ButtonStyleId {
  return typeof value === 'string' && (BUTTON_STYLE_IDS as readonly string[]).includes(value);
}

/**
 * The merchant's chosen style, or null for legacy flat buttons
 * (absent/unknown value — pre-module stores render unchanged).
 */
export function resolveButtonStyle(
  config: { buttonStyle?: string } | null | undefined,
): ButtonStyleId | null {
  return isButtonStyleId(config?.buttonStyle) ? config.buttonStyle : null;
}

/** Root classes for the storefront wrapper; '' keeps legacy rendering. */
export function buttonStyleClass(
  config: { buttonStyle?: string } | null | undefined,
): string {
  const id = resolveButtonStyle(config);
  return id ? `btn3d btn3d-${id}` : '';
}
