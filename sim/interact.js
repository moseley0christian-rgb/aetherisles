import { CARRY_MAX } from './constants.js';
import { findCitizen, nearestBloom, talk } from './citizens.js';
import { ALTAR, createLayout, obstaclesFor, resolveObstacles } from './layout.js';
import { clamp } from './math.js';
import { gainProgress } from './powers.js';
import { rngNext } from './rng.js';
import {
  ISLAND_DEFS,
  poseOf,
  poseOn,
  skyClampToIsland,
  skyLocalToWorld,
  skyPadWorld,
  skyShrineWorld,
  skySurfaceAt,
} from './sky.js';
import { clampToIsland, groundHeight } from './terrain.js';
import { airshipsUnlocked, canTravelToIsle } from './trade.js';
import { isleIsOpen } from './sky.js';

/**
 * @param {import('./state.js').SimState} state
 * @param {number} toIsle
 * @param {object[]} events
 * @returns {boolean}
 */
export function travelTo(state, toIsle, events, opts = {}) {
  const c = findCitizen(state, state.possessedId);
  if (!c) return false;
  if (toIsle >= 0 && !opts.debug && !canTravelToIsle(state, toIsle)) {
    events.push({
      type: 'toast',
      text: !isleIsOpen(state, toIsle)
        ? 'That sky isle is still closed'
        : 'Airships reach the sky isles in the Iron Age',
    });
    events.push({
      type: 'chronicle',
      text: !isleIsOpen(state, toIsle)
        ? 'The skyway to that isle is still shut'
        : 'The sky isles can be seen, but no airship yet flies',
    });
    return false;
  }
  if (toIsle < 0) {
    c.skyIsle = -1;
    const sp = createLayout().siteByKey.skyport;
    const q = clampToIsland(sp.x + 0.6, sp.z + 6.4, 3.0);
    const r = resolveObstacles(q.x, q.z, 0.55, obstaclesFor(state.eraIndex));
    c.x = r.x;
    c.z = r.z;
    c.y = groundHeight(c.x, c.z);
    c.lastX = c.x;
    c.lastZ = c.z;
    c.tx = c.x;
    c.tz = c.z;
    events.push({ type: 'fx', kind: 'sky-return', x: c.x, y: c.y, z: c.z });
    events.push({ type: 'sound', name: 'sky' });
    events.push({ type: 'flash', kind: 'sky' });
    events.push({ type: 'chronicle', text: c.name + ' steps out of the skyway at the Skyport, back on the main isle' });
    events.push({ type: 'toast', text: 'Returned to the main isle' });
    return true;
  }
  const isle = Math.max(0, Math.min(ISLAND_DEFS.length - 1, toIsle));
  const def = ISLAND_DEFS[isle];
  const pose = poseOn(isle, state);
  if (!pose) return false;
  const pad = skyLocalToWorld(isle, def.padLocal.x, def.padLocal.z, pose);
  const ctr = skyLocalToWorld(isle, 0, 0, pose);
  let dx = ctr.x - pad.x;
  let dz = ctr.z - pad.z;
  const dl = Math.hypot(dx, dz) || 1;
  dx /= dl;
  dz /= dl;
  const q = skyClampToIsland(isle, pad.x + dx * def.r * 0.3, pad.z + dz * def.r * 0.3, 2.4, pose);
  c.skyIsle = isle;
  c.x = q.x;
  c.z = q.z;
  c.y = skySurfaceAt(isle, c.x, c.z, pose);
  c.lastX = c.x;
  c.lastZ = c.z;
  c.tx = c.x;
  c.tz = c.z;
  events.push({ type: 'fx', kind: 'sky-arrive', x: c.x, y: c.y, z: c.z });
  events.push({ type: 'sound', name: 'sky' });
  events.push({ type: 'flash', kind: 'sky-soft' });
  events.push({ type: 'chronicle', text: c.name + ' arrives on ' + def.name + ' — wake its shrine, then seek the glowing skyway pad' });
  events.push({ type: 'toast', text: 'Skyway — ' + def.name });
  return true;
}

/**
 * @param {import('./state.js').SimState} state
 * @param {number} i
 * @param {object[]} events
 */
