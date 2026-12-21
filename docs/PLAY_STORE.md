# Google Play readiness — فرسان الفجر
Status: source prepared; Android compilation, device testing, release signing, final listing, and console review remain gates. Do not claim publication or compliance approval before verification.

## Proposed package and build
Application ID: pk.fursanulfajr.app (confirm before first signed upload). Version 2.2.0, versionCode 1, min SDK 26 (Android 8), target and compile SDK 36. Android Gradle plugin 8.13.2 / Gradle 8.13 / JDK 17. Offline bundled app uses a trusted local HTTPS origin with Android WebViewAssetLoader. This is not a TWA and requires no Digital Asset Links. The website retains its original browser storage key; phone app storage is separate. Use JSON backup for migration. No account creation or login. No native code libraries are intentionally included; inspect final AAB for 16 KB compatibility.

Build with Android SDK 36 and Gradle 8.13: `gradle -p android :app:lintRelease :app:assembleDebug :app:bundleRelease`. The CI workflow builds a debug APK and **unsigned** release bundle. For upload, securely create/retain a unique upload key, store it outside the repository, set FURSAN_KEYSTORE (absolute path), FURSAN_STORE_PASSWORD, FURSAN_KEY_ALIAS, FURSAN_KEY_PASSWORD and run bundleRelease. Never commit keys or passwords; do not use other app keys without explicit decision. Verify signed AAB and enable Google Play App Signing.

## Listing (Urdu)
Name: فرسان الفجر
Short description: نماز، تلاوت، اذکار اور دیگر عبادات کا ذاتی و نجی ریکارڈ
Long description:
فرسان الفجر روزمرہ عبادات کی تنظیم اور ذاتی محاسبے کا معاون ہے۔ فرض نمازوں، وتر، سنن، تلاوت، اذکار اور روزوں کا ریکارڈ رکھیں۔ قضائے صلوات کا منصوبہ، وردِ قرآن، رمضان کی تیاری اور ذاتی اخلاقی اہداف مقرر کریں۔ ہفتہ وار، ماہانہ اور تاریخ وار جائزہ دیکھیں۔ بیشتر سہولیات انٹرنیٹ کے بغیر دستیاب ہیں۔ اوقاتِ نماز آن لائن معلوم کریں یا دستی طور پر درج کریں۔ ذاتی ریکارڈ اسی آلے میں محفوظ رہتا ہے اور JSON بیک اپ سے منتقل کیا جا سکتا ہے۔ یہ عبادات کی قبولیت یا روحانی مقام کا پیمانہ نہیں۔
Suggested category: Lifestyle (or Education if developer prefers). Free, no ads, no in-app purchases. Default language Urdu. Suggested initial audience 18+ (confirm intended audience before declaration; if minors are included, apply Families rules).
Privacy policy public URL (after deployment): https://broad-darkturquoise-giraffe-16.hostingersite.com/privacy.html
Support: verify real developer name and provide a private support email in Play Console; update privacy page with that email before submission. Public GitHub issue contact is temporary and must not receive personal data.
Graphics: 512x512 Play icon, 1024x500 feature graphic, minimum 2 genuine phone screenshots from tested APK; do not represent mockups as actual app screenshots.

## Data safety and App content — draft, verify against final binary/network
- No account creation; account deletion URL not applicable unless accounts are added. In-app all-record reset and Android clear app data available; exported files must be deleted separately.
- No ads / advertising ID; no financial features, health features, user-to-user messaging or user-generated public content. No restricted access; reviewers can open every feature without login.
- On-device worship records, notes, and export files are not transmitted to developer. Optional city/country, date and calculation settings are transmitted to AlAdhan for prayer times; ordinary IP/network metadata also visible. Do not declare blanket “no data collected.” Treat user-entered city as optional approximate location for app functionality if it identifies user location. Review whether third-party sharing or service-provider exception applies; do not assume ephemeral processing or no retention. HTTPS for network calls. Confirm hosted web access logs separately; verify actual SDK/traffic and provider policy before final form.
- Content rating questionnaire and target audience must be completed honestly by developer. No purchases. No exact alarm, location, microphone, storage or camera permissions. Internet only in the app manifest; inspect merged manifest.
- Testing: install debug APK on Android 8+ and Android 16, test system back, edge-to-edge, first launch offline, prayer entries and restart, optional AlAdhan API and manual entry, JSON export/import, CSV export, deletion, upgrade data retention, device rotation, accessibility and actual store screenshots.
- New personal Play developer accounts covered by Google testing policy: closed test with at least 12 opted-in testers continuously for 14 days, then apply for production access.

Official references: https://support.google.com/googleplay/android-developer/answer/11926878 ; https://support.google.com/googleplay/android-developer/answer/10787469 ; https://support.google.com/googleplay/android-developer/answer/14151465
