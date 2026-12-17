import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyCommand, validateCommand } from '../../sim/commands.js';
import { createInitialState } from '../../sim/state.js';

describe('commands', () => {
  it('rejects an unknown type and non-finite coordinates', () => {
    assert.equal(validateCommand({ type: 'explode' }).ok, false);
    assert.equal(validateCommand({ type: 'explode' }).reason, 'unknown-type');
    assert.equal(validateCommand(null).reason, 'invalid');
    assert.equal(validateCommand({ type: 'cast', power: 'bless', x: Number.NaN, z: 1 }).reason, 'non-finite');
    assert.equal(validateCommand({ type: 'cast', power: 'bless', x: Infinity, z: 1 }).reason, 'non-finite');
    assert.equal(validateCommand({ type: 'move', dx: 1, dy: Number.NaN }).reason, 'non-finite');
    assert.equal(validateCommand({ type: 'tap', x: 1 }).reason, 'non-finite');
    assert.equal(validateCommand({ type: 'pick', citizenId: Number.NaN }).reason, 'non-finite');
  });

  it('rejects a bad power and a bad isle, and accepts the prototype command shapes', () => {
    assert.equal(validateCommand({ type: 'arm', power: 'smite' }).reason, 'bad-power');
    assert.equal(validateCommand({ type: 'cast', power: null, x: 1, z: 2 }).reason, 'bad-power');
    assert.equal(validateCommand({ type: 'travel', isle: 4 }).reason, 'bad-isle');
    assert.equal(validateCommand({ type: 'travel', isle: -2 }).reason, 'bad-isle');
    assert.equal(validateCommand({ type: 'travel', isle: 1.5 }).reason, 'bad-isle');
    assert.equal(validateCommand({ type: 'begin' }).ok, true);
    assert.equal(validateCommand({ type: 'interact' }).ok, true);
    assert.equal(validateCommand({ type: 'release' }).ok, true);
    assert.equal(validateCommand({ type: 'arm', power: null }).ok, true);
    assert.equal(validateCommand({ type: 'arm', power: 'bless' }).ok, true);
    assert.equal(validateCommand({ type: 'move', dx: 0.25, dy: -1 }).ok, true);
    assert.equal(validateCommand({ type: 'cast', power: 'rain', x: 3, z: -4 }).ok, true);
    assert.equal(validateCommand({ type: 'possess', citizenId: 1 }).ok, true);
    assert.equal(validateCommand({ type: 'travel', isle: -1 }).ok, true);
    assert.equal(validateCommand({ type: 'travel', isle: 3 }).ok, true);
  });

  it('applies begin onto a copy and leaves every other accepted command unapplied', () => {
    const start = createInitialState();
    start.elapsed = 4;
    start.tod = 0.9;
    start.day = 3;
    const before = JSON.stringify(start);
    const begun = applyCommand(start, { type: 'begin' });
    assert.equal(begun.ok, true);
    assert.equal(begun.applied, true);
    assert.equal(begun.state.phase, 'playing');
    assert.equal(begun.state.elapsed, 0);
    assert.equal(begun.state.tod, 0.405);
    assert.equal(begun.state.day, 1);
    assert.equal(begun.state.food, 68);
    assert.equal(JSON.stringify(start), before);

    const moved = applyCommand(begun.state, { type: 'move', dx: 1, dy: 0 });
    assert.equal(moved.ok, true);
    assert.equal(moved.applied, false);
    assert.equal(moved.state, begun.state);

    const bad = applyCommand(start, { type: 'cast', power: 'meteor', x: Number.NaN, z: 0 });
    assert.equal(bad.ok, false);
    assert.equal(bad.applied, false);
    assert.equal(bad.state, start);
  });
});
