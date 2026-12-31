# Feature inventory

This is the list Phase 2 specs and the Phase 5 build draw from. It records two different things:

- What tag `baseline-prototype-v0` (`cb003a5`, full `cb003a5df429d801e0929ca49b2938d4d329ee15`) actually runs, and what is only a label or a stub. The line-level evidence is `docs/architecture-audit.md`. When this file and the audit disagree about the code, the audit wins.
- Which simulation features and visuals from the Lumenwild reference prototype the owner wants in Aether Isles, and which current Aether Isles systems stay and get deeper.

This file does not change the playable page. It does not set a balance number. A value that is not already in the prototype is `[OWNER DECISION]` until the owner sets it (`AGENTS.md`). Numbers already in the prototype are observations of that prototype, recorded in the architecture audit. Copying one of them into `sim/` later is a move, not a new design.

## Purpose and guardrails

**Reference reuse.** `docs/decisions/0002-public-repo-guardrails-and-reference-reuse.md` allows a feature or a visual from the Lumenwild reference prototype to be specified here, and later extracted, only when both of these are true: it has a clean boundary (it can live in this public repository without private data, private paths, credentials, or unrelated systems), and the owner has approved that extraction. This inventory is the specification. It is not that approval. Approval, when it happens, is recorded under `docs/decisions/`. Copying reference material in “just for now” is not allowed. Binary files under `assets/` are not a drop target for reused art.

**Public boundary.** This repository is public, and GitHub Pages publishes `main`. Do not name or quote private material from any other project. Do not add private paths, tokens, or credentials.

**Balance.** Never invent a game-balance number (`AGENTS.md`). In the tables below, `[OWNER DECISION]` is a placeholder a later spec must keep until the owner replaces it. Phase 1 must not turn a label into a system on the way past.

**Simulation boundary.** Stage 1 has started `sim/` (generator, terrain, clock, commands). The boundary still holds for the rest of the move: `sim/` must not import `three` or `aura-kit`, and it must not touch `document`, `window`, or `canvas`. Seeded RNG only. Fixed step of `1/60` second. No `Math.random`, `Date.now`, `performance.now`, or `requestAnimationFrame` inside `sim/`. The renderer reads simulation state and draws it. Player input becomes a validated command.

## 1. Baseline prototype audit summary

The running page is one static Three.js scene. Rules and drawing share `src/main.js`, `src/world.js`, `src/citizens.js`, and `src/fx.js`. There is no `sim/`, no `package.json`, no save, and no network play. The audit’s browser check reached a Three.js r186 canvas and a HUD update, and did not click past the intro. Play past the intro was confirmed by reading the code.

### Implemented systems

These run. They are the systems Phase 1 moves, without redesigning them.

| System | What the page actually does | Where the audit records it |
| --- | --- | --- |
| Intro, camera, controls | Intro overlay and **Awaken the World**. God camera orbits, pans, wheel-zooms, and pinch-zooms. Possessing someone switches to a close follow camera. Keys, on-screen stick, and gamepad are wired. | `src/main.js` intro, `updateCamera`, pointer handlers; `shim/kit.js` input |
| Citizen watch and possession | Click or Tab/Q cycles a citizen. E assumes that life or releases it. Assuming a life clears `skyIsle`. Releasing a life on a sky isle sends that citizen to the plaza. Walking while possessing writes that citizen’s position. | `setPlayer`, `movePlayer`; `src/main.js` watch / possess |
| Four god powers | Bless, Harvest, Meteor, and Rain. Each has a cooldown. The cast checks cooldown and that the target is inside the isle radius. Bless edits mood, faith, and progress. Harvest edits food, faith, and progress. Rain edits faith and progress, and while its effect timer runs the food and faith formulas change. Meteor kills citizens inside its strike after the effect lands, then edits faith and food. | `castPower`; `src/fx.js` meteor impact |
| Spirit blooms | The carry limit is 12. Gather, offer at the altar, talk to someone nearby, ride the skyway, and wake a shrine are the possession interactions. Gathering and talking edit mood. An offering edits faith, mood, and progress. Waking a shrine edits faith, food, mood, and progress. | `interact`, `travelSky`, `visitShrine` |
| Eleven named ages | Stone, Neolithic, Bronze, Iron, Classical, Medieval, Renaissance, Industrial, Sky Mastery, Modern, Future. A progress bar fills the current age, then the next age begins. Subtitles are the strings in the `ERAS` table. | `ERAS` in `src/main.js` |
| Food, faith, and mood clock | Food and faith are two global numbers advanced in `tick`. The HUD word Spirit reads each citizen’s `mood`. Mood drifts toward a prototype target on each AI step, and it jumps when the player blesses, gathers, offers, talks, or wakes a shrine. Births run only while food is above the prototype birth line. | `tick` in `src/main.js`; `updateAI` in `src/citizens.js` |
| Four sky isles after Bronze begins | Verdant Reach, Mistveil Crag, Emberdrift, and Halo Arch. Reaching age index 2 (Bronze, the third named age) calls `openSky`. Each isle has a pad and a shrine. The player reaches them only while possessing a citizen, through the skyport. Waking all four sets `pilgrimDone` and grants extra progress. The isles are meshes in the same scene as the main isle. | `openSky`; `islandDefs` in `src/world.js` |
| Audio and effects | `theme.mp3` and four effect clips, if the browser allows playback. Particles, rings, rain, meteors, camera shake, and night fireflies. Rain’s on-screen timer is what the food and faith formulas read. | `src/fx.js`; `loadAudioAssets` |

