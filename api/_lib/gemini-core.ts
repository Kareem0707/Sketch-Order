// Sketch Order — Gemini core (Sketch AI Agent, backend only).
//
// ONE server-side Gemini caller for every AI surface. Rules:
//
//   - FASTEST FIRST: the default model is gemini-flash-lite-latest
//     with minimal thinking. Total wall-clock budget per callGemini
//     (including any fallback attempt) is <= 6000ms — callers pass a
//     smaller timeoutMs, never a larger effective one.
//   - Env override, in precedence order:
//       GEMINI_FLASH_MODEL  (the fast lane; wins when set)
//       GEMINI_MODEL        (legacy name the analyze-niche handler
//                            already honours)
//     A Pro model is used ONLY when one of those env vars explicitly
//     names it — there is no code path, admin setting or request
//     field that can select Pro. When an explicit Pro model fails
//     (429/503/404/400/timeout/network) the call retries ONCE on
//     gemini-flash-lite-latest inside the same 6s budget; when the
//     lite model itself fails there is no second network call and
//     the caller answers its deterministic local fallback.
//   - GEMINI_API_KEY is server-only (x-goog-api-key header), never
//     logged, never returned. No key => { ok:false,
//     errorCode:'not_configured' } and the caller falls back local.
//   - Successful results are cached in-process (LRU + TTL, keyed by
//     a caller-supplied cacheKey or a hash of the full request).
//     Cache hits never touch the network and never burn quota —
//     the optional beforeNetwork gate (quota/kill checks) runs only
//     on a cache miss, immediately before the first network call.
//   - A 429/503 opens a short circuit breaker (honouring
//     Retry-After, clamped 30s..5min) so a quota-exhausted key
//     degrades to local fallbacks instead of hammering Google.
//   - A responseSchema rejection (400) is remembered per model and
//     the NEXT call to that model goes schema-less (same lesson as
//     brand-preview/analyze-niche: never a blind second call).
//
// Never throws. Every failure is a typed result the handler turns
// into its deterministic fallback — the AI layer can degrade, it
// cannot dead-end a merchant or shopper.
import { env, fetchWithTimeout } from './server.ts';
import { sha256Hex } from './ai-guardrails.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest';
export const GEMINI_MAX_TIMEOUT_MS = 6000;
const MODEL_NAME_RE = /^[a-z0-9][a-z0-9.-]{2,60}$/i;
const CACHE_MAX_ENTRIES = 300;
const CACHE_DEFAULT_TTL_MS = 10 * 60 * 1000;
const BREAKER_DEFAULT_MS = 60 * 1000;
const BREAKER_MIN_MS = 30 * 1000;
const BREAKER_MAX_MS = 5 * 60 * 1000;
/** A Pro attempt never eats the whole budget: lite fallback room. */
const PRO_ATTEMPT_CAP_MS = 4000;
const FALLBACK_MIN_MS = 800;

export interface GeminiModelResolution {
  /** Model the next call will try first. */
  model: string;
  /** True when an env var named the model (the only Pro path). */
  explicit: boolean;
  /** Which env var named it, when explicit. */
  explicitEnv: 'GEMINI_FLASH_MODEL' | 'GEMINI_MODEL' | null;
  isPro: boolean;
  /** Model retried once when an explicit non-default model fails. */
  fallbackModel: string;
}

/**
 * Resolve the model from env. GEMINI_FLASH_MODEL beats GEMINI_MODEL
 * (it is the more specific knob); an invalid value in either is
 * ignored rather than sent to Google. No env => flash-lite.
 */
export function resolveGeminiModel(): GeminiModelResolution {
  const e = env();
  const candidates: readonly (readonly [
    'GEMINI_FLASH_MODEL' | 'GEMINI_MODEL',
    string,
  ])[] = [
    ['GEMINI_FLASH_MODEL', (e.GEMINI_FLASH_MODEL || '').trim()],
    ['GEMINI_MODEL', (e.GEMINI_MODEL || '').trim()],
  ];
  for (const [name, value] of candidates) {
    if (value && MODEL_NAME_RE.test(value)) {
      return {
        model: value,
        explicit: true,
        explicitEnv: name,
        isPro: /pro/i.test(value),
        fallbackModel: DEFAULT_GEMINI_MODEL,
      };
    }
  }
  return {
    model: DEFAULT_GEMINI_MODEL,
    explicit: false,
    explicitEnv: null,
    isPro: false,
    fallbackModel: DEFAULT_GEMINI_MODEL,
  };
}

/** True when a server Gemini key is present (value never exposed). */
export function geminiConfigured(): boolean {
  return Boolean((env().GEMINI_API_KEY || '').trim());
}

