import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import roleTable from '../../data/roles.json' with { type: 'json' };
import { AI_CHOICE_RULES, bondFor, careerForRole, CAREER_RULES, RELATIONSHIP_RULES } from '../../sim/actions.js';
import { CIV_RULES, relationBetween } from '../../sim/civs.js';
import { tryAiCrime, tryAiVocation, trySocialize } from '../../sim/citizens.js';
import { applyCommand } from '../../sim/commands.js';
import { FIXED_DT } from '../../sim/constants.js';
import { CITIZEN_PERSONA } from '../../sim/persona.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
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

function withRules(patch, fn) {
  const savedAi = JSON.parse(JSON.stringify(AI_CHOICE_RULES));
  const savedPersona = {
    socialChanceBase: CITIZEN_PERSONA.socialChanceBase,
    socialChanceMax: CITIZEN_PERSONA.socialChanceMax,
  };
  try {
    Object.assign(AI_CHOICE_RULES, patch.ai || {});
    if (patch.crime) Object.assign(AI_CHOICE_RULES.crime, patch.crime);
    if (patch.personaBase !== undefined) CITIZEN_PERSONA.socialChanceBase = patch.personaBase;
    if (patch.personaMax !== undefined) CITIZEN_PERSONA.socialChanceMax = patch.personaMax;
    return fn();
  } finally {
    for (const key of Object.keys(AI_CHOICE_RULES)) delete AI_CHOICE_RULES[key];
    Object.assign(AI_CHOICE_RULES, savedAi);
    CITIZEN_PERSONA.socialChanceBase = savedPersona.socialChanceBase;
    CITIZEN_PERSONA.socialChanceMax = savedPersona.socialChanceMax;
  }
}

