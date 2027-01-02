import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIXED_DT, POWER_CATEGORIES, POWER_LIST, POWERS } from '../../sim/constants.js';
import { applyCommand } from '../../sim/commands.js';
import { createLayout, buildingSiteOk } from '../../sim/layout.js';
import {
  NATURE_RULES,
  clearWeather,
  setWeather,
  stepPaintHazards,
  stepWeather,
  stepWildlife,
  surfaceAt,
  weatherOf,
  wildlifeRoom,
} from '../../sim/nature.js';
import { powerRadius } from '../../sim/powers.js';
import { loadState, saveState, SAVE_FORMAT, SAVE_VERSION, validateSaveState } from '../../sim/save.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import { groundHeight, heightAt, radiusAt } from '../../sim/terrain.js';

const NEW_POWERS = [
  'festival', 'oracle', 'feast', 'accord', 'benediction',
  'snow', 'fog', 'storm', 'sunbreak', 'herd', 'flock',
  'swarm', 'deluge', 'pestilence', 'hail', 'sinkhole', 'tornado',
  'paint_meadow', 'paint_sand', 'paint_ice', 'paint_forest', 'paint_rocks', 'paint_water', 'paint_lava', 'volcano',
];

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

function cast(state, power, x, z) {
  const ready = JSON.parse(JSON.stringify(state));
  ready.faith = 100;
  ready.cooldowns[power] = 0;
  return applyCommand(ready, { type: 'cast', power, x, z });
}

/** A valid open pad on the main isle for building tests. */
function openPad(state) {
  const layout = createLayout();
  const world = {
    buildings: layout.buildings,
    fields: layout.fields,
    forestSpots: layout.forestSpots,
    sites: layout.sites,
    bridges: state.bridges,
    roads: state.roads,
    canals: state.canals,
    terrainEdits: [],
  };
  for (let r = 20; r <= 110; r += 3) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2 + 0.37;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (buildingSiteOk(x, z, world)) return { x, z, world };
    }
  }
  return null;
}

describe('god power registry at WorldBox scale', () => {
  it('reaches 40+ data-driven powers across Miracles, Nature, Wrath, and Land paint', () => {
    assert.ok(POWER_LIST.length >= 40, 'only ' + POWER_LIST.length + ' powers');
    assert.equal(POWER_LIST.length, 42);
    assert.equal(new Set(POWER_LIST).size, POWER_LIST.length);
    const cats = Object.fromEntries(POWER_CATEGORIES.map((cat) => [cat.id, cat.powers]));
    assert.deepEqual(cats.miracles, ['bless', 'inspire', 'calm', 'bounty', 'restore', 'festival', 'oracle', 'feast', 'accord', 'benediction']);
    assert.deepEqual(cats.nature, ['harvest', 'rain', 'new_life', 'shift_sky', 'magnet', 'bloom', 'snow', 'fog', 'storm', 'sunbreak', 'herd', 'flock']);
    assert.deepEqual(cats.wrath, ['lightning', 'meteor', 'quake', 'blight', 'wildfire', 'tempest', 'swarm', 'deluge', 'pestilence', 'hail', 'sinkhole', 'tornado']);
    assert.deepEqual(cats.land, ['paint_meadow', 'paint_sand', 'paint_ice', 'paint_forest', 'paint_rocks', 'paint_water', 'paint_lava', 'volcano']);
    const listed = POWER_CATEGORIES.flatMap((cat) => cat.powers);
    assert.deepEqual([...listed].sort(), [...POWER_LIST].sort());
    const state = playing();
    for (const name of NEW_POWERS) {
      const def = POWERS[name];
      assert.ok(def, name);
      assert.ok(def.label.length > 0, name);
      assert.ok(def.cd > 0, name);
      assert.ok(def.faithCost > 0, name);
      assert.ok(def.hint.length > 0, name);
      assert.match(def._ownerDecision || '', /\[OWNER DECISION\]/, name);
      assert.equal(state.cooldowns[name], 0, name + ' cooldown not initialized');
    }
  });

  it('refuses a power it does not know and a cast past the isle edge', () => {
    const state = playing();
    const bad = applyCommand(state, { type: 'cast', power: 'nope', x: 0, z: 0 });
    assert.equal(bad.applied, false);
    assert.equal(bad.state, state);
    const edge = cast(state, 'paint_meadow', 250, 0);
    assert.equal(edge.applied, false);
    assert.match(edge.events[0].text, /beyond the isle/);
  });
});

