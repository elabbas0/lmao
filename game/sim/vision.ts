import { EMBER, reedAt, TIDE, type Team } from '../map';
import { dist2, type Vec } from '../math';
import type { Sim } from './sim';
import type { Unit } from './unit';

/** Fog of war. Recomputed ten times a second; decides targeting and what the server tells each team. */
export class Vision {
  private visible: [Set<Unit>, Set<Unit>] = [new Set(), new Set()];
  private countdown = 0;

  constructor(private sim: Sim) {}

  update() {
    if (this.countdown-- > 0) return;
    this.countdown = 2;
    for (const team of [TIDE, EMBER] as const) {
      const seen = this.visible[team as 0 | 1];
      seen.clear();
      for (const u of this.sim.units) if (u.team === team || u.isStructure || this.seesPoint(team, u)) seen.add(u);
    }
  }

  sees(team: Team, unit: Unit) { return unit.team === team || team === 2 || this.visible[team as 0 | 1].has(unit); }

  seesPoint(team: Team, p: Vec) {
    const reed = reedAt(p);
    for (const v of this.sim.units)
      if (v.team === team && !v.dead && dist2(v, p) < v.sight ** 2 && (reed < 0 || reedAt(v) === reed)) return true;
    return false;
  }
}
