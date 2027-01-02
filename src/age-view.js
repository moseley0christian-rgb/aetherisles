/**
 * Age landmarks. The view reads era and wonder records and draws them.
 * It does not write simulation state, and it draws no rule numbers.
 *
 * Each landmark asks for a pad that fits its own mesh footprint. A plan is
 * rebuilt only when the era, the tribes, the wonders, or the standing
 * buildings change, so the per-frame path stays a handful of position sets.
 */
import * as THREE from 'three';
import { distToCanal } from '../sim/canals.js';
import { ALTAR, createLayout } from '../sim/layout.js';
import { clamp, sstep } from '../sim/math.js';
import { distToRiver } from '../sim/river.js';
import { distToRoad } from '../sim/routes.js';
import { PLAZA, TREE_POS, layoutRadiusAt } from '../sim/terrain.js';
import { cloneModel } from './art-kit.js';

const LAYOUT = createLayout();

const TAU = Math.PI * 2;

/** House radius at Future, from `obstaclesFor` and `refreshEra` in `src/world.js`. */
const HOUSE_RADIUS = 4.1;

/** Extra empty ground kept around every landmark pad, in metres. */
const PAD_ROOM = 4;

/** Plaza lamps around the arena. Larger and brighter than the old ring. */
const LAMP_COUNT = 8;
const LAMP_SCALE = 2.6;

/**
 * Footprint radius, model scale, and preferred distance from the tribe home.
 * Radii come from the model bounds after their node transforms are applied.
 * @type {Record<string, { model: string, radius: number, scale: number, from: number }>}
 */
const PADS = {
  wonder: { model: 'wonder', radius: 5.2, scale: 1.45, from: 22 },
  castle: { model: 'castle', radius: 6.4, scale: 1.7, from: 24 },
  cathedral: { model: 'cathedral', radius: 6.6, scale: 1.45, from: 24 },
  observatory: { model: 'observatory', radius: 6.1, scale: 2.05, from: 23 },
  stack: { model: 'smokestack', radius: 3.8, scale: 2.2, from: 23 },
  crystal: { model: 'lift_crystal', radius: 3.8, scale: 2.15, from: 24 },
  lamp: { model: 'lamp', radius: 0.9, scale: LAMP_SCALE, from: 12.4 },
  arcology: { model: 'arcology', radius: 3.9, scale: 1.55, from: 26 },
  star: { model: 'living_star', radius: 3.6, scale: 2.8, from: 24 },
};

/**
 * @param {{ scene: THREE.Scene, groundHeight: (x: number, z: number) => number, art?: any, trees?: any[] }} opts
 */
