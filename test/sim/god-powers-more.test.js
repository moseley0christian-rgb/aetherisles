import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { POWER_CATEGORIES, POWER_LIST, POWERS } from '../../sim/constants.js';
import { DISASTER_RULES } from '../../sim/disasters.js';
import { applyCommand } from '../../sim/commands.js';
import { findCitizen } from '../../sim/citizens.js';
import { bountyCivs, powerRadius, powerSmiteRadius, restoreTargets } from '../../sim/powers.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import { FIXED_DT } from '../../sim/constants.js';
import { groundHeight } from '../../sim/terrain.js';

const MORE_POWERS = ['bounty', 'restore', 'bloom', 'wildfire', 'tempest'];

function playing() {
  return applyCommand(createInitialState(7), { type: 'begin' }).state;
}

function ready(state, power) {
  state.faith = 100;
  state.cooldowns[power] = 0;
  return state;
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

function mainReedmark(state) {
  return state.civs.find((civ) => civ.id === 'reedmark');
}

describe('more god powers table', () => {
  it('adds five data-driven powers to the existing tabs with placeholder numbers', () => {
    for (const name of MORE_POWERS) {
      assert.ok(POWER_LIST.includes(name), name);
      assert.ok(POWERS[name], name);
      assert.equal(POWERS[name].area, true, name);
      assert.ok(POWERS[name].cd > 0, name);
      assert.ok(POWERS[name].faithCost > 0, name);
      assert.match(POWERS[name]._ownerDecision, /\[OWNER DECISION\]/, name);
      assert.ok(POWERS[name].hint.length > 0, name);
    }
    const cats = Object.fromEntries(POWER_CATEGORIES.map((cat) => [cat.id, cat.powers]));
    assert.deepEqual(cats.miracles.slice(0, 5), ['bless', 'inspire', 'calm', 'bounty', 'restore']);
    assert.deepEqual(cats.nature.slice(0, 6), ['harvest', 'rain', 'new_life', 'shift_sky', 'magnet', 'bloom']);
    assert.deepEqual(cats.wrath.slice(0, 6), ['lightning', 'meteor', 'quake', 'blight', 'wildfire', 'tempest']);
    assert.equal(POWERS.bounty.cd, 7.5);
    assert.equal(POWERS.bounty.faithCost, 12);
    assert.equal(POWERS.bounty.radius, 16);
    assert.deepEqual(POWERS.bounty.stock, { food: 6, wood: 4, stone: 3, wealth: 2 });
    assert.equal(POWERS.restore.cd, 8);
    assert.equal(POWERS.restore.faithCost, 14);
    assert.equal(POWERS.restore.radius, 18);
    assert.equal(POWERS.restore.repair, 0.65);
    assert.equal(POWERS.bloom.cd, 5.5);
    assert.equal(POWERS.bloom.faithCost, 8);
    assert.equal(POWERS.bloom.radius, 14);
    assert.equal(POWERS.bloom.spawnBlooms, 5);
    assert.equal(POWERS.bloom.bloomCap, 28);
    assert.equal(POWERS.wildfire.cd, 9);
    assert.equal(POWERS.wildfire.faithCost, 18);
    assert.equal(POWERS.wildfire.radius, 9);
    assert.equal(POWERS.tempest.cd, 10);
    assert.equal(POWERS.tempest.faithCost, 26);
    assert.equal(POWERS.tempest.radius, 16);
    assert.equal(POWERS.tempest.smiteRadius, 1.7);
    assert.equal(POWERS.tempest.bolts, 3);
  });
});

describe('bounty', () => {
  it('fills real tribe stock and morale, then clamps at the stock cap', () => {
    const state = ready(playing(), 'bounty');
    const civ = mainReedmark(state);
    const idx = state.citizens.findIndex((c) => c.skyIsle < 0 && c.civId === 'reedmark');
    assert.ok(idx >= 0);
    const soul = park(state, idx, civ.home.x, civ.home.z, 40);
    const before = { ...civ.stock };
    const morale = civ.morale;
    const progress = state.progress;

    const cast = applyCommand(state, { type: 'cast', power: 'bounty', x: civ.home.x, z: civ.home.z });
    assert.equal(cast.applied, true);
    const after = cast.state.civs.find((c) => c.id === 'reedmark');
    assert.equal(after.stock.food, before.food + 6);
    assert.equal(after.stock.wood, before.wood + 4);
    assert.equal(after.stock.stone, before.stone + 3);
    assert.equal(after.stock.wealth, before.wealth + 2);
    assert.equal(after.morale, Math.min(100, morale + 6));
    assert.equal(findCitizen(cast.state, soul.id).mood, 50);
    assert.equal(cast.state.faith, 88);
    assert.equal(cast.state.cooldowns.bounty, 7.5);
    assert.ok(Math.abs(cast.state.progress - (progress + 0.08)) < 1e-9);
    assert.ok(cast.events.some((ev) => ev.type === 'fx' && ev.kind === 'bless'));
    assert.ok(cast.events.some((ev) => ev.type === 'chronicle' && /Bounty falls on Reedmark/.test(ev.text)));
    assert.ok(cast.events.some((ev) => ev.type === 'toast' && /1 tribe blessed/.test(ev.text)));

    after.stock.food = 79;
    cast.state.cooldowns.bounty = 0;
    cast.state.faith = 100;
    const again = applyCommand(cast.state, { type: 'cast', power: 'bounty', x: civ.home.x, z: civ.home.z });
    assert.equal(again.applied, true);
    assert.equal(again.state.civs.find((c) => c.id === 'reedmark').stock.food, 80);
  });

  it('reaches a tribe through its people, and refuses when no tribe is in reach', () => {
    const state = ready(playing(), 'bounty');
    const civ = mainReedmark(state);
    const idx = state.citizens.findIndex((c) => c.skyIsle < 0 && c.civId === 'reedmark');
    const soul = park(state, idx, 20, 20, 40);
    const before = civ.stock.food;
    assert.ok(bountyCivs(state, 20, 20, powerRadius('bounty', state.brush)).some((c) => c.id === 'reedmark'));
    const cast = applyCommand(state, { type: 'cast', power: 'bounty', x: 20, z: 20 });
    assert.equal(cast.applied, true);
    assert.equal(cast.state.civs.find((c) => c.id === 'reedmark').stock.food, before + 6);
    assert.equal(findCitizen(cast.state, soul.id).mood, 50);

    const empty = ready(playing(), 'bounty');
    for (const c of empty.citizens) c.skyIsle = 0;
    const snapshot = JSON.stringify(empty);
    const denied = applyCommand(empty, { type: 'cast', power: 'bounty', x: 0, z: -100 });
    assert.equal(denied.applied, false);
    assert.equal(denied.state, empty);
    assert.equal(JSON.stringify(empty), snapshot);
    assert.match(denied.events[0].text, /No tribe is in reach/);
    assert.equal(empty.cooldowns.bounty, 0);
    assert.equal(empty.faith, 100);
  });
});

describe('restore', () => {
  it('mends damaged works, lifts blight, douses wildfire, and eases souls', () => {
    const state = ready(playing(), 'restore');
    const hurt = state.structures.find((s) => s.kind === 'building');
    assert.ok(hurt);
    hurt.integrity = 0.25;
    hurt.collapsed = false;
    const ruin = state.structures.find((s) => s !== hurt);
    assert.ok(ruin);
    ruin.x = hurt.x + 2;
    ruin.z = hurt.z;
    ruin.collapsed = true;
    ruin.integrity = 0.1;
    const blight = { id: state.nextDisasterId++, kind: 'blight', x: hurt.x, z: hurt.z, radius: 5, remaining: 10, intensity: 1, pulse: 5, kills: 0 };
    const fire = { id: state.nextDisasterId++, kind: 'wildfire', x: hurt.x + 3, z: hurt.z, radius: 4, remaining: 10, intensity: 1, pulse: 5, kills: 0 };
    const quake = { id: state.nextDisasterId++, kind: 'quake', x: hurt.x, z: hurt.z, radius: 5, remaining: 10, intensity: 1, pulse: 5, kills: 0 };
    state.disasters.push(blight, fire, quake);
    const soul = park(state, 0, hurt.x, hurt.z, 40);
    const progress = state.progress;

    const found = restoreTargets(state, hurt.x, hurt.z, powerRadius('restore', state.brush));
    assert.ok(found.structures.some((s) => s === hurt));
    assert.ok(found.disasters.some((d) => d === fire));
    assert.ok(found.disasters.some((d) => d === blight));
    assert.ok(!found.disasters.some((d) => d === quake));

    const cast = applyCommand(state, { type: 'cast', power: 'restore', x: hurt.x, z: hurt.z });
    assert.equal(cast.applied, true);
    const healed = cast.state.structures.find((s) => s.id === hurt.id);
    assert.ok(healed.integrity > 0.25 + 0.6);
    const revived = cast.state.structures.find((s) => s.id === ruin.id);
    assert.equal(revived.collapsed, false);
    assert.ok(revived.integrity >= 0.65);
    assert.equal(cast.state.disasters.some((d) => d.kind === 'blight'), false);
    assert.equal(cast.state.disasters.some((d) => d.kind === 'wildfire'), false);
    assert.equal(cast.state.disasters.some((d) => d.kind === 'quake'), true);
    assert.equal(findCitizen(cast.state, soul.id).mood, 50);
    assert.equal(cast.state.faith, 100 - 14 + 3);
    assert.equal(cast.state.cooldowns.restore, 8);
    assert.ok(Math.abs(cast.state.progress - (progress + 0.06)) < 1e-9);
    assert.ok(cast.events.some((ev) => ev.type === 'fx' && ev.kind === 'wildfire-out'));
    assert.ok(cast.events.some((ev) => ev.type === 'chronicle' && /A restoring light/.test(ev.text) && /wildfire doused/.test(ev.text)));
  });

  it('refuses when nothing in reach needs restoring', () => {
    const state = ready(playing(), 'restore');
    state.structures = [];
    state.disasters = [];
    for (const c of state.citizens) c.skyIsle = 0;
    const snapshot = JSON.stringify(state);
    const denied = applyCommand(state, { type: 'cast', power: 'restore', x: 0, z: 0 });
    assert.equal(denied.applied, false);
    assert.equal(denied.state, state);
    assert.equal(JSON.stringify(state), snapshot);
    assert.match(denied.events[0].text, /Nothing in reach needs restoring/);
    assert.equal(state.faith, 100);
    assert.equal(state.cooldowns.restore, 0);
  });
});

describe('bloom', () => {
  it('scatters spirit blooms and refuses a full bloom cap', () => {
    const state = ready(playing(), 'bloom');
    const before = state.blooms.length;
    const soul = park(state, 0, 4, 5, 40);
    const progress = state.progress;
    const cast = applyCommand(state, { type: 'cast', power: 'bloom', x: 4, z: 5 });
    assert.equal(cast.applied, true);
    assert.equal(cast.state.blooms.length, before + 5);
    assert.equal(findCitizen(cast.state, soul.id).mood, 52);
    assert.equal(cast.state.faith, 92);
    assert.equal(cast.state.cooldowns.bloom, 5.5);
    assert.ok(Math.abs(cast.state.progress - (progress + 0.06)) < 1e-9);
    assert.equal(cast.state.citizens.length, state.citizens.length);
    assert.ok(cast.events.some((ev) => ev.type === 'fx' && ev.kind === 'new_life'));
    assert.ok(cast.events.some((ev) => ev.type === 'chronicle' && /Spirit blooms open/.test(ev.text)));
    assert.ok(cast.state.blooms.slice(before).every((b) => Number.isFinite(b.x) && Number.isFinite(b.z) && Number.isFinite(b.y)));

    const packed = ready(playing(), 'bloom');
    while (packed.blooms.length < POWERS.bloom.bloomCap) {
      packed.blooms.push({ ...packed.blooms[0], id: packed.blooms.length + 100 });
    }
    const snapshot = JSON.stringify(packed);
    const denied = applyCommand(packed, { type: 'cast', power: 'bloom', x: 4, z: 5 });
    assert.equal(denied.applied, false);
    assert.equal(denied.state, packed);
    assert.equal(JSON.stringify(packed), snapshot);
    assert.match(denied.events[0].text, /thick with spirit blooms/);
  });
});

describe('wildfire', () => {
  it('starts a real wildfire disaster that burns works, and respects the active disaster cap', () => {
    const state = ready(playing(), 'wildfire');
    const target = state.structures.find((s) => s.kind === 'building' && !s.collapsed);
    assert.ok(target);
    const integrity = target.integrity;
    const cast = applyCommand(state, { type: 'cast', power: 'wildfire', x: target.x, z: target.z });
    assert.equal(cast.applied, true);
    assert.equal(cast.state.disasters.length, 1);
    const fire = cast.state.disasters[0];
    assert.equal(fire.kind, 'wildfire');
    assert.equal(fire.radius, POWERS.wildfire.radius);
    assert.equal(fire.remaining, DISASTER_RULES.wildfire.duration);
    assert.equal(fire.intensity, DISASTER_RULES.wildfire.intensity);
    assert.equal(fire.pulse, DISASTER_RULES.wildfire.pulseEvery);
    assert.equal(cast.state.faith, 100 - 18);
    assert.equal(cast.state.cooldowns.wildfire, 9);
    assert.ok(cast.events.some((ev) => ev.type === 'fx' && ev.kind === 'wildfire'));
    assert.ok(cast.events.some((ev) => ev.type === 'chronicle' && /wildfire takes hold/.test(ev.text)));

    let burned = cast.state;
    for (let i = 0; i < 120; i++) burned = stepSim(burned, [], FIXED_DT).state;
    const hurt = burned.structures.find((s) => s.id === target.id);
    assert.ok(hurt.integrity < integrity || hurt.collapsed, 'wildfire did not touch the structure');

    cast.state.cooldowns.wildfire = 0;
    cast.state.faith = 100;
    const second = applyCommand(cast.state, { type: 'cast', power: 'wildfire', x: 10, z: 10 });
    assert.equal(second.applied, true);
    assert.equal(second.state.disasters.length, 2);
    second.state.cooldowns.wildfire = 0;
    second.state.faith = 100;
    const snapshot = JSON.stringify(second.state);
    const third = applyCommand(second.state, { type: 'cast', power: 'wildfire', x: -10, z: 10 });
    assert.equal(third.applied, false);
    assert.equal(third.state, second.state);
    assert.equal(JSON.stringify(second.state), snapshot);
    assert.match(third.events[0].text, /already bears enough disaster/);
    assert.equal(second.state.faith, 100);
  });
});

describe('tempest', () => {
  it('drops three lightning bolts across the brush and kills only inside the smite radius', () => {
    const state = ready(playing(), 'tempest');
    const victim = park(state, 0, 5, 7, 50);
    const witness = park(state, 1, 13, 7, 50);
    const far = park(state, 2, 35, 7, 50);
    const progress = state.progress;
    const cast = applyCommand(state, { type: 'cast', power: 'tempest', x: 5, z: 7 });
    assert.equal(cast.applied, true);
    assert.equal(findCitizen(cast.state, victim.id), null);
    assert.equal(findCitizen(cast.state, witness.id).mood, 60);
    assert.equal(findCitizen(cast.state, far.id).mood, 50);
    assert.equal(cast.state.faith, 100 - 26 + 3);
    assert.equal(cast.state.cooldowns.tempest, 10);
    assert.ok(Math.abs(cast.state.progress - (progress + 0.08)) < 1e-9);
    const bolts = cast.events.filter((ev) => ev.type === 'fx' && ev.kind === 'lightning');
    assert.equal(bolts.length, POWERS.tempest.bolts);
    assert.ok(bolts.every((ev) => Number.isFinite(ev.x) && Number.isFinite(ev.z)));
    assert.ok(cast.events.some((ev) => ev.type === 'chronicle' && /A tempest breaks/.test(ev.text) && /1 lost/.test(ev.text)));

    const empty = ready(playing(), 'tempest');
    for (const c of empty.citizens) c.skyIsle = 0;
    const calm = applyCommand(empty, { type: 'cast', power: 'tempest', x: 5, z: 7 });
    assert.equal(calm.applied, true);
    assert.equal(calm.state.citizens.length, empty.citizens.length);
    assert.ok(calm.events.some((ev) => ev.type === 'chronicle' && /strike the open ground/.test(ev.text)));
    assert.ok(powerSmiteRadius('tempest', 'L') > powerSmiteRadius('tempest', 'M'));
  });
});

describe('more powers replay', () => {
  it('replays every new power from the same seed', () => {
    const run = () => {
      let state = ready(playing(), 'bloom');
      const civ = mainReedmark(state);
      const cast = (power, x, z) => {
        state.faith = 100;
        state.cooldowns[power] = 0;
        state = applyCommand(state, { type: 'cast', power, x, z }).state;
      };
      cast('bounty', civ.home.x, civ.home.z);
      cast('restore', civ.home.x, civ.home.z);
      cast('bloom', 4, 5);
      cast('wildfire', 5, 7);
      cast('tempest', 5, 7);
      return state;
    };
    const a = run();
    const b = run();
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.equal(a.disasters.length, 1);
    assert.ok(a.blooms.length > 14);
  });
});
