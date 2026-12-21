// BrandPreview EN parity (L1, Stage 3).
//
// BrandPreviewTriggerBar + GlobalBrandPreviewModal were hardcoded
// Arabic with a forced dir="rtl", so an English platform visitor got
// an Arabic sheet inside an LTR page. bt() follows the st() pattern
// (storeLanguage.tsx): keyed by the Arabic source string, identity
// in Arabic, English lookup when the platform language is en.
// Merchant/demo CONTENT is never translated: the visitor's own store
// name/products/categories, the custom-niche pill the analyzer named
// (pillAr/labelAr), and the niche seed categories/hero titles that
// become store copy inside templates. Niche/sub-style/tab LABELS are
// chrome and are translated at render via bt(label).
import { useCallback } from 'react';
import { useLanguage } from '../../i18n';

export const BP_EN: Record<string, string> = {
  // Trigger bar
  'جرّب بيانات متجرك على كل القوالب': 'Try your store data on every template',
  'متجرك': 'Your store',
  'تم إيقاف توحيد الصور — رجعت صور كل قالب الأصلية.':
    'Image matching off — every template is back to its original photos.',
  'تم تشغيل توحيد الصور حسب مجالك على كل القوالب.':
    'Image matching on — photos now follow your niche on every template.',
  'تم مسح بيانات متجرك، ورجعت القوالب لشكلها الأصلي.':
    'Your store data was cleared and the templates are back to their original look.',
  'متوقف مؤقتًا — القوالب بشكلها الأصلي': 'Paused — templates show their original look',
  'مُطبّق على {count} قالب ({filled} حقول)': 'Applied to {count} templates ({filled} fields)',
  ' (توحيد الصور متوقف)': ' (image matching off)',
  'هيتمسح {products} منتج و{images} صورة وكل البيانات؟':
    'Delete {products} products, {images} images and all the data?',
  'أيوه، مسح الكل': 'Yes, delete everything',
  'إلغاء': 'Cancel',
  'تعديل البيانات': 'Edit data',
  'تبديل المجال': 'Change niche',
  'إيقاف توحيد الصور': 'Turn off image matching',
  'تشغيل توحيد الصور': 'Turn on image matching',
  'تشغيل': 'Resume',
  'إيقاف مؤقت': 'Pause',
  'مسح الكل': 'Clear all',
  'تم تطبيق بيانات متجرك على الـ{count} قالب.':
    'Your store data was applied to all {count} templates.',
  // Niche / sub-style / tab labels (chrome; seed categories + hero
  // titles stay Arabic store copy — content, not chrome)
  'ملابس وأزياء': 'Fashion & clothing',
  'طعام ومشروبات': 'Food & drinks',
  'تجميل وعناية': 'Beauty & care',
  'عطور': 'Perfumes',
  'إلكترونيات': 'Electronics',
  'أحذية وشنط': 'Shoes & bags',
  'مجوهرات وإكسسوارات': 'Jewellery & accessories',
  'ساعات ونظارات': 'Watches & eyewear',
  'نباتات ومنزل': 'Plants & home',
  'صحة ولياقة': 'Health & fitness',
  'هدايا وهاند ميد': 'Gifts & handmade',
  'أطفال وألعاب': 'Kids & toys',
  'حيوانات أليفة': 'Pets',
  'كتب ومكتبة': 'Books & stationery',
  'منتجات رقمية': 'Digital products',
  'عناية بالسيارات': 'Car care',
  'متجر عام': 'General store',
  'ستريت وير': 'Streetwear',
  'كلاسيك': 'Classic',
  'عبايات وفساتين': 'Abayas & dresses',
  'مطعم': 'Restaurant',
  'قهوة وكافيه': 'Coffee & café',
  'عود شرقي': 'Oriental oud',
  'فريش فاخر': 'Fresh luxury',
  'جيمينج': 'Gaming',
  'تقنية بسيطة': 'Minimal tech',
  'سنيكرز': 'Sneakers',
  'جلد كلاسيك': 'Classic leather',
  'دهب فاخر': 'Luxury gold',
  'فضة بسيطة': 'Minimal silver',
  'سمارت': 'Smart',
  'نباتات هادية': 'Calm botanical',
  'ديكور منزل': 'Home decor',
  'عناية بالبشرة': 'Skincare',
  'مكياج وجلام': 'Makeup & glam',
  'أدب وروايات': 'Literature & novels',
  'تعليمي': 'Educational',
  'ألعاب أطفال': 'Kids toys',
  'ملابس أطفال': 'Kids fashion',
  'عناية بالأليفة': 'Pet care',
  'جيم وأداء': 'Gym & performance',
  'ملابس رياضية': 'Sportswear',
  'رياضي': 'Sporty',
  'حرف يدوية': 'Handmade crafts',
  'خدمات رقمية': 'Digital services',
  'كورسات': 'Courses',
  'عناية وتلميع': 'Care & detailing',
  'الهوية والبراند': 'Identity & brand',
  'الصور الأساسية': 'Main images',
  'المنتجات والتصنيفات': 'Products & categories',
  'التواصل والموقع': 'Contact & location',
  // Analyze / apply steps
  'قراءة وصف نشاطك (هو الأساس، قبل اختيار المجال)':
    'Reading your business description (it comes first, before niche selection)',
  'تحديد مجالك المخصص وتسميته': 'Defining and naming your custom niche',
  'تجهيز نصوص القوالب الخاصة العشرة': 'Preparing copy for the ten Special templates',
  'تجهيز نسخ عائلات القوالب والمنتجات': 'Preparing template-family variants and products',
  'تجهيز كلمات بحث الصور المناسبة لمجالك': 'Preparing image search terms for your niche',
  'حفظ بيانات متجرك': 'Saving your store data',
  'تطبيقها على كل القوالب': 'Applying it to every template',
  'تجهيز القوالب الخاصة وعائلات القوالب': 'Preparing Special templates and template families',
  'تجهيز صور مجالك المخصص': 'Preparing your custom-niche images',
  // Errors / statuses
  'البيانات اتغيّرت أو اتبدّل الحساب — راجع البيانات قبل التطبيق.':
    'The data changed or the account switched — review before applying.',
  'الصيغة دي مش مدعومة — ارفع صورة JPG أو PNG أو WebP أو AVIF. ملفات SVG وHTML ممنوعة.':
    'That format is not supported — upload a JPG, PNG, WebP or AVIF image. SVG and HTML files are not allowed.',
  'الصورة كبيرة أوي (أكتر من 10 ميجا). جرّب صورة أصغر.':
    'That image is too large (over 10 MB). Try a smaller one.',
  'معرفناش نرفع الصورة. جرّب تاني، ولو المشكلة فضلت جرّب صورة تانية.':
    'We could not upload the image. Try again, and if it persists try another image.',
  'معرفناش نرفع صورة المنتج. جرّب تاني.':
    'We could not upload the product image. Please try again.',
  'صور مجالك جاهزة من الكاش: {count} صورة هتتوزع على كل القوالب.':
    'Your niche images are ready from cache: {count} images will spread across every template.',
  'صور مجالك محفوظة: {count} صورة هتتوزع على كل القوالب.':
    'Your niche images are saved: {count} images will spread across every template.',
  'جارٍ تجهيز صور مجالك المخصص…': 'Preparing your custom-niche images…',
  'جهّزنا {count} صورة من بنك صور مجالك الموثّق، هتتوزع على كل القوالب.':
    'We prepared {count} images from your verified niche image bank; they will spread across every template.',
  'جهّزنا {count} صورة لمجالك المخصص{extra}، هتتوزع على كل القوالب.':
    'We prepared {count} images for your custom niche{extra}; they will spread across every template.',
  ' (منها {count} من بنك الصور الموثّق)': ' ({count} of them from the verified image bank)',
  'معرفناش نجيب صور مخصصة دلوقتي، فصور مجالك هتيجي من بنك الصور الموثّق — القوالب هتتكيّف عادي.':
    'We could not fetch custom images right now, so your niche images will come from the verified image bank — templates still adapt normally.',
  ' مجالك المخصص: «{label}»{note}': ' Your custom niche: “{label}”{note}',
  ' — وصفك تقدّم على اختيار المجال اليدوي.':
    ' — your description overrode the manual niche selection.',
  'تم تحليل نشاطك: {label}.{note} راجع البيانات واضغط تطبيق.':
    'Your business was analysed: {label}.{note} Review the data and press Apply.',
  'التحليل الذكي مش متاح دلوقتي، فطبّقنا وصفك محليًا: {label}.{note} تقدر تغيّر المجال يدويًا.':
    'Smart analysis is unavailable right now, so we applied your description locally: {label}.{note} You can change the niche manually.',
  'وصلت للحد الأقصى {count} منتج.': 'You reached the maximum of {count} products.',
  'منتج {n}': 'Product {n}',
  'أخدنا أول {count} صور بس — ده الحد الأقصى المتاح.':
    'We took only the first {count} images — that is the available maximum.',
  '{count} صورة معرفناش نرفعها — جرّب ترفعها لوحدها من صف المنتج.':
    '{count} images could not be uploaded — try uploading each from its product row.',
  'الحد الأقصى {count} تصنيفات.': 'Maximum {count} categories.',
  'التصنيف ده مضاف بالفعل.': 'That category is already added.',
  'الإيميل ده شكله مش مظبوط — راجعه وحاول تاني.':
    'That email does not look right — check it and try again.',
  'تم تطبيق بيانات متجرك على الـ{count} قالب. {media}':
    'Your store data was applied to all {count} templates. {media}',
  // Image slot chrome
  'صورة مقترحة حسب المجال': 'Suggested image for your niche',
  'دي صورة مقترحة حسب مجال نشاطك، مش من رفعك — ارفع صورتك أو أوقف الصور المقترحة.':
    'This is a suggested image for your niche, not your upload — upload your own or turn suggestions off.',
  'تغيير': 'Change',
  'إيقاف المقترحة': 'Turn off suggestion',
  'حذف': 'Delete',
  // Modal header / tabs
  'كل الحقول اختيارية — املأ اللي تحب تشوفه بس، والباقي يفضل زي ما هو في كل قالب من الـ{count} قالب.':
    'Every field is optional — fill only what you want to see; the rest stays as-is in each of the {count} templates.',
  'المعاينة متوقفة مؤقتًا دلوقتي — أول ما تضغط «تطبيق» هتشتغل وتظهر على القوالب.':
    'Preview is paused right now — press “Apply” and it will run and show on the templates.',
  'إغلاق': 'Close',
  'أقسام بيانات المتجر': 'Store data sections',
  'مجال نشاطك': 'Your business niche',
  'اخترت مجال {label} — الصور هتتوحد حسب مجالك على كل القوالب.':
    'You picked {label} — images will match your niche on every template.',
  'اخترت مجال {label} — وتوحيد الصور متوقف زي ما اخترت.':
    'You picked {label} — and image matching stays off, as you chose.',
  'الستايل الأقرب لنشاطك': 'The style closest to your business',
  'احكيلنا عن نشاطك في سطر': 'Tell us about your business in one line',
  'مثال: ببيع ملابس شبابي ستريت وير أونلاين':
    'e.g. I sell youth streetwear clothing online',
  'وصفك هو الأساس في التحليل — لو كتبت وصف مختلف عن المجال اللي اخترته، هنمشي ورا وصفك ونسمّي مجالك المخصص منه.':
    'Your description drives the analysis — if it differs from the niche you picked, we follow your description and name your custom niche from it.',
  'جارٍ تحليل نشاطك…': 'Analysing your business…',
  'تحليل نشاطي بالذكاء الاصطناعي وتكملة القوالب':
    'Analyse my business with AI and complete the templates',
  'خطوات تحليل النشاط': 'Business analysis steps',
  'هيتطبق على {count} قالب': 'Applies to {count} templates',
  '{count} قوالب خاصة': '{count} Special templates',
  '{count} نسخة عائلات': '{count} family variants',
  '{count} منتج': '{count} products',
  '{count} بحث صور لمجالك': '{count} image searches for your niche',
  'المقاسات والألوان {state}': 'Sizes & colours {state}',
  'شغالة': 'on',
  'متوقفة': 'off',
  ' (تلقائي)': ' (automatic)',
  ' (يدوي)': ' (manual)',
  ' ({count} صورة جاهزة للتوزيع على القوالب)':
    ' ({count} images ready to spread across the templates)',
  'المجال الحالي: {label}': 'Current niche: {label}',
  '، وتوحيد الصور شغال.': ', and image matching is on.',
  '، وتوحيد الصور متوقف.': ', and image matching is off.',
  'هل تريد تطبيق اللون المقترح؟': 'Apply the suggested colour?',
  'تطبيق اللون': 'Apply colour',
  'تجاهل': 'Dismiss',
  'توحيد صور كل القوالب حسب مجالي': 'Match every template’s images to my niche',
  'صور القوالب التجريبية هتتبدل بصور من نفس مجال نشاطك.':
    'Demo template photos will be replaced with photos from your business niche.',
  'استكمال العناوين والمنتجات الفاضية ذكياً': 'Smart-complete empty titles and products',
  'هنكمّل الحقول الفاضية بس، من غير ما نغيّر اللي كتبته. إيقافه بيمسح الاقتراحات اللي لسه ما عدّلتهاش.':
    'We only complete empty fields, without changing what you wrote. Turning it off removes suggestions you have not edited yet.',
  'المقاسات والألوان (المتغيرات)': 'Sizes & colours (variants)',
  ' الوضع الحالي: تلقائي.': ' Current mode: automatic.',
  ' الوضع الحالي: يدوي.': ' Current mode: manual.',
  'رجوع للوضع التلقائي للمقاسات والألوان': 'Back to automatic sizes & colours',
  // Identity tab
  'اسم المتجر': 'Store name',
  'مثال: نبتة': 'e.g. Nabta',
  'العنوان الرئيسي': 'Main headline',
  'مثال: ستايلك يبدأ من هنا': 'e.g. Your style starts here',
  'بيظهر في أول قسم في كل قالب بدل العنوان التجريبي.':
    'Shows in the first section of every template instead of the demo headline.',
  'وصف المتجر': 'Store description',
  'سطرين عن متجرك ومنتجاتك…': 'A line or two about your store and products…',
  'شعار المتجر (اللوجو)': 'Store logo',
  'يفضّل صورة مربعة بخلفية شفافة أو بيضاء.':
    'A square image with a transparent or white background works best.',
  'إظهار اسم المتجر جنب اللوجو': 'Show the store name next to the logo',
  'اقفلها لو اللوجو فيه اسم المتجر أصلاً — هيظهر اللوجو لوحده في الهيدر والفوتر وكل القوالب.':
    'Turn it off if your logo already contains the store name — the logo alone will show in the header, footer and every template.',
  'لون البراند الأساسي': 'Main brand colour',
  'الإبقاء على لون كل قالب الأصلي': 'Keep each template’s original colour',
  'لون مخصص لبراندي': 'A custom colour for my brand',
  'اختيار اللون {color}': 'Pick colour {color}',
  'لون آخر': 'Another colour',
  'اختيار لون مخصص': 'Pick a custom colour',
  'خط المتجر': 'Store font',
  'الإبقاء على خط كل قالب الأصلي': 'Keep each template’s original font',
  // Images tab
  'الصورة الرئيسية (الهيرو)': 'Main image (hero)',
  'أول صورة كبيرة في القالب. يفضّل صورة عريضة بجودة عالية.':
    'The first large image in the template. A wide, high-quality image works best.',
  'صورة ثانوية': 'Secondary image',
  'بتظهر في أقسام تانية من القالب زي «عن المتجر» أو العروض.':
    'Shows in other template sections, like “About the store” or offers.',
  'الصور بتتطبق فورًا على القوالب وانت بترفعها، و«استرجاع الأصلية» بيرجّع صورة كل قالب زي ما كانت.':
    'Images apply to the templates instantly as you upload them, and “Restore original” brings each template’s photo back as it was.',
  // Products tab
  'تصنيفات متجرك': 'Your store categories',
  'حذف تصنيف {category}': 'Delete category {category}',
  'اكتب تصنيف واضغط Enter': 'Type a category and press Enter',
  'إضافة تصنيف': 'Add category',
  'إضافة': 'Add',
  'دمج مع تصنيفات القالب': 'Merge with template categories',
  'تصنيفاتك هتتضاف جنب تصنيفات كل قالب.':
    'Your categories will sit next to each template’s categories.',
  'تصنيفاتك هتحل محل تصنيفات كل قالب بالكامل.':
    'Your categories will fully replace each template’s categories.',
  'منتجاتك تظهر إزاي في القوالب؟': 'How should your products appear in the templates?',
  'منتجاتي الأول، ومنتجات القالب التجريبية تكمّل الشكل':
    'My products first, demo template products complete the look',
  'منتجاتي بس، من غير منتجات القالب التجريبية':
    'Only my products, no demo template products',
  'صور منتجات دفعة واحدة': 'Product images in one batch',
  'اسحب عدة صور منتجات دفعة واحدة': 'Drop several product images at once',
  'اسحب من 3 لـ 6 صور مرة واحدة وهنعمل لكل صورة صف منتج — عدّل الاسم والسعر بعدها.':
    'Drop 3 to 6 images at once and we will make a product row for each — edit the name and price afterwards.',
  'منتجاتك': 'Your products',
  'صورة منتج {n}': 'Product {n} image',
  'اسحب أو اضغط': 'Drop or tap',
  'اسم المنتج {n}': 'Product {n} name',
  'السعر': 'Price',
  'سعر المنتج {n}': 'Product {n} price',
  'السعر قبل الخصم': 'Price before discount',
  'السعر قبل الخصم للمنتج {n}': 'Product {n} price before discount',
  'التصنيف': 'Category',
  'تصنيف المنتج {n}': 'Product {n} category',
  'وصف قصير (اختياري)': 'Short description (optional)',
  'وصف المنتج {n}': 'Product {n} description',
  'حذف المنتج {n}': 'Delete product {n}',
  'إضافة منتج': 'Add product',
  ' (وصلت للحد الأقصى {count})': ' (maximum {count} reached)',
  'القوالب هتعرض منتجاتك بس.': 'Templates will show only your products.',
  'منتجاتك هتظهر في أول القوالب، وباقي منتجات القالب التجريبية تكمل الشكل.':
    'Your products will appear first in the templates, and the demo products complete the look.',
  // Contact tab
  'رقم واتساب': 'WhatsApp number',
  'الرقم زي ما هيظهر:': 'The number as it will appear:',
  'الإيميل': 'Email',
  'شريط الإعلان': 'Announcement bar',
  'مثال: شحن مجاني داخل القاهرة هذا الأسبوع':
    'e.g. Free shipping inside Cairo this week',
  'العنوان / الموقع': 'Address / location',
  'مثال: مدينة نصر، القاهرة': 'e.g. Nasr City, Cairo',
  'مواعيد العمل': 'Working hours',
  'مثال: يوميًا من 10 صباحًا لـ 11 مساءً': 'e.g. Daily from 10 AM to 11 PM',
  'إنستجرام': 'Instagram',
  'اكتب اسم الحساب (@yourstore) أو رابط إنستجرام كامل.':
    'Enter the account name (@yourstore) or a full Instagram link.',
  'فيسبوك': 'Facebook',
  'اكتب اسم الصفحة أو رابط فيسبوك كامل.':
    'Enter the page name or a full Facebook link.',
  'تيك توك': 'TikTok',
  'اكتب اسم الحساب (@yourstore) أو رابط تيك توك كامل.':
    'Enter the account name (@yourstore) or a full TikTok link.',
  // Footer / apply
  '{count} عنصر مُدخل': '{count} items entered',
  'لسه مدخلتش أي بيانات': 'You have not entered any data yet',
  'خطوات التطبيق على القوالب': 'Steps for applying to the templates',
  ' ({count} قالب)': ' ({count} templates)',
  ' • {specials} قوالب خاصة • {variants} نسخة عائلات':
    ' • {specials} Special templates • {variants} family variants',
  'تطبيق على الـ{count} قالب الآن': 'Apply to all {count} templates now',
  // Variant-decision reasons (template-blueprints defaults; an AI
  // plan's free-text reasonAr is generated content, shown as-is)
  'أوقفتَ المقاسات والألوان يدويًا.': 'You turned sizes & colours off manually.',
  'فعّلتَ المقاسات والألوان يدويًا.': 'You turned sizes & colours on manually.',
  'نشاط ملابس — المقاسات والألوان مفعّلة تلقائيًا.':
    'Clothing business — sizes & colours are on automatically.',
  'نشاط أحذية — مقاسات EU مفعّلة تلقائيًا.':
    'Footwear business — EU sizes are on automatically.',
  'نشاطك مش ملابس — المقاسات والألوان متوقفة تلقائيًا، وتقدر تفعّلها يدويًا.':
    'Your business is not clothing — sizes & colours are off automatically; you can turn them on manually.',
  // Turnstile copy (utils/turnstile-loader constants, keyed verbatim)
  'استنى لحظة — التحقق الأمني لسه بيجهّز. لو ظهرت خانة تحقق كمّلها وبعدين ابعت تاني.':
    'One moment — the security check is still loading. Complete it if it appears, then submit again.',
  'تعذّر إتمام التحقق الأمني — اضغط «إعادة المحاولة» أو حدّث الصفحة للمتابعة':
    'The security check could not be completed — press “Retry” or refresh the page to continue.',
  'أدوات ذكية للصور وترشيح القوالب': 'Smart tools for images & template picks',
  'جاري تجهيز المساعد…': 'Preparing the assistant…',
};

export type BrandPreviewT = (
  arabicSource: string,
  vars?: Record<string, string | number | undefined>,
) => string;

/** bt() + sheet direction for the BrandPreview surfaces. */
export function useBrandPreviewT(): { bt: BrandPreviewT; lang: 'ar' | 'en'; dir: 'rtl' | 'ltr' } {
  const { lang } = useLanguage();
  const bt = useCallback<BrandPreviewT>(
    (arabicSource, vars) => {
      let value = lang === 'en' ? BP_EN[arabicSource] ?? arabicSource : arabicSource;
      if (vars) {
        for (const [name, v] of Object.entries(vars)) {
          value = value.split(`{${name}}`).join(v == null ? '' : String(v));
        }
      }
      return value;
    },
    [lang],
  );
  return { bt, lang, dir: lang === 'en' ? 'ltr' : 'rtl' };
}
