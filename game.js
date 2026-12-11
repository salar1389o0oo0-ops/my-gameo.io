const $ = (id) => document.getElementById(id);

async function boot() {
  // Resolve Three.js and its loader through the same import map so both
  // modules always use one identical Three.js instance.
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');

  const canvas = $('game-canvas');
  const webgl2 = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!webgl2) {
    throw new Error('مرورگر یا کارت گرافیک شما از WebGL 2 پشتیبانی نمی‌کند. از Chrome یا Edge به‌روز استفاده کن و Hardware Acceleration را روشن کن.');
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa6b6c5);
  scene.fog = new THREE.FogExp2(0xa6b6c5, 0.00058);

  const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;
  const renderer = new THREE.WebGLRenderer({ canvas, context: webgl2, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.info.autoReset = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.setClearColor(0xa6b6c5, 1);

  const camera = new THREE.PerspectiveCamera(59, window.innerWidth / window.innerHeight, 0.1, 2200);
  camera.position.set(0, 7, 15);

  // Directional sunlight with a player-following shadow camera. The old
  // 920-unit-wide shadow frustum spread the shadow map too thinly, making
  // building, tree and vehicle shadows almost invisible at street level.
  const hemi = new THREE.HemisphereLight(0xc8d7e7, 0x37402f, 1.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2bf, 3.45);
  const shadowFocus = new THREE.Vector3(-114, 0, 15);
  const sunFollowOffset = new THREE.Vector3(-118, 188, -108);
  sun.position.copy(shadowFocus).add(sunFollowOffset);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  sun.shadow.camera.left = -150;
  sun.shadow.camera.right = 150;
  sun.shadow.camera.top = 150;
  sun.shadow.camera.bottom = -150;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 460;
  sun.shadow.bias = -0.00016;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = isMobile ? 3.2 : 2.4;
  sun.target.position.copy(shadowFocus);
  scene.add(sun.target);
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x8eaece, 0.48);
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

  // Distant sky dome, ground and city grid.
  const skyCanvas = document.createElement('canvas'); skyCanvas.width = 1024; skyCanvas.height = 512;
  const skyCtx = skyCanvas.getContext('2d');
  const skyGradient = skyCtx.createLinearGradient(0, 0, 0, 512);
  skyGradient.addColorStop(0, '#52718f'); skyGradient.addColorStop(.48, '#a8c0d0'); skyGradient.addColorStop(.78, '#e1c9a7'); skyGradient.addColorStop(1, '#e9d8bd');
  skyCtx.fillStyle = skyGradient; skyCtx.fillRect(0, 0, 1024, 512);
  const sunGlow = skyCtx.createRadialGradient(690, 250, 8, 690, 250, 190);
  sunGlow.addColorStop(0, 'rgba(255,238,202,.72)'); sunGlow.addColorStop(1, 'rgba(255,238,202,0)');
  skyCtx.fillStyle = sunGlow; skyCtx.fillRect(470, 40, 440, 420);
  const skyTexture = new THREE.CanvasTexture(skyCanvas); skyTexture.colorSpace = THREE.SRGBColorSpace;
  const environmentTexture = new THREE.CanvasTexture(skyCanvas);
  environmentTexture.mapping = THREE.EquirectangularReflectionMapping;
  environmentTexture.colorSpace = THREE.SRGBColorSpace;
  scene.environment = environmentTexture;
  const skyGeo = new THREE.SphereGeometry(1800, 64, 32);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.BackSide, fog: false });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.position.y = -60;
  scene.add(sky);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1700, 1700), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  scene.add(ground);

  const roadLines = [];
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
      curbV.castShadow = true; curbV.receiveShadow = true;
      scene.add(curbV);
      const curbH = new THREE.Mesh(new THREE.BoxGeometry(roadLength, 0.22, 1.0), curbMat);
      curbH.position.set(0, 0.12, p + sign * 22.8);
      curbH.castShadow = true; curbH.receiveShadow = true;
      scene.add(curbH);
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
  dashInst.receiveShadow = true;
  scene.add(dashInst);

  const edgeGeo = new THREE.BoxGeometry(roadLength, 0.035, 0.16);
  for (const p of roadPositions) {
    for (const s of [-1, 1]) {
      const vLine = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, roadLength), lineMat);
      vLine.position.set(p + s * 17.8, 0.09, 0);
      vLine.receiveShadow = true;
      scene.add(vLine);
      const hLine = new THREE.Mesh(edgeGeo, lineMat);
      hLine.position.set(0, 0.09, p + s * 17.8);
      hLine.receiveShadow = true;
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
        stripe.receiveShadow = true;
        scene.add(stripe);
      }
    }
  }

  // Buildings and their lit window facades.
  const buildingPalette = [0x555d66, 0x6a6b67, 0x77766f, 0x555c60, 0x857d70, 0x4d5863, 0x777c7d];
  const windowMat = new THREE.MeshStandardMaterial({ color: 0xc5c5b2, emissive: 0xe7bd78, emissiveIntensity: 0.22, roughness: 0.42, metalness: 0.12 });
  const windowGeo = new THREE.PlaneGeometry(3.35, 2.0);
  const windows = new THREE.InstancedMesh(windowGeo, windowMat, 50000);
  windows.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const facadeDummy = new THREE.Object3D();
  let windowIndex = 0;
  let seed = 90713;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const buildingBounds = []; // Used by collision checks; must exist before city generation.
  function addBuilding(x, z, width, depth, height) {
    buildingBounds.push({ minX: x - width / 2 - 3.2, maxX: x + width / 2 + 3.2, minZ: z - depth / 2 - 3.2, maxZ: z + depth / 2 + 3.2 });
    const color = buildingPalette[Math.floor(rand() * buildingPalette.length)];
    const bodyMat = mat(color, 0.84, 0.08);
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), bodyMat);
    body.position.set(x, height / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    scene.add(body);

    // A darker podium and a clean rooftop silhouette.
    const podium = new THREE.Mesh(new THREE.BoxGeometry(width + 1.5, 1.3, depth + 1.5), mat(0x363d43, 0.9));
    podium.position.set(x, 0.65, z);
    podium.castShadow = true;
    podium.receiveShadow = true;
    scene.add(podium);
    const roofBox = new THREE.Mesh(new THREE.BoxGeometry(width * 0.36, 2.0, depth * 0.34), mat(0x454b50, 0.9));
    roofBox.position.set(x + width * 0.18, height + 1, z - depth * 0.12);
    roofBox.castShadow = true;
    roofBox.receiveShadow = true;
    scene.add(roofBox);

    const floors = Math.max(2, Math.floor((height - 5) / 4.3));
    const colsFront = Math.max(2, Math.floor(width / 7.5));
    const colsSide = Math.max(2, Math.floor(depth / 7.5));
    for (let f = 0; f < floors; f++) {
      const y = 4.1 + f * 4.25;
      if (y > height - 2) continue;
      for (let c = 0; c < colsFront; c++) {
        const px = x - width / 2 + (c + 0.5) * width / colsFront;
        // Front and rear faces.
        for (const side of [-1, 1]) {
          facadeDummy.position.set(px, y, z + side * (depth / 2 + 0.025));
          facadeDummy.rotation.set(0, side === 1 ? 0 : Math.PI, 0);
          facadeDummy.scale.set(1, 1, 1);
          facadeDummy.updateMatrix();
          if (windowIndex < windows.count) windows.setMatrixAt(windowIndex++, facadeDummy.matrix);
        }
      }
      for (let c = 0; c < colsSide; c++) {
        const pz = z - depth / 2 + (c + 0.5) * depth / colsSide;
        for (const side of [-1, 1]) {
          facadeDummy.position.set(x + side * (width / 2 + 0.025), y, pz);
          facadeDummy.rotation.set(0, side === 1 ? Math.PI / 2 : -Math.PI / 2, 0);
          facadeDummy.scale.set(1, 1, 1);
          facadeDummy.updateMatrix();
          if (windowIndex < windows.count) windows.setMatrixAt(windowIndex++, facadeDummy.matrix);
        }
      }
    }
  }

  const blockCenters = [-480, -240, 0, 240, 480];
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
  windows.castShadow = false;
  windows.receiveShadow = true;
  scene.add(windows);

  // Street trees: trunks and clustered crowns.
  const trunkMat = mat(0x51402f, 0.98);
  const leafMats = [mat(0x34483b, 0.96), mat(0x3c5140, 0.96), mat(0x4b5a43, 0.96)];
  const trunkGeo = new THREE.CylinderGeometry(0.42, 0.62, 5.2, 7);
  const crownGeo = new THREE.IcosahedronGeometry(3.1, 1);
  function addTree(x, z, scale = 1) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 2.6 * scale;
    trunk.scale.setScalar(scale);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tree.add(trunk);
    const leaf = new THREE.Mesh(crownGeo, leafMats[Math.floor(rand() * leafMats.length)]);
    leaf.position.y = 6.1 * scale;
    leaf.scale.set(1.1 * scale, 1.28 * scale, 1.05 * scale);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    tree.add(leaf);
    tree.position.set(x, 0, z);
    scene.add(tree);
    buildingBounds.push({ minX: x - 0.72 * scale, maxX: x + 0.72 * scale, minZ: z - 0.72 * scale, maxZ: z + 0.72 * scale });
  }
  for (const bx of blockCenters) {
    for (const bz of blockCenters) {
      for (let n = 0; n < 3; n++) {
        const sx = n === 0 ? -82 : n === 1 ? 82 : (rand() - .5) * 130;
        const sz = n === 2 ? 80 : (rand() - .5) * 125;
        addTree(bx + sx, bz + sz, 0.8 + rand() * 0.42);
      }
    }
  }

  // Street lamps with warm emissive heads.
  const lampPoleMat = mat(0x333b43, 0.52, 0.62);
  const lampGlowMat = new THREE.MeshStandardMaterial({ color: 0xffe6bc, emissive: 0xffc36d, emissiveIntensity: 2.1, roughness: 0.35 });
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.19, 8.5, 8);
  const armGeo = new THREE.BoxGeometry(2.1, 0.16, 0.16);
  const lampGeo = new THREE.BoxGeometry(1.25, 0.28, 0.68);
  function addLamp(x, z, angle) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(poleGeo, lampPoleMat);
    pole.position.y = 4.25; pole.castShadow = true; pole.receiveShadow = true; g.add(pole);
    const arm = new THREE.Mesh(armGeo, lampPoleMat);
    arm.position.set(0.82, 8.25, 0); arm.castShadow = true; arm.receiveShadow = true; g.add(arm);
    const head = new THREE.Mesh(lampGeo, lampGlowMat);
    head.position.set(1.75, 8.12, 0); head.castShadow = true; head.receiveShadow = true; g.add(head);
    g.position.set(x, 0, z); g.rotation.y = angle; scene.add(g);
    buildingBounds.push({ minX: x - 0.28, maxX: x + 0.28, minZ: z - 0.28, maxZ: z + 0.28 });
  }
  for (const p of roadPositions) {
    for (let v = -540; v <= 540; v += 120) {
      if (Math.abs(v - p) < 33) continue;
      addLamp(p + 25.8, v, 0);
      addLamp(p - 25.8, v, Math.PI);
      addLamp(v, p + 25.8, Math.PI / 2);
      addLamp(v, p - 25.8, -Math.PI / 2);
    }
  }

  // A few low-rise roadside details add scale to the streets.
  const bollardMat = mat(0x4d5960, 0.7, 0.25);
  const bollardGeo = new THREE.CylinderGeometry(0.22, 0.28, 1.1, 8);
  for (let i = 0; i < 42; i++) {
    const x = -590 + i * 28;
    const bollard = new THREE.Mesh(bollardGeo, bollardMat);
    bollard.position.set(x, 0.62, 28.5);
    bollard.castShadow = true;
    bollard.receiveShadow = true;
    scene.add(bollard);
    buildingBounds.push({ minX: x - 0.32, maxX: x + 0.32, minZ: 28.5 - 0.32, maxZ: 28.5 + 0.32 });
  }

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
  car.position.set(-114, 0, 15);
  car.rotation.set(0, 0, 0);
  scene.add(car);

  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(2.55, 48),
    new THREE.MeshBasicMaterial({ color: 0x080c11, transparent: true, opacity: 0.2, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.035;
  shadowPlane.scale.set(1.05, 1.9, 1);
  car.add(shadowPlane);

  // Lightweight ambient traffic: copies of the player's supplied compact car
  // cruise in separate lanes on parallel streets and wrap around the district.
  const trafficCars = [];
  function addTrafficCar(x, z, direction, cruiseSpeed, paintTint) {
    const trafficRoot = new THREE.Group();
    const trafficModel = vehicleModel.clone(true);
    trafficModel.scale.multiplyScalar(0.82);
    trafficModel.traverse((object) => {
      if (!object.isMesh) return;
      // Traffic cars cast real directional shadows onto asphalt and sidewalks.
      object.castShadow = true;
      object.receiveShadow = true;
      const src = Array.isArray(object.material) ? object.material : [object.material];
      const tints = src.map((material) => {
        const cloned = material.clone();
        if (cloned.color && typeof cloned.color.multiply === 'function') {
          cloned.color.multiply(new THREE.Color(paintTint));
        }
        if ('envMapIntensity' in cloned) cloned.envMapIntensity = 0.9;
        return cloned;
      });
      object.material = Array.isArray(object.material) ? tints : tints[0];
    });
    trafficRoot.add(trafficModel);
    trafficRoot.position.set(x, 0, z);
    trafficRoot.rotation.y = direction > 0 ? Math.PI : 0; // +Z or -Z travel
    scene.add(trafficRoot);
    trafficCars.push({ group: trafficRoot, direction, speed: cruiseSpeed });
  }
  addTrafficCar(-127, -500, 1, 11.5, 0xb94c42);
  addTrafficCar(-113, 520, -1, 12.2, 0x527b9d);
  addTrafficCar(113, -380, 1, 10.8, 0x7a8a78);
  addTrafficCar(127, 360, -1, 13.1, 0xaaaeb2);
  addTrafficCar(353, -520, 1, 12.7, 0xb59a6c);
  addTrafficCar(-367, 500, -1, 10.5, 0x7f718b);

  function updateTraffic(dt) {
    for (const traffic of trafficCars) {
      traffic.group.position.z += traffic.direction * traffic.speed * dt;
      if (traffic.direction > 0 && traffic.group.position.z > 630) traffic.group.position.z = -630;
      if (traffic.direction < 0 && traffic.group.position.z < -630) traffic.group.position.z = 630;
    }
  }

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
  plaza.position.set(120, 0.16, 120); plaza.castShadow = true; plaza.receiveShadow = true; scene.add(plaza);
  const plazaRing = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.14, 8, 64), chromeMat);
  plazaRing.rotation.x = Math.PI / 2; plazaRing.position.set(120, 0.28, 120); plazaRing.castShadow = true; plazaRing.receiveShadow = true; scene.add(plazaRing);
  const centerPlanter = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 1.1, 24), mat(0x303b36, 0.95));
  centerPlanter.position.set(120, 0.72, 120); centerPlanter.castShadow = true; centerPlanter.receiveShadow = true; scene.add(centerPlanter);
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

    // Solid checks now include buildings, tree trunks, lamp posts and bollards.
    // The margin approximates the car's footprint without expensive mesh tests.
    let hitObstacle = false;
    const collisionMargin = 1.38;
    for (const b of buildingBounds) {
      if (car.position.x > b.minX - collisionMargin && car.position.x < b.maxX + collisionMargin &&
          car.position.z > b.minZ - collisionMargin && car.position.z < b.maxZ + collisionMargin) {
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
    car.position.x = THREE.MathUtils.clamp(car.position.x, -680, 680);
    car.position.z = THREE.MathUtils.clamp(car.position.z, -680, 680);
    if (oldX !== car.position.x || oldZ !== car.position.z) speed *= -0.1;

    const bodyRoll = -input.steer * Math.min(Math.abs(speed) / 58, 1) * 0.032;
    car.rotation.z = THREE.MathUtils.damp(car.rotation.z, bodyRoll, 5, dt);
    car.position.y = Math.sin(performance.now() * 0.004) * Math.min(Math.abs(speed) / 58, 1) * 0.016;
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
  }

    function drawMinimap() {
    const ctx = mapCtx;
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

  // Keep the high-resolution shadow frustum centered on the player. This
  // preserves crisp nearby shadows while the world is much larger than the
  // shadow map; distant blocks receive their detailed shadows as the player
  // approaches them.
  function updateShadowFollow() {
    shadowFocus.set(car.position.x, 0, car.position.z);
    sun.target.position.copy(shadowFocus);
    sun.position.copy(shadowFocus).add(sunFollowOffset);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }
  updateShadowFollow();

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
    if (!paused) {
      updateTraffic(dt);
      updateCar(dt);
      updateShadowFollow();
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
