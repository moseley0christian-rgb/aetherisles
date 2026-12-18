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
| Phase 1 | Complete. [PR #24](https://github.com/moseley0christian-rgb/aetherisles/pull/24) merged at `ed09e9e` (`ed09e9eed6a9393918e2f41215ba15102a6c7871`): JSON content tables and the browser smoke check. |
| PR #8 | Merged at `c4f8540` (`c4f85406a8a0776bba792ffdaf6e3c9426e5439d`). Phase 2 step 1: system specs under `docs/systems/`. |
| PR #9 | Merged at `c93e5c7` (`c93e5c7415c20c3482d2eff698363cbd607031c8`). Phase 2 step 2: headless world-health tests in `test/sim/`. |
| PR #23 | Merged at `45ca30b` (`45ca30bfcd270ab7416bb47635939e7afd7780c1`). While the roster is on the birth cap, `spawnTimer` holds at `0`. A possessed citizen standing still on a sky isle tracks that isle's bobbing height. |
| Phase 2 | Complete. Specs, world-health tests, and the two edge-case rules are on `main`. The issues backlog is `#10`–`#22`. |
| PR #25 | Merged at `56e71b3` (`56e71b328a4f0cc589df17d852f6e6330d63552f`). Issue `#19`: twelve god powers, WorldBox-style arm/paint/brush controls, and speed `0` / `1×` / `2×` / `5×`. |
| PR #26 | Merged at `89ba848` (`89ba848b3665fe86f616f554aab50534fab784d9`). Issue `#21`: Enchanted Forest day and night in the renderer. `DAY_LENGTH` stays `170`. |
| Issue #20 | Collapsible chronicle and the phone HUD. The chronicle is a view over the latest 50 sim lines. It starts collapsed. God view on a phone shows the power bar plus Watch / Assume / Next. Possession shows the stick with Gather / Release and hides the power bar. `sim/` is unchanged. |

PR #2 and PR #3 did not change the game files. Stage 2 added the rest of the rules under `sim/` and changed `src/` so the page reads that state. `assets/` is untouched. Phase 2 step 1 was docs only. Phase 2 step 2 added tests only. PR #23 floors `spawnTimer` at the birth cap and resamples sky-isle `y` for a possessed citizen who is standing still. [PR #24](https://github.com/moseley0christian-rgb/aetherisles/pull/24) moves tables into `data/` and adds a browser smoke check. No balance number changes.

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
- The two edge cases those runs recorded are now rules, merged in PR #23 at `45ca30b`. While the roster is on the current birth cap, `spawnTimer` counts down and then holds at `0`, including through the intro on Stone. Under the cap the countdown is unchanged, so the gap after a birth stays `5.0 + draw · 3.5`, and a low-food block can still leave the timer negative. A citizen with `skyIsle >= 0` samples `skySurfaceAt` every step after the sky ease, so a possessed citizen standing still tracks the bob. `x` and `z` change only when they move.
- Phase 2's backlog is GitHub issues `#10`–`#22`. Issue `#10` is closed: the owner chose Phase 5 before Phase 3.
- Ages, powers, names, callings, leisure sentences, sites, field candidates, bloom candidates, house districts, boot constants, and sky-isle definitions load from `data/` with `import ... with { type: 'json' }`. `sim/` and the page both read those files. [PR #24](https://github.com/moseley0christian-rgb/aetherisles/pull/24) merged at `ed09e9e`. The baseline power cooldowns stayed the prototype’s. `FIXED_DT` stays the `1/60` expression in `sim/constants.js`.
- Issue `#19`, merged in [PR #25](https://github.com/moseley0christian-rgb/aetherisles/pull/25) at `56e71b3`, adds eight powers in `data/powers.json` (`lightning`, `inspire`, `new_life`, `quake`, `shift_sky`, `calm`, `magnet`, `blight`). Each has a cooldown and a Faith cost. Bless, Harvest, Meteor, and Rain stay at `4.2`, `5.5`, `7`, and `9` with `faithCost: 0`. Brush `S` / `M` / `L` scales area radius (`0.62` / `1` / `1.48`, clamped `1.25..36`). `M` keeps Bless at 14 and Meteor at 6.5. Speed `0` pauses, and `1`, `2`, and `5` run that many fixed `1/60` steps per steady frame. The page multiplies its accumulator by the speed and never grows `dt`. `sim/` stores `speed` and `brush`. Shift Sky adds `0.5` to `tod`.
- Issue `#21`, merged in [PR #26](https://github.com/moseley0christian-rgb/aetherisles/pull/26) at `89ba848`, is a renderer pass. The owner chose an Enchanted Forest palette: deeper greens, warm sun, and golden-hour haze by day; soft emerald, teal, and warm gold at dusk and night (flora, canopy hints, windows, lanterns, altar, shrines, hearths, fireflies, spores, river and pond shimmer, sky-isle moss and crystals). `DAY_LENGTH` stays `170`. `src/world.js`, `src/jungle.js`, and `src/fx.js` read `tod` and draw. They do not write food, faith, population, age, or `tod`. New flora uses its own seed, so the layout stream is unchanged. `assets/` is untouched. No new point lights.
- Issue `#20` keeps the chronicle in the view. Each chronicle line is appended to a ring of 50, newest first, stamped with the day and the clock label already on the state. The pill starts collapsed on a phone and on the desktop, so the world stays open. Opening or closing it does not queue a command. On a narrow screen the pill sits under the top status card, which spans the width. God view shows Watch, Assume, and Next above the power bar and hides the walking stick. Possession hides the power bar and shows the stick with Gather and Release. Bless, Harvest, Meteor, and Rain are not separate touch buttons. The power bar is the only power UI. No balance number changes.

## What is next

1. Owner reviews the pull request for issue `#20` (collapsible chronicle and the phone HUD). The chronicle starts collapsed on a phone and on the desktop. Do not merge it without that review. A merge to `main` publishes GitHub Pages.
2. The rest of Phase 5 (issues `#16`–`#18`) is still open. Phase 3 (6-player multiplayer, issues `#13`–`#14`) runs after Phase 5. `sim/` is already separate from the renderer, so these rules can plug into the later server.
3. Phase 4 (repo and automation, issue `#15`) is still not started. It is not pulled ahead of Phase 5.
4. A tighter stable band for population, economy, climate, or war is still `[OWNER DECISION]`. There is no war system in `sim/`.

## Known issues

From `docs/architecture-audit.md`, with the Stage 2 move noted where it changed the picture. The specs in `docs/systems/` are the current rule write-up.

- **The rules live in `sim/`.** Clock, terrain, citizens, powers, blooms, the river polyline, and sky-isle poses are plain data. Importing `src/main.js` or `src/world.js` in Node still throws `ERR_MODULE_NOT_FOUND` for the package `three`. The view may import `sim/`. `sim/` does not import the view.
- **The live step is `1/60`.** `tick` clamps the frame delta at `0.25` seconds and drains an accumulator multiplied by `state.speed` (`0`, `1`, `2`, or `5`). Pause drains nothing and still applies commands. `performance.now` is still only the tap-versus-drag check. Gameplay rolls use the citizen generator. Particle placement in `src/fx.js` may still call `Math.random`.
- **Sky walking reads sim poses.** The view copies `{x, y, z, yaw, scale}` onto each isle group after the step. Every sky-isle `rotSpeed` is 0.
- **Several systems are labels.** Citizen `age` is rolled once and never changes. Inspire adds age progress, not `age`. A calling picks a destination and a sentence; it does not produce food, faith, or buildings. The HUD "Spirit" value is `mood`. Faith gates only the powers whose `faithCost` is above 0. The baseline four cost 0. Low food slows the age and blocks natural births; nobody dies of hunger. Lightning and meteor are the removals. There is no coin and no army. Ages 9 and 10 rescale and recolor the same houses in the view. Citizen AI never visits a sky isle. The harvest power does not read the field records. Nothing saves the game.
- **One RNG stream places buildings and decor.** `mulberry32(90210)` is still shared. `sim/layout.js` spends the same decorative draws so building and forest-spot coordinates stay put. Removing a decorative draw still moves them. Layout is rebuilt from that seed. It is not stored on the JSON state. Seed `90210` places 66 houses, 14 fields, 44 forest spots, and 14 blooms.
- **Rain and meteor gameplay are sim timers.** Food and faith read `rainTime` on the state. A meteor cast schedules an impact `0.58` seconds later. The view draws the rock, the burst, and the shake from those events.
- **Content tables live in `data/`.** `sim/` does not keep a second copy of those numbers. The view's sky-isle colors `topA` and `topB` are on the same island file. Accent stays the same integer the meshes already used.
- **`npm test` does not boot the page.** Three.js is `https://unpkg.com/three@0.186.0/build/three.module.js`. The `sim` job does not install Three.js and does not fetch that URL. `npm run test:browser` serves the repo root and opens the page in headless Chrome: Three.js r186, **Awaken the World**, a few frames, god-camera drag, watch, possess, release, the four powers, speed `Pause` / `1×` / `2×` / `5×`, brush `S` / `M` / `L`, the category tabs, a Lightning cast, Shift Sky from a pinned morning into night and back when `tod` returns, then Bronze and the first sky isle through the page's existing AuraSlice hooks. It checks that the chronicle keeps more than one line, starts collapsed, and opens and closes without changing population, faith, speed, brush, or mode. It then checks portrait `390×844` and landscape `844×390`: the top card, chronicle, power bar, and touch controls do not overlap or leave the screen. God view has no walking stick. Possession hides the power bar and shows the stick. A separate `browser` job in `.github/workflows/sim.yml` runs that check. It does not run inside `npm test`.
- **World-health bands are unset.** The tests lock documented caps and invariants: finite state, food `0..120`, faith `0..100`, mood `5..100`, the birth cap, meteor-only deaths, rain `0..15`, and deterministic replay. A tighter "stable" band for population, economy, climate, or war is still `[OWNER DECISION]`. There is no army and no battle.
