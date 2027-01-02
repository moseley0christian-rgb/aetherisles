# Citizens and AI

`sim/citizens.js` owns the roster, the daily walk, possession, births, and casualties. `sim/roles.js` is the name list and the calling tables. A calling picks a walk target and two sentences, and its work adds the calling yield in `data/callings.json`. Food is the global formula in [Resources](resources.md) plus those yields. `sim/life.js` owns ageing, old-age death, slow starvation, and need drift.

## Roster

Boot spawns 18 citizens from `CITIZEN_SEED` (`7`), around the plaza. The first is id `1`, name Neyra, standing just off the plaza after obstacle resolution. Every citizen starts in state `'ai'` with `skyIsle` `-1`.

`NAMES` in `sim/roles.js` has 96 entries. A new id takes `NAMES[(id − 1) mod 96]`, then `id + 11` and `id + 29` on a collision. The other rolled fields:

| Field | Roll | What else writes it |
| --- | --- | --- |
| `age` | `floor(draw · 30 + 16)`, so 16 through 45 at boot | Grows by `aging.yearsPerSecond` (placeholder `0.1`) per playing second. New citizens start at age 0. At the citizen’s lifespan they die of old age. See [Life, ageing, and hunger](#life-ageing-and-hunger). |
| `speed` | `2.0 + draw · 1.15` | The possessed walk uses `MOVE_SPEED` `8.4` instead. Sleeping AI multiplies `speed` by `0.8`. |
| `mood` | `64 + draw · 22` | Drifts and jumps. See [Resources](resources.md). The HUD word Spirit is this number. |
| `home` | `12 + draw·12` from the plaza, then obstacle-resolved | The sleep target. |
| `bodyIdx`, `skinIdx`, `cloakIdx`, `glowIdx` | Slot plus a small draw, modulo 8, 6, 7, and 5 | Indices for the view. The sim does not store colors. |
| `social`, `phase`, `seed`, `heading` | One draw each | Presentation and facing. `social` is not a relationship. |

`CITIZEN_CAP` is 96, copied from the mesh cap. Births stop at `targetPopulation(era) = min(90, 18 + era · 6)`.

| Age index | Name | Birth target |
| ---: | --- | ---: |
| 0 | Stone | 18 |
| 1 | Neolithic | 24 |
| 2 | Bronze | 30 |
| 3 | Iron | 36 |
| 4 | Classical | 42 |
| 5 | Medieval | 48 |
| 6 | Renaissance | 54 |
| 7 | Industrial | 60 |
| 8 | Sky Mastery | 66 |
| 9 | Modern | 72 |
| 10 | Future | 78 |

Stone’s target equals the starting roster, so Stone does not birth. The 90 ceiling is `CITIZEN_CAP − 6`. The era formula never reaches it. Replacing this cap with organic growth is Phase 5. The replacement, including any ceiling, is `[OWNER DECISION]`. These specs leave the numbers as they are.

A birth runs on a playing step when `food > 18`, the roster is under the current target, and `spawnTimer <= 0`. The timer starts at `4.5` and decreases on every step, including the intro, so it can already have expired when play begins. While the roster sits on the current target, the countdown stops at `0`. It does not drift negative. Under that target the countdown is unchanged, so a low-food block can still leave the timer negative, and a birth still happens on the step the timer is at or under `0`. Raising the cap, or dropping under it, with the timer already held at `0` births on that next playing step when food allows. The new citizen’s role is `pickRole(rosterLengthAfterThePush, eraIndex)`. The timer then becomes `5.0 + draw · 3.5`. The step emits a `birth` event. A newborn starts at age 0. Low food blocks births. Slow starvation is a rule; see [Life, ageing, and hunger](#life-ageing-and-hunger).

Meteor is still the blast that uses `strikeAt`. It removes citizens on the main isle (`skyIsle < 0`) within the impact radius (base `6.5`, brush `M`). Someone farther out, but within `radius · 2.6`, who is not the possessed player, loses 28 mood (clamp 5..100). Lightning is the other god-power removal: it deletes main-isle citizens inside its smite radius and does not apply that fear ring. If the possessed citizen dies, `mode` returns to `'god'` and the selection clears. If the watched citizen dies, the selection clears and watch returns to `'god'`. Wars and disasters can also remove a citizen, after `casualtyEarliest` in `data/civs.json` and `data/disasters.json`. Those deaths use the same possessed-or-watched cleanup. The army is a militia squad, not a soldier calling. See [Civilizations](civilizations.md).

New Life can birth without waiting on `spawnTimer`, still under `targetPopulation` and `CITIZEN_CAP`. The natural timer is unchanged. New Life citizens also start at age 0. Quake and Magnet move main-isle citizens and leave `age` and walked `speed` alone. Inspire adds age progress, not `age`.

## Life, ageing, and hunger

`data/life.json` holds the numbers; `sim/life.js` runs them in `stepLife` every playing step, after citizens move and before rain and meteors. Every number below is a `[OWNER DECISION]` placeholder. Owner decisions, 31 Dec 2026 (`docs/decisions/0009-owner-decisions-31-dec-2026.md`).

- **Ageing.** Every citizen, possessed or AI, gains `aging.yearsPerSecond` (`0.1`) years per playing second. Boot citizens keep their rolled 16..45 ages. Every citizen created later, by birth or New Life, starts at age 0.
- **Old age.** `lifespanFor(state, citizen)` is `lifespanMin + personaHash(seed, id, 9) · (lifespanMax − lifespanMin)`, `70..90` years. A citizen whose age reaches their lifespan is removed, the chronicle says `<name> passes of old age at <years>`, and the selection or possession is cleared the same way as for a meteor death.
- **Slow starvation.** When the granary the step begins with is empty (`food` at 0), `starveTimer` grows by `dt`. Each time it reaches `starvation.secondsPerDeath` (`30` s), one main-isle citizen dies with the chronicle line `Hunger takes <name> — the granaries stand empty`, and the timer keeps the remainder. The victim is the main-isle citizen with the lowest mood, then the lowest id. Sky-isle residents eat from their own stores and never starve. When the step starts with any food above 0 the timer resets to 0 and nobody starves. `starveTimer` lives on the state and is part of the save shape. Note: the prototype clock adds net food every step at every population the birth cap allows, so in quiet play food never sits at 0; the timer counts steps that begin empty (for example right after a meteor empties the granary).
- **Needs and mood.** `sim/life.js` drifts each AI citizen’s needs (`food`, `shelter`, `safety`, 0..100). Food need recovers at `foodRecoverPerSecond` while the granary holds food and falls at `foodDecayPerSecond` when it is empty. Shelter falls at `shelterDecayPerSecond` and recovers at `shelterRecoverPerSecond` in sleep. Safety falls at `safetyWorkDecayPerSecond` at work and recovers at `safetyRecoverPerSecond` in leisure and sleep. Sky-isle residents keep their shelter and ease their safety. The mood target is `moodBase` (the prototype 66) minus `moodPenalty` (`28`) times the average gap of needs below `lowLine` (`30`). Mood eases toward that target by the prototype rate `0.015 · dt`, floored at 15. Possessed citizens do not drift (their life waits for the player).
- **Traits nudge action choice.** In the work phase, `trySocialize` rolls against `socialChanceBase` (`0.08`) scaled by each trait’s `socialize / work` weights, capped at `socialChanceMax` (`0.5`). The roll uses `personaHash(seed, id, 1000 + step)` and no RNG stream. On success the citizen picks `socialize` through `performAction`, stays put to talk, and keeps a quiet pick. Traits also add `traitYieldBonus[trait][channel]` to calling yields, so a citizen prefers the callings their traits favour. All weights and bonuses are placeholders in `data/citizens.json`. Family links stay a record.

## Callings

`pickRole(index, era)` is `ROLE_SETS[min(era, 10)][index mod length]`. Boot forces the Stone list by index in spawn order. Each age crossing (`onEra`) walks the roster in current array order and reassigns every AI citizen who is still on the main isle, clears their routine, and sets `wait` to `draw · 2`. The index is the array index, so a meteor that removed someone shifts later callings at the next age. Citizens in state `'player'` or with `skyIsle >= 0` keep the role they had.

The lists are the prototype’s. Duplicates are intentional (Stone has two Foragers).

| Age | Callings, in index order |
| --- | --- |
| Stone | Forager, Forager, Hunter, Woodcutter, Herbalist, Healer, Storyteller, Mystic |
| Neolithic | Farmer, Forager, Fisher, Woodcutter, Builder, Herder, Potter, Weaver, Healer, Storyteller |
| Bronze | Farmer, Builder, Fisher, Miner, Smith, Priest, Weaver, Trader, Mason, Scholar, Skywatcher |
| Iron | Farmer, Miner, Smith, Builder, Mason, Soldier, Trader, Scribe, Fisher, Carpenter, Navigator |
| Classical | Farmer, Mason, Architect, Scholar, Priest, Artisan, Sailor, Healer, Storyteller, Engineer, Dockhand |
| Medieval | Farmer, Smith, Soldier, Mason, Carpenter, Priest, Trader, Baker, Weaver, Scholar, Herder |
| Renaissance | Scholar, Painter, Architect, Navigator, Merchant, Engineer, Astronomer, Artisan, Trader, Sailor, Baker, Herbalist |
| Industrial | Engineer, Smith, Miner, Artisan, Porter, Merchant, Navigator, Scholar, Soldier, Builder, Liftwright, Scientist |
| Sky Mastery | Skyrider, Liftwright, Starwright, Skyfarmer, Engineer, Artisan, Navigator, Scholar, Builder, Soldier, Porter, Merchant |
| Modern | Scientist, Engineer, Skyfarmer, Skyrider, Scholar, Artisan, Architect, Navigator, Healer, Painter, Astronomer, Merchant |
| Future | Starwright, Skyrider, Engineer, Scientist, Architect, Artisan, Scholar, Skyfarmer, Liftwright, Healer, Mystic, Painter |

`ROLE_INFO` maps each name to a work-spot key plus a “going” sentence and an “at” sentence. Spot keys: `forest`, `fields`, `water`, `build`, `altar`, `plaza`, `workshop`, `market`, `mine`, `lookout`, `harbor`, `skyport`, `rim`. A builder walks to a revealed house (three tries, preferring nearer). Everyone else walks to one of the three nearest spots in that pool, with a small jitter, then obstacle-resolved. Farmers and herders use the forest until age index 1. A citizen marked with `taskId` by a god task is walked by `sim/tasks.js` instead and skips the routine AI until the task finishes. See [Tasks](tasks.md).

### Calling yields

Every work action, whether the AI work routine or the possessed player’s `act work`, adds the calling’s yield from `data/callings.json`. `sim/callings.js` reads the table for the citizen’s role. Each row is `{ channel, amount }`; every amount is a `[OWNER DECISION]` placeholder.

| Channel | What the yield changes |
| --- | --- |
| `food` | The world food store (cap 120). Foragers, Hunters, Farmers, Herders, Fishers, Bakers, Skyfarmers. |
| `faith` | The world Faith store (cap 100). Priests, Mystics, Scribes, Scholars, Skywatchers, Astronomers, Scientists, Starwrights. |
| `wood` | The worker’s tribe stock (clamped to `stockMax`, 80). Woodcutters, Builders, Carpenters, Engineers, Navigators, Sailors, Dockhands. |
| `stone` | The worker’s tribe stock (clamped to 80). Miners, Masons, Smiths, Potters, Artisans, Architects, Liftwrights. |
| `wealth` | The worker’s tribe stock (clamped to 80). Weavers, Painters, Traders, Merchants, Porters, Skyriders. |
| `mood` | The worker’s own mood (5..100). Herbalists, Healers, Storytellers. |
| `morale` | The worker’s tribe morale (5..100). Soldiers. |

A trait bonus from `traitYieldBonus` in `data/citizens.json` scales the amount. AI work stays quiet: no chronicle or history line. The possessed player’s `act work` still writes its usual line. A role missing from the table falls back to `default` (`food`). Coin as a currency beyond the tribe’s wealth stock, and the exact yield amounts, stay `[OWNER DECISION]`.

## Persona

`data/citizens.json` and `sim/persona.js` add four fields to every citizen without spending any RNG draw. `traits` holds two distinct ids from the trait table, chosen by a hash of `state.seed` and the citizen id. `needs` holds `food`, `shelter`, and `safety`, filled from `needStart`. `family` holds `partnerId`, `parentIds`, and `childIds`. `memory` holds recent entries, capped at `memoryLimit`; `remember` drops the oldest.

At boot, `attachPersonas` runs after tribes are bound. Same-tribe adults are paired as partners in id order. A later citizen, such as a birth, pairs with an unpaired same-tribe adult when one exists; otherwise the citizen becomes a child of a deterministic same-tribe couple and both parents list the child. Sky-isle founders pair inside their own civ. Family ids are not cleared when a citizen dies: the dead id stays on the record and `findCitizen` returns `null`. `talk` adds a `talk` memory entry to both citizens, and a birth adds a `birth` entry. Since the owner decisions of 31 Dec 2026, the step reads traits and needs: low needs lower the mood target, traits nudge the work routine toward quiet socialize picks, and traits scale calling yields. Family links stay a record. Every number in `data/citizens.json` is a `[OWNER DECISION]` placeholder.

## The day

The walk reads `tod · 24` as an hour. This is the sim schedule. The HUD names (Deep Night through Night) are a different labeling of the same `tod` in `src/main.js`, and they are not rules. The hour thresholds, wait ranges, speed scale, and sleep copy live in `data/routines.json` and load through `sim/routines.js`. The values in that file are the prototype's, moved out of `sim/citizens.js`; changing one is a pace change and is `[OWNER DECISION]`. On the main isle, the work, sleep, and leisure phases pick their targets through `performAction` in `sim/actions.js` (`work`, `sleep`, `leisure`). Sleep and leisure are quiet catalog actions: no chronicle line and no page control. See [Actions](actions.md).

| Hour | Phase | Wait once they arrive |
| --- | --- | --- |
| `< 6` or `> 20.8` | sleep, target = `home` | `16 + draw · 13` seconds |
| `>= 17.2` and `<= 20.8` | leisure, market or plaza | `7 + draw · 8` |
| otherwise (`6` through just under `17.2`) | work, the calling’s spot | `6 + draw · 7` |

Boot `tod` is `0.405`, hour `9.72`, so the intro walk is work. Time of day does not advance until `begin`.

AI steps toward `tx, tz` at `speed` (or `0.8 · speed` while sleeping). A trip longer than `12` that is not gathering (`forest`, `fields`, `water`, `rim`) prefers a road when both ends are within `8` of one. On the road the step is multiplied by `1.12`. The stored `speed` stays in the prototype range. A short hop cuts the grass. Within `0.42` they wait, then pick a new target of the same phase. Facing eases toward the travel heading by `dt · 7`. Mood eases toward the need-aware target in `sim/life.js` (`moodBase` 66 minus the need penalty). See [Resources](resources.md) and [Buildings](building.md). Obstacle push uses radius `0.42`, then `clampToIsland` with margin `2.4`. Grown houses add their footprint. AI walks the main isle except for two sky cases: once airships exist, one main-isle visitor at a time walks to the Skyport and stays on an open sky isle for a while (see [Sky isles, vessels, and trade](trade.md)), and sky residents live on their own isle. Sky residents and visitors follow their own work, leisure, and sleep routines on the isle and never use main-isle roads. A possessed citizen does not take the road bonus. A militia squad prefers a road and a bridge; see [Civilizations](civilizations.md).

## Possession

`possess` sets that citizen’s `state` to `'player'` and forces `skyIsle` to `-1`. A citizen who was on a sky isle (a resident or a visitor) comes home first through `sendHome`, parked near the plaza, so they never stay at the far sky-isle world point; anyone on the main isle stays in place and samples `groundHeight` at their current `x, z`. They leave the AI loop. A possessed citizen waits for the player (owner decision, 31 Dec 2026): the calling is suspended for as long as `state` is `'player'`.

`move` normalizes `dx, dy` and steps `MOVE_SPEED` (`8.4`) times `dt`. On the main isle the point is obstacle-resolved (radius `0.42`) and clamped with margin `2.2`. On a sky isle it uses `skyClampToIsland` with margin `1.8` and `skySurfaceAt` for `y`. A stick shorter than `0.01` does not move. After that step’s sky ease, every citizen with `skyIsle >= 0` samples `skySurfaceAt` again from the pose at the step’s final `skyBlend` and `elapsed`. A possessed citizen standing still follows the bobbing surface. `x` and `z` stay put until a move.

`release` sets `state` back to `'ai'`, clears the routine, and sets the walk target to where they stand, unless they are on a sky isle. In that case `sendHome` parks them at the plaza approach `(plaza + (2.2, 1.8))`, obstacle-resolved, with `skyIsle` `-1`. `mode` becomes `'watch'`.

`pick` watches a citizen without taking them out of AI. A right-click tap (`button === 2`) or a plain tap while watching returns the camera mode to `'god'`. The camera itself is the view. The owner kept the close follow camera for now (31 Dec 2026). The sim has no camera.

## Citizen story

While watching or possessing a citizen, the **Story** button on their card opens a view-only panel built by `citizenStory` in `sim/history.js` from `state.history`. The panel lists the newest entries first with the day and a plain label (`Born`, `Deed`, `New age`, `Milestone`, or `World`). Its header also shows the citizen's current standing (`reputationOf` in `sim/consequences.js`). The story itself is read from the ledger only: it adds no commands, no save fields, and no rules. Opening or closing the panel leaves the sim unchanged. See [Simulation](simulation.md) and [Consequences](consequences.md).

## Later

Roads are a preference, not a requirement. Issue `#17` records that in [Buildings](building.md). Inhabited sky isles are still open. How an army is represented beyond the militia squad is `[OWNER DECISION]`. Phase 3’s question of two players possessing one citizen is on hold: the game is single player for now (owner decision, 31 Dec 2026). Nothing here saves a citizen.
