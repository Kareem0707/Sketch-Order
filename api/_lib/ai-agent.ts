// Sketch Order — Sketch AI Agent handlers (backend only).
//
// Six handlers, exported for the single api/router.ts to wire
// (this file deliberately does NOT edit the router or any UI):
//
//   visionAnalyze    POST { mode, imageBase64|image|dataUrl, hint?,
//                      storeName?, niche?, lang? }
//                    mode = logo_dna | photo_to_product |
//                           match_inspiration (top-5 templates)
//   studioCopilot    POST { message, context?, lang? }
//                    -> { answer, actions[<=5] } — actions are a
//                    12-item whitelist, validated server-side,
//                    returned for the client to apply; the server
//                    never mutates a store from a model call.
//   merchantAdvisor  POST { storeSlug, tool?, question?, lang? }
//                    tool = audit | ads | whatsapp | pricing
//                    JWT (Supabase bearer / Google credential)
//                    verified; caller must own the store
//                    (tenant_stores.owner_email) or be the platform
//                    admin. Answers grounded in DB rows only.
//   platformAssistant POST { question, lang? }
//                    Live admin_pricing_plans + template count +
//                    platform payment + referral facts.
//   storeConcierge   POST { storeSlug, message, lang? }
//                    Pro/custom stores with the concierge enabled
//                    only; sanitized public products only (no
//                    cost, no hidden, no promo data ever).
//   adminAi          GET  -> config + quota + telemetry
//                    POST { config } -> save kill/quota/features
//                    Platform admin only (the ADMIN_OWNER_EMAIL owner,
//                    via admin-guard verifyAdminDefensive).
//
// Cross-cutting contract for the five AI surfaces:
//   - Turnstile (Stage 1, 2026-12-21): the public surfaces
//     (vision, studio, platform, concierge,
//     template-recommendations) enforce action 'brand_preview_ai'
//     for unauthenticated callers via guardPublicAi below. The
//     ONLY skips are a verified user JWT (verifyUser: Supabase
//     bearer or Google credential) or a verified admin session
//     cookie (auth-verify verifyAdminRequest). Guests mint
//     brand_preview_ai and send it as x-turnstile-token + body
//     turnstileToken; signed-in callers skip the widget.
//     merchantAdvisor is NOT public — it already 401s without a
//     verified owner JWT (its client sends no Turnstile token),
//     so it keeps that contract unchanged. adminAi stays
//     cookie-only, no Turnstile.
//   - Same-origin, durable rate limit (existing enforceRateLimit),
//     admin_settings `ai_config` kill-switch/feature/quota gate,
//     best-effort ai_usage_logs telemetry. ALL of it works before
//     supabase/ai-agent-os-upgrade.sql is applied: missing table /
//     row / service config degrades to defaults + in-memory
//     counters, never to a dead endpoint.
//   - Gemini via gemini-core (flash-lite default, <=6s, cache).
//     Kill switch, quota exhaustion, no key, timeout or invalid
//     model output ALL answer the deterministic local fallback
//     with source:'local' (+ aiDisabled/quotaExceeded flags) —
//     a 200 the UI can always render, never a dead end.
//   - Response envelope: { ok:true, source:'gemini'|'cache'|
//     'local', cached?, aiDisabled?, quotaExceeded?, model?,
//     data:{...}, ...data } (data spread at top level too, same
//     shape as brand-preview/analyze-niche). Errors:
//     { ok:false, errorCode, messageAr }.
//   - Untrusted text only ever enters prompts inside OWASP
//     delimiters (ai-guardrails wrapUntrusted); every model string
//     is sanitizeAiText'd on the way out (banned label + admin
//     jargon stripped). Usage logs store hashes/counts only —
//     never prompts, answers, emails or IPs.
import {
  fetchWithTimeout,
  isPlatformAdminEmail,
  isSameOrigin,
  parseBody,
  str,
  supabaseAnonKeyFromEnv,
  supabaseRest,
  supabaseServiceConfig,
  supabaseUrlFromEnv,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from './server.ts';
import { enforceRateLimit } from './rate-limit.ts';
import { platformPaymentSettings } from './platform-payment-settings.ts';
import { enforceTurnstile } from './turnstile.ts';
import { verifyAdminRequest } from './auth-verify.ts';
import { safeApiError } from './safe-error.ts';
import {
  adminAuthFailure,
  logAdminAudit,
  upsertAdminSettings,
  verifyAdminDefensive,
} from './admin-guard.ts';
import { normalizePhoneEg, normalizeSlug } from './normalize.ts';
import {
  enabledMethods,
  fetchStoreRow,
  isEconomyRow,
  num,
  obj,
  productsOf,
  resolvePaymentSettings,
  stockOf,
  type Row,
} from './store-order-core.ts';
import {
  callGemini,
  clearGeminiCache,
  geminiCacheStats,
  geminiConfigured,
  resolveGeminiModel,
  type GeminiResult,
} from './gemini-core.ts';
import {
  buildSystemInstruction,
  normalizeHexColor,
  pickReadableAccent,
  redactPii,
  sanitizeAiLine,
  sanitizeAiList,
  sanitizeAiText,
  sanitizeUntrustedInput,
  sha256Hex,
  validateVisionImage,
  wrapUntrusted,
} from './ai-guardrails.ts';
import { TEMPLATE_CATALOG_SLUGS } from '../../config/template-catalog.ts';
import {
  REFERRAL_DISCOUNT_PCT,
  REFERRAL_UNLOCK_THRESHOLD,
} from '../../config/referral.ts';
import {
  SPECIAL_BLUEPRINTS,
  STANDARD_FAMILY_BLUEPRINTS,
  type TemplateBlueprint,
} from '../../src/data/template-blueprints.ts';

type Lang = 'ar' | 'en';
export type AiFeature = 'vision' | 'studio' | 'merchant' | 'platform' | 'concierge';
type AiSource = 'gemini' | 'cache' | 'local';

const langOf = (body: Row): Lang => (body.lang === 'en' ? 'en' : 'ar');
const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n)
    ? Math.min(max, Math.max(min, Math.floor(n)))
    : fallback;
};

// ---------------------------------------------------------------------------
// ai_config (admin_settings) — kill switch, feature flags, quotas.
// Works pre-SQL: admin_settings already exists; a missing row, a
// missing service config or a failed read all mean DEFAULTS
// (enabled), and ai_usage_logs absence degrades quota/telemetry to
// in-memory counters. Config reads are cached 15s per instance so
// the kill switch costs no DB hit per request; an admin POST
// updates the cache immediately on the instance that served it.
// ---------------------------------------------------------------------------

export interface AiConfig {
  /** Master switch. false (or killSwitch true) = no Gemini calls. */
  enabled: boolean;
  killSwitch: boolean;
  features: Record<AiFeature, boolean>;
  /** Max Gemini-served requests per identity per UTC day, per
   *  feature. 0 = feature answers local-only. Cache hits and local
   *  fallbacks never consume quota. */
  quotas: Record<AiFeature, number>;
  /** Max Gemini-served requests across all features/identities
   *  per UTC day (best-effort; exact once ai_usage_logs exists). */
  globalDailyQuota: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const AI_CONFIG_KEY = 'ai_config';

export const DEFAULT_AI_CONFIG: AiConfig = {
  enabled: true,
  killSwitch: false,
  features: { vision: true, studio: true, merchant: true, platform: true, concierge: true },
  quotas: { vision: 30, studio: 60, merchant: 60, platform: 100, concierge: 200 },
  globalDailyQuota: 2000,
  updatedAt: null,
  updatedBy: null,
};

const AI_FEATURES: readonly AiFeature[] = [
  'vision', 'studio', 'merchant', 'platform', 'concierge',
];

/** Whitelist-sanitize a config from DB or an admin POST body.
 *  Unknown keys (including any model override — Pro stays env-only)
 *  are dropped. Partial input merges over `base`. */
export function sanitizeAiConfig(raw: unknown, base: AiConfig = DEFAULT_AI_CONFIG): AiConfig {
  const r = obj(raw);
  const featuresIn = obj(r.features);
  const quotasIn = obj(r.quotas);
  const features = { ...base.features };
  const quotas = { ...base.quotas };
  for (const feature of AI_FEATURES) {
    if (typeof featuresIn[feature] === 'boolean') {
      features[feature] = featuresIn[feature] as boolean;
    }
    if (quotasIn[feature] !== undefined) {
      quotas[feature] = clampInt(quotasIn[feature], 0, 100_000, quotas[feature]);
    }
  }
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : base.enabled,
    killSwitch: typeof r.killSwitch === 'boolean' ? r.killSwitch : base.killSwitch,
    features,
    quotas,
    globalDailyQuota:
      r.globalDailyQuota !== undefined
        ? clampInt(r.globalDailyQuota, 0, 1_000_000, base.globalDailyQuota)
        : base.globalDailyQuota,
    updatedAt: str(r.updatedAt, 40) || base.updatedAt,
    // Never an email: legacy stored values (the owner address)
    // normalize to the fixed actor label on read.
    updatedBy: (() => {
      const raw = str(r.updatedBy, 200);
      if (!raw) return base.updatedBy;
      return raw.includes('@') ? 'platform-admin' : raw;
    })(),
  };
}

let configCache: { expiresAt: number; config: AiConfig } | null = null;
const CONFIG_CACHE_MS = 15_000;

export async function getAiConfig(force = false): Promise<AiConfig> {
  if (!force && configCache && configCache.expiresAt > Date.now()) {
    return configCache.config;
  }
  let config = DEFAULT_AI_CONFIG;
  const cfg = supabaseServiceConfig();
  if (cfg) {
    const res = await supabaseRest(
      cfg,
      `admin_settings?key=eq.${AI_CONFIG_KEY}&select=value&limit=1`,
      {},
      2500,
    );
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      config = sanitizeAiConfig(obj(res.data[0]).value);
    }
  }
  configCache = { expiresAt: Date.now() + CONFIG_CACHE_MS, config };
  return config;
}

const aiDisabledFor = (config: AiConfig, feature: AiFeature): boolean =>
  !config.enabled || config.killSwitch || !config.features[feature];

// ---------------------------------------------------------------------------
// Usage logs + quota (best-effort, pre-SQL safe)
// ---------------------------------------------------------------------------

let usageLogsUnavailableUntil = 0;
const USAGE_LOG_RETRY_MS = 10 * 60 * 1000;
/** In-memory daily Gemini counter: the pre-SQL quota floor. Keyed
 *  `${utcDay}:${feature}:${identityHash}` (+ a global key). */
const memoryUsage = new Map<string, number>();

const utcDay = (): string => new Date().toISOString().slice(0, 10);
const identityHashOf = (identity: string): string =>
  sha256Hex(`ai-identity:${identity}`).slice(0, 32);

function memoryCount(key: string): number {
  return memoryUsage.get(key) ?? 0;
}
function memoryBump(key: string): void {
  if (memoryUsage.size > 5000) {
    const today = utcDay();
    for (const k of memoryUsage.keys()) {
      if (!k.startsWith(today)) memoryUsage.delete(k);
    }
  }
  memoryUsage.set(key, memoryCount(key) + 1);
}

interface UsageRecord {
  feature: AiFeature;
  identity: string;
  storeSlug?: string;
  source: AiSource | 'blocked';
  model?: string;
  ok: boolean;
  errorCode?: string | null;
  latencyMs?: number;
  usage?: GeminiResult['usage'];
}

/** Fire-and-forget telemetry. Never throws, never delays the answer
 *  by more than the REST timeout, and stops trying for 10 minutes
 *  after a schema error (table not migrated yet). */
async function recordAiUsage(record: UsageRecord): Promise<void> {
  const day = utcDay();
  const identityHash = identityHashOf(record.identity);
  if (record.source === 'gemini') {
    memoryBump(`${day}:${record.feature}:${identityHash}`);
    memoryBump(`${day}:global:all`);
  }
  const cfg = supabaseServiceConfig();
  if (!cfg || Date.now() < usageLogsUnavailableUntil) return;
  const res = await supabaseRest(
    cfg,
    'ai_usage_logs',
    {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        feature: record.feature,
        identity_hash: identityHash,
        store_slug: record.storeSlug || null,
        source: record.source,
        model: record.model || null,
        ok: record.ok,
        error_code: record.errorCode || null,
        latency_ms:
          typeof record.latencyMs === 'number'
            ? Math.round(record.latencyMs)
            : null,
        prompt_tokens: record.usage?.promptTokens ?? null,
        output_tokens: record.usage?.outputTokens ?? null,
        total_tokens: record.usage?.totalTokens ?? null,
        metadata: {},
      }),
    },
    1500,
  );
  if (!res.ok) {
    const code = str(obj(res.data).code, 40);
    if (res.status === 404 || code === 'PGRST205' || code === '42P01') {
      usageLogsUnavailableUntil = Date.now() + USAGE_LOG_RETRY_MS;
    }
  }
}

