// Sketch Order — Module 4 niche media engine (2026-12-19).
//
// One dependency-free module, three jobs:
//   1. Registry of VERIFIED catalog photos per niche/subStyle,
//      harvested from the existing product pools
//      (src/components/productPools.ts — Pexels ids that were
//      HEAD/GET-checked AND viewed 2026-12-12, no-women rule,
//      brand-logo rejects). Selection is by pool cycle-name subject
//      (e.g. POOL_FASHION entries named هودي/أوفر سايز feed
//      streetwear_oversized), round-robin across subjects. NO
//      invented URLs: every id below exists in its named pool; the
//      one extra id (car_care hero 28571826) is the verified
//      detailed-car-care template hero from studioData.ts.
//      Caveats: modest_editorial has no عباية-specific verified
//      photos in the catalog (no-women rule), so it uses garment /
//      editorial fashion photos; car_care's pool is thin (engine /
//      oil-service photos + the detailing hero) because the
//      automotive pool is mostly whole cars, which are banned here.
//   2. Deterministic per-template selection: hash(template slug)
//      picks hero / secondary (!= hero) / product photos, so every
//      template shows a different-but-stable slice of the niche.
//   3. analyzeNicheLocally — Arabic/English keyword classifier +
//      suggestion bank. This is the 100% fallback for
//      POST /api/brand-preview/analyze-niche (no GEMINI_API_KEY,
//      Gemini timeout/error/invalid JSON) and the smartComplete
//      suggestion source in the merge. The API handler imports this
//      module server-side, so it must stay free of React/browser
//      imports; the client only ever dynamic-imports it (lazy
//      chunk — never in the entry/store bundle, see
//      lib/brandPreviewRegistry.ensureNicheEngineLoaded).

export type BrandPreviewNiche =
  | 'fashion'
  | 'food'
  | 'perfume'
  | 'electronics'
  | 'footwear'
  | 'jewelry'
  | 'watches'
  | 'plants_home'
  | 'beauty'
  | 'books'
  | 'kids'
  | 'pets'
  | 'fitness'
  | 'handmade'
  | 'digital'
  | 'car_care'
  | 'general';

export type BrandPreviewSubStyle =
  | 'streetwear_oversized'
  | 'classic_atelier'
  | 'modest_editorial'
  | 'culinary_dark'
  | 'specialty_coffee'
  | 'oriental_oud'
  | 'fresh_luxury'
  | 'gaming_setup'
  | 'minimal_tech'
  | 'sneaker_street'
  | 'classic_leather'
  | 'gold_luxury'
  | 'minimal_silver'
  | 'classic_watch'
  | 'smart_watch'
  | 'botanical_calm'
  | 'home_decor'
  | 'skincare_clean'
  | 'glam_beauty'
  | 'literary_classic'
  | 'educational'
  | 'playful_kids'
  | 'kids_fashion'
  | 'pet_care'
  | 'gym_performance'
  | 'sportswear'
  | 'artisan_craft'
  | 'saas_digital'
  | 'courses'
  | 'car_detailing'
  | 'general_store';

export const BRAND_PREVIEW_NICHES: readonly BrandPreviewNiche[] = [
  'fashion', 'food', 'perfume', 'electronics', 'footwear', 'jewelry',
  'watches', 'plants_home', 'beauty', 'books', 'kids', 'pets',
  'fitness', 'handmade', 'digital', 'car_care', 'general',
];

export const SUB_STYLES_BY_NICHE: Record<
  BrandPreviewNiche,
  readonly BrandPreviewSubStyle[]
> = {
  fashion: ['streetwear_oversized', 'classic_atelier', 'modest_editorial'],
  food: ['culinary_dark', 'specialty_coffee'],
  perfume: ['oriental_oud', 'fresh_luxury'],
  electronics: ['gaming_setup', 'minimal_tech'],
  footwear: ['sneaker_street', 'classic_leather'],
  jewelry: ['gold_luxury', 'minimal_silver'],
  watches: ['classic_watch', 'smart_watch'],
  plants_home: ['botanical_calm', 'home_decor'],
  beauty: ['skincare_clean', 'glam_beauty'],
  books: ['literary_classic', 'educational'],
  kids: ['playful_kids', 'kids_fashion'],
  pets: ['pet_care'],
  fitness: ['gym_performance', 'sportswear'],
  handmade: ['artisan_craft'],
  digital: ['saas_digital', 'courses'],
  car_care: ['car_detailing'],
  general: ['general_store'],
};

export const DEFAULT_SUB_STYLE: Record<BrandPreviewNiche, BrandPreviewSubStyle> =
  Object.fromEntries(
    BRAND_PREVIEW_NICHES.map((niche) => [niche, SUB_STYLES_BY_NICHE[niche][0]]),
  ) as Record<BrandPreviewNiche, BrandPreviewSubStyle>;

/** Preview niche -> CustomStoreConfig['niche'] value stamped on
 *  Studio/Buy carry-over (the config taxonomy predates Module 4). */
export const CONFIG_NICHE_BY_PREVIEW_NICHE: Record<BrandPreviewNiche, string> = {
  fashion: 'fashion',
  food: 'food',
  perfume: 'perfume',
  electronics: 'electronics',
  footwear: 'shoes',
  jewelry: 'jewelry',
  watches: 'watches',
  plants_home: 'plants',
  beauty: 'beauty',
  books: 'books',
  kids: 'kids',
  pets: 'pets',
  fitness: 'fitness',
  handmade: 'handmade',
  digital: 'digital',
  car_care: 'automotive',
  general: 'general',
};

export function isBrandPreviewNiche(value: unknown): value is BrandPreviewNiche {
  return (
    typeof value === 'string' &&
    (BRAND_PREVIEW_NICHES as readonly string[]).includes(value)
  );
}

export function isValidSubStyle(
  niche: BrandPreviewNiche,
  value: unknown,
): value is BrandPreviewSubStyle {
  // Total over untrusted input: an unknown niche id (future/stale
  // stored meta) has no subStyles — never throw on it.
  if (!isBrandPreviewNiche(niche)) return false;
  return (
    typeof value === 'string' &&
    (SUB_STYLES_BY_NICHE[niche] as readonly string[]).includes(value)
  );
}

/** Valid subStyle for the niche, else the niche default. Total:
 *  an unknown niche id normalizes to the general default. */
export function normalizeSubStyle(
  niche: BrandPreviewNiche,
  value: unknown,
): BrandPreviewSubStyle {
  if (!isBrandPreviewNiche(niche)) return DEFAULT_SUB_STYLE.general;
  return isValidSubStyle(niche, value) ? value : DEFAULT_SUB_STYLE[niche];
}

// ---------------------------------------------------------------------------
// Photo registry — Pexels ids harvested from productPools (see header).
// URL form is byte-identical to the pool's own pexelsUrl().
// ---------------------------------------------------------------------------