Also on screen today, as authored meshes and HUD rather than as growing systems:

- One bridge sits on the river, and path ribbons run from the plaza toward the workshop, market, mine, lookout, and skyport, and from the bridge toward the harbor (`src/world.js`). Citizens do not follow those ribbons. Buildings do not appear over time; a seeded pass places them once, and later ages reveal the ones whose unlock era has arrived.
- Day and night lighting already follows `tod`: sun, moon, fog, and stronger emissive glow on the canopy, windows, altar, and shrine meshes, plus fireflies (`src/world.js` `update`, `src/fx.js`). The HUD clock labels that same `tod` (Deep Night through Night).
- The chronicle on the running page is a collapsible history of sim lines (issue `#20`). The baseline page was one line (`#chronicle`), replaced by each `say`. Touch controls show on a narrow or short screen. The power bar is the only power UI.

### Labels and gaps

Derived from `docs/architecture-audit.md`. The page shows the words. The running rules do not do the thing the words suggest.

| Label or gap | What a player can see | What the code does |
| --- | --- | --- |
| Citizen age | The citizen card shows an age | `age` is rolled once, in a prototype range, at creation. Nothing else writes it. It does not change work, birth, or death. |
| Callings | Role names, walk-status sentences, and the intro line about farming and building | A calling picks a walk target and two sentences from `ROLE_INFO`. It does not produce food, faith, items, or buildings. Food is the global formula in `tick`. A farmer and a soldier change the destination, not an economy. |
| Spirit | A Spirit bar on the citizen card | That bar is `mood`. Priests do not generate it. Spirit blooms are separate world objects. |
| Faith | A global Faith stat | Faith drifts on a global formula. It gates a cast only when that power’s `faithCost` is above 0. The baseline four cost 0. It does not gate building or the sky. |
| Low food | Food can fall, the age slows, and births stop | Low food slows age progress and blocks births. Citizens do not die of hunger. |
| Coin, army, diplomacy | The Iron subtitle says “Roads, coin & larger armies”. Merchant copy says “Counting coin and cloth”. Soldier is a role that patrols the rim. | There is no coin, no army, and no diplomacy. The only citizen deaths are meteor strikes. No system allies, trades goods, or fights. |
| Later ages as technology | Industrial through Future subtitles name steam, sky galleons, electricity, and arcologies | `refreshEra` recolors and rescales the same house mesh. Era index 9 (Modern) and 10 (Future) add a taller factor. There are no smokestacks, wires, arcologies, or sky galleons as objects. |
| Sky-isle motion | Floating isles in the sky | Every `rotSpeed` in `islandDefs` is 0, so the rotation update does not spin them. |
| Life on the sky isles | Pads, shrines, and a skyport the possessed player can use | Citizen AI never sets `skyIsle`. AI always walks the main isle. |
| Harvest and fields | Harvest’s hint says to tap the fields. Field meshes appear from age index 1 and farmers walk toward them. | Harvest adds a fixed food amount at the tapped point. It does not read the field meshes. |
| Save and load | Nothing in the HUD | Nothing writes the rules to storage. There is no `localStorage` in the rules. The fallback `AuraSlice.state` object is never called. |
| Multiplayer | Nothing | No network code. One local player. |

