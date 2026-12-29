import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import tradeTable from '../../data/trade.json' with { type: 'json' };
import { applyCommand } from '../../sim/commands.js';
import { ERAS, FIXED_DT } from '../../sim/constants.js';
import { gainProgress } from '../../sim/powers.js';
import { cloneState, createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import {
  airshipsUnlocked,
  boatsUnlocked,
  canTravelToIsle,
  civsReachable,
  isleUnlockedAt,
  settleTrade,
  stockTotals,
  TRADE_RULES,
} from '../../sim/trade.js';
import { LAND_SCALE, layoutRadiusAt, radiusAt } from '../../sim/terrain.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

function toEra(state, eraIndex) {
  const events = [];
  while (state.eraIndex < eraIndex) {
    gainProgress(state, ERAS[state.eraIndex].need, events);
  }
  return state;
}

describe('sky isles, vessels, and trade', () => {
  it('widens the main isle by the owner land scale and keeps the layout rim', () => {
    assert.equal(LAND_SCALE, 1.5);
    assert.equal(radiusAt(0), layoutRadiusAt(0) * 1.5);
    assert.equal(TRADE_RULES.godFocusClamp, 168);
  });

  it('opens sky isles one age at a time', () => {
    const state = playing();
    assert.deepEqual(state.skyIslesOpen, [false, false, false, false]);
    toEra(state, 2);
    assert.deepEqual(state.skyIslesOpen, [true, false, false, false]);
    assert.equal(isleUnlockedAt(0, 2), true);
    assert.equal(isleUnlockedAt(1, 2), false);
    toEra(state, 3);
    assert.deepEqual(state.skyIslesOpen, [true, true, false, false]);
    toEra(state, 4);
    assert.deepEqual(state.skyIslesOpen, [true, true, true, false]);
    toEra(state, 5);
    assert.deepEqual(state.skyIslesOpen, [true, true, true, true]);
  });

  it('unlocks boats at Neolithic and airships at Iron', () => {
    const state = playing();
    assert.equal(boatsUnlocked(state), false);
    assert.equal(airshipsUnlocked(state), false);
    toEra(state, 1);
    assert.equal(boatsUnlocked(state), true);
    assert.equal(airshipsUnlocked(state), false);
    toEra(state, 3);
    assert.equal(airshipsUnlocked(state), true);
    assert.equal(tradeTable.boatUnlockEra, 1);
    assert.equal(tradeTable.airshipUnlockEra, 3);
  });

  it('keeps the first isle unreachable until Iron', () => {
    const state = playing();
    toEra(state, 2);
    assert.equal(state.skyIslesOpen[0], true);
    assert.equal(canTravelToIsle(state, 0), false);
    const id = state.citizens[0].id;
    let pilgrim = applyCommand(state, { type: 'possess', citizenId: id }).state;
    const blocked = applyCommand(pilgrim, { type: 'travel', isle: 0 });
    assert.equal(blocked.applied, false);
    assert.equal(blocked.state.citizens.find((c) => c.id === id).skyIsle, -1);
    toEra(pilgrim, 3);
    assert.equal(canTravelToIsle(pilgrim, 0), true);
    const arrived = applyCommand(pilgrim, { type: 'travel', isle: 0 });
    assert.equal(arrived.applied, true);
    assert.equal(arrived.state.citizens.find((c) => c.id === id).skyIsle, 0);
  });

  it('settles Ashen Court and Stormreach on the first two sky isles', () => {
    const state = playing();
    const ashen = state.civs.find((c) => c.id === 'ashen-court');
    const storm = state.civs.find((c) => c.id === 'stormreach');
    assert.equal(ashen.location, 'sky-isle');
    assert.equal(storm.location, 'sky-isle');
    assert.equal(ashen.skyIsle, 0);
    assert.equal(storm.skyIsle, 1);
    assert.equal(ashen.population, 12);
    assert.equal(storm.population, 12);
    toEra(state, 2);
    const ashenFolk = state.citizens.filter((c) => c.civId === 'ashen-court');
    assert.equal(ashenFolk.length, 12);
    assert.ok(ashenFolk.every((c) => c.skyIsle === 0));
    assert.equal(state.citizens.filter((c) => c.civId === 'stormreach').length, 0);
    toEra(state, 3);
    const stormFolk = state.citizens.filter((c) => c.civId === 'stormreach');
    assert.equal(stormFolk.length, 12);
    assert.ok(stormFolk.every((c) => c.skyIsle === 1));
  });

  it('conserves goods and coin when a cargo is settled', () => {
    const from = { stock: { food: 20, wood: 10, stone: 8, wealth: 4 } };
    const to = { stock: { food: 6, wood: 3, stone: 2, wealth: 12 } };
    const vessel = { cargo: { food: 3, wood: 2, stone: 1, coin: 0 } };
    const before = {
      food: from.stock.food + to.stock.food + vessel.cargo.food,
      wood: from.stock.wood + to.stock.wood + vessel.cargo.wood,
      stone: from.stock.stone + to.stock.stone + vessel.cargo.stone,
      wealth: from.stock.wealth + to.stock.wealth + vessel.cargo.coin,
    };
    const settled = settleTrade(from, to, vessel);
    assert.equal(settled.coin, 6);
    assert.equal(from.stock.food + to.stock.food + vessel.cargo.food, before.food);
    assert.equal(from.stock.wood + to.stock.wood + vessel.cargo.wood, before.wood);
    assert.equal(from.stock.stone + to.stock.stone + vessel.cargo.stone, before.stone);
    assert.equal(from.stock.wealth + to.stock.wealth + vessel.cargo.coin, before.wealth);
  });

  it('forms reachable routes and keeps a live voyage conserved after launch', () => {
    let state = playing();
    toEra(state, 3);
    const reed = state.civs.find((c) => c.id === 'reedmark');
    const gold = state.civs.find((c) => c.id === 'goldhollow');
    const ashen = state.civs.find((c) => c.id === 'ashen-court');
    assert.equal(civsReachable(state, reed, gold), true);
    assert.equal(civsReachable(state, reed, ashen), true);
    const rel = state.relations.find((r) => (r.a === 'reedmark' && r.b === 'goldhollow') || (r.a === 'goldhollow' && r.b === 'reedmark'));
    rel.stance = 'trade';
    rel.score = 20;
    state.sailTimer = 0;
    state = stepSim(state, [], FIXED_DT).state;
    assert.ok(state.vessels.length >= 1);
    const launched = stockTotals(state);
    for (let i = 0; i < 800; i++) state = stepSim(state, [], FIXED_DT).state;
    const later = stockTotals(cloneState(state));
    assert.ok(later.food + later.wood + later.stone + later.wealth <= launched.food + launched.wood + launched.stone + launched.wealth + 40);
    assert.ok(state.tradeVoyages >= 1);
  });
});
