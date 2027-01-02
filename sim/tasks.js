/**
 * God task powers. The player tells citizens what to do — dig a river, build
 * a house, mine a mountain. One command starts one task and changes state
 * once: the task record is appended and any materials already in the tribe's
 * stock are set aside. Citizens then walk to the site, gather what is missing
 * from real stock, work, and leave a real result in state.
 *
 * Every rate, cost, quota, and clearance lives in `data/tasks.json` as an
 * `[OWNER DECISION]` placeholder.
 */
import { CIV_RULES, civById, wedgeOwner } from './civs.js';
import { ERAS, TASK_RULES } from './constants.js';
import { canalPoints, distToCanal } from './canals.js';
import { houseWorldOf, raiseHouseAt } from './growth.js';
import { ALTAR, buildingSiteOk, createLayout, obstaclesFor, resolveObstacles } from './layout.js';
import { BUILDING_RULES, bridgeAtIndex, linkAnchors, nearestRoadPoint } from './routes.js';
import { distToRiver, nearestRiverSample } from './river.js';
import { rngNext } from './rng.js';
import { PLAZA, TREE_POS, clampToIsland, groundHeight, heightAt, radiusAt } from './terrain.js';

const TAU = Math.PI * 2;
/** Prototype global food cap from `sim/clock.js`. */
const FOOD_CAP = 120;

/**
 * @typedef {import('./state.js').SimState} SimState
 */

/**
 * @typedef {Object} TaskRecord
 * @property {number} id
 * @property {string} kind One of the kinds in `data/tasks.json`.
 * @property {number} x
 * @property {number} z
 * @property {number} rot Channel direction in radians (`dig_river` only).
 * @property {'gathering'|'working'|'done'|'failed'} status
 * @property {number} progress Work done so far, in work units.
 * @property {number} work Work units the task needs.
 * @property {number} yieldPerWork Stone per work unit (`mine_mountain` only).
 * @property {number} quota Total stone the mine yields (`mine_mountain` only).
 * @property {number} yielded Stone delivered to stock so far (`mine_mountain` only).
 * @property {Record<string, number>} materials Materials still to gather.
 * @property {number[]} workers Citizen ids on this task.
 * @property {string|null} civId Tribe that owns the site.
 * @property {object|null} result What the finished task left in state.
 */

/**
 * @param {string} kind
 */
export function taskDef(kind) {
  return TASK_RULES.tasks[kind] || null;
}

/**
 * @param {SimState} state
 * @param {string} kind
 */
export function taskUnlocked(state, kind) {
  const def = taskDef(kind);
  if (!def) return false;
  const era = state && Number.isFinite(state.eraIndex) ? state.eraIndex : 0;
  return era >= (def.minEra || 0);
}

/**
 * @param {SimState} state
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 */
function treeNear(state, x, z, radius) {
  const world = houseWorldOf(state);
  for (const tree of world.forestSpots) {
    if (Math.hypot(tree.x - x, tree.z - z) <= radius) return true;
  }
  for (const row of state.structures || []) {
    if (row.kind !== 'tree' || row.collapsed) continue;
    if (Math.hypot(row.x - x, row.z - z) <= radius) return true;
  }
  return false;
}

/**
 * @param {object[]} list
 * @param {number} x
 * @param {number} z
 * @param {number} gap
 */
function tooClose(list, x, z, gap) {
  for (const row of list || []) {
    if (Math.hypot(row.x - x, row.z - z) < gap) return true;
  }
  return false;
}

/**
 * @param {SimState} state
 * @param {string} kind
 * @param {number} x
 * @param {number} z
 */
function openSiteOk(state, kind, x, z) {
  const def = taskDef(kind);
  if (!buildingSiteOk(x, z, houseWorldOf(state))) return false;
  if (kind === 'dig_well' && tooClose(state.wells, x, z, def.wellGap || 8)) return false;
  if (kind === 'build_farm' && tooClose(state.farms, x, z, def.farmGap || 7)) return false;
  if (kind === 'build_temple' && tooClose(state.temples, x, z, def.templeGap || 12)) return false;
  if (kind === 'build_wall' && tooClose(state.walls, x, z, def.wallGap || 8)) return false;
  return true;
}

