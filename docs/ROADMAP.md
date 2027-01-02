# Roadmap

Working order for Aether Isles. Status here is the plan, not a promise that later phases have started.

Native ES modules and JSDoc are the approved module standard (`docs/decisions/0003-native-es-modules-and-jsdoc.md`). Headless `node --test` CI belongs to Phase 1. The owner moved that CI up from Phase 4.

**Order.** On issue `#10` the owner chose Phase 5 (new gameplay and visuals, `#16`–`#21`) before Phase 3 (6-player multiplayer, `#13`–`#14`). Phase 1’s leftovers merged in [PR #24](https://github.com/moseley0christian-rgb/aetherisles/pull/24) at `ed09e9e`. Issue `#19` merged in [PR #25](https://github.com/moseley0christian-rgb/aetherisles/pull/25) at `56e71b3`. Issue `#21` merged in [PR #26](https://github.com/moseley0christian-rgb/aetherisles/pull/26) at `89ba848`. Issue `#20` merged in [PR #27](https://github.com/moseley0christian-rgb/aetherisles/pull/27) at `b30dc7b`. Issue `#18` merged in [PR #28](https://github.com/moseley0christian-rgb/aetherisles/pull/28) at `ca17159`. Issue `#17` (logical building) merged in [PR #29](https://github.com/moseley0christian-rgb/aetherisles/pull/29) at `e0bff07`. Issue `#16` merged in [PR #31](https://github.com/moseley0christian-rgb/aetherisles/pull/31) at `ed82f84`. The procedural graphics overhaul merged in [PR #32](https://github.com/moseley0christian-rgb/aetherisles/pull/32) at `840918b`. Hands-off age progression merged in [PR #33](https://github.com/moseley0christian-rgb/aetherisles/pull/33) at `902ed50`. The CC0 art pass merged in [PR #34](https://github.com/moseley0christian-rgb/aetherisles/pull/34) at `ed2763d`, including the later path, river, house, and citizen polish (curved plaza-clear trails, a bright teal phone river, no cloud blob on the far rim). The god-sandbox groundwork merged in [PR #35](https://github.com/moseley0christian-rgb/aetherisles/pull/35) at `8a78f70` (save and load), [PR #36](https://github.com/moseley0christian-rgb/aetherisles/pull/36) at `385a1e6` (citizen personas), [PR #37](https://github.com/moseley0christian-rgb/aetherisles/pull/37) at `db104fd` (daily routines table), [PR #38](https://github.com/moseley0christian-rgb/aetherisles/pull/38) at `fc73e29` (history ledger), [PR #39](https://github.com/moseley0christian-rgb/aetherisles/pull/39) at `cd1c9f0` (action catalog and `act` command), and [PR #40](https://github.com/moseley0christian-rgb/aetherisles/pull/40) at `225fbec` (civic institutions). PRs #41–#44 merged: strict save check (`a64447f`), AI work routine through `performAction` (`44928e3`), HANDOFF and ROADMAP status (`06622f7`), and page controls for `act` (`ec49958`). The owner's answers to the 24 open questions are in `docs/decisions/0009-owner-decisions-31-dec-2026.md`, merged in PR #45 at `0a50162`. PR #51 merged at `20e6c9b` and carried #46–#50 onto `main`: quiet routine actions, citizen life rules, real effects for every citizen action, far sky isles with shrines removed and a Save button, all eleven age subtitle systems, and god task powers. PR #49 can close; its work is already on `main`. The age-landmark art, the far sky-isle disc fix, and the phone god-view joystick sit on the art branch on top of `main` and are not merged. The later god tasks and the Tasks-tab phone layout sit on a follow-up branch on top of that art branch and are not merged. Phase 4 stays not started and is not pulled ahead of Phase 5. Phase 6 starts only when the owner explicitly calls the engine transition.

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

**Status:** Complete. Stage 1 merged at `e7b69d6` ([PR #5](https://github.com/moseley0christian-rgb/aetherisles/pull/5)): seeded RNG, terrain, clock, command validation, `npm test`, and `.github/workflows/sim.yml`. Stage 2 merged at `0e8a569` ([PR #7](https://github.com/moseley0christian-rgb/aetherisles/pull/7)): citizens, powers, blooms, and sky-isle poses live in `sim/`, and the page steps at `1/60`. PR #6 closed without merging. [PR #24](https://github.com/moseley0christian-rgb/aetherisles/pull/24) merged at `ed09e9e`: JSON content tables (audit stage 6, issue `#11`) and the browser smoke check (issue `#12`).

**Scope:** Extract the pure simulation into `sim/`. The browser renderer consumes that module, with zero gameplay regressions. Add headless `node --test` tests and GitHub Actions CI that runs those tests on every pull request. That CI was moved up from Phase 4 by owner approval. The staged move is section k of `docs/architecture-audit.md`. Stage 1 is the foundation. Later stages each stay a small pull request.

**Exit criteria:**

- `sim/` has zero Three.js imports and zero DOM access. It does not import `three` or `aura-kit`, and it never touches `document`, `window`, or `canvas`.
- Native ES modules and JSDoc. Seeded RNG only. Fixed timestep (`1/60` second, the step named in the architecture audit). No `Math.random`, `Date.now`, `performance.now`, or `requestAnimationFrame` inside `sim/`.
- The browser renderer reads `sim/` state. Powers, citizens, and the skyport still behave as they do on `baseline-prototype-v0`. The page still loads on GitHub Pages from the repo root, with no build.
- Headless tests run with `node --test`.
- GitHub Actions runs those headless tests on every pull request. The job does not install Three.js and does not fetch unpkg.
- Open rule values that are not already in the prototype are marked `[OWNER DECISION]`.

## Phase 2 — Specs, tests & backlog

**Status:** Complete. Step 1 merged at `c4f8540` ([PR #8](https://github.com/moseley0christian-rgb/aetherisles/pull/8)): the specs under `docs/systems/` for the systems `sim/` already runs (simulation, world, citizens, powers, resources). Open balance values in those pages are `[OWNER DECISION]`. Step 2 merged at `c93e5c7` ([PR #9](https://github.com/moseley0christian-rgb/aetherisles/pull/9)): headless world-health tests. They check those documented invariants over two simulated minutes and more than one seed. They do not add a stable-band threshold. [PR #23](https://github.com/moseley0christian-rgb/aetherisles/pull/23) merged at `45ca30b`: `spawnTimer` holds at `0` on the birth cap, and a still possessed citizen on a sky isle samples the bobbing surface `y` every step. The backlog is issues `#10`–`#22`. Issue `#10` is closed.

**Scope:**

- One-page system specs under `docs/systems/`. Step 1, the implemented rules, is on `main`. Open balance values are marked `[OWNER DECISION]`.
- Automated world-health headless tests over long seeded runs. Step 2 locks finite state, the documented caps, the birth cap, meteor-only deaths inside the two-minute window, the four powers, bloom respawn, possession and sky release, shrine completion, and replay. Issue `#18` adds the population, stock, and war band used by the three-day runs.
- A structured GitHub issues backlog drawn from the specs and `docs/feature-inventory.md`. Filed as `#10`–`#22`.

**Exit criteria:**

- Each specified system has a one-page spec in `docs/systems/`.
- Headless tests run long seeded simulations and check population, economy, climate, and war stability. Issue `#18` sets the population, stock, and war band. A tighter climate band than the rain timer is still open.
- The backlog is a structured set of GitHub issues drawn from the specs and `docs/feature-inventory.md`.
- The playable page still loads. Phase 1 CI still runs on every pull request.

## Phase 3 — Persistent multiplayer server (max 6 players)

**Status:** Not started. The owner chose Phase 5 first (issue `#10`). This phase is issues `#13` and `#14`, and it runs after `#16`–`#21`.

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

**Status:** Started. Issue `#19` (expanded god powers, WorldBox-style controls, and speed `0` / `1×` / `2×` / `5×`) merged in [PR #25](https://github.com/moseley0christian-rgb/aetherisles/pull/25) at `56e71b3`. Issue `#21` (lush day, soft emerald / teal / warm-gold night, `DAY_LENGTH` still `170`, draw only) merged in [PR #26](https://github.com/moseley0christian-rgb/aetherisles/pull/26) at `89ba848`. Issue `#20` (collapsible chronicle and the phone HUD) merged in [PR #27](https://github.com/moseley0christian-rgb/aetherisles/pull/27) at `b30dc7b`. The log starts collapsed, including on the desktop. Issue `#18` (autonomous civilizations, wars, and disasters) merged in [PR #28](https://github.com/moseley0christian-rgb/aetherisles/pull/28) at `ca17159`. The roster, thresholds, and disaster rates are in `data/civs.json` and `data/disasters.json`. Issue `#17` (logical building) merged in [PR #29](https://github.com/moseley0christian-rgb/aetherisles/pull/29) at `e0bff07`: terrain placement, river bridges, visible roads, five architectural families, and organic growth. The tuning tables are `data/buildings.json` and `data/architecture.json`. Issue `#16` merged in [PR #31](https://github.com/moseley0christian-rgb/aetherisles/pull/31) at `ed82f84`: populated sky isles, boats, airships, and trade routes. Vessel cost, capacity, and sail frequency stay `[OWNER DECISION]` placeholders in `data/trade.json`. The procedural graphics overhaul merged in [PR #32](https://github.com/moseley0christian-rgb/aetherisles/pull/32) at `840918b`. Hands-off age progression merged in [PR #33](https://github.com/moseley0christian-rgb/aetherisles/pull/33) at `902ed50`. The custom-art pass with phone-high quality and a collapsible phone dock merged in [PR #34](https://github.com/moseley0christian-rgb/aetherisles/pull/34) at `ed2763d`. The god-sandbox groundwork merged in PRs #35–#40: save and load (`8a78f70`), citizen personas (`385a1e6`), daily routines table (`db104fd`), history ledger (`fc73e29`), actions and `act` (`cd1c9f0`), and civic institutions (`225fbec`). PRs #41–#44 merged: strict save check (`a64447f`), AI work routine through `performAction` (`44928e3`), status docs (`06622f7`), and page controls for `act` (`ec49958`). The owner answered the 24 open questions on 31 Dec 2026 (`docs/decisions/0009-owner-decisions-31-dec-2026.md`): new rules land in PRs. Follow-up answers on the same day: all eleven age subtitles become real systems in their age, and the god camera moves further (`168` focus clamp dropped). The desktop chronicle still starts closed. The owner chose this phase before Phase 3 (issue `#10`). [PR #24](https://github.com/moseley0christian-rgb/aetherisles/pull/24) merged at `ed09e9e` before this phase began. Open for review: PR #52 (age landmarks, phone god joystick, far sky-isle disc fix), PR #53 (Tasks tab and nine more god tasks, stacked on #52), PR #55 (stacked on #53: saved editable terrain height and the Raise Hill, Lower, and Flatten tasks on a new Land tab; save version `5`), PR #56 (stacked on #55: age landmark polish with room from houses and larger glowing plaza lamps), PR #57 (stacked on #56: Bounty, Restore, Bloom, Wildfire, and Tempest god powers with phone-tab checks; 17 powers total), PR #58 (stacked on #57: citizen story view over the history ledger with actor tags and a Story panel), PR #59 (stacked on #58: main-isle citizens visiting open sky isles and sky residents with work, leisure, and sleep routines; save version `6`), PR #60 (stacked on #59: reputation from possessed deeds, election reactions, and tribe laws with recalls; placeholders in `data/consequences.json`), [PR #61](https://github.com/moseley0christian-rgb/aetherisles/pull/61) (headless bug-hunt fixes and version 1–5 save migration in `sim/save.js`, ADR 0010), and [PR #62](https://github.com/moseley0christian-rgb/aetherisles/pull/62) (god powers grow from 17 to 42 across Miracles, Nature, Wrath, and Land terrain paint with weather, wildlife, and saved surfaces; save version `7`; placeholders in `data/powers.json` and `data/nature.json`), and [PR #63](https://github.com/moseley0christian-rgb/aetherisles/pull/63) (play-mode careers, theft and burglary with witnesses, relationships through shared actions, and actor-tagged standing/law/recall history; placeholders in `data/careers.json`, `data/relationships.json`, `data/actions.json`, and `data/consequences.json`), and [PR #64](https://github.com/moseley0christian-rgb/aetherisles/pull/64) (player deeds as the recorded cause of later wars, peace, alliances, and pacts in the chronicle and tribe stories, and AI citizens using vocation, befriend, theft, and burglary through the shared actions; placeholders in `data/ai-actions.json`, `data/careers.json`, and `data/history.json`).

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
