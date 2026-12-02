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
import type { ClientOrderRequest } from '../types';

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
