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
      x: 98.49856677255356,
      z: -3.939942670902143,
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
    assert.equal(hash, 'de2e116a8d3d7033ea16ba34ad27e258b3a6ca3390868b45086c79629d17c87d');
  });

  it('keeps a far point inside the isle radius minus the margin', () => {
    const c = clampToIsland(400, 250, 1.5);
    const limit = radiusAt(Math.atan2(c.z, c.x)) - 1.5;
    assert.ok(Math.hypot(c.x, c.z) <= limit + 1e-9);
  });
});
