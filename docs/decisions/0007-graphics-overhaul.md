# 0007 — Graphics overhaul stays in the renderer

Date: 2026-12-29

## Context

The owner asked for one larger visual pass: denser jungle, night flora, water, lighting, buildings, citizens, sky-isle undersides, and the boats and airships from issue `#16`. The phone has to stay playable. Another change may still be editing age pacing in `sim/`.

## Decision

The pass is renderer-only. `sim/` and the balance tables stay as they are. Visuals are generated in code. `assets/` is not a drop target. `DAY_LENGTH` stays `170`.

Quality is automatic. `src/quality.js` chooses `low`, `medium`, or `high` and scales pixel ratio, shadows, foliage, particles, mist, and bloom. Bloom runs only on the high tier.

## Consequences

The page still loads with native ES modules and no build. Headless sim tests do not boot Three.js. The browser smoke check still has to pass, including the phone HUD.
