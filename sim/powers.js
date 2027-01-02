import { CIV_RULES, calmArea, disruptSquads, repairArea } from './civs.js';
import { BRUSH, ERAS, POWERS } from './constants.js';
import { applyProgress } from './clock.js';
import { DISASTER_RULES, cureBlight } from './disasters.js';
import { CITIZEN_CAP, applyArea, makeCitizen, onEra, pickRole, populationCap, strikeAt } from './citizens.js';
import { clamp } from './math.js';
import { clearWeather, pushPaint, setWeather, spawnWildlife, terrainEditRoom, wildlifeRoom } from './nature.js';
import { rngNext } from './rng.js';
import { clampToIsland, heightAt, radiusAt } from './terrain.js';
import { syncSkyUnlocks } from './trade.js';

/** Flight time copied from the effect rock (`dur: 0.58`). */
export const METEOR_DELAY = 0.58;

/** Impact radius copied from the effect's impact call. Brush `M` keeps this. */
export const METEOR_RADIUS = 6.5;

/** Duration the cast passes into the rain effect. */
export const RAIN_DURATION = 15;

/**
 * @param {string} brush
 * @returns {number}
 */
export function brushScale(brush) {
  const scale = BRUSH.scale[brush];
  return typeof scale === 'number' ? scale : BRUSH.scale.M;
}

/**
 * Scale a base radius by the brush and clamp it. `0` stays `0` (not an area).
 * @param {number} base
 * @param {string} brush
 * @returns {number}
 */
export function scaledRadius(base, brush) {
  const raw = (Number(base) || 0) * brushScale(brush);
  if (raw <= 0) return 0;
  return clamp(raw, BRUSH.radiusMin, BRUSH.radiusMax);
}

/**
 * Live radius for an area power. Non-area powers return `0`.
 * @param {string} power
 * @param {string} brush
 * @returns {number}
 */
export function powerRadius(power, brush) {
  const def = POWERS[power];
  if (!def || !def.area) return 0;
  return scaledRadius(def.radius || 0, brush);
}

/**
 * Tight smite radius. It scales with the brush and never exceeds the outer radius.
 * @param {string} power
 * @param {string} brush
 * @returns {number}
 */
export function powerSmiteRadius(power, brush) {
  const def = POWERS[power];
  if (!def || !def.smiteRadius) return 0;
  const outer = powerRadius(power, brush);
  const raw = def.smiteRadius * brushScale(brush);
  const hi = outer > 0 ? outer : BRUSH.radiusMax;
  const lo = Math.min(BRUSH.radiusMin, hi);
  return clamp(raw, lo, hi);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} amount
 * @param {object[]} events
 */
export function gainProgress(state, amount, events) {
  const applied = applyProgress(state, amount);
  state.progress = applied.progress;
  state.eraIndex = applied.eraIndex;
  state.skyOpen = applied.skyOpen;
  state.eraMilestones = applied.eraMilestones;
  for (const ev of applied.events) {
    events.push(ev);
    onEra(state, ev.eraIndex);
  }
  syncSkyUnlocks(state, events);
}

/**
 * @param {import('./state.js').SimState} state
 * @returns {boolean}
 */
function lifeRoom(state) {
  const def = POWERS.new_life;
  const mainCount = state.citizens.filter((c) => c.skyIsle < 0).length;
  const people = mainCount < populationCap(state) && mainCount < CITIZEN_CAP;
  const blooms = state.blooms.length < (def.bloomCap || 0);
  return people || blooms;
}

/**
 * Field records in reach of a Harvest cast. Only standing fields count.
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @returns {Record<string, any>[]}
 */
export function harvestFields(state, x, z, radius) {
  /** @type {Record<string, any>[]} */
  const out = [];
  for (const s of state.structures || []) {
    if (s.kind !== 'field' || s.collapsed) continue;
    if (Math.hypot(s.x - x, s.z - z) <= radius) out.push(s);
  }
  return out;
}

/**
 * Main-island tribes whose home or people lie inside the brush.
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @returns {Record<string, any>[]}
 */
export function bountyCivs(state, x, z, radius) {
  const out = [];
  for (const civ of state.civs || []) {
    if (civ.location !== 'main-island' || !civ.home) continue;
    if (Math.hypot(civ.home.x - x, civ.home.z - z) <= radius) {
      out.push(civ);
      continue;
    }
    const near = (state.citizens || []).some((c) => c.skyIsle < 0 && c.civId === civ.id && Math.hypot(c.x - x, c.z - z) <= radius);
    if (near) out.push(civ);
  }
  return out;
}

