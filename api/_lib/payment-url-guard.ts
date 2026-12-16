// Sketch Order — Module 2 payment-link allowlist (server mirror of
// src/utils/payment-url-guard.ts; keep the two host lists in sync).
//
// Merchant payment links (InstaPay paymentLink + online-gateway
// checkoutUrl) are rendered to shoppers as "pay here" destinations,
// so a merchant account takeover / typo must never turn a store into
// a phishing redirect. Only https URLs on known Egyptian / global
// payment-provider hosts survive. Everything else is rejected with
// an Arabic message at save time and stripped at render/checkout.
//
// Rules (all must hold):
//   - absolute https:// URL (no http, no relative, no //host)
//   - no embedded credentials (user:pass@host)
//   - no IP-literal host (v4 or v6), no localhost / .local / .internal
//   - no punycode labels (xn--…) and no non-ASCII host characters
//     (homograph domains are exactly what this guard exists for)
//   - no explicit port (payment pages live on 443)
//   - host == an allowlisted domain or a subdomain of one
//     (accept.paymob.com ok; paymob.com.evil.com and evilpaymob.com
//     are NOT — the suffix check is label-boundary aware)

export type PaymentLinkKind = 'instapay' | 'gateway';

/** InstaPay official hosts (ipn.eg is the link-shortener domain the
 *  InstaPay app mints; instapay.eg is the public site). */
export const INSTAPAY_PAYMENT_HOSTS = ['ipn.eg', 'instapay.eg'] as const;

/** Card-gateway / collection hosts a merchant may legitimately paste.
 *  Subdomains of each entry are allowed. Adding a provider = one line
 *  here AND in src/utils/payment-url-guard.ts. */
export const GATEWAY_PAYMENT_HOSTS = [
  'paymob.com', // Paymob (accept.paymob.com hosted checkout)
  'kashier.io', // Kashier
  'fawry.com', // Fawry / FawryPay
  'paytabs.com', // PayTabs
  'myfatoorah.com', // MyFatoorah
  'geidea.net', // Geidea
  'hyperpay.com', // HyperPay
  'opayweb.com', // OPay
  'pay.skyband.com.sa',
  'stripe.com', // checkout.stripe.com payment links
  'paypal.com',
  '2checkout.com',
  'checkout.com',
  'adyen.com',
  'valu.com.eg', // valU
  'aman.com.eg', // Aman
  'masary.com.eg', // Masary
  'egpay.com.eg',
  'meeza.com.eg',
  'cibeg.com',
  'nbe.com.eg',
  'banquemisr.com',
  'qnb.com.eg',
  'alexbank.com',
] as const;

export const PAYMENT_HOSTS_BY_KIND: Record<PaymentLinkKind, readonly string[]> = {
  instapay: INSTAPAY_PAYMENT_HOSTS,
  gateway: GATEWAY_PAYMENT_HOSTS,
};

export interface PaymentUrlVerdict {
  ok: boolean;
  /** Normalized URL (only when ok). */
  url: string;
  /** Hostname that matched the allowlist (only when ok). */
  host: string;
  /** Allowlisted domain the host belongs to, e.g. 'paymob.com'. */
  providerHost: string;
  /** Arabic rejection reason (only when !ok and input non-empty). */
  messageAr: string;
}

const CONTROL_CHARS = /[\u0000-\u0020\u007f]/g;
const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

const reject = (messageAr: string): PaymentUrlVerdict => ({
  ok: false,
  url: '',
  host: '',
  providerHost: '',
  messageAr,
});

/**
 * Validate a merchant payment link for `kind`. Empty input is a
 * distinct verdict (ok:false, messageAr:'') so callers can treat
 * "no link" as allowed-optional without showing an error.
 */
