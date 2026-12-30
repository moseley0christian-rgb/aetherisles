/**
 * Visual-only river course. The sim keeps the original polyline.
 * Ends and bridge crossings stay put so waterfalls and decks still meet the channel.
 */
import { createLayout } from '../sim/layout.js';
import { RIVER_LINE, riverHalfW } from '../sim/river.js';

export const RIVER_CARVE = 1.28;
export const RIVER_BANK = 3.6;

const bridges = createLayout().bridges;

function bridgeFade(x, z) {
  let fade = 1;
  for (const bridge of bridges) {
    const d = Math.hypot(x - bridge.x, z - bridge.z);
    const t = Math.max(0, Math.min(1, (d - 4) / 8));
    fade = Math.min(fade, t * t * (3 - 2 * t));
  }
  return fade;
}

function smoothLine(line, passes) {
  let cur = line.map((p) => ({ x: p.x, z: p.z }));
  for (let pass = 0; pass < passes; pass++) {
    const next = cur.map((p) => ({ x: p.x, z: p.z }));
    for (let i = 1; i < cur.length - 1; i++) {
      next[i].x = cur[i - 1].x * 0.25 + cur[i].x * 0.5 + cur[i + 1].x * 0.25;
      next[i].z = cur[i - 1].z * 0.25 + cur[i].z * 0.5 + cur[i + 1].z * 0.25;
    }
    cur = next;
  }
  return cur;
}

const rawVisual = RIVER_LINE.map((p, i) => {
  const a = RIVER_LINE[Math.max(0, i - 1)];
  const b = RIVER_LINE[Math.min(RIVER_LINE.length - 1, i + 1)];
  const tx = b.x - a.x;
  const tz = b.z - a.z;
  const len = Math.hypot(tx, tz) || 1;
  const t = i / (RIVER_LINE.length - 1);
  const endFade = Math.sin(t * Math.PI);
  const off = endFade * bridgeFade(p.x, p.z) * (Math.sin(t * Math.PI * 2.15) * 3.4 + Math.sin(t * Math.PI * 4.3) * 0.7);
  return { x: p.x + (-tz / len) * off, z: p.z + (tx / len) * off };
});

export const VISUAL_RIVER = smoothLine(rawVisual, 3);

export function riverCut(dist, halfW) {
  const bank = halfW + RIVER_BANK;
  if (!(dist < bank)) return 0;
  const t = dist / bank;
  return (1 - t) * (1 - t) * RIVER_CARVE;
}

export function visualRiverFrame(i) {
  const a = VISUAL_RIVER[Math.max(0, i - 1)];
  const b = VISUAL_RIVER[Math.min(VISUAL_RIVER.length - 1, i + 1)];
  const tx = b.x - a.x;
  const tz = b.z - a.z;
  const l = Math.hypot(tx, tz) || 1;
  return { tx: tx / l, tz: tz / l, nx: -tz / l, nz: tx / l };
}

export function nearestVisualRiver(x, z) {
  let best = 1e9;
  let halfW = 2.4;
  for (let i = 0; i < VISUAL_RIVER.length - 1; i++) {
    const a = VISUAL_RIVER[i];
    const b = VISUAL_RIVER[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz || 1;
    let u = ((x - a.x) * abx + (z - a.z) * abz) / len2;
    u = Math.max(0, Math.min(1, u));
    const d = Math.hypot(x - (a.x + abx * u), z - (a.z + abz * u));
    if (d < best) {
      best = d;
      halfW = riverHalfW(u < 0.5 ? i : i + 1);
    }
  }
  return { dist: best, halfW };
}
