/**
 * Autonomous civilizations: claims, stock, diplomacy, militia, raids.
 * Every tunable number lives in `data/civs.json`. This module draws only on
 * `state.societyRng`, never the citizen generator, and it does not import Three.js.
 */
import civTable from '../data/civs.json' with { type: 'json' };
import disasterTable from '../data/disasters.json' with { type: 'json' };
import { CITIZEN_CAP } from './citizens.js';
import { HISTORY_RULES } from './history.js';
import { createLayout } from './layout.js';
import { clamp } from './math.js';
import { attachPersonas, linkFamily } from './persona.js';
import { rngNext } from './rng.js';
import { nearestRiverSample } from './river.js';
import { inRiverChannel, squadAim } from './routes.js';
import { techDefense, techWarSquadBonus } from './technology.js';
import { PLAZA, clampToIsland } from './terrain.js';

/** @type {typeof civTable} */
export const CIV_RULES = civTable;

const TAU = Math.PI * 2;
const STANCES = new Set(['neutral', 'trade', 'allied', 'war']);

/** Deed kinds a player made against another tribe, worded for a path line. */
const PATH_DEED_WORDS = {
  trade: 'trade',
  steal: 'theft',
  theft: 'theft',
  theft_seen: 'theft',
  burglary: 'burglary',
  burglary_seen: 'burglary',
};

/**
 * @param {number} a
 * @param {number} b
 * @param {number} c
 */
function compass(angle) {
  const dirs = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];
  const wrapped = ((angle % TAU) + TAU) % TAU;
  return dirs[Math.round(wrapped / (Math.PI / 4)) % 8];
}

/**
 * @param {string} a
 * @param {string} b
 */
function orderPair(a, b) {
  return a < b ? [a, b] : [b, a];
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string} id
 */
export function civById(state, id) {
  for (const civ of state.civs) if (civ.id === id) return civ;
  return null;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string} a
 * @param {string} b
 */
export function relationBetween(state, a, b) {
  const [lo, hi] = orderPair(a, b);
  for (const rel of state.relations) if (rel.a === lo && rel.b === hi) return rel;
  return null;
}

/**
 * @param {import('./state.js').SimState} state
 */
function mainCivs(state) {
  return state.civs.filter((civ) => civ.location === 'main-island');
}

/**
 * @param {{ stock: { food: number, wood: number, stone: number, wealth: number } }} civ
 */
function clampStock(civ) {
  const cap = CIV_RULES.stockMax;
  civ.stock.food = clamp(civ.stock.food, 0, cap);
  civ.stock.wood = clamp(civ.stock.wood, 0, cap);
  civ.stock.stone = clamp(civ.stock.stone, 0, cap);
  civ.stock.wealth = clamp(civ.stock.wealth, 0, cap);
}

/**
 * People are bound by roster order so each island tribe has a share of the
 * isle. The walk AI is unchanged. Claims are the ground those tribes contest.
 * @param {import('./state.js').SimState} state
 * @param {{ id: number, civId?: string|null }} citizen
 */
