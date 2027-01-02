/**
 * Sky visits and sky-isle life. Once airships exist, one main-isle citizen at
 * a time sets out for the Skyport, visits an open sky isle, and returns.
 * Sky residents keep their own work, leisure, and sleep routines on their
 * isle. Every number is an `[OWNER DECISION]` placeholder in `data/sky.json`.
 */
import skyTable from '../data/sky.json' with { type: 'json' };
import { CIV_RULES } from './civs.js';
import { createLayout, obstaclesFor, resolveObstacles } from './layout.js';
import { clamp } from './math.js';
import { personaHash, remember } from './persona.js';
import { phaseForTod } from './routines.js';
import { rngNext } from './rng.js';
import {
  ISLAND_DEFS,
  isleIsOpen,
  poseOn,
  skyClampToIsland,
  skyLocalToWorld,
  skySurfaceAt,
} from './sky.js';
import { clampToIsland, heightAt } from './terrain.js';
import { airshipsUnlocked, canTravelToIsle } from './trade.js';

/** Raw sky-life table from `data/sky.json`. */
export const SKY_RULES = skyTable;

const TAU = Math.PI * 2;

/**
 * True when this citizen is a main-isle visitor staying on a sky isle.
 * Sky residents never carry a visit marker.
 * @param {Record<string, any>|null|undefined} c
 * @returns {boolean}
 */
export function isSkyVisitor(c) {
  return !!c && Number.isInteger(c.visitIsle) && c.visitIsle >= 0;
}

/**
 * Main-isle birth cap counts visitors too, so a returning visitor never
 * pushes the main isle over its cap.
 * @param {Record<string, any>} c
 * @returns {boolean}
 */
export function countsForMainCap(c) {
  return c.skyIsle < 0 || isSkyVisitor(c);
}

/**
 * Drop every sky-visit marker from a citizen. Used when the player assumes
 * or releases a life, and when a visit is cancelled.
 * @param {Record<string, any>} c
 */
export function clearSkyVisit(c) {
  if (!c) return;
  c.visitTarget = -1;
  c.visitIsle = -1;
  c.visitUntil = 0;
}

/**
 * Put a visitor back on the main isle at the Skyport.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 */
function parkAtSkyport(state, c) {
  const sp = createLayout().siteByKey.skyport;
  const q = clampToIsland(sp.x + 0.6, sp.z + 6.4, 3.0);
  const r = resolveObstacles(q.x, q.z, 0.55, obstaclesFor(state.eraIndex));
  c.x = r.x;
  c.z = r.z;
  c.y = heightAt(state, c.x, c.z);
  c.lastX = c.x;
  c.lastZ = c.z;
  c.tx = c.x;
  c.tz = c.z;
  c.wait = 0;
}

/**
 * One fixed step of sky-visit bookkeeping. Runs before `stepCitizens` so a
 * returning visitor picks a fresh routine for the current phase in the same
 * step. One wave of at most one visitor starts every `visits.interval`
 * seconds once airships exist and an isle is open.
 * @param {import('./state.js').SimState} state
 * @param {object[]} events
 */
