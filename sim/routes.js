import rules from '../data/buildings.json' with { type: 'json' };
import civTable from '../data/civs.json' with { type: 'json' };
import { PLAZA, clampToIsland, slopeAt } from './terrain.js';
import { RIVER_LINE, nearestRiverSample, riverFrame, riverHalfW, riverSide } from './river.js';

/** @type {typeof rules} */
export const BUILDING_RULES = rules;

const HUB_IDS = ['reedmark', 'goldhollow', 'mossveil'];

/**
 * @returns {{ id: string, x: number, z: number }[]}
 */
export function hubAnchors() {
  /** @type {{ id: string, x: number, z: number }[]} */
  const anchors = [{ id: 'plaza', x: PLAZA.x, z: PLAZA.z }];
  for (const row of civTable.tribes) {
    if (!HUB_IDS.includes(row.id)) continue;
    const q = clampToIsland(row.home.x, row.home.z, 4);
    anchors.push({ id: row.id, x: q.x, z: q.z });
  }
  return anchors;
}

/**
 * @param {number} index
 * @returns {object|null}
 */
export function bridgeAtIndex(index) {
  const spec = BUILDING_RULES.bridge;
  if (index < 2 || index > RIVER_LINE.length - 3) return null;
  const frame = riverFrame(index);
  const halfW = riverHalfW(index);
  const reach = halfW + spec.bankClearance;
  const x = RIVER_LINE[index].x;
  const z = RIVER_LINE[index].z;
  const bankA = { x: x + frame.nx * reach, z: z + frame.nz * reach };
  const bankB = { x: x - frame.nx * reach, z: z - frame.nz * reach };
  const span = Math.hypot(bankA.x - bankB.x, bankA.z - bankB.z);
  const slope = Math.max(slopeAt(x, z), slopeAt(bankA.x, bankA.z), slopeAt(bankB.x, bankB.z));
  const bridge = {
    x,
    z,
    nx: frame.nx,
    nz: frame.nz,
    tx: frame.tx,
    tz: frame.tz,
    yaw: Math.atan2(-frame.nz, frame.nx),
    span,
    halfW,
    slope,
    riverIndex: index,
    bankA,
    bankB,
  };
  return spansRiver(bridge) ? bridge : null;
}

/**
 * A bridge record spans the channel when its deck sits on a river sample,
 * the anchors sit on opposite banks, and slope and span stay inside the table.
 * @param {object} bridge
 */
export function spansRiver(bridge) {
  if (!bridge || !bridge.bankA || !bridge.bankB) return false;
  const spec = BUILDING_RULES.bridge;
  const center = nearestRiverSample(bridge.x, bridge.z);
  if (center.dist > 0.35) return false;
  if (!(center.dist < center.halfW)) return false;
  const alongX = bridge.bankA.x - bridge.bankB.x;
  const alongZ = bridge.bankA.z - bridge.bankB.z;
  const along = Math.hypot(alongX, alongZ) || 1;
  const tangent = Math.abs((alongX / along) * center.tx + (alongZ / along) * center.tz);
  if (tangent > spec.axisDot) return false;
  const sideA = (bridge.bankA.x - bridge.x) * bridge.nx + (bridge.bankA.z - bridge.z) * bridge.nz;
  const sideB = (bridge.bankB.x - bridge.x) * bridge.nx + (bridge.bankB.z - bridge.z) * bridge.nz;
  if (sideA * sideB >= 0) return false;
  if (Math.hypot(bridge.bankA.x - bridge.x, bridge.bankA.z - bridge.z) <= bridge.halfW) return false;
  if (Math.hypot(bridge.bankB.x - bridge.x, bridge.bankB.z - bridge.z) <= bridge.halfW) return false;
  const bankClearA = nearestRiverSample(bridge.bankA.x, bridge.bankA.z);
  const bankClearB = nearestRiverSample(bridge.bankB.x, bridge.bankB.z);
  if (bankClearA.dist <= bankClearA.halfW * 0.72) return false;
  if (bankClearB.dist <= bankClearB.halfW * 0.72) return false;
  if (bridge.span < spec.minSpan || bridge.span > spec.maxSpan) return false;
  if (bridge.slope > spec.maxSlope) return false;
  return true;
}

/**
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @returns {number[]}
 */
