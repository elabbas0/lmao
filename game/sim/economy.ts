import { ECONOMY, FOUNTAIN, respawnSeconds, TICK } from '../config';
import { ITEMS, limited, quote } from '../items';
import { enemyOf, fountain, spawnPoint, type Team } from '../map';
import { dist } from '../math';
import type { Sim } from './sim';
import { Champion, type Unit } from './unit';
import { bounty } from './units';

const REGEN_INTERVAL = 0.5;

/** Passive gold, regeneration, fountains, respawns and recalls. */
export function updateEconomy(sim: Sim) {
  const regenTick = Math.floor(sim.now / REGEN_INTERVAL) !== Math.floor((sim.now - TICK) / REGEN_INTERVAL);
  for (const c of sim.champions) {
    if (sim.now > ECONOMY.passiveGoldStart) c.gold += ECONOMY.passiveGoldPerSecond * TICK;
    if (c.dead) { if (sim.now >= c.respawnAt) respawn(sim, c); continue; }
    if (c.recallEnd && sim.now >= c.recallEnd) { c.recallEnd = 0; c.order = { type: 'idle' }; sim.teleport(c, spawnPoint(c.team, c.slot)); sim.fx('blink', c, 120, 0.6, 0x9fe8ff); }
    if (regenTick) applyRegen(sim, c);
  }
  if (regenTick) for (const u of sim.units) if (u.isStructure && !u.dead && u.stats.hpRegen) u.hp = Math.min(u.stats.maxHp, u.hp + u.stats.hpRegen * REGEN_INTERVAL);
}

function applyRegen(sim: Sim, c: Champion) {
  const home = dist(c, fountain(c.team)) < FOUNTAIN.healRadius;
  const share = home ? FOUNTAIN.healPerSecond : 0;
  c.hp = Math.min(c.stats.maxHp, c.hp + (c.stats.hpRegen + c.stats.maxHp * share) * REGEN_INTERVAL);
  c.mana = Math.min(c.stats.maxMana, c.mana + (c.stats.manaRegen + c.stats.maxMana * share) * REGEN_INTERVAL);
  if (dist(c, fountain(enemyOf(c.team))) < FOUNTAIN.healRadius)
    sim.damage(sim.beacons[enemyOf(c.team)], c, FOUNTAIN.enemyDamagePerSecond * REGEN_INTERVAL, 'true');
}

function respawn(sim: Sim, c: Champion) {
  c.dead = false;
  c.hp = c.stats.maxHp; c.mana = c.stats.maxMana;
  c.hurtBy.clear();
  c.refreshStats();
  sim.teleport(c, spawnPoint(c.team, c.slot));
}

export const canShop = (c: Champion) => c.dead || dist(c, fountain(c.team)) < FOUNTAIN.shopRadius;

export function buyItem(c: Champion, id: string) {
  const item = Object.hasOwn(ITEMS, id) ? ITEMS[id] : undefined;
  if (!item || !canShop(c)) return false;
  const { price, slots } = quote(item, c.items);
  if (c.gold < price || limited(item, c.items, slots)) return false;
  const free = slots[0] ?? c.items.indexOf(null);
  if (free < 0) return false;
  for (const s of slots) c.items[s] = null;
  c.items[free] = id;
  c.gold -= price;
  c.refreshStats();
  return true;
}

export function sellItem(c: Champion, slot: number) {
  const id = c.items[slot];
  if (!id || !canShop(c)) return;
  c.items[slot] = null;
  c.gold += Math.round(ITEMS[id].cost * ECONOMY.sellRatio);
  c.refreshStats();
}

export function drinkItem(sim: Sim, c: Champion, slot: number) {
  const id = c.items[slot], drink = ITEMS[id ?? '']?.drink;
  if (!id || !drink || c.dead || c.buff(id)) return;
  c.items[slot] = null;
  const ticks = drink.seconds * 2;
  sim.buff(c, c, { id, duration: drink.seconds, every: 0.5, onTick: () => {
    c.hp = Math.min(c.stats.maxHp, c.hp + (drink.health ?? 0) / ticks);
    c.mana = Math.min(c.stats.maxMana, c.mana + (drink.mana ?? 0) / ticks);
  } });
}

// ---------------------------------------------------------------- rewards
export function rewardKill(sim: Sim, killer: Unit, victim: Unit) {
  if (victim instanceof Champion) return rewardChampionKill(sim, killer, victim);
  if (victim.kind === 'tower') for (const c of sim.champions) if (c.team !== victim.team) giveGold(sim, c, ECONOMY.towerTeamGold, victim);
  const { gold, xp } = bounty(victim);
  if (killer instanceof Champion && gold) { giveGold(sim, killer, gold, victim); killer.lastHits++; }
  if (xp) shareXp(sim, victim, victim.kind === 'monster' && killer instanceof Champion ? killer.team : enemyOf(victim.team), xp);
}

function giveGold(sim: Sim, c: Champion, amount: number, at: Unit) {
  c.gold += amount;
  sim.emit({ k: 'gold', amount, x: at.x, y: at.y }, { only: [c] });
}

function shareXp(sim: Sim, victim: Unit, team: Team, xp: number) {
  const near = sim.champions.filter((c) => !c.dead && c.team === team && dist(c, victim) < ECONOMY.xpShareRadius);
  // Sharing is slightly generous, so standing together is not a pure loss.
  const each = xp * [1, 1, 0.65, 0.5][Math.min(3, near.length)];
  for (const c of near) if (c.gainXp(each)) sim.emit({ k: 'levelUp', id: c.id }, { at: { x: c.x, y: c.y } });
}

function rewardChampionKill(sim: Sim, lastHit: Unit, victim: Champion) {
  const recent = [...victim.hurtBy].filter(([u, at]) => u instanceof Champion && u.team !== victim.team && sim.now - at < ECONOMY.assistWindow)
    .sort((a, b) => b[1] - a[1]).map(([u]) => u as Champion);
  // A tower or minion finishing blow still credits the last champion who hurt the victim.
  const killer = lastHit instanceof Champion ? lastHit : recent[0];
  victim.deaths++;
  victim.respawnAt = sim.now + respawnSeconds(victim.level, sim.now);
  victim.recallEnd = 0;
  const first = !!killer && !sim.firstBlood;
  if (killer) {
    const shutdown = Math.min(400, Math.max(0, victim.streak - 1) * 90);
    const feeding = Math.max(0.4, 1 - Math.max(0, victim.deaths - victim.kills - 2) * 0.12);
    giveGold(sim, killer, Math.round(ECONOMY.championKill * feeding + shutdown + (first ? ECONOMY.firstBloodBonus : 0)), victim);
    killer.kills++; killer.streak++;
    sim.firstBlood = true;
    const helpers = recent.filter((c) => c !== killer);
    for (const h of helpers) { h.assists++; giveGold(sim, h, Math.round(ECONOMY.assistPool / helpers.length), victim); }
    shareXp(sim, victim, killer.team, 120 + victim.level * 55);
  }
  victim.streak = 0;
  sim.emit({
    k: 'kill', killer: killer?.id ?? lastHit.id, killerName: killer?.name ?? lastHit.name,
    victim: victim.id, victimName: victim.name, victimTeam: victim.team, first, streak: killer?.streak,
  }, { all: true });
}
