# ATOM-01..12 Security Lockdown — LOCAL only (2026-12-24)
Not pushed, SQL not applied. Gemini: NOT REVIEWED (503, one attempt).
Gates: tsc -b --force + app/api/scripts 0, build 0, entry 88.3/90,
store nbt 208.7 kutla 208.9 /210, catalog 150, verify-security-atomic-12 31/31,
privacy 38/38, dual-commerce 53/53, dist secret greps 0.
SQL order: backup -> dual-commerce-hardening -> prelaunch-veto-lockdown ->
security-atomic-lockdown (LAST) -> push -> live smoke.
Partials: SQL unrun on Postgres (one txn, fail=no change); npm audit registry
403; CSP img-src https: kept; partner cookie 7200s no session-version;
Turnstile absent template-like/notify/telemetry (origin+rate compensating);
create_tenant_order_atomic undefined, legacy saga; www.sketchorder.net not
allowlisted pre-cutover; preview-domain API 403 by design.