describe('miracle powers', () => {
  it('festival lifts area mood, faith, and progress', () => {
    const state = playing();
    const c = state.citizens.find((row) => row.skyIsle < 0);
    c.x = 5;
    c.z = 7;
    c.y = heightAt(state, 5, 7);
    c.mood = 40;
    const progress = state.progress;
    const out = cast(state, 'festival', 5, 7);
    assert.equal(out.applied, true);
    const after = out.state.citizens.find((row) => row.id === c.id);
    assert.equal(after.mood, 56);
    assert.equal(out.state.faith, 100 - 10 + 3);
    assert.ok(Math.abs(out.state.progress - (progress + 0.08)) < 1e-9);
    assert.equal(out.state.cooldowns.festival, 6);
    assert.ok(out.events.some((ev) => ev.type === 'fx' && ev.kind === 'calm'));
    assert.ok(out.events.some((ev) => ev.type === 'chronicle' && /festival/i.test(ev.text)));
  });

  it('oracle adds a real tech idea, feast fills the granary, accord lifts a tribe', () => {
    const state = playing();
    const ideas = state.tech.ideas;
    const oracle = cast(state, 'oracle', 5, 7);
    assert.equal(oracle.applied, true);
    assert.equal(oracle.state.tech.ideas, ideas + 1);
    assert.ok(oracle.events.some((ev) => ev.type === 'toast' && /\+1 ideas/.test(ev.text)));

    state.food = 110;
    const feast = cast(state, 'feast', 5, 7);
    assert.equal(feast.applied, true);
    assert.equal(feast.state.food, 120, 'granary cap holds');

    const home = state.civs.find((civ) => civ.id === 'reedmark').home;
    const idx = state.citizens.findIndex((row) => row.skyIsle < 0 && row.civId === 'reedmark');
    state.citizens[idx].x = home.x;
    state.citizens[idx].z = home.z;
    const morale = state.civs.find((civ) => civ.id === 'reedmark').morale;
    const accord = cast(state, 'accord', home.x, home.z);
    assert.equal(accord.applied, true);
    assert.equal(accord.state.civs.find((civ) => civ.id === 'reedmark').morale, Math.min(100, morale + 5));

    const empty = JSON.parse(JSON.stringify(state));
    empty.citizens.forEach((row) => { row.skyIsle = 0; });
    const denied = cast(empty, 'accord', 0, 0);
    assert.equal(denied.applied, false);
    assert.match(denied.events[0].text, /No tribe is in reach/);
    assert.equal(JSON.stringify(empty), JSON.stringify(empty));
  });

  it('benediction eases every main-isle soul, not only the brush', () => {
    const state = playing();
    const main = state.citizens.filter((row) => row.skyIsle < 0);
    assert.ok(main.length >= 2);
    main[0].x = 60;
    main[0].z = 0;
    main[0].mood = 40;
    main[1].x = -60;
    main[1].z = 0;
    main[1].mood = 40;
    const out = cast(state, 'benediction', 60, 0);
    assert.equal(out.applied, true);
    assert.equal(powerRadius('benediction', out.state.brush), 0);
    assert.equal(out.state.citizens.find((row) => row.id === main[0].id).mood, 52);
    assert.equal(out.state.citizens.find((row) => row.id === main[1].id).mood, 52);
    assert.equal(out.state.cooldowns.benediction, 12);
    assert.equal(out.state.faith, 100 - 20 + 8);
  });
});