export function stepSkyVisits(state, events) {
  if (state.phase !== 'playing') return;

  // Visitors whose stay ended, or who lost their citizen AI, walk home.
  for (const c of state.citizens) {
    if (!isSkyVisitor(c)) continue;
    if (c.state !== 'ai' || c.skyIsle < 0) {
      clearSkyVisit(c);
      continue;
    }
    if (!isleIsOpen(state, c.skyIsle) || state.elapsed >= (c.visitUntil || 0)) {
      const fromIsle = c.skyIsle;
      const name = ISLAND_DEFS[fromIsle] ? ISLAND_DEFS[fromIsle].name : 'the sky isles';
      c.skyIsle = -1;
      clearSkyVisit(c);
      parkAtSkyport(state, c);
      c.routine = '';
      c.status = 'Back from ' + name;
      remember(c, { kind: 'visit-return', day: state.day, elapsed: state.elapsed, text: c.name + ' returned from ' + name });
      events.push({
        type: 'chronicle',
        text: c.name + ' returns from ' + name + ' to the main isle',
        citizenId: c.id,
        civId: c.civId,
      });
    }
  }

  // Cancel walkers that can no longer make the trip.
  for (const c of state.citizens) {
    if (!(c.visitTarget >= 0)) continue;
    if (c.state !== 'ai' || c.skyIsle >= 0 || !canTravelToIsle(state, c.visitTarget)) {
      c.visitTarget = -1;
    }
  }

  if (!airshipsUnlocked(state)) return;
  const open = [];
  for (let i = 0; i < ISLAND_DEFS.length; i++) {
    if (canTravelToIsle(state, i)) open.push(i);
  }
  if (!open.length) return;

  const interval = Math.max(1e-6, Number(SKY_RULES.visits.interval) || 1);
  const wave = Math.floor(state.elapsed / interval);
  const lastWave = Number.isFinite(state.skyVisitWave) ? state.skyVisitWave : 0;
  if (wave <= lastWave) return;
  state.skyVisitWave = wave;

  const maxVisitors = Math.max(0, Math.floor(Number(SKY_RULES.visits.maxVisitors) || 0));
  const away = state.citizens.filter((c) => isSkyVisitor(c) || c.visitTarget >= 0).length;
  if (away >= maxVisitors) return;

  const candidates = state.citizens.filter((c) => (
    c.state === 'ai' && c.skyIsle < 0 && !c.taskId && !(c.visitTarget >= 0) && !isSkyVisitor(c)
  ));
  if (!candidates.length) return;
  const pick = Math.min(candidates.length - 1, Math.floor(personaHash(state.seed, wave, 37) * candidates.length));
  const c = candidates[pick];
  const isle = open[Math.min(open.length - 1, Math.floor(personaHash(state.seed, c.id, 41) * open.length))];
  c.visitTarget = isle;
  const name = ISLAND_DEFS[isle].name;
  remember(c, { kind: 'visit-leave', day: state.day, elapsed: state.elapsed, text: c.name + ' set out for the Skyport to visit ' + name });
  events.push({
    type: 'chronicle',
    text: c.name + ' sets out for the Skyport to visit ' + name,
    citizenId: c.id,
    civId: c.civId,
  });
}

/**
 * Where an AI citizen is walking when a sky visit is under way, or `null`.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 * @returns {{ x: number, z: number, reach: number }|null}
 */
export function skyVisitAim(state, c) {
  if (!(c.visitTarget >= 0) || c.state !== 'ai' || c.skyIsle >= 0) return null;
  if (!canTravelToIsle(state, c.visitTarget)) return null;
  const sp = createLayout().siteByKey.skyport;
  const reach = Math.max(0.5, Number(SKY_RULES.visits.walkReach) || 0.5);
  return { x: sp.x, z: sp.z, reach };
}

/**
 * Move a visitor standing at the Skyport onto the isle of their visit.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 * @param {object[]} events
 * @returns {boolean} true when the citizen reached the sky isle
 */
export function arriveAtSkyport(state, c, events) {
  const isle = c.visitTarget;
  if (!(isle >= 0)) return false;
  if (!canTravelToIsle(state, isle)) {
    c.visitTarget = -1;
    return false;
  }
  const def = ISLAND_DEFS[isle];
  const pose = poseOn(isle, state);
  if (!def || !pose) {
    c.visitTarget = -1;
    return false;
  }
  const pad = skyLocalToWorld(isle, def.padLocal.x, def.padLocal.z, pose);
  const ctr = skyLocalToWorld(isle, 0, 0, pose);
  let dx = ctr.x - pad.x;
  let dz = ctr.z - pad.z;
  const dl = Math.hypot(dx, dz) || 1;
  dx /= dl;
  dz /= dl;
  const q = skyClampToIsland(isle, pad.x + dx * def.r * 0.3, pad.z + dz * def.r * 0.3, 2.4, pose);
  c.visitTarget = -1;
  c.skyIsle = isle;
  c.visitIsle = isle;
  c.visitUntil = state.elapsed + Math.max(0, Number(SKY_RULES.visits.stay) || 0);
  c.x = q.x;
  c.z = q.z;
  c.y = skySurfaceAt(isle, c.x, c.z, pose);
  c.lastX = c.x;
  c.lastZ = c.z;
  c.tx = c.x;
  c.tz = c.z;
  c.wait = 0;
  c.status = 'Visiting ' + def.name;
  remember(c, { kind: 'visit-arrive', day: state.day, elapsed: state.elapsed, text: c.name + ' arrived on ' + def.name });
  events.push({ type: 'fx', kind: 'sky-arrive', x: c.x, y: c.y, z: c.z });
  events.push({
    type: 'chronicle',
    text: c.name + ' visits ' + def.name,
    citizenId: c.id,
    civId: c.civId,
  });
  return true;
}

