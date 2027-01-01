import assert from 'node:assert/strict';
import {
  CARRY_MAX,
  DAY_LENGTH,
  ERAS,
  FIXED_DT,
  INITIAL_DAY,
  INITIAL_FAITH,
  INITIAL_FOOD,
  INITIAL_TOD,
  BASELINE_POWER_LIST,
  POWER_LIST,
  POWERS,
} from '../../sim/constants.js';
import { applyCommand } from '../../sim/commands.js';
import { CITIZEN_CAP, findCitizen, targetPopulation } from '../../sim/citizens.js';
import { placeAtShrine, placeAtSkyport, placeNear } from '../../sim/place.js';
import {
  BODY_COLOR_COUNT,
  CLOAK_COLOR_COUNT,
  GLOW_COLOR_COUNT,
  ROLE_INFO,
  SKIN_COLOR_COUNT,
} from '../../sim/roles.js';
import { poseOn, skyClampToIsland } from '../../sim/sky.js';
import { createLayout } from '../../sim/layout.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import { PLAZA, groundHeight, radiusAt } from '../../sim/terrain.js';

/**
 * Two simulated minutes. One in-game day is 170s, so this crosses work,
 * leisure, and sleep, and the active script has time to open the sky.
 * The two-minute window ends before warEarliest and the first disaster
 * (150s and 170s in data/civs.json and data/disasters.json). Society deaths
 * do not land in this run. A meteor impact is still the only removal here.
 * The three-day band is test/sim/societies.test.js.
 * At the birth cap `spawnTimer` is held at 0. Under the cap it may still go
 * negative when a birth does not run, such as while food is at or under 18.
 */
export const STEPS = 2 * 60 * 60;

export const QUIET_SEEDS = [7, 11];
export const ACTIVE_SEEDS = [7, 3];

/**
 * @param {number} steps
 */
function expectedClock(steps) {
  let tod = INITIAL_TOD;
  let day = INITIAL_DAY;
  let elapsed = 0;
  for (let i = 0; i < steps; i++) {
    elapsed += FIXED_DT;
    tod += FIXED_DT / DAY_LENGTH;
    if (tod >= 1) {
      tod -= 1;
      day += 1;
    }
  }
  return { tod, day, elapsed };
}

/**
 * @param {number} tod
 */
function schedulePhase(tod) {
  const hour = tod * 24;
  if (hour < 6 || hour > 20.8) return 'sleep';
  if (hour >= 17.2) return 'leisure';
  return 'work';
}

/**
 * @param {number} x
 * @param {number} z
 * @param {number} margin
 */
function insideMain(x, z, margin) {
  const r = Math.hypot(x, z);
  const limit = Math.max(4, radiusAt(Math.atan2(z, x)) - margin);
  return r <= limit + 1e-4;
}

/**
 * @param {number} index
 * @param {number} x
 * @param {number} z
 * @param {number} skyBlend
 * @param {number} elapsed
 */
function insideSky(index, x, z, state) {
  const pose = poseOn(index, state);
  if (!pose) return false;
  const q = skyClampToIsland(index, x, z, 1.8, pose);
  return Math.hypot(q.x - x, q.z - z) <= 1e-3;
}

/**
 * @param {unknown} value
 * @param {string} path
 * @param {number} step
 */
function assertFiniteTree(value, path, step) {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `step ${step} ${path} is not finite`);
    return;
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) assertFiniteTree(value[i], `${path}[${i}]`, step);
    return;
  }
  assert.equal(typeof value, 'object', `step ${step} ${path}`);
  assert.equal(Object.getPrototypeOf(value), Object.prototype, `step ${step} ${path} prototype`);
  for (const key of Object.keys(/** @type {Record<string, unknown>} */ (value))) {
    assertFiniteTree(/** @type {Record<string, unknown>} */ (value)[key], `${path}.${key}`, step);
  }
}

