// Admin OS — الإعدادات: التكاملات والإشعارات والأمان.
// Four unified cards (M10): 1) email notifications, 2) session
// security (secret link copy / admin password change / one
// logout), 3) Vercel API + domains (existing, preserved),
// 4) Google OAuth (existing, preserved) + the orders-reset danger
// zone. State/handlers stay in OwnerAdminPage; presentation here.
// M3 (2026-12-13): password change, email-settings save and the
// test email go through the server endpoints /api/admin/*
// (change-password / settings / test-email) with the HttpOnly
// admin cookie; results render inline in Arabic, including the
// exact Resend 403/422 domain guidance and the degraded
// Auth-sync password warning (cloud hash is the single source).
import React from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Mail,
  MailCheck,
  MailWarning,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { logAdminAction } from '../../lib/admin/auditLog';
import {
  CLOUD_HEALTH_BUCKETS,
  CLOUD_HEALTH_TABLES,
  MASTER_CLOUD_SYNC_INSTRUCTIONS_AR,
  MASTER_CLOUD_SYNC_SQL,
  SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR,
  fetchCloudHealth,
  type CloudHealthReport,
} from '../../lib/admin/cloudHealth';
import { adminDb } from '../../lib/admin/adminDataApi';
import {
  DEFAULT_ADMIN_NOTIFICATION_EMAIL,
  readLocalNotificationSettings,
  writeLocalNotificationSettings,
} from '../../lib/adminOrderNotify';
import type { LiveDnsCheckResult, VercelDomainRecord } from '../../types';
import { Pill, btnAccent, btnGhost, cardPrimary, cardSoft, fmtNum, inputCls } from './adminUi';
import {
  adminApiJson,
  notifyAdminUnauthorized,
} from '../../lib/adminSession';
import { TurnstileWidget } from '../security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../../utils/turnstile-loader';
import { getAdminGateUrl } from '../../config/siteUrl';

type Translate = (key: string, vars?: Record<string, string | number>) => string;

export interface IntegrationsModuleProps {
  t: Translate;
  vercelToken: string;
  setVercelToken: (v: string) => void;
  vercelProjectId: string;
  setVercelProjectId: (v: string) => void;
  vercelTeamId: string;
  setVercelTeamId: (v: string) => void;
  vercelConnStatus: 'idle' | 'testing' | 'connected' | 'error';
  vercelConnMessage: string;
  vercelDomains: VercelDomainRecord[];
  isLoadingDomains: boolean;
  newDomainInput: string;
  setNewDomainInput: (v: string) => void;
  isAddingDomain: boolean;
  dnsCheckResult: LiveDnsCheckResult | null;
  dnsCheckingDomain: string | null;
  onSaveAndTestVercel: () => void;
  onFetchVercelDomains: () => void;
  onAddDomain: () => void;
  onDnsCheck: (domain: string) => void;
  googleClientId: string;
  setGoogleClientId: (v: string) => void;
  googleSavedMsg: string;
  googleSdkReady: boolean;
  googleClientIdActive: boolean;
  onSaveGoogleClientId: () => void;
  onResetOrders: () => void;
  onToast?: (message: string, ok: boolean) => void;
  // M10 session security card.
  adminEmail: string | null;
  copiedSecretUrl: boolean;
  onCopySecretUrl: () => void;
  /** Single logout: Supabase sign-out + device gate + leave panel. */
  onLogoutAll: () => void;
}


// ---------------------------------------------------------------------------
// M3 shared helpers: inline message (ok / warn / error) + authed POST
// to the /api/admin/* endpoints. Never throws; a non-JSON or network
// failure comes back as data:null so callers can fall back honestly.
// ---------------------------------------------------------------------------
interface InlineMessage {
  text: string;
  tone: 'ok' | 'warn' | 'error';
  detail?: string;
}

const InlineMessageView: React.FC<{ message: InlineMessage | null }> = ({ message }) =>
  message ? (
    <div
      className={`text-xs font-black p-3 rounded-xl border leading-relaxed space-y-1 ${
        message.tone === 'ok'
          ? 'bg-neutral-50 border-neutral-200 text-emerald-800'
          : message.tone === 'warn'
            ? 'bg-neutral-50 border-neutral-200 text-amber-900'
            : 'bg-neutral-50 border-neutral-200 text-rose-800'
      }`}
      role="status"
      aria-live="polite"
    >
      <p>{message.text}</p>
      {message.detail ? <p className="font-bold">{message.detail}</p> : null}
    </div>
  ) : null;

// Stage 1 M5: cookie-only admin auth (credentials:'include',
// no Authorization/x-admin-session headers); a 401 returns the
// panel to the gate via adminApiJson.
async function postAdminJson(
  path: string,
  body: Record<string, unknown>,
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  return adminApiJson(path, { method: 'POST', body });
}

const strField = (data: Record<string, unknown> | null, key: string): string =>
  typeof data?.[key] === 'string' ? (data[key] as string) : '';

