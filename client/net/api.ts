export interface User { id: number; name: string; xp: number; wins: number; losses: number }
export interface HistoryRow { champion: string; won: boolean; kills: number; deaths: number; assists: number; lastHits: number; seconds: number; endedAt: string }

async function call<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new Error('Could not reach the server.'); });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong.');
  return data;
}

export const api = {
  me: () => call<{ user: User | null; playing: boolean; online: number }>('me'),
  login: (name: string, password: string) => call<{ user: User; playing: boolean }>('login', { name, password }),
  register: (name: string, password: string) => call<{ user: User; playing: boolean }>('register', { name, password }),
  logout: () => call('logout', {}),
  history: () => call<HistoryRow[]>('history'),
  leaderboard: () => call<Pick<User, 'name' | 'xp' | 'wins' | 'losses'>[]>('leaderboard'),
};
