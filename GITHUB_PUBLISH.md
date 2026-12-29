# GitHub Pages publish — 3D-only build

1. Extract the ZIP.
2. Upload the contents inside the extracted folder directly to the repository root; do not nest the extracted folder.
3. Keep the `assets/` directory structure unchanged.
4. Commit the changes and reload GitHub Pages with a hard refresh.

This package contains slightly more than 100 individual files. GitHub's web uploader may require two upload batches. To publish everything in one push, use GitHub Desktop or Git from the project folder.

The separate 2D game mode and its `offline-fallback.js` implementation are not included. If Three.js or WebGL cannot start, the game displays an error instead of loading a 2D mode.