/**
 * @param {import('../../sim/state.js').SimState} state
 */
function farthestMain(state) {
  let best = state.citizens[0];
  let score = -1;
  for (const c of state.citizens) {
    if (c.skyIsle >= 0) continue;
    const d = Math.hypot(c.x - PLAZA.x, c.z - PLAZA.z);
    if (d > score) {
      score = d;
      best = c;
    }
  }
  return best;
}

/**
 * @param {import('../../sim/state.js').SimState} state
 * @param {number} [avoidId]
 */
function nearestAi(state, avoidId = 0) {
  let best = null;
  let score = Infinity;
  for (const c of state.citizens) {
    if (c.state !== 'ai' || c.id === avoidId || c.skyIsle >= 0) continue;
    const d = Math.hypot(c.x - PLAZA.x, c.z - PLAZA.z);
    if (d < score) {
      score = d;
      best = c;
    }
  }
  return best;
}

/**
 * @param {import('../../sim/state.js').SimState} state
 * @param {number} step
 * @param {{
 *   ids: Set<number>,
 *   ages: Map<number, number>,
 *   positions: Map<number, { x: number, z: number, skyIsle: number }>,
 *   count: number,
 *   eraIndex: number,
 *   shrineCount: number,
 *   pilgrimDone: boolean,
 *   blooms: { id: number, x: number, z: number, y: number }[],
 * }} before
 * @param {object[]} events
 * @param {{ sawSleep: boolean, sawLeisure: boolean, sawWork: boolean }} phases
 */
