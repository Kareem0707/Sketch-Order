// Hero archetype adjacency check (Part A verification).
//
// Loads the real src/lib/heroArchetypes.ts + src/components/studioData.ts
// through Vite SSR (no tsx/esbuild in node_modules) and asserts, over
// STUDIO_TEMPLATES in catalog order:
//   1. every template resolves to one of the 8 archetypes;
//   2. zero adjacent pairs share an archetype;
//   3. the 7 flagship pins hold (inferno A, naseem B, codebase C,
//      sitra D, nabta E, kicks F, sketch-order G);
//   4. every legacy stored value maps to its new architecture;
//   5. distribution counts per archetype (reported, not asserted).
// Exit code 1 on any failed assertion. Run: node scripts/hero-adjacency-check.mjs
import { createServer } from 'vite';

const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const hero = await server.ssrLoadModule('/src/lib/heroArchetypes.ts');
  const data = await server.ssrLoadModule('/src/components/studioData.ts');
  const templates = data.STUDIO_TEMPLATES;
  const ids = new Set(hero.HERO_ARCHETYPES.map((a) => a.id));

  const rows = templates.map((t) => ({ id: t.id, archetype: hero.heroArchetypeForTemplate(t.id) }));

  const unknown = rows.filter((r) => !ids.has(r.archetype));
  const adjacent = [];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].archetype === rows[i - 1].archetype) {
      adjacent.push(`${rows[i - 1].id} -> ${rows[i].id} (${rows[i].archetype})`);
    }
  }

  const expectedPins = {
    inferno: 'fullbleed-cinema-studio',
    'naseem-perfume': 'editorial-50-50-split',
    'codebase-dev': 'apple-bento-grid',
    'sitra-modest': 'minimal-lookbook-trio',
    'nabta-plants': 'organic-archway-split',
    kicks: 'street-vault-spotlight',
    'sketch-order': 'swiss-arch-grid',
  };
  const expectedLegacy = {
    'cinema-center-studio': 'fullbleed-cinema-studio',
    'runway-bottom-editorial': 'editorial-50-50-split',
    'spatial-glass-corner': 'apple-bento-grid',
    'poster-masthead-top': 'minimal-lookbook-trio',
    'organic-framed-canvas': 'organic-archway-split',
    'kinetic-drop-spotlight': 'street-vault-spotlight',
    'duality-50-50-fullheight': 'editorial-50-50-split',
    'swiss-frame-overlay': 'swiss-arch-grid',
  };
  const legacyFailures = Object.entries(expectedLegacy).filter(
    ([oldId, newId]) => hero.normalizeHeroArchetype(oldId) !== newId,
  );
  const pinFailures = Object.entries(expectedPins).filter(
    ([id, archetype]) => hero.heroArchetypeForTemplate(id) !== archetype,
  );

  const counts = {};
  for (const r of rows) counts[r.archetype] = (counts[r.archetype] ?? 0) + 1;

  console.log(`templates: ${rows.length}`);
  console.log(`first 10: ${rows.slice(0, 10).map((r) => `${r.id}=${r.archetype}`).join(', ')}`);
  console.log(`last: ${rows[rows.length - 1].id}=${rows[rows.length - 1].archetype}`);
  console.log('distribution:', counts);
  console.log(`unknown archetypes: ${unknown.length}`);
  console.log(`adjacent duplicates: ${adjacent.length}${adjacent.length ? ` (${adjacent.join('; ')})` : ''}`);
  console.log(`flagship pin failures: ${pinFailures.length}${pinFailures.length ? ` (${pinFailures.map(([id]) => id).join(', ')})` : ''}`);
  console.log(`legacy mapping failures: ${legacyFailures.length}${legacyFailures.length ? ` (${legacyFailures.map(([id]) => id).join(', ')})` : ''}`);

  if (unknown.length || adjacent.length || pinFailures.length || legacyFailures.length) process.exitCode = 1;
} finally {
  await server.close();
}
