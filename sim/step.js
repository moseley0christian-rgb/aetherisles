import { FIXED_DT, SPEED_LIST } from './constants.js';
import { applyCommand } from './commands.js';
import { onEra, sampleSkyHeights, stepCitizens } from './citizens.js';
import { stepClock } from './clock.js';
import { stepBlooms } from './interact.js';
import { stepCivs } from './civs.js';
import { stepDisasters } from './disasters.js';
import { stepSettlement } from './growth.js';
import { stepInstitutions } from './institutions.js';
import { stepConsequences } from './consequences.js';
import { stepLife } from './life.js';
import { followSkyResidents, stepSkyBlends, stepTrade, syncSkyUnlocks } from './trade.js';
import { stepTechnology } from './technology.js';
import { stepMeteors, stepRain } from './powers.js';
import { stepPaintHazards, stepWeather, stepWildlife } from './nature.js';
import { stepTasks } from './tasks.js';
import { stepSkyVisits } from './sky-life.js';
import { recordHistory } from './history.js';
import { cloneState, createInitialState } from './state.js';

/**
 * @typedef {import('./state.js').SimState} SimState
 * @typedef {import('./commands.js').Command} Command
 */

/**
 * One fixed step. Commands other than `begin` run after the clock, matching the
 * prototype frame: economy first, then the player's action, then wandering,
 * then rain and meteor timers. After the sky ease, a citizen on a sky isle
 * samples that step's bobbing surface.
 * @param {SimState} state
 * @param {readonly unknown[]} [commands]
 * @param {number} [dt]
 * @returns {{ state: SimState, events: object[] }}
 */
export function stepSim(state, commands = [], dt = FIXED_DT) {
  let next = state;
  /** @type {object[]} */
  const events = [];
  /** @type {unknown[]} */
  const pre = [];
  /** @type {unknown[]} */
  const post = [];
  for (const command of commands) {
    if (command && typeof command === 'object' && /** @type {{ type?: string }} */ (command).type === 'begin') pre.push(command);
    else post.push(command);
  }
  for (const command of pre) {
    const applied = applyCommand(next, command, dt);
    next = applied.state;
    events.push(...applied.events);
  }
  // The granary the step begins with: an empty granary left by the last step
  // (for example after a meteor) counts for starvation before clock income.
  const granaryAtStart = next.food;
  const mainPop = next.citizens.filter((c) => c.skyIsle < 0).length;
  const clock = stepClock(next, dt, { population: mainPop, raining: next.rainTime > 0 });
  next = clock.state;
  for (const ev of clock.events) {
    events.push(ev);
    if (ev.type === 'era') onEra(next, ev.eraIndex);
  }
  syncSkyUnlocks(next, events);
  for (const command of post) {
    const applied = applyCommand(next, command, dt);
    next = applied.state;
    events.push(...applied.events);
  }
  stepBlooms(next, dt, events);
  stepTasks(next, dt, events);
  stepSkyVisits(next, events);
  stepCitizens(next, dt, events);
  stepLife(next, dt, events, granaryAtStart);
  stepRain(next, dt);
  stepWeather(next, dt, events);
  stepWildlife(next, dt);
  stepPaintHazards(next, dt);
  stepMeteors(next, dt, events);
  stepCivs(next, dt, events);
  stepInstitutions(next, events, dt);
  stepConsequences(next, dt);
  stepDisasters(next, dt, events);
  stepSettlement(next, dt, events);
  stepTrade(next, dt, events);
  stepTechnology(next, dt, events);
  stepSkyBlends(next, dt);
  followSkyResidents(next);
  sampleSkyHeights(next);
  recordHistory(next, events);
  return { state: next, events };
}

/**
 * One host tick. `state.speed` is how many fixed `1/60` steps run. It never
 * changes `FIXED_DT` and it never reads the wall clock.
 * Speed `0` applies one-shot commands and does not advance the clock, so a
 * pause can still arm a power or change the brush. A held `move` is ignored
 * while paused and repeated on every step otherwise. One-shot commands run
 * on the first step only.
 * @param {SimState} state
 * @param {readonly unknown[]} [commands]
 * @param {unknown} [move]
 * @returns {{ state: SimState, events: object[] }}
 */
export function stepHost(state, commands = [], move = null) {
  const speed = SPEED_LIST.includes(state.speed) ? state.speed : 0;
  if (speed === 0) {
    let next = state;
    /** @type {object[]} */
    const events = [];
    for (const command of commands) {
      const applied = applyCommand(next, command, FIXED_DT);
      next = applied.state;
      events.push(...applied.events);
    }
    // Recording must not touch the caller's state when no command applied.
    if (next === state && events.length) next = cloneState(state);
    recordHistory(next, events);
    return { state: next, events };
  }
  let next = state;
  /** @type {object[]} */
  const events = [];
  for (let i = 0; i < speed; i++) {
    /** @type {unknown[]} */
    const batch = [];
    if (i === 0) batch.push(...commands);
    if (move) batch.push(move);
    const stepped = stepSim(next, batch, FIXED_DT);
    next = stepped.state;
    events.push(...stepped.events);
  }
  return { state: next, events };
}

/**
 * Run one seeded scenario. Commands apply on the first step when `steps` > 0.
 * Same seed, same commands, same step count, same `dt` → same state.
 * @param {number} seed
 * @param {readonly unknown[]} commands
 * @param {number} steps
 * @param {{ population?: number, raining?: boolean, dt?: number }} [env]
 * @returns {SimState}
 */
export function simulate(seed, commands, steps, env = {}) {
  let state = createInitialState(seed);
  const dt = env.dt ?? FIXED_DT;
  if (steps <= 0) {
    for (const command of commands) state = applyCommand(state, command, dt).state;
    return state;
  }
  for (let i = 0; i < steps; i++) {
    state = stepSim(state, i === 0 ? commands : [], dt).state;
  }
  return state;
}
