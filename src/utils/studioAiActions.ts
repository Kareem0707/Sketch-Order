// Sketch Order — Studio AI copilot action contract (2026-12-19).
//
// The copilot endpoint returns *proposed* actions; nothing here trusts
// them. validateStudioAiActions() normalizes aliases, drops anything
// outside the allowlist below, and enforces the platform rules that
// already exist elsewhere:
//   - Special templates: layout/geometry/typography/motion are LOCKED
//     (config/template-tiers.ts). Font, colour-mode and section
//     toggles are rejected for a Special store; brand copy, accent,
//     images and products stay editable, exactly like the Studio.
//   - Merchant copy never carries the purged banned labels
//     (lib/aiClient sanitizeAiText).
//   - Image URLs pass utils/safe-url (https / relative / data-image).
//   - Prices are finite EGP amounts in a sane range; a price the
//     model invents for a NEW product is kept only as a proposal the
//     merchant sees in the diff before applying.
//
// applyStudioAiActions() is pure: it returns a NEW config plus a diff
// receipt, so the Studio integration can snapshot for undo, apply, or
// discard without this module touching Studio state.

import type { CustomProduct, CustomStoreConfig } from '../types';
import { asRecord, pickString, pickStringArray, sanitizeAiText } from '../lib/aiClient';
import { safeImageUrl } from './safe-url';

export type StudioSectionKey = keyof CustomStoreConfig['sections'];

export const STUDIO_SECTION_KEYS: readonly StudioSectionKey[] = [
  'announcementBar', 'heroBanner', 'categoriesBar', 'sizeGuide',
  'bestSellers', 'flashSale', 'countdown', 'benefits', 'newsletter',
  'footer', 'floatingCart', 'badges', 'reviewsSection',
  'instantWhatsappCart', 'analyticsDashboard',
];

const SECTION_LABELS_AR: Record<StudioSectionKey, string> = {
  announcementBar: 'شريط الإعلانات',
  heroBanner: 'البانر الرئيسي',
  categoriesBar: 'شريط التصنيفات',
  sizeGuide: 'جدول المقاسات',
  bestSellers: 'الأكثر مبيعًا',
  flashSale: 'العروض السريعة',
  countdown: 'العدّاد',
  benefits: 'المميزات',
  newsletter: 'النشرة البريدية',
  footer: 'التذييل',
  floatingCart: 'السلة العائمة',
  badges: 'الشارات',
  reviewsSection: 'التقييمات',
  instantWhatsappCart: 'طلب واتساب فوري',
  analyticsDashboard: 'الإحصائيات',
};

export interface StudioAiProductDraft {
  name: string;
  price: number;
  originalPrice?: number;
  category: string;
  description?: string;
  tag?: string;
  sizes?: string[];
  imageUrl?: string;
}

export interface StudioAiProductPatch {
  name?: string;
  price?: number;
  originalPrice?: number;
  category?: string;
  description?: string;
  tag?: string;
  visible?: boolean;
}

export type StudioAiAction =
  | { type: 'set_store_name'; value: string }
  | { type: 'set_tagline'; value: string }
  | { type: 'set_announcement'; value: string }
  | { type: 'set_accent_color'; value: string }
  | { type: 'set_color_mode'; value: 'light' | 'dark' }
  | { type: 'set_font_family'; value: string }
  | { type: 'set_hero_image'; value: string }
  | { type: 'set_logo_image'; value: string }
  | { type: 'add_category'; value: string }
  | { type: 'rename_category'; from: string; to: string }
  | { type: 'add_product'; product: StudioAiProductDraft }
  | { type: 'update_product'; productId: string; patch: StudioAiProductPatch }
  | { type: 'remove_product'; productId: string }
  | { type: 'set_section'; section: StudioSectionKey; enabled: boolean }
  | { type: 'set_copy_override'; from: string; to: string };

export interface StudioAiRejectedAction {
  rawType: string;
  reasonAr: string;
}

export interface StudioAiValidation {
  actions: StudioAiAction[];
  rejected: StudioAiRejectedAction[];
}

export interface StudioAiValidateOptions {
  /** True when the store's template is a locked Special template. */
  isSpecial?: boolean;
  /** Current config: product/category references are checked against it. */
  config?: Pick<CustomStoreConfig, 'products' | 'categories'> | null;
  maxActions?: number;
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_PRICE_EGP = 1_000_000;

const cleanText = (value: unknown, maxLength: number): string =>
  typeof value === 'string' ? sanitizeAiText(value).slice(0, maxLength) : '';

const cleanPrice = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE_EGP) return null;
  return Math.round(n * 100) / 100;
};

