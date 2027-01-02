# Simulation loop, clock, commands, and invariants

`sim/step.js` advances one JSON state. `sim/clock.js` advances the day, cooldowns, age, food, and faith. `sim/commands.js` validates player actions and applies the ones the current phase and mode allow. `sim/state.js` builds the boot state. `sim/rng.js` is the only random source.

## Invariants

- The fixed step is `FIXED_DT` = `1/60` second of simulation time. `sim/` does not read wall-clock time. `Math.random`, `Date.now`, `performance.now`, and `requestAnimationFrame` stay out of `sim/`.
- One in-game day is `DAY_LENGTH` = 170 seconds of simulation time. At `1/60`, that is 10,200 steps. The owner kept that length for the Enchanted Forest look (issue `#21`). The renderer reads `tod` and does not change it.
- The same seed, the same commands, the same step count, and the same `dt` produce the same JSON state (`simulate` in `sim/step.js`).
- State round-trips through `JSON.parse(JSON.stringify(state))`. The citizen generator resumes from the integer `citizenRng`. The seeded layout is still rebuilt by `createLayout()` from `WORLD_SEED` (`90210`). Roads, bridges, and houses grown after boot are copied onto the state so a settlement can extend them. `growthRng` is that stream.
- `state.seed` is the citizen seed the boot recorded (`CITIZEN_SEED` = `7` unless the caller passes another). Steps draw from `citizenRng`, which starts equal to that seed and then advances. `state.worldSeed` records `90210`. The layout cache keys off the constant, so writing a different `worldSeed` onto the state does not move houses.
- Unknown command types and non-finite coordinates are rejected. The state object is returned unchanged.
- Content tables (ages, age pace, powers, god tasks, names, callings, leisure sentences, sites, field candidates, bloom candidates, house districts, institutions, boot constants, and island definitions) live in `data/`. `sim/` and the page load them with `import ... with { type: 'json' }`. Age `need` values stay the prototype’s. Hands-off pace lives in `data/ages.json`. `FIXED_DT` stays `1/60` in `sim/constants.js`.

## Boot state

`createInitialState` starts in `phase: 'intro'`, `mode: 'god'`, age index 0, progress `0.08`, faith `54`, food `68`, carried `0`, time of day `0.405`, day `1`, sky closed, rain timer `0`, no armed power, every cooldown at `0`, speed `1`, brush `M`. It places the seeded blooms and spawns 18 citizens. `spawnTimer` starts at `4.5`. `nextCitizenId` starts at `1`.

`begin` is the only command that leaves the intro. It sets `phase` to `'playing'`, zeroes `elapsed`, and restores time of day `0.405` and day `1`. Food, faith, progress, citizens, and blooms stay as they are.

While `phase` is `'intro'`, a step still adds `dt` to `elapsed`, still walks citizens, and still counts `spawnTimer` down. Stone’s roster starts on the birth cap, so that intro countdown stops at `0`. It does not advance time of day, day, cooldowns, progress, food, or faith, and it does not birth, respawn blooms, tick rain, or resolve meteors.

## One step

`stepSim(state, commands, dt)` splits the command list, then runs this order:

1. Every `begin` command, in list order.
2. The clock, with population = `citizens.length` and raining = `rainTime > 0` as they stand before this step’s births and before rain is decremented.
3. For each `era` event from that clock, `onEra` reassigns callings.
4. Every other command, in list order.
5. Bloom respawn timers.
6. God tasks (`sim/tasks.js`): each finished channel feeds food, and workers walk to active task sites and gather, work, or mine. See [Tasks](tasks.md).
7. Citizen AI, then births. If the roster is on the birth cap and `spawnTimer` went below `0`, it is set back to `0`. Skipped for citizens marked with `taskId`.
8. Rain timer.
9. Meteor impacts whose delay has elapsed.
10. Civilizations: squad movement, repair, and, when `civTimer` elapses, diplomacy. See [Civilizations](civilizations.md).
11. Institutions: each tribe founds the body for the current age once it has members. See [Institutions](institutions.md).
12. Disasters: wildfire, quake, and blight. Rain is already updated, so this step sees it.
13. Settlement growth, when `growthTimer` elapses. See [Buildings](building.md). It uses `growthRng` only.
14. Trade: isle unlocks, vessel motion, route refresh, and colony founding. See [Trade](trade.md).
15. Each open isle eases its own blend toward 1 by `dt / 4.2`. `skyBlend` is the maximum of those blends.
16. Citizens with `skyIsle >= 0` sample `y` from `skySurfaceAt` at that isle’s blend and `elapsed`.

