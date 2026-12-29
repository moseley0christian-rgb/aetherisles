import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AGE_PACE, ERAS, FIXED_DT } from '../../sim/constants.js';
import { applyProgress, progressRate, stepClock } from '../../sim/clock.js';
import { createInitialState } from '../../sim/state.js';

const pop = 18;

describe('clock', () => {
  it('matches the prototype formula for one playing step at 1/60', () => {
    const boot = createInitialState();
    boot.phase = 'playing';
    const dt = FIXED_DT;
    const faith = 54;
    const food = 68;
    const eraIndex = 0;
    const skyOpen = false;
    const rate = progressRate({ eraIndex, faith, food, skyOpen });
    const income = (pop * 0.044 + 0.55 + eraIndex * 0.11) * (1 + (skyOpen ? 0.06 : 0)) * 1;
    const consume = pop * 0.05;
    const { state } = stepClock(boot, dt, { population: pop, raining: false });
    assert.equal(state.tod, 0.405 + dt / 170);
    assert.equal(state.day, 1);
    assert.equal(state.progress, 0.08 + rate * dt);
    assert.equal(state.eraIndex, 0);
    assert.equal(state.food, Math.min(120, Math.max(0, food + (income - consume) * dt)));
    assert.equal(state.faith, Math.min(100, Math.max(0, faith + (56 - faith) * 0.012 * dt)));
    assert.equal(state.elapsed, dt);
  });

  it('does not advance food, faith, or the age during the intro', () => {
    const boot = createInitialState();
    let state = boot;
    let elapsed = 0;
    for (let i = 0; i < 30; i++) {
      elapsed += FIXED_DT;
      state = stepClock(state, FIXED_DT, { population: pop, raining: false }).state;
    }
    assert.equal(state.phase, 'intro');
    assert.equal(state.food, 68);
    assert.equal(state.faith, 54);
    assert.equal(state.progress, 0.08);
    assert.equal(state.elapsed, elapsed);
  });

  it('wraps the day once when time of day crosses 1, and does not loop a second time', () => {
    const state = createInitialState();
    state.phase = 'playing';
    state.tod = 0.999;
    const next = stepClock(state, 0.25, { population: pop, raining: false }).state;
    assert.equal(next.day, 2);
    assert.equal(next.tod, 0.999 + 0.25 / 170 - 1);
  });

  it('halves age progress when food is under 16, and rain changes food and faith', () => {
    const low = createInitialState();
    low.phase = 'playing';
    low.food = 10;
    const full = createInitialState();
    full.phase = 'playing';
    full.food = 68;
    const lowNext = stepClock(low, FIXED_DT, { population: pop, raining: false }).state;
    const fullNext = stepClock(full, FIXED_DT, { population: pop, raining: false }).state;
    const lowGain = lowNext.progress - 0.08;
    const fullGain = fullNext.progress - 0.08;
    assert.ok(Math.abs(lowGain * 2 - fullGain) < 1e-12);
    assert.equal(AGE_PACE.foodLowMultiplier, 0.5);

    const dry = createInitialState();
    dry.phase = 'playing';
    const wet = createInitialState();
    wet.phase = 'playing';
    const dryNext = stepClock(dry, FIXED_DT, { population: pop, raining: false }).state;
    const wetNext = stepClock(wet, FIXED_DT, { population: pop, raining: true }).state;
    const drift = (56 - 54) * 0.012 * FIXED_DT;
    assert.equal(dryNext.faith, Math.min(100, Math.max(0, 54 + drift)));
    assert.equal(wetNext.faith, Math.min(100, Math.max(0, 54 + drift + 0.12 * FIXED_DT)));
    const dryIncome = (pop * 0.044 + 0.55) * 1;
    const wetIncome = dryIncome * 1.55;
    const consume = pop * 0.05;
    assert.equal(dryNext.food, Math.min(120, Math.max(0, 68 + (dryIncome - consume) * FIXED_DT)));
    assert.equal(wetNext.food, Math.min(120, Math.max(0, 68 + (wetIncome - consume) * FIXED_DT)));
  });

  it('crosses ages in order and opens the sky on Bronze', () => {
    const stone = applyProgress({
      progress: ERAS[0].need,
      eraIndex: 0,
      skyOpen: false,
      eraMilestones: [true, false, false],
    }, 0);
    assert.equal(stone.eraIndex, 1);
    assert.equal(stone.skyOpen, false);
    assert.equal(stone.progress, 0);
    assert.deepEqual(stone.eraMilestones, [false, false, false]);
    assert.equal(stone.events[0].name, 'Neolithic');
    assert.equal(stone.events[0].openedSky, false);

    const bronze = applyProgress({
      progress: ERAS[1].need,
      eraIndex: 1,
      skyOpen: false,
      eraMilestones: [false, false, false],
    }, 0);
    assert.equal(bronze.eraIndex, 2);
    assert.equal(bronze.skyOpen, true);
    assert.equal(bronze.events[0].name, 'Bronze');
    assert.equal(bronze.events[0].openedSky, true);

    const both = applyProgress({
      progress: ERAS[0].need + ERAS[1].need,
      eraIndex: 0,
      skyOpen: false,
      eraMilestones: [false, false, false],
    }, 0);
    assert.equal(both.eraIndex, 2);
    assert.equal(both.skyOpen, true);
    assert.deepEqual(both.events.map((ev) => ev.name), ['Neolithic', 'Bronze']);
    assert.deepEqual(both.events.map((ev) => ev.openedSky), [false, true]);
  });

  it('on the last age adds the raw step and caps progress at that age need', () => {
    const state = createInitialState();
    state.phase = 'playing';
    state.eraIndex = ERAS.length - 1;
    state.progress = 23;
    const next = stepClock(state, FIXED_DT, { population: pop, raining: false }).state;
    assert.equal(next.progress, 23 + FIXED_DT);
    state.progress = 23.99;
    const capped = stepClock(state, 1, { population: pop, raining: false }).state;
    assert.equal(capped.progress, 24);
    const over = applyProgress({
      progress: 23,
      eraIndex: ERAS.length - 1,
      skyOpen: true,
      eraMilestones: [false, false, false],
    }, 5);
    assert.equal(over.progress, 24);
    assert.equal(over.events.length, 0);
  });

  it('counts a cooldown down and leaves a zero cooldown alone', () => {
    const state = createInitialState();
    state.phase = 'playing';
    state.cooldowns.bless = 1;
    const next = stepClock(state, 0.25, { population: pop, raining: false }).state;
    assert.equal(next.cooldowns.bless, 0.75);
    assert.equal(next.cooldowns.harvest, 0);
    assert.equal(state.cooldowns.bless, 1);
  });
});
