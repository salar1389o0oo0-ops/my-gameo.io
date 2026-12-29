# CITY DRIVE 1.3.3 — Handbrake & Rear Tyre Skid Marks

## Scope
Only the driving physics, player wheel rotation, and the new skid-mark renderer were changed. Existing vehicle models, road assets, audio, mobile joystick, nitro, races, and multiplayer files were preserved.

## Changes
- Handbrake deceleration is now stronger and distinct from the service brake.
- Rear wheels rotate at near-zero rate while the handbrake is engaged above low speed; front wheels keep rolling normally.
- Rear grip falls during a handbrake turn, with a larger controlled lateral slip and a smoother grip recovery after release.
- Two continuous tyre marks are sampled from the actual rear wheel transforms. If a car model does not expose named rear wheels, fixed rear-axle offsets are used.
- Mark strips are written into one rolling `BufferGeometry` (2,400 short segments, one mesh/draw call). Oldest segments are overwritten when the buffer fills.
- A small procedural transparent rubber texture gives the marks softened edges and subtle surface variation.
- Mark height is aligned to the city road tile top or the terrain surface to reduce z-fighting and floating marks.

## Validation
- `node --check game.js` passed.
- `node --check bootstrap.js` passed.
- HTML parsed and all IDs remain unique.
- CSS parsing passed; styles were not changed in this revision.
- ZIP integrity checked after packaging.
- Code-path checks confirmed separate front/rear wheel travel, rear axle lock, skid mark sampling, and reset/release handling.

## Not physically verified
A real phone/browser play test was not performed in this environment. Therefore the gameplay feel, camera visibility of marks on every road type, and touch-button feel should still be checked in the target browser. GitHub Pages has not been published or changed by this package.
