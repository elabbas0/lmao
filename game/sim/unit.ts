import type { ChampionDef } from '../champions/types';
import { MAX_LEVEL, xpToNext, INVENTORY_SLOTS } from '../config';
import { effectsOf, ITEMS, type ItemEffect } from '../items';
import type { Team } from '../map';
import type { Vec } from '../math';
import type { CastSlot, UnitKind } from '../protocol';
import { addStats, NO_STATS, type Stats } from '../stats';

export type Order =
  | { type: 'idle' } | { type: 'hold' }
  | { type: 'move'; x: number; y: number }
  | { type: 'attack'; target: Unit }
  | { type: 'attackMove'; x: number; y: number }
  | { type: 'cast'; slot: CastSlot; x: number; y: number; target?: Unit };

export interface BuffSpec {
  /** Re-applying a buff with the same id refreshes it instead of stacking. */
  id: string;
  duration: number;
  stats?: Partial<Stats>;
  /** Fraction of move speed removed. Only the strongest slow counts. */
  slow?: number;
  stun?: boolean; root?: boolean; silence?: boolean;
  /** Absorbs this much damage before health is touched. */
  shield?: number;
  /** Show a status effect on the unit's model. */
  mark?: 'burning' | 'marked' | 'hasted';
  stacks?: number;
  every?: number;
  onTick?: () => void;
  /** `broken` is true when a shield was used up rather than timing out. */
  onEnd?: (broken: boolean) => void;
}
export interface Buff extends BuffSpec { until: number; nextTick: number; source: Unit }

interface Dash { x: number; y: number; speed: number; onStep?: () => boolean | void; onEnd?: () => void }

let nextId = 1;
/** Ids are unique per process, which is more than a match needs. */
export const newId = () => nextId++;

export class Unit {
  readonly id = newId();
  x = 0; y = 0; facing = 0;
  hp = 1; mana = 0; level = 1;
  stats: Stats = { ...NO_STATS };
  buffs: Buff[] = [];
  dead = false;
  /** Structures ignore damage until the one in front of them has fallen. */
  guardedBy: Unit | null = null;

  // --- movement
  path: Vec[] = [];
  dash: Dash | null = null;
  speed = 0;
  /** Bumped whenever clients need to hear about this unit's movement again. */
  moveRev = 1;
  repathAt = 0;

  // --- acting
  order: Order = { type: 'idle' };
  windup: { target: Unit; fireAt: number; crit: boolean } | null = null;
  casting: { fireAt: number; fire: () => void } | null = null;
  nextAttackAt = 0;
  thinkAt = 0;
  /** Unit chosen automatically (attack-move, minions, towers) rather than clicked. */
  autoTarget: Unit | null = null;

  // --- memory used for aggro, assists and out-of-combat checks
  lastHurtAt = -99;
  lastHitChampion: { victim: Unit; at: number } | null = null;
  hurtBy = new Map<Unit, number>();

  constructor(
    readonly kind: UnitKind, readonly team: Team, readonly model: string, readonly name: string,
    readonly radius: number, public base: Stats, readonly sight = 1100,
  ) {}

  /** Recompute totals from base values, level, items and buffs. */
  refreshStats() {
    const before = this.stats.maxHp;
    const total: Stats = { ...this.base };
    this.addGrowth(total);
    for (const b of this.buffs) if (b.stats) addStats(total, b.stats);
    total.power *= 1 + total.powerAmp;
    this.stats = total;
    // Gaining maximum health also grants that health; losing it only trims the excess.
    if (total.maxHp > before) this.hp += total.maxHp - before;
    this.hp = Math.min(this.hp, total.maxHp);
    this.mana = Math.min(this.mana, total.maxMana);
    this.refreshSpeed();
  }
  protected addGrowth(_total: Stats) {}

  refreshSpeed() {
    let slow = 0;
    for (const b of this.buffs) slow = Math.max(slow, b.slow ?? 0);
    const speed = Math.max(80, this.stats.moveSpeed * (1 + this.stats.bonusMoveSpeed) * (1 - slow));
    if (Math.abs(speed - this.speed) < 0.5) return;
    this.speed = speed;
    if (this.path.length) this.moveRev++;
  }

  has(flag: 'stun' | 'root' | 'silence') { return this.buffs.some((b) => b[flag]); }
  buff(id: string) { return this.buffs.find((b) => b.id === id); }
  get shield() { let s = 0; for (const b of this.buffs) s += b.shield ?? 0; return s; }
  get attacksPerSecond() { return Math.min(2.5, this.stats.attackSpeed * (1 + this.stats.bonusAttackSpeed)); }
  get isStructure() { return this.kind === 'tower' || this.kind === 'beacon'; }
  get invulnerable() { return !!this.guardedBy && !this.guardedBy.dead; }

  setPath(path: Vec[]) { this.path = path; this.moveRev++; }
  stop() { if (this.path.length) this.setPath([]); }
}

export class Champion extends Unit {
  xp = 0; gold = 0; points = 1;
  ranks = [0, 0, 0, 0];
  readyAt = [0, 0, 0, 0, 0, 0];
  cooldowns = [0, 0, 0, 0, 0, 0];
  items: (string | null)[] = Array(INVENTORY_SLOTS).fill(null);
  /** Special effects granted by carried items; kept in step by `refreshStats`. */
  effects!: ItemEffect[];
  kills = 0; deaths = 0; assists = 0; lastHits = 0; streak = 0;
  respawnAt = 0; recallEnd = 0;
  /** Scratch space for passives: counters, timers and the like. */
  memo: Record<string, number> = {};
  bot: boolean;

  constructor(readonly def: ChampionDef, team: Team, name: string, readonly slot: number, bot: boolean) {
    super('champion', team, def.id, name, 65, { ...NO_STATS, ...def.stats }, 1200);
    this.bot = bot;
    this.refreshStats();
    this.hp = this.stats.maxHp;
    this.mana = this.stats.maxMana;
  }

  protected override addGrowth(total: Stats) {
    addStats(total, this.def.growth, this.level - 1);
    // The base class constructor may run before our fields exist.
    for (const id of this.items ?? []) if (id) addStats(total, ITEMS[id].stats);
    this.effects = effectsOf(this.items ?? []);
  }

  /** Returns how many levels were gained. */
  gainXp(amount: number) {
    let gained = 0;
    if (this.level >= MAX_LEVEL) return 0;
    this.xp += amount;
    while (this.level < MAX_LEVEL && this.xp >= xpToNext(this.level)) {
      this.xp -= xpToNext(this.level);
      this.level++; this.points++; gained++;
    }
    if (this.level === MAX_LEVEL) this.xp = 0;
    if (gained) this.refreshStats();
    return gained;
  }

  /** Ultimates open at levels 6, 11 and 16; other abilities can never outpace half your level. */
  canLevel(slot: number) {
    if (this.points < 1) return false;
    const rank = this.ranks[slot];
    return slot === 3 ? rank < 3 && this.level >= 6 + rank * 5 : rank < 5 && this.level >= rank * 2 + 1;
  }
}
