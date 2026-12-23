import { WAVES } from '../config';
import { EMBER, enemyOf, MAP, minionSpawn, TIDE } from '../map';
import { dist, dist2, type Vec } from '../math';
import { attackOrChase, canWalk, startAttack } from '../sim/actions';
import { attackReach, inAttackRange } from '../sim/combat';
import type { Sim } from '../sim/sim';
import { Champion, type Unit } from '../sim/unit';
import { createMinion, type MinionType } from '../sim/units';

const NOTICE_RANGE = 750;

export function updateMinionWaves(sim: Sim) {
  if (sim.now >= WAVES.firstWaveAt + sim.waves * WAVES.interval) spawnWave(sim, sim.waves++);
  for (const u of sim.units) {
    if (u.dead) continue;
    if (u.kind === 'minion') updateMinion(sim, u);
    else if (u.kind === 'tower') updateTower(sim, u);
  }
}

function spawnWave(sim: Sim, wave: number) {
  const line: MinionType[] = [
    ...Array<MinionType>(WAVES.meleePerWave).fill('melee'),
    ...(wave % WAVES.siegeEvery === WAVES.siegeEvery - 1 ? ['siege' as const] : []),
    ...Array<MinionType>(WAVES.casterPerWave).fill('caster'),
  ];
  const strength = 1 + (sim.now / 60) * WAVES.growthPerMinute;
  for (const team of [TIDE, EMBER]) line.forEach((type, i) => sim.after(i * 0.45, () => {
    const at = minionSpawn(team);
    const m = createMinion(type, team, strength);
    m.x = at.x; m.y = at.y + ((i % 3) - 1) * 70;
    m.order = { type: 'hold' };
    sim.add(m);
  }));
}

/** Minions march along the lane and fight whatever they notice. Their brain bypasses player-style orders. */
function updateMinion(sim: Sim, m: Unit) {
  m.order = { type: 'idle' };
  if (m.dash || m.windup || m.has('stun')) { m.autoTarget = null; m.thinkAt = Math.min(m.thinkAt, sim.now); return; }
  if (sim.now >= m.thinkAt) {
    m.thinkAt = sim.now + 0.25;
    m.autoTarget = chooseTarget(sim, m);
  }
  const target = m.autoTarget;
  if (target && sim.canTarget(m, target)) return approach(sim, m, target);
  m.autoTarget = null;
  if (!m.path.length && canWalk(m)) {
    const goal = sim.beacons[enemyOf(m.team)];
    // Keep to your own strip of the lane so the wave stays a formation, not a queue.
    const strip = MAP.laneY + ((m.id % 5) - 2) * 45;
    const ahead = m.x + Math.sign(goal.x - m.x) * 700;
    m.setPath(sim.nav.findPath(m, Math.abs(goal.x - m.x) < 900 ? goal : { x: ahead, y: strip }));
  }
}

function chooseTarget(sim: Sim, m: Unit) {
  let best: Unit | null = null, bestScore = Infinity;
  for (const e of sim.units) {
    if (e.team === m.team || e.kind === 'monster' || !sim.canTarget(m, e)) continue;
    const d = dist(m, e);
    if (d > NOTICE_RANGE + e.radius) continue;
    let score = d + (e instanceof Champion ? 700 : e.isStructure ? 500 : 0);
    // Champions who bully our champions draw the whole wave.
    if (e instanceof Champion && e.lastHitChampion && sim.now - e.lastHitChampion.at < 2 && e.lastHitChampion.victim.team === m.team && dist(e, m) < 600) score -= 1500;
    if (e === m.autoTarget) score -= 120;
    if (score < bestScore) { best = e; bestScore = score; }
  }
  return best;
}

/** Walk to a free spot around the target so that minions surround it instead of stacking. */
function approach(sim: Sim, m: Unit, target: Unit) {
  const settled = !m.path.length;
  if (inAttackRange(m, target) && (settled || !crowded(sim, m, m))) {
    m.stop();
    if (sim.now >= m.nextAttackAt) startAttack(sim, m, target);
    return;
  }
  if (sim.now < m.repathAt || !canWalk(m)) return;
  m.repathAt = sim.now + 0.35;
  const reach = attackReach(m, target) - 20;
  const angle = Math.atan2(m.y - target.y, m.x - target.x);
  const spread = Math.min(0.9, 100 / reach);
  for (const turn of [0, 1, -1, 2, -2, 3, -3]) {
    const a = angle + turn * spread;
    const spot = { x: target.x + Math.cos(a) * reach, y: target.y + Math.sin(a) * reach };
    if (sim.nav.isWalkable(spot) && !crowded(sim, m, spot)) return m.setPath(sim.nav.findPath(m, spot));
  }
  attackOrChase(sim, m, target);
}

const crowded = (sim: Sim, m: Unit, at: Vec) =>
  sim.units.some((o) => o !== m && o.kind === 'minion' && o.team === m.team && !o.dead && !o.path.length && dist2(o, at) < 75 ** 2);

/** Towers protect champions first, then shoot the wave, then whoever is left. */
function updateTower(sim: Sim, t: Unit) {
  t.order = { type: 'hold' };
  if (t.windup) return;
  const inRange = (u: Unit) => sim.canTarget(t, u) && u.kind !== 'monster' && inAttackRange(t, u);
  const diver = sim.champions.find((c) => inRange(c) && c.lastHitChampion && sim.now - c.lastHitChampion.at < 1.5
    && c.lastHitChampion.victim.team === t.team && inAttackRange(t, c.lastHitChampion.victim, 300));
  if (diver) t.autoTarget = diver;
  else if (!t.autoTarget || !inRange(t.autoTarget)) {
    const options = sim.units.filter(inRange).sort((a, b) =>
      Number(a.kind === 'champion') - Number(b.kind === 'champion') || dist2(a, t) - dist2(b, t));
    t.autoTarget = options[0] ?? null;
  }
  if (t.autoTarget && sim.now >= t.nextAttackAt) startAttack(sim, t, t.autoTarget);
}
