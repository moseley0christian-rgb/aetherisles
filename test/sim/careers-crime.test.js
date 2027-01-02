import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIXED_DT } from '../../sim/constants.js';
import { applyCommand, validateCommand } from '../../sim/commands.js';
import { bondFor, careerOf, CAREER_RULES, findAction, performAction, RELATIONSHIP_RULES } from '../../sim/actions.js';
import { citizenStory } from '../../sim/history.js';
import { findInstitution, stepInstitutions } from '../../sim/institutions.js';
import { CONSEQUENCE_RULES, reputationOf, standingTier } from '../../sim/consequences.js';
import { loadState, saveState, SAVE_VERSION } from '../../sim/save.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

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

/** Move every main-isle citizen except the listed ids to a far corner. */
function clearArea(state, keep, x = -95, z = 0) {
  for (const c of state.citizens) {
    if (c.skyIsle >= 0 || keep.includes(c.id)) continue;
    c.x = x;
    c.z = z;
  }
}

function otherMain(state, notId) {
  return state.citizens.find((c) => c.id !== notId && c.skyIsle < 0);
}

describe('careers, crime, and relationships tables', () => {
  it('publishes five careers and four new shared actions as placeholders', () => {
    assert.deepEqual(CAREER_RULES.careers.map((row) => row.id), ['carpenter', 'farmer', 'trader', 'guard', 'priest']);
    assert.ok(CAREER_RULES.workNeeded >= 1);
    assert.match(CAREER_RULES._ownerDecision, /\[OWNER DECISION\]/);
    for (const row of CAREER_RULES.careers) {
      assert.ok(row.label && row.channel && row.amount > 0, row.id);
      assert.equal(typeof row.mood, 'number', row.id);
      assert.ok(careerOf(row.id));
    }
    assert.equal(careerOf('wizard'), null);
    for (const id of ['vocation', 'befriend', 'theft', 'burglary']) {
      const row = findAction(id);
      assert.ok(row, id);
      assert.equal(row.ready, true, id);
      assert.equal(row.page, false, id);
      assert.match(row._ownerDecision, /\[OWNER DECISION\]/, id);
    }
    assert.match(RELATIONSHIP_RULES._ownerDecision, /\[OWNER DECISION\]/);
    assert.ok(RELATIONSHIP_RULES.talkBond > 0 && RELATIONSHIP_RULES.befriendBond > 0);
    assert.ok(RELATIONSHIP_RULES.friendAt > RELATIONSHIP_RULES.talkBond);
    assert.ok(RELATIONSHIP_RULES.max >= RELATIONSHIP_RULES.friendAt);
    for (const key of ['vocation', 'befriend', 'theft', 'theft_seen', 'burglary', 'burglary_seen']) {
      assert.equal(typeof CONSEQUENCE_RULES.reputation.deeds[key], 'number', key);
    }
    assert.ok(CONSEQUENCE_RULES.reputation.deeds.theft_seen < CONSEQUENCE_RULES.reputation.deeds.theft);
    assert.ok(CONSEQUENCE_RULES.reputation.deeds.burglary_seen < CONSEQUENCE_RULES.reputation.deeds.burglary);
  });

  it('validates the optional career field on the act command', () => {
    assert.equal(validateCommand({ type: 'act', citizenId: 1, action: 'vocation', career: 'guard' }).ok, true);
    const bad = validateCommand({ type: 'act', citizenId: 1, action: 'vocation', career: 5 });
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'bad-career');
  });
});

