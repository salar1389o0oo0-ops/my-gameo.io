#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(root, 'game.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function readGlb(relativePath) {
  const data = fs.readFileSync(path.join(root, relativePath));
  if (data.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${relativePath}: invalid GLB header`);
  const version = data.readUInt32LE(4);
  const totalLength = data.readUInt32LE(8);
  if (version !== 2 || totalLength !== data.length) throw new Error(`${relativePath}: invalid GLB version/length`);
  let offset = 12;
  while (offset + 8 <= data.length) {
    const chunkLength = data.readUInt32LE(offset);
    const chunkType = data.readUInt32LE(offset + 4);
    offset += 8;
    const end = offset + chunkLength;
    if (end > data.length) throw new Error(`${relativePath}: truncated GLB chunk`);
    if (chunkType === 0x4e4f534a) return JSON.parse(data.toString('utf8', offset, end).replace(/[\0 ]+$/, ''));
    offset = end;
  }
  throw new Error(`${relativePath}: GLB JSON chunk missing`);
}

const playable = [
  ['compact', 'assets/2000s-sport-compact-car.glb', false],
  ['sedan', 'assets/player-cars/sedan-01.glb', true],
  ['sports', 'assets/player-cars/sports-car-01.glb', true],
  ['race', 'assets/player-cars/race-car-01.glb', true],
  ['rally', 'assets/player-cars/rally-car-01.glb', true]
];
const manifest = js.match(/const playerVehicleSpecs = \{([\s\S]*?)\n  \};/);
if (!manifest) throw new Error('playerVehicleSpecs is missing');
for (const [key, file, hasIndependentWheels] of playable) {
  if (!new RegExp(`^\\s*${key}:`, 'm').test(manifest[1])) throw new Error(`${key} is missing from player garage`);
  if (!fs.existsSync(path.join(root, file))) throw new Error(`${file} is missing`);
  const document = readGlb(file);
  const nodeNames = new Set((document.nodes || []).map((node) => String(node.name || '')));
  if (hasIndependentWheels) {
    for (const wheel of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) {
      if (!nodeNames.has(wheel)) throw new Error(`${file} is missing independent wheel node ${wheel}`);
    }
  }
  console.log(`PASS  ${key}: GLB valid${hasIndependentWheels ? ', four independent wheel pivots present' : ', original 2000s coupe retained as supplied'}`);
}

const bus = readGlb('assets/player-cars/city-bus-01.glb');
const busNodes = new Set((bus.nodes || []).map((node) => String(node.name || '')));
for (const wheel of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) {
  if (!busNodes.has(wheel)) throw new Error(`NPC bus is missing wheel node ${wheel}`);
}
if (!js.includes("bus: { file: 'city-bus-01.glb'")) throw new Error('bus is not in the NPC model manifest');
if (/data-vehicle\s*=\s*["']bus["']/.test(html)) throw new Error('bus is incorrectly selectable by the player');
console.log('PASS  bus: valid GLB, four wheels, NPC manifest only, excluded from player selector');

const pickerCount = [...html.matchAll(/data-vehicle=/g)].length;
if (pickerCount !== 5) throw new Error(`expected five selectable player vehicles, found ${pickerCount}`);
if (!js.includes('const showroomStage = new THREE.Group()') || !js.includes('car.rotation.y += dt * 0.24')) {
  throw new Error('rotating vehicle showroom is missing');
}
if (!js.includes('scene.add(car)') || !js.includes("car.name = 'player-vehicle-root'")) {
  throw new Error('player vehicle root is not added to the rendered scene; cars would remain invisible');
}
if (!js.includes('vehicleModel.visible = true') || !js.includes('car.visible = true')) {
  throw new Error('selected vehicle visibility is not enforced');
}
if (!js.includes('wheel.object.quaternion.copy(playerWheelSpinQuaternion).multiply(wheel.baseQuaternion)') || !js.includes('baseQuaternion: object.quaternion.clone()') || !js.includes('radius: THREE.MathUtils.clamp(wheelRadius')) {
  throw new Error('radius-based quaternion wheel rolling is not wired');
}
if (!js.includes('wheel.front) wheel.object.quaternion.premultiply(playerWheelSteerQuaternion)')) {
  throw new Error('front player wheels do not use smoothed steering');
}
console.log('PASS  5-car rotating player showroom, animated wheels and front-wheel steering are wired');