const cleanFontFamily = (value: unknown): string => {
  const raw = cleanText(value, 120);
  // A font stack only: letters, digits, spaces, quotes, commas, hyphens.
  // Anything with url()/; /{} could smuggle CSS into the storefront.
  if (!raw || /[;{}()<>\\]|url|import|expression/i.test(raw)) return '';
  return raw;
};

function parseProductDraft(record: Record<string, unknown>): StudioAiProductDraft | null {
  const src = asRecord(record.product ?? record);
  const name = cleanText(src.name ?? src.title, 90);
  const price = cleanPrice(src.price ?? src.priceEgp);
  if (!name || price === null) return null;
  const originalPrice = cleanPrice(src.originalPrice ?? src.compareAtPrice);
  const imageUrl = safeImageUrl(src.imageUrl ?? src.image);
  return {
    name,
    price,
    ...(originalPrice !== null && originalPrice > price ? { originalPrice } : {}),
    category: cleanText(src.category, 60),
    ...(cleanText(src.description, 600) ? { description: cleanText(src.description, 600) } : {}),
    ...(cleanText(src.tag, 40) ? { tag: cleanText(src.tag, 40) } : {}),
    ...(pickStringArray(src, ['sizes'], 12, 24).length
      ? { sizes: pickStringArray(src, ['sizes'], 12, 24) }
      : {}),
    ...(imageUrl ? { imageUrl } : {}),
  };
}

function parseProductPatch(record: Record<string, unknown>): StudioAiProductPatch {
  const src = asRecord(record.patch ?? record.fields ?? record);
  const patch: StudioAiProductPatch = {};
  const name = cleanText(src.name ?? src.title, 90);
  if (name) patch.name = name;
  const price = cleanPrice(src.price ?? src.priceEgp);
  if (price !== null && src.price !== undefined) patch.price = price;
  const originalPrice = cleanPrice(src.originalPrice ?? src.compareAtPrice);
  if (originalPrice !== null && (src.originalPrice !== undefined || src.compareAtPrice !== undefined)) {
    patch.originalPrice = originalPrice;
  }
  const category = cleanText(src.category, 60);
  if (category) patch.category = category;
  if (typeof src.description === 'string') patch.description = cleanText(src.description, 600);
  if (typeof src.tag === 'string') patch.tag = cleanText(src.tag, 40);
  if (typeof src.visible === 'boolean') patch.visible = src.visible;
  return patch;
}

const LOCKED_FOR_SPECIAL: ReadonlySet<string> = new Set([
  'set_font_family', 'set_color_mode', 'set_section',
]);

/**
 * Normalize + validate raw copilot actions. Unknown or unsafe actions
 * are rejected with an Arabic reason instead of failing the batch.
 */
