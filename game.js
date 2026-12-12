const $ = (id) => document.getElementById(id);

async function boot() {
  // Resolve Three.js and its loader through the same import map so both
  // modules always use one identical Three.js instance.
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
window.__cdBootStarted = true;
const $ = (id) => document.getElementById(id);

function setLoadingProgress(value, message) {
  const progress = Math.max(0, Math.min(100, Math.round(value)));
  const bar = $('loading-progress');
  const percent = $('loading-percent');
  const copy = $('loading-copy');
  if (bar) bar.style.width = `${progress}%`;
  const track = $('loading-progress-track');
  if (track) track.setAttribute('aria-valuenow', String(progress));
  if (percent) percent.textContent = `${progress}%`;
  if (copy && message) copy.textContent = message;
}

function showLoadingError(error) {
  const screen = $('loading');
  if (screen) screen.classList.add('has-error');
  const errorPanel = $('loading-error');
  if (errorPanel) errorPanel.removeAttribute('hidden');
  const details = $('loading-error-details');
  const message = error?.message || String(error);
  if (details) details.textContent = message;
  const copy = $('loading-copy');
  if (copy) copy.textContent = 'بارگذاری کامل نشد؛ جزئیات خطا را بررسی کن.';
  const percent = $('loading-percent');
  if (percent) percent.textContent = 'خطا';
  const bar = $('loading-progress');
  if (bar) bar.style.width = '100%';
  $('loading-retry')?.addEventListener('click', () => location.reload(), { once: true });
}

async function boot() {
  // Keep the startup screen visible while the engine, map and vehicle load.
  setLoadingProgress(2, 'در حال بررسی فایل‌های بازی...');
  await new Promise((resolve) => requestAnimationFrame(resolve));

  const cssLink = $('game-stylesheet');
  const cssMarker = getComputedStyle(document.documentElement).getPropertyValue('--cd-css-loaded').trim();
  const cssReady = Boolean(cssLink?.sheet) && cssMarker === '1';
  if (!cssReady) {
    const warning = $('loading-css-warning');
    warning?.removeAttribute('hidden');
    warning?.classList.remove('hidden');
  }

  setLoadingProgress(6, 'در حال بارگذاری موتور سه‌بعدی...');
  // Resolve Three.js and its loader through the same import map so both
  // modules always use one identical Three.js instance.
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  setLoadingProgress(12, 'موتور سه‌بعدی آماده شد؛ در حال ساخت صحنه...');

  const canvas = $('game-canvas');
  const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;
  const cpuCores = navigator.hardwareConcurrency || (isMobile ? 4 : 8);
  const memoryGB = navigator.deviceMemory || (isMobile ? 3 : 8);
  const isLowEnd = isMobile || cpuCores <= 4 || memoryGB <= 4;
  const enableShadows = !isMobile && cpuCores >= 6 && memoryGB >= 6;
  const pixelRatioCap = isMobile ? 1 : isLowEnd ? 1.1 : 1.35;
  const webgl2 = canvas.getContext('webgl2', { antialias: !isLowEnd, alpha: false, powerPreference: 'high-performance' });
  if (!webgl2) {
    throw new Error('مرورگر یا کارت گرافیک شما از WebGL 2 پشتیبانی نمی‌کند. از Chrome یا Edge به‌روز استفاده کن و Hardware Acceleration را روشن کن.');
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa6b6c5);
  scene.fog = new THREE.FogExp2(0xa6b6c5, 0.00105);

  const renderer = new THREE.WebGLRenderer({ canvas, context: webgl2, antialias: !isLowEnd, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = enableShadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.setClearColor(0xa6b6c5, 1);

  const camera = new THREE.PerspectiveCamera(59, window.innerWidth / window.innerHeight, 0.1, 1800);
  camera.position.set(0, 7, 15);

  const hemi = new THREE.HemisphereLight(0xc8d7e7, 0x37402f, 1.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2bf, 3.15);
  sun.position.set(-230, 330, -170);
  scene.add(sun.target);
  sun.castShadow = enableShadows;
  const shadowResolution = isLowEnd ? 512 : 1024;
  sun.shadow.mapSize.set(shadowResolution, shadowResolution);
  // Keep the shadow camera close to the car instead of covering the entire map.
  sun.shadow.camera.left = -190;
  sun.shadow.camera.right = 190;
  sun.shadow.camera.top = 190;
  sun.shadow.camera.bottom = -190;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 620;
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x8eaece, 0.72);
  fill.position.set(210, 100, 240);
  scene.add(fill);

  const mat = (color, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  // Bevelled body panels catch light more naturally than sharp-edged boxes.
  function roundedBoxGeometry(width, height, depth, radius = 0.12, bevel = 0.035) {
    const shape = new THREE.Shape();
    const x = -width / 2, y = -height / 2;
    const r = Math.min(radius, width / 2 - 0.001, height / 2 - 0.001);
    shape.moveTo(x + r, y);
    shape.lineTo(x + width - r, y); shape.quadraticCurveTo(x + width, y, x + width, y + r);
    shape.lineTo(x + width, y + height - r); shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    shape.lineTo(x + r, y + height); shape.quadraticCurveTo(x, y + height, x, y + height - r);
    shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, steps: 1, bevelEnabled: true, bevelSegments: 3, bevelSize: bevel, bevelThickness: bevel, curveSegments: 8 });
    geometry.translate(0, 0, -depth / 2);
    return geometry;
  }
  function roundedPanel(target, width, height, depth, radius, bevel, material, position) {
    const mesh = new THREE.Mesh(roundedBoxGeometry(width, height, depth, radius, bevel), material);
    mesh.position.set(...position); mesh.castShadow = true; mesh.receiveShadow = true; target.add(mesh);
    return mesh;
  }
  function makeGrainTexture(baseColor, speckColor, density, repeatX, repeatY) {
    const textureSize = isLowEnd ? 256 : 384;
    const c = document.createElement('canvas'); c.width = c.height = textureSize;
    const ctx = c.getContext('2d'); ctx.fillStyle = baseColor; ctx.fillRect(0, 0, textureSize, textureSize);
    let state = 23891;
    const random = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
    for (let i = 0; i < density; i++) {
      const a = 0.035 + random() * 0.18;
      ctx.globalAlpha = a; ctx.fillStyle = speckColor;
      const size = 0.5 + random() * 2.2;
      ctx.fillRect(random() * textureSize, random() * textureSize, size, size);
    }
    ctx.globalAlpha = 1;
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = Math.min(isLowEnd ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
    return texture;
  }
  const asphaltTexture = makeGrainTexture('#343a40', '#a8afb4', isLowEnd ? 2200 : 4200, 8, 56);
  const concreteTexture = makeGrainTexture('#777b78', '#d2d0c8', isLowEnd ? 900 : 1800, 8, 8);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x777c70, roughness: 1, map: concreteTexture });
  const asphaltMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, map: asphaltTexture });
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xc3c0b7, roughness: 0.96, map: concreteTexture });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xd9d3bb, roughness: 0.85 });
  const curbMat = mat(0xaaa79c, 0.88);
  // Shared metallic material used by chrome details around the city.
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0x9ba8af, metalness: 0.88, roughness: 0.22 });


  // Los Santos streaming world. The supplied 208 MB monolithic GLB was split
  // into 8x8 spatial tiles; only the 3x3 area around the player is kept in RAM.
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 1024; skyCanvas.height = 512;
  const skyCtx = skyCanvas.getContext('2d');
  const skyGradient = skyCtx.createLinearGradient(0, 0, 0, 512);
  skyGradient.addColorStop(0, '#52718f');
  skyGradient.addColorStop(.48, '#a8c0d0');
  skyGradient.addColorStop(.78, '#e1c9a7');
  skyGradient.addColorStop(1, '#e9d8bd');
  skyCtx.fillStyle = skyGradient;
  skyCtx.fillRect(0, 0, 1024, 512);
  const sunGlow = skyCtx.createRadialGradient(690, 250, 8, 690, 250, 190);
  sunGlow.addColorStop(0, 'rgba(255,238,202,.72)');
  sunGlow.addColorStop(1, 'rgba(255,238,202,0)');
  skyCtx.fillStyle = sunGlow;
  skyCtx.fillRect(470, 40, 440, 420);
  const skyTexture = new THREE.CanvasTexture(skyCanvas);
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  const environmentTexture = new THREE.CanvasTexture(skyCanvas);
  environmentTexture.mapping = THREE.EquirectangularReflectionMapping;
  environmentTexture.colorSpace = THREE.SRGBColorSpace;
  scene.environment = environmentTexture;
  const skyGeo = new THREE.SphereGeometry(3200, 48, 24);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.BackSide, fog: false });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.position.y = 0;
  scene.add(sky);

  const CITY_MAP = {
    columns: 8,
    rows: 8,
    tileWidth: 374.96706601305885,
    tileDepth: 351.512846574678,
    minX: -1487.217418709008,
    maxX: 1512.519109395463,
    minZ: -1327.1058601375964,
    maxZ: 1484.9969124598274,
    heightStep: 5,
    heightWidth: 601,
    heightHeight: 564
  };
  const cityTileLoader = new GLTFLoader();
  const cityTiles = new Map();
  const pendingCityTiles = new Map();
  const cityCollisionBounds = [];
  let cityHeightData = null;
  let lastCityStreamUpdate = 0;
  const loadingCopy = document.querySelector('.loading-copy');

  function cityTileCoords(x, z) {
    return {
      x: THREE.MathUtils.clamp(Math.floor((x - CITY_MAP.minX) / CITY_MAP.tileWidth), 0, CITY_MAP.columns - 1),
      z: THREE.MathUtils.clamp(Math.floor((z - CITY_MAP.minZ) / CITY_MAP.tileDepth), 0, CITY_MAP.rows - 1)
    };
  }

  function removeCityTile(key) {
    const root = cityTiles.get(key);
    if (!root) return;
    scene.remove(root);
    const materials = new Set();
    root.traverse((object) => {
      if (!object.isMesh) return;
      if (object.geometry) object.geometry.dispose();
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) if (material) materials.add(material);
    });
    for (const material of materials) material.dispose();
    for (let i = cityCollisionBounds.length - 1; i >= 0; i--) {
      if (cityCollisionBounds[i].tile === key) cityCollisionBounds.splice(i, 1);
    }
    cityTiles.delete(key);
  }

  async function requestCityTile(x, z, progressLabel = '') {
    if (x < 0 || z < 0 || x >= CITY_MAP.columns || z >= CITY_MAP.rows) return;
    const key = `${x}_${z}`;
    if (cityTiles.has(key)) return;
    if (pendingCityTiles.has(key)) return pendingCityTiles.get(key);

    const modelUrl = `./assets/los_santos/tiles/ls_x${x}_z${z}.glb`;
    const promise = cityTileLoader.loadAsync(modelUrl, (event) => {
      if (progressLabel && event.lengthComputable) {
        const pct = Math.round((event.loaded / event.total) * 100);
        setLoadingProgress(30 + pct * 0.34, `در حال دریافت مرکز نقشه لس‌سانتوس... ${pct}%`);
      }
    }).then((gltf) => {
      const colliders = cityCollisionByTile[key] || [];
      const root = gltf.scene || gltf.scenes?.[0];
      if (!root) throw new Error(`فایل نقشه ${key} صحنه سه‌بعدی ندارد.`);
      root.name = `Los Santos tile ${key}`;
      root.traverse((object) => {
        if (!object.isMesh) return;
        object.castShadow = enableShadows;
        object.receiveShadow = enableShadows;
        object.frustumCulled = true;
      });
      scene.add(root);
      cityTiles.set(key, root);
      if (Array.isArray(colliders)) {
        for (const b of colliders) {
          if (Array.isArray(b) && b.length >= 6) {
            cityCollisionBounds.push({
              minX: b[0], maxX: b[1], minY: b[2], maxY: b[3],
              minZ: b[4], maxZ: b[5], tile: key
            });
          }
        }
      }
      return root;
    }).finally(() => pendingCityTiles.delete(key));

    pendingCityTiles.set(key, promise);
    return promise;
  }

  // Height map is a compact 5 m grid sampled from roads and terrain. It keeps
  // the car on hilly streets without raycasting millions of city triangles.
  setLoadingProgress(18, 'در حال دریافت اطلاعات و ارتفاع زمین شهر...');
  const [manifestResponse, heightResponse] = await Promise.all([
    fetch('./assets/los_santos/map-manifest.json'),
    fetch('./assets/los_santos/heightmap.bin')
  ]);
  if (!manifestResponse.ok) throw new Error('فایل راهنمای نقشه لس‌سانتوس پیدا نشد: assets/los_santos/map-manifest.json');
  if (!heightResponse.ok) throw new Error('فایل ارتفاع زمین لس‌سانتوس پیدا نشد: assets/los_santos/heightmap.bin');
  const cityManifest = await manifestResponse.json();
  const cityCollisionByTile = cityManifest.colliders || {};
  cityHeightData = new Int16Array(await heightResponse.arrayBuffer());
  setLoadingProgress(28, 'اطلاعات نقشه آماده شد؛ در حال دریافت مرکز شهر...');

  function sampleCityHeight(x, z) {
    if (!cityHeightData) return null;
    const gx = (x - CITY_MAP.minX) / CITY_MAP.heightStep;
    const gz = (z - CITY_MAP.minZ) / CITY_MAP.heightStep;
    const ix = Math.floor(gx), iz = Math.floor(gz);
    const tx = gx - ix, tz = gz - iz;
    let weighted = 0, weightSum = 0;
    for (let dz = 0; dz <= 1; dz++) {
      for (let dx = 0; dx <= 1; dx++) {
        const px = ix + dx, pz = iz + dz;
        if (px < 0 || pz < 0 || px >= CITY_MAP.heightWidth || pz >= CITY_MAP.heightHeight) continue;
        const value = cityHeightData[pz * CITY_MAP.heightWidth + px];
        if (value === -32768) continue;
        const weight = (dx ? tx : 1 - tx) * (dz ? tz : 1 - tz);
        weighted += (value / 10) * weight;
        weightSum += weight;
      }
    }
    if (weightSum > 0.0001) return weighted / weightSum;

    // Fill small holes in the sampled surface from the closest valid grid point.
    let best = null, bestDistance = Infinity;
    for (let radius = 1; radius <= 3; radius++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const px = ix + dx, pz = iz + dz;
          if (px < 0 || pz < 0 || px >= CITY_MAP.heightWidth || pz >= CITY_MAP.heightHeight) continue;
          const value = cityHeightData[pz * CITY_MAP.heightWidth + px];
          if (value === -32768) continue;
          const distance = dx * dx + dz * dz;
          if (distance < bestDistance) {
            bestDistance = distance;
            best = value / 10;
          }
        }
      }
      if (best !== null) return best;
    }
    return null;
  }

  const spawnTile = cityTileCoords(0, 0);
  // Load only the tile containing the spawn point before opening the game.
  // Neighboring tiles are streamed two at a time after the first frame.
  setLoadingProgress(30, 'در حال بارگذاری محدوده شروع شهر...');
  await requestCityTile(spawnTile.x, spawnTile.z, 'initial');
  setLoadingProgress(66, 'مرکز شهر آماده است؛ بخش‌های اطراف هنگام حرکت بارگذاری می‌شوند.');

  function updateCityStreaming(force = false) {
    const now = performance.now();
    if (!force && now - lastCityStreamUpdate < 650) return;
    lastCityStreamUpdate = now;
    const current = cityTileCoords(car.position.x, car.position.z);
    const wanted = new Set();
    const candidates = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = current.x + dx, tz = current.z + dz;
        if (tx < 0 || tz < 0 || tx >= CITY_MAP.columns || tz >= CITY_MAP.rows) continue;
        const key = `${tx}_${tz}`;
        wanted.add(key);
        if (!cityTiles.has(key) && !pendingCityTiles.has(key)) {
          candidates.push({ x: tx, z: tz, key, distance: dx * dx + dz * dz });
        }
      }
    }
    for (const key of cityTiles.keys()) {
      if (!wanted.has(key)) removeCityTile(key);
    }
    candidates.sort((a, b) => a.distance - b.distance);
    const maxConcurrentLoads = isLowEnd ? 1 : 2;
    const availableSlots = Math.max(0, maxConcurrentLoads - pendingCityTiles.size);
    for (const item of candidates.slice(0, availableSlots)) {
      requestCityTile(item.x, item.z).catch((error) => {
        console.warn('City tile could not be streamed:', item.key, error);
        toast(`بخش ${item.key} نقشه بارگذاری نشد`);
      });
    }
  }
  // The initial neighborhood is ready; streaming updates begin after the player car is created.

  // The original procedural city was intentionally replaced by the supplied
  // Los Santos environment. Vehicle, controls and driving logic remain intact.
  // Player vehicle: the supplied GLB is the only selectable vehicle.
  setLoadingProgress(70, 'در حال بارگذاری خودروی سه‌بعدی...');
  const car = new THREE.Group();
  const gltfLoader = new GLTFLoader();
  const vehicleAsset = await new Promise((resolve, reject) => {
    gltfLoader.load('./assets/2000s-sport-compact-car.glb', resolve, (event) => {
      if (event.lengthComputable) {
        const pct = Math.round((event.loaded / event.total) * 100);
        setLoadingProgress(70 + pct * 0.2, `در حال دریافت خودرو... ${pct}%`);
      }
    }, reject);
  });
  const vehicleModel = vehicleAsset?.scene || vehicleAsset?.scenes?.[0];
  if (!vehicleModel) throw new Error('مدل ماشین بارگذاری شد اما صحنه سه‌بعدی داخل فایل GLB پیدا نشد.');
  vehicleModel.scale.setScalar(2.45);
  vehicleModel.updateMatrixWorld(true);
  const vehicleBounds = new THREE.Box3().setFromObject(vehicleModel);
  const vehicleCenter = vehicleBounds.getCenter(new THREE.Vector3());
  vehicleModel.position.x -= vehicleCenter.x;
  vehicleModel.position.z -= vehicleCenter.z;
  vehicleModel.position.y -= vehicleBounds.min.y;
  // The supplied GLB has its front bumper/headlights facing local +Z.
  // The driving physics, steering, and cameras use local -Z as forward,
  // so rotate only the visual model by 180 degrees to align front-to-front.
  vehicleModel.rotation.y = Math.PI;
  vehicleModel.updateMatrixWorld(true);
  vehicleModel.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = enableShadows;
    object.receiveShadow = enableShadows;
    const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
    const upgradedMaterials = sourceMaterials.map((source) => {
      // Keep the GLTFLoader-created material class and all original textures.
      // MeshPhysicalMaterial.copy() expects physical-only Vector2 fields such as
      // clearcoatNormalScale on the source; a GLB PBR material may not have them.
      // Cloning the source avoids that incompatible copy and safely preserves maps.
      const material = source && typeof source.clone === 'function'
        ? source.clone()
        : new THREE.MeshStandardMaterial({ color: 0x9aa3aa, roughness: 0.48, metalness: 0.22 });
      material.roughness = Math.min(source?.roughness ?? material.roughness ?? 0.72, 0.44);
      material.metalness = Math.min(source?.metalness ?? material.metalness ?? 0.25, 0.48);
      if ('envMapIntensity' in material) material.envMapIntensity = 1.25;
      if (material.map) material.map.anisotropy = Math.min(isLowEnd ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
      material.needsUpdate = true;
      return material;
    });
    object.material = Array.isArray(object.material) ? upgradedMaterials : upgradedMaterials[0];
  });
  car.add(vehicleModel);

  // Subtle front/rear LED details supplement the single-piece supplied GLB.
  // The model remains the original car; these lights are separate visual accents.
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xe7f2ff, emissive: 0x9fcaff, emissiveIntensity: 1.15, roughness: 0.22, metalness: 0.1 });
  const brakeLightMat = new THREE.MeshStandardMaterial({ color: 0xff2525, emissive: 0x9f0810, emissiveIntensity: 0.65, roughness: 0.3 });
  const headlightMeshes = [];
  const brakeLightMeshes = [];
  for (const side of [-1, 1]) {
    const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.045), headlightMat);
    headlight.position.set(side * 0.67, 0.48, -2.18);
    headlight.castShadow = false;
    car.add(headlight); headlightMeshes.push(headlight);
    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.05), brakeLightMat);
    tailLight.position.set(side * 0.66, 0.49, 2.19);
    tailLight.castShadow = false;
    car.add(tailLight); brakeLightMeshes.push(tailLight);
  }
  car.position.set(0, sampleCityHeight(0, 0) ?? 0, 0);
  car.rotation.set(0, 0, 0);
  scene.add(car);
  // Nearby city blocks are requested only after the player presses Start.

  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(2.55, 48),
    new THREE.MeshBasicMaterial({ color: 0x080c11, transparent: true, opacity: 0.2, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.035;
  shadowPlane.scale.set(1.05, 1.9, 1);
  car.add(shadowPlane);

  // The old demo traffic drove on a synthetic grid and is disabled on the Los Santos road network.
  // Route-following AI can be added later using the imported road graph.
  const trafficCars = [];
  function updateTraffic() {}

  // Engine sound is synthesized locally after the start-button gesture; no audio
  // file or autoplay permission is required. A short filtered noise plays on impact.
  const engineAudio = { context: null, oscillator: null, harmonic: null, filter: null, gain: null };
  function startEngineAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      if (!engineAudio.context) {
        const context = new AudioContextClass();
        const oscillator = context.createOscillator();
        const harmonic = context.createOscillator();
        const filter = context.createBiquadFilter();
        const gain = context.createGain();
        oscillator.type = 'sawtooth';
        harmonic.type = 'triangle';
        filter.type = 'lowpass';
        filter.frequency.value = 230;
        gain.gain.value = 0.0001;
        oscillator.connect(filter);
        harmonic.connect(filter);
        filter.connect(gain);
        gain.connect(context.destination);
        oscillator.start();
        harmonic.start();
        engineAudio.context = context;
        engineAudio.oscillator = oscillator;
        engineAudio.harmonic = harmonic;
        engineAudio.filter = filter;
        engineAudio.gain = gain;
      }
      const resume = engineAudio.context.resume();
      if (resume && typeof resume.catch === 'function') resume.catch(() => {});
    } catch (error) {
      console.warn('Engine audio is unavailable:', error);
    }
  }
  function updateEngineAudio() {
    if (!engineAudio.context || !engineAudio.gain) return;
    const now = engineAudio.context.currentTime;
    const speedRatio = THREE.MathUtils.clamp(Math.abs(speed) / 58, 0, 1);
    const rpmTone = 48 + speedRatio * 125 + (input.throttle > 0 ? 24 : 0);
    engineAudio.oscillator.frequency.setTargetAtTime(rpmTone, now, 0.08);
    engineAudio.harmonic.frequency.setTargetAtTime(rpmTone * 0.5, now, 0.08);
    engineAudio.filter.frequency.setTargetAtTime(170 + speedRatio * 420, now, 0.1);
    engineAudio.gain.gain.setTargetAtTime(paused ? 0.0001 : 0.0035 + speedRatio * 0.018, now, 0.12);
  }
  let lastImpactSound = 0;
  function playImpactSound() {
    if (!engineAudio.context) return;
    const nowMs = performance.now();
    if (nowMs - lastImpactSound < 650) return;
    lastImpactSound = nowMs;
    const context = engineAudio.context;
    const length = Math.max(1, Math.floor(context.sampleRate * 0.14));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = 760;
    gain.gain.setValueAtTime(0.035, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.14);
    source.connect(filter); filter.connect(gain); gain.connect(context.destination);
    source.start(); source.stop(context.currentTime + 0.15);
  }

  // Subtle lane-side markings and a central roundabout landmark.
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 10.5, 0.16, 48), mat(0x4c555b, 0.8, 0.15));
  plaza.position.set(120, 0.16, 120); plaza.receiveShadow = true; scene.add(plaza);
  const plazaRing = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.14, 8, 64), chromeMat);
  plazaRing.rotation.x = Math.PI / 2; plazaRing.position.set(120, 0.28, 120); scene.add(plazaRing);
  const centerPlanter = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 1.1, 24), mat(0x303b36, 0.95));
  centerPlanter.position.set(120, 0.72, 120); scene.add(centerPlanter);
  addTree(120, 120, 0.72);

  // Driving simulation.
  const keys = Object.create(null);
  const input = { steer: 0, throttle: 0, brake: false, handbrake: false, left: false, right: false, forward: false, reverse: false };
  let speed = 0;
  let paused = true;
  let cameraMode = 1; // Default: chase camera. 0: first person, 1: chase, 2: cinematic
  let cameraYaw = 0;
  let lastToast = 0;
  let lastMapPaint = 0;
  const clock = new THREE.Clock();
  const mapCanvas = $('minimap');
  const mapCtx = mapCanvas.getContext('2d');

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(lastToast);
    lastToast = setTimeout(() => el.classList.remove('show'), 2200);
  }

  $('vehicle-name').textContent = '2000s SPORT COMPACT';
  const startDescription = document.querySelector('.start-description');
  if (startDescription) startDescription.textContent = 'در خیابان‌های سه‌بعدی لس‌سانتوس رانندگی کن؛ محدوده‌های شهر هنگام حرکت به‌صورت هوشمند بارگذاری می‌شوند.';
  const startFootnote = document.querySelector('.start-footnote');
  if (startFootnote) startFootnote.textContent = 'LOS SANTOS · STREAMING OPEN WORLD';


  function setPaused(value) {
    paused = value;
    $('pause-screen').classList.toggle('visible', value && !$('start-screen').classList.contains('visible'));
    $('hud').classList.toggle('hidden', value || $('start-screen').classList.contains('visible'));
    $('touch-controls').classList.toggle('hidden', value || $('start-screen').classList.contains('visible'));
    if (!value) {
      clock.getDelta();
      updateCityStreaming(true);
    }
  }

  function resetCar() {
    car.position.set(0, sampleCityHeight(0, 0) ?? 0, 0);
    car.rotation.set(0, 0, 0);
    speed = 0;
    toast('به نقطه شروع برگشتی');
  }

  function setCameraMode() {
    cameraMode = (cameraMode + 1) % 3;
    const labels = ['نمای اول‌شخص', 'نمای تعقیبی', 'نمای سینمایی'];
    toast(labels[cameraMode]);
  }

  window.addEventListener('keydown', (event) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    keys[event.code] = true;
    if (event.code === 'Escape') {
      if ($('start-screen').classList.contains('visible')) return;
      setPaused(!paused);
    }
    if (!event.repeat && event.code === 'KeyC') setCameraMode();
    if (!event.repeat && event.code === 'KeyR') resetCar();
  });
  window.addEventListener('keyup', (event) => { keys[event.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; input.left = input.right = input.forward = input.reverse = input.brake = false; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      for (const k in keys) keys[k] = false;
      input.left = input.right = input.forward = input.reverse = input.brake = false;
      if (!paused) setPaused(true);
    }
  });

  $('start-button').addEventListener('click', () => {
    startEngineAudio();
    $('start-screen').classList.remove('visible');
    $('hud').classList.remove('hidden');
    if (window.matchMedia('(pointer: coarse)').matches) $('touch-controls').classList.remove('hidden');
    paused = false;
    clock.getDelta();
    updateCityStreaming(true);
    toast('W گاز · S دنده عقب · A/D فرمان · C دوربین');
  });
  $('pause-button').addEventListener('click', () => setPaused(true));
  $('resume-button').addEventListener('click', () => setPaused(false));
  $('restart-button').addEventListener('click', () => { resetCar(); setPaused(false); });
  $('camera-button').addEventListener('click', setCameraMode);

  // Touch input, also works with a mouse on desktop.
  const touchButtons = document.querySelectorAll('[data-control]');
  const touchMap = { left: 'left', right: 'right', forward: 'forward', reverse: 'reverse', brake: 'brake' };
  touchButtons.forEach(button => {
    const control = touchMap[button.dataset.control];
    const down = (e) => { e.preventDefault(); button.setPointerCapture?.(e.pointerId); input[control] = true; };
    const up = (e) => { e.preventDefault(); input[control] = false; };
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('lostpointercapture', up);
  });

  function readControls() {
    const left = Boolean(keys.KeyA || keys.ArrowLeft || input.left);
    const right = Boolean(keys.KeyD || keys.ArrowRight || input.right);
    const forward = Boolean(keys.KeyW || keys.ArrowUp || input.forward);
    const reverse = Boolean(keys.KeyS || keys.ArrowDown || input.reverse);
    input.steer = (left ? 1 : 0) + (right ? -1 : 0); // Positive yaw points the nose left in this world.
    input.throttle = forward === reverse ? 0 : forward ? 1 : -1;
    input.brake = Boolean(input.brake);
    input.handbrake = Boolean(keys.Space);
  }

  function updateCar(dt) {
    readControls();
    const maxForward = 58;
    const maxReverse = 13;
    const acceleration = 22;
    const serviceBrake = 38;
    const reverseAcceleration = 10;

    // W accelerates, S brakes first and then selects reverse. The touch brake
    // is a normal brake; Space remains a stronger handbrake.
    if (input.brake) {
      speed = THREE.MathUtils.damp(speed, 0, 7.5, dt);
    } else if (input.throttle > 0) {
      speed = speed < 0 ? Math.min(0, speed + serviceBrake * dt) : speed + acceleration * dt;
    } else if (input.throttle < 0) {
      speed = speed > 0 ? Math.max(0, speed - serviceBrake * dt) : speed - reverseAcceleration * dt;
    } else if (input.handbrake) {
      speed *= Math.exp(-5.2 * dt);
    } else {
      speed *= Math.exp(-0.82 * dt);
    }
    speed = THREE.MathUtils.clamp(speed, -maxReverse, maxForward);
    if (Math.abs(speed) < 0.035 && input.throttle === 0) speed = 0;

    // Corrected sign: A/left must rotate the nose toward world-left, D/right
    // toward world-right. Reverse steering naturally mirrors the travel arc.
    const speedFactor = THREE.MathUtils.clamp(Math.abs(speed) / 19, 0.16, 1.0);
    const highSpeedLimit = THREE.MathUtils.clamp(1.18 - Math.abs(speed) / 95, 0.55, 1.12);
    const steeringResponse = input.steer * 1.48 * speedFactor * highSpeedLimit * dt * (speed >= 0 ? 1 : -1);
    car.rotation.y += steeringResponse;

    const previousPosition = car.position.clone();
    const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion);
    car.position.addScaledVector(forwardDir, speed * dt);

    // Low-cost AABB collision against static Los Santos buildings and props.
    let hitObstacle = false;
    const carHalfWidth = 1.15;
    const carHalfLength = 2.25;
    const carBottom = car.position.y + 0.12;
    const carTop = car.position.y + 2.35;
    for (const b of cityCollisionBounds) {
      if (carTop < b.minY || carBottom > b.maxY) continue;
      if (car.position.x + carHalfWidth > b.minX && car.position.x - carHalfWidth < b.maxX &&
          car.position.z + carHalfLength > b.minZ && car.position.z - carHalfLength < b.maxZ) {
        hitObstacle = true;
        break;
      }
    }
    if (!hitObstacle) {
      for (const traffic of trafficCars) {
        const dx = car.position.x - traffic.group.position.x;
        const dz = car.position.z - traffic.group.position.z;
        if (dx * dx + dz * dz < 4.1 * 4.1) {
          hitObstacle = true;
          break;
        }
      }
    }
    if (hitObstacle) {
      playImpactSound();
      car.position.copy(previousPosition);
      speed *= -0.11;
      car.rotation.z = THREE.MathUtils.clamp(car.rotation.z + input.steer * 0.012, -0.05, 0.05);
    }

    const oldX = car.position.x, oldZ = car.position.z;
    car.position.x = THREE.MathUtils.clamp(car.position.x, CITY_MAP.minX + 8, CITY_MAP.maxX - 8);
    car.position.z = THREE.MathUtils.clamp(car.position.z, CITY_MAP.minZ + 8, CITY_MAP.maxZ - 8);
    if (oldX !== car.position.x || oldZ !== car.position.z) speed *= -0.1;

    const sampledGround = sampleCityHeight(car.position.x, car.position.z);
    if (sampledGround !== null) {
      car.position.y = THREE.MathUtils.damp(car.position.y, sampledGround, 13, dt);
    }
    const bodyRoll = -input.steer * Math.min(Math.abs(speed) / 58, 1) * 0.032;
    car.rotation.z = THREE.MathUtils.damp(car.rotation.z, bodyRoll, 5, dt);
    const braking = input.brake || input.handbrake || (input.throttle < 0 && speed > 0.2);
    brakeLightMat.emissiveIntensity = braking ? 2.6 : 0.65;
    $('speed-value').textContent = String(Math.round(Math.abs(speed) * 3.6)).padStart(3, '0');
  }

  function updateCamera(dt) {
    const yaw = car.rotation.y + cameraYaw;
    let localCamera;
    let localLook;
    if (cameraMode === 0) {
      // First-person driver view, positioned behind the windshield.
      localCamera = new THREE.Vector3(0, 1.22, 0.28);
      localLook = new THREE.Vector3(0, 1.25, -24);
    } else if (cameraMode === 1) {
      localCamera = new THREE.Vector3(0, 4.35, 10.4);
      localLook = new THREE.Vector3(0, 1.05, -2.1);
    } else {
      localCamera = new THREE.Vector3(0, 10.5, 19.5);
      localLook = new THREE.Vector3(0, 1.0, -1.5);
    }
    localCamera.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    localLook.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const targetPos = car.position.clone().add(localCamera);
    const look = car.position.clone().add(localLook);
    camera.position.lerp(targetPos, 1 - Math.exp(-7.5 * dt));
    camera.lookAt(look);
    sun.position.set(car.position.x - 230, car.position.y + 330, car.position.z - 170);
    sun.target.position.copy(car.position);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }

    function drawMinimap() {
    const ctx = mapCtx;
    const w = mapCanvas.width, h = mapCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#101a25';
    ctx.fillRect(0, 0, w, h);
    const cellW = w / CITY_MAP.columns;
    const cellH = h / CITY_MAP.rows;
    for (let x = 0; x < CITY_MAP.columns; x++) {
      for (let z = 0; z < CITY_MAP.rows; z++) {
        const key = `${x}_${z}`;
        ctx.fillStyle = cityTiles.has(key) ? '#31565b' : '#1a2934';
        ctx.fillRect(x * cellW + 1, h - (z + 1) * cellH + 1, cellW - 2, cellH - 2);
        ctx.strokeStyle = 'rgba(220,235,240,.12)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x * cellW + 1, h - (z + 1) * cellH + 1, cellW - 2, cellH - 2);
      }
    }
    const px = THREE.MathUtils.clamp((car.position.x - CITY_MAP.minX) / (CITY_MAP.maxX - CITY_MAP.minX), 0, 1) * w;
    const py = h - THREE.MathUtils.clamp((car.position.z - CITY_MAP.minZ) / (CITY_MAP.maxZ - CITY_MAP.minZ), 0, 1) * h;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-car.rotation.y);
    ctx.fillStyle = '#f0d19b';
    ctx.shadowColor = '#f0d19b';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LOS SANTOS', 7, 13);
    ctx.strokeStyle = 'rgba(255,255,255,.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 800 ? 1 : (isLowEnd ? 1.1 : 1.35)));
    renderer.setSize(width, height);
  }
  window.addEventListener('resize', resize);

  // First render and loading screen handoff.
  setLoadingProgress(94, 'خودرو آماده شد؛ در حال نمایش شهر...');
  updateCamera(1 / 60);
  renderer.render(scene, camera);
  setLoadingProgress(100, 'لس‌سانتوس آماده است؛ خوش بگذره!');
  window.__cdBootReady = true;
  await new Promise((resolve) => setTimeout(resolve, 320));
  $('loading').classList.add('done');

  const frameInterval = isLowEnd ? 1000 / 30 : 1000 / 60;
  let lastFrameTime = 0;
  function animate(now = performance.now()) {
    requestAnimationFrame(animate);
    if (now - lastFrameTime < frameInterval) return;
    lastFrameTime = now;
    const dt = Math.min(clock.getDelta(), isLowEnd ? 0.065 : 0.04);
    if (!paused) {
      updateCityStreaming();
      updateTraffic(dt);
      updateCar(dt);
      updateCamera(dt);
      if (performance.now() - lastMapPaint > 140) {
        drawMinimap();
        lastMapPaint = performance.now();
      }
    }
    updateEngineAudio();
    renderer.render(scene, camera);
  }
  animate();
}

