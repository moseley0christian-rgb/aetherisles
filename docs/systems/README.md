# System specs

Phase 2, step 1, merged at `c4f8540` ([PR #8](https://github.com/moseley0christian-rgb/aetherisles/pull/8)). These pages describe the rules `sim/` runs on `main` after Stage 2 (merge `0e8a569`, [PR #7](https://github.com/moseley0christian-rgb/aetherisles/pull/7)). They record the prototype observations that moved into `sim/`. They do not retune them, and they do not turn a label into a system.

A number that is not already in that code is `[OWNER DECISION]`. `docs/feature-inventory.md` holds the longer list of open decisions for later phases. `docs/architecture-audit.md` is the picture of tag `baseline-prototype-v0`, before the move. Where a spec and the current `sim/` modules disagree, the modules win.

The page is still the renderer. It reads this state and draws it. `sim/` does not import `three` or `aura-kit`, and it does not touch `document`, `window`, or `canvas`.

| Spec | Covers |
| --- | --- |
| [Simulation](simulation.md) | Fixed step, clock host, commands, JSON state, determinism |
| [World](world.md) | Terrain, river, sites, buildings, sky isles, shrines |
| [Citizens](citizens.md) | Roster, callings, daily walk, possession, birth, death |
| [Powers](powers.md) | Twelve god powers, brush radius, Faith cost |
| [Resources](resources.md) | Food, faith, mood, ages, spirit blooms |

Phase 2 step 2 merged at `c93e5c7` ([PR #9](https://github.com/moseley0christian-rgb/aetherisles/pull/9)). It adds the world-health runs in `test/sim/`. Each run is two simulated minutes. They check the invariants in these specs: finite state, the documented caps, the birth cap, meteor-only deaths, the four powers, bloom respawn, possession and release (including release on a sky isle), shrine completion, and replay of the same seed and command stream. That pull request does not retune `sim/`.

Two edge cases those runs recorded are rules on `main`, merged in [PR #23](https://github.com/moseley0christian-rgb/aetherisles/pull/23) at `45ca30b`. `spawnTimer` holds at `0` while the roster is on the current birth cap. A possessed citizen with `skyIsle >= 0` samples the bobbing surface `y` every step, including while standing still. [Citizens](citizens.md), [World](world.md), and [Simulation](simulation.md) describe both. No other balance number changes.

Phase 2's backlog is issues `#10`–`#22`. A stable band for population, economy, climate, or war is still `[OWNER DECISION]`. The tests use the caps already in `sim/`. There is no army and no battle, so war has no threshold to lock.

Ages, powers, names, callings, sites, and sky-isle definitions now load from `data/`. [Simulation](simulation.md) records that move. The numbers are unchanged.

Phase 3 (six-player server, `#13`–`#14`) and the rest of Phase 5 (`#16`–`#18`) stay ahead. Issue `#19` merged in [PR #25](https://github.com/moseley0christian-rgb/aetherisles/pull/25) at `56e71b3`: twelve god powers, brush sizes `S`/`M`/`L`, and speed `0`/`1`/`2`/`5`. Issue `#21` merged in [PR #26](https://github.com/moseley0christian-rgb/aetherisles/pull/26) at `89ba848`. It does not change those rules. It is the Enchanted Forest look in the renderer. The owner kept `DAY_LENGTH` at 170. [World](world.md) records what the view draws from `tod`. Issue `#20`, open as [PR #27](https://github.com/moseley0christian-rgb/aetherisles/pull/27), is the chronicle and the phone HUD in `src/` and `shim/kit.js`. The page stores the latest 50 chronicle lines. Collapsing that log does not edit state. [Simulation](simulation.md) records the boundary. The owner decided on `#10` that Phase 5 runs before Phase 3 (`docs/ROADMAP.md`). [PR #24](https://github.com/moseley0christian-rgb/aetherisles/pull/24) merged at `ed09e9e`.
