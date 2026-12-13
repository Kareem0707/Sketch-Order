// Sketch Order — M4/M5 sanitized order/store views (2026-12-13,
// Worker C). Shared by POST /api/user/sync (owner's own list) and
// GET /api/orders/track (public tracking): ONE shape, and it never
// carries receipt data/paths, transaction refs, admin notes, or raw
// store_config — only what the customer surfaces render.
import { str } from './server.ts';
import { maskEmail, maskPhone, normalizeEmail, normalizeOrderCode, normalizeSlug } from './normalize.ts';

export type OrderLifecycle = 'pending' | 'approved' | 'rejected' | 'archived';

export interface TimelineStep {
  id: 'received' | 'review' | 'approved' | 'live' | 'rejected' | 'archived';
  labelAr: string;
  state: 'done' | 'current' | 'todo' | 'failed';
}

export interface SanitizedOrder {
  orderCode: string;
  slug: string;
  brandName: string;
  status: OrderLifecycle;
  rawStatus: string;
  plan: string;
  planName: string | null;
  templateId: string;
  templateName: string | null;
  amountEgp: number | null;
  paymentMethod: string;
  rejectionReason: string | null;
  createdAt: string | null;
  approvedAt: string | null;
  storeLive: boolean;
  storeUrl: string | null;
  timeline: TimelineStep[];
  /** Masked contact hints (tracking only; owner list may omit). */
  emailMasked?: string;
  phoneMasked?: string;
}

export interface SanitizedStore {
  slug: string;
  brandName: string;
  status: string;
  isLive: boolean;
  plan: string;
  templateId: string;
  storeUrl: string | null;
  createdAt: string | null;
  approvedAt: string | null;
}

type Row = Record<string, unknown>;

/** Map any source status vocabulary onto the customer lifecycle. */
export function lifecycleOf(raw: unknown): OrderLifecycle {
  switch (str(raw, 40).toLowerCase()) {
    case 'approved':
    case 'approved_building':
    case 'deployed_live':
    case 'live':
    case 'active':
    case 'published':
      return 'approved';
    case 'rejected':
    case 'declined':
    case 'cancelled':
    case 'payment_rejected':
    case 'receipt_rejected':
      return 'rejected';
    case 'archived':
      return 'archived';
    default:
      return 'pending';
  }
}

export function timelineFor(status: OrderLifecycle, storeLive: boolean): TimelineStep[] {
  if (status === 'rejected') {
    return [
      { id: 'received', labelAr: 'تم إرسال الطلب والإيصال', state: 'done' },
      { id: 'review', labelAr: 'مراجعة التحويل من الإدارة', state: 'done' },
      { id: 'rejected', labelAr: 'تم رفض الطلب — راجع سبب الرفض وكلّمنا واتساب', state: 'failed' },
    ];
  }
  if (status === 'archived') {
    return [
      { id: 'received', labelAr: 'تم إرسال الطلب والإيصال', state: 'done' },
      { id: 'archived', labelAr: 'الطلب مؤرشف ومش ظاهر في قائمتك', state: 'failed' },
    ];
  }
  if (status === 'approved') {
    return [
      { id: 'received', labelAr: 'تم إرسال الطلب والإيصال', state: 'done' },
      { id: 'review', labelAr: 'مراجعة التحويل من الإدارة', state: 'done' },
      { id: 'approved', labelAr: 'تم اعتماد الطلب', state: 'done' },
      {
        id: 'live',
        labelAr: storeLive ? 'المتجر لايف دلوقتي' : 'جاري تجهيز المتجر',
        state: storeLive ? 'done' : 'current',
      },
    ];
  }
  return [
    { id: 'received', labelAr: 'تم إرسال الطلب والإيصال', state: 'done' },
    { id: 'review', labelAr: 'جاري مراجعة التحويل من الإدارة...', state: 'current' },
    { id: 'live', labelAr: 'تفعيل الرابط وفتح لوحة التاجر', state: 'todo' },
  ];
}

