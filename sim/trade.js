/**
 * Sky-isle unlocks, boats, airships, trade settlement, and colonization.
 * Every tunable lives in `data/trade.json`. Seeded draws use `state.tradeRng`.
 * This module does not import Three.js.
 */
import tradeTable from '../data/trade.json' with { type: 'json' };
import { makeCitizen } from './citizens.js';
import { linkFamily } from './persona.js';
import { CIV_RULES, civById, relationBetween, resolveArrival } from './civs.js';
import { nearestRiverSample } from './river.js';
import { rngNext } from './rng.js';
import {
  ISLAND_DEFS,
  isleIsOpen,
  poseOn,
  skyClampToIsland,
  skyLocalToWorld,
  skySurfaceAt,
} from './sky.js';
import { techVesselCapacity, techVesselSpeed } from './technology.js';
import { clampToIsland, heightAt } from './terrain.js';

/** @type {typeof tradeTable} */
export const TRADE_RULES = tradeTable;

const GOODS = ['food', 'wood', 'stone'];

/**
 * @param {import('./state.js').SimState} state
 */
export function boatsUnlocked(state) {
  return state.eraIndex >= TRADE_RULES.boatUnlockEra;
}

/**
 * @param {import('./state.js').SimState} state
 */
export function airshipsUnlocked(state) {
  return state.eraIndex >= TRADE_RULES.airshipUnlockEra;
}

/**
 * @param {number} index
 * @param {number} eraIndex
 */
export function isleUnlockedAt(index, eraIndex) {
  const def = ISLAND_DEFS[index];
  if (!def) return false;
  return eraIndex >= def.unlockEra;
}

/**
 * Surface civs share the main isle. Sky civs need an open isle and an airship.
 * @param {import('./state.js').SimState} state
 * @param {object} a
 * @param {object} b
 */
export function civsReachable(state, a, b) {
  if (!a || !b) return false;
  const aSky = a.location === 'sky-isle';
  const bSky = b.location === 'sky-isle';
  if (!aSky && !bSky) return boatsUnlocked(state);
  if (!airshipsUnlocked(state)) return false;
  if (aSky && !isleIsOpen(state, a.skyIsle)) return false;
  if (bSky && !isleIsOpen(state, b.skyIsle)) return false;
  return true;
}

/**
 * Possessed skyway travel. The first isle opens at Bronze and stays unreachable
 * until airships unlock at Iron.
 * @param {import('./state.js').SimState} state
 * @param {number} isle
 */
export function canTravelToIsle(state, isle) {
  if (isle < 0) return true;
  if (!isleIsOpen(state, isle)) return false;
  return airshipsUnlocked(state);
}

/**
 * @param {object} civ
 */
function isleOf(civ) {
  return civ && civ.location === 'sky-isle' ? civ.skyIsle : -1;
}

/**
 * World point a vessel aims at for a civ home.
 * @param {import('./state.js').SimState} state
 * @param {object} civ
 */
export function harborOf(state, civ) {
  if (!civ) return { x: 0, y: 0, z: 0, isle: -1 };
  if (civ.location === 'sky-isle') {
    const pose = poseOn(civ.skyIsle, state);
    const def = ISLAND_DEFS[civ.skyIsle];
    if (!pose || !def) return { x: civ.home.x, y: 0, z: civ.home.z, isle: civ.skyIsle };
    const pad = skyLocalToWorld(civ.skyIsle, def.padLocal.x, def.padLocal.z, pose);
    return { x: pad.x, y: pad.y, z: pad.z, isle: civ.skyIsle };
  }
  const river = nearestRiverSample(civ.home.x, civ.home.z);
  const q = clampToIsland(river.x, river.z, 2.4);
  return { x: q.x, y: heightAt(state, q.x, q.z), z: q.z, isle: -1 };
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} civ
 */
