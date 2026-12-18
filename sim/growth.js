import { tierForEra } from './architecture.js';
import { ALTAR, createLayout } from './layout.js';
import { wedgeOwner } from './civs.js';
import { BUILDING_RULES, channelTouch, linkAnchors, nearestRoadPoint } from './routes.js';
import { rngNext } from './rng.js';
import { distToRiver } from './river.js';
import { PLAZA, TREE_POS, clampToIsland, groundHeight, radiusAt, slopeAt } from './terrain.js';

const TAU = Math.PI * 2;

/**
 * @param {number} x
 * @param {number} z
 * @param {{ buildings: object[], fields: object[], forestSpots: object[], sites: object[], bridges: object[] }} world
 */
export function buildingSiteOk(x, z, world) {
  const p = BUILDING_RULES.placement;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const edge = radiusAt(Math.atan2(z, x)) - p.rimMargin;
  if (Math.hypot(x, z) > edge) return false;
  if (slopeAt(x, z) > p.maxSlope) return false;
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
  return true;
}

/**
 * @param {import('./state.js').SimState} state
 */
function worldOf(state) {
  const layout = createLayout();
  return {
    buildings: layout.buildings.concat(state.grownBuildings || []),
    fields: layout.fields,
    forestSpots: layout.forestSpots,
    sites: layout.sites,
    bridges: state.bridges || layout.bridges,
  };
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
 * @param {import('./state.js').SimState} state
 * @param {object} civ
 * @param {{ s: number }} rng
 * @param {object[]} events
 * @param {{ free?: boolean, softCap?: number }} [opts]
 */
export function tryGrow(state, civ, rng, events, opts = {}) {
  const g = BUILDING_RULES.growth;
  if (!civ || civ.location !== 'main-island') return false;
  const layout = createLayout();
  const total = layout.buildings.length + (state.grownBuildings ? state.grownBuildings.length : 0);
  const cap = opts.softCap == null ? g.softCap : opts.softCap;
  if (total >= cap) return false;
  if ((state.citizens ? state.citizens.length : 0) >= g.popSoftCap) return false;
  const owned = (state.grownBuildings || []).filter((b) => b.civId === civ.id).length;
  if (!opts.free && civ.population < g.popPerHouse * (owned + 1)) return false;
  if (!opts.free) {
    if (civ.stock.food - g.foodCost < g.foodReserve) return false;
    if (civ.stock.wood - g.woodCost < g.woodReserve) return false;
    if (civ.stock.stone - g.stoneCost < g.stoneReserve) return false;
  }
  const pad = findPad(state, civ, rng);
  if (!pad) return false;
  if (!opts.free) {
    civ.stock.food -= g.foodCost;
    civ.stock.wood -= g.woodCost;
    civ.stock.stone -= g.stoneCost;
  }
  const family = tierForEra(state.eraIndex);
  const variant = rngNext(rng);
  const tint = rngNext(rng);
  const layoutIndex = layout.buildings.length + state.grownBuildings.length;
  const building = {
    id: 'grown-' + layoutIndex,
    x: pad.x,
    z: pad.z,
    y: groundHeight(pad.x, pad.z),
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
  });
  const near = nearestRoadPoint(building.x, building.z, state.roads);
  if (!near || near.dist > BUILDING_RULES.road.clusterGap) {
    const from = near
      ? { id: 'spur', x: near.x, z: near.z }
      : { id: civ.id, x: civ.home.x, z: civ.home.z };
    const road = linkAnchors(from, { id: building.id, x: building.x, z: building.z }, state.roads.length, state.bridges);
    road.id = 'cluster-' + layoutIndex;
    const crossed = channelTouch(road.points);
    if (!crossed || road.bridgeIds.length > 0) state.roads.push(road);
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
  state.growthTimer -= dt;
  if (state.growthTimer > 0) return;
  state.growthTimer += BUILDING_RULES.growth.interval;
  const rng = { s: state.growthRng | 0 };
  for (const civ of state.civs) tryGrow(state, civ, rng, events);
  state.growthRng = rng.s;
}
