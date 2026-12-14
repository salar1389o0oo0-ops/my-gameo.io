#!/usr/bin/env node
'use strict';

// A lightweight DOM/canvas harness for the offline driving fallback.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'offline-fallback.js'), 'utf8');

function makeContext() {
  const noop = () => {};
  return new Proxy({
    setTransform: noop, fillRect: noop, clearRect: noop, save: noop, restore: noop,
    translate: noop, rotate: noop, scale: noop, beginPath: noop, moveTo: noop,
    lineTo: noop, quadraticCurveTo: noop, closePath: noop, fill: noop, stroke: noop,
    arc: noop, ellipse: noop, setLineDash: noop
  }, { get(target, key) { return key in target ? target[key] : noop; }, set(target, key, value) { target[key] = value; return true; } });
}

class FakeElement {
  constructor(id = '') {
    this.id = id; this.style = {}; this.dataset = {}; this.attributes = {};
    this.textContent = ''; this.innerHTML = ''; this.className = '';
    this.children = []; this.listeners = {}; this.parent = null;
    this.classList = {
      values: new Set(),
      add: (...xs) => xs.forEach((x) => this.classList.values.add(x)),
      remove: (...xs) => xs.forEach((x) => this.classList.values.delete(x)),
      toggle: (x, force) => {
        const should = force === undefined ? !this.classList.values.has(x) : Boolean(force);
        if (should) this.classList.values.add(x); else this.classList.values.delete(x);
        return should;
      },
      contains: (x) => this.classList.values.has(x)
    };
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatch(type, event = {}) { for (const fn of this.listeners[type] || []) fn({ preventDefault() {}, ...event }); }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  getContext() { return makeContext(); }
  cloneNode() { const clone = new FakeElement(this.id); clone.innerHTML = this.innerHTML; clone.textContent = this.textContent; clone.className = this.className; clone.classList.values = new Set(this.classList.values); return clone; }
  replaceWith(node) { node.parent = this.parent; if (this.parent?.children) { const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children[i] = node; } if (this.id) elements[this.id] = node; }
  insertAdjacentElement(_where, node) { node.parent = this; this.children.push(node); }
  insertBefore(node, _before) { node.parent = this; this.children.unshift(node); return node; }
  querySelector(selector) { return this.nested?.[selector] || null; }
}

const elements = {};
const ids = [
  'game-shell','game-canvas','loading','loading-copy','error-message','error-details',
  'start-screen','pause-screen','hud','touch-controls','start-button','pause-button',
  'resume-button','restart-button','camera-button','speed-value','minimap','toast',
  'vehicle-name'
];
ids.forEach((id) => { elements[id] = new FakeElement(id); });
for (const id of ['start-screen','pause-screen','hud','touch-controls','error-message']) elements[id].classList.add(id === 'start-screen' ? 'visible' : 'hidden');
const start = elements['start-screen'];
start.nested = {
  '.start-description': new FakeElement(), '.start-lead': new FakeElement(),
  '.eyebrow': new FakeElement(), '.start-footnote': new FakeElement(), '.phase-strip': new FakeElement()
};
const status = new FakeElement();
const document = {
  hidden: false,
  title: '',
  getElementById(id) { return elements[id] || null; },
  createElement(tag) { return new FakeElement(tag); },
  querySelector(selector) { return selector === '.status-pill' ? status : null; },
  querySelectorAll(selector) {
    if (selector === '#touch-controls [data-control]') return ['left','right','forward','brake'].map((name) => { const e = new FakeElement(); e.attributes['data-control'] = name; return e; });
    return [];
  },
  addEventListener() {}
};
const windowListeners = {};
let rafCallback = null;
const window = {
  innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
  matchMedia: () => ({ matches: false }),
  addEventListener(type, fn) { (windowListeners[type] ||= []).push(fn); },
  location: { reload() {} }
};
const context = vm.createContext({
  window, document, console, performance: { now: () => 100 },
  requestAnimationFrame(fn) { rafCallback = fn; return 1; },
  setTimeout, clearTimeout, Math
});
vm.runInContext(source, context, { filename: 'offline-fallback.js' });

function assert(condition, message) { if (!condition) throw new Error(message); }
assert(window.__CITY_DRIVE_LITE_ACTIVE === true, 'Lite mode was not marked active');
assert(window.CITY_DRIVE_MODE === 'lite-2d', 'Lite mode identifier missing');
assert(elements['loading'].classList.contains('done'), 'Loading overlay was not closed');
assert(elements['error-message'].classList.contains('hidden'), 'Fatal error overlay should be hidden in Lite mode');
assert(elements['offline-canvas'] === undefined, 'Canvas is dynamically inserted into shell, not id map');

// Start driving and verify keyboard input changes the speed meter.
elements['start-button'].dispatch('click');
assert(!elements['start-screen'].classList.contains('visible'), 'Start screen did not close');
assert(!elements['hud'].classList.contains('hidden'), 'HUD did not open');
for (const fn of windowListeners.keydown || []) fn({ code: 'KeyW', repeat: false, preventDefault() {} });
for (let time = 116; time <= 500; time += 16) rafCallback?.(time);
const speed = Number(elements['speed-value'].textContent);
assert(speed > 0, 'W key did not increase speed');
elements['pause-button'].dispatch('click');
assert(elements['pause-screen'].classList.contains('visible'), 'Pause overlay did not appear');
console.log('PASS  Lite mode initializes without network or Three.js');
console.log('PASS  start screen, HUD, keyboard acceleration and pause controls work');