function assertHealthy(state, step, before, events, phases) {
  if (step % 60 === 0 || step === STEPS - 1) assertFiniteTree(state, '$', step);

  assert.equal(state.phase, 'playing', `step ${step} phase`);
  assert.ok(state.mode === 'god' || state.mode === 'watch' || state.mode === 'possess', `step ${step} mode`);
  assert.ok(state.eraIndex >= before.eraIndex && state.eraIndex <= ERAS.length - 1, `step ${step} era`);
  assert.equal(Number.isInteger(state.eraIndex), true, `step ${step} era integer`);
  const need = ERAS[state.eraIndex].need;
  assert.ok(state.progress >= -1e-9, `step ${step} progress floor`);
  if (state.eraIndex < ERAS.length - 1) assert.ok(state.progress < need + 1e-6, `step ${step} progress ${state.progress} need ${need}`);
  else assert.ok(state.progress <= need + 1e-6, `step ${step} future progress`);

  const eraEvents = events.filter((ev) => ev.type === 'era');
  assert.equal(state.eraIndex - before.eraIndex, eraEvents.length, `step ${step} era events`);
  if (state.eraIndex >= 2) assert.equal(state.skyOpen, true, `step ${step} sky`);
  else assert.equal(state.skyOpen, false, `step ${step} sky still closed`);
  if (state.skyOpen) assert.ok(state.skyBlend > 0 && state.skyBlend <= 1, `step ${step} blend`);
  else assert.equal(state.skyBlend, 0, `step ${step} blend closed`);

  assert.ok(state.tod >= 0 && state.tod < 1, `step ${step} tod`);
  assert.ok(Number.isInteger(state.day) && state.day >= 1, `step ${step} day`);
  assert.ok(state.food >= 0 && state.food <= 120, `step ${step} food ${state.food}`);
  assert.ok(state.faith >= 0 && state.faith <= 100, `step ${step} faith ${state.faith}`);
  assert.ok(Number.isInteger(state.carried) && state.carried >= 0 && state.carried <= CARRY_MAX, `step ${step} carried`);
  assert.ok(state.rainTime >= -1e-9 && state.rainTime <= 15 + 1e-9, `step ${step} rain ${state.rainTime}`);
  for (const name of POWER_LIST) {
    const cd = state.cooldowns[name];
    assert.ok(cd >= -1e-9 && cd <= POWERS[name].cd + 1e-9, `step ${step} ${name} cooldown ${cd}`);
  }
  assert.equal(state.pendingMeteors.length, state.meteorCasts - state.meteorImpacts, `step ${step} meteor ledger`);
  assert.ok(state.meteorImpacts >= 0 && state.meteorCasts >= state.meteorImpacts, `step ${step} meteor counts`);
  for (const meteor of state.pendingMeteors) {
    assert.equal(meteor.radius, 6.5, `step ${step} meteor radius`);
    assert.ok(meteor.remaining > 0 && meteor.remaining <= 0.58 + 1e-9, `step ${step} meteor delay`);
  }

  assert.equal(state.skyShrines.length, 4, `step ${step} shrines`);
  const shrineCount = state.skyShrines.filter(Boolean).length;
  assert.equal(state.skyShrineCount, shrineCount, `step ${step} shrine count`);
  assert.ok(shrineCount >= before.shrineCount && shrineCount <= 4, `step ${step} shrine monotonic`);
  if (before.pilgrimDone) assert.equal(state.pilgrimDone, true, `step ${step} pilgrim stayed done`);
  if (state.pilgrimDone) assert.equal(shrineCount, 4, `step ${step} pilgrim shrines`);

  assert.equal(state.blooms.length, before.blooms.length, `step ${step} bloom count`);
  for (let i = 0; i < state.blooms.length; i++) {
    const bloom = state.blooms[i];
    const boot = before.blooms[i];
    assert.equal(bloom.id, boot.id, `step ${step} bloom id`);
    assert.equal(bloom.x, boot.x, `step ${step} bloom x`);
    assert.equal(bloom.z, boot.z, `step ${step} bloom z`);
    assert.equal(bloom.y, boot.y, `step ${step} bloom y`);
    if (bloom.active) assert.equal(bloom.timer, 0, `step ${step} active bloom timer`);
    else assert.ok(bloom.timer > 0 && bloom.timer <= 48 + 1e-6, `step ${step} bloom timer ${bloom.timer}`);
  }

  const cap = targetPopulation(state.eraIndex);
  const mainPop = state.citizens.filter((c) => c.skyIsle < 0).length;
  assert.ok(mainPop <= cap, `step ${step} pop ${mainPop} cap ${cap}`);
  assert.ok(mainPop <= CITIZEN_CAP, `step ${step} mesh cap`);
  assert.ok(mainPop >= 1, `step ${step} empty roster`);

  const ids = new Set();
  let players = 0;
  let onSky = 0;
  const phase = schedulePhase(state.tod);
  for (const c of state.citizens) {
    assert.equal(ids.has(c.id), false, `step ${step} duplicate id ${c.id}`);
    ids.add(c.id);
    assert.ok(Number.isFinite(c.age) && c.age >= 0 && c.age <= 120, `step ${step} age ${c.age}`);
    // Citizens age every step (owner rule: ageing and old-age death from age 0).
    if (before.ages.has(c.id)) assert.ok(c.age > before.ages.get(c.id), `step ${step} age did not grow ${c.id}`);
    assert.ok(c.mood >= 5 && c.mood <= 100, `step ${step} mood ${c.mood}`);
    assert.ok(c.speed >= 2 && c.speed < 3.15, `step ${step} speed`);
    assert.ok(c.state === 'ai' || c.state === 'player', `step ${step} citizen state`);
    assert.ok(c.skyIsle === -1 || (c.skyIsle >= 0 && c.skyIsle <= 3), `step ${step} skyIsle`);
    assert.ok(ROLE_INFO[c.role], `step ${step} role ${c.role}`);
    assert.ok(c.bodyIdx >= 0 && c.bodyIdx < BODY_COLOR_COUNT, `step ${step} body`);
    assert.ok(c.skinIdx >= 0 && c.skinIdx < SKIN_COLOR_COUNT, `step ${step} skin`);
    assert.ok(c.cloakIdx >= 0 && c.cloakIdx < CLOAK_COLOR_COUNT, `step ${step} cloak`);
    assert.ok(c.glowIdx >= 0 && c.glowIdx < GLOW_COLOR_COUNT, `step ${step} glow`);
    assert.ok(Number.isFinite(c.home.x) && Number.isFinite(c.home.z), `step ${step} home`);
    if (c.skyIsle >= 0) {
      onSky += 1;
      if (c.state === 'player') assert.ok(insideSky(c.skyIsle, c.x, c.z, state), `step ${step} sky bounds ${c.id}`);
      else assert.ok(state.skyIslesOpen && state.skyIslesOpen[c.skyIsle], `step ${step} sky resident on closed isle ${c.id}`);
    } else {
      const margin = c.state === 'player' ? 2.2 : 2.4;
      assert.ok(insideMain(c.x, c.z, margin), `step ${step} main bounds ${c.id}`);
      assert.ok(Math.abs(c.y - groundHeight(c.x, c.z)) < 1e-3, `step ${step} height ${c.id}`);
    }
    if (c.state === 'player') players += 1;
    else {
      if (c.skyIsle < 0 && before.ids.has(c.id)) {
        if (phase === 'sleep') {
          assert.equal(c.routine, 'sleep', `step ${step} ${c.name} routine`);
          phases.sawSleep = true;
        } else if (phase === 'leisure') {
          assert.equal(c.routine, 'leisure', `step ${step} ${c.name} routine`);
          phases.sawLeisure = true;
        } else {
          assert.equal(c.routine, c.role, `step ${step} ${c.name} routine ${c.routine}`);
          phases.sawWork = true;
        }
      }
    }
  }
  assert.ok(players <= 1, `step ${step} players ${players}`);
  assert.ok(onSky <= 1 + state.citizens.filter((c) => c.skyIsle >= 0 && c.state !== 'player').length, `step ${step} sky walkers`);
  if (state.mode === 'possess') {
    assert.equal(players, 1, `step ${step} possess without a player`);
    const who = findCitizen(state, state.possessedId);
    assert.ok(who && who.state === 'player', `step ${step} possessed id`);
  } else {
    assert.equal(players, 0, `step ${step} player while ${state.mode}`);
    assert.equal(state.possessedId, 0, `step ${step} possessed id`);
  }

  const impacts = events.filter((ev) => ev.type === 'fx' && ev.kind === 'meteor-impact');
  const removed = [];
  for (const id of before.ids) if (!ids.has(id)) removed.push(id);
  if (removed.length) {
    assert.ok(impacts.length > 0, `step ${step} removed ${removed.join(',')} without a meteor`);
    for (const id of removed) {
      const prev = before.positions.get(id);
      assert.ok(prev && prev.skyIsle < 0, `step ${step} removed sky citizen ${id}`);
      const hit = impacts.some((impact) => Math.hypot(prev.x - impact.x, prev.z - impact.z) <= impact.radius + 0.5);
      assert.ok(hit, `step ${step} citizen ${id} died outside the blast`);
    }
  }
  if (state.citizens.length > before.count) {
    const born = events.some((ev) => ev.type === 'birth');
    const settled = state.citizens.some((c) => c.skyIsle >= 0 && !before.ids.has(c.id));
    assert.ok(born || settled, `step ${step} population grew without a birth`);
  }
  let maxId = 0;
  for (const id of ids) if (id > maxId) maxId = id;
  assert.equal(state.nextCitizenId, maxId + 1, `step ${step} next id`);
}

