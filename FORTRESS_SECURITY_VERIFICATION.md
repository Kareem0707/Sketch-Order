# Fortress Security Verification — Sketch Order

Module 5+6 audit, 2026-12-16. This file separates what was **verified
by running code** from what still needs a human in an external
dashboard. Nothing below marked UNVERIFIED should be read as done.

## 1. Results at a glance

| Check | Result | Evidence |
|---|---|---|
| Secret scan, working tree | ✅ no high findings | `node scripts/audit-git-secrets.mjs` — 1,175 files scanned; 10 review items, all short word-like values in `research/` fixture/probe files (synthetic) |
| Secret scan, git history | ⚠️ **UNVERIFIED** | This checkout is **not a git repository**, so history was unavailable. Re-run inside a full clone (`git clone --mirror …`) before calling history clean. Scanner self-tested on a throwaway repo: a committed-then-removed key is caught in history |
| `npm audit --omit=dev` | ⚠️ **BLOCKED, not clean** | Registry audit endpoint returned `403 policy_denied` in this sandbox (twice). No CVE list could be obtained; OSV API also unreachable. Must be re-run where the registry is reachable |
| Known-CVE spot check | ✅ react 19.3.1 is the fixed line | CVE-2026-126187 / CVE-2026-130165 (React Server Components) are fixed in 19.3.1; no `react-server-dom-*` package is in the tree at all (client SPA). `vaul@1.1.2` has no known OSV advisories but is **unmaintained** — plan a replacement |
| CORS / preview origins | ✅ fail-closed by design (see §2) | `api/router.ts`, `api/_lib/server.ts` |
| Authenticated IDOR | ✅ static 16/16 · ⚠️ live UNVERIFIED | `node scripts/verify-authenticated-idor.mjs`; no credentials exist in this environment, live probes are env-gated (§4) |
| Backup/restore | ✅ dry-run 14/14 · ⚠️ live restore UNVERIFIED | `node scripts/verify-restore-dryrun.mjs` — real validator, synthetic snapshot, zero prod data touched (§5) |
| Turnstile / Google OAuth / Resend dashboards | ⚠️ **UNVERIFIED** | Checklist in §6 — needs Kareem's accounts |

No application code was changed in this module; only the three
`scripts/verify-*` / `scripts/audit-*` files and this document.
No dependency patch was applied: the only CVE evidence available
says the installed React is already the fixed version, and patching
blind (audit endpoint blocked) would be guessing.

## 2. CORS + preview-origin audit (`api/router.ts`, `server.ts`)

Verified in code:

- Allowlist is exactly `https://sketchorder.vercel.app` +
  `https://www.sketchorder.vercel.app`, matched as exact strings
  (no wildcard, no suffix matching — `evil-sketchorder.vercel.app`
  and `sketchorder.vercel.app.evil.com` do not match).
- `http://localhost` / `127.0.0.1` (any port) is honoured **only**
  when neither `VERCEL_ENV` nor `NODE_ENV` is `production`.
- Disallowed preflight → `403 cross_origin`; allowed preflight →
  `204` with methods `GET, POST, OPTIONS`, headers
  `Content-Type, Authorization, x-admin-session, x-google-credential,
  x-turnstile-token`, `Max-Age: 600`.
- No `Access-Control-Allow-Credentials` — auth rides in headers,
  not cookies, so credentialed cross-origin reads are impossible.
- `Vary: Origin` + `Cache-Control: no-store` on **every** API
  response (allowed, rejected, preflight, 404).
- `isSameOrigin()` (the CSRF guard on mutating handlers) allows
  same-host plus the apex⇄www pair only; a pair origin against a
  foreign `Host`, or any foreign origin, rejects.

Preview-deployment consequences (intended, but know them):

- A Vercel preview (`sketchorder-<hash>-….vercel.app`) calling
  **its own** `/api` works: same host, no CORS grant needed, and
  `isSameOrigin` passes.
- A preview frontend calling the **production** API cross-origin
  is blocked (no CORS grant, preflight 403, `isSameOrigin` 403).
  That is the correct fail-closed behaviour — do not "fix" it by
  allowlisting `*.vercel.app`: anyone can deploy to a
  `*.vercel.app` subdomain, so a wildcard would let any site call
  the API with a victim's headers.
- If a preview must talk to a backend, point it at its own preview
  API with **preview-scoped env vars** (separate Supabase project /
  Turnstile test keys), never production secrets in Preview scope.
- Google sign-in and Turnstile also reject preview hostnames until
  each one is added explicitly (§6) — expect auth/captcha to fail
  on previews; that is not a bug.

## 3. Secret scan — how to finish the history half

```bash
git clone --mirror https://github.com/Kareem0707/Sketch-Order.git /tmp/sketch-mirror
node scripts/audit-git-secrets.mjs /tmp/sketch-mirror   # exit 1 = high finding
```

The scanner never prints values (rule + location + length +
SHA-256 fingerprint only), flags `.env` files in tree/history by
name, decodes JWT payloads so only `service_role` JWTs count
(anon/publishable keys are public by design), and downgrades
word-like values in fixture/probe files to "review".

