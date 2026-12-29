import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AGE_PACE, DAY_LENGTH, ERAS, POWERS } from '../../sim/constants.js';
import { applyCommand } from '../../sim/commands.js';
import { progressRate } from '../../sim/clock.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

const SEEDS = [7, 11, 3];
const LAST = ERAS.length - 1;
const HANDS_OFF_CAP = 40 * 60;
const BRONZE_DAY_SLACK = 1.25;
const FUTURE_MINUTE_SLACK = 8;
/** Long schedule runs. The clock is linear in `dt`, and 1s keeps CI inside a few minutes. */
const SCHEDULE_DT = 1;

/**
 * @param {number} seed
 * @param {{ capSeconds?: number, dt?: number, onStep?: (state: object, step: number) => object[] }} [opts]
 */
function runUntilFuture(seed, opts = {}) {
  const capSeconds = opts.capSeconds ?? HANDS_OFF_CAP;
  let state = applyCommand(createInitialState(seed), { type: 'begin' }).state;
  /** @type {{ eraIndex: number, name: string, seconds: number, day: number }[]} */
  const reached = [{ eraIndex: 0, name: ERAS[0].name, seconds: 0, day: state.day }];
  const dt = opts.dt ?? SCHEDULE_DT;
  const maxSteps = Math.round(capSeconds / dt);
  for (let i = 0; i < maxSteps && state.eraIndex < LAST; i++) {
    const commands = opts.onStep ? opts.onStep(state, i) : [];
    state = stepSim(state, commands, dt).state;
    if (state.eraIndex !== reached[reached.length - 1].eraIndex) {
      reached.push({
        eraIndex: state.eraIndex,
        name: ERAS[state.eraIndex].name,
        seconds: state.elapsed,
        day: state.day,
      });
    }
  }
  return { state, reached };
}

/**
 * @param {{ eraIndex: number, name: string, seconds: number, day: number }[]} reached
 * @param {number} eraIndex
 */
function timeTo(reached, eraIndex) {
  const row = reached.find((entry) => entry.eraIndex === eraIndex);
  return row ? row.seconds : Infinity;
}

function formatTable(seed, reached) {
  const lines = [`seed ${seed}`];
  for (const row of reached) {
    const minutes = (row.seconds / 60).toFixed(2);
    const days = (row.seconds / DAY_LENGTH).toFixed(2);
    lines.push(`  ${row.eraIndex} ${row.name}: ${row.seconds.toFixed(1)}s (${minutes} min, ${days} days)`);
  }
  return lines.join('\n');
}

