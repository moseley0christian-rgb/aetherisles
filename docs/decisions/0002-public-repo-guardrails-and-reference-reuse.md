# 0002 — Public repo guardrails and reference reuse

Date: 2026-12-17

## Context

This repository is public, and GitHub Pages publishes `main`. Anything committed can be fetched by anyone and can go live on the next merge. The owner also has a separate prototype, outside this repository, with features and visuals that may be worth using here later.

## Options

1. Commit whatever is useful from the other prototype, including notes, paths, and local configuration, and sort it out in public.
2. Treat this repo as public from the first commit: no secrets, no saves, no private details. Reuse from the other prototype only when a feature or a visual can be specified and extracted on its own, with a clean boundary and the owner’s approval.
3. Forbid any reuse, so the other prototype can never inform this one.

## Decision

Option 2.

Public boundaries:

- No secrets, tokens, credentials, or production configuration.
- No saves, `.env` files, or local databases. `saves/`, `backups/`, and `.env*` are gitignored.
- No private paths and no private details from any other project. Do not name or quote that material in this repo.

Reuse:

A feature or a visual from the separate prototype may be specified and extracted into Aether Isles only when it has a clean boundary (it can live here without dragging private data, private paths, or unrelated systems with it) and the owner has approved that extraction. Specifying it in docs is allowed under those same two conditions. Copying it in “just for now” is not.

Binary files under `assets/` are not a place to drop reused art without that approval. `docs/decisions/` records the approval when it happens.