Phase 1 moves the implemented column. It leaves this column as labels until a spec in Phase 2 and an owner decision say otherwise.

## 2. Priority features from the Lumenwild reference prototype

These are the owner’s preferred features. None of them is a claim that the reference prototype’s code is already in this repository. Each one is split into what belongs in `sim/` and what belongs in the renderer (`src/` today, or a later engine). Extraction follows the guardrails above: plain rules and data may be specified now; meshes, textures, audio, and any file from outside this repo wait for a clean boundary and an owner-approved decision record.

Where the baseline already does part of the feature, the note says so. The rest is new work, scheduled in section 4.

### One continuous open world

**Preference.** The main world and the floating sky islands are one map and one camera. There is no separate screen or scene for the sky. Sky islands unlock when any civilization reaches the third age, Bronze.

**Baseline.** This is already one Three.js scene. Bronze (age index 2) opens all four isles at once for the single population on the main isle. The god camera can look at them. Walking onto a pad is a possession action, not a second scene. There is only one civilization, so “any civilization” is not implemented.

**Simulation (`sim/`).** Isle poses, the Bronze unlock flag, and which civilization crossed into Bronze. Travel is a command that changes a citizen’s isle id and position. Sky walking reads pose numbers on the state, not live meshes (audit section k, stage 5). The unlock rule for more than one civilization is new and waits for the decisions below.

**Renderer.** One scene, one camera, drawn from those poses. No level load, no second canvas.

**Extraction boundary.** Keep Aether Isles’ scene, the four named isles, and the skyport. Do not import a second scene graph, a level list, or streaming from the reference. The reusable idea is the rule “sky places are in the same world, and they open at Bronze.”

**Open decisions.**

- How many civilizations share the main isle, and how many a sky isle starts with: `[OWNER DECISION]`.
- Whether every isle opens when the first civilization reaches Bronze, or each isle opens on its own: `[OWNER DECISION]`.
- Whether the god camera’s current focus clamp stays: `[OWNER DECISION]`. The clamp is a prototype observation, not a target to copy into a new design.

### Populated sky islands, sky-ships, and trade routes

**Preference.** Each sky island hosts its own autonomous civilizations, rather than empty shrines. Civilizations build ships and airships and run trade routes between surface settlements and sky settlements.

**Baseline.** The four isles have a pad, a shrine, a grove, and a pond. No citizen lives there. Roles such as Skyrider and the Sky Mastery subtitle name flight and sky galleons. No ship object and no trade route exist. Trader and Merchant walk to the Lantern Market and show a sentence.

**Simulation (`sim/`).** A settlement is data: which isle, who lives there, what it builds. A ship is data: owner, endpoints, cargo counts, progress along the route. The step advances route progress with the seeded RNG and the fixed step. Arrival changes stock at the endpoints. Shrines and pads can stay as sites until an owner decision retires them.

**Renderer.** Draws residents with the citizen meshes, and draws a ship mesh on the sim pose. The route line is a view of the sim path.

**Extraction boundary.** Extract settlement and route rules as plain data and functions with no Three.js and no paths from outside this repo. Do not copy reference ship meshes or textures until an approved decision says those binaries have a clean boundary. Aether Isles keeps its own island names and state shape.

**Open decisions.**

- Civilizations per sky isle, and the starting population of each: `[OWNER DECISION]`.
- Cargo types, ship capacity, how often a route sails, and the cost to build a ship: `[OWNER DECISION]`.
- Whether “ship” and “airship” are two unit types or one: `[OWNER DECISION]`.
- Whether trade uses coin or only goods: `[OWNER DECISION]`. The prototype has neither.
- The four shrines are removed (owner decision, 31 Dec 2026). The sky isles sit far from the main island, not above it. See `docs/decisions/0009-owner-decisions-31-dec-2026.md`.

### Logical building and visible cities

**Preference.** Placement follows the ground: a bridge crosses a river, and a bridge is not dropped in an open field. Visible roads link settlements. Buildings match the age and change form as the era changes, instead of recoloring and rescaling one house. Cities grow organically, without a pre-authored stop.

