// Sketch Order — niche analysis + Gemini PLANNER for Universal
// Brand Preview. POST /api/brand-preview/analyze-niche
//   { storeName?, description?|brief?|nicheBrief?, selectedNiche?,
//     selectedSubStyle?, categories?, productTitles?|products?,
//     variantsOverride?: boolean|null, turnstileToken?, lang? }
//   -> { ok, source: 'gemini'|'local', cached?, data, ...data }
//   data = NicheAnalysis (products expanded to 16-20, categories 4)
//          + BrandPreviewPlan fields (variantDecision, mediaDirective,
//            customNiche, imageSearchQueries, specialTemplatePlans[10],
//            archetypeCopyVariants[24+]) + plan (same object nested).
//
// Contract:
//   - Brief is PRIMARY: a manually selected niche is a hint that
//     loses whenever the brief classifies elsewhere
//     (customNiche.briefOverrodeSelection reports it). With no brief,
//     the selection anchors the deterministic bank instead.
//   - ONE structured Gemini call (responseSchema, compact blueprint
//     digest), timeout 9000ms, server key only (never VITE_*,
//     never logged/returned). A schema rejection (400) is remembered
//     per instance and the NEXT call goes schema-less — never a
//     second call inside one request.
//   - Deterministic fallback mirrors the exact plan schema
//     (api/_lib/brand-preview-planner buildFallbackPlan): no key,
//     timeout, provider error or invalid JSON all answer local.
//     Gemini plan fragments are sanitize/repaired (blueprint word
//     budgets, policy, exact counts) rather than trusted.
//   - Semantic cache: hashed token-set signature of brief+store+
//     categories (selected niche only when brief is empty), Gemini
//     results only, 30min TTL. Consulted AFTER rate-limit +
//     Turnstile so a spent token cannot replay into a cached hit.
//   - Guards unchanged: same-origin POST, durable rate limit
//     12/10min/IP (last-hop identity), Turnstile 'brand_preview_ai'
//     for guests (verified identities skip), circuit breaker on
//     Gemini 429/503, bidi/URL/contrast hardening of core copy.
import {
  env,
  fetchWithTimeout,
  header,
  isSameOrigin,
  parseBody,
  str,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { checkDurableRateLimit, safeApiError } from '../rate-limit.ts';
import { matchTemplatesTop5 } from '../ai-agent.ts';
import { enforceTurnstile } from '../turnstile.ts';
import {
  buildFallbackPlan,
  cleanPlannerText,
  customBriefProfile,
  isSpecificCustomBrief,
  plannerPrompt,
  plannerResponseSchema,
  sanitizePlan,
  semanticCacheKey,
  type MerchantPlannerInput,
} from '../brand-preview-planner.ts';
import type { BrandPreviewPlan } from '../../../src/data/template-blueprints.ts';
import {
  analyzeNicheLocally,
  isBrandPreviewNiche,
  normalizeSubStyle,
  sanitizeNicheAnalysis,
  type NicheAnalysis,
} from '../../../src/utils/nicheMediaEngine.ts';

const RATE_LIMIT = 12;
const RATE_WINDOW_SEC = 600;
const GEMINI_TIMEOUT_MS = 7000;
const DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest';

const CAPS = {
  nicheBrief: 120,
  heroTitle: 60,
  description: 200,
  categories: 4,
  category: 40,
  productTitle: 80,
  productDescription: 200,
} as const;
const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;
const BREAKER_DEFAULT_MS = 60 * 1000;
const BREAKER_MIN_MS = 30 * 1000;
const BREAKER_MAX_MS = 5 * 60 * 1000;
const URL_LIKE_RE =
  /(?:https?:\/\/|www\.)|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|eg|me|info|shop|store|link|xyz|online|site)\b/i;

const cleanText = (value: string, max: number): string =>
  cleanPlannerText(value, max);

