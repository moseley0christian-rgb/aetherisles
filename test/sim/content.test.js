import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import islandTable from '../../data/islands.json' with { type: 'json' };
import { createLayout } from '../../sim/layout.js';
import { ROLE_INFO, ROLE_SETS } from '../../sim/roles.js';
import { ISLAND_DEFS } from '../../sim/sky.js';
import { PLAZA } from '../../sim/terrain.js';
import districtTable from '../../data/districts.json' with { type: 'json' };

describe('JSON content tables', () => {
  it('gives every calling in every age a walk target and a sentence', () => {
    const missing = [];
    for (const set of ROLE_SETS) {
      for (const role of set) {
        const info = ROLE_INFO[role];
        if (!info || !info.spot || !info.go || !info.at || !info.tint) missing.push(role);
      }
    }
    assert.deepEqual(missing, []);
  });

  it('derives sky-isle pad and shrine locals from the radius', () => {
    assert.equal(ISLAND_DEFS.length, islandTable.length);
    for (let i = 0; i < ISLAND_DEFS.length; i++) {
      const def = ISLAND_DEFS[i];
      const row = islandTable[i];
      assert.equal(def.name, row.name);
      assert.ok(def.padLocal && Number.isFinite(def.padLocal.x) && Number.isFinite(def.padLocal.z), def.name);
      assert.ok(def.shrineLocal && Number.isFinite(def.shrineLocal.x) && Number.isFinite(def.shrineLocal.z), def.name);
      assert.deepEqual(def.padLocal, { x: def.r * 0.34, z: def.r * 0.30 });
      assert.deepEqual(def.shrineLocal, { x: -def.r * 0.34, z: def.r * 0.20 });
      assert.deepEqual(def.treeLocal, { x: def.r * 0.04, z: -def.r * 0.24 });
      assert.deepEqual(def.pondLocal, { x: -def.r * 0.02, z: def.r * 0.46 });
      assert.equal(def.accent, Number.parseInt(row.accent.slice(1), 16));
      assert.match(row.topA, /^#[0-9a-f]{6}$/);
      assert.match(row.topB, /^#[0-9a-f]{6}$/);
    }
  });

  it('keeps the plaza district on the plaza and the seeded layout counts', () => {
    assert.equal(districtTable[0].cx, PLAZA.x);
    assert.equal(districtTable[0].cz, PLAZA.z);
    const layout = createLayout();
    assert.equal(layout.buildings.length, 66);
    assert.equal(layout.fields.length, 14);
    assert.equal(layout.forestSpots.length, 44);
    assert.equal(layout.blooms.length, 14);
    assert.equal(layout.sites.length, 6);
  });
});
