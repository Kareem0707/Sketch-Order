// Sketch Order — plan upgrade (economy -> Pro) shared server logic
// (2026-12-15). Used by:
//   POST/GET /api/plan-upgrade/submit   (store owner, JWT-verified)
//   GET/POST /api/admin/plan-upgrades   (platform admin only)
//
// Rules that never bend:
//   - Amount is DERIVED server-side: published Pro price minus
//     published Economy price (admin_pricing_plans; live seed
//     2400 - 1250 = 1150 EGP). A client-sent amount is ignored.
//   - The caller must be the store owner: verified Supabase/Google
//     email === tenant_stores.owner_email. The platform admin is
//     NOT an owner here (admin approves, never submits for a store).
//   - Receipt is required and lands in the PRIVATE order-receipts
//     bucket (plan-upgrades/<UP-CODE>/<file>); storage failure falls
//     back to the compressed data URL on the request row — the
//     receipt is never silently dropped and never public.
//   - One pending request per store (partial unique index in
//     supabase/plan-upgrade-requests.sql + a pre-check here).
//   - Approve flips tenant_stores.plan_tier to 'pro' (atomic RPC
//     approve_plan_upgrade when the SQL has run; sequential
//     service-role fallback otherwise, atomic:false stated).
import {
  dbError,
  formatDbError,
  str,
  supabaseRest,
  supabaseStorageUploadDetailed,
  type RestResult,
  type SupabaseConfig,
} from './server.ts';
import { normalizeSlug } from './normalize.ts';
import { sniffReceiptType } from './upload-validation.ts';
import { appendPurchasedTemplate } from './purchased-templates.ts';

export const UPGRADE_TABLE = 'plan_upgrade_requests';
export const UPGRADE_SQL_HINT =
  'طلبات الترقية لسه بيتم تفعيلها — حاول بعد شوية أو كلّمنا واتساب.';

/** Missing table/column/function — broader than server isSchemaError
 *  (missing column only). */
function isMissingSchema(res: RestResult): boolean {
  const d =
    res.data && typeof res.data === 'object'
      ? (res.data as Record<string, unknown>)
      : {};
  return ['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42703', '42883'].includes(
    str(d.code, 40),
  );
}

// DB-18: NO hardcoded price fallback. Upgrade pricing fails closed
// unless BOTH economy and pro rows are published + active in
// admin_pricing_plans — a stale 1250/2400 guess must never charge.

const MAX_RECEIPT_DATA_URL_CHARS = 3_000_000; // ~2.2MB binary, compressed client-side
const RECEIPT_DATA_URL_RE =
  /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/;
export const UPGRADE_CODE_RE = /^UP-[A-Z0-9]{4,12}$/;

type Row = Record<string, unknown>;

export interface UpgradePricing {
  economyEgp: number;
  proEgp: number;
  /** pro - economy, whole EGP, always > 0 for a valid upgrade. */
  diffEgp: number;
  source: 'published';
}

function priceOrNull(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(str(v, 40).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** Published economy/pro prices -> upgrade difference.
 *  DB-18 fail-closed: null unless BOTH plans are active+published
 *  with sane prices and pro > economy. Callers must refuse. */
export async function upgradePricing(
  cfg: SupabaseConfig,
): Promise<UpgradePricing | null> {
  const res = await supabaseRest(
    cfg,
    'admin_pricing_plans?id=in.(economy,pro)&select=id,current_price_egp,is_active',
    {},
    8000,
  );
  if (!res.ok || !Array.isArray(res.data)) return null;
  let economyEgp: number | null = null;
  let proEgp: number | null = null;
  for (const row of res.data as Row[]) {
    if (row.is_active !== true) continue;
    const price = priceOrNull(row.current_price_egp);
    if (!price || price > 1_000_000) continue;
    if (row.id === 'economy') economyEgp = price;
    if (row.id === 'pro') proEgp = price;
  }
  if (!economyEgp || !proEgp || proEgp <= economyEgp) return null;
  return {
    economyEgp,
    proEgp,
    diffEgp: proEgp - economyEgp,
    source: 'published',
  };
}

export function mintUpgradeCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return `UP-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
}

export function normalizeUpgradeCode(raw: unknown): string {
  const code = str(raw, 40).trim().toUpperCase().replace(/^#/, '');
  return UPGRADE_CODE_RE.test(code) ? code : '';
}

export interface TenantStoreForUpgrade {
  subdomain: string;
  brandName: string;
  ownerName: string;
  ownerPhone: string;
  ownerEmail: string;
  planTier: string;
  status: string;
  templateId: string;
  storeConfig: Row | null;
}

/** Load the store row (service role). null = no such store. */
export async function loadStoreForUpgrade(
  cfg: SupabaseConfig,
  rawSlug: unknown,
): Promise<{ store: TenantStoreForUpgrade | null; schemaMissing: boolean }> {
  const slug = normalizeSlug(str(rawSlug, 300));
  if (!slug) return { store: null, schemaMissing: false };
  const res = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(slug)}&select=subdomain,brand_name,owner_name,owner_phone,owner_email,plan_tier,status,template_id,store_config&limit=1`,
    {},
    10000,
  );
  if (!res.ok) return { store: null, schemaMissing: isMissingSchema(res) };
  const row = Array.isArray(res.data) && res.data.length ? (res.data[0] as Row) : null;
  if (!row) return { store: null, schemaMissing: false };
  return {
    schemaMissing: false,
    store: {
      subdomain: str(row.subdomain, 80),
      brandName: str(row.brand_name, 120),
      ownerName: str(row.owner_name, 120),
      ownerPhone: str(row.owner_phone, 40),
      ownerEmail: str(row.owner_email, 200).trim().toLowerCase(),
      planTier: str(row.plan_tier, 40).toLowerCase(),
      status: str(row.status, 40).toLowerCase(),
      templateId: str(row.template_id, 80),
      storeConfig:
        row.store_config && typeof row.store_config === 'object'
          ? (row.store_config as Row)
          : null,
    },
  };
}

