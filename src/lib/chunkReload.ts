// PWA-01 (Pass A, 2026-12-16) — deploy chunk-load recovery.
//
// A tab left open across a deploy holds old hashed chunk names; the
// first lazy import after the deploy 404s (vite:preloadError /
// "Failed to fetch dynamically imported module") and, with no error
// boundary, React unmounted to a white screen. Recovery is ONE
// guarded reload per cooldown window: the fresh HTML references the
// new hashes (and public/sw.js now keeps the previous asset cache,
// so in-flight old chunks usually resolve without any reload).
// The guard lives in sessionStorage so a genuinely broken deploy
// cannot reload-loop — the second failure surfaces the boundary UI.

const RELOAD_KEY = 'sketch_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 30_000;

const CHUNK_ERROR_RE =
  /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|chunkloaderror|loading chunk .* failed|failed to load module script/i;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : String(error);
  return name === 'ChunkLoadError' || CHUNK_ERROR_RE.test(message);
}

/**
 * Reload once to pick up the new deploy. Returns false (no reload)
 * when a chunk reload already happened inside the cooldown — the
 * caller then shows fallback UI instead of looping.
 */
export function reloadOnceForChunkError(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Number.isFinite(last) && last > 0 && Date.now() - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // sessionStorage unavailable (private mode): still reload once —
    // a white screen is worse; the boundary UI is the backstop.
  }
  window.location.reload();
  return true;
}

/** Manual retry from the boundary UI: always allowed. */
export function forceChunkReload(): void {
  try {
    sessionStorage.removeItem(RELOAD_KEY);
  } catch {
    // ignore
  }
  window.location.reload();
}

/**
 * vite:preloadError fires when a preloaded/lazy chunk fails (the
 * classic post-deploy 404). preventDefault stops Vite rethrowing it
 * as an unhandled rejection; the guarded reload fetches fresh HTML.
 * Registered once from main.tsx before first render.
 */
export function installPreloadErrorRecovery(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    reloadOnceForChunkError();
  });
}
