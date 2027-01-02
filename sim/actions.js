/**
 * Citizen action catalog and shared action doorway.
 * `data/actions.json` lists what any citizen can do. The AI work routine and
 * the possessed citizen both reach the same `performAction`: the AI through
 * `stepCitizens`, the player through the `act` command. Every ready action
 * has a real effect on state. Every number an action uses lives in the table
 * as an `[OWNER DECISION]` placeholder.
 */
import actionsTable from '../data/actions.json' with { type: 'json' };
import aiActionsTable from '../data/ai-actions.json' with { type: 'json' };
import careersTable from '../data/careers.json' with { type: 'json' };
import relationshipsTable from '../data/relationships.json' with { type: 'json' };
import { applyCallingYield } from './callings.js';
import { CIV_RULES, civById, relationBetween } from './civs.js';
import { applyDeed, campaignBonusFor, voteWeightFor } from './consequences.js';
import { sendToLeisure, sendToSleep, sendToWork, talk } from './citizens.js';
import { tryGrow } from './growth.js';
import { applyBonus, findInstitution } from './institutions.js';
import { clamp } from './math.js';
import { remember } from './persona.js';
import { rngNext } from './rng.js';

/** Action rows from `data/actions.json`. */
export const CITIZEN_ACTIONS = actionsTable.actions;

/** Trade table from `data/careers.json`. */
export const CAREER_RULES = careersTable;

/** Bond table from `data/relationships.json`. */
export const RELATIONSHIP_RULES = relationshipsTable;

/** AI choice table from `data/ai-actions.json`. */
export const AI_CHOICE_RULES = aiActionsTable;

/** Effect names `performAction` knows how to run. */
const EFFECTS = new Set(['work', 'talk', 'sleep', 'leisure', 'build', 'trade', 'steal', 'campaign', 'vote', 'vocation', 'befriend', 'theft', 'burglary']);

/** Stock keys a tribe can hold. */
const STOCK_KEYS = new Set(['food', 'wood', 'stone', 'wealth']);

/**
 * Look up one trade row by id.
 * @param {unknown} id
 * @returns {Record<string, any>|null}
 */
export function careerOf(id) {
  if (typeof id !== 'string') return null;
  for (const row of CAREER_RULES.careers) {
    if (row.id === id) return row;
  }
  return null;
}

/**
 * The trade an AI citizen's calling maps to, or null when none maps. The
 * role lists live on each career row in `data/careers.json`.
 * @param {unknown} role
 * @returns {Record<string, any>|null}
 */
export function careerForRole(role) {
  if (typeof role !== 'string' || !role) return null;
  for (const row of CAREER_RULES.careers) {
    if (Array.isArray(row.roles) && row.roles.includes(role)) return row;
  }
  return null;
}

/**
 * Remember which possessed deed last changed a pair's relation so a later
 * war, peace, or pact in the same pair can be recorded as its consequence.
 * AI deeds and gods do not set a cause.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>|null} rel
 * @param {string} kind
 */
function notePathCause(state, citizen, rel, kind) {
  if (!rel || !citizen || citizen.state !== 'player') return;
  rel.deedCitizenId = citizen.id;
  rel.deedName = citizen.name;
  rel.deedCivId = typeof citizen.civId === 'string' ? citizen.civId : '';
  rel.deedKind = kind;
  rel.deedElapsed = state.elapsed;
}

/**
 * One side of a bond score between two citizens, or `0` when unset.
 * @param {Record<string, any>|null|undefined} citizen
 * @param {number} otherId
 * @returns {number}
 */
export function bondFor(citizen, otherId) {
  if (!citizen || !citizen.bonds || typeof citizen.bonds !== 'object') return 0;
  const value = Number(citizen.bonds[String(otherId)]);
  return Number.isFinite(value) ? value : 0;
}

