# 0008 — Custom art, phone quality, and a collapsible dock

Date: 2026-12-29

## Context

The owner rejected the procedural graphics pass. On an iPhone it barely looked different, and phones booted the low tier, which stripped shadows, foliage, particles, and bloom. The owner allowed custom models and textures in `assets/`, asked for modern iPhones to run at full quality, and asked for the phone control panel to collapse.

## Decision

The renderer loads GLB models and WebP textures. The owner rejected the first code-generated set. The models now come from CC0 packs by Quaternius, Kenney, and Kay Lousberg, and the ground, rock, wood, thatch, and brick maps come from Poly Haven. A later polish keeps the jungle palms, broadleaf trees, ferns, and glow mushrooms, and mixes in Stylized Nature grass, flowers, bushes, and softer trees under one stylized material. Houses and bridges come from the Medieval Village kit. Citizens are the KayKit Rogue, without weapons. `tools/art/export_cc0.py`, `tools/art/export_polish.py`, and `tools/art/import_cc0_textures.py` record the conversion. If a file fails, the existing procedural meshes stay. Daylight fog stays light so the isle reads clearly. Visual trails are smoothed splines that stop outside the plaza mosaic. The drawn river follows a visual meander of the sim polyline and reads as teal water on the high tier. `sim/` and the balance tables stay unchanged.

`src/quality.js` boots modern phones, including iPhones, at high. Only weak devices get medium or low. The HUD has an Auto / Low / Medium / High Graphics setting.

On a phone the bottom control panel collapses to a handle, and that choice is stored in `localStorage`.

## Consequences

`assets/CREDITS.md` lists every asset. The page still uses native ES modules and no build. GitHub Pages serves the new files from the repository root.