/**
 * @param {SimState} state
 * @param {number} x
 * @param {number} z
 */
function dockSiteOk(state, x, z) {
  const def = taskDef('build_dock');
  if (Math.hypot(x, z) > radiusAt(Math.atan2(z, x)) - (def.rimMargin || BUILDING_RULES.placement.rimMargin)) return false;
  if (distToRiver(x, z) > (def.riverReach || 8)) return false;
  if (tooClose(state.docks, x, z, def.dockGap || 10)) return false;
  return true;
}

/**
 * True for the three terrain-height tasks. Their finished task appends a
 * terrain edit to `state.terrainEdits`.
 * @param {string} kind
 */
export function isTerrainTask(kind) {
  return kind === 'raise_hill' || kind === 'lower_land' || kind === 'flatten_land';
}

/**
 * Site test for a terrain task. The whole edit circle must stay inside the
 * isle and clear of homes, works, trees, roads, water, and earlier edits, so
 * the raised or lowered land never sinks a standing mesh.
 * @param {SimState} state
 * @param {string} kind
 * @param {number} x
 * @param {number} z
 */
function terrainSiteOk(state, kind, x, z) {
  const def = taskDef(kind);
  const R = def.editRadius;
  const pad = def.siteClearance || 0;
  if (Math.hypot(x, z) + R > radiusAt(Math.atan2(z, x)) - (def.rimMargin || 0)) return false;
  if (distToRiver(x, z) < R + (def.riverClearance || 0)) return false;
  if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < R + pad) return false;
  if (Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < R + pad) return false;
  if (Math.hypot(x - ALTAR.x, z - ALTAR.z) < R + pad) return false;
  const layout = createLayout();
  for (const b of layout.buildings) if (Math.hypot(b.x - x, b.z - z) < R + pad) return false;
  for (const b of state.grownBuildings || []) if (Math.hypot(b.x - x, b.z - z) < R + pad) return false;
  for (const s of layout.sites) if (Math.hypot(s.x - x, s.z - z) - s.r < R + pad) return false;
  for (const f of layout.fields) if (Math.hypot(f.x - x, f.z - z) < R + pad) return false;
  for (const f of state.farms || []) if (Math.hypot(f.x - x, f.z - z) < R + pad) return false;
  for (const t of layout.forestSpots) if (Math.hypot(t.x - x, t.z - z) < R + (def.treeClearance || 0)) return false;
  for (const grove of state.plantedForests || []) {
    for (const t of grove.trees || []) if (Math.hypot(t.x - x, t.z - z) < R + (def.treeClearance || 0)) return false;
  }
  for (const s of state.structures || []) {
    if (s.kind !== 'tree' || s.collapsed) continue;
    if (Math.hypot(s.x - x, s.z - z) < R + (def.treeClearance || 0)) return false;
  }
  for (const canal of state.canals || []) if (distToCanal(x, z, canal) < R + (canal.halfWidth || 0) + (def.canalGap || 0)) return false;
  for (const list of [state.mines, state.wells, state.docks, state.temples, state.walls, state.bridges]) {
    for (const row of list || []) if (Math.hypot(row.x - x, row.z - z) < R + pad) return false;
  }
  for (const road of state.roads || []) {
    for (const p of road.points || []) {
      if (Math.hypot(p.x - x, p.z - z) < R + (def.roadClearance || 0)) return false;
    }
  }
  for (const e of state.terrainEdits || []) {
    if (Math.hypot(e.x - x, e.z - z) < e.radius + R + (def.editGap || 0)) return false;
  }
  return true;
}

/**
 * @param {SimState} state
 * @param {number} x
 * @param {number} z
 */
function bridgeSiteOk(state, x, z) {
  const def = taskDef('build_bridge');
  const sample = nearestRiverSample(x, z);
  if (sample.dist > (sample.halfW || 0) + 2.4) return false;
  if (tooClose(state.bridges, sample.x, sample.z, def.bridgeGap || 12)) return false;
  return !!bridgeAtIndex(sample.index);
}

/**
 * @param {string} status
 */
function isActive(status) {
  return status === 'gathering' || status === 'working';
}

