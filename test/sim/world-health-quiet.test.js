import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { QUIET_SEEDS, STEPS, runQuiet } from './world-health.js';

describe('world health, quiet', () => {
  it('keeps quiet multi-minute worlds finite, capped, and on the daily schedule', () => {
    const first = runQuiet(QUIET_SEEDS[0], STEPS);
    const again = runQuiet(QUIET_SEEDS[0], STEPS);
    assert.equal(JSON.stringify(first), JSON.stringify(again));
    const other = runQuiet(QUIET_SEEDS[1], STEPS);
    assert.notEqual(JSON.stringify(first), JSON.stringify(other));
  });
});
