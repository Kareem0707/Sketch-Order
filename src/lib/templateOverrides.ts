// Sketch Order — Master Template Editor overrides (Admin OS M6, 2026-12-13).
//
// One published override per template lives in the Supabase table
// `admin_template_overrides` (Stage A schema): display_order /
// is_visible / is_featured / custom_niche_ar are columns, everything
// else (English display name, Arabic tagline/description/badge, niche
// id, colours, font, colour scheme, hero/card style, hero image,
// layout preset + per-axis overrides, default motion effects, default
// products/categories) rides in the `layout_config` JSONB. There is
// deliberately NO Arabic template-name field anywhere: display names
// stay English one-word (Kareem, 2026-12-12); Arabic fields are niche
// and tagline/description only.
//
// Public merge contract (home strip, /templates الكل + filters, live
// preview modal, Studio defaults — all read through this registry):
//   - hidden templates (is_visible=false) are excluded everywhere
//     public; the Studio picker hides them too (a deep-linked current
//     selection stays selectable so an open draft never breaks).
//   - the home strip is ALWAYS exactly 6 Special templates with
//     Inferno first (Kareem 2026-12-18) — featured/hidden/display-
//     order overrides never change that selection; they still
//     restyle the cards and govern the الكل catalog view.
//   - display_order is respected in the الكل view once any override
//     exists; with zero overrides the catalog renders EXACTLY as
//     before (top-8 showcase + interleave + Darb #143 last).
//   - effective order = display_order ?? (flagship-pinned index + 1),
//     so Darb's default is 143 and stays last until Kareem moves it.
//
// Fallback contract: when Supabase is unconfigured, offline, or the
// admin table does not exist yet (schema SQL not run), overrides live
// in localStorage on this device and the public merge still applies
// locally. A successful cloud fetch is the truth and replaces the
// local mirror; a failed fetch never wipes it. Publish/reset try the
// cloud first and always update the local mirror + registry, reporting
// which source actually persisted so the admin UI can be honest.
//
// This module is public-safe: it imports only the Supabase client, the
// motion registry and types. It must never import the admin SQL text
// (schemaHealth) or admin-only UI.
import { useSyncExternalStore } from 'react';
import { isSupabaseConfigured } from './supabaseConfig';
// Pass B bundle: overrides ride the minimal REST client so neither
// the storefront nor the platform entry downloads supabase-js for
// this registry. Same tables, CAS semantics and error codes.
// Stage 1 G: publish/reset (admin writes) via POST /api/admin/data;
// public override fetch stays on the public REST read. Stage 1 K
// bundle: the gateway client is dynamic-imported inside those
// async admin paths only, so public closures importing this
// registry never carry adminDataApi.
const loadAdminDb = async () =>
  (await import('./admin/adminDataApi')).adminDb;
import {
  sanitizeMotionEffects,
  type MotionEffectId,
} from '../config/motion-effects';
import type {
  CartAxis,
  CategoriesAxis,
  CustomProduct,
  FooterAxis,
  HeaderAxis,
  HeroAxis,
  LayoutAxes,
  ProductsAxis,
} from '../types';
import type { StudioTemplateMeta } from '../components/studioData';
import { safeLocalSet, safeJsonParse } from './safe';
import { isSpecialTemplate } from '../../config/template-tiers';
import { fetchAllPaginated, mayReplaceWithRead } from './paginated';

export const TEMPLATE_OVERRIDES_STORAGE_KEY = 'sketch_template_overrides_v1';
export const TEMPLATE_OVERRIDES_CHANGED_EVENT = 'sketch-template-overrides-changed';

