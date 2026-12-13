// Sketch Order — Custom-plan quote inquiry (M4, 2026-12-13).
// Vercel serverless function, same patterns as notify-admin-order.ts
// (no SDK deps, plain req/res typing, never leaks keys, graceful
// 200 { ok:false } instead of 500 so the client can fall back to
// mailto / WhatsApp / copy with the lead intact).
//
// Contract:
//   POST /api/custom-quote-inquiry
//     { name, whatsapp, email, storeType, templateInspiration?,
//       features?[], budget?, timeline?, notes? }
//     -> 200 { ok: true, code: '#CQ-XXXX', saved, provider,
//              confirmationSent }
//     -> 200 { ok: false, errorAr } when nothing could be saved or
//        emailed (client shows mailto/copy fallback)
//     -> 400 malformed, 403 cross-origin, 405 wrong method.
//
// Flow: validate -> mint #CQ-XXXX -> insert admin_custom_quotes
// (service-role REST when configured, else anon insert — RLS allows
// public INSERT with status='pending' only) -> email admin (Resend
// with reply_to = customer email, else EmailJS fallback) -> send
// confirmation email to the customer (Resend reply_to = admin,
// else EmailJS). ok=true when the quote was saved OR emailed.

interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const env = (): Record<string, string | undefined> =>
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

const ADMIN_PANEL_URL = 'https://sketchorder.vercel.app/#secret-admin';
const SITE_URL = 'https://sketchorder.vercel.app';
const DEFAULT_NOTIFICATION_EMAIL = 'sketchorder.eg@gmail.com';
const DEFAULT_RESEND_FROM = 'Sketch Order <onboarding@resend.dev>';
const DEFAULT_EMAILJS_SERVICE_ID = 'service_2a9qka8';
const DEFAULT_EMAILJS_TEMPLATE_ID = 'template_kq9qd4e';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Provider = 'resend' | 'emailjs' | 'none';

interface Quote {
  code: string;
  name: string;
  whatsapp: string;
  email: string;
  storeType: string;
  templateInspiration: string;
  features: string[];
  budget: string;
  timeline: string;
  notes: string;
}

const str = (v: unknown, max = 300): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : v == null ? '' : String(v).trim().slice(0, max);

