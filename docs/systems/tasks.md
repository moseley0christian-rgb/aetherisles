# God tasks

Owner decision, 31 Dec 2026 (`docs/decisions/0009-owner-decisions-31-dec-2026.md`): the player tells citizens what to do — dig a river, build a house, mine a mountain. Later tasks use the same command: plant a forest, clear land, dig a well, build a farm, dock, road, bridge, temple, or wall. The citizens start a real task, collect the materials it needs, and leave a real result in state. The player sees progress while they work. Every rate, cost, quota, radius, and clearance below is a `[OWNER DECISION]` placeholder in `data/tasks.json` until the owner sets it.

The rules live in `sim/tasks.js`. Dug channels are plain records typed in `sim/canals.js`. The tables are `TASK_RULES` and `TASK_LIST` in `sim/constants.js`, loaded from `data/tasks.json`. Nothing here imports the renderer.

## One command, one change

The command is `{ type: 'task', kind, x, z }`. `kind` is one of the ids in `data/tasks.json` `order`. `x` and `z` must be finite. The page arms a task from the Tasks tab and a tap or drag queues this command once. Arming is view-only and sends nothing to the sim. A task whose `minEra` is above the current age is refused with `age`.

While the phase is `'playing'`, `applyCommand` checks the command with `taskFailure`:

- `bad-kind` — unknown `kind` (also rejected by `validateCommand` as `bad-task`).
- `busy` — the people already carry `maxActive` tasks.
- `edge` — the point is outside the isle edge minus the task rim margin.
- `age` — the current age is below that task's `minEra`.
- `spot` — the site fails its land test, or another active task sits inside `taskClearance`.

A refused command returns the same state object and a toast. A legal command clones the state once and calls `startTask`. That single change:

1. Appends one task record to `state.tasks` with `id = state.nextTaskId++`, `kind`, `x`, `z`, `rot`, `status`, `progress: 0`, `work`, `yieldPerWork`, `quota`, `yielded: 0`, `materials`, `workers: []`, `civId`, and `result: null`.
2. Finds the main-isle tribe that owns the site (`wedgeOwner`) and sets aside as much of the cost as that tribe's real stock already holds. Missing materials stay on `task.materials`; the task starts in `status: 'gathering'`. When the stock already covers the cost, the task starts in `status: 'working'`.
3. For `mine_mountain`, appends the mine record to `state.mines` when work begins.
4. Emits a start chronicle line, and a gather line when materials are still missing.

`dig_river` records `rot = atan2(z, x) + π/2`, so the channel runs across the tapped point around the isle. The site test samples the whole channel: every sample must stay inside the rim margin, clear of the seeded river, the plaza, the World Tree, the altar, houses, sites, fields, and other channels.

`build_house` and `mine_mountain` use `buildingSiteOk` on the current grown-house world. Mines also keep `pitClearance` from existing mines.

## Work

`stepTasks(state, dt, events)` runs each playing step before `stepCitizens`. It does two things:

- Each finished channel adds `foodPerSecond` to the global food pool (cap `120`, the prototype global food cap).
- For each active task, it keeps up to `workers` AI citizens on the main isle. The nearest free citizens are picked deterministically (distance, then id) and marked with `citizen.taskId`. The citizen AI skips them; `sim/tasks.js` walks them to the site with the normal walk speed, grounded and clamped to the isle.

When at least one worker is within `workerReach` of the site:

- **Gathering.** Each missing material is added to the tribe's real stock at `gatherRate` per worker per second, with a seeded ±`gatherVariance` roll from the citizen generator. Stock is capped at the civilization stock ceiling (`stockMax`). Once the stock covers every missing key, the cost is deducted, `materials` is zeroed, the task becomes `'working'`, and a ready line is logged.
- **Working.** `progress` advances at `workRate` per worker per second, in work units, until `work`. A `mine_mountain` task instead turns each work unit into `yieldPerWork` real stone in the tribe's stock, up to `quota = work × yieldPerWork`. Stone that cannot fit under the stock ceiling is not counted; the mine waits.

Finished tasks become `status: 'done'`, release their workers (the workers return to normal AI), keep their `result`, and log a finish line. `state.tasks` keeps at most `maxFinished` finished records, oldest first out. A finished task is a record, not a worker pool.

## Results