/**
 * Raise the mutual bond between two citizens, clamped to the table cap.
 * @param {Record<string, any>} a
 * @param {Record<string, any>} b
 * @param {number} amount
 * @returns {number} the new bond
 */
function addBond(a, b, amount) {
  if (!a || !b || a.id === b.id) return 0;
  if (!a.bonds || typeof a.bonds !== 'object') a.bonds = {};
  if (!b.bonds || typeof b.bonds !== 'object') b.bonds = {};
  const cap = Number(RELATIONSHIP_RULES.max) || 20;
  const next = clamp((Number(a.bonds[String(b.id)]) || 0) + (Number(amount) || 0), 0, cap);
  a.bonds[String(b.id)] = next;
  b.bonds[String(a.id)] = next;
  return next;
}

/**
 * Announce a new friendship once when a bond reaches `friendAt`.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} a
 * @param {Record<string, any>} b
 * @param {number} before
 * @param {number} after
 * @param {object[]} events
 * @returns {boolean}
 */
function noteFriendship(state, a, b, before, after, events) {
  const at = Number(RELATIONSHIP_RULES.friendAt) || 0;
  if (!(at > 0) || before >= at || after < at) return false;
  const line = a.name + ' and ' + b.name + ' become friends';
  if (events) events.push(deed(a, line));
  remember(a, { kind: 'friend', day: state.day, elapsed: state.elapsed, text: line });
  remember(b, { kind: 'friend', day: state.day, elapsed: state.elapsed, text: line });
  return true;
}

/**
 * Nearest other main-isle citizen within reach (ties to the lowest id).
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {number} reach
 * @returns {Record<string, any>|null}
 */
function nearestOther(state, citizen, reach) {
  let best = null;
  let bestDist = Infinity;
  for (const c of state.citizens) {
    if (c.id === citizen.id || c.skyIsle >= 0) continue;
    const dist = Math.hypot(c.x - citizen.x, c.z - citizen.z);
    if (dist > reach) continue;
    if (dist < bestDist || (dist === bestDist && (!best || c.id < best.id))) {
      bestDist = dist;
      best = c;
    }
  }
  return best;
}

/**
 * Main-isle citizens other than the actor who can see a crime point.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} actor
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @returns {Record<string, any>[]}
 */
function witnessesNear(state, actor, x, z, radius) {
  /** @type {Record<string, any>[]} */
  const out = [];
  for (const c of state.citizens) {
    if (c.id === actor.id || c.skyIsle >= 0) continue;
    if (Math.hypot(c.x - x, c.z - z) <= radius) out.push(c);
  }
  return out;
}

/**
 * @param {unknown} id
 * @returns {Record<string, any>|null}
 */
export function findAction(id) {
  if (typeof id !== 'string') return null;
  for (const action of CITIZEN_ACTIONS) {
    if (action.id === id) return action;
  }
  return null;
}

/**
 * Check whether a citizen can take this action right now.
 * @param {Record<string, any>|null|undefined} citizen
 * @param {unknown} id
 * @returns {{ ok: boolean, reason: string|null, action: Record<string, any>|null }}
 */
export function canAct(citizen, id) {
  const action = findAction(id);
  if (!action) return { ok: false, reason: 'bad-action', action: null };
  if (!citizen) return { ok: false, reason: 'no-citizen', action };
  if (!action.ready) return { ok: false, reason: 'not-ready', action };
  if (action.effect === 'work' && citizen.skyIsle >= 0) return { ok: false, reason: 'on-sky-isle', action };
  if (typeof action.effect !== 'string' || !EFFECTS.has(action.effect)) return { ok: false, reason: 'no-effect', action };
  return { ok: true, reason: null, action };
}

/**
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 */
function tribeOf(state, citizen) {
  if (!citizen || !citizen.civId || !Array.isArray(state.civs)) return null;
  return civById(state, citizen.civId);
}

/**
 * @param {Record<string, any>} action
 * @param {object[]} events
 * @param {string} reason
 * @param {string} text
 */