/**
 * Gemini-served count today for one identity+feature. Exact via
 * the ai_usage_today RPC once the SQL lands; bounded select as the
 * intermediate; in-memory floor always. Returns the MAX of the
 * durable and memory counts so neither layer under-counts.
 */
async function usageToday(
  feature: AiFeature,
  identity: string,
  cap: number,
): Promise<number> {
  const identityHash = identityHashOf(identity);
  const memory = memoryCount(`${utcDay()}:${feature}:${identityHash}`);
  const cfg = supabaseServiceConfig();
  if (!cfg || Date.now() < usageLogsUnavailableUntil) return memory;
  const rpc = await supabaseRest(
    cfg,
    'rpc/ai_usage_today',
    {
      method: 'POST',
      body: JSON.stringify({
        p_identity_hash: identityHash,
        p_feature: feature,
      }),
    },
    1500,
  );
  if (rpc.ok) {
    const raw: unknown = Array.isArray(rpc.data) ? rpc.data[0] : rpc.data;
    const count =
      typeof raw === 'number'
        ? raw
        : typeof raw === 'object' && raw !== null
          ? Number(obj(raw).ai_usage_today ?? obj(raw).count)
          : NaN;
    if (Number.isFinite(count)) return Math.max(memory, Math.floor(count));
  }
  const rpcCode = str(obj(rpc.data).code, 40);
  if (rpc.status === 404 || rpcCode === 'PGRST202' || rpcCode === '42883') {
    // RPC not migrated yet: bounded select over today's rows.
    const since = `${utcDay()}T00:00:00.000Z`;
    const res = await supabaseRest(
      cfg,
      `ai_usage_logs?feature=eq.${feature}&identity_hash=eq.${identityHash}` +
        `&source=eq.gemini&created_at=gte.${encodeURIComponent(since)}` +
        `&select=id&limit=${Math.min(1001, Math.max(1, cap + 1))}`,
      {},
      1500,
    );
    if (res.ok && Array.isArray(res.data)) {
      return Math.max(memory, res.data.length);
    }
    const code = str(obj(res.data).code, 40);
    if (res.status === 404 || code === 'PGRST205' || code === '42P01') {
      usageLogsUnavailableUntil = Date.now() + USAGE_LOG_RETRY_MS;
    }
  }
  return memory;
}

interface AiGate {
  config: AiConfig;
  disabled: boolean;
  quotaExceeded: boolean;
  /** Pass to callGemini.beforeNetwork: runs the durable quota
   *  check only on a cache miss. Sets quotaExceeded on refusal. */
  beforeNetwork: () => Promise<boolean>;
}

/**
 * Kill/quota gate for one request. `disabled` is known up front
 * (handler skips Gemini entirely); quota is checked lazily inside
 * beforeNetwork so cache hits stay free. The in-memory floor is
 * checked synchronously there too, so quota still binds pre-SQL
 * on a warm instance.
 */
/** Shared kill-switch/quota gate for LLM surfaces outside this
 *  module (brand-preview analyze-niche): same ai_config, same
 *  per-identity + global quotas, cache hits stay free. */
export async function aiGateExternal(
  feature: AiFeature,
  identity: string,
): Promise<{ disabled: boolean; beforeNetwork: () => Promise<boolean> }> {
  const gate = await aiGate(feature, identity);
  return { disabled: gate.disabled, beforeNetwork: gate.beforeNetwork };
}

export async function recordAiUsageExternal(
  feature: AiFeature,
  identity: string,
  source: string,
  ok: boolean,
): Promise<void> {
  await recordAiUsage({ feature, identity, source: source as AiSource, ok });
}

async function aiGate(feature: AiFeature, identity: string): Promise<AiGate> {
  const config = await getAiConfig();
  const gate: AiGate = {
    config,
    disabled: aiDisabledFor(config, feature),
    quotaExceeded: false,
    beforeNetwork: async () => {
      const quota = config.quotas[feature];
      const identityHash = identityHashOf(identity);
      const memory = memoryCount(`${utcDay()}:${feature}:${identityHash}`);
      const globalMemory = memoryCount(`${utcDay()}:global:all`);
      if (
        quota <= 0 ||
        memory >= quota ||
        globalMemory >= config.globalDailyQuota
      ) {
        gate.quotaExceeded = true;
        return false;
      }
      const durable = await usageToday(feature, identity, quota);
      if (durable >= quota) {
        gate.quotaExceeded = true;
        return false;
      }
      return true;
    },
  };
  return gate;
}

// ---------------------------------------------------------------------------
// Shared handler plumbing
// ---------------------------------------------------------------------------

function fail(
  res: ApiResponse,
  status: number,
  errorCode: string,
  messageAr: string,
  extra: Row = {},
): void {
  res.status(status).json({ ok: false, errorCode, messageAr, ...extra });
}

/** Same-origin + POST + JSON body, or the error is already sent. */
function postBody(req: ApiRequest, res: ApiResponse): Row | null {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (!isSameOrigin(req)) {
    fail(res, 403, 'cross_origin', 'الطلب ده من مصدر غير مسموح.');
    return null;
  }
  if (req.method !== 'POST') {
    fail(res, 405, 'method_not_allowed', 'الطريقة دي مش مدعومة.');
    return null;
  }
  const body = parseBody(req);
  if (!body) {
    fail(res, 400, 'bad_body', 'بيانات الطلب مش سليمة — حاول تاني.');
    return null;
  }
  return body;
}

interface AnswerMeta {
  source: AiSource;
  gate?: AiGate;
  model?: string;
  latencyMs?: number;
}

/** Success envelope: nested data + top-level spread (analyze-niche
 *  shape), with honest source/disabled/quota flags. */
function answer(res: ApiResponse, data: Row, meta: AnswerMeta): void {
  res.status(200).json({
    ok: true,
    source: meta.source,
    ...(meta.source === 'cache' ? { cached: true } : {}),
    ...(meta.gate?.disabled ? { aiDisabled: true } : {}),
    ...(meta.gate?.quotaExceeded ? { quotaExceeded: true } : {}),
    ...(meta.model ? { model: meta.model } : {}),
    ...(typeof meta.latencyMs === 'number'
      ? { latencyMs: Math.round(meta.latencyMs) }
      : {}),
    data,
    ...data,
  });
}

/** Source for a finished Gemini attempt: model answer, cache, or
 *  the handler's local fallback (any failure). */
const sourceOf = (result: GeminiResult | null): AiSource =>
  result?.ok ? (result.source === 'cache' ? 'cache' : 'gemini') : 'local';

/**
 * Shared entry guard for the public AI surfaces (vision, studio,
 * platform, concierge, template-recommendations). Unauthenticated
 * callers must pass Turnstile action 'brand_preview_ai' (exact
 * 403 { ok:false, code:'turnstile_failed', messageAr } shape via
 * enforceTurnstile, reading body turnstileToken /
 * cf-turnstile-response or the x-turnstile-token header from the
 * already-parsed body — no re-parse). The only skips: a verified
 * user JWT (verifyUser) or a verified admin session cookie
 * (verifyAdminRequest). A present-but-invalid credential/cookie
 * grants nothing and falls through to Turnstile. Returns the
 * verified user email (quota/rate-limit identity) or null for
 * admin-cookie and Turnstile callers — the admin address is
 * never used as an identity or serialized.
 */
async function guardPublicAi(
  req: ApiRequest,
  res: ApiResponse,
  body: Row,
): Promise<{ ok: boolean; email: string | null }> {
  const [user, admin] = await Promise.all([
    verifyUser(req, body).catch(() => null),
    verifyAdminRequest(req).catch(() => null),
  ]);
  if (user?.email) return { ok: true, email: user.email };
  if (admin?.ok) return { ok: true, email: null };
  const ok = await enforceTurnstile(req, res, body, 'brand_preview_ai');
  return { ok, email: null };
}