describe('hands-off age progression', () => {
  it('fills each age from need and the pace table, then lets faith, sky, and food scale it', () => {
    const stone = progressRate({ eraIndex: 0, faith: AGE_PACE.referenceFaith, food: 68, skyOpen: false });
    assert.ok(Math.abs(stone * AGE_PACE.targetSecondsPerAge - ERAS[0].need) < 1e-12);
    const lowFaith = progressRate({ eraIndex: 0, faith: 0, food: 68, skyOpen: false });
    const highFaith = progressRate({ eraIndex: 0, faith: 100, food: 68, skyOpen: false });
    assert.ok(lowFaith < stone && stone < highFaith);
    const sky = progressRate({ eraIndex: 2, faith: AGE_PACE.referenceFaith, food: 68, skyOpen: true });
    const closed = progressRate({ eraIndex: 2, faith: AGE_PACE.referenceFaith, food: 68, skyOpen: false });
    assert.ok(Math.abs(sky / closed - AGE_PACE.skyOpenMultiplier) < 1e-12);
    const hungry = progressRate({ eraIndex: 0, faith: AGE_PACE.referenceFaith, food: 10, skyOpen: false });
    assert.ok(Math.abs(hungry / stone - AGE_PACE.foodLowMultiplier) < 1e-12);
  });

  it('reaches every age on the target schedule with zero player input, across three seeds', { timeout: 180000 }, () => {
    const bronzeLimit = (3 + BRONZE_DAY_SLACK) * DAY_LENGTH;
    const bronzeFloor = (3 - BRONZE_DAY_SLACK) * DAY_LENGTH;
    const futureTarget = 30 * 60;
    const futureLimit = futureTarget + FUTURE_MINUTE_SLACK * 60;
    const futureFloor = futureTarget - FUTURE_MINUTE_SLACK * 60;
    /** @type {string[]} */
    const tables = [];

    for (const seed of SEEDS) {
      const { state, reached } = runUntilFuture(seed);
      tables.push(formatTable(seed, reached));
      assert.equal(state.eraIndex, LAST, `seed ${seed} stayed in ${ERAS[state.eraIndex].name} after ${state.elapsed.toFixed(1)}s`);
      assert.equal(reached.length, ERAS.length, `seed ${seed} skipped an age: ${reached.map((row) => row.name).join(', ')}`);
      for (let era = 1; era <= LAST; era++) {
        assert.equal(reached[era].eraIndex, era, `seed ${seed} age order`);
        const seconds = reached[era].seconds;
        const target = era * AGE_PACE.targetSecondsPerAge;
        assert.ok(seconds > 0.55 * target, `seed ${seed} ${ERAS[era].name} arrived too early at ${seconds.toFixed(1)}s (target ${target}s)`);
        assert.ok(seconds < 1.45 * target, `seed ${seed} ${ERAS[era].name} arrived too late at ${seconds.toFixed(1)}s (target ${target}s)`);
      }
      const bronze = timeTo(reached, 2);
      assert.ok(bronze >= bronzeFloor && bronze <= bronzeLimit, `seed ${seed} Bronze at ${bronze.toFixed(1)}s, expected about 3 days`);
      const future = timeTo(reached, LAST);
      assert.ok(future >= futureFloor && future <= futureLimit, `seed ${seed} Future at ${(future / 60).toFixed(2)} min, expected about 30 min`);
    }

    console.log(tables.join('\n'));
  });

  it('lets blessings speed the climb and blight slow it, without requiring either', { timeout: 180000 }, () => {
    const quiet = runUntilFuture(7);
    const blessed = runUntilFuture(7, {
      onStep(state) {
        if ((state.cooldowns.bless || 0) > 0.02) return [];
        return [{ type: 'cast', power: 'bless', x: 5, z: 7 }];
      },
    });
    const blighted = runUntilFuture(7, {
      capSeconds: 50 * 60,
      onStep(state) {
        if ((state.cooldowns.blight || 0) > 0.02) return [];
        if (state.faith < POWERS.blight.faithCost) return [];
        return [{ type: 'cast', power: 'blight', x: 5, z: 7 }];
      },
    });

    const quietFuture = timeTo(quiet.reached, LAST);
    const blessedFuture = timeTo(blessed.reached, LAST);
    const blightedFuture = timeTo(blighted.reached, LAST);

    assert.equal(quiet.state.eraIndex, LAST, 'hands-off run never needed a power to finish');
    assert.ok(blessedFuture < quietFuture, `bless Future ${blessedFuture.toFixed(1)}s was not faster than quiet ${quietFuture.toFixed(1)}s`);
    assert.ok(blightedFuture > quietFuture, `blight Future ${blightedFuture.toFixed(1)}s was not slower than quiet ${quietFuture.toFixed(1)}s`);
    assert.equal(blessed.state.eraIndex, LAST);
    assert.equal(blighted.state.eraIndex, LAST, `blight run stalled in ${ERAS[blighted.state.eraIndex].name}`);

    const quietBronze = timeTo(quiet.reached, 2);
    const blessedBronze = timeTo(blessed.reached, 2);
    const blightedBronze = timeTo(blighted.reached, 2);
    assert.ok(blessedBronze < quietBronze, 'bless did not reach Bronze sooner');
    assert.ok(blightedBronze > quietBronze, 'blight did not delay Bronze');
  });
});
