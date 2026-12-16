// Sketch Order — Admin OS data loading + pure analytics (2026-12-13,
// Worker 1 M3).
//
// loadAdminOrders() reads website_orders DIRECTLY (not via
// storePersistence.loadWebsiteOrders) because that mapper converts
// created_at to an Arabic locale string, which analytics cannot parse
// reliably. Here createdAt stays the raw ISO timestamp. Local-only
// orders (offline fallback in localStorage) are merged in by order
// code, cloud winning, so an order that never reached Supabase still
// shows in the admin panel instead of vanishing.
//
// Everything below the loaders is PURE (no supabase, no localStorage,
// no Date.now() unless a default parameter) and fixture-testable:
// analytics, range filtering, timeline buckets, CSV building.
import { supabase, isSupabaseConfigured } from '../supabase';
import {
  toAdminOrderStatus,
  toAdminPlanId,
  type AdminCustomer,
  type AdminCustomerRow,
  type AdminOrder,
  type AdminOrderRow,
  type AdminPaymentMethod,
  type AdminPlanId,
  type AdminPricingPlan,
  type AdminPricingPlanRow,
  type AdminPromoCode,
  type AdminPromoCodeRow,
  type AdminTemplateOverride,
  type AdminTemplateOverrideRow,
  type WebsiteOrderStatus,
} from './adminTypes';
import { safeFiniteNonNeg, safeJsonParse } from '../safe';
import { fetchAllPaginated } from '../paginated';

// ---------------------------------------------------------------------------
// Row / local shapes (minimal local copies — importing storePersistence
// would drag studioData's product catalog into every admin module)
// ---------------------------------------------------------------------------

export interface WebsiteOrderSourceRow {
  id: string;
  display_id: string | null;
  created_at: string;
  client_name: string;
  customer_email: string | null;
  whatsapp_number: string;
  brand_name: string;
  subdomain: string;
  selected_plan: string;
  plan_name: string;
  amount: number | string | null;
  template_id: string;
  template_name: string;
  payment_method: string;
  transaction_ref: string | null;
  receipt_path: string | null;
  notes: string | null;
  status: string;
  approved_at: string | null;
  store_config?: { governorate?: string } | null;
  promo_code?: string | null;
  original_amount?: number | string | null;
  discount_pct?: number | string | null;
}

/** ClientOrderRequest as stored in localStorage (subset we read). */
export interface LocalOrderSource {
  id: string;
  uuid?: string;
  createdAt: string;
  clientName: string;
  customerEmail?: string;
  whatsappNumber: string;
  brandName: string;
  subdomain: string;
  selectedPlan: string;
  planName: string;
  amount: number | string;
  templateId: string;
  templateName: string;
  paymentMethod: string;
  transactionRef?: string;
  receiptImageUrl?: string;
  receiptPath?: string;
  governorate?: string;
  notes?: string;
  promoCode?: string;
  originalAmount?: number;
  discountPct?: number;
  status: string;
  approvedAt?: string;
}