/** WCAG relative-luminance contrast of a #rrggbb against white. */
function contrastOnWhite(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) return 0;
  const digits = match[1];
  const channel = (i: number) => {
    const c = parseInt(digits.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return 1.05 / (luminance + 0.05);
}

/** Core-copy hardening shared by Gemini and local results. Product/
 *  category lists come from the plan (16-20 / exactly 4), already
 *  policy-sanitized by the planner. */
function hardenCore(analysis: NicheAnalysis): NicheAnalysis {
  const bank = sanitizeNicheAnalysis({
    niche: analysis.niche,
    subStyle: analysis.subStyle,
  });
  return {
    ...analysis,
    nicheBrief: cleanText(analysis.nicheBrief, CAPS.nicheBrief),
    heroTitle: cleanText(analysis.heroTitle, CAPS.heroTitle),
    description: cleanText(analysis.description, CAPS.description),
    accentColor:
      contrastOnWhite(analysis.accentColor) >= 3
        ? analysis.accentColor.toLowerCase()
        : (bank?.accentColor ?? '#111827'),
    matchedKeywords: analysis.matchedKeywords
      .map((k) => cleanText(k, CAPS.category))
      .filter(Boolean)
      .slice(0, 8),
  };
}

interface PlannerResult {
  analysis: NicheAnalysis;
  plan: BrandPreviewPlan;
}

function toPayload(result: PlannerResult): Record<string, unknown> {
  const { analysis, plan } = result;
  return {
    ...analysis,
    // Plan lists win: categories exactly 4, products 16-20.
    categories: plan.categories,
    products: plan.products,
    variantDecision: plan.variantDecision,
    mediaDirective: plan.mediaDirective,
    customNiche: plan.customNiche,
    imageSearchQueries: plan.imageSearchQueries,
    specialTemplatePlans: plan.specialTemplatePlans,
    archetypeCopyVariants: plan.archetypeCopyVariants,
    recommendedTemplateSlugs: matchTemplatesTop5({ niche: String(analysis.niche ?? 'general'), tone: 'editorial', colors: [], layoutKeywords: plan.categories, summary: '' }),
    plan,
  };
}

// Semantic result cache (Gemini only) + circuit breaker. Per warm
// instance, best-effort quota saving; correctness never depends on it.
const resultCache = new Map<string, { expiresAt: number; result: PlannerResult }>();
let geminiCooldownUntil = 0;
let geminiSchemaUnsupported = false;

function rateIdentityIp(req: ApiRequest): string {
  const valid = (value: string): string => {
    const ip = value.trim().slice(0, 64);
    return /^[0-9a-fA-F.:]+$/.test(ip) ? ip : '';
  };
  const real = valid(header(req, 'x-real-ip'));
  if (real) return real;
  const hops = header(req, 'x-forwarded-for').split(',');
  return valid(hops[hops.length - 1] ?? '') || 'unknown';
}

function cacheGet(key: string): PlannerResult | null {
  const hit = resultCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    resultCache.delete(key);
    return null;
  }
  return JSON.parse(JSON.stringify(hit.result)) as PlannerResult;
}

function cacheSet(key: string, result: PlannerResult): void {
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
    expiresAt: now + CACHE_TTL_MS,
    result: JSON.parse(JSON.stringify(result)) as PlannerResult,
  });
}

function geminiModel(): string {
  const configured = (env().GEMINI_MODEL || '').trim();
  return /^[a-z0-9][a-z0-9.-]{2,60}$/i.test(configured)
    ? configured
    : DEFAULT_GEMINI_MODEL;
}

/**
 * Local classification with brief-primary semantics:
 *  - brief present -> classify the brief; a specific result beats
 *    the selected niche (briefOverrodeSelection), a general/no-hit
 *    result falls back to the selection as anchor;
 *  - brief absent -> selection anchors, else general.
 */
