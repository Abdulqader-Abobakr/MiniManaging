<p align="center">
  <img src="./assets/shumoukh-logo.png" alt="Shumoukh Logo" width="110" />
</p>

<h1 align="center">إدارة شموخ — SHUMOUKH Admin</h1>

<p align="center">
  <strong>Offline-First Arabic RTL Android Shop Management App</strong><br/>
  تطبيق أندرويد لإدارة العملاء والطلبات والمدفوعات والديون — يعمل 100% دون إنترنت
</p>

<p align="center">
  <a href="#english"><strong>English</strong></a>
  &nbsp;&bull;&nbsp;
  <a href="#arabic"><strong>العربية</strong></a>
</p>

---

<a id="english"></a>

## English

**SHUMOUKH Admin (إدارة شموخ)** is an offline-first Android application built with **React Native, Expo (SDK 58), TypeScript, and Expo SQLite**, designed for internal store-owner management of proxy-buying / personal-shopper orders, customers, multi-currency payments, and debts.

### Key Features

- **100% Offline-First Storage:** All store data lives locally in on-device SQLite (`WAL` mode with composite indexes) with zero external backend and `android.allowBackup: false`.
- **Independent Delivery & Payment Tracking:**
  - Strictly **2 delivery statuses** (`Not Delivered` and `Delivered`) — intentionally free of shipping/courier/parcel tracking complexity.
  - **4 automatically computed financial statuses** (`Unpaid`, `Partially Paid`, `Paid`, and `Credit Balance / Overpaid`).
  - Updating delivery never alters payments, and recording/editing/deleting payments never alters delivery status. Delivered orders with remaining balances appear in both **Completed Orders** and **Debts** simultaneously without duplication.
- **Multi-Currency Accounting (`YER` & `SAR`):**
  - Supports **Yemeni Rial (`YER`)** and **Saudi Riyal (`SAR`)** stored in integer minor units to prevent floating-point drift.
  - Currency is explicitly chosen per order, and dashboard/debt totals are grouped strictly per currency without mixing.
- **Streamlined Store Workflows:**
  - **5 main tabs:** Dashboard, Undelivered Orders, Completed Orders, Debts, and Customers.
  - Inline customer creation directly inside **New Order** (with 9-digit phone validation), plus full edit/archive/delete management.
  - Compact 3-field auto-advancing date input (`DD / MM / YYYY`).
- **Security & App Lock:**
  - 6-digit PIN hashed using native **SHA-256 + 256-bit random salt** stored inside Android Keystore via `Expo SecureStore` (never included in backups).
  - 5-attempt lockout protection, optional **Biometric Unlock**, configurable auto-lock timeout, app-switcher privacy shield, and a quick manual lock button in the Dashboard header.
- **Encrypted Local Backup & Restore:**
  - Export backups outside the app sandbox via **Android Storage Access Framework (SAF)** or system share sheet (survives uninstall).
  - Optional password encryption (**PBKDF2-SHA256 + AES-256-GCM**) with **SHA-256** integrity verification, pre-restore preview, automatic pre-restore safety snapshot, and atomic SQLite transaction restore with `PRAGMA foreign_key_check`.
- **Full Arabic RTL & Adaptive Theme:**
  - Bundled **Cairo** Arabic typography with full RTL support.
  - Calm stone-sage **Light Mode (default)** and eye-comfort charcoal **Dark Mode**, switchable with one tap from the Dashboard header.
- **Optimized Android APK & OTA Updates (`EAS Update`):**
  - Built with `expo-build-properties` targeting phone ABIs only (`arm64-v8a`, `armeabi-v7a`), R8 minification & resource shrinking, and unused GIF/WebP image decoders disabled.
  - Configured with `expo-updates` (`fallbackToCacheTimeout: 0`) so offline launches remain instant while JS/UI updates download silently in the background when online.

### Tech Stack

| Layer | Technology |
| :--- | :--- |
| Framework | React Native `0.88` + Expo SDK `58` + TypeScript |
| Navigation | React Navigation (Bottom Tabs + Native Stack) |
| Database | `expo-sqlite` (Local SQLite, Schema v3) |
| Security & Crypto | `expo-secure-store`, `expo-local-authentication`, `expo-crypto`, `@noble/ciphers`, `@noble/hashes` |
| Backups & Files | `expo-file-system`, `expo-document-picker`, `expo-sharing` |
| OTA Updates & Builds | `expo-updates` (`EAS Update`), `expo-build-properties`, EAS Build |
| Testing | Jest `30` + `ts-jest` + `sql.js` (unit, integration, backup, security & 5,400-row scale tests) |

### Development & Testing

```bash
# Install dependencies
npm install

# TypeScript strict typecheck
npm run typecheck

# Run all unit, integration, security, backup, and scale tests
npm test

# Start Expo dev server (preview in Expo Go on Android)
npm start
```

### Building Android APK & Pushing OTA Updates

```bash
# 1. Build an optimized standalone Android APK via EAS Cloud
eas build --platform android --profile apk

# 2. Push future JS/UI updates directly to installed APKs (no APK reinstall needed)
eas update --channel apk --platform android --message "Describe your update"
```

<details>
<summary>Optional: Local Android Release APK Build (requires JDK 17 & Android SDK)</summary>

```bash
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
# Output: android/app/build/outputs/apk/release/app-release.apk
```

</details>

**Version:** `1.0.0` &nbsp;|&nbsp; **Developed by:** Eng. Abdulqader Abobakr

---

<a id="arabic"></a>

<div dir="rtl">

## العربية

