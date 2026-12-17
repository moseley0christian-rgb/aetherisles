import { DAY_LENGTH, ERAS, POWER_LIST } from './constants.js';
import { clamp } from './math.js';
import { cloneState } from './state.js';

/**
 * @typedef {import('./state.js').SimState} SimState
 */

/**
 * One age crossing, already resolved. The view speaks and refreshes meshes from this.
 * @typedef {Object} EraEvent
 * @property {'era'} type
 * @property {number} eraIndex
 * @property {string} name
 * @property {string} sub
 * @property {boolean} openedSky
 */

/**
 * @typedef {Object} MilestoneEvent
 * @property {'milestone'} type
 * @property {0|1|2} index
 * @property {string} eraName
 * @property {string} nextEraName
 */

/**
 * @typedef {EraEvent|MilestoneEvent} ClockEvent
 */

/**
 * @typedef {Object} ClockStep
 * @property {SimState} state
 * @property {ClockEvent[]} events
 */

/**
 * Population and whether rain is active. Rain is an input from the view until that timer moves.
 * @typedef {Object} ClockEnv
 * @property {number} population
 * @property {boolean} [raining]
 */

/**
 * Progress fill copied from `gainProgress` / `advanceEra`.
 * Does not toast, open the sky meshes, or roll citizen roles. Those stay in the view, one event per age crossed.
 * @param {{ progress: number, eraIndex: number, skyOpen: boolean, eraMilestones: boolean[] }} state
 * @param {number} amount
 */
export function applyProgress(state, amount) {
  let progress = state.progress + amount;
  let eraIndex = state.eraIndex;
  let skyOpen = state.skyOpen;
  let eraMilestones = state.eraMilestones.slice();
  /** @type {EraEvent[]} */
  const events = [];
  const last = ERAS.length - 1;
  while (eraIndex < last && progress >= ERAS[eraIndex].need) {
    progress -= ERAS[eraIndex].need;
    eraIndex = Math.min(last, eraIndex + 1);
    eraMilestones = [false, false, false];
    const openedSky = eraIndex >= 2 && !skyOpen;
    if (openedSky) skyOpen = true;
    events.push({
      type: 'era',
      eraIndex,
      name: ERAS[eraIndex].name,
      sub: ERAS[eraIndex].sub,
      openedSky,
    });
  }
  if (eraIndex === last) progress = Math.min(progress, ERAS[last].need);
  return { progress, eraIndex, skyOpen, eraMilestones, events };
}

/**
 * Playing-branch formulas copied from `tick` in the prototype.
 * While `phase` is `intro`, only `elapsed` advances. The page still passes the clamped frame delta here.
 * @param {SimState} state
 * @param {number} dt
 * @param {ClockEnv} env
 * @returns {ClockStep}
 */
export function stepClock(state, dt, env) {
  const next = cloneState(state);
  next.elapsed += dt;
  if (next.phase !== 'playing') return { state: next, events: [] };

  let tod = next.tod + dt / DAY_LENGTH;
  let day = next.day;
  if (tod >= 1) {
    tod -= 1;
    day += 1;
  }
  next.tod = tod;
  next.day = day;

  const cooldowns = {
    bless: next.cooldowns.bless,
    harvest: next.cooldowns.harvest,
    meteor: next.cooldowns.meteor,
    rain: next.cooldowns.rain,
  };
  for (const name of POWER_LIST) {
    if (cooldowns[name] > 0) cooldowns[name] = Math.max(0, cooldowns[name] - dt);
  }
  next.cooldowns = cooldowns;

  /** @type {ClockEvent[]} */
  const events = [];
  const last = ERAS.length - 1;
  if (next.eraIndex < last) {
    const rate = (0.0075 + (next.faith / 100) * 0.0065) * (1 + next.eraIndex * 0.02) * (1 + (next.skyOpen ? 0.12 : 0)) * (next.food < 16 ? 0.5 : 1);
    const applied = applyProgress(next, rate * dt);
    next.progress = applied.progress;
    next.eraIndex = applied.eraIndex;
    next.skyOpen = applied.skyOpen;
    next.eraMilestones = applied.eraMilestones;
    events.push(...applied.events);
    const pctNow = clamp(next.progress / ERAS[next.eraIndex].need, 0, 1);
    const eraName = ERAS[next.eraIndex].name;
    const nextEraName = ERAS[Math.min(last, next.eraIndex + 1)].name;
    if (pctNow >= 0.25 && !next.eraMilestones[0]) {
      next.eraMilestones[0] = true;
      events.push({ type: 'milestone', index: 0, eraName, nextEraName });
    }
    if (pctNow >= 0.5 && !next.eraMilestones[1]) {
      next.eraMilestones[1] = true;
      events.push({ type: 'milestone', index: 1, eraName, nextEraName });
    }
    if (pctNow >= 0.75 && !next.eraMilestones[2]) {
      next.eraMilestones[2] = true;
      events.push({ type: 'milestone', index: 2, eraName, nextEraName });
    }
  } else {
    next.progress = Math.min(next.progress + dt, ERAS[next.eraIndex].need);
  }

  const pop = env.population;
  const raining = env.raining === true;
  const income = (pop * 0.044 + 0.55 + next.eraIndex * 0.11) * (1 + (next.skyOpen ? 0.06 : 0)) * (raining ? 1.55 : 1);
  const consume = pop * 0.05;
  next.food = clamp(next.food + (income - consume) * dt, 0, 120);
  next.faith = clamp(next.faith + (56 - next.faith) * 0.012 * dt + (raining ? 0.12 * dt : 0), 0, 100);
  return { state: next, events };
}