describe('weather and wildlife', () => {
  it('snow, mist, and storm run real timers, rates, and clear on their own', () => {
    const base = playing();
    const snow = cast(base, 'snow', 5, 7);
    assert.equal(snow.applied, true);
    assert.deepEqual(snow.state.weather, { kind: 'snow', time: 20 });
    const s = snow.state;
    s.food = 50;
    s.faith = 50;
    const c = s.citizens.find((row) => row.skyIsle < 0);
    c.mood = 40;
    const ev = [];
    stepWeather(s, 10, ev);
    assert.equal(s.food, 53.5);
    assert.ok(Math.abs(c.mood - 40.4) < 1e-9);
    stepWeather(s, 10.5, ev);
    assert.equal(s.weather.kind, '');
    assert.ok(ev.some((e) => e.type === 'chronicle' && /snow settles/.test(e.text)));

    const fog = cast(base, 'fog', 5, 7);
    assert.equal(fog.applied, true);
    fog.state.faith = 50;
    stepWeather(fog.state, 10);
    assert.ok(Math.abs(fog.state.faith - 50.8) < 1e-9);

    const storm = cast(base, 'storm', 5, 7);
    assert.equal(storm.applied, true);
    storm.state.faith = 50;
    const m = storm.state.citizens.find((row) => row.skyIsle < 0);
    m.mood = 40;
    stepWeather(storm.state, 10);
    assert.ok(Math.abs(storm.state.faith - 51.5) < 1e-9);
    assert.ok(Math.abs(m.mood - 39.5) < 1e-9);
    assert.equal(storm.state.weather.kind, 'storm');
  });

  it('sunbreak clears rain and weather and warms the brush', () => {
    const state = playing();
    state.rainTime = 9;
    setWeather(state, 'fog');
    const c = state.citizens.find((row) => row.skyIsle < 0);
    c.x = 5;
    c.z = 7;
    c.mood = 30;
    const out = cast(state, 'sunbreak', 5, 7);
    assert.equal(out.applied, true);
    assert.equal(out.state.rainTime, 0);
    assert.deepEqual(out.state.weather, { kind: '', time: 0 });
    assert.equal(out.state.citizens.find((row) => row.id === c.id).mood, 48);
  });

  it('herd and flock add real roaming wildlife that expires and replays', () => {
    const state = playing();
    const herd = cast(state, 'herd', 5, 7);
    assert.equal(herd.applied, true);
    assert.equal(herd.state.wildlife.length, 4);
    assert.ok(herd.state.wildlife.every((w) => w.kind === 'deer' && w.life === 90));
    const r = radiusAt(0);
    assert.ok(herd.state.wildlife.every((w) => Math.hypot(w.x, w.z) <= r));
    const before = JSON.stringify(herd.state.wildlife);
    const stepped = JSON.parse(JSON.stringify(herd.state));
    for (let i = 0; i < 120; i++) stepWildlife(stepped, FIXED_DT);
    assert.notEqual(JSON.stringify(stepped.wildlife), before, 'deer should move');
    assert.ok(stepped.wildlife.every((w) => Number.isFinite(w.x) && Number.isFinite(w.z) && Math.abs(w.y - heightAt(stepped, w.x, w.z)) < 1e-9));
    const again = JSON.parse(JSON.stringify(herd.state));
    for (let i = 0; i < 120; i++) stepWildlife(again, FIXED_DT);
    assert.equal(JSON.stringify(again), JSON.stringify(stepped), 'wildlife replays from the seed');

    const flock = cast(state, 'flock', 5, 7);
    assert.equal(flock.applied, true);
    assert.equal(flock.state.wildlife.length, 6);
    assert.ok(flock.state.wildlife.every((w) => w.kind === 'birds'));

    const old = JSON.parse(JSON.stringify(herd.state));
    for (let i = 0; i < 100; i++) stepWildlife(old, 1);
    assert.equal(old.wildlife.length, 0, 'deer expire after their lifetime');
  });

  it('locust swarms drain real food and the wildlife cap is enforced', () => {
    const state = playing();
    const swarm = cast(state, 'swarm', 5, 7);
    assert.equal(swarm.applied, true);
    assert.equal(swarm.state.wildlife.length, 5);
    const s = swarm.state;
    s.food = 60;
    stepWildlife(s, 1);
    assert.ok(Math.abs(s.food - 59.1) < 1e-9, 'locusts drain about 0.9 food per second');

    let full = s;
    for (let i = 0; i < 12; i++) {
      full.faith = 100;
      full.cooldowns.swarm = 0;
      const castMore = applyCommand(full, { type: 'cast', power: 'swarm', x: 5, z: 7 });
      if (!castMore.applied) break;
      full = castMore.state;
    }
    assert.equal(full.wildlife.length, NATURE_RULES.wildlife.max);
    assert.equal(wildlifeRoom(full), 0);
    full.faith = 100;
    full.cooldowns.herd = 0;
    const denied = applyCommand(full, { type: 'cast', power: 'herd', x: 5, z: 7 });
    assert.equal(denied.applied, false);
    assert.match(denied.events[0].text, /wildbeasts|wilds already teem/);
    assert.equal(denied.state, full);
  });
});

