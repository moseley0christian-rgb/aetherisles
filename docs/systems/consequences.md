# Consequences: reputation, elections, and laws

`data/consequences.json` holds the numbers and `sim/consequences.js` runs the rules. They answer what happens when the possessed citizen acts in the world: standing moves, elections react to that standing, and a tribe's civic body passes a law when one of its own rises or falls. Every number is an `[OWNER DECISION]` placeholder until playtesting. The history ledger stays a record; these rules use their own optional fields on citizens and institution rows and do not rewrite history.

## Reputation

Every citizen has an optional `reputation` field, read through `reputationOf(c)`. Citizens without the field, including AI citizens and older saves, read `reputation.start` (`50`). The value is clamped to `reputation.min`..`reputation.max` (`0..100`).

Only deeds by the possessed citizen change reputation (`applyDeed` returns `null` for any citizen whose `state` is not `'player'`). Each deed adds its `reputation.deeds` value:

| Deed | Where it runs | Delta (placeholder) |
| --- | --- | --- |
| `work` | `performAction` | `0` |
| `socialize` | `performAction` | `+1` |
| `build` | `performAction` | `+5` |
| `trade` | `performAction` | `+3` |
| `steal` | `performAction` | `-8` |
| `campaign` | `performAction` | `+2` |
| `vote` | `performAction` | `+2` |
| `offering` | `interact` at the World Tree altar | `+4` |
| `vocation` | `performAction` (take up a trade) | `+1` |
| `befriend` | `performAction` (shared action) | `+2` |
| `theft` | `performAction` (theft, unseen) | `-5` |
| `theft_seen` | `performAction` (theft with a witness) | `-10` |
| `burglary` | `performAction` (burglary, unseen) | `-6` |
| `burglary_seen` | `performAction` (burglary with a witness) | `-12` |

`standingTier(rep)` maps a standing to `respected` (`>= laws.respectedAt`), `disgraced` (`<= laws.disgracedAt`), or `steady`. When a deed moves the citizen into a different tier, `applyDeed` pushes one actor-tagged `chronicle` row: `<name>’s standing rises to Respected`, `<name>’s standing falls to Disgraced`, or `<name>’s standing returns to Steady`, with the rounded standing in parentheses. That row, the law row, any recall rows, and office or campaign rows all carry `citizenId` and `civId`, so the citizen story shows how the player’s deeds changed standing, laws, leaders, and the tribe’s path.

The Story panel header on the citizen card shows the current `Standing` next to role, tribe, and age. The field is optional citizen data; no save fields are added at the top level and save version `7` needs no new migration for it.

## Elections react to standing

`campaign` support and `vote` ballots read the possessed citizen's standing through two helpers:

- `campaignBonusFor(c)` is `round((standing - start) / campaignPerRep)` clamped to `campaignBonusMin..campaignBonusMax` (`-2..2`, `campaignPerRep` `20`). A campaign adds `action.support + bonus`, never below `0`. When the gain is positive the citizen becomes the row's `campaignerId`; at `officeAt` support they take office as before. A respected citizen (`70+`) gains `1` extra support per campaign; a disgraced one (`30-`) gains none.
- `voteWeightFor(c)` is `max(voteWeightMin, 1 + round((standing - start) / votePerRep))` (`votePerRep` `25`, `voteWeightMin` `1`). A respected voter (`75+`) casts two ballots; a very respected one casts three. Every voter still casts at least one.

At quorum the existing confirmation and mood rules run unchanged.

## Laws

When the possessed citizen's standing after a deed is at least `laws.respectedAt` (`70`), or at most `laws.disgracedAt` (`30`), their tribe's newest civic body passes the matching law:

| Law id | Label | Trigger | Per-second bonus (placeholder) |
| --- | --- | --- | --- |
| `civic_charter` | Civic Charter | `respected` | tribe members' mood `+0.01` |
| `harsh_codes` | Harsh Codes | `disgraced` | tribe members' mood `-0.02` |

- The law lives on the newest institution row for that tribe as `law`, `lawDay`, and `lawBy`. Only one law is active per tribe: setting a new one deletes older `law` fields from that tribe's other rows. A later respected or disgraced deed replaces the law when the threshold calls for a different one. Neutral standing leaves the current law in place.
- Passing a law pushes one actor-tagged `chronicle` row: `<tribe> enacts the <label> after <name>’s deeds`.
- A disgraced deed also recalls the citizen from every seat they hold in their tribe's civic bodies, oldest and newest: `recallHolder` walks each body held by the citizen, gives the seat to the living tribe member with the highest standing (lowest id on a tie), resets `support`, `campaignerId`, and `votes` to `0`, and announces `<name> is recalled from the <body> of <tribe> — <heir> takes the seat` for each seat. With no other living member a seat stays. The replacement keeps the seat through the normal succession rule.
- `stepConsequences(state, dt)` runs each playing step after `stepInstitutions` and applies each tribe's active law bonus per second through the same `applyBonus` helper as institution bonuses. Negative amounts apply too, clamped to the usual floors and caps (`mood` `5..100`, `morale` and tribe stock from `data/civs.json`, food `0..120`, faith `0..100`).
- Foundings, the data table, and the row shape live in [Institutions](institutions.md). The actions that trigger deeds live in [Actions](actions.md).

No RNG is drawn by these rules. The same seed and commands give the same standing, laws, recalls, and bonuses, and all fields are plain JSON.

## What is not here yet

- AI citizens still start at the default standing and do not build a personal reputation on their own; the rules react to the possessed citizen.
- Laws do not spread between tribes, expire on a timer, or get voted on directly. They are reactions to standing thresholds.
- Every delta, threshold, bonus, and weight above is a `[OWNER DECISION]` placeholder in `data/consequences.json`.
