import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import callingTable from '../../data/callings.json' with { type: 'json' };
import citizenTable from '../../data/citizens.json' with { type: 'json' };
import institutionTable from '../../data/institutions.json' with { type: 'json' };
import lifeTable from '../../data/life.json' with { type: 'json' };
import { applyCommand } from '../../sim/commands.js';
import { FIXED_DT, POWERS } from '../../sim/constants.js';
import { CALLING_RULES, applyCallingYield, callingFor } from '../../sim/callings.js';
import { findCitizen, talk } from '../../sim/citizens.js';
import { INSTITUTIONS, findCivInstitution, holderFor, stepInstitutions } from '../../sim/institutions.js';
import { LIFE_RULES, lifespanFor, moodTarget, stepLife, stepNeeds, updateMood } from '../../sim/life.js';
import { personaHash, socialChanceFor, traitYieldBonusFor } from '../../sim/persona.js';
import { harvestFields, powerRadius } from '../../sim/powers.js';
import { ROLE_SETS } from '../../sim/roles.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import { PLAZA } from '../../sim/terrain.js';
import { performAction } from '../../sim/actions.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

function stepTimes(state, n, commands = []) {
  let current = state;
  /** @type {object[]} */
  const events = [];
  for (let i = 0; i < n; i++) {
    const stepped = stepSim(current, i === 0 ? commands : [], FIXED_DT);
    current = stepped.state;
    events.push(...stepped.events);
  }
  return { state: current, events };
}

describe('Harvest reads the field records', () => {
  it('keeps the yield and reach as data placeholders', () => {
    assert.equal(POWERS.harvest.area, true);
    assert.equal(POWERS.harvest.radius, 9);
    assert.ok(POWERS.harvest.yieldPerField > 0);
    assert.ok(POWERS.harvest.maxFields > 0);
    assert.equal(POWERS.harvest.radius, 9);
    assert.ok(POWERS.harvest._ownerDecision.includes('[OWNER DECISION]'));
    assert.equal(powerRadius('harvest', 'M'), 9);
    assert.ok(powerRadius('harvest', 'S') < 9);
    assert.ok(powerRadius('harvest', 'L') > 9);
  });

  it('adds food from the fields in reach and fails cleanly on empty ground', () => {
    const state = playing();
    const field = state.structures.find((s) => s.kind === 'field' && !s.collapsed);
    assert.ok(field);
    const reach = harvestFields(state, field.x, field.z, powerRadius('harvest', state.brush));
    assert.ok(reach.length >= 1);
    const yieldFood = Math.min(POWERS.harvest.maxFields, reach.length) * POWERS.harvest.yieldPerField;
    const foodBefore = state.food;
    const cast = applyCommand(state, { type: 'cast', power: 'harvest', x: field.x, z: field.z });
    assert.equal(cast.applied, true);
    assert.equal(cast.state.food, Math.min(120, foodBefore + yieldFood));
    assert.equal(cast.state.cooldowns.harvest, POWERS.harvest.cd);
    assert.match(cast.events.find((ev) => ev.type === 'chronicle').text, /fields gathered/);
    assert.match(cast.events.find((ev) => ev.type === 'toast').text, /from \d+ field/);

    // The plaza has no field within reach: no food, no cooldown, no progress.
    assert.equal(harvestFields(state, PLAZA.x, PLAZA.z, powerRadius('harvest', state.brush)).length, 0);
    const before = JSON.stringify(state);
    const failed = applyCommand(state, { type: 'cast', power: 'harvest', x: PLAZA.x, z: PLAZA.z });
    assert.equal(failed.applied, false);
    assert.equal(failed.state, state);
    assert.equal(JSON.stringify(state), before);
    assert.equal(failed.state.cooldowns.harvest, 0);
    assert.match(failed.events[0].text, /No fields are in reach/);
    assert.equal(failed.events.some((ev) => ev.type === 'fx'), false);
  });

  it('ignores collapsed fields and counts only standing field records', () => {
    const state = playing();
    const target = state.structures.find((s) => s.kind === 'field' && !s.collapsed);
    const reach = harvestFields(state, target.x, target.z, powerRadius('harvest', state.brush));
    for (const f of state.structures) {
      if (f.kind !== 'field') continue;
      f.collapsed = reach.includes(f);
    }
    assert.equal(harvestFields(state, target.x, target.z, powerRadius('harvest', state.brush)).length, 0);
    const failed = applyCommand(state, { type: 'cast', power: 'harvest', x: target.x, z: target.z });
    assert.equal(failed.applied, false);
    assert.equal(failed.state.food, state.food);
  });
});

