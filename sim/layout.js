import bloomCands from '../data/blooms.json' with { type: 'json' };
import districtTable from '../data/districts.json' with { type: 'json' };
import fieldCands from '../data/fields.json' with { type: 'json' };
import siteTable from '../data/sites.json' with { type: 'json' };
import { tierForEra } from './architecture.js';
import { WORLD_SEED } from './constants.js';
import {
  BUILDING_RULES,
  detourRoadAroundHouses,
  distToRoad,
  houseRoadClearance,
  nearBridge,
  planRoadNetwork,
} from './routes.js';
import { mulberry32 } from './rng.js';
import { BRIDGE, RIVER_LINE, distToRiver, riverFrame, riverHalfW } from './river.js';
import { distToCanal } from './canals.js';
import { paintBlocked } from './nature.js';
import { PLAZA, TREE_POS, clampToIsland, groundHeight, layoutRadiusAt, radiusAt, slopeAt } from './terrain.js';

const TAU = Math.PI * 2;

/** World-tree altar. Prototype observation. */
export const ALTAR = { x: -10.2, z: -3.6 };

/** Landmark sites shared by roads, jobs, and obstacles. Loaded from `data/sites.json`. */
export const SITE_LIST = siteTable;

/**
 * @typedef {Object} BuildingRecord
 * @property {number} x
 * @property {number} z
 * @property {number} y
 * @property {number} rot
 * @property {number} variant
 * @property {number} tint
 * @property {number} unlockEra
 * @property {number} tier
 * @property {string} tierId
 * @property {number} idx
 */

/**
 * @typedef {Object} BloomRecord
 * @property {number} id
 * @property {number} x
 * @property {number} z
 * @property {number} y
 * @property {boolean} active
 * @property {number} timer
 */

/**
 * @typedef {Object} Layout
 * @property {number} seed
 * @property {BuildingRecord[]} buildings
 * @property {{ x: number, z: number, rot: number }[]} fields
 * @property {{ x: number, z: number }[]} forestSpots
 * @property {BloomRecord[]} blooms
 * @property {typeof SITE_LIST} sites
 * @property {Record<string, { x: number, z: number, r: number, name: string, key: string }>} siteByKey
 * @property {Record<string, { x: number, z: number }[]>} workSpots
 * @property {object[]} roads
 * @property {object[]} bridges
 */

/**
 * Lower-isle decor draws that sit on the world generator before the first building.
 * The view still draws those meshes. This only spends the same calls.
 * @param {() => number} rng
 */
function discardLowerIsle(rng) {
  for (let i = 0; i < 78; i++) {
    rng(); rng(); rng(); rng(); rng();
  }
  for (let i = 0; i < 160; i++) {
    rng(); rng(); rng(); rng();
  }
}

/**
 * World-tree vine draws. They sit between buildings and the forest loop.
 * @param {() => number} rng
 */
function discardVines(rng) {
  let vi = 0;
  const addVine = () => {
    if (vi >= 22) return;
    rng();
    vi++;
    const n = 2 + ((rng() * 2) | 0);
    for (let j = 0; j < n; j++) rng();
  };
  for (let i = 0; i < 18; i++) {
    rng(); rng(); rng();
    addVine();
  }
  addVine(); addVine(); addVine(); addVine();
}

/**
 * @param {number} x
 * @param {number} z
 * @param {{ x: number, z: number, r: number }[]} spots
 */
function distToSpots(x, z, spots) {
  let m = 1e9;
  for (const s of spots) {
    const d = Math.hypot(s.x - x, s.z - z) - s.r;
    if (d < m) m = d;
  }
  return m;
}

/**
 * @param {number} x
 * @param {number} z
 * @param {{ buildings: object[], fields: object[], forestSpots: object[], sites: object[], bridges: object[], roads?: object[], canals?: object[] }} world
 */
export function buildingSiteOk(x, z, world) {
  const p = BUILDING_RULES.placement;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const rim = world.rimRadiusAt || radiusAt;
  const edge = rim(Math.atan2(z, x)) - p.rimMargin;
  if (Math.hypot(x, z) > edge) return false;
  if (slopeAt(x, z, world.terrainEdits) > p.maxSlope) return false;
  if (distToRiver(x, z) < p.riverClearance) return false;
  if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < p.plazaClearance) return false;
  if (Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < p.treeLandmark) return false;
  if (Math.hypot(x - ALTAR.x, z - ALTAR.z) < p.altarClearance) return false;
  for (const b of world.buildings) {
    if (Math.hypot(b.x - x, b.z - z) < p.buildingClearance) return false;
  }
  for (const f of world.fields) {
    if (Math.hypot(f.x - x, f.z - z) < p.fieldClearance) return false;
  }
  for (const t of world.forestSpots) {
    if (Math.hypot(t.x - x, t.z - z) < p.treeClearance) return false;
  }
  for (const s of world.sites) {
    if (Math.hypot(s.x - x, s.z - z) - s.r < p.siteClearance) return false;
  }
  for (const bridge of world.bridges) {
    if (Math.hypot(bridge.x - x, bridge.z - z) < p.bridgeClearance) return false;
  }
  if (world.roads && world.roads.length && distToRoad(x, z, world.roads) < houseRoadClearance() - 1e-4) return false;
  for (const canal of world.canals || []) {
    if (distToCanal(x, z, canal) < (canal.halfWidth || 0) + p.riverClearance) return false;
  }
  if (paintBlocked(world.terrainEdits, x, z)) return false;
  return true;
}

