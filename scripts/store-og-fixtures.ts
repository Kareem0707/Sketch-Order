// STEP 4 og:image fallback fixtures (pure, no network).
import { pickStoreOgImage } from '../api/_lib/handlers/store-og.ts';

let failed = 0;
const check = (label: string, config: Record<string, unknown>, expect: string) => {
  const got = pickStoreOgImage(config);
  const ok = got === expect;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: ${got}`);
};
check('hero wins', { images: { hero: 'https://cdn.example/hero.jpg', logo: 'https://cdn.example/logo.png' }, products: [{ imageUrl: 'https://cdn.example/p.jpg' }] }, 'https://cdn.example/hero.jpg');
check('banner next', { images: { banner: 'https://cdn.example/banner.jpg' }, products: [{ imageUrl: 'https://cdn.example/p.jpg' }] }, 'https://cdn.example/banner.jpg');
check('product before logo', { images: { logo: 'https://cdn.example/logo.png' }, products: [{ imageUrl: 'https://cdn.example/p.jpg' }] }, 'https://cdn.example/p.jpg');
check('hidden product skipped', { images: { logo: 'https://cdn.example/logo.png' }, products: [{ imageUrl: 'https://cdn.example/hidden.jpg', visible: false }, { imageUrl: 'https://cdn.example/p2.jpg' }] }, 'https://cdn.example/p2.jpg');
check('unsafe product skipped to logo', { images: { logo: 'https://cdn.example/logo.png' }, products: [{ imageUrl: 'javascript:alert(1)' }, { imageUrl: 'data:image/png;base64,xx' }] }, 'https://cdn.example/logo.png');
check('logo fallback', { images: { logo: '/brand/logo.png' } }, pickStoreOgImage({ images: { logo: '/brand/logo.png' } }));
check('platform fallback', { images: {}, products: [] }, pickStoreOgImage({}));
if (!pickStoreOgImage({}).endsWith('/og-image.png')) { failed++; console.log('FAIL platform path'); }
console.log(failed ? `store-og fixtures: ${failed} FAIL` : 'store-og fixtures: ALL PASS');
process.exit(failed ? 1 : 0);