/**
 * @param {SimState} state
 * @param {number} id
 */
function findCitizen(state, id) {
  if (!id) return null;
  for (const c of state.citizens) if (c.id === id) return c;
  return null;
}

/**
 * Tasks the citizens are still working on.
 * @param {SimState} state
 */
export function activeTasks(state) {
  return (state.tasks || []).filter((task) => isActive(task.status));
}

/**
 * @param {TaskRecord} task 0..1
 */
export function taskProgress(task) {
  if (!task || !(task.work > 0)) return 0;
  return Math.max(0, Math.min(1, task.progress / task.work));
}

/**
 * @param {SimState} state
 * @param {string} kind
 * @param {number} x
 * @param {number} z
 */
function canalSiteOk(state, kind, x, z) {
  const def = TASK_RULES.tasks[kind];
  const rot = Math.atan2(z, x) + Math.PI / 2;
  const pts = canalPoints({ x, z, rot, length: def.length });
  const layout = createLayout();
  const buildings = layout.buildings.concat(state.grownBuildings || []);
  const gap = def.halfWidth + def.buildingClearance;
  for (const p of pts) {
    if (Math.hypot(p.x, p.z) > radiusAt(Math.atan2(p.z, p.x)) - def.rimMargin) return false;
    if (distToRiver(p.x, p.z) < def.riverClearance) return false;
    if (Math.hypot(p.x - PLAZA.x, p.z - PLAZA.z) < gap) return false;
    if (Math.hypot(p.x - TREE_POS.x, p.z - TREE_POS.z) < gap) return false;
    if (Math.hypot(p.x - ALTAR.x, p.z - ALTAR.z) < gap) return false;
    for (const b of buildings) if (Math.hypot(p.x - b.x, p.z - b.z) < gap) return false;
    for (const s of layout.sites) if (Math.hypot(p.x - s.x, p.z - s.z) - s.r < gap) return false;
    for (const f of layout.fields) if (Math.hypot(p.x - f.x, p.z - f.z) < gap) return false;
    for (const canal of state.canals || []) if (distToCanal(p.x, p.z, canal) < def.halfWidth + def.canalGap) return false;
  }
  return true;
}

/**
 * Why a task command would not start, or `null` when it can. Reasons:
 * `bad-kind`, `busy` (too many active tasks), `edge`, `spot`.
 * @param {SimState} state
 * @param {string} kind
 * @param {number} x
 * @param {number} z
 * @returns {string|null}
 */
export function taskFailure(state, kind, x, z) {
  const def = taskDef(kind);
  if (!def) return 'bad-kind';
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 'bad-point';
  if (!taskUnlocked(state, kind)) return 'age';
  if (activeTasks(state).length >= TASK_RULES.maxActive) return 'busy';
  if (Math.hypot(x, z) > radiusAt(Math.atan2(z, x)) - (def.rimMargin || BUILDING_RULES.placement.rimMargin)) return 'edge';
  for (const task of state.tasks || []) {
    if (!isActive(task.status)) continue;
    if (Math.hypot(task.x - x, task.z - z) < def.taskClearance) return 'spot';
  }
  if (kind === 'dig_river') return canalSiteOk(state, kind, x, z) ? null : 'spot';
  if (isTerrainTask(kind)) {
    if ((state.terrainEdits || []).length >= TASK_RULES.maxTerrainEdits) return 'full';
    return terrainSiteOk(state, kind, x, z) ? null : 'spot';
  }
  if (kind === 'clear_land') return treeNear(state, x, z, def.clearRadius || 7) ? null : 'spot';
  if (kind === 'build_dock') return dockSiteOk(state, x, z) ? null : 'spot';
  if (kind === 'build_bridge') return bridgeSiteOk(state, x, z) ? null : 'spot';
  if (!openSiteOk(state, kind, x, z)) return 'spot';
  if (kind === 'mine_mountain') {
    for (const mine of state.mines || []) {
      if (Math.hypot(mine.x - x, mine.z - z) < def.pitClearance) return 'spot';
    }
  }
  return null;
}

/**
 * Short toast copy for a refused task command.
 * @param {string} reason
 * @param {string} kind
 */
