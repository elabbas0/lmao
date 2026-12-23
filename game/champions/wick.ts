import { dist } from '../math';
import type { ChampionDef } from './types';

const FLAME = 0xffa53d, OIL = 0x5b4a7a;

export const wick: ChampionDef = {
  id: 'wick', name: 'Wick', title: 'the Ember Warden', role: 'Marksman', difficulty: 2, color: FLAME,
  blurb: 'Guards the wood from fire. Uses fire to do it. Has stopped explaining.',
  stats: { maxHp: 560, maxMana: 300, hpRegen: 0.9, manaRegen: 1.7, attack: 59, armor: 24, ward: 29, attackSpeed: 0.66, moveSpeed: 330, range: 560 },
  growth: { maxHp: 94, maxMana: 36, hpRegen: 0.11, manaRegen: 0.13, attack: 3.1, armor: 4.2, ward: 1.2, bonusAttackSpeed: 0.032 },
  build: ['squireBlade', 'redVial', 'boots', 'worldsplitter', 'swiftBoots', 'galewind', 'crimsonThirst', 'kingsbane', 'nightedge'],
  maxOrder: [0, 2, 1],
  passive: {
    name: 'Short Fuse',
    description: 'Every fourth basic attack explodes for 30% of attack as extra physical damage around the target.',
    onAttack(sim, self, target) {
      self.memo.fuse = (self.memo.fuse ?? 0) + 1;
      if (self.memo.fuse < 4) return;
      self.memo.fuse = 0;
      sim.fx('blast', target, 170, 0.3, FLAME);
      for (const u of sim.enemiesIn(self, target, 170)) sim.damage(self, u, self.stats.attack * 0.3, 'physical', { quiet: true });
    },
  },
  abilities: [
    {
      name: 'Firebolt',
      description: 'Loose a burning bolt that pierces everything for {damage} (+95% attack) physical damage, losing 12% per target. Sets pitch alight.',
      values: { damage: [40, 70, 100, 130, 160] },
      targeting: 'direction', range: 1050, size: 55, cooldown: [9, 8.5, 8, 7.5, 7], cost: [45, 50, 55, 60, 65], windup: 0.25, ai: 'damage',
      cast({ sim, caster, dx, dy, value }) {
        const damage = value('damage') + caster.stats.attack * 0.95;
        sim.missile({
          look: 'flare', color: FLAME, source: caster, dx, dy, range: 1050, speed: 1800, radius: 55, pierce: true,
          onHit(u, m) { sim.damage(caster, u, damage * Math.max(0.4, 1 - 0.12 * (m.hit.size - 1)), 'physical'); },
          onStep(m) {
            for (const z of sim.zones) if (z.tag === 'oil' && z.source === caster && dist(z, m) < z.radius + 55) z.tag = 'burning';
          },
        });
      },
    },
    {
      name: 'Pitch Pot',
      description: 'Spill pitch for 4 seconds, slowing enemies by {slow}%. If a Firebolt passes through, it burns for {damage} (+30% power) magic damage every half second.',
      values: { slow: [25, 30, 35, 40, 45], damage: [25, 38, 51, 64, 77] },
      targeting: 'point', range: 750, size: 220, cooldown: [16, 15, 14, 13, 12], cost: [55], windup: 0.2, ai: 'damage',
      cast({ sim, caster, x, y, value }) {
        const damage = value('damage') + caster.stats.power * 0.3, slow = value('slow') / 100;
        let lit = false;
        sim.zone({
          source: caster, x, y, radius: 220, duration: 4, every: 0.25, color: OIL, tag: 'oil',
          onTick(z) {
            const burning = z.tag === 'burning';
            if (burning && !lit) { lit = true; sim.fx('zone', z, 220, z.until - sim.now, 0xff6a2a, caster.team); }
            for (const u of sim.enemiesIn(caster, z, 220)) {
              sim.buff(caster, u, { id: 'oil', duration: 0.5, slow, mark: burning ? 'burning' : undefined });
              if (burning) sim.damage(caster, u, damage / 2, 'magic');
            }
          },
        });
      },
    },
    {
      name: 'Quickstep',
      description: 'Dart a short way and gain {speed}% attack speed for 4 seconds.',
      values: { speed: [25, 32, 39, 46, 53] },
      targeting: 'direction', range: 330, cooldown: [18, 16.5, 15, 13.5, 12], cost: [40], windup: 0, instant: true, ai: 'escape',
      cast({ sim, caster, x, y, dx, dy, value }) {
        const length = Math.min(330, dist(caster, { x, y }));
        sim.dash(caster, { x: caster.x + dx * length, y: caster.y + dy * length }, 1300);
        caster.nextAttackAt = 0;
        sim.buff(caster, caster, { id: 'skid', duration: 4, stats: { bonusAttackSpeed: value('speed') / 100 }, mark: 'hasted' });
      },
    },
    {
      name: 'Phoenix Bolt',
      description: 'Loose a phoenix across the whole map. It bursts on the first champion for {damage} (+110% attack) physical damage, plus up to half again the farther it flies.',
      values: { damage: [200, 325, 450] },
      targeting: 'direction', range: 5000, size: 90, cooldown: [90, 75, 60], cost: [100], windup: 0.6, ai: 'burst',
      cast({ sim, caster, dx, dy, value }) {
        const damage = value('damage') + caster.stats.attack * 1.1;
        sim.missile({
          look: 'rocket', color: FLAME, source: caster, dx, dy, range: 5000, speed: 1700, radius: 90, championsOnly: true,
          onHit(hit, m) {
            const total = damage * (1 + 0.5 * Math.min(1, m.travelled / 2500));
            sim.fx('blast', hit, 280, 0.6, FLAME);
            for (const u of sim.enemiesIn(caster, hit, 280)) sim.damage(caster, u, u === hit ? total : total * 0.6, 'physical');
          },
        });
      },
    },
  ],
};
