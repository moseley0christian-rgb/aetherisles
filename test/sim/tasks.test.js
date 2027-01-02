import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIXED_DT, TASK_LIST, TASK_RULES } from '../../sim/constants.js';
import { applyCommand, validateCommand } from '../../sim/commands.js';
import { wedgeOwner } from '../../sim/civs.js';
import { activeTasks, taskDef, taskFailure, taskProgress } from '../../sim/tasks.js';
import { buildingSiteOk, createLayout } from '../../sim/layout.js';
import { houseWorldOf } from '../../sim/growth.js';
import { canalPoints } from '../../sim/canals.js';
import { loadState, saveState, validateSaveState } from '../../sim/save.js';
import { createInitialState } from '../../sim/state.js';
import { stepSim } from '../../sim/step.js';
import { PLAZA } from '../../sim/terrain.js';
import { RIVER_LINE } from '../../sim/river.js';

function playing(seed = 7) {
  return applyCommand(createInitialState(seed), { type: 'begin' }).state;
}

/**
 * Run fixed steps, collecting events. Stops early when `until(state, step)` is true.
 * @param {import('../../sim/state.js').SimState} state
 * @param {number} steps
 * @param {(state: any, step: number) => boolean} [until]
 */
function run(state, steps, until) {
  let current = state;
  /** @type {object[]} */
  const events = [];
  let doneAt = -1;
  for (let i = 0; i < steps; i++) {
    const stepped = stepSim(current, [], FIXED_DT);
    current = stepped.state;
    events.push(...stepped.events);
    if (until && until(current, i)) {
      doneAt = i;
      break;
    }
  }
  return { state: current, events, doneAt };
}

/**
 * Search the open land around the village for a legal task site.
 * @param {import('../../sim/state.js').SimState} state
 * @param {string} kind
 * @param {{ x: number, z: number }[]} [avoid]
 */
function findSpot(state, kind, avoid = []) {
  for (let r = 30; r < 160; r += 3) {
    for (let a = 0; a < 48; a++) {
      const ang = (a / 48) * Math.PI * 2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (avoid.some((p) => Math.hypot(p.x - x, p.z - z) < 24)) continue;
      if (!taskFailure(state, kind, x, z)) return { x, z };
    }
  }
  return null;
}

function rich(state) {
  for (const civ of state.civs) civ.stock = { food: 60, wood: 60, stone: 60, wealth: 60 };
  return state;
}

function owner(state, spot) {
  return state.civs.find((civ) => civ.id === wedgeOwner(state, spot.x, spot.z));
}

