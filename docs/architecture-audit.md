# Aether Isles — Phase 0 architecture audit

This is a read-only audit of the public game tree at tag `baseline-prototype-v0`, commit `cb003a5df429d801e0929ca49b2938d4d329ee15` (`main` at the time of the audit). No game source, HTML, CSS, or file under `assets/` was modified to produce it.

Line numbers are 1-based editor lines. For every text file except `README.md` they equal the number of newline bytes, and the file ends with a newline. `README.md` is 13 bytes, the single line `# aetherisles`, and has no newline, so an editor shows 1 line and `wc -l` prints 0.

Anything that is not in the git tree is called out as checked outside git, or as not verified.

## a) Source files

Text sources only. Binary files under `assets/` are listed in section (i).

| File | Lines | Bytes | One-line purpose |
| --- | ---: | ---: | --- |
| `README.md` | 1 | 13 | Title line only. No build, run, or design notes. |
| `index.html` | 103 | 6,421 | Page shell, HUD markup, import map, and the module entry script. |
| `src/style.css` | 166 | 21,195 | HUD, intro overlay, toasts, and the narrow-screen layout. No game rules. |
| `src/main.js` | 892 | 46,805 | Boot, age/food/faith clock, player commands, camera, HUD, audio, and test hooks. |
| `src/world.js` | 1,431 | 86,266 | Isle shape, landmarks, blooms, sky isles, and the Three.js scene those queries are closed over. |
| `src/citizens.js` | 475 | 26,135 | Citizen records, role walking, births, and the instanced meshes that draw them. |
| `src/fx.js` | 358 | 20,075 | Particles, rings, rain, meteors, and camera shake. |
| `shim/kit.js` | 252 | 10,799 | WebGL renderer, frame loop, and keyboard, gamepad, and touch input. |
| `shim/media.js` | 52 | 1,747 | Asset-path helper and HTML audio loader. |

There is no `package.json`, no test file, no `sim/` directory, and no `.github/` directory.

## b) Simulation versus rendering

There is no simulation module. Rules and drawing live in the same functions and share one frame callback.

### What acts as the simulation

All of it is plain numbers and arrays, but none of it is separated from the view.

**Clock, ages, food, faith, sky flags** live as module-level variables in `src/main.js` and advance inside `tick` (`src/main.js` 66–83, 711–755).

- Eleven ages are the `ERAS` table (`src/main.js` 12–24). Progress fills the current age, then `advanceEra` (`src/main.js` 216–227) calls `world.refreshEra` and `citizens.onEra`. Reaching age index 2 (Bronze) calls `openSky` (`src/main.js` 201–215, 223).
- One in-game day is `DAY_LENGTH` seconds of frame time (`src/main.js` 25, 723–724). The value is 170.
- Food and faith are two global numbers (`src/main.js` 67, 735–740). Food income depends on population, age index, whether the sky is open, and whether `fx.rainTime > 0`. Faith drifts toward 56, a little faster while rain is active.
- Spirit, as shown in the HUD, is each citizen’s `mood` number, not a third global resource (`src/citizens.js` 167, 288; `src/main.js` 651). Spirit blooms are separate world objects (`src/world.js` 989–1018).

**Citizens and callings** are created in `createCitizens` (`src/citizens.js` 85–475).

- Eighteen citizens are created immediately (`src/citizens.js` 467). Further births happen only while `canGrow` is true, which `tick` sets from `food > 18` (`src/main.js` 749–751; `src/citizens.js` 291–306).
- A calling is a role string chosen from `ROLE_SETS` by age index (`src/citizens.js` 19–31, 136, 253–260). `ROLE_INFO` maps that string to a walk destination and two status sentences (`src/citizens.js` 33–73, 221–238).
- `updateAI` walks toward that point, waits, and pulls `mood` toward 66 (`src/citizens.js` 263–289). The day phase is sleep before 06:00 and after 20:48, leisure from 17:12, otherwise work (`src/citizens.js` 291–295).
- `age` is rolled once, in the range 16–45, at creation (`src/citizens.js` 169). Nothing else writes it. The card only displays it (`src/main.js` 633).

**The isle used by movement** is the closure inside `createWorld` (`src/world.js` 125–1431): `groundHeight`, `radiusAt`, `clampToIsland`, `distToRiver`, `resolveObstacles`, building obstacles, work spots, and bloom positions. Building spots are placed with the seeded generator `mulberry32(90210)` (`src/world.js` 10–17, 126, 523–555). Job spots for foragers are taken from trees placed later with that same generator (`src/world.js` 875–902, 1269–1270).

**Sky isles** are four definitions (`src/world.js` 1021–1026): Verdant Reach, Mistveil Crag, Emberdrift, Halo Arch. Each has a pad and a shrine (`src/world.js` 1035–1039, 1186–1214). The player reaches them only while possessing a citizen, and only through `travelSky` / `visitShrine` (`src/main.js` 358–413, 458–467). Citizen AI never sets `skyIsle` and always walks on the main isle (`src/citizens.js` 270–274).

**Player actions** that change rules:

| Action | Where | What it changes |
| --- | --- | --- |
| Bless, harvest, meteor, rain | `castPower` (`src/main.js` 314–357) | Cooldowns, faith, food, progress, mood, and (meteor) deaths. |
| Gather a bloom, offer it, talk, ride the skyway, wake a shrine | `interact`, `travelSky`, `visitShrine` (`src/main.js` 358–478) | `carried`, bloom `active`/`timer`, faith, food, mood, progress, `skyIsle`, shrine flags. |
| Walk while possessing | `movePlayer` (`src/citizens.js` 408–424), called from `handleActions` (`src/main.js` 585–588) | That citizen’s `x`, `z`, `y`, `heading`. |
| Assume / release a life | `setPlayer` (`src/citizens.js` 397–407) | `state` becomes `'player'` or `'ai'`. Assuming a life forces `skyIsle` back to `-1`. Releasing a life while on a sky isle teleports that citizen to the plaza. |

### What is rendering and UI

