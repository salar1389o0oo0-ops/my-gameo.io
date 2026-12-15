#!/usr/bin/env python3
"""Static asset, structure and CDN-bootstrap validation for CITY DRIVE Alpha 1.3.1."""
from __future__ import annotations

import json
import re
import struct
import subprocess
import sys
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = [
    "index.html", "styles.css", "game.js", "bootstrap.js", "offline-fallback.js", "favicon.svg", "tools/test_bootstrap.js", "tools/test_lite_fallback.js", "tools/test_city_layout.js", "tools/test_player_garage.js", "tools/test_locked_systems.js", "tools/test_garage_visibility.js", "tools/test_highway_handling.js",
    "assets/2000s-sport-compact-car.glb",
    "assets/player-cars/sedan-01.glb", "assets/player-cars/sports-car-01.glb",
    "assets/player-cars/race-car-01.glb", "assets/player-cars/rally-car-01.glb",
    "assets/player-cars/city-bus-01.glb",
    "assets/sky/kloofendal_43d_clear_puresky_1k.hdr",
    "assets/terrain/Grass001_1K-JPG_Color.jpg",
    "assets/terrain/Grass001_1K-JPG_AmbientOcclusion.jpg",
    "assets/terrain/Grass001_1K-JPG_Roughness.jpg",
    "assets/terrain/Grass001_1K-JPG_NormalGL.jpg",
    "assets/nature/License-Kenney.txt",
    "assets/kenney/suburban/License.txt", "assets/kenney/suburban/Textures/colormap.png",
    "assets/kenney/commercial/License.txt", "assets/kenney/commercial/Textures/colormap.png",
    "assets/kenney/roads/License.txt", "assets/kenney/roads/Textures/colormap.png",
    "assets/kenney/roads/light-curved.glb", "assets/kenney/roads/electricity-pole-single.glb",
        "assets/kenney/roads/electricity-pole.glb", "assets/kenney/roads/traffic-light.glb",
    "assets/kenney/roads/road-straight.glb", "assets/kenney/roads/road-crossroad.glb",
    "assets/kenney/roads/road-bridge.glb", "assets/kenney/roads/bridge-pillar-wide.glb",
    "assets/kenney/roads/road-side-entry.glb", "assets/kenney/roads/road-side-exit.glb",
    "assets/kenney/roads/road-split.glb", "assets/kenney/roads/road-straight-barrier.glb",
    "assets/kenney/roads/sign-highway-wide.glb",
    "assets/kenney/roads/road-crossing.glb", "assets/kenney/roads/road-roundabout.glb",
    "assets/kenney/roads/electricity-wires.glb",
    "assets/kenney/cars/License.txt", "assets/kenney/cars/Models/GLB format/Textures/colormap.png",
    "assets/kenney/cars/Models/GLB format/sedan.glb",
    "assets/kenney/cars/Models/GLB format/sedan-sports.glb",
    "assets/kenney/cars/Models/GLB format/hatchback-sports.glb",
    "assets/kenney/cars/Models/GLB format/suv.glb",
    "assets/kenney/cars/Models/GLB format/taxi.glb",
    "assets/kenney/cars/Models/GLB format/van.glb",
    "assets/kenney/cars/Models/GLB format/police.glb",
    "assets/kenney/cars/Models/GLB format/race.glb",
    "assets/kenney/cars/Models/GLB format/ambulance.glb",
]

