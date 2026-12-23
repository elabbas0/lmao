import type { AbilityDef } from '../champions/types';
import { ITEMS, quote, type ItemDef } from '../items';
import { enemyOf, fountain, MAP, TIDE } from '../map';
import { dist, towards, type Vec } from '../math';
import { giveAttackOrder, giveMoveOrder } from '../sim/actions';
import { abilityAt, canCast, levelAbility, requestCast } from '../sim/casting';
import { inAttackRange } from '../sim/combat';
import { buyItem, canShop, sellItem } from '../sim/economy';
import { startRecall } from '../sim/recall';
import type { Sim } from '../sim/sim';
import { Champion, type Unit } from '../sim/unit';
import type { AbilitySlot, CastSlot } from '../protocol';

/** How human the bots feel. Higher aim error and slower reactions make them easier. */
const SKILL = { thinkEvery: 0.28, aimError: 70, retreatAt: 0.3, courage: 0.85 };

export function updateBot(sim: Sim, me: Champion) {
  if (me.points > 0) spendPoint(me);
  if (sim.now < (me.memo.think ?? 0)) return;
  me.memo.think = sim.now + SKILL.thinkEvery * (0.8 + sim.random() * 0.4);
  if (canShop(me)) shop(me);
  if (me.dead || me.casting || me.dash) return;

  const health = me.hp / me.stats.maxHp;
  const atHome = dist(me, fountain(me.team)) < 520;
  if (atHome && (health < 0.9 || (me.stats.maxMana && me.mana < me.stats.maxMana * 0.7))) return;
  if (me.recallEnd) return;

  const foes = championsNear(sim, me, enemyOf(me.team), 1300).filter((c) => sim.vision.sees(me.team, c));
  const friends = championsNear(sim, me, me.team, 1100);
  const tower = threateningTower(sim, me);

  if (health < SKILL.retreatAt || (me.memo.fleeing && health < 0.6)) return retreat(sim, me, foes);
  me.memo.fleeing = 0;
  if (tower && !towerIsBusy(sim, me, tower)) return stepBack(sim, me, 500);

  const prey = pickPrey(sim, me, foes);
  const outmatched = strength(foes) * SKILL.courage > strength(friends) * 1.25;
  if (prey && !outmatched && !(tower && dist(prey, tower) < 850 && prey.hp / prey.stats.maxHp > 0.3)) return fight(sim, me, prey);
  if (outmatched && foes.some((f) => dist(f, me) < 650)) { useAbilities(sim, me, foes[0], ['escape', 'shield']); return stepBack(sim, me, 450); }
  farm(sim, me, foes);
}

// ---------------------------------------------------------------- decisions
function fight(sim: Sim, me: Champion, prey: Champion) {
  useAbilities(sim, me, prey, ['engage', 'burst', 'shield', 'damage', 'heal']);
  if (me.casting || me.dash || me.order.type === 'cast') return;
  // Ranged bots keep their distance between shots.
  const kiting = me.stats.range > 300 && sim.now < me.nextAttackAt - 0.15 && dist(me, prey) < me.stats.range * 0.7;
  if (kiting) { const back = towards(me, { x: me.x * 2 - prey.x, y: me.y * 2 - prey.y }, 160); giveMoveOrder(sim, me, back.x, back.y); }
  else giveAttackOrder(sim, me, prey);
}

function farm(sim: Sim, me: Champion, foes: Champion[]) {
  const minions = sim.units.filter((u) => u.kind === 'minion' && u.team !== me.team && !u.dead && dist(u, me) < 1000 && sim.canTarget(me, u));
  const damage = me.stats.attack;
  const lastHit = minions.filter((m) => m.hp < damage * 1.05 && dist(m, me) < me.stats.range + 350).sort((a, b) => a.hp - b.hp)[0];
  if (lastHit) return giveAttackOrder(sim, me, lastHit);

  const front = laneFront(sim, me);
  const winning = strength(championsNear(sim, me, me.team, 1200)) > strength(foes) * 1.3;
  const building = sim.units.find((u) => u.isStructure && u.team !== me.team && !u.dead && !u.invulnerable && dist(u, me) < 1100);
  if (building && (!foes.length || winning) && towerIsBusy(sim, me, building)) return giveAttackOrder(sim, me, building);

  // Spend spare mana on clumps; poke champions who wander into range.
  if (me.mana > me.stats.maxMana * 0.55) {
    const target = foes.find((f) => dist(f, me) < 950) ?? (me.level > 3 && minions.length > 3 ? minions[0] : undefined);
    if (target) useAbilities(sim, me, target, ['damage']);
    if (me.casting) return;
  }
  const pushing = !foes.length || winning || me.level > 6;
  const hittable = minions.filter((m) => inAttackRange(me, m, 200)).sort((a, b) => a.hp - b.hp)[0];
  if (hittable && (pushing || hittable.hp > damage * 2.5)) return giveAttackOrder(sim, me, hittable);
  if (dist(me, front) > 120) giveMoveOrder(sim, me, front.x, front.y);
}