boot().catch((error) => {
  console.error('CITY DRIVE boot failed:', error);
  showLoadingError(error);
});

  const canvas = $('game-canvas');
  const webgl2 = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!webgl2) {
    throw new Error('مرورگر یا کارت گرافیک شما از WebGL 2 پشتیبانی نمی‌کند. از Chrome یا Edge به‌روز استفاده کن و Hardware Acceleration را روشن کن.');
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa6b6c5);
  scene.fog = new THREE.FogExp2(0xa6b6c5, 0.00105);

  const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;
  const renderer = new THREE.WebGLRenderer({ canvas, context: webgl2, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.setClearColor(0xa6b6c5, 1);

  const camera = new THREE.PerspectiveCamera(59, window.innerWidth / window.innerHeight, 0.1, 1800);
  camera.position.set(0, 7, 15);

  const hemi = new THREE.HemisphereLight(0xc8d7e7, 0x37402f, 1.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2bf, 3.15);
  sun.position.set(-230, 330, -170);
  scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  sun.shadow.camera.left = -460;
  sun.shadow.camera.right = 460;
  sun.shadow.camera.top = 460;
  sun.shadow.camera.bottom = -460;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 950;
  sun.shadow.bias = -0.00022;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x8eaece, 0.72);
  fill.position.set(210, 100, 240);
  scene.add(fill);

  const mat = (color, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  // Bevelled body panels catch light more naturally than sharp-edged boxes.
  function roundedBoxGeometry(width, height, depth, radius = 0.12, bevel = 0.035) {
    const shape = new THREE.Shape();
    const x = -width / 2, y = -height / 2;
    const r = Math.min(radius, width / 2 - 0.001, height / 2 - 0.001);
    shape.moveTo(x + r, y);
    shape.lineTo(x + width - r, y); shape.quadraticCurveTo(x + width, y, x + width, y + r);
    shape.lineTo(x + width, y + height - r); shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    shape.lineTo(x + r, y + height); shape.quadraticCurveTo(x, y + height, x, y + height - r);
    shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, steps: 1, bevelEnabled: true, bevelSegments: 3, bevelSize: bevel, bevelThickness: bevel, curveSegments: 8 });
    geometry.translate(0, 0, -depth / 2);
    return geometry;
  }
  function roundedPanel(target, width, height, depth, radius, bevel, material, position) {
    const mesh = new THREE.Mesh(roundedBoxGeometry(width, height, depth, radius, bevel), material);
    mesh.position.set(...position); mesh.castShadow = true; mesh.receiveShadow = true; target.add(mesh);
    return mesh;
  }
  function makeGrainTexture(baseColor, speckColor, density, repeatX, repeatY) {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const ctx = c.getContext('2d'); ctx.fillStyle = baseColor; ctx.fillRect(0, 0, 512, 512);
    let state = 23891;
    const random = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
    for (let i = 0; i < density; i++) {
      const a = 0.035 + random() * 0.18;
      ctx.globalAlpha = a; ctx.fillStyle = speckColor;
      const size = 0.5 + random() * 2.2;
      ctx.fillRect(random() * 512, random() * 512, size, size);
    }
    ctx.globalAlpha = 1;
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return texture;
  }
  const asphaltTexture = makeGrainTexture('#343a40', '#a8afb4', 9800, 8, 56);
  const concreteTexture = makeGrainTexture('#777b78', '#d2d0c8', 3800, 8, 8);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x777c70, roughness: 1, map: concreteTexture });
  const asphaltMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, map: asphaltTexture });
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xc3c0b7, roughness: 0.96, map: concreteTexture });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xd9d3bb, roughness: 0.85 });
  const curbMat = mat(0xaaa79c, 0.88);
  // Shared metallic material used by chrome details around the city.
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0x9ba8af, metalness: 0.88, roughness: 0.22 });


  // Los Santos streaming world. The supplied 208 MB monolithic GLB was split
  // into 8x8 spatial tiles; only the 3x3 area around the player is kept in RAM.
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 1024; skyCanvas.height = 512;
  const skyCtx = skyCanvas.getContext('2d');
  const skyGradient = skyCtx.createLinearGradient(0, 0, 0, 512);
  skyGradient.addColorStop(0, '#52718f');
  skyGradient.addColorStop(.48, '#a8c0d0');
  skyGradient.addColorStop(.78, '#e1c9a7');
  skyGradient.addColorStop(1, '#e9d8bd');
  skyCtx.fillStyle = skyGradient;
  skyCtx.fillRect(0, 0, 1024, 512);
  const sunGlow = skyCtx.createRadialGradient(690, 250, 8, 690, 250, 190);
  sunGlow.addColorStop(0, 'rgba(255,238,202,.72)');
  sunGlow.addColorStop(1, 'rgba(255,238,202,0)');
  skyCtx.fillStyle = sunGlow;
  skyCtx.fillRect(470, 40, 440, 420);
  const skyTexture = new THREE.CanvasTexture(skyCanvas);
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  const environmentTexture = new THREE.CanvasTexture(skyCanvas);
  environmentTexture.mapping = THREE.EquirectangularReflectionMapping;
  environmentTexture.colorSpace = THREE.SRGBColorSpace;
  scene.environment = environmentTexture;
  const skyGeo = new THREE.SphereGeometry(3200, 48, 24);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.BackSide, fog: false });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.position.y = 0;
  scene.add(sky);

  const CITY_MAP = {
    columns: 8,
    rows: 8,
    tileWidth: 374.96706601305885,
    tileDepth: 351.512846574678,
    minX: -1487.217418709008,
    maxX: 1512.519109395463,
    minZ: -1327.1058601375964,
    maxZ: 1484.9969124598274,
    heightStep: 5,
    heightWidth: 601,
    heightHeight: 564
  };
  const cityTileLoader = new GLTFLoader();
  const cityTiles = new Map();
  const pendingCityTiles = new Map();
  const cityCollisionBounds = [];
  let cityHeightData = null;
  let lastCityStreamUpdate = 0;
  const loadingCopy = document.querySelector('.loading-copy');

  function cityTileCoords(x, z) {
    return {
      x: THREE.MathUtils.clamp(Math.floor((x - CITY_MAP.minX) / CITY_MAP.tileWidth), 0, CITY_MAP.columns - 1),
      z: THREE.MathUtils.clamp(Math.floor((z - CITY_MAP.minZ) / CITY_MAP.tileDepth), 0, CITY_MAP.rows - 1)
    };
  }

  function removeCityTile(key) {
    const root = cityTiles.get(key);
    if (!root) return;
    scene.remove(root);
    const removed = new Set();
    const materials = new Set();
    root.traverse((object) => {
      if (!object.isMesh) return;
      removed.add(object);
      if (object.geometry) object.geometry.dispose();
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) if (material) materials.add(material);
    });
    for (const material of materials) material.dispose();
    for (let i = cityCollisionBounds.length - 1; i >= 0; i--) {
      if (cityCollisionBounds[i].tile === key) cityCollisionBounds.splice(i, 1);
    }
    cityTiles.delete(key);
  }

  async function requestCityTile(x, z, progressLabel = '') {
    if (x < 0 || z < 0 || x >= CITY_MAP.columns || z >= CITY_MAP.rows) return;
    const key = `${x}_${z}`;
    if (cityTiles.has(key)) return;
    if (pendingCityTiles.has(key)) return pendingCityTiles.get(key);

    const modelUrl = `./assets/los_santos/tiles/ls_x${x}_z${z}.glb`;
    const promise = cityTileLoader.loadAsync(modelUrl, (event) => {
      if (progressLabel && loadingCopy && event.lengthComputable) {
        const pct = Math.round((event.loaded / event.total) * 100);
        loadingCopy.textContent = `در حال دریافت شهر لس‌سانتوس... ${pct}%`;
      }
    }).then((gltf) => {
      const colliders = cityCollisionByTile[key] || [];
      const root = gltf.scene || gltf.scenes?.[0];
      if (!root) throw new Error(`فایل نقشه ${key} صحنه سه‌بعدی ندارد.`);
      root.name = `Los Santos tile ${key}`;
      root.traverse((object) => {
        if (!object.isMesh) return;
        object.castShadow = !isMobile;
        object.receiveShadow = true;
        object.frustumCulled = true;
      });
      scene.add(root);
      cityTiles.set(key, root);
      if (Array.isArray(colliders)) {
        for (const b of colliders) {
          if (Array.isArray(b) && b.length >= 6) {
            cityCollisionBounds.push({
              minX: b[0], maxX: b[1], minY: b[2], maxY: b[3],
              minZ: b[4], maxZ: b[5], tile: key
            });
          }
        }
      }
      return root;
    }).finally(() => pendingCityTiles.delete(key));

    pendingCityTiles.set(key, promise);
    return promise;
  }

  // Height map is a compact 5 m grid sampled from roads and terrain. It keeps
  // the car on hilly streets without raycasting millions of city triangles.
  const [manifestResponse, heightResponse] = await Promise.all([
    fetch('./assets/los_santos/map-manifest.json'),
    fetch('./assets/los_santos/heightmap.bin')
  ]);
  if (!manifestResponse.ok) throw new Error('فایل راهنمای نقشه لس‌سانتوس پیدا نشد: assets/los_santos/map-manifest.json');
  if (!heightResponse.ok) throw new Error('فایل ارتفاع زمین لس‌سانتوس پیدا نشد: assets/los_santos/heightmap.bin');
  const cityManifest = await manifestResponse.json();
  const cityCollisionByTile = cityManifest.colliders || {};
  cityHeightData = new Int16Array(await heightResponse.arrayBuffer());

  function sampleCityHeight(x, z) {
    if (!cityHeightData) return null;
    const gx = (x - CITY_MAP.minX) / CITY_MAP.heightStep;
    const gz = (z - CITY_MAP.minZ) / CITY_MAP.heightStep;
    const ix = Math.floor(gx), iz = Math.floor(gz);
    const tx = gx - ix, tz = gz - iz;
    let weighted = 0, weightSum = 0;
    for (let dz = 0; dz <= 1; dz++) {
      for (let dx = 0; dx <= 1; dx++) {
        const px = ix + dx, pz = iz + dz;
        if (px < 0 || pz < 0 || px >= CITY_MAP.heightWidth || pz >= CITY_MAP.heightHeight) continue;
        const value = cityHeightData[pz * CITY_MAP.heightWidth + px];
        if (value === -32768) continue;
        const weight = (dx ? tx : 1 - tx) * (dz ? tz : 1 - tz);
        weighted += (value / 10) * weight;
        weightSum += weight;
      }
    }
    if (weightSum > 0.0001) return weighted / weightSum;

    // Fill small holes in the sampled surface from the closest valid grid point.
    let best = null, bestDistance = Infinity;
    for (let radius = 1; radius <= 3; radius++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const px = ix + dx, pz = iz + dz;
          if (px < 0 || pz < 0 || px >= CITY_MAP.heightWidth || pz >= CITY_MAP.heightHeight) continue;
          const value = cityHeightData[pz * CITY_MAP.heightWidth + px];
          if (value === -32768) continue;
          const distance = dx * dx + dz * dz;
          if (distance < bestDistance) {
            bestDistance = distance;
            best = value / 10;
          }
        }
      }
      if (best !== null) return best;
    }
    return null;
  }

  const spawnTile = cityTileCoords(0, 0);
  const initialTiles = [];
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = spawnTile.x + dx, tz = spawnTile.z + dz;
      if (tx >= 0 && tz >= 0 && tx < CITY_MAP.columns && tz < CITY_MAP.rows) {
        initialTiles.push([tx, tz]);
      }
    }
  }
  let initialLoaded = 0;
  if (loadingCopy) loadingCopy.textContent = 'در حال بارگذاری نقشه سه‌بعدی لس‌سانتوس...';
  await Promise.all(initialTiles.map(([x, z]) =>
    requestCityTile(x, z, 'initial').then(() => {
      initialLoaded++;
      if (loadingCopy) loadingCopy.textContent = `بارگذاری محدوده شهر: ${initialLoaded} از ${initialTiles.length}`;
    })
  ));
  if (loadingCopy) loadingCopy.textContent = 'نقشه لس‌سانتوس آماده است؛ در حال آماده‌سازی خودرو...';

  function updateCityStreaming(force = false) {
    const now = performance.now();
    if (!force && now - lastCityStreamUpdate < 650) return;
    lastCityStreamUpdate = now;
    const current = cityTileCoords(car.position.x, car.position.z);
    const wanted = new Set();
    const requests = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = current.x + dx, tz = current.z + dz;
        if (tx < 0 || tz < 0 || tx >= CITY_MAP.columns || tz >= CITY_MAP.rows) continue;
        const key = `${tx}_${tz}`;
        wanted.add(key);
        if (!cityTiles.has(key) && !pendingCityTiles.has(key)) {
          requests.push(requestCityTile(tx, tz).catch((error) => {
            console.warn('City tile could not be streamed:', key, error);
            toast(`بخش ${key} نقشه بارگذاری نشد`);
          }));
        }
      }
    }
    for (const key of cityTiles.keys()) {
      if (!wanted.has(key)) removeCityTile(key);
    }
    if (requests.length) Promise.allSettled(requests);
  }
  // The initial neighborhood is ready; streaming updates begin after the player car is created.

  // The original procedural city was intentionally replaced by the supplied
  // Los Santos environment. Vehicle, controls and driving logic remain intact.
  // Player vehicle: the supplied GLB is the only selectable vehicle.
  const car = new THREE.Group();
  const gltfLoader = new GLTFLoader();
  const vehicleAsset = await new Promise((resolve, reject) => {
    gltfLoader.load('./assets/2000s-sport-compact-car.glb', resolve, undefined, reject);
  });
  const vehicleModel = vehicleAsset?.scene || vehicleAsset?.scenes?.[0];
  if (!vehicleModel) throw new Error('مدل ماشین بارگذاری شد اما صحنه سه‌بعدی داخل فایل GLB پیدا نشد.');
  vehicleModel.scale.setScalar(2.45);
  vehicleModel.updateMatrixWorld(true);
  const vehicleBounds = new THREE.Box3().setFromObject(vehicleModel);
  const vehicleCenter = vehicleBounds.getCenter(new THREE.Vector3());
  vehicleModel.position.x -= vehicleCenter.x;
  vehicleModel.position.z -= vehicleCenter.z;
  vehicleModel.position.y -= vehicleBounds.min.y;
  // The supplied GLB has its front bumper/headlights facing local +Z.
  // The driving physics, steering, and cameras use local -Z as forward,
  // so rotate only the visual model by 180 degrees to align front-to-front.
  vehicleModel.rotation.y = Math.PI;
  vehicleModel.updateMatrixWorld(true);
  vehicleModel.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
    const upgradedMaterials = sourceMaterials.map((source) => {
      // Keep the GLTFLoader-created material class and all original textures.
      // MeshPhysicalMaterial.copy() expects physical-only Vector2 fields such as
      // clearcoatNormalScale on the source; a GLB PBR material may not have them.
      // Cloning the source avoids that incompatible copy and safely preserves maps.
      const material = source && typeof source.clone === 'function'
        ? source.clone()
        : new THREE.MeshStandardMaterial({ color: 0x9aa3aa, roughness: 0.48, metalness: 0.22 });
      material.roughness = Math.min(source?.roughness ?? material.roughness ?? 0.72, 0.44);
      material.metalness = Math.min(source?.metalness ?? material.metalness ?? 0.25, 0.48);
      if ('envMapIntensity' in material) material.envMapIntensity = 1.25;
      if (material.map) material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      material.needsUpdate = true;
      return material;
    });
    object.material = Array.isArray(object.material) ? upgradedMaterials : upgradedMaterials[0];
  });
  car.add(vehicleModel);

  // Subtle front/rear LED details supplement the single-piece supplied GLB.
  // The model remains the original car; these lights are separate visual accents.
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xe7f2ff, emissive: 0x9fcaff, emissiveIntensity: 1.15, roughness: 0.22, metalness: 0.1 });
  const brakeLightMat = new THREE.MeshStandardMaterial({ color: 0xff2525, emissive: 0x9f0810, emissiveIntensity: 0.65, roughness: 0.3 });
  const headlightMeshes = [];
  const brakeLightMeshes = [];
  for (const side of [-1, 1]) {
    const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.045), headlightMat);
    headlight.position.set(side * 0.67, 0.48, -2.18);
    headlight.castShadow = false;
    car.add(headlight); headlightMeshes.push(headlight);
    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.05), brakeLightMat);
    tailLight.position.set(side * 0.66, 0.49, 2.19);
    tailLight.castShadow = false;
    car.add(tailLight); brakeLightMeshes.push(tailLight);
  }
  car.position.set(0, sampleCityHeight(0, 0) ?? 0, 0);
  car.rotation.set(0, 0, 0);
  scene.add(car);
  updateCityStreaming(true);

  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(2.55, 48),
    new THREE.MeshBasicMaterial({ color: 0x080c11, transparent: true, opacity: 0.2, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.035;
  shadowPlane.scale.set(1.05, 1.9, 1);
  car.add(shadowPlane);

  // The old demo traffic drove on a synthetic grid and is disabled on the Los Santos road network.
  // Route-following AI can be added later using the imported road graph.
  const trafficCars = [];
  function updateTraffic() {}

  // Engine sound is synthesized locally after the start-button gesture; no audio
  // file or autoplay permission is required. A short filtered noise plays on impact.
  const engineAudio = { context: null, oscillator: null, harmonic: null, filter: null, gain: null };
  function startEngineAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      if (!engineAudio.context) {
        const context = new AudioContextClass();
        const oscillator = context.createOscillator();
        const harmonic = context.createOscillator();
        const filter = context.createBiquadFilter();
        const gain = context.createGain();
        oscillator.type = 'sawtooth';
        harmonic.type = 'triangle';
        filter.type = 'lowpass';
        filter.frequency.value = 230;
        gain.gain.value = 0.0001;
        oscillator.connect(filter);
        harmonic.connect(filter);
        filter.connect(gain);
        gain.connect(context.destination);
        oscillator.start();
        harmonic.start();
        engineAudio.context = context;
        engineAudio.oscillator = oscillator;
        engineAudio.harmonic = harmonic;
        engineAudio.filter = filter;
        engineAudio.gain = gain;
      }
      const resume = engineAudio.context.resume();
      if (resume && typeof resume.catch === 'function') resume.catch(() => {});
    } catch (error) {
      console.warn('Engine audio is unavailable:', error);
    }
  }
  function updateEngineAudio() {
    if (!engineAudio.context || !engineAudio.gain) return;
    const now = engineAudio.context.currentTime;
    const speedRatio = THREE.MathUtils.clamp(Math.abs(speed) / 58, 0, 1);
    const rpmTone = 48 + speedRatio * 125 + (input.throttle > 0 ? 24 : 0);
    engineAudio.oscillator.frequency.setTargetAtTime(rpmTone, now, 0.08);
    engineAudio.harmonic.frequency.setTargetAtTime(rpmTone * 0.5, now, 0.08);
    engineAudio.filter.frequency.setTargetAtTime(170 + speedRatio * 420, now, 0.1);
    engineAudio.gain.gain.setTargetAtTime(paused ? 0.0001 : 0.0035 + speedRatio * 0.018, now, 0.12);
  }
  let lastImpactSound = 0;
  function playImpactSound() {
    if (!engineAudio.context) return;
    const nowMs = performance.now();
    if (nowMs - lastImpactSound < 650) return;
    lastImpactSound = nowMs;
    const context = engineAudio.context;
    const length = Math.max(1, Math.floor(context.sampleRate * 0.14));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = 760;
    gain.gain.setValueAtTime(0.035, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.14);
    source.connect(filter); filter.connect(gain); gain.connect(context.destination);
    source.start(); source.stop(context.currentTime + 0.15);
  }

  // Subtle lane-side markings and a central roundabout landmark.
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 10.5, 0.16, 48), mat(0x4c555b, 0.8, 0.15));
  plaza.position.set(120, 0.16, 120); plaza.receiveShadow = true; scene.add(plaza);
  const plazaRing = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.14, 8, 64), chromeMat);
  plazaRing.rotation.x = Math.PI / 2; plazaRing.position.set(120, 0.28, 120); scene.add(plazaRing);
  const centerPlanter = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 1.1, 24), mat(0x303b36, 0.95));
  centerPlanter.position.set(120, 0.72, 120); scene.add(centerPlanter);
  addTree(120, 120, 0.72);

  // Driving simulation.
  const keys = Object.create(null);
  const input = { steer: 0, throttle: 0, brake: false, handbrake: false, left: false, right: false, forward: false, reverse: false };
  let speed = 0;
  let paused = true;
  let cameraMode = 1; // Default: chase camera. 0: first person, 1: chase, 2: cinematic
  let cameraYaw = 0;
  let lastToast = 0;
  let lastMapPaint = 0;
  const clock = new THREE.Clock();
  const mapCanvas = $('minimap');
  const mapCtx = mapCanvas.getContext('2d');

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(lastToast);
    lastToast = setTimeout(() => el.classList.remove('show'), 2200);
  }

  $('vehicle-name').textContent = '2000s SPORT COMPACT';
  const startDescription = document.querySelector('.start-description');
  if (startDescription) startDescription.textContent = 'در خیابان‌های سه‌بعدی لس‌سانتوس رانندگی کن؛ محدوده‌های شهر هنگام حرکت به‌صورت هوشمند بارگذاری می‌شوند.';
  const startFootnote = document.querySelector('.start-footnote');
  if (startFootnote) startFootnote.textContent = 'LOS SANTOS · STREAMING OPEN WORLD';


  function setPaused(value) {
    paused = value;
    $('pause-screen').classList.toggle('visible', value && !$('start-screen').classList.contains('visible'));
    $('hud').classList.toggle('hidden', value || $('start-screen').classList.contains('visible'));
    $('touch-controls').classList.toggle('hidden', value || $('start-screen').classList.contains('visible'));
    if (!value) clock.getDelta();
  }

  function resetCar() {
    car.position.set(0, sampleCityHeight(0, 0) ?? 0, 0);
    car.rotation.set(0, 0, 0);
    speed = 0;
    toast('به نقطه شروع برگشتی');
  }

  function setCameraMode() {
    cameraMode = (cameraMode + 1) % 3;
    const labels = ['نمای اول‌شخص', 'نمای تعقیبی', 'نمای سینمایی'];
    toast(labels[cameraMode]);
  }

  window.addEventListener('keydown', (event) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    keys[event.code] = true;
    if (event.code === 'Escape') {
      if ($('start-screen').classList.contains('visible')) return;
      setPaused(!paused);
    }
    if (!event.repeat && event.code === 'KeyC') setCameraMode();
    if (!event.repeat && event.code === 'KeyR') resetCar();
  });
  window.addEventListener('keyup', (event) => { keys[event.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; input.left = input.right = input.forward = input.reverse = input.brake = false; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      for (const k in keys) keys[k] = false;
      input.left = input.right = input.forward = input.reverse = input.brake = false;
      if (!paused) setPaused(true);
    }
  });

  $('start-button').addEventListener('click', () => {
    startEngineAudio();
    $('start-screen').classList.remove('visible');
    $('hud').classList.remove('hidden');
    if (window.matchMedia('(pointer: coarse)').matches) $('touch-controls').classList.remove('hidden');
    paused = false;
    clock.getDelta();
    toast('W گاز · S دنده عقب · A/D فرمان · C دوربین');
  });
  $('pause-button').addEventListener('click', () => setPaused(true));
  $('resume-button').addEventListener('click', () => setPaused(false));
  $('restart-button').addEventListener('click', () => { resetCar(); setPaused(false); });
  $('camera-button').addEventListener('click', setCameraMode);

  // Touch input, also works with a mouse on desktop.
  const touchButtons = document.querySelectorAll('[data-control]');
  const touchMap = { left: 'left', right: 'right', forward: 'forward', reverse: 'reverse', brake: 'brake' };
  touchButtons.forEach(button => {
    const control = touchMap[button.dataset.control];
    const down = (e) => { e.preventDefault(); button.setPointerCapture?.(e.pointerId); input[control] = true; };
    const up = (e) => { e.preventDefault(); input[control] = false; };
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('lostpointercapture', up);
  });

  function readControls() {
    const left = Boolean(keys.KeyA || keys.ArrowLeft || input.left);
    const right = Boolean(keys.KeyD || keys.ArrowRight || input.right);
    const forward = Boolean(keys.KeyW || keys.ArrowUp || input.forward);
    const reverse = Boolean(keys.KeyS || keys.ArrowDown || input.reverse);
    input.steer = (left ? 1 : 0) + (right ? -1 : 0); // Positive yaw points the nose left in this world.
    input.throttle = forward === reverse ? 0 : forward ? 1 : -1;
    input.brake = Boolean(input.brake);
    input.handbrake = Boolean(keys.Space);
  }

  function updateCar(dt) {
    readControls();
    const maxForward = 58;
    const maxReverse = 13;
    const acceleration = 22;
    const serviceBrake = 38;
    const reverseAcceleration = 10;

    // W accelerates, S brakes first and then selects reverse. The touch brake
    // is a normal brake; Space remains a stronger handbrake.
    if (input.brake) {
      speed = THREE.MathUtils.damp(speed, 0, 7.5, dt);
    } else if (input.throttle > 0) {
      speed = speed < 0 ? Math.min(0, speed + serviceBrake * dt) : speed + acceleration * dt;
    } else if (input.throttle < 0) {
      speed = speed > 0 ? Math.max(0, speed - serviceBrake * dt) : speed - reverseAcceleration * dt;
    } else if (input.handbrake) {
      speed *= Math.exp(-5.2 * dt);
    } else {
      speed *= Math.exp(-0.82 * dt);
    }
    speed = THREE.MathUtils.clamp(speed, -maxReverse, maxForward);
    if (Math.abs(speed) < 0.035 && input.throttle === 0) speed = 0;

    // Corrected sign: A/left must rotate the nose toward world-left, D/right
    // toward world-right. Reverse steering naturally mirrors the travel arc.
    const speedFactor = THREE.MathUtils.clamp(Math.abs(speed) / 19, 0.16, 1.0);
    const highSpeedLimit = THREE.MathUtils.clamp(1.18 - Math.abs(speed) / 95, 0.55, 1.12);
    const steeringResponse = input.steer * 1.48 * speedFactor * highSpeedLimit * dt * (speed >= 0 ? 1 : -1);
    car.rotation.y += steeringResponse;

    const previousPosition = car.position.clone();
    const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion);
    car.position.addScaledVector(forwardDir, speed * dt);

    // Low-cost AABB collision against static Los Santos buildings and props.
    let hitObstacle = false;
    const carHalfWidth = 1.15;
    const carHalfLength = 2.25;
    const carBottom = car.position.y + 0.12;
    const carTop = car.position.y + 2.35;
    for (const b of cityCollisionBounds) {
      if (carTop < b.minY || carBottom > b.maxY) continue;
      if (car.position.x + carHalfWidth > b.minX && car.position.x - carHalfWidth < b.maxX &&
          car.position.z + carHalfLength > b.minZ && car.position.z - carHalfLength < b.maxZ) {
        hitObstacle = true;
        break;
      }
    }
    if (!hitObstacle) {
      for (const traffic of trafficCars) {
        const dx = car.position.x - traffic.group.position.x;
        const dz = car.position.z - traffic.group.position.z;
        if (dx * dx + dz * dz < 4.1 * 4.1) {
          hitObstacle = true;
          break;
        }
      }
    }
    if (hitObstacle) {
      playImpactSound();
      car.position.copy(previousPosition);
      speed *= -0.11;
      car.rotation.z = THREE.MathUtils.clamp(car.rotation.z + input.steer * 0.012, -0.05, 0.05);
    }

    const oldX = car.position.x, oldZ = car.position.z;
    car.position.x = THREE.MathUtils.clamp(car.position.x, CITY_MAP.minX + 8, CITY_MAP.maxX - 8);
    car.position.z = THREE.MathUtils.clamp(car.position.z, CITY_MAP.minZ + 8, CITY_MAP.maxZ - 8);
    if (oldX !== car.position.x || oldZ !== car.position.z) speed *= -0.1;

    const sampledGround = sampleCityHeight(car.position.x, car.position.z);
    if (sampledGround !== null) {
      car.position.y = THREE.MathUtils.damp(car.position.y, sampledGround, 13, dt);
    }
    const bodyRoll = -input.steer * Math.min(Math.abs(speed) / 58, 1) * 0.032;
    car.rotation.z = THREE.MathUtils.damp(car.rotation.z, bodyRoll, 5, dt);
    const braking = input.brake || input.handbrake || (input.throttle < 0 && speed > 0.2);
    brakeLightMat.emissiveIntensity = braking ? 2.6 : 0.65;
    $('speed-value').textContent = String(Math.round(Math.abs(speed) * 3.6)).padStart(3, '0');
  }

  function updateCamera(dt) {
    const yaw = car.rotation.y + cameraYaw;
    let localCamera;
    let localLook;
    if (cameraMode === 0) {
      // First-person driver view, positioned behind the windshield.
      localCamera = new THREE.Vector3(0, 1.22, 0.28);
      localLook = new THREE.Vector3(0, 1.25, -24);
    } else if (cameraMode === 1) {
      localCamera = new THREE.Vector3(0, 4.35, 10.4);
      localLook = new THREE.Vector3(0, 1.05, -2.1);
    } else {
      localCamera = new THREE.Vector3(0, 10.5, 19.5);
      localLook = new THREE.Vector3(0, 1.0, -1.5);
    }
    localCamera.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    localLook.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const targetPos = car.position.clone().add(localCamera);
    const look = car.position.clone().add(localLook);
    camera.position.lerp(targetPos, 1 - Math.exp(-7.5 * dt));
    camera.lookAt(look);
    sun.position.set(car.position.x - 230, car.position.y + 330, car.position.z - 170);
    sun.target.position.copy(car.position);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }

    function drawMinimap() {
    const ctx = mapCtx;
    const w = mapCanvas.width, h = mapCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#101a25';
    ctx.fillRect(0, 0, w, h);
    const cellW = w / CITY_MAP.columns;
    const cellH = h / CITY_MAP.rows;
    for (let x = 0; x < CITY_MAP.columns; x++) {
      for (let z = 0; z < CITY_MAP.rows; z++) {
        const key = `${x}_${z}`;
        ctx.fillStyle = cityTiles.has(key) ? '#31565b' : '#1a2934';
        ctx.fillRect(x * cellW + 1, h - (z + 1) * cellH + 1, cellW - 2, cellH - 2);
        ctx.strokeStyle = 'rgba(220,235,240,.12)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x * cellW + 1, h - (z + 1) * cellH + 1, cellW - 2, cellH - 2);
      }
    }
    const px = THREE.MathUtils.clamp((car.position.x - CITY_MAP.minX) / (CITY_MAP.maxX - CITY_MAP.minX), 0, 1) * w;
    const py = h - THREE.MathUtils.clamp((car.position.z - CITY_MAP.minZ) / (CITY_MAP.maxZ - CITY_MAP.minZ), 0, 1) * h;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-car.rotation.y);
    ctx.fillStyle = '#f0d19b';
    ctx.shadowColor = '#f0d19b';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LOS SANTOS', 7, 13);
    ctx.strokeStyle = 'rgba(255,255,255,.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 800 ? 1.25 : 1.75));
    renderer.setSize(width, height);
  }
  window.addEventListener('resize', resize);

  // First render and loading screen handoff.
  updateCamera(1 / 60);
  renderer.render(scene, camera);
  $('loading').classList.add('done');

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.04);
    updateCityStreaming();
    if (!paused) {
      updateTraffic(dt);
      updateCar(dt);
      updateCamera(dt);
      if (performance.now() - lastMapPaint > 140) {
        drawMinimap();
        lastMapPaint = performance.now();
      }
    }
    updateEngineAudio();
    renderer.render(scene, camera);
  }
  animate();
}

boot().catch((error) => {
  console.error('CITY DRIVE boot failed:', error);
  $('loading')?.classList.add('done');
  $('error-message')?.classList.remove('hidden');
  const details = $('error-details');
  if (details) {
    const message = error?.message || String(error);
    const isNetwork = /fetch|network|import|load|failed|resolve/i.test(message);
    details.textContent = message + (isNetwork ? ' — اتصال اینترنت و دسترسی مرورگر به jsDelivr را بررسی کن؛ فایل GLB نیز باید در پوشه assets باشد.' : ' اگر خطا ادامه داشت، مرورگر را به‌روز کن و Hardware Acceleration را فعال کن.');
  }
});
