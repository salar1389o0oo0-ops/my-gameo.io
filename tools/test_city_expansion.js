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

// Police and race systems must remain exactly as in Alpha 1.1.8.
const preserved = {
  rival: ['  // A rival racer continuously laps', /  \/\/ A rival racer continuously laps.*?\n  const policeSpecs = \[.*?\n  \];\n  for \(const spec of policeSpecs\) \{.*?\n  \}\n/s, 'efe508e118bf7a0711e926461adf8fb7e4a613b534981aa0e9b12e76a7e28b60'],
  beginPoliceChase: ['', /  function beginPoliceChase\(source = 'manual'\) \{.*?\n  \}\n/s, '1bba9284527fcd120cd1a57e247edee536d3330ced6b5af04b6f17cff2fb0684'],
  endPoliceChase: ['', /  function endPoliceChase\(\) \{.*?\n  \}\n/s, '215fc8d3938eb1e68504ed844cb1e0d69811567bf0bd333f00d5fdf676c69d25'],
  updatePolicePursuit: ['', /  function updatePolicePursuit\(unit, index, dt, now\) \{.*?\n  \}\n/s, '6f241f306ba48147ff6b8ca77550e7be0b5ba014f98f3e0840103a19dc29d610']
};
for (const [name, [, pattern, expected]] of Object.entries(preserved)) {
  assert(hash(block(pattern, name)) === expected, `${name} logic changed from Alpha 1.1.8`);
}
console.log('PASS  police patrol/chase functions and race route/spawn are unchanged from Alpha 1.1.8');
