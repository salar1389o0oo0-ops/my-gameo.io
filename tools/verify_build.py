#!/usr/bin/env python3
"""Static asset and structure validation for CITY DRIVE Alpha 1.1.3."""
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
    "index.html", "styles.css", "game.js", "favicon.svg",
    "assets/2000s-sport-compact-car.glb",
    "assets/sky/kloofendal_43d_clear_puresky_1k.hdr",
    "assets/terrain/Grass001_1K-JPG_Color.jpg",
    "assets/terrain/Grass001_1K-JPG_AmbientOcclusion.jpg",
    "assets/terrain/Grass001_1K-JPG_Roughness.jpg",
    "assets/terrain/Grass001_1K-JPG_NormalGL.jpg",
    "assets/nature/License-Kenney.txt",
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
result = subprocess.run(["node", "--check", str(ROOT / "game.js")], capture_output=True, text=True)
if result.returncode:
    fail("node --check failed: " + (result.stderr.strip() or result.stdout.strip()))
ok("node --check game.js")

# 3. GLB container + JSON chunk validation.
def validate_glb(path: Path) -> tuple[int, int]:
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
    return len(document.get("meshes", [])), len(document.get("nodes", []))

nature_match = re.search(r"const natureFiles\s*=\s*\{(.*?)\};", js, re.S)
if not nature_match:
    fail("natureFiles manifest not found")
nature_files = re.findall(r"['\"]([A-Za-z0-9_]+\.glb)['\"]", nature_match.group(1))
glb_paths = [ROOT / "assets/2000s-sport-compact-car.glb"] + [ROOT / "assets/nature" / name for name in nature_files]
for path in glb_paths:
    if not path.is_file():
        fail(f"missing GLB asset: {path.relative_to(ROOT)}")
    try:
        meshes, nodes = validate_glb(path)
        if meshes < 1 or nodes < 1:
            fail(f"GLB has no usable mesh/node: {path.relative_to(ROOT)}")
    except Exception as exc:
        fail(f"invalid GLB {path.relative_to(ROOT)}: {exc}")
ok(f"{len(glb_paths)} GLB files have valid GLB 2.0 headers and JSON with mesh/node data")

# 4. Image / HDR signatures and JPG dimensions.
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

# 5. Runtime hardening checks and cache consistency.
for token, label in [
    ("function loadThreeRuntime()", "same-provider CDN loader"),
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
ok("eight runtime hardening safeguards present")

js_without_comments = re.sub(r"/\*.*?\*/|//[^\n]*", "", js, flags=re.S)
if re.search(r"\baddTree\s*\(", js_without_comments):
    fail("obsolete addTree() call remains")
chrome_decl = js_without_comments.find("const chromeMat")
chrome_use = js_without_comments.find("chromeMat", chrome_decl + 1) if chrome_decl >= 0 else -1
if chrome_decl < 0 or chrome_use < 0 or chrome_use <= chrome_decl:
    fail("chromeMat declaration/use order is invalid")
ok("legacy addTree call removed; chromeMat declared before use")

if "importmap" in html:
    fail("stale import map remains in index.html")
if not all("1.1.3" in value for value in parser.script_sources):
    fail("game.js cache version is not 1.1.3")
if "styles.css?v=1.1.3" not in html:
    fail("styles.css cache version is not 1.1.3")
ok("HTML, JS and CSS cache versions are aligned to 1.1.3")

# 6. Basic CSS block balance (after removing comments and quoted literals).
css_clean = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
css_clean = re.sub(r"(['\"]).*?\1", "''", css_clean, flags=re.S)
if css_clean.count("{") != css_clean.count("}"):
    fail("CSS brace count is unbalanced")
ok("CSS block braces are balanced")

print("\nAll static build checks passed.")
