# Freebuff log

Work done in Freebuff sessions. Newest entries go at the bottom. Each entry names the date, the PR, what changed, and what comes next.

## 2026-12-30 — PR [#36](https://github.com/moseley0christian-rgb/aetherisles/pull/36) — Citizen persona

- Added `data/citizens.json` and `sim/persona.js`: traits, needs (`food`, `shelter`, `safety`), family links, and a capped recent-memory list. All rolls use a seed/id hash, so no RNG stream moved.
- Wired persona attach at boot, family links for births and sky-isle founders, and memory entries on talk and birth.
- Added `test/sim/persona.test.js` and the "Persona" section in `docs/systems/citizens.md`.
- Tests: 94 pass, 0 fail. Baseline was 88 pass, 0 fail.
- Next: move the daily routine schedule and wait times into `data/routines.json`, then a bounded history ledger.