`dt` defaults to `1/60`. Callers may pass another finite step. The sim does not convert that into a speed multiplier and does not read the wall clock. `state.speed` is `0` (pause), `1`, `2`, or `5`. `stepHost` in `sim/step.js` runs that many `stepSim(..., 1/60)` calls. Pause runs none: it still applies one-shot commands, so a paused world can arm a power, change the brush, or unpause, and `elapsed` does not move. A held move is ignored while paused and repeated on every step otherwise. One-shot commands run on the first step only. A stored speed outside that list runs zero steps. `{type:'setSpeed', multiplier}` rejects anything else as `bad-speed`. The page’s animation frame multiplies its real-time accumulator by the same speed, so a steady 60 Hz frame is `speed` fixed steps and a slow frame still catches up in `1/60` steps, clamped at `0.25 · speed` seconds. Pause adds nothing to the accumulator. Camera motion uses the frame delta in the view and keeps moving while the sim is paused.

The clock, when `phase` is `'playing'`:

- `tod` increases by `dt / 170`. If `tod >= 1`, it subtracts 1 once and `day` increases by 1. A single step does not wrap a second time.
- Each positive power cooldown decreases by `dt`, floored at 0.
- Age progress, food, and faith use the formulas in [Resources](resources.md). A quiet world advances ages on its own, about one age per in-game day, and reaches Future in about 30 minutes of simulation time. Blessings, offerings, and high faith speed that climb. Blight, low faith, and food under 16 slow it. None of those player actions is required for the next age. On the last age (Future, index 10), progress instead increases by the raw `dt` and is capped at that age’s `need` (`24`). No further age event fires. The page’s `addProgress` hook remains a debug aid.
- Milestone events fire when progress in the current age first crosses 25%, 50%, and 75% of that age’s `need`. Crossing into a new age clears the three flags. The same step can set them again if the leftover fill is already past a line.

## Commands

`validateCommand` accepts only these types. Anything else returns `unknown-type`. A non-object returns `invalid`.

| Type | Fields | When it changes state |
| --- | --- | --- |
| `begin` | — | Only from `intro`. Starts play and resets `elapsed`, `tod`, and `day`. |
| `move` | `dx`, `dy` finite | Only while `mode` is `'possess'`, and only when the stick length is at least `0.01`. A move in any other mode is valid and applied = false, and the same state object is returned. |
| `tap` | `x`, `z` finite, optional `button` | `button === 2` leaves watch or possess and returns `mode` to `'god'`, clearing the possessed id. Any other tap while watching returns to `'god'` and clears `selectedId`. Taps do nothing in `'god'`, and a non-right-click tap does nothing while possessing. |
| `pick` | `citizenId` finite | While playing and not possessing, if that citizen exists: `mode` becomes `'watch'` and `selectedId` is set. |
| `arm` | `power` one of the power names, or `null` | While playing. The same power again, or `null`, clears `armedPower`. A different name arms it. Arming does not cast. |
| `cast` | `power`, finite `x`, `z` | While playing, inside the isle edge, cooldown at most `0.02`, and Faith covers `faithCost`. See [Powers](powers.md). |
| `setSpeed` | `multiplier` `0`, `1`, `2`, or `5` | While playing, when the stored speed changes. `0` pauses. |
| `setBrush` | `size` `S`, `M`, or `L` | While playing, when the stored brush changes. `M` is scale 1. |
| `interact` | — | While playing and possessing, when a bloom, altar offering, conversation, skyport, or skyway pad resolves. See [Resources](resources.md) and [World](world.md). |
| `act` | `citizenId` finite, `action` a known id | While playing and possessing that citizen. Every catalog action is ready and runs through `performAction` (`work`, `socialize`, `sleep`, `leisure`, `build`, `trade`, `steal`, `campaign`, `vote`). A failed action returns the original state and a toast. See [Actions](actions.md). |
| `task` | `kind` one of the ids in `data/tasks.json` `order`; finite `x`, `z` | While playing, when the age has opened that task, the site is legal, and fewer than `maxActive` tasks are active. Starts one task and sets aside real materials. See [Tasks](tasks.md). |
| `possess` | `citizenId` finite | While playing, if that citizen exists and is not already the possessed one. Sets `mode` to `'possess'`, clears `armedPower`, and takes that citizen out of AI. Possessing someone else first releases the previous citizen. |
| `release` | — | While possessing. `mode` becomes `'watch'`. The citizen returns to AI. On a sky isle, release also sends them to the plaza. See [Citizens](citizens.md). |
| `travel` | `isle` integer `-1` or `0..3` | While playing and possessing. `-1` returns to the skyport. `0..3` lands on that sky isle only when the isle is open and airships have unlocked. |