**Baseline.** One bridge mesh sat on the river, and fixed path ribbons linked the plaza to the named sites. Houses were one cylinder-and-cone mesh. Building spots are still chosen once from `mulberry32(90210)`. Births still stop at the prototype cap `min(90, 18 + era * 6)`, and the citizen mesh cap is 96. Those caps stay. They are not the house-growth rule.

**Simulation (`sim/`).** Placement reads terrain queries (height, river distance, obstacles) and emits building, bridge, and road records. A road record links two settlements and can be a walk target. New buildings appear because a settlement grew, not because a later age unhides a spot chosen at boot. The seeded generator places them so a replay matches.

**Renderer.** One mesh family per era the owner approves, plus bridge and road meshes from the sim records. Age index still comes from `sim/`.

**Extraction boundary.** The reusable piece is the placement rule and the era-to-form table, as data. Do not import the reference building library, its textures, or its coordinates. Issue `#17` replaces the baseline ribbons and the single bridge with sim records. The birth cap stays.

**Owner choices (issue `#17`).** The numbers are `data/buildings.json` and `data/architecture.json`. [Buildings](systems/building.md) is the table.

- A bridge is a road crossing with opposite banks, span `5.2..14`, and slope at most `0.34`. A house pad needs slope at most `0.22` and `6.6` of river clearance.
- Roads link Reedmark, Goldhollow, Mossveil, and the plaza at boot. Clusters can add a spur. Citizens prefer roads between districts. They are not required to stay on them. Gathering and militia marches cut the grass. The on-road step bonus is `1.12`.
- Eleven ages share five families: thatch (Stone through Bronze), cottage (Iron, Classical), hall (Medieval, Renaissance), brick (Industrial, Modern), aether (Sky Mastery, Future).
- A new house is paid from a tribe’s population and stock onto a legal pad. The phone-safe soft cap is 96 houses. The prototype birth cap is unchanged.

### Autonomous civilizations, wars, and disasters

**Preference.** Civilizations expand, trade, ally, and wage wars on their own. Wars and disasters change the world as severely as those civilizations take them, until a player intervenes with a god power.

**Baseline.** One population on one isle. Meteor, cast by the player, is the only way a citizen dies. Rain is a player power whose timer the food formula reads. There is no alliance, no battle, and no disaster that starts by itself.

**Simulation (`sim/`).** Each civilization has relations, claims, and stock. Expand, trade, ally, and declare war are outcomes of the step, using the seeded RNG, not player input. A war or a disaster edits population, buildings, and relations on that step. A god-power command can interrupt one. The result must not depend on the renderer. Death, destruction, and treaties are state, so a headless run can see them.

**Renderer.** Shows the result: who is fighting, what fell, what the disaster looks like. It does not decide casualties.

**Extraction boundary.** Extract the relation and resolution rules as plain state transitions. Do not copy names, places, or narrative lines from outside this repo. Severity has to be numbers the owner sets; do not port a tuned table by guessing.

