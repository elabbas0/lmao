import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Db } from './db';

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const SESSION_DAYS = 30;

export interface User { id: number; name: string; xp: number; wins: number; losses: number }
export class AccountError extends Error {}

export interface MatchRecord {
  winner: number; seconds: number;
  players: { userId: number; champion: string; won: boolean; kills: number; deaths: number; assists: number; lastHits: number }[];
}

const fingerprint = (token: string) => createHash('sha256').update(token).digest('hex');
const USER_COLUMNS = 'users.id, users.name, users.xp, users.wins, users.losses';

export class Accounts {
  constructor(private db: Db) {}

  async register(name: unknown, password: unknown): Promise<User> {
    if (typeof name !== 'string' || !/^[\p{L}\p{N}_-]{3,16}$/u.test(name)) throw new AccountError('Names are 3 to 16 letters, numbers, dashes or underscores.');
    if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new AccountError('Use a password of at least 8 characters.');
    const { rows } = await this.db.query<User>(
      `insert into users (name, name_key, password_hash) values ($1, $2, $3) on conflict (name_key) do nothing returning ${USER_COLUMNS}`,
      [name, name.normalize('NFKC').toLowerCase(), await hashPassword(password)]);
    if (!rows[0]) throw new AccountError('That name is taken.');
    return rows[0];
  }

  async login(name: unknown, password: unknown): Promise<User> {
    if (typeof name !== 'string' || typeof password !== 'string' || password.length > 200) throw new AccountError('Wrong name or password.');
    const { rows } = await this.db.query<User & { password_hash: string }>(
      `select ${USER_COLUMNS}, password_hash from users where name_key = $1`, [name.normalize('NFKC').toLowerCase()]);
    // Hash even for unknown names so that response time does not reveal which names exist.
    const ok = await checkPassword(password, rows[0]?.password_hash ?? DUMMY_HASH);
    if (!rows[0] || !ok) throw new AccountError('Wrong name or password.');
    const { password_hash: _, ...user } = rows[0];
    return user;
  }

  /** Returns a fresh token. Only its hash is stored, so a leaked database cannot be used to sign in. */
  async createSession(userId: number) {
    const token = randomBytes(32).toString('base64url');
    await this.db.query(`delete from sessions where expires_at < now()`);
    await this.db.query(`insert into sessions values ($1, $2, now() + interval '${SESSION_DAYS} days')`, [fingerprint(token), userId]);
    return { token, maxAge: SESSION_DAYS * 86400 };
  }
  async userForSession(token: string | undefined): Promise<User | null> {
    if (!token) return null;
    const { rows } = await this.db.query<User>(
      `select ${USER_COLUMNS} from sessions join users on users.id = user_id where token_hash = $1 and expires_at > now()`, [fingerprint(token)]);
    return rows[0] ?? null;
  }
  async endSession(token: string | undefined) {
    if (token) await this.db.query(`delete from sessions where token_hash = $1`, [fingerprint(token)]);
  }

  async recordMatch(match: MatchRecord) {
    const { rows } = await this.db.query<{ id: number }>(`insert into matches (winner, seconds) values ($1, $2) returning id`, [match.winner, Math.round(match.seconds)]);
    for (const p of match.players) {
      await this.db.query(`insert into match_players values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [rows[0].id, p.userId, p.champion, p.won, p.kills, p.deaths, p.assists, p.lastHits]);
      await this.db.query(`update users set xp = xp + $2, wins = wins + $3, losses = losses + $4 where id = $1`,
        [p.userId, Math.round(match.seconds / 10) + (p.won ? 80 : 30), Number(p.won), Number(!p.won)]);
    }
  }
  async history(userId: number) {
    const { rows } = await this.db.query(
      `select champion, won, kills, deaths, assists, last_hits as "lastHits", seconds, ended_at as "endedAt"
       from match_players join matches on matches.id = match_id where user_id = $1 order by match_id desc limit 10`, [userId]);
    return rows;
  }
  async leaderboard() {
    const { rows } = await this.db.query(`select name, xp, wins, losses from users where wins + losses > 0 order by wins desc, losses asc, xp desc limit 10`);
    return rows;
  }
}

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await scrypt(password, salt, 32)).toString('base64')}`;
}
async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':').map((part) => Buffer.from(part, 'base64'));
  return timingSafeEqual(await scrypt(password, salt, 32), hash);
}
const DUMMY_HASH = `${Buffer.alloc(16).toString('base64')}:${Buffer.alloc(32).toString('base64')}`;