/** Everything an override can restyle, stored in layout_config JSONB. */
export interface TemplateOverrideConfig {
  /** English one-word display name (validated; never Arabic). */
  displayNameEn?: string;
  /** Arabic tagline (storefront tagline + catalog tagline). */
  taglineAr?: string;
  /** Arabic catalog description. */
  descriptionAr?: string;
  /** Arabic category badge. */
  categoryBadgeAr?: string;
  /** Store niche id (STORE_CATEGORIES id) for gallery filtering. */
  nicheId?: string;
  accentColor?: string;
  bgPage?: string;
  cardBg?: string;
  textColor?: string;
  dark?: boolean;
  fontFamily?: string;
  colorSchemeId?: string;
  heroStyle?: StudioTemplateMeta['heroStyle'];
  cardStyle?: StudioTemplateMeta['cardStyle'];
  /** Hero / card-cover image URL (or data URL from an admin upload). */
  previewImage?: string;
  /** LAYOUT_PRESETS or PARADIGM_PRESETS id. */
  layoutPreset?: string;
  /** Per-axis structure overrides on top of the preset. */
  layoutOverrides?: Partial<LayoutAxes>;
  /** Default motion effects for new stores from this template. */
  motionEffects?: MotionEffectId[];
  /** Full replacement default product list (edited via ProProductEditor). */
  products?: CustomProduct[];
  categories?: string[];
}

export interface TemplateOverride {
  templateSlug: string;
  displayOrder: number | null;
  isVisible: boolean;
  isFeatured: boolean;
  /** Arabic niche label (column custom_niche_ar). */
  customNicheAr: string | null;
  layoutConfig: TemplateOverrideConfig | null;
  updatedBy: string | null;
  updatedAt: string | null;
  /** Where this copy persisted: cloud row or localStorage fallback. */
  source: 'cloud' | 'local';
}

export type TemplateOverrideMap = ReadonlyMap<string, TemplateOverride>;

// ---------------------------------------------------------------------------
// Validation / sanitising (untrusted JSONB + localStorage)
// ---------------------------------------------------------------------------

/** English one-word display name: starts with a letter/digit (3legant),
 *  then letters/digits only — no spaces, no Arabic, no parentheses. */
export const ENGLISH_DISPLAY_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9]*$/;

export function isValidEnglishDisplayName(value: string): boolean {
  return ENGLISH_DISPLAY_NAME_RE.test(value.trim());
}

const HEX_RE = /^#[0-9a-fA-F]{3,8}$/;
const HERO_STYLES = ['overlay', 'split', 'centered', 'banner', 'giant', 'playful', 'full-bleed'];
const CARD_STYLES = ['standard', 'minimal', 'editorial', 'rounded'];
// Axis value lists mirror src/types/index.ts (kept literal here so this
// public module never imports studioData at runtime).
const HEADER_AXES: HeaderAxis[] = [
  'standard', 'minimal', 'transparent', 'logo-only', 'hamburger', 'centered',
  'split-nav', 'dark-bar', 'compact', 'announcement',
  'apple-liquid-glass', 'split-dynamic-island', 'frosted-edge-glass',
  'obsidian-floating-bar', 'luxury-centered-editorial',
  'announcement-ticker-glass', 'command-search-header',
  'broadsheet-ink-masthead', 'transparent-overlay-hero', 'minimal-corner-docks',
];
const HERO_AXES: HeroAxis[] = [
  'slider', 'banner', 'full-bleed', 'split', 'dark', 'none',
  'minimal-text', 'countdown', 'split-reverse', 'gradient',
];
const CATEGORIES_AXES: CategoriesAxis[] = [
  'pills', 'text-links', 'tiles', 'tabs', 'select', 'list', 'circles',
  'chips-outline', 'scroll-cards', 'vertical',
];
const PRODUCTS_AXES: ProductsAxis[] = [
  'grid-2', 'grid-3', 'large-cards', 'rows', 'menu-list', 'gallery',
  'grid-4', 'carousel', 'compact-rows', 'masonry',
];
const CART_AXES: CartAxis[] = [
  'sticky-bar', 'floating', 'bottom-nav', 'header-only', 'floating-pill',
  'mini-bar', 'checkout-bar', 'top-bar', 'drawer', 'center-fab',
];
const FOOTER_AXES: FooterAxis[] = [
  'newsletter', 'trust', 'minimal', 'wordmark', 'links-columns', 'social',
  'payment', 'big-cta', 'contact', 'dark',
];