describe('careers and the shared work loop', () => {
  it('lets a possessed citizen take up a trade and finish a job after three shifts', () => {
    let state = founded(7, 1);
    const p = citizen(state, 1);
    p.role = 'Herbalist';
    p.mood = 50;
    const picked = applyCommand(state, { type: 'act', citizenId: 1, action: 'vocation', career: 'carpenter' });
    assert.equal(picked.applied, true);
    const afterPick = citizen(picked.state, 1);
    assert.equal(afterPick.career, 'carpenter');
    assert.equal(afterPick.careerProgress, 0);
    assert.equal(afterPick.careerJobs, 0);
    assert.equal(afterPick.mood, 52);
    assert.ok(picked.events.some((ev) => /takes up the trade of Carpenter/.test(ev.text || '')));
    state = picked.state;
    civ(state, 'reedmark').stock.wood = 20;

    const first = applyCommand(state, { type: 'act', citizenId: 1, action: 'work' });
    assert.equal(first.applied, true);
    assert.equal(citizen(first.state, 1).careerProgress, 1);
    assert.equal(citizen(first.state, 1).careerJobs, 0);
    assert.equal(civ(first.state, 'reedmark').stock.wood, 20);
    const second = applyCommand(first.state, { type: 'act', citizenId: 1, action: 'work' });
    assert.equal(citizen(second.state, 1).careerProgress, 2);
    assert.equal(civ(second.state, 'reedmark').stock.wood, 20);
    const third = applyCommand(second.state, { type: 'act', citizenId: 1, action: 'work' });
    assert.equal(third.applied, true);
    const done = citizen(third.state, 1);
    assert.equal(done.careerProgress, 0);
    assert.equal(done.careerJobs, 1);
    assert.equal(civ(third.state, 'reedmark').stock.wood, 22, 'the carpenter job pays 2 wood');
    assert.ok(third.events.some((ev) => /finishes a carpenter\u2019s job \(\+2 wood\)/.test(ev.text || '')));
  });

  it('pays every trade through performAction for AI and player citizens alike', () => {
    const base = founded(7, 1);
    const expectations = {
      carpenter: (s) => civ(s, 'reedmark').stock.wood,
      farmer: (s) => s.food,
      trader: (s) => civ(s, 'reedmark').stock.wealth,
      guard: (s) => civ(s, 'reedmark').morale,
      priest: (s) => s.faith,
    };
    for (const [id, read] of Object.entries(expectations)) {
      const state = JSON.parse(JSON.stringify(base));
      const p = citizen(state, 1);
      p.state = 'ai';
      p.role = 'Herbalist';
      p.career = id;
      p.careerProgress = 0;
      civ(state, 'reedmark').stock.wood = 20;
      civ(state, 'reedmark').stock.wealth = 20;
      civ(state, 'reedmark').morale = 50;
      state.food = 50;
      state.faith = 50;
      const before = read(state);
      const rng = { s: state.citizenRng | 0 };
      for (let i = 0; i < CAREER_RULES.workNeeded; i++) {
        const out = performAction(state, p, 'work', rng, []);
        assert.equal(out.applied, true, id);
      }
      const amount = careerOf(id).amount;
      assert.equal(p.careerJobs, 1, id);
      assert.equal(p.careerProgress, 0, id);
      assert.ok(Math.abs(read(state) - (before + amount)) < 1e-9, id + ' paid ' + amount);
    }
  });

  it('cycles trades with Vocation and refuses an unknown trade', () => {
    let state = founded(7, 1);
    const first = applyCommand(state, { type: 'act', citizenId: 1, action: 'vocation' });
    assert.equal(first.applied, true);
    assert.equal(citizen(first.state, 1).career, 'carpenter', 'cycles from no trade to the first');
    const second = applyCommand(first.state, { type: 'act', citizenId: 1, action: 'vocation' });
    assert.equal(citizen(second.state, 1).career, 'farmer');
    const bad = applyCommand(second.state, { type: 'act', citizenId: 1, action: 'vocation', career: 'wizard' });
    assert.equal(bad.applied, false);
    assert.equal(bad.state, second.state);
    assert.match(bad.events[0].text, /No such trade: wizard/);
  });
});

