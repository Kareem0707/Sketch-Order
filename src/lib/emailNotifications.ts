// Sketch Order — client-side order emails via EmailJS (free tier).
//
// Sent when the admin approves an order and the client's store goes live.
// Reads the EmailJS IDs from import.meta.env only — nothing is hardcoded,
// so the feature is inert until the three VITE_EMAILJS_* vars are set
// (see .env.example). Every function here never throws: when EmailJS is
// unconfigured, or the send fails, callers get `false` and carry on.
//
// EmailJS dashboard setup (one-time, by the owner):
//   1. Create a free EmailJS account and an Email Service.
//   2. Create an Email Template with To Email set to {{to_email}} and a
//      body using {{client_name}}, {{store_name}}, {{store_link}},
//      {{portal_link}}, {{plan_name}} and {{order_id}}.
//      {{portal_link}} is the merchant control panel link
//      (https://sketchorder.vercel.app/#/portal/<subdomain>) — the
//      template must include the "افتح لوحة تحكم متجرك" button for it.
//   3. Paste the Service ID, Template ID and Public Key into the Vercel
//      env vars VITE_EMAILJS_SERVICE_ID / VITE_EMAILJS_TEMPLATE_ID /
//      VITE_EMAILJS_PUBLIC_KEY (and into .env for local dev), then redeploy.
import emailjs from '@emailjs/browser';
import type { ClientOrderRequest, TenantCustomerOrder, TenantStoreAccount } from '../types';

/** True only when all three EmailJS env vars are present. */
export function isEmailConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_EMAILJS_SERVICE_ID &&
      import.meta.env.VITE_EMAILJS_TEMPLATE_ID &&
      import.meta.env.VITE_EMAILJS_PUBLIC_KEY,
  );
}

/**
 * Send the "your store is live" confirmation email to the client.
 * Returns true when EmailJS accepted the send, false when email is
 * unconfigured, the order has no email, or the send failed.
 * Never throws — callers fire-and-forget this and keep the approval flow.
 *
 * `portalLink` is the merchant control panel link for this store
 * (https://sketchorder.vercel.app/#/portal/<subdomain>); it is sent as
 * the {{portal_link}} template param so the email can link the portal
 * next to the store link. The portal itself still gates entry to the
 * store owner (or a platform admin) — the link only deep-links to it.
 */
