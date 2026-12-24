import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// PWA-02 (Pass B): stamp public/sw.js's __BUILD_VERSION__ placeholder
// in dist/sw.js with a hash of the emitted asset filenames + the
// worker source. Any bundle change => new version => fresh versioned
// caches on activate (previous generation kept for open tabs,
// PWA-01); no manual SW_VERSION bump to forget. Runs in closeBundle,
// after the public dir copy has landed in dist.
const stampServiceWorkerVersion = (): Plugin => ({
  name: 'stamp-service-worker-version',
  apply: 'build',
  closeBundle() {
    const outDir = join(process.cwd(), 'dist')
    const swPath = join(outDir, 'sw.js')
    if (!existsSync(swPath)) return
    const sw = readFileSync(swPath, 'utf8')
    if (!sw.includes('__BUILD_VERSION__')) return
    const assetsDir = join(outDir, 'assets')
    const assetNames = existsSync(assetsDir) ? readdirSync(assetsDir).sort() : []
    const version = createHash('sha256')
      .update(assetNames.join('\n'))
      .update(sw)
      .digest('hex')
      .slice(0, 12)
    writeFileSync(swPath, sw.replaceAll('__BUILD_VERSION__', `b-${version}`))
  },
})

// Task A code splitting (2026-12-16): stable vendor + route chunks.
// Route components themselves are React.lazy in App.tsx; these groups
// only name/group modules that are always used together so they cache
// as one file across routes/deploys:
//   react / motion / supabase / lucide — vendor, shared everywhere
//   catalog — studioData (144 templates) + product pools; pulled only
//             by templates/studio/store/demo/order routes, never by
//             the entry shell or landing banner
//   studio / portal / admin — the three heavy route surfaces
// Vite 8 is rolldown-based: output.manualChunks is transformed into a
// codeSplitting group with includeDependenciesRecursively=true, which
// made the admin chunk swallow every shared dependency (3 MB entry
// preload — measured). So use codeSplitting groups directly with
// includeDependenciesRecursively:false on every group.
// Careful exclusions (would re-couple light routes to heavy chunks):
//   merchant/MyStoreLifecycle + UnsyncedLocalOrderNotice (Navbar),
//   merchant/MerchantPlanUi (demo storefront), lib/admin/* (dynamic
//   backup/audit imports from main.tsx / gate), templateCardComposition
//   + storefront/* (shared card/store renderer, natural shared chunk).
const group = (
  name: string,
  test: RegExp,
  entriesAware = false,
  mergeThreshold = 20000,
) => ({
  name,
  test,
  includeDependenciesRecursively: false,
  // Vendor groups: split by which routes actually use each module, so
  // e.g. the entry shell doesn't download every lucide icon / motion
  // feature used anywhere in the app.
  entriesAware,
  entriesAwareMergeThreshold: entriesAware ? mergeThreshold : 0,
})

// Stage 3 M3: index.html carries __SITE_URL__ placeholders
// (canonical/hreflang/og/twitter/JSON-LD). Replace them at build
// AND dev time with VITE_SITE_URL, defaulting to the live origin
// when unset — dist must never contain a literal placeholder (the
// %VITE_…% HTML syntax would leak exactly that when unset, so it
// is deliberately not used). Mirrors normalizeSiteUrl in
// src/config/siteUrl.ts (kept dependency-free here: the config
// runs in Node, the client module reads import.meta.env).
const DEFAULT_SITE_URL = 'https://sketchorder.vercel.app';
const normalizeSiteUrl = (raw: string | undefined): string => {
  const value = (raw ?? '').trim().replace(/\/+$/, '');
  if (!value) return DEFAULT_SITE_URL;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.origin
      : DEFAULT_SITE_URL;
  } catch {
    return DEFAULT_SITE_URL;
  }
};
const siteUrlHtmlTransform = (siteUrl: string): Plugin => ({
  name: 'site-url-html-transform',
  transformIndexHtml(html) {
    return html.replaceAll('__SITE_URL__', siteUrl);
  },
});

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const siteUrl = normalizeSiteUrl(
    process.env.VITE_SITE_URL ?? env.VITE_SITE_URL,
  );
  return {
  plugins: [
    tailwindcss(),
    react(),
    stampServiceWorkerVersion(),
    siteUrlHtmlTransform(siteUrl)
  ],
  build: {
    // STEP 4: manifest maps source modules -> emitted chunks so
    // scripts/measure-store-step4.mjs can prove /store/:slug initial
    // transferred JS from the real chunk graph (not filename guesses).
    // The manifest itself is never loaded by the app.
    manifest: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            group('react', /node_modules[\\/](react|react-dom|scheduler)[\\/]/),
            // motion MUST stay one chunk: entriesAware splitting cut
            // motion's internally-circular modules into mutually
            // importing chunks; when HomeTemplatesStrip started
            // importing motion (2026-12-16 iPhone-frame restore) the
            // split reshuffled into a cycle and every route using
            // motion died at import (React #299 / lazy .default of
            // undefined) behind the error boundary.
            group('motion', /node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/),
            group('supabase', /node_modules[\\/]@supabase[\\/]/, true),
            // Lucide merge threshold 8000 (2026-12-23): at 20000 the
            // home flagship-cover entry merged icon partitions into
            // oversized shared chunks that home/store statically
            // pulled (+6.7/+2.1 gz); 8000 keeps partitions route-
            // sized (store 211.9 -> 206.5, home 186.3 -> 179.3).
            group('lucide', /node_modules[\\/]lucide-react[\\/]/, true, 8000),
            group('catalog', /src[\\/]components[\\/](studioData|productPools)\.ts$/),
            group(
              'studio',
              // copyFieldRegistry excluded: the «النصوص» panel
              // dynamic-imports it on open, so it must stay its own
              // lazy chunk, not ride every Studio visit.
              /src[\\/]components[\\/](FullPageStoreStudio|EffectDemoPlayer)\.tsx$|src[\\/]components[\\/]studio[\\/](?!copyFieldRegistry)/,
            ),
            group(
              'portal',
              /src[\\/]components[\\/]ClientMerchantPortal\.tsx$|src[\\/]components[\\/]merchant[\\/](MerchantPaymentsSettings|PlanUpgradeModal)\.tsx$|src[\\/]components[\\/]merchant[\\/]portalSso\.ts$/,
            ),
            group(
              'admin',
              /src[\\/]components[\\/]OwnerAdminPage\.tsx$|src[\\/]components[\\/]admin[\\/]/,
            ),
          ],
        },
      },
    },
  },
  }
})