/** True when the store is already Pro/Custom (nothing to upgrade). */
export const isAlreadyPro = (planTier: string): boolean =>
  planTier === 'pro' || planTier === 'custom' || planTier === 'custom_3d';

export interface UpgradeRequestView {
  requestCode: string;
  storeSlug: string;
  storeName: string;
  ownerEmail: string;
  ownerName: string;
  ownerPhone: string;
  fromPlan: string;
  toPlan: string;
  amountEgp: number | null;
  economyPriceEgp: number | null;
  proPriceEgp: number | null;
  paymentMethod: string;
  transactionRef: string | null;
  /** Private-bucket path; null when the receipt is an inline data URL. */
  receiptPath: string | null;
  receiptInline: boolean;
  receiptName: string | null;
  status: string;
  rejectionReason: string | null;
  createdAt: string;
  decidedAt: string | null;
}

/** Row -> API view. Inline data-URL receipts never ride the list. */
export function upgradeRequestView(row: Row): UpgradeRequestView {
  const receiptUrl = str(row.receipt_url, 100_000);
  const inline = receiptUrl.startsWith('data:');
  return {
    requestCode: str(row.request_code, 40).toUpperCase(),
    storeSlug: str(row.store_subdomain, 80),
    storeName: str(row.store_name, 120),
    ownerEmail: str(row.owner_email, 200),
    ownerName: str(row.owner_name, 120),
    ownerPhone: str(row.owner_phone, 40),
    fromPlan: str(row.from_plan, 40) || 'standard',
    toPlan: str(row.to_plan, 40) || 'pro',
    amountEgp: priceOrNull(row.amount_egp),
    economyPriceEgp: priceOrNull(row.economy_price_egp),
    proPriceEgp: priceOrNull(row.pro_price_egp),
    paymentMethod: str(row.payment_method, 40),
    transactionRef: str(row.transaction_ref, 120) || null,
    receiptPath: inline ? null : receiptUrl || null,
    receiptInline: inline,
    receiptName: str(row.receipt_name, 160) || null,
    status: str(row.status, 40) || 'pending',
    rejectionReason: str(row.rejection_reason, 500) || null,
    createdAt: str(row.created_at, 60),
    decidedAt: str(row.decided_at, 60) || null,
  };
}

/** Latest request for a store (any status), or null. */
export async function latestUpgradeForStore(
  cfg: SupabaseConfig,
  slug: string,
): Promise<{ view: UpgradeRequestView | null; tableMissing: boolean }> {
  const res = await supabaseRest(
    cfg,
    `${UPGRADE_TABLE}?store_subdomain=eq.${encodeURIComponent(slug)}&select=*&order=created_at.desc&limit=1`,
    {},
    10000,
  );
  if (!res.ok) return { view: null, tableMissing: isMissingSchema(res) };
  const row = Array.isArray(res.data) && res.data.length ? (res.data[0] as Row) : null;
  return { view: row ? upgradeRequestView(row) : null, tableMissing: false };
}

export interface ReceiptValidation {
  ok: boolean;
  errorAr: string;
  dataUrl: string;
  name: string;
}

