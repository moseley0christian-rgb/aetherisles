# Citizen actions

`data/actions.json` lists what any citizen can do. `sim/actions.js` is the shared doorway: `canAct` checks a citizen for an action, and `performAction` applies it. The AI work routine and the possessed citizen both go through `performAction`: the AI through `stepCitizens`, the player through the `{type:'act', citizenId, action}` command. Every action in the table is ready and has a real effect on state.

## Actions in `data/actions.json`

| Id | Label | Page | Effect |
| --- | --- | --- | --- |
| `work` | Work | `Work` button, `G` | `sendToWork`: sends the citizen to the work spot for their calling. Sets `routine`, `tx`, `tz`, `going`, `at`, and `status`. Draws from the `citizenRng` stream. Then `applyCallingYield` adds the calling’s yield from `data/callings.json` (see [Citizens](citizens.md)). The AI work routine calls this action; the possessed citizen reaches it through `act`. A possessed citizen does not walk by itself, so the player still steers with `move`. |
| `socialize` | Socialize | `Socialize` button, `R` | `talk`: uses the existing talk rule when another citizen on the same isle is strictly under `3.6` away. Both moods move by the existing values. |
| `sleep` | Sleep | Quiet, no button | `sendToSleep`: sends the citizen home to rest with the sleep copy and wait. No chronicle line, no page button, no desktop key. |
| `leisure` | Leisure | Quiet, no button | `sendToLeisure`: sends the citizen to a market or plaza leisure spot with the leisure copy and wait. No chronicle line, no page button, no desktop key. |
| `build` | Build | More panel, `B` | Builds a house for the citizen's tribe on a legal pad. Uses the `tryGrow` pad search, stock reserves, and soft caps in `sim/growth.js`. Pays `cost` from the tribe's real stock. Lifts the builder's mood. Fails with a toast when there is no open ground, the house cap is reached, or stock is short. |
| `trade` | Trade | More panel, `T` | Swaps goods with another tribe on the same land. The trader's tribe gives `give.amount` of `give.good` and receives `get.amount` of `get.good`. Real stock moves between the two tribes. The pair's relation score warms by `relationGain`. Lifts the trader's mood. Fails with a toast when the trader has nothing to give, the stockpile is full, or no partner can clear the deal. The partner is a seeded `rngNext` pick. |
| `steal` | Steal | More panel, `X` | Takes up to `food` and `wealth` from another tribe on the same land into the thief's tribe stock. The pair's relation score drops by `relationHit`, which can lead to war on a later diplomacy tick. Lifts the thief's mood. The victim is a seeded `rngNext` pick. Fails with a toast when no same-land tribe has anything to take. |
| `campaign` | Campaign | More panel, `C` | Campaigns in the newest civic body the citizen's tribe has founded. Adds `support` to the row and records `campaignerId`. At `officeAt` support the campaigner becomes the row's `holderId`, support resets to `0`, and the office mood lift applies. Lifts the campaigner's mood. Fails with a toast until the tribe has a body (the first playing step founds the Stone body). |
| `vote` | Vote | More panel, `V` | Votes in the newest civic body of the citizen's tribe. Adds one ballot to `row.votes` and lifts the voter's mood. At `quorum` ballots the current campaigner is confirmed in office (else the sitting holder, else the voter), ballots and support reset to `0`, and every living member of the tribe gets the office mood lift. Fails with a toast until the tribe has a body. |
| `vocation` | Vocation | More panel, `N` | Takes up a trade from `data/careers.json`: Carpenter (`wood`), Farmer (`food`), Trader (`wealth`), Guard (`morale`), or Priest (`faith`). With no `career` field on the command, it cycles to the next trade; with `{type:'act', citizenId, action:'vocation', career:'guard'}` it picks that trade. Sets `citizen.career`, resets `citizen.careerProgress` to `0`, and lifts mood. Fails with a toast for an unknown trade. |
| `befriend` | Befriend | More panel, `O` | Shares time with the nearest other main-isle citizen within `reach`. Raises the mutual bond on both citizens (`citizen.bonds`) by `befriendBond` from `data/relationships.json`, lifts both moods, and announces a friendship once when the bond reaches `friendAt`. Fails with a toast when no one is close enough. |
| `theft` | Theft | More panel, `Z` | Takes up to `food` and `wealth` from the tribe of the nearest other-tribe citizen within `reach`, moving real stock into the thief's tribe and lowering the pair's relation by `relationHit`. Anyone other than the thief within `witnessRadius` sees it: a seen theft applies the harsher `theft_seen` deed, lowers each witness's mood by `witnessMood`, and writes a witness memory. Fails when no other-tribe neighbour is close or there is nothing to take. |
| `burglary` | Burglary | More panel, `U` | Robs the nearest standing house (`kind === 'building'`) of another tribe within `searchRadius`, taking up to `food` and `wealth` from that tribe's stock and lowering the pair's relation by `relationHit`. Anyone other than the thief within `witnessRadius` of the house sees it: a seen burglary applies the harsher `burglary_seen` deed, lowers each witness's mood by `witnessMood`, and writes a witness memory. Fails when no other tribe's house is in reach or the house's tribe has nothing to take. |

