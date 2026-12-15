/*
 * CITY DRIVE boot controller — Alpha 1.3.2 (3D-only)
 * Loads Three.js from one of the pinned providers. If WebGL/Three.js cannot
 * start, show a clear diagnostic; never replace the 3D game with a 2D game.
 */
(function () {
  'use strict';

  const VERSION = '1.3.2';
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

  function show3DError(message) {
    window.CITY_DRIVE_MODE = '3d-error';
    byId('loading')?.classList.add('done');
    byId('error-message')?.classList.remove('hidden');
    const title = byId('error-title');
    if (title) title.textContent = 'اجرای سه‌بعدی متوقف شد';
    const details = byId('error-details');
    if (details) {
      details.textContent = `${String(message || 'خطای نامشخص در راه‌اندازی سه‌بعدی')}\n\nبازی عمداً به حالت دوبعدی تبدیل نمی‌شود. اتصال اینترنت، دسترسی به CDN و فعال بودن Hardware Acceleration را بررسی کن و دوباره تلاش کن.`;
    }
  }

  // Shared diagnostic path for game.js runtime and WebGL errors. No 2D fallback exists.
  window.CITY_DRIVE_SHOW_3D_ERROR = show3DError;
  window.CITY_DRIVE_MODE = '3d-only';

  async function checkUrl(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    try {
      let response;
      try {
        response = await fetch(url, {
          method: 'HEAD', mode: 'cors', credentials: 'omit', cache: 'no-store', signal: controller.signal
        });
      } catch (headError) {
        // Retry with a ranged GET: some CDNs/proxies reject HEAD while allowing module GET.
        response = await fetch(url, {
          method: 'GET', headers: { Range: 'bytes=0-1023' }, mode: 'cors',
          credentials: 'omit', cache: 'no-store', signal: controller.signal
        });
      }
      if (!response.ok) {
        const headStatus = response.status;
        response = await fetch(url, {
          method: 'GET', headers: { Range: 'bytes=0-1023' }, mode: 'cors',
          credentials: 'omit', cache: 'no-store', signal: controller.signal
        });
        if (!response.ok) throw new Error(`HEAD ${headStatus}; GET HTTP ${response.status}`);
      }
      try { await response.body?.cancel(); } catch (_) { /* no-op */ }
    } finally {
      clearTimeout(timer);
    }
  }

  async function chooseProvider() {
    const failures = [];
    for (const provider of PROVIDERS) {
      try {
        const target = byId('loading-copy');
        if (target) target.textContent = `در حال بررسی ${provider.name} و فایل‌های موتور سه‌بعدی...`;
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
      const loadingCopy = byId('loading-copy');
      if (loadingCopy) loadingCopy.textContent = `موتور سه‌بعدی از ${provider.name} آماده شد؛ در حال بارگذاری شهر...`;

      const gameScript = document.createElement('script');
      gameScript.type = 'module';
      gameScript.src = `game.js?v=${VERSION}`;
      gameScript.onerror = () => show3DError(`فایل سه‌بعدی game.js یا یکی از ماژول‌های Three.js از ${provider.name} بارگذاری/اجرا نشد. آدرس CDN و فایل‌های پروژه را بررسی کن.`);
      document.body.appendChild(gameScript);
    } catch (error) {
      console.error('CITY DRIVE 3D startup failed:', error);
      show3DError(error?.message || String(error));
    }
  }

  window.addEventListener?.('error', (event) => {
    if (event?.error && !window.__CITY_DRIVE_GAME_READY) {
      console.error('CITY DRIVE startup error:', event.error);
    }
  });

  start();
})();
