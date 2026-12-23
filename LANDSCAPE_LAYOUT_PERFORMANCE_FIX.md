# CITY DRIVE 1.3.4 — Landscape layout and performance fix

## Scope
This update is limited to the landscape-phone control dock and the renderer's mobile-landscape quality mode. Portrait control sizing and portrait render quality remain unchanged. Existing gameplay, vehicles, city assets, audio, nitro, handbrake/skid marks, races, and multiplayer behavior are retained.

## Changes
- Added a runtime `touch-landscape` class using the actual viewport dimensions, updated on resize and orientation changes.
- Anchored the landscape touch controls to a dedicated bottom strip with compact joystick/action controls and safe-area spacing. This avoids relying on the full-screen flex container for vertical placement.
- Reduced landscape-phone rendering pixel ratio to a maximum of 1.0 (portrait remains 1.25; desktop remains 1.75).
- Disabled real-time shadow rendering only while a touch device is in landscape; it is restored when the device returns to portrait.
- Reduced control shadow/blur effects in landscape to lower compositing cost.
- Updated asset query versions to 1.3.4 for cache refresh.

## Validation
- JavaScript syntax checked with `node --check`.
- CSS parsing and HTML ID uniqueness checked.
- ZIP archive integrity checked after packaging.
- Asset directory compared against 1.3.3; all 90 asset files are byte-for-byte unchanged.
- A headless Chromium screenshot attempt timed out in this runtime, so no browser-rendered or physical-device confirmation is claimed.

## Not physically verified
A real phone/browser gameplay test was not possible in this environment. The layout and rendering changes were validated statically; final touch feel and FPS should still be confirmed on the target phone.