describe('ageing, old-age death, and slow starvation', () => {
  it('keeps the prototype boot ages and the new life numbers as data placeholders', () => {
    const boot = createInitialState(7);
    assert.ok(boot.citizens.every((c) => Number.isInteger(c.age) && c.age >= 16 && c.age <= 45));
    assert.ok(lifeTable.aging.yearsPerSecond > 0);
    assert.ok(lifeTable.aging.lifespanMax > lifeTable.aging.lifespanMin);
    assert.ok(lifeTable.starvation.secondsPerDeath > 1);
    assert.ok(lifeTable._ownerDecision.includes('[OWNER DECISION]'));
    assert.equal(LIFE_RULES, lifeTable);
  });

  it('grows every age by the placeholder rate each playing step', () => {
    const state = playing();
    const before = state.citizens.map((c) => c.age);
    const { state: after } = stepTimes(state, 120);
    for (let i = 0; i < after.citizens.length; i++) {
      const c = after.citizens[i];
      const delta = c.age - before[i];
      assert.ok(delta > 0, c.name + ' did not age');
      assert.ok(Math.abs(delta - LIFE_RULES.aging.yearsPerSecond * 2) < 1e-6, c.name + ' aged ' + delta);
    }
  });

  it('starts newborns at age 0, both natural births and New Life', () => {
    const state = playing();
    state.eraIndex = 1;
    state.spawnTimer = 0;
    state.food = 80;
    const born = stepSim(state, [], FIXED_DT);
    const birth = born.events.find((ev) => ev.type === 'birth');
    assert.ok(birth);
    const baby = born.state.citizens.find((c) => c.name === birth.name);
    assert.ok(baby.age < 1, 'newborn age ' + baby.age);
    assert.ok(Math.abs(baby.age - LIFE_RULES.aging.yearsPerSecond * FIXED_DT) < 1e-9, 'newborn age ' + baby.age);

    const power = playing();
    power.eraIndex = 1;
    power.faith = 100;
    const before = new Set(power.citizens.map((c) => c.id));
    const called = applyCommand(power, { type: 'cast', power: 'new_life', x: 2, z: 2 });
    assert.equal(called.applied, true);
    const fresh = called.state.citizens.filter((c) => !before.has(c.id));
    assert.ok(fresh.length > 0);
    assert.ok(fresh.every((c) => c.age === 0));
  });

  it('kills a citizen at their lifespan, releases possession, and announces it', () => {
    let state = playing();
    const id = state.citizens[0].id;
    const life = lifespanFor(state, state.citizens[0]);
    assert.ok(life >= LIFE_RULES.aging.lifespanMin && life <= LIFE_RULES.aging.lifespanMax);
    assert.equal(lifespanFor(state, state.citizens[0]), life);
    state = applyCommand(state, { type: 'possess', citizenId: id }).state;
    state.citizens[0].age = life - 0.001;
    const stepped = stepSim(state, [], FIXED_DT);
    assert.equal(findCitizen(stepped.state, id), null);
    assert.equal(stepped.state.possessedId, 0);
    assert.equal(stepped.state.selectedId, 0);
    assert.equal(stepped.state.mode, 'god');
    assert.ok(stepped.events.some((ev) => ev.type === 'chronicle' && /passes of old age at \d+/.test(ev.text)));
  });

  it('lets a citizen live while they are under their lifespan', () => {
    const state = playing();
    const who = state.citizens[2];
    who.age = lifespanFor(state, who) - 5;
    const { state: after } = stepTimes(state, 240);
    assert.ok(findCitizen(after, who.id));
  });

  it('starves one main-isle citizen per placeholder interval at food 0, never before', () => {
    const wait = LIFE_RULES.starvation.secondsPerDeath;
    const state = playing();
    state.food = 0;
    const events = [];
    // Hold the granary empty and run the life step directly: no death until the timer fills.
    for (let i = 0; i < 60 * (wait - 1); i++) stepLife(state, 1 / 60, events);
    assert.equal(state.citizens.length, 18);
    assert.ok(Math.abs(state.starveTimer - (wait - 1)) < 0.01, 'timer ' + state.starveTimer);
    assert.equal(events.some((ev) => ev.type === 'chronicle' && /Hunger takes/.test(ev.text)), false);
    for (let i = 0; i < 62; i++) stepLife(state, 1 / 60, events);
    assert.equal(state.citizens.length, 17);
    const line = events.find((ev) => ev.type === 'chronicle' && /Hunger takes/.test(ev.text));
    assert.ok(line, 'expected a hunger chronicle line');
    assert.ok(state.starveTimer >= 0 && state.starveTimer < wait, 'timer ' + state.starveTimer);

    // Above 0 nobody starves, and the timer resets.
    const fed = playing();
    fed.food = 0;
    fed.starveTimer = wait - 0.01;
    fed.food = 5;
    const fedEvents = [];
    stepLife(fed, FIXED_DT, fedEvents);
    assert.equal(fed.starveTimer, 0);
    assert.equal(fed.citizens.length, 18);

    // Inside a real step, an empty granary left by the last step counts toward the timer.
    const pinned = playing();
    pinned.food = 0;
    pinned.starveTimer = wait - FIXED_DT / 2;
    const stepped = stepSim(pinned, [], FIXED_DT);
    assert.equal(stepped.state.citizens.length, 17);
    assert.ok(stepped.events.some((ev) => ev.type === 'chronicle' && /Hunger takes/.test(ev.text)));
  });

  it('picks the lowest-mood main-isle citizen and spares sky-isle residents', () => {
    const state = playing();
    state.eraIndex = 3;
    // Let the sky unlock and settle the two sky-isle kingdoms.
    const synced = stepSim(state, [], FIXED_DT).state;
    const sky = synced.citizens.find((c) => c.skyIsle >= 0);
    assert.ok(sky, 'expected sky-isle residents');
    sky.mood = 5;
    const main = synced.citizens.filter((c) => c.skyIsle < 0);
    const victim = main.reduce((a, b) => (b.mood < a.mood || (b.mood === a.mood && b.id < a.id) ? b : a));
    for (const c of main) c.mood = 80;
    victim.mood = 40;
    synced.food = 0;
    synced.starveTimer = LIFE_RULES.starvation.secondsPerDeath - FIXED_DT / 2;
    const events = [];
    stepLife(synced, FIXED_DT, events);
    assert.equal(findCitizen(synced, victim.id), null);
    assert.ok(findCitizen(synced, sky.id));

    // With only sky-isle residents left, an empty granary kills no one.
    const lonely = JSON.parse(JSON.stringify(synced));
    lonely.citizens = lonely.citizens.filter((c) => c.skyIsle >= 0);
    lonely.food = 0;
    lonely.starveTimer = LIFE_RULES.starvation.secondsPerDeath - FIXED_DT / 2;
    const lonelyEvents = [];
    stepLife(lonely, FIXED_DT, lonelyEvents);
    assert.equal(lonely.citizens.length, synced.citizens.filter((c) => c.skyIsle >= 0).length);
    assert.equal(lonelyEvents.some((ev) => ev.type === 'chronicle' && /Hunger takes/.test(ev.text)), false);
  });
});