| Task | Real result in state |
| --- | --- |
| `dig_river` | One canal on `state.canals`: `{ id, taskId, x, z, rot, length, halfWidth, civId, done: true }`. A canal counts as water for house pads (`buildingSiteOk` keeps `halfWidth + riverClearance` clear), and each finished canal adds real food over time. |
| `build_house` | One new house on `state.grownBuildings` and one `building` record on `state.structures`, raised with the growth helpers. The variant and tint draw from `growthRng`, so the citizen stream does not move. If the tapped pad is taken by another builder, the nearest legal pad within `padSearchRings × padSearchStep` is used. |
| `mine_mountain` | One mine record on `state.mines`: `{ id, taskId, x, z, civId, quota, yielded, remaining }`. Stone is added to the tribe's stock while the mine works. At the quota, `yielded === quota` and `remaining === 0`. |
| `plant_forest` | One grove on `state.plantedForests` with tree points, plus `tree` structures. The tribe gains the placeholder wood yield. |
| `clear_land` | One circle on `state.clearedLand`. Tree structures inside it collapse, and house pads ignore those forest spots. |
| `dig_well` | One well on `state.wells`. Each finished well adds the placeholder food per second. |
| `build_farm` | One farm on `state.farms` and one `field` structure. Harvest can read that field. |
| `build_dock` | One dock on `state.docks` at the tapped bank. |
| `build_road` | One road appended to `state.roads`, linked to the nearest existing road. |
| `build_bridge` | One bridge appended to `state.bridges` at the nearest river sample. |
| `build_temple` | One temple on `state.temples`. Each finished temple adds the placeholder faith per second. |
| `build_wall` | One wall on `state.walls` with a length and rotation. |

The seeded river polyline in `sim/river.js` is untouched. Channels are new records, so houses, fields, and forest spots placed by the seed layout do not move.

## State and save

`state.tasks`, `state.canals`, `state.mines`, `state.plantedForests`, `state.clearedLand`, `state.wells`, `state.farms`, `state.docks`, `state.temples`, `state.walls`, and `state.nextTaskId` are part of the JSON state. The strict save shape check requires those arrays and the finite counter. Save version `4` rejects version `3` saves with a clear error. A saved task resumes its progress, workers, and materials.

## Page

- The Tasks tab of the power bar lists one button per task. Unlocked tasks show the placeholder cost. A task stays off the tab until its age arrives. On a phone the buttons wrap, so Mine Mountain and the later tasks stay on screen without a sideways swipe. Magnet moved to the Nature tab. Clicking an unlocked task arms it in the view. The ground ring shows the task's `siteRadius`. A tap or drag on the ground queues one `task` command. Right click, the Camera button, any god power, or assuming a life clears the task arming.
- `#task-strip` inside the power bar shows one chip per active task: label, progress bar, and `gathering` or a percent. It is hidden when no task is active.
- In the world, each active task draws a ring at its site with an inner disc that grows with progress. A finished channel draws as water from `sim/canals.js` points. A finished house is an ordinary grown house.

## Placeholders

Every value below is in `data/tasks.json` and is `[OWNER DECISION]`.

| Key | Value |
| --- | --- |
| `maxActive` | 3 |
| `maxFinished` | 12 |
| `workerReach` | 2.6 |
| `gatherVariance` | 0.4 |
| `dig_river.workers` / `workRate` / `work` | 3 / 1.5 / 30 |
| `dig_river.cost` | food 8, wood 2 |
| `dig_river.gatherRate` | 0.8 |
| `dig_river.length` / `halfWidth` | 12 / 1.6 |
| `dig_river.rimMargin` / `riverClearance` / `buildingClearance` | 7 / 6 / 5 |
| `dig_river.canalGap` / `taskClearance` / `foodPerSecond` | 4 / 5 / 0.04 |
| `build_house.workers` / `workRate` / `work` | 3 / 1.5 / 36 |
| `build_house.cost` | food 6, wood 6, stone 4 |
| `build_house.gatherRate` | 0.8 |
| `build_house.taskClearance` / `padSearchRings` / `padSearchStep` / `padSearchAngles` | 5 / 16 / 0.9 / 12 |
| `mine_mountain.workers` / `workRate` / `work` | 3 / 1.5 / 24 |
| `mine_mountain.yieldPerWork` / `cost` / `gatherRate` | 1 / free / 0.8 |
| `mine_mountain.taskClearance` / `pitClearance` | 5 / 6 |

The later tasks use the same placeholder pattern. Their workers, work, costs, yields, radii, and clearances are the values in `data/tasks.json`. Raise Hill and Flatten are not in this list: terrain height is still the seed function.

The stock ceiling is the existing `stockMax` (`80`) in `data/civs.json`. The food cap is the prototype `120` in `sim/clock.js`. House-pad canal clearance reuses the existing `riverClearance` (`6.6`) in `data/buildings.json`. See also [Powers](powers.md), [Simulation](simulation.md), and [Buildings](building.md).
