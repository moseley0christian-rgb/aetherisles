# World, terrain, and sky isles

`sim/terrain.js` answers height and the isle edge. `sim/river.js` is the river polyline and the bridge. `sim/layout.js` places sites, houses, fields, forest spots, and blooms from `WORLD_SEED` (`90210`). `sim/sky.js` poses the four sky isles. The view copies those poses onto meshes. Sky walking reads the poses, not live `THREE.Group` transforms.

Seed `90210` is one generator shared with the prototype’s decorative draws. `createLayout` spends those draws (`discardLowerIsle`, `discardVines`) so house and forest coordinates stay where the prototype put them. Removing a decorative draw moves the houses. That seed also feeds grove scatter in the view through `SKY_GROVE_SEED_BASE` (`1337`) and `SKY_GROVE_SEED_STRIDE` (`97`): `1337 + isleIndex * 97`. Those two constants are not read by a rule. They keep the view’s trees on the same stream the tests lock.

## Terrain

The main isle is a height field around the origin.

- `layoutRadiusAt(theta)` = `92 + 6.2·sin(3θ+0.6) + 3.3·sin(5θ+1.7) + 2·cos(7θ)`. The seeded village still uses this rim.
- `radiusAt(theta)` = `layoutRadiusAt(theta) · 1.5`. Walking, growth, and the drawn coast use the wider isle.
- `rawHeight` is a radial dome plus two hills: base `1.45 + 2.1·clamp(1 − r/108, 0, 1)^1.15`, plus `sin(x·0.052+0.7)·cos(z·0.046−0.4)` and `0.52·sin((x+z)·0.082+1.3)`.
- `groundHeight` flattens toward the plaza height inside a smooth step from radius 7 to 11.5, and toward the ancestor-tree height (weight `0.92`) inside a smooth step from 8 to 12.5. Toward the rim, from `0.86·radiusAt` to `1.02·radiusAt`, height lerps toward `0.55` with weight `rim · 0.8`.
- `groundHeight(x, z, edits)` then applies the saved god-shaped terrain edits from `state.terrainEdits`, oldest first. Each edit has a center `x, z`, a `radius`, and a flat top `inner`. The weight is 1 inside `inner` and eases to 0 at `radius`. `raise` adds `amount`; `lower` cuts by `amount` but not below `floor`; `flatten` lerps toward `height` by `blend`. `heightAt(state, x, z)` and `slopeAtState(state, x, z)` read the same edits. The Raise Hill, Lower, and Flatten tasks in [Tasks](tasks.md) add them, and the strict save shape check requires `terrainEdits`. The view rebuilds the main-isle terrain mesh when the edit list changes.
- `clampToIsland(x, z, margin = 1.5)` pulls a point back inside `max(4, radiusAt − margin)`.

Fixed landmarks:

| Place | x | z |
| --- | ---: | ---: |
| Plaza | 5 | 7 |
| Ancestor tree | −11 | −9 |
| World-tree altar | −10.2 | −3.6 |

A cast is inside the isle when `hypot(x, z)` is at most `radiusAt(atan2(z, x)) − 1.2`. Past that, the cast is refused with the edge toast.

## River, bridge, and sites

`RIVER_LINE` is 113 samples of the prototype river (the control points run from `(39, −90)` to `(1, 102)`). `distToRiver` is the distance to the nearest sample, checking every other point. `riverHalfW(i)` = `2.35 + 0.62·sin(i·0.21+0.4)`.

`BRIDGE` is still the sample closest to `z = 31`: about `(22.37, 30.83)`. The first seeded house and field loops still reject that point so the generator stream stays stable. After the hub roads exist, house pads and the view’s flora clearance read the sim bridge and road records. The bridges the isle actually draws are those records from [Buildings](building.md). A bridge is emitted only where a road changes bank through the channel. Seed `90210` emits two. The numbers are `bridge` in `data/buildings.json`.

