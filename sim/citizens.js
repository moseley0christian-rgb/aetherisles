// `actions.js` and `technology.js` import `sendToWork`, `talk`, and the
// population helpers from this module. The cycle is safe: each side calls the
// other only inside functions, never at load time.
import { AI_CHOICE_RULES, careerForRole, performAction } from './actions.js';
import { ERAS } from './constants.js';
import { createLayout, obstaclesFor, resolveObstacles } from './layout.js';
import { stepNeeds, updateMood } from './life.js';
import { clamp } from './math.js';
import { personaHash, prepareCitizen, remember, socialChanceFor } from './persona.js';
import { rngNext } from './rng.js';
import { copyForPhase, phaseForTod, speedScaleForPhase, waitForPhase } from './routines.js';
import {
  BODY_COLOR_COUNT,
  CLOAK_COLOR_COUNT,
  GLOW_COLOR_COUNT,
  LEISURE_AT,
  LEISURE_GO,
  NAMES,
  ROLE_INFO,
  ROLE_SETS,
  SKIN_COLOR_COUNT,
} from './roles.js';
import { distToRiver } from './river.js';
import { prefersRoad, roadAim, roadSpeedScale } from './routes.js';
import { poseOn, skyClampToIsland, skySurfaceAt } from './sky.js';
import { arriveAtSkyport, clearSkyVisit, countsForMainCap, skyVisitAim, stepSkyResident } from './sky-life.js';
import { techHousingBonus, techMoodBonus } from './technology.js';
import { PLAZA, clampToIsland, heightAt } from './terrain.js';

const TAU = Math.PI * 2;

/** Mesh cap copied from the prototype. Births stop six below it. */
export const CITIZEN_CAP = 96;

/** Possessed walk speed copied from the prototype. */
export const MOVE_SPEED = 8.4;

/**
 * @param {number} era
 */
export function targetPopulation(era) {
  return Math.min(CITIZEN_CAP - 6, 18 + era * 6);
}

/**
 * Birth cap with the age technology housing bonus (Future arcologies).
 * Before Future it equals `targetPopulation(state.eraIndex)`.
 * @param {import('./state.js').SimState} state
 */
export function populationCap(state) {
  return Math.min(CITIZEN_CAP - 6, targetPopulation(state.eraIndex) + techHousingBonus(state));
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} id
 */
export function findCitizen(state, id) {
  if (!id) return null;
  for (const c of state.citizens) if (c.id === id) return c;
  return null;
}

/**
 * @param {number} index
 * @param {number} era
 */
export function pickRole(index, era) {
  const set = ROLE_SETS[Math.min(era, ROLE_SETS.length - 1)];
  return set[index % set.length];
}

/**
 * @param {{ s: number }} rng
 * @param {readonly string[]} arr
 */
function pickFrom(rng, arr) {
  return arr[(rngNext(rng) * arr.length) | 0];
}

/**
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {{ near?: { x: number, z: number }, spread?: number, pos?: { x: number, z: number }, role?: string, age?: number }} [opts]
 * `age` starts a newborn at 0. The prototype age roll still spends its draw so the generator stream stays put.
 */
