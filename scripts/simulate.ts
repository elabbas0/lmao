/** Runs bot-only matches as fast as possible. Handy after balance changes: `npm run simulate -- 20` */
import { encode } from '@msgpack/msgpack';
import { TICK_RATE } from '../game/config';
import { fillWithBots, Match } from '../game/match';

const games = Number(process.argv[2] ?? 5);
const firstSeed = Number(process.argv[3] ?? 1);
const wins = [0, 0];
const record: Record<string, { w: number; n: number; k: number; d: number; a: number }> = {};
for (let g = 0; g < games; g++) {
  const match = new Match(fillWithBots([]), firstSeed + g);
  const view = match.createView(match.players[0]);
  let ticks = 0, bytes = 0, worst = 0, peak = 0;
  const start = performance.now();
  while (!match.over && ticks < TICK_RATE * 60 * 45) {
    const t = performance.now();
    const [message] = match.step([view]);
    worst = Math.max(worst, performance.now() - t);
    const size = encode(message, { ignoreUndefined: true }).length;
    bytes += size; peak = Math.max(peak, size);
    ticks++;
  }
  const { sim } = match, minutes = sim.now / 60;
  if (sim.winner !== null) wins[sim.winner]++;
  for (const c of match.players) {
    const r = (record[c.def.id] ??= { w: 0, n: 0, k: 0, d: 0, a: 0 });
    r.n++; r.w += Number(c.team === sim.winner); r.k += c.kills; r.d += c.deaths; r.a += c.assists;
  }
  console.log(`#${g + 1} winner=${sim.winner} ${minutes.toFixed(1)}min  ${((performance.now() - start) / ticks).toFixed(3)}ms/tick worst=${worst.toFixed(1)}ms  ${(bytes / sim.now / 1024).toFixed(2)}KB/s peak=${peak}B  levels=${match.players.map((p) => p.level)} cs=${match.players.map((p) => p.lastHits)} kda=${match.players.map((p) => `${p.kills}/${p.deaths}/${p.assists}`).join(' ')}`);
}
console.log('wins', wins);
console.table(Object.fromEntries(Object.entries(record).map(([id, r]) => [id, { winRate: (r.w / r.n).toFixed(2), games: r.n, kills: (r.k / r.n).toFixed(1), deaths: (r.d / r.n).toFixed(1), assists: (r.a / r.n).toFixed(1) }])));
