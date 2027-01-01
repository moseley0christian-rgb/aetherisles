# Aether Isles

Aether Isles is a living-world god simulator in the browser. People walk, eat, and climb named ages on a small isle. You watch them, step into a life, and — once the Bronze Age opens the clouds — ride a skyway to four floating isles.

This repository is the prototype where those rules are proved. The real game is built later, in a full engine. The playable page is source files served as-is: native ES modules, [Three.js](https://github.com/mrdoob/three.js) r186 from a CDN import map, and no build step.

**Play it:** [https://moseley0christian-rgb.github.io/aetherisles/](https://moseley0christian-rgb.github.io/aetherisles/)

## Controls

Press **Awaken the World**, or Enter / Space, on the intro. Sound starts after that.

| Action | Keyboard | Also |
| --- | --- | --- |
| Pan the isle, or walk while you possess someone | WASD or arrow keys | On-screen stick in god view and while possessing; gamepad left stick (axes 0 and 1) |
| Orbit the camera | Drag | Two-finger twist |
| Zoom | Mouse wheel | Pinch |
| Pan with two fingers | | Two-finger drag in god view |
| Watch the next citizen | Tab or Q | Touch **Next**; gamepad button 4 |
| Assume that life, or release it | E | Touch **Assume**; gamepad button 0 |
| Gather, offer, talk, ride the skyway | F | Touch **Gather**; gamepad button 1. You must be possessing someone. |
| Arm Bless, Harvest, Meteor, or Rain | 1 2 3 4 | Click the power, or the touch button of the same name. Tap the isle to cast. Press the same control again to put the power away. |

Click a citizen to watch them. Click the ground to move the god's gaze. Right-click puts an armed power away, or returns you to the whole-isle view.

On a coarse pointer, a device with no hover, or a window under 700px wide, the page shows the on-screen stick and buttons. Under 640px the desktop power bar and the on-screen legend are hidden; the touch buttons cover the same actions.

## Run it locally

ES modules do not load from `file://`. From the repository root:

```sh
python3 -m http.server 8080
```

Open `http://localhost:8080/`.

Headless simulation tests:

```sh
npm test
```

That runs `node --test test/sim/*.test.js`. It does not install Three.js and it does not boot the page.

The browser smoke check serves this directory and opens the page in headless Chrome:

```sh
npm run test:browser
```

It needs Chrome (`google-chrome` on `PATH`, or `CHROME_PATH`). It clicks **Awaken the World**, drives a short god-camera, watch, possess, and power sequence, then uses the page's AuraSlice hooks to reach Bronze and the first sky isle. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Repository layout

| Path | What it is |
| --- | --- |
| `index.html` | Page shell, HUD, and the import map. |
| `src/main.js` | Boot, age and resource clock, player commands, camera, HUD. |
| `src/world.js` | Isle, landmarks, blooms, sky isles, and the Three.js scene. |
| `src/citizens.js` | Citizen records and the meshes that draw them. |
| `src/fx.js` | Particles, weather, and camera shake. |
| `src/style.css` | HUD, intro, and the narrow-screen layout. |
| `shim/` | Local stand-in for input, the frame loop, and audio loading. |
| `sim/` | Pure rules: seeded generator, terrain, clock, commands. No Three.js and no DOM. |
| `data/` | Ages, powers, names, callings, sites, and sky-isle definitions. JSON, no build. |
| `test/sim/` | Headless `node --test` checks for `sim/`. |
| `test/browser/` | Headless Chrome smoke check. `npm run test:browser`. |
| `assets/` | Binary images and music. Leave these alone unless an owner-approved change needs a new file. |
| `docs/` | Audit, feature inventory, roadmap, handoff, and decisions. |

`sim/` holds the rules, including citizens, powers, blooms, and sky-isle poses. `src/` draws that state. The page steps the simulation at a fixed `1/60` second.

## Docs

- [docs/ROADMAP.md](docs/ROADMAP.md) — phases and exit criteria
- [docs/HANDOFF.md](docs/HANDOFF.md) — current state and what is next
- [docs/architecture-audit.md](docs/architecture-audit.md) — read-only audit of `baseline-prototype-v0`
- [docs/feature-inventory.md](docs/feature-inventory.md) — what the prototype implements, and the features to build
