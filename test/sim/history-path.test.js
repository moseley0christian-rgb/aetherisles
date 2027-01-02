import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIXED_DT } from '../../sim/constants.js';
import { applyCommand } from '../../sim/commands.js';
import { CIV_RULES, pathCauseFor, relationBetween } from '../../sim/civs.js';
import { citizenStory, formatHistoryEvent, HISTORY_RULES, recordHistory } from '../../sim/history.js';
import { loadState, saveState, SAVE_VERSION } from '../../sim/save.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

function founded(seed = 7, id = 1) {
  const played = stepSim(createInitialState(seed), [{ type: 'begin' }], FIXED_DT).state;
  return applyCommand(played, { type: 'possess', citizenId: id }).state;
}

function citizen(state, id) {
  return state.citizens.find((c) => c.id === id);
}

function civ(state, id) {
  return state.civs.find((c) => c.id === id);
}

function clearArea(state, keep, x = -95, z = 0) {
  for (const c of state.citizens) {
    if (c.skyIsle >= 0 || keep.includes(c.id)) continue;
    c.x = x;
    c.z = z;
  }
}

/** Keep the two main tribes apart on the map so border friction is zero. */
function calmDiplomacy(state) {
  for (const row of state.civs) {
    if (row.location === 'main-island') row.claims = [{ x: row.home.x, z: row.home.z, radius: 4 }];
  }
  const rel = relationBetween(state, 'reedmark', 'goldhollow');
  rel.raids = 0;
  rel.warCool = 0;
  return rel;
}

/** Make goldhollow the only partner a reedmark trade can clear with. */
function tradeWithGoldhollowOnly(state) {
  civ(state, 'reedmark').stock.food = 40;
  civ(state, 'reedmark').stock.wealth = 20;
  civ(state, 'goldhollow').stock.food = 40;
  civ(state, 'goldhollow').stock.wealth = 20;
  civ(state, 'mossveil').stock.food = 0;
  civ(state, 'mossveil').stock.wealth = 0;
}

function tickDiplomacy(state) {
  state.civTimer = 0;
  return stepSim(state, [], FIXED_DT).state;
}

