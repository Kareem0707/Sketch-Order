// Sketch Order — niche analysis + Gemini PLANNER for Universal
// Brand Preview. POST /api/brand-preview/analyze-niche
//   { storeName? (<=60), description?|brief?|nicheBrief? (<=280),
//     selectedNiche?|niche? (allowlist), selectedSubStyle?|subStyle?,
//     categories? (<=4 x <=40), productTitles?|products? (<=12 x <=80),
//     variantsOverride?: boolean|null, visitorId?, turnstileToken?,
//     lang?: 'ar'|'en', customize?: boolean, credential? }
//   Strict validation (Stage 4 L6): unknown fields, wrong types,
//   over-bound values, invalid JSON, and a body with none of
//   niche/brief/storeName all answer 400
//   { ok:false, code:'invalid_request', errorCode:'invalid_request',
//     messageAr:'يرجى اختيار مجال النشاط أو كتابة وصف قصير أولاً.',
//     fields:[...] } (exact Stage 4 L6 copy; errorCode/fields are
//   tolerated extras mirroring the Turnstile 403 convention). An empty
//   POST therefore never returns the old ~82KB default plan.
//   -> { ok, source: 'gemini'|'local', sourceKind: 'ai_gemini'|
//        'local', cached?, latencyMs, model, data }
//        (source stays 'gemini' for existing clients; sourceKind
//        is the ai_gemini spelling newer clients may key on.)
//   data = NicheAnalysis (products expanded to 16-20, categories 4)
//          + BrandPreviewPlan fields FLAT, exactly once
//            (variantDecision, mediaDirective, customNiche,
//            imageSearchQueries, specialTemplatePlans[10],
//            archetypeCopyVariants[24+]). The old contract also
//            spread ...data at top level AND nested the same plan
//            under data.plan (~95KB raw anime / ~87KB fashion);
//            the client reconstructs the plan object from the flat
//            fields (GlobalBrandPreviewModal extractPlan). A size
//            guard trims copy (never counts) past 33KB raw.
//
// Contract:
//   - Brief is PRIMARY: a manually selected niche is a hint that
//     loses whenever the brief classifies elsewhere
//     (customNiche.briefOverrodeSelection reports it). With no brief,
//     the selection anchors the deterministic bank instead.
//   - ONE structured Gemini call via gemini-core (lightest model
//     gemini-flash-lite-latest unless env names another; least
//     thinking the model accepts — thinkingBudget:0 on 2.x lite,
//     thinkingLevel:'minimal' on 3.x lite / the latest alias which
//     400s on budget; compact SPECIAL-only blueprint digest;
//     responseSchema), 7000ms ceiling, server key only (never
//     VITE_*, never logged/returned). Identical parallel requests
//     share one in-flight call; semantic cache 30min.
//   - Deterministic fallback mirrors the exact plan schema
//     (api/_lib/brand-preview-planner buildFallbackPlan): no key,
//     timeout, provider error or invalid JSON all answer local.
//     Gemini plan fragments are sanitize/repaired (blueprint word
//     budgets, policy, exact counts) rather than trusted.
//   - Semantic cache: hashed token-set signature of brief+store+
//     categories (selected niche only when brief is empty), Gemini
//     results only, 30min TTL. Consulted AFTER rate-limit +
//     Turnstile so a spent token cannot replay into a cached hit.
//   - Guards (Stage 4 L6): same-origin POST; durable DUAL rate
//     limit 15/min/IP + 10/min identity (verified email, else
//     visitorId, else the IP itself) via durable-rate-limit
//     (Upstash/Postgres, in-memory floor). NOT the strict
//     fail-closed variant: that variant's only escape hatch is the
//     admin-login dev env, so using it here would 503 every
//     analysis whenever the durable store is unconfigured/down;
//     the memory floor still caps per-instance abuse and guests
//     remain behind fail-closed Turnstile. X-RateLimit-Limit/
//     -Remaining/-Reset ride EVERY response (binding bucket);
//     429 adds Retry-After. Turnstile 'brand_preview_ai' is
//     required for guests and skipped ONLY for a verified Google
//     ID token (verifyUser source 'google') or the admin session
//     cookie (auth-verify verifyAdminRequest) — a Supabase bearer
//     alone does not skip it. Circuit breaker on Gemini 429/503,
//     bidi/URL/contrast hardening of core copy.
import {
  header,
  isSameOrigin,
  parseBody,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { callGemini } from '../gemini-core.ts';
import { aiGateExternal, recordAiUsageExternal } from '../ai-agent.ts';
import { checkDurableRateLimit, safeApiError } from '../rate-limit.ts';
import type { RateLimitResult } from '../durable-rate-limit.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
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
  isValidSubStyle,
  normalizeSubStyle,
  sanitizeNicheAnalysis,
  SUB_STYLES_BY_NICHE,
  type NicheAnalysis,
} from '../../../src/utils/nicheMediaEngine.ts';

