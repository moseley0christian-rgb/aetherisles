import { tierForEra } from './architecture.js';
import { buildingSiteOk, createLayout } from './layout.js';
import { wedgeOwner } from './civs.js';
import { BUILDING_RULES, channelTouch, detourRoadAroundHouses, houseRoadClearance, linkAnchors, nearestRoadPoint } from './routes.js';
import { rngNext } from './rng.js';
import { ISLAND_DEFS, isleIsOpen, poseOn, skyClampToIsland, skyLocalToWorld, skySurfaceAt, skyWorldToLocal } from './sky.js';
import { clampToIsland, heightAt } from './terrain.js';

export { buildingSiteOk };

const TAU = Math.PI * 2;

/**
 * @param {import('./state.js').SimState} state
 */
function cleared(state, x, z) {
  for (const patch of state.clearedLand || []) {
    if (Math.hypot(patch.x - x, patch.z - z) < (patch.radius || 0)) return true;
  }
  return false;
}

function worldOf(state) {
  const layout = createLayout();
  const planted = [];
  for (const grove of state.plantedForests || []) {
    for (const tree of grove.trees || []) planted.push(tree);
  }
  return {
    buildings: layout.buildings.concat(state.grownBuildings || []),
    fields: layout.fields.concat(state.farms || []),
    forestSpots: layout.forestSpots.concat(planted).filter((tree) => !cleared(state, tree.x, tree.z)),
    sites: layout.sites,
    bridges: state.bridges || layout.bridges,
    roads: state.roads || layout.roads,
    canals: state.canals || [],
    terrainEdits: state.terrainEdits || [],
  };
}

/**
 * World view for a grown house pad test. Dug canals count as water.
 * @param {import('./state.js').SimState} state
 */
export function houseWorldOf(state) {
  return worldOf(state);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} seed
 */
export function attachSettlement(state, seed) {
  const layout = createLayout();
  state.roads = JSON.parse(JSON.stringify(layout.roads));
  state.bridges = JSON.parse(JSON.stringify(layout.bridges));
  state.grownBuildings = [];
  state.growthTimer = BUILDING_RULES.growth.interval;
  state.growthRng = (seed + BUILDING_RULES.growth.rngSalt) | 0;
  state.nextStructureId = (state.structures ? state.structures.length : 0) + 1;
  stampArchitecture(state);
}

/**
 * Current architecture lives on the structure so the cached layout stays
 * the boot village. Seeded houses start at their unlock family.
 * @param {import('./state.js').SimState} state
 */
export function stampArchitecture(state) {
  const layout = createLayout();
  for (const s of state.structures || []) {
    if (s.kind !== 'building') continue;
    if (s.tierId) continue;
    const grown = (state.grownBuildings || []).find((b) => b.layoutIndex === s.layoutIndex);
    const src = grown || layout.buildings[s.layoutIndex];
    if (!src) continue;
    s.tier = src.tier;
    s.tierId = src.tierId;
    s.upgradeLeft = 0;
  }
}

