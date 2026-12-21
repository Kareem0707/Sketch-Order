// ---------------------------------------------------------------------------
// Storefront language (ar | en) — the merchant-chosen language of the
// BOUGHT storefront, independent of the Sketch Order platform language.
//
// Config: CustomStoreConfig.storeLanguage ('ar' | 'en', absent -> 'ar',
// so every existing store renders exactly as before). It travels
// Studio draft -> order (customStoreConfig, wholesale JSON in
// website_orders.store_config) -> approval stamp (OwnerAdminPage) ->
// tenant_stores.store_config -> TenantLiveStore, exactly like
// layoutPreset / motionEffects. No schema change, no API change
// (orders-submit spreads the config wholesale).
//
// Rendering: StoreLanguageProvider wraps a storefront root. It
//   1. nests a forced LanguageProvider (i18n) so every existing t()
//      string inside the storefront (Studio preview, demo
//      TemplateLiveStorefront, StorefrontHeader, BottomBarSystem)
//      renders in the STORE language, not the platform language;
//   2. provides st() for the hardcoded-Arabic storefront surfaces
//      (TenantLiveStore, StoreProductPage, CartCheckoutSheet,
//      QuickViewDrawer). st() is keyed by the Arabic source string:
//      st('أضف للسلة') -> 'Add to cart' in en, the Arabic itself in ar
//      (and for any string with no EN entry — merchant data like
//      category / product names passes through untouched).
// The root element itself gets dir/lang/data-store-language from
// storeLangAttrs() (or the provider's render-prop-free helpers below):
// en -> LTR layout, ar -> RTL (today's behaviour).
//
// Mixed-direction text (brand / product names inside a sentence of the
// other language) is isolated with <Bdi> (the <bdi> element), so an
// Arabic product name in an English store (or vice versa) never
// reorders the surrounding punctuation/numbers.
// ---------------------------------------------------------------------------

import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { LanguageProvider } from '../../i18n';

export type StoreLanguage = 'ar' | 'en';

/** Resolve the config field; anything but explicit 'en' is Arabic. */
export function resolveStoreLanguage(
  config?: { storeLanguage?: string } | null,
): StoreLanguage {
  return config?.storeLanguage === 'en' ? 'en' : 'ar';
}

export function storeDir(lang: StoreLanguage): 'rtl' | 'ltr' {
  return lang === 'en' ? 'ltr' : 'rtl';
}

/** Root-element attributes for a storefront in `lang`. */
export function storeLangAttrs(lang: StoreLanguage): {
  dir: 'rtl' | 'ltr';
  lang: StoreLanguage;
  'data-store-language': StoreLanguage;
} {
  return { dir: storeDir(lang), lang, 'data-store-language': lang };
}

