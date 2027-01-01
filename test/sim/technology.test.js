import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import techTable from '../../data/technologies.json' with { type: 'json' };
import tradeTable from '../../data/trade.json' with { type: 'json' };
import { CIV_RULES, relationBetween } from '../../sim/civs.js';
import { applyCommand } from '../../sim/commands.js';
import { ERAS, FIXED_DT } from '../../sim/constants.js';
import { populationCap, targetPopulation } from '../../sim/citizens.js';
import { cloneState, createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import {
  TECHNOLOGIES,
  TECHNOLOGY_RULES,
  TECH_STOCK_KEYS,
  activeTechnologies,
  createTechnologyState,
  fertileFields,
  stepTechnology,
  techDefense,
  techFaithRate,
  techFoodRate,
  techHousingBonus,
  techMoodBonus,
  techVesselCapacity,
  techVesselSpeed,
  techWarSquadBonus,
  techYieldMultiplier,
  technologyEffects,
} from '../../sim/technology.js';

/**
 * @param {number} [seed]
 */
function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

/**
 * @param {number} eraIndex
 * @param {number} [seed]
 */
function atEra(eraIndex, seed = 7) {
  const state = playing(seed);
  state.eraIndex = eraIndex;
  return state;
}

describe('age technologies', () => {
  it('gives every age in eras.json a system entry, in age order, with placeholders marked', () => {
    assert.equal(TECHNOLOGIES.length, ERAS.length);
    assert.equal(TECHNOLOGIES.length, 11);
    assert.equal(TECHNOLOGY_RULES, techTable);
    assert.ok(techTable.stockEffects._ownerDecision.includes('[OWNER DECISION]'));
    let last = -1;
    for (const row of TECHNOLOGIES) {
      const era = ERAS[row.eraIndex];
      assert.ok(era, 'era ' + row.eraIndex);
      assert.equal(row.name, era.name);
      assert.equal(row.sub, era.sub);
      assert.equal(typeof row.system, 'string');
      assert.ok(row.system.length > 5);
      assert.ok(row._ownerDecision.includes('[OWNER DECISION]'), row.id);
      assert.ok(row.eraIndex > last, 'age order');
      last = row.eraIndex;
    }
    assert.equal(new Set(TECHNOLOGIES.map((row) => row.id)).size, TECHNOLOGIES.length);
  });

  it('boots an empty tech state and unlocks entries strictly from their age on', () => {
    const boot = createInitialState(7);
    assert.deepEqual(boot.tech, createTechnologyState());
    assert.deepEqual(activeTechnologies(boot).map((row) => row.eraIndex), [0]);
    for (let era = 0; era < ERAS.length; era++) {
      const state = atEra(era);
      assert.deepEqual(activeTechnologies(state).map((row) => row.eraIndex), Array.from({ length: era + 1 }, (_, i) => i));
      const effects = technologyEffects(state);
      if (era === 0) {
        assert.ok(effects.foodPerSecond > 0);
        assert.ok(effects.moodBonus > 0);
      } else {
        assert.notDeepEqual(effects, technologyEffects(atEra(era - 1)), 'age ' + era + ' adds a real effect');
      }
      for (const key of TECH_STOCK_KEYS) {
        const row = TECHNOLOGIES.find((entry) => entry[key]);
        if (!row) continue;
        if (era < row.eraIndex) assert.equal(effects.stockRates[key], 0, 'era ' + era + ' ' + key);
        else assert.ok(effects.stockRates[key] > 0, 'era ' + era + ' ' + key);
      }
    }
  });

  it('does nothing during the intro', () => {
    const intro = createInitialState(7);
    intro.food = 50;
    intro.faith = 50;
    for (let i = 0; i < 120; i++) stepTechnology(intro, FIXED_DT, []);
    assert.equal(intro.food, 50);
    assert.equal(intro.faith, 50);
    assert.deepEqual(intro.tech, createTechnologyState());
  });

  it('Stone: hearth comfort and foraging change food and mood', () => {
    const state = playing(7);
    assert.ok(techFoodRate(state) > 0);
    assert.ok(techMoodBonus(state) > 0);
    state.food = 50;
    const before = state.food;
    stepTechnology(state, 1, []);
    assert.ok(Math.abs(state.food - (before + techFoodRate(state))) < 1e-9);

    let calm = playing(7);
    const target = calm.citizens.find((c) => c.state === 'ai' && c.skyIsle < 0);
    target.mood = 66;
    target.wait = 999;
    for (let i = 0; i < 600; i++) calm = stepSim(calm, [], FIXED_DT).state;
    const after = calm.citizens.find((c) => c.id === target.id);
    assert.ok(after.mood > 66.05, 'mood ' + after.mood);
  });

  it('Neolithic: fields feed the people and the village stores wood and stone', () => {
    const stone = atEra(0);
    const village = atEra(1);
    assert.equal(fertileFields(village), 14);
    assert.ok(technologyEffects(village).fieldFoodPerSecond > 0);
    assert.ok(techFoodRate(village) > techFoodRate(stone));
    village.food = 50;
    village.faith = 50;
    const civ = village.civs.find((c) => c.location === 'main-island');
    civ.stock.wood = 10;
    civ.stock.stone = 10;
    civ.stock.wealth = 10;
    stepTechnology(village, 1, []);
    assert.ok(Math.abs(village.food - (50 + techFoodRate(village))) < 1e-9);
    assert.ok(civ.stock.wood > 10);
    assert.ok(civ.stock.stone > 10);
    assert.equal(civ.stock.wealth, 10);

    const field = village.structures.find((s) => s.kind === 'field');
    field.integrity = 0.5;
    assert.ok(Math.abs(fertileFields(village) - 13.5) < 1e-9);
    field.collapsed = true;
    assert.ok(Math.abs(fertileFields(village) - 13) < 1e-9);

    civ.stock.stone = CIV_RULES.stockMax - 0.001;
    stepTechnology(village, 1000, []);
    assert.equal(civ.stock.stone, CIV_RULES.stockMax);
  });

  it('Bronze: metal tools lift wood and stone yield above Neolithic', () => {
    const village = atEra(1);
    const bronze = atEra(2);
    const a = technologyEffects(village).civYields;
    const b = technologyEffects(bronze).civYields;
    assert.ok(b.stone > a.stone);
    assert.ok(b.wood > a.wood);
    const civ = bronze.civs.find((c) => c.location === 'main-island');
    civ.stock.stone = 20;
    stepTechnology(bronze, 1, []);
    assert.ok(Math.abs(civ.stock.stone - (20 + b.stone)) < 1e-9);
  });

  it('Iron: coin is minted and war militias grow', () => {
    const bronze = atEra(2);
    const iron = atEra(3);
    assert.ok(technologyEffects(iron).civYields.wealth > technologyEffects(bronze).civYields.wealth);
    assert.equal(techWarSquadBonus(bronze), 0);
    assert.ok(techWarSquadBonus(iron) > 0);

    const warAt = (era) => {
      const state = atEra(era);
      state.civTimer = 0;
      state.disasterTimer = 999;
      state.sailTimer = 999;
      state.growthTimer = 999;
      state.elapsed = CIV_RULES.warEarliest + 5;
      const rel = relationBetween(state, 'reedmark', 'mossveil');
      rel.score = -50;
      rel.stance = 'neutral';
      const stepped = stepSim(state, [], FIXED_DT);
      assert.equal(relationBetween(stepped.state, 'reedmark', 'mossveil').stance, 'war');
      return stepped.state.squads.filter((s) => s.kind === 'war').map((s) => s.members);
    };
    const bronzeSquads = warAt(2);
    const ironSquads = warAt(3);
    assert.ok(bronzeSquads.length >= 2 && ironSquads.length >= 2);
    assert.ok(bronzeSquads.every((members) => members === CIV_RULES.war.squadMembers));
    assert.ok(ironSquads.every((members) => members === CIV_RULES.war.squadMembers + techWarSquadBonus(iron)));
  });

  it('Classical: scholars raise ideas and each main tribe raises a Great Wonder', () => {
    const iron = atEra(3);
    const classical = atEra(4);
    assert.equal(technologyEffects(iron).stockRates.ideas, 0);
    assert.ok(technologyEffects(classical).stockRates.ideas > 0);
    classical.food = 50;
    classical.faith = 50;
    const events = [];
    stepTechnology(classical, 10, events);
    assert.ok(Math.abs(classical.tech.ideas - 0.5) < 1e-9);
    const mainCivs = classical.civs.filter((c) => c.location === 'main-island');
    assert.equal(classical.tech.wonders.length, mainCivs.length);
    assert.ok(classical.tech.wonders.every((w) => w.id === 'great_wonder' && w.eraIndex === 4));
    assert.equal(events.filter((ev) => ev.type === 'chronicle' && /Great Wonder/.test(ev.text)).length, mainCivs.length);

    const faithBefore = classical.faith;
    const rate = techFaithRate(classical);
    stepTechnology(classical, 1, events);
    assert.ok(classical.faith > faithBefore);
    assert.ok(Math.abs((classical.faith - faithBefore) - rate) < 1e-9);

    const again = [];
    stepTechnology(classical, 1, again);
    assert.equal(classical.tech.wonders.length, mainCivs.length);
    assert.equal(again.length, 0);

    const old = atEra(3);
    old.food = 50;
    old.faith = 50;
    stepTechnology(old, 10, []);
    assert.equal(old.tech.ideas, 0);
    assert.equal(old.tech.wonders.length, 0);
    assert.equal(old.faith, 50);
  });

  it('Medieval: castles blunt raids and cathedrals lift faith', () => {
    const classical = atEra(4);
    const medieval = atEra(5);
    assert.equal(techDefense(classical), 0);
    assert.ok(techDefense(medieval) > 0);
    assert.ok(technologyEffects(medieval).faithPerSecond > technologyEffects(classical).faithPerSecond);

    const raid = (era) => {
      const state = atEra(era);
      state.skyOpen = true;
      state.skyIslesOpen = [true, true, false, false];
      state.skyIsleBlend = [1, 1, 0, 0];
      state.civTimer = 999;
      state.disasterTimer = 999;
      state.sailTimer = 999;
      state.growthTimer = 999;
      state.elapsed = 200;
      const from = state.civs.find((c) => c.id === 'reedmark');
      const to = state.civs.find((c) => c.id === 'goldhollow');
      from.stock.food = 50;
      from.stock.wealth = 30;
      to.stock.food = 50;
      to.stock.wealth = 30;
      state.squads = [{
        id: 1, fromId: from.id, toId: to.id, kind: 'raid',
        x: to.home.x, z: to.home.z, tx: to.home.x, tz: to.home.z, members: 3, clashWait: 8,
      }];
      const foodBefore = to.stock.food;
      const wealthBefore = to.stock.wealth;
      const integrity = (s) => s.structures.filter((row) => row.civId === to.id).reduce((sum, row) => sum + row.integrity, 0);
      const integrityBefore = integrity(state);
      const stepped = stepSim(state, [], FIXED_DT);
      const target = stepped.state.civs.find((c) => c.id === to.id);
      return {
        stolenFood: foodBefore - target.stock.food,
        stolenWealth: wealthBefore - target.stock.wealth,
        damage: integrityBefore - integrity(stepped.state),
      };
    };
    const open = raid(4);
    const walled = raid(5);
    assert.ok(Math.abs(open.stolenFood - CIV_RULES.raid.stealFood) < 1e-9);
    assert.ok(Math.abs(walled.stolenFood - CIV_RULES.raid.stealFood * (1 - techDefense(medieval))) < 1e-6);
    assert.ok(walled.stolenFood < open.stolenFood);
    assert.ok(walled.stolenWealth < open.stolenWealth);
    assert.ok(open.damage > 0);
    assert.ok(walled.damage < open.damage);
  });

  it('Renaissance: science raises output and navigation speeds voyages', () => {
    const medieval = atEra(5);
    const renaissance = atEra(6);
    assert.equal(technologyEffects(medieval).stockRates.science, 0);
    assert.ok(technologyEffects(renaissance).stockRates.science > 0);
    assert.ok(techVesselSpeed(renaissance, 'boat', tradeTable.boat.speed) > tradeTable.boat.speed);
    assert.ok(techVesselSpeed(renaissance, 'airship', tradeTable.airship.speed) > tradeTable.airship.speed);
    stepTechnology(renaissance, 10, []);
    assert.ok(Math.abs(renaissance.tech.science - 0.4) < 1e-9);
    assert.ok(techYieldMultiplier(renaissance) > techYieldMultiplier(medieval));

    const low = atEra(6);
    const high = atEra(6);
    high.tech.science = 60;
    for (const state of [low, high]) state.civs.find((c) => c.id === 'reedmark').stock.stone = 10;
    stepTechnology(low, 1, []);
    stepTechnology(high, 1, []);
    assert.ok(
      high.civs.find((c) => c.id === 'reedmark').stock.stone > low.civs.find((c) => c.id === 'reedmark').stock.stone,
    );

    const progressAt = (era) => {
      const state = atEra(era);
      state.civTimer = 999;
      state.disasterTimer = 999;
      state.sailTimer = 999;
      state.growthTimer = 999;
      const from = state.civs.find((c) => c.id === 'reedmark');
      const to = state.civs.find((c) => c.id === 'goldhollow');
      state.vessels = [{
        id: 1, kind: 'boat', purpose: 'trade', ownerId: from.id, fromId: from.id, toId: to.id,
        fromIsle: -1, toIsle: -1, x: from.home.x, y: 0, z: from.home.z, tx: to.home.x, ty: 0, tz: to.home.z,
        progress: 0, cargo: { food: 0, wood: 0, stone: 0, coin: 0 }, colonists: 0,
      }];
      const stepped = stepSim(state, [], FIXED_DT);
      return stepped.state.vessels.length ? stepped.state.vessels[0].progress : 1;
    };
    assert.ok(progressAt(6) > progressAt(5));
  });

  it('Industrial: steel hardens defense, steam speeds and enlarges cargo, factories lift output', () => {
    const renaissance = atEra(6);
    const industrial = atEra(7);
    assert.equal(technologyEffects(renaissance).stockRates.steel, 0);
    assert.ok(technologyEffects(industrial).stockRates.steel > 0);
    stepTechnology(industrial, 10, []);
    assert.ok(Math.abs(industrial.tech.steel - 0.5) < 1e-9);
    assert.ok(techDefense(industrial) > techDefense(renaissance));
    assert.ok(techVesselCapacity(industrial, 'boat', tradeTable.boat.capacity) > tradeTable.boat.capacity);
    assert.ok(techVesselCapacity(industrial, 'airship', tradeTable.airship.capacity) > tradeTable.airship.capacity);
    assert.ok(techVesselSpeed(industrial, 'boat', tradeTable.boat.speed) > techVesselSpeed(renaissance, 'boat', tradeTable.boat.speed));
    const before = technologyEffects(renaissance).civYields;
    const after = technologyEffects(industrial).civYields;
    assert.ok(after.wood > before.wood && after.stone > before.stone && after.wealth > before.wealth);

    const loaded = atEra(7);
    loaded.tech.steel = 80;
    assert.ok(techDefense(loaded) > techDefense(industrial));
    assert.ok(techDefense(loaded) <= TECHNOLOGY_RULES.stockEffects.defenseCap + 1e-9);
  });

  it('Sky Mastery: lift crystals grow and sky galleons carry larger cargo', () => {
    const industrial = atEra(7);
    const sky = atEra(8);
    assert.equal(technologyEffects(industrial).stockRates.crystals, 0);
    assert.ok(technologyEffects(sky).stockRates.crystals > 0);
    stepTechnology(sky, 20, []);
    assert.ok(Math.abs(sky.tech.crystals - 1) < 1e-9);
    assert.ok(techVesselCapacity(sky, 'airship', tradeTable.airship.capacity) > techVesselCapacity(industrial, 'airship', tradeTable.airship.capacity));
    const loaded = atEra(8);
    loaded.tech.crystals = 60;
    assert.ok(techVesselCapacity(loaded, 'airship', tradeTable.airship.capacity) > techVesselCapacity(sky, 'airship', tradeTable.airship.capacity));
    assert.ok(techVesselSpeed(sky, 'airship', tradeTable.airship.speed) > techVesselSpeed(industrial, 'airship', tradeTable.airship.speed));
    assert.equal(techVesselCapacity(sky, 'boat', tradeTable.boat.capacity), techVesselCapacity(industrial, 'boat', tradeTable.boat.capacity));
  });

  it('Modern: electricity lifts output and comfort; flight speeds airships', () => {
    const sky = atEra(8);
    const modern = atEra(9);
    assert.equal(technologyEffects(sky).stockRates.energy, 0);
    assert.ok(technologyEffects(modern).stockRates.energy > 0);
    stepTechnology(modern, 10, []);
    assert.ok(Math.abs(modern.tech.energy - 0.5) < 1e-9);
    assert.ok(techYieldMultiplier(modern) > techYieldMultiplier(atEra(8)));
    assert.ok(techMoodBonus(modern) > techMoodBonus(sky));
    assert.ok(techVesselSpeed(modern, 'airship', tradeTable.airship.speed) > techVesselSpeed(sky, 'airship', tradeTable.airship.speed));
    const charged = atEra(9);
    charged.tech.energy = 60;
    assert.ok(techYieldMultiplier(charged) > techYieldMultiplier(modern));
    assert.ok(techYieldMultiplier(charged) <= 1 + TECHNOLOGY_RULES.stockEffects.yieldMultiplierCap + 1e-9);
  });

  it('Future: arcologies raise the housing limit; living stars bring food, faith, and comfort', () => {
    const modern = atEra(9);
    const future = atEra(10);
    assert.equal(techHousingBonus(modern), 0);
    assert.equal(populationCap(modern), targetPopulation(9));
    assert.ok(techHousingBonus(future) > 0);
    assert.ok(populationCap(future) > targetPopulation(10));
    assert.equal(populationCap(future), 90);
    assert.ok(technologyEffects(future).foodPerSecond > technologyEffects(modern).foodPerSecond);
    assert.ok(technologyEffects(future).faithPerSecond > technologyEffects(modern).faithPerSecond);
    assert.ok(techMoodBonus(future) > techMoodBonus(modern));
  });

  it('draws no RNG, repeats for a seed, and survives JSON', () => {
    const run = () => {
      const state = atEra(6);
      const rngBefore = [state.citizenRng, state.societyRng, state.growthRng, state.tradeRng];
      stepTechnology(state, 2, []);
      assert.deepEqual([state.citizenRng, state.societyRng, state.growthRng, state.tradeRng], rngBefore);
      let current = state;
      for (let i = 0; i < 240; i++) current = stepSim(current, [], FIXED_DT).state;
      return current;
    };
    const a = run();
    const b = run();
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.deepEqual(cloneState(a).tech, a.tech);
    assert.ok(a.tech.science > 0);
  });
});
