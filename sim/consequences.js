/**
 * Consequences of a possessed citizen's deeds: personal reputation, how
 * elections react to it, and the laws a tribe's civic body passes when one
 * of its own rises or falls. Every number is an `[OWNER DECISION]`
 * placeholder in `data/consequences.json`. Reputation uses its own optional
 * field on the citizen; the history ledger stays a record and is not
 * rewritten by these rules.
 */
import table from '../data/consequences.json' with { type: 'json' };
import { applyBonus, findInstitution } from './institutions.js';
import { clamp } from './math.js';
import { remember } from './persona.js';

/** Raw consequences table from `data/consequences.json`. */
export const CONSEQUENCE_RULES = table;

/** Law rows with `id`, `label`, `trigger`, and `bonus`. */
export const LAW_ROWS = table.laws.rows;

/**
 * @param {unknown} id
 * @returns {Record<string, any>|null}
 */
export function findLaw(id) {
  if (typeof id !== 'string') return null;
  for (const row of LAW_ROWS) {
    if (row.id === id) return row;
  }
  return null;
}

/**
 * @param {string} trigger
 * @returns {Record<string, any>|null}
 */
function lawForTrigger(trigger) {
  for (const row of LAW_ROWS) {
    if (row.trigger === trigger) return row;
  }
  return null;
}

/**
 * A citizen's standing. Citizens without the field (older saves, AI
 * citizens that never acted as the player) read the table start value.
 * @param {Record<string, any>|null|undefined} c
 * @returns {number}
 */
export function reputationOf(c) {
  const r = table.reputation;
  const raw = c && Number.isFinite(c.reputation) ? c.reputation : r.start;
  return clamp(raw, r.min, r.max);
}

/**
 * Extra campaign support from standing, rounded to whole support points.
 * Respected citizens gain support faster; disgraced citizens lose base support.
 * @param {Record<string, any>} c
 * @returns {number}
 */
export function campaignBonusFor(c) {
  const r = table.reputation;
  const per = Number(r.campaignPerRep) || 1;
  const raw = Math.round((reputationOf(c) - r.start) / per);
  return clamp(raw, r.campaignBonusMin, r.campaignBonusMax);
}

/**
 * Ballots cast by one vote. Standing above the start can add ballots;
 * every voter still casts at least `voteWeightMin`.
 * @param {Record<string, any>} c
 * @returns {number}
 */
export function voteWeightFor(c) {
  const r = table.reputation;
  const per = Number(r.votePerRep) || 1;
  const extra = Math.round((reputationOf(c) - r.start) / per);
  return Math.max(Number(r.voteWeightMin) || 1, 1 + extra);
}

/**
 * Standing band for a reputation value: `respected`, `disgraced`, or `steady`.
 * @param {number} rep
 * @returns {'respected'|'disgraced'|'steady'}
 */
export function standingTier(rep) {
  if (rep >= table.laws.respectedAt) return 'respected';
  if (rep <= table.laws.disgracedAt) return 'disgraced';
  return 'steady';
}

/**
 * The newest civic body of a tribe, or null.
 * @param {import('./state.js').SimState} state
 * @param {string} civId
 */
function newestBody(state, civId) {
  if (!Array.isArray(state.institutions)) return null;
  let newest = null;
  for (const row of state.institutions) {
    if (row.civId === civId) newest = row;
  }
  return newest;
}

/**
 * Attach a law to the tribe's newest civic body, replacing any older law
 * row for the same tribe. One active law per tribe.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {Record<string, any>} law
 * @param {object[]} events
 * @returns {boolean} true when the tribe passed a new law
 */
function passLaw(state, citizen, law, events) {
  const row = newestBody(state, citizen.civId);
  if (!row) return false;
  if (row.law === law.id) return false;
  for (const other of state.institutions) {
    if (other.civId !== citizen.civId || other === row) continue;
    if ('law' in other) delete other.law;
    if ('lawDay' in other) delete other.lawDay;
    if ('lawBy' in other) delete other.lawBy;
  }
  row.law = law.id;
  row.lawDay = state.day;
  row.lawBy = citizen.id;
  const civ = Array.isArray(state.civs) ? state.civs.find((c) => c.id === citizen.civId) : null;
  const line = (civ ? civ.name : 'The tribe') + ' enacts the ' + law.label + ' after ' + citizen.name + '\u2019s deeds';
  remember(citizen, { kind: 'law', day: state.day, elapsed: state.elapsed, text: line });
  events.push({
    type: 'chronicle',
    text: line,
    citizenId: citizen.id,
    civId: citizen.civId,
  });
  return true;
}