describe('god task commands', () => {
  it('validates the task shape and lists three kinds', () => {
    assert.deepEqual([...TASK_LIST], [
      'dig_river', 'build_house', 'mine_mountain',
      'raise_hill', 'lower_land', 'flatten_land',
      'plant_forest', 'clear_land', 'dig_well',
      'build_farm', 'build_dock',
      'build_road', 'build_bridge',
      'build_temple', 'build_wall',
    ]);
    for (const kind of TASK_LIST) assert.ok(taskDef(kind).label, kind);
    assert.equal(validateCommand({ type: 'task', kind: 'build_house', x: 1, z: 2 }).ok, true);
    assert.equal(validateCommand({ type: 'task', kind: 'explode', x: 1, z: 2 }).reason, 'bad-task');
    assert.equal(validateCommand({ type: 'task', kind: 'build_house', x: Number.NaN, z: 2 }).reason, 'non-finite');
    assert.equal(validateCommand({ type: 'task', kind: 'build_house', x: 1 }).reason, 'non-finite');
    assert.equal(validateCommand({ type: 'task' }).reason, 'bad-task');

    const intro = createInitialState(7);
    const early = applyCommand(intro, { type: 'task', kind: 'build_house', x: 15, z: 26 });
    assert.equal(early.ok, true);
    assert.equal(early.applied, false);
    assert.equal(early.state, intro);
  });

  it('refuses the edge, the river, the plaza, and a busy crew without changing state', () => {
    const base = playing();
    const before = JSON.stringify(base);
    const edge = applyCommand(base, { type: 'task', kind: 'build_house', x: 500, z: 0 });
    assert.equal(edge.applied, false);
    assert.equal(edge.state, base);
    assert.match(edge.events[0].text, /beyond the isle/);

    const plaza = applyCommand(base, { type: 'task', kind: 'build_house', x: PLAZA.x, z: PLAZA.z });
    assert.equal(plaza.applied, false);
    assert.equal(plaza.events[0].text, taskDef('build_house').blockedText);

    const wet = RIVER_LINE[50];
    const river = applyCommand(base, { type: 'task', kind: 'dig_river', x: wet.x, z: wet.z });
    assert.equal(river.applied, false);
    assert.equal(river.events[0].text, taskDef('dig_river').blockedText);

    const bad = applyCommand(base, { type: 'task', kind: 'build_house', x: 15, z: Number.POSITIVE_INFINITY });
    assert.equal(bad.ok, false);
    assert.equal(bad.state, base);
    assert.equal(JSON.stringify(base), before);
  });

  it('starts one task per command, sets aside real stock, and caps active tasks', () => {
    const base = rich(playing());
    const spot = findSpot(base, 'build_house');
    assert.ok(spot, 'no legal house site');
    const civ = owner(base, spot);
    const wood = civ.stock.wood;
    const stone = civ.stock.stone;
    const food = civ.stock.food;
    const started = applyCommand(base, { type: 'task', kind: 'build_house', x: spot.x, z: spot.z });
    assert.equal(started.applied, true);
    assert.equal(base.tasks.length, 0, 'the first state must not be mutated');
    const task = started.state.tasks[0];
    assert.equal(task.id, 1);
    assert.equal(started.state.nextTaskId, 2);
    assert.equal(task.kind, 'build_house');
    assert.equal(task.x, spot.x);
    assert.equal(task.z, spot.z);
    assert.equal(task.status, 'working');
    assert.equal(task.workers.length, 0);
    assert.equal(task.progress, 0);
    assert.equal(task.work, TASK_RULES.tasks.build_house.work);
    const cost = TASK_RULES.tasks.build_house.cost;
    const paidCiv = owner(started.state, spot);
    assert.equal(paidCiv.stock.wood, wood - cost.wood);
    assert.equal(paidCiv.stock.stone, stone - cost.stone);
    assert.equal(paidCiv.stock.food, food - cost.food);
    assert.equal(started.events.some((ev) => ev.type === 'chronicle' && ev.text === civ.name + ' ' + taskDef('build_house').startLine), true);
    assert.equal(started.events.some((ev) => ev.type === 'chronicle' && ev.text === civ.name + ' ' + taskDef('build_house').gatherLine), false);

    let state = started.state;
    const used = [spot];
    const sites = [];
    for (let i = 1; i <= TASK_RULES.maxActive; i++) {
      const kind = TASK_LIST[i % TASK_LIST.length];
      const next = findSpot(base, kind, used);
      assert.ok(next, 'no legal site for ' + kind);
      sites.push({ kind, ...next });
      used.push(next);
    }
    for (let i = 0; i < TASK_RULES.maxActive - 1; i++) {
      const site = sites[i];
      const cmd = applyCommand(state, { type: 'task', kind: site.kind, x: site.x, z: site.z });
      assert.equal(cmd.applied, true, 'start ' + site.kind);
      state = cmd.state;
    }
    assert.equal(activeTasks(state).length, TASK_RULES.maxActive);
    const extra = sites[TASK_RULES.maxActive - 1];
    const full = applyCommand(state, { type: 'task', kind: 'build_house', x: extra.x, z: extra.z });
    assert.equal(full.applied, false);
    assert.equal(full.state, state);
    assert.match(full.events[0].text, /as many god tasks/);
    assert.equal(state.tasks.length, TASK_RULES.maxActive);
  });
});

