// Step-Up client (master rollout 2027-01-02): canonical digest must
// match api/_lib/step-up.ts payloadHash byte-for-byte; the server
// also returns payload_hash in the 403 body and that wins.
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}
export async function payloadDigest(action: string, payload: unknown): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(`${action}:${canonicalJson(payload)}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export interface StepUpRequest { action: string; payloadHash: string }
export const STEP_UP_EVENT = 'sketch:step-up-required';
let pending: ((t: string | null) => void) | null = null;
export function requestStepUpToken(req: StepUpRequest): Promise<string | null> {
  if (pending) return Promise.resolve(null);
  return new Promise((resolve) => {
    pending = resolve;
    window.dispatchEvent(new CustomEvent(STEP_UP_EVENT, { detail: req }));
    setTimeout(() => { if (pending === resolve) { pending = null; resolve(null); } }, 5 * 60 * 1000);
  });
}
export function resolveStepUpToken(token: string | null): void {
  const p = pending; pending = null; p?.(token);
}
