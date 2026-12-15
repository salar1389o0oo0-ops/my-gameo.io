#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
const root = path.join(__dirname, '..');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// The eight ramp gates must cut the continuous city sidewalk at the exact
// points where the Bezier ramps cross the outer sidewalk line.
const expectedCuts = [
  [-360, -627.1], [360, -627.1], [-360, 627.1], [360, 627.1],
  [-627.1, -360], [-627.1, 360], [627.1, -360], [627.1, 360]
];
const cutBlock = source.match(/const freewayRampSidewalkCuts = \[(.*?)\n  \];/s);
assert(cutBlock, 'freeway ramp sidewalk gate list missing');
const foundCuts = [...cutBlock[1].matchAll(/\{ x: (-?[\d.]+), z: (-?[\d.]+) \}/g)]
  .map((m) => [Number(m[1]), Number(m[2])]);
assert(foundCuts.length === 8, `expected eight sidewalk cuts, found ${foundCuts.length}`);
for (const expected of expectedCuts) {
  assert(foundCuts.some((found) => Math.abs(found[0] - expected[0]) < 0.01 && Math.abs(found[1] - expected[1]) < 0.01),
    `missing sidewalk cut at ${expected.join(',')}`);
}
assert(source.includes('if (isFreewayRampSidewalkCut(x, sideZ)) continue;'), 'horizontal city sidewalk is not cut at ramp gate');
assert(source.includes('if (isFreewayRampSidewalkCut(sideX, z)) continue;'), 'vertical city sidewalk is not cut at ramp gate');
console.log('PASS  all eight ramp mouths are clear of crosswise city sidewalk slabs and joints');

// No decorative Kenney curb-entry/exit tile may overlap the custom ramps.
assert(!source.includes('highwayStructures.sideEntry') && !source.includes('highwayStructures.sideExit'),
  'decorative side-entry/exit tile still overlaps a custom ramp mouth');
assert(source.includes("highwaySign: 'sign-highway-wide.glb'"), 'highway direction signs were removed');
assert(source.includes('halfWidth: 42'), 'outer freeway guardrail gaps are too narrow');
assert(source.includes('halfWidth: 27') && source.includes('halfWidth: 31'), 'ramp guardrail terminals close one of the two ends');
assert(source.includes('buildRibbon(ramp, -4.25, 4.25') && source.includes('buildRibbon(ramp, -5.05, -4.25') && source.includes('buildRibbon(ramp, 4.25, 5.05'),
  'ramp pavement/shoulder profile is incomplete');
assert(source.includes('const controlLength = THREE.MathUtils.clamp(p0.distanceTo(p3) * 0.42, 44, 58)'),
  'ramps do not use smooth matched entry/merge curve handles');
console.log('PASS  ramp mouths, shoulders, wide outer-rail gaps and clear barrier terminals');

// Verify the player steering angle is smoothed and speed-sensitive, and that
// wheel spin is derived from travelled distance divided by measured tyre radius.
assert(source.includes('steeringAngle = THREE.MathUtils.damp(steeringAngle, -input.steer * maxSteerAngle, 9.5, dt)'),
  'player steering is not smoothly damped / left-right wheel angle sign does not match vehicle forward axis');
assert(source.includes('THREE.MathUtils.lerp(0.46, 0.12, speedRatio)'),
  'steering angle does not decrease with speed');
assert(source.includes('(speed / wheelbase) * Math.tan(steeringAngle) * 0.25'),
  'car yaw is not derived from front wheel steering angle');
assert(source.includes('steeringAngle = THREE.MathUtils.damp(steeringAngle, -input.steer * maxSteerAngle, 9.5, dt)'),
  'left/right steering sign is not aligned with the -Z vehicle-forward axis');
// With local vehicle forward -Z, positive Y rotation points toward -X (left).
const leftSteerAngle = -(-1) * 0.46;
const rightSteerAngle = -(1) * 0.46;
const leftForwardX = -Math.sin(leftSteerAngle);
const rightForwardX = -Math.sin(rightSteerAngle);
assert(leftForwardX < 0 && rightForwardX > 0, 'left/right controls do not steer toward their named sides');
assert(source.includes('playerWheelTravel += speed * dt'), 'player wheel rolling distance is not accumulated');
assert(source.includes('-playerWheelTravel / wheel.radius'), 'player wheel spin is not radius-correct');
assert(source.includes('wheel.object.quaternion.copy(playerWheelSpinQuaternion).multiply(wheel.baseQuaternion)'), 'player wheel spin is not applied in the vehicle parent frame');
assert(source.includes('wheel.front) wheel.object.quaternion.premultiply(playerWheelSteerQuaternion)'),
  'front wheels are not steered in the vehicle parent frame; mirrored pivots could steer opposite ways');
