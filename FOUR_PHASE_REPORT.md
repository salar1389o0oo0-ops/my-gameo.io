# گزارش اجرای چهار فاز — CITY DRIVE Alpha 1.1

## فاز ۱ — چمن و متریال زمین
- چهار نقشه‌ی Grass001 (Color، Ambient Occlusion، Roughness و NormalGL) بارگذاری و روی زمین شهر اعمال شدند.
- UV دوم به هندسه‌ی زمین اضافه شد تا AO درست کار کند.
- متریال قبلی به‌عنوان fallback حفظ شد.

## فاز ۲ — درخت‌ها و پوشش گیاهی
- سه مدل درخت Kenney با InstancedMesh در ۲۵ بلوک شهر استفاده شدند.
- مدل‌های grass، bush و سه نوع گل در نقاط کاشت نزدیک درخت‌ها اضافه شدند.
- برای مدل‌هایی که بارگذاری نشوند، درخت procedural قدیمی نگه داشته شد.

## فاز ۳ — آسمان و نور
- HDRI ارسالی با RGBELoader به‌عنوان پس‌زمینه‌ی آسمان استفاده شد.
- نسخه‌ی PMREM از همان HDRI به scene.environment داده شد تا بازتاب محیطی روی متریال‌ها ظاهر شود.
- آسمان گرادیانی قبلی fallback باقی ماند.

## فاز ۴ — رابط و تحویل
- توکن‌های semantic در CSS با رویکرد طراحی Figma SDS اضافه شدند؛ React runtime وارد این پروژه‌ی Three.js نشده است.
- نسخه‌ی UI به Alpha 1.1 تغییر کرد، focus-visible و prefers-reduced-motion اضافه شدند.
- راهنمای انتشار GitHub Pages و مستند دارایی‌ها اضافه شدند.

## نتایج بررسی
- `node --check game.js`: موفق.
- اعتبارسنجی header و JSON داخلی ۸ مدل GLB طبیعت و مدل خودرو: موفق.
- بررسی وجود ۱۴ مسیر asset محلی: موفق.
- HTTP smoke test برای صفحه، JavaScript، یک مدل درخت، تکسچر چمن و HDRI: همگی HTTP 200.
- تست رندر کامل WebGL در محیط اجرایی این جلسه به‌دلیل مسدود شدن دسترسی مرورگر به localhost/راه‌اندازی GPU قابل تکمیل نبود؛ بنابراین صحت رندر نهایی روی دستگاه واقعی هنوز باید پس از push در مرورگر مقصد بررسی شود.

## وضعیت GitHub
فایل ZIP پروژه‌ی آپلودشده آدرس مخزن بازی یا مجوز نوشتن روی آن را مشخص نمی‌کرد؛ هیچ commit یا push راه دور انجام نشده است. پوشه حاضر نسخه‌ی کامل آماده‌ی جایگزینی در ریشه‌ی مخزن است.


## Hotfix 1.1.1
- Fixed `ReferenceError: chromeMat is not defined` by declaring the polished metal `MeshStandardMaterial` before the plaza ring is created.
- Bumped `game.js` and `styles.css` cache-busting query parameters to `1.1.1`.
- Verified JavaScript syntax with `node --check`.
