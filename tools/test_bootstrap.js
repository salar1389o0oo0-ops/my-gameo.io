#!/usr/bin/env node
'use strict';

// Deterministic, network-free tests for CDN selection and graceful Lite fallback.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'bootstrap.js'), 'utf8');

function makeElement() {
  return {
    classList: { add() {}, remove() {} },
    textContent: '', type: '', src: '', async: false,
    onerror: null, onload: null
  };
}

async function runScenario({
  jsdelivrFails = false,
  unpkgFails = false,
  githubFails = false,
  importMapsSupported = true,
  moduleFails = false
} = {}) {
  const state = { appended: [], map: null, module: null, liteScript: null, errorDetails: '' };
  const elements = {
    'loading-copy': { textContent: '' },
    loading: makeElement(),
    'error-message': makeElement(),
    'error-details': { textContent: '' }
  };
  const document = {
    getElementById(id) { return elements[id] || null; },
    createElement() { return makeElement(); },
    head: {
      appendChild(element) {
        state.appended.push(element.type || 'classic');
        if (element.type === 'importmap') state.map = JSON.parse(element.textContent);
      }
    },
    body: {
      appendChild(element) {
        state.appended.push(element.type || 'classic');
        if (element.type === 'module') {
          state.module = element.src;
          if (moduleFails) setTimeout(() => element.onerror?.(), 0);
        }
        if (element.src?.startsWith('offline-fallback.js')) state.liteScript = element.src;
      }
    }
  };
  const fetch = async (url) => {
    const fails = (url.startsWith('https://cdn.jsdelivr.net/') && jsdelivrFails)
      || (url.startsWith('https://unpkg.com/') && unpkgFails)
      || (url.startsWith('https://raw.githubusercontent.com/') && githubFails);
    return { ok: !fails, status: fails ? 503 : 200, body: { cancel: async () => {} } };
  };
  const window = {};
  const context = vm.createContext({
    document, window, fetch, AbortController,
    HTMLScriptElement: { supports: () => importMapsSupported },
    setTimeout, clearTimeout, console
  });
  vm.runInContext(source, context, { filename: 'bootstrap.js' });
  await new Promise((resolve) => setTimeout(resolve, 30));
  state.errorDetails = elements['error-details'].textContent;
  return { ...state, window };
}

(async () => {
  const primary = await runScenario();
  if (primary.window.CITY_DRIVE_THREE_PROVIDER !== 'jsDelivr') throw new Error('Primary jsDelivr selection failed');
  if (primary.appended.join(',') !== 'importmap,module') throw new Error('Import map was not installed before game.js');
  if (primary.map.imports.three !== 'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js') throw new Error('Primary core mapping is wrong');
  if (primary.map.imports['three/addons/'] !== 'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/') throw new Error('Primary addons mapping is wrong');
  if (primary.module !== 'game.js?v=1.1.7') throw new Error('Game module cache version mismatch');
  console.log('PASS  jsDelivr selection + standard three/addons import map');

  const second = await runScenario({ jsdelivrFails: true });
  if (second.window.CITY_DRIVE_THREE_PROVIDER !== 'unpkg') throw new Error('unpkg fallback was not selected');
  console.log('PASS  unpkg fallback');

  const third = await runScenario({ jsdelivrFails: true, unpkgFails: true });
  if (third.window.CITY_DRIVE_THREE_PROVIDER !== 'GitHub Raw') throw new Error('GitHub Raw fallback was not selected');
  if (!third.map.imports.three.startsWith('https://raw.githubusercontent.com/mrdoob/three.js/r169/')) throw new Error('GitHub Raw mapping is wrong');
  console.log('PASS  GitHub Raw third-source fallback');

  const offline = await runScenario({ jsdelivrFails: true, unpkgFails: true, githubFails: true });
  if (offline.module) throw new Error('3D module should not load while all providers are unavailable');
  if (offline.liteScript !== 'offline-fallback.js?v=1.1.7') throw new Error('Lite fallback did not start while offline');
  if (offline.errorDetails) throw new Error('Offline state should not show a fatal error when Lite fallback is available');
  console.log('PASS  all providers offline -> local Lite mode, no fatal error');

  const noImportMaps = await runScenario({ importMapsSupported: false });
  if (noImportMaps.module) throw new Error('3D module should not load without import-map support');
  if (noImportMaps.liteScript !== 'offline-fallback.js?v=1.1.7') throw new Error('No-importmap browser did not enter Lite mode');
  console.log('PASS  import-map compatibility guard -> Lite mode');

  const brokenModule = await runScenario({ moduleFails: true });
  if (brokenModule.liteScript !== 'offline-fallback.js?v=1.1.7') throw new Error('Module execution failure did not start Lite mode');
  console.log('PASS  module graph/runtime load failure -> Lite mode');

  console.log('\nAll Alpha 1.1.7 bootstrap tests passed.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
