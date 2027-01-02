import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import consequencesTable from '../../data/consequences.json' with { type: 'json' };
import { performAction } from '../../sim/actions.js';
import { applyCommand } from '../../sim/commands.js';
import {
  applyDeed,
  campaignBonusFor,
  CONSEQUENCE_RULES,
  LAW_ROWS,
  reputationOf,
  stepConsequences,
  voteWeightFor,
} from '../../sim/consequences.js';
import { FIXED_DT } from '../../sim/constants.js';
import { findInstitution, stepInstitutions } from '../../sim/institutions.js';
import { interact } from '../../sim/interact.js';
import { ALTAR } from '../../sim/layout.js';
import { loadState, saveState, SAVE_VERSION } from '../../sim/save.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

/** Play one step (founding the Stone bodies), then possess citizen `id`. */
function founded(seed = 7, id = 1) {
  const played = stepSim(createInitialState(seed), [{ type: 'begin' }], FIXED_DT).state;
  return applyCommand(played, { type: 'possess', citizenId: id }).state;
}

function newestBody(state, civId) {
  return state.institutions.filter((row) => row.civId === civId).at(-1);
}

describe('deed consequences: reputation, elections, and laws', () => {
  it('publishes reputation and law placeholders', () => {
    assert.equal(CONSEQUENCE_RULES, consequencesTable);
    assert.match(CONSEQUENCE_RULES.reputation._ownerDecision, /\[OWNER DECISION\]/);
    assert.match(CONSEQUENCE_RULES.laws._ownerDecision, /\[OWNER DECISION\]/);
    assert.equal(reputationOf({}), CONSEQUENCE_RULES.reputation.start);
    assert.equal(reputationOf({ reputation: -50 }), CONSEQUENCE_RULES.reputation.min);
    assert.equal(reputationOf({ reputation: 500 }), CONSEQUENCE_RULES.reputation.max);
    assert.equal(LAW_ROWS.length, 2);
    assert.deepEqual(LAW_ROWS.map((row) => row.trigger).sort(), ['disgraced', 'respected']);
    for (const row of LAW_ROWS) {
      assert.ok(findInstitution(row.id) === null, 'laws are not institutions');
      assert.equal(typeof row.label, 'string');
      assert.equal(typeof row.bonus.channel, 'string');
      assert.ok(Number.isFinite(row.bonus.amount));
    }
  });

  it('changes reputation only for the possessed citizen and clamps it', () => {
    const state = founded(7);
    const c = state.citizens.find((row) => row.id === 1);
    assert.equal(reputationOf(c), 50);

    // An AI citizen's deed never changes reputation.
    const ai = state.citizens.find((row) => row.id !== 1 && row.civId === c.civId);
    applyDeed(state, ai, 'steal', []);
    assert.equal(ai.reputation, undefined);

    // A god-view call does not count either: the citizen must be the player.
    const notPossessed = applyDeed(state, { id: 99, state: 'ai', civId: c.civId }, 'build', []);
    assert.equal(notPossessed, null);

    applyDeed(state, c, 'build', []);
    assert.equal(reputationOf(c), 55);
    applyDeed(state, c, 'steal', []);
    assert.equal(reputationOf(c), 47);
    for (let i = 0; i < 30; i++) applyDeed(state, c, 'build', []);
    assert.equal(reputationOf(c), 100);
    for (let i = 0; i < 40; i++) applyDeed(state, c, 'steal', []);
    assert.equal(reputationOf(c), 0);
  });

  it('runs deeds through actions and the altar offering', () => {
    const state = founded(7);
    const c = state.citizens.find((row) => row.id === 1);
    const ev = [];
    const acted = performAction(state, c, 'steal', { s: state.citizenRng }, ev);
    assert.equal(acted.applied, true);
    assert.equal(reputationOf(c), 42);
    assert.ok(ev.some((e) => e.type === 'chronicle' && e.citizenId === c.id && /steals/.test(e.text)));

    // Offering at the World Tree: stand on the altar with one bloom carried.
    const altarState = founded(7);
    const worshipper = altarState.citizens.find((row) => row.id === 1);
    altarState.carried = 1;
    worshipper.x = ALTAR.x;
    worshipper.z = ALTAR.z;
    const altarEvents = [];
    interact(altarState, altarEvents);
    assert.ok(altarEvents.some((e) => e.type === 'chronicle' && /offers a spirit bloom/.test(e.text)), 'offering ran');
    assert.equal(reputationOf(worshipper), 54);
  });

  it('respected deeds pass a Civic Charter and lift the tribe mood each step', () => {
    const state = founded(7);
    const c = state.citizens.find((row) => row.id === 1);
    const row = newestBody(state, c.civId);
    assert.ok(row, 'Stone body founded');
    const older = state.institutions.filter((item) => item.civId === c.civId && item !== row);
    c.reputation = 66;
    const ev = [];
    applyDeed(state, c, 'build', ev);
    assert.equal(reputationOf(c), 71);
    assert.equal(row.law, 'civic_charter');
    assert.equal(row.lawDay, state.day);
    assert.equal(row.lawBy, c.id);
    for (const item of older) assert.equal('law' in item, false, 'one active law per tribe');
    assert.ok(ev.some((e) => e.type === 'chronicle' && e.citizenId === c.id && /Civic Charter/.test(e.text)));

    const members = state.citizens.filter((m) => m.civId === c.civId);
    for (const m of members) m.mood = 50;
    stepConsequences(state, 1);
    const want = 50 + CONSEQUENCE_RULES.laws.rows.find((law) => law.id === 'civic_charter').bonus.amount;
    for (const m of members) assert.ok(Math.abs(m.mood - want) < 1e-9, 'charter mood bonus applied');

    // Changing to a disgraced deed replaces the law on the newest body.
    c.reputation = 35;
    row.holderId = c.id;
    const ev2 = [];
    applyDeed(state, c, 'steal', ev2);
    assert.equal(row.law, 'harsh_codes');
  });

  it('disgraced deeds pass Harsh Codes and recall a seated holder', () => {
    const state = founded(7);
    const c = state.citizens.find((row) => row.id === 1);
    const row = newestBody(state, c.civId);
    row.holderId = c.id;
    row.support = 2;
    row.campaignerId = c.id;
    row.votes = 1;
    c.reputation = 35;
    const ev = [];
    applyDeed(state, c, 'steal', ev);
    assert.equal(reputationOf(c), 27);
    assert.equal(row.law, 'harsh_codes');
    assert.equal(row.lawBy, c.id);
    assert.notEqual(row.holderId, c.id);
    const replacement = state.citizens.find((m) => m.id === row.holderId && m.civId === c.civId);
    assert.ok(replacement, 'another living tribe member took the seat');
    assert.equal(row.support, 0);
    assert.equal(row.campaignerId, 0);
    assert.equal(row.votes, 0);
    assert.ok(ev.some((e) => /Harsh Codes/.test(e.text) && e.citizenId === c.id));
    assert.ok(ev.some((e) => /recalled from/.test(e.text) && e.citizenId === c.id));

    // The replacement keeps the seat through the next institutions step.
    stepInstitutions(state, [], 0);
    assert.equal(row.holderId, replacement.id);

    for (const m of state.citizens.filter((item) => item.civId === c.civId)) m.mood = 50;
    stepConsequences(state, 1);
    const penalty = CONSEQUENCE_RULES.laws.rows.find((law) => law.id === 'harsh_codes').bonus.amount;
    assert.ok(penalty < 0);
    for (const m of state.citizens.filter((item) => item.civId === c.civId)) {
      assert.ok(Math.abs(m.mood - (50 + penalty)) < 1e-9, 'harsh codes mood penalty applied');
    }
  });

  it('recalls a disgraced holder from every civic body they hold', () => {
    const state = founded(7);
    const c = state.citizens.find((row) => row.id === 1);
    state.eraIndex = 1;
    stepInstitutions(state, [], 0);
    const bodies = state.institutions.filter((row) => row.civId === c.civId);
    assert.ok(bodies.length >= 2, 'the tribe has a Stone and a Neolithic body');
    for (const row of bodies) {
      row.holderId = c.id;
      row.support = 2;
      row.campaignerId = c.id;
      row.votes = 1;
    }
    c.reputation = 35;
    const ev = [];
    applyDeed(state, c, 'steal', ev);
    for (const row of bodies) {
      assert.notEqual(row.holderId, c.id, row.kind + ' kept the disgraced holder');
      assert.equal(row.support, 0);
      assert.equal(row.campaignerId, 0);
      assert.equal(row.votes, 0);
      const heir = state.citizens.find((m) => m.id === row.holderId && m.civId === c.civId);
      assert.ok(heir, 'a living tribe member took the seat');
    }
    assert.equal(ev.filter((e) => /recalled from/.test(e.text) && e.citizenId === c.id).length, bodies.length);
  });

  it('elections react to standing in campaign support and vote weight', () => {
    const state = founded(7);
    const c = state.citizens.find((row) => row.id === 1);
    const row = newestBody(state, c.civId);
    const rng = { s: state.citizenRng };

    // Start standing: campaign adds exactly one support point.
    assert.equal(campaignBonusFor(c), 0);
    assert.equal(voteWeightFor(c), 1);
    row.support = 0;
    row.campaignerId = 0;
    let ev = [];
    performAction(state, c, 'campaign', rng, ev);
    assert.equal(row.support, 1);
    assert.equal(row.campaignerId, c.id);

    // Respected: two support points per campaign, and the deed adds standing.
    row.support = 0;
    row.campaignerId = 0;
    row.holderId = 0;
    c.reputation = 70;
    assert.equal(campaignBonusFor(c), 1);
    ev = [];
    performAction(state, c, 'campaign', rng, ev);
    assert.equal(row.support, 2);
    assert.equal(campaignerId(row, c), true);
    assert.equal(reputationOf(c), 72);
    assert.equal(row.law, 'civic_charter', 'respected campaign deed passes a law');
    ev = [];
    performAction(state, c, 'campaign', rng, ev);
    assert.equal(row.support, 0, 'office reached and support reset');
    assert.equal(row.holderId, c.id);
    assert.ok(ev.some((e) => /takes office/.test(e.text)));

    // Disgraced: campaigning adds no support.
    row.support = 0;
    row.campaignerId = 0;
    c.reputation = 25;
    assert.equal(campaignBonusFor(c), -1);
    ev = [];
    performAction(state, c, 'campaign', rng, ev);
    assert.equal(row.support, 0);
    assert.equal(row.campaignerId, 0);
    assert.ok(ev.some((e) => /campaigns for/.test(e.text)));

    // Vote weight: respected voters cast more ballots, default citizens one.
    row.votes = 0;
    c.reputation = 80;
    assert.equal(voteWeightFor(c), 2);
    ev = [];
    performAction(state, c, 'vote', rng, ev);
    assert.equal(row.votes, 2);
    row.votes = 0;
    c.reputation = 50;
    assert.equal(voteWeightFor(c), 1);
    ev = [];
    performAction(state, c, 'vote', rng, ev);
    assert.equal(row.votes, 1);
  });

  it('round-trips reputation and law fields through the current save version', () => {
    const state = founded(7);
    const c = state.citizens.find((row) => row.id === 1);
    c.reputation = 66;
    applyDeed(state, c, 'build', []);
    const row = newestBody(state, c.civId);
    assert.equal(row.law, 'civic_charter');
    const text = saveState(state);
    assert.equal(JSON.parse(text).version, SAVE_VERSION);
    assert.equal(SAVE_VERSION, 7);
    const loaded = loadState(text);
    const lc = loaded.citizens.find((item) => item.id === 1);
    assert.equal(reputationOf(lc), 71);
    assert.equal(newestBody(loaded, lc.civId).law, 'civic_charter');
    assert.equal(newestBody(loaded, lc.civId).lawBy, c.id);
    for (const m of loaded.citizens.filter((item) => item.civId === lc.civId)) m.mood = 50;
    stepConsequences(loaded, 1);
    for (const m of loaded.citizens.filter((item) => item.civId === lc.civId)) {
      assert.ok(m.mood > 50);
    }
  });
});

function campaignerId(row, c) {
  return row.campaignerId === c.id;
}
