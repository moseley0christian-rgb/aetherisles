import { FIXED_DT } from './constants.js';
import { applyCommand } from './commands.js';
import { stepClock } from './clock.js';
import { createInitialState } from './state.js';

/**
 * @typedef {import('./state.js').SimState} SimState
 * @typedef {import('./commands.js').Command} Command
 */

/**
 * Run one seeded scenario: commands first, then `steps` clock steps.
 * Same seed, same commands, same step count, same `dt` → same state.
 * @param {number} seed
 * @param {readonly unknown[]} commands
 * @param {number} steps
 * @param {{ population: number, raining?: boolean, dt?: number }} env
 * @returns {SimState}
 */
export function simulate(seed, commands, steps, env) {
  let state = createInitialState(seed);
  for (const command of commands) state = applyCommand(state, command).state;
  const dt = env.dt ?? FIXED_DT;
  for (let i = 0; i < steps; i++) state = stepClock(state, dt, env).state;
  return state;
}
