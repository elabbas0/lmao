import type { ChampionDef } from './types';

const BLOOM = 0xa8e85c, HYMN = 0x7ff0b4;

export const iola: ChampionDef = {
  id: 'iola', name: 'Iola', title: 'the Grove Tender', role: 'Support', difficulty: 1, color: BLOOM,
  blurb: 'Grows medicine. Also grows the thing that stands behind you.',
  stats: { maxHp: 560, maxMana: 380, hpRegen: 1.2, manaRegen: 2.6, attack: 50, armor: 28, ward: 30, attackSpeed: 0.63, moveSpeed: 330, range: 500 },
  growth: { maxHp: 95, maxMana: 40, hpRegen: 0.12, manaRegen: 0.18, attack: 3, armor: 4.2, ward: 1.5, bonusAttackSpeed: 0.02 },
  build: ['apprenticeRing', 'redVial', 'boots', 'hornOfDawn', 'lucidBoots', 'tempestTome', 'cinderGrimoire', 'archcrown', 'wintersGrip'],
  maxOrder: [0, 2, 1],
  passive: {
    name: 'Overgrowth',
    description: 'Casting an ability shields the most wounded ally within 700 for 20 (+6 per level, +12% power) for 2 seconds.',
    onCast(sim, self) {
      const [ally] = sim.alliesIn(self, self, 700).sort((a, b) => a.hp / a.stats.maxHp - b.hp / b.stats.maxHp);
      if (ally) sim.buff(self, ally, { id: 'resonance', duration: 2, shield: 20 + 6 * self.level + self.stats.power * 0.12 });
    },
  },
  abilities: [
    {
      name: 'Blossom Pulse',
      description: 'Burst into bloom, dealing {damage} (+60% power) magic damage to enemies and healing ally champions for {heal} (+30% power).',
      values: { damage: [60, 95, 130, 165, 200], heal: [40, 60, 80, 100, 120] },
      targeting: 'self', range: 0, size: 470, cooldown: [8, 7.5, 7, 6.5, 6], cost: [60, 65, 70, 75, 80], windup: 0.2, ai: 'damage',
      cast({ sim, caster, value }) {
        sim.fx('ring', caster, 470, 0.5, BLOOM);
        for (const u of sim.enemiesIn(caster, caster, 470)) sim.damage(caster, u, value('damage') + caster.stats.power * 0.6, 'magic');
        for (const a of sim.alliesIn(caster, caster, 470)) sim.heal(caster, a, value('heal') + caster.stats.power * 0.3);
      },
    },
    {
      name: 'Hushing Spore',
      description: 'Blow a spore that deals {damage} (+55% power) magic damage and silences the first enemy for {silence} seconds.',
      values: { damage: [65, 100, 135, 170, 205], silence: [1, 1.2, 1.4, 1.6, 1.8] },
      targeting: 'direction', range: 880, size: 70, cooldown: [13, 12, 11, 10, 9], cost: [60], windup: 0.22, ai: 'damage',
      cast({ sim, caster, dx, dy, value }) {
        const damage = value('damage') + caster.stats.power * 0.55, silence = value('silence');
        sim.missile({
          look: 'note', color: HYMN, source: caster, dx, dy, range: 880, speed: 1200, radius: 70,
          onHit(u) {
            sim.damage(caster, u, damage, 'magic');
            sim.buff(caster, u, { id: 'hush', duration: silence, silence: true });
          },
        });
      },
    },
    {
      name: 'Spring Step',
      description: 'Give an ally a {shield} (+45% power) shield and 30% move speed for 2.5 seconds. Casts on yourself without a target.',
      values: { shield: [70, 105, 140, 175, 210] },
      targeting: 'unit', affects: 'ally', range: 750, cooldown: [11, 10.5, 10, 9.5, 9], cost: [60, 65, 70, 75, 80], windup: 0, instant: true, ai: 'shield',
      cast({ sim, caster, target, value }) {
        sim.fx('heal', target, 90, 0.7, HYMN);
        sim.buff(caster, target, { id: 'hymn', duration: 2.5, shield: value('shield') + caster.stats.power * 0.45, stats: { bonusMoveSpeed: 0.3 }, mark: 'hasted' });
      },
    },
    {
      name: 'Rootfall',
      description: 'Call ancient roots up from below. After 0.9 seconds they deal {damage} (+70% power) magic damage and hold enemies for {stun} seconds.',
      values: { damage: [150, 250, 350], stun: [1.2, 1.5, 1.8] },
      targeting: 'point', range: 800, size: 330, cooldown: [110, 95, 80], cost: [100], windup: 0.3, ai: 'burst',
      cast({ sim, caster, x, y, value }) {
        const damage = value('damage') + caster.stats.power * 0.7, stun = value('stun'), at = { x, y };
        sim.fx('warn', at, 330, 0.9, BLOOM, caster.team);
        sim.after(0.9, () => {
          sim.fx('blast', at, 330, 0.7, BLOOM);
          sim.fx('roots', at, 330, 1.6, BLOOM);
          for (const u of sim.enemiesIn(caster, at, 330)) {
            sim.damage(caster, u, damage, 'magic');
            sim.buff(caster, u, { id: 'bell', duration: stun, stun: true });
          }
        });
      },
    },
  ],
};
