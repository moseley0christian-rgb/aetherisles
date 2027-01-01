# Sky isles, vessels, and trade

Issue `#16`. The rules live in `sim/trade.js`. Unlock ages and the land scale are owner decisions from 28 Dec 2026. Vessel cost, capacity, speed, sail frequency, coin price, and colony numbers are temporary placeholders in `data/trade.json`, each marked `[OWNER DECISION]`. `sim/` still steps at `1/60` and does not import Three.js.

The page draws vessels and route lines from sim poses in `src/trade-view.js`. The god camera still moves freely. Owner decision (31 Dec 2026): boats and airships are real objects the player can see travelling between lands.

## Land

The main isle and the four sky isles are `1.5` times wider than the prototype. `radiusAt` is the old rim times `landScale`. The seeded village still rejects plots against `layoutRadiusAt`, the prototype rim, so seed `90210` keeps 66 houses, 14 fields, 44 forest spots, and 14 blooms. New houses may use the wider rim. The 96-house soft cap is unchanged and still counts main-isle houses only.

Sky-isle `x`, `z`, and `r` in `data/islands.json` are the prototype numbers times `1.5`, so the isles stay outside the wider coast. Owner answer, 31 Dec 2026: the `168` (`112 × 1.5`) god-camera focus clamp is dropped so the god camera moves further and can pan to the sky isles (ADR 0009; not built yet). The isles also move far from the main island in their own PR.

## Isle order

| Isle | Opens | Starts with |
| --- | --- | --- |
| Verdant Reach | Bronze (age 2) | Ashen Court, population 12 |
| Mistveil Crag | Iron (age 3) | Stormreach, population 12 |
| Emberdrift | Classical (age 4) | empty, colonized by airship |
| Halo Arch | Medieval (age 5) | empty, colonized by airship |

The four shrines are removed (owner decision, 31 Dec 2026). The sky isles sit far from the main island, not above it (owner decision, 31 Dec 2026). Neither change is built yet. `skyOpen` becomes true when the first isle opens. Each isle has its own `skyIsleBlend`.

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

A civ pays the vessel build cost once to own that hull, then reuses it. Each sailing loads surplus food, wood, and stone up to capacity. On arrival the destination buys as much cargo as its wealth can pay, at `coinPerGood`. Unsold goods return to the origin. Goods and coin are conserved by that settlement. Diplomacy no longer moves food or wealth instantly.

Sky-isle raids after Iron fly as airships and resolve with the existing raid stock and house rules.

## Colonies

When an empty isle opens and airships exist, the surface tribe with the largest population sends colonists if it can pay the founding cost and an airship. Arrival founds a new civ on that isle. Starting population, cost, and stock are placeholders in `data/trade.json`.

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

Owner-set values, not placeholders: `landScale` 1.5, boat unlock Neolithic, airship unlock Iron, isle unlocks Bronze / Iron / Classical / Medieval. `godFocusClamp` 168 is dropped by the owner answer of 31 Dec 2026.