export function refreshSkyHome(state, civ) {
  if (!civ || civ.location !== 'sky-isle' || civ.skyIsle == null || civ.skyIsle < 0) return;
  const def = ISLAND_DEFS[civ.skyIsle];
  const pose = poseOn(civ.skyIsle, state);
  if (!def || !pose) return;
  const home = skyLocalToWorld(civ.skyIsle, def.homeLocal.x, def.homeLocal.z, pose);
  civ.home = { x: home.x, z: home.z };
  civ.homeY = home.y;
  if (civ.claims && civ.claims[0]) {
    civ.claims[0].x = home.x;
    civ.claims[0].z = home.z;
  }
}

/**
 * @param {{ stock: { food: number, wood: number, stone: number, wealth: number } }} civ
 */
function canPay(civ, cost) {
  return civ.stock.food >= cost.food
    && civ.stock.wood >= cost.wood
    && civ.stock.stone >= cost.stone
    && civ.stock.wealth >= cost.wealth;
}

/**
 * @param {{ stock: { food: number, wood: number, stone: number, wealth: number } }} civ
 */
function pay(civ, cost) {
  civ.stock.food -= cost.food;
  civ.stock.wood -= cost.wood;
  civ.stock.stone -= cost.stone;
  civ.stock.wealth -= cost.wealth;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} seed
 */
export function attachTrade(state, seed) {
  state.vessels = [];
  state.tradeRoutes = [];
  state.nextVesselId = 1;
  state.tradeRng = (seed + 16016) | 0;
  state.sailTimer = TRADE_RULES.sailInterval;
  state.skyIslesOpen = [false, false, false, false];
  state.skyIsleBlend = [0, 0, 0, 0];
  state.coloniesFounded = 0;
  state.tradeVoyages = 0;
  for (const civ of state.civs || []) {
    civ.boats = civ.boats || 0;
    civ.airships = civ.airships || 0;
    refreshSkyHome(state, civ);
  }
}

/**
 * Pay the build cost once, then reuse that hull.
 * @param {object} civ
 * @param {'boat'|'airship'} kind
 */
function ensureHull(civ, kind) {
  const key = kind === 'airship' ? 'airships' : 'boats';
  if ((civ[key] || 0) > 0) return true;
  const rules = kind === 'airship' ? TRADE_RULES.airship : TRADE_RULES.boat;
  if (!canPay(civ, rules.buildCost)) return false;
  pay(civ, rules.buildCost);
  civ[key] = 1;
  return true;
}

/**
 * Open every isle whose age has arrived. Spawn founders when their isle opens.
 * @param {import('./state.js').SimState} state
 * @param {object[]} events
 */
export function syncSkyUnlocks(state, events) {
  if (!state.skyIslesOpen) state.skyIslesOpen = [false, false, false, false];
  if (!state.skyIsleBlend) state.skyIsleBlend = [0, 0, 0, 0];
  let any = false;
  for (let i = 0; i < ISLAND_DEFS.length; i++) {
    const open = isleUnlockedAt(i, state.eraIndex);
    if (open && !state.skyIslesOpen[i]) {
      state.skyIslesOpen[i] = true;
      const def = ISLAND_DEFS[i];
      events.push({
        type: 'chronicle',
        text: def.name + ' lifts out of the cloud sea',
      });
      if (def.founder) settleFounder(state, def.founder, events);
    }
    if (state.skyIslesOpen[i]) any = true;
  }
  state.skyOpen = any || state.eraIndex >= 2;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string} civId
 * @param {object[]} events
 */
function settleFounder(state, civId, events) {
  const civ = civById(state, civId);
  if (!civ) return;
  refreshSkyHome(state, civ);
  spawnIsleResidents(state, civ, 12);
  events.push({
    type: 'chronicle',
    text: civ.name + ' raises a settlement on ' + ISLAND_DEFS[civ.skyIsle].name,
  });
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} civ
 * @param {number} count
 */
