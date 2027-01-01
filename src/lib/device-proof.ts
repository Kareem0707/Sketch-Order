// Client DPoP-lite (Part 3): non-extractable ECDSA P-256 key in
// IndexedDB — infostealers dumping cookies/localStorage cannot
// export it. Only the public JWK ever leaves the device.
const DB = 'sketch_device_proof'; const STORE = 'keys'; const KEY_ID = 'device-key-v1';

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}
async function idbGet(): Promise<CryptoKeyPair | undefined> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(KEY_ID);
    req.onsuccess = () => resolve(req.result as CryptoKeyPair | undefined);
    req.onerror = () => reject(req.error);
  });
}
async function idbPut(pair: CryptoKeyPair): Promise<void> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readwrite').objectStore(STORE).put(pair, KEY_ID);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function deviceKeyPair(): Promise<CryptoKeyPair> {
  const existing = await idbGet().catch(() => undefined);
  if (existing?.privateKey && existing?.publicKey) return existing;
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  await idbPut(pair);
  return pair;
}

const b64url = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; bytes.forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export async function devicePublicJwk(): Promise<JsonWebKey> {
  const pair = await deviceKeyPair();
  return crypto.subtle.exportKey('jwk', pair.publicKey);
}

async function thumbprint(jwk: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical)));
}

/** Fresh X-Device-Proof header bound to method/path/body. */
export async function deviceProofHeader(method: string, path: string, body: unknown): Promise<string> {
  const pair = await deviceKeyPair();
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const bodyText = typeof body === 'string' ? body : JSON.stringify(body ?? {});
  const bh = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(bodyText)));
  const payload = {
    iat: Math.floor(Date.now() / 1000),
    jti: b64url(crypto.getRandomValues(new Uint8Array(16))),
    htm: method.toUpperCase(), htu: path, jkt: await thumbprint(jwk), bh,
  };
  const signed = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(signed));
  return `${signed}.${b64url(sig)}`;
}

/** Register this device's public key with the server (opt-in). */
export async function bindDevice(): Promise<boolean> {
  try {
    const jwk = await devicePublicJwk();
    const res = await fetch('/api/auth/device/bind', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jwk }),
    });
    return res.ok;
  } catch { return false; }
}