### Careers, crime, and relationships

- **Careers** (`data/careers.json`, `sim/actions.js`): `work` adds one shift to `citizen.careerProgress` for any citizen with a `career` (AI or player, through the same `performAction`). At `workNeeded` (3) shifts the trade pays its job yield once through `applyBonus` (`wood`, `food`, `wealth`, `morale`, or `faith`), lifts the worker's mood, increments `citizen.careerJobs`, resets progress to `0`, and adds ` — finishes a <trade>’s job (+<amount> <channel>)` to the work chronicle line. Citizens without a career work exactly as before. `career`, `careerProgress`, `careerJobs`, and `bonds` are optional citizen fields, so save version `7` needs no migration for them.
- **Witnesses and consequences**: `theft` and `burglary` call `applyDeed` with `theft_seen` or `burglary_seen` when at least one witness is in range, and `theft` or `burglary` when unseen. The deltas live in `data/consequences.json`; a seen crime can cross the disgraced line, pass Harsh Codes, and recall the thief from office. Each witness gets a `witness` memory and the mood change from the action row. The existing `steal` action is unchanged.
- **Relationships** (`data/relationships.json`): `talk` (socialize) and `befriend` raise the mutual bond stored as `citizen.bonds[otherId]` on both citizens, clamped to `max` (20). A `become friends` chronicle row tagged with the acting citizen is written once when the bond reaches `friendAt` (6). AI quiet socialize passes an empty event list, so bonds still grow without chronicle noise.
- **History consequences**: standing tier changes now write actor-tagged chronicle rows (`<name>’s standing falls to Disgraced (22)`), next to the existing law, recall, campaign, and vote rows; `citizenStory` shows them all. See [Consequences](consequences.md).

## Placeholder numbers

Each of these is an `[OWNER DECISION]` placeholder in `data/actions.json` until the owner sets it:

