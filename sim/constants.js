/** Fixed simulation step. The live frame loop does not drain this yet. */
export const FIXED_DT = 1 / 60;

/** One in-game day, in seconds of simulation time. Prototype observation. */
export const DAY_LENGTH = 170;

/** Spirit blooms one possessed citizen can hold. Prototype observation. */
export const CARRY_MAX = 12;

/** `createWorld` generator seed. Prototype observation. */
export const WORLD_SEED = 90210;

/** Citizen generator seed passed from the page. Prototype observation. */
export const CITIZEN_SEED = 7;

/** Sky-isle grove generators use `SKY_GROVE_SEED_BASE + isleIndex * SKY_GROVE_SEED_STRIDE`. */
export const SKY_GROVE_SEED_BASE = 1337;

/** @type {number} */
export const SKY_GROVE_SEED_STRIDE = 97;

/** Four sky isles. Travel `isle` is `-1` (main isle) or `0 .. SKY_ISLE_COUNT - 1`. */
export const SKY_ISLE_COUNT = 4;

export const INITIAL_ERA_INDEX = 0;
export const INITIAL_PROGRESS = 0.08;
export const INITIAL_FAITH = 54;
export const INITIAL_FOOD = 68;
export const INITIAL_CARRIED = 0;
export const INITIAL_TOD = 0.405;
export const INITIAL_DAY = 1;

/**
 * Eleven named ages. `need` is the progress fill copied from the prototype.
 * @type {ReadonlyArray<{ name: string, sub: string, need: number }>}
 */
export const ERAS = [
  { name: 'Stone', sub: 'Fire, shelter & foraging', need: 5.2 },
  { name: 'Neolithic', sub: 'Farming & the first village', need: 6.4 },
  { name: 'Bronze', sub: 'Metalwork & the sky opens', need: 7.8 },
  { name: 'Iron', sub: 'Roads, coin & larger armies', need: 9.2 },
  { name: 'Classical', sub: 'Philosophy & great wonders', need: 10.6 },
  { name: 'Medieval', sub: 'Castles & cathedral spires', need: 12.0 },
  { name: 'Renaissance', sub: 'Science & navigation', need: 13.6 },
  { name: 'Industrial', sub: 'Steam, steel & smokestacks', need: 15.4 },
  { name: 'Sky Mastery', sub: 'Lift crystals & sky galleons', need: 17.4 },
  { name: 'Modern', sub: 'Electricity & flight', need: 19.6 },
  { name: 'Future', sub: 'Arcologies & living stars', need: 24.0 },
];

/** @type {readonly ['bless', 'harvest', 'meteor', 'rain']} */
export const POWER_LIST = ['bless', 'harvest', 'meteor', 'rain'];

/**
 * Cooldowns and copy for the four god powers. Prototype observation.
 * @type {Readonly<Record<'bless'|'harvest'|'meteor'|'rain', { label: string, cd: number, hint: string }>>}
 */
export const POWERS = {
  bless: { label: 'Bless', cd: 4.2, hint: 'Blessing armed — tap the world to lift spirits, faith and progress' },
  harvest: { label: 'Harvest', cd: 5.5, hint: 'Harvest armed — tap the fields to fill the granaries' },
  meteor: { label: 'Meteor', cd: 7.0, hint: 'Meteor armed — tap the world to call down a star' },
  rain: { label: 'Rain', cd: 9.0, hint: 'Rain armed — tap the world to send gentle rain' },
};
