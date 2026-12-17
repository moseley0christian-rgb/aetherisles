import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIXED_DT } from '../../sim/constants.js';
import { stepClock } from '../../sim/clock.js';
import { simulate } from '../../sim/step.js';

const commands = [
  { type: 'begin' },
  { type: 'move', dx: 0.5, dy: -1 },
  { type: 'arm', power: 'bless' },
  { type: 'cast', power: 'harvest', x: 3, z: 4 },
  { type: 'travel', isle: -1 },
  { type: 'tap', x: Number.NaN, z: 1 },
];

const env = { population: 18, raining: false };

/**
 * @param {unknown} value
 * @param {string} path
 */
function assertPlainData(value, path) {
  if (value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') return;
  assert.equal(Array.isArray(value) || typeof value === 'object', true, path);
  const record = /** @type {Record<string, unknown>} */ (value);
  if (!Array.isArray(record)) assert.equal(Object.getPrototypeOf(record), Object.prototype, path);
  const keys = Array.isArray(record) ? record.map((_, i) => String(i)) : Object.keys(record);
  for (const key of keys) {
    const child = /** @type {Record<string, unknown>} */ (record)[Array.isArray(record) ? Number(key) : key];
    assert.notEqual(typeof child, 'function', `${path}.${key}`);
    if (child && typeof child === 'object') {
      assert.equal(/** @type {{ isObject3D?: unknown }} */ (child).isObject3D, undefined);
      assert.equal(/** @type {{ isColor?: unknown }} */ (child).isColor, undefined);
    }
    assertPlainData(child, `${path}.${key}`);
  }
}

describe('determinism and serialization', () => {
  it('repeats the same JSON for the same seed, commands, and steps', () => {
    const a = JSON.stringify(simulate(7, commands, 120, env));
    const b = JSON.stringify(simulate(7, commands, 120, env));
    assert.equal(a, b);
    const other = JSON.stringify(simulate(8, commands, 120, env));
    assert.notEqual(a, other);
    const parsed = JSON.parse(a);
    assert.equal(parsed.phase, 'playing');
    assert.notEqual(parsed.food, 68);
    assert.equal(parsed.seed, 7);
  });

  it('round-trips JSON and the next step matches a step from the restored state', () => {
    const original = simulate(7, [{ type: 'begin' }], 40, env);
    const restored = JSON.parse(JSON.stringify(original));
    assert.deepEqual(restored, original);
    assertPlainData(original, '$');
    const fromOriginal = stepClock(original, FIXED_DT, env).state;
    const fromRestored = stepClock(restored, FIXED_DT, env).state;
    assert.deepEqual(fromRestored, fromOriginal);
    assert.equal(JSON.stringify(fromRestored), JSON.stringify(fromOriginal));
  });

  it('movement commands do not change state yet, so two different moves still match', () => {
    const left = simulate(7, [{ type: 'begin' }, { type: 'move', dx: 1, dy: 0 }], 0, env);
    const right = simulate(7, [{ type: 'begin' }, { type: 'move', dx: -1, dy: 0.25 }], 0, env);
    assert.equal(JSON.stringify(left), JSON.stringify(right));
    assert.equal(left.phase, 'playing');
    assert.equal(left.elapsed, 0);
  });
});