// ---------------------------------------------------------------------------
// تشخيص السحابة (M1): GET /api/health diagnostics bar — green/red per
// check (Supabase service env, canonical tables incl. user_profiles,
// PRIVATE receipt buckets, email provider), exact errors verbatim,
// recheck button, and a copy button for the idempotent
// supabase/master-cloud-sync.sql (placeholder instructions only — SQL not bundled).
// ---------------------------------------------------------------------------
const CloudDiagnosticsSection: React.FC<{
  onToast?: (message: string, ok: boolean) => void;
}> = ({ onToast }) => {
  const [report, setReport] = React.useState<CloudHealthReport | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [unavailable, setUnavailable] = React.useState(false);
  const [copiedSql, setCopiedSql] = React.useState(false);

  const recheck = React.useCallback(async () => {
    setLoading(true);
    const next = await fetchCloudHealth();
    setReport(next);
    setUnavailable(next === null);
    setLoading(false);
  }, []);

  React.useEffect(() => {
    void recheck();
  }, [recheck]);

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(MASTER_CLOUD_SYNC_SQL);
    } catch {
      // Clipboard API unavailable (permissions/insecure context):
      // fall back to a temporary textarea + execCommand.
      const ta = document.createElement('textarea');
      ta.value = MASTER_CLOUD_SYNC_SQL;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedSql(true);
    window.setTimeout(() => setCopiedSql(false), 2500);
    onToast?.('اتنسخت تعليمات SQL — افتح الملف من نسخة المشروع والصقه في Supabase SQL Editor واضغط Run.', true);
  };

  const tablesOk = report
    ? CLOUD_HEALTH_TABLES.filter((table) => report.tables[table]?.ready).length
    : 0;

  // FIX2: actual role inside SUPABASE_SERVICE_ROLE_KEY. Anything
  // other than service_role is red, with the exact Arabic warning
  // (server-sent, constant fallback for an older deployed health).
  const keyRole = report?.keyRole ?? null;
  const keyRoleWrong = Boolean(report) && keyRole !== null && keyRole !== 'service_role';
  const keyRoleWarning = report
    ? report.keyRoleWarningAr || (keyRoleWrong ? SERVICE_ROLE_KEY_WRONG_ROLE_WARNING_AR : null)
    : null;
  // The wrong-role error renders as the red banner below, so it is
  // not repeated in the exact-errors list.
  const visibleErrors = (report?.exactErrors ?? []).filter(
    (err) => !(keyRoleWarning && err.code === 'service_role_key_wrong_role'),
  );

  const checkPill = (label: string, ready: boolean | null) =>
    ready === null ? (
      <Pill tone="neutral">{label}: جاري الفحص…</Pill>
    ) : ready ? (
      <Pill tone="emerald">
        <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
        {label}
      </Pill>
    ) : (
      <Pill tone="rose">
        <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
        {label}
      </Pill>
    );

  return (
    <section className={`${cardPrimary} p-4 sm:p-6 space-y-4`} aria-label="تشخيص السحابة">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E3DC] pb-4">
        <div>
          <h2 className="font-black text-lg text-[#141517] flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
            تشخيص السحابة — Supabase والإيميل
          </h2>
          <p className="text-xs font-bold text-[#5A5E68] mt-1 leading-relaxed">
            فحص حي من السيرفر (<span dir="ltr" className="">GET /api/health</span>):
            تهيئة Supabase بمفتاح الخدمة، الجداول الأساسية، باكتات الإيصالات الخاصة، وخدمة الإيميل.
            {report ? (
              <>
                {' '}
                آخر فحص: <span dir="ltr" className="">{report.checkedAt}</span>
              </>
            ) : null}
          </p>
        </div>
        {loading && !report ? (
          <Pill tone="neutral">جاري الفحص…</Pill>
        ) : unavailable ? (
          <Pill tone="rose">خدمة الفحص مش متاحة</Pill>
        ) : report?.ok ? (
          <Pill tone="emerald">
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            كل حاجة جاهزة
          </Pill>
        ) : (
          <Pill tone="rose">
            <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
            في حاجة ناقصة — راجع الأخطاء تحت
          </Pill>
        )}
      </div>

      {keyRoleWarning ? (
        <p
          className="text-xs font-black p-3 rounded-xl border leading-relaxed bg-neutral-50 border-neutral-300 text-rose-800"
          role="alert"
        >
          {keyRoleWarning}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {checkPill(
          keyRoleWrong
            ? `Supabase: المفتاح الحالي دوره ${keyRole} — مش service_role`
            : report?.supabaseAnonOnly
              ? 'Supabase: مفتاح anon بس — ناقص مفتاح الخدمة'
              : 'Supabase (مفتاح الخدمة)',
          report ? report.supabaseConfigured : null,
        )}
        {report
          ? checkPill(
              `keyRole: ${keyRole ?? 'مش متعيّن'}`,
              keyRole === 'service_role',
            )
          : null}
        {checkPill(
          `الجداول ${fmtNum(tablesOk)}/${fmtNum(CLOUD_HEALTH_TABLES.length)}`,
          report ? report.tablesReady : null,
        )}
        {checkPill('باكتات الإيصالات private', report ? report.bucketReady : null)}
        {checkPill(
          report?.emailProviders.length
            ? `الإيميل (${report.emailProviders.join(' + ')})`
            : 'الإيميل',
          report ? report.emailConfigured : null,
        )}
      </div>

      {report ? (
        <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
          {CLOUD_HEALTH_TABLES.map((table) => (
            <Pill key={table} tone={report.tables[table]?.ready ? 'emerald' : 'rose'}>
              <span className="">{table}</span>
            </Pill>
          ))}
          {CLOUD_HEALTH_BUCKETS.map((bucket) => (
            <Pill key={bucket} tone={report.buckets[bucket]?.ready ? 'emerald' : 'rose'}>
              <span className="">
                {bucket}
                {report.buckets[bucket]?.private === false ? ' (PUBLIC!)' : ''}
              </span>
            </Pill>
          ))}
        </div>
      ) : null}

      {unavailable ? (
        <p
          className="text-xs font-black p-3 rounded-xl border leading-relaxed bg-neutral-50 border-neutral-200 text-rose-800"
          role="status"
        >
          خدمة الفحص (<span dir="ltr" className="">/api/health</span>) مش متاحة دلوقتي —
          في وضع التطوير المحلي مفيش API، وعلى الموقع الحي ده معناه إن النشر لسه ما وصلش.
          كود SQL تحت لسه قابل للنسخ والتشغيل في Supabase.
        </p>
      ) : null}

      {report && (visibleErrors.length > 0 || report.missingEnv.length > 0) ? (
        <div className="p-3 rounded-xl border border-neutral-200 bg-neutral-50 space-y-1.5" role="status">
          <p className="text-xs font-black text-rose-800">الأخطاء بالظبط (من السيرفر):</p>
          <ul className="space-y-1">
            {visibleErrors.map((err) => (
              <li key={`${err.scope}:${err.code}`} className="text-[11px] font-bold text-rose-800 leading-relaxed">
                <span dir="ltr" className="font-black">
                  [{err.scope}] {err.code}
                </span>{' '}
                — <span dir="auto">{err.message}</span>
                {err.hint ? (
                  <>
                    {' '}
                    <span dir="ltr" className="">
                      hint: {err.hint}
                    </span>
                  </>
                ) : null}
                {err.details ? (
                  <>
                    {' '}
                    <span dir="ltr" className="">
                      details: {err.details}
                    </span>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
          {report.missingEnv.length > 0 ? (
            <p className="text-[11px] font-bold text-rose-800">
              متغيرات ناقصة في Vercel:{' '}
              <span dir="ltr" className="font-black">{report.missingEnv.join(', ')}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      <p className="text-[11px] font-bold text-[#5A5E68] leading-relaxed">
        {MASTER_CLOUD_SYNC_INSTRUCTIONS_AR}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void recheck()}
          disabled={loading}
          className={btnAccent}
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          {loading ? 'جاري الفحص…' : 'إعادة الفحص'}
        </button>
        <button type="button" onClick={() => void copySql()} className={btnGhost}>
          {copiedSql ? (
            <Check className="w-4 h-4" strokeWidth={1.75} />
          ) : (
            <Copy className="w-4 h-4" strokeWidth={1.75} />
          )}
          {copiedSql ? 'اتنسخت التعليمات' : 'نسخ تعليمات SQL (master-cloud-sync)'}
        </button>
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// إشعارات الإيميل (Worker 3): notification email + auto-notify toggle +
// provider status (from GET /api/notify-admin-order — the client never
// sees env secrets) + real test send. Settings persist to
// admin_settings (graceful pre-SQL) with a localStorage mirror; the
// server reads them when SUPABASE_SERVICE_ROLE_KEY is configured,
// otherwise ADMIN_NOTIFICATION_EMAIL / the public default apply.
// ---------------------------------------------------------------------------
type ProviderStatus = 'loading' | 'resend' | 'emailjs' | 'none' | 'unavailable';

// ---------------------------------------------------------------------------
// Module 1+2 security status card: Turnstile configuration/mode and
// the payment-link allowlist, from the admin-only /api/health report
// (booleans + host names only — secret values never leave the server).
// ---------------------------------------------------------------------------
const SecurityStatusSection: React.FC = () => {
  const [report, setReport] = React.useState<CloudHealthReport | null>(null);
  const [loading, setLoading] = React.useState(true);
  React.useEffect(() => {
    let cancelled = false;
    void fetchCloudHealth().then((next) => {
      if (cancelled) return;
      setReport(next);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const security = report?.security;
  const turnstile = security?.turnstile;
  const clientSiteKey = Boolean(
    ((import.meta.env?.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? '').trim(),
  );
  const modeLabel =
    !turnstile || turnstile.mode === 'off'
      ? 'مش مفعّل — لسه ما اتهيّأش'
      : 'مفعّل وبيمنع الطلبات المشبوهة';
  return (
    <section className={`${cardPrimary} p-4 sm:p-6 space-y-4`} aria-label="حالة الحماية" data-security-status-card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E3DC] pb-4">
        <div>
          <h2 className="font-black text-lg text-[#141517] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
            حالة الحماية — Turnstile وروابط الدفع
          </h2>
          <p className="text-xs font-bold text-[#5A5E68] mt-1 leading-relaxed">
            التحقق الأمني على تسجيل دخول الأدمن والطلبات والدعم والتتبع ودفع المتاجر،
            وقائمة دومينات الدفع المعتمدة اللي روابط التجار لازم تكون عليها.
          </p>
        </div>
        {loading ? (
          <Pill tone="neutral">جاري الفحص…</Pill>
        ) : turnstile?.mode === 'enforce' ? (
          <Pill tone="emerald">
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            الحماية شغالة
          </Pill>
        ) : (
          <Pill tone="rose">
            <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
            {modeLabel}
          </Pill>
        )}
      </div>
      {security && turnstile ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={turnstile.secretConfigured ? 'emerald' : 'rose'}>
              TURNSTILE_SECRET_KEY: {turnstile.secretConfigured ? 'متعيّن' : 'مش متعيّن'}
            </Pill>
            <Pill tone={clientSiteKey || turnstile.siteKeyConfigured ? 'emerald' : 'rose'}>
              VITE_TURNSTILE_SITE_KEY: {clientSiteKey || turnstile.siteKeyConfigured ? 'متعيّن' : 'مش متعيّن'}
            </Pill>
            <Pill tone={turnstile.mode === 'enforce' ? 'emerald' : 'neutral'}>
              الوضع: {modeLabel}
            </Pill>
          </div>
          {turnstile.enforcedActions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
              {turnstile.enforcedActions.map((action) => (
                <Pill key={action} tone="emerald">
                  <span>{action}</span>
                </Pill>
              ))}
            </div>
          ) : null}
          <p className="text-[11px] font-bold text-[#5A5E68] leading-relaxed">
            الدومينات المسموحة للتحقق:{' '}
            <span dir="ltr">{turnstile.allowedHostnames.join('، ')}</span>
            {' — '}التحقق مفعّل دايماً وبيمنع أي طلب من غير توكن صالح
            (fail-closed)؛ مفيش وضع مراقبة أو إيقاف من العميل.
          </p>
          <div className="space-y-1.5">
            <p className="text-xs font-black text-[#141517]">دومينات الدفع المعتمدة</p>
            <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
              {security.paymentAllowlist.instapayHosts.map((host) => (
                <Pill key={host} tone="emerald">
                  <span>{host}</span>
                </Pill>
              ))}
              {security.paymentAllowlist.gatewayHosts.map((host) => (
                <Pill key={host} tone="neutral">
                  <span>{host}</span>
                </Pill>
              ))}
            </div>
            <p className="text-[11px] font-bold text-[#5A5E68] leading-relaxed">
              أي رابط دفع برّه القائمة دي (أو http أو IP أو دومين مقنّع) بيترفض وقت
              الحفظ وبيتشال قبل ما يوصل للزبون.
            </p>
          </div>
        </div>
      ) : (
        <p className="text-xs font-bold text-[#5A5E68] leading-relaxed" role="status">
          {loading
            ? 'جاري قراءة حالة الحماية من السيرفر…'
            : 'حالة الحماية مش متاحة من السيرفر دلوقتي — النشر الحالي أقدم من وحدة الحماية، أو خدمة الفحص مش شغالة.'}
        </p>
      )}
    </section>
  );
};

const EmailNotificationsSection: React.FC<{
  onToast?: (message: string, ok: boolean) => void;
}> = ({ onToast }) => {
  const initial = readLocalNotificationSettings();
  const [email, setEmail] = React.useState(initial.email);
  const [autoNotify, setAutoNotify] = React.useState(initial.autoNotify);
  const [provider, setProvider] = React.useState<ProviderStatus>('loading');
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [message, setMessage] = React.useState<InlineMessage | null>(null);

  const report = (text: string, tone: InlineMessage['tone'], detail?: string) => {
    setMessage({ text, tone, detail });
    onToast?.(text, tone !== 'error');
  };

  React.useEffect(() => {
    let cancelled = false;
    // Cloud settings win over the local mirror when readable.
    {
      const client = adminDb;
      void (async () => {
        try {
          const { data, error } = await client
            .from('admin_settings')
            .select('key, value')
            .in('key', ['email_notifications', 'notification_email', 'auto_notify_admin_email']);
          if (cancelled || error || !data) return;
          // Canonical email_notifications object wins; legacy keys
          // are the pre-M3 mirror and only fill gaps.
          let canonicalEmail = '';
          let canonicalAuto: boolean | null = null;
          let legacyEmail = '';
          let legacyAuto: boolean | null = null;
          for (const row of data as { key: string; value: unknown }[]) {
            if (row.key === 'email_notifications' && row.value && typeof row.value === 'object') {
              const value = row.value as { notificationEmail?: unknown; autoNotify?: unknown };
              if (typeof value.notificationEmail === 'string' && value.notificationEmail) {
                canonicalEmail = value.notificationEmail;
              }
              if (typeof value.autoNotify === 'boolean') canonicalAuto = value.autoNotify;
            }
            if (row.key === 'notification_email' && typeof row.value === 'string' && row.value) {
              legacyEmail = row.value;
            }
            if (row.key === 'auto_notify_admin_email' && typeof row.value === 'boolean') {
              legacyAuto = row.value;
            }
          }
          if (canonicalEmail || legacyEmail) setEmail(canonicalEmail || legacyEmail);
          if (canonicalAuto !== null || legacyAuto !== null) {
            setAutoNotify(canonicalAuto ?? legacyAuto ?? true);
          }
        } catch {
          // Pre-SQL / signed out: local mirror already applied.
        }
      })();
    }
    void fetch('/api/notify-admin-order', { credentials: 'include', cache: 'no-store' })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as { provider?: string } | null;
        if (cancelled) return;
        setProvider(
          data?.provider === 'resend' || data?.provider === 'emailjs' || data?.provider === 'none'
            ? data.provider
            : 'unavailable',
        );
      })
      .catch(() => {
        if (!cancelled) setProvider('unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSave = async () => {
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      report('عنوان إيميل الإشعارات مش سليم — راجعه وحاول تاني.', 'error');
      return;
    }
    setSaving(true);
    writeLocalNotificationSettings(clean, autoNotify);
    try {
      // M3: server endpoint persists admin_settings
      // email_notifications (+ legacy mirrors) and audits.
      const { data } = await postAdminJson('/api/admin/settings', {
        email_notifications: { notificationEmail: clean, autoNotify },
      });
      if (data?.ok) {
        if (data.auditLogged === false) {
          void logAdminAction(
            'SETTINGS_UPDATED',
            'settings',
            `تحديث إعدادات إشعارات الإيميل (الإشعار التلقائي ${autoNotify ? 'مفعّل' : 'موقوف'})`,
            { keys: ['email_notifications'], cloud: true },
          );
        }
        report(strField(data, 'messageAr') || 'اتحفظت إعدادات إشعارات الإيميل في السحابة.', 'ok');
        return;
      }
      // Endpoint unreachable: fall back to the admin_settings
      // upsert via POST /api/admin/data (same keys), honestly
      // labelled — never a direct table write.
      let cloudSaved = false;
      {
        try {
          const { error } = await adminDb.from('admin_settings').upsert(
            [
              {
                key: 'email_notifications',
                value: { notificationEmail: clean, autoNotify },
              },
              { key: 'notification_email', value: clean },
              { key: 'auto_notify_admin_email', value: autoNotify },
            ],
            { onConflict: 'key' },
          );
          cloudSaved = !error;
        } catch {
          cloudSaved = false;
        }
      }
      void logAdminAction(
        'SETTINGS_UPDATED',
        'settings',
        `تحديث إعدادات إشعارات الإيميل (الإشعار التلقائي ${autoNotify ? 'مفعّل' : 'موقوف'})`,
        { keys: ['email_notifications'], cloud: cloudSaved },
      );
      if (cloudSaved) {
        report('اتحفظت إعدادات إشعارات الإيميل في السحابة.', 'ok');
      } else {
        report(
          strField(data, 'messageAr') ||
            'اتحفظت الإعدادات محلياً بس — الحفظ السحابي هيشتغل بعد تسجيل دخول الأدمن وتهيئة جداول Admin OS.',
          'warn',
        );
      }
    } catch {
      report(
        'اتحفظت الإعدادات محلياً بس — خدمة الحفظ على السيرفر مش متاحة دلوقتي (وضع التطوير المحلي مفيهوش API).',
        'warn',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      report('عنوان إيميل الإشعارات مش سليم — راجعه وحاول تاني.', 'error');
      return;
    }
    setTesting(true);
    try {
      // Sender path (23:03): EmailJS primary from
      // sketchorder.eg@gmail.com + Resend secondary copy to
      // karimo07zsc@gmail.com — verdict rendered inline below.
      const { data } = await postAdminJson('/api/admin/test-email', { to: clean });
      if (data?.ok) {
        const warning = strField(data, 'warningAr');
        report(
          strField(data, 'messageAr') ||
            `اتبعت إيميل تجريبي على ${clean} — شيّك على الإنبوكس (والسبام).`,
          warning ? 'warn' : 'ok',
          warning || undefined,
        );
      } else {
        const detail = [strField(data, 'guidanceAr'), strField(data, 'ownerCopyHintAr')]
          .filter(Boolean)
          .join(' ');
        report(
          strField(data, 'messageAr') ||
            'الإيميل التجريبي ما اتبعتش — خدمة الإشعارات مش مهيأة أو مش متاحة دلوقتي.',
          'error',
          detail || undefined,
        );
      }
    } catch {
      report('خدمة إشعارات الإيميل مش متاحة دلوقتي (وضع التطوير المحلي مفيهوش API).', 'error');
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className={`${cardPrimary} p-4 sm:p-6 space-y-5`} aria-label="إشعارات الإيميل">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E3DC] pb-4">
        <div>
          <h2 className="font-black text-lg text-[#141517] flex items-center gap-2">
            <Mail className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
            إشعارات الإيميل — طلبات المتاجر الجديدة
          </h2>
          <p className="text-xs font-bold text-[#5A5E68] mt-1 leading-relaxed">
            كل طلب متجر جديد يوصلك إيميل فيه بيانات العميل والباقة والقالب والمبلغ وإيصال التحويل.
            الإرسال الأساسي عبر EmailJS من <span dir="ltr" className="">sketchorder.eg@gmail.com</span> باسم
            Sketch Order والرد على العميل، ونسخة Resend ثانوية على <span dir="ltr" className="">karimo07zsc@gmail.com</span> فيها
            الإيصال مرفق لحد ما يتوثق دومين. العنوان الافتراضي للاستقبال <span dir="ltr" className="">{DEFAULT_ADMIN_NOTIFICATION_EMAIL}</span> —
            الإعداد المحفوظ هنا يغلبه لما السيرفر يقدر يقرأ admin_settings.
          </p>
        </div>
        {provider === 'emailjs' ? (
          <Pill tone="emerald">
            <MailCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
            EmailJS أساسي + Resend نسخة
          </Pill>
        ) : provider === 'resend' ? (
          <Pill tone="amber">
            <MailCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
            Resend نسخة بس — EmailJS ناقص
          </Pill>
        ) : provider === 'none' ? (
          <Pill tone="amber">
            <MailWarning className="w-3.5 h-3.5" strokeWidth={1.75} />
            غير مهيأ
          </Pill>
        ) : provider === 'loading' ? (
          <Pill tone="neutral">جاري فحص خدمة الإيميل…</Pill>
        ) : (
          <Pill tone="neutral">خدمة الإيميل مش متاحة محلياً</Pill>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
        <div>
          <label className="block text-xs font-black text-[#141517] mb-1.5" htmlFor="admin-notification-email">
            إيميل استقبال إشعارات الطلبات
          </label>
          <input
            id="admin-notification-email"
            type="email"
            dir="ltr"
            placeholder={DEFAULT_ADMIN_NOTIFICATION_EMAIL}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${inputCls} `}
          />
        </div>
        <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] cursor-pointer">
          <span className="text-xs font-black text-[#141517]">الإشعار التلقائي عند كل طلب جديد</span>
          <button
            type="button"
            role="switch"
            aria-checked={autoNotify}
            aria-label="الإشعار التلقائي عند كل طلب جديد"
            onClick={() => setAutoNotify((v) => !v)}
            className={`relative w-11 h-6 rounded-full border-[1.5px] border-[#141517] transition-colors shrink-0 ${autoNotify ? 'bg-[#F97316]' : 'bg-white'}`}
          >
            <span
              className={`absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#141517] transition-all ${autoNotify ? 'right-1' : 'right-6'}`}
            />
          </button>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void handleSave()} disabled={saving} className={btnAccent}>
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <MailCheck className="w-4 h-4" strokeWidth={1.75} />
          )}
          {saving ? 'جاري الحفظ…' : 'حفظ إعدادات الإشعارات'}
        </button>
        <button type="button" onClick={() => void handleTest()} disabled={testing} className={btnGhost}>
          {testing ? (
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Send className="w-4 h-4" strokeWidth={1.75} />
          )}
          {testing ? 'جاري الإرسال…' : 'إرسال إيميل تجريبي'}
        </button>
      </div>

      <InlineMessageView message={message} />
    </section>
  );
};

// ---------------------------------------------------------------------------
// أمان الجلسة (M10 + M3): secret-link copy, admin password change
// via POST /api/admin/change-password (server verifies the admin
// session, updates the Supabase Auth user, stores the scrypt
// fallback hash and audits — the client never calls
// auth.updateUser directly anymore), and ONE logout that ends the
// Supabase session + the device gate together.
// ---------------------------------------------------------------------------
const PasswordField: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  autoComplete?: string;
}> = ({ id, label, value, onChange, disabled, autoComplete = 'new-password' }) => {
  const [visible, setVisible] = React.useState(false);
  return (
    <div>
      <label className="block text-xs font-black text-[#141517] mb-1.5" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          dir="ltr"
          autoComplete={autoComplete}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputCls} pl-10`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          disabled={disabled}
          aria-label={visible ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
          aria-pressed={visible}
          className="absolute left-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-7 h-7 rounded-lg text-[#5A5E68] hover:text-[#141517] hover:bg-[#FAF9F6] transition-colors disabled:opacity-50"
        >
          {visible ? (
            <EyeOff className="w-4 h-4" strokeWidth={1.75} />
          ) : (
            <Eye className="w-4 h-4" strokeWidth={1.75} />
          )}
        </button>
      </div>
    </div>
  );
};

const SessionSecuritySection: React.FC<{
  adminEmail: string | null;
  copiedSecretUrl: boolean;
  onCopySecretUrl: () => void;
  onLogoutAll: () => void;
  onToast?: (message: string, ok: boolean) => void;
}> = ({ adminEmail, copiedSecretUrl, onCopySecretUrl, onLogoutAll, onToast }) => {
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [changing, setChanging] = React.useState(false);
  const [message, setMessage] = React.useState<InlineMessage | null>(null);
  // Stage 1 I4: change-password requires the admin cookie PLUS a
  // fresh admin_login Turnstile token; submit disabled until then.
  const [turnstileToken, setTurnstileToken] = React.useState<string | null>(null);
  const turnstileTokenRef = React.useRef<string | null>(null);
  const turnstileResetRef = React.useRef<(() => void) | null>(null);
  const secretUrl = getAdminGateUrl();

  const report = (text: string, tone: InlineMessage['tone'], detail?: string) => {
    setMessage({ text, tone, detail });
    onToast?.(text, tone !== 'error');
  };

  const handleChangePassword = async () => {
    if (!currentPassword) {
      report('اكتب كلمة السر الحالية الأول عشان تأكد التغيير.', 'error');
      return;
    }
    if (newPassword.length < 16) {
      report('كلمة السر الجديدة لازم تكون 16 حرف على الأقل.', 'error');
      return;
    }
    // Policy (server-enforced, mirrored here): >=3 of
    // lowercase / uppercase / digit / symbol.
    const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) =>
      re.test(newPassword),
    ).length;
    if (classes < 3) {
      report(
        'كلمة السر الجديدة لازم تجمع 3 أنواع على الأقل: حروف صغيرة وكبيرة وأرقام ورموز.',
        'error',
      );
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      report('كلمة السر طويلة زيادة — الحد الأقصى 72 بايت (Supabase بيقصّ اللي بعد كده).', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      report('كلمة السر وتأكيدها مش متطابقين — راجعهم وحاول تاني.', 'error');
      return;
    }
    if (turnstileLocalBlock('admin_login', turnstileTokenRef.current)) {
      report(TURNSTILE_WAIT_AR, 'error');
      return;
    }
    setChanging(true);
    try {
      // Stage 1 I4: cookie session (credentials:'include' via
      // postAdminJson) + fresh admin_login Turnstile token. The
      // server verifies both, enforces >=16 complexity, bumps the
      // session version and audits.
      const { status, data } = await postAdminJson('/api/admin/change-password', {
        currentPassword,
        newPassword,
        confirmPassword,
        turnstileToken: turnstileTokenRef.current ?? undefined,
      });
      turnstileResetRef.current?.();
      if (status === 401) {
        report('جلسة الأدمن انتهت — سجّل الدخول من البوابة تاني وبعدين غيّر كلمة السر.', 'error');
        return;
      }
      if (data?.ok) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        // Success = reauthRequired: the server cleared the cookie
        // and bumped the session version (all devices revoked).
        // Back to the gate with the success notice carried over.
        const successAr =
          strField(data, 'messageAr') ||
          'اتغيّرت كلمة سر حساب الأدمن — سجّل الدخول بالجديدة.';
        const warnings = Array.isArray(data.warnings)
          ? data.warnings.filter((w): w is string => typeof w === 'string').join(' ')
          : '';
        if (data.auditLogged === false) {
          void logAdminAction('PASSWORD_CHANGED', 'settings', 'تغيير كلمة سر حساب الأدمن', {
            via: 'settings',
            method: strField(data, 'method'),
          });
        }
        report(
          successAr,
          data.degraded === true || warnings ? 'warn' : 'ok',
          warnings || undefined,
        );
        notifyAdminUnauthorized(
          warnings ? `${successAr} ${warnings}` : successAr,
        );
        return;
      }
      report(
        strField(data, 'messageAr') ||
          'تغيير كلمة السر فشل — خدمة السيرفر مش متاحة دلوقتي، كلمة السر الحالية زي ما هي.',
        'error',
      );
    } catch {
      report(
        'تغيير كلمة السر فشل — خدمة السيرفر مش متاحة دلوقتي (وضع التطوير المحلي مفيهوش API)، كلمة السر الحالية زي ما هي.',
        'error',
      );
    } finally {
      setChanging(false);
    }
  };

  return (
    <section className={`${cardPrimary} p-4 sm:p-6 space-y-5`} aria-label="أمان الجلسة">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E3DC] pb-4">
        <div>
          <h2 className="font-black text-lg text-[#141517] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
            أمان الجلسة
          </h2>
          <p className="text-xs font-bold text-[#5A5E68] mt-1 leading-relaxed">
            رابط الأدمن السري وكلمة سر حساب الأدمن وتسجيل الخروج — في مكان واحد.
            {adminEmail ? (
              <>
                {' '}
                الجلسة الحالية: <span dir="ltr" className="">{adminEmail}</span>
              </>
            ) : null}
          </p>
        </div>
        <Pill tone={adminEmail ? 'emerald' : 'amber'}>
          {adminEmail ? 'جلسة أدمن نشطة' : 'بدون جلسة سحابية'}
        </Pill>
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-black text-[#141517]" htmlFor="admin-secret-link">
          رابط لوحة الأدمن السري
        </label>
        <div className="flex gap-2">
          <input
            id="admin-secret-link"
            type="text"
            readOnly
            dir="ltr"
            value={secretUrl}
            className={`${inputCls} flex-1`}
            onFocus={(e) => e.target.select()}
          />
          <button type="button" onClick={onCopySecretUrl} className={`${btnAccent} whitespace-nowrap`}>
            {copiedSecretUrl ? (
              <Check className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <Copy className="w-4 h-4" strokeWidth={1.75} />
            )}
            {copiedSecretUrl ? 'اتنسخ' : 'نسخ الرابط'}
          </button>
        </div>
        <p className="text-[11px] font-bold text-[#5A5E68] flex items-center gap-1">
          <Link2 className="w-3.5 h-3.5" strokeWidth={1.75} />
          الرابط ده بوابة الدخول بس — اللوحة نفسها محمية بتسجيل دخول الأدمن وصلاحيات قاعدة البيانات.
        </p>
      </div>

      <div className="pt-4 border-t border-[#E6E3DC] space-y-3">
        <h3 className="font-black text-sm text-[#141517] flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#C2410C]" strokeWidth={1.75} />
          تغيير كلمة سر حساب الأدمن
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <PasswordField
            id="admin-current-password"
            label="كلمة السر الحالية"
            value={currentPassword}
            onChange={setCurrentPassword}
            disabled={changing}
            autoComplete="current-password"
          />
          <PasswordField
            id="admin-new-password"
            label="كلمة السر الجديدة (16 حرف على الأقل)"
            value={newPassword}
            onChange={setNewPassword}
            disabled={changing}
          />
          <PasswordField
            id="admin-confirm-password"
            label="تأكيد كلمة السر"
            value={confirmPassword}
            onChange={setConfirmPassword}
            disabled={changing}
          />
        </div>
        <div className="w-full flex justify-center">
          <div className="w-[300px] max-w-full min-h-[65px] overflow-hidden">
            <TurnstileWidget
              action="admin_login"
              onToken={(token) => {
                turnstileTokenRef.current = token;
                setTurnstileToken(token);
              }}
              resetRef={turnstileResetRef}
              theme="light"
              language="ar"
              className="flex justify-center"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleChangePassword()}
          disabled={changing || !turnstileToken}
          className={btnAccent}
        >
          {changing ? (
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <KeyRound className="w-4 h-4" strokeWidth={1.75} />
          )}
          {changing ? 'جاري التغيير…' : 'تغيير كلمة السر'}
        </button>
      </div>

      <InlineMessageView message={message} />

      <div className="pt-4 border-t border-[#E6E3DC] flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-black text-sm text-[#141517]">تسجيل الخروج</p>
          <p className="text-xs font-bold text-[#5A5E68] mt-0.5">
            بينهي جلسة الأدمن على كل الأجهزة وبيخرجك من اللوحة.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogoutAll}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-neutral-50 text-rose-700 text-xs font-black border border-neutral-200 transition-colors"
        >
          <LogOut className="w-4 h-4" strokeWidth={1.75} />
          تسجيل الخروج
        </button>
      </div>
    </section>
  );
};

export const IntegrationsModule: React.FC<IntegrationsModuleProps> = (props) => {
  const { t } = props;
  const dnsInputRef = React.useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-4">
      {/* 0) Cloud diagnostics (M1): /api/health bar + copy master SQL */}
      <CloudDiagnosticsSection onToast={props.onToast} />

      {/* 0b) Module 1+2 security status (Turnstile + payment allowlist) */}
      <SecurityStatusSection />

      {/* 1) Email notifications */}
      <EmailNotificationsSection onToast={props.onToast} />

      {/* 2) Session security */}
      <SessionSecuritySection
        adminEmail={props.adminEmail}
        copiedSecretUrl={props.copiedSecretUrl}
        onCopySecretUrl={props.onCopySecretUrl}
        onLogoutAll={props.onLogoutAll}
        onToast={props.onToast}
      />

      {/* 3) Vercel hub (existing, preserved) */}
      <section className={`${cardPrimary} p-4 sm:p-6 space-y-5`} aria-label="تكامل Vercel والدومينات">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E3DC] pb-4">
          <div>
            <h2 className="font-black text-lg text-[#141517] flex items-center gap-2">
              <Cloud className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
              {t('admin.109')}
            </h2>
            <p className="text-xs font-bold text-[#5A5E68] mt-1">{t('admin.110')}</p>
          </div>
          {props.vercelConnStatus === 'connected' ? (
            <Pill tone="emerald">
              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t('admin.111')}
            </Pill>
          ) : props.vercelConnStatus === 'error' ? (
            <Pill tone="rose">
              <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t('admin.112')}
            </Pill>
          ) : (
            <Pill tone="neutral">{t('admin.113')}</Pill>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-black text-[#141517] mb-1.5" htmlFor="admin-vercel-token">
              Vercel Personal Token *
            </label>
            <input
              id="admin-vercel-token"
              type="password"
              placeholder={t('admin.043')}
              value={props.vercelToken}
              onChange={(e) => props.setVercelToken(e.target.value)}
              className={`${inputCls} `}
              dir="ltr"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-[#141517] mb-1.5" htmlFor="admin-vercel-project">
              Vercel Project ID / Slug *
            </label>
            <input
              id="admin-vercel-project"
              type="text"
              placeholder={t('admin.044')}
              value={props.vercelProjectId}
              onChange={(e) => props.setVercelProjectId(e.target.value)}
              className={`${inputCls} `}
              dir="ltr"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-[#141517] mb-1.5" htmlFor="admin-vercel-team">
              {t('admin.114')}
            </label>
            <input
              id="admin-vercel-team"
              type="text"
              placeholder={t('admin.045')}
              value={props.vercelTeamId}
              onChange={(e) => props.setVercelTeamId(e.target.value)}
              className={`${inputCls} `}
              dir="ltr"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={props.onSaveAndTestVercel} className={btnAccent}>
            <Server className="w-4 h-4" strokeWidth={1.75} />
            {t('admin.115')}
          </button>
          <button type="button" onClick={props.onFetchVercelDomains} className={btnGhost}>
            <RefreshCw className={`w-4 h-4 ${props.isLoadingDomains ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            {t('admin.116')}
          </button>
        </div>

        {props.vercelConnMessage ? (
          <p
            className={`text-xs font-black p-3 rounded-xl border leading-relaxed ${
              props.vercelConnStatus === 'connected'
                ? 'bg-neutral-50 border-neutral-200 text-emerald-800'
                : 'bg-neutral-50 border-neutral-200 text-rose-800'
            }`}
          >
            {props.vercelConnMessage}
          </p>
        ) : null}

        <div className="pt-4 border-t border-[#E6E3DC] space-y-2.5">
          <h3 className="font-black text-sm text-[#141517]">{t('admin.117')}</h3>
          <div className="flex gap-2 max-w-lg">
            <input
              type="text"
              placeholder={t('admin.046')}
              value={props.newDomainInput}
              onChange={(e) => props.setNewDomainInput(e.target.value)}
              className={`${inputCls} flex-1`}
              dir="ltr"
              aria-label="دومين جديد"
            />
            <button
              type="button"
              onClick={props.onAddDomain}
              disabled={props.isAddingDomain}
              className={`${btnAccent} whitespace-nowrap`}
            >
              {props.isAddingDomain ? t('admin.047') : t('admin.048')}
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-[#E6E3DC] space-y-2.5">
          <h3 className="font-black text-sm text-[#141517] flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#C2410C]" strokeWidth={1.75} />
            {t('admin.118')}
          </h3>
          <p className="text-xs font-bold text-[#5A5E68]">{t('admin.119')}</p>
          <div className="flex gap-2 max-w-lg">
            <input
              ref={dnsInputRef}
              type="text"
              placeholder={t('admin.049')}
              className={`${inputCls} flex-1`}
              dir="ltr"
              aria-label="دومين لفحص DNS"
            />
            <button
              type="button"
              onClick={() => {
                const value = dnsInputRef.current?.value.trim();
                if (value) props.onDnsCheck(value);
              }}
              className={btnAccent}
            >
              {props.dnsCheckingDomain ? t('portal.036') : t('portal.037')}
            </button>
          </div>
          {props.dnsCheckResult ? (
            <div
              className={`p-3.5 rounded-xl border text-xs font-bold leading-relaxed ${
                props.dnsCheckResult.isVercelIp
                  ? 'bg-neutral-50 border-neutral-200 text-emerald-900'
                  : 'bg-neutral-50 border-neutral-200 text-amber-900'
              }`}
            >
              <p className="font-black">{props.dnsCheckResult.message}</p>
              <p className="mt-1" dir="ltr">
                {t('admin.169', { ips: props.dnsCheckResult.resolvedIps.join(', ') || t('admin.050') })}
              </p>
              <p className="opacity-70 mt-0.5">{t('admin.170', { time: props.dnsCheckResult.checkedAt })}</p>
            </div>
          ) : null}
        </div>

        <div className="pt-4 border-t border-[#E6E3DC] space-y-2.5">
          <h3 className="font-black text-sm text-[#141517]">
            دومينات المشروع على Vercel ({fmtNum(props.vercelDomains.length)})
          </h3>
          {props.vercelDomains.length === 0 ? (
            <p className="text-xs font-bold text-[#5A5E68]">{t('admin.172', { label: t('admin.051') })}</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {props.vercelDomains.map((dom) => (
                <div
                  key={dom.name}
                  className="p-3 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-black text-xs text-[#141517] truncate" dir="ltr">
                      {dom.name}
                    </p>
                    <p className="text-[11px] font-bold text-[#5A5E68] mt-0.5" dir="ltr">
                      Apex: {dom.apexName}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {dom.verified ? (
                      <Pill tone="emerald">{t('admin.121')}</Pill>
                    ) : (
                      <Pill tone="amber">{t('admin.122')}</Pill>
                    )}
                    <button
                      type="button"
                      onClick={() => props.onDnsCheck(dom.name)}
                      className="px-2 py-1 rounded-lg bg-white border border-[#E6E3DC] text-[11px] font-black text-[#141517] hover:border-[#141517]"
                      title={t('admin.052')}
                    >
                      {t('admin.123')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4) Google OAuth (existing, preserved) */}
      <section className={`${cardPrimary} p-4 sm:p-6 space-y-5`} aria-label="إعداد Google OAuth">
        <div className="border-b border-[#E6E3DC] pb-4">
          <h2 className="font-black text-lg text-[#141517] flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[#C2410C]" strokeWidth={1.75} />
            {t('admin.124')}
          </h2>
          <p className="text-xs font-bold text-[#5A5E68] mt-1">{t('admin.125')}</p>
        </div>

        <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E6E3DC] text-xs font-bold text-[#141517] space-y-2 leading-relaxed">
          <p className="font-black flex flex-wrap items-center gap-2">
            <span>{t('admin.126')}</span>
            <a
              href="https://console.cloud.google.com/apis/credentials"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-black text-[#C2410C] inline-flex items-center gap-1"
            >
              {t('admin.127')}
              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
            </a>
          </p>
          <ol className="list-decimal list-inside space-y-1 text-[#5A5E68]">
            <li>
              {t('admin.128')} <strong className="text-[#141517]">+ CREATE CREDENTIALS</strong> {t('admin.129')}{' '}
              <strong className="text-[#141517]">OAuth client ID</strong>.
            </li>
            <li>
              {t('admin.130')} <strong className="text-[#141517]">Web application</strong>.
            </li>
            <li>
              {t('admin.131')} <strong className="text-[#141517]">Authorized JavaScript origins</strong> {t('admin.132')}{' '}
              <code className="px-1.5 py-0.5 rounded bg-white border border-[#E6E3DC] text-[11px]" dir="ltr">
                http://localhost:5173
              </code>{' '}
              {t('admin.133')}{' '}
              <code className="px-1.5 py-0.5 rounded bg-white border border-[#E6E3DC] text-[11px]" dir="ltr">
                https://{window.location.host}
              </code>
            </li>
            <li>
              {t('admin.134')} <strong className="text-[#141517]">CREATE</strong> {t('admin.135')}{' '}
              <strong className="text-[#141517]">Client ID</strong> {t('admin.136')}
            </li>
          </ol>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-black text-[#141517]" htmlFor="admin-google-client-id">
            Google OAuth Client ID
          </label>
          <div className="flex gap-2">
            <input
              id="admin-google-client-id"
              type="text"
              dir="ltr"
              placeholder={t('admin.053')}
              value={props.googleClientId}
              onChange={(e) => props.setGoogleClientId(e.target.value)}
              className={`${inputCls} flex-1`}
            />
            <button type="button" onClick={props.onSaveGoogleClientId} className={`${btnAccent} whitespace-nowrap`}>
              {t('order.138')}
            </button>
          </div>
          {props.googleSavedMsg ? (
            <p className="text-xs font-black text-emerald-700">{props.googleSavedMsg}</p>
          ) : null}
        </div>

        <div className="p-3.5 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] flex items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-black text-[#141517]">{t('admin.137')}</p>
            <p className="font-bold text-[#5A5E68] mt-0.5">
              {props.googleSdkReady ? t('admin.055') : t('admin.056')}
            </p>
          </div>
          {props.googleClientIdActive ? (
            <Pill tone="emerald">{t('admin.057')}</Pill>
          ) : (
            <Pill tone="amber">{t('admin.058')}</Pill>
          )}
        </div>
      </section>

      {/* Danger zone: existing reset, preserved */}
      <section className={`${cardSoft} border-neutral-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`} aria-label="منطقة الخطر">
        <div>
          <h2 className="font-black text-sm text-rose-800">تصفير طلبات المواقع</h2>
          <p className="text-xs font-bold text-[#5A5E68] mt-0.5">
            بيمسح كل طلبات المواقع الحالية نهائياً — استخدمه بس للتنضيف بعد الاختبار.
          </p>
        </div>
        <button
          type="button"
          onClick={props.onResetOrders}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-neutral-50 text-rose-700 text-xs font-black border border-neutral-200 transition-colors"
        >
          <Trash2 className="w-4 h-4" strokeWidth={1.75} />
          تصفير الطلبات
        </button>
      </section>
    </div>
  );
};