If history ever returns a high finding: **rotate first** (Supabase
service-role key, `ADMIN_SESSION_SECRET`, Resend/EmailJS keys,
Turnstile secret), then purge history (`git filter-repo`), then
force-push and have every clone re-cloned. Rotation is the fix;
purging without rotating leaves a live secret in every old clone.

## 4. Authenticated IDOR — live runbook (synthetic only)

Static checks pass (identity from `verifyUser()` only, owner check
before order fetch/RPC, forged body email ignored, order code
alone reveals nothing). To verify live, create **throwaway**
accounts/data — never probe a real merchant:

1. Synthetic victim: Google account A → store slug containing
   `test`/`synthetic`/`idor` → one synthetic order (note its
   display id + `SK-` code).
2. Attacker: Google account B (owns nothing).
3. Run:

```bash
IDOR_ALLOW_LIVE=1 \
IDOR_BASE_URL=https://sketchorder.vercel.app \
IDOR_ATTACKER_GOOGLE_CREDENTIAL=<B's GIS ID token> \
IDOR_VICTIM_STORE_SLUG=<synthetic slug> \
IDOR_VICTIM_ORDER_ID=<synthetic order id> \
IDOR_VICTIM_ORDER_CODE=SK-XXXXXX \
IDOR_VICTIM_EMAIL=<A's email> \
node scripts/verify-authenticated-idor.mjs
```

   (`IDOR_ATTACKER_TOKEN=<Supabase bearer>` works instead of the
   Google credential.) The script refuses non-synthetic-looking
   slugs, expects 401/403/404 with no victim data, and if the
   status-change probe ever succeeds it attempts rollback with
   `IDOR_OWNER_TOKEN` + `IDOR_ORIGINAL_STATUS` and fails loudly.
4. Delete the synthetic store/order afterwards.

## 5. Backup/restore — dry run done, live drill still owed

Dry run proves (real `backups.ts` code, synthetic snapshot):
schema/required-key validation, `admin_credentials` +
`admin_session_version` redacted at validate time and dropped at
restore time, generated columns stripped, partial backups labelled
partial, FK-safe restore order, conflict key for every raw table,
and (statically) validate → partial-gate → persisted
`pre_restore` rollback copy → RPC, with RPC refusal aborting
instead of half-applying.

Live drill (do this on a **throwaway Supabase project**, never
prod): point a preview deployment at the throwaway project, seed
one synthetic store/order/support chat, take a backup from the
admin panel, mutate/delete the synthetic rows, restore, and
confirm rows return, security settings are untouched, and the
`pre_restore` entry exists. Record date + result here.

## 6. External dashboard checklist (Kareem's accounts)

### 6.1 Cloudflare Turnstile

Code contract (`api/_lib/turnstile.ts`): no secret = captcha off;
secret set = **fail closed** (missing/invalid/expired/wrong-action/
wrong-hostname all reject). Actions: `admin_login`, `order_submit`,
`order_resend`, `custom_quote`, `support_guest_send`,
`order_track`, `store_checkout`, `abuse_report`.

- [ ] Cloudflare dashboard → Turnstile → Add widget (Managed mode).
- [ ] Hostnames: `sketchorder.vercel.app`,
      `www.sketchorder.vercel.app`, `localhost`. Add a preview
      hostname explicitly only for a preview you are actively
      testing, and remove it after; also add it to
      `TURNSTILE_ALLOWED_HOSTNAMES` (comma-separated) in Vercel.
- [ ] Vercel env (Production): `VITE_TURNSTILE_SITE_KEY` = site key
      (publishable), `TURNSTILE_SECRET_KEY` = secret key
      (**server-only, never `VITE_`-prefixed**). Set the pair
      together and redeploy — secret without site key = every
      enforced form rejects everyone.
- [ ] Roll out safely: first `TURNSTILE_ENFORCE=monitor`
      (verify + log only), watch Vercel logs for
      `[turnstile] … result=fail` on real traffic, then remove the
      var (or set `1`) to enforce all actions. A typo'd value
      fails closed to enforce-all by design.
- [ ] Smoke-test each enforced form once (admin login, checkout,
      support guest send, order track) on the real domain + phone.
- [ ] Rotation: regenerate the secret in Cloudflare, update
      Vercel, redeploy; old secret dies immediately.

### 6.2 Google OAuth (GIS + Supabase Auth)

Server verification (`verifyUser`) checks issuer, expiry,
`email_verified`, and audience — and **fails closed if no client
id is configured**, so `VITE_GOOGLE_CLIENT_ID` (and/or
`GOOGLE_CLIENT_ID`) must be set in Vercel Production.

- [ ] Google Cloud Console → APIs & Services → Credentials → the
      Web OAuth client → Authorized JavaScript origins, exactly:
      `https://sketchorder.vercel.app`,
      `https://www.sketchorder.vercel.app`,
      `http://localhost:5173`.
      Google does **not** support wildcards here — preview origins
      must be added one by one (and removed after), or sign-in
      simply won't work on previews. Never add a domain you don't
      control.