// EN dictionary for storefront UI strings, keyed by the Arabic source
// string exactly as it appears in the components. Merchant content
// (store name, tagline, product names/descriptions, categories other
// than the 'الكل' sentinel) is NEVER translated — it is not in here.
export const STORE_EN: Record<string, string> = {
  // Navigation / chrome
  'الرئيسية': 'Home',
  'المنتجات': 'Products',
  'كل المنتجات': 'All products',
  'العروض': 'Offers',
  'العروض والخصومات': 'Offers & discounts',
  'عروض وخصومات': 'Offers & discounts',
  'عن المتجر': 'About the store',
  'التصنيفات': 'Categories',
  'الكل': 'All',
  'السلة': 'Cart',
  'سلة مشترياتك': 'Your cart',
  'بحث': 'Search',
  'ابحث عن أي منتج...': 'Search for any product...',
  'مسح البحث': 'Clear search',
  'إغلاق البحث': 'Close search',
  'إغلاق': 'Close',
  'السلة وإتمام الطلب': 'Cart and checkout',
  'عرض السلة': 'View cart',
  'إغلاق السلة': 'Close cart',
  'إغلاق التفاصيل': 'Close details',
  'إغلاق المعاينة': 'Close preview',
  'حذف من السلة': 'Remove from cart',
  'من السلة': 'from cart',
  'قطعة': 'items',
  'بحث سريع': 'Quick search',
  'بحث في القطع': 'Search pieces',
  'ابحث في القطع': 'Search pieces',
  'بحث سريع في الأرشيف': 'Quick archive search',
  'بحث في الأرشيف': 'Search the archive',
  'بحث (Cmd+K)': 'Search (Cmd+K)',
  'بحث عن نكهة': 'Search for a flavour',
  'القائمة': 'Menu',
  'قائمة المتجر': 'Store menu',
  'إغلاق القائمة': 'Close menu',
  'تبديل المظهر': 'Toggle appearance',
  'كتم الصوت': 'Mute sound',
  'تشغيل الصوت': 'Unmute sound',
  'تواصل واتساب': 'Chat on WhatsApp',
  'الرجوع للرئيسية': 'Back to home',
  'رجوع للمتجر': 'Back to store',
  'تصفح القوالب': 'Browse templates',
  'نتيجة': 'results',
  'منتج': 'products',
  'منتج —': 'products —',
  'تصفّح': 'Browse',
  'منتج في': 'products in',
  'تصنيف — اطلب الآن واستلم خلال دقائق.': 'categories — order now and get it within minutes.',
  'ترتيب المنتجات': 'Sort products',
  'الأكثر رواجاً': 'Most popular',
  'السعر: من الأقل': 'Price: low to high',
  'السعر: من الأعلى': 'Price: high to low',
  'أحدث المنتجات المعروضة': 'Latest products',
  'خصومات حقيقية — السعر القديم مشطوب والخصم محسوب من السعر الأصلي':
    'Real discounts — the old price is crossed out and the discount is calculated from the original price',
  'اضغط على أي منتج لمعاينة المقاسات والألوان والطلب الفوري':
    'Tap any product to see sizes, colours and order instantly',
  'لا توجد عروض حالياً — تابعنا قريباً لأحدث الخصومات.':
    'No offers right now — check back soon for the latest discounts.',
  'لا توجد منتجات مطابقة لبحثك.': 'No products match your search.',
  'تسوق المجموعة الآن': 'Shop the collection now',
  'تسوق الآن': 'Shop now',
  'تسوق الإطلالة': 'Shop the look',
  'عرض لفترة محدودة': 'Limited-time offer',
  'انتهى العرض': 'Offer ended',
  'يوم': 'days',
  'ساعة': 'hours',
  'دقيقة': 'minutes',
  'ثانية': 'seconds',
  'شحن سريع لجميع المحافظات خلال 24-48 ساعة • الدفع عند الاستلام أو إنستاباي':
    'Fast shipping to all governorates within 24–48 hours • Cash on delivery or InstaPay',
  'استلام | استبدال أو استرجاع خلال 14 يوم': 'Delivery | Exchange or return within 14 days',
  'خصم 5% على الدفع المسبق': '5% off when you prepay',
  'إنستاباي وفودافون كاش': 'InstaPay & Vodafone Cash',
  'توصيل سريع خلال 24-48 ساعة': 'Fast delivery within 24–48 hours',
  'الأسئلة الشائعة': 'Frequently asked questions',
  'جرّب بنفسك': 'Try it yourself',
  'قبل': 'Before',
  'بعد': 'After',
  'مقارنة قبل وبعد': 'Before / after comparison',
  'عن': 'About',
  '— تسوّق أونلاين بسهولة: ادفع عند الاستلام أو عبر إنستاباي، والشحن سريع لجميع المحافظات خلال 24-48 ساعة.':
    '— shop online with ease: pay cash on delivery or via InstaPay, with fast shipping to all governorates within 24–48 hours.',
  'صاحب المتجر:': 'Store owner:',
  'للتواصل والطلبات:': 'For contact & orders:',
  // Product / cards / quick view
  'أضف للسلة': 'Add to cart',
  'أضف إلى السلة': 'Add to cart',
  'إتمام الطلب': 'Checkout',
  'نفذت الكمية': 'Sold out',
  '» نفذت الكمية': '» Sold out',
  'فقط — دي كل الكمية المتاحة': 'left — that is all the stock available',
  '✓ تمت الإضافة': '✓ Added',
  'تمت الإضافة ✓': 'Added ✓',
  'خصم': 'Off',
  'المقاس': 'Size',
  'المقاس:': 'Size:',
  'اللون': 'Colour',
  'اللون:': 'Colour:',
  'الألوان المتاحة:': 'Available colours:',
  'قياسي': 'Standard',
  'متبقي': 'Only',
  'فقط — اطلب قبل ما يخلص': 'left — order before it runs out',
  'تقليل الكمية': 'Decrease quantity',
  'زيادة الكمية': 'Increase quantity',
  'أضف للمفضلة': 'Add to favourites',
  'في المفضلة': 'In favourites',
  'قارن المنتج': 'Compare product',
  'عرض سريع': 'Quick view',
  'تفاصيل': 'Details',
  'تفاصيل المنتج واختيار المقاس واللون وإضافته إلى سلة العرض التجريبية.':
    'Product details, size and colour selection, and adding it to the demo cart.',
  'في المتجر': 'in store',
  'الصورة السابقة': 'Previous image',
  'الصورة التالية': 'Next image',
  'زوايا العرض': 'View angles',
  'المنتج السابق': 'Previous product',
  'المنتج التالي': 'Next product',
  'تكبير الصورة': 'Zoom image',
  'الأمام': 'Front',
  'الظهر': 'Back',
  'على الموديل': 'On model',
  'القطعة فقط': 'Item only',
  'العرض:': 'Offer:',
  'مشاركة': 'Share',
  'تم نسخ الرابط': 'Link copied',
  'منتج بجودة عالية وتصميم عملي يناسب استخدامك اليومي.':
    'A high-quality product with a practical design for everyday use.',
  'اشترى': 'customers bought',
  'عميل هذا المنتج': 'this product',
  'الوصف': 'Description',
  'الشحن': 'Shipping',
  'الإرجاع': 'Returns',
  'إخفاء التفاصيل': 'Hide details',
  'تفاصيل أكثر': 'More details',
  'دليل المقاسات': 'Size guide',
  'إخفاء الجدول': 'Hide table',
  'عرض الجدول': 'Show table',
  'منتجات مشابهة': 'Similar products',
  'نوصل طلبك لباب البيت خلال يومين إلى 5 أيام عمل':
    'We deliver to your door within 2 to 5 business days',
  'تقدر تستبدل أو ترجع المنتج خلال 14 يوم من الاستلام بشرط يكون بحالته الأصلية وبدون استخدام.':
    'You can exchange or return the product within 14 days of delivery, as long as it is in its original, unused condition.',
  'الدفع عند الاستلام متاح — ادفع كاش أو بالمحفظة لما تستلم طلبك.':
    'Cash on delivery is available — pay cash or by wallet when you receive your order.',
  'ج.م': 'EGP',
  // Cart / checkout
  'سلتك فارغة حالياً': 'Your cart is empty',
  'سلتك فارغة': 'Your cart is empty',
  'سلتك فارغة — أضف منتجات أولاً.': 'Your cart is empty — add some products first.',
  'أضف منتجات من المتجر لتجربة إتمام الطلب.': 'Add products from the store to try checkout.',
  'تصفح المنتجات': 'Browse products',
  'إزالة': 'Remove',
  'إزالة من السلة': 'Remove from cart',
  'مع عرض الباقة': 'with the bundle offer',
  'مبروك! طلبك مؤهل للشحن المجاني': 'Congrats! Your order qualifies for free shipping',
  'للشحن المجاني': 'for free shipping',
  'المجموع الفرعي:': 'Subtotal:',
  'المجموع الفرعي': 'Subtotal',
  'مصاريف الشحن:': 'Shipping:',
  'الإجمالي الكلي:': 'Grand total:',
  'الإجمالي': 'Total',
  'متابعة إلى إتمام الشراء': 'Continue to checkout',
  'عرض الطلب': 'View order',
  'سلة المشتريات وإتمام الطلب': 'Cart & checkout',
  'مراجعة منتجات السلة واختيار طريقة الدفع وإتمام طلب تجريبي — محاكاة فقط، لا يتم إرسال أي طلب حقيقي.':
    'Review your cart, choose a payment method and place a demo order — simulation only, no real order is sent.',
  'طريقة الدفع': 'Payment method',
  'الدفع عند الاستلام': 'Cash on delivery',
  'ادفع كاش لما يوصلك الطلب': 'Pay cash when your order arrives',
  'إنستاباي': 'InstaPay',
  'فودافون كاش': 'Vodafone Cash',
  'خصم 5% — الدفع المسبق': '5% off — prepayment',
  'خصم الدفع المسبق −5%': 'Prepayment discount −5%',
  'الاسم بالكامل': 'Full name',
  'اسمك بالكامل:': 'Your full name:',
  'مثال: كريم عبد العزيز': 'e.g. Karim Abdel Aziz',
  'رقم الموبايل': 'Mobile number',
  'رقم الواتساب / الهاتف للتأكيد:': 'WhatsApp / phone number for confirmation:',
  'المحافظة:': 'Governorate:',
  'المحافظة': 'Governorate',
  'العنوان (اختياري)': 'Address (optional)',
  'العنوان': 'Address',
  'تأكيد الطلب التجريبي —': 'Confirm demo order —',
  'محاكاة فقط — لن يتم إرسال أي طلب حقيقي أو خصم أي مبلغ.':
    'Simulation only — no real order will be sent and nothing will be charged.',
  'من فضلك اكتب الاسم ورقم الموبايل لإتمام المحاكاة.':
    'Please enter your name and mobile number to complete the simulation.',
  'محاكاة طلب تجريبي ناجحة ✓': 'Demo order placed successfully ✓',
  'تعذر إرسال الطلب — حاول مرة أخرى': 'Could not send the order — please try again',
  'إتمام طلبك من': 'Complete your order from',
  // Governorates (checkout select display only; the stored value is unchanged)
  'القاهرة': 'Cairo',
  'الجيزة': 'Giza',
  'الإسكندرية': 'Alexandria',
  'المنصورة': 'Mansoura',
  'طنطا': 'Tanta',
  'القليوبية': 'Qalyubia',
  'البحيرة': 'Beheira',
  'مطروح': 'Matrouh',
  'الغربية': 'Gharbia',
  'المنوفية': 'Monufia',
  'الدقهلية': 'Dakahlia',
  'كفر الشيخ': 'Kafr El Sheikh',
  'دمياط': 'Damietta',
  'بورسعيد': 'Port Said',
  'الإسماعيلية': 'Ismailia',
  'السويس': 'Suez',
  'شمال سيناء': 'North Sinai',
  'جنوب سيناء': 'South Sinai',
  'الفيوم': 'Fayoum',
  'بني سويف': 'Beni Suef',
  'المنيا': 'Minya',
  'سوهاج': 'Sohag',
  'قنا': 'Qena',
  'الأقصر': 'Luxor',
  'أسوان': 'Aswan',
  'البحر الأحمر': 'Red Sea',
  'الوادي الجديد': 'New Valley',
  // Live-store shell states
  'تنبيه: هذا المتجر معطل مؤقتاً بواسطة الإدارة. يُرجى مراجعة إدارة منصة سكتش أوردر لإعادة تفعيله.':
    'Notice: this store is temporarily disabled by the administration. Please contact Sketch Order support.',
  'أنت الآن تتصفح المتجر المباشر الحقيقي للزبائن:': 'You are browsing the real live store for customers:',
  'قيد التجهيز والتفعيل قريباً': 'is being set up and will be live soon',
  'الطلب قيد مراجعة الإدارة دلوقتي، وأول ما تتم الموافقة هيشتغل الرابط ده على طول — عادةً خلال أقل من 15 دقيقة.':
    'The order is being reviewed now; once approved this link goes live right away — usually within 15 minutes.',
  'تحديث الحالة الآن ↻': 'Refresh status ↻',
  'المتجر غير موجود': 'Store not found',
  'جاري تحميل المتجر المستقل...': 'Loading the store...',
  'منتج من المتجر': 'product from the store',
  'متجر': 'Store',
  'المنتج': 'Product',
  'المبلغ المطلوب تسليمه:': 'Amount due on delivery:',
  'تأكيد وإرسال الطلب الآن': 'Confirm & send order now',
  'حوّل على إنستاباي المتجر:': 'Transfer to the store InstaPay:',
  'حوّل على فودافون كاش المتجر:': 'Transfer to the store Vodafone Cash:',
  'تحويل إنستاباي −5%': 'InstaPay transfer −5%',
  'فودافون كاش −5%': 'Vodafone Cash −5%',
  'وفّرت': 'You saved',
  'تحويل إنستاباي': 'InstaPay transfer',
  'الدفع بالبطاقة البنكية': 'Pay by bank card',
  'رسوم إضافية عند الاستلام:': 'Extra cash-on-delivery fee:',
  'نسخ الرقم': 'Copy number',
  'اتنسخ!': 'Copied!',
  'اسم صاحب الحساب:': 'Account holder:',
  'فتح رابط إنستاباي': 'Open InstaPay link',
  'صورة إيصال التحويل': 'Transfer receipt image',
  'اختياري': 'optional',
  'البطاقات المقبولة': 'Accepted cards',
  'هنسجل طلبك الأول وبعدين هنفتحلك صفحة الدفع بالبطاقة بتاعة المتجر.':
    'We will record your order first, then open the store card payment page.',
  'ارفع صورة إيصال التحويل الأول عشان نأكد طلبك':
    'Upload the transfer receipt image first so we can confirm your order',
  'رفع صورة الإيصال فشل — اتأكد من النت وحاول تاني':
    'Receipt upload failed — check your connection and try again',
  'بالدفع المسبق': 'by prepaying',
  'شامل رسوم الدفع عند الاستلام': 'Includes the cash-on-delivery fee',
  'تأكيد الطلب الآن': 'Confirm order now',
  'تأكيد الطلب والدفع بالبطاقة': 'Confirm order & pay by card',
  'بنبعت طلبك…': 'Sending your order…',
  'الدفع عند الاستلام مش متاح في المتجر ده — كمّل طلبك من السلة واختار طريقة الدفع المتاحة':
    'Cash on delivery is not available in this store — complete your order from the cart and pick an available payment method',
  'بالدفع المسبق (−5%)': 'by prepaying (−5%)',
  'اشترك واحصل على خصم 10%': 'Subscribe and get 10% off',
  'اشترك ليصلك جديد المتجر والخصومات': 'Subscribe for store news and discounts',
  'حذف': 'Remove',
  'عرض سريع —': 'Quick view —',
  'العنوان التفصيلي للتوصيل:': 'Detailed delivery address:',
  'اسم الشارع، رقم العمارة، رقم الشقة': 'Street name, building number, apartment number',
  'ملاحظات للمندوب (اختياري):': 'Notes for the courier (optional):',
  'مثال: رن الجرس واسيب الأوردر مع الأمن': 'e.g. Ring the bell and leave the order with security',
  'كود الخصم (اختياري):': 'Discount code (optional):',
  'كود الخصم:': 'Discount code:',
  'اشترك في نشرة المتجر': 'Join the store newsletter',
  'اتطبق خصم': 'Discount applied:',
  'تم تأكيد طلبك بنجاح!': 'Your order is confirmed!',
  'رقم الطلب:': 'Order number:',
  'شكراً يا': 'Thank you,',
  'تم استلام طلبك وجاري تجهيزه للشحن إلى': 'Your order was received and is being prepared for shipping to',
  'المبلغ الإجمالي:': 'Total amount:',
  'متابعة الشحن مع خدمة العملاء عبر واتساب': 'Track shipping with customer service on WhatsApp',
  'متابعة التسوق': 'Continue shopping',
  'قارن المنتجات': 'Compare products',
  'مقارنة المنتجات': 'Product comparison',
  'لا توجد منتجات للمقارنة.': 'No products to compare.',
  'عرض': 'View',
  'الشحن والتوصيل': 'Shipping & delivery',
  'الاستبدال والاسترجاع': 'Exchanges & returns',
  'الشروط والأحكام': 'Terms & conditions',
  'سياسة الخصوصية': 'Privacy policy',
  'معاينة قبل الاستلام': 'Inspect before you pay',
  'دعم واتساب مباشر': 'Live WhatsApp support',
  'جميع المنتجات': 'All products',
  'العروض الحالية': 'Current offers',
  'الأكثر مبيعاً': 'Best sellers',
  'توصيل سريع 24–48 ساعة': 'Fast delivery in 24–48 hours',
  'شحن سريع': 'Fast shipping',
  'توصيل خلال 24–48 ساعة': 'Delivery within 24–48 hours',
  'شوف طلبك قبل ما تدفع': 'See your order before you pay',
  'دفع آمن': 'Secure payment',
  'عند الاستلام أو إلكتروني': 'Cash on delivery or online',
  'انستجرام': 'Instagram',
  'فيسبوك': 'Facebook',
  'تيك توك': 'TikTok',
  'واتساب': 'WhatsApp',
  'واتساب مباشر': 'Live WhatsApp',
  'روابط المتجر': 'Store links',
  'التسوق': 'Shopping',
  'المنصة': 'Platform',
  'خدمة العملاء': 'Customer service',
  'الضمان والتوصيل': 'Warranty & delivery',
  'تواصل معنا': 'Contact us',
  'طرق الدفع المتاحة:': 'Available payment methods:',
  'تم الاشتراك بنجاح — أهلاً بيك في نشرة المتجر ✓': 'Subscribed successfully — welcome to the store newsletter ✓',
  'البريد الإلكتروني أو رقم الواتساب': 'Email or WhatsApp number',
  'البريد الإلكتروني أو رقم الواتساب للنشرة': 'Email or WhatsApp number for the newsletter',
  'اشترك الآن': 'Subscribe now',
  'العودة للأعلى': 'Back to top',
  'للأعلى': 'Top',
  'إبلاغ عن مخالفة': 'Report abuse',
  'تمام': 'Done',
  'نوع المخالفة': 'Violation type',
  'تفاصيل المخالفة': 'Violation details',
  'اشرح اللي حصل بالتفصيل — المنتج، التاريخ، وأي دليل عندك…': 'Describe what happened — the product, date, and any evidence you have…',
  'اسمك (اختياري)': 'Your name (optional)',
  'موبايلك (اختياري)': 'Your mobile (optional)',
  'إيميلك (اختياري — لو احتجنا نتواصل معاك)': 'Your email (optional — if we need to reach you)',
  'إرسال البلاغ': 'Send report',
  'جاري إرسال البلاغ…': 'Sending report…',
  'اكتب تفاصيل المخالفة في 10 حروف على الأقل.': 'Please describe the violation in at least 10 characters.',
  'حفظ البلاغ فشل — حاول تاني بعد شوية.': 'Saving the report failed — please try again shortly.',
  'تعذّر إرسال البلاغ — اتأكد من الاتصال وحاول تاني.': 'Could not send the report — check your connection and try again.',
  'وصلنا بلاغك — هنراجع المتجر ونتخذ الإجراء المناسب. شكراً ليك.': 'We received your report — we will review the store and take appropriate action. Thank you.',
  'بلّغنا عن أي مخالفة في متجر': 'Report any violation at',
  ' — هنراجع البلاغ يدوياً، وبياناتك مش هتظهر لصاحب المتجر.': ' — reports are reviewed manually and your details are never shown to the store owner.',
  'يومياً 10 ص – 11 م': 'Daily 10 AM – 11 PM',
  'دومين دفع معتمد': 'Verified payment domain',
  'استنى لحظة — التحقق الأمني لسه بيجهّز. لو ظهرت خانة تحقق كمّلها وبعدين ابعت تاني.': 'One moment — the security check is still loading. Complete it if it appears, then submit again.',
  'القاهرة، الجيزة وجميع المحافظات': 'Cairo, Giza and all governorates',
  'كلمنا واتساب': 'Message us on WhatsApp',
  'جاهز تطلب من': 'Ready to order from',
  'عروض جديدة كل أسبوع وتوصيل سريع لباب البيت — الدفع عند الاستلام.': 'New offers every week and fast doorstep delivery — cash on delivery.',
  'تصفح العروض الآن ←': 'Browse offers now →',
  'تحويل فوري وآمن': 'Instant, secure transfer',
  'ادفع من محفظتك': 'Pay from your wallet',
  'عاين طلبك الأول': 'Inspect your order first',
  'استبدال مجاني خلال 14 يوم': 'Free exchange within 14 days',
  'بدون أسئلة': 'No questions asked',
  'ادفع بالطريقة اللي تناسبك': 'Pay whichever way suits you',
  'منتجات مختارة بعناية، توصيل سريع لجميع المحافظات، ودفع عند الاستلام.': 'Carefully selected products, fast delivery to all governorates, and cash on delivery.',
  'tوصيل سريع لجميع المحافظات': 'Fast delivery to all governorates',
  'توصيل سريع لجميع المحافظات': 'Fast delivery to all governorates',
  'تسوق الصوتيات': 'Shop audio',
  'تسوق الدراجات': 'Shop bikes',
  'تسوق العبايات': 'Shop abayas',
  'تسوق السكيت': 'Shop skate',
  'تسوق الأدوات': 'Shop tools',
  'تسوق النظارات': 'Shop eyewear',
  'تسوق الساعات': 'Shop watches',
  'تسوق الإضاءة': 'Shop lighting',
  'تسوق الماكينات': 'Shop machines',
  'تسوق القهوة والماتشا': 'Shop coffee & matcha',
  'تسوق القهوة': 'Shop coffee',
  'تسوق الشاي': 'Shop tea',
  'اطلب السوشي': 'Order sushi',
  'اطلب الشاورما': 'Order shawarma',
  'تسوق الحلويات': 'Shop sweets',
  'اطلب العصائر': 'Order juices',
  'اطلب البرجر': 'Order burgers',
  'اطلب البيتزا': 'Order pizza',
  'تسوق المكملات': 'Shop supplements',
  'تسوق الباقات': 'Shop bouquets',
  'تسوق النباتات': 'Shop plants',
  'تسوق السنيكرز': 'Shop sneakers',
  'تسوق الأحذية': 'Shop shoes',
  'اكتشف العطور': 'Discover perfumes',
  'تسوق العطور': 'Shop perfumes',
  'تسوق الشنط': 'Shop bags',
  'تسوق أزياء الأطفال': 'Shop kids fashion',
  'تسوق الألعاب': 'Shop toys',
  'تسوق الجيمنج': 'Shop gaming',
  'تسوق السينما المنزلية': 'Shop home cinema',
  'تسوق الخلاطات': 'Shop faucets',
  'تسوق السيراميك': 'Shop ceramics',
  'تصفح الكتب': 'Browse books',
  'تسوق القرطاسية': 'Shop stationery',
  'تسوق أدوات الإبداع': 'Shop creative tools',
  'جديد': 'New',
  'وفّر': 'Save',
  'ابحث في المتجر...': 'Search the store...',
  'ابحث في المتجر': 'Search the store',
  'تمت الإضافة': 'Added',
  'إنستاباي −5%': 'InstaPay −5%',
  'خصم الدفع المسبق −5%: وفّرت': 'Prepayment discount −5%: you saved',
  'محاكاة طلب تجريبي ناجحة': 'Demo order placed successfully',
  'أضف منتجات من قسم «المنتجات» في لوحة التحكم.': 'Add products from the Products section in the control panel.',
  'صورة': 'Image',
  'تسوق': 'Shop',
  'أضف': 'Add',
  'للسلة': 'to cart',
  'سلة مشترياتك (': 'Your cart (',
  'طريقة الدفع:': 'Payment method:',
  'الشرقية': 'Sharqia',
  'أسيوط': 'Asyut',
  'لا يخص متجراً مفعّلاً بعد. تأكد من الاسم، أو اطلب متجرك من سكتش أوردر.':
    'does not belong to an active store yet. Check the name, or order your store from Sketch Order.',
  'اللينك': 'The link',
  'تم إرسال تفاصيل الفاتورة ومتابعة الشحن تلقائياً لخدمة عملاء المتجر عبر واتساب.':
    'Invoice details and shipping updates were sent automatically to the store customer service on WhatsApp.',
  '، والشحن مجاني للطلبات فوق': ', with free shipping on orders over',
  // eo.heroCollectionLabel values (studioData) — heroCtaLabelForTemplate
  // routes them through st() in EN; without these the English store
  // showed the Arabic CTA verbatim.
  'تصفح المطبوعات': 'Browse prints',
  'تصفح الأطقم': 'Browse sets',
  'تصفح المجموعة الشتوية': 'Browse the winter collection',
  'تشكيلة البيزك': 'Shop basics',
  'تسوق الأزياء': 'Shop fashion',
  'تسوق التشكيلة': 'Shop the collection',
  'تشكيلة الحلويات': 'Shop sweets',
  'تشكيلة المجوهرات': 'Shop jewellery',
  'تصفح الكتالوج': 'Browse the catalogue',
  'شوف الباقات': 'See the bouquets',
  'اطلب عرض سعر': 'Request a quote',
  'مشاريعنا': 'Our projects',
  'ابدأ مشروعك': 'Start your project',
  // Interactive demo chrome (templateCardComposition drawer/search/
  // newsletter/empty states) that bypassed st().
  'اشترك': 'Subscribe',
  'البريد الإلكتروني للنشرة — خصم 10%': 'Newsletter email — 10% off',
  'البريد الإلكتروني للنشرة': 'Newsletter email',
  'لا توجد منتجات مطابقة': 'No matching products',
  'جرّب تصنيفاً آخر أو امسح البحث.': 'Try another category or clear the search.',
  'عرض كل المنتجات': 'Show all products',
  // CodQuickOrder (1-step COD) chrome
  'تم استلام طلبك بنجاح': 'Your order was received successfully',
  'هنتواصل معاك للتأكيد، والدفع عند الاستلام':
    'We will contact you to confirm; payment is on delivery',
  'اطلب فوراً — الدفع عند الاستلام': 'Order now — cash on delivery',
  'قطعة واحدة': '1 piece',
  'قطعتين': '2 pieces',
  ' — الثالثة بنصف الثمن': ' — third at half price',
  ' + شحن مجاني': ' + free shipping',
  'الاسم الكامل': 'Full name',
  'ادخل اسمك بالكامل': 'Enter your full name',
  'العنوان بالتفصيل': 'Full address',
  'اسم الشارع، رقم المبنى، الشقة': 'Street name, building number, apartment',
  '— شحن مجاني': '— free shipping',
  'جاري إرسال الطلب...': 'Sending your order...',
  'شحن سريع خلال 24-48 ساعة • استبدال مجاني للمقاس':
    'Fast shipping in 24–48 hours • Free size exchange',
  'الثالثة بنصف الثمن': 'Third at half price',
  'مبني بـ': 'Built with',
  'الأسعار اتحدثت من آخر زيارة — الإجمالي المعروض هو السعر الحالي:':
    'Prices changed since your last visit — the total shown is the current price:',
  'المتجر متوقف مؤقتاً ومش بيستقبل طلبات دلوقتي':
    'This store is paused and is not taking orders right now',
  'تعذر إرسال الطلب — اتأكد من النت وحاول مرة أخرى':
    'Could not send the order — check your connection and try again',
  'فهمت': 'Got it',
  'لم يعد متاحاً واتشال من السلة': 'is no longer available and was removed from your cart',
  'مبني بمنصة سكتش أوردر — أنشئ متجرك الآن':
    'Built with Sketch Order — create your store now',
};

