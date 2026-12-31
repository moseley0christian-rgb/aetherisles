# Freebuff log

Work done in Freebuff sessions. Newest entries go at the bottom. Each entry names the date, the PR, what changed, and what comes next.

## 2026-12-30 — PR [#35](https://github.com/moseley0christian-rgb/aetherisles/pull/35) — Save and load

- Added `sim/save.js`: `saveState(state)` and `loadState(text)` with a `format` / `version` envelope and a shape check. A reloaded state resumes the same seeded stream.
- Added `test/sim/save.test.js`: round-trip equality, same future after reload (including a birth), bad-save rejection, no shared objects.
- The shape check covers `skyShrineCount` and the boolean shrine flags, and checks `history` / `nextHistorySeq` when a save carries them.
- Documented it in `docs/systems/simulation.md`.
- Tests: 91 pass, 0 fail. Baseline before the change was 88 pass, 0 fail.
- Next: citizen persona fields (traits, needs, family links, recent memory) from `data/`, then data-driven daily routines.

## 2026-12-30 — PR [#36](https://github.com/moseley0christian-rgb/aetherisles/pull/36) — Citizen persona

- Added `data/citizens.json` and `sim/persona.js`: traits, needs (`food`, `shelter`, `safety`), family links, and a capped recent-memory list. All rolls use a seed/id hash, so no RNG stream moved.
- Wired persona attach at boot, family links for births and sky-isle founders, and memory entries on talk and birth.
- Added `test/sim/persona.test.js` and the "Persona" section in `docs/systems/citizens.md`.
- Tests: 94 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: move the daily routine schedule and wait times into `data/routines.json`, then a bounded history ledger.

## 2026-12-30 — PR [#37](https://github.com/moseley0christian-rgb/aetherisles/pull/37) — Data-driven daily routines

- Moved the schedule thresholds, wait ranges, sleep speed scale, and sleep copy from `sim/citizens.js` into `data/routines.json`, read through `sim/routines.js`.
- Values are the prototype's; an 1800-step quiet and active state hash matches before and after.
- Added `test/sim/routines.test.js` and a note in `docs/systems/citizens.md`.
- Tests: 92 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: a bounded world history ledger in state, built from sim events.

## 2026-12-30 — PR [#38](https://github.com/moseley0christian-rgb/aetherisles/pull/38) — World history ledger

- Added `data/history.json` and `sim/history.js`: `recordHistory` copies chronicle, era, birth, and milestone events into `state.history` as plain rows, capped at `capacity`.
- `state.js` boots the ledger; `step.js` records at the end of `stepSim` and on the paused host path.
- Chronicle events flagged `toast` stay out of the ledger, and the paused host path no longer changes the state passed in.
- Added `test/sim/history.test.js` and the "World history ledger" section in `docs/systems/simulation.md`.
- Tests: 94 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: a data-driven citizen action catalog and an `act` command for the possessed citizen.

## 2026-12-30 — PR [#39](https://github.com/moseley0christian-rgb/aetherisles/pull/39) — Citizen actions and the `act` command

- Added `data/actions.json` and `sim/actions.js`: `work` and `socialize` run today; `build`, `trade`, `steal`, `campaign`, and `vote` are planned and return `not-ready`.
- Added the `act` command for the possessed citizen, with `bad-action` / `non-finite` validation and toasts for refused actions.
- Added `sendToWork` in `sim/citizens.js` so the action layer and AI share the work-spot picker.
- Added `test/sim/actions.test.js`, `docs/systems/actions.md`, the Actions row in `docs/systems/README.md`, and the command row in `docs/systems/simulation.md`.
- Tests: 96 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: route AI routines through `performAction`, add a HUD control for actions, and let the systems behind the planned actions land one at a time with owner-set numbers.

## 2026-12-30 — PR [#40](https://github.com/moseley0christian-rgb/aetherisles/pull/40) — Civic institutions

- Added `data/institutions.json` and `sim/institutions.js`: each tribe founds one civic body per age once the world reaches that age and the tribe has members. Foundings live on `state.institutions` with the earliest living member as holder and a chronicle line. No RNG is drawn and no stock, morale, or war value is read or changed.
- `sim/state.js` boots `institutions`; `sim/step.js` runs the step after civilizations and before disasters.
- Added `test/sim/institutions.test.js`, `docs/systems/institutions.md`, the systems index row, and the step-order entry in `docs/systems/simulation.md`.
- Tests: 93 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: save validation for the fields added after PR #35 (`history`, `nextHistorySeq`, `institutions`), then route AI routines through `performAction` and give institutions owner-set effects.

## 2026-12-31 — PR [#44](https://github.com/moseley0christian-rgb/aetherisles/pull/44) — Page controls for citizen actions

- `src/main.js`: while the player possesses a citizen, the phone life bar gets one button per ready action in `data/actions.json` (`Work`, `Socialize`). Each button queues `{ type: 'act', citizenId, action }` for the possessed citizen, so it uses the same `act` command and the same toasts as the sim.
- `src/main.js`: desktop keys `G` (`work`) and `R` (`socialize`) queue the same `act` command. Pressed outside possession they show the toast `Assume a life to …`. The keys live in `ACTION_KEYS`; the ready list comes from the data table.
- `src/style.css`: the action buttons show only in possession. On a phone the life bar wraps to a second row at the right and stays clear of the walking stick.
- `index.html`: the desktop legend names `G` work and `R` socialize while assumed.
- `test/browser/smoke.mjs`: checks `G` work on desktop (`takes up today's calling` line), and that phone possession shows both action buttons on screen and clear of the stick, hidden in god view.
- `docs/systems/actions.md`: new "Page controls" section; the "no page button" note is gone.
- Tests: no sim file changed. Full suite `node --test test/sim/*.test.js`: 120 pass, 0 fail. The browser smoke check runs in CI only (`npm run test:browser`).
- Next: owner-set rules for the planned actions and framework effects. Update `docs/HANDOFF.md` and `docs/ROADMAP.md` after the open PRs #41–#43 merge.
