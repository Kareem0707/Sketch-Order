// Sketch Order — niche media + copy engine (Module 4, 2026-12-19;
// Modules 2+3 garment pools / allocator / copy bank, 2026-12-19).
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

import { TEMPLATE_NATIVE_ADAPTATION } from './templateAdaptationData.ts';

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
  fashion: ['streetwear_oversized', 'classic_atelier', 'modest_editorial', 'sportswear'],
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
//
// Module 2 (2026-12-19): garment-first fashion purge. Fashion pools
// were re-curated from thumbnail montages of POOL_FASHION[0..239] +
// POOL_FITNESS[0..95] (viewed 2026-12-19): face-dominant portraits
// (head-and-shoulders / face close-ups), sneaker-only and kids
// entries are OUT; full/three-quarter garment shots, back views,
// flat-lays and racks are IN, subtagged streetwear (48) / classic
// (48) / modest (37) / sport (40) = 159 distinct garment photos.
// Meter native imagery (preview 5531551 + explicit SKUs 31510093,
// 10346849, 8217509, 3748221, 10326922, 14188881) is not in any
// pool — checked, nothing to purge. Other niches expanded to
// 25-40 per subStyle from existing verified pool ids only, selected
// round-robin by pool cycle subject (jewelry/watches off-subject
// cycle entries — watches/perfume/glasses — purged; jewelry reaches
// 30 with luxury-adjacent gold/steel watch ids, car_care 31 with
// service/detail shots first then polished-exterior result shots).
// Sub-pools under 24 (classic_leather 17, classic_watch 19,
// kids_fashion 20 — subject-pure ceilings in the verified catalog)
// allocate from their niche union so the 24-window hero guarantee
// still holds. HEAD sample 2026-12-19: 96/96 (first/middle/last of
// every sub-pool) returned 200. No invented URLs.
// ---------------------------------------------------------------------------

