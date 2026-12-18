# 0004. Autonomous civilizations, wars, and disasters

Issue `#18`. The owner approved these choices for the prototype. The numbers are data, not new baseline constants. Food, faith, cooldowns, birth caps, and `DAY_LENGTH` stay as they were.

## Decision

One `civ` record is the shared model. It has an id, a name, a banner color and emblem, a `location` of `main-island` or `off-island`, claims, stock (food, wood, stone, wealth), population, strength, and a morale value. Pair relations are `neutral`, `trade`, `allied`, or `war`, plus a score.

The main isle starts with three tribes: Reedmark, Goldhollow, and Mossveil. Ashen Court and Stormreach are off-island kingdoms in the same list. `location` is the hook a later sky-island pass can bind without a second model. The Bronze sky gate is still the single age index.

People on the isle are assigned by roster order so each tribe has six citizens. Their calling and walk are unchanged. The army is a militia squad that marches in the simulation and is drawn from that state.

Diplomacy, expansion, trade, alliance, war, skirmish, and raid are step outcomes. They use `societyRng` only. Wars last a bounded time, kill at most a few citizens, and mostly scar houses. A house collapses if the damage outruns repair. Citizens repair standing damage, and ruins rebuild slowly. Bless and New Life repair at once.

Skirmishes and raids move claims and steal stock. They do not kill.

Autonomous disasters are wildfire, quake, and blight. Rain quenches wildfire. Calm de-escalates wars and removes squads in the brush. Bless and New Life clear blight. Meteor, lightning, quake, and magnet can break or shove a marching squad.

Deaths from wars and disasters wait until 150 seconds of play, so the existing two-minute world-health runs stay meteor-only. A three-day run checks the bands in `data/civs.json` `health`.

## Where the numbers live

`data/civs.json` and `data/disasters.json`. The table is `docs/systems/civilizations.md`. Changing a threshold is an edit to those files, not a change to a prototype constant.
