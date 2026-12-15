/*
 * CITY DRIVE boot controller — Alpha 1.2.2
 * Chooses one complete Three.js source, installs one import map, and starts
 * the module entry point. Any CDN/module failure activates the local Lite mode
 * instead of leaving a fatal error screen.
 */
(function () {
  'use strict';

  const VERSION = '1.2.2-repairshops1';
  const PROVIDERS = [
    { name: 'jsDelivr', base: 'https://cdn.jsdelivr.net/npm/three@0.169.0' },
    { name: 'unpkg', base: 'https://unpkg.com/three@0.169.0' },
    { name: 'GitHub Raw', base: 'https://raw.githubusercontent.com/mrdoob/three.js/r169' }
  ];
  const REQUIRED_MODULES = [
    '/build/three.module.js',
    '/examples/jsm/loaders/GLTFLoader.js',
    '/examples/jsm/loaders/RGBELoader.js',
    '/examples/jsm/utils/BufferGeometryUtils.js'
  ];
  const byId = (id) => document.getElementById(id);
  let fallbackStarted = false;

  function updateLoading(message) {
    const target = byId('loading-copy');
    if (target) target.textContent = message;
  }

  function showFatalError(message) {
    byId('loading')?.classList.add('done');
    byId('error-message')?.classList.remove('hidden');
    const details = byId('error-details');
    if (details) details.textContent = message;
  }

  function startLiteMode(reason) {
    if (fallbackStarted || window.__CITY_DRIVE_LITE_ACTIVE) return;
    fallbackStarted = true;
    window.CITY_DRIVE_BOOT_FAILURE = String(reason || '3D module loading failed');
    updateLoading('موتور سه‌بعدی در دسترس نیست؛ حالت سبک بازی در حال آماده‌سازی است...');

    const liteScript = document.createElement('script');
    liteScript.src = `offline-fallback.js?v=${VERSION}`;
    liteScript.async = true;
    liteScript.onerror = () => showFatalError(
      'فایل حالت سبک بازی (offline-fallback.js) پیدا نشد. همهٔ فایل‌های نسخهٔ 1.2.2 را در ریشهٔ مخزن GitHub جایگزین کن.'
    );
    document.body.appendChild(liteScript);
  }

  // Exported so game.js can use the same safe recovery path after a WebGL/runtime failure.
  window.CITY_DRIVE_START_FALLBACK = startLiteMode;

  async function checkUrl(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    try {
      let response = await fetch(url, {
        method: 'HEAD',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        signal: controller.signal
      });

      // Some mirrors/proxies reject HEAD. Try a tiny ranged GET before failing.
      if (!response.ok) {
        const headStatus = response.status;
        response = await fetch(url, {
          method: 'GET',
          headers: { Range: 'bytes=0-1023' },
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          signal: controller.signal
        });
        if (!response.ok) throw new Error(`HEAD ${headStatus}; GET HTTP ${response.status}`);
        try { await response.body?.cancel(); } catch (_) { /* no-op */ }
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async function chooseProvider() {
    const failures = [];
    for (const provider of PROVIDERS) {
      try {
        updateLoading(`در حال بررسی ${provider.name} و فایل‌های موتور سه‌بعدی...`);
        // Every Three.js file is checked on this same host and pinned release.
        await Promise.all(REQUIRED_MODULES.map((path) => checkUrl(provider.base + path)));
        return provider;
      } catch (error) {
        failures.push(`${provider.name}: ${error?.message || error}`);
      }
    }
    throw new Error('هیچ‌یک از سه منبع Three.js در دسترس نبودند. ' + failures.join(' | '));
  }

  async function start() {
    try {
      if (!HTMLScriptElement.supports || !HTMLScriptElement.supports('importmap')) {
        throw new Error('مرورگر از Import Maps پشتیبانی نمی‌کند. برای اجرای سه‌بعدی از Chrome، Edge یا Firefox جدید استفاده کن.');
      }

      const provider = await chooseProvider();
      const importMap = document.createElement('script');
      importMap.type = 'importmap';
      importMap.textContent = JSON.stringify({
        imports: {
          three: `${provider.base}/build/three.module.js`,
          'three/addons/': `${provider.base}/examples/jsm/`
        }
      });
      document.head.appendChild(importMap);

      window.CITY_DRIVE_THREE_BASE = provider.base;
      window.CITY_DRIVE_THREE_PROVIDER = provider.name;
      updateLoading(`موتور سه‌بعدی از ${provider.name} آماده شد؛ در حال بارگذاری شهر...`);

      const gameScript = document.createElement('script');
      gameScript.type = 'module';
      gameScript.src = `game.js?v=${VERSION}`;
      gameScript.onerror = () => startLiteMode(
        `ماژول‌های Three.js از ${provider.name} اجرا نشدند؛ به حالت سبک برگشتیم.`
      );
      document.body.appendChild(gameScript);
    } catch (error) {
      console.warn('CITY DRIVE 3D startup unavailable; starting Lite mode.', error);
      startLiteMode(error?.message || String(error));
    }
  }

  start();
})();
