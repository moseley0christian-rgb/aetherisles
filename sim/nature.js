/**
 * Nature systems behind the weather, wildlife, and terrain-paint god powers.
 * All rates, caps, and durations live in `data/nature.json` as placeholders.
 * This module is plain state math: no clock, no DOM, seeded draws only.
 */
import natureTable from '../data/nature.json' with { type: 'json' };
import { clamp } from './math.js';
import { rngNext } from './rng.js';
import { clampToIsland, heightAt } from './terrain.js';

/** @type {typeof natureTable} */
export const NATURE_RULES = natureTable;

/** Weather kinds that `state.weather` may hold. */
export const WEATHER_KINDS = ['snow', 'fog', 'storm'];

/**
 * @param {import('./state.js').SimState} state
 * @returns {{ kind: string, time: number }}
 */
export function weatherOf(state) {
  const w = state.weather;
  return w && typeof w === 'object' && typeof w.kind === 'string' && Number.isFinite(w.time) ? w : { kind: '', time: 0 };
}

/**
 * Start one weather kind, replacing any weather already running.
 * @param {import('./state.js').SimState} state
 * @param {string} kind
 * @returns {boolean}
 */
export function setWeather(state, kind) {
  const spec = NATURE_RULES.weather[kind];
  if (!spec) return false;
  state.weather = { kind, time: spec.duration };
  return true;
}

/**
 * @param {import('./state.js').SimState} state
 */
export function clearWeather(state) {
  state.weather = { kind: '', time: 0 };
}

/**
 * One playing step of weather. Food, faith, and mood rates come from the
 * weather table; when the timer runs out the sky clears with a chronicle line.
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} [events]
 */
export function stepWeather(state, dt, events) {
  if (state.phase !== 'playing') return;
  const w = state.weather;
  if (!w || typeof w !== 'object' || !w.kind || !(w.time > 0)) return;
  const spec = NATURE_RULES.weather[w.kind];
  if (!spec) {
    w.kind = '';
    w.time = 0;
    return;
  }
  w.time = Math.max(0, w.time - dt);
  const food = Number(spec.foodPerSecond) || 0;
  if (food) state.food = clamp(state.food + food * dt, 0, 120);
  const faith = Number(spec.faithPerSecond) || 0;
  if (faith) state.faith = clamp(state.faith + faith * dt, 0, 100);
  const mood = Number(spec.moodPerSecond) || 0;
  if (mood) {
    for (const c of state.citizens) {
      if (c.skyIsle < 0) c.mood = clamp(c.mood + mood * dt, 5, 100);
    }
  }
  if (w.time <= 0) {
    const line = w.kind === 'snow' ? 'The snow settles' : w.kind === 'fog' ? 'The mist thins' : 'The storm passes';
    w.kind = '';
    if (events) events.push({ type: 'chronicle', text: line });
  }
}

/**
 * Room left under the wildlife cap.
 * @param {import('./state.js').SimState} state
 * @returns {number}
 */
export function wildlifeRoom(state) {
  const cap = Number(NATURE_RULES.wildlife.max) || 0;
  return Math.max(0, cap - (Array.isArray(state.wildlife) ? state.wildlife.length : 0));
}

/**
 * Scatter real wildlife records inside the brush with seeded positions,
 * headings, and turn timers. Locusts carry a per-step food drain.
 * @param {import('./state.js').SimState} state
 * @param {string} kind
 * @param {Record<string, any>} def power table row
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @returns {number} how many were added
 */
export function spawnWildlife(state, kind, def, x, z, radius) {
  if (!Array.isArray(state.wildlife)) state.wildlife = [];
  if (!Number.isFinite(state.nextWildlifeId)) state.nextWildlifeId = 1;
  const cap = Number(NATURE_RULES.wildlife.max) || 0;
  const count = Math.max(0, Math.floor(Number(def.count) || 0));
  const spread = Math.max(1, Number(def.spread) || radius * 0.5);
  const life = Math.max(0, Number(def.lifetime) || 0);
  const totalDrain = Number(def.foodPerSecond) || 0;
  const rng = { s: state.wildlifeRng | 0 };
  let made = 0;
  for (let i = 0; i < count && state.wildlife.length < cap; i++) {
    const angle = rngNext(rng) * Math.PI * 2;
    const ring = rngNext(rng) * spread;
    const q = clampToIsland(x + Math.cos(angle) * ring, z + Math.sin(angle) * ring, 3);
    state.wildlife.push({
      id: state.nextWildlifeId++,
      kind,
      x: q.x,
      z: q.z,
      y: heightAt(state, q.x, q.z),
      life,
      dir: rngNext(rng) * Math.PI * 2,
      turn: 0.4 + rngNext(rng) * 0.8,
      drain: kind === 'locusts' ? totalDrain / Math.max(1, count) : 0,
    });
    made++;
  }
  state.wildlifeRng = rng.s;
  return made;
}

