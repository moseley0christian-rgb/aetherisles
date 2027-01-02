import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyCommand } from '../../sim/commands.js';
import { FIXED_DT } from '../../sim/constants.js';
import { citizenStory, formatHistoryEvent, recordHistory } from '../../sim/history.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

describe('citizen story view over the history ledger', () => {
  it('keeps optional actor tags on formatted and recorded rows', () => {
    assert.deepEqual(
      formatHistoryEvent({ type: 'chronicle', text: 'Neyra gathers', citizenId: 5, civId: 'reedmark' }),
      { kind: 'chronicle', text: 'Neyra gathers', citizenId: 5, civId: 'reedmark' },
    );
    assert.deepEqual(
      formatHistoryEvent({ type: 'birth', name: 'Mira', role: 'Farmer', citizenId: 9, civId: 'reedmark' }),
      { kind: 'birth', text: 'Mira is born as Farmer', citizenId: 9, civId: 'reedmark' },
    );
    assert.deepEqual(
      formatHistoryEvent({ type: 'chronicle', text: 'Untagged' }),
      { kind: 'chronicle', text: 'Untagged' },
    );
    assert.equal(formatHistoryEvent({ type: 'chronicle', text: 'Bad tag', citizenId: 1.5 }).citizenId, undefined);

    const state = createInitialState(7);
    recordHistory(state, [
      { type: 'birth', name: 'A', role: 'Farmer', citizenId: 4, civId: 'x' },
      { type: 'chronicle', text: 'A acts', citizenId: 4, civId: 'x' },
      { type: 'chronicle', text: 'World line' },
    ]);
    assert.equal(state.history[0].citizenId, 4);
    assert.equal(state.history[0].civId, 'x');
    assert.equal(state.history[1].citizenId, 4);
    assert.equal('citizenId' in state.history[2], false);
    assert.equal('civId' in state.history[2], false);
  });

  it('filters one citizen story to personal rows and era lines in their lifetime', () => {
    const state = createInitialState(7);
    state.citizens = [{ id: 5, name: 'Mira', role: 'Farmer', civId: 'reedmark', skyIsle: -1 }];
    state.history = [
      { seq: 1, day: 1, elapsed: 1, kind: 'era', text: 'Stone begins — old times' },
      { seq: 2, day: 1, elapsed: 2, kind: 'chronicle', text: 'World before Mira' },
      { seq: 3, day: 1, elapsed: 3, kind: 'birth', text: 'Mira is born as Farmer', citizenId: 5, civId: 'reedmark' },
      { seq: 4, day: 1, elapsed: 4, kind: 'chronicle', text: 'Mira takes up the work', citizenId: 5, civId: 'reedmark' },
      { seq: 5, day: 2, elapsed: 10, kind: 'era', text: 'Neolithic begins — new times' },
      { seq: 6, day: 2, elapsed: 11, kind: 'chronicle', text: 'Someone else acts', citizenId: 3, civId: 'reedmark' },
      { seq: 7, day: 2, elapsed: 12, kind: 'milestone', text: 'Neolithic reaches 25% toward Bronze' },
      { seq: 8, day: 3, elapsed: 20, kind: 'chronicle', text: 'Mira offers a bloom', citizenId: 5, civId: 'reedmark' },
    ];
    const story = citizenStory(state, 5, 30);
    assert.equal(story.name, 'Mira');
    assert.equal(story.role, 'Farmer');
    assert.equal(story.civId, 'reedmark');
    assert.equal(story.bornSeq, 3);
    assert.deepEqual(story.rows.map((r) => r.seq), [3, 4, 5, 7, 8]);
    assert.deepEqual(story.rows.map((r) => r.personal), [true, true, false, false, true]);

    const trimmed = citizenStory(state, 5, 3);
    assert.deepEqual(trimmed.rows.map((r) => r.seq), [5, 7, 8]);

    const unknown = citizenStory(state, 99);
    assert.equal(unknown.name, '');
    assert.equal(unknown.bornSeq, null);
    assert.deepEqual(unknown.rows.map((r) => r.seq), [1, 5, 7], 'no birth row means era lines from ledger start');
  });

  it('tags a possessed deed and a birth in the live ledger', () => {
    let state = stepSim(playing(7), [], FIXED_DT).state;
    state = stepSim(state, [
      { type: 'possess', citizenId: 1 },
      { type: 'act', citizenId: 1, action: 'work' },
    ], FIXED_DT).state;
    const deed = state.history.find((row) => row.citizenId === 1 && row.kind === 'chronicle');
    assert.ok(deed, 'expected a tagged work row');
    assert.match(deed.text, /^.+ takes up today's calling — /);
    const actor = state.citizens.find((c) => c.id === 1);
    assert.equal(actor.civId, 'reedmark');
    assert.equal(deed.civId, actor.civId);
    const story = citizenStory(state, 1, 30);
    assert.equal(story.name, actor.name);
    assert.ok(story.rows.some((row) => row.seq === deed.seq && row.personal));

    state.eraIndex = 1;
    state.spawnTimer = 0;
    let birthRow = null;
    for (let i = 0; i < 200 && !birthRow; i++) {
      state = stepSim(state, [], FIXED_DT).state;
      birthRow = state.history.find((row) => row.kind === 'birth' && Number.isInteger(row.citizenId));
    }
    assert.ok(birthRow, 'expected a tagged birth row');
    const child = state.citizens.find((c) => c.id === birthRow.citizenId);
    assert.ok(child, 'the born citizen must exist in state');
    assert.ok(child.civId, 'the newborn joins a tribe during the step');
    const childStory = citizenStory(state, child.id, 30);
    assert.equal(childStory.bornSeq, birthRow.seq);
    assert.equal(childStory.rows[0].kind, 'birth');
    assert.equal(childStory.rows[0].text, child.name + ' is born as ' + child.role);
  });

  it('reads an old-age fate row for the citizen it names', () => {
    const state = playing(7);
    const c = state.citizens[0];
    c.age = 9999;
    let fate = null;
    let next = state;
    for (let i = 0; i < 40 && !fate; i++) {
      next = stepSim(next, [], FIXED_DT).state;
      fate = next.history.find((row) => row.citizenId === c.id && /old age/.test(row.text));
    }
    assert.ok(fate, 'expected a tagged old-age row');
    const story = citizenStory(next, c.id, 30);
    assert.equal(story.name, '');
    assert.ok(story.rows.some((row) => row.text === fate.text && row.personal));
  });

  it('survives save and load with tagged rows and story replay', () => {
    const state = playing(7);
    const stepped = stepSim(state, [
      { type: 'possess', citizenId: 1 },
      { type: 'act', citizenId: 1, action: 'work' },
    ], FIXED_DT).state;
    const restored = JSON.parse(JSON.stringify(stepped));
    assert.deepEqual(restored.history, stepped.history);
    assert.deepEqual(citizenStory(restored, 1, 30), citizenStory(stepped, 1, 30));
  });
});
