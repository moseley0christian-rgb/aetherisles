# Citizen actions

`data/actions.json` lists what any citizen can do. `sim/actions.js` is the shared doorway: `canAct` checks a citizen for an action, and `performAction` applies it. The AI and a future player are meant to go through the same doorway. Today the possessed citizen reaches it through the `{type:'act', citizenId, action}` command.

## Actions in `data/actions.json`

| Id | Label | Ready | Effect or dependency |
| --- | --- | --- | --- |
| `work` | Work | Yes | `sendToWork`: sends the citizen to the work spot for their calling, using the same picker as the AI. Sets `routine`, `tx`, `tz`, `going`, `at`, and `status`. Draws one number from the `citizenRng` stream. A possessed citizen does not walk by itself, so the player still steers with `move`. |
| `socialize` | Socialize | Yes | `talk`: uses the existing talk rule when another citizen on the same isle is strictly under `3.6` away. Both moods move by the existing values. |
| `build` | Build | No | Waits on construction labour and building sites. |
| `trade` | Trade | No | Waits on market prices and stockpiles. |
| `steal` | Steal | No | Waits on crime and punishment. |
| `campaign` | Campaign | No | Waits on elections and offices. |
| `vote` | Vote | No | Waits on elections and offices. |

Planned actions set no numbers. `canAct` returns `not-ready`, and the command returns unapplied with a toast that names the missing system.

## The `act` command

`validateCommand` accepts `{ type: 'act', citizenId, action }` when `citizenId` is finite and `action` is in the table. A non-finite id is `non-finite`; an unknown or missing action is `bad-action`.

While playing, only the possessed citizen can act through this command. Any other target returns unapplied with the toast “Take an action as the citizen you possess”. `work` is also refused for a sky-isle resident, because main-isle work spots are off that isle. A successful `work` or `socialize` returns a new state and a chronicle event. A failed `socialize` (no one in reach) returns the same state with a toast.

## Page controls

While the player possesses a citizen, the page sends `{ type: 'act', citizenId, action }` for the possessed citizen:

- On a phone, the life bar shows one button for each ready action in `data/actions.json` (`Work`, `Socialize`). The buttons are hidden in god and watch view, and the sim refuses an action with its toast when it cannot run.
- On desktop, `G` takes `work` and `R` takes `socialize`. The life bar is phone-only, so these keys are the desktop control. Outside possession they show the toast "Assume a life to work" or "Assume a life to socialize".
- On a phone the action buttons sit in a second row of the life bar at the right, clear of the walking stick. A collapsed dock hides them with the rest of the dock.

The key choice (`G` and `R`) is `[OWNER DECISION]`; the owner can pick other keys.

## What is not here yet

- The AI still runs its own walk and routine code. Routing AI routines through `performAction` is the next step.
- Possession and release already work at every age. Gating the handover to the final age, or adding first-person play, is `[OWNER DECISION]`.
- The effects for `build`, `trade`, `steal`, `campaign`, and `vote` need their systems (building sites, prices, crime, elections) and owner-set numbers first.
