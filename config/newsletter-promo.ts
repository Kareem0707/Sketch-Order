// Newsletter promo: REMOVED by Kareem's order 2026-12-16 (portal card
// gone the same day). Audit 2026-12-21 (D6-28) found the default was
// still enabled, so anyone typing AHLAN10 got 10% off every store
// whose config never set a promo — a discount no merchant agreed to
// and none could see or disable in the portal. Now: absent config =
// DISABLED. Only an explicitly stored newsletterPromo with
// enabled:true and a valid code is honoured (stored merchant config
// is preserved, zero-data-loss); every surface (demo checkout, server
// store-checkout) resolves through THIS helper.

export interface NewsletterPromo {
  enabled: boolean;
  code: string;
  percent: number;
}

export const DEFAULT_NEWSLETTER_PROMO: NewsletterPromo = {
  enabled: false,
  code: 'AHLAN10',
  percent: 10,
};

const CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,23}$/;

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

/** Resolve the effective newsletter promo from a store_config object
 *  (or a merchantSettings object). Absent = DISABLED (newsletter
 *  removed 2026-12-16; D6-28). Only explicit enabled:true with a
 *  valid code honours; anything else stays disabled — no fallback
 *  to a universal code. Percent is capped 1..50. */
export function resolveNewsletterPromo(
  storeConfig: unknown,
): NewsletterPromo {
  const cfg = asRecord(storeConfig);
  // merchantSettings wins: the portal AHLAN10 toggle writes there,
  // so turning it OFF must override any stale top-level copy.
  const raw =
    asRecord(cfg.merchantSettings).newsletterPromo ??
    cfg.newsletterPromo ??
    // called directly with a merchantSettings object
    (cfg.promoCodes !== undefined || cfg.payments !== undefined
      ? cfg.newsletterPromo
      : undefined);
  if (raw === undefined || raw === null) return { ...DEFAULT_NEWSLETTER_PROMO };
  const r = asRecord(raw);
  const validCode =
    typeof r.code === 'string' && CODE_RE.test(r.code.trim().toUpperCase())
      ? r.code.trim().toUpperCase()
      : null;
  if (r.enabled !== true || validCode === null) {
    return {
      enabled: false,
      code: validCode ?? DEFAULT_NEWSLETTER_PROMO.code,
      percent: clampPercent(r.percent),
    };
  }
  return { enabled: true, code: validCode, percent: clampPercent(r.percent) };
}

function clampPercent(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 10;
  return Math.min(50, Math.max(1, n));
}

/** Discount for a typed code against the store's newsletter promo. */
export function newsletterPromoDiscount(
  storeConfig: unknown,
  code: string,
  subtotal: number,
): { discount: number; code: string } | null {
  const promo = resolveNewsletterPromo(storeConfig);
  if (!promo.enabled) return null;
  if (code.trim().toUpperCase() !== promo.code) return null;
  const safe = Number.isFinite(subtotal) ? Math.max(0, subtotal) : 0;
  if (safe <= 0) return null;
  return {
    discount: Math.round((safe * promo.percent) / 100),
    code: promo.code,
  };
}
