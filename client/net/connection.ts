import { decode, encode } from '@msgpack/msgpack';
import type { Command, LobbyRequest, ServerMessage } from '../../game/protocol';

/** Where match messages come from: a socket online, or a simulation in this tab for practice. */
export interface Connection {
  send(message: Command | LobbyRequest): void;
  onMessage: (message: ServerMessage) => void;
  onClose: (reason: string) => void;
  close(): void;
  readonly rtt: number;
}

export class SocketConnection implements Connection {
  onMessage: (message: ServerMessage) => void = () => {};
  onClose: (reason: string) => void = () => {};
  rtt = 0;

  private constructor(private socket: WebSocket) {
    socket.onmessage = ({ data }) => {
      const message = decode(new Uint8Array(data)) as ServerMessage;
      if (message.t !== 'ping') return this.onMessage(message);
      this.rtt = message.rtt;
      this.send({ t: 'pong', at: message.at });
    };
    socket.onclose = (e) => this.onClose(e.reason || 'Connection lost.');
  }

  static open(): Promise<SocketConnection> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      socket.binaryType = 'arraybuffer';
      const connection = new SocketConnection(socket);
      const { onclose } = socket;
      socket.onopen = () => { socket.onclose = onclose; resolve(connection); };
      socket.onclose = () => reject(new Error('Could not reach the game server.'));
    });
  }

  send(message: Command | LobbyRequest) { if (this.socket.readyState === WebSocket.OPEN) this.socket.send(encode(message, { ignoreUndefined: true })); }
  close() { this.onClose = () => {}; this.socket.close(); }
}
