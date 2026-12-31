/**
 * Citizen persona: traits, needs, family links, and recent memory.
 * The tables live in `data/citizens.json`. Every roll uses a hash of the
 * world seed and the citizen id, so no citizen or society RNG stream moves.
 */
import persona from '../data/citizens.json' with { type: 'json' };
import { clamp } from './math.js';

/** Raw persona table from `data/citizens.json`. */
export const CITIZEN_PERSONA = persona;

/** Trait rows with `id` and `label`. */
export const TRAITS = persona.traits;

/** Trait ids in table order. */
export const TRAIT_IDS = persona.traits.map((t) => t.id);

/** Need keys in fixed order. */
export const NEEDS = persona.needs;

/**
 * Deterministic 0..1 hash for a seed, citizen id, and salt.
 * @param {number} seed
 * @param {number} id
 * @param {number} salt
 * @returns {number}
 */
export function personaHash(seed, id, salt) {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(id | 0, 0x85ebca6b) ^ Math.imul(salt | 0, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Pick distinct trait ids for a citizen.
 * @param {number} seed
 * @param {number} id
 * @returns {string[]}
 */
export function rollTraits(seed, id) {
  const total = TRAIT_IDS.length;
  const count = Math.min(persona.traitsPerCitizen, total);
  /** @type {string[]} */
  const out = [];
  if (!total || count <= 0) return out;
  const first = (personaHash(seed, id, 1) * total) | 0;
  let step = 1 + ((personaHash(seed, id, 2) * (total - 1)) | 0);
  if (step >= total) step = 1;
  for (let k = 0; k < total && out.length < count; k++) {
    const trait = TRAIT_IDS[(first + k * step) % total];
    if (!out.includes(trait)) out.push(trait);
  }
  return out;
}

/**
 * Give a citizen persona fields when they are missing. Idempotent.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 * @returns {Record<string, any>}
 */
export function prepareCitizen(state, c) {
  if (!Array.isArray(c.traits)) c.traits = rollTraits(state.seed, c.id);
  if (!c.needs || typeof c.needs !== 'object' || Array.isArray(c.needs)) {
    c.needs = {};
    for (const key of NEEDS) {
      c.needs[key] = clamp(persona.needStart[key] ?? persona.needMin, persona.needMin, persona.needMax);
    }
  }
  if (!c.family || typeof c.family !== 'object' || Array.isArray(c.family)) {
    c.family = { partnerId: 0, parentIds: [], childIds: [] };
  }
  if (typeof c.family.partnerId !== 'number') c.family.partnerId = 0;
  if (!Array.isArray(c.family.parentIds)) c.family.parentIds = [];
  if (!Array.isArray(c.family.childIds)) c.family.childIds = [];
  if (!Array.isArray(c.memory)) c.memory = [];
  return c;
}

/**
 * Chance that a citizen picks socialize instead of work at a routine choice.
 * Traits nudge the odds: each trait's `socialize` weight is divided by its
 * `work` weight. The base and cap live in `data/citizens.json`.
 * @param {Record<string, any>} c
 * @returns {number} 0..socialChanceMax
 */
export function socialChanceFor(c) {
  const traits = Array.isArray(c.traits) ? c.traits : [];
  let ratio = 1;
  for (const row of TRAITS) {
    if (!traits.includes(row.id)) continue;
    const work = Number(row.work) || 1;
    const social = Number(row.socialize) || 1;
    if (work > 0) ratio *= social / work;
  }
  const raw = (Number(persona.socialChanceBase) || 0) * ratio;
  return clamp(raw, 0, Number(persona.socialChanceMax) || 0);
}

/**
 * Trait bonus added to a calling yield on one channel. Each matching trait
 * adds its `traitYieldBonus[trait][channel]`. Returns 0 when none matches.
 * @param {Record<string, any>} c
 * @param {string} channel
 * @returns {number}
 */
export function traitYieldBonusFor(c, channel) {
  const traits = Array.isArray(c.traits) ? c.traits : [];
  const table = persona.traitYieldBonus || {};
  let bonus = 0;
  for (const id of traits) {
    const row = table[id];
    if (row && typeof row[channel] === 'number') bonus += row[channel];
  }
  return bonus;
}

/**
 * Push a recent-memory entry and keep the list at the table cap.
 * @param {Record<string, any>} c
 * @param {{ kind: string, day: number, elapsed: number, text: string, withId?: number }} entry
 * @returns {Record<string, any>} the citizen
 */
export function remember(c, entry) {
  if (!Array.isArray(c.memory)) c.memory = [];
  c.memory.push(entry);
  const cap = persona.memoryLimit;
  if (c.memory.length > cap) c.memory.splice(0, c.memory.length - cap);
  return c;
}

/**
 * Link a citizen to a partner or to a couple of parents inside the same
 * tribe. Dead relatives keep their ids on the record; `findCitizen` returns
 * `null` for them. Idempotent once a link exists.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} c
 * @returns {Record<string, any>}
 */
export function linkFamily(state, c) {
  prepareCitizen(state, c);
  if (!state || !Array.isArray(state.citizens) || !c.civId) return c;
  const fam = c.family;
  if (fam.partnerId || fam.parentIds.length) return c;

  const singles = state.citizens.filter((o) => (
    o !== c
    && o.civId === c.civId
    && o.family
    && !o.family.partnerId
    && o.family.parentIds.length === 0
  ));
  singles.sort((a, b) => a.id - b.id);
  if (singles.length) {
    const pick = singles[(personaHash(state.seed, c.id, 4) * singles.length) | 0];
    fam.partnerId = pick.id;
    pick.family.partnerId = c.id;
    return c;
  }

  /** @type {number[][]} */
  const couples = [];
  const seen = new Set();
  for (const o of state.citizens) {
    if (o === c || o.civId !== c.civId || !o.family) continue;
    const pid = o.family.partnerId;
    if (!pid || pid === c.id || seen.has(o.id)) continue;
    const partner = state.citizens.find((p) => p.id === pid);
    if (!partner || partner.civId !== c.civId || !partner.family || partner.family.partnerId !== o.id) continue;
    seen.add(o.id);
    seen.add(partner.id);
    couples.push(o.id < partner.id ? [o.id, partner.id] : [partner.id, o.id]);
  }
  couples.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (!couples.length) return c;
  const [aId, bId] = couples[(personaHash(state.seed, c.id, 5) * couples.length) | 0];
  const a = state.citizens.find((o) => o.id === aId);
  const b = state.citizens.find((o) => o.id === bId);
  if (!a || !b) return c;
  fam.parentIds = [aId, bId];
  if (!a.family.childIds.includes(c.id)) a.family.childIds.push(c.id);
  if (!b.family.childIds.includes(c.id)) b.family.childIds.push(c.id);
  return c;
}

/**
 * Attach persona fields and family links to every citizen on the state.
 * Called at boot after tribes are bound.
 * @param {import('./state.js').SimState} state
 * @returns {import('./state.js').SimState}
 */
export function attachPersonas(state) {
  for (const c of state.citizens) prepareCitizen(state, c);
  const ordered = state.citizens.slice().sort((a, b) => a.id - b.id);
  for (const c of ordered) linkFamily(state, c);
  return state;
}
