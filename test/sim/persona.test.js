import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import citizenTable from '../../data/citizens.json' with { type: 'json' };
import { applyCommand } from '../../sim/commands.js';
import { FIXED_DT } from '../../sim/constants.js';
import { findCitizen, talk } from '../../sim/citizens.js';
import { NEEDS, TRAIT_IDS, linkFamily, remember, rollTraits } from '../../sim/persona.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import { syncSkyUnlocks } from '../../sim/trade.js';

/**
 * @param {import('../../sim/state.js').SimState} state
 */
function checkFamily(state) {
  const byId = new Map(state.citizens.map((c) => [c.id, c]));
  for (const c of state.citizens) {
    const fam = c.family;
    assert.ok(fam, `${c.id} family`);
    assert.notEqual(fam.partnerId, c.id, `${c.id} self partner`);
    assert.equal(fam.parentIds.includes(c.id), false, `${c.id} own parent`);
    if (fam.partnerId) {
      const partner = byId.get(fam.partnerId);
      assert.ok(partner, `${c.id} partner ${fam.partnerId} missing`);
      assert.equal(partner.family.partnerId, c.id, `${c.id} partner not symmetric`);
      assert.equal(partner.civId, c.civId, `${c.id} partner tribe`);
      assert.equal(fam.parentIds.length, 0, `${c.id} has partner and parents`);
    }
    for (const pid of fam.parentIds) {
      const parent = byId.get(pid);
      assert.ok(parent, `${c.id} parent ${pid} missing`);
      assert.equal(parent.civId, c.civId, `${c.id} parent tribe`);
      assert.ok(parent.family.childIds.includes(c.id), `${c.id} not on parent ${pid}`);
    }
    for (const kid of fam.childIds) {
      const child = byId.get(kid);
      assert.ok(child, `${c.id} child ${kid} missing`);
      assert.ok(child.family.parentIds.includes(c.id), `${c.id} not on child ${kid}`);
    }
  }
}

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

describe('citizen persona', () => {
  it('loads the data table and gives every boot citizen traits, needs, family, and memory', () => {
    assert.equal(new Set(TRAIT_IDS).size, citizenTable.traits.length);
    assert.deepEqual(NEEDS, ['food', 'shelter', 'safety']);
    assert.ok(citizenTable.memoryLimit > 0);
    const state = createInitialState(7);
    assert.equal(state.citizens.length, 18);
    let paired = 0;
    for (const c of state.citizens) {
      assert.equal(c.traits.length, citizenTable.traitsPerCitizen);
      assert.equal(new Set(c.traits).size, c.traits.length);
      for (const t of c.traits) assert.ok(TRAIT_IDS.includes(t), t);
      assert.deepEqual(Object.keys(c.needs), NEEDS);
      for (const key of NEEDS) assert.equal(c.needs[key], citizenTable.needStart[key]);
      assert.ok(Array.isArray(c.memory));
      if (c.family.partnerId) paired += 1;
    }
    assert.equal(paired, 18);
    checkFamily(state);
  });

  it('repeats persona for the same seed and diverges for another seed', () => {
    const pick = (state) => state.citizens.map((c) => [c.id, c.traits, c.family]);
    const a = createInitialState(7);
    const b = createInitialState(7);
    assert.deepEqual(pick(a), pick(b));
    assert.notDeepEqual(pick(a), pick(createInitialState(8)));
    const traits = rollTraits(7, 1);
    assert.equal(traits.length, citizenTable.traitsPerCitizen);
    assert.equal(new Set(traits).size, traits.length);
  });

  it('links a birth to a same-tribe couple and remembers the birth', () => {
    let state = playing(7);
    state.eraIndex = 1;
    state.spawnTimer = 0;
    const before = new Set(state.citizens.map((c) => c.id));
    let birth = null;
    let events = [];
    for (let i = 0; i < 120 && !birth; i++) {
      const stepped = stepSim(state, [], FIXED_DT);
      state = stepped.state;
      events = stepped.events;
      birth = events.find((ev) => ev.type === 'birth');
    }
    assert.ok(birth, 'expected a birth');
    checkFamily(state);
    const born = state.citizens.find((c) => !before.has(c.id));
    assert.ok(born);
    assert.ok(born.traits.length > 0);
    assert.equal(born.family.parentIds.length, 2);
    assert.equal(born.family.partnerId, 0);
    assert.equal(born.memory.length, 1);
    assert.equal(born.memory[0].kind, 'birth');
    assert.equal(born.memory[0].day, state.day);
    const again = JSON.parse(JSON.stringify(born.family));
    linkFamily(state, born);
    assert.deepEqual(born.family, again);
  });

  it('caps recent memory and records talk on both citizens', () => {
    const state = playing(7);
    const [a, b] = state.citizens;
    a.x = 60;
    a.z = -40;
    a.y = 1;
    b.x = 60.5;
    b.z = -40;
    b.y = 1;
    const other = talk(state, a);
    assert.equal(other.id, b.id);
    const mine = findCitizen(state, a.id);
    const theirs = findCitizen(state, b.id);
    assert.equal(mine.memory.length, 1);
    assert.equal(theirs.memory.length, 1);
    assert.equal(mine.memory[0].kind, 'talk');
    assert.equal(mine.memory[0].withId, b.id);
    assert.equal(theirs.memory[0].withId, a.id);
    for (let i = 0; i < citizenTable.memoryLimit + 4; i++) {
      remember(mine, { kind: 'note', day: 1, elapsed: i, text: 'note ' + i });
    }
    assert.equal(mine.memory.length, citizenTable.memoryLimit);
    assert.equal(mine.memory[mine.memory.length - 1].text, 'note ' + (citizenTable.memoryLimit + 3));
  });

  it('links sky-isle founders inside their own tribe', () => {
    const state = createInitialState(7);
    state.eraIndex = 3;
    const events = [];
    syncSkyUnlocks(state, events);
    const ash = state.citizens.filter((c) => c.civId === 'ashen-court');
    assert.equal(ash.length, 12);
    assert.ok(ash.every((c) => c.skyIsle === 0));
    checkFamily(state);
    assert.ok(ash.every((c) => c.family.partnerId > 0 || c.family.parentIds.length > 0));
  });

  it('keeps persona data deterministic across a long run', () => {
    const run = () => {
      let state = playing(7);
      for (let i = 0; i < 240; i++) state = stepSim(state, [], FIXED_DT).state;
      return state.citizens.map((c) => [c.id, c.traits, c.needs, c.family, c.memory]);
    };
    assert.equal(JSON.stringify(run()), JSON.stringify(run()));
  });
});