export function makeCitizen(state, rng, opts = {}) {
  const near = opts.near || {
    x: PLAZA.x + (rngNext(rng) - 0.5) * 5,
    z: PLAZA.z + (rngNext(rng) - 0.5) * 5,
  };
  const obstacles = obstaclesFor(state.eraIndex);
  let pos = opts.pos || null;
  if (!pos) {
    for (let k = 0; k < 36; k++) {
      const a = rngNext(rng) * TAU;
      const r = 1.5 + rngNext(rng) * (opts.spread || 9);
      const x = near.x + Math.cos(a) * r;
      const z = near.z + Math.sin(a) * r;
      const c0 = clampToIsland(x, z, 2.8);
      const p = resolveObstacles(c0.x, c0.z, 0.55, obstacles);
      const crowded = state.citizens.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 0.9);
      if (!crowded && distToRiver(p.x, p.z) > 1.2) {
        pos = p;
        break;
      }
    }
    if (!pos) pos = clampToIsland(near.x, near.z, 2.8);
  }
  const idx = state.citizens.length;
  const id = state.nextCitizenId++;
  let name = NAMES[(id - 1) % NAMES.length];
  if (state.citizens.some((c) => c.name === name)) name = NAMES[(id + 11) % NAMES.length];
  if (state.citizens.some((c) => c.name === name)) name = NAMES[(id + 29) % NAMES.length];
  const homeA = rngNext(rng) * TAU;
  const homeR = 12 + rngNext(rng) * 12;
  const hc = clampToIsland(PLAZA.x + Math.cos(homeA) * homeR, PLAZA.z + Math.sin(homeA) * homeR, 3.2);
  const hr = resolveObstacles(hc.x, hc.z, 0.6, obstacles);
  const c = {
    id,
    name,
    slot: idx,
    state: 'ai',
    role: opts.role || pickRole(idx, state.eraIndex),
    skyIsle: -1,
    x: pos.x,
    z: pos.z,
    y: heightAt(state, pos.x, pos.z),
    heading: rngNext(rng) * TAU,
    targetHeading: 0,
    phase: rngNext(rng) * 10,
    seed: rngNext(rng) * 10,
    moving: false,
    lastX: pos.x,
    lastZ: pos.z,
    speed: 2.0 + rngNext(rng) * 1.15,
    tx: pos.x,
    tz: pos.z,
    wait: rngNext(rng) * 2,
    status: 'New to the world',
    going: '',
    at: '',
    routine: '',
    social: rngNext(rng),
    mood: 64 + rngNext(rng) * 22,
    bodyIdx: (idx + ((rngNext(rng) * 3) | 0)) % BODY_COLOR_COUNT,
    skinIdx: (idx + ((rngNext(rng) * 3) | 0)) % SKIN_COLOR_COUNT,
    cloakIdx: (idx + ((rngNext(rng) * 2) | 0)) % CLOAK_COLOR_COUNT,
    glowIdx: (idx + ((rngNext(rng) * 2) | 0)) % GLOW_COLOR_COUNT,
    home: { x: hr.x, z: hr.z },
    age: (rngNext(rng) * 30 + 16) | 0,
  };
  if (typeof opts.age === 'number' && Number.isFinite(opts.age)) c.age = opts.age;
  prepareCitizen(state, c);
  state.citizens.push(c);
  return c;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {number} [count]
 */