/** Receipt data-URL gate — same contract as orders/submit. */
export function validateUpgradeReceipt(body: Row): ReceiptValidation {
  const dataUrl = str(
    body.receiptDataUrl ?? body.receiptImageUrl ?? body.receipt_data_url,
    MAX_RECEIPT_DATA_URL_CHARS + 1,
  );
  const name = str(body.receiptName ?? body.receiptImageName ?? body.receipt_name, 160);
  if (!dataUrl) {
    return { ok: false, errorAr: 'إيصال التحويل مطلوب لإتمام طلب الترقية.', dataUrl, name };
  }
  if (dataUrl.length > MAX_RECEIPT_DATA_URL_CHARS) {
    return { ok: false, errorAr: 'صورة الإيصال كبيرة — اضغطها وحاول تاني.', dataUrl, name };
  }
  const match = RECEIPT_DATA_URL_RE.exec(dataUrl);
  if (!match) {
    return {
      ok: false,
      errorAr: 'الإيصال لازم يكون صورة أو ملف PDF.',
      dataUrl,
      name,
    };
  }
  // Magic bytes decide (Pass B): client receipts arrive as WebP
  // (RIFF/WEBP) — accept by sniffed type, refuse a declared type
  // the bytes do not back up. PDF receipts stay PDF.
  const declared = (match[1] ?? '').replace('image/jpg', 'image/jpeg');
  const head = new Uint8Array(
    Buffer.from((match[2] ?? '').slice(0, 64), 'base64'),
  );
  const sniffed = sniffReceiptType(head);
  if (!sniffed || sniffed.mime !== declared) {
    return {
      ok: false,
      errorAr: 'الإيصال لازم يكون صورة WebP أو JPG أو PNG أو ملف PDF سليم.',
      dataUrl,
      name,
    };
  }
  return { ok: true, errorAr: '', dataUrl, name };
}

/**
 * Upload the receipt to the PRIVATE order-receipts bucket.
 * Returns the stored receipt_url value (path, or data-URL fallback
 * with an exact warning — never a dropped receipt).
 */
