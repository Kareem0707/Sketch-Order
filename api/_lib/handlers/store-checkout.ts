// Sketch Order — WAVE 1 server checkout (2026-12-16, SEC-4).
//   POST /api/store/checkout
//   { subdomain, orderId?, customerName, customerPhone,
//     customerGovernorate, customerAddress, notes?,
//     paymentMethod, promoCode?, paymentReceiptUrl?,
//     items: [{ productId, quantity, selectedSize?, selectedColor? }] }
//
// The ONLY way a shopper order is created. The service role reads
// the tenant_stores row and recomputes EVERYTHING server-side
// (api/_lib/store-order-core.ts): catalog prices, merchant promo,
// governorate shipping (shipping_rates_json column when present,
// else merchantSettings), prepaid %, COD fee, COGS/net profit.
// Client-sent prices/totals are ignored entirely. Quantity must be
// an integer 1–99 per line, every product must exist (and be
// visible) in this store, and tracked stock must cover the order.
//
// Stock is deducted AT PLACEMENT. DB-05 (Pass A): the deduct +
// counters + order insert run in ONE transaction via
// create_tenant_order_atomic (service-role RPC); pre-SQL the
// legacy CAS saga below is the fallback (compensating restore on
// insert failure). Either way the order lands stock_applied=true /
// stock_state='deducted' so the portal never deducts twice (FLOW-43).
//
// DB-02/06: display_id is SERVER-minted (crypto, ORD-XXXXXXXX) — a
// client-sent orderId is ignored, so nobody can pre-squat or guess
// their way into another shopper's order. Idempotency is a secret
// client key stored only as its SHA-256 hash; a duplicate retry
// returns a MINIMAL order (id/total/status, no PII/COGS/receipt).
// DB-04: a receipt path must exist in the private bucket under
// this store's namespace, be recent, and be unclaimed.
import { createHash, randomInt } from 'node:crypto';
import {
  EMAIL_RE,
  envNotConfiguredBody,
  esc,
  isSameOrigin,
  parseBody,
  str,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import {
  applyStockExact,
  appendInventoryLogs,
  casUpdateStore,
  createTenantOrderAtomic,
  enabledMethods,
  fetchStoreRow,
  fetchTenantOrder,
  fetchTenantOrderByIdempotency,
  fetchTenantOrderByReceipt,
  freshConfigStamp,
  insertTenantOrderRow,
  minimalDuplicateOrder,
  num,
  obj,
  orderRowToShopperClient,
  priceOrder,
  productsOf,
  resolvePaymentSettings,
  verifyReceiptObject,
  type CheckoutMethod,
  type OrderLineInput,
  type Row,
} from '../store-order-core.ts';
import { enforceRateLimit, safeApiError } from '../rate-limit.ts';
import { enforceTurnstile } from '../turnstile.ts';
import { normalizeGovernorateStrict } from '../order-validation.ts';
import { sendNotificationEmail } from '../email.ts';

const METHODS: CheckoutMethod[] = [
  'cash_on_delivery',
  'instapay',
  'vodafone_cash',
  'card',
];

const fail = (
  res: ApiResponse,
  status: number,
  errorCode: string,
  messageAr: string,
  extra: Row = {},
): void => {
  res.status(status).json({ ok: false, errorCode, messageAr, ...extra });
};

const generateOrderId = (): string => {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 8; i += 1) {
    suffix += alphabet[randomInt(alphabet.length)];
  }
  return `ORD-${suffix}`;
};