const pexelsUrl = (id: number): string =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=800`;

export const NICHE_MEDIA_REGISTRY: Record<
  BrandPreviewNiche,
  Partial<Record<BrandPreviewSubStyle, readonly number[]>>
> = {
  fashion: {
    // 2026-12-19 forensic rebuild: every fashion pool is 60%
    // standalone garments (racks / folded / hanger / flat-lay, no
    // person) + 40% editorial models, interleaved S-S-S-M-M.
    // All ids visually verified on contact sheets + GET-checked
    // 2026-12-19; garment buckets below classify the same bank by
    // exact garment for category-card / product matching.
    streetwear_oversized: [
      996329, 1488463, 1884581, 10378768, 21050246, 3735641, 5418890, 5424914,
      5319570, 6311619, 5424945, 5490979, 5706275, 10378759, 15875174, 6601769,
      7679444, 7755387, 5319577, 8217544, 8030174, 8148576, 8306359, 7763191,
      7763199, 8306370, 8346041, 8532616, 7763193, 7479825, 8532638, 8743972,
      8893908, 5319568, 8217400, 8989864, 11435536, 17293347, 5319511, 35240860,
      17467067, 18533673, 18533675, 9587155, 35265416, 18953509, 19224081, 23105762,
      34688537, 6311629, 26601197, 27288988, 35045844, 8499297, 8499296, 35750806,
      4530791, 6665063, 6311116, 10349957,
    ],
    classic_atelier: [
      6045058, 7679656, 9218524, 17037279, 36823886, 9594679, 13160289, 13546533,
      7545102, 7869577, 16008693, 31733950, 996329, 7446945, 5951324, 1488463,
      1884581, 3735641, 7747335, 4965013, 5418890, 5424914, 5424945, 6206925,
      20770351, 5490979, 5706275, 6601769, 14668120, 7698739, 7679444, 7755387,
      8030174, 36129408, 36257212, 8148576, 8306359, 8306370, 17859018, 17052321,
      8346041, 8532616, 8532638, 19276097, 12871440, 8743972, 8893908, 8989864,
      2446655, 7446948,
    ],
    modest_editorial: [
      9594686, 18904630, 19568199, 10378759, 15875174, 30095407, 996329, 1488463,
      5319577, 8217544, 1884581, 3735641, 5418890, 7763191, 7763199, 5424914,
      5424945, 5490979, 7763193, 7479825, 5706275, 6601769, 7679444, 5319568,
      8217400, 7755387, 8030174, 8148576, 5319511, 35240860, 8306359, 8306370,
      8346041, 9587155, 35265416, 8532616, 8532638, 8743972, 34688537, 6311629,
      8893908, 8989864, 11435536, 8499297, 8499296, 17293347, 17467067, 18533673,
      6311116, 10349957,
    ],
    sportswear: [
      20669538, 996329, 1488463, 9775776, 24779117, 1884581, 3735641, 5418890,
      5384423, 19456425, 5424914, 5424945, 5490979, 13651809, 9759710, 5706275,
      6601769, 7679444, 28117440, 5648976, 7755387, 8030174, 8148576, 9775773,
      18489689, 8306359, 8306370, 8346041, 30415875, 24779113, 8532616, 8532638,
      8743972, 8801076, 4066288, 8893908, 8989864, 11435536, 29136717, 31618282,
    ],
  },
  food: {
    culinary_dark: [
      13749941, 2323398, 9194502, 29538417, 14391207, 33101874, 15913640, 37322775,
      36691311, 30853716, 30888631, 12974963, 12326410, 1070858, 8694617, 35559967,
      1556698, 29538418, 30504707, 17282046, 29306505, 18330028, 16301853, 14565937,
      2987747, 14650541, 3084068, 31872026, 36829363, 12955612, 12325076, 7149383,
      5609539, 32067295, 15350308, 11286814,
    ],
    specialty_coffee: [
      209386, 9050557, 34715587, 8952192, 7596842, 33784550, 20708730, 7362647,
      8952050, 7970244, 31199977, 21912651, 33614489, 4915553, 8951767, 6545367,
      37478418, 7439194, 9209903, 12821522, 8952644, 6415233, 230486, 13205100,
      36722819, 38591675, 5946685, 3971926, 8952404, 12947817, 35447788, 2396220,
      37478419, 8951983, 24035355, 29269635,
    ],
  },
  perfume: {
    oriental_oud: [
      35825554, 13767417, 33820349, 14238877, 36482359, 28406043, 30232707, 11711835,
      12053221, 16521922, 11482448, 8166613, 12456274, 230778, 36355219, 8450466,
      7814535, 8167961, 3059609, 34089129, 7670683, 12741169, 33711975, 8450250,
      32817141, 38821483, 7670692, 14490634, 35237609,
    ],
    fresh_luxury: [
      8450248, 7702669, 6305089, 16239693, 16689203, 7004682, 6102496, 15097440,
      14297662, 21308527, 15096784, 33820362, 1190829, 29395415, 37127787, 28935136,
      13975271, 6310590, 19981303, 21308536, 36271649, 36271650, 12456270, 8796359,
      264819, 12256509, 6045710,
    ],
  },
  electronics: {
    gaming_setup: [
      3394650, 8534088, 302655, 6867253, 3921839, 9154413, 5310538, 16114809,
      7772548, 6867268, 28302427, 30981655, 13999957, 361763, 128611, 30768273,
      13106282, 10958687, 13044706, 32880383, 9204671, 20013901, 6322737, 19053240,
      7772549, 7156886, 8198616, 7054533, 11889672, 8000600, 34241799, 5833747,
      3721941, 5099868, 10933688, 16229165,
    ],
    minimal_tech: [
      6326380, 3710536, 19495439, 9584702, 19760441, 3206123, 5222703, 5447321,
      5792874, 5647269, 16277742, 8348967, 6326100, 5948354, 9584703, 6612161,
      31439354, 8151707, 29651814, 5792848, 4427853, 5447314, 5198246, 1827523,
      4526430, 5083216, 20321385, 7657478, 1103484, 5708232, 7278876, 30466752,
      5483246, 7870055, 4559611, 37475662,
    ],
  },
  footwear: {
    sneaker_street: [
      5036939, 7879928, 5725543, 5088556, 13838954, 5088560, 5319319, 26775749,
      2529148, 19281814, 13456164, 26902743, 27113469, 27100548, 27113466, 3250716,
      18549540, 6154780, 9775476, 9775479, 7327311, 13894590, 3889627, 9965910,
      5699798, 14108062, 16069736, 7904075, 2329940, 2244954, 1497406, 4387544,
      10339353, 10723998,
    ],
    classic_leather: [
      5264896, 11911858, 13611901, 7054799, 10919291, 27113469, 13456164, 298864,
      13453237, 9992898, 5330726, 16747158, 14108062, 9965910, 7000747, 28387105,
      34621983,
    ],
  },
  jewelry: {
    gold_luxury: [
      9953654, 17368716, 29557145, 8105129, 12124617, 34399143, 12194347, 28933799,
      94843, 36172131, 5656590, 17368715, 7178211, 7679824, 14111400, 8105116,
      34399142, 2983462, 30541177, 17368473, 5775421, 9953658, 618866, 5442465,
      17127862, 15871502, 12320902, 17368724, 12194368, 18362753,
    ],
    minimal_silver: [
      12155985, 17368480, 13292670, 29013500, 7134458, 7419520, 16702311, 94843,
      28933799, 36475269, 4235659, 17368715, 12124658, 12194345, 11476473, 7679654,
      7102123, 32989029, 6993818, 30541177, 2983462, 31321625, 17368473, 5775421,
      9953658, 618866, 5442465, 17127862, 15871502, 12320902,
    ],
  },
  watches: {
    classic_watch: [
      4235659, 19810840, 15269636, 36475269, 36271648, 30533334, 36172131, 18271276,
      13009536, 5656590, 7528505, 31218363, 11084291, 8045339, 31321625, 25485118,
      14887213, 9616523, 8401620,
    ],
    smart_watch: [
      4041181, 6612158, 4914597, 12843529, 9584702, 14691505, 9142237, 10339115,
      39076645, 19943175, 9584703, 31406910, 5083216, 30707908, 24426021, 14073657,
      8217294, 437038, 12516275, 18662969, 5083222, 18078984, 7530583, 267394,
    ],
  },
  plants_home: {
    botanical_calm: [
      4019278, 5598263, 12490134, 37750145, 2676752, 7658760, 34673921, 37347929,
      35170911, 6758778, 14608169, 18063065, 4846104, 12935672, 28867402, 9324333,
      29198575, 169523, 33964571, 27565261, 11629213, 7214171, 5598279, 4947376,
      18444673, 15138591, 9736891, 3971211, 30746310, 9507239, 12096572, 36393759,
      9890439, 6198652,
    ],
    home_decor: [
      33646085, 9899869, 35433012, 6969833, 7291905, 32559174, 7214165, 28946852,
      12289393, 12281851, 10418903, 30909748, 17135526, 6934181, 6598707, 1530998,
      7534555, 29617034, 5472818, 6053887, 12277012, 22643911, 13130043, 7534553,
      7193571, 34818757, 12281848, 7195585, 11112728, 10339231, 5982764, 8135273,
      18859024, 18470961, 14792098, 9877331,
    ],
  },
  beauty: {
    skincare_clean: [
      27357181, 13794474, 7797107, 7691108, 6767763, 7262763, 8490089, 6847828,
      13794473, 27544672, 13573724, 7691166, 9146369, 6847843, 4093364, 7796457,
      27544670, 8101149, 6690233, 8100777, 27349054, 7691160, 8101512, 8167186,
      20384794, 7796322, 8100779, 4841232, 11423198, 5798000, 7796315, 7670680,
      14088124, 15930069, 4021780, 19815790,
    ],
    glam_beauty: [
      3873691, 7810640, 4702570, 7290613, 8450248, 16239693, 14297662, 7290657,
      7810572, 1339340, 13599849, 15096784, 29395415, 19981303, 3873687, 7810600,
      18515354, 7290181, 36271649, 8796359, 21308523, 7810601, 17156387, 7290687,
      32388553, 34321279, 6785042, 13714626,
    ],
  },
  books: {
    literary_classic: [
      5535288, 11164448, 22717411, 37330359, 22717408, 38323235, 32477664, 20738274,
      9572372, 33744583, 3747523, 8566992, 29599222, 3747517, 4440123, 7798977,
      9572370, 4861352, 17392547, 3952079, 15581368, 14284951, 4503950, 8499497,
      2072635, 4855351, 28845800, 4219042, 4218976, 7628036,
    ],
    educational: [
      4836622, 12314820, 18132679, 37330361, 9325321, 3747500, 13141295, 16263864,
      32290329, 11505604, 23410210, 19203247, 256541, 28845803, 18915418, 6333726,
      18926531, 1370292, 9572619, 5710585, 6333725, 6731908, 3747526, 3747474,
      8918418, 3952084, 11340666, 19027156, 6855103, 679910, 4855380, 697673,
      29799341, 775998, 207636, 15248361,
    ],
  },
  kids: {
    playful_kids: [
      8832849, 7309879, 5208692, 4114594, 3928164, 3939167, 8294688, 7269679,
      8294666, 8294653, 13726611, 8294616, 7269677, 8036835, 4973821, 32737879,
      3939173, 8294604, 14495298, 8294564, 8566531, 16253626, 8566474, 3622561,
      2027047, 10626005, 7301167, 7123024, 8294792, 2731821, 8294649, 8566536,
      6114952, 8566469, 9018269, 6184419,
    ],
    kids_fashion: [
      34191319, 5560032, 6437596, 38000176, 33512706, 5623673, 5559993, 6129331,
      5560028, 6437597, 5560038, 9486174, 6437836, 7114216, 15179150, 19499624,
      31485052, 8421912, 5561142, 8421914,
    ],
  },
  pets: {
    pet_care: [
      33770690, 19449515, 10686019, 28273847, 130764, 16465592, 15016127, 13872128,
      9553313, 29807283, 17685171, 9667126, 20247789, 32577691, 4588011, 7789449,
      3885949, 34397763, 31236063, 17175991, 16465595, 7516464, 17685173, 11059994,
      7017660, 16937967, 15702285, 35432899, 12927902, 26612962, 15709012, 7955252,
      259803,
    ],
  },
  fitness: {
    gym_performance: [
      7690452, 4164463, 13534590, 14691505, 841369, 1018484, 29566009, 8926962,
      4378331, 4164765, 3850730, 31406910, 30155533, 5157215, 8926948, 33424786,
      4378524, 6390236, 3850688, 30707908, 5158799, 5157221, 15453840, 8927282,
      4110186, 5312212, 3850727, 14073657, 5158806, 1134162, 20390997, 30104214,
      4378601, 4164849, 3850749, 437038,
    ],
    sportswear: [
      8148576, 5741774, 8217410, 4665741, 8532638, 8217419, 7199596, 35055935,
      23105762, 4435685, 5232899, 28350995, 11541012, 5825334, 10077947, 10163001,
      8126206, 32969150, 7236438, 8401797, 19993639, 5711434, 33891062, 7870231,
      12629717, 8126180, 1391464, 8159073, 5319311, 14215697, 10077949, 5677340,
      18400178, 13058684, 5146160, 9295809, 1206036, 8217416, 7062011, 30623861,
    ],
  },
  handmade: {
    artisan_craft: [
      29286720, 942797, 11537248, 13736111, 6634653, 1047540, 30548776, 20192214,
      6045714, 6045700, 5632349, 5782711, 13395697, 35505880, 7615813, 8767264,
      8624009, 7185789, 4611612, 5386660, 12773634, 1566308, 30199169, 1053687,
      6184417, 5632332, 1428477, 1428466, 264985, 8533648, 6311973, 30345469,
      11769693, 11334017, 29214859, 29547110,
    ],
  },
  digital: {
    saas_digital: [
      12537427, 34803983, 33312297, 19197872, 8453801, 7109314, 7046164, 8489013,
      6914339, 15060003, 5952738, 7991317, 19554897, 13068370, 7109291, 6773844,
      10099173, 36764558, 25630349, 7498603, 7991126, 25284402, 4350767, 669612,
      5483245, 7534234, 7054750, 14225926, 12899156, 7234212, 8353772, 5506057,
      669623, 7511749, 32600751, 11673485,
    ],
    courses: [
      669615, 38493044, 7319189, 577585, 5676664, 6373165, 1750566, 8199246,
      20955062, 34803987, 7109243, 38493054, 5951359, 574087, 6958519, 6373081,
      1472856, 6958508, 27487600, 34803998, 669613, 8132520, 7318943, 16323580,
      6958509, 8217409, 5903039, 6958518, 6325902, 6804610, 7857560, 33231527,
      33887246, 6805152, 6958514, 27403274,
    ],
  },
  car_care: {
    car_detailing: [
      28571826, 8986146, 8470679, 4489771, 8478262, 10490623, 8478261, 4756889,
      30360248, 3894048, 34521192, 9139590, 326259, 5158243, 35101711, 33390082,
      31574894, 11017011, 30454987, 16510644, 31598900, 12920611, 32482254, 19341583,
      35888627, 28436752, 32217815, 16510642, 36782666, 34638846, 10731380,
    ],
  },
  general: {
    general_store: [
      18542244, 7674820, 7952558, 8121891, 3116018, 30500748, 12035710, 6968186,
      28406043, 8763061, 4218979, 25630345, 35035858, 2652236, 26592794, 17368715,
      10353778, 13138347, 37364853, 3761559, 9842750, 6331253, 4097204, 8121963,
      8505248, 10922925, 8101672, 8860197, 8166613, 8763053, 19900720, 30018096,
      7907403, 260352, 5083218, 17368473,
    ],
  },
};

export type FashionGarmentBucket = 'tshirts' | 'hoodies' | 'pants' | 'outerwear' | 'racks';

/** Exact-garment classification of the fashion bank (standalone
 *  garments first, then editorial models wearing that garment).
 *  Category cards and adapted products pick from the bucket that
 *  matches their label — a «هوديز» card never shows a tee. */
export const FASHION_GARMENT_BUCKETS: Record<FashionGarmentBucket, readonly number[]> = {
  tshirts: [
    4530791, 6665063, 8015312, 9558265, 9558699, 14459666, 18257675, 20669538,
    18089951, 11447245, 29052460, 8253817, 26760662, 11259973, 9558768, 9558707,
    13875140, 9775770, 9775776, 24779117, 5384423, 19456425, 13651809, 9759710,
    28117440, 5648976, 9775773, 18489689, 30415875, 24779113, 8801076, 4066288,
    29136717, 31618282, 10220955, 10106995, 10634465, 6670137, 19395490, 6311585,
    26954028, 7037535, 4665741, 35055935, 4435685, 5232899, 28350995, 11541012,
    8126206, 32969150, 7236438, 19993639, 5711434, 12629717, 1391464, 8159073,
    14215697, 5677340, 18400178, 13058684, 5146160, 9295809,
  ],
  hoodies: [
    4192904, 9594667, 9594669, 9594677, 9594684, 9594686, 18904630, 19568199,
    30095407, 10378768, 21050246, 5319570, 6311619, 10378759, 15875174, 5319577,
    8217544, 7763191, 7763199, 7763193, 7479825, 5319568, 8217400, 5319511,
    35240860, 9587155, 35265416, 34688537, 6311629, 8499297, 8499296, 6311116,
    10349957, 8499301, 8217300, 11122402, 8960030, 5319312, 6311388, 8217410,
    8217419, 7199596, 10077947, 10163001, 33891062, 7870231, 5319311, 10077949,
    30623861,
  ],
  pants: [
    4109759, 4210866, 6069087, 6764124, 6764128, 6764143, 7764609, 8396725,
    14585221, 16390574, 16390580, 16390581, 16390583, 35009337, 8250137, 33063614,
    9775494, 9464625, 17459791, 9775463, 8401797, 11716436, 19968413, 17393929,
    5302602,
  ],
  outerwear: [
    1488470, 5424909, 6045049, 6045058, 7679656, 9218524, 9594679, 13160289,
    13546533, 16008693, 31733950, 17037279, 36823886, 7545102, 7869577, 7446945,
    5951324, 7747335, 4965013, 6206925, 20770351, 14668120, 7698739, 36129408,
    36257212, 17859018, 17052321, 19276097, 12871440, 2446655, 7446948, 1311617,
    558546, 17894648, 2955376, 7562188, 4258498, 32500811, 2955375, 19216645,
    6110160, 20640270, 13360982, 14358988, 16862154, 8657080, 19934396, 15813958,
    21656904, 3855986, 8764925, 33422455, 19220630, 16749987, 6009193, 5741774,
    5825334, 8126180, 1206036, 7062011,
  ],
  racks: [
    996329, 1488463, 1884581, 3735641, 5418890, 5424914, 5424945, 5490979,
    5706275, 6601769, 7679444, 7755387, 8030174, 8148576, 8306359, 8306370,
    8346041, 8532616, 8532638, 8743972, 8893908, 8989864, 11435536, 17293347,
    17467067, 18533673, 18533675, 18953509, 19224081, 23105762, 26601197, 27288988,
    35045844, 35750806,
  ],
};

/** Standalone-garment ids (no person) in the fashion bank. */
export const FASHION_STANDALONE_IDS: ReadonlySet<number> = new Set([
  996329, 1488463, 1488470, 1884581, 3735641, 4109759, 4192904, 4210866,
  4530791, 5418890, 5424909, 5424914, 5424945, 5490979, 5706275, 6045049,
  6045058, 6069087, 6601769, 6665063, 6764124, 6764128, 6764143, 7679444,
  7679656, 7755387, 7764609, 8015312, 8030174, 8148576, 8306359, 8306370,
  8346041, 8396725, 8532616, 8532638, 8743972, 8893908, 8989864, 9218524,
  9558265, 9558699, 9594667, 9594669, 9594677, 9594679, 9594684, 9594686,
  11435536, 13160289, 13546533, 14459666, 14585221, 16008693, 16390574, 16390580,
  16390581, 16390583, 17293347, 17467067, 18257675, 18533673, 18533675, 18904630,
  18953509, 19224081, 19568199, 20669538, 23105762, 26601197, 27288988, 30095407,
  31733950, 35009337, 35045844, 35750806,
]);



// ---------------------------------------------------------------------------
// Media sub-bucket coherence (Worker B, 2026-12-19).
//
// A niche is not one subject: the food bank alone holds restaurant
// meals, specialty coffee, bakery/desserts and fresh groceries, and
// the old allocator walked the WHOLE bank (subStyle bucket first,
// then everything else), so a restaurant hero could be raw produce
// and a برجر product could wear a coffee photo. Every bank image now
// carries a fine subBucket (JSON metadata relabelled from the pool
// cycle / explicit product name the photo was harvested under —
// URLs and counts untouched), allocation pools are restricted to
// the buckets the merchant's directive/subStyle actually allows,
// and product images resolve by the product's own category/title
// exact bucket (nicheProductImageUrl / nicheMediaForTemplate
// products[]). Buckets ending in `_off` are off-subject harvest
// (watches inside jewelry, eyewear inside watches, bikes inside
// gym…) and never enter a directive pool.
// ---------------------------------------------------------------------------

export type MediaSubBucket = string;

/** Fine buckets per niche (bank subBucket vocabulary). */
export const MEDIA_BUCKETS_BY_NICHE: Record<BrandPreviewNiche, readonly string[]> = {
  fashion: ['streetwear_oversized', 'classic_atelier', 'modest_editorial', 'sportswear', 'tshirts', 'hoodies', 'pants', 'outerwear', 'racks'],
  food: ['restaurant_meals', 'specialty_coffee', 'bakery_desserts', 'fresh_groceries'],
  perfume: ['oriental_oud', 'fresh_luxury'],
  electronics: ['gaming_setup', 'minimal_tech', 'audio', 'phones', 'laptops', 'accessories', 'smart_watches'],
  footwear: ['sneaker_street', 'classic_leather', 'bags', 'accessories'],
  jewelry: ['gold_luxury', 'minimal_silver', 'watches_off', 'perfume_off'],
  watches: ['classic_watch', 'smart_watch', 'eyewear_off'],
  plants_home: ['botanical_calm', 'plants', 'home_decor', 'furniture', 'home_kitchen'],
  beauty: ['skincare_clean', 'glam_beauty', 'fragrance_off', 'grooming'],
  books: ['literary_classic', 'educational'],
  kids: ['playful_kids', 'kids_fashion', 'toys', 'kids_electronics'],
  pets: ['pet_care'],
  fitness: ['gym_performance', 'sportswear', 'supplements', 'outdoor_off', 'footwear_off'],
  handmade: ['artisan_craft'],
  digital: ['saas_digital', 'courses', 'hardware_off'],
  car_care: ['car_detailing'],
  general: ['general_store', 'luggage', 'general'],
};

/** Buckets a subStyle directive may allocate hero/secondary/product
 *  photos from. Anything outside this list is incoherent for that
 *  directive (raw produce for a restaurant, coffee for a bakery…). */
export const DIRECTIVE_BUCKETS: Record<
  BrandPreviewNiche,
  Partial<Record<BrandPreviewSubStyle, readonly string[]>>
> = {
  fashion: {
    streetwear_oversized: ['streetwear_oversized', 'tshirts', 'hoodies', 'pants'],
    classic_atelier: ['classic_atelier', 'outerwear'],
    modest_editorial: ['modest_editorial', 'outerwear'],
    sportswear: ['sportswear', 'tshirts', 'hoodies', 'pants'],
  },
  food: {
    culinary_dark: ['restaurant_meals'],
    specialty_coffee: ['specialty_coffee'],
  },
  perfume: {
    oriental_oud: ['oriental_oud'],
    fresh_luxury: ['fresh_luxury'],
  },
  electronics: {
    gaming_setup: ['gaming_setup', 'audio', 'accessories'],
    minimal_tech: ['minimal_tech', 'phones', 'laptops', 'audio', 'accessories'],
  },
  footwear: {
    sneaker_street: ['sneaker_street'],
    classic_leather: ['classic_leather'],
  },
  jewelry: {
    gold_luxury: ['gold_luxury'],
    minimal_silver: ['minimal_silver'],
  },
  watches: {
    classic_watch: ['classic_watch'],
    smart_watch: ['smart_watch'],
  },
  plants_home: {
    botanical_calm: ['botanical_calm', 'plants'],
    home_decor: ['home_decor', 'furniture', 'home_kitchen'],
  },
  beauty: {
    skincare_clean: ['skincare_clean'],
    glam_beauty: ['glam_beauty'],
  },
  books: {
    literary_classic: ['literary_classic'],
    educational: ['educational'],
  },
  kids: {
    playful_kids: ['playful_kids', 'toys'],
    kids_fashion: ['kids_fashion'],
  },
  pets: { pet_care: ['pet_care'] },
  fitness: {
    gym_performance: ['gym_performance', 'supplements'],
    sportswear: ['sportswear'],
  },
  handmade: { artisan_craft: ['artisan_craft'] },
  digital: {
    saas_digital: ['saas_digital'],
    courses: ['courses'],
  },
  car_care: { car_detailing: ['car_detailing'] },
  // A general store is mixed by definition; product-level exact
  // bucketing (luggage for bags) still applies per product.
  general: { general_store: ['general_store', 'luggage', 'general'] },
};

/** Ordered [bucket, pattern] classifiers per niche. First match
 *  wins; order encodes precedence (bags before shoes, coffee
 *  before bakery, watches-off before gold…). The same table
 *  classifies bank metadata (harvest names) and live product
 *  category/title text, so both sides speak one vocabulary. */
const MEDIA_BUCKET_PATTERNS: Partial<
  Record<BrandPreviewNiche, readonly (readonly [string, RegExp])[]>
> = {
  food: [
    ['specialty_coffee', /قهوة|بن مختص|بن إثيوبي|ماتشا|شاي|إبريق|كوب سيراميك|أكواب|مشروبات|coffee|matcha|tea|espresso|latte/i],
    ['bakery_desserts', /كيك|كرواسون|خبز|حلويات|حلوى|معجنات|شوكولاتة|كنافة|بقلاوة|دونات|مخبز|تورتة|cake|bakery|dessert|croissant|bread|sweets|pastry/i],
    ['fresh_groceries', /خضار|فواكه|بطيخ|عسل|زيوت|بقالة|خضروات|فاكهة|grocer|vegetable|fruit|produce|honey/i],
    ['restaurant_meals', /برجر|بيتزا|شاورما|سوشي|ستيك|مشويات|مشاوي|فرايد|تشيكن|أطباق|اطباق|وجبة|وجبات|كومبو|مطعم|ساندويتش|باستا|سلطة|شوربة|لحم|دجاج|سمك|أكل|اكل|burger|pizza|shawarma|sushi|steak|grill|restaurant|meal|chicken|seafood|sausage|mushroom|ranch|diavola|knots|inferno/i],
  ],
  perfume: [
    ['oriental_oud', /عود|عنبر|شرقي|جلد|مسك|بخور|أورينتال|اوريتنال|oud|amber|musk|oriental/i],
    ['fresh_luxury', /عطر|برفان|زهري|ورد|فاخر|هدايا|شمعة|صابون|لوشن|كريم|بوكيه|perfume|fragrance|floral/i],
  ],
  electronics: [
    ['smart_watches', /ساعة ذكية|ساعات ذكية|smart ?watch/i],
    ['gaming_setup', /سيت-أب|جيمنج|جيمينج|كيبورد|ماوس|يد تحكم|كونسول|gaming|keyboard|mouse|console/i],
    ['audio', /سماعة|سماعات|مايك|بودكاست|headphone|earbuds|speaker|microphone/i],
    ['phones', /موبايل|هاتف|آيفون|ايفون|phone|iphone|smartphone/i],
    ['laptops', /لابتوب|ماك بوك|laptop|macbook|notebook/i],
    ['accessories', /باور بانك|شاحن|إكسسوارات|اكسسوارات|كابل|charger|power ?bank|accessories/i],
  ],
  footwear: [
    ['bags', /شنطة|شنط|حقيبة|حقائب|محفظة|bag|backpack|handbag|wallet/i],
    ['accessories', /كاب|شراب|جوارب|cap|socks/i],
    ['classic_leather', /جلد|كلاسيك|بوت|رسمي|leather|classic|boots?|formal/i],
    ['sneaker_street', /سنيكرز|كوتشي|حذاء|أحذية|احذية|رياضي|جري|رانر|سكيت|sneakers?|shoes?|runner|sport/i],
  ],
  jewelry: [
    ['watches_off', /ساعة|ساعات|watch/i],
    ['perfume_off', /عطر|برفان|perfume/i],
    ['gold_luxury', /ذهب|دهب|ذهبي|gold/i],
    ['minimal_silver', /فضة|فضي|لؤلؤ|ألماس|الماس|حجر|silver|pearl|diamond/i],
  ],
  watches: [
    ['eyewear_off', /نظارة|نظارات|glasses|sunglasses/i],
    ['smart_watch', /ذكية|ذكي|AMOLED|تتبع|smart/i],
    ['classic_watch', /ساعة|ساعات|كلاسيك|كرونوغراف|كرونو|جلد|ستيل|ذهبية|ميناء|watch|classic|chrono/i],
  ],
  plants_home: [
    ['home_kitchen', /مطبخ|خلاط|فرن|سكاكين|طهي|أكواب|مج|زجاجة زيت|غسالة|حلة|kitchen|blender/i],
    ['plants', /نبات|مونستيرا|بوتس|عصارية|شتلات|ورد|زنبق|بوكيه|أصيص|زراعة|شجرة|أشجار|غابة|plant|monstera/i],
    ['furniture', /كنبة|كرسي|طاولة|مصباح|لوحة|مزهرية|رفوف|سفرة|مكتب|منحوتة|أثاث|اثاث|ديكور|ركن معيشة|sofa|chair|table|decor|furniture/i],
  ],
  beauty: [
    ['fragrance_off', /عطر|برفان|perfume/i],
    ['grooming', /حلاقة|شفرة|shav/i],
    ['glam_beauty', /مكياج|أحمر شفاه|احمر شفاه|باليت|فرش مكياج|ماسكارا|makeup|lipstick|palette/i],
    ['skincare_clean', /سيروم|ماسك|كريم|لوشن|عناية|بشرة|زيت|ريتينول|سيراميد|شعر|صابون|skincare|serum|cream/i],
  ],
  books: [
    ['educational', /تعليمي|تعليم|موسوعة|تطوير الذات|أطفال|اطفال|تلوين|طبخ|وصفة|educational|children|cookbook/i],
    ['literary_classic', /رواية|روايات|شعر|قصص|كلاسيكية|كتاب|كتب|مكتبة|يوميات|novel|book|poetry/i],
  ],
  kids: [
    ['kids_fashion', /ملابس|تيشيرت|هودي|بنطلون|فستان|أزياء|clothing|fashion/i],
    ['kids_electronics', /كاميرا|يد تحكم|جهاز ألعاب|مايك|إلكتروني|camera|console/i],
    ['toys', /لعبة|ألعاب|العاب|مكعبات|قطار|روبوت|مجسمات|ألوان|عوامة|سجادة|صابون أطفال|حلقات|سيارة لعبة|لوحية|toys?|blocks/i],
  ],
  fitness: [
    ['outdoor_off', /دراجة|سكيت|bike|skate/i],
    ['footwear_off', /حذاء|سنيكرز|shoes?|sneakers?/i],
    ['supplements', /بروتين|فيتامين|كبسولة|مكمل|protein|vitamin|supplement/i],
    ['sportswear', /تيشيرت|شورت|هودي|بنطلون|طقم تدريب|ملابس|جاكيت|sportswear|training/i],
    ['gym_performance', /حزام|دمبل|أثقال|اثقال|تمرين|جيم|فوم رولر|ساعة رياضية|gym|dumbbell|workout/i],
  ],
  digital: [
    ['hardware_off', /مايك|سماعة|كاميرا|microphone|headphone/i],
    ['courses', /كورس|دورة|كتاب إلكتروني|تعليمي|course|ebook/i],
    ['saas_digital', /اشتراك|لوحة|قالب|أدوات|مساعد|ذكاء اصطناعي|محطة عمل|طقم عمل|برمجة|تحليلات|saas|subscription|template|dashboard/i],
  ],
  general: [
    ['luggage', /شنطة|شنط|حقيبة|حقائب|كابينة|سفر|bag|luggage|suitcase/i],
  ],
};

/**
 * Exact media bucket for a product/category/directive text inside
 * a niche; null when the text names no bucket (caller falls back
 * to the directive pool, never to a random other bucket).
 */
export function mediaBucketForText(
  niche: BrandPreviewNiche,
  text: string | null | undefined,
): string | null {
  const t = (text ?? '').trim();
  if (!t) return null;
  if (niche === 'fashion') {
    return fashionGarmentBucketForText(t);
  }
  for (const [bucket, pattern] of MEDIA_BUCKET_PATTERNS[niche] ?? []) {
    if (pattern.test(t)) return bucket;
  }
  return null;
}

/**
 * Directive buckets for a niche/subStyle, optionally narrowed by a
 * free-text directive or the merchant's categories (a food store
 * whose categories are خضار/فواكه is a grocery directive even though
 * its subStyle default is culinary_dark; كيك/معجنات is bakery).
 */
export function directiveBucketsFor(input: {
  niche: BrandPreviewNiche;
  subStyle?: BrandPreviewSubStyle | string | null;
  directive?: string | null;
  categories?: readonly string[] | null;
}): readonly string[] {
  const { niche } = input;
  const text = [input.directive ?? '', ...(input.categories ?? [])]
    .filter(Boolean)
    .join(' ');
  const named = text ? mediaBucketForText(niche, text) : null;
  // A named bucket from directive/categories wins when it is a real
  // bucket of the niche and not an off-subject harvest bucket.
  if (
    named &&
    !named.endsWith('_off') &&
    (MEDIA_BUCKETS_BY_NICHE[niche] as readonly string[]).includes(named)
  ) {
    // Food/electronics/etc: the named bucket is the directive.
    // Fashion garment buckets are product-level, not a store
    // directive, so fashion keeps its subStyle buckets.
    if (niche !== 'fashion') return [named];
  }
  const sub = normalizeSubStyle(niche, input.subStyle);
  return (
    DIRECTIVE_BUCKETS[niche][sub] ??
    DIRECTIVE_BUCKETS[niche][DEFAULT_SUB_STYLE[niche]] ??
    MEDIA_BUCKETS_BY_NICHE[niche]
  );
}

// ---------------------------------------------------------------------------
// Lazy per-niche media banks (Task B, 2026-12-19).
//
// src/data/niche-media/<niche>.json — >= 200 unique verified image
// URLs per niche (219-240/niche, 4006 total at build), harvested from
// the existing catalog (registry + product pools + explicit
// products/heroes mapped by native niche, off-subject pool cycle
// slots excluded) and topped up for thin niches with real Pexels
// ids found via image search (description-filtered: no women, no
// named brands, subject keyword required). Every URL was HEAD-
// checked (200 + image/*) and GET-checked at w=160 for real
// dimensions before it entered a bank; scripts/
// verify-niche-media-200.mjs re-verifies counts, uniqueness,
// metadata and HTTP status. focal is the honest centre default
// {0.5, 0.5} — no per-photo focal detection was run.
//
// Each JSON is its own lazy chunk: loadNicheMediaBank(niche)
// dynamic-imports exactly one bank, only when that niche's brand
// preview activates (registry.ensureNicheEngineLoaded(niche)).
// The banks never ride the entry/store bundle, and this module
// itself stays server-safe (the analyze-niche API imports it):
// the JSON imports are dynamic and never fire server-side.
// Until a bank lands, allocation falls back to the curated
// NICHE_MEDIA_REGISTRY above, byte-identically to before.
// ---------------------------------------------------------------------------

export interface NicheMediaBankImage {
  url: string;
  /** Sub-style / garment / pool bucket the photo was harvested under. */
  subBucket: string;
  orientation: 'landscape' | 'portrait' | 'square';
  /** Real pixel size of the w=160 verification GET (aspect-true). */
  width: number;
  height: number;
  focal: { x: number; y: number };
  source: 'registry' | 'harvest' | 'catalog-pool' | 'catalog-explicit' | 'catalog-hero';
}

export interface NicheMediaBank {
  niche: BrandPreviewNiche;
  version: number;
  verifiedAt: string;
  count: number;
  images: readonly NicheMediaBankImage[];
}

const NICHE_MEDIA_BANK_LOADERS: Record<
  BrandPreviewNiche,
  () => Promise<{ default: unknown }>
> = {
  fashion: () => import('../data/niche-media/fashion.json'),
  food: () => import('../data/niche-media/food.json'),
  perfume: () => import('../data/niche-media/perfume.json'),
  electronics: () => import('../data/niche-media/electronics.json'),
  footwear: () => import('../data/niche-media/footwear.json'),
  jewelry: () => import('../data/niche-media/jewelry.json'),
  watches: () => import('../data/niche-media/watches.json'),
  plants_home: () => import('../data/niche-media/plants_home.json'),
  beauty: () => import('../data/niche-media/beauty.json'),
  books: () => import('../data/niche-media/books.json'),
  kids: () => import('../data/niche-media/kids.json'),
  pets: () => import('../data/niche-media/pets.json'),
  fitness: () => import('../data/niche-media/fitness.json'),
  handmade: () => import('../data/niche-media/handmade.json'),
  digital: () => import('../data/niche-media/digital.json'),
  car_care: () => import('../data/niche-media/car_care.json'),
  general: () => import('../data/niche-media/general.json'),
};

const loadedMediaBanks = new Map<BrandPreviewNiche, NicheMediaBank>();
const loadingMediaBanks = new Map<
  BrandPreviewNiche,
  Promise<NicheMediaBank | null>
>();

function asMediaBank(niche: BrandPreviewNiche, raw: unknown): NicheMediaBank | null {
  if (!raw || typeof raw !== 'object') return null;
  const bank = raw as Partial<NicheMediaBank>;
  if (!Array.isArray(bank.images) || bank.images.length === 0) return null;
  const images = bank.images.filter(
    (img): img is NicheMediaBankImage =>
      Boolean(img) &&
      typeof img.url === 'string' &&
      img.url.startsWith('https://'),
  );
  if (images.length === 0) return null;
  return {
    niche,
    version: typeof bank.version === 'number' ? bank.version : 1,
    verifiedAt: typeof bank.verifiedAt === 'string' ? bank.verifiedAt : '',
    count: images.length,
    images,
  };
}

/** Synchronous read for allocation paths; null until the lazy
 *  per-niche chunk lands (registry fallback meanwhile). */
export function getLoadedNicheMediaBank(
  niche: string | null | undefined,
): NicheMediaBank | null {
  if (!isBrandPreviewNiche(niche)) return null;
  return loadedMediaBanks.get(niche) ?? null;
}

export function isNicheMediaBankLoaded(
  niche: string | null | undefined,
): boolean {
  return getLoadedNicheMediaBank(niche) !== null;
}

/** Register an already-fetched bank (verify scripts / server
 *  preload). Returns the normalized bank or null when malformed. */
export function registerNicheMediaBank(
  niche: BrandPreviewNiche,
  raw: unknown,
): NicheMediaBank | null {
  const bank = asMediaBank(niche, raw);
  if (bank) loadedMediaBanks.set(niche, bank);
  return bank;
}

/** Load (once) the media bank for one niche — one lazy JSON chunk.
 *  Unknown niche / chunk failure resolves null; allocation keeps
 *  using the curated registry, so a failed bank never breaks the
 *  preview. A later call retries after a failure. */
export function loadNicheMediaBank(
  niche: string | null | undefined,
): Promise<NicheMediaBank | null> {
  if (!isBrandPreviewNiche(niche)) return Promise.resolve(null);
  const loaded = loadedMediaBanks.get(niche);
  if (loaded) return Promise.resolve(loaded);
  const existing = loadingMediaBanks.get(niche);
  if (existing) return existing;
  const promise = NICHE_MEDIA_BANK_LOADERS[niche]()
    .then((mod) => registerNicheMediaBank(niche, mod.default))
    .catch(() => null)
    .finally(() => {
      loadingMediaBanks.delete(niche);
    });
  loadingMediaBanks.set(niche, promise);
  return promise;
}

export interface MediaDirectiveInput {
  directive?: string | null;
  categories?: readonly string[] | null;
}

/** Registry-pool ids whose harvest name classifies into a bucket
 *  outside the subStyle directive (raw produce/bakery inside
 *  culinary_dark, watches inside jewelry, bags inside footwear…).
 *  Filtered out of the pre-bank registry fallback only; the loaded
 *  bank carries fine subBuckets and needs no such list. Generated
 *  2026-12-19 from pool-cycle / explicit product names. */
const REGISTRY_OFF_DIRECTIVE_IDS: Record<string, readonly number[]> = {
  "food/culinary_dark": [
    29538417,
    30853716,
    30888631,
    12974963,
    12326410,
    1070858,
    29538418,
    14565937,
    2987747,
    14650541,
    3084068,
    31872026,
    7149383
  ],
  "electronics/minimal_tech": [
    9584702,
    9584703,
    5083216
  ],
  "footwear/sneaker_street": [
    19281814,
    26902743,
    27113469,
    3889627,
    5699798,
    14108062
  ],
  "footwear/classic_leather": [
    7054799,
    10919291,
    13456164,
    5330726,
    16747158,
    9965910
  ],
  "jewelry/gold_luxury": [
    94843,
    36172131,
    5656590,
    30541177
  ],
  "jewelry/minimal_silver": [
    28933799,
    36475269,
    4235659,
    17368715,
    2983462,
    31321625,
    17368473,
    5775421,
    9953658,
    618866,
    5442465,
    17127862,
    15871502,
    12320902
  ],
  "plants_home/botanical_calm": [
    14608169,
    5598279
  ],
  "plants_home/home_decor": [
    33646085,
    29617034,
    14792098
  ],
  "beauty/glam_beauty": [
    8450248,
    16239693,
    14297662,
    15096784,
    29395415,
    19981303,
    36271649,
    8796359
  ]
};

/** Same-bucket verified ids (from the niche bank) supplementing
 *  registry subStyle pools that fall under the 24-window floor
 *  once off-directive ids are filtered — coherence without
 *  widening into another subject. */
const REGISTRY_DIRECTIVE_SUPPLEMENT: Record<string, readonly number[]> = {
  "food/culinary_dark": [
    36682990,
    36782576,
    11463204,
    10065177,
    26575530,
    13823476,
    5779364,
    12123662,
    36683020,
    10749578,
    8672037,
    28308008,
    8444547,
    13795311,
    5779417,
    29850814,
    36734912,
    27643009,
    37260685,
    12653336,
    31450869,
    8998353,
    12123661,
    18007687
  ],
  "footwear/classic_leather": [
    19281814,
    26902743,
    3889627,
    5699798,
    5669253,
    12210270,
    34968265,
    293406,
    12210271,
    2057484,
    6207213,
    186037,
    15059774,
    6328922,
    6766352,
    33812005,
    6207132,
    8193568,
    30576967,
    906361,
    718981,
    9930070,
    33937416,
    5795496
  ],
  "jewelry/minimal_silver": [
    265906,
    11585639,
    1378706,
    7217527,
    11585628,
    11560352,
    11585646,
    5370646,
    10318308,
    722905,
    32841967,
    9145345,
    16063791,
    168927,
    9430992,
    10820346,
    12881,
    33370257,
    20403806,
    9420694,
    2732096,
    16702313,
    8891959,
    28317298
  ],
  "watches/classic_watch": [
    19810831,
    10343908,
    9561316,
    277319,
    35050218,
    1697570,
    1401847,
    34837833,
    14525782,
    9200228,
    1467188,
    30838492,
    10347090,
    13212338,
    4972851,
    10658200,
    1697569,
    13645771,
    6813126,
    13009437,
    5081923,
    9982597,
    3930609,
    29217139
  ],
  "beauty/glam_beauty": [
    7290632,
    12955707,
    251274,
    4889723,
    6479582,
    2536965,
    1202961,
    5881083,
    36789215,
    34321280,
    4699224,
    7667664,
    36136148,
    1830447,
    15898036,
    6144292,
    5128193,
    1499511,
    4938501,
    3800060,
    1115128,
    3609620,
    7290739,
    1389381
  ],
  "kids/kids_fashion": [
    27130256,
    2271522,
    4491701, 3661243, 7444982, 7123083, 3993855, 1329317, 6693300, 7436131
  ]
};

/** Bank URLs inside the directive buckets only, in bank priority
 *  order. Coherence over raw pool size: a restaurant directive
 *  never allocates coffee/produce/bakery photos, however many the
 *  bank holds. Widens to the niche's other non-off buckets only
 *  when the directive pool cannot fill a 24-window (kids_fashion's
 *  subject-pure ceiling), and to the whole bank only as a last
 *  resort. Empty when the bank has not loaded. */
export function nicheMediaBankPool(
  niche: BrandPreviewNiche,
  subStyle?: BrandPreviewSubStyle | string | null,
  directiveInput: MediaDirectiveInput = {},
): string[] {
  const bank = loadedMediaBanks.get(niche);
  if (!bank) return [];
  const buckets = directiveBucketsFor({ niche, subStyle, ...directiveInput });
  const inBuckets = (allowed: readonly string[]): string[] => {
    const set = new Set(allowed);
    return [
      ...new Set(
        bank.images.filter((img) => set.has(img.subBucket)).map((img) => img.url),
      ),
    ];
  };
  const own = inBuckets(buckets);
  if (own.length >= 24) return own;
  const widened = inBuckets(
    MEDIA_BUCKETS_BY_NICHE[niche].filter(
      (b) =>
        !b.endsWith('_off') &&
        !['kids_electronics', 'bags', 'accessories', 'smart_watches'].includes(b),
    ),
  );
  if (widened.length >= 24) return widened;
  return [...new Set(bank.images.map((img) => img.url))];
}

/** Bank URLs of one exact bucket (product-level allocation). */
export function nicheMediaBucketPool(
  niche: BrandPreviewNiche,
  bucket: string,
): string[] {
  const bank = loadedMediaBanks.get(niche);
  if (!bank) return [];
  return [
    ...new Set(
      bank.images.filter((img) => img.subBucket === bucket).map((img) => img.url),
    ),
  ];
}

/** Directive-coherent photo URLs for a niche/subStyle. Loaded
 *  bank: directive buckets only (see nicheMediaBankPool). Before
 *  the bank lands: the curated registry subStyle pool minus its
 *  known off-directive ids (REGISTRY_OFF_DIRECTIVE_IDS). */
export function nicheMediaPool(
  niche: BrandPreviewNiche,
  subStyle?: BrandPreviewSubStyle | string | null,
  directiveInput: MediaDirectiveInput = {},
): string[] {
  const bankPool = nicheMediaBankPool(niche, subStyle, directiveInput);
  if (bankPool.length > 0) return bankPool;
  const bySub = NICHE_MEDIA_REGISTRY[niche];
  if (!bySub) return [];
  const wanted = normalizeSubStyle(niche, subStyle);
  const ids =
    bySub[wanted] ??
    bySub[DEFAULT_SUB_STYLE[niche]] ??
    Object.values(bySub).find((pool) => pool && pool.length > 0) ??
    [];
  const off = new Set(REGISTRY_OFF_DIRECTIVE_IDS[`${niche}/${wanted}`] ?? []);
  const coherent = [
    ...new Set([
      ...ids.filter((id) => !off.has(id)),
      ...(REGISTRY_DIRECTIVE_SUPPLEMENT[`${niche}/${wanted}`] ?? []),
    ]),
  ];
  return (coherent.length >= 8 ? coherent : [...new Set(ids)]).map(pexelsUrl);
}

/**
 * Allocation pool: the directive-coherent pool. The 24-window hero
 * guarantee holds whenever it holds >= 24 photos (every directive
 * after the bank relabel except subject-pure kids_fashion, which
 * widens inside nicheMediaBankPool); hero uniqueness across all
 * 150 templates is deliberately traded for subject coherence when
 * a directive bucket is smaller than the catalog.
 */
function allocationPool(
  niche: BrandPreviewNiche,
  subStyle?: BrandPreviewSubStyle | string | null,
  directiveInput: MediaDirectiveInput = {},
): string[] {
  return nicheMediaPool(niche, subStyle, directiveInput);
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
 * Catalog order for allocation (Module 2): STUDIO_TEMPLATES pinned
 * order (Specials/flagships first, Darb last, middle in catalog
 * order — studioData.pinFlagshipTemplates), snapshotted 2026-12-19
 * (153 slugs). Embedded as plain strings so this lazy engine never
 * imports the catalog. A template added later is absent here and
 * falls back to a hashed index until the snapshot is refreshed —
 * allocation stays deterministic either way.
 */
export const TEMPLATE_ALLOCATION_ORDER: readonly string[] = [
  'inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether',
  'chrono', 'void-raw', 'kutla-studio', 'noise-street', 'naseem-perfume', 'codebase-dev',
  'kicks', 'nabta-plants', 'sitra-modest', 'sketch-order', 'volt', 'quantum-trade',
  'payflow-tech', 'aura-store', 'cinehome', 'all-store', 'volt-sport', 'bayti-living',
  'electra-ev', 'sanaa-handmade', 'palette-studio', 'daftar-paper', 'playzone-gaming', 'roast-coffee',
  'decora-home', 'frame', 'kaset', 'set', 'cero', 'mada',
  'kode', 'teko', 'athar', 'diya', 'madar', 'nawah',
  'port', 'meter', 'safo', 'rashfa', 'nada', 'hal',
  'naseej', 'chroma', 'ard', 'numo', 'voltlab', 'mihwar',
  'nasaq', 'kadr', 'sabk', 'fariq', 'riwaq', 'sarh',
  'oversized-tees', 'hoodie-store', 'joggers-pants', 'cargo-pants', 'basic-tees', 'youth-shirts',
  'summer-shorts', 'bomber-jackets', 'tracksuits', 'graphic-tees', 'clean-boutique', 'warm-basics',
  'active-wear', 'kaira-fashion', 'stardesign-fashion', 'sneaker-soul', 'gloria-fashion', 'swanky-fashion',
  'denim-store', 'stylish-shoes', 'modimal-fashion', 'ourfit-streetwear', 'kiddo-fashion', 'ultras-fashion',
  'watch-studio', 'electronics-eshop', 'cryonix-saas', 'yousuf-beauty', 'restaurant-dscode', '3legant-furniture',
  'kids-toys-figma', 'baby-toys', 'protein-mart', 'chilso-jewelers', 'shopery-grocery', 'beanie-coffee',
  'monito-pets', 'coldrose-perfume', 'plantly-plants', 'delicious-bakery', 'booksaw-books', 'glowy-skincare',
  'skate-store', 'pedalhub-bikes', 'wingtea-tea', 'ceramic-pottery', 'vaso-decor', 'faucet-fixtures',
  'flower-delivery', 'shoplite-store', 'handmade-craft', 'pet-world', 'rose-beauty', 'burger-house',
  'home-atelier', 'shawarma-spot', 'sushi-asian', 'oriental-sweets', 'juice-smoothie', 'ecomus',
  'glowify', 'mariela', 'toystore', 'store-starter', 'lens', 'sveltekit-commerce-vercel',
  'nuxt-commerce-vercel', 'blazity-ecommerce-vercel', 'catalyst-bigcommerce-vercel', 'wix-events-vercel', 'wamjewelry-ui8', 'kardone',
  'goemart', 'magicmart', 'detailed-car-care', 'focal-point', 'movers-framer', 'helexa',
  'cluster-webflow', 'woodland', 'massively', 'stellar', 'mosaic-lite', 'felix-cruip',
  'argon-cruip', 'podcast-cruip', 'pocket-tailwindplus', 'compass-tailwindplus', 'transmit-tailwindplus', 'flexi-ui8',
  'swiper-fintech-ui8', 'synctra-ui8', 'darb-bikes',
];

const ALLOCATION_INDEX: ReadonlyMap<string, number> = new Map(
  TEMPLATE_ALLOCATION_ORDER.map((slug, index) => [slug, index] as const),
);

/** Position used by the allocator + seeded copy: catalog index when
 *  known, else a stable hashed slot. */
export function templateAllocationIndex(templateSlug: string): number {
  return (
    ALLOCATION_INDEX.get(templateSlug) ??
    hashTemplateSlug(templateSlug) % TEMPLATE_ALLOCATION_ORDER.length
  );
}

function mixHash(hash: number): number {
  let h = hash >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

/** First stride in a fixed ladder coprime to `size`, so the hero
 *  sequence index*stride mod size cannot repeat inside `size`
 *  consecutive templates. */
function coprimeStride(size: number): number {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  for (const stride of [11, 7, 13, 5, 17, 19, 23, 29]) {
    if (gcd(stride, size) === 1) return stride;
  }
  return 1;
}

/**
 * Bank allocator stride (Task B): coprime to `size` (heroes cannot
 * repeat inside `size` consecutive templates — with a >= 200 bank
 * that covers all 150 catalog templates) AND no hero difference
 * inside a 24-window equals the secondary offset (floor(size/2)),
 * so hero+secondary slots stay disjoint in every 24-window too.
 */
function bankStride(size: number): number {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const offset = Math.floor(size / 2);
  const isClean = (stride: number): boolean => {
    if (gcd(stride, size) !== 1) return false;
    for (let k = 1; k < 24; k += 1) {
      const diff = (k * stride) % size;
      if (diff === offset || diff === size - offset) return false;
    }
    return true;
  };
  for (const stride of [11, 7, 13, 5, 17, 19, 23, 29, 31, 37]) {
    if (isClean(stride)) return stride;
  }
  // Small coherent pools (classic_atelier 53, smart_watch 49)
  // have no clean ladder stride; search every coprime stride,
  // preferring the largest minimum circular step so neighbouring
  // templates still land far apart in the pool. This keeps the
  // 24-window hero+secondary disjointness honest at pool >= 49
  // instead of weakening the verifier.
  let best = 0;
  let bestStep = -1;
  for (let stride = 2; stride < size; stride += 1) {
    if (!isClean(stride)) continue;
    const step = Math.min(stride, size - stride);
    if (step > bestStep) {
      bestStep = step;
      best = stride;
    }
  }
  return best || coprimeStride(size);
}

export interface NicheMediaSelection {
  hero: string;
  secondary: string;
  products: string[];
  poolSize: number;
}

/**
 * Unique allocator (Module 2): hero/cover is a stride walk over the
 * allocation pool keyed on the template's catalog index —
 * heroIdx = (index * stride + nicheOffset) mod poolSize with
 * stride coprime to poolSize, so any 24 consecutive templates in
 * catalog order get 24 distinct heroes whenever poolSize >= 24
 * (every niche/subStyle after the union fallback; proof script
 * checks all 130 windows x every subStyle). Pools >= 48 allocate
 * hero+secondary as disjoint pairs, so all 48 hero/secondary slots
 * in a 24-window are distinct too; smaller pools offset secondary
 * by half the pool (secondaries distinct among themselves).
 * Products are a seeded shuffle of the remaining pool (slug +
 * niche + subStyle), never repeating hero/secondary while the pool
 * has spare photos. Same slug + niche always yields the same slice.
 *
 * Task B bank pools (>= 160, i.e. a loaded >= 200 bank): hero is a
 * coprime-stride walk over the WHOLE bank, so all 150 templates
 * get distinct heroes for the niche; secondary is hero + half the
 * bank (distinct within the template, disjoint in any 24-window
 * by bankStride's condition); up to 40 distinct products follow
 * (adapted merge head+tail needs up to 32 unique images).
 */
export function nicheMediaForTemplate(input: {
  niche: BrandPreviewNiche;
  subStyle?: BrandPreviewSubStyle | string | null;
  /** Template slug/id (StudioTemplateMeta.id is the slug). */
  templateSlug: string;
  productCount?: number;
  /** Free-text merchant directive (e.g. «مخبز وحلويات», «بقالة خضار»)
   *  and/or merchant categories — narrows the directive buckets
   *  beyond the subStyle default. */
  directive?: string | null;
  categories?: readonly string[] | null;
  /** When given, products[i] is allocated from product i's exact
   *  category/title bucket (a كيك product gets a bakery photo even
   *  inside a restaurant directive; a برجر never gets coffee). */
  products?: readonly {
    category?: string | null;
    title?: string | null;
    name?: string | null;
  }[];
}): NicheMediaSelection | null {
  const pool = allocationPool(input.niche, input.subStyle, {
    directive: input.directive,
    categories: input.categories,
  });
  if (pool.length === 0) return null;
  const wanted = Math.max(0, Math.min(40, input.productCount ?? 6));
  const index = templateAllocationIndex(input.templateSlug);
  const nicheOffset =
    hashTemplateSlug(
      `${input.niche}|${normalizeSubStyle(input.niche, input.subStyle)}`,
    ) % pool.length;
  let heroIdx: number;
  let secondaryIdx: number;
  if (pool.length >= 48) {
    // Coprime-stride hero walk over the whole directive pool
    // (unique heroes = min(pool, 153)); secondary = hero + half
    // pool, and bankStride keeps hero/secondary slots disjoint in
    // every 24-window.
    heroIdx =
      (index * bankStride(pool.length) + nicheOffset) % pool.length;
    secondaryIdx =
      (heroIdx + Math.max(1, Math.floor(pool.length / 2))) % pool.length;
  } else {
    heroIdx = (index * coprimeStride(pool.length) + nicheOffset) % pool.length;
    secondaryIdx =
      pool.length > 1
        ? (heroIdx + Math.max(1, Math.floor(pool.length / 2))) % pool.length
        : heroIdx;
  }
  const hero = pool[heroIdx] as string;
  const secondary = pool[secondaryIdx] as string;
  const seed = mixHash(
    hashTemplateSlug(
      `${input.templateSlug}|${input.niche}|${normalizeSubStyle(input.niche, input.subStyle)}`,
    ),
  );
  const spare = pool.filter((_, i) => i !== heroIdx && i !== secondaryIdx);
  // No duplicates ever: one seeded shuffle of the spare pool,
  // capped at the spare size (bank pools always have >= 20 spare).
  const take = Math.min(wanted, spare.length);
  const directiveProducts = seededShuffle(spare.length, mixHash(seed))
    .slice(0, take)
    .map((idx) => spare[idx] as string);
  // Exact-bucket product allocation: each named product draws from
  // its own category/title bucket, seeded per template+slot and
  // excluding hero/secondary/already-assigned photos. Products
  // whose text names no bucket keep the directive-pool photo.
  let products = directiveProducts;
  if (input.products && input.products.length > 0) {
    const used = new Set<string>([hero, secondary]);
    const exactRows = input.products.map((prod, i) => {
      const exact = nicheProductImageUrl({
        niche: input.niche,
        subStyle: input.subStyle,
        category: prod.category,
        title: prod.title ?? prod.name,
        templateSlug: input.templateSlug,
        slot: i,
        exclude: [...used],
      });
      const chosen = exact ?? directiveProducts[i % Math.max(1, directiveProducts.length)] ?? hero;
      used.add(chosen);
      return chosen;
    });
    // Exact rows lead; the directive slice still fills the full
    // requested count (tail/floor spares) with unused photos.
    products = [...exactRows];
    for (const url of directiveProducts) {
      if (products.length >= wanted) break;
      if (!used.has(url)) {
        used.add(url);
        products.push(url);
      }
    }
    products = products.slice(0, Math.max(wanted, exactRows.length));
  }
  return { hero, secondary, products, poolSize: pool.length };
}

/**
 * onError fallback chain (Task B): the next verified bank/registry
 * images after a failed one, deterministic for the niche/subStyle.
 * Same-subBucket bank photos lead; the failed URL and anything in
 * `exclude` (already on screen / already tried) are skipped, so a
 * caller can walk the chain on successive img onError events and
 * never loop or repeat a visible photo:
 *
 *   const chain = nicheImageFallbackChain({ niche, subStyle,
 *     failedUrl: img.src, exclude: visibleUrls });
 *   img.onerror = () => { const next = chain.shift();
 *     if (next) img.src = next; };
 *
 * Works before the bank loads too (curated registry pool).
 */
export function nicheImageFallbackChain(input: {
  niche: BrandPreviewNiche;
  subStyle?: BrandPreviewSubStyle | string | null;
  failedUrl?: string | null;
  exclude?: readonly string[];
  limit?: number;
}): string[] {
  const pool = allocationPool(input.niche, input.subStyle);
  if (pool.length === 0) return [];
  const excluded = new Set(input.exclude ?? []);
  if (input.failedUrl) excluded.add(input.failedUrl);
  const start = input.failedUrl ? pool.indexOf(input.failedUrl) : -1;
  const rotated =
    start >= 0
      ? [...pool.slice(start + 1), ...pool.slice(0, start)]
      : pool;
  const bank = loadedMediaBanks.get(input.niche);
  const failedBucket = bank?.images.find(
    (img) => img.url === input.failedUrl,
  )?.subBucket;
  const bucketOf = new Map(bank?.images.map((img) => [img.url, img.subBucket]));
  // Same exact bucket first, then the rest of the directive pool
  // (allocationPool is already directive-restricted, so a failed
  // restaurant photo can never fall back to produce/coffee).
  const ordered = failedBucket
    ? [
        ...rotated.filter((url) => bucketOf.get(url) === failedBucket),
        ...rotated.filter((url) => bucketOf.get(url) !== failedBucket),
      ]
    : rotated;
  const limit = Math.max(0, Math.min(50, input.limit ?? 10));
  const chain: string[] = [];
  for (const url of ordered) {
    if (chain.length >= limit) break;
    if (!excluded.has(url)) chain.push(url);
  }
  return chain;
}

/** Single next verified image for an img onError handler; null
 *  when the pool is exhausted (caller keeps its placeholder). */
export function nextVerifiedNicheImage(input: {
  niche: BrandPreviewNiche;
  subStyle?: BrandPreviewSubStyle | string | null;
  failedUrl?: string | null;
  exclude?: readonly string[];
}): string | null {
  return nicheImageFallbackChain({ ...input, limit: 1 })[0] ?? null;
}


/** Exact garment bucket for an Arabic/English category or product
 *  label; null when the label names no garment (caller falls back
 *  to the general fashion slice). Order matters: هوديز وسويت شيرت
 *  must win over a generic شيرت, بنطلون over طقم. */
export function fashionGarmentBucketForText(
  text: string | null | undefined,
): FashionGarmentBucket | null {
  const t = (text ?? '').toLowerCase();
  if (!t) return null;
  if (/هودي|هوديز|سويت|ميلتون|hoodie|sweatshirt/.test(t)) return 'hoodies';
  if (/بنطلون|جينز|كارجو|وايد|شورت|pants|jeans|cargo|shorts|trousers/.test(t)) return 'pants';
  if (/تيشيرت|تي شيرت|t-?shirt|tee/.test(t)) return 'tshirts';
  if (/جاكيت|معطف|بدلة|بدله|بليزر|قميص|كوت|jacket|coat|blazer|shirt|suit/.test(t)) return 'outerwear';
  if (/الأكثر|الاكثر|تشكيلة|كل المنتجات|جديد|best|collection|new/.test(t)) return 'racks';
  return null;
}

/** Deterministic exact-garment photo for a category/product slot:
 *  seeded on template + bucket + slot so neighbouring templates
 *  differ and the same template is stable. Standalone garments
 *  lead each bucket, so category cards read as product shots. */
export function fashionGarmentImageUrl(
  label: string | null | undefined,
  templateSlug: string,
  slot: number,
): string | null {
  const bucket = fashionGarmentBucketForText(label);
  if (!bucket) return null;
  const all = FASHION_GARMENT_BUCKETS[bucket];
  if (all.length === 0) return null;
  // Category-card slots (0-1) prefer standalone garments so the
  // label reads on the product itself; deeper product slots use
  // the full bucket (standalone + editorial models).
  const standalone = all.filter((id) => FASHION_STANDALONE_IDS.has(id));
  const ids = slot <= 1 && standalone.length > 0 ? standalone : all;
  const seed = hashTemplateSlug(`${templateSlug}|garment|${bucket}`);
  const idx = (seed + Math.max(0, slot) * 7) % ids.length;
  return pexelsUrl(ids[idx] as number);
}

/**
 * Exact-bucket product photo for any niche: the product's
 * category/title decides the bucket (برجر→restaurant_meals,
 * كيك→bakery_desserts, سلة خضار→fresh_groceries, بن مختص→
 * specialty_coffee, شنطة→bags, سماعة→audio, خاتم ذهب→gold_luxury…),
 * seeded on template+bucket+slot, excluding already-visible
 * photos. Returns null when the text names no bucket or the bank
 * has not loaded — caller keeps its directive-pool photo. Fashion
 * delegates to the exact-garment allocator.
 */
export function nicheProductImageUrl(input: {
  niche: BrandPreviewNiche;
  subStyle?: BrandPreviewSubStyle | string | null;
  category?: string | null;
  title?: string | null;
  templateSlug: string;
  slot?: number;
  exclude?: readonly string[];
}): string | null {
  const slot = Math.max(0, input.slot ?? 0);
  if (input.niche === 'fashion') {
    const url = fashionGarmentImageUrl(
      input.category || input.title,
      input.templateSlug,
      slot,
    );
    return url && !(input.exclude ?? []).includes(url) ? url : url;
  }
  const bucket =
    mediaBucketForText(input.niche, input.category) ??
    mediaBucketForText(input.niche, input.title) ??
    mediaBucketForText(
      input.niche,
      `${input.category ?? ''} ${input.title ?? ''}`,
    );
  if (!bucket || bucket.endsWith('_off')) return null;
  const pool = nicheMediaBucketPool(input.niche, bucket).filter(
    (url) => !(input.exclude ?? []).includes(url),
  );
  if (pool.length === 0) return null;
  const seed = hashTemplateSlug(
    `${input.templateSlug}|bucket|${input.niche}|${bucket}`,
  );
  return pool[(seed + slot * 7) % pool.length] as string;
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
  /** Compare-at (discount) price; only kept when above price. */
  compareAtPrice?: number;
  category?: string;
  description?: string;
}

export interface NicheSuggestions {
  tone: CopyTone;
  heroTitle: string;
  description: string;
  accentColor: string;
  categories: string[];
  products: NicheSuggestionProduct[];
}

interface NicheBankEntry extends Omit<NicheSuggestions, 'heroTitle' | 'tone'> {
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
      modest_editorial: 'عبايات وفساتين بأناقة هادية',
      sportswear: 'لبس رياضي يتحرك معاك',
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

// ---------------------------------------------------------------------------
// Module 3 copy bank (2026-12-19): 24 tones x per-niche subjects,
// category bank (8/niche) and product bank (existing 6 + 12 extra =
// 18/niche; general 16). Fallback banks cover all 17 niches (the 15
// core niches plus car_care/general). Gemini answers in the same
// shape (tone enum + <=4 categories + <=12 products) and is purged /
// refilled from this bank by sanitizeNicheAnalysis, so Gemini and
// fallback copy can never drift apart in structure.
// ---------------------------------------------------------------------------

export type CopyTone =
  | 'bold' | 'minimal' | 'luxury' | 'playful' | 'warm' | 'technical'
  | 'editorial' | 'street' | 'classic' | 'modest' | 'sporty' | 'cozy'
  | 'fresh' | 'dark' | 'premium' | 'friendly' | 'urgent' | 'artisanal'
  | 'scientific' | 'romantic' | 'youthful' | 'professional' | 'eco'
  | 'nostalgic';

export const COPY_TONES: readonly CopyTone[] = [
  'bold', 'minimal', 'luxury', 'playful', 'warm', 'technical',
  'editorial', 'street', 'classic', 'modest', 'sporty', 'cozy',
  'fresh', 'dark', 'premium', 'friendly', 'urgent', 'artisanal',
  'scientific', 'romantic', 'youthful', 'professional', 'eco',
  'nostalgic',
];

export function isCopyTone(value: unknown): value is CopyTone {
  return typeof value === 'string' && (COPY_TONES as readonly string[]).includes(value);
}

interface TonePattern {
  headline: string;
  description: string;
}

/** {s} = niche subject phrase, {b} = niche benefit phrase. */
const TONE_PATTERNS: Record<CopyTone, TonePattern> = {
  bold: { headline: '{s} من غير تنازل', description: 'تشكيلة {s} جريئة وواضحة — {b}. اختار واطلب دلوقتي.' },
  minimal: { headline: '{s} ببساطة', description: '{s} من غير زحمة — {b}، وأسعار واضحة من أول نظرة.' },
  luxury: { headline: '{s} بلمسة فاخرة', description: 'تجربة {s} راقية بتفاصيل مدروسة — {b} يليق بذوقك.' },
  playful: { headline: '{s} يبسطك كل يوم', description: 'ألوان واختيارات {s} تخلي يومك أخف — {b} وبسعر حلو.' },
  warm: { headline: '{s} من القلب ليك', description: 'بنختار {s} بحب عشان يوصلك {b} — اطلب وانت مطمن.' },
  technical: { headline: '{s} بدقة محسوبة', description: 'مواصفات واضحة في كل {s} — {b} من غير مفاجآت.' },
  editorial: { headline: '{s} كأنه من مجلة', description: 'اختيارات {s} منتقاة بعناية تحريرية — {b} في كل قطعة.' },
  street: { headline: '{s} على ستايل الشارع', description: 'روح الشارع في كل {s} — {b} وحضور يتلاحظ.' },
  classic: { headline: '{s} كلاسيك ما بيقدمش', description: 'ذوق ثابت في {s} — {b} يناسب كل وقت وكل مناسبة.' },
  modest: { headline: '{s} بأناقة هادية', description: 'اختيارات {s} مريحة وراقية — {b} بذوق هادي.' },
  sporty: { headline: '{s} يتحرك معاك', description: 'أداء وراحة في {s} — {b} لهدفك الجاي، ابدأ دلوقتي.' },
  cozy: { headline: '{s} يدفي يومك', description: 'إحساس دافي ومريح مع {s} — {b} يخليك ترجع تاني.' },
  fresh: { headline: '{s} فريش كل يوم', description: 'جديد ومنعش: {s} — {b} مع توصيل سريع لبابك.' },
  dark: { headline: '{s} بحضور غامض', description: 'ستايل داكن وواثق في {s} — {b} يخطف العين.' },
  premium: { headline: '{s} بريميوم يستاهلك', description: 'جودة أعلى في {s} — {b} وتجربة شراء سهلة وواضحة.' },
  friendly: { headline: '{s} على قدك بالظبط', description: 'بنسهل عليك اختيار {s} — {b} وخدمة ودودة من أول طلب.' },
  urgent: { headline: '{s} قبل ما يخلص', description: 'تشكيلة {s} محدودة — {b}. الحق اطلب قبل نفاد الكمية.' },
  artisanal: { headline: '{s} معمول بإتقان', description: 'حرفية وتفاصيل في {s} — {b} ما تلاقيهوش في أي مكان.' },
  scientific: { headline: '{s} مبني على نتيجة', description: 'اختيارات {s} مدروسة ومجربة — {b} تقدر تعتمد عليه.' },
  romantic: { headline: '{s} يخطف القلب', description: 'تفاصيل ناعمة في {s} — {b} يليق بأجمل لحظاتك.' },
  youthful: { headline: '{s} بروح شبابية', description: 'طاقة وحركة في {s} — {b} لجيل بيحب يجرب الجديد.' },
  professional: { headline: '{s} باحترافية كاملة', description: 'اعتماد وثقة في {s} — {b} وخدمة تليق بشغلك.' },
  eco: { headline: '{s} بوعي ومسؤولية', description: 'اختيارات {s} صديقة لبيئتك — {b} من غير ما تضر بكرة.' },
  nostalgic: { headline: '{s} بريحة زمان', description: 'حنين وأصالة في {s} — {b} يرجعك لأجمل ذكرياتك.' },
};

/** Tones that match each niche (12/niche, affinity order). Seeded
 *  copy rotates inside this set only — tone-matched by construction. */
const TONES_BY_NICHE: Record<BrandPreviewNiche, readonly CopyTone[]> = {
  fashion: ['street', 'bold', 'youthful', 'editorial', 'minimal', 'classic', 'modest', 'dark', 'fresh', 'premium', 'playful', 'sporty'],
  food: ['warm', 'fresh', 'cozy', 'playful', 'urgent', 'artisanal', 'friendly', 'bold', 'nostalgic', 'premium', 'romantic', 'eco'],
  perfume: ['luxury', 'romantic', 'dark', 'premium', 'editorial', 'classic', 'fresh', 'warm', 'nostalgic', 'bold', 'minimal', 'artisanal'],
  electronics: ['technical', 'minimal', 'bold', 'professional', 'scientific', 'fresh', 'dark', 'premium', 'youthful', 'friendly', 'urgent', 'editorial'],
  footwear: ['street', 'sporty', 'bold', 'youthful', 'classic', 'fresh', 'minimal', 'dark', 'playful', 'premium', 'friendly', 'urgent'],
  jewelry: ['luxury', 'romantic', 'premium', 'editorial', 'classic', 'minimal', 'warm', 'artisanal', 'nostalgic', 'bold', 'fresh', 'cozy'],
  watches: ['classic', 'premium', 'technical', 'minimal', 'professional', 'luxury', 'dark', 'editorial', 'bold', 'scientific', 'nostalgic', 'fresh'],
  plants_home: ['eco', 'cozy', 'fresh', 'minimal', 'warm', 'artisanal', 'romantic', 'friendly', 'editorial', 'classic', 'nostalgic', 'playful'],
  beauty: ['fresh', 'romantic', 'premium', 'minimal', 'scientific', 'luxury', 'warm', 'playful', 'editorial', 'eco', 'friendly', 'bold'],
  books: ['editorial', 'classic', 'nostalgic', 'cozy', 'warm', 'minimal', 'romantic', 'professional', 'scientific', 'friendly', 'artisanal', 'fresh'],
  kids: ['playful', 'warm', 'friendly', 'fresh', 'youthful', 'cozy', 'eco', 'bold', 'urgent', 'minimal', 'romantic', 'nostalgic'],
  pets: ['warm', 'friendly', 'playful', 'cozy', 'fresh', 'eco', 'scientific', 'professional', 'minimal', 'urgent', 'bold', 'romantic'],
  fitness: ['sporty', 'bold', 'scientific', 'youthful', 'technical', 'professional', 'fresh', 'urgent', 'dark', 'minimal', 'friendly', 'premium'],
  handmade: ['artisanal', 'warm', 'cozy', 'romantic', 'nostalgic', 'eco', 'editorial', 'minimal', 'friendly', 'premium', 'playful', 'classic'],
  digital: ['technical', 'professional', 'minimal', 'scientific', 'bold', 'fresh', 'friendly', 'editorial', 'premium', 'youthful', 'urgent', 'dark'],
  car_care: ['professional', 'technical', 'bold', 'premium', 'dark', 'scientific', 'fresh', 'friendly', 'classic', 'minimal', 'urgent', 'luxury'],
  general: ['friendly', 'fresh', 'bold', 'minimal', 'warm', 'playful', 'urgent', 'premium', 'classic', 'eco', 'professional', 'youthful'],
};

const DEFAULT_TONE_BY_SUBSTYLE: Partial<Record<BrandPreviewSubStyle, CopyTone>> = {
  streetwear_oversized: 'street',
  classic_atelier: 'classic',
  modest_editorial: 'modest',
  sportswear: 'sporty',
  culinary_dark: 'bold',
  specialty_coffee: 'cozy',
  oriental_oud: 'luxury',
  fresh_luxury: 'fresh',
  gaming_setup: 'dark',
  minimal_tech: 'minimal',
  sneaker_street: 'street',
  classic_leather: 'classic',
  gold_luxury: 'luxury',
  minimal_silver: 'minimal',
  classic_watch: 'classic',
  smart_watch: 'technical',
  botanical_calm: 'eco',
  home_decor: 'cozy',
  skincare_clean: 'scientific',
  glam_beauty: 'premium',
  literary_classic: 'editorial',
  educational: 'professional',
  playful_kids: 'playful',
  kids_fashion: 'warm',
  pet_care: 'warm',
  gym_performance: 'sporty',
  artisan_craft: 'artisanal',
  saas_digital: 'technical',
  courses: 'friendly',
  car_detailing: 'professional',
  general_store: 'friendly',
};

interface CopyBankExtra {
  subjects: readonly string[];
  benefit: string;
  categoriesBank: readonly string[];
  extraProducts: readonly NicheSuggestionProduct[];
}

const COPY_BANK_EXTRA: Record<BrandPreviewNiche, CopyBankExtra> = {
  fashion: {
    subjects: ['ملابس', 'هوديز وتيشيرتات', 'قطع أساسية', 'ستايل يومي'],
    benefit: 'خامات مريحة وقصّات مظبوطة',
    categoriesBank: ['الأكثر مبيعاً', 'هوديز وسويت شيرت', 'بنطلونات', 'تيشيرتات', 'جاكيتات', 'قمصان', 'أطقم', 'جديدنا'],
    extraProducts: [
      { title: 'جاكيت جينز كلاسيك', price: 980, category: 'جاكيتات' },
      { title: 'قميص كتان بقصة مريحة', price: 620, category: 'قمصان' },
      { title: 'جينز بقصة مستقيمة', price: 890, category: 'بنطلونات' },
      { title: 'هودي بسحاب أمامي', price: 790, category: 'هوديز وسويت شيرت' },
      { title: 'تيشيرت قطن بطبعة جرافيك', price: 480, category: 'تيشيرتات' },
      { title: 'بنطلون قماش كلاسيك', price: 650, category: 'بنطلونات' },
      { title: 'تريكو بياقة دائرية', price: 780, category: 'جديدنا' },
      { title: 'جاكيت كاجوال خفيف', price: 1150, category: 'جاكيتات' },
      { title: 'طقم رياضي قطعتين', price: 950, category: 'أطقم' },
      { title: 'قميص جينز بأزرار', price: 640, category: 'قمصان' },
      { title: 'سويت شيرت بياقة عالية', price: 690, category: 'هوديز وسويت شيرت' },
      { title: 'تيشيرت أساسي قطن مصري', price: 380, category: 'تيشيرتات' },
    ],
  },
  food: {
    subjects: ['أكل طازج', 'وجبات', 'طعم أصيل', 'أصناف مختارة'],
    benefit: 'مكونات طازجة وتجهيز يومي',
    categoriesBank: ['الأكثر طلباً', 'أطباق رئيسية', 'مشروبات', 'حلويات', 'مخبوزات', 'بن وقهوة', 'وجبات عائلية', 'جديدنا'],
    extraProducts: [
      { title: 'شاورما دجاج بالثومية', price: 95, category: 'أطباق رئيسية' },
      { title: 'شاورما لحم بالطحينة', price: 120, category: 'أطباق رئيسية' },
      { title: 'طبق مشويات مشكل', price: 320, category: 'وجبات عائلية' },
      { title: 'كرواسون زبدة فرنسي', price: 55, category: 'مخبوزات' },
      { title: 'قهوة عربية بالهيل 500جم', price: 450, category: 'بن وقهوة' },
      { title: 'شاي أخضر ياباني 100جم', price: 380, category: 'مشروبات' },
      { title: 'ستيك مدخن على الفحم', price: 480, category: 'أطباق رئيسية' },
      { title: 'سلة خضار طازج 5كجم', price: 180, category: 'الأكثر طلباً' },
      { title: 'بوكس فواكه موسمية 3كجم', price: 220, category: 'جديدنا' },
      { title: 'تشيز كيك فراولة', price: 150, category: 'حلويات' },
      { title: 'عصير برتقال فريش', price: 70, category: 'مشروبات' },
      { title: 'خبز صاج طازج — 5 أرغفة', price: 60, category: 'مخبوزات' },
    ],
  },
  perfume: {
    subjects: ['عطور', 'عود وبخور', 'روائح ثابتة', 'عطرك المفضل'],
    benefit: 'ثبات عالٍ وفوحان واضح',
    categoriesBank: ['عطور رجالي', 'عطور حريمي', 'عود وبخور', 'طقم هدايا', 'مسك', 'عطور صيفية', 'عطور شتوية', 'الأكثر مبيعاً'],
    extraProducts: [
      { title: 'عطر ورد بلغاري 100مل', price: 1450, category: 'عطور حريمي' },
      { title: 'عطر خشبي فاخر 100مل', price: 1650, category: 'عطور رجالي' },
      { title: 'دهن عود مركز 12مل', price: 950, category: 'عود وبخور' },
      { title: 'عطر حمضيات صيفي 100مل', price: 980, category: 'عطور صيفية' },
      { title: 'عطر فانيليا وعنبر شتوي', price: 1350, category: 'عطور شتوية' },
      { title: 'مسك الطهارة الأبيض 50مل', price: 480, category: 'مسك' },
      { title: 'بخور معمول ملكي 100جم', price: 720, category: 'عود وبخور' },
      { title: 'عطر جلد وتبغ رجالي', price: 1550, category: 'عطور رجالي' },
      { title: 'عطر ياسمين ناعم 75مل', price: 890, category: 'عطور حريمي' },
      { title: 'طقم هدية عطر وشمعة', price: 1100, category: 'طقم هدايا' },
      { title: 'معطر جسم بعد الاستحمام', price: 320, category: 'الأكثر مبيعاً' },
      { title: 'عطر سفر صغير 15مل', price: 350, category: 'الأكثر مبيعاً' },
    ],
  },
  electronics: {
    subjects: ['إلكترونيات', 'أجهزة ذكية', 'إكسسوارات تقنية', 'تقنية يومية'],
    benefit: 'ضمان وأسعار واضحة',
    categoriesBank: ['سماعات', 'موبايلات', 'لابتوبات', 'إكسسوارات', 'جيمنج', 'شواحن وباور', 'ساعات ذكية', 'الأكثر مبيعاً'],
    extraProducts: [
      { title: 'سماعات أذن لاسلكية بعلبة شحن', price: 1450, category: 'سماعات' },
      { title: 'موبايل ذكي 256GB', price: 14900, category: 'موبايلات' },
      { title: 'شاحن سريع 65W متعدد المنافذ', price: 550, category: 'شواحن وباور' },
      { title: 'يد تحكم جيمنج لاسلكية', price: 1350, category: 'جيمنج' },
      { title: 'حامل لابتوب ألومنيوم', price: 650, category: 'إكسسوارات' },
      { title: 'سماعة بلوتوث محمولة', price: 950, category: 'سماعات' },
      { title: 'كابل شحن سريع مضفر', price: 180, category: 'شواحن وباور' },
      { title: 'ماوس لاسلكي صامت', price: 420, category: 'إكسسوارات' },
      { title: 'كيبورد لاسلكي نحيف', price: 890, category: 'إكسسوارات' },
      { title: 'ساعة ذكية لتتبع الصحة', price: 1950, category: 'ساعات ذكية' },
      { title: 'جراب حماية موبايل شفاف', price: 220, category: 'موبايلات' },
      { title: 'لابتوب أعمال 14 بوصة', price: 22500, category: 'لابتوبات' },
    ],
  },
  footwear: {
    subjects: ['أحذية وسنيكرز', 'سنيكرز', 'خطوة مريحة', 'أحذية يومية'],
    benefit: 'مقاسات كاملة وخامات مريحة',
    categoriesBank: ['سنيكرز', 'أحذية جلد', 'رياضي', 'بوت', 'كاجوال', 'شنط', 'إكسسوارات', 'الأكثر مبيعاً'],
    extraProducts: [
      { title: 'سنيكرز أبيض كلاسيك', price: 1350, category: 'سنيكرز' },
      { title: 'حذاء جري خفيف', price: 1250, category: 'رياضي' },
      { title: 'حذاء كاجوال جلد', price: 1150, category: 'كاجوال' },
      { title: 'شنطة ظهر جلد طبيعي', price: 1450, category: 'شنط' },
      { title: 'شنطة يد جلد', price: 1650, category: 'شنط' },
      { title: 'سنيكرز ستريت ملون', price: 1550, category: 'سنيكرز' },
      { title: 'حذاء رسمي أسود', price: 1450, category: 'أحذية جلد' },
      { title: 'بوت شتوي مبطن', price: 1850, category: 'بوت' },
      { title: 'كاب قطن رياضي', price: 320, category: 'إكسسوارات' },
      { title: 'شراب قطن — 5 أزواج', price: 240, category: 'إكسسوارات' },
      { title: 'حذاء مشي يومي مريح', price: 1050, category: 'كاجوال' },
      { title: 'سنيكرز رانر بألوان جريئة', price: 1490, category: 'رياضي' },
    ],
  },
  jewelry: {
    subjects: ['مجوهرات', 'دهب وفضة', 'قطع لامعة', 'إكسسوارات راقية'],
    benefit: 'تشطيب نظيف وتصميم يدوم',
    categoriesBank: ['خواتم', 'سلاسل', 'أساور', 'طقم هدايا', 'أقراط', 'قلادات', 'الأكثر مبيعاً', 'جديدنا'],
    extraProducts: [
      { title: 'خاتم فضة بحجر أزرق', price: 950, category: 'خواتم' },
      { title: 'سوار لؤلؤ طبيعي', price: 1250, category: 'أساور' },
      { title: 'قلادة قلب دهب', price: 5400, category: 'قلادات' },
      { title: 'حلق دهب صغير', price: 2800, category: 'أقراط' },
      { title: 'سلسلة فضة إيطالي', price: 1100, category: 'سلاسل' },
      { title: 'طقم دهب هندي كامل', price: 18500, category: 'طقم هدايا' },
      { title: 'خاتم ألماس مينيمال', price: 12500, category: 'خواتم' },
      { title: 'سوار دهب مضفر', price: 6900, category: 'أساور' },
      { title: 'بروش زهرة مرصع', price: 1450, category: 'جديدنا' },
      { title: 'قلادة فضة بحرف', price: 850, category: 'قلادات' },
      { title: 'حلق حجر ملون', price: 720, category: 'أقراط' },
      { title: 'علبة هدية مجوهرات فاخرة', price: 450, category: 'طقم هدايا' },
    ],
  },
  watches: {
    subjects: ['ساعات', 'ساعة أنيقة', 'وقت بأناقة', 'ساعات كلاسيك وذكية'],
    benefit: 'تشطيب فاخر وضمان معتمد',
    categoriesBank: ['ساعات كلاسيك', 'ساعات ذكية', 'إكسسوارات', 'ساعات رياضية', 'أحزمة', 'الأكثر مبيعاً', 'جديدنا', 'هدايا'],
    extraProducts: [
      { title: 'ساعة ميناء أبيض كلاسيك', price: 3800, category: 'ساعات كلاسيك' },
      { title: 'ساعة ستيل فضية', price: 4200, category: 'ساعات كلاسيك' },
      { title: 'ساعة ذكية بيضاء', price: 1850, category: 'ساعات ذكية' },
      { title: 'ساعة رياضية مقاومة للماء', price: 2200, category: 'ساعات رياضية' },
      { title: 'حزام ستيل بديل', price: 480, category: 'أحزمة' },
      { title: 'علبة حفظ ساعات جلد', price: 650, category: 'هدايا' },
      { title: 'ساعة ميناء أخضر', price: 4600, category: 'جديدنا' },
      { title: 'ساعة كلاسيك سوداء', price: 5200, category: 'ساعات كلاسيك' },
      { title: 'ساعة ذكية بتتبع النوم', price: 2400, category: 'ساعات ذكية' },
      { title: 'طقم ساعة وحزام هدية', price: 3900, category: 'هدايا' },
      { title: 'حزام قماشي ملون', price: 280, category: 'أحزمة' },
      { title: 'ساعة جيب كلاسيكية', price: 1650, category: 'الأكثر مبيعاً' },
    ],
  },
  plants_home: {
    subjects: ['نباتات وديكور', 'خضرة للبيت', 'قطع منزلية', 'أركان هادية'],
    benefit: 'قطع بسيطة تغير شكل المكان',
    categoriesBank: ['نباتات داخلية', 'أصص ومزهريات', 'ديكور', 'أدوات زراعة', 'إضاءة', 'أثاث صغير', 'الأكثر مبيعاً', 'جديدنا'],
    extraProducts: [
      { title: 'نبات عصاري في أصيص خزفي', price: 220, category: 'نباتات داخلية' },
      { title: 'كرسي لاونج مريح', price: 4200, category: 'أثاث صغير' },
      { title: 'طاولة قهوة خشب طبيعي', price: 1850, category: 'أثاث صغير' },
      { title: 'مصباح طاولة مودرن', price: 850, category: 'إضاءة' },
      { title: 'كنبة قماش مريحة', price: 9500, category: 'أثاث صغير' },
      { title: 'لوحة جدارية تجريدية', price: 1200, category: 'ديكور' },
      { title: 'باقة ورد طبيعي', price: 650, category: 'جديدنا' },
      { title: 'رفوف خشبية حائطية', price: 1450, category: 'ديكور' },
      { title: 'سماد عضوي للنباتات', price: 180, category: 'أدوات زراعة' },
      { title: 'إبريق ري نحاسي', price: 420, category: 'أدوات زراعة' },
      { title: 'شمعة معطرة للبيت', price: 260, category: 'ديكور' },
      { title: 'نبات معلق متدلي', price: 340, category: 'نباتات داخلية' },
    ],
  },
  beauty: {
    subjects: ['عناية ومكياج', 'روتين بشرة', 'منتجات تجميل', 'إطلالة كاملة'],
    benefit: 'منتجات أصلية تناسب بشرتك',
    categoriesBank: ['عناية بالبشرة', 'مكياج', 'عناية بالشعر', 'طقم هدايا', 'عطور خفيفة', 'عناية بالجسم', 'الأكثر مبيعاً', 'جديدنا'],
    extraProducts: [
      { title: 'تونر ماء ورد طبيعي', price: 190, category: 'عناية بالبشرة' },
      { title: 'واقي شمس خفيف SPF50', price: 340, category: 'عناية بالبشرة' },
      { title: 'أحمر شفاه ثابت', price: 280, category: 'مكياج' },
      { title: 'ماسكارا مكثفة', price: 320, category: 'مكياج' },
      { title: 'زيت أرجان للشعر', price: 380, category: 'عناية بالشعر' },
      { title: 'شامبو خالٍ من السلفات', price: 260, category: 'عناية بالشعر' },
      { title: 'لوشن جسم بالفانيليا', price: 240, category: 'عناية بالجسم' },
      { title: 'مقشر سكر طبيعي', price: 210, category: 'عناية بالجسم' },
      { title: 'طقم فرش مكياج احترافي', price: 450, category: 'مكياج' },
      { title: 'ماسك طين وردي', price: 260, category: 'عناية بالبشرة' },
      { title: 'بوكس عناية هدية', price: 780, category: 'طقم هدايا' },
      { title: 'معطر شعر خفيف', price: 300, category: 'عطور خفيفة' },
    ],
  },
  books: {
    subjects: ['كتب وروايات', 'قراءة ممتعة', 'عناوين مختارة', 'مكتبتك الجاية'],
    benefit: 'طبعات نظيفة وتوصيل سريع',
    categoriesBank: ['روايات', 'تطوير الذات', 'كتب أطفال', 'الأكثر مبيعاً', 'شعر وأدب', 'تاريخ', 'طبخ', 'جديدنا'],
    extraProducts: [
      { title: 'رواية تاريخية مشوقة', price: 280, category: 'روايات' },
      { title: 'ديوان شعر حديث', price: 180, category: 'شعر وأدب' },
      { title: 'كتاب عادات يومية ناجحة', price: 240, category: 'تطوير الذات' },
      { title: 'قصة مصورة للأطفال', price: 140, category: 'كتب أطفال' },
      { title: 'كتاب وصفات حلويات', price: 260, category: 'طبخ' },
      { title: 'موسوعة تاريخ مصر', price: 520, category: 'تاريخ' },
      { title: 'رواية غموض وتشويق', price: 230, category: 'روايات' },
      { title: 'كتاب إدارة وقت عملي', price: 220, category: 'تطوير الذات' },
      { title: 'مجموعة قصص عالمية', price: 300, category: 'شعر وأدب' },
      { title: 'أطلس مصور للأطفال', price: 350, category: 'كتب أطفال' },
      { title: 'يوميات كاتب مشهور', price: 270, category: 'جديدنا' },
      { title: 'كتاب طبخ صحي سريع', price: 290, category: 'طبخ' },
    ],
  },
  kids: {
    subjects: ['ألعاب وملابس أطفال', 'فرحة الصغار', 'منتجات أطفال', 'لعب وتعلم'],
    benefit: 'خامات آمنة ومريحة للصغار',
    categoriesBank: ['ألعاب تعليمية', 'ملابس أطفال', 'مكعبات وبناء', 'الأكثر مبيعاً', 'ألعاب حركية', 'رسم وتلوين', 'هدايا أطفال', 'جديدنا'],
    extraProducts: [
      { title: 'لعبة تركيب بازل خشبي', price: 280, category: 'ألعاب تعليمية' },
      { title: 'هودي أطفال قطن', price: 390, category: 'ملابس أطفال' },
      { title: 'كرة لعب ملونة آمنة', price: 150, category: 'ألعاب حركية' },
      { title: 'طقم مكعبات بناء كبير', price: 750, category: 'مكعبات وبناء' },
      { title: 'دفتر تلوين وألوان شمع', price: 180, category: 'رسم وتلوين' },
      { title: 'سيارة لعبة بريموت', price: 650, category: 'الأكثر مبيعاً' },
      { title: 'طقم ملابس رضيع قطن', price: 450, category: 'ملابس أطفال' },
      { title: 'لعبة مطابقة أشكال', price: 240, category: 'ألعاب تعليمية' },
      { title: 'بوكس هدية مولود', price: 890, category: 'هدايا أطفال' },
      { title: 'خيمة لعب أطفال', price: 1200, category: 'جديدنا' },
      { title: 'طقم أدوات رسم كامل', price: 320, category: 'رسم وتلوين' },
      { title: 'دمية قماش لينة', price: 380, category: 'هدايا أطفال' },
    ],
  },
  pets: {
    subjects: ['مستلزمات أليفك', 'عناية بالقطط والكلاب', 'أكل وألعاب أليفة', 'راحة حيوانك'],
    benefit: 'منتجات أصلية وعناية يومية سهلة',
    categoriesBank: ['طعام قطط', 'طعام كلاب', 'ألعاب', 'عناية ونظافة', 'أسرة وبيوت', 'إكسسوارات', 'الأكثر مبيعاً', 'جديدنا'],
    extraProducts: [
      { title: 'طوق كلب جلد قابل للتعديل', price: 320, category: 'إكسسوارات' },
      { title: 'لعبة قطط بالريش', price: 120, category: 'ألعاب' },
      { title: 'بيت قطط قماشي دافئ', price: 850, category: 'أسرة وبيوت' },
      { title: 'مكافآت تدريب كلاب', price: 180, category: 'طعام كلاب' },
      { title: 'معلبات قطط بالسلمون', price: 95, category: 'طعام قطط' },
      { title: 'فرشاة إزالة شعر', price: 160, category: 'عناية ونظافة' },
      { title: 'وعاء أكل ستيل مزدوج', price: 240, category: 'إكسسوارات' },
      { title: 'كرة مطاطية للكلاب', price: 140, category: 'ألعاب' },
      { title: 'فيتامينات قطط يومية', price: 290, category: 'عناية ونظافة' },
      { title: 'سرير كلاب كبير مريح', price: 1100, category: 'أسرة وبيوت' },
      { title: 'رمل قطط برائحة اللافندر', price: 230, category: 'عناية ونظافة' },
      { title: 'هودي كلب شتوي', price: 350, category: 'جديدنا' },
    ],
  },
  fitness: {
    subjects: ['رياضة ولياقة', 'مكملات ومعدات', 'تمرينك الجاي', 'لبس رياضي'],
    benefit: 'منتجات أصلية لهدفك الرياضي',
    categoriesBank: ['مكملات', 'ملابس رياضية', 'معدات', 'الأكثر مبيعاً', 'إكسسوارات تمرين', 'أحذية رياضية', 'جديدنا', 'عروض'],
    extraProducts: [
      { title: 'كرياتين مونوهيدرات 300جم', price: 850, category: 'مكملات' },
      { title: 'أحزمة مقاومة — طقم 5', price: 380, category: 'إكسسوارات تمرين' },
      { title: 'بنطلون جوجر تدريب', price: 549, category: 'ملابس رياضية' },
      { title: 'حذاء رفع أثقال', price: 1650, category: 'أحذية رياضية' },
      { title: 'سجادة يوجا سميكة', price: 520, category: 'معدات' },
      { title: 'قفازات تمرين مبطنة', price: 280, category: 'إكسسوارات تمرين' },
      { title: 'مالتي فيتامين رياضي', price: 420, category: 'مكملات' },
      { title: 'طقم تدريب هودي وبنطلون', price: 950, category: 'ملابس رياضية' },
      { title: 'حبل قفز سرعة', price: 220, category: 'معدات' },
      { title: 'زجاجة ماء رياضية لتر', price: 260, category: 'إكسسوارات تمرين' },
      { title: 'ساعة تتبع نبض رياضية', price: 1450, category: 'جديدنا' },
      { title: 'بار بروتين — علبة 12', price: 480, category: 'عروض' },
    ],
  },
  handmade: {
    subjects: ['هاند ميد', 'قطع يدوية', 'هدايا فريدة', 'حرف أصيلة'],
    benefit: 'كل قطعة فريدة وليها حكاية',
    categoriesBank: ['سيراميك', 'شموع', 'هدايا', 'الأكثر مبيعاً', 'خشب', 'نسيج وكروشيه', 'جديدنا', 'مناسبات'],
    extraProducts: [
      { title: 'مزهرية سيراميك ملونة', price: 420, category: 'سيراميك' },
      { title: 'شمعة صويا برائحة اللافندر', price: 230, category: 'شموع' },
      { title: 'صينية خشب طبيعي', price: 560, category: 'خشب' },
      { title: 'شال كروشيه يدوي', price: 680, category: 'نسيج وكروشيه' },
      { title: 'بوكس هدية مناسبات', price: 750, category: 'مناسبات' },
      { title: 'كوب فخاري مزخرف', price: 280, category: 'سيراميك' },
      { title: 'لوحة خشبية محفورة', price: 640, category: 'خشب' },
      { title: 'طقم شموع صغيرة ملونة', price: 340, category: 'شموع' },
      { title: 'حقيبة قماش مطرزة', price: 520, category: 'نسيج وكروشيه' },
      { title: 'إطار صور يدوي', price: 310, category: 'هدايا' },
      { title: 'وعاء تقديم حجري', price: 590, category: 'سيراميك' },
      { title: 'بطاقة هدية مكتوبة بخط اليد', price: 120, category: 'مناسبات' },
    ],
  },
  digital: {
    subjects: ['منتجات رقمية', 'كورسات واشتراكات', 'أدوات رقمية', 'تعلم أونلاين'],
    benefit: 'توصيل فوري وبدء من غير انتظار',
    categoriesBank: ['كورسات', 'اشتراكات', 'قوالب', 'الأكثر مبيعاً', 'كتب إلكترونية', 'أدوات تصميم', 'جديدنا', 'باقات'],
    extraProducts: [
      { title: 'كورس تسويق رقمي عملي', price: 850, category: 'كورسات' },
      { title: 'اشتراك تصميم احترافي — شهر', price: 420, category: 'اشتراكات' },
      { title: 'قالب سيرة ذاتية حديث', price: 250, category: 'قوالب' },
      { title: 'كتاب إلكتروني ريادة أعمال', price: 220, category: 'كتب إلكترونية' },
      { title: 'حزمة أيقونات تصميم', price: 380, category: 'أدوات تصميم' },
      { title: 'كورس لغة إنجليزية تفاعلي', price: 750, category: 'كورسات' },
      { title: 'قالب متجر جاهز للتعديل', price: 950, category: 'قوالب' },
      { title: 'اشتراك مكتبة صوتية — سنة', price: 600, category: 'اشتراكات' },
      { title: 'باقة كورسات برمجة كاملة', price: 1800, category: 'باقات' },
      { title: 'دليل مصور لصناعة المحتوى', price: 320, category: 'كتب إلكترونية' },
      { title: 'قوالب سوشيال ميديا — 100 تصميم', price: 480, category: 'أدوات تصميم' },
      { title: 'كورس إدارة مشاريع مصغر', price: 650, category: 'جديدنا' },
    ],
  },
  car_care: {
    subjects: ['عناية بالسيارات', 'تلميع وحماية', 'خدمات عربيتك', 'ديتيلينج احترافي'],
    benefit: 'جودة تليق بعربيتك وحماية تدوم',
    categoriesBank: ['غسيل وتلميع', 'حماية سيراميك', 'عناية داخلية', 'زيوت وصيانة', 'الأكثر مبيعاً', 'باقات', 'جديدنا', 'إكسسوارات'],
    extraProducts: [
      { title: 'غسيل خارجي بالفوم', price: 350, category: 'غسيل وتلميع' },
      { title: 'تلميع بودي ثلاث مراحل', price: 1800, category: 'غسيل وتلميع' },
      { title: 'حماية PPF للأجزاء الأمامية', price: 8500, category: 'حماية سيراميك' },
      { title: 'تعقيم تكييف السيارة', price: 450, category: 'عناية داخلية' },
      { title: 'تغيير زيت وفلتر', price: 1150, category: 'زيوت وصيانة' },
      { title: 'باقة عناية شهرية', price: 1500, category: 'باقات' },
      { title: 'منظف جلد طبيعي', price: 320, category: 'عناية داخلية' },
      { title: 'شمع حماية سريع', price: 280, category: 'الأكثر مبيعاً' },
      { title: 'طقم فوط مايكروفايبر', price: 240, category: 'إكسسوارات' },
      { title: 'إزالة خدوش سطحية', price: 900, category: 'غسيل وتلميع' },
      { title: 'حماية زجاج نانو', price: 750, category: 'حماية سيراميك' },
      { title: 'فحص صيانة دورية شامل', price: 600, category: 'زيوت وصيانة' },
    ],
  },
  general: {
    subjects: ['منتجات مختارة', 'احتياجات يومية', 'تشكيلة متنوعة', 'عروض مميزة'],
    benefit: 'أسعار واضحة وتوصيل سريع',
    categoriesBank: ['الأكثر مبيعاً', 'جديدنا', 'عروض', 'للبيت', 'إكسسوارات', 'هدايا', 'يومي', 'موسمي'],
    extraProducts: [
      { title: 'منظم مكتب عملي', price: 280, category: 'للبيت' },
      { title: 'حقيبة تسوق قابلة للطي', price: 180, category: 'يومي' },
      { title: 'بوكس هدية متنوع', price: 550, category: 'هدايا' },
      { title: 'مصباح مكتب قابل للشحن', price: 420, category: 'للبيت' },
      { title: 'طقم أدوات منزلية أساسية', price: 650, category: 'للبيت' },
      { title: 'محفظة جلد عملية', price: 380, category: 'إكسسوارات' },
      { title: 'زجاجة ماء حرارية', price: 320, category: 'يومي' },
      { title: 'تشكيلة موسمية محدودة', price: 499, category: 'موسمي' },
      { title: 'حامل موبايل مكتبي', price: 220, category: 'إكسسوارات' },
      { title: 'عرض قطعتين بسعر واحدة', price: 399, category: 'عروض' },
      { title: 'منتج جديد وصل حديثاً', price: 350, category: 'جديدنا' },
      { title: 'طقم تنظيم سفر', price: 480, category: 'موسمي' },
    ],
  },
};


const fillTone = (pattern: string, subject: string, benefit: string): string =>
  pattern.replace('{s}', subject).replace('{b}', benefit);

/** All bank products for a niche (18; general 16), each with a
 *  one-line on-niche description so adapted tails never inherit an
 *  off-niche template description. */
function bankProducts(niche: BrandPreviewNiche): NicheSuggestionProduct[] {
  const bank = NICHE_BANK[niche] ?? NICHE_BANK.general;
  const extra = COPY_BANK_EXTRA[niche] ?? COPY_BANK_EXTRA.general;
  return [...bank.products, ...extra.extraProducts].map((product) => ({
    ...product,
    description:
      product.description ??
      `${product.title} — ${extra.benefit}، مع توصيل سريع ودفع عند الاستلام.`,
  }));
}

/**
 * smartComplete / local-analysis suggestions for a niche. Fresh
 * copies every call — callers may stamp them into editable config.
 *
 * Module 3 seeded copy: with `seedSlug` (template id) the variant is
 * tone-matched to the niche and unique per template — tone rotates
 * through the niche's 12 matched tones on the catalog index, subject
 * / category / product rotations offset on the same index, so
 * neighbouring templates never show identical copy (headline set is
 * distinct in any 24 consecutive templates; proof-checked). Without
 * a seed, the subStyle default tone + bank headline answer (modal /
 * analyzer). `toneOverride` (Gemini/local classification) wins when
 * it is a tone matched to the niche.
 */
export function smartCompleteSuggestions(
  niche: BrandPreviewNiche,
  subStyle?: BrandPreviewSubStyle | string | null,
  seedSlug?: string,
  toneOverride?: CopyTone | string | null,
): NicheSuggestions {
  const known = isBrandPreviewNiche(niche) ? niche : 'general';
  const bank = NICHE_BANK[known] ?? NICHE_BANK.general;
  const extra = COPY_BANK_EXTRA[known] ?? COPY_BANK_EXTRA.general;
  const sub = normalizeSubStyle(known, subStyle);
  const products = bankProducts(known);
  if (!seedSlug) {
    const tone =
      isCopyTone(toneOverride) && TONES_BY_NICHE[known].includes(toneOverride)
        ? toneOverride
        : (DEFAULT_TONE_BY_SUBSTYLE[sub] ?? 'friendly');
    return {
      tone,
      heroTitle: bank.heroTitleBySubStyle?.[sub] ?? bank.heroTitle,
      description: bank.description,
      accentColor: bank.accentColor,
      categories: [...extra.categoriesBank].slice(0, 4),
      products,
    };
  }
  const index = templateAllocationIndex(seedSlug);
  const tones = TONES_BY_NICHE[known];
  const tone =
    isCopyTone(toneOverride) && tones.includes(toneOverride)
      ? toneOverride
      : (tones[(index * 5) % tones.length] as CopyTone);
  const subject =
    extra.subjects[Math.floor(index / 5) % extra.subjects.length] as string;
  const pattern = TONE_PATTERNS[tone];
  const catOffset = index % extra.categoriesBank.length;
  const categories = Array.from(
    { length: 4 },
    (_, i) =>
      extra.categoriesBank[
        (catOffset + i) % extra.categoriesBank.length
      ] as string,
  );
  const prodOffset = (index * 7) % products.length;
  const rotated = [
    ...products.slice(prodOffset),
    ...products.slice(0, prodOffset),
  ];
  return {
    tone,
    heroTitle: fillTone(pattern.headline, subject, extra.benefit),
    description: fillTone(pattern.description, subject, extra.benefit),
    accentColor: bank.accentColor,
    categories,
    products: rotated,
  };
}

// ---------------------------------------------------------------------------
// Off-niche purge (Module 3): subject lexicon per niche in the
// normalized alphabet. A string is off-niche when it names another
// niche's subject and none of its own — pizza/plant/keyboard copy
// can never survive inside a fashion store, whatever Gemini or a
// template tail produced. Merchant-typed fields are never purged
// by callers; this gates suggestions and template leftovers only.
// ---------------------------------------------------------------------------

const NICHE_SUBJECT_KEYWORDS: Record<BrandPreviewNiche, readonly string[]> = {
  fashion: ['هودي', 'تيشيرت', 'بنطلون', 'قميص', 'جاكيت', 'ملابس', 'عبايه', 'فستان', 'كارجو', 'سويت شيرت', 'جينز', 'تريكو', 'بدله', 'طقم رياضي'],
  food: ['بيتزا', 'برجر', 'شاورما', 'قهوه', 'كافيه', 'ماتشا', 'سوشي', 'مشويات', 'كيك', 'حلويات', 'كرواسون', 'مطعم', 'بن مختص', 'فرايد'],
  perfume: ['عطر', 'عود', 'بخور', 'مسك', 'عنبر', 'برفان'],
  electronics: ['كيبورد', 'لابتوب', 'موبايل', 'سماعه', 'سماعات', 'ماوس', 'باور بانك', 'شاحن', 'جيمنج', 'الكترونيات', 'ساعه ذكيه', 'ساعات ذكيه', 'طاوله مكتب', 'سوار لياقه'],
  footwear: ['سنيكرز', 'حذاء', 'احذيه', 'كوتشي', 'بوت', 'شنطه', 'شنط', 'رياضي', 'شراب'],
  jewelry: ['دهب', 'ذهب', 'خاتم', 'خواتم', 'مجوهرات', 'سوار', 'قلاده', 'حلق', 'فضه', 'الماس'],
  watches: ['ساعه', 'ساعات', 'كرونوغراف', 'حزام سيليكون', 'حزام ساعه'],
  plants_home: ['نبات', 'مونستيرا', 'اصيص', 'ديكور', 'كنبه', 'كرسي', 'طاوله', 'مزهرية', 'اثاث', 'زرع', 'شمعه', 'مكتبه خشبيه', 'اعشاب'],
  beauty: ['سيروم', 'بشره', 'مكياج', 'كريم', 'غسول', 'شامبو', 'عنايه بالبشره', 'ماسك شعر'],
  books: ['كتاب', 'كتب', 'روايه', 'روايات', 'قصص', 'قصه', 'مكتبه', 'اطلس'],
  kids: ['اطفال', 'العاب', 'مكعبات', 'لعبه', 'رضيع', 'بناتي', 'شنطه مدرسه', 'سيارات صغيره'],
  pets: ['قطط', 'كلاب', 'قطه', 'كلب', 'حيوانات', 'رمل قطط', 'العاب', 'شامبو اليفه', 'لعبه فار', 'لعبه عظم'],
  fitness: ['بروتين', 'جيم', 'تمرين', 'مكملات', 'دمبل', 'لياقه', 'كرياتين', 'تدريب', 'رياضي', 'ساعه تتبع', 'حذاء رفع', 'سوار معصم'],
  handmade: ['هاند ميد', 'يدوي', 'سيراميك', 'شمعه', 'شموع', 'كروشيه', 'فخار', 'ساعه حائط', 'سوار خيط', 'خاتم سلك', 'مزهرية ريزن', 'مزهريه ريزن', 'ميداليه', 'ميداليات', 'انمي', 'مجسمات'],
  digital: ['كورس', 'كورسات', 'اشتراك', 'قالب', 'قوالب', 'رقمي', 'برمجه', 'كتاب الكتروني', 'كتب الكترونيه', 'خطوط عربيه'],
  car_care: ['سياره', 'سيارات', 'عربيه', 'تلميع', 'غسيل سيارات', 'نانو سيراميك', 'حمايه سيراميك', 'زيت محرك', 'سيراميك بودي'],
  general: [],
};

export function isOffNicheText(
  text: string,
  niche: BrandPreviewNiche,
): boolean {
  if (niche === 'general' || !text.trim()) return false;
  const normalized = ` ${normalizeNicheText(text)} `;
  // Word-start match, Arabic clitic prefixes allowed (بالعود،
  // للعطر، والعطور) so an own-niche subject behind a prefix still
  // counts as own instead of reading as another niche's subject.
  const hits = (keywords: readonly string[]): boolean =>
    keywords.some((keyword) => {
      const needle = normalizeNicheText(keyword);
      return ['', 'ال', 'بال', 'لل', 'وال', 'فال'].some((prefix) =>
        normalized.includes(` ${prefix}${needle}`),
      );
    });
  if (hits(NICHE_SUBJECT_KEYWORDS[niche])) return false;
  return BRAND_PREVIEW_NICHES.some(
    (other) =>
      other !== niche &&
      other !== 'general' &&
      hits(NICHE_SUBJECT_KEYWORDS[other]),
  );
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
  /** Module 3 copy tone (24-tone bank), matched to the niche. */
  tone: CopyTone;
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
  handmade: ['هاند ميد', 'يدوي', 'سيراميك يدوي', 'شموع', 'حرفي', 'ميداليات انمي', 'ميداليه انمي', 'ميداليات', 'ميداليه', 'انمي', 'مجسمات انمي', 'اكسسوارات انمي', 'handmade', 'crafts', 'anime keychain', 'anime merch', 'keychains'],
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
    sportswear: ['ملابس رياضيه', 'لبس رياضي', 'تيشيرت تدريب', 'شورت تدريب', 'sportswear', 'activewear'],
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

  const toneHint = ((): CopyTone | undefined => {
    const hints: Array<[CopyTone, string[]]> = [
      ['luxury', ['فاخر', 'فخامه', 'بريميوم', 'luxury']],
      ['street', ['ستريت', 'streetwear']],
      ['modest', ['محتشم', 'حجاب', 'عبايه']],
      ['sporty', ['رياضي', 'جيم', 'sport']],
      ['playful', ['مرح', 'الوان', 'playful']],
      ['minimal', ['بسيط', 'مينيمال', 'minimal']],
      ['classic', ['كلاسيك', 'classic']],
      ['dark', ['داكن', 'اسود', 'dark']],
      ['eco', ['طبيعي', 'عضوي', 'eco']],
      ['artisanal', ['يدوي', 'هاند ميد', 'حرفي']],
    ];
    for (const [tone, words] of hints) {
      if (words.some((w) => ` ${text} `.includes(` ${normalizeNicheText(w)}`))) {
        return tone;
      }
    }
    return undefined;
  })();
  const suggestions = smartCompleteSuggestions(best, subStyle, undefined, toneHint);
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
  // Module 3: Gemini tone is accepted only when matched to the
  // niche; anything else falls back to the subStyle default tone.
  const bank = smartCompleteSuggestions(
    niche,
    subStyle,
    undefined,
    isCopyTone(src.tone) ? src.tone : undefined,
  );

  const accentRaw = cleanText(src.accentColor, 16);
  const accentColor = (
    HEX_RE.test(accentRaw) ? accentRaw : bank.accentColor
  ).toLowerCase();

  // Off-niche purge: Gemini categories/products naming another
  // niche's subject (pizza in fashion, keyboard in perfume) are
  // dropped and refilled from the fallback bank below.
  const seenCats = new Set<string>();
  const categories: string[] = [];
  if (Array.isArray(src.categories)) {
    for (const item of src.categories) {
      const name = cleanText(item, 40);
      if (!name || seenCats.has(name.toLowerCase())) continue;
      if (isOffNicheText(name, niche)) continue;
      seenCats.add(name.toLowerCase());
      categories.push(name);
      if (categories.length >= 4) break;
    }
  }
  for (const name of bank.categories) {
    if (categories.length >= 4) break;
    if (!seenCats.has(name.toLowerCase())) {
      seenCats.add(name.toLowerCase());
      categories.push(name);
    }
  }

  const products: NicheSuggestionProduct[] = [];
  const seenTitles = new Set<string>();
  if (Array.isArray(src.products)) {
    for (const item of src.products) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const row = item as Record<string, unknown>;
      const title = cleanText(row.title ?? row.name, 80);
      const price =
        typeof row.price === 'number' ? row.price : Number(row.price);
      if (!title || !Number.isFinite(price)) continue;
      if (price < NICHE_PRICE_MIN || price > NICHE_PRICE_MAX) continue;
      if (isOffNicheText(title, niche)) continue;
      if (seenTitles.has(title.toLowerCase())) continue;
      seenTitles.add(title.toLowerCase());
      const product: NicheSuggestionProduct = {
        title,
        price: Math.round(price),
      };
      const category = cleanText(row.category, 40);
      if (category && !isOffNicheText(category, niche)) {
        product.category = category;
      }
      const desc = cleanText(row.description, 200);
      if (desc && !isOffNicheText(desc, niche)) product.description = desc;
      const compareAt =
        typeof row.compareAtPrice === 'number'
          ? row.compareAtPrice
          : Number(row.compareAtPrice);
      if (
        Number.isFinite(compareAt) &&
        compareAt > product.price &&
        compareAt <= NICHE_PRICE_MAX
      ) {
        product.compareAtPrice = Math.round(compareAt);
      }
      products.push(product);
      if (products.length >= 12) break;
    }
  }
  // Refill to 12 from the fallback bank (Module 3 products12).
  for (const product of bank.products) {
    if (products.length >= 12) break;
    if (seenTitles.has(product.title.toLowerCase())) continue;
    seenTitles.add(product.title.toLowerCase());
    products.push({ ...product });
  }

  const heroRaw = cleanText(src.heroTitle, 120);
  const descRaw = cleanText(src.description, 300);
  const confidenceRaw =
    typeof src.confidence === 'number' ? src.confidence : Number(src.confidence);
  return {
    niche,
    subStyle,
    tone: bank.tone,
    nicheBrief: cleanText(src.nicheBrief, 300) || nicheBriefAr(niche),
    heroTitle:
      heroRaw && !isOffNicheText(heroRaw, niche) ? heroRaw : bank.heroTitle,
    description:
      descRaw && !isOffNicheText(descRaw, niche) ? descRaw : bank.description,
    accentColor,
    categories,
    products,
    confidence: Number.isFinite(confidenceRaw)
      ? Math.min(1, Math.max(0, Math.round(confidenceRaw * 100) / 100))
      : 0.7,
    matchedKeywords: [],
  };
}

// ---------------------------------------------------------------------------
// Real off-niche adaptation overrides (2026-12-19 forensic fix).
// Covers and paradigm/Special previews hardcode native copy and
// photos; the badge used to claim «مُكيّف لمجالك» while Inferno
// still showed pizza. adaptationOverrides maps EVERY native string
// (templateAdaptationData, generated) that is admin/SaaS, off-niche,
// or — for paradigm/Special templates (forceAll) — any non-generic
// native copy, onto seeded niche variant fields, and every native
// image onto the niche slice. Callers wrap the surface in the
// copy/image override boundaries; the badge renders only when this
// returns adapted=true with real overrides.
// ---------------------------------------------------------------------------

const ADMIN_LEXICON =
  /لوحة تحكم|إحصائيات|داشبورد|dashboard|analytics|admin panel|saas/i;
const BAN_LEXICON =
  /بودكاست|سكين كير|سموزي|عصائر|حتت البيت|دراجات|ساعات ذكية|سماعات|بيتزا|برجر|podcast|smoothie|pizza|burger|perfume|earbuds|headphones|sneakers?|brick oven|dough|mozzarella|pepperoni/i;
const GENERIC_UI =
  /^(الكل|السلة|سلة|إضافة|اضافة|أضف|ضيف|اشتر|اطلب|تسوق|الدفع|الشحن|المجموع|الإجمالي|الاسم|رقم|العنوان|المحافظة|الحجم|المقاس|اللون|الكمية|تأكيد|إتمام|جاري|تم استلام|اتضافت|إضافة سريعة|كل المنتجات|المنتجات|تصنيفات|الفئات|بحث|واتساب|مجاني|خصم|عرض|جديد|الأكثر مبيع|cart|checkout|add|buy|order|shop|total|subtotal|shipping|size|colou?r|quantity|confirm|free|search|menu|close|back|home|all|new|sale|price|egp|ج\.م)/i;
const CSS_VALUE = /^(#?[0-9a-f]{3,8}|[\d.]+(fr|px|rem|em|%|vh|vw|dvh)?|repeat\(.*\)|minmax\(.*\))$/i;

const SUBJECT_EN: Record<BrandPreviewNiche, string> = {
  fashion: 'Streetwear', food: 'Fresh Food', perfume: 'Signature Scents',
  electronics: 'Smart Tech', footwear: 'Sneakers', jewelry: 'Fine Jewelry',
  watches: 'Timepieces', plants_home: 'Home & Plants', beauty: 'Beauty Care',
  books: 'Books', kids: 'Kids Picks', pets: 'Pet Care', fitness: 'Fitness Gear',
  handmade: 'Handmade', digital: 'Digital Products', car_care: 'Car Care',
  general: 'Curated Picks',
};

export interface AdaptationOverrides {
  copy: Record<string, string>;
  images: Record<string, string>;
  adapted: boolean;
}

function decodeNativeImage(enc: string | number): string {
  if (typeof enc === 'number') return pexelsUrl(enc);
  if (enc.startsWith('photo-')) {
    return `https://images.unsplash.com/${enc}?auto=format&fit=crop&w=800&q=80`;
  }
  return enc;
}

