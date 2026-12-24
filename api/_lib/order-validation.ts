import { isCatalogTemplateSlug } from '../../config/template-catalog.ts';

// Wave 4 FLOW-6: server validation parity with the client order
// form (OrderModal). A direct API call must not bypass slug rules,
// reserved names, template shape, or the 27-governorate list.

/** STEP5-6: NEW store slugs cap at 50 chars (was 63 — the DNS-label
 *  limit, needlessly long for a store link and truncated in some
 *  share surfaces). Existing >50 slugs keep working: normalizeSlug
 *  still parses up to 63 for lookups, only creation/rename
 *  validation (here + the tenant_stores guard trigger in
 *  /tmp/step56.sql) enforces 50. */
export const MAX_NEW_SLUG_LENGTH = 50;
export const MIN_SLUG_LENGTH = 3;

/** Platform routes + system names a store slug must never shadow
 *  (vercel.json rewrites, portal/admin/auth surfaces, well-known
 *  files). Mirrored in the SQL guard trigger — keep both in sync. */
export const RESERVED_SLUGS = new Set([
  // Live platform routes (vercel.json / App router)
  'admin', 'admin-vault', 'secret-admin', 'studio', 'templates',
  'template', 'store', 'stores', 'portal', 'partner', 'demo',
  'favorites', 'favourites', 'track', 'terms', 'privacy',
  'shipping', 'returns', 'api',
  // Account / commerce surfaces
  'login', 'logout', 'register', 'signup', 'auth', 'callback',
  'oauth', 'account', 'profile', 'settings', 'dashboard',
  'my-sites', 'mysites', 'my-stores', 'mystores', 'checkout',
  'cart', 'order', 'orders', 'support', 'help', 'contact',
  'about', 'pricing', 'faq', 'blog', 'news', 'search',
  'category', 'categories', 'product', 'products', 'wishlist',
  // Platform / system
  'www', 'sketchorder', 'sketch-order', 'home', 'index',
  'sitemap', 'robots', 'security', 'health', 'cron', 'webhook',
  'webhooks', 'static', 'assets', 'public', 'uploads', 'media',
  'images', 'files', 'google', 'supabase', 'vercel',
  // Actors / program names
  'merchant', 'merchants', 'seller', 'sellers', 'client',
  'clients', 'customer', 'customers', 'tenant', 'tenants',
  'affiliate', 'affiliates', 'referral', 'referrals', 'coupon',
  'coupons', 'promo', 'marketplace', 'gallery', 'preview',
  'test', 'null', 'undefined', 'true', 'false', 'ar', 'en',
]);

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const isReservedSlug = (slug: string): boolean =>
  RESERVED_SLUGS.has((slug ?? '').trim().toLowerCase());

/** '' when valid, else the Arabic field error (client-identical). */
export function slugValidationError(slug: string): string {
  if (!slug || !SLUG_RE.test(slug)) {
    return 'رابط المتجر لازم حروف إنجليزية صغيرة وأرقام وشرطات بس.';
  }
  if (slug.length < MIN_SLUG_LENGTH) return 'رابط المتجر لازم 3 حروف على الأقل.';
  if (slug.length > MAX_NEW_SLUG_LENGTH) {
    return `رابط المتجر طويل زيادة — ${MAX_NEW_SLUG_LENGTH} حرف كحد أقصى.`;
  }
  if (RESERVED_SLUGS.has(slug)) return 'رابط المتجر ده محجوز للنظام — اختار رابط مختلف.';
  return '';
}

export function templateIdValidationError(templateId: string): string {
  if (!templateId) return 'القالب مطلوب.';
  if (templateId.length > 80 || !SLUG_RE.test(templateId)) {
    return 'القالب مش معروف — اختار قالب من المعرض.';
  }
  // DB-26: catalog-validated, not merely slug-shaped.
  if (!isCatalogTemplateSlug(templateId)) {
    return 'القالب مش معروف — اختار قالب من المعرض.';
  }
  return '';
}

export const EGYPT_GOVERNORATES = [
  'القاهرة', 'الجيزة', 'القليوبية', 'الإسكندرية', 'البحيرة', 'مطروح',
  'الغربية', 'المنوفية', 'الدقهلية', 'كفر الشيخ', 'دمياط', 'بورسعيد',
  'الإسماعيلية', 'السويس', 'الشرقية', 'شمال سيناء', 'جنوب سيناء',
  'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر',
  'أسوان', 'البحر الأحمر', 'الوادي الجديد',
] as const;

const GOVERNORATE_ALIASES: Record<string, string> = {
  'المنصورة': 'الدقهلية',
  'طنطا': 'الغربية',
  'القاهرة والجيزة': 'القاهرة',
};

/** Canonical governorate or '' when not one of the 27 (aliases ok). */
export function normalizeGovernorateStrict(raw: string): string {
  const trimmed = (raw ?? '').trim();
  const canonical = GOVERNORATE_ALIASES[trimmed] ?? trimmed;
  return (EGYPT_GOVERNORATES as readonly string[]).includes(canonical)
    ? canonical
    : '';
}

/** Website-order statuses that permanently hold a slug. Rejected /
 *  cancelled / archived orders must NOT block slug reuse (FLOW-7). */
export const ACTIVE_ORDER_STATUSES = new Set([
  'pending_review',
  'approved_building',
  'deployed_live',
  'pending',
  'approved',
]);

export const TERMINAL_ORDER_STATUSES = new Set([
  'rejected',
  'cancelled',
  'canceled',
  'archived',
]);

export function isTerminalOrderStatus(status: string): boolean {
  return TERMINAL_ORDER_STATUSES.has((status ?? '').trim().toLowerCase());
}

/** Tenant-store statuses that hold a slug (live/pending). Suspended /
 *  archived stores from rejected orders do not block forever. */
export function storeHoldsSlug(status: string): boolean {
  const s = (status ?? '').trim().toLowerCase();
  return s === 'active' || s === 'pending';
}

export function safeFiniteNonNeg(value: unknown, fallback = 0): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export interface PriceBreakdown {
  plan: string;
  originalAmount: number | null;
  discountPct: number | null;
  amount: number | null;
  promoCode: string | null;
  referralCode: string | null;
  governorate: string;
  slug: string;
  orderCode: string;
  status: string;
}

/** FLOW-12: authoritative breakdown returned with every success so
 *  the client can show the charged total, never drift silently. */
export function priceBreakdown(input: {
  plan: string;
  originalAmount: number | null;
  discountPct: number | null;
  amount: number | null;
  promoCode?: string;
  referralCode?: string;
  governorate: string;
  slug: string;
  orderCode: string;
  status: string;
}): PriceBreakdown {
  return {
    plan: input.plan,
    originalAmount: input.originalAmount,
    discountPct: input.discountPct,
    amount: input.amount,
    promoCode: input.promoCode || null,
    referralCode: input.referralCode || null,
    governorate: input.governorate,
    slug: input.slug,
    orderCode: input.orderCode,
    status: input.status,
  };
}
