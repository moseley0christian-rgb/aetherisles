# Roadmap

Working order for Aether Isles. Status here is the plan, not a promise that later phases have started.

Native ES modules and JSDoc are the approved module standard through Phase 1 (`docs/decisions/0003-native-es-modules-and-jsdoc.md`). Headless-test CI is part of Phase 1, and it is not added before a `sim/` test exists.

**Open order.** After Phase 0, the owner chooses whether Phase 3 (6-player multiplayer) or Phase 5 (feature build-out) comes first. The names and exit criteria below stay either way. Phases 1 and 2 still finish before either of those. Phase 6 stays last.

`docs/feature-inventory.md` is planned as PR #3. That pull request is docs only, and it is part of finishing Phase 0. The inventory is the input to Phase 5. Phase 1 is the extraction already described in the architecture audit. It starts when the owner approves it, after PR #3.

Balance numbers that are not already in `baseline-prototype-v0` are `[OWNER DECISION]`. This roadmap does not set any.

## Phase 0 — Docs and repo hygiene

**Status:** In progress. PR #1 merged (`docs/architecture-audit.md` at `0a18bd1`). PR #2 is open for review (this roadmap, the handoff, `AGENTS.md`, `README.md`, `.gitignore`, and the three decisions). PR #3 has not started.

**Exit criteria:**

- The architecture audit is on `main` and describes tag `baseline-prototype-v0` (`cb003a5`).
- `AGENTS.md`, `README.md`, `.gitignore`, `docs/HANDOFF.md`, `docs/ROADMAP.md`, and `docs/decisions/0001` through `0003` are on a pull request against `main`.
- `docs/feature-inventory.md` exists (PR #3) and separates implemented rules from labels, using the audit.
- The owner has approved starting Phase 1.
- No game source, HTML, CSS, or file under `assets/` changed in Phase 0.

## Phase 1 — Simulation boundary and headless tests

**Status:** Not started. Blocked on the Phase 0 exit, including owner approval.

**Scope:** Section k of `docs/architecture-audit.md`. Add `sim/` beside the current page. Move pure terrain, then frozen layout data, then a serializable state object, then validated commands, then citizens, economy, and sky pose, then JSON content. Record browser goldens at a fixed `dt` of `1/60` second before the first move. Keep `index.html` playable after every stage.

Headless-test CI is in this phase. Add `.github/workflows/sim.yml` when `test/sim/*.test.js` exists. The job runs `node --test`. It does not install Three.js and does not fetch unpkg.

**Exit criteria:**

- `sim/` imports neither `three` nor `aura-kit`, and it never touches `document`, `window`, or `canvas`.
- One seeded generator. No `Math.random`, `Date.now`, `performance.now`, or `requestAnimationFrame` inside `sim/`.
- The rules step at `1/60` second. The renderer may still use the frame clock to draw.
- Content tables named in the audit live in JSON. State is JSON-serializable. Player input is a validated command.
- Node tests cover terrain hashes, layout fixtures, same-seed stability, the no-input and possess/gather goldens, command rejection, and a state round-trip.
- CI runs those tests.
- The live page still loads on GitHub Pages from the repo root, with no build, and the current powers, citizens, and skyport still work.
- Open rule values that are not already in the prototype are marked `[OWNER DECISION]`.

## Phase 2 — The page only draws

**Status:** Not started.

**Scope:** Finish the split the extraction aims at. `src/main.js` accumulates frame time, steps `sim/` zero or more times at `1/60`, then draws the camera, world, citizens, effects, and HUD. `src/world.js` and `src/citizens.js` remain as the view. Sky pose is data on the sim state, copied onto meshes after the step. Meteor impact is sim time, and the view plays the rock when the sim says the impact happened.

**Exit criteria:**

- A Node step matches the browser goldens, including the skyport script.
- No rule write remains in the view. The view reads state.
- Keys, taps, and `performance.now` stay in the view and produce a command or produce nothing.
- GitHub Pages still serves source files. The controls in `README.md` still match the page.
- `assets/` is unchanged.

## Phase 3 — Six-player persistent multiplayer

**Status:** Not started. Whether this phase runs before or after Phase 5 is an owner decision after Phase 0.

**Scope:** `docs/decisions/0001-prototype-scope-and-6-player-cap.md`. Persistent online play for personal use, capped at 6 players. One authoritative simulation. Each player submits the same validated commands the single-player page uses. No MMO-scale infrastructure: no shard layer, no matchmaking service, no design for a large concurrent population.

Hosting, accounts, and the transport are `[OWNER DECISION]` before implementation starts. This roadmap does not pick them.

**Exit criteria:**

- At most six players share one running sim. A seventh is refused.
- The world persists between sessions for that group.
- Commands are validated before they touch state. Two runs with the same seed and the same command list match.
- The single-player page still runs.
- No new balance numbers without `[OWNER DECISION]`.

## Phase 4 — Local persistence

**Status:** Not started. This phase sits between multiplayer and feature build-out in the numbering; it does not decide which of those two comes first. A save is useful to either.

**Scope:** Save and load the JSON-serializable sim state on the player’s machine. Files stay in `saves/` (gitignored). No secrets in the payload. The format of anything beyond the sim state object is `[OWNER DECISION]`.

**Exit criteria:**

- A save round-trips through `JSON.parse` / `JSON.stringify`, then one further step matches a step from the unsaved state.
- Nothing under `saves/`, `backups/`, or `.env*` is committed.
- The page still plays without a save file present.

## Phase 5 — Feature build-out

**Status:** Not started. Whether this phase runs before or after Phase 3 is an owner decision after Phase 0. The work itself comes from `docs/feature-inventory.md` (PR #3), not from this roadmap.

**Scope:** Implement inventory items one at a time on top of `sim/`. Each item has a test and leaves the game playable. Labels the audit already called out — ageing, callings as an economy, armies, coin, technology objects, sky-isle citizens — stay labels until the inventory and the owner promote them.

**Exit criteria:**

- Every shipped feature is listed in the inventory with its rule source, and any new number is an owner decision rather than a guess.
- Node tests cover the new rule. The previous goldens still pass, or the inventory records an intentional golden update.
- The page still loads. `assets/` changes only when the owner approves a new binary.
- `docs/HANDOFF.md`, this roadmap, and `docs/decisions/` match the new status.

## Phase 6 — Full engine

**Status:** Not started. Last.

**Scope:** `docs/decisions/0001-prototype-scope-and-6-player-cap.md`. The web prototype exists to prove systems. The real game is a later port into a full engine. Which engine is `[OWNER DECISION]`. The port consumes the same commands and the same serializable state. It does not start while Phases 1–5 are still how the rules are being discovered.

**Exit criteria:**

- The owner has named the engine and said the prototype rules are ready to move.
- The engine build follows the sim’s command list and state, including the six-player cap if Phase 3 has landed.
- The web prototype stays available until the owner says it is retired.
- Public-repo guardrails still hold for anything copied out of another prototype (`docs/decisions/0002-public-repo-guardrails-and-reference-reuse.md`).