export function adaptationOverrides(input: {
  templateSlug: string;
  niche: BrandPreviewNiche;
  subStyle?: BrandPreviewSubStyle | string | null;
  /** Paradigm/Special: replace all non-generic native copy. */
  forceAll?: boolean;
  storeName?: string;
  heroTitle?: string;
  description?: string;
  categories?: string[];
  /** Aligned targets for native images (hero, products...). */
  imageTargets?: (string | undefined)[];
  /** Store language (Task A): 'ar' maps English native hero/
   *  subtitle to Arabic niche copy instead of the English pool, so
   *  Arabic mode never leaks English adapted copy. Default keeps
   *  the historical source-language behaviour. */
  lang?: 'ar' | 'en';
}): AdaptationOverrides {
  const native = TEMPLATE_NATIVE_ADAPTATION[input.templateSlug];
  const copy: Record<string, string> = {};
  const images: Record<string, string> = {};
  if (!native) return { copy, images, adapted: false };
  const bank = smartCompleteSuggestions(input.niche, input.subStyle, input.templateSlug);
  const extra = COPY_BANK_EXTRA[input.niche] ?? COPY_BANK_EXTRA.general;
  const cats = (input.categories?.filter(Boolean).length
    ? input.categories.filter(Boolean)
    : bank.categories) as string[];
  const subjectEn = SUBJECT_EN[input.niche];
  const pools = {
    eyebrow: [...cats, ...extra.subjects],
    headline: [
      input.heroTitle || bank.heroTitle,
      ...TONES_BY_NICHE[input.niche].map((tone) =>
        fillTone(TONE_PATTERNS[tone].headline, extra.subjects[0] as string, extra.benefit),
      ),
      ...bank.products.map((p) => p.title),
    ],
    subtitle: [
      input.description || bank.description,
      ...bank.products.map((p) => p.description ?? p.title),
    ],
    cta: ['تسوق دلوقتي', 'اطلب الآن', 'اكتشف التشكيلة', 'شوف المنتجات', 'ابدأ التسوق'],
    section: [...cats, 'تشكيلة مختارة', 'الأكثر مبيعاً', ...extra.subjects],
    feature: [
      'توصيل سريع لكل المحافظات',
      'الدفع عند الاستلام',
      'استبدال سهل خلال 14 يوم',
      extra.benefit,
      'جودة مضمونة في كل طلب',
    ],
    en: [
      `${subjectEn} — New Drop`,
      subjectEn,
      'Essentials.',
      `Fresh ${subjectEn.toLowerCase()} picks, cash on delivery.`,
      'Shop the collection',
      'Best sellers',
      'New arrivals',
      'Cash on delivery',
      `${subjectEn} Edit`,
      'Made to wear daily',
      'Limited pieces',
      'Shop now',
      'The collection',
      'Fresh in',
      'Everyday staples',
      'Quality first',
    ],
  };
  const counters: Record<string, number> = {};
  const pick = (pool: keyof typeof pools): string => {
    const list = pools[pool];
    const i = counters[pool] ?? 0;
    counters[pool] = i + 1;
    return list[i % list.length] as string;
  };
  // Composed JSX lines the registry cannot see as one string.
  const extraNativeLines =
    input.templateSlug === 'inferno'
      ? ['& Melting Artisan Mozzarella.', 'Melting Artisan Mozzarella.']
      : [];
  for (const raw of [...native.copy, ...extraNativeLines]) {
    const text = raw.trim();
    if (!text || text.length < 2 || CSS_VALUE.test(text)) continue;
    const admin = ADMIN_LEXICON.test(text);
    const ownNiche =
      !admin &&
      NICHE_SUBJECT_KEYWORDS[input.niche].some((k) =>
        ` ${normalizeNicheText(text)} `.includes(` ${normalizeNicheText(k)}`),
      );
    const banned = !ownNiche && BAN_LEXICON.test(text);
    const off = isOffNicheText(text, input.niche);
    if (!admin && !banned && !off && !input.forceAll) continue;
    if (!admin && !banned && !off && GENERIC_UI.test(text)) continue;
    if (ownNiche && !admin && !input.forceAll) continue;
    let replacement: string;
    if (/©|حقوق|rights reserved/i.test(text)) {
      replacement = `© 2026 ${input.storeName || bank.heroTitle}. جميع الحقوق محفوظة.`;
    } else if (/^[\x00-\x7F\s.,'’\-—:;!?&+/()]+$/.test(text)) {
      replacement =
        input.lang === 'ar'
          ? text.length > 72
            ? pick('subtitle')
            : text.length <= 26
              ? pick('eyebrow')
              : pick('headline')
          : pick('en');
    } else if (/اطلب|اشتر|تسوق|اكتشف|ابدأ|احجز|شوف|جرّب|جرب/.test(text) && text.length <= 32) {
      replacement = pick('cta');
    } else if (text.length > 72) {
      replacement = pick('subtitle');
    } else if (text.length <= 26) {
      replacement = pick('eyebrow');
    } else if (/\d|%|ج\.م|EGP/.test(text)) {
      replacement = pick('feature');
    } else {
      replacement = pick('headline');
    }
    if (replacement !== text) copy[text] = replacement;
  }
  const selection = nicheMediaForTemplate({
    niche: input.niche,
    subStyle: input.subStyle,
    templateSlug: input.templateSlug,
    productCount: 12,
    // Merchant categories narrow the directive (خضار/فواكه grocery,
    // كيك/معجنات bakery, قهوة coffee) so adapted heroes/products
    // stay inside the merchant's actual subject.
    categories: input.categories,
  });
  const slice = selection
    ? [selection.hero, selection.secondary, ...selection.products]
    : [];
  native.images.forEach((enc, i) => {
    const target =
      input.imageTargets?.[i] ||
      (slice.length ? slice[i % slice.length] : undefined);
    if (!target) return;
    const original = decodeNativeImage(enc);
    if (original !== target) images[original] = target;
  });
  return {
    copy,
    images,
    adapted: Object.keys(copy).length > 0 || Object.keys(images).length > 0,
  };
}