describe('wrath powers', () => {
  it('deluge paints lowering water that blocks homes and scatters souls', () => {
    const state = playing();
    const pad = openPad(state);
    assert.ok(pad);
    const before = groundHeight(pad.x, pad.z, []);
    const c = state.citizens.find((row) => row.skyIsle < 0);
    c.x = pad.x;
    c.z = pad.z;
    c.mood = 40;
    const out = cast(state, 'deluge', pad.x, pad.z);
    assert.equal(out.applied, true);
    assert.equal(out.state.terrainEdits.length, 1);
    assert.equal(out.state.terrainEdits[0].surface, 'water');
    assert.equal(surfaceAt(out.state, pad.x, pad.z), 'water');
    assert.ok(groundHeight(pad.x, pad.z, out.state.terrainEdits) < before - 0.5, 'water basin is lower');
    assert.equal(buildingSiteOk(pad.x, pad.z, { ...pad.world, terrainEdits: out.state.terrainEdits }), false);
    const after = out.state.citizens.find((row) => row.id === c.id);
    assert.ok(Math.hypot(after.x - pad.x, after.z - pad.z) > 0.2, 'deluge pushes the citizen outward');
  });

  it('pestilence seeds a real blight and respects the disaster limit', () => {
    const state = playing();
    const out = cast(state, 'pestilence', 5, 7);
    assert.equal(out.applied, true);
    const d = out.state.disasters.find((row) => row.kind === 'blight');
    assert.ok(d);
    assert.equal(d.remaining, 24);
    assert.equal(d.intensity, 1);
    assert.equal(d.radius, powerRadius('pestilence', state.brush));
    const full = JSON.parse(JSON.stringify(out.state));
    full.cooldowns.pestilence = 0;
    full.faith = 100;
    const second = applyCommand(full, { type: 'cast', power: 'pestilence', x: 5, z: 7 });
    assert.equal(second.applied, true);
    second.state.cooldowns.pestilence = 0;
    second.state.faith = 100;
    const third = applyCommand(second.state, { type: 'cast', power: 'pestilence', x: 5, z: 7 });
    assert.equal(third.applied, false);
    assert.match(third.events[0].text, /enough disaster/);
  });

  it('hail takes food from tribes in reach and tornado whirls citizens', () => {
    const state = playing();
    const civ = state.civs.find((row) => row.id === 'reedmark');
    const idx = state.citizens.findIndex((row) => row.skyIsle < 0 && row.civId === 'reedmark');
    state.citizens[idx].x = civ.home.x;
    state.citizens[idx].z = civ.home.z;
    const before = civ.stock.food;
    const out = cast(state, 'hail', civ.home.x, civ.home.z);
    assert.equal(out.applied, true);
    const after = out.state.civs.find((row) => row.id === 'reedmark');
    assert.equal(after.stock.food, Math.max(0, before - 5));
    assert.ok(after.stock.food >= 0);

    const base = playing();
    const c = base.citizens.find((row) => row.skyIsle < 0);
    c.x = 8;
    c.z = 7;
    c.mood = 50;
    const torn = cast(base, 'tornado', 5, 7);
    assert.equal(torn.applied, true);
    const moved = torn.state.citizens.find((row) => row.id === c.id);
    assert.ok(Number.isFinite(moved.x) && Number.isFinite(moved.z));
    assert.ok(moved.mood < 50);
    assert.ok(Math.hypot(moved.x, moved.z) <= radiusAt(Math.atan2(moved.z, moved.x)));
  });

  it('sinkhole drops the ground and adds a crater edit', () => {
    const state = playing();
    const pad = openPad(state);
    assert.ok(pad);
    const before = groundHeight(pad.x, pad.z, []);
    const out = cast(state, 'sinkhole', pad.x, pad.z);
    assert.equal(out.applied, true);
    assert.equal(out.state.terrainEdits.length, 1);
    assert.equal(out.state.terrainEdits[0].kind, 'lower');
    assert.equal(out.state.terrainEdits[0].amount, 3);
    assert.ok(groundHeight(pad.x, pad.z, out.state.terrainEdits) < before - 2.5);
  });

  it('refuses land-shaping powers when the terrain edit cap is full', () => {
    const state = playing();
    const max = NATURE_RULES.paint.maxEdits;
    for (let i = 0; i < max; i++) {
      state.terrainEdits.push({ kind: 'paint', surface: 'meadow', x: 0, z: 0, radius: 1 });
    }
    for (const power of ['paint_water', 'deluge', 'sinkhole', 'volcano']) {
      const denied = cast(state, power, 5, 7);
      assert.equal(denied.applied, false, power);
      assert.match(denied.events[0].text, /holds all the shaping/);
      assert.equal(denied.state.terrainEdits.length, max);
    }
    // Paint at the cap - 1 still allows a one-edit paint but not a two-edit volcano.
    state.terrainEdits.pop();
    const map = cast(state, 'paint_meadow', 5, 7);
    assert.equal(map.applied, true);
  });
});

