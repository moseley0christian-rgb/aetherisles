/**
 * Calling yields. A working citizen directly changes food, faith, or the
 * resource of their calling. The role table lives in `data/callings.json`;
 * trait bonuses live in `data/citizens.json`. Every number is a placeholder.
 */
import table from '../data/callings.json' with { type: 'json' };
import civTable from '../data/civs.json' with { type: 'json' };
import { clamp } from './math.js';
import { traitYieldBonusFor } from './persona.js';

/** Raw calling yield table from `data/callings.json`. */
export const CALLING_RULES = table;

/**
 * @param {unknown} role
 * @returns {{ channel: string, amount: number }|null}
 */
export function callingFor(role) {
  const row = (table.roles && typeof role === 'string' && table.roles[role]) || table.default;
  if (!row || typeof row.channel !== 'string') return null;
  const amount = Number(row.amount) || 0;
  if (amount <= 0) return null;
  return { channel: row.channel, amount };
}

/**
 * Apply the calling yield for one work action. Mutates the world store,
 * the citizen, or the citizen's tribe stock. Trait bonuses for the channel
 * scale the amount. Returns the yield that was applied, or null.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} citizen
 * @returns {{ channel: string, amount: number }|null}
 */
export function applyCallingYield(state, citizen) {
  if (!citizen) return null;
  const base = callingFor(citizen.role);
  if (!base) return null;
  const amount = base.amount * (1 + traitYieldBonusFor(citizen, base.channel));
  if (amount <= 0) return null;
  const channel = base.channel;
  if (channel === 'food') {
    state.food = clamp(state.food + amount, 0, 120);
  } else if (channel === 'faith') {
    state.faith = clamp(state.faith + amount, 0, 100);
  } else if (channel === 'mood') {
    citizen.mood = clamp(citizen.mood + amount, 5, 100);
  } else if (channel === 'morale' || channel === 'wood' || channel === 'stone' || channel === 'wealth') {
    const civ = Array.isArray(state.civs) && citizen.civId
      ? state.civs.find((row) => row.id === citizen.civId)
      : null;
    if (!civ) return null;
    if (channel === 'morale') {
      civ.morale = clamp(civ.morale + amount, civTable.morale.min, civTable.morale.max);
    } else {
      civ.stock[channel] = clamp(civ.stock[channel] + amount, 0, civTable.stockMax);
    }
  } else {
    return null;
  }
  return { channel, amount };
}