function retreat(sim: Sim, me: Champion, foes: Champion[]) {
  me.memo.fleeing = 1;
  const chased = foes.some((f) => dist(f, me) < 800);
  if (chased) useAbilities(sim, me, foes[0], ['shield', 'heal', 'escape', 'engage']);
  if (me.casting || me.dash) return;
  if (canCast(sim, me, 5) && chased && me.hp < me.stats.maxHp * 0.25) requestCast(sim, me, 5, me.x, me.y);
  if (canCast(sim, me, 4) && foes.some((f) => dist(f, me) < 400) && me.hp < me.stats.maxHp * 0.18) {
    const p = towards(me, fountain(me.team), 400);
    requestCast(sim, me, 4, p.x, p.y);
  }
  if (!foes.length && sim.now - me.lastHurtAt > 3 && !threateningTower(sim, me)) { startRecall(sim, me); return; }
  const home = fountain(me.team);
  giveMoveOrder(sim, me, home.x, home.y);
}

function stepBack(sim: Sim, me: Champion, distance: number) {
  const p = towards(me, fountain(me.team), distance);
  giveMoveOrder(sim, me, p.x, p.y);
}

// ---------------------------------------------------------------- abilities
function useAbilities(sim: Sim, me: Champion, target: Unit, purposes: AbilityDef['ai'][]) {
  for (const purpose of purposes) for (const slot of [3, 0, 1, 2] as AbilitySlot[]) {
    const def = abilityAt(me, slot);
    if (def.ai !== purpose || !canCast(sim, me, slot)) continue;
    if (cast(sim, me, slot, def, target)) return;
  }
}

function cast(sim: Sim, me: Champion, slot: CastSlot, def: AbilityDef, target: Unit) {
  const d = dist(me, target), fleeing = !!me.memo.fleeing;
  if (def.ai === 'burst' && (!(target instanceof Champion) || (target.hp > target.stats.maxHp * 0.65 && championsNear(sim, target, target.team, 450).length < 2))) return false;
  if (def.ai === 'shield' && sim.now - me.lastHurtAt > 1.5) return false;
  if (def.ai === 'escape' || (def.ai === 'engage' && fleeing)) {
    if (d > 600 || def.targeting === 'unit') return false;
    const p = towards(me, fountain(me.team), def.range);
    return requestCast(sim, me, slot, p.x, p.y);
  }
  if (def.targeting === 'self') return d < (def.size ?? 300) * 0.9 || def.ai === 'shield' ? requestCast(sim, me, slot, me.x, me.y) : false;
  if (def.targeting === 'unit') {
    if (def.affects === 'ally') {
      const [hurt] = championsNear(sim, me, me.team, def.range).sort((a, b) => a.hp / a.stats.maxHp - b.hp / b.stats.maxHp);
      return hurt ? requestCast(sim, me, slot, hurt.x, hurt.y, hurt) : false;
    }
    return d < def.range + 80 && requestCast(sim, me, slot, target.x, target.y, target);
  }
  const reach = Math.min(def.range, 1400);
  if (d > reach * 0.92) return false;
  const aim = predict(sim, me, target, def);
  return requestCast(sim, me, slot, aim.x, aim.y);
}