export async function sendStoreActivatedEmail(
  order: ClientOrderRequest,
  storeLink: string,
  portalLink: string,
): Promise<boolean> {
  try {
    if (!isEmailConfigured()) return false;
    if (!order.customerEmail || !order.customerEmail.trim()) return false;
    await emailjs.send(
      import.meta.env.VITE_EMAILJS_SERVICE_ID as string,
      import.meta.env.VITE_EMAILJS_TEMPLATE_ID as string,
      {
        to_email: order.customerEmail.trim(),
        client_name: order.clientName,
        store_name: order.brandName,
        store_link: storeLink,
        portal_link: portalLink,
        plan_name: order.planName,
        order_id: order.id,
      },
      { publicKey: import.meta.env.VITE_EMAILJS_PUBLIC_KEY as string },
    );
    return true;
  } catch (err) {
    console.error('EmailJS store-activation email failed:', err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// New-order email to the STORE OWNER (B7)
// ---------------------------------------------------------------------------

/**
 * The EmailJS template ID for the "Sketch Order – New Order" template
 * (created 2026-12-06 in the dashboard, same account as service_2a9qka8).
 * Param spec lives on sendNewOrderEmailToOwner below.
 */
export const EMAILJS_NEW_ORDER_TEMPLATE_ID = 'template_kq9qd4e'; // "Sketch Order – New Order", created 2026-12-06 in the EmailJS dashboard (same account as service_2a9qka8).

/** True only when the EmailJS service/public key are set AND the new-order template ID has been filled in. */
export function isNewOrderEmailConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_EMAILJS_SERVICE_ID &&
      import.meta.env.VITE_EMAILJS_PUBLIC_KEY &&
      EMAILJS_NEW_ORDER_TEMPLATE_ID,
  );
}

const PAYMENT_METHOD_LABEL: Record<TenantCustomerOrder['paymentMethod'], string> = {
  cash_on_delivery: 'الدفع عند الاستلام',
  instapay: 'InstaPay',
  vodafone_cash: 'Vodafone Cash',
  card: 'بطاقة بنكية',
};

/**
 * One order, one text block for the email template's {{items}} param.
 * Each line is "• <name> × <qty> — <line total> ج.م", plus the selected
 * colour/size when the line carries them (defensive: most lines have
 * neither, and the email must never show "undefined"). The payment
 * method rides as the last line of the block so the owner sees how the
 * customer paid without needing an extra template param.
 */
function formatTenantOrderItems(order: TenantCustomerOrder): string {
  const lines = (order.items ?? []).map((item) => {
    const qty = item.quantity || 1;
    const lineTotal = (item.price || 0) * qty;
    const variants: string[] = [];
    if (item.selectedColor) variants.push(`اللون: ${item.selectedColor}`);
    if (item.selectedSize) variants.push(`المقاس: ${item.selectedSize}`);
    const variantPart = variants.length > 0 ? ` (${variants.join('، ')})` : '';
    return `• ${item.name} × ${qty} — ${lineTotal} ج.م${variantPart}`;
  });
  lines.push(`طريقة الدفع: ${PAYMENT_METHOD_LABEL[order.paymentMethod] ?? order.paymentMethod}`);
  return lines.length > 0 ? lines.join('\n') : '—';
}

/**
 * Send the "new order on your store" email to the STORE OWNER's Gmail
 * (owner_email from tenant_stores) after a customer order is saved.
 * Returns true when EmailJS accepted the send, false when email is
 * unconfigured, the store has no owner email, or the send failed.
 * Never throws — callers fire-and-forget this AFTER the order is saved,
 * so a failed email can never break or lose an order.
 *
 * EMAILJS TEMPLATE SPEC — create a template named "Sketch Order – New
 * Order" in the EmailJS dashboard (same service as the activation
 * template, service_2a9qka8) with To Email set to {{to_email}} and a
 * body using EXACTLY these params:
 *   to_email        — the store owner's Gmail (owner_email)
 *   owner_name      — the store owner's name
 *   store_name      — the store's brand name
 *   order_id        — the customer order id (e.g. ORD-AB12CD)
 *   customer_name   — the buying customer's name
 *   customer_phone  — the buying customer's phone
 *   customer_address — governorate + street address, joined with " — "
 *   items           — one line per ordered item ("• <name> × <qty> —
 *                     <line total> ج.م (اللون: …، المقاس: …)" when the
 *                     line has a colour/size), plus a final
 *                     "طريقة الدفع: …" line
 *   total           — the order total, pre-formatted as "<amount> ج.م"
 *   order_link      — the live store link
 *                     (https://sketchorder.vercel.app/#/store/<subdomain>)
 *   portal_link     — the merchant control panel link
 *                     (https://sketchorder.vercel.app/#/portal/<subdomain>)
 * After creating the template, paste its Template ID into
 * EMAILJS_NEW_ORDER_TEMPLATE_ID above.
 */
export async function sendNewOrderEmailToOwner(
  order: TenantCustomerOrder,
  store: TenantStoreAccount,
): Promise<boolean> {
  try {
    if (!isNewOrderEmailConfigured()) return false;
    if (!store.ownerEmail || !store.ownerEmail.trim()) return false;
    const addressParts = [order.customerGovernorate, order.customerAddress]
      .map((p) => (p || '').trim())
      .filter(Boolean);
    await emailjs.send(
      import.meta.env.VITE_EMAILJS_SERVICE_ID as string,
      EMAILJS_NEW_ORDER_TEMPLATE_ID,
      {
        to_email: store.ownerEmail.trim(),
        owner_name: store.ownerName,
        store_name: store.brandName,
        order_id: order.id,
        customer_name: order.customerName,
        customer_phone: order.customerPhone,
        customer_address: addressParts.length > 0 ? addressParts.join(' — ') : '—',
        items: formatTenantOrderItems(order),
        total: `${order.totalAmount} ج.م`,
        order_link: `https://sketchorder.vercel.app/#/store/${store.subdomain}`,
        portal_link: `https://sketchorder.vercel.app/#/portal/${store.subdomain}`,
      },
      { publicKey: import.meta.env.VITE_EMAILJS_PUBLIC_KEY as string },
    );
    return true;
  } catch (err) {
    console.error('EmailJS new-order email failed:', err);
    return false;
  }
}