describe('theft and burglary with witnesses', () => {
  it('theft unseen takes goods quietly; a witness makes it a harsher deed', () => {
    let state = founded(7, 1);
    const p = citizen(state, 1);
    const victim = otherMain(state, 1);
    clearArea(state, [1, victim.id]);
    p.x = 30;
    p.z = 0;
    victim.x = 33;
    victim.z = 0;
    civ(state, 'reedmark').stock.food = 10;
    civ(state, 'reedmark').stock.wealth = 5;
    civ(state, victim.civId).stock.food = 20;
    civ(state, victim.civId).stock.wealth = 10;
    const before = reputationOf(p);
    const quiet = applyCommand(state, { type: 'act', citizenId: 1, action: 'theft' });
    assert.equal(quiet.applied, true);
    assert.equal(civ(quiet.state, 'reedmark').stock.food, 11);
    assert.equal(civ(quiet.state, 'reedmark').stock.wealth, 6);
    assert.equal(civ(quiet.state, victim.civId).stock.food, 19);
    assert.equal(civ(quiet.state, victim.civId).stock.wealth, 9);
    assert.equal(reputationOf(citizen(quiet.state, 1)), before + CONSEQUENCE_RULES.reputation.deeds.theft);
    assert.ok(quiet.events.some((ev) => /steals 1 food and 1 coin from/.test(ev.text || '') && /unseen/.test(ev.text || '')));
    assert.equal(citizen(quiet.state, victim.id).memory.some((m) => m.kind === 'witness'), false);

    let seenState = founded(7, 1);
    const thief = citizen(seenState, 1);
    const mark = otherMain(seenState, 1);
    const witness = seenState.citizens.find((c) => c.id !== 1 && c.id !== mark.id && c.skyIsle < 0);
    clearArea(seenState, [1, mark.id, witness.id]);
    thief.x = 30;
    thief.z = 0;
    mark.x = 31.8;
    mark.z = 0;
    witness.x = 31;
    witness.z = 1.2;
    witness.mood = 50;
    mark.mood = 50;
    civ(seenState, 'reedmark').stock.food = 10;
    civ(seenState, 'reedmark').stock.wealth = 5;
    civ(seenState, mark.civId).stock.food = 20;
    civ(seenState, mark.civId).stock.wealth = 10;
    seenState.relations.forEach((r) => { r.score = 0; });
    const seen = applyCommand(seenState, { type: 'act', citizenId: 1, action: 'theft' });
    assert.equal(seen.applied, true);
    assert.equal(reputationOf(citizen(seen.state, 1)), 50 + CONSEQUENCE_RULES.reputation.deeds.theft_seen);
    assert.ok(seen.events.some((ev) => /seen by 2 witnesses/.test(ev.text || '')));
    assert.ok(seen.events.some((ev) => ev.type === 'toast' && /Theft witnessed/.test(ev.text)));
    assert.equal(citizen(seen.state, witness.id).mood, 47);
    assert.ok(citizen(seen.state, witness.id).memory.some((m) => m.kind === 'witness'));
    assert.equal(citizen(seen.state, mark.id).mood, 47, 'the victim witnesses too');
  });

  it('theft is refused with no neighbour from another tribe in reach', () => {
    const state = founded(7, 1);
    clearArea(state, [1]);
    const out = applyCommand(state, { type: 'act', citizenId: 1, action: 'theft' });
    assert.equal(out.applied, false);
    assert.match(out.events[0].text, /No neighbour from another tribe is close enough/);
  });

  it('burglary robs another tribe\u2019s house unseen, or is marked when neighbours see it', () => {
    let state = founded(7, 1);
    const house = state.structures.find((s) => s.kind === 'building' && s.civId && s.civId !== 'reedmark');
    assert.ok(house);
    const p = citizen(state, 1);
    clearArea(state, [1]);
    p.x = house.x + 1;
    p.z = house.z;
    civ(state, 'reedmark').stock.food = 10;
    civ(state, 'reedmark').stock.wealth = 5;
    civ(state, house.civId).stock.food = 20;
    civ(state, house.civId).stock.wealth = 10;
    const quiet = applyCommand(state, { type: 'act', citizenId: 1, action: 'burglary' });
    assert.equal(quiet.applied, true);
    assert.equal(civ(quiet.state, 'reedmark').stock.food, 13);
    assert.equal(civ(quiet.state, 'reedmark').stock.wealth, 7);
    assert.equal(civ(quiet.state, house.civId).stock.food, 17);
    assert.equal(civ(quiet.state, house.civId).stock.wealth, 8);
    assert.equal(reputationOf(citizen(quiet.state, 1)), 50 + CONSEQUENCE_RULES.reputation.deeds.burglary);
    assert.ok(quiet.events.some((ev) => /burgles 3 food and 2 coin from a .* house — unseen/.test(ev.text || '')));

    let seenState = founded(7, 1);
    const house2 = seenState.structures.find((s) => s.kind === 'building' && s.civId && s.civId !== 'reedmark');
    const thief = citizen(seenState, 1);
    const watcher = otherMain(seenState, 1);
    clearArea(seenState, [1, watcher.id]);
    thief.x = house2.x + 1;
    thief.z = house2.z;
    watcher.x = house2.x + 2;
    watcher.z = house2.z;
    watcher.mood = 50;
    civ(seenState, 'reedmark').stock.food = 10;
    civ(seenState, 'reedmark').stock.wealth = 5;
    civ(seenState, house2.civId).stock.food = 20;
    civ(seenState, house2.civId).stock.wealth = 10;
    const seen = applyCommand(seenState, { type: 'act', citizenId: 1, action: 'burglary' });
    assert.equal(seen.applied, true);
    assert.equal(reputationOf(citizen(seen.state, 1)), 50 + CONSEQUENCE_RULES.reputation.deeds.burglary_seen);
    assert.ok(seen.events.some((ev) => /seen by 1 witness/.test(ev.text || '')));
    assert.ok(seen.events.some((ev) => ev.type === 'toast' && /Burglary witnessed/.test(ev.text)));
    assert.equal(citizen(seen.state, watcher.id).mood, 46);
    assert.ok(citizen(seen.state, watcher.id).memory.some((m) => m.kind === 'witness' && /rob a .* house/.test(m.text)));
  });

  it('burglary is refused when no house of another tribe is in reach', () => {
    const state = founded(7, 1);
    for (const s of state.structures) if (s.kind === 'building') s.civId = 'reedmark';
    const out = applyCommand(state, { type: 'act', citizenId: 1, action: 'burglary' });
    assert.equal(out.applied, false);
    assert.match(out.events[0].text, /house is in reach/);
  });
});

