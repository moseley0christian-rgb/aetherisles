import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BRUSH,
  FIXED_DT,
  POWER_LIST,
  POWERS,
  SPEED_LIST,
} from '../../sim/constants.js';
import { applyCommand, validateCommand } from '../../sim/commands.js';
import { findCitizen } from '../../sim/citizens.js';
import { powerRadius, powerSmiteRadius, scaledRadius } from '../../sim/powers.js';
import { createInitialState } from '../../sim/state.js';
import { stepHost, stepSim } from '../../sim/step.js';
import { groundHeight } from '../../sim/terrain.js';

const NEW_POWERS = ['lightning', 'inspire', 'new_life', 'quake', 'shift_sky', 'calm', 'magnet', 'blight'];

function playing() {
  return applyCommand(createInitialState(7), { type: 'begin' }).state;
}

function park(state, index, x, z, mood = 40) {
  const c = state.citizens[index];
  c.x = x;
  c.z = z;
  c.y = groundHeight(x, z);
  c.skyIsle = -1;
  c.mood = mood;
  c.tx = x;
  c.tz = z;
  return c;
}

function ready(state, power) {
  state.faith = 100;
  state.cooldowns[power] = 0;
  return state;
}

describe('god power table', () => {
  it('keeps the baseline four and locks the starting numbers for the new eight', () => {
    assert.deepEqual(POWER_LIST.slice(0, 17), [
      'bless', 'harvest', 'meteor', 'rain',
      'lightning', 'inspire', 'new_life', 'quake', 'shift_sky', 'calm', 'magnet', 'blight',
      'bounty', 'restore', 'bloom', 'wildfire', 'tempest',
    ]);
    assert.ok(POWER_LIST.length >= 40, 'the registry grew to WorldBox scale');
    assert.equal(POWERS.bless.cd, 4.2);
    assert.equal(POWERS.harvest.cd, 5.5);
    assert.equal(POWERS.meteor.cd, 7);
    assert.equal(POWERS.rain.cd, 9);
    for (const name of ['bless', 'harvest', 'meteor', 'rain']) assert.equal(POWERS[name].faithCost, 0);

    assert.equal(POWERS.lightning.cd, 3.6);
    assert.equal(POWERS.lightning.faithCost, 16);
    assert.equal(POWERS.lightning.radius, 8);
    assert.equal(POWERS.lightning.smiteRadius, 2.15);

    assert.equal(POWERS.inspire.cd, 6.5);
    assert.equal(POWERS.inspire.faithCost, 12);
    assert.equal(POWERS.inspire.radius, 16);
    assert.equal(POWERS.inspire.mood, 28);
    assert.equal(POWERS.inspire.progress, 0.64);

    assert.equal(POWERS.new_life.cd, 8);
    assert.equal(POWERS.new_life.faithCost, 20);
    assert.equal(POWERS.new_life.spawnCitizens, 2);
    assert.equal(POWERS.new_life.spawnBlooms, 2);
    assert.equal(POWERS.new_life.bloomCap, 28);

    assert.equal(POWERS.quake.cd, 7.5);
    assert.equal(POWERS.quake.faithCost, 15);
    assert.equal(POWERS.quake.radius, 18);
    assert.equal(POWERS.quake.push, 5.2);
    assert.equal(POWERS.quake.mood, -14);

    assert.equal(POWERS.shift_sky.cd, 11);
    assert.equal(POWERS.shift_sky.faithCost, 8);
    assert.equal(POWERS.shift_sky.phase, 0.5);

    assert.equal(POWERS.calm.cd, 6);
    assert.equal(POWERS.calm.faithCost, 10);
    assert.equal(POWERS.calm.radius, 22);
    assert.equal(POWERS.calm.mood, 18);
    assert.equal(POWERS.calm.faithGain, 6);

    assert.equal(POWERS.magnet.cd, 0.35);
    assert.equal(POWERS.magnet.faithCost, 2);
    assert.equal(POWERS.magnet.radius, 11);
    assert.equal(POWERS.magnet.pull, 0.62);

    assert.equal(POWERS.blight.cd, 6.5);
    assert.equal(POWERS.blight.faithCost, 12);
    assert.equal(POWERS.blight.radius, 14);
    assert.equal(POWERS.blight.mood, -20);
    assert.equal(POWERS.blight.faithDrain, 8);

    assert.equal(BRUSH.scale.S, 0.62);
    assert.equal(BRUSH.scale.M, 1);
    assert.equal(BRUSH.scale.L, 1.48);
    assert.equal(BRUSH.radiusMin, 1.25);
    assert.equal(BRUSH.radiusMax, 36);
    assert.deepEqual(SPEED_LIST, [0, 1, 2, 5]);
  });
});

