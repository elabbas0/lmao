import { randomInt } from 'node:crypto';
import { isChampion } from '../game/champions';
import { TEAM_SIZE } from '../game/config';
import { EMBER, enemyOf, TIDE, type Team } from '../game/map';
import { fillWithBots } from '../game/match';
import type { Accounts } from './accounts';
import type { Client } from './client';
import { LiveMatch, Ticker, type HumanSeat } from './liveMatch';

/** How long the first person in the queue waits before bots fill the gaps. */
const QUEUE_SECONDS = 15;
const MAX_MATCHES = Number(process.env.MAX_MATCHES ?? 40);
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface Entry { client: Client; champion: string; team: Team }
interface Room { code: string; members: Entry[] }

/** Everything that happens between signing in and being in a match. */
export class Lobby {
  readonly ticker = new Ticker();
  private clients = new Map<number, Client>();
  private playing = new Map<number, LiveMatch>();
  private queue: Entry[] = [];
  private queueStarted = 0;
  private rooms = new Map<string, Room>();

  constructor(private accounts: Accounts) { setInterval(() => this.updateQueue(), 1000); }

  get online() { return this.clients.size; }
  isPlaying(userId: number) { return this.playing.has(userId); }

  join(client: Client) {
    const { id } = client.user;
    this.clients.get(id)?.close(4001, 'Signed in from another tab');
    this.leave(id);
    this.clients.set(id, client);
    client.onClose = () => {
      this.playing.get(id)?.disconnect(client);
      if (this.clients.get(id) !== client) return;
      this.clients.delete(id);
      this.leave(id);
    };
    const live = this.playing.get(id);
    if (live) live.connect(client); else this.listen(client);
  }

  private listen(client: Client) { client.onMessage = (m) => this.handle(client, m); }

  private handle(client: Client, m: any) {
    const { id } = client.user;
    if (m?.t === 'leave') { this.leave(id); client.send({ t: 'left' }); return; }
    if (m?.t === 'switchTeam' || m?.t === 'startRoom') return this.handleRoomAction(client, m.t);
    if (m?.t !== 'queue' && m?.t !== 'createRoom' && m?.t !== 'joinRoom') return;
    if (!isChampion(m.champion)) return client.send({ t: 'error', message: 'Pick a champion first.' });
    this.leave(id);
    if (m.t === 'queue') {
      if (!this.queue.length) this.queueStarted = Date.now();
      this.queue.push({ client, champion: m.champion, team: TIDE });
      return this.updateQueue();
    }
    let room: Room | undefined;
    if (m.t === 'createRoom') { room = { code: this.newCode(), members: [] }; this.rooms.set(room.code, room); }
    else room = this.rooms.get(String(m.code ?? '').trim().toUpperCase());
    if (!room) return client.send({ t: 'error', message: 'No room has that code.' });
    if (room.members.length >= TEAM_SIZE * 2) return client.send({ t: 'error', message: 'That room is full.' });
    const tide = room.members.filter((e) => e.team === TIDE).length;
    room.members.push({ client, champion: m.champion, team: tide <= room.members.length - tide ? TIDE : EMBER });
    this.broadcast(room);
  }

  private handleRoomAction(client: Client, action: 'switchTeam' | 'startRoom') {
    const room = this.roomOf(client.user.id);
    if (!room) return;
    const me = room.members.find((e) => e.client === client)!;
    if (action === 'switchTeam') {
      const other = enemyOf(me.team);
      if (room.members.filter((e) => e.team === other).length < TEAM_SIZE) me.team = other;
      return this.broadcast(room);
    }
    if (room.members[0] !== me) return;
    if (this.start(room.members)) this.rooms.delete(room.code);
  }

  private roomOf(userId: number) { for (const r of this.rooms.values()) if (r.members.some((e) => e.client.user.id === userId)) return r; }

  private broadcast(room: Room) {
    const state = { code: room.code, host: room.members[0].client.user.name, players: room.members.map((e) => ({ name: e.client.user.name, champion: e.champion, team: e.team })) };
    for (const e of room.members) e.client.send({ t: 'room', room: state });
  }

  /** Remove someone from the queue and any room. The next member inherits hosting. */
  private leave(userId: number) {
    this.queue = this.queue.filter((e) => e.client.user.id !== userId);
    const room = this.roomOf(userId);
    if (!room) return;
    room.members = room.members.filter((e) => e.client.user.id !== userId);
    if (room.members.length) this.broadcast(room); else this.rooms.delete(room.code);
  }

  private updateQueue() {
    if (!this.queue.length) return;
    const size = TEAM_SIZE * 2, waited = (Date.now() - this.queueStarted) / 1000;
    if (this.queue.length >= size || waited >= QUEUE_SECONDS) {
      const group = this.queue.slice(0, size);
      group.forEach((e, i) => { e.team = i % 2 ? EMBER : TIDE; });
      if (this.start(group)) { this.queue = this.queue.slice(size); this.queueStarted = Date.now(); }
      return;
    }
    for (const e of this.queue) e.client.send({ t: 'queued', waiting: this.queue.length, startsIn: Math.ceil(QUEUE_SECONDS - waited) });
  }

  private start(entries: Entry[]) {
    if (this.ticker.count >= MAX_MATCHES) {
      for (const e of entries) e.client.send({ t: 'error', message: 'All servers are busy. Try again in a minute.' });
      return false;
    }
    const seats: HumanSeat[] = entries.map((e) => ({ name: e.client.user.name, champion: e.champion, team: e.team, userId: e.client.user.id }));
    const live = new LiveMatch(fillWithBots(seats), (done, record) => {
      this.ticker.remove(done);
      if (record) this.accounts.recordMatch(record).catch((error) => console.error('could not save match', error));
      for (const [userId, h] of done.humans) {
        if (this.playing.get(userId) === done) this.playing.delete(userId);
        if (h.client) this.listen(h.client);
      }
    });
    for (const e of entries) { this.playing.set(e.client.user.id, live); live.connect(e.client); }
    this.ticker.add(live);
    return true;
  }

  private newCode(): string {
    const code = Array.from({ length: 5 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
    return this.rooms.has(code) ? this.newCode() : code;
  }
}
