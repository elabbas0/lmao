import { TICK } from '../config';
import { dist, dist2, towards } from '../math';
import { inAttackRange, attackReach, landAttack } from './combat';
import { abilityRange, tryCast } from './casting';
import type { Sim } from './sim';
import { Champion, type Unit } from './unit';

/** Share of the attack cycle spent winding up before the blow lands. */
const WINDUP_SHARE = 0.22;
const REPATH_INTERVAL = 0.2;
const MISSILE_SPEED: Partial<Record<string, number>> = { tower: 1500, caster: 900, siege: 1100 };

/** Turns a unit's standing order into attacks, casts and paths. */
export function updateActions(sim: Sim, u: Unit) {
  if (u.dash) return;
  if (u.casting) {
    if (sim.now < u.casting.fireAt) return;
    const { fire } = u.casting;
    u.casting = null;
    fire();
    return;
  }
  if (u.has('stun')) return;
  if (u.windup) return continueWindup(sim, u);

  const { order } = u;
  switch (order.type) {
    case 'idle': return engageNearby(sim, u, false);
    case 'hold': return u.stop();
    case 'move':
      if (!u.path.length) u.order = { type: 'idle' };
      return;
    case 'attack':
      if (!sim.canTarget(u, order.target)) { u.order = { type: 'idle' }; u.stop(); return; }
      return attackOrChase(sim, u, order.target);
    case 'attackMove': return engageNearby(sim, u, true);
    case 'cast': return walkIntoCastRange(sim, u as Champion);
  }
}

/** Orders replace whatever the unit was doing; moving also cancels an unfinished attack. */
export function giveMoveOrder(sim: Sim, u: Unit, x: number, y: number, attackOnTheWay = false) {
  const goal = sim.nav.nearestWalkable({ x, y });
  u.order = { type: attackOnTheWay ? 'attackMove' : 'move', ...goal };
  u.autoTarget = null;
  sim.cancelRecall(u);
  if (attackOnTheWay && u.windup) return;
  cancelWindup(u);
  if (!u.dash && !u.casting && canWalk(u)) u.setPath(sim.nav.findPath(u, goal));
}

export function giveAttackOrder(sim: Sim, u: Unit, target: Unit) {
  if (!sim.canTarget(u, target)) return;
  sim.cancelRecall(u);
  if (u.windup && u.windup.target !== target) cancelWindup(u);
  u.order = { type: 'attack', target };
  u.repathAt = 0;
}

export const canWalk = (u: Unit) => u.stats.moveSpeed > 0 && !u.has('root') && !u.has('stun');

function cancelWindup(u: Unit) {
  if (!u.windup) return;
  u.windup = null;
  u.nextAttackAt = 0; // an attack that never landed costs nothing
}

function engageNearby(sim: Sim, u: Unit, advance: boolean) {
  if (u instanceof Champion && u.recallEnd) return;
  const reach = u.stats.range + (advance ? 250 : 60);
  if (!u.autoTarget || !sim.canTarget(u, u.autoTarget) || !inAttackRange(u, u.autoTarget, advance ? 300 : 80)) {
    u.autoTarget = sim.now >= u.thinkAt ? nearestEnemy(sim, u, reach) : null;
    if (u.kind === 'champion' && !u.autoTarget && sim.now >= u.thinkAt) u.thinkAt = sim.now + 0.1;
  }
  if (u.autoTarget) return attackOrChase(sim, u, u.autoTarget);
  if (u.order.type === 'attackMove') {
    if (dist2(u, u.order) < 40 ** 2) { u.order = { type: 'idle' }; u.stop(); }
    else if (!u.path.length && canWalk(u)) u.setPath(sim.nav.findPath(u, u.order));
  }
}

function nearestEnemy(sim: Sim, u: Unit, reach: number) {
  let best: Unit | null = null, bestD = Infinity;
  for (const e of sim.units) {
    if (e.team === u.team || e.kind === 'monster' || !sim.canTarget(u, e)) continue;
    const d = dist(u, e) - e.radius;
    if (d <= reach && d < bestD) { best = e; bestD = d; }
  }
  return best;
}