function str(value: unknown, max = 2000): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.slice(0, max) : undefined;
}

function hex(value: unknown): string | undefined {
  return typeof value === 'string' && HEX_RE.test(value.trim()) ? value.trim() : undefined;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

function sanitizeProducts(value: unknown): CustomProduct[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const out: CustomProduct[] = [];
  for (const raw of value.slice(0, 60)) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as Record<string, unknown>;
    if (typeof p.id !== 'string' || typeof p.name !== 'string') continue;
    const price = typeof p.price === 'number' && Number.isFinite(p.price) ? p.price : 0;
    out.push({
      ...(p as unknown as CustomProduct),
      id: p.id,
      name: p.name.slice(0, 300),
      price,
      category: typeof p.category === 'string' ? p.category : 'الكل',
      imageUrl: typeof p.imageUrl === 'string' ? p.imageUrl : '',
    });
  }
  return out.length > 0 ? out : undefined;
}

/** Validate an untrusted layout_config payload; unknown keys drop. */
export function sanitizeOverrideConfig(value: unknown): TemplateOverrideConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const axesRaw =
    raw.layoutOverrides && typeof raw.layoutOverrides === 'object'
      ? (raw.layoutOverrides as Record<string, unknown>)
      : null;
  const layoutOverrides: Partial<LayoutAxes> = {};
  if (axesRaw) {
    const header = oneOf(axesRaw.header, HEADER_AXES);
    const hero = oneOf(axesRaw.hero, HERO_AXES);
    const categories = oneOf(axesRaw.categories, CATEGORIES_AXES);
    const products = oneOf(axesRaw.products, PRODUCTS_AXES);
    const cart = oneOf(axesRaw.cart, CART_AXES);
    const footer = oneOf(axesRaw.footer, FOOTER_AXES);
    if (header) layoutOverrides.header = header;
    if (hero) layoutOverrides.hero = hero;
    if (categories) layoutOverrides.categories = categories;
    if (products) layoutOverrides.products = products;
    if (cart) layoutOverrides.cart = cart;
    if (footer) layoutOverrides.footer = footer;
  }
  const displayNameEn = str(raw.displayNameEn, 60);
  const config: TemplateOverrideConfig = {
    displayNameEn:
      displayNameEn && isValidEnglishDisplayName(displayNameEn)
        ? displayNameEn.trim()
        : undefined,
    taglineAr: str(raw.taglineAr, 500),
    descriptionAr: str(raw.descriptionAr, 2000),
    categoryBadgeAr: str(raw.categoryBadgeAr, 120),
    nicheId: str(raw.nicheId, 60),
    accentColor: hex(raw.accentColor),
    bgPage: hex(raw.bgPage),
    cardBg: hex(raw.cardBg),
    textColor: hex(raw.textColor),
    dark: typeof raw.dark === 'boolean' ? raw.dark : undefined,
    fontFamily: str(raw.fontFamily, 200),
    colorSchemeId: str(raw.colorSchemeId, 60),
    heroStyle: oneOf(raw.heroStyle, HERO_STYLES as StudioTemplateMeta['heroStyle'][]),
    cardStyle: oneOf(raw.cardStyle, CARD_STYLES as StudioTemplateMeta['cardStyle'][]),
    previewImage: str(raw.previewImage, 2_500_000),
    layoutPreset: str(raw.layoutPreset, 80),
    layoutOverrides:
      Object.keys(layoutOverrides).length > 0 ? layoutOverrides : undefined,
    motionEffects: sanitizeMotionEffects(raw.motionEffects),
    products: sanitizeProducts(raw.products),
    categories: Array.isArray(raw.categories)
      ? raw.categories.filter((c): c is string => typeof c === 'string' && c.trim() !== '').slice(0, 30)
      : undefined,
  };
  // Drop undefined keys so JSONB stays lean and diffs stay readable.
  for (const key of Object.keys(config) as (keyof TemplateOverrideConfig)[]) {
    if (config[key] === undefined) delete config[key];
  }
  if (config.categories && config.categories.length === 0) delete config.categories;
  return Object.keys(config).length > 0 ? config : null;
}

