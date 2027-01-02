import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIXED_DT, POWER_LIST } from '../../sim/constants.js';
import { loadState, saveState, SAVE_FORMAT, SAVE_VERSION, validateSaveState } from '../../sim/save.js';
import { applyCommand } from '../../sim/commands.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';

/**
 * @param {import('../../sim/state.js').SimState} state
 * @param {number} steps
 * @param {readonly unknown[]} [first]
 */
function advance(state, steps, first = []) {
  let current = state;
  for (let i = 0; i < steps; i++) {
    current = stepSim(current, i === 0 ? first : [], FIXED_DT).state;
  }
  return current;
}

describe('JSON save and load', () => {
  it('writes a versioned envelope and reloads the same full state', () => {
    let state = applyCommand(createInitialState(7), { type: 'begin' }).state;
    state = advance(state, 180, [
      { type: 'cast', power: 'rain', x: 4, z: 4 },
      { type: 'arm', power: 'bless' },
    ]);
    const text = saveState(state);
    assert.equal(typeof text, 'string');
    const envelope = JSON.parse(text);
    assert.equal(envelope.format, SAVE_FORMAT);
    assert.equal(envelope.version, SAVE_VERSION);
    assert.equal(Object.keys(envelope).sort().join(','), 'format,state,version');
    const loaded = loadState(text);
    assert.deepEqual(loaded, state);
    assert.equal(JSON.stringify(loaded), JSON.stringify(state));
    assert.notEqual(loaded, state);
    assert.notEqual(loaded.citizens[0], state.citizens[0]);
    assert.equal(validateSaveState(loaded), null);
  });

  it('resumes the same future after a reload, including a birth', () => {
    let state = applyCommand(createInitialState(7), { type: 'begin' }).state;
    state = advance(state, 90, [{ type: 'setBrush', size: 'L' }, { type: 'cast', power: 'bless', x: 5, z: 7 }]);
    state.eraIndex = 1;
    state.spawnTimer = 0;
    state = advance(state, 40);
    assert.ok(state.citizens.length > 18, 'expected a birth before the save');
    const saved = saveState(state);
    const before = loadState(saved);
    const next = [{ type: 'possess', citizenId: state.citizens[0].id }, { type: 'move', dx: 1, dy: -0.5 }];
    const fromOriginal = advance(state, 600, next);
    const fromLoaded = advance(before, 600, next);
    assert.equal(JSON.stringify(fromLoaded), JSON.stringify(fromOriginal));
    assert.equal(JSON.stringify(loadState(saveState(fromLoaded))), JSON.stringify(fromOriginal));
  });

  it('rejects bad saves and does not share data between loads', () => {
    const state = createInitialState(7);
    const text = saveState(state);
    assert.throws(() => loadState(123), /JSON string/);
    assert.throws(() => loadState('{'), /not valid JSON/);
    assert.throws(() => loadState('[]'), /no envelope/);
    assert.throws(() => loadState(JSON.stringify({ format: 'other', version: SAVE_VERSION, state })), /format/);
    assert.throws(() => loadState(JSON.stringify({ format: SAVE_FORMAT, version: SAVE_VERSION + 1, state })), /version/);
    assert.equal(SAVE_VERSION, 7);
    assert.throws(() => loadState(JSON.stringify({ format: SAVE_FORMAT, version: 0, state })), /unsupported save version 0/);
    assert.throws(() => loadState(JSON.stringify({ format: SAVE_FORMAT, version: '7', state })), /unsupported save version 7/);
    assert.throws(() => loadState(JSON.stringify({ format: SAVE_FORMAT, version: SAVE_VERSION + 1, state })), /unsupported save version 8/);
    assert.throws(() => loadState(JSON.stringify({ format: SAVE_FORMAT, version: SAVE_VERSION })), /state is invalid/);

    const broken = JSON.parse(text);
    delete broken.state.citizens;
    assert.throws(() => loadState(JSON.stringify(broken)), /citizens/);
    broken.state = JSON.parse(text).state;
    broken.state.elapsed = null;
    assert.throws(() => loadState(JSON.stringify(broken)), /elapsed/);
    broken.state = JSON.parse(text).state;
    broken.state.speed = 9;
    assert.throws(() => loadState(JSON.stringify(broken)), /speed/);
    assert.throws(() => saveState(broken.state), /speed/);

    broken.state = JSON.parse(text).state;
    broken.state.skyOpen = 'yes';
    assert.throws(() => loadState(JSON.stringify(broken)), /skyOpen must be a boolean/);
    broken.state = JSON.parse(text).state;
    broken.state.history = 'old';
    assert.throws(() => loadState(JSON.stringify(broken)), /history must be an array/);
    broken.state = JSON.parse(text).state;
    delete broken.state.skyVisitWave;
    assert.throws(() => loadState(JSON.stringify(broken)), /skyVisitWave/);
    broken.state = JSON.parse(text).state;
    delete broken.state.history;
    assert.throws(() => loadState(JSON.stringify(broken)), /history must be an array/);
    broken.state = JSON.parse(text).state;
    broken.state.nextHistorySeq = null;
    assert.throws(() => loadState(JSON.stringify(broken)), /nextHistorySeq must be a finite number/);
    broken.state = JSON.parse(text).state;
    delete broken.state.nextHistorySeq;
    assert.throws(() => loadState(JSON.stringify(broken)), /nextHistorySeq must be a finite number/);
    assert.throws(() => saveState(broken.state), /nextHistorySeq must be a finite number/);
    broken.state = JSON.parse(text).state;
    delete broken.state.institutions;
    assert.throws(() => loadState(JSON.stringify(broken)), /institutions must be an array/);
    broken.state = JSON.parse(text).state;
    broken.state.institutions = {};
    assert.throws(() => loadState(JSON.stringify(broken)), /institutions must be an array/);
    for (const key of ['tasks', 'canals', 'mines', 'plantedForests', 'clearedLand', 'wells', 'farms', 'docks', 'temples', 'walls', 'terrainEdits']) {
      broken.state = JSON.parse(text).state;
      delete broken.state[key];
      assert.throws(() => loadState(JSON.stringify(broken)), new RegExp(key + ' must be an array'));
    }
    broken.state = JSON.parse(text).state;
    delete broken.state.nextTaskId;
    assert.throws(() => loadState(JSON.stringify(broken)), /nextTaskId must be a finite number/);
    broken.state = JSON.parse(text).state;
    delete broken.state.tech;
    assert.throws(() => loadState(JSON.stringify(broken)), /tech must be an object/);
    broken.state = JSON.parse(text).state;
    broken.state.tech.ideas = null;
    assert.throws(() => loadState(JSON.stringify(broken)), /tech\.ideas must be a finite number/);
    broken.state = JSON.parse(text).state;
    broken.state.tech.wonders = 'wonders';
    assert.throws(() => loadState(JSON.stringify(broken)), /tech\.wonders must be an array/);
    assert.throws(() => saveState(broken.state), /tech\.wonders must be an array/);

    const first = loadState(text);
    first.food = 1;
    first.citizens[0].x = 0;
    assert.equal(loadState(text).food, 68);
    assert.notEqual(loadState(text).citizens[0].x, 0);
  });

  it('migrates version 1 to 6 saves to the current shape', () => {
    let state = applyCommand(createInitialState(7), { type: 'begin' }).state;
    state = advance(state, 120);
    for (let version = 1; version <= 6; version++) {
      const old = JSON.parse(JSON.stringify(state));
      if (version < 7) {
        delete old.weather;
        delete old.wildlife;
        delete old.nextWildlifeId;
        delete old.wildlifeRng;
      }
      if (version < 6) delete old.skyVisitWave;
      if (version < 5) delete old.terrainEdits;
      if (version < 4) for (const key of ['plantedForests', 'clearedLand', 'wells', 'farms', 'docks', 'temples', 'walls']) delete old[key];
      if (version < 3) {
        delete old.tasks;
        delete old.nextTaskId;
        delete old.canals;
        delete old.mines;
      }
      if (version < 2) {
        delete old.tech;
        delete old.history;
        delete old.nextHistorySeq;
        delete old.institutions;
        delete old.starveTimer;
        old.skyShrines = [false, false, false, false];
        old.skyShrineCount = 0;
        old.pilgrimDone = false;
        old.cooldowns = { bless: 0, harvest: 0, meteor: 0, rain: 0 };
        for (const c of old.citizens) {
          delete c.traits;
          delete c.needs;
          delete c.family;
          delete c.memory;
        }
      }
      const text = JSON.stringify({ format: SAVE_FORMAT, version, state: old });
      const loaded = loadState(text);
      assert.equal(validateSaveState(loaded), null, 'version ' + version + ' validates');
      assert.equal(loaded.skyVisitWave, 0);
      assert.deepEqual(loaded.weather, { kind: '', time: 0 });
      assert.deepEqual(loaded.wildlife, []);
      assert.equal(loaded.nextWildlifeId, 1);
      assert.ok(Number.isFinite(loaded.wildlifeRng));
      assert.deepEqual(loaded.terrainEdits, []);
      for (const key of ['tasks', 'canals', 'mines', 'plantedForests', 'clearedLand', 'wells', 'farms', 'docks', 'temples', 'walls']) {
        assert.deepEqual(loaded[key], [], 'version ' + version + ' ' + key);
      }
      assert.equal('skyShrines' in loaded, false);
      assert.equal('skyShrineCount' in loaded, false);
      assert.equal('pilgrimDone' in loaded, false);
      assert.equal(loaded.tech.ideas, 0);
      assert.ok(Array.isArray(loaded.tech.wonders));
      assert.equal(loaded.nextTaskId, 1);
      assert.ok(Array.isArray(loaded.history));
      assert.ok(Array.isArray(loaded.institutions));
      for (const name of POWER_LIST) assert.equal(loaded.cooldowns[name], 0, 'version ' + version + ' cooldown ' + name);
      for (const c of loaded.citizens) {
        assert.ok(Array.isArray(c.traits), 'version ' + version + ' traits');
        assert.ok(c.needs && Array.isArray(c.family.childIds), 'version ' + version + ' persona');
      }
      assert.equal(JSON.parse(saveState(loaded)).version, SAVE_VERSION);
      const next = stepSim(loaded, [], FIXED_DT).state;
      assert.equal(next.eraIndex, loaded.eraIndex);
      assert.ok(Number.isFinite(next.food));
      assert.equal(loadState(saveState(next)).citizens.length, next.citizens.length);
    }
    const broken = JSON.parse(JSON.stringify({ format: SAVE_FORMAT, version: 1, state }));
    delete broken.state.citizens;
    assert.throws(() => loadState(JSON.stringify(broken)), /citizens must be an array/);
    const badState = { format: SAVE_FORMAT, version: 2, state: null };
    assert.throws(() => loadState(JSON.stringify(badState)), /state is invalid/);
  });
});