describe('god task work', () => {
  it('build house: workers gather missing materials, work, and raise a real house', () => {
    const base = rich(playing());
    const spot = findSpot(base, 'build_house');
    assert.ok(spot);
    const civId = wedgeOwner(base, spot.x, spot.z);
    const short = base.civs.find((civ) => civ.id === civId);
    short.stock = { food: 0, wood: 0, stone: 0, wealth: 0 };
    const start = applyCommand(base, { type: 'task', kind: 'build_house', x: spot.x, z: spot.z });
    assert.equal(start.applied, true);
    const task0 = start.state.tasks[0];
    assert.equal(task0.status, 'gathering');
    assert.deepEqual(task0.materials, { ...TASK_RULES.tasks.build_house.cost });
    assert.equal(short.stock.wood, 0, 'the command never touches the caller state');
    assert.equal(start.state.civs.find((civ) => civ.id === civId).stock.wood, 0);
    assert.equal(start.events.some((ev) => ev.type === 'chronicle' && ev.text === short.name + ' ' + taskDef('build_house').gatherLine), true);

    // Workers walk to the site and start with the gathering roll.
    const early = run(start.state, 90);
    const earlyTask = early.state.tasks[0];
    assert.ok(earlyTask.workers.length > 0, 'no workers assigned');
    const worker = early.state.citizens.find((c) => c.id === earlyTask.workers[0]);
    assert.equal(worker.taskId, earlyTask.id);
    assert.ok(Math.hypot(worker.tx - spot.x, worker.tz - spot.z) <= TASK_RULES.tasks.build_house.siteRadius + 6.5);

    // The missing stock is gathered for real before the work meter moves.
    const gathering = run(start.state, 2400, (state) => state.tasks[0].status !== 'gathering');
    assert.ok(gathering.doneAt >= 0, 'materials were never gathered');
    const gatheredState = gathering.state;
    const paid = gatheredState.civs.find((civ) => civ.id === civId);
    const readyTask = gatheredState.tasks[0];
    assert.equal(readyTask.status, 'working');
    assert.equal(gatheredState.tasks[0].progress, 0);
    assert.ok(gathering.events.some((ev) => ev.type === 'chronicle' && ev.text === short.name + ' ' + taskDef('build_house').readyLine));
    const cost = TASK_RULES.tasks.build_house.cost;
    assert.ok(paid.stock.food < cost.food, 'gathered food was not spent');
    assert.ok(paid.stock.wood < cost.wood, 'gathered wood was not spent');
    assert.ok(paid.stock.stone < cost.stone, 'gathered stone was not spent');

    const working = run(gatheredState, 2400, (state) => state.tasks[0].status === 'done');
    assert.ok(working.doneAt >= 0, 'the house task never finished');
    const done = working.state;
    const doneTask = done.tasks[0];
    assert.equal(doneTask.status, 'done');
    assert.equal(taskProgress(doneTask), 1);
    assert.equal(doneTask.workers.length, 0);
    assert.equal(doneTask.result.built, true);
    assert.equal(done.grownBuildings.length + createLayout().buildings.length >= 67, true, 'no new house');
    const house = done.grownBuildings.find((b) => b.layoutIndex === doneTask.result.layoutIndex);
    assert.ok(house, 'the finished house is not in grownBuildings');
    assert.equal(house.civId, civId);
    assert.ok(Math.hypot(house.x - spot.x, house.z - spot.z) <= 2, 'the house is not on the chosen pad');
    assert.ok(done.structures.some((s) => s.kind === 'building' && s.layoutIndex === house.layoutIndex && s.civId === civId && s.integrity === 1));
    assert.ok(working.events.some((ev) => ev.type === 'chronicle' && ev.text === short.name + ' ' + taskDef('build_house').doneLine));
    assert.equal(done.citizens.some((c) => c.taskId === doneTask.id), false, 'workers stayed on the finished task');
  });

  it('releases a worker who is possessed, and that citizen can work again after release', () => {
    const base = rich(playing());
    const spot = findSpot(base, 'build_house');
    assert.ok(spot);
    const start = applyCommand(base, { type: 'task', kind: 'build_house', x: spot.x, z: spot.z });
    assert.equal(start.applied, true);
    const assigned = run(start.state, 180, (state) => (state.tasks[0].workers || []).length > 0);
    assert.ok(assigned.doneAt >= 0, 'no workers assigned');
    const workerId = assigned.state.tasks[0].workers[0];
    const possessed = applyCommand(assigned.state, { type: 'possess', citizenId: workerId });
    assert.equal(possessed.applied, true);
    const afterPossess = run(possessed.state, 2).state;
    const held = afterPossess.citizens.find((c) => c.id === workerId);
    assert.equal(held.state, 'player');
    assert.equal(held.taskId, undefined);
    assert.equal(afterPossess.tasks[0].workers.includes(workerId), false);
    const released = applyCommand(afterPossess, { type: 'release' });
    assert.equal(released.applied, true);
    const afterRelease = run(released.state, 180).state;
    const free = afterRelease.citizens.find((c) => c.id === workerId);
    assert.equal(free.state, 'ai');
    assert.ok(!free.taskId || afterRelease.tasks[0].workers.includes(workerId), 'released worker stayed marked and idle');
  });

  it('keeps need and mood drift on a citizen while they work a god task', () => {
    const base = rich(playing());
    const spot = findSpot(base, 'build_house');
    assert.ok(spot);
    const start = applyCommand(base, { type: 'task', kind: 'build_house', x: spot.x, z: spot.z });
    assert.equal(start.applied, true);
    const assigned = run(start.state, 180, (state) => (state.tasks[0].workers || []).length > 0);
    assert.ok(assigned.doneAt >= 0, 'no workers assigned');
    const workerId = assigned.state.tasks[0].workers[0];
    const before = assigned.state.citizens.find((c) => c.id === workerId);
    const shelterBefore = before.needs.shelter;
    const moodBefore = before.mood;
    before.needs.shelter = 80;
    before.mood = 40;
    const later = run(assigned.state, 120).state;
    const worker = later.citizens.find((c) => c.id === workerId);
    assert.ok(worker.taskId, 'worker left the task before the need check');
    assert.ok(worker.needs.shelter < 80, 'task work froze shelter need');
    assert.notEqual(worker.mood, 40, 'task work froze mood');
    assert.ok(Number.isFinite(shelterBefore) && Number.isFinite(moodBefore));
  });

  it('mine mountain: real stone moves into stock while citizens work, up to the quota', () => {
    const base = rich(playing());
    const spot = findSpot(base, 'mine_mountain');
    assert.ok(spot);
    const civId = wedgeOwner(base, spot.x, spot.z);
    const civ = base.civs.find((c) => c.id === civId);
    civ.stock.stone = 4;
    const start = applyCommand(base, { type: 'task', kind: 'mine_mountain', x: spot.x, z: spot.z });
    assert.equal(start.applied, true);
    const quota = TASK_RULES.tasks.mine_mountain.work * TASK_RULES.tasks.mine_mountain.yieldPerWork;
    assert.equal(start.state.tasks[0].quota, quota);
    assert.equal(start.state.mines.length, 1);
    assert.equal(start.state.mines[0].remaining, quota);

    let sawYieldWhileWorking = false;
    let state = start.state;
    let finished = false;
    for (let i = 0; i < 3600 && !finished; i++) {
      state = stepSim(state, [], FIXED_DT).state;
      const task = state.tasks[0];
      const mine = state.mines[0];
      assert.ok(mine.yielded <= quota + 1e-9);
      if (task.status === 'working' && mine.yielded > 0 && mine.yielded < quota) {
        const stone = state.civs.find((c) => c.id === civId).stock.stone;
        assert.ok(stone > 4, 'stone was not in the stock while the mine worked');
        sawYieldWhileWorking = true;
      }
      finished = task.status === 'done';
    }
    assert.equal(finished, true, 'the mine task never finished');
    const doneTask = state.tasks[0];
    const mine = state.mines[0];
    assert.equal(sawYieldWhileWorking, true);
    assert.equal(mine.yielded, quota);
    assert.equal(mine.remaining, 0);
    assert.equal(doneTask.result.mineId, mine.id);
    assert.equal(doneTask.result.yielded, quota);
    assert.ok(state.civs.find((c) => c.id === civId).stock.stone >= 4 + quota - 1e-9);
  });

  it('mine mountain finishes even when the tribe stone stock is full', () => {
    const base = rich(playing());
    const spot = findSpot(base, 'mine_mountain');
    assert.ok(spot);
    const civ = owner(base, spot);
    for (const row of base.civs) row.stock.wood = 0;
    civ.stock.stone = 80;
    const start = applyCommand(base, { type: 'task', kind: 'mine_mountain', x: spot.x, z: spot.z });
    assert.equal(start.applied, true);
    const working = run(start.state, 4000, (state) => state.tasks[0].status === 'done');
    assert.ok(working.doneAt >= 0, 'the mine stalled on a full stone stock');
    const task = working.state.tasks[0];
    assert.equal(task.status, 'done');
    assert.ok(Math.abs(task.progress - task.work) < 1e-9, 'the quarry meter is complete');
    assert.equal(task.yielded, 0, 'no stone fit under the stock ceiling');
    const mine = working.state.mines.find((row) => row.taskId === task.id);
    assert.ok(mine, 'mine record kept');
    assert.equal(mine.remaining, 0);
    assert.equal(owner(working.state, spot).stock.stone, 80);
    assert.equal(working.state.citizens.some((c) => c.taskId === task.id), false, 'workers released');
  });

  it('task workers steer around village houses to reach a far site', () => {
    const base = rich(playing());
    let spot = null;
    for (let r = 34; r <= 90 && !spot; r += 2) {
      if (!taskFailure(base, 'raise_hill', 0, -r)) spot = { x: 0, z: -r };
    }
    assert.ok(spot, 'no legal northern site');
    const start = applyCommand(base, { type: 'task', kind: 'raise_hill', x: spot.x, z: spot.z });
    assert.equal(start.applied, true);
    const walked = run(start.state, 5400, (state) => state.tasks[0].status === 'done');
    assert.ok(walked.doneAt >= 0, 'workers got stuck on the way to the site');
    assert.equal(walked.state.terrainEdits.length, 1);
    assert.equal(walked.state.terrainEdits[0].kind, 'raise');
  });

  it('dig river: leaves a real channel, blocks house pads there, and feeds food over time', () => {
    const base = rich(playing());
    const spot = findSpot(base, 'dig_river');
    assert.ok(spot);
    const start = applyCommand(base, { type: 'task', kind: 'dig_river', x: spot.x, z: spot.z });
    assert.equal(start.applied, true);
    assert.ok(TASK_RULES.tasks.dig_river.length > 0);
    const working = run(start.state, 3600, (state) => state.tasks[0].status === 'done');
    assert.ok(working.doneAt >= 0, 'the dig never finished');
    const done = working.state;
    assert.equal(done.canals.length, 1);
    const canal = done.canals[0];
    assert.equal(canal.taskId, done.tasks[0].id);
    assert.equal(canal.x, spot.x);
    assert.equal(canal.z, spot.z);
    assert.equal(canal.length, TASK_RULES.tasks.dig_river.length);
    assert.equal(canal.halfWidth, TASK_RULES.tasks.dig_river.halfWidth);
    assert.equal(canalPoints(canal).length, 9);
    assert.equal(buildingSiteOk(canal.x, canal.z, houseWorldOf(done)), false, 'a channel must count as water for pads');
    assert.equal(buildingSiteOk(spot.x, spot.z, houseWorldOf(base)), true, 'the site was open before the dig');
    assert.ok(working.events.some((ev) => ev.type === 'chronicle' && ev.text.endsWith(taskDef('dig_river').doneLine)));

    // A second channel right there is refused.
    const again = applyCommand(done, { type: 'task', kind: 'dig_river', x: spot.x, z: spot.z });
    assert.equal(again.applied, false);

    // With the channel in place, the global food climbs faster than without it.
    const dry = JSON.parse(JSON.stringify(done));
    dry.canals = [];
    const wet = run(done, 120).state;
    const none = run(dry, 120).state;
    const gain = wet.food - none.food;
    const expected = TASK_RULES.tasks.dig_river.foodPerSecond * 120 * FIXED_DT;
    assert.ok(gain > expected * 0.98 && gain < expected * 1.02, `canal food gain ${gain} vs ${expected}`);
  });

  it('replays from the same seed and round-trips through save', () => {
    const base = rich(playing(11));
    const spot = findSpot(base, 'build_house');
    assert.ok(spot);
    const commands = [
      { type: 'task', kind: 'build_house', x: spot.x, z: spot.z },
      { type: 'task', kind: 'mine_mountain', x: spot.x, z: spot.z },
    ];
    const once = run(applyCommand(base, commands[0]).state, 600).state;
    const twice = run(applyCommand(base, commands[0]).state, 600).state;
    assert.equal(JSON.stringify(once), JSON.stringify(twice));
    assert.equal(JSON.stringify(once) === JSON.stringify(run(playing(11), 5).state), false);
    const restored = loadState(saveState(once));
    assert.deepEqual(restored, once);
    const next = stepSim(once, [], FIXED_DT).state;
    const nextLoaded = stepSim(restored, [], FIXED_DT).state;
    assert.equal(JSON.stringify(next), JSON.stringify(nextLoaded));
    const withoutTasks = JSON.parse(JSON.stringify(once));
    delete withoutTasks.tasks;
    assert.match(validateSaveState(withoutTasks), /tasks must be an array/);
    const withoutTaskId = JSON.parse(JSON.stringify(once));
    delete withoutTaskId.nextTaskId;
    assert.match(validateSaveState(withoutTaskId), /nextTaskId must be a finite number/);
    // A version 3 save must already carry tasks; migration does not invent them.
    assert.throws(() => loadState(JSON.stringify({ format: 'aetherisles-save', version: 3, state: withoutTasks })), /tasks must be an array/);
  });
});

