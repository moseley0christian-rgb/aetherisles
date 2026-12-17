import { FIXED_DT } from './constants.js';
import { applyCommand } from './commands.js';
import { onEra, sampleSkyHeights, stepCitizens } from './citizens.js';
import { stepClock } from './clock.js';
import { stepBlooms } from './interact.js';
import { stepMeteors, stepRain } from './powers.js';
import { createInitialState } from './state.js';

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
  const clock = stepClock(next, dt, { population: next.citizens.length, raining: next.rainTime > 0 });
  next = clock.state;
  for (const ev of clock.events) {
    events.push(ev);
    if (ev.type === 'era') onEra(next, ev.eraIndex);
  }
  for (const command of post) {
    const applied = applyCommand(next, command, dt);
    next = applied.state;
    events.push(...applied.events);
  }
  stepBlooms(next, dt, events);
  stepCitizens(next, dt, events);
  stepRain(next, dt);
  stepMeteors(next, dt, events);
  if (next.skyOpen) next.skyBlend = Math.min(1, next.skyBlend + dt / 4.2);
  sampleSkyHeights(next);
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
