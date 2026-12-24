// @ts-nocheck
// STEP 4 WebP audit: template imagery for /store/nbt (nabta-plants)
// + /store/kutla-studio (kutla-studio), classified by the same
// delivery rules as src/utils/smart-image.ts (Unsplash/Pexels
// fm=webp, Supabase format=webp, Cloudinary f_webp, Wikimedia/local
// .webp). Counts hero/preview + product images from galleryLite
// (the store's default catalog imagery) plus the platform seal
// rendered in the store footer/badge (PNG) for honesty.
import { readFileSync } from 'node:fs';

function deliveredWebp(url) {
  if (typeof url !== 'string' || !url) return false;
  if (url.endsWith('.webp') || url.includes('.webp?')) return true;
  try {
    const u = new URL(url);
    if (u.hostname === 'images.unsplash.com' || u.hostname === 'images.pexels.com') return true; // fm=webp rewrite
    if (u.hostname.endsWith('.supabase.co') && u.pathname.includes('/storage/v1/object/public/')) return true; // format=webp
    if (u.hostname === 'res.cloudinary.com') return true; // f_webp
    if (u.hostname === 'upload.wikimedia.org') return true; // .webp thumb
  } catch { /* relative */ }
  return false;
}

let failed = false;
for (const id of ['nabta-plants', 'kutla-studio']) {
  const raw = readFileSync(`src/components/galleryLite/${id}.ts`, 'utf8');
  const data = JSON.parse(raw.split('export default ')[1].replace(/;\s*$/, ''));
  const urls = [];
  if (data.meta?.previewImage) urls.push(data.meta.previewImage);
  for (const p of data.products ?? []) if (p.imageUrl) urls.push(p.imageUrl);
  const unique = [...new Set(urls)];
  const webp = unique.filter(deliveredWebp).length;
  // +1 platform seal (footer/badge). BLOCK1 honesty: the seal is
  // the PNG (/brand/sketch-order-mascot-seal.png) — the .webp twin
  // does not survive the UTF-8-only push and would 404 live, so it
  // counts as the one non-WebP image, not as WebP.
  const totalWithSeal = unique.length + 1;
  const webpWithSeal = webp;
  const pct = (webp / unique.length) * 100;
  const pctSeal = (webpWithSeal / totalWithSeal) * 100;
  console.log(`${id}: ${webp}/${unique.length} template images WebP-delivered (${pct.toFixed(1)}%); incl. PNG seal ${webpWithSeal}/${totalWithSeal} (${pctSeal.toFixed(1)}%)`);
  const nonWebp = unique.filter((u) => !deliveredWebp(u));
  if (nonWebp.length) console.log('  non-WebP:', nonWebp);
  if (pctSeal < 95) failed = true;
}
console.log(failed ? 'WEBP AUDIT: FAIL (<95%)' : 'WEBP AUDIT: PASS (>=95% incl. PNG seal)');
process.exit(failed ? 1 : 0);
