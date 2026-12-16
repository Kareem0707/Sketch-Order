// Order ID generator — 6-char alphanumeric suffix (36^6 ≈ 2.2B values).
// Replaces the old 4-digit scheme (`SK-1234`, 9,000-value space) which
// collided once the store passed ~100 orders. Ambiguous characters are
// kept (plain A-Z0-9) so the format stays `SK-XXXXXX` / `ORD-XXXXXX`.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function generateOrderId(prefix: 'SK' | 'ORD'): string {
  let suffix = '';
  try {
    const bytes = new Uint32Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) suffix += ALPHABET[bytes[i] % ALPHABET.length];
  } catch {
    for (let i = 0; i < 6; i++) {
      suffix += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    }
  }
  return `${prefix}-${suffix}`;
}

/** Secret idempotency key for one checkout attempt (DB-02/06).
 *  The server stores only its SHA-256 hash and mints display_id
 *  itself; possession of this key is what proves a retry is ours. */
export function generateIdempotencyKey(): string {
  try {
    return crypto.randomUUID();
  } catch {
    const bytes = new Uint8Array(16);
    try {
      crypto.getRandomValues(bytes);
    } catch {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
}
