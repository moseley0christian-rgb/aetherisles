import { POWERS } from './constants.js';
import { applyProgress } from './clock.js';
import { applyArea, onEra, strikeAt } from './citizens.js';
import { clamp } from './math.js';
import { radiusAt } from './terrain.js';

/** Flight time copied from the effect rock (`dur: 0.58`). */
export const METEOR_DELAY = 0.58;

/** Impact radius copied from the effect's impact call. */
export const METEOR_RADIUS = 6.5;

/** Duration the cast passes into the rain effect. */
export const RAIN_DURATION = 15;

/**
 * @param {import('./state.js').SimState} state
 * @param {number} amount
 * @param {object[]} events
 */
export function gainProgress(state, amount, events) {
  const applied = applyProgress(state, amount);
  state.progress = applied.progress;
  state.eraIndex = applied.eraIndex;
  state.skyOpen = applied.skyOpen;
  state.eraMilestones = applied.eraMilestones;
  for (const ev of applied.events) {
    events.push(ev);
    onEra(state, ev.eraIndex);
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string} power
 * @param {number} x
 * @param {number} z
 * @returns {'inactive'|'edge'|'cooldown'|null}
 */
export function castFailure(state, power, x, z) {
  if (state.phase !== 'playing' || !POWERS[/** @type {'bless'} */ (power)]) return 'inactive';
  const lim = radiusAt(Math.atan2(z, x)) - 1.2;
  if (Math.hypot(x, z) > lim) return 'edge';
  if (state.cooldowns[/** @type {'bless'} */ (power)] > 0.02) return 'cooldown';
  return null;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {'bless'|'harvest'|'meteor'|'rain'} power
 * @param {number} x
 * @param {number} z
 * @param {object[]} events
 */
export function applyCast(state, power, x, z, events) {
  state.cooldowns[power] = POWERS[power].cd;
  if (power === 'bless') {
    const n = applyArea(state, x, z, 14, { mood: 24 });
    state.faith = clamp(state.faith + 8, 0, 100);
    gainProgress(state, 0.26, events);
    events.push({ type: 'fx', kind: 'bless', x, z });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'flash', kind: 'bless' });
    events.push({ type: 'chronicle', text: 'A golden blessing washes over the land — ' + n + ' souls feel their spirit lift' });
    events.push({ type: 'toast', text: 'Blessing — spirits, faith and the age advance' });
  } else if (power === 'harvest') {
    state.food = clamp(state.food + 38, 0, 120);
    state.faith = clamp(state.faith + 2, 0, 100);
    gainProgress(state, 0.10, events);
    events.push({ type: 'fx', kind: 'harvest', x, z });
    events.push({ type: 'sound', name: 'gather' });
    events.push({ type: 'flash', kind: 'harvest' });
    events.push({ type: 'chronicle', text: 'Bountiful harvest — the granaries overflow' });
    events.push({ type: 'toast', text: 'Harvest — food store rises' });
  } else if (power === 'meteor') {
    state.meteorCasts++;
    state.pendingMeteors.push({ x, z, remaining: METEOR_DELAY, radius: METEOR_RADIUS });
    events.push({ type: 'fx', kind: 'meteor', x, z });
    events.push({ type: 'chronicle', text: 'A star is falling…' });
    events.push({ type: 'toast', text: 'Meteor — brace the world' });
  } else if (power === 'rain') {
    state.rainTime = Math.max(state.rainTime, RAIN_DURATION);
    state.faith = clamp(state.faith + 3, 0, 100);
    gainProgress(state, 0.12, events);
    events.push({ type: 'fx', kind: 'rain' });
    events.push({ type: 'flash', kind: 'rain' });
    events.push({ type: 'sound', name: 'gather' });
    events.push({ type: 'chronicle', text: 'Gentle rain sweeps across the isle — the fields drink deep' });
    events.push({ type: 'toast', text: 'Rain — harvests and spirits rise for a while' });
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 */
export function stepRain(state, dt) {
  if (state.phase !== 'playing') return;
  if (state.rainTime > 0) state.rainTime = Math.max(0, state.rainTime - dt);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 */
export function stepMeteors(state, dt, events) {
  if (state.phase !== 'playing' || !state.pendingMeteors.length) return;
  /** @type {typeof state.pendingMeteors} */
  const still = [];
  for (const m of state.pendingMeteors) {
    m.remaining -= dt;
    if (m.remaining > 0) {
      still.push(m);
      continue;
    }
    const killed = strikeAt(state, m.x, m.z, m.radius);
    state.faith = clamp(state.faith - 7, 0, 100);
    state.food = clamp(state.food - 8, 0, 120);
    state.meteorImpacts++;
    state.armedPower = null;
    if (killed.some((c) => c.id === state.possessedId)) {
      state.possessedId = 0;
      state.selectedId = 0;
      state.mode = 'god';
    } else if (killed.some((c) => c.id === state.selectedId)) {
      state.selectedId = 0;
      if (state.mode === 'watch') state.mode = 'god';
    }
    events.push({ type: 'fx', kind: 'meteor-impact', x: m.x, z: m.z, radius: m.radius });
    events.push({ type: 'flash', kind: 'meteor' });
    events.push({ type: 'sound', name: 'meteor' });
    if (killed.length) {
      events.push({ type: 'chronicle', text: 'A star falls — ' + killed.length + ' lost, among them ' + killed[0].name + '. The mortals will remember.' });
      events.push({ type: 'toast', text: 'Meteor strike — ' + killed.length + ' lives lost', tone: 'fire' });
    } else {
      events.push({ type: 'chronicle', text: 'A star falls and scorches the land — the mortals tremble' });
      events.push({ type: 'toast', text: 'Meteor strike — the earth is scorched', tone: 'fire' });
    }
  }
  state.pendingMeteors = still;
}