export function crossingIndices(ax, az, bx, bz) {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(len / 1.5));
  /** @type {{ wet: boolean, index: number, dist: number, side: number }[]} */
  const samples = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    const q = nearestRiverSample(x, z);
    samples.push({
      wet: q.dist < q.halfW * 0.92,
      index: q.index,
      dist: q.dist,
      side: riverSide(x, z),
    });
  }
  /** @type {number[]} */
  const found = [];
  let i = 0;
  while (i < samples.length) {
    if (!samples[i].wet) {
      i++;
      continue;
    }
    const start = i;
    let best = samples[i];
    while (i < samples.length && samples[i].wet) {
      if (samples[i].dist < best.dist) best = samples[i];
      i++;
    }
    const before = samples[Math.max(0, start - 1)];
    const after = samples[Math.min(samples.length - 1, i)];
    if (!before.side || !after.side || before.side === after.side) continue;
    const bridge = bridgeNear(best.index);
    if (bridge) found.push(bridge.riverIndex);
  }
  return found;
}

/**
 * @param {number} index
 */
function bridgeNear(index) {
  const spec = BUILDING_RULES.bridge;
  let bridge = bridgeAtIndex(index);
  if (bridge) return bridge;
  for (let d = 1; d <= spec.search; d++) {
    bridge = bridgeAtIndex(index - d) || bridgeAtIndex(index + d);
    if (bridge) return bridge;
  }
  return null;
}

/**
 * @param {{ id: string, x: number, z: number }} a
 * @param {{ id: string, x: number, z: number }} b
 * @param {number} seq
 * @param {object[]} bridges
 */
export function linkAnchors(a, b, seq, bridges) {
  const step = BUILDING_RULES.road.sampleStep;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(len / step));
  /** @type {{ x: number, z: number }[]} */
  const points = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    points.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }
  const indices = crossingIndices(a.x, a.z, b.x, b.z);
  /** @type {string[]} */
  const bridgeIds = [];
  for (const index of indices) {
    const made = bridgeNear(index);
    if (!made || !spansRiver(made)) continue;
    const dup = bridges.find((other) => Math.abs(other.riverIndex - made.riverIndex) <= 2);
    const id = dup ? dup.id : 'bridge-' + bridges.length;
    if (!dup) bridges.push({ ...made, id, roadId: a.id + '-' + b.id });
    if (!bridgeIds.includes(id)) bridgeIds.push(id);
    const deck = bridges.find((other) => other.id === id);
    if (!deck) continue;
    insertSpan(points, deck);
  }
  return {
    id: a.id + '-' + b.id,
    a: a.id,
    b: b.id,
    points,
    bridgeIds,
    seq,
  };
}

/**
 * Pull the polyline onto the deck so the mesh meets the banks.
 * @param {{ x: number, z: number }[]} points
 * @param {object} deck
 */
function insertSpan(points, deck) {
  let best = 0;
  let dist = Infinity;
  for (let i = 0; i < points.length; i++) {
    const d = Math.hypot(points[i].x - deck.x, points[i].z - deck.z);
    if (d < dist) {
      dist = d;
      best = i;
    }
  }
  const span = [deck.bankA, { x: deck.x, z: deck.z }, deck.bankB];
  const before = Math.hypot(points[Math.max(0, best - 1)].x - deck.bankA.x, points[Math.max(0, best - 1)].z - deck.bankA.z)
    < Math.hypot(points[Math.max(0, best - 1)].x - deck.bankB.x, points[Math.max(0, best - 1)].z - deck.bankB.z);
  const ordered = before ? span : [deck.bankB, { x: deck.x, z: deck.z }, deck.bankA];
  points.splice(best, 1, ...ordered);
}

/**
 * Roads between the three tribe hubs and the plaza. Bridges only where a
 * segment changes river bank through the channel.
 * @returns {{ roads: object[], bridges: object[] }}
 */
export function planRoadNetwork() {
  const anchors = hubAnchors();
  const byId = Object.fromEntries(anchors.map((a) => [a.id, a]));
  const pairs = [
    ['reedmark', 'goldhollow'],
    ['goldhollow', 'mossveil'],
    ['mossveil', 'reedmark'],
    ['plaza', 'reedmark'],
    ['plaza', 'goldhollow'],
    ['plaza', 'mossveil'],
  ];
  /** @type {object[]} */
  const bridges = [];
  /** @type {object[]} */
  const roads = [];
  pairs.forEach((pair, seq) => {
    const a = byId[pair[0]];
    const b = byId[pair[1]];
    if (!a || !b) return;
    roads.push(linkAnchors(a, b, seq, bridges));
  });
  return { roads, bridges };
}