const clientBucketIp = (req: ApiRequest): string => {
  const vercel = str(req.headers['x-vercel-forwarded-for'], 200).split(',')[0]?.trim();
  if (vercel && /^[0-9a-fA-F:.]{3,45}$/.test(vercel)) return vercel.toLowerCase();
  const e = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  if (e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production') return 'unknown';
  const forwarded = str(req.headers['x-forwarded-for'], 200).split(',')[0]?.trim();
  const real = str(req.headers['x-real-ip'], 64).trim();
  const ip = (forwarded || real || '').slice(0, 64);
  return /^[0-9a-fA-F.:]+$/.test(ip) ? ip.toLowerCase() : 'unknown';
};

/** Service-role GET with anon fallback for public-read tables
 *  (admin_pricing_plans). Returns rows or null. Never throws. */
async function restSelect(
  path: string,
  ms = 3000,
): Promise<Record<string, unknown>[] | null> {
  const cfg: SupabaseConfig | null = supabaseServiceConfig();
  if (cfg) {
    const res = await supabaseRest(cfg, path, {}, ms);
    return res.ok && Array.isArray(res.data)
      ? (res.data as Record<string, unknown>[])
      : null;
  }
  const url = supabaseUrlFromEnv();
  const apikey = supabaseAnonKeyFromEnv();
  if (!url || !apikey) return null;
  try {
    const res = await fetchWithTimeout(
      `${url}/rest/v1/${path}`,
      { headers: { apikey, Authorization: `Bearer ${apikey}` } },
      ms,
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as unknown;
    return Array.isArray(data) ? (data as Record<string, unknown>[]) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// visionAnalyze — logo_dna | photo_to_product | match_inspiration
// ---------------------------------------------------------------------------

export type VisionMode = 'logo_dna' | 'photo_to_product' | 'match_inspiration';
const VISION_MODES: readonly VisionMode[] = [
  'logo_dna', 'photo_to_product', 'match_inspiration',
];

const NICHE_KEYWORDS: readonly (readonly [string, RegExp])[] = [
  ['perfume', /عطر|عود|مسك|perfume|oud|fragrance/i],
  ['food', /أكل|مطعم|برجر|بيتزا|قهوة|كافيه|food|burger|coffee|restaurant/i],
  ['footwear', /كوتشي|حذاء|سنيكرز|shoes|sneaker/i],
  ['electronics', /موبايل|لابتوب|سماعة|إلكترون|phone|laptop|gadget|tech/i],
  ['watches', /ساعة|watch/i],
  ['jewelry', /دهب|ذهب|خاتم|سلسلة|jewel|gold/i],
  ['beauty', /مكياج|بشرة|تجميل|skincare|beauty|makeup/i],
  ['kids', /أطفال|لعبة|kids|toys/i],
  ['handmade', /هاند|يدوي|handmade|craft/i],
  ['fashion', /ملابس|هودي|تيشيرت|عبايات|فساتين|fashion|hoodie|shirt|clothing/i],
];

function nicheFromText(text: string): string {
  for (const [niche, re] of NICHE_KEYWORDS) {
    if (re.test(text)) return niche;
  }
  return 'general';
}

interface InspirationAttributes {
  niche: string;
  tone: string;
  colors: string[];
  layoutKeywords: string[];
  summary: string;
}

const TONE_AR: Record<string, string> = {
  bold: 'جريء', minimal: 'بسيط ونضيف', luxury: 'فخم', playful: 'مرح',
  warm: 'دافي', technical: 'تقني', editorial: 'تحريري راقي', street: 'ستريت',
  classic: 'كلاسيك', modest: 'عبايات وفساتين', sporty: 'رياضي', cozy: 'مريح ودافي',
  fresh: 'فريش', dark: 'داكن وسينمائي', premium: 'بريميوم', friendly: 'ودود',
  urgent: 'حماسي', artisanal: 'حرفي', scientific: 'دقيق', romantic: 'رومانسي',
  youthful: 'شبابي', professional: 'احترافي', eco: 'طبيعي', nostalgic: 'نوستالجي',
};

/** Slug-token synonyms per niche, for catalog scoring. */
const NICHE_SLUG_TOKENS: Record<string, readonly string[]> = {
  perfume: ['perfume', 'oud'],
  food: ['coffee', 'burger', 'bakery', 'sweets', 'juice', 'shawarma', 'sushi', 'restaurant', 'food'],
  fashion: ['fashion', 'tees', 'hoodie', 'denim', 'streetwear', 'boutique', 'oversized', 'joggers', 'cargo', 'tracksuits', 'shirts', 'shorts', 'jackets', 'modimal', 'ourfit'],
  footwear: ['sneaker', 'shoes', 'kicks'],
  electronics: ['electronics', 'tech', 'gaming', 'volt', 'saas'],
  watches: ['watch'],
  jewelry: ['jewelers', 'jewelry'],
  beauty: ['beauty', 'skincare', 'glowy', 'glowify'],
  kids: ['kids', 'baby', 'toys', 'kiddo'],
  handmade: ['handmade', 'craft'],
};

/**
 * Deterministic top-5 template match. Entries are ALWAYS real
 * catalog template ids: the 10 Special blueprints (their ids are
 * catalog slugs) scored on niche/tone/layout, plus every catalog
 * slug scored on niche synonyms + keyword tokens. The 16 standard
 * family blueprints are style signals, not templates, so they
 * boost slugs sharing their name tokens instead of appearing as
 * un-openable pseudo-templates. Specials are Pro-only — flagged,
 * never hidden. Exactly 5, model or no model.
 */
export function matchTemplatesTop5(
  attrs: InspirationAttributes,
): Record<string, unknown>[] {
  const keywords = new Set(
    [attrs.niche, attrs.tone, ...attrs.layoutKeywords]
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );
  const blueprintScore = (blueprint: TemplateBlueprint): number => {
    let score = 0;
    if (blueprint.nativeNiche === attrs.niche) score += 40;
    if (blueprint.tone === attrs.tone) score += 25;
    for (const widget of blueprint.widgets) {
      if (keywords.has(widget) || [...keywords].some((k) => widget.includes(k))) {
        score += 6;
      }
    }
    return score;
  };
  const familySignals = STANDARD_FAMILY_BLUEPRINTS.map((blueprint) => ({
    tokens: new Set(
      `${blueprint.id} ${blueprint.name}`.toLowerCase().split(/[^a-z0-9]+/),
    ),
    score: blueprintScore(blueprint),
  })).filter((signal) => signal.score > 0);
  const nicheTokens = NICHE_SLUG_TOKENS[attrs.niche] ?? [];
  const scored: { id: string; score: number; blueprint: TemplateBlueprint | null }[] = [];
  const specialIds = new Set<string>();
  for (const blueprint of SPECIAL_BLUEPRINTS) {
    if (!TEMPLATE_CATALOG_SLUGS.has(blueprint.id)) continue;
    specialIds.add(blueprint.id);
    scored.push({
      id: blueprint.id,
      // Flagship first on ties.
      score: blueprintScore(blueprint) + 4,
      blueprint,
    });
  }
  for (const slug of TEMPLATE_CATALOG_SLUGS) {
    if (specialIds.has(slug)) continue;
    const tokens = slug.split('-');
    let score = 0;
    for (const token of tokens) {
      if (keywords.has(token)) score += 18;
      if (nicheTokens.includes(token)) score += 30;
    }
    for (const signal of familySignals) {
      if (tokens.some((token) => signal.tokens.has(token))) {
        score += signal.score * 0.3;
      }
    }
    // Small deterministic spread so the fallback top-5 is stable
    // and varied instead of alphabetical.
    score += (sha256Hex(slug).charCodeAt(0) % 7) / 10;
    scored.push({ id: slug, score, blueprint: null });
  }
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored.slice(0, 5).map((entry, index) => {
    const special = entry.blueprint?.kind === 'special';
    const name = entry.blueprint
      ? entry.blueprint.name
      : entry.id
          .split('-')
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' ');
    const reasonBits: string[] = [];
    if (entry.blueprint?.nativeNiche === attrs.niche && attrs.niche !== 'general') {
      reasonBits.push('مصمم أصلًا لمجالك');
    }
    if (entry.blueprint?.tone === attrs.tone) {
      reasonBits.push(`نفس روح ${TONE_AR[attrs.tone] ?? attrs.tone} اللي في صورتك`);
    }
    if (special) reasonBits.push('قالب Special بتجربة سينمائية (باقة Pro)');
    if (reasonBits.length === 0) {
      reasonBits.push('قريب من ألوان وترتيب الصورة اللي بعتّها');
    }
    return {
      rank: index + 1,
      templateId: entry.id,
      name,
      kind: special ? 'special' : 'standard',
      specialProOnly: special,
      score: Math.round(entry.score * 10) / 10,
      reasonAr: sanitizeAiLine(reasonBits.join(' — '), 160),
    };
  });
}

const VISION_SCHEMAS: Record<VisionMode, Record<string, unknown>> = {
  logo_dna: {
    type: 'OBJECT',
    properties: {
      brandNameGuess: { type: 'STRING' },
      colors: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            hex: { type: 'STRING' },
            role: { type: 'STRING' },
          },
          required: ['hex'],
        },
      },
      typographyStyle: { type: 'STRING' },
      mood: { type: 'ARRAY', items: { type: 'STRING' } },
      suggestedTagline: { type: 'STRING' },
      summary: { type: 'STRING' },
    },
    required: ['colors', 'mood', 'summary'],
  },
  photo_to_product: {
    type: 'OBJECT',
    properties: {
      title: { type: 'STRING' },
      description: { type: 'STRING' },
      category: { type: 'STRING' },
      tags: { type: 'ARRAY', items: { type: 'STRING' } },
      colors: { type: 'ARRAY', items: { type: 'STRING' } },
      sizes: { type: 'ARRAY', items: { type: 'STRING' } },
      suggestedPriceEgp: { type: 'NUMBER' },
      altText: { type: 'STRING' },
    },
    required: ['title', 'description', 'category'],
  },
  match_inspiration: {
    type: 'OBJECT',
    properties: {
      niche: { type: 'STRING' },
      tone: { type: 'STRING' },
      colors: { type: 'ARRAY', items: { type: 'STRING' } },
      layoutKeywords: { type: 'ARRAY', items: { type: 'STRING' } },
      summary: { type: 'STRING' },
    },
    required: ['niche', 'tone', 'summary'],
  },
};

const VISION_TASKS: Record<VisionMode, string> = {
  logo_dna:
    'Analyse this logo image. Return its colour palette as hex codes with roles (primary/accent/background/text), the typography style, 3-5 mood words, a guessed brand name only if legible in the image, and a short Arabic summary. Do not invent text that is not visible.',
  photo_to_product:
    'Turn this product photo into a sellable product listing in Egyptian Arabic: a short title, a 1-2 sentence description of what is actually visible, a category, up to 6 tags, visible colours, visible sizes only if readable, and a realistic suggested price in EGP for the Egyptian market. Never claim features, materials or brands you cannot see.',
  match_inspiration:
    'Analyse this inspiration image (a storefront/design screenshot or product scene). Return the niche (one of fashion, food, perfume, electronics, footwear, jewelry, watches, beauty, kids, handmade, general), the dominant tone (one of bold, minimal, luxury, playful, warm, technical, editorial, street, classic, sporty, cozy, fresh, dark, premium, friendly, youthful, professional), dominant hex colours, layout keywords (e.g. hero-cta, product-grid, menu-list, lookbook-panels, ticker-marquee), and a short Arabic summary.',
};

function visionFallback(
  mode: VisionMode,
  hint: string,
  storeName: string,
  nicheHint: string,
): Row {
  const niche = nicheHint || nicheFromText(`${hint} ${storeName}`);
  if (mode === 'logo_dna') {
    const palette = ['#111827', '#f59e0b', '#f8fafc'];
    return {
      mode,
      brandNameGuess: storeName || '',
      colors: palette.map((hex, i) => ({
        hex,
        role: ['primary', 'accent', 'background'][i] ?? 'accent',
      })),
      palette,
      accentColor: pickReadableAccent(palette),
      typographyStyle: 'خط عربي واضح وبسيط',
      mood: ['واضح', 'موثوق', 'عصري'],
      suggestedTagline: '',
      summary:
        'التحليل البصري مش متاح دلوقتي، فدي لوحة ألوان آمنة كبداية — عدّلها من الاستوديو أو حاول تاني بعد شوية.',
      confidence: 'low',
    };
  }
  if (mode === 'photo_to_product') {
    const title = sanitizeAiLine(hint, 80) || 'منتج جديد';
    return {
      mode,
      title,
      description:
        'وصف مبدئي — راجعه وعدّله قبل النشر، وضيف المقاسات والألوان المتاحة فعليًا.',
      category: niche === 'general' ? 'منتجات متنوعة' : niche,
      tags: [],
      colors: [],
      sizes: [],
      suggestedPriceEgp: null,
      altText: title,
      confidence: 'low',
    };
  }
  const attrs: InspirationAttributes = {
    niche,
    tone: 'minimal',
    colors: [],
    layoutKeywords: [],
    summary:
      'التحليل البصري مش متاح دلوقتي، فالترشيحات دي مبنية على وصفك — حاول تاني بعد شوية لنتيجة أدق.',
  };
  return {
    mode,
    attributes: attrs,
    matches: matchTemplatesTop5(attrs),
    summary: attrs.summary,
    confidence: 'low',
  };
}

function sanitizeVisionResult(
  mode: VisionMode,
  raw: unknown,
  hint: string,
  storeName: string,
  nicheHint: string,
): Row | null {
  const r = obj(raw);
  if (Object.keys(r).length === 0) return null;
  if (mode === 'logo_dna') {
    const colors: { hex: string; role: string }[] = [];
    if (Array.isArray(r.colors)) {
      for (const item of r.colors) {
        const hex = normalizeHexColor(obj(item).hex);
        if (hex && !colors.some((c) => c.hex === hex)) {
          colors.push({ hex, role: sanitizeAiLine(obj(item).role, 24) || 'accent' });
        }
        if (colors.length >= 6) break;
      }
    }
    if (colors.length === 0) return null;
    const palette = colors.map((c) => c.hex);
    return {
      mode,
      brandNameGuess: sanitizeAiLine(r.brandNameGuess, 60) || storeName,
      colors,
      palette,
      accentColor: pickReadableAccent(palette),
      typographyStyle: sanitizeAiLine(r.typographyStyle, 80),
      mood: sanitizeAiList(r.mood, 5, 32),
      suggestedTagline: sanitizeAiLine(r.suggestedTagline, 90),
      summary: sanitizeAiText(r.summary, 400),
      confidence: 'high',
    };
  }
  if (mode === 'photo_to_product') {
    const title = sanitizeAiLine(r.title, 90);
    if (!title) return null;
    const price = num(r.suggestedPriceEgp);
    return {
      mode,
      title,
      description: sanitizeAiText(r.description, 500),
      category: sanitizeAiLine(r.category, 48) || 'منتجات متنوعة',
      tags: sanitizeAiList(r.tags, 6, 32),
      colors: sanitizeAiList(r.colors, 6, 32),
      sizes: sanitizeAiList(r.sizes, 8, 16),
      suggestedPriceEgp:
        price !== null && price >= 10 && price <= 1_000_000
          ? Math.round(price)
          : null,
      altText: sanitizeAiLine(r.altText, 120) || title,
      confidence: 'high',
    };
  }
  const nicheRaw = sanitizeAiLine(r.niche, 32).toLowerCase();
  const attrs: InspirationAttributes = {
    niche: NICHE_KEYWORDS.some(([n]) => n === nicheRaw) || nicheRaw === 'general'
      ? nicheRaw
      : nicheHint || nicheFromText(hint),
    tone: sanitizeAiLine(r.tone, 32).toLowerCase() || 'minimal',
    colors: (Array.isArray(r.colors) ? r.colors : [])
      .map((c) => normalizeHexColor(c))
      .filter(Boolean)
      .slice(0, 6),
    layoutKeywords: sanitizeAiList(r.layoutKeywords, 8, 32).map((k) =>
      k.toLowerCase(),
    ),
    summary: sanitizeAiText(r.summary, 400),
  };
  return {
    mode,
    attributes: attrs,
    matches: matchTemplatesTop5(attrs),
    summary: attrs.summary,
    confidence: 'high',
  };
}