const numOrNull = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

/**
 * Build the sanitized order from a website_orders row, optionally
 * overlaid with its admin_orders mirror (rejection reason / email
 * flag live there) and its tenant_stores row (live truth).
 */
export function sanitizedOrder(
  website: Row | null,
  admin: Row | null,
  store: Row | null,
  opts: { masked?: boolean } = {},
): SanitizedOrder | null {
  const orderCode = normalizeOrderCode(
    str(website?.display_id, 40) || str(admin?.order_code, 40),
  );
  const slug = normalizeSlug(
    str(website?.subdomain, 80) || str(admin?.store_slug, 80) || str(store?.subdomain, 80),
  );
  if (!orderCode && !slug) return null;
  // Admin mirror status wins for rejected/archived (website_orders
  // may still say cancelled/pending pre-migration); website wins
  // for approved/live.
  const adminLife = admin ? lifecycleOf(admin.status) : null;
  const websiteLife = website ? lifecycleOf(website.status) : null;
  const status: OrderLifecycle =
    adminLife === 'archived' || adminLife === 'rejected'
      ? adminLife
      : websiteLife ?? adminLife ?? 'pending';
  const storeLive = Boolean(store) && (store?.is_live === true || str(store?.status, 40) === 'active');
  const email = normalizeEmail(str(website?.customer_email, 200) || str(admin?.customer_email, 200));
  const phone = str(website?.whatsapp_number, 40) || str(admin?.customer_phone, 40);
  return {
    orderCode,
    slug,
    brandName:
      str(website?.brand_name, 120) || str(admin?.store_name, 120) || str(store?.brand_name, 120) || slug,
    status,
    rawStatus: str(website?.status, 40) || str(admin?.status, 40),
    plan: str(website?.selected_plan, 40) || str(admin?.plan_id, 40) || str(store?.plan_tier, 40),
    planName: str(website?.plan_name, 120) || null,
    templateId:
      str(website?.template_id, 80) || str(admin?.template_slug, 80) || str(store?.template_id, 80),
    templateName: str(website?.template_name, 80) || null,
    amountEgp: numOrNull(website?.amount) ?? numOrNull(admin?.amount_egp),
    paymentMethod: str(website?.payment_method, 40) || str(admin?.payment_method, 40),
    rejectionReason:
      str(admin?.rejection_reason, 500) ||
      str(website?.rejection_reason, 500) ||
      (status === 'rejected' ? str(admin?.admin_notes, 500) : '') ||
      null,
    createdAt: str(website?.created_at, 60) || str(admin?.created_at, 60) || null,
    approvedAt: str(website?.approved_at, 60) || str(store?.approved_at, 60) || null,
    storeLive,
    storeUrl: slug ? `https://sketchorder.vercel.app/#/store/${slug}` : null,
    timeline: timelineFor(status, storeLive),
    ...(opts.masked
      ? { emailMasked: email ? maskEmail(email) : '', phoneMasked: phone ? maskPhone(phone) : '' }
      : {}),
  };
}

export function sanitizedStore(row: Row): SanitizedStore | null {
  const slug = normalizeSlug(str(row.subdomain, 80));
  if (!slug) return null;
  const status = str(row.status, 40);
  const isLive = row.is_live === true || status === 'active';
  return {
    slug,
    brandName: str(row.brand_name, 120) || slug,
    status,
    isLive,
    plan: str(row.plan_tier, 40),
    templateId: str(row.template_id, 80),
    storeUrl: `https://sketchorder.vercel.app/#/store/${slug}`,
    createdAt: str(row.created_at, 60) || null,
    approvedAt: str(row.approved_at, 60) || null,
  };
}

/** Archived orders/stores never surface in customer lists. */
export const isCustomerVisible = (o: SanitizedOrder): boolean => o.status !== 'archived';
export const isStoreCustomerVisible = (s: SanitizedStore): boolean => s.status !== 'archived';
