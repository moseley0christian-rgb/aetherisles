# System specs

Phase 2, step 1. These pages describe the rules `sim/` runs on `main` after Stage 2 (merge `0e8a569`, [PR #7](https://github.com/moseley0christian-rgb/aetherisles/pull/7)). They record the prototype observations that moved into `sim/`. They do not retune them, and they do not turn a label into a system.

A number that is not already in that code is `[OWNER DECISION]`. `docs/feature-inventory.md` holds the longer list of open decisions for later phases. `docs/architecture-audit.md` is the picture of tag `baseline-prototype-v0`, before the move. Where a spec and the current `sim/` modules disagree, the modules win.

The page is still the renderer. It reads this state and draws it. `sim/` does not import `three` or `aura-kit`, and it does not touch `document`, `window`, or `canvas`.

| Spec | Covers |
| --- | --- |
| [Simulation](simulation.md) | Fixed step, clock host, commands, JSON state, determinism |
| [World](world.md) | Terrain, river, sites, buildings, sky isles, shrines |
| [Citizens](citizens.md) | Roster, callings, daily walk, possession, birth, death |
| [Powers](powers.md) | Bless, Harvest, Meteor, Rain |
| [Resources](resources.md) | Food, faith, mood, ages, spirit blooms |

Still open in Phase 2, and not specified here:

- Long-run world-health tests for population, economy, climate, and war. Thresholds that are not already in the prototype are `[OWNER DECISION]`.
- The GitHub issues backlog drawn from these specs and `docs/feature-inventory.md`.

Phase 3 (six-player server) and Phase 5 (feature build-out) are named in each spec only as the boundary of today’s rules. Which of those two phases runs first is an `[OWNER DECISION]` (`docs/ROADMAP.md`).