export function taskFailText(reason, kind) {
  const def = taskDef(kind);
  if (reason === 'busy') return 'The people already carry as many god tasks as they can hold';
  if (reason === 'full') return 'The land already holds as many god-shaped hills as it can';
  if (reason === 'edge') return "The task site lies beyond the isle's edge";
  if (reason === 'age' && def) {
    const era = ERAS[def.minEra || 0];
    return (def.label || 'That task') + ' opens in the ' + (era ? era.name : 'later') + ' Age';
  }
  if (reason === 'spot' && def && def.blockedText) return def.blockedText;
  return 'The people cannot start that task';
}

/**
 * Start one task on a copy of the state. The caller has already checked
 * `taskFailure`. Any materials already in the tribe's stock are set aside at
 * once; the rest are gathered before work begins.
 * @param {SimState} state
 * @param {string} kind
 * @param {number} x
 * @param {number} z
 * @param {object[]} events
 * @returns {TaskRecord}
 */
export function startTask(state, kind, x, z, events) {
  const def = TASK_RULES.tasks[kind];
  const civId = wedgeOwner(state, x, z);
  const civ = civById(state, civId) || state.civs.find((c) => c.location === 'main-island') || null;
  const cost = def.cost || {};
  /** @type {Record<string, number>} */
  const materials = {};
  let missing = false;
  for (const key of Object.keys(cost)) {
    const want = cost[key] || 0;
    if (want <= 0) continue;
    const have = civ ? Math.max(0, Math.min(civ.stock[key] || 0, want)) : 0;
    if (civ && have > 0) civ.stock[key] = (civ.stock[key] || 0) - have;
    const left = want - have;
    materials[key] = left;
    if (left > 0) missing = true;
  }
  const id = state.nextTaskId++;
  const rot = kind === 'dig_river' || kind === 'build_wall' ? Math.atan2(z, x) + Math.PI / 2 : 0;
  const yieldPerWork = def.yieldPerWork || 0;
  /** @type {TaskRecord} */
  const task = {
    id,
    kind,
    x,
    z,
    rot,
    status: missing ? 'gathering' : 'working',
    progress: 0,
    work: def.work,
    yieldPerWork,
    quota: def.work * yieldPerWork,
    yielded: 0,
    materials,
    workers: [],
    civId: civ ? civ.id : null,
    result: null,
  };
  state.tasks.push(task);
  if (kind === 'mine_mountain' && task.status === 'working') ensureMine(state, task);
  const who = civ ? civ.name : 'The people';
  events.push({ type: 'chronicle', text: who + ' ' + def.startLine });
  if (missing) events.push({ type: 'chronicle', text: who + ' ' + def.gatherLine });
  return task;
}

/**
 * @param {SimState} state
 * @param {TaskRecord} task
 */
function ensureMine(state, task) {
  if ((state.mines || []).some((mine) => mine.taskId === task.id)) return;
  const quota = task.quota;
  state.mines.push({
    id: task.id,
    taskId: task.id,
    x: task.x,
    z: task.z,
    civId: task.civId,
    quota,
    yielded: 0,
    remaining: quota,
  });
}

/**
 * @param {SimState} state
 * @param {TaskRecord} task
 * @param {object} def
 */
function dropTask(c) {
  if (!c || !c.taskId) return;
  delete c.taskId;
  if (c.routine === 'task') c.routine = '';
  c.wait = 0;
}

function assignWorkers(state, task, def) {
  const cap = def.workers;
  const kept = [];
  for (const id of task.workers) {
    const c = findCitizen(state, id);
    if (c && c.state === 'ai' && c.skyIsle < 0 && c.taskId === task.id) kept.push(id);
    else if (c && c.taskId === task.id) dropTask(c);
  }
  task.workers = kept;
  // A possessed, travelling, or otherwise unavailable citizen must not keep
  // the task mark, or the AI skip in stepCitizens leaves them idle forever.
  for (const c of state.citizens) {
    if (c.taskId === task.id && !task.workers.includes(c.id)) dropTask(c);
  }
  if (task.workers.length >= cap) return;
  const pool = [];
  for (const c of state.citizens) {
    if (c.state !== 'ai' || c.skyIsle >= 0 || c.taskId) continue;
    pool.push({ c, d: Math.hypot(c.x - task.x, c.z - task.z) });
  }
  pool.sort((a, b) => a.d - b.d || a.c.id - b.c.id);
  for (const row of pool) {
    if (task.workers.length >= cap) break;
    const c = row.c;
    c.taskId = task.id;
    c.routine = 'task';
    c.going = def.going;
    c.at = def.at;
    c.status = def.going;
    c.wait = 0;
    task.workers.push(c.id);
  }
}