export function spawnPopulation(state, rng, count = 18) {
  for (let i = 0; i < count; i++) {
    const c = makeCitizen(state, rng, { near: { x: PLAZA.x, z: PLAZA.z }, spread: i < 9 ? 6.0 : 16.0 });
    c.role = pickRole(i, 0);
    c.wait = rngNext(rng) * 3.5;
    if (i === 0) {
      c.x = PLAZA.x + 2.2;
      c.z = PLAZA.z + 1.4;
      const p = resolveObstacles(c.x, c.z, 0.55, obstaclesFor(0));
      c.x = p.x;
      c.z = p.z;
      c.y = heightAt(state, c.x, c.z);
      c.lastX = c.x;
      c.lastZ = c.z;
    }
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} era
 */
export function onEra(state, era) {
  const rng = { s: state.citizenRng | 0 };
  state.citizens.forEach((c, i) => {
    if (c.state !== 'ai' || c.skyIsle >= 0) return;
    c.role = pickRole(i, era);
    c.routine = '';
    c.wait = rngNext(rng) * 2;
  });
  state.citizenRng = rng.s;
}

/**
 * @param {{ s: number }} rng
 * @param {{ x: number, z: number }} s
 * @param {{ x: number, z: number, r: number }[]} obstacles
 */
function takeSpot(rng, s, obstacles) {
  const jx = (rngNext(rng) - 0.5) * 1.6;
  const jz = (rngNext(rng) - 0.5) * 1.6;
  const q = clampToIsland(s.x + jx, s.z + jz, 3.0);
  return resolveObstacles(q.x, q.z, 0.55, obstacles);
}

/**
 * @param {{ s: number }} rng
 * @param {{ x: number, z: number }[]|undefined} pool
 * @param {{ x: number, z: number }} c
 */
function pickNearest(rng, pool, c) {
  if (!pool || !pool.length) return null;
  let best = null;
  let bd = 1e9;
  const n = Math.min(pool.length, 3);
  for (let k = 0; k < n; k++) {
    const s = pool[(rngNext(rng) * pool.length) | 0];
    const d = Math.hypot(s.x - c.x, s.z - c.z);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {{ id: number, x: number, z: number, role: string }} c
 */
function chooseSpot(state, rng, c) {
  const layout = createLayout();
  const ws = layout.workSpots;
  const info = ROLE_INFO[c.role] || ROLE_INFO.Forager;
  let pool = ws[info.spot] || ws.plaza;
  if (info.spot === 'forest') {
    const planted = [];
    for (const grove of state.plantedForests || []) {
      for (const tree of grove.trees || []) planted.push(tree);
    }
    const cleared = state.clearedLand || [];
    pool = (ws.forest || []).concat(planted).filter((spot) => !cleared.some((patch) => Math.hypot(patch.x - spot.x, patch.z - spot.z) < (patch.radius || 0)));
  }
  if (info.spot === 'fields') {
    pool = (ws.fields || []).concat(state.farms || []);
  }
  if (info.spot === 'fields' && (state.eraIndex < 1 || !pool || pool.length === 0)) {
    pool = ws.forest.length ? ws.forest : ws.plaza;
  }
  if (!pool || !pool.length) pool = ws.plaza;
  const obstacles = obstaclesFor(state.eraIndex);
  if (info.spot === 'build') {
    const open = layout.buildings.filter((b) => b.unlockEra <= state.eraIndex);
    if (open.length) {
      let b = open[(c.id * 7) % open.length];
      for (let k = 0; k < 3; k++) {
        const cand = open[(rngNext(rng) * open.length) | 0];
        if (Math.hypot(cand.x - c.x, cand.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z)) b = cand;
      }
      const q = clampToIsland(b.x + Math.sin(b.rot) * 3.6, b.z + Math.cos(b.rot) * 3.6, 3.0);
      return resolveObstacles(q.x, q.z, 0.55, obstacles);
    }
    pool = ws.plaza;
  }
  if (info.spot === 'market' && ws.market && ws.market.length) pool = ws.market;
  const s = pickNearest(rng, pool, c) || pickFrom(rng, /** @type {string[]} */ (pool));
  return takeSpot(rng, s, obstacles);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {{ x: number, z: number }} c
 */
function leisureSpot(state, rng, c) {
  const ws = createLayout().workSpots;
  const pool = (ws.market && ws.market.length ? ws.market : []).concat(ws.plaza || []);
  const s = pickNearest(rng, pool, c);
  return takeSpot(rng, s || { x: PLAZA.x, z: PLAZA.z }, obstaclesFor(state.eraIndex));
}

/**
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {Record<string, any>} c
 * @param {string} phase
 */
function pickTarget(state, rng, c, phase) {
  if (phase === 'sleep') {
    c.tx = c.home.x;
    c.tz = c.home.z;
    const rest = copyForPhase('sleep');
    c.routine = 'sleep';
    c.going = rest.go;
    c.at = rest.at;
    c.status = c.going;
    c.wait = 0;
    return;
  }
  if (phase === 'leisure') {
    const p = leisureSpot(state, rng, c);
    c.tx = p.x;
    c.tz = p.z;
    c.routine = 'leisure';
    c.going = pickFrom(rng, LEISURE_GO);
    c.at = pickFrom(rng, LEISURE_AT);
    c.status = c.going;
    c.wait = 0;
    return;
  }
  const role = c.role || 'Forager';
  const info = ROLE_INFO[role] || ROLE_INFO.Forager;
  const p = chooseSpot(state, rng, c);
  c.tx = p.x;
  c.tz = p.z;
  c.routine = role;
  c.going = info.go;
  c.at = info.at;
  c.status = c.going;
  c.wait = 0;
}

/**
 * Send a citizen to the work spot for their current calling. The AI work
 * routine reaches this through `performAction('work')`.
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {Record<string, any>} c
 * @returns {Record<string, any>}
 */
export function sendToWork(state, rng, c) {
  pickTarget(state, rng, c, 'work');
  return c;
}

/**
 * Send a citizen home to rest. The AI sleep phase reaches this through the
 * quiet `sleep` action.
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {Record<string, any>} c
 * @returns {Record<string, any>}
 */
export function sendToSleep(state, rng, c) {
  pickTarget(state, rng, c, 'sleep');
  return c;
}

/**
 * Send a citizen to a market or plaza leisure spot. The AI leisure phase
 * reaches this through the quiet `leisure` action.
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {Record<string, any>} c
 * @returns {Record<string, any>}
 */
export function sendToLeisure(state, rng, c) {
  pickTarget(state, rng, c, 'leisure');
  return c;
}

/**
 * @param {import('./state.js').SimState} state
 */
function movementObstacles(state) {
  const base = obstaclesFor(state.eraIndex);
  const grown = state.grownBuildings;
  if (!grown || !grown.length) return base;
  return base.concat(grown.map((b) => ({ x: b.x, z: b.z, r: b.radius || 2.15 })));
}

/**
 * Pick the next routine target. Work, sleep, and leisure all go through the
 * shared action doorway. The quiet `sleep` and `leisure` actions and the AI
 * `work` pick pass an empty event list: the chronicle line is for the
 * possessed citizen, not for every AI pick.
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {Record<string, any>} c
 * @param {string} phase
 */
function chooseRoutine(state, rng, c, phase) {
  if (phase === 'work') {
    // A calling can nudge an AI citizen into a trade, and low tribe food can
    // push a bold or crafty citizen to steal before the work routine runs.
    tryAiVocation(state, rng, c);
    tryAiCrime(state, rng, c);
    if (trySocialize(state, rng, c)) return;
  }
  const id = phase === 'sleep' || phase === 'leisure' ? phase : 'work';
  const result = performAction(state, c, id, rng, []);
  if (result.applied) return;
  pickTarget(state, rng, c, phase);
}

/**
 * Quiet hash roll for an AI choice. It uses the world seed, the citizen id,
 * a salt, and the step count, so no RNG stream moves. Chances live in
 * `data/ai-actions.json`.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 * @param {number} salt
 * @param {number} chance 0..1
 * @returns {boolean}
 */
function aiRoll(state, c, salt, chance) {
  if (!(chance > 0)) return false;
  const tick = Math.floor(state.elapsed * 60) % 100000;
  return personaHash(state.seed, c.id, salt + tick) < Math.min(1, chance);
}

/**
 * Let an AI citizen whose calling maps to a trade adopt it through the shared
 * `vocation` action. The pick stays quiet (empty event list). A citizen
 * already in a trade, the player, and a calling with no mapped trade are
 * skipped.
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {Record<string, any>} c
 * @returns {boolean} true when the citizen took up a trade
 */
export function tryAiVocation(state, rng, c) {
  if (!c || c.state === 'player' || c.career) return false;
  const job = careerForRole(c.role);
  if (!job) return false;
  if (!aiRoll(state, c, 2100, Number(AI_CHOICE_RULES.vocationChance) || 0)) return false;
  const result = performAction(state, c, 'vocation', rng, [], { career: job.id });
  return result.applied;
}

/**
 * Let a hungry AI citizen with a bold or crafty trait try a crime through the
 * shared `burglary` or `theft` action when their tribe's food is below the
 * table threshold. The pick stays quiet; the shared action still moves real
 * stock, hits the pair's relation, and warns nearby witnesses.
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {Record<string, any>} c
 * @returns {boolean} true when a crime applied
 */
export function tryAiCrime(state, rng, c) {
  if (!c || c.state === 'player' || !c.civId || !Array.isArray(state.civs)) return false;
  const rules = AI_CHOICE_RULES.crime || {};
  const civ = state.civs.find((row) => row.id === c.civId);
  if (!civ || !civ.stock) return false;
  const foodBelow = Number(rules.foodBelow) || 0;
  if (!(foodBelow > 0) || !(civ.stock.food < foodBelow)) return false;
  const traits = Array.isArray(rules.traits) ? rules.traits : [];
  if (traits.length && !(Array.isArray(c.traits) && c.traits.some((t) => traits.includes(t)))) return false;
  let id = null;
  if (aiRoll(state, c, 2500, Number(rules.burglaryChance) || 0)) id = 'burglary';
  else if (aiRoll(state, c, 2700, Number(rules.theftChance) || 0)) id = 'theft';
  if (!id) return false;
  const result = performAction(state, c, id, rng, []);
  return result.applied;
}

/**
 * Traits nudge the work routine toward a socialize break. The roll uses the
 * seed-and-id hash with the step count, so no RNG stream moves, and the AI
 * pick stays quiet (empty event list). A successful roll becomes `befriend`
 * with `befriendChance`, falling back to `socialize`. Succeeds only when
 * someone is in reach; otherwise the citizen goes to work as usual.
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {Record<string, any>} c
 * @returns {boolean}
 */
export function trySocialize(state, rng, c) {
  const chance = socialChanceFor(c);
  if (chance <= 0) return false;
  if (!aiRoll(state, c, 1000, chance)) return false;
  let result = null;
  if (aiRoll(state, c, 2300, Number(AI_CHOICE_RULES.befriendChance) || 0)) {
    result = performAction(state, c, 'befriend', rng, []);
  }
  if (!result || !result.applied) result = performAction(state, c, 'socialize', rng, []);
  if (!result.applied) return false;
  c.routine = c.role;
  c.tx = c.x;
  c.tz = c.z;
  c.going = 'Looking for good company';
  c.at = 'Trading news with neighbours';
  c.status = c.at;
  // A finished talk uses the work wait. Leaving wait at 0 re-rolls socialize
  // on the next step and can talk every frame while a neighbour stays close.
  c.wait = waitForPhase('work', rngNext(rng));
  return true;
}

function updateAI(state, rng, c, dt, phase, events) {
  if (c.skyIsle >= 0) {
    stepSkyResident(state, rng, c, dt);
    stepNeeds(state, c, dt);
    updateMood(c, dt, techMoodBonus(state));
    return;
  }
  const wanted = phase === 'sleep' ? 'sleep' : phase === 'leisure' ? 'leisure' : (c.role || 'Forager');
  if (c.routine !== wanted) chooseRoutine(state, rng, c, phase);
  const infoNow = ROLE_INFO[c.role] || ROLE_INFO.Forager;
  let aimX = c.tx;
  let aimZ = c.tz;
  let bonus = 1;
  const visitAim = skyVisitAim(state, c);
  if (visitAim) {
    aimX = visitAim.x;
    aimZ = visitAim.z;
  } else {
    const trip = Math.hypot(c.tx - c.x, c.tz - c.z);
    if (c.state !== 'player' && state.roads && prefersRoad(infoNow.spot, phase, trip)) {
      const aim = roadAim(c.x, c.z, c.tx, c.tz, state.roads);
      aimX = aim.x;
      aimZ = aim.z;
      bonus = roadSpeedScale(aim.onRoad);
    }
  }
  const dx = aimX - c.x;
  const dz = aimZ - c.z;
  const dist = Math.hypot(dx, dz);
  const obstacles = movementObstacles(state);
  if (dist > 0.42) {
    const sp = c.speed * speedScaleForPhase(phase) * bonus;
    const step = Math.min(dist, sp * dt);
    let nx = c.x + (dx / dist) * step;
    let nz = c.z + (dz / dist) * step;
    const p = resolveObstacles(nx, nz, 0.42, obstacles);
    const q = clampToIsland(p.x, p.z, 2.4);
    c.x = q.x;
    c.z = q.z;
    c.y = heightAt(state, c.x, c.z);
    c.targetHeading = Math.atan2(dx, dz);
    c.status = c.going;
    c.wait = 0;
  } else {
    c.status = c.at;
    if (c.wait <= 0) c.wait = waitForPhase(phase, rngNext(rng));
    c.wait -= dt;
    if (c.wait <= 0) chooseRoutine(state, rng, c, phase);
  }
  if (visitAim && Math.hypot(visitAim.x - c.x, visitAim.z - c.z) <= visitAim.reach) {
    if (arriveAtSkyport(state, c, events)) {
      stepNeeds(state, c, dt);
      updateMood(c, dt, techMoodBonus(state));
      return;
    }
  }
  let diff = c.targetHeading - c.heading;
  while (diff > Math.PI) diff -= TAU;
  while (diff < -Math.PI) diff += TAU;
  c.heading += diff * Math.min(1, dt * 7);
  stepNeeds(state, c, dt);
  updateMood(c, dt, techMoodBonus(state));
}

/**
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 */
function sendHome(state, c) {
  const q = resolveObstacles(PLAZA.x + 2.2, PLAZA.z + 1.8, 0.55, obstaclesFor(state.eraIndex));
  c.skyIsle = -1;
  c.x = q.x;
  c.z = q.z;
  c.y = heightAt(state, c.x, c.z);
  c.lastX = c.x;
  c.lastZ = c.z;
  c.tx = c.x;
  c.tz = c.z;
  c.moving = false;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>|null} c
 * @param {boolean} on
 */
export function setPlayer(state, c, on) {
  if (!c) return;
  c.state = on ? 'player' : 'ai';
  if (on) {
    // Assuming a life on a sky isle (resident or visitor) brings the citizen
    // to the main isle. Their x/z would otherwise stay at the far sky isle's
    // world point while skyIsle is cleared, leaving them off the map.
    if (c.skyIsle >= 0) sendHome(state, c);
    c.skyIsle = -1;
    clearSkyVisit(c);
    c.y = heightAt(state, c.x, c.z);
  } else {
    if (c.skyIsle >= 0) sendHome(state, c);
    clearSkyVisit(c);
    c.routine = '';
    c.wait = 0;
    c.tx = c.x;
    c.tz = c.z;
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 * @param {number} dirX
 * @param {number} dirZ
 * @param {number} dt
 * @param {number} [speed]
 */
export function movePlayer(state, c, dirX, dirZ, dt, speed = MOVE_SPEED) {
  const len = Math.hypot(dirX, dirZ);
  if (len < 0.01 || !c) return false;
  dirX /= len;
  dirZ /= len;
  const nx = c.x + dirX * speed * dt;
  const nz = c.z + dirZ * speed * dt;
  if (c.skyIsle >= 0) {
    const pose = poseOn(c.skyIsle, state);
    if (!pose) return false;
    const q = skyClampToIsland(c.skyIsle, nx, nz, 1.8, pose);
    c.x = q.x;
    c.z = q.z;
    c.y = skySurfaceAt(c.skyIsle, c.x, c.z, pose);
  } else {
    const p = resolveObstacles(nx, nz, 0.42, obstaclesFor(state.eraIndex));
    const q = clampToIsland(p.x, p.z, 2.2);
    c.x = q.x;
    c.z = q.z;
    c.y = heightAt(state, c.x, c.z);
  }
  c.lastX = c.x;
  c.lastZ = c.z;
  c.heading = Math.atan2(dirX, dirZ);
  c.targetHeading = c.heading;
  return true;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {{ mood?: number }} [opts]
 */
export function applyArea(state, x, z, radius, opts = {}) {
  let count = 0;
  for (const c of state.citizens) {
    if (c.skyIsle >= 0) continue;
    if (Math.hypot(c.x - x, c.z - z) <= radius) {
      if (opts.mood) c.mood = clamp(c.mood + opts.mood, 5, 100);
      count++;
    }
  }
  return count;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 */
export function strikeAt(state, x, z, radius) {
  /** @type {Record<string, any>[]} */
  const killed = [];
  for (let i = state.citizens.length - 1; i >= 0; i--) {
    const c = state.citizens[i];
    if (c.skyIsle >= 0) continue;
    const d = Math.hypot(c.x - x, c.z - z);
    if (d <= radius) {
      killed.push(c);
      state.citizens.splice(i, 1);
    } else if (d <= radius * 2.6 && c.state !== 'player') {
      c.mood = clamp(c.mood - 28, 5, 100);
    }
  }
  return killed;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 */
export function talk(state, c) {
  let best = null;
  let bd = 3.6;
  for (const o of state.citizens) {
    if (o === c || o.skyIsle !== c.skyIsle) continue;
    const d = Math.hypot(o.x - c.x, o.z - c.z);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  if (!best) return null;
  best.mood = clamp(best.mood + 15, 5, 100);
  c.mood = clamp(c.mood + 8, 5, 100);
  remember(c, { kind: 'talk', day: state.day, elapsed: state.elapsed, withId: best.id, text: c.name + ' talked with ' + best.name });
  remember(best, { kind: 'talk', day: state.day, elapsed: state.elapsed, withId: c.id, text: best.name + ' talked with ' + c.name });
  return best;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} [maxDist]
 */
export function nearestBloom(state, x, z, maxDist = 3.0) {
  let best = -1;
  let bd = maxDist;
  state.blooms.forEach((b, i) => {
    if (!b.active) return;
    const d = Math.hypot(b.x - x, b.z - z);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/**
 * @param {Record<string, any>} c
 * @param {number} dt
 */
function present(c, dt) {
  const moved = Math.hypot(c.x - c.lastX, c.z - c.lastZ);
  c.moving = moved > 0.002;
  c.phase += c.moving ? moved * 4.2 : dt * 0.6;
  c.lastX = c.x;
  c.lastZ = c.z;
}

/**
 * A possessed citizen on a sky isle does not walk while standing still, but the
 * isle pose bobs. Sample `y` from the pose the step has already settled on.
 * @param {import('./state.js').SimState} state
 */
export function sampleSkyHeights(state) {
  for (const c of state.citizens) {
    if (c.skyIsle < 0) continue;
    const pose = poseOn(c.skyIsle, state);
    if (!pose) continue;
    c.y = skySurfaceAt(c.skyIsle, c.x, c.z, pose);
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {import('./commands.js').SimEvent[]} events
 */
export function stepCitizens(state, dt, events) {
  const rng = { s: state.citizenRng | 0 };
  const phase = phaseForTod(state.tod);
  for (const c of state.citizens) {
    // Citizens on a god task are walked by `sim/tasks.js`. Needs and mood
    // still drift, because the life rules apply to every living AI citizen.
    if (c.state === 'ai' && !c.taskId) updateAI(state, rng, c, dt, phase, events);
    else if (c.state === 'ai' && c.taskId) {
      stepNeeds(state, c, dt);
      updateMood(c, dt, techMoodBonus(state));
    }
  }
  state.spawnTimer -= dt;
  const cap = populationCap(state);
  const mainCount = state.citizens.filter(countsForMainCap).length;
  const canGrow = state.phase === 'playing' && state.food > 18;
  if (canGrow && mainCount < cap && state.spawnTimer <= 0) {
    const c = makeCitizen(state, rng, {
      near: {
        x: PLAZA.x + (rngNext(rng) - 0.5) * 10,
        z: PLAZA.z + (rngNext(rng) - 0.5) * 10,
      },
      spread: 12.5,
      age: 0,
    });
    c.role = pickRole(state.citizens.length, state.eraIndex);
    c.status = 'A new life awakens';
    c.routine = '';
    remember(c, { kind: 'birth', day: state.day, elapsed: state.elapsed, text: c.name + ' was born' });
    state.spawnTimer = 5.0 + rngNext(rng) * 3.5;
    events.push({
      type: 'birth',
      name: c.name,
      role: c.role,
      eraName: ERAS[state.eraIndex].name,
      citizenId: c.id,
      civId: c.civId,
    });
  }
  if (mainCount >= cap && state.spawnTimer < 0) state.spawnTimer = 0;
  for (const c of state.citizens) present(c, dt);
  state.citizenRng = rng.s;
}
