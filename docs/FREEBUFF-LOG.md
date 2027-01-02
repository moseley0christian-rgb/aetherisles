# Freebuff log

Work done in Freebuff sessions. Newest entries go at the bottom. Each entry names the date, the PR, what changed, and what comes next.

## 2026-12-30 — PR [#35](https://github.com/moseley0christian-rgb/aetherisles/pull/35) — Save and load

- Added `sim/save.js`: `saveState(state)` and `loadState(text)` with a `format` / `version` envelope and a shape check. A reloaded state resumes the same seeded stream.
- Added `test/sim/save.test.js`: round-trip equality, same future after reload (including a birth), bad-save rejection, no shared objects.
- The shape check covers `skyShrineCount` and the boolean shrine flags, and checks `history` / `nextHistorySeq` when a save carries them.
- Documented it in `docs/systems/simulation.md`.
- Tests: 91 pass, 0 fail. Baseline before the change was 88 pass, 0 fail.
- Next: citizen persona fields (traits, needs, family links, recent memory) from `data/`, then data-driven daily routines.

## 2026-12-30 — PR [#36](https://github.com/moseley0christian-rgb/aetherisles/pull/36) — Citizen persona

- Added `data/citizens.json` and `sim/persona.js`: traits, needs (`food`, `shelter`, `safety`), family links, and a capped recent-memory list. All rolls use a seed/id hash, so no RNG stream moved.
- Wired persona attach at boot, family links for births and sky-isle founders, and memory entries on talk and birth.
- Added `test/sim/persona.test.js` and the "Persona" section in `docs/systems/citizens.md`.
- Tests: 94 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: move the daily routine schedule and wait times into `data/routines.json`, then a bounded history ledger.

## 2026-12-30 — PR [#37](https://github.com/moseley0christian-rgb/aetherisles/pull/37) — Data-driven daily routines

- Moved the schedule thresholds, wait ranges, sleep speed scale, and sleep copy from `sim/citizens.js` into `data/routines.json`, read through `sim/routines.js`.
- Values are the prototype's; an 1800-step quiet and active state hash matches before and after.
- Added `test/sim/routines.test.js` and a note in `docs/systems/citizens.md`.
- Tests: 92 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: a bounded world history ledger in state, built from sim events.

## 2026-12-30 — PR [#38](https://github.com/moseley0christian-rgb/aetherisles/pull/38) — World history ledger

- Added `data/history.json` and `sim/history.js`: `recordHistory` copies chronicle, era, birth, and milestone events into `state.history` as plain rows, capped at `capacity`.
- `state.js` boots the ledger; `step.js` records at the end of `stepSim` and on the paused host path.
- Chronicle events flagged `toast` stay out of the ledger, and the paused host path no longer changes the state passed in.
- Added `test/sim/history.test.js` and the "World history ledger" section in `docs/systems/simulation.md`.
- Tests: 94 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: a data-driven citizen action catalog and an `act` command for the possessed citizen.

## 2026-12-30 — PR [#39](https://github.com/moseley0christian-rgb/aetherisles/pull/39) — Citizen actions and the `act` command

- Added `data/actions.json` and `sim/actions.js`: `work` and `socialize` run today; `build`, `trade`, `steal`, `campaign`, and `vote` are planned and return `not-ready`.
- Added the `act` command for the possessed citizen, with `bad-action` / `non-finite` validation and toasts for refused actions.
- Added `sendToWork` in `sim/citizens.js` so the action layer and AI share the work-spot picker.
- Added `test/sim/actions.test.js`, `docs/systems/actions.md`, the Actions row in `docs/systems/README.md`, and the command row in `docs/systems/simulation.md`.
- Tests: 96 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: route AI routines through `performAction`, add a HUD control for actions, and let the systems behind the planned actions land one at a time with owner-set numbers.

## 2026-12-30 — PR [#40](https://github.com/moseley0christian-rgb/aetherisles/pull/40) — Civic institutions

- Added `data/institutions.json` and `sim/institutions.js`: each tribe founds one civic body per age once the world reaches that age and the tribe has members. Foundings live on `state.institutions` with the earliest living member as holder and a chronicle line. No RNG is drawn and no stock, morale, or war value is read or changed.
- `sim/state.js` boots `institutions`; `sim/step.js` runs the step after civilizations and before disasters.
- Added `test/sim/institutions.test.js`, `docs/systems/institutions.md`, the systems index row, and the step-order entry in `docs/systems/simulation.md`.
- Tests: 93 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: save validation for the fields added after PR #35 (`history`, `nextHistorySeq`, `institutions`), then route AI routines through `performAction` and give institutions owner-set effects.

## 2026-12-30 — PR [#41](https://github.com/moseley0christian-rgb/aetherisles/pull/41) — Strict save shape check

- `sim/save.js` now requires `history`, `nextHistorySeq`, and `institutions` in every saved state. The earlier conditional checks for `history` / `nextHistorySeq` are gone, and `institutions` is checked for the first time.
- `test/sim/save.test.js` covers missing or malformed values for all three fields; `saveState` also throws when `nextHistorySeq` is absent.
- `docs/systems/simulation.md` names the required history and institution fields in "Save and load".
- Tests: 120 pass, 0 fail. Baseline on `main` (`225fbec`) was 120 pass, 0 fail.
- Next: update `docs/HANDOFF.md` and `docs/ROADMAP.md` for the merged PRs #35–#41, then route AI routines through `performAction`.

## 2026-12-30 — PR [#42](https://github.com/moseley0christian-rgb/aetherisles/pull/42) — AI work routine through `performAction`

