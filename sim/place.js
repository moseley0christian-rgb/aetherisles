import { findCitizen } from './citizens.js';
import { travelTo } from './interact.js';
import { createLayout, obstaclesFor, resolveObstacles } from './layout.js';
import { cloneState } from './state.js';
import {
  ISLAND_DEFS,
  poseOn,
  skyClampToIsland,
  skyLocalToWorld,
  skySurfaceAt,
} from './sky.js';
import { clampToIsland, groundHeight } from './terrain.js';

/**
 * @param {import('./state.js').SimState} state
 * @param {number} id
 * @param {number} x
 * @param {number} z
 * @param {number} dist
 */
export function placeNear(state, id, x, z, dist) {
  const next = cloneState(state);
  const c = findCitizen(next, id);
  if (!c) return next;
  c.skyIsle = -1;
  const obstacles = obstaclesFor(next.eraIndex);
  /** @type {{ x: number, z: number }[]} */
  const candidates = [];
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    for (const d of [dist, dist + 0.5, dist - 0.4]) {
      const q = clampToIsland(x + Math.cos(a) * d, z + Math.sin(a) * d, 3.0);
      const r = resolveObstacles(q.x, q.z, 0.44, obstacles);
      const dd = Math.hypot(r.x - x, r.z - z);
      if (dd > 1.15 && dd < 3.1) candidates.push({ x: r.x, z: r.z });
    }
  }
  let pick = candidates[0];
  if (!pick) {
    const q = clampToIsland(x + dist, z, 3.0);
    pick = resolveObstacles(q.x, q.z, 0.44, obstacles);
  }
  c.x = pick.x;
  c.z = pick.z;
  c.y = groundHeight(c.x, c.z);
  c.lastX = c.x;
  c.lastZ = c.z;
  c.tx = c.x;
  c.tz = c.z;
  return next;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} id
 */
export function placeAtSkyport(state, id) {
  const next = cloneState(state);
  const c = findCitizen(next, id);
  if (!c) return { state: next, dist: 0 };
  c.skyIsle = -1;
  const sp = createLayout().siteByKey.skyport;
  const q = clampToIsland(sp.x, sp.z + 4.6, 3.0);
  const r = resolveObstacles(q.x, q.z, 0.55, obstaclesFor(next.eraIndex));
  c.x = r.x;
  c.z = r.z;
  c.y = groundHeight(c.x, c.z);
  c.lastX = c.x;
  c.lastZ = c.z;
  c.tx = c.x;
  c.tz = c.z;
  return { state: next, x: c.x, z: c.z, dist: Math.hypot(c.x - sp.x, c.z - sp.z) };
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} id
 * @param {number} index
 */
export function placeAtShrine(state, id, index) {
  if (!state.skyOpen) return { state, error: 'sky closed' };
  const next = cloneState(state);
  const c = findCitizen(next, id);
  if (!c) return { state: next, error: 'missing' };
  const idx = Math.max(0, Math.min(ISLAND_DEFS.length - 1, Number(index) || 0));
  if (!next.skyIslesOpen || !next.skyIslesOpen[idx]) return { state, error: 'isle closed' };
  /** @type {object[]} */
  const events = [];
  if (c.skyIsle !== idx) {
    next.possessedId = id;
    next.mode = 'possess';
    travelTo(next, idx, events, { debug: true });
  }
  const pose = poseOn(idx, next);
  if (!pose) return { state: next, error: 'missing', events };
  const sh = skyLocalToWorld(idx, ISLAND_DEFS[idx].shrineLocal.x, ISLAND_DEFS[idx].shrineLocal.z, pose);
  const ctr = skyLocalToWorld(idx, 0, 0, pose);
  let dx = ctr.x - sh.x;
  let dz = ctr.z - sh.z;
  const dl = Math.hypot(dx, dz) || 1;
  dx /= dl;
  dz /= dl;
  const who = findCitizen(next, id);
  const q = skyClampToIsland(idx, sh.x + dx * 2.8, sh.z + dz * 2.8, 2.0, pose);
  who.skyIsle = idx;
  who.x = q.x;
  who.z = q.z;
  who.y = skySurfaceAt(idx, who.x, who.z, pose);
  who.lastX = who.x;
  who.lastZ = who.z;
  who.tx = who.x;
  who.tz = who.z;
  return {
    state: next,
    events,
    x: who.x,
    y: who.y,
    z: who.z,
    isle: idx,
    dist: Math.hypot(who.x - sh.x, who.z - sh.z),
  };
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} id
 * @param {number} index
 */
export function placeAtPad(state, id, index) {
  if (!state.skyOpen) return { state, error: 'sky closed' };
  const closedIdx = Math.max(0, Math.min(ISLAND_DEFS.length - 1, Number(index) || 0));
  if (!state.skyIslesOpen || !state.skyIslesOpen[closedIdx]) return { state, error: 'isle closed' };
  const next = cloneState(state);
  const c = findCitizen(next, id);
  if (!c) return { state: next, error: 'missing' };
  const idx = Math.max(0, Math.min(ISLAND_DEFS.length - 1, Number(index) || 0));
  /** @type {object[]} */
  const events = [];
  if (c.skyIsle !== idx) {
    next.possessedId = id;
    next.mode = 'possess';
    travelTo(next, idx, events, { debug: true });
  }
  const pose = poseOn(idx, next);
  if (!pose) return { state: next, error: 'missing', events };
  const pad = skyLocalToWorld(idx, ISLAND_DEFS[idx].padLocal.x, ISLAND_DEFS[idx].padLocal.z, pose);
  const q = skyClampToIsland(idx, pad.x, pad.z, 1.6, pose);
  const who = findCitizen(next, id);
  who.skyIsle = idx;
  who.x = q.x;
  who.z = q.z;
  who.y = skySurfaceAt(idx, who.x, who.z, pose);
  who.lastX = who.x;
  who.lastZ = who.z;
  who.tx = who.x;
  who.tz = who.z;
  return {
    state: next,
    events,
    x: who.x,
    y: who.y,
    z: who.z,
    isle: idx,
    dist: Math.hypot(who.x - pad.x, who.z - pad.z),
  };
}
