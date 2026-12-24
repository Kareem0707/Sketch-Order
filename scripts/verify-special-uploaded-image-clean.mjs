// STEP3 (2026-12-24): Atelier ghost over uploaded arch images +
// Specials sweep. Static contract proof:
//  1. Atelier has NO blend-mode image overlay over arch/card
//     photos (the SILK_IMG opacity-25 mix-blend-overlay portal
//     layer + hover at-alt were the ghost source).
//  2. ImageOverrideBoundary tags replaced slots and ships CSS:
//     uploaded = opacity 1 / normal blend / no mask / opaque
//     backing in Specials; decorative overlays hide over them.
//  3. Every Special root is in scope (data-special-template) and
//     no Special blends an image over another image.
//  4. MaskedMedia (arch/blob/keyhole/stone/capsule) carries an
//     opaque backing inside the mask shape.
import { readFileSync } from 'node:fs';

/** @param {string} p @returns {string} */
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let failures = 0;
/** @param {string} name @param {boolean} ok */
const check = (name, ok) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failures += 1;
};

const SPECIALS = {
  inferno: 'InfernoPizza',
  monolith: 'MonolithDrop',
  atelier: 'AtelierCouture',
  stride: 'StrideKinetic',
  nexus: 'NexusBlueprint',
  aether: 'AetherGlass',
  chrono: 'ChronoVault',
  'void-raw': 'VoidRaw',
  'kutla-studio': 'KutlaStudio',
  'noise-street': 'NoiseStreet',
};

const atelier = read('src/components/storefront/AtelierCouture.tsx');
check('atelier: no mix-blend image overlay class', !atelier.includes('mix-blend-overlay'));
check('atelier: no at-alt hover blend layer', !atelier.includes('at-alt'));
check(
  'atelier: SILK_IMG only as empty-slot fallback, never an overlay img',
  !/SmartStoreImage src=\{SILK_IMG\}/.test(atelier),
);
check('atelier: no literal "ferme" copy in template', !/ferme/i.test(atelier));
check(
  'atelier: portal gradient/chip/label + card gradient/Nº marked decorative',
  (atelier.match(/data-decorative-over-image/g) ?? []).length >= 5,
);
check(
  'atelier: ghost 01 (desktop+mobile) + outline echo marked in-scope',
  (atelier.match(/data-decorative-in-scope/g) ?? []).length >= 3 &&
    atelier.includes('data-image-decor-scope'),
);
check(
  'atelier: arch/card bases carry opaque CARD backing',
  (atelier.match(/backgroundColor: CARD/g) ?? []).length >= 3,
);

const boundary = read('src/components/storefront/ImageOverrideBoundary.tsx');
check('boundary: tags replaced slots data-image-overridden', boundary.includes('dataset.imageOverridden'));
check(
  'boundary: marks img/picture/svg/video/bg slots',
  ['markOverridden(img', 'markOverridden(pictureImg', 'markOverridden(node', 'markOverridden(video', 'markOverridden(el'].every(
    (s) => boundary.includes(s),
  ),
);
check(
  'boundary CSS: uploaded opacity 1 (stack-exempt)',
  boundary.includes('[data-image-overridden]:not([data-image-stack]){opacity:1!important}'),
);
check(
  'boundary CSS: normal blend + no fade mask + opaque backing',
  boundary.includes('mix-blend-mode:normal!important') &&
    boundary.includes('mask-image:none!important') &&
    boundary.includes('background-color:var(--special-surface-tint,#fff)!important'),
);
check(
  'boundary CSS: decorative sibling/pseudo/in-scope hide over replaced slot',
  boundary.includes(':has(>[data-image-overridden])>[data-decorative-over-image]{display:none!important}') &&
    boundary.includes('[data-decorative-pseudo]:has(>[data-image-overridden])::before') &&
    boundary.includes('[data-image-decor-scope]:has([data-image-overridden]) [data-decorative-in-scope]{display:none!important}'),
);
check(
  'boundary CSS: scoped to Specials only',
  boundary.includes(':is([data-special-template],[data-special-tier="special"]) [data-image-overridden]'),
);

for (const [id, file] of Object.entries(SPECIALS)) {
  const src = read(`src/components/storefront/${file}.tsx`);
  check(`${id}: root in scope (data-special-template)`, src.includes(`data-special-template="${id}"`));
  check(`${id}: no mix-blend image overlay`, !src.includes('mix-blend-'));
}

const masks = read('src/components/special/primitives/masks.tsx');
check(
  'MaskedMedia: opaque backing inside mask + on img',
  masks.includes("background: 'var(--sp-tint, #fff)'") &&
    masks.includes("backgroundColor: 'var(--sp-tint, #fff)'"),
);
const frames = read('src/components/special/primitives/frames.tsx');
check('CornerCrosshairs: decorative-over-image', frames.includes('data-special-crosshairs data-decorative-over-image'));

const kutla = read('src/components/storefront/KutlaStudio.tsx');
check('kutla: drape stack opts out of opacity rule only', kutla.includes('data-image-stack=""'));

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL PASS');
process.exit(failures ? 1 : 0);
