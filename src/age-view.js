/**
 * Age landmarks. The view reads era and wonder records and draws them.
 * It does not write simulation state, and it draws no rule numbers.
 */
import * as THREE from 'three';
import { createLayout } from '../sim/layout.js';
import { distToRiver } from '../sim/river.js';
import { radiusAt } from '../sim/terrain.js';
import { cloneModel } from './art-kit.js';

const LAYOUT = createLayout();

const TAU = Math.PI * 2;

/**
 * @param {{ scene: THREE.Scene, groundHeight: (x: number, z: number) => number, art?: any }} opts
 */
export function createAgeView({ scene, groundHeight, art = null, trees = [] }) {
  const root = new THREE.Group();
  root.name = 'age-landmarks';
  scene.add(root);
  /** @type {Map<string, THREE.Object3D>} */
  const placed = new Map();
  const smoke = [];

  function model(name) {
    if (!art || !art.models || !art.models[name]) return null;
    return cloneModel(art.models[name], art.textures);
  }

  function put(key, name, x, z, yaw, scale) {
    let obj = placed.get(key);
    if (!obj) {
      obj = model(name);
      if (!obj) return null;
      obj.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
        if (child.name && child.name.startsWith('Smoke')) smoke.push(child);
        if (child.name && child.name.startsWith('Glow')) child.userData.glow = true;
      });
      root.add(obj);
      placed.set(key, obj);
    }
    const y = groundHeight(x, z);
    obj.position.set(x, y, z);
    obj.rotation.y = yaw;
    obj.scale.setScalar(scale);
    obj.visible = true;
    return obj;
  }

  function hideMissing(keep) {
    for (const [key, obj] of placed) {
      if (!keep.has(key)) obj.visible = false;
    }
  }

  function slot(home, angle, dist) {
    // Sit the landmark on the outer side of the tribe home. The plaza side is
    // packed with houses, and a roof there hides the mesh from the god camera.
    const dx = home.x - 5, dz = home.z - 7;
    const len = Math.hypot(dx, dz) || 1;
    const ox = dx / len;
    const oz = dz / len;
    const x = home.x + (ox * Math.cos(angle) - oz * Math.sin(angle)) * dist;
    const z = home.z + (ox * Math.sin(angle) + oz * Math.cos(angle)) * dist;
    return { x, z, yaw: Math.atan2(5 - x, 7 - z) };
  }

  function onIsle(x, z) {
    return Math.hypot(x, z) <= radiusAt(Math.atan2(z, x)) - 10;
  }

  function nearestGap(x, z, buildings, taken) {
    let gap = 99;
    for (const b of buildings) gap = Math.min(gap, Math.hypot(b.x - x, b.z - z));
    for (const s of trees) gap = Math.min(gap, Math.hypot(s.x - x, s.z - z));
    for (const s of taken) gap = Math.min(gap, Math.hypot(s.x - x, s.z - z));
    gap = Math.min(gap, distToRiver(x, z));
    return gap;
  }

  function blocked(x, z, buildings, taken) {
    if (!onIsle(x, z)) return true;
    if (distToRiver(x, z) < 6.2) return true;
    if (buildings.some((b) => Math.hypot(b.x - x, b.z - z) < 17.5)) return true;
    if (trees.some((s) => Math.hypot(s.x - x, s.z - z) < 16.5)) return true;
    if (taken.some((s) => Math.hypot(s.x - x, s.z - z) < 12.4)) return true;
    return false;
  }

  function openSlot(home, angle, dist, buildings, taken) {
    const preferred = slot(home, angle, dist);
    let best = preferred;
    let bestGap = nearestGap(preferred.x, preferred.z, buildings, taken);
    if (!blocked(preferred.x, preferred.z, buildings, taken)) {
      taken.push(preferred);
      return preferred;
    }
    // Stay beside this tribe. A long search walks into the forest rim.
    for (let ring = 0; ring <= 16; ring++) {
      for (let k = 0; k < 20; k++) {
        const cand = slot(home, angle + (k - 9.5) * 0.24, dist + ring * 1.15);
        if (Math.hypot(cand.x - home.x, cand.z - home.z) > 34) continue;
        const gap = nearestGap(cand.x, cand.z, buildings, taken);
        if (gap > bestGap && onIsle(cand.x, cand.z) && !blocked(cand.x, cand.z, buildings, taken)) {
          bestGap = gap;
          best = cand;
        }
        if (!blocked(cand.x, cand.z, buildings, taken)) {
          taken.push(cand);
          return cand;
        }
      }
    }
    // Prefer a clear plaza-side pad over a blocked fallback inside a house.
    if (blocked(best.x, best.z, buildings, taken)) {
      for (let ring = 0; ring <= 10; ring++) {
        const cand = slot(home, angle, 7 + ring * 1.2);
        if (!blocked(cand.x, cand.z, buildings, taken)) {
          taken.push(cand);
          return cand;
        }
      }
    }
    taken.push(best);
    return best;
  }

  function standingBuildings(state) {
    const era = state && Number.isFinite(state.eraIndex) ? state.eraIndex : 0;
    const list = LAYOUT.buildings.filter((b) => b.unlockEra <= era);
    for (const b of (state && state.grownBuildings) || []) list.push(b);
    return list;
  }

  /**
   * @param {any} state
   * @param {number} elapsed
   */
  function present(state, elapsed) {
    const era = state && Number.isFinite(state.eraIndex) ? state.eraIndex : 0;
    const civs = (state && state.civs) || [];
    const keep = new Set();
    const main = civs.filter((civ) => civ.location === 'main-island');
    const buildings = standingBuildings(state);
    const taken = [];

    if (era >= 4 && state.tech && Array.isArray(state.tech.wonders)) {
      for (const wonder of state.tech.wonders) {
        const civ = civs.find((row) => row.id === wonder.civId);
        if (!civ || civ.location !== 'main-island') continue;
        const at = openSlot(civ.home, 0, 12, buildings, taken);
        const key = 'wonder:' + wonder.key;
        if (put(key, 'wonder', at.x, at.z, at.yaw, 1.45)) keep.add(key);
      }
    }
    if (era >= 5) {
      main.forEach((civ, i) => {
        const castle = openSlot(civ.home, 0.42, 15, buildings, taken);
        const church = openSlot(civ.home, -0.42, 15, buildings, taken);
        const ck = 'castle:' + civ.id;
        const hk = 'cathedral:' + civ.id;
        if (put(ck, 'castle', castle.x, castle.z, castle.yaw, 1.7)) keep.add(ck);
        if (put(hk, 'cathedral', church.x, church.z, church.yaw, 1.45)) keep.add(hk);
        void i;
      });
    }
    if (era >= 6) {
      main.forEach((civ) => {
        const at = openSlot(civ.home, 0.78, 13, buildings, taken);
        const key = 'observatory:' + civ.id;
        if (put(key, 'observatory', at.x, at.z, at.yaw, 2.05)) keep.add(key);
      });
    }
    if (era >= 7) {
      main.forEach((civ) => {
        const at = openSlot(civ.home, -0.78, 13, buildings, taken);
        const key = 'stack:' + civ.id;
        if (put(key, 'smokestack', at.x, at.z, at.yaw, 2.2)) keep.add(key);
      });
    }
    if (era >= 8) {
      main.forEach((civ) => {
        const at = openSlot(civ.home, 0.22, 14, buildings, taken);
        const key = 'crystal:' + civ.id;
        if (put(key, 'lift_crystal', at.x, at.z, at.yaw, 2.15)) keep.add(key);
      });
    }
    if (era >= 9) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.4;
        const x = 5 + Math.cos(a) * 11;
        const z = 7 + Math.sin(a) * 11;
        const key = 'lamp:' + i;
        if (put(key, 'lamp', x, z, a, 1.7)) keep.add(key);
      }
    }
    if (era >= 10) {
      main.forEach((civ, i) => {
        const at = openSlot(civ.home, 0.05, 18, buildings, taken);
        const key = 'arcology:' + civ.id;
        if (put(key, 'arcology', at.x, at.z, at.yaw, 1.55)) keep.add(key);
        for (let s = 0; s < 2; s++) {
          const star = openSlot(civ.home, -1.05 + s * 2.1, 16, buildings, taken);
          const sk = 'star:' + civ.id + ':' + s;
          if (put(sk, 'living_star', star.x, star.z, star.yaw, 2.8)) keep.add(sk);
        }
        void i;
      });
    }
    hideMissing(keep);
    for (let i = 0; i < smoke.length; i++) {
      const puff = smoke[i];
      if (!puff.parent || !puff.parent.visible) continue;
      puff.position.y = (puff.userData.baseY ?? (puff.userData.baseY = puff.position.y)) + Math.sin(elapsed * 0.7 + i) * 0.08;
    }
  }

  function landmarks(kind) {
    const found = [];
    for (const [key, obj] of placed) {
      if (obj.visible && key.startsWith(kind + ':')) found.push({ x: obj.position.x, y: obj.position.y, z: obj.position.z, key, object: obj });
    }
    return found;
  }

  function landmark(kind) {
    return landmarks(kind)[0] || null;
  }

  return { present, landmark, landmarks };
}
