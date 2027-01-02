# God powers

Forty-two powers. The baseline four are Bless, Harvest, Meteor, and Rain. Twenty-five more (5 Miracles, 6 Nature, 6 Wrath, and 8 Land paint powers) were added in [PR #62](https://github.com/moseley0christian-rgb/aetherisles/pull/62): weather, wildlife, terrain painting, and area effects, all driven by rows in `data/powers.json` with an `effect` field. See the section [Scale set: weather, wildlife, terrain paint](#scale-set-weather-wildlife-terrain-paint) and [Nature](nature.md). Their cooldowns and zero Faith cost are the prototype observations. Eight more were approved for issue `#19`, and five WorldBox-style powers (Bounty, Restore, Bloom, Wildfire, and Tempest) were added on top. Tables are `POWER_LIST`, `BASELINE_POWER_LIST`, `POWER_CATEGORIES`, and `POWERS` in `sim/constants.js`, loaded from `data/powers.json`. Resolution is `sim/powers.js`. The player arms with `{type:'arm', power}` and casts with `{type:'cast', power, x, z}`. Arming stores `armedPower` and emits the hint. The page copies `armedPower` into the cast’s `power` field. The sim applies that field. A cast command is legal while nothing is armed.

A cast checks, in order: `phase` is `'playing'`, the point is inside the isle edge (`radiusAt(atan2(z, x)) − 1.2`), that power’s cooldown is at most `0.02`, and `state.faith` covers `faithCost`. Harvest also refuses when no standing field record is inside its brush radius. New Life also refuses when both the birth cap and the bloom cap are full. Bloom refuses at its bloom cap. Bounty refuses when no main-island tribe’s home or people are inside the brush. Restore refuses when no damaged work, blight, wildfire, or citizen is in reach. Wildfire refuses while `maxActive` disasters already run. A point past the edge toasts “beyond the isle’s edge”. A cooling power toasts that it is gathering strength. Too little Faith toasts “Not enough Faith”. A full isle toasts that it cannot hold more life. Harvest with no field in reach toasts “No fields are in reach — tap a field to call a Harvest”. Bloom at its cap toasts “The isle is thick with spirit blooms already”. Bounty with no tribe in reach toasts “No tribe is in reach — tap near a settlement”. Restore with nothing to mend toasts “Nothing in reach needs restoring”. Wildfire with enough disasters running toasts “The isle already bears enough disaster”. The scale set adds: Accord with no tribe in reach toasts “No tribe is in reach — tap near a settlement”; Pestilence while `maxActive` disasters already run toasts “The isle already bears enough disaster”; a wildlife cast at the wildlife cap toasts “The wilds already teem with life — wait for it to pass”; and a paint, Deluge, Sinkhole, or Volcano cast when the terrain edit cap is full toasts “The land holds all the shaping it can”. Any of those returns the same state object with no cooldown and no store change. A successful cast sets the cooldown to the full `cd` immediately, deducts `faithCost` when it is above 0, then applies the effect. Meteor’s damage still waits out the delay. The baseline four have `faithCost: 0`, so the Faith check does not gate them.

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
| `bounty` | Bounty | Miracles | 7.5 | 12 | 16 | Each main-island tribe whose home or people are inside the brush gains stock (`food +6`, `wood +4`, `stone +3`, `wealth +2`, cap 80) and morale `+6` (cap 100). Citizens inside gain `+10` mood. Progress `+0.08`. No tribe in reach is a cast failure. |
| `restore` | Restore | Miracles | 8 | 14 | 18 | Mends damaged or collapsed works inside the brush by `0.65`, lifts blight touching the brush, douses wildfire touching the brush, mood `+10`, Faith `+3` after the cost, progress `+0.06`. Nothing in reach is a cast failure. |
| `bloom` | Bloom | Nature | 5.5 | 8 | 14 | Scatters up to 5 spirit blooms under the bloom cap 28, mood `+12`, progress `+0.06`. A full bloom cap is a cast failure. |
| `wildfire` | Wildfire | Wrath | 9 | 18 | 9 | Adds a real `wildfire` disaster at the point with the `data/disasters.json` wildfire duration, intensity, pulse, spread, and damage; its starting radius is the brush radius. Refused while `maxActive` disasters already run. |
| `tempest` | Tempest | Wrath | 10 | 26 | 16 | Drops 3 lightning bolts: one at the point and two on a `0.58 × radius` ring. Each bolt kills main-isle citizens inside the brush-scaled smite radius (base `1.7`). Survivors inside the brush gain `+10` mood, Faith `+3` after the cost, progress `+0.08`, and squads inside take lightning damage. |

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

## Bounty, Restore, Bloom, Wildfire, Tempest

These five powers were added as the next WorldBox-style set. Every number in `data/powers.json` for them is a `[OWNER DECISION]` placeholder. They use the same arm, tap, drag, cooldown, and Faith path as the other powers, and the page builds their buttons from the same table, so they appear on the Miracles, Nature, and Wrath tabs on desktop and phone.

- **Bounty** reads main-island tribes through `bountyCivs`: a tribe is in reach when its home or one of its main-isle citizens is inside the brush. Each is paid from the table’s `stock` object, clamped to `CIV_RULES.stockMax` (`80`), and its `morale` rises by the table value, clamped to the civ morale range. Citizens inside the brush gain mood through `applyArea`. `progress` advances through `gainProgress`. The cast fails with `no-tribe` when no tribe is in reach.
- **Restore** reads `restoreTargets`: damaged or collapsed works inside the brush, `blight` or `wildfire` disasters whose circle touches the brush, and main-isle citizens inside the brush. `repairArea` mends works by the table’s `repair` amount (and gives the morale blessing to tribe homes in reach). `cureBlight` lifts blight. Wildfires that touch the brush are removed with a `wildfire-out` fx event. Citizens gain `mood`, Faith gains `faithGain`, and progress gains `progress`. A `quake` disaster is left alone. The cast fails with `nothing` when all three lists are empty.
- **Bloom** calls the same `spawnBlooms` scatter as New Life with `spawnBlooms` (5) and `bloomCap` (28) from its own table entry, draws from the citizen generator, and applies mood and progress. It refuses with `blooms-full` when the bloom cap is already reached.
- **Wildfire** adds a real record to `state.disasters` (`id` from `nextDisasterId`, kind `wildfire`, the brush radius, and `remaining`, `intensity`, `pulse` from `DISASTER_RULES.wildfire`). The existing `stepDisasters` rule then spreads it, burns works, fields, and trees through `damageAt`, chills mood, and can claim a citizen after the casualty gate. Rain still quenches it and Restore douses it. It fails with `disaster-full` while `state.disasters.length` is at `DISASTER_RULES.maxActive`.
- **Tempest** places `bolts` (3) points: the first at the tap, the rest on a ring of `0.58 × radius` at fixed golden angles (no RNG draw). It removes each main-isle citizen within the brush-scaled smite radius of any bolt, cleans up the selection with `noteCasualties`, lifts survivors in the brush by `mood`, adds `faithGain` and `progress`, emits one `lightning` fx per bolt, and calls `disruptSquads` with `damage`.

All five emit the usual `fx`, `flash`, `sound`, `chronicle`, and `toast` events where they apply. Bounty and Restore reuse the golden Bless visuals; Bloom reuses the New Life visuals; Wildfire and Tempest reuse the existing wildfire and lightning visuals. The tests are in `test/sim/god-powers-more.test.js`.

## Scale set: weather, wildlife, terrain paint

These powers carry an `effect` field and are resolved by `applyExtendedCast` in `sim/powers.js` using the row's numbers from `data/powers.json`. All amounts below are `[OWNER DECISION]` placeholders. Full rules for weather, wildlife, and painted surfaces are in [Nature](nature.md).

| Power | Label | Category | Cooldown (s) | Faith | Base radius | What the cast writes |
| --- | --- | --- | ---: | ---: | ---: | --- |
| `festival` | Festival | Miracles | 6 | 10 | 18 | Brush mood `+16`, Faith `+3`, progress `+0.08`. |
| `oracle` | Oracle | Miracles | 9 | 14 | 12 | `state.tech.ideas += 1`, brush mood `+8`, Faith `+4`, progress `+0.10`. |
| `feast` | Feast | Miracles | 8 | 10 | 14 | `state.food += 18` (cap 120), brush mood `+12`, progress `+0.06`. |
| `accord` | Accord | Miracles | 7 | 10 | 16 | Each main-island tribe with its home or people in reach gains morale `+5`; brush mood `+10`; Faith `+2`. No tribe in reach fails. |
| `benediction` | Benediction | Miracles | 12 | 20 | — | Every main-isle citizen, anywhere on the isle, gains mood `+12`; Faith `+8`; progress `+0.14`. |
| `snow` | Snow | Nature | 10 | 10 | — | `state.weather = { kind: 'snow', time: 20 }`. |
| `fog` | Mist | Nature | 9 | 8 | — | `state.weather = { kind: 'fog', time: 18 }`. |
| `storm` | Storm | Nature | 11 | 14 | — | `state.weather = { kind: 'storm', time: 16 }`. |
| `sunbreak` | Sunbreak | Nature | 6 | 6 | 16 | Clears `state.weather` and `rainTime`; brush mood `+18`; progress `+0.08`. |
| `herd` | Herd | Nature | 9 | 10 | 14 | Spawns 4 `deer` (spread 6, life 90 s); brush mood `+8`. |
| `flock` | Flock | Nature | 6 | 6 | 14 | Spawns 6 `birds` (spread 8, life 60 s); brush mood `+6`; progress `+0.05`. |
| `swarm` | Swarm | Wrath | 9 | 14 | 12 | Spawns 5 `locusts` (spread 6, life 25 s) that drain `0.9` food/s; brush mood `−10`. |
| `deluge` | Deluge | Wrath | 10 | 16 | 14 | Paints water (`depth 0.8`), pushes citizens up to 4, mood `−8`. Needs one free terrain edit. |
| `pestilence` | Pestilence | Wrath | 12 | 18 | 12 | Adds a `blight` disaster lasting 24 s at intensity 1; brush mood `−6`. Refused while `maxActive` disasters run. |
| `hail` | Hail | Wrath | 8 | 12 | 16 | Each main-island tribe in reach loses up to 5 food; brush mood `−10`. |
| `sinkhole` | Sinkhole | Wrath | 9 | 14 | 10 | Adds a `lower` terrain edit of 3; pushes citizens up to 2.5; mood `−12`. Needs one free terrain edit. |
| `tornado` | Tornado | Wrath | 8 | 14 | 12 | Pulls citizens (0.5 factor, max 5) then flings them up to 3; mood `−10`. |
| `paint_meadow` | Meadow | Land | 5 | 6 | 14 | Paints `meadow`; brush mood `+10`; progress `+0.04`. |
| `paint_sand` | Sands | Land | 5 | 6 | 12 | Paints `sand`; brush mood `+6`; progress `+0.04`. |
| `paint_ice` | Frost | Land | 5 | 6 | 12 | Paints `ice`; brush mood `+5`; progress `+0.04`. |
| `paint_forest` | Forest | Land | 5.5 | 8 | 10 | Paints `forest` and plants 4 trees (spread 3) in `plantedForests` and `structures`; brush mood `+8`. |
| `paint_rocks` | Rocks | Land | 6 | 8 | 9 | Paints blocking `rocks`; progress `+0.03`. |
| `paint_water` | Water | Land | 5 | 6 | 12 | Paints blocking `water` with `depth 0.8` (lowers ground); brush mood `+4`; progress `+0.04`. |
| `paint_lava` | Lava | Land | 8 | 14 | 8 | Paints blocking `lava`; brush mood `−6`; citizens on lava lose `2.5` mood/s. |
| `volcano` | Volcano | Land | 14 | 24 | 12 | Raises the ground (`raise` 5) and paints lava at `0.35 × radius`; brush mood `−8`. Needs two free terrain edits. |

All of these draw mood from `applyArea` (or, for Benediction, the whole main isle), emit `fx`, `flash`, `sound`, `chronicle`, and `toast` events using existing effect visuals, and add progress only when the row has a `progress` value. The tests are in `test/sim/god-powers-scale.test.js`. The page builds their buttons from `POWER_CATEGORIES`, so the Miracles, Nature, and Wrath tabs now list 10, 12, and 12 powers, and the Land tab lists 8 paint powers above the three terrain tasks. The `test/browser/smoke.mjs` expectations were updated for those lists and the phone check scrolls each button into view before measuring it; the page was not viewed locally.

## New Life

New Life spawns at most `spawnCitizens` (2) people while the roster is under `targetPopulation(era)` and `CITIZEN_CAP`, using `makeCitizen` and the citizen generator. Each new person starts at age 0 and emits a `birth` event. It also appends at most `spawnBlooms` (2) blooms while `blooms.length` is under `bloomCap` (28). Bloom positions are a seeded scatter inside the brush, clamped to the isle, with `y` from `groundHeight`. If neither citizens nor blooms can be added, the cast is rejected and Faith is not spent. Stone starts on the birth cap, so a Stone cast can still plant blooms.

## God tasks

Owner decision, 31 Dec 2026: the player also tells citizens what to do — dig a river, build a house, mine a mountain. These are task commands, not entries in `data/powers.json`. They use `{type:'task', kind, x, z}` and show in the Tasks tab. See [Tasks](tasks.md) for the rules, the state they add, and the `[OWNER DECISION]` placeholders in `data/tasks.json`.

## Later

Speed is not a power. The host runs more fixed `1/60` steps. See [Simulation](simulation.md). The owner asked for task powers (31 Dec 2026): the player tells citizens what to do (dig a river, build a house, mine a mountain). Citizens start a real task, collect the real materials it needs, and the player sees progress while they work. Each task is one command and one state change. Rates, costs, and yields are `[OWNER DECISION]` placeholders. Any retune of the numbers in the table is also `[OWNER DECISION]`. See `docs/decisions/0009-owner-decisions-31-dec-2026.md`.
