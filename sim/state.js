import {
  CITIZEN_SEED,
  INITIAL_CARRIED,
  INITIAL_DAY,
  INITIAL_ERA_INDEX,
  INITIAL_FAITH,
  INITIAL_FOOD,
  INITIAL_PROGRESS,
  INITIAL_TOD,
  WORLD_SEED,
} from './constants.js';

/**
 * JSON-serializable rules state for Stage 1.
 * Citizen positions, blooms, and sky-isle poses are not in this object yet.
 * @typedef {Object} SimState
 * @property {number} seed Citizen generator seed recorded on the state. The clock does not draw from it.
 * @property {number} worldSeed World generator seed recorded on the state.
 * @property {'intro'|'playing'} phase
 * @property {number} elapsed
 * @property {number} eraIndex
 * @property {number} progress
 * @property {number} faith
 * @property {number} food
 * @property {number} carried
 * @property {number} tod Time of day in `[0, 1)`.
 * @property {number} day
 * @property {boolean} skyOpen
 * @property {boolean[]} skyShrines
 * @property {number} skyShrineCount
 * @property {boolean} pilgrimDone
 * @property {boolean[]} eraMilestones Quarter, half, and three-quarter lines for the current age.
 * @property {{ bless: number, harvest: number, meteor: number, rain: number }} cooldowns
 * @property {'god'|'watch'|'possess'} mode
 * @property {'bless'|'harvest'|'meteor'|'rain'|null} armedPower
 * @property {number} meteorCasts
 * @property {number} meteorImpacts
 */

/**
 * Boot values copied from the prototype's module variables.
 * @param {number} [seed]
 * @returns {SimState}
 */
export function createInitialState(seed = CITIZEN_SEED) {
  return {
    seed,
    worldSeed: WORLD_SEED,
    phase: 'intro',
    elapsed: 0,
    eraIndex: INITIAL_ERA_INDEX,
    progress: INITIAL_PROGRESS,
    faith: INITIAL_FAITH,
    food: INITIAL_FOOD,
    carried: INITIAL_CARRIED,
    tod: INITIAL_TOD,
    day: INITIAL_DAY,
    skyOpen: false,
    skyShrines: [false, false, false, false],
    skyShrineCount: 0,
    pilgrimDone: false,
    eraMilestones: [false, false, false],
    cooldowns: { bless: 0, harvest: 0, meteor: 0, rain: 0 },
    mode: 'god',
    armedPower: null,
    meteorCasts: 0,
    meteorImpacts: 0,
  };
}

/**
 * Deep copy through JSON. Throws if the value is not JSON data.
 * @param {SimState} state
 * @returns {SimState}
 */
export function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}