export function spawnIsleResidents(state, civ, count) {
  const rng = { s: state.tradeRng | 0 };
  const have = state.citizens.filter((c) => c.civId === civ.id && c.skyIsle === civ.skyIsle).length;
  for (let i = have; i < count; i++) {
    const def = ISLAND_DEFS[civ.skyIsle];
    const pose = poseOn(civ.skyIsle, state);
    if (!def || !pose) break;
    const ang = rngNext(rng) * Math.PI * 2;
    const rad = 2.4 + rngNext(rng) * def.r * 0.28;
    const local = skyLocalToWorld(
      civ.skyIsle,
      def.homeLocal.x + Math.cos(ang) * rad,
      def.homeLocal.z + Math.sin(ang) * rad,
      pose,
    );
    const q = skyClampToIsland(civ.skyIsle, local.x, local.z, 2.2, pose);
    const c = makeCitizen(state, rng, { pos: { x: q.x, z: q.z }, role: 'Forager' });
    c.civId = civ.id;
    c.skyIsle = civ.skyIsle;
    c.x = q.x;
    c.z = q.z;
    c.y = skySurfaceAt(civ.skyIsle, c.x, c.z, pose);
    c.lastX = c.x;
    c.lastZ = c.z;
    c.tx = c.x;
    c.tz = c.z;
    c.home = { x: civ.home.x, z: civ.home.z };
    linkFamily(state, c);
  }
  state.tradeRng = rng.s;
  civ.population = state.citizens.filter((c) => c.civId === civ.id).length;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} from
 * @param {object} to
 * @param {'boat'|'airship'} kind
 * @param {'trade'|'colony'} purpose
 */
function launchVessel(state, from, to, kind, purpose) {
  if ((state.vessels || []).length >= TRADE_RULES.maxVessels) return null;
  const rules = kind === 'airship' ? TRADE_RULES.airship : TRADE_RULES.boat;
  if (from.id && !ensureHull(from, kind)) return null;
  const start = harborOf(state, from);
  const end = harborOf(state, to);
  const vessel = {
    id: state.nextVesselId++,
    kind,
    purpose,
    ownerId: from.id,
    fromId: from.id,
    toId: to.id,
    fromIsle: isleOf(from),
    toIsle: isleOf(to),
    x: start.x,
    y: start.y,
    z: start.z,
    tx: end.x,
    ty: end.y,
    tz: end.z,
    progress: 0,
    cargo: { food: 0, wood: 0, stone: 0, coin: 0 },
    colonists: 0,
  };
  if (purpose === 'trade') loadCargo(from, vessel, techVesselCapacity(state, kind, rules.capacity));
  if (purpose === 'colony') vessel.colonists = TRADE_RULES.colony.population;
  state.vessels.push(vessel);
  return vessel;
}

/**
 * Load surplus goods up to capacity. Coin stays 0 until arrival settlement.
 * @param {object} from
 * @param {object} vessel
 * @param {number} capacity
 */
function loadCargo(from, vessel, capacity) {
  let left = capacity;
  for (const key of GOODS) {
    if (left <= 0) break;
    const reserve = key === 'food' ? 8 : 2;
    const take = Math.min(left, Math.max(0, from.stock[key] - reserve));
    if (take <= 0) continue;
    from.stock[key] -= take;
    vessel.cargo[key] += take;
    left -= take;
  }
}

/**
 * Destination buys cargo with wealth. Goods and coin stay conserved.
 * @param {object} from
 * @param {object} to
 * @param {object} vessel
 */