describe('later god tasks', () => {
  function withEra(state, era) {
    const next = JSON.parse(JSON.stringify(state));
    next.eraIndex = era;
    return next;
  }

  it('marks every new task as an owner-decision placeholder and gates later ages', () => {
    for (const kind of TASK_LIST) {
      const def = taskDef(kind);
      assert.ok(def.label, kind);
      assert.match(def._ownerDecision, /\[OWNER DECISION\]/);
      assert.equal(typeof def.minEra, 'number');
    }
    assert.equal(taskDef('plant_forest').minEra, 0);
    assert.equal(taskDef('clear_land').minEra, 0);
    assert.equal(taskDef('dig_well').minEra, 0);
    assert.equal(taskDef('build_farm').minEra, 1);
    assert.equal(taskDef('build_dock').minEra, 1);
    assert.equal(taskDef('build_road').minEra, 3);
    assert.equal(taskDef('build_bridge').minEra, 3);
    assert.equal(taskDef('build_temple').minEra, 4);
    assert.equal(taskDef('build_wall').minEra, 5);

    const stone = rich(playing());
    const farmSpot = findSpot(stone, 'build_farm') || { x: 40, z: 40 };
    const early = applyCommand(stone, { type: 'task', kind: 'build_farm', x: farmSpot.x, z: farmSpot.z });
    assert.equal(early.applied, false);
    assert.equal(early.state, stone);
    assert.match(early.events[0].text, /Neolithic/);
  });

  it('plants a forest, clears land, and digs a well that feeds food', () => {
    let state = rich(playing());
    const forest = findSpot(state, 'plant_forest');
    assert.ok(forest, 'no forest site');
    state = run(applyCommand(state, { type: 'task', kind: 'plant_forest', x: forest.x, z: forest.z }).state, 3600, (s) => s.tasks[0].status === 'done').state;
    assert.equal(state.plantedForests.length, 1);
    assert.ok(state.structures.some((row) => row.kind === 'tree' && Math.hypot(row.x - forest.x, row.z - forest.z) < 8));

    const clearSpot = state.plantedForests[0];
    state = run(applyCommand(state, { type: 'task', kind: 'clear_land', x: clearSpot.x, z: clearSpot.z }).state, 3600, (s) => (s.clearedLand || []).length === 1).state;
    assert.equal(state.clearedLand.length, 1);

    const well = findSpot(state, 'dig_well', [forest]);
    assert.ok(well, 'no well site');
    const started = applyCommand(state, { type: 'task', kind: 'dig_well', x: well.x, z: well.z });
    assert.equal(started.applied, true);
    const done = run(started.state, 3600, (s) => s.wells.length === 1).state;
    assert.equal(done.wells.length, 1);
    const before = done.food;
    const later = run(done, 120).state;
    assert.ok(later.food > before);
  });

  it('raises a farm Harvest can read, and a dock by the water', () => {
    let state = withEra(rich(playing()), 1);
    const farm = findSpot(state, 'build_farm');
    assert.ok(farm, 'no farm site');
    state = run(applyCommand(state, { type: 'task', kind: 'build_farm', x: farm.x, z: farm.z }).state, 3600, (s) => s.farms.length === 1).state;
    assert.equal(state.farms.length, 1);
    assert.ok(state.structures.some((row) => row.kind === 'field' && Math.hypot(row.x - state.farms[0].x, row.z - state.farms[0].z) < 0.2));

    const wet = RIVER_LINE[40];
    const dock = applyCommand(state, { type: 'task', kind: 'build_dock', x: wet.x, z: wet.z });
    assert.equal(dock.applied, true, dock.events[0] && dock.events[0].text);
    state = run(dock.state, 3600, (s) => s.docks.length === 1).state;
    assert.equal(state.docks.length, 1);
  });

  it('lays a road, spans a bridge, and raises a temple and a wall', () => {
    let state = withEra(rich(playing()), 5);
    const road = findSpot(state, 'build_road');
    assert.ok(road, 'no road site');
    const roadsBefore = state.roads.length;
    state = run(applyCommand(state, { type: 'task', kind: 'build_road', x: road.x, z: road.z }).state, 3600, (s) => s.roads.length > roadsBefore).state;
    assert.ok(state.roads.length > roadsBefore);

    const wet = RIVER_LINE[28];
    const bridgesBefore = state.bridges.length;
    const bridge = applyCommand(state, { type: 'task', kind: 'build_bridge', x: wet.x, z: wet.z });
    assert.equal(bridge.applied, true, bridge.events[0] && bridge.events[0].text);
    state = run(bridge.state, 3600, (s) => s.bridges.length > bridgesBefore).state;
    assert.ok(state.bridges.length > bridgesBefore);

    const temple = findSpot(state, 'build_temple', [road]);
    assert.ok(temple, 'no temple site');
    const faithBefore = state.faith;
    state = run(applyCommand(state, { type: 'task', kind: 'build_temple', x: temple.x, z: temple.z }).state, 3600, (s) => s.temples.length === 1).state;
    assert.equal(state.temples.length, 1);
    const afterTemple = run(state, 120).state;
    assert.ok(afterTemple.faith >= faithBefore);

    const wall = findSpot(state, 'build_wall', [road, temple]);
    assert.ok(wall, 'no wall site');
    state = run(applyCommand(state, { type: 'task', kind: 'build_wall', x: wall.x, z: wall.z }).state, 3600, (s) => s.walls.length === 1).state;
    assert.equal(state.walls.length, 1);
  });
});
