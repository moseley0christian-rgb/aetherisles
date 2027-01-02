import {
  CITIZEN_SEED,
  INITIAL_CARRIED,
  INITIAL_DAY,
  INITIAL_ERA_INDEX,
  INITIAL_FAITH,
  INITIAL_FOOD,
  INITIAL_PROGRESS,
  INITIAL_BRUSH,
  INITIAL_SPEED,
  INITIAL_TOD,
  POWER_LIST,
  WORLD_SEED,
} from './constants.js';
import { attachSocieties } from './civs.js';
import { spawnPopulation } from './citizens.js';
import { attachSettlement } from './growth.js';
import { attachTrade } from './trade.js';
import { createTechnologyState } from './technology.js';
import { createLayout } from './layout.js';
import { createRng } from './rng.js';

/**
 * JSON-serializable rules state for Stage 1.
 * Citizen positions, blooms, and sky-isle poses are not in this object yet.
 * @typedef {Object} SimState
 * @property {number} seed Citizen generator seed recorded on the state. The clock does not draw from it.
 * @property {number} worldSeed World generator seed recorded on the state.
 * @property {'intro'|'playing'} phase
 * @property {number} elapsed
 * @property {number} eraIndex
 * @property {number} progress
 * @property {number} faith
 * @property {number} food
 * @property {number} carried
 * @property {number} tod Time of day in `[0, 1)`.
 * @property {number} day
 * @property {boolean} skyOpen
 * @property {boolean[]} eraMilestones Quarter, half, and three-quarter lines for the current age.
 * @property {Record<string, number>} cooldowns Seconds left, one key per power.
 * @property {number} speed Host multiplier. `0` pauses. `1`, `2`, or `5` run that many fixed steps.
 * @property {string} brush `S`, `M`, or `L`. Scales area-power radius.
 * @property {'god'|'watch'|'possess'} mode
 * @property {string|null} armedPower
 * @property {number} meteorCasts
 * @property {number} meteorImpacts
 * @property {number} rainTime Seconds of rain left. Food and faith read this, not the effect clock.
 * @property {number} starveTimer Seconds the granaries have stood empty. One main-isle citizen starves per threshold.
 * @property {number} skyBlend 0..1 opening blend. Isle poses read this.
 * @property {number} spawnTimer
 * @property {number} nextCitizenId
 * @property {number} citizenRng Saved generator integer so a JSON round-trip resumes births and wandering.
 * @property {number} selectedId
 * @property {number} possessedId
 * @property {object[]} citizens
 * @property {object[]} blooms
 * @property {{ x: number, z: number, remaining: number, radius: number }[]} pendingMeteors
 * @property {object[]} history Bounded world history ledger, oldest first.
 * @property {number} nextHistorySeq Next sequence number for a history row.
 * @property {number} societyRng
 * @property {number} civTimer
 * @property {number} disasterTimer
 * @property {number} nextSquadId
 * @property {number} nextDisasterId
 * @property {number} quakeShake
 * @property {number} bootPopulation
 * @property {object[]} civs
 * @property {object[]} relations
 * @property {object[]} institutions Civic bodies each tribe has founded, oldest first.
 * @property {{ ideas: number, science: number, steel: number, crystals: number, energy: number, wonders: object[] }} tech Age technology stocks and raised wonders.
 * @property {object[]} structures
 * @property {object[]} squads
 * @property {object[]} disasters
 * @property {object[]} roads
 * @property {object[]} bridges
 * @property {object[]} grownBuildings
 * @property {number} growthTimer
 * @property {number} growthRng
 * @property {number} nextStructureId
 * @property {boolean[]} skyIslesOpen
 * @property {number[]} skyIsleBlend
 * @property {object[]} vessels
 * @property {object[]} tradeRoutes
 * @property {number} nextVesselId
 * @property {number} tradeRng
 * @property {number} sailTimer
 * @property {number} skyVisitWave Last sky-visit wave already offered.
 * @property {number} coloniesFounded
 * @property {number} tradeVoyages
 * @property {object[]} tasks God tasks, oldest first. Finished tasks stay until trimmed.
 * @property {number} nextTaskId Next id for a task, canal, or mine record.
 * @property {object[]} canals Dug river channels.
 * @property {object[]} mines Mine records opened by the Mine Mountain task.
 * @property {object[]} plantedForests Groves planted by the Plant Forest task.
 * @property {object[]} clearedLand Circles cleared by the Clear Land task.
 * @property {object[]} wells Wells dug by the Dig Well task.
 * @property {object[]} farms Fields laid by the Build Farm task.
 * @property {object[]} docks Docks raised by the Build Dock task.
 * @property {object[]} temples Temples raised by the Build Temple task.
 * @property {object[]} walls Walls raised by the Build Wall task.
 * @property {object[]} terrainEdits God-shaped terrain edits applied to terrain height on top of the seed, oldest first. Painted surfaces use `kind: 'paint'`.
 * @property {{ kind: string, time: number }} weather Active weather kind and seconds left.
 * @property {object[]} wildlife Animals and swarms roaming the main isle.
 * @property {number} nextWildlifeId Next id for a wildlife record.
 * @property {number} wildlifeRng Saved wildlife generator integer.
 */

/**
 * Boot values copied from the prototype's module variables.
 * @param {number} [seed]
 * @returns {SimState}
 */
export function createInitialState(seed = CITIZEN_SEED) {
  const layout = createLayout();
  /** @type {SimState} */
  const state = {
    seed,
    worldSeed: WORLD_SEED,
    phase: 'intro',
    elapsed: 0,
    eraIndex: INITIAL_ERA_INDEX,
    progress: INITIAL_PROGRESS,
    faith: INITIAL_FAITH,
    food: INITIAL_FOOD,
    carried: INITIAL_CARRIED,
    tod: INITIAL_TOD,
    day: INITIAL_DAY,
    skyOpen: false,
    eraMilestones: [false, false, false],
    cooldowns: Object.fromEntries(POWER_LIST.map((name) => [name, 0])),
    speed: INITIAL_SPEED,
    brush: INITIAL_BRUSH,
    mode: 'god',
    armedPower: null,
    meteorCasts: 0,
    meteorImpacts: 0,
    rainTime: 0,
    starveTimer: 0,
    skyBlend: 0,
    spawnTimer: 4.5,
    nextCitizenId: 1,
    citizenRng: seed | 0,
    selectedId: 0,
    possessedId: 0,
    institutions: [],
    tech: createTechnologyState(),
    citizens: [],
    blooms: layout.blooms.map((b) => ({ id: b.id, x: b.x, z: b.z, y: b.y, active: true, timer: 0 })),
    pendingMeteors: [],
    history: [],
    nextHistorySeq: 1,
    skyVisitWave: 0,
    tasks: [],
    nextTaskId: 1,
    canals: [],
    mines: [],
    plantedForests: [],
    clearedLand: [],
    wells: [],
    farms: [],
    docks: [],
    temples: [],
    walls: [],
    terrainEdits: [],
    weather: { kind: '', time: 0 },
    wildlife: [],
    nextWildlifeId: 1,
    wildlifeRng: (seed + 7919) | 0,
  };
  const rng = createRng(seed);
  spawnPopulation(state, rng, 18);
  state.citizenRng = rng.s;
  attachSocieties(state, seed);
  attachSettlement(state, seed);
  attachTrade(state, seed);
  if (!state.nextVesselId) state.nextVesselId = 1;
  return state;
}

/**
 * Deep copy through JSON. Throws if the value is not JSON data.
 * @param {SimState} state
 * @returns {SimState}
 */
export function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}
