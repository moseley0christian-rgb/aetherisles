# Resources, ages, and spirit blooms

Four numbers carry the economy, plus one carried count. Food and faith are global. Mood is per citizen, and the HUD labels it Spirit. Progress fills the current age. Spirit blooms are world objects a possessed citizen can pick up and offer. None of these is coin, and none of them is a per-citizen stock.

Caps and boot values are prototype observations from `sim/constants.js` and `sim/clock.js`.

| Resource | Boot | Cap | Floor |
| --- | ---: | ---: | ---: |
| Food | 68 | 120 | 0 |
| Faith | 54 | 100 | 0 |
| Progress | 0.08 | the current age `need`; Future also caps at 24 | 0, and age crossings subtract `need` |
| Carried blooms | 0 | `CARRY_MAX` = 12 | 0 |
| Mood | `64 + draw·22` at birth | 100 | 5 on a jump; each AI step then clamps to 15..100 |

## Food and faith each playing step

Population is the roster length at the start of the step, before this step’s birth. `raining` is `rainTime > 0` at the start of the step.

```
income  = (pop·0.044 + 0.55 + eraIndex·0.11) · (1 + (skyOpen ? 0.06 : 0)) · (raining ? 1.55 : 1)
consume = pop·0.05
food    = clamp(food + (income − consume)·dt, 0, 120)

faith   = clamp(faith + (56 − faith)·0.012·dt + (raining ? 0.12·dt : 0), 0, 100)
```

Faith eases toward 56. Rain adds a flat `0.12·dt` on top of that ease. Food can fall when consumption beats income. While `food < 16`, age progress from the clock runs at half rate. While `food <= 18`, births do not run (`food > 18` is the birth line). Nobody dies while food is above 0. At food 0 (an empty granary) slow starvation runs: one main-isle citizen dies per `starvation.secondsPerDeath` (placeholder 30 s) that a step begins empty; see [Citizens](citizens.md). Calling yields from `data/callings.json` also add to food and faith on each work action (placeholders).

After the clock, `stepTechnology` adds the yields of the unlocked age systems: food and faith from `data/technologies.json`, then the same clamp. Those yields are small `[OWNER DECISION]` placeholders; see [Technology](technology.md). The prototype formulas above stay as written.

Instant edits, all clamped to the caps above:

| Cause | Food | Faith | Progress |
| --- | ---: | ---: | ---: |
| Bless | — | +8 | +0.26 |
| Harvest | +38 | +2 | +0.10 |
| Rain cast | — | +3 | +0.12 |
| Meteor impact | −8 | −7 | — |
| Offering one bloom | — | +8 | +0.50 |

The clock’s own progress, while the age is not Future. Tuning lives in `data/ages.json`. At faith 56, food at least 16, and the sky closed, the current age’s `need` fills in `targetSecondsPerAge` (170 seconds, one in-game day). Faith, an open sky, and low food only scale that rate. God powers and offerings still add the instant grants in the table above.

```
nominal = need / targetSecondsPerAge
faithMul = (faithBase + (faith/100)·faithGain) / (faithBase + (referenceFaith/100)·faithGain)
rate = nominal · faithMul · (skyOpen ? skyOpenMultiplier : 1) · (food < foodLow ? foodLowMultiplier : 1)
progress += rate · dt
```

| Key | Value | Role |
| --- | ---: | --- |
| `targetSecondsPerAge` | 170 | Hands-off fill time for one age. Owner pace, 28 Dec 2026. |
| `faithBase` | 0.0075 | Prototype faith floor. Copied, then scaled. |
| `faithGain` | 0.0065 | Prototype faith slope. Copied, then scaled. |
| `referenceFaith` | 56 | Faith the clock eases toward. At this faith the hands-off day holds. |
| `skyOpenMultiplier` | 1.12 | Prototype sky-open speedup. |
| `foodLow` | 16 | Prototype hunger line. |
| `foodLowMultiplier` | 0.5 | Prototype hunger slowdown. |

The prototype clock used the same faith, sky, and food factors, plus a weak `1 + eraIndex·0.02` term, and it did not scale by `need`. Later ages ask for more fill (`5.2` then up to `19.6`), so a quiet world spent several days in each age and needed about 143 minutes to reach Future. That is why sky isles and airships stayed hidden unless the player jumped ages. The `need` values themselves are unchanged.

On Future, the clock adds the raw `dt` instead, capped at 24. `gainProgress` (powers, offerings) uses the same age-crossing loop on every age, including Future, so a large grant on Future still only fills to 24 and emits no further age.

## Ages

Eleven ages. `need` is the progress fill that completes the age. Subtitles are the strings the HUD shows. Since the owner decision of 31 Dec 2026 (`docs/decisions/0009-owner-decisions-31-dec-2026.md`), every subtitle is a real system from its age index on. The rules live in `sim/technology.js`, the table is `data/technologies.json`, and [Technology](technology.md) lists each age system with its `[OWNER DECISION]` placeholder numbers.

| Index | Name | Need | Subtitle |
| ---: | --- | ---: | --- |
| 0 | Stone | 5.2 | Fire, shelter & foraging |
| 1 | Neolithic | 6.4 | Farming & the first village |
| 2 | Bronze | 7.8 | Metalwork & the sky opens |
| 3 | Iron | 9.2 | Roads, coin & larger armies |
| 4 | Classical | 10.6 | Philosophy & great wonders |
| 5 | Medieval | 12.0 | Castles & cathedral spires |
| 6 | Renaissance | 13.6 | Science & navigation |
| 7 | Industrial | 15.4 | Steam, steel & smokestacks |
| 8 | Sky Mastery | 17.4 | Lift crystals & sky galleons |
| 9 | Modern | 19.6 | Electricity & flight |
| 10 | Future | 24.0 | Arcologies & living stars |