export async function visionAnalyze(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  const body = postBody(req, res);
  if (!body) return;
  try {
    const modeRaw = str(body.mode, 40);
    const mode = (VISION_MODES as readonly string[]).includes(modeRaw)
      ? (modeRaw as VisionMode)
      : null;
    if (!mode) {
      fail(res, 400, 'validation', 'نوع التحليل مش معروف — اختار logo_dna أو photo_to_product أو match_inspiration.');
      return;
    }
    const image = validateVisionImage(
      body.imageBase64 ?? body.image ?? body.dataUrl,
    );
    if (!image.ok) {
      fail(res, 400, image.errorCode, image.messageAr);
      return;
    }
    const hint = sanitizeUntrustedInput(body.hint ?? body.description, 300);
    const storeName = sanitizeAiLine(body.storeName, 80);
    const nicheHint = nicheFromText(
      `${str(body.niche, 40)} ${hint}`,
    ) === 'general' && !str(body.niche, 40)
      ? ''
      : nicheFromText(`${str(body.niche, 40)} ${hint}`);
    const guard = await guardPublicAi(req, res, body);
    if (!guard.ok) return;
    const identity = guard.email ?? `ip:${clientBucketIp(req)}`;
    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'ai-vision',
        limit: 20,
        windowSec: 600,
        identity,
      }))
    ) {
      return;
    }
    const gate = await aiGate('vision', identity);
    const fallback = visionFallback(mode, hint, storeName, nicheHint);
    let result: GeminiResult | null = null;
    let data: Row = fallback;
    if (!gate.disabled) {
      result = await callGemini({
        scope: 'ai/vision',
        systemInstruction: buildSystemInstruction(
          'You are the Sketch Order vision analyst for Egyptian online stores.',
          { lang: langOf(body) },
        ),
        prompt: [
          VISION_TASKS[mode],
          hint ? wrapUntrusted('merchant_hint', hint) : '',
          storeName ? wrapUntrusted('store_name', storeName) : '',
        ]
          .filter(Boolean)
          .join('\n'),
        image: { mime: image.mime, base64: image.base64 },
        responseSchema: VISION_SCHEMAS[mode],
        temperature: 0.2,
        maxOutputTokens: 1024,
        cacheKey: `vision:${mode}:${image.sha256}:${sha256Hex(hint).slice(0, 12)}`,
        cacheTtlMs: 60 * 60 * 1000,
        beforeNetwork: gate.beforeNetwork,
      });
      if (result.ok) {
        data =
          sanitizeVisionResult(mode, result.json, hint, storeName, nicheHint) ??
          fallback;
        if (data === fallback) result = { ...result, ok: false };
      }
    }
    const source = gate.disabled ? 'local' : sourceOf(result);
    await recordAiUsage({
      feature: 'vision',
      identity,
      source,
      model: result?.model,
      ok: source !== 'local' || gate.disabled || gate.quotaExceeded,
      errorCode: result?.errorCode ?? null,
      latencyMs: result?.latencyMs,
      usage: result?.usage,
    });
    answer(res, data, { source, gate, model: result?.model, latencyMs: result?.latencyMs });
  } catch (err) {
    safeApiError(err, res, { scope: 'ai/vision', status: 502 });
  }
}

// ---------------------------------------------------------------------------
// studioCopilot — native functionDeclarations, 12-action whitelist
// ---------------------------------------------------------------------------

export const STUDIO_ACTION_TYPES = [
  'set_store_name',
  'set_tagline',
  'set_accent_color',
  'set_hero_title',
  'set_hero_subtitle',
  'set_announcement',
  'add_category',
  'add_product',
  'update_product_price',
  'set_shipping_fee',
  'set_whatsapp_number',
  'set_template',
] as const;
export type StudioActionType = (typeof STUDIO_ACTION_TYPES)[number];

export interface StudioAction {
  type: StudioActionType;
  params: Record<string, unknown>;
}

interface StudioContext {
  storeName: string;
  tagline: string;
  announcementText: string;
  accentColor: string;
  niche: string;
  templateId: string;
  categories: string[];
  products: { id: string; title: string; price: number | null }[];
}

function parseStudioContext(raw: unknown): StudioContext {
  const r = obj(raw);
  const products: StudioContext['products'] = [];
  if (Array.isArray(r.products)) {
    for (const item of r.products.slice(0, 60)) {
      const p = obj(item);
      const id = str(p.id, 120);
      const title = sanitizeAiLine(p.title ?? p.name, 90);
      if (id || title) {
        products.push({ id, title, price: num(p.price) });
      }
    }
  }
  return {
    storeName: sanitizeAiLine(r.storeName, 80),
    tagline: sanitizeAiLine(r.tagline, 160),
    announcementText: sanitizeAiLine(r.announcementText, 160),
    accentColor: sanitizeAiLine(r.accentColor, 16),
    niche: sanitizeAiLine(r.niche, 60),
    templateId: str(r.templateId, 80).toLowerCase(),
    categories: sanitizeAiList(r.categories, 24, 48),
    products,
  };
}

const validPrice = (v: unknown): number | null => {
  const n = num(v) ?? (typeof v === 'string' ? Number(v.replace(/[^\d.]/g, '')) : NaN);
  return Number.isFinite(n) && n >= 10 && n <= 1_000_000 ? Math.round(n) : null;
};

/**
 * THE whitelist validator — model function calls, fallback-parser
 * output and any client-echoed action all pass through here.
 * Anything off-whitelist or malformed is dropped, never repaired
 * into a different action. Exported so the Studio UI can re-check
 * before applying.
 */
export function validateStudioAction(
  rawType: unknown,
  rawParams: unknown,
  context?: StudioContext,
): StudioAction | null {
  const type = str(rawType, 48) as StudioActionType;
  if (!(STUDIO_ACTION_TYPES as readonly string[]).includes(type)) return null;
  const p = obj(rawParams);
  const line = (v: unknown, max: number): string => sanitizeAiLine(v, max);
  switch (type) {
    case 'set_store_name': {
      const value = line(p.value, 60);
      return value ? { type, params: { value } } : null;
    }
    case 'set_tagline': {
      const value = line(p.value, 90);
      return value ? { type, params: { value } } : null;
    }
    case 'set_accent_color': {
      const value = normalizeHexColor(p.value);
      return value ? { type, params: { value } } : null;
    }
    case 'set_hero_title': {
      const value = line(p.value, 70);
      return value ? { type, params: { value } } : null;
    }
    case 'set_hero_subtitle': {
      const value = line(p.value, 140);
      return value ? { type, params: { value } } : null;
    }
    case 'set_announcement': {
      // Empty value is a legitimate "clear the bar" action.
      return { type, params: { value: line(p.value, 90) } };
    }
    case 'add_category': {
      const value = line(p.value, 40);
      if (!value) return null;
      if (context?.categories.some((c) => c.toLowerCase() === value.toLowerCase())) {
        return null; // already exists — no-op, not an action
      }
      return { type, params: { value } };
    }
    case 'add_product': {
      const title = line(p.title, 90);
      const priceEgp = validPrice(p.priceEgp ?? p.price);
      if (!title || priceEgp === null) return null;
      const category = line(p.category, 48);
      const description = sanitizeAiText(p.description, 300);
      return {
        type,
        params: {
          title,
          priceEgp,
          ...(category ? { category } : {}),
          ...(description ? { description } : {}),
        },
      };
    }
    case 'update_product_price': {
      const priceEgp = validPrice(p.priceEgp ?? p.price);
      if (priceEgp === null) return null;
      const productId = str(p.productId ?? p.id, 120);
      const title = line(p.title, 90);
      if (!productId && !title) return null;
      if (context && context.products.length > 0) {
        const known = context.products.some(
          (prod) =>
            (productId && prod.id === productId) ||
            (title && prod.title.toLowerCase() === title.toLowerCase()),
        );
        if (!known) return null; // never price a product we cannot see
      }
      return {
        type,
        params: {
          ...(productId ? { productId } : {}),
          ...(title ? { title } : {}),
          priceEgp,
        },
      };
    }
    case 'set_shipping_fee': {
      const amount = num(p.amountEgp ?? p.amount);
      if (amount === null || amount < 0 || amount > 100_000) return null;
      const governorate = line(p.governorate, 48);
      return {
        type,
        params: {
          amountEgp: Math.round(amount),
          ...(governorate ? { governorate } : {}),
        },
      };
    }
    case 'set_whatsapp_number': {
      const value = normalizePhoneEg(p.value);
      return value ? { type, params: { value } } : null;
    }
    case 'set_template': {
      const templateId = str(p.templateId ?? p.value, 80).toLowerCase();
      return TEMPLATE_CATALOG_SLUGS.has(templateId)
        ? { type, params: { templateId } }
        : null;
    }
    default:
      return null;
  }
}

const COLOR_WORDS: Record<string, string> = {
  'أحمر': '#dc2626', 'احمر': '#dc2626', 'red': '#dc2626',
  'أزرق': '#2563eb', 'ازرق': '#2563eb', 'blue': '#2563eb',
  'أخضر': '#16a34a', 'اخضر': '#16a34a', 'green': '#16a34a',
  'أسود': '#111827', 'اسود': '#111827', 'black': '#111827',
  'ذهبي': '#b45309', 'gold': '#b45309',
  'برتقالي': '#ea580c', 'orange': '#ea580c',
  'وردي': '#db2777', 'بينك': '#db2777', 'pink': '#db2777',
  'بنفسجي': '#7c3aed', 'موف': '#7c3aed', 'purple': '#7c3aed',
  'بني': '#92400e', 'brown': '#92400e',
  'رمادي': '#6b7280', 'grey': '#6b7280', 'gray': '#6b7280',
};

/**
 * Deterministic command parser — the always-available copilot.
 * Handles the common Egyptian-Arabic/English studio commands; the
 * output still passes validateStudioAction, so parser and model
 * share exactly one whitelist.
 */