describe('callings change food, faith, or their resource', () => {
  it('lists an explicit yield row for every calling in every age, with placeholder numbers', () => {
    assert.equal(CALLING_RULES, callingTable);
    assert.ok(callingTable._ownerDecision.includes('[OWNER DECISION]'));
    const channels = new Set(['food', 'faith', 'wood', 'stone', 'wealth', 'mood', 'morale']);
    for (const set of ROLE_SETS) {
      for (const role of set) {
        assert.ok(callingTable.roles[role], 'missing calling row ' + role);
      }
    }
    for (const [role, row] of Object.entries(callingTable.roles)) {
      assert.ok(channels.has(row.channel), role + ' channel ' + row.channel);
      assert.ok(row.amount > 0, role + ' amount');
    }
    assert.equal(callingFor('Forager').channel, 'food');
    assert.equal(callingFor('Priest').channel, 'faith');
    assert.equal(callingFor('Miner').channel, 'stone');
    assert.equal(callingFor('Woodcutter').channel, 'wood');
    assert.equal(callingFor('Merchant').channel, 'wealth');
    assert.equal(callingFor('Soldier').channel, 'morale');
    assert.equal(callingFor('Healer').channel, 'mood');
    assert.equal(callingFor('nope').channel, callingTable.default.channel);
  });

  it('adds the calling yield to the shared work doorway, quietly for AI picks', () => {
    const state = playing(7);
    const who = state.citizens[0];
    who.role = 'Forager';
    who.traits = [];
    const food = state.food;
    const sink = [];
    const rng = { s: state.citizenRng | 0 };
    const ran = performAction(state, who, 'work', rng, sink);
    assert.equal(ran.applied, true);
    assert.match(sink[0].text, /takes up today's calling/);
    const amount = callingTable.roles.Forager.amount;
    assert.ok(Math.abs(state.food - (food + amount)) < 1e-9, 'food ' + state.food);

    const miner = state.citizens[1];
    miner.role = 'Miner';
    miner.traits = [];
    const civ = state.civs.find((c) => c.id === miner.civId);
    const stone = civ.stock.stone;
    const ranMiner = performAction(state, miner, 'work', { s: state.citizenRng | 0 }, []);
    assert.equal(ranMiner.applied, true);
    assert.ok(Math.abs(civ.stock.stone - Math.min(80, stone + callingTable.roles.Miner.amount)) < 1e-9);

    const priest = state.citizens[2];
    priest.role = 'Priest';
    priest.traits = [];
    const faith = state.faith;
    performAction(state, priest, 'work', { s: state.citizenRng | 0 }, []);
    assert.ok(Math.abs(state.faith - (faith + callingTable.roles.Priest.amount)) < 1e-9);
  });

  it('lets the possessed citizen work produce the same yield', () => {
    const state = applyCommand(playing(7), { type: 'possess', citizenId: 1 }).state;
    const who = state.citizens.find((c) => c.id === 1);
    assert.equal(who.role, 'Forager');
    const food = state.food;
    const acted = applyCommand(state, { type: 'act', citizenId: 1, action: 'work' });
    assert.equal(acted.applied, true);
    const amount = callingTable.roles.Forager.amount * (1 + traitYieldBonusFor(who, 'food'));
    assert.ok(Math.abs(acted.state.food - (food + amount)) < 1e-9);
    assert.match(acted.events.find((ev) => ev.type === 'chronicle').text, /takes up today's calling — Forager/);
  });

  it('scales the yield with trait bonuses and clamps the stores', () => {
    const state = playing(7);
    const who = state.citizens[0];
    who.role = 'Priest';
    who.traits = ['devout'];
    const base = callingTable.roles.Priest.amount;
    const bonus = citizenTable.traitYieldBonus.devout.faith;
    assert.equal(traitYieldBonusFor(who, 'faith'), bonus);
    const faith = state.faith;
    const got = applyCallingYield(state, who);
    assert.ok(Math.abs(got.amount - base * (1 + bonus)) < 1e-9);
    assert.ok(Math.abs(state.faith - (faith + base * (1 + bonus))) < 1e-9);
    state.faith = 100;
    applyCallingYield(state, who);
    assert.equal(state.faith, 100);
  });

  it('adds the forager yield from the AI work routine inside a step, quietly', () => {
    // Pick a seed where a steady citizen takes work on the first pick, not a chat.
    const steadyChance = socialChanceFor({ traits: ['steady'] });
    let seed = 0;
    for (let s = 1; s <= 200; s++) {
      if (personaHash(s, 1, 1001) > steadyChance + 0.01) { seed = s; break; }
    }
    assert.ok(seed > 0);
    const forager = playing(seed);
    const healer = playing(seed);
    for (const state of [forager, healer]) {
      state.citizens[0].traits = ['steady'];
      state.citizens[0].role = 'Forager';
    }
    healer.citizens[0].role = 'Healer';
    const first = stepTimes(forager, 1);
    const second = stepTimes(healer, 1);
    const expected = callingTable.roles.Forager.amount * (1 + citizenTable.traitYieldBonus.steady.food);
    assert.ok(Math.abs((first.state.food - second.state.food) - expected) < 1e-6, 'food difference ' + (first.state.food - second.state.food));
    assert.equal(first.events.some((ev) => ev.type === 'chronicle' && /takes up today's calling|talks with/.test(ev.text)), false);
    assert.equal(first.state.history.some((row) => /takes up today's calling/.test(row.text)), false);
  });
});

describe('persona behaviour', () => {
  it('lowers the mood target when needs are low', () => {
    const high = { needs: { food: 100, shelter: 100, safety: 100 } };
    const low = { needs: { food: 0, shelter: 0, safety: 0 } };
    const one = { needs: { food: 0, shelter: 100, safety: 100 } };
    assert.equal(moodTarget(high), LIFE_RULES.needs.moodBase);
    assert.ok(Math.abs(moodTarget(low) - (LIFE_RULES.needs.moodBase - LIFE_RULES.needs.moodPenalty)) < 1e-9);
    assert.ok(moodTarget(one) < moodTarget(high) && moodTarget(one) > moodTarget(low));
    const a = { mood: 60, needs: { food: 0, shelter: 0, safety: 0 } };
    const b = { mood: 60, needs: { food: 100, shelter: 100, safety: 100 } };
    updateMood(a, 10);
    updateMood(b, 10);
    assert.ok(a.mood < 60 && b.mood > 60);
    assert.ok(a.mood < b.mood);
  });

  it('drifts needs while playing and keeps them in range', () => {
    const state = playing(7);
    const who = state.citizens[0];
    const before = { ...who.needs };
    const stepped = stepTimes(state, 120).state;
    const after = findCitizen(stepped, who.id);
    for (const key of citizenTable.needs) {
      assert.ok(after.needs[key] >= 0 && after.needs[key] <= 100, key);
      assert.ok(after.needs[key] !== before[key], key + ' did not drift');
    }
    assert.ok(after.needs.food > before.food, 'food need recovers while the granaries hold food');

    const hungry = playing(7);
    hungry.food = 0;
    const h = hungry.citizens[0];
    stepNeeds(hungry, h, 10);
    assert.ok(h.needs.food < 50, 'food need falls when food is empty');
    const sleeping = { skyIsle: -1, routine: 'sleep', needs: { food: 50, shelter: 40, safety: 40 } };
    const beforeSleep = sleeping.needs.shelter;
    stepNeeds({ food: 80 }, sleeping, 10);
    assert.ok(sleeping.needs.shelter > beforeSleep, 'shelter recovers in sleep');
  });

  it('drops the mood of low-need citizens over time', () => {
    const low = playing(7);
    const high = playing(7);
    for (const c of low.citizens) c.needs = { food: 0, shelter: 0, safety: 0 };
    for (const c of high.citizens) c.needs = { food: 100, shelter: 100, safety: 100 };
    const lowAfter = stepTimes(low, 600).state;
    const highAfter = stepTimes(high, 600).state;
    for (let i = 0; i < low.citizens.length; i++) {
      assert.ok(lowAfter.citizens[i].mood < highAfter.citizens[i].mood, 'citizen ' + (i + 1));
    }
  });

  it('lets traits nudge the work routine toward socialize', () => {
    const highTraits = ['kind', 'restless'];
    const lowTraits = ['steady', 'careful'];
    const highChance = socialChanceFor({ traits: highTraits });
    const lowChance = socialChanceFor({ traits: lowTraits });
    assert.ok(highChance > lowChance);
    assert.ok(highChance <= citizenTable.socialChanceMax);
    assert.ok(lowChance >= 0);
    assert.equal(socialChanceFor({ traits: [] }), citizenTable.socialChanceBase);

    // First playing step: elapsed is one step, so the socialize roll is fixed per seed.
    let seed = 0;
    let roll = 0;
    for (let s = 1; s <= 400; s++) {
      const r = personaHash(s, 1, 1001);
      if (r > lowChance + 0.01 && r < highChance - 0.01) { seed = s; roll = r; break; }
    }
    assert.ok(seed > 0, 'no seed between the two trait chances');

    const run = (traits) => {
      let state = applyCommand(createInitialState(seed), { type: 'begin' }).state;
      const a = state.citizens[0];
      const b = state.citizens[1];
      a.traits = traits.slice();
      b.traits = traits.slice();
      b.x = a.x + 0.4;
      b.z = a.z;
      b.y = a.y;
      a.skyIsle = -1;
      b.skyIsle = -1;
      const moodA = a.mood;
      const moodB = b.mood;
      const stepped = stepTimes(state, 1);
      const afterA = findCitizen(stepped.state, a.id);
      const afterB = findCitizen(stepped.state, b.id);
      return { afterA, afterB, moodA, moodB, events: stepped.events };
    };

    const social = run(highTraits);
    assert.ok(social.afterA.memory.some((row) => row.kind === 'talk' && row.withId === social.afterB.id), 'expected a talk memory');
    assert.equal(social.afterA.routine, social.afterA.role);
    assert.ok(social.afterA.wait > 0, 'talk must start the work wait');
    assert.ok(social.afterA.mood > social.moodA, 'talk lifts the mood');
    assert.ok(social.afterB.mood > social.moodB, 'talk lifts the partner mood');
    assert.equal(social.events.some((ev) => ev.type === 'chronicle' && /talks with|looks for someone|takes up today's calling/.test(ev.text)), false);

    const work = run(lowTraits);
    assert.equal(work.afterA.memory.some((row) => row.kind === 'talk'), false);
    assert.equal(work.afterA.status, work.afterA.going);
    assert.ok(Math.abs(roll - personaHash(seed, 1, 1001)) < 1e-12);
  });

  it('keeps talk as the shared socialize effect', () => {
    const state = playing(7);
    const [a, b] = state.citizens;
    b.x = a.x + 0.5;
    b.z = a.z;
    b.y = a.y;
    const other = talk(state, a);
    assert.equal(other.id, b.id);
  });
});

describe('institutions pass the seat and add a themed bonus', () => {
  it('gives every institution a placeholder bonus on a known channel', () => {
    assert.ok(institutionTable._ownerDecision.includes('[OWNER DECISION]'));
    const allowed = new Set(['food', 'faith', 'mood', 'morale', 'wood', 'stone', 'wealth']);
    for (const inst of INSTITUTIONS) {
      assert.ok(inst.bonus && allowed.has(inst.bonus.channel), inst.id + ' channel');
      assert.ok(inst.bonus.amount > 0, inst.id + ' amount');
    }
  });

  it('passes a seat to the next living member of the tribe when the holder dies', () => {
    let state = playing(7);
    state = stepTimes(state, 1).state;
    const stone = INSTITUTIONS[0];
    const seat = findCivInstitution(state, 'reedmark', stone.id);
    assert.ok(seat);
    const firstHolder = seat.holderId;
    assert.equal(firstHolder, 1);
    const heirId = holderFor(state, 'reedmark');
    assert.equal(heirId, firstHolder);
    const holder = findCitizen(state, firstHolder);
    holder.age = lifespanFor(state, holder) - 0.001;
    const stepped = stepTimes(state, 1);
    assert.equal(findCitizen(stepped.state, firstHolder), null);
    const nextSeat = findCivInstitution(stepped.state, 'reedmark', stone.id);
    const expected = holderFor(stepped.state, 'reedmark');
    assert.notEqual(expected, firstHolder);
    assert.equal(nextSeat.holderId, expected);
    const heir = findCitizen(stepped.state, expected);
    assert.equal(heir.civId, 'reedmark');
    const line = stepped.events.find((ev) => ev.type === 'chronicle' && /takes the seat of the Elder Circle/.test(ev.text));
    assert.ok(line, 'expected a succession chronicle line');
    assert.ok(line.text.startsWith('Reedmark: ' + heir.name));
    // Every other institution of that tribe follows the same holder.
    for (const row of stepped.state.institutions) {
      if (row.civId === 'reedmark') assert.equal(row.holderId, expected);
    }
  });

  it('leaves a living holder in the seat', () => {
    let state = playing(7);
    state = stepTimes(state, 1).state;
    const seat = findCivInstitution(state, 'reedmark', INSTITUTIONS[0].id);
    const other = state.citizens.find((c) => c.civId === 'reedmark' && c.id !== seat.holderId);
    assert.ok(other);
    seat.holderId = other.id;
    const kept = stepTimes(state, 1).state;
    const nextSeat = findCivInstitution(kept, 'reedmark', INSTITUTIONS[0].id);
    assert.equal(nextSeat.holderId, other.id);
  });

  it('applies each stepped bonus to the real stores and the tribe', () => {
    const state = playing(7);
    const events = [];
    stepInstitutions(state, events, 1);
    assert.equal(state.institutions.length, 3);
    assert.equal(events.length, 3);
    const reed = state.civs.find((c) => c.id === 'reedmark');
    const folk = state.citizens.filter((c) => c.civId === 'reedmark');
    const moods = folk.map((c) => c.mood);
    const elder = INSTITUTIONS[0];
    stepInstitutions(state, [], 10);
    for (let i = 0; i < folk.length; i++) {
      assert.ok(folk[i].mood > moods[i], 'elder circle lifts tribe mood');
      assert.ok(Math.abs(folk[i].mood - (moods[i] + elder.bonus.amount * 10)) < 1e-6);
    }

    const later = playing(7);
    later.eraIndex = 3;
    const food = later.food;
    const stoneBefore = later.civs.find((c) => c.id === 'reedmark').stock.stone;
    const wealthBefore = later.civs.find((c) => c.id === 'reedmark').stock.wealth;
    const rows = [];
    stepInstitutions(later, rows, 10);
    const foodRows = INSTITUTIONS.filter((row) => row.foundedEra <= 3 && row.bonus.channel === 'food');
    const stoneRows = INSTITUTIONS.filter((row) => row.foundedEra <= 3 && row.bonus.channel === 'stone');
    const wealthRows = INSTITUTIONS.filter((row) => row.foundedEra <= 3 && row.bonus.channel === 'wealth');
    const mainTribes = later.civs.filter((c) => c.location === 'main-island').length;
    const expectFood = foodRows.reduce((s, r) => s + r.bonus.amount, 0) * 10 * mainTribes;
    assert.ok(Math.abs(later.food - Math.min(120, food + expectFood)) < 1e-6, 'food bonus');
    const expectStone = stoneRows.reduce((s, r) => s + r.bonus.amount, 0) * 10;
    const expectWealth = wealthRows.reduce((s, r) => s + r.bonus.amount, 0) * 10;
    assert.ok(Math.abs(later.civs.find((c) => c.id === 'reedmark').stock.stone - Math.min(80, stoneBefore + expectStone)) < 1e-6);
    assert.ok(Math.abs(later.civs.find((c) => c.id === 'reedmark').stock.wealth - Math.min(80, wealthBefore + expectWealth)) < 1e-6);
    assert.ok(rows.some((ev) => ev.type === 'chronicle' && /founds the Village Council/.test(ev.text)));
  });

  it('keeps institution data deterministic and draws no RNG', () => {
    const state = playing(7);
    const before = [state.citizenRng, state.societyRng, state.growthRng, state.tradeRng];
    stepInstitutions(state, [], 1);
    assert.deepEqual([state.citizenRng, state.societyRng, state.growthRng, state.tradeRng], before);
    const run = () => {
      let s = playing(7);
      for (let i = 0; i < 120; i++) s = stepSim(s, [], FIXED_DT).state;
      return JSON.stringify({ inst: s.institutions, mood: s.citizens.map((c) => c.mood), food: s.food });
    };
    assert.equal(run(), run());
  });
});

describe('life rules stay finite and deterministic', () => {
  it('round-trips a state with starveTimer and replays the same life steps', () => {
    let state = playing(7);
    state.food = 0;
    state.starveTimer = 5;
    const a = stepTimes(state, 90).state;
    const b = stepTimes(JSON.parse(JSON.stringify(state)), 90).state;
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.equal(typeof a.starveTimer, 'number');
    assert.ok(Number.isFinite(a.starveTimer));
  });

  it('turns an old citizen of a tribe into a successor and keeps the roster consistent', () => {
    let state = playing(11);
    const elder = state.citizens.filter((c) => c.civId === 'mossveil').reduce((a, b) => (b.id < a.id ? b : a));
    elder.age = lifespanFor(state, elder) - 0.0005;
    const ids = new Set(state.citizens.map((c) => c.id));
    state = stepTimes(state, 2).state;
    assert.equal(ids.has(elder.id) && state.citizens.some((c) => c.id === elder.id), false);
    const newIds = new Set(state.citizens.map((c) => c.id));
    assert.equal(newIds.has(elder.id), false);
    for (const row of state.institutions) {
      if (row.civId === 'mossveil') assert.equal(row.holderId, holderFor(state, 'mossveil'));
    }
  });
});
