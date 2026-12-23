import { NEUTRAL, enemyOf, structures, type Team, TIDE, EMBER, TEAM_NAMES } from '../map';
import { TICK } from '../config';
import { createRandom, dist, dist2, towards, type Vec } from '../math';
import type { FxKind, GameEvent, MissileLook } from '../protocol';
import { updateAbilities } from './casting';
import { dealDamage, type DamageOptions, type DamageType } from './combat';
import { NavGrid } from './navgrid';
import { updateActions, updateMovement } from './actions';
import { newId, Unit, Champion, type BuffSpec } from './unit';
import { createStructure } from './units';
import { updateMinionWaves } from '../ai/minions';
import { updateMonsterCamps, createCamps, type Camp } from '../ai/monsters';
import { updateBot } from '../ai/bots';
import { updateEconomy } from './economy';
import { Vision } from './vision';

/** Who gets told about an event. By default: every team that can see where it happened. */
export interface Audience { at?: Vec; team?: Team; only?: Unit[]; all?: boolean }
export interface QueuedEvent extends Audience { event: GameEvent }

export interface MissileSpec {
  look: MissileLook; color: number;
  source: Unit;
  from?: Vec;
  speed: number; radius: number;
  /** Homing missile. Always arrives unless its target dies first. */
  target?: Unit;
  /** Skillshot. */
  dx?: number; dy?: number; range?: number;
  /** Keep flying after the first hit. */
  pierce?: boolean;
  championsOnly?: boolean;
  onHit?(unit: Unit, missile: Missile): void;
  /** Called every tick with the current position. */
  onStep?(missile: Missile): void;
  /** Called once when a skillshot runs out of range or hits its last target. */
  onEnd?(missile: Missile): void;
}
export interface Missile extends MissileSpec { id: number; x: number; y: number; left: number; travelled: number; hit: Set<Unit>; done: boolean }

export interface ZoneSpec {
  source: Unit; x: number; y: number; radius: number; duration: number; every: number;
  color: number; tag?: string;
  onTick?(zone: Zone): void;
  onEnd?(zone: Zone): void;
}
export interface Zone extends ZoneSpec { until: number; nextTick: number }

/** One running match. Knows nothing about networking, accounts, or rendering. */
export class Sim {
  now = 0;
  units: Unit[] = [];
  champions: Champion[] = [];
  byId = new Map<number, Unit>();
  missiles: Missile[] = [];
  zones: Zone[] = [];
  events: QueuedEvent[] = [];
  camps: Camp[] = [];
  beacons: Record<number, Unit> = {};
  nav = new NavGrid();
  vision = new Vision(this);
  random: () => number;
  winner: Team | null = null;
  waves = 0;
  firstBlood = false;
  private timers: { at: number; run: () => void }[] = [];

  constructor(seed = 1) {
    this.random = createRandom(seed);
    for (const team of [TIDE, EMBER]) {
      let front: Unit | null = null;
      for (const s of structures(team)) {
        const unit = createStructure(s.kind, team);
        unit.x = s.x; unit.y = s.y;
        unit.guardedBy = front;
        front = unit;
        this.add(unit);
        if (s.kind === 'beacon') this.beacons[team] = unit;
      }
    }
    this.camps = createCamps();
    this.refreshBuildings();
  }

  // ------------------------------------------------------------------ main loop
  step() {
    if (this.winner !== null) return;
    this.now += TICK;
    this.runTimers();
    updateEconomy(this);
    updateMinionWaves(this);
    updateMonsterCamps(this);
    for (const c of this.champions) if (c.bot) updateBot(this, c);
    for (const u of this.units) {
      if (u.dead) continue;
      this.updateBuffs(u);
      if (u.dead) continue;
      updateActions(this, u);
      updateMovement(this, u);
    }
    updateAbilities(this);
    this.updateMissiles();
    this.updateZones();
    this.units = this.units.filter((u) => {
      const keep = !u.dead || u instanceof Champion;
      if (!keep) this.byId.delete(u.id);
      return keep;
    });
    this.vision.update();
  }

