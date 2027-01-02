# Institutions

`data/institutions.json` lists one civic body for each age. `sim/institutions.js` records each founding on `state.institutions`, announces it with a chronicle line, passes a seat to the next living member of the tribe when the holder dies, and adds the body’s small themed bonus each step. The `campaign` and `vote` citizen actions use a tribe's newest body to choose its holder (see [Actions](actions.md)). Owner decisions, 31 Dec 2026 (`docs/decisions/0009-owner-decisions-31-dec-2026.md`).

## Table

| Id | Label | Founds at | Themed bonus (per second) |
| --- | --- | --- | --- |
| `elder_circle` | Elder Circle | Stone (0) | Tribe members’ mood `+0.02` |
| `village_council` | Village Council | Neolithic (1) | Food `+0.03` |
| `bronze_guilds` | Bronze Guilds | Bronze (2) | Tribe stock stone `+0.03` |
| `royal_mint` | Royal Mint | Iron (3) | Tribe stock wealth `+0.03` |
| `lyceum` | Lyceum | Classical (4) | Faith `+0.015` |
| `high_court` | High Court | Medieval (5) | Tribe members’ mood `+0.02` |
| `academy` | Academy | Renaissance (6) | Faith `+0.015` |
| `parliament` | Parliament | Industrial (7) | Food `+0.03` |
| `sky_admiralty` | Sky Admiralty | Sky Mastery (8) | Tribe stock wood `+0.04` |
| `assembly` | Assembly | Modern (9) | Tribe members’ mood `+0.02` |
| `arcology_council` | Arcology Council | Future (10) | Food `+0.04` |

Every amount above is a `[OWNER DECISION]` placeholder in `data/institutions.json`.

## Rules

- `stepInstitutions(state, events, dt)` runs each step after civilizations and before disasters, only while `phase` is `'playing'`. `dt` defaults to `0`, so a direct call without `dt` founds and passes seats but adds no bonus.
- A tribe founds an institution when `state.eraIndex` is at or above its `foundedEra` and the tribe has at least one living member. A tribe that settles at a later age, such as a sky tribe or a colony, founds every earlier body at once in table order.
- Each row on `state.institutions` is `{ civId, kind, foundedDay, eraIndex, holderId }`, oldest first. `kind` is the institution id. The `campaign` and `vote` actions add `support`, `campaignerId`, and `votes` to a row when they run; they are plain JSON fields and stay absent until used. `sim/consequences.js` can add `law`, `lawDay`, and `lawBy` to the newest body of a tribe when the possessed citizen's standing crosses a law threshold; one law is active per tribe. See [Consequences](consequences.md).
- `holderFor(state, civId)` picks the earliest living member, the lowest citizen id in that tribe, when a seat is empty. A living holder keeps the seat. When that holder is gone, the next living member of that tribe succeeds and the chronicle says `<tribe>: <heir> takes the seat of the <label>`. The `campaign` and `vote` actions can change `holderId` to a chosen living member.
- Each founding pushes one `chronicle` event: `<tribe> founds the <label>`.
- Each step adds `bonus.amount · dt` on `bonus.channel` through `applyBonus(state, civId, bonus, dt)`. `food` and `faith` fill the world stores (caps 120 and 100). `wood`, `stone`, and `wealth` fill that tribe’s stock (clamped to `stockMax`, 80). `mood` lifts each living member of that tribe (5..100). `morale` lifts the tribe’s morale (5..100). Negative amounts apply too, for a law penalty from `stepConsequences`.
- The step draws no RNG. The same seed and commands give the same foundings, seats, and bonuses, and `state.institutions` is plain JSON.

## What is not here yet

- Campaign and vote can change a holder. A disgraced seat holder can be recalled by `sim/consequences.js`, and standing changes campaign support and vote weight. There is still no automatic election tick.
- The names, the age each institution appears at, the holder rule, and every bonus channel and amount are `[OWNER DECISION]` placeholders in `data/institutions.json`.