function sanitizeOverride(raw: unknown, source: 'cloud' | 'local'): TemplateOverride | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const slug =
    typeof r.templateSlug === 'string'
      ? r.templateSlug
      : typeof r.template_slug === 'string'
        ? r.template_slug
        : null;
  if (!slug) return null;
  const orderRaw = r.displayOrder ?? r.display_order;
  const displayOrder =
    typeof orderRaw === 'number' && Number.isFinite(orderRaw)
      ? Math.min(999, Math.max(1, Math.round(orderRaw)))
      : null;
  return {
    templateSlug: slug,
    displayOrder,
    isVisible: (r.isVisible ?? r.is_visible) !== false,
    isFeatured: (r.isFeatured ?? r.is_featured) === true,
    customNicheAr:
      typeof (r.customNicheAr ?? r.custom_niche_ar) === 'string'
        ? ((r.customNicheAr ?? r.custom_niche_ar) as string)
        : null,
    layoutConfig: sanitizeOverrideConfig(r.layoutConfig ?? r.layout_config),
    updatedBy:
      typeof (r.updatedBy ?? r.updated_by) === 'string'
        ? ((r.updatedBy ?? r.updated_by) as string)
        : null,
    updatedAt:
      typeof (r.updatedAt ?? r.updated_at) === 'string'
        ? ((r.updatedAt ?? r.updated_at) as string)
        : null,
    source,
  };
}

// ---------------------------------------------------------------------------
// Registry (in-memory + localStorage mirror + change notifications)
// ---------------------------------------------------------------------------

let registry: Map<string, TemplateOverride> = new Map();
let registryLoaded = false;
let cloudFetchStarted = false;
const listeners = new Set<() => void>();
let snapshot: TemplateOverrideMap = registry;

function emit(): void {
  snapshot = new Map(registry);
  for (const listener of listeners) listener();
  try {
    window.dispatchEvent(new CustomEvent(TEMPLATE_OVERRIDES_CHANGED_EVENT));
  } catch {
    // Non-browser (probe) — listeners above already fired.
  }
}

function readLocalOverrides(): Map<string, TemplateOverride> {
  const out = new Map<string, TemplateOverride>();
  try {
    const raw = localStorage.getItem(TEMPLATE_OVERRIDES_STORAGE_KEY);
    if (!raw) return out;
    const parsed: unknown = safeJsonParse(raw);
    if (!Array.isArray(parsed)) return out;
    for (const item of parsed) {
      const override = sanitizeOverride(item, 'local');
      if (override) out.set(override.templateSlug, override);
    }
  } catch {
    // Corrupt/private-mode storage: start empty, never throw.
  }
  return out;
}

function writeLocalOverrides(): void {
  try {
    safeLocalSet(
      TEMPLATE_OVERRIDES_STORAGE_KEY,
      JSON.stringify([...registry.values()]),
    );
  } catch {
    // Quota (big data-URL heroes/products) or private mode: the
    // in-memory registry still applies for this session.
  }
}

function ensureLoaded(): void {
  if (registryLoaded) return;
  registryLoaded = true;
  registry = readLocalOverrides();
  snapshot = new Map(registry);
  void fetchTemplateOverrides();
}

/** Current overrides (sync; local mirror first, cloud replaces on load). */
export function getTemplateOverrides(): TemplateOverrideMap {
  ensureLoaded();
  return snapshot;
}

export function getTemplateOverride(slug: string): TemplateOverride | undefined {
  ensureLoaded();
  return registry.get(slug);
}

/** React subscription: re-renders when overrides load or change. */
export function useTemplateOverrides(): TemplateOverrideMap {
  return useSyncExternalStore(
    (onChange) => {
      ensureLoaded();
      listeners.add(onChange);
      const onStorage = (e: StorageEvent) => {
        if (e.key === TEMPLATE_OVERRIDES_STORAGE_KEY) {
          registry = readLocalOverrides();
          emit();
        }
      };
      window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(onChange);
        window.removeEventListener('storage', onStorage);
      };
    },
    () => getTemplateOverrides(),
    () => snapshot,
  );
}