/**
 * Walk one worker toward the site. Returns true when the worker is close
 * enough to work.
 * @param {TaskRecord} task
 * @param {object} def
 * @param {Record<string, any>} c
 * @param {number} dt
 * @param {{ x: number, z: number, r: number }[]} obstacles
 * @param {readonly any[]} [edits]
 */
function moveWorker(task, def, c, dt, obstacles, edits) {
  c.tx = task.x;
  c.tz = task.z;
  const dx = task.x - c.x;
  const dz = task.z - c.z;
  const dist = Math.hypot(dx, dz);
  const reach = TASK_RULES.workerReach;
  if (dist > reach) {
    const step = Math.min(dist, c.speed * dt);
    const base = Math.atan2(dz, dx);
    const side = c.id % 2 === 0 ? 1 : -1;
    // A head-on obstacle makes the direct step slide nowhere. Try the direct
    // line plus both sides and take the reachable point closest to the site.
    const offsets = [0, side * 0.6, -side * 0.6, side * 1.1, -side * 1.1, side * 1.55, -side * 1.55, Math.PI];
    let bestX = c.x;
    let bestZ = c.z;
    let bestDist = Infinity;
    let bestAim = base;
    for (const off of offsets) {
      const ang = base + off;
      const p = resolveObstacles(c.x + Math.cos(ang) * step, c.z + Math.sin(ang) * step, 0.42, obstacles);
      const q = clampToIsland(p.x, p.z, 2.4);
      const d = Math.hypot(task.x - q.x, task.z - q.z);
      if (d < bestDist - 1e-9) {
        bestDist = d;
        bestX = q.x;
        bestZ = q.z;
        bestAim = ang;
      }
    }
    c.x = bestX;
    c.z = bestZ;
    c.y = groundHeight(c.x, c.z, edits);
    c.targetHeading = bestAim;
    let diff = c.targetHeading - c.heading;
    while (diff > Math.PI) diff -= TAU;
    while (diff < -Math.PI) diff += TAU;
    c.heading += diff * Math.min(1, dt * 7);
    c.status = def.going;
    return false;
  }
  c.status = def.at;
  return true;
}

/**
 * Gather missing materials into the tribe's real stock. The stock is capped
 * by the civilization stock ceiling. Once every missing key is covered, the
 * cost is deducted and work begins.
 * @param {SimState} state
 * @param {TaskRecord} task
 * @param {object} def
 * @param {object} civ
 * @param {number} onsite
 * @param {number} dt
 * @param {object[]} events
 */
function gather(state, task, def, civ, onsite, dt, events) {
  const rng = { s: state.citizenRng | 0 };
  const cap = CIV_RULES.stockMax;
  for (const key of Object.keys(task.materials)) {
    const left = task.materials[key];
    if (left <= 0) continue;
    const variance = 1 + TASK_RULES.gatherVariance * (rngNext(rng) - 0.5);
    const gain = def.gatherRate * onsite * dt * variance;
    civ.stock[key] = Math.max(0, Math.min(cap, (civ.stock[key] || 0) + gain));
  }
  state.citizenRng = rng.s;
  for (const key of Object.keys(task.materials)) {
    if ((civ.stock[key] || 0) + 1e-9 < task.materials[key]) return;
  }
  for (const key of Object.keys(task.materials)) {
    const left = task.materials[key];
    civ.stock[key] = Math.max(0, (civ.stock[key] || 0) - left);
    task.materials[key] = 0;
  }
  task.status = 'working';
  if (task.kind === 'mine_mountain') ensureMine(state, task);
  events.push({ type: 'chronicle', text: civ.name + ' ' + def.readyLine });
}

