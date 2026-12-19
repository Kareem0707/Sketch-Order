// Sketch Order — Admin AI ops panel (2026-12-19): config, kill
// switch, quota and telemetry for the Sketch AI surfaces.
// Standalone/lazy; mount inside the admin shell (kelshafie8743 only,
// enforced server-side — this panel only ever sends the token it is
// given and never displays it).
//
// Server contract (integration-owned, defensive parsing here):
//   GET  /api/ai/admin-ops                 -> { config, telemetry }
//   POST /api/ai/admin-ops { action: 'update-config', config }
//   POST /api/ai/admin-ops { action: 'kill-switch', enabled }
//   POST /api/ai/admin-ops { action: 'reset-quota' }
// Without a token the panel runs in local preview mode against
// `initialConfig`/`initialTelemetry` and reports edits through
// onConfigChange — it never pretends a save reached the server.

import { useCallback, useEffect, useId, useState } from 'react';
import { Activity, Gauge, Power, RefreshCw } from 'lucide-react';
import {
  aiErrorMessageAr,
  asRecord,
  getAiJson,
  pickNumber,
  pickRecordArray,
  pickString,
  postAiJson,
} from '../../lib/aiClient';
import {
  AI_FONT,
  AiSpinner,
  AiStatus,
  aiCardCls,
  aiGhostBtnCls,
  aiHintCls,
  aiInputCls,
  aiLabelCls,
  aiPrimaryBtnCls,
  aiRootCls,
} from './aiShared';

export interface AdminAiConfig {
  enabled: boolean;
  killSwitch: boolean;
  model: string;
  dailyQuota: number | null;
  monthlyQuota: number | null;
  perUserDailyLimit: number | null;
  features: Record<string, boolean>;
}

export interface AdminAiFeatureTelemetry {
  feature: string;
  requests: number;
  errors: number;
}

export interface AdminAiTelemetry {
  requestsToday: number | null;
  errorsToday: number | null;
  tokensToday: number | null;
  avgLatencyMs: number | null;
  quotaUsed: number | null;
  quotaLimit: number | null;
  byFeature: AdminAiFeatureTelemetry[];
  recentErrorsAr: string[];
}

export interface AdminAiOpsPanelProps {
  endpoint?: string;
  /** Admin session/JWT. Absent = local preview mode (no server calls). */
  authToken?: string | null;
  initialConfig?: Partial<AdminAiConfig>;
  initialTelemetry?: Partial<AdminAiTelemetry>;
  /** Fetch on mount when a token exists. Default true. */
  fetchOnMount?: boolean;
  disabled?: boolean;
  onConfigChange?: (config: AdminAiConfig) => void;
  onKillSwitch?: (enabled: boolean) => void;
  onError?: (messageAr: string) => void;
}

const FEATURE_LABELS_AR: Record<string, string> = {
  vision: 'أدوات الصور',
  'studio-copilot': 'مساعد الاستوديو',
  'merchant-growth': 'مساعد نمو التاجر',
  'platform-assistant': 'مساعد المنصة',
  'store-concierge': 'مساعد التسوق',
  'template-recommendations': 'ترشيحات القوالب',
};

const DEFAULT_CONFIG: AdminAiConfig = {
  enabled: true,
  killSwitch: false,
  model: '',
  dailyQuota: null,
  monthlyQuota: null,
  perUserDailyLimit: null,
  features: Object.fromEntries(Object.keys(FEATURE_LABELS_AR).map((key) => [key, true])),
};

function parseConfig(raw: unknown, fallback: AdminAiConfig): AdminAiConfig {
  const src = asRecord(raw);
  if (!Object.keys(src).length) return fallback;
  const featuresRaw = asRecord(src.features);
  const features: Record<string, boolean> = { ...fallback.features };
  for (const [key, value] of Object.entries(featuresRaw)) {
    if (typeof value === 'boolean') features[key] = value;
  }
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : fallback.enabled,
    killSwitch: typeof src.killSwitch === 'boolean' ? src.killSwitch : fallback.killSwitch,
    model: pickString(src, ['model'], 120) ?? fallback.model,
    dailyQuota: pickNumber(src, ['dailyQuota']),
    monthlyQuota: pickNumber(src, ['monthlyQuota']),
    perUserDailyLimit: pickNumber(src, ['perUserDailyLimit']),
    features,
  };
}

