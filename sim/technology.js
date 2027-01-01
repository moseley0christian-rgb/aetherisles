/**
 * Age technologies. Each age subtitle in `data/eras.json` becomes a real
 * system from its age index on (owner decision, 31 Dec 2026; ADR 0009).
 * Tuning lives in `data/technologies.json`; every number is a placeholder.
 * This module draws no RNG, reads no wall clock, and does not import Three.js.
 *
 * `civs.js`, `citizens.js`, `powers.js`, and `trade.js` import the helpers
 * below. The import cycle is safe: each side calls the other only inside
 * functions, never at load time.
 */
import techTable from '../data/technologies.json' with { type: 'json' };
import { CIV_RULES } from './civs.js';
import { clamp } from './math.js';

/** @type {typeof techTable} */
export const TECHNOLOGY_RULES = techTable;

/** Eleven entries, one per age, in age order. */
export const TECHNOLOGIES = techTable.ages;

/** Stocks an age system can fill on `state.tech`. */
export const TECH_STOCK_KEYS = ['ideas', 'science', 'steel', 'crystals', 'energy'];

/** Civ stock keys a technology yield can add. Food stays global. */
export const TECH_YIELD_KEYS = ['wood', 'stone', 'wealth'];

/** Global food cap and faith cap already in the sim. */
const FOOD_CAP = 120;
const FAITH_CAP = 100;

/**
 * @returns {{ ideas: number, science: number, steel: number, crystals: number, energy: number, wonders: object[] }}
 */
export function createTechnologyState() {
  return { ideas: 0, science: 0, steel: 0, crystals: 0, energy: 0, wonders: [] };
}

/**
 * @param {import('./state.js').SimState} state
 */
function techOf(state) {
  const tech = state && state.tech;
  return tech && typeof tech === 'object' ? tech : { ideas: 0, science: 0, steel: 0, crystals: 0, energy: 0, wonders: [] };
}

/**
 * Fill missing parts of `state.tech` in place. Used only by the step.
 * @param {import('./state.js').SimState} state
 */
export function ensureTechnology(state) {
  if (!state.tech || typeof state.tech !== 'object' || Array.isArray(state.tech)) state.tech = createTechnologyState();
  const tech = state.tech;
  if (!Array.isArray(tech.wonders)) tech.wonders = [];
  for (const key of TECH_STOCK_KEYS) if (!Number.isFinite(tech[key])) tech[key] = 0;
  return tech;
}

/**
 * Every age entry unlocked at the state's current age index.
 * @param {import('./state.js').SimState} state
 */
export function activeTechnologies(state) {
  const era = state && Number.isFinite(state.eraIndex) ? state.eraIndex : 0;
  return TECHNOLOGIES.filter((row) => row.eraIndex <= era);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} eraIndex
 */
export function hasTechnology(state, eraIndex) {
  return Number.isFinite(state && state.eraIndex) && state.eraIndex >= eraIndex;
}

/**
 * Standing fields feed the people. A damaged field yields in proportion to
 * its integrity; a collapsed field yields nothing.
 * @param {import('./state.js').SimState} state
 */
export function fertileFields(state) {
  let sum = 0;
  for (const s of state.structures || []) {
    if (s.kind !== 'field' || s.collapsed) continue;
    const integrity = Number.isFinite(s.integrity) ? s.integrity : 1;
    if (integrity > 0) sum += Math.min(1, integrity);
  }
  return sum;
}

/**
 * Combined effects of every unlocked age system, plus the stock conversion
 * for the stocks already gathered in `state.tech`.
 * @param {import('./state.js').SimState} state
 */