/**
 * Advance work. The mine turns work directly into real stone in the tribe's
 * stock, up to its quota. Other tasks fill their work meter and then finish.
 * @param {SimState} state
 * @param {TaskRecord} task
 * @param {object} def
 * @param {object} civ
 * @param {number} onsite
 * @param {number} dt
 * @param {object[]} events
 */
function advanceWork(state, task, def, civ, onsite, dt, events) {
  const step = def.workRate * onsite * dt;
  if (task.kind === 'mine_mountain') {
    // The work meter tracks the quarry, not the stock room. A full stone
    // store must not deadlock the mine: the crew finishes the quota and the
    // stone that cannot fit under the stock ceiling is simply lost.
    const cap = CIV_RULES.stockMax;
    const left = Math.max(0, task.work - task.progress);
    const workDone = Math.min(left, step);
    task.progress += workDone;
    const want = workDone * task.yieldPerWork;
    const before = Math.max(0, civ.stock.stone || 0);
    const after = Math.min(cap, before + want);
    const actual = after - before;
    civ.stock.stone = after;
    task.yielded += actual;
    const mine = (state.mines || []).find((m) => m.taskId === task.id);
    if (task.progress + 1e-9 >= task.work) {
      task.progress = task.work;
      if (task.quota - task.yielded <= 1e-6) task.yielded = task.quota;
      if (mine) {
        mine.yielded = task.yielded;
        mine.remaining = 0;
      }
      finishTask(state, task, def, civ, events);
      return;
    }
    if (mine) {
      mine.yielded = task.yielded;
      mine.remaining = Math.max(0, task.quota - task.yielded);
    }
    return;
  }
  const left = Math.max(0, task.work - task.progress);
  task.progress += Math.min(left, step);
  if (task.progress + 1e-9 >= task.work) finishTask(state, task, def, civ, events);
}

/**
 * @param {SimState} state
 * @param {number} id
 */
function findCitizenRef(state, id) {
  for (const c of state.citizens) if (c.id === id) return c;
  return null;
}

/**
 * @param {SimState} state
 * @param {TaskRecord} task
 */
function releaseWorkers(state, task) {
  for (const id of task.workers) {
    const c = findCitizenRef(state, id);
    if (!c) continue;
    if (c.taskId === task.id) {
      delete c.taskId;
      c.routine = '';
      c.wait = 0;
      c.tx = c.x;
      c.tz = c.z;
      c.status = 'Back to the day';
    }
  }
  task.workers = [];
}

/**
 * Pick the tapped pad, or the nearest legal pad around it.
 * @param {SimState} state
 * @param {TaskRecord} task
 * @param {object} def
 */
function taskHousePad(state, task, def) {
  const world = houseWorldOf(state);
  if (buildingSiteOk(task.x, task.z, world)) return { x: task.x, z: task.z };
  const rings = def.padSearchRings;
  const step = def.padSearchStep;
  const angles = def.padSearchAngles;
  const rim = BUILDING_RULES.placement.rimMargin;
  for (let r = 1; r <= rings; r++) {
    for (let k = 0; k < angles; k++) {
      const a = (k / angles) * TAU + task.id * 0.37;
      const x = task.x + Math.cos(a) * step * r;
      const z = task.z + Math.sin(a) * step * r;
      if (Math.hypot(x, z) > radiusAt(Math.atan2(z, x)) - rim) continue;
      if (buildingSiteOk(x, z, world)) return { x, z };
    }
  }
  return null;
}

/**
 * The terrain edit a finished terrain task leaves in `state.terrainEdits`.
 * Flatten reads the current height at the site, so it levels to the tapped ground.
 * @param {SimState} state
 * @param {TaskRecord} task
 * @param {object} def
 */
function terrainEditFor(state, task, def) {
  const base = { id: task.id, taskId: task.id, x: task.x, z: task.z, radius: def.editRadius, inner: def.editInner || 0, civId: task.civId };
  if (task.kind === 'raise_hill') return { ...base, kind: 'raise', amount: def.raiseBy || 0 };
  if (task.kind === 'lower_land') return { ...base, kind: 'lower', amount: def.lowerBy || 0, floor: def.floorHeight || 0 };
  return { ...base, kind: 'flatten', height: groundHeight(task.x, task.z, state.terrainEdits), blend: def.flattenBlend == null ? 1 : def.flattenBlend };
}

