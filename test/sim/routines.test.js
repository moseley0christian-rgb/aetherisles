import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIXED_DT } from '../../sim/constants.js';
import { applyCommand } from '../../sim/commands.js';
import { copyForPhase, phaseForTod, ROUTINES, speedScaleForPhase, waitForPhase } from '../../sim/routines.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

describe('daily routines table', () => {
  it('keeps the prototype schedule, wait ranges, speed scale, and sleep copy', () => {
    assert.equal(ROUTINES.schedule.sleepBefore, 6.0);
    assert.equal(ROUTINES.schedule.leisureFrom, 17.2);
    assert.equal(ROUTINES.schedule.sleepAfter, 20.8);
    assert.deepEqual(ROUTINES.wait.sleep, { base: 16, spread: 13 });
    assert.deepEqual(ROUTINES.wait.leisure, { base: 7, spread: 8 });
    assert.deepEqual(ROUTINES.wait.work, { base: 6, spread: 7 });
    assert.equal(speedScaleForPhase('sleep'), 0.8);
    assert.equal(speedScaleForPhase('leisure'), 1);
    assert.equal(speedScaleForPhase('work'), 1);
    assert.equal(speedScaleForPhase('unknown'), 1);
    assert.deepEqual(copyForPhase('sleep'), {
      go: 'Going home to rest',
      at: 'Resting under the lanterns',
    });
    assert.equal(copyForPhase('work'), null);
  });

  it('picks the phase from the hour with the same boundaries as the prototype', () => {
    assert.equal(phaseForTod(0), 'sleep');
    assert.equal(phaseForTod(5.99 / 24), 'sleep');
    assert.equal(phaseForTod(6 / 24), 'work');
    assert.equal(phaseForTod(12 / 24), 'work');
    assert.equal(phaseForTod(17.19 / 24), 'work');
    assert.equal(phaseForTod(17.2 / 24), 'leisure');
    assert.equal(phaseForTod(20.8 / 24), 'leisure');
    assert.equal(phaseForTod(20.81 / 24), 'sleep');
    assert.equal(phaseForTod(1), 'sleep');
  });

  it('computes waits from base plus draw times spread', () => {
    assert.equal(waitForPhase('sleep', 0), 16);
    assert.equal(waitForPhase('sleep', 1), 29);
    assert.equal(waitForPhase('leisure', 0.5), 11);
    assert.equal(waitForPhase('work', 0.25), 7.75);
    assert.equal(waitForPhase('unknown', 0.5), 9.5);
  });

  it('drives every AI citizen routine from the table across a day', () => {
    let state = playing(7);
    const seen = new Set();
    for (let i = 0; i < 4900; i++) {
      state = stepSim(state, [], FIXED_DT).state;
      const phase = phaseForTod(state.tod);
      for (const c of state.citizens) {
        if (c.state !== 'ai' || c.skyIsle >= 0) continue;
        seen.add(phase);
        const expected = phase === 'work' ? c.role : phase;
        assert.equal(c.routine, expected, `${c.name} ${phase} ${c.routine}`);
      }
    }
    assert.deepEqual([...seen].sort(), ['leisure', 'sleep', 'work']);
  });
});