export type StoreTFunction = (arabicSource: string) => string;

/** Currency label for the store language: ج.م <-> EGP, anything else
 *  (merchant-set currency text) passes through untouched. */
export function storeCurrencyLabel(currency: string, lang: StoreLanguage): string {
  if (lang === 'en' && currency.trim() === 'ج.م') return 'EGP';
  if (lang === 'ar' && currency.trim() === 'EGP') return 'ج.م';
  return currency;
}

/** Localize the currency token inside an already-formatted price
 *  string (formatPrice props built from storeConfig.currency). */
export function localizeCurrencyText(text: string, lang: StoreLanguage): string {
  return lang === 'en' ? text.split('ج.م').join('EGP') : text;
}

/** st() for a known language, for components that own the config and
 *  render the provider around their children (TenantLiveStore). */
export function storeT(lang: StoreLanguage): StoreTFunction {
  return (arabicSource) =>
    lang === 'en' ? STORE_EN[arabicSource] ?? arabicSource : arabicSource;
}

interface StoreLanguageContextValue {
  lang: StoreLanguage;
  dir: 'rtl' | 'ltr';
  /** Translate a hardcoded-Arabic storefront string; ar = identity. */
  st: StoreTFunction;
}

const StoreLanguageContext = createContext<StoreLanguageContextValue | null>(null);

