import type { Team } from './map';

/**
 * Everything that crosses the network during a match.
 *
 * The model is "replicate intent, not positions": the server is the only authority, runs at a
 * fixed 30 Hz, and sends a unit's *waypoints* whenever its path changes. Clients walk units along
 * those waypoints themselves, so a unit moving in a straight line costs no bandwidth at all.
 * Players are only ever told about units and events their team can see.
 */

// ---------------------------------------------------------------- client -> server
export type AbilitySlot = 0 | 1 | 2 | 3;
/** Slots 0-3 are Q W E R; 4 and 5 are the two shared techniques on D and F. */
export type CastSlot = AbilitySlot | 4 | 5;

export type Command =
  | { t: 'move'; x: number; y: number }
  | { t: 'attack'; id: number }
  | { t: 'attackMove'; x: number; y: number }
  | { t: 'stop' }
  | { t: 'cast'; slot: CastSlot; x: number; y: number; id?: number }
  | { t: 'levelUp'; slot: AbilitySlot }
  | { t: 'recall' }
  | { t: 'buy'; item: string }
  | { t: 'sell'; slot: number }
  | { t: 'use'; slot: number }
  | { t: 'chat'; text: string; all?: boolean }
  | { t: 'ping'; x: number; y: number };

const isPoint = (m: any) => Number.isFinite(m.x) && Number.isFinite(m.y) && Math.abs(m.x) < 1e5 && Math.abs(m.y) < 1e5;
const isSlot = (v: unknown, count: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < count;

/** Never trust a client: returns a clean command, or null for anything malformed. */
export function parseCommand(m: any): Command | null {
  if (!m || typeof m !== 'object') return null;
  switch (m.t) {
    case 'move': case 'attackMove': case 'ping': return isPoint(m) ? { t: m.t, x: m.x, y: m.y } : null;
    case 'attack': return Number.isInteger(m.id) ? { t: 'attack', id: m.id } : null;
    case 'stop': case 'recall': return { t: m.t };
    case 'cast': return isSlot(m.slot, 6) && isPoint(m)
      ? { t: 'cast', slot: m.slot, x: m.x, y: m.y, id: Number.isInteger(m.id) ? m.id : undefined } : null;
    case 'levelUp': return isSlot(m.slot, 4) ? { t: 'levelUp', slot: m.slot } : null;
    case 'buy': return typeof m.item === 'string' ? { t: 'buy', item: m.item } : null;
    case 'sell': case 'use': return isSlot(m.slot, 6) ? { t: m.t, slot: m.slot } : null;
    case 'chat': {
      const text = typeof m.text === 'string' ? m.text.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
      return text ? { t: 'chat', text, all: !!m.all } : null;
    }
    default: return null;
  }
}

// ---------------------------------------------------------------- server -> client
export type UnitKind = 'champion' | 'minion' | 'tower' | 'beacon' | 'monster';

/** Bit flags in `UnitStatus`. */
export const FLAG = {
  dead: 1, stunned: 2, rooted: 4, slowed: 8, silenced: 16, recalling: 32, invulnerable: 64, hasted: 128, burning: 256, marked: 512,
};

export type UnitStatus = [id: number, hp: number, maxHp: number, mana: number, maxMana: number, shield: number, level: number, flags: number];
export type UnitMove = [id: number, x: number, y: number, speed: number, facing: number, dashing: 0 | 1, ...path: number[]];
export interface UnitSpawn { id: number; kind: UnitKind; team: Team; model: string; name: string; radius: number; range: number }

export interface MissileSpawn {
  id: number; look: MissileLook; color: number; x: number; y: number; speed: number; radius: number;
  /** Homing missiles have a target; skillshots have a direction and remaining travel distance. */
  target?: number; dx?: number; dy?: number; left?: number;
}
export type MissileLook = 'bolt' | 'shard' | 'spear' | 'flare' | 'rocket' | 'wave' | 'stone' | 'note';
export type FxKind = 'ring' | 'zone' | 'warn' | 'burst' | 'cone' | 'line' | 'heal' | 'slash' | 'blink' | 'blast' | 'crystals' | 'roots';

export type GameEvent =
  | { k: 'attack'; id: number; target: number; windup: number; crit?: boolean }
  | { k: 'cast'; id: number; slot: number; windup: number; dx: number; dy: number }
  | { k: 'fx'; fx: FxKind; x: number; y: number; r: number; dur: number; color: number; dx?: number; dy?: number }
  | { k: 'missile'; m: MissileSpawn }
  | { k: 'missileEnd'; id: number; x: number; y: number }
  | { k: 'damage'; id: number; amount: number; type: 'physical' | 'magic' | 'true' | 'heal'; crit?: boolean }
  | { k: 'gold'; amount: number; x: number; y: number }
  | { k: 'die'; id: number }
  | { k: 'levelUp'; id: number }
  | { k: 'kill'; killer: number; killerName: string; victim: number; victimName: string; victimTeam: Team; first?: boolean; streak?: number }
  | { k: 'objective'; what: 'tower' | 'beacon' | 'ogre'; team: Team }
  | { k: 'announce'; text: string }
  | { k: 'chat'; from: string; team: Team; text: string; all: boolean }
  | { k: 'ping'; x: number; y: number; from: string }
  | { k: 'end'; winner: Team };

/** State only its owner is told about. */
export interface SelfState {
  gold: number; xp: number; xpNext: number; points: number;
  ranks: number[];
  /** Match time at which each of the six cast slots is ready, and the full length of that cooldown. */
  readyAt: number[]; cooldowns: number[];
  items: (string | null)[];
  respawnAt: number;
  recallEnd: number;
  stats: { attack: number; power: number; armor: number; ward: number; attackSpeed: number; moveSpeed: number; crit: number; haste: number; range: number };
  buffs: { id: string; until: number }[];
}

export interface ScoreRow {
  id: number; name: string; champion: string; team: Team; bot: boolean; level: number;
  kills: number; deaths: number; assists: number; lastHits: number; items: (string | null)[]; respawnAt: number;
}

export interface TickMessage {
  t: 'tick';
  /** Match time in seconds. */
  now: number;
  spawn?: UnitSpawn[]; move?: UnitMove[]; status?: UnitStatus[]; leave?: number[];
  events?: GameEvent[];
  self?: SelfState;
  score?: ScoreRow[];
}
export interface WelcomeMessage { t: 'welcome'; you: number; team: Team; champion: string; now: number }

// ---------------------------------------------------------------- lobby
export interface RoomState { code: string; host: string; players: { name: string; champion: string; team: Team }[] }
export type LobbyRequest =
  | { t: 'queue'; champion: string }
  | { t: 'createRoom'; champion: string }
  | { t: 'joinRoom'; champion: string; code: string }
  | { t: 'switchTeam' }
  | { t: 'startRoom' }
  | { t: 'leave' }
  | { t: 'pong'; at: number };
export type ServerMessage =
  | WelcomeMessage | TickMessage
  | { t: 'queued'; waiting: number; startsIn: number }
  | { t: 'room'; room: RoomState }
  | { t: 'left' }
  | { t: 'error'; message: string }
  | { t: 'ping'; at: number; rtt: number };
