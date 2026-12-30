/**
 * Daily routine schedule and wait times. The table lives in
 * `data/routines.json` and holds the prototype values moved out of
 * `sim/citizens.js`, so the walk and the RNG draw order are unchanged.
 */
import routines from '../data/routines.json' with { type: 'json' };

/** Raw routine table from `data/routines.json`. */
export const ROUTINES = routines;

/**
 * Phase for a time-of-day scalar. The hour is `tod * 24`.
 * @param {number} tod
 * @returns {'sleep'|'leisure'|'work'}
 */
export function phaseForTod(tod) {
  const hour = tod * 24;
  const s = routines.schedule;
  if (hour < s.sleepBefore || hour > s.sleepAfter) return 'sleep';
  if (hour >= s.leisureFrom) return 'leisure';
  return 'work';
}

/**
 * Seconds to wait once a citizen reaches a routine spot.
 * @param {string} phase
 * @param {number} draw One seeded draw in `[0, 1)`.
 * @returns {number}
 */
export function waitForPhase(phase, draw) {
  const row = routines.wait[phase] || routines.wait.work;
  return row.base + draw * row.spread;
}

/**
 * Walk speed multiplier for a routine phase.
 * @param {string} phase
 * @returns {number}
 */
export function speedScaleForPhase(phase) {
  const scale = routines.speed[phase];
  return typeof scale === 'number' ? scale : 1;
}

/**
 * Optional walk copy for a phase, such as sleep.
 * @param {string} phase
 * @returns {{ go: string, at: string }|null}
 */
export function copyForPhase(phase) {
  return routines.copy[phase] || null;
}
