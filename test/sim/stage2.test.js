import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ERAS, FIXED_DT, POWERS } from '../../sim/constants.js';
import { applyCommand } from '../../sim/commands.js';
import { findCitizen } from '../../sim/citizens.js';
import { placeAtPad, placeAtSkyport, placeNear } from '../../sim/place.js';
import { gainProgress, harvestFields, powerRadius } from '../../sim/powers.js';
import { PLAZA } from '../../sim/terrain.js';
import { createRng, mulberry32, rngNext } from '../../sim/rng.js';
import { ALTAR } from '../../sim/layout.js';
import { ISLAND_DEFS } from '../../sim/sky.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import { radiusAt } from '../../sim/terrain.js';

/**
 * @param {import('../../sim/state.js').SimState} state
 * @param {readonly unknown[]} commands
 * @param {number} steps
 */
function run(state, commands, steps) {
  let current = state;
  /** @type {object[]} */
  const events = [];
  for (let i = 0; i < steps; i++) {
    const stepped = stepSim(current, i === 0 ? commands : [], FIXED_DT);
    current = stepped.state;
    events.push(...stepped.events);
  }
  return { state: current, events };
}

function playing() {
  return applyCommand(createInitialState(), { type: 'begin' }).state;
}

describe('citizens', () => {
  it('spawns the prototype roster and drifts mood while wandering', () => {
    const boot = createInitialState();
    assert.equal(boot.citizens.length, 18);
    assert.equal(boot.citizens[0].name, 'Neyra');
    assert.equal(boot.citizens[0].state, 'ai');
    assert.equal(boot.citizens[0].skyIsle, -1);
    assert.ok(boot.citizens.every((c) => c.age >= 16 && c.age <= 46));
    const before = boot.citizens[3].mood;
    const wandered = run(applyCommand(boot, { type: 'begin' }).state, [], 90).state;
    assert.notEqual(wandered.citizens[3].mood, before);
    assert.ok(wandered.citizens[3].mood >= 15 && wandered.citizens[3].mood <= 100);
  });

  it('does not birth at the Stone cap, and births once the age raises the cap', () => {
    const stone = run(playing(), [], 120);
    assert.equal(stone.events.some((ev) => ev.type === 'birth'), false);
    assert.equal(stone.state.citizens.length, 18);
    const grown = playing();
    grown.eraIndex = 1;
    grown.spawnTimer = 0;
    const born = stepSim(grown, [], FIXED_DT);
    const birth = born.events.find((ev) => ev.type === 'birth');
    assert.ok(birth);
    assert.equal(born.state.citizens.length, 19);
    assert.equal(birth.eraName, 'Neolithic');
    assert.equal(typeof birth.name, 'string');
    assert.equal(typeof birth.role, 'string');
  });

  it('possesses, walks, and releases a citizen', () => {
    let state = playing();
    const id = state.citizens[0].id;
    const possessed = applyCommand(state, { type: 'possess', citizenId: id });
    assert.equal(possessed.applied, true);
    assert.equal(possessed.state.mode, 'possess');
    assert.equal(findCitizen(possessed.state, id).state, 'player');
    const stayed = applyCommand(possessed.state, { type: 'move', dx: 0, dy: 0 });
    assert.equal(stayed.applied, false);
    const walked = run(possessed.state, [{ type: 'move', dx: 1, dy: 0 }], 20).state;
    const other = run(possessed.state, [{ type: 'move', dx: -1, dy: 0.25 }], 20).state;
    assert.notEqual(findCitizen(walked, id).x, findCitizen(possessed.state, id).x);
    assert.notEqual(JSON.stringify(walked), JSON.stringify(other));
    const released = applyCommand(walked, { type: 'release' });
    assert.equal(released.state.mode, 'watch');
    assert.equal(findCitizen(released.state, id).state, 'ai');
    assert.equal(released.state.possessedId, 0);
  });
});

