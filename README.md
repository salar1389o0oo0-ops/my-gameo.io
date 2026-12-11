# CITY DRIVE — Open World Alpha 0.5.1

یک پروتوتایپ سه‌بعدی قابل‌بازی برای مرورگر؛ شامل یک محدوده‌ی شهری رویه‌ای، کوپه اسپرت سه‌بعدی واردشده از فایل GLB، دوربین تعقیبی پیش‌فرض به‌همراه نمای اول‌شخص و سینمایی، بافت‌های خیابان، نور و سایه، نقشه‌ی کوچک و کنترل لمسی.

> این نسخه، نقطه‌ی شروع فنی پروژه است و از نظر وسعت، جزئیات، فیزیک و محتوای بازی با GTA V قابل‌مقایسه نیست. محیط و مدل ماشین در این نسخه با هندسه‌های ساده‌ی سه‌بعدی ساخته شده‌اند؛ برای رسیدن به کیفیت سینمایی باید در نسخه‌های بعدی مدل‌ها، تکسچرها، صدا، انیمیشن و سیستم‌های بازی توسعه پیدا کنند.

## اجرای سریع

1. فایل ZIP را استخراج کن.
2. تمام محتویات پوشه را در ریشه‌ی مخزن GitHub قرار بده؛ یعنی `index.html` مستقیماً در ریشه‌ی مخزن باشد.
3. در GitHub وارد **Settings → Pages** شو.
4. در بخش **Build and deployment**، گزینه‌ی **Deploy from a branch** را انتخاب کن.
5. شاخه‌ی `main` و پوشه‌ی `/(root)` را انتخاب و ذخیره کن.
6. پس از پایان انتشار، آدرس GitHub Pages مخزن را باز کن.

این پروژه فرایند build ندارد و به Node.js یا نصب پکیج نیاز ندارد. موتور Three.js و GLTFLoader از طریق import map و CDN jsDelivr بارگیری می‌شوند؛ بنابراین مرورگر برای بارگذاری اولیه به اینترنت و دسترسی به jsDelivr نیاز دارد.

## خودرو

- **کوپه اسپرت ۲۰۰۰:** مدل سه‌بعدی `assets/2000s-sport-compact-car.glb`؛ جهت ظاهری آن با جهت حرکت، فرمان و دوربین هماهنگ شده است.

## کنترل‌ها

| کلید | عملکرد |
|---|---|
| `W` یا `↑` | گاز |
| `S` یا `↓` | دنده عقب / کاهش سرعت |
| `A` یا `←` | چرخش به چپ |
| `D` یا `→` | چرخش به راست |
| `Space` | ترمز دستی |
| `C` | تغییر زاویه دوربین |
| `R` | بازگشت ماشین به نقطه‌ی شروع |
| `Esc` | توقف / ادامه بازی |

در موبایل از دکمه‌های روی صفحه استفاده کن.

## ساختار فایل‌ها

- `index.html` — صفحه‌ی بازی و رابط کاربری
- `styles.css` — طراحی رابط کاربری واکنش‌گرا
- `game.js` — صحنه‌ی سه‌بعدی، شهر، ماشین و منطق رانندگی
- `favicon.svg` — آیکون پروژه

## نکات فنی

- Renderer: WebGL 2 با Three.js 0.169.0 (بارگیری یکپارچه Three.js و GLTFLoader از jsDelivr)
- نورپردازی: Hemisphere Light و Directional Light
- سایه‌ها: Shadow Maps با PCF Soft Shadows و نقشه سایه با وضوح بالاتر
- رنگ: ACES Filmic Tone Mapping
- محیط: شهر رویه‌ای با ساختمان‌ها، پنجره‌ها، بافت دانه‌دار آسفالت و بتن، خط‌کشی عابر، خیابان‌ها، چراغ‌ها و درخت‌ها
- پلتفرم انتشار: GitHub Pages یا هر هاست Static دیگر

برای عملکرد بهتر از مرورگر به‌روز و کارت گرافیک با پشتیبانی WebGL استفاده کن. روی سیستم‌های ضعیف ممکن است لازم باشد کیفیت سایه یا وضوح رندر در `game.js` کاهش داده شود.


## ارتقای گرافیکی Alpha 0.3

