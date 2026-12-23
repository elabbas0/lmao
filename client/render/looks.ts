import type { ModelName } from './assets';

/**
 * How each character moves and what it holds. Clip names come from `scripts/art/clips.ts`.
 * `hit` is the moment in a clip (seconds) when the blow lands; it is lined up with the simulation.
 */
export interface Move { clip: string; hit: number; from?: number; /** Speed after the hit. */ after?: number }
export interface Held {
  model: ModelName; hand: 'r' | 'l';
  /** Where the hand grips, as a share of the length from the middle: -0.5 is the bottom. */
  grip: number;
  size?: number; twist?: number;
  /** Point forwards like a gun instead of upwards like a sword. */
  aim?: boolean; flip?: boolean; dye?: number; glow?: number;
}
export interface Look {
  model: ModelName; scale?: number;
  held?: Held[];
  idle: string; ready?: string; run: string;
  /** Metres covered per second by the run clip at normal speed. */
  stride: number;
  attacks: Move[];
  casts?: [Move, Move, Move, Move];
  dash?: string;
  rim: number; metal?: number;
  /** Height of the health bar, in metres. */
  bar: number;
}

const SLASH_A: Move = { clip: 'slashA', hit: 0.2, after: 0.8 }, SLASH_B: Move = { clip: 'slashB', hit: 0.24, after: 0.8 }, CHOP: Move = { clip: 'chop', hit: 0.45 }, SLAM: Move = { clip: 'slam', hit: 0.55, from: 0.15 };
const SHOOT: Move = { clip: 'shoot', hit: 0.12 }, CAST: Move = { clip: 'cast', hit: 0.15, after: 0.7 }, THROW: Move = { clip: 'throw', hit: 0.55, from: 0.2 }, PUNCH: Move = { clip: 'punch', hit: 0.35 };

export const CHAMPION_LOOKS: Record<string, Look> = {
  odrun: {
    model: 'odrun', scale: 1.16, held: [{ model: 'hammer', hand: 'r', grip: -0.24 }], idle: 'idle', ready: 'guard', run: 'run', stride: 3.4, metal: 0.45,
    attacks: [CHOP, SLASH_B], casts: [SLAM, { clip: 'block', hit: 0.25 }, { clip: 'charge', hit: 0.2 }, SLAM], dash: 'charge', rim: 0x8fc4ff, bar: 3.05,
  },
  sefa: {
    model: 'sefa', scale: 1.13, held: [{ model: 'wand', hand: 'r', grip: -0.08, size: 1.45, flip: true, dye: 0xb48cff, glow: 0.3 }], idle: 'idle', ready: 'idle', run: 'run', stride: 3.4,
    attacks: [CAST], casts: [THROW, { clip: 'cast', hit: 0.15, after: 0.6 }, { clip: 'cast', hit: 0.1 }, { clip: 'channel', hit: 0.35 }], rim: 0xc9a6ff, bar: 2.95,
  },
  wick: {
    model: 'wick', scale: 1.13, held: [{ model: 'crossbow', hand: 'r', grip: -0.02, aim: true, size: 1 }], idle: 'idle', ready: 'aimIdle', run: 'run', stride: 3.5,
    attacks: [SHOOT], casts: [SHOOT, THROW, { clip: 'roll', hit: 0.1 }, SHOOT], dash: 'roll', rim: 0xffd08a, bar: 2.75,
  },
  nerrin: {
    model: 'nerrin', scale: 1.16, held: [{ model: 'blade', hand: 'r', grip: -0.36, glow: 0.5 }], idle: 'idle', ready: 'guard', run: 'sprint', stride: 4.6, metal: 0.5,
    attacks: [SLASH_A, SLASH_B], casts: [{ clip: 'lunge', hit: 0.3, from: 0.3 }, { clip: 'slashC', hit: 0.5, from: 0.2 }, THROW, { clip: 'hook', hit: 0.2, after: 0.6 }], dash: 'lunge', rim: 0xb77aff, bar: 2.8,
  },
  iola: {
    model: 'iola', scale: 1.13, held: [{ model: 'staff', hand: 'r', grip: 0.02, size: 1.9 }], idle: 'idle', ready: 'idle', run: 'run', stride: 3.3,
    attacks: [CAST], casts: [{ clip: 'channel', hit: 0.3 }, CAST, { clip: 'cast', hit: 0.1 }, SLAM], rim: 0xd9ff9e, bar: 2.7,
  },
};

export const UNIT_LOOKS: Record<string, Look> = {
  melee: { model: 'melee', held: [{ model: 'shortsword', hand: 'r', grip: -0.36, size: 0.95 }], idle: 'guard', run: 'run', stride: 2.2, attacks: [SLASH_A, CHOP], rim: 0xffffff, bar: 1.6 },
  caster: { model: 'caster', held: [{ model: 'wand', hand: 'r', grip: -0.05, size: 1.15, flip: true }], idle: 'idle', run: 'run', stride: 2, attacks: [CAST], rim: 0xffffff, bar: 1.6 },
  golem: { model: 'golem', scale: 1.05, idle: 'idle', run: 'walk', stride: 2, attacks: [PUNCH, SLAM], rim: 0x7fc8ff, bar: 2.9 },
  ogre: { model: 'ogre', scale: 1.05, held: [{ model: 'axe', hand: 'r', grip: -0.3, size: 3 }], idle: 'idle', run: 'walk', stride: 2.6, attacks: [SLAM, CHOP], rim: 0xff9a50, bar: 5 },
};

export const TEAM_COLOR = [0x3f9dff, 0xff4b3a, 0xd9b25a];
export const TEAM_LIGHT = [0x8fd0ff, 0xff9a80, 0xffe2a0];
/** Health bar heights for things without a skeleton. */
export const BAR_HEIGHT: Record<string, number> = { siege: 2, tower: 6.3, beacon: 6.6 };
