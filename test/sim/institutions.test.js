import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import institutionTable from '../../data/institutions.json' with { type: 'json' };
import { applyCommand } from '../../sim/commands.js';
import { ERAS, FIXED_DT } from '../../sim/constants.js';
import {
  INSTITUTIONS,
  INSTITUTION_RULES,
  findCivInstitution,
  findInstitution,
  holderFor,
  stepInstitutions,
} from '../../sim/institutions.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

function stepOnce(state, commands = []) {
  return stepSim(state, commands, FIXED_DT);
}

describe('civic institutions', () => {
  it('loads the institution table and keeps ids, labels, and ages well formed', () => {
    assert.equal(INSTITUTION_RULES, institutionTable);
    assert.equal(INSTITUTIONS, institutionTable.institutions);
    assert.ok(INSTITUTIONS.length > 0);
    const ids = INSTITUTIONS.map((row) => row.id);
    assert.equal(new Set(ids).size, ids.length);
    let last = 0;
    for (const row of INSTITUTIONS) {
      assert.equal(typeof row.label, 'string');
      assert.ok(row.label.length > 0);
      assert.equal(Number.isInteger(row.foundedEra), true);
      assert.ok(row.foundedEra >= 0 && row.foundedEra < ERAS.length, row.id);
      assert.ok(row.foundedEra >= last, 'table stays in age order');
      last = row.foundedEra;
      assert.equal(findInstitution(row.id), row);
    }
    assert.equal(INSTITUTIONS[0].foundedEra, 0);
    assert.equal(findInstitution('nope'), null);
    assert.equal(findInstitution(null), null);
  });

  it('founds the Stone institution for each main tribe on the first playing step', () => {
    const intro = createInitialState(7);
    assert.deepEqual(intro.institutions, []);
    const quiet = stepOnce(intro);
    assert.deepEqual(quiet.state.institutions, []);

    const first = stepOnce(intro, [{ type: 'begin' }]);
    const state = first.state;
    assert.equal(state.phase, 'playing');
    const stone = INSTITUTIONS[0];
    assert.equal(state.institutions.length, 3);
    assert.deepEqual(state.institutions.map((row) => row.civId), ['reedmark', 'goldhollow', 'mossveil']);
    for (const row of state.institutions) {
      assert.equal(row.kind, stone.id);
      assert.equal(row.eraIndex, 0);
      assert.equal(row.foundedDay, state.day);
      assert.equal(row.holderId, holderFor(state, row.civId));
      const holder = state.citizens.find((c) => c.id === row.holderId);
      assert.ok(holder);
      assert.equal(holder.civId, row.civId);
    }
    const lines = first.events.filter((ev) => ev.type === 'chronicle').map((ev) => ev.text);
    for (const name of ['Reedmark', 'Goldhollow', 'Mossveil']) {
      assert.ok(lines.includes(name + ' founds the ' + stone.label), name);
    }
  });

  it('founds each later institution when its age arrives, once per tribe', () => {
    let state = stepOnce(createInitialState(7), [{ type: 'begin' }]).state;
    assert.equal(state.institutions.length, 3);
    const again = stepOnce(state);
    assert.deepEqual(again.state.institutions, state.institutions);

    state = again.state;
    state.eraIndex = 1;
    const next = stepOnce(state);
    const village = INSTITUTIONS.find((row) => row.foundedEra === 1);
    assert.equal(next.state.institutions.length, 6);
    for (const row of next.state.institutions.slice(3)) {
      assert.equal(row.kind, village.id);
      assert.equal(row.eraIndex, 1);
      assert.equal(row.foundedDay, next.state.day);
    }
    assert.ok(next.events.some((ev) => ev.type === 'chronicle' && ev.text === 'Reedmark founds the ' + village.label));

    const early = JSON.parse(JSON.stringify(again.state));
    early.eraIndex = 3;
    const events = [];
    stepInstitutions(early, events);
    const expected = INSTITUTIONS.filter((row) => row.foundedEra <= 3).map((row) => row.id);
    const reedmark = early.institutions.filter((row) => row.civId === 'reedmark').map((row) => row.kind);
    assert.deepEqual(reedmark, expected);
    assert.equal(events.filter((ev) => ev.text.startsWith('Reedmark founds')).length, expected.length - 1);
  });

  it('settles a sky tribe into every earlier institution when it gets members', () => {
    const state = playing(7);
    state.eraIndex = 3;
    const first = stepOnce(state);
    const rows = first.state.institutions.filter((row) => row.civId === 'ashen-court');
    const expected = INSTITUTIONS.filter((row) => row.foundedEra <= 3).map((row) => row.id);
    assert.deepEqual(rows.map((row) => row.kind), expected);
    const ash = first.state.citizens.filter((c) => c.civId === 'ashen-court');
    assert.equal(ash.length, 12);
    for (const row of rows) {
      assert.equal(row.eraIndex, 3);
      assert.equal(row.foundedDay, first.state.day);
      assert.equal(row.holderId, holderFor(first.state, 'ashen-court'));
      assert.ok(row.holderId > 0);
    }
    assert.ok(first.events.some((ev) => ev.type === 'chronicle' && ev.text === 'Ashen Court founds the ' + INSTITUTIONS[0].label));
  });

  it('draws no RNG, repeats for a seed, and survives JSON', () => {
    const state = playing(7);
    const before = [state.citizenRng, state.societyRng, state.growthRng, state.tradeRng];
    const events = [];
    stepInstitutions(state, events);
    assert.deepEqual([state.citizenRng, state.societyRng, state.growthRng, state.tradeRng], before);
    assert.equal(state.institutions.length, 3);
    assert.equal(events.length, 3);

    const run = (seed) => {
      let current = createInitialState(seed);
      for (let i = 0; i < 400; i++) current = stepOnce(current, i === 0 ? [{ type: 'begin' }] : []).state;
      return current;
    };
    const a = run(7);
    const b = run(7);
    const c = run(8);
    assert.equal(a.institutions.length, 3);
    assert.equal(JSON.stringify(a.institutions), JSON.stringify(b.institutions));
    assert.equal(JSON.stringify(a.institutions), JSON.stringify(c.institutions));
    const restored = JSON.parse(JSON.stringify(a));
    assert.deepEqual(restored.institutions, a.institutions);
    assert.equal(findCivInstitution(restored, 'reedmark', INSTITUTIONS[0].id).holderId, 1);
    assert.equal(findCivInstitution(restored, 'ashen-court', INSTITUTIONS[0].id), null);
  });
});