/**
 * What a Restore cast can mend in reach: damaged works, blights or wildfires
 * that touch the brush, and main-isle citizens who feel the light.
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 */
export function restoreTargets(state, x, z, radius) {
  /** @type {Record<string, any>[]} */
  const structures = [];
  for (const s of state.structures || []) {
    if (Math.hypot(s.x - x, s.z - z) > radius) continue;
    if (s.collapsed || (Number.isFinite(s.integrity) && s.integrity < 1)) structures.push(s);
  }
  /** @type {Record<string, any>[]} */
  const disasters = [];
  for (const d of state.disasters || []) {
    if (d.kind !== 'blight' && d.kind !== 'wildfire') continue;
    if (Math.hypot(d.x - x, d.z - z) <= radius + (d.radius || 0)) disasters.push(d);
  }
  /** @type {Record<string, any>[]} */
  const citizens = [];
  for (const c of state.citizens || []) {
    if (c.skyIsle >= 0) continue;
    if (Math.hypot(c.x - x, c.z - z) <= radius) citizens.push(c);
  }
  return { structures, disasters, citizens };
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string} power
 * @param {number} x
 * @param {number} z
 * @returns {'inactive'|'edge'|'cooldown'|'faith'|'full'|'blooms-full'|'no-fields'|'no-tribe'|'nothing'|'disaster-full'|'edits-full'|'wildlife-full'|null}
 */
export function castFailure(state, power, x, z) {
  if (state.phase !== 'playing' || !POWERS[power]) return 'inactive';
  const def = POWERS[power];
  const lim = radiusAt(Math.atan2(z, x)) - 1.2;
  if (Math.hypot(x, z) > lim) return 'edge';
  if ((state.cooldowns[power] || 0) > 0.02) return 'cooldown';
  const cost = def.faithCost || 0;
  if (cost > 0 && state.faith + 1e-6 < cost) return 'faith';
  if (power === 'harvest' && harvestFields(state, x, z, powerRadius('harvest', state.brush)).length === 0) return 'no-fields';
  if (power === 'new_life' && !lifeRoom(state)) return 'full';
  if (power === 'bloom' && state.blooms.length >= (def.bloomCap || 0)) return 'blooms-full';
  if (power === 'bounty' && bountyCivs(state, x, z, powerRadius(power, state.brush)).length === 0) return 'no-tribe';
  if (power === 'restore') {
    const found = restoreTargets(state, x, z, powerRadius(power, state.brush));
    if (!found.structures.length && !found.disasters.length && !found.citizens.length) return 'nothing';
  }
  if (power === 'wildfire' && (state.disasters || []).length >= DISASTER_RULES.maxActive) return 'disaster-full';
  if (def.effect === 'accord' && bountyCivs(state, x, z, powerRadius(power, state.brush)).length === 0) return 'no-tribe';
  if (def.effect === 'wildlife' && wildlifeRoom(state) <= 0) return 'wildlife-full';
  if (def.effect === 'plague' && (state.disasters || []).length >= DISASTER_RULES.maxActive) return 'disaster-full';
  if (def.effect === 'paint' || def.effect === 'flood' || def.effect === 'sinkhole') {
    if (!terrainEditRoom(state, 1)) return 'edits-full';
  }
  if (def.effect === 'volcano' && !terrainEditRoom(state, 2)) return 'edits-full';
  return null;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>[]} killed
 */
