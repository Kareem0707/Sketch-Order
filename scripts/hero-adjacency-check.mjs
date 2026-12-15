// Hero architecture check (M4 verification).
//
// Loads the real src/lib/heroArchetypes.ts + src/components/studioData.ts
// + FullBleedHeroSystem through Vite SSR and asserts, over
// STUDIO_TEMPLATES in catalog order:
//   1. every template resolves to one of the 12 industry architectures;
//   2. zero pairs at catalog distance 1 OR distance 3 share one;
//   3. all pins hold (Inferno/Naseem/Codebase/Synctra/Volt/Sitra/Mada/
//      Nabta/Kicks/Aviator/Chilso/Booksaw/ToyStore/PetWorld/PedalHub/
//      Darb/Set);
//   4. luxury-50-50-fragrance only on perfume/furniture templates;
//   5. every legacy stored value (8 archetypes + older overlays) maps
//      to its new architecture;
//   6. SSR probe: all 12 mobile trees render with NO grid-cols-2, a
//      24–28px / lh-1.22 headline (Codebase exact spec: 22px), px-4
//      gutters; desktop trees render; flagship mobile copy is exact;
//      cover hero images rewrite to w=960&q=90 (desktop) /
//      w=600&q=90 (mobile), live to w=1920&q=85.
// Distribution counts are reported. Exit 1 on any failure.
// Run: node scripts/hero-adjacency-check.mjs
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';

const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});

const failures = [];
const check = (label, ok, detail = '') => {
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};