Rejected shapes: non-finite `dx`/`dy`/`x`/`z`/`citizenId` (`non-finite`), an arm or cast power outside `POWER_LIST` (`bad-power`), a speed outside `0/1/2/5` (`bad-speed`), a brush outside `S/M/L` (`bad-brush`), a travel isle other than `-1` or `0..3` (`bad-isle`), an action id outside `data/actions.json` (`bad-action`), a `career` field on `act` that is not a string (`bad-career`), a task kind outside `data/tasks.json` (`bad-task`).

`sim/place.js` (`placeNear`, `placeAtSkyport`, `placeAtPad`) clones state and stands a citizen at a site. Tests and the page’s debug hooks call it directly. It is not a command, and the play path does not need it.

## How the page steps

`src/main.js` `tick` clamps the frame delta to `0.25` seconds. While `state.speed` is `1`, `2`, or `5`, it adds `frameDelta · speed` to an accumulator capped at `0.25 · speed` and drains `stepSim(..., 1/60)` until the accumulator is below one step. Edge commands go on the first step of that frame. A held move is sent on every step of that frame. While speed is `0`, the frame calls `stepHost`, which applies those edge commands and does not step. The render loop still draws with `requestAnimationFrame`, including while paused. Drawing, camera, HUD labels, the ground targeting ring, and particle scatter stay in `src/`.

Events (`chronicle`, `toast`, `fx`, `sound`, `flash`, `big`, `era`, `milestone`, `birth`, `began`) are data for that view. `sim/` appends them and does not draw them.

