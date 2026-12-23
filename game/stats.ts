/** Every number a unit can have. Items, levels and buffs all add into this shape. */
export interface Stats {
  maxHp: number; maxMana: number; hpRegen: number; manaRegen: number;
  attack: number; power: number; armor: number; ward: number;
  /** Attacks per second before bonuses. */
  attackSpeed: number;
  /** Fractional bonus: 0.3 means +30%. */
  bonusAttackSpeed: number;
  moveSpeed: number; bonusMoveSpeed: number;
  range: number;
  /** Fractions from 0 to 1. */
  crit: number; lifesteal: number;
  /** 100 haste means abilities recharge twice as fast. */
  haste: number;
  /** Flat armor ignored by this unit's physical damage. */
  pierce: number;
  /** Flat ward ignored by this unit's magic damage. */
  sunder: number;
  /** Fractions: extra critical damage, a multiplier on total power, and extra healing received. */
  critDamage: number; powerAmp: number; vitality: number;
}

export const NO_STATS: Stats = {
  maxHp: 0, maxMana: 0, hpRegen: 0, manaRegen: 0, attack: 0, power: 0, armor: 0, ward: 0, attackSpeed: 0,
  bonusAttackSpeed: 0, moveSpeed: 0, bonusMoveSpeed: 0, range: 0, crit: 0, lifesteal: 0, haste: 0, pierce: 0,
  sunder: 0, critDamage: 0, powerAmp: 0, vitality: 0,
};

export function addStats(into: Stats, extra: Partial<Stats>, times = 1) {
  for (const key in extra) into[key as keyof Stats] += extra[key as keyof Stats]! * times;
}

export const STAT_LABELS: Record<keyof Stats, string> = {
  maxHp: 'health', maxMana: 'mana', hpRegen: 'health per second', manaRegen: 'mana per second',
  attack: 'attack', power: 'power', armor: 'armor', ward: 'ward', attackSpeed: 'attacks per second',
  bonusAttackSpeed: 'attack speed', moveSpeed: 'move speed', bonusMoveSpeed: 'move speed', range: 'range',
  crit: 'critical chance', lifesteal: 'lifesteal', haste: 'ability haste', pierce: 'armor pierce',
  sunder: 'ward pierce', critDamage: 'critical damage', powerAmp: 'total power', vitality: 'healing received',
};
const PERCENT = new Set<keyof Stats>(['bonusAttackSpeed', 'bonusMoveSpeed', 'crit', 'lifesteal', 'critDamage', 'powerAmp', 'vitality']);

export const describeStats = (stats: Partial<Stats>) =>
  (Object.keys(stats) as (keyof Stats)[]).map((k) =>
    `+${PERCENT.has(k) ? Math.round(stats[k]! * 100) + '%' : stats[k]} ${STAT_LABELS[k]}`);
