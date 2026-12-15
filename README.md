# CITY DRIVE Alpha 1.2.1

نسخهٔ اصلاحی گاراژ و بهبود بصری خیابان/اتوبان.

## رفع مشکل خودروهای نامرئی
در Alpha 1.2.0 گروه ریشهٔ خودروی بازیکن به صحنهٔ Three.js اضافه نشده بود. اکنون `scene.add(car)` انجام می‌شود؛ گروه و GLB انتخاب‌شده visible می‌مانند و ماتریس جهانی پس از اتصال به‌روزرسانی می‌شود. تست رگرسیون اختصاصی این مشکل را بررسی می‌کند.

## بهبودهای بصری
- پیاده‌روهای بتنی و درزهای ماژولار در خیابان‌ها.
- فلش‌های جهت حرکت در ورودی تقاطع‌ها.
- بافت آسفالت اتوبان و رمپ‌ها، بازتاب‌دهندهٔ گاردریل، rumble strip و چراغ‌های مسیر.

## بخش‌های محافظت‌شده
کد پلیس، تعقیب، مسیر رقیب مسابقه و به‌روزرسانی NPC/مسابقه با Alpha 1.2.0 هش شده و بدون تغییر مانده است. اتوبوس همچنان فقط NPC است.

## نصب
تمام محتویات ZIP را در ریشهٔ مخزن GitHub Pages قرار بده؛ پوشهٔ ZIP را به‌صورت تو در تو قرار نده.

## دارایی‌های مهم
- `assets/player-cars/` — خودروهای قابل انتخاب و اتوبوس NPC.
- `assets/kenney/roads/` — قطعات جاده و وسایل راه.
- `assets/kenney/cars/` — ناوگان NPC.

## تست‌ها
```bash
node tools/test_bootstrap.js
node tools/test_lite_fallback.js
node tools/test_city_layout.js
node tools/test_city_expansion.js
node tools/test_player_garage.js
node tools/test_garage_visibility.js
node tools/test_locked_systems.js
python tools/verify_build.py
```

رندر نهایی WebGL و FPS روی دستگاه مقصد در این محیط تأیید نشده است.