describe('brush radius', () => {
  it('scales area powers and clamps the result', () => {
    assert.equal(powerRadius('bless', 'M'), 14);
    assert.equal(powerRadius('meteor', 'M'), 6.5);
    assert.equal(powerRadius('rain', 'L'), 0);
    assert.equal(powerRadius('shift_sky', 'L'), 0);
    assert.ok(powerRadius('bless', 'S') < 14);
    assert.ok(powerRadius('bless', 'L') > 14);
    assert.ok(powerRadius('bless', 'L') <= BRUSH.radiusMax);
    assert.equal(scaledRadius(100, 'L'), BRUSH.radiusMax);
    assert.equal(scaledRadius(0, 'L'), 0);
    assert.equal(powerSmiteRadius('lightning', 'M'), POWERS.lightning.smiteRadius);
    assert.ok(powerSmiteRadius('lightning', 'L') > POWERS.lightning.smiteRadius);
    assert.ok(powerSmiteRadius('lightning', 'L') <= powerRadius('lightning', 'L'));
  });

  it('rejects a bad brush and applies S, M, and L', () => {
    assert.equal(validateCommand({ type: 'setBrush', size: 'XL' }).reason, 'bad-brush');
    assert.equal(validateCommand({ type: 'setBrush', size: 2 }).reason, 'bad-brush');
    const state = playing();
    const mid = applyCommand(state, { type: 'setBrush', size: 'M' });
    assert.equal(mid.applied, false);
    const large = applyCommand(state, { type: 'setBrush', size: 'L' });
    assert.equal(large.state.brush, 'L');
    assert.equal(state.brush, 'M');
    const small = applyCommand(large.state, { type: 'setBrush', size: 'S' });
    assert.equal(small.state.brush, 'S');
  });

  it('changes who Bless and Calm reach when the brush changes', () => {
    const blessAt = (size) => {
      const state = ready(playing(), 'bless');
      state.brush = size;
      const near = park(state, 0, 5, 0, 40);
      const mid = park(state, 1, 12, 0, 40);
      const cast = applyCommand(state, { type: 'cast', power: 'bless', x: 0, z: 0 });
      return { near: findCitizen(cast.state, near.id).mood, mid: findCitizen(cast.state, mid.id).mood };
    };
    const small = blessAt('S');
    const medium = blessAt('M');
    const large = blessAt('L');
    assert.equal(small.near, 64);
    assert.equal(small.mid, 40);
    assert.equal(medium.near, 64);
    assert.equal(medium.mid, 64);
    assert.equal(large.near, 64);
    assert.equal(large.mid, 64);

    const calmAt = (size) => {
      const state = ready(playing(), 'calm');
      state.brush = size;
      const close = park(state, 0, 8, 0, 40);
      const mid = park(state, 1, 18, 0, 40);
      const far = park(state, 2, 30, 0, 40);
      const cast = applyCommand(state, { type: 'cast', power: 'calm', x: 0, z: 0 });
      return [
        findCitizen(cast.state, close.id).mood,
        findCitizen(cast.state, mid.id).mood,
        findCitizen(cast.state, far.id).mood,
      ];
    };
    assert.deepEqual(calmAt('S'), [58, 40, 40]);
    assert.deepEqual(calmAt('M'), [58, 58, 40]);
    assert.deepEqual(calmAt('L'), [58, 58, 58]);
  });
});