export function checkPaymentUrl(raw: unknown, kind: PaymentLinkKind): PaymentUrlVerdict {
  if (typeof raw !== 'string') return reject('');
  const value = raw.replace(CONTROL_CHARS, '').trim();
  if (!value) return reject('');

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return reject('رابط الدفع مش صالح — انسخه كامل زي ما هو من بوابة الدفع (بيبدأ بـ https://).');
  }
  if (parsed.protocol !== 'https:') {
    return reject('رابط الدفع لازم يكون https آمن — الروابط العادية (http) مش مسموحة لصفحات الدفع.');
  }
  if (parsed.username || parsed.password) {
    return reject('رابط الدفع فيه بيانات دخول مخفية (user:pass@) — ده شكل روابط التصيّد، انسخ الرابط النظيف من البوابة.');
  }
  if (parsed.port) {
    return reject('رابط الدفع فيه رقم بورت غريب — صفحات الدفع الرسمية بتشتغل من غير بورت.');
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host.includes(':') || IPV4_RE.test(host) || host.startsWith('[')) {
    return reject('رابط الدفع لازم يكون على دومين بوابة دفع معروف، مش عنوان IP.');
  }
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return reject('رابط الدفع ده على عنوان محلي/داخلي — مش مسموح.');
  }
  // Punycode / non-ASCII host: URL() already punycodes unicode hosts
  // to xn--, so both checks together catch homographs either way.
  if (!/^[a-z0-9.-]+$/.test(host) || host.split('.').some((label) => label.startsWith('xn--'))) {
    return reject('دومين رابط الدفع فيه حروف مقنّعة (punycode) — ده شكل دومينات التصيّد المشابهة للأصلية، فمش مسموح.');
  }
  if (host.includes('..') || host.startsWith('.') || host.startsWith('-')) {
    return reject('دومين رابط الدفع مش سليم — راجعه وانسخه من البوابة مباشرة.');
  }

  const allowlist = PAYMENT_HOSTS_BY_KIND[kind];
  const providerHost = allowlist.find(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
  if (!providerHost) {
    return reject(
      kind === 'instapay'
        ? `رابط إنستاباي لازم يكون على الدومين الرسمي (ipn.eg أو instapay.eg) — الدومين «${host}» مش معتمد، فمش هنعرضه للزبائن.`
        : `رابط بوابة الدفع لازم يكون على دومين بوابة معروفة (Paymob / Kashier / Fawry / PayTabs وغيرها) — الدومين «${host}» مش في القائمة المعتمدة، فمش هنعرضه للزبائن. لو بوابتك مش في القائمة كلّم دعم Sketch Order.`,
    );
  }
  return { ok: true, url: parsed.toString(), host, providerHost, messageAr: '' };
}

/** Normalized allowlisted URL or '' (render-time stripping). */
export function safePaymentUrl(raw: unknown, kind: PaymentLinkKind): string {
  const verdict = checkPaymentUrl(raw, kind);
  return verdict.ok ? verdict.url : '';
}

export const isAllowedPaymentUrl = (raw: unknown, kind: PaymentLinkKind): boolean =>
  checkPaymentUrl(raw, kind).ok;

// ---------------------------------------------------------------------------
// Server-side save/checkout enforcement. The merchant portal persists
// payment settings straight to Supabase (no dedicated save endpoint),
// so every server path that WRITES or READS those settings runs the
// links through the allowlist again: a bad link saved by a tampered
// client is stripped here and can never reach a shopper.
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

const asRow = (v: unknown): Row =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {};

/**
 * Return a copy of a raw paymentSettings object with any
 * non-allowlisted instapay.paymentLink / onlineGateway.checkoutUrl
 * removed. Other fields pass through untouched (normalization of
 * numbers/flags stays with the existing payment-settings code).
 * `stripped` names what was removed, for warnings/logs.
 */
export function sanitizePaymentSettingsUrls(raw: unknown): {
  settings: Row;
  stripped: string[];
} {
  const settings: Row = { ...asRow(raw) };
  const stripped: string[] = [];
  const instapay = { ...asRow(settings.instapay) };
  if (typeof instapay.paymentLink === 'string' && instapay.paymentLink.trim()) {
    const verdict = checkPaymentUrl(instapay.paymentLink, 'instapay');
    if (verdict.ok) instapay.paymentLink = verdict.url;
    else {
      delete instapay.paymentLink;
      stripped.push('instapay.paymentLink');
    }
  }
  if (settings.instapay && typeof settings.instapay === 'object') settings.instapay = instapay;
  const gateway = { ...asRow(settings.onlineGateway) };
  if (typeof gateway.checkoutUrl === 'string' && gateway.checkoutUrl.trim()) {
    const verdict = checkPaymentUrl(gateway.checkoutUrl, 'gateway');
    if (verdict.ok) gateway.checkoutUrl = verdict.url;
    else {
      delete gateway.checkoutUrl;
      stripped.push('onlineGateway.checkoutUrl');
    }
  }
  if (settings.onlineGateway && typeof settings.onlineGateway === 'object') settings.onlineGateway = gateway;
  return { settings, stripped };
}

/**
 * Sanitize paymentSettings inside a raw store_config object (the
 * orders-submit / orders-resend / admin-approve stamp paths).
 * Returns the config unchanged (same reference) when there is
 * nothing to strip, so callers can cheaply detect the no-op.
 */
export function sanitizeStoreConfigPaymentUrls<T extends Row>(config: T): T {
  if (!config || typeof config !== 'object' || !config.paymentSettings) return config;
  const { settings, stripped } = sanitizePaymentSettingsUrls(config.paymentSettings);
  if (!stripped.length) return config;
  return { ...config, paymentSettings: settings };
}
