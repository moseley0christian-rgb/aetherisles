# Civilizations, wars, and disasters

Issue `#18`, [PR #28](https://github.com/moseley0christian-rgb/aetherisles/pull/28). The rules live in `sim/civs.js` and `sim/disasters.js`. Every new number is in `data/civs.json` and `data/disasters.json`. Baseline food, faith, cooldowns, and `DAY_LENGTH` are unchanged. `sim/` still steps at `1/60` and draws only on `state.societyRng` (citizen seed plus `rngSalt`). It does not draw on the citizen generator, so the two-minute world-health runs keep the same walks.

The page reads this state and draws it. Banners, claim rings, militia, flames, quake cracks, blight haze, and scorched houses are in `src/civ-view.js` and `src/world.js`. They do not decide casualties.

## Roster

Boot builds one shared list, `state.civs`.

| id | name | location | banner | home |
| --- | --- | --- | --- | --- |
| `reedmark` | Reedmark | `main-island` | `#c4513a` reed | -43, -33 |
| `goldhollow` | Goldhollow | `main-island` | `#e2b143` sun | 50, 34 |
| `mossveil` | Mossveil | `main-island` | `#2f8f62` leaf | -36, 42 |
| `ashen-court` | Ashen Court | `sky-isle` 0 | `#8d9096` ash | Verdant Reach |
| `stormreach` | Stormreach | `sky-isle` 1 | `#3d6fbf` wave | Mistveil Crag |

Main-isle homes are clamped onto the isle (margin 4) at boot. Sky homes follow the isle pose. Each civ stores `claims`, `stock` (food, wood, stone, wealth), `population`, `strength`, and `morale`.

`location` is `main-island` or `sky-isle`. Ashen Court and Stormreach start with population 12 and settle when their isle opens.

Island people are bound by roster order: citizen id `n` belongs to main tribe `(n - 1) mod 3`. Each tribe starts with 6 of the 18. The daily walk is still the old calling. A calling does not farm, mine, or fight. Militia squads are the army.

Buildings, fields, and forest spots are copied onto `state.structures` with `integrity` 1 and `collapsed` false. Their `civId` is the angular wedge of the nearest island tribe around the plaza. Layout is still rebuilt from world seed `90210`. Damage does not move those coordinates.

Relations are one record per pair (`neutral`, `trade`, `allied`, or `war`) plus a score. All ten pairs start `neutral` at 0.

Citizen actions move real stock between tribes on the same land. `trade` swaps goods and coin with another tribe and warms the pair's score by `relationGain`. `steal`, `theft`, and `burglary` move goods into the actor's tribe and lower the pair's score by their relation hit. All numbers are `[OWNER DECISION]` placeholders in `data/actions.json`. Like raids, a lower score can lead to war on a later diplomacy tick. See [Actions](actions.md).

When a possessed citizen's trade, theft, or burglary changes a pair's score, the relation remembers the actor, deed word, and elapsed time (`deedCitizenId`, `deedName`, `deedCivId`, `deedKind`, `deedElapsed`). A later war declaration, bitter peace, alliance, trade pact, or lapsed pact in that same pair within `causeWindow` seconds (`data/history.json`, a `[OWNER DECISION]` placeholder) adds ` — after <name>’s <trade|theft|burglary>` to its chronicle line, tags the row with the actor's `citizenId` and `civId`, and marks it `path: true`. `pathCauseFor(state, rel)` reads the fresh cause; AI deeds and gods do not set one. Path rows join that tribe's members' citizen stories. See [Simulation](simulation.md).

## Diplomacy

While playing, `civTimer` counts down from `diplomacyInterval` (45s). Each tick:

- Adds upkeep to stock, clamped at `0..stockMax`.
- Island tribes with fewer than `expansion.maxClaims` push a new claim `expansion.step` toward the nearest rival, jittered by the society generator.
- Every pair's score moves by peace drift, border friction when island claims overlap, scarcity when either food is under `foodLow`, prosperity when both foods are at least `foodHigh`, and raid memory while `raids > 0`.
- Score at or above `alliedAt` becomes `allied`. At or above `tradeAt` becomes `trade`. At or below `warAt`, and only once `elapsed` has passed `warEarliest` and the pair’s `war.cooldown` has expired, becomes `war`, up to `health.maxWars` wars at once.
- Trade and alliance no longer move stock on the diplomacy tick. Reachable pairs sail boats or airships; see [Trade](trade.md).
- A sky-isle kingdom that is not allied or at war builds `raidPressure` once its isle is open and airships exist. At `raid.pressureAt` it launches one raid airship, then that kingdom and pair wait `raid.cooldown` seconds.
- Two island tribes in skirmish range with a low score build `skirmishPressure` and may march, then that pair waits `skirmish.cooldown` seconds.

Wars last `war.duration` seconds, then the score is lifted to at least `truceScore` and the stance leaves `war`. A score that climbs past `warAt + truceGap` during the war ends it early.

`warEarliest` and `casualtyEarliest` are 150 seconds. The two-minute world-health runs finish at 120 seconds, so they still see no society deaths.

## Squads, skirmishes, and raids

A squad is `{id, fromId, toId, kind, x, z, tx, tz, members, clashWait}`. Kinds are `war`, `skirmish`, and `raid`. The view draws one figure per member.

War marches militia from both homes, preferring roads and bridges. While the two squads can see each other they close and clash every `war.clashEvery` seconds. A clash:

- Kills at most one citizen of the defender — the one nearest the clash, with a non-player and then the lower id as the tiebreak — and stops at `war.maxKills` for that war.
- Scars the nearest standing house by `war.buildingDamage` and chips the next two.
- Drops one member from each squad. At 0 the squad is gone. The next diplomacy tick can field another while the war still has time.

A skirmish or raid resolves once, on arrival: it steals stock, shifts the largest claim radius (never under `minRadius`, never over `expansion.maxRadius`), and damages houses. It does not kill citizens.

Standing houses repair at `repair.perSecond` while their owner is not at war and the site is outside a disaster. At or under `repair.collapseAt` a structure collapses. Ruins rebuild at `repair.ruinPerSecond` and stand again at `repair.uncollapseAt`. Bless and New Life skip that wait.

## Disasters

`disasterTimer` starts at `firstAfter` (170s), then repeats every `interval` (210s), up to `maxActive`. The society generator picks wildfire, quake, or blight with equal `weights`, centered on a structure.

| Kind | Duration | What it does |
| --- | --- | --- |
| `wildfire` | 26s | Spreads toward `maxRadius`, burns buildings, fields, and trees, and can kill one person in range. |
| `quake` | 8s | Hits harder and sets `state.quakeShake` for the camera. |
| `blight` | 32s | Prefers fields and trees, drains mood, and can kill one person. |

Kills wait until `casualtyEarliest` and stop at `maxKills` per disaster. Mood loss is clamped to 5..100.

## God intervention

These are extra effects on the existing twelve powers. Cooldowns, Faith costs, and the baseline food and faith deltas are unchanged.

| Power | Effect on this system |
| --- | --- |
| Rain | While `rainTime > 0`, a wildfire loses `wildfire.quench` intensity per second, stops spreading, and deals `rainDamageScale` of its burn. At intensity 0 the chronicle says the rain smothered it. |
| Calm | Adds `intervention.calmScore` to relations whose home, claim, or squad is inside the brush. A war whose score rises above `warAt` ends. Squads inside the brush are removed. |
| Bless | Clears a blight the brush can reach and repairs structures inside it by `intervention.blessRepair`. Collapsed sites stand back up. |
| New Life | Same cure, with `intervention.newLifeRepair`. Births still follow the old cap. |
| Meteor | Removes squads in the blast, scars structures, and adds `intervention.wrathPeace` to that pair. |
| Lightning | Subtracts `intervention.lightningMembers` from each squad in the outer radius. |
| Quake | Pushes squads outward by up to `intervention.quakeScatter` and delays their next clash. Citizens are still pushed by the old rule. |
| Magnet | Pulls squads in the brush by up to `intervention.magnetPull`. |

## World-health bands

`data/civs.json` `health` is the band the three-day headless runs lock:

| Check | Default |
| --- | --- |
| Population floor | max(`populationFloor` 8, ceil(boot count × `populationMinFraction` 0.4)) |
| Population ceiling | the existing citizen cap, 96 |
| Global food | 0..120, unchanged |
| Global faith | 0..100, unchanged |
| Each stock | 0..`stockMax` 80 |
| Mood | 5..100 |
| Wars at once | `maxWars` 2 |
| Squads | `maxSquads` 8 |
| Disasters at once | `maxDisasters` 2 |
| Structure integrity | 0..1 |

`test/sim/societies.test.js` runs seeds 7 and 11 for three in-game days (510 seconds, `3 × 170 × 60` steps) and checks the band along the way. Seed 7 is replayed. With these defaults that run trades, raids, fights a war, and starts disasters, and the population stays at or above 8.

## Tunables in `data/civs.json`

| Key | Default | Meaning |
| --- | --- | --- |
| `rngSalt` | 18018 | Added to the citizen seed for `societyRng`. |
| `diplomacyInterval` | 45 | Seconds between diplomacy ticks. |
| `warEarliest` | 150 | No war declarations before this many seconds of play. |
| `casualtyEarliest` | 150 | No war or disaster deaths before this. |
| `scoreMin` / `scoreMax` | -100 / 100 | Relation score clamp. |
| `peaceDrift` | 1.2 | Score added every tick. |
| `borderFriction` | 9 | Removed when island claims overlap. |
| `scarcityFriction` | 7 | Removed when either food is under `foodLow`. |
| `prosperityGift` | 4.5 | Added when both foods are at least `foodHigh`. |
| `raidMemory` | 6 | Removed each tick while the pair has raids on the books. |
| `tradeAt` | 16 | Score to open trade. |
| `alliedAt` | 42 | Score to ally. |
| `warAt` | -27 | Score to declare war. |
| `truceGap` | 18 | A war ends early once score passes `warAt + truceGap`. |
| `truceScore` | -6 | Floor written onto the score when a war ends. |
| `dropBand` | 6 | A trade or alliance stays until the score falls this far under its line. |
| `foodLow` / `foodHigh` | 18 / 36 | Scarcity and prosperity lines. |
| `stockMax` | 80 | Cap on each stock pile. |
| `upkeep` | food 2.5, wood 1, stone 0.4, wealth 0.8 | Island income per tick. |
| `offIslandUpkeep` | food 1, wood 0.4, stone 0.2, wealth 1.2 | Off-island income per tick. |
| `tradeFood` / `tradeWealth` | 4 / 2 | Moved each tick while trading or allied. |
| `expansion.maxClaims` | 3 | Claims per island tribe, including the home claim. |
| `expansion.step` | 16 | Distance of a new claim. |
| `expansion.radius` | 18 | Radius of an island claim. |
| `expansion.jitter` | 0.7 | Radians of aim noise toward the rival. |
| `expansion.minSeparation` | 7 | A new claim this close to an old one is skipped. |
| `expansion.maxRadius` | 26 | Largest a claim radius can grow. |
| `skirmish.range` | 40 | Claims at least this close can skirmish. |
| `skirmish.scoreBelow` | 12 | No skirmish at or above this score. |
| `skirmish.pressurePerTick` | 1 | Pressure added each eligible tick. |
| `skirmish.pressureAt` | 5 | Pressure that launches one skirmish. |
| `skirmish.cooldown` | 540 | Seconds before that pair can skirmish again. |
| `skirmish.stealFood` | 3 | Food taken on arrival. |
| `skirmish.damage` / `chip` | 0.1 / 0.05 | House damage on arrival. |
| `skirmish.claimShift` | 1.6 | Radius moved from defender to attacker. |
| `skirmish.minRadius` | 10 | Smallest claim radius. |
| `skirmish.members` | 2 | Squad size. |
| `skirmish.speed` | 6 | Units per second. |
| `skirmish.scoreHit` | 4 | Score lost when the skirmish lands. |
| `raid.pressurePerTick` | 1 | |
| `raid.pressureAt` | 4 | Ticks of pressure before a kingdom sails. |
| `raid.cooldown` | 900 | Seconds before that kingdom and pair can raid again. |
| `raid.stealFood` / `stealWealth` | 5 / 2 | Loot. |
| `raid.damage` / `chip` | 0.14 / 0.06 | House damage. |
| `raid.claimShrink` | 1.5 | Defender radius lost. |
| `raid.minRadius` | 10 | |
| `raid.members` | 3 | |
| `raid.speed` | 7.5 | |
| `raid.scoreHit` | 8 | |
| `war.duration` | 90 | Seconds. |
| `war.cooldown` | 720 | Seconds after a war before that pair can declare again. |
| `war.squadMembers` | 4 | |
| `war.squadSpeed` | 4.2 | |
| `war.clashRadius` | 3.6 | |
| `war.arriveRadius` | 3.4 | |
| `war.clashEvery` | 12 | Seconds between clashes. |
| `war.maxKills` | 3 | Citizen deaths per war. |
| `war.buildingDamage` / `chip` | 0.22 / 0.08 | Per clash. |
| `war.moraleHit` | 6 | Mood and civ morale lost around a death. |
| `repair.perSecond` | 0.035 | Standing repair. |
| `repair.ruinPerSecond` | 0.012 | Collapsed repair. |
| `repair.collapseAt` | 0.14 | Integrity at or under this collapses. |
| `repair.uncollapseAt` | 0.42 | Integrity that stands a ruin back up. |
| `strength.population` | 2 | Strength per person. |
| `strength.food` | 0.12 | |
| `strength.wealth` | 0.35 | |
| `strength.offIsland` | 6 | Flat strength for a kingdom with no island people. |
| `morale.start` | 72 | |
| `morale.min` / `morale.max` | 5 / 100 | |
| `morale.bless` | 10 | Civ morale from Bless or New Life near a home. |
| `morale.disaster` | 4 | |
| `intervention.calmScore` | 48 | |
| `intervention.blessRepair` | 0.55 | |
| `intervention.newLifeRepair` | 0.4 | |
| `intervention.meteorStructure` | 0.28 | |
| `intervention.lightningMembers` | 3 | |
| `intervention.quakeScatter` | 5.5 | |
| `intervention.magnetPull` | 4.2 | |
| `intervention.wrathPeace` | 14 | Score added when wrath breaks a squad. |
| `health.*` | see the band table | |
| `coastRadius` | 8 | Off-island marker radius. |
| `tribes` | the five rows above | Edit names, colors, homes, and starting stock here. |

## Tunables in `data/disasters.json`

| Key | Default | Meaning |
| --- | --- | --- |
| `firstAfter` | 170 | Seconds of play before the first disaster. |
| `interval` | 210 | Seconds between later attempts. |
| `maxActive` | 2 | |
| `weights.wildfire` / `quake` / `blight` | 1 / 1 / 1 | Relative chance. |
| `maxKills` | 1 | Deaths per disaster. |
| `casualtyEarliest` | 150 | Same gate as wars. |
| `moodPerSecond` | 0.85 | Mood drained inside the radius, scaled by intensity. |
| `wildfire.duration` | 26 | |
| `wildfire.radius` / `maxRadius` | 11 / 18 | |
| `wildfire.spread` | 0.32 | Radius gained per second while it is not raining. |
| `wildfire.intensity` | 1 | |
| `wildfire.damage` / `fieldDamage` / `treeDamage` | 0.02 / 0.034 / 0.028 | Integrity per second at intensity 1. |
| `wildfire.quench` | 0.7 | Intensity lost per second of rain. |
| `wildfire.rainDamageScale` | 0.1 | Burn multiplier while rain is falling. |
| `wildfire.pulseEvery` | 16 | Seconds between kill attempts. |
| `quake.duration` | 8 | |
| `quake.radius` | 14 | |
| `quake.damage` / `fieldDamage` / `treeDamage` | 0.045 / 0.02 / 0.018 | |
| `quake.pulseEvery` | 8 | |
| `quake.shake` | 0.9 | Multiplier on `state.quakeShake`. |
| `blight.duration` | 32 | |
| `blight.radius` | 13 | |
| `blight.damage` / `fieldDamage` / `treeDamage` | 0.008 / 0.02 / 0.016 | |
| `blight.pulseEvery` | 20 | |

`quake` and `blight` also carry `spread`, `maxRadius`, `quench`, and `rainDamageScale` so the step can read one shape. Those stay at 0 or 1. Rain does not quench them.