describe('expanded powers', () => {
  it('rejects insufficient Faith and an active cooldown without mutating state', () => {
    for (const power of NEW_POWERS) {
      const broke = ready(playing(), power);
      broke.faith = Math.max(0, POWERS[power].faithCost - 0.5);
      const before = JSON.stringify(broke);
      const denied = applyCommand(broke, { type: 'cast', power, x: 2, z: 2 });
      assert.equal(denied.applied, false, power);
      assert.equal(denied.state, broke, power);
      assert.equal(JSON.stringify(broke), before, power);
      assert.match(denied.events[0].text, /Not enough Faith/, power);

      const paid = ready(playing(), power);
      if (power === 'new_life') paid.eraIndex = 1;
      const first = applyCommand(paid, { type: 'cast', power, x: 2, z: 2 });
      assert.equal(first.applied, true, power);
      const cooled = applyCommand(first.state, { type: 'cast', power, x: 2, z: 2 });
      assert.equal(cooled.applied, false, power);
      assert.equal(cooled.state, first.state, power);
      assert.match(cooled.events[0].text, /gathering strength/, power);
    }
  });

  it('smites with lightning, inspires, calms, and blights', () => {
    const bolt = ready(playing(), 'lightning');
    bolt.faith = 40;
    const victim = park(bolt, 0, 3, 3, 50);
    victim.x = 3;
    victim.z = 3;
    const witness = park(bolt, 1, 3 + 5, 3, 50);
    const bystander = park(bolt, 2, 3 + 12, 3, 50);
    const struck = applyCommand(bolt, { type: 'cast', power: 'lightning', x: 3, z: 3 });
    assert.equal(struck.applied, true);
    assert.equal(findCitizen(struck.state, victim.id), null);
    assert.equal(findCitizen(struck.state, witness.id).mood, 64);
    assert.equal(findCitizen(struck.state, bystander.id).mood, 50);
    assert.equal(struck.state.faith, 40 - 16 + 5);
    assert.equal(struck.state.cooldowns.lightning, 3.6);
    assert.ok(struck.events.some((ev) => ev.type === 'fx' && ev.kind === 'lightning'));
    assert.ok(struck.events.some((ev) => ev.type === 'chronicle' && /Lightning strikes/.test(ev.text)));

    const inspired = ready(playing(), 'inspire');
    const soul = park(inspired, 0, 1, 1, 30);
    const before = inspired.progress;
    const surge = applyCommand(inspired, { type: 'cast', power: 'inspire', x: 1, z: 1 });
    assert.equal(findCitizen(surge.state, soul.id).mood, 58);
    assert.equal(findCitizen(surge.state, soul.id).age, soul.age);
    assert.ok(Math.abs(surge.state.progress - (before + 0.64)) < 1e-9);
    assert.equal(surge.state.faith, 100 - 12);

    const calmed = ready(playing(), 'calm');
    const eased = park(calmed, 0, 0, 0, 20);
    const calm = applyCommand(calmed, { type: 'cast', power: 'calm', x: 0, z: 0 });
    assert.equal(findCitizen(calm.state, eased.id).mood, 38);
    assert.equal(calm.state.faith, 100 - 10 + 6);

    const soured = ready(playing(), 'blight');
    const dimmed = park(soured, 0, 0, 0, 80);
    const blight = applyCommand(soured, { type: 'cast', power: 'blight', x: 0, z: 0 });
    assert.equal(findCitizen(blight.state, dimmed.id).mood, 60);
    assert.equal(blight.state.faith, 100 - 12 - 8);
  });

  it('calls new life under the cap and refuses a full isle', () => {
    const open = ready(playing(), 'new_life');
    open.eraIndex = 1;
    const beforePeople = open.citizens.length;
    const beforeBlooms = open.blooms.length;
    const born = applyCommand(open, { type: 'cast', power: 'new_life', x: 4, z: 5 });
    assert.equal(born.state.citizens.length, beforePeople + 2);
    assert.equal(born.state.blooms.length, beforeBlooms + 2);
    assert.equal(born.state.faith, 80);
    assert.equal(born.events.filter((ev) => ev.type === 'birth').length, 2);
    assert.ok(born.state.blooms.every((b) => Number.isFinite(b.x) && Number.isFinite(b.y)));

    const packed = ready(playing(), 'new_life');
    while (packed.blooms.length < POWERS.new_life.bloomCap) {
      const seedBloom = packed.blooms[0];
      packed.blooms.push({ ...seedBloom, id: packed.blooms.length + 100 });
    }
    const snapshot = JSON.stringify(packed);
    const full = applyCommand(packed, { type: 'cast', power: 'new_life', x: 4, z: 5 });
    assert.equal(full.applied, false);
    assert.equal(full.state, packed);
    assert.equal(JSON.stringify(packed), snapshot);
    assert.match(full.events[0].text, /cannot hold more life/);

    const bloomsOnly = ready(playing(), 'new_life');
    const people = bloomsOnly.citizens.length;
    const grew = applyCommand(bloomsOnly, { type: 'cast', power: 'new_life', x: 4, z: 5 });
    assert.equal(grew.state.citizens.length, people);
    assert.equal(grew.state.blooms.length, 16);
  });

  it('quakes, attracts, and shifts the sky', () => {
    const shaken = ready(playing(), 'quake');
    const tossed = park(shaken, 0, 6, 6, 70);
    const origin = { x: tossed.x, z: tossed.z };
    const quake = applyCommand(shaken, { type: 'cast', power: 'quake', x: 6, z: 6 });
    const moved = findCitizen(quake.state, tossed.id);
    assert.ok(Math.hypot(moved.x - origin.x, moved.z - origin.z) > 1);
    assert.equal(moved.mood, 56);
    assert.ok(Math.abs(moved.y - groundHeight(moved.x, moved.z)) < 1e-6);
    assert.ok(quake.events.some((ev) => ev.type === 'fx' && ev.kind === 'quake'));

    const pulled = ready(playing(), 'magnet');
    const walker = park(pulled, 0, 10, 0, 50);
    const before = Math.hypot(walker.x, walker.z);
    const magnet = applyCommand(pulled, { type: 'cast', power: 'magnet', x: 0, z: 0 });
    const after = findCitizen(magnet.state, walker.id);
    assert.ok(Math.hypot(after.x, after.z) < before);
    assert.equal(magnet.state.faith, 98);

    const sky = ready(playing(), 'shift_sky');
    const first = applyCommand(sky, { type: 'cast', power: 'shift_sky', x: 1, z: 1 });
    assert.ok(Math.abs(first.state.tod - (0.405 + 0.5)) < 1e-9);
    assert.equal(first.state.day, 1);
    first.state.cooldowns.shift_sky = 0;
    first.state.faith = 100;
    const second = applyCommand(first.state, { type: 'cast', power: 'shift_sky', x: 1, z: 1 });
    assert.ok(Math.abs(second.state.tod - 0.405) < 1e-6);
    assert.equal(second.state.day, 2);
  });

  it('replays every new power from the same seed', () => {
    const run = () => {
      let state = ready(playing(), 'bless');
      state.eraIndex = 1;
      state.brush = 'L';
      const commands = [
        { type: 'setBrush', size: 'S' },
        { type: 'cast', power: 'lightning', x: 2, z: -1 },
        { type: 'cast', power: 'inspire', x: 2, z: -1 },
        { type: 'cast', power: 'new_life', x: 5, z: 4 },
        { type: 'cast', power: 'quake', x: 0, z: 0 },
        { type: 'cast', power: 'shift_sky', x: 1, z: 1 },
        { type: 'cast', power: 'calm', x: -2, z: 3 },
        { type: 'cast', power: 'magnet', x: 4, z: 4 },
        { type: 'cast', power: 'blight', x: 1, z: 2 },
      ];
      for (const command of commands) state = applyCommand(state, command).state;
      return state;
    };
    const a = run();
    const b = run();
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.ok(a.citizens.length >= 18);
    assert.ok(a.faith < 100);
    assert.equal(a.brush, 'S');
    assert.equal(a.day >= 1, true);
  });
});

