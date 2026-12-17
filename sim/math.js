/** @param {number} v @param {number} a @param {number} b */
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** @param {number} a @param {number} b @param {number} t */
export const lerp = (a, b, t) => a + (b - a) * t;

/** Smoothstep copied from the prototype. @param {number} a @param {number} b @param {number} x */
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
