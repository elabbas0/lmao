import { Match, type Seat } from '../game/match';
import { TICK_RATE } from '../game/config';
import type { TickMessage } from '../game/protocol';

/** A quiet match: only the champions asked for, no bots interfering. */
export const createMatch = (...seats: [champion: string, team: 0 | 1][]) =>
  new Match(seats.map(([champion, team], i): Seat => ({ name: `P${i}`, champion, team })), 1);

export function run(match: Match, seconds: number, onTick?: () => void) {
  const view = match.createView(match.players[0]), messages: TickMessage[] = [];
  for (let i = 0; i < seconds * TICK_RATE; i++) { messages.push(match.step([view])[0]); onTick?.(); }
  return messages;
}
export function place(match: Match, index: number, x: number, y: number) {
  match.sim.teleport(match.players[index], { x, y });
  return match.players[index];
}
