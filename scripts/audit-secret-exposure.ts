// Post-build secret-leak guard (Part 3). Scans src/ + dist/ for
// server-only secret names/values shapes. Exit 1 on any hit.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const FORBIDDEN = [
  'SUPABASE_SERVICE_ROLE_KEY', 'TURNSTILE_SECRET_KEY', 'ADMIN_SESSION_SECRET',
  'ADMIN_API_SECRET', 'STEP_UP_PEPPER', 'DEVICE_PEPPER', 'FREEZE_TOKEN_PEPPER',
  'SESSION_BINDING_PEPPER', 'TOTP_ENCRYPTION_KEY', 'MERCHANT_SESSION_SECRET',
  'SECURITY_ALERT_WEBHOOK_SECRET', 'CRON_SECRET', 'RESEND_API_KEY',
  'UPSTASH_REDIS_REST_TOKEN', 'BEGIN RSA PRIVATE KEY', 'BEGIN OPENSSH PRIVATE KEY',
];
const SECRET_VALUE = /\b(sk_live_|rk_live_|whsec_|service_role["']?\s*[:=]\s*["']eyJ)/;

export function scanText(name: string, text: string): string[] {
  const hits: string[] = [];
  // Env var NAMES in admin checklists are not leaks; a name with
  // an assigned literal value is. VITE_-prefixed names always hit.
  for (const needle of FORBIDDEN) {
    const assigned = new RegExp(needle + String.raw`\s*[:=]\s*["'][^"']{8,}["']`);
    if (assigned.test(text) || text.includes('VITE_' + needle)) hits.push(`${name}: ${needle}`);
  }
  if (SECRET_VALUE.test(text)) hits.push(`${name}: secret-value-shape`);
  for (const m of text.matchAll(/VITE_([A-Z0-9_]+)/g)) {
    if (/SECRET|PEPPER|SERVICE_ROLE|PRIVATE|TOKEN(?!_SITE)/.test(m[1] ?? '')) {
      hits.push(`${name}: VITE_${m[1]}`);
    }
  }
  return hits;
}

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs|html|json|css)$/.test(entry)) out.push(p);
  }
  return out;
}

const isMain = process.env.SECRET_AUDIT_MAIN === '1';
if (isMain) {
  const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['src', 'dist'];
  const hits = roots.flatMap((r) => walk(r)).flatMap((f) => scanText(f, readFileSync(f, 'utf8')));
  if (hits.length) { console.error('SECRET EXPOSURE:\n' + hits.join('\n')); process.exit(1); }
  console.log(`secret-exposure audit PASS (${roots.join(', ')})`);
}