function refuse(action, events, reason, text) {
  events.push({ type: 'toast', text });
  return { ok: true, applied: false, reason, action };
}

/**
 * Build a chronicle row tagged with the citizen whose deed it is.
 * @param {Record<string, any>} citizen
 * @param {string} text
 */
function deed(citizen, text) {
  const ev = { type: 'chronicle', text, citizenId: citizen.id };
  if (typeof citizen.civId === 'string' && citizen.civId) ev.civId = citizen.civId;
  return ev;
}

/**
 * @param {Record<string, any>|null} citizen
 * @param {number} amount
 */
function liftMood(citizen, amount) {
  if (!citizen || !(amount > 0)) return;
  citizen.mood = clamp(citizen.mood + amount, 5, 100);
}

/**
 * Move goods between two tribe stocks, limited by what the receiver can hold.
 * @param {Record<string, any>} from
 * @param {Record<string, any>} to
 * @param {string} key
 * @param {number} amount
 * @returns {number} units actually moved
 */
function moveStock(from, to, key, amount) {
  const room = Math.max(0, CIV_RULES.stockMax - to.stock[key]);
  const moved = Math.min(amount, from.stock[key], room);
  if (!(moved > 0)) return 0;
  from.stock[key] -= moved;
  to.stock[key] += moved;
  return moved;
}

/**
 * The newest institution a tribe has founded, or null.
 * @param {import('./state.js').SimState} state
 * @param {string} civId
 */
function latestInstitution(state, civId) {
  if (!Array.isArray(state.institutions)) return null;
  let newest = null;
  for (const row of state.institutions) {
    if (row.civId === civId) newest = row;
  }
  return newest;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string} civId
 * @param {number} id
 */
function livingMember(state, civId, id) {
  if (!id) return null;
  for (const c of state.citizens) {
    if (c.id === id && c.civId === civId) return c;
  }
  return null;
}

/**
 * @param {string} kind
 */
function bodyLabel(kind) {
  const row = findInstitution(kind);
  return row ? row.label : kind;
}

/**
 * Build a house for the citizen's tribe, paid from tribe stock.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>} action
 * @param {{ s: number }} rng
 * @param {object[]} events
 */
function doBuild(state, citizen, action, rng, events) {
  const civ = tribeOf(state, citizen);
  if (!civ) return refuse(action, events, 'no-civ', citizen.name + ' has no tribe to build for');
  const raw = action.cost || {};
  const cost = { food: Number(raw.food) || 0, wood: Number(raw.wood) || 0, stone: Number(raw.stone) || 0 };
  // The house goes through the same legal-pad search, stock reserves, and
  // soft cap as organic growth. Only the per-house population gate is skipped:
  // an action build is paid labour with real stock.
  const raised = tryGrow(state, civ, rng, [], { cost, ignorePop: true });
  if (!raised) return refuse(action, events, 'no-site', 'No open ground or spare stock to build a house');
  liftMood(citizen, Number(action.mood) || 0);
  const line = citizen.name + ' ' + action.text + ' — ' + civ.name;
  events.push(deed(citizen, line));
  remember(citizen, { kind: 'build', day: state.day, elapsed: state.elapsed, text: line });
  applyDeed(state, citizen, 'build', events);
  return { ok: true, applied: true, reason: null, action };
}

/**
 * Trade goods for goods with another tribe. Coin and goods move between the
 * two real stocks and the pair's relation score warms a little.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>} action
 * @param {{ s: number }} rng
 * @param {object[]} events
 */