| Area | Where | What it owns |
| --- | --- | --- |
| WebGL bootstrap | `shim/kit.js` 7–66 | `WebGLRenderer`, `Scene`, `PerspectiveCamera`, resize, and the `requestAnimationFrame` loop that calls `tick`. |
| Input devices | `shim/kit.js` 84–252 and pointer handlers in `src/main.js` 480–572 | Keys, gamepad, on-screen stick, drag orbit, wheel, pinch. |
| World meshes | Almost all of `createWorld` after the height helpers, and `update` (`src/world.js` 1290–1377) | Terrain, water, buildings, flora, lights, fog, sky dome, island meshes. |
| Citizen meshes | `render` (`src/citizens.js` 312–389), always called at the end of `update` (`src/citizens.js` 307) | Instanced body, head, cloak, legs, eyes, selection ring. |
| Effects | `src/fx.js` entire `createFX` | Particle pool, rings, pillars, scorch marks, meteor meshes, rain points, fireflies, shake vector. |
| Camera | `updateCamera` (`src/main.js` 130–167) | God orbit and close follow. Reads `fx.getShake()`. |
| HUD and intro | `index.html` 12–91, `src/style.css`, `updateHud` / `tickOverlays` (`src/main.js` 616–691) | Text and CSS classes. |
| Audio | `shim/media.js`, `loadAudioAssets` (`src/main.js` 186–197) | `theme.mp3` and four effect clips. |

`src/style.css` and `index.html` do not contain rules. They do contain the initial HUD numbers (population 14, food 68, faith 54 at `index.html` 34–36). After boot the frame loop overwrites population with the live count. A headless load of this tree showed population 18, food 68, faith 54, Stone age, an era fill of 1.5%, and an era label of 2% (`0.08 / 5.2` is about 1.54%, and `updateHud` rounds the label).

## c) Direct couplings from each simulation piece

“Direct” means the function itself touches a Three.js object, the DOM, or a global, or it calls something that does so before it returns. Reading a plain `{x, z}` that was computed earlier is not listed as a Three.js call.

### `src/main.js` — clock, economy, powers, possession

`tick` (`src/main.js` 711–755) is the only step function. On every frame it updates rules and then calls `updateCamera`, `world.update`, `citizens.update`, `fx.update`, `updateHud`, and `tickOverlays`.

| Piece | Three.js | DOM | Globals / module state |
| --- | --- | --- | --- |
| `tick` | Through `updateCamera` (writes `camera.position`, `camera.lookAt`, `camera.fov`) and through `world.update` / `citizens.update` / `fx.update`. | Through `updateHud` and `tickOverlays` (`textContent`, `style`, `classList`, `innerHTML`). | Mutates `elapsed`, `tod`, `day`, `progress`, `food`, `faith`, cooldowns, bloom timers, selection. |
| `gainProgress` / `advanceEra` / `openSky` | `openSky` calls `world.setSkyOpen` and moves `cam.god.focus`, a `THREE.Vector3` (`src/main.js` 104, 206). `advanceEra` calls `world.refreshEra`, which writes instanced meshes (`src/world.js` 568–608). | `openSky` and `advanceEra` call `bigToast`, `say`, `flash` (`src/main.js` 170–184, 212–226). | `eraIndex`, `progress`, `skyOpen`, `eraMilestones`. |
| `castPower` | Calls `fx.bless`, `fx.harvest`, `fx.meteor`, `fx.rain`, which create and move meshes. Meteor’s gameplay result runs later from `impact` (`src/fx.js` 253–255) back into the callback at `src/main.js` 335–346. | `say`, `showToast`, `flash`. | `cooldowns`, `faith`, `food`, `progress`, `meteorCasts`, `meteorImpacts`, `possessed`, `selected`, `mode`, `armedPower`. |
| `interact` / `visitShrine` / `travelSky` | `world.setBloomActive` writes instance matrices (`src/world.js` 1006–1016). Travel reads `world.islands[i]`, a `THREE.Group`, via `userData.def`, and writes citizen coordinates from `skyPadWorld` / `skyClampToIsland` / `skySurfaceAt`. Also calls `fx.addRing`, `fx.burst`, `fx.bless`, `fx.celebrate`, `fx.pickup`. | `say`, `showToast`, `bigToast`, `flash`. | `carried`, `faith`, `food`, `skyShrines`, `skyShrineCount`, `pilgrimDone`, `progress`, and the citizen’s `mood` and `skyIsle`. Bloom respawn delay uses `Math.random` (`src/main.js` 434). |
| `move` path in `handleActions` | Uses `cam.close.yaw` / `cam.god.focus` (`THREE.Vector3`). God-mode pan calls `world.clampToIsland`. | None on the move itself. | Citizen coordinates, or the camera focus. |
| `pickCitizen` / `groundPointAt` / `handleTap` | `pickCitizen` calls `tmpV.project(camera)` (`src/main.js` 243). `groundPointAt` uses a `THREE.Raycaster` against a flat plane at y = 2.3, not `groundHeight` (`src/main.js` 251–258). | Pointer events on `renderer.domElement`. | `selected`, `mode`, `armedPower`, camera focus. |
| `begin` | Resets camera focus. | Toggles intro and HUD classes (`src/main.js` 694–708). The button is `document.getElementById('begin')`. | Sets `state` to `'playing'` and resets `elapsed`, `tod`, `day`. |
| `updateHud` | Reads `THREE.Color.getHexString()` on citizen palette colors (`src/main.js` 658–660). | Writes almost every HUD node. Card hint uses `innerHTML` (`src/main.js` 657). | Read-only on the rules, plus caches on the DOM nodes (`el.__t` and similar). |

Globals touched from this file: `window.AuraSlice` is created if missing (`src/main.js` 10). `window.matchMedia`, `window.innerWidth`, `window.devicePixelRatio`, and `window` resize/keydown listeners (`src/main.js` 33, 39, 117, 708). `document.getElementById` and `document.querySelector` (`src/main.js` 8, 94, 98). There is no `localStorage` and no network fetch in the rules.

The AuraSlice block from line 781 to 890 is a test surface over those same variables. `nudgePlayer` (`src/main.js` 829–836) steps movement at `secs * 60` slices. `state.get` / `state.set` on the fallback object are never called by this file.

### `src/citizens.js` — citizens, roles, ages, mood