function visitShrine(state, i, events) {
  const c = findCitizen(state, state.possessedId);
  if (!c) return;
  const pose = poseOn(i, state);
  const def = ISLAND_DEFS[i];
  const sh = pose ? skyLocalToWorld(i, def.shrineLocal.x, def.shrineLocal.z, pose) : skyShrineWorld(i, state.skyBlend, state.elapsed);
  if (!state.skyShrines[i]) {
    state.skyShrines = state.skyShrines.slice();
    state.skyShrines[i] = true;
    state.skyShrineCount++;
    state.faith = clamp(state.faith + 10, 0, 100);
    state.food = clamp(state.food + 10, 0, 120);
    c.mood = clamp(c.mood + 18, 5, 100);
    events.push({ type: 'fx', kind: 'shrine-new', x: sh.x, y: sh.y, z: sh.z, accent: def.accent });
    events.push({ type: 'sound', name: 'bless' });
    events.push({ type: 'flash', kind: 'shrine' });
    events.push({ type: 'chronicle', text: c.name + ' awakens the ' + def.name + ' shrine — sky pilgrims ' + state.skyShrineCount + ' / ' + ISLAND_DEFS.length });
    events.push({
      type: 'big',
      title: 'Shrine of ' + def.name,
      sub: 'Sky pilgrimage ' + state.skyShrineCount + ' / ' + ISLAND_DEFS.length + ' awoken',
      tone: 'sky',
      dur: 3.4,
      kicker: 'A skyway wonder',
    });
    gainProgress(state, 0.85, events);
    if (state.skyShrineCount >= ISLAND_DEFS.length && !state.pilgrimDone) {
      state.pilgrimDone = true;
      state.faith = clamp(state.faith + 15, 0, 100);
      gainProgress(state, 2.4, events);
      events.push({
        type: 'big',
        title: 'Sky Pilgrim',
        sub: 'All four sky shrines sing as one',
        tone: 'gold',
        dur: 4.4,
        kicker: 'A wonder of two worlds',
      });
      events.push({ type: 'chronicle', text: 'All four sky shrines are awake — their light spills down onto the main isle' });
    }
    return;
  }
  c.mood = clamp(c.mood + 4, 5, 100);
  events.push({ type: 'fx', kind: 'shrine-old', x: sh.x, y: sh.y, z: sh.z, accent: def.accent });
  events.push({ type: 'chronicle', text: 'The ' + def.name + ' shrine hums in quiet blessing' });
  events.push({ type: 'toast', text: 'This shrine already shines' });
}

/**
 * @param {import('./state.js').SimState} state
 * @param {object[]} events
 * @returns {boolean} true when rules state changed
 */