/**
 * @param {Record<string, any>} c
 * @param {number} nx
 * @param {number} nz
 * @param {number} isle
 * @param {object} pose
 */
function moveSky(c, nx, nz, isle, pose) {
  const q = skyClampToIsland(isle, nx, nz, 1.8, pose);
  c.x = q.x;
  c.z = q.z;
  c.y = skySurfaceAt(isle, c.x, c.z, pose);
  c.targetHeading = Math.atan2(c.tx - c.x, c.tz - c.z);
  c.moving = true;
}

/**
 * @param {Record<string, any>} c
 * @param {number} dt
 * @param {number} isle
 * @param {object} pose
 */
function stepSkyWalk(c, dt, isle, pose) {
  const dist = Math.hypot(c.tx - c.x, c.tz - c.z);
  if (dist > 0.42) {
    const step = Math.min(dist, c.speed * dt);
    moveSky(c, c.x + ((c.tx - c.x) / dist) * step, c.z + ((c.tz - c.z) / dist) * step, isle, pose);
  }
}

/**
 * @param {Record<string, any>} rng
 * @param {number} lo
 * @param {number} hi
 */
function waitBetween(rng, lo, hi) {
  const a = Number.isFinite(lo) ? lo : 0;
  const b = Math.max(a, Number.isFinite(hi) ? hi : a);
  return a + rngNext(rng) * (b - a);
}

/**
 * A main-isle visitor wanders around the isle's home glade until the stay ends.
 * @param {Record<string, any>} rng
 * @param {Record<string, any>} c
 * @param {number} dt
 * @param {object} pose
 */
function stepVisitor(rng, c, dt, pose) {
  const isle = c.skyIsle;
  const def = ISLAND_DEFS[isle];
  const anchor = skyLocalToWorld(isle, def.homeLocal.x, def.homeLocal.z, pose);
  const dist = Math.hypot(c.tx - c.x, c.tz - c.z);
  if (dist > 0.42) {
    stepSkyWalk(c, dt, isle, pose);
  } else {
    c.wait -= dt;
    if (c.wait <= 0) {
      const ang = rngNext(rng) * TAU;
      const rad = rngNext(rng) * Math.max(0, Number(SKY_RULES.visits.wanderRadius) || 0);
      const q = skyClampToIsland(isle, anchor.x + Math.cos(ang) * rad, anchor.z + Math.sin(ang) * rad, 2.0, pose);
      c.tx = q.x;
      c.tz = q.z;
      c.wait = waitBetween(rng, SKY_RULES.visits.wanderWaitMin, SKY_RULES.visits.wanderWaitMax);
    }
  }
  c.y = skySurfaceAt(isle, c.x, c.z, pose);
}

/**
 * @param {Record<string, any>} rng
 * @param {string} routine
 */
function residentWait(rng, routine) {
  const r = SKY_RULES.residents;
  if (routine === 'sleep') return waitBetween(rng, r.sleepWaitMin, r.sleepWaitMax);
  if (routine === 'leisure') return waitBetween(rng, r.leisureWaitMin, r.leisureWaitMax);
  return waitBetween(rng, r.workWaitMin, r.workWaitMax);
}

/**
 * Pick a phase target on the citizen's sky isle around their home.
 * @param {Record<string, any>} rng
 * @param {Record<string, any>} c
 * @param {string} routine
 * @param {object} pose
 */