function doTrade(state, citizen, action, rng, events) {
  const civ = tribeOf(state, citizen);
  if (!civ) return refuse(action, events, 'no-civ', citizen.name + ' has no tribe to trade for');
  const giveGood = action.give && action.give.good;
  const getGood = action.get && action.get.good;
  const giveAmount = Number(action.give && action.give.amount) || 0;
  const getAmount = Number(action.get && action.get.amount) || 0;
  if (!STOCK_KEYS.has(giveGood) || !STOCK_KEYS.has(getGood) || giveGood === getGood || !(giveAmount > 0) || !(getAmount > 0)) {
    return refuse(action, events, 'bad-trade', 'No one will take that trade');
  }
  if (civ.stock[giveGood] < giveAmount) {
    return refuse(action, events, 'no-stock', civ.name + ' has no ' + giveGood + ' to trade');
  }
  const cap = CIV_RULES.stockMax;
  const partners = state.civs.filter((c) => (
    c.id !== civ.id
    && c.location === civ.location
    && c.stock[getGood] >= getAmount
    && c.stock[giveGood] + giveAmount <= cap
    && civ.stock[getGood] + getAmount <= cap
  ));
  if (!partners.length) return refuse(action, events, 'no-partner', 'No trade can clear today');
  const partner = partners[(rngNext(rng) * partners.length) | 0];
  civ.stock[giveGood] -= giveAmount;
  partner.stock[giveGood] += giveAmount;
  partner.stock[getGood] -= getAmount;
  civ.stock[getGood] += getAmount;
  const rel = relationBetween(state, civ.id, partner.id);
  if (rel) {
    rel.score = clamp(rel.score + (Number(action.relationGain) || 0), CIV_RULES.scoreMin, CIV_RULES.scoreMax);
    notePathCause(state, citizen, rel, 'trade');
  }
  liftMood(citizen, Number(action.mood) || 0);
  const line = citizen.name + ' ' + action.text + ' — ' + giveAmount + ' ' + giveGood + ' for ' + getAmount + ' ' + getGood + ' with ' + partner.name;
  events.push(deed(citizen, line));
  remember(citizen, { kind: 'trade', day: state.day, elapsed: state.elapsed, text: line });
  applyDeed(state, citizen, 'trade', events);
  return { ok: true, applied: true, reason: null, action };
}

/**
 * Steal real food and coin from another tribe. The victim's pair relation
 * score drops, which can push the pair toward war.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>} action
 * @param {{ s: number }} rng
 * @param {object[]} events
 */
function doSteal(state, citizen, action, rng, events) {
  const civ = tribeOf(state, citizen);
  if (!civ) return refuse(action, events, 'no-civ', citizen.name + ' has no tribe to bring the loot to');
  const cap = CIV_RULES.stockMax;
  const wantFood = Math.max(0, Number(action.food) || 0);
  const wantWealth = Math.max(0, Number(action.wealth) || 0);
  const targets = state.civs.filter((c) => (
    c.id !== civ.id
    && c.location === civ.location
    && (Math.min(wantFood, c.stock.food, cap - civ.stock.food) > 0
      || Math.min(wantWealth, c.stock.wealth, cap - civ.stock.wealth) > 0)
  ));
  if (!targets.length) return refuse(action, events, 'nothing-to-steal', 'Nothing nearby is worth stealing');
  const target = targets[(rngNext(rng) * targets.length) | 0];
  const tookFood = moveStock(target, civ, 'food', wantFood);
  const tookWealth = moveStock(target, civ, 'wealth', wantWealth);
  if (!(tookFood > 0) && !(tookWealth > 0)) return refuse(action, events, 'nothing-to-steal', 'Nothing nearby is worth stealing');
  const rel = relationBetween(state, civ.id, target.id);
  if (rel) {
    rel.score = clamp(rel.score - (Number(action.relationHit) || 0), CIV_RULES.scoreMin, CIV_RULES.scoreMax);
    notePathCause(state, citizen, rel, 'steal');
  }
  liftMood(citizen, Number(action.mood) || 0);
  const bits = [];
  if (tookFood > 0) bits.push(tookFood + ' food');
  if (tookWealth > 0) bits.push(tookWealth + ' coin');
  const line = citizen.name + ' steals ' + bits.join(' and ') + ' from ' + target.name;
  events.push(deed(citizen, line));
  remember(citizen, { kind: 'steal', day: state.day, elapsed: state.elapsed, text: line });
  applyDeed(state, citizen, 'steal', events);
  return { ok: true, applied: true, reason: null, action };
}

