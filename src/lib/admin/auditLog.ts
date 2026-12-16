// Sketch Order — Admin OS audit log (Stage A writer, M10 reader).
//
// logAdminAction() records one admin action. GRACEFUL by contract: it
// never throws and never blocks the action it describes. Every entry
// lands in a localStorage mirror first (so the audit module works
// pre-SQL / signed-out and nothing is lost offline), then an insert
// into admin_audit_logs is attempted; a missing table or non-admin
// session just leaves the local copy. Each entry carries a
// client-generated id in metadata._cid so loadAuditLogs() can dedupe
// the local mirror against the cloud rows.
//
// Canonical action types (M10): ORDER_APPROVED, ORDER_REJECTED,
// ORDER_EMAIL_RESENT, PRICING_UPDATED, PROMO_CREATED, PROMO_UPDATED,
// PROMO_DELETED, TEMPLATE_OVERRIDE_PUBLISHED, TEMPLATE_OVERRIDE_RESET,
// CUSTOMER_CREATED, CUSTOMER_UPDATED, BACKUP_CREATED, BACKUP_RESTORED,
// BACKUP_DELETED, CLOUD_SYNC_COMPLETED, SETTINGS_UPDATED,
// PASSWORD_CHANGED, ADMIN_LOGIN.
import { supabase, isSupabaseConfigured } from '../supabase';
import { buildCsv } from './adminData';
import type { AdminAuditLog, AdminAuditLogRow } from './adminTypes';
import { safeLocalSet, safeJsonParse } from '../safe';
import { cairoDateKey, parseOrderTimestamp } from '../cairoTime';

export const AUDIT_STORAGE_KEY = 'sketch_admin_audit_v1';
const AUDIT_LOCAL_CAP = 500;

export interface LogAdminActionResult {
  /** True when the entry was recorded (local mirror and/or cloud). */
  logged: boolean;
  /** True when the admin_audit_logs row persisted. */
  cloud: boolean;
  /** Why the cloud insert did not happen (Arabic), when cloud is false. */
  errorAr?: string;
}

// ---------------------------------------------------------------------------
// Local mirror
// ---------------------------------------------------------------------------

function readLocalAudit(): AdminAuditLog[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = safeJsonParse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is AdminAuditLog =>
        Boolean(e) && typeof e === 'object' && typeof (e as AdminAuditLog).actionType === 'string',
    );
  } catch {
    return [];
  }
}

function writeLocalAudit(entries: AdminAuditLog[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      safeLocalSet(AUDIT_STORAGE_KEY, JSON.stringify(entries.slice(0, AUDIT_LOCAL_CAP)));
    }
  } catch {
    // Quota/private mode: the cloud insert below may still land.
  }
}

/** Best-effort actor email: Supabase session, else the device gate email. */
async function currentActorEmail(): Promise<string | null> {
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user?.email) return data.session.user.email;
    } catch {
      // Fall through to the device email.
    }
  }
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem('sketch_admin_email');
    }
  } catch {
    // Ignore.
  }
  return null;
}