const LOCAL_ORDERS_KEY = 'sketch_order_client_requests';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toAmount(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function toPaymentMethod(value: string | null | undefined): AdminPaymentMethod | null {
  if (value === 'vodafone_cash' || value === 'instapay' || value === 'other') return value;
  return value ? 'other' : null;
}

// ---------------------------------------------------------------------------
// Mappers (pure)
// ---------------------------------------------------------------------------

export function mapWebsiteOrderRow(row: WebsiteOrderSourceRow): AdminOrder {
  return {
    id: row.id,
    orderCode: row.display_id || row.id,
    customerName: row.client_name,
    customerEmail: row.customer_email ?? null,
    customerPhone: row.whatsapp_number ?? null,
    storeName: row.brand_name ?? null,
    storeSlug: row.subdomain ?? null,
    planId: toAdminPlanId(row.selected_plan),
    planName: row.plan_name ?? null,
    templateSlug: row.template_id ?? null,
    templateName: row.template_name ?? null,
    amountEgp: toAmount(row.amount),
    originalAmountEgp: toAmount(row.original_amount),
    discountPct: toAmount(row.discount_pct),
    paymentMethod: toPaymentMethod(row.payment_method),
    receiptUrl: row.receipt_path ?? null,
    status: toAdminOrderStatus(row.status),
    sourceStatus: (row.status as WebsiteOrderStatus) ?? null,
    adminNotes: row.notes ?? null,
    emailNotified: false,
    governorate: row.store_config?.governorate ?? null,
    transactionRef: row.transaction_ref ?? null,
    createdAt: row.created_at,
    updatedAt: row.approved_at ?? null,
    source: 'website_orders',
  };
}

export function mapLocalOrder(order: LocalOrderSource): AdminOrder {
  return {
    id: order.uuid || order.id,
    orderCode: order.id,
    customerName: order.clientName,
    customerEmail: order.customerEmail ?? null,
    customerPhone: order.whatsappNumber ?? null,
    storeName: order.brandName ?? null,
    storeSlug: order.subdomain ?? null,
    planId: toAdminPlanId(order.selectedPlan),
    planName: order.planName ?? null,
    templateSlug: order.templateId ?? null,
    templateName: order.templateName ?? null,
    amountEgp: toAmount(order.amount),
    originalAmountEgp: toAmount(order.originalAmount),
    discountPct: toAmount(order.discountPct),
    paymentMethod: toPaymentMethod(order.paymentMethod),
    receiptUrl: order.receiptPath ?? order.receiptImageUrl ?? null,
    status: toAdminOrderStatus(order.status),
    sourceStatus: (order.status as WebsiteOrderStatus) ?? null,
    adminNotes: order.notes ?? null,
    emailNotified: false,
    governorate: order.governorate ?? null,
    transactionRef: order.transactionRef ?? null,
    // Local orders store an Arabic locale string; parseOrderDate copes.
    createdAt: order.createdAt,
    updatedAt: order.approvedAt ?? null,
    source: 'local',
  };
}

export function mapAdminOrderRow(row: AdminOrderRow): AdminOrder {
  return {
    id: row.id,
    orderCode: row.order_code || row.id,
    customerName: row.customer_name ?? '',
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    storeName: row.store_name,
    storeSlug: row.store_slug,
    planId: toAdminPlanId(row.plan_id),
    planName: null,
    templateSlug: row.template_slug,
    templateName: null,
    amountEgp: toAmount(row.amount_egp),
    originalAmountEgp: toAmount(row.original_amount_egp),
    discountPct: toAmount(row.discount_pct),
    paymentMethod: row.payment_method,
    receiptUrl: row.receipt_url,
    status: row.status,
    sourceStatus: null,
    adminNotes: row.admin_notes,
    emailNotified: row.email_notified,
    governorate: null,
    transactionRef: null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    source: 'admin_orders',
  };
}

/**
 * Domain -> admin_orders upsert payload (keyed by order_code).
 * The uuid id is included only when it really is a uuid; a local
 * display id must never be written into the uuid primary key.
 */
export function adminOrderToRow(order: AdminOrder): Record<string, unknown> {
  const row: Record<string, unknown> = {
    order_code: order.orderCode,
    customer_name: order.customerName || null,
    customer_email: order.customerEmail,
    customer_phone: order.customerPhone,
    store_name: order.storeName,
    store_slug: order.storeSlug,
    plan_id: order.planId,
    template_slug: order.templateSlug,
    amount_egp: order.amountEgp,
    original_amount_egp: order.originalAmountEgp,
    discount_pct: order.discountPct,
    payment_method: order.paymentMethod,
    receipt_url: order.receiptUrl,
    status: order.status,
    admin_notes: order.adminNotes,
    email_notified: order.emailNotified,
  };
  if (UUID_RE.test(order.id) && order.source === 'admin_orders') row.id = order.id;
  // Preserve the original order time on first mirror; the updated_at
  // trigger owns updated_at, so it is never sent from the client.
  const created = parseOrderDate(order.createdAt);
  if (created) row.created_at = created.toISOString();
  return row;
}

export function mapAdminCustomerRow(row: AdminCustomerRow): AdminCustomer {
  return {
    id: row.id,
    fullName: row.full_name ?? '',
    email: row.email,
    phoneWhatsapp: row.phone_whatsapp,
    city: row.city,
    status: row.status,
    totalSpentEgp: toAmount(row.total_spent_egp) ?? 0,
    ordersCount: row.orders_count ?? 0,
    approvedOrdersCount: 0,
    storesSlugs: row.stores_slugs ?? [],
    tags: row.tags ?? [],
    notes: row.notes,
    firstOrderAt: row.first_order_at,
    lastOrderAt: row.last_order_at,
  };
}

export function adminCustomerToRow(customer: AdminCustomer): Record<string, unknown> {
  const row: Record<string, unknown> = {
    full_name: customer.fullName || null,
    email: customer.email,
    phone_whatsapp: customer.phoneWhatsapp,
    city: customer.city,
    status: customer.status,
    total_spent_egp: customer.totalSpentEgp,
    orders_count: customer.ordersCount,
    stores_slugs: customer.storesSlugs,
    tags: customer.tags,
    notes: customer.notes,
    first_order_at: customer.firstOrderAt,
    last_order_at: customer.lastOrderAt,
  };
  if (customer.id && UUID_RE.test(customer.id)) row.id = customer.id;
  return row;
}

export function mapPricingPlanRow(row: AdminPricingPlanRow): AdminPricingPlan {
  return {
    id: row.id,
    nameAr: row.name_ar,
    nameEn: row.name_en,
    subtitleAr: row.subtitle_ar,
    badgeAr: row.badge_ar,
    currentPriceEgp: toAmount(row.current_price_egp),
    compareAtPriceEgp: toAmount(row.compare_at_price_egp),
    discountPct: toAmount(row.discount_pct),
    showDiscountBadge: row.show_discount_badge,
    isCustomPrice: row.is_custom_price,
    customPriceLabelAr: row.custom_price_label_ar,
    shimmerEnabled: row.shimmer_enabled,
    ctaTextAr: row.cta_text_ar,
    features: Array.isArray(row.features_json) ? row.features_json : [],
    highlightPills: Array.isArray(row.highlight_pills_json) ? row.highlight_pills_json : [],
    noteAr: row.note_ar,
    sortOrder: row.sort_order ?? 0,
    isActive: row.is_active,
    updatedAt: row.updated_at,
  };
}

export function mapPromoCodeRow(row: AdminPromoCodeRow): AdminPromoCode {
  return {
    id: row.id,
    code: row.code,
    discountPct: toAmount(row.discount_pct) ?? 0,
    maxUses: row.max_uses,
    usedCount: row.used_count ?? 0,
    expiresAt: row.expires_at,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapTemplateOverrideRow(row: AdminTemplateOverrideRow): AdminTemplateOverride {
  return {
    templateSlug: row.template_slug,
    displayOrder: row.display_order,
    isVisible: row.is_visible,
    isFeatured: row.is_featured,
    customNicheAr: row.custom_niche_ar,
    layoutConfig: row.layout_config,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Date parsing (ISO + Arabic locale strings from local orders)
// ---------------------------------------------------------------------------

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function normalizeDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
}

/**
 * Parse an order timestamp: ISO strings (cloud), epoch numbers, and
 * the Arabic locale strings local orders store ("13/12/2026, 6:00 م"
 * in Western digits since M1; pre-M1 Arabic-Indic digits are also
 * accepted — day/month/year). Returns null when the
 * value cannot be understood; analytics treat null as "undated"
 * (counted in totals for range 'all', excluded from dated ranges).
 */
export function parseOrderDate(value: string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const trimmed = value.trim();
  // ISO / RFC strings parse natively and unambiguously.
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const normalized = normalizeDigits(trimmed)
    .replace(/[‏‎]/g, '') // bidi marks Arabic-locale output carries
    .replace(/،/g, ',');
  const m = normalized.match(
    /(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(ص|م|AM|PM)?)?/i,
  );
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = Number(m[3]);
    let hour = m[4] ? Number(m[4]) : 0;
    const minute = m[5] ? Number(m[5]) : 0;
    const second = m[6] ? Number(m[6]) : 0;
    const meridiem = m[7];
    if (meridiem === 'م' || /^pm$/i.test(meridiem ?? '')) {
      if (hour < 12) hour += 12;
    } else if (meridiem === 'ص' || /^am$/i.test(meridiem ?? '')) {
      if (hour === 12) hour = 0;
    }
    const d = new Date(year, month - 1, day, hour, minute, second);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const fallback = new Date(normalized);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

// ---------------------------------------------------------------------------
// Loaders
// ---------------------------------------------------------------------------

export interface AdminOrdersLoadResult {
  orders: AdminOrder[];
  /** Where the orders actually came from. */
  source: 'cloud' | 'local' | 'cloud+local' | 'empty';
  errorAr?: string;
}

function readLocalOrders(): AdminOrder[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_ORDERS_KEY);
    if (!raw) return [];
    const parsed = safeJsonParse(raw) as LocalOrderSource[];
    return Array.isArray(parsed) ? parsed.map(mapLocalOrder) : [];
  } catch {
    return [];
  }
}

/**
 * Load admin orders from website_orders (newest first), merging in
 * local-only orders by order code (cloud wins). Falls back to local
 * orders entirely when Supabase is unconfigured or errors. Never
 * throws. Note: website_orders reads need the admin session (RLS) —
 * signed out, this returns the local fallback with an Arabic error.
 */
export async function loadAdminOrders(): Promise<AdminOrdersLoadResult> {
  const local = readLocalOrders();
  if (!isSupabaseConfigured || !supabase) {
    return {
      orders: local,
      source: local.length ? 'local' : 'empty',
      errorAr: 'Supabase مش متوصّل — الطلبات المعروضة من التخزين المحلي بس.',
    };
  }
  try {
    // CODE-27: paginated — a bare select truncates at 1000 rows and
    // analytics/customers silently under-counted beyond that.
    const client = supabase;
    const read = await fetchAllPaginated<WebsiteOrderSourceRow>((from, to) =>
      client
        .from('website_orders')
        .select('*')
        .order('created_at', { ascending: false })
        .range(from, to),
    );
    if (!read.complete && read.rows.length === 0) {
      throw new Error(read.error?.message ?? 'قراءة الطلبات فشلت');
    }
    const partialWarning = read.complete
      ? undefined
      : `تحذير: قراءة طلبات السحابة جزئية (${read.rows.length} طلب وصل) — الأرقام ممكن تكون ناقصة، جرّب تحديث.`;
    const mapped = read.rows.map(mapWebsiteOrderRow);
    // Worker 3: website_orders has no email_notified column — the
    // truth lives in admin_orders (stamped by /api/notify-admin-order
    // or the cloud sync). Merge it when the table exists; pre-SQL
    // this query errors and the local mirror covers the badge.
    let cloud = mapped;
    try {
      const flagsRead = await fetchAllPaginated<{
        order_code: string | null;
        email_notified: boolean;
      }>((from, to) =>
        client.from('admin_orders').select('order_code, email_notified').range(from, to),
      );
      if (flagsRead.rows.length) {
        const notified = new Map(
          flagsRead.rows
            .filter((f) => f.order_code)
            .map((f) => [f.order_code as string, Boolean(f.email_notified)]),
        );
        cloud = mapped.map((o) =>
          notified.get(o.orderCode) ? { ...o, emailNotified: true } : o,
        );
      }
    } catch {
      // Graceful: badge falls back to the local mirror.
    }
    const cloudCodes = new Set(cloud.map((o) => o.orderCode));
    const localOnly = local.filter((o) => !cloudCodes.has(o.orderCode));
    const orders = [...cloud, ...localOnly].sort((a, b) => {
      const da = parseOrderDate(a.createdAt)?.getTime() ?? 0;
      const db = parseOrderDate(b.createdAt)?.getTime() ?? 0;
      return db - da;
    });
    return {
      orders,
      source: localOnly.length ? 'cloud+local' : cloud.length ? 'cloud' : 'empty',
      errorAr: partialWarning,
    };
  } catch (err) {
    return {
      orders: local,
      source: local.length ? 'local' : 'empty',
      errorAr: `تحميل الطلبات من السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — المعروض من التخزين المحلي.`,
    };
  }
}

// ---------------------------------------------------------------------------
// Customers derived from orders (pure)
// ---------------------------------------------------------------------------

/** Normalize an Egyptian phone for dedupe: +20 1xx… == 01xx… == 1xx… */
export function normalizePhoneKey(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = normalizeDigits(phone).replace(/\D/g, '');
  if (digits.startsWith('0020')) digits = digits.slice(4);
  else if (digits.startsWith('20') && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.length >= 9 ? digits : null;
}

export function customerKey(email: string | null, phone: string | null): string | null {
  const e = email?.trim().toLowerCase();
  if (e) return `email:${e}`;
  const p = normalizePhoneKey(phone);
  return p ? `phone:${p}` : null;
}

/**
 * Rebuild customers from orders, deduping by email first, then phone.
 * totalSpentEgp counts APPROVED orders only. Orders with neither a
 * usable email nor phone are skipped (they cannot be deduped safely).
 * Result sorted by last order, newest first.
 */
export function loadCustomersDerived(orders: AdminOrder[]): AdminCustomer[] {
  const byKey = new Map<string, AdminCustomer>();
  // Oldest first so name/city end up from the most recent order.
  const sorted = [...orders].sort((a, b) => {
    const da = parseOrderDate(a.createdAt)?.getTime() ?? 0;
    const db = parseOrderDate(b.createdAt)?.getTime() ?? 0;
    return da - db;
  });
  const seenOrders = new Set<string>();
  for (const order of sorted) {
    // CODE-22: the same order can arrive twice (cloud + local mirror
    // merge upstream) — count each order_code/id exactly once.
    const orderIdentity = (order.orderCode || order.id || '').trim().toUpperCase();
    if (orderIdentity) {
      if (seenOrders.has(orderIdentity)) continue;
      seenOrders.add(orderIdentity);
    }
    const key = customerKey(order.customerEmail, order.customerPhone);
    if (!key) continue;
    const when = parseOrderDate(order.createdAt);
    const whenIso = when ? when.toISOString() : null;
    let customer = byKey.get(key);
    if (!customer) {
      customer = {
        id: null,
        fullName: order.customerName || '',
        email: order.customerEmail?.trim().toLowerCase() || null,
        phoneWhatsapp: order.customerPhone,
        city: order.governorate,
        status: 'active',
        totalSpentEgp: 0,
        ordersCount: 0,
        approvedOrdersCount: 0,
        storesSlugs: [],
        tags: [],
        notes: null,
        firstOrderAt: whenIso,
        lastOrderAt: whenIso,
      };
      byKey.set(key, customer);
    }
    if (order.customerName) customer.fullName = order.customerName;
    if (!customer.email && order.customerEmail) {
      customer.email = order.customerEmail.trim().toLowerCase();
    }
    if (order.customerPhone) customer.phoneWhatsapp = order.customerPhone;
    if (order.governorate) customer.city = order.governorate;
    customer.ordersCount += 1;
    if (order.status === 'approved') {
      customer.approvedOrdersCount += 1;
      customer.totalSpentEgp += safeFiniteNonNeg(order.amountEgp);
    }
    if (order.storeSlug && !customer.storesSlugs.includes(order.storeSlug)) {
      customer.storesSlugs.push(order.storeSlug);
    }
    if (whenIso) {
      if (!customer.firstOrderAt || whenIso < customer.firstOrderAt) customer.firstOrderAt = whenIso;
      if (!customer.lastOrderAt || whenIso > customer.lastOrderAt) customer.lastOrderAt = whenIso;
    }
  }
  return [...byKey.values()].sort((a, b) =>
    (b.lastOrderAt ?? '').localeCompare(a.lastOrderAt ?? ''),
  );
}

/**
 * Merge derived customers into existing admin_customers rows for sync:
 * derived stats (spend/counts/slugs/dates) win, manual admin fields
 * (status vip/suspended, tags, notes, id) are preserved. Existing
 * customers with no derived match are kept as-is — sync NEVER deletes
 * a customer just because their orders are not in this batch.
 */
export function mergeDerivedCustomers(
  existing: AdminCustomer[],
  derived: AdminCustomer[],
): AdminCustomer[] {
  const merged = new Map<string, AdminCustomer>();
  for (const customer of existing) {
    const key = customerKey(customer.email, customer.phoneWhatsapp) ?? `id:${customer.id}`;
    merged.set(key, { ...customer });
  }
  for (const d of derived) {
    const key = customerKey(d.email, d.phoneWhatsapp);
    if (!key) continue;
    const prev = merged.get(key);
    if (!prev) {
      merged.set(key, { ...d });
      continue;
    }
    merged.set(key, {
      ...d,
      id: prev.id,
      status: prev.status,
      tags: prev.tags,
      notes: prev.notes,
      city: d.city ?? prev.city,
      // A phone-keyed row that later gains an email keeps its identity;
      // the upsert conflict target is email, so prefer whichever email
      // is known (derived first — it is the newest sighting).
      email: d.email ?? prev.email,
    });
  }
  return [...merged.values()];
}

// ---------------------------------------------------------------------------
// Analytics (pure)
// ---------------------------------------------------------------------------

export type AnalyticsRange = '7d' | '30d' | '90d' | 'all';
export const ANALYTICS_RANGES: { id: AnalyticsRange; labelAr: string; days: number | null }[] = [
  { id: '7d', labelAr: 'آخر 7 أيام', days: 7 },
  { id: '30d', labelAr: 'آخر 30 يوم', days: 30 },
  { id: '90d', labelAr: 'آخر 90 يوم', days: 90 },
  { id: 'all', labelAr: 'الكل', days: null },
];

/**
 * Orders inside the range (inclusive of today). Undated orders are
 * included only in 'all' — putting them in a dated range would
 * invent a date for them.
 */
export function filterOrdersByRange(
  orders: AdminOrder[],
  range: AnalyticsRange,
  now: Date = new Date(),
): AdminOrder[] {
  if (range === 'all') return [...orders];
  const days = ANALYTICS_RANGES.find((r) => r.id === range)?.days ?? 30;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return orders.filter((order) => {
    const d = parseOrderDate(order.createdAt);
    return d !== null && d >= start && d <= end;
  });
}

export interface TimelineBucket {
  /** ISO date (yyyy-mm-dd) of the bucket start, local time. */
  label: string;
  orders: number;
  approvedRevenueEgp: number;
  pendingRevenueEgp: number;
}

function bucketLabel(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Timeline buckets for the range: daily for 7d/30d, weekly for 90d,
 * monthly for 'all' (from the earliest dated order to now; a single
 * current-month bucket when there are no dated orders). Empty
 * buckets are included so charts have no gaps.
 */
export function timelineBuckets(
  orders: AdminOrder[],
  range: AnalyticsRange,
  now: Date = new Date(),
): TimelineBucket[] {
  const dated = orders
    .map((order) => ({ order, date: parseOrderDate(order.createdAt) }))
    .filter((x): x is { order: AdminOrder; date: Date } => x.date !== null);

  const starts: Date[] = [];
  const keyOf = (d: Date): string => {
    if (range === 'all') return bucketLabel(new Date(d.getFullYear(), d.getMonth(), 1));
    if (range === '90d') {
      const monday = new Date(d);
      monday.setHours(0, 0, 0, 0);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      return bucketLabel(monday);
    }
    return bucketLabel(d);
  };

  if (range === 'all') {
    const earliest = dated.length
      ? new Date(Math.min(...dated.map((x) => x.date.getTime())))
      : now;
    const cursor = new Date(earliest.getFullYear(), earliest.getMonth(), 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 1);
    while (cursor <= last) {
      starts.push(new Date(cursor));
      cursor.setMonth(cursor.getMonth() + 1);
    }
  } else {
    const days = ANALYTICS_RANGES.find((r) => r.id === range)?.days ?? 30;
    const step = range === '90d' ? 7 : 1;
    const cursor = new Date(now);
    cursor.setHours(0, 0, 0, 0);
    cursor.setDate(cursor.getDate() - (days - 1));
    if (range === '90d') cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
    const end = new Date(now);
    end.setHours(0, 0, 0, 0);
    while (cursor <= end) {
      starts.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + step);
    }
  }

  const buckets = new Map<string, TimelineBucket>();
  for (const start of starts) {
    const label = keyOf(start);
    if (!buckets.has(label)) {
      buckets.set(label, { label, orders: 0, approvedRevenueEgp: 0, pendingRevenueEgp: 0 });
    }
  }
  const inRange = new Set(filterOrdersByRange(orders, range, now).map((o) => o.orderCode));
  for (const { order, date } of dated) {
    if (range !== 'all' && !inRange.has(order.orderCode)) continue;
    const bucket = buckets.get(keyOf(date));
    if (!bucket) continue;
    bucket.orders += 1;
    if (order.status === 'approved') bucket.approvedRevenueEgp += safeFiniteNonNeg(order.amountEgp);
    if (order.status === 'pending') bucket.pendingRevenueEgp += safeFiniteNonNeg(order.amountEgp);
  }
  return [...buckets.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export interface BreakdownEntry {
  key: string;
  orders: number;
  approvedOrders: number;
  approvedRevenueEgp: number;
  /** Share of approved revenue, 0..1 (0 when there is no revenue). */
  revenueShare: number;
}

function breakdown(
  orders: AdminOrder[],
  keyOf: (order: AdminOrder) => string,
): BreakdownEntry[] {
  const map = new Map<string, BreakdownEntry>();
  let totalRevenue = 0;
  for (const order of orders) {
    const key = keyOf(order);
    let entry = map.get(key);
    if (!entry) {
      entry = { key, orders: 0, approvedOrders: 0, approvedRevenueEgp: 0, revenueShare: 0 };
      map.set(key, entry);
    }
    entry.orders += 1;
    if (order.status === 'approved') {
      entry.approvedOrders += 1;
      entry.approvedRevenueEgp += safeFiniteNonNeg(order.amountEgp);
      totalRevenue += safeFiniteNonNeg(order.amountEgp);
    }
  }
  const entries = [...map.values()];
  for (const entry of entries) {
    entry.revenueShare = totalRevenue > 0 ? entry.approvedRevenueEgp / totalRevenue : 0;
  }
  return entries.sort(
    (a, b) => b.approvedRevenueEgp - a.approvedRevenueEgp || b.orders - a.orders,
  );
}

export interface AdminAnalytics {
  range: AnalyticsRange;
  totalOrders: number;
  pendingOrders: number;
  approvedOrders: number;
  rejectedOrders: number;
  archivedOrders: number;
  /** Sum of approved amounts — the only "real" revenue. */
  revenueApprovedEgp: number;
  /** Sum of pending amounts — pipeline, not revenue yet. */
  pendingRevenueEgp: number;
  /** Approved revenue / approved orders (0 when none approved). */
  averageOrderValueEgp: number;
  /** Approved / (approved + rejected) — decided orders only, 0..1. */
  closeRate: number;
  /** Approved / total orders, 0..1. */
  conversionRate: number;
  uniqueCustomers: number;
  timeline: TimelineBucket[];
  topTemplates: BreakdownEntry[];
  planBreakdown: BreakdownEntry[];
  paymentSplit: BreakdownEntry[];
}

/** Full analytics over a range. Pure; pass `now` in tests. */
export function computeAnalytics(
  orders: AdminOrder[],
  range: AnalyticsRange = 'all',
  now: Date = new Date(),
  topTemplatesLimit = 5,
): AdminAnalytics {
  const scoped = filterOrdersByRange(orders, range, now);
  const byStatus = { pending: 0, approved: 0, rejected: 0, archived: 0 };
  let revenueApprovedEgp = 0;
  let pendingRevenueEgp = 0;
  const customers = new Set<string>();
  for (const order of scoped) {
    byStatus[order.status] += 1;
    if (order.status === 'approved') revenueApprovedEgp += safeFiniteNonNeg(order.amountEgp);
    if (order.status === 'pending') pendingRevenueEgp += safeFiniteNonNeg(order.amountEgp);
    const key = customerKey(order.customerEmail, order.customerPhone);
    if (key) customers.add(key);
  }
  const decided = byStatus.approved + byStatus.rejected;
  return {
    range,
    totalOrders: scoped.length,
    pendingOrders: byStatus.pending,
    approvedOrders: byStatus.approved,
    rejectedOrders: byStatus.rejected,
    archivedOrders: byStatus.archived,
    revenueApprovedEgp,
    pendingRevenueEgp,
    averageOrderValueEgp:
      byStatus.approved > 0 ? revenueApprovedEgp / byStatus.approved : 0,
    closeRate: decided > 0 ? byStatus.approved / decided : 0,
    conversionRate: scoped.length > 0 ? byStatus.approved / scoped.length : 0,
    uniqueCustomers: customers.size,
    timeline: timelineBuckets(scoped, range, now),
    topTemplates: breakdown(
      scoped,
      (o) => o.templateName || o.templateSlug || 'unknown',
    ).slice(0, topTemplatesLimit),
    planBreakdown: breakdown(scoped, (o) => o.planId ?? 'unknown'),
    paymentSplit: breakdown(scoped, (o) => o.paymentMethod ?? 'unknown'),
  };
}

// Re-exported for callers that only import adminData.
export type { AdminPlanId };

// ---------------------------------------------------------------------------
// CSV (pure, UTF-8 BOM so Excel renders Arabic correctly)
// ---------------------------------------------------------------------------

export const CSV_BOM = '\uFEFF';

function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Spreadsheet formula-injection guard: a customer name starting
  // with =/+/-/@ must not execute as a formula when opened in Excel.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Build a CSV string with UTF-8 BOM + CRLF line endings. */
export function buildCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][],
): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  return CSV_BOM + lines.join('\r\n') + '\r\n';
}

const STATUS_LABELS_AR: Record<AdminOrder['status'], string> = {
  pending: 'قيد المراجعة',
  approved: 'معتمد',
  rejected: 'مرفوض',
  archived: 'مؤرشف',
};

const PAYMENT_LABELS_AR: Record<AdminPaymentMethod, string> = {
  vodafone_cash: 'فودافون كاش',
  instapay: 'إنستاباي',
  other: 'أخرى',
};

export function buildOrdersCsv(orders: AdminOrder[]): string {
  return buildCsv(
    [
      'رقم الطلب',
      'التاريخ',
      'العميل',
      'الإيميل',
      'رقم الواتساب',
      'المحافظة',
      'المتجر',
      'رابط المتجر',
      'الباقة',
      'القالب',
      'المبلغ (ج.م)',
      'المبلغ قبل الخصم (ج.م)',
      'الخصم %',
      'طريقة الدفع',
      'الحالة',
      'ملاحظات الأدمن',
    ],
    orders.map((o) => [
      o.orderCode,
      parseOrderDate(o.createdAt)?.toISOString() ?? o.createdAt,
      o.customerName,
      o.customerEmail,
      o.customerPhone,
      o.governorate,
      o.storeName,
      o.storeSlug,
      o.planId,
      o.templateName || o.templateSlug,
      o.amountEgp,
      o.originalAmountEgp,
      o.discountPct,
      o.paymentMethod ? PAYMENT_LABELS_AR[o.paymentMethod] : null,
      STATUS_LABELS_AR[o.status],
      o.adminNotes,
    ]),
  );
}

export function buildCustomersCsv(customers: AdminCustomer[]): string {
  return buildCsv(
    [
      'العميل',
      'الإيميل',
      'رقم الواتساب',
      'المدينة/المحافظة',
      'الحالة',
      'إجمالي المدفوع (ج.م)',
      'عدد الطلبات',
      'طلبات معتمدة',
      'المتاجر',
      'أول طلب',
      'آخر طلب',
      'وسوم',
      'ملاحظات',
    ],
    customers.map((c) => [
      c.fullName,
      c.email,
      c.phoneWhatsapp,
      c.city,
      c.status,
      c.totalSpentEgp,
      c.ordersCount,
      c.approvedOrdersCount,
      c.storesSlugs.join(' | '),
      c.firstOrderAt,
      c.lastOrderAt,
      c.tags.join(' | '),
      c.notes,
    ]),
  );
}