/**
 * @param {import('../../sim/state.js').SimState} state
 * @param {{ id: number, x: number, z: number, y: number }[]} bootBlooms
 * @param {Map<number, number>} ages
 */
function snapshot(state, bootBlooms, ages) {
  for (const c of state.citizens) if (!ages.has(c.id)) ages.set(c.id, c.age);
  return {
    ids: new Set(state.citizens.map((c) => c.id)),
    ages,
    positions: new Map(state.citizens.map((c) => [c.id, { x: c.x, z: c.z, skyIsle: c.skyIsle }])),
    count: state.citizens.length,
    eraIndex: state.eraIndex,
    shrineCount: state.skyShrineCount,
    pilgrimDone: state.pilgrimDone,
    blooms: bootBlooms,
  };
}

/**
 * @param {number} seed
 * @param {number} steps
 */
export function runQuiet(seed, steps) {
  let state = createInitialState(seed);
  const bootBlooms = state.blooms.map((b) => ({ id: b.id, x: b.x, z: b.z, y: b.y }));
  const origins = new Map(state.citizens.map((c) => [c.id, { x: c.x, z: c.z }]));
  const traveled = new Map(state.citizens.map((c) => [c.id, 0]));
  const ages = new Map();
  const phases = { sawSleep: false, sawLeisure: false, sawWork: false };
  for (let i = 0; i < steps; i++) {
    const before = snapshot(state, bootBlooms, ages);
    const stepped = stepSim(state, i === 0 ? [{ type: 'begin' }] : [], FIXED_DT);
    state = stepped.state;
    for (const c of state.citizens) {
      const origin = origins.get(c.id);
      if (!origin) continue;
      const distance = Math.hypot(c.x - origin.x, c.z - origin.z);
      if (distance > traveled.get(c.id)) traveled.set(c.id, distance);
    }
    assertHealthy(state, i, before, stepped.events, phases);
    assert.equal(state.rainTime, 0, `quiet rain at ${i}`);
    assert.equal(state.meteorCasts, 0, `quiet meteor at ${i}`);
    assert.equal(state.citizens.filter((c) => c.skyIsle < 0).length, 18, `quiet pop at ${i}`);
    assert.equal(state.eraIndex, 0, `quiet era at ${i}`);
  }
  for (const [id, distance] of traveled) {
    assert.ok(findCitizen(state, id), `quiet citizen ${id} vanished`);
    // Sleep walks them home, so the final point can sit near the start.
    assert.ok(distance > 1, `quiet citizen ${id} never left home (${distance})`);
  }
  const clock = expectedClock(steps);
  assert.ok(Math.abs(state.tod - clock.tod) < 1e-8, 'quiet tod');
  assert.equal(state.day, clock.day);
  assert.ok(Math.abs(state.elapsed - clock.elapsed) < 1e-6, 'quiet elapsed');
  assert.ok(state.food > INITIAL_FOOD && state.food <= 120, `quiet food ${state.food}`);
  // Calling yields and institution bonuses can lift faith past the 56 reference.
  assert.ok(state.faith > INITIAL_FAITH && state.faith <= 100, `quiet faith ${state.faith}`);
  assert.equal(phases.sawWork, true);
  assert.equal(phases.sawLeisure, true);
  assert.equal(phases.sawSleep, true);
  return state;
}

