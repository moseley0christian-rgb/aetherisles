/**
 * Sky-isle poses. Pad, shrine, and surface positions come from these numbers.
 * The view copies the pose onto each isle group after the step.
 * Island definitions load from `data/islands.json`. Locals are derived from `r`.
 */
import islandTable from '../data/islands.json' with { type: 'json' };

/** @typedef {import('./state.js').SimState} SimState */

/**
 * @typedef {Object} IslandDef
 * @property {string} name
 * @property {number} x
 * @property {number} z
 * @property {number} y
 * @property {number} r
 * @property {number} accent
 * @property {number} rotSpeed
 * @property {number} phase
 * @property {number} unlockEra
 * @property {string|null} founder
 * @property {{ x: number, z: number }} padLocal
 * @property {{ x: number, z: number }} shrineLocal
 * @property {{ x: number, z: number }} treeLocal
 * @property {{ x: number, z: number }} pondLocal
 * @property {{ x: number, z: number }} homeLocal
 */

/**
 * @typedef {Object} SkyPose
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} yaw
 * @property {number} scale
 * @property {number} ease
 */

/**
 * @param {string} hex
 */
function accentNumber(hex) {
  return Number.parseInt(hex.slice(1), 16);
}

const DEFS = islandTable.map((row) => {
  const d = {
    name: row.name,
    x: row.x,
    z: row.z,
    y: row.y,
    r: row.r,
    accent: accentNumber(row.accent),
    rotSpeed: row.rotSpeed,
    phase: row.phase,
    unlockEra: row.unlockEra,
    founder: row.founder || null,
  };
  d.padLocal = { x: d.r * 0.34, z: d.r * 0.30 };
  d.shrineLocal = { x: -d.r * 0.34, z: d.r * 0.20 };
  d.treeLocal = { x: d.r * 0.04, z: -d.r * 0.24 };
  d.pondLocal = { x: -d.r * 0.02, z: d.r * 0.46 };
  d.homeLocal = { x: d.r * 0.08, z: d.r * 0.02 };
  return d;
});

/** @type {ReadonlyArray<IslandDef>} */
export const ISLAND_DEFS = DEFS;

/** @param {number} th */
export function skyShapeR(th) {
  return 1 + 0.08 * Math.sin(3 * th + 0.5) + 0.04 * Math.cos(5 * th);
}

/**
 * @param {IslandDef} def
 * @param {number} lx
 * @param {number} lz
 */
export function topYLocal(def, lx, lz) {
  const nx = lx / def.r;
  const nz = lz / def.r;
  const th = Math.atan2(nz, nx);
  const R = skyShapeR(th);
  const t = Math.min(1, Math.hypot(nx, nz) / R);
  return (0.035 + 0.06 * (1 - t * t) + 0.012 * Math.sin(nx * 5 + nz * 3)) * def.r;
}

/**
 * @param {IslandDef} def
 * @param {number} skyBlend
 * @param {number} elapsed
 * @returns {SkyPose}
 */
export function skyPose(def, skyBlend, elapsed) {
  const blend = Math.min(1, Math.max(0, skyBlend));
  const ease = 1 - (1 - blend) ** 3;
  return {
    x: def.x,
    y: def.y + (1 - ease) * 58 + Math.sin(elapsed * 0.5 + def.phase) * 0.45 * ease,
    z: def.z,
    yaw: def.phase + elapsed * def.rotSpeed * (0.2 + 0.8 * ease),
    scale: 0.72 + 0.28 * ease,
    ease,
  };
}

/**
 * @param {number} skyBlend
 * @param {number} elapsed
 * @returns {SkyPose[]}
 */
export function skyPoses(skyBlend, elapsed) {
  return ISLAND_DEFS.map((def) => skyPose(def, skyBlend, elapsed));
}

/**
 * Per-isle blends. A closed isle stays at blend 0.
 * @param {number[]|undefined} blends
 * @param {number} elapsed
 * @returns {SkyPose[]}
 */
export function skyPosesFromBlends(blends, elapsed) {
  return ISLAND_DEFS.map((def, i) => skyPose(def, blends && blends[i] != null ? blends[i] : 0, elapsed));
}

/**
 * @param {{ skyIsleBlend?: number[], skyBlend?: number }} state
 * @param {number} index
 */
