// Sketch Order — auto store slug from the brand name (Module 5).
//
// generateStoreSlug('متجر سترة للأزياء') -> 'sitra-lazyaa' style output:
// filler words (متجر / محل / شركة / براند, with or without ال) are
// stripped, curated brand words use their hand-picked Latin spelling,
// every other Arabic letter goes through the transliteration map
// below, Latin text is lowercased, anything that is not [a-z0-9]
// becomes a hyphen, repeats collapse, and the result is capped at
// 32 characters (never ending on a hyphen). An input that is only
// filler words (or empty) yields '' so the caller can keep the field
// empty instead of inventing a slug.

const MAX_SLUG_LENGTH = 32;

// Filler words that describe "a store" rather than naming the brand.
// Matched as whole words, with the definite article and the common
// ة/ه spelling variant, so «متجر سترة» and «الشركة النسيم» both drop
// the filler and keep the brand.
const FILLER_WORDS = new Set([
  'متجر',
  'المتجر',
  'محل',
  'المحل',
  'شركة',
  'شركه',
  'الشركة',
  'الشركه',
  'براند',
  'البراند',
]);

// Curated spellings — the brand words whose letter-by-letter
// transliteration would read wrong (نسيم -> 'nsym', بيتزا -> 'bytza').
// Matched as whole words, also behind ال (النسيم -> naseem).
const CURATED_WORDS: Record<string, string> = {
  'نسيم': 'naseem',
  'سترة': 'sitra',
  'ستره': 'sitra',
  'نبتة': 'nabta',
  'نبته': 'nabta',
  'درب': 'darb',
  'بيتزا': 'pizza',
};

// Arabic -> Latin transliteration, Egyptian-leaning (ج = g is NOT
// used: slugs read better with j, matching how these brands write
// themselves in Latin; ذ/ظ = z, ث = th, خ = kh, ش = sh, غ = gh).
// و and ي are contextual (see transliterateWord): word-initial they
// are consonants (w / y), inside a word they are the long vowels
// (o / i) — نور -> 'nor', ياسمين -> 'yasmin'.
const LETTER_MAP: Record<string, string> = {
  'ا': 'a',
  'أ': 'a',
  'إ': 'a',
  'آ': 'a',
  'ب': 'b',
  'ت': 't',
  'ث': 'th',
  'ج': 'j',
  'ح': 'h',
  'خ': 'kh',
  'د': 'd',
  'ذ': 'z',
  'ر': 'r',
  'ز': 'z',
  'س': 's',
  'ش': 'sh',
  'ص': 's',
  'ض': 'd',
  'ط': 't',
  'ظ': 'z',
  'ع': 'a',
  'غ': 'gh',
  'ف': 'f',
  'ق': 'q',
  'ك': 'k',
  'ل': 'l',
  'م': 'm',
  'ن': 'n',
  'ه': 'h',
  'ة': 'a',
  'ى': 'a',
  'ؤ': 'w',
  'ئ': 'y',
  'ء': '',
};

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EXTENDED_ARABIC_INDIC = '۰۱۲۳۴۵۶۷۸۹';

// Strip harakat/tanwin and tatweel so «نَسِيم» and «نسيــم» slug the
// same as «نسيم»; fold Arabic-Indic digits to Western 0-9.
const normalizeInput = (raw: string): string =>
  raw
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EXTENDED_ARABIC_INDIC.indexOf(d)));

const transliterateWord = (word: string): string => {
  let out = '';
  const chars = [...word];
  chars.forEach((ch, i) => {
    if (ch === 'و') {
      out += i === 0 ? 'w' : 'o';
    } else if (ch === 'ي') {
      out += i === 0 ? 'y' : 'i';
    } else if (LETTER_MAP[ch] !== undefined) {
      out += LETTER_MAP[ch];
    } else {
      // Latin letters, digits and anything else pass through; the
      // final slug pass lowercases and hyphenates what is left.
      out += ch;
    }
  });
  return out;
};

export function generateStoreSlug(brandName: string): string {
  if (!brandName) return '';
  const words = normalizeInput(brandName)
    .split(/[\s\-_/\\|·•،,;:()[\]{}'"«»]+/)
    .map((w) => w.trim())
    .filter(Boolean)
    .filter((w) => !FILLER_WORDS.has(w));

  const parts = words.map((word) => {
    const bare = word.startsWith('ال') && word.length > 3 ? word.slice(2) : word;
    const curated = CURATED_WORDS[word] ?? CURATED_WORDS[bare];
    if (curated) return curated;
    return transliterateWord(word);
  });

  const slug = parts
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (slug.length <= MAX_SLUG_LENGTH) return slug;
  return slug.slice(0, MAX_SLUG_LENGTH).replace(/-+$/g, '');
}

export default generateStoreSlug;
