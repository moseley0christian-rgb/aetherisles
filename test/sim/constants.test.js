import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CARRY_MAX,
  CITIZEN_SEED,
  AGE_PACE,
  DAY_LENGTH,
  ERAS,
  FIXED_DT,
  INITIAL_DAY,
  INITIAL_FAITH,
  INITIAL_FOOD,
  INITIAL_PROGRESS,
  INITIAL_TOD,
  BASELINE_POWER_LIST,
  BRUSH,
  BRUSH_LIST,
  INITIAL_BRUSH,
  INITIAL_SPEED,
  POWER_LIST,
  POWERS,
  SPEED_LIST,
  SKY_GROVE_SEED_BASE,
  SKY_GROVE_SEED_STRIDE,
  SKY_ISLE_COUNT,
  WORLD_SEED,
} from '../../sim/constants.js';
import { createInitialState } from '../../sim/state.js';

describe('prototype constants', () => {
  it('copies the named tables and boot numbers', () => {
    assert.equal(FIXED_DT, 1 / 60);
    assert.equal(DAY_LENGTH, 170);
    assert.equal(CARRY_MAX, 12);
    assert.equal(WORLD_SEED, 90210);
    assert.equal(CITIZEN_SEED, 7);
    assert.equal(SKY_GROVE_SEED_BASE, 1337);
    assert.equal(SKY_GROVE_SEED_STRIDE, 97);
    assert.equal(SKY_ISLE_COUNT, 4);
    assert.equal(INITIAL_PROGRESS, 0.08);
    assert.equal(INITIAL_FAITH, 54);
    assert.equal(INITIAL_FOOD, 68);
    assert.equal(INITIAL_TOD, 0.405);
    assert.equal(INITIAL_DAY, 1);
    assert.deepEqual(ERAS.map((era) => era.name), [
      'Stone', 'Neolithic', 'Bronze', 'Iron', 'Classical', 'Medieval',
      'Renaissance', 'Industrial', 'Sky Mastery', 'Modern', 'Future',
    ]);
    assert.deepEqual(ERAS.map((era) => era.need), [5.2, 6.4, 7.8, 9.2, 10.6, 12, 13.6, 15.4, 17.4, 19.6, 24]);
    assert.equal(AGE_PACE.targetSecondsPerAge, DAY_LENGTH);
    assert.equal(AGE_PACE.faithBase, 0.0075);
    assert.equal(AGE_PACE.faithGain, 0.0065);
    assert.equal(AGE_PACE.referenceFaith, 56);
    assert.equal(AGE_PACE.skyOpenMultiplier, 1.12);
    assert.equal(AGE_PACE.foodLow, 16);
    assert.equal(AGE_PACE.foodLowMultiplier, 0.5);
    assert.equal(ERAS[2].name, 'Bronze');
    assert.deepEqual(BASELINE_POWER_LIST, ['bless', 'harvest', 'meteor', 'rain']);
    assert.deepEqual(POWER_LIST.slice(0, 4), ['bless', 'harvest', 'meteor', 'rain']);
    assert.equal(POWERS.bless.cd, 4.2);
    assert.equal(POWERS.harvest.cd, 5.5);
    assert.equal(POWERS.meteor.cd, 7);
    assert.equal(POWERS.rain.cd, 9);
    assert.equal(POWERS.bless.faithCost, 0);
    assert.equal(POWERS.harvest.faithCost, 0);
    assert.equal(POWERS.meteor.faithCost, 0);
    assert.equal(POWERS.rain.faithCost, 0);
    assert.deepEqual(SPEED_LIST, [0, 1, 2, 5]);
    assert.equal(INITIAL_SPEED, 1);
    assert.equal(INITIAL_BRUSH, 'M');
    assert.deepEqual(BRUSH_LIST, ['S', 'M', 'L']);
    assert.equal(BRUSH.scale.M, 1);
  });

  it('boots the serializable state from those numbers', () => {
    const state = createInitialState();
    assert.equal(state.phase, 'intro');
    assert.equal(state.seed, 7);
    assert.equal(state.worldSeed, 90210);
    assert.equal(state.progress, 0.08);
    assert.equal(state.faith, 54);
    assert.equal(state.food, 68);
    assert.equal(state.tod, 0.405);
    assert.equal(state.day, 1);
    assert.equal(state.skyOpen, false);
    assert.equal(state.carried, 0);
    assert.equal('skyShrines' in state, false);
    assert.equal('skyShrineCount' in state, false);
    assert.equal('pilgrimDone' in state, false);
    assert.deepEqual(state.eraMilestones, [false, false, false]);
    assert.equal(state.cooldowns.bless, 0);
    assert.equal(state.cooldowns.harvest, 0);
    assert.equal(state.cooldowns.meteor, 0);
    assert.equal(state.cooldowns.rain, 0);
    assert.equal(state.speed, 1);
    assert.equal(state.brush, 'M');
    assert.equal(state.armedPower, null);
  });
});
