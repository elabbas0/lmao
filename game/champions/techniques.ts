import type { AbilityDef } from './types';

/** The two techniques every champion carries, on D and F. */
export const TECHNIQUES: [AbilityDef, AbilityDef] = [
  {
    name: 'Blink',
    description: 'Instantly hop a short distance, even through walls.',
    values: {}, targeting: 'point', range: 400, cooldown: [210], cost: [0], windup: 0, instant: true, ai: 'escape',
    cast({ sim, caster, x, y }) {
      sim.fx('blink', caster, 80, 0.4, 0xffe9a8);
      sim.teleport(caster, { x, y });
      sim.fx('blink', caster, 80, 0.4, 0xffe9a8);
    },
  },
  {
    name: 'Second Wind',
    description: 'Restore 90 health plus 15 per level, and gain 30% move speed for 2 seconds.',
    values: {}, targeting: 'self', range: 0, cooldown: [150], cost: [0], windup: 0, instant: true, ai: 'heal',
    cast({ sim, caster }) {
      sim.heal(caster, caster, 90 + 15 * caster.level);
      sim.buff(caster, caster, { id: 'secondWind', duration: 2, stats: { bonusMoveSpeed: 0.3 }, mark: 'hasted' });
      sim.fx('heal', caster, 90, 0.8, 0xa8ffb0);
    },
  },
];
