# Freebuff log

Work done in Freebuff sessions. Newest entries go at the bottom. Each entry names the date, the PR, what changed, and what comes next.

## 2026-12-30 — PR [#38](https://github.com/moseley0christian-rgb/aetherisles/pull/38) — World history ledger

- Added `data/history.json` and `sim/history.js`: `recordHistory` copies chronicle, era, birth, and milestone events into `state.history` as plain rows, capped at `capacity`.
- `state.js` boots the ledger; `step.js` records at the end of `stepSim` and on the paused host path.
- Chronicle events flagged `toast` stay out of the ledger, and the paused host path no longer changes the state passed in.
- Added `test/sim/history.test.js` and the "World history ledger" section in `docs/systems/simulation.md`.
- Tests: 94 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: a data-driven citizen action catalog and an `act` command for the possessed citizen.
