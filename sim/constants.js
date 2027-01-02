/**
 * Prototype constants and the age and power tables.
 * The numbers live in `data/` and load with a JSON module import, so the
 * browser and Node read the same files with no build. `FIXED_DT` stays the
 * exact `1/60` fraction named in the architecture audit.
 */
import ages from '../data/ages.json' with { type: 'json' };
import constants from '../data/constants.json' with { type: 'json' };
import eras from '../data/eras.json' with { type: 'json' };
import powers from '../data/powers.json' with { type: 'json' };
import tasks from '../data/tasks.json' with { type: 'json' };

/** Fixed simulation step. The live frame loop drains this from an accumulator. */
export const FIXED_DT = 1 / 60;

/** One in-game day, in seconds of simulation time. Prototype observation. */
export const DAY_LENGTH = constants.dayLength;

/** Spirit blooms one possessed citizen can hold. Prototype observation. */
export const CARRY_MAX = constants.carryMax;

/** `createWorld` generator seed. Prototype observation. */
export const WORLD_SEED = constants.worldSeed;

/** Citizen generator seed passed from the page. Prototype observation. */
export const CITIZEN_SEED = constants.citizenSeed;

/** Sky-isle grove generators use `SKY_GROVE_SEED_BASE + isleIndex * SKY_GROVE_SEED_STRIDE`. */
export const SKY_GROVE_SEED_BASE = constants.skyGroveSeedBase;

/** @type {number} */
export const SKY_GROVE_SEED_STRIDE = constants.skyGroveSeedStride;

/** Four sky isles. Travel `isle` is `-1` (main isle) or `0 .. SKY_ISLE_COUNT - 1`. */
export const SKY_ISLE_COUNT = constants.skyIsleCount;

export const INITIAL_ERA_INDEX = constants.initialEraIndex;
export const INITIAL_PROGRESS = constants.initialProgress;
export const INITIAL_FAITH = constants.initialFaith;
export const INITIAL_FOOD = constants.initialFood;
export const INITIAL_CARRIED = constants.initialCarried;
export const INITIAL_TOD = constants.initialTod;
export const INITIAL_DAY = constants.initialDay;

/** Host speed at boot. `0` pauses. The page runs this many `1/60` steps per frame. */
export const INITIAL_SPEED = constants.initialSpeed;

/** Brush at boot. `M` is scale 1, so baseline radii stay the prototype's. */
export const INITIAL_BRUSH = constants.initialBrush;

/**
 * Allowed host multipliers. `0` is pause. `5` is the ceiling.
 * @type {readonly number[]}
 */
export const SPEED_LIST = constants.speeds;

/**
 * Eleven named ages. `need` is the progress fill copied from the prototype.
 * @type {ReadonlyArray<{ name: string, sub: string, need: number }>}
 */
export const ERAS = eras;

/**
 * Hands-off age pace and the faith, sky, and food modifiers that speed or slow it.
 * `targetSecondsPerAge` is one in-game day (`DAY_LENGTH`). Faith coefficients
 * and the sky and food multipliers are the prototype observations; the clock
 * now scales them so a quiet world fills each age's `need` in about one day.
 * @type {Readonly<{
 *   targetSecondsPerAge: number,
 *   faithBase: number,
 *   faithGain: number,
 *   referenceFaith: number,
 *   skyOpenMultiplier: number,
 *   foodLow: number,
 *   foodLowMultiplier: number
 * }>}
 */
export const AGE_PACE = ages;

/** Every god power, baseline first. */
export const POWER_LIST = powers.order;

/** Bless, Harvest, Meteor, Rain. Their cooldowns are prototype observations. */
export const BASELINE_POWER_LIST = powers.baseline;

/**
 * @type {ReadonlyArray<{ id: string, label: string, powers: string[] }>}
 */
export const POWER_CATEGORIES = powers.categories;

/**
 * Brush sizes. `scale.M` is 1. Area radii clamp to `radiusMin`..`radiusMax`.
 * @type {{ order: string[], scale: Record<string, number>, radiusMin: number, radiusMax: number }}
 */
export const BRUSH = powers.brush;

/** @type {readonly string[]} */
export const BRUSH_LIST = powers.brush.order;

/**
 * Cooldowns, faith costs, radii, and copy. Baseline `cd` and `faithCost: 0` are prototype observations.
 * @type {Readonly<Record<string, {
 *   label: string,
 *   cd: number,
 *   faithCost: number,
 *   radius: number,
 *   area: boolean,
 *   hint: string,
 *   smiteRadius?: number,
 *   mood?: number,
 *   faithGain?: number,
 *   faithDrain?: number,
 *   progress?: number,
 *   push?: number,
 *   pull?: number,
 *   pullMax?: number,
 *   phase?: number,
 *   spawnCitizens?: number,
 *   spawnBlooms?: number,
 *   bloomCap?: number,
 *   bolts?: number,
 *   stock?: Record<string, number>,
 *   morale?: number,
 *   repair?: number
 * }>>}
 */
export const POWERS = powers.powers;

/**
 * God task powers. Rates, costs, quotas, and clearances are `[OWNER DECISION]`
 * placeholders in `data/tasks.json`.
 * @type {Readonly<{
 *   order: string[],
 *   maxActive: number,
 *   maxFinished: number,
 *   maxTerrainEdits: number,
 *   workerReach: number,
 *   gatherVariance: number,
 *   tasks: Record<string, {
 *     label: string,
 *     goal: string,
 *     category: string,
 *     hint: string,
 *     startLine: string,
 *     gatherLine: string,
 *     readyLine: string,
 *     doneLine: string,
 *     going: string,
 *     at: string,
 *     siteRadius: number,
 *     workers: number,
 *     workRate: number,
 *     work: number,
 *     yieldPerWork?: number,
 *     cost: Record<string, number>,
 *     gatherRate: number,
 *     length?: number,
 *     halfWidth?: number,
 *     rimMargin?: number,
 *     riverClearance?: number,
 *     buildingClearance?: number,
 *     canalGap?: number,
 *     taskClearance?: number,
 *     foodPerSecond?: number,
 *     padSearchRings?: number,
 *     padSearchStep?: number,
 *     pitClearance?: number,
 *     editRadius?: number,
 *     editInner?: number,
 *     raiseBy?: number,
 *     lowerBy?: number,
 *     floorHeight?: number,
 *     flattenBlend?: number,
 *     siteClearance?: number,
 *     treeClearance?: number,
 *     roadClearance?: number,
 *     editGap?: number,
 *     rimMargin?: number,
 *     blockedText?: string
 *   }>
 * }>}
 */
export const TASK_RULES = tasks;

/** Known god task kinds, in display order. */
export const TASK_LIST = tasks.order;
