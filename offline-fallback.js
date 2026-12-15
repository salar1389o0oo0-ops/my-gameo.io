/*
 * CITY DRIVE Lite fallback — no external libraries or network required.
 * This is a deliberately small top-down driving mode used only when the
 * Three.js CDN/module/WebGL startup path is unavailable.
 */
(function () {
  'use strict';
  if (window.__CITY_DRIVE_LITE_ACTIVE) return;
  window.__CITY_DRIVE_LITE_ACTIVE = true;
  window.CITY_DRIVE_MODE = 'lite-2d';

  const $ = (id) => document.getElementById(id);
  const shell = $('game-shell');
  const originalCanvas = $('game-canvas');
  if (!shell) return;
  if (originalCanvas) originalCanvas.style.visibility = 'hidden';

  const canvas = document.createElement('canvas');
  canvas.id = 'offline-canvas';
  canvas.setAttribute('aria-label', 'حالت سبک رانندگی شهر');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;z-index:1;pointer-events:none;';
  shell.insertBefore(canvas, shell.firstChild);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    const loading = $('loading');
    loading?.classList.add('done');
    const error = $('error-message');
    error?.classList.remove('hidden');
    const detail = $('error-details');
    if (detail) detail.textContent = 'مرورگر امکان ساخت بوم دوبعدی را هم فراهم نکرد؛ لطفاً مرورگر را به‌روز کن.';
    return;
  }

  const startScreen = $('start-screen');
  const startDescription = startScreen?.querySelector('.start-description');
  if (startDescription) startDescription.textContent = 'به‌دلیل در دسترس نبودن سرویس موتور سه‌بعدی، حالت سبک شهر فعال شده است. می‌توانی رانندگی را ادامه بدهی و بعداً برای تلاش دوبارهٔ نسخهٔ سه‌بعدی اقدام کنی.';
  const startLead = startScreen?.querySelector('.start-lead');
  if (startLead) startLead.textContent = 'حالت سبک رانندگی فعال است.';
  const startButton = $('start-button');
  if (startButton) startButton.innerHTML = 'شروع رانندگی سبک <span>←</span>';
  const eyebrow = startScreen?.querySelector('.eyebrow');
  if (eyebrow) eyebrow.innerHTML = '<span class="eyebrow-dot"></span> CITY DRIVE · LITE MODE';
  const footnote = startScreen?.querySelector('.start-footnote');
  if (footnote) footnote.textContent = 'حالت سبک داخلی · بدون نیاز به CDN سه‌بعدی';
  const phaseStrip = startScreen?.querySelector('.phase-strip');
  if (phaseStrip) phaseStrip.innerHTML = '<span>رانندگی آزاد</span><span>شهر دوبعدی سبک</span><span>کنترل کیبورد و لمس</span><span>امکان تلاش مجدد برای 3D</span>';

  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'ghost-button';
  retry.textContent = 'تلاش دوباره برای نسخه سه‌بعدی';
  retry.style.maxWidth = '280px';
  retry.addEventListener('click', () => window.location.reload());
  startButton?.insertAdjacentElement('afterend', retry);
  const retryHud = document.createElement('button');
  retryHud.type = 'button';
  retryHud.className = 'icon-button';
  retryHud.textContent = '3D';
  retryHud.title = 'تلاش دوباره برای نسخه سه‌بعدی';
  retryHud.setAttribute('aria-label', 'تلاش دوباره برای نسخه سه‌بعدی');
  retryHud.addEventListener('click', () => window.location.reload());
  document.querySelector('.hud-top-right')?.appendChild(retryHud);
  const retryPause = retry.cloneNode(true);
  retryPause.addEventListener('click', () => window.location.reload());
  document.querySelector('.pause-card')?.appendChild(retryPause);

  const loading = $('loading');
  loading?.classList.add('done');
  $('error-message')?.classList.add('hidden');
  $('hud')?.classList.add('hidden');
  $('touch-controls')?.classList.add('hidden');

  const keys = Object.create(null);
  const touch = { left: false, right: false, forward: false, brake: false };
  const car = { x: -114, z: 15, angle: 0, speed: 0 };
  let paused = true;
  const gameAudio = window.CITY_DRIVE_AUDIO || null;
  let zoom = 1.0;
  let lastTime = 0;
  let toastTimer = 0;
  let width = 0, height = 0, dpr = 1;
  const roadCenters = [-480, -240, 0, 240, 480];
  const buildings = [];
  const trees = [];

  // Deterministic lightweight scenery; no textures or external models required.
  let seed = 75231;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (const bx of roadCenters) {
    for (const bz of roadCenters) {
      for (let i = 0; i < 3; i++) {
        const x = bx + (random() - 0.5) * 112;
        const z = bz + (random() - 0.5) * 112;
        const w = 22 + random() * 26;
        const h = 22 + random() * 26;
        buildings.push({ x, z, w, h, color: ['#7a8584', '#8c8172', '#667b80', '#777d88'][Math.floor(random() * 4)] });
      }
      for (let i = 0; i < 5; i++) {
        const side = i % 2 ? 1 : -1;
        trees.push({ x: bx + side * (64 + random() * 16), z: bz + (random() - 0.5) * 145, r: 4 + random() * 2 });
      }
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize, { passive: true });
  resize();

  function toast(message) {
    const el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
  }

  function rebind(id, handler) {
    const old = $(id);
    if (!old) return null;
    const fresh = old.cloneNode(true);
    old.replaceWith(fresh);
    fresh.addEventListener('click', handler);
    return fresh;
  }

  function setPaused(value) {
    paused = Boolean(value);
    $('pause-screen')?.classList.toggle('visible', paused && !startScreen?.classList.contains('visible'));
    $('hud')?.classList.toggle('hidden', paused || startScreen?.classList.contains('visible'));
    $('touch-controls')?.classList.toggle('hidden', paused || startScreen?.classList.contains('visible'));
    clearInputs();
    if (paused) gameAudio?.pauseGame();
    else gameAudio?.resumeGame(false);
  }

  function clearInputs() {
    Object.keys(keys).forEach((key) => { keys[key] = false; });
    Object.keys(touch).forEach((key) => { touch[key] = false; });
  }

  rebind('start-button', () => {
    startScreen?.classList.remove('visible');
    $('hud')?.classList.remove('hidden');
    if (window.matchMedia('(pointer: coarse)').matches) $('touch-controls')?.classList.remove('hidden');
    paused = false;
    lastTime = performance.now();
    gameAudio?.startGame();
    toast('با W A S D رانندگی کن · H برای بوق');
  });
  rebind('pause-button', () => setPaused(true));
  rebind('resume-button', () => setPaused(false));
  rebind('restart-button', () => {
    car.x = -114; car.z = 15; car.angle = 0; car.speed = 0;
    setPaused(false);
    toast('به نقطه شروع برگشتی');
  });
  rebind('camera-button', () => { zoom = zoom > 1 ? 0.82 : 1.18; toast('مقیاس دوربین تغییر کرد'); });

  window.addEventListener('keydown', (event) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    keys[event.code] = true;
    if (!event.repeat && event.code === 'Escape' && !startScreen?.classList.contains('visible')) setPaused(!paused);
    if (!event.repeat && event.code === 'KeyC') zoom = zoom > 1 ? 0.82 : 1.18;
    if (!event.repeat && event.code === 'KeyH') gameAudio?.horn();
    if (!event.repeat && event.code === 'KeyR') {
      car.x = -114; car.z = 15; car.angle = 0; car.speed = 0;
    }
  });
  window.addEventListener('keyup', (event) => { keys[event.code] = false; });
  window.addEventListener('blur', clearInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !paused && !startScreen?.classList.contains('visible')) setPaused(true);
    if (document.hidden) clearInputs();
  });

  $('touch-horn')?.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    gameAudio?.horn();
  });

  document.querySelectorAll('#touch-controls [data-control]').forEach((button) => {
    const control = button.getAttribute('data-control');
    const down = (event) => { event.preventDefault(); touch[control] = true; button.setPointerCapture?.(event.pointerId); };
    const up = (event) => { event.preventDefault(); touch[control] = false; };
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('lostpointercapture', up);
  });

  function drawWorld() {
    ctx.fillStyle = '#58744e';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.rotate(-car.angle);
    ctx.translate(-car.x, -car.z);

    // Green strips and grass flecks.
    ctx.fillStyle = '#617e55';
    for (let gx = -720; gx <= 720; gx += 80) {
      for (let gz = -720; gz <= 720; gz += 80) {
        ctx.globalAlpha = 0.18 + ((Math.abs(gx + gz) / 80) % 3) * 0.04;
        ctx.fillRect(gx, gz, 80, 80);
      }
    }
    ctx.globalAlpha = 1;

    // Sidewalk bands and asphalt grid.
    for (const p of roadCenters) {
      ctx.fillStyle = '#9b9c91';
      ctx.fillRect(p - 27, -760, 54, 1520);
      ctx.fillRect(-760, p - 27, 1520, 54);
      ctx.fillStyle = '#343b43';
      ctx.fillRect(p - 22, -760, 44, 1520);
      ctx.fillRect(-760, p - 22, 1520, 44);
      ctx.strokeStyle = 'rgba(230,220,190,.65)';
      ctx.lineWidth = 0.9;
      ctx.setLineDash([8, 11]);
      ctx.beginPath(); ctx.moveTo(p, -760); ctx.lineTo(p, 760); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-760, p); ctx.lineTo(760, p); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Low-rise blocks.
    for (const b of buildings) {
      ctx.fillStyle = 'rgba(0,0,0,.24)';
      ctx.fillRect(b.x - b.w / 2 + 5, b.z - b.h / 2 + 6, b.w, b.h);
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x - b.w / 2, b.z - b.h / 2, b.w, b.h);
      ctx.fillStyle = 'rgba(226,220,196,.38)';
      ctx.fillRect(b.x - b.w / 2 + 3, b.z - b.h / 2 + 3, b.w - 6, 3);
    }

    // Trees and planters.
    for (const t of trees) {
      ctx.fillStyle = 'rgba(0,0,0,.18)';
      ctx.beginPath(); ctx.ellipse(t.x + 2, t.z + 3, t.r * 1.2, t.r * 0.9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6f5039';
      ctx.fillRect(t.x - 1.2, t.z - 1.2, 2.4, 5);
      ctx.fillStyle = '#294f38';
      ctx.beginPath(); ctx.arc(t.x, t.z, t.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#477149';
      ctx.beginPath(); ctx.arc(t.x - t.r * .22, t.z - t.r * .24, t.r * .58, 0, Math.PI * 2); ctx.fill();
    }

    // Roundabout landmark.
    ctx.fillStyle = '#4d555b';
    ctx.beginPath(); ctx.arc(120, 120, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c4b38e'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(120, 120, 10, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#35563a';
    ctx.beginPath(); ctx.arc(120, 120, 4.5, 0, Math.PI * 2); ctx.fill();

    // Player car, facing toward the top of the world at angle 0.
    ctx.save();
    ctx.translate(car.x, car.z);
    ctx.rotate(car.angle);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(-5.4, -8.2, 11, 17);
    ctx.fillStyle = '#141a21';
    ctx.fillRect(-5.2, -6.5, 2.1, 4.0); ctx.fillRect(3.1, -6.5, 2.1, 4.0);
    ctx.fillRect(-5.2, 3.2, 2.1, 4.0); ctx.fillRect(3.1, 3.2, 2.1, 4.0);
    ctx.fillStyle = '#2c7198';
    ctx.beginPath(); ctx.roundRect(-4.3, -8, 8.6, 17, 2.2); ctx.fill();
    ctx.fillStyle = '#9ab8c5';
    ctx.beginPath(); ctx.roundRect(-3.1, -4.7, 6.2, 5.2, 1.4); ctx.fill();
    ctx.fillStyle = '#e6d9ba';
    ctx.fillRect(-3.2, -7.3, 1.5, 1); ctx.fillRect(1.7, -7.3, 1.5, 1);
    ctx.fillStyle = '#cc4e43';
    ctx.fillRect(-3.2, 7.1, 1.5, .8); ctx.fillRect(1.7, 7.1, 1.5, .8);
    ctx.restore();

    ctx.restore();
  }

  function drawMinimap() {
    const map = $('minimap');
    const mapCtx = map?.getContext('2d');
    if (!map || !mapCtx) return;
    const w = map.width, h = map.height;
    mapCtx.fillStyle = '#101a25'; mapCtx.fillRect(0, 0, w, h);
    const scale = w / 1520;
    mapCtx.strokeStyle = '#65727d'; mapCtx.lineWidth = 3;
    roadCenters.forEach((p) => {
      const x = w / 2 + p * scale, y = h / 2 + p * scale;
      mapCtx.beginPath(); mapCtx.moveTo(x, 0); mapCtx.lineTo(x, h); mapCtx.stroke();
      mapCtx.beginPath(); mapCtx.moveTo(0, y); mapCtx.lineTo(w, y); mapCtx.stroke();
    });
    mapCtx.fillStyle = '#f0d19b';
    const x = w / 2 + car.x * scale, y = h / 2 + car.z * scale;
    mapCtx.beginPath(); mapCtx.arc(x, y, 4, 0, Math.PI * 2); mapCtx.fill();
  }

  function update(dt) {
    const forward = keys.KeyW || keys.ArrowUp || touch.forward;
    const reverse = keys.KeyS || keys.ArrowDown || touch.brake;
    const left = keys.KeyA || keys.ArrowLeft || touch.left;
    const right = keys.KeyD || keys.ArrowRight || touch.right;
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    if (forward) car.speed += 27 * dt;
    else if (reverse) car.speed -= 34 * dt;
    else car.speed *= Math.exp(-1.5 * dt);
    car.speed = Math.max(-15, Math.min(58, car.speed));
    if (keys.Space) car.speed *= Math.exp(-3.4 * dt);
    const steerFactor = Math.min(Math.abs(car.speed) / 8, 1.15);
    car.angle += steer * steerFactor * Math.sign(car.speed || 1) * 1.45 * dt;
    car.x += Math.sin(car.angle) * car.speed * dt;
    car.z -= Math.cos(car.angle) * car.speed * dt;
    car.x = Math.max(-700, Math.min(700, car.x));
    car.z = Math.max(-700, Math.min(700, car.z));
    gameAudio?.updateDriving(Math.min(Math.abs(car.speed) / 58, 1), forward ? 1 : 0, Boolean(keys.Space), Math.abs(car.speed) * 3.6);
    const speed = $('speed-value');
    if (speed) speed.textContent = String(Math.round(Math.abs(car.speed) * 3.6)).padStart(3, '0');
  }

  function frame(time) {
    requestAnimationFrame(frame);
    const dt = Math.min(Math.max((time - (lastTime || time)) / 1000, 0), 0.04);
    lastTime = time;
    if (!paused) update(dt);
    drawWorld();
    drawMinimap();
  }
  document.title = 'CITY DRIVE — Lite Mode 1.2.2';
  const vehicleName = $('vehicle-name');
  if (vehicleName) vehicleName.textContent = 'LITE MODE';
  const statusPill = document.querySelector('.status-pill');
  if (statusPill) statusPill.innerHTML = '<span class="status-dot"></span> LITE ROAM';
  const chaseButton = $('chase-button');
  if (chaseButton) chaseButton.classList.add('hidden');
  const liteStartDescription = document.querySelector('.start-description');
  if (liteStartDescription) liteStartDescription.textContent = 'حالت سبک دوبعدی فعال است؛ برای نسخه سه‌بعدی به اتصال اینترنت نیاز داری.';
  toast('حالت سبک فعال شد؛ اینترنت برای موتور سه‌بعدی لازم است.');
  requestAnimationFrame(frame);
})();