export function bindCitizen(state, citizen) {
  const mains = mainCivs(state);
  if (!mains.length) {
    citizen.civId = null;
    return;
  }
  citizen.civId = mains[(citizen.id - 1) % mains.length].id;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 */
export function wedgeOwner(state, x, z) {
  const mains = mainCivs(state);
  if (!mains.length) return null;
  const ang = Math.atan2(z - PLAZA.z, x - PLAZA.x);
  let best = mains[0];
  let bestD = Infinity;
  for (const civ of mains) {
    const cang = Math.atan2(civ.home.z - PLAZA.z, civ.home.x - PLAZA.x);
    let d = Math.abs(ang - cang);
    if (d > Math.PI) d = TAU - d;
    if (d < bestD) {
      bestD = d;
      best = civ;
    }
  }
  return best.id;
}

/**
 * @param {import('./state.js').SimState} state
 */
function syncPopulations(state) {
  const counts = new Map();
  for (const civ of state.civs) counts.set(civ.id, 0);
  for (const c of state.citizens) {
    if (!c.civId || !counts.has(c.civId)) continue;
    counts.set(c.civId, counts.get(c.civId) + 1);
  }
  const w = CIV_RULES.strength;
  for (const civ of state.civs) {
    if (civ.location === 'main-island' || civ.location === 'sky-isle') {
      const counted = counts.get(civ.id) || 0;
      civ.population = civ.location === 'sky-isle' && counted === 0 ? civ.population : counted;
    }
    civ.strength = civ.population * w.population + civ.stock.food * w.food + civ.stock.wealth * w.wealth;
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} seed
 */
export function attachSocieties(state, seed) {
  const rngSalt = CIV_RULES.rngSalt;
  /** @type {object[]} */
  const civs = [];
  for (const row of CIV_RULES.tribes) {
    const sky = row.location === 'sky-isle';
    const q = sky ? { x: row.home.x, z: row.home.z } : clampToIsland(row.home.x, row.home.z, 4);
    const radius = row.location === 'main-island' ? CIV_RULES.expansion.radius : CIV_RULES.coastRadius;
    civs.push({
      id: row.id,
      name: row.name,
      location: row.location,
      skyIsle: sky ? row.skyIsle : -1,
      banner: { color: row.banner.color, emblem: row.banner.emblem },
      home: { x: q.x, z: q.z },
      claims: [{ x: q.x, z: q.z, radius }],
      stock: {
        food: row.stock.food,
        wood: row.stock.wood,
        stone: row.stock.stone,
        wealth: row.stock.wealth,
      },
      population: sky ? 12 : 0,
      strength: 0,
      morale: CIV_RULES.morale.start,
      raidCool: 0,
    });
  }
  state.civs = civs;
  /** @type {object[]} */
  const relations = [];
  for (let i = 0; i < civs.length; i++) {
    for (let j = i + 1; j < civs.length; j++) {
      const [a, b] = orderPair(civs[i].id, civs[j].id);
      relations.push({
        a,
        b,
        stance: 'neutral',
        score: 0,
        raids: 0,
        skirmishes: 0,
        kills: 0,
        warLeft: 0,
        raidPressure: 0,
        skirmishPressure: 0,
        warCool: 0,
        raidCool: 0,
        skirmishCool: 0,
      });
    }
  }
  relations.sort((p, q) => (p.a === q.a ? (p.b < q.b ? -1 : 1) : (p.a < q.a ? -1 : 1)));
  state.relations = relations;

  const layout = createLayout();
  /** @type {object[]} */
  const structures = [];
  let sid = 1;
  const pushList = (list, kind) => {
    list.forEach((item, layoutIndex) => {
      structures.push({
        id: sid++,
        kind,
        layoutIndex,
        x: item.x,
        z: item.z,
        civId: wedgeOwner(state, item.x, item.z),
        integrity: 1,
        collapsed: false,
      });
    });
  };
  pushList(layout.buildings, 'building');
  pushList(layout.fields, 'field');
  pushList(layout.forestSpots, 'tree');
  state.structures = structures;
  state.squads = [];
  state.disasters = [];
  state.societyRng = (seed + rngSalt) | 0;
  state.civTimer = CIV_RULES.diplomacyInterval;
  state.disasterTimer = disasterTable.firstAfter;
  state.nextSquadId = 1;
  state.nextDisasterId = 1;
  state.quakeShake = 0;
  state.bootPopulation = state.citizens.length;
  for (const c of state.citizens) bindCitizen(state, c);
  attachPersonas(state);
  syncPopulations(state);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string|null} civId
 */
function atWar(state, civId) {
  if (!civId) return false;
  return state.relations.some((rel) => rel.stance === 'war' && (rel.a === civId || rel.b === civId));
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 */
function inDisaster(state, x, z) {
  for (const d of state.disasters) {
    if (Math.hypot(d.x - x, d.z - z) <= d.radius) return true;
  }
  return false;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 */
function repairStructures(state, dt) {
  const rules = CIV_RULES.repair;
  for (const s of state.structures) {
    if (atWar(state, s.civId) || inDisaster(state, s.x, s.z)) continue;
    if (s.collapsed) {
      s.integrity = Math.min(1, s.integrity + rules.ruinPerSecond * dt);
      if (s.integrity >= rules.uncollapseAt) s.collapsed = false;
    } else if (s.integrity < 1) {
      s.integrity = Math.min(1, s.integrity + rules.perSecond * dt);
    }
  }
}

/**
 * @param {{ integrity: number, collapsed: boolean }} structure
 * @param {number} amount
 */
function harmStructure(structure, amount) {
  if (!structure || amount <= 0 || structure.collapsed) return false;
  structure.integrity = Math.max(0, structure.integrity - amount);
  if (structure.integrity <= CIV_RULES.repair.collapseAt) {
    structure.integrity = 0;
    structure.collapsed = true;
    return true;
  }
  return false;
}

/**
 * Spread a hit across the nearest standing buildings so one clash scars a
 * street, and a long war can still bring the nearest house down.
 * @param {import('./state.js').SimState} state
 * @param {string} civId
 * @param {number} x
 * @param {number} z
 * @param {number} amount
 * @param {number} [chip]
 */
function damageFocus(state, civId, x, z, amount, chip = 0) {
  /** @type {object[]} */
  const list = [];
  for (const s of state.structures) {
    if (s.civId !== civId || s.kind !== 'building' || s.collapsed) continue;
    list.push(s);
  }
  list.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  let collapsed = 0;
  if (list[0] && harmStructure(list[0], amount)) collapsed++;
  if (list[1] && chip > 0 && harmStructure(list[1], chip)) collapsed++;
  if (list[2] && chip > 0 && harmStructure(list[2], chip * 0.6)) collapsed++;
  return collapsed;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {number} building
 * @param {number} field
 * @param {number} tree
 */
export function damageAt(state, x, z, radius, building, field, tree) {
  let touched = 0;
  for (const s of state.structures) {
    if (Math.hypot(s.x - x, s.z - z) > radius) continue;
    const amount = s.kind === 'field' ? field : s.kind === 'tree' ? tree : building;
    if (amount <= 0) continue;
    harmStructure(s, amount);
    touched++;
  }
  return touched;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {number} amount
 */
export function repairArea(state, x, z, radius, amount) {
  let n = 0;
  for (const s of state.structures) {
    if (Math.hypot(s.x - x, s.z - z) > radius) continue;
    if (s.collapsed) {
      s.collapsed = false;
      s.integrity = clamp(Math.max(s.integrity, amount), 0, 1);
      n++;
    } else if (s.integrity < 1) {
      s.integrity = Math.min(1, s.integrity + amount);
      n++;
    }
  }
  for (const civ of state.civs) {
    if (civ.location !== 'main-island') continue;
    if (Math.hypot(civ.home.x - x, civ.home.z - z) > radius) continue;
    civ.morale = clamp(civ.morale + CIV_RULES.morale.bless, CIV_RULES.morale.min, CIV_RULES.morale.max);
  }
  return n;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {number} amount
 */
export function chillMood(state, x, z, radius, amount) {
  if (amount === 0) return 0;
  let n = 0;
  for (const c of state.citizens) {
    if (c.skyIsle >= 0) continue;
    if (Math.hypot(c.x - x, c.z - z) > radius) continue;
    c.mood = clamp(c.mood - amount, 5, 100);
    n++;
  }
  return n;
}

/**
 * Casualties come from the defending tribe nearest the clash. Ties break
 * toward a non-player, then the lower citizen id.
 * @param {import('./state.js').SimState} state
 * @param {string} civId
 * @param {object[]} events
 * @param {string} why
 * @param {number} [x]
 * @param {number} [z]
 */
function fellFromCiv(state, civId, events, why, x, z) {
  if (state.elapsed < CIV_RULES.casualtyEarliest) return null;
  let idx = -1;
  let best = Infinity;
  const clashX = Number.isFinite(x) ? x : 0;
  const clashZ = Number.isFinite(z) ? z : 0;
  const ranked = Number.isFinite(x) && Number.isFinite(z);
  for (let i = 0; i < state.citizens.length; i++) {
    const c = state.citizens[i];
    if (c.civId !== civId || c.skyIsle >= 0) continue;
    if (!ranked) {
      if (c.state === 'player') {
        if (idx < 0) idx = i;
        continue;
      }
      idx = i;
      break;
    }
    const d = Math.hypot(c.x - clashX, c.z - clashZ);
    const player = c.state === 'player' ? 1 : 0;
    const bestPlayer = idx >= 0 && state.citizens[idx].state === 'player' ? 1 : 0;
    const better = idx < 0
      || d < best - 1e-9
      || (Math.abs(d - best) <= 1e-9 && player < bestPlayer)
      || (Math.abs(d - best) <= 1e-9 && player === bestPlayer && c.id < state.citizens[idx].id);
    if (!better) continue;
    best = d;
    idx = i;
  }
  if (idx < 0) return null;
  const c = state.citizens[idx];
  state.citizens.splice(idx, 1);
  if (c.id === state.possessedId) {
    state.possessedId = 0;
    state.selectedId = 0;
    state.mode = 'god';
  } else if (c.id === state.selectedId) {
    state.selectedId = 0;
    if (state.mode === 'watch') state.mode = 'god';
  }
  const civ = civById(state, civId);
  if (civ) civ.morale = clamp(civ.morale - CIV_RULES.war.moraleHit, CIV_RULES.morale.min, CIV_RULES.morale.max);
  for (const other of state.citizens) {
    if (other.civId !== civId) continue;
    other.mood = clamp(other.mood - CIV_RULES.war.moraleHit, 5, 100);
  }
  void why;
  return c;
}

/**
 * @param {{ id: string, claims: { radius: number }[] }} civ
 * @param {number} delta
 */
function shiftLargestClaim(civ, delta) {
  let best = null;
  for (const claim of civ.claims) {
    if (!best || claim.radius > best.radius) best = claim;
  }
  if (!best) return 0;
  const before = best.radius;
  const cap = CIV_RULES.expansion.maxRadius;
  best.radius = clamp(best.radius + delta, CIV_RULES.skirmish.minRadius, cap);
  return best.radius - before;
}

/**
 * The player deed still fresh enough to count as the cause of a path turn
 * between the two tribes of a relation, or null. It stays fresh for
 * `HISTORY_RULES.causeWindow` seconds.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} rel
 * @returns {{ name: string, kind: string, word: string, citizenId: number, civId: string }|null}
 */
export function pathCauseFor(state, rel) {
  if (!rel || !Number.isFinite(rel.deedElapsed) || typeof rel.deedKind !== 'string' || !rel.deedName) return null;
  const span = Number(HISTORY_RULES.causeWindow) || 0;
  if (!(span > 0) || state.elapsed - rel.deedElapsed > span) return null;
  return {
    name: rel.deedName,
    kind: rel.deedKind,
    word: PATH_DEED_WORDS[rel.deedKind] || rel.deedKind,
    citizenId: Number.isInteger(rel.deedCitizenId) ? rel.deedCitizenId : 0,
    civId: typeof rel.deedCivId === 'string' ? rel.deedCivId : '',
  };
}

/**
 * Push a chronicle event for a turn in a tribe's path. When a fresh player
 * deed is on the relation, the line names it, gets the actor's `citizenId`
 * and `civId` tags, and carries `path: true` so it joins that tribe's
 * stories in the history ledger.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} rel
 * @param {object[]} events
 * @param {{ type: 'chronicle', text: string }} ev
 */
function pushPath(state, rel, events, ev) {
  const cause = pathCauseFor(state, rel);
  if (cause) {
    ev.text += ' \u2014 after ' + cause.name + '\u2019s ' + cause.word;
    if (cause.citizenId) ev.citizenId = cause.citizenId;
    if (cause.civId) ev.civId = cause.civId;
    ev.path = true;
  }
  events.push(ev);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} rel
 * @param {object[]} events
 * @param {string} text
 * @param {boolean} [useCause] Attach a fresh player deed cause when present.
 */
function endWar(state, rel, events, text, useCause = false) {
  if (rel.stance !== 'war') return;
  if (rel.score < CIV_RULES.truceScore) rel.score = CIV_RULES.truceScore;
  rel.stance = stanceFromScore(rel.score, 'neutral');
  if (rel.stance === 'war') rel.stance = 'neutral';
  rel.warLeft = 0;
  rel.kills = 0;
  rel.warCool = CIV_RULES.war.cooldown || 0;
  state.squads = state.squads.filter((s) => !pairMatches(s, rel) || (s.kind !== 'war' && s.kind !== 'skirmish'));
  const a = civById(state, rel.a);
  const b = civById(state, rel.b);
  const ev = {
    type: 'chronicle',
    text: text || (a && b ? a.name + ' and ' + b.name + ' step back from the fight' : 'A war goes quiet'),
  };
  if (useCause) pushPath(state, rel, events, ev);
  else events.push(ev);
}

/**
 * @param {number} score
 */
function stanceFromScore(score, prev = 'neutral') {
  const band = CIV_RULES.dropBand;
  if (score <= CIV_RULES.warAt) return 'war';
  if (score >= CIV_RULES.alliedAt) return 'allied';
  if (prev === 'allied' && score >= CIV_RULES.alliedAt - band) return 'allied';
  if (score >= CIV_RULES.tradeAt) return 'trade';
  if ((prev === 'trade' || prev === 'allied') && score >= CIV_RULES.tradeAt - band) return 'trade';
  return 'neutral';
}

/**
 * @param {{ fromId: string, toId: string }} squad
 * @param {{ a: string, b: string }} rel
 */
function pairMatches(squad, rel) {
  return (squad.fromId === rel.a && squad.toId === rel.b) || (squad.fromId === rel.b && squad.toId === rel.a);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} from
 * @param {object} to
 * @param {'war'|'skirmish'|'raid'} kind
 * @param {number} members
 * @param {number} [speed]
 */
function spawnSquad(state, from, to, kind, members) {
  if (state.squads.length >= CIV_RULES.health.maxSquads) return null;
  const squad = {
    id: state.nextSquadId++,
    fromId: from.id,
    toId: to.id,
    kind,
    x: from.home.x,
    z: from.home.z,
    tx: to.home.x,
    tz: to.home.z,
    members,
    clashWait: 0,
  };
  state.squads.push(squad);
  return squad;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} rel
 * @param {object[]} events
 */
function startWar(state, rel, events) {
  rel.stance = 'war';
  rel.warLeft = CIV_RULES.war.duration;
  rel.kills = 0;
  const a = civById(state, rel.a);
  const b = civById(state, rel.b);
  if (!a || !b) return;
  const sameLand = a.location === 'main-island' && b.location === 'main-island';
  if (sameLand) {
    const members = CIV_RULES.war.squadMembers + techWarSquadBonus(state);
    spawnSquad(state, a, b, 'war', members);
    spawnSquad(state, b, a, 'war', members);
  }
  pushPath(state, rel, events, {
    type: 'chronicle',
    text: a.name + ' and ' + b.name + ' go to war. Militia take the field',
  });
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} rel
 */
function hasWarSquad(state, rel) {
  return state.squads.some((s) => s.kind === 'war' && pairMatches(s, rel));
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} a
 * @param {object} b
 */
function claimsTouch(a, b) {
  for (const ca of a.claims) {
    for (const cb of b.claims) {
      if (Math.hypot(ca.x - cb.x, ca.z - cb.z) < ca.radius + cb.radius) return true;
    }
  }
  return false;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} a
 * @param {object} b
 */
function claimsNear(a, b, range) {
  for (const ca of a.claims) {
    for (const cb of b.claims) {
      if (Math.hypot(ca.x - cb.x, ca.z - cb.z) < range) return true;
    }
  }
  return false;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} civ
 * @param {{ s: number }} rng
 * @param {object[]} events
 */
function expandCiv(state, civ, rng, events) {
  const rules = CIV_RULES.expansion;
  if (civ.location !== 'main-island') return;
  if (civ.claims.length >= rules.maxClaims) return;
  let rival = null;
  let best = Infinity;
  for (const other of mainCivs(state)) {
    if (other.id === civ.id) continue;
    const d = Math.hypot(other.home.x - civ.home.x, other.home.z - civ.home.z);
    if (d < best) {
      best = d;
      rival = other;
    }
  }
  if (!rival) return;
  const origin = civ.claims[civ.claims.length - 1];
  const base = Math.atan2(rival.home.z - origin.z, rival.home.x - origin.x);
  const ang = base + (rngNext(rng) - 0.5) * rules.jitter;
  const q = clampToIsland(origin.x + Math.cos(ang) * rules.step, origin.z + Math.sin(ang) * rules.step, 6);
  for (const claim of civ.claims) {
    if (Math.hypot(claim.x - q.x, claim.z - q.z) < rules.minSeparation) return;
  }
  civ.claims.push({ x: q.x, z: q.z, radius: rules.radius });
  events.push({
    type: 'chronicle',
    text: civ.name + ' raises a new claim to the ' + compass(ang),
  });
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} from
 * @param {object} to
 * @param {object} rel
 * @param {object[]} events
 */
function launchRaid(state, from, to, rel, events) {
  rel.raidPressure = 0;
  rel.raidCool = CIV_RULES.raid.cooldown || 0;
  from.raidCool = CIV_RULES.raid.cooldown || 0;
  if (from.location === 'sky-isle' || to.location === 'sky-isle') {
    if (!state.vessels) state.vessels = [];
    state.vessels.push({
      id: state.nextVesselId ? state.nextVesselId++ : 1,
      kind: 'airship',
      purpose: 'raid',
      ownerId: from.id,
      fromId: from.id,
      toId: to.id,
      fromIsle: from.skyIsle == null ? -1 : from.skyIsle,
      toIsle: to.skyIsle == null ? -1 : to.skyIsle,
      x: from.home.x,
      y: from.homeY || 8,
      z: from.home.z,
      tx: to.home.x,
      ty: to.homeY || 2,
      tz: to.home.z,
      progress: 0,
      cargo: { food: 0, wood: 0, stone: 0, coin: 0 },
      colonists: 0,
    });
    events.push({
      type: 'chronicle',
      text: from.name + ' sets out to raid ' + to.name,
    });
    return;
  }
  const squad = spawnSquad(state, from, to, 'raid', CIV_RULES.raid.members);
  if (!squad) return;
  events.push({
    type: 'chronicle',
    text: from.name + ' sets out to raid ' + to.name,
  });
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} from
 * @param {object} to
 * @param {object} rel
 * @param {object[]} events
 */
function launchSkirmish(state, from, to, rel, events) {
  rel.skirmishPressure = 0;
  rel.skirmishCool = CIV_RULES.skirmish.cooldown || 0;
  const squad = spawnSquad(state, from, to, 'skirmish', CIV_RULES.skirmish.members);
  if (!squad) return;
  events.push({
    type: 'chronicle',
    text: from.name + ' marches on the ' + to.name + ' border',
  });
}

/**
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {object[]} events
 */
function diplomacyTick(state, rng, events) {
  for (const civ of state.civs) {
    const gain = civ.location === 'main-island' || civ.location === 'sky-isle' ? CIV_RULES.upkeep : CIV_RULES.offIslandUpkeep;
    civ.stock.food += gain.food;
    civ.stock.wood += gain.wood;
    civ.stock.stone += gain.stone;
    civ.stock.wealth += gain.wealth;
    clampStock(civ);
    expandCiv(state, civ, rng, events);
  }

  for (const rel of state.relations) {
    const a = civById(state, rel.a);
    const b = civById(state, rel.b);
    if (!a || !b) continue;
    let delta = CIV_RULES.peaceDrift;
    const bothMain = a.location === 'main-island' && b.location === 'main-island';
    if (bothMain && claimsTouch(a, b)) delta -= CIV_RULES.borderFriction;
    if (a.stock.food < CIV_RULES.foodLow || b.stock.food < CIV_RULES.foodLow) delta -= CIV_RULES.scarcityFriction;
    if (a.stock.food >= CIV_RULES.foodHigh && b.stock.food >= CIV_RULES.foodHigh) delta += CIV_RULES.prosperityGift;
    if (rel.raids > 0) delta -= CIV_RULES.raidMemory;
    rel.score = clamp(rel.score + delta, CIV_RULES.scoreMin, CIV_RULES.scoreMax);

    if (rel.stance === 'war') {
      if (rel.score >= CIV_RULES.warAt + CIV_RULES.truceGap) {
        endWar(state, rel, events, a.name + ' and ' + b.name + ' make a bitter peace', true);
      } else if (!hasWarSquad(state, rel) && rel.warLeft > 0) {
        const sameLand = a.location === 'main-island' && b.location === 'main-island';
        if (sameLand) {
          const members = CIV_RULES.war.squadMembers + techWarSquadBonus(state);
          spawnSquad(state, a, b, 'war', members);
          spawnSquad(state, b, a, 'war', members);
        }
      }
    } else if (rel.score <= CIV_RULES.warAt && state.elapsed >= CIV_RULES.warEarliest && !(rel.warCool > 0)) {
      if (state.relations.filter((r) => r.stance === 'war').length < CIV_RULES.health.maxWars) startWar(state, rel, events);
    } else {
      const next = stanceFromScore(rel.score, rel.stance);
      if (next !== rel.stance && next !== 'war') {
        const prev = rel.stance;
        rel.stance = next;
        if (next === 'allied') pushPath(state, rel, events, { type: 'chronicle', text: a.name + ' and ' + b.name + ' swear an alliance' });
        else if (next === 'trade') pushPath(state, rel, events, { type: 'chronicle', text: a.name + ' and ' + b.name + ' open trade' });
        else if (prev === 'trade' || prev === 'allied') pushPath(state, rel, events, { type: 'chronicle', text: a.name + ' and ' + b.name + ' let their pact lapse' });
      }
    }

    if ((rel.stance === 'trade' || rel.stance === 'allied') && a.stock.food !== b.stock.food) {
      clampStock(a);
      clampStock(b);
    }

    const aSky = a.location === 'sky-isle';
    const bSky = b.location === 'sky-isle';
    const skyMain = aSky !== bSky;
    if (skyMain && rel.stance !== 'allied' && rel.stance !== 'war' && !(rel.raidCool > 0)) {
      rel.raidPressure += CIV_RULES.raid.pressurePerTick;
    }
    if (bothMain && rel.stance !== 'war' && rel.score < CIV_RULES.skirmish.scoreBelow && claimsNear(a, b, CIV_RULES.skirmish.range) && !(rel.skirmishCool > 0)) {
      rel.skirmishPressure += CIV_RULES.skirmish.pressurePerTick;
    }
  }

  for (const off of state.civs) {
    if (off.location !== 'sky-isle') continue;
    if (!state.skyIslesOpen || !state.skyIslesOpen[off.skyIsle]) continue;
    if (state.eraIndex < 3) continue;
    if (off.raidCool > 0) continue;
    /** @type {{ rel: object, other: object }[]} */
    const ready = [];
    for (const rel of state.relations) {
      if (rel.a !== off.id && rel.b !== off.id) continue;
      if (rel.raidPressure < CIV_RULES.raid.pressureAt) continue;
      if (rel.raidCool > 0) continue;
      if (rel.stance === 'allied' || rel.stance === 'war') continue;
      const otherId = rel.a === off.id ? rel.b : rel.a;
      const other = civById(state, otherId);
      if (!other || other.location !== 'main-island') continue;
      ready.push({ rel, other });
    }
    ready.sort((p, q) => (p.other.id < q.other.id ? -1 : 1));
    if (ready.length) launchRaid(state, off, ready[0].other, ready[0].rel, events);
  }

  for (const civ of mainCivs(state)) {
    /** @type {{ rel: object, other: object }[]} */
    const ready = [];
    for (const rel of state.relations) {
      if (rel.a !== civ.id && rel.b !== civ.id) continue;
      if (rel.skirmishPressure < CIV_RULES.skirmish.pressureAt) continue;
      if (rel.skirmishCool > 0) continue;
      if (rel.stance === 'war') continue;
      const otherId = rel.a === civ.id ? rel.b : rel.a;
      const other = civById(state, otherId);
      if (!other || other.location !== 'main-island') continue;
      if (!claimsNear(civ, other, CIV_RULES.skirmish.range)) continue;
      ready.push({ rel, other });
    }
    ready.sort((p, q) => (p.other.id < q.other.id ? -1 : 1));
    if (ready.length) launchSkirmish(state, civ, ready[0].other, ready[0].rel, events);
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} squad
 * @param {object[]} events
 */
export function resolveArrival(state, squad, events) {
  const from = civById(state, squad.fromId);
  const to = civById(state, squad.toId);
  const rel = relationBetween(state, squad.fromId, squad.toId);
  if (!from || !to || !rel) {
    squad.members = 0;
    return;
  }
  if (squad.kind === 'raid') {
    const shield = 1 - techDefense(state);
    const food = Math.min(CIV_RULES.raid.stealFood * shield, to.stock.food);
    to.stock.food -= food;
    from.stock.food += food;
    const wealth = Math.min(CIV_RULES.raid.stealWealth * shield, to.stock.wealth);
    to.stock.wealth -= wealth;
    from.stock.wealth += wealth;
    clampStock(from);
    clampStock(to);
    shiftLargestClaim(to, -CIV_RULES.raid.claimShrink);
    const fell = damageFocus(state, to.id, squad.x, squad.z, CIV_RULES.raid.damage * shield, CIV_RULES.raid.chip * shield);
    rel.raids += 1;
    rel.score = clamp(rel.score - CIV_RULES.raid.scoreHit, CIV_RULES.scoreMin, CIV_RULES.scoreMax);
    events.push({
      type: 'chronicle',
      text: from.name + ' raids ' + to.name + ' — stores are taken' + (fell ? ' and a house falls' : ' and a roof is scarred'),
    });
    events.push({ type: 'fx', kind: 'clash', x: squad.x, z: squad.z, radius: 4 });
  } else if (squad.kind === 'skirmish') {
    const shield = 1 - techDefense(state);
    const food = Math.min(CIV_RULES.skirmish.stealFood * shield, to.stock.food);
    to.stock.food -= food;
    from.stock.food += food;
    clampStock(from);
    clampStock(to);
    shiftLargestClaim(to, -CIV_RULES.skirmish.claimShift);
    shiftLargestClaim(from, CIV_RULES.skirmish.claimShift);
    damageFocus(state, to.id, squad.x, squad.z, CIV_RULES.skirmish.damage * shield, CIV_RULES.skirmish.chip * shield);
    rel.skirmishes += 1;
    rel.score = clamp(rel.score - CIV_RULES.skirmish.scoreHit, CIV_RULES.scoreMin, CIV_RULES.scoreMax);
    events.push({
      type: 'chronicle',
      text: from.name + ' skirmishes on the ' + to.name + ' border. The claim line moves',
    });
    events.push({ type: 'fx', kind: 'clash', x: squad.x, z: squad.z, radius: 3.2 });
  }
  squad.members = 0;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object} squad
 * @param {object|null} foe
 * @param {object[]} events
 */
function resolveClash(state, squad, foe, events) {
  const rel = relationBetween(state, squad.fromId, squad.toId);
  if (!rel || rel.stance !== 'war') {
    squad.members = 0;
    return;
  }
  const defenderId = squad.toId;
  const attacker = civById(state, squad.fromId);
  const defender = civById(state, defenderId);
  let dead = null;
  if (rel.kills < CIV_RULES.war.maxKills) {
    dead = fellFromCiv(state, defenderId, events, 'war', squad.x, squad.z);
    if (dead) rel.kills += 1;
  }
  const shield = 1 - techDefense(state);
  const collapsed = damageFocus(state, defenderId, squad.x, squad.z, CIV_RULES.war.buildingDamage * shield, CIV_RULES.war.chip * shield);
  squad.members -= 1;
  if (foe) foe.members -= 1;
  squad.clashWait = CIV_RULES.war.clashEvery;
  if (foe) foe.clashWait = CIV_RULES.war.clashEvery;
  const who = attacker && defender ? attacker.name + ' and ' + defender.name : 'Two militias';
  const loss = dead ? dead.name + ' falls' : 'the line holds';
  const roof = collapsed ? 'a house collapses' : 'a house is scarred';
  const clash = { type: 'chronicle', text: who + ' clash — ' + loss + ', and ' + roof };
  if (dead) {
    clash.citizenId = dead.id;
    clash.civId = dead.civId;
  }
  events.push(clash);
  events.push({ type: 'fx', kind: 'clash', x: squad.x, z: squad.z, radius: CIV_RULES.war.clashRadius });
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 */
function stepSquads(state, dt, events) {
  const seen = new Set();
  for (const squad of state.squads) {
    if (squad.members <= 0) continue;
    const foe = squad.kind === 'war'
      ? state.squads.find((other) => other !== squad && other.members > 0 && other.kind === 'war' && other.fromId === squad.toId && other.toId === squad.fromId)
      : null;
    if (foe) {
      squad.tx = foe.x;
      squad.tz = foe.z;
    } else if (squad.kind === 'war') {
      const home = civById(state, squad.toId);
      if (home) {
        squad.tx = home.home.x;
        squad.tz = home.home.z;
      }
    }
    const speed = squad.kind === 'war' ? CIV_RULES.war.squadSpeed : squad.kind === 'raid' ? CIV_RULES.raid.speed : CIV_RULES.skirmish.speed;
    const aim = squadAim(squad.x, squad.z, squad.tx, squad.tz, state.roads, state.bridges);
    let dx = aim.x - squad.x;
    let dz = aim.z - squad.z;
    let dist = Math.hypot(dx, dz);
    const step = speed * dt;
    let nx = squad.x;
    let nz = squad.z;
    if (dist <= step || dist < 0.05) {
      nx = aim.x;
      nz = aim.z;
    } else {
      nx = squad.x + (dx / dist) * step;
      nz = squad.z + (dz / dist) * step;
    }
    if (inRiverChannel(nx, nz) && state.bridges && state.bridges.length) {
      const wet = nearestRiverSample(nx, nz);
      const onDeck = state.bridges.some((bridge) => Math.hypot(nx - bridge.x, nz - bridge.z) <= Math.max(3.2, (bridge.span || 8) * 0.5));
      if (!onDeck && wet.dist < wet.halfW * 0.92) {
        const rescue = squadAim(squad.x, squad.z, squad.tx, squad.tz, state.roads, state.bridges);
        dx = rescue.x - squad.x;
        dz = rescue.z - squad.z;
        dist = Math.hypot(dx, dz) || 1;
        nx = squad.x + (dx / dist) * Math.min(step, dist);
        nz = squad.z + (dz / dist) * Math.min(step, dist);
      }
    }
    squad.x = nx;
    squad.z = nz;
    const q = clampToIsland(squad.x, squad.z, 3);
    squad.x = q.x;
    squad.z = q.z;
    if (squad.clashWait > 0) squad.clashWait = Math.max(0, squad.clashWait - dt);
    if (squad.kind === 'raid' || squad.kind === 'skirmish') {
      const home = civById(state, squad.toId);
      const arrive = home ? Math.hypot(squad.x - home.home.x, squad.z - home.home.z) : dist;
      if (arrive <= CIV_RULES.war.arriveRadius) resolveArrival(state, squad, events);
      continue;
    }
    if (squad.kind !== 'war' || squad.clashWait > 0) continue;
    const key = squad.id < (foe ? foe.id : 0) ? squad.id + ':' + (foe ? foe.id : 0) : (foe ? foe.id : 0) + ':' + squad.id;
    if (foe && Math.hypot(squad.x - foe.x, squad.z - foe.z) <= CIV_RULES.war.clashRadius) {
      if (seen.has(key)) continue;
      seen.add(key);
      resolveClash(state, squad, foe, events);
    } else if (!foe) {
      const home = civById(state, squad.toId);
      if (home && Math.hypot(squad.x - home.home.x, squad.z - home.home.z) <= CIV_RULES.war.arriveRadius) {
        resolveClash(state, squad, null, events);
      }
    }
  }
  state.squads = state.squads.filter((s) => s.members > 0);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 */
export function stepCivs(state, dt, events) {
  if (state.phase !== 'playing') return;
  for (const c of state.citizens) {
    if (c.civId) continue;
    bindCitizen(state, c);
    linkFamily(state, c);
  }
  for (const rel of state.relations) {
    if (rel.warCool > 0) rel.warCool = Math.max(0, rel.warCool - dt);
    if (rel.raidCool > 0) rel.raidCool = Math.max(0, rel.raidCool - dt);
    if (rel.skirmishCool > 0) rel.skirmishCool = Math.max(0, rel.skirmishCool - dt);
  }
  for (const civ of state.civs) {
    if (civ.raidCool > 0) civ.raidCool = Math.max(0, civ.raidCool - dt);
  }
  for (const rel of state.relations) {
    if (rel.stance !== 'war') continue;
    rel.warLeft = Math.max(0, rel.warLeft - dt);
    if (rel.warLeft <= 0) {
      const a = civById(state, rel.a);
      const b = civById(state, rel.b);
      endWar(state, rel, events, a && b ? a.name + ' and ' + b.name + ' exhaust the war' : 'A war burns out');
    }
  }
  stepSquads(state, dt, events);
  repairStructures(state, dt);
  state.civTimer -= dt;
  if (state.civTimer <= 0) {
    const rng = { s: state.societyRng | 0 };
    diplomacyTick(state, rng, events);
    state.societyRng = rng.s;
    state.civTimer += CIV_RULES.diplomacyInterval;
  }
  syncPopulations(state);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {object[]} events
 */
export function calmArea(state, x, z, radius, events) {
  const boost = CIV_RULES.intervention.calmScore;
  /** @type {Set<string>} */
  const touched = new Set();
  let broken = 0;
  state.squads = state.squads.filter((s) => {
    if (Math.hypot(s.x - x, s.z - z) > radius) return true;
    touched.add(orderPair(s.fromId, s.toId).join('|'));
    broken++;
    return false;
  });
  let wars = 0;
  for (const rel of state.relations) {
    const a = civById(state, rel.a);
    const b = civById(state, rel.b);
    const key = rel.a + '|' + rel.b;
    const nearHome = (civ) => civ && (Math.hypot(civ.home.x - x, civ.home.z - z) <= radius || civ.claims.some((c) => Math.hypot(c.x - x, c.z - z) <= radius));
    if (!touched.has(key) && !nearHome(a) && !nearHome(b)) continue;
    rel.score = clamp(rel.score + boost, CIV_RULES.scoreMin, CIV_RULES.scoreMax);
    rel.skirmishPressure = 0;
    rel.raidPressure = Math.max(0, rel.raidPressure - 2);
    if (rel.stance === 'war' && rel.score > CIV_RULES.warAt) {
      endWar(state, rel, events, (a && b ? a.name + ' and ' + b.name : 'The fighters') + ' lower their banners under a calm');
      wars++;
    }
  }
  return { broken, wars };
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string} a
 * @param {string} b
 * @param {number} amount
 * @param {object[]} events
 */
function grantPeace(state, a, b, amount, events) {
  const rel = relationBetween(state, a, b);
  if (!rel) return;
  rel.score = clamp(rel.score + amount, CIV_RULES.scoreMin, CIV_RULES.scoreMax);
  if (rel.stance === 'war' && rel.score > CIV_RULES.warAt) {
    const ca = civById(state, rel.a);
    const cb = civById(state, rel.b);
    endWar(state, rel, events, (ca && cb ? ca.name + ' and ' + cb.name : 'A war') + ' breaks under a godly hand');
  }
}

/**
 * Wrath and tools shove, thin, or erase a marching squad.
 * `mode` is `remove`, `damage`, `scatter`, or `pull`.
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {'remove'|'damage'|'scatter'|'pull'} mode
 * @param {object[]} events
 */
export function disruptSquads(state, x, z, radius, mode, events) {
  if (!state.squads) return 0;
  const rng = { s: state.societyRng | 0 };
  let hit = 0;
  /** @type {object[]} */
  const keep = [];
  for (const squad of state.squads) {
    const dist = Math.hypot(squad.x - x, squad.z - z);
    if (dist > radius) {
      keep.push(squad);
      continue;
    }
    hit++;
    if (mode === 'remove') {
      grantPeace(state, squad.fromId, squad.toId, CIV_RULES.intervention.wrathPeace, events);
      continue;
    }
    if (mode === 'damage') {
      squad.members -= CIV_RULES.intervention.lightningMembers;
      if (squad.members <= 0) {
        grantPeace(state, squad.fromId, squad.toId, CIV_RULES.intervention.wrathPeace, events);
        continue;
      }
      keep.push(squad);
      continue;
    }
    if (mode === 'scatter') {
      const away = dist < 0.2 ? rngNext(rng) * TAU : Math.atan2(squad.z - z, squad.x - x);
      const push = CIV_RULES.intervention.quakeScatter * (1 - Math.min(dist, radius) / Math.max(radius, 0.001));
      const q = clampToIsland(squad.x + Math.cos(away) * push, squad.z + Math.sin(away) * push, 3);
      squad.x = q.x;
      squad.z = q.z;
      squad.clashWait = Math.max(squad.clashWait, CIV_RULES.war.clashEvery);
      keep.push(squad);
      continue;
    }
    const pull = CIV_RULES.intervention.magnetPull;
    if (dist > 0.35) {
      const step = Math.min(pull, dist - 0.2);
      const q = clampToIsland(squad.x + ((x - squad.x) / dist) * step, squad.z + ((z - squad.z) / dist) * step, 3);
      squad.x = q.x;
      squad.z = q.z;
    }
    squad.clashWait = Math.max(squad.clashWait, 1);
    keep.push(squad);
  }
  state.squads = keep;
  state.societyRng = rng.s;
  if (hit && mode === 'remove') {
    damageAt(state, x, z, radius, CIV_RULES.intervention.meteorStructure, CIV_RULES.intervention.meteorStructure * 0.5, CIV_RULES.intervention.meteorStructure * 0.35);
    events.push({ type: 'chronicle', text: 'The blast scatters a marching line' });
  }
  return hit;
}

/**
 * Bands from `data/civs.json` `health` plus the food, faith, and mood caps
 * already in the sim. Empty means the world is inside the band.
 * @param {import('./state.js').SimState} state
 * @returns {string[]}
 */
export function bandViolations(state) {
  /** @type {string[]} */
  const out = [];
  const health = CIV_RULES.health;
  const mainPop = state.citizens.filter((c) => c.skyIsle < 0).length;
  const boot = state.bootPopulation || mainPop;
  const minPop = Math.max(health.populationFloor, Math.ceil(boot * health.populationMinFraction - 1e-9));
  if (mainPop < minPop || mainPop > CITIZEN_CAP) out.push('population ' + mainPop);
  if (state.food < 0 || state.food > 120) out.push('food ' + state.food);
  if (state.faith < 0 || state.faith > 100) out.push('faith ' + state.faith);
  let wars = 0;
  for (const rel of state.relations || []) {
    if (!STANCES.has(rel.stance)) out.push('stance ' + rel.stance);
    if (rel.score < CIV_RULES.scoreMin - 1e-6 || rel.score > CIV_RULES.scoreMax + 1e-6) out.push('score ' + rel.score);
    if (rel.stance === 'war') wars++;
  }
  if (wars > health.maxWars) out.push('wars ' + wars);
  if ((state.squads || []).length > health.maxSquads) out.push('squads ' + state.squads.length);
  if ((state.disasters || []).length > health.maxDisasters) out.push('disasters ' + state.disasters.length);
  for (const civ of state.civs || []) {
    for (const key of ['food', 'wood', 'stone', 'wealth']) {
      const value = civ.stock[key];
      if (value < health.stockMin - 1e-6 || value > health.stockMax + 1e-6) out.push(civ.id + ' ' + key + ' ' + value);
    }
    if (civ.morale < CIV_RULES.morale.min - 1e-6 || civ.morale > CIV_RULES.morale.max + 1e-6) out.push(civ.id + ' morale');
    if (civ.population < 0) out.push(civ.id + ' population');
  }
  for (const s of state.structures || []) {
    if (s.integrity < -1e-6 || s.integrity > 1 + 1e-6) out.push('integrity ' + s.id);
  }
  for (const c of state.citizens) {
    if (c.mood < 5 || c.mood > 100) out.push('mood ' + c.id);
  }
  if (state.quakeShake < -1e-6 || state.quakeShake > 2) out.push('shake');
  return out;
}