export function settleTrade(from, to, vessel) {
  const price = TRADE_RULES.coinPerGood;
  const cap = CIV_RULES.stockMax;
  let goods = vessel.cargo.food + vessel.cargo.wood + vessel.cargo.stone;
  const affordable = price > 0 ? Math.floor(to.stock.wealth / price) : goods;
  let sell = Math.min(goods, Math.max(0, affordable));
  const sold = { food: 0, wood: 0, stone: 0 };
  for (const key of GOODS) {
    // The buyer only takes what its store can hold. Leftover cargo goes home
    // the same way, and neither side may pass the civilization stock ceiling.
    const room = Math.max(0, cap - to.stock[key]);
    const take = Math.min(vessel.cargo[key], sell, room);
    sold[key] = take;
    sell -= take;
    vessel.cargo[key] -= take;
    to.stock[key] += take;
    from.stock[key] = Math.min(cap, from.stock[key] + vessel.cargo[key]);
    vessel.cargo[key] = 0;
  }
  const coin = (sold.food + sold.wood + sold.stone) * price;
  to.stock.wealth -= coin;
  from.stock.wealth = Math.min(cap, from.stock.wealth + coin);
  vessel.cargo.coin = 0;
  return { sold, coin };
}

/**
 * @param {import('./state.js').SimState} state
 */
function refreshRoutes(state) {
  /** @type {object[]} */
  const routes = [];
  const civs = state.civs || [];
  for (let i = 0; i < civs.length; i++) {
    for (let j = i + 1; j < civs.length; j++) {
      const a = civs[i];
      const b = civs[j];
      const rel = relationBetween(state, a.id, b.id);
      if (!rel || (rel.stance !== 'trade' && rel.stance !== 'allied')) continue;
      if (!civsReachable(state, a, b)) continue;
      const ha = harborOf(state, a);
      const hb = harborOf(state, b);
      routes.push({
        a: a.id,
        b: b.id,
        kind: a.location === 'sky-isle' || b.location === 'sky-isle' ? 'airship' : 'boat',
        ax: ha.x, ay: ha.y, az: ha.z,
        bx: hb.x, by: hb.y, bz: hb.z,
      });
    }
  }
  state.tradeRoutes = routes;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object[]} events
 */
