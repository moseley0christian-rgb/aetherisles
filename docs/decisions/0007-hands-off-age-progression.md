# 0007. Hands-off age progression

The owner set these choices on 28 Dec 2026. Food, faith, power grants, cooldowns, the birth cap, the 96-house soft cap, trade placeholders, and `DAY_LENGTH` stay as they were. Age `need` values stay the prototype’s.

## Decision

Ages advance with zero player input. Blessings, offerings, shrine wakes, faith, disasters, and hunger only speed or slow that climb. They are not required for the next age. The page’s `addProgress` hook stays as a debug and test aid.

A quiet game goes from Stone to Future in about 30 real minutes, roughly one age per in-game day. `DAY_LENGTH` is 170 seconds, so the hands-off fill time for one age is 170 seconds. Ten crossings put Future near 28 minutes; the open-sky speedup after Bronze pulls that a little earlier, still about half an hour.

## Where the numbers live

`data/ages.json`. The write-up is `docs/systems/resources.md`. The prototype faith coefficients (`0.0075`, `0.0065`), sky-open multiplier (`1.12`), and hunger line (`food < 16` → half rate) are copied into that file and then scaled so the current age’s `need` fills in one day at faith 56.

The prototype’s extra `1 + eraIndex · 0.02` term is gone. It was too weak to offset rising `need`, which is why a quiet world stayed in the early ages for days.
