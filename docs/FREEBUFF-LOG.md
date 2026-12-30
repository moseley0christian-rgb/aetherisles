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
