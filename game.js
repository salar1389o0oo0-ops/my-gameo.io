import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const $ = (id) => document.getElementById(id);

function setLoadingCopy(message) {
  const element = $('loading-copy');
  if (element) element.textContent = message;
}

function withTimeout(promise, milliseconds, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${milliseconds}ms`)), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function boot() {
  const provider = window.CITY_DRIVE_THREE_PROVIDER || 'CDN انتخاب‌شده';
  setLoadingCopy(`در حال راه‌اندازی موتور سه‌بعدی از ${provider}...`);
  const gltfLoader = new GLTFLoader();

  const canvas = /** @type {HTMLCanvasElement | null} */ ($('game-canvas'));
  if (!canvas) throw new Error('عنصر canvas بازی در index.html پیدا نشد.');
  const webgl2 = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!webgl2) {
    throw new Error('مرورگر یا کارت گرافیک شما از WebGL 2 پشتیبانی نمی‌کند. از Chrome یا Edge به‌روز استفاده کن و Hardware Acceleration را روشن کن.');
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb9c9d6);
  scene.fog = new THREE.FogExp2(0xc8d7e1, 0.00028);

  const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;
  const renderer = new THREE.WebGLRenderer({ canvas, context: webgl2, antialias: true, powerPreference: 'high-performance' });
  window.CITY_DRIVE_MODE = '3d-webgl';
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = true;
  let renderLoopStopped = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    renderLoopStopped = true;
    window.CITY_DRIVE_SHOW_3D_ERROR?.('اتصال WebGL از دست رفت. صفحه را دوباره بارگذاری کن تا صحنهٔ سه‌بعدی از نو ساخته شود.');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    window.CITY_DRIVE_SHOW_3D_ERROR?.('WebGL بازیابی شد؛ برای ساخت دوبارهٔ رندر سه‌بعدی، صفحه را Reload کن.');
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.setClearColor(0xa6b6c5, 1);

  // Phase 3: load the supplied HDR environment for the visible sky and PBR reflections.
  let hdrSkyReady = false;
  let hdrTexture = null;
  try {
    setLoadingCopy('در حال بارگیری آسمان HDR...');
    hdrTexture = await withTimeout(new RGBELoader().loadAsync('./assets/sky/kloofendal_43d_clear_puresky_1k.hdr'), 12000, 'HDR sky');
    hdrTexture.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = hdrTexture;
    const environmentGenerator = new THREE.PMREMGenerator(renderer);
    try {
      environmentGenerator.compileEquirectangularShader();
      scene.environment = environmentGenerator.fromEquirectangular(hdrTexture).texture;
      hdrSkyReady = true;
    } finally {
      environmentGenerator.dispose();
    }
  } catch (hdrError) {
    scene.background = new THREE.Color(0xb9c9d6);
    hdrTexture?.dispose?.();
    console.warn('HDR sky unavailable; using the procedural sky fallback.', hdrError);
  }

  const daySkyBackground = scene.background;
  let proceduralSkyMaterial = null;
  const camera = new THREE.PerspectiveCamera(63, window.innerWidth / window.innerHeight, 0.1, 1800);
  camera.position.set(0, 7, 15);

  const hemi = new THREE.HemisphereLight(0xdce9f4, 0x35412f, 1.22);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffedcf, 3.0);
  sun.position.set(-230, 330, -170);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  // Tight shadow frustum: the previous 920m-wide camera made shadows almost invisible.
  // The light and target are re-centered around the player while driving.
  sun.shadow.camera.left = -112;
  sun.shadow.camera.right = 112;
  sun.shadow.camera.top = 112;
  sun.shadow.camera.bottom = -112;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 430;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00016;
  sun.shadow.normalBias = 0.018;
  sun.shadow.radius = isMobile ? 3 : 4;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0x9ab8d5, 0.38);
  fill.position.set(210, 100, 240);
  scene.add(fill);
  const moonLight = new THREE.DirectionalLight(0x9bb7e8, 0);
  moonLight.position.set(180, 240, 190);
  moonLight.castShadow = false;
  scene.add(moonLight);

  function makeRadialTexture(inner, outer, size = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const cx = size / 2, cy = size / 2;
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, size / 2);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(0.45, inner);
    gradient.addColorStop(1, outer);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  const glowTexture = makeRadialTexture('rgba(255,244,215,.95)', 'rgba(255,244,215,0)', 256);
  const cloudTexture = makeRadialTexture('rgba(255,255,255,.95)', 'rgba(255,255,255,0)', 256);
  const dustTexture = makeRadialTexture('rgba(255,249,230,.9)', 'rgba(255,249,230,0)', 128);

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
  const concreteTexture = makeGrainTexture('#777b78', '#d2d0c8', 3800, 8, 8);
  // Phase 1: use the supplied Grass001 PBR maps on the full terrain plane.
  let groundMat = new THREE.MeshStandardMaterial({ color: 0x777c70, roughness: 1, map: concreteTexture });
  try {
    setLoadingCopy('در حال بارگیری تکسچرهای چمن و زمین...');
    const textureLoader = new THREE.TextureLoader();
    const [grassColorMap, grassAoMap, grassRoughnessMap, grassNormalMap] = await withTimeout(Promise.all([
      textureLoader.loadAsync('./assets/terrain/Grass001_1K-JPG_Color.jpg'),
      textureLoader.loadAsync('./assets/terrain/Grass001_1K-JPG_AmbientOcclusion.jpg'),
      textureLoader.loadAsync('./assets/terrain/Grass001_1K-JPG_Roughness.jpg'),
      textureLoader.loadAsync('./assets/terrain/Grass001_1K-JPG_NormalGL.jpg')
    ]), 15000, 'Grass PBR textures');
    for (const texture of [grassColorMap, grassAoMap, grassRoughnessMap, grassNormalMap]) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(78, 78);
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }
    grassColorMap.colorSpace = THREE.SRGBColorSpace;
    groundMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: grassColorMap,
      aoMap: grassAoMap,
      aoMapIntensity: 0.42,
      roughnessMap: grassRoughnessMap,
      normalMap: grassNormalMap,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughness: 1
    });
  } catch (grassError) {
    console.warn('Grass PBR maps unavailable; using the procedural ground fallback.', grassError);
  }
  // Polished metal used by the central plaza ring (was missing in Alpha 1.1).
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xb9c4cc,
    metalness: 0.88,
    roughness: 0.2,
    envMapIntensity: 1.15
  });

  // Procedural sky remains as a reliable fallback if the supplied HDR file cannot load.
  if (!hdrSkyReady) {
    const skyCanvas = document.createElement('canvas'); skyCanvas.width = 1024; skyCanvas.height = 512;
    const skyCtx = skyCanvas.getContext('2d');
    const skyGradient = skyCtx.createLinearGradient(0, 0, 0, 512);
    skyGradient.addColorStop(0, '#52718f'); skyGradient.addColorStop(.48, '#a8c0d0'); skyGradient.addColorStop(.78, '#e1c9a7'); skyGradient.addColorStop(1, '#e9d8bd');
    skyCtx.fillStyle = skyGradient; skyCtx.fillRect(0, 0, 1024, 512);
    const sunGlow = skyCtx.createRadialGradient(690, 250, 8, 690, 250, 190);
    sunGlow.addColorStop(0, 'rgba(255,238,202,.72)'); sunGlow.addColorStop(1, 'rgba(255,238,202,0)');
    skyCtx.fillStyle = sunGlow; skyCtx.fillRect(470, 40, 440, 420);
    const skyTexture = new THREE.CanvasTexture(skyCanvas); skyTexture.colorSpace = THREE.SRGBColorSpace;
    const skyGeo = new THREE.SphereGeometry(1800, 64, 32);
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.BackSide, fog: false });
    proceduralSkyMaterial = skyMat;
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.position.y = -60;
    scene.add(sky);
  }

  const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.7,
    color: 0xffe6bf
  }));
  sunHalo.position.set(670, 230, -420);
  sunHalo.scale.set(300, 300, 1);
  scene.add(sunHalo);

  const cloudGroup = new THREE.Group();
  scene.add(cloudGroup);
  const cloudMaterials = [
    new THREE.SpriteMaterial({ map: cloudTexture, transparent: true, depthWrite: false, opacity: 0.26, color: 0xffffff }),
    new THREE.SpriteMaterial({ map: cloudTexture, transparent: true, depthWrite: false, opacity: 0.18, color: 0xf2f6ff })
  ];
  const cloudData = [];
  for (let i = 0; i < 18; i++) {
    const sprite = new THREE.Sprite(cloudMaterials[i % cloudMaterials.length]);
    const scale = 130 + Math.random() * 180;
    sprite.scale.set(scale * (1.55 + Math.random() * 0.5), scale * (0.65 + Math.random() * 0.2), 1);
    sprite.position.set(-720 + Math.random() * 1440, 170 + Math.random() * 150, -680 + Math.random() * 300);
    sprite.material.rotation = Math.random() * Math.PI;
    cloudGroup.add(sprite);
    cloudData.push({
      sprite,
      vx: 1.8 + Math.random() * 2.7,
      drift: (Math.random() - 0.5) * 0.45,
      baseY: sprite.position.y,
      phase: Math.random() * Math.PI * 2
    });
  }

  const dustGeo = new THREE.BufferGeometry();
  const dustCount = 250;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustOffsets = [];
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3 + 0] = -620 + Math.random() * 1240;
    dustPositions[i * 3 + 1] = 2.0 + Math.random() * 10;
    dustPositions[i * 3 + 2] = -620 + Math.random() * 1240;
    dustOffsets.push({
      seed: Math.random() * Math.PI * 2,
      speed: 0.12 + Math.random() * 0.35,
      lift: 0.3 + Math.random() * 0.7
    });
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    map: dustTexture,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.18,
    color: 0xfdf6e3,
    size: 2.6,
    sizeAttenuation: true
  });
  const dustField = new THREE.Points(dustGeo, dustMat);
  scene.add(dustField);

  const groundGeometry = new THREE.PlaneGeometry(1700, 1700);
  groundGeometry.setAttribute('uv2', groundGeometry.attributes.uv);
  const ground = new THREE.Mesh(groundGeometry, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  scene.add(ground);

  // Kenney City Kit Roads grid. The old hand-built asphalt slabs, curbs,
  // lane dashes and crosswalk boxes were removed; modular road GLBs are laid
  // out as a clean 48m tile network immediately after their templates load.
  const roadPositions = [-600, -360, -120, 120, 360, 600];
  const roadTileSize = 48;
  const roadTileCenters = [];
  for (let value = -648; value <= 648; value += roadTileSize) roadTileCenters.push(value);

  // Kenney GLB assets: shared instancing keeps the imported city light on draw calls.
  function addInstancedAsset(source, instances, castShadow = true, receiveShadow = castShadow) {
    if (!source || !instances.length) return;
    source.updateMatrixWorld(true);
    const inverseRoot = source.matrixWorld.clone().invert();
    const localMeshes = [];
    source.traverse((object) => {
      if (object.isMesh) {
        localMeshes.push({ geometry: object.geometry, material: object.material, localMatrix: inverseRoot.clone().multiply(object.matrixWorld) });
      }
    });
    const placement = new THREE.Object3D();
    for (const part of localMeshes) {
      const batch = new THREE.InstancedMesh(part.geometry, part.material, instances.length);
      batch.castShadow = castShadow;
      batch.receiveShadow = receiveShadow;
      batch.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      instances.forEach((entry, index) => {
        placement.position.set(entry.x, entry.y ?? 0, entry.z);
        placement.rotation.set(0, entry.rotation || 0, 0);
        const uniformScale = entry.scale ?? 1;
        placement.scale.set(
          entry.scaleX ?? uniformScale,
          entry.scaleY ?? uniformScale,
          entry.scaleZ ?? uniformScale
        );
        placement.updateMatrix();
        batch.setMatrixAt(index, placement.matrix.clone().multiply(part.localMatrix));
      });
      batch.instanceMatrix.needsUpdate = true;
      batch.computeBoundingSphere();
      scene.add(batch);
    }
  }

  function makeNormalizedAssetTemplate(gltfScene, targetHeight) {
    const wrapper = new THREE.Group();
    const model = gltfScene;
    model.visible = true;
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    if (![size.x, size.y, size.z].every(Number.isFinite) || size.y < 0.001) {
      throw new Error('Kenney model has invalid or empty bounds.');
    }
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = targetHeight / size.y;
    model.scale.multiplyScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    model.traverse((object) => {
      if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; }
    });
    wrapper.add(model);
    wrapper.updateMatrixWorld(true);
    return { source: wrapper, width: size.x * scale, depth: size.z * scale, height: targetHeight };
  }

  async function loadKenneyTemplate(url, targetHeight, label) {
    try {
      const asset = await withTimeout(gltfLoader.loadAsync(url), 16000, label);
      return makeNormalizedAssetTemplate(asset.scene, targetHeight);
    } catch (assetError) {
      console.warn(`Kenney asset ${label} unavailable; skipping this model.`, assetError);
      return null;
    }
  }

  setLoadingCopy('در حال بارگیری ساختمان‌ها و وسایل خیابانی Kenney...');
  const cityModelManifest = {
    suburbanA: { url: './assets/kenney/suburban/building-type-a.glb', height: 27, kind: 'suburban' },
    suburbanD: { url: './assets/kenney/suburban/building-type-d.glb', height: 29, kind: 'suburban' },
    suburbanF: { url: './assets/kenney/suburban/building-type-f.glb', height: 30, kind: 'suburban' },
    suburbanH: { url: './assets/kenney/suburban/building-type-h.glb', height: 25, kind: 'suburban' },
    suburbanM: { url: './assets/kenney/suburban/building-type-m.glb', height: 28, kind: 'suburban' },
    suburbanN: { url: './assets/kenney/suburban/building-type-n.glb', height: 32, kind: 'suburban' },
    suburbanQ: { url: './assets/kenney/suburban/building-type-q.glb', height: 27, kind: 'suburban' },
    suburbanS: { url: './assets/kenney/suburban/building-type-s.glb', height: 30, kind: 'suburban' },
    suburbanT: { url: './assets/kenney/suburban/building-type-t.glb', height: 29, kind: 'suburban' },
    commercialA: { url: './assets/kenney/commercial/building-a.glb', height: 37, kind: 'commercial' },
    commercialC: { url: './assets/kenney/commercial/building-c.glb', height: 34, kind: 'commercial' },
    commercialE: { url: './assets/kenney/commercial/building-e.glb', height: 38, kind: 'commercial' },
    commercialG: { url: './assets/kenney/commercial/building-g.glb', height: 43, kind: 'commercial' },
    commercialI: { url: './assets/kenney/commercial/building-i.glb', height: 46, kind: 'commercial' },
    commercialK: { url: './assets/kenney/commercial/building-k.glb', height: 50, kind: 'commercial' },
    commercialM: { url: './assets/kenney/commercial/building-m.glb', height: 58, kind: 'commercial' },
    commercialN: { url: './assets/kenney/commercial/building-n.glb', height: 55, kind: 'commercial' },
    skyscraperA: { url: './assets/kenney/commercial/building-skyscraper-a.glb', height: 72, kind: 'skyscraper' },
    skyscraperB: { url: './assets/kenney/commercial/building-skyscraper-b.glb', height: 88, kind: 'skyscraper' },
    skyscraperD: { url: './assets/kenney/commercial/building-skyscraper-d.glb', height: 98, kind: 'skyscraper' }
  };
  const cityBuildingTemplates = {};
  await Promise.all(Object.entries(cityModelManifest).map(async ([key, spec]) => {
    const template = await loadKenneyTemplate(spec.url, spec.height, key);
    if (template) cityBuildingTemplates[key] = { ...template, kind: spec.kind };
  }));

  const roadModelManifest = {
    streetLamp: { file: 'light-curved.glb', height: 8.7 },
    squareLamp: { file: 'light-square.glb', height: 8.5 },
    powerPole: { file: 'electricity-pole.glb', height: 9.5 },
    trafficLight: { file: 'traffic-light.glb', height: 5.8 },
    stopSign: { file: 'road-sign-stop.glb', height: 4.8 },
    warningSign: { file: 'road-sign-warning.glb', height: 4.8 },
    streetSign: { file: 'road-sign-street.glb', height: 4.6 }
  };
  const roadPropTemplates = {};
  await Promise.all(Object.entries(roadModelManifest).map(async ([key, spec]) => {
    const template = await loadKenneyTemplate(`./assets/kenney/roads/${spec.file}`, spec.height, spec.file);
    if (template) roadPropTemplates[key] = template;
  }));

  // The actual Kenney City Kit Roads surfaces replace the previous primitive road boxes.
  const roadTileManifest = {
    straight: 'road-straight.glb',
    crossroad: 'road-crossroad.glb',
    crossing: 'road-crossing.glb',
    roundabout: 'road-roundabout.glb',
    bridge: 'road-bridge.glb'
  };
  const roadTileTemplates = {};
  await Promise.all(Object.entries(roadTileManifest).map(async ([key, file]) => {
    try {
      const asset = await withTimeout(gltfLoader.loadAsync(`./assets/kenney/roads/${file}`), 14000, file);
      asset.scene.traverse((object) => {
        if (object.isMesh) {
          object.castShadow = false;
          object.receiveShadow = true;
        }
      });
      roadTileTemplates[key] = asset.scene;
    } catch (roadError) {
      console.warn(`Kenney road tile ${file} could not be loaded.`, roadError);
    }
  }));

  const roadStraightX = [];
  const roadStraightZ = [];
  const roadCrossingX = [];
  const roadCrossingZ = [];
  const roadCrossroads = [];
  const roadBridges = [];
  const roundaboutCenter = { x: 120, z: 120 };
  const isRoundaboutFootprint = (x, z) =>
    Math.abs(x - roundaboutCenter.x) <= roadTileSize + 0.01 &&
    Math.abs(z - roundaboutCenter.z) <= roadTileSize + 0.01;

  // Horizontal avenues: one square tile per 48m, with a zebra crossing before each junction.
  for (const z of roadPositions) {
    for (const x of roadTileCenters) {
      if (roadPositions.includes(x) || isRoundaboutFootprint(x, z)) continue;
      const isCrossing = roadPositions.includes(x + roadTileSize);
      const entry = { x, y: 0.004, z, scaleX: roadTileSize, scaleY: 1, scaleZ: roadTileSize };
      (isCrossing ? roadCrossingX : roadStraightX).push(entry);
    }
  }

  // Vertical avenues use the same road tile rotated by 90 degrees.
  for (const x of roadPositions) {
    for (const z of roadTileCenters) {
      if (roadPositions.includes(z) || isRoundaboutFootprint(x, z)) continue;
      // A real Kenney bridge replaces the straight tile at the canal crossing.
      if (x === 120 && z === 0 && roadTileTemplates.bridge) {
        roadBridges.push({ x, y: 0.004, z, rotation: Math.PI / 2, scaleX: roadTileSize, scaleY: 1, scaleZ: roadTileSize });
        continue;
      }
      const isCrossing = roadPositions.includes(z + roadTileSize);
      const entry = { x, y: 0.004, z, rotation: Math.PI / 2, scaleX: roadTileSize, scaleY: 1, scaleZ: roadTileSize };
      (isCrossing ? roadCrossingZ : roadStraightZ).push(entry);
    }
  }

  // Four-way Kenney junctions at every crossing except the central roundabout.
  for (const x of roadPositions) {
    for (const z of roadPositions) {
      if (x === roundaboutCenter.x && z === roundaboutCenter.z) continue;
      roadCrossroads.push({ x, y: 0.004, z, scaleX: roadTileSize, scaleY: 1, scaleZ: roadTileSize });
    }
  }

  if (roadTileTemplates.straight) {
    addInstancedAsset(roadTileTemplates.straight, roadStraightX, false, true);
    addInstancedAsset(roadTileTemplates.straight, roadStraightZ, false, true);
  }
  if (roadTileTemplates.crossing) {
    addInstancedAsset(roadTileTemplates.crossing, roadCrossingX, false, true);
    addInstancedAsset(roadTileTemplates.crossing, roadCrossingZ, false, true);
  }
  if (roadTileTemplates.crossroad) addInstancedAsset(roadTileTemplates.crossroad, roadCrossroads, false, true);
  if (roadTileTemplates.bridge) addInstancedAsset(roadTileTemplates.bridge, roadBridges, false, true);
  if (roadTileTemplates.roundabout) {
    addInstancedAsset(roadTileTemplates.roundabout, [{
      x: roundaboutCenter.x, y: 0.004, z: roundaboutCenter.z,
      scaleX: roadTileSize, scaleY: 1, scaleZ: roadTileSize
    }], false, true);
  }

  // Alpha 1.2.2 street finish: continuous concrete footpaths sit just outside
  // Kenney's raised road edges. Instancing keeps the extra street dressing cheap.
  function addBoxInstanceBatch(geometry, material, placements, castShadow = false, receiveShadow = true) {
    if (!placements.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
    const dummy = new THREE.Object3D();
    placements.forEach((entry, index) => {
      dummy.position.set(entry.x, entry.y ?? 0, entry.z);
      dummy.rotation.set(0, entry.rotation || 0, 0);
      const scale = entry.scale ?? 1;
      dummy.scale.set(entry.scaleX ?? scale, entry.scaleY ?? scale, entry.scaleZ ?? scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return mesh;
  }

  const sidewalkMaterial = new THREE.MeshStandardMaterial({ color: 0x92999b, roughness: 0.96, metalness: 0.015 });
  const sidewalkJointMaterial = new THREE.MeshBasicMaterial({ color: 0x727b7e, transparent: true, opacity: 0.48 });
  const sidewalkGeometry = new THREE.BoxGeometry(48, 0.13, 5.0);
  const sidewalkJointGeometry = new THREE.BoxGeometry(0.055, 0.014, 4.72);
  const sidewalkPlacements = [];
  const sidewalkJointPlacements = [];
  // Driveway cuts: remove the five-metre sidewalk slab and its joints exactly
  // where each of the eight freeway ramps crosses the outer city footpath.
  // The old uninterrupted slabs looked like a curb/wall across the ramp mouth.
  const freewayRampSidewalkCuts = [
    { x: -360, z: -627.1 }, { x: 360, z: -627.1 },
    { x: -360, z: 627.1 }, { x: 360, z: 627.1 },
    { x: -627.1, z: -360 }, { x: -627.1, z: 360 },
    { x: 627.1, z: -360 }, { x: 627.1, z: 360 }
  ];
  const isFreewayRampSidewalkCut = (x, z) => freewayRampSidewalkCuts.some((cut) =>
    Math.abs(cut.x - x) < 0.2 && Math.abs(cut.z - z) < 0.2
  );
  for (const z of roadPositions) {
    for (const x of roadTileCenters) {
      for (const side of [-1, 1]) {
        const sideZ = z + side * 27.1;
        if (isFreewayRampSidewalkCut(x, sideZ)) continue;
        sidewalkPlacements.push({ x, y: 0.065, z: sideZ });
        for (const offset of [-16, -8, 0, 8, 16]) {
          sidewalkJointPlacements.push({ x: x + offset, y: 0.137, z: sideZ });
        }
      }
    }
  }
  for (const x of roadPositions) {
    for (const z of roadTileCenters) {
      for (const side of [-1, 1]) {
        const sideX = x + side * 27.1;
        if (isFreewayRampSidewalkCut(sideX, z)) continue;
        sidewalkPlacements.push({ x: sideX, y: 0.065, z, rotation: Math.PI / 2 });
        for (const offset of [-16, -8, 0, 8, 16]) {
          sidewalkJointPlacements.push({ x: sideX, y: 0.137, z: z + offset, rotation: Math.PI / 2 });
        }
      }
    }
  }
  addBoxInstanceBatch(sidewalkGeometry, sidewalkMaterial, sidewalkPlacements, false, true);
  addBoxInstanceBatch(sidewalkJointGeometry, sidewalkJointMaterial, sidewalkJointPlacements, false, false);

  // Subtle lane arrows before junctions make the broad avenues read as designed
  // multi-lane streets rather than featureless slabs. The GLB road tiles remain.
  const laneArrowShape = new THREE.Shape();
  laneArrowShape.moveTo(0, 2.0);
  laneArrowShape.lineTo(0.72, 0.55);
  laneArrowShape.lineTo(0.27, 0.55);
  laneArrowShape.lineTo(0.27, -1.45);
  laneArrowShape.lineTo(-0.27, -1.45);
  laneArrowShape.lineTo(-0.27, 0.55);
  laneArrowShape.lineTo(-0.72, 0.55);
  laneArrowShape.closePath();
  const laneArrowGeometry = new THREE.ShapeGeometry(laneArrowShape);
  laneArrowGeometry.rotateX(-Math.PI / 2); // local arrow points toward -Z
  const laneArrowMaterial = new THREE.MeshBasicMaterial({ color: 0xf2f1e9, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide });
  const laneArrowPlacements = [];
  for (const roadZ of roadPositions) {
    for (const junctionX of roadPositions) {
      if (roadZ === roundaboutCenter.z && junctionX === roundaboutCenter.x) continue;
      laneArrowPlacements.push({ x: junctionX - 78, y: 0.073, z: roadZ - 5.8, rotation: -Math.PI / 2 }); // eastbound
      laneArrowPlacements.push({ x: junctionX + 78, y: 0.073, z: roadZ + 5.8, rotation: Math.PI / 2 });  // westbound
    }
  }
  for (const roadX of roadPositions) {
    for (const junctionZ of roadPositions) {
      if (roadX === roundaboutCenter.x && junctionZ === roundaboutCenter.z) continue;
      laneArrowPlacements.push({ x: roadX + 5.8, y: 0.073, z: junctionZ - 78, rotation: Math.PI }); // southbound in +Z coordinates
      laneArrowPlacements.push({ x: roadX - 5.8, y: 0.073, z: junctionZ + 78, rotation: 0 });     // northbound in -Z coordinates
    }
  }
  addBoxInstanceBatch(laneArrowGeometry, laneArrowMaterial, laneArrowPlacements, false, false);

  // Narrow canal and a Kenney road bridge: it replaces the old flat road tile at (120, 0).
  // The canal sits below the road plane; the bridge remains drivable at the normal vehicle height.
  const canalWater = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 30),
    new THREE.MeshPhysicalMaterial({
      color: 0x397d89, roughness: 0.22, metalness: 0.12,
      clearcoat: 0.72, clearcoatRoughness: 0.18,
      transparent: true, opacity: 0.91, depthWrite: false
    })
  );
  canalWater.rotation.x = -Math.PI / 2;
  canalWater.position.set(120, -0.072, 0);
  canalWater.receiveShadow = true;
  scene.add(canalWater);
  const canalWallMat = mat(0x69716f, 0.94, 0.04);
  const canalWallGeo = new THREE.BoxGeometry(160, 0.72, 1.15);
  for (const bankZ of [-15.5, 15.5]) {
    const bank = new THREE.Mesh(canalWallGeo, canalWallMat);
    bank.position.set(120, 0.16, bankZ);
    bank.castShadow = true;
    bank.receiveShadow = true;
    scene.add(bank);
  }
  // Small stone abutments make the road bridge read clearly from the chase camera.
  const bridgeAbutmentGeo = new THREE.BoxGeometry(2.2, 0.72, 1.55);
  for (const z of [-17.2, 17.2]) {
    const abutment = new THREE.Mesh(bridgeAbutmentGeo, canalWallMat);
    abutment.position.set(120, 0.2, z);
    abutment.castShadow = true;
    abutment.receiveShadow = true;
    scene.add(abutment);
  }

  // Raw overhead-wire segment is intentionally stretched only along its span, not vertically.
  let electricityWireSource = null;
  try {
    const wireAsset = await withTimeout(gltfLoader.loadAsync('./assets/kenney/roads/electricity-wires.glb'), 12000, 'electricity-wires.glb');
    electricityWireSource = wireAsset.scene;
  } catch (wireError) {
    console.warn('Overhead electricity wires unavailable; poles will remain without cables.', wireError);
  }

  // Buildings and collision bounds. Use the real Kenney GLBs when available;
  // retain the original procedural district only as a loading-failure fallback.
  const buildingBounds = [];
  const buildingPalette = [0x555d66, 0x6a6b67, 0x77766f, 0x555c60, 0x857d70, 0x4d5863, 0x777c7d];
  const windowMat = new THREE.MeshStandardMaterial({ color: 0xc5c5b2, emissive: 0xe7bd78, emissiveIntensity: 0.22, roughness: 0.42, metalness: 0.12 });
  const windowGeo = new THREE.PlaneGeometry(3.35, 2.0);
  let windows = null;
  const facadeDummy = new THREE.Object3D();
  let windowIndex = 0;
  let seed = 90713;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  function addBuilding(x, z, width, depth, height) {
    buildingBounds.push({ minX: x - width / 2 - 3.2, maxX: x + width / 2 + 3.2, minZ: z - depth / 2 - 3.2, maxZ: z + depth / 2 + 3.2 });
    const color = buildingPalette[Math.floor(rand() * buildingPalette.length)];
    const bodyMat = mat(color, 0.84, 0.08);
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), bodyMat);
    body.position.set(x, height / 2, z);
    body.castShadow = true; body.receiveShadow = true; scene.add(body);
    const podium = new THREE.Mesh(new THREE.BoxGeometry(width + 1.5, 1.3, depth + 1.5), mat(0x363d43, 0.9));
    podium.position.set(x, 0.65, z); podium.castShadow = true; scene.add(podium);
    const roofBox = new THREE.Mesh(new THREE.BoxGeometry(width * 0.36, 2.0, depth * 0.34), mat(0x454b50, 0.9));
    roofBox.position.set(x + width * 0.18, height + 1, z - depth * 0.12); roofBox.castShadow = true; scene.add(roofBox);

    if (!windows) return;
    const floors = Math.max(2, Math.floor((height - 5) / 4.3));
    const colsFront = Math.max(2, Math.floor(width / 7.5));
    const colsSide = Math.max(2, Math.floor(depth / 7.5));
    for (let f = 0; f < floors; f++) {
      const y = 4.1 + f * 4.25;
      if (y > height - 2) continue;
      for (let c = 0; c < colsFront; c++) {
        const px = x - width / 2 + (c + 0.5) * width / colsFront;
        for (const side of [-1, 1]) {
          facadeDummy.position.set(px, y, z + side * (depth / 2 + 0.025));
          facadeDummy.rotation.set(0, side === 1 ? 0 : Math.PI, 0);
          facadeDummy.scale.set(1, 1, 1); facadeDummy.updateMatrix();
          if (windowIndex < windows.count) windows.setMatrixAt(windowIndex++, facadeDummy.matrix);
        }
      }
      for (let c = 0; c < colsSide; c++) {
        const pz = z - depth / 2 + (c + 0.5) * depth / colsSide;
        for (const side of [-1, 1]) {
          facadeDummy.position.set(x + side * (width / 2 + 0.025), y, pz);
          facadeDummy.rotation.set(0, side === 1 ? Math.PI / 2 : -Math.PI / 2, 0);
          facadeDummy.scale.set(1, 1, 1); facadeDummy.updateMatrix();
          if (windowIndex < windows.count) windows.setMatrixAt(windowIndex++, facadeDummy.matrix);
        }
      }
    }
  }

  const blockCenters = [-480, -240, 0, 240, 480];
  const suburbanKeys = Object.keys(cityBuildingTemplates).filter((key) => cityBuildingTemplates[key].kind === 'suburban');
  const commercialKeys = Object.keys(cityBuildingTemplates).filter((key) => cityBuildingTemplates[key].kind === 'commercial');
  const skyscraperKeys = Object.keys(cityBuildingTemplates).filter((key) => cityBuildingTemplates[key].kind === 'skyscraper');
  const canUseKenneyCity = suburbanKeys.length + commercialKeys.length + skyscraperKeys.length >= 5;

  if (canUseKenneyCity) {
    const groupedBuildingInstances = Object.fromEntries(Object.keys(cityBuildingTemplates).map((key) => [key, []]));
    const pick = (keys) => keys.length ? keys[Math.floor(rand() * keys.length)] : null;
    const fourSlots = [[-52, -50], [52, -50], [-52, 50], [52, 50]];
    for (const bx of blockCenters) {
      for (const bz of blockCenters) {
        const centralDistrict = Math.abs(bx) <= 240 && Math.abs(bz) <= 240;
        const blockIndex = Math.round((bx + 480) / 240) + Math.round((bz + 480) / 240);
        // Keep houses on a deliberate street-facing grid instead of random rotations/slots.
        const slotIndices = centralDistrict
          ? (blockIndex % 2 ? [0, 1, 3] : [0, 2, 3])
          : (blockIndex % 2 ? [0, 3] : [1, 2]);
        for (let n = 0; n < slotIndices.length; n++) {
          const slotIndex = slotIndices[n];
          let key;
          const downtownCore = bx === 0 && bz === 0 && n === 0;
          const nearCore = centralDistrict && (Math.abs(bx) + Math.abs(bz) <= 240);
          if (downtownCore && skyscraperKeys.length) key = pick(skyscraperKeys);
          else if (nearCore && commercialKeys.length) key = commercialKeys[(blockIndex + slotIndex) % commercialKeys.length];
          else key = (suburbanKeys.length ? suburbanKeys : commercialKeys)[(blockIndex + slotIndex) % (suburbanKeys.length ? suburbanKeys : commercialKeys).length];
          if (!key || !cityBuildingTemplates[key]) continue;
          const template = cityBuildingTemplates[key];
          const scale = 0.94 + ((blockIndex + slotIndex) % 3) * 0.035;
          const rotation = (slotIndex % 2) ? Math.PI / 2 : 0;
          const x = bx + fourSlots[slotIndex][0];
          const z = bz + fourSlots[slotIndex][1];
          if (Math.abs(x - roundaboutCenter.x) < 80 && Math.abs(z - roundaboutCenter.z) < 80) continue;
          groupedBuildingInstances[key].push({ x, z, scale, rotation });
          // Expand the collision AABB for rotated rectangular building footprints.
          const cos = Math.abs(Math.cos(rotation));
          const sin = Math.abs(Math.sin(rotation));
          const halfW = (template.width * cos + template.depth * sin) * scale * 0.5 + 3.8;
          const halfD = (template.width * sin + template.depth * cos) * scale * 0.5 + 3.8;
          buildingBounds.push({ minX: x - halfW, maxX: x + halfW, minZ: z - halfD, maxZ: z + halfD });
        }
      }
    }
    for (const [key, entries] of Object.entries(groupedBuildingInstances)) {
      if (entries.length) addInstancedAsset(cityBuildingTemplates[key].source, entries, true);
    }
  } else {
    windows = new THREE.InstancedMesh(windowGeo, windowMat, 50000);
    windows.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    for (const bx of blockCenters) {
      for (const bz of blockCenters) {
        const count = 2 + Math.floor(rand() * 3);
        for (let n = 0; n < count; n++) {
          const w = 34 + rand() * 35;
          const d = 35 + rand() * 33;
          const x = bx + (rand() - 0.5) * 112;
          const z = bz + (rand() - 0.5) * 112;
          const h = 22 + Math.pow(rand(), 0.73) * 100;
          addBuilding(x, z, w, d, h);
        }
      }
    }
    windows.count = windowIndex;
    windows.instanceMatrix.needsUpdate = true;
    scene.add(windows);
  }

  // Phase 2: replace primitive street trees with the supplied Kenney GLB nature kit.
  const natureSources = {};
  const natureFiles = {
    detailed: 'tree_detailed.glb', oak: 'tree_oak.glb', pine: 'tree_pineTallA.glb',
    grass: 'grass_large.glb', bush: 'plant_bushDetailed.glb',
    flowerRed: 'flower_redA.glb', flowerYellow: 'flower_yellowA.glb', flowerPurple: 'flower_purpleA.glb'
  };
  setLoadingCopy('در حال بارگیری درخت‌ها و پوشش گیاهی...');
  await Promise.all(Object.entries(natureFiles).map(async ([key, file]) => {
    try {
      const asset = await withTimeout(gltfLoader.loadAsync(`./assets/nature/${file}`), 15000, file);
      natureSources[key] = asset.scene;
      asset.scene.traverse((object) => {
        if (object.isMesh) {
          object.castShadow = true;
          object.receiveShadow = true;
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => { if (material && 'envMapIntensity' in material) material.envMapIntensity = 0.65; });
        }
      });
    } catch (natureError) {
      console.warn(`Nature model ${file} could not be loaded.`, natureError);
    }
  }));

  const treePlacements = [];
  const fallbackTreePlacements = [];
  const treeModels = ['detailed', 'oak', 'pine'];
  for (const bx of blockCenters) {
    for (const bz of blockCenters) {
      const centralDistrict = Math.abs(bx) <= 240 && Math.abs(bz) <= 240;
      const treeSlots = centralDistrict ? [[-82, -82], [82, 82]] : [[-82, 82], [82, -82]];
      for (let n = 0; n < treeSlots.length; n++) {
        const x = bx + treeSlots[n][0], z = bz + treeSlots[n][1];
        if (Math.abs(x - roundaboutCenter.x) < 84 && Math.abs(z - roundaboutCenter.z) < 84) continue;
        const variation = 0.92 + ((Math.round((bx + 480) / 240) + Math.round((bz + 480) / 240) + n) % 3) * 0.08;
        const modelKey = treeModels[(Math.round((bx + 480) / 240) + Math.round((bz + 480) / 240) + n) % treeModels.length];
        if (natureSources[modelKey]) treePlacements.push({ modelKey, x, z, scale: 5.6 * variation, rotation: n * Math.PI / 2 });
        else fallbackTreePlacements.push({ x, z, scale: variation });
      }
    }
  }
  for (const modelKey of treeModels) {
    addInstancedAsset(natureSources[modelKey], treePlacements.filter((entry) => entry.modelKey === modelKey));
  }
  for (const entry of [...treePlacements, ...fallbackTreePlacements]) {
    const radius = 1.9;
    buildingBounds.push({ minX: entry.x - radius, maxX: entry.x + radius, minZ: entry.z - radius, maxZ: entry.z + radius });
  }

  // Keep the original procedural tree as a graceful fallback if the model files are unavailable.
  if (fallbackTreePlacements.length) {
    const trunkMat = mat(0x51402f, 0.98);
    const leafMats = [mat(0x34483b, 0.96), mat(0x3c5140, 0.96), mat(0x4b5a43, 0.96)];
    const trunkGeo = new THREE.CylinderGeometry(0.42, 0.62, 5.2, 7);
    const crownGeo = new THREE.IcosahedronGeometry(3.1, 1);
    for (const entry of fallbackTreePlacements) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 2.6 * entry.scale;
      trunk.scale.setScalar(entry.scale);
      trunk.castShadow = true;
      tree.add(trunk);
      const leaf = new THREE.Mesh(crownGeo, leafMats[Math.floor(rand() * leafMats.length)]);
      leaf.position.y = 6.1 * entry.scale;
      leaf.scale.set(1.1 * entry.scale, 1.28 * entry.scale, 1.05 * entry.scale);
      leaf.castShadow = true;
      tree.add(leaf);
      tree.position.set(entry.x, 0, entry.z);
      scene.add(tree);
    }
  }

  // Low-poly grass, shrubs and small flowers add detail around the planted street trees.
  const grassPlacements = [];
  const bushPlacements = [];
  const flowerPlacements = { flowerRed: [], flowerYellow: [], flowerPurple: [] };
  for (const [treeIndex, tree] of [...treePlacements, ...fallbackTreePlacements].entries()) {
    const angle = (treeIndex % 4) * Math.PI / 2 + Math.PI / 4;
    grassPlacements.push({ x: tree.x + Math.cos(angle) * 5.2, z: tree.z + Math.sin(angle) * 5.2, scale: 2.5, rotation: angle });
    if (treeIndex % 2 === 0) {
      bushPlacements.push({ x: tree.x - Math.cos(angle) * 5.8, z: tree.z - Math.sin(angle) * 5.8, scale: 2.1, rotation: -angle });
    }
    if (treeIndex % 5 === 0) {
      const flowerKey = ['flowerRed', 'flowerYellow', 'flowerPurple'][treeIndex % 3];
      flowerPlacements[flowerKey].push({ x: tree.x + Math.cos(angle + 0.7) * 6.4, z: tree.z + Math.sin(angle + 0.7) * 6.4, scale: 1.45, rotation: angle });
    }
  }
  addInstancedAsset(natureSources.grass, grassPlacements, false);
  addInstancedAsset(natureSources.bush, bushPlacements, false);
  for (const [key, placements] of Object.entries(flowerPlacements)) addInstancedAsset(natureSources[key], placements, false);

  // Kenney road furniture: one InstancedMesh batch per model keeps this dense city efficient.
  const streetLampPlacements = [];
  const squareLampPlacements = [];
  const trafficLightPlacements = [];
  const stopSignPlacements = [];
  const warningSignPlacements = [];
  const streetSignPlacements = [];

  for (let roadIndex = 0; roadIndex < roadPositions.length; roadIndex++) {
    const p = roadPositions[roadIndex];
    let laneIndex = 0;
    for (let v = -480; v <= 480; v += 240) {
      // Mix two Kenney lamp silhouettes to avoid repetitive street dressing.
      const target = ((roadIndex + laneIndex++) % 3 === 0) ? squareLampPlacements : streetLampPlacements;
      target.push({ x: p + 21.8, z: v, rotation: Math.PI });
      target.push({ x: p - 21.8, z: v, rotation: 0 });
      target.push({ x: v, z: p + 21.8, rotation: Math.PI / 2 });
      target.push({ x: v, z: p - 21.8, rotation: -Math.PI / 2 });
    }
  }
  if (roadPropTemplates.streetLamp) addInstancedAsset(roadPropTemplates.streetLamp.source, streetLampPlacements, true);
  if (roadPropTemplates.squareLamp) addInstancedAsset(roadPropTemplates.squareLamp.source, squareLampPlacements, true);
  if (!roadPropTemplates.streetLamp && !roadPropTemplates.squareLamp) {
    // Compact procedural backup if the Kenney light model or its atlas fails to load.
    const poleMat = mat(0x333b43, 0.56, 0.55);
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xffe6bc, emissive: 0xffc36d, emissiveIntensity: 1.7, roughness: 0.35 });
    const poleGeo = new THREE.CylinderGeometry(0.13, 0.18, 8.1, 8);
    const armGeo = new THREE.BoxGeometry(1.9, 0.14, 0.14);
    const headGeo = new THREE.BoxGeometry(0.95, 0.22, 0.48);
    for (const entry of streetLampPlacements) {
      const group = new THREE.Group();
      const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.y = 4.05; pole.castShadow = true; group.add(pole);
      const arm = new THREE.Mesh(armGeo, poleMat); arm.position.set(0.7, 7.8, 0); group.add(arm);
      const head = new THREE.Mesh(headGeo, glowMat); head.position.set(1.45, 7.72, 0); group.add(head);
      group.position.set(entry.x, 0, entry.z); group.rotation.y = entry.rotation; scene.add(group);
    }
  }

  // One planned utility avenue: poles at regular 120m intervals with correctly scaled overhead cables.
  const powerPolePlacements = [];
  const wirePlacements = [];
  const utilityAvenueX = 360 + 33;
  const utilityPoleZ = [];
  for (let z = -600; z <= 600; z += 120) {
    utilityPoleZ.push(z);
    powerPolePlacements.push({ x: utilityAvenueX, y: 0, z, rotation: 0 });
  }
  if (roadPropTemplates.powerPole) addInstancedAsset(roadPropTemplates.powerPole.source, powerPolePlacements, true);
  if (electricityWireSource) {
    for (let i = 0; i < utilityPoleZ.length - 1; i++) {
      wirePlacements.push({
        x: utilityAvenueX,
        y: 7.15,
        z: (utilityPoleZ[i] + utilityPoleZ[i + 1]) / 2,
        rotation: Math.PI / 2,
        scaleX: 120 / 0.506,
        scaleY: 2.6,
        scaleZ: 1.15
      });
    }
    addInstancedAsset(electricityWireSource, wirePlacements, false, false);
  }

  // Traffic signals at the busier inner intersections, with signs on approach roads.
  for (const p of [-120, 120, 360]) {
    for (const q of [-120, 120, 360]) {
      trafficLightPlacements.push({ x: p + 22.5, z: q + 25.4, rotation: Math.PI });
      trafficLightPlacements.push({ x: p - 22.5, z: q - 25.4, rotation: 0 });
    }
  }
  if (roadPropTemplates.trafficLight) addInstancedAsset(roadPropTemplates.trafficLight.source, trafficLightPlacements, true);

  for (const p of [-600, -360, -120, 120, 360, 600]) {
    stopSignPlacements.push({ x: p + 22.5, z: -540, rotation: Math.PI / 2 });
    warningSignPlacements.push({ x: p - 22.5, z: 540, rotation: -Math.PI / 2 });
  }
  for (const p of [-360, 0, 360]) {
    for (const q of [-360, 0, 360]) streetSignPlacements.push({ x: p + 22.2, z: q + 30.2, rotation: Math.PI });
  }
  if (roadPropTemplates.stopSign) addInstancedAsset(roadPropTemplates.stopSign.source, stopSignPlacements, true);
  if (roadPropTemplates.warningSign) addInstancedAsset(roadPropTemplates.warningSign.source, warningSignPlacements, true);
  if (roadPropTemplates.streetSign) addInstancedAsset(roadPropTemplates.streetSign.source, streetSignPlacements, true);

  // Four-lane ring freeway: a continuous rounded loop, two carriageways, median,
  // shoulders, lane markings, guardrails and four slip-road links to the city grid.
  // Its geometry is generated once and shared; it does not change police or race logic.
  const highwayRoadMat = new THREE.MeshStandardMaterial({ color: 0x343b42, roughness: 0.97, metalness: 0.015, side: THREE.DoubleSide });
  const highwayShoulderMat = new THREE.MeshStandardMaterial({ color: 0x555d62, roughness: 0.98, side: THREE.DoubleSide });
  const highwayMedianMat = new THREE.MeshStandardMaterial({ color: 0x7d8587, roughness: 0.92, side: THREE.DoubleSide });
  const highwayLineMat = new THREE.MeshBasicMaterial({ color: 0xf0f0e9, toneMapped: false, side: THREE.DoubleSide });
  const highwayBarrierMat = new THREE.MeshStandardMaterial({ color: 0x879197, roughness: 0.72, metalness: 0.42 });
  const highwayConcreteMat = new THREE.MeshStandardMaterial({ color: 0x777e81, roughness: 0.91 });

  function makeRoundedLoopPath(halfX, halfZ, radius, arcSteps = 22, maxLineStep = 20) {
    const path = [];
    const corners = [
      { cx: halfX - radius, cz: -halfZ + radius, a0: -Math.PI / 2, a1: 0 },
      { cx: halfX - radius, cz: halfZ - radius, a0: 0, a1: Math.PI / 2 },
      { cx: -halfX + radius, cz: halfZ - radius, a0: Math.PI / 2, a1: Math.PI },
      { cx: -halfX + radius, cz: -halfZ + radius, a0: Math.PI, a1: Math.PI * 1.5 }
    ];
    const appendLine = (a, b, omitEnd = false) => {
      const dx = b.x - a.x, dz = b.z - a.z;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / maxLineStep));
      for (let k = 1; k <= steps; k++) {
        if (omitEnd && k === steps) continue;
        const t = k / steps;
        path.push(new THREE.Vector3(a.x + dx * t, 0, a.z + dz * t));
      }
    };
    for (const corner of corners) {
      const points = [];
      for (let i = 0; i <= arcSteps; i++) {
        const angle = corner.a0 + (corner.a1 - corner.a0) * (i / arcSteps);
        points.push({ x: corner.cx + Math.cos(angle) * radius, z: corner.cz + Math.sin(angle) * radius });
      }
      if (!path.length) path.push(new THREE.Vector3(points[0].x, 0, points[0].z));
      else appendLine(path[path.length - 1], points[0]);
      for (let i = 1; i < points.length; i++) path.push(new THREE.Vector3(points[i].x, 0, points[i].z));
    }
    appendLine(path[path.length - 1], path[0], true);
    return path;
  }

  function pathFrame(points, index, closed = true) {
    const count = points.length;
    const previous = points[index === 0 ? (closed ? count - 1 : 0) : index - 1];
    const next = points[index === count - 1 ? (closed ? 0 : count - 1) : index + 1];
    const dx = next.x - previous.x, dz = next.z - previous.z;
    const length = Math.max(0.0001, Math.hypot(dx, dz));
    const tx = dx / length, tz = dz / length;
    return { tx, tz, nx: -tz, nz: tx };
  }

  function offsetLoopPath(points, offset) {
    return points.map((point, index) => {
      const frame = pathFrame(points, index, true);
      return new THREE.Vector3(point.x + frame.nx * offset, 0, point.z + frame.nz * offset);
    });
  }

  function measurePolyline(points, closed = true) {
    let total = 0;
    const count = closed ? points.length : points.length - 1;
    for (let i = 0; i < count; i++) {
      const next = points[(i + 1) % points.length];
      total += Math.hypot(next.x - points[i].x, next.z - points[i].z);
    }
    return total;
  }

  function samplePolyline(points, distance, closed = true) {
    const count = closed ? points.length : points.length - 1;
    const total = measurePolyline(points, closed);
    let remaining = closed ? ((distance % total) + total) % total : THREE.MathUtils.clamp(distance, 0, total);
    for (let i = 0; i < count; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const dx = b.x - a.x, dz = b.z - a.z;
      const segmentLength = Math.hypot(dx, dz);
      if (remaining <= segmentLength || i === count - 1) {
        const t = segmentLength > 0.0001 ? THREE.MathUtils.clamp(remaining / segmentLength, 0, 1) : 0;
        const inv = 1 / Math.max(0.0001, segmentLength);
        return {
          x: a.x + dx * t,
          z: a.z + dz * t,
          tx: dx * inv,
          tz: dz * inv,
          nx: -dz * inv,
          nz: dx * inv,
          length: total
        };
      }
      remaining -= segmentLength;
    }
    return { x: points[0].x, z: points[0].z, tx: 1, tz: 0, nx: 0, nz: 1, length: total };
  }

  function buildRibbon(points, offsetA, offsetB, y, material, closed = true, castShadow = false) {
    if (!points || points.length < 2) return null;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i < points.length; i++) {
      const frame = pathFrame(points, i, closed);
      const point = points[i];
      const ax = point.x + frame.nx * offsetA, az = point.z + frame.nz * offsetA;
      const bx = point.x + frame.nx * offsetB, bz = point.z + frame.nz * offsetB;
      positions.push(ax, y, az, bx, y, bz);
      uvs.push((ax + 1200) / 22, (az + 1200) / 22, (bx + 1200) / 22, (bz + 1200) / 22);
    }
    const edgeCount = closed ? points.length : points.length - 1;
    for (let i = 0; i < edgeCount; i++) {
      const next = (i + 1) % points.length;
      const a = i * 2, b = a + 1, c = next * 2, d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = castShadow;
    scene.add(mesh);
    return mesh;
  }

  function buildDashedLine(points, offset, width, dashLength, gapLength, y, material, closed = true) {
    const total = measurePolyline(points, closed);
    const positions = [];
    const indices = [];
    for (let distance = 0; distance < total; distance += dashLength + gapLength) {
      const start = samplePolyline(points, distance, closed);
      const end = samplePolyline(points, Math.min(distance + dashLength, total - 0.05), closed);
      const sx = start.x + start.nx * offset, sz = start.z + start.nz * offset;
      const ex = end.x + end.nx * offset, ez = end.z + end.nz * offset;
      const base = positions.length / 3;
      positions.push(
        sx - start.nx * width / 2, y, sz - start.nz * width / 2,
        sx + start.nx * width / 2, y, sz + start.nz * width / 2,
        ex - end.nx * width / 2, y, ez - end.nz * width / 2,
        ex + end.nx * width / 2, y, ez + end.nz * width / 2
      );
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    return mesh;
  }

  // Physical collision segments mirror every visible freeway/ramp guardrail.
  const roadBarrierColliders = [];
  function addSegmentedRoadBarrier(points, offset, width, height, segmentLength, material, closed = true, openings = []) {
    const total = measurePolyline(points, closed);
    const count = Math.max(1, Math.floor(total / segmentLength));
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(width, height, segmentLength * 1.015), material, count
    );
    const dummy = new THREE.Object3D();
    let used = 0;
    for (let i = 0; i < count; i++) {
      const distance = (i + 0.5) * segmentLength;
      if (openings.some((opening) => Math.abs(distance - opening.distance) < opening.halfWidth)) continue;
      const sample = samplePolyline(points, distance, closed);
      dummy.position.set(sample.x + sample.nx * offset, height / 2 + 0.025, sample.z + sample.nz * offset);
      dummy.rotation.set(0, Math.atan2(sample.tx, sample.tz), 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(used++, dummy.matrix);

      const a = samplePolyline(points, i * segmentLength, closed);
      const b = samplePolyline(points, Math.min((i + 1) * segmentLength, total), closed);
      const ax = a.x + a.nx * offset, az = a.z + a.nz * offset;
      const bx = b.x + b.nx * offset, bz = b.z + b.nz * offset;
      const radius = width * 0.5 + 1.2;
      roadBarrierColliders.push({
        ax, az, bx, bz, radius,
        minX: Math.min(ax, bx) - radius, maxX: Math.max(ax, bx) + radius,
        minZ: Math.min(az, bz) - radius, maxZ: Math.max(az, bz) + radius
      });
    }
    mesh.count = used;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  const freewayCenterline = makeRoundedLoopPath(720, 720, 112, 24, 18);
  const freewayLength = measurePolyline(freewayCenterline, true);
  // Four separate lanes follow two carriageways with a concrete median.
  const freewayLanePaths = [
    offsetLoopPath(freewayCenterline, -9.5),
    offsetLoopPath(freewayCenterline, -5.0),
    offsetLoopPath(freewayCenterline.slice().reverse(), -5.0),
    offsetLoopPath(freewayCenterline.slice().reverse(), -9.5)
  ];
  const freewayLaneLength = measurePolyline(freewayLanePaths[0], true);

  function nearestPolylineLocation(points, target, closed = true) {
    const segmentCount = closed ? points.length : points.length - 1;
    let best = null;
    let travelled = 0;
    for (let i = 0; i < segmentCount; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const dx = b.x - a.x, dz = b.z - a.z;
      const lengthSq = dx * dx + dz * dz;
      const length = Math.sqrt(lengthSq);
      const t = lengthSq > 1e-8
        ? THREE.MathUtils.clamp(((target.x - a.x) * dx + (target.z - a.z) * dz) / lengthSq, 0, 1)
        : 0;
      const x = a.x + dx * t, z = a.z + dz * t;
      const distSq = (target.x - x) ** 2 + (target.z - z) ** 2;
      if (!best || distSq < best.distSq) {
        best = {
          point: new THREE.Vector3(x, 0.035, z),
          tangent: new THREE.Vector3(dx / Math.max(length, 1e-6), 0, dz / Math.max(length, 1e-6)),
          distance: travelled + t * length,
          distSq
        };
      }
      travelled += length;
    }
    return best;
  }

  function cubicRamp(start, end, outward, endTangent, steps = 40) {
    const p0 = start.clone();
    const p3 = end.clone();
    // Longer matched handles create a smooth, readable slip-road curve at both
    // ends instead of the tight hook that made the freeway mouth hard to enter.
    const controlLength = THREE.MathUtils.clamp(p0.distanceTo(p3) * 0.42, 44, 58);
    const p1 = start.clone().addScaledVector(outward, controlLength);
    const p2 = end.clone().addScaledVector(endTangent, -controlLength);
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      const point = p0.clone().multiplyScalar(u*u*u)
        .addScaledVector(p1, 3*u*u*t)
        .addScaledVector(p2, 3*u*t*t)
        .addScaledVector(p3, t*t*t);
      point.y = 0.035;
      points.push(point);
    }
    return points;
  }

  // Eight ramps: two interchanges on each edge. Every ramp starts on an existing
  // 48m Kenney junction tile and lands on an actual outer motorway carriageway,
  // never on the central median. This fixes the former dead-end/median joins.
  const rampSpecs = [
    { city: [-360, -600], target: [-360, -720], outward: [0, -1], lane: 0 },
    { city: [360, -600], target: [360, -720], outward: [0, -1], lane: 3 },
    { city: [-360, 600], target: [-360, 720], outward: [0, 1], lane: 3 },
    { city: [360, 600], target: [360, 720], outward: [0, 1], lane: 0 },
    { city: [-600, -360], target: [-720, -360], outward: [-1, 0], lane: 0 },
    { city: [-600, 360], target: [-720, 360], outward: [-1, 0], lane: 3 },
    { city: [600, -360], target: [720, -360], outward: [1, 0], lane: 3 },
    { city: [600, 360], target: [720, 360], outward: [1, 0], lane: 0 }
  ];
  const freewayRampMeta = rampSpecs.map((spec) => {
    const lanePath = freewayLanePaths[spec.lane];
    const laneJoin = nearestPolylineLocation(lanePath, { x: spec.target[0], z: spec.target[1] }, true);
    const centerJoin = nearestPolylineLocation(freewayCenterline, laneJoin.point, true);
    const startPoint = new THREE.Vector3(spec.city[0], 0.035, spec.city[1]);
    const outward = new THREE.Vector3(spec.outward[0], 0, spec.outward[1]);
    return {
      points: cubicRamp(startPoint, laneJoin.point, outward, laneJoin.tangent),
      lane: spec.lane,
      city: spec.city,
      laneJoin,
      centerDistance: centerJoin.distance,
      outerBarrierOffset: (spec.lane === 0 || spec.lane === 1) ? -14.0 : 14.0
    };
  });
  const freewayRamps = freewayRampMeta.map((entry) => entry.points);
  const negativeRampGaps = freewayRampMeta
    .filter((entry) => entry.outerBarrierOffset < 0)
    .map((entry) => ({ distance: entry.centerDistance, halfWidth: 42 }));
  const positiveRampGaps = freewayRampMeta
    .filter((entry) => entry.outerBarrierOffset > 0)
    .map((entry) => ({ distance: entry.centerDistance, halfWidth: 42 }));
  // Dedicated service access to the garage opens the west outer shoulder without cutting the median.
  const garageFreewayJoin = nearestPolylineLocation(freewayCenterline, { x: -720, z: -500 }, true);
  negativeRampGaps.push({ distance: garageFreewayJoin.distance, halfWidth: 25 });

  // A subtle repeatable asphalt grain improves the ring road without adding
  // external files or significant GPU cost. UVs are world-aligned to avoid seams.
  function makeAsphaltTexture(size = 192) {
    const asphaltCanvas = document.createElement('canvas');
    asphaltCanvas.width = asphaltCanvas.height = size;
    const context = asphaltCanvas.getContext('2d');
    const image = context.createImageData(size, size);
    let state = 0x51f15e;
    const nextNoise = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
    for (let i = 0; i < image.data.length; i += 4) {
      const shade = 49 + Math.floor(nextNoise() * 18);
      image.data[i] = shade;
      image.data[i + 1] = shade + 2;
      image.data[i + 2] = shade + 4;
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    for (let i = 0; i < 420; i++) {
      const alpha = 0.035 + nextNoise() * 0.09;
      const shade = nextNoise() > 0.5 ? 210 : 12;
      context.fillStyle = `rgba(${shade},${shade},${shade},${alpha})`;
      const x = nextNoise() * size, y = nextNoise() * size;
      const r = 0.35 + nextNoise() * 1.0;
      context.fillRect(x, y, r, r);
    }
    const texture = new THREE.CanvasTexture(asphaltCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    return texture;
  }
  const freewayAsphaltTexture = makeAsphaltTexture();
  highwayRoadMat.map = freewayAsphaltTexture;
  highwayRoadMat.color.set(0xffffff);
  highwayRoadMat.needsUpdate = true;

  // A 28m motorway: paired shoulders, lane markings, median, and guardrails.
  buildRibbon(freewayCenterline, -14.2, 14.2, 0.025, highwayRoadMat, true, false);
  buildRibbon(freewayCenterline, -14.0, -11.9, 0.033, highwayShoulderMat, true, false);
  buildRibbon(freewayCenterline, 11.9, 14.0, 0.033, highwayShoulderMat, true, false);
  buildRibbon(freewayCenterline, -1.65, 1.65, 0.052, highwayMedianMat, true, false);
  buildRibbon(freewayCenterline, -12.65, -12.48, 0.057, highwayLineMat, true, false);
  buildRibbon(freewayCenterline, 12.48, 12.65, 0.057, highwayLineMat, true, false);
  buildDashedLine(freewayCenterline, -7.2, 0.22, 7.5, 11.5, 0.061, highwayLineMat, true);
  buildDashedLine(freewayCenterline, 7.2, 0.22, 7.5, 11.5, 0.061, highwayLineMat, true);
  addSegmentedRoadBarrier(freewayCenterline, 0, 0.82, 0.88, 5.8, highwayConcreteMat, true);
  addSegmentedRoadBarrier(freewayCenterline, -14.0, 0.24, 0.72, 5.8, highwayBarrierMat, true, negativeRampGaps);
  addSegmentedRoadBarrier(freewayCenterline, 14.0, 0.24, 0.72, 5.8, highwayBarrierMat, true, positiveRampGaps);

  // Small retro-reflectors and shoulder rumble bars make the expressway read
  // clearly at speed, while remaining two batched meshes instead of many objects.
  const highwayReflectorMaterial = new THREE.MeshStandardMaterial({ color: 0xffc86e, emissive: 0x6f3b12, emissiveIntensity: 0.42, roughness: 0.34, metalness: 0.16 });
  const highwayRumbleMaterial = new THREE.MeshStandardMaterial({ color: 0xd2d3cd, roughness: 0.92 });
  const highwayReflectorPlacements = [];
  const highwayRumblePlacements = [];
  for (let distance = 10; distance < freewayLength; distance += 21) {
    const sample = samplePolyline(freewayCenterline, distance, true);
    const rotation = Math.atan2(sample.tx, sample.tz);
    for (const side of [-1, 1]) {
      highwayReflectorPlacements.push({ x: sample.x + sample.nx * side * 13.88, y: 0.56, z: sample.z + sample.nz * side * 13.88, rotation });
    }
  }
  for (let distance = 4; distance < freewayLength; distance += 8.5) {
    const sample = samplePolyline(freewayCenterline, distance, true);
    const rotation = Math.atan2(sample.tx, sample.tz);
    for (const side of [-1, 1]) {
      highwayRumblePlacements.push({ x: sample.x + sample.nx * side * 12.35, y: 0.075, z: sample.z + sample.nz * side * 12.35, rotation });
    }
  }
  addBoxInstanceBatch(new THREE.BoxGeometry(0.46, 0.20, 0.10), highwayReflectorMaterial, highwayReflectorPlacements, false, false);
  addBoxInstanceBatch(new THREE.BoxGeometry(1.35, 0.035, 0.22), highwayRumbleMaterial, highwayRumblePlacements, false, false);

  // High-mast street lamps along the perimeter freeway, spaced for a believable night route.
  if (roadPropTemplates.streetLamp) {
    const freewayLampPlacements = [];
    for (let distance = 75; distance < freewayLength; distance += 170) {
      const sample = samplePolyline(freewayCenterline, distance, true);
      const rotation = Math.atan2(-sample.tx, -sample.tz);
      for (const side of [-1, 1]) {
        freewayLampPlacements.push({
          x: sample.x + sample.nx * side * 20.2,
          y: 0,
          z: sample.z + sample.nz * side * 20.2,
          rotation
        });
      }
    }
    addInstancedAsset(roadPropTemplates.streetLamp.source, freewayLampPlacements, true, true);
  }

  for (const ramp of freewayRamps) {
    const rampLength = measurePolyline(ramp, false);
    // Single-lane access road with paved shoulders. Its mouth now opens fully
    // into the city avenue and into the motorway carriageway.
    buildRibbon(ramp, -4.25, 4.25, 0.034, highwayRoadMat, false, false);
    buildRibbon(ramp, -5.05, -4.25, 0.038, highwayShoulderMat, false, false);
    buildRibbon(ramp, 4.25, 5.05, 0.038, highwayShoulderMat, false, false);
    buildRibbon(ramp, -4.08, -3.92, 0.066, highwayLineMat, false, false);
    buildRibbon(ramp, 3.92, 4.08, 0.066, highwayLineMat, false, false);
    buildDashedLine(ramp, 0, 0.18, 7.0, 10.0, 0.068, highwayLineMat, false);
    // Guardrail terminals stop well before both junctions; they no longer
    // create a narrow gate across the city entrance or the freeway merge.
    const rampEndGaps = [
      { distance: 0, halfWidth: 27 },
      { distance: rampLength, halfWidth: 31 }
    ];
    addSegmentedRoadBarrier(ramp, -5.12, 0.24, 0.64, 5.8, highwayBarrierMat, false, rampEndGaps);
    addSegmentedRoadBarrier(ramp, 5.12, 0.24, 0.64, 5.8, highwayBarrierMat, false, rampEndGaps);
  }
  // The custom Bezier ramps already provide the full access connection. The
  // decorative Kenney side-entry/exit tiles are intentionally not overlaid on
  // the city road: their raised curb geometry duplicated the ramp and looked
  // like a barrier. Keep only the highway direction signs.
  const highwayStructureManifest = {
    highwaySign: 'sign-highway-wide.glb'
  };
  const highwayStructures = {};
  await Promise.all(Object.entries(highwayStructureManifest).map(async ([key, file]) => {
    try {
      const asset = await withTimeout(gltfLoader.loadAsync(`./assets/kenney/roads/${file}`), 12000, file);
      asset.scene.traverse((object) => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
      highwayStructures[key] = asset.scene;
    } catch (structureError) {
      console.warn(`Optional highway structure ${file} unavailable.`, structureError);
    }
  }));
  if (highwayStructures.highwaySign) {
    addInstancedAsset(highwayStructures.highwaySign, [
      { x: -360, y: 0, z: -662, rotation: 0, scale: 8.2 },
      { x: 360, y: 0, z: -662, rotation: 0, scale: 8.2 },
      { x: -360, y: 0, z: 662, rotation: Math.PI, scale: 8.2 },
      { x: 360, y: 0, z: 662, rotation: Math.PI, scale: 8.2 },
      { x: -662, y: 0, z: -360, rotation: -Math.PI / 2, scale: 8.2 },
      { x: -662, y: 0, z: 360, rotation: -Math.PI / 2, scale: 8.2 },
      { x: 662, y: 0, z: -360, rotation: Math.PI / 2, scale: 8.2 },
      { x: 662, y: 0, z: 360, rotation: Math.PI / 2, scale: 8.2 }
    ], true, true);
  }

  // Player vehicle: prefer the supplied GLB, but never block play if it is missing.
  // Alpha 1.2.2 visibility fix: the player root must belong to the scene.
  // Without this, garage buttons update but neither the showroom model nor the
  // selected vehicle is ever rendered by Three.js.
  const car = new THREE.Group();
  car.name = 'player-vehicle-root';
  car.visible = true;
  scene.add(car);
  function createFallbackVehicle() {
    const vehicle = new THREE.Group();
    const paint = mat(0x23648c, 0.34, 0.52);
    const glass = new THREE.MeshStandardMaterial({ color: 0x182b3a, metalness: 0.28, roughness: 0.22 });
    const rubber = mat(0x14191f, 0.96);
    const rim = mat(0x9caab5, 0.26, 0.88);
    const lamp = new THREE.MeshStandardMaterial({ color: 0xe7f0ff, emissive: 0x9fc8ff, emissiveIntensity: 1.1, roughness: 0.25 });
    const tailLamp = new THREE.MeshStandardMaterial({ color: 0xa92e29, emissive: 0xff241a, emissiveIntensity: 1.0, roughness: 0.3 });

    const body = new THREE.Mesh(roundedBoxGeometry(2.12, 0.66, 4.25, 0.22, 0.055), paint);
    body.position.y = 0.72; body.castShadow = true; body.receiveShadow = true; vehicle.add(body);
    const cabin = new THREE.Mesh(roundedBoxGeometry(1.62, 0.82, 1.98, 0.2, 0.045), glass);
    cabin.position.set(0, 1.38, 0.12); cabin.castShadow = true; vehicle.add(cabin);
    const hood = new THREE.Mesh(roundedBoxGeometry(1.92, 0.12, 1.08, 0.12, 0.025), paint);
    hood.position.set(0, 1.08, -1.32); vehicle.add(hood);
    const rearDeck = new THREE.Mesh(roundedBoxGeometry(1.9, 0.12, 0.72, 0.1, 0.02), paint);
    rearDeck.position.set(0, 1.08, 1.55); vehicle.add(rearDeck);

    const tyreGeometry = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 24);
    const rimGeometry = new THREE.CylinderGeometry(0.245, 0.245, 0.36, 20);
    for (const side of [-1, 1]) {
      for (const z of [-1.34, 1.34]) {
        const wheel = new THREE.Group();
        wheel.position.set(side * 1.04, 0.43, z);
        wheel.rotation.z = Math.PI / 2;
        const tyre = new THREE.Mesh(tyreGeometry, rubber); tyre.castShadow = true; wheel.add(tyre);
        const wheelRim = new THREE.Mesh(rimGeometry, rim); wheelRim.castShadow = true; wheel.add(wheelRim);
        vehicle.add(wheel);
      }
    }
    for (const side of [-1, 1]) {
      const front = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.06), lamp);
      front.position.set(side * 0.66, 0.82, -2.13); vehicle.add(front);
      const rear = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.15, 0.06), tailLamp);
      rear.position.set(side * 0.67, 0.82, 2.13); vehicle.add(rear);
    }
    return vehicle;
  }

  let vehicleModel = null;
  let vehicleFallbackUsed = false;
  let selectedVehicleKey = 'compact';
  let playerWheelData = [];
  let playerWheelTravel = 0;
  let steeringAngle = 0;
  const vehicleWheelSpinAxis = new THREE.Vector3(1, 0, 0);
  const vehicleWheelSteerAxis = new THREE.Vector3(0, 1, 0);
  const playerWheelSteerQuaternion = new THREE.Quaternion();
  const playerWheelSpinQuaternion = new THREE.Quaternion();
  const npcWheelSpinQuaternion = new THREE.Quaternion();
  const playerVehicleTemplates = new Map();
  const playerVehicleSpecs = {
    compact: { url: './assets/2000s-sport-compact-car.glb', label: 'کوپه ۲۰۰۰', short: '2000s SPORT COMPACT', icon: '00' },
    sedan: { url: './assets/player-cars/sedan-01.glb', label: 'سدان اسپرت', short: 'SPORT SEDAN', icon: 'SD' },
    sports: { url: './assets/player-cars/sports-car-01.glb', label: 'کوپه اسپرت', short: 'SPORTS COUPE', icon: 'GT' },
    race: { url: './assets/player-cars/race-car-01.glb', label: 'ماشین مسابقه‌ای', short: 'RACE CAR', icon: 'RC' },
    rally: { url: './assets/player-cars/rally-car-01.glb', label: 'رالی اسپرت', short: 'RALLY CAR', icon: 'RX' }
  };

  function preparePlayerVehicle(gltfScene, key, facesPositiveZ = true) {
    const model = gltfScene;
    model.updateMatrixWorld(true);
    const initialBounds = new THREE.Box3().setFromObject(model);
    const initialSize = initialBounds.getSize(new THREE.Vector3());
    if (![initialSize.x, initialSize.y, initialSize.z].every(Number.isFinite) || initialSize.z < 0.2) {
      throw new Error(`${key} has invalid vehicle bounds`);
    }
    // Normalize all playable cars to one comparable length, retaining the supplied wheel pivots.
    const scale = 4.65 / initialSize.z;
    model.scale.setScalar(scale);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.y -= bounds.min.y;
    model.position.z -= center.z;
    if (facesPositiveZ) model.rotation.y = Math.PI;

    const wheels = [];
    model.traverse((object) => {
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          if (!material || !material.isMeshStandardMaterial) return;
          const materialName = String(material.name || '').toLowerCase();
          if (/paint|body|stripe/.test(materialName)) {
            material.metalness = 0.28;
            material.roughness = 0.3;
            if ('clearcoat' in material) material.clearcoat = 0.68;
          } else if (/glass|window/.test(materialName)) {
            material.metalness = 0.18;
            material.roughness = 0.16;
          } else if (/chrome|rim|metal/.test(materialName)) {
            material.metalness = 0.78;
            material.roughness = 0.24;
          } else if (/tyre|tire|rubber/.test(materialName)) {
            material.metalness = 0.02;
            material.roughness = 0.88;
          }
          if ('envMapIntensity' in material) material.envMapIntensity = 1.05;
          material.needsUpdate = true;
        });
      }
      if (/^wheel_(fl|fr|rl|rr)$/i.test(object.name || '')) {
        const wheelBounds = new THREE.Box3().setFromObject(object);
        const wheelSize = wheelBounds.getSize(new THREE.Vector3());
        const wheelRadius = Math.max(wheelSize.y, wheelSize.z) * 0.5;
        wheels.push({
          object,
          baseQuaternion: object.quaternion.clone(),
          radius: THREE.MathUtils.clamp(wheelRadius || 0.34, 0.2, 0.7),
          front: /^wheel_f/i.test(object.name || '')
        });
      }
    });
    model.updateMatrixWorld(true);
    return { model, wheels, key };
  }

  setLoadingCopy('در حال بارگیری خودروهای قابل انتخاب...');
  await Promise.all(Object.entries(playerVehicleSpecs).map(async ([key, spec]) => {
    try {
      const asset = await withTimeout(gltfLoader.loadAsync(spec.url), 16000, `Player vehicle ${key}`);
      playerVehicleTemplates.set(key, preparePlayerVehicle(asset.scene, key, true));
    } catch (vehicleLoadError) {
      console.warn(`Player vehicle ${key} unavailable.`, vehicleLoadError);
      if (key === 'compact') {
        const fallback = createFallbackVehicle();
        playerVehicleTemplates.set(key, preparePlayerVehicle(fallback, key, false));
      }
    }
  }));
  if (!playerVehicleTemplates.has('compact')) {
    playerVehicleTemplates.set('compact', preparePlayerVehicle(createFallbackVehicle(), 'compact', false));
    vehicleFallbackUsed = true;
  }

  // Reflect successful model loading in the selector instead of allowing an
  // unavailable option to silently select nothing.
  document.querySelectorAll('[data-vehicle]').forEach((button) => {
    const available = playerVehicleTemplates.has(button.dataset.vehicle);
    button.disabled = !available;
    button.classList.toggle('vehicle-unavailable', !available);
    button.setAttribute('aria-disabled', String(!available));
    const title = button.querySelector('small');
    if (title && !available) title.textContent = 'MODEL UNAVAILABLE';
  });

  function attachPlayerVehicle(key, showToast = false) {
    const template = playerVehicleTemplates.get(key);
    const spec = playerVehicleSpecs[key];
    if (!template || !spec) return false;
    if (vehicleModel?.parent === car) car.remove(vehicleModel);
    vehicleModel = template.model;
    vehicleModel.visible = true;
    playerWheelData = template.wheels;
    car.visible = true;
    car.add(vehicleModel);
    vehicleModel.updateMatrixWorld(true);
    selectedVehicleKey = key;
    vehicleFallbackUsed = key === 'compact' && playerWheelData.length === 0;
    $('vehicle-name').textContent = spec.short;
    const selectedName = $('selected-vehicle-name');
    if (selectedName) selectedName.textContent = spec.label;
    document.querySelectorAll('[data-vehicle]').forEach((button) => {
      const active = button.dataset.vehicle === key;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-current', active ? 'true' : 'false');
    });
    if (showToast) toast(`${spec.label} انتخاب شد`);
    return true;
  }

  // Build a restrained 3D showroom turntable under the current player car.
  car.position.set(-114, 0, 15);
  car.rotation.set(0, 0, 0);
  const showroomStage = new THREE.Group();
  showroomStage.position.copy(car.position);
  const stageBaseMat = new THREE.MeshStandardMaterial({ color: 0x18212a, roughness: 0.42, metalness: 0.66 });
  const stageTopMat = new THREE.MeshStandardMaterial({ color: 0x303b45, roughness: 0.32, metalness: 0.5 });
  const stageAccentMat = new THREE.MeshBasicMaterial({ color: 0xd4a76a, toneMapped: false });
  const stageBase = new THREE.Mesh(new THREE.CylinderGeometry(7.9, 8.25, 0.46, 64), stageBaseMat);
  stageBase.position.y = -0.27;
  stageBase.receiveShadow = true;
  showroomStage.add(stageBase);
  const stageTop = new THREE.Mesh(new THREE.CylinderGeometry(7.68, 7.82, 0.08, 64), stageTopMat);
  stageTop.position.y = -0.03;
  stageTop.receiveShadow = true;
  showroomStage.add(stageTop);
  for (const radius of [6.9, 7.55]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, radius === 6.9 ? 0.035 : 0.055, 8, 96), stageAccentMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    showroomStage.add(ring);
  }
  const stageHub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.035, 24), stageAccentMat);
  stageHub.position.y = 0.03;
  showroomStage.add(stageHub);
  scene.add(showroomStage);
  const showroomLightA = new THREE.PointLight(0xffdfb3, 42, 28, 2);
  showroomLightA.position.set(-123, 8.5, 22);
  scene.add(showroomLightA);
  const showroomLightB = new THREE.PointLight(0x9ec9ff, 30, 25, 2);
  showroomLightB.position.set(-104, 7.0, 8);
  scene.add(showroomLightB);

  attachPlayerVehicle('compact');

  // Player headlamps: visible emissive lenses plus two short-range spot beams.
  const playerHeadlampMaterial = new THREE.MeshStandardMaterial({ color: 0xfff3d4, emissive: 0xffe6b2, emissiveIntensity: 0, roughness: 0.24 });
  const playerTailLampMaterial = new THREE.MeshStandardMaterial({ color: 0x7d171c, emissive: 0xff1d29, emissiveIntensity: 0.08, roughness: 0.3 });
  const playerLampGeo = new THREE.BoxGeometry(0.42, 0.13, 0.055);
  const playerHeadlampMeshes = [];
  const playerTailLampMeshes = [];
  for (const side of [-1, 1]) {
    const headLamp = new THREE.Mesh(playerLampGeo, playerHeadlampMaterial);
    headLamp.position.set(side * 0.63, 0.82, -2.22);
    car.add(headLamp); playerHeadlampMeshes.push(headLamp);
    const tailLamp = new THREE.Mesh(playerLampGeo, playerTailLampMaterial);
    tailLamp.position.set(side * 0.63, 0.78, 2.22);
    car.add(tailLamp); playerTailLampMeshes.push(tailLamp);
  }
  const playerSpotlights = [];
  for (const side of [-1, 1]) {
    const spot = new THREE.SpotLight(0xffedc9, 0, 105, 0.25, 0.62, 1.4);
    spot.position.set(side * 0.62, 0.86, -2.05);
    const target = new THREE.Object3D();
    target.position.set(side * 0.8, 0.1, -56);
    car.add(spot, target);
    spot.target = target;
    spot.castShadow = false;
    playerSpotlights.push(spot);
  }

  // Kenney Car Kit NPC fleet. These GLBs share a compact texture atlas and are
  // cloned from one loaded template per vehicle type to keep draw calls/memory modest.
  setLoadingCopy('در حال بارگیری ناوگان خودروهای شهر...');
  const npcModelManifest = {
    sedan: { file: 'sedan.glb' },
    sport: { file: 'sedan-sports.glb' },
    hatch: { file: 'hatchback-sports.glb' },
    suv: { file: 'suv.glb' },
    taxi: { file: 'taxi.glb' },
    van: { file: 'van.glb' },
    police: { file: 'police.glb' },
    racer: { file: 'race.glb' },
    ambulance: { file: 'ambulance.glb' },
    bus: { file: 'city-bus-01.glb', url: './assets/player-cars/city-bus-01.glb', scale: 0.82 }
  };
  const npcModelTemplates = {};
  await Promise.all(Object.entries(npcModelManifest).map(async ([key, spec]) => {
    try {
      const file = spec.file;
      const url = spec.url || `./assets/kenney/cars/Models/GLB%20format/${file}`;
      const asset = await withTimeout(gltfLoader.loadAsync(url), 15000, `NPC ${file}`);
      const model = asset.scene;
      model.scale.setScalar(spec.scale || 1.56);
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      const center = bounds.getCenter(new THREE.Vector3());
      model.position.x -= center.x;
      model.position.y -= bounds.min.y;
      model.position.z -= center.z;
      // Car Kit vehicles face local +Z, while CITY DRIVE forward is local -Z.
      model.rotation.y = Math.PI;
      model.traverse((object) => {
        if (!object.isMesh) return;
        object.castShadow = false;
        object.receiveShadow = true;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          if (material && 'envMapIntensity' in material) {
            material.envMapIntensity = 0.78;
            if ('roughness' in material) material.roughness = Math.min(0.82, Math.max(0.28, material.roughness));
          }
        });
      });
      npcModelTemplates[key] = model;
    } catch (npcAssetError) {
      console.warn(`NPC vehicle ${file} unavailable; this vehicle type will be skipped.`, npcAssetError);
    }
  }));

  const trafficNpcs = [];
  const policeUnits = [];
  let raceRival = null;
  let chaseActive = false;
  let highSpeedTimer = 0;
  let chaseSlowTimer = 0;
  let lastNpcImpactToast = 0;
  let lastPoliceToast = 0;

  function makeNpcVehicle(modelKey, route = {}) {
    const template = npcModelTemplates[modelKey];
    if (!template) return null;
    const group = new THREE.Group();
    const model = template.clone(true);
    group.add(model);
    group.position.set(route.x ?? 0, 0.025, route.z ?? 0);
    group.rotation.y = route.yaw ?? 0;

    const wheels = [];
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      if (!object.isMesh || !/wheel/i.test(object.name || '')) return;
      // Kenney SUV's node named `wheel-back` is the tailgate-mounted spare tire,
      // not a rolling axle wheel. Keep it fixed while the four road wheels rotate.
      if (modelKey === 'suv' && /^wheel-back$/i.test(object.name || '')) return;
      const wheelBounds = new THREE.Box3().setFromObject(object);
      const wheelSize = wheelBounds.getSize(new THREE.Vector3());
      const wheelRadius = Math.max(wheelSize.y, wheelSize.z) * 0.5;
      wheels.push({
        object,
        baseQuaternion: object.quaternion.clone(),
        radius: THREE.MathUtils.clamp(wheelRadius || 0.48, 0.2, 0.9)
      });
    });

    const npcFrontLampMat = new THREE.MeshStandardMaterial({ color: 0xfff0cc, emissive: 0xffe1ad, emissiveIntensity: nightMode ? 1.8 : 0, roughness: 0.24 });
    const npcRearLampMat = new THREE.MeshStandardMaterial({ color: 0x8c1d22, emissive: 0xff2530, emissiveIntensity: nightMode ? 0.9 : 0.08, roughness: 0.28 });
    const npcLampGeo = new THREE.BoxGeometry(modelKey === 'bus' ? 0.34 : 0.25, 0.10, 0.055);
    const npcFrontLamps = [], npcRearLamps = [];
    for (const side of [-1, 1]) {
      const frontLamp = new THREE.Mesh(npcLampGeo, npcFrontLampMat);
      frontLamp.position.set(side * 0.58, modelKey === 'bus' ? 1.02 : 0.72, -2.28);
      group.add(frontLamp); npcFrontLamps.push(frontLamp);
      const rearLamp = new THREE.Mesh(npcLampGeo, npcRearLampMat);
      rearLamp.position.set(side * 0.58, modelKey === 'bus' ? 0.96 : 0.68, 2.28);
      group.add(rearLamp); npcRearLamps.push(rearLamp);
    }
    let beaconRed = null, beaconBlue = null;
    if (modelKey === 'police') {
      const beaconGeometry = new THREE.BoxGeometry(0.22, 0.075, 0.16);
      beaconRed = new THREE.Mesh(beaconGeometry, new THREE.MeshBasicMaterial({ color: 0xff293a, toneMapped: false }));
      beaconBlue = new THREE.Mesh(beaconGeometry, new THREE.MeshBasicMaterial({ color: 0x287dff, toneMapped: false }));
      beaconRed.position.set(-0.2, 1.62, 0);
      beaconBlue.position.set(0.2, 1.62, 0);
      beaconRed.visible = false;
      beaconBlue.visible = false;
      group.add(beaconRed, beaconBlue);
    }
    scene.add(group);
    return {
      modelKey, group, wheels, wheelTravel: 0, beaconRed, beaconBlue,
      frontLamps: npcFrontLamps, rearLamps: npcRearLamps,
      axis: route.axis || 'x',
      road: route.road ?? 0,
      direction: route.direction ?? 1,
      progress: route.progress ?? 0,
      speed: route.speed ?? 11,
      baseLane: route.lane ?? 0,
      lane: route.lane ?? 0,
      targetLane: route.lane ?? 0,
      laneChangeTimer: 4 + Math.random() * 5,
      impactCooldown: 0,
      role: route.role || 'traffic',
      waypointIndex: 1
    };
  }

  const trafficSpecs = [
    ['sedan', 'x', -600,  1, -455, -5.8, 12.5],
    ['hatch', 'x', -360, -1,  310,  5.8, 13.5],
    ['suv', 'x', -120,  1, -220, -5.8, 10.5],
    ['taxi', 'x',  120, -1,  465,  5.8, 12.0],
    ['van', 'x',  360,  1,  -80, -5.8,  9.5],
    ['sport', 'x', 600, -1, -145,  5.8, 15.0],
    ['sedan', 'z', -360,  1,  235,  5.8, 11.5],
    ['suv', 'z', -120, -1, 80, 5.8, 10.5],
    ['taxi', 'z',  120,  1, -160,  5.8, 12.5],
    ['hatch', 'z', 360, -1,  405, -5.8, 13.0],
    ['ambulance', 'z', 600, 1, -505, 5.8, 10.0],
    ['van', 'z', -600, -1, 90, -5.8, 9.8],
    ['bus', 'x', -360, 1, -520, -5.8, 7.8],
    ['bus', 'z', 120, -1, 520, 5.8, 8.1],
    // Second wave: one more vehicle per avenue keeps the large district from feeling empty.
    ['sport', 'x', -600, -1,  -80,  5.8, 14.5],
    ['taxi', 'x', -360,  1, -100, -5.8, 11.8],
    ['hatch', 'x', -120, -1,  220,  5.8, 12.2],
    ['suv', 'x',  120,  1,  120, -5.8, 10.8],
    ['sedan', 'x',  360, -1,  340,  5.8, 12.8],
    ['van', 'x',  600,  1,  280, -5.8, 10.6],
    ['sport', 'z', -360, -1, -190, -5.8, 14.0],
    ['van', 'z', -120,  1, -350, -5.8,  9.6],
    ['hatch', 'z',  120, -1,  270, -5.8, 12.8],
    ['sport', 'z',  360,  1,   10,  5.8, 15.2],
    ['suv', 'z',  600, -1,  -70, -5.8, 11.2],
    ['taxi', 'z', -600,  1, -335,  5.8, 12.0]
  ];
  for (const [model, axis, road, direction, progress, lane, cruiseSpeed] of trafficSpecs) {
    const npc = makeNpcVehicle(model, {
      axis, road, direction, progress, lane, speed: cruiseSpeed, role: 'traffic',
      yaw: axis === 'x' ? (direction > 0 ? -Math.PI / 2 : Math.PI / 2) : (direction > 0 ? Math.PI : 0)
    });
    if (npc) trafficNpcs.push(npc);
  }

  function updateFreewayNpc(npc, dt) {
    if (!npc?.freewayPath || !Number.isFinite(npc.freewayDistance)) return;
    npc.freewayDistance = (npc.freewayDistance + npc.speed * dt) % npc.freewayPathLength;
    const sample = samplePolyline(npc.freewayPath, npc.freewayDistance, true);
    npc.group.position.set(sample.x, 0.025, sample.z);
    npc.group.rotation.y = Math.atan2(-sample.tx, -sample.tz);
    rotateNpcWheels(npc, dt, npc.speed);
  }

  // Twelve additional traffic vehicles (eight on mobile) keep the perimeter expressway alive.
  const freewayNpcCount = isMobile ? 8 : 12;
  const freewayModels = ['sedan', 'sport', 'hatch', 'suv', 'taxi', 'van', 'ambulance', 'suv', 'sedan-sports', 'sport', 'hatch', 'taxi'];
  const resolvedFreewayModels = freewayModels.map((key) => key === 'sedan-sports' ? 'sport' : key);
  const freewayPerLane = Math.ceil(freewayNpcCount / freewayLanePaths.length);
  for (let i = 0; i < freewayNpcCount; i++) {
    const laneIndex = i % freewayLanePaths.length;
    const laneSlot = Math.floor(i / freewayLanePaths.length);
    const lanePath = freewayLanePaths[laneIndex];
    const spacing = freewayLaneLength / freewayPerLane;
    const distance = (laneSlot + 0.22 + laneIndex * 0.075) * spacing;
    const spawn = samplePolyline(lanePath, distance, true);
    const modelKey = resolvedFreewayModels[i % resolvedFreewayModels.length];
    const npc = makeNpcVehicle(modelKey, {
      x: spawn.x, z: spawn.z, yaw: Math.atan2(-spawn.tx, -spawn.tz),
      speed: 25.5 + (i % 5) * 1.55, role: 'highway'
    });
    if (!npc) continue;
    npc.freewayPath = lanePath;
    npc.freewayPathLength = freewayLaneLength;
    npc.freewayDistance = distance;
    trafficNpcs.push(npc);
  }

  // A rival racer continuously laps the central four-avenue circuit.
  const rivalRoute = [
    new THREE.Vector3(-348, 0, -366),
    new THREE.Vector3(348, 0, -366),
    new THREE.Vector3(366, 0, -348),
    new THREE.Vector3(366, 0, 348),
    new THREE.Vector3(348, 0, 366),
    new THREE.Vector3(-348, 0, 366),
    new THREE.Vector3(-366, 0, 348),
    new THREE.Vector3(-366, 0, -348)
  ];
  raceRival = makeNpcVehicle('racer', { x: rivalRoute[0].x, z: rivalRoute[0].z, yaw: -Math.PI / 2, role: 'rival', speed: 20.5 });
  if (raceRival) raceRival.waypointIndex = 1;

  // Patrol cars are ordinary traffic until the player starts a pursuit.
  const policeSpecs = [
    { axis: 'x', road: -360, direction: 1, progress: -500, lane: -5.8, speed: 12, yaw: -Math.PI / 2 },
    { axis: 'z', road: 360, direction: -1, progress: 500, lane: -5.8, speed: 12, yaw: 0 }
  ];
  for (const spec of policeSpecs) {
    const police = makeNpcVehicle('police', { ...spec, role: 'police' });
    if (police) policeUnits.push(police);
  }

  // A real, map-marked garage beside the north freeway service road.
  const garagePosition = new THREE.Vector3(-660, 0, -500);
  const garageDoorPosition = new THREE.Vector3(-678, 0, -500);
  const garageParkingPosition = new THREE.Vector3(-660, 0, -500);
  const garageExitPosition = new THREE.Vector3(-700, 0, -500);
  const garageGroup = new THREE.Group();
  garageGroup.position.copy(garagePosition);
  garageGroup.rotation.y = Math.PI / 2; // The open entrance faces the west freeway shoulder.
  const garageWallMat = new THREE.MeshStandardMaterial({ color: 0x59636a, roughness: 0.88 });
  const garageRoofMat = new THREE.MeshStandardMaterial({ color: 0x27333c, roughness: 0.7, metalness: 0.2 });
  const garageFloorMat = new THREE.MeshStandardMaterial({ color: 0x333b40, roughness: 0.96 });
  const garageAccentMat = new THREE.MeshStandardMaterial({ color: 0xd4a35e, emissive: 0x67421c, emissiveIntensity: 0.35, metalness: 0.35, roughness: 0.45 });
  function garagePart(geometry, material, x, y, z, castShadow = true) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    garageGroup.add(mesh);
    return mesh;
  }
  garagePart(new THREE.BoxGeometry(28, 0.28, 34), garageFloorMat, 0, 0, 0, false);
  // The north-facing entrance is intentionally open; no garage door blocks the trigger area.
  garagePart(new THREE.BoxGeometry(1.0, 8.2, 34), garageWallMat, -13.6, 4.1, 0);
  garagePart(new THREE.BoxGeometry(1.0, 8.2, 34), garageWallMat, 13.6, 4.1, 0);
  garagePart(new THREE.BoxGeometry(27.5, 8.2, 1.0), garageWallMat, 0, 4.1, 16.4);
  garagePart(new THREE.BoxGeometry(28.8, 0.75, 35), garageRoofMat, 0, 8.55, 0);
  garagePart(new THREE.BoxGeometry(28.8, 0.22, 0.75), garageAccentMat, 0, 8.95, -16.8, false);
  for (const x of [-12.7, 12.7]) {
    garagePart(new THREE.BoxGeometry(1.1, 8.0, 1.1), garageAccentMat, x, 4.0, -16.2);
    garagePart(new THREE.BoxGeometry(0.25, 4.1, 0.25), garageAccentMat, x, 2.05, 16.95, false);
  }
  const garageSignCanvas = document.createElement('canvas');
  garageSignCanvas.width = 512; garageSignCanvas.height = 128;
  const garageSignCtx = garageSignCanvas.getContext('2d');
  garageSignCtx.fillStyle = '#101a23'; garageSignCtx.fillRect(0, 0, 512, 128);
  garageSignCtx.fillStyle = '#e2b978'; garageSignCtx.font = '900 68px Arial'; garageSignCtx.textAlign = 'center'; garageSignCtx.textBaseline = 'middle';
  garageSignCtx.fillText('CITY GARAGE', 256, 66);
  const garageSignTex = new THREE.CanvasTexture(garageSignCanvas); garageSignTex.colorSpace = THREE.SRGBColorSpace;
  const garageSign = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.5), new THREE.MeshBasicMaterial({ map: garageSignTex, transparent: false, toneMapped: false }));
  garageSign.position.set(0, 6.5, -17.0); garageGroup.add(garageSign);
  scene.add(garageGroup);
  // Solid garage walls, leaving the full north-facing doorway clear for entry.
  buildingBounds.push(
    // East/back wall, two long side walls, and two front posts. The middle of the west-facing doorway stays open.
    { minX: -644.6, maxX: -642.8, minZ: -513.7, maxZ: -486.3 },
    { minX: -677.5, maxX: -643.2, minZ: -514.6, maxZ: -512.8 },
    { minX: -677.5, maxX: -643.2, minZ: -487.2, maxZ: -485.4 },
    { minX: -677.7, maxX: -675.4, minZ: -513.7, maxZ: -511.7 },
    { minX: -677.7, maxX: -675.4, minZ: -488.3, maxZ: -486.3 }
  );
  const garageDriveway = new THREE.Mesh(new THREE.PlaneGeometry(53, 14), highwayRoadMat);
  garageDriveway.rotation.x = -Math.PI / 2;
  garageDriveway.position.set(-703, 0.045, -500);
  garageDriveway.receiveShadow = true;
  scene.add(garageDriveway);
  const garageDriveLine = new THREE.Mesh(new THREE.PlaneGeometry(49, 0.16), highwayLineMat);
  garageDriveLine.rotation.x = -Math.PI / 2; garageDriveLine.position.set(-703, 0.07, -500); scene.add(garageDriveLine);
  const garageMarker = new THREE.Group();
  const garageMarkerRing = new THREE.Mesh(new THREE.TorusGeometry(5.3, 0.3, 10, 48), new THREE.MeshBasicMaterial({ color: 0x8be0b1, transparent: true, opacity: 0.95 }));
  garageMarkerRing.rotation.x = Math.PI / 2; garageMarkerRing.position.set(-678, 0.18, -500); garageMarker.add(garageMarkerRing);
  const garageMarkerBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 7.0, 10), new THREE.MeshBasicMaterial({ color: 0x8be0b1, transparent: true, opacity: 0.23 }));
  garageMarkerBeam.position.set(-678, 3.7, -500); garageMarker.add(garageMarkerBeam);
  scene.add(garageMarker);
  const garagePointLight = new THREE.PointLight(0xffd9a1, 0, 38, 2);
  garagePointLight.position.set(-660, 6, -500); scene.add(garagePointLight);

  // Night lighting for streets and car fleets. NPC head/tail lamps are emissive;
  // only the player gets real spot beams to keep mobile GPU cost bounded.
  const cityNightLights = [];
  for (const [x, z] of [[-360,-360],[-120,-360],[120,-360],[360,-360],[-360,0],[0,0],[360,0],[-360,360],[-120,360],[120,360],[360,360]]) {
    const lamp = new THREE.PointLight(0xffd8a2, 0, 68, 2);
    lamp.position.set(x + 13, 9.5, z + 13);
    scene.add(lamp); cityNightLights.push(lamp);
  }

  // Sixteen checkpoint races: eight legal daylight events and eight illegal night events.
  // Day/night events share the same eight venues and routes; only the legality and police rules change.
  const raceRoutePairs = [
    [[-360,-360],[-120,-360],[-120,-120],[-360,-120]],
    [[-120,-360],[120,-360],[120,-120],[-120,-120]],
    [[120,-360],[360,-360],[360,-120],[120,-120]],
    [[-360,-120],[-120,-120],[-120,120],[-360,120]],
    [[-120,-120],[120,-120],[120,120],[-120,120]],
    [[120,-120],[360,-120],[360,120],[120,120]],
    [[-360,120],[-120,120],[-120,360],[-360,360]],
    [[120,120],[360,120],[360,360],[120,360]]
  ];
  const raceNames = ['چهارراه شمالی','حلقه تجاری','مسیر برج‌ها','خیابان ساحلی','مرکز شهر','بلوار شرقی','محله غربی','بلوار جنوبی'];
  const raceDefinitions = [
    ...raceRoutePairs.map((points, index) => ({ id: index + 1, name: raceNames[index], mode: 'day', legal: true, route: points.map(([x, z]) => new THREE.Vector3(x, 0.16, z)), targetLaps: 1 })),
    ...raceRoutePairs.map((points, index) => ({ id: index + 9, name: raceNames[index], mode: 'night', legal: false, route: points.map(([x, z]) => new THREE.Vector3(x, 0.16, z)), targetLaps: 1 }))
  ];
  const raceMarkerGroup = new THREE.Group(); scene.add(raceMarkerGroup);
  const raceCheckpointObjects = [];
  const raceRingMaterial = new THREE.MeshBasicMaterial({ color: 0x7ed7ff, transparent: true, opacity: 0.26, side: THREE.DoubleSide });
  const raceActiveRingMaterial = new THREE.MeshBasicMaterial({ color: 0xffd16f, transparent: true, opacity: 0.96, side: THREE.DoubleSide });
  const raceArrow = new THREE.Group();
  const arrowStem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.0, 10), new THREE.MeshBasicMaterial({ color: 0xffd16f, toneMapped: false }));
  arrowStem.rotation.x = -Math.PI / 2; arrowStem.position.z = -0.75; raceArrow.add(arrowStem);
  const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.58, 1.2, 5), new THREE.MeshBasicMaterial({ color: 0xffd16f, toneMapped: false }));
  arrowHead.rotation.x = -Math.PI / 2; arrowHead.position.z = -1.7; raceArrow.add(arrowHead);
  raceArrow.visible = false; scene.add(raceArrow);

  function updateTimeHud() {
    if (!timeToggleButton) return;
    timeToggleButton.textContent = nightMode ? '☾ شب · بازگشت از گاراژ' : '☀ روز · شروع شب';
    timeToggleButton.classList.toggle('night', nightMode);
    timeToggleButton.setAttribute('aria-pressed', String(nightMode));
  }
  function setWorldTime(night) {
    nightMode = Boolean(night);
    hemi.intensity = nightMode ? 0.34 : 1.22;
    sun.intensity = nightMode ? 0.035 : 3.0;
    fill.intensity = nightMode ? 0.13 : 0.38;
    moonLight.intensity = nightMode ? 0.82 : 0;
    moonLight.position.copy(car.position).add(new THREE.Vector3(180, 240, 190));
    scene.background = nightMode ? new THREE.Color(0x071323) : daySkyBackground;
    if (proceduralSkyMaterial) proceduralSkyMaterial.color.set(nightMode ? 0x26344f : 0xffffff);
    if (!hdrSkyReady && scene.fog) scene.fog.color.set(nightMode ? 0x0b1725 : 0xc8d7e1);
    else scene.fog.color.set(nightMode ? 0x101b2c : 0xc8d7e1);
    scene.fog.density = nightMode ? 0.00042 : 0.00028;
    renderer.toneMappingExposure = nightMode ? 0.78 : 1.16;
    if (typeof sunHalo !== 'undefined') sunHalo.visible = !nightMode;
    dustField.visible = !nightMode;
    cloudGroup.children.forEach((sprite) => { sprite.material.opacity = nightMode ? 0.035 : 0.2; });
    playerHeadlampMaterial.emissiveIntensity = nightMode ? 2.0 : 0;
    playerTailLampMaterial.emissiveIntensity = nightMode ? 1.25 : 0.08;
    playerSpotlights.forEach((spot) => { spot.intensity = nightMode ? 58 : 0; });
    for (const npc of [...trafficNpcs, ...policeUnits, ...(raceRival ? [raceRival] : [])]) {
      npc.frontLamps?.forEach((lamp) => { lamp.material.emissiveIntensity = nightMode ? 2.0 : 0; });
      npc.rearLamps?.forEach((lamp) => { lamp.material.emissiveIntensity = nightMode ? 1.1 : 0.08; });
    }
    cityNightLights.forEach((lamp) => { lamp.intensity = nightMode ? 11 : 0; });
    garagePointLight.intensity = nightMode ? 22 : 0;
    windowMat.emissiveIntensity = nightMode ? 1.05 : 0.22;
    updateTimeHud();
    refreshRaceMenu();
    updateChaseHud();
  }

  function formatRaceTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remain = seconds - minutes * 60;
    return `${String(minutes).padStart(2,'0')}:${remain.toFixed(1).padStart(4,'0')}`;
  }
  function clearRaceMarkers() {
    while (raceMarkerGroup.children.length) raceMarkerGroup.remove(raceMarkerGroup.children[0]);
    raceCheckpointObjects.length = 0;
    raceArrow.visible = false;
  }
  function refreshRaceMenu() {
    const list = $('race-list');
    if (!list) return;
    list.replaceChildren();
    const mode = nightMode ? 'night' : 'day';
    const races = raceDefinitions.filter((race) => race.mode === mode);
    const title = $('race-panel-title');
    const subtitle = $('race-panel-subtitle');
    if (title) title.textContent = nightMode ? 'مسابقات شب · غیرقانونی' : 'مسابقات روز · قانونی';
    if (subtitle) subtitle.textContent = nightMode ? '۸ رقابت شبانه؛ در دید پلیس قرار بگیری تحت تعقیب می‌روی.' : '۸ رقابت قانونی روز؛ سرعت بالا باعث جریمه یا تعقیب نمی‌شود.';
    races.forEach((race, index) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'race-option';
      button.innerHTML = `<span><strong>${String(index + 1).padStart(2,'0')} · ${race.name}</strong><small>${nightMode ? 'مسابقه شبانه · غیرقانونی' : 'مسابقه روزانه · قانونی'} · ${race.route.length} چک‌پوینت</small></span><em>شروع ←</em>`;
      button.addEventListener('click', () => startRace(race.id));
      list.appendChild(button);
    });
  }
  function startRace(id) {
    if (currentRace) { toast('ابتدا مسابقه فعلی را تمام کن.'); return; }
    const race = raceDefinitions.find((item) => item.id === id);
    if (!race || race.mode !== (nightMode ? 'night' : 'day')) return;
    if (inGarage || carHealth <= 0) { toast('برای شروع مسابقه ابتدا از گاراژ خارج شو و خودرو را تعمیر کن.'); return; }
    const first = race.route[0], second = race.route[1];
    const dx = second.x - first.x, dz = second.z - first.z;
    const length = Math.max(1, Math.hypot(dx, dz));
    car.position.set(first.x - dx / length * 18, 0, first.z - dz / length * 18);
    car.rotation.y = Math.atan2(-dx, -dz);
    speed = 0; steeringAngle = 0; playerWheelTravel = 0;
    currentRace = race;
    raceCheckpointIndex = 1;
    raceElapsed = 0;
    clearRaceMarkers();
    for (let i = 1; i <= race.route.length; i++) {
      const point = race.route[i % race.route.length];
      const active = i === 1;
      const marker = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(active ? 7.0 : 5.7, active ? 0.42 : 0.2, 10, 40), active ? raceActiveRingMaterial : raceRingMaterial);
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.25; marker.add(ring);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 8, 8), new THREE.MeshBasicMaterial({ color: active ? 0xffd16f : 0x6ab8e9, transparent: true, opacity: active ? 0.34 : 0.12 }));
      beam.position.y = 4.2; marker.add(beam);
      marker.position.set(point.x, 0, point.z);
      marker.userData.checkpoint = i;
      marker.visible = active;
      raceMarkerGroup.add(marker); raceCheckpointObjects.push(marker);
    }
    raceArrow.visible = true;
    $('race-panel')?.classList.add('hidden');
    $('race-hud')?.classList.remove('hidden');
    if (raceHudName) raceHudName.textContent = `${race.name} · ${nightMode ? 'غیرقانونی' : 'قانونی'}`;
    if (raceHudProgress) raceHudProgress.textContent = `چک‌پوینت ۱ / ${race.route.length}`;
    if (nightMode) toast('مسابقه شبانه شروع شد؛ از دید پلیس دور بمان!');
    else toast('مسابقه روز قانونی شروع شد؛ همه چک‌پوینت‌ها را به ترتیب رد کن.');
  }
  function finishRace() {
    if (!currentRace) return;
    const name = currentRace.name;
    const elapsed = raceElapsed;
    currentRace = null;
    clearRaceMarkers();
    $('race-hud')?.classList.add('hidden');
    toast(`مسابقه ${name} تمام شد · زمان ${formatRaceTime(elapsed)}`);
  }
  function updateRace(dt) {
    if (!currentRace) return;
    raceElapsed += dt;
    const target = currentRace.route[raceCheckpointIndex % currentRace.route.length];
    const dx = target.x - car.position.x, dz = target.z - car.position.z;
    const distance = Math.hypot(dx, dz);
    raceArrow.position.set(car.position.x, car.position.y + 5.4, car.position.z);
    raceArrow.rotation.y = Math.atan2(-dx, -dz);
    if (raceHudTime) raceHudTime.textContent = formatRaceTime(raceElapsed);
    if (distance < 22) {
      const previousIndex = raceCheckpointIndex;
      raceCheckpointIndex++;
      if (raceCheckpointIndex > currentRace.route.length) { finishRace(); return; }
      raceCheckpointObjects.forEach((marker, index) => {
        marker.visible = index === raceCheckpointIndex - 1;
        const ring = marker.children[0];
        if (ring) ring.material = index === raceCheckpointIndex - 1 ? raceActiveRingMaterial : raceRingMaterial;
      });
      if (raceHudProgress) raceHudProgress.textContent = `چک‌پوینت ${Math.min(raceCheckpointIndex, currentRace.route.length)} / ${currentRace.route.length}`;
      if (previousIndex < currentRace.route.length) toast('چک‌پوینت ثبت شد!');
    }
  }

  function policeCanSeePlayer(unit) {
    const delta = car.position.clone().sub(unit.group.position);
    const distance = delta.length();
    if (distance > 175 || distance < 0.1) return false;
    delta.normalize();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(unit.group.quaternion);
    return forward.dot(delta) > -0.05;
  }
  function updateNightWanted(dt) {
    if (!nightMode || inGarage) return;
    const spotted = policeUnits.some(policeCanSeePlayer);
    if (spotted) {
      policeLostSightTimer = 0;
      policeSearchTimer = 0;
      if (!chaseActive) {
        wantedStars = wantedStars === 0 ? 1 : Math.min(5, Math.max(3, wantedStars + 1));
        updateChaseHud();
        beginPoliceChase('spotted');
      }
    } else if (chaseActive) {
      policeLostSightTimer += dt;
      if (policeLostSightTimer > 7.5) {
        chaseActive = false;
        wantedStars = Math.max(2, wantedStars);
        policeUnits.forEach((unit) => { if (unit.beaconRed) unit.beaconRed.visible = false; if (unit.beaconBlue) unit.beaconBlue.visible = false; });
        policeLostSightTimer = 0;
        policeSearchTimer = 0;
        updateChaseHud();
        toast('پلیس گمت کرده؛ ۲ ستاره جست‌وجو باقی ماند. اگر دوباره دیده شوی، تعقیب شدیدتر می‌شود.');
      }
    } else if (wantedStars >= 2) {
      policeSearchTimer += dt;
      if (policeSearchTimer > 36) {
        wantedStars = 0; policeReacquisitions = 0; policeSearchTimer = 0;
        updateChaseHud();
        toast('تعقیب پلیس پایان یافت؛ سطح تحت تعقیب صفر شد.');
      }
    }
  }

  function setNightModeFromButton() {
    if (nightMode) {
      toast('برای پایان شب باید به گاراژ بروی و E را بزنی.');
      return;
    }
    if (currentRace) { toast('ابتدا مسابقه را تمام کن.'); return; }
    setWorldTime(true);
    toast('شب شروع شد؛ چراغ خودروها روشن شد و مسابقات شبانه غیرقانونی‌اند.');
  }
  function interactWithGarage() {
    if (inGarage) {
      inGarage = false;
      car.position.copy(garageExitPosition);
      car.rotation.set(0, Math.PI / 2, 0);
      speed = 0;
      toast('از گاراژ خارج شدی. رانندگی آزاد!');
      return;
    }
    const distance = car.position.distanceTo(garageDoorPosition);
    if (distance > 25) { toast('برای ورود، به ورودی گاراژ نزدیک شو.'); return; }
    if (chaseActive || wantedStars > 0) {
      toast('در زمان تعقیب یا جست‌وجوی پلیس نمی‌توانی وارد گاراژ شوی!');
      return;
    }
    if (currentRace) {
      currentRace = null; clearRaceMarkers(); raceHud?.classList.add('hidden');
      toast('مسابقه لغو شد؛ وارد گاراژ شدی.');
    }
    inGarage = true;
    speed = 0;
    car.position.copy(garageParkingPosition);
    car.rotation.set(0, Math.PI / 2, 0);
    carHealth = 100; engineDisabled = false; damageCooldown = 0;
    updateVehicleHealthHud();
    if (nightMode) setWorldTime(false);
    wantedStars = 0; policeReacquisitions = 0; policeSearchTimer = 0;
    updateChaseHud();
    toast('خودرو تعمیر شد؛ شب تمام شد و به روز برگشتی. برای خروج E را بزن.');
  }
  function updateGaragePrompt() {
    const nearDoor = car.position.distanceTo(garageDoorPosition) < 27;
    if (garagePrompt) garagePrompt.classList.toggle('hidden', !nearDoor && !inGarage);
    if (garagePromptTitle) garagePromptTitle.textContent = inGarage ? 'داخل گاراژ' : 'CITY GARAGE';
    if (garagePromptCopy) garagePromptCopy.textContent = inGarage ? 'برای خروج E را بزن' : (chaseActive || wantedStars > 0 ? 'پلیس در تعقیب است؛ ورود قفل است' : 'برای ورود و تعمیر خودرو E را بزن');
  }
  const shadowLightOffset = new THREE.Vector3(-128, 205, -142);
  function updatePlayerShadowFocus() {
    sun.position.copy(car.position).add(shadowLightOffset);
    sun.target.position.set(car.position.x, 0, car.position.z);
    sun.target.updateMatrixWorld();
  }
  updatePlayerShadowFocus();

  // Soft contact shadow under the car complements the real directional-light shadow.
  // A radial alpha texture avoids the hard black disk and oversized blue neon glow.
  const carShadowTexture = makeRadialTexture('rgba(5,8,12,.52)', 'rgba(5,8,12,0)', 256);
  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48),
    new THREE.MeshBasicMaterial({
      map: carShadowTexture,
      color: 0x18202a,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      toneMapped: false
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.028;
  shadowPlane.scale.set(1.24, 2.35, 1);
  car.add(shadowPlane);

  // Subtle lane-side markings and a central roundabout landmark.
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 11.6, 0.18, 48), mat(0x425448, 0.96));
  plaza.position.set(120, 0.10, 120); plaza.receiveShadow = true; scene.add(plaza);
  const plazaRing = new THREE.Mesh(new THREE.TorusGeometry(12.1, 0.18, 8, 64), chromeMat);
  plazaRing.rotation.x = Math.PI / 2; plazaRing.position.set(120, 0.22, 120); scene.add(plazaRing);
  const centerPlanter = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.6, 1.25, 24), mat(0x303b36, 0.95));
  centerPlanter.position.set(120, 0.78, 120); scene.add(centerPlanter);
  // Plant the landmark tree with the same Kenney GLB models used around the city.
  // The old addTree() call referenced a helper that no longer exists in Alpha 1.1.
  const plazaTreeSource = natureSources.detailed || natureSources.oak || natureSources.pine;
  if (plazaTreeSource) {
    addInstancedAsset(plazaTreeSource, [{ x: 120, y: 1.28, z: 120, scale: 5.9, rotation: 0 }]);
  } else {
    // Graceful procedural fallback if none of the tree GLBs can be loaded.
    const plazaTree = new THREE.Group();
    const plazaTrunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.62, 5.2, 7),
      mat(0x51402f, 0.98)
    );
    plazaTrunk.position.y = 2.6;
    plazaTrunk.castShadow = true;
    plazaTree.add(plazaTrunk);
    const plazaCanopy = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3.1, 1),
      mat(0x3c5140, 0.96)
    );
    plazaCanopy.position.y = 6.1;
    plazaCanopy.scale.set(1.1, 1.28, 1.05);
    plazaCanopy.castShadow = true;
    plazaTree.add(plazaCanopy);
    plazaTree.position.set(120, 1.28, 120);
    scene.add(plazaTree);
  }

  // Driving simulation.
  const keys = Object.create(null);
  const touchInput = { left: false, right: false, forward: false, brake: false };
  const input = { steer: 0, throttle: 0, brake: false, handbrake: false };
  let speed = 0;
  let paused = true;
  let cameraMode = 1; // 0: hood view, 1: chase (default), 2: cinematic
  let nightMode = false;
  let carHealth = 100;
  let damageCooldown = 0;
  let engineDisabled = false;
  let wantedStars = 0;
  let policeLostSightTimer = 0;
  let policeSearchTimer = 0;
  let policeReacquisitions = 0;
  let inGarage = false;
  let currentRace = null;
  let raceCheckpointIndex = 0;
  let raceElapsed = 0;
  let lastToast = 0;
  let lastMapPaint = 0;
  let visualExposure = renderer.toneMappingExposure;
  const clock = new THREE.Clock();
  const mapCanvas = /** @type {HTMLCanvasElement | null} */ ($('minimap'));
  const mapCtx = mapCanvas?.getContext('2d') || null;

  const modeStatus = $('mode-status');
  const modeStatusLabel = $('mode-status-label');
  const chaseButton = $('chase-button');
  const timeToggleButton = $('time-toggle-button');
  const raceOpenButton = $('race-open-button');
  const healthValueEl = $('health-value');
  const healthFillEl = $('health-fill');
  const wantedStarsEl = $('wanted-stars');
  const garagePrompt = $('garage-prompt');
  const garagePromptTitle = $('garage-prompt-title');
  const garagePromptCopy = $('garage-prompt-copy');
  const raceHud = $('race-hud');
  const raceHudName = $('race-hud-name');
  const raceHudProgress = $('race-hud-progress');
  const raceHudTime = $('race-hud-time');

  function updateChaseHud() {
    if (modeStatus) {
      if (modeStatusLabel) modeStatusLabel.textContent = chaseActive ? 'POLICE PURSUIT' : (nightMode ? 'NIGHT · ILLEGAL' : 'DAY · LEGAL');
      modeStatus.classList.toggle('pursuit-active', chaseActive);
    }
    if (chaseButton) {
      chaseButton.textContent = chaseActive ? 'پایان تعقیب' : (nightMode ? 'تعقیب شبانه · F' : 'گشت پلیس فعال');
      chaseButton.classList.toggle('active', chaseActive);
      chaseButton.setAttribute('aria-pressed', String(chaseActive));
    }
    if (wantedStarsEl) {
      wantedStarsEl.textContent = '★'.repeat(wantedStars) + '☆'.repeat(5 - wantedStars);
      wantedStarsEl.classList.toggle('no-wanted', wantedStars === 0);
    }
  }

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(lastToast);
    lastToast = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function updateVehicleHealthHud() {
    if (healthValueEl) healthValueEl.textContent = `${Math.round(carHealth)}%`;
    if (healthFillEl) healthFillEl.style.width = `${Math.max(0, carHealth)}%`;
    if (healthFillEl) healthFillEl.style.background = carHealth < 28
      ? 'linear-gradient(90deg,#9f202c,#ec5960)'
      : carHealth < 58 ? 'linear-gradient(90deg,#c7793e,#e9c16a)'
      : 'linear-gradient(90deg,#d94e54,#e8ba63 58%,#83d39a)';
  }

  // Initialize the world only after all temporal-dead-zone state and HUD refs exist.
  setWorldTime(false);
  updateVehicleHealthHud();
  updateChaseHud();

  function applyVehicleDamage(amount, reason = 'برخورد', now = performance.now()) {
    if (damageCooldown > 0 || carHealth <= 0 || inGarage) return;
    const actual = THREE.MathUtils.clamp(amount, 1, 45);
    carHealth = Math.max(0, carHealth - actual);
    damageCooldown = 0.72;
    updateVehicleHealthHud();
    if (carHealth <= 0) {
      engineDisabled = true;
      speed = 0;
      toast('خودرو از کار افتاد! برای تعمیر به گاراژ برو.');
    } else {
      toast(`${reason} · ${Math.round(actual)}٪ آسیب`);
    }
  }

  $('vehicle-name').textContent = playerVehicleSpecs[selectedVehicleKey]?.short || '2000s SPORT COMPACT';

  document.querySelectorAll('[data-vehicle]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.vehicle;
      if (attachPlayerVehicle(key, true)) {
        playerWheelTravel = 0;
      }
    });
  });

  function updateShowroomCamera(dt = 0.04) {
    // Desktop: shift the look target slightly toward the selector panel so the
    // rotating vehicle sits clearly in the open preview area to its left.
    // Mobile: aim lower and widen the view so the car stays above the bottom UI.
    const target = car.position.clone().add(new THREE.Vector3(
      isMobile ? 0 : 4.4,
      isMobile ? -0.85 : 0.88,
      0
    ));
    const desired = car.position.clone().add(new THREE.Vector3(
      isMobile ? 8.6 : 9.2,
      isMobile ? 7.0 : 5.3,
      isMobile ? 15.0 : 11.8
    ));
    camera.position.lerp(desired, 1 - Math.exp(-4.2 * dt));
    camera.lookAt(target);
  }

  function setPaused(value) {
    paused = value;
    $('pause-screen').classList.toggle('visible', value && !$('start-screen').classList.contains('visible'));
    $('hud').classList.toggle('hidden', value || $('start-screen').classList.contains('visible'));
    $('touch-controls').classList.toggle('hidden', value || $('start-screen').classList.contains('visible'));
    if (!value) clock.getDelta();
  }

  function resetCar() {
    car.position.set(-114, 0, 15);
    car.rotation.set(0, 0, 0);
    speed = 0;
    steeringAngle = 0;
    playerWheelTravel = 0;
    carHealth = 100; engineDisabled = false; damageCooldown = 0;
    updateVehicleHealthHud();
    toast('ریست شدی و خودرو تعمیر شد.');
  }

  function setCameraMode() {
    cameraMode = (cameraMode + 1) % 3;
    const labels = ['نمای کاپوت', 'نمای تعقیبی', 'نمای سینمایی'];
    toast(labels[cameraMode]);
  }

  window.addEventListener('keydown', (event) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    keys[event.code] = true;
    if (!event.repeat && event.code === 'Escape') {
      if ($('start-screen').classList.contains('visible')) return;
      setPaused(!paused);
    }
    if (!event.repeat && event.code === 'KeyC') setCameraMode();
    if (!event.repeat && event.code === 'KeyR') resetCar();
    if (!event.repeat && event.code === 'KeyF') requestPoliceControl();
    if (!event.repeat && event.code === 'KeyE' && !$('start-screen').classList.contains('visible')) interactWithGarage();
    if (!event.repeat && event.code === 'KeyM' && !$('start-screen').classList.contains('visible')) {
      refreshRaceMenu(); $('race-panel')?.classList.toggle('hidden');
    }
  });
  window.addEventListener('keyup', (event) => { keys[event.code] = false; });
  function clearInputs() {
    for (const key of Object.keys(keys)) keys[key] = false;
    for (const control of Object.keys(touchInput)) touchInput[control] = false;
    input.steer = 0; input.throttle = 0; input.brake = false; input.handbrake = false;
  }
  window.addEventListener('blur', clearInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearInputs();
      if (!paused && !$('start-screen').classList.contains('visible')) setPaused(true);
    }
  });

  $('start-button').addEventListener('click', () => {
    $('start-screen').classList.remove('visible');
    $('race-panel')?.classList.add('hidden');
    showroomStage.visible = false;
    inGarage = false;
    car.rotation.set(0, 0, 0);
    car.position.set(-114, 0, 15);
    steeringAngle = 0;
    playerWheelTravel = 0;
    camera.fov = 63;
    camera.updateProjectionMatrix();
    $('hud').classList.remove('hidden');
    if (window.matchMedia('(pointer: coarse)').matches) $('touch-controls').classList.remove('hidden');
    paused = false;
    clock.getDelta();
    toast('ترافیک و رقیب فعال‌اند؛ F برای شروع تعقیب پلیس');
  });
  $('pause-button').addEventListener('click', () => setPaused(true));
  $('resume-button').addEventListener('click', () => setPaused(false));
  $('restart-button').addEventListener('click', () => { resetCar(); setPaused(false); });
  $('camera-button').addEventListener('click', setCameraMode);
  chaseButton?.addEventListener('click', requestPoliceControl);
  timeToggleButton?.addEventListener('click', setNightModeFromButton);
  raceOpenButton?.addEventListener('click', () => {
    if (currentRace) { toast('مسابقه در حال اجراست؛ چک‌پوینت‌ها را کامل کن.'); return; }
    refreshRaceMenu(); $('race-panel')?.classList.remove('hidden');
  });
  $('race-close-button')?.addEventListener('click', () => $('race-panel')?.classList.add('hidden'));

  // Touch input, also works with a mouse on desktop.
  const touchButtons = /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-control]'));
  const touchMap = { left: 'left', right: 'right', forward: 'forward', brake: 'brake' };
  touchButtons.forEach(button => {
    const control = touchMap[button.dataset.control];
    if (!control) return;
    const down = (e) => { e.preventDefault(); button.setPointerCapture?.(e.pointerId); touchInput[control] = true; };
    const up = (e) => { e.preventDefault(); touchInput[control] = false; };
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('lostpointercapture', up);
  });

  function readControls() {
    const left = keys.KeyA || keys.ArrowLeft || touchInput.left;
    const right = keys.KeyD || keys.ArrowRight || touchInput.right;
    const forward = keys.KeyW || keys.ArrowUp || touchInput.forward;
    const reverse = keys.KeyS || keys.ArrowDown;
    const brake = keys.Space || touchInput.brake;
    input.steer = (left ? -1 : 0) + (right ? 1 : 0);
    input.throttle = forward ? 1 : reverse ? -0.62 : 0;
    input.brake = Boolean(brake);
    input.handbrake = Boolean(keys.Space);
  }

  function moveToward(value, target, maxDelta) {
    if (value < target) return Math.min(value + maxDelta, target);
    return Math.max(value - maxDelta, target);
  }

  function updateCar(dt) {
    if (inGarage) { speed = 0; return; }
    readControls();
    if (engineDisabled) { input.throttle = 0; input.brake = true; }
    damageCooldown = Math.max(0, damageCooldown - dt);
    const maxForward = 42; // 151 km/h; more controllable for this compact city.
    const maxReverse = 9;
    if (input.brake || input.handbrake) {
      speed = moveToward(speed, 0, (input.handbrake ? 30 : 22) * dt);
    } else if (input.throttle > 0) {
      speed += (speed < 0 ? 21 : 10.5) * dt;
    } else if (input.throttle < 0) {
      speed -= (speed > 0 ? 23 : 7.5) * dt;
    } else {
      speed = moveToward(speed, 0, 1.35 * dt);
    }
    speed = THREE.MathUtils.clamp(speed, -maxReverse, maxForward);
    if (Math.abs(speed) < 0.035 && input.throttle === 0) speed = 0;

    const speedRatio = THREE.MathUtils.clamp(Math.abs(speed) / maxForward, 0, 1);
    // Large steering angle at parking/city speeds, progressively smaller at
    // motorway speed. Damping keeps the tyres from snapping sideways instantly.
    const maxSteerAngle = THREE.MathUtils.lerp(0.46, 0.12, speedRatio);
    steeringAngle = THREE.MathUtils.damp(steeringAngle, -input.steer * maxSteerAngle, 9.5, dt);
    const wheelbase = 2.9;
    const yawRate = (speed / wheelbase) * Math.tan(steeringAngle) * 0.25;
    car.rotation.y += yawRate * dt;

    // Accumulate metres travelled, then derive each tyre's angular rotation
    // from its own measured radius. This prevents the sideways-skating look.
    playerWheelTravel += speed * dt;
    playerWheelSteerQuaternion.setFromAxisAngle(vehicleWheelSteerAxis, steeringAngle);
    for (const wheel of playerWheelData) {
      playerWheelSpinQuaternion.setFromAxisAngle(vehicleWheelSpinAxis, -playerWheelTravel / wheel.radius);
      // Apply tyre spin and front steering in the vehicle parent's frame
      // BEFORE the authored wheel pivot. Some GLBs rotate right-side pivots
      // 180 degrees around Y to face the rim outward; post-multiplying an
      // X-axis spin would reverse the right wheels' rolling direction.
      wheel.object.quaternion.copy(playerWheelSpinQuaternion).multiply(wheel.baseQuaternion);
      if (wheel.front) wheel.object.quaternion.premultiply(playerWheelSteerQuaternion);
    }

    const previousPosition = car.position.clone();
    const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion);
    car.position.addScaledVector(forwardDir, speed * dt);
    // Basic solid-building collision so the vehicle cannot drive through city blocks.
    let hitBuilding = false;
    for (const b of buildingBounds) {
      const collisionMargin = 1.35;
      if (car.position.x > b.minX - collisionMargin && car.position.x < b.maxX + collisionMargin &&
          car.position.z > b.minZ - collisionMargin && car.position.z < b.maxZ + collisionMargin) {
        hitBuilding = true;
        break;
      }
    }
    let hitBarrier = false;
    if (!hitBuilding) {
      for (const barrier of roadBarrierColliders) {
        if (car.position.x < barrier.minX || car.position.x > barrier.maxX ||
            car.position.z < barrier.minZ || car.position.z > barrier.maxZ) continue;
        const vx = barrier.bx - barrier.ax, vz = barrier.bz - barrier.az;
        const lengthSq = vx * vx + vz * vz;
        const t = lengthSq > 1e-8
          ? THREE.MathUtils.clamp(((car.position.x - barrier.ax) * vx + (car.position.z - barrier.az) * vz) / lengthSq, 0, 1)
          : 0;
        const dx = car.position.x - (barrier.ax + vx * t);
        const dz = car.position.z - (barrier.az + vz * t);
        if (dx * dx + dz * dz < barrier.radius * barrier.radius) { hitBarrier = true; break; }
      }
    }
    if (hitBuilding || hitBarrier) {
      const impactSpeed = Math.abs(speed);
      car.position.copy(previousPosition);
      speed *= hitBarrier ? -0.12 : -0.16;
      if (impactSpeed > 1.5) applyVehicleDamage(THREE.MathUtils.clamp((impactSpeed - 1.5) * 0.48, 2, 24), hitBarrier ? 'برخورد با گاردریل' : 'برخورد با ساختمان');
    }
    // Keep the playable district bounded without a hard world edge in view.
    car.position.x = THREE.MathUtils.clamp(car.position.x, -790, 790);
    car.position.z = THREE.MathUtils.clamp(car.position.z, -790, 790);

    const bodyRoll = -steeringAngle * Math.min(Math.abs(speed) / 42, 1) * 0.10;
    car.rotation.z = THREE.MathUtils.damp(car.rotation.z, bodyRoll, 5, dt);
    car.position.y = Math.sin(performance.now() * 0.004) * Math.min(Math.abs(speed) / 42, 1) * 0.014;
    $('speed-value').textContent = String(Math.round(Math.abs(speed) * 3.6)).padStart(3, '0');
  }

  function headingForAxis(axis, direction) {
    if (axis === 'x') return direction > 0 ? -Math.PI / 2 : Math.PI / 2;
    return direction > 0 ? Math.PI : 0;
  }

  function rotateNpcWheels(npc, dt, signedSpeed) {
    if (!npc?.wheels?.length) return;
    npc.wheelTravel = (npc.wheelTravel || 0) + signedSpeed * dt;
    for (const wheel of npc.wheels) {
      npcWheelSpinQuaternion.setFromAxisAngle(vehicleWheelSpinAxis, -npc.wheelTravel / wheel.radius);
      // Spin in the vehicle's parent frame so mirrored right-side pivots do
      // not roll in the opposite direction to the left-side wheels.
      wheel.object.quaternion.copy(npcWheelSpinQuaternion).multiply(wheel.baseQuaternion);
    }
  }

  function updateLaneTraffic(npc, dt) {
    npc.progress += npc.direction * npc.speed * dt;
    if (npc.progress > 658) npc.progress = -658;
    if (npc.progress < -658) npc.progress = 658;

    npc.laneChangeTimer -= dt;
    if (npc.laneChangeTimer <= 0) {
      const sign = Math.sign(npc.baseLane || 1);
      const targetIsInnerLane = Math.abs(npc.targetLane) < 7;
      npc.targetLane = sign * (targetIsInnerLane ? 9.8 : 5.8);
      npc.laneChangeTimer = 6 + Math.random() * 7;
    }
    npc.lane = THREE.MathUtils.damp(npc.lane, npc.targetLane, 0.7, dt);

    if (npc.axis === 'x') npc.group.position.set(npc.progress, 0.025, npc.road + npc.lane);
    else npc.group.position.set(npc.road + npc.lane, 0.025, npc.progress);

    npc.group.rotation.y = headingForAxis(npc.axis, npc.direction);
    rotateNpcWheels(npc, dt, npc.direction * npc.speed);
  }

  function requestPoliceControl() {
    if (chaseActive) { endPoliceChase(); return; }
    if (!nightMode) {
      toast('در روز پلیس فقط گشت می‌زند؛ تعقیب خودکار فقط شب و پس از دیده‌شدن آغاز می‌شود.');
      return;
    }
    beginPoliceChase('manual');
  }

  function beginPoliceChase(source = 'manual') {
    if (nightMode && wantedStars === 0) wantedStars = 1;
    updateChaseHud();
    if (!policeUnits.length) {
      toast('خودروهای پلیس بارگذاری نشدند؛ مدل پلیس را بررسی کن.');
      return;
    }
    if (chaseActive) return;
    chaseActive = true;
    chaseSlowTimer = 0;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(car.quaternion);
    policeUnits.forEach((unit, index) => {
      const rearOffset = 78 + index * 36;
      const sideOffset = index === 0 ? -7 : 7;
      unit.group.position.copy(car.position)
        .addScaledVector(forward, -rearOffset)
        .addScaledVector(right, sideOffset);
      unit.group.position.y = 0.025;
      unit.group.rotation.y = car.rotation.y;
      if (unit.beaconRed) unit.beaconRed.visible = true;
      if (unit.beaconBlue) unit.beaconBlue.visible = true;
    });
    updateChaseHud();
    toast(source === 'speed' ? 'سرعت غیرمجاز! پلیس وارد تعقیب شد.' : 'تعقیب پلیس شروع شد؛ از خیابان‌های فرعی فرار کن!');
  }

  function endPoliceChase() {
    if (!chaseActive) return;
    chaseActive = false;
    chaseSlowTimer = 0;
    if (nightMode && wantedStars > 0) { wantedStars = Math.max(2, wantedStars); policeSearchTimer = 0; }
    policeUnits.forEach((unit) => {
      if (unit.beaconRed) unit.beaconRed.visible = false;
      if (unit.beaconBlue) unit.beaconBlue.visible = false;
    });
    updateChaseHud();
    toast('تعقیب تمام شد؛ دوباره به ترافیک شهر برگشتی.');
  }

  function updatePolicePursuit(unit, index, dt, now) {
    const playerForward = new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion);
    const playerRight = new THREE.Vector3(1, 0, 0).applyQuaternion(car.quaternion);
    // Pursuit units actively close to the rear quarter instead of orbiting
    // at a harmless 15m follow distance; this creates a controlled bumper-ram.
    const ramGap = 4.2 + index * 0.35;
    const ramSide = index === 0 ? -1.35 : 1.35;
    const target = car.position.clone()
      .addScaledVector(playerForward, -ramGap)
      .addScaledVector(playerRight, ramSide);
    const delta = target.clone().sub(unit.group.position);
    const distance = delta.length();

    if (distance > 360) {
      const rear = car.position.clone()
        .addScaledVector(playerForward, -115 - index * 32)
        .addScaledVector(playerRight, index === 0 ? -7 : 7);
      unit.group.position.copy(rear);
      unit.group.position.y = 0.025;
      unit.group.rotation.y = car.rotation.y;
      delta.copy(target).sub(unit.group.position);
    }
    delta.y = 0;
    if (delta.lengthSq() > 0.01) {
      delta.normalize();
      const desiredYaw = Math.atan2(-delta.x, -delta.z);
      let angle = desiredYaw - unit.group.rotation.y;
      angle = Math.atan2(Math.sin(angle), Math.cos(angle));
      unit.group.rotation.y += angle * Math.min(1, dt * 2.8);
    }
    const chaseSpeed = THREE.MathUtils.clamp(22 + Math.abs(speed) * 0.34 + distance * 0.018 + wantedStars * 1.15, 24, 48);
    const direction = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), unit.group.rotation.y);
    unit.group.position.addScaledVector(direction, chaseSpeed * dt);
    unit.group.position.y = 0.025;
    rotateNpcWheels(unit, dt, chaseSpeed);
    unit.playerHitCooldown = Math.max(0, (unit.playerHitCooldown || 0) - dt);
    if (unit.group.position.distanceTo(car.position) < 5.3 && unit.playerHitCooldown <= 0) {
      speed *= 0.66;
      applyVehicleDamage(12 + wantedStars * 2.2, 'ضربه پلیس', now);
      unit.playerHitCooldown = 1.45;
    }

    const flash = Math.floor(now / 190) % 2 === 0;
    if (unit.beaconRed) unit.beaconRed.material.color.setHex(flash ? 0xff2436 : 0x5b111a);
    if (unit.beaconBlue) unit.beaconBlue.material.color.setHex(flash ? 0x1d4c9d : 0x247cff);
    if (distance < 16 && now - lastPoliceToast > 7000) {
      toast('پلیس خیلی نزدیک شده! لایی بکش و فرار کن.');
      lastPoliceToast = now;
    }
  }

  function updateNpcTraffic(dt, now) {
    for (const npc of trafficNpcs) {
      if (npc.freewayPath) updateFreewayNpc(npc, dt);
      else updateLaneTraffic(npc, dt);
    }

    if (raceRival) {
      const target = rivalRoute[raceRival.waypointIndex];
      const delta = target.clone().sub(raceRival.group.position);
      delta.y = 0;
      if (delta.length() < 15) {
        raceRival.waypointIndex = (raceRival.waypointIndex + 1) % rivalRoute.length;
      } else {
        delta.normalize();
        const desiredYaw = Math.atan2(-delta.x, -delta.z);
        let angle = desiredYaw - raceRival.group.rotation.y;
        angle = Math.atan2(Math.sin(angle), Math.cos(angle));
        raceRival.group.rotation.y += angle * Math.min(1, dt * 2.5);
        const direction = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), raceRival.group.rotation.y);
        raceRival.group.position.addScaledVector(direction, raceRival.speed * dt);
        raceRival.group.position.y = 0.025;
        rotateNpcWheels(raceRival, dt, raceRival.speed);
      }
    }

    if (chaseActive) {
      policeUnits.forEach((unit, index) => updatePolicePursuit(unit, index, dt, now));
      if (Math.abs(speed) < 7.5) chaseSlowTimer += dt;
      else chaseSlowTimer = 0;
      if (!nightMode && chaseSlowTimer > 8.5) endPoliceChase();
    } else {
      policeUnits.forEach((unit) => updateLaneTraffic(unit, dt));
      // Speed alone never triggers police. At night the sight-cone system below decides when patrol officers spot the player.
      highSpeedTimer = Math.max(0, highSpeedTimer - dt * 2.2);
    }

    // Gentle impact feedback gives traffic presence without abruptly freezing the player.
    for (const npc of trafficNpcs) {
      npc.impactCooldown = Math.max(0, npc.impactCooldown - dt);
      const dx = car.position.x - npc.group.position.x;
      const dz = car.position.z - npc.group.position.z;
      if (dx * dx + dz * dz < 18.0 && Math.abs(speed) > 4 && npc.impactCooldown <= 0) {
        const impactSpeed = Math.abs(speed);
        speed *= 0.76;
        npc.impactCooldown = 1.25;
        applyVehicleDamage(THREE.MathUtils.clamp((impactSpeed - 3) * 0.28, 2, 11), 'تصادف با خودرو');
        if (now - lastNpcImpactToast > 2400) {
          toast('تصادف با ترافیک؛ سلامت خودرو کاهش یافت.');
          lastNpcImpactToast = now;
        }
      }
    }
  }

  function updateCamera(dt) {
    const yaw = car.rotation.y;
    let localCamera;
    let localLook;
    if (cameraMode === 0) {
      // First-person driver view, positioned behind the windshield.
      // Hood view: outside the body so it never starts inside the opaque GLB mesh.
      localCamera = new THREE.Vector3(0, 2.05, -1.72);
      localLook = new THREE.Vector3(0, 1.55, -25);
    } else if (cameraMode === 1) {
      localCamera = new THREE.Vector3(0, 5.1, 12.2);
      localLook = new THREE.Vector3(0, 1.05, -1.9);
    } else {
      localCamera = new THREE.Vector3(0, 11.2, 23.2);
      localLook = new THREE.Vector3(0, 1.2, -2.0);
    }
    localCamera.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    localLook.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const targetPos = car.position.clone().add(localCamera);
    const look = car.position.clone().add(localLook);

    const motion = THREE.MathUtils.clamp(Math.abs(speed) / 42, 0, 1);
    const shake = motion * (cameraMode === 0 ? 0.025 : 0.018);
    targetPos.x += Math.sin(performance.now() * 0.01) * shake;
    targetPos.y += Math.cos(performance.now() * 0.013) * shake * 0.55;
    look.x += Math.sin(performance.now() * 0.009) * shake * 0.38;
    look.y += Math.cos(performance.now() * 0.011) * shake * 0.18;

    camera.position.lerp(targetPos, 1 - Math.exp(-7.5 * dt));
    camera.lookAt(look);
  }

    function drawMinimap() {
    const ctx = mapCtx;
    if (!ctx || !mapCanvas) return;
    const w = mapCanvas.width, h = mapCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#101a25'; ctx.fillRect(0, 0, w, h);
    const range = 850;
    // World +X is west on the player's navigation map; flip X so map left/right matches the driving view.
    const px = (x) => w / 2 - x / range * w;
    const py = (z) => h / 2 + z / range * h;
    ctx.strokeStyle = '#505b63'; ctx.lineWidth = 5;
    for (const p of roadPositions) {
      ctx.beginPath(); ctx.moveTo(px(p), 0); ctx.lineTo(px(p), h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, py(p)); ctx.lineTo(w, py(p)); ctx.stroke();
    }
    // Perimeter expressway loop and access ramps on the minimap.
    ctx.strokeStyle = '#d1a85d'; ctx.lineWidth = 3.5; ctx.beginPath();
    freewayCenterline.forEach((point, index) => {
      const x = px(point.x), y = py(point.z);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = 'rgba(209,168,93,.7)'; ctx.lineWidth = 1.8;
    for (const ramp of freewayRamps) {
      ctx.beginPath(); ramp.forEach((point, index) => {
        const x = px(point.x), y = py(point.z);
        if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(221,231,236,.18)'; ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(222,207,166,.72)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px(120), py(120), 72 / range * w, 0, Math.PI * 2); ctx.stroke();
    for (const p of roadPositions) {
      ctx.beginPath(); ctx.moveTo(px(p), 0); ctx.lineTo(px(p), h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, py(p)); ctx.lineTo(w, py(p)); ctx.stroke();
    }
    // Race route and ordered checkpoint guidance on the same correctly oriented map.
    if (currentRace) {
      ctx.save();
      ctx.strokeStyle = '#ffd16f'; ctx.lineWidth = 3; ctx.setLineDash([5, 3]);
      ctx.beginPath();
      currentRace.route.forEach((point, index) => {
        if (index === 0) ctx.moveTo(px(point.x), py(point.z)); else ctx.lineTo(px(point.x), py(point.z));
      });
      ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
      currentRace.route.forEach((point, index) => {
        const isNextCheckpoint = index === (raceCheckpointIndex % currentRace.route.length);
        ctx.fillStyle = isNextCheckpoint ? '#ffdf83' : 'rgba(255,209,111,.52)';
        ctx.beginPath(); ctx.arc(px(point.x), py(point.z), isNextCheckpoint ? 4.5 : 2.5, 0, Math.PI * 2); ctx.fill();
      });
      ctx.restore();
    }
    // Garage marker (green wrench-like square) is always visible on the map.
    ctx.fillStyle = '#79dfa8'; ctx.strokeStyle = '#0b3324'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.roundRect(px(garageDoorPosition.x) - 5, py(garageDoorPosition.z) - 5, 10, 10, 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c9f8dc'; ctx.font = 'bold 9px Arial'; ctx.textAlign = 'center'; ctx.fillText('G', px(garageDoorPosition.x), py(garageDoorPosition.z) + 3);
    ctx.save();
    ctx.translate(px(car.position.x), py(car.position.z));
    ctx.rotate(car.rotation.y);
    ctx.fillStyle = '#f0d19b';
    ctx.shadowColor = '#f0d19b'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 4); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill();
    ctx.restore();
    const drawNpcDot = (npc, color, radius = 2.7) => {
      if (!npc?.group) return;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(px(npc.group.position.x), py(npc.group.position.z), radius, 0, Math.PI * 2); ctx.fill();
    };
    trafficNpcs.forEach((npc) => drawNpcDot(npc, '#b8c5d2', 2.2));
    policeUnits.forEach((npc) => drawNpcDot(npc, chaseActive ? '#ff4b57' : '#6da4d8', 3.1));
    if (raceRival) drawNpcDot(raceRival, '#f4b65d', 3.4);
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(w/2,h/2,w/2-2,0,Math.PI*2); ctx.stroke();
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
  setLoadingCopy('در حال آماده‌سازی شهر و کنترل‌ها...');
  updatePlayerShadowFocus();
  updateShowroomCamera(1);
  renderer.render(scene, camera);
  $('loading').classList.add('done');

  function animate() {
    if (renderLoopStopped) return;
    requestAnimationFrame(animate);
    try {
    const dt = Math.min(clock.getDelta(), 0.04);
    const now = performance.now();
    const motion = THREE.MathUtils.clamp(Math.abs(speed) / 42, 0, 1);

    // Low-cost atmosphere animation for the visible upgrade phases.
    cloudGroup.children.forEach((sprite, index) => {
      const data = cloudData[index];
      sprite.position.x += data.vx * dt * 2.2;
      if (sprite.position.x > 860) sprite.position.x = -860;
      sprite.position.y = data.baseY + Math.sin(now * 0.0003 + data.phase) * 10 + data.drift * Math.sin(now * 0.0005 + index);
      sprite.material.opacity = nightMode ? 0.025 : (0.14 + 0.16 * (0.5 + 0.5 * Math.sin(now * 0.00025 + data.phase)));
    });
    dustOffsets.forEach((d, i) => {
      const ix = i * 3;
      dustPositions[ix] += Math.sin(now * 0.0002 + d.seed) * d.speed * dt * 4;
      dustPositions[ix + 1] += Math.cos(now * 0.00031 + d.seed) * d.lift * dt * 0.8;
      dustPositions[ix + 2] += Math.cos(now * 0.00019 + d.seed) * d.speed * dt * 3;
      if (dustPositions[ix] > 660) dustPositions[ix] = -660;
      if (dustPositions[ix] < -660) dustPositions[ix] = 660;
      if (dustPositions[ix + 2] > 660) dustPositions[ix + 2] = -660;
      if (dustPositions[ix + 2] < -660) dustPositions[ix + 2] = 660;
      if (dustPositions[ix + 1] > 14) dustPositions[ix + 1] = 2.2;
      if (dustPositions[ix + 1] < 2) dustPositions[ix + 1] = 13;
    });
    dustGeo.attributes.position.needsUpdate = true;

    const exposureTarget = nightMode ? 0.78 + motion * 0.04 : 1.08 + motion * 0.08;
    visualExposure = THREE.MathUtils.damp(visualExposure, exposureTarget, 2.0, dt);
    renderer.toneMappingExposure = visualExposure;

    if ($('start-screen').classList.contains('visible')) {
      car.rotation.y += dt * 0.24;
      updateShowroomCamera(dt);
    } else if (!paused) {
      updateCar(dt);
      updateNpcTraffic(dt, now);
      updateNightWanted(dt);
      updateRace(dt);
      updateGaragePrompt();
      updateCamera(dt);
      updatePlayerShadowFocus();
      if (now - lastMapPaint > 140) {
        drawMinimap();
        lastMapPaint = now;
      }
    }
    sunHalo.material.opacity = nightMode ? 0 : (0.52 + motion * 0.08);
    garageMarkerRing.rotation.z += dt * 0.32;
    garageMarkerBeam.material.opacity = 0.18 + 0.08 * (0.5 + 0.5 * Math.sin(now * 0.002));
    renderer.render(scene, camera);
    } catch (runtimeError) {
      renderLoopStopped = true;
      console.error('CITY DRIVE render loop failed:', runtimeError);
      window.CITY_DRIVE_SHOW_3D_ERROR?.(`خطای زمان اجرای سه‌بعدی: ${runtimeError?.message || runtimeError}`);
    }
  }
  window.__CITY_DRIVE_GAME_READY = true;
  window.CITY_DRIVE_MODE = '3d-webgl';
  animate();
}

boot().catch((error) => {
  console.error('CITY DRIVE 3D boot failed:', error);
  window.CITY_DRIVE_SHOW_3D_ERROR?.(error?.message || String(error));
});
