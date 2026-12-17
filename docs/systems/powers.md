# God powers

Four powers: Bless, Harvest, Meteor, and Rain. Tables are `POWER_LIST` and `POWERS` in `sim/constants.js`. Resolution is `sim/powers.js`. The player arms with `{type:'arm', power}` and casts with `{type:'cast', power, x, z}`. Arming stores `armedPower` and emits the hint. The page copies `armedPower` into the cast’s `power` field. The sim applies that field. A cast command is legal while nothing is armed.

Faith does not gate a cast. Low food does not gate a cast. The cast checks three things: `phase` is `'playing'`, the point is inside the isle edge (`radiusAt(atan2(z, x)) − 1.2`), and that power’s cooldown is at most `0.02`. A point past the edge toasts “beyond the isle’s edge”. A cooling power toasts that it is gathering strength. Either way the state is unchanged. A successful cast sets the cooldown to the full `cd` immediately, including Meteor, whose damage waits out the delay.

| Power | Label | Cooldown (s) | What the cast writes |
| --- | --- | ---: | --- |
| `bless` | Bless | 4.2 | Mood `+24` on each main-isle citizen within 14. Faith `+8` (cap 100). Progress `+0.26`. |
| `harvest` | Harvest | 5.5 | Food `+38` (cap 120). Faith `+2` (cap 100). Progress `+0.10`. |
| `meteor` | Meteor | 7.0 | Appends a pending impact and increments `meteorCasts`. No faith, food, or progress yet. |
| `rain` | Rain | 9.0 | `rainTime = max(rainTime, 15)`. Faith `+3` (cap 100). Progress `+0.12`. |

Each cast also emits `fx`, `chronicle`, and `toast` events, plus `sound` and `flash` where the prototype played them. Those are view instructions.

The clock ticks cooldowns down only while playing, and it ticks them before commands in the same step. A cast on the step a cooldown reaches `0` can succeed.

## Bless

`applyArea` counts citizens with `skyIsle < 0` whose `x, z` is within 14 of the point, and adds 24 mood, clamped to 5..100. The chronicle includes that count. Citizens standing on a sky isle are skipped, even if their world `x, z` is inside the radius.

## Harvest

Harvest adds a fixed 38 food at whatever point was tapped, provided the point is inside the isle edge. It does not read field meshes, farmer positions, or the 14 field records. The hint text says “tap the fields”. The rule does not. Wiring harvest to the fields would be a new rule and is `[OWNER DECISION]`.

## Meteor

The pending impact stores `x`, `z`, `remaining` = `METEOR_DELAY` (`0.58`), and `radius` = `METEOR_RADIUS` (`6.5`). Each playing step subtracts `dt` from `remaining`. When `remaining` drops to 0 or below, `strikeAt` runs (see [Citizens](citizens.md)), faith decreases by 7 (floor 0), food decreases by 8 (floor 0), `meteorImpacts` increments, and `armedPower` is cleared. An impact with nobody inside the radius still costs the faith and the food. Sky-isle citizens are skipped by the strike.

The view draws the rock from `pendingMeteors`. The sim does not spawn the mesh. `0.58` is the prototype’s flight time, kept so the impact lands on the same beat the rock arrives.

## Rain

`RAIN_DURATION` is 15 seconds of simulation time. A second cast while rain remains extends the timer only if 15 is longer than what is left (`max`). Each playing step after the clock subtracts `dt` from `rainTime`, floored at 0. The clock already sampled `rainTime > 0` at the start of the step, so the step on which rain expires still uses the wet food and faith formulas. Those formulas are in [Resources](resources.md): wet income is `×1.55`, and faith gains an extra `0.12 · dt`.

Rain is a player power. It does not start by itself. A disaster that starts on its own is Phase 5. Which disaster types exist beyond this rain and the player’s meteor is `[OWNER DECISION]`.

## Later

Further god powers, and each new cooldown, cost, and radius, are `[OWNER DECISION]`. Phase 5 adds them as more validated commands that edit state. This page does not name a fifth power.

Speed control is not a power. It is a host choice about how many `1/60` steps to run. See [Simulation](simulation.md).