// ---------------------------------------------------------------------------
// Cloud load / publish / reset (graceful localStorage fallback)
// ---------------------------------------------------------------------------

export interface OverridePersistResult {
  ok: boolean;
  /** FLOW-53: cloud row changed since the draft was seeded. */
  conflict?: boolean;
  /** Fresh cloud updated_at after a successful publish. */
  updatedAt?: string | null;
  /** 'cloud' when the Supabase row persisted, 'local' on fallback. */
  source: 'cloud' | 'local';
  /** Arabic explanation when the cloud write did not happen. */
  warningAr?: string;
}

/**
 * Load overrides from Supabase. Success (even zero rows) = cloud truth,
 * replacing the local mirror. Any failure (unconfigured / table
 * missing / offline) keeps the local mirror untouched.
 */
export async function fetchTemplateOverrides(
  force = false,
): Promise<{ source: 'cloud' | 'local'; count: number; warningAr?: string }> {
  ensureLoadedFlagOnly();
  if (!isSupabaseConfigured) {
    return { source: 'local', count: registry.size };
  }
  if (cloudFetchStarted && !force) {
    return { source: 'local', count: registry.size };
  }
  cloudFetchStarted = true;
  try {
    // Veto lockdown: public catalog reads go through the neutral
    // public_template_catalog view (no updated_by/updated_at);
    // admin_template_overrides itself is anon-revoked. Admin
    // publish/CAS below keep the base table (authenticated RLS).
    // Public reads go through our own endpoint (service-role,
    // whitelisted columns): the public_template_catalog view may
    // not exist in the live DB, and probing it 404'd twice in the
    // homepage console. The endpoint degrades to [] (static
    // catalog) with HTTP 200 when the table is absent.
    const read = await fetchAllPaginated<Record<string, unknown>>(async (from, _to, signal) => {
      if (from > 0) return { data: [], error: null };
      try {
        const res = await fetch('/api/platform/template-catalog', {
          headers: { accept: 'application/json' },
          signal,
        });
        if (!res.ok) return { data: null, error: { code: String(res.status), message: res.statusText } };
        const body = (await res.json().catch(() => null)) as { templates?: unknown } | null;
        return {
          data: Array.isArray(body?.templates)
            ? (body.templates as Record<string, unknown>[])
            : [],
          error: null,
        };
      } catch (err) {
        return { data: null, error: { message: err instanceof Error ? err.message : 'network error' } };
      }
    });
    if (!read.complete && read.rows.length === 0) {
      return {
        source: 'local',
        count: registry.size,
        warningAr: `جدول تعديلات القوالب مش متاح (${read.error?.code ?? 'خطأ'}) — شغال بالنسخة المحلية.`,
      };
    }
    if (!mayReplaceWithRead(registry.size, read.rows.length, read.complete)) {
      return {
        source: 'local',
        count: registry.size,
        warningAr: 'قراءة تعديلات القوالب جزئية وأصغر من النسخة المحلية — النسخة المحلية اتسابت زي ما هي.',
      };
    }
    const next = new Map<string, TemplateOverride>();
    for (const row of read.rows) {
      const override = sanitizeOverride(row, 'cloud');
      if (override) next.set(override.templateSlug, override);
    }
    registry = next;
    writeLocalOverrides();
    emit();
    return { source: 'cloud', count: registry.size };
  } catch {
    return { source: 'local', count: registry.size };
  }
}

function ensureLoadedFlagOnly(): void {
  if (!registryLoaded) {
    registryLoaded = true;
    registry = readLocalOverrides();
    snapshot = new Map(registry);
  }
}