**إدارة شموخ (SHUMOUKH)** هو تطبيق أندرويد احترافي يعمل **100% دون إنترنت (Offline-First)**، مبني باستخدام **React Native وExpo (SDK 58) وTypeScript وExpo SQLite**، ومصمم لإدارة متجر طلبات ووساطة شراء داخلياً (العملاء، الطلبات، المدفوعات، الديون، وحالة التسليم).

### الميزات الأساسية

- **عمل كامل دون إنترنت (Offline-First):** تُخزَّن جميع بيانات المتجر محلياً داخل قاعدة بيانات SQLite على الجهاز (بوضع `WAL` مع فهارس مركّبة للأداء العالي) دون أي سيرفر خارجي، ومع تعطيل النسخ السحابي التلقائي (`allowBackup: false`).
- **فصل تام ومستقل بين حالة التسليم وحالة الدفع:**
  - حالتان فقط للتسليم: `لم يتم التسليم` و`تم التسليم` (بدون أي تعقيدات شحن أو تتبع طرود).
  - 4 حالات مالية تُحسب تلقائياً: `غير مدفوع`، `مدفوع جزئياً`، `مدفوع بالكامل`، و`رصيد دائن`.
  - تغيير حالة التسليم لا يؤثر على المدفوعات، وتسجيل أو تعديل أو حذف الدفعات لا يغيّر حالة التسليم. الطلب المسلّم الذي ما زال عليه متبقٍ يظهر في «الطلبات المنجزة» و«الديون» معاً دون تكرار.
- **حسابات دقيقة متعدّدة العملات (`YER` و`SAR`):**
  - دعم **الريال اليمني (`YER`)** و**الريال السعودي (`SAR`)** باستخدام أعداد صحيحة دقيقة (بدون أخطاء الكسور العشرية).
  - اختيار العملة إلزامي لكل طلب، وتُجمع الإجماليات والديون لكل عملة بشكل مستقل تماماً دون خلط.
- **سير عمل عملي وسريع:**
  - **5 تبويبات رئيسية:** الرئيسية (لوحة التحكم)، غير المسلمة، المنجزة، الديون، والعملاء.
  - إضافة العميل الجديد مباشرةً من داخل شاشة **تسجيل طلب جديد** (مع التحقق من رقم الهاتف حتى 9 أرقام)، وإدارة كاملة للتعديل والأرشفة والحذف.
  - حقل تاريخ مدمج من 3 خانات (اليوم / الشهر / السنة) ينتقل تلقائياً بين الخانات دون الحاجة لكتابة شرطات.
- **الأمان وقفل التطبيق:**
  - رمز PIN من 6 أرقام محمي ببصمة **SHA-256 + Salt عشوائي 256-bit** داخل Android Keystore عبر `Expo SecureStore` (لا يُصدَّر أبداً ضمن النسخ الاحتياطية).
  - حماية ضد المحاولات الخاطئة (قفل مؤقت بعد 5 محاولات)، دعم **البصمة (المصادقة الحيوية)**، قفل تلقائي قابل للضبط، شاشة حماية للخصوصية عند التبديل بين التطبيقات، وزر قفل يدوي سريع في لوحة التحكم.
- **النسخ الاحتياطي المشفّر والاستعادة الآمنة:**
  - حفظ النسخة الاحتياطية خارج مجلد التطبيق عبر منتقي مجلدات أندرويد (**SAF**) أو المشاركة، بحيث تبقى محفوظة حتى بعد حذف التطبيق.
  - تشفير اختياري بكلمة مرور (**PBKDF2-SHA256 + AES-256-GCM**) مع تحقق سلامة **SHA-256**، ومعاينة تفاصيل النسخة قبل الاستعادة، ولقطة أمان تلقائية، واستعادة ذرّية (Atomic Transaction) داخل SQLite مع فحص `PRAGMA foreign_key_check`.
- **واجهة عربية RTL كاملة ومظهر مريح للعين:**
  - خط **Cairo** العربي مدمج محلياً مع دعم كامل لاتجاه اليمين إلى اليسار (RTL).
  - **الوضع الفاتح** كوضع افتراضي مريح للعين + **الوضع الداكن**، مع أيقونة تبديل فوري للمظهر في أعلى لوحة التحكم.
- **بناء APK محسّن وتحديثات تلقائية (`EAS Update`):**
  - ضبط `expo-build-properties` لمعالجات الهواتف فقط (`arm64-v8a` و`armeabi-v7a`) مع تفعيل `R8` وتقليص الموارد وإزالة ديكودرات `GIF`/`WebP` غير المستخدمة.
  - تفعيل `expo-updates` بـ `fallbackToCacheTimeout: 0` ليفتح التطبيق فوراً بدون إنترنت، ويستلم التحديثات في الخلفية عند توفر الاتصال.

### التشغيل والاختبار

```bash
# تثبيت الحزم
npm install

# فحص TypeScript
npm run typecheck

# تشغيل جميع الاختبارات (المالية، قاعدة البيانات، الأمان، النسخ الاحتياطي، واختبار الأداء)
npm test

# تشغيل خادم التطوير للمعاينة عبر Expo Go
npm start
```

### بناء ملف APK وإرسال التحديثات التلقائية

```bash
# 1. بناء ملف Android APK محسّن وجاهز للتثبيت عبر EAS Cloud
eas build --platform android --profile apk

# 2. إرسال التعديلات البرمجية والواجهات مباشرة لكل الهواتف المثبّتة (بدون إعادة بناء APK)
eas update --channel apk --platform android --message "وصف التعديل"
```

**الإصدار:** `1.0.0` &nbsp;|&nbsp; **تطوير:** م. عبدالقادر أبوبكر (`Eng. Abdulqader Abobakr`)

</div>