`createCitizens` requires a `scene` and calls `scene.add` while constructing meshes (`src/citizens.js` 93–122). `update` always calls `render` before returning (`src/citizens.js` 307), so one AI step always writes `InstancedMesh` matrices.

| Function | Three.js | DOM | Other state |
| --- | --- | --- | --- |
| `makeCitizen`, `pickTarget`, `chooseSpot`, `updateAI`, `onEra`, birth inside `update` | No direct mesh writes. Positions come from `world.clampToIsland`, `world.resolveObstacles`, `world.groundHeight`, `world.distToRiver`, `world.buildings`, `world.workSpots`, `world.plaza`. | None. | Mutates the citizen objects in the module array. Uses `mulberry32(seed)` (`src/citizens.js` 2, 86). Does not touch food, faith, or progress. |
| `render` | `InstancedMesh.setMatrixAt`, `setColorAt`, `THREE.Quaternion`, selection `Mesh` and `PointLight` (`src/citizens.js` 312–388). | None. | Reads citizen fields and `ctx.selected`. |
| `setPlayer`, `movePlayer`, `sendHomeFromSky` | `movePlayer` on a sky isle calls `world.skyClampToIsland` and `world.skySurfaceAt`, which read the live `THREE.Group` (`src/world.js` 1395–1408). | None. | Citizen `state`, `skyIsle`, coordinates. |
| `applyArea`, `strikeAt`, `talk`, `nearestBloom` | None directly. `nearestBloom` reads `world.blooms`. | None. | Mood, and `strikeAt` splices citizens out of the array (`src/citizens.js` 436–445). Sky citizens are skipped by bless and meteor. |

No DOM. No `window` use. The file imports `three` and `mulberry32` from `./world.js` (`src/citizens.js` 1–2), so loading the citizen rules also loads Three.js.

### `src/world.js` — isle, blooms, sky isles

`createWorld` requires `scene` and reads `renderer.capabilities` (`src/world.js` 125–128). The height helpers below are pure arithmetic, but they are inner functions. They do not exist until the mesh build has started, and that build uses the DOM and Three.js immediately.

| Piece | Three.js | DOM | Notes for a future `sim/` |
| --- | --- | --- | --- |
| `mulberry32` (`src/world.js` 10–17) | None in the function. The export sits in a module whose first line imports `three`. | None. | Safe to move as-is. |
| `rawHeight`, `radiusAt`, `groundHeight`, `clampToIsland` (`src/world.js` 134–162) | None inside the arithmetic. | None. | Safe to move. Not exported on their own today. `rawHeight` is not exported at all. |
| River and `distToRiver` (`src/world.js` 163–179) | The polyline is `THREE.CatmullRomCurve3` over `THREE.Vector3` points (`src/world.js` 163–166). | None. | Gameplay collision uses the sampled points. A sim port has to reproduce those points or save them. |
| `resolveObstacles` (`src/world.js` 1271–1283) | No Three.js calls. The `obstacles` array is rebuilt by `refreshEra`, which does write meshes. | None. | The data is plain `{x, z, r}`. The writer is not. |
| Building placement (`src/world.js` 523–555) | Uses the shared `rng` and then later `refreshEra` uploads instances. | None. | Placement itself is data. It shares `mulberry32(90210)` with earlier decorative draws (`src/world.js` 360–371), so those calls change building coordinates. |
| `forestSpots` (`src/world.js` 875–902) | Tree meshes are created in the same loop that pushes job spots. | None. | Forager targets depend on this loop. Ferns, grass, rocks, mushrooms, and clouds later in the file use `rng` too, but they are not obstacles or job spots. |
| `setBloomActive` (`src/world.js` 1006–1016) | Writes `bloomStem` / `bloomOrb` instance matrices on every state change. | None. | The boolean `blooms[i].active` is the rule. The matrix write is the view. |
| `refreshEra` (`src/world.js` 568–608) | Writes wall, roof, window, spire, and beacon instances and field visibility. | None. | Also rebuilds `obstacles`, which movement uses. Ages 9 and 10 only change mesh scale and palette (`fut` at line 577). |
| `setSkyOpen` (`src/world.js` 1378) | None. Sets a flag `update` reads. | None. | |
| `update` (`src/world.js` 1290–1377) | Writes sky shader uniforms, lights, fog, `scene.background`, water, altar crystal, bloom meshes, cloud rotation, island `position` / `scale` / `rotation`, shrine materials, and the skyport beam. Requires `st.camera` (`src/world.js` 1311–1314). | None. | `skyBlend` advances here (`src/world.js` 1350–1351) and is gameplay-visible because the sky helpers below read the mesh it moves. |
| `skyLocalToWorld`, `skySurfaceAt`, `skyClampToIsland`, `skyIsleIndexAt`, `skyPadWorld`, `skyShrineWorld` (`src/world.js` 1380–1419) | Read `islands[i].position`, `.rotation.y`, `.scale.x`, and `userData.def`. | None. | This is the tightest rule/render join. Walking on a sky isle samples the scene graph. |

Texture setup calls `document.createElement('canvas')` (`src/world.js` 19–27) and `THREE.TextureLoader` (`src/world.js` 194–202). Those textures do not feed movement, but they run during `createWorld`, so the world object cannot be constructed without a DOM canvas and a WebGL renderer.

`phone` only changes the shadow-map size (`src/world.js` 236).

### `src/fx.js` — effects that the rules read

`createFX` takes `camera` and never reads it. `update` receives `env.camera` from `tick` and does not read that either. It does read `env.focus`, `env.night`, and `env.golden`.

The rules read three things back:

- `fx.rainTime` (`src/fx.js` 353, consumed at `src/main.js` 736–740) changes food income and faith while rain is on the screen.
- `fx.meteor`’s impact callback (`src/fx.js` 317–319, 253–255) is what actually kills citizens and edits faith and food. The delay is `dur` 0.58 seconds of frame time (`src/fx.js` 133, 239–255), not a rule in `main.js`.
- `getShake()` moves the camera only (`src/main.js` 164–166).

