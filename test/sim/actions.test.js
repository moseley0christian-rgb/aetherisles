import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import actionTable from '../../data/actions.json' with { type: 'json' };
import { canAct, CITIZEN_ACTIONS, findAction, performAction } from '../../sim/actions.js';
import { CIV_RULES } from '../../sim/civs.js';
import { applyCommand, validateCommand } from '../../sim/commands.js';
import { FIXED_DT } from '../../sim/constants.js';
import { phaseForTod } from '../../sim/routines.js';
import { loadState, saveState } from '../../sim/save.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

function possessing(seed = 7, id = 1) {
  return applyCommand(playing(seed), { type: 'possess', citizenId: id }).state;
}

/** One playing step founds the Stone civic body for each main tribe, then the player possesses citizen `id`. */
function founded(seed = 7, id = 1) {
  const played = stepSim(createInitialState(seed), [{ type: 'begin' }], FIXED_DT).state;
  return applyCommand(played, { type: 'possess', citizenId: id }).state;
}

function stockTotals(state) {
  const totals = { food: 0, wood: 0, stone: 0, wealth: 0 };
  for (const civ of state.civs) {
    for (const key of Object.keys(totals)) totals[key] += civ.stock[key];
  }
  return totals;
}

function relationOf(state, a, b) {
  return state.relations.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
}

