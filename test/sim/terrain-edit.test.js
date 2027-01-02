import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIXED_DT, TASK_RULES } from '../../sim/constants.js';
import { applyCommand, validateCommand } from '../../sim/commands.js';
import { buildingSiteOk } from '../../sim/layout.js';
import { houseWorldOf } from '../../sim/growth.js';
import { loadState, saveState, validateSaveState } from '../../sim/save.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import { groundHeight, heightAt, slopeAt, slopeAtState } from '../../sim/terrain.js';
import { taskDef, taskFailText, taskFailure } from '../../sim/tasks.js';
import { PLAZA } from '../../sim/terrain.js';
import { RIVER_LINE } from '../../sim/river.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

function rich(state) {
  for (const civ of state.civs) civ.stock = { food: 60, wood: 60, stone: 60, wealth: 60 };
  return state;
}

/**
 * Run fixed steps until `until(state)` is true or the budget runs out.
 * @param {import('../../sim/state.js').SimState} state
 * @param {number} steps
 * @param {(state: any) => boolean} until
 */
function run(state, steps, until) {
  let current = state;
  let doneAt = -1;
  for (let i = 0; i < steps; i++) {
    current = stepSim(current, [], FIXED_DT).state;
    if (until(current)) {
      doneAt = i;
      break;
    }
  }
  return { state: current, doneAt };
}

function findSpot(state, kind, avoid = []) {
  for (let r = 20; r < 170; r += 3) {
    for (let a = 0; a < 48; a++) {
      const ang = (a / 48) * Math.PI * 2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (avoid.some((p) => Math.hypot(p.x - x, p.z - z) < 30)) continue;
      if (!taskFailure(state, kind, x, z)) return { x, z };
    }
  }
  return null;
}