Everything else in `src/fx.js` allocates meshes, writes buffers, and calls `document.createElement('canvas')` for a glow sprite (`src/fx.js` 8–17). Particle motion uses `Math.random` and `dt`. It does not change citizen positions, food, faith, or progress.

### `shim/kit.js` frame clock

`createScene` does not read `options.camera` or `options.controls`. It always builds a perspective camera and returns `controls: null` (`shim/kit.js` 16, 59). `src/main.js` 38 checks `kit.controls`, which is therefore always null. `createInput` does not read `options.focusHint` (passed at `src/main.js` 61). It only special-cases `options.touch`.

The loop (`shim/kit.js` 34–48) computes `dt` from the `requestAnimationFrame` timestamp, clamps it to 0.0001–0.25 seconds, runs input, runs every `onFrame` callback, then calls `renderer.render`. `tick` clamps that same range again (`src/main.js` 712). There is no fixed step and no accumulator.

## d) Can the simulation run headless in Node today?

No. Importing the entry fails before any rule runs.

Observed with Node on this tree: `node src/main.js` and an ESM import of `src/world.js` both throw `ERR_MODULE_NOT_FOUND: Cannot find package 'three'`. No citizen is created and `tick` is never called.

Blockers, in the order they are hit:

1. There is no `package.json`, no `node_modules`, and no local copy of Three.js. The bare specifier `'three'` is mapped only by the browser import map (`index.html` 92–100). Node does not read that map.
2. `src/main.js` line 1, `src/world.js` line 1, `src/citizens.js` line 1, `src/fx.js` line 1, and `shim/kit.js` line 1 all import `three` at load time. `mulberry32` cannot be imported from `src/world.js` without that import.
3. `src/world.js` line 2 imports `aura-kit/media.js`, another import-map specifier (`index.html` 97). The world module does not load in Node even after a Three.js install, unless that specifier is mapped too.
4. `createWorld` calls `document.createElement('canvas')` and `getContext('2d')` while building textures (`src/world.js` 19–27), and it requires a Three.js `scene` plus `renderer.capabilities` (`src/world.js` 125–128).
5. `createCitizens` requires `scene` and constructs `InstancedMesh` objects immediately (`src/citizens.js` 85–115). `update` always calls `render` (`src/citizens.js` 307).
6. `createFX` requires `scene` and a DOM canvas (`src/fx.js` 8–40).
7. `src/main.js` calls `document.getElementById` at load (`src/main.js` 8, 36, 86–98) and `createScene`, which constructs `THREE.WebGLRenderer` and appends `renderer.domElement` (`shim/kit.js` 9–13).
8. Sky walking reads live `THREE.Group` transforms (`src/world.js` 1380–1408). Those transforms are written by `world.update` (`src/world.js` 1353–1357). The numbers do not exist apart from the meshes.
9. The step function is not exported. It is registered only as `kit.onFrame(tick)` (`src/main.js` 756), and the clock is `requestAnimationFrame` (`shim/kit.js` 35, 52).
10. One gameplay roll uses `Math.random`: the bloom respawn delay (`src/main.js` 434). A replay cannot reproduce it from the citizen seed.
11. There is no Node test runner, no CI workflow file, and no `sim/` entry to execute instead.

A headless mock of Three.js was not attempted. The import failure above is sufficient: the repository as it stands does not run the simulation in Node.

## e) `Math.random`, `Date.now`, `performance.now`, and frame-delta time

`Date.now` does not appear anywhere in the repository. A search of the tree found no matches.

### Frame clock

| Site | What it is |
| --- | --- |
| `shim/kit.js` 34–40 | `requestAnimationFrame` timestamp `t`, converted with `t * 0.001`. `dt` is the gap since the previous frame, defaulting to 0.016 on the first frame, then clamped to 0.0001–0.25. |
| `src/main.js` 711–713 | `tick(rawDt)` clamps again and adds `dt` to `elapsed`. |
| `src/main.js` 723–724 | `tod` advances by `dt / 170`. This is frame time, not the wall clock, but it still follows how long the frame took. |
| `src/main.js` 725, 728, 734, 737–742 | Cooldowns, age progress, the idle end-game crawl, food, faith, and inactive bloom timers all use that same `dt`. |
| `src/citizens.js` 269, 281, 287–288, 299 | Movement, wait timers, turning, mood, and the birth timer use `dt`. |
| `src/world.js` 1350 | `skyBlend` integrates `dt / 4.2` once the sky is open. Island mesh motion also uses `elapsed` (`src/world.js` 1355–1374). |
| `src/fx.js` 184–267 | Particles, rings, pillars, scorches, the meteor’s 0.58 s flight, and rain all integrate `dt`. Drag is `Math.pow(p.drag, dt * 60)` (`src/fx.js` 191), which assumes a 60 Hz reference. |
| `src/main.js` 829–834 | The test hook `nudgePlayer` subdivides a duration into `secs * 60` steps. The live loop does not. |

`shim/media.js` 44 uses `setTimeout(finish, 4000)` so an audio file that never fires a media event still resolves. That is wall-clock time in the loader, not in the rules.

### `performance.now`

Only in the pointer gesture code:

- `src/main.js` 530 stores `performance.now()` on pointer down.
- `src/main.js` 557 treats a pointer up as a tap when the gesture moved less than 7 pixels and lasted less than 700 ms.

That decision chooses whether a tap selects a citizen or casts a power (`handleTap`, `src/main.js` 495–524). The simulation does not read `performance.now` while integrating. The input layer does use wall-clock time to decide if a command is emitted.

### `Math.random`

Seeded `mulberry32` is separate and is listed after this table. These are unseeded `Math.random` calls.

**Changes gameplay state**

| Line | Effect |
| --- | --- |
| `src/main.js` 434 | After a bloom is picked, `timer` is set to `34 + Math.random() * 14` seconds. Respawn time is not a function of the citizen seed. |

**Visual only, inside world construction.** These paint fallback canvases. JPG maps replace the ground and canopy image later (`src/world.js` 201–202) but do not re-roll these calls. They do not move citizens or change food.

| Lines | Texture |
| --- | --- |
| `src/world.js` 34, 36, 37 | Ground fallback speckles. |
| `src/world.js` 48, 49, 51 | Canopy fallback leaves. |
| `src/world.js` 61, 62, 64, 71, 72 | Bark. |
| `src/world.js` 112 | Plaza speckle. |

