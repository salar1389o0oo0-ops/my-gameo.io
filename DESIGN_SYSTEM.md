# UI design notes — CITY DRIVE Alpha 1.1.5

The requested [Figma Simple Design System](https://github.com/figma/sds) is a React-oriented reference implementation for Figma Variables, Styles, Components and Code Connect. This game is a no-build Vanilla JS + Three.js project, so importing its React components would add an incompatible runtime.

Instead, Phase 4 adopts the SDS-style design-token approach in `styles.css`: semantic color tokens, spacing, radii, surface/border/text roles, shared component aliases, keyboard focus states and reduced-motion behavior. No SDS source components were copied into the game.

The original SDS repository is MIT-licensed. Reference: https://github.com/figma/sds
