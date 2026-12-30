# تدقيق مِيزانك مقابل قائمة Google Play (15 نقطة) — 30 ديسمبر 2026

نطاق: كود المستودع turkik69/MIZANK عند b39d6bf + الصفحات الحية.
لا فتح حساب ولا دفع ولا إرسال. ✅ جاهز · ⚠️ يحتاج خطوة · ❌ ناقص

| # | النقطة | الحالة | الدليل |
|---|---|---|---|
| 1 | لا Lorem ipsum/نصوص وهمية | ✅ | مسح المستودع: لا lorem/ipsum/dummy |
| 2 | حساب مراجع تجريبي | ✅ | لا حسابات أصلًا؛ كل الميزات دون دخول، تحليل مجاني 10/يوم دون مفتاح. ملاحظات مراجع في STORE_LISTING.md |
| 3 | خصوصية داخل التطبيق + المتجر | ✅ | رابطا privacy/support في الإعدادات، وصفحتان حيتان HTTPS (turkik69.github.io/MIZANK) |
| 4 | مبررات الأذونات | ⚠️ | INTERNET/CAMERA/RECORD_AUDIO/POST_NOTIFICATIONS موثقة في STORE_LISTING.md والخصوصية؛ يُطلب كل إذن عند الميزة. تحقق على جهاز: صوت WebView + أذونات مدمجة من مكوّن التذكيرات (RECEIVE_BOOT_COMPLETED/SCHEDULE_EXACT_ALARM محتملة) |
| 5 | لقطات من داخل التطبيق | ⚠️ | لا لقطات Play في المستودع؛ أيقونة 512 جاهزة، رسم مميز 1024×500 ناقص. التقط 5 من الواجهة الحالية على Android |
| 6 | Target API 36+ | ✅ | variables.gradle: compile/target 36، min 24 |
| 7 | مكتبات محدثة (Capacitor) | ✅ | Capacitor 8.6.0، AGP 8.13.0، Gradle 8.14.3، AndroidX حديثة |
| 8 | صفحات ذاكرة 16KB | ✅ | لا مكتبات native (.so) في المشروع إطلاقًا؛ AGP 8.13 حديث |
| 9 | AAB بمفتاح رفع | ⚠️ | سير العمل النشط مكسور (Java 17، دون cap sync، خصائص توقيع/إصدار غير موصولة فالناتج غير موقّع)؛ النسخة المصححة في native/ci/ — يلزم نسخها فوق .github/workflows/ يدويًا (تطبيق Muse بلا صلاحية workflows، 403) ثم إنشاء upload keystore + أسرار GitHub + تشغيل signed=true |
| 10 | Data Safety مطابقة SDKs | ✅ | لا إعلانات/تحليلات/تتبع؛ Capacitor فقط. جدول كامل في STORE_LISTING.md (صحة/صور/رسائل→Gemini باختيار المستخدم، معرّف جهاز للعدّاد، باركود→Open Food Facts) |
| 11 | Content Rating + Health declaration | ⚠️ | إجابات جاهزة في STORE_LISTING.md؛ التعبئة داخل Play Console بعد فتح الحساب |
| 12 | اسم الحزمة | ✅ | com.turkik69.mizank (applicationId/namespace/capacitor.config) |
| 13 | اسم التطبيق ≤30 دون إيموجي | ✅ | «مِيزانك: تسجيل الوجبات والنشاط» = 30 حرفًا (كان 31 بالشرطة الطويلة، أُصلح). اسم الجهاز «ميزانك» |
| 14 | Play Billing للاشتراكات | ✅ | لا مشتريات/اشتراكات مدفوعة حاليًا؛ أي اشتراك مستقبلي عبر Play Billing حصرًا (موثق) |
| 15 | حذف الحساب داخل+خارج | ✅ | لا حسابات؛ حذف محلي كامل داخل التطبيق (الإعدادات) + صفحة خارجية delete-data.html مرتبطة من الخصوصية والدعم |
| — | 12 مختبرًا/14 يومًا | ⚠️ | لحساب شخصي جديد: اختبار مغلق 12 مختبرًا 14 يومًا متصلة قبل الإنتاج؛ خطوة تركي بعد فتح الحساب |

## إصلاحات هذا التدقيق
- delete-data.html جديدة + روابطها في privacy.html/support.html/STORE_LISTING.md.
- privacy.html: إفصاح الإدخال الصوتي ومعرّف الجهاز للعدّاد وحذفه، تاريخ محدث.
- STORE_LISTING.md: اسم 30 حرفًا، ملاحظات مراجع Play، مبررات أذونات،
  جدول Data Safety، تصنيفات، تنبيه Play Billing واللقطات.
- سير عمل الإصدار المصحح في native/ci/native-android-release.yml: Java 21 +
  Node/cap sync + توصيل التوقيع والإصدار (mizankKeystore*/mizankVersion*)؛
  build.gradle يقرأ الإصدار من الخصائص. النسخ فوق .github/workflows/ يدوي
  (403 workflows permission على تطبيق Muse).

## خطوات تركي المتبقية
1. حساب Google Play ($25 مرة واحدة) بهويته القانونية — لم يُفتح.
2. نسخ native/ci/native-android-release.yml فوق .github/workflows/ (أو منح
   صلاحية workflows)، إنشاء upload keystore + أسرار GitHub الأربعة
   (native/CI_SIGNING.md)، ثم تشغيل «Android release build» بـ signed=true.
3. لقطات Android حديثة (5) + رسم مميز 1024×500.
4. اختبار جهاز Android فعلي: كاميرا/باركود، صوت (احذف RECORD_AUDIO إن لم
   يعمل)، إشعارات، حذف البيانات؛ وفحص أذونات AAB المدمجة.
5. تعبئة Play Console من STORE_LISTING.md، ثم اختبار مغلق 12/14.
