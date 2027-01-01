# God powers

Twelve powers. The baseline four are Bless, Harvest, Meteor, and Rain. Their cooldowns and zero Faith cost are the prototype observations. Eight more were approved for issue `#19`. Tables are `POWER_LIST`, `BASELINE_POWER_LIST`, `POWER_CATEGORIES`, and `POWERS` in `sim/constants.js`, loaded from `data/powers.json`. Resolution is `sim/powers.js`. The player arms with `{type:'arm', power}` and casts with `{type:'cast', power, x, z}`. Arming stores `armedPower` and emits the hint. The page copies `armedPower` into the cast’s `power` field. The sim applies that field. A cast command is legal while nothing is armed.

A cast checks, in order: `phase` is `'playing'`, the point is inside the isle edge (`radiusAt(atan2(z, x)) − 1.2`), that power’s cooldown is at most `0.02`, and `state.faith` covers `faithCost`. Harvest also refuses when no standing field record is inside its brush radius. New Life also refuses when both the birth cap and the bloom cap are full. A point past the edge toasts “beyond the isle’s edge”. A cooling power toasts that it is gathering strength. Too little Faith toasts “Not enough Faith”. A full isle toasts that it cannot hold more life. Harvest with no field in reach toasts “No fields are in reach — tap a field to call a Harvest”. Any of those returns the same state object with no cooldown and no store change. A successful cast sets the cooldown to the full `cd` immediately, deducts `faithCost` when it is above 0, then applies the effect. Meteor’s damage still waits out the delay. The baseline four have `faithCost: 0`, so the Faith check does not gate them.

Area powers scale their radius by the brush. `S` is `0.62`, `M` is `1`, `L` is `1.48`, then the result clamps to `1.25..36`. `M` leaves Bless at 14, Meteor at 6.5, and Harvest’s field reach at 9. Rain and Shift Sky are not area powers; the brush does not change them. `{type:'setBrush', size}` stores `S`, `M`, or `L` on the state. Anything else is `bad-brush`.

| Power | Label | Category | Cooldown (s) | Faith | Base radius | What the cast writes |
| --- | --- | --- | ---: | ---: | ---: | --- |
| `bless` | Bless | Miracles | 4.2 | 0 | 14 | Mood `+24` on each main-isle citizen inside the brush radius. Faith `+8` (cap 100). Progress `+0.26`. |
| `inspire` | Inspire | Miracles | 6.5 | 12 | 16 | Mood `+28` inside the brush. Progress `+0.64`. Citizen `age` does not change. |
| `calm` | Calm | Miracles | 6 | 10 | 22 | Mood `+18` inside the brush. Faith `+6` after the cost (cap 100). |
| `harvest` | Harvest | Nature | 5.5 | 0 | 9 (field reach) | Reads the field records in reach: Food `+12` per standing field, at most 6 fields (cap 120). Faith `+2` (cap 100). Progress `+0.10`. No field in reach is a cast failure. |
| `rain` | Rain | Nature | 9 | 0 | — | `rainTime = max(rainTime, 15)`. Faith `+3` (cap 100). Progress `+0.12`. |
| `new_life` | New Life | Nature | 8 | 20 | 6 | Up to 2 citizens and 2 spirit blooms, under the birth cap and bloom cap 28. |
| `shift_sky` | Shift Sky | Nature | 11 | 8 | — | `tod` advances by `0.5`. A wrap adds 1 day. |
| `lightning` | Lightning | Wrath | 3.6 | 16 | 8 | Kills inside the smite radius (base `2.15`, brush-scaled, never past the outer radius). Witnesses inside the outer radius gain 14 mood. Faith `+5` after the cost. Progress `+0.06`. |
| `meteor` | Meteor | Wrath | 7 | 0 | 6.5 | Appends a pending impact at the brush radius and increments `meteorCasts`. |
| `quake` | Quake | Wrath | 7.5 | 15 | 18 | Pushes main-isle citizens outward by up to 5.2 and subtracts 14 mood. |
| `blight` | Blight | Wrath | 6.5 | 12 | 14 | Mood `−20` inside the brush. Faith `−8` after the cost (floor 0). |
| `magnet` | Magnet | Nature | 0.35 | 2 | 11 | Pulls main-isle citizens inside the brush toward the point, at most 4.8 per cast. |

Each cast also emits `fx`, `chronicle`, and `toast` events, plus `sound` and `flash` where the prototype played them. Those are view instructions. The page paints while a power is armed: a tap or a drag queues a cast, and the sim still rejects cooldown and Faith. Camera mode (`arm` with `null`, the Camera button) leaves drag as orbit.

The clock ticks every power’s cooldown down only while playing, and it ticks them before commands in the same step. A cast on the step a cooldown reaches `0` can succeed.

## Bless

`applyArea` counts citizens with `skyIsle < 0` whose `x, z` is within the brush radius of the point, and adds 24 mood, clamped to 5..100. At brush `M` the radius is 14. The chronicle includes that count. Citizens standing on a sky isle are skipped, even if their world `x, z` is inside the radius.

