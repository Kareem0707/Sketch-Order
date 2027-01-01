# Auth Hardening — Phase 0 Map + Implemented Slice (2027-01-01)

## Phase 0: Pre-Flight Architecture Map (from code, not memory)

- **Stack/runtime:** Vite + React 19 SPA; single Vercel serverless router
  (`api/router.ts`, Hobby 12-function cap); Node crypto only, no auth
  library. DB: Supabase Postgres (service-role REST from server only).
  Cache/rate-limit store: Upstash Redis REST if configured, else Postgres
  RPC `check_api_rate_limit` (`api_rate_limits`), else in-process floor.
- **No public password registration / login / forgot-password exists.**
  Merchant + customer identity is Google ID token (RS256/JWKS, audience,
  `email_verified`, exp/iat — `verifyGoogleIdToken` in `api/_lib/server.ts`)
  and/or Supabase Google session. Inventing password registration would
  add attack surface, so it was NOT built.
- **Real credential surfaces (only three):**
  1. Admin gate `POST /api/admin/login` — Google owner token OR
     email+password vs cloud scrypt hash (`admin_settings.admin_credentials`,
     N=16384 r=8 p=1, timingSafeEqual, dummy-hash timing parity, generic
     401, progressive delay 500/1000/2000ms, dual durable attempt buckets
     5/15min IP+global STRICT fail-closed 503, failure lockout 10/15min,
     audit rows, Turnstile `admin_login` before credential work).
     Owner email server-env only; non-owner indistinguishable.
  2. Admin password change `POST /api/admin/change-password` — live admin
     cookie + current-password re-auth + Turnstile + strict throttle;
     policy ≥16 chars, ≤72 bytes, ≥3 classes; writes cloud hash with
     readback, syncs Supabase Auth, bumps `session_version` (revokes all
     admin cookies), audit. **This is the only user-chosen-password
     surface** → the only place HIBP/policy belong.
  3. Partner PIN `POST /api/partner/pin-login` — agreed partner email +
     server-generated 8-digit PIN (scrypt hash, shown once at admin
     upsert), Turnstile `partner_pin_login`, generic 401, dummy scrypt.
     Coupon code alone never signs in. Google path: verified token whose
     canonical email matches an active coupon's `partner_email`.
- **Sessions:** no refresh tokens anywhere. Admin: HMAC-SHA256 cookie
  `sketch_admin_session`, HttpOnly, Secure, SameSite=Strict, Path=/api,
  4h absolute, claims {sub, session_version, iat, exp}, version checked
  live per call (instant revocation). Partner: same pattern, 2h,
  domain-separated signing input, email claim required. No token in JSON
  or localStorage. Stolen-cookie replay window is bounded by TTL +
  version bump (admin); there is no per-session jti registry (see gaps).
- **Multi-tenancy:** merchant stores are paths (`/store/<slug>`), not
  subdomains. Cookies carry no `Domain` attribute (host-only), so
  subdomain cookie-tossing has no subdomain to toss from today.
  `__Host-` prefix would require Path=/ (widening where the cookie is
  sent from /api to everywhere) — deliberately not adopted; revisit at
  the sketchorder.net cutover if store subdomains ever ship.
- **Proxy/IP trust:** Vercel edge. Only `x-vercel-forwarded-for` first hop
  is trusted in production (`trustedClientIp`/`clientIp`); plain
  `x-forwarded-for`/`x-real-ip` are ignored in prod. Turnstile siteverify
  passes that IP as `remoteip`.
- **Turnstile:** ENFORCED for every action (the old monitor mode is gone
  from code): missing secret fails closed in prod/unknown env; checks
  success + exact action + hostname allowlist + challenge_ts ≤300s;
  verified before DB lookup/password hashing on credential endpoints.
- **CSRF:** SameSite=Strict cookies + `isSameOrigin` (state-changing
  requests require allowlisted Origin/Referer over https).
- **Headers:** CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy,
  HSTS in `vercel.json`.

## Implemented in this slice (2027-01-01)

