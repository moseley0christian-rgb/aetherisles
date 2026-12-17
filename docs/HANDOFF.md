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
| PR #4 | Closed without merging. Docs note that PR #3 merged. |
| PR #5 | Merged at `e7b69d6` (`e7b69d62956922afa6561c6a67c283b32cb3a25b`). Stage 1 sim foundation and headless tests. |
| Phase 1 | In progress. [PR #7](https://github.com/moseley0christian-rgb/aetherisles/pull/7) is open for review: citizens, powers, blooms, and sky poses in `sim/`, page stepped at `1/60`. Not merged. |
| PR #6 | Open. Docs-only. It records that PR #5 merged. It does not contain Stage 2. |

PR #2 and PR #3 did not change the game files. Stage 2 adds the rest of the rules under `sim/` and changes `src/` so the page reads that state. `assets/` is untouched.

## What is done

- The baseline page implements an intro, a god camera, citizen watch and possession, four powers, spirit blooms, eleven named ages, and four sky isles after Bronze. The audit confirmed that by reading the code. Its browser check reached a Three.js r186 canvas and a HUD update, and did not click past the intro. Line references are in the architecture audit.
- The audit records how rules and rendering are coupled, why Node cannot import the game, and a staged way to extract `sim/` without taking the page down.
- Module standard for Phase 1 is decided: native ES modules and JSDoc, no Vite and no TypeScript yet (`docs/decisions/0003-native-es-modules-and-jsdoc.md`).
- Repo guardrails are written down: public repo, no secrets or saves, branch and pull request only, no merge to `main` without owner approval.
- `docs/feature-inventory.md` is on `main`. It separates what the baseline runs from labels, and lists the Lumenwild reference features for later phases. Open balance values stay `[OWNER DECISION]`.
- Stage 1, merged at `e7b69d6`, moved `mulberry32`, `clamp`, `lerp`, `sstep`, `rawHeight`, `radiusAt`, `groundHeight`, and `clampToIsland` into `sim/`. The numbers are the prototype's.
- Stage 2 moves citizens, the four powers, spirit blooms, and sky-isle poses into `sim/`. Rain and meteor impacts are sim timers. Bloom respawn draws on the citizen generator. The page drains a `1/60` accumulator and draws from the resulting state.
- `npm test` runs `node --test test/sim/*.test.js`. `.github/workflows/sim.yml` runs that on pull requests and on pushes to `main`. The job does not install Three.js and does not fetch unpkg.

## What is next

1. Owner reviews [PR #7](https://github.com/moseley0christian-rgb/aetherisles/pull/7). Do not merge it without that review. A merge to `main` publishes GitHub Pages. PR #6 is a separate docs note that Stage 1 merged, and it is also unmerged.
2. Later Phase 1 work that is still open: JSON content tables (audit stage 6) and the Stage 0 browser goldens. The headless tests in this pull request lock the moved rules. They are not a recording of the old page.
3. Phase 3 (6-player multiplayer) and Phase 5 (feature build-out) are both later. Which of those two comes first is an owner decision. See `docs/ROADMAP.md`.

## Known issues

From `docs/architecture-audit.md`, with the Stage 1 move noted where it changed the picture.

- **The rules live in `sim/`.** Clock, terrain, citizens, powers, blooms, the river polyline, and sky-isle poses are plain data. Importing `src/main.js` or `src/world.js` in Node still throws `ERR_MODULE_NOT_FOUND` for the package `three`. The view may import `sim/`. `sim/` does not import the view.
- **The live step is `1/60`.** `tick` clamps the frame delta at `0.25` seconds and drains an accumulator. `performance.now` is still only the tap-versus-drag check. Gameplay rolls use the citizen generator. Particle placement in `src/fx.js` may still call `Math.random`.
- **Sky walking reads sim poses.** The view copies `{x, y, z, yaw, scale}` onto each isle group after the step.
- **Several systems are labels.** Citizen `age` is rolled once and never changes. A calling picks a destination and a sentence; it does not produce food, faith, or buildings. The HUD "Spirit" value is `mood`. Faith does not gate powers. Low food slows the age and blocks births; nobody dies of hunger. There is no coin and no army. Ages 9 and 10 rescale and recolor the same houses. Every sky-isle `rotSpeed` is 0. Citizen AI never visits a sky isle. The harvest power does not read the field meshes. Nothing saves the game.
- **One RNG stream places buildings and decor.** `mulberry32(90210)` is still shared. `sim/layout.js` spends the same decorative draws so building and forest-spot coordinates stay put. Removing a decorative draw still moves them.
- **Rain and meteor gameplay are sim timers.** Food and faith read `rainTime` on the state. A meteor cast schedules an impact `0.58` seconds later. The view draws the rock, the burst, and the shake from those events.
- **Pages and the CDN are outside the sim test loop.** Three.js is `https://unpkg.com/three@0.186.0/build/three.module.js`. The sim workflow does not fetch it and does not boot the page. Headless tests cover bless, harvest, meteor, rain, offerings, and the four shrines. They do not boot the page.
