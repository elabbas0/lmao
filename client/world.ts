import type { Team } from '../game/map';
import { FLAG, type GameEvent, type MissileSpawn, type ScoreRow, type SelfState, type TickMessage, type UnitMove, type UnitSpawn, type UnitStatus } from '../game/protocol';

/** A unit as this client understands it: last known facts plus a locally walked position. */
export interface Entity extends UnitSpawn {
  /** Smoothed position, for drawing. */
  x: number; y: number;
  /** Position according to the server's waypoints. */
  simX: number; simY: number;
  facing: number; speed: number; dashing: boolean; path: number[];
  hp: number; maxHp: number; mana: number; maxMana: number; shield: number; level: number; flags: number;
  /** Local timestamps (seconds) that drive animation. */
  attackAt: number; attackLength: number; castAt: number; castLength: number; castSlot: number; diedAt: number; hurtAt: number;
}
export interface Missile extends MissileSpawn { age: number }

const TELEPORT_DISTANCE = 350;
/** How quickly corrections from the server are blended in, per second. */
const CORRECTION_RATE = 14;

/** Rebuilds the match from server messages and keeps everything moving between them. */
export class World {
  entities = new Map<number, Entity>();
  missiles = new Map<number, Missile>();
  self: SelfState | null = null;
  score: ScoreRow[] = [];
  /** Local seconds, advanced by `advance`. */
  time = 0;
  onEvent: (event: GameEvent) => void = () => {};
  onRemove: (entity: Entity, died: boolean) => void = () => {};
  private clockOffset: number | null = null;

  constructor(readonly you: number, readonly team: Team) {}

  get me() { return this.entities.get(this.you); }
  /** Best estimate of match time as it arrives here. */
  get now() { return this.time + (this.clockOffset ?? 0); }

  apply(message: TickMessage) {
    // Trust the fastest deliveries: a late packet should not drag the clock back.
    const sample = message.now - this.time;
    if (this.clockOffset === null || sample > this.clockOffset || this.clockOffset - sample > 1) this.clockOffset = sample;
    else this.clockOffset += (sample - this.clockOffset) * 0.02;

    for (const s of message.spawn ?? []) this.spawn(s);
    for (const m of message.move ?? []) this.applyMove(m, message.now);
    for (const s of message.status ?? []) this.applyStatus(s);
    for (const id of message.leave ?? []) this.remove(id, false);
    if (message.self) this.self = message.self;
    if (message.score) this.score = message.score;
    for (const e of message.events ?? []) this.applyEvent(e);
  }

  /** Walk every unit and missile forward by one rendered frame. */
  advance(dt: number) {
    this.time += dt;
    const blend = Math.exp(-CORRECTION_RATE * dt);
    for (const e of this.entities.values()) {
      const offsetX = (e.x - e.simX) * blend, offsetY = (e.y - e.simY) * blend;
      walk(e, dt);
      e.x = e.simX + offsetX; e.y = e.simY + offsetY;
    }
    for (const m of this.missiles.values()) this.flyMissile(m, dt);
  }

  private spawn(s: UnitSpawn) {
    this.entities.set(s.id, {
      ...s, x: 0, y: 0, simX: NaN, simY: NaN, facing: 0, speed: 0, dashing: false, path: [],
      hp: 1, maxHp: 1, mana: 0, maxMana: 0, shield: 0, level: 1, flags: 0,
      attackAt: -9, attackLength: 1, castAt: -9, castLength: 0.2, castSlot: 0, diedAt: -1, hurtAt: -9,
    });
  }

  private applyMove([id, x, y, speed, facing, dashing, ...path]: UnitMove, sentAt: number) {
    const e = this.entities.get(id);
    if (!e) return;
    const fresh = Number.isNaN(e.simX);
    Object.assign(e, { simX: x, simY: y, speed, dashing: !!dashing, path });
    if (!path.length || dashing) e.facing = dashing ? e.facing : facing;
    walk(e, Math.min(0.25, Math.max(0, this.now - sentAt)));
    if (fresh || Math.hypot(e.x - e.simX, e.y - e.simY) > TELEPORT_DISTANCE) { e.x = e.simX; e.y = e.simY; }
  }

  private applyStatus([id, hp, maxHp, mana, maxMana, shield, level, flags]: UnitStatus) {
    const e = this.entities.get(id);
    if (!e) return;
    const wasDead = e.flags & FLAG.dead;
    if (hp < e.hp && e.maxHp > 1) e.hurtAt = this.time;
    Object.assign(e, { hp, maxHp, mana, maxMana, shield, level, flags });
    if (flags & FLAG.dead && !wasDead) e.diedAt = this.time;
    if (!(flags & FLAG.dead)) e.diedAt = -1;
  }

  private applyEvent(event: GameEvent) {
    const e = 'id' in event ? this.entities.get(event.id) : undefined;
    if (event.k === 'attack' && e) {
      const target = this.entities.get(event.target);
      if (target) e.facing = Math.atan2(target.y - e.y, target.x - e.x);
      e.attackAt = this.time; e.attackLength = event.windup;
    }
    if (event.k === 'cast' && e) {
      if (event.windup || event.slot !== 1) e.facing = Math.atan2(event.dy, event.dx);
      e.castAt = this.time; e.castLength = Math.max(0.12, event.windup); e.castSlot = event.slot;
    }
    if (event.k === 'missile') this.missiles.set(event.m.id, { ...event.m, age: 0 });
    this.onEvent(event);
    if (event.k === 'missileEnd') this.missiles.delete(event.id);
    if (event.k === 'die' && e && e.kind !== 'champion') this.remove(event.id, true);
  }

  private flyMissile(m: Missile, dt: number) {
    m.age += dt;
    const step = m.speed * dt;
    if (m.target !== undefined) {
      const t = this.entities.get(m.target);
      if (!t) { if (m.age > 1.5) this.missiles.delete(m.id); return; }
      const dx = t.x - m.x, dy = t.y - m.y, d = Math.hypot(dx, dy) || 1;
      m.dx = dx / d; m.dy = dy / d;
      const length = Math.min(step, d);
      m.x += m.dx * length; m.y += m.dy * length;
    } else {
      m.x += m.dx! * step; m.y += m.dy! * step; m.left! -= step;
      if (m.left! < -150) this.missiles.delete(m.id);
    }
  }

  private remove(id: number, died: boolean) {
    const e = this.entities.get(id);
    if (!e) return;
    this.entities.delete(id);
    this.onRemove(e, died);
  }
}

function walk(e: Entity, dt: number) {
  let left = e.speed * dt;
  while (left > 0 && e.path.length) {
    const dx = e.path[0] - e.simX, dy = e.path[1] - e.simY, d = Math.hypot(dx, dy);
    if (d > 1 && !e.dashing) e.facing = Math.atan2(dy, dx);
    if (d <= left) { e.simX = e.path[0]; e.simY = e.path[1]; e.path.splice(0, 2); left -= d; }
    else { e.simX += (dx / d) * left; e.simY += (dy / d) * left; left = 0; }
  }
}
