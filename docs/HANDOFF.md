# Handoff

Current state of the public Aether Isles repository. Update this file when status changes.

## Where things stand

| Item | State |
| --- | --- |
| Playable prototype | Tag `baseline-prototype-v0` at `cb003a5` (`cb003a5df429d801e0929ca49b2938d4d329ee15`). The page still loads from the repo root with no build. |
| Live site | [https://moseley0christian-rgb.github.io/aetherisles/](https://moseley0christian-rgb.github.io/aetherisles/). Legacy GitHub Pages from the root of `main`. A merge to `main` publishes the site. |
| PR #1 | Merged. `docs/architecture-audit.md` landed at `0a18bd1` (`0a18bd17ebb9b226aa6fa624bd0f2f35f6dd0535`). |
| PR #2 | Merged at `5c2c80b` (`5c2c80b8a5fd294416d1cbd3e4f3559d94f10385`). Docs and `.gitignore` only. |
| PR #3 | Merged at `60c4bc5` (`60c4bc581a9df3c6bd1eb2d42d8f39f0f60bee93`). `docs/feature-inventory.md` is on `main`. |
| Phase 0 | Complete. |
| PR #4 | Closed without merging. |
| PR #5 | Merged at `e7b69d6` (`e7b69d62956922afa6561c6a67c283b32cb3a25b`). Stage 1 sim foundation and headless tests. |
| PR #6 | Closed without merging. It was a docs note that PR #5 had merged. |
| PR #7 | Merged at `0e8a569` (`0e8a56910af6ed1d8c62dbaefaac6850891be795`). Stage 2: citizens, powers, blooms, and sky poses in `sim/`. The page steps at `1/60`. |
| Phase 1 | Stage 1 and Stage 2 are on `main`. JSON content tables (audit stage 6) and the Stage 0 browser goldens are still open. |
| PR #8 | Merged at `c4f8540` (`c4f85406a8a0776bba792ffdaf6e3c9426e5439d`). Phase 2 step 1: system specs under `docs/systems/`. |
| PR #9 | Merged at `c93e5c7` (`c93e5c7415c20c3482d2eff698363cbd607031c8`). Phase 2 step 2: headless world-health tests in `test/sim/`. |
| Phase 2 | In progress. Steps 1 and 2 are on `main`. The birth-cap timer and the still-pilgrim sky height are [PR #23](https://github.com/moseley0christian-rgb/aetherisles/pull/23): open for review, not merged. The GitHub issues backlog is still open. |

PR #2 and PR #3 did not change the game files. Stage 2 added the rest of the rules under `sim/` and changed `src/` so the page reads that state. `assets/` is untouched. Phase 2 step 1 was docs only. Phase 2 step 2 added tests only. This step floors `spawnTimer` at the birth cap and resamples sky-isle `y` for a possessed citizen who is standing still. No other balance number changes.

## What is done

- The baseline page implements an intro, a god camera, citizen watch and possession, four powers, spirit blooms, eleven named ages, and four sky isles after Bronze. The audit confirmed that by reading the code.
- Module standard for Phase 1 is decided: native ES modules and JSDoc, no Vite and no TypeScript yet (`docs/decisions/0003-native-es-modules-and-jsdoc.md`).
- Repo guardrails are written down: public repo, no secrets or saves, branch and pull request only, no merge to `main` without owner approval.
- `docs/feature-inventory.md` is on `main`. It separates what the baseline runs from labels, and lists the Lumenwild reference features for later phases. Open balance values stay `[OWNER DECISION]`.
- Stage 1, merged at `e7b69d6`, moved the seeded generator, terrain, clock, and command validation into `sim/`. The numbers are the prototype's.
- Stage 2, merged at `0e8a569`, moved citizens, the four powers, spirit blooms, and sky-isle poses into `sim/`. Rain and meteor impacts are sim timers. Bloom respawn draws on the citizen generator. The page drains a `1/60` accumulator and draws from the resulting state.
- `npm test` runs `node --test test/sim/*.test.js`. `.github/workflows/sim.yml` runs that on pull requests and on pushes to `main`. The job does not install Three.js and does not fetch unpkg.
- Phase 2 step 1, merged at `c4f8540`, writes `docs/systems/`: simulation, world, citizens, powers, and resources. The pages record current `sim/` behavior and mark later Phase 3 and Phase 5 work as open decisions. They do not set a new balance number.
- Phase 2 step 2, merged at `c93e5c7`, adds `test/sim/world-health.js` and the quiet and active world-health tests. Each run is two simulated minutes (`7,200` steps at `1/60`). Quiet seeds are `7` and `11`. The active stream (powers, blooms, possession, sky release, pilgrimage) uses seeds `7` and `3`, and seed `7` is replayed. The checks are the caps and invariants already in `docs/systems/`. They do not set a stable-band threshold.
- The two edge cases those runs recorded are now rules. While the roster is on the current birth cap, `spawnTimer` counts down and then holds at `0`, including through the intro on Stone. Under the cap the countdown is unchanged, so the gap after a birth stays `5.0 + draw · 3.5`, and a low-food block can still leave the timer negative. A citizen with `skyIsle >= 0` samples `skySurfaceAt` every step after the sky ease, so a possessed citizen standing still tracks the bob. `x` and `z` change only when they move.

## What is next

1. Owner reviews [PR #23](https://github.com/moseley0christian-rgb/aetherisles/pull/23), the birth-cap timer and still-pilgrim height fix. Do not merge it without that review. A merge to `main` publishes GitHub Pages.
2. Remaining Phase 2: a structured GitHub issues backlog drawn from `docs/systems/` and `docs/feature-inventory.md`. Stable-band thresholds for population, economy, climate, and war are still `[OWNER DECISION]`. There is no war system in `sim/`.
3. Still open from Phase 1, and not part of that backlog: JSON content tables (audit stage 6) and the Stage 0 browser goldens. The headless tests lock the moved rules. They are not a recording of the old page.
4. Phase 3 (6-player multiplayer) and Phase 5 (feature build-out) are both later. Which of those two comes first is an owner decision. See `docs/ROADMAP.md`.

## Known issues

From `docs/architecture-audit.md`, with the Stage 2 move noted where it changed the picture. The specs in `docs/systems/` are the current rule write-up.

- **The rules live in `sim/`.** Clock, terrain, citizens, powers, blooms, the river polyline, and sky-isle poses are plain data. Importing `src/main.js` or `src/world.js` in Node still throws `ERR_MODULE_NOT_FOUND` for the package `three`. The view may import `sim/`. `sim/` does not import the view.
- **The live step is `1/60`.** `tick` clamps the frame delta at `0.25` seconds and drains an accumulator. `performance.now` is still only the tap-versus-drag check. Gameplay rolls use the citizen generator. Particle placement in `src/fx.js` may still call `Math.random`.
- **Sky walking reads sim poses.** The view copies `{x, y, z, yaw, scale}` onto each isle group after the step. Every sky-isle `rotSpeed` is 0.
- **Several systems are labels.** Citizen `age` is rolled once and never changes. A calling picks a destination and a sentence; it does not produce food, faith, or buildings. The HUD "Spirit" value is `mood`. Faith does not gate powers. Low food slows the age and blocks births; nobody dies of hunger. There is no coin and no army. Ages 9 and 10 rescale and recolor the same houses in the view. Citizen AI never visits a sky isle. The harvest power does not read the field records. Nothing saves the game.
- **One RNG stream places buildings and decor.** `mulberry32(90210)` is still shared. `sim/layout.js` spends the same decorative draws so building and forest-spot coordinates stay put. Removing a decorative draw still moves them. Layout is rebuilt from that seed. It is not stored on the JSON state. Seed `90210` places 66 houses, 14 fields, 44 forest spots, and 14 blooms.
- **Rain and meteor gameplay are sim timers.** Food and faith read `rainTime` on the state. A meteor cast schedules an impact `0.58` seconds later. The view draws the rock, the burst, and the shake from those events.
- **Pages and the CDN are outside the sim test loop.** Three.js is `https://unpkg.com/three@0.186.0/build/three.module.js`. The sim workflow does not fetch it and does not boot the page. Headless tests cover bless, harvest, meteor, rain, offerings, the four shrines, and two-minute world-health runs. They do not boot the page.
- **World-health bands are unset.** The tests lock documented caps and invariants: finite state, food `0..120`, faith `0..100`, mood `5..100`, the birth cap, meteor-only deaths, rain `0..15`, and deterministic replay. A tighter "stable" band for population, economy, climate, or war is still `[OWNER DECISION]`. There is no army and no battle.
