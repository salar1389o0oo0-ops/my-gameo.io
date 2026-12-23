/* CITY DRIVE audio manager — balanced levels, soft fades and a protected master bus. */
(function () {
  'use strict';
  if (window.CITY_DRIVE_AUDIO) return;

  // Deliberately conservative levels: the engine stays in front without masking
  // the road ambience, while one-shot effects cannot dominate the mix.
  const clips = {
    engineStart: { file: 'cars/sedan_start_01.ogg', volume: 0.15 },
    engineIdle: { file: 'cars/sedan_idle_01.ogg', volume: 0.115, loop: true },
    horn: { file: 'cars/car_horn_01.ogg', volume: 0.20 },
    tire: { file: 'cars/tire_screech_01.ogg', volume: 0.075 },
    gear: { file: 'cars/gear_shift_01.ogg', volume: 0.065 },
    crash: { file: 'cars/car_crash_01.ogg', volume: 0.18 },
    city: { file: 'ambience/city_traffic_loop_01.ogg', volume: 0.018, loop: true },
    raceStart: { file: 'ui/race_start_01.ogg', volume: 0.055 },
    checkpoint: { file: 'ui/checkpoint_01.ogg', volume: 0.095 },
    policeSiren: { file: 'trucks/police_siren_01.ogg', volume: 0.22, loop: true }
  };
  const loopNames = ['engineIdle', 'city', 'policeSiren'];
  const pool = Object.create(null);
  const clipGains = Object.create(null);
  const loopStopTimers = Object.create(null);
  let enabled = false;
  let paused = true;
  let policeActive = false;
  let lastSync = 0;
  let lastTire = 0;
  let wasDrifting = false;
  let lastCrash = 0;
  let lastHorn = 0;
  let lastGearSound = 0;
  let gearLevel = 1;
  let smoothedRpm = 0.92;
  let smoothedEngineVolume = 0.105;
  let audioContext = null;
  let compressor = null;
  let masterGain = null;
  let masterVolume = 0.86;
  let lastPoliceMixUpdate = 0;
  let engineStartFallback = null;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function ensureAudioGraph() {
    if (audioContext) {
      if (audioContext.state === 'suspended') {
        try { audioContext.resume(); } catch (_) { /* Browser may resume on the next gesture. */ }
      }
      return true;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      audioContext = new AudioCtx();
      compressor = audioContext.createDynamicsCompressor();
      compressor.threshold.value = -22;
      compressor.knee.value = 18;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.24;

      masterGain = audioContext.createGain();
      masterGain.gain.value = masterVolume;
      compressor.connect(masterGain);
      masterGain.connect(audioContext.destination);
      try { audioContext.resume(); } catch (_) { /* no-op */ }
      return true;
    } catch (_) {
      audioContext = null;
      compressor = null;
      masterGain = null;
      return false;
    }
  }

  function connectClip(name, audio) {
    if (!audioContext || !compressor || clipGains[name]) return;
    try {
      const source = audioContext.createMediaElementSource(audio);
      const gain = audioContext.createGain();
      gain.gain.value = 0.0001;
      source.connect(gain);
      gain.connect(compressor);
      clipGains[name] = gain;
      audio.volume = 1;
      audio.addEventListener('ended', () => {
        const now = audioContext?.currentTime || 0;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(0.0001, now);
      });
    } catch (_) {
      // Some older browser engines do not allow media-element routing.
      // In that case the clip remains on the direct HTMLAudio path.
      audio.volume = clips[name].volume * masterVolume;
    }
  }

  function getClip(name) {
    const spec = clips[name];
    if (!spec) return null;
    if (!pool[name]) {
      const audio = new Audio();
      audio.src = `./assets/audio/${spec.file}`;
      audio.preload = 'auto';
      audio.loop = Boolean(spec.loop);
      audio.volume = spec.volume * masterVolume;
      audio.playsInline = true;
      pool[name] = audio;
      connectClip(name, audio);
    }
    return pool[name];
  }

  function setClipGain(name, value, fadeSeconds = 0.035) {
    const gain = clipGains[name];
    const target = clamp(value, 0.0001, 1);
    if (gain && audioContext) {
      const now = audioContext.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(target, now + Math.max(0.01, fadeSeconds));
    } else if (pool[name]) {
      pool[name].volume = target * masterVolume;
    }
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
    if (!spec || spec.loop) return;
    ensureAudioGraph();
    const audio = getClip(name);
    if (!audio) return;
    try {
      audio.loop = false;
      audio.pause();
      audio.currentTime = 0;
      audio.playbackRate = clamp(playbackRate, 0.92, 1.10);
      setClipGain(name, spec.volume, 0.025);
      safePlay(audio);
    } catch (_) { /* Best effort only. */ }
  }

  function startLoop(name) {
    if (!enabled || paused) return;
    const spec = clips[name];
    const audio = getClip(name);
    if (!audio || !spec || !spec.loop) return;
    if (loopStopTimers[name]) {
      window.clearTimeout(loopStopTimers[name]);
      delete loopStopTimers[name];
    }
    audio.loop = true;
    if (audio.paused) {
      try { audio.currentTime = 0; } catch (_) { /* no-op */ }
      safePlay(audio);
    }
    setClipGain(name, spec.volume, 0.55);
  }

  function stopLoop(name) {
    const audio = pool[name];
    if (!audio || !audio.loop) return;
    setClipGain(name, 0.0001, 0.18);
    if (loopStopTimers[name]) window.clearTimeout(loopStopTimers[name]);
    loopStopTimers[name] = window.setTimeout(() => {
      if (paused) {
        audio.pause();
        try { audio.currentTime = 0; } catch (_) { /* no-op */ }
      }
      delete loopStopTimers[name];
    }, 260);
  }

  function startSiren() {
    if (!enabled || paused || !policeActive) return;
    startLoop('policeSiren');
  }

  function stopSiren() {
    stopLoop('policeSiren');
  }

  function updatePoliceDistance(distance) {
    if (!enabled || paused || !policeActive || !Number.isFinite(distance)) return;
    const now = performance.now();
    if (now - lastPoliceMixUpdate < 140) return;
    lastPoliceMixUpdate = now;
    // Distant patrols remain audible, while a nearby cruiser is clear and strong.
    const proximity = 1 / (1 + Math.pow(Math.max(0, distance) / 78, 1.45));
    const targetVolume = 0.045 + proximity * 0.205;
    setClipGain('policeSiren', targetVolume, 0.28);
  }

  function resumeGame(chaseIsActive = policeActive) {
    if (!enabled) return;
    ensureAudioGraph();
    paused = false;
    policeActive = Boolean(chaseIsActive);
    startLoop('city');
    startLoop('engineIdle');
    if (policeActive) startSiren();
    else stopSiren();
  }

  function pauseGame() {
    paused = true;
    loopNames.forEach(stopLoop);
    stopSiren();
  }

  function startGame() {
    enabled = true;
    paused = false;
    policeActive = false;
    ensureAudioGraph();
    if (audioContext) { try { audioContext.resume(); } catch (_) { /* no-op */ } }

    const starter = getClip('engineStart');
    if (starter) {
      starter.onended = () => {
        if (engineStartFallback) window.clearTimeout(engineStartFallback);
        engineStartFallback = null;
        if (!paused) startLoop('engineIdle');
      };
      play('engineStart');
      if (engineStartFallback) window.clearTimeout(engineStartFallback);
      engineStartFallback = window.setTimeout(() => {
        engineStartFallback = null;
        if (!paused) startLoop('engineIdle');
      }, 1750);
    } else {
      startLoop('engineIdle');
    }
    startLoop('city');
  }

  function setPoliceActive(active) {
    policeActive = Boolean(active);
    if (policeActive) startSiren();
    else stopSiren();
  }

  function horn() {
    const now = performance.now();
    if (now - lastHorn < 320) return;
    lastHorn = now;
    play('horn');
  }

  function crash() {
    const now = performance.now();
    if (now - lastCrash < 1250) return;
    lastCrash = now;
    play('crash');
  }

  function repair() { play('checkpoint'); }

  function updateDriving(speedRatio, throttle, handbrake, speedKmh) {
    if (!enabled || paused) return;
    const now = performance.now();
    if (now - lastSync < 120) return;
    const dt = lastSync ? clamp((now - lastSync) / 1000, 0.05, 0.35) : 0.12;
    lastSync = now;

    const speed = clamp(speedRatio, 0, 1);
    const gas = clamp(Math.abs(throttle), 0, 1);
    const targetRpm = clamp(0.90 + speed * 0.34 + gas * 0.22, 0.90, 1.46);
    const targetVolume = clamp(0.095 + gas * 0.055 + speed * 0.022, 0.085, 0.175);
    const smoothing = 1 - Math.exp(-dt * (gas > 0.08 ? 1.7 : 1.05));
    smoothedRpm += (targetRpm - smoothedRpm) * smoothing;
    smoothedEngineVolume += (targetVolume - smoothedEngineVolume) * smoothing;

    const engine = pool.engineIdle;
    if (engine && !engine.paused) {
      engine.playbackRate = smoothedRpm;
      setClipGain('engineIdle', smoothedEngineVolume, 0.16);
    }

    const driftingNow = Boolean(handbrake) && speedKmh > 30;
    if (driftingNow && !wasDrifting && now - lastTire > 1300) {
      lastTire = now;
      play('tire', 0.96 + Math.min(speedKmh / 900, 0.08));
    }
    wasDrifting = driftingNow;

    const nextGear = 1 + [42, 88, 138, 188, 238].filter((limit) => speedKmh >= limit).length;
    if (nextGear > gearLevel && speedKmh > 32 && now - lastGearSound > 1250) {
      lastGearSound = now;
      play('gear', 0.98 + speed * 0.05);
    }
    gearLevel = nextGear;
    if (speedKmh < 8) gearLevel = 1;
  }

  window.CITY_DRIVE_AUDIO = {
    startGame,
    resumeGame,
    pauseGame,
    setPoliceActive,
    updatePoliceDistance,
    horn,
    crash,
    repair,
    play,
    updateDriving
  };
})();
