/**
 * Versioned JSON save and load for the full simulation state.
 * The sim never reads the wall clock or storage, so this module is plain
 * data in and plain data out. The browser or a server decides where the
 * string lives. A loaded state resumes the same seeded stream.
 */
import { BRUSH_LIST, POWER_LIST, SPEED_LIST } from './constants.js';
import { prepareCitizen } from './persona.js';

/** Envelope marker on every save string. */
export const SAVE_FORMAT = 'aetherisles-save';

/** Envelope version. Bump when a save shape change needs a migration. Version 2 removed the sky shrines. Version 3 added god tasks. Version 4 added the later god-task works. Version 5 added saved terrain edits. Version 6 added the sky-visit wave marker. Version 7 added weather and wildlife. Older versions 1..6 are upgraded by `migrateSaveState`. */
export const SAVE_VERSION = 7;

/** Oldest save version that still loads through migration. */
export const OLDEST_SAVE_VERSION = 1;

const FINITE_KEYS = [
  'seed',
  'worldSeed',
  'elapsed',
  'eraIndex',
  'progress',
  'faith',
  'food',
  'carried',
  'tod',
  'day',
  'speed',
  'meteorCasts',
  'meteorImpacts',
  'rainTime',
  'starveTimer',
  'skyBlend',
  'spawnTimer',
  'nextCitizenId',
  'nextHistorySeq',
  'citizenRng',
  'selectedId',
  'possessedId',
  'societyRng',
  'civTimer',
  'disasterTimer',
  'nextSquadId',
  'nextDisasterId',
  'quakeShake',
  'bootPopulation',
  'growthTimer',
  'growthRng',
  'nextStructureId',
  'nextVesselId',
  'tradeRng',
  'sailTimer',
  'skyVisitWave',
  'coloniesFounded',
  'tradeVoyages',
  'nextTaskId',
  'nextWildlifeId',
  'wildlifeRng',
];

const ARRAY_KEYS = [
  'citizens',
  'blooms',
  'pendingMeteors',
  'history',
  'civs',
  'relations',
  'institutions',
  'structures',
  'squads',
  'disasters',
  'roads',
  'bridges',
  'grownBuildings',
  'vessels',
  'tradeRoutes',
  'tasks',
  'canals',
  'mines',
  'plantedForests',
  'clearedLand',
  'wells',
  'farms',
  'docks',
  'temples',
  'walls',
  'terrainEdits',
  'wildlife',
  'eraMilestones',
  'skyIslesOpen',
  'skyIsleBlend',
];

const PHASES = ['intro', 'playing'];
const MODES = ['god', 'watch', 'possess'];
const TECH_STOCK_KEYS = ['ideas', 'science', 'steel', 'crystals', 'energy'];

/**
 * Check the fields a saved state must carry. Returns a short reason, or
 * `null` when the state looks loadable. This is a shape check, not a
 * balance check.
 * @param {unknown} state
 * @returns {string|null}
 */
export function validateSaveState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return 'state must be an object';
  const row = /** @type {Record<string, any>} */ (state);
  for (const key of FINITE_KEYS) {
    if (typeof row[key] !== 'number' || !Number.isFinite(row[key])) return key + ' must be a finite number';
  }
  for (const key of ARRAY_KEYS) {
    if (!Array.isArray(row[key])) return key + ' must be an array';
  }
  if (!PHASES.includes(row.phase)) return 'phase must be intro or playing';
  if (!MODES.includes(row.mode)) return 'mode must be god, watch, or possess';
  if (!SPEED_LIST.includes(row.speed)) return 'speed must be one of ' + SPEED_LIST.join(', ');
  if (!BRUSH_LIST.includes(row.brush)) return 'brush must be one of ' + BRUSH_LIST.join(', ');
  if (row.armedPower !== null && !POWER_LIST.includes(row.armedPower)) return 'armedPower must be null or a known power';
  if (!row.tech || typeof row.tech !== 'object' || Array.isArray(row.tech)) return 'tech must be an object';
  for (const key of TECH_STOCK_KEYS) {
    if (typeof row.tech[key] !== 'number' || !Number.isFinite(row.tech[key])) return 'tech.' + key + ' must be a finite number';
  }
  if (!Array.isArray(row.tech.wonders)) return 'tech.wonders must be an array';
  if (typeof row.skyOpen !== 'boolean') return 'skyOpen must be a boolean';
  if (!row.weather || typeof row.weather !== 'object' || Array.isArray(row.weather)) return 'weather must be an object';
  if (typeof row.weather.kind !== 'string') return 'weather.kind must be a string';
  if (typeof row.weather.time !== 'number' || !Number.isFinite(row.weather.time)) return 'weather.time must be a finite number';
  if (!row.cooldowns || typeof row.cooldowns !== 'object' || Array.isArray(row.cooldowns)) return 'cooldowns must be an object';
  for (const name of POWER_LIST) {
    const cd = row.cooldowns[name];
    if (typeof cd !== 'number' || !Number.isFinite(cd)) return 'cooldowns.' + name + ' must be a finite number';
  }
  return null;
}