  /** Run something later. Used for delayed ability effects. */
  after(seconds: number, run: () => void) { this.timers.push({ at: this.now + seconds, run }); }
  private runTimers() {
    const due = this.timers.filter((t) => t.at <= this.now);
    if (!due.length) return;
    this.timers = this.timers.filter((t) => t.at > this.now);
    for (const t of due) t.run();
  }

  add(unit: Unit) {
    if (unit.stats.maxHp === 0) { unit.refreshStats(); unit.hp = unit.stats.maxHp; }
    unit.refreshSpeed();
    this.units.push(unit);
    this.byId.set(unit.id, unit);
    if (unit instanceof Champion) this.champions.push(unit);
    return unit;
  }

  refreshBuildings() { this.nav.setBuildings(this.units.filter((u) => u.isStructure && !u.dead)); }

  // ------------------------------------------------------------------ queries
  canTarget(source: Unit, target: Unit) {
    return !target.dead && target.team !== source.team && !target.invulnerable && this.vision.sees(source.team, target);
  }
  enemiesIn(source: Unit, at: Vec, radius: number) {
    return this.units.filter((u) => !u.dead && u.team !== source.team && !u.isStructure && dist2(u, at) <= (radius + u.radius) ** 2);
  }
  alliesIn(source: Unit, at: Vec, radius: number) {
    return this.champions.filter((u) => !u.dead && u.team === source.team && dist2(u, at) <= (radius + u.radius) ** 2);
  }
  enemiesInCone(source: Unit, dx: number, dy: number, range: number, halfAngle: number) {
    const cos = Math.cos(halfAngle);
    return this.enemiesIn(source, source, range).filter((u) => {
      const d = dist(source, u);
      return d < source.radius + u.radius || ((u.x - source.x) * dx + (u.y - source.y) * dy) / d >= cos;
    });
  }

  // ------------------------------------------------------------------ verbs used by abilities
  damage(source: Unit, target: Unit, amount: number, type: DamageType, options?: DamageOptions) {
    return dealDamage(this, source, target, amount, type, options);
  }

  heal(source: Unit, target: Unit, amount: number) {
    if (target.dead) return;
    const healed = Math.min(amount * (1 + target.stats.vitality), target.stats.maxHp - target.hp);
    if (healed <= 0) return;
    target.hp += healed;
    if (healed >= 5) this.emit({ k: 'damage', id: target.id, amount: healed, type: 'heal' }, { only: [source, target] });
  }

  buff(source: Unit, target: Unit, spec: BuffSpec) {
    if (target.dead || (target.isStructure && target !== source)) return;
    const old = target.buff(spec.id);
    if (old) target.buffs.splice(target.buffs.indexOf(old), 1);
    target.buffs.push({ ...spec, source, until: this.now + spec.duration, nextTick: this.now + (spec.every ?? 0) });
    target.refreshStats();
    if (spec.stun) { target.windup = null; target.casting = null; target.stop(); this.cancelRecall(target); }
    if (spec.root) target.stop();
  }

  removeBuff(target: Unit, id: string, broken = false) {
    const buff = target.buff(id);
    if (!buff) return;
    target.buffs.splice(target.buffs.indexOf(buff), 1);
    target.refreshStats();
    buff.onEnd?.(broken);
  }

  missile(spec: MissileSpec) {
    const from = spec.from ?? spec.source;
    const m: Missile = { ...spec, id: newId(), x: from.x, y: from.y, left: spec.range ?? 0, travelled: 0, hit: new Set(), done: false };
    this.missiles.push(m);
    this.emit({ k: 'missile', m: {
      id: m.id, look: m.look, color: m.color, x: m.x, y: m.y, speed: m.speed, radius: m.radius,
      target: m.target?.id, dx: m.dx, dy: m.dy, left: m.target ? undefined : m.left,
    } }, { at: { x: m.x, y: m.y }, team: spec.source.team });
    return m;
  }

  zone(spec: ZoneSpec) {
    const zone: Zone = { ...spec, until: this.now + spec.duration, nextTick: this.now };
    this.zones.push(zone);
    this.fx('zone', spec, spec.radius, spec.duration, spec.color, spec.source.team);
    return zone;
  }

