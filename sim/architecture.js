import table from '../data/architecture.json' with { type: 'json' };
import { ERAS } from './constants.js';

/** @type {typeof table.families} */
export const FAMILIES = table.families;

/**
 * @param {number} era
 * @returns {{ id: string, tier: number, name: string, eras: number[], wall: string, roof: string, trim: string, glow: string }}
 */
export function tierForEra(era) {
  const index = Math.max(0, Math.min(ERAS.length - 1, era | 0));
  for (const family of FAMILIES) {
    if (family.eras.includes(index)) return family;
  }
  return FAMILIES[0];
}
