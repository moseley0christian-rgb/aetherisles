import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import skyTable from '../../data/sky.json' with { type: 'json' };
import { applyCommand } from '../../sim/commands.js';
import { ERAS, FIXED_DT } from '../../sim/constants.js';
import { citizenStory } from '../../sim/history.js';
import { createLayout } from '../../sim/layout.js';
import { phaseForTod } from '../../sim/routines.js';
import { loadState, saveState, SAVE_VERSION } from '../../sim/save.js';
import { ISLAND_DEFS, poseOn, skyClampToIsland } from '../../sim/sky.js';
import { SKY_RULES, stepSkyResident } from '../../sim/sky-life.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import { placeAtSkyport } from '../../sim/place.js';
import { gainProgress } from '../../sim/powers.js';
import { PLAZA, radiusAt } from '../../sim/terrain.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

function toEra(state, eraIndex) {
  const events = [];
  while (state.eraIndex < eraIndex) gainProgress(state, ERAS[state.eraIndex].need, events);
  return state;
}

function iron(seed = 7) {
  let state = toEra(playing(seed), 3);
  return stepSim(state, [], FIXED_DT).state;
}

function nextWave(state) {
  const interval = SKY_RULES.visits.interval;
  state.elapsed = Math.floor(state.elapsed / interval) * interval + interval + 0.001;
  return state;
}