function pickResidentSpot(rng, c, routine, pose) {
  const r = SKY_RULES.residents;
  const ang = rngNext(rng) * TAU;
  let rad;
  if (routine === 'sleep') rad = Number(r.restRadius) || 0;
  else if (routine === 'leisure') rad = Number(r.leisureRadius) || 0;
  else {
    const lo = Number(r.workRadiusMin) || 0;
    const hi = Math.max(lo, Number(r.workRadiusMax) || lo);
    rad = lo + rngNext(rng) * (hi - lo);
  }
  if (routine !== 'sleep' && routine !== 'leisure') rad *= rngNext(rng) ** 0.5;
  const q = skyClampToIsland(c.skyIsle, c.home.x + Math.cos(ang) * rad, c.home.z + Math.sin(ang) * rad, 2.0, pose);
  c.tx = q.x;
  c.tz = q.z;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 */
function forage(state, c) {
  const civ = Array.isArray(state.civs) ? state.civs.find((row) => row.id === c.civId) : null;
  const gain = Math.max(0, Number(SKY_RULES.residents.forageFood) || 0);
  if (civ && civ.stock && gain > 0) {
    civ.stock.food = Math.min(CIV_RULES.stockMax, (civ.stock.food || 0) + gain);
  }
  const mood = Number(SKY_RULES.residents.forageMood) || 0;
  if (mood > 0) c.mood = clamp(c.mood + mood, 5, 100);
  const name = ISLAND_DEFS[c.skyIsle] ? ISLAND_DEFS[c.skyIsle].name : 'the sky isles';
  remember(c, { kind: 'forage', day: state.day, elapsed: state.elapsed, text: c.name + ' foraged on ' + name });
}

/**
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 */
function socialize(state, c) {
  const radius = Math.max(0, Number(SKY_RULES.residents.socialRadius) || 0);
  const gain = Number(SKY_RULES.residents.socialMood) || 0;
  let other = null;
  let best = radius;
  for (const o of state.citizens) {
    if (o === c || o.skyIsle !== c.skyIsle) continue;
    const d = Math.hypot(o.x - c.x, o.z - c.z);
    if (d < best) {
      best = d;
      other = o;
    }
  }
  if (gain > 0) {
    c.mood = clamp(c.mood + gain, 5, 100);
    if (other) other.mood = clamp(other.mood + gain, 5, 100);
  }
  if (other) {
    remember(c, { kind: 'visit-talk', day: state.day, elapsed: state.elapsed, withId: other.id, text: c.name + ' shared news with ' + other.name });
    remember(other, { kind: 'visit-talk', day: state.day, elapsed: state.elapsed, withId: c.id, text: other.name + ' shared news with ' + c.name });
  }
}

/**
 * A sky resident follows the time of day: forage in work hours, visit
 * neighbours at leisure, and rest at home at night. Quiet like main-isle AI
 * work: no chronicle rows.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} rng
 * @param {Record<string, any>} c
 * @param {number} dt
 * @param {object} pose
 */
function stepResident(state, rng, c, dt, pose) {
  const isle = c.skyIsle;
  const def = ISLAND_DEFS[isle];
  const phase = phaseForTod(state.tod);
  const role = c.role || 'Forager';
  const wanted = phase === 'sleep' ? 'sleep' : phase === 'leisure' ? 'leisure' : role;
  if (c.routine !== wanted) {
    c.routine = wanted;
    pickResidentSpot(rng, c, wanted, pose);
    c.wait = residentWait(rng, wanted);
    c.status = wanted === 'sleep'
      ? 'Resting on ' + def.name
      : wanted === 'leisure'
        ? 'Visiting neighbours on ' + def.name
        : 'Foraging on ' + def.name;
  }
  const dist = Math.hypot(c.tx - c.x, c.tz - c.z);
  if (dist > 0.42) {
    stepSkyWalk(c, dt, isle, pose);
  } else {
    c.wait -= dt;
    if (c.wait <= 0) {
      if (wanted === 'sleep') {
        const rest = Number(SKY_RULES.residents.restMood) || 0;
        if (rest > 0) c.mood = clamp(c.mood + rest, 5, 100);
        c.wait = residentWait(rng, 'sleep');
      } else if (wanted === 'leisure') {
        socialize(state, c);
        pickResidentSpot(rng, c, 'leisure', pose);
        c.wait = residentWait(rng, 'leisure');
      } else {
        forage(state, c);
        pickResidentSpot(rng, c, role, pose);
        c.wait = residentWait(rng, role);
      }
    }
  }
  c.y = skySurfaceAt(isle, c.x, c.z, pose);
}

/**
 * One step of AI life on a sky isle for a resident or a main-isle visitor.
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {Record<string, any>} c
 * @param {number} dt
 */
export function stepSkyResident(state, rng, c, dt) {
  if (c.skyIsle < 0 || !isleIsOpen(state, c.skyIsle)) return;
  const pose = poseOn(c.skyIsle, state);
  if (!pose) return;
  if (isSkyVisitor(c)) stepVisitor(rng, c, dt, pose);
  else stepResident(state, rng, c, dt, pose);
}
