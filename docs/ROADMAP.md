# Roadmap

Working order for Aether Isles. Status here is the plan, not a promise that later phases have started.

Native ES modules and JSDoc are the approved module standard (`docs/decisions/0003-native-es-modules-and-jsdoc.md`). Headless `node --test` CI belongs to Phase 1. The owner moved that CI up from Phase 4.

**Open order.** Whether Phase 3 runs before or after Phase 5 is an `[OWNER DECISION]` to be made after Phase 0. The other phases stay in the order below. Phase 6 starts only when the owner explicitly calls the engine transition.

Balance numbers that are not already in `baseline-prototype-v0` are `[OWNER DECISION]`. This roadmap does not set any.

## Phase 0 — Orientation, safety net & documentation

**Status:** Complete. Tag `baseline-prototype-v0`, PR #1, PR #2 (`5c2c80b`), and PR #3 (`60c4bc5`) are on `main`. The owner started Phase 1.

**Scope:**

- Baseline tag `baseline-prototype-v0` (`cb003a5`).
- `docs/architecture-audit.md` (PR #1, merged at `0a18bd1`).
- Repo hygiene, `AGENTS.md`, `README.md`, living docs (`docs/HANDOFF.md`, `docs/ROADMAP.md`), and ADRs 0001–0003 (PR #2).
- `docs/feature-inventory.md` covering Lumenwild simulation and visual reference features (PR #3, merged at `60c4bc5`).

**Exit criteria:**

- The baseline tag and the architecture audit are on `main`.
- PR #2 carried the hygiene files, `AGENTS.md`, `README.md`, the living docs, and ADRs 0001–0003. It merged at `5c2c80b`.
- `docs/feature-inventory.md` is on `main` and covers Lumenwild simulation and visual reference features. PR #3 merged at `60c4bc5`.
- No game source, HTML, CSS, or file under `assets/` changed in Phase 0.
- The owner started Phase 1.

## Phase 1 — Simulation/renderer split & headless CI

**Status:** In progress. Stage 1 merged at `e7b69d6` ([PR #5](https://github.com/moseley0christian-rgb/aetherisles/pull/5)): seeded RNG, terrain, clock, command validation, `npm test`, and `.github/workflows/sim.yml`. [PR #7](https://github.com/moseley0christian-rgb/aetherisles/pull/7) moves citizens, powers, blooms, and sky-isle poses into `sim/` and steps the page at `1/60`. It is open for review and not merged. PR #6 is a separate docs note that Stage 1 merged. JSON content tables are still in the JS modules.

**Scope:** Extract the pure simulation into `sim/`. The browser renderer consumes that module, with zero gameplay regressions. Add headless `node --test` tests and GitHub Actions CI that runs those tests on every pull request. That CI was moved up from Phase 4 by owner approval. The staged move is section k of `docs/architecture-audit.md`. Stage 1 is the foundation. Later stages each stay a small pull request.

**Exit criteria:**

- `sim/` has zero Three.js imports and zero DOM access. It does not import `three` or `aura-kit`, and it never touches `document`, `window`, or `canvas`.
- Native ES modules and JSDoc. Seeded RNG only. Fixed timestep (`1/60` second, the step named in the architecture audit). No `Math.random`, `Date.now`, `performance.now`, or `requestAnimationFrame` inside `sim/`.
- The browser renderer reads `sim/` state. Powers, citizens, and the skyport still behave as they do on `baseline-prototype-v0`. The page still loads on GitHub Pages from the repo root, with no build.
- Headless tests run with `node --test`.
- GitHub Actions runs those headless tests on every pull request. The job does not install Three.js and does not fetch unpkg.
- Open rule values that are not already in the prototype are marked `[OWNER DECISION]`.

## Phase 2 — Specs, tests & backlog

**Status:** Not started.

**Scope:**

- One-page system specs under `docs/systems/`. Open balance values are marked `[OWNER DECISION]`.
- Automated world-health headless tests: population, economy, climate, and war stability over long runs.
- A structured GitHub issues backlog.

**Exit criteria:**

- Each specified system has a one-page spec in `docs/systems/`.
- Headless tests run long seeded simulations and check population, economy, climate, and war stability. Thresholds that are not already decided are `[OWNER DECISION]`.
- The backlog is a structured set of GitHub issues drawn from the specs and `docs/feature-inventory.md`.
- The playable page still loads. Phase 1 CI still runs on every pull request.

## Phase 3 — Persistent multiplayer server (max 6 players)

**Status:** Not started. Whether this phase runs before or after Phase 5 is an `[OWNER DECISION]` to be made after Phase 0.

**Scope:** `docs/decisions/0001-prototype-scope-and-6-player-cap.md`. A single Node process. SQLite for local and server persistence, including autosave. A WebSocket server runs the exact same `sim/` module the browser uses. Reconnect, lobby, and world persistence are in scope. No MMO-scale infrastructure: no shards, no matchmaking service, no design for a large concurrent population. The cap is 6 players.

**Exit criteria:**

- At most six players share one running sim. A seventh is refused.
- One Node process hosts the WebSocket server and the SQLite database, with autosave. Database files stay out of git.
- The server imports the same `sim/` the browser uses.
- A player can reconnect, pass through the lobby, and return to the persisted world.
- The single-player page still runs.
- No new balance numbers without `[OWNER DECISION]`.

## Phase 4 — Repo & automation

**Status:** Not started. Headless-test CI already belongs to Phase 1.

**Scope:**

- Repository description and topics.
- A staging / preview deployment workflow.
- SQLite backup and restore tooling.
- CI and branch-protection polish.

**Exit criteria:**

- The GitHub repository description and topics match the project.
- A pull request can be previewed without publishing `main` to the live GitHub Pages site. Merging to `main` still requires owner approval.
- SQLite backups can be taken and restored. Backup files stay in `backups/` and out of git.
- CI and branch protection match `AGENTS.md`: pull requests run the headless tests, and the working path is a branch and a pull request.

## Phase 5 — Feature build-out

**Status:** Not started. Whether this phase runs before or after Phase 3 is an `[OWNER DECISION]` to be made after Phase 0.

**Scope:** Implement prioritized features from `docs/feature-inventory.md`, including simulation logic and visuals cleanly extracted from the Lumenwild reference, in small pull requests that leave the game playable. Extraction follows `docs/decisions/0002-public-repo-guardrails-and-reference-reuse.md`: a clean boundary and owner approval.

**Exit criteria:**

- Each shipped feature is one small pull request, the page still plays, and the feature is listed in the inventory.
- Lumenwild simulation logic and visuals that land here were extracted on a clean boundary with owner approval.
- New balance numbers are `[OWNER DECISION]`.
- Headless tests cover the new rule. Phase 1 CI still passes.
- `docs/HANDOFF.md`, this roadmap, and `docs/decisions/` match the new status.

## Phase 6 — Full engine transition (tentatively UE5)

**Status:** Not started. Last. Starts only when the owner explicitly calls the transition.

**Scope:** Until that call, the browser build remains the systems prototype. The tentative target engine is UE5. The port consumes the same commands and the same serializable state.

**Exit criteria:**

- The owner has explicitly called the transition. Until that call, no engine port is in progress.
- After the call, the UE5 build follows `sim/`’s command list and state, including the six-player cap if Phase 3 has landed.
- The browser prototype stays available until the owner says it is retired.
- Public-repo guardrails still hold (`docs/decisions/0002-public-repo-guardrails-and-reference-reuse.md`).
