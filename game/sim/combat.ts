import { mitigation, WAVES } from '../config';
import { dist } from '../math';
import { rewardKill } from './economy';
import type { Sim } from './sim';
import { Champion, type Unit } from './unit';

export type DamageType = 'physical' | 'magic' | 'true';
export interface DamageOptions {
  /** Basic attacks trigger lifesteal and on-hit effects. */
  attack?: boolean;
  crit?: boolean;
  /** Damage that should not trigger passives, to avoid effects feeding themselves. */
  quiet?: boolean;
}

/** The single place where health is lost. Returns damage dealt after mitigation. */
export function dealDamage(sim: Sim, source: Unit, target: Unit, raw: number, type: DamageType, options: DamageOptions = {}) {
  if (target.dead || target.invulnerable || raw <= 0) return 0;
  let amount = raw;
  if (type === 'physical') amount *= mitigation(target.stats.armor - Math.min(source.stats.pierce, Math.max(0, target.stats.armor)));
  if (type === 'magic') amount *= mitigation(target.stats.ward - Math.min(source.stats.sunder, Math.max(0, target.stats.ward)));

  rememberHit(sim, source, target);
  const toHealth = absorbWithShields(sim, target, amount);
  target.hp -= toHealth;
  if (source instanceof Champion || target instanceof Champion)
    sim.emit({ k: 'damage', id: target.id, amount, type, crit: options.crit }, { only: [source, target] });

  if (source instanceof Champion && !source.dead) {
    if (options.attack && source.stats.lifesteal && !target.isStructure) sim.heal(source, source, amount * source.stats.lifesteal);
    if (!options.attack && !options.quiet) {
      source.def.passive.onAbilityDamage?.(sim, source, target);
      for (const e of source.effects) e.onAbilityDamage?.(sim, source, target);
    }
  }
  if (target instanceof Champion && target.hp > 0) for (const e of target.effects) e.onHurt?.(sim, target, source, !!options.attack);
  if (target.hp <= 0 && !target.dead) kill(sim, source, target);
  return amount;
}

/** Called when a basic attack connects. */
export function landAttack(sim: Sim, source: Unit, target: Unit, crit: boolean) {
  if (target.dead) return;
  let damage = source.stats.attack * (crit ? 1.75 + source.stats.critDamage : 1);
  if (source.kind === 'tower' && target instanceof Champion) {
    // Each consecutive shot on a champion hurts more, so diving has a time limit.
    const heat = Math.min(5, (source.buff('heat')?.stacks ?? -1) + 1);
    damage *= 1 + heat * 0.4;
    sim.buff(source, source, { id: 'heat', duration: 4, stacks: heat });
  }
  if (source.kind === 'tower' && target.kind === 'minion') damage = target.stats.maxHp * (target.model === 'melee' ? 0.45 : target.model === 'caster' ? 0.7 : 0.14);
  if (source.kind === 'minion' && target instanceof Champion) damage *= 0.75;
  if (source.kind === 'minion' && target.isStructure) damage *= 0.8 + (sim.now / 60) * WAVES.siegePerMinute;
  sim.damage(source, target, damage, 'physical', { attack: true, crit });
  if (source instanceof Champion && !source.dead) {
    if (!target.isStructure) for (const e of source.effects) e.onAttack?.(sim, source, target, damage);
    source.def.passive.onAttack?.(sim, source, target);
  }
}

function rememberHit(sim: Sim, source: Unit, target: Unit) {
  target.lastHurtAt = sim.now;
  sim.cancelRecall(target);
  target.hurtBy.set(source, sim.now);
  if (source instanceof Champion && target instanceof Champion) {
    source.lastHitChampion = { victim: target, at: sim.now };
    source.lastHurtAt = Math.max(source.lastHurtAt, sim.now - 3); // fighting also delays out-of-combat effects
  }
}

function absorbWithShields(sim: Sim, target: Unit, amount: number) {
  for (const b of [...target.buffs]) {
    if (!b.shield || amount <= 0) continue;
    const absorbed = Math.min(b.shield, amount);
    b.shield -= absorbed;
    amount -= absorbed;
    if (b.shield <= 0) sim.removeBuff(target, b.id, true);
  }
  return amount;
}

function kill(sim: Sim, killer: Unit, victim: Unit) {
  victim.hp = 0;
  victim.dead = true;
  victim.path = []; victim.dash = null; victim.windup = null; victim.casting = null;
  victim.order = { type: 'idle' };
  victim.buffs = [];
  victim.moveRev++;
  sim.emit({ k: 'die', id: victim.id }, { at: { x: victim.x, y: victim.y }, team: victim.team });
  rewardKill(sim, killer, victim);
  if (victim.isStructure) sim.destroyStructure(victim);
}

/** Centre distance at which `unit` can hit `target` with a basic attack. */
export const attackReach = (unit: Unit, target: Unit) => unit.stats.range + target.radius;
export const inAttackRange = (unit: Unit, target: Unit, slack = 0) => dist(unit, target) <= attackReach(unit, target) + slack;
