// Modern color-scheme presets for the Studio (2026-12-01).
//
// A scheme is a one-click restyle for ANY template: it sets the preview's
// accent colour (storeConfig.accentColor, the --acc var) AND the preview's
// light/dark tone (bgPage / cardBg / textColor, taken from the template meta
// fields the StorefrontPreview already renders with). The merchant can
// still pick any custom accent afterwards — the tone stays, only the accent
// changes.
//
// The chosen scheme is stored in the Studio draft
// (sketch_studio_draft_v1, field `colorSchemeId`); old drafts without the
// field fall back to the template's own colours. The tone override applies
// to the Studio preview (inline + fullscreen live preview) AND — since
// 2026-12-01 — to the bought live store: the Studio stamps the scheme id
// into storeConfig.colorSchemeId, the order carries it in
// website_orders.store_config, approval copies it into
// tenant_stores.store_config, and TenantLiveStore resolves it here and
// applies accent + page/card backgrounds + text colour + dark handling.
// The accent itself lives in storeConfig, so it also travels with the
// order to the deployed store.

export type ColorSchemeId =
  | 'dark-modern'
  | 'clean-white'
  | 'neon-tech'
  | 'pastel-soft'
  | 'bold'
  | 'luxury'
  | 'forest'
  | 'sunset'
  | 'ocean'
  | 'royal-purple'
  | 'rose-gold'
  | 'ink-paper'
  | 'mint'
  | 'teal-tech'
  | 'crimson'
  | 'sketch-order'
  | 'frame'
  | 'kaset'
  | 'set'
  | 'cero'
  | 'mada'
  | 'kode'
  | 'volt'
  | 'kicks'
  | 'teko'
  | 'athar'
  | 'diya'
  | 'madar'
  | 'nawah'
  | 'port'
  | 'meter'
  | 'safo'
  | 'rashfa'
  | 'nada'
  | 'hal'
  | 'naseej'
  | 'chroma'
  | 'ard'
  | 'numo'
  | 'voltlab'
  | 'mihwar'
  | 'nasaq'
  | 'kadr'
  | 'sabk'
  | 'fariq'
  | 'riwaq'
  | 'sarh'
  | 'inferno'
  | 'monolith'
  | 'atelier'
  | 'stride'
  | 'nexus'
  | 'aether'
  | 'chrono'
  | 'void-raw'
  | 'kutla-studio'
  | 'noise-street';

export interface StudioColorScheme {
  id: ColorSchemeId;
  /** Arabic display name shown in the picker. */
  name: string;
  /** One-line description of the look. */
  hint: string;
  /** Is the preview tone dark? (kept on the overridden meta for consistency) */
  dark: boolean;
  /** Accent colour — becomes storeConfig.accentColor / --acc. Must stay
      readable with white button text (no very light pastels here). */
  accent: string;
  /** Preview page background (overrides meta.bgPage). */
  bgPage: string;
  /** Preview card / header surface (overrides meta.cardBg). */
  cardBg: string;
  /** Preview text colour (overrides meta.textColor). */
  textColor: string;
}

