# Buildings, roads, and bridges

Issue `#17`. Placement, roads, bridges, and organic growth live in `sim/`. The page only draws the records. Every new number is in `data/buildings.json` or `data/architecture.json`. Food, faith, cooldowns, the birth cap, and `DAY_LENGTH` are unchanged.

The seeded village of 66 houses is still the prototype layout (`createLayout`, world seed `90210`). Those plots keep `unlockEra`, so the starting village still reveals with the age and the obstacle radii stay the ones [World](world.md) already records. After the hub roads exist, a seeded plot that fails `buildingSiteOk` — including slope, river, bridge, and road clearance — moves to the nearest valid pad. That reveal is not the growth rule. A new house is appended only when a tribe’s population and stock can pay for a pad that passes the same tests.

## Terrain queries

`slopeAt` in `sim/terrain.js` is rise over run from `groundHeight` at a fixed 0.8 step. `nearestRiverSample` and `riverSide` in `sim/river.js` read the river polyline. `distToRiver` is unchanged. A dug river channel from the Dig River task also counts as water: a pad must keep the channel’s `halfWidth` plus `riverClearance` from its centreline (`sim/canals.js`). Nothing in this path calls `Math.random` or the wall clock.

A house pad is rejected unless all of these hold (`placement` in `data/buildings.json`):

| Test | Default |
| --- | ---: |
| Slope | at most `0.22` |
| River clearance | `6.6` |
| Other houses | `5.05` |
| Forest spots | `3.4` |
| Fields | `6.2` |
| Sites, past the site radius | `3.8` |
| Bridges | `4.2` |
| Plaza | `10.4` |
| Ancestor tree | `8.8` |
| Altar | `4.4` |
| Isle rim | `7.5` inside `radiusAt` |
| Obstacle radius once built | `2.15` |

## Bridges

`spansRiver` accepts a deck only when the center sits on a river sample (inside that sample’s half-width), the long axis is perpendicular to the flow (`axisDot` at most `0.28`), and the two anchors sit on opposite banks outside the channel. Slope of the center and both banks must be at most `0.34`. Span must sit between `5.2` and `14`. Bank anchors are `riverHalfW + 1.45` out along the normal. A candidate that fails walks up to `8` samples either way along the polyline. A point in the open, including the plaza, does not pass.

Seed `90210` emits two bridges: one on the Reedmark–Goldhollow road (shared with the plaza–Goldhollow road) and one on the Goldhollow–Mossveil road. The Mossveil–Reedmark road stays on the west bank and has no bridge.

The view no longer draws the single hardcoded deck or the baseline path ribbons. It draws these records.

## Roads

`planRoadNetwork` links Reedmark, Goldhollow, and Mossveil to each other and each of them to the plaza. Samples start `3.2` apart, then the polyline densifies and detours so no house footprint sits on the road. Clearance is the house footprint `2.15` plus the drawn half-width `1.15`. The road width drawn by the view is `1.15`.

Citizens prefer a road when the trip is longer than `12` and the calling is not gathering. Gathering spots are `forest`, `fields`, `water`, and `rim`. Those walks cut the grass. Sleep and leisure use the road when the trip is long and both ends are within `8` of a road. On the road (`2.15` or closer) the step is multiplied by `1.12`. The stored `speed` is not changed. A possessed player still cuts the grass. A militia squad prefers a road on a long march and uses a bridge when the straight line would enter the channel.

A new cluster farther than `16` from the network gets a spur. The spur stops short of the house footprint and detours around other houses. It is kept when it does not cross the channel, or when the crossing produced a bridge.

## Five families

`data/architecture.json` maps the eleven ages onto five mesh families. The renderer picks the family from `state.structures[].tierId`. A house starts as the family of the age that revealed or built it. When the age advances, each standing house adopts the current family after `2 + (layoutIndex % 7) · 3.5` seconds. The stagger is deterministic. Damaged and collapsed states still come from `state.structures`: wear darkens the mesh, a collapsed house is hidden, and the rubble and tribe banners from issue `#18` stay. A small cloth on each standing house takes the owner’s banner color when the structure has a `civId`.

| Tier | Family | Ages |
| ---: | --- | --- |
| 1 | Woven and thatch (`thatch`) | Stone, Neolithic, Bronze |
| 2 | Timber and stone (`cottage`) | Iron, Classical |
| 3 | Stone hall (`hall`) | Medieval, Renaissance |
| 4 | Brick and glass (`brick`) | Industrial, Modern |
| 5 | Aether stone (`aether`) | Sky Mastery, Future |

Sky Mastery is age index 8 and Modern is 9, so tier 5 is not the next row after tier 4. The table is the owner’s grouping. Industrial and Modern share brick and glass. Sky Mastery and Future share the glowing spire.

## Organic growth

`stepSettlement` runs after disasters, only while `phase` is `'playing'`. It draws on `growthRng` (`seed + 17017`), not the citizen generator and not `societyRng`. The timer starts at `16` seconds and resets by `16` after each attempt.

For each island tribe, in roster order, a house is added when:

- standing houses plus seeded houses are under the soft cap `96`
- the isle’s population is under `90`
- that tribe’s population is at least `2` times (its grown houses + 1)
- food, wood, and stone stay at or above `14`, `3`, and `1` after paying `4`, `3`, and `2`

The pad is a seeded search of `48` tries around the tribe’s home, then around houses that tribe already has. The first try that passes the terrain tests is the pad. The structure is appended with integrity `1` and `collapsed` false, so wars, raids, repair, and Bless still scar and mend it. Sky-isle civs grow houses on their own isle after it opens. The 96-house soft cap still counts main-isle houses only. The wider rim gives those tribes more legal pads.

The birth cap `min(90, 18 + era · 6)` is not this ceiling. `popSoftCap` `90` only stops new houses. It does not change births.

`tryGrow` also accepts `opts.cost` and `opts.ignorePop`. The `build` citizen action (`data/actions.json`, see [Actions](actions.md)) uses both: a house is raised at once through the same pad search, stock reserves, and soft caps, paid from the action table's `[OWNER DECISION]` cost, without the per-house population gate. Organic growth passes neither option, so its numbers, draws, and results do not change.

The polish pass changed these growth knobs so organic houses, rather than the 66 seeded `unlockEra` plots, are the main expander. The soft cap stays 96.

| Key | Old | New |
| --- | ---: | ---: |
| `growth.interval` | 36 | 16 |
| `growth.popPerHouse` | 4 | 2 |
| `growth.foodCost` | 6 | 4 |
| `growth.woodCost` | 5 | 3 |
| `growth.stoneCost` | 3 | 2 |
| `growth.foodReserve` | 18 | 14 |
| `growth.woodReserve` | 4 | 3 |
| `growth.stoneReserve` | 2 | 1 |