export async function storeUpgradeReceipt(
  cfg: SupabaseConfig,
  requestCode: string,
  receipt: ReceiptValidation,
): Promise<{ receiptUrl: string; warning?: string }> {
  const match = RECEIPT_DATA_URL_RE.exec(receipt.dataUrl);
  if (!match) return { receiptUrl: receipt.dataUrl };
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : (match[1] ?? 'image/jpeg');
  const ext = mime === 'application/pdf' ? 'pdf' : (mime.split('/')[1] ?? 'jpg');
  const safeName =
    (receipt.name || `receipt.${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) ||
    `receipt.${ext}`;
  const path = `plan-upgrades/${requestCode}/${safeName}`;
  const bytes = new Uint8Array(Buffer.from(match[2] ?? '', 'base64'));
  const upload = await supabaseStorageUploadDetailed(
    cfg,
    'order-receipts',
    path,
    bytes,
    mime,
  );
  if (upload.ok) return { receiptUrl: path };
  return {
    receiptUrl: receipt.dataUrl,
    warning:
      'إيصالك اتحفظ مع طلب الترقية وهيتراجع من الإدارة — مفيش حاجة مطلوبة منك.',
  };
}

export interface ApproveUpgradeOutcome {
  ok: boolean;
  atomic: boolean;
  already: boolean;
  storeSlug: string;
  notFound?: boolean;
  notPending?: boolean;
  tableMissing?: boolean;
  warnings: string[];
}

/**
 * Approve: atomic RPC first (plan-upgrade-requests.sql), sequential
 * fallback pre-SQL-RPC. Idempotent: approving an approved request
 * is a no-op success; the store patch runs before the request
 * patch so a mid-way failure retries cleanly (store already pro +
 * request still pending approves again without double-charging —
 * there is no second payment, only the one reviewed receipt).
 */
export async function approveUpgrade(
  cfg: SupabaseConfig,
  requestCode: string,
): Promise<ApproveUpgradeOutcome> {
  const rpc = await supabaseRest(cfg, 'rpc/approve_plan_upgrade', {
    method: 'POST',
    body: JSON.stringify({ p_request_code: requestCode }),
  });
  if (rpc.ok && rpc.data && typeof rpc.data === 'object') {
    const verdict = rpc.data as Row;
    if (verdict.ok === true) {
      return {
        ok: true,
        atomic: true,
        already: verdict.already === true,
        storeSlug: str(verdict.store_slug, 80),
        warnings: [],
      };
    }
    if (verdict.error === 'not_found') {
      return { ok: false, atomic: true, already: false, storeSlug: '', notFound: true, warnings: [] };
    }
    if (verdict.error === 'not_pending') {
      return { ok: false, atomic: true, already: false, storeSlug: '', notPending: true, warnings: [] };
    }
    if (verdict.error === 'store_not_found') {
      return {
        ok: false, atomic: true, already: false,
        storeSlug: str(verdict.store_slug, 80), warnings: ['المتجر مش موجود.'],
      };
    }
  }

  // Sequential fallback (RPC not migrated yet).
  const warnings: string[] = [];
  const found = await supabaseRest(
    cfg,
    `${UPGRADE_TABLE}?request_code=eq.${encodeURIComponent(requestCode)}&select=*&limit=1`,
  );
  if (!found.ok) {
    return {
      ok: false, atomic: false, already: false, storeSlug: '',
      tableMissing: isMissingSchema(found),
      warnings: [...warnings, (console.error(`[plan-upgrade] lookup ${formatDbError(dbError('plan_upgrade_lookup', found))}`), 'قراءة طلب الترقية فشلت — حاول تاني.')],
    };
  }
  const req = Array.isArray(found.data) && found.data.length ? (found.data[0] as Row) : null;
  if (!req) {
    return { ok: false, atomic: false, already: false, storeSlug: '', notFound: true, warnings };
  }
  const storeSlug = str(req.store_subdomain, 80);
  const status = str(req.status, 40);
  if (status === 'approved') {
    return { ok: true, atomic: false, already: true, storeSlug, warnings };
  }
  if (status !== 'pending') {
    return { ok: false, atomic: false, already: false, storeSlug, notPending: true, warnings };
  }

  const { store } = await loadStoreForUpgrade(cfg, storeSlug);
  if (!store) {
    return { ok: false, atomic: false, already: false, storeSlug, warnings: [...warnings, 'المتجر مش موجود.'] };
  }
  const configPatch =
    store.storeConfig && 'planTier' in store.storeConfig
      ? { store_config: { ...store.storeConfig, planTier: 'pro' } }
      : {};
  const storePatch = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ plan_tier: 'pro', ...configPatch }),
    },
  );
  const patched = storePatch.ok && Array.isArray(storePatch.data) ? storePatch.data : [];
  if (!patched.length) {
    return {
      ok: false, atomic: false, already: false, storeSlug,
      warnings: [...warnings, (console.error(`[plan-upgrade] patch ${formatDbError(dbError('tenant_stores_plan_patch', storePatch))}`), 'تحديث باقة المتجر فشل — حاول الاعتماد تاني.')],
    };
  }
  // Readback: the plan we claim upgraded must read back as pro.
  const { store: after } = await loadStoreForUpgrade(cfg, storeSlug);
  if (!after || after.planTier !== 'pro') {
    return { ok: false, atomic: false, already: false, storeSlug, warnings: [...warnings, 'التحقق بعد الترقية ما أكدش الباقة الاحترافية — حاول الاعتماد تاني.'] };
  }
  const reqPatch = await supabaseRest(
    cfg,
    `${UPGRADE_TABLE}?request_code=eq.${encodeURIComponent(requestCode)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        status: 'approved',
        decided_at: new Date().toISOString(),
        decided_by: 'platform_admin',
        updated_at: new Date().toISOString(),
      }),
    },
  );
  if (!reqPatch.ok) {
    warnings.push('المتجر اترقّى فعلاً بس تحديث حالة الطلب فشل — اضغط اعتماد تاني عشان الحالة تتقفل.');
    return { ok: false, atomic: false, already: false, storeSlug, warnings };
  }
  return { ok: true, atomic: false, already: false, storeSlug, warnings };
}

/**
 * Best-effort: reflect Pro on the customer's purchased_templates
 * entry for this store (مواقعي shows the plan). Finds the original
 * website order for the slug and updates ITS entry in place
 * (deduped by orderCode) — never invents a second purchase.
 */
export async function syncPurchasedPlanPro(
  cfg: SupabaseConfig,
  storeSlug: string,
  ownerEmail: string,
): Promise<string> {
  try {
    const res = await supabaseRest(
      cfg,
      `website_orders?subdomain=eq.${encodeURIComponent(storeSlug)}&select=display_id,brand_name,template_id,created_at&order=created_at.desc&limit=1`,
      {},
      8000,
    );
    const order = res.ok && Array.isArray(res.data) && res.data.length
      ? (res.data[0] as Row)
      : null;
    if (!order || !ownerEmail) return '';
    const appended = await appendPurchasedTemplate(cfg, ownerEmail, {
      orderCode: str(order.display_id, 40),
      storeSlug,
      storeName: str(order.brand_name, 120),
      templateSlug: str(order.template_id, 80),
      planId: 'pro',
      status: 'approved',
      purchasedAt: str(order.created_at, 60) || new Date().toISOString(),
    });
    return appended.ok ? '' : appended.warningAr;
  } catch {
    return '';
  }
}