function classifyLocally(input: MerchantPlannerInput): {
  analysis: NicheAnalysis;
  briefOverrodeSelection: boolean;
} {
  const selected = isBrandPreviewNiche(input.selectedNiche)
    ? input.selectedNiche
    : null;
  if (!input.brief && !input.storeName) {
    const analysis = selected
      ? (sanitizeNicheAnalysis({
          niche: selected,
          subStyle: normalizeSubStyle(selected, input.selectedSubStyle),
        }) ?? analyzeNicheLocally({ storeName: '', description: '' }))
      : analyzeNicheLocally({ storeName: '', description: '' });
    return { analysis: hardenCore(analysis), briefOverrodeSelection: false };
  }
  const classified = analyzeNicheLocally({
    storeName: input.storeName,
    description: input.brief,
  });
  const profile = customBriefProfile(input.brief);
  if (profile) {
    const base = sanitizeNicheAnalysis({
      niche: profile.baseNiche,
      subStyle: profile.baseSubStyle,
    }) ?? classified;
    return {
      analysis: hardenCore({
        ...base,
        niche: profile.baseNiche,
        subStyle: profile.baseSubStyle as typeof base.subStyle,
        nicheBrief: profile.labelAr,
        heroTitle: profile.heroTitle,
        description: profile.description,
        accentColor: profile.accentColor,
        categories: profile.categories,
        products: profile.products,
        confidence: 0.92,
        matchedKeywords: ['انمي', 'ميداليات'],
      }),
      briefOverrodeSelection: Boolean(selected && selected !== profile.baseNiche),
    };
  }
  if (selected && classified.niche === 'general' && input.brief && isSpecificCustomBrief(input.brief)) {
    // Concrete unlisted brief: brief wins over the manual hint.
    // Handmade/gifts is the adaptation base; plan copy/products/
    // queries derive from the brief label, variants stay off.
    const base = sanitizeNicheAnalysis({ niche: 'handmade', subStyle: 'artisan_craft' }) ?? classified;
    return {
      analysis: hardenCore({ ...base, confidence: 0.62 }),
      briefOverrodeSelection: selected !== 'handmade',
    };
  }
  if (selected && classified.niche === 'general' && input.brief) {
    // Brief carried no taxonomy signal: keep the merchant's anchor
    // (custom label still derives from the brief text).
    const anchored = sanitizeNicheAnalysis({
      niche: selected,
      subStyle: normalizeSubStyle(selected, input.selectedSubStyle),
    });
    if (anchored) {
      return { analysis: hardenCore(anchored), briefOverrodeSelection: false };
    }
  }
  return {
    analysis: hardenCore(classified),
    briefOverrodeSelection: Boolean(
      selected && input.brief && classified.niche !== selected,
    ),
  };
}

async function planWithGemini(
  local: NicheAnalysis,
  input: MerchantPlannerInput,
): Promise<PlannerResult | null> {
  const apiKey = (env().GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (Date.now() < geminiCooldownUntil) {
    console.warn('[brand-preview/analyze-niche] gemini circuit-open, local fallback');
    return null;
  }
  const model = geminiModel();
  try {
    // ONE structured call per request, 9s ceiling.
    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            { role: 'user', parts: [{ text: plannerPrompt(local, input) }] },
          ],
          generationConfig: {
            temperature: 0.3,
            thinkingConfig: { thinkingLevel: 'minimal' },
            maxOutputTokens: 4096,
            responseMimeType: 'application/json',
            ...(geminiSchemaUnsupported
              ? {}
              : { responseSchema: plannerResponseSchema() }),
          },
        }),
      },
      GEMINI_TIMEOUT_MS,
    );
    if (!res.ok) {
      console.warn(`[brand-preview/analyze-niche] gemini ${model} http_${res.status}`);
      if (res.status === 400 && !geminiSchemaUnsupported) {
        // Schema rejected: remember for this instance; the NEXT
        // request goes schema-less. This request answers local —
        // no second call inside one request.
        geminiSchemaUnsupported = true;
      }
      if (res.status === 429 || res.status === 503) {
        const retryAfterSec = Number(res.headers.get('retry-after'));
        const cooldownMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(BREAKER_MAX_MS, Math.max(BREAKER_MIN_MS, retryAfterSec * 1000))
            : BREAKER_DEFAULT_MS;
        geminiCooldownUntil = Date.now() + cooldownMs;
      }
      return null;
    }
    geminiCooldownUntil = 0;
    const payload = (await res.json().catch(() => null)) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }>;
    } | null;
    const text = (payload?.candidates?.[0]?.content?.parts ?? [])
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');
    if (!text) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      console.warn(`[brand-preview/analyze-niche] gemini ${model} non-json`);
      return null;
    }
    const core = sanitizeNicheAnalysis(parsed);
    if (!core) {
      console.warn(`[brand-preview/analyze-niche] gemini ${model} invalid analysis`);
      return null;
    }
    const profile = customBriefProfile(input.brief);
    const analysis = profile
      ? hardenCore({
          ...core,
          niche: profile.baseNiche,
          subStyle: profile.baseSubStyle as typeof core.subStyle,
          nicheBrief: profile.labelAr,
          heroTitle: profile.heroTitle,
          description: profile.description,
          accentColor: profile.accentColor,
          categories: profile.categories,
          products: profile.products,
        })
      : hardenCore(core);
    // Brief-primary, final word: if the brief classified (locally or
    // via Gemini) away from the manual selection, report the override.
    const finalInput: MerchantPlannerInput = {
      ...input,
      briefOverrodeSelection: Boolean(
        input.brief &&
          input.selectedNiche &&
          isBrandPreviewNiche(input.selectedNiche) &&
          analysis.niche !== input.selectedNiche,
      ),
    };
    return { analysis, plan: sanitizePlan(parsed, analysis, finalInput) };
  } catch {
    console.warn(`[brand-preview/analyze-niche] gemini ${model} unreachable`);
    return null;
  }
}