export function blendOf(state, index) {
  if (state && state.skyIsleBlend && state.skyIsleBlend[index] != null) return state.skyIsleBlend[index];
  return state && state.skyBlend ? state.skyBlend : 0;
}

/**
 * @param {{ skyIslesOpen?: boolean[], skyOpen?: boolean }} state
 * @param {number} index
 */
export function isleIsOpen(state, index) {
  if (state && state.skyIslesOpen) return !!state.skyIslesOpen[index];
  return !!(state && state.skyOpen);
}

/**
 * @param {number} index
 * @param {number} skyBlend
 * @param {number} elapsed
 * @returns {SkyPose|null}
 */
export function poseOf(index, skyBlend, elapsed) {
  const def = ISLAND_DEFS[index];
  if (!def) return null;
  return skyPose(def, skyBlend, elapsed);
}

/**
 * @param {number} index
 * @param {{ skyIsleBlend?: number[], skyBlend?: number, elapsed: number }} state
 */
export function poseOn(index, state) {
  return poseOf(index, blendOf(state, index), state.elapsed);
}

/**
 * @param {number} index
 * @param {number} lx
 * @param {number} lz
 * @param {SkyPose} pose
 */
export function skyLocalToWorld(index, lx, lz, pose) {
  const def = ISLAND_DEFS[index];
  if (!def) return { x: 0, y: 0, z: 0 };
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  const sc = pose.scale;
  return {
    x: pose.x + (lx * c + lz * s) * sc,
    y: pose.y + topYLocal(def, lx, lz) * sc,
    z: pose.z + (-lx * s + lz * c) * sc,
  };
}

/**
 * @param {number} index
 * @param {number} wx
 * @param {number} wz
 * @param {SkyPose} pose
 */
export function skyWorldToLocal(index, wx, wz, pose) {
  const sc = pose.scale || 1;
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  const dx = (wx - pose.x) / sc;
  const dz = (wz - pose.z) / sc;
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}

/**
 * @param {number} index
 * @param {number} wx
 * @param {number} wz
 * @param {SkyPose} pose
 */
export function skySurfaceAt(index, wx, wz, pose) {
  const def = ISLAND_DEFS[index];
  if (!def) return 0;
  const q = skyWorldToLocal(index, wx, wz, pose);
  return pose.y + topYLocal(def, q.lx, q.lz) * pose.scale;
}

/**
 * @param {number} index
 * @param {number} wx
 * @param {number} wz
 * @param {number} margin
 * @param {SkyPose} pose
 */
export function skyClampToIsland(index, wx, wz, margin, pose) {
  const def = ISLAND_DEFS[index];
  if (!def) return { x: wx, z: wz };
  const q = skyWorldToLocal(index, wx, wz, pose);
  let lx = q.lx;
  let lz = q.lz;
  const th = Math.atan2(lz, lx);
  const Rl = skyShapeR(th);
  const sc = pose.scale;
  const R = Math.max(def.r * 0.2, Rl * def.r - margin / sc);
  const r = Math.hypot(lx, lz);
  if (r > R && r > 1e-8) {
    lx = (lx / r) * R;
    lz = (lz / r) * R;
  }
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  return { x: pose.x + (lx * c + lz * s) * sc, z: pose.z + (-lx * s + lz * c) * sc };
}

/**
 * @param {number} index
 * @param {number} skyBlend
 * @param {number} elapsed
 */
export function skyPadWorld(index, skyBlend, elapsed) {
  const def = ISLAND_DEFS[index];
  const pose = poseOf(index, skyBlend, elapsed);
  if (!def || !pose) return { x: 0, y: 0, z: 0 };
  return skyLocalToWorld(index, def.padLocal.x, def.padLocal.z, pose);
}

/**
 * @param {number} index
 * @param {number} skyBlend
 * @param {number} elapsed
 */
export function skyShrineWorld(index, skyBlend, elapsed) {
  const def = ISLAND_DEFS[index];
  const pose = poseOf(index, skyBlend, elapsed);
  if (!def || !pose) return { x: 0, y: 0, z: 0 };
  return skyLocalToWorld(index, def.shrineLocal.x, def.shrineLocal.z, pose);
}
