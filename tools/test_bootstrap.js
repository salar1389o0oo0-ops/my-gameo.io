#!/usr/bin/env node
'use strict';

// Deterministic, network-free tests for the 3D-only bootstrap. A CDN/module
// failure must show an error; it must never load a 2D driving replacement.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'bootstrap.js'), 'utf8');

function makeElement() {
  const classes = new Set();
  return {
    classList: {
      add: (...xs) => xs.forEach((x) => classes.add(x)),
      remove: (...xs) => xs.forEach((x) => classes.delete(x)),
      contains: (x) => classes.has(x)
    },
    textContent: '', type: '', src: '', async: false, onerror: null, onload: null
  };
}

async function runScenario({jsdelivrFails=false, unpkgFails=false, githubFails=false, importMapsSupported=true, moduleFails=false}={}) {
  const state = { appended: [], map: null, module: null, errorDetails: '', loadedOffline: false };
  const elements = {
    'loading-copy': { textContent: '' }, loading: makeElement(),
    'error-message': makeElement(), 'error-details': { textContent: '' }, 'error-title': { textContent: '' }
  };
  elements['error-message'].classList.add('hidden');
  const document = {
    getElementById(id) { return elements[id] || null; },
    createElement() { return makeElement(); },
    head: { appendChild(element) { state.appended.push(element.type || 'classic'); if (element.type==='importmap') state.map=JSON.parse(element.textContent); } },
    body: { appendChild(element) {
      state.appended.push(element.type || 'classic');
      if (element.type==='module') { state.module=element.src; if (moduleFails) setTimeout(()=>element.onerror?.(),0); }
      if (element.src?.includes('offline-fallback')) state.loadedOffline=true;
    } }
  };
  const fetch = async (url, opts={}) => {
    const fails=(url.startsWith('https://cdn.jsdelivr.net/')&&jsdelivrFails)||(url.startsWith('https://unpkg.com/')&&unpkgFails)||(url.startsWith('https://raw.githubusercontent.com/')&&githubFails);
    return {ok:!fails,status:fails?503:200,body:{cancel:async()=>{}},method:opts.method};
  };
  const listeners={};
  const window={addEventListener(type,fn){(listeners[type] ||= []).push(fn);}};
  const context=vm.createContext({document,window,fetch,AbortController,HTMLScriptElement:{supports:()=>importMapsSupported},setTimeout,clearTimeout,console});
  vm.runInContext(source,context,{filename:'bootstrap.js'});
  await new Promise(resolve=>setTimeout(resolve,35));
  state.errorDetails=elements['error-details'].textContent;
  state.errorVisible=!elements['error-message'].classList.contains('hidden');
  state.errorTitle=elements['error-title'].textContent;
  return {...state,window};
}

(async()=>{
  const primary=await runScenario();
  if(primary.window.CITY_DRIVE_THREE_PROVIDER!=='jsDelivr') throw new Error('jsDelivr was not selected');
  if(primary.appended.join(',')!=='importmap,module') throw new Error('Import map must precede game.js');
  if(primary.module!=='game.js?v=1.3.2') throw new Error('Game module cache version mismatch');
  if(primary.loadedOffline) throw new Error('A 2D fallback script was loaded');
  console.log('PASS  primary CDN + 3D module startup');

  const second=await runScenario({jsdelivrFails:true});
  if(second.window.CITY_DRIVE_THREE_PROVIDER!=='unpkg') throw new Error('unpkg fallback was not selected');
  if(second.loadedOffline) throw new Error('A 2D fallback script was loaded after CDN retry');
  console.log('PASS  secondary CDN remains 3D');

  const third=await runScenario({jsdelivrFails:true,unpkgFails:true});
  if(third.window.CITY_DRIVE_THREE_PROVIDER!=='GitHub Raw') throw new Error('GitHub Raw source was not selected');
  if(third.loadedOffline) throw new Error('A 2D fallback script was loaded from third CDN');
  console.log('PASS  third CDN remains 3D');

  const offline=await runScenario({jsdelivrFails:true,unpkgFails:true,githubFails:true});
  if(offline.module) throw new Error('3D module should not be loaded when all CDN providers fail');
  if(!offline.errorVisible || !offline.errorDetails.includes('به حالت دوبعدی تبدیل نمی‌شود')) throw new Error('3D-only failure diagnostic was not shown');
  if(offline.loadedOffline) throw new Error('All-CDN failure must never load a 2D game');
  console.log('PASS  all CDNs unavailable -> clear 3D error, never 2D');

  const noImportMaps=await runScenario({importMapsSupported:false});
  if(!noImportMaps.errorVisible || noImportMaps.module || noImportMaps.loadedOffline) throw new Error('Import-map guard did not stay 3D-only');
  console.log('PASS  unsupported Import Maps -> 3D error, never 2D');

  const brokenModule=await runScenario({moduleFails:true});
  if(!brokenModule.errorVisible || brokenModule.loadedOffline) throw new Error('Module failure did not show 3D-only diagnostic');
  console.log('PASS  module load failure -> 3D diagnostic, never 2D');

  console.log('\nAll Alpha 1.3.2 3D-only bootstrap tests passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