export const COLOR_SCHEMES: StudioColorScheme[] = [
  {
    id: 'dark-modern',
    name: 'داكن عصري',
    hint: 'كروم داكن بلمسة نيون سماوية',
    dark: true,
    accent: '#0891B2',
    bgPage: '#0F172A',
    cardBg: '#1E293B',
    textColor: '#F8FAFC',
  },
  {
    id: 'clean-white',
    name: 'أبيض نضيف',
    hint: 'أبيض وأسود بسيط ونضيف',
    dark: false,
    accent: '#111111',
    bgPage: '#FFFFFF',
    cardBg: '#FFFFFF',
    textColor: '#111111',
  },
  {
    id: 'neon-tech',
    name: 'نيون تقني',
    hint: 'أسود كهربائي مع لايم مضيء',
    dark: true,
    accent: '#65A30D',
    bgPage: '#050505',
    cardBg: '#171717',
    textColor: '#F5F5F5',
  },
  {
    id: 'pastel-soft',
    name: 'باستيل ناعم',
    hint: 'ألوان هادية وردية وكريمية',
    dark: false,
    accent: '#EC4899',
    bgPage: '#FFF8F3',
    cardBg: '#FFFFFF',
    textColor: '#44403C',
  },
  {
    id: 'bold',
    name: 'جريء',
    hint: 'برتقالي ناري يخطف العين',
    dark: false,
    accent: '#EA580C',
    bgPage: '#FFF7ED',
    cardBg: '#FFFFFF',
    textColor: '#1C1917',
  },
  {
    id: 'luxury',
    name: 'فاخر',
    hint: 'أسود فاخر مع ذهبي ملكي',
    dark: true,
    accent: '#B45309',
    bgPage: '#12100C',
    cardBg: '#1C1917',
    textColor: '#F5F0E6',
  },
  {
    id: 'forest',
    name: 'غابة',
    hint: 'أخضر غامق هادئ بلمسة طبيعية',
    dark: true,
    accent: '#15803D',
    bgPage: '#052E16',
    cardBg: '#14532D',
    textColor: '#F0FDF4',
  },
  {
    id: 'sunset',
    name: 'غروب',
    hint: 'وردي دافئ بلون الغروب',
    dark: false,
    accent: '#BE185D',
    bgPage: '#FFF1F2',
    cardBg: '#FFFFFF',
    textColor: '#4C0519',
  },
  {
    id: 'ocean',
    name: 'محيط',
    hint: 'أزرق عميق بلمسة بحرية',
    dark: true,
    accent: '#0369A1',
    bgPage: '#082F49',
    cardBg: '#0C4A6E',
    textColor: '#F0F9FF',
  },
  {
    id: 'royal-purple',
    name: 'ملكي بنفسجي',
    hint: 'بنفسجي ملكي فاخر',
    dark: true,
    accent: '#7C3AED',
    bgPage: '#1E1B4B',
    cardBg: '#2E1065',
    textColor: '#F5F3FF',
  },
  {
    id: 'rose-gold',
    name: 'ذهبي وردي',
    hint: 'وردي ذهبي ناعم وراقٍ',
    dark: false,
    accent: '#9C4A5A',
    bgPage: '#FDF2F4',
    cardBg: '#FFFFFF',
    textColor: '#3F1D24',
  },
  {
    id: 'ink-paper',
    name: 'حبر وورق',
    hint: 'ورق دافئ بحبر أسود كلاسيكي',
    dark: false,
    accent: '#1A1A1A',
    bgPage: '#F5F1E8',
    cardBg: '#FFFFFF',
    textColor: '#1A1A1A',
  },
  {
    id: 'mint',
    name: 'نعناعي',
    hint: 'أخضر نعناعي منعش وخفيف',
    dark: false,
    accent: '#059669',
    bgPage: '#ECFDF5',
    cardBg: '#FFFFFF',
    textColor: '#022C22',
  },
  {
    id: 'teal-tech',
    name: 'تيل تقني',
    hint: 'إلكترونيات بلون تركوازي عميق',
    dark: true,
    accent: '#0D9488',
    bgPage: '#042F2E',
    cardBg: '#134E4A',
    textColor: '#F0FDFA',
  },
  {
    id: 'crimson',
    name: 'قرمزي',
    hint: 'أحمر قرمزي عميق وجريء',
    dark: true,
    accent: '#B91C1C',
    bgPage: '#1C0A0A',
    cardBg: '#450A0A',
    textColor: '#FEF2F2',
  },
  {
    id: 'sketch-order',
    name: 'سكتش',
    hint: 'هوية Sketch Order — كريمي مع برتقالي وأسود جريء',
    dark: false,
    accent: '#D9722B',
    bgPage: '#FAF8F5',
    cardBg: '#FFFFFF',
    textColor: '#0F0F0F',
  },
  {
    id: 'frame',
    name: 'فريم',
    hint: 'ستريت وير داكن OLED مع وردي نيون — دروب الريلز',
    dark: true,
    accent: '#FF2E63',
    bgPage: '#0A0A0A',
    cardBg: '#141414',
    textColor: '#FFFFFF',
  },
  {
    id: 'kaset',
    name: 'كاسيت',
    hint: 'فينتج جرافيك وبوب — كريمي مع أزرق كوبالت ومستردة',
    dark: false,
    accent: '#1D4ED8',
    bgPage: '#F6F1E7',
    cardBg: '#FFFDF7',
    textColor: '#1F2937',
  },
  {
    id: 'set',
    name: 'سيت',
    hint: 'أطقم جاهزة وباني الطقم — أخضر هادئ على أبيض',
    dark: false,
    accent: '#0E9F6E',
    bgPage: '#FFFFFF',
    cardBg: '#FFFFFF',
    textColor: '#111111',
  },
  {
    id: 'cero',
    name: 'سيرو',
    hint: 'كروم داكن مع أزرق كهربائي — دروب محدود',
    dark: true,
    accent: '#2B6CFF',
    bgPage: '#0B0E14',
    cardBg: '#121826',
    textColor: '#F8FAFC',
  },
  {
    id: 'mada',
    name: 'مدى',
    hint: 'هدوء فاخر — بيج دافئ مع بني إسبريسو',
    dark: false,
    accent: '#4A3226',
    bgPage: '#EFEAE3',
    cardBg: '#FAF7F2',
    textColor: '#2B2118',
  },
  {
    id: 'kode',
    name: 'كود',
    hint: 'بروتاليست لايم صارخ على أبيض — دروب 04',
    dark: false,
    accent: '#C8FF00',
    bgPage: '#FFFFFF',
    cardBg: '#FFFFFF',
    textColor: '#111111',
  },
  {
    id: 'volt',
    name: 'فولت',
    hint: 'إلكترونيات وصوتيات — برتقالي كهربائي على أبيض',
    dark: false,
    accent: '#FF4D2E',
    bgPage: '#FFFFFF',
    cardBg: '#FFFFFF',
    textColor: '#111111',
  },
  {
    id: 'kicks',
    name: 'كيكس',
    hint: 'سنيكرز أركيد بوب — أحمر صارخ على أبيض مع أصفر #FFD600 لشارات العروض',
    dark: false,
    accent: '#FF2E3B',
    bgPage: '#FFFFFF',
    cardBg: '#EEF1F6',
    textColor: '#111111',
  },
  {
    // Teko (2026-12-09): 9th template — Smart Gadgets Funnel Pop.
    id: 'teko',
    name: 'تيكو',
    hint: 'أدوات ذكية — أزرق كهربائي #0066FF على أبيض ثلجي مع كحلي #0B162C وأصفر فلاش #FFE500',
    dark: false,
    accent: '#0066FF',
    bgPage: '#F7F9FC',
    cardBg: '#FFFFFF',
    textColor: '#0B162C',
  },
  {
    // Athar (2026-12-10): 10th template — Luxury Perfume Blinds.
    id: 'athar',
    name: 'أثر',
    hint: 'عطور فاخرة — ذهبي #C8A464 على أوبسيديان #0E0D0C مع عاجي #F4EFE6',
    dark: true,
    accent: '#C8A464',
    bgPage: '#0E0D0C',
    cardBg: '#1B1815',
    textColor: '#F4EFE6',
  },
  {
    // Diya (2026-12-10): 11th template — Architectural Lighting.
    id: 'diya',
    name: 'ضياء',
    hint: 'إضاءة معمارية — تراكوتا #D96B27 على ألاباستر #F4F2EE مع جرافيت #1A1917',
    dark: false,
    accent: '#D96B27',
    bgPage: '#F4F2EE',
    cardBg: '#FAF9F6',
    textColor: '#141413',
  },
  {
    // Madar (2026-12-10): 12th template — Eyewear Gallery.
    id: 'madar',
    name: 'مدار',
    hint: 'نظارات — بنفسجي حيوي #7C3AED على قماش معرض #F5F5F3 مع بطاقات بيضاء نقية',
    dark: false,
    accent: '#7C3AED',
    bgPage: '#F5F5F3',
    cardBg: '#FFFFFF',
    textColor: '#121214',
  },
  {
    // Nawah (2026-12-10): 13th template — Desk Hardware Archive.
    id: 'nawah',
    name: 'نَواة',
    hint: 'معدات مكتب — برتقالي إشارة #FF4500 على ورق تقني #F2F1ED مع كربون #121315',
    dark: false,
    accent: '#FF4500',
    bgPage: '#F2F1ED',
    cardBg: '#FAF9F6',
    textColor: '#121315',
  },
  {
    // Port (2026-12-10): 14th template — Gaming / PC Hardware.
    id: 'port',
    name: 'بُورت',
    hint: 'جيمينج — نعناعي #00E599 على قماش نظام داكن #090A0D مع نوافذ #13151B',
    dark: true,
    accent: '#00E599',
    bgPage: '#090A0D',
    cardBg: '#13151B',
    textColor: '#F3F5F7',
  },
  {
    // Meter (2026-12-10): 15th template — Streetwear.
    id: 'meter',
    name: 'مِتر',
    hint: 'ستريت وير — كوبالت كهربائي #254BFF على ألمنيوم #E9ECF1 مع فولت لايم #C7FF2E',
    dark: false,
    accent: '#254BFF',
    bgPage: '#E9ECF1',
    cardBg: '#FFFFFF',
    textColor: '#111318',
  },
  {
    // Safo (2026-12-10): 16th template — Skincare.
    id: 'safo',
    name: 'صَفو',
    hint: 'عناية بالبشرة — زمردي نباتي #1C6B4C على ورق #F6F5F0 مع حمضيات #D6F5A3',
    dark: false,
    accent: '#1C6B4C',
    bgPage: '#F6F5F0',
    cardBg: '#FAF9F5',
    textColor: '#141916',
  },
  {
    // Rashfa (2026-12-10): 17th template — Coffee & Matcha.
    id: 'rashfa',
    name: 'رَشفة',
    hint: 'قهوة وماتشا — إسبريسو #2B1810 على سيراميك #FBF7F0 مع ماتشا #2E7D32 ومانجو #FF7A1A',
    dark: false,
    accent: '#2B1810',
    bgPage: '#FBF7F0',
    cardBg: '#F5EFE6',
    textColor: '#2B1810',
  },
  {
    // Nada (Batch 15, 2026-12-10): botanical skincare diagnostic concierge.
    id: 'nada',
    name: 'نَدى',
    hint: 'عناية بالبشرة — توت #6B1D3A على لؤلؤ وردي #FAF4F2 مع خوخي #F2A68D',
    dark: false,
    accent: '#6B1D3A',
    bgPage: '#FAF4F2',
    cardBg: '#FFFFFF',
    textColor: '#241219',
  },
  {
    // Hal (Batch 15, 2026-12-10): smart home/kitchen gadgets proof stage.
    id: 'hal',
    name: 'حَل',
    hint: 'أجهزة منزلية — كوبالت #1647FF على سيراميك #EFECE6 مع نعناعي #00B87C',
    dark: false,
    accent: '#1647FF',
    bgPage: '#EFECE6',
    cardBg: '#FAF9F6',
    textColor: '#16181D',
  },
  {
    // Naseej (Batch 15, 2026-12-10): luxury modest abayas/kaftans runway.
    id: 'naseej',
    name: 'نَسِيج',
    hint: 'عبايات فاخرة — زمردي ليلي #0E241F مع ذهبي صحراوي #C69766 وحرير رملي #E8DACB',
    dark: true,
    accent: '#C69766',
    bgPage: '#0E241F',
    cardBg: '#142E28',
    textColor: '#F2EDE3',
  },
  {
    // Chroma (Batch 15, 2026-12-10): youth tech accessories 3D card deck.
    id: 'chroma',
    name: 'كروما',
    hint: 'إكسسوارات تقنية — بنفسجي #8B5CF6 وسماوي #00F0FF على أوبسيديان #0C0D12',
    dark: true,
    accent: '#8B5CF6',
    bgPage: '#0C0D12',
    cardBg: '#14161F',
    textColor: '#F5F7FA',
  },
  {
    // Ard (Batch 15, 2026-12-10): furniture architectural lookbook.
    id: 'ard',
    name: 'أَرْض',
    hint: 'أثاث وديكور — طيني #B85233 على حجر جيري #F3EDE2 مع زيتوني عميق #2E3B2B',
    dark: false,
    accent: '#B85233',
    bgPage: '#F3EDE2',
    cardBg: '#FAF7F1',
    textColor: '#19222B',
  },
  {
    // Numo (Batch 15, 2026-12-10): kids Montessori milestone track.
    id: 'numo',
    name: 'نُمو',
    hint: 'ألعاب أطفال — مرجاني #FF6B6B وزبدي #FFD166 وسماوي #4EA8DE على كريمي #FFFDF7',
    dark: false,
    accent: '#FF6B6B',
    bgPage: '#FFFDF7',
    cardBg: '#FFFFFF',
    textColor: '#1C222D',
  },
  {
    // VoltLab (Batch 15, 2026-12-10): sports supplements performance HUD.
    id: 'voltlab',
    name: 'فُولت',
    hint: 'مكملات رياضية — فولت لايم #B4FF00 على كربون #111317',
    dark: true,
    accent: '#B4FF00',
    bgPage: '#111317',
    cardBg: '#171A21',
    textColor: '#FFFFFF',
  },
  {
    // Mihwar (Batch 16, 2026-12-10): daily essentials morphing Bento grid.
    id: 'mihwar',
    name: 'مِحور',
    hint: 'أساسيات يومية — ذهبي تيتانيوم #D9A441 على جرافيت #101216',
    dark: true,
    accent: '#D9A441',
    bgPage: '#101216',
    cardBg: '#1A1D23',
    textColor: '#F2F3F5',
  },
  {
    // Nasaq (Batch 16, 2026-12-10): editorial broadsheet men's winter fashion.
    id: 'nasaq',
    name: 'نَسَق',
    hint: 'جريدة شتوية — أحمر صحفي #9B1B1B على ورق جرائد #F7F3EB مع حبر #1C1A17',
    dark: false,
    accent: '#9B1B1B',
    bgPage: '#F7F3EB',
    cardBg: '#FFFFFF',
    textColor: '#1C1A17',
  },
  {
    // Kadr (Batch 16, 2026-12-10): men's fashion film archive — darkroom.
    id: 'kadr',
    name: 'كَادر',
    hint: 'أرشيف أفلام — كهرماني #D9A441 على غرفة مظلمة #16130F مع ورق دافئ #F2EDE3',
    dark: true,
    accent: '#D9A441',
    bgPage: '#16130F',
    cardBg: '#221D16',
    textColor: '#F2EDE3',
  },
  {
    // Sabk (Batch 16, 2026-12-10): aluminum luggage flagship.
    id: 'sabk',
    name: 'سَبْك',
    hint: 'شنط سفر — جرافيت #232A31 على ألمنيوم مصقول #ECEEF0 مع ستيل #5B7C99',
    dark: false,
    accent: '#232A31',
    bgPage: '#ECEEF0',
    cardBg: '#FFFFFF',
    textColor: '#14161A',
  },
  {
    // Fariq (Batch 16, 2026-12-10): smartwatch VS duel arena.
    id: 'fariq',
    name: 'فَارق',
    hint: 'مواجهة ساعات ذكية — أزرق كهربائي #2E6BFF وكهرماني #F5A623 على أوبسيديان #0B0E12 مع فولت #FACC15',
    dark: true,
    accent: '#2E6BFF',
    bgPage: '#0B0E12',
    cardBg: '#171C25',
    textColor: '#F2F5F9',
  },
  {
    // Riwaq (Batch 16, 2026-12-10): kinetic architectural ribbons.
    id: 'riwaq',
    name: 'رِواق',
    hint: 'أدوات منزلية — برونز #A67C37 على ورق دافئ #F4EEE3 مع حجري #E9DFC8',
    dark: false,
    accent: '#A67C37',
    bgPage: '#F4EEE3',
    cardBg: '#FFFDF8',
    textColor: '#221C15',
  },
  {
    // Sarh (Batch 16, 2026-12-10): luxury espresso monolith configurator.
    id: 'sarh',
    name: 'صَرْح',
    hint: 'إسبريسو فاخر — أخضر ملكي #0E3B2E على رخام #F5F1E8 مع ذهبي #B08D2E',
    dark: false,
    accent: '#0E3B2E',
    bgPage: '#F5F1E8',
    cardBg: '#FFFFFF',
    textColor: '#1C1A16',
  },
  {
    // Inferno (2026-12-15): artisan pizza dark studio.
    id: 'inferno',
    name: 'Inferno',
    hint: 'بيتزا حرفية — قرمزي #E63926 وريحاني #22A047 على أسود استوديو #080808',
    dark: true,
    accent: '#E63926',
    bgPage: '#080808',
    cardBg: '#121214',
    textColor: '#FFFFFF',
  },
  {
    // Monolith (2026-12-16): streetwear drop, acid on concrete black.
    id: 'monolith',
    name: 'Monolith',
    hint: 'ستريت وير — حمضي #D8FF3D على أسود خرساني #0A0A0B',
    dark: true,
    accent: '#D8FF3D',
    bgPage: '#0A0A0B',
    cardBg: '#141416',
    textColor: '#F4F2ED',
  },
  {
    // Atelier (2026-12-17): Special tier locked palette.
    id: 'atelier',
    name: 'Atelier',
    hint: 'كوتور فاخر — #B08D2E على #0B0906',
    dark: true,
    accent: '#B08D2E',
    bgPage: '#0B0906',
    cardBg: '#171208',
    textColor: '#F3EAD8',
  },
  {
    // Stride (2026-12-17): Special tier locked palette.
    id: 'stride',
    name: 'Stride',
    hint: 'سنيكرز — #FF4D00 على #F2F2EC',
    dark: false,
    accent: '#FF4D00',
    bgPage: '#F2F2EC',
    cardBg: '#FFFFFF',
    textColor: '#12120F',
  },
  {
    // Nexus (2026-12-17): Special tier locked palette.
    id: 'nexus',
    name: 'Nexus',
    hint: 'إلكترونيات — #22D3EE على #07090D',
    dark: true,
    accent: '#22D3EE',
    bgPage: '#07090D',
    cardBg: '#0D1117',
    textColor: '#E6EDF3',
  },
  {
    // Aether (2026-12-17): Special tier locked palette.
    id: 'aether',
    name: 'Aether',
    hint: 'عطور وعناية — #7C5CBF على #F3EDE3',
    dark: false,
    accent: '#7C5CBF',
    bgPage: '#F3EDE3',
    cardBg: '#FFFDF8',
    textColor: '#2A2118',
  },
  {
    // Chrono (2026-12-17): Special tier locked palette.
    id: 'chrono',
    name: 'Chrono',
    hint: 'ساعات ومجوهرات — #C9A227 على #0B0A08',
    dark: true,
    accent: '#C9A227',
    bgPage: '#0B0A08',
    cardBg: '#161310',
    textColor: '#F3EBDD',
  },
  {
    // Void (2026-12-18): Special streetwear locked palette.
    id: 'void-raw',
    name: 'Void',
    hint: 'ستريت وير بروتاليست — #BFFF00 على #0A0A0A',
    dark: true,
    accent: '#BFFF00',
    bgPage: '#0A0A0A',
    cardBg: '#141414',
    textColor: '#F2F2ED',
  },
  {
    // Kutla (2026-12-18): Special streetwear locked palette.
    id: 'kutla-studio',
    name: 'Kutla',
    hint: 'ستريت وير رملي هادي — #9A6B3F على #EFE6D8',
    dark: false,
    accent: '#9A6B3F',
    bgPage: '#EFE6D8',
    cardBg: '#FBF7EE',
    textColor: '#2B2118',
  },
  {
    // Noise (2026-12-18): Special streetwear locked palette.
    id: 'noise-street',
    name: 'Noise',
    hint: 'ستريت وير زين قرمزي — #D90429 على #F4EFE6',
    dark: false,
    accent: '#D90429',
    bgPage: '#F4EFE6',
    cardBg: '#FFFDF8',
    textColor: '#1A1214',
  },
];

/** Look a scheme up by id; unknown / empty ids return null (template default). */
export const getColorScheme = (id: string | null | undefined): StudioColorScheme | null => {
  if (!id) return null;
  return COLOR_SCHEMES.find((s) => s.id === id) ?? null;
};

/** Validate a raw value (e.g. from an old draft) into a known scheme id. */
export const resolveColorSchemeId = (value: unknown): ColorSchemeId | null => {
  if (typeof value !== 'string') return null;
  return COLOR_SCHEMES.some((s) => s.id === value) ? (value as ColorSchemeId) : null;
};

/** Read the saved scheme id out of a draft object (any shape, old or new). */
export const readSchemeIdFromDraft = (draft: unknown): ColorSchemeId | null => {
  if (!draft || typeof draft !== 'object') return null;
  return resolveColorSchemeId((draft as { colorSchemeId?: unknown }).colorSchemeId);
};
