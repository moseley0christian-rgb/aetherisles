/**
 * Citizen action catalog and shared action doorway.
 * `data/actions.json` lists what any citizen can do. The AI and a future
 * player both reach the same `performAction`. Today the possessed citizen
 * reaches it through the `act` command. Planned actions refuse with
 * `not-ready` until their system exists; they set no balance numbers.
 */
import actionsTable from '../data/actions.json' with { type: 'json' };
import { applyCallingYield } from './callings.js';
import { sendToLeisure, sendToSleep, sendToWork, talk } from './citizens.js';

/** Action rows from `data/actions.json`. */
export const CITIZEN_ACTIONS = actionsTable.actions;

/**
 * @param {unknown} id
 * @returns {Record<string, any>|null}
 */
export function findAction(id) {
  if (typeof id !== 'string') return null;
  for (const action of CITIZEN_ACTIONS) {
    if (action.id === id) return action;
  }
  return null;
}

/**
 * Check whether a citizen can take this action right now.
 * @param {Record<string, any>|null|undefined} citizen
 * @param {unknown} id
 * @returns {{ ok: boolean, reason: string|null, action: Record<string, any>|null }}
 */
export function canAct(citizen, id) {
  const action = findAction(id);
  if (!action) return { ok: false, reason: 'bad-action', action: null };
  if (!citizen) return { ok: false, reason: 'no-citizen', action };
  if (!action.ready) return { ok: false, reason: 'not-ready', action };
  if (action.effect === 'work' && citizen.skyIsle >= 0) return { ok: false, reason: 'on-sky-isle', action };
  if (typeof action.effect !== 'string') return { ok: false, reason: 'no-effect', action };
  return { ok: true, reason: null, action };
}

/**
 * Apply one action for a citizen. Only ready effects run; planned ones
 * return `applied: false` with `not-ready`. Events are pushed for the view.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {unknown} id
 * @param {{ s: number }} rng Citizen generator the work picker draws from.
 * @param {object[]} events
 * @returns {{ ok: boolean, applied: boolean, reason: string|null, action: Record<string, any>|null }}
 */
export function performAction(state, citizen, id, rng, events) {
  const check = canAct(citizen, id);
  if (!check.ok) return { ok: false, applied: false, reason: check.reason, action: check.action };
  const action = /** @type {Record<string, any>} */ (check.action);
  if (action.effect === 'work') {
    sendToWork(state, rng, citizen);
    // The calling's work changes food, faith, or the calling's resource.
    // AI picks pass an empty event list, so this stays quiet.
    applyCallingYield(state, citizen);
    events.push({ type: 'chronicle', text: citizen.name + ' ' + action.text + ' — ' + citizen.role });
    return { ok: true, applied: true, reason: null, action };
  }
  if (action.effect === 'talk') {
    const other = talk(state, citizen);
    if (!other) {
      events.push({ type: 'toast', text: 'No one is close enough to talk with' });
      return { ok: true, applied: false, reason: 'no-one-nearby', action };
    }
    events.push({ type: 'chronicle', text: citizen.name + ' talks with ' + other.name });
    return { ok: true, applied: true, reason: null, action };
  }
  if (action.effect === 'sleep') {
    sendToSleep(state, rng, citizen);
    return { ok: true, applied: true, reason: null, action };
  }
  if (action.effect === 'leisure') {
    sendToLeisure(state, rng, citizen);
    return { ok: true, applied: true, reason: null, action };
  }
  return { ok: false, applied: false, reason: 'no-effect', action };
}
