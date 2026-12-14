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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = true;
  let renderLoopStopped = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    renderLoopStopped = true;
    window.CITY_DRIVE_START_FALLBACK?.('اتصال WebGL از دست رفت؛ بازی به حالت سبک برگشت.');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    window.CITY_DRIVE_START_FALLBACK?.('بافت WebGL بازیابی شد؛ برای جلوگیری از توقف، حالت سبک فعال شد.');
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
    roundabout: 'road-roundabout.glb'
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
  if (roadTileTemplates.roundabout) {
    addInstancedAsset(roadTileTemplates.roundabout, [{
      x: roundaboutCenter.x, y: 0.004, z: roundaboutCenter.z,
      scaleX: roadTileSize, scaleY: 1, scaleZ: roadTileSize
    }], false, true);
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

  // Player vehicle: prefer the supplied GLB, but never block play if it is missing.
  const car = new THREE.Group();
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

  let vehicleModel;
  let vehicleFallbackUsed = false;
  try {
    setLoadingCopy('در حال بارگیری خودروی سه‌بعدی...');
    const vehicleAsset = await withTimeout(gltfLoader.loadAsync('./assets/2000s-sport-compact-car.glb'), 18000, 'Player vehicle');
    vehicleModel = vehicleAsset.scene;
    vehicleModel.scale.setScalar(2.45);
    vehicleModel.updateMatrixWorld(true);
    const vehicleBounds = new THREE.Box3().setFromObject(vehicleModel);
    const boundsValues = [vehicleBounds.min.x, vehicleBounds.min.y, vehicleBounds.min.z, vehicleBounds.max.x, vehicleBounds.max.y, vehicleBounds.max.z];
    const vehicleDimensions = [
      vehicleBounds.max.x - vehicleBounds.min.x,
      vehicleBounds.max.y - vehicleBounds.min.y,
      vehicleBounds.max.z - vehicleBounds.min.z
    ];
    if (!boundsValues.every(Number.isFinite) || vehicleDimensions.some((value) => !Number.isFinite(value) || value < 0.1)) {
      throw new Error('The vehicle GLB contains empty or invalid mesh bounds.');
    }
    const vehicleCenter = vehicleBounds.getCenter(new THREE.Vector3());
    vehicleModel.position.x -= vehicleCenter.x;
    vehicleModel.position.z -= vehicleCenter.z;
    vehicleModel.position.y -= vehicleBounds.min.y;
  } catch (vehicleError) {
    console.warn('Player GLB unavailable; creating a procedural fallback car.', vehicleError);
    vehicleModel = createFallbackVehicle();
    vehicleFallbackUsed = true;
  }
  vehicleModel.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
    const polishedMaterials = sourceMaterials.map((material) => {
      if (!material || !material.isMeshStandardMaterial) return material;
      // The supplied vehicle uses one atlas material. Preserve its 2K color/normal/ORM maps,
      // but give the painted body a controlled clearcoat instead of its original flat finish.
      const polished = new THREE.MeshPhysicalMaterial({
        name: `${material.name || 'vehicle'}-clearcoat`,
        color: material.color,
        map: material.map,
        normalMap: material.normalMap,
        normalScale: material.normalScale,
        roughnessMap: material.roughnessMap,
        metalnessMap: material.metalnessMap,
        aoMap: material.aoMap,
        aoMapIntensity: material.aoMapIntensity,
        emissive: material.emissive,
        emissiveMap: material.emissiveMap,
        emissiveIntensity: material.emissiveIntensity,
        alphaMap: material.alphaMap,
        alphaTest: material.alphaTest,
        side: material.side,
        transparent: material.transparent,
        opacity: material.opacity,
        metalness: 0.16,
        roughness: 0.38,
        clearcoat: 0.72,
        clearcoatRoughness: 0.2,
        envMapIntensity: 1.45
      });
      for (const texture of [polished.map, polished.normalMap, polished.roughnessMap, polished.metalnessMap, polished.aoMap]) {
        if (texture) texture.anisotropy = Math.min(12, renderer.capabilities.getMaxAnisotropy());
      }
      polished.needsUpdate = true;
      material.dispose();
      return polished;
    });
    object.material = Array.isArray(object.material) ? polishedMaterials : polishedMaterials[0];
  });
  // The supplied compact-car GLB faces local +Z; gameplay forward and the chase camera use -Z.
  // Rotate only the visual model (not the car controller) so the rear now faces the chase camera.
  if (!vehicleFallbackUsed) vehicleModel.rotation.y = Math.PI;
  car.add(vehicleModel);
  car.position.set(-114, 0, 15);
  car.rotation.set(0, 0, 0);
  scene.add(car);

  // Kenney Car Kit NPC fleet. These GLBs share a compact texture atlas and are
  // cloned from one loaded template per vehicle type to keep draw calls/memory modest.
  setLoadingCopy('در حال بارگیری ناوگان خودروهای شهر...');
  const npcModelManifest = {
    sedan: 'sedan.glb',
    sport: 'sedan-sports.glb',
    hatch: 'hatchback-sports.glb',
    suv: 'suv.glb',
    taxi: 'taxi.glb',
    van: 'van.glb',
    police: 'police.glb',
    racer: 'race.glb',
    ambulance: 'ambulance.glb'
  };
  const npcModelTemplates = {};
  await Promise.all(Object.entries(npcModelManifest).map(async ([key, file]) => {
    try {
      const asset = await withTimeout(
        gltfLoader.loadAsync(`./assets/kenney/cars/Models/GLB%20format/${file}`),
        15000,
        `NPC ${file}`
      );
      const model = asset.scene;
      model.scale.setScalar(1.56);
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
    model.traverse((object) => {
      if (object.isMesh && /wheel/i.test(object.name || '')) wheels.push(object);
    });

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
      modelKey, group, wheels, beaconRed, beaconBlue,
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
  let lastToast = 0;
  let lastMapPaint = 0;
  let visualExposure = renderer.toneMappingExposure;
  const clock = new THREE.Clock();
  const mapCanvas = /** @type {HTMLCanvasElement | null} */ ($('minimap'));
  const mapCtx = mapCanvas?.getContext('2d') || null;

  const modeStatus = $('mode-status');
  const modeStatusLabel = $('mode-status-label');
  const chaseButton = $('chase-button');

  function updateChaseHud() {
    if (modeStatus) {
      if (modeStatusLabel) modeStatusLabel.textContent = chaseActive ? 'POLICE PURSUIT' : 'CITY TRAFFIC';
      modeStatus.classList.toggle('pursuit-active', chaseActive);
    }
    if (chaseButton) {
      chaseButton.textContent = chaseActive ? 'پایان تعقیب' : 'شروع تعقیب · F';
      chaseButton.classList.toggle('active', chaseActive);
      chaseButton.setAttribute('aria-pressed', String(chaseActive));
    }
  }

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(lastToast);
    lastToast = setTimeout(() => el.classList.remove('show'), 2200);
  }

  $('vehicle-name').textContent = vehicleFallbackUsed ? 'PROCEDURAL FALLBACK CAR' : '2000s SPORT COMPACT';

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
    toast('ریست شدی و برگشتی به نقطه شروع');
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
    if (!event.repeat && event.code === 'KeyF') chaseActive ? endPoliceChase() : beginPoliceChase('manual');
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
  chaseButton?.addEventListener('click', () => chaseActive ? endPoliceChase() : beginPoliceChase('manual'));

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
    readControls();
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

    const speedFactor = THREE.MathUtils.clamp(Math.abs(speed) / 13, 0, 1);
    const steeringResponse = input.steer * 1.14 * speedFactor * dt * (speed >= 0 ? 1 : -1);
    car.rotation.y += steeringResponse;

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
    if (hitBuilding) {
      car.position.copy(previousPosition);
      speed *= -0.16;
    }
    // Keep the playable district bounded without a hard world edge in view.
    car.position.x = THREE.MathUtils.clamp(car.position.x, -680, 680);
    car.position.z = THREE.MathUtils.clamp(car.position.z, -680, 680);

    const bodyRoll = -input.steer * Math.min(Math.abs(speed) / 42, 1) * 0.045;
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
    const wheelDelta = signedSpeed * dt * 0.78;
    for (const wheel of npc.wheels) wheel.rotation.x -= wheelDelta;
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

  function beginPoliceChase(source = 'manual') {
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
    const target = car.position.clone()
      .addScaledVector(playerForward, -15 - index * 4)
      .addScaledVector(playerRight, index === 0 ? -4.5 : 4.5);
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
    const chaseSpeed = THREE.MathUtils.clamp(22 + Math.abs(speed) * 0.34 + distance * 0.018, 24, 42);
    const direction = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), unit.group.rotation.y);
    unit.group.position.addScaledVector(direction, chaseSpeed * dt);
    unit.group.position.y = 0.025;
    rotateNpcWheels(unit, dt, chaseSpeed);

    const flash = Math.floor(now / 190) % 2 === 0;
    if (unit.beaconRed) unit.beaconRed.material.color.setHex(flash ? 0xff2436 : 0x5b111a);
    if (unit.beaconBlue) unit.beaconBlue.material.color.setHex(flash ? 0x1d4c9d : 0x247cff);
    if (distance < 16 && now - lastPoliceToast > 7000) {
      toast('پلیس خیلی نزدیک شده! لایی بکش و فرار کن.');
      lastPoliceToast = now;
    }
  }

  function updateNpcTraffic(dt, now) {
    for (const npc of trafficNpcs) updateLaneTraffic(npc, dt);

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
      if (chaseSlowTimer > 8.5) endPoliceChase();
    } else {
      policeUnits.forEach((unit) => updateLaneTraffic(unit, dt));
      if (Math.abs(speed) > 27) highSpeedTimer += dt;
      else highSpeedTimer = Math.max(0, highSpeedTimer - dt * 1.8);
      if (highSpeedTimer > 3.2) {
        highSpeedTimer = 0;
        beginPoliceChase('speed');
      }
    }

    // Gentle impact feedback gives traffic presence without abruptly freezing the player.
    for (const npc of trafficNpcs) {
      npc.impactCooldown = Math.max(0, npc.impactCooldown - dt);
      const dx = car.position.x - npc.group.position.x;
      const dz = car.position.z - npc.group.position.z;
      if (dx * dx + dz * dz < 12.5 && Math.abs(speed) > 4 && npc.impactCooldown <= 0) {
        speed *= 0.82;
        npc.impactCooldown = 1.15;
        if (now - lastNpcImpactToast > 2400) {
          toast('برخورد با ترافیک؛ فاصله را حفظ کن.');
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
    const range = 760;
    const px = (x) => w / 2 + x / range * w;
    const py = (z) => h / 2 + z / range * h;
    ctx.strokeStyle = '#505b63'; ctx.lineWidth = 5;
    for (const p of roadPositions) {
      ctx.beginPath(); ctx.moveTo(px(p), 0); ctx.lineTo(px(p), h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, py(p)); ctx.lineTo(w, py(p)); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(221,231,236,.18)'; ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(222,207,166,.72)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px(120), py(120), 72 / range * w, 0, Math.PI * 2); ctx.stroke();
    for (const p of roadPositions) {
      ctx.beginPath(); ctx.moveTo(px(p), 0); ctx.lineTo(px(p), h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, py(p)); ctx.lineTo(w, py(p)); ctx.stroke();
    }
    ctx.save();
    ctx.translate(px(car.position.x), py(car.position.z));
    ctx.rotate(-car.rotation.y);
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
  updateCamera(1);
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
      sprite.material.opacity = 0.14 + 0.16 * (0.5 + 0.5 * Math.sin(now * 0.00025 + data.phase));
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

    visualExposure = THREE.MathUtils.damp(visualExposure, 1.08 + motion * 0.08, 2.0, dt);
    renderer.toneMappingExposure = visualExposure;

    if (!paused) {
      updateCar(dt);
      updateNpcTraffic(dt, now);
      updateCamera(dt);
      updatePlayerShadowFocus();
      if (now - lastMapPaint > 140) {
        drawMinimap();
        lastMapPaint = now;
      }
    }
    sunHalo.material.opacity = 0.52 + motion * 0.08;
    renderer.render(scene, camera);
    } catch (runtimeError) {
      renderLoopStopped = true;
      console.error('CITY DRIVE render loop failed:', runtimeError);
      window.CITY_DRIVE_START_FALLBACK?.(`خطای زمان اجرای بازی: ${runtimeError?.message || runtimeError}`);
    }
  }
  animate();
}

boot().catch((error) => {
  console.error('CITY DRIVE 3D boot failed; switching to Lite mode:', error);
  window.CITY_DRIVE_START_FALLBACK?.(error?.message || String(error));
});