/**
 * One playing step of wildlife: wander on the main isle, expire, and let
 * locusts draw food down. No draws happen when no wildlife exists.
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 */
export function stepWildlife(state, dt) {
  if (state.phase !== 'playing') return;
  if (!Array.isArray(state.wildlife) || !state.wildlife.length) return;
  const rng = { s: state.wildlifeRng | 0 };
  /** @type {Record<string, any>[]} */
  const alive = [];
  let drain = 0;
  for (const w of state.wildlife) {
    const spec = NATURE_RULES.wildlife[w.kind] || {};
    const speed = Number(spec.speed) || 0;
    w.life = (Number(w.life) || 0) - dt;
    if (w.life <= 0) continue;
    w.turn -= dt;
    if (w.turn <= 0) {
      w.dir = rngNext(rng) * Math.PI * 2;
      w.turn = 0.6 + rngNext(rng) * 1.2;
    }
    const q = clampToIsland(w.x + Math.cos(w.dir) * speed * dt, w.z + Math.sin(w.dir) * speed * dt, 3);
    if (q.x === w.x && q.z === w.z) w.dir = rngNext(rng) * Math.PI * 2;
    w.x = q.x;
    w.z = q.z;
    w.y = heightAt(state, q.x, q.z);
    if (w.drain) drain += w.drain;
    alive.push(w);
  }
  state.wildlife = alive;
  state.wildlifeRng = rng.s;
  if (drain > 0) state.food = clamp(state.food - drain * dt, 0, 120);
}

/**
 * @param {unknown} edit
 * @returns {boolean}
 */
export function isPaintEdit(edit) {
  return !!edit && typeof edit === 'object' && /** @type {{ kind?: string }} */ (edit).kind === 'paint';
}

/**
 * True when a blocking painted surface (water, rocks, lava) reaches the pad.
 * @param {readonly any[] | undefined} edits
 * @param {number} x
 * @param {number} z
 * @param {number} [pad]
 * @returns {boolean}
 */
export function paintBlocked(edits, x, z, pad = Number(NATURE_RULES.paint.buildingPad) || 0) {
  const blocking = NATURE_RULES.paint.blocking || [];
  for (const e of edits || []) {
    if (!isPaintEdit(e) || !blocking.includes(e.surface)) continue;
    if (Math.hypot(e.x - x, e.z - z) < (Number(e.radius) || 0) + pad) return true;
  }
  return false;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} [need]
 * @returns {boolean}
 */
export function terrainEditRoom(state, need = 1) {
  const max = Number(NATURE_RULES.paint.maxEdits) || 0;
  const count = Array.isArray(state.terrainEdits) ? state.terrainEdits.length : 0;
  return count + need <= max;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string} surface
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {Record<string, any>} [extra]
 */
export function pushPaint(state, surface, x, z, radius, extra = {}) {
  if (!Array.isArray(state.terrainEdits)) state.terrainEdits = [];
  state.terrainEdits.push({ kind: 'paint', surface, x, z, radius, ...extra });
}

/**
 * Topmost painted surface at a point, or `null` for bare ground.
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @returns {string|null}
 */
export function surfaceAt(state, x, z) {
  let found = null;
  for (const e of state.terrainEdits || []) {
    if (!isPaintEdit(e)) continue;
    if (Math.hypot(e.x - x, e.z - z) <= (Number(e.radius) || 0)) found = e.surface;
  }
  return found;
}

/**
 * Lava paint chills the mood of main-isle citizens standing on it.
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 */
export function stepPaintHazards(state, dt) {
  if (state.phase !== 'playing' || !dt) return;
  const rate = Number(NATURE_RULES.paint.lavaMoodPerSecond) || 0;
  if (!rate) return;
  const lava = (state.terrainEdits || []).filter((e) => isPaintEdit(e) && e.surface === 'lava');
  if (!lava.length) return;
  for (const c of state.citizens) {
    if (c.skyIsle >= 0) continue;
    for (const e of lava) {
      if (Math.hypot(c.x - e.x, c.z - e.z) <= (Number(e.radius) || 0)) {
        c.mood = clamp(c.mood - rate * dt, 5, 100);
        break;
      }
    }
  }
}