/**
 * Move a seeded plot to the nearest pad that passes the grown-house tests.
 * Search is deterministic and does not draw on the world generator.
 * @param {BuildingRecord} house
 * @param {BuildingRecord[]} buildings
 * @param {{ fields: object[], forestSpots: object[], sites: object[], bridges: object[], roads: object[] }} world
 */
function relocateHouse(house, buildings, world) {
  const others = buildings.filter((other) => other !== house);
  const probe = { ...world, buildings: others, forestSpots: world.forestSpots || [], rimRadiusAt: world.rimRadiusAt || layoutRadiusAt };
  if (buildingSiteOk(house.x, house.z, probe)) return false;
  for (let ring = 0.7; ring <= 22; ring += 0.7) {
    for (let k = 0; k < 20; k++) {
      const ang = (k / 20) * TAU + house.idx * 0.31;
      const q = clampToIsland(house.x + Math.cos(ang) * ring, house.z + Math.sin(ang) * ring, 3.2);
      if (!buildingSiteOk(q.x, q.z, probe)) continue;
      house.x = q.x;
      house.z = q.z;
      house.y = groundHeight(q.x, q.z);
      return true;
    }
  }
  return false;
}

/**
 * @param {number} [seed]
 * @returns {Layout}
 */
export function createLayout(seed = WORLD_SEED) {
  const hit = layoutCache.get(seed);
  if (hit) return hit;
  const rng = mulberry32(seed);
  const sites = SITE_LIST.map((s) => ({ ...s }));
  const siteByKey = {};
  for (const s of sites) siteByKey[s.key] = s;
  const distToSites = (x, z) => {
    let m = 1e9;
    for (const s of sites) {
      const d = Math.hypot(s.x - x, s.z - z) - s.r;
      if (d < m) m = d;
    }
    return m;
  };

  const fields = [];
  for (const [x, z, rot] of fieldCands) {
    if (fields.length >= 14) break;
    if (Math.hypot(x, z) > layoutRadiusAt(Math.atan2(z, x)) - 7) continue;
    if (distToRiver(x, z) < 7.5) continue;
    if (distToSites(x, z) < 2.4) continue;
    if (Math.hypot(x - BRIDGE.x, z - BRIDGE.z) < 6.5) continue;
    if (Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < 10 || Math.hypot(x - PLAZA.x, z - PLAZA.z) < 13) continue;
    if (fields.some((f) => Math.hypot(f.x - x, f.z - z) < 7)) continue;
    fields.push({ x, z, rot });
  }

  discardLowerIsle(rng);
  /** @type {BuildingRecord[]} */
  const buildings = [];
  const districts = districtTable.map((d) => ({ cx: d.cx, cz: d.cz, rMin: d.rMin, rMax: d.rMax, count: d.count }));
  for (const d of districts) {
    let made = 0;
    let localTries = 0;
    while (made < d.count && localTries < 3200) {
      localTries++;
      const ang = rng() * TAU;
      const rad = d.rMin + rng() * (d.rMax - d.rMin);
      const x = d.cx + Math.cos(ang) * rad;
      const z = d.cz + Math.sin(ang) * rad;
      if (Math.hypot(x, z) > layoutRadiusAt(Math.atan2(z, x)) - 7.5) continue;
      if (distToRiver(x, z) < 6.6) continue;
      if (Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < 8.8 || Math.hypot(x - ALTAR.x, z - ALTAR.z) < 4.4) continue;
      if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < 10.4) continue;
      if (distToSites(x, z) < 3.8) continue;
      if (fields.some((f) => Math.hypot(f.x - x, f.z - z) < 6.2)) continue;
      if (Math.hypot(x - BRIDGE.x, z - BRIDGE.z) < 6.0) continue;
      if (buildings.some((b) => Math.hypot(b.x - x, b.z - z) < 5.3)) continue;
      buildings.push({
        x, z, y: groundHeight(x, z), rot: Math.atan2(d.cx - x, d.cz - z),
        variant: rng(), tint: rng(), unlockEra: 0, idx: buildings.length,
      });
      made++;
    }
  }
  buildings.sort((a, b) => Math.hypot(a.x - PLAZA.x, a.z - PLAZA.z) - Math.hypot(b.x - PLAZA.x, b.z - PLAZA.z));
  const rest = Math.max(1, buildings.length - 8);
  buildings.forEach((b, i) => {
    b.idx = i;
    b.unlockEra = i < 8 ? 0 : Math.min(10, 1 + Math.floor(((i - 8) / rest) * 10));
    const family = tierForEra(b.unlockEra);
    b.tier = family.tier;
    b.tierId = family.id;
  });

  const network = planRoadNetwork();
  const settleWorld = {
    fields,
    forestSpots: [],
    sites,
    bridges: network.bridges,
    roads: network.roads,
    rimRadiusAt: layoutRadiusAt,
  };
  for (const house of buildings) relocateHouse(house, buildings, settleWorld);
  for (const road of network.roads) detourRoadAroundHouses(road.points, buildings);
  for (const house of buildings) relocateHouse(house, buildings, settleWorld);

  const allSpots = buildings.map((b) => ({ x: b.x, z: b.z, r: 3.25 })).concat(sites.map((s) => ({ x: s.x, z: s.z, r: s.r + 2.3 })));
  const floraFree = (x, z, tree) => {
    const r = Math.hypot(x, z);
    if (r > layoutRadiusAt(Math.atan2(z, x)) - (tree ? 3.8 : 2.4)) return false;
    if (distToRiver(x, z) < (tree ? 5.5 : 3.6)) return false;
    if (distToSpots(x, z, allSpots) < (tree ? 2.6 : 0.8)) return false;
    if (Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < (tree ? 10.5 : 5.8)) return false;
    if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < (tree ? 10.5 : 8.4)) return false;
    if (Math.hypot(x - ALTAR.x, z - ALTAR.z) < 3.6) return false;
    if (fields.some((f) => Math.hypot(f.x - x, f.z - z) < (tree ? 5.4 : 4.1))) return false;
    if (nearBridge(x, z, network.bridges, 4.2) || distToRoad(x, z, network.roads) < 1.6) return false;
    return true;
  };

  discardVines(rng);
  const forestSpots = [];
  {
    let ti = 0;
    let tries = 0;
    while (ti < 240 && tries < 5600) {
      tries++;
      const a = rng() * TAU;
      const r = 14 + Math.sqrt(rng()) * 77;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!floraFree(x, z, true)) continue;
      if (r < 38 && rng() < 0.58) continue;
      const h = 3.2 + rng() * 3.0;
      const tr = 0.28 + rng() * 0.22;
      rng();
      ti++;
      const cs = 2.0 + rng() * 1.9;
      rng(); rng(); rng();
      rng(); rng(); rng();
      if (ti % 3 === 0 && forestSpots.length < 44) {
        const sa = rng() * TAU;
        forestSpots.push({ x: x + Math.cos(sa) * (cs + 0.6), z: z + Math.sin(sa) * (cs + 0.6) });
      }
      void h; void tr;
    }
  }

  /** @type {BloomRecord[]} */
  const blooms = [];
  for (const [cx, cz] of bloomCands) {
    if (blooms.length >= 18) break;
    let px = cx;
    let pz = cz;
    let ok = false;
    for (let k = 0; k < 14 && !ok; k++) {
      const r = Math.hypot(px, pz);
      if (r < layoutRadiusAt(Math.atan2(pz, px)) - 5 && distToSpots(px, pz, allSpots) > 1.5 && Math.hypot(px - PLAZA.x, pz - PLAZA.z) > 7.8
        && distToRiver(px, pz) > 2.8 && Math.hypot(px - TREE_POS.x, pz - TREE_POS.z) > 4 && Math.hypot(px - ALTAR.x, pz - ALTAR.z) > 2.4
        && !fields.some((f) => Math.hypot(f.x - px, f.z - pz) < 4.2) && !blooms.some((b) => Math.hypot(b.x - px, b.z - pz) < 5)) ok = true;
      else {
        px += Math.cos(k * 2.3) * 2.4;
        pz += Math.sin(k * 2.3) * 2.4;
      }
    }
    if (ok) blooms.push({ x: px, z: pz, y: groundHeight(px, pz), active: true, timer: 0, id: blooms.length });
  }

  const waterSpots = [];
  for (let i = 8; i < RIVER_LINE.length - 6; i += 8) {
    const f = riverFrame(i);
    const hw = riverHalfW(i) + 1.25;
    for (const side of [-1, 1]) {
      if (waterSpots.length >= 18) break;
      const x = RIVER_LINE[i].x + f.nx * hw * side;
      const z = RIVER_LINE[i].z + f.nz * hw * side;
      if (Math.hypot(x, z) < layoutRadiusAt(Math.atan2(z, x)) - 3.5 && distToSpots(x, z, allSpots) > 0.8) waterSpots.push({ x, z });
    }
  }
  const plazaSpots = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + 0.3;
    plazaSpots.push({ x: PLAZA.x + Math.cos(a) * (2.2 + (i % 3) * 1.5), z: PLAZA.z + Math.sin(a) * (2.2 + (i % 3) * 1.5) });
  }
  const altarSpots = [];
  for (let i = 0; i < 8; i++) {
    const a = 0.5 + i * 0.78;
    altarSpots.push({ x: ALTAR.x + Math.cos(a) * (2.6 + (i % 2) * 0.7), z: ALTAR.z + Math.sin(a) * (2.5 + (i % 2) * 0.7) });
  }
  const rimSpots = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + 0.2;
    const r = radiusAt(a) - 11 - (i % 3) * 3;
    rimSpots.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
  }
  /** @type {Record<string, { x: number, z: number }[]>} */
  const siteSpots = {};
  for (const s of sites) {
    const arr = [];
    const n = s.key === 'market' ? 8 : 6;
    const rr = s.r + 1.75;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.4 + s.x * 0.01;
      const q = clampToIsland(s.x + Math.cos(a) * rr, s.z + Math.sin(a) * rr, 3.2);
      arr.push({ x: q.x, z: q.z });
    }
    siteSpots[s.key] = arr;
  }
  const workSpots = {
    forest: forestSpots,
    water: waterSpots,
    plaza: plazaSpots,
    fields: fields.map((f) => ({ x: f.x, z: f.z })),
    altar: altarSpots,
    rim: rimSpots,
    workshop: siteSpots.workshop,
    market: siteSpots.market.concat(plazaSpots.slice(0, 8)),
    mine: siteSpots.mine,
    lookout: siteSpots.lookout,
    harbor: siteSpots.harbor,
    skyport: siteSpots.skyport,
  };

  const settled = {
    fields,
    forestSpots,
    sites,
    bridges: network.bridges,
    roads: network.roads,
  };
  for (const house of buildings) relocateHouse(house, buildings, settled);
  for (const road of network.roads) detourRoadAroundHouses(road.points, buildings);
  for (const house of buildings) relocateHouse(house, buildings, settled);

  const layout = {
    seed, buildings, fields, forestSpots, blooms, sites, siteByKey, workSpots,
    roads: network.roads, bridges: network.bridges,
  };
  layoutCache.set(seed, layout);
  return layout;
}