export interface PublishOverrideOptions {
  /**
   * FLOW-53 compare-and-swap: the cloud row's updated_at when the
   * draft was seeded (null = no row existed). Undefined = legacy
   * blind upsert (restore/internal callers only, with force).
   */
  expectedUpdatedAt?: string | null;
  /** Explicit overwrite (backup restore with pre-restore snapshot). */
  force?: boolean;
}

const CONFLICT_WARNING_AR =
  'تعارض: تعديل القالب ده اتغيّر على السحابة من ساعة ما فتحت المسودة — النشر اتوقف عشان ما يمسحش التعديل الأحدث. اتحمّلت النسخة الأحدث، راجعها وانشر تاني لو لسه عايز.';

/** Publish one override with updated_at CAS conflict protection. */
export async function publishTemplateOverride(
  override: TemplateOverride,
  opts: PublishOverrideOptions = {},
): Promise<OverridePersistResult> {
  ensureLoadedFlagOnly();
  const clean: TemplateOverride = {
    ...override,
    layoutConfig: sanitizeOverrideConfig(override.layoutConfig),
    updatedAt: new Date().toISOString(),
  };
  const row = {
    template_slug: clean.templateSlug,
    display_order: clean.displayOrder,
    is_visible: clean.isVisible,
    is_featured: clean.isFeatured,
    custom_niche_ar: clean.customNicheAr,
    layout_config: clean.layoutConfig,
    updated_by: clean.updatedBy,
  };
  let result: OverridePersistResult = { ok: true, source: 'local' };
  {
    try {
      const adminDb = await loadAdminDb();
      const cas = !opts.force && opts.expectedUpdatedAt !== undefined;
      if (cas && opts.expectedUpdatedAt === null) {
        const { error } = await adminDb.from('admin_template_overrides').insert(row);
        if (error?.code === '23505') {
          await fetchTemplateOverrides(true);
          return { ok: false, conflict: true, source: 'cloud', warningAr: CONFLICT_WARNING_AR };
        }
        if (error) throw error;
        result = { ok: true, source: 'cloud' };
      } else if (cas) {
        const { data, error } = await adminDb
          .from('admin_template_overrides')
          .update(row)
          .eq('template_slug', clean.templateSlug)
          .eq('updated_at', opts.expectedUpdatedAt as string)
          .select('template_slug, updated_at');
        if (error) throw error;
        const rows = (data as Array<Record<string, unknown>> | null) ?? [];
        if (!rows.length) {
          await fetchTemplateOverrides(true);
          return { ok: false, conflict: true, source: 'cloud', warningAr: CONFLICT_WARNING_AR };
        }
        clean.updatedAt = String(rows[0].updated_at ?? clean.updatedAt);
        result = { ok: true, source: 'cloud' };
      } else {
        const { error } = await adminDb
          .from('admin_template_overrides')
          .upsert(row, { onConflict: 'template_slug' });
        if (error) throw error;
        result = { ok: true, source: 'cloud' };
      }
    } catch (err) {
      const e = err as { code?: string; message?: string };
      result = {
        ok: true,
        source: 'local',
        warningAr: `النشر السحابي فشل (${e.code ?? 'خطأ'}: ${e.message ?? 'خطأ شبكة'}) — اتحفظ محلياً على الجهاز ده بس. اتأكد من جلسة الأدمن.`,
      };
    }
  }
  registry.set(clean.templateSlug, { ...clean, source: result.source });
  result = { ...result, updatedAt: clean.updatedAt };
  writeLocalOverrides();
  emit();
  return result;
}