describe('relationships through shared actions', () => {
  it('talk and Befriend raise a mutual bond, announce friendship, and cap at the limit', () => {
    let state = founded(7, 1);
    const p = citizen(state, 1);
    const other = otherMain(state, 1);
    clearArea(state, [1, other.id]);
    p.x = 30;
    p.z = 0;
    other.x = 31;
    other.z = 0;
    other.mood = 40;
    p.mood = 40;
    let friendLine = false;
    for (let i = 0; i < RELATIONSHIP_RULES.friendAt; i++) {
      const out = applyCommand(state, { type: 'act', citizenId: 1, action: 'socialize' });
      assert.equal(out.applied, true, 'talk ' + i);
      if (out.events.some((ev) => /become friends/.test(ev.text || ''))) friendLine = true;
      state = out.state;
    }
    assert.equal(bondFor(citizen(state, 1), other.id), RELATIONSHIP_RULES.talkBond * RELATIONSHIP_RULES.friendAt);
    assert.equal(bondFor(citizen(state, other.id), 1), bondFor(citizen(state, 1), other.id), 'the bond is mutual');
    assert.equal(friendLine, true, 'friendship is announced once at the threshold');

    const beforeBond = bondFor(citizen(state, 1), other.id);
    const beforeRep = reputationOf(citizen(state, 1));
    const moodP = citizen(state, 1).mood;
    const moodO = citizen(state, other.id).mood;
    const keep = citizen(state, 1);
    keep.x = 30;
    other.x = 31;
    const befriend = applyCommand(state, { type: 'act', citizenId: 1, action: 'befriend' });
    assert.equal(befriend.applied, true);
    assert.equal(bondFor(citizen(befriend.state, 1), other.id), beforeBond + RELATIONSHIP_RULES.befriendBond);
    assert.equal(citizen(befriend.state, other.id).mood, Math.min(100, moodO + 2));
    assert.equal(citizen(befriend.state, 1).mood, Math.min(100, moodP + 2));
    assert.equal(reputationOf(citizen(befriend.state, 1)), Math.min(100, beforeRep + CONSEQUENCE_RULES.reputation.deeds.befriend));
    assert.ok(befriend.events.some((ev) => /shares time with a neighbour/.test(ev.text || '')));
    let capped = befriend.state;
    for (let i = 0; i < 20; i++) {
      citizen(capped, 1).x = 30;
      citizen(capped, other.id).x = 31;
      const out = applyCommand(capped, { type: 'act', citizenId: 1, action: 'befriend' });
      assert.equal(out.applied, true);
      capped = out.state;
    }
    assert.equal(bondFor(citizen(capped, 1), other.id), RELATIONSHIP_RULES.max);

    clearArea(capped, [1]);
    const alone = applyCommand(capped, { type: 'act', citizenId: 1, action: 'befriend' });
    assert.equal(alone.applied, false);
    assert.match(alone.events[0].text, /No one is close enough/);
  });
});