| Key | Name | x | z | r |
| --- | --- | ---: | ---: | ---: |
| `workshop` | Artisan Workshop | −32 | 26 | 3.3 |
| `market` | Lantern Market | −36 | −27 | 4.0 |
| `mine` | Crystal Mine | 53 | −12 | 4.2 |
| `lookout` | Stargazer Lookout | 16 | −56 | 3.2 |
| `harbor` | River Harbor | 33 | 40 | 3.2 |
| `skyport` | Skyport | 0 | −70 | 3.4 |

Path ribbons in the view are not walkable records. Citizen steps do not follow them.

## What the seed places once

`createLayout(90210)` places:

- 14 fields, from a fixed candidate list, rejecting the rim, the river (clearance 7.5), sites, the bridge, the tree, the plaza, and other fields. The loop stops at 14.
- 66 houses, in four districts (26 around the plaza, 14, 13, and 13). Each house stores `x`, `z`, `y`, `rot`, a raw `variant` float, a raw `tint` float, and `unlockEra`. Houses sort by distance from the plaza. The nearest 8 stay era 0. The rest spread across eras 1 through 10. For this seed that is 8 in Stone, then 6, 6, 6, 6, 5, 6, 6, 6, 6, 5.
- Up to 44 forest work spots. This seed fills all 44.
- Blooms from 22 candidates, stopping at 18. This seed keeps 14. Their ids, positions, and `y` are copied onto the state at boot. After that, bloom timers live on the state. See [Resources](resources.md).

`obstaclesFor(era)` is the tree (radius 2.9), the altar (radius 1.6), every site, and each seeded house whose `unlockEra` is at most the current age. A revealed house has obstacle radius `(1.55 + variant·0.55) · growth + 0.55`, where `growth = 1 + min(0.66, (era − unlockEra)·0.12)`. `resolveObstacles` pushes a point out of those circles for two passes. Later ages make those seeded houses bigger obstacles. Houses grown after boot are extra circles of radius `2.15` on the walk step. Their mesh family is the tier of the age that built them. See [Buildings](building.md).

Work spots the callings use (`workSpots`) are the forest list, the field centers, water samples along the river, 18 plaza points, 8 altar points, 14 rim points, and a ring around each site. The market list also takes the first 8 plaza points. Farmers and herders use the forest list until age index 1, because fields are gated on `eraIndex < 1`.

## Sky isles

The sky starts closed (`skyOpen` false, `skyBlend` 0). Isles open one at a time: Verdant Reach at Bronze, Mistveil Crag at Iron, Emberdrift at Classical, Halo Arch at Medieval. `skyOpen` becomes true when the first isle opens. Ashen Court lives on Verdant Reach and Stormreach lives on Mistveil Crag. See [Trade](trade.md).

Once open, every step eases `skyBlend` toward 1 by `dt / 4.2`. A pose is:

- `ease = 1 − (1 − blend)³`, with blend clamped to `[0, 1]`
- `x`, `z` from the definition
- `y = def.y + (1 − ease)·58 + sin(elapsed·0.5 + phase)·0.45·ease`
- `yaw = phase + elapsed·rotSpeed·(0.2 + 0.8·ease)`
- `scale = 0.72 + 0.28·ease`

Owner decision (31 Dec 2026): the sky isles sit far from the main island, not above it. The main-isle rim reaches about `155`; the four isle centres sit `349` to `400` from the origin. The `x` and `z` values in `data/islands.json` are `[OWNER DECISION]` placeholders until the owner sets the distance.

| Isle | x | z | y | r | accent | phase | rotSpeed |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Verdant Reach | 300 | −196 | 48 | 34.5 | `0x6ff7ff` | 0.3 | 0 |
| Mistveil Crag | −310 | −160 | 50 | 30 | `0xa79bff` | 1.7 | 0 |
| Emberdrift | −220 | 334 | 44 | 27 | `0xffc36a` | 2.9 | 0 |
| Halo Arch | 264 | 253 | 56 | 24 | `0xff93dd` | 4.1 | 0 |

Every `rotSpeed` is 0, so yaw stays at `phase`. Whether any isle spins is `[OWNER DECISION]`. Do not invent a speed.

The bob is the `sin(elapsed·0.5 + phase)·0.45·ease` term, at most `0.45` once the isle is fully open. A citizen with `skyIsle >= 0` does not keep the height from the step they arrived. After `skyBlend` eases, the step stores `y` from `skySurfaceAt` at their current `x, z`. A possessed citizen standing still rises and falls with that surface. `x` and `z` change only when they move.