/** Lead the target based on where it is walking, with some human error. */
function predict(sim: Sim, me: Champion, target: Unit, def: AbilityDef): Vec {
  const travel = def.windup + (def.targeting === 'direction' ? dist(me, target) / 1400 : 0.6);
  const next = target.path[0];
  const ahead = next ? towards(target, next, Math.min(dist(target, next), target.speed * travel)) : target;
  const error = () => (sim.random() - 0.5) * 2 * SKILL.aimError;
  return { x: ahead.x + error(), y: ahead.y + error() };
}

// ---------------------------------------------------------------- reading the map
const championsNear = (sim: Sim, at: Vec, team: number, range: number) =>
  sim.champions.filter((c) => !c.dead && c.team === team && dist(c, at) < range);

const strength = (group: Champion[]) => group.reduce((sum, c) => sum + (c.hp / c.stats.maxHp) * (6 + c.level) * (1 + c.kills * 0.02), 0);

function pickPrey(sim: Sim, me: Champion, foes: Champion[]) {
  const reach = me.stats.range + 450;
  return foes.filter((f) => dist(f, me) < reach && sim.canTarget(me, f))
    .sort((a, b) => a.hp / a.stats.maxHp + dist(a, me) / 1500 - (b.hp / b.stats.maxHp + dist(b, me) / 1500))[0];
}

function threateningTower(sim: Sim, me: Champion) {
  return sim.units.find((u) => u.kind === 'tower' && u.team !== me.team && !u.dead && dist(u, me) < u.stats.range + 130);
}

/** Safe to be near a tower while enough of our minions are soaking its shots. */
function towerIsBusy(sim: Sim, me: Champion, tower: Unit) {
  if (tower.kind !== 'tower') return true;
  if (tower.autoTarget === me) return false;
  return sim.units.filter((u) => u.kind === 'minion' && u.team === me.team && !u.dead && dist(u, tower) < tower.stats.range).length >= 2;
}

/** A spot just behind our leading minions, or at our foremost tower when there are none. */
function laneFront(sim: Sim, me: Champion): Vec {
  const sign = me.team === TIDE ? 1 : -1;
  let front: number | null = null;
  for (const u of sim.units) if (u.kind === 'minion' && u.team === me.team && !u.dead && Math.abs(u.y - MAP.laneY) < 500)
    front = front === null ? u.x : sign * u.x > sign * front ? u.x : front;
  const tower = sim.units.find((u) => u.isStructure && u.team === me.team && !u.dead);
  const base = tower ? tower.x : fountain(me.team).x;
  const x = front === null ? base - sign * 150 : front - sign * (me.stats.range > 300 ? 330 : 120);
  return { x, y: MAP.laneY + (me.slot - 1) * 190 };
}

// ---------------------------------------------------------------- growth
function spendPoint(me: Champion) {
  const [first, second, third] = me.def.maxOrder;
  const untouched = [first, second, third].find((s) => me.ranks[s] === 0);
  const order = [3, ...(untouched !== undefined && me.level <= 3 ? [untouched] : []), first, second, third];
  const slot = order.find((s) => me.canLevel(s));
  if (slot !== undefined) levelAbility(me, slot as AbilitySlot);
}

/** Work towards the next item on the build list, picking up its parts as gold allows. */
function shop(me: Champion) {
  const plan = me.def.build, done = me.memo.built ?? 0;
  if (done >= plan.length) return;
  const goal = ITEMS[plan[done]];
  for (let guard = 0; guard < 6; guard++) {
    const next = affordable(goal, me);
    if (!next) break;
    if (!me.items.includes(null) && !quote(next, me.items).slots.length) {
      const scrap = me.items.findIndex((id) => id && ['consumable', 'starter'].includes(ITEMS[id].tier));
      if (scrap < 0) break;
      sellItem(me, scrap);
    }
    if (!buyItem(me, next.id)) break;
    if (next === goal) { me.memo.built = done + 1; return; }
  }
}

/** The item itself if we can pay for it, otherwise the first missing part we can. */
function affordable(item: ItemDef, me: Champion): ItemDef | null {
  if (quote(item, me.items).price <= me.gold) return item;
  const spare = [...me.items];
  for (const id of item.from ?? []) {
    const have = spare.indexOf(id);
    if (have >= 0) { spare[have] = null; continue; }
    const part = affordable(ITEMS[id], me);
    if (part) return part;
  }
  return null;
}
