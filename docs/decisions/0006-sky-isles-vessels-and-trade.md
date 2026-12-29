# 0006. Sky isles, vessels, and trade

Issue `#16`. The owner set these choices on 28 Dec 2026. Food, faith, cooldowns, the birth cap, the 96-house soft cap, and `DAY_LENGTH` stay as they were.

## Decision

The four named sky isles and the skyport stay. The four shrines stay beside the new settlements.

Ashen Court and Stormreach leave the main-isle coast and settle Verdant Reach and Mistveil Crag, each with population 12. Emberdrift and Halo Arch start empty and are colonized by surface tribes via airship.

Isles open one at a time: Bronze, Iron, Classical, Medieval. Boats unlock at Neolithic. Airships unlock at Iron and are the only way onto a sky isle, so the Bronze isle is unreachable for one age.

Trade carries food, wood, stone, and coin, settled from each civ's wealth stock. Routes form between reachable civs. The main isle and the sky isles are about 1.5 times wider. The god-camera clamp widens in the same proportion.

Boat and airship build cost, cargo capacity, sail frequency, and the colony founding numbers stay `[OWNER DECISION]` placeholders in `data/trade.json` until playtesting.

## Where the numbers live

`data/trade.json`, `data/islands.json`, and `data/civs.json`. The write-up is `docs/systems/trade.md`.