1. **HIBP breached-password rejection** (`api/_lib/breached-password.ts`),
   wired into admin change-password AFTER session+Turnstile+current
   re-auth (never an unauthenticated oracle): SHA-1 prefix-5 k-anonymity,
   `Add-Padding: true`, COUNT=0 padding ignored, 2000ms timeout,
   constant-time suffix compare, Arabic 400 `password_breached`.
   `HIBP_FAIL_MODE=strict` rejects on HIBP outage; default
   `degraded_log` allows with a structured secret-free warning (owner is
   already authenticated; outage must not block rotation).
2. **NFKC normalization** in admin password validate/hash/verify (spaces
   never stripped), with one-time legacy raw-form verify fallback so
   pre-NFKC hashes cannot lock the owner out; next change re-hashes
   normalized. Partner PINs are digits (NFKC no-op).
3. **Partner PIN login hardened to admin parity:** STRICT durable dual
   buckets (IP+identity 5/15min) failing closed 503 when no durable
   store answers (was: public-endpoint memory floor); every failure
   path — malformed PIN, unknown email, unreadable rows, wrong PIN —
   pays scrypt (dummy where needed) + fixed 500ms delay + identical
   generic 401; audit warn line carries only SHA-256 email/IP hashes,
   never the PIN.
4. **Adversarial unit checks** `scripts/verify-auth-hardening.ts`
   (mocked fetch, no network): breached rejected, only prefix sent,
   Add-Padding sent, padding ignored, both fail modes, NFKC
   composed/decomposed equivalence, wrong/malformed/oversized rejected.
   12/12 PASS locally.

## Gaps vs the full spec — honest status, with blockers

- **TOTP 2FA / backup codes / mfa_pending:** NOT implemented. Admin
  Google path inherits Google's MFA; admin password path is single
  factor + Turnstile + lockout. Real TOTP needs: SQL table (encrypted
  secret, last_used_step, backup-code hashes), `TOTP_ENCRYPTION_KEY`
  env (32-byte, set by Kareem in Vercel), and an enrollment UX Kareem
  completes himself — shipping it half-wired risks locking the only
  admin out. Decision + env + SQL run are Kareem's; design above is
  ready to build on his word.
- **Email OTP:** NOT built — no registration/forgot flow exists to
  protect; adding passwordless email login would create a new auth
  surface weaker than Google. Revisit only if a real need appears.
- **Refresh-token rotation/reuse detection:** N/A — no refresh tokens;
  short absolute HMAC sessions + live version revocation instead.
  Per-session jti registry + anomaly detection (impossible travel,
  UA/IP binding) needs a sessions table (SQL) and a fail-closed
  decision if the table is unreadable; not safe to fake in memory on
  serverless.
- **Argon2id:** scrypt N=16384,r=8,p=1 (OWASP-accepted alternative,
  Node built-in, zero new dependency) already in place for admin
  password + partner PIN.
- **Admin global attempt bucket (5/15min):** deliberate anti-stuffing
  for a single-account gate; trade-off is an attacker can force 15-min
  lockout windows (Google path is in the same bucket). Flagged for
  Kareem's call, not silently changed.
- **Partner session revocation:** no version bump equivalent; PIN
  rotation does not kill live 2h partner cookies. Needs a per-partner
  session-version column (SQL) to do honestly.
- **Audit:** admin login/change audited in DB; partner PIN failures now
  log hashed identifiers (no DB table for partner auth events yet).

## Env/SQL needs

- Optional: `HIBP_FAIL_MODE=strict` in Vercel if Kareem wants
  fail-closed on HIBP outage (default degraded_log needs nothing).
- No SQL required for this slice. TOTP/session-registry/partner
  revocation each need their own additive SQL + Kareem's run.

## Gemini pre-push review (2027-01-01, gemini-3.8-flash high)

Verdict FAIL with 5 findings; disposition:
1. Rate-limit `.result` deref before ok check — NOT a defect here:
   `StrictRateLimitResult` always carries `result` (typed, both arms).
2. Turnstile action mismatch — NOT a defect: frontend mints
   `partner_pin_login` (PartnerDashboardPage), union includes it;
   stale comment removed.
3. HIBP missing User-Agent — REAL, fixed (`SketchOrder-HIBP-Check`).
4. Identity bucket before Turnstile = partner lockout DoS — REAL,
   fixed: IP bucket first, identity bucket only after Turnstile.
5. Canonical-email ILIKE misses dotted stored Gmail — REAL
   (pre-existing), fixed: query raw + canonical spellings, merge,
   canonical-compare in code.