- `sim/citizens.js`: the AI work phase now chooses its target through `performAction('work')`; sleep and leisure still pick their targets directly. AI picks pass an empty event list, so they add no chronicle or history line. If the action is not ready, the AI falls back to the old pick.
- `sim/actions.js` and `sim/citizens.js` now import each other; the cycle is call-time only and is noted in a comment.
- Added a test in `test/sim/actions.test.js` that the first AI work pick equals `performAction('work')` and adds no chronicle line. Updated `docs/systems/actions.md` and `docs/systems/citizens.md`.
- Tests: 121 pass, 0 fail. Baseline on `main` (`225fbec`) was 120 pass, 0 fail. The 1800-step quiet and active state hashes did not change.
- Next: update `docs/HANDOFF.md` and `docs/ROADMAP.md` for the merged PRs, then add a page control for the `act` command.
## 2026-12-30 — PR [#43](https://github.com/moseley0christian-rgb/aetherisles/pull/43) — Status docs update

- `docs/HANDOFF.md`: the custom-art pass (PR #34) is marked merged at `ed2763d`. Added table rows and "What is done" bullets for PRs #35–#40, rows for the open PRs #41 and #42, and updated "What is next" and the "Known issues" note about saving.
- `docs/ROADMAP.md`: the intro and the Phase 5 status now list PRs #34–#40 as merged with their SHAs and PRs #41–#42 as open for review.
- No code, data, or test file changed. No new owner decision, so no ADR is added.
- Tests: docs only. Full suite on `main` (`225fbec`): 120 pass, 0 fail. PR #42's branch adds one test (121 pass, 0 fail).
- Next: add a page control for the `act` command, then plan the next framework layer with owner-set numbers.
## 2026-12-31 — PR [#44](https://github.com/moseley0christian-rgb/aetherisles/pull/44) — Page controls for citizen actions

- `src/main.js`: while the player possesses a citizen, the phone life bar gets one button per ready action in `data/actions.json` (`Work`, `Socialize`). Each button queues `{ type: 'act', citizenId, action }` for the possessed citizen, so it uses the same `act` command and the same toasts as the sim.
- `src/main.js`: desktop keys `G` (`work`) and `R` (`socialize`) queue the same `act` command. Pressed outside possession they show the toast `Assume a life to …`. The keys live in `ACTION_KEYS`; the ready list comes from the data table.
- `src/style.css`: the action buttons show only in possession. On a phone the life bar wraps to a second row at the right and stays clear of the walking stick.
- `index.html`: the desktop legend names `G` work and `R` socialize while assumed.
- `test/browser/smoke.mjs`: checks `G` work on desktop (`takes up today's calling` line), and that phone possession shows both action buttons on screen and clear of the stick, hidden in god view.
- `docs/systems/actions.md`: new "Page controls" section; the "no page button" note is gone.
- Tests: no sim file changed. Full suite `node --test test/sim/*.test.js`: 120 pass, 0 fail. The browser smoke check runs in CI only (`npm run test:browser`).
- Next: owner-set rules for the planned actions and framework effects. Update `docs/HANDOFF.md` and `docs/ROADMAP.md` after the open PRs #41–#43 merge.

## 2026-12-31 — PR [#45](https://github.com/moseley0christian-rgb/aetherisles/pull/45) — Owner decisions from 31 Dec 2026

- Added `docs/decisions/0009-owner-decisions-31-dec-2026.md` to record the owner's answers to the 24 open questions: possession open at every age, close follow camera kept, a possessed citizen waits for the player, `G` / `R` kept, sleep and leisure join the action list, every action gets a real effect, persona needs and traits affect behaviour, institutions pass to the next living member with a small bonus, a Save button, visible boats and airships, ageing and old-age death from age 0, callings that produce real resources, slow starvation at food 0, Harvest reads the fields, shrines removed, sky isles far from the main island, single player for now, and task god powers with real materials and visible progress. UE5 stays the long-term goal.
- `docs/HANDOFF.md`, `docs/ROADMAP.md`: PRs #41–#44 recorded as merged (`a64447f`, `44928e3`, `06622f7`, `ec49958`). "What is next" points at ADR 0009 and the first rule pieces.
- `docs/feature-inventory.md`, `docs/systems/actions.md`, `citizens.md`, `powers.md`, `trade.md`, `world.md`, `simulation.md`: open questions the owner answered now cite ADR 0009. No rule, number, or page file changed.
- Tests: full suite `node --test test/sim/*.test.js` on this branch: 121 pass, 0 fail.
- Next: first rule piece from ADR 0009 — Harvest wired to the field records, with the yield placeholder in `data/powers.json`.

## 2026-12-31 — PR [#45](https://github.com/moseley0christian-rgb/aetherisles/pull/45) (follow-up) — Follow-up owner answers: age subtitles and the god camera

- The owner answered the two open questions from ADR 0009 on 31 Dec 2026. Q20: all eleven age subtitles become real systems, each in the age it describes. Q22: the god camera moves further, so the `168` focus clamp drops. The desktop chronicle default was not part of the reply and stays closed.
- `docs/decisions/0009-owner-decisions-31-dec-2026.md`: records both answers and adds the planned system per age (Stone to Future) with `[OWNER DECISION]` numbers.
- `docs/systems/resources.md`, `docs/systems/world.md`, `docs/systems/trade.md`, `docs/feature-inventory.md`, `docs/HANDOFF.md`, `docs/ROADMAP.md`: the open subtitle and camera-clamp questions now cite the answer; no rule, number, or page file changed.
- Tests: docs only. Full suite `node --test test/sim/*.test.js` on this branch: 121 pass, 0 fail.
- Next: all remaining ADR 0009 rules land together in larger PRs: life rules, action effects, world and page, age systems, and god tasks.

## 2026-12-31 — PR [#46](https://github.com/moseley0christian-rgb/aetherisles/pull/46) — AI sleep and leisure through quiet catalog actions

- `data/actions.json`: added `sleep` and `leisure` as ready, quiet actions (`quiet: true`). Quiet actions add no chronicle line and get no page button or desktop key.
- `sim/actions.js`: `performAction` now runs the `sleep` and `leisure` effects through `sendToSleep` and `sendToLeisure` in `sim/citizens.js`.
- `sim/citizens.js`: the AI routine now sends work, sleep, and leisure all through `performAction`; the direct `pickTarget` call stays only as a fallback. Sleep and leisure targets, copies, waits, and RNG draws are unchanged.
- `src/main.js`: the life bar and desktop keys list only ready, non-quiet actions, so the page controls stay `Work` / `Socialize` and `G` / `R`.
- Added a test in `test/sim/actions.test.js` that the first AI sleep and leisure picks equal `performAction('sleep')` / `performAction('leisure')`, add no event, chronicle, or history row, and reproduce today's citizen state.
- Updated `docs/systems/actions.md` and `docs/systems/citizens.md`.
- Tests: 122 pass, 0 fail. Baseline on `main` (`ec49958`): 121 pass, 0 fail. The 1800-step quiet state hash stays `e738993f7508d273`.
- Next: Harvest wired to the field records, with the yield placeholder in `data/powers.json`.
## 2026-12-31 — PR [#47](https://github.com/moseley0christian-rgb/aetherisles/pull/47) — Citizen life rules

- `data/life.json`, `sim/life.js`: ageing, old-age death, births at age 0, slow starvation at food 0, and need drift. All new numbers are `[OWNER DECISION]` placeholders.
- `data/callings.json`, `sim/callings.js`, `sim/actions.js`: calling yields on `performAction('work')` change food, faith, or the calling's resource; AI work stays quiet.
- `sim/persona.js`, `sim/citizens.js`, `data/citizens.json`: low needs lower the mood target; traits nudge work versus quiet socialize.
- `sim/institutions.js`, `data/institutions.json`: a seat passes to the next living member of the tribe; each body adds a small themed bonus each step.
- `sim/powers.js`, `data/powers.json`: Harvest reads standing field records in reach, adds `yieldPerField` per field (up to `maxFields`), and fails with `no-fields` when the brush covers no field.
- `sim/state.js`, `sim/save.js`: `starveTimer` joins the state and the strict save checks.
- `test/sim/life.test.js`: 26 tests for the new rules. `test/sim/stage2.test.js` and `test/sim/world-health.js` follow the new Harvest rule and fractional ages.
- `docs/systems/{citizens,powers,institutions,actions,resources}.md`: new sections for life, calling yields, institutions, and Harvest.
- Tests: full suite `node --test test/sim/*.test.js` in the branch worktree: 147 pass, 0 fail. Browser smoke was not run locally (no Chrome); the branch frames a field before the Harvest cast in `test/browser/smoke.mjs`.
- Next: merge PR #46 (quiet actions) first; both touch `sim/citizens.js` `chooseRoutine`.

## 2026-12-31 — PR [#47](https://github.com/moseley0christian-rgb/aetherisles/pull/47) review fixes

- Harvest smoke returns to god view, aims a field, and snaps the camera, so the centre tap lands on farmland. After release the page is in watch mode, and the close camera was still looking at the citizen.
- A living institution holder keeps the seat. Succession runs only when that holder is gone.
- A trait socialize sets the work wait, so a citizen does not talk again on the next step.
- Tests after the review fixes: 148 pass, 0 fail. Browser smoke passed, including Harvest on a field.
- Next: keep these rules when later PRs merge.

## 2026-12-31 — PR [#48](https://github.com/moseley0christian-rgb/aetherisles/pull/48) — Real effects for every citizen action

- `data/actions.json`, `sim/actions.js`: `build`, `trade`, `steal`, `campaign`, and `vote` are ready and each changes real state: a new house paid from stock, goods and coin traded with a partner, food and coin stolen with a relation hit, and support, ballots, and office holders in the tribe's newest institution. Every number is a `[OWNER DECISION]` placeholder.
- `sim/growth.js`: `tryGrow` takes optional `cost` and `ignorePop`; the default path and its draws are unchanged.
- `src/main.js`, `src/style.css`, `index.html`: a `More` button in the phone life bar opens the five new actions; desktop keys `B`, `T`, `X`, `C`, `V` queue the same `act` command. `G` and `R` stay.
- `test/sim/actions.test.js`: the old planned-action test is replaced by twelve tests for the five effects (stock moves, outcomes, possessed `act`, save round trip).
- `docs/systems/{actions,building,civilizations,institutions,simulation}.md`: updated for the real effects.
- Tests: full suite `node --test test/sim/*.test.js`: 127 pass, 0 fail. Browser smoke runs in CI only and was not run locally; the page was not viewed.
- Next: the AI routine still picks `work` and `socialize`; persona nudges for the five new actions can follow.

## 2026-12-31 — PR [#49](https://github.com/moseley0christian-rgb/aetherisles/pull/49) — Far sky isles, shrines removed, camera moves further, Save button

- `data/islands.json`, `sim/sky.js`, `sim/place.js`, `sim/interact.js`: the four sky isles sit far from the main island (placeholder positions marked `[OWNER DECISION]`), not above it. The skyway pads still cycle between isles.
- Shrines removed: `skyShrines`, `skyShrineCount`, and `pilgrimDone` leave `sim/state.js` and `sim/save.js`; shrine effects, events, HUD copy, meshes, and light leave `sim/interact.js`, `sim/sky.js`, `src/world.js`, and `src/main.js`. `SAVE_VERSION` is `2`; old saves are rejected with a clear error.
- Camera: `godFocusClamp` 168 is dropped from `data/trade.json` and `src/main.js`; with the sky open the god camera pans freely to the far isles (zoom `34..560`, far plane `1200`), before the sky opens it stops at the main-isle edge. The sky-open view snaps to the first open isle.

## 2026-12-31 — PR [#49](https://github.com/moseley0christian-rgb/aetherisles/pull/49) review fixes

- ADR 0009 says the zoom limits stay. Restored god zoom `34..360` and the camera far plane `950`. The dropped `168` focus clamp is what lets the camera reach the far isles.
- Save: `#save-btn` in the god controls row calls `sim/save.js` and downloads `aether-isles-day-<day>.json`; `AuraSlice.actions.save()` exposes it to the smoke check.
- Vessels: confirmed real visible boats and airships that move along their sim routes; locked with tests.
- Tests: full suite `node --test test/sim/*.test.js`: 123 pass, 0 fail. Shrine tests in `stage2`, `constants`, `content`, `save`, `trade`, and `world-health*` now follow the new rules. Browser smoke was not run locally (no Chrome); the page was not viewed.

## 2026-12-31 — PR [#50](https://github.com/moseley0christian-rgb/aetherisles/pull/50) — Real systems for all eleven age subtitles

- `data/technologies.json`, `sim/technology.js`: every age has a real system that switches on from its index on. Stone adds hearth mood and foraging food; Neolithic fields and village stock; Bronze metalwork yields; Iron coin and larger war squads; Classical ideas and a Great Wonder per tribe; Medieval defense and cathedral faith; Renaissance science and faster vessels; Industrial steel, factories, steam, and cargo; Sky Mastery lift crystals and larger airships; Modern energy, comfort, and flight; Future arcologies (housing cap 78 to 90) and living stars. Every number is a `[OWNER DECISION]` placeholder.
- `sim/state.js`, `sim/step.js`, `sim/citizens.js`, `sim/civs.js`, `sim/trade.js`, `sim/powers.js`, `sim/save.js`: `state.tech` joins the state and strict save checks; `populationCap(state)` is the birth cap; step, war squads, raids, vessel speed and cargo, and New Life read the age effects.
- `test/sim/technology.test.js`: 15 tests for the table, unlock by age, each age's real effect, determinism, and save round trip.
- `docs/systems/technology.md`, `docs/systems/resources.md`: the eleven systems, effects, and placeholders.
- Tests: full suite `node --test test/sim/*.test.js`: 136 pass, 0 fail. `data/ages.json` timing and `DAY_LENGTH` are unchanged.
- Next: the view still only recolors and scales houses by age; wonders, smokestacks, and arcologies wait for an art pass.

## 2026-12-31 — PR [#50](https://github.com/moseley0christian-rgb/aetherisles/pull/50) review merge

- Merged PR #49 into this branch so the age systems land after the far sky isles, shrine removal, and Save button. `updateMood` keeps the life-rule need penalty and adds the age mood bonus. Save version stays `2`, shrines stay gone, and `state.tech` stays in the strict save check.
- Tests after the merge: full suite `node --test test/sim/*.test.js`: 172 pass, 0 fail. Hands-off Future arrives around 24 minutes on three seeds. `data/ages.json` is unchanged.

## 2026-12-31 — PR [#51](https://github.com/moseley0christian-rgb/aetherisles/pull/51) — God task powers: dig a river, build a house, mine a mountain

- `data/tasks.json`, `sim/tasks.js`, `sim/commands.js`, `sim/state.js`: the `{type:'task', kind, x, z}` command validates the site and starts one real task on `state.tasks` (`dig_river`, `build_house`, `mine_mountain`). `canals`, `mines`, and `nextTaskId` join the state, strict save checks, and save tests. Every rate, cost, and quota is a `[OWNER DECISION]` placeholder.
- `sim/step.js`, `sim/citizens.js`: free AI main-isle citizens walk to the site and work; stock short of the cost is gathered first, then the cost is paid from real tribe stock. Chronicle lines mark start, gathering, and finish.
- Results: `build_house` raises a real house (`sim/growth.js` `raiseHouseAt`); `mine_mountain` adds a mine record and yields real stone up to its quota; `dig_river` adds a canal record (`sim/canals.js`) that counts as water for building pads and adds real food each second. `sim/layout.js` checks canals for pads.
- Page: three Tools-tab task buttons arm a task, tap or drag queues the command; `#task-strip` shows active task progress; `src/world.js` draws the site ring/fill and canal water.
- `test/sim/tasks.test.js`: tests for validation, each task's real result and stock move, progress state, determinism, and save round trip.
- `docs/systems/{tasks,powers,simulation,building,citizens}.md`: task rules, numbers, and page controls.
- Tests: full suite `node --test test/sim/*.test.js`: 128 pass, 0 fail. Browser smoke was not run locally (no Chrome); the page was not viewed.

## 2026-12-31 — PR [#51](https://github.com/moseley0christian-rgb/aetherisles/pull/51) review fixes

- Possessing a task worker left `taskId` set. After release the citizen stayed marked, the AI skipped them, and they never rejoined the crew.
- Merged PRs #45–#50 into this branch so god tasks land last. Save version is `3` because the task fields are required. Version `2` saves are rejected with a clear error.
- A citizen on a god task still drifts needs and mood. The task walk skipped the AI update, and that update is where those life rules run.
- Assuming a life clears an armed god task, so the task banner does not stay up during possession. Phone Tools buttons are a little narrower so Mine Mountain stays reachable.

## 2027-01-01 — Merge `main` after PR #45 into `sim/god-tasks`

- PR #45 was squash-merged to `main` at `0a50162`. That commit was merged into `sim/god-tasks` with a merge commit. The conflicts were docs only: `docs/FREEBUFF-LOG.md`, `docs/HANDOFF.md`, `docs/ROADMAP.md`, and the system pages. The branch already held the implemented rules, so those pages keep the branch text. Status lines now say PR #45 is merged and that PR #51 contains #46–#50.
- No rule, number, or page file changed in this merge.

## 2027-01-01 — Age landmarks and the far-isle discs

- Built landmarks for the age systems that had no mesh: Great Wonder, castle, cathedral, observatory, smokestack, lift crystal, lamp, arcology, and living star. Most pieces come from Kenney Castle Kit and Fantasy Town Kit (CC0). The living star, arcology, and modeled accents are original. `src/age-view.js` places them from the era and the wonder records, and steps a landmark aside when a house, tree, or the river already occupies the spot. No balance number changed.
- The lower-world blobs and the high clouds sat in the same ring as the far sky isles, so they read as flat grey and teal discs around those isles. Both rings now stay under and around the main island. The lower world also hides once the camera leaves the main isle, because those blobs still read as discs from a far sky-isle view. Sky-isle mist planes are smaller.
- `docs/FIXES.md` is not in this repository.
- Phone god view now shows the same on-screen stick used for walking. It pans the god camera, scales with zoom and stick push, and stays clear of the dock. The stick hides while a power or task is armed, and possession keeps the walking stick. Once the sky opens, the pan clamp follows the isles that are open, so the stick can reach a far sky isle. Single-finger drag orbits a little farther per pixel. Two fingers pinch, twist, and pan.
- Trees and tall jungle plants that stood on a landmark pad are hidden in the view, so an observatory, stack, or lift crystal is not buried in foliage. Landmarks sit on the outer side of each tribe home, clear of the house cluster. Landmark close-ups pull the god camera back and look down, so a house roof does not fill the phone frame. No rule number changed.
- PR #51 merged to `main` at `20e6c9b`. PR #49's sky, shrine, camera, and Save work is already on `main`; the leftover `world/sky-and-page` commit only drops a blank line that `main` already lacks.

## 2027-01-01 — Tasks tab and later god tasks

- Live iPhone portrait after PR #51 showed Dig River and Build House, and cut Mine Mountain off a sideways-scrolling Tools row that also held Magnet. The tab is now Tasks, Magnet sits on Nature, and the task buttons wrap so they stay on screen.
- Added Plant Forest, Clear Land, Dig Well, Build Farm, Build Dock, Build Road, Build Bridge, Build Temple, and Build Wall. Each uses the same point, gather, progress, and world-change loop. Farm opens at Neolithic, dock at Neolithic, road and bridge at Iron, temple at Classical, wall at Medieval. Raise Hill and Flatten wait: terrain height is still the seed function. Every new number is a `[OWNER DECISION]` placeholder in `data/tasks.json`. Save version is `4`.

## 2027-01-02 — PR [#55](https://github.com/moseley0christian-rgb/aetherisles/pull/55) — Terraforming: editable terrain height and Raise Hill, Lower, and Flatten

- `sim/terrain.js`: `groundHeight(x, z, edits)` layers saved `state.terrainEdits` on top of the seed height (flat top inside `inner`, smooth falloff to `radius`); `raise` adds, `lower` cuts down to `floor`, `flatten` lerps toward `height`. New `heightAt` and `slopeAtState` helpers. `sim/citizens.js`, `powers.js`, `interact.js`, `trade.js`, `growth.js`, `layout.js`, `place.js`, and `tasks.js` read the edited height.
- `data/tasks.json`, `sim/tasks.js`: `raise_hill`, `lower_land`, and `flatten_land` tasks with `[OWNER DECISION]` placeholders. A finished task appends a real terrain edit, resamples citizens inside it, and blocks later sites that overlap. `maxTerrainEdits` caps the list with a `full` refusal.
- `data/powers.json`, `src/main.js`, `index.html`: a new Land tab holds the three terrain god tools and uses the existing arm, tap, and drag path on desktop and touch.
- `src/world.js`: the terrain mesh vertices and normals rebuild when `state.terrainEdits` changes; `world.groundHeight` includes the edits, so works, effects, and the aim ring sit on the new ground.
- `sim/state.js`, `sim/save.js`: `state.terrainEdits` joins the state and the strict save checks; save version `5` rejects version `4` saves.
- `test/sim/terrain-edit.test.js`: 5 tests for the height function, site gating, each task's real edit, save round trip, and house-pad slope. `tasks.test.js` and `save.test.js` follow the new kind list and save version.
- `test/browser/smoke.mjs`: expects the Land tab and checks its three buttons on desktop, portrait phone, and landscape phone, plus arming Raise Hill on touch.
- Docs: `docs/systems/tasks.md`, `world.md`, `simulation.md`, `HANDOFF.md`, `ROADMAP.md`.
- Tests: full suite `node --test test/sim/*.test.js` on this branch: 190 pass, 0 fail. Browser smoke was not run locally (no Chrome in the sandbox); the page was not viewed.
- Stacked on PR #53 (`cursor/god-tasks-more-d5d5`), which is stacked on PR #52. Never merge either base branch by itself. Next: art polish on the age landmarks, then more data-driven god powers.

## 2027-01-02 — PR [#56](https://github.com/moseley0christian-rgb/aetherisles/pull/56) — Age landmark polish: room from houses and readable plaza lamps

- `src/age-view.js`: landmark placement now fits each mesh footprint (`PADS` radii from the GLB bounds) and searches outward from the tribe home for clear ground. It keeps a 4 m room margin from houses, fields, roads, river, canals, sites, and task works (mines, wells, farms, docks, temples, walls, planted groves, grown houses), stepping the margin down only when the world is too dense. Placements are cached and rebuilt only when era, tribes, wonders, buildings, roads, canals, or task works change. The old placement fell back inside house clusters (0.6–7 m from house centres); the new plan keeps every landmark at least 8 m from any house centre and usually more.
- Plaza lamps: eight instead of six, scale `1.7` to `2.6`, placed in clear spots around the plaza with a warm glowing core and halo that brightens at night. Landmark rows now carry a clearing radius so `clearFoliageNear` clears only around each pad instead of a 26 m circle.
- `src/main.js`: `lookLandmark` also returns lamp count and scale. `test/browser/smoke.mjs` checks every landmark has room from houses (house centre gap `>= 8` m) and the lamp ring has at least 6 lamps at scale `>= 2.4`.
- View only: `sim/` is untouched and no balance number changed. No binary file under `assets/` changed.
- Tests: `node --check` passed on the changed files. No Chrome in the sandbox, so `npm run test:browser` and the page view were not run locally; CI runs the browser smoke check.
- Stacked on PR #55 (`freebuff/terraforming`). Next: more WorldBox-style data-driven god powers with phone controls.

## 2027-01-02 — PR [#57](https://github.com/moseley0christian-rgb/aetherisles/pull/57) — Five more data-driven god powers with phone controls

- `data/powers.json`, `sim/constants.js`, `sim/powers.js`: added Bounty (`bounty`, Miracles), Restore (`restore`, Miracles), Bloom (`bloom`, Nature), Wildfire (`wildfire`, Wrath), and Tempest (`tempest`, Wrath). All are area powers with cooldown and Faith cost placeholders in `data/powers.json` and `_ownerDecision` notes. `POWER_LIST` is 17 entries; the tabs now hold 5, 6, and 6 buttons.
- Bounty gives each main-isle tribe whose home or people are inside the brush real stock (`food`, `wood`, `stone`, `wealth`, clamped to `CIV_RULES.stockMax`) and morale, lifts citizens' mood, and advances progress; no tribe in reach is refused. Restore mends damaged and collapsed works by `repair`, lifts blight, douses wildfires touching the brush, eases citizens, adds Faith and progress; nothing in reach is refused. Bloom scatters 5 spirit blooms under the cap 28, lifts mood, advances progress; a full bloom cap is refused. Wildfire adds a real `wildfire` disaster with the `data/disasters.json` wildfire duration, intensity, pulse, spread, and damage and the brush radius; it is refused at `maxActive` disasters. Tempest drops 3 lightning bolts at fixed points, kills inside the brush-scaled smite radius, lifts survivors, adds Faith and progress, and damages squads.
- `sim/commands.js`: refusal toasts for `blooms-full`, `no-tribe`, `nothing`, and `disaster-full`.
- `test/sim/god-powers-more.test.js`: 10 tests for the table, each power's real effect, caps and refusals, failure toasts, and replay. `test/sim/god-powers.test.js` follows the new `POWER_LIST`.
- `test/browser/smoke.mjs`: Wrath and Miracles tab lists updated, a desktop Bloom cast, every power button checked on-screen for all three tabs on portrait and landscape phones, and Bounty armed on touch.
- `docs/systems/powers.md`: new rows, failure rules, and the section for the five powers.
- Tests: focused sim run (38 pass, 0 fail) for the power, constants, content, save, and stage2 files. Full `npm test` was started in the background. No Chrome in the sandbox, so `npm run test:browser` and the page view were not run locally; CI runs the browser smoke check.
- Stacked on PR #56 (`freebuff/landmark-polish`). Next: citizen story view over `state.history`.

## 2027-01-02 — PR [#58](https://github.com/moseley0christian-rgb/aetherisles/pull/58) — Citizen story view over the history ledger

- `sim/history.js`: `formatHistoryEvent` and `recordHistory` keep optional `citizenId` and `civId` tags on chronicle and birth rows; version 5 saves still load because the fields are optional. New `citizenStory(state, citizenId, limit = 30)` returns one citizen's tagged rows from their birth row onward plus the era and milestone rows in their lifetime, oldest first.
- Tagged sources: births (`sim/citizens.js`, New Life in `sim/powers.js`), possessed deeds (`sim/actions.js`: work, socialize, build, trade, steal, campaign, vote), skyway steps, bloom gathering, altar offerings and sky talk (`sim/interact.js`), old-age and starvation deaths (`sim/life.js`), disaster deaths (`sim/disasters.js`), war clash deaths (`sim/civs.js`), and the lightning, tempest, and meteor lines that name a victim (`sim/powers.js`).
- Page (`index.html`, `src/style.css`, `src/main.js`): Story button in the citizen card opens a view-only panel listing the newest entry first (`Born`, `Deed`, `New age`, `Milestone`, `World`); opening or closing queues no command. Phone layout included.
- `test/sim/citizen-story.test.js`: 5 tests. `test/browser/smoke.mjs`: desktop story open/close with work deed check and unchanged sim, plus portrait phone Story button/panel check.
- Docs: `docs/systems/simulation.md` and `docs/systems/citizens.md`.
- Tests: 30 pass focused (story, history, actions, save); full `npm test` passed; CI sim passed, browser runs on the PR. No Chrome in the sandbox, so the page was not viewed locally.

## 2027-01-02 — PR [#59](https://github.com/moseley0christian-rgb/aetherisles/pull/59) — Sky visits and active sky-isle life

- New `data/sky.json` and `sim/sky-life.js`: after Iron, one wave per `visits.interval` sends one seeded main-isle AI citizen to walk to the Skyport, stay on an open sky isle for `visits.stay`, wander near its home glade, and return. At most `visits.maxVisitors` away at once; visitors count toward the main-isle birth cap; assuming a visitor cancels the trip; departure, arrival, and return write tagged history rows.
- Sky residents follow work, leisure, and sleep routines on their own isle: forage adds `residents.forageFood` to their tribe's food stock (clamped to `stockMax`), leisure lifts nearby mood, sleep rests near home. Waits, radii, and mood gains are placeholders in `data/sky.json`.
- `sim/citizens.js`, `sim/step.js`, `sim/state.js`, `sim/save.js`: main AI steers to the Skyport during visits, sky AI delegates to `stepSkyResident`, `stepSkyVisits` runs before `stepCitizens`; save version `6` adds required `skyVisitWave` and rejects version `5`; `test/sim/save.test.js` updated.
- `test/sim/sky-life.test.js`: 6 tests. Docs: `docs/systems/trade.md` new section and placeholder table; `docs/systems/citizens.md`; `docs/systems/simulation.md`.
- Tests: focused 18 pass (sky-life, save, trade); full `npm test` passed (EXIT 0, 0 fail). No Chrome in the sandbox; CI runs the browser smoke check.

## 2027-01-02 — PR [#60](https://github.com/moseley0christian-rgb/aetherisles/pull/60) — Reputation, election reactions, and tribe laws for possessed deeds

- New `data/consequences.json` and `sim/consequences.js`: possessed-citizen deeds move optional `citizen.reputation` (start 50, 0..100; work 0, socialize +1, build +5, trade +3, steal -8, campaign +2, vote +2, offering +4). AI citizens and gods do not change standing. `applyDeed` is called from `sim/actions.js` and the altar offering in `sim/interact.js`.
- Elections: `campaignBonusFor` adds rounded support (respected +1, disgraced -1, clamped -2..+2); a campaign adds `action.support + bonus` (never below 0) and only records `campaignerId` on a positive gain. `voteWeightFor` adds ballots for respected voters (2 at 75+, 3 at 100; minimum 1).
- Laws: crossing `respectedAt` (70) passes `civic_charter` (Civic Charter, mood +0.01/s); crossing `disgracedAt` (30) passes `harsh_codes` (Harsh Codes, mood -0.02/s) and recalls a seated holder to the highest-standing living member, resetting support and ballots. Law fields `law`, `lawDay`, `lawBy` sit on the tribe's newest institution row; one law per tribe. `stepConsequences(state, dt)` runs in `sim/step.js` after `stepInstitutions` and applies law bonuses through the new exported `applyBonus` in `sim/institutions.js` (negative amounts apply too).
- `src/main.js`: Story panel header shows `Standing` and refreshes with it; `test/browser/smoke.mjs` checks the header shows `Standing` on desktop.
- Docs: new `docs/systems/consequences.md`; updated `docs/systems/actions.md`, `docs/systems/institutions.md`, `docs/systems/simulation.md`, `docs/systems/citizens.md`, `docs/systems/README.md`.
- Tests: new `test/sim/consequences.test.js` (7 tests). Focused run 31 pass, 0 fail; full `npm test` passed (217 pass, 0 fail, EXIT 0). No Chrome in the sandbox; CI runs the browser smoke check.

## 2027-01-02 — PR [#61](https://github.com/moseley0christian-rgb/aetherisles/pull/61) — Headless bug-hunt fixes and save migration

- Headless probes: full hands-off runs for seeds 7 and 11 reach Future (era 10) at step 90001 (1500 s sim) with no NaN, no out-of-bounds main-isle citizens, and no `bandViolations` flags after the fixes; seeded chaos runs (every power, task, possession action, save/load) on seeds 7 and 3 finished with 0 problems.
- `sim/tasks.js`: `mine_mountain` now completes on a full stone stock (progress follows the work meter; excess stone is not counted; `mine.remaining` becomes 0; crew released). Task workers whose direct line is blocked by a house try both sides and pick the reachable point closest to the site, so far sites are reachable.
- `sim/citizens.js`: `setPlayer` sends a possessed sky-isle resident or visitor home with `sendHome` and parks them near the plaza instead of leaving them off the main isle.
- `sim/trade.js`: `settleTrade` limits the buyer's purchase to its remaining room under `stockMax`, clamps returned cargo and coin, and never pushes either side over the ceiling.
- `sim/consequences.js`: `recallHolder` recalls a disgraced holder from every civic body they hold in the tribe, emitting one event per seat.
- `sim/save.js`: `OLDEST_SAVE_VERSION = 1` and `migrateSaveState(state, version)` upgrade version 1–5 saves to version 6 (drop removed shrine fields, fill missing cooldowns, history, institutions, tech, persona fields, and later task/work/terrain/sky-visit arrays). `loadState` migrates older saves before validation; unknown versions still throw. New ADR `docs/decisions/0010-save-migration.md` replaces the reject-old-saves rule from ADR 0009. `SAVE_VERSION` stays 6.
- Tests: added regression tests in `test/sim/tasks.test.js`, `sky-life.test.js`, `trade.test.js`, `consequences.test.js`, and `save.test.js`. Focused run 44 pass, 0 fail. Full `npm test` 223 pass, 0 fail.
- Docs: `docs/HANDOFF.md`, `docs/ROADMAP.md`, `docs/systems/simulation.md`, `tasks.md`, `trade.md`, `citizens.md`, `consequences.md`, and `docs/decisions/0010-save-migration.md`. No page change. No Chrome in the sandbox, so `npm run test:browser` and the page were not run locally; CI runs the browser check.

## 2027-01-02 — PR [#62](https://github.com/moseley0christian-rgb/aetherisles/pull/62) — God powers scale to 42 (weather, wildlife, terrain paint)

- `data/powers.json`: 25 new data-driven powers: Miracles add Festival, Oracle, Feast, Accord, Benediction; Nature adds Snow, Mist, Storm, Sunbreak, Herd, Flock; Wrath adds Swarm, Deluge, Pestilence, Hail, Sinkhole, Tornado; Land adds Meadow, Sands, Frost, Forest, Rocks, Water, Lava, Volcano. Every number is an `[OWNER DECISION]` placeholder.
- New `data/nature.json` and `sim/nature.js`: weather state (`snow`, `fog`, `storm` timers and per-second food/faith/mood rates), roaming wildlife (`deer`, `birds`, `locusts` with lifetime, seeded `wildlifeRng`, locust food drain, cap 48), terrain painting (`kind: 'paint'` edits with `surface`, biome/depth extras, `surfaceAt`, `paintBlocked`, terrain edit cap 64) and lava mood hazard.
- `sim/powers.js`: `applyExtendedCast` resolves the new effects from each row's `effect` field; `castFailure` adds `wildlife-full` and `edits-full` refusals, plus Accord's `no-tribe` and Pestilence's `disaster-full`. `sim/commands.js` adds their toasts. `sim/terrain.js` lowers ground under water paint. `sim/layout.js` (`buildingSiteOk`) keeps grown houses off painted water, rocks, and lava. `sim/state.js` and `sim/step.js` add the new state and step calls.
- `sim/save.js`: `SAVE_VERSION` is `7`; required fields add `weather`, `wildlife`, `nextWildlifeId`, and `wildlifeRng`; `migrateSaveState` fills them for versions 1–6. ADR 0010 updated. Existing save version assertions in tests moved to 7.
- Page: no `src/`, `index.html`, or CSS change. Buttons are built from `POWER_CATEGORIES`/`POWERS`; the Miracles, Nature, and Wrath tabs now show 10/12/12 powers and the Land tab shows 8 paint powers above the 3 terrain tasks. `test/browser/smoke.mjs` updates the tab lists and scrolls each phone button into view before measuring it. The view does not draw animals, painted surface colors, or weather; that needs a separate visual pass. No Chrome in the sandbox, so `npm run test:browser` and the page were not viewed locally.
- Tests: new `test/sim/god-powers-scale.test.js` (20 tests: registry, every new power, weather/wildlife, paint blocking and height, save round-trip, v6 migration). Focused runs: 72 pass and 87 pass, 0 fail. Full `npm test` result is in the PR.
- Docs: `docs/systems/powers.md`, new `docs/systems/nature.md`, `docs/systems/README.md`, `docs/systems/simulation.md`, `docs/decisions/0010-save-migration.md`, `docs/HANDOFF.md`, `docs/ROADMAP.md`.

## 2027-01-02 — PR [#63](https://github.com/moseley0christian-rgb/aetherisles/pull/63) — Careers, crime with witnesses, relationships, and history consequences

- `data/careers.json` and `sim/actions.js`: five careers (Carpenter, Farmer, Trader, Guard, Priest) with a work loop through the shared `work` action: each shift adds one to `citizen.careerProgress`; at `workNeeded` (3) the trade pays its job yield once through `applyBonus`, lifts mood, increments `careerJobs`, and adds a tagged chronicle line. `work` for citizens without a career is unchanged, so existing AI pacing is untouched. New `vocation` action takes up or cycles a trade; `{type:'act', citizenId, action:'vocation', career}` picks an explicit trade (`career` validated as a string, `bad-career`).
- `data/relationships.json`: mutual bonds in optional `citizen.bonds`; `socialize` adds `talkBond` (1) and `befriend` adds `befriendBond` (2), clamped to `max` (20), with one `become friends` chronicle row at `friendAt` (6). `befriend` reaches the nearest other main-isle citizen within `reach`.
- `data/actions.json`: new `theft` and `burglary` actions with `[OWNER DECISION]` placeholders for reach, goods, search radius, witness radius, witness mood, relation hit, and mood. `theft` takes food and coin from the nearest other-tribe neighbour's tribe; `burglary` robs the nearest other-tribe house within `searchRadius`. Anyone other than the actor within `witnessRadius` is a witness: seen crimes apply `theft_seen`/`burglary_seen`, lower witness mood, write `witness` memories, and emit a toast. The existing `steal` action is unchanged.
- `data/consequences.json` and `sim/consequences.js`: reputation deeds add `vocation` +1, `befriend` +2, `theft` -5, `theft_seen` -10, `burglary` -6, `burglary_seen` -12. New `standingTier` and actor-tagged chronicle rows when standing crosses into Respected, Disgraced, or back to Steady, joining the law, recall, campaign, and vote rows in the citizen story.
- Page: `src/main.js` adds four desktop key bindings only (`N` vocation, `O` befriend, `Z` theft, `U` burglary); the phone More panel buttons are generated from `data/actions.json`. Not viewed locally; no Chrome in the sandbox. `test/browser/smoke.mjs` expectations for basic buttons (Work, Socialize) are unchanged.
- Tests: new `test/sim/careers-crime.test.js` (11 tests). Focused run across careers-crime, actions, consequences, commands, stage2, persona, and save: 58 pass, 0 fail.
- Docs: `docs/systems/actions.md`, `docs/systems/consequences.md`, `docs/systems/simulation.md`, `docs/HANDOFF.md`, `docs/ROADMAP.md`.

## 2027-01-02 — PR [#64](https://github.com/moseley0christian-rgb/aetherisles/pull/64) — History with consequences and AI use of the shared actions

- `data/history.json`, `sim/history.js`: new `causeWindow` `[OWNER DECISION]` placeholder; chronicle rows keep an optional `path: true` flag. `citizenStory` now adds path rows tagged with the citizen's tribe (and marks them `path: true`); an actor's own path row stays `personal`.
- `sim/actions.js`, `sim/civs.js`: possessed `trade`, `steal`, `theft`, and `burglary` remember the actor, deed word, tribe, and time on the pair relation (`deedCitizenId`, `deedName`, `deedCivId`, `deedKind`, `deedElapsed`). `pathCauseFor(state, rel)` reads a fresh cause inside `causeWindow`; `pushPath` appends ` — after <name>’s <trade|theft|burglary>`, adds the actor `citizenId`/`civId` tags, and sets `path: true` on war declarations, bitter peace, alliances, trade pacts, and lapsed pacts. Exhausted wars, calm, and god-forced peace stay plain; AI deeds and gods set no cause.
- `data/ai-actions.json` (new), `data/careers.json`: AI choice placeholders (`vocationChance`, `befriendChance`, `crime.foodBelow`, `crime.traits`, `crime.theftChance`, `crime.burglaryChance`) and per-trade `roles` lists covering every calling.
- `sim/citizens.js`: `chooseRoutine` tries `tryAiVocation` (calling mapped to a trade, adopted through `vocation` and then worked through the shared `work` loop), `tryAiCrime` (hungry tribe plus `bold`/`crafty` trait, tries `burglary` then `theft`), and a `befriend` option inside the trait-nudged `trySocialize` roll. All AI picks pass an empty event list and hash rolls use a salt with the step count, so no RNG streams move. AI checks skip the possessed citizen.
- Page: `src/main.js` Story panel label adds `Tribe` for path rows that are not the citizen's own deed. One-line change, not viewed locally (no Chrome in the sandbox).
- Tests: new `test/sim/history-path.test.js` (7 tests) and `test/sim/ai-actions.test.js` (7 tests). Focused run: 14 pass, 0 fail.
- Docs: `docs/systems/simulation.md`, `docs/systems/civilizations.md`, `docs/systems/actions.md`, `docs/HANDOFF.md`, `docs/ROADMAP.md`.
