/**
 * Dug river channels made by the Dig River task power. The seeded river in
 * `sim/river.js` stays the prototype polyline; canals are plain state records
 * with a centre, a rotation, a length, and a half width.
 */

/**
 * @typedef {Object} CanalRecord
 * @property {number} id
 * @property {number} taskId
 * @property {number} x
 * @property {number} z
 * @property {number} rot Direction of the channel in radians.
 * @property {number} length Full length of the channel.
 * @property {number} halfWidth Half width of the water.
 * @property {string|null} civId Tribe that dug it.
 */

/**
 * Points along a canal, ends included.
 * @param {{ x: number, z: number, rot: number, length: number }} canal
 * @param {number} [count]
 * @returns {{ x: number, z: number }[]}
 */
export function canalPoints(canal, count = 9) {
  const n = Math.max(2, count | 0);
  const dx = Math.cos(canal.rot);
  const dz = Math.sin(canal.rot);
  const half = canal.length / 2;
  /** @type {{ x: number, z: number }[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = -half + (i / (n - 1)) * canal.length;
    out.push({ x: canal.x + dx * t, z: canal.z + dz * t });
  }
  return out;
}

/**
 * Shortest distance from a point to the canal centreline.
 * @param {number} x
 * @param {number} z
 * @param {{ x: number, z: number, rot: number, length: number }} canal
 */
export function distToCanal(x, z, canal) {
  const dx = Math.cos(canal.rot);
  const dz = Math.sin(canal.rot);
  const px = x - canal.x;
  const pz = z - canal.z;
  const half = canal.length / 2;
  const along = Math.max(-half, Math.min(half, px * dx + pz * dz));
  return Math.hypot(px - dx * along, pz - dz * along);
}
