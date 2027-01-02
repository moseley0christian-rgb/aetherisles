/**
 * Civic institutions. Each tribe founds the institution for the current age
 * once the world has reached that age and the tribe has at least one living
 * member. The table lives in `data/institutions.json`. Foundings are stored
 * on `state.institutions`, oldest first, and announced with a chronicle line.
 * When a holder dies, the next living member of the tribe takes the seat.
 * Each body adds a small themed bonus each step. Every number is a
 * `[OWNER DECISION]` placeholder in the table.
 */
import table from '../data/institutions.json' with { type: 'json' };
import civTable from '../data/civs.json' with { type: 'json' };
import { clamp } from './math.js';

/** Raw institution table from `data/institutions.json`. */
export const INSTITUTION_RULES = table;

/** Institution rows with `id`, `label`, and `foundedEra`. */
export const INSTITUTIONS = table.institutions;

/**
 * @param {unknown} id
 * @returns {Record<string, any>|null}
 */
export function findInstitution(id) {
  if (typeof id !== 'string') return null;
  for (const row of INSTITUTIONS) {
    if (row.id === id) return row;
  }
  return null;
}

/**
 * The earliest living member of a tribe holds its seats: the lowest citizen
 * id among its living members, or `0` when the tribe has no members.
 * @param {import('./state.js').SimState} state
 * @param {string} civId
 * @returns {number}
 */
export function holderFor(state, civId) {
  let best = 0;
  for (const c of state.citizens) {
    if (c.civId !== civId) continue;
    if (!best || c.id < best) best = c.id;
  }
  return best;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string} civId
 * @param {string} kind
 * @returns {Record<string, any>|null}
 */
export function findCivInstitution(state, civId, kind) {
  if (!Array.isArray(state.institutions)) return null;
  for (const row of state.institutions) {
    if (row.civId === civId && row.kind === kind) return row;
  }
  return null;
}

/**
 * One step of a tribe bonus (an institution bonus or a law bonus).
 * `amount` is the bonus per second; channels are food, faith, mood, morale,
 * wood, stone, and wealth. Negative amounts apply too, for a law penalty.
 * Mutates world stores, tribe stock, or the tribe's people.
 * @param {import('./state.js').SimState} state
 * @param {string} civId
 * @param {{ channel: string, amount: number }|null|undefined} b
 * @param {number} dt
 */
export function applyBonus(state, civId, b, dt) {
  if (!b || typeof b.channel !== 'string' || dt <= 0) return;
  const amount = (Number(b.amount) || 0) * dt;
  if (amount === 0) return;
  if (b.channel === 'food') {
    state.food = clamp(state.food + amount, 0, 120);
    return;
  }
  if (b.channel === 'faith') {
    state.faith = clamp(state.faith + amount, 0, 100);
    return;
  }
  const civ = Array.isArray(state.civs) ? state.civs.find((c) => c.id === civId) : null;
  if (!civ) return;
  if (b.channel === 'mood') {
    for (const c of state.citizens) {
      if (c.civId === civId) c.mood = clamp(c.mood + amount, 5, 100);
    }
  } else if (b.channel === 'morale') {
    civ.morale = clamp(civ.morale + amount, civTable.morale.min, civTable.morale.max);
  } else if (b.channel === 'wood' || b.channel === 'stone' || b.channel === 'wealth') {
    civ.stock[b.channel] = clamp(civ.stock[b.channel] + amount, 0, civTable.stockMax);
  }
}

/**
 * Found every institution the current age allows, once per tribe. Called
 * each step while playing; draws no RNG. Mutates `state.institutions`.
 * A seat whose holder died passes to the next living member of the tribe.
 * @param {import('./state.js').SimState} state
 * @param {object[]} events
 * @param {number} [dt]
 * @returns {object[]}
 */
export function stepInstitutions(state, events, dt = 0) {
  if (!Array.isArray(state.institutions)) state.institutions = [];
  if (state.phase !== 'playing' || !Array.isArray(state.civs)) return state.institutions;
  const have = new Set(state.institutions.map((row) => row.civId + '\n' + row.kind));
  for (const civ of state.civs) {
    for (const inst of INSTITUTIONS) {
      if (state.eraIndex < inst.foundedEra) continue;
      const key = civ.id + '\n' + inst.id;
      if (have.has(key)) continue;
      const holderId = holderFor(state, civ.id);
      if (!holderId) continue;
      state.institutions.push({
        civId: civ.id,
        kind: inst.id,
        foundedDay: state.day,
        eraIndex: state.eraIndex,
        holderId,
      });
      have.add(key);
      events.push({ type: 'chronicle', text: civ.name + ' founds the ' + inst.label });
    }
  }
  for (const row of state.institutions) {
    const holder = state.citizens.find((c) => c.id === row.holderId && c.civId === row.civId);
    // Keep a living holder. Succession runs only when that citizen is gone,
    // so a later office change is not overwritten every step.
    if (!holder) {
      const next = holderFor(state, row.civId);
      if (next && next !== row.holderId) {
        row.holderId = next;
        const inst = findInstitution(row.kind);
        const civ = state.civs.find((c) => c.id === row.civId);
        const heir = state.citizens.find((c) => c.id === next);
        if (inst && civ && heir) {
          events.push({ type: 'chronicle', text: civ.name + ': ' + heir.name + ' takes the seat of the ' + inst.label });
        }
      }
    }
    const instRow = findInstitution(row.kind);
    if (instRow) applyBonus(state, row.civId, instRow.bonus, dt);
  }
  return state.institutions;
}