- [ ] Authorized redirect URIs: GIS ID-token flow needs none;
      Supabase Auth (Google provider) needs its callback
      `https://<project-ref>.supabase.co/auth/v1/callback` — copy
      the exact value from Supabase → Authentication → Providers →
      Google, don't type it from memory.
- [ ] OAuth consent screen: app name/logo/support email set;
      if the app is still in "Testing", only listed test users can
      sign in — publish it or add testers deliberately.
- [ ] Supabase → Authentication → URL Configuration: Site URL =
      `https://sketchorder.vercel.app`; Redirect URLs include the
      prod origin and `http://localhost:5173/**`. (Supabase
      supports `*` wildcards here, unlike Google — a preview
      pattern like `https://sketchorder-*-….vercel.app/**` is
      possible, but only add it if preview auth is truly needed.)
- [ ] Confirm the client id in Vercel matches this OAuth client
      (a mismatch = every Google credential rejected, fail-closed).

### 6.3 Resend SPF / DKIM / DMARC

Current state (code): EmailJS from `sketchorder.eg@gmail.com` is
primary; Resend sends only a secondary copy from
`onboarding@resend.dev`, which Resend restricts to the account
owner's own inbox. `sketchorder.vercel.app` is a Vercel subdomain —
**you cannot publish SPF/DKIM/DMARC for it**. A verified Resend
sender requires a domain Kareem owns. (Per `api/_lib/email.ts`:
kasedkarim.com is NOT his domain — never configure it.)

Once a domain is owned:

- [ ] Resend → Domains → Add Domain (use a subdomain for sending,
      e.g. `send.<domain>`, to isolate reputation).
- [ ] At the DNS registrar, add **exactly** the records Resend
      shows: DKIM (`resend._domainkey` TXT/CNAME), SPF (MX + TXT
      `v=spf1 include:amazonses.com ~all` on the sending
      subdomain), and Resend's return-path records. Copy values
      from the dashboard; don't reconstruct them.
- [ ] DMARC at `_dmarc.<domain>`: start
      `v=DMARC1; p=none; rua=mailto:<report inbox>` for 1–2 weeks,
      read the aggregate reports, then tighten to `p=quarantine`,
      finally `p=reject`. Ensure alignment: the `From:` domain
      must match the DKIM/SPF domain.
- [ ] Wait for Resend status **Verified** on DKIM + SPF.
- [ ] Vercel env: `RESEND_FROM=Sketch Order <orders@send.<domain>>`
      (this flips `resendDomainVerified()` and lets Resend reach
      real recipients / act as primary fallback), keep
      `RESEND_API_KEY` server-only, redeploy.
- [ ] Send the admin test email; in the received message check
      `Authentication-Results` shows `spf=pass dkim=pass
      dmarc=pass`, then place a synthetic order and confirm both
      the EmailJS primary and Resend copy arrive.
- [ ] Re-check DNS after any registrar/nameserver change; a
      dropped DKIM record silently breaks deliverability.

### 6.4 Vercel / Supabase hygiene (same sitting)

- [ ] Vercel env scopes: production secrets only in Production;
      Preview gets separate/test values (Supabase, Turnstile) or
      nothing. No secret ever under a `VITE_` name except the
      publishable set (Google client id, Supabase URL + anon key,
      EmailJS public key, Turnstile site key).
- [ ] Supabase: confirm RLS enabled on every public table
      (Table Editor shows the RLS badge), service-role key exists
      only in Vercel server env, and auth redirect URLs match §6.2.
- [ ] Re-run `npm audit --omit=dev` somewhere the registry audit
      endpoint is reachable; record the result + date here.

## 7. Sign-off

| Item | Done by | Date | Evidence |
|---|---|---|---|
| Git-history secret scan (§3) | | | |
| `npm audit --omit=dev` re-run (§6.4) | | | |
| Live IDOR probes, synthetic (§4) | | | |
| Live restore drill, throwaway project (§5) | | | |
| Turnstile keys + enforce (§6.1) | | | |
| Google OAuth origins (§6.2) | | | |
| Resend domain SPF/DKIM/DMARC (§6.3) | | | |

## Fortress implementation (local, not pushed, SQL not applied)
- Turnstile lazy widget + server verify wired 8/8 routes, fail-closed when secret set, monitor rollout flag, CSP already present, admin security card.
- Payment allowlist client+server, verified host pill.
- Kill switch, abuse reports, terms page+checkbox, cron maintenance dryRun/cap200/prune, vercel cron 0 3 * * *.
- SQL final-fortress-hardening.sql additive NOTIFY; realtime drops 24 sensitive tables (website_orders/admin_orders/tenant_stores/support_messages kept RLS-gated, documented).
- Gates: typecheck strict app/api/scripts PASS, build PASS, catalog PASS.
- Env needed: VITE_TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY, CRON_SECRET (+ optional TURNSTILE_ENFORCE=monitor first).