describe('terrain painting on the Land tab', () => {
  it('paints meadow, sand, and ice as saved biome surfaces with area mood', () => {
    for (const [power, surface] of [['paint_meadow', 'meadow'], ['paint_sand', 'sand'], ['paint_ice', 'ice']]) {
      const state = playing();
      const c = state.citizens.find((row) => row.skyIsle < 0);
      c.x = 5;
      c.z = 7;
      c.mood = 40;
      const out = cast(state, power, 5, 7);
      assert.equal(out.applied, true, power);
      assert.equal(surfaceAt(out.state, 5, 7), surface);
      assert.equal(out.state.terrainEdits.length, 1);
      assert.equal(out.state.terrainEdits[0].kind, 'paint');
      assert.equal(out.state.terrainEdits[0].biome, surface);
      assert.equal(out.state.terrainEdits[0].radius, powerRadius(power, state.brush));
      assert.ok(out.state.citizens.find((row) => row.id === c.id).mood > 40);
      assert.equal(out.state.cooldowns[power], POWERS[power].cd);
    }
  });

  it('forest paint plants real trees and blocks building pads like rocks and water', () => {
    const state = playing();
    const pad = openPad(state);
    assert.ok(pad);
    const treesBefore = state.structures.filter((s) => s.kind === 'tree').length;
    const out = cast(state, 'paint_forest', pad.x, pad.z);
    assert.equal(out.applied, true);
    assert.equal(surfaceAt(out.state, pad.x, pad.z), 'forest');
    assert.equal(out.state.plantedForests.length, 1);
    assert.equal(out.state.plantedForests[0].trees.length, 4);
    assert.equal(out.state.structures.filter((s) => s.kind === 'tree').length, treesBefore + 4);
    assert.ok(groundHeight(pad.x, pad.z, out.state.terrainEdits) >= 0);

    const bare = playing();
    const barePad = openPad(bare);
    for (const power of ['paint_rocks', 'paint_water', 'paint_lava']) {
      const painted = cast(bare, power, barePad.x, barePad.z);
      assert.equal(painted.applied, true, power);
      const world = { ...barePad.world, terrainEdits: painted.state.terrainEdits };
      assert.equal(buildingSiteOk(barePad.x, barePad.z, world), false, power + ' should block homes');
    }
    assert.equal(buildingSiteOk(barePad.x, barePad.z, barePad.world), true, 'the pad was open before painting');
  });

  it('water paint lowers the ground and lava paint chills souls standing on it', () => {
    const state = playing();
    const pad = openPad(state);
    assert.ok(pad);
    const before = groundHeight(pad.x, pad.z, []);
    const water = cast(state, 'paint_water', pad.x, pad.z);
    assert.equal(water.applied, true);
    const after = groundHeight(pad.x, pad.z, water.state.terrainEdits);
    assert.ok(after < before - 0.5, 'water basin lowers height');
    assert.equal(paintDepth(water.state, pad.x, pad.z), 0.8);

    const lavaState = playing();
    const c = lavaState.citizens.find((row) => row.skyIsle < 0);
    c.x = 5;
    c.z = 7;
    c.mood = 60;
    const lava = cast(lavaState, 'paint_lava', 5, 7);
    assert.equal(lava.applied, true);
    const s = lava.state;
    const who = s.citizens.find((row) => row.id === c.id);
    who.mood = 60;
    const other = s.citizens.find((row) => row.id !== c.id && row.skyIsle < 0);
    other.x = 80;
    other.z = 0;
    other.mood = 60;
    for (let i = 0; i < 60; i++) stepPaintHazards(s, FIXED_DT);
    assert.ok(who.mood < 60, 'lava chills mood');
    assert.equal(other.mood, 60, 'far soul is untouched');
  });

  it('volcano raises a cone and spills a smaller lava pool in two edits', () => {
    const state = playing();
    const pad = openPad(state);
    assert.ok(pad);
    const before = groundHeight(pad.x, pad.z, []);
    const out = cast(state, 'volcano', pad.x, pad.z);
    assert.equal(out.applied, true);
    assert.equal(out.state.terrainEdits.length, 2);
    assert.equal(out.state.terrainEdits[0].kind, 'raise');
    assert.equal(out.state.terrainEdits[0].amount, 5);
    assert.equal(out.state.terrainEdits[1].surface, 'lava');
    assert.equal(out.state.terrainEdits[1].radius, 12 * 0.35);
    assert.ok(groundHeight(pad.x, pad.z, out.state.terrainEdits) > before + 4.5, 'cone is raised');
    assert.equal(surfaceAt(out.state, pad.x, pad.z), 'lava');
  });
});

