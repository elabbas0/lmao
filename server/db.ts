import { mkdirSync } from 'node:fs';

/** The slice of a Postgres client we use. Production talks to a real server; development embeds one. */
export interface Db { query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> }

const SCHEMA = [
  `create table if not exists users (
    id serial primary key, name text not null, name_key text not null unique, password_hash text not null,
    xp integer not null default 0, wins integer not null default 0, losses integer not null default 0,
    created_at timestamptz not null default now())`,
  `create table if not exists sessions (
    token_hash text primary key, user_id integer not null references users(id) on delete cascade, expires_at timestamptz not null)`,
  `create table if not exists matches (
    id serial primary key, winner smallint not null, seconds integer not null, ended_at timestamptz not null default now())`,
  `create table if not exists match_players (
    match_id integer not null references matches(id) on delete cascade, user_id integer not null references users(id) on delete cascade,
    champion text not null, won boolean not null, kills integer not null, deaths integer not null, assists integer not null,
    last_hits integer not null, primary key (match_id, user_id))`,
  `create index if not exists match_players_by_user on match_players (user_id, match_id desc)`,
];

export async function openDb(url = process.env.DATABASE_URL): Promise<Db> {
  const db = url ? await openPostgres(url) : await openEmbedded();
  for (const statement of SCHEMA) await db.query(statement);
  return db;
}

async function openPostgres(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  pool.on('error', (error) => console.error('postgres pool:', error.message));
  return { query: (sql, params) => pool.query(sql, params as any[]) as any };
}

async function openEmbedded(): Promise<Db> {
  if (process.env.NODE_ENV === 'production') throw new Error('Set DATABASE_URL: accounts need a real database in production.');
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR ?? '.data/pg';
  if (!dir.startsWith('memory:')) mkdirSync(dir, { recursive: true });
  return new PGlite(dir) as Db;
}
