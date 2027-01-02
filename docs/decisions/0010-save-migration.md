# 0010. Migrate older saves instead of rejecting them

Date: 2027-01-02

## Context

Save version `6` (`sim/save.js`) used to reject every older envelope with `unsupported save version <n>`. The owner's 31 Dec 2026 answers (`0009-owner-decisions-31-dec-2026.md`) said old saves stay rejected. The owner's 2 Jan 2027 work order asks for a save migration instead when it is straightforward. The saved state is plain JSON and each version only added arrays, counters, or optional fields, so upgrading an old save is a small data edit with no new rules.

## Decision

`loadState(text)` accepts every envelope version from `1` through `SAVE_VERSION` (currently `7`). When the version is older than `SAVE_VERSION`, `migrateSaveState(state, version)` upgrades a deep copy to the current shape before the strict shape check runs:

- Version `1` to `2`: drop the removed shrine fields (`skyShrines`, `skyShrineCount`, `pilgrimDone`); fill missing power cooldowns with `0`; add `starveTimer: 0`, `history: []`, `nextHistorySeq: 1`, `institutions: []`, and an empty `tech` object; give each citizen the persona fields (`prepareCitizen`).
- Version `2` to `3`: add empty `tasks`, `canals`, and `mines`, and `nextTaskId: 1`.
- Version `3` to `4`: add empty `plantedForests`, `clearedLand`, `wells`, `farms`, `docks`, `temples`, and `walls`.
- Version `4` to `5`: add `terrainEdits: []`.
- Version `5` to `6`: add `skyVisitWave: 0`.
- Version `6` to `7` (added with the power scale slice, PR #62): add `weather: { kind: '', time: 0 }`, `wildlife: []`, `nextWildlifeId: 1`, and `wildlifeRng` derived from `seed`.

The migration fills only fields that did not exist yet. A required field that the version already had (for example `citizens`, or `tasks` in a version `3` save) still fails validation with `save state is invalid: ...`. Unknown versions (`0`, `SAVE_VERSION + 1`, or a non-integer) still throw `unsupported save version <value>`. The envelope `format` and JSON checks are unchanged. `SAVE_VERSION` stayed `6` in PR #61 because that migration added no new fields; PR #62 added `weather` and `wildlife`, so `SAVE_VERSION` is `7` and version `6` saves migrate through the new step.

## Consequences

Saves written before the current shape resume on the current build. `docs/systems/simulation.md`, `trade.md`, `tasks.md`, and `HANDOFF.md` now describe migration instead of rejection. The rule in ADR 0009 that old saves stay rejected is replaced by this record.