/**
 * @param {SimState} state
 * @param {TaskRecord} task
 * @param {object} def
 * @param {object} civ
 * @param {object[]} events
 */
function finishTask(state, task, def, civ, events) {
  task.progress = task.work;
  task.status = 'done';
  if (task.kind === 'build_house') {
    const pad = civ ? taskHousePad(state, task, def) : null;
    let built = null;
    if (pad && civ) {
      const rng = { s: state.growthRng | 0 };
      built = raiseHouseAt(state, pad.x, pad.z, civ, rng);
      state.growthRng = rng.s;
    }
    task.result = built
      ? { built: true, layoutIndex: built.layoutIndex, x: built.x, z: built.z }
      : { built: false };
  } else if (task.kind === 'dig_river') {
    const canal = {
      id: task.id,
      taskId: task.id,
      x: task.x,
      z: task.z,
      rot: task.rot,
      length: def.length,
      halfWidth: def.halfWidth,
      civId: task.civId,
      done: true,
    };
    state.canals.push(canal);
    task.result = { canalId: canal.id };
  } else if (task.kind === 'mine_mountain') {
    const mine = (state.mines || []).find((m) => m.taskId === task.id);
    if (mine) mine.remaining = 0;
    task.result = { mineId: mine ? mine.id : task.id, yielded: task.yielded };
  } else if (task.kind === 'plant_forest') {
    const trees = [];
    const count = def.treeCount || 3;
    const spread = def.spread || 2.4;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + task.id * 0.2;
      trees.push({ x: task.x + Math.cos(a) * spread, z: task.z + Math.sin(a) * spread });
    }
    const grove = { id: task.id, taskId: task.id, x: task.x, z: task.z, trees, civId: task.civId };
    state.plantedForests.push(grove);
    for (const tree of trees) {
      state.structures.push({
        id: state.nextStructureId++,
        kind: 'tree',
        layoutIndex: state.structures.length,
        x: tree.x,
        z: tree.z,
        civId: task.civId,
        integrity: 1,
        collapsed: false,
        grown: true,
      });
    }
    if (civ) civ.stock.wood = Math.min(CIV_RULES.stockMax, (civ.stock.wood || 0) + (def.woodYield || 0));
    task.result = { forestId: grove.id };
  } else if (task.kind === 'clear_land') {
    const radius = def.clearRadius || 7;
    state.clearedLand.push({ id: task.id, taskId: task.id, x: task.x, z: task.z, radius, civId: task.civId });
    for (const row of state.structures || []) {
      if (row.kind !== 'tree' || row.collapsed) continue;
      if (Math.hypot(row.x - task.x, row.z - task.z) <= radius) row.collapsed = true;
    }
    if (civ) civ.stock.wood = Math.min(CIV_RULES.stockMax, (civ.stock.wood || 0) + (def.woodYield || 0));
    task.result = { clearedId: task.id };
  } else if (task.kind === 'dig_well') {
    state.wells.push({ id: task.id, taskId: task.id, x: task.x, z: task.z, civId: task.civId });
    task.result = { wellId: task.id };
  } else if (task.kind === 'build_farm') {
    const farm = { id: task.id, taskId: task.id, x: task.x, z: task.z, rot: 0, civId: task.civId };
    state.farms.push(farm);
    state.structures.push({
      id: state.nextStructureId++,
      kind: 'field',
      layoutIndex: state.structures.length,
      x: farm.x,
      z: farm.z,
      civId: task.civId,
      integrity: 1,
      collapsed: false,
      grown: true,
    });
    task.result = { farmId: farm.id };
  } else if (task.kind === 'build_dock') {
    state.docks.push({ id: task.id, taskId: task.id, x: task.x, z: task.z, civId: task.civId });
    task.result = { dockId: task.id };
  } else if (task.kind === 'build_road') {
    const near = nearestRoadPoint(task.x, task.z, state.roads || []);
    const from = near ? { id: 'join', x: near.x, z: near.z } : { id: task.civId || 'plaza', x: task.x, z: task.z };
    const road = linkAnchors(from, { id: 'task-' + task.id, x: task.x, z: task.z }, (state.roads || []).length, state.bridges || []);
    road.id = 'task-road-' + task.id;
    state.roads.push(road);
    task.result = { roadId: road.id };
  } else if (task.kind === 'build_bridge') {
    const sample = nearestRiverSample(task.x, task.z);
    const bridge = bridgeAtIndex(sample.index);
    if (bridge) {
      bridge.id = 'task-bridge-' + task.id;
      state.bridges.push(bridge);
      task.result = { bridgeId: bridge.id };
    } else {
      task.result = { bridgeId: null };
    }
  } else if (task.kind === 'build_temple') {
    state.temples.push({ id: task.id, taskId: task.id, x: task.x, z: task.z, civId: task.civId });
    task.result = { templeId: task.id };
  } else if (task.kind === 'build_wall') {
    state.walls.push({
      id: task.id,
      taskId: task.id,
      x: task.x,
      z: task.z,
      rot: task.rot,
      length: def.length || 10,
      civId: task.civId,
    });
    task.result = { wallId: task.id };
  } else if (isTerrainTask(task.kind)) {
    const edit = terrainEditFor(state, task, def);
    if (!Array.isArray(state.terrainEdits)) state.terrainEdits = [];
    state.terrainEdits.push(edit);
    for (const c of state.citizens) {
      if (c.skyIsle >= 0) continue;
      if (Math.hypot(c.x - edit.x, c.z - edit.z) <= edit.radius) c.y = heightAt(state, c.x, c.z);
    }
    task.result = { terrainEditId: edit.id };
  }
  const who = civ ? civ.name : 'The people';
  events.push({ type: 'chronicle', text: who + ' ' + def.doneLine });
  releaseWorkers(state, task);
}

