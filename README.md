# Sketch Order — سكتش أوردر

Sketch Order is a platform for selling small websites to social-media marketers in Egypt.
Marketers can browse ready-made store templates, order a store, and receive it live on its own subdomain. Store owners can also run a small online store and receive customer orders.

> Phase 1 status (2026-11-29): read-only security fixes only. No build, run, or test was done in this phase. The app still stores orders and stores in `localStorage` only — a real backend is planned for Phase 2.

## Stack

- Vite + React 19 + TypeScript
- Tailwind CSS v4
- `lucide-react` for icons, `canvas-confetti` for effects
- Hash routing in `src/App.tsx` — views: home, templates, studio, owner admin, merchant portal, tenant live store
- Free services only — no paid upgrades without the owner's approval

## What works now

- Home, templates showcase, store studio, merchant portal, tenant live store, owner admin UI
- 9 store templates defined as types in `src/types/index.ts`
- Manual payments in Egypt: InstaPay and Vodafone Cash (addresses are TODO placeholders until the owner supplies the real ones)
- WhatsApp order message (number is a TODO placeholder until the owner supplies the real number)
- Read-only DNS check for custom domains via Google Public DNS (no token needed)

## What is still demo / not ready

- Orders, stores, and customer orders are stored in `localStorage` only. They are lost if the browser cache is cleared or the user changes device. There is no backend yet.
- Admin login is owner-Google-email only plus an env master password. Password login must move server-side in Phase 2. Do not store passwords or tokens in the browser.
- Vercel API calls from the browser are disabled in Phase 1. Domain provisioning must move to a server in Phase 2.
- Receipt images are preview-only in the browser. They are NOT stored as base64 in `localStorage` anymore. Receipt upload to storage is planned for Phase 2.
- Demo orders are disabled. Real orders only.
- SEO: `robots.txt` and `sitemap.xml` are included for `https://sketchorder.vercel.app`. Each tenant store does not yet have its own meta tags.

## How to run locally

Commands only — do not run them blindly on an untrusted copy. Use your own checked-out copy.

```bash
npm install
npm run dev
npm run build
npm run preview
npm run lint
```

- Dev server: `http://localhost:5173`
- Build output: `dist/`

## Required environment variables (names only — no values in code)

Copy `.env.example` to `.env` and fill in your own values:

- `VITE_GOOGLE_CLIENT_ID` — Google OAuth Web Client ID
- `VITE_VERCEL_TOKEN` — Vercel personal access token (server use only in Phase 2, do not use in the browser)
- `VITE_VERCEL_PROJECT_ID` — Vercel project ID or slug
- `VITE_VERCEL_TEAM_ID` — optional, Vercel team ID
- `VITE_ADMIN_MASTER_PASSWORD` — admin master password (server use only in Phase 2)

Never commit a real `.env` file. The Drive copy of this project must contain source only — no `node_modules/`, no `dist/`, no `.git/`, no `.env`.

## Project structure

- `src/App.tsx` — hash routing and views
- `src/components/` — Navbar, HeroSection, TemplatesShowcasePage, FullPageStoreStudio, PricingPackages, OwnerAdminPage, ClientMerchantPortal, TenantLiveStore, OrderModal, SecretAdminGateModal, and others
- `src/services/` — `googleAuthService.ts`, `vercelDomainService.ts`
- `src/types/index.ts` — templates, store, order, and plan types
- `src/data/blogArticles.ts` — blog articles
- `public/` — favicon, icons, brand image, `robots.txt`, `sitemap.xml`
- `docs/MULTI_TENANT_ARCHITECTURE_GUIDE.md` — the intended Next.js + Supabase architecture. It is a design document only and is not implemented yet.

## Phase plan

- **Phase 1 — Fix and stabilise:** remove hardcoded secrets, disable browser Vercel token use, fix WhatsApp and receipt handling, disable demo orders, fix SEO basics, clean Drive.
- **Phase 2 — Marketplace core:** free Supabase backend (or another free backend the owner chooses), move storage from `localStorage` to the database, real server-verified login, marketplace listing with search/filter, store studio, merchant portal with real orders.
- **Phase 3 — Orders and launch:** full order flow for both sides, WhatsApp/email notifications with real numbers, server-side domain activation, Vercel deploy and cross-device testing, pilot with 2–3 real marketers.