/**
 * @param {number} seed
 * @param {number} steps
 */
export function runActive(seed, steps) {
  let state = createInitialState(seed);
  const bootBlooms = state.blooms.map((b) => ({ id: b.id, x: b.x, z: b.z, y: b.y }));
  const ages = new Map();
  const phases = { sawSleep: false, sawLeisure: false, sawWork: false };
  const targeted = farthestMain(state);
  const targetedId = targeted.id;
  const fieldAim = createLayout().fields[0];
  let skyId = 0;
  let walkId = 0;
  let carrierId = 0;
  let gatheredId = -1;
  let sawBloomInactive = false;
  let sawBloomRespawn = false;
  let sawReleaseOnSky = false;
  let sawPilgrimRelease = false;
  let pilgrimStage = 0;
  let pilgrimId = 0;
  /** @type {Record<string, number>} */
  const casts = { bless: 0, harvest: 0, meteor: 0, rain: 0 };

  for (let i = 0; i < steps; i++) {
    /** @type {object[]} */
    const commands = [];
    if (i === 0) commands.push({ type: 'begin' });
    const meteorAim = i === 0 ? targeted : { x: 40, z: -20 };
    // The long run still casts only the baseline four. Lightning, New Life, and
    // the other Phase 5 powers have their own tests. Casting them here would
    // add deaths and blooms this regression treats as meteor-only and fixed.
    for (const power of BASELINE_POWER_LIST) {
      if (i === 0 || state.cooldowns[power] <= 0.02) {
        commands.push({
          type: 'cast',
          power,
          // Harvest reads the field records, so aim it at a real field.
          x: power === 'meteor' ? meteorAim.x : power === 'harvest' ? fieldAim.x : 40,
          z: power === 'meteor' ? meteorAim.z : power === 'harvest' ? fieldAim.z : -20,
        });
      }
    }

    if (i === 80) {
      const who = nearestAi(state, targetedId);
      assert.ok(who, 'no citizen to take onto a sky isle');
      skyId = who.id;
      commands.push({ type: 'possess', citizenId: skyId });
      state.eraIndex = Math.max(state.eraIndex, 3);
      state.skyOpen = true;
      state.skyIslesOpen = [true, true, false, false];
      state.skyIsleBlend = [1, 1, 0, 0];
    } else if (i === 81) {
      commands.push({ type: 'travel', isle: 1 });
    } else if (i > 81 && i < 130 && state.mode === 'possess') {
      commands.push({ type: 'move', dx: 0.5, dy: -0.25 });
    } else if (i === 130) {
      const who = findCitizen(state, skyId);
      assert.ok(who && who.skyIsle === 1 && who.state === 'player', 'release did not start on a sky isle');
      commands.push({ type: 'release' });
    } else if (i === 200) {
      const who = nearestAi(state, targetedId);
      assert.ok(who, 'no citizen to possess on the main isle');
      walkId = who.id;
      commands.push({ type: 'possess', citizenId: walkId });
    } else if (i > 200 && i < 260 && state.mode === 'possess') {
      commands.push({ type: 'move', dx: -1, dy: 0.15 });
    } else if (i === 260) {
      commands.push({ type: 'release' });
    } else if (i === 350) {
      const who = nearestAi(state, targetedId);
      assert.ok(who, 'no citizen to gather a bloom');
      carrierId = who.id;
      state = applyCommand(state, { type: 'possess', citizenId: carrierId }).state;
      const bloom = state.blooms.find((b) => b.active);
      assert.ok(bloom, 'no active bloom');
      gatheredId = bloom.id;
      state = placeNear(state, carrierId, bloom.x, bloom.z, 1.6);
      commands.push({ type: 'interact' });
    } else if (i === 351 && state.mode === 'possess') {
      commands.push({ type: 'release' });
    } else if (pilgrimStage === 0 && state.mode !== 'possess' && i > 1000) {
      state.eraIndex = Math.max(state.eraIndex, 5);
      state.skyOpen = true;
      state.skyIslesOpen = [true, true, true, true];
      state.skyIsleBlend = [1, 1, 1, 1];
      const who = nearestAi(state, 0);
      assert.ok(who, 'no pilgrim');
      pilgrimId = who.id;
      state = applyCommand(state, { type: 'possess', citizenId: pilgrimId }).state;
      const placed = placeAtSkyport(state, pilgrimId);
      assert.equal(placed.error, undefined);
      assert.ok(placed.dist <= 5.2, `skyport dist ${placed.dist}`);
      state = placed.state;
      commands.push({ type: 'interact' });
      pilgrimStage = 1;
    } else if (pilgrimStage >= 1 && pilgrimStage <= 4) {
      const index = pilgrimStage - 1;
      const placed = placeAtShrine(state, pilgrimId, index);
      assert.equal(placed.error, undefined, `shrine ${index} ${placed.error}`);
      assert.ok(placed.dist <= 4.4, `shrine dist ${placed.dist}`);
      state = placed.state;
      commands.push({ type: 'interact' });
      pilgrimStage += 1;
    } else if (pilgrimStage === 5) {
      const who = findCitizen(state, pilgrimId);
      assert.ok(who && who.skyIsle === 3 && who.state === 'player', 'pilgrim release left the shrine isle early');
      assert.equal(state.pilgrimDone, true);
      commands.push({ type: 'release' });
      pilgrimStage = 6;
    }

    const before = snapshot(state, bootBlooms, ages);
    const stepped = stepSim(state, commands, FIXED_DT);
    state = stepped.state;
    for (const ev of stepped.events) {
      if (ev.type === 'fx' && casts[ev.kind] !== undefined) casts[ev.kind] += 1;
    }
    assertHealthy(state, i, before, stepped.events, phases);

    if (i === 45) assert.equal(findCitizen(state, targetedId), null, 'targeted meteor missed');
    if (i === 130) {
      const who = findCitizen(state, skyId);
      assert.ok(who, 'sky release removed the citizen');
      assert.equal(who.state, 'ai');
      assert.equal(who.skyIsle, -1);
      assert.equal(state.mode, 'watch');
      assert.equal(state.possessedId, 0);
      assert.ok(Math.hypot(who.x - PLAZA.x, who.z - PLAZA.z) < 8, `sky release landed at ${who.x},${who.z}`);
      sawReleaseOnSky = true;
    }
    if (i === 260) {
      const who = findCitizen(state, walkId);
      assert.ok(who && who.state === 'ai' && who.skyIsle === -1, 'main-isle release');
      assert.equal(state.mode, 'watch');
    }
    if (i === 350) {
      const bloom = state.blooms.find((b) => b.id === gatheredId);
      assert.ok(bloom && bloom.active === false, 'bloom was not gathered');
      assert.equal(state.carried, 1);
      sawBloomInactive = true;
    }
    if (sawBloomInactive && !sawBloomRespawn) {
      const bloom = state.blooms.find((b) => b.id === gatheredId);
      if (bloom && bloom.active) sawBloomRespawn = true;
    }
    if (i > 0 && pilgrimStage === 6 && !sawPilgrimRelease) {
      const who = findCitizen(state, pilgrimId);
      assert.ok(who, 'pilgrim vanished on release');
      assert.equal(who.state, 'ai');
      assert.equal(who.skyIsle, -1);
      assert.equal(state.mode, 'watch');
      assert.ok(Math.hypot(who.x - PLAZA.x, who.z - PLAZA.z) < 8, `pilgrim release landed at ${who.x},${who.z}`);
      sawPilgrimRelease = true;
      pilgrimStage = 7;
    }
  }

  const clock = expectedClock(steps);
  assert.ok(Math.abs(state.tod - clock.tod) < 1e-8, 'active tod');
  assert.equal(state.day, clock.day);
  assert.ok(state.eraIndex >= 2, `era ${state.eraIndex} did not reach Bronze`);
  assert.equal(state.skyOpen, true);
  assert.ok(state.skyBlend > 0.99, `sky blend ${state.skyBlend}`);
  assert.equal(state.pilgrimDone, true);
  assert.equal(state.skyShrineCount, 4);
  assert.ok(state.skyShrines.every(Boolean));
  assert.equal(sawReleaseOnSky, true);
  assert.equal(sawPilgrimRelease, true);
  assert.equal(sawBloomRespawn, true);
  assert.equal(findCitizen(state, targetedId), null);
  assert.ok(casts.bless >= 8 && casts.harvest >= 8 && casts.meteor >= 8 && casts.rain >= 8, JSON.stringify(casts));
  assert.ok(state.meteorImpacts >= 1);
  assert.equal(phases.sawWork && phases.sawLeisure && phases.sawSleep, true);
  return state;
}
