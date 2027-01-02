import tradeTable from '../data/trade.json' with { type: 'json' };
import { clamp, lerp, sstep } from './math.js';

/** Plaza center. Copied from `createWorld` in the prototype. */
export const PLAZA = { x: 5, z: 7 };

/** Ancestor-tree position. Copied from `createWorld` in the prototype. */
export const TREE_POS = { x: -11, z: -9 };

/** Owner decision: main isle and sky isles are about 1.5× wider. */
export const LAND_SCALE = tradeTable.landScale;

/**
 * Prototype isle radius. The seeded village still uses this rim so seed 90210
 * keeps the same houses, fields, forest spots, and blooms.
 * @param {number} theta
 * @returns {number}
 */
export function layoutRadiusAt(theta) {
  return 92.0 + 6.2 * Math.sin(3 * theta + 0.6) + 3.3 * Math.sin(5 * theta + 1.7) + 2.0 * Math.cos(7 * theta);
}

/**
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function rawHeight(x, z) {
  const r = Math.hypot(x, z);
  const base = 1.45 + 2.1 * Math.pow(clamp(1 - r / 108, 0, 1), 1.15);
  const hills = 1.0 * Math.sin(x * 0.052 + 0.7) * Math.cos(z * 0.046 - 0.4) + 0.52 * Math.sin((x + z) * 0.082 + 1.3);
  return base + hills;
}

const PLAZA_H = rawHeight(PLAZA.x, PLAZA.z);
const TREE_H = rawHeight(TREE_POS.x, TREE_POS.z);

/**
 * @param {number} theta
 * @returns {number}
 */
export function radiusAt(theta) {
  return layoutRadiusAt(theta) * LAND_SCALE;
}

/**
 * One god-shaped terrain edit: `raise` adds `amount`, `lower` cuts down to
 * `floor`, and `flatten` lerps toward `height`. The weight is 1 inside
 * `inner` and eases to 0 at `radius`. Pure, no clock and no RNG.
 * @param {number} h
 * @param {number} x
 * @param {number} z
 * @param {readonly any[]} [edits]
 * @returns {number}
 */
function applyTerrainEdits(h, x, z, edits) {
  if (!edits || !edits.length) return h;
  for (let i = 0; i < edits.length; i++) {
    const e = edits[i];
    const r = e.radius;
    if (!(r > 0)) continue;
    const dx = x - e.x;
    const dz = z - e.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    const d = Math.sqrt(d2);
    const inner = Math.max(0, Math.min(r, e.inner || 0));
    const w = 1 - sstep(inner, r, d);
    if (!(w > 0)) continue;
    if (e.kind === 'raise') {
      h += (e.amount || 0) * w;
    } else if (e.kind === 'lower') {
      const floor = Number.isFinite(e.floor) ? e.floor : 0;
      h -= Math.min((e.amount || 0) * w, Math.max(0, h - floor));
    } else if (e.kind === 'flatten') {
      const blend = Math.max(0, Math.min(1, (e.blend == null ? 1 : e.blend) * w));
      h = lerp(h, e.height, blend);
    } else if (e.kind === 'paint' && e.surface === 'water') {
      const depth = Number.isFinite(e.depth) ? e.depth : 0;
      h -= Math.min(depth * w, Math.max(0, h));
    }
  }
  return h;
}

/**
 * Rise over run from a fixed sample. Pure terrain query. No clock and no RNG.
 * @param {number} x
 * @param {number} z
 * @param {readonly any[]} [edits] God-shaped terrain edits applied on top of the seed.
 * @returns {number}
 */
export function slopeAt(x, z, edits) {
  const e = 0.8;
  const hx = groundHeight(x + e, z, edits) - groundHeight(x - e, z, edits);
  const hz = groundHeight(x, z + e, edits) - groundHeight(x, z - e, edits);
  return Math.hypot(hx, hz) / (2 * e);
}

/**
 * Terrain height: the seeded height, then any god-shaped terrain edits in order.
 * @param {number} x
 * @param {number} z
 * @param {readonly any[]} [edits]
 * @returns {number}
 */
export function groundHeight(x, z, edits) {
  let h = rawHeight(x, z);
  const dp = Math.hypot(x - PLAZA.x, z - PLAZA.z);
  h = lerp(h, PLAZA_H, 1 - sstep(7.0, 11.5, dp));
  const dt = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);
  h = lerp(h, TREE_H, (1 - sstep(8.0, 12.5, dt)) * 0.92);
  const r = Math.hypot(x, z);
  const rr = radiusAt(Math.atan2(z, x));
  const rim = sstep(0.86, 1.02, r / rr);
  return applyTerrainEdits(lerp(h, 0.55, rim * 0.8), x, z, edits);
}

/**
 * Ground height for a state, including its saved terrain edits.
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function heightAt(state, x, z) {
  return groundHeight(x, z, state && state.terrainEdits);
}

/**
 * Slope for a state, including its saved terrain edits.
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function slopeAtState(state, x, z) {
  return slopeAt(x, z, state && state.terrainEdits);
}

/**
 * @param {number} x
 * @param {number} z
 * @param {number} [margin]
 * @returns {{ x: number, z: number }}
 */
export function clampToIsland(x, z, margin = 1.5) {
  const r = Math.hypot(x, z);
  if (r < 1e-4) return { x, z };
  const R = Math.max(4, radiusAt(Math.atan2(z, x)) - margin);
  if (r <= R) return { x, z };
  return { x: (x / r) * R, z: (z / r) * R };
}