/**
 * @param {SimState} state
 */
function trimFinished(state) {
  let finished = 0;
  for (const task of state.tasks) if (!isActive(task.status)) finished++;
  while (finished > TASK_RULES.maxFinished) {
    const i = state.tasks.findIndex((task) => !isActive(task.status));
    if (i < 0) break;
    state.tasks.splice(i, 1);
    finished--;
  }
}

/**
 * One fixed step of the task layer. Call before `stepCitizens`: workers on a
 * task move here, and the citizen AI skips them.
 * @param {SimState} state
 * @param {number} dt
 * @param {object[]} events
 */
export function stepTasks(state, dt, events) {
  if (state.phase !== 'playing') return;
  const canalDef = TASK_RULES.tasks.dig_river;
  for (const canal of state.canals || []) {
    if (canal.done === false) continue;
    state.food = Math.min(FOOD_CAP, state.food + canalDef.foodPerSecond * dt);
  }
  const wellDef = TASK_RULES.tasks.dig_well;
  for (const well of state.wells || []) {
    void well;
    state.food = Math.min(FOOD_CAP, state.food + (wellDef.foodPerSecond || 0) * dt);
  }
  const templeDef = TASK_RULES.tasks.build_temple;
  for (const temple of state.temples || []) {
    void temple;
    state.faith = Math.min(100, state.faith + (templeDef.faithPerSecond || 0) * dt);
  }
  const tasks = state.tasks || [];
  if (!tasks.length) return;
  const obstacles = obstaclesFor(state.eraIndex);
  for (const task of tasks) {
    if (!isActive(task.status)) continue;
    const def = taskDef(task.kind);
    if (!def) continue;
    assignWorkers(state, task, def);
    const civ = civById(state, task.civId);
    if (!civ) continue;
    let onsite = 0;
    for (const id of task.workers) {
      const c = findCitizenRef(state, id);
      if (!c) continue;
      if (moveWorker(task, def, c, dt, obstacles, state.terrainEdits)) onsite++;
    }
    if (onsite === 0) continue;
    if (task.status === 'gathering') gather(state, task, def, civ, onsite, dt, events);
    else advanceWork(state, task, def, civ, onsite, dt, events);
  }
  trimFinished(state);
}
