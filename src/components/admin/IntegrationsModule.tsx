// Admin OS — الإعدادات: التكاملات والإشعارات والأمان.
// Four unified cards (M10): 1) email notifications, 2) session
// security (secret link copy / Supabase password change / one
// logout), 3) Vercel API + domains (existing, preserved),
// 4) Google OAuth (existing, preserved) + the orders-reset danger
// zone. State/handlers stay in OwnerAdminPage; presentation here.
import React from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Link2,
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
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  DEFAULT_ADMIN_NOTIFICATION_EMAIL,
  readLocalNotificationSettings,
  writeLocalNotificationSettings,
} from '../../lib/adminOrderNotify';
import type { LiveDnsCheckResult, VercelDomainRecord } from '../../types';
import { Pill, btnAccent, btnGhost, cardPrimary, cardSoft, fmtNum, inputCls } from './adminUi';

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
// إشعارات الإيميل (Worker 3): notification email + auto-notify toggle +
// provider status (from GET /api/notify-admin-order — the client never
// sees env secrets) + real test send. Settings persist to
// admin_settings (graceful pre-SQL) with a localStorage mirror; the
// server reads them when SUPABASE_SERVICE_ROLE_KEY is configured,
// otherwise ADMIN_NOTIFICATION_EMAIL / the public default apply.
// ---------------------------------------------------------------------------
type ProviderStatus = 'loading' | 'resend' | 'emailjs' | 'none' | 'unavailable';

