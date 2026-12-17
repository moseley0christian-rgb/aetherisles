import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIXED_DT } from '../../sim/constants.js';
import { stepSim } from '../../sim/step.js';
import { ACTIVE_SEEDS, STEPS, runActive } from './world-health.js';

describe('world health, active', () => {
  it('replays powers, blooms, possession, and the sky pilgrimage over a multi-minute run', () => {
    const first = runActive(ACTIVE_SEEDS[0], STEPS);
    const again = runActive(ACTIVE_SEEDS[0], STEPS);
    assert.equal(JSON.stringify(first), JSON.stringify(again));
    const restored = JSON.parse(JSON.stringify(first));
    const fromLive = stepSim(first, [], FIXED_DT).state;
    const fromRestored = stepSim(restored, [], FIXED_DT).state;
    assert.equal(JSON.stringify(fromLive), JSON.stringify(fromRestored));
    const other = runActive(ACTIVE_SEEDS[1], STEPS);
    assert.notEqual(JSON.stringify(first), JSON.stringify(other));
  });
});