| Action | Keys | Default |
| --- | --- | --- |
| `build` | `cost` | food 2, wood 6, stone 2 |
| `build` | `mood` | 4 |
| `trade` | `give` / `get` | 2 wealth for 3 food |
| `trade` | `relationGain` / `mood` | 2 / 2 |
| `steal` | `food` / `wealth` | 2 / 1 |
| `steal` | `relationHit` / `mood` | 6 / 2 |
| `campaign` | `support` / `officeAt` | 1 / 3 |
| `campaign` | `mood` / `officeMood` | 2 / 8 |
| `vote` | `quorum` | 4 |
| `vote` | `mood` / `officeMood` | 1 / 3 |
| `vocation` | `mood` | 2 |
| `befriend` | `reach` / `mood` | 4.5 / 2 |
| `theft` | `food` / `wealth` | 1 / 1 |
| `theft` | `reach` / `witnessRadius` / `relationHit` | 4.5 / 2.5 / 3 |
| `theft` | `witnessMood` / `mood` | −3 / 2 |
| `burglary` | `food` / `wealth` | 3 / 2 |
| `burglary` | `searchRadius` / `witnessRadius` / `relationHit` | 16 / 9 / 5 |
| `burglary` | `witnessMood` / `mood` | −4 / 3 |
| `vocation` | careers table | `data/careers.json`: `workNeeded` 3; wood 2, food 2, wealth 2, morale 2, faith 1.5 |
| `befriend` / talk | bond table | `data/relationships.json`: talk 1, befriend 2, friendAt 6, max 20 |

Stock caps, reserves, and the soft caps are the existing values in `data/civs.json` and `data/buildings.json`. No prototype number changed.

## Effects and failure

Actions change real state and push a `chronicle` line plus a recent-memory entry (`remember` in `sim/persona.js`). A failed action pushes a `toast` and leaves the state alone; the `act` command returns the original state object.

- `work`: `<name> takes up today's calling — <role>`.
- `socialize`: `<name> talks with <other>`.
- `build`: `<name> builds a house for the tribe — <tribe>`. Uses `tryGrow` with `opts.cost` from the action table and `opts.ignorePop`, so an action build skips the per-house population gate but keeps the pad search, reserves, 96-house soft cap, and population soft cap.
- `trade`: `<name> trades at the market — <give> for <get> with <tribe>`.
- `steal`: `<name> steals <food> food and <coin> coin from <tribe>`.
- `campaign`: `<name> campaigns for the <body>`, or `<name> takes office in the <body> of <tribe>`.
- `vote`: `<name> votes in the tribe's civic body — <body>`, or `<name> votes in the <body> — <winner> is confirmed in office`.

`performAction` draws only from the `rng` it is handed. `trade` and `steal` each make one `rngNext` pick for the partner or victim; `build` uses the growth pad search rolls. `campaign` and `vote` draw no RNG. Campaign and vote state lives on the institution row (`support`, `campaignerId`, `votes`) and is plain JSON.