/**
 * @param {{ x: number, z: number }[]} points
 */
export function channelTouch(points) {
  for (let i = 0; i < points.length; i++) {
    const q = nearestRiverSample(points[i].x, points[i].z);
    if (q.dist < q.halfW * 0.92) return true;
  }
  return false;
}

/**
 * Distance from a point to a segment.
 * @param {number} px
 * @param {number} pz
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 */
export function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/**
 * @param {number} x
 * @param {number} z
 * @param {object[]} roads
 */
export function distToRoad(x, z, roads) {
  let best = Infinity;
  for (const road of roads || []) {
    const pts = road.points || [];
    for (let i = 0; i < pts.length - 1; i++) {
      const d = distToSegment(x, z, pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z);
      if (d < best) best = d;
    }
    if (pts.length === 1) {
      const d = Math.hypot(pts[0].x - x, pts[0].z - z);
      if (d < best) best = d;
    }
  }
  return best;
}

/** House footprint plus the drawn road half-width. */
export function houseRoadClearance() {
  return BUILDING_RULES.placement.footprint + BUILDING_RULES.road.width;
}

/**
 * @param {number} x
 * @param {number} z
 * @param {object[]} bridges
 * @param {number} radius
 */
export function nearBridge(x, z, bridges, radius) {
  for (const bridge of bridges || []) {
    if (Math.hypot(bridge.x - x, bridge.z - z) < radius) return true;
  }
  return false;
}

/**
 * @param {number} x
 * @param {number} z
 */
export function inRiverChannel(x, z) {
  const q = nearestRiverSample(x, z);
  return q.dist < q.halfW * 0.92;
}

/**
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 */
export function pathCrossesChannel(ax, az, bx, bz) {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(len / 1.2));
  let sawWet = false;
  let sideBefore = riverSide(ax, az);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    if (inRiverChannel(x, z)) sawWet = true;
    const side = riverSide(x, z);
    if (sawWet && side && sideBefore && side !== sideBefore) return true;
    if (side) sideBefore = side;
  }
  return sawWet && riverSide(ax, az) !== riverSide(bx, bz);
}

/**
 * @param {number} x
 * @param {number} z
 * @param {object[]} bridges
 */
export function nearestBridge(x, z, bridges) {
  let best = null;
  for (const bridge of bridges || []) {
    const d = Math.hypot(bridge.x - x, bridge.z - z);
    if (!best || d < best.dist) best = { bridge, dist: d };
  }
  return best;
}

/**
 * Push a road polyline off house footprints. Endpoints stay put.
 * @param {{ x: number, z: number }[]} points
 * @param {{ x: number, z: number }[]} buildings
 */
export function detourRoadAroundHouses(points, buildings) {
  const need = houseRoadClearance() + 0.2;
  if (points.length >= 2) {
    /** @type {{ x: number, z: number }[]} */
    const dense = [{ x: points[0].x, z: points[0].z }];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const n = Math.max(1, Math.ceil(len / 1.4));
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        dense.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      }
    }
    points.length = 0;
    for (const p of dense) points.push(p);
  }
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 1; i < points.length - 1; i++) {
      for (const house of buildings) {
        let d = Math.hypot(points[i].x - house.x, points[i].z - house.z);
        if (d < 1e-4) {
          points[i] = { x: house.x + need, z: house.z };
          d = need;
        }
        if (d >= need) continue;
        const push = (need - d) + 0.2;
        const nx = (points[i].x - house.x) / (d || 1);
        const nz = (points[i].z - house.z) / (d || 1);
        const q = clampToIsland(points[i].x + nx * push, points[i].z + nz * push, 3.2);
        points[i] = { x: q.x, z: q.z };
      }
    }
  }
  return points;
}

/**
 * @param {number} x
 * @param {number} z
 * @param {object[]} roads
 */
