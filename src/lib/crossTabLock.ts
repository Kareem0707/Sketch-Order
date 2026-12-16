// MODULE3 Pass B (MT-3): cross-tab mutual exclusion.
//
// Per-tab promise mutexes do not stop two admin tabs from flushing
// the same offline queue (double execution, resurrecting mutations
// the other tab already flushed/dead-lettered) or two restores
// interleaving. Primary mechanism: the Web Locks API
// (navigator.locks), which is origin-wide and released by the
// browser if a tab dies. Fallback (older Safari / non-secure
// context): a localStorage lease with a random owner token,
// expiry, and heartbeat renewal — a crashed holder's lease expires
// and is stealable, and release only ever removes our own token.
// With neither available (SSR/tests) the callback just runs.

interface LockManagerLike {
  request: <T>(
    name: string,
    options: { mode: 'exclusive' },
    callback: () => Promise<T>,
  ) => Promise<T>;
}

function lockManager(): LockManagerLike | null {
  try {
    if (typeof navigator === 'undefined') return null;
    const locks = (navigator as { locks?: LockManagerLike }).locks;
    return locks && typeof locks.request === 'function' ? locks : null;
  } catch {
    return null;
  }
}

// Per-tab chains, so same-tab callers also serialize even on the
// lease path (and nested same-name calls would deadlock on Web
// Locks — callers must use the *Locked internal variants, as
// backups.ts / cloudSyncEngine.ts do).
const localChains = new Map<string, Promise<unknown>>();

function runLocallySerialized<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const previous = localChains.get(name) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  localChains.set(
    name,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

const LEASE_TTL_MS = 15_000;
const LEASE_HEARTBEAT_MS = 5_000;
const LEASE_POLL_MS = 120;

interface Lease {
  token: string;
  expiresAt: number;
}

function readLease(key: string): Lease | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Lease>;
    return typeof parsed.token === 'string' &&
      typeof parsed.expiresAt === 'number'
      ? { token: parsed.token, expiresAt: parsed.expiresAt }
      : null;
  } catch {
    return null;
  }
}

async function runWithLease<T>(name: string, fn: () => Promise<T>): Promise<T> {
  if (typeof localStorage === 'undefined') return fn();
  const key = `sketch_lock_${name}`;
  const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  // Acquire: write-then-verify (last writer wins the verify read;
  // a loser sees a foreign token and keeps waiting). Expired
  // leases (crashed/closed holder) are stealable.
  for (;;) {
    const existing = readLease(key);
    if (!existing || existing.expiresAt <= Date.now()) {
      try {
        localStorage.setItem(
          key,
          JSON.stringify({ token, expiresAt: Date.now() + LEASE_TTL_MS }),
        );
      } catch {
        return fn(); // storage unusable — do not block the work
      }
      if (readLease(key)?.token === token) break;
    }
    await new Promise((resolve) => setTimeout(resolve, LEASE_POLL_MS));
  }
  const heartbeat = setInterval(() => {
    try {
      if (readLease(key)?.token === token) {
        localStorage.setItem(
          key,
          JSON.stringify({ token, expiresAt: Date.now() + LEASE_TTL_MS }),
        );
      }
    } catch {
      // Renewal is best-effort; expiry only risks a steal after TTL.
    }
  }, LEASE_HEARTBEAT_MS);
  try {
    return await fn();
  } finally {
    clearInterval(heartbeat);
    try {
      if (readLease(key)?.token === token) localStorage.removeItem(key);
    } catch {
      // Lease expires on its own.
    }
  }
}

/**
 * Run `fn` holding the origin-wide exclusive lock `name`. Waiters
 * queue (Web Locks) / poll the lease (fallback) — the callback is
 * never dropped, only serialized.
 */
export function withCrossTabLock<T>(
  name: string,
  fn: () => Promise<T>,
): Promise<T> {
  const locks = lockManager();
  if (locks) {
    return locks.request(name, { mode: 'exclusive' }, fn);
  }
  return runLocallySerialized(name, () => runWithLease(name, fn));
}