function newClientId(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  } catch {
    // Fall through.
  }
  return `cid-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Record an admin action. Fire-and-forget safe:
 *   void logAdminAction('ORDER_APPROVED', 'order', 'تم اعتماد طلب SK-…', { orderCode }, orderCode);
 *
 * @param actionType  canonical verb, e.g. 'ORDER_APPROVED' (see header)
 * @param entityType  e.g. 'order' | 'customer' | 'pricing_plan' | 'backup'
 * @param summaryAr   human Arabic summary shown in the audit UI
 * @param metadata    JSON-serializable detail (no secrets, no receipts)
 * @param entityId    optional id/code of the affected entity
 */
export async function logAdminAction(
  actionType: string,
  entityType: string,
  summaryAr: string,
  metadata?: Record<string, unknown>,
  entityId?: string,
): Promise<LogAdminActionResult> {
  const cid = newClientId();
  const actorEmail = await currentActorEmail();
  const entry: AdminAuditLog = {
    id: cid,
    actorEmail,
    actionType,
    entityType,
    entityId: entityId ?? null,
    summaryAr,
    metadata: metadata ?? null,
    createdAt: new Date().toISOString(),
  };
  // Local mirror first — the audit trail survives pre-SQL/offline.
  writeLocalAudit([entry, ...readLocalAudit()]);

  if (!isSupabaseConfigured || !supabase) {
    return { logged: true, cloud: false, errorAr: 'Supabase مش متوصّل — النشاط اتسجل محلياً بس.' };
  }
  try {
    const { error } = await supabase.from('admin_audit_logs').insert({
      actor_email: actorEmail,
      action_type: actionType,
      entity_type: entityType,
      entity_id: entityId ?? null,
      summary_ar: summaryAr,
      metadata: { ...(metadata ?? {}), _cid: cid },
    });
    if (error) {
      return {
        logged: true,
        cloud: false,
        errorAr: `تسجيل النشاط على السحابة فشل (${error.code ?? 'خطأ'}): ${error.message} — اتسجل محلياً.`,
      };
    }
    return { logged: true, cloud: true };
  } catch (err) {
    return {
      logged: true,
      cloud: false,
      errorAr: `تسجيل النشاط على السحابة فشل: ${err instanceof Error ? err.message : 'خطأ غير معروف'} — اتسجل محلياً.`,
    };
  }
}

// ---------------------------------------------------------------------------
// Load (cloud merged over the local mirror, deduped by _cid)
// ---------------------------------------------------------------------------

export interface LoadAuditResult {
  logs: AdminAuditLog[];
  source: 'cloud' | 'local';
  errorAr?: string;
}

function mapAuditRow(row: AdminAuditLogRow): AdminAuditLog {
  const metadata = row.metadata ? { ...row.metadata } : null;
  const cid = metadata && typeof metadata._cid === 'string' ? metadata._cid : null;
  if (metadata) delete metadata._cid;
  return {
    id: cid ?? row.id,
    actorEmail: row.actor_email,
    actionType: row.action_type,
    entityType: row.entity_type,
    entityId: row.entity_id,
    summaryAr: row.summary_ar,
    metadata: metadata && Object.keys(metadata).length > 0 ? metadata : null,
    createdAt: row.created_at,
  };
}

/** Merge cloud rows with local-only entries, newest first. Pure. */
export function mergeAuditLogs(cloud: AdminAuditLog[], local: AdminAuditLog[]): AdminAuditLog[] {
  const seen = new Set<string>();
  const merged: AdminAuditLog[] = [];
  for (const entry of [...cloud, ...local]) {
    const key = entry.id ?? `${entry.actionType}|${entry.createdAt}|${entry.summaryAr}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(entry);
  }
  return merged.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

export async function loadAuditLogs(limit = 500): Promise<LoadAuditResult> {
  const local = readLocalAudit();
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('admin_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(limit);
      if (error) throw error;
      const cloud = ((data ?? []) as unknown as AdminAuditLogRow[]).map(mapAuditRow);
      return { logs: mergeAuditLogs(cloud, local), source: 'cloud' };
    } catch (err) {
      return {
        logs: mergeAuditLogs([], local),
        source: 'local',
        errorAr: `تحميل سجل النشاط من السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — المعروض من النسخة المحلية على الجهاز ده. شغّل كود SQL وسجّل دخول الأدمن للسجل الكامل.`,
      };
    }
  }
  return {
    logs: mergeAuditLogs([], local),
    source: 'local',
    errorAr: 'Supabase مش متوصّل — المعروض سجل النشاط المحلي على الجهاز ده بس.',
  };
}

// ---------------------------------------------------------------------------
// Categories, labels, filtering, CSV (pure — fixture-tested)
// ---------------------------------------------------------------------------

export type AuditCategory =
  | 'orders'
  | 'pricing'
  | 'templates'
  | 'customers'
  | 'backups'
  | 'settings'
  | 'sync'
  | 'other';

export const AUDIT_CATEGORIES: { id: AuditCategory | 'all'; labelAr: string }[] = [
  { id: 'all', labelAr: 'الكل' },
  { id: 'orders', labelAr: 'الطلبات' },
  { id: 'pricing', labelAr: 'الأسعار والخصومات' },
  { id: 'templates', labelAr: 'القوالب' },
  { id: 'customers', labelAr: 'العملاء' },
  { id: 'backups', labelAr: 'النسخ الاحتياطية' },
  { id: 'settings', labelAr: 'الإعدادات والأمان' },
  { id: 'sync', labelAr: 'المزامنة' },
  { id: 'other', labelAr: 'أخرى' },
];

