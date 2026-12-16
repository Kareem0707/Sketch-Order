// Newsletter promo (Kareem-approved 2026-12-16): the «خصم 10%»
// newsletter promise is REAL and merchant-owned. Config lives in
// store_config.newsletterPromo (mirrored in merchantSettings for the
// portal editor). Absent config (existing stores, templates, demo) =
// enabled with the default code, so the printed promise always
// honours; the merchant can disable it or change code/percent in the
// portal, and every surface (footer copy, demo checkout, server
// store-checkout) resolves through THIS helper — never a hardcoded
// universal code (CODE-18 stays closed: WELCOME10 is not honoured).

export interface NewsletterPromo {
  enabled: boolean;
  code: string;
  percent: number;
}

export const DEFAULT_NEWSLETTER_PROMO: NewsletterPromo = {
  enabled: true,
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
 *  (or a merchantSettings object). Absent = default enabled. An
 *  explicitly disabled promo stays disabled; an enabled promo with
 *  an invalid code falls back to the default code (never a broken
 *  promise); percent is capped 1..50. */
export function resolveNewsletterPromo(
  storeConfig: unknown,
): NewsletterPromo {
  const cfg = asRecord(storeConfig);
  const raw =
    cfg.newsletterPromo ??
    asRecord(cfg.merchantSettings).newsletterPromo ??
    // called directly with a merchantSettings object
    (cfg.promoCodes !== undefined || cfg.payments !== undefined
      ? cfg.newsletterPromo
      : undefined);
  if (raw === undefined || raw === null) return { ...DEFAULT_NEWSLETTER_PROMO };
  const r = asRecord(raw);
  if (r.enabled === false) {
    return {
      enabled: false,
      code: typeof r.code === 'string' && CODE_RE.test(r.code.trim().toUpperCase())
        ? r.code.trim().toUpperCase()
        : DEFAULT_NEWSLETTER_PROMO.code,
      percent: clampPercent(r.percent),
    };
  }
  const code =
    typeof r.code === 'string' && CODE_RE.test(r.code.trim().toUpperCase())
      ? r.code.trim().toUpperCase()
      : DEFAULT_NEWSLETTER_PROMO.code;
  return { enabled: true, code, percent: clampPercent(r.percent) };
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
