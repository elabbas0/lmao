import { CAMPS, TEAM_NAMES } from '../map';
import { dist, type Vec } from '../math';
import { attackOrChase } from '../sim/actions';
import type { Sim } from '../sim/sim';
import { Champion, type Unit } from '../sim/unit';
import { createMonster, type MonsterType } from '../sim/units';

const FIRST_SPAWN: Record<MonsterType, number> = { mudback: 45, bellwether: 180 };
const RESPAWN: Record<MonsterType, number> = { mudback: 75, bellwether: 210 };
const LEASH = 650;

export interface Camp { type: MonsterType; home: Vec; unit: Unit | null; spawnAt: number }
export const createCamps = (): Camp[] => CAMPS.map((c) => ({ type: c.type, home: { x: c.x, y: c.y }, unit: null, spawnAt: FIRST_SPAWN[c.type] }));

export function updateMonsterCamps(sim: Sim) {
  for (const camp of sim.camps) {
    if (camp.unit?.dead) { grantReward(sim, camp.type, camp.unit); camp.unit = null; camp.spawnAt = sim.now + RESPAWN[camp.type]; }
    if (!camp.unit && sim.now >= camp.spawnAt) spawn(sim, camp);
    if (camp.unit) updateMonster(sim, camp, camp.unit);
  }
}

function spawn(sim: Sim, camp: Camp) {
  const unit = createMonster(camp.type);
  const minutes = sim.now / 60;
  unit.base.maxHp *= 1 + minutes * 0.07;
  unit.base.attack *= 1 + minutes * 0.05;
  unit.x = camp.home.x; unit.y = camp.home.y;
  unit.facing = camp.home.y < 2200 ? Math.PI / 2 : -Math.PI / 2;
  camp.unit = sim.add(unit);
  if (camp.type === 'bellwether') sim.announce('The Bellwether has surfaced on the north path');
}

/** Monsters only fight back, and go home (healing up) when led too far away. */
function updateMonster(sim: Sim, camp: Camp, m: Unit) {
  m.order = { type: 'idle' };
  if (m.dash || m.windup || m.has('stun')) return;
  if (dist(m, camp.home) > LEASH) m.hurtBy.clear();
  let target: Unit | null = null, latest = sim.now - 5;
  for (const [u, at] of m.hurtBy) if (!u.dead && at > latest && dist(u, camp.home) < LEASH + 300) { target = u; latest = at; }
  if (target && sim.canTarget(m, target)) return attackOrChase(sim, m, target);
  if (dist(m, camp.home) > 40) { if (!m.path.length) m.setPath(sim.nav.findPath(m, camp.home)); }
  else if (sim.now - m.lastHurtAt > 5) m.hp = Math.min(m.stats.maxHp, m.hp + m.stats.maxHp * 0.01);
}

function grantReward(sim: Sim, type: MonsterType, monster: Unit) {
  const [slayer] = [...monster.hurtBy].filter(([u]) => u instanceof Champion).sort((a, b) => b[1] - a[1]).map(([u]) => u as Champion);
  if (!slayer) return;
  if (type === 'mudback') { sim.heal(slayer, slayer, 60 + slayer.stats.maxHp * 0.08); slayer.mana = Math.min(slayer.stats.maxMana, slayer.mana + 60); return; }
  sim.emit({ k: 'objective', what: 'bellwether', team: slayer.team }, { all: true });
  sim.announce(`${TEAM_NAMES[slayer.team]} answers the Bellwether`);
  for (const c of sim.champions) if (c.team === slayer.team) {
    c.gold += 100;
    if (!c.dead) sim.buff(slayer, c, { id: 'bellwether', duration: 120, stats: { attack: 20 + c.level * 2, power: 30 + c.level * 4, hpRegen: 6, bonusMoveSpeed: 0.05 } });
  }
}