- در نسخه‌ی 0.3 وضوح رندر دسکتاپ تا سقف 2 برابر تراکم پیکسلی نمایشگر و موبایل تا 1.5 برابر تنظیم شده بود.
- پنل‌های اصلی بدنه‌ی دو خودرو با لبه‌های نرم‌تر ساخته شده‌اند تا بازتاب نور طبیعی‌تر باشد.
- برای چرخ‌ها آج، رینگ چندپره، دیسک ترمز و کالیپر اضافه شده است.
- جزئیات چراغ، جلوپنجره، درها، دستگیره‌ها، آینه‌ها و اگزوز تکمیل شده‌اند.
- منطق رانندگی، کنترل‌ها، نقشه و چیدمان شهر عمداً تغییر نکرده‌اند.

## نکته‌ی مهم درباره‌ی واقع‌گرایی

این ارتقا جزئیات مدل‌های رویه‌ای فعلی را بهتر می‌کند؛ برای رسیدن به ظاهر کاملاً واقعیِ خودروهای اسکن‌شده، در مرحله‌ی بعد باید مدل‌های سه‌بعدی حرفه‌ای با تکسچرهای PBR جایگزین شوند.

## رفع خطای بارگذاری در Alpha 0.3

در نسخه‌ی قبلی آرایه‌ی محدوده‌های ساختمان برای سیستم برخورد پیش از استفاده ساخته نشده بود و ساخت شهر در همان شروع متوقف می‌شد. این مورد در نسخه‌ی 0.3 اصلاح شده است. اکنون پشتیبانی WebGL 2 جداگانه بررسی می‌شود و متن خطای واقعی به کاربر نشان داده می‌شود.


## Alpha 0.4 — vehicle replacement
- Replaced the two procedural selectable cars with the supplied `assets/2000s-sport-compact-car.glb` model.
- Added first-person, chase and cinematic cameras; the current default is chase view.
- Updated vehicle physics tuning and removed the old car-selection UI.
- Run through a local web server (not by opening `index.html` directly), because ES modules and GLB loading require HTTP. Three.js and its GLTFLoader are loaded from jsDelivr; the browser needs internet access.


Hotfix 0.4.1: defines the shared chrome material used by the roundabout ring.


## Hotfix 0.4.2 — vehicle orientation
- Corrected the supplied GLB's forward direction: its front bumper/headlights face local +Z, while the driving simulation and cameras use local -Z as forward. The centered vehicle model is now rotated 180 degrees around Y, without changing driving direction or camera logic.
- Updated asset cache-busting version to 0.4.2 so GitHub Pages clients load the corrected JavaScript.


## Alpha 0.5.1 — handling, camera and visual polish

* Fixed steering direction: A/Left steers left and D/Right steers right.
* Added reverse control to touch devices; S/Down now brakes to zero before engaging reverse.
* Separated the touch service brake from the Space handbrake and tuned acceleration, braking, reverse speed and high-speed steering.
* Chase camera is now the default; C cycles chase, cinematic and first-person views.
* Added basic collision bounds for tree trunks, street-lamp poles and bollards as well as buildings.
* Upgraded the existing GLB material to clear-coated PBR while preserving its source maps; added subtle front/rear LED accents and an environment reflection map.
* Added six ambient AI traffic cars on parallel lanes, basic player/traffic collision response, a synthesized engine tone and a short impact sound.
* Updated mobile/desktop pixel-ratio and shadow-map caps to reduce GPU load, and auto-pauses when the tab loses visibility.

### Known model limitation

The supplied GLB is a single node, one mesh and one primitive. Its wheels cannot be independently animated or steered without editing/replacing the source geometry. The original model is preserved in this version; the new LED details and PBR material improve its presentation without pretending the fused wheels are animated.


## Hotfix 0.5.1 — GLB material compatibility

* Fixed startup crash `Cannot read properties of undefined (reading 'x')` caused by copying a GLTFLoader-created standard PBR material into `MeshPhysicalMaterial`. The physical material copy expects physical-only vector properties that standard source materials do not provide.
* The original GLB material class and textures are now retained via `source.clone()`, with safe roughness, metalness, and environment-reflection tuning.
* Added a guard and a Persian error message if the GLB loads without a scene.
* Added defensive checks when tinting traffic-car material colors.