/**
 * Wrap a storefront root. `lang` comes from
 * resolveStoreLanguage(config) (Studio preview / live store) or a
 * local toggle state (demo route). Also nests the forced platform
 * LanguageProvider so t() strings follow the store language.
 */
export const StoreLanguageProvider: React.FC<{
  lang: StoreLanguage;
  children: React.ReactNode;
}> = ({ lang, children }) => {
  const st = useCallback<StoreTFunction>(
    (arabicSource) => (lang === 'en' ? STORE_EN[arabicSource] ?? arabicSource : arabicSource),
    [lang],
  );
  const value = useMemo<StoreLanguageContextValue>(
    () => ({ lang, dir: storeDir(lang), st }),
    [lang, st],
  );
  return (
    <StoreLanguageContext.Provider value={value}>
      <LanguageProvider forcedLang={lang}>{children}</LanguageProvider>
    </StoreLanguageContext.Provider>
  );
};

/** Default (no provider) = Arabic, identity st — existing surfaces unchanged. */
export function useStoreLanguage(): StoreLanguageContextValue {
  const ctx = useContext(StoreLanguageContext);
  if (ctx) return ctx;
  return { lang: 'ar', dir: 'rtl', st: (s) => s };
}

/** Bidi isolation for mixed-direction merchant text (brand/product names). */
export const Bdi: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => <bdi className={className}>{children}</bdi>;

