/** Names copied from the prototype. Index follows citizen id, not a new table. */
export const NAMES = [
  'Neyra', 'Teylan', 'Kiri', 'Aon', 'Maren', 'Solen', 'Iyra', 'Varek', 'Nala', 'Orin', 'Saph', 'Ryn',
  'Eloa', 'Tavi', 'Zeya', 'Kael', 'Nyra', 'Vey', 'Liora', 'Tam', 'Sira', 'Oren', 'Phaedra', 'Miko',
  'Yara', 'Dax', 'Elowen', 'Fenn', 'Galia', 'Hako', 'Irisa', 'Jaro', 'Kena', 'Lumo', 'Mira', 'Nox',
  'Ovia', 'Pell', 'Quen', 'Rhea', 'Sora', 'Talin', 'Ura', 'Vesper', 'Wren', 'Xio', 'Yven', 'Zira',
  'Aelith', 'Bram', 'Cael', 'Deya', 'Eir', 'Fio', 'Gwyn', 'Hale', 'Ivo', 'Juna', 'Kestrel', 'Lyra',
  'Mael', 'Nim', 'Orla', 'Pax', 'Quill', 'Rune', 'Sable', 'Thorne', 'Ulla', 'Vale', 'Wyn', 'Xan',
  'Ysolde', 'Zephyr', 'Adan', 'Briar', 'Cyra', 'Dorian', 'Esen', 'Faelan', 'Gia', 'Hesper', 'Ilio', 'Jade',
  'Kaelen', 'Lark', 'Miro', 'Nessa', 'Oriel', 'Perrin', 'Rina', 'Soren', 'Talia', 'Ulric', 'Vanya', 'Willa',
];

/** Role lists per age. Prototype observation. A calling is a walk target and a sentence. */
export const ROLE_SETS = [
  ['Forager', 'Forager', 'Hunter', 'Woodcutter', 'Herbalist', 'Healer', 'Storyteller', 'Mystic'],
  ['Farmer', 'Forager', 'Fisher', 'Woodcutter', 'Builder', 'Herder', 'Potter', 'Weaver', 'Healer', 'Storyteller'],
  ['Farmer', 'Builder', 'Fisher', 'Miner', 'Smith', 'Priest', 'Weaver', 'Trader', 'Mason', 'Scholar', 'Skywatcher'],
  ['Farmer', 'Miner', 'Smith', 'Builder', 'Mason', 'Soldier', 'Trader', 'Scribe', 'Fisher', 'Carpenter', 'Navigator'],
  ['Farmer', 'Mason', 'Architect', 'Scholar', 'Priest', 'Artisan', 'Sailor', 'Healer', 'Storyteller', 'Engineer', 'Dockhand'],
  ['Farmer', 'Smith', 'Soldier', 'Mason', 'Carpenter', 'Priest', 'Trader', 'Baker', 'Weaver', 'Scholar', 'Herder'],
  ['Scholar', 'Painter', 'Architect', 'Navigator', 'Merchant', 'Engineer', 'Astronomer', 'Artisan', 'Trader', 'Sailor', 'Baker', 'Herbalist'],
  ['Engineer', 'Smith', 'Miner', 'Artisan', 'Porter', 'Merchant', 'Navigator', 'Scholar', 'Soldier', 'Builder', 'Liftwright', 'Scientist'],
  ['Skyrider', 'Liftwright', 'Starwright', 'Skyfarmer', 'Engineer', 'Artisan', 'Navigator', 'Scholar', 'Builder', 'Soldier', 'Porter', 'Merchant'],
  ['Scientist', 'Engineer', 'Skyfarmer', 'Skyrider', 'Scholar', 'Artisan', 'Architect', 'Navigator', 'Healer', 'Painter', 'Astronomer', 'Merchant'],
  ['Starwright', 'Skyrider', 'Engineer', 'Scientist', 'Architect', 'Artisan', 'Scholar', 'Skyfarmer', 'Liftwright', 'Healer', 'Mystic', 'Painter'],
];

/**
 * Walk copy for each calling. `spot` picks a work-spot list. Tint hex stays data for the view.
 * @type {Readonly<Record<string, { spot: string, go: string, at: string, tint: string }>>}
 */