function parseTelemetry(raw: unknown): AdminAiTelemetry {
  const src = asRecord(raw);
  return {
    requestsToday: pickNumber(src, ['requestsToday', 'requests']),
    errorsToday: pickNumber(src, ['errorsToday', 'errors']),
    tokensToday: pickNumber(src, ['tokensToday', 'tokens']),
    avgLatencyMs: pickNumber(src, ['avgLatencyMs', 'latencyMs']),
    quotaUsed: pickNumber(src, ['quotaUsed', 'used']),
    quotaLimit: pickNumber(src, ['quotaLimit', 'limit']),
    byFeature: pickRecordArray(src, ['byFeature', 'features'], 16).map((row) => ({
      feature: pickString(row, ['feature', 'name', 'id'], 60) ?? '—',
      requests: pickNumber(row, ['requests', 'count']) ?? 0,
      errors: pickNumber(row, ['errors']) ?? 0,
    })),
    recentErrorsAr: pickRecordArray(src, ['recentErrors'], 6)
      .map((row) => pickString(row, ['messageAr', 'message'], 240) ?? '')
      .filter(Boolean),
  };
}

const fmt = (value: number | null): string =>
  value === null ? '—' : Math.round(value).toLocaleString('en-US');

function Switch({
  label,
  hint,
  checked,
  disabled,
  danger,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  danger?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-8 w-14 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9722B] focus-visible:ring-offset-2 disabled:opacity-50 ${
          checked ? (danger ? 'bg-red-600' : 'bg-[#D9722B]') : 'bg-[#D8D3C8] dark:bg-white/20'
        }`}
      >
        <span
          aria-hidden="true"
          className="absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all"
          style={{ insetInlineStart: checked ? '1.75rem' : '0.25rem' }}
        />
      </button>
      <span className="min-w-0">
        <span className="block text-[14px] font-black">{label}</span>
        {hint ? <span className={`${aiHintCls} block`}>{hint}</span> : null}
      </span>
    </div>
  );
}

export function AdminAiOpsPanel({
  endpoint = '/api/ai/admin-ops',
  authToken,
  initialConfig,
  initialTelemetry,
  fetchOnMount = true,
  disabled,
  onConfigChange,
  onKillSwitch,
  onError,
}: AdminAiOpsPanelProps) {
  const [config, setConfig] = useState<AdminAiConfig>(() => ({
    ...DEFAULT_CONFIG,
    ...initialConfig,
    features: { ...DEFAULT_CONFIG.features, ...initialConfig?.features },
  }));
  const [telemetry, setTelemetry] = useState<AdminAiTelemetry>(() => ({
    requestsToday: null, errorsToday: null, tokensToday: null, avgLatencyMs: null,
    quotaUsed: null, quotaLimit: null, byFeature: [], recentErrorsAr: [],
    ...initialTelemetry,
  }));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'info' | 'error' | 'success'>('info');
  const [confirmKill, setConfirmKill] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const modelId = useId();
  const localMode = !authToken;

  const fail = useCallback((error: unknown) => {
    const message = aiErrorMessageAr(error);
    setStatus(message);
    setStatusTone('error');
    onError?.(message);
  }, [onError]);

  const refresh = useCallback(async (silent = false) => {
    if (!authToken) return;
    setBusy(true);
    try {
      const payload = await getAiJson<Record<string, unknown>>(endpoint, { authToken });
      const src = asRecord(payload.result ?? payload);
      setConfig((prev) => parseConfig(src.config, prev));
      setTelemetry(parseTelemetry(src.telemetry));
      if (!silent) {
        setStatus('اتحدّثت البيانات من السيرفر.');
        setStatusTone('success');
      }
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }, [authToken, endpoint, fail]);

  useEffect(() => {
    if (fetchOnMount && authToken) void refresh();
    // Mount-only fetch; refresh identity changes must not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveConfig = async (next: AdminAiConfig, successAr: string) => {
    setConfig(next);
    onConfigChange?.(next);
    if (localMode) {
      setStatus('معاينة محلية: التغيير اتسجّل عندك بس، مفيش اتصال بالسيرفر.');
      setStatusTone('info');
      return;
    }
    setBusy(true);
    try {
      await postAiJson(endpoint, { action: 'update-config', config: next }, { authToken });
      setStatus(successAr);
      setStatusTone('success');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const setKillSwitch = async (enabled: boolean) => {
    setConfirmKill(false);
    const next = { ...config, killSwitch: enabled };
    setConfig(next);
    onConfigChange?.(next);
    onKillSwitch?.(enabled);
    if (localMode) {
      setStatus(enabled ? 'معاينة محلية: مفتاح الإيقاف اتفعّل عندك بس.' : 'معاينة محلية: مفتاح الإيقاف اتلغى عندك بس.');
      setStatusTone('info');
      return;
    }
    setBusy(true);
    try {
      await postAiJson(endpoint, { action: 'kill-switch', enabled }, { authToken });
      setStatus(enabled ? 'اتوقفت كل خدمات الذكاء الاصطناعي فورًا.' : 'رجعت خدمات الذكاء الاصطناعي للشغل.');
      setStatusTone('success');
    } catch (error) {
      setConfig(config);
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const resetQuota = async () => {
    setConfirmReset(false);
    if (localMode) {
      setStatus('معاينة محلية: مفيش حصّة تتصفّر من غير اتصال بالسيرفر.');
      setStatusTone('info');
      return;
    }
    setBusy(true);
    try {
      await postAiJson(endpoint, { action: 'reset-quota' }, { authToken });
      setStatus('اتصفّرت حصّة الاستخدام.');
      setStatusTone('success');
      await refresh(true);
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const quotaPct =
    telemetry.quotaUsed !== null && telemetry.quotaLimit
      ? Math.min(100, Math.max(0, (telemetry.quotaUsed / telemetry.quotaLimit) * 100))
      : null;

  const numberField = (
    label: string,
    value: number | null,
    apply: (next: AdminAiConfig, parsed: number | null) => AdminAiConfig,
  ) => (
    <div>
      <label className={aiLabelCls}>{label}</label>
      <input
        key={value ?? 'none'}
        inputMode="numeric"
        dir="ltr"
        disabled={disabled || busy}
        defaultValue={value ?? ''}
        placeholder="من غير حد"
        aria-label={label}
        onBlur={(event) => {
          const raw = event.target.value.trim();
          const parsed = raw === '' ? null : Number(raw);
          if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
            event.target.value = value === null ? '' : String(value);
            setStatus('القيمة لازم تكون رقم صفر أو أكبر، أو فاضية لمعنى من غير حد.');
            setStatusTone('error');
            return;
          }
          if (parsed !== value) void saveConfig(apply(config, parsed), 'اتحفظ الإعداد.');
        }}
        className={`${aiInputCls} text-end tabular-nums`}
      />
    </div>
  );

  const stats: { label: string; value: string }[] = [
    { label: 'طلبات النهاردة', value: fmt(telemetry.requestsToday) },
    { label: 'أخطاء النهاردة', value: fmt(telemetry.errorsToday) },
    { label: 'توكنز النهاردة', value: fmt(telemetry.tokensToday) },
    { label: 'متوسط زمن الرد', value: telemetry.avgLatencyMs === null ? '—' : `${fmt(telemetry.avgLatencyMs)}ms` },
  ];

  return (
    <section dir="rtl" style={{ fontFamily: AI_FONT }} className={`${aiRootCls} ${aiCardCls}`} aria-label="تشغيل خدمات الذكاء الاصطناعي">
      <div className="flex flex-wrap items-start gap-3">
        <span className="min-w-0 flex-1">
          <h3 className="text-[16px] font-black">تشغيل الذكاء الاصطناعي</h3>
          <p className={`${aiHintCls} mt-1`}>
            {localMode
              ? 'معاينة محلية من غير اتصال بالسيرفر. التغييرات هنا مش بتتطبق على المنصة.'
              : 'إعدادات وإيقاف فوري وحصّة وقياسات كل أسطح الذكاء الاصطناعي.'}
          </p>
        </span>
        <button type="button" disabled={disabled || busy || localMode} onClick={() => void refresh()} className={aiGhostBtnCls}>
          <RefreshCw size={16} aria-hidden="true" />
          تحديث
        </button>
      </div>

      {config.killSwitch ? (
        <div className="mt-3">
          <AiStatus tone="error" message="مفتاح الإيقاف مفعّل: كل خدمات الذكاء الاصطناعي متوقفة على المنصة دلوقتي." />
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-[#E6E3DC] p-3.5 dark:border-white/10">
          <Switch
            label="تشغيل خدمات الذكاء الاصطناعي"
            hint="إيقافها بيخفي الأسطح الذكية ويرجع الشغل اليدوي عادي."
            checked={config.enabled}
            disabled={disabled || busy}
            onChange={(enabled) => void saveConfig({ ...config, enabled }, enabled ? 'اتشغّلت الخدمات.' : 'اتوقفت الخدمات.')}
          />
          <Switch
            label="مفتاح الإيقاف الفوري"
            hint="بيقطع كل الطلبات فورًا مهما كانت الإعدادات التانية."
            checked={config.killSwitch}
            danger
            disabled={disabled || busy}
            onChange={(enabled) => {
              if (enabled) setConfirmKill(true);
              else void setKillSwitch(false);
            }}
          />
          {confirmKill ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-400/30 dark:bg-red-950/40" role="alertdialog" aria-label="تأكيد الإيقاف الفوري">
              <p className="text-[13px] font-black leading-relaxed text-red-900 dark:text-red-100">
                متأكد؟ كل أسطح الذكاء الاصطناعي هتقف فورًا لكل المستخدمين.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => void setKillSwitch(true)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-[13px] font-black text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 disabled:opacity-50">
                  <Power size={16} aria-hidden="true" />
                  أيوه، وقّف الكل
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirmKill(false)} className={aiGhostBtnCls}>
                  إلغاء
                </button>
              </div>
            </div>
          ) : null}

          <div>
            <label className={aiLabelCls} htmlFor={modelId}>الموديل</label>
            <input
              key={config.model}
              id={modelId}
              dir="ltr"
              disabled={disabled || busy}
              defaultValue={config.model}
              placeholder="gemini-flash-lite-latest"
              onBlur={(event) => {
                const model = event.target.value.trim().slice(0, 120);
                if (model !== config.model) void saveConfig({ ...config, model }, 'اتحفظ الموديل.');
              }}
              className={`${aiInputCls} text-end`}
            />
            <p className={`${aiHintCls} mt-1`}>المفتاح نفسه على السيرفر بس، ومش بيظهر هنا أبدًا.</p>
          </div>

          <fieldset>
            <legend className={aiLabelCls}>الأسطح المفعّلة</legend>
            <div className="space-y-3">
              {Object.entries(config.features).map(([key, enabled]) => (
                <Switch
                  key={key}
                  label={FEATURE_LABELS_AR[key] ?? key}
                  checked={enabled}
                  disabled={disabled || busy || config.killSwitch}
                  onChange={(next) =>
                    void saveConfig(
                      { ...config, features: { ...config.features, [key]: next } },
                      'اتحفظ إعداد السطح.',
                    )
                  }
                />
              ))}
            </div>
          </fieldset>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E6E3DC] p-3.5 dark:border-white/10">
            <p className="flex items-center gap-2 text-[14px] font-black">
              <Gauge size={17} className="text-[#D9722B]" aria-hidden="true" />
              الحصّة والحدود
            </p>
            {quotaPct !== null ? (
              <div className="mt-3">
                <div
                  role="progressbar"
                  aria-label="استهلاك الحصّة"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(quotaPct)}
                  className="h-3 overflow-hidden rounded-full bg-[#EDE9E0] dark:bg-white/10"
                >
                  <div
                    className={`h-full rounded-full ${quotaPct >= 90 ? 'bg-red-600' : 'bg-[#D9722B]'}`}
                    style={{ width: `${quotaPct}%` }}
                  />
                </div>
                <p className={`${aiHintCls} mt-1.5 tabular-nums`}>
                  اتستخدم {fmt(telemetry.quotaUsed)} من {fmt(telemetry.quotaLimit)} ({Math.round(quotaPct)}%)
                </p>
              </div>
            ) : (
              <p className={`${aiHintCls} mt-2`}>مفيش بيانات حصّة واصلة من السيرفر لسه.</p>
            )}
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {numberField('حد يومي عام', config.dailyQuota, (c, v) => ({ ...c, dailyQuota: v }))}
              {numberField('حد شهري عام', config.monthlyQuota, (c, v) => ({ ...c, monthlyQuota: v }))}
              {numberField('حد يومي لكل مستخدم', config.perUserDailyLimit, (c, v) => ({ ...c, perUserDailyLimit: v }))}
            </div>
            {confirmReset ? (
              <div className="mt-3 flex flex-wrap items-center gap-2" role="alertdialog" aria-label="تأكيد تصفير الحصّة">
                <span className="text-[13px] font-black">تصفير عدّاد الحصّة الحالي؟</span>
                <button type="button" disabled={busy} onClick={() => void resetQuota()} className={aiPrimaryBtnCls}>أيوه، صفّر</button>
                <button type="button" disabled={busy} onClick={() => setConfirmReset(false)} className={aiGhostBtnCls}>إلغاء</button>
              </div>
            ) : (
              <button type="button" disabled={disabled || busy} onClick={() => setConfirmReset(true)} className={`${aiGhostBtnCls} mt-3`}>
                صفّر عدّاد الحصّة
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-[#E6E3DC] p-3.5 dark:border-white/10">
            <p className="flex items-center gap-2 text-[14px] font-black">
              <Activity size={17} className="text-[#D9722B]" aria-hidden="true" />
              قياسات النهاردة
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-2.5">
              {stats.map((stat) => (
                <div key={stat.label} className="rounded-xl bg-[#FAF9F6] p-3 dark:bg-white/5">
                  <dt className={aiHintCls}>{stat.label}</dt>
                  <dd className="mt-0.5 text-[18px] font-black tabular-nums" dir="ltr">{stat.value}</dd>
                </div>
              ))}
            </dl>
            {telemetry.byFeature.length ? (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[320px] text-start text-[13px] font-bold">
                  <thead>
                    <tr className="border-b border-[#E6E3DC] text-[#5A5E68] dark:border-white/10 dark:text-[#A7ADB8]">
                      <th scope="col" className="py-2 pe-3 text-start font-black">السطح</th>
                      <th scope="col" className="py-2 pe-3 text-start font-black">طلبات</th>
                      <th scope="col" className="py-2 text-start font-black">أخطاء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {telemetry.byFeature.map((row) => (
                      <tr key={row.feature} className="border-b border-[#E6E3DC]/70 last:border-0 dark:border-white/5">
                        <td className="py-2 pe-3">{FEATURE_LABELS_AR[row.feature] ?? row.feature}</td>
                        <td className="py-2 pe-3 tabular-nums">{fmt(row.requests)}</td>
                        <td className="py-2 tabular-nums">{fmt(row.errors)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {telemetry.recentErrorsAr.length ? (
              <ul className="mt-3 list-inside list-disc space-y-1 text-[12px] font-bold leading-relaxed text-red-800 dark:text-red-200">
                {telemetry.recentErrorsAr.map((message) => <li key={message} className="break-words">{message}</li>)}
              </ul>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {busy ? <AiSpinner label="بنكلّم السيرفر…" /> : null}
        <AiStatus message={status} tone={statusTone} />
      </div>
    </section>
  );
}

export default AdminAiOpsPanel;