/**
 * Single compact language pill (Module 3 mobile headers): one 28px
 * button labelled with the OTHER language (EN while Arabic, ع while
 * English) — tapping flips ar<->en. Replaces the dual segmented pill
 * inside storefront headers / preview bars, where عربي|English ate
 * ~110px of a 390px row and pushed brand/cart/menu into overflow.
 */
export const StoreLanguagePill: React.FC<{
  value: StoreLanguage;
  onChange?: (lang: StoreLanguage) => void;
  dark?: boolean;
  className?: string;
  style?: React.CSSProperties;
}> = ({ value, onChange, dark, className = '', style }) => {
  const next: StoreLanguage = value === 'ar' ? 'en' : 'ar';
  const cls = `flex h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-full border px-2 text-[11px] leading-none font-black whitespace-nowrap transition-colors ${
    dark
      ? 'border-white/25 bg-white/10 text-white hover:border-white/50'
      : 'border-black/15 bg-black/5 hover:border-black/35'
  } ${className}`;
  // No onChange (static cover / scaled desktop stage): decorative span,
  // never a dead button a visitor can tap with nothing happening.
  if (!onChange) {
    return (
      <span aria-hidden="true" data-store-language-pill={value} className={cls} style={style}>
        {next === 'en' ? 'EN' : 'ع'}
      </span>
    );
  }
  return (
    <button
      type="button"
      data-store-language-pill={value}
      aria-label={next === 'en' ? 'Switch to English' : 'التبديل إلى العربية'}
      onClick={() => onChange(next)}
      className={cls}
      style={style}
    >
      {next === 'en' ? 'EN' : 'ع'}
    </button>
  );
};

