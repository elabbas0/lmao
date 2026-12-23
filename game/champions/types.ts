import type { Sim } from '../sim/sim';
import type { Champion, Unit } from '../sim/unit';
import type { Stats } from '../stats';

/**
 * How to add a champion:
 *   1. Copy an existing file in this folder and change what you like.
 *   2. Add it to the list in `index.ts`.
 *   3. Rig a model (`scripts/art/cast.ts`), then describe how it moves in `client/render/looks.ts`.
 *   4. Give its abilities icons in `scripts/art/icons.ts`.
 * Tooltips, range indicators, bots, networking and the shop all work from the definition itself.
 */
export interface ChampionDef {
  id: string;
  name: string;
  title: string;
  role: 'Vanguard' | 'Mage' | 'Marksman' | 'Assassin' | 'Support';
  blurb: string;
  difficulty: 1 | 2 | 3;
  color: number;
  stats: Partial<Stats>;
  /** Added once per level after the first. */
  growth: Partial<Stats>;
  passive: PassiveDef;
  /** Q, W, E, R */
  abilities: [AbilityDef, AbilityDef, AbilityDef, AbilityDef];
  /** Items bots buy, in order. Also shown to players as the recommended build. */
  build: string[];
  /** Order in which bots put points into abilities. */
  maxOrder: [number, number, number];
}

export interface AbilityDef {
  name: string;
  /** `{key}` is replaced by that entry of `values` at the current rank. */
  description: string;
  values: Record<string, number[]>;
  /**
   * direction: fires along a line from the caster.  point: lands on a spot, clamped to range.
   * unit: needs a unit in range, walking up if necessary.  self: no aiming.
   */
  targeting: 'direction' | 'point' | 'unit' | 'self';
  affects?: 'enemy' | 'ally';
  range: number;
  /** Radius of the circle, or half-width of the line, shown while aiming. */
  size?: number;
  cooldown: number[];
  cost: number[];
  /** Seconds the caster stands still before the ability goes off. */
  windup: number;
  /** Lets the ability be cast mid-stride without stopping. */
  instant?: boolean;
  /** Tells bots what the ability is for. */
  ai: 'damage' | 'engage' | 'burst' | 'heal' | 'shield' | 'escape';
  cast(c: CastContext): void;
}

export interface CastContext {
  sim: Sim;
  caster: Champion;
  /** Aim point, already clamped to range for `point` abilities. */
  x: number; y: number;
  /** Unit vector from the caster to the aim point. */
  dx: number; dy: number;
  /** Set for `unit` abilities. */
  target: Unit;
  /** Number from `values` at the current rank. */
  value(key: string): number;
}

export interface PassiveDef {
  name: string;
  description: string;
  /** Runs four times a second while alive. */
  onTick?(sim: Sim, self: Champion): void;
  /** After a basic attack lands. */
  onAttack?(sim: Sim, self: Champion, target: Unit): void;
  /** After an ability deals damage. */
  onAbilityDamage?(sim: Sim, self: Champion, target: Unit): void;
  onCast?(sim: Sim, self: Champion): void;
}