/**
 * Campaign for the tribe's newest civic body. Support builds until the
 * campaigner takes office as that body's holder.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>} action
 * @param {object[]} events
 */
function doCampaign(state, citizen, action, events) {
  const row = latestInstitution(state, citizen.civId);
  if (!row) return refuse(action, events, 'no-institution', 'No civic body to campaign in yet');
  const label = bodyLabel(row.kind);
  const gain = Math.max(0, (Number(action.support) || 1) + campaignBonusFor(citizen));
  if (gain > 0) {
    row.support = (row.support || 0) + gain;
    row.campaignerId = citizen.id;
  } else {
    row.support = row.support || 0;
  }
  liftMood(citizen, Number(action.mood) || 0);
  const need = Math.max(1, Number(action.officeAt) || 1);
  let line;
  if (row.support >= need) {
    row.support = 0;
    row.holderId = citizen.id;
    liftMood(citizen, Number(action.officeMood) || 0);
    const civ = tribeOf(state, citizen);
    line = citizen.name + ' takes office in the ' + label + (civ ? ' of ' + civ.name : '');
  } else {
    line = citizen.name + ' campaigns for the ' + label;
  }
  events.push(deed(citizen, line));
  remember(citizen, { kind: 'campaign', day: state.day, elapsed: state.elapsed, text: line });
  applyDeed(state, citizen, 'campaign', events);
  return { ok: true, applied: true, reason: null, action };
}

/**
 * Vote in the tribe's newest civic body. Ballots build toward a quorum; at
 * quorum the current campaigner (or the sitting holder) is confirmed in
 * office and the tribe's mood lifts.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>} action
 * @param {object[]} events
 */
function doVote(state, citizen, action, events) {
  const row = latestInstitution(state, citizen.civId);
  if (!row) return refuse(action, events, 'no-institution', 'No civic body to vote in yet');
  const label = bodyLabel(row.kind);
  row.votes = (row.votes || 0) + voteWeightFor(citizen);
  liftMood(citizen, Number(action.mood) || 0);
  const quorum = Math.max(1, Number(action.quorum) || 1);
  let line = citizen.name + ' ' + action.text + ' — ' + label;
  if (row.votes >= quorum) {
    let winner = livingMember(state, citizen.civId, row.campaignerId);
    if (!winner) winner = livingMember(state, citizen.civId, row.holderId);
    if (!winner) winner = citizen;
    row.holderId = winner.id;
    row.votes = 0;
    row.support = 0;
    const members = state.citizens.filter((c) => c.civId === citizen.civId);
    for (const member of members) liftMood(member, Number(action.officeMood) || 0);
    line = citizen.name + ' votes in the ' + label + ' — ' + winner.name + ' is confirmed in office';
  }
  events.push(deed(citizen, line));
  remember(citizen, { kind: 'vote', day: state.day, elapsed: state.elapsed, text: line });
  applyDeed(state, citizen, 'vote', events);
  return { ok: true, applied: true, reason: null, action };
}

/**
 * Pick up a trade (or cycle to the next one when no explicit career is given).
 * The trade is worked through the shared `work` action loop.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>} action
 * @param {{ career?: string }} opts
 * @param {object[]} events
 */
