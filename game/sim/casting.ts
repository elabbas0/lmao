import type { AbilityDef, CastContext } from '../champions/types';
import { TECHNIQUES } from '../champions/techniques';
import { clamp, direction, dist, towards } from '../math';
import type { AbilitySlot, CastSlot } from '../protocol';
import type { Sim } from './sim';
import { Champion, type Unit } from './unit';

export const abilityAt = (c: Champion, slot: CastSlot): AbilityDef => [...c.def.abilities, ...TECHNIQUES][slot];
/** Shared techniques have a single rank and never need points. */
export const rankAt = (c: Champion, slot: CastSlot) => (slot < 4 ? c.ranks[slot] : 1);
export const abilityRange = (c: Champion, slot: CastSlot) => abilityAt(c, slot).range;
const atRank = (values: number[], rank: number) => values[clamp(rank, 1, values.length) - 1];

/** A player or bot pressed the button. Walks into range first when the ability needs a unit. */
export function requestCast(sim: Sim, c: Champion, slot: CastSlot, x: number, y: number, target?: Unit) {
  if (!canCast(sim, c, slot)) return false;
  const def = abilityAt(c, slot);
  if (def.targeting === 'unit') {
    if (def.affects === 'ally') { if (!(target instanceof Champion) || target.team !== c.team || target.dead) target = c; }
    else if (!target || !sim.canTarget(c, target) || target.isStructure) return false;
    if (dist(c, target) > def.range + target.radius) {
      c.order = { type: 'cast', slot, x: target.x, y: target.y, target };
      c.repathAt = 0; c.windup = null;
      sim.cancelRecall(c);
      return true;
    }
  }
  return tryCast(sim, c, slot, x, y, target);
}

export function canCast(sim: Sim, c: Champion, slot: CastSlot) {
  const rank = rankAt(c, slot);
  return !c.dead && rank > 0 && sim.now >= c.readyAt[slot] && c.mana >= atRank(abilityAt(c, slot).cost, rank)
    && !c.casting && !c.dash && !c.has('stun') && !c.has('silence');
}

export function tryCast(sim: Sim, c: Champion, slot: CastSlot, x: number, y: number, target?: Unit) {
  if (!canCast(sim, c, slot)) return false;
  const def = abilityAt(c, slot), rank = rankAt(c, slot);
  if (target) { x = target.x; y = target.y; }
  const dir = direction(c, { x, y });
  if (def.targeting === 'point' && dist(c, { x, y }) > def.range) ({ x, y } = towards(c, { x, y }, def.range));

  c.mana -= atRank(def.cost, rank);
  const cooldown = atRank(def.cooldown, rank) * (slot < 4 ? 100 / (100 + c.stats.haste) : 1);
  c.cooldowns[slot] = cooldown;
  c.readyAt[slot] = sim.now + cooldown;
  sim.cancelRecall(c);

  const context: CastContext = {
    sim, caster: c, x, y, dx: dir.x, dy: dir.y, target: target!,
    value: (key) => atRank(def.values[key], rank),
  };
  const fire = () => {
    if (target?.dead) return;
    def.cast(context);
    c.def.passive.onCast?.(sim, c);
    for (const e of c.effects) e.onCast?.(sim, c);
  };
  if (def.targeting !== 'self') c.facing = Math.atan2(dir.y, dir.x);
  sim.emit({ k: 'cast', id: c.id, slot, windup: def.windup, dx: dir.x, dy: dir.y }, { at: { x: c.x, y: c.y } });
  if (def.instant) { fire(); return true; }
  c.windup = null;
  c.stop();
  if (c.order.type === 'cast') c.order = { type: 'idle' };
  c.casting = { fireAt: sim.now + def.windup, fire };
  return true;
}

export function levelAbility(c: Champion, slot: AbilitySlot) {
  if (!c.canLevel(slot)) return;
  c.ranks[slot]++;
  c.points--;
}

/** Give back part of a cooldown, e.g. when a kill refunds an ability. */
export function refund(sim: Sim, c: Champion, slot: AbilitySlot, share: number) {
  const left = c.readyAt[slot] - sim.now;
  if (left > 0) c.readyAt[slot] = sim.now + left * (1 - share);
}

const passiveClock = new WeakMap<Sim, number>();
/** Passives that watch the world run four times a second. */
export function updateAbilities(sim: Sim) {
  if (sim.now < (passiveClock.get(sim) ?? 0)) return;
  passiveClock.set(sim, sim.now + 0.25);
  for (const c of sim.champions) if (!c.dead) {
    c.def.passive.onTick?.(sim, c);
    for (const e of c.effects) e.onTick?.(sim, c);
  }
}