export interface GeminiFunctionCall {
  name: string;
  args: Record<string, unknown>;
}

export interface GeminiUsage {
  promptTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export type GeminiErrorCode =
  | 'not_configured'
  | 'circuit_open'
  | 'gate_blocked'
  | 'http_error'
  | 'timeout'
  | 'network'
  | 'empty_response'
  | 'invalid_json';

export interface GeminiResult {
  ok: boolean;
  /** 'gemini' = fresh network answer, 'cache' = served from cache,
   *  'none' = no model answer; caller MUST use its local fallback. */
  source: 'gemini' | 'cache' | 'none';
  /** Model that produced the answer (or was attempted last). */
  model: string;
  /** True when an explicit model failed and lite answered instead. */
  fellBackToLite: boolean;
  text: string;
  /** Parsed JSON when responseSchema/json mode was requested. */
  json: unknown;
  functionCalls: GeminiFunctionCall[];
  usage: GeminiUsage | null;
  latencyMs: number;
  errorCode: GeminiErrorCode | null;
  httpStatus: number | null;
}

export interface GeminiCallOptions {
  /** Trusted system instruction (build via ai-guardrails). */
  systemInstruction?: string;
  /** User turn text. Untrusted parts must already be wrapped. */
  prompt: string;
  /** Optional vision image (already magic-byte validated). */
  image?: { mime: string; base64: string };
  /** Gemini responseSchema; implies JSON mode. */
  responseSchema?: Record<string, unknown>;
  /** Ask for JSON without a schema (parsed into result.json). */
  jsonMode?: boolean;
  /** Native function declarations (studio copilot whitelist). */
  functionDeclarations?: readonly Record<string, unknown>[];
  temperature?: number;
  maxOutputTokens?: number;
  /** Clamped to <= GEMINI_MAX_TIMEOUT_MS total, fallback included. */
  timeoutMs?: number;
  /** Stable cache identity; hashed before storage. Omit = hash of
   *  the full request. Pass cacheTtlMs: 0 to disable caching. */
  cacheKey?: string;
  cacheTtlMs?: number;
  /**
   * Quota/kill gate, invoked ONLY on a cache miss right before the
   * first network attempt. Return false to block the call (result
   * errorCode 'gate_blocked'); the caller then answers locally.
   */
  beforeNetwork?: () => Promise<boolean>;
  /** Log scope label, e.g. 'ai/vision'. Never carries user content. */
  scope?: string;
}

// ---------------------------------------------------------------------------
// In-process cache + circuit breaker (per warm instance, best effort;
// correctness never depends on either).
// ---------------------------------------------------------------------------

interface CacheEntry {
  expiresAt: number;
  result: GeminiResult;
}
const resultCache = new Map<string, CacheEntry>();
let cacheHits = 0;
let cacheMisses = 0;
let cooldownUntil = 0;
const schemaUnsupportedModels = new Set<string>();

function cacheKeyOf(opts: GeminiCallOptions, model: string): string {
  if (opts.cacheKey) return sha256Hex(`ai:${model}:${opts.cacheKey}`);
  return sha256Hex(
    JSON.stringify({
      model,
      system: opts.systemInstruction ?? '',
      prompt: opts.prompt,
      image: opts.image ? sha256Hex(opts.image.base64) : '',
      schema: opts.responseSchema ?? null,
      json: opts.jsonMode === true,
      functions: opts.functionDeclarations ?? null,
      temperature: opts.temperature ?? null,
    }),
  );
}

function cacheGet(key: string): GeminiResult | null {
  const hit = resultCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    resultCache.delete(key);
    return null;
  }
  // LRU touch.
  resultCache.delete(key);
  resultCache.set(key, hit);
  return JSON.parse(JSON.stringify(hit.result)) as GeminiResult;
}

function cacheSet(key: string, result: GeminiResult, ttlMs: number): void {
  if (ttlMs <= 0) return;
  const now = Date.now();
  for (const [k, v] of resultCache) {
    if (v.expiresAt <= now) resultCache.delete(k);
  }
  while (resultCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = resultCache.keys().next().value;
    if (oldest === undefined) break;
    resultCache.delete(oldest);
  }
  resultCache.set(key, {
    expiresAt: now + ttlMs,
    result: JSON.parse(JSON.stringify(result)) as GeminiResult,
  });
}

export interface GeminiCacheStats {
  entries: number;
  hits: number;
  misses: number;
  circuitOpen: boolean;
  cooldownRemainingMs: number;
}

/** Admin telemetry snapshot (counts only, never content). */
export function geminiCacheStats(): GeminiCacheStats {
  return {
    entries: resultCache.size,
    hits: cacheHits,
    misses: cacheMisses,
    circuitOpen: Date.now() < cooldownUntil,
    cooldownRemainingMs: Math.max(0, cooldownUntil - Date.now()),
  };
}