function noteCasualties(state, killed) {
  if (!killed.length) return;
  if (killed.some((c) => c.id === state.possessedId)) {
    state.possessedId = 0;
    state.selectedId = 0;
    state.mode = 'god';
  } else if (killed.some((c) => c.id === state.selectedId)) {
    state.selectedId = 0;
    if (state.mode === 'watch') state.mode = 'god';
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {number} push
 * @param {number} mood
 */
function scatterCitizens(state, x, z, radius, push, mood) {
  let count = 0;
  for (const c of state.citizens) {
    if (c.skyIsle >= 0) continue;
    let dx = c.x - x;
    let dz = c.z - z;
    let dist = Math.hypot(dx, dz);
    if (dist > radius) continue;
    if (dist < 0.2) {
      const angle = (c.id * 2.399963229728653) % (Math.PI * 2);
      dx = Math.cos(angle);
      dz = Math.sin(angle);
      dist = 1;
    }
    const strength = push * (1 - Math.min(dist, radius) / radius);
    const q = clampToIsland(c.x + (dx / dist) * strength, c.z + (dz / dist) * strength, 2.5);
    c.x = q.x;
    c.z = q.z;
    c.y = heightAt(state, q.x, q.z);
    c.tx = q.x;
    c.tz = q.z;
    c.mood = clamp(c.mood + mood, 5, 100);
    count++;
  }
  return count;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {number} pull
 * @param {number} pullMax
 */
function pullCitizens(state, x, z, radius, pull, pullMax) {
  let count = 0;
  for (const c of state.citizens) {
    if (c.skyIsle >= 0) continue;
    const dx = x - c.x;
    const dz = z - c.z;
    const dist = Math.hypot(dx, dz);
    if (dist > radius || dist < 0.35) continue;
    const step = Math.min(dist * pull, pullMax, dist - 0.35);
    if (step <= 0) continue;
    const q = clampToIsland(c.x + (dx / dist) * step, c.z + (dz / dist) * step, 2.5);
    c.x = q.x;
    c.z = q.z;
    c.y = heightAt(state, q.x, q.z);
    c.tx = q.x;
    c.tz = q.z;
    count++;
  }
  return count;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {{ s: number }} rng
 * @param {number} x
 * @param {number} z
 * @param {number} count
 * @param {number} cap
 * @param {number} radius
 */
function spawnBlooms(state, rng, x, z, count, cap, radius) {
  let nextId = 0;
  for (const bloom of state.blooms) if (bloom.id >= nextId) nextId = bloom.id + 1;
  let made = 0;
  const spread = Math.max(1.2, radius * 0.55);
  while (made < count && state.blooms.length < cap) {
    const angle = rngNext(rng) * Math.PI * 2;
    const ring = rngNext(rng) * spread;
    const q = clampToIsland(x + Math.cos(angle) * ring, z + Math.sin(angle) * ring, 2.4);
    state.blooms.push({
      id: nextId++,
      x: q.x,
      z: q.z,
      y: heightAt(state, q.x, q.z),
      active: true,
      timer: 0,
    });
    made++;
  }
  return made;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {string} power
 * @param {number} x
 * @param {number} z
 * @param {object[]} events
 */
export function applyCast(state, power, x, z, events) {
  const def = POWERS[power];
  state.cooldowns[power] = def.cd;
  const cost = def.faithCost || 0;
  if (cost > 0) state.faith = clamp(state.faith - cost, 0, 100);
  const radius = powerRadius(power, state.brush);
  if (power === 'bless') {
    const n = applyArea(state, x, z, radius, { mood: 24 });
    state.faith = clamp(state.faith + 8, 0, 100);
    gainProgress(state, 0.26, events);
    events.push({ type: 'fx', kind: 'bless', x, z, radius });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'flash', kind: 'bless' });
    events.push({ type: 'chronicle', text: 'A golden blessing washes over the land — ' + n + ' souls feel their spirit lift' });
    events.push({ type: 'toast', text: 'Blessing — spirits, faith and the age advance' });
    const cured = cureBlight(state, x, z, radius, events);
    const mended = repairArea(state, x, z, radius, CIV_RULES.intervention.blessRepair);
    if (cured || mended) events.push({ type: 'chronicle', text: 'The blessing steadies wounded ground' + (cured ? ' and lifts the blight' : '') });
  } else if (power === 'harvest') {
    // Harvest reads the field records in reach. No field in reach is a cast
    // failure, so this branch always finds at least one.
    const found = harvestFields(state, x, z, radius);
    const capFields = Math.max(1, Number(def.maxFields) || found.length);
    const used = found.slice(0, capFields);
    const food = clamp((Number(def.yieldPerField) || 0) * used.length, 0, 120);
    state.food = clamp(state.food + food, 0, 120);
    state.faith = clamp(state.faith + (Number(def.faithGain) || 0), 0, 100);
    gainProgress(state, Number(def.progress) || 0, events);
    events.push({ type: 'fx', kind: 'harvest', x, z });
    events.push({ type: 'sound', name: 'gather' });
    events.push({ type: 'flash', kind: 'harvest' });
    events.push({ type: 'chronicle', text: 'Bountiful harvest — ' + used.length + ' fields gathered, the granaries fill' });
    events.push({ type: 'toast', text: 'Harvest — +' + Math.round(food) + ' food from ' + used.length + (used.length === 1 ? ' field' : ' fields') });
  } else if (power === 'meteor') {
    state.meteorCasts++;
    state.pendingMeteors.push({ x, z, remaining: METEOR_DELAY, radius: radius || METEOR_RADIUS });
    events.push({ type: 'fx', kind: 'meteor', x, z, radius });
    events.push({ type: 'chronicle', text: 'A star is falling…' });
    events.push({ type: 'toast', text: 'Meteor — brace the world' });
  } else if (power === 'rain') {
    state.rainTime = Math.max(state.rainTime, RAIN_DURATION);
    state.faith = clamp(state.faith + 3, 0, 100);
    gainProgress(state, 0.12, events);
    events.push({ type: 'fx', kind: 'rain' });
    events.push({ type: 'flash', kind: 'rain' });
    events.push({ type: 'sound', name: 'gather' });
    events.push({ type: 'chronicle', text: 'Gentle rain sweeps across the isle — the fields drink deep' });
    events.push({ type: 'toast', text: 'Rain — harvests and spirits rise for a while' });
  } else if (power === 'lightning') {
    const smiteR = powerSmiteRadius(power, state.brush);
    /** @type {Record<string, any>[]} */
    const killed = [];
    let witnesses = 0;
    for (let i = state.citizens.length - 1; i >= 0; i--) {
      const c = state.citizens[i];
      if (c.skyIsle >= 0) continue;
      const dist = Math.hypot(c.x - x, c.z - z);
      if (dist <= smiteR) {
        killed.push(c);
        state.citizens.splice(i, 1);
      } else if (dist <= radius) {
        c.mood = clamp(c.mood + (def.mood || 0), 5, 100);
        witnesses++;
      }
    }
    noteCasualties(state, killed);
    state.faith = clamp(state.faith + (def.faithGain || 0), 0, 100);
    gainProgress(state, def.progress || 0, events);
    events.push({ type: 'fx', kind: 'lightning', x, z, radius });
    events.push({ type: 'flash', kind: 'lightning' });
    events.push({ type: 'sound', name: 'meteor' });
    if (killed.length) {
      events.push({ type: 'chronicle', text: 'Lightning strikes — ' + killed.length + ' lost, among them ' + killed[0].name + '. ' + witnesses + ' witnesses stand in awe.', citizenId: killed[0].id, civId: killed[0].civId });
      events.push({ type: 'toast', text: 'Lightning — ' + killed.length + ' smitten', tone: 'fire' });
    } else {
      events.push({ type: 'chronicle', text: 'Lightning strikes the open ground — ' + witnesses + ' mortals stare in awe' });
      events.push({ type: 'toast', text: 'Lightning — the sky answers', tone: 'fire' });
    }
    disruptSquads(state, x, z, radius, 'damage', events);
  } else if (power === 'inspire') {
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    gainProgress(state, def.progress || 0, events);
    events.push({ type: 'fx', kind: 'inspire', x, z, radius });
    events.push({ type: 'flash', kind: 'inspire' });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'chronicle', text: 'Inspiration floods the circle — ' + n + ' spirits surge and the age leaps forward' });
    events.push({ type: 'toast', text: 'Inspire — spirits and the age surge' });
  } else if (power === 'new_life') {
    const rng = { s: state.citizenRng | 0 };
    const cap = populationCap(state);
    let born = 0;
    const wantPeople = def.spawnCitizens || 0;
    const mainCount = () => state.citizens.filter((c) => c.skyIsle < 0).length;
    while (born < wantPeople && mainCount() < cap && mainCount() < CITIZEN_CAP) {
      const c = makeCitizen(state, rng, { near: { x, z }, spread: Math.max(2.4, radius * 0.7), age: 0 });
      c.role = pickRole(state.citizens.length, state.eraIndex);
      c.status = 'Called into the world';
      c.routine = '';
      born++;
      events.push({
        type: 'birth',
        name: c.name,
        role: c.role,
        eraName: ERAS[state.eraIndex].name,
        citizenId: c.id,
        civId: c.civId,
      });
    }
    const blooms = spawnBlooms(state, rng, x, z, def.spawnBlooms || 0, def.bloomCap || 0, radius);
    state.citizenRng = rng.s;
    events.push({ type: 'fx', kind: 'new_life', x, z, radius });
    events.push({ type: 'flash', kind: 'new_life' });
    events.push({ type: 'sound', name: 'gather' });
    events.push({ type: 'chronicle', text: 'New life answers — ' + born + ' souls and ' + blooms + ' spirit blooms' });
    events.push({ type: 'toast', text: 'New Life — ' + born + ' souls, ' + blooms + ' blooms' });
    const curedLife = cureBlight(state, x, z, radius, events);
    const mendedLife = repairArea(state, x, z, radius, CIV_RULES.intervention.newLifeRepair);
    if (curedLife || mendedLife) events.push({ type: 'chronicle', text: 'New life knits what blight and battle tore' });
  } else if (power === 'quake') {
    const n = scatterCitizens(state, x, z, radius, def.push || 0, def.mood || 0);
    events.push({ type: 'fx', kind: 'quake', x, z, radius });
    events.push({ type: 'flash', kind: 'quake' });
    events.push({ type: 'sound', name: 'meteor' });
    events.push({ type: 'chronicle', text: 'The isle shudders — ' + n + ' souls are thrown back' });
    events.push({ type: 'toast', text: 'Quake — the ground heaves', tone: 'fire' });
    disruptSquads(state, x, z, radius, 'scatter', events);
  } else if (power === 'shift_sky') {
    const phase = def.phase || 0.5;
    let tod = state.tod + phase;
    if (tod >= 1) {
      tod -= 1;
      state.day += 1;
    }
    state.tod = tod;
    events.push({ type: 'fx', kind: 'shift_sky', x, z });
    events.push({ type: 'flash', kind: 'shift_sky' });
    events.push({ type: 'chronicle', text: 'The heavens shift half a day' });
    events.push({ type: 'toast', text: 'Shift Sky — day and night trade places' });
  } else if (power === 'calm') {
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    state.faith = clamp(state.faith + (def.faithGain || 0), 0, 100);
    events.push({ type: 'fx', kind: 'calm', x, z, radius });
    events.push({ type: 'flash', kind: 'calm' });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'chronicle', text: 'A calm washes wide — ' + n + ' spirits ease' });
    events.push({ type: 'toast', text: 'Calm — the isle breathes' });
    calmArea(state, x, z, radius, events);
  } else if (power === 'magnet') {
    const n = pullCitizens(state, x, z, radius, def.pull || 0, def.pullMax || 0);
    events.push({ type: 'fx', kind: 'magnet', x, z, radius });
    events.push({ type: 'chronicle', text: 'A pull gathers ' + n + ' souls toward one point' });
    events.push({ type: 'toast', text: 'Magnet — ' + n + ' drawn in' });
    disruptSquads(state, x, z, radius, 'pull', events);
  } else if (power === 'blight') {
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    state.faith = clamp(state.faith - (def.faithDrain || 0), 0, 100);
    events.push({ type: 'fx', kind: 'blight', x, z, radius });
    events.push({ type: 'flash', kind: 'blight' });
    events.push({ type: 'chronicle', text: 'Blight creeps through the brush — ' + n + ' spirits dim' });
    events.push({ type: 'toast', text: 'Blight — spirit and faith drain', tone: 'fire' });
  } else if (power === 'bounty') {
    const targets = bountyCivs(state, x, z, radius);
    const gains = def.stock || {};
    for (const civ of targets) {
      for (const key of ['food', 'wood', 'stone', 'wealth']) {
        const add = Number(gains[key]);
        if (!Number.isFinite(add) || !add) continue;
        civ.stock[key] = clamp((civ.stock[key] || 0) + add, 0, CIV_RULES.stockMax);
      }
      civ.morale = clamp((civ.morale || 0) + (Number(def.morale) || 0), CIV_RULES.morale.min, CIV_RULES.morale.max);
    }
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    gainProgress(state, def.progress || 0, events);
    events.push({ type: 'fx', kind: 'bless', x, z, radius });
    events.push({ type: 'flash', kind: 'bless' });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'chronicle', text: 'Bounty falls on ' + targets.map((civ) => civ.name).join(', ') + ' — ' + n + ' souls and their stores rise' });
    events.push({ type: 'toast', text: 'Bounty — ' + targets.length + (targets.length === 1 ? ' tribe' : ' tribes') + ' blessed' });
  } else if (power === 'restore') {
    const repaired = repairArea(state, x, z, radius, Number(def.repair) || 0);
    const cured = cureBlight(state, x, z, radius, events);
    let doused = 0;
    state.disasters = (state.disasters || []).filter((d) => {
      if (d.kind !== 'wildfire') return true;
      if (Math.hypot(d.x - x, d.z - z) > radius + (d.radius || 0)) return true;
      doused++;
      events.push({ type: 'fx', kind: 'wildfire-out', x: d.x, z: d.z, radius: d.radius });
      return false;
    });
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    state.faith = clamp(state.faith + (Number(def.faithGain) || 0), 0, 100);
    gainProgress(state, def.progress || 0, events);
    events.push({ type: 'fx', kind: 'bless', x, z, radius });
    events.push({ type: 'flash', kind: 'bless' });
    events.push({ type: 'sound', name: 'bless' });
    const parts = [];
    if (repaired) parts.push(repaired + ' works mended');
    if (cured) parts.push('the blight lifted');
    if (doused) parts.push(doused + ' wildfire' + (doused === 1 ? '' : 's') + ' doused');
    events.push({ type: 'chronicle', text: 'A restoring light sweeps the land' + (parts.length ? ' — ' + parts.join(', ') : '') + ' — ' + n + ' souls ease' });
    events.push({ type: 'toast', text: 'Restore — ' + (parts.length ? parts.join(', ') : n + ' souls ease') });
  } else if (power === 'bloom') {
    const rng = { s: state.citizenRng | 0 };
    const made = spawnBlooms(state, rng, x, z, def.spawnBlooms || 0, def.bloomCap || 0, radius);
    state.citizenRng = rng.s;
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    gainProgress(state, def.progress || 0, events);
    events.push({ type: 'fx', kind: 'new_life', x, z, radius });
    events.push({ type: 'flash', kind: 'new_life' });
    events.push({ type: 'sound', name: 'gather' });
    events.push({ type: 'chronicle', text: 'Spirit blooms open across the brush — ' + made + ' new blooms, ' + n + ' souls brighten' });
    events.push({ type: 'toast', text: 'Bloom — ' + made + ' new spirit blooms' });
  } else if (power === 'wildfire') {
    const spec = DISASTER_RULES.wildfire;
    if (!Array.isArray(state.disasters)) state.disasters = [];
    state.disasters.push({
      id: state.nextDisasterId++,
      kind: 'wildfire',
      x,
      z,
      radius,
      remaining: spec.duration,
      intensity: spec.intensity,
      pulse: spec.pulseEvery,
      kills: 0,
    });
    events.push({ type: 'fx', kind: 'wildfire', x, z, radius });
    events.push({ type: 'flash', kind: 'blight' });
    events.push({ type: 'sound', name: 'meteor' });
    events.push({ type: 'chronicle', text: 'The sky darkens — a wildfire takes hold at the brush' });
    events.push({ type: 'toast', text: 'Wildfire — the land is set alight', tone: 'fire' });
  } else if (power === 'tempest') {
    const smiteR = powerSmiteRadius(power, state.brush);
    const count = Math.max(1, def.bolts || 1);
    const bolts = [];
    for (let i = 0; i < count; i++) {
      const ring = i === 0 ? 0 : radius * 0.58;
      const angle = i * 2.399963229728653 + 0.7;
      const q = clampToIsland(x + Math.cos(angle) * ring, z + Math.sin(angle) * ring, 2.5);
      bolts.push(q);
    }
    /** @type {Record<string, any>[]} */
    const killed = [];
    for (let i = state.citizens.length - 1; i >= 0; i--) {
      const c = state.citizens[i];
      if (c.skyIsle >= 0) continue;
      if (!bolts.some((b) => Math.hypot(c.x - b.x, c.z - b.z) <= smiteR)) continue;
      killed.push(c);
      state.citizens.splice(i, 1);
    }
    noteCasualties(state, killed);
    const witnesses = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    state.faith = clamp(state.faith + (Number(def.faithGain) || 0), 0, 100);
    gainProgress(state, def.progress || 0, events);
    for (const b of bolts) events.push({ type: 'fx', kind: 'lightning', x: b.x, z: b.z, radius });
    events.push({ type: 'flash', kind: 'lightning' });
    events.push({ type: 'sound', name: 'meteor' });
    if (killed.length) {
      events.push({ type: 'chronicle', text: 'A tempest breaks — ' + bolts.length + ' bolts fall, ' + killed.length + ' lost, among them ' + killed[0].name + '. ' + witnesses + ' witnesses stand in awe.', citizenId: killed[0].id, civId: killed[0].civId });
      events.push({ type: 'toast', text: 'Tempest — ' + killed.length + ' lost to the storm', tone: 'fire' });
    } else {
      events.push({ type: 'chronicle', text: 'A tempest breaks — ' + bolts.length + ' bolts strike the open ground' });
      events.push({ type: 'toast', text: 'Tempest — ' + bolts.length + ' bolts fall', tone: 'fire' });
    }
    disruptSquads(state, x, z, radius, 'damage', events);
  } else if (def.effect) {
    applyExtendedCast(state, def, power, x, z, radius, events);
  }
}

