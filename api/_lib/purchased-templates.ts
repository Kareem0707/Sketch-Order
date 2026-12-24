// Sketch Order — purchased_templates (M5, 2026-12-13).
//
// user_profiles.purchased_templates (jsonb array, added by
// supabase/master-cloud-sync.sql) records every template a customer
// bought: appended on POST /api/orders/submit (status 'pending')
// and again on admin approve (status 'approved'), deduped by
// orderCode — the approve append UPDATES the pending entry in
// place (earliest purchasedAt kept), never duplicates it.
// /api/user/sync returns the deduped list (cloud entries reconciled
// with the owner's orders) and the frontend renders it cloud-only.
//
// Entry shape (exact keys):
//   { orderCode, storeSlug, storeName, templateSlug, planId,
//     status, purchasedAt }
import {
  dbError,
  formatDbError,
  isSchemaError,
  str,
  supabaseRest,
  type SupabaseConfig,
} from './server.ts';

export interface PurchasedTemplate {
  orderCode: string;
  storeSlug: string;
  storeName: string;
  templateSlug: string;
  planId: string;
  status: string;
  purchasedAt: string;
}

type Row = Record<string, unknown>;

/** Dedupe key: order code wins; slug+template is the fallback. */
export function purchasedTemplateKey(entry: PurchasedTemplate): string {
  const code = entry.orderCode.trim().toUpperCase();
  if (code) return `code:${code}`;
  return `slug:${entry.storeSlug.trim().toLowerCase()}|${entry.templateSlug.trim().toLowerCase()}`;
}

/** Sanitize one untrusted entry; null when it identifies nothing. */
export function sanitizePurchasedTemplate(value: unknown): PurchasedTemplate | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Row;
  const entry: PurchasedTemplate = {
    orderCode: str(row.orderCode ?? row.order_code, 40).toUpperCase(),
    storeSlug: str(row.storeSlug ?? row.store_slug ?? row.slug ?? row.subdomain, 80).toLowerCase(),
    storeName: str(row.storeName ?? row.store_name ?? row.brandName, 120),
    templateSlug: str(row.templateSlug ?? row.template_slug ?? row.templateId ?? row.template_id, 80),
    planId: str(row.planId ?? row.plan_id ?? row.plan ?? row.selected_plan, 40),
    status: str(row.status, 40).toLowerCase() || 'pending',
    purchasedAt: str(row.purchasedAt ?? row.purchased_at ?? row.createdAt, 60),
  };
  if (!entry.orderCode && !entry.storeSlug) return null;
  if (!entry.purchasedAt || Number.isNaN(Date.parse(entry.purchasedAt))) {
    entry.purchasedAt = new Date(0).toISOString();
  }
  return entry;
}

/**
 * Merge `incoming` over `existing`, deduped by orderCode. A later
 * entry for the same order updates status/names/plan but keeps the
 * EARLIEST purchasedAt (the purchase moment, not the approve one).
 * Result sorted newest purchase first.
 */
export function mergePurchasedTemplates(
  existing: unknown,
  incoming: readonly unknown[],
): PurchasedTemplate[] {
  const byKey = new Map<string, PurchasedTemplate>();
  const absorb = (value: unknown) => {
    const entry = sanitizePurchasedTemplate(value);
    if (!entry) return;
    const key = purchasedTemplateKey(entry);
    const prior = byKey.get(key);
    if (!prior) {
      byKey.set(key, entry);
      return;
    }
    byKey.set(key, {
      orderCode: entry.orderCode || prior.orderCode,
      storeSlug: entry.storeSlug || prior.storeSlug,
      storeName: entry.storeName || prior.storeName,
      templateSlug: entry.templateSlug || prior.templateSlug,
      planId: entry.planId || prior.planId,
      status: entry.status || prior.status,
      purchasedAt:
        Date.parse(prior.purchasedAt) <= Date.parse(entry.purchasedAt)
          ? prior.purchasedAt
          : entry.purchasedAt,
    });
  };
  if (Array.isArray(existing)) for (const item of existing) absorb(item);
  for (const item of incoming) absorb(item);
  return [...byKey.values()].sort((a, b) =>
    b.purchasedAt.localeCompare(a.purchasedAt),
  );
}

export interface AppendPurchasedResult {
  ok: boolean;
  /** True when user_profiles.purchased_templates is not migrated yet. */
  schemaMissing: boolean;
  warningAr: string;
  entries: PurchasedTemplate[];
}

