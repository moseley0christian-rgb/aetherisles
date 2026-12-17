/**
 * Seeded generator copied from the prototype (`src/world.js` at baseline-prototype-v0).
 * Same seed, same call order, same results.
 * @param {number} a
 * @returns {() => number}
 */
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 59), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Serializable generator. `s` is the same integer `mulberry32` closes over.
 * Saving `s` and constructing again resumes the stream after a JSON round-trip.
 * @param {number} seed
 * @returns {{ s: number }}
 */
export function createRng(seed) {
  return { s: seed | 0 };
}

/**
 * @param {{ s: number }} rng
 * @returns {number}
 */
export function rngNext(rng) {
  let a = rng.s | 0;
  a = (a + 0x6d2b79f5) | 0;
  rng.s = a;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 59), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