const duplicateResponse = (res: ApiResponse, row: Row): void => {
  res.status(200).json({
    ok: true,
    duplicate: true,
    order: minimalDuplicateOrder(row),
    messageAr: 'طلبك مسجل قبل كده — ما اتسجلش مرتين.',
  });
};

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
    return;
  }
  if (req.method !== 'POST') {
    fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }
  const body = parseBody(req);
  if (!body) {
    fail(res, 400, 'malformed', 'بيانات الطلب مش سليمة.');
    return;
  }

  const subdomain = str(body.subdomain ?? body.storeSlug ?? body.slug, 80)
    .toLowerCase()
    .replace(/\.sketchorder\.(com|store)$/, '')
    .replace(/\.store$/, '');
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(subdomain)) {
    fail(res, 400, 'validation', 'رابط المتجر مش سليم.');
    return;
  }
  // WAVE 3 (SEC10): durable rate limit before pricing/stock work.
  if (
    !(await enforceRateLimit(req, res, {
      bucket: 'store-checkout',
      limit: 20,
      windowSec: 600,
      identity: `${subdomain}|${str(body.customerPhone, 40)}`,
    }))
  ) {
    return;
  }
  // Module 1: Turnstile before pricing/stock work.
  if (!(await enforceTurnstile(req, res, body, 'store_checkout'))) return;
  const customer = obj(body.customer);
  const customerName = str(body.customerName ?? customer.name, 160);
  const customerPhone = str(body.customerPhone ?? customer.phone, 60);
  // DB-17: governorate must be one of Egypt's 27 (aliases ok).
  const customerGovernorate = normalizeGovernorateStrict(
    str(body.customerGovernorate ?? customer.governorate, 80),
  );
  const customerAddress = str(body.customerAddress ?? customer.address, 400);
  if (!customerName || !customerGovernorate || !customerAddress) {
    fail(res, 400, 'validation', 'كمّل بيانات التوصيل (الاسم والمحافظة والعنوان) الأول.');
    return;
  }
  if (customerPhone.replace(/[^\d]/g, '').length < 10) {
    fail(res, 400, 'validation', 'رقم الموبايل مش سليم — اكتبه صح عشان المتجر يعرف يوصلك.');
    return;
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0 || rawItems.length > 50) {
    fail(res, 400, 'validation', 'السلة فاضية أو فيها منتجات كتير أوي — راجع السلة وحاول تاني.');
    return;
  }
  const lines: OrderLineInput[] = [];
  for (const raw of rawItems) {
    const item = obj(raw);
    const productId = str(item.productId ?? item.id, 160);
    const quantity = num(item.quantity ?? item.qty);
    if (!productId || quantity === null || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      fail(res, 400, 'validation', 'كمية منتج في السلة مش سليمة — الكمية لازم تكون رقم صحيح من 1 لـ 99.');
      return;
    }
    lines.push({
      productId,
      quantity,
      selectedSize: str(item.selectedSize ?? item.size, 80) || undefined,
      selectedColor: str(item.selectedColor ?? item.color, 80) || undefined,
    });
  }

  // DB-17: unknown payment method is refused, never silently COD.
  const paymentMethodRaw = str(body.paymentMethod, 40) as CheckoutMethod;
  if (!METHODS.includes(paymentMethodRaw)) {
    fail(res, 400, 'validation', 'طريقة الدفع مش معروفة — اختار طريقة دفع صحيحة.');
    return;
  }
  const paymentMethod = paymentMethodRaw;
  const promoCode = str(body.promoCode, 60);
  const notes = str(body.notes, 1000);
  const paymentReceiptUrl = str(body.paymentReceiptUrl, 1000);
  // DB-04: receipt references are storage paths minted by the
  // upload flow under THIS store's namespace — existence, recency
  // and single-claim are verified below, never regex-only.
  if (
    paymentReceiptUrl &&
    !new RegExp(
      `^(receipts:)?tenant-orders/${subdomain}/[0-9a-f-]{36}\\.(jpg|jpeg|png|webp|pdf)$`,
      'i',
    ).test(paymentReceiptUrl)
  ) {
    fail(res, 400, 'validation', 'صورة الإيصال مش سليمة — ارفعها تاني وحاول.');
    return;
  }

  // DB-02/06: secret idempotency key (client-generated UUID per
  // checkout attempt), stored ONLY as SHA-256. A client-sent
  // orderId/displayId is ignored — display_id is server-minted.
  const idempotencyKey = str(body.idempotencyKey, 128);
  const idempotencyKeyHash = /^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)
    ? createHash('sha256').update(idempotencyKey).digest('hex')
    : '';
  let orderId = generateOrderId();

  try {
    // Idempotent retry FIRST: same secret key already landed —
    // minimal duplicate, never deduct or insert twice, and never
    // re-verify/re-claim the receipt.
    if (idempotencyKeyHash) {
      const existing = await fetchTenantOrderByIdempotency(
        cfg,
        subdomain,
        idempotencyKeyHash,
      );
      if (existing) {
        duplicateResponse(res, existing);
        return;
      }
    }

    if (paymentReceiptUrl) {
      const claimed = await fetchTenantOrderByReceipt(cfg, paymentReceiptUrl);
      if (claimed) {
        if (
          idempotencyKeyHash &&
          str(claimed.idempotency_key_hash, 128) === idempotencyKeyHash
        ) {
          duplicateResponse(res, claimed);
          return;
        }
        fail(res, 409, 'receipt_already_used', 'صورة الإيصال دي مستخدمة في طلب تاني — ارفع إيصال التحويل بتاع طلبك.');
        return;
      }
      const verdict = await verifyReceiptObject(cfg, subdomain, paymentReceiptUrl);
      if (!verdict.ok) {
        fail(
          res,
          400,
          'receipt_invalid',
          verdict.reason === 'stale'
            ? 'صورة الإيصال قديمة — ارفع إيصال التحويل من جديد وحاول تاني.'
            : 'صورة الإيصال مش موجودة على السيرفر — ارفعها تاني وحاول.',
        );
        return;
      }
    }

    // Attempt loop: read -> price/validate -> deduct -> atomic RPC
    // (DB-05) or legacy CAS saga pre-SQL. A conflict means a
    // concurrent checkout/merchant edit landed first; re-read and
    // re-validate against fresh stock.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const storeRow = await fetchStoreRow(cfg, subdomain);
      if (!storeRow) {
        fail(res, 404, 'store_not_found', 'المتجر ده مش موجود.');
        return;
      }
      if (str(storeRow.status, 40) !== 'active') {
        fail(res, 409, 'store_not_live', 'المتجر ده مش شغال دلوقتي — جرّب تاني بعد شوية أو كلّم صاحب المتجر.');
        return;
      }

      const payment = resolvePaymentSettings(storeRow);
      if (!enabledMethods(payment).includes(paymentMethod)) {
        fail(res, 400, 'payment_method_unavailable', 'طريقة الدفع دي مش متاحة في المتجر ده — اختار طريقة تانية.');
        return;
      }
      const receiptRequired =
        (paymentMethod === 'instapay' && payment.instapay.requireReceipt) ||
        (paymentMethod === 'vodafone_cash' && payment.vodafoneCash.requireReceipt);
      if (receiptRequired && !paymentReceiptUrl) {
        fail(res, 400, 'receipt_required', 'ارفع صورة إيصال التحويل الأول عشان نأكد طلبك');
        return;
      }

      const pricedResult = priceOrder(storeRow, lines, {
        governorate: customerGovernorate,
        paymentMethod,
        promoCode,
      });
      if (!pricedResult.ok) {
        fail(res, 409, pricedResult.errorCode, pricedResult.messageAr);
        return;
      }
      const priced = pricedResult.priced;

      const deducted = applyStockExact(
        productsOf(storeRow),
        priced.lines,
        'deduct',
        orderId,
      );
      if ('errorAr' in deducted) {
        fail(res, 409, 'insufficient_stock', deducted.errorAr);
        return;
      }

      const config = obj(storeRow.store_config);
      const nextConfig: Row = {
        ...config,
        products: deducted.products,
        configUpdatedAt: freshConfigStamp(),
      };
      const envelope = {
        ref:
          paymentMethod === 'card'
            ? [payment.onlineGateway.provider, payment.onlineGateway.publicKeyOrMerchantId]
                .filter(Boolean)
                .join(':')
            : '',
        discount: priced.prepaidDiscount,
        codFee: priced.codFee,
        shippingFee: priced.shippingFee,
        promoCode: priced.promoCode ?? '',
        discountAmount: priced.promoDiscount,
        subtotal: priced.subtotal,
        bundleDiscount: priced.bundleDiscount,
        bundleLabel: priced.bundleLabel ?? '',
        freeShipping: priced.freeShipping,
        cogsTotal: priced.cogsTotal,
        netProfit: priced.netProfit,
      };
      const orderRow: Row = {
        display_id: orderId,
        tenant_subdomain: subdomain,
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_governorate: customerGovernorate,
        customer_address: customerAddress,
        items: priced.lines.map((line) => ({
          id: line.productId,
          name: line.name,
          price: line.price,
          ...(line.originalPrice !== undefined ? { originalPrice: line.originalPrice } : {}),
          ...(line.imageUrl ? { imageUrl: line.imageUrl } : {}),
          ...(line.category ? { category: line.category } : {}),
          quantity: line.quantity,
          ...(line.selectedSize ? { selectedSize: line.selectedSize } : {}),
          ...(line.selectedColor ? { selectedColor: line.selectedColor } : {}),
          ...(line.unitCost !== undefined ? { unitCost: line.unitCost } : {}),
          ...(line.cogs !== undefined ? { cogs: line.cogs } : {}),
          ...(line.netProfit !== undefined ? { netProfit: line.netProfit } : {}),
        })),
        total_amount: priced.total,
        payment_method: paymentMethod,
        status: 'new',
        notes: notes || null,
        stock_applied: true,
        stock_state: 'deducted',
        shipping_fee: priced.shippingFee,
        promo_code: priced.promoCode ?? null,
        discount_amount: priced.promoDiscount || null,
        subtotal_amount: priced.subtotal,
        cogs_total: priced.cogsTotal,
        net_profit: priced.netProfit,
        ...(paymentReceiptUrl ? { payment_receipt_url: paymentReceiptUrl } : {}),
        ...(idempotencyKeyHash ? { idempotency_key_hash: idempotencyKeyHash } : {}),
        payment_reference: JSON.stringify(envelope),
      };
      // DB-05: one transaction (lock store, idempotency + receipt
      // claim + CAS stamp re-checked inside, deduct, counters,
      // insert). Pre-SQL rpc_missing falls back to the legacy CAS
      // saga with compensation — same guards, weaker atomicity,
      // until Pass A SQL is applied.
      let inserted: { row: Row | null; strippedColumns: string[] } | null = null;
      const atomic = await createTenantOrderAtomic(cfg, {
        subdomain,
        orderRow,
        nextConfig,
        expectedOrdersCount: num(storeRow.orders_count) ?? 0,
        expectedConfigStamp: str(config.configUpdatedAt, 80),
        salesDelta: priced.total,
      });
      if (atomic.kind === 'created') {
        inserted = { row: atomic.row, strippedColumns: [] };
      } else if (atomic.kind === 'duplicate') {
        duplicateResponse(res, atomic.row);
        return;
      } else if (atomic.kind === 'conflict') {
        continue;
      } else if (atomic.kind === 'display_collision') {
        orderId = generateOrderId();
        continue;
      } else if (atomic.kind === 'receipt_claimed') {
        fail(res, 409, 'receipt_already_used', 'صورة الإيصال دي مستخدمة في طلب تاني — ارفع إيصال التحويل بتاع طلبك.');
        return;
      } else if (atomic.kind === 'store_not_live') {
        fail(res, 409, 'store_not_live', 'المتجر ده مش شغال دلوقتي — جرّب تاني بعد شوية أو كلّم صاحب المتجر.');
        return;
      } else if (atomic.kind === 'failed' && atomic.ambiguous) {
        // Response lost (timeout/5xx/unknown outcome): the RPC may
        // have COMMITTED. Legacy fallback here double-deducts and,
        // without an idempotency key, remints display_id into a
        // second order. Probe for the committed row instead; if
        // none is visible yet, fail 502 — the client's retry with
        // the same idempotency key resolves as a duplicate.
        const committed =
          (idempotencyKeyHash
            ? await fetchTenantOrderByIdempotency(
                cfg,
                subdomain,
                idempotencyKeyHash,
              )
            : null) ??
          (await fetchTenantOrder(cfg, subdomain, { displayId: orderId }));
        if (committed) {
          duplicateResponse(res, committed);
          return;
        }
        if (paymentReceiptUrl) {
          const claimed = await fetchTenantOrderByReceipt(
            cfg,
            paymentReceiptUrl,
          );
          if (claimed) {
            fail(res, 409, 'receipt_already_used', 'صورة الإيصال دي مستخدمة في طلب تاني — ارفع إيصال التحويل بتاع طلبك.');
            return;
          }
        }
        fail(res, 502, 'order_insert_failed', atomic.errorAr);
        return;
      } else if (atomic.kind === 'failed') {
        // Deterministic DB error: transaction rolled back fully —
        // no stock/counter change. Fall through to the legacy CAS
        // saga instead of failing the customer's order: it strips
        // unknown columns and compensates on failure. (nbt
        // 2026-12-19: every COD checkout 502'd here while the
        // legacy path was healthy.)
        console.error('[store/checkout] atomic failed, legacy fallback');
      }

      if (!inserted) {
        // Legacy pre-SQL saga: CAS deduct, insert, compensate on
        // failure so stock and orders never disagree.
        const cas = await casUpdateStore(
          cfg,
          storeRow,
          nextConfig,
          { salesDelta: priced.total, ordersDelta: 1 },
          { requireActive: true },
        );
        if (cas.conflict) continue;
        if (!cas.ok || !cas.row) {
          fail(res, 502, 'stock_update_failed', cas.errorAr ?? 'حفظ مخزون المتجر فشل — حاول تاني.');
          return;
        }
        const legacy = await insertTenantOrderRow(cfg, orderRow);
        if (!legacy.ok) {
          let restored = false;
          for (let r = 0; r < 5 && !restored; r += 1) {
            const fresh = await fetchStoreRow(cfg, subdomain);
            if (!fresh) break;
            const back = applyStockExact(productsOf(fresh), priced.lines, 'restore', orderId);
            if ('errorAr' in back) break;
            const undo = await casUpdateStore(
              cfg,
              fresh,
              { ...obj(fresh.store_config), products: back.products, configUpdatedAt: freshConfigStamp() },
              { salesDelta: -priced.total, ordersDelta: -1 },
            );
            restored = undo.ok;
            if (!undo.conflict) break;
          }
          if (legacy.duplicate) {
            const winner = idempotencyKeyHash
              ? await fetchTenantOrderByIdempotency(cfg, subdomain, idempotencyKeyHash)
              : null;
            if (winner) {
              duplicateResponse(res, winner);
              return;
            }
            if (paymentReceiptUrl) {
              const claimed = await fetchTenantOrderByReceipt(cfg, paymentReceiptUrl);
              if (claimed) {
                fail(res, 409, 'receipt_already_used', 'صورة الإيصال دي مستخدمة في طلب تاني — ارفع إيصال التحويل بتاع طلبك.');
                return;
              }
            }
            // Display-id collision: if the existing row is THIS
            // customer's order (same phone — e.g. an earlier
            // attempt committed but its response was lost), it is
            // a duplicate, never a remint into a second order.
            const sameDisplay = await fetchTenantOrder(cfg, subdomain, {
              displayId: orderId,
            });
            if (
              sameDisplay &&
              str(sameDisplay.customer_phone, 60) === customerPhone
            ) {
              duplicateResponse(res, sameDisplay);
              return;
            }
            // Unrelated collision only: remint and retry the loop.
            orderId = generateOrderId();
            continue;
          }
          fail(
            res,
            legacy.stockSchemaMissing ? 503 : 502,
            legacy.stockSchemaMissing ? 'stock_schema_missing' : 'order_insert_failed',
            legacy.errorAr ?? 'تسجيل الطلب فشل — حاول تاني.',
            { stockRestored: restored },
          );
          return;
        }
        inserted = { row: legacy.row, strippedColumns: legacy.strippedColumns };
      }

      await appendInventoryLogs(cfg, subdomain, deducted.logs);

      // WAVE 0 residual (carried into Wave 3): owner new-order
      // email SERVER-side via the existing EmailJS-primary infra.
      // Non-fatal by contract: the order is saved either way.
      // NOTE: the legacy client send in TenantLiveStore must be
      // removed by the coordinator or the owner gets two emails.
      let ownerEmailNotified = false;
      try {
        const ownerEmail = str(storeRow.owner_email, 200).toLowerCase();
        if (EMAIL_RE.test(ownerEmail)) {
          const brandName = str(storeRow.brand_name, 120) || subdomain;
          const itemsText = priced.lines
            .map(
              (line) =>
                `• ${line.name} × ${line.quantity} — ${line.price * line.quantity} ج.م` +
                `${line.selectedSize ? ` (${line.selectedSize})` : ''}` +
                `${line.selectedColor ? ` — ${line.selectedColor}` : ''}`,
            )
            .join('\n');
          const result = await sendNotificationEmail({
            to: ownerEmail,
            copyToOwner: false,
            subject: `طلب جديد #${orderId} — ${brandName}`,
            html:
              `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8">` +
              `<h2>طلب جديد #${esc(orderId)} في ${esc(brandName)}</h2>` +
              `<p><b>العميل:</b> ${esc(customerName)} — ${esc(customerPhone)}<br>` +
              `<b>العنوان:</b> ${esc(customerGovernorate)} — ${esc(customerAddress)}</p>` +
              `<p style="white-space:pre-wrap">${esc(itemsText)}</p>` +
              `<p><b>الإجمالي:</b> ${priced.total} ج.م</p>` +
              `<p><a href="https://sketchorder.vercel.app/#/portal/${esc(subdomain)}">افتح لوحة تحكم متجرك</a></p></div>`,
            text: [
              `طلب جديد #${orderId} في ${brandName}`,
              `العميل: ${customerName} — ${customerPhone}`,
              `العنوان: ${customerGovernorate} — ${customerAddress}`,
              itemsText,
              `الإجمالي: ${priced.total} ج.م`,
              `لوحة التحكم: https://sketchorder.vercel.app/#/portal/${subdomain}`,
            ].join('\n'),
            emailJsParams: {
              owner_name: str(storeRow.owner_name, 120) || brandName,
              store_name: brandName,
              order_id: orderId,
              customer_name: customerName,
              customer_phone: customerPhone,
              customer_address: `${customerGovernorate} — ${customerAddress}`,
              items: itemsText,
              total: `${priced.total} ج.م`,
              order_link: `https://sketchorder.vercel.app/#/store/${subdomain}`,
              portal_link: `https://sketchorder.vercel.app/#/portal/${subdomain}`,
            },
          });
          ownerEmailNotified = result.ok;
        }
      } catch {
        ownerEmailNotified = false;
      }

      res.status(200).json({
        ownerEmailNotified,
        ok: true,
        order: orderRowToShopperClient(inserted.row ?? orderRow),
        totals: {
          subtotal: priced.subtotal,
          promoCode: priced.promoCode ?? null,
          promoDiscount: priced.promoDiscount,
          shippingFee: priced.shippingFee,
          prepaidDiscountPct: priced.prepaidDiscountPct,
          prepaidDiscount: priced.prepaidDiscount,
          codFee: priced.codFee,
          bundleDiscount: priced.bundleDiscount,
          bundleLabel: priced.bundleLabel ?? null,
          freeShipping: priced.freeShipping,
          total: priced.total,
        },
        ...(inserted.strippedColumns.length
          ? { strippedColumns: inserted.strippedColumns }
          : {}),
      });
      return;
    }

    fail(res, 409, 'checkout_conflict', 'المتجر بيستقبل طلبات كتير دلوقتي — حاول تاني بعد ثواني.');
  } catch (err) {
    safeApiError(err, res, {
      scope: 'store/checkout',
      status: 502,
      messageAr: 'حصلت مشكلة على السيرفر — طلبك ما اتسجلش، حاول تاني.',
    });
  }
}