describe('AI choices among the shared actions', () => {
  it('maps every calling to exactly one trade and keeps placeholders in data', () => {
    assert.match(AI_CHOICE_RULES._ownerDecision, /\[OWNER DECISION\]/);
    assert.ok(AI_CHOICE_RULES.vocationChance > 0);
    assert.ok(AI_CHOICE_RULES.befriendChance > 0 && AI_CHOICE_RULES.befriendChance <= 1);
    assert.ok(AI_CHOICE_RULES.crime.foodBelow > 0);
    assert.ok(Array.isArray(AI_CHOICE_RULES.crime.traits) && AI_CHOICE_RULES.crime.traits.length > 0);
    assert.ok(AI_CHOICE_RULES.crime.theftChance > 0 && AI_CHOICE_RULES.crime.burglaryChance > 0);
    for (const role of Object.keys(roleTable.info)) {
      const matches = CAREER_RULES.careers.filter((row) => row.roles.includes(role));
      assert.equal(matches.length, 1, role + ' maps to ' + matches.map((r) => r.id).join(','));
      assert.equal(careerForRole(role).id, matches[0].id);
    }
    assert.equal(careerForRole('Nobody'), null);
  });

  it('lets an AI citizen adopt the trade of its calling through the work routine', () => {
    withRules({ ai: { vocationChance: 1, befriendChance: 0 }, crime: { theftChance: 0, burglaryChance: 0 }, personaBase: 0, personaMax: 0 }, () => {
      let state = playing(7);
      const c = state.citizens.find((row) => row.skyIsle < 0 && row.id !== 1);
      assert.ok(c);
      c.role = 'Woodcutter';
      c.career = undefined;
      c.careerProgress = undefined;
      c.routine = '';
      state.tod = 0.35;
      const rng = { s: state.citizenRng | 0 };
      assert.equal(tryAiVocation(state, rng, c), true);
      assert.equal(c.career, 'carpenter');
      assert.equal(tryAiVocation(state, rng, c), false, 'a citizen keeps one trade');

      // The routine reaches the shared work action in the same step: one shift.
      state = stepSim(state, [], FIXED_DT).state;
      const stepped = citizen(state, c.id);
      assert.equal(stepped.career, 'carpenter');
      assert.equal(stepped.careerProgress, 1);
    });
  });

  it('skips AI vocation for the player or a calling with no mapped trade', () => {
    withRules({ ai: { vocationChance: 1 }, crime: { theftChance: 0, burglaryChance: 0 } }, () => {
      const state = playing(7);
      const c = state.citizens.find((row) => row.skyIsle < 0 && row.id !== 1);
      const rng = { s: 12345 };
      c.role = 'Nobody';
      assert.equal(tryAiVocation(state, rng, c), false);
      assert.equal(c.career, undefined);
      c.role = 'Carpenter';
      c.state = 'player';
      assert.equal(tryAiVocation(state, rng, c), false);
      assert.equal(c.career, undefined);
    });
  });

  it('turns a socialize pick into Befriend when the rule says so', () => {
    withRules({ ai: { befriendChance: 1 }, personaBase: 100, personaMax: 1 }, () => {
      const state = playing(7);
      const a = state.citizens.find((row) => row.skyIsle < 0 && row.id !== 1);
      const b = state.citizens.find((row) => row.skyIsle < 0 && row.id !== 1 && row.id !== a.id);
      clearArea(state, [a.id, b.id]);
      a.x = 30;
      a.z = 0;
      b.x = 31;
      b.z = 0;
      const rng = { s: 12345 };
      assert.equal(trySocialize(state, rng, a), true);
      assert.equal(bondFor(a, b.id), RELATIONSHIP_RULES.befriendBond);
      assert.equal(bondFor(b, a.id), RELATIONSHIP_RULES.befriendBond);
      assert.ok(a.memory.some((m) => m.kind === 'befriend'));
      assert.match(a.status, /Trading news with neighbours/);
    });
    withRules({ ai: { befriendChance: 0 }, personaBase: 100, personaMax: 1 }, () => {
      const state = playing(7);
      const a = state.citizens.find((row) => row.skyIsle < 0 && row.id !== 1);
      const b = state.citizens.find((row) => row.skyIsle < 0 && row.id !== 1 && row.id !== a.id);
      clearArea(state, [a.id, b.id]);
      a.x = 30;
      a.z = 0;
      b.x = 31;
      b.z = 0;
      const rng = { s: 12345 };
      assert.equal(trySocialize(state, rng, a), true);
      assert.equal(bondFor(a, b.id), RELATIONSHIP_RULES.talkBond);
    });
  });

  it('lets a hungry bold or crafty AI citizen commit theft through the shared action', () => {
    withRules({ crime: { theftChance: 1, burglaryChance: 0 } }, () => {
      const state = playing(7);
      const c = state.citizens.find((row) => row.skyIsle < 0 && row.id !== 1 && row.civId === 'reedmark');
      const victim = state.citizens.find((row) => row.skyIsle < 0 && row.civId !== 'reedmark');
      assert.ok(c && victim);
      clearArea(state, [c.id, victim.id]);
      c.x = 30;
      c.z = 0;
      victim.x = 34;
      victim.z = 0;
      c.traits = ['crafty'];
      civ(state, 'reedmark').stock.food = 1;
      civ(state, 'reedmark').stock.wealth = 5;
      civ(state, victim.civId).stock.food = 20;
      civ(state, victim.civId).stock.wealth = 10;
      const rel = relationBetween(state, 'reedmark', victim.civId);
      const beforeScore = rel.score;
      const rng = { s: 12345 };
      assert.equal(tryAiCrime(state, rng, c), true);
      assert.equal(civ(state, 'reedmark').stock.food, 2);
      assert.equal(civ(state, 'reedmark').stock.wealth, 6);
      assert.equal(rel.score, Math.max(CIV_RULES.scoreMin, beforeScore - 3));
      assert.ok(c.memory.some((m) => m.kind === 'theft'));
    });
  });

  it('lets a hungry bold AI citizen burgle another tribe\u2019s house', () => {
    withRules({ crime: { theftChance: 0, burglaryChance: 1 } }, () => {
      const state = playing(7);
      const c = state.citizens.find((row) => row.skyIsle < 0 && row.id !== 1 && row.civId === 'reedmark');
      const house = state.structures.find((s) => s.kind === 'building' && s.civId && s.civId !== 'reedmark');
      assert.ok(c && house);
      clearArea(state, [c.id]);
      c.x = house.x + 1;
      c.z = house.z;
      c.traits = ['bold'];
      civ(state, 'reedmark').stock.food = 1;
      civ(state, 'reedmark').stock.wealth = 5;
      civ(state, house.civId).stock.food = 20;
      civ(state, house.civId).stock.wealth = 10;
      const rng = { s: 12345 };
      assert.equal(tryAiCrime(state, rng, c), true);
      assert.equal(civ(state, 'reedmark').stock.food, 4);
      assert.equal(civ(state, 'reedmark').stock.wealth, 7);
      assert.equal(civ(state, house.civId).stock.food, 17);
      assert.equal(civ(state, house.civId).stock.wealth, 8);
      assert.ok(c.memory.some((m) => m.kind === 'burglary'));
    });
  });

  it('does not let AI citizens steal when food is fine, traits do not fit, or they are the player', () => {
    withRules({ crime: { theftChance: 1, burglaryChance: 1 } }, () => {
      const state = playing(7);
      const c = state.citizens.find((row) => row.skyIsle < 0 && row.id !== 1 && row.civId === 'reedmark');
      const victim = state.citizens.find((row) => row.skyIsle < 0 && row.civId !== 'reedmark');
      clearArea(state, [c.id, victim.id]);
      c.x = 30;
      c.z = 0;
      victim.x = 34;
      victim.z = 0;
      c.traits = ['crafty'];
      const rng = { s: 12345 };

      civ(state, 'reedmark').stock.food = 20;
      assert.equal(tryAiCrime(state, rng, c), false);
      assert.equal(civ(state, 'reedmark').stock.food, 20);

      civ(state, 'reedmark').stock.food = 1;
      c.traits = ['kind'];
      assert.equal(tryAiCrime(state, rng, c), false);
      assert.equal(civ(state, 'reedmark').stock.food, 1);

      c.traits = ['crafty'];
      c.state = 'player';
      assert.equal(tryAiCrime(state, rng, c), false);
      assert.equal(civ(state, 'reedmark').stock.food, 1);
    });
  });
});