## Harvest

Harvest reads the field records. It counts the standing `field` records on `state.structures` (`kind === 'field'`, `collapsed` false) within the brush radius of the tap: base `9` at brush `M`, scaled by `S`, `M`, or `L`. Food rises by `yieldPerField` (`12`) per field counted, up to `maxFields` (`6`), capped at 120. Faith rises by `faithGain` (`2`) and progress by `progress` (`0.10`); both are the prototype harvest numbers moved into `data/powers.json`. The chronicle names the fields gathered and the toast names the food gained.

A cast with no field record in reach fails before any state change: no cooldown, no food, no progress, no `fx`, and the toast names the empty reach. The field records exist from boot; the field meshes show from age index 1 (Neolithic). `yieldPerField`, `maxFields`, and the field reach are `[OWNER DECISION]` placeholders in `data/powers.json`. Owner decision, 31 Dec 2026 (`docs/decisions/0009-owner-decisions-31-dec-2026.md`).

## Meteor

The pending impact stores `x`, `z`, `remaining` = `METEOR_DELAY` (`0.58`), and `radius` from the brush. At brush `M` that radius is `METEOR_RADIUS` (`6.5`). Each playing step subtracts `dt` from `remaining`. When `remaining` drops to 0 or below, `strikeAt` runs (see [Citizens](citizens.md)), faith decreases by 7 (floor 0), food decreases by 8 (floor 0), `meteorImpacts` increments, and `armedPower` is cleared. An impact with nobody inside the radius still costs the faith and the food. Sky-isle citizens are skipped by the strike.

The view draws the rock from `pendingMeteors`. The sim does not spawn the mesh. `0.58` is the prototype’s flight time, kept so the impact lands on the same beat the rock arrives.

## Rain

`RAIN_DURATION` is 15 seconds of simulation time. A second cast while rain remains extends the timer only if 15 is longer than what is left (`max`). Each playing step after the clock subtracts `dt` from `rainTime`, floored at 0. The clock already sampled `rainTime > 0` at the start of the step, so the step on which rain expires still uses the wet food and faith formulas. Those formulas are in [Resources](resources.md): wet income is `×1.55`, and faith gains an extra `0.12 · dt`.

Rain is still a player power. It does not start by itself. While `rainTime` is above 0, an autonomous wildfire loses intensity, stops spreading, and burns less. The food and faith formulas are unchanged. Wildfire, quake, and blight are the autonomous disasters in [Civilizations](civilizations.md). The player’s Blight power is still the mood curse in the table above. It does not spawn that disaster.

## Lightning, Quake, Magnet

Lightning removes main-isle citizens inside the smite radius and then uses the same possessed-or-watched cleanup as a meteor kill. It does not use `strikeAt`, so it does not apply the meteor’s outer fear ring. Witnesses between the smite radius and the outer radius gain mood. Quake and Magnet move `x` and `z` on the main isle, clamp with margin `2.5`, and set `y` from `groundHeight`. They do not change the walked `speed` field and they skip sky-isle citizens. A citizen standing on the point is pushed along an angle taken from their id, so the shove does not need a random draw.

## Inspire, Calm, Blight, Shift Sky

Inspire adds age progress, the same `progress` the clock fills, not citizen `age`. Calm and Blight edit mood in the brush and then the global Faith pool. Shift Sky adds `0.5` to `tod` and, if that crosses `1`, subtracts `1` once and adds `1` to `day`. It does not change `elapsed`.

## New Life

New Life spawns at most `spawnCitizens` (2) people while the roster is under `targetPopulation(era)` and `CITIZEN_CAP`, using `makeCitizen` and the citizen generator. Each new person starts at age 0 and emits a `birth` event. It also appends at most `spawnBlooms` (2) blooms while `blooms.length` is under `bloomCap` (28). Bloom positions are a seeded scatter inside the brush, clamped to the isle, with `y` from `groundHeight`. If neither citizens nor blooms can be added, the cast is rejected and Faith is not spent. Stone starts on the birth cap, so a Stone cast can still plant blooms.

## God tasks

Owner decision, 31 Dec 2026: the player also tells citizens what to do — dig a river, build a house, mine a mountain. These are task commands, not entries in `data/powers.json`. They use `{type:'task', kind, x, z}` and show in the Tasks tab. See [Tasks](tasks.md) for the rules, the state they add, and the `[OWNER DECISION]` placeholders in `data/tasks.json`.

## Later

Speed is not a power. The host runs more fixed `1/60` steps. See [Simulation](simulation.md). The owner asked for task powers (31 Dec 2026): the player tells citizens what to do (dig a river, build a house, mine a mountain). Citizens start a real task, collect the real materials it needs, and the player sees progress while they work. Each task is one command and one state change. Rates, costs, and yields are `[OWNER DECISION]` placeholders. Any retune of the numbers in the table is also `[OWNER DECISION]`. See `docs/decisions/0009-owner-decisions-31-dec-2026.md`.