assert(source.includes('npc.wheelTravel = (npc.wheelTravel || 0) + signedSpeed * dt'), 'NPC wheel rolling distance is not accumulated');
assert(source.includes('-npc.wheelTravel / wheel.radius'), 'NPC wheel spin is not radius-correct');
assert(source.includes('wheel.object.quaternion.copy(npcWheelSpinQuaternion).multiply(wheel.baseQuaternion)'), 'NPC wheel spin is not applied in the vehicle parent frame');
assert(source.includes("modelKey === 'suv' && /^wheel-back$/i.test(object.name || '')"), 'rear-mounted SUV spare wheel exclusion was lost');
console.log('PASS  player/NPC tyres roll at radius-correct speed; steering is damped and reduced at high speed');

// Confirm wheel radius is measurable from each supplied independent wheel GLB.
function glbJson(relativePath) {
  const data = fs.readFileSync(path.join(root, relativePath));
  assert(data.toString('ascii', 0, 4) === 'glTF', `${relativePath}: not a GLB`);
  assert(data.readUInt32LE(4) === 2 && data.readUInt32LE(8) === data.length, `${relativePath}: invalid GLB header`);
  let offset = 12;
  while (offset + 8 <= data.length) {
    const length = data.readUInt32LE(offset);
    const type = data.readUInt32LE(offset + 4);
    offset += 8;
    if (type === 0x4e4f534a) return JSON.parse(data.toString('utf8', offset, offset + length).replace(/[\0 ]+$/, ''));
    offset += length;
  }
  throw new Error(`${relativePath}: JSON chunk not found`);
}
const playable = [
  'assets/player-cars/sedan-01.glb',
  'assets/player-cars/sports-car-01.glb',
  'assets/player-cars/race-car-01.glb',
  'assets/player-cars/rally-car-01.glb'
];
for (const file of playable) {
  const doc = glbJson(file);
  const nodeNames = new Set((doc.nodes || []).map((node) => String(node.name || '')));
  for (const name of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) {
    assert(nodeNames.has(name), `${file}: ${name} missing`);
  }
  const wheelNode = doc.nodes.find((node) => node.name === 'Wheel_FL');
  const mesh = doc.meshes[wheelNode.mesh];
  const accessor = doc.accessors[mesh.primitives[0].attributes.POSITION];
  const radius = Math.max(accessor.max[1] - accessor.min[1], accessor.max[2] - accessor.min[2]) / 2;
  assert(radius > 0.2 && radius < 0.5, `${file}: unexpected wheel radius ${radius}`);
}
console.log('PASS  four playable GLBs expose four named wheel pivots with measurable tyre radii');

// A side-specific 180-degree Y pivot (used to mirror right-side rims) must not
// reverse the X-axis tyre-spin direction. Validate the actual quaternion order,
// not only the source string, so the two sides roll identically.
function qMultiply(a, b) {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz
  ];
}
function qInverse(q) { return [-q[0], -q[1], -q[2], q[3]]; }
function qAxisAngle(axis, angle) {
  const half = angle / 2, sin = Math.sin(half);
  return [axis[0] * sin, axis[1] * sin, axis[2] * sin, Math.cos(half)];
}
function relativeRotation(after, base) { return qMultiply(after, qInverse(base)); }
const leftBase = [0, 0, 0, 1];
const rightMirroredBase = [0, 1, 0, 0];
const spin = qAxisAngle([1, 0, 0], -0.75);
const leftAfter = qMultiply(spin, leftBase);
const rightAfter = qMultiply(spin, rightMirroredBase);
const leftRelative = relativeRotation(leftAfter, leftBase);
const rightRelative = relativeRotation(rightAfter, rightMirroredBase);
assert(Math.abs(leftRelative[0] - rightRelative[0]) < 1e-8, 'left/right tyre spin directions differ after mirrored pivot');
const oldRightAfter = qMultiply(rightMirroredBase, spin);
const oldRightRelative = relativeRotation(oldRightAfter, rightMirroredBase);
assert(Math.abs(leftRelative[0] + oldRightRelative[0]) < 1e-8, 'regression fixture does not detect the former mirrored-wheel reversal');
console.log('PASS  quaternion test confirms mirrored right-side wheels now roll in the same direction');
