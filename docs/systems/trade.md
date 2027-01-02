# Sky isles, vessels, and trade

Issue `#16`. The rules live in `sim/trade.js`. Unlock ages and the land scale are owner decisions from 28 Dec 2026. Vessel cost, capacity, speed, sail frequency, coin price, and colony numbers are temporary placeholders in `data/trade.json`, each marked `[OWNER DECISION]`. `sim/` still steps at `1/60` and does not import Three.js.

The page draws vessels and route lines from sim poses in `src/trade-view.js`. Boats and airships are real, visible objects that move between the lands (owner decision, 31 Dec 2026). The god camera pans freely once the sky is open.

## Land

The main isle and the four sky isles are `1.5` times wider than the prototype. `radiusAt` is the old rim times `landScale`. The seeded village still rejects plots against `layoutRadiusAt`, the prototype rim, so seed `90210` keeps 66 houses, 14 fields, 44 forest spots, and 14 blooms. New houses may use the wider rim. The 96-house soft cap is unchanged and still counts main-isle houses only.

Sky-isle `x`, `z`, and `r` come from `data/islands.json`. Owner decision (31 Dec 2026): the four isles sit far from the main island, not above it. Their centres sit `349` to `400` from the origin, beyond the main-isle rim (about `155`). The `x` and `z` values are `[OWNER DECISION]` placeholders until the owner sets the distance. The old `168` god-camera focus clamp is dropped, so with the sky open the god camera pans freely and can reach the far isles. Before the sky opens it still stops at the main-isle edge.

## Isle order

| Isle | Opens | Starts with |
| --- | --- | --- |
| Verdant Reach | Bronze (age 2) | Ashen Court, population 12 |
| Mistveil Crag | Iron (age 3) | Stormreach, population 12 |
| Emberdrift | Classical (age 4) | empty, colonized by airship |
| Halo Arch | Medieval (age 5) | empty, colonized by airship |

The four shrines are removed (owner decision, 31 Dec 2026). `skyOpen` becomes true when the first isle opens. Each isle has its own `skyIsleBlend`. Each isle keeps its glowing skyway pad: interacting on a pad travels to the next travelable isle in index order, wrapping from the last isle to isle 0.

Ashen Court and Stormreach are `location: "sky-isle"`. Their residents spawn when that isle opens. They use the same stock, growth, and house rules as the main-isle tribes. The birth cap and global food income still count main-isle citizens only.

## Vessels

| Kind | Unlocks | Role |
| --- | --- | --- |
| Boat | Neolithic (age 1) | Surface trade on river and sea |
| Airship | Iron (age 3) | The only way to reach a sky isle |

The first isle opens at Bronze and stays unreachable for one full age. Possessed skyway travel uses the same gate. Debug placement helpers used by tests may still land on an open isle.

Civ and trade movement no longer teleports. A vessel stores owner, endpoints, cargo, and route progress. Arrival settles stock. The god camera is not bound to a vessel.

## Trade

A route forms between two civs whose stance is `trade` or `allied` and who are reachable: boats for two surface civs, airships when either civ lives on a sky isle.

A civ pays the vessel build cost once to own that hull, then reuses it. Each sailing loads surplus food, wood, and stone up to capacity. On arrival the destination buys as much cargo as its wealth can pay and its stores can hold under the stock ceiling (`stockMax`), at `coinPerGood`. Unsold goods return to the origin, clamped to the same ceiling, so neither side's stock passes `stockMax`. Goods and coin are conserved when there is room. Diplomacy no longer moves food or wealth instantly.

Sky-isle raids after Iron fly as airships and resolve with the existing raid stock and house rules.

## Colonies

When an empty isle opens and airships exist, the surface tribe with the largest population sends colonists if it can pay the founding cost and an airship. Arrival founds a new civ on that isle. Starting population, cost, and stock are placeholders in `data/trade.json`.

## Sky visits and isle life

`sim/sky-life.js` reads `data/sky.json`. Every number there is an `[OWNER DECISION]` placeholder.

**Visits.** Once airships exist, one wave starts every `visits.interval` seconds. A wave marks `state.skyVisitWave` and picks one eligible AI citizen on the main isle (not on a god task, not already visiting) with a seeded hash. That citizen keeps their normal phase routine and walks to the Skyport. Within `visits.walkReach` of the Skyport they step onto an open isle chosen by a seeded hash, stay `visits.stay` seconds, and wander near the isle home glade. At most `visits.maxVisitors` main-isle visitors may be away or walking at once. When the stay ends, the visitor returns to the Skyport, clears the visit markers, and picks the routine for the current phase in the same step. Visitors count toward the main-isle birth cap while they are away, so a return never pushes the main isle over its cap. The departure, arrival, and return write tagged history rows, so a citizen's story shows the trip. Assuming a visitor's life cancels the visit.