The player's `act` adds a chronicle line: `<name> takes up today's calling — <role>` for `work`, and `<name> talks with <other>` for `socialize`. The AI work routine passes an empty event list, so an AI work pick adds no chronicle or history line. AI and player draws and state changes are the same either way, including the calling yield.

Inside the work phase, traits can nudge an AI citizen’s action choice from work toward a quiet `socialize` pick (`trySocialize` in `sim/citizens.js`). That pick also passes an empty event list. It rolls on the seed-and-id hash with the step count, not on an RNG stream, and it succeeds only when someone is within talk reach. The chance comes from the trait weights in `data/citizens.json` and is a `[OWNER DECISION]` placeholder.

Quiet actions (`sleep`, `leisure`) add no chronicle or history line, whoever takes them.

## Consequences of deeds

Every successful possessed deed calls `applyDeed` in `sim/consequences.js`. `build`, `trade`, `steal`, `campaign`, `vote`, `socialize`, and `work` change the citizen's standing by the `reputation.deeds` table in `data/consequences.json`; the altar `offering` in `sim/interact.js` does too. Campaign support gains a standing bonus (`campaignBonusFor`) and a vote casts extra ballots for a respected voter (`voteWeightFor`). A respected or disgraced standing makes the tribe's newest civic body pass a law, and a disgraced seat holder is recalled. AI citizens and gods do not change reputation here. See [Consequences](consequences.md).

## The `act` command

`validateCommand` accepts `{ type: 'act', citizenId, action }` when `citizenId` is finite and `action` is in the table. A non-finite id is `non-finite`; an unknown or missing action is `bad-action`.

While playing, only the possessed citizen can act through this command. Any other target returns unapplied with the toast “Take an action as the citizen you possess”. `work` is also refused for a sky-isle resident, because main-isle work spots are off that isle. A successful action returns a new state with `citizenRng` advanced when the action drew, plus its events. A failed action returns the same state with its toast.

## Page controls

While the player possesses a citizen, the page sends `{ type: 'act', citizenId, action }` for the possessed citizen:

- On a phone, the life bar shows `Work` and `Socialize` as its two basic `.act-btn` buttons. A `More` button opens a small panel with `Build`, `Trade`, `Steal`, `Campaign`, and `Vote`. The panel closes after a pick. Quiet actions (`sleep`, `leisure`) get no button. All of them are hidden in god and watch view, and the sim refuses an action with its toast when it cannot run.
- On desktop, the life bar is phone-only, so keys are the control: `G` work, `R` socialize, `B` build, `T` trade, `X` steal, `C` campaign, `V` vote, `N` vocation, `O` befriend, `Z` theft, and `U` burglary. Outside possession they show the toast "Assume a life to …".
- On a phone the action buttons sit in a second row of the life bar at the right, clear of the walking stick. A collapsed dock hides them with the rest of the dock.

The owner kept `G` and `R` on 31 Dec 2026. The five new letters are `[OWNER DECISION]`; the owner can pick other keys. The five new actions carry `"page": false` in `data/actions.json`, which keeps them in the More panel instead of the basic row.

## What is not here yet

- The AI work, sleep, and leisure phases all go through `performAction` today. `sleep` and `leisure` are quiet catalog actions: no chronicle line and no page control. The work phase can also take a trait-nudged quiet `socialize` pick.
- The AI routine picks `work`, `sleep`, `leisure`, the trait-nudged `socialize`/`befriend` break, a trade through `vocation` for a calling mapped in `data/careers.json`, and `theft` or `burglary` when the tribe's food is low (see below). It does not choose `build`, `trade`, `steal`, `campaign`, or `vote` on its own yet; the player and the shared doorway reach them, and AI citizens work any career they are given through the same `work` action.

### AI citizens and the shared actions

`data/ai-actions.json` holds the `[OWNER DECISION]` placeholder chances for the AI routine. Each check rolls a hash of the world seed, citizen id, salt, and step count (`aiRoll` in `sim/citizens.js`), so no RNG stream moves, and every AI pick passes an empty event list so the chronicle stays quiet.

- **Vocation**: at a work routine choice, an AI citizen with no trade whose calling appears in a career row's `roles` list may take up that trade through `performAction('vocation', ..., { career })` with `vocationChance`. The work action then runs the same career loop and job yield as for the player.
- **Befriend**: when the trait-nudged socialize roll succeeds, `befriendChance` turns the pick into `befriend`; if it does not apply, the pick falls back to `socialize`. Bonds and friendships follow `data/relationships.json` for AI and player alike.
- **Theft and burglary**: when the citizen's tribe food is below `crime.foodBelow` and the citizen has one of `crime.traits`, a work routine choice may try `burglary` (`burglaryChance`) and then `theft` (`theftChance`) through the shared action. Real stock moves, the pair relation takes the hit, and nearby witnesses lose mood and remember it; `applyDeed` still changes reputation only for the possessed citizen. The citizen goes on to the normal work routine after the crime.
- Every AI check is skipped for the possessed citizen (`state === 'player'`). With all placeholder chances at `0`, the AI behaves exactly as before.
- Possession works at every age (owner decision, 31 Dec 2026). A possessed citizen waits for the player, and the camera keeps the close follow orbit (owner decisions, 31 Dec 2026).
- AI work adds no chronicle line (owner decision, 31 Dec 2026).
- The numbers above stay placeholders until the owner sets them.
- See `docs/decisions/0009-owner-decisions-31-dec-2026.md`.
