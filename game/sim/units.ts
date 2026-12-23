import type { Team } from '../map';
import { NO_STATS, type Stats } from '../stats';
import { Unit } from './unit';

/** Numbers for everything that is not a champion. */
interface UnitDef { name: string; radius: number; sight: number; gold: number; xp: number; stats: Partial<Stats> }

export const MINIONS = {
  melee: { name: 'Deckhand', radius: 48, sight: 900, gold: 26, xp: 62, stats: { maxHp: 460, attack: 13, attackSpeed: 1.1, moveSpeed: 325, range: 120 } },
  caster: { name: 'Lampbearer', radius: 48, sight: 900, gold: 20, xp: 34, stats: { maxHp: 300, attack: 24, attackSpeed: 0.67, moveSpeed: 325, range: 550 } },
  siege: { name: 'Mortar Cart', radius: 65, sight: 1000, gold: 65, xp: 95, stats: { maxHp: 850, attack: 42, attackSpeed: 0.9, moveSpeed: 325, range: 300, armor: 15 } },
} satisfies Record<string, UnitDef>;
export type MinionType = keyof typeof MINIONS;

export const MONSTERS = {
  mudback: { name: 'Mudback', radius: 80, sight: 500, gold: 75, xp: 150, stats: { maxHp: 1150, attack: 48, attackSpeed: 0.65, moveSpeed: 340, range: 170, armor: 20, ward: 20 } },
  bellwether: { name: 'The Bellwether', radius: 130, sight: 600, gold: 60, xp: 260, stats: { maxHp: 3600, attack: 110, attackSpeed: 0.6, moveSpeed: 330, range: 230, armor: 45, ward: 45 } },
} satisfies Record<string, UnitDef>;
export type MonsterType = keyof typeof MONSTERS;

export const STRUCTURES = {
  tower: { name: 'Watchlight', radius: 95, sight: 1250, gold: 0, xp: 0, stats: { maxHp: 2300, attack: 150, attackSpeed: 0.83, range: 780, armor: 55, ward: 55 } },
  beacon: { name: 'Beacon', radius: 190, sight: 1300, gold: 0, xp: 0, stats: { maxHp: 3200, armor: 40, ward: 40, hpRegen: 5 } },
} satisfies Record<string, UnitDef>;

const build = (kind: Unit['kind'], team: Team, model: string, def: UnitDef) =>
  new Unit(kind, team, model, def.name, def.radius, { ...NO_STATS, ...def.stats }, def.sight);

export const createStructure = (kind: 'tower' | 'beacon', team: Team) => build(kind, team, kind, STRUCTURES[kind]);
export const createMonster = (type: MonsterType) => build('monster', 2, type, MONSTERS[type]);
export function createMinion(type: MinionType, team: Team, strength: number) {
  const unit = build('minion', team, type, MINIONS[type]);
  unit.base.maxHp *= strength;
  unit.base.attack *= strength;
  return unit;
}

export function bounty(unit: Unit): { gold: number; xp: number } {
  const def = { ...MINIONS, ...MONSTERS }[unit.model as MinionType | MonsterType];
  return def ? { gold: def.gold, xp: def.xp } : { gold: 0, xp: 0 };
}