export function interact(state, events) {
  if (state.phase !== 'playing') return false;
  const c = findCitizen(state, state.possessedId);
  if (state.mode !== 'possess' || !c) {
    events.push({ type: 'toast', text: 'Assume a life first — then gather blooms, wake sky shrines and ride the skyway' });
    events.push({ type: 'chronicle', text: 'Assume a life to act in the world' });
    return false;
  }
  if (c.skyIsle >= 0) {
    const i = c.skyIsle;
    const def = ISLAND_DEFS[i];
    const poseHere = poseOn(i, state);
    const sh = poseHere ? skyLocalToWorld(i, def.shrineLocal.x, def.shrineLocal.z, poseHere) : skyShrineWorld(i, state.skyBlend, state.elapsed);
    if (Math.hypot(c.x - sh.x, c.z - sh.z) <= 4.4) {
      visitShrine(state, i, events);
      return true;
    }
    const pad = poseHere ? skyLocalToWorld(i, def.padLocal.x, def.padLocal.z, poseHere) : skyPadWorld(i, state.skyBlend, state.elapsed);
    if (Math.hypot(c.x - pad.x, c.z - pad.z) <= 4.2) {
      let nextIsle = (i + 1) % ISLAND_DEFS.length;
      for (let n = 0; n < ISLAND_DEFS.length; n++) {
        const cand = (i + 1 + n) % ISLAND_DEFS.length;
        if (canTravelToIsle(state, cand)) {
          nextIsle = cand;
          break;
        }
      }
      travelTo(state, nextIsle, events);
      return true;
    }
    events.push({ type: 'chronicle', text: c.name + ' explores ' + def.name + ' — seek the shrine crystal, or the glowing skyway pad' });
    events.push({ type: 'toast', text: 'Find the shrine crystal or the skyway pad' });
    return false;
  }
  const bi = nearestBloom(state, c.x, c.z, 3.1);
  if (bi >= 0) {
    const b = state.blooms[bi];
    b.active = false;
    const rng = { s: state.citizenRng | 0 };
    b.timer = 34 + rngNext(rng) * 14;
    state.citizenRng = rng.s;
    state.carried = Math.min(CARRY_MAX, state.carried + 1);
    c.mood = clamp(c.mood + 5, 5, 100);
    events.push({ type: 'fx', kind: 'pickup', x: c.x, y: c.y + 1.25, z: c.z });
    events.push({ type: 'sound', name: 'gather' });
    events.push({ type: 'chronicle', text: c.name + ' gathers a spirit bloom (' + state.carried + ' carried) — bring it to the World Tree altar' });
    events.push({ type: 'toast', text: 'Spirit bloom gathered · ' + state.carried + ' carried' });
    return true;
  }
  if (Math.hypot(c.x - ALTAR.x, c.z - ALTAR.z) <= 3.8) {
    const ay = groundHeight(ALTAR.x, ALTAR.z);
    if (state.carried > 0) {
      state.carried--;
      state.faith = clamp(state.faith + 8, 0, 100);
      c.mood = clamp(c.mood + 12, 5, 100);
      gainProgress(state, 0.50, events);
      events.push({ type: 'fx', kind: 'offer', x: c.x, y: c.y, z: c.z, altarX: ALTAR.x, altarZ: ALTAR.z });
      events.push({ type: 'sound', name: 'bless' });
      events.push({ type: 'flash', kind: 'offer' });
      events.push({ type: 'chronicle', text: c.name + ' offers a spirit bloom at the World Tree — knowledge and faith swell' });
      events.push({ type: 'toast', text: 'Offering accepted — the age advances' });
    } else {
      events.push({ type: 'fx', kind: 'altar-wait', x: ALTAR.x, y: ay, z: ALTAR.z });
      events.push({ type: 'chronicle', text: 'The altar hums softly, waiting for a spirit bloom' });
      events.push({ type: 'toast', text: 'The altar waits for a spirit bloom — find a glowing bloom nearby' });
    }
    return state.carried >= 0 && events.some((ev) => ev.type === 'fx' && /** @type {{ kind?: string }} */ (ev).kind === 'offer');
  }
  const sp = createLayout().siteByKey.skyport;
  if (Math.hypot(c.x - sp.x, c.z - sp.z) <= 5.2) {
    if (!state.skyOpen) {
      events.push({ type: 'fx', kind: 'skyport-asleep', x: sp.x, y: c.y, z: sp.z });
      events.push({ type: 'chronicle', text: 'The Skyport pillars are silent — the floating isles sleep far above the clouds' });
      events.push({ type: 'toast', text: 'The skyway awakens when the Bronze Age begins' });
      return false;
    }
    if (!airshipsUnlocked(state)) {
      events.push({ type: 'chronicle', text: 'The first sky isle hangs in view, but airships are not yet built' });
      events.push({ type: 'toast', text: 'Airships reach the sky isles in the Iron Age' });
      return false;
    }
    return travelTo(state, 0, events);
  }
  const other = talk(state, c);
  if (other) {
    events.push({ type: 'fx', kind: 'talk', x: (c.x + other.x) * 0.5, y: c.y + 1.3, z: (c.z + other.z) * 0.5 });
    events.push({ type: 'sound', name: 'gather' });
    events.push({ type: 'chronicle', text: c.name + ' shares words with ' + other.name + ' — both spirits lift' });
    events.push({ type: 'toast', text: other.name + ' smiles back' });
    return true;
  }
  events.push({ type: 'chronicle', text: 'Nothing within reach — seek a spirit bloom, the World Tree altar or the northern Skyport' });
  events.push({ type: 'toast', text: 'Find a spirit bloom, the altar, or the Skyport in the north' });
  return false;
}

/**
 * Respawn delay is `34 +` one draw from the citizen generator, times 14.
 * @param {import('./state.js').SimState} state
 * @param {number} dt
 * @param {object[]} events
 */
export function stepBlooms(state, dt, events) {
  if (state.phase !== 'playing') return;
  for (const b of state.blooms) {
    if (b.active) continue;
    b.timer -= dt;
    if (b.timer <= 0) {
      b.active = true;
      b.timer = 0;
      events.push({ type: 'fx', kind: 'pickup', x: b.x, y: b.y + 1.2, z: b.z });
    }
  }
}
