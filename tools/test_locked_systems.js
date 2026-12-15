#!/usr/bin/env node
'use strict';
// Regression suite for the explicitly requested day/night police and race design.
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
function assert(value, message) { if (!value) throw new Error(message); }
function between(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, `missing section ${start}`);
  return source.slice(a, b);
}
const time = between('  function setWorldTime(night) {', '  function formatRaceTime');
assert(time.includes('hemi.intensity = nightMode ? 0.34 : 1.22'), 'day/night ambient light contrast missing');
assert(time.includes('playerSpotlights.forEach') && time.includes('nightMode ? 58 : 0'), 'player headlights not synchronized with night mode');
assert(time.includes('cityNightLights.forEach') && time.includes('lamp.intensity = nightMode ? 11 : 0'), 'city street lamps not synchronized with day/night');
assert(time.includes('frontLamps') && time.includes('rearLamps'), 'NPC vehicle lights not synchronized with day/night');
console.log('PASS  day/night lighting and player/NPC headlamps');

const wanted = between('  function policeCanSeePlayer(unit) {', '  function setNightModeFromButton');
assert(wanted.includes('distance > 175'), 'police detection range missing');
assert(wanted.includes('forward.dot(delta) > -0.05'), 'police front-facing sight cone missing');
assert(wanted.includes('wantedStars === 0 ? 1'), 'first sighting must produce one star');
assert(wanted.includes('Math.max(3, wantedStars + 1)'), 'reacquisition must increase from two to three stars');
assert(wanted.includes('policeLostSightTimer > 7.5') && wanted.includes('Math.max(2, wantedStars)'), 'escape must leave two search stars');
assert(wanted.includes('Math.min(5,'), 'wanted level must cap at five stars');
assert(wanted.includes('policeSearchTimer > 36'), 'search mode must eventually clear');
assert(wanted.includes('if (!nightMode || inGarage) return;'), 'police sight detection must be night-only');
console.log('PASS  1–5 star night-only sight/search/reacquisition state transitions');
let simulatedStars = 0;
simulatedStars = simulatedStars === 0 ? 1 : Math.min(5, Math.max(3, simulatedStars + 1));
if (simulatedStars !== 1) throw new Error('first police sighting should set one star');
simulatedStars = Math.max(2, simulatedStars);
if (simulatedStars !== 2) throw new Error('losing police should leave two search stars');
for (const expected of [3, 4, 5, 5]) {
  simulatedStars = Math.min(5, Math.max(3, simulatedStars + 1));
  if (simulatedStars !== expected) throw new Error(`reacquisition star level mismatch; expected ${expected}, got ${simulatedStars}`);
  simulatedStars = Math.max(2, simulatedStars);
}
console.log('PASS  simulated wanted progression: 1 -> 2 search -> 3 -> 4 -> 5 (cap)');

const traffic = between('  function updateNpcTraffic(dt, now) {', '  function updateCamera(dt)');
assert(traffic.includes('Speed alone never triggers police'), 'daytime speeding still triggers police');
assert(source.includes('function requestPoliceControl()') && source.includes('if (!nightMode)') && source.includes('در روز پلیس فقط گشت می‌زند'), 'daytime manual pursuit control is not gated');
assert(!traffic.includes("beginPoliceChase('speed')"), 'speed threshold still starts a police chase');
assert(traffic.includes('if (chaseActive)') && traffic.includes('policeUnits.forEach((unit) => updateLaneTraffic(unit, dt))'), 'police patrol must stay present when not chasing');
console.log('PASS  police patrols in day/night but speed alone does not start pursuit');

const races = between('  const raceRoutePairs = [', '  const raceMarkerGroup');
assert((races.match(/\[\[-?\d+,-?\d+\],\[-?\d+,-?\d+\],\[-?\d+,-?\d+\],\[-?\d+,-?\d+\]\]/g) || []).length === 8, 'expected exactly eight shared race venues');
assert(races.includes("mode: 'day', legal: true") && races.includes("mode: 'night', legal: false"), 'day/night legal flags missing');
assert(races.includes('id: index + 1') && races.includes('id: index + 9'), 'expected eight day IDs and eight night IDs');
const raceRun = between('  function startRace(id) {', '  function policeCanSeePlayer');
assert(raceRun.includes('raceCheckpointIndex = 1') && raceRun.includes('raceCheckpointObjects'), 'ordered checkpoints missing');
assert(raceRun.includes('raceArrow.visible = true'), 'race guidance arrow missing');
assert(raceRun.includes('distance < 22'), 'checkpoint radius validation missing');
console.log('PASS  8 legal day races + 8 illegal night races at identical venues with route arrow and checkpoints');

const garage = between('  function interactWithGarage() {', '  function updateGaragePrompt');
assert(garage.includes('if (chaseActive || wantedStars > 0)'), 'garage may be entered during police pursuit/search');
assert(garage.includes('carHealth = 100; engineDisabled = false'), 'garage does not repair car');
assert(garage.includes('if (nightMode) setWorldTime(false)'), 'night cannot finish at garage');
assert(html.includes('id="garage-prompt"') && html.includes('id="minimap"'), 'garage/minimap UI missing');
console.log('PASS  garage interaction, wanted lockout, repair and night-to-day transition');

const damage = between('  function applyVehicleDamage(', "  $('vehicle-name')");
assert(damage.includes('carHealth = Math.max(0, carHealth - actual)'), 'vehicle health does not decrease');
assert(damage.includes('engineDisabled = true'), 'zero health does not disable engine');
assert(source.includes("applyVehicleDamage(12 + wantedStars * 2.2, 'ضربه پلیس'"), 'police collision damage missing');
assert(source.includes('const ramGap = 4.2 + index * 0.35') && source.includes('const ramSide = index === 0 ? -1.35 : 1.35'), 'police cars do not close to the rear quarter to ram the player');
assert(source.includes("applyVehicleDamage(THREE.MathUtils.clamp((impactSpeed - 1.5) * 0.48"), 'wall/barrier damage missing');
assert(source.includes("applyVehicleDamage(THREE.MathUtils.clamp((impactSpeed - 3) * 0.28"), 'traffic collision damage missing');
console.log('PASS  player health is reduced by police, traffic, walls and barriers');

const map = between('  function drawMinimap() {', '  function resize()');
assert(map.includes('const px = (x) => w / 2 - x / range * w'), 'map left/right transform is not corrected');
assert(map.includes('currentRace.route.forEach') && map.includes("ctx.setLineDash([5, 3])"), 'race route missing from minimap');
assert(map.includes("ctx.fillText('G'"), 'garage icon missing from minimap');
console.log('PASS  minimap left/right, race route/checkpoints and garage marker');

const call = source.indexOf('  setWorldTime(false);');
assert(call > source.indexOf('  let nightMode = false;'), 'initial day mode called before nightMode declaration');
assert(call > source.indexOf("  const timeToggleButton = $('time-toggle-button');"), 'initial day mode called before HUD references');
console.log('PASS  initialization order avoids temporal-dead-zone startup errors');