  /** Slide a unit in a straight line, ignoring terrain. It always comes to rest on land. */
  dash(unit: Unit, to: Vec, speed: number, hooks: { onStep?: () => boolean | void; onEnd?: () => void } = {}) {
    if (unit.dead || unit.isStructure) return;
    const end = this.nav.nearestWalkable(to);
    unit.windup = null;
    unit.path = [];
    unit.dash = { ...end, speed, ...hooks };
    unit.moveRev++;
  }
  /** Push a unit directly away from a point. */
  knockback(unit: Unit, from: Vec, distance: number, speed = 1100) {
    unit.casting = null;
    this.cancelRecall(unit);
    this.dash(unit, towards(unit, { x: unit.x * 2 - from.x, y: unit.y * 2 - from.y }, distance), speed);
  }
  teleport(unit: Unit, to: Vec) {
    const end = this.nav.nearestWalkable(to);
    unit.x = end.x; unit.y = end.y;
    unit.dash = null;
    unit.setPath([]);
  }

  cancelRecall(unit: Unit) { if (unit instanceof Champion) unit.recallEnd = 0; }

  // ------------------------------------------------------------------ telling clients
  emit(event: GameEvent, audience: Audience) { this.events.push({ event, ...audience }); }
  fx(fx: FxKind, at: Vec, r: number, dur: number, color: number, team?: Team, dir?: { dx: number; dy: number }) {
    this.emit({ k: 'fx', fx, x: at.x, y: at.y, r, dur, color, ...dir }, { at: { x: at.x, y: at.y }, team });
  }
  announce(text: string) { this.emit({ k: 'announce', text }, { all: true }); }

  destroyStructure(unit: Unit) {
    this.refreshBuildings();
    this.emit({ k: 'objective', what: unit.kind as 'tower' | 'beacon', team: unit.team }, { all: true });
    if (unit.kind !== 'beacon') return;
    this.winner = enemyOf(unit.team);
    this.announce(`${TEAM_NAMES[this.winner]} wins`);
    this.emit({ k: 'end', winner: this.winner }, { all: true });
  }

  // ------------------------------------------------------------------ per-tick upkeep
  private updateBuffs(u: Unit) {
    if (!u.buffs.length) return;
    for (const b of [...u.buffs]) {
      if (b.every && this.now >= b.nextTick && b.until >= this.now) { b.nextTick += b.every; b.onTick?.(); }
      if (u.dead) return;
      if (this.now >= b.until) this.removeBuff(u, b.id);
    }
  }

  private updateMissiles() {
    for (const m of this.missiles) {
      const step = m.speed * TICK;
      if (m.target) {
        if (m.target.dead) { this.endMissile(m); continue; }
        if (dist(m, m.target) <= step + m.target.radius * 0.5) { this.endMissile(m); m.onHit?.(m.target, m); continue; }
        const p = towards(m, m.target, step);
        m.x = p.x; m.y = p.y;
        continue;
      }
      const length = Math.min(step, m.left);
      m.x += m.dx! * length; m.y += m.dy! * length;
      m.left -= length; m.travelled += length;
      m.onStep?.(m);
      const inReach = this.enemiesIn(m.source, m, m.radius)
        .filter((u) => !m.hit.has(u) && (!m.championsOnly || u instanceof Champion))
        .sort((a, b) => dist2(a, m) - dist2(b, m));
      for (const u of inReach) {
        m.hit.add(u);
        m.onHit?.(u, m);
        if (!m.pierce) { m.left = 0; break; }
      }
      if (m.left <= 0) { this.endMissile(m); m.onEnd?.(m); }
    }
    this.missiles = this.missiles.filter((m) => !m.done);
  }
  private endMissile(m: Missile) {
    m.done = true;
    this.emit({ k: 'missileEnd', id: m.id, x: m.x, y: m.y }, { all: true });
  }

  private updateZones() {
    for (const z of this.zones) {
      if (this.now >= z.nextTick && z.onTick) { z.nextTick += z.every; z.onTick(z); }
      if (this.now >= z.until) z.onEnd?.(z);
    }
    this.zones = this.zones.filter((z) => this.now < z.until);
  }

  isNeutral(unit: Unit) { return unit.team === NEUTRAL; }
}
