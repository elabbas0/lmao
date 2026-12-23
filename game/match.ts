import { CHAMPIONS, CHAMPION_LIST } from './champions';
import { ECONOMY, TEAM_SIZE } from './config';
import { EMBER, spawnPoint, TIDE, type Team } from './map';
import type { Command, TickMessage } from './protocol';
import { giveAttackOrder, giveMoveOrder } from './sim/actions';
import { levelAbility, requestCast } from './sim/casting';
import { buyItem, drinkItem, sellItem } from './sim/economy';
import { startRecall } from './sim/recall';
import { PlayerView } from './sim/replication';
import { Sim } from './sim/sim';
import { Champion } from './sim/unit';

export interface Seat { name: string; champion: string; team: Team; bot?: boolean }

const BOT_NAMES = ['Barnacle', 'Mop', 'Old Salt', 'Turnip', 'Gull', 'Bilge', 'Pickle', 'Driftwood', 'Sprat', 'Kelp'];

/** Fill empty seats with bots, preferring champions the team does not have yet. */
export function fillWithBots(seats: Seat[], random = Math.random): Seat[] {
  const all = [...seats];
  const names = [...BOT_NAMES].sort(() => random() - 0.5);
  for (const team of [TIDE, EMBER]) while (all.filter((s) => s.team === team).length < TEAM_SIZE) {
    const taken = all.filter((s) => s.team === team).map((s) => s.champion);
    const options = CHAMPION_LIST.filter((c) => !taken.includes(c.id));
    all.push({ name: names.pop()!, champion: options[Math.floor(random() * options.length)].id, team, bot: true });
  }
  return all;
}

/** A match with seats: applies player commands to the simulation and builds what each player sees. */
export class Match {
  readonly sim: Sim;
  readonly players: Champion[];

  constructor(seats: Seat[], seed = 1) {
    this.sim = new Sim(seed);
    const count = [0, 0, 0];
    this.players = seats.map((s) => {
      const c = new Champion(CHAMPIONS[s.champion], s.team, s.name, count[s.team]++, !!s.bot);
      const at = spawnPoint(c.team, c.slot);
      c.x = at.x; c.y = at.y;
      c.facing = c.team === TIDE ? 0 : Math.PI;
      c.gold = ECONOMY.startingGold;
      this.sim.add(c);
      return c;
    });
    this.sim.vision.update();
  }

  get over() { return this.sim.winner !== null; }

  /** Each connected player owns one view, which remembers what they have already been told. */
  createView(player: Champion) { return new PlayerView(this.sim, player); }

  /** Advance one tick and collect messages for every view. */
  step(views: PlayerView[]): TickMessage[] {
    this.sim.step();
    const messages = views.map((v) => v.next());
    this.sim.events = [];
    return messages;
  }

  command(c: Champion, cmd: Command) {
    const { sim } = this;
    switch (cmd.t) {
      case 'buy': buyItem(c, cmd.item); return;
      case 'sell': sellItem(c, cmd.slot); return;
      case 'levelUp': levelAbility(c, cmd.slot); return;
      case 'chat': sim.emit({ k: 'chat', from: c.name, team: c.team, text: cmd.text, all: !!cmd.all }, cmd.all ? { all: true } : { only: sim.champions.filter((p) => p.team === c.team) }); return;
      case 'ping': sim.emit({ k: 'ping', x: cmd.x, y: cmd.y, from: c.name }, { only: sim.champions.filter((p) => p.team === c.team) }); return;
    }
    if (c.dead) return;
    switch (cmd.t) {
      case 'move': giveMoveOrder(sim, c, cmd.x, cmd.y); return;
      case 'attackMove': giveMoveOrder(sim, c, cmd.x, cmd.y, true); return;
      case 'attack': { const target = sim.byId.get(cmd.id); if (target) giveAttackOrder(sim, c, target); return; }
      case 'stop': c.order = { type: 'hold' }; c.windup = null; c.stop(); sim.cancelRecall(c); return;
      case 'recall': startRecall(sim, c); return;
      case 'use': drinkItem(sim, c, cmd.slot); return;
      case 'cast': requestCast(sim, c, cmd.slot, cmd.x, cmd.y, cmd.id === undefined ? undefined : sim.byId.get(cmd.id)); return;
    }
  }
}
