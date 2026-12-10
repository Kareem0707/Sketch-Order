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
