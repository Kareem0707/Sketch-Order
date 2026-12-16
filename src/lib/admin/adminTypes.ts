// Sketch Order — Admin OS Stage A types (2026-12-13, Worker 1 M2+M3).
//
// Two layers, deliberately:
//   * *Row interfaces — snake_case, exactly as PostgREST returns them
//     from the admin_* tables in supabase/admin-schema.sql.
//   * Domain types (AdminOrder, AdminCustomer, ...) — camelCase shapes
//     the admin UI and the pure analytics helpers work with. Mappers in
//     adminData.ts / cloudSyncEngine.ts convert between the two.
//
// Plan ids: the admin schema uses economy/pro/custom_3d, while the
// existing order flow (website_orders.selected_plan, PricingPackages)
// uses standard/pro/custom. PLAN_ID_MAP / LEGACY_PLAN_ID_MAP convert;
// never mix the two vocabularies in one field.

// ---------------------------------------------------------------------------
// Enums / unions
// ---------------------------------------------------------------------------

/** admin_pricing_plans.id / admin_orders.plan_id vocabulary. */
export type AdminPlanId = 'economy' | 'pro' | 'custom_3d';
/** Existing flow vocabulary (website_orders.selected_plan). */
export type LegacyPlanId = 'standard' | 'pro' | 'custom';

export const PLAN_ID_MAP: Record<LegacyPlanId, AdminPlanId> = {
  standard: 'economy',
  pro: 'pro',
  custom: 'custom_3d',
};

export const LEGACY_PLAN_ID_MAP: Record<AdminPlanId, LegacyPlanId> = {
  economy: 'standard',
  pro: 'pro',
  custom_3d: 'custom',
};

/** Normalize any plan string (either vocabulary) to AdminPlanId. */
export function toAdminPlanId(plan: string | null | undefined): AdminPlanId | null {
  if (!plan) return null;
  if (plan === 'economy' || plan === 'pro' || plan === 'custom_3d') return plan;
  if (plan === 'standard' || plan === 'custom') return PLAN_ID_MAP[plan];
  return null;
}

export type AdminOrderStatus = 'pending' | 'approved' | 'rejected' | 'archived';
export type AdminPaymentMethod = 'vodafone_cash' | 'instapay' | 'other';
export type AdminCustomerStatus = 'active' | 'vip' | 'suspended';
export type AdminBackupTrigger =
  | 'manual'
  | 'auto'
  | 'pre_sync'
  | 'pre_restore'
  // Module 5 zero-data-loss: automatic snapshot taken on the first
  // boot after BUILD_VERSION changes (lib/dataLossGuards.ts). The
  // admin_backups.trigger_type check constraint predates it, so the
  // cloud row stores 'auto' while the snapshot JSON keeps this value.
  | 'auto_upgrade_guard';

/** website_orders.status vocabulary (existing flow). */
export type WebsiteOrderStatus =
  | 'pending_review'
  | 'approved_building'
  | 'deployed_live'
  | 'cancelled'
  | 'rejected'
  | 'archived';

/** Map a website_orders status onto the admin status vocabulary. */
export function toAdminOrderStatus(status: string | null | undefined): AdminOrderStatus {
  switch (status) {
    case 'approved_building':
    case 'deployed_live':
    case 'approved':
      return 'approved';
    case 'cancelled':
    case 'rejected':
      return 'rejected';
    case 'archived':
      return 'archived';
    case 'pending_review':
    case 'pending':
    default:
      return 'pending';
  }
}

/** The 8 admin_* tables created by supabase/admin-schema.sql. */
export const ADMIN_TABLES = [
  'admin_orders',
  'admin_customers',
  'admin_pricing_plans',
  'admin_promo_codes',
  'admin_template_overrides',
  'admin_backups',
  'admin_audit_logs',
  'admin_settings',
] as const;
export type AdminTableName = (typeof ADMIN_TABLES)[number];

/** Arabic display label per admin table (health UI / sync errors). */
export const ADMIN_TABLE_LABELS_AR: Record<AdminTableName, string> = {
  admin_orders: 'طلبات الأدمن',
  admin_customers: 'العملاء',
  admin_pricing_plans: 'باقات الأسعار',
  admin_promo_codes: 'أكواد الخصم',
  admin_template_overrides: 'تعديلات القوالب',
  admin_backups: 'النسخ الاحتياطية',
  admin_audit_logs: 'سجل النشاط',
  admin_settings: 'إعدادات الأدمن',
};