/** Test/admin reset of the in-process cache + breaker. */
export function clearGeminiCache(): void {
  resultCache.clear();
  cacheHits = 0;
  cacheMisses = 0;
  cooldownUntil = 0;
  schemaUnsupportedModels.clear();
}

// ---------------------------------------------------------------------------
// One network attempt
// ---------------------------------------------------------------------------

interface AttemptOutcome {
  result: GeminiResult;
  /** HTTP status when Google answered, else null. */
  httpStatus: number | null;
  retryAfterMs: number | null;
}

function failure(
  model: string,
  errorCode: GeminiErrorCode,
  latencyMs: number,
  httpStatus: number | null = null,
): GeminiResult {
  return {
    ok: false,
    source: 'none',
    model,
    fellBackToLite: false,
    text: '',
    json: null,
    functionCalls: [],
    usage: null,
    latencyMs,
    errorCode,
    httpStatus,
  };
}

function parseUsage(raw: unknown): GeminiUsage | null {
  if (!raw || typeof raw !== 'object') return null;
  const u = raw as Record<string, unknown>;
  const num = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null;
  return {
    promptTokens: num(u.promptTokenCount),
    outputTokens: num(u.candidatesTokenCount),
    totalTokens: num(u.totalTokenCount),
  };
}

async function attempt(
  apiKey: string,
  model: string,
  opts: GeminiCallOptions,
  budgetMs: number,
): Promise<AttemptOutcome> {
  const started = Date.now();
  const isPro = /pro/i.test(model);
  const wantsJson = Boolean(opts.responseSchema) || opts.jsonMode === true;
  const parts: Record<string, unknown>[] = [{ text: opts.prompt }];
  if (opts.image) {
    parts.push({
      inlineData: { mimeType: opts.image.mime, data: opts.image.base64 },
    });
  }
  const generationConfig: Record<string, unknown> = {
    temperature: opts.temperature ?? 0.3,
    // Minimal thinking on the fast lane; explicit Pro models do not
    // accept 'minimal', so they get the lowest level they support.
    thinkingConfig: { thinkingLevel: isPro ? 'low' : 'minimal' },
    maxOutputTokens: Math.min(
      8192,
      Math.max(64, Math.floor(opts.maxOutputTokens ?? 2048)),
    ),
  };
  if (wantsJson && !opts.functionDeclarations?.length) {
    generationConfig.responseMimeType = 'application/json';
    if (opts.responseSchema && !schemaUnsupportedModels.has(model)) {
      generationConfig.responseSchema = opts.responseSchema;
    }
  }
  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts }],
    generationConfig,
  };
  if (opts.systemInstruction) {
    body.systemInstruction = { parts: [{ text: opts.systemInstruction }] };
  }
  if (opts.functionDeclarations?.length) {
    body.tools = [{ functionDeclarations: opts.functionDeclarations }];
    body.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
  }

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
      },
      Math.max(250, budgetMs),
    );
  } catch (err) {
    const timedOut =
      err instanceof Error &&
      (err.name === 'AbortError' || /abort|timeout/i.test(err.message));
    return {
      result: failure(
        model,
        timedOut ? 'timeout' : 'network',
        Date.now() - started,
      ),
      httpStatus: null,
      retryAfterMs: null,
    };
  }

  const latencyMs = Date.now() - started;
  if (!res.ok) {
    if (res.status === 400 && opts.responseSchema) {
      // Schema rejected for this model: remember, next call to the
      // same model goes schema-less. This call answers local (or
      // the lite fallback when an explicit model was attempted).
      schemaUnsupportedModels.add(model);
    }
    const retryAfterSec = Number(res.headers.get('retry-after'));
    return {
      result: failure(model, 'http_error', latencyMs, res.status),
      httpStatus: res.status,
      retryAfterMs:
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(BREAKER_MAX_MS, Math.max(BREAKER_MIN_MS, retryAfterSec * 1000))
          : null,
    };
  }

  const payload = (await res.json().catch(() => null)) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: unknown;
          functionCall?: { name?: unknown; args?: unknown };
        }>;
      };
    }>;
    usageMetadata?: unknown;
  } | null;
  const responseParts = payload?.candidates?.[0]?.content?.parts ?? [];
  const text = responseParts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
  const functionCalls: GeminiFunctionCall[] = [];
  for (const part of responseParts) {
    const call = part?.functionCall;
    if (call && typeof call.name === 'string' && call.name) {
      functionCalls.push({
        name: call.name,
        args:
          call.args && typeof call.args === 'object' && !Array.isArray(call.args)
            ? (call.args as Record<string, unknown>)
            : {},
      });
    }
  }
  if (!text && functionCalls.length === 0) {
    return {
      result: failure(model, 'empty_response', latencyMs, res.status),
      httpStatus: res.status,
      retryAfterMs: null,
    };
  }
  let json: unknown = null;
  if (wantsJson && text) {
    const cleaned = text
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    try {
      json = JSON.parse(cleaned) as unknown;
    } catch {
      return {
        result: failure(model, 'invalid_json', latencyMs, res.status),
        httpStatus: res.status,
        retryAfterMs: null,
      };
    }
  }
  return {
    result: {
      ok: true,
      source: 'gemini',
      model,
      fellBackToLite: false,
      text,
      json,
      functionCalls,
      usage: parseUsage(payload?.usageMetadata),
      latencyMs,
      errorCode: null,
      httpStatus: res.status,
    },
    httpStatus: res.status,
    retryAfterMs: null,
  };
}