Issue `#20`, [PR #27](https://github.com/moseley0christian-rgb/aetherisles/pull/27). The page keeps the latest 50 chronicle lines in the view, newest first. Each line is stamped with the day and the clock name already on the state. The pill starts collapsed. Opening or closing it does not queue a command and does not change speed, brush, population, faith, or mode. On a phone the status card spans the width and the pill sits under it. God view shows Watch, Assume, and Next above the power bar and hides the walking stick. Possession hides the power bar and shows the stick with Gather and Release. The power buttons are the only power UI. Bless, Harvest, Meteor, and Rain stay on the keyboard. None of this is a rule in `sim/`.

## Save and load

`sim/save.js` wraps the full state in a versioned JSON envelope. `saveState(state)` returns a string with `format: "aetherisles-save"`, `version: 7`, and `state`. It checks the core shape first and throws when a required field is missing or not finite. The required fields include the history ledger (`history` and `nextHistorySeq`), `institutions`, `state.tech`, the sky-visit wave marker (`skyVisitWave`), the weather record (`weather.kind` and `weather.time`), wildlife (`wildlife`, `nextWildlifeId`, and `wildlifeRng`), and the god task state (`tasks`, `canals`, `mines`, `plantedForests`, `clearedLand`, `wells`, `farms`, `docks`, `temples`, `walls`, `terrainEdits`, and `nextTaskId`). `loadState(text)` parses the string, checks the format and version, runs the same shape check, and returns a fresh deep copy. Bad JSON, a foreign format, an unknown version, or a missing or malformed field each throw a plain `Error` with a short message. Saves from versions `1` to `6` are upgraded by `migrateSaveState` instead of rejected (ADR 0010): version `1` drops the removed sky-shrine fields, fills the history ledger, institutions, `state.tech`, `starveTimer`, and any missing power cooldowns, and gives old citizens their persona fields; version `2` adds the empty god-task arrays and `nextTaskId`; version `3` adds the later god-task works; version `4` adds `terrainEdits`; version `5` adds `skyVisitWave: 0`; version `6` adds `weather: { kind: '', time: 0 }`, `wildlife: []`, `nextWildlifeId: 1`, and `wildlifeRng`. A required field that the migration does not fill, like `citizens` or `tasks` in a version `3` save, still fails validation. Unknown versions (`0`, `8`, or a non-integer) throw `unsupported save version <value>`. Loading does not read the clock or storage and does not change any rule. A reloaded state resumes the same seeded stream, because `citizenRng`, `societyRng`, `growthRng`, and `tradeRng` are saved integers. The module does no file I/O; the caller decides where the string lives. The page's **Save** button in the god controls calls `saveState(sim)` and downloads the file as `aether-isles-day-<day>.json`. The `AuraSlice` hook `actions.save()` returns the same result. Saving never changes the sim.

## World history ledger

`data/history.json` and `sim/history.js` keep a bounded ledger on `state.history`, oldest first. Each row is `{ seq, day, elapsed, kind, text }`. Rows about a named citizen may also carry `citizenId` and `civId`: births, possessed deeds from `sim/actions.js`, skyway steps and offerings from `sim/interact.js`, old-age and starvation deaths, disaster and war deaths, and the lightning, tempest, and meteor lines that name a victim. The tags are optional, so older version `5` saves load unchanged. A chronicle row can also carry `path: true` when it records a turn in a tribe's path (war, bitter peace, alliance, trade pact, or a lapsed pact) caused by a fresh possessed deed in the same pair of tribes; see [Civilizations](civilizations.md). `HISTORY_RULES.causeWindow` (`data/history.json`, a `[OWNER DECISION]` placeholder) is how many seconds a trade, theft, or burglary still counts as the cause. After every step, `recordHistory` turns the step's recorded events into rows: `chronicle` keeps its text unless the event is marked `toast` (HUD hints such as a brush change or an armed power hint), `era` becomes `<name> begins — <sub>`, `birth` becomes `<name> is born as <role>`, and `milestone` names the quarter line reached. Other event types (`fx`, `toast`, `sound`, `flash`, `big`, `began`) are ignored. A paused host command also records its non-toast chronicle lines and never changes the state passed in. The ledger is trimmed to `capacity` rows, keeping the newest. `capacity` is a `[OWNER DECISION]` placeholder. The ledger is plain state, so it round-trips through JSON and replays with the seed.

`citizenStory(state, citizenId, limit)` in `sim/history.js` reads the ledger for one citizen. It keeps that citizen's own tagged rows from their birth row onward, the `era` and `milestone` rows that fall in their lifetime, and `path` rows whose `civId` is the citizen's tribe. A path row caused by the citizen's own deed is both `personal` and `path`; a path row for another member of the tribe is `path` only. Rows are oldest first and trimmed to the newest `limit` (default `30`). The page's **Story** button on the citizen card opens a view-only panel that shows the newest entries first (`Born`, `Deed`, `Tribe`, `New age`, `Milestone`, or `World`) and the citizen's current `Standing` in its header. Opening or closing the panel queues no command and changes nothing in the sim. The ledger is still a record; reputation and laws use their own fields and do not rewrite history. See [Consequences](consequences.md).

## Later

Phase 3 runs this same module in one Node process for at most six players, with SQLite autosave. The owner parked multiplayer on 31 Dec 2026: the game is single player for now. The autosave interval, whether each player is a god or a possessed citizen, and whether two players may possess one citizen are `[OWNER DECISION]`. This spec does not add a socket, a save, or a seventh player.

Issue `#19` stores the speed and the brush on the state. It does not replace `FIXED_DT` with a wall-clock read. A multiplier above `5` is rejected.
