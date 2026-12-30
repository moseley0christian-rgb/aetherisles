import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyCommand } from '../../sim/commands.js';
import { ERAS, FIXED_DT } from '../../sim/constants.js';
import { formatHistoryEvent, HISTORY_RULES, recordHistory } from '../../sim/history.js';
import { createInitialState } from '../../sim/state.js';
import { stepHost, stepSim } from '../../sim/step.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

describe('world history ledger', () => {
  it('boots empty and records the opening chronicle line', () => {
    const boot = createInitialState(7);
    assert.deepEqual(boot.history, []);
    assert.equal(boot.nextHistorySeq, 1);
    const first = stepSim(boot, [{ type: 'begin' }], FIXED_DT).state;
    assert.ok(first.history.length >= 1);
    assert.equal(first.history[0].kind, 'chronicle');
    assert.equal(first.history[0].seq, 1);
    assert.equal(first.history[0].day, 1);
    assert.equal(first.nextHistorySeq, first.history.length + 1);
    assert.match(first.history[0].text, /world awakens/);
  });

  it('records an age crossing and a birth with plain text', () => {
    let state = playing(7);
    state.eraIndex = 0;
    state.progress = ERAS[0].need - 0.0001;
    let stepped = stepSim(state, [], FIXED_DT);
    state = stepped.state;
    const eraRow = state.history.find((row) => row.kind === 'era');
    assert.ok(eraRow, 'expected an era row');
    assert.match(eraRow.text, /^Neolithic begins/);

    state.eraIndex = 1;
    state.spawnTimer = 0;
    let birth = null;
    for (let i = 0; i < 120 && !birth; i++) {
      stepped = stepSim(state, [], FIXED_DT);
      state = stepped.state;
      birth = stepped.events.find((ev) => ev.type === 'birth');
    }
    assert.ok(birth, 'expected a birth');
    const birthRow = state.history.find((row) => row.kind === 'birth');
    assert.ok(birthRow, 'expected a birth row');
    assert.equal(birthRow.text, birth.name + ' is born as ' + birth.role);
    let last = 0;
    for (const row of state.history) {
      assert.ok(row.seq > last, 'seq must grow');
      last = row.seq;
      assert.equal(Number.isFinite(row.elapsed), true);
      assert.equal(Number.isInteger(row.day), true);
    }
  });

  it('formats every recorded event type and ignores other events', () => {
    assert.deepEqual(formatHistoryEvent({ type: 'chronicle', text: 'A line' }), { kind: 'chronicle', text: 'A line' });
    assert.equal(formatHistoryEvent({ type: 'chronicle', text: '' }), null);
    assert.equal(formatHistoryEvent({ type: 'chronicle', text: 'Blessing armed', toast: true }), null);
    assert.deepEqual(formatHistoryEvent({ type: 'era', name: 'Bronze', sub: 'Metalwork & the sky opens' }), {
      kind: 'era',
      text: 'Bronze begins — Metalwork & the sky opens',
    });
    assert.deepEqual(formatHistoryEvent({ type: 'birth', name: 'Neyra', role: 'Farmer' }), {
      kind: 'birth',
      text: 'Neyra is born as Farmer',
    });
    assert.deepEqual(formatHistoryEvent({ type: 'milestone', index: 1, eraName: 'Stone', nextEraName: 'Neolithic' }), {
      kind: 'milestone',
      text: 'Stone reaches 50% toward Neolithic',
    });
    assert.equal(formatHistoryEvent({ type: 'fx', kind: 'clash' }), null);
    assert.equal(formatHistoryEvent(null), null);
  });

  it('trims the ledger to the cap and keeps the newest rows', () => {
    const state = createInitialState(7);
    const events = [];
    for (let i = 0; i < HISTORY_RULES.capacity + 15; i++) events.push({ type: 'chronicle', text: 'line ' + i });
    recordHistory(state, events);
    assert.equal(state.history.length, HISTORY_RULES.capacity);
    assert.equal(state.history[0].text, 'line 15');
    assert.equal(state.history[state.history.length - 1].text, 'line ' + (HISTORY_RULES.capacity + 14));
    assert.equal(state.nextHistorySeq, HISTORY_RULES.capacity + 16);
  });

  it('records a paused host chronicle and leaves the paused state unchanged', () => {
    const paused = playing(7);
    paused.speed = 0;
    const before = JSON.stringify(paused);
    const armed = stepHost(paused, [{ type: 'arm', power: 'bless' }], null);
    assert.equal(armed.state.elapsed, paused.elapsed);
    assert.equal(armed.state.history.length, 0, 'toast hints are not history rows');
    assert.equal(JSON.stringify(paused), before, 'paused stepHost must not change the input state');
    const picked = stepHost(paused, [{ type: 'pick', citizenId: 1 }], null);
    assert.equal(picked.state.elapsed, paused.elapsed);
    assert.equal(picked.state.history.length, 1);
    assert.equal(picked.state.history[0].kind, 'chronicle');
    assert.match(picked.state.history[0].text, /^Watching /);
    assert.equal(JSON.stringify(paused), before, 'paused stepHost must not change the input state');
  });

  it('repeats history for the same seed and survives JSON', () => {
    const run = () => {
      let state = playing(7);
      const script = [{ type: 'cast', power: 'rain', x: 4, z: 4 }, { type: 'cast', power: 'bless', x: 5, z: 7 }];
      for (let i = 0; i < 600; i++) state = stepSim(state, i === 0 ? script : [], FIXED_DT).state;
      return state;
    };
    const a = run();
    const b = run();
    assert.ok(a.history.length > 1);
    assert.equal(JSON.stringify(a.history), JSON.stringify(b.history));
    const restored = JSON.parse(JSON.stringify(a));
    assert.deepEqual(restored.history, a.history);
  });
});
