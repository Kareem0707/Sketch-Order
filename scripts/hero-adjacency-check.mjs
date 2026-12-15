// Hero archetype adjacency check (Part A verification).
//
// Loads the real src/lib/heroArchetypes.ts + src/components/studioData.ts
// through Vite SSR (no tsx/esbuild in node_modules) and asserts, over
// STUDIO_TEMPLATES in catalog order:
//   1. every template resolves to one of the 8 archetypes;
//   2. zero adjacent pairs share an archetype;
//   3. the 8 flagship pins hold (naseem/inferno/codebase/kicks/nabta/
//      sitra/sketch-order/volt);
//   4. distribution counts per archetype (reported, not asserted).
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
    'naseem-perfume': 'runway-bottom-editorial',
    inferno: 'cinema-center-studio',
    'codebase-dev': 'spatial-glass-corner',
    kicks: 'kinetic-drop-spotlight',
    'nabta-plants': 'organic-framed-canvas',
    'sitra-modest': 'poster-masthead-top',
    'sketch-order': 'swiss-frame-overlay',
    volt: 'duality-50-50-fullheight',
  };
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

  if (unknown.length || adjacent.length || pinFailures.length) process.exitCode = 1;
} finally {
  await server.close();
}