export function technologyEffects(state) {
  const rules = TECHNOLOGY_RULES.stockEffects;
  const tech = techOf(state);
  const out = {
    foodPerSecond: 0,
    faithPerSecond: 0,
    moodBonus: 0,
    fieldFoodPerSecond: 0,
    civYields: { wood: 0, stone: 0, wealth: 0 },
    warSquadBonus: 0,
    defenseFlat: 0,
    boatSpeedBonus: 0,
    airshipSpeedBonus: 0,
    boatCapacityBonus: 0,
    airshipCapacityBonus: 0,
    arcologyHousing: 0,
    stockRates: {},
    ideasFaithPerSecond: 0,
    wonderFaithPerSecond: 0,
    yieldMultiplier: 1,
    defense: 0,
  };
  for (const key of TECH_STOCK_KEYS) out.stockRates[key] = 0;

  /** @type {Map<string, number>} */
  const wonderCount = new Map();
  const wonders = Array.isArray(tech.wonders) ? tech.wonders : [];
  for (const wonder of wonders) wonderCount.set(wonder.id, (wonderCount.get(wonder.id) || 0) + 1);

  for (const row of activeTechnologies(state)) {
    out.foodPerSecond += row.foodPerSecond || 0;
    out.faithPerSecond += row.faithPerSecond || 0;
    out.moodBonus += row.moodBonus || 0;
    out.fieldFoodPerSecond += row.fieldFoodPerSecond || 0;
    if (row.civYields) {
      for (const key of TECH_YIELD_KEYS) out.civYields[key] += row.civYields[key] || 0;
    }
    out.warSquadBonus += row.warSquadBonus || 0;
    out.defenseFlat += row.defense || 0;
    out.boatSpeedBonus += row.boatSpeedBonus || 0;
    out.airshipSpeedBonus += row.airshipSpeedBonus || 0;
    out.boatCapacityBonus += row.boatCapacityBonus || 0;
    out.airshipCapacityBonus += row.airshipCapacityBonus || 0;
    out.arcologyHousing += row.arcologyHousing || 0;
    for (const key of TECH_STOCK_KEYS) {
      if (row[key]) out.stockRates[key] += row[key].perSecond || 0;
    }
    if (row.wonder) out.wonderFaithPerSecond += (wonderCount.get(row.wonder.id) || 0) * (row.wonder.faithPerSecond || 0);
  }

  const ideas = Number.isFinite(tech.ideas) ? tech.ideas : 0;
  const science = Number.isFinite(tech.science) ? tech.science : 0;
  const steel = Number.isFinite(tech.steel) ? tech.steel : 0;
  const crystals = Number.isFinite(tech.crystals) ? tech.crystals : 0;
  const energy = Number.isFinite(tech.energy) ? tech.energy : 0;

  out.ideasFaithPerSecond = ideas * (rules.ideasFaithPerSecond || 0);
  out.yieldMultiplier = 1 + clamp(
    science * (rules.scienceYieldPerPoint || 0) + energy * (rules.energyYieldPerPoint || 0),
    0,
    rules.yieldMultiplierCap || 0,
  );
  out.defense = clamp(out.defenseFlat + steel * (rules.steelDefensePerPoint || 0), 0, rules.defenseCap || 0);
  out.airshipCapacityBonus += Math.floor(crystals * (rules.crystalsCargoPerPoint || 0));
  return out;
}

/**
 * Food the unlocked systems add each second, before `dt`.
 * @param {import('./state.js').SimState} state
 */
export function techFoodRate(state) {
  const effects = technologyEffects(state);
  return effects.foodPerSecond + effects.fieldFoodPerSecond * fertileFields(state);
}

/**
 * Faith the unlocked systems add each second, before `dt`.
 * @param {import('./state.js').SimState} state
 */
export function techFaithRate(state) {
  const effects = technologyEffects(state);
  return effects.faithPerSecond + effects.ideasFaithPerSecond + effects.wonderFaithPerSecond;
}

/**
 * Plain sum of one numeric field over the unlocked entries. Used by the hot
 * per-citizen and per-squad helpers; it allocates nothing.
 * @param {import('./state.js').SimState} state
 * @param {string} field
 */
function sumActive(state, field) {
  const era = state && Number.isFinite(state.eraIndex) ? state.eraIndex : 0;
  let sum = 0;
  for (const row of TECHNOLOGIES) {
    if (row.eraIndex > era) continue;
    sum += row[field] || 0;
  }
  return sum;
}

/**
 * @param {import('./state.js').SimState} state
 */
export function techMoodBonus(state) {
  return sumActive(state, 'moodBonus');
}

/**
 * @param {import('./state.js').SimState} state
 */
export function techYieldMultiplier(state) {
  const rules = TECHNOLOGY_RULES.stockEffects;
  const tech = techOf(state);
  const science = Number.isFinite(tech.science) ? tech.science : 0;
  const energy = Number.isFinite(tech.energy) ? tech.energy : 0;
  return 1 + clamp(
    science * (rules.scienceYieldPerPoint || 0) + energy * (rules.energyYieldPerPoint || 0),
    0,
    rules.yieldMultiplierCap || 0,
  );
}

