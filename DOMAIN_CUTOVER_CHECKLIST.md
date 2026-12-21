# Domain cutover checklist — sketchorder.vercel.app → sketchorder.net

**Status: NOT ACTIVE.** Nothing in this file has been applied. The site
still lives on `https://sketchorder.vercel.app`, `SITE_URL` /
`VITE_SITE_URL` are unset (code defaults to the Vercel origin), and no
redirect rule exists in `vercel.json`. Run this checklist only when
Kareem decides to cut over, in order, in one sitting.

`sketchorder.store` is **not** Kareem's domain — never point anything
at it. The target apex is `sketchorder.net` (+ `www.sketchorder.net`).

How the code is ready (Stage 3 M3):

- One origin source of truth per side: `src/config/siteUrl.ts`
  (`VITE_SITE_URL`, client) and `api/_lib/siteUrl.ts` (`SITE_URL`,
  server). Both default to `https://sketchorder.vercel.app`.
- All share/copy/email/invoice links are clean paths built from that
  origin (`/store/<slug>`, `/portal/<slug>`, `/track?q=…`,
  `/secret-admin?tab=…`). Legacy hash links (`/#/store/<slug>`,
  `#secret-admin?tab=orders&order=…`) canonicalize client-side via
  `replaceState`, params preserved — old emails/bookmarks keep working
  on whichever host serves them.
- `/sitemap.xml` and `/robots.txt` are dynamic (api/router) and follow
  `SITE_URL`; canonical/hreflang/og/JSON-LD in `index.html` are stamped
  from `VITE_SITE_URL` at build time.
- Host allowlists (same-origin guard, CORS, Turnstile hostname, AI
  link guardrails) already cover the configured host, the Vercel pair
  and the `sketchorder.net` pair, so the flip does not lock anyone out
  mid-transition.

---

## 1. DNS + Vercel domain attach (before any env flip)

- [ ] In the Vercel project → Settings → Domains, add
      `sketchorder.net` and `www.sketchorder.net`.
- [ ] At the registrar, set exactly the DNS records Vercel shows for
      each (apex `A`/`ALIAS` and `www` `CNAME` values are
      project-specific — copy them from the dashboard, do not reuse
      values from memory or from another project).
- [ ] Wait until Vercel shows both domains **Valid Configuration**
      and certificates issued. Do not proceed on "pending".
- [ ] Smoke both hosts while `SITE_URL` is still unset:
      `https://sketchorder.net/` and `https://www.sketchorder.net/`
      load the site (canonical tags will still say the Vercel origin
      at this point — that is expected until step 3).

## 2. Third-party allowlists (before the env flip)

### Cloudflare Turnstile — already done, verify only

- [x] Widget hostnames already include `sketchorder.vercel.app`,
      `www.sketchorder.vercel.app`, `sketchorder.net`,
      `www.sketchorder.net` (verified 2026-12-21, Managed mode).
- [ ] Re-open the widget in Cloudflare and confirm all four hostnames
      are still listed. No key rotation needed for the cutover.
- [ ] Server hostname check (`api/_lib/turnstile.ts`) already accepts
      all four via `knownSiteHosts()` — no code change.

### Google OAuth (GIS sign-in + Supabase Google provider)

- [ ] Google Cloud Console → APIs & Services → Credentials → the Web
      OAuth client used by Sketch Order → **Authorized JavaScript
      origins**: add `https://sketchorder.net` and
      `https://www.sketchorder.net` (keep the Vercel origins during
      transition).
- [ ] **Authorized redirect URIs**: the Supabase callback
      (`https://<project-ref>.supabase.co/auth/v1/callback`) does not
      change. If any direct GIS redirect URI points at the site
      origin, add the `.net` twin of each existing Vercel entry.
- [ ] Note: GIS origin changes can take minutes to propagate; test
      sign-in on the `.net` host before flipping env (step 3).

### Supabase Auth

- [ ] Supabase dashboard → Authentication → URL Configuration:
  - **Site URL**: change to `https://sketchorder.net` (do this in
    step 3, together with the env flip — password-recovery and
    OAuth emails use it).
  - **Redirect URLs**: add `https://sketchorder.net/**` and
    `https://www.sketchorder.net/**`; keep the Vercel entries during
    transition. The portal account-switch flow redirects to
    `<origin><pathname>` and the merchant Google sign-in may carry
    `?portal=<slug>` — the `/**` wildcard covers both.
- [ ] Confirm the recovery-email link lands on the `.net` host and
      the `#access_token=…&type=recovery` hash still opens the reset
      form (canonicalizer deliberately never touches auth hashes).

### Resend / EmailJS

- [ ] Resend: if/when a sending domain is verified, verify
      `sketchorder.net` in Resend (SPF/DKIM DNS records it shows)
      before changing any `From` address. Until then the current
      sender keeps working — email **links** follow `SITE_URL`
      automatically, the sender identity does not need the flip.
- [ ] EmailJS (`sketchorder.eg@gmail.com` templates): template
      variables `order_link` / `portal_link` already receive clean
      `SITE_URL` URLs from code — no template edit needed. Check no
      template body hardcodes the Vercel host as text.

## 3. Env flip (the actual cutover moment)

- [ ] Vercel project → Settings → Environment Variables (Production):
  - `SITE_URL` = `https://sketchorder.net`
  - `VITE_SITE_URL` = `https://sketchorder.net`