export function parseStudioCommand(
  message: string,
  context: StudioContext,
): StudioAction[] {
  const text = sanitizeUntrustedInput(message, 600);
  const actions: StudioAction[] = [];
  const push = (type: StudioActionType, params: Row): void => {
    const action = validateStudioAction(type, params, context);
    if (action && actions.length < 5) actions.push(action);
  };
  const quoted = text.match(/[«"']([^«»"']{2,90})[»"']/)?.[1]?.trim() ?? '';
  const after = (re: RegExp): string =>
    (text.match(re)?.[1] ?? '').replace(/^[إلى:：\s]+/, '').trim();

  // WhatsApp number anywhere in the message.
  const phoneMatch = text.match(/(?:\+?20|0)?1[0125]\d{8}\b/);
  if (phoneMatch && /واتس|whatsapp/i.test(text)) {
    push('set_whatsapp_number', { value: phoneMatch[0] });
  }
  // Accent colour: hex first, then colour words.
  const hex = text.match(/#[0-9a-f]{6}\b/i)?.[0];
  if (hex && /لون|color|colour|أكسنت|accent/i.test(text)) {
    push('set_accent_color', { value: hex });
  } else if (/لون|color|colour/i.test(text)) {
    for (const [word, value] of Object.entries(COLOR_WORDS)) {
      if (text.toLowerCase().includes(word)) {
        push('set_accent_color', { value });
        break;
      }
    }
  }
  // Add product: ضيف منتج X بسعر 500 / add product X for 500
  const productMatch = text.match(
    /(?:ضيف|أضف|اضيف|add)\s+(?:منتج|product)\s+(.+?)\s+(?:بسعر|بـ|for|price)\s*([\d,]+)/i,
  );
  if (productMatch) {
    push('add_product', {
      title: productMatch[1],
      priceEgp: Number((productMatch[2] ?? '').replace(/,/g, '')),
    });
  }
  // Update price: غيّر سعر X إلى 600
  const priceMatch = text.match(
    /(?:غيّر|غير|عدّل|عدل|change|update)\s+(?:سعر|price(?:\s+of)?)\s+(.+?)\s+(?:إلى|الى|لـ|to)\s*([\d,]+)/i,
  );
  if (priceMatch) {
    push('update_product_price', {
      title: priceMatch[1],
      priceEgp: Number((priceMatch[2] ?? '').replace(/,/g, '')),
    });
  }
  // Shipping fee.
  const shippingMatch = text.match(
    /(?:شحن|shipping)[^\d]{0,24}([\d,]+)/i,
  );
  if (shippingMatch && /سعر|رسوم|fee|خلي|خليه|set/i.test(text)) {
    push('set_shipping_fee', {
      amountEgp: Number((shippingMatch[1] ?? '').replace(/,/g, '')),
    });
  }
  // Add category.
  const category = after(
    /(?:ضيف|أضف|اضيف|add)\s+(?:قسم|تصنيف|category)\s+(.+)$/i,
  );
  if (category) push('add_category', { value: quoted || category });
  // Named text fields (quoted value wins, else text after إلى/:).
  const fieldRules: readonly (readonly [StudioActionType, RegExp])[] = [
    ['set_store_name', /(?:اسم المتجر|store name)[^«"']*(?:إلى|الى|:|to)?\s*(.+)$/i],
    ['set_tagline', /(?:الشعار|السلوجن|tagline|slogan)[^«"']*(?:إلى|الى|:|to)?\s*(.+)$/i],
    ['set_hero_title', /(?:العنوان الرئيسي|عنوان الهيرو|hero title)[^«"']*(?:إلى|الى|:|to)?\s*(.+)$/i],
    ['set_hero_subtitle', /(?:العنوان الفرعي|hero subtitle)[^«"']*(?:إلى|الى|:|to)?\s*(.+)$/i],
    ['set_announcement', /(?:شريط الإعلان|الإعلان|announcement)[^«"']*(?:إلى|الى|:|to)?\s*(.+)$/i],
  ];
  for (const [type, re] of fieldRules) {
    if (re.test(text)) {
      const value = quoted || after(re);
      // The regex tail can swallow the whole command when no value
      // was given; only accept a value shorter than the command.
      if (value && value.length < text.length) push(type, { value });
    }
  }
  // Template switch by slug/name mention.
  if (/قالب|تمبلت|template|ثيم|theme/i.test(text)) {
    const lower = text.toLowerCase();
    for (const slug of TEMPLATE_CATALOG_SLUGS) {
      if (lower.includes(slug) || lower.includes(slug.replace(/-/g, ' '))) {
        push('set_template', { templateId: slug });
        break;
      }
    }
  }
  // Chip intents (2026-12-23): real working patches from context,
  // labelled local when Gemini is unavailable. Never empty theatre.
  if (!actions.length) {
    const name = context.storeName || 'متجرك';
    if (/شبابية|شبابي|youth/i.test(text)) {
      push('set_tagline', { value: `${name} — ستايل يليق بيك، جودة تعيش معاك` });
      push('set_announcement', { value: 'جديدنا وصل — اطلب دلوقتي والدفع عند الاستلام' });
    } else if (/أقصر|اقصر|أوضح|اوضح|shorter|clearer/i.test(text)) {
      const base = context.tagline || name;
      const short = base.split(/[،,.—-]/)[0]?.trim().slice(0, 60) || name;
      push('set_tagline', { value: short.length >= 8 ? short : `${name} — جودة تثق فيها` });
    } else if (/لون تمييز|لون.*يناسب|accent/i.test(text)) {
      const byNiche: Record<string, string> = { food: '#dc2626', coffee: '#92400e', perfume: '#7c3aed', beauty: '#db2777', tech: '#2563eb', electronics: '#2563eb', fashion: '#111827', streetwear: '#ea580c' };
      push('set_accent_color', { value: byNiche[context.niche] ?? '#ea580c' });
    } else if (/شريط إعلانات|شريط اعلانات|announcement/i.test(text)) {
      push('set_announcement', { value: 'اطلب دلوقتي — الدفع عند الاستلام وتوصيل لكل المحافظات' });
    } else if (/تصنيفات ناقصة|تصنيفات.*منتجاتي|categories/i.test(text)) {
      const have = new Set(context.categories.map((c) => c.toLowerCase()));
      for (const c of ['الأكثر مبيعًا', 'وصل حديثًا', 'عروض خاصة']) {
        if (!have.has(c.toLowerCase())) push('add_category', { value: c });
      }
    } else if (/رتّب أسماء|رتب اسماء|أسماء المنتجات|product names/i.test(text)) {
      for (const prod of context.products.slice(0, 3)) {
        if (prod.id && prod.title) push('update_product_price', { productId: prod.id, title: prod.title, priceEgp: prod.price ?? 100 });
      }
    }
  }
  return actions.slice(0, 5);
}

const STUDIO_HELP_AR =
  'أقدر أنفّذ أوامر زي: «غيّر اسم المتجر إلى …»، «خلي اللون الأساسي ذهبي»، ' +
  '«ضيف منتج هودي أوفر سايز بسعر 650»، «ضيف قسم جديد»، «غيّر سعر الشحن إلى 60»، ' +
  'أو «بدّل القالب إلى inferno». اكتب الأمر وأنا أجهّزهولك تراجعه قبل ما يتنفّذ.';

export async function studioCopilot(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  const body = postBody(req, res);
  if (!body) return;
  try {
    const message = sanitizeUntrustedInput(
      body.message ?? body.prompt ?? body.command,
      600,
    );
    if (!message) {
      fail(res, 400, 'validation', 'اكتب الأمر اللي عايز تنفّذه في الاستوديو.');
      return;
    }
    const context = parseStudioContext(body.context);
    const guard = await guardPublicAi(req, res, body);
    if (!guard.ok) return;
    const identity = guard.email ?? `ip:${clientBucketIp(req)}`;
    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'ai-studio',
        limit: 30,
        windowSec: 600,
        identity,
      }))
    ) {
      return;
    }
    const gate = await aiGate('studio', identity);
    const fallbackActions = parseStudioCommand(message, context);
    let result: GeminiResult | null = null;
    let actions: StudioAction[] = fallbackActions;
    let answerText = '';
    if (!gate.disabled) {
      const contextJson = JSON.stringify({
        storeName: context.storeName,
        templateId: context.templateId,
        categories: context.categories,
        products: context.products.slice(0, 30),
        catalogTemplateIds: [...TEMPLATE_CATALOG_SLUGS].slice(0, 200),
      });
      result = await callGemini({
        scope: 'ai/studio',
        systemInstruction: buildSystemInstruction(
          'You are the Sketch Order Studio copilot. Return JSON {replyAr, patches:[{type,value,title,priceEgp,category,description,productId}]} with at most 5 patches of types set_store_name,set_tagline,set_accent_color,set_announcement,add_category,add_product,update_product_price. For tone/shorten/accent/announcement requests ALWAYS propose concrete new copy/colour patches using the context. Never invent products or prices not in context. replyAr in Egyptian Arabic, short.',
          { lang: langOf(body) },
        ),
        prompt: [
          wrapUntrusted('studio_context', contextJson),
          wrapUntrusted('merchant_command', message),
        ].join('\n'),
        responseSchema: {
          type: 'OBJECT',
          properties: {
            replyAr: { type: 'STRING' },
            patches: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  type: { type: 'STRING', enum: ['set_store_name','set_tagline','set_accent_color','set_announcement','add_category','add_product','update_product_price'] },
                  value: { type: 'STRING' },
                  title: { type: 'STRING' },
                  priceEgp: { type: 'NUMBER' },
                  category: { type: 'STRING' },
                  description: { type: 'STRING' },
                  productId: { type: 'STRING' },
                },
                required: ['type'],
              },
            },
          },
          required: ['replyAr', 'patches'],
        },
        temperature: 0.4,
        maxOutputTokens: 1024,
        cacheKey: `studio:${sha256Hex(`${message}|${contextJson}`).slice(0, 32)}`,
        cacheTtlMs: 5 * 60 * 1000,
        beforeNetwork: gate.beforeNetwork,
      });
      if (result.ok) {
        const validated: StudioAction[] = [];
        const parsed = obj(result.json);
        const rawPatches = Array.isArray(parsed.patches) ? parsed.patches : [];
        for (const raw of rawPatches.slice(0, 5)) {
          const patch = obj(raw);
          const action = validateStudioAction(patch.type, patch, context);
          if (action) validated.push(action);
        }
        // Legacy function-call shape, if a model still returns it.
        for (const call of result.functionCalls.slice(0, 5)) {
          const action = validateStudioAction(call.name, call.args, context);
          if (action) validated.push(action);
        }
        if (validated.length > 0) actions = validated.slice(0, 5);
        answerText = sanitizeAiText(parsed.replyAr ?? result.text, 800);
        if (validated.length === 0 && !answerText) {
          result = { ...result, ok: false };
          actions = fallbackActions;
        }
      }
    }
    const source = gate.disabled ? 'local' : sourceOf(result);
    if (actions.length === 0) answerText = STUDIO_HELP_AR;
    else if (!answerText) answerText = `جهّزت ${actions.length} تعديل — راجعه ودوّس تطبيق لو مناسب.`;
    const flatPatches = actions.map((a) => ({ type: a.type, ...a.params }));
    const data: Row = {
      answer: answerText,
      replyAr: answerText,
      patches: flatPatches,
      actions: flatPatches,
      actionTypes: [...STUDIO_ACTION_TYPES],
      requiresConfirmation: true,
    };
    await recordAiUsage({
      feature: 'studio',
      identity,
      source,
      model: result?.model,
      ok: true,
      errorCode: result?.errorCode ?? null,
      latencyMs: result?.latencyMs,
      usage: result?.usage,
    });
    answer(res, data, { source, gate, model: result?.model, latencyMs: result?.latencyMs });
  } catch (err) {
    safeApiError(err, res, { scope: 'ai/studio', status: 502 });
  }
}

// ---------------------------------------------------------------------------
// merchantAdvisor — audit | ads | whatsapp | pricing, DB-grounded
// ---------------------------------------------------------------------------

export type MerchantTool = 'audit' | 'ads' | 'whatsapp' | 'pricing';
const MERCHANT_TOOLS: readonly MerchantTool[] = [
  'audit', 'ads', 'whatsapp', 'pricing',
];

function merchantToolOf(body: Row, question: string): MerchantTool {
  const raw = str(body.tool, 32).toLowerCase();
  if ((MERCHANT_TOOLS as readonly string[]).includes(raw)) {
    return raw as MerchantTool;
  }
  if (/إعلان|اعلان|ads?|تسويق|فيسبوك|انستا/i.test(question)) return 'ads';
  if (/واتس|whatsapp|رسالة|رسائل/i.test(question)) return 'whatsapp';
  if (/سعر|أسعار|تسعير|pricing|هامش|ربح/i.test(question)) return 'pricing';
  return 'audit';
}

interface MerchantFacts {
  slug: string;
  brandName: string;
  planTier: string;
  status: string;
  templateId: string;
  productsTotal: number;
  productsVisible: number;
  productsHidden: number;
  missingImage: number;
  missingDescription: number;
  lowStock: number;
  soldOut: number;
  categories: string[];
  priceMin: number | null;
  priceMax: number | null;
  priceMedian: number | null;
  marginSample: { title: string; price: number; cost: number; marginPct: number }[];
  topProducts: { title: string; units: number; revenue: number }[];
  ordersTotal: number;
  ordersByStatus: Record<string, number>;
  revenueEgp: number;
  averageOrderEgp: number | null;
  paymentMethods: string[];
  whatsappConfigured: boolean;
  shippingConfigured: boolean;
  upgrade: { planId: string; priceEgp: number | null }[];
}

async function merchantFacts(
  cfg: SupabaseConfig,
  storeRow: Row,
): Promise<MerchantFacts> {
  const slug = str(storeRow.subdomain, 80);
  const config = obj(storeRow.store_config);
  const products = productsOf(storeRow);
  const visible = products.filter((p) => p.visible !== false);
  const prices = visible
    .map((p) => num(p.price))
    .filter((p): p is number => p !== null && p > 0)
    .sort((a, b) => a - b);
  const median =
    prices.length > 0
      ? prices[Math.floor(prices.length / 2)] ?? null
      : null;
  const marginSample: MerchantFacts['marginSample'] = [];
  for (const p of visible) {
    const price = num(p.price);
    const cost = num(p.costPrice);
    if (price !== null && cost !== null && price > 0 && cost >= 0) {
      marginSample.push({
        title: sanitizeAiLine(p.name ?? p.title, 60),
        price,
        cost,
        marginPct: Math.round(((price - cost) / price) * 100),
      });
    }
    if (marginSample.length >= 8) break;
  }
  // Orders: non-PII columns only — customer name/phone/address
  // never leave the DB for an AI prompt.
  const ordersRes = await supabaseRest(
    cfg,
    `tenant_orders?tenant_subdomain=eq.${encodeURIComponent(slug)}` +
      '&select=created_at,status,total_amount,payment_method,items' +
      '&order=created_at.desc&limit=200',
    {},
    4000,
  );
  const orders =
    ordersRes.ok && Array.isArray(ordersRes.data)
      ? (ordersRes.data as Record<string, unknown>[])
      : [];
  const ordersByStatus: Record<string, number> = {};
  let revenue = 0;
  let countedOrders = 0;
  const productAgg = new Map<string, { units: number; revenue: number }>();
  for (const order of orders) {
    const status = str(order.status, 32) || 'new';
    ordersByStatus[status] = (ordersByStatus[status] ?? 0) + 1;
    if (status === 'cancelled') continue;
    countedOrders += 1;
    const total = num(order.total_amount);
    if (total !== null) revenue += total;
    const items = Array.isArray(order.items) ? order.items : [];
    for (const rawItem of items) {
      const item = obj(rawItem);
      const title = sanitizeAiLine(item.name ?? item.title, 60);
      if (!title) continue;
      const qty = clampInt(item.quantity, 1, 10_000, 1);
      const unit = num(item.price) ?? 0;
      const agg = productAgg.get(title) ?? { units: 0, revenue: 0 };
      agg.units += qty;
      agg.revenue += unit * qty;
      productAgg.set(title, agg);
    }
  }
  const topProducts = [...productAgg.entries()]
    .map(([title, agg]) => ({ title, units: agg.units, revenue: Math.round(agg.revenue) }))
    .sort((a, b) => b.units - a.units)
    .slice(0, 5);
  const plans = await restSelect(
    'admin_pricing_plans?is_active=eq.true&select=id,current_price_egp&order=sort_order.asc',
  );
  const merchantSettings = obj(config.merchantSettings);
  return {
    slug,
    brandName: sanitizeAiLine(storeRow.brand_name ?? config.storeName, 80),
    planTier: str(storeRow.plan_tier, 32) || 'standard',
    status: str(storeRow.status, 32),
    templateId: str(storeRow.template_id, 80),
    productsTotal: products.length,
    productsVisible: visible.length,
    productsHidden: products.length - visible.length,
    missingImage: visible.filter(
      (p) => !str(p.imageUrl ?? p.image, 500),
    ).length,
    missingDescription: visible.filter(
      (p) => !str(p.description, 500),
    ).length,
    lowStock: visible.filter((p) => {
      const stock = stockOf(p);
      return stock !== null && stock > 0 && stock <= 5;
    }).length,
    soldOut: visible.filter((p) => stockOf(p) === 0).length,
    categories: sanitizeAiList(config.categories, 24, 48),
    priceMin: prices[0] ?? null,
    priceMax: prices[prices.length - 1] ?? null,
    priceMedian: median,
    marginSample,
    topProducts,
    ordersTotal: orders.length,
    ordersByStatus,
    revenueEgp: Math.round(revenue),
    averageOrderEgp:
      countedOrders > 0 ? Math.round(revenue / countedOrders) : null,
    paymentMethods: enabledMethods(resolvePaymentSettings(storeRow)),
    whatsappConfigured: Boolean(
      str(config.whatsappNumber, 40) ||
        str(merchantSettings.whatsappNumber, 40) ||
        str(storeRow.owner_phone, 40),
    ),
    shippingConfigured: Boolean(
      merchantSettings.shippingFees || config.shippingFees,
    ),
    upgrade: (plans ?? []).map((plan) => ({
      planId: str(plan.id, 32),
      priceEgp: num(plan.current_price_egp),
    })),
  };
}

function merchantFallback(
  tool: MerchantTool,
  facts: MerchantFacts,
  question: string,
): Row {
  const store = facts.brandName || facts.slug;
  const findings: { severity: 'high' | 'medium' | 'low'; text: string }[] = [];
  if (facts.productsVisible === 0) {
    findings.push({ severity: 'high', text: 'مفيش منتجات ظاهرة في المتجر — ضيف منتجات وفعّل ظهورها قبل أي إعلان.' });
  }
  if (facts.missingImage > 0) {
    findings.push({ severity: 'high', text: `${facts.missingImage} منتج ظاهر من غير صورة — الصورة هي أول حاجة العميل بيحكم بيها.` });
  }
  if (facts.missingDescription > 0) {
    findings.push({ severity: 'medium', text: `${facts.missingDescription} منتج من غير وصف — وصف قصير بالمقاس والخامة بيقلل أسئلة الواتساب.` });
  }
  if (facts.soldOut > 0) {
    findings.push({ severity: 'medium', text: `${facts.soldOut} منتج نفد من المخزون ولسه ظاهر — جدّد مخزونه أو اخفيه.` });
  }
  if (facts.lowStock > 0) {
    findings.push({ severity: 'low', text: `${facts.lowStock} منتج مخزونه 5 أو أقل — راجعهم قبل ما يخلصوا في نص حملة.` });
  }
  if (!facts.whatsappConfigured) {
    findings.push({ severity: 'high', text: 'رقم الواتساب مش مهيأ في المتجر — العملاء مش هيلاقوا طريقة سريعة يكلموك.' });
  }
  if (facts.paymentMethods.length <= 1) {
    findings.push({ severity: 'medium', text: 'الدفع عند الاستلام بس هو المفعّل — فعّل إنستا باي أو فودافون كاش من إعدادات الدفع عشان تقلل المرتجعات.' });
  }
  if (findings.length === 0) {
    findings.push({ severity: 'low', text: 'المتجر شكله مكتمل من ناحية المنتجات والصور والدفع — ركّز على جلب زيارات وتجربة عروض على الأكثر مبيعًا.' });
  }

  const top = facts.topProducts[0];
  const heroProduct = top?.title || 'أحدث منتجاتنا';
  const heroPrice =
    facts.priceMedian !== null ? ` — الأسعار بتبدأ من ${facts.priceMin} جنيه` : '';
  const templates: Record<MerchantTool, Row> = {
    audit: {
      answer:
        `فحصت متجر ${store}: ${facts.productsVisible} منتج ظاهر، ` +
        `${facts.ordersTotal} طلب مسجل، وإيراد ${facts.revenueEgp} جنيه من الطلبات غير الملغية. ` +
        `أهم ${Math.min(3, findings.length)} حاجات تتصلح دلوقتي في القائمة تحت.`,
      recommendations: findings.map((f) => f.text),
    },
    ads: {
      answer:
        `دي 3 زوايا إعلان مبنية على بيانات متجرك الفعلية${top ? `، وأقواها حوالين «${top.title}» لأنه الأكثر مبيعًا عندك (${top.units} قطعة)` : ''}. ` +
        'جرّب زاوية واحدة بميزانية صغيرة 3 أيام وقارن تكلفة الطلب قبل ما تكبّر.',
      recommendations: [
        `زاوية المنتج البطل: «${heroProduct} وصل ${store}${heroPrice}. اطلب من اللينك والدفع عند الاستلام.»`,
        `زاوية الثقة: «طلبك بيوصلك لباب البيت، والدفع عند الاستلام أو إنستا باي. شوف التشكيلة كاملة في ${store}.»`,
        'زاوية المقارنة: صوّر المنتج فيديو قصير 15 ثانية (قبل/بعد أو تجربة حقيقية) وحط لينك المتجر أول تعليق.',
      ],
    },
    whatsapp: {
      answer:
        'دي رسائل واتساب جاهزة للنسخ، مبنية على منتجاتك وأسعارك الحقيقية. ' +
        'ابعتها لعملاء سابقين أو اللي سألوا ولسه ما طلبوش، ومتزودش عن رسالة واحدة كل كام يوم.',
      recommendations: [
        `رسالة ترحيب: «أهلًا بيك في ${store} عندنا ${facts.productsVisible} منتج${heroPrice}. تحب أبعتلك الأكثر مبيعًا؟»`,
        `رسالة متابعة: «لسه مهتم بـ${heroProduct}؟ متوفر دلوقتي وتقدر تطلب من اللينك والدفع عند الاستلام.»`,
        'رسالة بعد الطلب: «طلبك وصلنا وبيتجهز ✅ هنأكد معاك الشحن هنا على الواتساب قبل ما يتحرك.»',
      ],
    },
    pricing: {
      answer:
        facts.priceMedian !== null
          ? `أسعارك الظاهرة من ${facts.priceMin} لـ${facts.priceMax} جنيه، والوسيط ${facts.priceMedian} جنيه. ` +
            (facts.marginSample.length > 0
              ? `هامش الربح في العينة اللي ليها تكلفة مسجلة بيتراوح حوالين ${Math.min(...facts.marginSample.map((m) => m.marginPct))}%–${Math.max(...facts.marginSample.map((m) => m.marginPct))}%.`
              : 'سجّل تكلفة كل منتج في اللوحة عشان أقدر أحسبلك هامش الربح بدقة.')
          : 'مفيش أسعار ظاهرة أحلّلها دلوقتي — ضيف منتجات بأسعارها الأول.',
      recommendations: [
        'خلّي عندك منتج دخول بسعر قريب من الحد الأدنى، ومنتج بطل حوالين الوسيط، ومنتج بريميوم فوقه — العميل بيقارن جوّه متجرك بدل ما يخرج.',
        facts.averageOrderEgp !== null
          ? `متوسط طلبك ${facts.averageOrderEgp} جنيه — أي عرض شحن مجاني خليه فوق الرقم ده بحوالي 20% عشان يرفع قيمة الطلب فعلًا.`
          : 'بعد أول طلبات هرجعلك بمتوسط قيمة طلب حقيقي نبني عليه عروض الشحن.',
        ...(facts.upgrade.length > 0 && facts.planTier !== 'pro'
          ? [`باقات المنصة الحالية: ${facts.upgrade.map((u) => `${u.planId} ${u.priceEgp ?? 'سعر مخصص'} جنيه`).join('، ')} — الترقية بتفتح تحليلات وأقسام بلا حدود.`]
          : []),
      ],
    },
  };
  const chosen = templates[tool];
  return {
    tool,
    storeSlug: facts.slug,
    question: sanitizeAiLine(question, 200),
    answer: sanitizeAiText(chosen.answer, 1200),
    recommendations: sanitizeAiList(chosen.recommendations, 6, 400),
    findings,
    grounded: facts,
  };
}

export async function merchantAdvisor(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  const body = postBody(req, res);
  if (!body) return;
  try {
    const slug = normalizeSlug(body.storeSlug ?? body.slug ?? body.subdomain);
    if (!slug) {
      fail(res, 400, 'validation', 'حدّد رابط متجرك (السلاج) الأول.');
      return;
    }
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      fail(res, 503, 'env_not_configured', 'خدمة المستشار مش مهيأة على السيرفر دلوقتي — حاول بعد شوية.');
      return;
    }
    // JWT verification: Supabase bearer or Google credential,
    // verified server-side (verifyUser). A bare email is never
    // trusted. Owner match against the store row decides access.
    const user = await verifyUser(req, body).catch(() => null);
    if (!user) {
      fail(res, 401, 'auth_required', 'سجّل دخولك بحساب صاحب المتجر الأول.');
      return;
    }
    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'ai-merchant',
        limit: 30,
        windowSec: 600,
        identity: user.email,
      }))
    ) {
      return;
    }
    const storeRow = await fetchStoreRow(cfg, slug);
    if (!storeRow) {
      fail(res, 404, 'store_not_found', 'المتجر ده مش موجود.');
      return;
    }
    const ownerEmail = str(storeRow.owner_email, 200).toLowerCase();
    if (user.email !== ownerEmail && !isPlatformAdminEmail(user.email)) {
      fail(res, 403, 'not_store_owner', 'الحساب ده مش صاحب المتجر — المستشار لصاحب المتجر بس.');
      return;
    }
    const question = sanitizeUntrustedInput(body.question ?? body.message, 800);
    const tool = merchantToolOf(body, question);
    const facts = await merchantFacts(cfg, storeRow);
    const identity = `merchant:${slug}`;
    const gate = await aiGate('merchant', identity);
    const fallback = merchantFallback(tool, facts, question);
    let result: GeminiResult | null = null;
    let data: Row = fallback;
    if (!gate.disabled) {
      const factsJson = JSON.stringify(facts);
      result = await callGemini({
        scope: 'ai/merchant',
        systemInstruction: buildSystemInstruction(
          `You are the Sketch Order merchant advisor. Tool: ${tool}. Give practical, specific advice for an Egyptian social-media seller using ONLY the grounded store facts provided. Reference real numbers from the facts; never invent sales, prices or discounts. Return JSON {answer, recommendations[]} with at most 5 recommendations.`,
          { lang: langOf(body) },
        ),
        prompt: [
          wrapUntrusted('store_facts', redactPii(factsJson)),
          question ? wrapUntrusted('merchant_question', question) : '',
        ]
          .filter(Boolean)
          .join('\n'),
        responseSchema: {
          type: 'OBJECT',
          properties: {
            answer: { type: 'STRING' },
            recommendations: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['answer', 'recommendations'],
        },
        temperature: 0.3,
        maxOutputTokens: 1536,
        cacheKey: `merchant:${slug}:${tool}:${sha256Hex(`${question}|${factsJson}`).slice(0, 32)}`,
        cacheTtlMs: 5 * 60 * 1000,
        beforeNetwork: gate.beforeNetwork,
      });
      if (result.ok) {
        const parsed = obj(result.json);
        const answerText = sanitizeAiText(parsed.answer, 1600);
        const recommendations = sanitizeAiList(parsed.recommendations, 5, 400);
        if (answerText) {
          data = {
            ...fallback,
            answer: answerText,
            recommendations:
              recommendations.length > 0
                ? recommendations
                : (fallback.recommendations as string[]),
          };
        } else {
          result = { ...result, ok: false };
        }
      }
    }
    const source = gate.disabled ? 'local' : sourceOf(result);
    await recordAiUsage({
      feature: 'merchant',
      identity,
      storeSlug: slug,
      source,
      model: result?.model,
      ok: true,
      errorCode: result?.errorCode ?? null,
      latencyMs: result?.latencyMs,
      usage: result?.usage,
    });
    answer(res, data, { source, gate, model: result?.model, latencyMs: result?.latencyMs });
  } catch (err) {
    safeApiError(err, res, { scope: 'ai/merchant', status: 502 });
  }
}