try {
  const hero = await server.ssrLoadModule('/src/lib/heroArchetypes.ts');
  const data = await server.ssrLoadModule('/src/components/studioData.ts');
  const { FullBleedHeroSystem } = await server.ssrLoadModule(
    '/src/components/storefront/FullBleedHeroSystem.tsx',
  );
  const templates = data.STUDIO_TEMPLATES;
  const ids = new Set(hero.HERO_ARCHETYPES.map((a) => a.id));
  check('12 architectures', ids.size === 12, `got ${ids.size}`);

  const rows = templates.map((t) => ({
    id: t.id,
    niche: data.TEMPLATE_NICHES_MAP[t.id],
    category: t.category,
    archetype: hero.heroArchetypeForTemplate(t.id),
  }));

  const unknown = rows.filter((r) => !ids.has(r.archetype));
  check('unknown architectures', unknown.length === 0, unknown.map((r) => r.id).join(','));

  const dist1 = [];
  const dist3 = [];
  for (let i = 0; i < rows.length; i++) {
    if (i >= 1 && rows[i].archetype === rows[i - 1].archetype) {
      dist1.push(`${rows[i - 1].id} -> ${rows[i].id} (${rows[i].archetype})`);
    }
    if (i >= 3 && rows[i].archetype === rows[i - 3].archetype) {
      dist3.push(`${rows[i - 3].id} -> ${rows[i].id} (${rows[i].archetype})`);
    }
  }
  check('distance-1 duplicates', dist1.length === 0, dist1.join('; '));
  check('distance-3 duplicates', dist3.length === 0, dist3.join('; '));

  const expectedPins = {
    inferno: 'cinema-dark-culinary',
    'naseem-perfume': 'luxury-50-50-fragrance',
    'codebase-dev': 'modular-bento-tech',
    'synctra-ui8': 'modular-bento-tech',
    volt: 'modular-bento-tech',
    'sitra-modest': 'editorial-lookbook-trio',
    mada: 'editorial-lookbook-trio',
    'nabta-plants': 'organic-archway-botanical',
    kicks: 'streetwear-poster-brutalist',
    'bomber-jackets': 'streetwear-poster-brutalist',
    'chilso-jewelers': 'vault-luxury-jewelry',
    'booksaw-books': 'editorial-magazine-books',
    toystore: 'playful-pop-bento-kids',
    'pet-world': 'warm-pet-care-hub',
    'pedalhub-bikes': 'kinetic-sport-performance',
    'darb-bikes': 'kinetic-sport-performance',
    set: 'shop-the-look-outfit-set',
  };
  for (const [id, archetype] of Object.entries(expectedPins)) {
    check(`pin ${id}`, hero.heroArchetypeForTemplate(id) === archetype,
      `got ${hero.heroArchetypeForTemplate(id)}`);
  }

  const fragranceRows = rows.filter((r) => r.archetype === 'luxury-50-50-fragrance');
  const fragranceBad = fragranceRows.filter(
    (r) => r.niche !== 'perfume' && r.niche !== 'furniture' && r.category !== 'furniture',
  );
  check('fragrance only perfume/furniture', fragranceBad.length === 0,
    fragranceBad.map((r) => `${r.id}/${r.niche}`).join(','));

  const expectedLegacy = {
    'fullbleed-cinema-studio': 'cinema-dark-culinary',
    'editorial-50-50-split': 'luxury-50-50-fragrance',
    'apple-bento-grid': 'modular-bento-tech',
    'minimal-lookbook-trio': 'editorial-lookbook-trio',
    'organic-archway-split': 'organic-archway-botanical',
    'street-vault-spotlight': 'streetwear-poster-brutalist',
    'swiss-arch-grid': 'editorial-magazine-books',
    'hyper-mart-pro': 'playful-pop-bento-kids',
    'cinema-center-studio': 'cinema-dark-culinary',
    'runway-bottom-editorial': 'editorial-lookbook-trio',
    'spatial-glass-corner': 'modular-bento-tech',
    'poster-masthead-top': 'streetwear-poster-brutalist',
    'organic-framed-canvas': 'organic-archway-botanical',
    'kinetic-drop-spotlight': 'kinetic-sport-performance',
    'duality-50-50-fullheight': 'luxury-50-50-fragrance',
    'swiss-frame-overlay': 'editorial-magazine-books',
  };
  for (const [oldId, newId] of Object.entries(expectedLegacy)) {
    check(`legacy ${oldId}`, hero.normalizeHeroArchetype(oldId) === newId,
      `got ${hero.normalizeHeroArchetype(oldId)}`);
  }

  // ---- SSR probe: dedicated mobile + desktop trees -------------------
  const heroImg = 'https://images.unsplash.com/photo-1234567890-abcdef?w=1600&q=80';
  const products = [1, 2, 3, 4].map((n) => ({
    name: `منتج ${n}`,
    price: 100 * n,
    imageUrl: `https://images.unsplash.com/photo-123456789${n}-abcdef?w=800&q=80`,
  }));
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
    const headline = mobile.match(/data-hero-headline[^>]*class="([^"]*)"/)?.[1] ?? '';
    const size = headline.match(/text-\[(2[4-8])px\]/)?.[1];
    check(`mobile ${id} headline 24-28px`, !!size, headline);
    check(`mobile ${id} headline lh1.22`, headline.includes('leading-[1.22]'), headline);
    check(`mobile ${id} cover img w=600&q=90`,
      mobile.includes('w=600') && mobile.includes('q=90'));
    check(`mobile ${id} cover img antialiased`,
      mobile.includes('antialiased') && mobile.includes('image-rendering:-webkit-optimize-contrast'));
    const desktop = render(id, 'desktop');
    check(`desktop ${id} renders headline`, desktop.includes('data-hero-headline'));
    check(`desktop ${id} cover img w=960&q=90`,
      desktop.includes('w=960') && desktop.includes('q=90'));
  }

  // Live hero rewrite.
  const live = render('cinema-dark-culinary', 'desktop', { surface: 'live', isCover: false });
  check('live img w=1920&q=85', live.includes('w=1920') && live.includes('q=85'));

  // ---- Flagship mobile exact copy ------------------------------------
  const flagship = (slug, variant, extra = {}) =>
    render(variant, 'mobile', { slug, name: slug, ...extra });
  const nabta = flagship('nabta-plants', 'organic-archway-botanical');
  check('nabta arch max-w-320 aspect-4/3 rounded-t-180',
    nabta.includes('max-w-[320px]') && nabta.includes('aspect-[4/3]') && nabta.includes('rounded-t-[180px]'));
  check('nabta 26px headline', /text-\[26px\]/.test(nabta) && nabta.includes('هات الطبيعة لبيتك'));
  check('nabta full pill CTA', nabta.includes('تسوق النباتات') && nabta.includes('w-full'));
  const codebase = flagship('codebase-dev', 'modular-bento-tech');
  check('codebase photo 16/10 + badge',
    codebase.includes('aspect-[16/10]') && codebase.includes('أدوات مبرمجين'));
  check('codebase 22px headline',
    codebase.includes('text-[22px]') && codebase.includes('سيت أب برمجة على مستوى عالمي'));
  check('codebase featured bar',
    codebase.includes('كيبورد ميكانيكي 75%') && codebase.includes('2,850') && codebase.includes('أضف'));
  check('codebase CTA', codebase.includes('تسوق الأدوات'));
  const sitra = flagship('sitra-modest', 'editorial-lookbook-trio');
  check('sitra headline + pill + 3:4 peek',
    sitra.includes('أناقة يومية — على ذوقك') && sitra.includes('تسوق الكولكشن') && sitra.includes('aspect-[3/4]'));
  const kicks = flagship('kicks', 'streetwear-poster-brutalist');
  check('kicks framed 4/3 + #033/100 + headline + full CTA',
    kicks.includes('aspect-[4/3]') && kicks.includes('#033 / 100') &&
    kicks.includes('سنيكرز بستايل الشارع') && kicks.includes('w-full'));
  const naseem = flagship('naseem-perfume', 'luxury-50-50-fragrance');
  check('naseem fragrance mobile',
    naseem.includes('aspect-[4/3]') && naseem.includes('عطر يمشي معاك في كل مكان') &&
    naseem.includes('#0E0D0B'));

  const counts = {};
  for (const r of rows) counts[r.archetype] = (counts[r.archetype] ?? 0) + 1;
  console.log(`templates: ${rows.length}`);
  console.log(`first 10: ${rows.slice(0, 10).map((r) => `${r.id}=${r.archetype}`).join(', ')}`);
  console.log(`last: ${rows[rows.length - 1].id}=${rows[rows.length - 1].archetype}`);
  console.log('distribution:', counts);
  console.log(`distance-1 duplicates: ${dist1.length}`);
  console.log(`distance-3 duplicates: ${dist3.length}`);
  console.log(`fragrance rows: ${fragranceRows.map((r) => r.id).join(', ')}`);
  if (failures.length) {
    console.log(`FAILURES (${failures.length}):`);
    for (const f of failures) console.log(`  - ${f}`);
    process.exitCode = 1;
  } else {
    console.log('all hero architecture checks passed');
  }
} finally {
  await server.close();
}
