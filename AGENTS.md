# AGENTS.md

Aether Isles is a living-world simulation prototype. The rules are proved here. The real game is built later, in a full engine.

This file is the working agreement for anyone changing the repository. The verified picture of the game tree is `docs/architecture-audit.md` (tag `baseline-prototype-v0`, commit `cb003a5`). When this file and the audit disagree about the code, the audit wins until a later change updates both.

## Architecture boundary

`sim/` must never import `three` (or any Three.js build) and must never touch the DOM: no `document`, no `window`, no `canvas`. The rendering layer reads simulation state and draws it.

`sim/` is the pure rules module. Stage 1 holds the seeded generator, terrain queries, the copied constants, the serializable clock state, and command validation. Citizen AI, powers, blooms, and sky-isle poses still live in `src/main.js`, `src/world.js`, `src/citizens.js`, and `src/fx.js`, and the sky-isle walk still reads live Three.js transforms. Later Phase 1 stages move one system at a time. Do not do that by rewriting `src/main.js` in place.

`shim/` is the in-repo stand-in for an external `aura-kit` package. The import map in `index.html` points `aura-kit` at `shim/kit.js` and `aura-kit/media.js` at `shim/media.js`. Simulation code does not call the shim.

## Modules and types

Native ES modules and JSDoc. No bundler.

GitHub Pages serves the repository root on `main` with no build, so the files the browser loads are the files in git. A `.ts` source file would not run there. `sim/` uses the same `.js` files in the browser and in Node: relative imports that end in `.js`, and JSON modules where content tables live. JSDoc `@typedef` annotations describe the state object and each command. TypeScript and Vite wait until a build exists. See `docs/decisions/0003-native-es-modules-and-jsdoc.md`.

`package.json` sets `"type": "module"`. It does not depend on Three.js. The page keeps loading Three.js `0.186.0` from the import map.

## Determinism

Simulation code uses a seeded RNG only, and a fixed time step of `1/60` second (the step named in the architecture audit, matching the 60 Hz assumption already in the prototype). It does not read wall-clock time. `Date.now` and `performance.now` stay out of `sim/`. `Math.random` stays out of `sim/`.

The live page is not on that accumulator yet. `tick` still passes the clamped frame delta into `stepClock` and into movement. `FIXED_DT` is `1/60`. One bloom respawn timer still uses `Math.random`. The render loop still uses `requestAnimationFrame` to draw. A later stage may only step the simulation by draining an accumulator at the fixed `dt`. Input code in the view may use `performance.now` to decide whether a gesture is a tap; that decision becomes a command, or no command. Awaken the World is the `{type:'begin'}` command. The other actions still call the existing view functions.

## Content and commands

Content lives in data files (JSON): ages, powers, roles, sites, blooms, island definitions. Player actions are validated command objects. Unknown types and non-finite coordinates are rejected. The view translates keys, taps, and gestures into commands. The simulation applies the command.

## How to run

The game is a static page. ES modules do not load from `file://`. From the repository root:

```sh
python3 -m http.server 8080
```

Open `http://localhost:8080/`. The public prototype is [https://moseley0christian-rgb.github.io/aetherisles/](https://moseley0christian-rgb.github.io/aetherisles/).

Headless simulation tests run in Node: `npm test`, which is `node --test test/sim/*.test.js`. `.github/workflows/sim.yml` runs that on pull requests and on pushes to `main`. It does not install Three.js and does not fetch unpkg. `node src/main.js` still fails immediately because Node cannot resolve the bare specifier `three`.

## Never touch

- Binary files under `assets/`. The page loads them as images and audio. A headless test must not need them.
- Secrets, tokens, and production configuration.
- Saves, `.env` files, and local databases. Do not commit them. `saves/` and `backups/` are gitignored.

This repository is public. Do not add private paths, credentials, or private details from any other project. See `docs/decisions/0002-public-repo-guardrails-and-reference-reuse.md`.

## Workflow

- Use plan mode for a non-trivial change.
- Branch and open a pull request. Never commit directly to `main`.
- Merging to `main` publishes the live GitHub Pages site (legacy Pages, source branch `main`, source path `/`). Never merge without the owner's approval.
- Leave the game playable after every stage. `index.html` still loads, and the current powers, citizens, and skyport still work.
- Tests are required once a stage has behavior to lock. Phase 1 records browser goldens before moving rules, then Node tests against those goldens.
- When status changes, update `docs/HANDOFF.md`, `docs/ROADMAP.md`, and `docs/decisions/`.

## Owner decisions

Never invent a game-balance number. A rule value that is not already in the prototype is written as `[OWNER DECISION]` until the owner sets it. Numbers already in `baseline-prototype-v0` are observations of this prototype, recorded in the architecture audit. Copying one of them into `sim/` is a move, not a new design.

Do not turn a label into a system on the way past. Citizen age does not increase. A calling picks a walk target and a sentence. Faith does not gate powers. Low food does not kill anyone. Later ages recolor the same houses. Those gaps wait for `docs/feature-inventory.md` and an owner decision.
