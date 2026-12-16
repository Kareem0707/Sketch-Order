// BUN-01 (Pass A, 2026-12-16) — home flagships LITE data.
//
// GENERATED from studioData.ts (STUDIO_TEMPLATES.slice(0,6) +
// DEFAULT_PRODUCTS_MAP/DEFAULT_CATEGORIES_MAP/TEMPLATE_TAGLINES_MAP)
// — regenerate when flagship order/meta/products change; the catalog
// stays the source of truth and the full strip (HomeTemplatesStripFull)
// still renders whenever admin overrides change the home selection.
//
// Why: the home strip previously pulled the 144-template catalog
// (514KB) + templateCardComposition + StorefrontFirstFold (1.2MB)
// to show SIX cards. This file + HomeTemplatesStrip stay <25KB, so
// home paints its templates without the catalog chunk; preview /
// overrides stream the full code in on demand only.
export interface HomeFlagshipLite {
  id: string;
  /** English one-word display name (Kareem's rule). */
  name: string;
  badge: string;
  family: string;
  tagline: string;
  accent: string;
  bg: string;
  card: string;
  text: string;
  dark: boolean;
  hero: string;
  cats: string[];
  products: { n: string; p: number; img: string }[];
}

/** Visible template count with zero admin overrides. */
export const HOME_TEMPLATE_COUNT_LITE = 144;