export const ROLE_INFO = {
  Forager: { spot: 'forest', go: 'Wandering into the green', at: 'Gathering spirit blooms', tint: '#5cc46a' },
  Hunter: { spot: 'forest', go: 'Tracking game through the ferns', at: 'Hunting at the forest edge', tint: '#8a7a4a' },
  Woodcutter: { spot: 'forest', go: 'Seeking fallen boughs', at: 'Gathering skywood', tint: '#9a6a3a' },
  Herbalist: { spot: 'forest', go: 'Searching the undergrowth for herbs', at: 'Sorting leaves and roots', tint: '#4fb37f' },
  Farmer: { spot: 'fields', go: 'Heading to the terraces', at: 'Tending the crops', tint: '#c9b24a' },
  Herder: { spot: 'fields', go: 'Walking the grazing meadows', at: 'Tending the herds', tint: '#a6a25c' },
  Fisher: { spot: 'water', go: 'Walking down to the river', at: 'Fishing the Riverwake', tint: '#3f8fc4' },
  Builder: { spot: 'build', go: 'Carrying timber to a new home', at: 'Shaping a dwelling', tint: '#c28a54' },
  Mason: { spot: 'build', go: 'Hauling cut stone across the isle', at: 'Laying stone walls', tint: '#9aa3a8' },
  Carpenter: { spot: 'build', go: 'Shouldering planks and tools', at: 'Framing beams and roofs', tint: '#b07a48' },
  Architect: { spot: 'build', go: 'Surveying the next district', at: 'Drawing plans in the dust', tint: '#d0a24e' },
  Priest: { spot: 'altar', go: 'Walking to the World Tree', at: 'Listening to the leaves', tint: '#e0d28a' },
  Healer: { spot: 'altar', go: 'Following the lantern path', at: 'Tending the weary', tint: '#7fe0b0' },
  Mystic: { spot: 'altar', go: 'Drawn to the altar glow', at: 'Reading signs in the roots', tint: '#b08ae0' },
  Weaver: { spot: 'plaza', go: 'Walking to the plaza', at: 'Weaving leaf-cloth', tint: '#d08ab0' },
  Scribe: { spot: 'plaza', go: 'Carrying scrolls to the plaza', at: 'Recording the deeds of the age', tint: '#a8cfe8' },
  Scholar: { spot: 'plaza', go: 'Carrying scrolls to the plaza', at: 'Studying the old stones', tint: '#8fb8e8' },
  Storyteller: { spot: 'plaza', go: 'Looking for listeners', at: 'Telling tales of the sky', tint: '#d8a8e8' },
  Painter: { spot: 'plaza', go: 'Setting up an easel', at: 'Painting the floating isles', tint: '#ff9ad0' },
  Potter: { spot: 'workshop', go: 'Heading to the kilns', at: 'Shaping clay at the wheel', tint: '#c47a5a' },
  Artisan: { spot: 'workshop', go: 'Heading to the workshop', at: 'Crafting by the forge', tint: '#ffb35a' },
  Smith: { spot: 'workshop', go: 'Carrying ore to the workshop', at: 'Hammering at the anvil', tint: '#ff9a4a' },
  Engineer: { spot: 'workshop', go: 'Hauling gears and plans', at: 'Tinkering with engines', tint: '#ffd06a' },
  Liftwright: { spot: 'mine', go: 'Descending to the crystal seam', at: 'Cutting lift crystals', tint: '#6fe8ff' },
  Miner: { spot: 'mine', go: 'Heading to the Crystal Mine', at: 'Breaking glowing ore', tint: '#7a9aa8' },
  Trader: { spot: 'market', go: 'Walking to the Lantern Market', at: 'Calling out wares', tint: '#ffcf6a' },
  Merchant: { spot: 'market', go: 'Leading a caravan to market', at: 'Counting coin and cloth', tint: '#ffb84a' },
  Baker: { spot: 'market', go: 'Carrying fresh loaves', at: 'Selling warm bread', tint: '#e8c488' },
  Porter: { spot: 'market', go: 'Hauling goods to the stalls', at: 'Stacking baskets and crates', tint: '#c99a6a' },
  Astronomer: { spot: 'lookout', go: 'Climbing to the Stargazer Lookout', at: 'Charting the heavens', tint: '#9fb0ff' },
  Skywatcher: { spot: 'lookout', go: 'Climbing toward the lookout', at: 'Watching the floating isles', tint: '#8fd8ff' },
  Scientist: { spot: 'lookout', go: 'Carrying instruments uphill', at: 'Measuring the sky', tint: '#7ff0d8' },
  Navigator: { spot: 'harbor', go: 'Walking down to the harbor', at: 'Plotting courses by the docks', tint: '#5ab8e8' },
  Sailor: { spot: 'harbor', go: 'Heading to the docked skiff', at: 'Mending sails and ropes', tint: '#4a90c0' },
  Dockhand: { spot: 'harbor', go: 'Hauling cargo to the harbor', at: 'Loading and unloading boats', tint: '#a08a6a' },
  Soldier: { spot: 'rim', go: 'Patrolling the island rim', at: 'Standing watch on the edge', tint: '#c05050' },
  Skyfarmer: { spot: 'skyport', go: 'Walking up to the Skyport', at: 'Tending sky-crops by the pad', tint: '#6fd8b0' },
  Skyrider: { spot: 'skyport', go: 'Climbing toward the Skyport', at: 'Watching the floating isles', tint: '#6fe0ff' },
  Starwright: { spot: 'skyport', go: 'Seeking a clear view of the sky', at: 'Charting the heavens', tint: '#b8a4ff' },
};

export const LEISURE_GO = ['Wandering to the lantern market', 'Strolling toward the plaza', 'Drifting toward the lantern lights'];
export const LEISURE_AT = ['Trading stories beneath the lanterns', 'Sharing news with neighbours', 'Listening to the storytellers'];

/** Palette sizes copied from the view meshes. They only pick an index. */
export const BODY_COLOR_COUNT = 8;
export const SKIN_COLOR_COUNT = 6;
export const CLOAK_COLOR_COUNT = 7;
export const GLOW_COLOR_COUNT = 5;
