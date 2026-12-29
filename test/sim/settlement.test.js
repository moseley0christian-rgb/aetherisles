import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import architecture from '../../data/architecture.json' with { type: 'json' };
import { FAMILIES, tierForEra } from '../../sim/architecture.js';
import { applyCommand } from '../../sim/commands.js';
import { CIV_RULES } from '../../sim/civs.js';
import { ERAS, FIXED_DT } from '../../sim/constants.js';
import { buildingSiteOk, stepArchitecture, tryGrow } from '../../sim/growth.js';
import { createLayout } from '../../sim/layout.js';
import { nearestRiverSample } from '../../sim/river.js';
import {
  BUILDING_RULES,
  channelTouch,
  distToRoad,
  houseRoadClearance,
  hubAnchors,
  pathCrossesChannel,
  prefersRoad,
  roadAim,
  roadSpeedScale,
  spansRiver,
} from '../../sim/routes.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import { PLAZA, slopeAt } from '../../sim/terrain.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

function connected(roads, ids) {
  /** @type {Map<string, Set<string>>} */
  const adj = new Map(ids.map((id) => [id, new Set()]));
  for (const road of roads) {
    if (!adj.has(road.a) || !adj.has(road.b)) continue;
    adj.get(road.a).add(road.b);
    adj.get(road.b).add(road.a);
  }
  const seen = new Set(['reedmark']);
  const queue = ['reedmark'];
  while (queue.length) {
    const id = queue.pop();
    for (const next of adj.get(id) || []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return ids.every((id) => seen.has(id));
}

describe('river bridges', () => {
  it('places every bridge on a river channel with opposite banks', () => {
    const layout = createLayout();
    assert.ok(layout.bridges.length >= 1);
    for (const bridge of layout.bridges) {
      assert.equal(spansRiver(bridge), true, bridge.id);
      const center = nearestRiverSample(bridge.x, bridge.z);
      assert.ok(center.dist < center.halfW, bridge.id);
      assert.ok(bridge.span >= BUILDING_RULES.bridge.minSpan && bridge.span <= BUILDING_RULES.bridge.maxSpan);
      assert.ok(bridge.slope <= BUILDING_RULES.bridge.maxSlope);
      assert.ok(Math.hypot(bridge.x - PLAZA.x, bridge.z - PLAZA.z) > 8, bridge.id);
    }
    const field = {
      x: PLAZA.x,
      z: PLAZA.z,
      nx: 1,
      nz: 0,
      tx: 0,
      tz: 1,
      bankA: { x: PLAZA.x + 4, z: PLAZA.z },
      bankB: { x: PLAZA.x - 4, z: PLAZA.z },
      span: 8,
      halfW: 2.4,
      slope: 0.01,
    };
    assert.equal(spansRiver(field), false);
  });
});

describe('roads', () => {
  it('links the three tribe hubs and bridges each river crossing', () => {
    const layout = createLayout();
    const ids = hubAnchors().map((hub) => hub.id);
    assert.deepEqual(ids.sort(), ['goldhollow', 'mossveil', 'plaza', 'reedmark']);
    assert.equal(connected(layout.roads, ['reedmark', 'goldhollow', 'mossveil', 'plaza']), true);
    for (const road of layout.roads) {
      const wet = channelTouch(road.points);
      if (wet) assert.ok(road.bridgeIds.length > 0, road.id);
      else assert.equal(road.bridgeIds.length, 0, road.id);
      for (const id of road.bridgeIds) {
        assert.ok(layout.bridges.some((bridge) => bridge.id === id));
      }
    }
  });

  it('lets district travel follow a road and leaves gathering on the grass', () => {
    const layout = createLayout();
    const road = layout.roads.find((row) => row.id === 'reedmark-goldhollow');
    assert.ok(road && road.points.length > 12);
    const here = road.points[8];
    const there = road.points[Math.min(48, road.points.length - 1)];
    const aimed = roadAim(here.x, here.z, there.x, there.z, layout.roads);
    assert.equal(aimed.onRoad, true);
    assert.ok(Math.hypot(aimed.x - there.x, aimed.z - there.z) > 0.4);
    assert.equal(roadSpeedScale(true), BUILDING_RULES.road.speedBonus);
    assert.equal(roadSpeedScale(false), 1);
    assert.ok(BUILDING_RULES.road.speedBonus > 1 && BUILDING_RULES.road.speedBonus < 1.25);
    const meadow = roadAim(-80, -70, there.x, there.z, layout.roads);
    assert.equal(meadow.x, there.x);
    assert.equal(meadow.z, there.z);
    assert.equal(prefersRoad('forest', 'work', 40), false);
    assert.equal(prefersRoad('fields', 'work', 40), false);
    assert.equal(prefersRoad('water', 'work', 40), false);
    assert.equal(prefersRoad('plaza', 'work', 40), true);
    assert.equal(prefersRoad('plaza', 'work', 4), false);

    const state = playing(7);
    const bonus = state.citizens[0];
    const plain = state.citizens[1];
    bonus.role = 'Weaver';
    bonus.routine = 'Weaver';
    bonus.x = here.x;
    bonus.z = here.z;
    bonus.tx = there.x;
    bonus.tz = there.z;
    bonus.wait = 4;
    const stored = bonus.speed;
    plain.role = 'Forager';
    plain.routine = 'Forager';
    plain.x = here.x + 0.2;
    plain.z = here.z;
    plain.tx = there.x;
    plain.tz = there.z;
    plain.wait = 4;
    const stepped = stepSim(state, [], FIXED_DT).state;
    const walked = stepped.citizens.find((c) => c.id === bonus.id);
    const gathered = stepped.citizens.find((c) => c.id === plain.id);
    assert.equal(walked.speed, stored);
    assert.ok(walked.speed >= 2 && walked.speed < 3.15);
    const onRoad = Math.hypot(walked.x - here.x, walked.z - here.z);
    const onGrass = Math.hypot(gathered.x - (here.x + 0.2), gathered.z - here.z);
    assert.ok(onRoad > 0.02);
    assert.ok(onGrass > 0.02);
    assert.equal(roadSpeedScale(true), BUILDING_RULES.road.speedBonus);

    const raid = playing(7);
    raid.squads = [{
      id: 1, fromId: 'reedmark', toId: 'goldhollow', kind: 'raid',
      x: 0, z: 0, tx: 40, tz: 0, members: 3, clashWait: 8,
    }];
    const marched = stepSim(raid, [], FIXED_DT).state.squads.find((s) => s.id === 1);
    assert.ok(Math.hypot(marched.x, marched.z) > 0.02);
    assert.equal(pathCrossesChannel(0, 0, 40, 0) || distToRoad(marched.x, marched.z, raid.roads) < 12, true);
  });

  it('keeps every seeded house off the roads across several world seeds', () => {
    const need = houseRoadClearance();
    for (const seed of [90210, 1, 7, 11, 42]) {
      const layout = createLayout(seed);
      assert.equal(layout.buildings.length, 66, 'seed ' + seed);
      for (const building of layout.buildings) {
        const others = layout.buildings.filter((other) => other !== building);
        assert.equal(buildingSiteOk(building.x, building.z, {
          buildings: others,
          fields: layout.fields,
          forestSpots: layout.forestSpots,
          sites: layout.sites,
          bridges: layout.bridges,
          roads: layout.roads,
        }), true, 'seed ' + seed + ' house ' + building.idx);
        assert.ok(distToRoad(building.x, building.z, layout.roads) + 1e-6 >= need, 'seed ' + seed + ' house ' + building.idx);
      }
    }
    createLayout();
  });
});

describe('organic growth', () => {
  it('maps all eleven ages onto five families', () => {
    assert.equal(FAMILIES.length, 5);
    assert.equal(architecture.families.length, 5);
    const seen = new Set();
    for (let era = 0; era < ERAS.length; era++) {
      const family = tierForEra(era);
      seen.add(family.tier);
      assert.equal(family.eras.includes(era), true);
    }
    assert.deepEqual([...seen].sort((a, b) => a - b), [1, 2, 3, 4, 5]);
    assert.equal(tierForEra(0).id, 'thatch');
    assert.equal(tierForEra(2).id, 'thatch');
    assert.equal(tierForEra(3).id, 'cottage');
    assert.equal(tierForEra(4).id, 'cottage');
    assert.equal(tierForEra(5).id, 'hall');
    assert.equal(tierForEra(6).id, 'hall');
    assert.equal(tierForEra(7).id, 'brick');
    assert.equal(tierForEra(9).id, 'brick');
    assert.equal(tierForEra(8).id, 'aether');
    assert.equal(tierForEra(10).id, 'aether');
    const layout = createLayout();
    for (const building of layout.buildings) {
      assert.equal(building.tier, tierForEra(building.unlockEra).tier);
    }
  });

  it('grows on flat ground, stays under the soft cap, and repeats for a seed', () => {
    const layout = createLayout();
    const state = playing(3);
    const rng = { s: 3 };
    const eras = [0, 3, 5, 7, 8];
    for (const era of eras) {
      state.eraIndex = era;
      for (const civ of state.civs) {
        if (civ.location !== 'main-island') continue;
        civ.population = 80;
        tryGrow(state, civ, rng, [], { free: true });
      }
    }
    const tiers = [...new Set(state.grownBuildings.map((b) => b.tier))].sort((a, b) => a - b);
    assert.deepEqual(tiers, [1, 2, 3, 4, 5]);
    for (const building of state.grownBuildings) {
      assert.equal(building.tier, tierForEra(building.era).tier);
      assert.ok(slopeAt(building.x, building.z) <= BUILDING_RULES.placement.maxSlope);
      const others = layout.buildings.concat(state.grownBuildings.filter((other) => other !== building));
      assert.equal(buildingSiteOk(building.x, building.z, {
        buildings: others,
        fields: layout.fields,
        forestSpots: layout.forestSpots,
        sites: layout.sites,
        bridges: state.bridges,
        roads: state.roads,
      }), true, building.id);
    }

    const capped = playing(3);
    const capRng = { s: 3 };
    for (let i = 0; i < 80; i++) {
      const civ = capped.civs[i % 3];
      civ.population = 80;
      tryGrow(capped, civ, capRng, [], { free: true });
    }
    const total = layout.buildings.length + capped.grownBuildings.length;
    assert.equal(total, BUILDING_RULES.growth.softCap);
    assert.equal(tryGrow(capped, capped.civs[0], capRng, [], { free: true }), false);

    const run = (seed) => {
      let current = playing(seed);
      for (const civ of current.civs) {
        if (civ.location !== 'main-island') continue;
        civ.population = 16;
        civ.stock.food = 70;
        civ.stock.wood = 60;
        civ.stock.stone = 40;
      }
      current.growthTimer = 0;
      current.eraIndex = 4;
      for (let i = 0; i < 2; i++) current = stepSim(current, [], FIXED_DT).state;
      return JSON.stringify({
        grown: current.grownBuildings,
        roads: current.roads.map((road) => [road.id, road.points.length, road.bridgeIds]),
        bridges: current.bridges.map((bridge) => [bridge.id, bridge.x, bridge.z, bridge.riverIndex]),
        rng: current.growthRng,
      });
    };
    assert.equal(run(7), run(7));
    assert.notEqual(run(7), run(11));
    const grown = JSON.parse(run(7)).grown;
    assert.ok(grown.length >= 1);
    assert.ok(grown.every((building) => building.tier === 2));
  });

  it('upgrades standing houses to the current age on a stagger', () => {
    const state = playing(5);
    const start = state.structures.filter((s) => s.kind === 'building' && s.layoutIndex < 8);
    assert.ok(start.every((s) => s.tierId === 'thatch'));
    state.eraIndex = 5;
    stepArchitecture(state, 0);
    const waiting = state.structures.filter((s) => s.kind === 'building' && s.layoutIndex < 8);
    assert.ok(waiting.some((s) => s.tierId === 'thatch'));
    for (let i = 0; i < 30 * 60; i++) stepArchitecture(state, FIXED_DT);
    const upgraded = state.structures.filter((s) => s.kind === 'building' && s.layoutIndex < 8 && !s.collapsed);
    assert.ok(upgraded.length >= 8);
    assert.ok(upgraded.every((s) => s.tierId === 'hall' && s.tier === 3));
    const again = playing(5);
    again.eraIndex = 5;
    for (let i = 0; i < 30 * 60; i++) stepArchitecture(again, FIXED_DT);
    assert.deepEqual(
      upgraded.map((s) => [s.layoutIndex, s.tierId]),
      again.structures.filter((s) => s.kind === 'building' && s.layoutIndex < 8 && !s.collapsed).map((s) => [s.layoutIndex, s.tierId]),
    );
  });
});
