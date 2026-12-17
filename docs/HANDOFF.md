# Handoff

Current state of the public Aether Isles repository. Update this file when status changes.

## Where things stand

| Item | State |
| --- | --- |
| Playable prototype | Tag `baseline-prototype-v0` at `cb003a5` (`cb003a5df429d801e0929ca49b2938d4d329ee15`). The page still loads from the repo root with no build. |
| Live site | [https://moseley0christian-rgb.github.io/aetherisles/](https://moseley0christian-rgb.github.io/aetherisles/). Legacy GitHub Pages from the root of `main`. A merge to `main` publishes the site. |
| PR #1 | Merged. `docs/architecture-audit.md` landed at `0a18bd1` (`0a18bd17ebb9b226aa6fa624bd0f2f35f6dd0535`). |
| PR #2 | Merged at `5c2c80b` (`5c2c80b8a5fd294416d1cbd3e4f3559d94f10385`). Docs and `.gitignore` only: `AGENTS.md`, `README.md`, handoff, roadmap, three decisions. |
| PR #3 | Merged at `60c4bc5` (`60c4bc581a9df3c6bd1eb2d42d8f39f0f60bee93`). `docs/feature-inventory.md` is on `main`. |
| Phase 0 | Complete. |
| PR #4 | Open. Docs-only status update on `cursor/phase-0-pr3-merged-b948`. It records that PR #3 merged. It does not start Phase 1. |
| Phase 1 | In progress. [PR #5](https://github.com/moseley0christian-rgb/aetherisles/pull/5) is open for review: `sim/` foundation, headless `node --test`, and `.github/workflows/sim.yml`. Not merged. |

PR #2 and PR #3 did not change the game files. Stage 1 changes `src/main.js`, `src/world.js`, and `src/citizens.js` only to import the extracted modules. `assets/` is untouched.

## What is done

- The baseline page implements an intro, a god camera, citizen watch and possession, four powers, spirit blooms, eleven named ages, and four sky isles after Bronze. The audit confirmed that by reading the code. Its browser check reached a Three.js r186 canvas and a HUD update, and did not click past the intro. Line references are in the architecture audit.
- The audit records how rules and rendering are coupled, why Node cannot import the game, and a staged way to extract `sim/` without taking the page down.
- Module standard for Phase 1 is decided: native ES modules and JSDoc, no Vite and no TypeScript yet (`docs/decisions/0003-native-es-modules-and-jsdoc.md`).
- Repo guardrails are written down: public repo, no secrets or saves, branch and pull request only, no merge to `main` without owner approval.
- `docs/feature-inventory.md` is on `main`. It separates what the baseline runs from labels, and lists the Lumenwild reference features for later phases. Open balance values stay `[OWNER DECISION]`.
- Stage 1 moved `mulberry32`, `clamp`, `lerp`, `sstep`, `rawHeight`, `radiusAt`, `groundHeight`, and `clampToIsland` into `sim/`. `src/world.js` imports them and deleted its copies. The numbers are the prototype's.
- `sim/` also holds the copied constants, a JSON state object, the playing-clock formulas, `FIXED_DT = 1/60`, and command validation. `src/main.js` boots from that state and steps the clock through `stepClock`. Awaken the World is `{type:'begin'}`. The frame loop still passes the clamped frame delta. It does not drain a fixed-step accumulator yet.
- `npm test` runs `node --test test/sim/*.test.js`. `.github/workflows/sim.yml` runs that on pull requests and on pushes to `main`. The job does not install Three.js and does not fetch unpkg.

## What is next

1. Owner reviews [PR #5](https://github.com/moseley0christian-rgb/aetherisles/pull/5). Do not merge it without that review. A merge to `main` publishes GitHub Pages. PR #4 is a separate docs status update and is also unmerged.
2. Later Phase 1 stages, each its own small pull request: citizen AI, powers and blooms, sky-isle poses, then the live accumulator at `1/60` once a Node step matches a browser golden. The Stage 0 browser goldens (`snapshot` / `step` on AuraSlice) are not in the tree yet. River distance stays in `src/world.js`.
3. Phase 3 (6-player multiplayer) and Phase 5 (feature build-out) are both later. Which of those two comes first is an owner decision. See `docs/ROADMAP.md`.

## Known issues

From `docs/architecture-audit.md`, with the Stage 1 move noted where it changed the picture.

- **The simulation module is a Stage 1 foundation.** Clock formulas, terrain queries, the seeded generator, and command validation live in `sim/`. Citizens, powers, blooms, river distance, and sky walking still live with the meshes. Importing `src/main.js` or `src/world.js` in Node still throws `ERR_MODULE_NOT_FOUND` for the package `three`.
- **The live step is still frame time.** `tick` clamps the frame delta and passes that `dt` into `stepClock` and into citizen movement. `FIXED_DT` is the sim constant. There is no accumulator yet. One gameplay roll still uses `Math.random`: the spirit-bloom respawn delay in `src/main.js`. `performance.now` is still only the tap-versus-drag check. Command validation accepts the audit's command list. Stage 1 applies only `{type:'begin'}`. Movement, powers, possession, and travel still run in the existing view functions.
- **Sky walking reads the scene graph.** Pad, shrine, and surface positions come from live `THREE.Group` transforms. Those numbers do not exist apart from the meshes.
- **Several systems are labels.** Citizen `age` is rolled once and never changes. A calling picks a destination and a sentence; it does not produce food, faith, or buildings. The HUD "Spirit" value is `mood`. Faith does not gate powers. Low food slows the age and blocks births; nobody dies of hunger. There is no coin and no army. Ages 9 and 10 rescale and recolor the same houses. Every sky-isle `rotSpeed` is 0. Citizen AI never visits a sky isle. The harvest power does not read the field meshes. Nothing saves the game.
- **One RNG stream places buildings and decor.** `mulberry32(90210)` in `createWorld` is shared. Removing a decorative `rng()` call moves buildings and forager job spots.
- **Rain and meteor gameplay wait on effects.** Food and faith read `fx.rainTime`. Meteor deaths run from the effect's impact callback about 0.58 seconds later, not from a sim timer.
- **Pages and the CDN are outside the sim test loop.** Three.js is `https://unpkg.com/three@0.186.0/build/three.module.js`. The sim workflow does not fetch it and does not boot the page. The audit hashed the live `index.html` against the baseline tree and did not hash the other Pages files. Bless, harvest, meteor, rain, offerings, and the four shrines are still not in CI.
