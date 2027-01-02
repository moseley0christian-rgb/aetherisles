# Nature: weather, wildlife, and terrain painting

`data/nature.json` holds every number for these systems as `[OWNER DECISION]` placeholders. The rules live in `sim/nature.js`. The player reaches them through data-driven rows in `data/powers.json` that carry an `effect` field (`weather`, `wildlife`, `paint`, `volcano`, `flood`, `sinkhole`, `crop`, `plague`) and are resolved by `applyExtendedCast` in `sim/powers.js`. Each cast goes through the same `arm` and `cast` command path, cooldown, Faith check, and brush scaling as every other power. The page builds the buttons from the same table, so all of them appear on the Miracles, Nature, Wrath, and Land tabs on desktop and phone.

## Weather

`state.weather` is `{ kind, time }`. `kind` is `''`, `snow`, `fog`, or `storm`. A weather cast stores the kind and its `duration` from `data/nature.json`; a second cast replaces the first. `stepWeather(state, dt, events)` runs once per playing step after `stepRain`:

| Kind | Power | Duration (s) | Food /s | Faith /s | Mood /s (main isle) |
| --- | --- | ---: | ---: | ---: | ---: |
| `snow` | Snow | 20 | +0.35 | 0 | +0.04 |
| `fog` | Mist | 18 | 0 | +0.08 | +0.02 |
| `storm` | Storm | 16 | 0 | +0.15 | −0.05 |

Food and Faith clamp to the existing caps (`120` and `100`); mood clamps to `5..100`. When the timer reaches `0` the kind clears and a chronicle line says the weather ends. Sunbreak (`effect: 'sunbreak'`) clears `state.weather`, sets `rainTime` to `0`, and applies its brush mood and progress. Weather has no rain-style crop multiplier; `rainTime` stays the Rain power's own timer.

## Wildlife

`state.wildlife` holds roaming main-isle animals and swarms: `{ id, kind, x, z, y, life, dir, turn, drain }`. Spawn counts, spread, lifetime, and locust food drain are on each power row in `data/powers.json`; speed and the cap (`48`) are in `data/nature.json`.

- **Herd** (`herd`) spawns `count` (4) `deer`; **Flock** (`flock`) spawns `count` (6) `birds`; **Swarm** (`swarm`, Wrath) spawns `count` (5) `locusts` that drain `foodPerSecond` from `state.food` while alive.
- `spawnWildlife` scatters records inside the brush with sums from `state.wildlifeRng`, clamps them to the main isle, and never exceeds the cap. A cast at the cap is refused with `wildlife-full` and the toast "The wilds already teem with life — wait for it to pass".
- `stepWildlife(state, dt)` runs once per playing step. It turns and moves each animal at its kind's `speed`, sets `y` from `heightAt`, subtracts `dt` from `life`, drops expired records with no chronicle line, and draws down `state.food` for locusts. It draws nothing when `state.wildlife` is empty, so existing worlds replay unchanged.
- Wildlife is plain state: it replays from `state.wildlifeRng` and round-trips through save version 7.

## Terrain painting

Paint powers append records to `state.terrainEdits` with `kind: 'paint'`: `{ kind, surface, x, z, radius, depth?, biome? }`. The Land tab lists eight paint powers next to the Raise Hill, Lower, and Flatten tasks; both button kinds share the tab.

| Power | Surface | Biome | Blocks homes | Extra effect |
| --- | --- | --- | --- | --- |
| Meadow | `meadow` | yes | no | Brush mood `+10`, progress `+0.04` |
| Sands | `sand` | yes | no | Brush mood `+6`, progress `+0.04` |
| Frost | `ice` | yes | no | Brush mood `+5`, progress `+0.04` |
| Forest | `forest` | yes | trees count as obstacles | Adds a grove of 4 trees to `plantedForests` and `structures`; brush mood `+8` |
| Rocks | `rocks` | no | yes | Progress `+0.03` |
| Water | `water` | no | yes | Lowers terrain height by `depth` (0.8) inside the edit; brush mood `+4`, progress `+0.04` |
| Lava | `lava` | no | yes | Brush mood `−6`; citizens standing on lava lose `2.5` mood/s |
| Volcano | `lava` core + `raise` cone | — | yes | Two edits: `raise` by 5 over the brush and a lava paint of `0.35 × radius` at the centre; brush mood `−8` |

- `surfaceAt(state, x, z)` returns the topmost painted surface at a point, or `null`.
- `paintBlocked(edits, x, z)` is checked by `buildingSiteOk` in `sim/layout.js` (`water`, `rocks`, and `lava` within the edit radius plus `buildingPad` 1.5), so grown houses avoid those surfaces. Remote task sites already refuse every overlapping terrain edit through `terrainSiteOk` in `sim/tasks.js`.
- Water paint lowers `groundHeight` like a shallow cut toward `0`; the `raise` edit of a volcano lifts the ground like the Raise Hill task. Other surfaces do not change height.
- The total `state.terrainEdits` length is capped by `data/nature.json` `paint.maxEdits` (64). A paint, Deluge, or Sinkhole cast needs one free slot, a Volcano cast needs two. At the cap a cast fails with `edits-full` and the toast "The land holds all the shaping it can".
- `stepPaintHazards(state, dt)` lowers the mood of main-isle citizens standing on lava.

The view does not yet draw animals or painted surface colors; only terrain height (water basins and volcano cones) comes through the existing terrain mesh. Weather is not drawn either. Those visuals need a separate view pass.

## Save version 7

Save version `7` adds `weather`, `wildlife`, `nextWildlifeId`, and `wildlifeRng` to the required shape. `validateSaveState` checks `weather.kind` (string) and `weather.time` (finite). `migrateSaveState` fills `weather: { kind: '', time: 0 }`, `wildlife: []`, `nextWildlifeId: 1`, and `wildlifeRng` from the seed for versions `1`–`6`. See [Save migration](../decisions/0010-save-migration.md).
