# Age technologies

Owner decision, 31 Dec 2026 (`docs/decisions/0009-owner-decisions-31-dec-2026.md`): every age subtitle becomes a real system, in the age it describes. "In the age" means the system switches on from that age index on and stays on. The rules live in `sim/technology.js`; the eleven entries and every number live in `data/technologies.json`. The names and subtitles match `data/eras.json`.

Every new number below is a `[OWNER DECISION]` placeholder until playtest. The timing in `data/ages.json` and `DAY_LENGTH` (170) are unchanged.

## How a step applies them

Each playing step, `stepTechnology` runs after trade and before the sky blends:

1. Active entries are every row with `eraIndex <= state.eraIndex`. A direct jump of `state.eraIndex` (tests, debug hooks) unlocks the skipped entries on the next step.
2. The five age stocks on `state.tech` fill at the active `perSecond` rate, up to their `cap`: `ideas`, `science`, `steel`, `crystals`, and `energy`. A stock never grows before its age.
3. Each `wonder` entry raises one record on `state.tech.wonders` for every main-island tribe that does not have it yet, and writes one chronicle line per tribe. A record is `{ key, id, name, civId, eraIndex, day, x, z }`. A tribe gets each wonder once.
4. Food rises by `foodPerSecond` plus `fieldFoodPerSecond` times the integrity of standing fields (a collapsed field counts 0), clamped to `0..120`. Faith rises by the entry `faithPerSecond` plus the stock conversions, clamped to `0..100`.
5. Every civilization with people gets `civYields` of wood, stone, and wealth per second, multiplied by the output multiplier and clamped to `stockMax` (80). Food stays global and never goes to a tribe's stock, so diplomacy keeps its own food rules.

Stocks convert through `stockEffects`:

| Key | Value | Effect |
| --- | ---: | --- |
| `ideasFaithPerSecond` | 0.0008 | Faith per second per idea point. |
| `scienceYieldPerPoint` | 0.001 | Output multiplier per science point. |
| `energyYieldPerPoint` | 0.0015 | Output multiplier per energy point. |
| `yieldMultiplierCap` | 0.35 | Ceiling on the combined output bonus. |
| `steelDefensePerPoint` | 0.002 | Defense per steel point. |
| `defenseCap` | 0.6 | Ceiling on total defense. |
| `crystalsCargoPerPoint` | 0.05 | Airship cargo per crystal point (floored). |

`defense` reduces what a raid or skirmish steals and the building damage in a raid, skirmish, or war clash: the amount is multiplied by `1 - defense`. Disasters and god powers are not reduced. The output multiplier scales the technology `civYields` only; the prototype food and faith clock in `sim/clock.js` is unchanged.

## The eleven systems

| Index | Age | Subtitle | What runs from this age on | Placeholder numbers |
| ---: | --- | --- | --- | --- |
| 0 | Stone | Fire, shelter & foraging | Hearth and shelter comfort; foraging brings food | `foodPerSecond` 0.02; `moodBonus` 3 |
| 1 | Neolithic | Farming & the first village | Standing fields feed the people; the village stores wood and stone | `fieldFoodPerSecond` 0.008; `civYields.wood` 0.012; `civYields.stone` 0.008 |
| 2 | Bronze | Metalwork & the sky opens | Metal tools raise wood and stone yield; the sky opens (existing rule) | `civYields.wood` 0.01; `civYields.stone` 0.025; `civYields.wealth` 0.006 |
| 3 | Iron | Roads, coin & larger armies | Roads (existing rule); coin is minted; militia war squads gain members | `civYields.stone` 0.01; `civYields.wealth` 0.02; `warSquadBonus` 2 |
| 4 | Classical | Philosophy & great wonders | Scholars raise ideas; each main-island tribe raises a Great Wonder that lifts faith | `ideas.perSecond` 0.05, `ideas.cap` 40; `wonder.faithPerSecond` 0.005 |
| 5 | Medieval | Castles & cathedral spires | Castles blunt raids, skirmishes, and war; cathedral spires raise faith | `defense` 0.2; `faithPerSecond` 0.004 |
| 6 | Renaissance | Science & navigation | Science raises output; navigation speeds boats and airships | `science.perSecond` 0.04, `science.cap` 60; `boatSpeedBonus` 0.15; `airshipSpeedBonus` 0.1 |
| 7 | Industrial | Steam, steel & smokestacks | Steam speeds travel; steel strengthens defense; factories raise output; larger boat and airship holds | `steel.perSecond` 0.05, `steel.cap` 80; `civYields` wood 0.015 / stone 0.02 / wealth 0.02; `boatSpeedBonus` 0.15; `airshipSpeedBonus` 0.1; `boatCapacityBonus` 2; `airshipCapacityBonus` 1 |
| 8 | Sky Mastery | Lift crystals & sky galleons | Lift crystals fill airship holds; sky galleons carry more and fly faster | `crystals.perSecond` 0.05, `crystals.cap` 60; `airshipSpeedBonus` 0.15; `airshipCapacityBonus` 3 |
| 9 | Modern | Electricity & flight | Electricity raises town output and comfort; flight speeds airships | `energy.perSecond` 0.05, `energy.cap` 60; `moodBonus` 3; `boatSpeedBonus` 0.1; `airshipSpeedBonus` 0.25 |
| 10 | Future | Arcologies & living stars | Arcologies raise the housing limit; living stars bring food, faith, and comfort | `arcologyHousing` 12; `foodPerSecond` 0.05; `faithPerSecond` 0.01; `moodBonus` 4 |

All active entries add together. For example, at Iron a tribe gets the Neolithic, Bronze, and Iron yields; at Future the mood target bonus is 3 + 3 + 4 = 10. The stock conversions also add: at Future with full stocks, the output multiplier is `1 + 60·0.001 + 60·0.0015 = 1.15` and total defense is `0.2 + 80·0.002 = 0.36`.

## Where the helpers plug in

- `sim/citizens.js`: AI mood eases toward `min(100, 66 + techMoodBonus(state))` (69 at Stone, up to 76 with every comfort bonus). `populationCap(state)` is `min(90, targetPopulation(era) + techHousingBonus(state))`; only Future arcologies move it (78 to 90).
- `sim/powers.js`: New Life uses the same `populationCap`.
- `sim/civs.js`: war squads spawn with `CIV_RULES.war.squadMembers + techWarSquadBonus(state)` (4 to 6). Raid, skirmish, and clash losses read `1 - techDefense(state)`.
- `sim/trade.js`: trade cargo uses `techVesselCapacity(state, kind, base)` and vessel speed uses `techVesselSpeed(state, kind, base)`.
- `sim/state.js` boots `state.tech = { ideas, science, steel, crystals, energy, wonders }`. `sim/save.js` requires it, so an old save without `tech` is rejected with `tech must be an object`.

## What this does not do

- The view still recolors houses and scales them by age (`src/world.js`). From Classical on, `src/age-view.js` also draws the landmark for each unlocked age system: a Great Wonder at each main-island tribe, then a castle and cathedral, an observatory, a smokestack, a lift crystal, plaza lamps, and a Future arcology with living stars. Each landmark pad fits the mesh footprint and keeps clear of houses, fields, roads, river, canals, sites, and task works; the eight Modern lamps are tall with a warm glow head. Those meshes are view only. They add no HUD panel and they do not change a rule.
- It draws no RNG. Same seed, commands, and steps give the same state, and `state.tech` round-trips through JSON.
- It does not change `sim/clock.js`, `data/ages.json`, `DAY_LENGTH`, the food and faith caps, or the prototype food and faith formulas.