/** Durable dual limit (Stage 4 L6): per-IP and per-identity. */
const IP_RATE_LIMIT = 15;
const IDENTITY_RATE_LIMIT = 10;
const RATE_WINDOW_SEC = 60;
const GEMINI_TIMEOUT_MS = 7000;
/** Raw response ceiling: trim copy (never counts) past this. */
const MAX_RESPONSE_BYTES = 33_000;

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

/**
 * Slim wire payload (Stage 4 L6): core analysis + plan fields
 * flat, exactly once. No top-level ...data spread, no nested
 * duplicate `plan`, no recommendedTemplateSlugs (no client read
 * it). The modal reconstructs BrandPreviewPlan from these flat
 * fields; adaptation data (10 specials, 24+ variants, 16-20
 * products, media queries, decisions) is preserved whole.
 */
function toPayload(result: PlannerResult): Record<string, unknown> {
  const { analysis, plan } = result;
  const data: Record<string, unknown> = {
    niche: analysis.niche,
    subStyle: analysis.subStyle,
    tone: analysis.tone,
    nicheBrief: analysis.nicheBrief,
    heroTitle: analysis.heroTitle,
    description: analysis.description,
    accentColor: analysis.accentColor,
    // Plan lists win: categories exactly 4, products 16-20.
    categories: plan.categories,
    products: plan.products,
    confidence: analysis.confidence,
    matchedKeywords: analysis.matchedKeywords,
    variantDecision: plan.variantDecision,
    mediaDirective: plan.mediaDirective,
    customNiche: plan.customNiche,
    imageSearchQueries: plan.imageSearchQueries,
    specialTemplatePlans: plan.specialTemplatePlans,
    archetypeCopyVariants: plan.archetypeCopyVariants,
  };
  return shrinkPayload(data);
}

const payloadBytes = (data: Record<string, unknown>): number =>
  Buffer.byteLength(JSON.stringify(data), 'utf8');

/**
 * Pathological Gemini copy (every field at its cap) can still
 * exceed the raw ceiling even single-copy. Trim in order of
 * least adaptation loss — variant count to the 24 floor, product
 * descriptions, widget copy, subtitles — never below the counts
 * the client contract requires (10 specials / 24 variants /
 * 16 products). Local-fallback payloads never reach step 1.
 */
function shrinkPayload(
  data: Record<string, unknown>,
): Record<string, unknown> {
  if (payloadBytes(data) <= MAX_RESPONSE_BYTES) return data;
  const out: Record<string, unknown> = { ...data };
  const variants = out.archetypeCopyVariants as
    | Record<string, unknown>[]
    | undefined;
  if (Array.isArray(variants) && variants.length > 24) {
    out.archetypeCopyVariants = variants.slice(0, 24);
  }
  if (payloadBytes(out) <= MAX_RESPONSE_BYTES) return out;
  const products = out.products as Record<string, unknown>[] | undefined;
  if (Array.isArray(products)) {
    out.products = products.map((p, i) => ({
      ...p,
      description:
        i < 12 ? String(p.description ?? '').slice(0, 120) : '',
    }));
  }
  if (payloadBytes(out) <= MAX_RESPONSE_BYTES) return out;
  const specials = out.specialTemplatePlans as
    | Record<string, unknown>[]
    | undefined;
  if (Array.isArray(specials)) {
    out.specialTemplatePlans = specials.map((s) => ({
      ...s,
      widgetCopy: Object.fromEntries(
        Object.entries(
          (s.widgetCopy as Record<string, unknown>) ?? {},
        ).slice(0, 4),
      ),
    }));
  }
  if (payloadBytes(out) <= MAX_RESPONSE_BYTES) return out;
  if (Array.isArray(out.archetypeCopyVariants)) {
    out.archetypeCopyVariants = (
      out.archetypeCopyVariants as Record<string, unknown>[]
    ).map((v) => ({
      ...v,
      subtitle: String(v.subtitle ?? '').slice(0, 80),
      announcement: String(v.announcement ?? '').slice(0, 40),
    }));
  }
  if (payloadBytes(out) <= MAX_RESPONSE_BYTES) return out;
  if (Array.isArray(out.products)) {
    out.products = (out.products as Record<string, unknown>[]).map(
      (p) => ({ ...p, description: '' }),
    );
  }
  return out;
}