function trySail(state, events) {
  refreshRoutes(state);
  const rng = { s: state.tradeRng | 0 };
  for (const route of state.tradeRoutes) {
    const busy = (state.vessels || []).some((v) => (
      (v.fromId === route.a && v.toId === route.b) || (v.fromId === route.b && v.toId === route.a)
    ));
    if (busy) continue;
    const a = civById(state, route.a);
    const b = civById(state, route.b);
    if (!a || !b) continue;
    const from = a.stock.food + a.stock.wood + a.stock.stone >= b.stock.food + b.stock.wood + b.stock.stone ? a : b;
    const to = from === a ? b : a;
    const vessel = launchVessel(state, from, to, route.kind, 'trade');
    if (!vessel) continue;
    state.tradeVoyages = (state.tradeVoyages || 0) + 1;
    events.push({
      type: 'chronicle',
      text: from.name + ' sends a ' + (route.kind === 'airship' ? 'airship' : 'boat') + ' to ' + to.name,
    });
  }
  tryColonize(state, rng, events);
  state.tradeRng = rng.s;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {object[]} events
 */
function tryColonize(state, rng, events) {
  if (!airshipsUnlocked(state)) return;
  for (let i = 0; i < ISLAND_DEFS.length; i++) {
    if (!isleIsOpen(state, i)) continue;
    if (ISLAND_DEFS[i].founder) continue;
    if ((state.civs || []).some((civ) => civ.skyIsle === i)) continue;
    if ((state.vessels || []).some((v) => v.purpose === 'colony' && v.toIsle === i)) continue;
    const candidates = (state.civs || []).filter((civ) => civ.location === 'main-island');
    candidates.sort((p, q) => (q.population - p.population) || (p.id < q.id ? -1 : 1));
    const from = candidates[0];
    if (!from || !canPay(from, TRADE_RULES.colony.buildCost)) continue;
    if (!ensureHull(from, 'airship')) continue;
    pay(from, TRADE_RULES.colony.buildCost);
    const dest = {
      id: 'colony-' + i,
      name: ISLAND_DEFS[i].name,
      location: 'sky-isle',
      skyIsle: i,
      home: { x: 0, z: 0 },
    };
    refreshSkyHome(state, dest);
    const vessel = launchVessel(state, from, dest, 'airship', 'colony');
    if (!vessel) {
      from.stock.food += TRADE_RULES.colony.buildCost.food;
      from.stock.wood += TRADE_RULES.colony.buildCost.wood;
      from.stock.stone += TRADE_RULES.colony.buildCost.stone;
      from.stock.wealth += TRADE_RULES.colony.buildCost.wealth;
      continue;
    }
    vessel.colonyName = ISLAND_DEFS[i].name;
    vessel.colonyIsle = i;
    vessel.founderId = from.id;
    events.push({
      type: 'chronicle',
      text: from.name + ' sends colonists toward ' + ISLAND_DEFS[i].name,
    });
    void rng;
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} vessel
 * @param {object[]} events
 */
function foundColony(state, vessel, events) {
  const isle = vessel.colonyIsle;
  const def = ISLAND_DEFS[isle];
  if (!def) return;
  const founder = civById(state, vessel.founderId);
  const id = 'colony-' + isle;
  if (civById(state, id)) return;
  const civ = {
    id,
    name: vessel.colonyName || def.name,
    location: 'sky-isle',
    skyIsle: isle,
    banner: founder ? { color: founder.banner.color, emblem: founder.banner.emblem } : { color: '#d8c48a', emblem: 'sun' },
    home: { x: 0, z: 0 },
    claims: [],
    stock: {
      food: TRADE_RULES.colony.stock.food,
      wood: TRADE_RULES.colony.stock.wood,
      stone: TRADE_RULES.colony.stock.stone,
      wealth: TRADE_RULES.colony.stock.wealth,
    },
    population: 0,
    strength: 0,
    morale: 72,
    raidCool: 0,
    boats: 0,
    airships: 0,
  };
  refreshSkyHome(state, civ);
  civ.claims = [{ x: civ.home.x, z: civ.home.z, radius: 18 }];
  state.civs.push(civ);
  for (const other of state.civs) {
    if (other.id === civ.id) continue;
    const a = other.id < civ.id ? other.id : civ.id;
    const b = other.id < civ.id ? civ.id : other.id;
    if (relationBetween(state, a, b)) continue;
    state.relations.push({
      a, b, stance: 'neutral', score: 0, raids: 0, skirmishes: 0, kills: 0,
      warLeft: 0, raidPressure: 0, skirmishPressure: 0, warCool: 0, raidCool: 0, skirmishCool: 0,
    });
  }
  spawnIsleResidents(state, civ, TRADE_RULES.colony.population);
  state.coloniesFounded = (state.coloniesFounded || 0) + 1;
  events.push({
    type: 'chronicle',
    text: (founder ? founder.name : 'A surface tribe') + ' founds a colony on ' + def.name,
  });
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} vessel
 * @param {number} dt
 * @param {object[]} events
 */
function stepVessel(state, vessel, dt, events) {
  const from = civById(state, vessel.fromId) || { home: { x: vessel.x, z: vessel.z }, location: vessel.fromIsle >= 0 ? 'sky-isle' : 'main-island', skyIsle: vessel.fromIsle };
  const to = civById(state, vessel.toId) || {
    home: { x: vessel.tx, z: vessel.tz },
    location: vessel.toIsle >= 0 ? 'sky-isle' : 'main-island',
    skyIsle: vessel.toIsle,
  };
  const start = harborOf(state, from);
  const end = harborOf(state, to);
  vessel.tx = end.x;
  vessel.ty = end.y;
  vessel.tz = end.z;
  const baseSpeed = vessel.kind === 'airship' ? TRADE_RULES.airship.speed : TRADE_RULES.boat.speed;
  const speed = techVesselSpeed(state, vessel.kind, baseSpeed);
  const dist = Math.hypot(end.x - start.x, end.z - start.z) || 1;
  vessel.progress = Math.min(1, vessel.progress + (speed * dt) / dist);
  const t = vessel.progress;
  vessel.x = start.x + (end.x - start.x) * t;
  vessel.z = start.z + (end.z - start.z) * t;
  const cruise = vessel.kind === 'airship' ? Math.max(start.y, end.y) + 10 : Math.max(start.y, end.y) + 0.4;
  vessel.y = start.y + (end.y - start.y) * t + Math.sin(t * Math.PI) * (cruise - (start.y + end.y) * 0.5);
  if (vessel.progress < 1) return false;
  if (vessel.purpose === 'raid') {
    const dest = civById(state, vessel.toId);
    resolveArrival(state, {
      fromId: vessel.fromId,
      toId: vessel.toId,
      kind: 'raid',
      x: dest ? dest.home.x : vessel.x,
      z: dest ? dest.home.z : vessel.z,
      members: 3,
    }, events);
    return true;
  }
  if (vessel.purpose === 'trade') {
    const owner = civById(state, vessel.fromId);
    const dest = civById(state, vessel.toId);
    if (owner && dest) {
      const settled = settleTrade(owner, dest, vessel);
      events.push({
        type: 'chronicle',
        text: owner.name + ' and ' + dest.name + ' settle a cargo of goods for ' + settled.coin + ' coin',
      });
    }
  } else if (vessel.purpose === 'colony') {
    foundColony(state, vessel, events);
  }
  return true;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 */
export function stepSkyBlends(state, dt) {
  if (!state.skyIsleBlend) state.skyIsleBlend = [0, 0, 0, 0];
  if (!state.skyIslesOpen) state.skyIslesOpen = [false, false, false, false];
  let max = 0;
  for (let i = 0; i < 4; i++) {
    if (state.skyIslesOpen[i]) state.skyIsleBlend[i] = Math.min(1, state.skyIsleBlend[i] + dt / 4.2);
    else state.skyIsleBlend[i] = 0;
    if (state.skyIsleBlend[i] > max) max = state.skyIsleBlend[i];
  }
  state.skyBlend = max;
  for (const civ of state.civs || []) refreshSkyHome(state, civ);
}

/**
 * Keep sky residents on their bobbing isle as the pose eases.
 * @param {import('./state.js').SimState} state
 */
export function followSkyResidents(state) {
  for (const c of state.citizens) {
    if (c.skyIsle < 0) continue;
    const pose = poseOn(c.skyIsle, state);
    if (!pose) continue;
    const q = skyClampToIsland(c.skyIsle, c.x, c.z, 1.8, pose);
    c.x = q.x;
    c.z = q.z;
    c.y = skySurfaceAt(c.skyIsle, c.x, c.z, pose);
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 */
export function stepTrade(state, dt, events) {
  if (state.phase !== 'playing') return;
  syncSkyUnlocks(state, events);
  if (!state.vessels) state.vessels = [];
  const keep = [];
  for (const vessel of state.vessels) {
    const arrived = stepVessel(state, vessel, dt, events);
    if (!arrived) keep.push(vessel);
  }
  state.vessels = keep;
  state.sailTimer = (state.sailTimer == null ? TRADE_RULES.sailInterval : state.sailTimer) - dt;
  if (state.sailTimer <= 0) {
    state.sailTimer += TRADE_RULES.sailInterval;
    trySail(state, events);
  }
  refreshRoutes(state);
}

/**
 * Totals used by conservation tests.
 * @param {import('./state.js').SimState} state
 */
export function stockTotals(state) {
  const total = { food: 0, wood: 0, stone: 0, wealth: 0 };
  for (const civ of state.civs || []) {
    total.food += civ.stock.food;
    total.wood += civ.stock.wood;
    total.stone += civ.stock.stone;
    total.wealth += civ.stock.wealth;
  }
  for (const vessel of state.vessels || []) {
    total.food += vessel.cargo.food;
    total.wood += vessel.cargo.wood;
    total.stone += vessel.cargo.stone;
    total.wealth += vessel.cargo.coin;
  }
  return total;
}