function doVocation(state, citizen, action, opts, events) {
  const list = CAREER_RULES.careers;
  if (!Array.isArray(list) || !list.length) return refuse(action, events, 'no-careers', 'No trades are open today');
  const wanted = opts && typeof opts.career === 'string' ? opts.career : '';
  let job = wanted ? careerOf(wanted) : null;
  if (wanted && !job) return refuse(action, events, 'bad-career', 'No such trade: ' + wanted);
  if (!job) {
    const idx = list.findIndex((row) => row.id === citizen.career);
    job = list[(idx + 1) % list.length];
  }
  citizen.career = job.id;
  citizen.careerProgress = 0;
  if (!Number.isFinite(citizen.careerJobs)) citizen.careerJobs = 0;
  liftMood(citizen, Number(action.mood) || 0);
  const line = citizen.name + ' takes up the trade of ' + job.label;
  events.push(deed(citizen, line));
  remember(citizen, { kind: 'vocation', day: state.day, elapsed: state.elapsed, text: line });
  applyDeed(state, citizen, 'vocation', events);
  return { ok: true, applied: true, reason: null, action };
}

/**
 * Share time with a neighbour to build a mutual bond.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>} action
 * @param {object[]} events
 */
function doBefriend(state, citizen, action, events) {
  const other = nearestOther(state, citizen, Number(action.reach) || 4.5);
  if (!other) return refuse(action, events, 'no-one-nearby', 'No one is close enough to talk with');
  const before = bondFor(citizen, other.id);
  const bond = addBond(citizen, other, Number(RELATIONSHIP_RULES.befriendBond) || 1);
  liftMood(citizen, Number(action.mood) || 0);
  liftMood(other, Number(action.mood) || 0);
  const line = citizen.name + ' ' + action.text + ' — ' + other.name + ' (bond ' + bond + ')';
  events.push(deed(citizen, line));
  remember(citizen, { kind: 'befriend', day: state.day, elapsed: state.elapsed, text: line });
  remember(other, { kind: 'befriend', day: state.day, elapsed: state.elapsed, text: line });
  noteFriendship(state, citizen, other, before, bond, events);
  applyDeed(state, citizen, 'befriend', events);
  return { ok: true, applied: true, reason: null, action };
}

/**
 * Steal food and coin from a nearby citizen of another tribe. Nearby
 * bystanders see the crime; a seen theft is a harsher deed.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>} action
 * @param {object[]} events
 */
function doTheft(state, citizen, action, events) {
  const civ = tribeOf(state, citizen);
  if (!civ) return refuse(action, events, 'no-civ', citizen.name + ' has no tribe to bring the loot to');
  const reach = Number(action.reach) || 4.5;
  let victim = null;
  let best = Infinity;
  for (const c of state.citizens) {
    if (c.id === citizen.id || c.skyIsle >= 0) continue;
    if (c.civId === citizen.civId) continue;
    const d = Math.hypot(c.x - citizen.x, c.z - citizen.z);
    if (d <= reach && d < best) {
      best = d;
      victim = c;
    }
  }
  if (!victim) return refuse(action, events, 'no-mark', 'No neighbour from another tribe is close enough');
  const target = civById(state, victim.civId);
  if (!target) return refuse(action, events, 'no-mark', 'No neighbour from another tribe is close enough');
  const tookFood = moveStock(target, civ, 'food', Number(action.food) || 0);
  const tookWealth = moveStock(target, civ, 'wealth', Number(action.wealth) || 0);
  if (!(tookFood > 0) && !(tookWealth > 0)) return refuse(action, events, 'nothing-to-steal', 'Nothing nearby is worth stealing');
  const witnesses = witnessesNear(state, citizen, citizen.x, citizen.z, Number(action.witnessRadius) || 0);
  const seen = witnesses.length > 0;
  const rel = relationBetween(state, civ.id, target.id);
  if (rel) {
    rel.score = clamp(rel.score - (Number(action.relationHit) || 0), CIV_RULES.scoreMin, CIV_RULES.scoreMax);
    notePathCause(state, citizen, rel, seen ? 'theft_seen' : 'theft');
  }
  const bits = [];
  if (tookFood > 0) bits.push(tookFood + ' food');
  if (tookWealth > 0) bits.push(tookWealth + ' coin');
  const line = citizen.name + ' steals ' + bits.join(' and ') + ' from ' + victim.name + (seen ? ' — seen by ' + witnesses.length + (witnesses.length === 1 ? ' witness' : ' witnesses') : ' — unseen');
  events.push(deed(citizen, line));
  remember(citizen, { kind: 'theft', day: state.day, elapsed: state.elapsed, text: line });
  if (seen) {
    for (const w of witnesses) {
      w.mood = clamp(w.mood + (Number(action.witnessMood) || 0), 5, 100);
      remember(w, { kind: 'witness', day: state.day, elapsed: state.elapsed, text: 'Saw ' + citizen.name + ' steal from ' + victim.name });
    }
    events.push({ type: 'toast', text: 'Theft witnessed — ' + citizen.name + ' is marked', tone: 'fire' });
  }
  liftMood(citizen, Number(action.mood) || 0);
  applyDeed(state, citizen, seen ? 'theft_seen' : 'theft', events);
  return { ok: true, applied: true, reason: null, action };
}