describe('editable terrain height', () => {
  it('applies raise, lower, and flatten edits on top of the seeded height', () => {
    const x = 40;
    const z = -30;
    const base = groundHeight(x, z);
    assert.equal(groundHeight(x, z, []), base, 'empty edits must not change the seed height');

    const raise = { id: 1, kind: 'raise', x, z, radius: 10, inner: 4, amount: 5 };
    assert.ok(Math.abs(groundHeight(x, z, [raise]) - (base + 5)) < 1e-9, 'flat top adds the full raise');
    assert.ok(Math.abs(groundHeight(x + 10, z, [raise]) - groundHeight(x + 10, z)) < 1e-9, 'outside the radius nothing moves');
    const mid = groundHeight(x + 7, z, [raise]) - groundHeight(x + 7, z);
    assert.ok(mid > 0 && mid < 5, 'the slope eases between the flat top and the rim');

    const lower = { id: 2, kind: 'lower', x, z, radius: 10, inner: 4, amount: 4, floor: 0.5 };
    assert.ok(Math.abs(groundHeight(x, z, [lower]) - Math.max(0.5, base - 4)) < 1e-9, 'lower cuts down to the floor');
    const flat = { id: 3, kind: 'flatten', x, z, radius: 10, inner: 4, height: 6.25, blend: 1 };
    assert.ok(Math.abs(groundHeight(x, z, [flat]) - 6.25) < 1e-9, 'flatten levels the flat top to its height');
    assert.ok(Math.abs(groundHeight(x + 10, z, [flat]) - groundHeight(x + 10, z)) < 1e-9);

    const edited = { terrainEdits: [raise] };
    assert.equal(heightAt(edited, x, z), groundHeight(x, z, [raise]));
    assert.ok(slopeAtState(edited, x + 7, z) > slopeAt(x + 7, z), 'slope reads the edits');
  });

  it('accepts the three land tasks and gates their sites', () => {
    for (const kind of ['raise_hill', 'lower_land', 'flatten_land']) {
      assert.equal(validateCommand({ type: 'task', kind, x: 1, z: 2 }).ok, true);
      assert.equal(taskDef(kind).category, 'land');
      assert.match(taskDef(kind)._ownerDecision, /\[OWNER DECISION\]/);
    }
    const base = rich(playing());
    assert.equal(taskFailure(base, 'raise_hill', PLAZA.x, PLAZA.z), 'spot');
    const wet = RIVER_LINE[50];
    assert.equal(taskFailure(base, 'raise_hill', wet.x, wet.z), 'spot');
    assert.equal(taskFailure(base, 'raise_hill', 500, 0), 'edge');
    const refused = applyCommand(base, { type: 'task', kind: 'raise_hill', x: PLAZA.x, z: PLAZA.z });
    assert.equal(refused.applied, false);
    assert.equal(refused.state, base);
    assert.equal(refused.events[0].text, taskDef('raise_hill').blockedText);

    const open = findSpot(base, 'raise_hill');
    const full = { ...base, terrainEdits: new Array(TASK_RULES.maxTerrainEdits).fill({ x: 0, z: 0, radius: 1 }) };
    assert.equal(taskFailure(full, 'raise_hill', open.x, open.z), 'full');
    assert.match(taskFailText('full', 'raise_hill'), /god-shaped hills/);
  });

  it('raise hill finishes with a real saved terrain edit and lifts citizens on it', () => {
    const base = rich(playing());
    const spot = findSpot(base, 'raise_hill');
    assert.ok(spot, 'no legal raise_hill site');
    const before = groundHeight(spot.x, spot.z);
    const start = applyCommand(base, { type: 'task', kind: 'raise_hill', x: spot.x, z: spot.z });
    assert.equal(start.applied, true);
    assert.equal(start.state.terrainEdits.length, 0, 'the edit lands only when the work is done');
    const working = run(start.state, 3600, (s) => s.tasks[0].status === 'done');
    assert.ok(working.doneAt >= 0, 'the raise hill task never finished');
    const done = working.state;
    assert.equal(done.terrainEdits.length, 1);
    const edit = done.terrainEdits[0];
    const def = taskDef('raise_hill');
    assert.equal(edit.kind, 'raise');
    assert.equal(edit.x, spot.x);
    assert.equal(edit.z, spot.z);
    assert.equal(edit.radius, def.editRadius);
    assert.equal(edit.amount, def.raiseBy);
    assert.equal(done.tasks[0].result.terrainEditId, edit.id);
    assert.ok(Math.abs(heightAt(done, spot.x, spot.z) - (before + def.raiseBy)) < 1e-9, 'the finished hill raises the ground');
    for (const c of done.citizens) {
      if (c.skyIsle >= 0) continue;
      assert.ok(Math.abs(c.y - heightAt(done, c.x, c.z)) < 1e-6, 'citizen ' + c.id + ' is off the new ground');
    }
    assert.equal(taskFailure(done, 'raise_hill', spot.x, spot.z), 'spot', 'a finished edit blocks the same site again');
    assert.ok(slopeAtState(done, spot.x + (def.editRadius + def.editInner) / 2, spot.z) > slopeAt(spot.x + (def.editRadius + def.editInner) / 2, spot.z));

    const restored = loadState(saveState(done));
    assert.deepEqual(restored, done);
    assert.deepEqual(restored.terrainEdits, done.terrainEdits);
    assert.equal(validateSaveState(done), null);
    const next = stepSim(done, [], FIXED_DT).state;
    const nextLoaded = stepSim(restored, [], FIXED_DT).state;
    assert.equal(JSON.stringify(next), JSON.stringify(nextLoaded));
  });

  it('lower and flatten finish with real terrain edits', () => {
    let state = rich(playing());
    const lowSpot = findSpot(state, 'lower_land');
    assert.ok(lowSpot, 'no legal lower_land site');
    const lowBefore = groundHeight(lowSpot.x, lowSpot.z);
    state = run(applyCommand(state, { type: 'task', kind: 'lower_land', x: lowSpot.x, z: lowSpot.z }).state, 3600, (s) => s.tasks[0].status === 'done').state;
    assert.equal(state.terrainEdits.length, 1);
    const low = state.terrainEdits[0];
    const lowDef = taskDef('lower_land');
    assert.equal(low.kind, 'lower');
    assert.equal(low.amount, lowDef.lowerBy);
    assert.equal(low.floor, lowDef.floorHeight);
    assert.ok(heightAt(state, lowSpot.x, lowSpot.z) < lowBefore, 'lower must cut the ground down');
    assert.ok(heightAt(state, lowSpot.x, lowSpot.z) >= lowDef.floorHeight - 1e-9, 'lower must not cut below the floor');

    const flatSpot = findSpot(state, 'flatten_land', [lowSpot]);
    assert.ok(flatSpot, 'no legal flatten_land site');
    const flatBefore = heightAt(state, flatSpot.x, flatSpot.z);
    state = run(applyCommand(state, { type: 'task', kind: 'flatten_land', x: flatSpot.x, z: flatSpot.z }).state, 3600, (s) => s.terrainEdits.length === 2).state;
    assert.equal(state.terrainEdits.length, 2);
    const flat = state.terrainEdits[1];
    assert.equal(flat.kind, 'flatten');
    assert.ok(Math.abs(flat.height - flatBefore) < 1e-9, 'flatten levels to the tapped ground height');
    const flatDef = taskDef('flatten_land');
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const x = flatSpot.x + Math.cos(a) * flatDef.editInner * 0.8;
      const z = flatSpot.z + Math.sin(a) * flatDef.editInner * 0.8;
      assert.ok(Math.abs(heightAt(state, x, z) - flat.height) < 1e-6, 'the flat top is level');
    }
    const saved = loadState(saveState(state));
    assert.deepEqual(saved.terrainEdits, state.terrainEdits);
  });

  it('raised hills change the house pad slope test', () => {
    const base = rich(playing());
    const spot = findSpot(base, 'raise_hill');
    assert.ok(spot);
    const def = taskDef('raise_hill');
    const done = run(applyCommand(base, { type: 'task', kind: 'raise_hill', x: spot.x, z: spot.z }).state, 3600, (s) => s.tasks[0].status === 'done').state;
    const edge = { x: spot.x + (def.editInner + def.editRadius) / 2, z: spot.z };
    assert.ok(buildingSiteOk(edge.x, edge.z, houseWorldOf(done)) === false, 'the new hill slope blocks a house pad');
  });
});
