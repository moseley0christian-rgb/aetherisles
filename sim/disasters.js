/**
 * Autonomous wildfire, quake, and blight.
 * Tuning lives in `data/disasters.json`. God powers call `cureBlight`; rain is
 * read off `state.rainTime` during the step. Draws use `state.societyRng` only.
 */
import disasterTable from '../data/disasters.json' with { type: 'json' };
import { CIV_RULES, chillMood, civById, damageAt } from './civs.js';
import { rngNext } from './rng.js';

/** @type {typeof disasterTable} */
export const DISASTER_RULES = disasterTable;

const KINDS = ['wildfire', 'quake', 'blight'];

/**
 * @param {import('./state.js').SimState} state
 * @param {string} civId
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {object[]} events
 */
function fellCitizenNear(state, x, z, radius, events) {
  if (state.elapsed < DISASTER_RULES.casualtyEarliest) return null;
  let idx = -1;
  for (let i = 0; i < state.citizens.length; i++) {
    const c = state.citizens[i];
    if (c.skyIsle >= 0) continue;
    if (Math.hypot(c.x - x, c.z - z) > radius) continue;
    if (c.state === 'player') {
      if (idx < 0) idx = i;
      continue;
    }
    idx = i;
    break;
  }
  if (idx < 0) return null;
  const c = state.citizens[idx];
  state.citizens.splice(idx, 1);
  if (c.id === state.possessedId) {
    state.possessedId = 0;
    state.selectedId = 0;
    state.mode = 'god';
  } else if (c.id === state.selectedId) {
    state.selectedId = 0;
    if (state.mode === 'watch') state.mode = 'god';
  }
  const civ = c.civId ? civById(state, c.civId) : null;
  if (civ) civ.morale = clampMorale(civ.morale - CIV_RULES.morale.disaster);
  return c;
}

/**
 * @param {number} value
 */
function clampMorale(value) {
  return Math.max(CIV_RULES.morale.min, Math.min(CIV_RULES.morale.max, value));
}

/**
 * @param {{ s: number }} rng
 */
function rollKind(rng) {
  const w = DISASTER_RULES.weights;
  const total = (w.wildfire || 0) + (w.quake || 0) + (w.blight || 0);
  let roll = rngNext(rng) * (total || 1);
  for (const kind of KINDS) {
    roll -= w[kind] || 0;
    if (roll <= 0) return kind;
  }
  return 'wildfire';
}

/**
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {object[]} events
 */
function spawnDisaster(state, rng, events) {
  if (!state.structures.length) return;
  const kind = rollKind(rng);
  const spec = DISASTER_RULES[kind];
  const spot = state.structures[(rngNext(rng) * state.structures.length) | 0];
  const owner = spot.civId ? civById(state, spot.civId) : null;
  const disaster = {
    id: state.nextDisasterId++,
    kind,
    x: spot.x,
    z: spot.z,
    radius: spec.radius,
    remaining: spec.duration,
    intensity: spec.intensity,
    pulse: spec.pulseEvery,
    kills: 0,
  };
  state.disasters.push(disaster);
  const where = owner ? owner.name : 'the isle';
  const line = kind === 'wildfire'
    ? 'Wildfire takes hold near ' + where
    : kind === 'quake'
      ? 'A quake splits the ground near ' + where
      : 'Blight settles on the fields near ' + where;
  events.push({ type: 'chronicle', text: line });
  events.push({ type: 'fx', kind: kind === 'quake' ? 'disaster-quake' : kind, x: spot.x, z: spot.z, radius: spec.radius });
}

/**
 * Bless and New Life clear a blight whose center the brush can reach.
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {object[]} events
 */
export function cureBlight(state, x, z, radius, events) {
  if (!state.disasters) return 0;
  let cured = 0;
  state.disasters = state.disasters.filter((d) => {
    if (d.kind !== 'blight') return true;
    if (Math.hypot(d.x - x, d.z - z) > radius + d.radius) return true;
    cured++;
    return false;
  });
  if (cured) events.push({ type: 'chronicle', text: 'The blight recedes' });
  return cured;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 */
export function stepDisasters(state, dt, events) {
  if (state.phase !== 'playing') return;
  const rng = { s: state.societyRng | 0 };
  /** @type {object[]} */
  const alive = [];
  let shake = 0;
  for (const d of state.disasters) {
    const spec = DISASTER_RULES[d.kind];
    if (!spec) continue;
    d.remaining -= dt;
    const raining = d.kind === 'wildfire' && state.rainTime > 0;
    if (raining) {
      d.intensity -= spec.quench * dt;
      if (d.intensity <= 0) {
        events.push({ type: 'chronicle', text: 'Rain smothers the wildfire' });
        events.push({ type: 'fx', kind: 'wildfire-out', x: d.x, z: d.z, radius: d.radius });
        continue;
      }
    } else if (d.kind === 'wildfire') {
      d.radius = Math.min(spec.maxRadius, d.radius + spec.spread * dt);
    }
    if (d.remaining <= 0) {
      const line = d.kind === 'wildfire' ? 'The wildfire burns out' : d.kind === 'quake' ? 'The quake stills' : 'The blight loosens its hold';
      events.push({ type: 'chronicle', text: line });
      continue;
    }
    const scale = raining ? spec.rainDamageScale : 1;
    const power = Math.max(0, d.intensity) * scale * dt;
    damageAt(state, d.x, d.z, d.radius, spec.damage * power, spec.fieldDamage * power, spec.treeDamage * power);
    chillMood(state, d.x, d.z, d.radius, DISASTER_RULES.moodPerSecond * d.intensity * dt);
    const owner = state.structures.find((s) => Math.hypot(s.x - d.x, s.z - d.z) < 1e-6);
    if (owner && owner.civId) {
      const civ = civById(state, owner.civId);
      if (civ) civ.morale = clampMorale(civ.morale - DISASTER_RULES.moodPerSecond * 0.15 * dt);
    }
    d.pulse -= dt;
    if (d.pulse <= 0) {
      d.pulse += spec.pulseEvery;
      if (!raining && d.kills < DISASTER_RULES.maxKills && state.elapsed >= DISASTER_RULES.casualtyEarliest) {
        const dead = fellCitizenNear(state, d.x, d.z, d.radius, events);
        if (dead) {
          d.kills += 1;
          const label = d.kind === 'wildfire' ? 'The wildfire' : d.kind === 'quake' ? 'The quake' : 'The blight';
          events.push({ type: 'chronicle', text: label + ' claims ' + dead.name, citizenId: dead.id, civId: dead.civId });
        }
      }
    }
    if (d.kind === 'quake') shake = Math.max(shake, d.intensity * (spec.shake || 1));
    alive.push(d);
  }
  state.disasters = alive;
  state.quakeShake = shake;
  state.disasterTimer -= dt;
  const room = state.disasters.length < DISASTER_RULES.maxActive;
  if (state.disasterTimer <= 0) {
    if (room && state.elapsed >= DISASTER_RULES.firstAfter) spawnDisaster(state, rng, events);
    state.disasterTimer += DISASTER_RULES.interval;
  }
  state.societyRng = rng.s;
}