/**
 * Break into another tribe's house and take food and coin. Nearby bystanders
 * see the crime; a seen burglary is a harsher deed.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>} action
 * @param {object[]} events
 */
function doBurglary(state, citizen, action, events) {
  const civ = tribeOf(state, citizen);
  if (!civ) return refuse(action, events, 'no-civ', citizen.name + ' has no tribe to bring the loot to');
  const search = Number(action.searchRadius) || 16;
  let house = null;
  let best = Infinity;
  for (const s of state.structures || []) {
    if (!s || s.kind !== 'building' || s.collapsed) continue;
    if (!s.civId || s.civId === citizen.civId) continue;
    const d = Math.hypot(s.x - citizen.x, s.z - citizen.z);
    if (d <= search && d < best) {
      best = d;
      house = s;
    }
  }
  if (!house) return refuse(action, events, 'no-house', 'No other tribe\u2019s house is in reach');
  const target = civById(state, house.civId);
  if (!target) return refuse(action, events, 'no-house', 'No other tribe\u2019s house is in reach');
  const tookFood = moveStock(target, civ, 'food', Number(action.food) || 0);
  const tookWealth = moveStock(target, civ, 'wealth', Number(action.wealth) || 0);
  if (!(tookFood > 0) && !(tookWealth > 0)) return refuse(action, events, 'nothing-to-steal', 'Nothing in that house is worth taking');
  const witnesses = witnessesNear(state, citizen, house.x, house.z, Number(action.witnessRadius) || 0);
  const seen = witnesses.length > 0;
  const rel = relationBetween(state, civ.id, target.id);
  if (rel) {
    rel.score = clamp(rel.score - (Number(action.relationHit) || 0), CIV_RULES.scoreMin, CIV_RULES.scoreMax);
    notePathCause(state, citizen, rel, seen ? 'burglary_seen' : 'burglary');
  }
  const bits = [];
  if (tookFood > 0) bits.push(tookFood + ' food');
  if (tookWealth > 0) bits.push(tookWealth + ' coin');
  const line = citizen.name + ' burgles ' + bits.join(' and ') + ' from a ' + target.name + ' house' + (seen ? ' — seen by ' + witnesses.length + (witnesses.length === 1 ? ' witness' : ' witnesses') : ' — unseen');
  events.push(deed(citizen, line));
  remember(citizen, { kind: 'burglary', day: state.day, elapsed: state.elapsed, text: line });
  if (seen) {
    for (const w of witnesses) {
      w.mood = clamp(w.mood + (Number(action.witnessMood) || 0), 5, 100);
      remember(w, { kind: 'witness', day: state.day, elapsed: state.elapsed, text: 'Saw ' + citizen.name + ' rob a ' + target.name + ' house' });
    }
    events.push({ type: 'toast', text: 'Burglary witnessed — ' + citizen.name + ' is marked', tone: 'fire' });
  }
  liftMood(citizen, Number(action.mood) || 0);
  applyDeed(state, citizen, seen ? 'burglary_seen' : 'burglary', events);
  return { ok: true, applied: true, reason: null, action };
}

