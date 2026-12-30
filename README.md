# ذِهْنيوس | Dhihnius — عبقريتك في حركتك!

> **إنتاج أكاديمية العبقري Genius Academy**  
> لعبة تعليمية تفاعلية للحساب الذهني والحركة بالكاميرا (**2D & 3D**) بـ **7 لغات**، مبنية بمعمارية متعددة الصفحات سريعة التحميل ومناسبة للسبورة الذكية والحاسوب واللوحيات.

---

## 🎮 المزايا الرئيسية / Key Features

- **4 عمليات حسابية مترابطة (جداول 1–10):**
  - الضرب (`×`)، الجمع (`+`)، الطرح العكسي من جدول الجمع (`−` بدون أعداد سالبة)، القسمة العكسية من جدول الضرب (`÷` بدون باقٍ)، بالإضافة إلى الوضع الشامل المختلط.
- **وضعا لعب مزدوجان (2D & 3D):**
  - عرض ثلاثي الأبعاد عبر **Three.js** مع بديل ثنائي الأبعاد سلس وخفيف (**HTML5 Canvas**).
- **تحكم بالماوس/اللمس أو الكاميرا الحركية (MediaPipe Pose):**
  - بث كاميرا مستمر طوال جلسة المسابقة بدون تكرار طلب الإذن.
  - وضع المرآة الحقيقية (`dir="ltr"` لبطاقتي اليسار واليمين في جميع اللغات الـ 7).
  - معالجة محلية 100% على جهاز المستخدم — لا يتم رفع أو حفظ أي صورة أو فيديو.
- **مسابقات الصف (Classroom Mode):**
  - عدة تلاميذ، قوائم أقسام محفوظة، ترتيب تلقائي من الجولة الثانية، بوابة تحكم للمعلم، لوحة شرف، وتحليل لأصعب العمليات، وشهادة تفوّق قابلة للطباعة.
- **التدريب الفردي (Solo Mode):**
  - حسابات محلية متعددة، وضع التدريب الهادئ بدون مؤقت (`∞`)، مهام يومية، مراجعة ذكية للأخطاء، شارات إتقان، **صانع أفاتار 360°** (حيوانات + روبوتات)، و**متجر مكافآت يضم 80 عنصراً**.
- **نطق صوتي ذكي للعمليات (Google TTS + Web Speech fallback):**
  - يتزامن تلقائياً مع اللغة المختارة.
- **6 مظاهر للواجهة (UI Themes):**
  - Light (النهاري)، Dark (الليلي)، Ocean (المحيط)، Forest (الغابة)، Sunset (غروب الشمس)، Neon (النيون).

---

## 🌍 اللغات المدعومة (7 Languages)

تتم إدارة الترجمة عبر وحدة موحّدة `js/i18n.js` وتُحفظ في `localStorage` (`dhihnius_lang`):

| الكود | اللغة | الاتجاه | كود النطق الصوتي (TTS) |
| :--- | :--- | :---: | :---: |
| `ar` | العربية (الافتراضية) | RTL | `ar` |
| `en` | English | LTR | `en` |
| `fr` | Français | LTR | `fr` |
| `de` | Deutsch | LTR | `de` |
| `ja` | 日本語 | LTR | `ja` |
| `zh` | 中文 | LTR | `zh-CN` |
| `tr` | Türkçe | LTR | `tr` |

---

## 🏗️ معمارية الصفحات المنفصلة / Multi-Page Architecture

- **`index.html` (صفحة الدخول والترحيب):**
  - خفيفة وسريعة التحميل (لا تحمّل Three.js ولا MediaPipe Pose).
  - تحتوي على الشريط العلوي (شارة الأكاديمية، مبدّل المظهر، قائمة الـ 7 لغات)، بطاقة التعريف الزجاجية الداكنة، وبطاقة الدخول (سحابي جاهز لـ Firebase / محلي `localStorage` / بدء مسابقة صفّية مباشرة بدون تسجيل دخول).
  - تحفظ الجلسة النشطة في `dhihnius_session` وتنتقل بسلاسة إلى `game.html`.
- **`game.html` (تطبيق اللعبة الكامل):**
  - يقرأ `dhihnius_session` و`dhihnius_lang` والمظهر تلقائياً عند التحميل.
  - يعيد التوجيه تلقائياً إلى `index.html` عند فتحه مباشرة بدون جلسة نشطة.
  - يضم زر تسجيل الخروج / الصفحة الرئيسية (يمسح الجلسة فقط دون حذف الحسابات أو العملات المحلية).

---

## 🕹️ اختصارات التحكم / Controls

- **الماوس / اللمس:** انقر على البطاقة الصحيحة (أو استخدم المفاتيح `1`–`4`).
- **الكاميرا الحركية:** ارفع اليد اليسرى أو اليمنى أمام الكاميرا (أو استخدم `←` / `→`).
- **بوابة دور التلميذ:** اضغط `Space` لبدء الجولة بسرعة.
- **السبورة الذكية:** زر ملء الشاشة `⛶` في الشريط العلوي.

---

## 📁 بنية المشروع / Project Structure

```text
├── index.html          # Standalone Genius Academy Landing & Auth page
├── game.html           # Full Gameplay application (2D/3D, Camera, Shop, Studio)
├── landing.css         # Lightweight styles for index.html
├── style.css           # Full styles & 6 UI themes for game.html
├── js/
│   ├── i18n.js         # 7-language dictionary & TTS language sync
│   ├── auth.js         # Session manager, Firebase-ready cloud & local auth
│   ├── landing.js      # index.html UI controller
│   ├── audio.js        # Web Audio SFX & multi-language Google TTS engine
│   ├── avatarBuilder.js# 360° custom avatar presets & options
│   ├── shop.js         # 80-item rewards shop, profiles & daily missions
│   ├── renderer2d.js   # HTML5 Canvas 2D renderer
│   ├── renderer3d.js   # Three.js 3D renderer
│   ├── pose.js         # Persistent MediaPipe Pose camera tracker
│   ├── game.js         # 1–10 mental math fact-family engine
│   ├── classroom.js    # Classroom competition & saved rosters manager
│   └── main.js         # game.html UI orchestrator
├── .gitignore
└── README.md
```

---

## ☁️ تفعيل الحساب السحابي (اختياري)

الملف `js/auth.js` جاهز للربط مع **Firebase Authentication**:
1. استبدل القيم التوضيحية داخل `FIREBASE_CONFIG` بمفاتيح مشروعك على Firebase.
2. أضف سكربتات Firebase Compat SDK في `index.html` عند التفعيل.
3. دون أي إعداد إضافي، يعمل الوضع المحلي (`localStorage`) والمسابقة الصفّية مباشرة وبشكل كامل.

---

## © الحقوق / Credits

Produced by **Genius Academy — أكاديمية العبقري**.