Local sites, in isle space, scale with `r`: pad `(0.34r, 0.30r)`, tree `(0.04r, −0.24r)`, pond `(−0.02r, 0.46r)`. Surface height, clamp, and world conversion are `topYLocal`, `skyClampToIsland`, and `skyLocalToWorld`. Grove, pond, and tree meshes are view. The rules read the pad. There is no shrine local or shrine mesh.

## Skyway

The four shrines are removed (owner decision, 31 Dec 2026). There is no shrine state, no pilgrim progress, and no shrine meshes. Only a possessed citizen acts.

- At the skyport, within `5.2` of site `skyport`: if the sky is closed, the interaction reports that the skyway wakes at Bronze and changes nothing. If the isle is open but airships have not unlocked, the citizen stays on the main isle. From Iron, the citizen travels to isle 0 (Verdant Reach), landing inward from that isle’s pad.
- On a sky isle, within `4.2` of that isle’s pad: interact travels to the next travelable isle in index order. From the last isle the cycle wraps to isle 0. The pad cycle does not return to the main isle.
- `{type:'travel', isle:-1}` returns the possessed citizen to the skyport approach (the site point plus `(0.6, 6.4)`, then obstacle-resolved). Releasing possession while `skyIsle >= 0` is the other way home: the citizen is placed at the plaza and AI resumes. See [Citizens](citizens.md).

Sky-isle residents wander their own isle. Bless and meteor skip any citizen with `skyIsle >= 0`. Harvest, rain, food, and faith are global and still apply.

Vessel costs and cargo numbers are `[OWNER DECISION]` placeholders in `data/trade.json`. See [Trade](trade.md).

The god-camera focus has no `168` clamp (owner answer, 31 Dec 2026; `docs/decisions/0009-owner-decisions-31-dec-2026.md`). With the sky open the god camera pans freely to reach the far isles; before the sky opens it still stops at the main-isle edge. The god zoom range stays `34..360` and the camera far plane stays `950`. When the sky opens, the view snaps to the first open isle. All of this lives in `src/main.js`. It is not a sim rule. The **Save** button in the god controls downloads the world as a save file; see [Simulation](simulation.md).

## Renderer look

Issue `#21`, [PR #26](https://github.com/moseley0christian-rgb/aetherisles/pull/26), merged at `89ba848`. The view draws an Enchanted Forest. `src/world.js` reads `state.tod` with the same sun-elevation curve it already had and sets sun, fog, and emissive weights. `src/jungle.js` adds riverbank reeds, ferns, mossy stones, emerald and teal mushrooms, luminous ferns, shoreline glow, and river mist. Those meshes use a separate seed (`0x15a21e`), so they do not move houses, fields, forest spots, or blooms. `src/fx.js` drifts fireflies and spores in the same palette. Sky-isle undersides, ponds, windows, lanterns, the altar, and hearth sparks use the same weights.

Day is deeper green, warm sun, and a slightly denser golden haze. Dusk and night ease in soft emerald, teal, and warm gold. The weights are not rules. Nothing in this look writes food, faith, population, age, or `tod`. `DAY_LENGTH` stays 170. `assets/` is unchanged. Phone mode places fewer of the extra plants. The page does not add a point light for the new glow. Shift Sky still adds `0.5` to `tod` in `sim/`, and the view follows on the next frame.

The later graphics overhaul keeps that palette and adds procedural ground texture, denser canopy, night-blooming flowers, shoreline foam, rim waterfalls with mist, hanging roots, and automatic quality tiers in `src/quality.js`. Those extras stay in the view.

The art pass loads CC0 GLB models and WebP textures from `assets/`. Trees, the great tree, ferns, rocks, the five house families, harbor, skyport, boats, airships, and citizens use those files when they load. Each house family is a closed Kenney building: walls on every side, a roof, and a door. If a file fails, the procedural mesh stays. Modern phones boot the high tier. The Graphics setting can override Auto. On a phone the bottom dock collapses. None of this writes simulation state.
