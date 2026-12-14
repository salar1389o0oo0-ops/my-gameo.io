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
  const asphaltTexture = makeGrainTexture('#343a40', '#a8afb4', 9800, 8, 56);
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
  const asphaltMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, map: asphaltTexture });
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xc3c0b7, roughness: 0.96, map: concreteTexture });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xd9d3bb, roughness: 0.85 });
  const curbMat = mat(0xaaa79c, 0.88);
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

  const roadPositions = [-600, -360, -120, 120, 360, 600];
  const roadLength = 1320;
  for (const p of roadPositions) {
    const verticalRoad = new THREE.Mesh(new THREE.BoxGeometry(44, 0.12, roadLength), asphaltMat);
    verticalRoad.position.set(p, 0.01, 0);
    verticalRoad.receiveShadow = true;
    scene.add(verticalRoad);
    const horizontalRoad = new THREE.Mesh(new THREE.BoxGeometry(roadLength, 0.12, 44), asphaltMat);
    horizontalRoad.position.set(0, 0.012, p);
    horizontalRoad.receiveShadow = true;
    scene.add(horizontalRoad);

    // Raised sidewalk edges.
    for (const sign of [-1, 1]) {
      const curbV = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, roadLength), curbMat);
      curbV.position.set(p + sign * 22.8, 0.12, 0);
      scene.add(curbV);
      const curbH = new THREE.Mesh(new THREE.BoxGeometry(roadLength, 0.22, 1.0), curbMat);
      curbH.position.set(0, 0.12, p + sign * 22.8);
      scene.add(curbH);
    }
  }

  // Continuous sidewalk strips use the existing concrete PBR-style material.
  const sidewalkVerticalGeo = new THREE.BoxGeometry(3.8, 0.10, roadLength);
  const sidewalkHorizontalGeo = new THREE.BoxGeometry(roadLength, 0.10, 3.8);
  for (const p of roadPositions) {
    for (const side of [-1, 1]) {
      const sidewalkV = new THREE.Mesh(sidewalkVerticalGeo, sidewalkMat);
      sidewalkV.position.set(p + side * 26.0, -0.02, 0);
      sidewalkV.receiveShadow = true;
      scene.add(sidewalkV);
      const sidewalkH = new THREE.Mesh(sidewalkHorizontalGeo, sidewalkMat);
      sidewalkH.position.set(0, -0.02, p + side * 26.0);
      sidewalkH.receiveShadow = true;
      scene.add(sidewalkH);
    }
  }

  // Instanced dashed lane markings keep the large road network inexpensive.
  const dashGeo = new THREE.BoxGeometry(8.5, 0.035, 0.22);
  const dashInst = new THREE.InstancedMesh(dashGeo, lineMat, roadPositions.length * 2 * 54);
  const dummy = new THREE.Object3D();
  let dashIndex = 0;
  for (const p of roadPositions) {
    for (let i = 0; i < 54; i++) {
      const v = -650 + i * 24;
      dummy.position.set(p, 0.095, v);
      dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.updateMatrix();
      dashInst.setMatrixAt(dashIndex++, dummy.matrix);
      dummy.position.set(v, 0.095, p);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      dashInst.setMatrixAt(dashIndex++, dummy.matrix);
    }
  }
  dashInst.count = dashIndex;
  dashInst.instanceMatrix.needsUpdate = true;
  scene.add(dashInst);

  const edgeGeo = new THREE.BoxGeometry(roadLength, 0.035, 0.16);
  for (const p of roadPositions) {
    for (const s of [-1, 1]) {
      const vLine = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, roadLength), lineMat);
      vLine.position.set(p + s * 17.8, 0.09, 0);
      scene.add(vLine);
      const hLine = new THREE.Mesh(edgeGeo, lineMat);
      hLine.position.set(0, 0.09, p + s * 17.8);
      scene.add(hLine);
    }
  }

  // Detailed pedestrian crossings at the major intersections.
  const crosswalkMat = new THREE.MeshStandardMaterial({ color: 0xd9d8ce, roughness: .88 });
  for (const p of roadPositions) {
    for (const axis of ['x', 'z']) {
      for (let i = 0; i < 8; i++) {
        const offset = -13 + i * 3.7;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(axis === 'x' ? 2.15 : .72, .025, axis === 'x' ? .72 : 2.15), crosswalkMat);
        stripe.position.set(axis === 'x' ? p + offset : p + 26.5, .095, axis === 'x' ? p + 26.5 : p + offset);
        scene.add(stripe);
      }
    }
  }

  // Kenney GLB assets: shared instancing keeps the imported city light on draw calls.
  function addInstancedAsset(source, instances, castShadow = true) {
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
      batch.receiveShadow = castShadow;
      batch.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      instances.forEach((entry, index) => {
        placement.position.set(entry.x, entry.y || 0, entry.z);
        placement.rotation.set(0, entry.rotation || 0, 0);
        placement.scale.setScalar(entry.scale || 1);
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
    powerPole: { file: 'electricity-pole-single.glb', height: 9.5 },
    powerPolePair: { file: 'electricity-pole.glb', height: 9.2 },
    trafficLight: { file: 'traffic-light.glb', height: 5.8 },
    stopSign: { file: 'road-sign-stop.glb', height: 4.8 },
    warningSign: { file: 'road-sign-warning.glb', height: 4.8 },
    streetSign: { file: 'road-sign-street.glb', height: 4.6 },
    cone: { file: 'construction-cone.glb', height: 0.9 }
  };
  const roadPropTemplates = {};
  await Promise.all(Object.entries(roadModelManifest).map(async ([key, spec]) => {
    const template = await loadKenneyTemplate(`./assets/kenney/roads/${spec.file}`, spec.height, spec.file);
    if (template) roadPropTemplates[key] = template;
  }));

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
        const slots = [...fourSlots].sort(() => rand() - 0.5).slice(0, centralDistrict ? 3 : 2);
        for (let n = 0; n < slots.length; n++) {
          let key;
          if (centralDistrict && n === 0 && skyscraperKeys.length && rand() < 0.46) key = pick(skyscraperKeys);
          else if (centralDistrict && commercialKeys.length) key = pick(commercialKeys);
          else key = pick(suburbanKeys.length ? suburbanKeys : commercialKeys);
          if (!key || !cityBuildingTemplates[key]) continue;
          const template = cityBuildingTemplates[key];
          const scale = 0.9 + rand() * 0.16;
          const rotation = rand() * Math.PI * 2;
          const x = bx + slots[n][0];
          const z = bz + slots[n][1];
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
      for (let n = 0; n < 3; n++) {
        const sx = n === 0 ? -82 : n === 1 ? 82 : (rand() - .5) * 130;
        const sz = n === 2 ? 80 : (rand() - .5) * 125;
        const x = bx + sx, z = bz + sz, variation = 0.8 + rand() * 0.42;
        const modelKey = treeModels[Math.floor(rand() * treeModels.length)];
        if (natureSources[modelKey]) {
          treePlacements.push({ modelKey, x, z, scale: 6.0 * variation, rotation: rand() * Math.PI * 2 });
        } else {
          fallbackTreePlacements.push({ x, z, scale: variation });
        }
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
  for (const tree of [...treePlacements, ...fallbackTreePlacements]) {
    const count = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const radius = 4.2 + rand() * 5.4;
      grassPlacements.push({ x: tree.x + Math.cos(angle) * radius, z: tree.z + Math.sin(angle) * radius, scale: 2.4 + rand() * 1.3, rotation: rand() * Math.PI * 2 });
    }
    if (rand() > 0.28) {
      const angle = rand() * Math.PI * 2;
      const radius = 5.2 + rand() * 4.5;
      bushPlacements.push({ x: tree.x + Math.cos(angle) * radius, z: tree.z + Math.sin(angle) * radius, scale: 2.0 + rand() * 1.0, rotation: rand() * Math.PI * 2 });
    }
    if (rand() > 0.72) {
      const flowerKey = ['flowerRed', 'flowerYellow', 'flowerPurple'][Math.floor(rand() * 3)];
      const angle = rand() * Math.PI * 2;
      const radius = 6.0 + rand() * 3.8;
      flowerPlacements[flowerKey].push({ x: tree.x + Math.cos(angle) * radius, z: tree.z + Math.sin(angle) * radius, scale: 1.5 + rand() * 0.45, rotation: rand() * Math.PI * 2 });
    }
  }
  addInstancedAsset(natureSources.grass, grassPlacements, false);
  addInstancedAsset(natureSources.bush, bushPlacements, false);
  for (const [key, placements] of Object.entries(flowerPlacements)) addInstancedAsset(natureSources[key], placements, false);

  // Kenney road furniture: one InstancedMesh batch per model keeps this dense city efficient.
  const streetLampPlacements = [];
  const squareLampPlacements = [];
  const powerPolePlacements = [];
  const pairedPowerLinePlacements = [];
  const trafficLightPlacements = [];
  const stopSignPlacements = [];
  const warningSignPlacements = [];
  const streetSignPlacements = [];
  const conePlacements = [];

  for (let roadIndex = 0; roadIndex < roadPositions.length; roadIndex++) {
    const p = roadPositions[roadIndex];
    let laneIndex = 0;
    for (let v = -480; v <= 480; v += 240) {
      // Mix two Kenney lamp silhouettes to avoid repetitive street dressing.
      const target = ((roadIndex + laneIndex++) % 3 === 0) ? squareLampPlacements : streetLampPlacements;
      target.push({ x: p + 26.8, z: v, rotation: Math.PI });
      target.push({ x: p - 26.8, z: v, rotation: 0 });
      target.push({ x: v, z: p + 26.8, rotation: Math.PI / 2 });
      target.push({ x: v, z: p - 26.8, rotation: -Math.PI / 2 });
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

  // Power poles and the shorter paired cable assembly are spaced along selected avenues.
  for (const p of [-360, 120, 600]) {
    for (const v of [-480, -240, 240, 480]) {
      powerPolePlacements.push({ x: p + 34, z: v, rotation: Math.PI / 2 });
      powerPolePlacements.push({ x: p - 34, z: v, rotation: Math.PI / 2 });
    }
  }
  if (roadPropTemplates.powerPole) addInstancedAsset(roadPropTemplates.powerPole.source, powerPolePlacements, true);
  for (const p of [-360, 120, 600]) {
    for (const v of [-360, 0, 360]) pairedPowerLinePlacements.push({ x: p + 37, z: v, rotation: Math.PI / 2, scale: 0.92 });
  }
  if (roadPropTemplates.powerPolePair) addInstancedAsset(roadPropTemplates.powerPolePair.source, pairedPowerLinePlacements, true);

  // Traffic signals at the busier inner intersections, with signs on approach roads.
  for (const p of [-120, 120, 360]) {
    for (const q of [-120, 120, 360]) {
      trafficLightPlacements.push({ x: p + 25.4, z: q + 25.4, rotation: Math.PI });
      trafficLightPlacements.push({ x: p - 25.4, z: q - 25.4, rotation: 0 });
    }
  }
  if (roadPropTemplates.trafficLight) addInstancedAsset(roadPropTemplates.trafficLight.source, trafficLightPlacements, true);

  for (const p of [-600, -360, -120, 120, 360, 600]) {
    stopSignPlacements.push({ x: p + 30.5, z: -540, rotation: Math.PI / 2 });
    warningSignPlacements.push({ x: p - 30.5, z: 540, rotation: -Math.PI / 2 });
  }
  for (const p of [-360, 0, 360]) {
    for (const q of [-360, 0, 360]) streetSignPlacements.push({ x: p + 30.2, z: q + 30.2, rotation: Math.PI });
  }
  if (roadPropTemplates.stopSign) addInstancedAsset(roadPropTemplates.stopSign.source, stopSignPlacements, true);
  if (roadPropTemplates.warningSign) addInstancedAsset(roadPropTemplates.warningSign.source, warningSignPlacements, true);
  if (roadPropTemplates.streetSign) addInstancedAsset(roadPropTemplates.streetSign.source, streetSignPlacements, true);

  // A small number of cones mark the plaza-side maintenance area without cluttering the road.
  for (let i = 0; i < 10; i++) conePlacements.push({ x: 106 + (i % 5) * 5.5, z: 145 + Math.floor(i / 5) * 5.5, rotation: rand() * Math.PI * 2 });
  if (roadPropTemplates.cone) addInstancedAsset(roadPropTemplates.cone.source, conePlacements, true);

  // A few low-rise roadside details add scale to the streets.
  const bollardMat = mat(0x4d5960, 0.7, 0.25);
  const bollardGeo = new THREE.CylinderGeometry(0.22, 0.28, 1.1, 8);
  for (let i = 0; i < 42; i++) {
    const x = -590 + i * 28;
    const bollard = new THREE.Mesh(bollardGeo, bollardMat);
    bollard.position.set(x, 0.62, 28.5);
    bollard.castShadow = true;
    scene.add(bollard);
  }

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
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 10.5, 0.16, 48), mat(0x4c555b, 0.8, 0.15));
  plaza.position.set(120, 0.16, 120); plaza.receiveShadow = true; scene.add(plaza);
  const plazaRing = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.14, 8, 64), chromeMat);
  plazaRing.rotation.x = Math.PI / 2; plazaRing.position.set(120, 0.28, 120); scene.add(plazaRing);
  const centerPlanter = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 1.1, 24), mat(0x303b36, 0.95));
  centerPlanter.position.set(120, 0.72, 120); scene.add(centerPlanter);
  // Plant the landmark tree with the same Kenney GLB models used around the city.
  // The old addTree() call referenced a helper that no longer exists in Alpha 1.1.
  const plazaTreeSource = natureSources.detailed || natureSources.oak || natureSources.pine;
  if (plazaTreeSource) {
    addInstancedAsset(plazaTreeSource, [{ x: 120, y: 1.28, z: 120, scale: 6.4, rotation: 0 }]);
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
    toast('با W A S D رانندگی کن');
  });
  $('pause-button').addEventListener('click', () => setPaused(true));
  $('resume-button').addEventListener('click', () => setPaused(false));
  $('restart-button').addEventListener('click', () => { resetCar(); setPaused(false); });
  $('camera-button').addEventListener('click', setCameraMode);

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
