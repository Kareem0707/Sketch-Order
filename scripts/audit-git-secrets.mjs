// @ts-nocheck
// Module 5/6 — secret scan of the git history (when this checkout
// is a repo) AND the working tree. Values are NEVER printed: a
// finding carries rule + location + value length + a short SHA-256
// fingerprint (enough to dedupe/rotate-check, useless to replay).
//
// Run:  node scripts/audit-git-secrets.mjs [--json] [rootDir]
// Exit: 1 when a high-severity finding exists, 0 otherwise.
//       (A missing git repo is reported, not an error: history is
//       then UNAVAILABLE and only the tree was scanned — run this
//       again inside a real clone before trusting a clean result.)
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const root = resolve(args.find((a) => !a.startsWith('--')) ?? process.cwd());
const SELF = 'scripts/audit-git-secrets.mjs'; // contains the patterns
const MAX_FILE_BYTES = 2_000_000;
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.vercel', 'coverage']);
const BINARY_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.zip',
  '.gz', '.woff', '.woff2', '.ttf', '.mp4', '.webm', '.lockb',
]);

const fingerprint = (v) =>
  createHash('sha256').update(v).digest('hex').slice(0, 10);

/** Placeholder / non-secret values that must not false-positive. */
function isPlaceholder(v, provider = false) {
  const s = v.trim().replace(/^['"`]|['"`]$/g, '');
  if (s.length < 12) return true;
  if (/example|placeholder|redacted|changeme/i.test(s)) return true;
  // Provider-shaped values are high-confidence: the looser
  // identifier/word filters below must never swallow one.
  if (provider) return /^(.)\1+$/.test(s);
  return /^(<.*>|\$\{.*\}|process\.env|import\.meta|your[-_ ]|xxx+|test[-_ ]?|fake[-_ ]?|dummy|sample|TODO|undefined|null|true|false)/i.test(s)
    || /^[a-z_]+$/i.test(s) // a bare identifier / env-var name
    || /^(.)\1+$/.test(s);
}

// High-confidence provider shapes. Group 1 = the secret value.
const PROVIDER_RULES = [
  ['private-key-block', /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g],
  ['supabase-secret-key', /\b(sb_secret_[A-Za-z0-9_-]{16,})/g],
  ['resend-api-key', /\b(re_[A-Za-z0-9_]{20,})/g],
  ['github-token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g],
  ['aws-access-key', /\b(AKIA[0-9A-Z]{16})\b/g],
  ['slack-token', /\b(xox[baprs]-[A-Za-z0-9-]{10,})/g],
  ['google-api-key', /\b(AIza[0-9A-Za-z_-]{30,})/g],
  ['openai-style-key', /\b(sk-(?:proj-)?[A-Za-z0-9_-]{24,})/g],
  ['stripe-secret-key', /\b([sr]k_(?:live|test)_[A-Za-z0-9]{16,})/g],
  ['jwt', /\b(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g],
];
// Generic NAME = value for secret-shaped names (quoted or bare).
const GENERIC_RE =
  /\b([A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE_KEY|SERVICE_ROLE|API_KEY|ACCESS_KEY)[A-Z0-9_]*)\s*[:=]\s*['"`]([^'"`\s]{12,})['"`]/g;
const GENERIC_ENV_RE =
  /^([A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PRIVATE_KEY|SERVICE_ROLE|API_KEY)[A-Z0-9_]*)=(\S{12,})$/gm;

/** Decode a JWT payload role without ever printing the token. */
function jwtRole(token) {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
    );
    return typeof payload.role === 'string' ? payload.role : '';
  } catch {
    return '';
  }
}

const findings = [];
function scanText(text, where) {
  for (const [rule, re] of PROVIDER_RULES) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const value = m[1] ?? m[0];
      if (isPlaceholder(value, true)) continue;
      // A Supabase anon/publishable JWT is public by design (RLS is
      // the guard); only a service_role JWT is a leaked secret.
      if (rule === 'jwt' && jwtRole(value) !== 'service_role') continue;
      const line = text.slice(0, m.index).split('\n').length;
      findings.push({
        severity: 'high', rule, where: `${where}:${line}`,
        length: value.length, fingerprint: fingerprint(value),
      });
    }
  }
  for (const re of [GENERIC_RE, GENERIC_ENV_RE]) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const [, name, value] = m;
      if (isPlaceholder(value)) continue;
      // Public-by-design names never count as secrets.
      if (/PUBLISHABLE|ANON|PUBLIC|SITE_KEY/.test(name)) continue;
      // A *_PREFIX / *_NAME / *_HEADER constant is a label, not a value.
      if (/_(PREFIX|NAME|HEADER|ENV|KEY_NAME)$/.test(name)) continue;
      const line = text.slice(0, m.index).split('\n').length;
      // Word-like values inside fixture/probe/test files are almost
      // certainly synthetic; still listed, but as review, not high.
      // Provider-shaped rules above stay high everywhere.
      const synthetic = /(fixture|probe|test|mock)/i.test(where)
        && /^[a-z0-9]+([-_][a-z0-9]+)+$/i.test(value);
      findings.push({
        severity: synthetic ? 'review-likely-synthetic' : 'high',
        rule: `generic-assignment:${name}`,
        where: `${where}:${line}`,
        length: value.length, fingerprint: fingerprint(value),
      });
    }
  }
}

// --- working tree ---------------------------------------------------
let filesScanned = 0;
let filesSkipped = 0;
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name));
      continue;
    }
    if (!entry.isFile()) continue;
    const full = join(dir, entry.name);
    const rel = relative(root, full);
    if (rel === SELF) continue;
    // A real .env in the tree is a finding by name alone.
    if (/^\.env($|\.)/.test(entry.name) && entry.name !== '.env.example') {
      findings.push({
        severity: 'high', rule: 'env-file-in-tree', where: rel,
        length: 0, fingerprint: '-',
      });
    }
    if (BINARY_EXT.has(extname(entry.name).toLowerCase())
      || statSync(full).size > MAX_FILE_BYTES) {
      filesSkipped += 1;
      continue;
    }
    const buf = readFileSync(full);
    if (buf.includes(0)) { filesSkipped += 1; continue; }
    filesScanned += 1;
    scanText(buf.toString('utf8'), rel);
  }
}
walk(root);

// --- git history ------------------------------------------------------
let history = 'unavailable (not a git repository — tree scan only)';
let commitsScanned = 0;
function gitOk(argv) {
  try {
    return execFileSync('git', argv, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}
if (gitOk(['rev-parse', '--is-inside-work-tree']) === 'true') {
  commitsScanned = Number(gitOk(['rev-list', '--all', '--count']) ?? 0);
  history = `scanned (${commitsScanned} commits, all refs)`;
  // Sensitive filenames anywhere in history, even if since deleted.
  const objects = gitOk(['rev-list', '--all', '--objects']) ?? '';
  for (const line of objects.split('\n')) {
    const path = line.slice(41).trim();
    if (path && /(^|\/)\.env($|\.)/.test(path) && basename(path) !== '.env.example') {
      findings.push({
        severity: 'high', rule: 'env-file-in-history', where: path,
        length: 0, fingerprint: '-',
      });
    }
  }
  // Added lines of every commit diff, streamed (never stored whole).
  await new Promise((resolvePromise) => {
    const child = spawn(
      'git',
      ['log', '--all', '-p', '-U0', '--no-color', '--diff-filter=AM'],
      { cwd: root },
    );
    let buf = '';
    let commit = '?';
    let file = '?';
    const handle = (line) => {
      if (line.startsWith('commit ')) commit = line.slice(7, 15);
      else if (line.startsWith('+++ b/')) file = line.slice(6);
      else if (line.startsWith('+') && !line.startsWith('+++') && file !== SELF) {
        scanText(line.slice(1), `history@${commit}:${file}`);
      }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buf += chunk;
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      lines.forEach(handle);
    });
    child.on('error', () => resolvePromise());
    child.on('close', () => { if (buf) handle(buf); resolvePromise(); });
  });
}

// Dedupe identical rule+location+fingerprint.
const seen = new Set();
const unique = findings.filter((f) => {
  const k = `${f.rule}|${f.where}|${f.fingerprint}`;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});

const report = {
  root, history, commitsScanned, filesScanned, filesSkipped,
  findings: unique,
  verdict: unique.some((f) => f.severity === 'high')
    ? 'FAIL — rotate every high finding, then purge history'
    : unique.length
      ? 'no high findings; review-likely-synthetic items listed above'
      : 'no secrets found in scanned scope',
};
if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`root:            ${root}`);
  console.log(`git history:     ${history}`);
  console.log(`tree files:      ${filesScanned} scanned, ${filesSkipped} skipped (binary/oversized)`);
  console.log(`findings:        ${unique.length} (values redacted)`);
  for (const f of unique) {
    console.log(`  [${f.severity}] ${f.rule} at ${f.where} (len=${f.length} sha256:${f.fingerprint})`);
  }
  console.log(`verdict:         ${report.verdict}`);
  if (commitsScanned === 0) {
    console.log('NOTE: history was NOT scanned. Re-run inside a full clone');
    console.log('      (git clone --mirror) before calling history clean.');
  }
}
process.exit(unique.some((f) => f.severity === 'high') ? 1 : 0);
