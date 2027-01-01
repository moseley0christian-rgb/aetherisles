import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import actionTable from '../../data/actions.json' with { type: 'json' };
import { canAct, CITIZEN_ACTIONS, findAction, performAction } from '../../sim/actions.js';
import { applyCommand, validateCommand } from '../../sim/commands.js';
import { FIXED_DT } from '../../sim/constants.js';
import { phaseForTod } from '../../sim/routines.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

function possessing(seed = 7, id = 1) {
  return applyCommand(playing(seed), { type: 'possess', citizenId: id }).state;
}

describe('citizen actions', () => {
  it('lists the requested actions in data with ready and planned rows', () => {
    assert.equal(CITIZEN_ACTIONS, actionTable.actions);
    const ids = CITIZEN_ACTIONS.map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const want of ['work', 'trade', 'steal', 'campaign', 'vote', 'build']) {
      assert.ok(ids.includes(want), want);
    }
    for (const action of CITIZEN_ACTIONS) {
      assert.equal(typeof action.label, 'string');
      if (action.ready) {
        assert.equal(typeof action.effect, 'string');
        assert.equal(typeof action.text, 'string');
      } else {
        assert.equal(typeof action.dependsOn, 'string');
        assert.equal(canAct({ skyIsle: -1 }, action.id).reason, 'not-ready');
      }
    }
    assert.equal(findAction('work').ready, true);
    assert.equal(findAction('nope'), null);
    assert.equal(findAction(null), null);
  });

  it('validates the act command shape', () => {
    assert.equal(validateCommand({ type: 'act', citizenId: 1, action: 'work' }).ok, true);
    assert.equal(validateCommand({ type: 'act', citizenId: Number.NaN, action: 'work' }).reason, 'non-finite');
    assert.equal(validateCommand({ type: 'act', citizenId: 1, action: 'fly' }).reason, 'bad-action');
    assert.equal(validateCommand({ type: 'act', citizenId: 1 }).reason, 'bad-action');
  });

  it('lets the possessed citizen take up work at their calling spot', () => {
    const state = possessing(7, 1);
    const before = JSON.stringify(state);
    const prior = state.citizenRng;
    const acted = applyCommand(state, { type: 'act', citizenId: 1, action: 'work' });
    assert.equal(acted.ok, true);
    assert.equal(acted.applied, true);
    assert.equal(JSON.stringify(state), before, 'original state must not change');
    const who = acted.state.citizens.find((c) => c.id === 1);
    assert.equal(who.routine, who.role);
    assert.equal(who.role, 'Forager');
    assert.equal(who.status, 'Wandering into the green');
    assert.ok(Number.isFinite(who.tx) && Number.isFinite(who.tz));
    assert.notEqual(acted.state.citizenRng, prior);
    const line = acted.events.find((ev) => ev.type === 'chronicle');
    assert.match(line.text, /Neyra takes up today's calling — Forager/);
  });

  it('only accepts act for the citizen the player possesses', () => {
    const asGod = playing(7);
    const godTry = applyCommand(asGod, { type: 'act', citizenId: 1, action: 'work' });
    assert.equal(godTry.applied, false);
    assert.equal(godTry.state, asGod);
    assert.match(godTry.events[0].text, /possess/);

    const owned = possessing(7, 1);
    const otherTry = applyCommand(owned, { type: 'act', citizenId: 2, action: 'work' });
    assert.equal(otherTry.applied, false);
    assert.equal(otherTry.state, owned);
    assert.match(otherTry.events[0].text, /possess/);
  });

  it('refuses work for a sky-isle resident', () => {
    assert.equal(canAct({ skyIsle: 0 }, 'work').reason, 'on-sky-isle');
    assert.equal(canAct(null, 'work').reason, 'no-citizen');
  });

  it('lets the possessed citizen socialize when someone is in reach', () => {
    let state = possessing(7, 1);
    const a = state.citizens.find((c) => c.id === 1);
    const b = state.citizens.find((c) => c.id === 2);
    b.x = a.x + 0.4;
    b.z = a.z;
    b.y = a.y;
    const acted = applyCommand(state, { type: 'act', citizenId: 1, action: 'socialize' });
    assert.equal(acted.applied, true);
    const line = acted.events.find((ev) => ev.type === 'chronicle');
    assert.match(line.text, /Neyra talks with/);

    const alone = possessing(7, 1);
    for (const c of alone.citizens) {
      if (c.id === 1) continue;
      c.x += 500;
    }
    const empty = applyCommand(alone, { type: 'act', citizenId: 1, action: 'socialize' });
    assert.equal(empty.applied, false);
    assert.equal(empty.state, alone);
    assert.match(empty.events[0].text, /No one is close enough/);
  });

  it('reports planned actions as not ready without changing state', () => {
    const state = possessing(7, 1);
    const before = JSON.stringify(state);
    for (const id of ['build', 'trade', 'steal', 'campaign', 'vote']) {
      const tried = applyCommand(state, { type: 'act', citizenId: 1, action: id });
      assert.equal(tried.ok, true);
      assert.equal(tried.applied, false, id);
      assert.equal(tried.state, state, id);
      assert.equal(JSON.stringify(state), before);
      assert.match(tried.events[0].text, /is not ready yet/);
    }
    const events = [];
    const result = performAction(state, state.citizens[0], 'steal', { s: state.citizenRng }, events);
    assert.equal(result.reason, 'not-ready');
    assert.equal(events.length, 0);
  });

  it('routes the AI work routine through performAction without a chronicle line', () => {
    const state = playing(7);
    assert.equal(phaseForTod(state.tod), 'work');
    const who = state.citizens[0];
    assert.equal(who.state, 'ai');
    assert.equal(who.skyIsle, -1);
    const direct = JSON.parse(JSON.stringify(state));
    const sink = [];
    const ran = performAction(direct, direct.citizens[0], 'work', { s: state.citizenRng | 0 }, sink);
    assert.equal(ran.applied, true);
    assert.match(sink[0].text, /takes up today's calling/);
    const stepped = stepSim(state, [], FIXED_DT);
    const after = stepped.state.citizens[0];
    assert.equal(after.routine, direct.citizens[0].routine);
    assert.equal(after.tx, direct.citizens[0].tx);
    assert.equal(after.tz, direct.citizens[0].tz);
    assert.equal(after.going, direct.citizens[0].going);
    assert.equal(after.at, direct.citizens[0].at);
    assert.equal(stepped.events.some((ev) => ev.type === 'chronicle' && /takes up today's calling/.test(ev.text)), false);
    assert.equal(stepped.state.history.some((row) => /takes up today's calling/.test(row.text)), false);
  });

  it('routes the AI sleep and leisure phases through quiet catalog actions', () => {
    for (const [tod, phase] of [[0.2, 'sleep'], [0.8, 'leisure']]) {
      const state = playing(7);
      state.tod = tod;
      assert.equal(phaseForTod(state.tod), phase);
      const action = findAction(phase);
      assert.equal(action.ready, true);
      assert.equal(action.quiet, true);
      assert.equal(action.effect, phase);
      assert.equal(canAct(state.citizens[0], phase).ok, true);
      const direct = JSON.parse(JSON.stringify(state));
      const sink = [];
      const ran = performAction(direct, direct.citizens[0], phase, { s: state.citizenRng | 0 }, sink);
      assert.equal(ran.applied, true);
      assert.equal(sink.length, 0, phase + ' must add no event');
      assert.equal(direct.citizens[0].routine, phase);
      const stepped = stepSim(state, [], FIXED_DT);
      const after = stepped.state.citizens[0];
      assert.equal(after.routine, phase);
      for (const key of ['tx', 'tz', 'going', 'at', 'status', 'wait']) {
        assert.equal(after[key], direct.citizens[0][key], phase + ' ' + key);
      }
      assert.equal(stepped.events.some((ev) => ev.type === 'chronicle' && ev.text.includes(action.text)), false, phase + ' must add no chronicle line');
      assert.equal(stepped.state.history.some((row) => row.text.includes(action.text)), false, phase + ' must add no history row');
    }
  });

  it('runs inside a step and repeats for the same seed', () => {
    const run = () => stepSim(possessing(7, 1), [{ type: 'act', citizenId: 1, action: 'work' }], FIXED_DT).state;
    const a = run();
    const b = run();
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.equal(a.elapsed, FIXED_DT);
    const restored = JSON.parse(JSON.stringify(a));
    assert.deepEqual(restored, a);
  });
});
