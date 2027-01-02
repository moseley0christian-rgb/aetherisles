/**
 * Citizen life rules: ageing, old-age death, slow starvation, and need drift.
 * The tables live in `data/life.json`. Every new number is a placeholder.
 * This module is plain state math and draws no RNG.
 */
import lifeTable from '../data/life.json' with { type: 'json' };
import { clamp } from './math.js';
import { CITIZEN_PERSONA, NEEDS, personaHash } from './persona.js';

/** Raw life table from `data/life.json`. */
export const LIFE_RULES = lifeTable;

const NEED_MIN = typeof CITIZEN_PERSONA.needMin === 'number' ? CITIZEN_PERSONA.needMin : 0;
const NEED_MAX = typeof CITIZEN_PERSONA.needMax === 'number' ? CITIZEN_PERSONA.needMax : 100;

/**
 * Deterministic lifespan for a citizen, in years. Drawn from a hash of the
 * world seed and the citizen id, so no RNG stream moves.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 * @returns {number}
 */
export function lifespanFor(state, c) {
  const a = LIFE_RULES.aging;
  const lo = Number(a.lifespanMin) || 0;
  const hi = Math.max(lo, Number(a.lifespanMax) || lo);
  return lo + personaHash(state.seed, c.id, 9) * (hi - lo);
}

/**
 * Remove a citizen who died, clear a possession or watch on them, and announce it.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 * @param {object[]} events
 * @param {string} text
 */
function depart(state, c, events, text) {
  const i = state.citizens.indexOf(c);
  if (i >= 0) state.citizens.splice(i, 1);
  if (state.possessedId === c.id) {
    state.possessedId = 0;
    state.selectedId = 0;
    state.mode = 'god';
  } else if (state.selectedId === c.id) {
    state.selectedId = 0;
    if (state.mode === 'watch') state.mode = 'god';
  }
  events.push({ type: 'chronicle', text, citizenId: c.id, civId: c.civId });
}

/**
 * Age every citizen and remove those who reach their lifespan.
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 * @returns {number} deaths
 */
export function ageCitizens(state, dt, events) {
  const rate = Number(LIFE_RULES.aging.yearsPerSecond) || 0;
  if (rate <= 0) return 0;
  /** @type {Record<string, any>[]} */
  const dead = [];
  for (const c of state.citizens) {
    c.age = (Number(c.age) || 0) + rate * dt;
    if (c.age >= lifespanFor(state, c)) dead.push(c);
  }
  for (const c of dead) {
    const years = Math.max(0, Math.floor(c.age));
    depart(state, c, events, c.name + ' passes of old age at ' + years);
  }
  return dead.length;
}

/**
 * At food 0, one main-isle citizen dies per `secondsPerDeath`. Above 0 no one
 * starves and the timer resets. Sky-isle residents eat from their own stores.
 * `foodAtStart` is the granary the step began with (defaults to `state.food`):
 * a step that starts empty counts, even when the prototype clock adds its
 * small income before this check runs.
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 * @param {number} [foodAtStart]
 * @returns {number} deaths
 */
export function starveCitizens(state, dt, events, foodAtStart = state.food) {
  if (foodAtStart > 0) {
    state.starveTimer = 0;
    return 0;
  }
  const wait = Number(LIFE_RULES.starvation.secondsPerDeath) || 0;
  if (wait <= 0) return 0;
  state.starveTimer = (Number(state.starveTimer) || 0) + dt;
  let deaths = 0;
  while (state.starveTimer >= wait) {
    let victim = null;
    for (const c of state.citizens) {
      if (c.skyIsle >= 0) continue;
      if (!victim || c.mood < victim.mood || (c.mood === victim.mood && c.id < victim.id)) victim = c;
    }
    if (!victim) break;
    state.starveTimer -= wait;
    depart(state, victim, events, 'Hunger takes ' + victim.name + ' — the granaries stand empty');
    deaths += 1;
  }
  return deaths;
}

/**
 * One playing step of ageing, old-age death, and slow starvation.
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 * @param {number} [foodAtStart] granary at the start of the step, before the clock income
 */
export function stepLife(state, dt, events, foodAtStart = state.food) {
  if (state.phase !== 'playing') return;
  ageCitizens(state, dt, events);
  starveCitizens(state, dt, events, foodAtStart);
}

/**
 * Mood target from unmet needs. Each need below `lowLine` lowers the target
 * toward `moodBase - moodPenalty`. With needs at or above the line the target
 * is the prototype mood target (`moodBase`, 66).
 * @param {Record<string, any>} c
 * @returns {number}
 */
export function moodTarget(c) {
  const rules = LIFE_RULES.needs;
  const base = Number(rules.moodBase) || 66;
  const low = Number(rules.lowLine) || 0;
  const penalty = Number(rules.moodPenalty) || 0;
  if (!low || !penalty) return base;
  let gap = 0;
  let count = 0;
  for (const key of NEEDS) {
    const value = c.needs && typeof c.needs[key] === 'number' ? c.needs[key] : NEED_MAX;
    gap += clamp((low - value) / low, 0, 1);
    count += 1;
  }
  return base - penalty * (count ? gap / count : 0);
}

/**
 * Drift mood toward the need-aware target. The easing rate `0.015` and the
 * floor `15` are the prototype's mood drift.
 * @param {Record<string, any>} c
 * @param {number} dt
 */
export function updateMood(c, dt, bonus = 0) {
  const target = Math.min(100, moodTarget(c) + (Number(bonus) || 0));
  c.mood = clamp(c.mood + (target - c.mood) * 0.015 * dt, 15, 100);
}

/**
 * Drift the needs of one AI citizen. Needs stay in `needMin..needMax`.
 * Food need recovers while the granaries hold food and falls when they are
 * empty; shelter recovers in sleep; safety recovers in leisure and sleep and
 * falls at work. Sky-isle residents keep their shelter and ease their safety.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 * @param {number} dt
 */
export function stepNeeds(state, c, dt) {
  if (!c.needs) return;
  const r = LIFE_RULES.needs;
  const onSky = c.skyIsle >= 0;
  const sleep = !onSky && c.routine === 'sleep';
  const ease = !onSky && c.routine === 'leisure';
  const work = !onSky && !sleep && !ease;
  c.needs.food = clamp(
    c.needs.food + (state.food > 0 ? (Number(r.foodRecoverPerSecond) || 0) : -(Number(r.foodDecayPerSecond) || 0)) * dt,
    NEED_MIN,
    NEED_MAX,
  );
  if (!onSky) {
    c.needs.shelter = clamp(
      c.needs.shelter + (sleep ? (Number(r.shelterRecoverPerSecond) || 0) : -(Number(r.shelterDecayPerSecond) || 0)) * dt,
      NEED_MIN,
      NEED_MAX,
    );
    c.needs.safety = clamp(
      c.needs.safety + (work ? -(Number(r.safetyWorkDecayPerSecond) || 0) : (Number(r.safetyRecoverPerSecond) || 0)) * dt,
      NEED_MIN,
      NEED_MAX,
    );
  } else {
    c.needs.safety = clamp(
      c.needs.safety + (Number(r.safetyRecoverPerSecond) || 0) * dt,
      NEED_MIN,
      NEED_MAX,
    );
  }
}