/**
 * Data-driven effects for the later miracle, nature, wrath, and terrain-paint
 * powers. Every amount comes from the power's row in `data/powers.json`.
 * @param {import('./state.js').SimState} state
 * @param {Record<string, any>} def
 * @param {string} power
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {object[]} events
 */
function applyExtendedCast(state, def, power, x, z, radius, events) {
  const effect = def.effect;
  if (effect === 'festival') {
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    state.faith = clamp(state.faith + (Number(def.faithGain) || 0), 0, 100);
    gainProgress(state, Number(def.progress) || 0, events);
    events.push({ type: 'fx', kind: 'calm', x, z, radius });
    events.push({ type: 'flash', kind: 'calm' });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'chronicle', text: 'A festival sweeps the circle — ' + n + ' souls dance and the age warms' });
    events.push({ type: 'toast', text: 'Festival — ' + n + ' spirits lift' });
  } else if (effect === 'oracle') {
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    if (!state.tech || typeof state.tech !== 'object') state.tech = { ideas: 0, science: 0, steel: 0, crystals: 0, energy: 0, wonders: [] };
    state.tech.ideas = (Number(state.tech.ideas) || 0) + (Number(def.ideas) || 0);
    state.faith = clamp(state.faith + (Number(def.faithGain) || 0), 0, 100);
    gainProgress(state, Number(def.progress) || 0, events);
    events.push({ type: 'fx', kind: 'inspire', x, z, radius });
    events.push({ type: 'flash', kind: 'inspire' });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'chronicle', text: 'An oracle speaks — wisdom gathers and ' + n + ' souls listen' });
    events.push({ type: 'toast', text: 'Oracle — +' + (Number(def.ideas) || 0) + ' ideas' });
  } else if (effect === 'feast') {
    const food = Number(def.food) || 0;
    state.food = clamp(state.food + food, 0, 120);
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    gainProgress(state, Number(def.progress) || 0, events);
    events.push({ type: 'fx', kind: 'harvest', x, z });
    events.push({ type: 'flash', kind: 'harvest' });
    events.push({ type: 'sound', name: 'gather' });
    events.push({ type: 'chronicle', text: 'A feast is laid across the land — ' + n + ' souls eat their fill' });
    events.push({ type: 'toast', text: 'Feast — +' + Math.round(food) + ' food' });
  } else if (effect === 'accord') {
    const targets = bountyCivs(state, x, z, radius);
    for (const civ of targets) {
      civ.morale = clamp((civ.morale || 0) + (Number(def.morale) || 0), CIV_RULES.morale.min, CIV_RULES.morale.max);
    }
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    state.faith = clamp(state.faith + (Number(def.faithGain) || 0), 0, 100);
    events.push({ type: 'fx', kind: 'bless', x, z, radius });
    events.push({ type: 'flash', kind: 'bless' });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'chronicle', text: 'Accord is sworn in ' + targets.map((civ) => civ.name).join(', ') + ' — ' + n + ' souls ease' });
    events.push({ type: 'toast', text: 'Accord — ' + targets.length + (targets.length === 1 ? ' tribe' : ' tribes') + ' uplifted' });
  } else if (effect === 'benediction') {
    let n = 0;
    for (const c of state.citizens) {
      if (c.skyIsle >= 0) continue;
      c.mood = clamp(c.mood + (Number(def.mood) || 0), 5, 100);
      n++;
    }
    state.faith = clamp(state.faith + (Number(def.faithGain) || 0), 0, 100);
    gainProgress(state, Number(def.progress) || 0, events);
    events.push({ type: 'fx', kind: 'bless', x, z, radius });
    events.push({ type: 'flash', kind: 'bless' });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'chronicle', text: 'A benediction covers the whole isle — ' + n + ' souls are eased' });
    events.push({ type: 'toast', text: 'Benediction — the isle is eased' });
  } else if (effect === 'weather') {
    const kind = def.weather;
    if (!setWeather(state, kind)) return;
    const fxk = kind === 'fog' ? 'calm' : 'rain';
    events.push({ type: 'fx', kind: fxk, x, z, radius: 0 });
    events.push({ type: 'flash', kind: fxk });
    events.push({ type: 'sound', name: 'gather' });
    const line = kind === 'snow'
      ? 'Snow begins to fall across the isle — slow melt feeds the granaries'
      : kind === 'fog'
        ? 'A pale mist rolls over the isle — quiet faith gathers'
        : 'A storm front breaks over the isle — faith crackles and spirits sink';
    events.push({ type: 'chronicle', text: line });
    events.push({ type: 'toast', text: def.label + ' — the weather turns' });
  } else if (effect === 'sunbreak') {
    clearWeather(state);
    state.rainTime = 0;
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    gainProgress(state, Number(def.progress) || 0, events);
    events.push({ type: 'fx', kind: 'calm', x, z, radius });
    events.push({ type: 'flash', kind: 'calm' });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'chronicle', text: 'The clouds part — sunshine breaks over ' + n + ' souls' });
    events.push({ type: 'toast', text: 'Sunbreak — the sky clears' });
  } else if (effect === 'wildlife') {
    const kind = def.wildlife;
    const made = spawnWildlife(state, kind, def, x, z, radius);
    applyArea(state, x, z, radius, { mood: def.mood || 0 });
    if (def.progress) gainProgress(state, Number(def.progress) || 0, events);
    const locusts = kind === 'locusts';
    const fxk = locusts ? 'blight' : 'new_life';
    events.push({ type: 'fx', kind: fxk, x, z, radius });
    events.push({ type: 'flash', kind: locusts ? 'blight' : 'new_life' });
    events.push({ type: 'sound', name: locusts ? 'meteor' : 'gather' });
    const line = locusts
      ? 'Locusts darken the brush — ' + made + ' swarms settle on the fields'
      : kind === 'birds'
        ? 'Birds fill the sky — ' + made + ' birds wheel over the brush'
        : 'A herd arrives — ' + made + ' deer roam the brush';
    events.push({ type: 'chronicle', text: line });
    const toast = { type: 'toast', text: def.label + ' — ' + made + ' ' + kind + (locusts ? ' take wing' : ' arrive') };
    if (locusts) toast.tone = 'fire';
    events.push(toast);
  } else if (effect === 'flood') {
    pushPaint(state, 'water', x, z, radius, { depth: Number(def.depth) || 0 });
    const n = scatterCitizens(state, x, z, radius, def.push || 0, def.mood || 0);
    events.push({ type: 'fx', kind: 'quake', x, z, radius });
    events.push({ type: 'flash', kind: 'quake' });
    events.push({ type: 'sound', name: 'meteor' });
    events.push({ type: 'chronicle', text: 'A deluge sweeps the land — water pools and ' + n + ' souls are driven back' });
    events.push({ type: 'toast', text: 'Deluge — the land floods', tone: 'fire' });
    disruptSquads(state, x, z, radius, 'scatter', events);
  } else if (effect === 'plague') {
    if (!Array.isArray(state.disasters)) state.disasters = [];
    state.disasters.push({
      id: state.nextDisasterId++,
      kind: 'blight',
      x,
      z,
      radius,
      remaining: Number(def.duration) || 0,
      intensity: Number(def.intensity) || 1,
      pulse: DISASTER_RULES.blight.pulseEvery,
      kills: 0,
    });
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    events.push({ type: 'fx', kind: 'blight', x, z, radius });
    events.push({ type: 'flash', kind: 'blight' });
    events.push({ type: 'sound', name: 'meteor' });
    events.push({ type: 'chronicle', text: 'Pestilence seeps into the land — ' + n + ' spirits sicken' });
    events.push({ type: 'toast', text: 'Pestilence — a blight takes root', tone: 'fire' });
  } else if (effect === 'crop') {
    const targets = bountyCivs(state, x, z, radius);
    let lost = 0;
    for (const civ of targets) {
      const take = Math.min(Number(def.food) || 0, civ.stock.food || 0);
      if (take > 0) {
        civ.stock.food -= take;
        lost += take;
      }
    }
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    events.push({ type: 'fx', kind: 'blight', x, z, radius });
    events.push({ type: 'flash', kind: 'blight' });
    events.push({ type: 'sound', name: 'meteor' });
    events.push({ type: 'chronicle', text: 'Hail lashes the fields — ' + targets.length + ' tribes lose ' + Math.round(lost) + ' food and ' + n + ' souls shiver' });
    events.push({ type: 'toast', text: 'Hail — ' + Math.round(lost) + ' food lost', tone: 'fire' });
  } else if (effect === 'sinkhole') {
    if (!Array.isArray(state.terrainEdits)) state.terrainEdits = [];
    state.terrainEdits.push({ kind: 'lower', x, z, radius, amount: Number(def.depth) || 0 });
    const n = scatterCitizens(state, x, z, radius, def.push || 0, def.mood || 0);
    events.push({ type: 'fx', kind: 'quake', x, z, radius });
    events.push({ type: 'flash', kind: 'quake' });
    events.push({ type: 'sound', name: 'meteor' });
    events.push({ type: 'chronicle', text: 'The ground falls away — a sinkhole opens and ' + n + ' souls stumble back' });
    events.push({ type: 'toast', text: 'Sinkhole — the earth drops', tone: 'fire' });
    disruptSquads(state, x, z, radius, 'scatter', events);
  } else if (effect === 'tornado') {
    const pulled = pullCitizens(state, x, z, radius, def.pull || 0, def.pullMax || 0);
    const n = scatterCitizens(state, x, z, radius, def.push || 0, def.mood || 0);
    events.push({ type: 'fx', kind: 'magnet', x, z, radius });
    events.push({ type: 'sound', name: 'meteor' });
    events.push({ type: 'chronicle', text: 'A tornado tears across the brush — ' + pulled + ' drawn in, ' + n + ' flung' });
    events.push({ type: 'toast', text: 'Tornado — souls are whirled', tone: 'fire' });
    disruptSquads(state, x, z, radius, 'scatter', events);
  } else if (effect === 'paint') {
    const surface = def.surface || 'meadow';
    const extra = {};
    if (Number(def.depth)) extra.depth = Number(def.depth);
    if (def.biome) extra.biome = surface;
    pushPaint(state, surface, x, z, radius, extra);
    if (surface === 'forest') {
      const count = Math.max(1, Number(def.trees) || 3);
      const spread = Number(def.treeSpread) || 3;
      const id = state.nextTaskId++;
      const trees = [];
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + id * 0.2;
        const q = clampToIsland(x + Math.cos(a) * spread, z + Math.sin(a) * spread, 2.4);
        trees.push({ x: q.x, z: q.z });
      }
      if (!Array.isArray(state.plantedForests)) state.plantedForests = [];
      state.plantedForests.push({ id, taskId: 0, x, z, trees, civId: null });
      if (!Array.isArray(state.structures)) state.structures = [];
      for (const tree of trees) {
        state.structures.push({
          id: state.nextStructureId++,
          kind: 'tree',
          layoutIndex: state.structures.length,
          x: tree.x,
          z: tree.z,
          civId: null,
          integrity: 1,
          collapsed: false,
          grown: true,
        });
      }
    }
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    if (def.progress) gainProgress(state, Number(def.progress) || 0, events);
    const fxk = def.fx || 'calm';
    events.push({ type: 'fx', kind: fxk, x, z, radius });
    events.push({ type: 'flash', kind: fxk === 'quake' || fxk === 'blight' ? fxk : fxk === 'rain' ? 'rain' : 'calm' });
    events.push({ type: 'sound', name: fxk === 'harvest' || fxk === 'rain' ? 'gather' : 'bless' });
    events.push({ type: 'chronicle', text: 'The god paints ' + String(def.label).toLowerCase() + ' across the land — ' + n + ' souls take notice' });
    events.push({ type: 'toast', text: def.label + ' — the land is reshaped' });
  } else if (effect === 'volcano') {
    if (!Array.isArray(state.terrainEdits)) state.terrainEdits = [];
    state.terrainEdits.push({ kind: 'raise', x, z, radius, amount: Number(def.raiseBy) || 0 });
    const lavaR = Math.max(1, radius * (Number(def.lavaScale) || 0.35));
    pushPaint(state, def.surface || 'lava', x, z, lavaR, {});
    const n = applyArea(state, x, z, radius, { mood: def.mood || 0 });
    events.push({ type: 'fx', kind: 'quake', x, z, radius });
    events.push({ type: 'flash', kind: 'quake' });
    events.push({ type: 'sound', name: 'meteor' });
    events.push({ type: 'chronicle', text: 'A volcano rises — the land lifts and lava spills from its crown' });
    events.push({ type: 'toast', text: 'Volcano — the mountain wakes', tone: 'fire' });
    disruptSquads(state, x, z, radius, 'scatter', events);
  }
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 */
export function stepRain(state, dt) {
  if (state.phase !== 'playing') return;
  if (state.rainTime > 0) state.rainTime = Math.max(0, state.rainTime - dt);
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 */
export function stepMeteors(state, dt, events) {
  if (state.phase !== 'playing' || !state.pendingMeteors.length) return;
  /** @type {typeof state.pendingMeteors} */
  const still = [];
  for (const m of state.pendingMeteors) {
    m.remaining -= dt;
    if (m.remaining > 0) {
      still.push(m);
      continue;
    }
    const killed = strikeAt(state, m.x, m.z, m.radius);
    state.faith = clamp(state.faith - 7, 0, 100);
    state.food = clamp(state.food - 8, 0, 120);
    state.meteorImpacts++;
    state.armedPower = null;
    noteCasualties(state, killed);
    disruptSquads(state, m.x, m.z, m.radius, 'remove', events);
    events.push({ type: 'fx', kind: 'meteor-impact', x: m.x, z: m.z, radius: m.radius });
    events.push({ type: 'flash', kind: 'meteor' });
    events.push({ type: 'sound', name: 'meteor' });
    if (killed.length) {
      events.push({ type: 'chronicle', text: 'A star falls — ' + killed.length + ' lost, among them ' + killed[0].name + '. The mortals will remember.', citizenId: killed[0].id, civId: killed[0].civId });
      events.push({ type: 'toast', text: 'Meteor strike — ' + killed.length + ' lives lost', tone: 'fire' });
    } else {
      events.push({ type: 'chronicle', text: 'A star falls and scorches the land — the mortals tremble' });
      events.push({ type: 'toast', text: 'Meteor strike — the earth is scorched', tone: 'fire' });
    }
  }
  state.pendingMeteors = still;
}