describe('sky visits and isle life', () => {
  it('publishes placeholder visits and resident rules', () => {
    assert.equal(SKY_RULES, skyTable);
    assert.match(SKY_RULES.visits._ownerDecision, /\[OWNER DECISION\]/);
    assert.match(SKY_RULES.residents._ownerDecision, /\[OWNER DECISION\]/);
    for (const key of ['interval', 'stay', 'maxVisitors', 'walkReach']) {
      assert.ok(Number.isFinite(SKY_RULES.visits[key]), key);
    }
    for (const key of ['workRadiusMin', 'workWaitMin', 'forageFood', 'socialMood', 'restMood']) {
      assert.ok(Number.isFinite(SKY_RULES.residents[key]), key);
    }
  });

  it('sends one main-isle visitor per wave only after airships unlock', () => {
    let bronze = toEra(playing(7), 2);
    bronze = stepSim(bronze, [], FIXED_DT).state;
    nextWave(bronze);
    bronze = stepSim(bronze, [], FIXED_DT).state;
    assert.equal(bronze.citizens.some((c) => c.visitTarget >= 0), false, 'no visitor before Iron');
    assert.equal(bronze.skyVisitWave, 0);

    let state = iron(7);
    assert.equal(state.eraIndex, 3);
    assert.equal(state.skyIslesOpen[0], true);
    assert.equal(state.skyVisitWave, 0);
    nextWave(state);
    state = stepSim(state, [], FIXED_DT).state;
    const walkers = state.citizens.filter((c) => c.visitTarget >= 0);
    assert.equal(walkers.length, 1, 'one visitor per wave');
    const walker = walkers[0];
    assert.ok(walker.state === 'ai' && walker.skyIsle < 0);
    assert.ok(canVisit(walker.visitTarget));
    assert.equal(walker.visitIsle === undefined || walker.visitIsle < 0, true);
    const row = state.history.find((r) => r.citizenId === walker.id && /sets out for the Skyport/.test(r.text));
    assert.ok(row, 'departure is in the ledger');
    assert.match(row.text, new RegExp('to visit ' + ISLAND_DEFS[walker.visitTarget].name));
    const wave = state.skyVisitWave;
    assert.ok(wave >= 1);

    const again = stepSim(state, [], FIXED_DT).state;
    assert.equal(again.citizens.filter((c) => c.visitTarget >= 0).length, 1, 'same wave sends no second visitor');

    nextWave(again);
    const capped = stepSim(again, [], FIXED_DT).state;
    assert.equal(capped.citizens.filter((c) => c.visitTarget >= 0).length, 1, 'maxVisitors cap holds while one is away');
  });

  it('walks to the Skyport, visits an isle, and returns home', () => {
    let state = iron(7);
    nextWave(state);
    state = stepSim(state, [], FIXED_DT).state;
    const walker = state.citizens.find((c) => c.visitTarget >= 0);
    assert.ok(walker);
    const isle = walker.visitTarget;
    const sp = createLayout().siteByKey.skyport;
    walker.x = sp.x + 6;
    walker.z = sp.z + 6;
    walker.tx = walker.x;
    walker.tz = walker.z;

    let arrived = null;
    for (let i = 0; i < 400 && !arrived; i++) {
      state = stepSim(state, [], FIXED_DT).state;
      const c = state.citizens.find((row) => row.id === walker.id);
      if (c && c.skyIsle === isle) arrived = c;
    }
    assert.ok(arrived, 'walker reached the sky isle');
    assert.equal(arrived.visitIsle, isle);
    assert.ok(Math.abs(arrived.visitUntil - (state.elapsed + SKY_RULES.visits.stay)) < 0.05, 'stay length comes from data');
    assert.equal(arrived.visitTarget, -1);
    assert.ok(insideIsle(isle, arrived.x, arrived.z, state), 'visitor lands on the isle');
    assert.equal(arrived.status, 'Visiting ' + ISLAND_DEFS[isle].name);
    assert.ok(state.history.some((r) => r.citizenId === walker.id && r.text === arrived.name + ' visits ' + ISLAND_DEFS[isle].name));

    const storyBefore = citizenStory(state, walker.id, 30);
    assert.ok(storyBefore.rows.some((r) => /sets out for the Skyport/.test(r.text)));
    assert.ok(storyBefore.rows.some((r) => /visits /.test(r.text)));

    // The visitor wanders on the isle for a while.
    const startX = arrived.x, startZ = arrived.z;
    let moved = 0;
    for (let i = 0; i < 240; i++) {
      state = stepSim(state, [], FIXED_DT).state;
      const c = state.citizens.find((row) => row.id === walker.id);
      moved = Math.max(moved, Math.hypot(c.x - startX, c.z - startZ));
      assert.ok(insideIsle(isle, c.x, c.z, state), 'visitor stays on the isle');
    }
    assert.ok(moved > 0.05, 'visitor moved on the isle');

    state.elapsed = arrived.visitUntil + 0.01;
    state = stepSim(state, [], FIXED_DT).state;
    const back = state.citizens.find((row) => row.id === walker.id);
    assert.ok(back);
    assert.equal(back.skyIsle, -1);
    assert.equal(back.visitIsle, -1);
    assert.equal(back.visitTarget, -1);
    assert.equal(back.routine, expectedRoutine(back, state.tod), 'returning visitor picks the phase routine');
    assert.ok(state.history.some((r) => r.citizenId === walker.id && r.text === back.name + ' returns from ' + ISLAND_DEFS[isle].name + ' to the main isle'));
    const storyAfter = citizenStory(state, walker.id, 30);
    assert.ok(storyAfter.rows.some((r) => /returns from /.test(r.text)));
  });

  it('cancels a visit when the player assumes the visitor', () => {
    let state = iron(7);
    nextWave(state);
    state = stepSim(state, [], FIXED_DT).state;
    const walker = state.citizens.find((c) => c.visitTarget >= 0);
    const possessed = applyCommand(state, { type: 'possess', citizenId: walker.id }).state;
    const who = possessed.citizens.find((c) => c.id === walker.id);
    assert.equal(who.state, 'player');
    assert.equal(who.visitTarget, -1);
    assert.equal(who.visitIsle, -1);
    assert.equal(who.skyIsle, -1);
  });

  it('brings a possessed sky resident or sky visitor back to the main isle', () => {
    const state = iron(7);
    const resident = state.citizens.find((row) => row.civId === 'ashen-court' && row.skyIsle === 0);
    assert.ok(resident);
    assert.ok(Math.hypot(resident.x, resident.z) > 300, 'resident starts on the far sky isle');
    const possessed = applyCommand(state, { type: 'possess', citizenId: resident.id }).state;
    const who = possessed.citizens.find((row) => row.id === resident.id);
    assert.equal(who.state, 'player');
    assert.equal(who.skyIsle, -1);
    assert.ok(Math.hypot(who.x, who.z) <= radiusAt(Math.atan2(who.z, who.x)) - 2.2 + 1e-6, 'possessed resident is on the main isle');
    assert.ok(Math.hypot(who.x - PLAZA.x, who.z - PLAZA.z) < 6, 'possessed resident parks near the plaza');

    // A visitor who reached a sky isle and is then assumed also comes home.
    let visit = iron(7);
    nextWave(visit);
    visit = stepSim(visit, [], FIXED_DT).state;
    const walker = visit.citizens.find((c) => c.visitTarget >= 0);
    assert.ok(walker);
    const placed = placeAtSkyport(visit, walker.id);
    assert.equal(placed.error, undefined);
    visit = stepSim(placed.state, [], FIXED_DT).state;
    const arrived = visit.citizens.find((c) => c.id === walker.id);
    assert.ok(arrived && arrived.skyIsle >= 0 && arrived.visitIsle >= 0, 'visitor reached the sky isle');
    const taken = applyCommand(visit, { type: 'possess', citizenId: walker.id }).state;
    const again = taken.citizens.find((row) => row.id === walker.id);
    assert.equal(again.state, 'player');
    assert.equal(again.skyIsle, -1);
    assert.equal(again.visitIsle, -1);
    assert.ok(Math.hypot(again.x, again.z) <= radiusAt(Math.atan2(again.z, again.x)) - 2.2 + 1e-6, 'possessed visitor is on the main isle');
    assert.ok(Math.hypot(again.x - PLAZA.x, again.z - PLAZA.z) < 6);
  });

  it('sky residents forage, rest, and socialize by phase', () => {
    const state = iron(7);
    const civ = state.civs.find((row) => row.id === 'ashen-court');
    const resident = state.citizens.find((row) => row.civId === 'ashen-court' && row.skyIsle === 0);
    assert.ok(resident);
    assert.equal(resident.role, 'Forager');
    const rng = { s: 12345 };

    state.tod = 0.45;
    assert.equal(phaseForTod(state.tod), 'work');
    resident.routine = '';
    resident.mood = 50;
    const foodBefore = civ.stock.food;
    for (let i = 0; i < 80 && civ.stock.food === foodBefore; i++) stepSkyResident(state, rng, resident, 0.5);
    assert.ok(civ.stock.food > foodBefore, 'foraging adds food to the sky tribe stock');
    assert.ok(civ.stock.food <= 80 + 1e-9);
    assert.equal(resident.routine, 'Forager');
    assert.equal(resident.status, 'Foraging on Verdant Reach');
    assert.ok(resident.mood > 50, 'foraging lifts mood');
    assert.ok(resident.memory.some((m) => m.kind === 'forage'));

    state.tod = 0.02;
    assert.equal(phaseForTod(state.tod), 'sleep');
    stepSkyResident(state, rng, resident, 0.5);
    assert.equal(resident.routine, 'sleep');
    assert.equal(resident.status, 'Resting on Verdant Reach');
    resident.x = resident.tx;
    resident.z = resident.tz;
    resident.mood = 50;
    resident.wait = 0.01;
    stepSkyResident(state, rng, resident, 0.5);
    assert.ok(resident.mood > 50, 'resting lifts mood');

    state.tod = 0.75;
    assert.equal(phaseForTod(state.tod), 'leisure');
    stepSkyResident(state, rng, resident, 0.5);
    assert.equal(resident.routine, 'leisure');
    assert.equal(resident.status, 'Visiting neighbours on Verdant Reach');
    resident.x = resident.tx;
    resident.z = resident.tz;
    resident.mood = 50;
    resident.wait = 0.01;
    stepSkyResident(state, rng, resident, 0.5);
    assert.ok(resident.mood > 50, 'leisure lifts mood');
  });

  it('saves the visit wave and visitor fields and replays the same run', () => {
    const run = () => {
      let state = iron(7);
      nextWave(state);
      for (let i = 0; i < 90; i++) state = stepSim(state, [], FIXED_DT).state;
      return state;
    };
    const a = run();
    const b = run();
    assert.equal(JSON.stringify(a.citizens), JSON.stringify(b.citizens));
    assert.ok(a.skyVisitWave >= 1);
    const text = saveState(a);
    assert.equal(JSON.parse(text).version, SAVE_VERSION);
    assert.equal(SAVE_VERSION, 7);
    const loaded = loadState(text);
    assert.equal(loaded.skyVisitWave, a.skyVisitWave);
    const walker = a.citizens.find((c) => c.visitTarget >= 0 || c.visitIsle >= 0);
    if (walker) {
      const copy = loaded.citizens.find((c) => c.id === walker.id);
      assert.equal(copy.visitTarget, walker.visitTarget);
      assert.equal(copy.visitIsle, walker.visitIsle);
      assert.equal(copy.visitUntil, walker.visitUntil);
    } else {
      assert.equal(JSON.stringify(loaded.citizens), JSON.stringify(a.citizens));
    }
  });
});

function canVisit(isle) {
  return Number.isInteger(isle) && isle >= 0 && isle <= 1;
}

function insideIsle(isle, x, z, state) {
  const pose = poseOn(isle, state);
  if (!pose) return false;
  const q = skyClampToIsland(isle, x, z, 1.8, pose);
  return Math.hypot(q.x - x, q.z - z) <= 1e-3;
}

function expectedRoutine(c, tod) {
  const phase = phaseForTod(tod);
  return phase === 'sleep' ? 'sleep' : phase === 'leisure' ? 'leisure' : (c.role || 'Forager');
}
