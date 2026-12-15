#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const bootstrap=fs.readFileSync(path.join(root,'bootstrap.js'),'utf8');
const game=fs.readFileSync(path.join(root,'game.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const required=['CITY_DRIVE_SHOW_3D_ERROR','3d-only','THREE.WebGLRenderer','getContext(\'webgl2\''];
for(const token of required){if(!(bootstrap+game).includes(token))throw new Error(`Missing 3D-only token: ${token}`);}
if(/offline-fallback|lite-2d|CITY_DRIVE_START_FALLBACK/i.test(bootstrap+game+html)) throw new Error('Legacy 2D driving fallback reference remains');
if(fs.existsSync(path.join(root,'offline-fallback.js'))) throw new Error('2D fallback source still exists in the package');
if(!html.includes('به حالت دوبعدی تبدیل نمی‌شود')) throw new Error('User-facing 3D-only promise is missing');
if(!game.includes("window.CITY_DRIVE_MODE = '3d-webgl'")) throw new Error('WebGL 3D mode marker is missing');
console.log('PASS  strict 3D-only build: no 2D driving fallback, WebGL renderer is mandatory, failures remain 3D diagnostics');