export const HOME_FLAGSHIPS_LITE: HomeFlagshipLite[] = [
 {
  "id": "naseem-perfume",
  "name": "Naseem",
  "badge": "عطور",
  "family": "editorial",
  "tagline": "عطور شرقية وزهرية وعود — ثبات طويل وتركيبات مميزة، بأسعار تبدأ من 350 ج.م.",
  "accent": "#B98A2F",
  "bg": "#14100C",
  "card": "#1E1812",
  "text": "#F3EBDD",
  "dark": true,
  "hero": "https://images.unsplash.com/photo-1622618991746-fe6004db3a47?w=900&h=1152&fit=crop&crop=entropy&auto=format&q=90",
  "cats": [
   "شرقي",
   "زهري",
   "عود",
   "هدايا"
  ],
  "products": [
   {
    "n": "عطر شرقي بالتوابل والجلد — تركيز عالٍ",
    "p": 1310,
    "img": "https://images.pexels.com/photos/6305089/pexels-photo-6305089.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "عطر ورد بلغاري 100مل — للنهار والمساء",
    "p": 1230,
    "img": "https://images.pexels.com/photos/33820349/pexels-photo-33820349.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "عطر عود وخشب الصندل — عود طبيعي",
    "p": 1490,
    "img": "https://images.pexels.com/photos/15097440/pexels-photo-15097440.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "طقم عطور مصغرة للسفر — تغليف فاخر",
    "p": 675,
    "img": "https://images.pexels.com/photos/15096784/pexels-photo-15096784.jpeg?auto=compress&cs=tinysrgb&w=400"
   }
  ]
 },
 {
  "id": "inferno",
  "name": "Inferno",
  "badge": "بيتزا حرفية",
  "family": "menu",
  "tagline": "بيتزا حرفية من فرن الطوب — عجينة 72 ساعة وموزاريلا ذائبة",
  "accent": "#E63926",
  "bg": "#080808",
  "card": "#121214",
  "text": "#FFFFFF",
  "dark": true,
  "hero": "https://images.pexels.com/photos/37417636/pexels-photo-37417636.jpeg?auto=compress&cs=tinysrgb&w=900",
  "cats": [
   "SIGNATURE",
   "CLASSIC",
   "SIDES",
   "DESSERTS & DRINKS"
  ],
  "products": [
   {
    "n": "Smoked Sausage Inferno",
    "p": 230,
    "img": "https://images.unsplash.com/photo-1628840042765-356cda07504e?w=400&auto=format&fit=crop&q=80"
   },
   {
    "n": "Truffle Wild Mushroom",
    "p": 270,
    "img": "https://images.unsplash.com/photo-1511689660979-10d2b1aada49?w=400&auto=format&fit=crop&q=80"
   },
   {
    "n": "Classic Margherita",
    "p": 140,
    "img": "https://images.unsplash.com/photo-1595854341625-f33ee10dbf94?w=400&auto=format&fit=crop&q=80"
   },
   {
    "n": "Four Cheese Rustica",
    "p": 200,
    "img": "https://images.pexels.com/photos/6605214/pexels-photo-6605214.jpeg?auto=compress&cs=tinysrgb&w=400"
   }
  ]
 },
 {
  "id": "codebase-dev",
  "name": "Codebase",
  "badge": "أدوات مبرمجين",
  "family": "editorial",
  "tagline": "جادجتس وأدوات مكتب للمبرمجين — كيبوردات ميكانيكية وهبات وستاندات، بأسعار تبدأ من 450 ج.م.",
  "accent": "#1F883D",
  "bg": "#0D1117",
  "card": "#161B22",
  "text": "#E6EDF3",
  "dark": true,
  "hero": "https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=900&auto=format&fit=crop&q=90",
  "cats": [
   "كيبوردات",
   "هبات",
   "ستاندات",
   "إكسسوارات"
  ],
  "products": [
   {
    "n": "كيبورد ميكانيكي 75% — مفاتيح صفراء",
    "p": 2850,
    "img": "https://images.pexels.com/photos/15372900/pexels-photo-15372900.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "طقم مكتب مبرمج — كيبورد وماوس وبادة",
    "p": 3950,
    "img": "https://images.pexels.com/photos/20391381/pexels-photo-20391381.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "كيبورد ميكانيكي أسود — إضاءة بيضاء",
    "p": 2450,
    "img": "https://images.pexels.com/photos/19304049/pexels-photo-19304049.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "ستاند شاشة + إضاءة مكتب LED",
    "p": 1450,
    "img": "https://images.pexels.com/photos/13620262/pexels-photo-13620262.jpeg?auto=compress&cs=tinysrgb&w=400"
   }
  ]
 },
 {
  "id": "kicks",
  "name": "Kicks",
  "badge": "سنيكرز",
  "family": "market",
  "tagline": "سنيكرز الشارع بسرعة الأركيد — نعل Air خفيف 240غ ومقاسات فورية من 40 لـ 45، اطلب بضغطة والدفع عند الاستلام.",
  "accent": "#FF2E3B",
  "bg": "#FFFFFF",
  "card": "#EEF1F6",
  "text": "#111111",
  "dark": false,
  "hero": "https://images.unsplash.com/photo-1603808033192-082d6919d3e1?w=900&auto=format&fit=crop&q=90",
  "cats": [
   "رانر",
   "ستريت",
   "كلاسيك",
   "إصدارات خاصة"
  ],
  "products": [
   {
    "n": "سنيكرز أير بلس",
    "p": 1490,
    "img": "https://images.pexels.com/photos/9652360/pexels-photo-9652360.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "سنيكرز رانر أبيض وأحمر — أحمر داكن",
    "p": 1320,
    "img": "https://images.pexels.com/photos/5088556/pexels-photo-5088556.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "كاب قطن رياضي",
    "p": 370,
    "img": "https://images.pexels.com/photos/9393041/pexels-photo-9393041.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "سنيكرز رياضي أسود — أحمر داكن",
    "p": 1200,
    "img": "https://images.pexels.com/photos/3250716/pexels-photo-3250716.jpeg?auto=compress&cs=tinysrgb&w=400"
   }
  ]
 },
 {
  "id": "nabta-plants",
  "name": "Nabta",
  "badge": "نباتات",
  "family": "lookbook",
  "tagline": "نباتات داخلية وخارجية وأصص — كل نبتة مع دليل عناية واضح، بأسعار تبدأ من 80 ج.م.",
  "accent": "#2F6B3A",
  "bg": "#F4F7F0",
  "card": "#FFFFFF",
  "text": "#1E2B1E",
  "dark": false,
  "hero": "https://images.unsplash.com/photo-1509423350716-97f9360b4e09?w=900&auto=format&fit=crop&q=90",
  "cats": [
   "داخلية",
   "خارجية",
   "أصص",
   "عناية"
  ],
  "products": [
   {
    "n": "نباتات عصارية مشكلة — سهلة العناية",
    "p": 195,
    "img": "https://images.pexels.com/photos/37750145/pexels-photo-37750145.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "حامل نباتات خشبي — حجم كبير",
    "p": 475,
    "img": "https://images.pexels.com/photos/5598279/pexels-photo-5598279.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "سماد عضوي طبيعي — استخدام سهل",
    "p": 160,
    "img": "https://images.pexels.com/photos/9736891/pexels-photo-9736891.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "نبتة زينة خارجية — نمو سريع",
    "p": 285,
    "img": "https://images.pexels.com/photos/12096572/pexels-photo-12096572.jpeg?auto=compress&cs=tinysrgb&w=400"
   }
  ]
 },
 {
  "id": "sitra-modest",
  "name": "Sitra",
  "badge": "محجبات",
  "family": "classic",
  "tagline": "عبايات وفساتين بخامات فاخرة وقصّات عصرية لكل مناسبة، بأسعار تبدأ من 450 ج.م.",
  "accent": "#8A6D4B",
  "bg": "#FAF6EF",
  "card": "#FFFFFF",
  "text": "#2E2A24",
  "dark": false,
  "hero": "https://images.unsplash.com/photo-1558769132-cb1aea458c5e?w=900&auto=format&fit=crop&q=90",
  "cats": [
   "عبايات",
   "فساتين",
   "حجاب",
   "إسدال"
  ],
  "products": [
   {
    "n": "عباية ترنش بيج بحزام — كريب ثقيل",
    "p": 1450,
    "img": "https://images.pexels.com/photos/5424917/pexels-photo-5424917.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "فستان طويل صدئي بأكمام واسعة",
    "p": 1250,
    "img": "https://images.pexels.com/photos/8274720/pexels-photo-8274720.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "كولكشن عبايات وفساتين طويلة — ألوان هادية",
    "p": 1350,
    "img": "https://images.pexels.com/photos/6461325/pexels-photo-6461325.jpeg?auto=compress&cs=tinysrgb&w=400"
   },
   {
    "n": "فساتين وعبايات كتان — تشكيلة الموسم",
    "p": 1150,
    "img": "https://images.pexels.com/photos/5418890/pexels-photo-5418890.jpeg?auto=compress&cs=tinysrgb&w=400"
   }
  ]
 }
];
