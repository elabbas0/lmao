import { refund } from '../sim/casting';
import { Champion } from '../sim/unit';
import { towards } from '../math';
import type { ChampionDef } from './types';

const EEL = 0x5fd08a, BLOOD = 0xe0496a;

export const nerrin: ChampionDef = {
  id: 'nerrin', name: 'Nerrin', title: 'the Eel Fisher', role: 'Assassin', difficulty: 3, color: EEL,
  blurb: 'Patient on the bank. Not patient after that.',
  stats: { maxHp: 590, maxMana: 300, hpRegen: 1.5, manaRegen: 1.9, attack: 63, armor: 30, ward: 30, attackSpeed: 0.67, moveSpeed: 345, range: 140 },
  growth: { maxHp: 98, maxMana: 36, hpRegen: 0.14, manaRegen: 0.14, attack: 3.5, armor: 4.3, ward: 1.6, bonusAttackSpeed: 0.028 },
  build: ['gutter', 'boots', 'gutter', 'harpoon', 'hook', 'waders', 'signal', 'hull'],
  maxOrder: [0, 2, 1],
  passive: {
    name: 'Low Water',
    description: 'Gain 18% move speed while an enemy champion below 45% health is within 1200 range.',
    onTick(sim, self) {
      const prey = sim.enemiesIn(self, self, 1200).some((u) => u instanceof Champion && u.hp < u.stats.maxHp * 0.45 && sim.vision.sees(self.team, u));
      if (prey) sim.buff(self, self, { id: 'lowWater', duration: 0.6, stats: { bonusMoveSpeed: 0.18 }, mark: 'hasted' });
    },
  },
  abilities: [
    {
      name: 'Strike the Line',
      description: 'Dart to an enemy and stab for {damage} (+100% attack) physical damage. A kill refunds 70% of the cooldown.',
      values: { damage: [45, 70, 95, 120, 145] },
      targeting: 'unit', affects: 'enemy', range: 475, cooldown: [10, 9.25, 8.5, 7.75, 7], cost: [40], windup: 0, instant: true, ai: 'engage',
      cast({ sim, caster, target, value }) {
        const damage = value('damage') + caster.stats.attack;
        sim.dash(caster, towards(target, caster, target.radius + 50), 1500, {
          onEnd() {
            sim.fx('slash', target, 120, 0.25, EEL);
            const barbed = target.buff('barb')?.source === caster ? 1.3 : 1;
            sim.damage(caster, target, damage * barbed, 'physical');
            if (target.dead) refund(sim, caster, 0, 0.7);
            else { caster.order = { type: 'attack', target }; caster.nextAttackAt = 0; }
          },
        });
      },
    },
    {
      name: 'Whip Round',
      description: 'Sweep your line around you for {damage} (+70% attack) physical damage, healing for {heal} (+4% maximum health) per champion hit.',
      values: { damage: [50, 80, 110, 140, 170], heal: [35, 50, 65, 80, 95] },
      targeting: 'self', range: 0, size: 320, cooldown: [10, 9.5, 9, 8.5, 8], cost: [50], windup: 0.15, ai: 'damage',
      cast({ sim, caster, value }) {
        sim.fx('ring', caster, 320, 0.35, EEL);
        for (const u of sim.enemiesIn(caster, caster, 320)) {
          sim.damage(caster, u, value('damage') + caster.stats.attack * 0.7, 'physical');
          if (u instanceof Champion) sim.heal(caster, caster, value('heal') + caster.stats.maxHp * 0.04);
        }
      },
    },
    {
      name: 'Barbed Cast',
      description: 'Throw a barb at the first enemy hit for {damage} (+80% attack) physical damage, slowing by 40% for 2 seconds. Strike the Line deals 30% more to barbed enemies.',
      values: { damage: [50, 85, 120, 155, 190] },
      targeting: 'direction', range: 880, size: 55, cooldown: [12, 11, 10, 9, 8], cost: [50], windup: 0.2, ai: 'damage',
      cast({ sim, caster, dx, dy, value }) {
        const damage = value('damage') + caster.stats.attack * 0.8;
        sim.missile({
          look: 'spear', color: EEL, source: caster, dx, dy, range: 880, speed: 1500, radius: 55,
          onHit(u) {
            sim.damage(caster, u, damage, 'physical');
            sim.buff(caster, u, { id: 'barb', duration: 3, mark: 'marked' });
            sim.buff(caster, u, { id: 'barbSlow', duration: 2, slow: 0.4 });
          },
        });
      },
    },
    {
      name: 'Haul Under',
      description: 'Drag a champion toward you, dealing {damage} (+90% attack) physical damage plus 25% of their missing health. A kill refunds half the cooldown.',
      values: { damage: [150, 240, 330] },
      targeting: 'unit', affects: 'enemy', range: 450, cooldown: [90, 75, 60], cost: [100], windup: 0.3, ai: 'burst',
      cast({ sim, caster, target, value }) {
        const missing = target.stats.maxHp - target.hp;
        sim.fx('slash', target, 170, 0.4, BLOOD);
        sim.damage(caster, target, value('damage') + caster.stats.attack * 0.9 + missing * 0.25, 'physical');
        if (target.dead) refund(sim, caster, 3, 0.5);
        else sim.dash(target, towards(caster, target, 130), 1200);
      },
    },
  ],
};