/**
 * Standing houses adopt the current age, staggered by layout index.
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 */
export function stepArchitecture(state, dt) {
  stampArchitecture(state);
  const family = tierForEra(state.eraIndex);
  const layout = createLayout();
  for (const s of state.structures || []) {
    if (s.kind !== 'building' || s.collapsed) continue;
    const seeded = layout.buildings[s.layoutIndex];
    if (seeded && seeded.unlockEra > state.eraIndex) continue;
    if (s.tierId === family.id) {
      s.upgradeLeft = 0;
      continue;
    }
    if (!(s.upgradeLeft > 0) && s.tierId !== family.id) {
      s.upgradeLeft = 2 + (s.layoutIndex % 7) * 3.5;
    }
    s.upgradeLeft -= dt;
    if (s.upgradeLeft > 0) continue;
    s.tier = family.tier;
    s.tierId = family.id;
    s.upgradeLeft = 0;
    const grown = (state.grownBuildings || []).find((b) => b.layoutIndex === s.layoutIndex);
    if (grown) {
      grown.tier = family.tier;
      grown.tierId = family.id;
    }
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} civ
 * @param {{ s: number }} rng
 */
function findPad(state, civ, rng) {
  const g = BUILDING_RULES.growth;
  const owned = (state.grownBuildings || []).filter((b) => b.civId === civ.id);
  const layout = createLayout();
  const founded = layout.buildings.filter((b) => wedgeOwner(state, b.x, b.z) === civ.id);
  for (let k = 0; k < g.tries; k++) {
    const cluster = k >= g.tries * 0.45 && (owned.length || founded.length);
    const pile = owned.length ? owned : founded;
    const around = cluster && pile.length ? pile[(rngNext(rng) * pile.length) | 0] : civ.home;
    const ang = rngNext(rng) * TAU;
    const rad = cluster
      ? 6.2 + rngNext(rng) * 9
      : g.ringMin + rngNext(rng) * (g.ringMax - g.ringMin);
    const q = clampToIsland(around.x + Math.cos(ang) * rad, around.z + Math.sin(ang) * rad, pMargin());
    if (buildingSiteOk(q.x, q.z, worldOf(state))) return q;
  }
  return null;
}

function pMargin() {
  return 3.2;
}

/**
 * Raise one house on a chosen pad. Used by the Build House task power once
 * its site test has passed. The variant, tint, and road spur follow the same
 * seeded stream as organic growth.
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {object} civ
 * @param {{ s: number }} rng
 * @returns {object|null} The grown building record, or null when the pad is not free.
 */
export function raiseHouseAt(state, x, z, civ, rng) {
  const pad = { x, z };
  if (!buildingSiteOk(pad.x, pad.z, worldOf(state))) return null;
  const layout = createLayout();
  const family = tierForEra(state.eraIndex);
  const variant = rngNext(rng);
  const tint = rngNext(rng);
  const layoutIndex = layout.buildings.length + state.grownBuildings.length;
  const building = {
    id: 'grown-' + layoutIndex,
    x: pad.x,
    z: pad.z,
    y: heightAt(state, pad.x, pad.z),
    rot: Math.atan2(civ.home.x - pad.x, civ.home.z - pad.z),
    variant,
    tint,
    unlockEra: state.eraIndex,
    era: state.eraIndex,
    tier: family.tier,
    tierId: family.id,
    idx: layoutIndex,
    layoutIndex,
    civId: civ.id,
    radius: BUILDING_RULES.placement.footprint,
    grown: true,
    skyIsle: -1,
  };
  state.grownBuildings.push(building);
  state.structures.push({
    id: state.nextStructureId++,
    kind: 'building',
    layoutIndex,
    x: building.x,
    z: building.z,
    civId: civ.id,
    integrity: 1,
    collapsed: false,
    grown: true,
    tier: family.tier,
    tierId: family.id,
    upgradeLeft: 0,
  });
  return building;
}

/**
 * Seeded pad search on a sky isle, in isle-local space.
 * @param {import('./state.js').SimState} state
 * @param {object} civ
 * @param {{ s: number }} rng
 */
function findSkyPad(state, civ, rng) {
  const def = ISLAND_DEFS[civ.skyIsle];
  const pose = poseOn(civ.skyIsle, state);
  if (!def || !pose) return null;
  const g = BUILDING_RULES.growth;
  const owned = (state.grownBuildings || []).filter((b) => b.civId === civ.id);
  for (let k = 0; k < g.tries; k++) {
    const ang = rngNext(rng) * TAU;
    const rad = 4 + rngNext(rng) * def.r * 0.45;
    const around = owned.length && k >= g.tries * 0.45 ? owned[(rngNext(rng) * owned.length) | 0] : null;
    let lx;
    let lz;
    if (around) {
      const loc = skyWorldToLocal(civ.skyIsle, around.x, around.z, pose);
      lx = loc.lx + Math.cos(ang) * (5 + rngNext(rng) * 6);
      lz = loc.lz + Math.sin(ang) * (5 + rngNext(rng) * 6);
    } else {
      lx = def.homeLocal.x + Math.cos(ang) * rad;
      lz = def.homeLocal.z + Math.sin(ang) * rad;
    }
    const world = skyLocalToWorld(civ.skyIsle, lx, lz, pose);
    const q = skyClampToIsland(civ.skyIsle, world.x, world.z, 3.2, pose);
    const loc = skyWorldToLocal(civ.skyIsle, q.x, q.z, pose);
    if (Math.hypot(loc.lx, loc.lz) > def.r * 0.78) continue;
    if (Math.hypot(loc.lx - def.padLocal.x, loc.lz - def.padLocal.z) < 5) continue;
    if (Math.hypot(loc.lx - def.treeLocal.x, loc.lz - def.treeLocal.z) < 5) continue;
    if (Math.hypot(loc.lx - def.pondLocal.x, loc.lz - def.pondLocal.z) < 4.5) continue;
    const crowded = (state.grownBuildings || []).some((b) => b.skyIsle === civ.skyIsle && Math.hypot(b.x - q.x, b.z - q.z) < 5.05);
    if (crowded) continue;
    return { x: q.x, z: q.z, y: skySurfaceAt(civ.skyIsle, q.x, q.z, pose) };
  }
  return null;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} civ
 * @param {{ s: number }} rng
 * @param {object[]} events
 * @param {{ free?: boolean, softCap?: number, ignorePop?: boolean, cost?: { food: number, wood: number, stone: number } }} [opts]
 */
export function tryGrow(state, civ, rng, events, opts = {}) {
  const g = BUILDING_RULES.growth;
  if (!civ || (civ.location !== 'main-island' && civ.location !== 'sky-isle')) return false;
  if (civ.location === 'sky-isle' && !isleIsOpen(state, civ.skyIsle)) return false;
  const layout = createLayout();
  const mainHouses = layout.buildings.length + (state.grownBuildings || []).filter((b) => b.skyIsle == null || b.skyIsle < 0).length;
  const cap = opts.softCap == null ? g.softCap : opts.softCap;
  if (civ.location === 'main-island' && mainHouses >= cap) return false;
  const mainCount = state.citizens ? state.citizens.filter((c) => c.skyIsle < 0).length : 0;
  if (civ.location === 'main-island' && mainCount >= g.popSoftCap) return false;
  const owned = (state.grownBuildings || []).filter((b) => b.civId === civ.id).length;
  if (!opts.free && !opts.ignorePop && civ.population < g.popPerHouse * (owned + 1)) return false;
  const cost = opts.cost || { food: g.foodCost, wood: g.woodCost, stone: g.stoneCost };
  if (!opts.free) {
    if (civ.stock.food - cost.food < g.foodReserve) return false;
    if (civ.stock.wood - cost.wood < g.woodReserve) return false;
    if (civ.stock.stone - cost.stone < g.stoneReserve) return false;
  }
  const pad = civ.location === 'sky-isle' ? findSkyPad(state, civ, rng) : findPad(state, civ, rng);
  if (!pad) return false;
  if (!opts.free) {
    civ.stock.food -= cost.food;
    civ.stock.wood -= cost.wood;
    civ.stock.stone -= cost.stone;
  }
  const family = tierForEra(state.eraIndex);
  const variant = rngNext(rng);
  const tint = rngNext(rng);
  const layoutIndex = layout.buildings.length + state.grownBuildings.length;
  const building = {
    id: 'grown-' + layoutIndex,
    x: pad.x,
    z: pad.z,
    y: civ.location === 'sky-isle' ? pad.y : heightAt(state, pad.x, pad.z),
    rot: Math.atan2(civ.home.x - pad.x, civ.home.z - pad.z),
    variant,
    tint,
    unlockEra: state.eraIndex,
    era: state.eraIndex,
    tier: family.tier,
    tierId: family.id,
    idx: layoutIndex,
    layoutIndex,
    civId: civ.id,
    radius: BUILDING_RULES.placement.footprint,
    grown: true,
    skyIsle: civ.location === 'sky-isle' ? civ.skyIsle : -1,
  };
  state.grownBuildings.push(building);
  state.structures.push({
    id: state.nextStructureId++,
    kind: 'building',
    layoutIndex,
    x: building.x,
    z: building.z,
    civId: civ.id,
    integrity: 1,
    collapsed: false,
    grown: true,
    tier: family.tier,
    tierId: family.id,
    upgradeLeft: 0,
  });
  if (civ.location === 'sky-isle') {
    events.push({
      type: 'chronicle',
      text: civ.name + ' raises a ' + family.name.toLowerCase() + ' house on open ground',
    });
    return true;
  }
  const near = nearestRoadPoint(building.x, building.z, state.roads);
  if (!near || near.dist > BUILDING_RULES.road.clusterGap) {
    const from = near
      ? { id: 'spur', x: near.x, z: near.z }
      : { id: civ.id, x: civ.home.x, z: civ.home.z };
    const dx = building.x - from.x;
    const dz = building.z - from.z;
    const span = Math.hypot(dx, dz) || 1;
    const back = Math.min(houseRoadClearance() + 0.25, Math.max(0, span - 0.4));
    const dest = {
      id: building.id,
      x: building.x - (dx / span) * back,
      z: building.z - (dz / span) * back,
    };
    const road = linkAnchors(from, dest, state.roads.length, state.bridges);
    road.id = 'cluster-' + layoutIndex;
    const houses = layout.buildings.concat(state.grownBuildings);
    detourRoadAroundHouses(road.points, houses);
    const crossed = channelTouch(road.points);
    if (!crossed || road.bridgeIds.length > 0) {
      state.roads.push(road);
      for (const existing of state.roads) detourRoadAroundHouses(existing.points, houses);
    }
  }
  events.push({
    type: 'chronicle',
    text: civ.name + ' raises a ' + family.name.toLowerCase() + ' house on open ground',
  });
  return true;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 */
export function stepSettlement(state, dt, events) {
  if (state.phase !== 'playing') return;
  if (!state.civs) return;
  stepArchitecture(state, dt);
  state.growthTimer -= dt;
  if (state.growthTimer > 0) return;
  state.growthTimer += BUILDING_RULES.growth.interval;
  const rng = { s: state.growthRng | 0 };
  for (const civ of state.civs) tryGrow(state, civ, rng, events);
  state.growthRng = rng.s;
}
