import { BRUSH_LIST, FIXED_DT, INITIAL_DAY, INITIAL_TOD, POWER_LIST, POWERS, SKY_ISLE_COUNT, SPEED_LIST, TASK_LIST } from './constants.js';
import { canAct, findAction, performAction } from './actions.js';
import { findCitizen, movePlayer, setPlayer } from './citizens.js';
import { interact, travelTo } from './interact.js';
import { applyCast, castFailure } from './powers.js';
import { startTask, taskFailure, taskFailText } from './tasks.js';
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
 * @property {number} [button] `2` returns the god's gaze.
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
 * @typedef {Object} SetSpeedCommand
 * @property {'setSpeed'} type
 * @property {number} multiplier `0` pause, or `1`, `2`, `5`.
 */

/**
 * @typedef {Object} SetBrushCommand
 * @property {'setBrush'} type
 * @property {string} size `S`, `M`, or `L`.
 */

/**
 * @typedef {Object} ActCommand
 * @property {'act'} type
 * @property {number} citizenId Possessed citizen taking the action.
 * @property {string} action Action id from `data/actions.json`.
 */

/**
 * @typedef {Object} TaskCommand
 * @property {'task'} type
 * @property {string} kind Task kind from `data/tasks.json`.
 * @property {number} x
 * @property {number} z
 */

/**
 * @typedef {BeginCommand|MoveCommand|TapCommand|PickCommand|ArmCommand|CastCommand|InteractCommand|PossessCommand|ReleaseCommand|TravelCommand|SetSpeedCommand|SetBrushCommand|ActCommand|TaskCommand} Command
 */

/**
 * @typedef {Object} CommandValidation
 * @property {boolean} ok
 * @property {string} [reason]
 */

/**
 * @typedef {Object} CommandApplication
 * @property {boolean} ok
 * @property {boolean} applied
 * @property {string} [reason]
 * @property {SimState} state
 * @property {object[]} events
 */

const COMMAND_TYPES = ['begin', 'move', 'tap', 'pick', 'arm', 'cast', 'interact', 'possess', 'release', 'travel', 'setSpeed', 'setBrush', 'act', 'task'];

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
  } else if (type === 'pick' || type === 'possess' || type === 'act') {
    if (!finiteNumber(row.citizenId)) return { ok: false, reason: 'non-finite' };
  }
  if (type === 'arm') {
    if (row.power !== null && !POWER_LIST.includes(/** @type {'bless'} */ (row.power))) return { ok: false, reason: 'bad-power' };
  } else if (type === 'cast') {
    if (!POWER_LIST.includes(/** @type {'bless'} */ (row.power))) return { ok: false, reason: 'bad-power' };
  } else if (type === 'setSpeed') {
    if (!SPEED_LIST.includes(/** @type {number} */ (row.multiplier))) return { ok: false, reason: 'bad-speed' };
  } else if (type === 'setBrush') {
    if (!BRUSH_LIST.includes(/** @type {string} */ (row.size))) return { ok: false, reason: 'bad-brush' };
  } else if (type === 'travel') {
    const isle = row.isle;
    const onSky = typeof isle === 'number' && Number.isInteger(isle) && isle >= 0 && isle < SKY_ISLE_COUNT;
    if (isle !== -1 && !onSky) return { ok: false, reason: 'bad-isle' };
  } else if (type === 'act') {
    if (!findAction(row.action)) return { ok: false, reason: 'bad-action' };
    if (row.career !== undefined && typeof row.career !== 'string') return { ok: false, reason: 'bad-career' };
  } else if (type === 'task') {
    if (!TASK_LIST.includes(/** @type {string} */ (row.kind))) return { ok: false, reason: 'bad-task' };
    if (!finiteNumber(row.x) || !finiteNumber(row.z)) return { ok: false, reason: 'non-finite' };
  }
  return { ok: true };
}

/**
 * @param {SimState} state
 * @param {object[]} events
 * @param {string} text
 * @param {boolean} [toast]
 */
function say(events, text, toast = false) {
  events.push(toast ? { type: 'chronicle', text, toast: true } : { type: 'chronicle', text });
}

/**
 * Validate a command and apply it. A move while not possessing returns the same state object.
 * @param {SimState} state
 * @param {unknown} command
 * @param {number} [dt]
 * @returns {CommandApplication}
 */