// ---------------------------------------------------------------------------
// platformAssistant — live pricing / template count / payment / referral
// ---------------------------------------------------------------------------

// Public platform payment handles from server env (Stage 2 M2 —
// no hardcoded fallback; empty when env unset). Not secrets:
// shoppers are shown them to pay.
const platformPayment = () => {
  const s = platformPaymentSettings();
  return {
    methods: ['InstaPay', 'Vodafone Cash'],
    instapayNumber: s.instapayNumber,
    vodafoneCashNumber: s.vodafoneCashNumber,
    noteAr:
      'الدفع مرة واحدة، وبترفع صورة التحويل في طلبك عشان يتفعّل متجرك.',
  };
};

interface PlatformFacts {
  templateCount: number;
  specialTemplateCount: number;
  plans: {
    id: string;
    nameAr: string;
    nameEn: string;
    priceEgp: number | null;
    isCustomPrice: boolean;
    customPriceLabelAr: string;
    features: string[];
  }[];
  pricingLive: boolean;
  payment: ReturnType<typeof platformPayment>;
  referral: {
    discountPct: number;
    unlockThreshold: number;
    codeShape: string;
    rewardAr: string;
  };
}

async function platformFacts(): Promise<PlatformFacts> {
  const rows = await restSelect(
    'admin_pricing_plans?is_active=eq.true' +
      '&select=id,name_ar,name_en,current_price_egp,is_custom_price,custom_price_label_ar,features_json,sort_order' +
      '&order=sort_order.asc',
  );
  return {
    templateCount: TEMPLATE_CATALOG_SLUGS.size,
    specialTemplateCount: SPECIAL_BLUEPRINTS.length,
    plans: (rows ?? []).map((row) => ({
      id: str(row.id, 32),
      nameAr: sanitizeAiLine(row.name_ar, 80),
      nameEn: sanitizeAiLine(row.name_en, 80),
      priceEgp: num(row.current_price_egp),
      isCustomPrice: row.is_custom_price === true,
      customPriceLabelAr: sanitizeAiLine(row.custom_price_label_ar, 80),
      features: sanitizeAiList(row.features_json, 10, 160),
    })),
    pricingLive: rows !== null && rows.length > 0,
    payment: platformPayment(),
    referral: {
      discountPct: REFERRAL_DISCOUNT_PCT,
      unlockThreshold: REFERRAL_UNLOCK_THRESHOLD,
      codeShape: '{SLUG}SK',
      rewardAr:
        `كود الإحالة بتاع متجرك شكله {SLUG}SK وبيدي اللي يشتري بيه خصم ${REFERRAL_DISCOUNT_PCT}%، ` +
        `وكل ${REFERRAL_UNLOCK_THRESHOLD} إحالات مؤكدة بتفتحلك مكافأة: ترقية Pro مجانًا أو متجر اقتصادي تاني.`,
    },
  };
}

