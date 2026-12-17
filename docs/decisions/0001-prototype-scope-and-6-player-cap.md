# 0001 — Prototype scope and a six-player cap

Date: 2026-12-17

## Context

Aether Isles needs a place to prove rules before anyone builds the real game. The public repository is a browser page: vanilla Three.js, native ES modules, GitHub Pages serving the repo root. The owner also wants a persistent online world, and wants that world kept small enough for personal use.

## Options

1. Design multiplayer infrastructure for a large concurrent population first, and treat the web page as a disposable mock.
2. Keep a vanilla Three.js web prototype as the system testbed, build the real game later in a full engine, and cap persistent online play at a handful of people.
3. Stay single-player forever and drop online play from the plan.

## Decision

Option 2.

The web prototype is where systems are proved. It stays a vanilla Three.js page until the roadmap’s later engine phase. The real game is built after that, in a full engine. Which engine is `[OWNER DECISION]` and is not chosen here.

Persistent online multiplayer is in scope and is capped at 6 players. That cap is for personal use. This project does not take on MMO-scale infrastructure: no shards, no matchmaking layer, no design aimed at a large concurrent population.

The order of the six-player work versus single-player feature build-out is deliberately not decided here. `docs/ROADMAP.md` records it as a choice after Phase 0.
