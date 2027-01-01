# Blast Radius Part 2 — implemented slice (2027-01-02)

## Pre-flight integration map (real code)
- Part 1 reality: no TOTP, no email OTP, no refresh tokens, no
  auth_sessions table. Admin = HMAC cookie 4h + live session_version
  (instant revoke-all on logout/password change), auth_method
  password/google_gate/google_sso. Partner = 2h HMAC cookie.
- High-risk endpoints found: POST admin/coupons payout (records
  partner commission payout), coupons upsert (payout destination
  method/number + PIN generate/clear), admin/data rpc
  restore_backup_snapshot, admin/change-password (already current
  re-auth + Turnstile + HIBP), admin/data bulk select (admin panel
  itself loads tables; CSV export is client-side from loaded data,
  so a server export gate cannot distinguish panel load vs export).
- Merchant payment settings save via tenant store persistence
  (owner Google identity); no merchant payout/withdrawal endpoint,
  no team/admin management, no API keys/webhooks, no primary-email
  change flow exists. Those registry items are N/A today.
- Email transport: EmailJS primary + Resend owner copy
  (api/_lib/email.ts). No Redis guarantee; rate limits already
  durable via Upstash/Postgres.

## Implemented
1. `api/_lib/step-up.ts` — critical-action registry, canonical JSON
   + SHA-256 payload hash, freshness verdict: explicit admin-gate
   login (password/google_gate) within 30 min only; google_sso
   bridge and legacy no-method tokens rejected; 403
   STEP_UP_REQUIRED with Arabic re-login instruction.
2. Wired: partner payout recording, payout-destination change,
   PIN generate/clear, backup restore RPC. A stolen cookie older
   than 30 min (or silently SSO-minted) cannot do these.
3. `api/_lib/security-alert.ts` — audit row + email (admin
   notification + owner copy) on PAYOUT_RECORDED,
   PAYOUT_DESTINATION_CHANGED (masked ****last4),
   BACKUP_RESTORE_EXECUTED, STEP_UP_REJECTED. Failure caught,
   secret-free log, never blocks the operation result.
4. `supabase/blast-radius-step-up.sql` — additive tables for atomic
   step_up_tokens / emergency_action_tokens / user_known_devices,
   RLS on, anon/authenticated revoked. NOT applied.
5. `.env.example` — STEP_UP_PEPPER, DEVICE_PEPPER,
   PAYOUT_CHANGE_HOLD_HOURS, SECURITY_ALERT_WEBHOOK_URL (future).

## Tests
`scripts/verify-blast-radius.ts` 11/11 PASS (fresh/stale/sso/legacy/
future, canonical stability, payload+action hash separation, 403
body, masking). Gates tsc -b --force, app, api, scripts, build PASS.
Gemini pre-push review: 503 — NOT reviewed.

## Partial / blockers (explicit)
- Atomic single-use step-up tokens, emergency freeze GET/POST,
  known-device new-login alerts, session list/revoke-one: need the
  SQL above applied by Kareem in project lztlwvpkenouovafsvzq +
  STEP_UP_PEPPER/DEVICE_PEPPER env + UI. Not faked in memory.
- Payout cooling-off 24h: no withdrawal execution endpoint exists
  (payout is admin-recorded after manual transfer); holding the
  record would corrupt accounting. Needs Kareem decision.
- Bulk export step-up/rate-limit: export is client-side CSV;
  gating admin/data select would break the panel. Needs a real
  server export endpoint first.
- Instant revocation already exists for admin (session_version);
  partner cookie still lives up to 2h after PIN rotation (Part 1 gap).