export function applyCommand(state, command, dt = FIXED_DT) {
  const validation = validateCommand(command);
  if (!validation.ok) return { ok: false, applied: false, reason: validation.reason, state, events: [] };
  const cmd = /** @type {Command} */ (command);
  if (cmd.type === 'move' && state.mode !== 'possess') return { ok: true, applied: false, state, events: [] };
  if (cmd.type === 'begin') {
    if (state.phase !== 'intro') return { ok: true, applied: false, state, events: [] };
    const next = cloneState(state);
    next.phase = 'playing';
    next.elapsed = 0;
    next.tod = INITIAL_TOD;
    next.day = INITIAL_DAY;
    return {
      ok: true,
      applied: true,
      state: next,
      events: [
        { type: 'began' },
        { type: 'big', title: 'A Living World', sub: 'Watch it grow. Shape its fate.', tone: 'gold', dur: 3.6, kicker: 'Your mortals are waking' },
        { type: 'chronicle', text: 'The world awakens — mortals take up their callings, and the floating isles sleep above the clouds' },
      ],
    };
  }

  /** @type {object[]} */
  const events = [];
  if (cmd.type === 'cast') {
    const fail = castFailure(state, cmd.power, cmd.x, cmd.z);
    if (fail === 'edge') {
      events.push({ type: 'toast', text: "The target lies beyond the isle's edge" });
      return { ok: true, applied: false, state, events };
    }
    if (fail === 'cooldown') {
      events.push({ type: 'toast', text: POWERS[cmd.power].label + ' is gathering strength…' });
      return { ok: true, applied: false, state, events };
    }
    if (fail === 'faith') {
      events.push({ type: 'toast', text: 'Not enough Faith for ' + POWERS[cmd.power].label });
      return { ok: true, applied: false, state, events };
    }
    if (fail === 'full') {
      events.push({ type: 'toast', text: 'The isle cannot hold more life' });
      return { ok: true, applied: false, state, events };
    }
    if (fail === 'no-fields') {
      events.push({ type: 'toast', text: 'No fields are in reach — tap a field to call a Harvest' });
      return { ok: true, applied: false, state, events };
    }
    if (fail === 'blooms-full') {
      events.push({ type: 'toast', text: 'The isle is thick with spirit blooms already' });
      return { ok: true, applied: false, state, events };
    }
    if (fail === 'no-tribe') {
      events.push({ type: 'toast', text: 'No tribe is in reach — tap near a settlement' });
      return { ok: true, applied: false, state, events };
    }
    if (fail === 'nothing') {
      events.push({ type: 'toast', text: 'Nothing in reach needs restoring' });
      return { ok: true, applied: false, state, events };
    }
    if (fail === 'disaster-full') {
      events.push({ type: 'toast', text: 'The isle already bears enough disaster' });
      return { ok: true, applied: false, state, events };
    }
    if (fail === 'edits-full') {
      events.push({ type: 'toast', text: 'The land holds all the shaping it can' });
      return { ok: true, applied: false, state, events };
    }
    if (fail === 'wildlife-full') {
      events.push({ type: 'toast', text: 'The wilds already teem with life — wait for it to pass' });
      return { ok: true, applied: false, state, events };
    }
    if (fail) return { ok: true, applied: false, state, events };
    const next = cloneState(state);
    applyCast(next, cmd.power, cmd.x, cmd.z, events);
    return { ok: true, applied: true, state: next, events };
  }

  if (cmd.type === 'task') {
    if (state.phase !== 'playing') return { ok: true, applied: false, state, events };
    const fail = taskFailure(state, cmd.kind, cmd.x, cmd.z);
    if (fail) {
      events.push({ type: 'toast', text: taskFailText(fail, cmd.kind) });
      return { ok: true, applied: false, state, events };
    }
    const next = cloneState(state);
    startTask(next, cmd.kind, cmd.x, cmd.z, events);
    return { ok: true, applied: true, state: next, events };
  }

  if (cmd.type === 'arm') {
    if (state.phase !== 'playing') return { ok: true, applied: false, state, events };
    if (cmd.power === null) {
      if (!state.armedPower) return { ok: true, applied: false, state, events };
      const label = POWERS[state.armedPower].label;
      const next = cloneState(state);
      next.armedPower = null;
      say(events, label + ' set aside', true);
      return { ok: true, applied: true, state: next, events };
    }
    const next = cloneState(state);
    if (next.armedPower === cmd.power) {
      next.armedPower = null;
      say(events, POWERS[cmd.power].label + ' set aside', true);
    } else {
      next.armedPower = cmd.power;
      say(events, POWERS[cmd.power].hint, true);
    }
    return { ok: true, applied: true, state: next, events };
  }

  if (cmd.type === 'possess') {
    if (state.phase !== 'playing') return { ok: true, applied: false, state, events };
    const c = findCitizen(state, cmd.citizenId);
    if (!c) return { ok: true, applied: false, state, events };
    if (state.mode === 'possess' && state.possessedId === cmd.citizenId) return { ok: true, applied: false, state, events };
    const next = cloneState(state);
    if (next.possessedId && next.possessedId !== cmd.citizenId) setPlayer(next, findCitizen(next, next.possessedId), false);
    const who = findCitizen(next, cmd.citizenId);
    setPlayer(next, who, true);
    next.selectedId = cmd.citizenId;
    next.possessedId = cmd.citizenId;
    next.mode = 'possess';
    next.armedPower = null;
    say(events, 'You are ' + who.name + ' — ' + who.role + '. The life is yours to live.', true);
    return { ok: true, applied: true, state: next, events };
  }

  if (cmd.type === 'release') {
    const c = findCitizen(state, state.possessedId);
    if (!c || state.mode !== 'possess') return { ok: true, applied: false, state, events };
    const next = cloneState(state);
    const who = findCitizen(next, next.possessedId);
    setPlayer(next, who, false);
    next.possessedId = 0;
    next.mode = 'watch';
    next.selectedId = who.id;
    say(events, who.name + ' returns to their own path', true);
    return { ok: true, applied: true, state: next, events };
  }

  if (cmd.type === 'pick') {
    if (state.phase !== 'playing' || state.mode === 'possess') return { ok: true, applied: false, state, events };
    const c = findCitizen(state, cmd.citizenId);
    if (!c) return { ok: true, applied: false, state, events };
    const next = cloneState(state);
    next.selectedId = cmd.citizenId;
    next.possessedId = 0;
    next.mode = 'watch';
    say(events, 'Watching ' + c.name + ' · ' + c.role + ' — press Assume to step into their life');
    return { ok: true, applied: true, state: next, events };
  }

  if (cmd.type === 'tap') {
    if (state.phase !== 'playing') return { ok: true, applied: false, state, events };
    if (/** @type {{ button?: number }} */ (cmd).button === 2) {
      if (state.mode === 'god') return { ok: true, applied: false, state, events };
      const next = cloneState(state);
      const who = findCitizen(next, next.possessedId);
      if (who) setPlayer(next, who, false);
      next.possessedId = 0;
      next.selectedId = 0;
      next.mode = 'god';
      say(events, "The god's gaze returns to the whole isle");
      return { ok: true, applied: true, state: next, events };
    }
    if (state.mode !== 'watch') return { ok: true, applied: false, state, events };
    const next = cloneState(state);
    next.mode = 'god';
    next.selectedId = 0;
    say(events, "The god's gaze widens to the whole isle");
    return { ok: true, applied: true, state: next, events };
  }

  if (cmd.type === 'move') {
    const next = cloneState(state);
    const c = findCitizen(next, next.possessedId);
    if (!c || !movePlayer(next, c, cmd.dx, cmd.dy, dt)) return { ok: true, applied: false, state, events };
    return { ok: true, applied: true, state: next, events };
  }

  if (cmd.type === 'setSpeed') {
    if (state.phase !== 'playing') return { ok: true, applied: false, state, events };
    if (state.speed === cmd.multiplier) return { ok: true, applied: false, state, events };
    const next = cloneState(state);
    next.speed = cmd.multiplier;
    const text = cmd.multiplier === 0 ? 'The world holds its breath' : 'Time moves at ' + cmd.multiplier + '×';
    say(events, text, true);
    return { ok: true, applied: true, state: next, events };
  }

  if (cmd.type === 'setBrush') {
    if (state.phase !== 'playing') return { ok: true, applied: false, state, events };
    if (state.brush === cmd.size) return { ok: true, applied: false, state, events };
    const next = cloneState(state);
    next.brush = cmd.size;
    say(events, 'Brush ' + cmd.size, true);
    return { ok: true, applied: true, state: next, events };
  }

  if (cmd.type === 'travel') {
    if (state.phase !== 'playing' || state.mode !== 'possess') return { ok: true, applied: false, state, events };
    const next = cloneState(state);
    const changed = travelTo(next, cmd.isle, events);
    return { ok: true, applied: changed, state: changed ? next : state, events };
  }

  if (cmd.type === 'interact') {
    if (state.phase !== 'playing' || state.mode !== 'possess') {
      interact(state, events);
      return { ok: true, applied: false, state, events };
    }
    const next = cloneState(state);
    const changed = interact(next, events);
    return { ok: true, applied: changed, state: changed ? next : state, events };
  }

  if (cmd.type === 'act') {
    if (state.phase !== 'playing') return { ok: true, applied: false, state, events };
    const whoNow = findCitizen(state, cmd.citizenId);
    if (state.mode !== 'possess' || state.possessedId !== cmd.citizenId || !whoNow) {
      events.push({ type: 'toast', text: 'Take an action as the citizen you possess' });
      return { ok: true, applied: false, state, events };
    }
    const check = canAct(whoNow, cmd.action);
    if (!check.ok) {
      if (check.reason === 'not-ready' && check.action) {
        events.push({ type: 'toast', text: check.action.label + ' is not ready yet — it needs ' + check.action.dependsOn });
      } else if (check.reason === 'on-sky-isle') {
        events.push({ type: 'toast', text: 'Sky-isle residents do not walk to main-isle work spots' });
      }
      return { ok: true, applied: false, state, events };
    }
    const next = cloneState(state);
    const who = findCitizen(next, cmd.citizenId);
    const rng = { s: next.citizenRng | 0 };
    const opts = typeof cmd.career === 'string' ? { career: cmd.career } : {};
    const result = performAction(next, who, cmd.action, rng, events, opts);
    if (!result.applied) return { ok: true, applied: false, state, events };
    next.citizenRng = rng.s;
    return { ok: true, applied: true, state: next, events };
  }

  return { ok: true, applied: false, state, events };
}