/** Reset one template; CAS-protected when expectedUpdatedAt is given. */
export async function resetTemplateOverride(
  slug: string,
  opts: PublishOverrideOptions = {},
): Promise<OverridePersistResult> {
  ensureLoadedFlagOnly();
  let result: OverridePersistResult = { ok: true, source: 'local' };
  {
    try {
      const adminDb = await loadAdminDb();
      const cas = !opts.force && opts.expectedUpdatedAt !== undefined;
      let deleteQuery = adminDb
        .from('admin_template_overrides')
        .delete()
        .eq('template_slug', slug);
      if (cas && opts.expectedUpdatedAt) {
        deleteQuery = deleteQuery.eq('updated_at', opts.expectedUpdatedAt);
      }
      const { data, error } = await deleteQuery.select('template_slug');
      if (error) throw error;
      if (cas && opts.expectedUpdatedAt && !(data as unknown[] | null)?.length) {
        // Row may already be gone (fine) or newer (conflict).
        const { data: existing } = await adminDb
          .from('admin_template_overrides')
          .select('template_slug')
          .eq('template_slug', slug)
          .maybeSingle();
        if (existing) {
          await fetchTemplateOverrides(true);
          return { ok: false, conflict: true, source: 'cloud', warningAr: CONFLICT_WARNING_AR };
        }
      }
      result = { ok: true, source: 'cloud' };
    } catch (err) {
      const e = err as { code?: string; message?: string };
      result = {
        ok: true,
        source: 'local',
        warningAr: `حذف النسخة السحابية فشل (${e.code ?? 'خطأ'}: ${e.message ?? 'خطأ شبكة'}) — اتحذفت محلياً بس.`,
      };
    }
  }
  registry.delete(slug);
  writeLocalOverrides();
  emit();
  return result;
}

// ---------------------------------------------------------------------------
// Merge helpers (pure — probe-tested)
// ---------------------------------------------------------------------------

/** Apply an override onto a catalog meta (returns the meta untouched
 *  when there is no override, so default renders stay identical). */
export function applyOverrideToMeta(
  meta: StudioTemplateMeta,
  override: TemplateOverride | undefined,
): StudioTemplateMeta {
  const cfg = override?.layoutConfig;
  if (!override || !cfg) return meta;
  return {
    ...meta,
    // nameEn head drives templateDisplayName everywhere; keep the
    // descriptive tail so search keywords survive a rename.
    nameEn: cfg.displayNameEn
      ? `${cfg.displayNameEn} — ${meta.nameEn.split(' — ').slice(1).join(' — ') || meta.categoryBadge}`
      : meta.nameEn,
    description: cfg.descriptionAr ?? meta.description,
    categoryBadge: cfg.categoryBadgeAr ?? override.customNicheAr ?? meta.categoryBadge,
    accentColor: cfg.accentColor ?? meta.accentColor,
    bgPage: cfg.bgPage ?? meta.bgPage,
    cardBg: cfg.cardBg ?? meta.cardBg,
    textColor: cfg.textColor ?? meta.textColor,
    dark: cfg.dark ?? meta.dark,
    heroStyle: cfg.heroStyle ?? meta.heroStyle,
    cardStyle: cfg.cardStyle ?? meta.cardStyle,
    fontFamily: cfg.fontFamily ?? meta.fontFamily,
    previewImage: cfg.previewImage ?? meta.previewImage,
    colorSchemeId:
      (cfg.colorSchemeId as StudioTemplateMeta['colorSchemeId']) ?? meta.colorSchemeId,
  };
}

/** Effective 1-based order: explicit display_order, else default index. */
export function effectiveOrder(
  slug: string,
  defaultIndex: number,
  overrides: TemplateOverrideMap,
): number {
  return overrides.get(slug)?.displayOrder ?? defaultIndex + 1;
}

export function isTemplateVisible(
  slug: string,
  overrides: TemplateOverrideMap,
): boolean {
  return overrides.get(slug)?.isVisible !== false;
}

/**
 * Public catalog order for the الكل view. With no overrides the input
 * order is returned untouched (caller applies the flagship interleave
 * exactly as before). With overrides: hidden excluded, sorted by
 * effective order (display_order respected; Darb defaults to 143).
 */