- [ ] Supabase Auth **Site URL** → `https://sketchorder.net`
      (from step 2).
- [ ] Recompute the JSON-LD CSP hash: the inline
      `application/ld+json` block in `index.html` contains the site
      URL, so its `sha256-…` in `vercel.json` (`script-src`) changes
      when the origin flips. Build once with the new env, hash the
      exact script body in `dist/index.html`
      (`sha256-<base64 of sha256(body)>`), and update `vercel.json`
      in the same deploy. (Until cutover the hash matches the
      Vercel-origin body — verified Stage 3.)
- [ ] Redeploy production (env changes do not apply to the running
      deployment). Confirm the deployment succeeds before touching
      redirects.

## 4. Redirect rule — add ONLY after steps 1–3 verify green

This rule is **inactive**: it is not in `vercel.json` today. Add it
verbatim (as a top-level `redirects` array) only once
`https://sketchorder.net` serves the site with correct canonicals,
so every old Vercel-host link (emails, bookmarks, shared store links)
lands on the same clean path on the new apex:

```json
{
  "redirects": [
    {
      "source": "/(.*)",
      "has": [{ "type": "host", "value": "sketchorder.vercel.app" }],
      "destination": "https://sketchorder.net/$1",
      "permanent": true
    },
    {
      "source": "/(.*)",
      "has": [{ "type": "host", "value": "www.sketchorder.vercel.app" }],
      "destination": "https://sketchorder.net/$1",
      "permanent": true
    },
    {
      "source": "/(.*)",
      "has": [{ "type": "host", "value": "www.sketchorder.net" }],
      "destination": "https://sketchorder.net/$1",
      "permanent": true
    }
  ]
}
```

Notes:

- `permanent: true` = 308. Hash fragments never reach the server, so
  `sketchorder.vercel.app/#/store/nbt` redirects to
  `sketchorder.net/` with the fragment preserved by the browser
  (`/#/store/nbt`), and the client canonicalizer then rewrites it to
  `/store/nbt`. Old links survive end-to-end.
- Query strings are preserved by Vercel redirects automatically
  (`?lang=en`, `?preview=1`, `?tab=orders&order=…`).
- Do **not** add a host redirect for `sketchorder.store` (not ours).
- After adding: validate `vercel.json` is still valid JSON, deploy,
  and re-run the verification matrix below. An invalid rewrite/
  redirect once blocked all deployments (2026-12-16) — if the deploy
  fails validation, remove the block and redeploy immediately; the
  site keeps working on both hosts without it.

## 5. Verification matrix (after env flip, then again after redirect)

On `https://sketchorder.net` (and spot-check `www` + Vercel host):

- [ ] `/`, `/templates`, `/templates/favorites`, `/favorites`,
      `/studio`, `/track`, `/terms`, `/privacy`, `/secret-admin`
      all load; `/Templates/` and `/store/<slug>/` (case + trailing
      slash) normalize to the clean spelling.
- [ ] `/store/<a-live-slug>` loads the store; share/copy buttons and
      the portal "guaranteed link" show `sketchorder.net/store/…`.
- [ ] Legacy links: `/#/store/<slug>`, `/#secret-admin?tab=orders`,
      `/?store=<slug>` land on the clean URL with params intact.
- [ ] Unknown path (e.g. `/no-such-page`) returns the real 404 page.
- [ ] View source: canonical, hreflang (ar/en/x-default only),
      `og:url`, `og:image`, JSON-LD `url` all say
      `https://sketchorder.net…`; no `__SITE_URL__` or `%VITE_`
      placeholder anywhere in the HTML.
- [ ] `/robots.txt` allows `/`, `/templates`, `/store/`, disallows
      `/secret-admin`, `/portal/`, `/api/`, and its `Sitemap:` line
      points at `https://sketchorder.net/sitemap.xml`.
- [ ] `/sitemap.xml` lists core pages + live stores with
      `sketchorder.net` clean URLs only.
- [ ] Google sign-in (navbar + portal + account switch), admin gate
      login (Turnstile), order submit, track lookup, support chat —
      all succeed on the `.net` host.
- [ ] Approval/rejection + admin notification emails contain
      `sketchorder.net` clean links and they open correctly.
- [ ] PWA manifest loads (`/site.webmanifest`, relative
      `start_url`/`scope` — no host to update).
- [ ] Kareem's iPhone: home, a store, portal, admin gate — no
      sideways movement, no console errors.

## 6. Rollback

- [ ] Remove the `redirects` block from `vercel.json` and redeploy
      (both hosts serve the site again immediately).
- [ ] Unset `SITE_URL` + `VITE_SITE_URL` in Vercel Production and
      redeploy — code defaults back to
      `https://sketchorder.vercel.app` everywhere (links, canonicals,
      sitemap, emails).
- [ ] Supabase Auth Site URL back to
      `https://sketchorder.vercel.app`.
- [ ] Restore the previous CSP `sha256-…` in `vercel.json` (the
      Vercel-origin JSON-LD hash) in the same deploy as the env
      unset.
- [ ] Leave the `.net` domains attached and the third-party
      allowlist entries in place — they are harmless and make a
      second attempt a step-3-only operation.
- [ ] Trim the legacy host pairs from allowlists
      (`api/_lib/siteUrl.ts`) only weeks after a successful cutover,
      never during it.