export function nearestRoadPoint(x, z, roads) {
  let best = null;
  for (const road of roads) {
    const pts = road.points || [];
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i].x - x, pts[i].z - z);
      if (!best || d < best.dist) best = { road, index: i, dist: d, x: pts[i].x, z: pts[i].z };
    }
  }
  return best;
}

/**
 * Prefer the road when both the traveler and the destination sit near one.
 * A short hop, or a destination off the network, stays a straight cut.
 * @param {number} x
 * @param {number} z
 * @param {number} tx
 * @param {number} tz
 * @param {object[]} roads
 */
export function roadAim(x, z, tx, tz, roads) {
  const spec = BUILDING_RULES.road;
  const direct = Math.hypot(tx - x, tz - z);
  const here = nearestRoadPoint(x, z, roads);
  const onRoad = !!(here && here.dist <= spec.onRoad);
  if (!roads || !roads.length || direct <= spec.localCut) return { x: tx, z: tz, onRoad };
  if (!here || here.dist > spec.joinRadius) return { x: tx, z: tz, onRoad: false };
  const there = nearestRoadPoint(tx, tz, roads);
  if (!there || there.dist > spec.joinRadius) return { x: tx, z: tz, onRoad };
  const pts = here.road.points;
  let goal = here.index;
  let goalDist = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - tx, pts[i].z - tz);
    if (d < goalDist) {
      goalDist = d;
      goal = i;
    }
  }
  if (goal === here.index) return { x: tx, z: tz, onRoad };
  const next = pts[here.index + (goal > here.index ? 1 : -1)];
  const via = Math.hypot(next.x - tx, next.z - tz);
  if (here.dist > spec.onRoad && via > direct * 1.08) return { x: tx, z: tz, onRoad: false };
  return { x: next.x, z: next.z, onRoad };
}

/**
 * @param {string} spot
 * @param {string} phase
 * @param {number} distance
 */
export function prefersRoad(spot, phase, distance) {
  const spec = BUILDING_RULES.road;
  if (distance <= spec.localCut) return false;
  if (spec.grassSpots.includes(spot)) return false;
  if (phase === 'sleep' || phase === 'leisure') return true;
  return phase === 'work';
}

/**
 * @param {boolean} onRoad
 */
export function roadSpeedScale(onRoad) {
  return onRoad ? BUILDING_RULES.road.speedBonus : 1;
}

/**
 * Squads seek a road on a long march, and they use a bridge when the
 * straight line would enter the channel.
 * @param {number} x
 * @param {number} z
 * @param {number} tx
 * @param {number} tz
 * @param {object[]} roads
 * @param {object[]} bridges
 */
export function squadAim(x, z, tx, tz, roads, bridges) {
  const spec = BUILDING_RULES.road;
  const direct = Math.hypot(tx - x, tz - z);
  const bridgeHit = nearestBridge(x, z, bridges);
  const onDeck = !!(bridgeHit && bridgeHit.dist <= Math.max(3.4, (bridgeHit.bridge.span || 8) * 0.55));
  if (bridges && bridges.length && pathCrossesChannel(x, z, tx, tz) && !onDeck) {
    const goal = nearestBridge((x + tx) * 0.5, (z + tz) * 0.5, bridges) || bridgeHit;
    if (goal) {
      const side = riverSide(x, z);
      const bank = side >= 0 ? goal.bridge.bankA : goal.bridge.bankB;
      const other = side >= 0 ? goal.bridge.bankB : goal.bridge.bankA;
      const bankDist = Math.hypot(bank.x - x, bank.z - z);
      if (bankDist > 2.2) return { x: bank.x, z: bank.z, onRoad: false };
      if (Math.hypot(goal.bridge.x - x, goal.bridge.z - z) > 1.6) {
        return { x: goal.bridge.x, z: goal.bridge.z, onRoad: true };
      }
      return { x: other.x, z: other.z, onRoad: true };
    }
  }
  if (!roads || !roads.length || direct <= spec.localCut) return { x: tx, z: tz, onRoad: false };
  const here = nearestRoadPoint(x, z, roads);
  if (here && here.dist > spec.joinRadius) {
    return { x: here.x, z: here.z, onRoad: false };
  }
  const aimed = roadAim(x, z, tx, tz, roads);
  if (Math.hypot(aimed.x - x, aimed.z - z) < 0.4) return { x: tx, z: tz, onRoad: aimed.onRoad };
  return aimed;
}