export function auditCategory(actionType: string): AuditCategory {
  if (actionType.startsWith('ORDER_')) return 'orders';
  if (actionType.startsWith('PRICING_') || actionType.startsWith('PROMO_')) return 'pricing';
  if (actionType.startsWith('TEMPLATE_')) return 'templates';
  if (actionType.startsWith('CUSTOMER_')) return 'customers';
  if (actionType.startsWith('BACKUP_')) return 'backups';
  if (
    actionType.startsWith('STORE_') ||
    actionType === 'MAINTENANCE_RUN' ||
    actionType.startsWith('SETTINGS_') ||
    actionType === 'PASSWORD_CHANGED' ||
    actionType === 'ADMIN_LOGIN'
  ) {
    return 'settings';
  }
  if (actionType.startsWith('CLOUD_SYNC') || actionType.startsWith('sync.')) return 'sync';
  return 'other';
}

export const AUDIT_ACTION_LABELS_AR: Record<string, string> = {
  ORDER_APPROVED: 'اعتماد طلب',
  ORDER_REJECTED: 'رفض طلب',
  ORDER_EMAIL_RESENT: 'إعادة إرسال إيميل طلب',
  PRICING_UPDATED: 'تحديث الأسعار',
  PROMO_CREATED: 'إنشاء كود خصم',
  PROMO_UPDATED: 'تعديل كود خصم',
  PROMO_DELETED: 'حذف كود خصم',
  TEMPLATE_OVERRIDE_PUBLISHED: 'نشر تعديل قالب',
  TEMPLATE_OVERRIDE_RESET: 'إعادة قالب للافتراضي',
  CUSTOMER_CREATED: 'إضافة عميل',
  CUSTOMER_UPDATED: 'تعديل عميل',
  BACKUP_CREATED: 'إنشاء نسخة احتياطية',
  BACKUP_RESTORED: 'استعادة نسخة احتياطية',
  BACKUP_DELETED: 'حذف نسخة احتياطية',
  CLOUD_SYNC_COMPLETED: 'مزامنة سحابية',
  'sync.run': 'مزامنة سحابية',
  SETTINGS_UPDATED: 'تحديث الإعدادات',
  SETTINGS_TEST_EMAIL: 'إرسال إيميل تجريبي',
  PASSWORD_CHANGED: 'تغيير كلمة السر',
  ADMIN_LOGIN: 'تسجيل دخول أدمن',
  STORE_SUSPENDED: 'إيقاف متجر (Kill Switch)',
  STORE_REACTIVATED: 'إعادة تفعيل متجر',
  STORE_ABUSE_REPORT_TRIAGED: 'مراجعة بلاغ مخالفة',
  MAINTENANCE_RUN: 'تشغيل صيانة دورية',
};

export function auditActionLabelAr(actionType: string): string {
  return AUDIT_ACTION_LABELS_AR[actionType] ?? actionType;
}

export interface AuditFilter {
  category?: AuditCategory | 'all';
  query?: string;
  /** Inclusive ISO date (yyyy-mm-dd) lower bound. */
  fromDate?: string;
  /** Inclusive ISO date (yyyy-mm-dd) upper bound. */
  toDate?: string;
}

export function filterAuditLogs(logs: AdminAuditLog[], filter: AuditFilter): AdminAuditLog[] {
  const query = (filter.query ?? '').trim().toLowerCase();
  return logs.filter((log) => {
    if (filter.category && filter.category !== 'all' && auditCategory(log.actionType) !== filter.category) {
      return false;
    }
    const parsedDay = parseOrderTimestamp(log.createdAt);
    const day = parsedDay ? cairoDateKey(parsedDay) : ''; // TZ-1: Cairo day, not UTC slice
    if (filter.fromDate && day && day < filter.fromDate) return false;
    if (filter.toDate && day && day > filter.toDate) return false;
    if (query) {
      const haystack = [
        log.actionType,
        auditActionLabelAr(log.actionType),
        log.summaryAr ?? '',
        log.actorEmail ?? '',
        log.entityType ?? '',
        log.entityId ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

/** Audit CSV with UTF-8 BOM (buildCsv) so Excel renders Arabic. */
export function buildAuditCsv(logs: AdminAuditLog[]): string {
  return buildCsv(
    ['التاريخ', 'الإجراء', 'النوع', 'الملخص', 'المنفّذ', 'الكيان', 'معرّف الكيان', 'التفاصيل'],
    logs.map((log) => [
      log.createdAt,
      auditActionLabelAr(log.actionType),
      log.actionType,
      log.summaryAr,
      log.actorEmail,
      log.entityType,
      log.entityId,
      log.metadata ? JSON.stringify(log.metadata) : null,
    ]),
  );
}
