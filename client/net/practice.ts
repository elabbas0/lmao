import { TICK_RATE } from '../../game/config';
import { TIDE } from '../../game/map';
import { fillWithBots, Match } from '../../game/match';
import { parseCommand, type Command, type LobbyRequest, type ServerMessage } from '../../game/protocol';
import type { PlayerView } from '../../game/sim/replication';
import type { Connection } from './connection';

/** A full match against bots, simulated in this tab. Speaks the same protocol as the real server. */
export class PracticeConnection implements Connection {
  onMessage: (message: ServerMessage) => void = () => {};
  onClose: (reason: string) => void = () => {};
  readonly rtt = 0;
  readonly match: Match;
  private view: PlayerView;
  private timer: ReturnType<typeof setInterval>;
  private next = performance.now();

  constructor(champion: string, name: string) {
    this.match = new Match(fillWithBots([{ name, champion, team: TIDE }]), Date.now());
    this.view = this.match.createView(this.match.players[0]);
    this.timer = setInterval(() => this.run(), 1000 / TICK_RATE / 2);
    queueMicrotask(() => {
      const me = this.match.players[0];
      this.onMessage({ t: 'welcome', you: me.id, team: me.team, champion: me.def.id, now: 0 });
    });
  }

  private run() {
    const now = performance.now(), interval = 1000 / TICK_RATE;
    if (now - this.next > 1000) this.next = now; // the tab was hidden: pause instead of fast-forwarding
    for (; this.next <= now && !this.match.over; this.next += interval) this.onMessage(this.match.step([this.view])[0]);
  }

  send(message: Command | LobbyRequest) {
    const command = parseCommand(message);
    if (command) this.match.command(this.match.players[0], command);
  }
  close() { clearInterval(this.timer); }
}