// ---------------------------------------------------------------------------
// Public caller: cache -> gate -> attempt (+ lite fallback) -> cache
// ---------------------------------------------------------------------------

export async function callGemini(
  opts: GeminiCallOptions,
): Promise<GeminiResult> {
  const started = Date.now();
  const resolution = resolveGeminiModel();
  const budgetMs = Math.min(
    GEMINI_MAX_TIMEOUT_MS,
    Math.max(500, Math.floor(opts.timeoutMs ?? GEMINI_MAX_TIMEOUT_MS)),
  );
  const ttlMs = opts.cacheTtlMs ?? CACHE_DEFAULT_TTL_MS;
  const key = cacheKeyOf(opts, resolution.model);

  if (ttlMs > 0) {
    const cached = cacheGet(key);
    if (cached) {
      cacheHits += 1;
      return { ...cached, source: 'cache', latencyMs: Date.now() - started };
    }
    cacheMisses += 1;
  }

  const apiKey = (env().GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return failure(resolution.model, 'not_configured', Date.now() - started);
  }
  if (Date.now() < cooldownUntil) {
    return failure(resolution.model, 'circuit_open', Date.now() - started);
  }
  if (opts.beforeNetwork) {
    let allowed = false;
    try {
      allowed = await opts.beforeNetwork();
    } catch {
      allowed = false;
    }
    if (!allowed) {
      return failure(resolution.model, 'gate_blocked', Date.now() - started);
    }
  }

  const scope = opts.scope ?? 'ai';
  const firstBudget =
    resolution.model !== DEFAULT_GEMINI_MODEL
      ? Math.min(budgetMs, PRO_ATTEMPT_CAP_MS)
      : budgetMs;
  const first = await attempt(apiKey, resolution.model, opts, firstBudget);
  if (first.result.ok) {
    cooldownUntil = 0;
    cacheSet(key, first.result, ttlMs);
    return first.result;
  }

  // Explicit non-default model failed: ONE retry on flash-lite
  // inside the remaining budget. The default lite model never
  // retries itself — the handler's local fallback answers instead.
  const remainingMs = budgetMs - (Date.now() - started);
  if (
    resolution.model !== DEFAULT_GEMINI_MODEL &&
    remainingMs >= FALLBACK_MIN_MS
  ) {
    console.warn(
      `[${scope}] gemini ${resolution.model} ${first.result.errorCode}` +
        `${first.httpStatus ? ` http_${first.httpStatus}` : ''} -> lite fallback`,
    );
    const second = await attempt(
      apiKey,
      DEFAULT_GEMINI_MODEL,
      opts,
      remainingMs,
    );
    if (second.result.ok) {
      cooldownUntil = 0;
      const result = { ...second.result, fellBackToLite: true };
      cacheSet(key, result, ttlMs);
      return result;
    }
    if (second.httpStatus === 429 || second.httpStatus === 503) {
      cooldownUntil = Date.now() + (second.retryAfterMs ?? BREAKER_DEFAULT_MS);
    }
    console.warn(
      `[${scope}] gemini lite fallback ${second.result.errorCode}` +
        `${second.httpStatus ? ` http_${second.httpStatus}` : ''}, local fallback`,
    );
    return { ...second.result, fellBackToLite: true };
  }

  if (first.httpStatus === 429 || first.httpStatus === 503) {
    cooldownUntil = Date.now() + (first.retryAfterMs ?? BREAKER_DEFAULT_MS);
  }
  console.warn(
    `[${scope}] gemini ${resolution.model} ${first.result.errorCode}` +
      `${first.httpStatus ? ` http_${first.httpStatus}` : ''}, local fallback`,
  );
  return first.result;
}