describe('citizen actions', () => {
  it('lists every action as ready with a real effect and no planned rows', () => {
    assert.equal(CITIZEN_ACTIONS, actionTable.actions);
    const ids = CITIZEN_ACTIONS.map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const want of ['work', 'socialize', 'build', 'trade', 'steal', 'campaign', 'vote']) {
      assert.ok(ids.includes(want), want);
    }
    for (const action of CITIZEN_ACTIONS) {
      assert.equal(action.ready, true, action.id);
      assert.equal(typeof action.effect, 'string', action.id);
      assert.equal(typeof action.text, 'string', action.id);
      assert.equal('dependsOn' in action, false, action.id);
      assert.equal(canAct({ skyIsle: -1, civId: 'reedmark' }, action.id).ok, true, action.id);
    }
    for (const id of ['build', 'trade', 'steal', 'campaign', 'vote']) {
      const row = findAction(id);
      assert.equal(row.page, false, id);
      assert.match(row._ownerDecision, /\[OWNER DECISION\]/, id);
    }
    assert.equal(findAction('work').ready, true);
    assert.equal(findAction('nope'), null);
    assert.equal(findAction(null), null);
  });

  it('validates the act command shape', () => {
    assert.equal(validateCommand({ type: 'act', citizenId: 1, action: 'work' }).ok, true);
    assert.equal(validateCommand({ type: 'act', citizenId: 1, action: 'vote' }).ok, true);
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
    const state = possessing(7, 1);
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

  it('lets a possessed citizen build a real house from tribe stock', () => {
    const state = possessing(7, 1);
    const table = findAction('build');
    const reed = state.civs.find((c) => c.id === 'reedmark');
    const who = state.citizens.find((c) => c.id === 1);
    who.mood = 50;
    const before = {
      food: reed.stock.food,
      wood: reed.stock.wood,
      stone: reed.stock.stone,
      grown: state.grownBuildings.length,
      structures: state.structures.length,
    };
    const acted = applyCommand(state, { type: 'act', citizenId: 1, action: 'build' });
    assert.equal(acted.ok, true);
    assert.equal(acted.applied, true);
    assert.equal(state.grownBuildings.length, before.grown, 'original state must not change');
    const after = acted.state;
    const reedAfter = after.civs.find((c) => c.id === 'reedmark');
    assert.equal(reedAfter.stock.food, before.food - table.cost.food);
    assert.equal(reedAfter.stock.wood, before.wood - table.cost.wood);
    assert.equal(reedAfter.stock.stone, before.stone - table.cost.stone);
    assert.equal(after.grownBuildings.length, before.grown + 1);
    assert.equal(after.structures.length, before.structures + 1);
    const house = after.structures[after.structures.length - 1];
    assert.equal(house.kind, 'building');
    assert.equal(house.civId, 'reedmark');
    assert.equal(house.grown, true);
    const builder = after.citizens.find((c) => c.id === 1);
    assert.equal(builder.mood, 50 + table.mood);
    assert.ok(builder.memory.some((m) => m.kind === 'build'));
    const line = acted.events.find((ev) => ev.type === 'chronicle');
    assert.match(line.text, /Neyra builds a house for the tribe — Reedmark/);

    const again = applyCommand(state, { type: 'act', citizenId: 1, action: 'build' });
    assert.equal(JSON.stringify(again.state), JSON.stringify(acted.state));

    const broke = possessing(7, 1);
    const brokeCiv = broke.civs.find((c) => c.id === 'reedmark');
    brokeCiv.stock.food = 0;
    brokeCiv.stock.wood = 0;
    brokeCiv.stock.stone = 0;
    const failed = applyCommand(broke, { type: 'act', citizenId: 1, action: 'build' });
    assert.equal(failed.applied, false);
    assert.equal(failed.state, broke);
    assert.match(failed.events[0].text, /No open ground or spare stock to build a house/);
  });

  it('trades real goods and coin with another tribe on the same land', () => {
    const state = possessing(7, 1);
    const table = findAction('trade');
    const before = stockTotals(state);
    const reedBefore = state.civs.find((c) => c.id === 'reedmark');
    const who = state.citizens.find((c) => c.id === 1);
    who.mood = 50;
    const acted = applyCommand(state, { type: 'act', citizenId: 1, action: 'trade' });
    assert.equal(acted.applied, true);
    const after = acted.state;
    const totals = stockTotals(after);
    assert.equal(totals.food, before.food);
    assert.equal(totals.wood, before.wood);
    assert.equal(totals.stone, before.stone);
    assert.equal(totals.wealth, before.wealth);
    const reedAfter = after.civs.find((c) => c.id === 'reedmark');
    assert.equal(reedAfter.stock[table.give.good], reedBefore.stock[table.give.good] - table.give.amount);
    assert.equal(reedAfter.stock[table.get.good], reedBefore.stock[table.get.good] + table.get.amount);
    const partner = after.civs.find((c) => {
      if (c.id === 'reedmark' || c.location !== reedBefore.location) return false;
      const was = state.civs.find((x) => x.id === c.id).stock;
      return c.stock[table.get.good] === was[table.get.good] - table.get.amount;
    });
    assert.ok(partner, 'a same-land partner paid the goods');
    const partnerWas = state.civs.find((x) => x.id === partner.id);
    assert.equal(partner.stock[table.get.good], partnerWas.stock[table.get.good] - table.get.amount);
    assert.equal(partner.stock[table.give.good], partnerWas.stock[table.give.good] + table.give.amount);
    assert.equal(relationOf(after, 'reedmark', partner.id).score, Math.min(CIV_RULES.scoreMax, relationOf(state, 'reedmark', partner.id).score + table.relationGain));
    assert.equal(after.citizens.find((c) => c.id === 1).mood, 50 + table.mood);
    const line = acted.events.find((ev) => ev.type === 'chronicle');
    assert.match(line.text, /Neyra trades at the market — 2 wealth for 3 food with /);
    assert.ok(line.text.endsWith(partner.name));

    const again = applyCommand(state, { type: 'act', citizenId: 1, action: 'trade' });
    assert.equal(JSON.stringify(again.state), JSON.stringify(acted.state));

    const broke = possessing(7, 1);
    broke.civs.find((c) => c.id === 'reedmark').stock.wealth = 0;
    const failed = applyCommand(broke, { type: 'act', citizenId: 1, action: 'trade' });
    assert.equal(failed.applied, false);
    assert.equal(failed.state, broke);
    assert.match(failed.events[0].text, /Reedmark has no wealth to trade/);
  });

  it('steals real stock from another tribe and cools the relation', () => {
    const state = possessing(7, 1);
    const table = findAction('steal');
    const before = stockTotals(state);
    const reedBefore = state.civs.find((c) => c.id === 'reedmark');
    const who = state.citizens.find((c) => c.id === 1);
    who.mood = 50;
    const acted = applyCommand(state, { type: 'act', citizenId: 1, action: 'steal' });
    assert.equal(acted.applied, true);
    const after = acted.state;
    const totals = stockTotals(after);
    assert.equal(totals.food, before.food);
    assert.equal(totals.wood, before.wood);
    assert.equal(totals.stone, before.stone);
    assert.equal(totals.wealth, before.wealth);
    const reedAfter = after.civs.find((c) => c.id === 'reedmark');
    const gotFood = reedAfter.stock.food - reedBefore.stock.food;
    const gotWealth = reedAfter.stock.wealth - reedBefore.stock.wealth;
    assert.ok(gotFood > 0 && gotFood <= table.food);
    assert.ok(gotWealth > 0 && gotWealth <= table.wealth);
    const victim = after.civs.find((c) => {
      if (c.id === 'reedmark' || c.location !== reedBefore.location) return false;
      const was = state.civs.find((x) => x.id === c.id).stock;
      return c.stock.food === was.food - gotFood && c.stock.wealth === was.wealth - gotWealth;
    });
    assert.ok(victim, 'a same-land tribe lost the stock');
    assert.equal(
      relationOf(after, 'reedmark', victim.id).score,
      Math.max(CIV_RULES.scoreMin, relationOf(state, 'reedmark', victim.id).score - table.relationHit),
    );
    assert.equal(after.citizens.find((c) => c.id === 1).mood, 50 + table.mood);
    const line = acted.events.find((ev) => ev.type === 'chronicle');
    assert.match(line.text, new RegExp('Neyra steals ' + gotFood + ' food and ' + gotWealth + ' coin from ' + victim.name));

    const again = applyCommand(state, { type: 'act', citizenId: 1, action: 'steal' });
    assert.equal(JSON.stringify(again.state), JSON.stringify(acted.state));

    const empty = possessing(7, 1);
    for (const civ of empty.civs) {
      if (civ.id === 'reedmark' || civ.location !== 'main-island') continue;
      civ.stock.food = 0;
      civ.stock.wealth = 0;
    }
    const failed = applyCommand(empty, { type: 'act', citizenId: 1, action: 'steal' });
    assert.equal(failed.applied, false);
    assert.equal(failed.state, empty);
    assert.match(failed.events[0].text, /Nothing nearby is worth stealing/);
  });

  it('lets a citizen campaign the newest civic body and take office', () => {
    const state = founded(7, 4);
    const table = findAction('campaign');
    assert.equal(state.citizens.find((c) => c.id === 4).civId, 'reedmark');
    const row0 = state.institutions.find((r) => r.civId === 'reedmark');
    assert.equal(row0.kind, 'elder_circle');
    assert.equal(row0.holderId, 1);
    state.citizens.find((c) => c.id === 4).mood = 50;
    let cur = state;
    for (let i = 1; i < table.officeAt; i++) {
      const acted = applyCommand(cur, { type: 'act', citizenId: 4, action: 'campaign' });
      assert.equal(acted.applied, true);
      cur = acted.state;
      const row = cur.institutions.find((r) => r.civId === 'reedmark');
      assert.equal(row.support, i * table.support);
      assert.equal(row.campaignerId, 4);
      assert.equal(row.holderId, 1);
      assert.match(acted.events.find((ev) => ev.type === 'chronicle').text, /campaigns for the Elder Circle/);
    }
    const moodBefore = cur.citizens.find((c) => c.id === 4).mood;
    const acted = applyCommand(cur, { type: 'act', citizenId: 4, action: 'campaign' });
    assert.equal(acted.applied, true);
    const after = acted.state;
    const row = after.institutions.find((r) => r.civId === 'reedmark');
    assert.equal(row.holderId, 4);
    assert.equal(row.support, 0);
    assert.equal(after.citizens.find((c) => c.id === 4).mood, Math.min(100, moodBefore + table.mood + table.officeMood));
    assert.match(acted.events.find((ev) => ev.type === 'chronicle').text, /takes office in the Elder Circle of Reedmark/);
    assert.equal(
      after.institutions.find((r) => r.civId === 'goldhollow').holderId,
      state.institutions.find((r) => r.civId === 'goldhollow').holderId,
    );

    const early = possessing(7, 4);
    const none = applyCommand(early, { type: 'act', citizenId: 4, action: 'campaign' });
    assert.equal(none.applied, false);
    assert.equal(none.state, early);
    assert.match(none.events[0].text, /No civic body to campaign in yet/);
  });

  it('lets a citizen vote and confirms a holder at quorum', () => {
    const table = findAction('vote');
    let cur = founded(7, 1);
    assert.equal(cur.institutions.find((r) => r.civId === 'reedmark').holderId, 1);
    for (const member of cur.citizens) if (member.civId === 'reedmark') member.mood = 50;
    for (let i = 1; i <= table.quorum; i++) {
      const members = cur.citizens.filter((c) => c.civId === 'reedmark');
      const voterBefore = cur.citizens.find((c) => c.id === 1).mood;
      const acted = applyCommand(cur, { type: 'act', citizenId: 1, action: 'vote' });
      assert.equal(acted.applied, true);
      const after = acted.state;
      const row = after.institutions.find((r) => r.civId === 'reedmark');
      const line = acted.events.find((ev) => ev.type === 'chronicle').text;
      if (i < table.quorum) {
        assert.equal(row.votes, i);
        assert.match(line, /Neyra votes in the tribe's civic body — Elder Circle/);
        assert.equal(after.citizens.find((c) => c.id === 1).mood, Math.min(100, voterBefore + table.mood));
      } else {
        assert.equal(row.votes, 0);
        assert.equal(row.holderId, 1);
        assert.match(line, /— Neyra is confirmed in office/);
        assert.equal(after.citizens.find((c) => c.id === 1).mood, Math.min(100, voterBefore + table.mood + table.officeMood));
        for (const m of members) {
          if (m.id === 1) continue;
          const now = after.citizens.find((c) => c.id === m.id);
          assert.equal(now.mood, Math.min(100, m.mood + table.officeMood));
        }
      }
      cur = after;
    }

    const nob = possessing(7, 1);
    const none = applyCommand(nob, { type: 'act', citizenId: 1, action: 'vote' });
    assert.equal(none.applied, false);
    assert.equal(none.state, nob);
    assert.match(none.events[0].text, /No civic body to vote in yet/);

    // A campaigner wins the office when the quorum lands.
    let race = founded(7, 4);
    const camp = applyCommand(race, { type: 'act', citizenId: 4, action: 'campaign' });
    assert.equal(camp.applied, true);
    race = camp.state;
    for (let i = 0; i < table.quorum; i++) {
      const voted = applyCommand(race, { type: 'act', citizenId: 4, action: 'vote' });
      assert.equal(voted.applied, true);
      race = voted.state;
    }
    const row = race.institutions.find((r) => r.civId === 'reedmark');
    assert.equal(row.holderId, 4);
    assert.equal(row.votes, 0);
    assert.equal(row.support, 0);
  });

  it('keeps every action result through save and load and repeats for a seed', () => {
    const run = () => {
      let cur = founded(7, 4);
      const steps = ['build', 'trade', 'steal', 'campaign', 'vote', 'vote', 'vote', 'vote', 'campaign', 'campaign', 'campaign'];
      for (const id of steps) {
        const acted = applyCommand(cur, { type: 'act', citizenId: 4, action: id });
        assert.equal(acted.applied, true, id);
        cur = acted.state;
      }
      return cur;
    };
    const a = run();
    const b = run();
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    const restored = loadState(saveState(a));
    assert.deepEqual(restored, a);
    assert.equal(restored.institutions.find((r) => r.civId === 'reedmark').holderId, 4);
  });

  it('runs every ready effect through the shared performAction doorway', () => {
    for (const id of ['build', 'trade', 'steal', 'campaign', 'vote']) {
      const state = founded(7, 4);
      const rng = { s: state.citizenRng | 0 };
      const events = [];
      const who = state.citizens.find((c) => c.id === 4);
      const result = performAction(state, who, id, rng, events);
      assert.equal(result.ok, true, id);
      assert.equal(result.applied, true, id);
      assert.equal(result.action.id, id);
      assert.ok(events.some((ev) => ev.type === 'chronicle'), id);
      assert.ok(events.every((ev) => typeof ev.type === 'string' && typeof ev.text === 'string'), id);
    }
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
