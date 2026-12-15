/* CITY DRIVE audio manager — lazy OGG playback with a small fixed audio pool. */
(function () {
  'use strict';
  if (window.CITY_DRIVE_AUDIO) return;

  const clips = {
    engineStart: { file: 'cars/sedan_start_01.ogg', volume: 0.30 },
    engineIdle: { file: 'cars/sedan_idle_01.ogg', volume: 0.14, loop: true },
    engineAccel: { file: 'cars/sedan_accelerate_01.ogg', volume: 0.20 },
    horn: { file: 'cars/car_horn_01.ogg', volume: 0.45 },
    tire: { file: 'cars/tire_screech_01.ogg', volume: 0.25 },
    gear: { file: 'cars/gear_shift_01.ogg', volume: 0.18 },
    crash: { file: 'cars/car_crash_01.ogg', volume: 0.34 },
    police: { file: 'trucks/police_siren_01.ogg', volume: 0.18, loop: true },
    city: { file: 'ambience/city_traffic_loop_01.ogg', volume: 0.12, loop: true },
    raceStart: { file: 'ui/race_start_01.ogg', volume: 0.22 },
    checkpoint: { file: 'ui/checkpoint_01.ogg', volume: 0.24 }
  };
  const loopNames = ['engineIdle', 'police', 'city'];
  const pool = Object.create(null);
  let enabled = false;
  let paused = true;
  let policeActive = false;
  let lastSync = 0;
  let lastRev = 0;
  let lastTire = 0;
  let lastCrash = 0;
  let gearLevel = 1;

  function getClip(name) {
    const spec = clips[name];
    if (!spec) return null;
    if (!pool[name]) {
      const audio = new Audio();
      audio.src = `./assets/audio/${spec.file}`;
      audio.preload = 'none';
      audio.loop = Boolean(spec.loop);
      audio.volume = spec.volume;
      audio.playsInline = true;
      pool[name] = audio;
    }
    return pool[name];
  }

  function safePlay(audio) {
    try {
      const result = audio.play();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (_) { /* Missing/unsupported audio must never interrupt the game. */ }
  }

  function play(name, playbackRate = 1) {
    if (!enabled) return;
    const spec = clips[name];
    const audio = getClip(name);
    if (!audio || !spec || spec.loop) return;
    try {
      audio.loop = false;
      audio.pause();
      audio.currentTime = 0;
      audio.playbackRate = Math.max(0.75, Math.min(1.35, playbackRate));
      audio.volume = spec.volume;
      safePlay(audio);
    } catch (_) { /* Best effort only. */ }
  }

  function startLoop(name) {
    if (!enabled || paused) return;
    const spec = clips[name];
    const audio = getClip(name);
    if (!audio || !spec || !spec.loop) return;
    audio.loop = true;
    audio.volume = spec.volume;
    if (audio.paused) safePlay(audio);
  }

  function stopLoop(name) {
    const audio = pool[name];
    if (!audio || !audio.loop) return;
    audio.pause();
    try { audio.currentTime = 0; } catch (_) { /* no-op */ }
  }

  function resumeGame(chaseIsActive = policeActive) {
    if (!enabled) return;
    paused = false;
    policeActive = Boolean(chaseIsActive);
    startLoop('city');
    startLoop('engineIdle');
    if (policeActive) startLoop('police');
    else stopLoop('police');
  }

  function pauseGame() {
    paused = true;
    loopNames.forEach(stopLoop);
  }

  function startGame() {
    enabled = true;
    paused = false;
    policeActive = false;
    play('raceStart');
    play('engineStart');
    startLoop('city');
    startLoop('engineIdle');
  }

  function setPoliceActive(active) {
    policeActive = Boolean(active);
    if (policeActive) startLoop('police');
    else stopLoop('police');
  }

  function horn() { play('horn'); }

  function crash() {
    const now = performance.now();
    if (now - lastCrash < 620) return;
    lastCrash = now;
    play('crash');
  }

  function repair() { play('checkpoint'); }

  function updateDriving(speedRatio, throttle, handbrake, speedKmh) {
    if (!enabled || paused) return;
    const now = performance.now();
    if (now - lastSync < 160) return;
    lastSync = now;

    const idle = pool.engineIdle;
    if (idle && !idle.paused) {
      idle.playbackRate = 0.94 + Math.max(0, Math.min(1, speedRatio)) * 0.36;
      idle.volume = 0.11 + Math.max(0, Math.min(1, speedRatio)) * 0.06;
    }

    if (throttle > 0.55 && speedKmh > 12 && now - lastRev > 2350) {
      lastRev = now;
      play('engineAccel', 0.92 + Math.max(0, Math.min(1, speedRatio)) * 0.28);
    }
    if (handbrake && speedKmh > 48 && now - lastTire > 1500) {
      lastTire = now;
      play('tire', 0.92 + Math.min(speedKmh / 220, 0.22));
    }

    const nextGear = 1 + [38, 76, 120, 166, 210].filter((limit) => speedKmh >= limit).length;
    if (nextGear > gearLevel && speedKmh > 25) play('gear', 0.92 + speedRatio * 0.18);
    gearLevel = nextGear;
    if (speedKmh < 8) gearLevel = 1;
  }

  window.CITY_DRIVE_AUDIO = {
    startGame,
    resumeGame,
    pauseGame,
    setPoliceActive,
    horn,
    crash,
    repair,
    play,
    updateDriving
  };
})();
