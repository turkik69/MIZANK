# بناء مِيزانك وتوقيعه عبر GitHub Actions

بيئة التطوير لينكس بلا macOS/Xcode، لذلك البناء يتم على مشغّلات GitHub:
iOS على `macos-26` (Xcode) وAndroid على Ubuntu. لا حاجة لجهاز Mac عندك للبناء نفسه.

## البناء غير الموقّع (إثبات أن المشروع يبنى)
- iOS: workflow ‏`native-ios.yml` يعمل تلقائيًا عند تغيير ملفات التطبيق/المشروع، أو يدويًا من تبويب Actions مع إبقاء خيار signed مطفأ. يبني نسخة محاكي دون توقيع ويرفعها مع سجل البناء كـ artifact.
- Android: ‏`native-android.yml` يبني debug، و`native-android-release.yml` يدويًا يبني AAB إصدار غير موقّع إن لم تُفعّل signed.

هذه النسخ للإثبات والاختبار فقط، لا تُرفع للمتاجر.

## IPA موقّع لمتجر Apple — الخطوة الوحيدة عليك
تحتاج حساب **Apple Developer** مدفوعًا (99 دولارًا سنويًا). بعده:
1. في Apple Developer: أنشئ App ID بالمعرف `com.turkik69.mizank`.
2. أنشئ شهادة **Apple Distribution** وصدّرها ملف `.p12` مع كلمة مرور.
3. أنشئ ملف توفير **App Store** مرتبطًا بالمعرف والشهادة ونزّله `.mobileprovision`.
4. في GitHub: ‏Settings ← Secrets and variables ← Actions، أضف:
   - `IOS_CERTIFICATE_P12_BASE64`: ناتج `base64 -i cert.p12`
   - `IOS_CERTIFICATE_PASSWORD`: كلمة مرور الـ p12
   - `IOS_PROVISIONING_PROFILE_BASE64`: ناتج `base64 -i profile.mobileprovision`
   - `IOS_TEAM_ID`: معرّف فريقك من عضوية Apple Developer
5. شغّل workflow ‏`iOS native build` يدويًا وفعّل خيار signed. إن غاب سرّ يتوقف برسالة واضحة بأسماء النواقص. الناتج IPA موقّع كـ artifact جاهز للرفع إلى App Store Connect / TestFlight.

لا تضع الشهادات أو كلمات المرور في الكود أو المحادثة أبدًا؛ مكانها GitHub Secrets فقط.

## AAB موقّع لمتجر Google Play
1. أنشئ مفتاح رفع (upload keystore) بأداة `keytool` واحفظه وكلمات مروره في مكان آمن؛ فقدانه يعقّد التحديثات.
2. أضف في GitHub Secrets:
   - `ANDROID_KEYSTORE_BASE64`: ناتج `base64 -i release.keystore`
   - `ANDROID_KEYSTORE_PASSWORD` و`ANDROID_KEY_ALIAS` و`ANDROID_KEY_PASSWORD`
3. شغّل workflow ‏`Android release build` يدويًا وفعّل signed. الناتج AAB موقّع كـ artifact.
