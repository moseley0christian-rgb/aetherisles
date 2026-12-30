# Freebuff log

Work done in Freebuff sessions. Newest entries go at the bottom. Each entry names the date, the PR, what changed, and what comes next.

## 2026-12-30 — PR [#40](https://github.com/moseley0christian-rgb/aetherisles/pull/40) — Civic institutions

- Added `data/institutions.json` and `sim/institutions.js`: each tribe founds one civic body per age once the world reaches that age and the tribe has members. Foundings live on `state.institutions` with the earliest living member as holder and a chronicle line. No RNG is drawn and no stock, morale, or war value is read or changed.
- `sim/state.js` boots `institutions`; `sim/step.js` runs the step after civilizations and before disasters.
- Added `test/sim/institutions.test.js`, `docs/systems/institutions.md`, the systems index row, and the step-order entry in `docs/systems/simulation.md`.
- Tests: 93 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: save validation for the fields added after PR #35 (`history`, `nextHistorySeq`, `institutions`), then route AI routines through `performAction` and give institutions owner-set effects.
