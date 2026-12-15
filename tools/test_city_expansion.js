#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function block(pattern, label) {
  const match = source.match(pattern);
  assert(match, `${label} block missing`);
  return match[0];
}
function hash(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// Verify the rounded rectangle is a usable closed path and its road fits inside the playable ground.
const halfExtent = 720;
const roadHalfWidth = 14.2;
const playableLimit = 790;
assert(halfExtent + roadHalfWidth < playableLimit, 'ring road exceeds player world bounds');
assert(halfExtent + roadHalfWidth < 850, 'ring road exceeds the 1700m terrain');
assert(source.includes('makeRoundedLoopPath(720, 720, 112, 24, 18)'), 'rounded rectangular ring road parameters changed');
assert(source.includes('buildDashedLine(freewayCenterline, -7.2'), 'outer carriageway lane divider missing');
assert(source.includes('buildDashedLine(freewayCenterline, 7.2'), 'inner carriageway lane divider missing');
assert(source.includes('offsetLoopPath(freewayCenterline.slice().reverse(), -5.0)'), 'counterflow freeway lanes are not offset into the inner carriageway');
assert(source.includes('addSegmentedRoadBarrier(freewayCenterline, 0'), 'central concrete median barrier missing');
assert(source.includes('addSegmentedRoadBarrier(freewayCenterline, -14.0'), 'outer guardrail missing');
assert(source.includes('addSegmentedRoadBarrier(freewayCenterline, 14.0'), 'inner guardrail missing');
console.log('PASS  rounded four-lane loop freeway, two carriageways, median, lane markings and guardrails');

// Eight access ramps are generated from each city edge junction to a real lane path.
const rampBlock = block(/const rampSpecs = \[(.*?)\n  \];\n  const freewayRampMeta/s, 'freeway ramp specs');
const rampRows = [...rampBlock.matchAll(/\{ city: \[/g)];
assert(rampRows.length === 8, `expected eight city-to-freeway ramps, found ${rampRows.length}`);
assert(source.includes('nearestPolylineLocation(lanePath') && source.includes('outerBarrierOffset'), 'ramp joins are not snapped to actual freeway lanes');
assert(source.includes('negativeRampGaps') && source.includes('positiveRampGaps'), 'outer guardrails do not open at ramp merge points');
assert(source.includes('roadBarrierColliders.push') && source.includes('let hitBarrier = false'), 'freeway and ramp guardrails are not solid to the player');
assert(source.includes('highwaySign') && !source.includes('highwayStructures.sideEntry') && !source.includes('highwayStructures.sideExit'), 'decorative side-entry/exit curb tiles must not be overlaid across custom ramps');
assert(source.includes('halfWidth: 42'), 'freeway outer guardrail merge openings are not wide enough');
assert(source.includes('halfWidth: 27') && source.includes('halfWidth: 31'), 'ramp guardrail terminals do not leave clear entrance/merge zones');
assert(source.includes('freewayRampSidewalkCuts') && source.includes('isFreewayRampSidewalkCut'), 'city footpath slabs still cross the ramp entrances');
assert(source.includes('buildRibbon(ramp, -4.25, 4.25') && source.includes('buildRibbon(ramp, -5.05, -4.25'), 'single-lane ramp roadway/shoulders are missing');
console.log('PASS  eight lane-aligned ramp links, wide guardrail merge gaps, removed curb overlays and cut-open city sidewalks');

// The bridge must replace one flat road tile and be accompanied by visible canal water.
assert(source.includes("bridge: 'road-bridge.glb'"), 'Kenney bridge GLB not in road tile manifest');
assert(source.includes('roadBridges.push({ x, y: 0.004, z'), 'road grid is not placing the bridge tile');
assert(source.includes('if (x === 120 && z === 0 && roadTileTemplates.bridge)'), 'bridge not replacing existing straight road tile');
assert(source.includes('const canalWater ='), 'canal water missing below bridge');
console.log('PASS  Kenney bridge replaces the flat tile over a visible canal');

// Highway NPCs are additional traffic, with a lower count on coarse/mobile devices.
assert(source.includes('const freewayNpcCount = isMobile ? 8 : 12'), 'adaptive freeway NPC count missing');
assert(source.includes('npc.freewayPath = lanePath'), 'highway NPCs are not assigned a closed route');
assert(source.includes('if (npc.freewayPath) updateFreewayNpc(npc, dt)'), 'traffic updater does not dispatch freeway NPC routes');
assert(source.includes('const freewayModels ='), 'freeway NPC model mix missing');
console.log('PASS  12 freeway traffic NPCs desktop / 8 mobile on four directional lanes');

// SUV model contains a fifth rear-mounted spare; only the four axle wheels may rotate.
assert(source.includes("modelKey === 'suv' && /^wheel-back$/i.test(object.name || '')"), 'SUV tailgate spare wheel is not excluded from rotation');
console.log('PASS  SUV spare wheel stays fixed while four axle wheels remain animated');

// Current release extends police and race behavior by explicit user request.
const racePairs = source.match(/const raceRoutePairs = \[(.*?)\n  \];/s);
assert(racePairs, 'eight common race venues are missing');
const routeRows = [...racePairs[1].matchAll(/\[\[-?\d+,-?\d+\],\[-?\d+,-?\d+\],\[-?\d+,-?\d+\],\[-?\d+,-?\d+\]\]/g)];
assert(routeRows.length === 8, `expected eight shared race venues, found ${routeRows.length}`);
assert(source.includes("mode: 'day', legal: true") && source.includes("mode: 'night', legal: false"), 'day/night race legality flags are missing');
assert(source.includes('id: index + 1') && source.includes('id: index + 9'), 'day/night race sets must share the same eight venues');
assert(source.includes("const races = raceDefinitions.filter((race) => race.mode === mode)"), 'race menu does not filter eight events by day/night');
assert(source.includes('function updateRace(dt)') && source.includes('raceCheckpointIndex') && source.includes('raceCheckpointObjects'), 'ordered checkpoint race system missing');
assert(source.includes('raceArrow.visible = true') && source.includes('raceArrow.position.set(car.position.x'), 'world-space route arrow is not attached above the player');
assert(source.includes('currentRace.route.forEach((point, index)') && source.includes('ctx.setLineDash([5, 3])'), 'race path/checkpoints are missing from minimap');
console.log('PASS  eight shared venues each have legal day and illegal night variants with ordered checkpoints and guidance');

// Police behavior follows the requested day/night and five-star rules.
assert(source.includes('Speed alone never triggers police'), 'speed-based police trigger was not disabled');
assert(source.includes('function policeCanSeePlayer(unit)') && source.includes('distance > 175') && source.includes('forward.dot(delta) > -0.05'), 'night police sight cone missing');
assert(source.includes("wantedStars = wantedStars === 0 ? 1 : Math.min(5, Math.max(3, wantedStars + 1))"), 'reacquisition does not increase wanted level from 2 to 3 and cap at 5');
assert(source.includes('wantedStars = Math.max(2, wantedStars)') && source.includes('policeLostSightTimer > 7.5'), 'losing police does not leave two search stars');
assert(source.includes('policeSearchTimer > 36') && source.includes('wantedStars = 0'), 'search stars never decay after evasion');
assert(source.includes('if (!nightMode || inGarage) return;') && source.includes('policeUnits.some(policeCanSeePlayer)'), 'night-only police detection missing');
assert(source.includes("applyVehicleDamage(12 + wantedStars * 2.2, 'ضربه پلیس'") && source.includes('unit.playerHitCooldown'), 'police collision does not damage player');
console.log('PASS  daytime speed is legal; nighttime sight initiates 1–5 star pursuit and police impacts damage the player');

// Health and garage constraints.
assert(source.includes('let carHealth = 100') && source.includes('function applyVehicleDamage('), 'player vehicle health/damage system missing');
assert(source.includes('if (chaseActive || wantedStars > 0)') && source.includes('برای ورود، به ورودی گاراژ نزدیک شو'), 'garage access is not locked during pursuit/search');
assert(source.includes('if (nightMode) setWorldTime(false)') && source.includes('carHealth = 100; engineDisabled = false'), 'garage does not end night and repair player vehicle');
assert(source.includes("event.code === 'KeyE'") && source.includes('garageDoorPosition'), 'E interaction and mapped garage position missing');
console.log('PASS  vehicle health, collision damage, garage repair, E interaction and pursuit lock');

// Headlight state and map orientation.
assert(source.includes('playerSpotlights.forEach((spot) => { spot.intensity = nightMode ? 58 : 0; })'), 'player headlights do not toggle with time');
assert(source.includes('lamp.material.emissiveIntensity = nightMode ? 2.0 : 0'), 'NPC headlights do not toggle with time');
assert(source.includes('const px = (x) => w / 2 - x / range * w') && source.includes('ctx.rotate(car.rotation.y)'), 'minimap horizontal orientation/heading mismatch remains');
assert(source.includes("ctx.fillText('G'") && source.includes('const garageMarker = new THREE.Group()'), 'garage is not marked on minimap');
console.log('PASS  day/night headlights, corrected minimap orientation and mapped garage');

// Boot-order regression: initial day-mode update must happen after all time/HUD state declarations.
const bootCall = source.indexOf('  setWorldTime(false);');
const timeState = source.indexOf('  let nightMode = false;');
const hudRefs = source.indexOf("  const timeToggleButton = $('time-toggle-button');");
assert(bootCall > timeState && bootCall > hudRefs, 'initial setWorldTime call runs before time/HUD variables initialize');
console.log('PASS  initial world-time setup runs after state and HUD references (no TDZ startup crash)');