// Semantic result cache (Gemini only) + circuit breaker. Per warm
// instance, best-effort quota saving; correctness never depends on it.
const resultCache = new Map<string, { expiresAt: number; result: PlannerResult }>();
/** Parallel identical analyses (double-click, two tabs) share one
 *  Gemini call instead of racing two. */
const inFlight = new Map<string, Promise<PlannerOutcome | null>>();

function rateIdentityIp(req: ApiRequest): string {
  const valid = (value: string): string => {
    const ip = value.trim().slice(0, 64);
    return /^[0-9a-fA-F.:]+$/.test(ip) ? ip : '';
  };
  const vercel = valid(header(req, 'x-vercel-forwarded-for').split(',')[0] ?? '');
  if (vercel) return vercel.toLowerCase();
  const e = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  if (e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production') return 'unknown';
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

interface PlannerOutcome {
  result: PlannerResult;
  model: string;
  latencyMs: number;
}

async function planWithGemini(
  local: NicheAnalysis,
  input: MerchantPlannerInput,
  beforeNetwork?: () => Promise<boolean>,
): Promise<PlannerOutcome | null> {
  // ONE structured call through gemini-core: lightest model,
  // least-thinking encoding for that model, circuit breaker,
  // schema-rejection memory and in-flight dedupe all live there.
  // cacheTtlMs:0 — the semantic PlannerResult cache above is the
  // cache for this surface (raw-JSON caching would double-store).
  const gemini = await callGemini({
    prompt: plannerPrompt(local, input),
    responseSchema: plannerResponseSchema(local, input),
    temperature: 0.3,
    maxOutputTokens: 3200,
    timeoutMs: GEMINI_TIMEOUT_MS,
    timeoutCeilingMs: GEMINI_TIMEOUT_MS,
    cacheTtlMs: 0,
    scope: 'brand-preview/analyze-niche',
    beforeNetwork,
  });
  if (!gemini.ok || !gemini.json) return null;
  const parsed: unknown = gemini.json;
  const core = sanitizeNicheAnalysis(parsed);
  if (!core) {
    console.warn(`[brand-preview/analyze-niche] gemini ${gemini.model} invalid analysis`);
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
  return {
    result: { analysis, plan: sanitizePlan(parsed, analysis, finalInput) },
    model: gemini.model,
    latencyMs: gemini.latencyMs,
  };
}

// ---------------------------------------------------------------------------
// Strict request validation (Stage 4 L6).
//
// Client payload inventory (GlobalBrandPreviewModal analyze call,
// the only sender): { storeName, brief, selectedNiche?,
// selectedSubStyle?, categories, productTitles, variantsOverride,
// visitorId, turnstileToken, lang } + x-turnstile-token header.
// Legacy aliases (description/nicheBrief, niche, subStyle,
// products, variantsEnabled, cf-turnstile-response, customize,
// credential/googleCredential/idToken for the verified-skip path)
// stay accepted but bounded; anything else is a 400.
// ---------------------------------------------------------------------------

const ALLOWED_FIELDS: ReadonlySet<string> = new Set([
  'storeName', 'brief', 'description', 'nicheBrief',
  'selectedNiche', 'niche', 'selectedSubStyle', 'subStyle',
  'categories', 'productTitles', 'products',
  'variantsOverride', 'variantsEnabled',
  'visitorId', 'turnstileToken', 'cf-turnstile-response',
  'lang', 'customize',
  'credential', 'googleCredential', 'idToken',
]);

const ALL_SUB_STYLES: ReadonlySet<string> = new Set(
  Object.values(SUB_STYLES_BY_NICHE).flat(),
);

interface ValidatedRequest {
  input: MerchantPlannerInput;
  visitorId: string;
}

type ValidationResult =
  | { ok: true; value: ValidatedRequest }
  | { ok: false; fields: string[] };

function validateRequest(
  body: Record<string, unknown>,
): ValidationResult {
  const fields: string[] = [];
  const bad = (field: string) => {
    if (!fields.includes(field)) fields.push(field);
  };
  for (const key of Object.keys(body)) {
    if (!ALLOWED_FIELDS.has(key)) bad(key);
  }

  /** Optional bounded string; undefined = absent/empty. */
  const optString = (
    field: string,
    max: number,
  ): string | undefined => {
    const raw = body[field];
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'string') {
      bad(field);
      return undefined;
    }
    const value = raw.trim();
    if (value.length > max) {
      bad(field);
      return undefined;
    }
    return value || undefined;
  };

  const storeNameRaw = optString('storeName', 60);
  const briefRaw =
    optString('brief', 280) ??
    optString('description', 280) ??
    optString('nicheBrief', 280);
  // Aliases present alongside the primary must still be in bounds.
  if (body.brief !== undefined) {
    optString('description', 280);
    optString('nicheBrief', 280);
  }
  const nicheRaw =
    optString('selectedNiche', 40) ?? optString('niche', 40);
  if (body.selectedNiche !== undefined) optString('niche', 40);
  const subStyleRaw =
    optString('selectedSubStyle', 40) ?? optString('subStyle', 40);
  if (body.selectedSubStyle !== undefined) optString('subStyle', 40);

  let selectedNiche: string | undefined;
  if (nicheRaw !== undefined) {
    if (isBrandPreviewNiche(nicheRaw)) selectedNiche = nicheRaw;
    else bad(body.selectedNiche !== undefined ? 'selectedNiche' : 'niche');
  }
  let selectedSubStyle: string | undefined;
  if (subStyleRaw !== undefined) {
    const valid = selectedNiche
      ? isValidSubStyle(
          selectedNiche as Parameters<typeof isValidSubStyle>[0],
          subStyleRaw,
        )
      : ALL_SUB_STYLES.has(subStyleRaw);
    if (valid) selectedSubStyle = subStyleRaw;
    else {
      bad(
        body.selectedSubStyle !== undefined
          ? 'selectedSubStyle'
          : 'subStyle',
      );
    }
  }

  const stringList = (
    field: string,
    maxItems: number,
    maxChars: number,
    allowTitleObjects: boolean,
  ): string[] => {
    const raw = body[field];
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw) || raw.length > maxItems) {
      bad(field);
      return [];
    }
    const out: string[] = [];
    for (const item of raw) {
      const value =
        typeof item === 'string'
          ? item
          : allowTitleObjects &&
              item &&
              typeof item === 'object' &&
              !Array.isArray(item) &&
              typeof (item as Record<string, unknown>).title ===
                'string'
            ? ((item as Record<string, unknown>).title as string)
            : null;
      if (value === null || value.trim().length > maxChars) {
        bad(field);
        return [];
      }
      const clean = cleanText(value, maxChars);
      if (clean && !URL_LIKE_RE.test(clean) && !out.includes(clean)) {
        out.push(clean);
      }
    }
    return out;
  };

  const merchantCategories = stringList(
    'categories',
    CAPS.categories,
    CAPS.category,
    false,
  );
  const merchantProductTitles =
    body.productTitles !== undefined
      ? stringList('productTitles', 12, CAPS.productTitle, false)
      : stringList('products', 12, CAPS.productTitle, true);
  if (body.productTitles !== undefined && body.products !== undefined) {
    stringList('products', 12, CAPS.productTitle, true);
  }

  let variantsOverride: boolean | null = null;
  for (const field of ['variantsOverride', 'variantsEnabled']) {
    const raw = body[field];
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== 'boolean') bad(field);
    else if (field === 'variantsOverride' || variantsOverride === null) {
      variantsOverride = raw;
    }
  }

  let lang: 'ar' | 'en' = 'ar';
  if (body.lang !== undefined && body.lang !== null) {
    if (body.lang === 'ar' || body.lang === 'en') lang = body.lang;
    else bad('lang');
  }
  if (
    body.customize !== undefined &&
    body.customize !== null &&
    typeof body.customize !== 'boolean'
  ) {
    bad('customize');
  }
  optString('turnstileToken', 4096);
  optString('cf-turnstile-response', 4096);
  optString('credential', 4000);
  optString('googleCredential', 4000);
  optString('idToken', 4000);

  let visitorId = '';
  if (body.visitorId !== undefined && body.visitorId !== null) {
    const raw = optString('visitorId', 64);
    if (raw !== undefined) {
      if (/^[A-Za-z0-9_-]{8,64}$/.test(raw)) visitorId = raw;
      else bad('visitorId');
    }
  }

  const storeName = storeNameRaw ? cleanText(storeNameRaw, 60) : '';
  const brief = briefRaw ? cleanText(briefRaw, 280) : '';
  // At least one classification signal is required: {} / lang-only /
  // token-only bodies are 400, never the old default-plan 200. A
  // present-but-invalid signal already named its own field above.
  const signalPresent = [
    body.storeName, body.brief, body.description, body.nicheBrief,
    body.selectedNiche, body.niche,
  ].some((v) => typeof v === 'string' && v.trim().length > 0);
  if (!storeName && !brief && !selectedNiche && !signalPresent) {
    bad('storeName');
    bad('brief');
    bad('selectedNiche');
  }

  if (fields.length > 0) return { ok: false, fields };
  return {
    ok: true,
    value: {
      visitorId,
      input: {
        storeName,
        brief,
        selectedNiche,
        selectedSubStyle,
        merchantCategories,
        merchantProductTitles,
        lang,
        variantsOverride,
        briefOverrodeSelection: false,
      },
    },
  };
}