**Visual only, inside effects** (`src/fx.js`)

| Lines | Use |
| --- | --- |
| 54–58 | `burst` particle directions, colors, and lifetimes. |
| 121 | Scorch decal rotation. |
| 156 | Initial raindrop layout. |
| 167, 169, 170 | Firefly / spore placement and phase. |
| 249–251 | Meteor trail sparks. |
| 267 | Raindrop recycle position. |
| 292 | Camera shake offset. |
| 304–307 | Bless spark positions. |
| 344–347 | Shrine celebration sparks. |

### Seeded generator (not `Math.random`)

`mulberry32` (`src/world.js` 10–17) is deterministic for a given seed.

- World layout uses seed `90210` (`src/world.js` 126). Calls before buildings (`src/world.js` 360–371) and the building loop (`src/world.js` 536, 546) decide building coordinates, which become obstacles. The forest loop (`src/world.js` 885–901) decides forager job spots. Later `rng()` calls dress vines, ferns, grass, rocks, mushrooms, and clouds. Splitting “visual” calls off this stream without preserving order will move buildings and job spots.
- Each sky isle grove uses its own generator, `mulberry32(1337 + di * 97)` (`src/world.js` 1095). Those trees are not obstacles. Sky walking uses the island radius, not those trees.
- Citizens use `mulberry32(seed)` with seed 7, passed from `src/main.js` 49 into `createCitizens` (`src/citizens.js` 85–86). Every `rng()` site in `src/citizens.js` is gameplay or presentation of a citizen: spawn points, homes, names’ collision retries, speed, mood, age, waits, and birth timing (lines 128, 137, 141, 145, 157, 163–169, 176, 185, 202, 246, 259, 280, 301, 304).

## f) Implemented, and what is only a label or a stub

### Implemented in the running page

Confirmed by reading the code. A headless Chrome load of this same tree (section at the end) got as far as a `three.js r186` canvas and a frame that updated the HUD. It did not click “Awaken the World”, so play past the intro was not exercised.

- Intro screen and a begin action (`index.html` 77–89, `src/main.js` 694–708).
- God camera: orbit, pan, wheel zoom, pinch (`src/main.js` 130–167, 485–571).
- Watch a citizen, cycle with Tab, possess with E, release by possessing again (`src/main.js` 260–306).
- Four powers with cooldowns: bless, harvest, meteor, rain (`src/main.js` 26–32, 309–357). Meteor kills citizens inside a radius of 6.5 after the mesh lands (`src/fx.js` 255, `src/citizens.js` 436–445).
- Citizen walking by time of day and by role, and births while food is above 18, up to `min(90, 18 + era * 6)` (`src/citizens.js` 253–255, 291–306). The mesh cap is 96 (`src/citizens.js` 87).
- Gather up to 12 spirit blooms, offer them at the altar, talk to someone within 3.6 units (`src/main.js` 73, 432–475; `src/citizens.js` 447–456).
- Eleven named ages and a progress bar. Bronze opens the sky (`src/main.js` 12–24, 216–227).
- Four sky isles, a skyport on the main isle, pads, and shrines. Waking all four sets `pilgrimDone` and grants extra progress (`src/main.js` 390–405).
- Day and night lighting driven by `tod` (`src/world.js` 1290–1328).
- On-screen touch controls from `shim/kit.js` when the pointer is coarse or the window is under 700 px wide (`shim/kit.js` 153–214). The CSS hides the desktop power bar and legend under 640 px (`src/style.css` 150).
- Music and four sound effects, if the browser allows playback (`src/main.js` 188–197).
- A large `AuraSlice` expose/exposeAction surface for an external host (`src/main.js` 781–890).

### Present as data or copy, not as a system

- **Ageing.** `age` never increases and never affects work, birth, or death (`src/citizens.js` 169).
- **Callings.** Roles pick a destination and a sentence. They do not produce food, faith, items, or buildings. Food is the global formula at `src/main.js` 737–739. A farmer and a soldier change the walk target, not the economy.
- **Spirit.** The HUD label is `mood`. It drifts toward 66 and jumps when the player blesses, gathers, offers, talks, or wakes a shrine. Priests do not generate it.
- **Faith.** It does not gate powers, building, or the sky. Powers only check cooldown and that the target is inside `radiusAt` (`src/main.js` 316–319).
- **Starvation and armies.** Low food halves age progress (`src/main.js` 727) and blocks births at or below 18. Citizens do not die of hunger. The Iron subtitle says “Roads, coin & larger armies” (`src/main.js` 16). There is no coin, no army, and no combat except the meteor.
- **Later ages as technology.** `refreshEra` recolors and rescales the same house mesh. Era index 9 and 10 add a taller factor (`src/world.js` 577–581). There are no smokestacks, wires, arcologies, or sky galleons as objects. Sky Mastery, Modern, and Future are further rows in `ERAS` and `ROLE_SETS`.
- **Sky isle rotation.** Every `rotSpeed` in `islandDefs` is 0 (`src/world.js` 1022–1025), so the rotation update at `src/world.js` 1357 does not spin them.
- **AI on the sky isles.** No citizen path goes there. Possession clears `skyIsle` (`src/citizens.js` 401). Letting go of a life while aloft sends that person to the plaza (`src/citizens.js` 391–404).
- **Field harvest.** The harvest power adds 38 food at the tapped point (`src/main.js` 327–332). It does not read `world.fields`. Fields appear when the age index reaches 1 (`src/world.js` 607) and are walk targets for farmers.
- **Save games.** Nothing writes the rules to storage. The fallback `AuraSlice.state` object (`src/main.js` 10) is never called.
- **Kit options that do nothing.** `camera: 'perspective'`, `controls: 'none'`, and `focusHint: false` are ignored, as described in section (c). `createFX`’s `camera` argument is unused.
- **README.** One title line. It does not document how to run the game.
- **AuraSlice host.** If `window.AuraSlice` is missing, the file installs a no-op (`src/main.js` 10). No host implementation is in this repository. Whether some other page injects one was not checked, and is outside this tree.