/**
 * @param {import('./state.js').SimState} state
 */
export function techWarSquadBonus(state) {
  return sumActive(state, 'warSquadBonus');
}

/**
 * @param {import('./state.js').SimState} state
 */
export function techDefense(state) {
  const rules = TECHNOLOGY_RULES.stockEffects;
  const tech = techOf(state);
  const steel = Number.isFinite(tech.steel) ? tech.steel : 0;
  return clamp(sumActive(state, 'defense') + steel * (rules.steelDefensePerPoint || 0), 0, rules.defenseCap || 0);
}

/**
 * @param {import('./state.js').SimState} state
 */
export function techHousingBonus(state) {
  return sumActive(state, 'arcologyHousing');
}

/**
 * @param {import('./state.js').SimState} state
 * @param {'boat'|'airship'} kind
 * @param {number} baseSpeed
 */
export function techVesselSpeed(state, kind, baseSpeed) {
  const bonus = sumActive(state, kind === 'airship' ? 'airshipSpeedBonus' : 'boatSpeedBonus');
  return baseSpeed * (1 + bonus);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {'boat'|'airship'} kind
 * @param {number} baseCapacity
 */
export function techVesselCapacity(state, kind, baseCapacity) {
  const rules = TECHNOLOGY_RULES.stockEffects;
  const tech = techOf(state);
  const crystals = Number.isFinite(tech.crystals) ? tech.crystals : 0;
  let bonus = sumActive(state, kind === 'airship' ? 'airshipCapacityBonus' : 'boatCapacityBonus');
  if (kind === 'airship') bonus += Math.floor(crystals * (rules.crystalsCargoPerPoint || 0));
  return baseCapacity + bonus;
}

/**
 * Run one playing step of the age systems: fill age stocks, raise wonders
 * once, pay the people's food and faith, and add the civ yields.
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} [events]
 */
export function stepTechnology(state, dt, events = []) {
  if (!state || state.phase !== 'playing') return;
  const tech = ensureTechnology(state);
  const effects = technologyEffects(state);

  for (const key of TECH_STOCK_KEYS) {
    const rate = effects.stockRates[key];
    if (!(rate > 0)) continue;
    let cap = Infinity;
    for (const row of activeTechnologies(state)) {
      if (row[key] && Number.isFinite(row[key].cap)) cap = Math.min(cap, row[key].cap);
    }
    tech[key] = Number.isFinite(cap) ? Math.min(cap, tech[key] + rate * dt) : tech[key] + rate * dt;
  }

  for (const row of activeTechnologies(state)) {
    if (!row.wonder) continue;
    for (const civ of state.civs || []) {
      if (civ.location !== 'main-island') continue;
      const key = row.wonder.id + ':' + civ.id;
      if (tech.wonders.some((w) => w.key === key)) continue;
      tech.wonders.push({
        key,
        id: row.wonder.id,
        name: row.wonder.name,
        civId: civ.id,
        eraIndex: row.eraIndex,
        day: state.day,
        x: civ.home.x,
        z: civ.home.z,
      });
      events.push({ type: 'chronicle', text: civ.name + ' raises its ' + row.wonder.name });
    }
  }

  const foodRate = effects.foodPerSecond + effects.fieldFoodPerSecond * fertileFields(state);
  if (foodRate > 0) state.food = clamp(state.food + foodRate * dt, 0, FOOD_CAP);
  const faithRate = effects.faithPerSecond + effects.ideasFaithPerSecond + effects.wonderFaithPerSecond;
  if (faithRate > 0) state.faith = clamp(state.faith + faithRate * dt, 0, FAITH_CAP);

  const stockCap = CIV_RULES.stockMax;
  for (const civ of state.civs || []) {
    if (!civ.stock || !(civ.population > 0)) continue;
    for (const key of TECH_YIELD_KEYS) {
      const rate = effects.civYields[key];
      if (!(rate > 0)) continue;
      civ.stock[key] = clamp(civ.stock[key] + rate * effects.yieldMultiplier * dt, 0, stockCap);
    }
  }
}