/**
 * Copy a field onto an older save when its version did not have it yet.
 * @param {Record<string, any>} state
 * @param {string} key
 * @param {unknown} value
 */
function fillMissing(state, key, value) {
  if (key in state && state[key] !== undefined) return;
  state[key] = typeof value === 'function' ? value() : value;
}

/**
 * Upgrade an older saved state in place to the current shape. Missing fields
 * are filled with the defaults a fresh world uses, removed fields are dropped,
 * and version 1 citizens get the persona fields added later. Validation still
 * runs on the result, so a broken old save is rejected.
 * @param {Record<string, any>} state deep copy of the saved state
 * @param {number} version envelope version already checked as 1..SAVE_VERSION-1
 * @returns {Record<string, any>}
 */
export function migrateSaveState(state, version) {
  if (version < 2) {
    // Version 2 removed the four sky shrines and added the history ledger,
    // institutions, age technologies, and the starvation timer.
    delete state.skyShrines;
    delete state.skyShrineCount;
    delete state.pilgrimDone;
    if (state.cooldowns && typeof state.cooldowns === 'object' && !Array.isArray(state.cooldowns)) {
      for (const name of POWER_LIST) {
        const cd = state.cooldowns[name];
        if (typeof cd !== 'number' || !Number.isFinite(cd)) state.cooldowns[name] = 0;
      }
    }
    fillMissing(state, 'starveTimer', 0);
    fillMissing(state, 'history', () => []);
    fillMissing(state, 'nextHistorySeq', 1);
    fillMissing(state, 'institutions', () => []);
    fillMissing(state, 'tech', () => ({ ideas: 0, science: 0, steel: 0, crystals: 0, energy: 0, wonders: [] }));
    if (Array.isArray(state.citizens)) {
      for (const c of state.citizens) {
        if (c && typeof c === 'object' && !Array.isArray(c)) prepareCitizen(state, c);
      }
    }
  }
  if (version < 3) {
    // Version 3 added god task state.
    fillMissing(state, 'tasks', () => []);
    fillMissing(state, 'nextTaskId', 1);
    fillMissing(state, 'canals', () => []);
    fillMissing(state, 'mines', () => []);
  }
  if (version < 4) {
    // Version 4 added the later god-task works.
    for (const key of ['plantedForests', 'clearedLand', 'wells', 'farms', 'docks', 'temples', 'walls']) {
      fillMissing(state, key, () => []);
    }
  }
  if (version < 5) {
    // Version 5 added saved terrain edits.
    fillMissing(state, 'terrainEdits', () => []);
  }
  if (version < 6) {
    // Version 6 added the sky-visit wave marker.
    fillMissing(state, 'skyVisitWave', 0);
  }
  if (version < 7) {
    // Version 7 added weather and wildlife.
    fillMissing(state, 'weather', () => ({ kind: '', time: 0 }));
    fillMissing(state, 'wildlife', () => []);
    fillMissing(state, 'nextWildlifeId', 1);
    fillMissing(state, 'wildlifeRng', () => ((Number(state.seed) || 0) + 7919) | 0);
  }
  return state;
}

/**
 * Serialize the full world state to a versioned JSON string.
 * @param {import('./state.js').SimState} state
 * @returns {string}
 */
export function saveState(state) {
  const reason = validateSaveState(state);
  if (reason) throw new Error('state cannot be saved: ' + reason);
  return JSON.stringify({ format: SAVE_FORMAT, version: SAVE_VERSION, state });
}

/**
 * Parse and check a save string, then return a fresh copy of the state.
 * Throws with a plain message when the text is not a valid save of this version.
 * @param {string} text
 * @returns {import('./state.js').SimState}
 */
export function loadState(text) {
  if (typeof text !== 'string') throw new Error('save must be a JSON string');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('save is not valid JSON');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('save has no envelope');
  if (/** @type {Record<string, unknown>} */ (data).format !== SAVE_FORMAT) throw new Error('save format is not ' + SAVE_FORMAT);
  const version = /** @type {Record<string, unknown>} */ (data).version;
  const supported = typeof version === 'number' && Number.isInteger(version) && version >= OLDEST_SAVE_VERSION && version <= SAVE_VERSION;
  if (!supported) throw new Error('unsupported save version ' + String(version));
  let state = /** @type {Record<string, unknown>} */ (data).state;
  if (version < SAVE_VERSION) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('save state is invalid: state must be an object');
    const migrated = migrateSaveState(/** @type {Record<string, any>} */ (JSON.parse(JSON.stringify(state))), version);
    state = migrated;
  }
  const reason = validateSaveState(state);
  if (reason) throw new Error('save state is invalid: ' + reason);
  return /** @type {import('./state.js').SimState} */ (JSON.parse(JSON.stringify(state)));
}