When progress reaches `need` and the age is not Future, the leftover carries into the next age, the three milestone flags reset, and an `era` event fires. The event that first reaches index 2 or later sets `skyOpen`. One grant can cross more than one age. The same step then runs `onEra` for each crossed age, in order. See [Citizens](citizens.md) and [World](world.md).

Milestone events fire at 25%, 50%, and 75% of the current `need`. They are chronicle lines for the view. They do not change food, faith, or the roster.

Faith gates a cast when that power’s `faithCost` is above 0. The baseline four cost 0, so they are not gated. The sky still opens from the age index alone. Faith does not gate building. Gating anything else on faith is `[OWNER DECISION]`.

## Mood

Each AI step drifts needs, then eases mood toward a need-aware target from `sim/life.js` plus the age mood bonus, then clamps into 15..100. The target is the prototype 66 when all three needs (`food`, `shelter`, `safety`) sit at or above `lowLine` (placeholder 30); each need below the line lowers the target, down to `66 − moodPenalty` (`28`) when all three are empty. The Stone hearth bonus (3), Modern electricity (3), and Future living stars (4) add to that target. Needs drift each step; see [Citizens](citizens.md). A value sitting at 5 becomes 15 on the next AI step, because the clamp is applied after the small ease:

```
target = min(100, needTarget + techMoodBonus)
mood   = clamp(mood + (target − mood)·0.015·dt, 15, 100)
```

A possessed citizen skips AI, so a jump can leave them between 5 and 15 until release. Jumps themselves clamp to 5..100:

| Cause | Mood |
| --- | --- |
| Bless, per citizen inside the brush (14 at `M`) | +24 |
| Inspire, inside the brush (16 at `M`) | +28 |
| Calm, inside the brush (22 at `M`) | +18 |
| Lightning witness, between the smite radius and the outer radius | +14 |
| Quake, each citizen thrown | −14 |
| Blight, inside the brush (14 at `M`) | −20 |
| Meteor, main-isle non-player inside `2.6 · radius` and outside the kill radius | −28 |
| Talk, the other citizen / the possessed citizen | +15 / +8 |
| Gather a bloom | +5 |
| Offer a bloom | +12 |

Every calling’s work adds its yield from `data/callings.json`: mood for Herbalists, Healers, and Storytellers; faith for Priests, Mystics, Scribes, Scholars, Skywatchers, Astronomers, Scientists, and Starwrights; food, tribe stock, or tribe morale for the rest. Priests do not generate mood directly. The Spirit bar is this field. Spirit blooms are the pickups below, not the bar.

## Spirit blooms

Boot copies the layout’s blooms onto the state. Seed `90210` yields 14, each `active` with timer `0`. The placer’s ceiling is 18. Those boot positions do not move. New Life may append more blooms, up to 28, at a seeded point near the cast. The world-health run does not cast New Life, so its bloom set stays the boot list.

A possessed citizen on the main isle, closer than `3.1` to an active bloom, gathers it: `active` becomes false, the timer becomes `34 + draw·14` seconds (one draw from the citizen generator), carried increases by 1 up to 12, and that citizen’s mood increases by 5. At 12 carried, the bloom is still spent and the timer still starts. Carried stays 12.

While playing, an inactive bloom counts the timer down by `dt`. At `0` it becomes active again and the timer clears. The intro does not respawn blooms.

Within `3.8` of the altar (`−10.2, −3.6`): if carried is at least 1, one bloom is offered (faith +8, mood +12, progress +0.50). If carried is 0, the altar reports that it is waiting and the state is unchanged.

Talk is the fallback on the main isle when no bloom, altar, or skyport is in range: the nearest other citizen on the same isle, at a distance strictly under `3.6`, gets the mood jump above. Sky-isle interact looks for the skyway pad (distance `<= 4.2`) instead of blooms. There are no sky shrines (owner decision, 31 Dec 2026). The altar test is distance `<= 3.8`. The skyport test is distance `<= 5.2`. An interact that only reports — not possessing, an empty altar, a sleeping skyport, nothing in reach — emits chronicle and toast events and returns the same state object.

There is no inventory beyond the carried count, and no purse. Trade that moves goods or coin is Phase 5. Cargo types, whether trade uses coin, and ship capacity are `[OWNER DECISION]`. The prototype has neither coin nor goods.

## What these numbers are not

Global food stays `0..120` and faith stays `0..100`. Those caps are unchanged. Issue `#18` adds a separate stock pile on each civilization and a world-health band in `data/civs.json` `health`: population at least 8 (and at least 40% of the boot roster), at most two wars, and stock inside `0..80`. The three-day runs in `test/sim/societies.test.js` lock that band. This page still does not retune the global food or faith formulas.

Climate in the sim is the rain timer and the time-of-day scalar. Lighting, fog, and night glow read `tod` in the view. They do not write food, faith, population, age, or progress. For issue `#21` the owner chose the Enchanted Forest palette (emerald, teal, and warm gold) and kept `DAY_LENGTH` at 170. The sun path is still the view’s existing elevation curve of `tod`. `sim/` keeps the scalar.