/** @type {Map<number, Layout>} */
const layoutCache = new Map();

/**
 * Building, site, tree, and altar circles for one age. Radius formula copied from refreshEra.
 * @param {number} era
 * @returns {{ x: number, z: number, r: number }[]}
 */
export function obstaclesFor(era) {
  const key = String(era);
  const hit = obstacleCache.get(key);
  if (hit) return hit;
  const layout = createLayout();
  /** @type {{ x: number, z: number, r: number }[]} */
  const obstacles = [
    { x: TREE_POS.x, z: TREE_POS.z, r: 2.9 },
    { x: ALTAR.x, z: ALTAR.z, r: 1.6 },
  ];
  for (const s of layout.sites) obstacles.push({ x: s.x, z: s.z, r: s.r });
  for (const b of layout.buildings) {
    if (b.unlockEra > era) continue;
    const growth = 1 + Math.min(0.66, (era - b.unlockEra) * 0.12);
    const rBase = (1.55 + b.variant * 0.55) * growth;
    obstacles.push({ x: b.x, z: b.z, r: rBase + 0.55 });
  }
  obstacleCache.set(key, obstacles);
  return obstacles;
}

/** @type {Map<string, { x: number, z: number, r: number }[]>} */
const obstacleCache = new Map();

/**
 * Two passes, copied from the prototype.
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {{ x: number, z: number, r: number }[]} obstacles
 */
export function resolveObstacles(x, z, radius, obstacles) {
  let px = x;
  let pz = z;
  for (let pass = 0; pass < 2; pass++) {
    for (const o of obstacles) {
      const dx = px - o.x;
      const dz = pz - o.z;
      const min = o.r + radius;
      const d = Math.hypot(dx, dz);
      if (d < min) {
        if (d < 1e-4) px += min;
        else {
          px = o.x + (dx / d) * min;
          pz = o.z + (dz / d) * min;
        }
      }
    }
  }
  return { x: px, z: pz };
}