const EmailNotificationsSection: React.FC<{
  onToast?: (message: string, ok: boolean) => void;
}> = ({ onToast }) => {
  const initial = readLocalNotificationSettings();
  const [email, setEmail] = React.useState(initial.email);
  const [autoNotify, setAutoNotify] = React.useState(initial.autoNotify);
  const [provider, setProvider] = React.useState<ProviderStatus>('loading');
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [message, setMessage] = React.useState<{ text: string; ok: boolean } | null>(null);

  const report = (text: string, ok: boolean) => {
    setMessage({ text, ok });
    onToast?.(text, ok);
  };

  React.useEffect(() => {
    let cancelled = false;
    // Cloud settings win over the local mirror when readable.
    if (isSupabaseConfigured && supabase) {
      const client = supabase;
      void (async () => {
        try {
          const { data, error } = await client
            .from('admin_settings')
            .select('key, value')
            .in('key', ['notification_email', 'auto_notify_admin_email']);
          if (cancelled || error || !data) return;
          for (const row of data as { key: string; value: unknown }[]) {
            if (row.key === 'notification_email' && typeof row.value === 'string' && row.value) {
              setEmail(row.value);
            }
            if (row.key === 'auto_notify_admin_email' && typeof row.value === 'boolean') {
              setAutoNotify(row.value);
            }
          }
        } catch {
          // Pre-SQL / signed out: local mirror already applied.
        }
      })();
    }
    void fetch('/api/notify-admin-order')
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
    const clean = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      report('عنوان إيميل الإشعارات مش سليم — راجعه وحاول تاني.', false);
      return;
    }
    setSaving(true);
    writeLocalNotificationSettings(clean, autoNotify);
    let cloudSaved = false;
    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from('admin_settings').upsert(
          [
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
    setSaving(false);
    void logAdminAction(
      'SETTINGS_UPDATED',
      'settings',
      `تحديث إعدادات إشعارات الإيميل (الإشعار التلقائي ${autoNotify ? 'مفعّل' : 'موقوف'})`,
      { keys: ['notification_email', 'auto_notify_admin_email'], cloud: cloudSaved },
    );
    report(
      cloudSaved
        ? 'اتحفظت إعدادات إشعارات الإيميل في السحابة.'
        : 'اتحفظت الإعدادات محلياً — الحفظ السحابي هيشتغل بعد تهيئة جداول Admin OS (SQL) وتسجيل دخول الأدمن.',
      true,
    );
  };

  const handleTest = async () => {
    const clean = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      report('عنوان إيميل الإشعارات مش سليم — راجعه وحاول تاني.', false);
      return;
    }
    setTesting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (isSupabaseConfigured && supabase) {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/notify-admin-order', {
        method: 'POST',
        headers,
        body: JSON.stringify({ test: true, to: clean }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        provider?: string;
        errorAr?: string;
      } | null;
      if (data?.ok) {
        report(`اتبعت إيميل تجريبي على ${clean} — شيّك على الإنبوكس (والسبام).`, true);
      } else {
        report(
          data?.errorAr ||
            'الإيميل التجريبي ما اتبعتش — خدمة الإشعارات مش مهيأة أو مش متاحة دلوقتي.',
          false,
        );
      }
    } catch {
      report('خدمة إشعارات الإيميل مش متاحة دلوقتي (وضع التطوير المحلي مفيهوش API).', false);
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
            العنوان الافتراضي <span dir="ltr" className="font-mono">{DEFAULT_ADMIN_NOTIFICATION_EMAIL}</span> —
            الإعداد المحفوظ هنا يغلبه لما السيرفر يقدر يقرأ admin_settings.
          </p>
        </div>
        {provider === 'resend' ? (
          <Pill tone="emerald">
            <MailCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
            Resend متصل
          </Pill>
        ) : provider === 'emailjs' ? (
          <Pill tone="emerald">
            <MailCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
            EmailJS متصل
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
            className={`${inputCls} font-mono`}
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
          <MailCheck className="w-4 h-4" strokeWidth={1.75} />
          {saving ? 'جاري الحفظ…' : 'حفظ إعدادات الإشعارات'}
        </button>
        <button type="button" onClick={() => void handleTest()} disabled={testing} className={btnGhost}>
          <Send className="w-4 h-4" strokeWidth={1.75} />
          {testing ? 'جاري الإرسال…' : 'إرسال إيميل تجريبي'}
        </button>
      </div>

      {message ? (
        <p
          className={`text-xs font-black p-3 rounded-xl border leading-relaxed ${
            message.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
          role="status"
        >
          {message.text}
        </p>
      ) : null}
    </section>
  );
};

// ---------------------------------------------------------------------------
// أمان الجلسة (M10): secret-link copy, real Supabase password change
// (auth.updateUser — the old master-password setter was a disabled
// no-op), and ONE logout that ends the Supabase session + the device
// gate together.
// ---------------------------------------------------------------------------
const SessionSecuritySection: React.FC<{
  adminEmail: string | null;
  copiedSecretUrl: boolean;
  onCopySecretUrl: () => void;
  onLogoutAll: () => void;
  onToast?: (message: string, ok: boolean) => void;
}> = ({ adminEmail, copiedSecretUrl, onCopySecretUrl, onLogoutAll, onToast }) => {
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [changing, setChanging] = React.useState(false);
  const [message, setMessage] = React.useState<{ text: string; ok: boolean } | null>(null);
  const secretUrl = `${window.location.origin}${window.location.pathname}#secret-admin`;

  const report = (text: string, ok: boolean) => {
    setMessage({ text, ok });
    onToast?.(text, ok);
  };

  const handleChangePassword = async () => {
    if (newPassword.length < 8) {
      report('كلمة السر الجديدة لازم تكون ٨ حروف على الأقل.', false);
      return;
    }
    if (newPassword !== confirmPassword) {
      report('كلمة السر وتأكيدها مش متطابقين — راجعهم وحاول تاني.', false);
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      report('Supabase مش متوصّل — تغيير كلمة السر محتاج جلسة أدمن سحابية.', false);
      return;
    }
    setChanging(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        report('مفيش جلسة Supabase نشطة — سجّل دخول الأدمن الأول وبعدين غيّر كلمة السر.', false);
        return;
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        report(`تغيير كلمة السر فشل: ${error.message}`, false);
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      void logAdminAction('PASSWORD_CHANGED', 'settings', 'تغيير كلمة سر حساب الأدمن', {
        via: 'settings',
      });
      report('اتغيّرت كلمة سر حساب الأدمن — استخدم الجديدة في تسجيل الدخول الجاي.', true);
    } catch (err) {
      report(
        `تغيير كلمة السر فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}).`,
        false,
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
                الجلسة الحالية: <span dir="ltr" className="font-mono">{adminEmail}</span>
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
            className={`${inputCls} font-mono flex-1`}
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-black text-[#141517] mb-1.5" htmlFor="admin-new-password">
              كلمة السر الجديدة
            </label>
            <input
              id="admin-new-password"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs font-black text-[#141517] mb-1.5" htmlFor="admin-confirm-password">
              تأكيد كلمة السر
            </label>
            <input
              id="admin-confirm-password"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={`${inputCls} font-mono`}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleChangePassword()}
          disabled={changing}
          className={btnAccent}
        >
          <KeyRound className="w-4 h-4" strokeWidth={1.75} />
          {changing ? 'جاري التغيير…' : 'تغيير كلمة السر'}
        </button>
      </div>

      {message ? (
        <p
          className={`text-xs font-black p-3 rounded-xl border leading-relaxed ${
            message.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
          role="status"
        >
          {message.text}
        </p>
      ) : null}

      <div className="pt-4 border-t border-[#E6E3DC] flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-black text-sm text-[#141517]">تسجيل الخروج</p>
          <p className="text-xs font-bold text-[#5A5E68] mt-0.5">
            بينهي جلسة Supabase وبوابة الجهاز مع بعض وبيخرجك من اللوحة.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogoutAll}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-700 text-xs font-black border border-rose-200 transition-colors"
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
              className={`${inputCls} font-mono`}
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
              className={`${inputCls} font-mono`}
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
              className={`${inputCls} font-mono`}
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
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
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
              className={`${inputCls} font-mono flex-1`}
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
              className={`${inputCls} font-mono flex-1`}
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
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <p className="font-black">{props.dnsCheckResult.message}</p>
              <p className="font-mono mt-1" dir="ltr">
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
                    <p className="font-mono font-black text-xs text-[#141517] truncate" dir="ltr">
                      {dom.name}
                    </p>
                    <p className="text-[10px] font-bold text-[#5A5E68] font-mono mt-0.5" dir="ltr">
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
              <code className="px-1.5 py-0.5 rounded bg-white border border-[#E6E3DC] font-mono text-[11px]" dir="ltr">
                http://localhost:5173
              </code>{' '}
              {t('admin.133')}{' '}
              <code className="px-1.5 py-0.5 rounded bg-white border border-[#E6E3DC] font-mono text-[11px]" dir="ltr">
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
              className={`${inputCls} font-mono flex-1`}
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
      <section className={`${cardSoft} border-rose-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`} aria-label="منطقة الخطر">
        <div>
          <h2 className="font-black text-sm text-rose-800">تصفير طلبات المواقع</h2>
          <p className="text-xs font-bold text-[#5A5E68] mt-0.5">
            بيمسح كل طلبات المواقع الحالية نهائياً — استخدمه بس للتنضيف بعد الاختبار.
          </p>
        </div>
        <button
          type="button"
          onClick={props.onResetOrders}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-700 text-xs font-black border border-rose-200 transition-colors"
        >
          <Trash2 className="w-4 h-4" strokeWidth={1.75} />
          تصفير الطلبات
        </button>
      </section>
    </div>
  );
};
