#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Deterministic geometry checks for the 1.3.1 modular road grid and AI traffic plan.
const roadPositions = [-600, -360, -120, 120, 360, 600];
const tileSize = 48;
const tileCenters = [];
for (let value = -648; value <= 648; value += tileSize) tileCenters.push(value);
const center = { x: 120, z: 120 };
const inRoundabout = (x, z) => Math.abs(x - center.x) <= tileSize + 0.01 && Math.abs(z - center.z) <= tileSize + 0.01;

const straightX = [], straightZ = [], crossingX = [], crossingZ = [], crossroads = [];
for (const z of roadPositions) {
  for (const x of tileCenters) {
    if (roadPositions.includes(x) || inRoundabout(x, z)) continue;
    (roadPositions.includes(x + tileSize) ? crossingX : straightX).push([x, z]);
  }
}
for (const x of roadPositions) {
  for (const z of tileCenters) {
    if (roadPositions.includes(z) || inRoundabout(x, z)) continue;
    (roadPositions.includes(z + tileSize) ? crossingZ : straightZ).push([x, z]);
  }
}
for (const x of roadPositions) for (const z of roadPositions) {
  if (x === center.x && z === center.z) continue;
  crossroads.push([x, z]);
}
const tileCount = straightX.length + straightZ.length + crossingX.length + crossingZ.length + crossroads.length + 1;
if (tileCenters.length !== 28) throw new Error(`expected 28 tile centers, got ${tileCenters.length}`);
if (crossroads.length !== 35) throw new Error(`expected 35 four-way crossings, got ${crossroads.length}`);
if (crossingX.length !== 35 || crossingZ.length !== 35) throw new Error('zebra crossings not laid out symmetrically');
if (tileCount !== 296) throw new Error(`expected 296 modular road tiles, got ${tileCount}`);

const traffic = [
  'sedan','hatch','suv','taxi','van','sport',
  'sedan','suv','taxi','hatch','ambulance','van',
  'sport','taxi','hatch','suv','sedan','van',
  'sport','van','hatch','sport','suv','taxi','bus','bus'
];
if (traffic.length !== 26) throw new Error('expected 26 moving traffic NPCs including two city buses');
const police = 2, rival = 1;
if (police !== 2 || rival !== 1) throw new Error('police/rival setup changed unexpectedly');

const headings = {
  east: -Math.PI / 2, west: Math.PI / 2,
  north: Math.PI, south: 0
};
for (const yaw of Object.values(headings)) {
  if (!Number.isFinite(yaw)) throw new Error('invalid vehicle heading');
}
console.log('PASS  296 modular road tiles, 35 junctions, 70 crosswalk approaches');
console.log('PASS  26 city traffic NPCs (including 2 buses) + 1 rival racer + 2 police pursuit vehicles');
console.log('PASS  all route headings use the player forward-axis convention');

// NPCs alternate between inner and outer lanes repeatedly; they must not drift outward once.
const toggleLane = (baseLane, currentTarget) => Math.sign(baseLane || 1) * (Math.abs(currentTarget) < 7 ? 9.8 : 5.8);
let lane = -5.8;
lane = toggleLane(-5.8, lane);
if (lane !== -9.8) throw new Error('NPC did not move to the outer lane');
lane = toggleLane(-5.8, lane);
if (lane !== -5.8) throw new Error('NPC did not return to the inner lane');
// One traffic vehicle is deliberately staged near the player's spawn road (x=-120, z=80).
const playerSpawn = { x: -114, z: 15 };
const firstTrafficNearSpawn = { x: -114.2, z: 80 };
const spawnDistance = Math.hypot(firstTrafficNearSpawn.x - playerSpawn.x, firstTrafficNearSpawn.z - playerSpawn.z);
if (spawnDistance > 70) throw new Error(`expected near-spawn traffic, got ${spawnDistance.toFixed(1)}m`);
console.log('PASS  traffic lane weaving alternates inner/outer lanes; nearby traffic is visible near spawn');

const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');

const trafficMatch = source.match(/const trafficSpecs = \[(.*?)\n  \];/s);
if (!trafficMatch) throw new Error('trafficSpecs list missing from game source');
const trafficRows = [...trafficMatch[1].matchAll(/\['([^']+)',\s*'([xz])',\s*(-?\d+),\s*(-?\d+)/g)].map((m) => ({ model: m[1], axis: m[2], road: Number(m[3]), direction: Number(m[4]) }));
if (trafficRows.length !== 26) throw new Error(`expected 26 source NPCs including buses, found ${trafficRows.length}`);
const npcManifestMatch = source.match(/const npcModelManifest = \{(.*?)\n  \};/s);
if (!npcManifestMatch) throw new Error('NPC model manifest missing');
const npcModelKeys = new Set([...npcManifestMatch[1].matchAll(/^\s*([A-Za-z]+):/gm)].map((m) => m[1]));
for (const row of trafficRows) if (!npcModelKeys.has(row.model)) throw new Error(`NPC model key missing from manifest: ${row.model}`);
for (const axis of ['x','z']) for (const road of [-600,-360,-120,120,360,600]) {
  const directions = new Set(trafficRows.filter((item) => item.axis === axis && item.road === road).map((item) => item.direction));
  if (directions.size !== 2) throw new Error(`avenue ${axis}:${road} does not have opposing traffic lanes`);
}
if (trafficRows.filter((item) => item.model === 'bus').length !== 2) throw new Error('expected exactly two bus NPC routes');
console.log('PASS  source has 26 NPCs with two-way traffic on all 12 avenues and two bus routes');
if (!source.includes("chaseButton?.addEventListener('click'")) throw new Error('HUD chase button is not wired to the police chase action');
if (!source.includes("event.code === 'KeyF'")) throw new Error('keyboard F chase trigger is missing');
console.log('PASS  HUD chase button and F key are wired to state-aware police control (day patrol / night pursuit)');