No `TODO` or `FIXME` comments were found in the sources.

## g) What `shim/` is, and whether the rules depend on it

`shim/` is the in-repo stand-in for an external package named `aura-kit`. The import map makes the names resolve locally (`index.html` 96–97):

- `'aura-kit'` → `./shim/kit.js`, imported by `src/main.js` 2.
- `'aura-kit/media.js'` → `./shim/media.js`, imported by `src/main.js` 3 and `src/world.js` 2.

`shim/kit.js` exists to open a WebGL canvas, run the frame loop, and provide keyboard, gamepad, and touch input without a separate library. `shim/media.js` exists to load the mp3 files through `HTMLAudioElement` and to normalize asset paths (`asset` strips leading slashes, `shim/media.js` 1–3). `src/world.js` uses `asset` only so `TextureLoader` can request `assets/ground.jpg` and `assets/canopy.jpg` (`src/world.js` 195–202).

The rule formulas do not call `createScene`, `createInput`, `createAudio`, or `asset`. They still cannot execute without the shim today, because:

- `tick` is only invoked from `kit.onFrame` (`src/main.js` 756).
- `createWorld` and `createCitizens` require the `scene` and `renderer` that `createScene` builds.
- Loading `src/world.js` evaluates the `aura-kit/media.js` import even though movement math never calls `asset`.

So the simulation’s source lines do not depend on shim behavior, and the simulation’s module graph and boot path do.

## h) How Three.js is loaded, and the exact version

There is no bundler. There is no `package.json`, no Vite config, no Webpack config, no import of a local `three` file, and no `node_modules`.

The browser loads it as a native ES module:

1. `index.html` 101 is `<script type="module" src="./src/main.js"></script>`.
2. The import map at `index.html` 92–100 maps `"three"` to `https://unpkg.com/three@0.186.0/build/three.module.js`.
3. `src/main.js`, `src/world.js`, `src/citizens.js`, `src/fx.js`, and `shim/kit.js` import that specifier.

The version pin in the repository is **0.186.0**, from that URL.

Checked outside git, against that same URL:

- `https://unpkg.com/three@0.186.0/package.json` reports `"version": "0.186.0"`.
- `https://unpkg.com/three@0.186.0/build/three.core.js` contains `const REVISION = '186'`.
- A headless load of this tree produced a canvas whose `data-engine` attribute was `three.js r186`, which is Three.js writing its own revision onto the canvas.

`three.module.js` at that URL re-exports the core build. The page will keep requesting unpkg at runtime. This repository does not vendor the library.

## i) `assets/`

Every file under `assets/`, from the git tree. Types are from file signatures, not from the extension alone. All seven are binary. None are source.

| File | Bytes | Type |
| --- | ---: | --- |
| `assets/bless.mp3` | 40,585 | MPEG-1 layer III, 128 kbps, 44.1 kHz, stereo, ID3 v2.4 |
| `assets/gather.mp3` | 20,105 | MPEG-1 layer III, 128 kbps, 44.1 kHz, stereo, ID3 v2.4 |
| `assets/meteor.mp3` | 52,287 | MPEG-1 layer III, 128 kbps, 44.1 kHz, stereo, ID3 v2.4 |
| `assets/skyopen.mp3` | 72,767 | MPEG-1 layer III, 128 kbps, 44.1 kHz, stereo, ID3 v2.4 |
| `assets/theme.mp3` | 1,345,454 | MPEG-1 layer III, 128 kbps, 44.1 kHz, joint stereo, ID3 v2.4 |
| `assets/canopy.jpg` | 477,944 | JPEG, 1024×1024, baseline, 3 components |
| `assets/ground.jpg` | 677,645 | JPEG, 1024×1024, baseline, 3 components |

Total of `assets/`: 2,686,787 bytes.

Large or binary flags:

- Every file in the directory is binary. There are no other binary files in the repository.
- `assets/theme.mp3` is the largest file in the repository, about 1.28 MiB.
- `assets/ground.jpg` (about 662 KiB) and `assets/canopy.jpg` (about 467 KiB) are the next largest.

Who references them:

- `src/main.js` 190–191 loads `theme.mp3`, `bless.mp3`, `meteor.mp3`, `skyopen.mp3`, and `gather.mp3`.
- `src/world.js` 201–202 loads `ground.jpg` and `canopy.jpg` on top of procedural canvas textures. Bark, plaza, cloud, and glow textures are canvas-only. No file in `assets/` supplies them.

GitHub Pages will publish these binaries because it serves the repository root (section j). They are the reason a later headless test job should not need to download them: `sim/` should not read images or audio.

## j) How GitHub Pages is deployed

**In the git tree**

- There is no `.github/` directory, no workflow YAML, no `CNAME`, no `package.json`, and no build script.
- `index.html` is at the repository root and references `./src/style.css`, `./src/main.js`, and `./shim/` with relative URLs (`index.html` 6, 96–101). Those relative URLs are what a project site under a subpath needs. The Three.js URL is absolute to unpkg.
- Nothing in git describes a deploy branch, a custom domain, or a build output folder.

**Checked on GitHub, not stored in git**

The repository API reports `has_pages: true`. The Pages API reports:

- `status`: `built`
- `build_type`: `legacy`
- `source.branch`: `main`
- `source.path`: `/` (the repository root, not `/docs`)
- `cname`: null
- `https_enforced`: true
- Public site: `https://moseley0christian-rgb.github.io/aetherisles/`

The only Actions workflow the API returned is GitHub’s managed `pages-build-deployment` (`path` `dynamic/pages/pages-build-deployment`). That file is not in the git tree. A push to `main` is what publishes the site. There is no project-owned build step.

**Checked by requesting the live site**

`GET` of that Pages URL returned 200, `content-length: 6421`, and a body whose SHA-256 equals the local `index.html` (`52059fe3a2cd8f7cade06be2da4f22b64b0a2663a4764330e0da8bdce88f89cf`). The response `last-modified` was `Mon, 14 Dec 2026 21:41:31 GMT`. The baseline commit’s author date is `2026-12-14 14:40:14 -0700`. The hash match says the live HTML is this `index.html`. It does not, by itself, prove every other file on Pages matches the tag; those other URLs were not hashed.