describe('simulation speed', () => {
  it('accepts only pause, 1×, 2×, and 5×', () => {
    assert.equal(validateCommand({ type: 'setSpeed', multiplier: 0 }).ok, true);
    assert.equal(validateCommand({ type: 'setSpeed', multiplier: 1 }).ok, true);
    assert.equal(validateCommand({ type: 'setSpeed', multiplier: 2 }).ok, true);
    assert.equal(validateCommand({ type: 'setSpeed', multiplier: 5 }).ok, true);
    for (const multiplier of [6, 4, 3, 1.5, -1, Number.NaN, Infinity]) {
      assert.equal(validateCommand({ type: 'setSpeed', multiplier }).reason, 'bad-speed', String(multiplier));
    }
    const state = playing();
    const same = applyCommand(state, { type: 'setSpeed', multiplier: 1 });
    assert.equal(same.applied, false);
    assert.equal(same.state, state);
    const paused = applyCommand(state, { type: 'setSpeed', multiplier: 0 });
    assert.equal(paused.state.speed, 0);
    assert.equal(state.speed, 1);
    const fast = applyCommand(paused.state, { type: 'setSpeed', multiplier: 5 });
    assert.equal(fast.state.speed, 5);
    const rejected = applyCommand(fast.state, { type: 'setSpeed', multiplier: 6 });
    assert.equal(rejected.ok, false);
    assert.equal(rejected.state.speed, 5);
  });

  it('pauses at 0 steps and matches N fixed steps at N×', () => {
    const paused = applyCommand(playing(), { type: 'setSpeed', multiplier: 0 }).state;
    const elapsed = paused.elapsed;
    const faith = paused.faith;
    let held = paused;
    for (let i = 0; i < 30; i++) held = stepHost(held, []).state;
    assert.equal(held, paused);
    assert.equal(held.elapsed, elapsed);
    assert.equal(held.faith, faith);

    const painted = stepHost(paused, [{ type: 'cast', power: 'bless', x: 4, z: 4 }]);
    assert.equal(painted.state.elapsed, elapsed);
    assert.ok(painted.state.faith > faith);
    assert.equal(painted.state.cooldowns.bless, 4.2);
    const still = stepHost(painted.state, []).state;
    assert.equal(still.cooldowns.bless, 4.2);
    assert.equal(still.elapsed, elapsed);

    for (const speed of [1, 2, 5]) {
      const fast = applyCommand(playing(), { type: 'setSpeed', multiplier: speed }).state;
      const host = stepHost(fast, []).state;
      let slow = playing();
      for (let i = 0; i < speed; i++) slow = stepSim(slow, [], FIXED_DT).state;
      assert.equal(host.elapsed, slow.elapsed);
      assert.equal(host.elapsed, speed * FIXED_DT);
      host.speed = 1;
      assert.equal(JSON.stringify(host), JSON.stringify(slow));
    }

    const wild = playing();
    wild.speed = 9;
    const frozen = stepHost(wild, []).state;
    assert.equal(frozen.elapsed, wild.elapsed);
    assert.equal(frozen, wild);
  });
});
