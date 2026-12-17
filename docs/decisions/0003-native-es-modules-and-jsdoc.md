# 0003 — Native ES modules and JSDoc

Date: 2026-12-17

## Context

The playable page is native ES modules. `index.html` loads `src/main.js` with `<script type="module">`, and an import map points `three` at Three.js 0.186.0 on unpkg. GitHub Pages serves the repository root on `main` with no build. Phase 1 adds `sim/` that must run in that page and in Node.

A TypeScript or Vite setup would make `sim/` a compiled artifact. Pages would then need a new publish path. The architecture audit calls that a separate decision, and recommends JSDoc on the sim boundary for Phase 1.

## Options

1. Add Vite and TypeScript now, and change how GitHub Pages is published so it serves the build output.
2. Stay on native ES modules and JSDoc for Phase 1. Skip Vite and TypeScript until a build exists for a reason of its own.
3. Write `sim/` as TypeScript and check in the emitted JavaScript by hand.

## Decision

Option 2.

Phase 1 stays on native ES modules and JSDoc. GitHub Pages stays zero-build: it keeps serving the source files on `main`. `sim/` is ordinary `.js` with relative imports that end in `.js`, so the same files run in the browser and in Node. JSDoc `@typedef` annotations describe state and commands. `package.json`, when it arrives, sets `"type": "module"` and does not take a dependency on Three.js. The page keeps loading Three.js from the existing import map.

TypeScript and Vite are not rejected forever. They wait until the project has a build step for another reason. Adding them is a new decision, because it changes how the live site is published.
