import { AGE_PACE, DAY_LENGTH, ERAS, POWER_LIST } from './constants.js';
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
 * Hands-off fill rate for the current age, in progress units per second.
 * At `referenceFaith`, food at or above `foodLow`, and the sky closed, the
 * current age's `need` fills in `targetSecondsPerAge`. Faith, an open sky, and
 * low food only scale that rate. Tuning lives in `data/ages.json`.
 * @param {{ eraIndex: number, faith: number, food: number, skyOpen: boolean }} state
 * @returns {number}
 */
export function progressRate(state) {
  const era = ERAS[state.eraIndex];
  const need = era ? era.need : 0;
  const target = AGE_PACE.targetSecondsPerAge;
  const nominal = target > 0 ? need / target : 0;
  const faithTerm = AGE_PACE.faithBase + (state.faith / 100) * AGE_PACE.faithGain;
  const faithRef = AGE_PACE.faithBase + (AGE_PACE.referenceFaith / 100) * AGE_PACE.faithGain;
  const faithMul = faithRef > 0 ? faithTerm / faithRef : 1;
  const skyMul = state.skyOpen ? AGE_PACE.skyOpenMultiplier : 1;
  const foodMul = state.food < AGE_PACE.foodLow ? AGE_PACE.foodLowMultiplier : 1;
  return nominal * faithMul * skyMul * foodMul;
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

  /** @type {Record<string, number>} */
  const cooldowns = {};
  for (const name of POWER_LIST) {
    const left = next.cooldowns[name] || 0;
    cooldowns[name] = left > 0 ? Math.max(0, left - dt) : 0;
  }
  next.cooldowns = cooldowns;

  /** @type {ClockEvent[]} */
  const events = [];
  const last = ERAS.length - 1;
  if (next.eraIndex < last) {
    const rate = progressRate(next);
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