/**
 * Remove a disgraced seat holder from every civic body of their tribe that
 * they hold. Each seat passes to the living tribe member with the highest
 * standing (lowest id on a tie), and any pending campaign, support, or
 * ballots reset. A seat with no other member stays with its holder.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {object[]} events
 * @returns {boolean} true when the holder was recalled from at least one seat
 */
function recallHolder(state, citizen, events) {
  if (!Array.isArray(state.institutions)) return false;
  let recalled = false;
  for (const row of state.institutions) {
    if (row.civId !== citizen.civId || row.holderId !== citizen.id) continue;
    let next = null;
    let bestRep = -Infinity;
    for (const c of state.citizens) {
      if (c.civId !== citizen.civId || c.id === citizen.id) continue;
      const rep = reputationOf(c);
      if (rep > bestRep || (rep === bestRep && (!next || c.id < next.id))) {
        bestRep = rep;
        next = c;
      }
    }
    if (!next) continue;
    row.holderId = next.id;
    row.support = 0;
    row.campaignerId = 0;
    row.votes = 0;
    const inst = findInstitution(row.kind);
    const civ = Array.isArray(state.civs) ? state.civs.find((c) => c.id === citizen.civId) : null;
    const line = citizen.name + ' is recalled from the ' + (inst ? inst.label : row.kind) + (civ ? ' of ' + civ.name : '') + ' — ' + next.name + ' takes the seat';
    remember(citizen, { kind: 'recall', day: state.day, elapsed: state.elapsed, text: line });
    events.push({
      type: 'chronicle',
      text: line,
      citizenId: citizen.id,
      civId: citizen.civId,
    });
    recalled = true;
  }
  return recalled;
}

/**
 * Apply the consequence of one deed by the possessed citizen. Reputation
 * moves by the table delta, then a respected or disgraced citizen causes
 * their tribe's newest civic body to pass the matching law and, when
 * disgraced, may be recalled from a seat they hold. AI citizens and gods do
 * not change reputation here. Returns the law passed, or null.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @param {string} kind deed id in `reputation.deeds`
 * @param {object[]} events
 * @returns {Record<string, any>|null}
 */
export function applyDeed(state, citizen, kind, events) {
  if (!citizen || citizen.state !== 'player') return null;
  const r = table.reputation;
  const delta = r.deeds && typeof r.deeds[kind] === 'number' ? r.deeds[kind] : 0;
  if (delta !== 0) {
    const beforeRep = reputationOf(citizen);
    citizen.reputation = clamp(beforeRep + delta, r.min, r.max);
    const beforeTier = standingTier(beforeRep);
    const afterTier = standingTier(reputationOf(citizen));
    if (afterTier !== beforeTier) {
      const label = afterTier === 'respected' ? 'rises to Respected' : afterTier === 'disgraced' ? 'falls to Disgraced' : 'returns to Steady';
      const line = citizen.name + '\u2019s standing ' + label + ' (' + Math.round(reputationOf(citizen)) + ')';
      remember(citizen, { kind: 'standing', day: state.day, elapsed: state.elapsed, text: line });
      if (events) events.push({ type: 'chronicle', text: line, citizenId: citizen.id, civId: citizen.civId });
    }
  }
  const rep = reputationOf(citizen);
  let law = null;
  if (rep >= table.laws.respectedAt) law = lawForTrigger('respected');
  else if (rep <= table.laws.disgracedAt) law = lawForTrigger('disgraced');
  if (!law) return null;
  passLaw(state, citizen, law, events);
  if (law.trigger === 'disgraced') recallHolder(state, citizen, events);
  return law;
}

/**
 * Add each tribe's active law bonus per second. At most one law applies per
 * tribe. Called each playing step after the institutions step.
 * @param {import('./state.js').SimState} state
 * @param {number} [dt]
 */
export function stepConsequences(state, dt = 0) {
  if (state.phase !== 'playing' || !(dt > 0) || !Array.isArray(state.institutions)) return;
  const seen = new Set();
  for (const row of state.institutions) {
    if (!row.law || seen.has(row.civId)) continue;
    seen.add(row.civId);
    const law = findLaw(row.law);
    if (law) applyBonus(state, row.civId, law.bonus, dt);
  }
}