export function validateStudioAiActions(
  raw: unknown,
  options: StudioAiValidateOptions = {},
): StudioAiValidation {
  const list = Array.isArray(raw) ? raw : [];
  const maxActions = options.maxActions ?? 24;
  const productIds = options.config
    ? new Set(options.config.products.map((p) => p.id))
    : null;
  const actions: StudioAiAction[] = [];
  const rejected: StudioAiRejectedAction[] = [];
  const reject = (rawType: string, reasonAr: string) => rejected.push({ rawType, reasonAr });

  for (const item of list) {
    if (actions.length >= maxActions) {
      reject('batch', `اتجاوزنا الحد الأقصى ${maxActions} تعديل في المرة الواحدة.`);
      break;
    }
    const rawRecord = asRecord(item);
    const record = { ...asRecord(rawRecord.params), ...rawRecord };
    const type = pickString(record, ['type', 'action', 'kind'], 60) ?? '';
    if (!type) {
      reject('unknown', 'تعديل من غير نوع واضح، اتجاهلناه.');
      continue;
    }
    if (options.isSpecial && LOCKED_FOR_SPECIAL.has(type)) {
      reject(type, 'التعديل ده مقفول في القوالب الخاصة عشان التصميم يفضل ثابت.');
      continue;
    }
    const value = pickString(record, ['value', 'text', 'name'], 600) ?? '';
    // Legacy server contract (2026-12-23 root cause): {type, params}
    // with hero/shipping/whatsapp/template/price types the client
    // never supported -> every proposal was rejected. Map the
    // mappable ones; the rest reject honestly.
    if (type === 'set_hero_title' || type === 'set_hero_subtitle') {
      const v = cleanText(value, 160);
      if (v) actions.push({ type: 'set_tagline', value: v }); else reject(type, 'النص فاضي.');
      continue;
    }
    if (type === 'update_product_price') {
      const productId = pickString(record, ['productId', 'id'], 120) ?? '';
      const price = cleanPrice(record.priceEgp ?? record.price);
      if (productId && price !== null && (!productIds || productIds.has(productId))) actions.push({ type: 'update_product', productId, patch: { price } });
      else reject(type, 'تعديل السعر ناقص منتج أو سعر صحيح.');
      continue;
    }
    switch (type) {
      case 'set_store_name': {
        const v = cleanText(value, 60);
        if (v) actions.push({ type, value: v }); else reject(type, 'اسم المتجر فاضي.');
        break;
      }
      case 'set_tagline': {
        const v = cleanText(value, 160);
        if (v) actions.push({ type, value: v }); else reject(type, 'الوصف المختصر فاضي.');
        break;
      }
      case 'set_announcement': {
        actions.push({ type, value: cleanText(value, 160) });
        break;
      }
      case 'set_accent_color': {
        const v = cleanText(value, 7);
        if (HEX_RE.test(v)) actions.push({ type, value: v.toUpperCase() });
        else reject(type, 'لون التمييز مش بصيغة صحيحة.');
        break;
      }
      case 'set_color_mode': {
        if (value === 'light' || value === 'dark') actions.push({ type, value });
        else reject(type, 'وضع الألوان لازم يكون فاتح أو غامق.');
        break;
      }
      case 'set_font_family': {
        const v = cleanFontFamily(value);
        if (v) actions.push({ type, value: v }); else reject(type, 'اسم الخط مش آمن أو فاضي.');
        break;
      }
      case 'set_hero_image':
      case 'set_logo_image': {
        const v = safeImageUrl(value || record.url || record.imageUrl);
        if (v) actions.push({ type, value: v }); else reject(type, 'رابط الصورة مش آمن.');
        break;
      }
      case 'add_category': {
        const v = cleanText(value, 60);
        if (v) actions.push({ type, value: v }); else reject(type, 'اسم التصنيف فاضي.');
        break;
      }
      case 'rename_category': {
        const from = cleanText(record.from ?? record.oldName, 60);
        const to = cleanText(record.to ?? record.newName ?? value, 60);
        if (from && to && from !== to) actions.push({ type, from, to });
        else reject(type, 'إعادة تسمية التصنيف ناقصة بيانات.');
        break;
      }
      case 'add_product': {
        const product = parseProductDraft(record);
        if (product) actions.push({ type, product });
        else reject(type, 'المنتج المقترح ناقص اسم أو سعر صحيح.');
        break;
      }
      case 'update_product':
      case 'remove_product': {
        const productId = pickString(record, ['productId', 'id'], 120) ?? '';
        if (!productId) {
          reject(type, 'التعديل مش مربوط بمنتج محدد.');
        } else if (productIds && !productIds.has(productId)) {
          reject(type, 'المنتج المقصود مش موجود في متجرك الحالي.');
        } else if (type === 'remove_product') {
          actions.push({ type, productId });
        } else {
          const patch = parseProductPatch(record);
          if (Object.keys(patch).length) actions.push({ type, productId, patch });
          else reject(type, 'تعديل المنتج فاضي.');
        }
        break;
      }
      case 'set_section': {
        const section = pickString(record, ['section', 'key'], 60) ?? '';
        const enabled = record.enabled ?? record.value;
        if ((STUDIO_SECTION_KEYS as readonly string[]).includes(section) && typeof enabled === 'boolean') {
          actions.push({ type, section: section as StudioSectionKey, enabled });
        } else {
          reject(type, 'القسم أو حالته مش واضحة.');
        }
        break;
      }
      case 'set_copy_override': {
        const from = cleanText(record.from ?? record.original, 300);
        const to = cleanText(record.to ?? record.replacement ?? value, 300);
        if (from && to) actions.push({ type, from, to });
        else reject(type, 'استبدال النص ناقص بيانات.');
        break;
      }
      default:
        reject(type, 'نوع تعديل مش مدعوم، اتجاهلناه بأمان.');
    }
  }
  return { actions, rejected };
}