function sanitizeMerchantList(
  raw: unknown,
  maxItems: number,
  maxChars: number,
): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const value =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object'
          ? String((item as Record<string, unknown>).title ?? '')
          : '';
    const clean = cleanText(value, maxChars);
    if (clean && !URL_LIKE_RE.test(clean) && !out.includes(clean)) {
      out.push(clean);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    if (req.method !== 'POST') {
      res.status(405).json({
        ok: false,
        errorCode: 'method_not_allowed',
        messageAr: 'الطريقة دي مش مدعومة.',
      });
      return;
    }
    if (!isSameOrigin(req)) {
      res.status(403).json({
        ok: false,
        errorCode: 'cross_origin',
        messageAr: 'الطلب ده من مصدر غير مسموح.',
      });
      return;
    }
    const body = parseBody(req);
    if (!body) {
      res.status(400).json({
        ok: false,
        errorCode: 'bad_body',
        messageAr: 'بيانات التحليل مش صالحة — حاول تاني.',
      });
      return;
    }
    const selectedRaw = str(body.selectedNiche ?? body.niche, 40).trim();
    const input: MerchantPlannerInput = {
      storeName: cleanText(str(body.storeName, 80), 80),
      brief: cleanText(
        str(body.brief ?? body.description ?? body.nicheBrief, 300),
        300,
      ),
      selectedNiche: isBrandPreviewNiche(selectedRaw) ? selectedRaw : undefined,
      selectedSubStyle: cleanText(
        str(body.selectedSubStyle ?? body.subStyle, 40),
        40,
      ) || undefined,
      merchantCategories: sanitizeMerchantList(body.categories, CAPS.categories, CAPS.category),
      merchantProductTitles: sanitizeMerchantList(
        body.productTitles ?? body.products,
        12,
        CAPS.productTitle,
      ),
      lang: body.lang === 'en' ? 'en' : 'ar',
      variantsOverride:
        typeof body.variantsOverride === 'boolean'
          ? body.variantsOverride
          : typeof body.variantsEnabled === 'boolean'
            ? body.variantsEnabled
            : null,
      briefOverrodeSelection: false,
    };

    const local = classifyLocally(input);
    input.briefOverrodeSelection = local.briefOverrodeSelection;
    const localResult: PlannerResult = {
      analysis: local.analysis,
      plan: buildFallbackPlan(local.analysis, input),
    };

    // Nothing to classify: deterministic local answer, no Gemini
    // quota, no rate-limit or Turnstile burn.
    if (!input.storeName && !input.brief) {
      const data = toPayload(localResult);
      res.status(200).json({ ok: true, source: 'local', data, ...data });
      return;
    }

    const rate = await checkDurableRateLimit(
      `brand-preview-analyze:ip:${rateIdentityIp(req)}`,
      RATE_LIMIT,
      RATE_WINDOW_SEC,
    );
    res.setHeader('X-RateLimit-Limit', String(RATE_LIMIT));
    if (rate.remaining >= 0) {
      res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    }
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        ok: false,
        errorCode: 'rate_limited',
        messageAr: 'طلبات تحليل كتير في وقت قصير — استنى شوية وحاول تاني.',
        retryAfterSec: rate.retryAfterSec,
      });
      return;
    }

    const verified = await verifyUser(req, body).catch(() => null);
    if (!verified && !(await enforceTurnstile(req, res, body, 'brand_preview_ai'))) {
      return;
    }

    // Semantic cache AFTER Turnstile (spent-token replay must fail
    // siteverify, never be served from cache).
    const key = semanticCacheKey(input);
    const cached = cacheGet(key);
    if (cached) {
      const data = toPayload(cached);
      res.status(200).json({ ok: true, source: 'gemini', cached: true, data, ...data });
      return;
    }

    const gemini = await planWithGemini(local.analysis, input);
    if (gemini) cacheSet(key, gemini);
    const result = gemini ?? localResult;
    const data = toPayload(result);
    res.status(200).json({
      ok: true,
      source: gemini ? 'gemini' : 'local',
      data,
      ...data,
    });
  } catch (err) {
    safeApiError(err, res, { scope: 'brand-preview/analyze-niche', status: 502 });
  }
}
