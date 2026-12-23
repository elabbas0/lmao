import { TICK_RATE } from '../game/config';
import { Match, type Seat } from '../game/match';
import { parseCommand } from '../game/protocol';
import type { PlayerView } from '../game/sim/replication';
import type { Champion } from '../game/sim/unit';
import type { MatchRecord } from './accounts';
import type { Client } from './client';

export interface HumanSeat extends Seat { userId?: number }
interface Human { userId: number; champion: Champion; client: Client | null; view: PlayerView | null; awaySince: number }

/** Seconds a disconnected player's champion stands idle before a bot takes the wheel. */
const BOT_TAKEOVER = 5;
const ABANDON_AFTER = 90;

/** A match being played over the network. Owns who is connected; the rules live in `game/`. */
export class LiveMatch {
  readonly match: Match;
  readonly humans = new Map<number, Human>();
  finished = false;

  constructor(seats: HumanSeat[], private onFinish: (live: LiveMatch, record: MatchRecord | null) => void) {
    this.match = new Match(seats, (Math.random() * 2 ** 32) >>> 0);
    seats.forEach((seat, i) => {
      if (seat.userId !== undefined) this.humans.set(seat.userId, { userId: seat.userId, champion: this.match.players[i], client: null, view: null, awaySince: 0 });
    });
  }

  /** Also used to rejoin: a new view starts from scratch, so the client is told everything again. */
  connect(client: Client) {
    const human = this.humans.get(client.user.id)!;
    human.client = client;
    human.view = this.match.createView(human.champion);
    human.champion.bot = false;
    client.onMessage = (raw) => {
      if (raw?.t === 'leave') { this.disconnect(client); return; }
      const command = parseCommand(raw);
      if (command && human.client === client && !this.finished) this.match.command(human.champion, command);
    };
    client.send({ t: 'welcome', you: human.champion.id, team: human.champion.team, champion: human.champion.def.id, now: this.match.sim.now });
  }

  disconnect(client: Client) {
    const human = this.humans.get(client.user.id);
    if (!human || human.client !== client) return;
    human.client = null; human.view = null;
    human.awaySince = this.match.sim.now;
  }

  step() {
    const { sim } = this.match;
    const present = [...this.humans.values()].filter((h) => h.view);
    const messages = this.match.step(present.map((h) => h.view!));
    present.forEach((h, i) => h.client!.send(messages[i]));
    for (const h of this.humans.values()) if (!h.client && !h.champion.bot && sim.now - h.awaySince > BOT_TAKEOVER) h.champion.bot = true;
    if (this.match.over) this.finish(this.record());
    else if (!present.length && [...this.humans.values()].every((h) => sim.now - h.awaySince > ABANDON_AFTER)) this.finish(null);
  }

  private finish(record: MatchRecord | null) { this.finished = true; this.onFinish(this, record); }

  private record(): MatchRecord {
    const { sim } = this.match;
    return {
      winner: sim.winner!, seconds: sim.now,
      players: [...this.humans.values()].map(({ userId, champion: c }) => ({
        userId, champion: c.def.id, won: c.team === sim.winner, kills: c.kills, deaths: c.deaths, assists: c.assists, lastHits: c.lastHits,
      })),
    };
  }
}

/** Steps every live match from one clock, catching up if the process was briefly busy. */
export class Ticker {
  private matches = new Set<LiveMatch>();
  private next = performance.now();
  /** Smoothed milliseconds of work per tick, reported by /healthz. */
  load = 0;

  constructor() { setInterval(() => this.run(), 1000 / TICK_RATE / 4); }
  get count() { return this.matches.size; }
  add(match: LiveMatch) { this.matches.add(match); }
  remove(match: LiveMatch) { this.matches.delete(match); }

  private run() {
    const now = performance.now(), interval = 1000 / TICK_RATE;
    if (now < this.next) return;
    if (now - this.next > 500) this.next = now; // far behind: drop time rather than spiral
    for (; this.next <= now; this.next += interval) for (const m of this.matches) this.stepSafely(m);
    this.load = this.load * 0.95 + (performance.now() - now) * 0.05;
  }
  /** One broken match must not take the others down with it. */
  private stepSafely(m: LiveMatch) {
    try { m.step(); } catch (error) {
      console.error('match crashed', error);
      for (const h of m.humans.values()) h.client?.send({ t: 'error', message: 'This match crashed. Sorry about that.' });
      m.finished = true;
      this.remove(m);
    }
  }
}