/** One-line Arabic label for an action (diff receipt / checkboxes). */
export function describeStudioAiAction(action: StudioAiAction): string {
  switch (action.type) {
    case 'set_store_name': return `اسم المتجر يبقى «${action.value}»`;
    case 'set_tagline': return `الوصف المختصر يبقى «${action.value}»`;
    case 'set_announcement':
      return action.value ? `شريط الإعلانات يبقى «${action.value}»` : 'مسح نص شريط الإعلانات';
    case 'set_accent_color': return `لون التمييز يبقى ${action.value}`;
    case 'set_color_mode': return action.value === 'dark' ? 'الوضع الغامق' : 'الوضع الفاتح';
    case 'set_font_family': return `خط المتجر يبقى ${action.value}`;
    case 'set_hero_image': return 'تغيير صورة الواجهة الرئيسية';
    case 'set_logo_image': return 'تغيير الشعار';
    case 'add_category': return `إضافة تصنيف «${action.value}»`;
    case 'rename_category': return `تصنيف «${action.from}» يبقى «${action.to}»`;
    case 'add_product': return `إضافة منتج «${action.product.name}» بسعر ${action.product.price} ج.م`;
    case 'update_product': {
      const parts: string[] = [];
      if (action.patch.name) parts.push(`الاسم «${action.patch.name}»`);
      if (action.patch.price !== undefined) parts.push(`السعر ${action.patch.price} ج.م`);
      if (action.patch.category) parts.push(`التصنيف «${action.patch.category}»`);
      if (action.patch.visible !== undefined) parts.push(action.patch.visible ? 'يظهر في المتجر' : 'يختفي من المتجر');
      if (action.patch.description !== undefined) parts.push('تحديث الوصف');
      return `تعديل منتج: ${parts.join('، ') || 'تحديث بياناته'}`;
    }
    case 'remove_product': return 'حذف منتج من المتجر';
    case 'set_section':
      return `${action.enabled ? 'إظهار' : 'إخفاء'} قسم ${SECTION_LABELS_AR[action.section]}`;
    case 'set_copy_override': return `نص «${action.from}» يبقى «${action.to}»`;
  }
}

export interface StudioAiDiffEntry {
  action: StudioAiAction;
  labelAr: string;
  before: string;
  after: string;
}

export interface StudioAiApplyResult {
  config: CustomStoreConfig;
  diff: StudioAiDiffEntry[];
  /** Actions that were no-ops against this config (already applied). */
  skipped: StudioAiAction[];
}

const short = (value: string | undefined, fallback = '—'): string => {
  if (!value) return fallback;
  if (value.startsWith('data:image')) return 'صورة مرفوعة';
  return value.length > 90 ? `${value.slice(0, 90)}…` : value;
};

let productSeq = 0;
const newProductId = (): string =>
  `ai-${Date.now().toString(36)}-${(productSeq += 1).toString(36)}`;

/**
 * Pure apply: returns a new config + diff receipt. The input config
 * is never mutated, so the caller can keep it as the undo snapshot.
 */