// ---------------------------------------------------------------------------
// Row shapes (snake_case — supabase/admin-schema.sql, verbatim columns)
// ---------------------------------------------------------------------------

export interface AdminOrderRow {
  id: string;
  order_code: string | null;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  store_name: string | null;
  store_slug: string | null;
  plan_id: string | null;
  template_slug: string | null;
  amount_egp: number | null;
  original_amount_egp: number | null;
  discount_pct: number | null;
  payment_method: AdminPaymentMethod | null;
  receipt_url: string | null;
  status: AdminOrderStatus;
  admin_notes: string | null;
  email_notified: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminCustomerRow {
  id: string;
  full_name: string | null;
  email: string | null;
  phone_whatsapp: string | null;
  city: string | null;
  status: AdminCustomerStatus;
  total_spent_egp: number;
  orders_count: number;
  stores_slugs: string[];
  tags: string[];
  notes: string | null;
  first_order_at: string | null;
  last_order_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminPricingPlanRow {
  id: AdminPlanId;
  name_ar: string;
  name_en: string;
  subtitle_ar: string | null;
  badge_ar: string | null;
  current_price_egp: number | null;
  compare_at_price_egp: number | null;
  discount_pct: number | null;
  show_discount_badge: boolean;
  is_custom_price: boolean;
  custom_price_label_ar: string | null;
  shimmer_enabled: boolean;
  cta_text_ar: string | null;
  features_json: string[];
  highlight_pills_json: string[];
  note_ar: string | null;
  sort_order: number;
  is_active: boolean;
  updated_at: string;
}

export interface AdminPromoCodeRow {
  id: string;
  code: string;
  discount_pct: number;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminTemplateOverrideRow {
  template_slug: string;
  display_order: number | null;
  is_visible: boolean;
  is_featured: boolean;
  // NO custom_name_ar — template names stay English one-word (2026-12-12).
  custom_niche_ar: string | null;
  layout_config: Record<string, unknown> | null;
  updated_by: string | null;
  updated_at: string;
}

export interface AdminBackupRow {
  id: string;
  label: string | null;
  trigger_type: AdminBackupTrigger;
  size_bytes: number | null;
  tables_summary: Record<string, unknown> | null;
  snapshot_data: Record<string, unknown> | null;
  created_by: string | null;
  created_at: string;
}

export interface AdminAuditLogRow {
  id: string;
  actor_email: string | null;
  action_type: string;
  entity_type: string | null;
  entity_id: string | null;
  summary_ar: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface AdminSettingRow {
  key: string;
  value: unknown;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Domain shapes (camelCase — admin UI + analytics + sync)
// ---------------------------------------------------------------------------

export interface AdminOrder {
  /** Row uuid when known; for local-only orders the display id. */
  id: string;
  /** Client-facing order number (SK-XXXXXX) — the sync upsert key. */
  orderCode: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  storeName: string | null;
  storeSlug: string | null;
  planId: AdminPlanId | null;
  /** English plan label as recorded on the order, when known. */
  planName: string | null;
  templateSlug: string | null;
  /** English one-word template display name, when known. */
  templateName: string | null;
  /** Null for custom-price orders with no numeric amount yet. */
  amountEgp: number | null;
  originalAmountEgp: number | null;
  discountPct: number | null;
  paymentMethod: AdminPaymentMethod | null;
  /** Receipt storage path (receipts bucket) or URL, as recorded. */
  receiptUrl: string | null;
  status: AdminOrderStatus;
  /** Original website_orders status, preserved for the existing flow. */
  sourceStatus: WebsiteOrderStatus | null;
  adminNotes: string | null;
  emailNotified: boolean;
  governorate: string | null;
  transactionRef: string | null;
  /** ISO timestamp when the source provides one (local orders may not). */
  createdAt: string;
  updatedAt: string | null;
  source: 'website_orders' | 'admin_orders' | 'local';
}

export interface AdminCustomer {
  id: string | null;
  fullName: string;
  email: string | null;
  phoneWhatsapp: string | null;
  city: string | null;
  status: AdminCustomerStatus;
  /** Sum of APPROVED order amounts only. */
  totalSpentEgp: number;
  ordersCount: number;
  approvedOrdersCount: number;
  storesSlugs: string[];
  tags: string[];
  notes: string | null;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
}

export interface AdminPricingPlan {
  id: AdminPlanId;
  nameAr: string;
  nameEn: string;
  subtitleAr: string | null;
  badgeAr: string | null;
  currentPriceEgp: number | null;
  compareAtPriceEgp: number | null;
  discountPct: number | null;
  showDiscountBadge: boolean;
  isCustomPrice: boolean;
  customPriceLabelAr: string | null;
  shimmerEnabled: boolean;
  ctaTextAr: string | null;
  features: string[];
  highlightPills: string[];
  noteAr: string | null;
  sortOrder: number;
  isActive: boolean;
  updatedAt: string | null;
}

export interface AdminPromoCode {
  id: string | null;
  code: string;
  discountPct: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminTemplateOverride {
  templateSlug: string;
  displayOrder: number | null;
  isVisible: boolean;
  isFeatured: boolean;
  customNicheAr: string | null;
  layoutConfig: Record<string, unknown> | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface AdminBackup {
  id: string | null;
  label: string | null;
  triggerType: AdminBackupTrigger;
  sizeBytes: number | null;
  tablesSummary: Record<string, unknown> | null;
  createdBy: string | null;
  createdAt: string | null;
}

export interface AdminAuditLog {
  id: string | null;
  actorEmail: string | null;
  actionType: string;
  entityType: string | null;
  entityId: string | null;
  summaryAr: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string | null;
}

// ---------------------------------------------------------------------------
// Sync domain types (cloudSyncEngine)
// ---------------------------------------------------------------------------

/** The 7 sync domains, in run order. */
export const SYNC_DOMAINS = [
  'orders',
  'stores',
  'customers',
  'pricing',
  'template_overrides',
  'settings',
  'audit_backups',
] as const;
export type SyncDomain = (typeof SYNC_DOMAINS)[number];

export const SYNC_DOMAIN_LABELS_AR: Record<SyncDomain, string> = {
  orders: 'الطلبات',
  stores: 'المتاجر',
  customers: 'العملاء',
  pricing: 'باقات الأسعار',
  template_overrides: 'تعديلات القوالب',
  settings: 'الإعدادات',
  audit_backups: 'سجل النشاط والنسخ الاحتياطية',
};

export type SyncDomainStatus = 'running' | 'ok' | 'skipped' | 'error';

export interface SyncProgressEvent {
  domain: SyncDomain;
  status: SyncDomainStatus;
  /** Rows read/written for this domain (0 while running). */
  count: number;
  /** Arabic, user-actionable error when status is skipped/error. */
  errorAr?: string;
  latencyMs?: number;
}

export interface SyncDomainResult {
  domain: SyncDomain;
  status: Exclude<SyncDomainStatus, 'running'>;
  count: number;
  errorAr?: string;
  latencyMs: number;
  /** Extra per-domain detail (e.g. { auditLogs: 12, backups: 3 }). */
  detail?: Record<string, number | string>;
}

export interface CloudSyncResult {
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  domains: SyncDomainResult[];
  /** True when every domain finished ok (skipped counts as not ok). */
  ok: boolean;
  /** True when at least one domain synced ok. */
  partial: boolean;
}

/** A mutation queued while offline; flushed on the `online` event. */
export interface QueuedMutation {
  id: string;
  table: AdminTableName;
  op: 'upsert' | 'insert' | 'update' | 'delete';
  /** Row payload for upsert/insert/update. */
  payload?: Record<string, unknown>;
  /** Conflict target for upsert (e.g. 'order_code'). */
  onConflict?: string;
  /** Equality match for update/delete (column -> value). */
  match?: Record<string, string>;
  queuedAt: string;
  attempts: number;
  summaryAr?: string;
  /** CODE-26: stable dedupe key — re-queueing the same mutation
   *  replaces the pending copy instead of duplicating it. */
  idempotencyKey?: string;
  /** Exponential-backoff gate (ISO); flush skips until due. */
  nextAttemptAt?: string;
  lastError?: string;
  /** Set when moved to the dead-letter list after max attempts. */
  deadLetterAt?: string;
}

// ---------------------------------------------------------------------------
// PostgREST error classification (shared by schemaHealth + sync engine;
// lives here so the sync engine does not import the ?raw SQL bundle)
// ---------------------------------------------------------------------------

export interface PostgrestLikeError {
  code?: string;
  message?: string;
}

/** True when the error means "the table is not in the database yet". */
export function isMissingTableError(error: PostgrestLikeError | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const message = (error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    message.includes('does not exist') ||
    message.includes('could not find the table') ||
    message.includes('schema cache')
  );
}

/** True when the table exists but this session may not touch it. */
export function isPermissionError(error: PostgrestLikeError | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const message = (error.message ?? '').toLowerCase();
  return code === '42501' || message.includes('permission denied');
}