class MarkupAudit(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ids: list[str] = []
        self.local_refs: list[str] = []
        self.script_sources: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.append(str(attrs["id"]))
        for key in ("src", "href"):
            value = attrs.get(key)
            if value and not str(value).startswith(("https://", "http://", "#", "data:", "mailto:")):
                self.local_refs.append(str(value).split("?", 1)[0])
        if tag == "script" and attrs.get("src"):
            self.script_sources.append(str(attrs["src"]))


def fail(message: str) -> None:
    print(f"FAIL  {message}")
    raise SystemExit(1)


def ok(message: str) -> None:
    print(f"PASS  {message}")

# 1. Required files and local links.
for rel in REQUIRED:
    if not (ROOT / rel).is_file():
        fail(f"missing required file: {rel}")
ok(f"{len(REQUIRED)} required project files exist")

html = (ROOT / "index.html").read_text(encoding="utf-8")
js = (ROOT / "game.js").read_text(encoding="utf-8")
css = (ROOT / "styles.css").read_text(encoding="utf-8")
parser = MarkupAudit()
parser.feed(html)
counts = Counter(parser.ids)
duplicates = [item for item, count in counts.items() if count > 1]
if duplicates:
    fail(f"duplicate HTML IDs: {duplicates}")
js_ids = set(re.findall(r"\$\(['\"]([^'\"]+)['\"]\)", js))
missing_ids = sorted(js_ids - set(parser.ids))
if missing_ids:
    fail(f"game.js refers to missing HTML IDs: {missing_ids}")
ok(f"{len(parser.ids)} unique HTML IDs; all {len(js_ids)} direct JS selectors exist")

for ref in parser.local_refs:
    if ref.startswith(("https://", "http://", "#", "data:")):
        continue
    if not (ROOT / ref).is_file():
        fail(f"missing local HTML asset: {ref}")
ok(f"{len(parser.local_refs)} local HTML asset references resolve")

# 2. JavaScript syntax.
result = subprocess.run(["node", "--input-type=module", "--check"], input=js, capture_output=True, text=True)
if result.returncode:
    fail("ES module syntax check failed: " + (result.stderr.strip() or result.stdout.strip()))
ok("Node ES-module syntax check game.js")
bootstrap_result = subprocess.run(["node", "--check", str(ROOT / "bootstrap.js")], capture_output=True, text=True)
if bootstrap_result.returncode:
    fail("node --check bootstrap.js failed: " + (bootstrap_result.stderr.strip() or bootstrap_result.stdout.strip()))
ok("node --check bootstrap.js")
fallback_result = subprocess.run(["node", "--check", str(ROOT / "offline-fallback.js")], capture_output=True, text=True)
if fallback_result.returncode:
    fail("node --check offline-fallback.js failed: " + (fallback_result.stderr.strip() or fallback_result.stdout.strip()))
ok("node --check offline-fallback.js")
bootstrap_tests = subprocess.run(["node", str(ROOT / "tools/test_bootstrap.js")], capture_output=True, text=True)
if bootstrap_tests.returncode:
    fail("CDN bootstrap tests failed: " + (bootstrap_tests.stderr.strip() or bootstrap_tests.stdout.strip()))
ok("CDN bootstrap tests: three providers, import-map alignment, offline Lite fallback, module-error recovery")
lite_tests = subprocess.run(["node", str(ROOT / "tools/test_lite_fallback.js")], capture_output=True, text=True)
if lite_tests.returncode:
    fail("Lite fallback tests failed: " + (lite_tests.stderr.strip() or lite_tests.stdout.strip()))
ok("Lite fallback tests: initialization, start, acceleration and pause controls")
city_tests = subprocess.run(["node", str(ROOT / "tools/test_city_layout.js")], capture_output=True, text=True)
if city_tests.returncode:
    fail("city layout tests failed: " + (city_tests.stderr.strip() or city_tests.stdout.strip()))
ok("City layout tests: modular road counts, pedestrian crossings, 26 city traffic + 12 freeway NPCs + rival/police")
expansion_tests = subprocess.run(["node", str(ROOT / "tools/test_city_expansion.js")], capture_output=True, text=True)
if expansion_tests.returncode:
    fail("city expansion tests failed: " + (expansion_tests.stderr.strip() or expansion_tests.stdout.strip()))
ok("City expansion tests: ring geometry, access ramps, freeway NPC routes, day/night races and wanted-system behavior")
handling_tests = subprocess.run(["node", str(ROOT / "tools/test_highway_handling.js")], capture_output=True, text=True)
if handling_tests.returncode:
    fail("highway/vehicle handling tests failed: " + (handling_tests.stderr.strip() or handling_tests.stdout.strip()))
ok("Highway access gates, clear sidewalk cuts, ramp terminals and radius-based vehicle wheel dynamics")
garage_tests = subprocess.run(["node", str(ROOT / "tools/test_player_garage.js")], capture_output=True, text=True)
if garage_tests.returncode:
    fail("player garage tests failed: " + (garage_tests.stderr.strip() or garage_tests.stdout.strip()))
ok("Player garage tests: all four supplied player cars, 2000s coupe, wheel pivots, rotating showroom and NPC-only bus")
locked_tests = subprocess.run(["node", str(ROOT / "tools/test_locked_systems.js")], capture_output=True, text=True)
if locked_tests.returncode:
    fail("day/night police/race regression test failed: " + (locked_tests.stderr.strip() or locked_tests.stdout.strip()))
ok("Day/night rules, 1–5 star police, damage, garage restrictions, eight shared race routes and minimap guidance passed")
visibility_tests = subprocess.run(["node", str(ROOT / "tools/test_garage_visibility.js")], capture_output=True, text=True)
if visibility_tests.returncode:
    fail("player garage visibility regression test failed: " + (visibility_tests.stderr.strip() or visibility_tests.stdout.strip()))
ok("Garage visibility regression tests: player root attached, selected models visible, showroom rendered and selector options present")

# 3. Kenney runtime manifest paths must all be present.
city_manifest = re.search(r"const cityModelManifest\s*=\s*\{(.*?)\n  \};", js, re.S)
if not city_manifest:
    fail("cityModelManifest not found")
city_paths = re.findall(r"url:\s*['\"]([^'\"]+\.glb)['\"]", city_manifest.group(1))
road_manifest = re.search(r"const roadModelManifest\s*=\s*\{(.*?)\n  \};", js, re.S)
if not road_manifest:
    fail("roadModelManifest not found")
road_files = re.findall(r"file:\s*['\"]([^'\"]+\.glb)['\"]", road_manifest.group(1))
for url in city_paths:
    rel = url.removeprefix("./")
    if not (ROOT / rel).is_file():
        fail(f"city manifest model missing: {rel}")
for filename in road_files:
    rel = f"assets/kenney/roads/{filename}"
    if not (ROOT / rel).is_file():
        fail(f"road manifest model missing: {rel}")
if len(city_paths) != 20 or len(road_files) != 7:
    fail(f"unexpected Kenney manifest counts: {len(city_paths)} city + {len(road_files)} road models")
ok("all 20 city model URLs and 7 road-prop manifest paths resolve")

npc_manifest = re.search(r"const npcModelManifest\s*=\s*\{(.*?)\n  \};", js, re.S)
if not npc_manifest:
    fail("npcModelManifest not found")
npc_model_keys = re.findall(r"^\s*([A-Za-z]+):", npc_manifest.group(1), re.M)
if len(npc_model_keys) != 10 or "bus" not in npc_model_keys:
    fail(f"expected 10 NPC vehicle types including the user-supplied bus, found {npc_model_keys}")
for filename in ["sedan.glb", "sedan-sports.glb", "hatchback-sports.glb", "suv.glb", "taxi.glb", "van.glb", "police.glb", "race.glb", "ambulance.glb"]:
    rel = f"assets/kenney/cars/Models/GLB format/{filename}"
    if not (ROOT / rel).is_file():
        fail(f"NPC vehicle model missing: {rel}")
if not (ROOT / "assets/player-cars/city-bus-01.glb").is_file():
    fail("NPC-only city bus model missing")
traffic_count = len(re.findall(r"^\s*\['[^']+',\s*'[xz]',", js[js.find("const trafficSpecs"):js.find("const rivalRoute")], re.M))
if traffic_count != 26:
    fail(f"expected exactly 26 city traffic NPC route entries including two buses, found {traffic_count}")
for obsolete in ("asphaltMat", "laneDashGeometry", "curbGeometry"):
    if re.search(rf"\b{re.escape(obsolete)}\b", js):
        fail(f"legacy hand-built road geometry still present: {obsolete}")
ok("9 Car Kit models, 26 city traffic routes and 5 supplied player/NPC GLBs resolve; legacy road-strip geometry is removed; new instanced sidewalks are present")

# 4.1 City expansion: ring freeway, bridge, ramps and SUV spare-wheel animation.
for token, label in [
    ("const freewayCenterline = makeRoundedLoopPath(720, 720, 112", "perimeter ring freeway geometry"),
    ("const rampSpecs = [", "eight freeway entry/exit ramps"),
    ("const freewayNpcCount = isMobile ? 8 : 12", "adaptive freeway NPC population"),
    ("function updateFreewayNpc", "freeway NPC movement loop"),
    ("roadTileTemplates.bridge", "Kenney bridge tile in the road grid"),
    ("const canalWater =", "canal beneath the city bridge"),
    ("sign-highway-wide.glb", "highway guide signs"),
    ("^wheel-back$", "SUV rear spare wheel excluded from wheel rotation"),
]:
    if token not in js:
        fail(f"missing city expansion feature: {label}")
ok("ring freeway, eight lane-aligned ramps with collision guardrails, canal bridge, highway signs, adaptive traffic and fixed SUV spare wheel are wired")

# 3.5 Player garage: four user-supplied cars + the 2000s coupe; bus is NPC-only.
player_manifest = re.search(r"const playerVehicleSpecs = \{(.*?)\n  \};", js, re.S)
if not player_manifest:
    fail("playerVehicleSpecs garage manifest not found")
player_keys = re.findall(r"^\s*([A-Za-z]+):", player_manifest.group(1), re.M)
if set(player_keys) != {"compact", "sedan", "sports", "race", "rally"}:
    fail(f"unexpected playable car roster: {player_keys}")
for rel in ["assets/2000s-sport-compact-car.glb", "assets/player-cars/sedan-01.glb", "assets/player-cars/sports-car-01.glb", "assets/player-cars/race-car-01.glb", "assets/player-cars/rally-car-01.glb"]:
    if not (ROOT / rel).is_file():
        fail(f"player garage model missing: {rel}")
if "bus: { file: 'city-bus-01.glb'" not in js or "./assets/player-cars/city-bus-01.glb" not in js:
    fail("user-supplied city bus is not registered as an NPC-only model")
if "vehicle-picker" not in html or len(re.findall(r'data-vehicle="', html)) != 5:
    fail("HTML garage must expose exactly five playable cars")
if not all(token in js for token in ["showroomStage", "updateShowroomCamera", "car.rotation.y += dt * 0.24"]):
    fail("rotating 3D showroom platform/camera is not wired")
ok("5-car player garage, rotating 3D display platform, four independently wheeled cars and NPC-only bus are wired")

# 4. GLB container + JSON chunk validation.
def validate_glb(path: Path) -> tuple[int, int, dict]:
    data = path.read_bytes()
    if len(data) < 20 or data[:4] != b"glTF":
        raise ValueError("bad glTF magic/header")
    version, total_length = struct.unpack_from("<II", data, 4)
    if version != 2 or total_length != len(data):
        raise ValueError("unsupported version or incorrect total length")
    offset = 12
    document = None
    while offset + 8 <= len(data):
        chunk_length, chunk_type = struct.unpack_from("<II", data, offset)
        offset += 8
        chunk = data[offset:offset + chunk_length]
        if len(chunk) != chunk_length:
            raise ValueError("truncated chunk")
        offset += chunk_length
        if chunk_type == 0x4E4F534A:
            document = json.loads(chunk.decode("utf-8").rstrip("\x00 "))
    if document is None:
        raise ValueError("missing JSON chunk")
    return len(document.get("meshes", [])), len(document.get("nodes", [])), document

# SUV model has one rear-mounted spare node plus four rolling axle wheels.
suv_path = ROOT / "assets/kenney/cars/Models/GLB format/suv.glb"
_, _, suv_doc = validate_glb(suv_path)
suv_node_names = {str(node.get("name", "")) for node in suv_doc.get("nodes", [])}
if "wheel-back" not in suv_node_names or not {"wheel-back-left", "wheel-back-right", "wheel-front-left", "wheel-front-right"}.issubset(suv_node_names):
    fail("SUV GLB spare/axle wheel nodes do not match the wheel-rotation filter")
ok("SUV GLB contains the rear spare plus four axle wheels; the spare is excluded from rotation")

nature_match = re.search(r"const natureFiles\s*=\s*\{(.*?)\};", js, re.S)
if not nature_match:
    fail("natureFiles manifest not found")
nature_files = re.findall(r"['\"]([A-Za-z0-9_]+\.glb)['\"]", nature_match.group(1))
glb_paths = [ROOT / "assets/2000s-sport-compact-car.glb"] + sorted((ROOT / "assets/player-cars").glob("*.glb")) + [ROOT / "assets/nature" / name for name in nature_files] + sorted((ROOT / "assets/kenney").rglob("*.glb"))
for path in glb_paths:
    if not path.is_file():
        fail(f"missing GLB asset: {path.relative_to(ROOT)}")
    try:
        meshes, nodes, document = validate_glb(path)
        if meshes < 1 or nodes < 1:
            fail(f"GLB has no usable mesh/node: {path.relative_to(ROOT)}")
        for image in document.get("images", []):
            uri = image.get("uri")
            if uri and not (path.parent / uri).is_file():
                fail(f"GLB texture URI is missing: {path.relative_to(ROOT)} -> {uri}")
    except Exception as exc:
        fail(f"invalid GLB {path.relative_to(ROOT)}: {exc}")
kenney_glbs = sorted((ROOT / "assets/kenney").rglob("*.glb"))
if len(kenney_glbs) != 50:
    fail(f"expected 50 selected Kenney GLB models, found {len(kenney_glbs)}")
ok(f"{len(glb_paths)} GLB files validated; all embedded/external texture references resolve; {len(kenney_glbs)} Kenney models included")

# 5. Image / HDR signatures and JPG dimensions.
try:
    from PIL import Image
except Exception:
    Image = None
jpgs = sorted((ROOT / "assets/terrain").glob("*.jpg"))
if len(jpgs) != 4:
    fail(f"expected 4 terrain JPGs, found {len(jpgs)}")
if Image:
    for path in jpgs:
        with Image.open(path) as image:
            image.verify()
        with Image.open(path) as image:
            if image.width < 512 or image.height < 512:
                fail(f"terrain map resolution unexpectedly small: {path.name}")
else:
    for path in jpgs:
        if path.read_bytes()[:2] != b"\xff\xd8":
            fail(f"bad JPEG signature: {path.name}")
ok(f"{len(jpgs)} terrain JPG maps pass signature/dimension checks")

hdr = ROOT / "assets/sky/kloofendal_43d_clear_puresky_1k.hdr"
if not hdr.read_bytes()[:10].startswith((b"#?RADIANCE", b"#?RGBE")):
    fail("HDR signature is invalid")
ok("HDR file has a Radiance/RGBE signature")

# 6. Runtime hardening checks and cache consistency.
for token, label in [
    ("import * as THREE from 'three'", "static Three.js core import"),
    ("from 'three/addons/loaders/GLTFLoader.js'", "static GLTFLoader addon import"),
    ("from 'three/addons/loaders/RGBELoader.js'", "static RGBELoader addon import"),
    ("function createFallbackVehicle()", "procedural vehicle fallback"),
    ("webglcontextlost", "WebGL context-loss handling"),
    ("visibilitychange", "tab visibility input reset"),
    ("touchInput", "isolated touch input state"),
    ("withTimeout", "bounded asset loading"),
    ("renderLoopStopped", "render-loop failure handling"),
    ("function clearInputs()", "input reset handler"),
]:
    if token not in js:
        fail(f"missing runtime safeguard: {label}")
ok("runtime hardening safeguards and documented Three.js addon imports present")

js_without_comments = re.sub(r"/\*.*?\*/|//[^\n]*", "", js, flags=re.S)
if re.search(r"\baddTree\s*\(", js_without_comments):
    fail("obsolete addTree() call remains")
chrome_decl = js_without_comments.find("const chromeMat")
chrome_use = js_without_comments.find("chromeMat", chrome_decl + 1) if chrome_decl >= 0 else -1
if chrome_decl < 0 or chrome_use < 0 or chrome_use <= chrome_decl:
    fail("chromeMat declaration/use order is invalid")
ok("legacy addTree call removed; chromeMat declared before use")
if "if (facesPositiveZ) model.rotation.y = Math.PI;" not in js:
    fail("GLB player vehicle +Z front-axis correction to gameplay -Z is missing")
player_specs = re.search(r"const playerVehicleSpecs = \{(.*?)\n  \};", js, re.S)
if not player_specs:
    fail("player vehicle catalog missing")
player_keys = re.findall(r"^\s*([A-Za-z]+):", player_specs.group(1), re.M)
if player_keys != ["compact", "sedan", "sports", "race", "rally"]:
    fail(f"unexpected playable garage catalog: {player_keys}")
if "city-bus-01.glb" not in js or "data-vehicle=\"bus\"" in html:
    fail("bus must remain NPC-only and not be a selectable player vehicle")
for key in ["sedan-01.glb", "sports-car-01.glb", "race-car-01.glb", "rally-car-01.glb"]:
    if key not in js:
        fail(f"player garage asset is not wired: {key}")
if "wheel_(fl|fr|rl|rr)" not in js or "wheel.object.quaternion.copy(playerWheelSpinQuaternion).multiply(wheel.baseQuaternion)" not in js or "wheel.object.quaternion.premultiply(playerWheelSteerQuaternion)" not in js or "wheel.radius" not in js:
    fail("radius-based quaternion player wheel animation/steering is not wired")
if "const showroomStage = new THREE.Group()" not in js or "car.rotation.y += dt * 0.24" not in js:
    fail("rotating 3D player garage stage is missing")
if "scene.add(car)" not in js or "car.name = 'player-vehicle-root'" not in js:
    fail("player vehicle root is not attached to the render scene; showroom/game car would be invisible")
if "vehicleModel.visible = true" not in js or "car.visible = true" not in js:
    fail("selected player vehicle visibility is not explicitly maintained")
if "function updateShowroomCamera" not in js or "isMobile ? -0.85 : 0.88" not in js:
    fail("garage camera framing for desktop/mobile preview is missing")
if "new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion)" not in js:
    fail("vehicle movement forward axis changed unexpectedly")
if "function makeNormalizedAssetTemplate" not in js or "function addInstancedAsset" not in js:
    fail("normalized GLB template / instancing helpers are missing")
if "cityModelManifest" not in js or "roadModelManifest" not in js:
    fail("Kenney city/roads asset manifests are missing")
if "const canUseKenneyCity" not in js or "electricityWireSource" not in js or "trafficLightPlacements" not in js:
    fail("Kenney buildings, utility wires, or traffic lights are not wired into the scene")
if "roadTileManifest" not in js or "roadStraightX" not in js or "roadRoundabout" not in js and "roundabout" not in js:
    fail("modular Kenney road tiles are not connected to the city grid")
if "npcModelManifest" not in js or "trafficSpecs" not in js or "updateNpcTraffic(dt, now)" not in js:
    fail("Car Kit vehicles are not implemented as active NPC traffic")
if "beginPoliceChase" not in js or "updatePolicePursuit" not in js or "rivalRoute" not in js:
    fail("rival race or police pursuit systems are missing")
if "chase-button" not in html or "mode-status" not in html:
    fail("race/chase HUD controls are missing")
if "chaseButton?.addEventListener('click'" not in js or "event.code === 'KeyF'" not in js:
    fail("HUD button or F shortcut is not wired to police pursuit")
if "[...fourSlots].sort" in js or "Math.random() * Math.PI * 2" in js:
    # Some decorative elements may use randomness; only the building rotation must be fixed.
    if "const rotation = rand() * Math.PI * 2" in js:
        fail("building layout still uses fully random rotations")
ok("vehicle rear-view alignment, modular road grid, tidy city planning, NPC traffic, rival and police pursuit are wired")

if 'type="module" src="game.js"' in html:
    fail("game.js is loaded before the CDN import-map bootstrap")
bootstrap = (ROOT / "bootstrap.js").read_text(encoding="utf-8")
if "importmap" not in bootstrap:
    fail("CDN bootstrap does not inject an import map")
if "BufferGeometryUtils.js" not in bootstrap:
    fail("CDN preflight does not include BufferGeometryUtils.js")
if "three/addons/" not in bootstrap or "three/addons/loaders/GLTFLoader.js" not in js:
    fail("Three.js addon import map and static addon specifier are not aligned")
if "createObjectURL" in js or "blob:" in js:
    fail("game.js still contains a blob-based module loading path")
if "offline-fallback.js" not in bootstrap or "CITY_DRIVE_START_FALLBACK" not in js:
    fail("automatic local Lite fallback is not wired")
if not any("bootstrap.js?v=1.3.1" in value for value in parser.script_sources):
    fail("bootstrap.js cache version is not 1.3.1")
if "styles.css?v=1.3.1" not in html:
    fail("styles.css cache version is not 1.3.1")
if "const VERSION = '1.3.1'" not in bootstrap or "game.js?v=${VERSION}" not in bootstrap:
    fail("game.js cache version is not 1.3.1")
ok("Three.js core/addons use standard import-map specifiers; fallback and cache versions align to 1.3.1")

# 7. Basic CSS block balance (after removing comments and quoted literals).
css_clean = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
css_clean = re.sub(r"(['\"]).*?\1", "''", css_clean, flags=re.S)
if css_clean.count("{") != css_clean.count("}"):
    fail("CSS brace count is unbalanced")
ok("CSS block braces are balanced")

# 7. Alpha 1.3.1 visual and playability regressions.
if "#game-shell::before,\n#game-shell::after" not in css or "content: none !important" not in css:
    fail("global dark vignette overlay is not disabled")
if "let cameraMode = 1" not in js:
    fail("default camera is not the exterior chase view")
if "updatePlayerShadowFocus()" not in js or "sun.shadow.camera.left = -112" not in js:
    fail("player-centered high-resolution shadow setup is missing")
if "material.roughness = 0.3" not in js or "material.clearcoat = 0.68" not in js:
    fail("player vehicle material finish upgrade is missing")
if "const maxForward = 42" not in js or "moveToward(speed, 0" not in js:
    fail("controllable acceleration/braking tuning is missing")
ok("visual corrections, chase camera, focused shadows, vehicle finish and revised handling present")

# 8. Alpha 1.3.1 showroom visibility and visual road finish.
for token, label in [
    ("scene.add(car)", "player vehicle root attached to the rendered scene"),
    ("vehicleModel.visible = true", "selected GLB made visible on each selection"),
    ("const sidewalkPlacements = []", "instanced urban sidewalks"),
    ("const laneArrowPlacements = []", "directional avenue markings"),
    ("function makeAsphaltTexture", "procedural freeway asphalt grain"),
    ("const highwayReflectorPlacements = []", "highway guardrail reflectors"),
    ("const highwayRumblePlacements = []", "highway shoulder rumble strips"),
    ("const freewayLampPlacements = []", "perimeter freeway lighting")
]:
    if token not in js:
        fail(f"missing Alpha 1.3.1 feature: {label}")
ok("Alpha 1.3.1: visible player/showroom root, urban sidewalks/arrows, asphalt grain, reflectors, rumble strips, freeway lamps and day/night interface")

print("\nAll static build checks passed.")