describe('powers', () => {
  it('casts bless and harvest with the prototype costs and cooldowns', () => {
    let state = playing();
    const faith = state.faith;
    const food = state.food;
    const blessed = applyCommand(state, { type: 'cast', power: 'bless', x: 4, z: 4 });
    assert.equal(blessed.applied, true);
    assert.equal(blessed.state.cooldowns.bless, 4.2);
    assert.ok(blessed.state.faith >= faith + 8 - 0.01);
    assert.match(blessed.events.find((ev) => ev.type === 'chronicle').text, /golden blessing/);
    const blocked = applyCommand(blessed.state, { type: 'cast', power: 'bless', x: 4, z: 4 });
    assert.equal(blocked.applied, false);
    assert.match(blocked.events[0].text, /gathering strength/);
    // Harvest reads the field records. Empty ground fails with no food change.
    const empty = applyCommand(state, { type: 'cast', power: 'harvest', x: PLAZA.x, z: PLAZA.z });
    assert.equal(empty.applied, false);
    assert.equal(empty.state.food, food);
    assert.equal(empty.state.cooldowns.harvest, 0);
    assert.match(empty.events[0].text, /No fields are in reach/);
    const field = state.structures.find((s) => s.kind === 'field' && !s.collapsed);
    assert.ok(field);
    const reach = harvestFields(state, field.x, field.z, powerRadius('harvest', state.brush));
    assert.ok(reach.length >= 1);
    const expectedYield = Math.min(POWERS.harvest.maxFields, reach.length) * POWERS.harvest.yieldPerField;
    const harvested = applyCommand(state, { type: 'cast', power: 'harvest', x: field.x, z: field.z });
    assert.equal(harvested.applied, true);
    assert.equal(harvested.state.food, Math.min(120, food + expectedYield));
    assert.equal(harvested.state.cooldowns.harvest, 5.5);
    assert.ok(harvested.state.faith >= faith + POWERS.harvest.faithGain - 0.01);
    const edge = applyCommand(state, { type: 'cast', power: 'rain', x: 500, z: 0 });
    assert.equal(edge.applied, false);
    assert.match(edge.events[0].text, /beyond the isle/);
  });

  it('keeps rain on the sim timer and feeds food and faith while it lasts', () => {
    const wetStart = playing();
    const cast = applyCommand(wetStart, { type: 'cast', power: 'rain', x: 2, z: 2 });
    assert.equal(cast.state.rainTime, 15);
    assert.equal(cast.state.cooldowns.rain, 9);
    const wet = run(cast.state, [], 30).state;
    const dry = run(playing(), [], 30).state;
    assert.ok(wet.rainTime < 15);
    assert.ok(wet.rainTime > 14);
    assert.equal(dry.rainTime, 0);
    assert.ok(wet.food > dry.food);
    assert.ok(wet.faith > dry.faith);
  });

  it('schedules a meteor and kills citizens inside the impact radius', () => {
    let state = playing();
    state.citizens = [state.citizens[0]];
    state.food = 0;
    const target = state.citizens[0];
    target.x = 3;
    target.z = 3;
    target.y = 1;
    target.state = 'player';
    state.possessedId = target.id;
    state.mode = 'possess';
    const cast = applyCommand(state, { type: 'cast', power: 'meteor', x: 3, z: 3 });
    assert.equal(cast.state.pendingMeteors.length, 1);
    assert.equal(cast.state.pendingMeteors[0].remaining, 0.58);
    assert.equal(cast.state.pendingMeteors[0].radius, 6.5);
    assert.equal(cast.state.meteorCasts, 1);
    assert.equal(cast.state.meteorImpacts, 0);
    let impacted = null;
    let current = cast.state;
    for (let i = 0; i < 40 && !impacted; i++) {
      const stepped = stepSim(current, [], FIXED_DT);
      current = stepped.state;
      impacted = stepped.events.find((ev) => ev.type === 'fx' && ev.kind === 'meteor-impact');
    }
    assert.ok(impacted);
    assert.equal(current.meteorImpacts, 1);
    assert.equal(current.pendingMeteors.length, 0);
    assert.equal(findCitizen(current, target.id), null);
    assert.equal(impacted.radius, 6.5);
    const ticked = stepSim(cast.state, [], FIXED_DT).state;
    assert.equal(ticked.pendingMeteors[0].remaining, 0.58 - FIXED_DT);
  });
});