export function publicCatalogOrder<T extends { id: string }>(
  items: readonly T[],
  overrides: TemplateOverrideMap,
): { items: T[]; adminControlled: boolean } {
  if (overrides.size === 0) return { items: [...items], adminControlled: false };
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => isTemplateVisible(item.id, overrides));
  visible.sort((a, b) => {
    const diff =
      effectiveOrder(a.item.id, a.index, overrides) -
      effectiveOrder(b.item.id, b.index, overrides);
    if (diff !== 0) return diff;
    // Explicit display_order beats an implicit default at the same
    // number (moving Darb to #2 puts it ahead of the default #2).
    const aExplicit = overrides.get(a.item.id)?.displayOrder != null ? 0 : 1;
    const bExplicit = overrides.get(b.item.id)?.displayOrder != null ? 0 : 1;
    return aExplicit !== bExplicit ? aExplicit - bExplicit : a.index - b.index;
  });
  return { items: visible.map(({ item }) => item), adminControlled: true };
}

/**
 * Home strip (Kareem 2026-12-18): ALWAYS exactly `count` (6)
 * Special templates, Inferno first, in catalog order — even when
 * admin overrides exist. Featured flags, display_order and even
 * is_visible on a Special never displace/reorder/hide a home card
 * (overrides still restyle the rendered cards via
 * templateCardTheme and still govern the الكل catalog view).
 * The lite strip (homeFlagshipsLite) carries the same six.
 */
export function homeTemplates<T extends { id: string }>(
  items: readonly T[],
  overrides: TemplateOverrideMap,
  count = 6,
): T[] {
  void overrides; // selection is override-proof by design (above)
  const specials = items.filter((item) => isSpecialTemplate(item.id));
  const inferno = specials.filter((item) => item.id.trim().toLowerCase() === 'inferno');
  const rest = specials.filter((item) => item.id.trim().toLowerCase() !== 'inferno');
  return [...inferno, ...rest].slice(0, count);
}

/** Visible count for public counters (الكل (N قالباً)). */
export function visibleTemplateCount<T extends { id: string }>(
  items: readonly T[],
  overrides: TemplateOverrideMap,
): number {
  if (overrides.size === 0) return items.length;
  return items.filter((item) => isTemplateVisible(item.id, overrides)).length;
}

/**
 * Duplicate-image check for the editor warnings: image URLs used by
 * this draft that also appear in another template's effective hero or
 * products. Canonicalises Unsplash/Pexels URLs by photo id so the same
 * photo at a different width still counts as a duplicate.
 */
export function canonicalImageKey(url: string): string {
  const unsplash = url.match(/images\.unsplash\.com\/(photo-[^?&#/]+)/);
  if (unsplash) return `unsplash:${unsplash[1]}`;
  const pexels = url.match(/images\.pexels\.com\/photos\/(\d+)\//);
  if (pexels) return `pexels:${pexels[1]}`;
  return url.split('?')[0];
}

export function findDuplicateImages(
  draftImages: readonly string[],
  otherImagesByTemplate: ReadonlyMap<string, readonly string[]>,
): { url: string; usedBy: string[] }[] {
  const owners = new Map<string, string[]>();
  for (const [slug, images] of otherImagesByTemplate) {
    for (const image of images) {
      const key = canonicalImageKey(image);
      const list = owners.get(key) ?? [];
      if (!list.includes(slug)) list.push(slug);
      owners.set(key, list);
    }
  }
  const seen = new Set<string>();
  const out: { url: string; usedBy: string[] }[] = [];
  for (const url of draftImages) {
    if (!url) continue;
    const key = canonicalImageKey(url);
    if (seen.has(key)) continue;
    seen.add(key);
    const usedBy = owners.get(key);
    if (usedBy && usedBy.length > 0) out.push({ url, usedBy });
  }
  // Duplicates inside the draft itself.
  const draftKeys = new Map<string, number>();
  for (const url of draftImages) {
    if (!url) continue;
    const key = canonicalImageKey(url);
    draftKeys.set(key, (draftKeys.get(key) ?? 0) + 1);
  }
  for (const url of draftImages) {
    if (!url) continue;
    if ((draftKeys.get(canonicalImageKey(url)) ?? 0) > 1 && !out.some((d) => d.url === url)) {
      out.push({ url, usedBy: ['نفس القالب (مكررة داخلياً)'] });
    }
  }
  return out;
}