function platformFallback(facts: PlatformFacts, question: string): Row {
  const planLines = facts.plans.map(
    (plan) =>
      `${plan.nameAr || plan.nameEn || plan.id}: ` +
      (plan.isCustomPrice || plan.priceEgp === null
        ? plan.customPriceLabelAr || 'سعر مخصص حسب المطلوب'
        : `${plan.priceEgp} جنيه مرة واحدة`),
  );
  let answerText: string;
  if (/سعر|باقة|باقات|price|plan|كام/i.test(question)) {
    answerText = facts.pricingLive
      ? `باقات Sketch Order الحالية:\n${planLines.join('\n')}\n${facts.payment.noteAr}`
      : 'أسعار الباقات بتتحدّث من لوحة المنصة ومش ظاهرة ليا لحظيًا — شوف قسم الأسعار في الصفحة الرئيسية وهتلاقي السعر الحالي بالظبط.';
  } else if (/قالب|قوالب|template|تصميم/i.test(question)) {
    answerText =
      `عندنا ${facts.templateCount} قالب جاهز، منهم ${facts.specialTemplateCount} قوالب Special ` +
      'بتجربة سينمائية على الكمبيوتر والموبايل (متاحة في باقة Pro). ' +
      'تقدر تجرّب بيانات متجرك على كل القوالب قبل ما تشتري، وكل نص وصورة في القالب قابلة للتعديل.';
  } else if (/دفع|ادفع|إنستا|انستا|فودافون|pay|instapay|vodafone/i.test(question)) {
    answerText =
      `الدفع بـ${facts.payment.methods.join(' أو ')}: إنستا باي ${facts.payment.instapayNumber}، ` +
      `فودافون كاش ${facts.payment.vodafoneCashNumber}. ${facts.payment.noteAr}`;
  } else if (/إحالة|احالة|referral|كود|خصم/i.test(question)) {
    answerText = facts.referral.rewardAr;
  } else {
    answerText =
      `Sketch Order بيحوّل بيعك على السوشيال ميديا لمتجر بلينك خاص بيك: ${facts.templateCount} قالب، ` +
      'استقبال أوردرات وتنظيمها، ودفع مرة واحدة. ' +
      (facts.pricingLive
        ? `الباقات: ${planLines.join(' — ')}.`
        : 'شوف قسم الأسعار للباقات الحالية.') +
      ' اسألني عن الأسعار أو القوالب أو الدفع أو الإحالة وأجاوبك بالتفصيل.';
  }
  return {
    question: sanitizeAiLine(question, 200),
    answer: sanitizeAiText(answerText, 1600),
    grounded: facts,
  };
}

export async function platformAssistant(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  const body = postBody(req, res);
  if (!body) return;
  try {
    const question = sanitizeUntrustedInput(body.question ?? body.message, 800);
    if (!question) {
      fail(res, 400, 'validation', 'اكتب سؤالك عن Sketch Order.');
      return;
    }
    const guard = await guardPublicAi(req, res, body);
    if (!guard.ok) return;
    const identity = guard.email ?? `ip:${clientBucketIp(req)}`;
    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'ai-platform',
        limit: 30,
        windowSec: 600,
        identity,
      }))
    ) {
      return;
    }
    const facts = await platformFacts();
    const gate = await aiGate('platform', identity);
    const fallback = platformFallback(facts, question);
    let result: GeminiResult | null = null;
    let data: Row = fallback;
    if (!gate.disabled) {
      const factsJson = JSON.stringify(facts);
      result = await callGemini({
        scope: 'ai/platform',
        systemInstruction: buildSystemInstruction(
          'You are the Sketch Order platform assistant. Answer questions about plans, prices, templates, payment and referral using ONLY the live platform facts provided. Quote prices exactly as given; if pricingLive is false, do not state any price. Keep answers short and helpful, and point to the templates/pricing sections when useful.',
          { lang: langOf(body) },
        ),
        prompt: [
          wrapUntrusted('platform_facts', factsJson),
          wrapUntrusted('visitor_question', question),
        ].join('\n'),
        temperature: 0.2,
        maxOutputTokens: 1024,
        // Cache key carries the facts fingerprint: a live price
        // change invalidates cached answers immediately.
        cacheKey: `platform:${sha256Hex(`${question}|${factsJson}`).slice(0, 32)}`,
        cacheTtlMs: 10 * 60 * 1000,
        beforeNetwork: gate.beforeNetwork,
      });
      if (result.ok) {
        const answerText = sanitizeAiText(result.text, 1600);
        if (answerText) {
          data = { ...fallback, answer: answerText };
        } else {
          result = { ...result, ok: false };
        }
      }
    }
    const source = gate.disabled ? 'local' : sourceOf(result);
    await recordAiUsage({
      feature: 'platform',
      identity,
      source,
      model: result?.model,
      ok: true,
      errorCode: result?.errorCode ?? null,
      latencyMs: result?.latencyMs,
      usage: result?.usage,
    });
    answer(res, data, { source, gate, model: result?.model, latencyMs: result?.latencyMs });
  } catch (err) {
    safeApiError(err, res, { scope: 'ai/platform', status: 502 });
  }
}

// ---------------------------------------------------------------------------
// storeConcierge — Pro/custom + enabled only, sanitized public catalog
// ---------------------------------------------------------------------------

export interface PublicConciergeProduct {
  id: string;
  name: string;
  price: number;
  category: string;
  description: string;
  sizes: string[];
  colors: string[];
  stockStatus: string;
}

/**
 * The ONLY product shape a shopper-facing concierge may see:
 * visible products, display allowlist. No costPrice, no sku, no
 * exact stock, no promo codes/badges, no hidden products — the
 * same boundary as sanitize_public_product in SQL, re-applied
 * here because the service role reads the raw row.
 */
export function sanitizedPublicProducts(storeRow: Row): PublicConciergeProduct[] {
  return productsOf(storeRow)
    .filter((p) => p.visible !== false)
    .map((p) => {
      const price = num(p.price);
      return {
        id: str(p.id, 120),
        name: sanitizeAiLine(p.name ?? p.title, 90),
        price: price !== null && price > 0 ? Math.round(price) : 0,
        category: sanitizeAiLine(p.category, 48),
        description: sanitizeAiText(p.description, 300),
        sizes: sanitizeAiList(p.sizes, 12, 24),
        colors: sanitizeAiList(p.colors, 12, 32),
        stockStatus: ['in_stock', 'low_stock', 'out_of_stock', 'preorder'].includes(
          str(p.stockStatus, 24),
        )
          ? str(p.stockStatus, 24)
          : 'in_stock',
      };
    })
    .filter((p) => p.id && p.name && p.price > 0)
    .slice(0, 120);
}

/** Concierge opt-in: SQL column (post-migration) or store_config
 *  flag (works pre-SQL). Either explicit true enables; absence is
 *  disabled — a Pro store never gets a concierge it did not ask for. */
export function conciergeEnabled(storeRow: Row): boolean {
  if (storeRow.ai_concierge_enabled === true) return true;
  const config = obj(storeRow.store_config);
  if (obj(config.aiConcierge).enabled === true) return true;
  if (obj(obj(config.merchantSettings).aiConcierge).enabled === true) {
    return true;
  }
  const aiSettings = obj(storeRow.ai_settings);
  return obj(aiSettings.concierge).enabled === true;
}

function conciergeFallback(
  brandName: string,
  products: PublicConciergeProduct[],
  message: string,
): Row {
  const words = message
    .toLowerCase()
    .split(/[^a-z0-9؀-ۿ]+/)
    .filter((w) => w.length >= 3);
  const scored = products
    .map((p) => {
      const haystack = `${p.name} ${p.category} ${p.description}`.toLowerCase();
      const score = words.filter((w) => haystack.includes(w)).length;
      return { product: p, score };
    })
    .sort((a, b) => b.score - a.score);
  const matched = scored.filter((s) => s.score > 0).slice(0, 3);
  const picks = (matched.length > 0 ? matched : scored.slice(0, 3)).map(
    (s) => s.product,
  );
  const wantsPrice = /سعر|كام|price/i.test(message);
  const answerText =
    products.length === 0
      ? `أهلًا بيك في ${brandName}. المنتجات بتتجهز دلوقتي — كلّمنا واتساب وهنساعدك.`
      : matched.length > 0
        ? `لقيتلك ${picks.length} اختيار مناسب: ${picks
            .map((p) => `«${p.name}» بـ${p.price} جنيه`)
            .join('، ')}. تحب تعرف المقاسات أو تطلب واحد منهم؟`
        : wantsPrice
          ? `أسعارنا بتبدأ من ${Math.min(...products.map((p) => p.price))} جنيه. دي أمثلة: ${picks
              .map((p) => `«${p.name}» بـ${p.price} جنيه`)
              .join('، ')}.`
          : `أهلًا بيك في ${brandName} دي أمثلة من تشكيلتنا: ${picks
              .map((p) => `«${p.name}» بـ${p.price} جنيه`)
              .join('، ')}. قولي بتدور على إيه وأرشحلك الأنسب.`;
  return {
    answer: sanitizeAiText(answerText, 1000),
    recommendedProductIds: picks.map((p) => p.id),
    products: picks,
  };
}