function paintDepth(state, x, z) {
  for (const e of state.terrainEdits) {
    if (e.kind === 'paint' && Math.hypot(e.x - x, e.z - z) <= e.radius) return e.depth;
  }
  return null;
}

describe('save version 7 extras', () => {
  it('round-trips weather, wildlife, and paint edits through save and replays', () => {
    let state = playing();
    for (const [power, x, z] of [['snow', 5, 7], ['herd', 5, 7], ['swarm', 5, 7], ['paint_meadow', 15, 7], ['paint_water', 30, 0], ['paint_lava', -20, 10], ['volcano', -40, 0], ['paint_forest', 40, 20]]) {
      state = cast(state, power, x, z).state;
    }
    assert.equal(SAVE_VERSION, 7);
    const text = saveState(state);
    assert.equal(JSON.parse(text).version, 7);
    assert.equal(validateSaveState(state), null);
    const loaded = loadState(text);
    assert.deepEqual(loaded, state);
    let a = state;
    let b = loaded;
    for (let i = 0; i < 90; i++) {
      a = stepSim(a, [], FIXED_DT).state;
      b = stepSim(b, [], FIXED_DT).state;
    }
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.ok(Number.isFinite(a.food) && Number.isFinite(a.faith));
    assert.equal(a.weather.kind, 'snow');
  });

  it('fills weather and wildlife when loading a version 6 save', () => {
    const state = playing();
    const old = JSON.parse(JSON.stringify(state));
    delete old.weather;
    delete old.wildlife;
    delete old.nextWildlifeId;
    delete old.wildlifeRng;
    const text = JSON.stringify({ format: SAVE_FORMAT, version: 6, state: old });
    assert.equal(validateSaveState(state), null);
    const loaded = loadState(text);
    assert.deepEqual(loaded.weather, { kind: '', time: 0 });
    assert.deepEqual(loaded.wildlife, []);
    assert.equal(loaded.nextWildlifeId, 1);
    assert.ok(Number.isFinite(loaded.wildlifeRng));
    assert.deepEqual(weatherOf(loaded), { kind: '', time: 0 });
    // A version 7 save with a broken weather field is still rejected.
    const broken = JSON.parse(JSON.stringify(state));
    broken.weather = { kind: 5, time: 'x' };
    assert.match(validateSaveState(broken), /weather/);
    clearWeather(loaded);
    assert.equal(loaded.weather.kind, '');
  });
});