/**
 * Apply one action for a citizen. Only ready effects run; planned ones
 * return `applied: false` with `not-ready`. Events are pushed for the view.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {unknown} id
 * @param {{ s: number }} rng Citizen generator the work picker draws from.
 * @param {object[]} events
 * @param {{ career?: string }} [opts] Extra choice for `vocation` (explicit trade id).
 * @returns {{ ok: boolean, applied: boolean, reason: string|null, action: Record<string, any>|null }}
 */
export function performAction(state, citizen, id, rng, events, opts = {}) {
  const check = canAct(citizen, id);
  if (!check.ok) return { ok: false, applied: false, reason: check.reason, action: check.action };
  const action = /** @type {Record<string, any>} */ (check.action);
  if (action.effect === 'work') {
    sendToWork(state, rng, citizen);
    // The calling's work changes food, faith, or the calling's resource.
    // AI picks pass an empty event list, so this stays quiet.
    applyCallingYield(state, citizen);
    let jobLine = '';
    const job = careerOf(citizen.career);
    if (job) {
      const need = Math.max(1, Number(CAREER_RULES.workNeeded) || 1);
      citizen.careerProgress = (Number(citizen.careerProgress) || 0) + 1;
      if (citizen.careerProgress >= need) {
        citizen.careerProgress = 0;
        citizen.careerJobs = (Number(citizen.careerJobs) || 0) + 1;
        applyBonus(state, citizen.civId, { channel: job.channel, amount: job.amount }, 1);
        liftMood(citizen, Number(job.mood) || 0);
        jobLine = ' — finishes a ' + job.label.toLowerCase() + '\u2019s job (+' + job.amount + ' ' + job.channel + ')';
      }
    }
    events.push(deed(citizen, citizen.name + ' ' + action.text + ' — ' + citizen.role + jobLine));
    applyDeed(state, citizen, 'work', events);
    return { ok: true, applied: true, reason: null, action };
  }
  if (action.effect === 'talk') {
    const other = talk(state, citizen);
    if (!other) {
      events.push({ type: 'toast', text: 'No one is close enough to talk with' });
      return { ok: true, applied: false, reason: 'no-one-nearby', action };
    }
    const before = bondFor(citizen, other.id);
    const bond = addBond(citizen, other, Number(RELATIONSHIP_RULES.talkBond) || 0);
    events.push(deed(citizen, citizen.name + ' talks with ' + other.name));
    if (events.length) noteFriendship(state, citizen, other, before, bond, events);
    applyDeed(state, citizen, 'socialize', events);
    return { ok: true, applied: true, reason: null, action };
  }
  if (action.effect === 'sleep') {
    sendToSleep(state, rng, citizen);
    return { ok: true, applied: true, reason: null, action };
  }
  if (action.effect === 'leisure') {
    sendToLeisure(state, rng, citizen);
    return { ok: true, applied: true, reason: null, action };
  }
  if (action.effect === 'build') return doBuild(state, citizen, action, rng, events);
  if (action.effect === 'trade') return doTrade(state, citizen, action, rng, events);
  if (action.effect === 'steal') return doSteal(state, citizen, action, rng, events);
  if (action.effect === 'campaign') return doCampaign(state, citizen, action, events);
  if (action.effect === 'vote') return doVote(state, citizen, action, events);
  if (action.effect === 'vocation') return doVocation(state, citizen, action, opts, events);
  if (action.effect === 'befriend') return doBefriend(state, citizen, action, events);
  if (action.effect === 'theft') return doTheft(state, citizen, action, events);
  if (action.effect === 'burglary') return doBurglary(state, citizen, action, events);
  return { ok: false, applied: false, reason: 'no-effect', action };
}