describe('spirit blooms and sky', () => {
  it('gathers until the carry cap, offers at the altar, and respawns from the seeded generator', () => {
    let state = playing();
    const id = state.citizens[0].id;
    state = applyCommand(state, { type: 'possess', citizenId: id }).state;
    const bloom = state.blooms.find((b) => b.active);
    state = placeNear(state, id, bloom.x, bloom.z, 1.6);
    const gathered = applyCommand(state, { type: 'interact' });
    assert.equal(gathered.applied, true);
    assert.equal(gathered.state.carried, 1);
    assert.equal(gathered.state.blooms[bloom.id].active, false);
    const again = playing();
    let second = applyCommand(again, { type: 'possess', citizenId: again.citizens[0].id }).state;
    const bloom2 = second.blooms.find((b) => b.active);
    second = placeNear(second, second.possessedId, bloom2.x, bloom2.z, 1.6);
    const gathered2 = applyCommand(second, { type: 'interact' });
    assert.equal(gathered2.state.blooms[bloom2.id].timer, gathered.state.blooms[bloom.id].timer);

    let capped = JSON.parse(JSON.stringify(gathered.state));
    capped.carried = 12;
    const nextBloom = capped.blooms.find((b) => b.active);
    capped = placeNear(capped, id, nextBloom.x, nextBloom.z, 1.6);
    const atCap = applyCommand(capped, { type: 'interact' });
    assert.equal(atCap.state.carried, 12);
    assert.equal(atCap.state.blooms[nextBloom.id].active, false);

    let offering = gathered.state;
    offering = placeNear(offering, id, ALTAR.x, ALTAR.z, 2.7);
    const faith = offering.faith;
    const progress = offering.progress;
    const offered = applyCommand(offering, { type: 'interact' });
    assert.equal(offered.state.carried, 0);
    assert.ok(offered.state.faith > faith);
    assert.ok(offered.state.progress > progress);
    assert.match(offered.events.find((ev) => ev.type === 'chronicle').text, /offers a spirit bloom/);
    const waiting = JSON.parse(JSON.stringify(gathered.state));
    waiting.blooms[bloom.id].timer = FIXED_DT;
    const respawned = stepSim(waiting, [], FIXED_DT);
    assert.equal(respawned.state.blooms[bloom.id].active, true);
  });

  it('opens the sky at Bronze, travels the skyway, and rides the pad cycle between far isles', () => {
    const state = playing();
    /** @type {object[]} */
    const events = [];
    gainProgress(state, ERAS[0].need + ERAS[1].need, events);
    assert.equal(state.eraIndex, 2);
    assert.equal(state.skyOpen, true);
    assert.equal(events.some((ev) => ev.type === 'era' && ev.name === 'Bronze' && ev.openedSky), true);
    gainProgress(state, ERAS[2].need + ERAS[3].need + ERAS[4].need, events);
    assert.equal(state.eraIndex, 5);
    const rim = Math.max(...Array.from({ length: 180 }, (_, i) => radiusAt((i / 180) * Math.PI * 2)));
    for (const def of ISLAND_DEFS) {
      const gap = Math.hypot(def.x, def.z) - def.r - rim;
      assert.ok(gap >= 100, def.name + ' sits only ' + gap.toFixed(1) + ' from the main-isle rim');
    }
    assert.equal('skyShrines' in state, false);
    const id = state.citizens.find((c) => c.skyIsle < 0).id;
    let walker = applyCommand(state, { type: 'possess', citizenId: id }).state;
    const port = placeAtSkyport(walker, id);
    walker = port.state;
    assert.ok(port.dist <= 5.2);
    const arrived = applyCommand(walker, { type: 'interact' });
    assert.equal(arrived.applied, true);
    assert.equal(findCitizen(arrived.state, id).skyIsle, 0);
    assert.ok(arrived.events.some((ev) => ev.type === 'chronicle' && /Verdant Reach/.test(ev.text) && /skyway pad/.test(ev.text)));
    walker = arrived.state;
    for (let i = 0; i < 3; i++) {
      const placed = placeAtPad(walker, id, i);
      assert.equal(placed.error, undefined);
      assert.ok(placed.dist <= 4.2);
      walker = placed.state;
      const stepped = applyCommand(walker, { type: 'interact' });
      assert.equal(stepped.applied, true);
      walker = stepped.state;
      assert.equal(findCitizen(walker, id).skyIsle, i + 1);
    }
    const last = placeAtPad(walker, id, 3);
    walker = last.state;
    const wrapped = applyCommand(walker, { type: 'interact' });
    walker = wrapped.state;
    assert.equal(findCitizen(walker, id).skyIsle, 0, 'the pad cycle wraps to the first open isle');
    assert.equal('pilgrimDone' in walker, false);
  });
});

describe('long-run determinism', () => {
  it('repeats a multi-hundred-step run and resumes after a JSON round-trip', () => {
    const commands = [
      { type: 'begin' },
      { type: 'possess', citizenId: 1 },
      { type: 'move', dx: 0.4, dy: -0.2 },
      { type: 'cast', power: 'bless', x: 5, z: 6 },
    ];
    const a = run(createInitialState(7), commands, 360).state;
    const b = run(createInitialState(7), commands, 360).state;
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    const restored = JSON.parse(JSON.stringify(a));
    const fromLive = stepSim(a, [{ type: 'move', dx: 1, dy: 0 }], FIXED_DT).state;
    const fromRestored = stepSim(restored, [{ type: 'move', dx: 1, dy: 0 }], FIXED_DT).state;
    assert.equal(JSON.stringify(fromLive), JSON.stringify(fromRestored));
    const other = run(createInitialState(8), commands, 40).state;
    assert.notEqual(JSON.stringify(a), JSON.stringify(other));
  });

  it('resumes the citizen generator from the same integer mulberry32 closes over', () => {
    const wrapped = mulberry32(7);
    const rng = createRng(7);
    const serial = [];
    const direct = [];
    for (let i = 0; i < 6; i++) {
      direct.push(wrapped());
      serial.push(rngNext(rng));
    }
    const resumed = createRng(rng.s);
    assert.deepEqual(serial, direct);
    assert.equal(rngNext(resumed), wrapped());
  });
});