describe('history records how a player\u2019s deeds change the tribe', () => {
  it('writes standing, law, and recall rows into the chronicle and citizen story', () => {
    let state = founded(7, 1);
    state.eraIndex = 1;
    stepInstitutions(state, [], 0);
    const bodies = state.institutions.filter((row) => row.civId === 'reedmark');
    assert.ok(bodies.length >= 2, 'two civic bodies for the tribe');
    for (const row of bodies) row.holderId = 1;
    citizen(state, 1).reputation = 35;
    const house = state.structures.find((s) => s.kind === 'building' && s.civId && s.civId !== 'reedmark');
    assert.ok(house);
    const watcher = otherMain(state, 1);
    clearArea(state, [1, watcher.id]);
    citizen(state, 1).x = house.x + 1;
    citizen(state, 1).z = house.z;
    watcher.x = house.x + 2;
    watcher.z = house.z;
    civ(state, house.civId).stock.food = 20;
    civ(state, house.civId).stock.wealth = 10;

    state = stepSim(state, [{ type: 'act', citizenId: 1, action: 'vocation', career: 'guard' }], FIXED_DT).state;
    state = stepSim(state, [{ type: 'act', citizenId: 1, action: 'burglary' }], FIXED_DT).state;
    const thief = citizen(state, 1);
    assert.equal(standingTier(reputationOf(thief)), 'disgraced');
    const afterBodies = state.institutions.filter((row) => row.civId === 'reedmark');
    for (const row of afterBodies) assert.notEqual(row.holderId, 1, 'recalled from ' + row.kind);
    const newest = state.institutions.filter((row) => row.civId === 'reedmark').slice(-1)[0];
    assert.equal(newest.law, 'harsh_codes');
    assert.equal(findInstitution(newest.kind) !== null, true);

    const story = citizenStory(state, 1);
    const texts = story.rows.map((row) => row.text).join('\n');
    assert.match(texts, /takes up the trade of Guard/);
    assert.match(texts, /standing falls to Disgraced/);
    assert.match(texts, /enacts the Harsh Codes/);
    assert.match(texts, /is recalled from the/);
    assert.match(texts, /burgles 3 food and 2 coin/);
    const tagged = state.history.filter((row) => row.citizenId === 1 && row.civId === 'reedmark');
    assert.ok(tagged.length >= 4, 'rows carry the actor and tribe tags');
    assert.ok(state.history.some((row) => row.kind === 'chronicle' && /standing falls to Disgraced/.test(row.text)));

    // Fields added by careers and bonds are optional citizen data and survive save version 7.
    assert.equal(SAVE_VERSION, 7);
    const text = saveState(state);
    const loaded = loadState(text);
    assert.deepEqual(loaded, state);
    assert.equal(citizen(loaded, 1).career, 'guard');
    assert.equal(citizen(loaded, 1).reputation, citizen(state, 1).reputation);
  });
});
