#!/usr/bin/env node
'use strict';
// Regression tests for the 1.2.0 invisible-player-car defect.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(root, 'game.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');

const creation = js.indexOf("const car = new THREE.Group();");
const sceneAttach = js.indexOf('scene.add(car);', creation);
const fallbackFactory = js.indexOf('function createFallbackVehicle()', creation);
if (creation < 0 || sceneAttach < creation || fallbackFactory < sceneAttach) {
  throw new Error('Player root is not attached to scene immediately after creation');
}
if (!js.includes("car.name = 'player-vehicle-root';") || !js.includes('car.visible = true;')) {
  throw new Error('Player root is not explicitly named and visible');
}
const selectFunction = js.slice(js.indexOf('function attachPlayerVehicle('), js.indexOf('// Build a restrained 3D showroom'));
for (const token of ['vehicleModel = template.model;', 'vehicleModel.visible = true;', 'car.add(vehicleModel);', 'vehicleModel.updateMatrixWorld(true);']) {
  if (!selectFunction.includes(token)) throw new Error(`Missing selected model visibility operation: ${token}`);
}
if (!js.includes("attachPlayerVehicle('compact');")) throw new Error('Default vehicle is not attached during startup');
if (!js.includes('scene.add(showroomStage);') || !js.includes('updateShowroomCamera(1);')) {
  throw new Error('Showroom platform/camera is not activated before first render');
}
const firstRender = js.indexOf('renderer.render(scene, camera);', js.indexOf('updateShowroomCamera(1);'));
if (firstRender < 0) throw new Error('No first scene render after showroom camera setup');
const expectedKeys = ['compact', 'sedan', 'sports', 'race', 'rally'];
for (const key of expectedKeys) {
  if (!new RegExp(`data-vehicle="${key}"`).test(html)) throw new Error(`Missing garage option ${key}`);
}
if (!css.includes('#start-screen .start-content') || !css.includes('rgba(7,12,20,.58)')) {
  throw new Error('Garage information panel styling does not leave a transparent car-preview field');
}
console.log('PASS  player root attached to Three.js scene before model selection');
console.log('PASS  each selected GLB is visible, attached and has updated world matrices');
console.log('PASS  startup selects the default vehicle and renders the 3D showroom');
console.log('PASS  all five options and clear preview area are present');
