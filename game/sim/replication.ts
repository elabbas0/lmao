import { xpToNext } from '../config';
import type { Team } from '../map';
import { FLAG, type GameEvent, type ScoreRow, type SelfState, type TickMessage, type UnitMove, type UnitSpawn, type UnitStatus } from '../protocol';
import type { QueuedEvent, Sim } from './sim';
import { Champion, type Unit } from './unit';

const SCORE_INTERVAL = 0.5;
const r1 = (v: number) => Math.round(v * 10) / 10;
const same = (a: readonly number[], b: readonly number[]) => a.every((v, i) => v === b[i]);

interface Known { moveRev: number; status: UnitStatus }

/**
 * Decides what one player is told each tick: only changes, and only about things their team can see.
 * Because hidden units are never sent, a modified client has nothing to reveal.
 */
export class PlayerView {
  private known = new Map<Unit, Known>();
  private seenMissiles = new Set<number>();
  private lastSelf = '';
  private lastScore = '';
  private scoreAt = 0;

  constructor(private sim: Sim, readonly player: Champion) {}

  next(): TickMessage {
    const { sim, player } = this, team = player.team;
    const spawn: UnitSpawn[] = [], move: UnitMove[] = [], status: UnitStatus[] = [], leave: number[] = [];

    for (const u of sim.units) {
      const known = this.known.get(u);
      // Dead champions stay known to everyone; anything else must be in sight.
      if (!sim.vision.sees(team, u)) { if (known) { this.known.delete(u); leave.push(u.id); } continue; }
      const now = statusOf(u);
      if (!known) {
        spawn.push(spawnOf(u)); move.push(moveOf(u)); status.push(now);
        this.known.set(u, { moveRev: u.moveRev, status: now });
        continue;
      }
      if (known.moveRev !== u.moveRev) { move.push(moveOf(u)); known.moveRev = u.moveRev; }
      if (!same(known.status, now)) { status.push(now); known.status = now; }
    }
    for (const u of this.known.keys()) if (u.dead && !(u instanceof Champion)) this.known.delete(u); // the 'die' event covers these

    const message: TickMessage = { t: 'tick', now: Math.round(sim.now * 1000) / 1000 };
    if (spawn.length) message.spawn = spawn;
    if (move.length) message.move = move;
    if (status.length) message.status = status;
    if (leave.length) message.leave = leave;
    const events = this.visibleEvents(team);
    if (events.length) message.events = events;

    const self = selfOf(player), selfKey = JSON.stringify(self);
    if (selfKey !== this.lastSelf) { message.self = self; this.lastSelf = selfKey; }
    if (sim.now >= this.scoreAt) {
      this.scoreAt = sim.now + SCORE_INTERVAL;
      const score = sim.champions.map(scoreOf), key = JSON.stringify(score);
      if (key !== this.lastScore) { message.score = score; this.lastScore = key; }
    }
    return message;
  }

  private visibleEvents(team: Team) {
    const events: GameEvent[] = [];
    for (const q of this.sim.events) if (this.canHear(q, team)) events.push(q.event);
    // Missiles that fly out of the fog appear the moment they become visible.
    for (const m of this.sim.missiles) {
      if (this.seenMissiles.has(m.id) || !this.sim.vision.seesPoint(team, m)) continue;
      this.seenMissiles.add(m.id);
      events.push({ k: 'missile', m: {
        id: m.id, look: m.look, color: m.color, x: m.x, y: m.y, speed: m.speed, radius: m.radius,
        target: m.target?.id, dx: m.dx, dy: m.dy, left: m.target ? undefined : m.left,
      } });
    }
    return events;
  }

  private canHear(q: QueuedEvent, team: Team) {
    const { event } = q;
    if (event.k === 'missileEnd') return this.seenMissiles.delete(event.id);
    const heard = q.all || (q.only ? q.only.includes(this.player) : q.team === team || (!!q.at && this.sim.vision.seesPoint(team, q.at)));
    if (event.k === 'missile' && heard) this.seenMissiles.add(event.m.id);
    return heard;
  }
}

const spawnOf = (u: Unit): UnitSpawn => ({ id: u.id, kind: u.kind, team: u.team, model: u.model, name: u.name, radius: u.radius, range: u.stats.range });

function moveOf(u: Unit): UnitMove {
  const path = u.dash ? [u.dash] : u.path;
  return [u.id, r1(u.x), r1(u.y), Math.round(u.dash?.speed ?? u.speed), Math.round(u.facing * 100) / 100, u.dash ? 1 : 0,
    ...path.flatMap((p) => [Math.round(p.x), Math.round(p.y)])];
}

function statusOf(u: Unit): UnitStatus {
  let flags = 0;
  if (u.dead) flags |= FLAG.dead;
  if (u.invulnerable) flags |= FLAG.invulnerable;
  if (u instanceof Champion && u.recallEnd) flags |= FLAG.recalling;
  for (const b of u.buffs) {
    if (b.stun) flags |= FLAG.stunned;
    if (b.root) flags |= FLAG.rooted;
    if (b.silence) flags |= FLAG.silenced;
    if (b.slow) flags |= FLAG.slowed;
    if (b.mark) flags |= FLAG[b.mark];
  }
  const { maxHp, maxMana } = u.stats;
  return [u.id, Math.ceil(u.hp), Math.round(maxHp), Math.floor(u.mana), Math.round(maxMana), Math.ceil(u.shield), u.level, flags];
}

function selfOf(c: Champion): SelfState {
  const s = c.stats;
  return {
    gold: Math.floor(c.gold), xp: Math.floor(c.xp), xpNext: xpToNext(c.level), points: c.points,
    ranks: [...c.ranks], readyAt: c.readyAt.map(r1), cooldowns: c.cooldowns.map(r1), items: [...c.items],
    respawnAt: r1(c.respawnAt), recallEnd: r1(c.recallEnd),
    stats: {
      attack: Math.round(s.attack), power: Math.round(s.power), armor: Math.round(s.armor), ward: Math.round(s.ward),
      attackSpeed: Math.round(c.attacksPerSecond * 100) / 100, moveSpeed: Math.round(c.speed), crit: s.crit, haste: s.haste, range: s.range,
    },
    buffs: c.buffs.filter((b) => b.until - b.nextTick < 1e4).map((b) => ({ id: b.id, until: r1(b.until) })),
  };
}

const scoreOf = (c: Champion): ScoreRow => ({
  id: c.id, name: c.name, champion: c.def.id, team: c.team, bot: c.bot, level: c.level,
  kills: c.kills, deaths: c.deaths, assists: c.assists, lastHits: c.lastHits, items: [...c.items], respawnAt: c.dead ? r1(c.respawnAt) : 0,
});
