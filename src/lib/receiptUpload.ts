// Receipt upload through POST /api/orders/upload-receipt (WAVE 3
// SEC11/21/34): the server magic-byte validates (JPEG/PNG/WebP/PDF),
// size-caps, and stores under a UUID path in the private
// order-receipts bucket with the service role. No direct anon
// storage insert from the browser anywhere. Returns the stored path
// reference, or null on failure.
//
// Moved out of storePersistence.ts (Pass B bundle) so the
// storefront lite path can upload a shopper receipt without pulling
// the whole persistence layer + supabase-js into the store chunk.

import { isSupabaseConfigured } from './supabaseConfig';

export async function uploadReceiptViaServer(
  payload: Record<string, unknown>,
  blob: Blob,
  turnstileToken?: string,
): Promise<string | null> {
  // Stage 1 fail-closed: no receipt_upload token, no mint call.
  if (!turnstileToken) return null;
  if (!isSupabaseConfigured) return null;
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const res = await fetch('/api/orders/upload-receipt', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, dataUrl, turnstileToken }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      receiptPath?: string;
    } | null;
    if (!res.ok || !data?.ok || !data.receiptPath) {
      console.error('Receipt upload failed:', data);
      return null;
    }
    return data.receiptPath;
  } catch (err) {
    console.error('Receipt upload failed:', err);
    return null;
  }
}

/** Shopper transfer receipt for a tenant store order. */
export async function uploadTenantOrderReceipt(
  subdomain: string,
  blob: Blob,
  turnstileToken?: string,
): Promise<string | null> {
  return uploadReceiptViaServer({ kind: 'tenant', subdomain }, blob, turnstileToken);
}
