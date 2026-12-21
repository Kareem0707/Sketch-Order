// Sketch Order — WAVE 3 (SEC11/21/34) server receipt upload.
//   POST /api/orders/upload-receipt
//     { kind:'website', orderCode:'SK-XXXXXX', dataBase64|dataUrl }
//     { kind:'tenant',  subdomain:'<slug>',    dataBase64|dataUrl }
//   -> { ok, receiptPath, paymentReceiptUrl, bucket, mime, size }
//
// Replaces direct anon storage inserts: bytes are magic-byte
// validated (JPEG/PNG/WebP/PDF only), size-capped, stored under a
// UUID path in the PRIVATE order-receipts bucket with the service
// role. Path shapes match existing consumers exactly:
//   website -> SK-XXXXXX/<uuid>.<ext>          (orders/submit)
//   tenant  -> tenant-orders/<slug>/<uuid>.<ext> (store/checkout)
// The order itself may not exist yet (upload precedes submit), so
// website uploads validate the code FORMAT; tenant uploads require
// a real active store. Rate limited per IP.
import {
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  supabaseStorageUploadDetailed,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { enforceRateLimit, safeApiError } from '../rate-limit.ts';
import { enforceTurnstile } from '../turnstile.ts';
import {
  MAX_RECEIPT_BYTES,
  decodeBase64Upload,
  sniffReceiptType,
  uuidObjectPath,
} from '../upload-validation.ts';

const BUCKET = 'order-receipts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    if (!isSameOrigin(req)) {
      res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
      return;
    }
    if (!(await enforceRateLimit(req, res, { bucket: 'orders-upload-receipt', limit: 10, windowSec: 600 }))) {
      return;
    }
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      res.status(503).json(envNotConfiguredBody());
      return;
    }
    const body = parseBody(req);
    if (!body) {
      res.status(400).json({ ok: false, errorCode: 'malformed', messageAr: 'بيانات الرفع مش سليمة.' });
      return;
    }
    // Stage 1: unauthenticated upload — Turnstile action
    // 'receipt_upload' (distinct from order_submit/store_checkout;
    // tokens are single-use, the client mints one per upload).
    if (!(await enforceTurnstile(req, res, body, 'receipt_upload'))) {
      return;
    }

    const kind = str(body.kind, 20).toLowerCase();
    let prefix = '';
    if (kind === 'tenant') {
      const subdomain = str(body.subdomain ?? body.storeSlug ?? body.slug, 80).toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(subdomain)) {
        res.status(400).json({ ok: false, errorCode: 'validation', messageAr: 'رابط المتجر مش سليم.' });
        return;
      }
      const store = await supabaseRest(
        cfg,
        `tenant_stores?subdomain=eq.${encodeURIComponent(subdomain)}&select=subdomain,status&limit=1`,
      );
      const row = store.ok && Array.isArray(store.data) ? (store.data[0] as Record<string, unknown> | undefined) : undefined;
      if (!row || str(row.status, 40) !== 'active') {
        res.status(404).json({ ok: false, errorCode: 'store_not_found', messageAr: 'المتجر ده مش موجود أو مش شغال دلوقتي.' });
        return;
      }
      prefix = `tenant-orders/${subdomain}`;
    } else {
      // Default website-order receipt.
      const orderCode = str(body.orderCode ?? body.code, 40).toUpperCase();
      if (!/^SK-[A-Z0-9]{4,12}$/.test(orderCode)) {
        res.status(400).json({ ok: false, errorCode: 'validation', messageAr: 'رقم الطلب لازم يكون بصيغة SK-XXXXXX.' });
        return;
      }
      prefix = orderCode;
    }

    const decoded = decodeBase64Upload(
      body.dataBase64 ?? body.dataUrl ?? body.receiptDataUrl,
      MAX_RECEIPT_BYTES,
    );
    if (!decoded) {
      res.status(400).json({
        ok: false,
        errorCode: 'bad_file',
        messageAr: 'صورة الإيصال كبيرة أو بصيغة مش سليمة — اضغطها وحاول تاني.',
      });
      return;
    }
    const sniffed = sniffReceiptType(decoded.bytes);
    if (!sniffed) {
      res.status(400).json({
        ok: false,
        errorCode: 'bad_file_type',
        messageAr: 'الإيصال لازم يكون صورة JPG أو PNG أو WebP أو ملف PDF.',
      });
      return;
    }
    // Declared type (data-URL mime / body.mime) must agree with bytes.
    const declared = (decoded.declaredMime || str(body.mime, 80).toLowerCase()).replace('image/jpg', 'image/jpeg');
    if (declared && declared !== sniffed.mime) {
      res.status(400).json({
        ok: false,
        errorCode: 'bad_file_type',
        messageAr: 'نوع ملف الإيصال مش مطابق لمحتواه — ارفع الملف الأصلي وحاول تاني.',
      });
      return;
    }

    const path = uuidObjectPath(prefix, sniffed.ext);
    const uploaded = await supabaseStorageUploadDetailed(cfg, BUCKET, path, decoded.bytes, sniffed.mime);
    if (!uploaded.ok) {
      res.status(502).json({
        ok: false,
        errorCode: 'upload_failed',
        messageAr: 'رفع الإيصال فشل — حاول تاني بعد شوية.',
      });
      return;
    }
    res.status(200).json({
      ok: true,
      bucket: BUCKET,
      receiptPath: path,
      paymentReceiptUrl: path,
      mime: sniffed.mime,
      size: decoded.bytes.length,
    });
  } catch (err) {
    safeApiError(err, res, { scope: 'orders/upload-receipt', status: 502 });
  }
}
