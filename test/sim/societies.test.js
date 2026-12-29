import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import civTable from '../../data/civs.json' with { type: 'json' };
import disasterTable from '../../data/disasters.json' with { type: 'json' };
import { CIV_RULES, bandViolations, relationBetween } from '../../sim/civs.js';
import { applyCommand } from '../../sim/commands.js';
import { FIXED_DT } from '../../sim/constants.js';
import { nearestRiverSample } from '../../sim/river.js';
import { pathCrossesChannel, squadAim } from '../../sim/routes.js';
import { cloneState, createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

const DAY = 170 * 60;

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

function steps(state, n, commands = []) {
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

function diplomacy(state) {
  state.civTimer = 0;
  return stepSim(state, [], FIXED_DT);
}

function slice(state) {
  return JSON.stringify({
    civs: state.civs,
    relations: state.relations,
    structures: state.structures.map((s) => [s.id, s.integrity, s.collapsed, s.civId]),
    squads: state.squads,
    disasters: state.disasters,
    societyRng: state.societyRng,
    citizens: state.citizens.map((c) => [c.id, c.civId, c.x, c.z]),
    food: state.food,
    faith: state.faith,
  });
}

function integrity(state) {
  return state.structures.reduce((sum, s) => sum + s.integrity, 0);
}

describe('autonomous civilizations', () => {
  it('boots three island tribes and two sky-isle kingdoms on one roster', () => {
    const state = createInitialState(7);
    assert.equal(state.civs.length, 5);
    const mains = state.civs.filter((c) => c.location === 'main-island');
    const offs = state.civs.filter((c) => c.location === 'sky-isle');
    assert.equal(mains.length, 3);
    assert.equal(offs.length, 2);
    const colors = new Set(state.civs.map((c) => c.banner.color));
    assert.equal(colors.size, 5);
    for (const civ of state.civs) {
      assert.ok(civ.claims.length >= 1);
      assert.ok(civ.stock.food > 0 && civ.stock.wealth > 0);
      assert.equal(civ.morale, CIV_RULES.morale.start);
    }
    assert.equal(state.relations.length, 10);
    assert.ok(state.relations.every((rel) => rel.stance === 'neutral' && rel.score === 0));
    const counts = {};
    for (const c of state.citizens) {
      assert.equal(typeof c.civId, 'string');
      counts[c.civId] = (counts[c.civId] || 0) + 1;
    }
    for (const civ of mains) assert.equal(counts[civ.id], 6);
    assert.ok(state.structures.some((s) => s.kind === 'building'));
    assert.ok(state.structures.some((s) => s.kind === 'field'));
    assert.ok(state.structures.some((s) => s.kind === 'tree'));
    assert.equal(state.squads.length, 0);
    assert.equal(state.disasters.length, 0);
  });

  it('repeats expansion, trade, and raids for the same seed', () => {
    const run = () => {
      let state = playing(7);
      let last = null;
      for (let i = 0; i < 4; i++) last = diplomacy(state), state = last.state;
      return state;
    };
    const a = run();
    const b = run();
    assert.equal(slice(a), slice(b));
    for (const civ of a.civs.filter((c) => c.location === 'main-island')) {
      assert.equal(civ.claims.length, CIV_RULES.expansion.maxClaims);
    }
    assert.ok(a.relations.some((rel) => rel.stance === 'trade'));
    assert.equal(a.citizens.filter((c) => c.skyIsle < 0).length, 18);
    let other = playing(8);
    for (let i = 0; i < 4; i++) other = diplomacy(other).state;
    assert.notEqual(slice(a), slice(other));
  });

  it('opens an alliance when the score crosses the allied line', () => {
    const state = playing();
    const a = state.civs[0];
    const b = state.civs[1];
    for (const civ of state.civs) {
      if (civ.location === 'main-island') civ.claims = [{ x: civ.home.x, z: civ.home.z, radius: 4 }];
      civ.stock.food = CIV_RULES.foodHigh + 4;
    }
    const rel = relationBetween(state, a.id, b.id);
    rel.score = CIV_RULES.alliedAt - 1;
    rel.stance = 'trade';
    state.elapsed = 10;
    const stepped = diplomacy(state);
    const next = relationBetween(stepped.state, a.id, b.id);
    assert.equal(next.stance, 'allied');
    assert.ok(next.score >= CIV_RULES.alliedAt);
    assert.ok(stepped.events.some((ev) => ev.type === 'chronicle' && /alliance/.test(ev.text)));
  });

  it('declares war and fields militia once the score and the clock allow it', () => {
    const state = playing();
    const a = state.civs.find((c) => c.id === 'reedmark');
    const b = state.civs.find((c) => c.id === 'mossveil');
    const rel = relationBetween(state, a.id, b.id);
    rel.score = -50;
    state.elapsed = CIV_RULES.warEarliest + 5;
    const stepped = diplomacy(state);
    const next = relationBetween(stepped.state, a.id, b.id);
    assert.equal(next.stance, 'war');
    assert.ok(next.warLeft > 0);
    const militia = stepped.state.squads.filter((s) => s.kind === 'war');
    assert.ok(militia.length >= 2);
    assert.ok(stepped.events.some((ev) => ev.type === 'chronicle' && /go to war/.test(ev.text)));
    assert.equal(stepped.state.citizens.length, 18);
  });

  it('resolves a clash with a limited loss and building damage', () => {
    const state = playing();
    const a = state.civs.find((c) => c.id === 'reedmark');
    const b = state.civs.find((c) => c.id === 'goldhollow');
    const rel = relationBetween(state, a.id, b.id);
    rel.stance = 'war';
    rel.warLeft = 40;
    rel.score = -40;
    rel.kills = 0;
    state.elapsed = CIV_RULES.casualtyEarliest + 5;
    state.civTimer = 30;
    state.squads = [
      { id: 1, fromId: a.id, toId: b.id, kind: 'war', x: 8, z: 9, tx: 8, tz: 9, members: 4, clashWait: 0 },
      { id: 2, fromId: b.id, toId: a.id, kind: 'war', x: 8.2, z: 9.1, tx: 8, tz: 9, members: 4, clashWait: 0 },
    ];
    state.nextSquadId = 3;
    const before = integrity(state);
    const stepped = stepSim(state, [], FIXED_DT);
    assert.equal(stepped.state.citizens.length, 17);
    assert.ok(integrity(stepped.state) < before);
    assert.ok(stepped.state.citizens.length >= state.bootPopulation - CIV_RULES.war.maxKills);
    assert.ok(stepped.events.some((ev) => ev.type === 'chronicle' && /clash/.test(ev.text)));
  });

  it('takes a war casualty from the defender nearest the clash', () => {
    const state = playing();
    const defender = state.civs.find((c) => c.id === 'goldhollow');
    const folk = state.citizens.filter((c) => c.civId === defender.id);
    folk[0].x = 40;
    folk[0].z = 40;
    folk[1].x = 8.1;
    folk[1].z = 9.05;
    folk[2].x = -20;
    folk[2].z = -20;
    const nearestId = folk[1].id;
    const a = state.civs.find((c) => c.id === 'reedmark');
    const rel = relationBetween(state, a.id, defender.id);
    rel.stance = 'war';
    rel.warLeft = 40;
    rel.score = -40;
    rel.kills = 0;
    state.elapsed = CIV_RULES.casualtyEarliest + 5;
    state.civTimer = 30;
    state.squads = [
      { id: 1, fromId: a.id, toId: defender.id, kind: 'war', x: 8, z: 9, tx: 8, tz: 9, members: 4, clashWait: 0 },
      { id: 2, fromId: defender.id, toId: a.id, kind: 'war', x: 8.2, z: 9.1, tx: 8, tz: 9, members: 4, clashWait: 0 },
    ];
    state.nextSquadId = 3;
    const stepped = stepSim(state, [], FIXED_DT);
    assert.equal(stepped.state.citizens.some((c) => c.id === nearestId), false);
    assert.equal(stepped.state.citizens.filter((c) => c.civId === defender.id).length, folk.length - 1);
  });

  it('sends a squad to a bridge when the straight march would enter the river', () => {
    const state = playing(7);
    const bridge = state.bridges[0];
    assert.ok(bridge);
    const west = { x: bridge.x - bridge.nx * (bridge.halfW + 6), z: bridge.z - bridge.nz * (bridge.halfW + 6) };
    const east = { x: bridge.x + bridge.nx * (bridge.halfW + 6), z: bridge.z + bridge.nz * (bridge.halfW + 6) };
    assert.equal(pathCrossesChannel(west.x, west.z, east.x, east.z), true);
    const aimed = squadAim(west.x, west.z, east.x, east.z, state.roads, state.bridges);
    const toBridge = Math.hypot(aimed.x - bridge.x, aimed.z - bridge.z);
    const toEast = Math.hypot(aimed.x - east.x, aimed.z - east.z);
    assert.ok(toBridge < toEast);
    state.squads = [{
      id: 1, fromId: 'reedmark', toId: 'goldhollow', kind: 'raid',
      x: west.x, z: west.z, tx: east.x, tz: east.z, members: 3, clashWait: 8,
    }];
    let current = state;
    let entered = false;
    for (let i = 0; i < 240; i++) {
      current = stepSim(current, [], FIXED_DT).state;
      const squad = current.squads.find((s) => s.id === 1);
      if (!squad) break;
      const wet = nearestRiverSample(squad.x, squad.z);
      const onDeck = current.bridges.some((row) => Math.hypot(squad.x - row.x, squad.z - row.z) <= Math.max(3.2, (row.span || 8) * 0.5));
      if (wet.dist < wet.halfW * 0.92 && !onDeck) entered = true;
    }
    assert.equal(entered, false);
  });

  it('shifts a border on a skirmish without killing', () => {
    const state = playing();
    const a = state.civs.find((c) => c.id === 'reedmark');
    const b = state.civs.find((c) => c.id === 'mossveil');
    a.claims = [{ x: 10, z: 10, radius: 16 }];
    b.claims = [{ x: 12, z: 11, radius: 16 }];
    const rel = relationBetween(state, a.id, b.id);
    rel.score = 0;
    rel.stance = 'neutral';
    rel.skirmishPressure = CIV_RULES.skirmish.pressureAt - CIV_RULES.skirmish.pressurePerTick;
    state.elapsed = 20;
    const marched = diplomacy(state);
    const squad = marched.state.squads.find((s) => s.kind === 'skirmish' && s.fromId === a.id && s.toId === b.id);
    assert.ok(squad, 'skirmish squad');
    const defender = marched.state.civs.find((c) => c.id === b.id);
    const before = Math.max(...defender.claims.map((c) => c.radius));
    squad.x = defender.home.x;
    squad.z = defender.home.z;
    marched.state.civTimer = 30;
    const arrived = stepSim(marched.state, [], FIXED_DT);
    const after = arrived.state.civs.find((c) => c.id === b.id);
    const afterRadius = Math.max(...after.claims.map((c) => c.radius));
    assert.ok(afterRadius < before);
    assert.equal(arrived.state.citizens.length, 18);
    assert.ok(arrived.events.some((ev) => ev.type === 'chronicle' && /skirmishes/.test(ev.text)));
  });

  it('lets a sky-isle kingdom raid stock and scar a roof', () => {
    const state = playing();
    state.eraIndex = 3;
    state.skyOpen = true;
    state.skyIslesOpen = [true, true, false, false];
    const from = state.civs.find((c) => c.id === 'stormreach');
    const to = state.civs.find((c) => c.id === 'reedmark');
    const rel = relationBetween(state, from.id, to.id);
    rel.stance = 'neutral';
    rel.raidPressure = CIV_RULES.raid.pressureAt - CIV_RULES.raid.pressurePerTick;
    state.elapsed = 20;
    const marched = diplomacy(state);
    const vessel = (marched.state.vessels || []).find((v) => v.purpose === 'raid' && v.fromId === from.id && v.toId === to.id);
    assert.ok(vessel, 'raid vessel');
    const beforeFood = marched.state.civs.find((c) => c.id === to.id).stock.food;
    const before = integrity(marched.state);
    vessel.progress = 1;
    marched.state.civTimer = 40;
    const arrived = stepSim(marched.state, [], FIXED_DT);
    const defender = arrived.state.civs.find((c) => c.id === to.id);
    assert.ok(defender.stock.food < beforeFood);
    assert.ok(integrity(arrived.state) < before);
    assert.equal(arrived.state.citizens.filter((c) => c.skyIsle < 0).length, 18);
    assert.ok(arrived.events.some((ev) => ev.type === 'chronicle' && /raids/.test(ev.text)));
  });
});

describe('autonomous disasters and god intervention', () => {
  function plant(state, kind, at) {
    const spec = disasterTable[kind];
    state.disasters = [{
      id: 90,
      kind,
      x: at.x,
      z: at.z,
      radius: spec.radius,
      remaining: spec.duration,
      intensity: spec.intensity,
      pulse: 100,
      kills: 0,
    }];
    state.disasterTimer = 500;
    state.nextDisasterId = 91;
    return state;
  }

  it('lets rain smother a wildfire and spare the houses', () => {
    const origin = playing();
    const house = origin.structures.find((s) => s.kind === 'building');
    const dry = cloneState(origin);
    const wet = cloneState(origin);
    plant(dry, 'wildfire', house);
    plant(wet, 'wildfire', house);
    wet.rainTime = 20;
    const burned = steps(dry, 360);
    const quenched = steps(wet, 360);
    assert.equal(quenched.state.disasters.some((d) => d.kind === 'wildfire'), false);
    assert.ok(burned.state.disasters.some((d) => d.kind === 'wildfire'));
    const dryHouse = burned.state.structures.find((s) => s.id === house.id);
    const wetHouse = quenched.state.structures.find((s) => s.id === house.id);
    assert.ok(wetHouse.integrity > dryHouse.integrity);
    assert.ok(quenched.events.some((ev) => ev.type === 'chronicle' && /Rain smothers/.test(ev.text)));
    assert.equal(quenched.state.citizens.length, origin.citizens.length);
  });

  it('shakes the ground and scars buildings in a quake', () => {
    const state = playing();
    const house = state.structures.find((s) => s.kind === 'building');
    plant(state, 'quake', house);
    const before = house.integrity;
    const stepped = steps(state, 120);
    const after = stepped.state.structures.find((s) => s.id === house.id);
    assert.ok(after.integrity < before);
    const again = playing();
    const spot = again.structures.find((s) => s.kind === 'building');
    const mid = steps(plant(again, 'quake', spot), 30);
    assert.ok(mid.state.quakeShake > 0.2);
  });

  it('lets Bless and New Life lift a blight and mend the ground', () => {
    const state = playing();
    const field = state.structures.find((s) => s.kind === 'field' && Math.hypot(s.x, s.z) < 70);
    assert.ok(field);
    plant(state, 'blight', field);
    const sick = steps(cloneState(state), 180);
    const sickField = sick.state.structures.find((s) => s.id === field.id);
    assert.ok(sickField.integrity < 1);
    assert.ok(sick.state.disasters.some((d) => d.kind === 'blight'));
    const blessed = steps(cloneState(state), 180, [{ type: 'cast', power: 'bless', x: field.x, z: field.z }]);
    assert.equal(blessed.state.disasters.some((d) => d.kind === 'blight'), false);
    const blessedField = blessed.state.structures.find((s) => s.id === field.id);
    assert.ok(blessedField.integrity > sickField.integrity);
    assert.ok(blessed.events.some((ev) => ev.type === 'chronicle' && /blight/.test(ev.text)));
    const revived = steps(cloneState(state), 30, [{ type: 'cast', power: 'new_life', x: field.x, z: field.z }]);
    assert.equal(revived.state.disasters.some((d) => d.kind === 'blight'), false);
  });

  it('lets Calm break a war and a clash', () => {
    const state = playing();
    const a = state.civs.find((c) => c.id === 'reedmark');
    const b = state.civs.find((c) => c.id === 'goldhollow');
    const rel = relationBetween(state, a.id, b.id);
    rel.stance = 'war';
    rel.score = -40;
    rel.warLeft = 50;
    state.elapsed = 400;
    state.squads = [
      { id: 1, fromId: a.id, toId: b.id, kind: 'war', x: 5, z: 7, tx: 20, tz: 4, members: 4, clashWait: 8 },
    ];
    state.nextSquadId = 2;
    const stepped = stepSim(state, [{ type: 'cast', power: 'calm', x: 5, z: 7 }], FIXED_DT);
    const next = relationBetween(stepped.state, a.id, b.id);
    assert.notEqual(next.stance, 'war');
    assert.equal(stepped.state.squads.some((s) => s.id === 1), false);
    assert.ok(stepped.events.some((ev) => ev.type === 'chronicle' && /calm/i.test(ev.text)));
  });

  it('lets wrath and tools disrupt a marching squad', () => {
    const meteor = playing();
    meteor.elapsed = 20;
    meteor.squads = [
      { id: 3, fromId: 'stormreach', toId: 'reedmark', kind: 'raid', x: 30, z: -12, tx: -40, tz: -30, members: 3, clashWait: 0 },
    ];
    meteor.nextSquadId = 4;
    let hit = stepSim(meteor, [{ type: 'cast', power: 'meteor', x: 30, z: -12 }], FIXED_DT);
    hit = steps(hit.state, 40);
    assert.equal(hit.state.squads.some((s) => s.id === 3), false);

    const bolt = playing();
    bolt.squads = [
      { id: 5, fromId: 'ashen-court', toId: 'mossveil', kind: 'raid', x: 12, z: 6, tx: -30, tz: 40, members: 4, clashWait: 2 },
    ];
    bolt.nextSquadId = 6;
    const struck = stepSim(bolt, [{ type: 'cast', power: 'lightning', x: 12, z: 6 }], FIXED_DT);
    const left = struck.state.squads.find((s) => s.id === 5);
    assert.ok(left);
    assert.ok(left.members < 4);

    const shaken = playing();
    shaken.squads = [
      { id: 7, fromId: 'reedmark', toId: 'goldhollow', kind: 'war', x: 16, z: 8, tx: 40, tz: 20, members: 4, clashWait: 4 },
    ];
    shaken.nextSquadId = 8;
    const heaved = stepSim(shaken, [{ type: 'cast', power: 'quake', x: 10, z: 8 }], FIXED_DT);
    const moved = heaved.state.squads.find((s) => s.id === 7);
    assert.ok(moved);
    assert.ok(Math.hypot(moved.x - 16, moved.z - 8) > 0.4);

    const pulled = playing();
    pulled.squads = [
      { id: 9, fromId: 'mossveil', toId: 'reedmark', kind: 'skirmish', x: 14, z: 7, tx: -20, tz: 10, members: 2, clashWait: 3 },
    ];
    pulled.nextSquadId = 10;
    const before = Math.hypot(14 - 6, 7 - 7);
    const yanked = stepSim(pulled, [{ type: 'cast', power: 'magnet', x: 6, z: 7 }], FIXED_DT);
    const squad = yanked.state.squads.find((s) => s.id === 9);
    assert.ok(squad);
    assert.ok(Math.hypot(squad.x - 6, squad.z - 7) < before);
  });
});

describe('world-health bands', () => {
  it('holds population, stock, and war bands across three in-game days', { timeout: 180000 }, () => {
    const run = (seed) => {
      let state = playing(seed);
      let sawWar = false;
      let sawDisaster = false;
      let sawRaid = false;
      let sawVoyage = false;
      for (let i = 0; i < 3 * DAY; i++) {
        const stepped = stepSim(state, [], FIXED_DT);
        state = stepped.state;
        if (state.relations.some((rel) => rel.stance === 'war')) sawWar = true;
        if (state.disasters.length) sawDisaster = true;
        if (state.relations.some((rel) => rel.raids > 0)) sawRaid = true;
        if ((state.tradeVoyages || 0) > 0) sawVoyage = true;
        if (i % 300 === 0 || i === 3 * DAY - 1) {
          const violations = bandViolations(state);
          assert.deepEqual(violations, [], `seed ${seed} step ${i}: ${violations.join(', ')}`);
        }
      }
      return { state, sawWar, sawDisaster, sawRaid, sawVoyage };
    };
    const first = run(7);
    const again = run(7);
    assert.equal(slice(first.state), slice(again.state));
    assert.equal(first.sawWar, true);
    assert.equal(first.sawDisaster, true);
    assert.equal(first.sawRaid || first.sawVoyage, true);
    assert.ok(first.state.citizens.filter((c) => c.skyIsle < 0).length >= CIV_RULES.health.populationFloor);
    const other = run(11);
    assert.equal(other.sawDisaster, true);
    assert.equal(other.sawRaid || other.sawVoyage, true);
    assert.equal(other.sawWar, true);
    assert.notEqual(slice(first.state), slice(other.state));
  });
});