**Decided for issue `#18` ([PR #28](https://github.com/moseley0christian-rgb/aetherisles/pull/28)).** One `civ` record covers island tribes and off-island kingdoms (`location` is `main-island` or `off-island`). The main isle starts with Reedmark, Goldhollow, and Mossveil. Ashen Court and Stormreach raid from off the isle. Relations are `neutral`, `trade`, `allied`, or `war`. Armies are visible militia squads, not a soldier calling. Wars kill at most 3 citizens and scar houses; a long war can collapse one. Skirmishes and raids steal stock and move claims without killing. Autonomous disasters are wildfire, quake, and blight. Rain smothers wildfire. Calm ends a moderate war and breaks squads in the brush. Bless and New Life lift blight and repair. Every number is in `data/civs.json` and `data/disasters.json`. The write-up is [docs/systems/civilizations.md](systems/civilizations.md).

### Expanded god powers, time control, and a phone HUD

**Preference.** God tools beyond the baseline four. Simulation speed up to 5×. A chronicle the player can collapse, and a layout that works on a phone.

**Baseline.** Bless, Harvest, Meteor, and Rain, with prototype cooldowns. There is no speed control. `tick` consumes the frame delta. The chronicle is a single line. Narrow screens already swap in touch buttons and hide the desktop power bar and legend.

**Simulation (`sim/`).** Each power is a validated command, same as the Phase 1 command list. New powers edit state only. Speed is not a different `dt` and not a wall-clock read. The host runs more fixed `1/60` steps per frame, up to the owner’s stated ceiling of 5×. `sim/` stores the selected multiplier only if a system needs it; it does not measure time with `performance.now`.

**Renderer / HUD.** Power buttons, the speed control, and the chronicle live in the HUD. The chronicle is a view over sim events. Collapsing it does not change rules. Phone layout stays in CSS and the input shim.

**Extraction boundary.** New powers come across as command names plus state edits, after the owner approves the list. Do not import a reference HUD stylesheet or its asset paths. The 5× ceiling is the owner’s stated maximum for this inventory. Cooldowns already in the four baseline powers stay prototype observations when Phase 1 moves them.

**Decided for issue `#19` ([PR #25](https://github.com/moseley0christian-rgb/aetherisles/pull/25), merged at `56e71b3`).** The eight added powers, their cooldowns, Faith costs, and radii are in `docs/systems/powers.md`. Speed steps are `0` (pause), `1`, `2`, and `5`. Further powers are still `[OWNER DECISION]`.

**Decided for issue `#20` ([PR #27](https://github.com/moseley0christian-rgb/aetherisles/pull/27)).** The chronicle starts collapsed on a narrow screen and on the desktop. The pill stays on screen, and the history opens from it. The owner can flip the desktop default. Collapsing the log does not change rules. Phone layout stays in CSS and the input shim. God view does not show the walking stick. Possession hides the power bar so the stick, Gather, and Release do not cover it.

**Open decisions.**

- Further powers: the owner asked for task powers (31 Dec 2026). The player tells citizens what to do (dig a river, build a house, mine a mountain). Citizens start a real task, collect the real materials it needs, and the player sees progress. Details and numbers are `[OWNER DECISION]`. See `docs/decisions/0009-owner-decisions-31-dec-2026.md`.

### Day and night, jungle atmosphere, bioluminescence

**Preference.** An Avatar / Pandora-inspired look: lush jungle, rich lighting, a day/night cycle, and bioluminescence at night.

**Baseline.** `tod` advances in `tick` and the world shader already runs a day, dusk, and night, with emissive canopy, windows, altar, shrines, and fireflies. That glow is a renderer response to `tod`. It is not a separate bioluminescent biome, and the prototype does not claim the Pandora look.

**Owner decision (issue `#21`).** The night palette is Enchanted Forest: softer emerald, teal, and warm gold, not harsh neon. Day is a lush jungle with warm sun and golden-hour haze. `DAY_LENGTH` stays 170. The sun path stays the view’s existing curve of `tod`. `sim/` still stores only the scalar and the day count.

**Simulation (`sim/`).** The time-of-day scalar only. One number in `[0, 1)` per day, plus the day count. Citizen schedules may keep reading that scalar the way the prototype does. Lighting curves, night weights, and emissive amounts stay out of `sim/`.

**Renderer.** Jungle lighting, materials, and night bioluminescence read `tod` and draw. They do not write food, faith, population, or age.

**Extraction boundary.** This is a visual layer. Shaders and textures from the reference move only with a clean boundary and owner approval, and they land in the renderer, never in `sim/`. Do not put reference light rigs into the rules. Phase 6, if the owner calls the engine transition, ports the same scalar and the approved look. It does not invent a second time model.

**Decided for issue `#21`.**

- Night colors are soft emerald, teal, and warm gold. Day is lush green with warm sun and golden-hour haze. Glow strength lives in the renderer and follows the existing dusk and night weights.
- The HUD clock labels and the view’s sun-elevation curve stay as they are. `DAY_LENGTH` stays 170.

Further light levels beyond this pass are still `[OWNER DECISION]`.

## 3. Aether Isles core features to keep and deepen

These are already the identity of this project. Section 2 extends them. It does not replace them.

### Possession and the god view

Keep both scales. The god view watches the isle. **Assume a life** possesses one citizen and the close follow camera stays on them. While possessing, the player can gather, offer, talk, ride the skyway, and wake a shrine, which the baseline already implements.

Deepening means those actions still matter once callings, trade, and sky settlements are real, and the camera may move closer. The baseline camera is a close follow orbit, not a first-person view.

- Possession stays open at every age (owner decision, 31 Dec 2026).
- The camera keeps the close follow orbit for now. First person is not approved (owner decision, 31 Dec 2026).
- A possessed citizen waits for the player. The calling does not run by itself (owner decision, 31 Dec 2026).

Phase 1 moves possession as the commands `{type:'possess'}` and `{type:'release'}` in the audit. It does not change the camera.

### Persistent online play, six players

`docs/decisions/0001-prototype-scope-and-6-player-cap.md` and Phase 3 of `docs/ROADMAP.md`: one Node process, SQLite for local and server persistence including autosave, and a WebSocket server that runs the same `sim/` the browser runs. At most six players share that sim. A seventh is refused. Reconnect, lobby, and world persistence are in scope. Shards, a matchmaking service, and a design for a large concurrent population are out of scope.

The prototype has no save and no sockets. Phase 1’s job is to make state JSON-serializable so Phase 3 can store it. Phase 1 does not add the server.

- The game is single player for now (owner decision, 31 Dec 2026). Autosave interval, player role, and shared possession stay open for when the server starts.

### Eleven ages and a headless simulation

Keep the eleven names and the rule that Bronze is the age that opens the sky. On 31 Dec 2026 the owner decided that all eleven subtitles become real systems, each in the age it describes (`docs/decisions/0009-owner-decisions-31-dec-2026.md`). Only the parts that already run are live today: the sky opens at Bronze, roads and militia squads exist, and trade vessels exist. The rest lands in PRs.

The simulation that carries those ages must be deterministic and headless-testable: seeded RNG, fixed `1/60` step, JSON state, commands in, no Three.js. That is Phase 1, specified as stages in section k of the architecture audit. Long-run checks for population, economy, climate, and war are Phase 2, and they need thresholds.

- Stability thresholds that are not already in the prototype: `[OWNER DECISION]`.
- Age subtitle systems: all eleven, each in its age (owner answer, 31 Dec 2026; the planned list is in ADR 0009). Rates, yields, and costs are `[OWNER DECISION]`.

## 4. Prioritization and phase mapping

Phase order follows `docs/ROADMAP.md`. Phase 1 is the `sim/` extraction. Phase 2 writes specs and the backlog from this file. Phase 6 starts only when the owner explicitly calls the engine transition.

**Phase 5 runs before Phase 3.** The owner recorded that on issue `#10`: new gameplay and visuals (`#16`–`#21`) come before 6-player multiplayer (`#13`–`#14`). The table still names the phase that owns each row.

Path values mean:

- **keep baseline** — move or retain what `baseline-prototype-v0` already does.
- **extract from Lumenwild ref** — specify now; extract later only with a clean boundary and owner approval (`docs/decisions/0002-public-repo-guardrails-and-reference-reuse.md`).
- **new build** — write it in this repo from the spec. Use this when the feature is not a reusable piece of the reference, or when a clean extraction boundary cannot be drawn.

| Feature | Target phase | Layer | Path | Open `[OWNER DECISION]` |
| --- | --- | --- | --- | --- |
| Clock, citizens, four powers, blooms, sky pose, fixed `1/60` step | Phase 1 | `sim/` | keep baseline | None. Prototype numbers move as observations. Do not retune them. |
| Headless `node --test` and the sim workflow | Phase 1 | `sim/` | new build | None for balance. |
| One-page specs and the GitHub backlog | Phase 2 | `sim/`, renderer, server, HUD | new build | Every open cell in this table. War, economy, climate, and population thresholds. |
| One map, one camera, no second scene | Phase 1 to preserve; Phase 5 only if travel or the camera clamp changes | `sim/`, renderer | keep baseline | God-camera focus clamp dropped; the camera moves further once the sky is open (ADR 0009). |
| Sky opens at Bronze | Phase 1 for the single isle; Phase 5 for “any civilization” | `sim/` | keep baseline, then new build | Civ count. Whether all four isles open together. |
| Inhabited sky islands | Phase 5 | `sim/`, renderer | extract from Lumenwild ref | Civs per isle, starting population. Shrines removed, isles far from the main island (ADR 0009). |
| Ships, airships, trade routes | Phase 5 | `sim/`, renderer | extract from Lumenwild ref | Cargo, capacity, sail period, build cost, ship versus airship, coin versus goods. Placeholder numbers kept, vessels drawn as real travelling objects (ADR 0009). |
| Context-aware placement and bridges | Phase 5, issue `#17` | `sim/` | owner-approved terrain tests | Span, slope, and clearance live in `data/buildings.json`. |
| Roads that link settlements | Phase 5, issue `#17` | `sim/`, renderer | owner-approved hubs | Reedmark, Goldhollow, Mossveil, and the plaza. Preference, not a requirement. |
| Age-matched building forms | Phase 5, issue `#17` | `sim/`, renderer | owner-approved five families | `data/architecture.json`. |
| Organic city growth | Phase 5, issue `#17` | `sim/` | owner-approved soft cap | Population and stock. Soft cap 96. Birth cap unchanged. |
| Autonomous expand, trade, ally, war | Phase 5, issue `#18`, [PR #28](https://github.com/moseley0christian-rgb/aetherisles/pull/28) | `sim/` | owner-approved civ roster | Thresholds, squads, and stock live in `data/civs.json`. |
| Wars and disasters that resolve in state | Phase 5, issue `#18`, [PR #28](https://github.com/moseley0christian-rgb/aetherisles/pull/28) | `sim/`, renderer | owner-approved list | Wildfire, quake, and blight. Casualties and duration are in `data/civs.json` and `data/disasters.json`. |
| God powers beyond the four | Phase 5, issue `#19`, [PR #25](https://github.com/moseley0christian-rgb/aetherisles/pull/25) merged at `56e71b3` | `sim/`, renderer, HUD | owner-approved list | Starting numbers are in `docs/systems/powers.md`. Further powers are still `[OWNER DECISION]`. |
| Speed control up to 5× | Phase 5, issue `#19`, [PR #25](https://github.com/moseley0christian-rgb/aetherisles/pull/25) merged at `56e71b3` | `sim/`, HUD | new build | Steps are `0` (pause), `1`, `2`, and `5`. The ceiling stays 5×. |
| Collapsible chronicle and phone layout | Phase 5, issue `#20`, [PR #27](https://github.com/moseley0christian-rgb/aetherisles/pull/27) merged at `b30dc7b` | HUD, input shim | new build | Starts collapsed on a phone and on the desktop. The desktop default was not answered on 31 Dec 2026 and stays closed for now. |
| Time-of-day scalar | Phase 1 | `sim/` | keep baseline | Changing `DAY_LENGTH`. |
| Jungle light and night bioluminescence | Phase 5, issue `#21`, [PR #26](https://github.com/moseley0christian-rgb/aetherisles/pull/26) merged at `89ba848` | renderer | owner-approved Enchanted Forest palette | `DAY_LENGTH` stays 170. The view keeps its sun curve and reads `tod`. Further light levels are still `[OWNER DECISION]`. |
| Possession, close follow, gather / offer / talk / skyway / shrine | Phase 1 | `sim/`, renderer, HUD | keep baseline | Close follow kept for now. Possessed citizen waits for the player. Possession open at every age (ADR 0009). |
| Eleven named ages | Phase 1 | `sim/` | keep baseline | All eleven subtitles become systems in their age (ADR 0009). Numbers `[OWNER DECISION]`. |
| JSON state, ready for persistence | Phase 1 | `sim/` | keep baseline | None. |
| Six-player server, lobby, reconnect | Phase 3 | server | new build | Single player for now (ADR 0009). God versus possessed role, shared possession, and order against Phase 5 stay open. |
| SQLite autosave, local and server | Phase 3 | server | new build | Autosave interval. Database files stay out of git. |
| Ageing, faith gating powers, starvation deaths, coin as currency | Phase 2 to decide. Phase 5 only if the owner accepts that item. | `sim/` | new build | Each item, separately. They are labels in section 1. This inventory does not promote them. |
| Sky-isle spin (`rotSpeed` is 0) | Not scheduled | renderer | keep baseline | Whether they spin at all. Do not invent a speed. |
| Engine port of commands, state, the six-player cap, and the approved look | Phase 6 | renderer | new build | The transition itself. ADR 0001 leaves the engine `[OWNER DECISION]`. The roadmap’s tentative target is UE5. No port starts until the owner calls it. |

Phase 2 should turn each Phase 5 and Phase 3 row into a one-page spec under `docs/systems/` and a GitHub issue, with the open cell copied through as `[OWNER DECISION]`. A spec that needs a clean extraction says so and waits for the decision record. It does not paste reference source into this repo.

Phase 1 stops at the implemented column of section 1. Citizen age still does not increase. A calling still does not produce resources or buildings. Faith still does not gate powers. Low food still does not kill. Later ages still recolor the same houses. Those wait for the decisions in the table.
