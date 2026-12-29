import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { clampToIsland, groundHeight, radiusAt, rawHeight } from '../../sim/terrain.js';

describe('terrain', () => {
  it('matches prototype samples captured before the move', () => {
    assert.equal(rawHeight(5, 7), 4.5687796035388555);
    assert.equal(rawHeight(-11, -9), 3.1496815109619156);
    assert.equal(groundHeight(0, 0), 4.590718990489067);
    assert.deepEqual(clampToIsland(500, -20, 1.5), {
      x: 148.4972508778717,
      z: -5.939890035114868,
    });
  });

  it('hashes a fixed grid of height, radius, and clamp samples', () => {
    const samples = [];
    for (let x = -100; x <= 100; x += 20) {
      for (let z = -100; z <= 100; z += 20) {
        const c = clampToIsland(x, z, 1.5);
        samples.push([x, z, rawHeight(x, z), groundHeight(x, z), radiusAt(Math.atan2(z, x)), c.x, c.z]);
      }
    }
    const hash = createHash('sha256').update(JSON.stringify(samples)).digest('hex');
    assert.equal(hash, '18b473ddf1ec912d8e596359da2d4e1de24d6d750030a5e1e288ae4d4c350970');
  });

  it('keeps a far point inside the isle radius minus the margin', () => {
    const c = clampToIsland(400, 250, 1.5);
    const limit = radiusAt(Math.atan2(c.z, c.x)) - 1.5;
    assert.ok(Math.hypot(c.x, c.z) <= limit + 1e-9);
  });
});