/**
 * Segmented عربي | English switcher. Used in the Studio settings panel
 * (writes config.storeLanguage) and on the demo route (local state).
 * Labels are intentionally NOT translated: each option names itself.
 */
export const StoreLanguageToggle: React.FC<{
  value: StoreLanguage;
  onChange: (lang: StoreLanguage) => void;
  dark?: boolean;
}> = ({ value, onChange, dark }) => (
  <div
    role="group"
    aria-label="Store language / لغة المتجر"
    data-store-language-toggle
    className={`inline-flex shrink-0 items-center rounded-full border-2 p-0.5 ${
      dark ? 'border-white/25 bg-white/10' : 'border-black/15 bg-black/5'
    }`}
  >
    {(
      [
        ['ar', 'عربي'],
        ['en', 'English'],
      ] as [StoreLanguage, string][]
    ).map(([code, label]) => (
      <button
        key={code}
        type="button"
        data-store-language-option={code}
        aria-pressed={value === code}
        onClick={() => onChange(code)}
        className={`rounded-full px-3 py-1 text-[11px] leading-none font-black whitespace-nowrap transition-colors ${
          value === code
            ? 'bg-[#D9722B] text-white'
            : dark
              ? 'text-white/80 hover:text-white'
              : 'text-black/70 hover:text-black'
        }`}
      >
        {label}
      </button>
    ))}
  </div>
);