What remains outside git, and was not further verified: who enabled Pages in the repository settings, and whether a future change to the Pages source (for example a `gh-pages` branch or a `/docs` folder) would be done in the GitHub UI. The API is the evidence of the current setting.

## k) Phase 1 — extract `sim/` without breaking the playable game

Phase 1 should leave every stage in a state where `index.html` still loads on GitHub Pages and the current powers, citizens, and skyport still work. Do not start Phase 1 by rewriting `src/main.js` in place. Add `sim/` beside it and switch callers one system at a time.

Target rules for `sim/`, matching the constraints for this extraction:

- `sim/` imports neither `three` nor `aura-kit`, and it never touches `document`, `window`, or `canvas`.
- One seeded generator. No `Math.random`, no `Date.now`, no `performance.now`, no `requestAnimationFrame` inside `sim/`.
- The live loop may keep using `requestAnimationFrame` to *render*. It may only *step* the sim with a fixed `dt` drained from an accumulator.
- Content tables live in JSON. The whole rules state is JSON-serializable. Player input becomes a validated command object.

### Modules and the clock

Stay on native ES modules. The game already runs in the browser with `<script type="module">` and an import map, and Pages serves the repository root with no build. A `.ts` source file would not execute there unless a compiler or Vite were added, and today’s Pages source is the root of `main`, not a build output. Adding Vite in Phase 1 would mean changing how Pages is published. That is a separate decision.

JSDoc on the sim boundary is enough for Phase 1: a `@typedef` for the state object and for each command. TypeScript can wait until a build exists.

Node can run those same files once `package.json` contains `"type": "module"` and every sim import uses a relative path ending in `.js`. The browser ignores `package.json`. Relative `.js` imports work in both. JSON modules (`import data from '../data/eras.json' with { type: 'json' }`) work in current browsers and in Node, and Pages will serve the JSON as a static file. Do not put Three.js in that `package.json`. The page should keep loading Three.js from the existing import map so the playable game does not gain a build step.

Use a fixed step of `1/60` second. That matches the 60 Hz assumption already baked into particle drag (`src/fx.js` 191) and into `nudgePlayer` (`src/main.js` 833). The renderer may interpolate visuals between steps. The rules must not see the raw frame delta.

### Stage 0 — golden run, before any move

The current `tick` is not exported, and it cannot run in Node (section d). The characterization that exists *before* the move has to drive the real page.

Add a test-only snapshot and a test-only stepper on the existing AuraSlice surface. They must not change numbers unless something calls them:

- `snapshot()` returns plain JSON: age index, progress, food, faith, `tod`, day, sky flags, shrine flags, `carried`, cooldowns, bloom `{id, x, z, active, timer}`, building `{x, z, unlockEra}`, obstacle `{x, z, r}`, work spots, and every citizen’s id, name, role, age, mood, state, `skyIsle`, x, y, z, heading, and target.
- `step(n, dt)` calls the existing `tick(dt)` `n` times.

Record goldens in a browser by calling `step` with `dt = 1/60` (do not record a variable-frame run). Minimum scripts:

1. No input, intro still up, 300 steps (births are off because `canGrow` is false in the intro).
2. After `begin`, 600 steps with no input.
3. Possess the first citizen, walk a fixed command for a fixed step count, gather, offer.
4. `addProgress` until Bronze, then the skyport / shrine / pad sequence the hooks already expose (`src/main.js` 855–888).

Store the JSON in `test/golden/`. These browser goldens are the “before” picture. Node does not replace them until a later stage produces the same JSON.

Keep the game playable: nothing in the pointer or keyboard path calls `step`.

### Stage 1 — pure terrain and the seeded generator

Move `mulberry32`, `clamp`, `lerp`, `sstep`, `rawHeight`, `radiusAt`, `groundHeight`, and `clampToIsland` into `sim/rng.js` and `sim/terrain.js`. `src/world.js` imports them and deletes its copies. Behavior stays identical, so the Stage 0 goldens still pass.

Add Node tests that hash terrain samples on a fixed grid. No Three.js, no DOM.

Leave river sampling in `src/world.js` for this stage, but have the Node test record `distToRiver` samples from the browser snapshot so a later port of the polyline can be checked.

### Stage 2 — one generator stream, recorded as data

Do not “clean up” `rng()` calls inside `createWorld` yet. First, from the Stage 0 snapshot, freeze building coordinates, obstacles, and `forestSpots` as JSON fixtures. Those are the contract.

Then give decorative draws (lower-isle rocks, vines, ferns, grass, rocks, mushrooms, clouds, and the canvas textures) their own generator or leave them on `Math.random` in the view. Replay the world seed only for buildings, obstacles, blooms, and job spots, and check the fixture. If a number moves, the call was still on the shared stream.

Bloom positions are computed from a constant candidate list (`src/world.js` 990–1002), not from `rng`. They can move to JSON in Stage 6 with the other tables.

### Stage 3 — a plain state object the view reads

Introduce `sim/state.js` that builds the serializable state from Stage 0. For this stage, `src/main.js` can still own the variables, but each `tick` copies them into that object and `snapshot()` returns it. Round-trip `JSON.parse(JSON.stringify(state))` in Node on a fixture captured from the browser.

Citizen colors stay in the view. Store `bodyIdx` and friends as integers, not `THREE.Color`.

The game stays playable because rendering still reads the same citizen objects. The copy is additive.

### Stage 4 — commands

Define commands as data, validated before they touch state:

- `{type:'begin'}`
- `{type:'move', dx, dy}` with finite numbers in range
- `{type:'tap', x, z}` or `{type:'pick', citizenId}`
- `{type:'arm', power}` where `power` is one of `bless`, `harvest`, `meteor`, `rain`, or null
- `{type:'cast', power, x, z}`
- `{type:'interact'}`
- `{type:'possess', citizenId}` / `{type:'release'}`
- `{type:'travel', isle}` where `isle` is `-1` or `0..3`

Reject unknown types and non-finite coordinates. `src/main.js` becomes the translator: keys, taps, and `performance.now` stay in the view and produce a command or produce nothing. `sim/apply.js` performs the command.

