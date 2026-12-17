import { INITIAL_DAY, INITIAL_TOD, POWER_LIST, SKY_ISLE_COUNT } from './constants.js';
import { cloneState } from './state.js';

/**
 * @typedef {import('./state.js').SimState} SimState
 */

/**
 * @typedef {Object} BeginCommand
 * @property {'begin'} type
 */

/**
 * @typedef {Object} MoveCommand
 * @property {'move'} type
 * @property {number} dx
 * @property {number} dy
 */

/**
 * @typedef {Object} TapCommand
 * @property {'tap'} type
 * @property {number} x
 * @property {number} z
 */

/**
 * @typedef {Object} PickCommand
 * @property {'pick'} type
 * @property {number} citizenId
 */

/**
 * @typedef {Object} ArmCommand
 * @property {'arm'} type
 * @property {'bless'|'harvest'|'meteor'|'rain'|null} power
 */

/**
 * @typedef {Object} CastCommand
 * @property {'cast'} type
 * @property {'bless'|'harvest'|'meteor'|'rain'} power
 * @property {number} x
 * @property {number} z
 */

/**
 * @typedef {Object} InteractCommand
 * @property {'interact'} type
 */

/**
 * @typedef {Object} PossessCommand
 * @property {'possess'} type
 * @property {number} citizenId
 */

/**
 * @typedef {Object} ReleaseCommand
 * @property {'release'} type
 */

/**
 * @typedef {Object} TravelCommand
 * @property {'travel'} type
 * @property {number} isle `-1` is the main isle. `0..3` are the four sky isles.
 */

/**
 * @typedef {BeginCommand|MoveCommand|TapCommand|PickCommand|ArmCommand|CastCommand|InteractCommand|PossessCommand|ReleaseCommand|TravelCommand} Command
 */

/**
 * @typedef {Object} CommandValidation
 * @property {boolean} ok
 * @property {string} [reason]
 */

/**
 * @typedef {Object} CommandApplication
 * @property {boolean} ok
 * @property {boolean} applied `begin` is the only command Stage 1 writes onto state.
 * @property {string} [reason]
 * @property {SimState} state
 */

const COMMAND_TYPES = ['begin', 'move', 'tap', 'pick', 'arm', 'cast', 'interact', 'possess', 'release', 'travel'];

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * @param {unknown} command
 * @returns {CommandValidation}
 */
export function validateCommand(command) {
  if (!command || typeof command !== 'object' || Array.isArray(command)) return { ok: false, reason: 'invalid' };
  const type = /** @type {{ type?: unknown }} */ (command).type;
  if (typeof type !== 'string' || !COMMAND_TYPES.includes(type)) return { ok: false, reason: 'unknown-type' };
  const row = /** @type {Record<string, unknown>} */ (command);
  if (type === 'move') {
    if (!finiteNumber(row.dx) || !finiteNumber(row.dy)) return { ok: false, reason: 'non-finite' };
  } else if (type === 'tap' || type === 'cast') {
    if (!finiteNumber(row.x) || !finiteNumber(row.z)) return { ok: false, reason: 'non-finite' };
  } else if (type === 'pick' || type === 'possess') {
    if (!finiteNumber(row.citizenId)) return { ok: false, reason: 'non-finite' };
  }
  if (type === 'arm') {
    if (row.power !== null && !POWER_LIST.includes(/** @type {'bless'} */ (row.power))) return { ok: false, reason: 'bad-power' };
  } else if (type === 'cast') {
    if (!POWER_LIST.includes(/** @type {'bless'} */ (row.power))) return { ok: false, reason: 'bad-power' };
  } else if (type === 'travel') {
    const isle = row.isle;
    const onSky = typeof isle === 'number' && Number.isInteger(isle) && isle >= 0 && isle < SKY_ISLE_COUNT;
    if (isle !== -1 && !onSky) return { ok: false, reason: 'bad-isle' };
  }
  return { ok: true };
}

/**
 * Validate a command. Stage 1 applies `{type:'begin'}` only: phase, elapsed, time of day, and day,
 * matching the prototype's begin reset. Movement, powers, possession, and travel stay in the view
 * until those systems move.
 * @param {SimState} state
 * @param {unknown} command
 * @returns {CommandApplication}
 */
export function applyCommand(state, command) {
  const validation = validateCommand(command);
  if (!validation.ok) return { ok: false, applied: false, reason: validation.reason, state };
  if (/** @type {Command} */ (command).type !== 'begin') return { ok: true, applied: false, state };
  const next = cloneState(state);
  next.phase = 'playing';
  next.elapsed = 0;
  next.tod = INITIAL_TOD;
  next.day = INITIAL_DAY;
  return { ok: true, applied: true, state: next };
}
