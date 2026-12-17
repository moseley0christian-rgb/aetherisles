/**
 * Prototype constants and the age and power tables.
 * The numbers live in `data/` and load with a JSON module import, so the
 * browser and Node read the same files with no build. `FIXED_DT` stays the
 * exact `1/60` fraction named in the architecture audit.
 */
import constants from '../data/constants.json' with { type: 'json' };
import eras from '../data/eras.json' with { type: 'json' };
import powers from '../data/powers.json' with { type: 'json' };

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

/**
 * Eleven named ages. `need` is the progress fill copied from the prototype.
 * @type {ReadonlyArray<{ name: string, sub: string, need: number }>}
 */
export const ERAS = eras;

/** @type {readonly ['bless', 'harvest', 'meteor', 'rain']} */
export const POWER_LIST = powers.order;

/**
 * Cooldowns and copy for the four god powers. Prototype observation.
 * @type {Readonly<Record<'bless'|'harvest'|'meteor'|'rain', { label: string, cd: number, hint: string }>>}
 */
export const POWERS = powers.powers;