First implementation of `apply` may call the existing functions in `src/main.js` so behavior does not change. Then move the bodies. After each move, rerun the Stage 0 scripts. A mismatch stops the move.

Meteor stays a command that *arms a pending impact*. The 0.58 s delay becomes sim time (`impactAt = elapsed + 0.58`), not a callback from a mesh (`src/fx.js` 253–255). The view plays the rock and, when the sim says the impact happened, plays the burst. Gameplay no longer waits on the mesh.

### Stage 5 — citizens, then economy, then sky pose

Move in this order, each behind the same goldens:

1. **Citizen AI** (`pickTarget`, `updateAI`, births, `movePlayer`, `applyArea`, `strikeAt`, `talk`) into `sim/citizens.js`, operating on the plain state plus terrain queries and the frozen work-spot list. `src/citizens.js` `render` only reads `x, y, z, heading, role, state`. Delete the `render` call from the sim step. This is what makes a Node step possible for citizens.
2. **Economy and clock** (the body of `tick` from `src/main.js` 723–743: `tod`, food, faith, progress, ages, cooldowns, bloom timers) into `sim/step.js`. Rain becomes a sim timer. The view’s `fx.rainTime` is set *from* the sim, not the other way around. The bloom respawn roll uses the sim generator, not `Math.random`.
3. **Sky pose.** Store `{x, y, z, yaw, scale, blend}` for each isle on the state. Move the formulas at `src/world.js` 1350–1357 and 1380–1419 into `sim/sky.js` so they read those numbers. `world.update` copies the pose onto the `THREE.Group` after the step. Until this stage, sky goldens remain browser-only, because the math still samples meshes.

`src/main.js` `tick` becomes: accumulate frame time, `sim.step` zero or more times at `1/60`, then camera, world view, citizen view, fx view, HUD. Switch the live accumulator to fixed steps only after the Node port of `sim.step` matches the browser golden for scripts 1–3. Script 4 (sky) matches after the pose move.

The visible game stays up through each of these because the view is still drawn every frame from the latest state. Expect the camera feel to change slightly at the moment the live loop stops passing raw `dt` into movement. That is one stage, and the goldens already used `1/60`, so they should not need new numbers if the step function was already characterized that way.

### Stage 6 — JSON content

Move these tables out of the JS modules into `data/`:

- `ERAS`, `POWERS`, `DAY_LENGTH`, `CARRY_MAX` (from `src/main.js`)
- `NAMES`, `ROLE_SETS`, `ROLE_INFO`, leisure sentences (from `src/citizens.js`)
- Site list, field candidates, bloom candidates, island definitions (from `src/world.js`)

Load them with JSON module imports from both `sim/` and, during the transition, the view. Keep IDs stable. Role tint hex strings stay data. `THREE.Color` conversion stays in the view.

A Node test fails if a role in `ROLE_SETS` has no `ROLE_INFO` entry, and if an island is missing `padLocal` / `shrineLocal` inputs (today those are derived at `src/world.js` 1035–1039; derive them in `sim/` from `r`, not in the mesh builder).

### Stage 7 — headless CI

Add `.github/workflows/sim.yml`. It runs `node --test` on `test/sim/*.test.js`. The job installs nothing about Three.js and does not fetch unpkg. Tests:

- Terrain sample hash.
- Building and forest-spot fixtures from Stage 2.
- Generator stability: two runs, same seed, same snapshot.
- 600-step no-input golden and the possess/gather golden, compared to `test/golden/`.
- Command validation rejects a bad `power`, a non-finite `x`, and an unknown `type`.
- `JSON.stringify` of the state contains no function and no object with a `isObject3D` or `isColor` flag.
- Full state round-trip, then one more step, matches a step from the original.

Do not add this workflow in the Phase 0 docs change. It belongs to the first Phase 1 stage that has a `sim/` test to run, and it should be updated as later stages add goldens. The browser golden can stay as a manual or a later job. The required Phase 1 CI is the Node one.

Pages stays as it is: root of `main`, no build. `sim/` ships as ordinary static modules the browser imports.

### What not to do during the extraction

- Do not import `three` from `sim/` “temporarily”.
- Do not point the citizen seed and the visual `Math.random` at one generator.
- Do not delete `src/world.js` or `src/citizens.js` until the view is only drawing.
- Do not change `assets/`.
- Do not require a bundler to keep the game playable on the current Pages setup.

## Checks performed, and what was not verified

Performed against this tree:

- File inventory, byte sizes, newline counts, and file signatures for every path in the git tree.
- Search for `Date.now` (no matches), and a line-level inventory of `Math.random` and `performance.now`.
- Node import of `src/main.js` and `src/world.js`, which fails as described in section (d).
- `HEAD` and body hash of the live Pages `index.html`, and the Pages settings read from the GitHub API (section j).
- `package.json` version and `REVISION` from the unpkg URL pinned in `index.html`.
- A headless Chrome load of a local static server serving this same tree. The page created a canvas with `data-engine="three.js r186"`, injected the touch stylesheet from `shim/kit.js`, and the frame loop rewrote the HUD (the markup’s population 14 became 18, and the era bar gained a width of 1.5%). The intro stayed up. No application JavaScript exception was in the browser log. Chrome’s own log did contain environment noise: D-Bus, a missing audio device, and a software-WebGL deprecation warning. Those are not in the repository. `dump-dom` did not exit, because `requestAnimationFrame` never stops; the DOM above was captured from the page while that process was still running. “Awaken the World” was not clicked, so possess, powers, and the skyport were not played.

Not verified:

- A full play-through of bless, harvest, meteor, rain, bloom offering, and the four shrines.
- That every file currently on GitHub Pages, other than `index.html`, matches the tag. Only `index.html` was hashed.
- Audio playback. This environment has no working output device, and the intro was not started (playback is started from `begin`, `src/main.js` 703).
- That a host outside this repository assigns `window.AuraSlice` before the module runs.
- Behavior under a real GPU, a phone, or a gamepad. The headless load used software WebGL.
- The internal commit GitHub Pages last built, beyond the HTML hash and the API’s `built` status.
