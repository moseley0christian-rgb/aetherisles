# Handoff

Current state of the public Aether Isles repository. Update this file when status changes.

## Where things stand

| Item | State |
| --- | --- |
| Playable prototype | Tag `baseline-prototype-v0` at `cb003a5` (`cb003a5df429d801e0929ca49b2938d4d329ee15`). One static page. No `sim/`, no `package.json`, no tests. |
| Live site | [https://moseley0christian-rgb.github.io/aetherisles/](https://moseley0christian-rgb.github.io/aetherisles/). Legacy GitHub Pages from the root of `main`. A merge to `main` publishes the site. |
| PR #1 | Merged. `docs/architecture-audit.md` landed at `0a18bd1` (`0a18bd17ebb9b226aa6fa624bd0f2f35f6dd0535`). |
| PR #2 | Merged at `5c2c80b` (`5c2c80b8a5fd294416d1cbd3e4f3559d94f10385`). Docs and `.gitignore` only: `AGENTS.md`, `README.md`, handoff, roadmap, three decisions. |
| PR #3 | Merged at `60c4bc5` (`60c4bc581a9df3c6bd1eb2d42d8f39f0f60bee93`). `docs/feature-inventory.md` is on `main`, with the Docs link in `README.md`. |

The game files (`src/`, `shim/`, `index.html`, `src/style.css`, `assets/`) are the baseline tree. PR #2 and PR #3 did not change them.

## What is done

- The baseline page implements an intro, a god camera, citizen watch and possession, four powers, spirit blooms, eleven named ages, and four sky isles after Bronze. The audit confirmed that by reading the code. Its browser check reached a Three.js r186 canvas and a HUD update, and did not click past the intro. Line references are in the architecture audit.
- The audit records how rules and rendering are coupled, why Node cannot import the game, and a staged way to extract `sim/` without taking the page down.
- Module standard for Phase 1 is decided: native ES modules and JSDoc, no Vite and no TypeScript yet (`docs/decisions/0003-native-es-modules-and-jsdoc.md`).
- Repo guardrails are written down: public repo, no secrets or saves, branch and pull request only, no merge to `main` without owner approval.
- `docs/feature-inventory.md` is on `main`. It separates what the baseline runs from labels, and lists the Lumenwild reference features for later phases. Open balance values stay `[OWNER DECISION]`.

## What is next

1. Owner approves Phase 1. Phase 1 is the `sim/` extraction in the audit (section k), including the headless Node test workflow once a sim test exists. Do not start it before that approval.

Phase 3 (6-player multiplayer) and Phase 5 (feature build-out) are both later. Which of those two comes first is an owner decision after Phase 0. See `docs/ROADMAP.md`.

## Known issues

From `docs/architecture-audit.md`. These are facts about `baseline-prototype-v0`, not a punch list to fix inside a docs PR.

- **No simulation module.** Clock, food, faith, citizens, and sky travel live in the same functions as meshes, the HUD, and the frame loop. `sim/` does not exist. Importing `src/main.js` or `src/world.js` in Node throws `ERR_MODULE_NOT_FOUND` for the package `three`.
- **The step is frame time.** `tick` adds the clamped frame delta. There is no fixed step and no accumulator. One gameplay roll uses `Math.random`: the spirit-bloom respawn delay in `src/main.js`. `performance.now` is used only to tell a tap from a drag.
- **Sky walking reads the scene graph.** Pad, shrine, and surface positions come from live `THREE.Group` transforms. Those numbers do not exist apart from the meshes.
- **Several systems are labels.** Citizen `age` is rolled once and never changes. A calling picks a destination and a sentence; it does not produce food, faith, or buildings. The HUD "Spirit" value is `mood`. Faith does not gate powers. Low food slows the age and blocks births; nobody dies of hunger. There is no coin and no army. Ages 9 and 10 rescale and recolor the same houses. Every sky-isle `rotSpeed` is 0. Citizen AI never visits a sky isle. The harvest power does not read the field meshes. Nothing saves the game.
- **One RNG stream places buildings and decor.** `mulberry32(90210)` in `createWorld` is shared. Removing a decorative `rng()` call moves buildings and forager job spots.
- **Rain and meteor gameplay wait on effects.** Food and faith read `fx.rainTime`. Meteor deaths run from the effect's impact callback about 0.58 seconds later, not from a sim timer.
- **Pages and the CDN are outside the test loop.** Three.js is `https://unpkg.com/three@0.186.0/build/three.module.js`. There is no project CI. The audit hashed the live `index.html` against this tree and did not hash the other Pages files. It did not play past the intro, so bless, harvest, meteor, rain, offerings, and the four shrines were not exercised in that pass.
