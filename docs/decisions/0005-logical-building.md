# 0005. Logical building

Issue `#17`. The owner approved these choices for the prototype. The numbers are data, not new baseline constants. Food, faith, cooldowns, the birth cap, and `DAY_LENGTH` stay as they were.

## Decision

Placement reads height, slope, river distance, and clearance from other houses, trees, fields, sites, and bridges. It emits building, bridge, and road records. The same world seed produces the same network. Growth draws on its own generator, `growthRng`.

A bridge exists only where a road changes bank through the river channel. The deck is perpendicular to the flow and the anchors sit on opposite banks. The old single deck and the baseline path ribbons are no longer drawn.

Roads link Reedmark, Goldhollow, Mossveil, and the plaza. A new cluster off that network can add a spur, with a bridge if the spur crosses the channel. Citizens prefer those roads, with a small speed bonus, when they are traveling between districts. Gathering, a short hop, a possessed player, and a militia march can still cross the grass.

The eleven ages share five mesh families: thatch through Bronze, timber and stone for Iron and Classical, stone halls for Medieval and Renaissance, brick and glass for Industrial and Modern, and glowing aether stone for Sky Mastery and Future. The renderer uses the building’s stored tier. Damage, collapse, and tribe banners stay the rules from issue `#18`.

New houses appear because a tribe’s population and stock can afford a legal pad. They do not appear because an age unhides an extra boot-time slot. The seeded 66 plots remain the prototype village, including their `unlockEra` reveal. The soft cap is 96 houses so a phone can keep drawing the isle. The birth cap is unchanged.

## Where the numbers live

`data/buildings.json` and `data/architecture.json`. The table is `docs/systems/building.md`. Changing a clearance, a bonus, a cost, or a family is an edit to those files, not a change to a prototype constant.