const pexelsUrl = (id: number): string =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=800`;

export const NICHE_MEDIA_REGISTRY: Record<
  BrandPreviewNiche,
  Partial<Record<BrandPreviewSubStyle, readonly number[]>>
> = {
  fashion: {
    // POOL_FASHION: بنطلون كارجو بقصة واسعة، تيشيرت قطن أسود بقصة أوفر سايز، تيشيرت قطن أوفر سايز — أبيض، تيشيرت قطن بطبعة جرافيك، سنيكرز رانر للستريت اليومي، سويت شيرت قطن بقصة مريحة، هودي أوفر سايز بطبعة جرافيك، هودي قطن ثقيل بسحاب أمامي
    streetwear_oversized: [18089951, 11447245, 6311629, 8499297, 21050246, 5319570, 29052460, 2016146, 15779643, 6311585, 5319493, 11048341, 12204425, 1183275, 8217507, 1750564, 14461018, 8217520, 4662513, 35265418],
    // POOL_FASHION: بدلة رجالي كلاسيك كاملة — صوف إيطالي، بنطلون قماش رجالي بقصة مستقيمة، تريكو بياقة دائرية، جاكيت جلد بتصميم كلاسيك، جاكيت جينز كلاسيك بجيوب أمامية، قميص جينز كلاسيك بأزرار، قميص كتان بقصة مريحة
    classic_atelier: [6206930, 5342614, 7446945, 31618282, 8498401, 5147458, 36510875, 4584094, 31941613, 5146633, 2897533, 7562181, 7653835, 3855986, 9637439, 2866082, 9681352, 7237042, 3967060, 37105842],
    // POOL_FASHION: بنطلون قماش رجالي بقصة مستقيمة، تريكو بياقة دائرية، جاكيت كاجوال رجالي بقصة مريحة، طقم خروج كاجوال بستايل نظيف، قميص جينز كلاسيك بأزرار، قميص كتان بقصة مريحة
    modest_editorial: [6206930, 31618282, 8498401, 10378768, 5951324, 36510875, 17352721, 19216645, 7562178, 5319568, 20640270, 8755803, 7989035, 31779986, 19375663, 13397816, 6745301, 14558634, 35568706, 16154368],
  },
  food: {
    // POOL_FOOD: برجر سماش دبل — بيف بلدي، بلاتر سوشي وساشيمي فاخر — 18 قطعة، بيتزا مارجريتا، ستيك بلاك أنجوس مدخن، شاورما دجاج، شاورما لحم، طبق مشويات مشكل، كومبو فرايد تشيكن، كيك شوكولاتة بلجيكية
    culinary_dark: [13749941, 2323398, 9194502, 29538417, 14391207, 33101874, 15913640, 37322775, 36691311, 36782576, 11463204, 10065177, 29538419, 26575530, 13823476, 5779364, 12123662, 36683020, 36869518, 11463203],
    // POOL_FOOD: بن مختص إثيوبي 250جم — تحميص متوسط، شاي أخضر ياباني 100جم — أوراق كاملة، شاي أولونج صيني 100جم، طقم إبريق شاي زجاجي — 4 أكواب، قهوة عربية بالهيل 500جم، كوب سيراميك يدوي — تصميم ريترو
    specialty_coffee: [209386, 9050557, 33784550, 34715587, 8952192, 7596842, 33614489, 4915553, 7439194, 8951767, 6545367, 37478418, 35447788, 2396220, 29269635, 37478419, 8951983, 24035355, 10357545, 894696],
  },
  perfume: {
    // POOL_PERFUME: عطر جلد وعنبر، عطر شرقي فاخر، عطر شرقي مركز، عطر عنبر
    oriental_oud: [13767417, 33820349, 14238877, 36482359, 11711835, 12053221, 16521922, 11482448, 230778, 36355219, 8450466, 7814535],
    // POOL_PERFUME: بوكيه ورد معطر، طقم عطور فاخرة، عطر زهري فاخر 100مل، عطر فاخر 100مل، عطر ورد بلغاري 100مل — أو دو برفان، مجموعة عطور، مجموعة هدايا عطور 3×30مل
    fresh_luxury: [8450248, 7702669, 6305089, 16239693, 16689203, 15097440, 14297662, 15096784, 33820362, 1190829, 29395415, 37127787, 6310590, 19981303, 36271649, 36271650, 12456270, 8796359, 264819],
  },
  electronics: {
    // POOL_ELECTRONICS: سماعات أذن لاسلكية بعلبة شحن، سماعات رأس احترافية، سماعات سلكية، سماعات لاسلكية، سماعة بلوتوث لاسلكية بعزل ضوضاء، سماعة بلوتوث محمولة، سيت-أب جيمنج متكامل، مايك بودكاست احترافي
    gaming_setup: [3394650, 8534088, 302655, 6867253, 3921839, 9154413, 5310538, 16114809, 7772549, 7156886, 8198616, 7054533, 11889672, 8000600, 34241799, 5833747, 8038326, 34291901, 8476438, 30981657],
    // POOL_ELECTRONICS: باور بانك 20000mAh شحن سريع 22.5W، ساعة ذكية، لابتوب أعمال، لابتوب أعمال خفيف — بروسيسور i5 ورام 16GB، موبايل ذكي، موبايل ذكي برو، موبايل ذكي بشاشة كبيرة، موبايل ذكي — أبيض، موبايل ذكي — أزرق داكن، موبايل فئة عليا 256GB — كاميرا 108MP، موبايلان ذكيان
    minimal_tech: [6326380, 3710536, 19495439, 9584702, 19760441, 3206123, 5222703, 5447321, 5792874, 5647269, 16277742, 8052619, 3850209, 19495454, 12516275, 36763333, 18178394, 15674438, 17668053, 7256419],
  },
  footwear: {
    // POOL_SHOES: سنيكرز أبيض كلاسيك، سنيكرز جلد، سنيكرز رانر أبيض وأحمر، سنيكرز رانر أحمر وأبيض، سنيكرز رياضي، سنيكرز رياضي أسود، سنيكرز ستريت، سنيكرز ستريت أبيض
    sneaker_street: [5036939, 7879928, 5725543, 5088556, 5088560, 2529148, 19281814, 27113469, 27100548, 27113466, 3250716, 18549540, 9775476, 13894590, 3889627, 14108062, 16069736, 7904075, 2329940, 2244954],
    // POOL_SHOES: بوت جلد شتوي، حذاء جلد كلاسيك، حذاء رسمي جلد طبيعي، حذاء سكيت جلد
    classic_leather: [5264896, 11911858, 13611901, 26902743, 298864, 13453237, 9992898, 5699798, 7000747, 28387105, 34621983],
  },
  jewelry: {
    // POOL_JEWELRY: حلق ذهب، خاتم ذهب عيار 18 بتصميم مينيمال، سلاسل ذهب، سلاسل ذهب متعددة، سوار ذهب، سوار ذهب مرصع بالألماس، طقم ذهب هندي
    gold_luxury: [9953654, 17368716, 29557145, 8105129, 12124617, 34399143, 12194347, 7178211, 7679824, 14111400, 8105116, 34399142],
    // POOL_JEWELRY: حلق حجر أزرق، خواتم حجر، سوار ألماس، سوار لؤلؤ، قلادة ألماس، قلادة فضة
    minimal_silver: [12155985, 17368480, 13292670, 29013500, 7134458, 16702311, 12124658, 12194345, 11476473, 7679654, 7102123, 6993818],
  },
  watches: {
    // POOL_WATCHES: ساعة ذهب فاخرة، ساعة ذهبية فاخرة، ساعة رياضية، ساعة ستيل فضية، ساعة كرونوغراف ستيل — ميناء أزرق، ساعة كلاسيك بميناء أزرق — إصدار الغروب، ساعة كلاسيك جلد، ساعة كلاسيك سوداء، ساعة كلاسيك سوداء — ميناء أسود، ساعة ميناء أبيض، ساعة ميناء أزرق
    classic_watch: [4235659, 19810840, 15269636, 36475269, 36271648, 30533334, 36172131, 18271276, 13009536, 5656590, 7528505, 31321625, 25485118],
    // POOL_WATCHES: ساعة ذكية، ساعة ذكية برو — شاشة AMOLED وتتبع صحي، ساعة ذكية بيضاء — شاشة لمس، ساعة ذكية للتداول، ساعة كرونوغراف ستيل — ميناء أزرق، ساعة كلاسيك سوداء
    smart_watch: [4041181, 6612158, 4914597, 12843529, 39076645, 19943175, 4235659, 18271276],
  },
  plants_home: {
    // POOL_PLANTS: أصيص سيراميك يدوي — لون طيني، ركن نباتات منزلي، شتلات خضروات، مزهرية مع نبتة، نبات استوائي، نبات بوتس متدلي — نبات معلق، نبات مونستيرا في أصيص سيراميك، نباتات زينة متنوعة، نباتات عصارية، نبتة زينة
    botanical_calm: [4019278, 5598263, 12490134, 2676752, 7658760, 34673921, 37347929, 6758778, 14608169, 18063065, 4846104, 12935672, 28867402, 29198575, 169523, 33964571, 27565261, 7214171, 5598279, 4947376],
    // POOL_FURNITURE: طاولة قهوة دائرية خشب بلوط، كرسي استرخاء أسود، كرسي خشبي كلاسيك، كرسي لاونج نورديك مريح — قماش بوكليه، كرسي مودرن أسود، كنبة 3 مقاعد قماش — رمادي فاتح، كنبة برتقالي مودرن، كنبة رمادي + طاولة قهوة، كنبة رمادي مودرن، كنبة مخمل أخضر، لوحة جدارية، مزهرية سيراميك، مصباح طاولة مودرن بقاعدة رخام
    home_decor: [33646085, 9899869, 35433012, 6969833, 7291905, 32559174, 7214165, 28946852, 12289393, 12281851, 10418903, 30909748, 6598707, 6758347, 4119837, 12184684, 8135269, 20095428, 10322820, 12281854],
  },
  beauty: {
    // POOL_BEAUTY: سيروم فيتامين C للتفتيح والنضارة 30مل، سيروم وجه، طقم عناية 3 قطع، طقم عناية بالبشرة، طقم عناية متكامل، كريم مرطب، كريم وجه، لوشن جسم، ماسك شعر، ماسك طين وردي — 75مل
    skincare_clean: [27357181, 13794474, 7797107, 7691108, 6767763, 7262763, 8490089, 6847828, 13794473, 27544672, 13573724, 7691166, 9146369, 6847843, 4093364, 7796457, 27544670, 8101149, 6690233, 8100777],
    // POOL_BEAUTY: باليت مكياج نيود احترافية 12 لون، طقم أحمر شفاه، طقم فرش مكياج، طقم مكياج كامل
    glam_beauty: [3873691, 7810640, 4702570, 7290613, 7290657, 7810572, 1339340, 13599849, 3873687, 7810600, 18515354, 7290181, 21308523, 7810601, 17156387, 7290687, 32388553, 34321279, 6785042, 13714626],
  },
  books: {
    // POOL_BOOKS: رواية «ظل الريح» — كارلوس زافون، رواية غموض، رواية مشوقة، كتاب شعر، كتاب قصص قصيرة، كتب كلاسيكية قديمة، مكتبة كلاسيكية
    literary_classic: [5535288, 11164448, 22717411, 37330359, 38323235, 32477664, 20738274, 9572372, 33744583, 3747523, 8566992, 3747517, 4440123, 7798977, 9572370, 4861352, 17392547, 3952079, 14284951, 4503950],
    // POOL_BOOKS: كتاب تلوين للأطفال — رسومات ممتعة، كتاب طبخ شرقي — 200 وصفة، كتب تطوير الذات، مجموعة كتب أطفال، موسوعة المعرفة
    educational: [12314820, 18132679, 3747500, 16263864, 32290329, 19203247, 256541, 6333726, 1370292, 9572619, 6731908, 3747526, 3952084, 19027156, 6855103, 697673, 29799341, 15248361, 11764419],
  },
  kids: {
    // POOL_TOYS: ألعاب روبوت وسيارات ملونة، سيارة لعبة كلاسيكية، طقم ألوان وفرش رسم للأطفال، طقم مكعبات بناء كبير، قطار خشبي تعليمي، لعبة حلقات ترتيب، لعبة دوارة، لعبة لوحية عائلية، مجسمات أبطال، مكعبات بناء ملونة
    playful_kids: [8832849, 7309879, 5208692, 4114594, 3928164, 3939167, 8294688, 7269679, 8294666, 13726611, 8294616, 7269677, 8036835, 4973821, 32737879, 3939173, 8294604, 14495298, 8294564, 16253626],
    // POOL_FASHION: تيشيرت أطفال قطن
    kids_fashion: [34191319, 5560032, 6437596, 38000176, 6437544, 5623673, 5559993, 5483749, 3371377, 5560028, 6437597, 9486174, 6437836, 7114216, 19499624, 6958619, 31485052, 18310498, 6958562, 8421912],
  },
  pets: {
    // POOL_PETS: بيت قطط، رمل قطط، سرير حيوانات مريح، سرير قطط، شامبو حيوانات لطيف — بدون دموع، شامبو قطط، طعام قطط، طعام قطط جاف، طعام كلاب جاف 3كجم — دجاج وأرز، طعام كلاب فاخر، طقم ألعاب قطط، طوق كلب جلد، فرشاة حيوانات، فيتامينات حيوانات، كرة لعب للكلاب، لعبة كلب، لعبة كلب مطاطية مقاومة للمضغ، مكافآت كلاب، هودي كلب
    pet_care: [33770690, 19449515, 10686019, 28273847, 130764, 16465592, 15016127, 13872128, 9553313, 29807283, 17685171, 9667126, 20247789, 32577691, 4588011, 7789449, 3885949, 31236063, 17175991, 16465595],
  },
  fitness: {
    // POOL_FITNESS: حزام رفع أثقال جلد، ساعة رياضية لتتبع اللياقة، مالتي فيتامين يومي 60 كبسولة، واي بروتين كونسنتريت 1كجم — شوكولاتة
    gym_performance: [7690452, 4164463, 13534590, 14691505, 4378331, 4164765, 3850730, 31406910, 4378524, 6390236, 3850688, 30707908, 4110186, 5312212, 3850727, 14073657, 4378601, 4164849, 3850749, 437038],
    // POOL_FITNESS: بنطلون تدريب جوجر، تيشيرت أداء رياضي، تيشيرت تدريب أبيض، تيشيرت تدريب أسود، تيشيرت رياضي قطن، حذاء جري احترافي، شورت تدريب رياضي، شورت سباحة رياضي، طقم تدريب هودي + بنطلون، هودي تدريب أوفرسايز، هودي جيم قطن
    sportswear: [8148576, 5741774, 4429098, 8217410, 4665741, 8532638, 8217419, 7199596, 35055935, 23105762, 27693554, 1391464, 8159073, 34003822, 5319311, 4597320, 14215697, 21939625, 33891062, 7870231],
  },
  handmade: {
    // POOL_HANDMADE: خاتم حجر يدوي، خاتم ذهب يدوي، شمعة عطرية، شمعة يدوية، شمعة يدوية معطرة، شموع زينة، طبق تقديم سيراميك — 30 سم، طقم شموع معطرة، طقم علب هدايا، علب هدايا، علبة هدية فاخرة، علبة هدية يدوية، كوب سيراميك حجري — 350مل، مج سيراميك يدوي، مزهرية خشبية مع نبتة خضراء، مزهرية زجاج، وعاء سيراميك يدوي — تشطيب حجري
    artisan_craft: [29286720, 942797, 11537248, 13736111, 6634653, 20192214, 6045714, 6045700, 5632349, 5782711, 13395697, 35505880, 7615813, 8767264, 28933799, 7185789, 94843, 4611612, 5386660, 12773634],
  },
  digital: {
    // POOL_DIGITAL: اشتراك أدوات ذكاء اصطناعي — شهر، اشتراك بث أفلام ومسلسلات — سنة، اشتراك مساعد برمجة ذكي — شهر، طقم عمل رقمي، قالب إدارة مشاريع، قالب تصميم، قالب متجر إلكتروني، لوحة تحليلات متقدمة، محطة عمل رقمية
    saas_digital: [12537427, 34803983, 33312297, 19197872, 8453801, 7109314, 7046164, 8489013, 6914339, 25630351, 16129703, 7234215, 10782402, 7511750, 35501997, 5428640, 12899110, 4087470, 13664517, 943096],
    // POOL_DIGITAL: كتاب إلكتروني — وصفات، كورس إدارة أعمال، كورس برمجة، كورس برمجة متقدم، كورس بودكاست، كورس تحليل بيانات، كورس تطبيقات موبايل، كورس تعليمي للأطفال، كورس عمل عن بعد، كورس كتابة سريعة
    courses: [669615, 38493044, 7319189, 577585, 5676664, 6373165, 1750566, 8199246, 20955062, 34803987, 590016, 10660626, 8250994, 34212896, 6345359, 6373216, 30237151, 5940708, 7793662, 19055620],
  },
  car_care: {
    // POOL_AUTOMOTIVE (engine/oil-service only; whole cars excluded) + detailed-car-care verified hero 28571826: خدمة تغيير زيت محرك، سير محرك + بكرات
    car_detailing: [28571826, 8986146, 8470679, 4489771, 8478262, 10490623, 8478261],
  },
  general: {
    // POOL_GENERAL: تيشيرت قطن بطبعة جرافيك، سماعة بلوتوث محمولة — صوت قوي، سنيكرز رانر أحمر وأبيض، سيروم فيتامين C للتفتيح والنضارة 30مل، عطر ورد بلغاري 100مل — أو دو برفان، نبات مونستيرا في أصيص سيراميك، وعاء سيراميك يدوي — تشطيب حجري
    general_store: [18542244, 3116018, 12035710, 28406043, 35035858, 10353778, 37364853, 374114, 5132938, 6387845, 34089129, 37726236, 18197873, 36731506, 1034653, 19405827, 13964620, 32817141, 11021570, 18368134],
  },
};

/** All photo URLs for a niche/subStyle (falls back to the niche's
 *  default subStyle pool, then any pool of the niche). */
export function nicheMediaPool(
  niche: BrandPreviewNiche,
  subStyle?: BrandPreviewSubStyle | string | null,
): string[] {
  const bySub = NICHE_MEDIA_REGISTRY[niche];
  if (!bySub) return [];
  const wanted = normalizeSubStyle(niche, subStyle);
  const ids =
    bySub[wanted] ??
    bySub[DEFAULT_SUB_STYLE[niche]] ??
    Object.values(bySub).find((pool) => pool && pool.length > 0) ??
    [];
  return [...new Set(ids)].map(pexelsUrl);
}

/** FNV-1a — stable across sessions/devices, no Math.random anywhere. */
export function hashTemplateSlug(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Murmur3 fmix32 finalizer. Raw FNV-1a low bits are correlated for
 * similar slugs (hash % poolSize / stride walks cluster neighbouring
 * templates onto the same photos and identical product sets); the
 * avalanche mix spreads every bit before seeding the shuffle.
 */
function mixHash(hash: number): number {
  let h = hash >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** mulberry32 — tiny deterministic PRNG seeded from the mixed hash. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t ^= (t + Math.imul(t ^ (t >>> 7), t | 61)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded Fisher-Yates permutation of [0, size): every pool photo
 *  exactly once, order fully determined by the seed. */
function seededShuffle(size: number, seed: number): number[] {
  const order = Array.from({ length: size }, (_, i) => i);
  const random = seededRandom(seed);
  for (let i = size - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = order[i] as number;
    order[i] = order[j] as number;
    order[j] = tmp;
  }
  return order;
}

export interface NicheMediaSelection {
  hero: string;
  secondary: string;
  products: string[];
  poolSize: number;
}

/**
 * Deterministic diverse slice for one template: a seeded shuffle of
 * the whole pool (seed = template slug + niche + subStyle, hash
 * avalanche-mixed so neighbouring slugs do not cluster on the same
 * photos). Hero, secondary and products are consecutive shuffle
 * slots — zero duplicates within a render while the pool has enough
 * photos. Small pools (car_care 7, smart_watch 8) cycle into fresh
 * reshuffles (new seed per cycle, boundary repeat swapped away) so
 * every requested product slot fills; repeats then only occur once
 * slots exceed pool size, never adjacently. Same slug + niche
 * always yields the same slice. Null only when the niche has no
 * pool at all.
 */
export function nicheMediaForTemplate(input: {
  niche: BrandPreviewNiche;
  subStyle?: BrandPreviewSubStyle | string | null;
  /** Template slug/id (StudioTemplateMeta.id is the slug). */
  templateSlug: string;
  productCount?: number;
}): NicheMediaSelection | null {
  const pool = nicheMediaPool(input.niche, input.subStyle);
  if (pool.length === 0) return null;
  const wanted = Math.max(0, Math.min(12, input.productCount ?? 6));
  const seed = mixHash(
    hashTemplateSlug(
      `${input.templateSlug}|${input.niche}|${normalizeSubStyle(input.niche, input.subStyle)}`,
    ),
  );
  const order = seededShuffle(pool.length, seed);
  const hero = pool[order[0] as number] as string;
  const secondary = pool[(order[1] ?? order[0]) as number] as string;
  const products: string[] = [];
  // First cycle: shuffle slots after hero/secondary (pool <= 2 has
  // no spare slot, so products start from the last slot).
  let cycle = order.slice(order.length > 2 ? 2 : order.length - 1);
  let cycleNo = 0;
  while (products.length < wanted) {
    for (const idx of cycle) {
      if (products.length >= wanted) break;
      products.push(pool[idx] as string);
    }
    if (products.length >= wanted) break;
    // Reshuffle for the next cycle; swap the head away if it would
    // repeat the previous product adjacently.
    cycleNo += 1;
    cycle = seededShuffle(pool.length, mixHash(seed ^ (cycleNo * 0x9e3779b9)));
    if (
      pool.length > 1 &&
      pool[cycle[0] as number] === products[products.length - 1]
    ) {
      const tmp = cycle[0] as number;
      cycle[0] = cycle[1] as number;
      cycle[1] = tmp;
    }
  }
  return { hero, secondary, products, poolSize: pool.length };
}

// ---------------------------------------------------------------------------
// Suggestion bank — smartComplete + local-analysis copy. Prices are
// realistic EGP starting points (50..50000), always editable by the
// merchant after they land in Studio; nothing here is published as a
// real offer until the merchant keeps it.
// ---------------------------------------------------------------------------

export interface NicheSuggestionProduct {
  title: string;
  price: number;
  category?: string;
  description?: string;
}

export interface NicheSuggestions {
  heroTitle: string;
  description: string;
  accentColor: string;
  categories: string[];
  products: NicheSuggestionProduct[];
}

interface NicheBankEntry extends Omit<NicheSuggestions, 'heroTitle'> {
  /** Default headline; subStyle overrides below where they differ. */
  heroTitle: string;
  heroTitleBySubStyle?: Partial<Record<BrandPreviewSubStyle, string>>;
  /** One-line Arabic brief stored as nicheBrief. */
  briefAr: string;
}

const NICHE_BANK: Record<BrandPreviewNiche, NicheBankEntry> = {
  fashion: {
    heroTitle: 'ستايلك يبدأ من هنا',
    heroTitleBySubStyle: {
      streetwear_oversized: 'أوفر سايز على مزاجك',
      classic_atelier: 'أناقة كلاسيك بتفاصيل مظبوطة',
      modest_editorial: 'حشمة وأناقة في كل قطعة',
    },
    description: 'تشكيلة ملابس مختارة بعناية — خامات مريحة وقصّات تناسب كل يوم، مع توصيل سريع ودفع عند الاستلام.',
    accentColor: '#111827',
    categories: ['الأكثر مبيعاً', 'هوديز وسويت شيرت', 'بنطلونات', 'تيشيرتات'],
    briefAr: 'متجر ملابس وأزياء',
    products: [
      { title: 'هودي أوفر سايز قطن ثقيل', price: 850, category: 'هوديز وسويت شيرت' },
      { title: 'تيشيرت قطن أوفر سايز', price: 450, category: 'تيشيرتات' },
      { title: 'بنطلون وايد ليج بقصة واسعة', price: 780, category: 'بنطلونات' },
      { title: 'سويت شيرت ميلتون بقصة مريحة', price: 640, category: 'هوديز وسويت شيرت' },
      { title: 'بنطلون كارجو بجيوب جانبية', price: 820, category: 'بنطلونات' },
      { title: 'طقم خروج كاجوال قطعتين', price: 1100, category: 'الأكثر مبيعاً' },
    ],
  },
  food: {
    heroTitle: 'طعم يستاهل التجربة',
    heroTitleBySubStyle: {
      culinary_dark: 'من المطبخ لحد بابك',
      specialty_coffee: 'قهوة مختصة على أصولها',
    },
    description: 'أصناف طازجة بتتحضّر يوم بيوم من مكونات مختارة — اطلب دلوقتي وخلي الطعم يوصل لحد عندك.',
    accentColor: '#B45309',
    categories: ['الأكثر طلباً', 'أطباق رئيسية', 'مشروبات', 'حلويات'],
    briefAr: 'متجر أكل ومشروبات',
    products: [
      { title: 'برجر سماش دبل — بيف بلدي', price: 185, category: 'أطباق رئيسية' },
      { title: 'بيتزا مارجريتا على الحطب', price: 220, category: 'أطباق رئيسية' },
      { title: 'بن مختص 250جم — تحميص متوسط', price: 320, category: 'مشروبات' },
      { title: 'ماتشا لاتيه مثلج', price: 140, category: 'مشروبات' },
      { title: 'كيك شوكولاتة بلجيكية', price: 160, category: 'حلويات' },
      { title: 'كومبو فرايد تشيكن', price: 260, category: 'الأكثر طلباً' },
    ],
  },
  perfume: {
    heroTitle: 'عطرك.. توقيعك',
    heroTitleBySubStyle: {
      oriental_oud: 'عود وعنبر بثبات يدوم',
      fresh_luxury: 'انتعاش فاخر كل يوم',
    },
    description: 'عطور مركّزة بثبات عالٍ وفوحان واضح — اختار عطرك المفضل وخلي حضورك يسبقك.',
    accentColor: '#92400E',
    categories: ['عطور رجالي', 'عطور حريمي', 'عود وبخور', 'طقم هدايا'],
    briefAr: 'متجر عطور وعود',
    products: [
      { title: 'عطر عود شرقي مركز 100مل', price: 1450, category: 'عود وبخور' },
      { title: 'عطر عنبر وجلد 100مل', price: 1650, category: 'عطور رجالي' },
      { title: 'عطر زهري فاخر 100مل', price: 1350, category: 'عطور حريمي' },
      { title: 'مجموعة هدايا عطور 3×30مل', price: 1200, category: 'طقم هدايا' },
      { title: 'بخور عود طبيعي 50جم', price: 650, category: 'عود وبخور' },
      { title: 'مسك أبيض مركز 50مل', price: 550, category: 'الأكثر مبيعاً' },
    ],
  },
  electronics: {
    heroTitle: 'تقنية على قد احتياجك',
    heroTitleBySubStyle: {
      gaming_setup: 'سيت-أب جيمنج من غير تنازل',
      minimal_tech: 'أجهزة ذكية بأسعار واضحة',
    },
    description: 'إلكترونيات وإكسسوارات أصلية بضمان — قارن، اختار، واطلب بتوصيل سريع ودفع عند الاستلام.',
    accentColor: '#2563EB',
    categories: ['سماعات', 'موبايلات', 'لابتوبات', 'إكسسوارات'],
    briefAr: 'متجر إلكترونيات وتقنية',
    products: [
      { title: 'سماعة بلوتوث بعزل ضوضاء', price: 1850, category: 'سماعات' },
      { title: 'كيبورد ميكانيكي RGB', price: 1650, category: 'إكسسوارات' },
      { title: 'ماوس جيمنج لاسلكي', price: 950, category: 'إكسسوارات' },
      { title: 'باور بانك 20000mAh شحن سريع', price: 650, category: 'إكسسوارات' },
      { title: 'لابتوب أعمال خفيف — رام 16GB', price: 24500, category: 'لابتوبات' },
      { title: 'ساعة ذكية بشاشة AMOLED', price: 2600, category: 'إكسسوارات' },
    ],
  },
  footwear: {
    heroTitle: 'خطوتك تبدأ من هنا',
    heroTitleBySubStyle: {
      sneaker_street: 'سنيكرز يليق على ستايلك',
      classic_leather: 'جلد طبيعي يدوم معاك',
    },
    description: 'أحذية وسنيكرز بمقاسات كاملة وخامات مريحة للمشي اليومي — اختار مقاسك واطلب دلوقتي.',
    accentColor: '#DC2626',
    categories: ['سنيكرز', 'أحذية جلد', 'رياضي', 'بوت'],
    briefAr: 'متجر أحذية وسنيكرز',
    products: [
      { title: 'سنيكرز ستريت أبيض', price: 1650, category: 'سنيكرز' },
      { title: 'سنيكرز رانر خفيف للجري', price: 1450, category: 'رياضي' },
      { title: 'حذاء جلد طبيعي كلاسيك', price: 1350, category: 'أحذية جلد' },
      { title: 'بوت جلد شتوي', price: 1750, category: 'بوت' },
      { title: 'حذاء كاجوال يومي مريح', price: 1050, category: 'الأكثر مبيعاً' },
      { title: 'شراب رياضي قطن — 3 أزواج', price: 180, category: 'إكسسوارات' },
    ],
  },
  jewelry: {
    heroTitle: 'لمعة تستاهلها',
    heroTitleBySubStyle: {
      gold_luxury: 'دهب بتصميم يليق بيك',
      minimal_silver: 'تفاصيل صغيرة.. حضور كبير',
    },
    description: 'مجوهرات وإكسسوارات بتصميمات راقية وتشطيب نظيف — قطعة لكل مناسبة وهدية لكل ذوق.',
    accentColor: '#B45309',
    categories: ['خواتم', 'سلاسل', 'أساور', 'طقم هدايا'],
    briefAr: 'متجر مجوهرات ودهب',
    products: [
      { title: 'خاتم دهب عيار 18 مينيمال', price: 8500, category: 'خواتم' },
      { title: 'سلسلة دهب بتصميم ناعم', price: 6200, category: 'سلاسل' },
      { title: 'سوار دهب مرصع', price: 4800, category: 'أساور' },
      { title: 'قلادة فضة بحجر', price: 1450, category: 'سلاسل' },
      { title: 'حلق دهب كلاسيك', price: 3900, category: 'الأكثر مبيعاً' },
      { title: 'طقم هدية مجوهرات', price: 5500, category: 'طقم هدايا' },
    ],
  },
  watches: {
    heroTitle: 'وقتك.. بأناقة',
    heroTitleBySubStyle: {
      classic_watch: 'ساعة كلاسيك تكمل حضورك',
      smart_watch: 'ساعة ذكية على معصمك',
    },
    description: 'ساعات بتصميمات كلاسيك وذكية وتشطيب فاخر — اختار ساعتك واطلبها بتوصيل سريع.',
    accentColor: '#334155',
    categories: ['ساعات كلاسيك', 'ساعات ذكية', 'إكسسوارات'],
    briefAr: 'متجر ساعات',
    products: [
      { title: 'ساعة كرونوغراف ستيل — ميناء أزرق', price: 4200, category: 'ساعات كلاسيك' },
      { title: 'ساعة كلاسيك جلد طبيعي', price: 3400, category: 'ساعات كلاسيك' },
      { title: 'ساعة ذكية بشاشة AMOLED', price: 2600, category: 'ساعات ذكية' },
      { title: 'ساعة ذهبية فاخرة', price: 9800, category: 'ساعات كلاسيك' },
      { title: 'ساعة رياضية لتتبع اللياقة', price: 1450, category: 'ساعات ذكية' },
      { title: 'حزام ساعة جلد بديل', price: 350, category: 'إكسسوارات' },
    ],
  },
  plants_home: {
    heroTitle: 'بيتك أخضر وأهدى',
    heroTitleBySubStyle: {
      botanical_calm: 'نباتات تضيف حياة لبيتك',
      home_decor: 'ديكور يغيّر شكل المكان',
    },
    description: 'نباتات وديكور منزلي مختار بعناية — قطع بسيطة تعمل فرق كبير في أي ركن.',
    accentColor: '#15803D',
    categories: ['نباتات داخلية', 'أصص ومزهريات', 'ديكور', 'أدوات زراعة'],
    briefAr: 'متجر نباتات وديكور منزلي',
    products: [
      { title: 'نبات مونستيرا في أصيص سيراميك', price: 420, category: 'نباتات داخلية' },
      { title: 'نبات بوتس متدلي', price: 180, category: 'نباتات داخلية' },
      { title: 'أصيص سيراميك يدوي', price: 260, category: 'أصص ومزهريات' },
      { title: 'طقم أدوات زراعة 5 قطع', price: 320, category: 'أدوات زراعة' },
      { title: 'مزهرية سيراميك مودرن', price: 380, category: 'ديكور' },
      { title: 'نباتات عصارية — طقم 3', price: 240, category: 'نباتات داخلية' },
    ],
  },
  beauty: {
    heroTitle: 'عناية تليق ببشرتك',
    heroTitleBySubStyle: {
      skincare_clean: 'روتين بشرة بسيط وفعّال',
      glam_beauty: 'إطلالة كاملة من مكان واحد',
    },
    description: 'منتجات عناية ومكياج أصلية لروتين يومي سهل — اختار اللي يناسب بشرتك واطلب دلوقتي.',
    accentColor: '#DB2777',
    categories: ['عناية بالبشرة', 'مكياج', 'عناية بالشعر', 'طقم هدايا'],
    briefAr: 'متجر عناية ومكياج',
    products: [
      { title: 'سيروم فيتامين C للنضارة 30مل', price: 320, category: 'عناية بالبشرة' },
      { title: 'كريم مرطب للبشرة الجافة', price: 290, category: 'عناية بالبشرة' },
      { title: 'غسول وجه لطيف 150مل', price: 210, category: 'عناية بالبشرة' },
      { title: 'ماسك شعر مغذي', price: 240, category: 'عناية بالشعر' },
      { title: 'طقم عناية متكامل 3 قطع', price: 520, category: 'طقم هدايا' },
      { title: 'باليت مكياج نيود 12 لون', price: 450, category: 'مكياج' },
    ],
  },
  books: {
    heroTitle: 'كتابك الجاي مستنيك',
    heroTitleBySubStyle: {
      literary_classic: 'روايات تعيش معاك',
      educational: 'اتعلم حاجة جديدة كل يوم',
    },
    description: 'كتب وروايات مختارة لكل ذوق — من الأدب الكلاسيكي لكتب التطوير والأطفال، بتوصيل سريع.',
    accentColor: '#7C2D12',
    categories: ['روايات', 'تطوير الذات', 'كتب أطفال', 'الأكثر مبيعاً'],
    briefAr: 'متجر كتب وروايات',
    products: [
      { title: 'رواية مشوقة — طبعة جديدة', price: 240, category: 'روايات' },
      { title: 'كتاب تطوير ذات عملي', price: 260, category: 'تطوير الذات' },
      { title: 'مجموعة قصص قصيرة', price: 180, category: 'روايات' },
      { title: 'كتاب تلوين وأنشطة للأطفال', price: 150, category: 'كتب أطفال' },
      { title: 'كتاب طبخ شرقي — 200 وصفة', price: 350, category: 'الأكثر مبيعاً' },
      { title: 'موسوعة معرفة مصورة', price: 450, category: 'الأكثر مبيعاً' },
    ],
  },
  kids: {
    heroTitle: 'فرحة صغارك تبدأ هنا',
    heroTitleBySubStyle: {
      playful_kids: 'ألعاب تنمّي وتسلّي',
      kids_fashion: 'ملابس أطفال مريحة وملونة',
    },
    description: 'ألعاب وملابس أطفال بخامات آمنة ومريحة — اختار لصغارك واطلب بتوصيل سريع.',
    accentColor: '#EA580C',
    categories: ['ألعاب تعليمية', 'ملابس أطفال', 'مكعبات وبناء', 'الأكثر مبيعاً'],
    briefAr: 'متجر أطفال وألعاب',
    products: [
      { title: 'مكعبات بناء ملونة كبيرة', price: 650, category: 'مكعبات وبناء' },
      { title: 'قطار خشبي تعليمي', price: 320, category: 'ألعاب تعليمية' },
      { title: 'تيشيرت أطفال قطن', price: 220, category: 'ملابس أطفال' },
      { title: 'طقم ألوان وفرش رسم للأطفال', price: 220, category: 'ألعاب تعليمية' },
      { title: 'لعبة روبوت تفاعلية', price: 480, category: 'الأكثر مبيعاً' },
      { title: 'طقم ملابس أطفال قطعتين', price: 390, category: 'ملابس أطفال' },
    ],
  },
  pets: {
    heroTitle: 'كل اللي أليفك يحتاجه',
    description: 'أكل ومستلزمات قطط وكلاب أصلية — عناية يومية سهلة وتوصيل سريع لحد البيت.',
    accentColor: '#0F766E',
    categories: ['طعام قطط', 'طعام كلاب', 'ألعاب', 'عناية ونظافة'],
    briefAr: 'متجر مستلزمات حيوانات أليفة',
    products: [
      { title: 'طعام قطط جاف 2كجم', price: 520, category: 'طعام قطط' },
      { title: 'طعام كلاب جاف 3كجم — دجاج وأرز', price: 650, category: 'طعام كلاب' },
      { title: 'رمل قطط متكتل 5كجم', price: 190, category: 'عناية ونظافة' },
      { title: 'لعبة كلب مطاطية مقاومة للمضغ', price: 180, category: 'ألعاب' },
      { title: 'سرير حيوانات مريح', price: 780, category: 'الأكثر مبيعاً' },
      { title: 'شامبو حيوانات لطيف', price: 220, category: 'عناية ونظافة' },
    ],
  },
  fitness: {
    heroTitle: 'قوتك تبدأ من هنا',
    heroTitleBySubStyle: {
      gym_performance: 'مكملات ومعدات تمرينك',
      sportswear: 'لبس رياضي يتحرك معاك',
    },
    description: 'مكملات وملابس ومعدات رياضية أصلية لهدفك الجاي — اطلب دلوقتي وابدأ.',
    accentColor: '#16A34A',
    categories: ['مكملات', 'ملابس رياضية', 'معدات', 'الأكثر مبيعاً'],
    briefAr: 'متجر رياضة ولياقة',
    products: [
      { title: 'واي بروتين 1كجم — شوكولاتة', price: 1250, category: 'مكملات' },
      { title: 'تيشيرت تدريب قطن', price: 420, category: 'ملابس رياضية' },
      { title: 'شورت تدريب خفيف', price: 399, category: 'ملابس رياضية' },
      { title: 'حزام رفع أثقال جلد', price: 550, category: 'معدات' },
      { title: 'دمبل قابل للتعديل 10كجم', price: 1450, category: 'معدات' },
      { title: 'هودي جيم أوفر سايز', price: 749, category: 'ملابس رياضية' },
    ],
  },
  handmade: {
    heroTitle: 'قطع معمولة بحب',
    description: 'منتجات هاند ميد فريدة — كل قطعة ليها حكاية، وهدية ما تتكررش.',
    accentColor: '#9A3412',
    categories: ['سيراميك', 'شموع', 'هدايا', 'الأكثر مبيعاً'],
    briefAr: 'متجر هاند ميد وهدايا',
    products: [
      { title: 'مج سيراميك يدوي', price: 240, category: 'سيراميك' },
      { title: 'شمعة يدوية معطرة', price: 199, category: 'شموع' },
      { title: 'وعاء سيراميك بتشطيب حجري', price: 520, category: 'سيراميك' },
      { title: 'علبة هدية يدوية', price: 320, category: 'هدايا' },
      { title: 'طقم شموع معطرة 3 قطع', price: 420, category: 'شموع' },
      { title: 'طبق تقديم سيراميك 30سم', price: 380, category: 'سيراميك' },
    ],
  },
  digital: {
    heroTitle: 'شغلك الرقمي أسهل',
    heroTitleBySubStyle: {
      saas_digital: 'أدوات واشتراكات رقمية فورية',
      courses: 'اتعلم مهارة جديدة من بيتك',
    },
    description: 'منتجات رقمية وكورسات واشتراكات بتوصيل فوري — ابدأ التعلم أو الشغل من غير انتظار.',
    accentColor: '#7C3AED',
    categories: ['كورسات', 'اشتراكات', 'قوالب', 'الأكثر مبيعاً'],
    briefAr: 'متجر منتجات رقمية وكورسات',
    products: [
      { title: 'كورس برمجة من الصفر', price: 950, category: 'كورسات' },
      { title: 'اشتراك أدوات ذكاء اصطناعي — شهر', price: 350, category: 'اشتراكات' },
      { title: 'قالب متجر إلكتروني جاهز', price: 800, category: 'قوالب' },
      { title: 'كورس تحليل بيانات عملي', price: 850, category: 'كورسات' },
      { title: 'كتاب إلكتروني متخصص', price: 180, category: 'الأكثر مبيعاً' },
      { title: 'قالب إدارة مشاريع', price: 600, category: 'قوالب' },
    ],
  },
  car_care: {
    heroTitle: 'عربيتك تستاهل العناية',
    description: 'خدمات ومنتجات عناية بالسيارات — غسيل وتلميع وحماية بجودة تليق بعربيتك.',
    accentColor: '#0369A1',
    categories: ['غسيل وتلميع', 'حماية سيراميك', 'عناية داخلية', 'زيوت وصيانة'],
    briefAr: 'متجر عناية وصيانة سيارات',
    products: [
      { title: 'باقة غسيل وتلميع كاملة', price: 800, category: 'غسيل وتلميع' },
      { title: 'حماية نانو سيراميك', price: 4500, category: 'حماية سيراميك' },
      { title: 'تنظيف داخلي عميق', price: 650, category: 'عناية داخلية' },
      { title: 'خدمة تغيير زيت محرك', price: 950, category: 'زيوت وصيانة' },
      { title: 'طقم عناية سيارة منزلي', price: 550, category: 'الأكثر مبيعاً' },
      { title: 'تلميع مصابيح أمامية', price: 400, category: 'غسيل وتلميع' },
    ],
  },
  general: {
    heroTitle: 'كل احتياجاتك في مكان واحد',
    description: 'تشكيلة متنوعة من المنتجات المختارة بعناية وأسعار واضحة — اطلب دلوقتي بتوصيل سريع.',
    accentColor: '#0F766E',
    categories: ['الأكثر مبيعاً', 'جديدنا', 'عروض'],
    briefAr: 'متجر عام متنوع',
    products: [
      { title: 'منتج مميز — الأكثر طلباً', price: 450, category: 'الأكثر مبيعاً' },
      { title: 'تشكيلة جديدة وصلت حديثاً', price: 380, category: 'جديدنا' },
      { title: 'عرض خاص لفترة محدودة', price: 299, category: 'عروض' },
      { title: 'منتج عملي للاستخدام اليومي', price: 250, category: 'الأكثر مبيعاً' },
    ],
  },
};

/** smartComplete / local-analysis suggestions for a niche. Fresh
 *  copies every call — callers may stamp them into editable config. */
export function smartCompleteSuggestions(
  niche: BrandPreviewNiche,
  subStyle?: BrandPreviewSubStyle | string | null,
): NicheSuggestions {
  // Total over untrusted input: unknown niche -> general bank.
  const known = isBrandPreviewNiche(niche) ? niche : 'general';
  const bank = NICHE_BANK[known] ?? NICHE_BANK.general;
  const sub = normalizeSubStyle(known, subStyle);
  return {
    heroTitle: bank.heroTitleBySubStyle?.[sub] ?? bank.heroTitle,
    description: bank.description,
    accentColor: bank.accentColor,
    categories: [...bank.categories],
    products: bank.products.map((product) => ({ ...product })),
  };
}

export function nicheBriefAr(niche: BrandPreviewNiche): string {
  return (NICHE_BANK[niche] ?? NICHE_BANK.general).briefAr;
}

// ---------------------------------------------------------------------------
// Deterministic local classifier (Arabic + English keywords).
// Normalization folds Arabic letter variants so هودى/هودي، عباية/عبايه،
// أوفرسايز/اوفر سايز all match; keywords below are written in the
// normalized alphabet (ا ي ه, no diacritics/tatweel).
// ---------------------------------------------------------------------------

export interface NicheAnalysis {
  niche: BrandPreviewNiche;
  subStyle: BrandPreviewSubStyle;
  nicheBrief: string;
  heroTitle: string;
  description: string;
  accentColor: string;
  categories: string[];
  products: NicheSuggestionProduct[];
  /** 0..1 — local: score share; Gemini: model value, clamped. */
  confidence: number;
  matchedKeywords: string[];
}

export function normalizeNicheText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, '') // diacritics
    .replace(/ـ/g, '') // tatweel
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^a-z0-9؀-ۿ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

type KeywordTable = Partial<Record<BrandPreviewNiche, readonly string[]>>;

// Order matters only for exact score ties: specific niches first.
const NICHE_KEYWORDS: KeywordTable = {
  pets: ['قطط', 'كلاب', 'قطه', 'كلب', 'حيوانات اليفه', 'طعام قطط', 'طعام كلاب', 'رمل قطط', 'pets', 'cats', 'dogs', 'pet shop'],
  car_care: ['سياره', 'سيارات', 'عربيه', 'عربيات', 'تلميع سيارات', 'غسيل سيارات', 'نانو سيراميك', 'قطع غيار', 'زيت محرك', 'car care', 'detailing', 'auto parts'],
  perfume: ['عطر', 'عطور', 'عود', 'بخور', 'مسك', 'عنبر', 'perfume', 'fragrance', 'oud'],
  jewelry: ['دهب', 'ذهب', 'خاتم', 'خواتم', 'مجوهرات', 'سلسله دهب', 'سوار دهب', 'فضه', 'الماس', 'jewelry', 'gold ring'],
  watches: ['ساعه يد', 'ساعات يد', 'ساعه كلاسيك', 'كرونوغراف', 'watches', 'watch store'],
  footwear: ['سنيكرز', 'حذاء', 'احذيه', 'كوتشي', 'بوت جلد', 'sneakers', 'shoes', 'footwear'],
  fashion: ['هودي', 'اوفرسايز', 'اوفر سايز', 'ميلتون', 'وايد ليج', 'وايدليج', 'عبايه', 'عبايات', 'بدله', 'معطف', 'ملابس', 'تيشيرت', 'بنطلون', 'قميص', 'جاكيت', 'سويت شيرت', 'كارجو', 'فستان', 'حجاب', 'محتشم', 'ستريت وير', 'streetwear', 'hoodie', 'oversized', 'fashion', 'clothing', 'abaya'],
  food: ['قهوه', 'كافيه', 'ماتشا', 'بيتزا', 'برجر', 'مطعم', 'اكل', 'شاورما', 'مشويات', 'بن مختص', 'حلويات', 'كيك', 'فرايد تشيكن', 'سوشي', 'coffee', 'cafe', 'matcha', 'pizza', 'burger', 'restaurant', 'food'],
  electronics: ['كيبورد', 'لابتوب', 'موبايل', 'سماعات', 'سماعه', 'الكترونيات', 'جيمنج', 'ماوس', 'باور بانك', 'ساعه ذكيه', 'شاحن', 'keyboard', 'laptop', 'gaming', 'electronics', 'headphones'],
  beauty: ['بشره', 'سيروم', 'مكياج', 'عنايه بالبشره', 'كريم', 'غسول وجه', 'شعر', 'skincare', 'serum', 'makeup', 'beauty'],
  plants_home: ['نبات', 'نباتات', 'زرع', 'مونستيرا', 'اصيص', 'ديكور', 'اثاث', 'كنبه', 'مزهرية', 'plants', 'home decor', 'furniture'],
  books: ['كتاب', 'كتب', 'روايه', 'روايات', 'مكتبه', 'قصص', 'books', 'novel', 'bookstore'],
  kids: ['اطفال', 'العاب اطفال', 'مكعبات', 'لعبه', 'العاب', 'kids', 'toys', 'children'],
  fitness: ['جيم', 'بروتين', 'مكملات', 'لياقه', 'تمرين', 'رياضي', 'دمبل', 'fitness', 'gym', 'protein', 'sportswear'],
  handmade: ['هاند ميد', 'يدوي', 'سيراميك يدوي', 'شموع', 'حرفي', 'handmade', 'crafts'],
  digital: ['كورس', 'كورسات', 'اشتراك', 'منتجات رقميه', 'قوالب', 'كتاب الكتروني', 'برمجه', 'courses', 'digital products', 'saas'],
  general: ['متجر عام', 'منتجات متنوعه', 'general store'],
};

const SUB_STYLE_KEYWORDS: Partial<
  Record<BrandPreviewNiche, Partial<Record<BrandPreviewSubStyle, readonly string[]>>>
> = {
  fashion: {
    streetwear_oversized: ['هودي', 'اوفرسايز', 'اوفر سايز', 'ميلتون', 'وايد ليج', 'وايدليج', 'ستريت وير', 'كارجو', 'جرافيك', 'streetwear', 'oversized', 'hoodie'],
    classic_atelier: ['بدله', 'معطف', 'كلاسيك', 'قميص رسمي', 'جاكيت جلد', 'تريكو', 'suit', 'classic', 'atelier'],
    modest_editorial: ['عبايه', 'عبايات', 'محتشم', 'حجاب', 'ملابس محتشمه', 'abaya', 'modest'],
  },
  food: {
    specialty_coffee: ['قهوه', 'كافيه', 'ماتشا', 'بن مختص', 'اسبريسو', 'لاتيه', 'coffee', 'cafe', 'matcha'],
    culinary_dark: ['بيتزا', 'برجر', 'مطعم', 'شاورما', 'مشويات', 'ستيك', 'سوشي', 'فرايد', 'pizza', 'burger', 'restaurant'],
  },
  perfume: {
    oriental_oud: ['عود', 'بخور', 'عنبر', 'مسك', 'شرقي', 'oud'],
    fresh_luxury: ['زهري', 'ورد', 'منعش', 'صيفي', 'fresh'],
  },
  electronics: {
    gaming_setup: ['جيمنج', 'كيبورد', 'ماوس', 'سيت اب', 'gaming', 'keyboard'],
    minimal_tech: ['لابتوب', 'موبايل', 'ساعه ذكيه', 'laptop'],
  },
  footwear: {
    sneaker_street: ['سنيكرز', 'كوتشي', 'sneakers'],
    classic_leather: ['جلد طبيعي', 'حذاء رسمي', 'بوت', 'leather'],
  },
  jewelry: {
    gold_luxury: ['دهب', 'ذهب', 'عيار', 'gold'],
    minimal_silver: ['فضه', 'مينيمال', 'silver'],
  },
  watches: {
    smart_watch: ['ذكيه', 'smart'],
    classic_watch: ['كلاسيك', 'كرونوغراف', 'جلد'],
  },
  plants_home: {
    botanical_calm: ['نبات', 'زرع', 'مونستيرا', 'اصيص', 'plants'],
    home_decor: ['ديكور', 'اثاث', 'كنبه', 'مزهرية', 'decor', 'furniture'],
  },
  beauty: {
    skincare_clean: ['بشره', 'سيروم', 'كريم', 'غسول', 'skincare', 'serum'],
    glam_beauty: ['مكياج', 'باليت', 'makeup'],
  },
  books: {
    educational: ['اطفال', 'تعليمي', 'تطوير', 'طبخ'],
    literary_classic: ['روايه', 'روايات', 'قصص', 'شعر', 'novel'],
  },
  kids: {
    kids_fashion: ['ملابس اطفال', 'تيشيرت اطفال'],
    playful_kids: ['العاب', 'مكعبات', 'لعبه', 'toys'],
  },
  fitness: {
    gym_performance: ['جيم', 'بروتين', 'مكملات', 'دمبل', 'gym', 'protein'],
    sportswear: ['ملابس رياضيه', 'تيشيرت تدريب', 'شورت', 'sportswear'],
  },
  digital: {
    courses: ['كورس', 'كورسات', 'كورس برمجه', 'تعليم', 'courses'],
    saas_digital: ['اشتراك', 'قوالب', 'saas'],
  },
};

function scoreKeywords(
  text: string,
  keywords: readonly string[],
): { score: number; matched: string[] } {
  let score = 0;
  const matched: string[] = [];
  for (const keyword of keywords) {
    const needle = normalizeNicheText(keyword);
    if (!needle) continue;
    // Word-start match on the normalized, space-padded text:
    // suffixes still match (عطورنا، قططي) but infixes do not
    // (اكل inside مشاكل, بن inside بنطلون).
    if (` ${text} `.includes(` ${needle}`)) {
      // Longer / multi-word phrases are stronger evidence.
      score += needle.includes(' ') ? 3 : needle.length >= 5 ? 2 : 1;
      matched.push(keyword);
    }
  }
  return { score, matched };
}

/**
 * Deterministic niche analysis from store name + description.
 * Always returns a complete, valid analysis (general when nothing
 * matches) — the API's 100% fallback and the merge's suggestion
 * source. Store name weighs double: it is the merchant's own label.
 */
export function analyzeNicheLocally(
  input: string | { storeName?: string; description?: string },
): NicheAnalysis {
  const storeName = typeof input === 'string' ? '' : (input.storeName ?? '');
  const description = typeof input === 'string' ? input : (input.description ?? '');
  const text = normalizeNicheText(`${storeName} ${storeName} ${description}`);

  let best: BrandPreviewNiche = 'general';
  let bestScore = 0;
  let secondScore = 0;
  let matchedKeywords: string[] = [];
  for (const niche of BRAND_PREVIEW_NICHES) {
    const keywords = NICHE_KEYWORDS[niche];
    if (!keywords) continue;
    const { score, matched } = scoreKeywords(text, keywords);
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      best = niche;
      matchedKeywords = matched;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  // SubStyle: highest keyword score inside the winning niche; the
  // niche default wins ties (it is listed first).
  let subStyle = DEFAULT_SUB_STYLE[best];
  let subBest = 0;
  const subTable = SUB_STYLE_KEYWORDS[best];
  if (subTable) {
    for (const sub of SUB_STYLES_BY_NICHE[best]) {
      const keywords = subTable[sub];
      if (!keywords) continue;
      const { score } = scoreKeywords(text, keywords);
      if (score > subBest) {
        subBest = score;
        subStyle = sub;
      }
    }
  }

  const suggestions = smartCompleteSuggestions(best, subStyle);
  const confidence =
    bestScore === 0
      ? 0.3
      : Math.min(0.95, 0.45 + (bestScore / (bestScore + secondScore + 2)) * 0.5);
  return {
    niche: best,
    subStyle,
    nicheBrief: nicheBriefAr(best),
    ...suggestions,
    confidence: Math.round(confidence * 100) / 100,
    matchedKeywords: matchedKeywords.slice(0, 8),
  };
}

// ---------------------------------------------------------------------------
// Strict validation of an untrusted analysis object (Gemini JSON).
// Anything outside the enums/bounds is dropped or replaced with the
// deterministic bank value — never passed through. Returns null only
// when the core (a valid niche) is missing, so the caller falls
// back to analyzeNicheLocally wholesale.
// ---------------------------------------------------------------------------

const HEX_RE = /^#(?:[0-9a-f]{6})$/i;
export const NICHE_PRICE_MIN = 50;
export const NICHE_PRICE_MAX = 50000;

const cleanText = (value: unknown, max: number): string =>
  typeof value === 'string'
    ? [...value]
        .filter((ch) => {
          const code = ch.charCodeAt(0);
          return ch !== '<' && ch !== '>' && code > 31 && code !== 127;
        })
        .join('')
        .trim()
        .slice(0, max)
    : '';

export function sanitizeNicheAnalysis(raw: unknown): NicheAnalysis | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  if (!isBrandPreviewNiche(src.niche)) return null;
  const niche = src.niche;
  const subStyle = normalizeSubStyle(niche, src.subStyle);
  const bank = smartCompleteSuggestions(niche, subStyle);

  const accentRaw = cleanText(src.accentColor, 16);
  const accentColor = (
    HEX_RE.test(accentRaw) ? accentRaw : bank.accentColor
  ).toLowerCase();

  const seenCats = new Set<string>();
  const categories: string[] = [];
  if (Array.isArray(src.categories)) {
    for (const item of src.categories) {
      const name = cleanText(item, 40);
      if (!name || seenCats.has(name.toLowerCase())) continue;
      seenCats.add(name.toLowerCase());
      categories.push(name);
      if (categories.length >= 4) break;
    }
  }

  const products: NicheSuggestionProduct[] = [];
  if (Array.isArray(src.products)) {
    for (const item of src.products) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const row = item as Record<string, unknown>;
      const title = cleanText(row.title ?? row.name, 80);
      const price =
        typeof row.price === 'number' ? row.price : Number(row.price);
      if (!title || !Number.isFinite(price)) continue;
      // Out-of-band prices are dropped, never clamped into a price
      // the merchant did not choose.
      if (price < NICHE_PRICE_MIN || price > NICHE_PRICE_MAX) continue;
      const product: NicheSuggestionProduct = {
        title,
        price: Math.round(price),
      };
      const category = cleanText(row.category, 40);
      if (category) product.category = category;
      const desc = cleanText(row.description, 200);
      if (desc) product.description = desc;
      products.push(product);
      if (products.length >= 6) break;
    }
  }

  const confidenceRaw =
    typeof src.confidence === 'number' ? src.confidence : Number(src.confidence);
  return {
    niche,
    subStyle,
    nicheBrief: cleanText(src.nicheBrief, 300) || nicheBriefAr(niche),
    heroTitle: cleanText(src.heroTitle, 120) || bank.heroTitle,
    description: cleanText(src.description, 300) || bank.description,
    accentColor,
    categories: categories.length > 0 ? categories : bank.categories,
    products: products.length > 0 ? products : bank.products,
    confidence: Number.isFinite(confidenceRaw)
      ? Math.min(1, Math.max(0, Math.round(confidenceRaw * 100) / 100))
      : 0.7,
    matchedKeywords: [],
  };
}