export function createAgeView({ scene, groundHeight, art = null, trees = [] }) {
  void trees;
  const root = new THREE.Group();
  root.name = 'age-landmarks';
  scene.add(root);
  /** @type {Map<string, THREE.Object3D>} */
  const placed = new Map();
  const smoke = [];
  /** @type {{ x: number, z: number, kind: string, r: number }[]} */
  let plan = [];
  let planKey = '';
  let lastNight = -1;

  const lampCoreGeo = new THREE.SphereGeometry(0.22, 12, 10);
  const lampCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe3a0, toneMapped: false });
  const lampHaloGeo = new THREE.SphereGeometry(0.46, 12, 10);
  const lampHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffc866,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  /** @type {THREE.Object3D[]} */
  const lampGlows = [];

  function model(name) {
    if (!art || !art.models || !art.models[name]) return null;
    return cloneModel(art.models[name], art.textures);
  }

  function addLampGlow(obj) {
    const core = new THREE.Mesh(lampCoreGeo, lampCoreMat);
    core.position.set(0, 2.72, 0);
    core.userData.glow = true;
    const halo = new THREE.Mesh(lampHaloGeo, lampHaloMat);
    halo.position.copy(core.position);
    halo.userData.glow = true;
    obj.add(core, halo);
    lampGlows.push(halo);
  }

  function put(key, name, x, z, yaw, scale, radius) {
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
      if (name === 'lamp') addLampGlow(obj);
      obj.userData.padRadius = radius;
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

  function onIsle(x, z, radius) {
    return Math.hypot(x, z) <= layoutRadiusAt(Math.atan2(z, x)) - (radius + 5);
  }

  function standingBuildings(state, era) {
    const list = LAYOUT.buildings.filter((b) => b.unlockEra <= era);
    for (const b of (state && state.grownBuildings) || []) list.push(b);
    return list;
  }

  /**
   * Obstacles the view must keep clear of. Houses come first; task works,
   * roads, and canals join them so a grown world stays tidy.
   * @param {any} state
   * @param {any[]} buildings
   * @returns {{ x: number, z: number, r: number, kind: string }[]}
   */
  function blockersFor(state, buildings) {
    /** @type {{ x: number, z: number, r: number, kind: string }[]} */
    const list = [];
    for (const b of buildings) list.push({ x: b.x, z: b.z, r: HOUSE_RADIUS, kind: 'house' });
    for (const f of LAYOUT.fields) list.push({ x: f.x, z: f.z, r: 3.4, kind: 'field' });
    for (const s of LAYOUT.sites) list.push({ x: s.x, z: s.z, r: s.r, kind: 'site' });
    for (const f of (state && state.farms) || []) list.push({ x: f.x, z: f.z, r: 4.0, kind: 'farm' });
    for (const m of (state && state.mines) || []) list.push({ x: m.x, z: m.z, r: 4.0, kind: 'mine' });
    for (const w of (state && state.wells) || []) list.push({ x: w.x, z: w.z, r: 2.0, kind: 'well' });
    for (const d of (state && state.docks) || []) list.push({ x: d.x, z: d.z, r: 4.0, kind: 'dock' });
    for (const t of (state && state.temples) || []) list.push({ x: t.x, z: t.z, r: 4.5, kind: 'temple' });
    for (const w of (state && state.walls) || []) {
      const half = Math.max(2, (Number(w.length) || 10) / 2);
      list.push({ x: w.x, z: w.z, r: half, kind: 'wall' });
    }
    for (const g of (state && state.plantedForests) || []) {
      list.push({ x: g.x, z: g.z, r: Math.max(2, Number(g.radius) || 4), kind: 'grove' });
    }
    return list;
  }

  /**
   * Free ground beyond the required clearances. Negative means blocked.
   * @param {number} x
   * @param {number} z
   * @param {number} radius
   * @param {{ x: number, z: number, r: number }[]} taken
   * @param {{ x: number, z: number, r: number }[]} blockers
   * @param {{ points: { x: number, z: number }[] }[]} roads
   * @param {any[]} canals
   * @param {boolean} nearPlaza
   */
  function clearance(x, z, radius, taken, blockers, roads, canals, nearPlaza) {
    let m = 99;
    for (const b of blockers) m = Math.min(m, Math.hypot(b.x - x, b.z - z) - (b.r + radius));
    for (const t of taken) m = Math.min(m, Math.hypot(t.x - x, t.z - z) - (t.r + radius));
    m = Math.min(m, distToRiver(x, z) - (radius + 4));
    m = Math.min(m, distToRoad(x, z, roads) - (radius + 1.5));
    for (const canal of canals) m = Math.min(m, distToCanal(x, z, canal) - ((canal.halfWidth || 1.6) + radius + 1.5));
    if (!nearPlaza) m = Math.min(m, Math.hypot(x - PLAZA.x, z - PLAZA.z) - (radius + 10));
    m = Math.min(m, Math.hypot(x - TREE_POS.x, z - TREE_POS.z) - (radius + (nearPlaza ? 6 : 10)));
    m = Math.min(m, Math.hypot(x - ALTAR.x, z - ALTAR.z) - (radius + 3.5));
    return m;
  }

  /**
   * Search around the tribe home for a pad that fits this landmark's footprint.
   * Rings start at the preferred distance and widen outward; inside a ring the
   * closest angle to the preferred one wins. The room requirement steps down
   * only when no spot at the wider clearance exists.
   */
  function openSlot(kind, home, angle, dist, blockers, taken, roads, canals) {
    const radius = PADS[kind].radius;
    for (const room of [PAD_ROOM, 2, 0.5]) {
      for (let ring = 0; ring <= 44; ring++) {
        const dd = dist + ring * 1.2;
        if (dd > 72) break;
        let best = null;
        let bestCost = Infinity;
        for (let k = 0; k <= 60; k++) {
          const offs = k === 0 ? [0] : [(k * Math.PI) / 60, (-k * Math.PI) / 60];
          for (const off of offs) {
            const cand = slot(home, angle + off, dd);
            if (!onIsle(cand.x, cand.z, radius)) continue;
            if (clearance(cand.x, cand.z, radius, taken, blockers, roads, canals, false) < room) continue;
            const cost = ring * ring + Math.abs(off) * 40 + Math.abs(dd - dist) * 2;
            if (cost < bestCost) {
              bestCost = cost;
              best = cand;
            }
          }
        }
        if (best) {
          taken.push({ x: best.x, z: best.z, r: radius, kind });
          return best;
        }
      }
    }
    // Dense world: keep the roomiest pad rather than drop the landmark.
    let fallback = null;
    let fallbackGap = -1e9;
    for (let ring = 0; ring <= 60; ring++) {
      const dd = dist + ring * 1.2;
      if (dd > 72) break;
      for (let k = 0; k <= 60; k++) {
        const offs = k === 0 ? [0] : [(k * Math.PI) / 60, (-k * Math.PI) / 60];
        for (const off of offs) {
          const cand = slot(home, angle + off, dd);
          if (!onIsle(cand.x, cand.z, radius)) continue;
          const gap = clearance(cand.x, cand.z, radius, taken, blockers, roads, canals, false);
          if (gap > fallbackGap) {
            fallbackGap = gap;
            fallback = cand;
          }
        }
      }
    }
    if (fallback) taken.push({ x: fallback.x, z: fallback.z, r: radius, kind });
    return fallback;
  }

  /**
   * Light the plaza ring. Lamps are small, so they fit between the roads and
   * the first houses, and each one nudges outward or sideways until it is clear.
   * @param {number} index
   * @param {{ x: number, z: number, r: number }[]} taken
   * @param {{ x: number, z: number, r: number }[]} blockers
   * @param {{ points: { x: number, z: number }[] }[]} roads
   * @param {any[]} canals
   */
  function openLamp(index, taken, blockers, roads, canals) {
    const radius = PADS.lamp.radius;
    const angle = (index / LAMP_COUNT) * TAU + 0.4;
    let best = null;
    let bestCost = Infinity;
    for (let dr = 0; dr <= 8; dr += 0.3) {
      const radii = dr === 0 ? [12.4] : [12.4 + dr, 12.4 - dr];
      for (const rad of radii) {
        if (rad < 10 || rad > 16.5) continue;
        for (let k = 0; k <= 4; k++) {
          const offs = k === 0 ? [0] : [(k * TAU) / 48, (-k * TAU) / 48];
          for (const off of offs) {
            const x = PLAZA.x + Math.cos(angle + off) * rad;
            const z = PLAZA.z + Math.sin(angle + off) * rad;
            if (!onIsle(x, z, radius)) continue;
            if (clearance(x, z, radius, taken, blockers, roads, canals, true) < 0.8) continue;
            const cost = dr * 2 + Math.abs(off) * 50;
            if (cost < bestCost) {
              bestCost = cost;
              best = { x, z, yaw: Math.atan2(PLAZA.x - x, PLAZA.z - z) };
            }
          }
        }
      }
    }
    if (!best) return null;
    taken.push({ x: best.x, z: best.z, r: radius, kind: 'lamp' });
    return best;
  }

  function planKeyFor(state, era, main, grown) {
    const wonders = (state && state.tech && Array.isArray(state.tech.wonders) ? state.tech.wonders : [])
      .map((w) => w.civId + ':' + w.key)
      .join(',');
    return [
      era,
      main.map((civ) => civ.id + '@' + Math.round(civ.home.x) + ',' + Math.round(civ.home.z)).join(';'),
      wonders,
      grown.length,
      (state && state.roads ? state.roads.length : 0),
      (state && state.canals ? state.canals.length : 0),
      (state && state.farms ? state.farms.length : 0),
      (state && state.mines ? state.mines.length : 0),
      (state && state.wells ? state.wells.length : 0),
      (state && state.docks ? state.docks.length : 0),
      (state && state.temples ? state.temples.length : 0),
      (state && state.walls ? state.walls.length : 0),
      (state && state.plantedForests ? state.plantedForests.length : 0),
    ].join('|');
  }

  /**
   * @param {any} state
   * @param {number} era
   * @param {any[]} main
   */
  function buildPlan(state, era, main) {
    const buildings = standingBuildings(state, era);
    const blockers = blockersFor(state, buildings);
    const roads = LAYOUT.roads.concat(Array.isArray(state.roads) ? state.roads : []);
    const canals = Array.isArray(state.canals) ? state.canals : [];
    /** @type {{ x: number, z: number, r: number, kind: string }[]} */
    const taken = [];
    /** @type {{ x: number, z: number, kind: string, r: number }[]} */
    const out = [];
    const add = (key, kind, at) => {
      if (!at) return;
      out.push({ key, kind, x: at.x, z: at.z, yaw: at.yaw, r: PADS[kind].radius });
    };
    const place = (key, kind, home, angle, dist) => {
      const pad = PADS[kind];
      add(key, kind, openSlot(kind, home, angle, dist, blockers, taken, roads, canals));
    };

    if (era >= 4 && state.tech && Array.isArray(state.tech.wonders)) {
      for (const wonder of state.tech.wonders) {
        const civ = main.find((row) => row.id === wonder.civId);
        if (!civ) continue;
        place('wonder:' + wonder.key, 'wonder', civ.home, 0, PADS.wonder.from);
      }
    }
    if (era >= 5) {
      main.forEach((civ) => {
        place('castle:' + civ.id, 'castle', civ.home, 0.42, PADS.castle.from);
        place('cathedral:' + civ.id, 'cathedral', civ.home, -0.42, PADS.cathedral.from);
      });
    }
    if (era >= 6) {
      main.forEach((civ) => place('observatory:' + civ.id, 'observatory', civ.home, 0.78, PADS.observatory.from));
    }
    if (era >= 7) {
      main.forEach((civ) => place('stack:' + civ.id, 'stack', civ.home, -0.78, PADS.stack.from));
    }
    if (era >= 8) {
      main.forEach((civ) => place('crystal:' + civ.id, 'crystal', civ.home, 0.22, PADS.crystal.from));
    }
    if (era >= 9) {
      for (let i = 0; i < LAMP_COUNT; i++) add('lamp:' + i, 'lamp', openLamp(i, taken, blockers, roads, canals));
    }
    if (era >= 10) {
      main.forEach((civ) => {
        place('arcology:' + civ.id, 'arcology', civ.home, 0.05, PADS.arcology.from);
        for (let s = 0; s < 2; s++) {
          place('star:' + civ.id + ':' + s, 'star', civ.home, -1.05 + s * 2.1, PADS.star.from);
        }
      });
    }
    return out;
  }

  /**
   * @param {any} state
   * @param {number} elapsed
   */
  function present(state, elapsed) {
    const era = state && Number.isFinite(state.eraIndex) ? state.eraIndex : 0;
    const civs = (state && state.civs) || [];
    const main = civs.filter((civ) => civ.location === 'main-island');
    const grown = (state && state.grownBuildings) || [];
    const key = planKeyFor(state, era, main, grown);
    if (key !== planKey) {
      planKey = key;
      plan = buildPlan(state, era, main);
    }
    const keep = new Set();
    for (const row of plan) {
      const pad = PADS[row.kind];
      if (put(row.key, pad.model, row.x, row.z, row.yaw, pad.scale, pad.radius)) keep.add(row.key);
    }
    hideMissing(keep);

    const tod = state && Number.isFinite(state.tod) ? state.tod : 0.5;
    const elev = Math.sin((tod - 0.25) * TAU);
    const night = clamp(1 - sstep(-0.14, 0.16, elev), 0, 1);
    if (night !== lastNight) {
      lastNight = night;
      lampHaloMat.opacity = 0.2 + night * 0.34;
    }
    for (let i = 0; i < lampGlows.length; i++) {
      const halo = lampGlows[i];
      halo.scale.setScalar(0.94 + Math.sin(elapsed * 1.7 + i * 1.3) * 0.06);
    }
    for (let i = 0; i < smoke.length; i++) {
      const puff = smoke[i];
      if (!puff.parent || !puff.parent.visible) continue;
      puff.position.y = (puff.userData.baseY ?? (puff.userData.baseY = puff.position.y)) + Math.sin(elapsed * 0.7 + i) * 0.08;
    }
  }

  function landmarks(kind) {
    const found = [];
    for (const [key, obj] of placed) {
      if (obj.visible && key.startsWith(kind + ':')) {
        const pad = Number.isFinite(obj.userData.padRadius) ? obj.userData.padRadius : 4;
        found.push({ x: obj.position.x, y: obj.position.y, z: obj.position.z, key, object: obj, r: pad + 2.5 });
      }
    }
    return found;
  }

  function landmark(kind) {
    return landmarks(kind)[0] || null;
  }

  return { present, landmark, landmarks };
}
