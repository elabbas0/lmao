import { decode, encode } from '@msgpack/msgpack';
import type { WebSocket } from 'ws';
import type { ServerMessage } from '../game/protocol';
import type { User } from './accounts';

const MAX_BACKLOG = 512 * 1024;
const MAX_MESSAGES_PER_SECOND = 80;

/** One signed-in browser tab. Wraps the socket with encoding, rate limiting and latency measurement. */
export class Client {
  rtt = 0;
  onMessage: (message: any) => void = () => {};
  onClose: () => void = () => {};
  private budget = MAX_MESSAGES_PER_SECOND;
  private heartbeat: NodeJS.Timeout;
  private lastPong = Date.now();

  constructor(private socket: WebSocket, readonly user: User) {
    socket.binaryType = 'nodebuffer';
    socket.on('message', (data) => this.receive(data as Buffer));
    socket.on('error', () => socket.terminate());
    socket.on('close', () => { clearInterval(this.heartbeat); this.onClose(); });
    this.heartbeat = setInterval(() => this.beat(), 1000);
  }

  send(message: ServerMessage) {
    if (this.socket.readyState !== this.socket.OPEN) return;
    // Updates are deltas, so none can be skipped. A hopelessly slow client reconnects and gets a full view.
    if (this.socket.bufferedAmount > MAX_BACKLOG) return this.socket.terminate();
    this.socket.send(encode(message, { ignoreUndefined: true }));
  }
  close(code: number, reason: string) { this.socket.close(code, reason); }

  private receive(data: Buffer) {
    if (this.budget-- <= 0) return;
    let message: any;
    try { message = decode(data); } catch { return; }
    if (message?.t === 'pong') {
      this.lastPong = Date.now();
      if (Number.isFinite(message.at)) this.rtt = Math.max(0, Math.min(5000, this.lastPong - message.at));
      return;
    }
    this.onMessage(message);
  }

  private beat() {
    this.budget = MAX_MESSAGES_PER_SECOND;
    if (Date.now() - this.lastPong > 15000) return this.socket.terminate();
    this.send({ t: 'ping', at: Date.now(), rtt: this.rtt });
  }
}