**Isle life.** Sky residents keep a phase routine on their own isle. In work hours they walk to a forage spot around their home and add `residents.forageFood` to their tribe's food stock (clamped to `CIV_RULES.stockMax`), lifting mood by `residents.forageMood`. At leisure they visit neighbours and lift nearby sky-dweller mood by `residents.socialMood` within `residents.socialRadius`. At night they rest near home and lift mood by `residents.restMood`. Waits and radii are placeholders in `data/sky.json`. Resident work stays quiet: no chronicle rows. The card status names what a resident or visitor is doing.

Visitor markers (`visitTarget`, `visitIsle`, `visitUntil`, `skyVisitWave`) sit on citizens and on `state.skyVisitWave`. Save version `6` adds `skyVisitWave`; versions `1` to `5` load through `migrateSaveState` (ADR 0010), with `skyVisitWave: 0`. The sky-visit wave is plain state, so visits replay from the seed and resume after a reload.

## Placeholders in `data/trade.json`

The owner kept these stand-in numbers on 31 Dec 2026 until playtest.

| Key | Placeholder | Status |
| --- | --- | --- |
| `boat.buildCost` | food 8, wood 10, stone 2, wealth 4 | `[OWNER DECISION]` |
| `boat.capacity` | 8 | `[OWNER DECISION]` |
| `boat.speed` | 6 | `[OWNER DECISION]` |
| `airship.buildCost` | food 10, wood 8, stone 6, wealth 8 | `[OWNER DECISION]` |
| `airship.capacity` | 6 | `[OWNER DECISION]` |
| `airship.speed` | 7.5 | `[OWNER DECISION]` |
| `sailInterval` | 45 | `[OWNER DECISION]` |
| `coinPerGood` | 1 | `[OWNER DECISION]` |
| `colony.population` | 6 | `[OWNER DECISION]` |
| `colony.buildCost` | food 12, wood 8, stone 6, wealth 6 | `[OWNER DECISION]` |
| `colony.stock` | food 18, wood 10, stone 8, wealth 6 | `[OWNER DECISION]` |
| `maxVessels` | 8 | `[OWNER DECISION]` |

## Placeholders in `data/sky.json`

| Key | Placeholder | Status |
| --- | --- | --- |
| `visits.interval` | 80 s between visit waves | `[OWNER DECISION]` |
| `visits.stay` | 14 s on the isle | `[OWNER DECISION]` |
| `visits.maxVisitors` | 1 away or walking at once | `[OWNER DECISION]` |
| `visits.walkReach` | 4.6 m from the Skyport | `[OWNER DECISION]` |
| `visits.wanderRadius` | 5 m around the isle home | `[OWNER DECISION]` |
| `visits.wanderWaitMin` / `wanderWaitMax` | 3–4 s between wanders | `[OWNER DECISION]` |
| `residents.workRadiusMin` / `workRadiusMax` | 3–9 m forage ring | `[OWNER DECISION]` |
| `residents.leisureRadius` | 7 m | `[OWNER DECISION]` |
| `residents.restRadius` | 2.2 m | `[OWNER DECISION]` |
| `residents.workWaitMin` / `workWaitMax` | 6–10 s | `[OWNER DECISION]` |
| `residents.leisureWaitMin` / `leisureWaitMax` | 4–7 s | `[OWNER DECISION]` |
| `residents.sleepWaitMin` / `sleepWaitMax` | 10–14 s | `[OWNER DECISION]` |
| `residents.forageFood` | 0.5 food per forage | `[OWNER DECISION]` |
| `residents.forageMood` | +2 mood | `[OWNER DECISION]` |
| `residents.socialMood` | +3 mood | `[OWNER DECISION]` |
| `residents.socialRadius` | 3.6 m | `[OWNER DECISION]` |
| `residents.restMood` | +2 mood | `[OWNER DECISION]` |

Owner-set values, not placeholders: `landScale` 1.5, boat unlock Neolithic, airship unlock Iron, isle unlocks Bronze / Iron / Classical / Medieval. `godFocusClamp` 168 is dropped by the owner answer of 31 Dec 2026 (see `docs/decisions/0009-owner-decisions-31-dec-2026.md`). `data/islands.json` `x` and `z` are `[OWNER DECISION]` placeholders.
