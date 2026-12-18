// Hero architecture check: 10 architectures, caps, polarity balance,
// adjacency (arch hard dist1+3; polarity minimized), pins, legacy map,
// display fonts, SSR mobile/desktop probe, Nabta focal mobile exact.
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';

const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});
/** @type {string[]} */
const failures = [];
/**
 * @param {string} label
 * @param {boolean} ok
 * @param {string} [detail]
 */
const check = (label, ok, detail = '') => {
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};

try {
  const hero = await server.ssrLoadModule('/src/lib/heroArchetypes.ts');
  const cfg = await server.ssrLoadModule('/src/config/industry-architectures.ts');
  const data = await server.ssrLoadModule('/src/components/studioData.ts');
  const { FullBleedHeroSystem } = await server.ssrLoadModule(
    '/src/components/storefront/FullBleedHeroSystem.tsx',
  );
  const templates = data.STUDIO_TEMPLATES;
  check('153 templates', templates.length === 153, `got ${templates.length}`);
  check('10 architectures', hero.HERO_ARCHETYPES.length === 10);

  const rows = templates.map((/** @type {{id: string}} */ t) => ({
    id: t.id,
    ...hero.heroAssignmentForTemplate(t.id),
    font: hero.displayFontForCatalogTemplate(t.id),
  }));
  /** @type {Record<string, number>} */
  const counts = {};
  /** @type {Record<string, number>} */
  const pols = {};
  /** @type {Record<string, number>} */
  const fonts = {};
  for (const r of rows) {
    counts[r.archetype] = (counts[r.archetype] ?? 0) + 1;
    pols[r.polarity] = (pols[r.polarity] ?? 0) + 1;
    fonts[r.font] = (fonts[r.font] ?? 0) + 1;
  }
  for (const a of cfg.INDUSTRY_ARCHITECTURES) {
    check(`cap ${a.id}`, (counts[a.id] ?? 0) <= a.cap, `${counts[a.id]} > ${a.cap}`);
    check(`nonempty ${a.id}`, (counts[a.id] ?? 0) > 0);
  }
  check('runway <=12', counts['runway-3-panel-lookbook'] <= 12);
  check('checklist <=13', counts['interactive-look-checklist'] <= 13);
  for (const [p, target] of Object.entries(cfg.POLARITY_TARGETS)) {
    check(`polarity ${p}`, Math.abs((pols[p] ?? 0) - target) <= 2, `${pols[p]} vs ${target}`);
  }
  let archViol = 0;
  let polViol = 0;
  rows.forEach((/** @type {{archetype: string, polarity: string}} */ r, /** @type {number} */ i) => {
    for (const d of [1, 3]) {
      if (i >= d && r.archetype === rows[i - d].archetype) archViol++;
      if (i >= d && r.polarity === rows[i - d].polarity) polViol++;
    }
  });
  check('arch adjacency dist1+3 = 0', archViol === 0, `${archViol}`);
  check('polarity adjacency minimized <=6', polViol <= 6, `${polViol}`);

  /** @type {Record<string, string>} */
  const pins = {
    inferno: 'fullbleed-cinema-center',
    'naseem-perfume': 'bold-colorblock-editorial',
    'nabta-plants': 'focal-centered-layered',
    'sanaa-handmade': 'bold-colorblock-editorial',
    mada: 'bold-colorblock-editorial',
    'codebase-dev': 'dark-bento-tech-grid',
    'argon-cruip': 'dark-bento-tech-grid',
    'synctra-ui8': 'dark-bento-tech-grid',
    volt: 'dark-bento-tech-grid',
    'aura-store': 'monolith-minimal-pedestal',
    'chilso-jewelers': 'monolith-minimal-pedestal',
    'booksaw-books': 'swiss-editorial-magazine',
    'stardesign-fashion': 'swiss-editorial-magazine',
    'sitra-modest': 'runway-3-panel-lookbook',
    kicks: 'street-poster-brutalist',
    'bomber-jackets': 'street-poster-brutalist',
    'youth-shirts': 'interactive-look-checklist',
    set: 'interactive-look-checklist',
    'kaira-fashion': 'interactive-look-checklist',
    'pet-world': 'dual-category-visual-split',
    toystore: 'dual-category-visual-split',
    'pedalhub-bikes': 'dual-category-visual-split',
  };
  for (const [id, arch] of Object.entries(pins)) {
    check(`pin ${id}`, hero.heroArchetypeForTemplate(id) === arch, hero.heroArchetypeForTemplate(id));
  }
  for (const [oldId, newId] of Object.entries(cfg.LEGACY_ARCHITECTURE_MAP)) {
    check(`legacy ${oldId}`, hero.normalizeHeroArchetype(oldId) === newId);
  }
  const first9Fonts = new Set(rows.slice(0, 9).map((/** @type {{font: string}} */ r) => r.font));
  check('first9 >=5 display fonts', first9Fonts.size >= 5, [...first9Fonts].join(','));

  // Breakpoint ban in hero files.
  for (const f of [
    'src/components/storefront/FullBleedHeroSystem.tsx',
    'src/components/storefront/StorefrontFirstFold.tsx',
  ]) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    const hits = src.match(/\b(sm|md|lg|xl):/g) ?? [];
    check(`no breakpoint classes ${f}`, hits.length === 0, `${hits.length}`);
  }
  // Fonts: index.html loads ONLY core Cairo + IBM Plex Sans Arabic;
  // display families load on demand via DYNAMIC_FONT_AXES +
  // ensureGoogleFontsLoaded (dynamic-fonts.ts). A family must be in
  // one of the two, and the first-fold surface must call the loader.
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const dynamicFonts = await server.ssrLoadModule('/src/utils/dynamic-fonts.ts');
  for (const fam of ['Amiri', 'El Messiri', 'Reem Kufi', 'Lalezar', 'Changa', 'Marhey', 'IBM Plex Sans Arabic', 'Cairo']) {
    const inCore = indexHtml.includes(`family=${fam.replace(/ /g, '+')}`);
    const inDynamic = fam in dynamicFonts.DYNAMIC_FONT_AXES;
    check(`font available ${fam}`, inCore || inDynamic, `core=${inCore} dynamic=${inDynamic}`);
  }
  check('core fonts in index.html',
    indexHtml.includes('family=Cairo') && indexHtml.includes('family=IBM+Plex+Sans+Arabic'));
  const firstFoldSrc = readFileSync(
    new URL('../src/components/storefront/StorefrontFirstFold.tsx', import.meta.url),
    'utf8',
  );
  check('first fold loads display fonts on demand',
    firstFoldSrc.includes('ensureGoogleFontsLoaded'));

  const heroImg = 'https://images.unsplash.com/photo-1234567890-abcdef?w=1600&q=80';
  const products = [1, 2, 3, 4].map((n) => ({
    name: `منتج ${n}`,
    price: 100 * n,
    imageUrl: `https://images.unsplash.com/photo-123456789${n}-abcdef?w=800&q=80`,
  }));
  /**
   * @param {string} variant
   * @param {string} viewportMode
   * @param {Record<string, unknown>} [extra]
   */
  const render = (variant, viewportMode, extra = {}) =>
    renderToString(
      React.createElement(FullBleedHeroSystem, {
        name: 'Probe',
        slug: 'probe-store',
        niche: 'fashion',
        heroImage: heroImg,
        accent: '#D9722B',
        headline: 'عنوان رئيسي للمتجر',
        tagline: 'شارة التصنيف',
        subtitle: 'وصف قصير للمتجر ومنتجاته',
        featuredName: 'منتج مميز',
        featuredPrice: 999,
        products,
        categories: ['الكل', 'روايات', 'تطوير ذات', 'أطفال'],
        variant,
        surface: viewportMode === 'mobile' ? 'mobile-cover' : 'desktop-cover',
        viewportMode,
        isCover: true,
        ...extra,
      }),
    );

  for (const { id } of hero.HERO_ARCHETYPES) {
    const mobile = render(id, 'mobile');
    check(`mobile ${id} no grid-cols-2`, !mobile.includes('grid-cols-2'));
    check(`mobile ${id} px-4`, mobile.includes('px-4'));
    check(`mobile ${id} min-w-0`, mobile.includes('min-w-0'));
    check(`mobile ${id} break-words`, mobile.includes('break-words'));
    const headline = mobile.match(/data-hero-headline[^>]*class="([^"]*)"/)?.[1] ?? '';
    const size = Number(headline.match(/text-\[(\d+)px\]/)?.[1] ?? 0);
    check(`mobile ${id} headline 24-32`, size >= 24 && size <= 32, `${size}`);
    check(`mobile ${id} display font`, /data-display-font="[^"]+"/.test(mobile));
    const desktop = render(id, 'desktop');
    check(`desktop ${id} renders`, desktop.includes(`data-fullbleed-hero="${id}"`));
  }

  // Nabta focal mobile exact contract.
  const nabta = render('focal-centered-layered', 'mobile', {
    slug: 'nabta-plants',
    name: 'Nabta',
    niche: 'plants',
    headline: 'هات الطبيعة لبيتك',
    polarity: 'warm',
    displayFont: 'El Messiri',
  });
  check('nabta min-h-560', nabta.includes('min-h-[560px]'));
  check('nabta bg EEF2E9', nabta.includes('#EEF2E9'));
  check('nabta arch w88', nabta.includes('w-[88%]'));
  check('nabta headline 30px', nabta.includes('text-[30px]'));
  check('nabta headline copy', nabta.includes('هات الطبيعة لبيتك'));
  check('nabta tag', nabta.includes('نباتات طبيعية'));
  check('nabta trust row', nabta.includes('إضاءة طبيعية') && nabta.includes('دليل عناية'));
  check('nabta no orphan price pill', !nabta.includes('420'));

  console.log('distribution', counts);
  console.log('polarity', pols, 'polarityAdjacencyViolations', polViol);
  console.log('fonts', fonts);
  console.log('first9 fonts', [...first9Fonts]);
} finally {
  await server.close();
}

if (failures.length) {
  console.error(`FAIL ${failures.length}\n` + failures.join('\n'));
  process.exit(1);
}
console.log('ALL CHECKS PASSED');
