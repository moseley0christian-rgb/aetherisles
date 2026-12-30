/**
 * Civic institutions. Each tribe founds the institution for the current age
 * once the world has reached that age and the tribe has at least one living
 * member. The table lives in `data/institutions.json`. Foundings are stored
 * on `state.institutions`, oldest first, and announced with a chronicle line.
 * No rule reads institutions for stock, morale, or war yet.
 */
import table from '../data/institutions.json' with { type: 'json' };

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
 * Found every institution the current age allows, once per tribe. Called
 * each step while playing; draws no RNG. Mutates `state.institutions`.
 * @param {import('./state.js').SimState} state
 * @param {object[]} events
 * @returns {object[]}
 */
export function stepInstitutions(state, events) {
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
  return state.institutions;
}