export function applyStudioAiActions(
  config: CustomStoreConfig,
  actions: readonly StudioAiAction[],
): StudioAiApplyResult {
  const next: CustomStoreConfig = {
    ...config,
    sections: { ...config.sections },
    categories: [...config.categories],
    products: config.products.map((p) => ({ ...p })),
    images: { ...config.images },
    copyOverrides: { ...config.copyOverrides },
  };
  const diff: StudioAiDiffEntry[] = [];
  const skipped: StudioAiAction[] = [];
  const record = (action: StudioAiAction, before: string, after: string) => {
    if (before === after) skipped.push(action);
    else diff.push({ action, labelAr: describeStudioAiAction(action), before, after });
  };

  for (const action of actions) {
    switch (action.type) {
      case 'set_store_name':
        record(action, short(next.storeName), short(action.value));
        next.storeName = action.value;
        break;
      case 'set_tagline':
        record(action, short(next.tagline), short(action.value));
        next.tagline = action.value;
        break;
      case 'set_announcement':
        record(action, short(next.announcementText), short(action.value));
        next.announcementText = action.value || undefined;
        break;
      case 'set_accent_color':
        record(action, next.accentColor, action.value);
        next.accentColor = action.value;
        break;
      case 'set_color_mode':
        record(action, next.colorMode ?? 'حسب القالب', action.value === 'dark' ? 'غامق' : 'فاتح');
        next.colorMode = action.value;
        break;
      case 'set_font_family':
        record(action, short(next.fontFamily, 'خط القالب'), short(action.value));
        next.fontFamily = action.value;
        break;
      case 'set_hero_image':
        record(action, short(next.images?.hero, 'صورة القالب'), short(action.value));
        next.images = { ...next.images, hero: action.value };
        break;
      case 'set_logo_image':
        record(action, short(next.images?.logo, 'من غير شعار'), short(action.value));
        next.images = { ...next.images, logo: action.value };
        break;
      case 'add_category':
        if (next.categories.includes(action.value)) skipped.push(action);
        else {
          record(action, `${next.categories.length} تصنيف`, `${next.categories.length + 1} تصنيف`);
          next.categories.push(action.value);
        }
        break;
      case 'rename_category': {
        const idx = next.categories.indexOf(action.from);
        if (idx === -1) { skipped.push(action); break; }
        record(action, action.from, action.to);
        next.categories[idx] = action.to;
        next.products = next.products.map((p) =>
          p.category === action.from ? { ...p, category: action.to } : p,
        );
        break;
      }
      case 'add_product': {
        const product: CustomProduct = {
          id: newProductId(),
          name: action.product.name,
          price: action.product.price,
          ...(action.product.originalPrice ? { originalPrice: action.product.originalPrice } : {}),
          category: action.product.category || next.categories[0] || 'عام',
          ...(action.product.description ? { description: action.product.description } : {}),
          ...(action.product.tag ? { tag: action.product.tag } : {}),
          ...(action.product.sizes ? { sizes: action.product.sizes } : {}),
          imageUrl: action.product.imageUrl ?? '',
        };
        record(action, `${next.products.length} منتج`, `${next.products.length + 1} منتج`);
        next.products.push(product);
        break;
      }
      case 'update_product': {
        const idx = next.products.findIndex((p) => p.id === action.productId);
        if (idx === -1) { skipped.push(action); break; }
        const before = next.products[idx] as CustomProduct;
        const merged: CustomProduct = { ...before, ...action.patch };
        record(
          action,
          `${before.name} — ${before.price} ج.م`,
          `${merged.name} — ${merged.price} ج.م`,
        );
        next.products[idx] = merged;
        break;
      }
      case 'remove_product': {
        const target = next.products.find((p) => p.id === action.productId);
        if (!target) { skipped.push(action); break; }
        record(action, target.name, 'اتحذف');
        next.products = next.products.filter((p) => p.id !== action.productId);
        next.deletedProductIds = [...(next.deletedProductIds ?? []), action.productId];
        break;
      }
      case 'set_section':
        record(
          action,
          next.sections[action.section] ? 'ظاهر' : 'مخفي',
          action.enabled ? 'ظاهر' : 'مخفي',
        );
        next.sections[action.section] = action.enabled;
        break;
      case 'set_copy_override':
        record(action, short(next.copyOverrides?.[action.from] ?? action.from), short(action.to));
        next.copyOverrides = { ...next.copyOverrides, [action.from]: action.to };
        break;
    }
  }
  return { config: next, diff, skipped };
}

/**
 * Compact, privacy-safe context for the copilot request: identity,
 * catalogue headlines and structure only. No image data URLs, no
 * WhatsApp/payment numbers, no customer data ever leaves in here.
 */
export function buildStudioAiContext(config: CustomStoreConfig | null | undefined) {
  if (!config) return undefined;
  return {
    storeName: config.storeName,
    tagline: config.tagline,
    niche: config.niche,
    templateId: config.templateId,
    accentColor: config.accentColor,
    announcementText: config.announcementText ?? '',
    colorMode: config.colorMode,
    categories: config.categories.slice(0, 24),
    sections: config.sections,
    products: config.products.slice(0, 60).map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      category: p.category,
      description: (p.description ?? '').slice(0, 240),
      visible: p.visible !== false,
      stockStatus: p.stockStatus ?? 'in-stock',
    })),
  };
}

/** Parse a copilot reply body into reply text + validated actions. */
export function parseStudioCopilotReply(
  payload: unknown,
  options: StudioAiValidateOptions = {},
): { replyAr: string; validation: StudioAiValidation; warningsAr: string[] } {
  const record = asRecord(payload);
  const replyAr =
    pickString(record, ['replyAr', 'reply', 'messageAr', 'message', 'text'], 3000) ??
    'تمام، راجع الرد تحت.';
  const rawActions = record.patches ?? record.actions ?? record.proposedActions ?? record.changes;
  return {
    replyAr,
    validation: validateStudioAiActions(rawActions, options),
    warningsAr: pickStringArray(record, ['warningsAr', 'warnings'], 6, 240),
  };
}