function invalidRequest(
  res: ApiResponse,
  fields: string[],
): void {
  res.status(400).json({
    ok: false,
    code: 'invalid_request',
    errorCode: 'invalid_request',
    messageAr: 'يرجى اختيار مجال النشاط أو كتابة وصف قصير أولاً.',
    fields,
  });
}

/**
 * X-RateLimit-* on every response, describing the binding (most
 * constrained) bucket known so far: IP first, then identity once
 * counted. Remaining/reset come from that same bucket.
 */
function setRateHeaders(
  res: ApiResponse,
  ip: RateLimitResult,
  identity?: RateLimitResult,
): void {
  const binding =
    identity && identity.remaining <= ip.remaining
      ? { limit: IDENTITY_RATE_LIMIT, result: identity }
      : { limit: IP_RATE_LIMIT, result: ip };
  res.setHeader('X-RateLimit-Limit', String(binding.limit));
  if (binding.result.remaining >= 0) {
    res.setHeader(
      'X-RateLimit-Remaining',
      String(binding.result.remaining),
    );
  }
  if (binding.result.resetAtSec > 0) {
    res.setHeader(
      'X-RateLimit-Reset',
      String(binding.result.resetAtSec),
    );
  }
}

function rateLimited(
  res: ApiResponse,
  ip: RateLimitResult,
  identity?: RateLimitResult,
): void {
  const blocked = [ip, identity].filter(
    (r): r is RateLimitResult => Boolean(r && !r.allowed),
  );
  const retryAfterSec = Math.max(
    1,
    ...blocked.map((r) => r.retryAfterSec),
  );
  setRateHeaders(res, ip, identity);
  res.setHeader('Retry-After', String(retryAfterSec));
  res.status(429).json({
    ok: false,
    code: 'rate_limited',
    errorCode: 'rate_limited',
    messageAr: 'طلبات تحليل كتير في وقت قصير — استنى شوية وحاول تاني.',
    retryAfterSec,
  });
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const startedAt = Date.now();
  // IP bucket counted first, for every request to this endpoint
  // (invalid floods included), so rate headers are truthful on
  // 400/403/405 responses too — never a fabricated full bucket.
  const ip = rateIdentityIp(req);
  let ipRate: RateLimitResult | null = null;
  try {
    ipRate = await checkDurableRateLimit(
      `brand-preview-analyze:ip:${ip}`,
      IP_RATE_LIMIT,
      RATE_WINDOW_SEC,
    );
    setRateHeaders(res, ipRate);
    if (!ipRate.allowed) {
      rateLimited(res, ipRate);
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({
        ok: false,
        code: 'method_not_allowed',
        errorCode: 'method_not_allowed',
        messageAr: 'الطريقة دي مش مدعومة.',
      });
      return;
    }
    if (!isSameOrigin(req)) {
      res.status(403).json({
        ok: false,
        code: 'cross_origin',
        errorCode: 'cross_origin',
        messageAr: 'الطلب ده من مصدر غير مسموح.',
      });
      return;
    }
    const body = parseBody(req);
    if (!body) {
      invalidRequest(res, ['body']);
      return;
    }
    const validated = validateRequest(body);
    if (!validated.ok) {
      invalidRequest(res, validated.fields);
      return;
    }
    const { input, visitorId } = validated.value;

    // Identity resolution + identity bucket. Turnstile skip is
    // ONLY a verified Google ID token or the admin session
    // cookie; a Supabase bearer still identifies the bucket but
    // does not skip the challenge.
    const [verified, admin] = await Promise.all([
      verifyUser(req, body).catch(() => null),
      verifyAdminRequest(req).catch(() => null),
    ]);
    const identityKey = verified
      ? `user:${verified.email}`
      : admin?.ok
        ? 'admin'
        : visitorId
          ? `visitor:${visitorId}`
          : `ip:${ip}`;
    const identityRate = await checkDurableRateLimit(
      `brand-preview-analyze:id:${identityKey}`,
      IDENTITY_RATE_LIMIT,
      RATE_WINDOW_SEC,
    );
    setRateHeaders(res, ipRate, identityRate);
    if (!identityRate.allowed) {
      rateLimited(res, ipRate, identityRate);
      return;
    }

    const turnstileSkipped =
      verified?.source === 'google' || admin?.ok === true;
    if (
      !turnstileSkipped &&
      !(await enforceTurnstile(req, res, body, 'brand_preview_ai'))
    ) {
      return;
    }

    const local = classifyLocally(input);
    input.briefOverrodeSelection = local.briefOverrodeSelection;
    const localResult: PlannerResult = {
      analysis: local.analysis,
      plan: buildFallbackPlan(local.analysis, input),
    };

    // Niche-only (no store/brief): deterministic local answer, no
    // Gemini quota — but only AFTER validation, both rate buckets
    // and Turnstile, so it is never a free default-plan oracle.
    if (!input.storeName && !input.brief) {
      res.status(200).json({
        ok: true, source: 'local', sourceKind: 'local',
        latencyMs: Date.now() - startedAt, model: null,
        data: toPayload(localResult),
      });
      return;
    }

    // Semantic cache AFTER Turnstile (spent-token replay must fail
    // siteverify, never be served from cache).
    const key = semanticCacheKey(input);
    const cached = cacheGet(key);
    if (cached) {
      res.status(200).json({
        ok: true, source: 'gemini', sourceKind: 'ai_gemini', cached: true,
        latencyMs: Date.now() - startedAt, model: null,
        data: toPayload(cached),
      });
      return;
    }

    // ai_config kill switch + quotas (studio feature): disabled or
    // over-quota answers the deterministic local plan, never Gemini.
    const gate = await aiGateExternal('studio', identityKey).catch(() => null);
    // Parallel identical requests share one Gemini call.
    let pending = inFlight.get(key);
    if (!pending) {
      pending = (gate && !gate.disabled
        ? planWithGemini(local.analysis, input, gate.beforeNetwork)
        : Promise.resolve(null)
      ).finally(() => {
        if (inFlight.get(key) === pending) inFlight.delete(key);
      });
      inFlight.set(key, pending);
    }
    const gemini = await pending;
    void recordAiUsageExternal(
      'studio',
      identityKey,
      gemini ? 'gemini' : 'local',
      true,
    ).catch(() => undefined);
    if (gemini) cacheSet(key, gemini.result);
    const result = gemini?.result ?? localResult;
    res.status(200).json({
      ok: true,
      source: gemini ? 'gemini' : 'local',
      sourceKind: gemini ? 'ai_gemini' : 'local',
      latencyMs: Date.now() - startedAt,
      model: gemini?.model ?? null,
      data: toPayload(result),
    });
  } catch (err) {
    // Rate headers were set before any throw past the IP count;
    // if the count itself threw, still emit the limit header.
    if (!ipRate) {
      res.setHeader('X-RateLimit-Limit', String(IP_RATE_LIMIT));
    }
    safeApiError(err, res, { scope: 'brand-preview/analyze-niche', status: 502 });
  }
}
