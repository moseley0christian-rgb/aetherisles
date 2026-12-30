# Institutions

`data/institutions.json` lists one civic body for each age. `sim/institutions.js` records each founding on `state.institutions` and announces it with a chronicle line. The system is a framework for later laws, economy, and offices. No rule reads institutions for stock, morale, or war yet.

## Table

| Id | Label | Founds at |
| --- | --- | --- |
| `elder_circle` | Elder Circle | Stone (0) |
| `village_council` | Village Council | Neolithic (1) |
| `bronze_guilds` | Bronze Guilds | Bronze (2) |
| `royal_mint` | Royal Mint | Iron (3) |
| `lyceum` | Lyceum | Classical (4) |
| `high_court` | High Court | Medieval (5) |
| `academy` | Academy | Renaissance (6) |
| `parliament` | Parliament | Industrial (7) |
| `sky_admiralty` | Sky Admiralty | Sky Mastery (8) |
| `assembly` | Assembly | Modern (9) |
| `arcology_council` | Arcology Council | Future (10) |

## Rules

- `stepInstitutions(state, events)` runs each step after civilizations and before disasters, only while `phase` is `'playing'`.
- A tribe founds an institution when `state.eraIndex` is at or above its `foundedEra` and the tribe has at least one living member. A tribe that settles at a later age, such as a sky tribe or a colony, founds every earlier body at once in table order.
- Each row on `state.institutions` is `{ civId, kind, foundedDay, eraIndex, holderId }`, oldest first. `kind` is the institution id.
- `holderFor(state, civId)` picks the earliest living member, the lowest citizen id in that tribe, as the seat holder. If the holder dies, the id stays on the row and no successor is chosen.
- Each founding pushes one `chronicle` event: `<tribe> founds the <label>`.
- The step draws no RNG. The same seed and commands give the same foundings, and `state.institutions` is plain JSON.

## What is not here yet

- No effect on stock, morale, war, or laws is wired.
- No elections, campaigns, votes, or succession.
- The names, the age each institution appears at, and the holder rule are `[OWNER DECISION]` placeholders in `data/institutions.json`.
