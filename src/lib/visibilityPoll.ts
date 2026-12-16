// MODULE3 Pass B (MT-5): visibility-aware polling.
//
// Bare setInterval polls (support inbox/widget, admin badge/orders,
// countdown tickers) kept firing in hidden tabs — N open tabs meant
// N× the request load for data nobody was looking at, and a stale
// countdown on return. This poller:
//   * skips ticks while document.visibilityState is not 'visible',
//   * fires immediately when the tab becomes visible again (and on
//     window focus), so returning users see fresh data at once,
//   * never overlaps: a slow tick suppresses the next one instead
//     of stacking requests.
// Returns a stop function for effect cleanup.

export interface VisibilityPollOptions {
  /** Fire once immediately on start (default true). */
  immediate?: boolean;
}

export function startVisibilityPoll(
  tick: () => void | Promise<void>,
  intervalMs: number,
  options: VisibilityPollOptions = {},
): () => void {
  let stopped = false;
  let inFlight = false;

  const run = () => {
    if (stopped || inFlight) return;
    if (
      typeof document !== 'undefined' &&
      document.visibilityState !== 'visible'
    ) {
      return;
    }
    inFlight = true;
    try {
      const result = tick();
      if (result && typeof result.then === 'function') {
        void result.then(
          () => { inFlight = false; },
          () => { inFlight = false; },
        );
      } else {
        inFlight = false;
      }
    } catch {
      inFlight = false;
    }
  };

  if (options.immediate !== false) run();
  const timer =
    typeof window !== 'undefined'
      ? window.setInterval(run, intervalMs)
      : undefined;
  const onVisible = () => {
    if (document.visibilityState === 'visible') run();
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisible);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', onVisible);
  }

  return () => {
    stopped = true;
    if (timer !== undefined) window.clearInterval(timer);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisible);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', onVisible);
    }
  };
}