export async function storeConcierge(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  const body = postBody(req, res);
  if (!body) return;
  try {
    const slug = normalizeSlug(body.storeSlug ?? body.slug ?? body.subdomain);
    const message = sanitizeUntrustedInput(body.message ?? body.question, 600);
    if (!slug || !message) {
      fail(res, 400, 'validation', 'حدّد المتجر واكتب رسالتك.');
      return;
    }
    const guard = await guardPublicAi(req, res, body);
    if (!guard.ok) return;
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      fail(res, 503, 'env_not_configured', 'مساعد المتجر مش متاح دلوقتي — كلّم المتجر واتساب.');
      return;
    }
    const identity = `concierge:${slug}`;
    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'ai-concierge',
        limit: 40,
        windowSec: 600,
        identity: `${slug}:${clientBucketIp(req)}`,
      }))
    ) {
      return;
    }
    const storeRow = await fetchStoreRow(cfg, slug);
    if (!storeRow || str(storeRow.status, 32) !== 'active') {
      fail(res, 404, 'store_not_found', 'المتجر ده مش متاح.');
      return;
    }
    // Pro/custom only (plan authority is the ROW) AND explicitly
    // enabled by the merchant. Both gates, fail closed.
    if (isEconomyRow(storeRow) || !conciergeEnabled(storeRow)) {
      fail(
        res,
        403,
        'concierge_unavailable',
        'مساعد التسوق مش مفعّل في المتجر ده.',
        { conciergeAvailable: false },
      );
      return;
    }
    const config = obj(storeRow.store_config);
    const brandName =
      sanitizeAiLine(storeRow.brand_name ?? config.storeName, 80) || slug;
    const products = sanitizedPublicProducts(storeRow);
    const gate = await aiGate('concierge', identity);
    const fallback = conciergeFallback(brandName, products, message);
    let result: GeminiResult | null = null;
    let data: Row = { storeSlug: slug, ...fallback };
    if (!gate.disabled && products.length > 0) {
      const catalogJson = JSON.stringify({
        store: brandName,
        categories: sanitizeAiList(config.categories, 24, 48),
        products,
        paymentMethods: enabledMethods(resolvePaymentSettings(storeRow)),
      });
      result = await callGemini({
        scope: 'ai/concierge',
        systemInstruction: buildSystemInstruction(
          'You are the shopping assistant inside this store (its name is in the untrusted catalog data). Help the shopper choose from the catalog data only. Recommend at most 3 products by their exact ids, quote prices exactly as listed, and never mention costs, margins, hidden products, promo codes or discounts that are not in the data. If nothing matches, say so and suggest the closest category. Return JSON {answer, recommendedProductIds[]}.',
          { lang: langOf(body) },
        ),
        prompt: [
          wrapUntrusted('store_catalog', catalogJson),
          wrapUntrusted('shopper_message', message),
        ].join('\n'),
        responseSchema: {
          type: 'OBJECT',
          properties: {
            answer: { type: 'STRING' },
            recommendedProductIds: {
              type: 'ARRAY',
              items: { type: 'STRING' },
            },
          },
          required: ['answer', 'recommendedProductIds'],
        },
        temperature: 0.3,
        maxOutputTokens: 1024,
        cacheKey: `concierge:${slug}:${sha256Hex(`${message}|${catalogJson}`).slice(0, 32)}`,
        cacheTtlMs: 5 * 60 * 1000,
        beforeNetwork: gate.beforeNetwork,
      });
      if (result.ok) {
        const parsed = obj(result.json);
        const answerText = sanitizeAiText(parsed.answer, 1200);
        const knownIds = new Set(products.map((p) => p.id));
        const recommended = (
          Array.isArray(parsed.recommendedProductIds)
            ? parsed.recommendedProductIds
            : []
        )
          .map((id) => str(id, 120))
          .filter((id) => knownIds.has(id))
          .slice(0, 3);
        if (answerText) {
          data = {
            storeSlug: slug,
            answer: answerText,
            recommendedProductIds: recommended,
            products: products.filter((p) => recommended.includes(p.id)),
          };
        } else {
          result = { ...result, ok: false };
        }
      }
    }
    const source = gate.disabled ? 'local' : sourceOf(result);
    await recordAiUsage({
      feature: 'concierge',
      identity,
      storeSlug: slug,
      source,
      model: result?.model,
      ok: true,
      errorCode: result?.errorCode ?? null,
      latencyMs: result?.latencyMs,
      usage: result?.usage,
    });
    answer(res, data, { source, gate, model: result?.model, latencyMs: result?.latencyMs });
  } catch (err) {
    safeApiError(err, res, { scope: 'ai/concierge', status: 502 });
  }
}

// ---------------------------------------------------------------------------
// adminAi — GET config/quota/telemetry, POST config (admin only)
// ---------------------------------------------------------------------------

interface AiTelemetry {
  available: boolean;
  windowHours: number;
  total: number;
  bySource: Record<string, number>;
  byFeature: Record<string, { total: number; gemini: number; tokens: number }>;
  totalTokens: number;
  avgLatencyMs: number | null;
}

async function aiTelemetry(windowHours = 168): Promise<AiTelemetry> {
  const empty: AiTelemetry = {
    available: false,
    windowHours,
    total: 0,
    bySource: {},
    byFeature: {},
    totalTokens: 0,
    avgLatencyMs: null,
  };
  const cfg = supabaseServiceConfig();
  if (!cfg || Date.now() < usageLogsUnavailableUntil) return empty;
  // Preferred: aggregate RPC (supabase/ai-agent-os-upgrade.sql).
  const rpc = await supabaseRest(
    cfg,
    'rpc/ai_usage_summary',
    { method: 'POST', body: JSON.stringify({ p_hours: windowHours }) },
    3000,
  );
  if (rpc.ok) {
    const raw: unknown = Array.isArray(rpc.data) ? rpc.data[0] : rpc.data;
    const summary = obj(
      typeof raw === 'object' && raw !== null && 'ai_usage_summary' in obj(raw)
        ? obj(raw).ai_usage_summary
        : raw,
    );
    if (Object.keys(summary).length > 0) {
      return {
        available: true,
        windowHours,
        total: clampInt(summary.total, 0, 100_000_000, 0),
        bySource: obj(summary.by_source) as Record<string, number>,
        byFeature: obj(summary.by_feature) as AiTelemetry['byFeature'],
        totalTokens: clampInt(summary.total_tokens, 0, 100_000_000, 0),
        avgLatencyMs:
          num(summary.avg_latency_ms) !== null
            ? Math.round(num(summary.avg_latency_ms) as number)
            : null,
      };
    }
  }
  // Fallback: bounded row read + in-code aggregate (also the
  // pre-SQL path — a missing table reports available:false).
  const since = new Date(Date.now() - windowHours * 3600 * 1000).toISOString();
  const res = await supabaseRest(
    cfg,
    `ai_usage_logs?created_at=gte.${encodeURIComponent(since)}` +
      '&select=feature,source,total_tokens,latency_ms&order=created_at.desc&limit=2000',
    {},
    3000,
  );
  if (!res.ok || !Array.isArray(res.data)) {
    const code = str(obj(res.data).code, 40);
    if (res.status === 404 || code === 'PGRST205' || code === '42P01') {
      usageLogsUnavailableUntil = Date.now() + USAGE_LOG_RETRY_MS;
    }
    return empty;
  }
  const telemetry: AiTelemetry = { ...empty, available: true, bySource: {}, byFeature: {} };
  let latencySum = 0;
  let latencyCount = 0;
  for (const rawRow of res.data as Record<string, unknown>[]) {
    const feature = str(rawRow.feature, 32) || 'unknown';
    const source = str(rawRow.source, 32) || 'unknown';
    const tokens = num(rawRow.total_tokens) ?? 0;
    telemetry.total += 1;
    telemetry.bySource[source] = (telemetry.bySource[source] ?? 0) + 1;
    const bucket = telemetry.byFeature[feature] ?? {
      total: 0, gemini: 0, tokens: 0,
    };
    bucket.total += 1;
    if (source === 'gemini') bucket.gemini += 1;
    bucket.tokens += tokens;
    telemetry.byFeature[feature] = bucket;
    telemetry.totalTokens += tokens;
    const latency = num(rawRow.latency_ms);
    if (latency !== null) {
      latencySum += latency;
      latencyCount += 1;
    }
  }
  telemetry.avgLatencyMs =
    latencyCount > 0 ? Math.round(latencySum / latencyCount) : null;
  return telemetry;
}

async function adminAiPayload(): Promise<Row> {
  const [config, telemetry24h, telemetry7d] = await Promise.all([
    getAiConfig(true),
    aiTelemetry(24),
    aiTelemetry(168),
  ]);
  const resolution = resolveGeminiModel();
  return {
    config,
    model: {
      current: resolution.model,
      explicit: resolution.explicit,
      explicitEnv: resolution.explicitEnv,
      isPro: resolution.isPro,
      fallbackModel: resolution.fallbackModel,
      geminiConfigured: geminiConfigured(),
      // Pro is env-only by design; the admin panel cannot select it.
      proSelectableFromAdmin: false,
    },
    cache: geminiCacheStats(),
    quota: {
      perFeatureDaily: config.quotas,
      globalDailyQuota: config.globalDailyQuota,
      geminiServedTodayMemory: memoryCount(`${utcDay()}:global:all`),
    },
    telemetry: { last24h: telemetry24h, last7d: telemetry7d },
    usageLogsAvailable: telemetry7d.available,
  };
}

export async function adminAi(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    if (!isSameOrigin(req)) {
      fail(res, 403, 'cross_origin', 'الطلب ده من مصدر غير مسموح.');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'POST') {
      fail(res, 405, 'method_not_allowed', 'الطريقة دي مش مدعومة.');
      return;
    }
    // Platform admin only — the ADMIN_OWNER_EMAIL owner, via the
    // shared admin guard (HttpOnly session cookie only).
    const adminEmail = await verifyAdminDefensive(req);
    if (!adminEmail || !isPlatformAdminEmail(adminEmail)) {
      const failure = adminAuthFailure(req);
      res.status(failure.status).json(failure.body);
      return;
    }
    if (req.method === 'GET') {
      const data = await adminAiPayload();
      res.status(200).json({ ok: true, data, ...data });
      return;
    }
    const body = parseBody(req);
    if (!body) {
      fail(res, 400, 'bad_body', 'بيانات الإعدادات مش سليمة.');
      return;
    }
    if (str(body.action, 40) === 'clear_cache') {
      clearGeminiCache();
      const data = await adminAiPayload();
      res.status(200).json({
        ok: true,
        messageAr: 'اتمسح كاش الذكاء الاصطناعي على النسخة الحالية.',
        data,
        ...data,
      });
      return;
    }
    const current = await getAiConfig(true);
    const next = sanitizeAiConfig(
      body.config && typeof body.config === 'object' ? body.config : body,
      current,
    );
    next.updatedAt = new Date().toISOString();
    next.updatedBy = 'platform-admin';
    const write = await upsertAdminSettings(req, [
      { key: AI_CONFIG_KEY, value: next },
    ]);
    if (!write.ok) {
      fail(
        res,
        502,
        'ai_config_write_failed',
        write.via === 'none'
          ? 'حفظ إعدادات الذكاء الاصطناعي مش مهيأ — متغيرات Supabase ناقصة، والإعدادات ما اتحفظتش.'
          : 'حفظ إعدادات الذكاء الاصطناعي فشل — الإعدادات ما اتحفظتش، حاول تاني.',
        { code: write.code || `http_${write.status}` },
      );
      return;
    }
    // Same-instance kill switch takes effect immediately; other
    // warm instances pick it up within the 15s config cache.
    configCache = { expiresAt: Date.now() + CONFIG_CACHE_MS, config: next };
    const auditLogged = await logAdminAudit(
      req,
      adminEmail,
      'AI_CONFIG_UPDATED',
      'settings',
      AI_CONFIG_KEY,
      `تحديث إعدادات الذكاء الاصطناعي (مفعّل: ${next.enabled && !next.killSwitch ? 'نعم' : 'لا'})`,
      {
        enabled: next.enabled,
        killSwitch: next.killSwitch,
        features: next.features,
        quotas: next.quotas,
        globalDailyQuota: next.globalDailyQuota,
      },
    );
    const data = await adminAiPayload();
    res.status(200).json({
      ok: true,
      auditLogged,
      persistedVia: write.via,
      messageAr: 'اتحفظت إعدادات الذكاء الاصطناعي.',
      data,
      ...data,
    });
  } catch (err) {
    safeApiError(err, res, { scope: 'ai/admin', status: 502 });
  }
}

// ---------------------------------------------------------------------------
// Handler map for api/router.ts wiring (parent/coordinator owns the
// router edit). Suggested routes:
//   'ai/vision'           -> visionAnalyze
//   'ai/studio-copilot'   -> studioCopilot
//   'ai/merchant-advisor' -> merchantAdvisor
//   'ai/platform'         -> platformAssistant
//   'ai/store-concierge'  -> storeConcierge
//   'admin/ai'            -> adminAi   (GET + POST)
// ---------------------------------------------------------------------------


export async function templateRecommendations(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = postBody(req, res);
  if (!body) return;
  const guard = await guardPublicAi(req, res, body);
  if (!guard.ok) return;
  if (
    !(await enforceRateLimit(req, res, {
      bucket: 'ai-template-recommendations',
      limit: 30,
      windowSec: 60,
      identity: guard.email ?? `ip:${clientBucketIp(req)}`,
    }))
  ) {
    return;
  }
  const brief = String(body.brief ?? body.niche ?? body.storeName ?? '').slice(0, 600);
  const items = matchTemplatesTop5({ niche: nicheFromText(brief), tone: 'editorial', colors: [], layoutKeywords: brief.split(/\s+/).slice(0,8), summary: brief });
  res.status(200).json({ ok: true, source: 'deterministic', items, recommendations: items });
}

export const aiAgentHandlers = {
  visionAnalyze,
  studioCopilot,
  merchantAdvisor,
  platformAssistant,
  storeConcierge,
  adminAi,
} as const;

export const AI_AGENT_ROUTES: Record<
  string,
  (req: ApiRequest, res: ApiResponse) => Promise<void>
> = {
  'ai/vision-analyze': visionAnalyze,
  'ai/vision': visionAnalyze,
  'ai/studio-copilot': studioCopilot,
  'ai/merchant-advisor': merchantAdvisor,
  'ai/platform-assistant': platformAssistant,
  'ai/platform': platformAssistant,
  'ai/store-concierge': storeConcierge,
  'ai/admin-ops': adminAi,
  'admin/ai': adminAi,
  'ai/template-recommendations': templateRecommendations,
};