describe('history path rows and deed causes', () => {
  it('publishes a placeholder cause window and keeps the path flag on history rows', () => {
    assert.ok(HISTORY_RULES.causeWindow > 0);
    assert.match(HISTORY_RULES.causeWindow_ownerDecision, /\[OWNER DECISION\]/);
    assert.deepEqual(
      formatHistoryEvent({ type: 'chronicle', text: 'A and B go to war', citizenId: 1, civId: 'reedmark', path: true }),
      { kind: 'chronicle', text: 'A and B go to war', citizenId: 1, civId: 'reedmark', path: true },
    );
    const plain = formatHistoryEvent({ type: 'chronicle', text: 'Plain line', citizenId: 1, civId: 'reedmark' });
    assert.equal('path' in plain, false);
    const state = createInitialState(7);
    recordHistory(state, [{ type: 'chronicle', text: 'Path line', citizenId: 2, civId: 'reedmark', path: true }]);
    assert.equal(state.history[0].path, true);
    assert.equal(state.history[0].citizenId, 2);
  });

  it('shows a tribe\u2019s path rows in its members\u2019 stories, and marks the actor\u2019s own row personal', () => {
    const state = createInitialState(7);
    state.citizens = [
      { id: 5, name: 'Mira', role: 'Farmer', civId: 'reedmark', skyIsle: -1 },
      { id: 6, name: 'Tobin', role: 'Farmer', civId: 'goldhollow', skyIsle: -1 },
    ];
    state.history = [
      { seq: 1, day: 1, elapsed: 1, kind: 'era', text: 'Stone begins — old times' },
      { seq: 2, day: 1, elapsed: 2, kind: 'birth', text: 'Mira is born as Farmer', citizenId: 5, civId: 'reedmark' },
      { seq: 3, day: 1, elapsed: 3, kind: 'chronicle', text: 'Reedmark and Goldhollow go to war — after Mira\u2019s theft', citizenId: 5, civId: 'reedmark', path: true },
      { seq: 4, day: 2, elapsed: 4, kind: 'chronicle', text: 'Reedmark\u2019s other deed', citizenId: 7, civId: 'reedmark' },
      { seq: 5, day: 2, elapsed: 5, kind: 'chronicle', text: 'Reedmark and Mossveil swear an alliance — after Tobin\u2019s trade', citizenId: 7, civId: 'reedmark', path: true },
      { seq: 6, day: 3, elapsed: 6, kind: 'chronicle', text: 'Mossveil and Ashen Court go to war', path: true, civId: 'mossveil' },
    ];
    const mira = citizenStory(state, 5, 30);
    assert.deepEqual(mira.rows.map((r) => r.seq), [2, 3, 5]);
    assert.deepEqual(mira.rows.map((r) => r.personal), [true, true, false]);
    assert.deepEqual(mira.rows.map((r) => r.path === true), [false, true, true]);
    const tobin = citizenStory(state, 6, 30);
    assert.deepEqual(tobin.rows.map((r) => r.seq), [1], 'path rows for other tribes stay out of this story');
  });

  it('expires a deed cause after the window', () => {
    const state = founded(7, 1);
    const rel = relationBetween(state, 'reedmark', 'goldhollow');
    const p = citizen(state, 1);
    state.elapsed = 300;
    rel.deedCitizenId = 1;
    rel.deedName = p.name;
    rel.deedCivId = 'reedmark';
    rel.deedKind = 'theft_seen';
    rel.deedElapsed = 300 - HISTORY_RULES.causeWindow + 1;
    const fresh = pathCauseFor(state, rel);
    assert.equal(fresh.name, p.name);
    assert.equal(fresh.word, 'theft');
    assert.equal(fresh.citizenId, 1);
    rel.deedElapsed = 300 - HISTORY_RULES.causeWindow - 1;
    assert.equal(pathCauseFor(state, rel), null);
  });

  it('records a player theft as the cause of a war in the chronicle and the tribe\u2019s stories', () => {
    let state = founded(7, 1);
    const p = citizen(state, 1);
    const rel = calmDiplomacy(state);
    tradeWithGoldhollowOnly(state);
    rel.stance = 'neutral';
    rel.score = CIV_RULES.warAt - 5;
    state.elapsed = 200;
    const gold = state.citizens.find((c) => c.id !== 1 && c.civId === 'goldhollow');
    clearArea(state, [1, gold.id]);
    p.x = 30;
    p.z = 0;
    gold.x = 31.8;
    gold.z = 0;
    state = stepSim(state, [{ type: 'act', citizenId: 1, action: 'theft' }], FIXED_DT).state;
    const afterTheft = relationBetween(state, 'reedmark', 'goldhollow');
    assert.equal(afterTheft.deedKind, 'theft_seen');
    assert.equal(afterTheft.deedCitizenId, 1);
    state = tickDiplomacy(state);
    assert.equal(relationBetween(state, 'reedmark', 'goldhollow').stance, 'war');
    const row = state.history.find((r) => r.path === true && /go to war/.test(r.text));
    assert.ok(row, 'expected a path row for the war');
    assert.match(row.text, new RegExp('after ' + p.name + '\u2019s theft'));
    assert.equal(row.citizenId, 1);
    assert.equal(row.civId, 'reedmark');
    assert.equal(state.history.some((r) => r.citizenId === 1 && /go to war/.test(r.text)), true);

    const actorStory = citizenStory(state, 1, 40);
    const own = actorStory.rows.find((r) => r.seq === row.seq);
    assert.ok(own && own.personal === true && own.path === true);
    const kin = state.citizens.find((c) => c.id !== 1 && c.civId === 'reedmark' && c.skyIsle < 0);
    assert.ok(kin, 'expected another member of the actor\u2019s tribe');
    const kinStory = citizenStory(state, kin.id, 40);
    const shared = kinStory.rows.find((r) => r.seq === row.seq);
    assert.ok(shared, 'tribe members see the path row');
    assert.equal(shared.personal, false);
    assert.equal(shared.path, true);
    const rivalStory = citizenStory(state, gold.id, 40);
    assert.equal(rivalStory.rows.some((r) => r.seq === row.seq), false, 'the other tribe does not see it as its own path');

    assert.equal(SAVE_VERSION, 7);
    const loaded = loadState(saveState(state));
    assert.deepEqual(loaded, state);
    assert.equal(loaded.history.find((r) => r.seq === row.seq).path, true);
    assert.equal(relationBetween(loaded, 'reedmark', 'goldhollow').deedKind, 'theft_seen');
  });

  it('records a player trade as the cause of a bitter peace', () => {
    let state = founded(7, 1);
    const p = citizen(state, 1);
    const rel = calmDiplomacy(state);
    tradeWithGoldhollowOnly(state);
    rel.stance = 'war';
    rel.score = CIV_RULES.warAt + CIV_RULES.truceGap - 5.5;
    rel.warLeft = 30;
    rel.kills = 0;
    state.elapsed = 200;
    state = stepSim(state, [{ type: 'act', citizenId: 1, action: 'trade' }], FIXED_DT).state;
    assert.equal(relationBetween(state, 'reedmark', 'goldhollow').deedKind, 'trade');
    state = tickDiplomacy(state);
    assert.notEqual(relationBetween(state, 'reedmark', 'goldhollow').stance, 'war');
    const row = state.history.find((r) => r.path === true && /bitter peace/.test(r.text));
    assert.ok(row, 'expected a path row for the peace');
    assert.match(row.text, new RegExp('after ' + p.name + '\u2019s trade'));
    assert.equal(row.citizenId, 1);
    assert.equal(row.civId, 'reedmark');
  });

  it('records a player trade as the cause of an alliance', () => {
    let state = founded(7, 1);
    const p = citizen(state, 1);
    const rel = calmDiplomacy(state);
    tradeWithGoldhollowOnly(state);
    rel.stance = 'neutral';
    rel.score = CIV_RULES.alliedAt - 1;
    state.elapsed = 200;
    state = stepSim(state, [{ type: 'act', citizenId: 1, action: 'trade' }], FIXED_DT).state;
    state = tickDiplomacy(state);
    assert.equal(relationBetween(state, 'reedmark', 'goldhollow').stance, 'allied');
    const row = state.history.find((r) => r.path === true && /swear an alliance/.test(r.text));
    assert.ok(row, 'expected a path row for the alliance');
    assert.match(row.text, new RegExp('after ' + p.name + '\u2019s trade'));
    assert.equal(row.citizenId, 1);
    assert.equal(row.civId, 'reedmark');
  });

  it('leaves a war caused without a fresh deed untagged', () => {
    let state = founded(7, 1);
    const rel = calmDiplomacy(state);
    tradeWithGoldhollowOnly(state);
    rel.stance = 'neutral';
    rel.score = CIV_RULES.warAt - 30;
    const p = citizen(state, 1);
    rel.deedCitizenId = 1;
    rel.deedName = p.name;
    rel.deedCivId = 'reedmark';
    rel.deedKind = 'theft';
    state.elapsed = 400;
    rel.deedElapsed = 400 - HISTORY_RULES.causeWindow - 5;
    state = tickDiplomacy(state);
    assert.equal(relationBetween(state, 'reedmark', 'goldhollow').stance, 'war');
    const row = state.history.find((r) => /go to war/.test(r.text));
    assert.ok(row);
    assert.equal(row.path, undefined);
    assert.equal(row.citizenId, undefined);
    assert.doesNotMatch(row.text, /after /);
  });
});
