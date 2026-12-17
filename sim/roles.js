/**
 * Citizen names, callings, and leisure sentences. The tables live in `data/`
 * and load with a JSON module import. A calling is a walk target and a sentence.
 */
import names from '../data/names.json' with { type: 'json' };
import roles from '../data/roles.json' with { type: 'json' };

/** Names copied from the prototype. Index follows citizen id, not a new table. */
export const NAMES = names;

/** Role lists per age. Prototype observation. */
export const ROLE_SETS = roles.sets;

/**
 * Walk copy for each calling. `spot` picks a work-spot list. Tint hex stays data for the view.
 * @type {Readonly<Record<string, { spot: string, go: string, at: string, tint: string }>>}
 */
export const ROLE_INFO = roles.info;

export const LEISURE_GO = roles.leisure.go;
export const LEISURE_AT = roles.leisure.at;

/** Palette sizes copied from the view meshes. They only pick an index. */
export const BODY_COLOR_COUNT = 8;
export const SKIN_COLOR_COUNT = 6;
export const CLOAK_COLOR_COUNT = 7;
export const GLOW_COLOR_COUNT = 5;
