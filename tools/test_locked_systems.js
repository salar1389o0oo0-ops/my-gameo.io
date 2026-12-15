#!/usr/bin/env node
'use strict';
// Regression lock: police pursuit and race/traffic behavior must remain identical.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`Missing protected function ${name}`);
  const opening = source.indexOf('{', start);
  let depth = 0, mode = 'code', quote = '';
  for (let i = opening; i < source.length; i++) {
    const c = source[i], next = source[i + 1];
    if (mode === 'code') {
      if (c === '/' && next === '/') { mode = 'line'; i++; continue; }
      if (c === '/' && next === '*') { mode = 'block'; i++; continue; }
      if (c === '"' || c === "'" || c === '`') { mode = 'string'; quote = c; continue; }
      if (c === '{') depth++;
      if (c === '}' && --depth === 0) return source.slice(start, i + 1);
    } else if (mode === 'line') {
      if (c === '\n') mode = 'code';
    } else if (mode === 'block') {
      if (c === '*' && next === '/') { mode = 'code'; i++; }
    } else if (mode === 'string') {
      if (c === '\\') { i++; continue; }
      if (c === quote) mode = 'code';
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

function extractConst(name, nextMarker) {
  const start = source.indexOf(`const ${name} = `);
  const end = source.indexOf(nextMarker, start);
  if (start < 0 || end < 0) throw new Error(`Missing protected constant ${name}`);
  return source.slice(start, end).trimEnd();
}

const protectedBlocks = {
  beginPoliceChase: extractFunction('beginPoliceChase'),
  endPoliceChase: extractFunction('endPoliceChase'),
  updatePolicePursuit: extractFunction('updatePolicePursuit'),
  updateNpcTraffic: extractFunction('updateNpcTraffic'),
  rivalRoute: extractConst('rivalRoute', '  const policeSpecs'),
  policeSpecs: extractConst('policeSpecs', '  for (const spec of policeSpecs)')
};
const expected = {
  beginPoliceChase: '6e32d331e9dd3bc377df58db6dd26de236615e3e1862394c0eb3c08f8c56502f',
  endPoliceChase: '017a955458db20d7aaffd72d094bac82b2b4cc30502001e8cb5c15417501d1f2',
  updatePolicePursuit: 'd63750bd3f94bbfcbc913917f4cd3f2ccfdd0610e852266ca76b6935baf1de88',
  updateNpcTraffic: '7de1d14c9af9d6285b71f7f93cd6664226706e7eeb4cbecdc4f3e4fb3733a994',
  rivalRoute: '472b7720823d2e87150d68a1b480850258c31d724ca30c2c80ab924a728a80dc',
  policeSpecs: '04c1adab529a2b2b95e262972ca077b514d50447cbae358be6f33e3f7d70d799'
};
for (const [name, block] of Object.entries(protectedBlocks)) {
  const actual = crypto.createHash('sha256').update(block).digest('hex');
  if (actual !== expected[name]) throw new Error(`${name} changed: ${actual}`);
  console.log(`PASS  ${name}: unchanged`);
}
console.log('All protected police/race/traffic logic remains byte-identical to Alpha 1.2.0.');
