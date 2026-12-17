import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SKY_GROVE_SEED_BASE, SKY_GROVE_SEED_STRIDE } from '../../sim/constants.js';
import { mulberry32 } from '../../sim/rng.js';

/**
 * @param {number} seed
 * @param {number} n
 */
function draw(seed, n) {
  const rng = mulberry32(seed);
  const out = [];
  for (let i = 0; i < n; i++) out.push(rng());
  return out;
}

describe('mulberry32', () => {
  it('matches the prototype sequence for the world seed, the citizen seed, and the first sky grove', () => {
    assert.deepEqual(draw(90210, 4), [
      0.9648367082700133,
      0.42197081726044416,
      0.8097772630862892,
      0.9591635989490896,
    ]);
    assert.deepEqual(draw(7, 4), [
      0.08421220164746046,
      0.4701203410513699,
      0.48562685516662896,
      0.5560571339447051,
    ]);
    assert.deepEqual(draw(SKY_GROVE_SEED_BASE + 0 * SKY_GROVE_SEED_STRIDE, 2), [
      0.8827429304365069,
      0.5109961808193475,
    ]);
  });

  it('repeats itself for the same seed and diverges for another seed', () => {
    assert.deepEqual(draw(90210, 8), draw(90210, 8));
    assert.notDeepEqual(draw(90210, 4), draw(90211, 4));
  });
});
