import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIXED_DT } from '../../sim/constants.js';
import { applyCommand } from '../../sim/commands.js';
import { findCitizen, targetPopulation } from '../../sim/citizens.js';
import { poseOf, skySurfaceAt } from '../../sim/sky.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

function playing() {
  return applyCommand(createInitialState(), { type: 'begin' }).state;
}

/**
 * @param {import('../../sim/state.js').SimState} state
 * @param {number} steps
 */
function stepTimes(state, steps) {
  let current = state;
  for (let i = 0; i < steps; i++) current = stepSim(current, [], FIXED_DT).state;
  return current;
}

describe('birth timer at the cap', () => {
  it('holds spawnTimer at 0 through a long run while the roster sits on the birth cap', () => {
    let state = playing();
    assert.equal(state.citizens.length, targetPopulation(state.eraIndex));
    assert.equal(state.eraIndex, 0);
    const steps = 20 * 60;
    for (let i = 0; i < steps; i++) {
      state = stepSim(state, [], FIXED_DT).state;
      assert.ok(state.spawnTimer >= 0, `step ${i} spawnTimer ${state.spawnTimer}`);
      assert.equal(state.citizens.length, 18);
      assert.equal(state.eraIndex, 0);
    }
    assert.equal(state.spawnTimer, 0);
  });

  it('holds spawnTimer at 0 during the intro while Stone is already at the birth cap', () => {
    let state = createInitialState();
    assert.equal(state.phase, 'intro');
    assert.equal(state.citizens.length, targetPopulation(state.eraIndex));
    for (let i = 0; i < 20 * 60; i++) {
      state = stepSim(state, [], FIXED_DT).state;
      assert.ok(state.spawnTimer >= 0, `step ${i} spawnTimer ${state.spawnTimer}`);
    }
    assert.equal(state.phase, 'intro');
    assert.equal(state.citizens.length, 18);
    assert.equal(state.spawnTimer, 0);
  });

  it('counts the birth timer down unchanged while the roster is under the cap', () => {
    let state = playing();
    state.eraIndex = 1;
    state.food = 80;
    state.spawnTimer = 2;
    let expected = 2;
    for (let i = 0; i < 90; i++) {
      const stepped = stepSim(state, [], FIXED_DT);
      state = stepped.state;
      expected -= FIXED_DT;
      assert.equal(stepped.events.some((ev) => ev.type === 'birth'), false);
      assert.equal(state.citizens.length, 18);
      assert.equal(state.spawnTimer, expected);
    }
    assert.ok(state.spawnTimer > 0);
  });

  it('births on the step the timer reaches zero, then waits out the rolled gap', () => {
    let state = playing();
    state.eraIndex = 1;
    state.food = 80;
    state.spawnTimer = 0.5;
    let expected = 0.5;
    let steps = 0;
    while (expected - FIXED_DT > 0) {
      const stepped = stepSim(state, [], FIXED_DT);
      state = stepped.state;
      expected -= FIXED_DT;
      steps++;
      assert.equal(stepped.events.some((ev) => ev.type === 'birth'), false);
      assert.equal(state.spawnTimer, expected);
    }
    const born = stepSim(state, [], FIXED_DT);
    expected -= FIXED_DT;
    assert.ok(expected <= 0);
    assert.equal(born.events.some((ev) => ev.type === 'birth'), true);
    assert.equal(born.state.citizens.length, 19);
    const gap = born.state.spawnTimer;
    assert.ok(gap >= 5 && gap <= 8.5);
    let waited = 0;
    state = born.state;
    let secondAt = 0;
    while (waited < Math.ceil(gap / FIXED_DT) + 2) {
      const stepped = stepSim(state, [], FIXED_DT);
      waited++;
      state = stepped.state;
      if (stepped.events.some((ev) => ev.type === 'birth')) {
        secondAt = waited;
        break;
      }
    }
    let remain = gap;
    let due = 0;
    while (remain > 0) {
      remain -= FIXED_DT;
      due++;
    }
    assert.equal(secondAt, due);
    assert.equal(steps > 0, true);
  });

  it('births on the next step once a capped timer held at 0 falls under a higher cap', () => {
    let state = playing();
    state = stepTimes(state, 10 * 60);
    assert.equal(state.spawnTimer, 0);
    assert.equal(state.citizens.length, 18);
    assert.ok(state.food > 18);
    state.eraIndex = 1;
    const born = stepSim(state, [], FIXED_DT);
    assert.equal(born.events.some((ev) => ev.type === 'birth'), true);
    assert.equal(born.state.citizens.length, 19);
    assert.ok(born.state.spawnTimer >= 5 && born.state.spawnTimer <= 8.5);
  });

  it('still lets a low-food block drive the timer negative while under the cap', () => {
    let state = playing();
    state.eraIndex = 1;
    state.food = 10;
    state.spawnTimer = FIXED_DT / 2;
    const blocked = stepSim(state, [], FIXED_DT);
    assert.equal(blocked.events.some((ev) => ev.type === 'birth'), false);
    assert.ok(blocked.state.spawnTimer < 0);
    assert.equal(blocked.state.citizens.length, 18);
    blocked.state.food = 80;
    const born = stepSim(blocked.state, [], FIXED_DT);
    assert.equal(born.events.some((ev) => ev.type === 'birth'), true);
    assert.equal(born.state.citizens.length, 19);
  });
});

describe('sky isle height', () => {
  it('tracks the bobbing surface every step for a stationary possessed citizen', () => {
    let state = playing();
    state.skyOpen = true;
    state.skyBlend = 0.25;
    state.eraIndex = 3;
    state.skyIslesOpen = [true, true, false, false];
    state.skyIsleBlend = [0.25, 0.25, 0, 0];
    const id = state.citizens[0].id;
    state = applyCommand(state, { type: 'possess', citizenId: id }).state;
    const traveled = applyCommand(state, { type: 'travel', isle: 0 });
    assert.equal(traveled.applied, true);
    state = traveled.state;
    const who = findCitizen(state, id);
    assert.equal(who.skyIsle, 0);
    assert.equal(who.state, 'player');
    const x = who.x;
    const z = who.z;
    const heights = new Set([who.y]);
    for (let i = 0; i < 360; i++) {
      state = stepSim(state, [], FIXED_DT).state;
      const pilgrim = findCitizen(state, id);
      assert.equal(pilgrim.state, 'player');
      assert.equal(pilgrim.skyIsle, 0);
      assert.equal(pilgrim.x, x);
      assert.equal(pilgrim.z, z);
      const pose = poseOf(0, state.skyBlend, state.elapsed);
      assert.ok(pose);
      assert.equal(pilgrim.y, skySurfaceAt(0, pilgrim.x, pilgrim.z, pose));
      heights.add(pilgrim.y);
    }
    assert.equal(state.skyBlend, 1);
    assert.ok(heights.size > 1);
  });
});