/**
 * Append/update one entry on user_profiles.purchased_templates for
 * `email` (read-merge-upsert + readback). Creates the profile row
 * when absent. Never throws; failure is an exact warning — the
 * order/approval that triggered it already landed.
 */
export async function appendPurchasedTemplate(
  cfg: SupabaseConfig,
  email: string,
  entry: PurchasedTemplate,
): Promise<AppendPurchasedResult> {
  const normalizedEmail = email.trim().toLowerCase();
  const clean = sanitizePurchasedTemplate(entry);
  if (!normalizedEmail || !clean) {
    return { ok: false, schemaMissing: false, warningAr: '', entries: [] };
  }
  const read = await supabaseRest(
    cfg,
    `user_profiles?email=eq.${encodeURIComponent(normalizedEmail)}&select=email,purchased_templates&limit=1`,
    {},
    8000,
  );
  if (!read.ok) {
    const schemaMissing = isSchemaError(read);
    return {
      ok: false,
      schemaMissing,
      warningAr: schemaMissing
        ? 'عمود purchased_templates لسه مش في قاعدة البيانات — شغّل supabase/master-cloud-sync.sql عشان القوالب المشتراة تتسجل على ملف العميل.'
        : (console.error(`[purchased-templates] read ${formatDbError(dbError('purchased_templates_read', read))}`),
          'تسجيل القالب المشترى على ملف العميل فشل — الطلب الأساسي محفوظ.'),
      entries: [],
    };
  }
  const rows = Array.isArray(read.data) ? (read.data as Row[]) : [];
  const merged = mergePurchasedTemplates(rows[0]?.purchased_templates, [clean]);
  const upsert = await supabaseRest(cfg, 'user_profiles?on_conflict=email', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ email: normalizedEmail, purchased_templates: merged }),
  }, 8000);
  if (!upsert.ok) {
    const schemaMissing = isSchemaError(upsert);
    return {
      ok: false,
      schemaMissing,
      warningAr: schemaMissing
        ? 'عمود purchased_templates لسه مش في قاعدة البيانات — شغّل supabase/master-cloud-sync.sql عشان القوالب المشتراة تتسجل على ملف العميل.'
        : (console.error(`[purchased-templates] upsert ${formatDbError(dbError('purchased_templates_upsert', upsert))}`),
          'تسجيل القالب المشترى على ملف العميل فشل — الطلب الأساسي محفوظ.'),
      entries: merged,
    };
  }
  // Readback: our order must be in the stored list.
  const verify = await supabaseRest(
    cfg,
    `user_profiles?email=eq.${encodeURIComponent(normalizedEmail)}&select=purchased_templates&limit=1`,
    {},
    8000,
  );
  const verifyRows = verify.ok && Array.isArray(verify.data) ? (verify.data as Row[]) : [];
  const stored = mergePurchasedTemplates(verifyRows[0]?.purchased_templates, []);
  const key = purchasedTemplateKey(clean);
  const landed = stored.some((item) => purchasedTemplateKey(item) === key);
  return {
    ok: landed,
    schemaMissing: false,
    warningAr: landed
      ? ''
      : 'تسجيل القالب المشترى ما اتأكدش بالقراءة الراجعة من ملف العميل — الطلب الأساسي محفوظ.',
    entries: landed ? stored : merged,
  };
}

/** Load the stored purchased_templates for an email (sync hydration). */
export async function loadPurchasedTemplates(
  cfg: SupabaseConfig,
  email: string,
): Promise<{ entries: PurchasedTemplate[]; schemaMissing: boolean }> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return { entries: [], schemaMissing: false };
  const escaped = normalizedEmail.replace(/[%_\\]/g, (c) => `\\${c}`);
  const paths = [
    `user_profiles?email=eq.${encodeURIComponent(normalizedEmail)}&select=purchased_templates&limit=1`,
    `user_profiles?email=ilike.${encodeURIComponent(escaped)}&select=purchased_templates&limit=1`,
  ];
  let schemaMissing = false;
  for (const path of paths) {
    const res = await supabaseRest(cfg, path, {}, 8000);
    if (!res.ok) {
      if (isSchemaError(res)) schemaMissing = true;
      continue;
    }
    const rows = Array.isArray(res.data) ? (res.data as Row[]) : [];
    if (rows.length) {
      return {
        entries: mergePurchasedTemplates(rows[0]?.purchased_templates, []),
        schemaMissing: false,
      };
    }
  }
  return { entries: [], schemaMissing };
}