const esc = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function header(req: ApiRequest, name: string): string {
  const v = req.headers[name] ?? req.headers[name.toLowerCase()];
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

function isSameOrigin(req: ApiRequest): boolean {
  const host = header(req, 'host').toLowerCase();
  if (!host) return true;
  for (const name of ['origin', 'referer']) {
    const raw = header(req, name);
    if (!raw) continue;
    try {
      if (new URL(raw).host.toLowerCase() !== host) return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function fetchWithTimeout(url: string, init: RequestInit, ms = 8000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** #CQ-XXXX — 4 chars, unambiguous alphabet (no 0/O/1/I). */
function mintQuoteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  return `#CQ-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
}

function waLink(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0020')) digits = digits.slice(2);
  if (digits.startsWith('01') && digits.length === 11) digits = `20${digits.slice(1)}`;
  return digits.length >= 10 ? `https://wa.me/${digits}` : '';
}

// ---------------------------------------------------------------------------
// Supabase REST insert (service role preferred, anon insert fallback)
// ---------------------------------------------------------------------------

async function saveQuote(quote: Quote): Promise<boolean> {
  const e = env();
  const url = (e.SUPABASE_URL || e.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const key =
    e.SUPABASE_SERVICE_ROLE_KEY || e.SUPABASE_ANON_KEY || e.VITE_SUPABASE_ANON_KEY || '';
  if (!url || !key) return false;
  try {
    const res = await fetchWithTimeout(
      `${url}/rest/v1/admin_custom_quotes`,
      {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          quote_code: quote.code,
          customer_name: quote.name,
          whatsapp: quote.whatsapp,
          email: quote.email,
          store_type: quote.storeType,
          template_inspiration: quote.templateInspiration || null,
          features: quote.features,
          budget: quote.budget || null,
          timeline: quote.timeline || null,
          notes: quote.notes || null,
          status: 'pending',
        }),
      },
      6000,
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function markEmailNotified(code: string): Promise<void> {
  const e = env();
  const url = (e.SUPABASE_URL || e.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const key = e.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) return;
  try {
    await fetchWithTimeout(
      `${url}/rest/v1/admin_custom_quotes?quote_code=eq.${encodeURIComponent(code)}`,
      {
        method: 'PATCH',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({ email_notified: true }),
      },
      5000,
    );
  } catch {
    // Best-effort flag only.
  }
}

// ---------------------------------------------------------------------------
// Email (Resend first with reply_to, EmailJS fallback)
// ---------------------------------------------------------------------------

function configuredProviders(): Provider[] {
  const e = env();
  const list: Provider[] = [];
  if (e.RESEND_API_KEY) list.push('resend');
  if (e.EMAILJS_PUBLIC_KEY || e.VITE_EMAILJS_PUBLIC_KEY) list.push('emailjs');
  return list;
}

function adminRecipient(): string {
  const fromEnv = str(env().ADMIN_NOTIFICATION_EMAIL, 200);
  return EMAIL_RE.test(fromEnv) ? fromEnv : DEFAULT_NOTIFICATION_EMAIL;
}

function quoteRows(q: Quote): [string, string][] {
  const wa = waLink(q.whatsapp);
  return [
    ['رقم الطلب', q.code],
    ['العميل', q.name],
    ['واتساب العميل', wa ? `${q.whatsapp} — ${wa}` : q.whatsapp],
    ['إيميل العميل', q.email],
    ['نوع المتجر', q.storeType || '—'],
    ...(q.templateInspiration
      ? [['قالب للإلهام', q.templateInspiration] as [string, string]]
      : []),
    ...(q.features.length ? [['المميزات', q.features.join('، ')] as [string, string]] : []),
    ...(q.budget ? [['الميزانية', q.budget] as [string, string]] : []),
    ...(q.timeline ? [['المدة المطلوبة', q.timeline] as [string, string]] : []),
    ...(q.notes ? [['تفاصيل العميل', q.notes] as [string, string]] : []),
  ];
}

function adminHtml(q: Quote): string {
  const wa = waLink(q.whatsapp);
  const rows = quoteRows(q)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #E6E3DC;color:#5A5E68;font-weight:700;white-space:nowrap">${esc(k)}</td><td style="padding:8px 12px;border-bottom:1px solid #E6E3DC;color:#141517;font-weight:700;word-break:break-word">${esc(v)}</td></tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html dir="rtl" lang="ar"><body style="margin:0;padding:24px;background:#FAF9F6;font-family:Tahoma,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1.5px solid #141517;border-radius:16px;overflow:hidden">
<div style="background:#141517;color:#ffffff;padding:18px 24px">
<div dir="ltr" style="font-weight:900;letter-spacing:2px;font-size:15px;text-align:left">SKETCH <span style="color:#F97316">ORDER</span></div>
<h1 style="margin:10px 0 0;font-size:20px">طلب عرض سعر — الباقة المخصصة ${esc(q.code)}</h1>
<p style="margin:6px 0 0;color:#D6D3CD;font-size:13px">${esc(q.name)} — ${esc(q.storeType || 'متجر مخصص')}</p>
</div>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows}</table>
<div style="padding:20px 24px;text-align:center">
<a href="${ADMIN_PANEL_URL}" style="display:inline-block;background:#F97316;color:#ffffff;text-decoration:none;font-weight:900;padding:12px 28px;border-radius:12px;border:1.5px solid #141517">فتح لوحة الأدمن</a>
${wa ? `<div style="margin-top:12px"><a href="${wa}" style="color:#C2410C;font-weight:900;text-decoration:none">مراسلة العميل على واتساب</a></div>` : ''}
</div>
</div></body></html>`;
}

function confirmationHtml(q: Quote): string {
  return `<!DOCTYPE html><html dir="rtl" lang="ar"><body style="margin:0;padding:24px;background:#FAF9F6;font-family:Tahoma,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1.5px solid #141517;border-radius:16px;padding:24px">
<div dir="ltr" style="font-weight:900;letter-spacing:2px;font-size:15px">SKETCH <span style="color:#F97316">ORDER</span></div>
<h1 style="font-size:19px;color:#141517">وصلنا طلب عرض السعر ${esc(q.code)} ✓</h1>
<p style="color:#5A5E68;font-size:14px;line-height:1.9">أهلاً ${esc(q.name)}، شكراً لثقتك في Sketch Order. طلبك للباقة المخصصة وصلنا برقم <b>${esc(q.code)}</b>، وهنرجعلك بعرض سعر ومدة تنفيذ حسب تفاصيل مشروعك على الواتساب والإيميل.</p>
<a href="${SITE_URL}" style="display:inline-block;background:#F97316;color:#ffffff;text-decoration:none;font-weight:900;padding:12px 28px;border-radius:12px;border:1.5px solid #141517">زيارة Sketch Order</a>
</div></body></html>`;
}

async function sendViaResend(
  to: string,
  subject: string,
  html: string,
  text: string,
  replyTo: string,
): Promise<boolean> {
  const e = env();
  try {
    const res = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${e.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: e.RESEND_FROM || DEFAULT_RESEND_FROM,
        to: [to],
        subject,
        html,
        text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function sendViaEmailJs(to: string, subject: string, q: Quote): Promise<boolean> {
  const e = env();
  const publicKey = e.EMAILJS_PUBLIC_KEY || e.VITE_EMAILJS_PUBLIC_KEY || '';
  if (!publicKey) return false;
  try {
    const res = await fetchWithTimeout('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: e.EMAILJS_SERVICE_ID || e.VITE_EMAILJS_SERVICE_ID || DEFAULT_EMAILJS_SERVICE_ID,
        template_id:
          e.EMAILJS_ADMIN_TEMPLATE_ID || e.EMAILJS_TEMPLATE_ID || DEFAULT_EMAILJS_TEMPLATE_ID,
        user_id: publicKey,
        ...(e.EMAILJS_PRIVATE_KEY ? { accessToken: e.EMAILJS_PRIVATE_KEY } : {}),
        template_params: {
          to_email: to,
          subject,
          owner_name: 'Sketch Order',
          store_name: q.storeType || 'متجر مخصص',
          order_id: q.code,
          customer_name: q.name,
          customer_phone: q.whatsapp,
          customer_address: q.email,
          items: quoteRows(q)
            .map(([k, v]) => `${k}: ${v}`)
            .join('\n'),
          total: q.budget || 'سعر مخصص',
          order_link: ADMIN_PANEL_URL,
          portal_link: ADMIN_PANEL_URL,
          reply_to: q.email,
        },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text: string,
  replyTo: string,
  q: Quote,
): Promise<Provider> {
  for (const provider of configuredProviders()) {
    const sent =
      provider === 'resend'
        ? await sendViaResend(to, subject, html, text, replyTo)
        : await sendViaEmailJs(to, subject, q);
    if (sent) return provider;
  }
  return 'none';
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!isSameOrigin(req)) {
      res.status(403).json({ ok: false, errorAr: 'طلب من مصدر غير مسموح.' });
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ ok: false, errorAr: 'طريقة الطلب مش مدعومة.' });
      return;
    }

    let body: Record<string, unknown> = {};
    if (typeof req.body === 'string') {
      try {
        body = JSON.parse(req.body) as Record<string, unknown>;
      } catch {
        res.status(400).json({ ok: false, errorAr: 'بيانات الطلب مش سليمة.' });
        return;
      }
    } else if (req.body && typeof req.body === 'object') {
      body = req.body as Record<string, unknown>;
    } else {
      res.status(400).json({ ok: false, errorAr: 'بيانات الطلب مش سليمة.' });
      return;
    }

    const quote: Quote = {
      code: mintQuoteCode(),
      name: str(body.name, 120),
      whatsapp: str(body.whatsapp, 32),
      email: str(body.email, 200).toLowerCase(),
      storeType: str(body.storeType, 80),
      templateInspiration: str(body.templateInspiration, 80),
      features: Array.isArray(body.features)
        ? body.features.slice(0, 16).map((f) => str(f, 120)).filter(Boolean)
        : [],
      budget: str(body.budget, 80),
      timeline: str(body.timeline, 80),
      notes: str(body.notes, 2000),
    };

    if (
      quote.name.length < 2 ||
      quote.whatsapp.replace(/\D/g, '').length < 11 ||
      !EMAIL_RE.test(quote.email)
    ) {
      res.status(400).json({ ok: false, errorAr: 'الاسم والواتساب والإيميل مطلوبين بصيغة صحيحة.' });
      return;
    }

    const saved = await saveQuote(quote);

    const adminTo = adminRecipient();
    const provider = await sendEmail(
      adminTo,
      `طلب عرض سعر — الباقة المخصصة ${quote.code} — ${quote.name}`,
      adminHtml(quote),
      [
        `طلب عرض سعر — الباقة المخصصة ${quote.code}`,
        ...quoteRows(quote).map(([k, v]) => `${k}: ${v}`),
        `لوحة الأدمن: ${ADMIN_PANEL_URL}`,
      ].join('\n'),
      quote.email, // reply_to = customer
      quote,
    );
    if (provider !== 'none' && saved) await markEmailNotified(quote.code);

    let confirmationSent = false;
    if (provider !== 'none') {
      const confProvider = await sendEmail(
        quote.email,
        `وصلنا طلب عرض السعر ${quote.code} — Sketch Order`,
        confirmationHtml(quote),
        `أهلاً ${quote.name}، وصلنا طلب عرض السعر ${quote.code} للباقة المخصصة، وهنرجعلك بعرض سعر ومدة تنفيذ حسب تفاصيل مشروعك.`,
        adminTo,
        quote,
      );
      confirmationSent = confProvider !== 'none';
    }

    if (!saved && provider === 'none') {
      res.status(200).json({
        ok: false,
        code: quote.code,
        saved: false,
        provider,
        errorAr:
          'مش قادرين نحفظ الطلب أو نبعت إيميل دلوقتي — ابعته بالإيميل أو الواتساب من الخيارات اللي تحت.',
      });
      return;
    }

    res.status(200).json({
      ok: true,
      code: quote.code,
      saved,
      provider,
      confirmationSent,
    });
  } catch {
    res.status(200).json({
      ok: false,
      errorAr: 'حصلت مشكلة أثناء إرسال طلب عرض السعر — جرّب خيارات الإيميل أو الواتساب.',
    });
  }
}