export function attackOrChase(sim: Sim, u: Unit, target: Unit) {
  if (inAttackRange(u, target)) {
    if (u.path.length) u.stop();
    if (sim.now >= u.nextAttackAt) startAttack(sim, u, target);
    return;
  }
  if (sim.now < u.repathAt || !canWalk(u)) return;
  u.repathAt = sim.now + REPATH_INTERVAL;
  // Aim just inside attack range instead of at the target, so melee units do not overlap it.
  const stand = towards(target, u, Math.max(0, attackReach(u, target) - 25));
  u.setPath(sim.nav.findPath(u, target.isStructure ? stand : sim.nav.isWalkable(stand) ? stand : target));
}

export function startAttack(sim: Sim, u: Unit, target: Unit) {
  const period = 1 / u.attacksPerSecond;
  const windup = u.kind === 'tower' ? 0.12 : period * WINDUP_SHARE;
  const crit = u.stats.crit > 0 && !target.isStructure && sim.random() < u.stats.crit;
  u.windup = { target, fireAt: sim.now + windup, crit };
  u.nextAttackAt = sim.now + period;
  u.facing = Math.atan2(target.y - u.y, target.x - u.x);
  sim.cancelRecall(u);
  sim.emit({ k: 'attack', id: u.id, target: target.id, windup, crit: crit || undefined }, { at: { x: u.x, y: u.y } });
}

function continueWindup(sim: Sim, u: Unit) {
  const { target, fireAt, crit } = u.windup!;
  if (target.dead || !inAttackRange(u, target, 250)) return cancelWindup(u);
  if (sim.now < fireAt) return;
  u.windup = null;
  const speed = u instanceof Champion ? (u.stats.range > 250 ? 1900 : 0) : MISSILE_SPEED[u.model] ?? 0;
  if (!speed) return landAttack(sim, u, target, crit);
  const look = u.model === 'tower' || u.model === 'siege' ? 'stone' : 'bolt';
  const color = u instanceof Champion ? u.def.color : u.team === 0 ? 0x7fe3e0 : 0xffa45c;
  sim.missile({ look, color, source: u, target, speed, radius: u.kind === 'tower' ? 26 : 13, onHit: (hit) => landAttack(sim, u, hit, crit) });
}

function walkIntoCastRange(sim: Sim, c: Champion) {
  if (c.order.type !== 'cast') return;
  const { slot, target, x, y } = c.order;
  if (target && (target.dead || !sim.vision.sees(c.team, target))) { c.order = { type: 'idle' }; c.stop(); return; }
  const goal = target ?? { x, y };
  if (dist(c, goal) <= abilityRange(c, slot) + (target?.radius ?? 0)) {
    c.order = { type: 'idle' };
    c.stop();
    tryCast(sim, c, slot, goal.x, goal.y, target);
  } else if (sim.now >= c.repathAt && canWalk(c)) {
    c.repathAt = sim.now + REPATH_INTERVAL;
    c.setPath(sim.nav.findPath(c, goal));
  }
}

export function updateMovement(sim: Sim, u: Unit) {
  if (u.dash) return updateDash(sim, u);
  if (!u.path.length) {
    // Resume a move that was interrupted by a cast, a stun or a root.
    if (u.order.type === 'move' && !u.casting && canWalk(u) && dist2(u, u.order) > 30 ** 2) u.setPath(sim.nav.findPath(u, u.order));
    return;
  }
  if (u.casting || !canWalk(u)) return u.stop();
  let left = u.speed * TICK;
  while (left > 0 && u.path.length) {
    const next = u.path[0], d = dist(u, next);
    if (d > 0.01) u.facing = Math.atan2(next.y - u.y, next.x - u.x);
    if (d <= left) { u.x = next.x; u.y = next.y; left -= d; u.path.shift(); }
    else { u.x += ((next.x - u.x) / d) * left; u.y += ((next.y - u.y) / d) * left; left = 0; }
  }
}

function updateDash(sim: Sim, u: Unit) {
  const dash = u.dash!;
  const step = dash.speed * TICK, d = dist(u, dash);
  const p = d <= step ? dash : towards(u, dash, step);
  u.x = p.x; u.y = p.y;
  const interrupted = dash.onStep?.() === true;
  if (u.dash !== dash || (d > step && !interrupted)) return;
  u.dash = null;
  if (interrupted) sim.teleport(u, u); else u.moveRev++;
  dash.onEnd?.();
}
