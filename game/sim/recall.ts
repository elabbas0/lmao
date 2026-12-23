import { RECALL_SECONDS } from '../config';
import type { Sim } from './sim';
import type { Champion } from './unit';

/** Channel for a few seconds, then return home. Moving, acting or being hurt cancels it. */
export function startRecall(sim: Sim, c: Champion) {
  if (c.dead || c.recallEnd || c.casting || c.dash || c.has('stun')) return;
  c.windup = null;
  c.order = { type: 'hold' };
  c.stop();
  c.recallEnd = sim.now + RECALL_SECONDS;
  sim.fx('warn', c, 110, RECALL_SECONDS, 0x9fe8ff);
}
